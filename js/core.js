/* ===========================================================
   序字卡 · core.js
   一棵树、一把取词的尺、一本钟。
   四页只通过 XZ.* 读写，不各自抓 data。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var KEY = 'xuzika-v1';
  /* pics 另住一只键（2026-11-18 拆的）：背景照那串 dataURL 上限 1.2M 字符，
     挤在主档里＝每条消息、每 30 秒的钟都拖着它全量 stringify 一遍，档越大越卡。
     拆出去之后主档的序列化只含「会动的字」，pics 只在真动过（换图/传相册）时才写。
     两只键的内容对 load 来说无差别：先合主档里的老份，再让 pics 键盖上来。 */
  var PKEY = 'xuzika-pics';
  var picsDirty = false;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ---------- 七类分类（照 mochi 那套） ----------
     字卡库七类全收（2026-11-17 用户要求「言字卡 / mochi 的七类都要」）。
     带字节的三类（表情包 / 图片 / 语音）另存本机 IndexedDB，
     卡里只留 `idb:<key>` 这把钥匙——localStorage 存不下几十张图的 base64。
     取词口径没变：只有主字卡进 XZ.pool，表情面板另走 XZ.stickerGroups。 */
  XZ.CATS = ['主字卡', '颜文字', 'emoji', '表情包', '图片', '拍一拍', '语音'];
  XZ.LIVE_CATS = XZ.CATS.slice();
  /* 卡里存的是本机钥匙而不是原文 */
  XZ.IDB_PREFIX = 'idb:';
  XZ.isIdbKey = function (s) {
    return typeof s === 'string' && s.indexOf(XZ.IDB_PREFIX) === 0;
  };

  /* 默认联系人：出厂只有一位，名字就叫「联系人」——
     别预设成某个具体的人名，那是用户自己填的事。 */
  function newContact(name) {
    return { id: XZ.uid('c'), name: name || '联系人', sign: '', avatar: '', gender: '' };
  }

  function defaults() {
    return {
      /* v8（2026-11-20）：字卡库出厂不再给预设卡——出厂即空库，全靠自建与导入。
         老档那批预设组由下面的预设卡清理摘走（认值不认 ver，可重入，见那段注释）。 */
      ver: 8,
      /* 头像/名字/一句话现在挂在 contacts 上；profile 只剩全站共用的那几张图。 */
      profile: { pics: { bg: '', chuanxun: '', letter: '', xinxun: '' } },
      me: { name: '我' },
      contacts: [{ id: 'c0', name: '联系人', sign: '', avatar: '', gender: '' }],
      /* 其他功能字卡库：跟 groups 那两本书完全分开。TA 回话的 pool 不读它，
         cardCount 也不算它；只给名片上的「此刻状态」取卡用。结构留了槽，
         以后别的功能要字卡，照 status 再加一册即可。
         status＝「我的添加」的组（带 scope）；statusPreset＝系统预设的停用/改名表
         （卡片本体永远来自 SEED_MISC，不进存档，见 core 里 miscPreset 一段）。 */
      misc: { status: [], statusPreset: { use: true, off: {}, names: {} } },
      /* 日程字卡库（2026-11-20 按 mochi 寻踪字卡库重排）：两本书 × 三类 × 分组，
         形状 { v, pub:{place:[{id,name,cards}]}, own:{c0:{...}} }。
         老档 data.dlCustom（按人一本的平铺句）在 load 里一次性搬进专属「常用」组。
         dlPreset 记系统预设的总闸与逐句关闭（公用；跟状态字卡库的 statusPreset 同形）。 */
      dlLib: { v: 1, pub: {}, own: {} },
      dlPreset: { use: true, off: {} },
      /* 虚拟精神体的设定（名字/毛色/瞳色/花纹），按联系人一份。
         跟 misc.status 硬隔开：神态与小动作全现场随机，不落盘、跟状态卡无关。 */
      spirit: {},
      /* 经期记录（#/period，2026-11-20）：「我的」身体账，全局一本、不按联系人分。
         cycles＝每次经期一条 {id,start,end,note}，按开始日升序；cycleLen/periodLen
         是手动基准，只在历史不足两条时兜底。读写只走 XZ.Period，页面不直接翻。
         ⚠ 在 load 白名单里（跟 glyphs/spirit 同一课：漏登记＝刷新即丢）。 */
      period: { cycles: [], cycleLen: 28, periodLen: 5 },
      /* 纪念日（2026-11-20，联系人主页右上角「翻日历」里设置）：按人一本，
         { c0: [ { id, name, date:'YYYY-MM-DD' } ] }。只落「叫什么 + 从哪天起」，
         第几天／还有几天现场按今天算（落盘会隔一天差一天）。读写只走
         XZ.annivOf / annivAdd / annivUpdate / annivDel。
         ⚠ 在 load 白名单里（跟 period/glyphs 同一课：漏登记＝刷新即丢）。 */
      anniv: {},
      /* MiniMax 语音（2026-11-20 夜，照言字卡搬）：把 TA 的文字念出来。
         key/group/host/model/speed/emotionOn 是全局一份；音色按联系人绑在
         voiceByCid[cid]（没绑的 TA 不朗读，也不冒用别人的声音）。
         ⚠ 在 load 白名单里（漏登记＝刷新即丢）。音频 bytes 走 IndexedDB
         （mmv:<stamp>），不进这棵 data 树。 */
      minimax: { on: false, key: '', group: '', host: '', model: '', speed: 1, emotionOn: true, voiceByCid: {} },
      /* 通话记录（2026-11-20，言字卡 data.calls 同源）：每一通一条
         {id,cid,mode,outcome,startAt,connAt,endAt,durationMs,lines}。
         开拨落账、结束回填，页面读走 XZ.calls()，写入口只有 callOpen/callEnd。
         ⚠ 在 load 白名单里（跟 dailylife/gifts 同一课：漏登记＝刷新即丢）。 */
      calls: [],
      groups: [],
      /* 这一位从哪两本书取卡：{ c0: { pub: true, own: true } } */
      cardSrc: {},
      chats: { c0: { id: 'c0', msgs: [] } },
      activeChat: 'c0',
      xinxun: { sessions: [], hands: { me: [], ta: [] } },
      letters: [],
      /* 信箱的两只钟（都是绝对时刻，不是倒计时）：
         mailNextAt  ＝ TA 下一封主动信大约落在什么时候（排期见 XZ.mailTick）；
         mailReplyAt ＝ 我寄出那封信的应答落在什么时候（0＝没有在路上的回信）。
         存时刻而不是 setTimeout，刷新/关页面回来还能接着算——倒计时一刷新就没了。
         mailAt 是**按联系人各一条钟**（言字卡 _nextWriteAtBy 同口径，2026-11-18 补）：
         旧写法只有一枚全局槽＝只有一位会写信、而且信永远记在此刻开着的那位名下。
         mailNextAt 留着只当升级时的种子（摊给每一位当起点，不摊＝升级那一刻全体同时到点）。 */
      mailNextAt: 0,
      mailReplyAt: 0,
      /* 那封在路上回信是回给谁的（我可能中途切去另一位聊天：
         只记时刻不记人，回信就落到此刻开着的那位头上——2026-11-18 补） */
      mailReplyCid: '',
      mailAt: {},
      /* TA 主动开口的钟（2026-11-19，按人各一条，mailAt 同口径）：
         asAt[cid]＝这一位下一次「自己说话」掷签的绝对时刻，排期见 XZ.asTick。
         ⚠ 这只桶在 load 白名单里（跟 dailylife/dlCustom/gifts 同一课：
           漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
      asAt: {},
      /* 抽字符（#/glyph，2026-11-19）：QQ 幸运字符口径的集邮账，按人各一本
         （glyphRoot 懒补厂，形状由 js/glyph.js 现场清洗）。
         ⚠ 这只桶也在 load 白名单里（跟 dailylife/gifts/asAt 同一课：
           漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
      glyphs: {},
      seen: {},
      daily: null,
      /* 今日留言的账本：一天一块（见下面 XZ.dailyLog 一节）。
         数组整体接档（load 白名单里），缺档＝空账。 */
      dailyLog: [],
      /* 表情收纳的架子（2026-11-18，按联系人一本）：{ c0: { like: [...], want: [...] } }。
         条目＝{ t: 卡内容（真图是 idb:<key>）, cat: 哪一类, book: 公用/专属, n: 记过几次, at: 最后一次 }。
         这里只记「TA 用过的那张」，字节不进主档（真图仍是钥匙）。 */
      stkFav: {},
      /* 礼物屋常用分类（2026-11-22，用户「默认把最近使用的分类放前面，其他分类选择后打开」）：
         数组＝按最近使用排序的类名，只露前几枚，其余收进「更多」。
         **全局一本，不按联系人**——挑礼物的习惯是我自己的，跟这会儿聊的是谁无关。
         脏值/已下线的类由 XZ.giftRecentCats() 现场洗掉，老档缺键＝出厂这四类（零迁移）。
         ⚠ 在 load 白名单里（跟 stkFav/glyphs 同一课：漏登记＝刷新即丢）。 */
      giftRecentCats: ['日常', '睡眠', '照顾', '书房'],
      /* 外卖（2026-11-22，底栏第六枚）：按人一本的订单账
         { c0: [ {id, shopId, shop, items, fen, note, to, placedAt, stepAt, status, replied} ] }。
         钱仍走 settings.rpWalletByCid 那一本（跟红包/礼物同一条「余额」）；
         stepAt＝接单/路上/送到三个绝对时刻，刷新后接着算，不存倒计时。
         ⚠ 在 load 白名单里（跟 gifts/asAt 同一课：漏登记＝刷新即丢）。 */
      takeout: {},
      /* 「我的」书（2026-11-20，表情包面板第三本，言字卡 mine / mochi「我的」同款）：
         数组＝我自己攒的分组册，一组一条 { id:'gm-…', cat: 四类之一, name, list:[卡] }。
         **跟字卡库硬隔离**：XZ.pool / XZ.stickerGroups（TA 取词、抽架子的池）都不认它，
         TA 抽话摸不到这里；只有面板翻这本书、我亲手点发。真图两类照仓规只存
         idb:<key> 钥匙（字节进本机 IndexedDB），data 绝不进主档。
         ⚠ 这只桶在 load 白名单里（跟 stkFav/glyphs 同一课：漏登记＝刷新即丢）。 */
      myStk: [],
      /* 拍一拍的「我的」书（2026-11-21，表情包 myStk 同款第三本）：
         数组＝我自己攒的拍一拍分组册，一组一条 { id:'gp-…', name, list:[动作] }。
         **跟字卡库硬隔离**：XZ.pokeGroups / XZ.pokePick（TA 抽话的池）都不认它——
         TA 主动拍永远摸不到这里；只有拍一拍面板翻这本书、我亲手点发。
         没有分类那一层（拍一拍不分四类），只有组名＋句子。
         ⚠ 这只桶在 load 白名单里（跟 myStk 同一课：漏登记＝刷新即丢）。 */
      myPoke: [],
      /* 装扮权限（2026-11-19，抽屉「这一位」组的整页面板）：按人各一本，
          { ava/nick/bg:{pool,at,on}, bub:{ta,radius,on}, nextAt }。
          「当前用的」镜像在联系人本体上（avatar/name），老渲染零迁移。
          ⚠ 这只桶在 load 白名单里（跟 dailylife/gifts/asAt 同一课：
            漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
       deco: {},
        /* 字卡抽屉的随机抽取（2026-11-19，照表情包【想收到】改制）：按人各一本，
           { c0: { wish:{cards,at}, think:{cards,at} } }——「想收到的话 / 正在想的话」
           两屉各自整屉覆盖、各有一本 10 分钟冷却（at 存绝对时刻，不存倒计时）。
           ⚠ 这只桶在 load 白名单里（跟 glyphs/deco 同一课：
             漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
        cdDraw: {},
       /* 抽周边（#/box 独立整页，2026-11-19）：双向周边池——
          boxPool＝两架枚池（数组整体接档，条目带 own 分池；元数据很轻：图字节在本机 IDB）；
          boxes＝按人各一本集邮账＋付款方偏好（glyphs 同形，boxRoot 懒补厂）。
          ⚠ 两只桶都在 load 白名单里（跟 glyphs 同一课：
            漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
       boxPool: [],
       boxes: {},
       /* 跨盒收集册（往盒）：重开一盒时把那一盒的战果压成一页（own/n/got/by/hid/spent），
          新页在前。⚠ 同样在 load 白名单里。 */
       boxArchive: [],
       /* 柜子（#/cabinet，2026-11-19）：按人各一口玻璃谷子柜／娃柜。
          存 deco／items（快照）／notes／nextAt／seenAt，判定全在 js/cabinet.js。
          ⚠ 同样在 load 白名单里（漏登记＝刷新即丢，glyphs 同一课）。 */
       cabinet: {},
      /* TA 来电的那枚钟（2026-11-20，言字卡 _nextIncomingCallAt 同口径）：
         callAt＝下一次「TA 打给我」的绝对时刻（排期见 XZ.callSchedule，0/缺＝没排）。
         settings.call（通话设置）随 settings 整格走，不占独立桶。
         ⚠ callAt 在 load 白名单里（漏登记＝刷新即丢）。 */
      callAt: 0,
      /* 通话设置按人各一本（2026-11-21，言字卡 callSettingsBy 同口径 #1006）：
         callSettingsBy[cid]＝这一位自己的整本账——「单独设置」打开那一刻以全局当前值播种，
         之后各改各的；删掉键＝跟随全局。读侧一律走 XZ.callCfg(cid)（浅合并视图），
         不许直翻 data.callSettingsBy。
         ⚠ 这只桶在 load 白名单里（漏登记＝刷新即丢）。 */
      callSettingsBy: {},
      /* 夜间免打扰（2026-11-20，言字卡 night 同口径）：夜里 23:00–07:00（固定窗）
         这一档只拦【TA 主动】——主动开口／主动来信／日程往聊天里推的那一句／
         抽字符／拆盲盒／催上架；你发消息他照回，回信照到（判据见各 tick 里的闸）。
         mode：ask 每晚问我 / auto 到点自动开 / off 不用了；
         on＝现在开着（by: manual 手动｜auto 到点；到点开的那档出窗自动解，
         手动开的留着但出窗本来就不生效）；askedDay＝这一晚问过了（夜键，见 nightNightKey）。
         ⚠ night 在 load 白名单里（漏登记＝刷新即丢，callAt 同一课）。 */
      night: { mode: 'ask', on: false, by: '', askedDay: '' },
      settings: {
        /* 出厂回复节奏（v5，§11）：一问一答之间等 1~40 秒，平均二十来秒——
           像真人在那头打字，不是秒回。老档还是旧出厂 1~6 的由 load 一次性抬上来。 */
        replyMin: 1,
        replyMax: 40,
        bubbles: 2,
        /* 新消息提醒两枚开关（言字卡 deskPopup / bgNotify 同口径，各管各的）：
           deskPop  = 桌面前台通知弹窗（页面开着时顶部横幅），默认开＝与加开关前逐字相同；
           bgNotify = 浏览器后台通知弹窗（切后台时系统通知），默认关＝要用户主动给权限。
           只管新消息提醒这一条链路（notify.send / notifyFor）；操作反馈不受影响。
           老档那枚没用的 notif 保留兼容，只在 load 迁移时读一次。 */
        deskPop: true,
        bgNotify: false,
        /* 后台保活：切后台播近无声静音让回复链（setTimeout）继续走，
           后台通知才弹得出来。默认开（言字卡 bgKeepAlive 同口径），
           关掉＝省电但切后台可能收不到回话。独立于两枚通知开关。 */
        keepAlive: true,
        /* 通知来源筛选（言字卡 deskPopSrc / bgNotifySrc 同口径）：
           两套各管各的——前台横幅与后台系统通知可以只挑其中几类弹。
           三类对应三条链路：chat＝TA 回话/拍一拍，letter＝信箱来信回信，ask＝问答到点。
           缺键全开（加筛子之前就是不分来源，别把老档静音）。 */
        deskPopSrc: { chat: true, letter: true, ask: true },
        bgNotifySrc: { chat: true, letter: true, ask: true },
        /* 后台通知是否每条单独弹（言字卡 bgNotifyNoDedup 同口径）：
           默认关＝同一来源连发只留最后一条，不然一次回话三条能糊一屏。 */
        bgNotifyNoDedup: false,
        /* 前台横幅最多几行／要不要画 × 关闭钮（言字卡 deskPopRows / deskPopCloseToggle 同口径）。 */
        deskPopRows: 2,
        deskPopClose: false,
        notif: false,
        stickers: 1,
        theme: 'glass',
        season: 'winter',
        /* 静音模式（2026-11-20）：主闸，管全站出声的地方——消息音、来电铃、
           按钮触点音、语音播放、一起听的音量；只改音量不暂停你主动点的歌。
           随 settings 整格进存档，老档缺键＝没静音。开关在侧边栏「其他功能」首行。 */
        muted: false,
        /* 拍一拍：TA 回话时有多大概率改成拍你一下（0～100，出厂 10，0＝从不）。
           这是**换掉**那一轮，不是多加一条。 */
        pokeProb: 10,
        /* TA 回话的媒体掷签（2026-11-18，言字卡 ATTACH 同口径）：每条回话各掷各的——
           表情包/图片/语音＝整条换成对应真图/语音（字卡库对应类别抽一张，抽不到照常发字）；
           emoji＝整条换成一张 emoji 卡（文本类）；颜文字＝**附加**，拼在正文后面不抢正文。
           出厂：表情包 10 · 图片 5 · 语音 5 · emoji 8 · 颜文字 5；全 0＝回话永远是纯字。 */
        stickerProb: 10,
        imageProb: 5,
        voiceProb: 5,
        emojiProb: 8,
        kaomojiProb: 5,
        /* 图文并发（2026-11-19，言字卡 tsEnabled/tsMin/tsMax 同口径）：TA 的文字气泡
           可以顺带几张表情包／图片，**同一条气泡**发送。先掷「图片概率」、没中再掷
           「表情包概率」，一条只带一种；张数 tsMin~tsMax（1~10，出厂 1~3，
           言字卡 2026-10-22 用户定档同款），同一气泡里不重复抽、池子短按池子给。
           ⚠ 与上面的五枚「整条换」是两码事：换＝这条没字了；带＝字照说、图跟在下面。
           判定只在 XZ.tsAttach 一处（2026-11-19），面板只调参。 */
        tsOn: true,
        tsMin: 1,
        tsMax: 3,
        /* 表情收纳（2026-11-18；【想收到】2026-11-19 改制）：TA 发出表情包/颜文字/emoji 之后，
           这一张有概率被记进表情面板左边的【喜欢】（TA 亲手用过的）。
           【想收到】不再是概率收纳——改成面板里点一下、TA 随机抽一屉（XZ.stkWantDraw），
           旧设置键 stkWantPct 由此作废（留着的老档键不认）。
           出厂 6%——收纳是彩蛋，不该把架子塞满。 */
        stkLikePct: 6,
        /* ---------- 回话的语气与去留（2026-11-19，照言字卡 defaults.behavior 补全） ----------
           五组出厂值逐枚对齐言字卡 v32.2.9；判定在 view-chuanxun 的 reply 链与
           core 的 XZ.asTick，这里只存数。
           · quoteProb  TA 回话有概率引用你最近一条话（言字卡 doQuote 同口径）。
           · rcProb/rcRefix  TA 一批回话落地后有概率把最后一条**原地撤回**
             （kind:'revoke'，长按菜单同一种改写），撤了还有概率补发一句。
             只认普通文本/媒体气泡——红包、礼物、占卜、邀请卡不撤。
           · rnOn/rnProb + rnTipOn/rnTipProb  已读不回：回话钟到点先掷这一把，
             中了不写字、只落一行系统话（「对方已读不回」；连续第 2 次起按
             rnTipProb 换一句小注，四句照言字卡原文）。保底＝上一轮没回，
             这一轮两枚骰子都不掷、必回（等待已压到 45 秒内），连着的不回最多一次。
           · strayOn/strayProb  话没说出口（言字卡「话没挤过来」同位）：先于已读不回掷，
             命中那一轮同样只落一行、不发气泡。言字卡原句「有句话没挤过两个世界」
             带它自己的世界观，这里按站内主题册「没说出口的话」写「有句话没说出口」。
           quick 档（「让对方继续说」）不掷这两枚——点了没反应是本仓零容忍一族。 */
        quoteProb: 30,
        rcProb: 25,
        rcRefix: 35,
        rnOn: true,
        rnProb: 20,
        rnTipOn: true,
        rnTipProb: 35,
        strayOn: true,
        strayProb: 5,
        /* TA 主动开口（言字卡 as*「主动发送」同口径）：没人理他也会按
           minMin~maxMin 分钟排一次钟，到点掷 pct，中了自己说 minN~maxN 条。
           钟在 core.js 的 XZ.asTick（mailTick 同骨架），时刻记 data.asAt[cid]
           （按人各一条，load 白名单已登记）。老档缺键＝出厂值，零迁移。
           出厂区间 1~10 分（2026-11-19 用户口径：言字卡的 1~5 对单联系人站太密）。 */
        asChat: { on: true, pct: 30, minMin: 1, maxMin: 10, minN: 1, maxN: 2 },
        /* 让对方继续说（言字卡 cs-* 同款，2026-11-18）：点聊天页顶部的 TA 名字，
           让 TA 接着当前话题再说一轮。
           csTriggerName = 触发入口（唯一入口＝点顶部昵称；false＝名字不可点）；
           csNormal      = 按正常回复时间（false＝触发后立即快速回**一条**；
                           true＝按上面的 replyMin~replyMax 等待、条数照 bubbles 掷）。
           老档缺键＝defaults 兜底（开·快速一条），settings 浅并即得，无需迁移。 */
        csTriggerName: true,
        csNormal: false,
        /* 长按消息菜单里的「删除」（照 mochi 的口径，2026-11-18）：出厂**关**——
           聊天里长按一条消息出「复制 / 引用 / 撤回」，删掉一条消息是有损操作，
           要在回复设置 →【聊天】里把这枚打开，「删除」才出现在长按菜单里。
           复制/引用/撤回不受这枚开关管。老档缺键＝defaults 兜底，无需迁移。 */
        msgDelete: false,
        /* 翻历史淡出顶栏（2026-11-19 用户定的可选开关）：聊天页往上翻历史时
           把头像＋名字那一格淡到 .28 让位。默认**关**——用户先嫌它无故常驻、
           又嫌透明不好看，所以出厂任何滚动位置都是实色，只在美化设置里
           打开了才生效（判定口在 view-chuanxun 的 paintHeroDim）。
           老档缺键＝defaults 兜底（关），无需迁移。 */
        heroFade: false,
        /* 回信两枚概率（0～100，0＝从不）：引用来信 25%、提及聊天 30%。 */
        quoteLetterPct: 25,
        mentionChatPct: 30,
        /* ---------- 信箱（照言字卡那套） ----------
           TA 不再只是「等你写完才回」——到点他自己会写一封来。
           机制三层，互相正交（跟聊天的「等多久／回几条／抽哪组」同一套思路）：
             ① 什么时候写：mail.minMin ~ mail.maxMin（分钟）之间排一次钟；到点掷 mail.pct，
                没掷中就等下一次钟（不补发，也不叠着补）；
             ② 一天写几封：mail.daily（只数主动信，回信不算、也不占这个额度；0＝不写）；
             ③ 一封信多长：mail.minCards ~ mail.maxCards 张字卡拼成（拼接口径走 XZ.joinCards）。
                出厂 10~25 张、上限 999（2026-11-20 晚用户口径改小：20~50 太长读不完，
                一封信仍是一整页话，不是一两句）。
           回信那一半（我寄出之后 TA 回不回、等多久）是另一组：
             mail.replyPct（0～100，100＝每封必回）、mail.replyMin ~ mail.replyMax（秒）。
           出厂值：开 · 每天 2 封 · 掷 60% · 1~30 分钟 · 10~25 张；回信 100% · 14~34 秒。
           （言字卡出厂是「每天 1 封 · 1~60 分钟 · 20~50 张 · 回信 1~480 分钟」；这里只有一本信箱、
             站点偏轻，所以天数给 2、间隔收到 30 分钟、回信沿用序字卡原来的秒级节奏；
             一封信的张数 2026-11-20 晚定 10~25——比言字卡短一截，仍是整页话。机制一样，数不一样——面板上每一项都可调。）

           2026-11-18 照言字卡补的那几项（原先只有「张数」这一把尺，信里是清一色主字卡）：
             useKaomoji / useEmoji  颜文字、emoji 是**文本**，拼进正文（表情包/图片是图，走夹图那一组）；
             punct                  信内部拼句总闸：关着＝卡与卡固定空格，与聊天的「多字卡拼句」互不影响；
             attachSticker/Image    夹不夹「表情包」/「图片」两类真图；
             minImages~maxImages    一封信夹几张（下限 0＝有时不夹；上下都 0＝一封不夹）。 */
        mail: {
          on: true,
          daily: 2,
          pct: 60,
          minMin: 1,
          maxMin: 30,
          /* 一封信几张卡：出厂 10~25（2026-11-20 晚从 20~50 改小，用户口径「太长了」）。
             老档 2~4 与今天上午那波抬上去的 20~50 都由 load 一次性规整到 10~25（见 load 迁移）。
             联系人写信不是回消息——一封是一整页，几句就写完的信没有信的样子。 */
          minCards: 10,
          maxCards: 25,
          useKaomoji: true,
          useEmoji: true,
          punct: false,
          /* 夹不夹「表情包」/「图片」两类真图 + 张数区间 */
          attachSticker: true,
          attachImage: true,
          minImages: 0,
          maxImages: 1,
          /* TA 当面把信摊开（言字卡 mbOpenOn / mbOpenProb，出厂 开·30%）：
             落到这一位的聊天页时掷一次，掷中就把最新那封未读信当场摊开。
             关掉＝信只在信箱里躺着，等人自己点。 */
          pushOn: true,
          pushPct: 30,
          replyPct: 100,
          replyMin: 14,
          replyMax: 34
        },
        /* ---------- 今日留言（2026-11-18，原「今日一句」的下半场） ----------
           名片上那张卡的气泡就是入口：我回一句 → 掷 TA 回不回 → 等一会儿回一条。
           三枚旋钮（跟信箱回信同一套思路，判定全在 core.js 的 XZ.dailyReply / XZ.dailyTick）：
             on      TA 会回留言（关掉＝你回了也不理；留言与历史照常）；
             pct     回复概率（0~100，0＝从不）；
             minSec~maxSec  等多久（秒）。
           出厂：开 · 70% · 14~34 秒——与信箱回信同一节奏；概率不给 100 是留一点
           「TA 可以不接话」的真实感。老档缺键＝出厂值（同 rpAuto，不用迁移）。 */
        dailyMsg: { on: true, pct: 70, minSec: 14, maxSec: 34 },
        /* 多字卡拼句：出厂「开 · 38% · 2~5 张 · 随机标点 · 八枚全开」。
           （概率原先是 50%，2026-11-18 按用户口径改成 38%：默认一半回话都拼卡太重。
             拼接口径原先出厂「关＝固定空格」，同日用户实报「联系人触发拼字卡，
             每个字卡中间并没有使用标点符号」＝出厂口径把标点阉割了——照言字卡
             2026-10-22「默认是要全部打开，为什么换行没有打开」同一课，出厂改成
             rand:true＋八枚全开；老档里从没动过拼接口径的由 load 里一次性抬上来。）
           面板（app.js）写进来的就是这份，取词时算的也是这份——同一份口径。
           ⚠ 这份必须与 XZ.JOIN_SYMS（下面拼句那节）同序同员，多一个少一个都算失配。 */
        multiCard: { on: true, pct: 38, min: 2, max: 5, rand: true,
          syms: [' ', '，', '。', '！', '？', '……', '——', '\n'] },
        /* 聊天页外观。存的是预设的序号，不是任意色值 ——
           底色与字色成对给，才保证字一定落在够清楚的那一档上。
           null / 缺项＝跟随主题，不写内联变量。 */
        look: { me: null, ta: null, radius: null, veil: null },
        /* 开屏窗外那张照片（2026-11-24 十五改）：只存一把本机钥匙（'idb:bootbg-xxx'），
           字节在 IndexedDB，入口在「这台设备 → 开屏图片」（app.js 的 XZ.openBootPic）。
           空串＝没传，开屏只有天光与雪。settings 跟着存档走，导出到别的机器时
           这把钥匙指向的字节不在那边，js/boot.js 读不到就退天光，不会空窗。 */
        bootPic: '',
        /* ---------- 红包（2026-11-18 照 mochi 的发红包设计） ----------
           余额**按人一本**（2026-11-19 用户三诉「每个联系人和我各自默认 100 万」）：
           my＝我的、ta＝这位联系人的，各 1,000,000 元（单位**分**，整数才不会漂）。
           运行时账本在 rpWalletByCid[cid]，各人互不串；rpWallet 那本全局账只留作
           老档与外部兼容，不再参与收发。发红包扣发的人，领取/退回/过期进同一本。 */
        rpWallet: { my: 100000000, ta: 100000000 },
        rpWalletByCid: {},
        rpAuto: { pct: 4, daily: 5 },
        rpDay: { day: '', n: 0 },
        /* ---------- 联系人行为权限中心（2026-11-19） ----------
           抽屉顶部那一枚入口管的是「TA 会自己做什么、回话会玩什么花样」，
           不是把原来的参数再抄一份。这里只放**没有布尔总闸**的那几项；
           已有总闸的（asChat.on / mail.on / dailyMsg.on / deco.on / multiCard.on /
           rnOn / strayOn / tsOn）权限中心直接读写原来那枚键，两边永远同一份账。
           perm 桶整格跟着 settings 走白名单，老档缺键＝全开、lean＝关（零迁移）。 */
        perm: {}
      }
    };
  }

  /* ---------- 读写 ---------- */

  /* 一个组规整成新模型：{ id, name, category, scope, contactId, off, ask, cards }
     老存档（v1）只有 cat 与可选的 scope，没有 category：
       cat 一律归「主字卡」，cat==='ask' 的组留下 ask 标记（问问 TA 从那儿取句），
       scope 只有 'own' 算专属，别的都当公用；专属组补上 contactId。 */
  function normGroup(g) {
    if (!g || typeof g !== 'object') return null;
    var scope = g.scope === 'own' ? 'own' : 'public';
    var cat = XZ.CATS.indexOf(g.category) >= 0 ? g.category : '主字卡';
    var out = {
      id: g.id || XZ.uid('g'),
      name: (typeof g.name === 'string' && g.name) ? g.name : '未命名',
      category: cat,
      scope: scope,
      contactId: '',
      off: !!g.off,
      ask: g.ask !== undefined ? !!g.ask : (g.cat === 'ask'),
      /* 抽字卡的三本主题册：theme 记是哪一本，private 的册子不进通用取词池
         （秘密不能被 TA 抽去回我）。老存档没有这两枚字段，空着即可。 */
      theme: typeof g.theme === 'string' ? g.theme : '',
      private: !!g.private,
      cards: []
    };
    if (scope === 'own') out.contactId = g.contactId || 'c0';
    (Array.isArray(g.cards) ? g.cards : []).forEach(function (c) {
      if (typeof c === 'string' && c.trim()) out.cards.push(c);
      else if (c && typeof c.text === 'string' && c.text.trim()) out.cards.push(c.text);
    });
    return out;
  }

  /* 状态字卡库的「组」规整成 { id, name, cards, scope }。
     跟上面那两本书的 normGroup 不是一回事：这里没有分类，也不进 pool。
     scope 只对本册有意义：public＝每位联系人的「此刻」都抽得到；own＝只给 contactId 那位。
     （2026-11-20 用户口径：状态册也要有「公用／专属」两格。） */
  function normMiscGroup(g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    var name = (typeof g.name === 'string' && g.name.trim()) ? g.name.trim() : '分组';
    var cards = [];
    (Array.isArray(g.cards) ? g.cards : []).forEach(function (c) {
      var s = typeof c === 'string' ? c.trim() : '';
      if (s && cards.indexOf(s) < 0) cards.push(s);
    });
    var out = { id: (typeof g.id === 'string' && g.id) ? g.id : XZ.uid('sg'), name: name, cards: cards,
      scope: g.scope === 'own' ? 'own' : 'public' };
    if (out.scope === 'own') out.contactId = (typeof g.contactId === 'string' && g.contactId) ? g.contactId : 'c0';
    return out;
  }
  /* 出厂状态册（code-as-data）：卡片本体永远住 SEED_MISC，不进存档。
     存档里只记「哪些关掉了」「哪组被改过名」——所以出厂句子以后能一直跟着版本更新。 */
  function seedMiscGroups() { return (window.SEED_MISC && window.SEED_MISC.status) || []; }
  function normMiscPreset(p) {
    p = (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
    var out = { use: p.use !== false, off: {}, names: {} };
    seedMiscGroups().forEach(function (s) {
      var arr = (p.off && Array.isArray(p.off[s.id])) ? p.off[s.id] : [];
      var keep = [];
      arr.forEach(function (c) {
        var t = typeof c === 'string' ? c.trim() : '';
        if (t && s.cards.indexOf(t) >= 0 && keep.indexOf(t) < 0) keep.push(t);
      });
      if (keep.length) out.off[s.id] = keep;
      var nm = (p.names && typeof p.names[s.id] === 'string') ? p.names[s.id].trim() : '';
      if (nm) out.names[s.id] = nm;
    });
    return out;
  }
  /* 老档（v8 及以前）把出厂组和用户组混在一册里。拆成两本：
     - id 认得出来的出厂组 → 回填成预设的「关掉了哪几句」「改成过什么名」；
       组里用户另加的句子搬进「我的添加」（公用），一句不丢。
     - 认不出来的组（含 v6 平铺升上来的「常用」）→ 我的添加 · 公用。
     - v7/v8 分组档里整组不见了的出厂组＝用户删过它 → 那组全部记为关掉（可再打开）；
       整册被删空 → 预设总闸关掉（用户清了库，别一刷新又全回来）。
       只跑一次（presetVer），跑完 status 里就只剩我的组了。 */
  function migrateMiscLegacy(d, raw) {
    var preset = d.misc.statusPreset;
    var gs = d.misc.status;
    var hadMisc = !!(raw && raw.misc && typeof raw.misc === 'object');
    var rawList = (hadMisc && Array.isArray(raw.misc.status)) ? raw.misc.status : [];
    var grouped = rawList.some(function (x) { return x && typeof x === 'object' && !Array.isArray(x); });
    var seeds = seedMiscGroups();
    var seen = {}, out = [];
    gs.forEach(function (g) {
      var seed = null;
      for (var i = 0; i < seeds.length; i++) if (seeds[i].id === g.id) { seed = seeds[i]; break; }
      if (!seed) { out.push(g); return; }
      seen[seed.id] = true;
      var off = preset.off[seed.id] || (preset.off[seed.id] = []);
      seed.cards.forEach(function (c) { if (g.cards.indexOf(c) < 0 && off.indexOf(c) < 0) off.push(c); });
      var extra = g.cards.filter(function (c) { return seed.cards.indexOf(c) < 0; });
      if (extra.length) out.push({ id: XZ.uid('sg'), name: g.name, cards: extra, scope: 'public' });
      if (g.name && g.name !== seed.name) preset.names[seed.id] = g.name;
    });
    if (hadMisc) {
      if (!gs.length) preset.use = false;
      else if (grouped) {
        seeds.forEach(function (s) {
          if (seen[s.id]) return;
          var off = preset.off[s.id] || (preset.off[s.id] = []);
          s.cards.forEach(function (c) { if (off.indexOf(c) < 0) off.push(c); });
        });
      }
    }
    d.misc.status = out;
    d.misc.presetVer = 1;
  }

  /* 老档 status 是一整串 string[]（v6 及以前）；升成一组「常用」，一句不丢。
     也顺手接住半新半旧（字符串和组对象混着放）的脏档。空数组保持空，
     用户自己删空的册子别又塞回出厂卡。 */
  function normMiscStatus(v) {
    if (!Array.isArray(v)) return [];
    var out = [], loose = null;
    v.forEach(function (item) {
      if (typeof item === 'string') {
        var s = item.trim();
        if (!s) return;
        if (!loose) { loose = { id: XZ.uid('sg'), name: '常用', cards: [], scope: 'public' }; out.push(loose); }
        if (loose.cards.indexOf(s) < 0) loose.cards.push(s);
        return;
      }
      var g = normMiscGroup(item);
      if (g) out.push(g);
    });
    return out;
  }

  /* 群成员名单规整（2026-11-21）：[{id, name}]，id 不能空。
     normContact 与 setContact（编辑器整份重存）共用这一把尺。 */
  function normMembers(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var mid = String(x.id || '').trim();
      if (!mid) return;
      out.push({ id: mid, name: String(x.name == null ? '' : x.name).trim() });
    });
    return out;
  }

  /* 一位联系人规整一下：id 不能空，名字不能空（出厂叫「联系人」） */
  function normContact(c, i) {
    if (!c || typeof c !== 'object') return null;
    var m = (c.me && typeof c.me === 'object') ? c.me : {};
    /* 群聊（2026-11-21，言字卡 chats.js 同款伪联系人模型）：
       群＝contacts 里一条 kind:'group' 的记录，同一本 chats[id] 账。
       members＝[{id, name}]：id 活查（头像/改名跟人走），
       name 是**快照**——那位联系人被删了，群里的历史署名仍念得出（言字卡
       「群里仍会署这名」同口径；按 id 存所以不用言字卡那套重名守卫）。
       ⚠ 这两格必须在这里落形，漏了＝刷新即丢（normContact 不认识的键活不过 load）。 */
    return {
      id: c.id || ('c' + i),
      name: String(c.name == null ? '' : c.name).trim() || '联系人',
      sign: typeof c.sign === 'string' ? c.sign : '',
      avatar: typeof c.avatar === 'string' ? c.avatar : '',
      /* 称呼（2026-11-18）：'he' | 'she' | ''。空串＝没设置＝全站写中性的「TA」。
         脏值一律当没设置过，别让一个拼错的字把整站称呼带跑。 */
      gender: (c.gender === 'he' || c.gender === 'she') ? c.gender : '',
      /* 当前状态：名片上「此刻」那句，从 misc.status 抽出来后钉在这一位身上。
         老档没有就是空，名片打开时现抽一张，不强行给旧联系人写死一句。 */
      status: typeof c.status === 'string' ? c.status : '',
      /* 群标记（2026-11-21）：只认 'group'，别的（含缺省）都是单聊。
         群不认称呼/状态/装扮那套——那些是「一位人」的事。 */
      kind: c.kind === 'group' ? 'group' : 'single',
      members: normMembers(c.members),
      me: {
        name: typeof m.name === 'string' ? m.name.trim() : '',
        avatar: typeof m.avatar === 'string' ? m.avatar : ''
      }
    };
  }

  /* 气泡 CSS 改名迁移（2026-11-21，向 mochi 格式看齐）：
     旧名 → 新名一张表：.bub → .msg-bubble、.bub-quote → .msg-quote、
     .msg.mine → .msg.msg-out、.msg.ta → .msg.msg-in、
     --me-bg/--me-text → --msg-out-bg/--msg-out-ink、
     --ta-bg/--ta-text → --msg-in-bg/--msg-in-ink、
     --radius-bubble → --chat-bubble-radius、--chat-pad → --chat-bubble-pad。
     存量用户 CSS（装扮权限的气泡方案池、自己调那格手写 CSS）里写着旧名字的，
     load 与 cfg 各过一遍这里改写；幂等——新名字不会再命中旧模式，跑多少遍一样。 */
  XZ.migrateBubCss = function (s) {
    if (typeof s !== 'string' || !s) return s;
    if (!/\.bub|\.msg\.mine|\.msg\.ta\b|--me-bg|--me-text|--ta-bg|--ta-text|--radius-bubble|--chat-pad/.test(s)) return s;
    return s
      .replace(/\.bub-quote(?![\w-])/g, '.msg-quote')
      .replace(/\.bub(?![\w-])/g, '.msg-bubble')
      .replace(/\.msg\.mine(?![\w-])/g, '.msg.msg-out')
      .replace(/\.msg\.ta(?![\w-])/g, '.msg.msg-in')
      .replace(/--me-bg\b/g, '--msg-out-bg')
      .replace(/--me-text\b/g, '--msg-out-ink')
      .replace(/--ta-bg\b/g, '--msg-in-bg')
      .replace(/--ta-text\b/g, '--msg-in-ink')
      .replace(/--radius-bubble\b/g, '--chat-bubble-radius')
      .replace(/--chat-pad\b/g, '--chat-bubble-pad');
  };

  XZ.load = function () {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
    var d = defaults();
    var rawVer = 0;
    if (raw && typeof raw === 'object') {
      rawVer = raw.ver || 1;
      /* player（一起听，2026-11-18）整格照收：形状由 js/player.js 的 plRoot ∶ plCfg 现场清洗，
         这里不做深合并（tracks 是数组，浅合并会把两条账叠坏）。 */
      /* dailylife / dlCustom / dlLib / dlPreset / gifts（日程、老自添日程卡、日程字卡库、礼物册）：
         之前漏在白名单外——存档写进去了，load 时整桶扔掉，刷新即丢。
         量具 tools/_smoke_dl_lib.cjs 实抓：自添的日程句刷新后不见了。
         dlCustom 是老桶（2026-11-20 起由 dlLib 接手，load 里搬完就摘）。 */
         ['me', 'settings', 'chats', 'xinxun', 'seen', 'daily', 'dailyLog', 'cardSrc', 'player', 'stkFav', 'myStk', 'myPoke',
           'dailylife', 'dlCustom', 'dlLib', 'dlPreset', 'gifts', 'giftRecentCats', 'glyphs', 'deco', 'cdDraw', 'boxPool', 'boxes', 'boxArchive', 'cabinet', 'spirit', 'period', 'anniv', 'calls', 'minimax', 'callAt', 'night', 'callSettingsBy', 'takeout'].forEach(function (k) {
        if (raw[k] === undefined || raw[k] === null) return;
        if (typeof raw[k] === 'object' && !Array.isArray(raw[k]) && d[k] && typeof d[k] === 'object') {
          d[k] = Object.assign(d[k], raw[k]);
        } else {
          d[k] = raw[k];
        }
      });
      /* 老档迁移：旧版「通知→申请」按钮点过会把 notif 写成 true，那时后台通知是弹的。
         两枚新开关是后加的，老档里没有 → defaults 已给 deskPop:true / bgNotify:false。
         这里把 notif:true 的老用户升级成 bgNotify:true，保持他们原本收得到后台通知，
         不因为升级到开关版就静音；新档 notif 恒 false，走不到这一支。 */
      if (raw.settings && raw.settings.notif === true) d.settings.bgNotify = true;
      /* 余额出厂值从 520 元抬到 100 万元（2026-11-19 用户口径：我和每个联系人初始各一百万）。
         这是**老全局账**的一次性迁移，留着给仍直接读 rpWallet 的老代码看；
         真正的运行时账本在 rpWalletByCid[cid]，每位首次进来一律 100 万起账（见 XZ.rpWallet）。 */
      if (raw.settings && raw.settings.rpWallet && typeof raw.settings.rpWallet === 'object') {
        var rw = raw.settings.rpWallet;
        if (rw.my === 52000 && rw.ta === 52000) {
          d.settings.rpWallet = { my: 100000000, ta: 100000000 };
        }
      }
      /* 多字卡概率的出厂值从 50% 调成 38%（2026-11-18 用户口径）。
         旧档里存着的那份 50 是「面板从没动过」的老出厂值——原样接着跑的话，
         用户刷多少次都还是 50%，会以为新出厂值没生效，所以这里一次性升到 38。
         动过这一组的（关掉过 / 调过张数 / 换了符号或开了随机标点）一个数都不碰：
         那是他自己设的，不是出厂值。 */
      if (raw.settings && raw.settings.multiCard && typeof raw.settings.multiCard === 'object') {
        var omc = raw.settings.multiCard;
        var factory50 = omc.pct === 50 && omc.min === 2 && omc.max === 5 &&
          omc.on !== false && omc.rand !== true &&
          Array.isArray(omc.syms) && omc.syms.length === 1 && omc.syms[0] === ' ';
        if (factory50) {
          d.settings.multiCard = Object.assign({}, d.settings.multiCard, { pct: 38 });
        }
        /* 拼接随机标点的出厂值从「关（固定空格）」改成「开 · 八枚全开」（2026-11-18 用户实报
           「联系人触发拼字卡，每个字卡中间并没有使用标点符号」＝出厂把标点阉割了）。
           老档里 rand 不是 true、符号池还是出厂旧档那一份 [' '] 的＝从没动过拼接口径，
           一次性抬到新出厂；开过随机标点或换过符号的＝他自己设的口径，一个键都不碰
           （哪怕他后来又把 rand 关了——那也是他关的，不替他做主）。 */
        if (omc.rand !== true && Array.isArray(omc.syms) &&
            omc.syms.length === 1 && omc.syms[0] === ' ') {
          d.settings.multiCard = Object.assign({}, d.settings.multiCard,
            { rand: true, syms: [' ', '，', '。', '！', '？', '……', '——', '\n'] });
        }
      }
      /* 出厂回复节奏从 1~6 抬到 1~40（v5，§11）：老档里还是旧出厂那一档
         （replyMin 1 / replyMax 6，一个数都没动过）的一次性抬上去；
         用户自己调过的（哪怕只改一个数）一律不动，别做「全部重置成出厂」。
         判据照上面 multiCard 那支：认值不认 ver。 */
      if (raw.settings && typeof raw.settings === 'object' &&
          raw.settings.replyMin === 1 && raw.settings.replyMax === 6) {
        d.settings.replyMin = 1;
        d.settings.replyMax = 40;
      }
      /* 一封信的张数出厂两改（认值不认 ver，与上面 replyMin 那支同一判据）：
         ① 2026-11-20 白天：2~4 抬到 20~50；② 2026-11-20 晚：20~50 改小到 10~25。
         老档里只要还是**出厂那一对**（2/4 或 20/50——20/50 只可能是白天那波
         迁移写的，不是用户手调的）都一次性规整到 10~25；自己调过的（哪怕只改一头）
         一律不动。 */
      if (raw.settings && typeof raw.settings === 'object' &&
          raw.settings.mail && typeof raw.settings.mail === 'object') {
        var om = raw.settings.mail;
        if ((om.minCards === 2 && om.maxCards === 4) ||
            (om.minCards === 20 && om.maxCards === 50)) {
          d.settings.mail = Object.assign({}, d.settings.mail, { minCards: 10, maxCards: 25 });
        }
      }
      /* profile 只剩背景照那几张图；名字与头像在 v3 搬进了 contacts。 */
      if (raw.profile && typeof raw.profile === 'object' && raw.profile.pics && typeof raw.profile.pics === 'object') {
        d.profile.pics = Object.assign(d.profile.pics, raw.profile.pics);
      }
      /* pics 拆键（2026-11-18）：新键盖在主档老份之上；主档里还躺着老份而新键不在
         （拆键前的旧档、整档导入刚写进来的），标一次迁移——下一次 persist 把它挪过去。 */
      var legacyPics = !!(raw && raw.profile && raw.profile.pics && typeof raw.profile.pics === 'object');
      try {
        var rawPics = localStorage.getItem(PKEY);
        if (rawPics) {
          var pp = JSON.parse(rawPics);
          if (pp && typeof pp === 'object') d.profile.pics = Object.assign(d.profile.pics, pp);
        } else if (legacyPics) {
          picsDirty = true;
        }
      } catch (e) {}
      if (Array.isArray(raw.letters)) d.letters = raw.letters;
      /* 信箱那两只钟是顶层的裸数字，不在上面那份白名单里，得单独接回来——
         漏了它，刷新一次「下一封大约什么时候到」就重新掷一遍，永远等不到。 */
      if (typeof raw.mailNextAt === 'number' && isFinite(raw.mailNextAt)) d.mailNextAt = raw.mailNextAt;
      if (typeof raw.mailReplyAt === 'number' && isFinite(raw.mailReplyAt)) d.mailReplyAt = raw.mailReplyAt;
      if (typeof raw.mailReplyCid === 'string') d.mailReplyCid = raw.mailReplyCid;
      /* 按人那一本钟：只接干净的数字，脏值一律丢掉（读侧会自己重排） */
      if (raw.mailAt && typeof raw.mailAt === 'object' && !Array.isArray(raw.mailAt)) {
        Object.keys(raw.mailAt).forEach(function (k) {
          var v = raw.mailAt[k];
          if (typeof v === 'number' && isFinite(v)) d.mailAt[k] = v;
        });
      }
      /* TA 主动开口那只钟（asAt）同一口径：按人、只接干净的数字（2026-11-19）。 */
      if (raw.asAt && typeof raw.asAt === 'object' && !Array.isArray(raw.asAt)) {
        Object.keys(raw.asAt).forEach(function (k) {
          var v = raw.asAt[k];
          if (typeof v === 'number' && isFinite(v)) d.asAt[k] = v;
        });
      }
      /* 回话在途的那只钟（cxReplyAt，2026-11-19）：{cid, at, dice}。
         不接回来＝刷新一次在途的回话轮就永远没了（没有回话也没有已读不回，
         用户口径「被截断了」）；形状不干净一律丢，读侧宁可少一轮也不乱掷。 */
      if (raw.cxReplyAt && typeof raw.cxReplyAt === 'object' && !Array.isArray(raw.cxReplyAt) &&
          typeof raw.cxReplyAt.at === 'number' && isFinite(raw.cxReplyAt.at) &&
          typeof raw.cxReplyAt.cid === 'string' && raw.cxReplyAt.cid) {
        d.cxReplyAt = { cid: raw.cxReplyAt.cid, at: raw.cxReplyAt.at, dice: raw.cxReplyAt.dice === true };
      }
      if (Array.isArray(raw.groups) && raw.groups.length) d.groups = raw.groups.map(normGroup).filter(Boolean);
      if (raw.activeChat) d.activeChat = raw.activeChat;
      /* v2 → v3：把原来那一位（profile.name/avatar/sign）搬成 contacts[0]。
         老档里的「南屿」是出厂名，用户从没改过 —— 正好借这次统一成「联系人」；
         改过名字的（不是出厂名）原样留着，别动人家起的名。 */
      if (Array.isArray(raw.contacts) && raw.contacts.length) {
        d.contacts = raw.contacts.map(normContact).filter(Boolean);
      } else {
        var old = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
        var oldName = String(old.name == null ? '' : old.name).trim();
        var keepName = oldName && oldName !== '南屿';
        d.contacts = [{
          id: 'c0',
          name: keepName ? oldName : '联系人',
          sign: keepName && typeof old.sign === 'string' ? old.sign : '',
          avatar: keepName && typeof old.avatar === 'string' ? old.avatar : '',
          gender: ''
        }];
      }
      /* 周边门铃句的历史文案迁移（2026-11-19 用户实报「替他付了，这不是他自己付的吗」）：
         旧版 TA 拆我周边写的是「替 TA 付了 X 元」（读着像我替他垫钱），
         源码 19:46 已改成「从自己的余额付了」，但历史消息是生成时写死进存档的，
         不改就一直是旧措辞。只改同时含「周边架」与「替TA/他/她付了」的那句——
         这是周边付款文案独有的形状，别的消息碰不到。已改正的（不再含「替…付了」）零改动。 */
      if (d.chats && typeof d.chats === 'object') {
        Object.keys(d.chats).forEach(function (ck) {
          var ms = d.chats[ck] && d.chats[ck].msgs;
          if (!Array.isArray(ms)) return;
          /* 2026-11-20 用户实报：上架周边是自己干的，聊天里那行「TA 把这批 N 张
             归进了周边架」不该出现。代码已不再落这句，存量档里已有的也一并清掉
             （这句没挂卡、没有载荷，整条删掉不牵连别的）。 */
          for (var di = ms.length - 1; di >= 0; di--) {
            var dm = ms[di];
            if (dm && dm.from === 'system' && /归进了周边架/.test(dm.text || '')) ms.splice(di, 1);
          }
          ms.forEach(function (m) {
            if (!m || typeof m.text !== 'string') return;
            /* 判据＝周边卡（kind:box）或周边门铃句（system + 周边动词）+ 旧措辞。
               最终赏/隐藏款那几句 verb 里没有「周边架」，所以认周边动词那一族
               （周边架/拆出/拆走/带走），一个变体都不漏；普通 system 句里的
               「替他付了饭钱」、普通聊天的「我替TA付了货款」都够不着。 */
            var isBoxCard = m.kind === 'box';
            var isBoxBell = m.from === 'system' && /周边架|拆出|拆走|带走/.test(m.text);
            if (!isBoxCard && !isBoxBell) return;
            if (/替\s*(TA|ta|他|她)\s*付了/.test(m.text)) {
              m.text = m.text.replace(/替\s*(TA|ta|他|她)\s*付了/g, '从自己的余额付了');
            }
            /* 2026-11-20 用户实报：历史门铃句「从自己的余额付了」在聊天里
               分不清是谁的钱，「拆走」也像拿走而不是抽。这里只动周边门铃
               这一族（system + 周边动词），统一成「抽到 / 用 TA 的余额付了」。 */
            if (isBoxBell) {
              m.text = m.text
                .replace(/拆走一枚/g, '抽到一枚')
                .replace(/拆出了最终赏/g, '抽到了最终赏')
                .replace(/拆出了隐藏款/g, '抽到了隐藏款')
                .replace(/从自己的余额付了/g, '用 TA 的余额付了')
                .replace(/——这一盒到此拆完/g, '——这一盒抽完了')
                .replace(/，顺手带走$/, '，免费带走');
            }
          });
        });
      }
    }
    /* 其他功能字卡库：合档、规整放块外。2026-11-20 起拆两层：
       「系统预设」的卡片本体永远来自 SEED_MISC（不进存档，只记停用/改名），
       「我的添加」才住 d.misc.status（每组带 scope: public/own）。
       新档天生就有预设目录；老档由 migrateMiscLegacy 一次性拆开。 */
    if (raw && raw.misc && typeof raw.misc === 'object') {
      d.misc = Object.assign(d.misc || {}, raw.misc);
    }
    if (!d.misc || typeof d.misc !== 'object') d.misc = {};
    if (!Array.isArray(d.misc.status)) d.misc.status = [];
    d.misc.status = normMiscStatus(d.misc.status);
    d.misc.statusPreset = normMiscPreset(d.misc.statusPreset);
    if (!d.misc.presetVer) migrateMiscLegacy(d, raw);
    /* 日程字卡库升级（2026-11-20）：自添卡由「按人一棵平铺树」改成
       「两本书 × 三类 × 分组」。老卡一句不丢，全搬进专属书「常用」组；
       搬过就把老桶摘掉，不再回填。认值不认 ver：raw 里有老桶、dlLib 还没立过
       （没有 v）才搬——用户后来把自己的卡删光，不会因为老桶还在又被塞回来。 */
    (function () {
      var legacy = raw && raw.dlCustom;
      var hadLib = raw && raw.dlLib && typeof raw.dlLib === 'object' && raw.dlLib.v;
      if (legacy && !hadLib) {
        var lib = (raw.dlLib && typeof raw.dlLib === 'object') ? raw.dlLib : {};
        if (!lib.pub || typeof lib.pub !== 'object' || Array.isArray(lib.pub)) lib.pub = {};
        if (!lib.own || typeof lib.own !== 'object' || Array.isArray(lib.own)) lib.own = {};
        Object.keys(legacy).forEach(function (cid) {
          var src = legacy[cid];
          if (!src || typeof src !== 'object' || Array.isArray(src)) return;
          if (!lib.own[cid] || typeof lib.own[cid] !== 'object' || Array.isArray(lib.own[cid])) lib.own[cid] = {};
          XZ.DL_KINDS.forEach(function (kind) {
            var arr = Array.isArray(src[kind]) ? src[kind] : [];
            if (!arr.length) return;
            if (!Array.isArray(lib.own[cid][kind])) lib.own[cid][kind] = [];
            var gs = lib.own[cid][kind];
            var g = null;
            gs.forEach(function (x) { if (!g && x && x.name === '常用') g = x; });
            if (!g) { g = { id: XZ.uid('dg'), name: '常用', cards: [] }; gs.push(g); }
            if (!Array.isArray(g.cards)) g.cards = [];
            arr.forEach(function (s) {
              var v = String(s == null ? '' : s).trim();
              if (v && g.cards.indexOf(v) < 0) g.cards.push(v);
            });
          });
        });
        lib.v = 1;
        d.dlLib = lib;
      }
      if (!d.dlLib || typeof d.dlLib !== 'object' || Array.isArray(d.dlLib)) d.dlLib = { pub: {}, own: {} };
      d.dlLib.v = 1;
      delete d.dlCustom;
    })();
    if (!d.contacts || !d.contacts.length) d.contacts = [normContact({ id: 'c0', name: '联系人' }, 0)];
    /* activeChat 必须真的存在，否则聊天页会对着一个空 id 记账 */
    if (!d.contacts.some(function (c) { return c.id === d.activeChat; })) d.activeChat = d.contacts[0].id;
    if (!d.groups || !d.groups.length) {
      d.groups = (window.SEED_GROUPS || []).map(function (g) { return normGroup(clone(g)); }).filter(Boolean);
    }
    /* v1 过来的老库没有颜文字/emoji 组：补上出厂那两组，表情包面板不至于空掉 */
    if (rawVer && rawVer < 2) {
      (window.SEED_GROUPS || []).forEach(function (s) {
        if (s.category !== '颜文字' && s.category !== 'emoji') return;
        var has = d.groups.some(function (g) { return g.category === s.category; });
        if (!has) d.groups.push(normGroup(clone(s)));
      });
    }
    /* v3 → v4：拍一拍以前是「点一下就发一句死文案」，没有可挑的动作。
       老库整类空着时补上出厂那组，拍一拍面板才有东西可选（只补这一次）。 */
    if (rawVer && rawVer < 4) {
      var hasPoke = d.groups.some(function (g) { return g && g.category === '拍一拍'; });
      if (!hasPoke) {
        (window.SEED_GROUPS || []).forEach(function (s) {
          if (s.category === '拍一拍') d.groups.push(normGroup(clone(s)));
        });
      }
    }
    /* v4 → v5：抽字卡改成三本主题册（没说出口的话 / 想收到的话 / 秘密）。
       老库那组「没说出口」直接升格成第一本，卡一张不丢；另两本按出厂补种。 */
    if (rawVer && rawVer < 5) {
      var byId = function (id) {
        for (var i = 0; i < d.groups.length; i++) if (d.groups[i] && d.groups[i].id === id) return d.groups[i];
        return null;
      };
      var oldReason = byId('g-reason');
      if (oldReason && !byId('d-unsaid')) {
        oldReason.id = 'd-unsaid';
        if (oldReason.name === '没说出口') oldReason.name = '没说出口的话';
        oldReason.theme = 'unsaid';
      }
      (window.SEED_GROUPS || []).forEach(function (s) {
        if (!s.theme || s.theme === 'unsaid') return;
        if (!byId(s.id)) d.groups.push(normGroup(clone(s)));
      });
    }
    /* 字卡库预设卡清理（2026-11-20「系统预设字卡删掉，出厂即空库」）：
       老档里 id 对得上退役清册（SEED_RETIRED_GROUPS）的组，按句对号摘走出厂那句——
       往预设组里添过自己卡的，自己的卡留住；摘完空了的组连壳一起删。
       状态字卡库（misc.status）与日程字卡库不在此列，一动不动。
       **认值不认 ver**（2026-11-20 晚改）：原先挂在 rawVer<8 上跑一次，但白天有中间版本
       已经把 ver 落成 8、清卡代码却是晚上才进来的——这种档 ver 已经是 8，清理永远不跑，
       字卡库里留着一整批出厂卡，TA 的信照抽不误（「信里有内容根本不在库里」的真因）。
       这支本身幂等：只摘清册里点名的那些句，跑多少遍结果一样，所以不再看 ver。 */
    if (window.SEED_RETIRED_GROUPS && window.SEED_RETIRED_GROUPS.length) {
      var keptGroups = [];
      (d.groups || []).forEach(function (g) {
        if (!g) return;
        var seed = null;
        window.SEED_RETIRED_GROUPS.forEach(function (s) {
          if (!seed && s.id === g.id) seed = s;
        });
        if (!seed) { keptGroups.push(g); return; }
        var preset = {};
        (seed.cards || []).forEach(function (c) { if (c) preset[c] = 1; });
        g.cards = (g.cards || []).filter(function (c) { return c && !preset[c]; });
        if (g.cards.length) keptGroups.push(g);
      });
      d.groups = keptGroups;
    }
    if (!d.chats || typeof d.chats !== 'object') d.chats = {};
    d.contacts.forEach(function (c) {
      if (!d.chats[c.id]) d.chats[c.id] = { id: c.id, msgs: [] };
    });
    /* 存量气泡 CSS 改名迁移（2026-11-21，见 XZ.migrateBubCss 上面那段注释）：
       装扮权限的气泡方案池里还写着 .bub / --me-bg 这些旧名字的，在这里改写。 */
    if (d.deco && typeof d.deco === 'object') {
      Object.keys(d.deco).forEach(function (cid) {
        var b = d.deco[cid] && d.deco[cid].bub;
        if (!b || !Array.isArray(b.pool)) return;
        b.pool.forEach(function (s) {
          if (s && typeof s.css === 'string') s.css = XZ.migrateBubCss(s.css);
        });
      });
    }
    XZ.data = d;
    return d;
  };

  /* 落盘：存不下（配额满、隐私模式禁用 localStorage）时**不能再装作存好了**。
     以前 catch 里什么都不做，结果「上传的背景照当场看着换上了，刷新又回去了」——
     用户只会觉得上传没生效。现在记一枚 saveBad，flush 把成败交回调用方，
     换图那几处据此弹一句话（别让人第二天才发现丢了）。 */
  var saveT = null, saveBad = false;
  function persist() {
    var d = XZ.data;
    var pics = (d.profile && d.profile.pics) ? d.profile.pics : null;
    var okPics = true, okMain = true;
    /* pics 键先写：写不成（配额满）就别动主档——旧档还是完整的一份，
       这时候把主档盖掉等于亲手把唯一一份背景照销毁。 */
    if (picsDirty) {
      try { localStorage.setItem(PKEY, JSON.stringify(pics || {})); picsDirty = false; }
      catch (e) { okPics = false; }
    }
    if (okPics) {
      /* 主档序列化前把 pics 摘出去（同步窗口内没人读它），大 base64 不再跟着走 */
      if (pics) { try { d.profile.pics = undefined; } catch (e) {} }
      try { localStorage.setItem(KEY, JSON.stringify(d)); }
      catch (e) { okMain = false; }
      if (pics) d.profile.pics = pics;
    }
    saveBad = !(okMain && okPics);
    return okMain && okPics;
  }
  XZ.saveBad = function () { return saveBad; };
  XZ.save = function () {
    if (saveT) clearTimeout(saveT);
    saveT = setTimeout(function () {
      saveT = null;
      persist();
    }, 120);
  };
  XZ.flush = function () {
    if (saveT) { saveT = null; clearTimeout(saveT); }
    return persist();
  };
  /* 有没有还没落盘的防抖挂着（pagehide 兜底用）：没有就别写——
     离场时无条件 persist 会把别人刚写进 localStorage 的东西盖掉
     （量具注档、外部工具都吃这个亏），闲着没事也别白白全量序列化一遍。 */
  XZ.savePending = function () { return !!saveT; };
  XZ.touch = function () {
    XZ.save();
    try { document.dispatchEvent(new CustomEvent('xz:data')); } catch (e) {}
  };

  /* ---------- 联系人行为权限中心：一张表、一把尺 ----------
     ⚠ 这是「权限」不是「参数」：参数（概率、等待、条数）继续在回复设置里调，
     这里只有开／关。key 指向原来那枚布尔时，两边读写的是同一处，不存副本；
     key 为空的落在 settings.perm，由各判定点用 XZ.permOn 读。
     group：initiative＝TA 主动做的事 / manner＝TA 回话的花样 / entry＝界面入口。
     def 缺省为 true；只有 lean（精简入口）与 deco（装扮，照原厂要亲手授权）为 false。 */
  /* go＝这行的「细调」跳转：概率、等待时长这些参数不搬进来（那是「权限」不是「参数」），
     点了直接跳去管它的那块设置。没有 go 的行＝没有可调参数，只给开关。 */
  XZ.PERMS = [
    { id: 'asChat',    group: 'initiative', name: 'TA 主动开口',       desc: '没人说话时自己也讲两句',         go: { p: 'rp', tab: 'chat', a: 'TA 主动开口' }, key: 'asChat.on' },
    { id: 'mailWrite', group: 'initiative', name: 'TA 主动写信',       desc: '信箱里按自己的节奏寄信来',       go: { p: 'rp', tab: 'mail' }, key: 'mail.on' },
    { id: 'mailPush',  group: 'initiative', name: '当面摊开信',         desc: '来信当场在聊天页展开',           go: { p: 'rp', tab: 'mail' }, key: 'mail.pushOn' },
    { id: 'dailyReply',group: 'initiative', name: '回每日留言',         desc: '你在状态页留言，TA 会接一句',       go: { p: 'rp', tab: 'dm' }, key: 'dailyMsg.on' },
    { id: 'deco',      group: 'initiative', name: 'TA 自己换装扮',     desc: '从你授权的池子里换头像等',       go: { p: 'deco' }, key: 'deco.on', def: false },
    { id: 'rpAuto',    group: 'initiative', name: 'TA 自动发红包',     desc: '回完话有概率顺手发一枚',         go: { p: 'rpauto' }, key: '' },
    { id: 'dlAuto',    group: 'initiative', name: '日程自动更新',       desc: '日程那三句隔几小时自己换',       key: '' },
    { id: 'glyph',     group: 'initiative', name: 'TA 抽到字符',       desc: '隔 2~5 小时抽一枚字符给你（每天最多 2 枚）', key: '' },
    { id: 'box',       group: 'initiative', name: 'TA 来抽你的周边',   desc: '隔一阵来你的周边架拆你上架的周边', key: '' },
    { id: 'cabinet',   group: 'initiative', name: 'TA 来摆柜子',       desc: '把拆到的周边摆进柜子，偶尔压一张纸条', key: '' },
    /* TA 自己买周边（2026-11-20 夜起家，2026-11-21 扩成四渠道）：不从 TA 上架的池子里出，
       是自己花自己的钱买的日常——逛店（确定性）、网购（等快递）、定制（等工期）三条路
       都归这一枚开关；抽赏那条路归 box（来抽我的周边）。
       与 box 是两条手：一条是「来我这儿拆」，一条是「自己上街入手」。 */
    { id: 'shop',      group: 'initiative', name: 'TA 自己去买周边',   desc: '隔一阵自己逛店、网上下单、定制谷子——花自己的余额', key: '' },
    { id: 'player',    group: 'initiative', name: '一起听里 TA 搭话',  desc: '放歌时邀请、切歌、说词',         go: { p: 'pl' }, key: '' },

    { id: 'multiCard', group: 'manner',     name: '多字卡拼成一句',     desc: '一条回话可能由几张卡拼成',       go: { p: 'rp', tab: 'chat', a: '多字卡拼句' }, key: 'multiCard.on' },
    { id: 'rnOn',      group: 'manner',     name: '已读不回',           desc: '偶尔看见了先不回你',             go: { p: 'rp', tab: 'chat', a: '回不回那一轮' }, key: 'rnOn' },
    { id: 'strayOn',   group: 'manner',     name: '话没说出口',         desc: '偶尔有句话想说又没说',           go: { p: 'rp', tab: 'chat', a: '回不回那一轮' }, key: 'strayOn' },
    { id: 'quote',     group: 'manner',     name: '引用你的话',         desc: '回话挂上你最近一句引用',         go: { p: 'rp', tab: 'chat', a: 'TA 的语气' }, key: '' },
    { id: 'recall',    group: 'manner',     name: 'TA 撤回又补发',     desc: '发出的话有时撤了再补',           go: { p: 'rp', tab: 'chat', a: 'TA 的语气' }, key: '' },
    { id: 'poke',      group: 'manner',     name: '用拍一拍代替回话',   desc: '这一轮不写字，拍你一下',         go: { p: 'rp', tab: 'chat', a: '拍一拍' }, key: '' },
    { id: 'mediaWhole',group: 'manner',     name: '整条换成图或语音',   desc: '回话偶尔是表情包／图片／语音',   go: { p: 'rp', tab: 'chat', a: 'TA 发什么' }, key: '' },
    { id: 'kaomoji',   group: 'manner',     name: '正文后附颜文字',     desc: '说完一句再附一张颜文字',         go: { p: 'rp', tab: 'chat', a: 'TA 发什么' }, key: '' },
    { id: 'attach',    group: 'manner',     name: '文字气泡附带图片',   desc: '字照说，气泡下面跟几张图',       go: { p: 'rp', tab: 'chat', a: 'TA 发什么' }, key: 'tsOn' },
    { id: 'stkFav',    group: 'manner',     name: '自动收进表情架子',   desc: '用过的表情记进【喜欢】',         go: { p: 'rp', tab: 'chat', a: '表情收纳' }, key: '' },

    { id: 'lean',      group: 'entry',      name: '精简入口（只留聊天）', desc: '收起扩展按钮，只留聊天',       key: '', def: false }
  ];
  var PERM_MAP = {};
  XZ.PERMS.forEach(function (m) { PERM_MAP[m.id] = m; });

  /* 读一枚权限：老档缺键走表里的 def（绝大多数＝开）。true/false 之外的值
     一律按「不是 false 就是开」处理——别让导入档里一个字符串把功能全掐了。 */
  XZ.permOn = function (id) {
    var m = PERM_MAP[id];
    if (!m) return true;
    var s = (XZ.data && XZ.data.settings) || {};
    var v;
    if (m.key) {
      v = s;
      var parts = m.key.split('.');
      for (var i = 0; i < parts.length; i++) {
        v = (v && typeof v === 'object') ? v[parts[i]] : undefined;
      }
      if (v === undefined || v === null) v = m.def !== false;
      return v !== false;
    }
    v = (s.perm && typeof s.perm === 'object') ? s.perm[id] : undefined;
    return v === undefined || v === null ? m.def !== false : v !== false;
  };
  /* 写一枚权限：有原键的写原键（回复设置里那枚开关跟着变），没有的落 perm 桶。 */
  XZ.permSet = function (id, on) {
    var m = PERM_MAP[id];
    if (!m) return;
    var s = (XZ.data && XZ.data.settings) || (XZ.data.settings = {});
    var yes = !!on;
    if (m.key) {
      var parts = m.key.split('.'), o = s;
      for (var i = 0; i < parts.length - 1; i++) {
        if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
        o = o[parts[i]];
      }
      o[parts[parts.length - 1]] = yes;
    } else {
      if (!s.perm || typeof s.perm !== 'object') s.perm = {};
      s.perm[id] = yes;
    }
    if (id === 'lean') XZ.permApply();
    XZ.touch();
  };
  /* 面板顶上那一行「已开几项 · TA 现在会…」只从这张表算，不在页面里另数一遍。 */
  XZ.permSummary = function () {
    var on = [];
    XZ.PERMS.forEach(function (m) { if (XZ.permOn(m.id)) on.push(m); });
    return { on: on.length, total: XZ.PERMS.length, list: on };
  };
  /* 预设一次写一批：只落一次盘、只派一次 xz:data，别让 20 枚开关点一下抖 20 回。 */
  XZ.permSetMany = function (map) {
    var s = (XZ.data && XZ.data.settings) || (XZ.data.settings = {});
    Object.keys(map).forEach(function (id) {
      var m = PERM_MAP[id];
      if (!m) return;
      var yes = !!map[id];
      if (m.key) {
        var parts = m.key.split('.'), o = s;
        for (var i = 0; i < parts.length - 1; i++) {
          if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
          o = o[parts[i]];
        }
        o[parts[parts.length - 1]] = yes;
      } else {
        if (!s.perm || typeof s.perm !== 'object') s.perm = {};
        s.perm[id] = yes;
      }
    });
    if ('lean' in map) XZ.permApply();
    XZ.touch();
  };
  /* 精简入口挂在 html 上：抽屉是每次打开现画的，页面按钮走 CSS，两边同一枚属性。 */
  XZ.permApply = function () {
    try { document.documentElement.setAttribute('data-perm-lean', XZ.permOn('lean') ? '1' : '0'); } catch (e) {}
  };

  /* ---------- 共用小图标（零件只画一次：三页与弹层都从这里取） ---------- */
  XZ.icon = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5 8 12l6.5 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>',
    dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="6.2" cy="12" r="1.25"/><circle cx="12" cy="12" r="1.25"/><circle cx="17.8" cy="12" r="1.25"/></svg>',
    /* 切功能页：三道横线。抽屉就是从这儿出来的。 */
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    /* 记录（2026-11-19）：抽周边页右上角那枚，与齿轮并排。
       钟面＋指针，读作「记录/历史」，不是通知铃。 */
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 7.6V12l3 1.8"/></svg>',
    /* 设置（2026-11-19）：抽周边页右上角那枚。用标准齿轮轮廓
       （feather 的 cog），别用放射线画法——那看着像「亮度/主题」。 */
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    /* 信封（2026-11-18 重画）：以前信箱列表那枚是 CSS 画的方框＋一条超框斜线，
       斜线还溢出框外，一眼歪扭。改成正经的矢量信封——圆角信封身＋V 形封口折线，
       与站内其余图标同一套画法（24 格、1.5 细线、圆头圆角）。
       信箱列表与联系人页「信件」快捷入口共用这一枚，两处不再各画各的。 */
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.2" width="18" height="13.6" rx="2.4"/><path d="M3.8 7.6 10.9 12.6a1.9 1.9 0 0 0 2.2 0L20.2 7.6"/></svg>',
    /* 抽字符（2026-11-21 重画，用户口径「顶栏除了搜索其他三枚都要重新设计」）：
       一枚竖字牌，牌面一个大写字母 A。抽字符＝QQ 幸运字符那套（图案＋英文词＋寓意），
       牌面一个字母比旧版「点／宀／子」的假字笔画干净——旧版 22px 下笔画粘连成一团墨
       （四版候选 4x 渲过比过：_scratch/xz_topbar_icons.cjs → topbar_before/candidates.png）。
       与占卜那枚「牌＋四角星」同一副牌形但牌面不同（星 vs 字母），剪影分得开。
       抽屉顶栏那枚钮用这一枚。 */
    glyph: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5.2" y="3.4" width="13.6" height="17.2" rx="2.6"/><path d="M9.4 16.6 12 7l2.6 9.6M10.3 13.8h3.4"/></svg>',
    /* 抽周边（2026-11-21 重画，同上用户口径）：一只方盒，盒面一个大问号。
       盲盒＝拆开前不知道是什么，问号就是语义；旧版等距盖在 22px 下像顶帽子，
       角上那粒隐藏款小星缩成脏点。与问答那枚问号不撞：那枚是圆底、这枚是方盒。 */
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4.8" y="6.6" width="14.4" height="13.8" rx="2.6"/><path d="M10.1 11.2a1.9 1.9 0 0 1 3.7.6c0 1.3-1.9 1.9-1.9 1.9"/><path d="M11.9 16.4h.01"/></svg>',
    /* 虚拟精神体：一张猫脸（尖耳＋圆脸），24 格 / 1.5 细线 / 圆头圆角，与站内图标同套。
       联系人页顶栏那枚入口钮与 #/spirit 页共用，改要两处一起。 */
    spirit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9.2 4.4 4.6 8.6 7.4a8 8 0 0 1 6.8 0l4.2-2.8-.6 4.6"/><path d="M5 9.2a7.4 7.4 0 0 0-1 3.8c0 4.3 3.4 6.8 8 6.8s8-2.5 8-6.8a7.4 7.4 0 0 0-1-3.8"/><path d="M9 13h.01M15 13h.01M10.6 16.2h2.8"/></svg>'
  };

  /* ---------- 站内日期字段 XZ.dateField（2026-11-21） ----------
     替掉原生 <input type=date>：那玩意点开是浏览器/系统日历，跟站里
     自绘的纸月历（.pd-cal / .cs-cal）不是一个体系，用户报「没有设计 UI，
     是浏览器默认的日历」。做法：把传进来的 input 收成 hidden 桩子（调用方
     照旧读 .value——正则校验、存账口径一字不改），在原位插一枚站内字段
     按钮，点开一张复用 .pd-cal 零件语言的月历；选一天写回 YYYY-MM-DD 并
     派发 change。
     ⚠ 不挡未来日期——原来原生 date input 就能选任意日，经期日历页才限制
       未来，表单这层保持一致。⚠ 同时只摊开一张月历，点外部收起（监听自清理）。 */
  function dfPad(n) { return n < 10 ? '0' + n : '' + n; }
  function dfToday() {
    var d = new Date();
    return d.getFullYear() + '-' + dfPad(d.getMonth() + 1) + '-' + dfPad(d.getDate());
  }
  var DF_CAL_ICO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3.6" y="5" width="16.8" height="15" rx="2.2"/><path d="M8 2.8v4M16 2.8v4M3.6 10h16.8"/></svg>';
  var DF_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 6.5-5 5.5 5 5.5"/></svg>';
  var DF_R = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 6.5 5 5.5-5 5.5"/></svg>';

  XZ.dateField = function (input, opts) {
    if (!input || input.__df) return (input && input.__df) || null;
    opts = opts || {};
    var ph = opts.placeholder || '选 一 天';
    var wrap = document.createElement('div');
    wrap.className = 'df';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.setAttribute('type', 'hidden');
    input.classList.remove('input');
    input.style.display = 'none';           /* type=hidden 也可能被作者 .input 抢回，inline 兜死 */
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'df-btn';
    wrap.appendChild(btn);
    var cal = document.createElement('div');
    cal.className = 'df-cal'; cal.hidden = true;
    wrap.appendChild(cal);

    var vy = 0, vm = 0;                     /* 当前查看的年月 */
    var docBound = false;
    function anchor() {
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.value);
      var d = m ? new Date(+m[1], +m[2] - 1, 1) : new Date();
      vy = d.getFullYear(); vm = d.getMonth();
    }
    function paintBtn() {
      var v = input.value;
      btn.innerHTML = '<span class="df-v">' +
        (v ? XZ.esc(v.replace(/-/g, '.')) : '<i class="df-ph">' + XZ.esc(ph) + '</i>') +
        '</span><span class="df-ico">' + DF_CAL_ICO + '</span>';
      btn.setAttribute('aria-label', '日期：' + (v ? v.replace(/-/g, '.') : ph));
      btn.setAttribute('aria-expanded', cal.hidden ? 'false' : 'true');
    }
    function paintCal() {
      var lead = (new Date(vy, vm, 1).getDay() + 6) % 7;   /* 周一打头 */
      var dim = new Date(vy, vm + 1, 0).getDate();
      var t = dfToday(), cells = '', i, d, key, cls;
      for (i = 0; i < lead; i++) cells += '<i class="df-cell pad" aria-hidden="true"></i>';
      for (d = 1; d <= dim; d++) {
        key = vy + '-' + dfPad(vm + 1) + '-' + dfPad(d);
        cls = 'df-cell' + (key === input.value ? ' sel' : '') + (key === t ? ' today' : '');
        cells += '<button type="button" class="' + cls + '" data-day="' + key + '" aria-label="' + key + '"><span>' + d + '</span></button>';
      }
      cal.innerHTML =
        '<div class="df-hd">' +
        '<button type="button" class="df-nav" data-nav="-1" aria-label="上个月">' + DF_L + '</button>' +
        '<b>' + vy + ' 年 ' + (vm + 1) + ' 月</b>' +
        '<button type="button" class="df-nav" data-nav="1" aria-label="下个月">' + DF_R + '</button>' +
        '</div>' +
        '<div class="df-wk">' + ['一','二','三','四','五','六','日'].map(function (w) { return '<i>' + w + '</i>'; }).join('') + '</div>' +
        '<div class="df-grid">' + cells + '</div>' +
        '<div class="df-ft">' +
        '<button type="button" class="df-now" data-nav="0">今天</button>' +
        '<button type="button" class="df-clear" data-clear="1">清空</button>' +
        '</div>';
    }
    function onDoc(e) {
      if (!wrap.isConnected) { document.removeEventListener('mousedown', onDoc, true); docBound = false; return; }
      if (wrap.contains(e.target)) return;
      close();
    }
    function open() {
      anchor(); paintCal();
      cal.hidden = false; paintBtn();
      if (XZ.dateField._open && XZ.dateField._open !== api) XZ.dateField._open.close();
      XZ.dateField._open = api;
      if (!docBound) { document.addEventListener('mousedown', onDoc, true); docBound = true; }
    }
    function close() {
      cal.hidden = true; paintBtn();
      if (XZ.dateField._open === api) XZ.dateField._open = null;
    }
    btn.addEventListener('click', function () { cal.hidden ? open() : close(); });
    cal.addEventListener('click', function (e) {
      var nav = e.target.closest ? e.target.closest('[data-nav]') : null;
      if (nav) {
        var n = +nav.getAttribute('data-nav');
        /* 「今天」＝跳到今天所在那个月（不是跳回已选日期的月）。选日仍是格子的事。 */
        if (n === 0) { var td = dfToday(); vy = +td.slice(0, 4); vm = +td.slice(5, 7) - 1; }
        else { vm += n; if (vm < 0) { vm = 11; vy--; } else if (vm > 11) { vm = 0; vy++; } }
        paintCal(); return;
      }
      if (e.target.closest && e.target.closest('[data-clear]')) {
        input.value = ''; paintBtn(); close();
        input.dispatchEvent(new Event('change', { bubbles: true })); return;
      }
      var cell = e.target.closest ? e.target.closest('[data-day]') : null;
      if (!cell) return;
      input.value = cell.getAttribute('data-day');
      paintBtn(); close();
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    var api = { input: input, open: open, close: close, wrap: wrap };
    input.__df = api;
    paintBtn();
    return api;
  };

  /* ---------- 小工具 ---------- */
  XZ.uid = function (p) { return (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };
  /* 发送那一下的手感（2026-11-19）：安卓 8ms 轻震，iOS/桌面没有这枚 API，自动跳过。
     只给「寄出去」的那一刻用（聊天发送／封寄），别到处挂——每一下点击都震就烦了。 */
  XZ.haptic = function (ms) {
    /* 静音模式连震动一起收：用户要的是「别出动静」，不是只掐扬声器。 */
    if (XZ.data && XZ.data.settings && XZ.data.settings.muted === true) return;
    try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {}
  };
  XZ.hm = function (ts) {
    var d = new Date(ts || Date.now());
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  };
  /* 聊天时间轴要精确到秒（2026-11-18 用户要求）。别直接把 hm 改掉：
     信箱、抽字卡、时讯那几处的落款也用 hm，加上秒会把一摞信的日期行撑长。
     所以聊天页单走这一枚。 */
  XZ.hms = function (ts) {
    var d = new Date(ts || Date.now());
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) +
      ':' + ('0' + d.getSeconds()).slice(-2);
  };
  XZ.dayLabel = function (ts) {
    var d = new Date(ts || Date.now());
    var w = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    return (d.getMonth() + 1) + ' · ' + ('0' + d.getDate()).slice(-2) + '　' + w;
  };
  /* 聊天页那条日期分隔专用（2026-11-18 用户报「那条线太丑」）：
     dayLabel 是「11 · 18　周三」——等宽字里的全角空格，读着像标尺刻度；
     那行要改成一枚小胶囊，字得是正文体（--f-sans），所以另起一档口径。
     信件/牌面那几处仍走 dayLabel（那边是等宽小注，配等宽才对）。 */
  XZ.chatDayLabel = function (ts) {
    var d = new Date(ts || Date.now());
    var w = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + w;
  };
  XZ.leftText = function (ms) {
    if (ms <= 0) return '就快了';
    var s = Math.round(ms / 1000);
    if (s < 60) return s + ' 秒';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' 分';
    var h = Math.floor(m / 60), mm = m % 60;
    return h + ' 小时' + (mm ? ' ' + ('0' + mm).slice(-2) + ' 分' : '');
  };
  XZ.durText = function (sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + ('0' + s).slice(-2);
  };
  /* 默认头像＝言字卡那枚 PERSON_ICON（言字卡 js/utils.js 的人形矢量 path），只换色不改形状。
     原先这里自己画了个有眉眼嘴的「脸」，被读成莫名其妙的人；定档口径是
     「浅底盘 ＋ 一枚中性人形矢量占位」，不自创形象、也不写字首。
     24×24 的 path 缩放居中放进 40×40，四周留白，免得被容器 100% 拉伸顶满圆框。
     底盘（渐变方片）改由 CSS 画 —— 这里只留人形，颜色交给 currentColor，
     同一个占位在气泡里是整块头像、在相纸里是缩小的剪影，都能靠 CSS 调。 */
  XZ.face = function () {
    return '<svg viewBox="0 0 40 40" aria-hidden="true" preserveAspectRatio="xMidYMid meet">' +
      '<g transform="translate(5 5) scale(1.25)" fill="currentColor">' +
      '<path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>' +
      '</g></svg>';
  };
  XZ.faceHTML = function (cid) {
    var c = XZ.contact(cid);
    /* 群头像（2026-11-21，言字卡 groupAvatarHTML 同形）：成员各自的聊天头像
       2×2 拼格，至多四格；没头像/人已删的格子落默认人形，一格成员都没有＝单枚默认。
       挂 class 而不是直接 <img>，格子排法交给 CSS（muse-views.css v78）。
       单聊那支一字未动。 */
    if (c.kind === 'group') {
      var cells = XZ.membersOf(c.id).slice(0, 4).map(function (mm) {
        var ava = '';
        var list = XZ.contacts();
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === mm.id) { ava = list[i].avatar || ''; break; }
        }
        return '<span class="gava-cell">' + (ava ? '<img src="' + ava + '" alt="">' : XZ.face()) + '</span>';
      });
      if (!cells.length) return XZ.face();
      return '<span class="group-ava g' + cells.length + '">' + cells.join('') + '</span>';
    }
    var a = c.avatar;
    return a ? '<img src="' + a + '" alt="">' : XZ.face();
  };

  /* 「我」在这本聊天里的头像与称呼 —— 和 TA 那套对称，按会话各存一份。
     空头像回落到 XZ.face() 那枚人形矢量，不是文字首字；
     两边同一枚、同一种颜色（雾蓝那版被用户判「莫名其妙」，2026-11-17），
     谁说的话靠左右与气泡色分，不靠换头像底色。 */
  XZ.meOf = function (cid) {
    var c = XZ.contact(cid);
    var m = (c && c.me && typeof c.me === 'object') ? c.me : {};
    return {
      name: typeof m.name === 'string' ? m.name.trim() : '',
      avatar: typeof m.avatar === 'string' ? m.avatar : ''
    };
  };
  XZ.meHTML = function (cid) {
    var m = XZ.meOf(cid);
    return m.avatar ? '<img src="' + XZ.esc(m.avatar) + '" alt="">' : XZ.face();
  };
  XZ.meName = function (cid) { return XZ.meOf(cid).name || '我'; };

  /* ---------- 这一位怎么称呼（2026-11-18，照言字卡那套） ----------
     每位联系人一格 `gender`：'he' | 'she' | ''（未设置＝中性「TA」）。
     只改**显示**，不改已存消息原文；一位一本，切换会话各说各的。
     取词只有一处 taWordOf；页面里写死的「TA／他」由 taPaint 进 DOM 那一刻换掉。 */
  XZ.taGenderOf = function (cid) {
    var c = XZ.contact(cid);
    return c && (c.gender === 'he' || c.gender === 'she') ? c.gender : '';
  };
  XZ.taWordOf = function (cid) {
    var g = XZ.taGenderOf(cid);
    return g === 'he' ? '他' : g === 'she' ? '她' : 'TA';
  };
  /* 此刻这一位（聊天页/设置这类「就说这一本」的地方用它） */
  XZ.taWord = function () { return XZ.taWordOf(XZ.contactId()); };

  /* 固定词保护：其他／他人／他们…这些里的「他」不是这一位。
     与言字卡同一张表，只收不会指代联系人的那批。 */
  var TA_PROTECT = /其他|其它|他人|他们|她们|他处|他乡|他日|他年|他时|吉他|利他|排他|无他|他者|他律|他杀|他称|他指/g;
  /* 落成单字（他／她）后把原先为「TA」补的那格空格收回来：
     静态文案写的是「TA 的」，换成一个字后「他 的」读着是断的。 */
  function taSpaceFix(s, w) {
    if (w === 'TA') return s;
    return s
      .replace(new RegExp('([\\u3400-\\u9fbf]) ' + w, 'g'), '$1' + w)
      .replace(new RegExp(w + ' ([\\u3400-\\u9fbf])', 'g'), w + '$1');
  }
  /* 一段**纯文本**文案里的称呼替换（要整句换才用它；正文原文不许上这层）。
     未设置性别：写死的「他」回落成中性「TA」（汉字邻居补一格空格），字面的 TA 不动；
     已设置：独立 token 的 TA／ta 与「他」都换成本字。 */
  XZ.ta = function (text, cid) {
    if (text === null || text === undefined) return text;
    var s = String(text);
    if (!s) return s;
    var w = XZ.taWordOf(cid);
    if (w === 'TA' && s.indexOf('他') < 0) return s;
    var saved = [];
    var out = s.replace(TA_PROTECT, function (m) {
      saved.push(m);
      return '\u0001' + (saved.length - 1) + '\u0002';
    });
    if (w === 'TA') {
      var HAN = /[\u3400-\u9fbf]/;
      out = out.replace(/他/g, function (m, off, str) {
        var prev = str.charAt(off - 1), next = str.charAt(off + 1);
        return (HAN.test(prev) ? ' ' : '') + 'TA' + (HAN.test(next) ? ' ' : '');
      });
    } else {
      /* 独立 token 才换：DATA／TABLE 里那一段不是称呼 */
      out = out.replace(/(^|[^A-Za-z])TA(?![A-Za-z])/g, function (m, p) { return p + w; });
      out = out.replace(/(^|[^A-Za-z])ta(?![A-Za-z])/g, function (m, p) { return p + w; });
      out = out.replace(/他/g, w);
      out = taSpaceFix(out, w);
    }
    return out.replace(/\u0001(\d+)\u0002/g, function (m, i) { return saved[Number(i)] || ''; });
  };

  /* ---------- 进 DOM 那一刻换称呼（页面文案里写死的「TA／他」） ----------
     原文记在 WeakMap 里，永远从原文重算 —— 不设置→他→她 来回切都回得去，
     不会「改过一次就回不去」。跳过的是**正文**：聊天气泡、字卡卡面、
     信件、牌面、输入框里有的是用户自己写的字，一个字都不许换。 */
  var TA_ORIG = (typeof WeakMap === 'function') ? new WeakMap() : null;
  var TA_SKIP = [
    /* ① 正文：聊天记录、字卡卡面、信件、牌面、抽屉里那些卡 */
    '.msg', '.msg-bubble', '.askc', '.cd-card', '.cd-body', '#libBody',
    '.lt-paper', '.mail-row', '.letter-full', '.pk-i',
    /* ② 名字槽与「用户写的/库里的话」——名字可能就叫「他」，预览里那行是**消息原文** */
    '.cx-name', '.c-nm', '.c-sub', '.pf-nm', '.pf-daily', '.pf-state',
    '.wtxt', '.lt-hd .to', '.lt-sign',
    /* ③ 控件本身：「他／她」那两枚换了档钮就没了；这句解释也是讲口径的 */
    '.ta-gender', '[data-ta-gender]',
    'textarea', 'input', '[contenteditable]', '[data-ta-skip]'
  ].join(',');
  var TA_SKIP_TAG = { SCRIPT: 1, STYLE: 1, TITLE: 1, TEXTAREA: 1, INPUT: 1, SELECT: 1, OPTION: 1, CODE: 1, PRE: 1, SVG: 1, PATH: 1 };
  XZ.taPaint = function (root, cid) {
    if (!TA_ORIG) return;
    root = root || document.getElementById('app') || document.body;
    if (!root || !root.nodeType) return;
    var doc = root.ownerDocument || document;
    var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var hits = [], n = walker.nextNode();
    while (n) {
      var orig = TA_ORIG.has(n) ? TA_ORIG.get(n) : n.nodeValue;
      if (orig && (orig.indexOf('他') >= 0 || /(^|[^A-Za-z])TA(?![A-Za-z])/.test(orig))) {
        var p = n.parentNode;
        if (p && p.nodeType === 1 && !TA_SKIP_TAG[p.nodeName] && !(p.closest && p.closest(TA_SKIP))) {
          if (!TA_ORIG.has(n)) TA_ORIG.set(n, orig);
          var out = XZ.ta(orig, cid);
          if (out !== n.nodeValue) hits.push(n, out);
        }
      }
      n = walker.nextNode();
    }
    /* 遍历走完再统一落字：边走边改会打断 TreeWalker 的即时语义 */
    for (var i = 0; i < hits.length; i += 2) hits[i].nodeValue = hits[i + 1];
  };
  /* 后到的文案：弹层、抽屉、现画的清单都在首屏之后才进 DOM，
     挂一枚观察器兜住——只订阅 childList（taPaint 改的是 characterData，不会自己触发自己）。
     换人／改称呼时屏上那批旧节点不重画，另由 app.js 再补一发整壳重画。 */
  (function watchTa() {
    if (typeof MutationObserver !== 'function') return;
    var app = document.getElementById('app');
    if (!app) return;
    var obs = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var added = list[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var nd = added[j];
          if (!nd || nd.nodeType !== 1) continue;
          var tx = nd.textContent || '';
          if (tx.indexOf('他') >= 0 || tx.indexOf('TA') >= 0) XZ.taPaint(nd);
        }
      }
    });
    obs.observe(app, { childList: true, subtree: true });
  })();

  XZ.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* 图片读进来先压到 240px 再进 data（头像、信件配图共用）。
     onErr 可选（2026-11-20 补）：解不开的图必须给回调——装扮批量上传旧写法等齐
     每张的回调才落库，一张 HEIC/坏图解不开就整批卡死（用户报「传不上去」）。 */
  XZ.readImage = function (file, cb, onErr) {
    var fr = new FileReader();
    if (onErr) fr.onerror = onErr;
    fr.onload = function () {
      var img = new Image();
      if (onErr) img.onerror = onErr;
      img.onload = function () {
        var k = Math.min(1, 240 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        try { cb(c.toDataURL('image/jpeg', 0.82)); } catch (e) { cb(fr.result); }
      };
      try { img.src = fr.result; } catch (e) { if (onErr) onErr(e); }
    };
    try { fr.readAsDataURL(file); } catch (e) { if (onErr) onErr(e); }
  };

  /* ---------- 上传图的落库尺寸（2026-11-18 用户报「背景图很模糊」） ----------
     以前一刀切：背景 1280、配图 720，JPEG 0.82。在 3 倍屏上铺满整屏要放大
     2~3.6 倍（1080×2400 的屏吃掉一张 640×1280），细纹与渐变色带全糊成网格。
     像素该按「这张图铺多大」算，不是拍一个常数：
       · bg      整屏底图 → 视口物理长边（封顶 2560，一张 WebP 只有几百 KB，
                 localStorage 里也只留当前这一张，超了 flush 会当场报）。
       · chuanxun 只铺聊天那一列（430 宽、约一屏高）→ 视口物理长边。
       · 其余配图是卡片里的小图 → 1080 足够。
     编码优先 WebP：同质量体积约 JPEG 的 2/3，且不会在渐变上留下 8×8 块。 */
  function picPx(key) {
    var dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    var w = Math.max(window.innerWidth || 0, (window.screen && window.screen.width) || 0);
    var h = Math.max(window.innerHeight || 0, (window.screen && window.screen.height) || 0);
    var long = Math.max(w, h) * dpr;
    if (key === 'bg') return Math.max(1600, Math.min(2560, Math.round(long)));
    if (key === 'chuanxun') return Math.max(1400, Math.min(2560, Math.round(long)));
    return 1080;
  }
  XZ.picPx = picPx;

  /* WebP 能编就编：Safari 14 以前 toDataURL('image/webp') 会偷偷回 PNG（更大）。
     验一次结果前缀，不认就退回 JPEG。 */
  var canWebp = null;
  function webpOK() {
    if (canWebp !== null) return canWebp;
    try {
      var c = document.createElement('canvas');
      c.width = c.height = 1;
      canWebp = c.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    } catch (e) { canWebp = false; }
    return canWebp;
  }

  /* 大一点的图（背景照、配图）：压到 maxPx 再进 data */
  XZ.readImageScaled = function (file, maxPx, cb, onErr) {
    var fr = new FileReader();
    fr.onload = function () {
      var img = new Image();
      img.onload = function () {
        var k = Math.min(1, maxPx / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        var g = c.getContext('2d');
        /* 缩图默认是 low：三千像素缩到两千，边缘会先被拍扁一道。
           high 让浏览器按面积平均，细线（窗格、发丝）才留得住。 */
        try { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; } catch (e) {}
        try {
          g.drawImage(img, 0, 0, c.width, c.height);
        } catch (e) {
          if (onErr) onErr(e);
          return;
        }
        try {
          var out = '';
          if (webpOK()) out = c.toDataURL('image/webp', 0.9);
          if (out.indexOf('data:image/') !== 0 || out.indexOf('data:image/png') === 0) {
            out = c.toDataURL('image/jpeg', 0.92);
          }
          /* 一张图超过约 900KB 就退一档质量：背景要清楚，但不能把
             localStorage（整份存档同住一个 5MB）一口吃干。 */
          if (out.length > 1.2e6) {
            out = c.toDataURL(webpOK() ? 'image/webp' : 'image/jpeg', webpOK() ? 0.8 : 0.85);
          }
          cb(out);
        } catch (e) { cb(fr.result); }
      };
      /* 图片本身解不开（格式不对、或文件损坏）：别闷着，要把话讲出来 */
      img.onerror = function () {
        if (onErr) onErr(new Error('这张图打不开'));
      };
      img.src = fr.result;
    };
    fr.onerror = function () {
      if (onErr) onErr(new Error('文件读不出来'));
    };
    fr.readAsDataURL(file);
  };

  /* ---------- 图片：背景照与三张配图（都是用户自己上传的） ---------- */
  /* pics 那只键的名字交给整档导入/清空用（app.js）：导入进来的档自带一份 pics，
     得把本机旧键摘掉，load 才会让新档里的那份盖上来。 */
  XZ.PICS_KEY = PKEY;
  XZ.pics = function () {
    var p = XZ.data.profile;
    if (!p.pics) p.pics = { bg: '', chuanxun: '', letter: '', xinxun: '' };
    return p.pics;
  };

  /* 图的地址要能进 CSS var：
     ⚠ 相对路径必须转成绝对——--bg-img 是在 css/*.css 里被 var() 消费的，
     相对 URL 会按**那张样式表的目录**解析（assets/x.jpg → css/assets/x.jpg）。
     用户上传的图是 data: URL，不受影响；但换成本地相对路径（自带的图）就会 404。 */
  function absUrl(u) {
    if (!u || u.indexOf('data:') === 0 || /^(https?:)?\/\//.test(u) || /^idb:/.test(u)) return u;
    try { return new URL(u, location.href).href; } catch (e) { return u; }
  }
  function paintVar(name, url, attr) {
    var root = document.documentElement;
    if (url) {
      root.style.setProperty(name, 'url("' + absUrl(url) + '")');
      root.setAttribute(attr, 'user');
    } else {
      root.style.removeProperty(name);
      root.removeAttribute(attr);
    }
  }

  /* 背景照：用户传了就用他的，没传就用柔和的环境渐变（玻璃得有东西可折射）。
     相册里选中的那张记在 pics.bgRef 上：localStorage 万一存不下大图（配额满），
     下次开页还能从本机 IndexedDB 把那把钥匙捞回来，不至于「刷新就没了」。 */
  XZ.applyBg = function () {
    var p = XZ.pics();
    if (p.bg) { paintVar('--bg-img', p.bg, 'data-bg'); return; }
    if (p.bgRef && XZ.isIdbKey(p.bgRef)) {
      XZ.idbGet(p.bgRef.slice(XZ.IDB_PREFIX.length)).then(function (v) {
        if (v) { p.bg = v; paintVar('--bg-img', v, 'data-bg'); }
      }).catch(function () {});
      return;
    }
    paintVar('--bg-img', '', 'data-bg');
  };

  /* 聊天页的底图（美化设置里那一项「聊天的图」）。
     v7 把顶端头图撤了（改成头像压在消息上），这一项就再没地方落 —— 传了没反应。
     现在挂给 .chat-scroll：只有聊天页的记录区吃这张图，别的页各用各的。
     2026-11-21 聊天美化 v2：壁纸改成按人的图库（look.bg.gallery/active），
     图库里有选中的一张就优先用它；没有才回落到旧的整站「聊天的图」。 */
  XZ.applyChatPic = function () {
    var L = (XZ.lookOf && XZ.lookOf(XZ.contactId ? XZ.contactId() : '')) || {};
    var bg = (L.bg && typeof L.bg === 'object') ? L.bg : {};
    var key = (Array.isArray(bg.gallery) && bg.gallery[bg.active]) || '';
    if (key && XZ.media && XZ.media.url) {
      Promise.resolve(XZ.media.url(key)).then(function (u) {
        if (u) paintVar('--cx-img', u, 'data-cx');
      }).catch(function () {});
      return;
    }
    paintVar('--cx-img', XZ.pics().chuanxun, 'data-cx');
  };

  /* ---------- 聊天美化 v2（2026-11-21）：每联系人可覆盖 ----------
     settings.look 仍是全局默认；settings.lookByCid[cid] 是稀疏覆盖（只写改过的组）。
     「方案库」存 settings.look.schemes（全局，跟着整包导出走）。
     ⚠ 只合并这一张清单里的组——lookTab / lookScope / schemes / custom（自己调）
     这些是流程与全局账，按人覆盖没有意义，别塞进来。 */
  var LOOK_GROUPS = ['cust', 'ext', 'bg', 'me', 'ta', 'radius', 'qstyle', 'veil'];
  function lookRoot() {
    var d = XZ.data;
    d.settings = d.settings || {};
    var L = d.settings.look;
    if (!L || typeof L !== 'object') L = d.settings.look = {};
    return L;
  }
  XZ.lookRoot = lookRoot;
  /* 当下这位生效的一整套：全局默认 ← 这位写过的组。 */
  XZ.lookOf = function (cid) {
    var L = lookRoot();
    var out = {};
    Object.keys(L).forEach(function (k) { out[k] = L[k]; });
    var by = (cid && XZ.data && XZ.data.settings.lookByCid) ? XZ.data.settings.lookByCid[cid] : null;
    if (by && typeof by === 'object') {
      LOOK_GROUPS.forEach(function (g) {
        if (by[g] === undefined) return;
        if (by[g] && typeof by[g] === 'object' && !Array.isArray(by[g])) {
          var base = (L[g] && typeof L[g] === 'object') ? L[g] : {};
          out[g] = Object.assign({}, base, by[g]);
        } else out[g] = by[g];
      });
    }
    return out;
  };
  /* 写一格：scope='one' 写这位的覆盖，'all' 写全局默认。
     group 是对象组（cust/ext/bg…）时 patch 合并进去；老标量组（me/ta/radius/qstyle/veil）
     直接把值放进去。 */
  XZ.lookSet = function (cid, scope, group, patch) {
    var L = lookRoot();
    var tgt = L;
    if (scope === 'one') {
      XZ.data.settings.lookByCid = XZ.data.settings.lookByCid || {};
      tgt = XZ.data.settings.lookByCid[cid] = XZ.data.settings.lookByCid[cid] || {};
    }
    if (!group) { Object.assign(tgt, patch || {}); XZ.save(); return; }
    if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
      var cur = tgt[group];
      if (!cur || typeof cur !== 'object' || Array.isArray(cur)) cur = tgt[group] = {};
      Object.keys(patch).forEach(function (k) {
        /* 点号 = 往下一层写（ext.chrome.head 这种两段组）。 */
        if (k.indexOf('.') >= 0) {
          var parts = k.split('.');
          var deep = cur;
          for (var i = 0; i < parts.length - 1; i++) {
            var p = parts[i];
            if (!deep[p] || typeof deep[p] !== 'object' || Array.isArray(deep[p])) deep[p] = {};
            deep = deep[p];
          }
          deep[parts[parts.length - 1]] = patch[k];
        } else cur[k] = patch[k];
      });
    } else {
      tgt[group] = patch;
    }
    XZ.save();
  };
  /* 方案库：存、取、快照、应用。快照只收 LOOK_GROUPS（用户能看见的那套外观）。 */
  XZ.beautySchemes = function () {
    var L = lookRoot();
    if (!Array.isArray(L.schemes)) L.schemes = [];
    return L.schemes;
  };
  XZ.beautySnapshot = function (cid) {
    var L = XZ.lookOf(cid), out = {};
    LOOK_GROUPS.forEach(function (g) {
      if (L[g] === undefined) return;
      var v = L[g];
      out[g] = (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;
    });
    return out;
  };
  /* 应用一套外观：写进当下选择的范围（全部＝全局默认，这位＝按人覆盖）。 */
  XZ.beautyApply = function (cid, scope, data) {
    lookRoot();
    var tgt = lookRoot();
    if (scope === 'one') {
      XZ.data.settings.lookByCid = XZ.data.settings.lookByCid || {};
      tgt = XZ.data.settings.lookByCid[cid] = XZ.data.settings.lookByCid[cid] || {};
    }
    LOOK_GROUPS.forEach(function (g) {
      if (data[g] === undefined) return;
      tgt[g] = (data[g] && typeof data[g] === 'object') ? JSON.parse(JSON.stringify(data[g])) : data[g];
    });
    XZ.save();
  };
  /* 导入清洗：只认自家格式，组名与值的类型过一遍白名单（脏值不进 data）。 */
  XZ.beautyClean = function (raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var out = {}, any = false;
    LOOK_GROUPS.forEach(function (g) {
      var v = raw[g];
      if (v === undefined || v === null) return;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        var o = {};
        Object.keys(v).forEach(function (k) {
          var x = v[k];
          if (typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean' || x === null) o[k] = x;
          /* 一层嵌套照收（ext.chrome 这种两段组）；数组（bg.gallery）不收——
             图库存的是本机 IDB 钥匙，换设备本来也对不上。 */
          else if (x && typeof x === 'object' && !Array.isArray(x)) {
            var o2 = {};
            Object.keys(x).forEach(function (k2) {
              var y = x[k2];
              if (typeof y === 'string' || typeof y === 'number' || typeof y === 'boolean' || y === null) o2[k2] = y;
            });
            o[k] = o2;
          }
        });
        out[g] = o;
      } else if (typeof v === 'string' || typeof v === 'number') {
        out[g] = v;
      }
      any = true;
    });
    return any ? out : null;
  };


  XZ.setPic = function (key, dataUrl) {
    var p = XZ.pics();
    p[key] = dataUrl || '';
    picsDirty = true;
    /* 图这种东西别等 120ms 的防抖：当场落盘，成败也要当场知道 */
    var ok = XZ.flush();
    if (key === 'bg') XZ.applyBg();
    if (key === 'chuanxun') XZ.applyChatPic();
    XZ.touch();
    if (!ok && XZ.notify && XZ.notify.fg) {
      XZ.toast('这台设备的存档满了，刷新后会退回上一张。抽屉 →「查看存储」可以清一点。');
    }
    return ok;
  };

  /* ---------- 背景照的相册（2026-11-18 用户要「批量上传、方便切换」） ----------
     字节进本机 IndexedDB（localStorage 存不下几张 1280 的图），
     data 里只留一串 idb: 钥匙；眼下在用哪张记在 pics.bgRef 上。
     正在用的那张仍旧同时写进 pics.bg（dataURL）——applyBg 的老口径不变，
     万一 idb 打不开（隐私模式）也还有图可显示。 */
  XZ.PIC_GAL_MAX = 12;
  XZ.picGallery = function () {
    var p = XZ.pics();
    if (!Array.isArray(p.bgs)) p.bgs = [];
    return p.bgs;
  };
  /* 存一张进相册，回那把钥匙（ref）。idb 打不开就回空串，调用方只当没存进相册。 */
  XZ.picGalAdd = function (dataUrl) {
    var g = XZ.picGallery();
    var k = 'picbg-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var ref = XZ.IDB_PREFIX + k;
    var cut = g.length >= XZ.PIC_GAL_MAX ? g.splice(XZ.PIC_GAL_MAX - 1) : [];
    g.unshift(ref);
    picsDirty = true;   /* 相册清单在 pics 键里，跟 idb 成败无关，先标脏 */
    cut.forEach(function (old) {
      /* 正在用的那张先别删字节：它已经从相册里让位了，但画面上还挂着 */
      if (old === (XZ.pics().bgRef || '')) return;
      try { XZ.idbDel(old.slice(XZ.IDB_PREFIX.length)); } catch (e) {}
    });
    return XZ.idbSet(k, dataUrl).then(function () { return ref; }, function () { return ''; });
  };
  /* 换上相册里的某一张 */
  XZ.picGalUse = function (ref) {
    return XZ.idbGet(ref.slice(XZ.IDB_PREFIX.length)).then(function (v) {
      if (!v) throw new Error('这张图找不着了');
      XZ.pics().bgRef = ref;
      XZ.setPic('bg', v);
      return v;
    });
  };
  XZ.picGalDel = function (ref) {
    var g = XZ.picGallery();
    var i = g.indexOf(ref);
    if (i >= 0) g.splice(i, 1);
    var p = XZ.pics();
    if (p.bgRef === ref) p.bgRef = '';   /* 相册没了这张，但画面上那张照旧用着 */
    picsDirty = true;
    try { XZ.idbDel(ref.slice(XZ.IDB_PREFIX.length)); } catch (e) {}
    XZ.save();
    XZ.touch();
  };

  /* 换图小面板：上传 / 相册（只有背景照有）/ 还原。
     onDone 挂在 opts.onClose 上：面板不必急着关——连传几张、来回切着看都在这一层里做，
     关掉它才回上一页（以前一选完就 closeSheet，批量上传根本没法做）。 */
  XZ.openPicSheet = function (key, title, onDone) {
    var gal = key === 'bg';
    var has = !!XZ.pics()[key] || (gal && XZ.picGallery().length > 0);
    XZ.sheet(title || '换 一 张 图',
      '<label class="field"><span>' + (gal ? '从本机选（可以一次选好几张）' : '从本机选一张') + '</span>' +
      '<div class="filepick"><input type="file" id="pcFile" accept="image/*"' + (gal ? ' multiple' : '') + '>' +
      '<span class="fp-btn">选择图片</span>' +
      '<span class="fp-name">未选择图片</span></div></label>' +
      (gal ? '<div class="pic-gal" id="pcGal"></div>' : '') +
      (has ? '<div class="row"><span class="k">恢复默认<small>' +
        (gal ? '照片撤掉，回到随主题的底' : '这张图撤掉，回到默认') + '</small></span>' +
        '<button class="pbtn ghost" id="pcReset" type="button">还原</button></div>' : '') +
      '<p class="hint" style="margin-top:10px">' +
      (gal ? '点一张就换上，右上角 × 删掉。最多留 ' + XZ.PIC_GAL_MAX + ' 张，只在你这台设备上。'
        : '图片只存在这台设备上，压成小图存本机，不上传。') + '</p>',
      function (bd) {
        var f = bd.querySelector('#pcFile');
        var galBox = bd.querySelector('#pcGal');
        var nameEl = bd.querySelector('.fp-name');

        /* 相册：一格一张缩略图，正在用的那张压一圈冰蓝。 */
        function paintGal() {
          if (!galBox) return;
          var list = XZ.picGallery();
          var cur = XZ.pics().bgRef || '';
          if (!list.length) {
            galBox.innerHTML = '<span class="pic-gal-empty">还没有存下的照片。选一张就留在这儿，下次一点换回来。</span>';
            return;
          }
          galBox.innerHTML = list.map(function (ref, i) {
            return '<figure class="pic-th' + (ref === cur ? ' on' : '') + '" data-ref="' + XZ.esc(ref) + '" title="换上这张">' +
              '<img alt="" data-i="' + i + '">' +
              '<button class="pic-x" type="button" data-del="' + XZ.esc(ref) + '" aria-label="删掉这张">×</button>' +
              '</figure>';
          }).join('');
          /* 缩略图要从本机字节里读出来，data 里只有钥匙 */
          list.forEach(function (ref, i) {
            XZ.idbGet(ref.slice(XZ.IDB_PREFIX.length)).then(function (v) {
              var im = galBox.querySelector('img[data-i="' + i + '"]');
              if (im && v) im.src = v;
            }).catch(function () {});
          });
        }
        paintGal();

        if (galBox) {
          galBox.addEventListener('click', function (e) {
            var del = e.target.closest ? e.target.closest('[data-del]') : null;
            if (del) {
              XZ.picGalDel(del.getAttribute('data-del'));
              paintGal();
              return;
            }
            var th = e.target.closest ? e.target.closest('.pic-th') : null;
            if (!th) return;
            var ref = th.getAttribute('data-ref');
            if (ref === (XZ.pics().bgRef || '')) return;
            XZ.busy(bd, true);
            XZ.picGalUse(ref).then(function () {
              XZ.busy(bd, false);
              paintGal();
            }, function (err) {
              XZ.busy(bd, false);
              XZ.toast((err && err.message) || '这张图读不出来');
            });
          });
        }

        f.addEventListener('change', function () {
          var files = Array.prototype.slice.call(f.files || []);
          if (!files.length) return;
          /* 换图要压到「铺多大给多少像素」再写进本机（见 picPx），
             一张几百毫秒到一两秒：这段时间给个忙碌态，并报「第几张」——
             别让人以为点了没反应。 */
          var maxPx = XZ.picPx(key);
          var done = 0;
          XZ.busy(bd, true);
          (function step(i) {
            if (i >= files.length) {
              XZ.busy(bd, false);
              paintGal();
              try { f.value = ''; } catch (e) {}
              if (done && gal) {
                if (nameEl) nameEl.textContent = done > 1 ? ('已存 ' + done + ' 张') : files[0].name;
                XZ.toast(done > 1 ? '第一张已经铺上，点缩略图随时换。'
                    : (XZ.saveBad() ? '已经铺上，但存档满了，刷新会退回上一张' : '退出去就是它。'));
              } else if (done && nameEl) {
                nameEl.textContent = files[0].name;
              }
              if (!gal && done) XZ.closeSheet();
              return;
            }
            var file = files[i];
            if (nameEl && files.length > 1) nameEl.textContent = '第 ' + (i + 1) + ' / ' + files.length + ' 张…';
            XZ.readImageScaled(file, maxPx, function (url) {
              if (!gal) { XZ.setPic(key, url); done++; step(i + 1); return; }
              XZ.picGalAdd(url).then(function (ref) {
                /* 第一张当场铺上（批量传的时候总得先看见一张） */
                if (i === 0) {
                  if (ref) XZ.pics().bgRef = ref;
                  XZ.setPic('bg', url);
                }
                done++;
                paintGal();
                step(i + 1);
              });
            }, function (err) {
              XZ.toast((err && err.message) || '图读不出来');
              step(i + 1);
            });
          })(0);
        });

        var r = bd.querySelector('#pcReset');
        if (r) r.addEventListener('click', function () {
          if (gal) XZ.pics().bgRef = '';
          XZ.setPic(key, '');
          XZ.closeSheet();
        });
      }, { onClose: onDone });
  };

  /* ---------- 字卡池：唯一的取词口径 ----------
     两本书：公用（谁都用得到）与专属（只绑给一位）。
     组上：category（七类之一）、scope、contactId、off、ask。
     取词只认「主字卡」这一类；颜文字与 emoji 走表情包面板。 */
  /* ---------- 联系人（名字 / 头像 / 一句话，一位一本聊天） ----------
     唯一真源是 data.contacts；activeChat 指向眼下打开的那一位。
     页面不许自己拼 data.contacts，都从这几个口子进出。 */
  XZ.contacts = function () {
    if (!Array.isArray(XZ.data.contacts) || !XZ.data.contacts.length) {
      XZ.data.contacts = [normContact({ id: 'c0', name: '联系人' }, 0)];
    }
    return XZ.data.contacts;
  };
  XZ.contact = function (cid) {
    var list = XZ.contacts();
    var id = cid || XZ.data.activeChat || list[0].id;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  };
  XZ.contactName = function (cid) { return XZ.contact(cid).name || '联系人'; };

  /* 「拍一拍」那一行怎么念（言字卡 _pokeTransform 同口径，但本站只有你和他）。
     库里那张卡写的是一句**动作**，主语留给这里拼：
       action=''            → 只是拍一下
       我拍他：我的称呼 + 动作，句里的「你」换成他的名字
       他拍我：名字 + 动作，句里的「你」换成我的称呼
     「我」的人称照聊天页口径走 XZ.meName(cid)：没设昵称＝「我」，
     设了昵称就显示昵称（2026-11-19，别再写死「你」）。
     名字是**现取**的，改了名历史那几行跟着改；记录里只存动作原文。 */
  XZ.pokeSay = function (from, action, cid, whoName) {
    var name = whoName || XZ.contactName(cid);
    var me = XZ.meName(cid) || '我';
    var a = String(action == null ? '' : action).trim();
    if (!a) return from === 'me' ? (me + '拍了拍' + name) : (name + ' 拍了拍' + me);
    a = a.replace(/^我/, '');
    if (from === 'me') return me + a.replace(/你(?!们)/g, name);
    return name + ' ' + a.replace(/你(?!们)/g, me);
  };

  XZ.setContact = function (cid, patch) {
    var c = XZ.contact(cid);
    if (!c) return null;
    patch = patch || {};
    /* 手改头像/昵称＝脱离装扮池（2026-11-19）：值**真的变了**才断开——
       编辑面板每次存档都带全量 patch，什么都没动时不能把池子链接也剪了。
       decoOf 在 core 里定义在这后面，运行时才调，顺序没问题。 */
    if (XZ.decoOf) {
      var dd = XZ.decoOf(cid);
      if (patch.avatar !== undefined && String(patch.avatar || '') !== c.avatar && dd.ava) dd.ava.at = '';
      if (patch.name !== undefined && String(patch.name || '').trim() !== c.name && dd.nick) dd.nick.at = '';
      /* 「我」那半同理：手改了自己的头像/昵称＝TA 挑好的那套脱钩（2026-11-19）。 */
      if (patch.me && typeof patch.me === 'object') {
        var mm = (c.me && typeof c.me === 'object') ? c.me : {};
        if (dd.meNick && String(patch.me.name == null ? '' : patch.me.name).trim() !== (mm.name || '')) dd.meNick.at = '';
        if (dd.meAva && typeof patch.me.avatar === 'string' && patch.me.avatar !== (mm.avatar || '')) dd.meAva.at = '';
      }
    }
    if (patch.name !== undefined) {
      var n = String(patch.name).trim();
      if (n) c.name = n;
    }
    if (patch.sign !== undefined) c.sign = String(patch.sign || '').trim();
    if (patch.avatar !== undefined) c.avatar = String(patch.avatar || '');
    /* 称呼：只认 'he' / 'she'，别的（含空串）都是「没设置」。
       传 undefined＝这次不动它（编辑面板没开这一格时别把它抹掉）。 */
    if (patch.gender !== undefined) c.gender = (patch.gender === 'he' || patch.gender === 'she') ? patch.gender : '';
    if (patch.me && typeof patch.me === 'object') {
      c.me = {
        name: String(patch.me.name == null ? '' : patch.me.name).trim(),
        avatar: typeof patch.me.avatar === 'string' ? patch.me.avatar : ''
      };
    }
    /* 群成员整份重存（2026-11-21）：编辑器算好完整名单整份递进来，这里只落形不改内容；
       「拉进/移出」的系统行由编辑器按前后差集现拼（谁变了谁知道）。 */
    if (patch.members !== undefined) c.members = normMembers(patch.members);
    XZ.touch();
    return c;
  };

  XZ.addContact = function (o) {
    o = o && typeof o === 'object' ? o : {};
    var list = XZ.contacts();
    var c = normContact({
      id: XZ.uid('c'),
      name: o.name || (o.kind === 'group' ? '群聊' : ('联系人 ' + (list.length + 1))),
      sign: o.sign || '',
      avatar: o.avatar || '',
      gender: o.gender,
      /* 群聊（2026-11-21）：kind 与名单一并落；单聊这两格是缺省值，零影响。 */
      kind: o.kind,
      members: o.members,
      me: (o.me && typeof o.me === 'object') ? o.me : { name: '', avatar: '' }
    }, list.length);
    list.push(c);
    XZ.chat(c.id);
    /* 取卡总闸只有「一位人」用得上；群说话按发言人各自那一本（pickSpeaker 那条线），不给群播种。 */
    if (c.kind !== 'group') {
      XZ.data.cardSrc = XZ.data.cardSrc || {};
      XZ.data.cardSrc[c.id] = { pub: true, own: true };
    }
    XZ.touch();
    return c;
  };

  /* 删一位：他那本聊天、他的取卡总闸一起没。
     绑给他的专属字卡**转成公用**而不是删掉——字是用户自己存的，不能跟着人走。 */
  XZ.delContact = function (cid) {
    var list = XZ.contacts();
    if (list.length <= 1) return false;
    var id = cid || XZ.data.activeChat;
    var i = -1;
    for (var k = 0; k < list.length; k++) if (list[k].id === id) { i = k; break; }
    if (i < 0) return false;
    list.splice(i, 1);
    if (XZ.data.chats) delete XZ.data.chats[id];
    if (XZ.data.cardSrc) delete XZ.data.cardSrc[id];
    XZ.groups().forEach(function (g) {
      if (g.scope === 'own' && g.contactId === id) { g.scope = 'public'; g.contactId = ''; }
    });
    if (XZ.data.activeChat === id) XZ.data.activeChat = list[0].id;
    XZ.touch();
    return true;
  };

  XZ.switchContact = function (cid) {
    var list = XZ.contacts();
    var hit = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === cid) hit = list[i];
    if (!hit) return false;
    XZ.data.activeChat = hit.id;
    XZ.chat(hit.id);
    /* 走进这一位＝TA 的消息已经看得见，属于 TA 的横幅当场收起（言字卡 deskPopDismissChat 同口径） */
    if (XZ.notify && XZ.notify.dismissChat) XZ.notify.dismissChat(hit.id);
    XZ.touch();
    return true;
  };

  /* ---------- 群聊（2026-11-21，言字卡 chats.js 同款伪联系人模型） ----------
     群＝contacts 里一条 kind:'group' 的记录，一本 chats[id] 账、一个 activeChat 位。
     读写只走下面这几个口子，页面不许自己翻 c.kind / c.members。
     成员按 **cid** 存（本站联系人 id 稳定，不用言字卡的按名字键，免掉重名守卫）；
     name 是快照，只在那位联系人被删后给历史署名兜底。 */
  XZ.isGroup = function (cid) {
    var c = XZ.contact(cid);
    return !!(c && c.kind === 'group');
  };
  /* 完整名单（含已被删的成员条目——管理界面要能看到、能手动摘掉） */
  XZ.membersOf = function (cid) {
    var c = XZ.contact(cid);
    return (c && c.kind === 'group' && Array.isArray(c.members)) ? c.members : [];
  };
  /* 还活着的成员（联系人里 id 还找得到的）：署名/取池/抽发言人都认这一份 */
  XZ.liveMembers = function (cid) {
    var list = XZ.contacts();
    return XZ.membersOf(cid).filter(function (mm) {
      for (var i = 0; i < list.length; i++) if (list[i].id === mm.id) return true;
      return false;
    });
  };
  /* 群里那一条消息署谁的名：活人念现名（改名跟着改），人没了念快照（言字卡口径）。 */
  XZ.memberName = function (gid, senderId) {
    if (!senderId) return '';
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) if (list[i].id === senderId) return list[i].name || '联系人';
    var ms = XZ.membersOf(gid);
    for (var j = 0; j < ms.length; j++) if (ms[j].id === senderId) return ms[j].name || '已退出的成员';
    return '已退出的成员';
  };
  /* 发言人的头像：活人走他自己的脸；人没了＝默认人形，别把第一位的脸错安给他。 */
  XZ.memberFaceHTML = function (senderId) {
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) if (list[i].id === senderId) return XZ.faceHTML(senderId);
    return XZ.face();
  };
  /* 这一位发不发言先看他在不在名单里（被删成员的历史消息照旧渲染，但不再产生新话） */
  XZ.pickSpeaker = function (gid, excludeId) {
    var pool = XZ.liveMembers(gid);
    if (excludeId && pool.length > 1) {
      var rest = pool.filter(function (mm) { return mm.id !== excludeId; });
      if (rest.length) pool = rest;
    }
    if (!pool.length) return '';
    return pool[Math.floor(Math.random() * pool.length)].id;
  };

  XZ.contactId = function () { return XZ.data.activeChat || XZ.contacts()[0].id; };

  /* 这一位的取卡来源：两枚总闸（言字卡 noPubCards / noOwnCards 同义） */
  XZ.srcOf = function (cid) {
    XZ.data.cardSrc = XZ.data.cardSrc || {};
    var k = cid || XZ.contactId();
    var s = XZ.data.cardSrc[k];
    if (!s || typeof s !== 'object') s = XZ.data.cardSrc[k] = { pub: true, own: true };
    if (typeof s.pub !== 'boolean') s.pub = true;
    if (typeof s.own !== 'boolean') s.own = true;
    return s;
  };
  XZ.setSrc = function (key, val) {
    XZ.srcOf()[key] = !!val;
    XZ.touch();
  };

  /* 这组字卡，某一位现在用不用得上。
     cid 显式传进来＝按**那一位**的取卡总闸判（信箱给谁写信就用谁那一本，
     不能拿「此刻开着的会话」冒充收信人——言字卡 groupUsableFor 同一条课）。 */
  XZ.groupUsableFor = function (g, cid) {
    if (!g || g.off) return false;
    var who = cid || XZ.contactId();
    var src = XZ.srcOf(who);
    if (g.scope === 'own') return g.contactId === who && src.own !== false;
    return src.pub !== false;
  };
  XZ.groupUsable = function (g) { return XZ.groupUsableFor(g, XZ.contactId()); };

  XZ.groups = function () { return XZ.data.groups || (XZ.data.groups = []); };
  XZ.groupById = function (id) {
    var gs = XZ.groups();
    for (var i = 0; i < gs.length; i++) if (gs[i].id === id) return gs[i];
    return null;
  };

  /* 字卡抽屉：这一位能挑的主字卡组（只读）。
     跟 groupUsable 不是一个口径，别混：
       groupUsable 管的是「TA 抽不抽得到」（受停用与两枚总闸管）；
       这一枚管的是「我能不能挑它发出去」——
       停用的组卡还在库里，就还能翻出来发；别的联系人的专属组不给我看。 */
  XZ.libGroups = function (cid) {
    var id = cid || XZ.contactId();
    return XZ.groups().filter(function (g) {
      if (!g || g.category !== '主字卡') return false;
      if (g.scope === 'own') return g.contactId === id;
      return true;
    });
  };

  /* pool 的三种叫法：
     'main' 或不给 → 全部可用的主字卡
     'ask'          → 「问问 TA」那几组（组上 ask 标记）
     { group: id }  → 某一组（心讯按组抽牌）
     第二参 cid（2026-11-21 群聊配套）：不给＝照旧按此刻开着的会话；
     群里说话按**发言人自己**那一本收窄（言字卡 BUGS #577 同口径），显式传成员 cid。 */
  XZ.pool = function (arg, cid) {
    var out = [];
    var byGroup = arg && typeof arg === 'object' ? arg.group : '';
    XZ.groups().forEach(function (g) {
      if (!XZ.groupUsableFor(g, cid)) return;
      if (g.category !== '主字卡') return;
      /* private 的册子（秘密）只按组抽，绝不进通用池 —— TA 不该抽到它来回我。 */
      if (g.private && byGroup !== g.id) return;
      if (arg === 'ask') { if (!g.ask) return; }
      else if (byGroup) { if (g.id !== byGroup) return; }
      (g.cards || []).forEach(function (c) { if (c) out.push(c); });
    });
    return out;
  };

  var recent = [];
  XZ.pick = function (arg, cid) {
    var pool = XZ.pool(arg, cid);
    if (!pool.length) return '';
    var cand = pool.filter(function (c) { return recent.indexOf(c) < 0; });
    if (!cand.length) cand = pool;
    var c = cand[Math.floor(Math.random() * cand.length)];
    recent.push(c);
    var keep = Math.max(3, Math.min(20, pool.length - 2));
    while (recent.length > keep) recent.shift();
    return c;
  };

  /* ---------- 多字卡拼句（言字卡同名功能） ----------
     一条回话可能由几张字卡拼成。**卡与卡之间必须有分隔**——
     以前是 parts.join('')，两张卡粘成「今天降温了你多穿点」，
     用户分不出是几张（2026-11-18 报的）。
     拼接口径只在 XZ.joinCards 一处：面板（app.js）只调参，不自己拼。 */
  XZ.JOIN_SYMS = [' ', '，', '。', '！', '？', '……', '——', '\n'];

  /* 规整后的多字卡配置。老档没有这一项时走兜底档：
     开 · 38% · 2~5 张 · 固定空格（与 defaults() 里那份必须一致）。 */
  XZ.multiCfg = function () {
    var s = (XZ.data && XZ.data.settings) || {};
    var m = (s.multiCard && typeof s.multiCard === 'object') ? s.multiCard : {};
    var on = m.on === undefined ? true : !!m.on;
    var pct = Math.max(0, Math.min(100, Math.round(m.pct == null ? 38 : m.pct)));
    var min = Math.max(2, Math.min(10, Math.round(m.min == null ? 2 : m.min)));
    var max = Math.max(min, Math.min(10, Math.round(m.max == null ? 5 : m.max)));
    var rand = m.rand === undefined ? false : !!m.rand;
    var syms = Array.isArray(m.syms)
      ? m.syms.filter(function (x) { return XZ.JOIN_SYMS.indexOf(x) >= 0; })
      : [];
    /* 一枚都没选就没有符号可用：退回空格（面板上也不许清空到一枚不剩） */
    if (!syms.length) syms = [' '];
    return { on: on, pct: pct, min: min, max: max, rand: rand, syms: syms };
  };

  /* 这一条回话用几张卡：先掷概率（没掷中就一张），
     掷中了再按 min~max 定张数。 */
  XZ.cardsPerBubble = function () {
    var c = XZ.multiCfg();
    if (!c.on) return 1;
    if (Math.random() * 100 >= c.pct) return 1;
    return c.min + Math.floor(Math.random() * Math.max(1, c.max - c.min + 1));
  };

  /* 把几张字卡拼成一句话。
     rand 关着固定空格；开着每道缝各抽一枚白名单里的符号。
     上一张已经收句（末尾是标点）时**不再叠一枚标点**（免得「呢。。」）——
     但那道缝仍然要隔开：改成空格。卡与卡必须分得清，这是硬规矩。
     第二参 forceSpace（2026-11-18）：信箱自己那枚总闸关着时由调用方传 true＝
     只按空格拼，不借聊天页「拼接随机标点」那一份（两处设置互不影响）。 */
  XZ.joinCards = function (parts, forceSpace) {
    var list = (parts || []).filter(function (x) { return x !== '' && x != null; });
    if (list.length <= 1) return list.join('');
    var c = XZ.multiCfg();
    var out = String(list[0]);
    for (var i = 1; i < list.length; i++) {
      var prev = out.slice(-1);
      var sym = ' ';
      if (!forceSpace && c.rand && c.syms.length) sym = c.syms[Math.floor(Math.random() * c.syms.length)];
      if (sym !== ' ' && sym !== '\n' && '，。！？…—、；：'.indexOf(prev) >= 0) sym = ' ';
      out += sym + String(list[i]);
    }
    return out;
  };

  /* 这一轮回话怎么排：几条、每条几张卡、卡与卡怎么拼。
     cap（2026-11-18「让对方继续说」补）：给正数＝条数封顶——「继续说」的快速档
     （csNormal 关）只回一条，就用 planReply(1)；不给＝照旧按 bubbles 掷。 */
  XZ.planReply = function (cap, cid) {
    var s = XZ.data.settings;
    var n = 1 + Math.floor(Math.random() * Math.max(1, s.bubbles || 1));
    if (cap != null && cap > 0) n = Math.min(n, Math.max(1, Math.round(cap)));
    var out = [];
    for (var i = 0; i < n; i++) {
      var k = XZ.cardsPerBubble();
      var parts = [];
      for (var j = 0; j < k; j++) { var c = XZ.pick('main', cid); if (c) parts.push(c); }
      if (parts.length) out.push(XZ.joinCards(parts));
    }
    return out;
  };

  /* 按类别抽一张：字卡库七类里，聊天回话的媒体掷签（XZ.bubbleMedia）用这一枚取卡。
     口径照 XZ.mailImgs 那条线：私有册子不进通用池，停用的组抽不到（groupUsableFor），
     池空返回 ''——掷中了没货就照常发字，**回话不会因此变空**。
     pickCatAt（2026-11-18）多带两枚：这张是从哪一本书（公用/专属）、哪个组抽出来的。
     表情收纳要凭这两枚把 TA 用过的卡归回原架子——只给一个字符串就不知道它属于谁。 */
  XZ.pickCatAt = function (cat, cid) {
    var who = cid || XZ.contactId();
    var pool = [];
    XZ.groups().forEach(function (g) {
      if (!g || g.category !== cat) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      (g.cards || []).forEach(function (x) {
        if (x) pool.push({ card: x, book: g.scope === 'own' ? 'own' : 'public', gid: g.id });
      });
    });
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  };
  XZ.pickCat = function (cat, cid) {
    var p = XZ.pickCatAt(cat, cid);
    return p ? p.card : '';
  };

  /* 聊天回话的媒体掷签（2026-11-18，言字卡 sticker/image/voice/emoji/kaomoji-prob 同口径）：
     每条回话先掷这一把，掷中哪档就按哪档出：
       表情包 → 整条换成表情包图（kind:'image' imgKind:'sticker'，小档 110）
       图片   → 整条换成图片（kind:'image' imgKind:'image'，大档 220）
       语音   → 整条换成语音条（kind:'voice'；库里的语音没存时长，秒数现掷只做展示，
                点开播的是真字节）
       emoji  → 整条换成一张 emoji 卡（文本类）
       颜文字 → 附加：正文不动，后面拼一张颜文字卡（joinCards 口径，拼接符号照常掷）
     三档真图从「表情包/图片/语音」类抽（卡里是 `idb:key` 钥匙，这里剥前缀给推送）；
     两类文本从「emoji/颜文字」类抽。哪档库空着就落空、看下一档——
     全部落空返回 null＝这条照常发字。判定只在这一处，面板（app.js）只调参。
     另带 cat / card / book（2026-11-18）：表情收纳要知道 TA 用的到底是哪一张、
     属于哪一类哪一本——光有推送出去的那一份（剥了前缀的钥匙、拼好的整句）认不回来。 */
  XZ.bubbleMedia = function (cid, text) {
    var s = (XZ.data && XZ.data.settings) || {};
    function hit(k, def, gate) {
      /* 权限中心的总闸在掷签之前：关掉时一颗骰子都不掷，概率原样留着。 */
      if (gate && !XZ.permOn(gate)) return false;
      var v = s[k];
      var p = v == null ? def : Math.max(0, Math.min(100, Math.round(+v || 0)));
      return p > 0 && Math.random() * 100 < p;
    }
    function mediaOf(cat) {
      var p = XZ.pickCatAt(cat, cid);
      if (!p || typeof p.card !== 'string' || p.card.indexOf(XZ.IDB_PREFIX) !== 0) return null;
      return { key: p.card.slice(XZ.IDB_PREFIX.length), card: p.card, book: p.book };
    }
    function textOf(cat) {
      var p = XZ.pickCatAt(cat, cid);
      if (!p || typeof p.card !== 'string' || XZ.isIdbKey(p.card)) return null;
      return { card: p.card, book: p.book };
    }
    var k, t;
    if (hit('stickerProb', 10, 'mediaWhole') && (k = mediaOf('表情包')))
      return { text: '', extra: { kind: 'image', imgKind: 'sticker', media: k.key }, label: '[表情包]',
        cat: '表情包', card: k.card, book: k.book };
    if (hit('imageProb', 5, 'mediaWhole') && (k = mediaOf('图片')))
      return { text: '', extra: { kind: 'image', imgKind: 'image', media: k.key }, label: '[图片]',
        cat: '图片', card: k.card, book: k.book };
    if (hit('voiceProb', 5, 'mediaWhole') && (k = mediaOf('语音')))
      return { text: '', extra: { kind: 'voice', media: k.key, dur: 1 + Math.floor(Math.random() * 9) }, label: '[语音]',
        cat: '语音', card: k.card, book: k.book };
    if (hit('emojiProb', 8, 'mediaWhole') && (t = textOf('emoji')))
      return { text: t.card, extra: null, label: t.card, cat: 'emoji', card: t.card, book: t.book };
    if (hit('kaomojiProb', 5, 'kaomoji') && (t = textOf('颜文字')) && text)
      return { text: XZ.joinCards([text, t.card]), extra: null, label: XZ.joinCards([text, t.card]),
        cat: '颜文字', card: t.card, book: t.book };
    return null;
  };

  /* 空字池的兜底取件口（2026-11-20 出厂即空库配套）：
     主字卡池一张不剩时，TA 这一轮不该连图一起哑掉——表情包/图片/语音/emoji
     有货就直接发一张，全空才真的没得说（颜文字要拼在正文后面，正文没有就不参加）。
     不掷概率（bubbleMedia 的 hit 是给「有字可说」的轮次锦上添花的）：走到这里＝
     正文已经没货，再掷概率等于默认 90% 的轮次白白哑掉。
     mediaWhole 总闸照旧尊重：闸关着＝整条换媒体这条路整条关，返回 null。
     只在「正文池确认为空」的轮次调用（调用方见 asTick / 聊天回话），别处别接。 */
  XZ.mediaReply = function (cid) {
    if (XZ.permOn && !XZ.permOn('mediaWhole')) return null;
    var who = cid || XZ.contactId();
    function mediaOf(cat) {
      var p = XZ.pickCatAt(cat, who);
      if (!p || typeof p.card !== 'string' || p.card.indexOf(XZ.IDB_PREFIX) !== 0) return null;
      return { key: p.card.slice(XZ.IDB_PREFIX.length), card: p.card, book: p.book };
    }
    function textOf(cat) {
      var p = XZ.pickCatAt(cat, who);
      if (!p || typeof p.card !== 'string' || XZ.isIdbKey(p.card)) return null;
      return { card: p.card, book: p.book };
    }
    var k, t;
    if ((k = mediaOf('表情包')))
      return { text: '', extra: { kind: 'image', imgKind: 'sticker', media: k.key }, label: '[表情包]',
        cat: '表情包', card: k.card, book: k.book };
    if ((k = mediaOf('图片')))
      return { text: '', extra: { kind: 'image', imgKind: 'image', media: k.key }, label: '[图片]',
        cat: '图片', card: k.card, book: k.book };
    if ((k = mediaOf('语音')))
      return { text: '', extra: { kind: 'voice', media: k.key, dur: 1 + Math.floor(Math.random() * 9) }, label: '[语音]',
        cat: '语音', card: k.card, book: k.book };
    if ((t = textOf('emoji')))
      return { text: t.card, extra: null, label: t.card, cat: 'emoji', card: t.card, book: t.book };
    return null;
  };

  /* 媒体单发的落账口（空字池兜底用，asTick 走这条）：med＝XZ.mediaReply 的产物，
     落账、收纳、通知与 asSpeak 同一套，只是不再二次掷签。 */
  XZ.asSpeakMedia = function (cid, med) {
    if (!med) return 0;
    XZ.push('ta', med.text, med.extra, cid);
    if (XZ.stkFavCollect) XZ.stkFavCollect(cid, med);
    XZ.touch();
    var o = {
      title: XZ.contactName(cid),
      body: med.label || med.text,
      src: 'chat',
      uid: 'chat:' + cid,
      cid: cid,
      med: med,
      action: function () { XZ.notify.openChat(cid); }
    };
    if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
    else XZ.notify.send(o);
    return 1;
  };

  /* 图文并发的取件口（2026-11-19，言字卡 tsEnabled + _attachSticker 同口径）：
     TA 的**文字**气泡顺带几张表情包／图片——正文（m.text）由回话链照常给，
     这里只管「带图」的那一半。与上面的 bubbleMedia 是两码事：那枚把整条**换成**媒体
     （字没了），这枚把图**拼进**同一条气泡（字照说、图跟在下面）——所以只在
     bubbleMedia 落空、正文非空时才掷。
     先掷 imageProb（图片大档）、没中再掷 stickerProb（表情包小档），一条气泡只带一种；
     张数 tsMin~tsMax，同一气泡不重复抽同一张，池子比区间短就按池子给多少给多少。
     池子只认 `idb:` 钥匙（跟 mediaOf 同一条课：内联 data: 的大图不进消息）。
     返回 null＝这条不带图；返回 { extra, label, cat, picks } 供回话链拼装与表情收纳。 */
  XZ.tsAttach = function (cid, text) {
    var s = (XZ.data && XZ.data.settings) || {};
    /* tsOn 与权限中心的「附带图片」是同一枚键，只看这一枚。
       别再叠 mediaWhole（「整条换成图或语音」）：那是并列的另一枚开关，
       关掉整条换图不该连带掐掉「字照说、图跟着」这条独立链路。 */
    if (!s.tsOn) return null;
    if (!text) return null;
    function hit(k, def) {
      var v = s[k];
      var p = v == null ? def : Math.max(0, Math.min(100, Math.round(+v || 0)));
      return p > 0 && Math.random() * 100 < p;
    }
    var cat = null;
    if (hit('imageProb', 5)) cat = '图片';
    else if (hit('stickerProb', 10)) cat = '表情包';
    if (!cat) return null;
    var pool = [], seen = {};
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g || g.category !== cat) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, cid)) return;
      (g.cards || []).forEach(function (x) {
        if (typeof x !== 'string' || !x) return;
        if (x.indexOf(XZ.IDB_PREFIX) !== 0) return;
        if (seen[x]) return;
        seen[x] = 1;
        pool.push({ key: x.slice(XZ.IDB_PREFIX.length), card: x, book: g.scope === 'own' ? 'own' : 'public' });
      });
    });
    if (!pool.length) return null;
    var lo = Math.max(1, Math.round(+s.tsMin || 1));
    var hi = Math.max(lo, Math.min(10, Math.round(+s.tsMax || lo)));
    var want = Math.min(pool.length, lo + Math.floor(Math.random() * (hi - lo + 1)));
    var bag = pool.slice(), picks = [];
    for (var i = 0; i < want; i++) {
      picks.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
    }
    var extra = { kind: 'image', imgKind: cat === '图片' ? 'image' : 'sticker', media: picks[0].key };
    /* 两张以上才另写 imgs（一张不写＝不把钥匙存两遍；老读侧都认第一张那格）。 */
    if (picks.length > 1) extra.imgs = picks.map(function (p) { return { k: p.key, in: '' }; });
    return { extra: extra, label: cat === '图片' ? '[图片]' : '[表情包]', cat: cat, picks: picks };
  };

  /* ---------- 表情收纳（2026-11-18；【想收到】2026-11-19 改成抽取，同日再分两种模式） ----------
     表情面板左边那两个架子，两条路子不一样了：
       【喜欢】  ——还是概率收纳：TA 发出、或我从面板发出表情包 / 颜文字 / emoji 的那一张，
                   有概率被记进来（stkLikePct，回复设置里调；机制不变）。
       【想收到】——不再是概率收纳，改成**抽一屉**（2026-11-19 用户口径，同日二改分两档）：
                   · **我自己抽**：当场随机抽 2~10 张，整屉覆盖上一回；
                   · **请 TA 抽**：向联系人申请，TA 有概率答应（XZ.STK_WANT_OK_PCT，出厂 70）
                     或拒绝——拒绝只落一句回话、不抽也不消费冷却；
                     答应后 TA 静候 3 秒从这一类的可用组里随机抽 2~10 张。
                   两种模式共用同一本冷却：每类（表情包/颜文字/emoji）各 10 分钟，
                   **抽完才起算**（拒绝不算抽完）；抽没抽过、上回什么时候抽的记在 wantDrawAt。
     两个架子共用一把查重：**同一张（同类同内容）不许两边都摆**——已经在【喜欢】里的，
     抽【想收到】时直接从池子里让开。
     架子按联系人一本（跟 chats 同一条口径），条目只存卡内容＋类别＋书，
     真图仍是 `idb:<key>` 钥匙——字节留在本机 IndexedDB，主档不跟着涨。
     【喜欢】的判定全在 XZ.stkFavCollect 一处；【想收到】的抽取全在 XZ.stkWantDraw 一处，
     面板只显示与调冷却。 */
  XZ.STK_SHELVES = [
    { k: 'like', n: '喜欢' },
    { k: 'want', n: '想收到' }
  ];
  /* 收得进的只有这三类（图片不在此列：用户要的是「表情」，不是相册） */
  XZ.STK_FAV_CATS = ['表情包', '颜文字', 'emoji'];
  /* 【想收到】抽取的定数：一次抽 2~10 张；抽过之后这一类要静置 10 分钟；
     「请 TA 抽」那一档 TA 答应的概率（0~100，出厂 70）——量具可在页内临时改这枚定数
     做正反对照，它不进设置、不落存档。三类各有一本冷却，互不牵连（2026-11-19 用户口径）。 */
  XZ.STK_WANT_MIN = 2;
  XZ.STK_WANT_MAX = 10;
  XZ.STK_WANT_COOL = 10 * 60 * 1000;
  XZ.STK_WANT_OK_PCT = 70;

  XZ.stkFav = function (cid) {
    var id = cid || XZ.contactId();
    if (!XZ.data.stkFav || typeof XZ.data.stkFav !== 'object') XZ.data.stkFav = {};
    var one = XZ.data.stkFav[id];
    if (!one || typeof one !== 'object') one = XZ.data.stkFav[id] = {};
    ['like', 'want'].forEach(function (k) {
      if (!Array.isArray(one[k])) one[k] = [];
      /* 脏档/导入档里可能掺着已经不是字符串的条目：读的时候顺手滤掉，
         别让一个坏条目把整块面板画崩。 */
      one[k] = one[k].filter(function (r) {
        return r && typeof r === 'object' && typeof r.t === 'string' && r.t;
      });
    });
    return one;
  };

  /* 这一类的抽取钟（绝对时刻，按联系人 × 类别各一枚）。
     存的是时刻不是倒计时——本仓「存时刻不存 setTimeout」的口径。
     返回的总是活对象（懒补），没抽过的类不在上面。 */
  XZ.stkWantDrawAt = function (cid) {
    var one = XZ.stkFav(cid);
    if (!one.wantDrawAt || typeof one.wantDrawAt !== 'object' || Array.isArray(one.wantDrawAt)) {
      one.wantDrawAt = {};
    }
    return one.wantDrawAt;
  };

  /* 抽一屉【想收到】（2026-11-19，同日二改分两种模式）：
     who＝'me'（我自己抽，当场随机）｜'ta'（请 TA 抽，面板那边已经掷过「答应」才进来）。
     · 池子＝这一类**可用**的组摊平（XZ.stickerGroups，跟 TA 自己发表情同一口径），
       公用专属两本一起抽——挑东西不分会哪本；
     · 内联 data: 的真图不进池（跟概率收纳同一条课：大图钉进 localStorage 会把主档撑爆）；
     · 已在【喜欢】里的让开（两个架子同一张查重）；
     · 抽 2~10 张（池子不足就照池子给），**整屉覆盖**这一类上回抽的——别类不动；
     · 条目记 by：这一屉是我抽的、还是 TA 抽的（屉底「上次抽取」那行报得出是谁抽的）；
     · 落 wantDrawAt[类别]＝现在，冷却从这一刻起算（两种模式共用一本钟）。
     返回 { ok, n } 或 { ok:false, why:'empty' }（池子空，抽不了）。 */
  XZ.stkWantDraw = function (cid, cat, who) {
    var id = cid || XZ.contactId();
    if (XZ.STK_FAV_CATS.indexOf(cat) < 0) return { ok: false, why: 'cat' };
    var by = who === 'me' ? 'me' : 'ta';
    var seen = {};
    var pool = [];
    (XZ.stickerGroups ? XZ.stickerGroups() : []).forEach(function (g) {
      if (g.cat !== cat) return;
      g.list.forEach(function (t) {
        if (typeof t !== 'string' || !t) return;
        /* 内联 data: 的图不抽——面板里的卡都是 idb: 钥匙，这条只挡漏网的裸图 */
        if (/^data:/i.test(t)) return;
        if (seen[t]) return;
        seen[t] = 1;
        pool.push({ t: t, book: g.scope === 'own' ? 'own' : 'public' });
      });
    });
    /* 只让开**已在【喜欢】里的**（两个架子同一张不许两边都摆）。
      ⚠ 别用 XZ.stkFavAt——它连【想收到】也查，抽过一屉后整池都被让空，第二屉永远抽不出来；
      上一屉本来就要整屉覆盖，不该挡自己的池子。 */
    var one = XZ.stkFav(id);
    pool = pool.filter(function (p) {
      var L = one.like || [];
      for (var i = 0; i < L.length; i++) {
        if (L[i].t === p.t && L[i].cat === cat) return false;
      }
      return true;
    });
    if (!pool.length) return { ok: false, why: 'empty' };
    var want = Math.min(XZ.STK_WANT_MAX,
      Math.max(1, XZ.STK_WANT_MIN + Math.floor(Math.random() * (XZ.STK_WANT_MAX - XZ.STK_WANT_MIN + 1))));
    var n = Math.min(want, pool.length);
    /* 整屉覆盖：先把这一类旧的清掉（别类不动），再放新抽的。 */
    one.want = (one.want || []).filter(function (r) { return r.cat !== cat; });
    var now = Date.now();
    for (var i = 0; i < n; i++) {
      var j = i + Math.floor(Math.random() * (pool.length - i));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      one.want.push({ t: pool[i].t, cat: cat, book: pool[i].book, n: 1, at: now, by: by });
    }
    XZ.stkWantDrawAt(id)[cat] = now;
    XZ.touch();
    return { ok: true, n: n };
  };

  /* 这一张已经在哪个架子里了（'' ＝两边都没有）。
     两个方向、两个架子共用这一把查重：**同样的内容不许重复归入**（2026-11-18 用户口径）——
     同一张进过喜欢的，再遇见也不往想收到里塞第二份；一个架子摆同一张五遍只是噪音。 */
  XZ.stkFavAt = function (cid, t, cat) {
    if (typeof t !== 'string' || !t) return '';
    var one = XZ.stkFav(cid);
    for (var i = 0; i < XZ.STK_SHELVES.length; i++) {
      var k = XZ.STK_SHELVES[i].k;
      var list = one[k] || [];
      for (var j = 0; j < list.length; j++) {
        if (list[j].t === t && list[j].cat === cat) return k;
      }
    }
    return '';
  };

  /* 记一张：同一张（同类同内容）进过一次就不再进——重复归入直接挡掉，
     连次数都不再累加（用户要的是「不可重复归入」，不是「记了几回」）。
     返回 true＝这次真收进去了。 */
  XZ.stkFavAdd = function (cid, shelf, rec) {
    if (shelf !== 'like' && shelf !== 'want') return false;
    if (!rec || typeof rec.t !== 'string' || !rec.t) return false;
    if (XZ.STK_FAV_CATS.indexOf(rec.cat) < 0) return false;
    if (XZ.stkFavAt(cid, rec.t, rec.cat)) return false;
    var list = XZ.stkFav(cid)[shelf];
    list.push({
      t: rec.t,
      cat: rec.cat,
      /* book：public/own/mine 三本（2026-11-20 加「我的」——我自己攒的书里发出去的也算）。 */
      book: (rec.book === 'own' || rec.book === 'mine') ? rec.book : 'public',
      /* n 只为接老档里已经记过次数的那几条：新收的一律 1，不再累加。 */
      n: 1,
      at: Date.now()
    });
    XZ.touch();
    return true;
  };

  /* 这一张落不落【喜欢】：TA 发的算 TA 的反应，我发的算 TA 的回礼（两个方向共用）。
     ⚠ 只管【喜欢】一个架子——【想收到】2026-11-19 起不再是概率收纳，
     改成面板里点一下、TA 随机抽一屉（XZ.stkWantDraw），老设置键 stkWantPct 由此作废，
     档里留着也不认。判定只此一处，返回是否收进去了，调用方只当通知。 */
  XZ.stkFavCollect = function (cid, med) {
    if (!XZ.permOn('stkFav')) return '';
    if (!med || typeof med !== 'object') return '';
    if (XZ.STK_FAV_CATS.indexOf(med.cat) < 0) return '';
    if (typeof med.card !== 'string' || !med.card) return '';
    /* 内联 data: 的真图不收（把一张大图钉进 localStorage）；面板里的卡都是 idb: 钥匙。 */
    if (/^data:/i.test(med.card)) return '';
    /* 已经在架子上的不再掷：同一张不许重复归入（含「换个架子再记一次」）。 */
    if (XZ.stkFavAt(cid, med.card, med.cat)) return '';
    var s = (XZ.data && XZ.data.settings) || {};
    var v = s.stkLikePct;
    var p = v == null ? 6 : Math.max(0, Math.min(100, Math.round(+v || 0)));
    if (!(p > 0 && Math.random() * 100 < p)) return '';
    XZ.stkFavAdd(cid, 'like', { t: med.card, cat: med.cat, book: med.book });
    return 'like';
  };

  /* ---------- 「我的」书（2026-11-20，表情包面板第三本） ----------
     我自己攒的分组册，跟字卡库（公用/专属）硬隔离：TA 的取词池（XZ.pool）、
     抽架子的池（XZ.stickerGroups）都不认它——TA 抽话、抽屉永远摸不到这里。
     一组一条 { id:'gm-…', cat: 表情包|图片|颜文字|emoji, name, list:[卡] }，
     真图两类卡里只存 idb:<key> 钥匙（字节进本机 IndexedDB），同内容去重。
     判定与清洗全在 core 一处，面板只管摆。 */
  XZ.myStkRoot = function () {
    if (!Array.isArray(XZ.data.myStk)) XZ.data.myStk = [];
    return XZ.data.myStk;
  };
  /* 列组（可按类筛）；现场清洗：形状不对的组让开，list 不是数组就地补成空数组。 */
  XZ.myStkGroups = function (cat) {
    var out = [];
    XZ.myStkRoot().forEach(function (g) {
      if (!g || typeof g !== 'object' || !g.id) return;
      if (!XZ.STK_CATS || XZ.STK_CATS.indexOf(g.cat) < 0) return;
      if (!Array.isArray(g.list)) g.list = [];
      if (cat && g.cat !== cat) return;
      out.push(g);
    });
    return out;
  };
  XZ.myStkGroup = function (id) {
    var hit = null;
    XZ.myStkGroups().forEach(function (g) { if (!hit && g.id === id) hit = g; });
    return hit;
  };
  XZ.myStkAddGroup = function (cat, name) {
    if (!XZ.STK_CATS || XZ.STK_CATS.indexOf(cat) < 0) return null;
    var g = { id: XZ.uid('gm'), cat: cat, name: String(name == null ? '' : name).trim() || cat, list: [] };
    XZ.myStkRoot().push(g);
    XZ.touch();
    return g;
  };
  XZ.myStkRenameGroup = function (id, name) {
    var g = XZ.myStkGroup(id);
    var n = String(name == null ? '' : name).trim();
    if (!g || !n || n === g.name) return false;
    g.name = n;
    XZ.touch();
    return true;
  };
  XZ.myStkDelGroup = function (id) {
    var root = XZ.myStkRoot();
    for (var i = 0; i < root.length; i++) {
      if (root[i] && root[i].id === id) { root.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };
  /* 添卡：同组同内容去重；空串让开。返回真添进去的张数。 */
  XZ.myStkAddCards = function (id, arr) {
    var g = XZ.myStkGroup(id);
    if (!g || !Array.isArray(arr)) return 0;
    var added = 0;
    arr.forEach(function (c) {
      if (typeof c !== 'string' || !c) return;
      if (g.list.indexOf(c) >= 0) return;
      g.list.push(c);
      added++;
    });
    if (added) XZ.touch();
    return added;
  };
  /* 删卡：按卡内容删（面板上每张卡一枚 ×）。返回真删掉的张数。 */
  XZ.myStkDelCards = function (id, arr) {
    var g = XZ.myStkGroup(id);
    if (!g || !Array.isArray(arr)) return 0;
    var n = 0;
    arr.forEach(function (c) {
      var i = g.list.indexOf(c);
      if (i >= 0) { g.list.splice(i, 1); n++; }
    });
    if (n) XZ.touch();
    return n;
  };

  /* ---------- 拍一拍的「我的」书（2026-11-21，myStk 同款，少一层 cat） ----------
     一组一条 { id:'gp-…', name, list:[动作] }。判定与清洗全在 core 一处，
     面板只管摆；TA 的抽话池（XZ.pokeGroups/pokePick）不认这本书。 */
  XZ.myPokeRoot = function () {
    if (!Array.isArray(XZ.data.myPoke)) XZ.data.myPoke = [];
    return XZ.data.myPoke;
  };
  /* 列组；现场清洗：形状不对的组让开，list 不是数组就地补成空数组。 */
  XZ.myPokeGroups = function () {
    var out = [];
    XZ.myPokeRoot().forEach(function (g) {
      if (!g || typeof g !== 'object' || !g.id) return;
      if (!Array.isArray(g.list)) g.list = [];
      out.push(g);
    });
    return out;
  };
  XZ.myPokeGroup = function (id) {
    var hit = null;
    XZ.myPokeGroups().forEach(function (g) { if (!hit && g.id === id) hit = g; });
    return hit;
  };
  XZ.myPokeAddGroup = function (name) {
    var g = { id: XZ.uid('gp'), name: String(name == null ? '' : name).trim() || '常用', list: [] };
    XZ.myPokeRoot().push(g);
    XZ.touch();
    return g;
  };
  XZ.myPokeRenameGroup = function (id, name) {
    var g = XZ.myPokeGroup(id);
    var n = String(name == null ? '' : name).trim();
    if (!g || !n || n === g.name) return false;
    g.name = n;
    XZ.touch();
    return true;
  };
  XZ.myPokeDelGroup = function (id) {
    var root = XZ.myPokeRoot();
    for (var i = 0; i < root.length; i++) {
      if (root[i] && root[i].id === id) { root.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };
  /* 添句：同组同原文去重；空串让开。返回真添进去的条数。 */
  XZ.myPokeAddCards = function (id, arr) {
    var g = XZ.myPokeGroup(id);
    if (!g || !Array.isArray(arr)) return 0;
    var added = 0;
    arr.forEach(function (c) {
      if (typeof c !== 'string' || !c) return;
      var s = c.trim();
      if (!s || g.list.indexOf(s) >= 0) return;
      g.list.push(s);
      added++;
    });
    if (added) XZ.touch();
    return added;
  };
  /* 删句：按原文删（管理器里每句一枚 ×）。返回真删掉的条数。 */
  XZ.myPokeDelCards = function (id, arr) {
    var g = XZ.myPokeGroup(id);
    if (!g || !Array.isArray(arr)) return 0;
    var n = 0;
    arr.forEach(function (c) {
      var i = g.list.indexOf(c);
      if (i >= 0) { g.list.splice(i, 1); n++; }
    });
    if (n) XZ.touch();
    return n;
  };

  /* ---------- 字卡抽屉的随机抽取（2026-11-19，照表情包【想收到】同日制） ----------
     四屉：「想收到的话 / 正在想的话 / 没说出口的话 / 秘密」。
     **池子 2026-11-21 起四屉同一口**（用户圈四枚 chip 口径「应该都是从字卡库的
     【公用字卡】和【专属字卡】里抽取」）：主字卡池 XZ.pool('main')＝公用＋专属两本书里
     这一位取得到的组（停用/总闸/private 册不进，跟 TA 回话同一口径）。
     原来三屉各挂一本主题册（d-wished / d-unsaid / d-secret）——出厂即空库后那三本
     永远是空的（2026-11-20 退役进 SEED_RETIRED_GROUPS），抽屉才一直空着。主题册不再
     当池子；老档里这三组还在库里，照普通主字卡组自然进池（d-secret 是 private 册，
     照旧不进通用池）。屉名只留「这一手是什么」的意思（想收到的/正在想的/没说出口的/秘密），
     屉与屉的差别只剩各一本 10 分钟冷却与各自那一手。
     两种模式（页面管，core 只管抽）：我自己抽（当场）/ 请 TA 抽（TA 答应有概率，
     XZ.CD_OK_PCT 出厂 70——页内定数不进设置，跟 STK_WANT_OK_PCT 同一口径）。
     **跨屉去重**（2026-11-19 用户口径「抽取页面完整的、不用一直显示重复的字」）：
     抽取时让开**眼下四屉里已经摆着的字**（含本屉上一屉）——新抽的一屉尽量不重样；
     躲不开（池子太小）才照池子抽，绝不因此空抽。
     每屉各有一本 10 分钟冷却，互不牵连；抽取钟存绝对时刻（「存时刻不存 setTimeout」口径）。
     抽取全在 XZ.cdDraw 一处，面板只显示与调冷却。 */
  /* s＝抽控行 chip 的短文案（2026-11-19 三改，用户圈图口径「省略重复的字、并列一行」）：
     重复的「随手抽几张 TA …」收进行头一枚小注，chip 只留各自的差别，四枚一行放得下。
     老字段 tip（「的秘密」那半截全话）随竖排一列一起退役；gid（各挂一本主题册）随
     2026-11-21 池子并口一起退役——四屉不再各认各的册子。 */
  XZ.CD_DRAWS = [
    { k: 'wish',   n: '想收到的话',   s: '想收到的' },
    { k: 'think',  n: '正在想的话',   s: '正在想的' },
    { k: 'unsaid', n: '没说出口的话', s: '没说出口的' },
    { k: 'secret', n: '秘密',        s: '秘密' }
  ];
  /* 一次抽 2~10 张；抽过之后这一屉要静置 10 分钟（四屉互不牵连）。 */
  XZ.CD_DRAW_MIN = 2;
  XZ.CD_DRAW_MAX = 10;
  XZ.CD_DRAW_COOL = 10 * 60 * 1000;
  /* 请 TA 抽时 TA 答应的概率（0~100，出厂 70；拒绝只落回话，不抽、不消费冷却）。 */
  XZ.CD_OK_PCT = 70;

  /* 这一位那本抽屉账（懒补、读时顺手滤脏档，stkFav 同一手法）。
     老档（两屉那版）没有 by 的按「TA 抽的」算——那时只有请 TA 抽这一条路。 */
  XZ.cdDrawOf = function (cid) {
    var id = cid || XZ.contactId();
    if (!XZ.data.cdDraw || typeof XZ.data.cdDraw !== 'object') XZ.data.cdDraw = {};
    var one = XZ.data.cdDraw[id];
    if (!one || typeof one !== 'object') one = XZ.data.cdDraw[id] = {};
    (XZ.CD_DRAWS || []).forEach(function (x) {
      var r = one[x.k];
      if (!r || typeof r !== 'object') r = one[x.k] = {};
      if (!Array.isArray(r.cards)) r.cards = [];
      r.cards = r.cards.filter(function (t) { return typeof t === 'string' && t; });
      if (typeof r.at !== 'number' || !isFinite(r.at)) r.at = 0;
      if (r.by !== 'me' && r.by !== 'ta') r.by = r.at ? 'ta' : '';
    });
    return one;
  };

  /* 这一屉的抽取钟（绝对时刻，按人 × 屉各一枚；0＝还没抽过）。 */
  XZ.cdDrawAt = function (cid, kind) {
    var r = (XZ.cdDrawOf(cid) || {})[kind];
    return (r && r.at) || 0;
  };

  /* 四屉的池子（去重后的干净数组）：公用＋专属两本书的主字卡（XZ.pool('main')）。
     def 参数留着不看了——2026-11-21 起四屉同一口池子（老调用处还在传）。 */
  XZ.cdPoolOf = function () {
    var pool = XZ.pool('main') || [];
    var seen = {}, out = [];
    pool.forEach(function (t) {
      if (typeof t !== 'string' || !t) return;
      if (seen[t]) return;
      seen[t] = 1;
      out.push(t);
    });
    return out;
  };

  /* 抽一屉字卡（机制照 XZ.stkWantDraw 同一套，who 记这屉是谁抽的）：
     · 池子＝公用＋专属两本书的主字卡（XZ.cdPoolOf，四屉同一口），池子不足就照池子给；
     · **跨屉去重**：让开眼下四屉里已经摆着的字（含本屉上一屉）——
       躲得开就只从没摆过的里抽；躲不开（让完剩不到 2 张）才照整池抽，不因此空抽；
     · 抽 2~10 张，**整屉覆盖**这一屉上回抽的——别屉不动；
     · 落 at＝现在、by＝who，冷却从这一刻起算。
     返回 { ok:true, n } 或 { ok:false, why:'empty'|'kind' }。 */
  XZ.cdDraw = function (cid, kind, who) {
    var id = cid || XZ.contactId();
    var def = null;
    (XZ.CD_DRAWS || []).forEach(function (x) { if (x.k === kind) def = x; });
    if (!def) return { ok: false, why: 'kind' };
    var pool = XZ.cdPoolOf(def);
    if (!pool.length) return { ok: false, why: 'empty' };
    /* 跨屉去重：把眼下四屉里摆着的字全让开。 */
    var one = XZ.cdDrawOf(id);
    var shown = {};
    (XZ.CD_DRAWS || []).forEach(function (x) {
      ((one[x.k] && one[x.k].cards) || []).forEach(function (t) { shown[t] = 1; });
    });
    var src = pool.filter(function (t) { return !shown[t]; });
    if (src.length < XZ.CD_DRAW_MIN) src = pool;
    var want = Math.min(XZ.CD_DRAW_MAX,
      Math.max(1, XZ.CD_DRAW_MIN + Math.floor(Math.random() * (XZ.CD_DRAW_MAX - XZ.CD_DRAW_MIN + 1))));
    var n = Math.min(want, src.length);
    for (var i = 0; i < n; i++) {
      var j = i + Math.floor(Math.random() * (src.length - i));
      var tmp = src[i]; src[i] = src[j]; src[j] = tmp;
    }
    var rec = one[kind];
    rec.cards = src.slice(0, n);
    rec.at = Date.now();
    rec.by = who === 'me' ? 'me' : 'ta';
    XZ.touch();
    return { ok: true, n: n };
  };

  /* 回信（写信页）：现场组装一段正文。
     引用（quoteLetterPct，出厂 25%）：把你最近一封信的首行以「> 」抬进来；
     提及（mentionChatPct，出厂 30%）：从聊天里挑一句你说过的短话揉进正文；
     两枚都掷不中、或没材料，就落回纯字卡回信——**回信不会是空的**。 */
  XZ.planLetter = function (cid) {
    var s = XZ.data.settings;
    var who = cid || XZ.contactId();
    var quotePct = s.quoteLetterPct == null ? 25 : s.quoteLetterPct;
    var mentionPct = s.mentionChatPct == null ? 30 : s.mentionChatPct;
    var out = [];

    /* 回信先回应你的信（言字卡 _replyRespondLine 同口径，2026-11-18 补）：
       库里若有「信的回应」这一组（TA 心里那句应答），50% 先抬一句再进正文；
       组不在／组里没卡就整段跳过——回信退回纯字卡，不因此变空。 */
    if (Math.random() < 0.5) {
      var gl = XZ.groups().filter(function (g) {
        return g && (g.name || '') === '信的回应' && !g.private && XZ.groupUsableFor(g, who);
      })[0];
      var cl = gl ? (gl.cards || []).filter(function (x) { return x && !XZ.isIdbKey(x); }) : [];
      if (cl.length) out.push(cl[Math.floor(Math.random() * cl.length)]);
    }

    if (quotePct > 0 && Math.random() * 100 < quotePct) {
      /* 只抬**这一位这一册**里最新的那封我寄出的信：拿别人那本的信来引，
         读起来像回错了人（言字卡先按册筛再取，同一课） */
      var mine = XZ.letterBook(who).filter(function (l) { return l.from === 'me'; });
      if (mine.length) {
        var first = String(mine[0].text || '').split('\n')[0].trim();
        if (first) out.push('> ' + first);
      }
    }

    if (mentionPct > 0 && Math.random() * 100 < mentionPct) {
      var c = XZ.chat(cid);
      var msgs = (c && c.msgs) || [];
      var said = msgs.filter(function (m) {
        return m.from === 'me' && m.text && !m.kind && m.text.length <= 24;
      });
      if (said.length) {
        var one = said[Math.floor(Math.random() * said.length)].text;
        out.push('你之前说「' + one + '」');
      }
    }

    /* 回信的主句走**信纸自己那一份**张数区间（mail.minCards~maxCards），
       不再借聊天的「多字卡拼句」——那一枚是回话的节奏，信件是另一种东西。
       取池按收信那一位（who）；拼接口径仍然只有 XZ.joinCards 一处。 */
    var card = XZ.letterBody(who);
    if (card) out.push(card);
    if (!out.length) out.push('收到了。');
    return out.join('\n');
  };

  /* ===========================================================
     信箱：TA 自己会写信来（照言字卡 js/mailbox.js 那套）
     -----------------------------------------------------------
     言字卡的三层：排钟（min~max 分钟）→ 到点掷概率 → 每日上限；
     另加一份「回信」：我寄出 → 掷 replyPct → 等 replyMin~replyMax。
     这里只搬机制，数按序字卡自己的节奏定（见 defaults 里的注释）。

     唯一口径（面板只调参，判定都在这里）：
       XZ.mailCfg()        一份规整过的参数（缺项回落出厂，老档零迁移）
       XZ.letterBody(cid)  一封信的正文＝区间内几张字卡拼起来（用**收信那一位**的池）
       XZ.mailTodayCount(cid) 这一位今天已收几封**主动**信（回信不算）
       XZ.mailDeliver()    一封信到手的唯一出口（落库 + 聊天指针 + 提醒）
       XZ.mailTick()       那口钟：到点就写、到点就回；页面每 30 秒叫一次
     =========================================================== */

  function mailNum(v, lo, hi, dflt) {
    var x = Number(v);
    if (v === undefined || v === null || v === '' || !isFinite(x)) return dflt;
    return Math.max(lo, Math.min(hi, Math.round(x)));
  }

  /* 规整过的信箱参数。老档没有 settings.mail → 全走出厂值，
     升级后行为只多一件事（TA 会自己写信来），不会把别的节奏带跑。 */
  XZ.mailCfg = function () {
    var s = (XZ.data && XZ.data.settings) || {};
    var m = (s.mail && typeof s.mail === 'object') ? s.mail : {};
    var minMin = mailNum(m.minMin, 1, 1440, 1);
    /* 一封信几张卡：1~999（2026-11-20 照言字卡抬的，原先钉在 1~10＝信只有一两句话），
       出厂 10~25（2026-11-20 晚改小） */
    var minCards = mailNum(m.minCards, 1, 999, 10);
    var minImages = mailNum(m.minImages, 0, 9, 0);
    var replyMin = mailNum(m.replyMin, 1, 3600, 14);
    return {
      on: m.on !== false,
      daily: mailNum(m.daily, 0, 20, 2),
      pct: mailNum(m.pct, 0, 100, 60),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 30)),
      minCards: minCards,
      maxCards: Math.max(minCards, mailNum(m.maxCards, 1, 999, 25)),
      /* 组信正文用哪几类（颜文字/emoji 是文本，能拼进正文；表情包/图片走下面的夹图） */
      useKaomoji: m.useKaomoji !== false,
      useEmoji: m.useEmoji !== false,
      punct: m.punct === true,
      attachSticker: m.attachSticker !== false,
      attachImage: m.attachImage !== false,
      /* 张数区间：下限 0＝这一封有时不夹；上下都 0＝一封不夹（不是回落出厂） */
      minImages: minImages,
      maxImages: Math.max(minImages, mailNum(m.maxImages, 0, 9, 1)),
      pushOn: m.pushOn !== false,
      pushPct: mailNum(m.pushPct, 0, 100, 30),
      replyPct: mailNum(m.replyPct, 0, 100, 100),
      replyMin: replyMin,
      replyMax: Math.max(replyMin, mailNum(m.replyMax, 1, 3600, 34))
    };
  };

  /* 写信能用的文本卡池（按**收信那一位**取）：
     主字卡 恒在；颜文字 / emoji 按上面两枚勾选叠加。
     图片卡是 idb: 钥匙，拼进正文只会印出乱码——挡在池外（言字卡 cardText 那把尺同口径）。
     private 的册子（秘密）不进通用池：TA 不该把秘密写进信里。 */
  XZ.letterPool = function (cid) {
    var c = XZ.mailCfg();
    var who = cid || XZ.contactId();
    var cats = ['主字卡'];
    if (c.useKaomoji) cats.push('颜文字');
    if (c.useEmoji) cats.push('emoji');
    var out = [];
    XZ.groups().forEach(function (g) {
      if (!g || cats.indexOf(g.category) < 0) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      (g.cards || []).forEach(function (x) {
        if (!x || XZ.isIdbKey(x)) return;
        out.push(x);
      });
    });
    return out;
  };

  /* 一封新信的正文：区间内掷张数，逐张取卡，再走唯一的拼接口径。
     池空时返回 ''——调用方静默跳过，不写一封空信。 */
  XZ.letterBody = function (cid) {
    var c = XZ.mailCfg();
    var pool = XZ.letterPool(cid);
    if (!pool.length) return '';
    var maxN = Math.min(c.maxCards, pool.length);
    var minN = Math.min(c.minCards, maxN);
    var n = minN + Math.floor(Math.random() * (maxN - minN + 1));
    var parts = [];
    for (var i = 0; i < n; i++) parts.push(pool[Math.floor(Math.random() * pool.length)]);
    /* 信内部那枚总闸关着＝只按空格拼（不借聊天页「拼接随机标点」） */
    return XZ.joinCards(parts, !c.punct);
  };

  /* 信里夹的图（言字卡 _mbAttachImgs 同口径）：
     池＝这一位取得到的「表情包」（attachSticker）/「图片」（attachImage）两类真图；
     张数在下限~上限里现掷，顶到库里那么多张为止；同一封不夹同一张两次。
     返回的是卡里那把 `idb:key` 钥匙，展示时由页面换回地址。 */
  XZ.mailImgs = function (cid) {
    var c = XZ.mailCfg();
    if (c.maxImages <= 0) return [];
    var who = cid || XZ.contactId();
    var seen = {};
    var pool = [];
    XZ.groups().forEach(function (g) {
      if (!g) return;
      if (g.category === '表情包') { if (!c.attachSticker) return; }
      else if (g.category === '图片') { if (!c.attachImage) return; }
      else return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      (g.cards || []).forEach(function (x) {
        if (!x || typeof x !== 'string') return;
        if (seen[x]) return;
        seen[x] = 1;
        pool.push(x);
      });
    });
    if (!pool.length) return [];
    var want = Math.min(pool.length,
      c.minImages + Math.floor(Math.random() * (c.maxImages - c.minImages + 1)));
    var bag = pool.slice(), picks = [];
    for (var i = 0; i < want; i++) picks.push(bag.splice(Math.floor(Math.random() * bag.length), 1)[0]);
    return picks;
  };

  /* 一封信账上那几张图：两张以上走 m.imgs（单张仍只写 m.img，与聊天侧同一形） */
  XZ.letterImgsOf = function (m) {
    if (!m) return [];
    if (Array.isArray(m.imgs)) return m.imgs.filter(function (u) { return typeof u === 'string' && u; });
    return m.img ? [m.img] : [];
  };

  /* 按 id 取一封信（读信页、聊天指针两处共用） */
  XZ.letterById = function (id) {
    if (!id) return null;
    var ls = XZ.letters();
    for (var i = 0; i < ls.length; i++) if (ls[i] && ls[i].id === id) return ls[i];
    return null;
  };

  /* 这一封信是谁的：老信没有 cid（分册之前落的）一律归主联系人，
     与言字卡 `m.cid || mainChatId()` 同一把尺——旧档一个字节不改。 */
  XZ.letterCid = function (m) {
    return (m && m.cid) || (XZ.contacts()[0] || {}).id || 'c0';
  };

  /* 某一位那一册里的信（新→旧），idx 之外不给页面留别的排序口径 */
  XZ.letterBook = function (cid) {
    var who = cid || XZ.contactId();
    return XZ.letters().filter(function (l) { return l && XZ.letterCid(l) === who; })
      .slice().sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  };

  /* 第几封＝它在那个人那一类信里按时间排第几（最早＝第 1 封）。
     寄出与来信各数各的：混着数会出现「我的第 3 封」这种对不上的话。 */
  XZ.letterNoOf = function (m) {
    if (!m) return 0;
    var same = XZ.letterBook(XZ.letterCid(m)).filter(function (x) {
      return (x.from === 'me') === (m.from === 'me');
    });
    var ids = same.map(function (x) { return x.id; });
    var at = ids.indexOf(m.id);
    return at < 0 ? same.length : same.length - at;
  };

  /* 正文 → HTML（空行切段、每段一枚 <p>；「> 」起头的行是引用）。
     读信页与「TA 当面摊开」那一层共用这一份——不留第二套排版。 */
  XZ.letterBodyHTML = function (raw) {
    var txt = String(raw == null ? '' : raw);
    var blocks = [], buf = [], quotes = [];
    function flushBuf() {
      if (!buf.length) return;
      blocks.push({ t: 'p', s: buf.join('\n') });
      buf = [];
    }
    function flushQ() {
      if (!quotes.length) return;
      blocks.push({ t: 'q', s: quotes.join('\n') });
      quotes = [];
    }
    txt.split('\n').forEach(function (line) {
      if (/^>\s?/.test(line)) { flushBuf(); quotes.push(line.replace(/^>\s?/, '')); return; }
      if (!line.trim()) { flushQ(); flushBuf(); return; }
      flushQ();
      buf.push(line);
    });
    flushQ(); flushBuf();
    if (!blocks.length) return '<p>' + XZ.esc(txt) + '</p>';
    return blocks.map(function (b) {
      if (b.t === 'q') return '<div class="lq"><span class="lq-src">信里写道</span>' + XZ.esc(b.s) + '</div>';
      return '<p>' + XZ.esc(b.s) + '</p>';
    }).join('');
  };

  /* 真图地址从本机取回来（卡里存的是 idb: 钥匙，也可能是直链/DataURL） */
  XZ.fillImgRefs = function (box) {
    if (!box) return;
    /* 落定淡入（imgin，muse.css v16）：信里的图从本机取回来那一刻
       从 30% 浮到实色，挂在 load 上——慢图也不会错过这一拍。 */
    function arrive(img) {
      img.addEventListener('load', function () { img.classList.add('arrive'); }, { once: true });
    }
    box.querySelectorAll('img[data-ref]').forEach(function (img) {
      var ref = img.getAttribute('data-ref');
      if (!ref) return;
      if (/^(data:|https?:)/i.test(ref)) { arrive(img); img.src = ref; return; }
      if (ref.indexOf(XZ.IDB_PREFIX) === 0 && XZ.media && XZ.media.url) {
        XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) {
          if (!u) return;
          arrive(img);
          img.src = u;
        }).catch(function () {});
      }
    });
  };

  /* 一封信的信纸（抬头 · 回信由头 · 正文 · 夹图 · 落款 · 蜡印）——唯一一份排版。
     把「打开一封信」收在一处，是为了不让聊天里那一层和信箱页各画一套。
     2026-11-18 改成**真·信纸**：壳照写信页那张 .lt-paper（纸底、圆角、投影、抬头日期栏），
     正文按 30.75px 的横线走（与写信页 textarea 同一条周期），字落在格子里——
     读信与写信是同一张纸，不再是一层灰底弹层。 */
  XZ.letterViewHTML = function (m) {
    if (!m) return '';
    var mine = m.from === 'me';
    var who = XZ.letterCid(m);
    var imgs = XZ.letterImgsOf(m);
    var src = (!mine && m.replyTo) ? XZ.letterById(m.replyTo) : null;
    return '<div class="letter-full lt-read lt-paper">' +
      '<div class="lt-hd">' +
      '<span class="to">' + XZ.esc(mine ? '寄给 ' + XZ.contactName(who) : XZ.contactName(who) + ' 写来') + '</span>' +
      '<em>' + XZ.dayLabel(m.t) + ' · ' + XZ.hm(m.t) + ' · 第 ' + XZ.letterNoOf(m) + ' 封</em>' +
      '</div>' +
      (src ? '<div class="lf-why"><span>回信</span>' +
        '<button class="lf-jump" type="button" data-jump="' + XZ.esc(src.id) + '">回你 ' +
        XZ.esc(XZ.dayLabel(src.t)) + ' 的那封信</button></div>' : '') +
      '<div class="lf-body lt-lines">' + XZ.letterBodyHTML(m.text) +
      (imgs.length ? '<div class="lf-imgs' + (imgs.length > 1 ? ' grid' : '') + '">' + imgs.map(function (u) {
        return '<img alt="信里的图" data-ref="' + XZ.esc(u) + '">';
      }).join('') + '</div>' : '') +
      '</div>' +
      '<div class="lf-sign">— ' + XZ.esc(mine ? XZ.meName(who) : XZ.contactName(who)) + '</div>' +
      '<span class="wax">' + (mine ? '寄' : '收') + '</span>' +
      '</div>';
  };

  /* ---------- 信箱增强（2026-11-18）：收藏 / 收发分栏 / 单独导出导入 ---------- */

  /* 收藏：信上就一枚 fav 布尔，写在信件本身，跟着整份存档走。
     toggle 返回新的收藏态；只动这一封，不碰别的。 */
  XZ.letterFavToggle = function (id) {
    var l = XZ.letterById(id);
    if (!l) return false;
    l.fav = !l.fav;
    XZ.touch();
    return !!l.fav;
  };

  /* 收发分栏判定：来信（from=ta）里，若我回过它（存在一封 from=me 的 replyTo
     指向它）＝「已回」，否则未读＝「新」，读过＝「看过」。寄出的信另有口径。
     返回 'new'|'replied'|'read'|'sent'——列表标签就照这枚出。 */
  XZ.letterState = function (m) {
    if (!m) return '';
    if (m.from === 'me') return 'sent';
    if (XZ.letterRepliedByMe(m.id)) return 'replied';
    return m.read ? 'read' : 'new';
  };
  XZ.letterRepliedByMe = function (id) {
    if (!id) return false;
    return XZ.letters().some(function (x) {
      return x && x.from === 'me' && x.replyTo === id;
    });
  };

  /* 信箱单独导出：只带这一批信（含夹图的 idb 钥匙），不带字卡/聊天/设置。
     图片字节不在 JSON 里——与整份存档同口径，搬机器靠 XZ.io 那套媒体搬运。 */
  XZ.mailExportText = function () {
    return JSON.stringify({
      app: 'xuzika-mail', version: 1,
      exportedAt: Date.now(), count: XZ.letters().length,
      letters: XZ.letters()
    }, null, 2);
  };
  /* 导入＝合并：按 id 去重，旧信不覆盖；每封先过一遍形状。
     返回 {added, skipped}，页面拿去提示，不弹系统框。 */
  XZ.mailImportText = function (text) {
    var raw;
    try { raw = JSON.parse(text); } catch (e) { return { added: 0, skipped: 0, bad: true }; }
    var inc = raw && Array.isArray(raw.letters) ? raw.letters
      : (Array.isArray(raw) ? raw : null);
    if (!inc) return { added: 0, skipped: 0, bad: true };
    var have = {};
    XZ.letters().forEach(function (l) { if (l && l.id) have[l.id] = 1; });
    var added = 0, skipped = 0;
    inc.forEach(function (l) {
      /* 纯图信（只夹图没写字）也算有效——写信页本就允许「只有图也寄得出去」 */
      var hasBody = !!(l && typeof l === 'object' && (l.text || l.img || (l.imgs && l.imgs.length)));
      if (!hasBody || !l.id || have[l.id]) { skipped++; return; }
      have[l.id] = 1;
      XZ.letters().push(l);
      added++;
    });
    if (added) XZ.touch();
    return { added: added, skipped: skipped, bad: false };
  };

  /* 把一封信摊开（信箱列表、聊天里那行指针、TA 当面摊开三处共用）。
     opts.onReply   给了才画「回一封信」（自己寄出的信没有回的对象）
     opts.onDelete  给了才画「删除」（两段确认，不弹系统 confirm）
     opts.goMailbox 画「去信箱看」（聊天页那一层用）
     拆开即已读：未读只由真的摊开这一下清掉。
     2026-11-18 用户报「来信不在信纸里、还不是全屏」：这一层改成整页（opts.full），
     动作条放进常驻底栏（opts.foot）——信纸铺满一屏，按钮不跟着信滚走。 */
  XZ.openLetterSheet = function (m, opts) {
    if (!m || typeof XZ.sheet !== 'function') return;
    opts = opts || {};
    /* 信已经摊开在眼前＝信箱那几条横幅全收掉（言字卡进信箱/读信收横幅同口径） */
    if (XZ.notify && XZ.notify.dismissSrc) XZ.notify.dismissSrc('letter');
    var mine = m.from === 'me';
    var acts = '';
    if (opts.goMailbox) acts += '<button class="pbtn" id="lfGo" type="button">去信箱</button>';
    if (!mine && opts.onReply) acts += '<button class="pbtn" id="lfReply" type="button">回一封信</button>';
    /* 收藏（2026-11-18）：信箱页传 onFav 才画——聊天里那层只是顺手摊开，不摆动作。 */
    if (opts.onFav) acts += '<button class="pbtn ghost' + (m.fav ? ' on' : '') + '" id="lfFav" type="button">' +
      (m.fav ? '已收藏' : '收藏') + '</button>';
    if (opts.onDelete) acts += '<button class="pbtn ghost" id="lfDel" type="button">删除</button>';
    XZ.sheet(mine ? '寄出的信' : '来信',
      '<div class="lt-read-wrap">' + XZ.letterViewHTML(m) + '</div>',
      function (bd) {
        bd.classList.add('lt-read-bd');
        XZ.fillImgRefs(bd);
        /* 动作按钮住在常驻底栏 .sheet-ft 里（与 .sheet-bd 平级），不在 bd 内。
           老代码拿 bd.querySelector 找它们，四个按钮的事件其实一个都没绑上——
           收藏一并踩中这个坑，这里统一从父节点 .sheet 里取。 */
        var footEl = (bd.parentNode && bd.parentNode.querySelector) ? bd.parentNode.querySelector('.sheet-ft') : null;
        var inFoot = function (id) { return footEl ? footEl.querySelector(id) : bd.querySelector(id); };
        var j = bd.querySelector('[data-jump]');
        if (j) {
          j.addEventListener('click', function () {
            var t = XZ.letterById(j.getAttribute('data-jump'));
            if (t) XZ.openLetterSheet(t, opts);
            else XZ.toast('它可能已经被删掉了。');
          });
        }
        var go = inFoot('#lfGo');
        if (go) {
          go.addEventListener('click', function () {
            XZ.pendingLetter = '';
            XZ.closeSheet();
            if (XZ.go) XZ.go('letter');
          });
        }
        var rp = inFoot('#lfReply');
        if (rp) rp.addEventListener('click', function () { XZ.closeSheet(); if (opts.onReply) opts.onReply(m); });
        var fav = inFoot('#lfFav');
        if (fav) fav.addEventListener('click', function () {
          var on = XZ.letterFavToggle(m.id);
          fav.textContent = on ? '已收藏' : '收藏';
          fav.classList.toggle('on', on);
          if (opts.onFav) opts.onFav(m, on);
        });
        var del = inFoot('#lfDel');
        if (del) {
          var armed = null;
          del.addEventListener('click', function () {
            if (!armed) {
              del.textContent = '确认删除';
              armed = setTimeout(function () { armed = null; del.textContent = '删除'; }, 2500);
              return;
            }
            clearTimeout(armed);
            armed = null;
            var arr = XZ.letters();
            var at = arr.indexOf(m);
            if (at >= 0) arr.splice(at, 1);
            XZ.closeSheet();
            XZ.touch();
            XZ.toast('这封信不在信箱里了。');
            if (opts.onDelete) opts.onDelete(m);
          });
        }
      },
      { full: true, foot: acts ? '<div class="lf-acts">' + acts + '</div>' : '' });
    if (!mine && !m.read) {
      m.read = true;
      XZ.touch();
      if (opts.onRead) opts.onRead(m);
    }
  };

  /* TA 当面把信摊开（言字卡 mbMaybePushOpen）：两处掷——
     ①落到这一位的聊天页时；②信正好在开着这一面时到手。
     掷中＝把这一位最新那封未读信当场摊开（走同一条 openLetterSheet，顺手记已读）。
     掷完再判一次（延迟期间切走了／正在读别的信／已经自己拆开＝都不硬闯）。 */
  XZ.maybePushLetter = function (cid, delay) {
    var c = XZ.mailCfg();
    if (!c.pushOn || c.pushPct <= 0) return false;
    var who = cid || XZ.contactId();
    var un = XZ.letters().filter(function (l) {
      return l && l.from === 'ta' && !l.read && XZ.letterCid(l) === who;
    });
    if (!un.length) return false;
    if (Math.random() * 100 >= c.pushPct) return false;
    var m = un[un.length - 1];
    var wait = typeof delay === 'number' ? delay : 700;
    setTimeout(function () {
      if (m.read) return;
      if (!document.body) return;
      /* 本仓聊天页在 body[data-view] 上叫 chuanxun（app.js 那处统一命名），不是 chat */
      if (document.body.dataset.view !== 'chuanxun' && document.body.dataset.view !== 'chat') return;
      if (XZ.contactId() !== who) return;
      if (document.querySelector('.ov')) return;   // 已经有一层弹着（读信页/设置）
      /* 摊开当刻先补一句（言字卡 _mbPushAnnounce）：到站那行多半已被后来消息顶走，
         此刻屏上没有任何与「现在」同帧的线索会觉得突兀。同一封不重复写。 */
      var msgs = (XZ.chat(who).msgs || []);
      var tail = msgs.length ? msgs[msgs.length - 1] : null;
      if (!(tail && tail.from === 'system' && tail.mbPush && tail.letter === m.id)) {
        XZ.push('system', XZ.contactName(who) + ' 把一封信摊开给你看', { letter: m.id, mbPush: 1 }, who);
        XZ.touch();
      }
      XZ.openLetterSheet(m, {
        goMailbox: true,
        /* 当面摊开也能直接回：把稿纸指给写信那位，跳到写信页落笔。
           不给这一枚＝聊天里摊开只能「去信箱」，多一步。 */
        onReply: function (mm) {
          XZ.pendingCompose = XZ.letterCid(mm);
          if (XZ.go) XZ.go('letter');
        }
      });
    }, wait);
    return true;
  };

  /* 今天已经收了几封「TA 主动写来的」。
     口径照言字卡 todayCountLetters：只数 kind==='proactive'——
     回信是对我寄出那封的应答，不受上限管、也不占额度（同一件事别两套账）。
     `test` 那批（面板上「试一封」落的样子）同样不算：它是给人看机制用的，
     算进去的话点两下就把今天的额度吃完了。更早的旧信没有 kind，一律不算。
     2026-11-18 起按人各计各的（言字卡同款）：一位「每天 1 封」不该被别人的信占额度。 */
  XZ.mailTodayCount = function (cid) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    var t0 = d.getTime();
    var who = cid || XZ.contactId();
    return XZ.letters().filter(function (l) {
      return l && l.kind === 'proactive' && !l.test && (l.t || 0) >= t0 &&
        XZ.letterCid(l) === who;
    }).length;
  };

  function mailGap() {
    var c = XZ.mailCfg();
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }

  /* 明天早上（8~12 点之间随机）——今日额度用完之后，钟就拨到那儿。
     不这么做的话，钟会一直在「今天已满」上空转，每 30 秒白掷一次。 */
  function mailTomorrow() {
    var d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(8 + Math.floor(Math.random() * 4), Math.floor(Math.random() * 60), 0, 0);
    return d.getTime();
  }

  /* 一封 TA 写来的信到手：落库 → 聊天里留一行指针 → 提醒。
     正文**不进聊天**（照言字卡 #165）：那一行只说「有一封信」，点开去信箱看。
     opts: { cid 收信那一位, test 试一封, imgs 夹的图, replyTo 回的是哪封（寄出那封的 id）}
     四件事挂在**同一个时点**（信落地这一刻），照言字卡 _mbLand 那一组：
     未读态、聊天指针、前台提醒、系统通知——少哪一件，屏上就少一条线索。 */
  XZ.mailDeliver = function (text, kind, opts) {
    text = String(text || '').trim();
    if (!text) return null;
    opts = opts || {};
    var isReply = kind === 'reply';
    var who = opts.cid || XZ.contactId();
    var l = {
      id: XZ.uid('l'),
      from: 'ta',
      /* 'proactive'＝TA 自己写的，'reply'＝回我那封。
         每日上限只认前者；列表与统计按这一枚分册。 */
      kind: isReply ? 'reply' : 'proactive',
      /* 收信人：信箱按联系人分册，缺这一枚信就落到「此刻开着的那位」头上（分册前的旧写法）。
         老信没有 cid → XZ.letterCid 一律读到主联系人，旧档零迁移。 */
      cid: who,
      text: text,
      t: Date.now(),
      read: false
    };
    var imgs = Array.isArray(opts.imgs) ? opts.imgs.filter(Boolean) : [];
    if (imgs.length) l.img = imgs[0];
    if (imgs.length > 1) l.imgs = imgs;
    if (opts.replyTo) l.replyTo = opts.replyTo;
    /* 「试一封」落的那些盖一枚 test：它们照样进信箱给人看，
       但不吃今天的额度（XZ.mailTodayCount 把这一批排在外）。 */
    if (opts.test) l.test = true;
    XZ.letters().push(l);
    /* 信也封顶（2026-11-18）：消息 600、状态史 400 都有顶，信以前没有——
       一天几封地攒，档只会越用越沉。超 800 删最旧 200（与 msgs 同款「删一批」的口径）。 */
    if (XZ.letters().length > 800) XZ.letters().splice(0, 200);
    /* 聊天里那一行：带 letter 键，聊天页据此把它做成可点的指针（点了直达这一封）。
       from:'system' → 不走气泡那套，也不响消息音。落回**收信那一位**的会话，不落此刻开着的。
       提醒形式（2026-11-19）：settings.letterMode 四档，默认 page——来信不再往聊天里落行，
       只在信箱页顶部亮一条；chat/both 才保留这一行。回信与主动来信同一档。 */
    var lmode = (XZ.data.settings && XZ.data.settings.letterMode) || 'page';
    var hasLine = lmode === 'chat' || lmode === 'both';
    if (hasLine) {
      XZ.push('system',
        XZ.contactName(who) + (isReply ? ' 回了你一封信 · 点开看' : ' 给你寄来一封信 · 点开看'),
        { letter: l.id }, who);
    }
    XZ.touch();
    /* 人在这一位的聊天页：信到手这一拍照概率当场摊开（言字卡 _mbLand 尾部那一掷）。
       别处不掷——那时人不在会话里，硬开一层信纸是打断。 */
    if (XZ.maybePushLetter && typeof document !== 'undefined' && document.body &&
        (document.body.dataset.view === 'chuanxun' || document.body.dataset.view === 'chat') &&
        XZ.contactId() === who) {
      XZ.maybePushLetter(who, 900);
    }
    var head = text.split('\n').filter(function (x) { return x && x.indexOf('> ') !== 0; })[0] || text.split('\n')[0];
    if (XZ.notifyFor) {
      XZ.notifyFor('letter', {
        /* 标题只写**寄信的那一位**，出处交给来源小签（srcTag 已挂「信箱」）。
           旧写法 `信箱 · 来信` 跟小签并排就是「信箱 信箱 · 来信」（2026-11-21 用户报），
           也跟横幅形制「头像＋名字＋来源小签」对不上（AGENTS.md §5b）。 */
        title: XZ.contactName(who),
        avatarHTML: XZ.faceHTML ? XZ.faceHTML(who) : '',
        body: head,
        src: 'letter',
        uid: 'letter',
        /* 会话级判据：信落在**当前正看着的会话**里时，聊天里已经有一行
           「TA 给你寄来一封信 · 点开看」，横幅不再压一条一模一样的；
           信落在别的会话 → 照弹，点一下直达这一封。
           页内提示那一档聊天里没有这行，就别把人判成「已经看见了」——
           不带 cid，横幅照弹。 */
        cid: hasLine ? who : '',
        action: function () {
          /* 点横幅直达**这一封**（不是只把人扔到信箱列表） */
          XZ.pendingLetter = l.id;
          if (XZ.go) XZ.go('letter');
        }
      });
    }
    return l;
  };

  /* 那口钟。页面每 30 秒叫一次（app.js 的 boot 里起），刷新后第一次叫也走这里：
       ① 每一位各一条钟，没有排期 → 只排一个未来时刻，当场不投（不然一进站先来一封信，像 bug）；
       ② 到点 → 过四道闸（开关 / 每日额度 / 掷概率 / 库里有卡）→ 写一封；
          过点太久（后台冻结、关页面）＝过期，只重排不补发（言字卡 _SCHED_GRACE_MS 同口径）；
       ③ 回信那只钟到点 → 组装一封回信（planLetter 里已含引用与提及），
          **不等宽限**：那是「你寄出那封的答复」，离开期间到点也照递（言字卡 #1083）。
     返回这一拍做了什么，量具与面板都用得上：
       { wrote:'proactive'|'reply'|'', reason:'scheduled'|'off'|'night'|'daily'|'miss'|'empty'|'stale'|'' } */
  var MAIL_GRACE = 3 * 60000;   // 主动信过期宽限：过点超过 3 分钟就不补发

  XZ.mailTick = function (opts) {
    if (!XZ.data || !XZ.data.settings) return { wrote: '', reason: '' };
    var replyOnly = !!(opts && opts.replyOnly);   // 后台那一拍：只兑现回信，不排主动信
    var c = XZ.mailCfg();
    var now = Date.now();
    var res = { wrote: '', reason: '' };
    /* 只在真改了账（排钟/拨钟/投了信）才落盘（2026-11-18）：
       这口钟 30 秒一拍，绝大多数拍什么都没动，以前每拍都把整份档全量写一遍，
       几 MB 的档前台就是每 30 秒一次主线程 stringify。改没改只有这里知道。 */
    var dirty = false;
    XZ.data.mailAt = (XZ.data.mailAt && typeof XZ.data.mailAt === 'object') ? XZ.data.mailAt : {};

    /* ---- ① TA 主动写信（按人各一条钟） ---- */
    var list = replyOnly ? [] : XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不写信（2026-11-21）：来信按人各一本，群里没有「他」给谁落笔。 */
      if (list[i].kind === 'group') continue;
      var at = XZ.data.mailAt[who];
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        /* 升级迁移：旧全局那枚槽摊给每一位当起点（不摊＝升级那一刻全体同时到点，涌出一批信） */
        var seed = (typeof XZ.data.mailNextAt === 'number' && XZ.data.mailNextAt > now) ? XZ.data.mailNextAt : now + mailGap();
        XZ.data.mailAt[who] = seed;
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 过期不补发：重新排期（后台冻结回来一口气收到三封才像 bug） */
        XZ.data.mailAt[who] = now + mailGap();
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜间免打扰（2026-11-20）：只拦【TA 主动】这一支——夜里到点的信让过去，
         钟往后排不补发；下面 ② 的回信不归它管（你寄出的信照常到）。 */
      if (XZ.nightOn && XZ.nightOn()) {
        res.reason = res.reason || 'night';
        XZ.data.mailAt[who] = now + mailGap();
        dirty = true;
        continue;
      }
      if (!c.on) {
        res.reason = res.reason || 'off';
        XZ.data.mailAt[who] = now + mailGap();
        dirty = true;
      } else if (c.daily <= 0 || XZ.mailTodayCount(who) >= c.daily) {
        res.reason = res.reason || 'daily';
        XZ.data.mailAt[who] = mailTomorrow();
        dirty = true;
      } else if (Math.random() * 100 >= c.pct) {
        /* 到点没掷中＝这一轮不写，钟照常走向下一次（不攒着、不补发） */
        res.reason = res.reason || 'miss';
        XZ.data.mailAt[who] = now + mailGap();
        dirty = true;
      } else {
        var body = XZ.letterBody(who);
        if (!body) {
          res.reason = res.reason || 'empty';
          XZ.data.mailAt[who] = now + mailGap();
          dirty = true;
        } else {
          XZ.mailDeliver(body, 'proactive', { cid: who, imgs: XZ.mailImgs(who) });
          res.wrote = 'proactive';
          res.reason = '';
          XZ.data.mailAt[who] = now + mailGap();
          dirty = true;
        }
      }
    }
    /* 旧槽用完了就清掉，别让它一直当种子（否则新加的联系人也会继承一个陈年时刻） */
    if (XZ.data.mailNextAt && now > XZ.data.mailNextAt) { XZ.data.mailNextAt = 0; dirty = true; }
    if (dirty) XZ.save();

    /* ---- ② 回信（我寄出那封的应答；不受每日上限管） ---- */
    if (XZ.data.mailReplyAt && now >= XZ.data.mailReplyAt) {
      var target = XZ.data.mailReplyCid || XZ.contactId();
      XZ.data.mailReplyAt = 0;
      XZ.data.mailReplyCid = '';
      dirty = true;
      var rb = XZ.planLetter(target);
      if (rb) {
        /* 回的是这一位最近寄出的那封：读信页凭 replyTo 说一句「回你 X 的那封信」 */
        var mine = XZ.letterBook(target).filter(function (x) { return x.from === 'me'; });
        XZ.mailDeliver(rb, 'reply', {
          cid: target,
          imgs: XZ.mailImgs(target),
          replyTo: mine.length ? mine[0].id : ''
        });
        res.wrote = res.wrote || 'reply';
      }
      XZ.save();
    }

    return res;
  };

  /* 「试一封」：面板上那枚按钮用。跳过每日额度与概率，直接落一封——
     它是给人看样子的（机制本身没变），所以盖 test、不进今日计数。 */
  XZ.mailTest = function (kind, cid) {
    var who = cid || XZ.contactId();
    var text = kind === 'reply' ? XZ.planLetter(who) : XZ.letterBody(who);
    if (!text) return null;
    return XZ.mailDeliver(text, kind === 'reply' ? 'reply' : 'proactive',
      { test: true, cid: who, imgs: XZ.mailImgs(who) });
  };

  /* ---------- 夜间免打扰（2026-11-20，言字卡 night 同口径） ----------
     夜里 23:00–07:00（固定窗，不可调）：只拦【TA 主动】的事——
     主动开口（asTick）、主动来信（mailTick 的 proactive 支）、日程往聊天里推的那句
     （dlTick 只摘推送，日常账照更新）、抽字符（glyphTick）、拆盲盒（boxTick）、
     催上架（boxUrgeTick）。不拦的：你发一句话后的回话、你寄出去的信的回信、
     今日留言的回复、红包礼物回应——「回你的话」不算打扰。到点被让过去的那几句
     也不在早上补回来（各钟只往后排，不攒账）。
     与静音模式不是一件事：静音管「响不响」（声音全收），这一档管「来不来扰」；
     两道同时在场各拦各的。
     状态在 data.night（load 白名单）；读写只走下面这几枚，页面别直接翻桶：
       nightCfg（懒清洗） / nightSetMode（三档） / nightSetNow（「现在开启」）
       nightWindow / nightOn（判据，各闸只认这一枚） / nightNightKey（夜键）
       nightAskWindow（问到凌晨 1 点） / nightTurnOn（夜问到点开） / nightStatusText（状态句）。
     到点的自动开／自动解／弹问在 app.js 的 XZ.nightTick（30 秒一拍）——UI 归那边。 */
  var NIGHT_FROM_HOUR = 23, NIGHT_TO_HOUR = 7;
  var NIGHT_ASK_GRACE_HOUR = 2;
  var NIGHT_MODES = ['ask', 'auto', 'off'];
  XZ.NIGHT_MODES = NIGHT_MODES;
  XZ.NIGHT_WINDOW_TEXT = '23:00–07:00';
  XZ.nightCfg = function () {
    var d = XZ.data;
    if (!d.night || typeof d.night !== 'object' || Array.isArray(d.night)) {
      d.night = { mode: 'ask', on: false, by: '', askedDay: '' };
    }
    if (NIGHT_MODES.indexOf(d.night.mode) < 0) d.night.mode = 'ask';
    if (typeof d.night.on !== 'boolean') d.night.on = false;
    if (d.night.by !== 'auto' && d.night.by !== 'manual') d.night.by = d.night.on ? 'auto' : '';
    if (typeof d.night.askedDay !== 'string') d.night.askedDay = '';
    if (d.night.mode === 'off' && d.night.on) d.night.on = false;
    return d.night;
  };
  XZ.nightSetMode = function (mode) {
    var s = XZ.nightCfg();
    if (NIGHT_MODES.indexOf(mode) < 0) return null;
    s.mode = mode;
    if (mode === 'off') { s.on = false; s.by = ''; }
    XZ.save();
    return s;
  };
  /* 「现在开启」：白天打开也保持（on 存住），但只在窗口内生效——今晚 23:00 起才算数。
     夜里手动关掉＝今晚不再弹问（夜键记成这一晚）；mode 在「不用了」时开它＝回到「每晚问我」。 */
  XZ.nightSetNow = function (on) {
    var s = XZ.nightCfg();
    s.on = !!on;
    s.by = on ? 'manual' : '';
    if (!on) s.askedDay = XZ.nightNightKey();
    if (on && s.mode === 'off') s.mode = 'ask';
    XZ.save();
    return s;
  };
  XZ.nightWindow = function (d) {
    var h = (d ? new Date(d) : new Date()).getHours();
    return h >= NIGHT_FROM_HOUR || h < NIGHT_TO_HOUR;
  };
  /* 拦不拦只认这一枚：开着**且**在窗口里才算数（白天手动开着＝压着不生效）。 */
  XZ.nightOn = function (d) {
    var s = XZ.nightCfg();
    return !!(s && s.on === true && XZ.nightWindow(d));
  };
  /* 夜键：凌晨 0~6 点算「前一晚」（00:30 的问过标记挡的是昨晚那一问）。 */
  XZ.nightNightKey = function (d) {
    var t = d ? new Date(d) : new Date();
    if (t.getHours() < NIGHT_TO_HOUR) t = new Date(t.getTime() - 86400000);
    return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
  };
  XZ.nightAskWindow = function (d) {
    var h = (d ? new Date(d) : new Date()).getHours();
    return h >= NIGHT_FROM_HOUR || h < (NIGHT_FROM_HOUR + NIGHT_ASK_GRACE_HOUR) % 24;
  };
  /* 夜问「开启」那一下／到点自动开走这里：by 只认 auto｜manual。 */
  XZ.nightTurnOn = function (by) {
    var s = XZ.nightCfg();
    if (s.on) return s;
    s.on = true;
    s.by = by === 'manual' ? 'manual' : 'auto';
    XZ.save();
    return s;
  };
  XZ.nightStatusText = function (d) {
    var s = XZ.nightCfg();
    if (s.on) {
      if (s.by === 'manual') return '开着 · 夜里 ' + XZ.NIGHT_WINDOW_TEXT + ' 生效';
      return '开着 · 早上 ' + NIGHT_TO_HOUR + ' 点自动解除';
    }
    if (s.mode === 'off') return '不用了';
    return '没开 · 夜里 ' + XZ.NIGHT_WINDOW_TEXT + (s.mode === 'auto' ? ' 自动开启' : ' 问一次');
  };

  /* ---------- TA 主动开口（2026-11-19，照言字卡「主动发送」as-* 同口径） ----------
     TA 不再只在「你说话之后」才回话——没人理他，他也会按自己的节奏开口：
       ① 什么时候：minMin~maxMin 分钟排一次钟（按人各一条，data.asAt[cid] 存绝对时刻，
          与 mailAt 同一口径——存时刻不存 setTimeout，刷新回来接着算）；
       ② 到点掷 pct（出厂 30%）：没掷中就重排下一次，不攒着不补发；
       ③ 说几条：minN~maxN 条（出厂 1~2），取词走 XZ.planReply、媒体掷签走 XZ.bubbleMedia，
          与回话链同一套花样（表情包/图片/语音/emoji/颜文字照常各掷各的）。
     主动开口**不掷**拍一拍/引用/撤回/已读不回——那些是「你说话之后的回应」的形态；
     也不画「正在输入」：它是 core 直接落账（与信箱往聊天里落一行同性质），
     页面收到 xz:data 自己增量接上。
     过点超过 3 分钟（后台冻结/关页面回来）＝只重排不补发（mailTick MAIL_GRACE 同口径）。
     首次点检只排期不投（mailTick 同口径，不然一进站先来一句）。 */
  XZ.asCfg = function () {
    var s = (XZ.data && XZ.data.settings) || {};
    var m = (s.asChat && typeof s.asChat === 'object') ? s.asChat : {};
    var minMin = mailNum(m.minMin, 1, 1440, 1);
    var minN = mailNum(m.minN, 1, 5, 1);
    var c = {
      on: m.on !== false,
      pct: mailNum(m.pct, 0, 100, 30),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 10)),
      minN: minN,
      maxN: Math.max(minN, mailNum(m.maxN, 1, 5, 2))
    };
    XZ.data.settings.asChat = c;
    return c;
  };
  function asGap() {
    var c = XZ.asCfg();
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 返回这一拍做了什么（量具与面板用得上）：
     { spoke:cid|'', reason:'scheduled'|'off'|'night'|'miss'|'empty'|'stale'|'' } */
  XZ.asTick = function () {
    if (!XZ.data || !XZ.data.settings) return { spoke: '', reason: '' };
    var c = XZ.asCfg();
    var now = Date.now();
    var res = { spoke: '', reason: '' };
    var dirty = false;
    XZ.data.asAt = (XZ.data.asAt && typeof XZ.data.asAt === 'object') ? XZ.data.asAt : {};

    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不占主动开口的钟（2026-11-21）：成员的主动消息仍只落各自单聊；
         言字卡 #216 那条「成员到点落进共同的群」的路由是后续活，先不搬。 */
      if (list[i].kind === 'group') continue;
      var at = XZ.data.asAt[who];
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        /* 首次点检只排期不投（一进站先来一句 ＝ 那不是他找你，是钟到了） */
        XZ.data.asAt[who] = now + asGap();
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 过期不补发：重排（回来一口气三句才像 bug） */
        XZ.data.asAt[who] = now + asGap();
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜间免打扰（2026-11-20，言字卡 _activeSendTick 的 muted 同口径）：
         夜里这一轮让过去，钟往后排——不攒账，早上不补发。 */
      if (XZ.nightOn && XZ.nightOn()) {
        res.reason = res.reason || 'night';
        XZ.data.asAt[who] = now + asGap();
        dirty = true;
        continue;
      }
      if (!c.on) {
        res.reason = res.reason || 'off';
        XZ.data.asAt[who] = now + asGap();
        dirty = true;
      } else if (Math.random() * 100 >= c.pct) {
        res.reason = res.reason || 'miss';
        XZ.data.asAt[who] = now + asGap();
        dirty = true;
      } else {
        /* 「一次说几条」是**定值区间**（言字卡 asCountMin~Max），不是封顶——
           planReply 的 cap 是上限（bubbles 掷几条它最多几条），逐条取才能说到点上。 */
        var n = c.minN + Math.floor(Math.random() * (c.maxN - c.minN + 1));
        var plan = [];
        for (var j = 0; j < n; j++) {
          var one = XZ.planReply(1);
          if (one.length) plan.push(one[0]);
        }
        if (!plan.length) {
          /* 空字池的兜底（2026-11-20 出厂即空库配套）：正文没货不等于这一轮哑掉，
             媒体类（表情包/图片/语音/emoji）有货就单发一张（XZ.mediaReply）；
             全空才真的 empty——照旧只重排不投。 */
          var medOnly = (XZ.mediaReply && XZ.mediaReply(who)) || null;
          if (medOnly) {
            XZ.asSpeakMedia(who, medOnly);
            res.spoke = who;
            res.reason = '';
          } else {
            res.reason = res.reason || 'empty';
          }
          XZ.data.asAt[who] = now + asGap();
          dirty = true;
        } else {
          XZ.asSpeak(who, plan);
          res.spoke = who;
          res.reason = '';
          XZ.data.asAt[who] = now + asGap();
          dirty = true;
        }
      }
    }
    if (dirty) XZ.save();
    return res;
  };
  /* 主动开口的落账口（asTick 用；量具也直调它单测「落几条」）：
     plan 是 XZ.planReply 取好的一串正文，媒体掷签照常走 bubbleMedia，
     通知与回话链同一套（正看着这一位不弹、看着别人弹了点一下切过来）。 */
  XZ.asSpeak = function (cid, plan) {
    if (!plan || !plan.length) return 0;
    var out = [];
    for (var i = 0; i < plan.length; i++) {
      var med = (XZ.bubbleMedia && XZ.bubbleMedia(cid, plan[i])) || null;
      var text = med ? med.text : plan[i];
      var m = XZ.push('ta', text, med ? med.extra : null, cid);
      if (med && XZ.stkFavCollect) XZ.stkFavCollect(cid, med);
      out.push(m);
      var o = {
        title: XZ.contactName(cid),
        body: med ? (med.label || text) : text,
        src: 'chat',
        uid: 'chat:' + cid,
        cid: cid,
        med: med,
        action: function () { XZ.notify.openChat(cid); }
      };
      if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
      else XZ.notify.send(o);
    }
    XZ.touch();
    return out.length;
  };

  /* 从联系人页发一张字卡后，TA 照聊天那条节奏回一句（2026-11-19 字卡抽屉搬进联系人页）：
     聊天页的 reply() 是页面代码，联系人页不许调它（三页红线）——
     延迟照 settings.replyMin~replyMax（跟聊天那条同一个节奏），条数封顶 1（planReply(1)），
     落账走 asSpeak（bubbleMedia／通知同一套）。
     ⚠ 不掷聊天页那组「回不回」的形态（已读不回／话没说出口／拍一拍／引用）——
     那是「你说话之后 TA 怎么回」的页面机制；从联系人页发出去的卡保底必回一句。 */
  XZ.cardReplyLater = function (cid) {
    var s = XZ.data.settings;
    var lo = Math.max(1, Math.round(+s.replyMin || 1));
    var hi = Math.max(lo, Math.round(+s.replyMax || 40));
    setTimeout(function () {
      if (!XZ.contact(cid)) return;
      XZ.asSpeak(cid, XZ.planReply(1));
    }, (lo + Math.random() * Math.max(1, hi - lo)) * 1000);
  };

  /* ---------- 装扮权限（2026-11-19，抽屉「这一位」组的整页面板） ----------
     先做成联系人页第七枚快捷入口，当天按用户口径搬进抽屉（app.js 的 XZ.openDecoPanel）。
     TA 的装饰档：头像／昵称／气泡／背景，每项一只池子＋一枚「允许 TA 自己换」。
     签名池 2026-11-20 按用户口径删除（「我没叫设计这个功能」），别再往 DECO_ITEMS 加回 sign。
     「当前用的」永远镜像在联系人本体上（contacts[i].avatar/name）——
     老渲染零迁移；池子里的真图只存本机（idb: 钥匙），data 里不放 base64。
     钟走 asTick 同骨架：data.deco[cid].nextAt 存绝对时刻，首拍只排期、
     过点超 3 分钟（MAIL_GRACE）只重排不补发；到点掷 settings.deco.pct，
     中了从「开了权限、且至少有两个选择」的项里挑一样换，聊天里落一行 system。
     气泡只挑 LOOK 色板（聊天美化那份，索引顺序锁死）——别引入新色相（红线 #5）。 */
  XZ.DECO_MAX = 12;
  /* meAva/meNick（2026-11-19）：TA 给「我」换头像昵称——mochi 同款互动，
     池子与授权开关跟 TA 那半完全对称，只是镜像落在 contacts[i].me 上。 */
  XZ.DECO_ITEMS = ['ava', 'nick', 'bub', 'bg', 'meAva', 'meNick'];
  /* 「我」那半的镜像落笔：patch 只带一个字段时另一格别抹掉（setContact patch.me 同口径）。 */
  function meSet(cid, patch) {
    var c = XZ.contact(cid);
    var m = (c.me && typeof c.me === 'object') ? c.me : {};
    c.me = {
      name: patch.name !== undefined ? patch.name : (m.name || ''),
      avatar: patch.avatar !== undefined ? patch.avatar : (m.avatar || '')
    };
  }

  XZ.decoCfg = function () {
    var s = XZ.data.settings;
    var m = (s.deco && typeof s.deco === 'object') ? s.deco : {};
    var minMin = mailNum(m.minMin, 1, 1440, 120);
    var c = {
      /* 默认关：这是「授权」，得用户亲手开——跟 asChat（默认开）不是一个语义。 */
      on: m.on === true,
      pct: mailNum(m.pct, 0, 100, 40),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 360))
    };
    XZ.data.settings.deco = c;
    return c;
  };
  /* 每位一本（懒补厂，rpWallet 同手法）：形状在这里现场清洗，老档缺格补空。 */
  XZ.decoOf = function (cid) {
    var all = (XZ.data.deco && typeof XZ.data.deco === 'object') ? XZ.data.deco : (XZ.data.deco = {});
    var d = (all[cid] && typeof all[cid] === 'object') ? all[cid] : (all[cid] = {});
    ['ava', 'nick', 'bg', 'meAva', 'meNick'].forEach(function (k) {
      var b = (d[k] && typeof d[k] === 'object') ? d[k] : (d[k] = {});
      if (!Array.isArray(b.pool)) b.pool = [];
      if (typeof b.at !== 'string') b.at = '';
      b.on = b.on === true;
    });
    var b = (d.bub && typeof d.bub === 'object') ? d.bub : (d.bub = {});
    b.ta = (typeof b.ta === 'number' && isFinite(b.ta) && b.ta >= 0) ? b.ta : 0;
    b.radius = (typeof b.radius === 'number' && isFinite(b.radius) && b.radius >= 0) ? b.radius : 0;
    b.on = b.on === true;
    /* 自定义 CSS 方案池：{n, css}，at 存下标（-1＝用色板那套）。 */
    if (!Array.isArray(b.pool)) b.pool = [];
    b.pool = b.pool.filter(function (s) { return s && typeof s === 'object' && typeof s.css === 'string' && s.css.trim(); });
    b.at = (typeof b.at === 'number' && isFinite(b.at) && b.at >= -1 && b.at < b.pool.length) ? b.at : -1;
    if (typeof d.nextAt !== 'number' || !isFinite(d.nextAt)) d.nextAt = 0;
    return d;
  };
  /* 池子里的真图存本机；idb 打不开时原串直接留在池里（读侧两种都认，
     cardIo「失败不丢卡」同口径）。文本项（昵称）不落本机，原串就是条目。 */
  function decoStore(dataUrl, tag) {
    var k = tag + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return XZ.idbSet(k, dataUrl).then(function () { return XZ.IDB_PREFIX + k; }, function () { return ''; });
  }
  /* 池条目 → 真图：idb: 钥匙取回来；内联 dataURL 原样；别的（脏值）当没有。 */
  function decoRefData(v) {
    if (XZ.isIdbKey(v)) {
      return XZ.idbGet(v.slice(XZ.IDB_PREFIX.length)).then(function (x) {
        return (typeof x === 'string' && x) ? x : null;
      }, function () { return null; });
    }
    return Promise.resolve((v && v.indexOf('data:') === 0) ? v : null);
  }
  XZ.decoPoolAdd = function (cid, item, val) {
    var b = XZ.decoOf(cid)[item];
    if (!b || typeof val !== 'string' || !val) return Promise.resolve('');
    var add = (item === 'ava' || item === 'bg' || item === 'meAva') ? decoStore(val, 'deco' + item) : Promise.resolve(val);
    return add.then(function (entry) {
      if (!entry) return '';
      /* 文本按原文去重：同一个名字不进两遍。真图各存各的钥匙，重复图两把钥匙并存
         （picGal 同口径），「当前用的」与「上一张」能区分开。 */
      if (b.pool.indexOf(entry) >= 0) return entry;
      var cut = b.pool.length >= XZ.DECO_MAX ? b.pool.splice(XZ.DECO_MAX - 1) : [];
      cut.forEach(function (old) {
        /* 正在用的那张先别删字节：画面上还挂着（picGalAdd 同口径）。 */
        if (old === b.at) return;
        if (XZ.isIdbKey(old)) { try { XZ.idbDel(old.slice(XZ.IDB_PREFIX.length)); } catch (e) {} }
      });
      b.pool.unshift(entry);
      XZ.save();
      return entry;
    });
  };
  XZ.decoPoolDel = function (cid, item, i) {
    var b = XZ.decoOf(cid)[item];
    if (!b || i < 0 || i >= b.pool.length) return false;
    var v = b.pool.splice(i, 1)[0];
    /* 删的是正在用的那张：清掉 at，聊天页跟着退回上一套（得 touch 不是 save——
       光存不通知，.cx 上那张背景会一直挂到下一次碰巧重画）。 */
    var wasAt = v === b.at;
    if (item === 'bub') {
      /* 方案池 at 存下标：删中选中的退回色板那套，删前面的把下标往回挪一格。 */
      wasAt = b.at === i;
      if (b.at === i) b.at = -1;
      else if (b.at > i) b.at -= 1;
    }
    if (wasAt) b.at = (item === 'bub') ? b.at : '';
    if (XZ.isIdbKey(v)) { try { XZ.idbDel(v.slice(XZ.IDB_PREFIX.length)); } catch (e) {} }
    if (wasAt) XZ.touch();
    else XZ.save();
    return true;
  };
  /* 气泡 CSS 方案入池：bub.pool 里是 {n, css}，不走 decoPoolAdd 的字符串去重。
     名字留空自动编号；css 是原文，上墙时才做作用域包裹。 */
  XZ.decoBubAdd = function (cid, n, css) {
    var b = XZ.decoOf(cid).bub;
    css = String(css == null ? '' : css).trim();
    if (!css) return Promise.resolve(null);
    var entry = { n: String(n == null ? '' : n).trim() || ('方案 ' + (b.pool.length + 1)), css: css };
    if (b.pool.length >= XZ.DECO_MAX) b.pool.splice(XZ.DECO_MAX - 1);
    b.pool.unshift(entry);
    XZ.save();
    return Promise.resolve(entry);
  };
  /* CSS 作用域包裹：每条顶层规则的选择器都包上 scope；@media/@supports 递归进去，
     @keyframes 只透传（里面的百分比不是选择器）。解析不了的地方原样透传，顶多没效果。 */
  function scopeRules(css, scope) {
    var out = '', i = 0;
    function closeOf(start) {
      var depth = 0;
      for (var j = start; j < css.length; j++) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}') { depth--; if (depth <= 0) return j; }
      }
      return css.length;
    }
    while (i < css.length) {
      var b = css.indexOf('{', i);
      if (b < 0) { out += css.slice(i); break; }
      var sel = css.slice(i, b).trim();
      var e = closeOf(b + 1);
      var body = css.slice(b + 1, e);
      if (sel.charAt(0) === '@') {
        out += sel + '{' + (/keyframes/i.test(sel) ? body : scopeRules(body, scope)) + '}';
      } else {
        out += sel.split(',').map(function (s) { return scope + ' ' + s.trim(); }).join(',') + '{' + body + '}';
      }
      i = e + 1;
    }
    return out;
  }
  /* 挂出去给「自己调」页用（2026-11-20）：用户 CSS 同样要包进作用域。
     scope 支持复合选择器（html.xz-uc .cx / html.xz-uc .lk-pv），包法与气泡方案一致。 */
  XZ.scopeRules = scopeRules;
  /* 当前那套气泡方案上墙：一条 <style> 只装在用的一份，只染 .cx（聊天页）。
     applyDeco（聊天页挂载/xz:data）调它；没开方案＝清空。 */
  XZ.bubCssApply = function (cid) {
    var tag = document.getElementById('xzBubCss');
    if (!tag) {
      tag = document.createElement('style');
      tag.id = 'xzBubCss';
      document.head.appendChild(tag);
    }
    var d = XZ.decoOf(cid);
    var s = (d.bub.at >= 0 && d.bub.pool[d.bub.at]) ? d.bub.pool[d.bub.at].css : '';
    var css = s ? scopeRules(s, '.cx') : '';
    if (tag.__css === css) return;
    tag.__css = css;
    tag.textContent = css;
  };
  /* 我自己点一张＝现在就用这张（i<0＝清掉：头像/背景退回联系人本体/全局那套）。 */
  XZ.decoUse = function (cid, item, i) {
    var d = XZ.decoOf(cid);
    /* 气泡 CSS 方案：at 存下标；i<0＝退回色板那套（「不再用这一张」同口径）。 */
    if (item === 'bub') {
      if (i < 0) { d.bub.at = -1; XZ.touch(); return Promise.resolve(true); }
      if (!d.bub.pool[i]) return Promise.resolve(false);
      d.bub.at = i;
      XZ.touch();
      return Promise.resolve(true);
    }
    var b = d[item];
    if (!b) return Promise.resolve(false);
    if (i < 0) {
      b.at = '';
      /* 清掉也得通知：聊天页那层背景不会自己退回（save 不派 xz:data）。 */
      XZ.touch();
      return Promise.resolve(true);
    }
    var v = b.pool[i];
    if (v == null) return Promise.resolve(false);
    if (item === 'nick' || item === 'meNick') {
      b.at = v;
      if (item === 'nick') XZ.contact(cid).name = v;
      else meSet(cid, { name: v });
      XZ.touch();
      return Promise.resolve(true);
    }
    return decoRefData(v).then(function (data) {
      if (!data) return false;
      b.at = v;
      if (item === 'ava') XZ.contact(cid).avatar = data;
      else if (item === 'meAva') meSet(cid, { avatar: data });
      /* bg 不镜像进联系人：聊天页自己从本机取（applyDeco 挂在 .cx 上）。 */
      XZ.touch();
      return true;
    });
  };
  /* TA 换一样（decoTick 到点掷中调它；面板「现在让 TA 换一样」也直调它）。
     返回 Promise<itemKey|''>：哪一项都没得换（没授权 / 池子不够两个）＝''。 */
  XZ.decoChange = function (cid, force) {
    var d = XZ.decoOf(cid);
    var before = XZ.contactName(cid);
    var cand = XZ.DECO_ITEMS.filter(function (k) {
      var b = d[k];
      if (!b.on) return false;
      if (k === 'bub') {
        /* 自定义 CSS 方案攒够两套也能掷；色板在 app.js（core 先加载时先别掷）。 */
        return b.pool.length >= 2 || !!(XZ.LOOK && XZ.LOOK.ta && XZ.LOOK.ta.length >= 2);
      }
      return b.pool.length >= 2;
    });
    if (force && cand.indexOf(force) >= 0) cand = [force];
    if (!cand.length) return Promise.resolve('');
    var item = cand[Math.floor(Math.random() * cand.length)];
    var b = d[item];
    function pick() {
      var p = b.pool.filter(function (v) { return v !== b.at; });
      return p.length ? p[Math.floor(Math.random() * p.length)] : null;
    }
    if (item === 'nick' || item === 'meNick') {
      var v = pick();
      if (v == null) return Promise.resolve('');
      b.at = v;
      if (item === 'nick') XZ.contact(cid).name = v;
      else meSet(cid, { name: v });
      XZ.push('system', before + (item === 'nick' ? ' 把昵称换成了「' + v + '」'
        : ' 把你的昵称改成了「' + v + '」'), null, cid);
      XZ.touch();
      return Promise.resolve(item);
    }
    if (item === 'bub') {
      var L = XZ.LOOK || {};
      /* 自定义 CSS 方案攒够两套：优先掷方案（TA 自己给你的气泡换样式）。 */
      if (b.pool.length >= 2) {
        var si = [];
        for (var s = 0; s < b.pool.length; s++) if (s !== b.at) si.push(s);
        if (si.length) {
          b.at = si[Math.floor(Math.random() * si.length)];
          XZ.push('system', before + ' 给气泡换了一套样式', null, cid);
          XZ.touch();
          return Promise.resolve('bub');
        }
      }
      /* 一掷只动一处：颜色或圆角，别一次全换。 */
      if (Math.random() < 0.7 && L.ta && L.ta.length >= 2) {
        var idx = [];
        for (var i = 0; i < L.ta.length; i++) if (i !== b.ta) idx.push(i);
        b.ta = idx[Math.floor(Math.random() * idx.length)];
      } else if (L.radius && L.radius.length >= 2) {
        var ridx = [];
        for (var j = 0; j < L.radius.length; j++) if (j !== b.radius) ridx.push(j);
        b.radius = ridx[Math.floor(Math.random() * ridx.length)];
      } else return Promise.resolve('');
      XZ.push('system', before + ' 给气泡换了个样子', null, cid);
      XZ.touch();
      return Promise.resolve('bub');
    }
    var vv = pick();
    if (vv == null) return Promise.resolve('');
    if (item === 'bg') {
      b.at = vv;
      XZ.push('system', before + ' 给这场聊天换了张背景', null, cid);
      XZ.touch();
      return Promise.resolve('bg');
    }
    /* ava / meAva：真图从本机取回来再镜像进联系人（meAva 镜到「我」那半）。 */
    return decoRefData(vv).then(function (data) {
      if (!data) return '';
      b.at = vv;
      if (item === 'meAva') meSet(cid, { avatar: data });
      else XZ.contact(cid).avatar = data;
      XZ.push('system', (item === 'meAva' ? before + ' 给你换了一枚新头像' : before + ' 换了一枚新头像'), null, cid);
      XZ.touch();
      return item;
    });
  };
  function decoGap() {
    var c = XZ.decoCfg();
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 返回这一拍做了什么（量具用得上）：{ changed:cid|'', reason:'' } */
  XZ.decoTick = function () {
    if (!XZ.data || !XZ.data.settings) return { changed: '', reason: '' };
    var c = XZ.decoCfg();
    var now = Date.now();
    var res = { changed: '', reason: '' };
    var dirty = false;
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不换装（2026-11-21）：装扮是「一位人」的事，群里没有单独的他。 */
      if (list[i].kind === 'group') continue;
      var d = XZ.decoOf(who);
      var at = d.nextAt;
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        /* 首次点检只排期不投（asTick 同口径）。 */
        d.nextAt = now + decoGap();
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 过期不补：回来一口气换三样才像 bug。 */
        d.nextAt = now + decoGap();
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜间免打扰（2026-11-20）：换装本身不响，但它会往聊天里落一行
         「TA 换了…」的系统行——那也是 TA 主动的动静，夜里让过去，钟往后排。 */
      if (XZ.nightOn && XZ.nightOn()) {
        d.nextAt = now + decoGap();
        dirty = true;
        res.reason = res.reason || 'night';
        continue;
      }
      if (!c.on) {
        d.nextAt = now + decoGap();
        dirty = true;
        res.reason = res.reason || 'off';
        continue;
      }
      if (Math.random() * 100 >= c.pct) {
        d.nextAt = now + decoGap();
        dirty = true;
        res.reason = res.reason || 'miss';
        continue;
      }
      d.nextAt = now + decoGap();
      dirty = true;
      res.changed = who;
      /* 换装真身是异步的（头像/背景要从本机取图），fire-and-forget；
         它自己 touch（存＋通知各页重画），这里不再等。 */
      XZ.decoChange(who).catch(function () {});
    }
    if (dirty) XZ.save();
    return res;
  };

  /* ---------- 今日留言（2026-11-18，原「今日一句」的下半场） ----------
     每天那句照旧从字卡库抽（data.daily，app.js boot 里落）。新加的是「留言」：
     名片卡上的气泡＝回复入口，我回一句 → 按口径掷 TA 回不回 → 到点回一条。
     账本 data.dailyLog 一天一块（d = new Date().toDateString()，与 data.daily 同键），
     历史面板每天独立、只读；今天的块自动跟上 data.daily 的正文。
     TA 的回复落两处：聊天一条 kind:'daily'（走正常聊天通知链）＋记进当天的账。
     到点兑现制（比对时间戳）：回信语义＝「对你留言的答复」，离开期间到点也照递，
     **不过宽限**（mailTick 回信那一支同口径，言字卡 #1083）。
     口径 settings.dailyMsg：on（回不回的总闸）· pct（回复概率）· minSec~maxSec（等多久）。
     出厂：开 · 70% · 14~34 秒。老档缺键＝出厂值，不用迁移。 */
  XZ.dailyCfg = function () {
    var m = XZ.data.settings.dailyMsg;
    if (!m || typeof m !== 'object') {
      m = { on: true, pct: 70, minSec: 14, maxSec: 34 };
      XZ.data.settings.dailyMsg = m;
    }
    m.on = m.on !== false;
    if (typeof m.pct !== 'number' || !isFinite(m.pct) || m.pct < 0) m.pct = 70;
    if (m.pct > 100) m.pct = 100;
    if (typeof m.minSec !== 'number' || !isFinite(m.minSec) || m.minSec < 1) m.minSec = 14;
    if (typeof m.maxSec !== 'number' || !isFinite(m.maxSec) || m.maxSec < 1) m.maxSec = 34;
    if (m.maxSec < m.minSec) m.maxSec = m.minSec;
    return m;
  };
  /* 一天一块的账。缺账当场补空数组；块里只记账，不抽正文。 */
  XZ.dailyLog = function () {
    if (!Array.isArray(XZ.data.dailyLog)) XZ.data.dailyLog = [];
    return XZ.data.dailyLog;
  };
  /* 某天的账（d = new Date().toDateString()）。今天那块的正文跟着 data.daily 走；
     过去的日子读原账，不回头改。 */
  XZ.dailyEntry = function (d) {
    var log = XZ.dailyLog();
    var e = log.filter(function (x) { return x && x.d === d; })[0];
    if (!e) {
      e = { d: d, t: Date.now(), text: '',
        mine: '', mineAt: 0, ta: '', taAt: 0, taDone: false, miss: false, cid: '' };
      log.push(e);
      /* 一天一块的账也封顶（2026-11-18）：400 块＝一年多的日子，超了删最旧 100 块 */
      if (log.length > 400) log.splice(0, 100);
    }
    if (XZ.data.daily && XZ.data.daily.d === d && XZ.data.daily.text) e.text = XZ.data.daily.text;
    if (typeof e.t !== 'number' || !isFinite(e.t)) e.t = Date.now();
    return e;
  };
  /* 我回今日的留言（一天一回）：落账 + 按口径掷钟。
     返回 { ok, scheduled, at }；ok=false＝今天已经回过了（面板不该再给输入框）。 */
  XZ.dailyReply = function (text, cid) {
    var e = XZ.dailyEntry(new Date().toDateString());
    if (e.mine) return { ok: false, why: 'done' };
    e.mine = String(text || '').trim();
    e.mineAt = Date.now();
    e.cid = cid || XZ.contactId();
    e.ta = ''; e.taAt = 0; e.taDone = false; e.miss = false;
    var c = XZ.dailyCfg();
    var at = 0;
    if (c.on && c.pct > 0 && Math.random() * 100 < c.pct) {
      at = Date.now() + (c.minSec + Math.random() * (c.maxSec - c.minSec)) * 1000;
      e.taAt = at;
    } else {
      e.miss = true;
    }
    XZ.save();
    XZ.touch();
    return { ok: true, scheduled: !e.miss, at: at };
  };
  /* 那口小钟：到期就递。页面 30 秒一拍（app.js boot），回完当下如果有
     准点 setTimeout 兜着（留言面板里起），这只是关掉页面再回来的兜底。 */
  XZ.dailyTick = function () {
    var log = XZ.dailyLog();
    /* 总闸关着：到点的也不递，顺手把待回复的账作废，
       免得下次开闸把几天前的老留言一口气补回。 */
    if (!XZ.dailyCfg().on) {
      var dirty = false;
      for (var k = 0; k < log.length; k++) {
        var ek = log[k];
        if (ek && !ek.taDone && ek.taAt) { ek.taDone = true; ek.taAt = 0; ek.miss = true; dirty = true; }
      }
      if (dirty) XZ.save();
      return false;
    }
    var now = Date.now();
    var hit = false;
    for (var i = 0; i < log.length; i++) {
      var e = log[i];
      if (!e || e.taDone || !e.taAt || now < e.taAt) continue;
      var cid = e.cid || XZ.contactId();
      var plan = XZ.planReply(1);
      if (plan.length) {
        e.ta = plan[0];
        XZ.push('ta', e.ta, { kind: 'daily' }, cid);
        var o = {
          title: XZ.contactName(cid),
          body: e.ta,
          src: 'chat',
          uid: 'chat:' + cid,
          cid: cid,
          action: function () { XZ.notify.openChat(cid); }
        };
        if (XZ.view === 'chuanxun' && XZ.notifyFor) XZ.notifyFor('chuanxun', o);
        else if (XZ.notify && XZ.notify.send) XZ.notify.send(o);
      }
      e.taDone = true;
      e.taAt = 0;
      hit = true;
    }
    if (hit) { XZ.save(); XZ.touch(); }
    return hit;
  };

  /* ---------- 字卡库的写入口（页面不直接改 data.groups） ---------- */
  XZ.newGroup = function (o) {
    o = o || {};
    var g = {
      id: XZ.uid('g'),
      name: (String(o.name || '').trim() || '新分组'),
      category: XZ.LIVE_CATS.indexOf(o.category) >= 0 ? o.category : '主字卡',
      scope: o.scope === 'own' ? 'own' : 'public',
      contactId: '',
      off: false,
      ask: !!o.ask,
      cards: []
    };
    if (g.scope === 'own') g.contactId = o.contactId || XZ.contactId();
    XZ.groups().push(g);
    XZ.touch();
    return g;
  };
  XZ.setGroup = function (id, patch) {
    var g = XZ.groupById(id);
    if (!g) return null;
    patch = patch || {};
    if (patch.name !== undefined) {
      var n = String(patch.name).trim();
      if (n) g.name = n;
    }
    if (patch.category !== undefined && XZ.LIVE_CATS.indexOf(patch.category) >= 0) g.category = patch.category;
    if (patch.scope !== undefined) {
      g.scope = patch.scope === 'own' ? 'own' : 'public';
      g.contactId = g.scope === 'own' ? (g.contactId || XZ.contactId()) : '';
    }
    if (patch.contactId !== undefined) g.contactId = patch.contactId;
    if (patch.off !== undefined) g.off = !!patch.off;
    if (patch.ask !== undefined) g.ask = !!patch.ask;
    XZ.touch();
    return g;
  };
  XZ.delGroup = function (id) {
    var gs = XZ.groups();
    for (var i = 0; i < gs.length; i++) {
      if (gs[i].id === id) { gs.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };
  /* 加卡：lines 可以是一段带换行的文字或一个数组；组内按原文去重 */
  XZ.addCards = function (id, lines) {
    var g = XZ.groupById(id);
    if (!g) return 0;
    var arr = Array.isArray(lines) ? lines : String(lines == null ? '' : lines).split(/\r?\n/);
    var n = 0;
    arr.forEach(function (l) {
      var s = String(l == null ? '' : l).trim();
      if (!s) return;
      if (g.cards.indexOf(s) >= 0) return;
      g.cards.push(s);
      n++;
    });
    if (n) XZ.touch();
    return n;
  };
  XZ.setCard = function (id, idx, text) {
    var g = XZ.groupById(id);
    if (!g) return false;
    var s = String(text == null ? '' : text).trim();
    if (!s || idx < 0 || idx >= g.cards.length) return false;
    g.cards[idx] = s;
    XZ.touch();
    return true;
  };
  XZ.delCard = function (id, idx) {
    var g = XZ.groupById(id);
    if (!g) return false;
    if (idx < 0 || idx >= g.cards.length) return false;
    g.cards.splice(idx, 1);
    XZ.touch();
    return true;
  };
  /* TA 眼下能抽到的张数（首页页脚那一条） */
  XZ.cardCount = function () { return XZ.pool('main').length; };

  /* ---------- 其他功能字卡库 ----------
     跟 groups 那两本书硬隔开：TA 回话的 XZ.pool 不读这里，cardCount 也不算它。
     目前只有一册 status（联系人此刻的状态）；页面要读状态只走 XZ.statusOf，
     要抽状态只走 XZ.rollStatus / XZ.miscPool，别自己翻 data.misc。

     2026-11-20：这一册拆成两本（跟 mochi 一样的两层 tag）——
     · 「系统预设」＝SEED_MISC 的出厂组，只读、可逐句停用（存档里只有 statusPreset）；
     · 「我的添加」＝用户自己建的组，形状 [{id,name,cards,scope,contactId?}]，
       scope: public（每位联系人的「此刻」都抽得到）/ own（只给绑定的那一位）。
     迁移见 load 里的 migrateMiscLegacy：老档里出厂组会回填成停用/改名，
     组里用户另加的句子搬进「我的添加」。页面按组操作用 miscGroup* 那一套；
     miscCards / miscAdd / miscSet / miscDel 的旧签名（平铺序号）保留，只作用于我的组。 */
  XZ.miscKinds = function () { return ['status']; };

  /* 我的添加的组（规整后）。in-place 归一，旧平铺档读进来当场升成一组。 */
  XZ.miscGroups = function (kind) {
    var m = XZ.data.misc || (XZ.data.misc = {});
    var k = kind || 'status';
    if (!Array.isArray(m[k])) m[k] = [];
    if (m[k].some(function (x) { return typeof x !== 'object' || !x || Array.isArray(x) || !Array.isArray(x.cards); })) {
      m[k] = normMiscStatus(m[k]);
    }
    return m[k];
  };
  XZ.miscGroup = function (kind, id) {
    var gs = XZ.miscGroups(kind);
    for (var i = 0; i < gs.length; i++) if (gs[i].id === id) return gs[i];
    return null;
  };
  XZ.miscGroupCards = function (kind, id) {
    var g = XZ.miscGroup(kind, id);
    return g ? g.cards : [];
  };

  /* 系统预设那一本（只读）：卡片本体来自 SEED_MISC，存档里只记停用与改名。
     读口只此一套，页面别自己去翻 window.SEED_MISC。 */
  XZ.miscPreset = function (kind) {
    var m = XZ.data.misc || (XZ.data.misc = {});
    m.statusPreset = normMiscPreset(m.statusPreset);
    return m.statusPreset;
  };
  /* 预设组摊给页面看：cards 全量、off 是关掉的几句、use 是总闸。
     name 吃改名表（老档里改过名的组，拆档时留下了名字）。 */
  XZ.miscPresetGroups = function (kind) {
    var p = XZ.miscPreset(kind);
    return seedMiscGroups().map(function (s) {
      return {
        id: s.id,
        name: p.names[s.id] || s.name,
        cards: s.cards.slice(),
        off: (p.off[s.id] || []).slice(),
        use: p.use
      };
    });
  };
  XZ.miscPresetSet = function (kind, on) {
    var p = XZ.miscPreset(kind);
    p.use = !!on;
    XZ.touch();
    return p.use;
  };
  /* 逐句开关：只认出厂句（页面传来不在池里的字一律不理）。 */
  XZ.miscPresetCardSet = function (kind, gid, card, on) {
    var p = XZ.miscPreset(kind);
    var seed = null;
    seedMiscGroups().forEach(function (s) { if (s.id === gid) seed = s; });
    if (!seed || seed.cards.indexOf(card) < 0) return false;
    var off = p.off[gid] || (p.off[gid] = []);
    var at = off.indexOf(card);
    if (on && at >= 0) off.splice(at, 1);
    if (!on && at < 0) off.push(card);
    if (!off.length) delete p.off[gid];
    XZ.touch();
    return true;
  };
  /* 本组批量：on=true 全开（摘掉这一组的 off），false 全关。 */
  XZ.miscPresetGroupSet = function (kind, gid, on) {
    var p = XZ.miscPreset(kind);
    var seed = null;
    seedMiscGroups().forEach(function (s) { if (s.id === gid) seed = s; });
    if (!seed) return false;
    if (on) delete p.off[gid];
    else p.off[gid] = seed.cards.slice();
    XZ.touch();
    return true;
  };

  /* 「换一个」真正抽的那一池：预设里没关掉的 ＋ 我的组里这一位抽得到的，
     按原文去重（老档平铺升上来的组可能跟预设重句）。 */
  XZ.miscPool = function (kind, cid) {
    kind = kind || 'status';
    cid = cid || XZ.contactId();
    var out = [], seen = {};
    function put(c) { if (seen[c]) return; seen[c] = 1; out.push(c); }
    var p = XZ.miscPreset(kind);
    if (p.use !== false) {
      seedMiscGroups().forEach(function (s) {
        var off = p.off[s.id] || [];
        s.cards.forEach(function (c) { if (off.indexOf(c) < 0) put(c); });
      });
    }
    XZ.miscGroups(kind).forEach(function (g) {
      if (g.scope === 'own' && g.contactId !== cid) return;
      g.cards.forEach(put);
    });
    return out;
  };

  /* 「这一册还有没有内容可看」：名片空态用这一枚判断该说「还没抽」还是「册子空着」。
     池子空但预设总闸开着／我的添加里还有组＝不是空册，只是还没抽。 */
  XZ.miscHas = function (kind, cid) {
    return XZ.miscPool(kind, cid).length > 0 ||
      XZ.miscGroups(kind).length > 0 ||
      XZ.miscPreset(kind).use !== false;
  };

  /* 全册可抽的字（跨组平铺，返回新数组，免得调用方改到存档本体）。
     传 gid 就只看那一组（我的组或预设组都认）——「抽这一组」与量具走这一个口。 */
  XZ.miscCards = function (kind, gid, cid) {
    if (gid) {
      var g = XZ.miscGroup(kind, gid);
      if (g) return g.cards.slice();
      var p = XZ.miscPreset(kind);
      var seed = null;
      seedMiscGroups().forEach(function (s) { if (s.id === gid) seed = s; });
      if (!seed) return [];
      var off = p.off[gid] || [];
      return p.use === false ? [] : seed.cards.filter(function (c) { return off.indexOf(c) < 0; });
    }
    return XZ.miscPool(kind, cid);
  };
  /* 我的添加里按归属筛：公用 / 专属（专属于当前这一位）。 */
  XZ.miscGroupsOf = function (kind, scope) {
    var own = scope === 'own';
    return XZ.miscGroups(kind).filter(function (g) { return (g.scope === 'own') === own; });
  };
  /* 加卡：整段文字按行拆，目标组内去重（跟 addCards 一个口径）。
     gid 不给就加第一组；一组都没有时新建一组「常用」（公用）。 */
  XZ.miscAdd = function (kind, lines, gid) {
    var gs = XZ.miscGroups(kind);
    var g = gid ? XZ.miscGroup(kind, gid) : gs[0];
    if (gid && !g) return 0;
    if (!g) {
      g = { id: XZ.uid('sg'), name: '常用', cards: [], scope: 'public' };
      gs.push(g);
    }
    var list = Array.isArray(lines) ? lines : String(lines == null ? '' : lines).split(/\r?\n/);
    var n = 0;
    list.forEach(function (l) {
      var s = String(l == null ? '' : l).trim();
      if (!s || g.cards.indexOf(s) >= 0) return;
      g.cards.push(s);
      n++;
    });
    if (n) XZ.touch();
    return n;
  };

  /* 平铺序号 → {组, 组内序号}。老签名 miscSet/miscDel 靠它继续按全册序号操作。 */
  function miscLocus(kind, idx) {
    var gs = XZ.miscGroups(kind);
    idx = Number(idx);
    for (var i = 0; i < gs.length; i++) {
      if (idx < gs[i].cards.length) return { g: gs[i], i: idx };
      idx -= gs[i].cards.length;
    }
    return null;
  }
  XZ.miscSet = function (kind, idx, text) {
    var loc = miscLocus(kind, idx);
    return loc ? XZ.miscSetAt(kind, loc.g.id, loc.i, text) : false;
  };
  XZ.miscDel = function (kind, idx) {
    var loc = miscLocus(kind, idx);
    return loc ? XZ.miscDelAt(kind, loc.g.id, loc.i) : false;
  };
  /* 组内增删改：页面按组操作只走这三枚。 */
  XZ.miscSetAt = function (kind, gid, idx, text) {
    var g = XZ.miscGroup(kind, gid);
    var s = String(text == null ? '' : text).trim();
    if (!g || !s || idx < 0 || idx >= g.cards.length) return false;
    g.cards[idx] = s;
    XZ.touch();
    return true;
  };
  XZ.miscDelAt = function (kind, gid, idx) {
    var g = XZ.miscGroup(kind, gid);
    if (!g || idx < 0 || idx >= g.cards.length) return false;
    g.cards.splice(idx, 1);
    XZ.touch();
    return true;
  };
  XZ.miscNewGroup = function (kind, name, scope) {
    var own = scope === 'own';
    var g = { id: XZ.uid('sg'), name: String(name == null ? '' : name).trim() || '新分组',
      cards: [], scope: own ? 'own' : 'public' };
    if (own) g.contactId = XZ.contactId();
    XZ.miscGroups(kind).push(g);
    XZ.touch();
    return g;
  };
  XZ.miscSetGroup = function (kind, gid, patch) {
    var g = XZ.miscGroup(kind, gid);
    if (!g) return null;
    if (patch && typeof patch.name === 'string' && patch.name.trim()) g.name = patch.name.trim();
    if (patch && (patch.scope === 'own' || patch.scope === 'public')) {
      g.scope = patch.scope;
      if (g.scope === 'own') g.contactId = patch.contactId || g.contactId || XZ.contactId();
      else g.contactId = '';
    }
    XZ.touch();
    return g;
  };
  XZ.miscDelGroup = function (kind, gid) {
    var gs = XZ.miscGroups(kind);
    for (var i = 0; i < gs.length; i++) {
      if (gs[i].id === gid) { gs.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };
  /* 抽一张状态：尽量不连着抽同一句（跟字卡 recent 一个道理）。
     给 gid 就只从那组抽；给 cid 就只算这一位抽得到的（专属组按人）。
     空册不瞎编，返回空串，名片显示「还没写状态卡」。 */
  XZ.pickMisc = function (kind, gid, cid) {
    var arr = XZ.miscCards(kind, gid, cid);
    if (!arr.length) return '';
    var cur = kind === 'status' ? XZ.statusOf(cid) : '';
    var cand = arr.filter(function (s) { return s !== cur; });
    if (!cand.length) cand = arr;
    return cand[Math.floor(Math.random() * cand.length)];
  };
  /* 这一位的当前状态；没钉过就现场抽一张——读入口不写存档，
     要不要落盘交给打开名片的动作去做，免得渲染时反复 touch。 */
  XZ.statusOf = function (cid) {
    var c = XZ.contact(cid);
    return (c && typeof c.status === 'string') ? c.status : '';
  };
  /* 换一个：抽一张钉在这一位身上。空池时**留着旧状态**，不把它清成空
     （2026-11-20 用户口径：换一个不能生成空状态；面板那边会明说池子为什么空）。
     每次抽都落一条进状态历史（data.misc.statusLog，状态页要翻旧账）。 */
  XZ.rollStatus = function (cid) {
    var c = XZ.contact(cid);
    if (!c) return '';
    var next = XZ.pickMisc('status', null, c.id);
    if (!next) return c.status || '';
    c.status = next;
    var m = XZ.data.misc || (XZ.data.misc = {});
    if (!Array.isArray(m.statusLog)) m.statusLog = [];
    m.statusLog.push({ cid: c.id, text: c.status, t: Date.now() });
    if (m.statusLog.length > 400) m.statusLog.splice(0, 100);
    XZ.touch();
    return c.status;
  };
  /* 这一位的状态历史（新的在前）。读口只此一枚，页面别自己翻 data.misc.statusLog。 */
  XZ.statusLogOf = function (cid) {
    var m = XZ.data.misc || {};
    if (!Array.isArray(m.statusLog)) m.statusLog = [];
    return m.statusLog.filter(function (x) { return x && (!cid || x.cid === cid); }).slice().reverse();
  };

  /* ---------- 纪念日（2026-11-20，联系人主页右上角「翻日历」里设置） ----------
     按人一本：data.anniv = { c0: [ { id, name, date:'YYYY-MM-DD' } ] }。
     只落「叫什么 + 从哪天起」；第几天／还有几天**现场按今天算**，不落盘——
     落一次就隔一天差一天。读只走 XZ.annivOf，写只走 annivAdd/annivUpdate/annivDel。
     ⚠ 这只桶在 load 白名单里（漏登记＝刷新即丢）。 */
  function anPad(n) { return n < 10 ? '0' + n : '' + n; }
  function anYmd(d) {
    return d.getFullYear() + '-' + anPad(d.getMonth() + 1) + '-' + anPad(d.getDate());
  }
  /* YYYY-MM-DD → 当天 00:00 的 Date；非法返回 null（跟经期那套同一口径，不走 UTC 免得差一天） */
  function anParse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], da = +m[3];
    var d = new Date(y, mo - 1, da, 0, 0, 0, 0);
    if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
    return d;
  }
  function annivRoot() {
    var d = XZ.data;
    if (!d.anniv || typeof d.anniv !== 'object' || Array.isArray(d.anniv)) d.anniv = {};
    var r = d.anniv;
    /* 老档（v 缺）按日子从早到晚排一次，之后顺序就听用户的拖拽（v=1）。
       拖过之后每次 load 都照存档里的数组顺序，不再按日期重排。 */
    if (r.v !== 1) {
      Object.keys(r).forEach(function (k) {
        if (k === 'v' || !Array.isArray(r[k])) return;
        r[k] = r[k].slice().sort(function (a, b) {
          var da = a && a.date, db = b && b.date;
          if (da !== db) return String(da || '') < String(db || '') ? -1 : 1;
          var ia = (a && a.id) || '', ib = (b && b.id) || '';
          return ia < ib ? -1 : ia > ib ? 1 : 0;
        });
      });
      r.v = 1;
    }
    return r;
  }
  /* 这一位的纪念日：顺序＝存档里的数组顺序（拖拽排出来的），脏条目当场摘掉；
     不再按日期排——页面上的拖拽排序必须能留住。 */
  XZ.annivOf = function (cid) {
    cid = cid || XZ.contactId();
    var r = annivRoot();
    var arr = Array.isArray(r[cid]) ? r[cid] : [];
    var out = [];
    arr.forEach(function (x) {
      if (!x || typeof x !== 'object' || !anParse(x.date)) return;
      out.push({
        id: (typeof x.id === 'string' && x.id) ? x.id : XZ.uid('an'),
        name: (typeof x.name === 'string' && x.name.trim()) ? x.name.trim().slice(0, 20) : '纪念日',
        date: String(x.date)
      });
    });
    r[cid] = out;
    return out.slice();
  };
  XZ.annivAdd = function (cid, name, date) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid);
    var one = {
      id: XZ.uid('an'),
      name: (String(name || '').trim() || '纪念日').slice(0, 20),
      date: anParse(date) ? String(date) : anYmd(new Date())
    };
    arr.push(one);
    annivRoot()[cid] = arr;
    XZ.touch();
    return one;
  };
  XZ.annivUpdate = function (cid, id, name, date) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid), hit = null, i;
    for (i = 0; i < arr.length; i++) if (arr[i].id === id) { hit = arr[i]; break; }
    if (!hit) return null;
    hit.name = (String(name || '').trim() || hit.name || '纪念日').slice(0, 20);
    if (anParse(date)) hit.date = String(date);
    annivRoot()[cid] = arr;
    XZ.touch();
    return hit;
  };
  XZ.annivDel = function (cid, id) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid);
    var next = arr.filter(function (x) { return x.id !== id; });
    if (next.length === arr.length) return false;
    annivRoot()[cid] = next;
    XZ.touch();
    return true;
  };
  /* 拖拽排序落账：ids 是拖完以后页面上从上到下的 id 顺序。
     只认这本账里真有的 id；页面漏掉的按原顺序补在末尾，不丢条目。 */
  XZ.annivReorder = function (cid, ids) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid), byId = {}, out = [];
    arr.forEach(function (a) { byId[a.id] = a; });
    (Array.isArray(ids) ? ids : []).forEach(function (id) {
      if (byId[id]) { out.push(byId[id]); delete byId[id]; }
    });
    arr.forEach(function (a) {
      if (byId[a.id]) { out.push(a); delete byId[a.id]; }
    });
    if (out.length !== arr.length) return false;
    annivRoot()[cid] = out;
    XZ.touch();
    return true;
  };
  /* 今天离这一天几天：过去＝第 n 天（起始日算第 1 天），今天＝today，将来＝还有 n 天。 */
  XZ.annivDays = function (date) {
    var d = anParse(date);
    var today = new Date(); today.setHours(0, 0, 0, 0);
    if (!d) return { kind: 'today', n: 1 };
    var diff = Math.round((today.getTime() - d.getTime()) / 86400000);
    if (diff > 0) return { kind: 'past', n: diff + 1 };
    if (diff === 0) return { kind: 'today', n: 1 };
    return { kind: 'future', n: -diff };
  };

  /* ---------- TA 的日常（寻踪，照 mochi 的 checkin 设计） ----------
     日常是**联系人自己的**，不是我写的：三组字卡（在哪里／在做什么／想对你说）
     各抽一条拼成一条日常；refresh 换一条新的，旧的落历史账（data.dailylife[cid].log）。
     字卡三路：系统预设（XZ.DL_DEF，公用）＋ 我添的公用 ＋ 我添的专属
     （后两路在 data.dlLib，按书/类/组收着），抽取时合并、按原文去重——
     mochi #855「预设＋我的添加合并抽取」同一条口径。
     到点自动更新：cur.nextAt（上次更新 + 2~6h 随机）过了就换一条，
     且有概率（出厂 40%）往聊天里推一句「更新了一条日程」——钟挂在 app.js 的 30 秒一拍里。 */
  XZ.DL_PUSH_PCT = 40;
  XZ.DL_DEF = {
    place: ['在被窝里', '在窗边发呆', '在厨房煮东西', '在图书馆', '在回家的路上', '在便利店',
      '在操场走走', '在书桌前', '在阳台晒太阳', '在沙发上看剧', '在天台吹风', '在地铁站', '在老地方'],
    action: ['在补一部老番', '在抄喜欢的句子', '在整理字卡', '在听一张旧专辑', '在给绿植浇水',
      '在写没寄出的信', '在研究今晚吃什么', '在重读你的聊天记录', '在打盹', '在擦桌子',
      '在画小人的简笔画', '在背单词', '在拆一个快递'],
    msg: ['没什么事，就是想你', '今天风很好，想分你一半', '你要是也在就好了', '刚看到一句话，想念给你听',
      '我在这儿挺好，别担心', '晚点有月色，记得抬头', '攒了一句只有你能听的话', '想你了，不多，就一点点',
      '今天也要好好吃饭', '雨停了，路应该干了', '我把窗留了个缝，给风']
  };
  /* ---------- 日程字卡库的存法（2026-11-20） ----------
     两本书 × 三类 × 分组：data.dlLib = { v, pub:{place:[组]}, own:{c0:{place:[组]}} }，
     组＝{ id, name, cards:[string] }。系统预设（XZ.DL_DEF）不在库里，永远是公用的底。
     老档 data.dlCustom（按人一本的平铺句）在 load 里搬进专属「常用」组。
     页面读写只走下面这几个口，别自己翻 data.dlLib。 */
  XZ.DL_KINDS = ['place', 'action', 'msg'];

  function normDlGroup(g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    var name = (typeof g.name === 'string' && g.name.trim()) ? g.name.trim() : '分组';
    var cards = [];
    (Array.isArray(g.cards) ? g.cards : []).forEach(function (c) {
      var s = typeof c === 'string' ? c.trim() : '';
      if (s && cards.indexOf(s) < 0) cards.push(s);
    });
    return { id: (typeof g.id === 'string' && g.id) ? g.id : XZ.uid('dg'), name: name, cards: cards };
  }
  function normDlKind(v) {
    var out = [], flat = [];
    (Array.isArray(v) ? v : []).forEach(function (x) {
      if (typeof x === 'string') {
        var s = x.trim();
        if (s && flat.indexOf(s) < 0) flat.push(s);
        return;
      }
      var g = normDlGroup(x);
      if (g) out.push(g);
    });
    if (flat.length) out.unshift({ id: XZ.uid('dg'), name: '常用', cards: flat });
    return out;
  }
  function dlRoot() {
    var d = XZ.data;
    if (!d.dlLib || typeof d.dlLib !== 'object' || Array.isArray(d.dlLib)) d.dlLib = { v: 1, pub: {}, own: {} };
    if (!d.dlLib.pub || typeof d.dlLib.pub !== 'object' || Array.isArray(d.dlLib.pub)) d.dlLib.pub = {};
    if (!d.dlLib.own || typeof d.dlLib.own !== 'object' || Array.isArray(d.dlLib.own)) d.dlLib.own = {};
    return d.dlLib;
  }
  function dlScope(scope) { return (scope === 'pub' || scope === 'public') ? 'pub' : 'own'; }
  function dlBook(scope, cid) {
    var r = dlRoot();
    if (dlScope(scope) === 'pub') return r.pub;
    var c = cid || XZ.contactId();
    if (!r.own[c] || typeof r.own[c] !== 'object' || Array.isArray(r.own[c])) r.own[c] = {};
    return r.own[c];
  }
  XZ.dlGroups = function (scope, kind, cid) {
    var b = dlBook(scope, cid);
    if (XZ.DL_KINDS.indexOf(kind) < 0) kind = 'place';
    if (!Array.isArray(b[kind])) b[kind] = [];
    if (b[kind].some(function (x) {
      return typeof x === 'string' || !x || typeof x !== 'object' || Array.isArray(x) ||
        typeof x.id !== 'string' || !x.id || typeof x.name !== 'string' || !Array.isArray(x.cards);
    })) {
      b[kind] = normDlKind(b[kind]);
    }
    return b[kind];
  };
  XZ.dlGroup = function (scope, kind, gid, cid) {
    var gs = XZ.dlGroups(scope, kind, cid);
    for (var i = 0; i < gs.length; i++) if (gs[i].id === gid) return gs[i];
    return null;
  };
  XZ.dlGroupCards = function (scope, kind, gid, cid) {
    var g = XZ.dlGroup(scope, kind, gid, cid);
    return g ? g.cards : [];
  };
  /* 一本书里某一类的全部字（跨组平铺，返回新数组；组间重复按原文去一次）。 */
  XZ.dlCards = function (scope, kind, cid) {
    var out = [];
    XZ.dlGroups(scope, kind, cid).forEach(function (g) {
      g.cards.forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); });
    });
    return out;
  };
  /* 这一位在某一类里现在真正抽得到的卡：系统预设（受总闸/逐句开关管）
     ＋公用＋专属，按原文去重。分类页签的张数、空池提示、抽取三处共用一个口径。 */
  XZ.dlPoolOf = function (kind, cid) {
    var out = [], seen = {};
    function put(s) { if (!s || seen[s]) return; seen[s] = 1; out.push(s); }
    var p = XZ.dlPreset();
    if (p.use !== false) {
      (XZ.DL_DEF[kind] || []).forEach(function (s) {
        if ((p.off[kind] || []).indexOf(s) < 0) put(s);
      });
    }
    XZ.dlCards('pub', kind, cid).forEach(put);
    XZ.dlCards('own', kind, cid).forEach(put);
    return out;
  };
  /* 哪几类已经一句都抽不出来了（三类各抽一条才拼得成日程）。 */
  XZ.dlMissing = function (cid) {
    return XZ.DL_KINDS.filter(function (k) { return !XZ.dlPoolOf(k, cid).length; });
  };
  /* 往某一组添几句：行拆、去重（同书同类跨组去重，系统预设已有的也跳过）。
     gid 不给、组也不存在时自动建「常用」——页面空态直接添一句走的就是这支。 */
  XZ.dlAddTo = function (scope, kind, gid, lines, cid) {
    if (XZ.DL_KINDS.indexOf(kind) < 0) return 0;
    var gs = XZ.dlGroups(scope, kind, cid);
    var g = gid ? XZ.dlGroup(scope, kind, gid, cid) : gs[0];
    if (!g) {
      g = { id: XZ.uid('dg'), name: '常用', cards: [] };
      gs.push(g);
    }
    var taken = XZ.dlCards(scope, kind, cid);
    (XZ.DL_DEF[kind] || []).forEach(function (s) { if (taken.indexOf(s) < 0) taken.push(s); });
    var list = Array.isArray(lines) ? lines : String(lines == null ? '' : lines).split(/\r?\n/);
    var n = 0;
    list.forEach(function (l) {
      var s = String(l == null ? '' : l).trim();
      if (!s || taken.indexOf(s) >= 0) return;
      taken.push(s);
      g.cards.push(s);
      n++;
    });
    if (n) XZ.touch();
    return n;
  };
  XZ.dlDelAt = function (scope, kind, gid, idx, cid) {
    var g = XZ.dlGroup(scope, kind, gid, cid);
    var i = Number(idx);
    if (!g || i < 0 || i >= g.cards.length) return false;
    g.cards.splice(i, 1);
    XZ.touch();
    return true;
  };
  XZ.dlSetAt = function (scope, kind, gid, idx, text, cid) {
    var g = XZ.dlGroup(scope, kind, gid, cid);
    var s = String(text == null ? '' : text).trim();
    var i = Number(idx);
    if (!g || !s || i < 0 || i >= g.cards.length) return false;
    g.cards[i] = s;
    XZ.touch();
    return true;
  };
  XZ.dlNewGroup = function (scope, kind, name, cid) {
    var g = { id: XZ.uid('dg'), name: String(name == null ? '' : name).trim() || '新分组', cards: [] };
    XZ.dlGroups(scope, kind, cid).push(g);
    XZ.touch();
    return g;
  };
  XZ.dlSetGroup = function (scope, kind, gid, patch, cid) {
    var g = XZ.dlGroup(scope, kind, gid, cid);
    if (!g) return null;
    if (patch && typeof patch.name === 'string' && patch.name.trim()) g.name = patch.name.trim();
    XZ.touch();
    return g;
  };
  XZ.dlDelGroup = function (scope, kind, gid, cid) {
    var gs = XZ.dlGroups(scope, kind, cid);
    for (var i = 0; i < gs.length; i++) {
      if (gs[i].id === gid) { gs.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };

  /* 系统预设的总闸与逐句开关（2026-11-20，跟状态字卡库 miscPreset 同形）：
     预设本体永远住 XZ.DL_DEF，这里只记「要不要用」「哪几句关掉了」，不改原句。
     off 里只认 DL_DEF 里有的句子，手改档的野值一律丢。 */
  function normDlPreset(p) {
    p = (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
    var out = { use: p.use !== false, off: {} };
    XZ.DL_KINDS.forEach(function (kind) {
      var arr = (p.off && Array.isArray(p.off[kind])) ? p.off[kind] : [];
      var def = XZ.DL_DEF[kind] || [];
      var keep = [];
      arr.forEach(function (c) {
        var s = typeof c === 'string' ? c.trim() : '';
        if (s && def.indexOf(s) >= 0 && keep.indexOf(s) < 0) keep.push(s);
      });
      if (keep.length) out.off[kind] = keep;
    });
    return out;
  }
  XZ.dlPreset = function () {
    var d = XZ.data;
    d.dlPreset = normDlPreset(d.dlPreset);
    return d.dlPreset;
  };
  XZ.dlPresetSet = function (on) {
    var p = XZ.dlPreset();
    p.use = !!on;
    XZ.touch();
    return p.use;
  };
  XZ.dlPresetCardSet = function (kind, card, on) {
    if (XZ.DL_KINDS.indexOf(kind) < 0) return false;
    var p = XZ.dlPreset();
    if ((XZ.DL_DEF[kind] || []).indexOf(card) < 0) return false;
    if (!Array.isArray(p.off[kind])) p.off[kind] = [];
    var off = p.off[kind];
    var at = off.indexOf(card);
    if (on && at >= 0) off.splice(at, 1);
    if (!on && at < 0) off.push(card);
    if (!off.length) delete p.off[kind];
    XZ.touch();
    return true;
  };
  /* 本类批量：on=true 全开（摘掉这一类的 off），false 全关。 */
  XZ.dlPresetKindSet = function (kind, on) {
    if (XZ.DL_KINDS.indexOf(kind) < 0) return false;
    var p = XZ.dlPreset();
    if (on) delete p.off[kind];
    else p.off[kind] = (XZ.DL_DEF[kind] || []).slice();
    XZ.touch();
    return true;
  };

  /* 旧签名保留：专属书全部字（平铺）／加第一组／按平铺序号删。
     老调用与量具不用改；页面按组操作走上面的 dlGroup* 那一套。 */
  XZ.dlCustom = function (cid, kind) {
    return XZ.dlCards('own', kind, cid);
  };
  XZ.dlAdd = function (cid, kind, lines) {
    if (XZ.DL_KINDS.indexOf(kind) < 0) return 0;
    var gs = XZ.dlGroups('own', kind, cid);
    return XZ.dlAddTo('own', kind, gs.length ? gs[0].id : '', lines, cid);
  };
  XZ.dlDel = function (cid, kind, idx) {
    if (XZ.DL_KINDS.indexOf(kind) < 0) return false;
    var gs = XZ.dlGroups('own', kind, cid);
    var k = Number(idx);
    for (var i = 0; i < gs.length; i++) {
      if (k < gs[i].cards.length) return XZ.dlDelAt('own', kind, gs[i].id, k, cid);
      k -= gs[i].cards.length;
    }
    return false;
  };
  /* 三组各抽一条（系统预设＋公用＋专属合并，按原文去重；与当前同句先排除）。
     系统预设受总闸与逐句开关管：关掉的不进池，但原句还留着，随时可以打开。 */
  XZ.dlGen = function (cid, cur) {
    var pick = function (kind) {
      var pool = XZ.dlPoolOf(kind, cid);
      var seen = {}, cand = [];
      pool.forEach(function (s) {
        if (seen[s] || s === cur) return;
        seen[s] = 1; cand.push(s);
      });
      if (!cand.length) cand = pool;
      return cand.length ? cand[Math.floor(Math.random() * cand.length)] : '';
    };
    return { place: pick('place'), action: pick('action'), msg: pick('msg') };
  };
  /* 这一位的当前日常（缺就现场生成一条，不落历史——落不落盘交给 refresh）。 */
  XZ.dlOf = function (cid) {
    var c = cid || XZ.contactId();
    var d = XZ.data.dailylife || (XZ.data.dailylife = {});
    if (!d[c] || typeof d[c] !== 'object') d[c] = { cur: null, log: [] };
    if (!Array.isArray(d[c].log)) d[c].log = [];
    if (!d[c].cur) d[c].cur = XZ.dlGen(c, null);
    return d[c].cur;
  };
  /* 这一位的日常历史（新的在前）。 */
  XZ.dlLogOf = function (cid) {
    var c = cid || XZ.contactId();
    XZ.dlOf(c);
    return (XZ.data.dailylife[c].log || []).slice().reverse();
  };
  /* 换一条新的日常：落历史（封顶 400 条）＋排下一次自动更新（2~6h 随机）。
     say＝要不要往聊天里推一句（自动更新掷中才推；手动刷新是当着面换的，不推）。
     三类里只要有一类抽不出卡，就不换：保留旧日程、钟往后排（空池面板会明说）。 */
  XZ.dlRefresh = function (cid, say) {
    var c = cid || XZ.contactId();
    var d = XZ.data.dailylife || (XZ.data.dailylife = {});
    if (!d[c] || typeof d[c] !== 'object') d[c] = { cur: null, log: [] };
    if (!Array.isArray(d[c].log)) d[c].log = [];
    if (XZ.dlMissing(c).length) {
      if (d[c].cur) {
        d[c].cur.nextAt = Date.now() + (2 + Math.random() * 4) * 3600 * 1000;
        XZ.touch();
        return d[c].cur;
      }
      return { place: '', action: '', msg: '', t: 0, nextAt: 0 };
    }
    var old = d[c].cur;
    var cur = XZ.dlGen(c, old && old.place);
    cur.t = Date.now();
    cur.nextAt = cur.t + (2 + Math.random() * 4) * 3600 * 1000;
    d[c].cur = cur;
    d[c].log.push({ t: cur.t, place: cur.place, action: cur.action, msg: cur.msg });
    if (d[c].log.length > 400) d[c].log.splice(0, 100);
    if (say && Math.random() * 100 < XZ.DL_PUSH_PCT) {
      XZ.push('ta', XZ.ta('更新了一条日程——「' + cur.place + '，' + cur.action + '」。', c), { kind: 'dl' }, c);
    }
    XZ.touch();
    return cur;
  };
  /* 到点自动更新：nextAt 过了就换一条（自动更新才掷聊天推送）。 */
  XZ.dlTick = function () {
    /* 权限关着时连时间戳都不动：重新打开会按原来的 nextAt 到点兑现，不补一串。 */
    if (!XZ.permOn('dlAuto')) return;
    /* 夜间免打扰（2026-11-20）：夜里日常账照更新（TA 的日子照过），只摘往聊天里
       推的那一句——那是 TA 主动发消息；联系人的日程面板照常翻。 */
    var say = !(XZ.nightOn && XZ.nightOn());
    var d = XZ.data.dailylife || {};
    Object.keys(d).forEach(function (cid) {
      var cur = d[cid] && d[cid].cur;
      if (!cur || !cur.nextAt || Date.now() < cur.nextAt) return;
      XZ.dlRefresh(cid, say);
    });
  };

  /* ---------- 礼物（心意柜，照 mochi 的 giftbox 设计） ----------
     账本 data.gifts 按人各一本（cid -> [{id, side, name, emoji, wish, price, t, replies}]）。
     side：'out' ＝ 我送 TA 的（扣余额），'in' ＝ TA 送我的（回礼/手动记）。
     replies：这件礼物上的对话（who: 'me' | 'ta'），双方都能追加——
     我手写的走 view-profile 的留言框；TA 在聊天卡上回的话走 core 这边的
     giftRespond / giftClaim，一样经 giftReply 落进这本册子：
     2026-11-19 起聊天卡与礼物柜是同一本账的两个面（m.gift.lid 挂钩）。 */
  XZ.giftsOf = function (cid) {
    var c = cid || XZ.contactId();
    var g = XZ.data.gifts || (XZ.data.gifts = {});
    if (!Array.isArray(g[c])) g[c] = [];
    return g[c];
  };
  XZ.giftAdd = function (cid, side, name, emoji, wish, price) {
    var e = {
      id: XZ.uid('gf'), side: side === 'in' ? 'in' : 'out',
      name: String(name == null ? '' : name).trim() || '一份心意',
      emoji: String(emoji || '🎁'),
      wish: String(wish == null ? '' : wish).trim(),
      price: Math.max(0, Math.round(Number(price) || 0)),
      t: Date.now(), replies: []
    };
    XZ.giftsOf(cid).unshift(e);
    /* 礼物册子封顶（2026-11-18）：新的在前，超 400 件把最旧的 100 件让出去 */
    if (XZ.giftsOf(cid).length > 400) XZ.giftsOf(cid).splice(400);
    XZ.touch();
    return e;
  };
  XZ.giftDel = function (cid, id) {
    var arr = XZ.giftsOf(cid);
    var i = arr.findIndex ? arr.findIndex(function (x) { return x && x.id === id; }) : -1;
    if (i < 0) return false;
    arr.splice(i, 1);
    XZ.touch();
    return true;
  };
  XZ.giftReply = function (cid, id, who, text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return false;
    var e = XZ.giftsOf(cid).filter(function (x) { return x && x.id === id; })[0];
    if (!e) return false;
    e.replies.push({ who: who === 'ta' ? 'ta' : 'me', text: s, t: Date.now() });
    XZ.touch();
    return true;
  };
  /* ---------- 礼物卡的领取与留言（2026-11-19 照 mochi 手感，红包 rpRespond 同族） ----------
     送出即出卡：m.gift.status 'pending' → 'received'；老档没有 status 一律按已领取渲染（零迁移）。
     m.gift.lid ＝册子里那条记录的 id（giftAdd 返回的 e.id）——TA 在卡上回的话
     经 giftReply 同落册子；TA 回我一件也从这里出卡（不再是文字气泡）。
     ⚠ 状态与留言都写在 m.gift 里，msgKey 已含 JSON.stringify(m.gift)，改了自动重画。
     ⚠ 礼物没有退回档、没有 24h 过期——礼物不退人（与红包语义不同，别照搬 rpSweep）。
     两枚入口（聊天页礼物屋、联系人页「送一件」）共用下面这几个函数，
     暴露在 XZ 上也是给量具驱动用的（XZ.rpRespond 同款钩子）。 */
  XZ.GIFT_THX = [
    '收下啦，我很喜欢。',
    '正好最近想要这个，谢谢你。',
    '你怎么知道我想要这个。',
    '放在手边了，看着就高兴。',
    '挺贴心的，我收下了。',
    '谢谢你呀，我留着了。',
    '你总记得这些，真好。',
    '收到啦，今天心情都好了一点。'
  ];
  /* TA 在卡上回一句的话术：六成预设（GIFT_THX）＋四成主字卡——rpFeedback 同口径，
     字卡池空了回落预设，不会出现空回复。 */
  XZ.giftSay = function (cid) {
    if (Math.random() < 0.6) {
      return XZ.GIFT_THX[Math.floor(Math.random() * XZ.GIFT_THX.length)];
    }
    return XZ.pick('main') || XZ.GIFT_THX[Math.floor(Math.random() * XZ.GIFT_THX.length)];
  };
  /* 卡上补一句：写进 m.gift.reps ＋ 同步落册子（lid 在才落）。 */
  XZ.giftSayOn = function (cid, m) {
    var say = XZ.giftSay(cid);
    m.gift.reps = m.gift.reps || [];
    m.gift.reps.push({ who: 'ta', text: say, t: Date.now() });
    if (m.gift.lid) XZ.giftReply(cid, m.gift.lid, 'ta', say);
    XZ.touch();
    return say;
  };
  /* 我送出的礼物 TA 必领（3~8 秒由发送方 setTimeout 调，回话时人可能已切走，
     所以 cid 是参数不是现场取）。领完掷两枚独立概率：
     60% 在卡上回一句（giftSayOn）＋ 60% 回一件（出一张待我领的卡）。 */
  XZ.giftRespond = function (cid, mid) {
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || m.kind !== 'gift' || m.from !== 'me' || !m.gift) return null;
    if (m.gift.status && m.gift.status !== 'pending') return null;
    m.gift.status = 'received';
    m.gift.claimedAt = Date.now();
    var res = { claimed: true, replied: false, back: null };
    if (m.gift.lid && Math.random() < 0.6) {
      XZ.giftSayOn(cid, m);
      res.replied = true;
    }
    if (Math.random() < 0.6) {
      var back = XZ.GIFT_BACK[Math.floor(Math.random() * XZ.GIFT_BACK.length)];
      var e = XZ.giftAdd(cid, 'in', back.name, back.emoji, back.wish, 0);
      XZ.push('ta', XZ.ta('回你一件——' + back.name + '。', cid), {
        kind: 'gift',
        gift: { lid: e.id, name: back.name, emoji: back.emoji, fen: 0, wish: back.wish,
                ts: Date.now(), status: 'pending', reps: [] }
      }, cid);
      res.back = back.name;
    }
    XZ.touch();
    return res;
  };
  /* 我点 TA 的待领卡：领取后 50% 在 1.2~2 秒后补一句留言（同一话术池）。 */
  XZ.giftClaim = function (cid, mid) {
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || m.kind !== 'gift' || m.from !== 'ta' || !m.gift) return false;
    if (m.gift.status && m.gift.status !== 'pending') return false;
    m.gift.status = 'received';
    m.gift.claimedAt = Date.now();
    XZ.touch();
    if (Math.random() < 0.5) {
      setTimeout(function () {
        if (m.gift.status !== 'received') return;
        XZ.giftSayOn(cid, m);
      }, 1200 + Math.floor(Math.random() * 800));
    }
    return true;
  };
  /* TA 回礼池：心意柜「送一件」（view-profile）与聊天页礼物屋共用一套，
     回礼由 XZ.giftRespond 统一掷：进册子（giftAdd 'in'）＋出一张待我领的礼物卡。 */
  XZ.GIFT_BACK = [
    { name: '手写的小卡', emoji: '💌', wish: '谢谢你呀。' },
    { name: '一杯热可可', emoji: '☕', wish: '天冷，捧着暖暖手。' },
    { name: '一颗糖', emoji: '🍬', wish: '甜的，给你。' },
    { name: '干花书签', emoji: '🌸', wish: '夹在你常翻的那页。' },
    { name: '一小袋橘子', emoji: '🍊', wish: '甜的，给你剥好。' },
    { name: '暖宝宝', emoji: '🔥', wish: '贴上，别冻着。' },
    { name: '拍立得相片', emoji: '📸', wish: '这张给你，我也留了一张。' },
    { name: '一小捧干花', emoji: '🌾', wish: '插在瓶里，能放很久。' },
    { name: '热乎的茶叶蛋', emoji: '🥚', wish: '还是热的，你趁早吃。' }
  ];

  /* ---------- 落盘一个文件（导出字卡、备份都走这里） ---------- */
  XZ.download = function (name, text, mime) {
    try {
      var blob = new Blob([text], { type: (mime || 'application/json') + ';charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 400);
      return true;
    } catch (e) { return false; }
  };

  /* ---------- 只导某一位的聊天记录（2026-11-18）----------
     整份存档导出是给「搬机器」用的；这里给「只要和这一个的对话」：
     TXT 给人读（带谁说的、什么时刻、图片语音红包都标出来），
     JSON 给程序读（原样消息，字段不丢）。两种都是**只读导出**，
     不落库、不改 data，只把 chats[cid] 那一段取出来。 */
  /* 一条消息 → 可读的一行正文（图片/语音/红包/拍一拍这些没有普通文本的，
     照聊天页那几处分支给个人看得懂的标注，不留空行）。 */
  XZ.chatMsgLine = function (cid, m) {
    if (!m) return '';
    var k = m.kind || '';
    /* 群聊（2026-11-21）：TA 的话署发言人（活名优先、快照兜底），不署整群。 */
    var who = m.from === 'system' ? '系统'
      : m.from === 'me' ? (XZ.meName(cid) || '我')
      : (m.sender && XZ.isGroup(cid)) ? (XZ.memberName(cid, m.sender) || XZ.contactName(cid))
      : XZ.contactName(cid);
    var body = '';
    if (k === 'revoke') body = (m.from === 'me' ? '你' : who) + '撤回了一条消息';
    else if (k === 'poke') body = XZ.pokeSay(m.from, m.text, cid,
      (m.pokeWho && XZ.isGroup(cid)) ? XZ.memberName(cid, m.pokeWho) : '');
    else if (k === 'image') {
      /* 图文并发（2026-11-19）：带正文的图消息正文照给，别让那句话在导出里丢掉；
         两张以上报个数。纯图仍是一枚占位。 */
      var tag = m.imgKind === 'sticker' ? '[表情包]' : '[图片]';
      body = (m.text ? m.text + ' ' : '') + tag +
        (Array.isArray(m.imgs) && m.imgs.length > 1 ? ' ×' + m.imgs.length : '');
    }
    else if (k === 'voice') body = '[语音]';
    else if (k === 'sticker') body = '[表情] ' + (m.text || '');
    else if (k === 'rp') body = '[红包] ' + (m.text || '');
    else if (k === 'gift') body = '[礼物] ' + (m.text || '');
    else if (k === 'takeout') body = '[外卖] ' + (m.text || '');
    else if (k === 'ask') body = '[问答] ' + (m.text || '');
    else if (k === 'divine') body = '[占卜] ' + (m.text || '');
    else if (k === 'box') body = '[周边] ' + (m.text || '');
    else if (m.letter) body = '[一封信 · 去信箱读]';
    else {
      body = m.text || '';
      /* 撤过字卡的那条（2026-11-19）：导出的正文只给剩下的卡——
         撤掉的那几张不进这份导出（它们只在屏上的撤件清单里看得到）。 */
      if (Array.isArray(m.cardRetracted) && m.cardRetracted.length) {
        body = XZ.liveTextOf(m) || '（字卡已撤回）';
      }
    }
    var prefix = m.quote ? '（引用 ' + (m.quote.text || '') + '）\n    ' : '';
    var stamp = '[' + XZ.dayLabel(m.t) + ' ' + XZ.hms(m.t) + '] ' + who + '：';
    return stamp + prefix + body;
  };

  XZ.chatExportText = function (cid) {
    var who = cid || XZ.contactId();
    var msgs = ((XZ.data.chats || {})[who] || {}).msgs || [];
    var lines = [
      '序字卡 · 与「' + XZ.contactName(who) + '」的聊天记录',
      '导出于 ' + XZ.dayLabel(Date.now()) + ' ' + XZ.hm(Date.now()) + ' · 共 ' + msgs.length + ' 条',
      '────────────────────'
    ];
    msgs.forEach(function (m) { lines.push(XZ.chatMsgLine(who, m)); });
    return lines.join('\n') + '\n';
  };

  XZ.chatExportJSON = function (cid) {
    var who = cid || XZ.contactId();
    var msgs = ((XZ.data.chats || {})[who] || {}).msgs || [];
    return JSON.stringify({
      app: 'xuzika-chat', version: 1,
      cid: who, name: XZ.contactName(who), exportedAt: Date.now(),
      count: msgs.length, msgs: msgs
    }, null, 2);
  };

  /* ---------- 传讯 ---------- */
  XZ.chat = function (cid) {
    var id = cid || XZ.data.activeChat || 'c0';
    XZ.data.chats = XZ.data.chats || {};
    if (!XZ.data.chats[id]) XZ.data.chats[id] = { id: id, msgs: [] };
    return XZ.data.chats[id];
  };
  /* 第四参 cid：回话要落回「问这句话的那一本」——
     否则等复的时间够长、人已经切到另一位，回话就串到别人的聊天里了。
     群聊自动署名（2026-11-21）：from='ta' 且目标账是群、extra 里没显式给 sender
     ＝就地抽一位成员署上。这一处兜住所有现存的 TA 侧推手（rpAutoTry/giftRespond/
     tsAttach/mediaReply/问答/占卜…），不用每处改；回话链要「一轮同一位」的，
     由调用方显式传 extra.sender，自动署名让路。 */
  XZ.push = function (from, text, extra, cid) {
    var c = XZ.chat(cid);
    var m = Object.assign({ id: XZ.uid('m'), from: from, text: text, t: Date.now() }, extra || {});
    if (from === 'ta' && XZ.isGroup(c.id) && !m.sender) {
      var spk = XZ.pickSpeaker(c.id);
      if (spk) m.sender = spk;
    }
    c.msgs.push(m);
    if (c.msgs.length > 600) c.msgs.splice(0, 200);
    /* 消息音效只认这一处落库口：ta 来消息 / me 发消息各响各的，system 不响。
       sound.js 未加载时静默跳过（脚本顺序保证它在 app 之前，这里纯防御）。 */
    if (XZ.sound && XZ.sound.onPush) XZ.sound.onPush(from);
    return m;
  };

  /* 撤回一条消息：原地改写那一条（from/t/id 留着），载荷全清——
     题卡的补答、红包的处置认的都是消息对象上的载荷，改写后自然找不到。
     两个调用方共用这一口（2026-11-19 抽到 core）：
     · 聊天页长按菜单的「撤回」（只认自己发的，微信口径）；
     · TA 自动撤回（settings.rcProb 掷中后 view-chuanxun 调它撤 TA 刚发的那条）。
     列表画法在页面：kind:'revoke' 落一行「你／TA 撤回了一条消息」（文案渲染时现拼）。
     撤回前留一份「能画出来」的底进 m.recall（2026-11-19，用户口径：TA 撤回的
     可以点开看）——只收气泡级字段，住在新抽屉里，载荷键照样全清，
     题卡补答、红包处置照旧找不到；自己撤回的那份留了也不用，页面不画。 */
  XZ.revokeMsg = function (m) {
    m.recall = {
      kind: m.kind || '',
      text: m.text || '',
      media: m.media || '',
      inline: m.inline || '',
      imgKind: m.imgKind || '',
      dur: m.dur || 0,
      imgs: Array.isArray(m.imgs) ? m.imgs : null,
      quote: m.quote || null
    };
    m.kind = 'revoke';
    m.text = '';
    m.media = ''; m.inline = '';
    ['ask', 'divine', 'rp', 'gift', 'takeout', 'plinv', 'quote', 'sticker', 'imgKind', 'dur', 'letter', 'imgs', 'cardRetracted'].forEach(function (k) {
      delete m[k];
    });
    return m;
  };

  /* ---------- 撤字卡：TA 只撤「某几张卡」（2026-11-19，言字卡 cardRetracted 同口径） ----------
     言字卡／mochi 的撤回不只撤「一整条」：一条回话若是几张字卡拼成的，撤回可以
     只撤其中一两张——气泡留在原地，剩下的卡照拼，撤掉的那几张折进气泡尾部
     一枚「撤回了 N 张字卡」里，点开灰显原文（view-chuanxun 画那枚钮）。
     整条撤回（XZ.revokeMsg）只留给单卡气泡与图/语音这些拆不了卡的形态。

     拆卡口径（XZ.rcSegsOf）照言字卡 _rcCardSegs：拼接口径在 joinCards 一处，
     但老消息只留着一整串拼好的文字、没有「哪几张」的账——所以按分隔猜：
       硬断＝。！？；换行等句末符号（cur += ch 再 push，卡自己带的收句标点跟着上一张走）；
       软断＝空格/逗号，只有「前段≥2 字、前段末字与下一张首字都是字」才断
              （「今天降温了，多穿点」这种卡内逗号会断成两张——与言字卡同一条尺，
               用户口径是「和言字卡一样」，别自作聪明改规则）；
       碎片（≤1 字）并进上一张；断出来不足两张＝当一张，不拆。
     撤过的下标记在 m.cardRetracted（数组），m.text 一个字不动：
     取词口径（引用/复制/导出/通知）一律走 XZ.liveTextOf 剥掉撤过的那几张。 */
  XZ.RC_SEG_HARD = '。！？；\n!?;';
  XZ.rcSegsOf = function (text) {
    var str = String(text == null ? '' : text).trim();
    if (!str) return [];
    function isWord(ch) { return /[\u4e00-\u9fffA-Za-z0-9]/.test(ch); }
    var out = [], cur = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (XZ.RC_SEG_HARD.indexOf(ch) >= 0) {
        cur += ch;
        if (cur.trim()) out.push(cur.trim());
        cur = '';
        continue;
      }
      if (ch === ' ' || ch === '，' || ch === ',') {
        var seg = cur.trim();
        var nextStart = str.slice(i + 1).replace(/^\s+/, '')[0] || '';
        var segEnd = seg[seg.length - 1] || '';
        var canSplit = seg.length >= 2 && isWord(segEnd) && isWord(nextStart);
        if (canSplit) { if (seg) out.push(seg); cur = ''; }
        else cur += ch;
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    var filtered = [];
    out.forEach(function (s) {
      if (s.length <= 1 && filtered.length) filtered[filtered.length - 1] += ' ' + s;
      else filtered.push(s);
    });
    if (filtered.length < 2) return [str];
    return filtered;
  };
  /* 这条消息「还活着」的正文：m.text 剥掉撤过下标的那几张（join ' '，与言字卡
     msgLiveText 同款——原串里的拼接口径不再复原，只把剩下的卡摆出来）。
     全撤光了返回 ''；没撤过返回 m.text 原文。 */
  XZ.liveTextOf = function (m) {
    if (!m || typeof m.text !== 'string') return '';
    if (!Array.isArray(m.cardRetracted) || !m.cardRetracted.length) return m.text;
    var segs = XZ.rcSegsOf(m.text);
    var live = segs.filter(function (s, i) { return m.cardRetracted.indexOf(i) < 0; });
    return live.length ? live.join(' ') : '';
  };
  /* 撤掉这条消息里的 1~3 张卡（剩余里均匀抽，至多三张），下标并进 m.cardRetracted。
     返回这一下撤掉了几张；0＝拆不了卡（不足两张/全撤光了/正文是图片地址），
     调用方据此退回整条撤回（XZ.revokeMsg）。 */
  XZ.revokeCards = function (m) {
    if (!m || typeof m.text !== 'string' || !m.text) return 0;
    if (/^(data:|idb:|https?:)/i.test(m.text.trim())) return 0;
    var segs = XZ.rcSegsOf(m.text);
    if (segs.length < 2) return 0;
    var gone = Array.isArray(m.cardRetracted) ? m.cardRetracted.slice() : [];
    var remain = [];
    for (var i = 0; i < segs.length; i++) if (gone.indexOf(i) < 0) remain.push(i);
    if (!remain.length) return 0;
    var k = Math.min(remain.length, 1 + Math.floor(Math.random() * Math.min(remain.length, 3)));
    var picked = [];
    for (var r = 0; r < k; r++) picked.push(remain.splice(Math.floor(Math.random() * remain.length), 1)[0]);
    m.cardRetracted = gone.concat(picked).sort(function (a, b) { return a - b; });
    return picked.length;
  };

  /* ---------- 红包（照 mochi 的发红包设计） ----------
     余额**按人一本**：settings.rpWalletByCid[cid] = { my, ta }，单位分；
     面板、卡片、TA 自动红包、盲盒、礼物屋、存款页全走这几枚，传同一个 cid。
     老档没有 rpWalletByCid（原来只有全局一本 settings.rpWallet）→ 首次读时当场分家：
     每位联系人各拿一本 100 万元起账，互不串；全局那本只留作老档兼容不再动。
     cid 省略＝当前聊天，兼容没有聊天上下文的老调用。 */
  XZ.RP_EXPIRY_MS = 24 * 60 * 60 * 1000;
  XZ.RP_WALLET_INIT = 100000000; /* 出厂 100 万元，单位分 */
  XZ.rpWallet = function (cid) {
    var s = XZ.data.settings;
    if (!s.rpWalletByCid || typeof s.rpWalletByCid !== 'object') s.rpWalletByCid = {};
    var c = cid || XZ.contactId();
    var w = s.rpWalletByCid[c];
    if (!w || typeof w !== 'object') {
      w = s.rpWalletByCid[c] = { my: XZ.RP_WALLET_INIT, ta: XZ.RP_WALLET_INIT };
    }
    if (typeof w.my !== 'number' || !isFinite(w.my)) w.my = XZ.RP_WALLET_INIT;
    if (typeof w.ta !== 'number' || !isFinite(w.ta)) w.ta = XZ.RP_WALLET_INIT;
    return w;
  };
  /* side: 'my' | 'ta'；fen 可负（发红包＝扣，领取/退回/过期＝加）。cid 省略＝当前聊天。 */
  XZ.rpWalletAdd = function (side, fen, cid) {
    var w = XZ.rpWallet(cid);
    if (side === 'ta') w.ta += fen; else w.my += fen;
    return w;
  };
  /* 分 → 「520 元」。全站只有这一个格式口，别在页面里再写一遍 toFixed。
     rpNum 只给「数」——卡上金额要把「¥／元」分开排（数字一档、单位一档），
     所以拆出这一口；两处共用同一个 toFixed，不各写一遍。 */
  XZ.rpNum = function (fen) {
    return String(parseFloat((Math.round(fen || 0) / 100).toFixed(2)));
  };
  /* 卡面金额：钱要带两位（5.20 而不是 5.2）——红包卡上那是金额，不是计数。
     ⚠ 别拿 rpNum 顶上：它给的是「数」，面板 chips 与余额行都只要 520 这种写法，
       两处口径不同，各有各的用处。 */
  XZ.rpFixed = function (fen) {
    return (Math.round(fen || 0) / 100).toFixed(2);
  };
  XZ.rpFen = function (fen) {
    return XZ.rpNum(fen) + ' 元';
  };
  /* TA 自动发红包的两个旋钮。老档没键＝出厂 4% / 每天 5 次。 */
  XZ.rpAutoCfg = function () {
    var a = XZ.data.settings.rpAuto;
    if (!a || typeof a !== 'object') { a = { pct: 4, daily: 5 }; XZ.data.settings.rpAuto = a; }
    if (typeof a.pct !== 'number' || !isFinite(a.pct) || a.pct < 0) a.pct = 4;
    if (a.pct > 100) a.pct = 100;
    if (typeof a.daily !== 'number' || !isFinite(a.daily) || a.daily < 0) a.daily = 5;
    return a;
  };
  /* 自动红包当日计数：本地日期键，跨天翻篇（UTC 口径会把凌晨记到前一天，mochi #1256 同一条课）。 */
  XZ.rpDaily = function () {
    var d = XZ.data.settings.rpDay;
    if (!d || typeof d !== 'object') { d = { day: '', n: 0 }; XZ.data.settings.rpDay = d; }
    var now = new Date();
    var day = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    if (d.day !== day) { d.day = day; d.n = 0; }
    if (typeof d.n !== 'number' || !isFinite(d.n) || d.n < 0) d.n = 0;
    return d;
  };
  /* ---------- 红包封面册（2026-11-21）：我发/TA 发各一本，可批量存，发时随机取 ----------
     字节在 IDB（键 rpc-<side>-<uid>），settings.rpCovers 只存键名清单；
     两侧互不串用：我发从 out 抽，TA 发（含自动红包）从 in 抽。
     老档单张 rp-cover-<side> 不删：老消息的 cover:1 仍靠它显示，
     设置背面第一次打开时收编进新册，之后才进随机池。 */
  XZ.rpCoverKeys = function (side) {
    var s = XZ.data.settings;
    if (!s.rpCovers || typeof s.rpCovers !== 'object') s.rpCovers = {};
    var k = side === 'in' ? 'in' : 'out';
    if (!Array.isArray(s.rpCovers[k])) s.rpCovers[k] = [];
    return s.rpCovers[k];
  };
  XZ.rpCoverNewKey = function (side) {
    return 'rpc-' + (side === 'in' ? 'in' : 'out') + '-' +
      Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };
  XZ.rpCoverAdd = function (side, key) {
    if (!key) return false;
    var a = XZ.rpCoverKeys(side);
    if (a.indexOf(key) >= 0) return false;
    a.push(key);
    XZ.touch();
    return true;
  };
  /* 只从清单里摘掉；字节由调用方删（老档那张收编来的 rp-cover-* 也一样）。 */
  XZ.rpCoverRemove = function (side, key) {
    var a = XZ.rpCoverKeys(side), i = a.indexOf(key);
    if (i < 0) return false;
    a.splice(i, 1);
    XZ.touch();
    return true;
  };
  XZ.rpCoverPick = function (side) {
    var a = XZ.rpCoverKeys(side).filter(function (k) { return typeof k === 'string' && !!k; });
    return a.length ? a[Math.floor(Math.random() * a.length)] : '';
  };
  /* 一次性收编老封面：只在设置背面打开时跑，键有字节才收，空壳不进册。 */
  XZ.rpCoverMigrate = function () {
    var s = XZ.data.settings;
    if (s.rpCoversMigrated) return Promise.resolve(false);
    s.rpCoversMigrated = true;
    return Promise.all(['out', 'in'].map(function (side) {
      var old = 'rp-cover-' + side;
      return XZ.idbGet(old).then(function (u) {
        if (u) XZ.rpCoverAdd(side, old);
      }).catch(function () {});
    })).then(function () { XZ.touch(); return true; });
  };
  /* ---------- 礼物屋（2026-11-18 参考心意集市，分类与文案按本站重设） ----------
     出厂商品库一份，**代码即库**——不做自定义商品/导入导出那套重活。
     目录走**生活感**：都是过日子的小件（早饭、烤红薯、剥好的橘子、留一盏灯），
     不照搬 mochi 的玫瑰/戒指/星空那套礼品行货——礼物屋送的是日常，不是仪式。
     分类 12 种（2026-11-22 扩，见下面那段新注释），各带一枚小图标（GIFT_CAT_ICON）；
     **没有「全部」**——打开默认第一类，礼物屋不是仓库，进了就是来挑的。
     留言 wish 是「说给对方听的原话」：像平时发消息那样说整句人话——
     有主语、有来由、有称呼，别写成顺口溜式的短标语（2026-11-18 用户定的口径）；
     全部本站原创，别拿 mochi 那套句子回来。
     价格存**分**（fen），都是几块钱到百来块的量级；0 元＝不要钱的心意
     （温水、留一盏灯这类），卡上写「心意」。
     余额与红包共用同一本账（settings.rpWallet），全站统一叫「余额」。
     想加商品改这份表，不造后台。 */
  /* ---------- 礼物屋（2026-11-18 参考心意集市，分类与文案按本站重设） ----------
     出厂商品库一份，**代码即库**——不做自定义商品/导入导出那套重活。
     目录走「**生活感 ＋ 讲究**」：认真过日子的人才会买的东西——
     新鲜的吃食、有质感的器物（羊绒围巾、香薰蜡烛）、有分寸的陪伴（读一段书、挑歌单）。
     ⚠ 不收零食铺土味（辣条/薯片/炸鸡这类），也不照搬 mochi 的玫瑰/戒指/星空
     ——礼物屋送的是日常里那点讲究，不是仪式也不是段子（2026-11-18 用户定的口径）。
     分类 12 种（原七类 + 睡眠/照顾/书房/花草/运动，2026-11-22 扩），各带一枚小图标（GIFT_CAT_ICON）。⚠ **生活日常打头，吃食挪后**
     （日常/出门/陪伴 → 吃饭/喝的/茶点/水果）：2026-11-19 用户「礼物怎么只有吃的，
     我要生活上日常的」——原先四类吃食排在前面、默认还落在「吃饭」，一开满眼全是食物。
     现在打开默认第一类「日常」，先见生活日用。
     **没有「全部」**——打开默认第一类，礼物屋不是仓库，进了就是来挑的。
     留言 wish 是「说给对方听的原话」：像平时发消息那样说整句人话——
     自然、有来由（「路过看到栗子出锅了，买了袋」），别写成短标语，也别油腻；
     全部本站原创，别拿 mochi 那套句子回来。
     价格存**分**（fen），几块钱到百来块的量级；0 元＝不要钱的心意，卡上写「心意」。
     余额与红包共用同一本账（settings.rpWallet），全站统一叫「余额」。
     想加商品改这份表，不造后台。 */
  /* 12 类（2026-11-22 扩）：原七类相对顺序不动、日常仍打头；
     新收的五类都是过日子里的分段——睡眠/照顾/书房/花草是屋里的事，运动是出门那一路的。
     ⚠ 别把「全部」加回来，也别把吃食挪到生活类前面。 */
  XZ.GIFT_CATS = ['日常', '睡眠', '照顾', '书房', '花草', '出门', '运动', '陪伴', '吃饭', '喝的', '茶点', '水果'];
  XZ.GIFT_CAT_ICON = {
    日常: '🧦', 睡眠: '🛌', 照顾: '🩺', 书房: '📖', 花草: '🌿', 出门: '🎬',
    运动: '🏃', 陪伴: '🌙', 吃饭: '🍚', 喝的: '🥛', 茶点: '🍪', 水果: '🍓'
  };
  XZ.GIFTS = [
    /* --- 吃饭 --- */
    { id: 'g_breakfast', name: '早饭',     emoji: '🥐', fen: 800,   cat: '吃饭', wish: '给你带了早饭，趁热吃' },
    { id: 'g_noodle',    name: '一碗面',   emoji: '🍜', fen: 1500,  cat: '吃饭', wish: '中午别吃泡面了，去吃碗面' },
    { id: 'g_dumpling',  name: '饺子',     emoji: '🥟', fen: 1800,  cat: '吃饭', wish: '我买了饺子，给你留了一份' },
    { id: 'g_congee',    name: '白粥',     emoji: '🥣', fen: 600,   cat: '吃饭', wish: '早上熬的白粥，配了小菜' },
    { id: 'g_sandwich',  name: '三明治',   emoji: '🥪', fen: 1500,  cat: '吃饭', wish: '赶时间就拿这个路上吃' },
    { id: 'g_fish',      name: '烤鱼',     emoji: '🐟', fen: 7800,  cat: '吃饭', wish: '周五晚上去吃烤鱼吧，微辣' },
    { id: 'g_cake',      name: '蛋糕',     emoji: '🍰', fen: 3200,  cat: '吃饭', wish: '给你留了块蛋糕，配茶正好' },
    { id: 'g_hotpot',    name: '火锅',     emoji: '🍲', fen: 9800,  cat: '吃饭', wish: '周末去吃火锅吧，你挑锅底' },
    { id: 'g_soup',      name: '一盅热汤', emoji: '🥘', fen: 1580,  cat: '吃饭', wish: '小火炖了一下午的汤，先给你盛一碗' },
    { id: 'g_bento',     name: '便当',     emoji: '🍱', fen: 1980,  cat: '吃饭', wish: '给你装了便当，菜是照你口味挑的' },
    { id: 'g_egg',       name: '溏心蛋',   emoji: '🥚', fen: 300,   cat: '吃饭', wish: '煮了几个溏心蛋，正好当早饭的小菜' },
    { id: 'g_sushi',     name: '寿司',     emoji: '🍣', fen: 4200,  cat: '吃饭', wish: '路过那家寿司店，给你带了一盒' },
    { id: 'g_friedrice', name: '蛋炒饭',   emoji: '🍚', fen: 500,   cat: '吃饭', wish: '今晚不想做饭了，我炒了蛋炒饭，给你留一半' },
    { id: 'g_claypot',   name: '煲仔饭',   emoji: '🫕', fen: 2200,  cat: '吃饭', wish: '煲仔饭要趁热，锅巴那层给你留着' },
    { id: 'g_jianbing',  name: '煎饼果子', emoji: '🥙', fen: 800,   cat: '吃饭', wish: '早上路过那家煎饼摊，加了双蛋给你带一套' },
    { id: 'g_homedish',  name: '一桌家常菜', emoji: '🍽️', fen: 6800, cat: '吃饭', wish: '周末做了一桌菜，都是你爱吃的，回来吃' },
    { id: 'g_congee2',   name: '皮蛋瘦肉粥', emoji: '🥣', fen: 1200, cat: '吃饭', wish: '早上熬了锅皮蛋瘦肉粥，给你装了一保温杯' },
    { id: 'g_steak',     name: '一小块牛排', emoji: '🥩', fen: 8800, cat: '吃饭', wish: '买了块牛排，周末煎给你吃，别煎太熟' },
    { id: 'g_salad',     name: '一份沙拉',   emoji: '🥗', fen: 2200, cat: '吃饭', wish: '中午吃清爽点，我给你拌了份沙拉' },
    { id: 'g_pizza',     name: '一张披萨',   emoji: '🍕', fen: 4800, cat: '吃饭', wish: '那家披萨店新开了，给你订了一张，趁热吃' },
    { id: 'g_riceball',  name: '饭团',       emoji: '🍙', fen: 600,  cat: '吃饭', wish: '捏了个饭团，里面放了你爱吃的梅干' },
    { id: 'g_seafood',   name: '一顿海鲜',   emoji: '🦐', fen: 9800, cat: '吃饭', wish: '海鲜市场刚开市，买了点虾，晚上做给你吃' },
    { id: 'g_curry',     name: '一份咖喱',   emoji: '🍛', fen: 2400, cat: '吃饭', wish: '炖了锅咖喱，给你单独装了一份，拌饭正好' },
    { id: 'g_local',     name: '家乡小馆',   emoji: '🏮', fen: 3600, cat: '吃饭', wish: '路过你老家那家小馆，给你带了一份，尝尝正宗不正宗' },
    { id: 'g_noodle2',   name: '一碗阳春面', emoji: '🍜', fen: 1200, cat: '吃饭', wish: '天冷，给你煮碗阳春面，汤底我熬了半天' },
    { id: 'g_teatime',   name: '一顿早茶',   emoji: '🥟', fen: 5800, cat: '吃饭', wish: '周末去喝早茶吧，虾饺烧卖我替你点好了' },
    /* --- 喝的 --- */
    { id: 'g_milk',      name: '热牛奶',   emoji: '🥛', fen: 500,   cat: '喝的', wish: '睡前喝杯热牛奶，好入睡' },
    { id: 'g_coffee',    name: '咖啡',     emoji: '☕', fen: 1200,  cat: '喝的', wish: '看你困了，下午的咖啡我请' },
    { id: 'g_water',     name: '温水',     emoji: '💧', fen: 0,     cat: '喝的', wish: '别总喝冰的，喝点温水' },
    { id: 'g_lemon',     name: '柠檬水',   emoji: '🍋', fen: 600,   cat: '喝的', wish: '给你泡了柠檬水，放在桌上了' },
    { id: 'g_juice',     name: '果汁',     emoji: '🧃', fen: 880,   cat: '喝的', wish: '刚榨的橙汁，给你倒了一杯' },
    { id: 'g_honey',     name: '蜂蜜水',   emoji: '🍯', fen: 500,   cat: '喝的', wish: '嗓子不舒服就冲杯蜂蜜水' },
    { id: 'g_plum',      name: '酸梅汤',   emoji: '🥤', fen: 660,   cat: '喝的', wish: '自己熬的酸梅汤，冰好了' },
    { id: 'g_tea',       name: '好茶',     emoji: '🫖', fen: 1600,  cat: '喝的', wish: '新买的龙井到了，给你留一罐' },
    { id: 'g_milktea',   name: '奶茶',     emoji: '🧋', fen: 990,   cat: '喝的', wish: '三分糖去冰，你的口味我记得' },
    { id: 'g_ricewine',  name: '桂花米酒', emoji: '🍶', fen: 880,   cat: '喝的', wish: '温了一小壶桂花米酒，睡前喝一点点' },
    { id: 'g_sparkle',   name: '气泡水',   emoji: '🫧', fen: 660,   cat: '喝的', wish: '冰了瓶气泡水，吃腻了喝口这个' },
    { id: 'g_redwine',   name: '半杯红酒', emoji: '🍷', fen: 2800,  cat: '喝的', wish: '开了一瓶红酒，给你倒了半杯' },
    { id: 'g_ginger',    name: '一杯姜茶', emoji: '🍵', fen: 300,   cat: '喝的', wish: '受凉了就趁热喝，我给你加了红糖' },
    { id: 'g_mungbean',  name: '绿豆汤',   emoji: '🧊', fen: 0,     cat: '喝的', wish: '夏天熬了绿豆汤，冰了一碗给你' },
    { id: 'g_cocoa',     name: '热可可',   emoji: '🍫', fen: 500,   cat: '喝的', wish: '睡前给你冲了杯热可可，甜一点也没关系' },
    { id: 'g_cornjuice', name: '现榨玉米汁', emoji: '🌽', fen: 880, cat: '喝的', wish: '饭馆那种现榨的玉米汁，给你带了一杯' },
    { id: 'g_soy',       name: '现磨豆浆',   emoji: '🥛', fen: 500,  cat: '喝的', wish: '楼下那家现磨的豆浆，给你带了一杯，没加糖' },
    { id: 'g_tea2',      name: '一壶熟普',   emoji: '🫖', fen: 3200, cat: '喝的', wish: '天凉喝点熟普，我给你泡了一壶，暖胃' },
    { id: 'g_cocomilk',  name: '一杯椰奶',   emoji: '🥥', fen: 880,  cat: '喝的', wish: '买了瓶椰奶，冰过了，你不是说爱喝这个' },
    { id: 'g_barley',    name: '大麦茶',     emoji: '🍵', fen: 380,  cat: '喝的', wish: '吃撑了就喝点大麦茶，我给你泡了一壶' },
    { id: 'g_yakult',    name: '乳酸菌',     emoji: '🧃', fen: 660,  cat: '喝的', wish: '超市那种小瓶乳酸菌，给你买了两排' },
    { id: 'g_wine2',     name: '一杯温黄酒', emoji: '🍶', fen: 1800, cat: '喝的', wish: '温了杯黄酒，天冷喝一点点，别贪杯' },
    { id: 'g_smoothie',  name: '一杯果昔',   emoji: '🥤', fen: 1280, cat: '喝的', wish: '用草莓和香蕉打了杯果昔，给你也打了一杯' },
    { id: 'g_jasmine',   name: '茉莉花茶',   emoji: '🌸', fen: 1600, cat: '喝的', wish: '新到的茉莉花茶，给你装了一小罐，很香' },
    { id: 'g_hotwater',  name: '一杯热水',   emoji: '♨️', fen: 0,    cat: '喝的', wish: '先喝口热的，别的事都缓一缓' },
    { id: 'g_beer',      name: '一瓶精酿',   emoji: '🍺', fen: 1800, cat: '喝的', wish: '买了瓶精酿，今晚配着夜宵喝一点' },
    /* --- 茶点 --- */
    { id: 'g_chestnut',  name: '糖炒栗子', emoji: '🌰', fen: 990,   cat: '茶点', wish: '路过看到栗子出锅了，买了袋' },
    { id: 'g_yam',       name: '烤红薯',   emoji: '🍠', fen: 700,   cat: '茶点', wish: '天冷，买个烤红薯暖暖手' },
    { id: 'g_haw',       name: '冰糖葫芦', emoji: '🍡', fen: 600,   cat: '茶点', wish: '看到糖葫芦就想起你了，买一串' },
    { id: 'g_cookie',    name: '曲奇',     emoji: '🍪', fen: 1280,  cat: '茶点', wish: '买了盒曲奇，下午配咖啡吃' },
    { id: 'g_choc',      name: '黑巧',     emoji: '🍫', fen: 1980,  cat: '茶点', wish: '这黑巧不错，你慢慢吃' },
    { id: 'g_nuts',      name: '每日坚果', emoji: '🥜', fen: 2600,  cat: '茶点', wish: '下午饿了就吃一包坚果' },
    { id: 'g_berry2',    name: '话梅',     emoji: '🍬', fen: 480,   cat: '茶点', wish: '给你带了话梅，嗓子不舒服就吃' },
    { id: 'g_pastry',    name: '桃酥',     emoji: '🥮', fen: 980,   cat: '茶点', wish: '刚出炉的桃酥，给你带了两个' },
    { id: 'g_pudding',   name: '布丁',     emoji: '🍮', fen: 780,   cat: '茶点', wish: '甜品店的布丁，给你留了一个' },
    { id: 'g_bread',     name: '现烤面包', emoji: '🍞', fen: 1280,  cat: '茶点', wish: '下班路过面包店，这个还是热的' },
    { id: 'g_osman',     name: '桂花糕',   emoji: '🍘', fen: 660,   cat: '茶点', wish: '老字号的桂花糕，配茶正好' },
    { id: 'g_malt',      name: '麦芽糖',   emoji: '🍭', fen: 300,   cat: '茶点', wish: '看到小时候那种麦芽糖，给你捎了一支' },
    { id: 'g_flowercake',name: '鲜花饼',   emoji: '🌸', fen: 1280,  cat: '茶点', wish: '云南捎来的鲜花饼，一盒给你留了一半' },
    { id: 'g_lotus',     name: '桂花糖藕', emoji: '🪷', fen: 1580,  cat: '茶点', wish: '桂花糖藕炖得软软的，给你留了两块' },
    { id: 'g_eggtart',   name: '蛋挞',     emoji: '🥧', fen: 600,   cat: '茶点', wish: '刚出炉的蛋挞，一盒六个，给你留了四个' },
    { id: 'g_cheese',    name: '半熟芝士', emoji: '🧀', fen: 1680,  cat: '茶点', wish: '甜品店的半熟芝士在冷藏着，饭后吃一块' },
    { id: 'g_mooncake',  name: '一小块月饼', emoji: '🥮', fen: 1280, cat: '茶点', wish: '中秋那块莲蓉月饼一直给你留着，甜而不腻' },
    { id: 'g_walnut',    name: '手剥核桃', emoji: '🌰', fen: 1980,  cat: '茶点', wish: '买了些薄皮核桃，你闲着的时候剥着吃' },
    { id: 'g_dates',     name: '红枣夹核桃', emoji: '🫒', fen: 1680, cat: '茶点', wish: '红枣夹核桃，给你抓了一把，下午垫垫' },
    { id: 'g_taro',      name: '芋泥酥',   emoji: '🍠', fen: 980,   cat: '茶点', wish: '那家芋泥酥刚出炉，给你带了两个' },
    { id: 'g_jelly',     name: '一份果冻', emoji: '🍮', fen: 480,   cat: '茶点', wish: '果冻买一送一，分你一半，已经冰上了' },
    { id: 'g_puff',      name: '泡芙',     emoji: '🍦', fen: 1200,  cat: '茶点', wish: '新开了家泡芙店，给你买了四个，奶油不甜' },
    { id: 'g_sesame',    name: '芝麻糖',   emoji: '🍬', fen: 600,   cat: '茶点', wish: '小时候那种芝麻糖，给你捎了一包' },
    { id: 'g_potato',    name: '烤土豆',   emoji: '🥔', fen: 500,   cat: '茶点', wish: '路边烤土豆摊，给你加了你爱吃的孜然' },
    { id: 'g_lotusseed', name: '莲子羹',   emoji: '🫘', fen: 1280,  cat: '茶点', wish: '炖了碗莲子羹，放凉了，给你冰在冰箱里' },
    { id: 'g_pistachio', name: '开心果',   emoji: '🥜', fen: 2600,  cat: '茶点', wish: '这袋开心果颗粒挺饱满，给你留了一半' },
    /* --- 水果 --- */
    { id: 'g_apple',     name: '苹果',     emoji: '🍎', fen: 660,   cat: '水果', wish: '苹果洗好了，放在你手边' },
    { id: 'g_orange',    name: '橘子',     emoji: '🍊', fen: 990,   cat: '水果', wish: '给你剥了橘子，白丝都撕了' },
    { id: 'g_melon',     name: '西瓜',     emoji: '🍉', fen: 2500,  cat: '水果', wish: '西瓜切好了，中间那块给你' },
    { id: 'g_grape',     name: '葡萄',     emoji: '🍇', fen: 1390,  cat: '水果', wish: '葡萄洗好了，在冰箱里冰着' },
    { id: 'g_straw',     name: '草莓',     emoji: '🍓', fen: 1980,  cat: '水果', wish: '刚上市的草莓，买了盒给你' },
    { id: 'g_cherry',    name: '樱桃',     emoji: '🍒', fen: 3980,  cat: '水果', wish: '樱桃挺甜的，给你称了一点' },
    { id: 'g_pear',      name: '梨',       emoji: '🍐', fen: 880,   cat: '水果', wish: '嗓子干就吃个梨，我洗好了' },
    { id: 'g_mango',     name: '芒果',     emoji: '🥭', fen: 1680,  cat: '水果', wish: '芒果切好了，快来吃' },
    { id: 'g_kiwi',      name: '猕猴桃',   emoji: '🥝', fen: 990,   cat: '水果', wish: '猕猴桃放软了正好吃，给你留了两个' },
    { id: 'g_peach',     name: '水蜜桃',   emoji: '🍑', fen: 1580,  cat: '水果', wish: '水蜜桃挑了两个软的，一咬全是汁' },
    { id: 'g_hami',      name: '哈密瓜',   emoji: '🍈', fen: 1280,  cat: '水果', wish: '哈密瓜切好了，甜的那半给你' },
    { id: 'g_banana',    name: '香蕉',     emoji: '🍌', fen: 360,   cat: '水果', wish: '香蕉放你桌上了，早上记得吃一个' },
    { id: 'g_blueberry', name: '蓝莓',     emoji: '🫐', fen: 1980,  cat: '水果', wish: '蓝莓洗好了，抓一把当零嘴' },
    { id: 'g_coconut',   name: '开好的椰子', emoji: '🥥', fen: 660, cat: '水果', wish: '椰子给你开了口，插好吸管了' },
    { id: 'g_peachcan',  name: '黄桃罐头', emoji: '🥫', fen: 990,   cat: '水果', wish: '小时候感冒才能吃的那种黄桃罐头，给你开了一罐' },
    { id: 'g_fruitcut',  name: '一盘果切', emoji: '🥗', fen: 1580,  cat: '水果', wish: '切了一盘水果，块大的都给你' },
    { id: 'g_persimmon', name: '柿子',     emoji: '🍊', fen: 880,   cat: '水果', wish: '柿子熟透了，是软的那种，给你留了两个' },
    { id: 'g_pomegranate',name:'石榴',     emoji: '🍎', fen: 1580,  cat: '水果', wish: '石榴剥好了，一盒籽都给你，不用自己动手' },
    { id: 'g_lychee',    name: '荔枝',     emoji: '🍒', fen: 2800,  cat: '水果', wish: '荔枝正当季，给你称了一斤，挺甜的' },
    { id: 'g_longan',    name: '桂圆',     emoji: '🫐', fen: 1680,  cat: '水果', wish: '桂圆新鲜下来了，剥了一碗给你' },
    { id: 'g_watermelon2',name:'半个冰西瓜',emoji:'🍉', fen: 1200,  cat: '水果', wish: '西瓜刚从冰箱拿出来，中间那半是你的' },
    { id: 'g_plum2',     name: '紫李子',   emoji: '🫐', fen: 990,   cat: '水果', wish: '李子挑了几个软的，你上次说爱吃酸一点的' },
    { id: 'g_fig',       name: '无花果',   emoji: '🍈', fen: 2200,  cat: '水果', wish: '无花果熟了，掰开全是蜜，给你带了一盒' },
    { id: 'g_pineapple', name: '菠萝',     emoji: '🍍', fen: 1280,  cat: '水果', wish: '菠萝削好切块了，盐水泡过，不扎嘴' },
    { id: 'g_cherries',  name: '一盒车厘子',emoji:'🍒', fen: 3980,  cat: '水果', wish: '车厘子挑了大颗的，给你装了一盒，慢慢吃' },
    { id: 'g_sugarcane', name: '削好的甘蔗',emoji:'🎋', fen: 880,   cat: '水果', wish: '甘蔗削好皮切段了，嚼着甜，给你带了一把' },
    /* --- 日常 --- */
    { id: 'g_umb',       name: '一把伞',   emoji: '☂️', fen: 2990,  cat: '日常', wish: '明天有雨，伞我放你包里了' },
    { id: 'g_scarf',     name: '羊绒围巾', emoji: '🧣', fen: 9900,  cat: '日常', wish: '降温了，这个围巾你围上' },
    { id: 'g_glove',     name: '手套',     emoji: '🧤', fen: 2800,  cat: '日常', wish: '买了加绒的手套，骑车别冻手' },
    { id: 'g_lotion',    name: '护手霜',   emoji: '🧴', fen: 2600,  cat: '日常', wish: '冬天手容易干，记得擦护手霜' },
    { id: 'g_candle',    name: '香薰蜡烛', emoji: '🕯️', fen: 5800,  cat: '日常', wish: '睡前点上这个，屋里会香一些' },
    { id: 'g_humid',     name: '加湿器',   emoji: '💨', fen: 3200,  cat: '日常', wish: '屋里太干了，开着加湿器睡' },
    { id: 'g_hotbag',    name: '热水袋',   emoji: '♨️', fen: 1200,  cat: '日常', wish: '灌好热水袋了，被窝不会凉了' },
    { id: 'g_bandaid',   name: '创可贴',   emoji: '🩹', fen: 350,   cat: '日常', wish: '创可贴放你桌上了，磕到能用' },
    { id: 'g_plant',     name: '一小盆绿植', emoji: '🪴', fen: 1580, cat: '日常', wish: '给你桌上挑了盆小绿萝，看着心情好' },
    { id: 'g_teddy',     name: '小熊',     emoji: '🧸', fen: 6600,  cat: '日常', wish: '看到一只小熊很像你，就抱回来了' },
    { id: 'g_vit',       name: '维C',      emoji: '💊', fen: 880,   cat: '日常', wish: '换季容易感冒，维C放你桌上了' },
    { id: 'g_sunq',      name: '晒过的被子', emoji: '🛏️', fen: 0,   cat: '日常', wish: '今天太阳好，被子晒过了，今晚睡得香' },
    { id: 'g_nightlight',name: '小夜灯',   emoji: '💡', fen: 2600,  cat: '日常', wish: '起夜别开大灯，床头给你留了盏小夜灯' },
    { id: 'g_bouquet',   name: '一小束花', emoji: '💐', fen: 3900,  cat: '日常', wish: '路过花店顺手买的一小束，插你桌上那个瓶里' },
    { id: 'g_toothbrush',name: '软毛牙刷', emoji: '🪥', fen: 480,   cat: '日常', wish: '牙刷该换了，软毛的给你买了两支' },
    { id: 'g_slippers',  name: '居家拖鞋', emoji: '🩴', fen: 3600,  cat: '日常', wish: '居家拖鞋给你换了双新的，软底的' },
    { id: 'g_earmuff',   name: '毛绒耳罩', emoji: '🎧', fen: 1680,  cat: '日常', wish: '天冷耳朵冻得慌，给你买了副毛绒耳罩' },
    { id: 'g_thermal',   name: '保暖内衣', emoji: '🧥', fen: 6800,  cat: '日常', wish: '要降温了，给你买了套保暖的，贴身穿' },
    { id: 'g_silkscarf', name: '一条丝巾', emoji: '🧣', fen: 3800,  cat: '日常', wish: '丝巾很衬你，给你挑了条素净的' },
    { id: 'g_bookmark',  name: '一枚书签', emoji: '🔖', fen: 280,   cat: '日常', wish: '看到个木质书签，上头刻了句你爱听的话' },
    { id: 'g_notebook',  name: '一本空白本',emoji:'📓', fen: 1800,  cat: '日常', wish: '给你买了本空白的，想到什么就往上写' },
    { id: 'g_pen',       name: '一支顺滑的笔',emoji:'🖊️',fen:1200, cat: '日常', wish: '这支笔写起来很顺，给你也买了一支' },
    { id: 'g_mug',       name: '一只厚马克杯',emoji:'☕',fen:2200, cat: '日常', wish: '这杯子厚实，早上捧着暖手，给你挑了一只' },
    { id: 'g_earplug',   name: '一副软耳塞',emoji:'🎧', fen: 380,   cat: '日常', wish: '你睡眠浅，买了副软耳塞，今晚试试' },
    { id: 'g_lipbalm',   name: '润唇膏',   emoji: '💄', fen: 680,   cat: '日常', wish: '风大嘴唇容易裂，润唇膏放你包里了' },
    { id: 'g_handwarm',  name: '暖手宝',   emoji: '🔥', fen: 1580,  cat: '日常', wish: '这个暖手宝能握一晚上，给你充好电了' },
    /* --- 日常·器物（2026-11-19 用户「要生活上日常的」补：过日子用得上的东西，不是吃食） --- */
    { id: 'g_pillow',    name: '乳胶枕',   emoji: '🛌', fen: 12800, cat: '日常', wish: '枕头塌了，给你换个乳胶的，脖子会舒服些' },
    { id: 'g_eyemask',   name: '真丝眼罩', emoji: '😴', fen: 1980,  cat: '日常', wish: '买了副真丝眼罩，遮光，午休能睡踏实' },
    { id: 'g_steameye',  name: '蒸汽眼罩', emoji: '👁️', fen: 1280,  cat: '日常', wish: '看屏幕久了眼睛累，给你备了几片蒸汽眼罩' },
    { id: 'g_towel',     name: '纯棉毛巾', emoji: '🧻', fen: 1580,  cat: '日常', wish: '换了条纯棉毛巾给你，吸水，也不掉毛' },
    { id: 'g_bathrobe',  name: '一件浴袍', emoji: '🧥', fen: 12800, cat: '日常', wish: '买件浴袍放你那，洗完澡裹着，别着凉' },
    { id: 'g_soap',      name: '一块香皂', emoji: '🧼', fen: 880,   cat: '日常', wish: '挑了块味道淡的香皂，放你洗手台上了' },
    { id: 'g_shampoo',   name: '一瓶洗发水', emoji: '🧴', fen: 6800, cat: '日常', wish: '你说那款洗发水见底了，我给你补了一瓶' },
    { id: 'g_hanger',    name: '几个衣架', emoji: '🪝', fen: 1500,  cat: '日常', wish: '给你买了几个宽肩衣架，衣服挂着不变形' },
    { id: 'g_storage',   name: '收纳盒',   emoji: '📦', fen: 2200,  cat: '日常', wish: '桌上东西没处放，给你添了个收纳盒' },
    { id: 'g_totebag',   name: '帆布包',   emoji: '👜', fen: 3600,  cat: '日常', wish: '这帆布包挺能装，你上班拎着正合适' },
    { id: 'g_keychain',  name: '钥匙扣',   emoji: '🔑', fen: 680,   cat: '日常', wish: '看到个钥匙扣挺别致，给你挂钥匙上了' },
    { id: 'g_phonestand',name: '手机支架', emoji: '📱', fen: 1200,  cat: '日常', wish: '买了个手机支架，你躺着看视频不用举着' },
    { id: 'g_thermos',   name: '保温杯',   emoji: '🥤', fen: 3800,  cat: '日常', wish: '保温杯给你灌好了，一整天喝的都是温的' },
    { id: 'g_raincoat',  name: '一件雨衣', emoji: '🧥', fen: 4200,  cat: '日常', wish: '最近老下雨，雨衣放你门口了，别淋着' },
    { id: 'g_albumbook', name: '一本相册', emoji: '📔', fen: 4800,  cat: '日常', wish: '把咱们的照片洗出来了，买了本相册收着' },
    { id: 'g_frame',     name: '一个相框', emoji: '🖼️', fen: 2800,  cat: '日常', wish: '挑了个相框，那张合照洗出来摆你桌上' },
    { id: 'g_notepad',   name: '便签本',   emoji: '🗒️', fen: 480,   cat: '日常', wish: '买了本便签，想起什么随手撕一张记下来' },
    { id: 'g_calendar',  name: '一本台历', emoji: '📅', fen: 1200,  cat: '日常', wish: '新一年的台历，每页都留了地方给你写东西' },
    { id: 'g_scissors',  name: '一把剪刀', emoji: '✂️', fen: 980,   cat: '日常', wish: '剪刀放你抽屉里了，拆快递的时候用得上' },
    { id: 'g_sewing',    name: '针线包',   emoji: '🧵', fen: 380,   cat: '日常', wish: '给你备了个针线包，掉了扣子能自己缝' },
    { id: 'g_napkin',    name: '一包纸巾', emoji: '🧻', fen: 180,   cat: '日常', wish: '包里给你塞了包纸巾，随身带着，用得上' },
    { id: 'g_wallet',    name: '一个卡包', emoji: '👛', fen: 2200,  cat: '日常', wish: '看你卡片没处放，给你挑了个薄卡包' },
    { id: 'g_glasscloth',name: '眼镜布',   emoji: '🧽', fen: 200,   cat: '日常', wish: '眼镜布给你换了新的，擦得干净不留印' },
    { id: 'g_bottle',    name: '运动水壶', emoji: '🍼', fen: 1580,  cat: '日常', wish: '买了个运动水壶，你上班带水正好' },
    { id: 'g_lunchbag',  name: '饭盒袋',   emoji: '👜', fen: 1200,  cat: '日常', wish: '给你配了个饭盒袋，带饭不凉也不洒' },
    { id: 'g_slipmat',   name: '浴室防滑垫',emoji:'🛁', fen: 980,   cat: '日常', wish: '浴室给你铺了块防滑垫，洗澡别滑着' },
    { id: 'g_mirror',    name: '一面小镜子',emoji:'🪞', fen: 680,   cat: '日常', wish: '门口挂了面小镜子，出门前照一下' },
    { id: 'g_clock',     name: '床头小钟', emoji: '⏰', fen: 1480,  cat: '日常', wish: '给你买了个床头小钟，不刺眼，看时间方便' },
    { id: 'g_booklight', name: '夹书灯',   emoji: '🔦', fen: 1200,  cat: '日常', wish: '这个灯能夹在书页上，你晚上看书不费眼' },
    { id: 'g_umbrella2', name: '一把大伞', emoji: '☂️', fen: 3600,  cat: '日常', wish: '买了把大伞，两个人也能一起撑' },
    { id: 'g_blanket',   name: '一条薄毯', emoji: '🧣', fen: 4200,  cat: '日常', wish: '办公室空调太冷，给你放了条薄毯在椅背上' },
    { id: 'g_necklace',  name: '一条素链', emoji: '📿', fen: 5800,  cat: '日常', wish: '看到条素净的链子，想着你戴着好看，就买了' },
    /* --- 睡眠（2026-11-22 新增：睡前的讲究，过日子里的最后一小时） --- */
    { id: 'g_pjama',       name: '真丝睡衣',   emoji: '👘', fen: 6800, cat: '睡眠', wish: '买了一套睡衣，料子很滑，你换上试试' },
    { id: 'g_pillowcase',  name: '凉感枕套',   emoji: '🛏️', fen: 2800, cat: '睡眠', wish: '给你换了个枕套，夏天枕着不闷' },
    { id: 'g_lavenderbag', name: '薰衣草香包', emoji: '🪻', fen: 980,  cat: '睡眠', wish: '缝了个薰衣草香包，塞你枕头底下好睡' },
    { id: 'g_whitenoise',  name: '白噪音',     emoji: '🌧️', fen: 0,    cat: '睡眠', wish: '今晚给你放白噪音，雨声那种，听着容易睡' },
    { id: 'g_warmsocks',   name: '暖脚袜',     emoji: '🧦', fen: 1280, cat: '睡眠', wish: '买了双毛茸茸的袜子，脚暖了才睡得着' },
    { id: 'g_hugpillow',   name: '一只抱枕',   emoji: '🫂', fen: 3200, cat: '睡眠', wish: '看到个抱枕挺软，给你放床上了' },
    { id: 'g_blackout',    name: '遮光窗帘',   emoji: '🪟', fen: 8800, cat: '睡眠', wish: '窗帘换成遮光的了，早上能多睡一会儿' },
    { id: 'g_sleepmist',   name: '睡眠喷雾',   emoji: '🌫️', fen: 3600, cat: '睡眠', wish: '床边喷了点助眠的，味道很淡，不冲' },
    { id: 'g_fleece',      name: '羊羔绒毯',   emoji: '🧶', fen: 4800, cat: '睡眠', wish: '这条毯子毛茸茸的，搭在脚头就不冰了' },
    { id: 'g_sleeptea',    name: '助眠茶',     emoji: '🍵', fen: 1600, cat: '睡眠', wish: '给你泡了杯助眠茶，睡前喝一点，别太急' },
    { id: 'g_bedsheet',    name: '纯棉床单',   emoji: '🛌', fen: 5800, cat: '睡眠', wish: '床单换成纯棉的了，刚晒过，有太阳味' },
    { id: 'g_eyepillow',   name: '眼枕',       emoji: '😌', fen: 1280, cat: '睡眠', wish: '午休时在眼睛上放这个，比直接趴着舒服' },
    { id: 'g_mattresspad', name: '床垫软垫',   emoji: '🛏️', fen: 9800, cat: '睡眠', wish: '床垫上加了层软垫，腰不会陷得那么厉害' },
    { id: 'g_bedshelf',    name: '床头小架',   emoji: '📚', fen: 2200, cat: '睡眠', wish: '床头钉了个小架子，书和杯子总算有地方放了' },
    { id: 'g_aromadiffuser',name: '香薰机',    emoji: '💨', fen: 4600, cat: '睡眠', wish: '屋里开了香薰机，是松木味，睡着踏实些' },
    { id: 'g_quiltspray',  name: '除螨喷雾',   emoji: '🧴', fen: 1280, cat: '睡眠', wish: '被子喷了点除螨的，晒过再给你收进来' },
    { id: 'g_bedwater',    name: '床头一杯水', emoji: '🥛', fen: 0,    cat: '睡眠', wish: '床头给你放了杯水，半夜醒了先喝一口' },
    { id: 'g_lullaby',     name: '轻哼一段',   emoji: '🎵', fen: 0,    cat: '睡眠', wish: '睡不着就别硬躺，电话不挂，我哼段曲子给你' },
    /* --- 照顾（2026-11-22 新增：身体不舒服时的那份心，不是补品铺子） --- */
    { id: 'g_thermometer', name: '体温计',     emoji: '🌡️', fen: 880,  cat: '照顾', wish: '体温计放你包里了，不舒服先量一下' },
    { id: 'g_warmpatch',   name: '暖贴',       emoji: '🔥', fen: 680,  cat: '照顾', wish: '腰上贴了暖贴，别硬扛着' },
    { id: 'g_throatdrop',  name: '润喉糖',     emoji: '🍬', fen: 380,  cat: '照顾', wish: '嗓子哑了就含一颗，我买了润喉糖放你桌上' },
    { id: 'g_footbathbag', name: '泡脚包',     emoji: '🦶', fen: 1280, cat: '照顾', wish: '买了泡脚的药包，晚上泡完脚再睡，会松快些' },
    { id: 'g_neckpatch',   name: '一片膏药',   emoji: '🩹', fen: 980,  cat: '照顾', wish: '你肩颈那块总僵，膏药给你贴在衣领里了' },
    { id: 'g_hotcompress', name: '热敷袋',     emoji: '♨️', fen: 1580, cat: '照顾', wish: '热敷袋灌好了，肚子不舒服就捂一会儿' },
    { id: 'g_nasalspray',  name: '鼻喷',       emoji: '👃', fen: 1280, cat: '照顾', wish: '鼻子堵得难受，给你买了瓶喷的，睡前用' },
    { id: 'g_wipes',       name: '消毒湿巾',   emoji: '🧻', fen: 480,  cat: '照顾', wish: '包里塞了消毒湿巾，在外面用得上' },
    { id: 'g_medkit',      name: '小药包',     emoji: '🩺', fen: 1800, cat: '照顾', wish: '给你配了个小药包，常用的都在里面了' },
    { id: 'g_eyedrop',     name: '眼药水',     emoji: '💧', fen: 680,  cat: '照顾', wish: '看了一天屏幕就滴一滴，眼药水放你桌上了' },
    { id: 'g_coughsyrup',  name: '止咳糖浆',   emoji: '🍯', fen: 1600, cat: '照顾', wish: '咳得厉害就喝点这个，饭后喝，别空肚子' },
    { id: 'g_restday',     name: '休息一天',   emoji: '🌤️', fen: 0,    cat: '照顾', wish: '今天别加班了，我替你把事情挡着，好好歇一天' },
    { id: 'g_massager',    name: '小按摩仪',   emoji: '💆', fen: 8900, cat: '照顾', wish: '买了个按摩仪，肩膀酸了自己按按，别总忍着' },
    { id: 'g_pillbox',     name: '分装药盒',   emoji: '💊', fen: 980,  cat: '照顾', wish: '早中晚一格一格的药盒，这回总不会忘吃了吧' },
    { id: 'g_scalpcomb',   name: '按摩梳',     emoji: '🪮', fen: 1280, cat: '照顾', wish: '买了把圆头的梳子，头皮紧的时候梳一梳' },
    { id: 'g_heatbelt',    name: '暖宫腰带',   emoji: '🎀', fen: 2800, cat: '照顾', wish: '那几天腰凉的话系上这个，插上电就能捂着' },
    { id: 'g_balmtube',    name: '一支药膏',   emoji: '🧴', fen: 680,  cat: '照顾', wish: '蚊子包别挠了，给你买了支药膏，涂上就好' },
    { id: 'g_carecall',    name: '一分钟电话', emoji: '☎️', fen: 0,    cat: '照顾', wish: '难受就打给我，一分钟也行，我听着' },
    /* --- 书房（2026-11-22 新增：写字读书这件事，桌面上的讲究） --- */
    { id: 'g_goodbook',     name: '一本好书',   emoji: '📕', fen: 2800, cat: '书房', wish: '看到这本书就想到你，买回来放你床头了' },
    { id: 'g_inkrefill',    name: '几管墨囊',   emoji: '🖋️', fen: 380,  cat: '书房', wish: '你那支钢笔该没墨了，给你备了几管' },
    { id: 'g_paperweight',  name: '镇纸',       emoji: '⚖️', fen: 2200, cat: '书房', wish: '这块镇纸有点分量，写字的时候纸就不会乱跑了' },
    { id: 'g_deskmat',      name: '书桌垫',     emoji: '🖱️', fen: 1800, cat: '书房', wish: '给你铺了块桌垫，手腕搁上去不硌' },
    { id: 'g_bookstand',    name: '一副书立',   emoji: '📚', fen: 980,  cat: '书房', wish: '你的书老往两边倒，买副书立夹住就好' },
    { id: 'g_journalbook',  name: '手账本',     emoji: '📔', fen: 1600, cat: '书房', wish: '买了本手账，想记什么就往上写，不用成篇' },
    { id: 'g_letterpaper',  name: '一沓信纸',   emoji: '✉️', fen: 880,  cat: '书房', wish: '给你买了沓信纸，哪天想写信给我就用这个' },
    { id: 'g_dictionary',   name: '一本字典',   emoji: '📖', fen: 1980, cat: '书房', wish: '这本厚，查词快，给你放桌角了' },
    { id: 'g_metalbookmark',name: '金属书签',   emoji: '🔖', fen: 680,  cat: '书房', wish: '这个书签有分量，夹在书页里不会滑下来' },
    { id: 'g_desklamp',     name: '暖光台灯',   emoji: '💡', fen: 6800, cat: '书房', wish: '台灯换成暖光的了，晚上看书不刺眼' },
    { id: 'g_penholder',    name: '笔筒',       emoji: '🖊️', fen: 880,  cat: '书房', wish: '给你买了个笔筒，桌上能清爽点' },
    { id: 'g_magazine',     name: '一本杂志',   emoji: '📰', fen: 680,  cat: '书房', wish: '你常看的那本出了新一期，给你留在桌上了' },
    { id: 'g_artalbum',     name: '一本画册',   emoji: '🖼️', fen: 4800, cat: '书房', wish: '这本画册印得好，翻着舒服，给你也买了一本' },
    { id: 'g_stickerbook',  name: '贴纸本',     emoji: '🌠', fen: 480,  cat: '书房', wish: '买了本小贴纸，你手账上正好能贴' },
    { id: 'g_calligraphy',  name: '一本字帖',   emoji: '✍️', fen: 1280, cat: '书房', wish: '你说想练练字，字帖给你买回来了，从描红开始' },
    { id: 'g_filefolder',   name: '几个文件夹', emoji: '🗂️', fen: 980,  cat: '书房', wish: '桌上那摞纸给你分了几个夹子，找起来省事' },
    { id: 'g_scoresheet',   name: '一份乐谱',   emoji: '🎼', fen: 1600, cat: '书房', wish: '你上次说想弹的那首，谱子我打印装订好了' },
    { id: 'g_bookcover',    name: '一个书衣',   emoji: '📙', fen: 1200, cat: '书房', wish: '你常翻的那本封面磨毛了，给套了个书衣' },
    /* --- 花草（2026-11-22 新增：阳台和窗台那一小片活的） --- */
    { id: 'g_succulent',    name: '一盆多肉',   emoji: '🌵', fen: 1280, cat: '花草', wish: '挑了盆多肉，不用老浇水，好养' },
    { id: 'g_freshflower',  name: '一束鲜切花', emoji: '💐', fen: 2800, cat: '花草', wish: '花店进了新鲜的，给你带了一束，回去记得剪个根' },
    { id: 'g_driedflower',  name: '干花束',     emoji: '🌾', fen: 2200, cat: '花草', wish: '买了束干花，插瓶里能放很久，不用管它' },
    { id: 'g_vase',         name: '一只花瓶',   emoji: '🏺', fen: 3200, cat: '花草', wish: '挑了个素净的花瓶，配你桌上那束花正好' },
    { id: 'g_flowerseeds',  name: '一把花种',   emoji: '🌱', fen: 480,  cat: '花草', wish: '买了包花种，阳台上能种出一小片' },
    { id: 'g_handshovel',   name: '一把小铲',   emoji: '🪏', fen: 880,  cat: '花草', wish: '种花用的小铲子，给你配了一把，别再拿勺子挖了' },
    { id: 'g_plantfood',    name: '营养液',     emoji: '🧪', fen: 680,  cat: '花草', wish: '你那盆绿植该施肥了，营养液放阳台了' },
    { id: 'g_planter',      name: '陶土花盆',   emoji: '🪴', fen: 1580, cat: '花草', wish: '挑了个陶土的盆，透气，花不容易烂根' },
    { id: 'g_bonsai',       name: '小盆景',     emoji: '🎋', fen: 4800, cat: '花草', wish: '看到盆小松挺精神，抱回来放你窗台了' },
    { id: 'g_orchid',       name: '一盆兰花',   emoji: '🌸', fen: 6800, cat: '花草', wish: '你上次说喜欢兰花，开花的时候我给你搬过来' },
    { id: 'g_mossland',     name: '苔藓小景',   emoji: '🍀', fen: 2200, cat: '花草', wish: '做了个小苔藓景，搁桌上看着安静' },
    { id: 'g_herbpot',      name: '一盆薄荷',   emoji: '🌿', fen: 1280, cat: '花草', wish: '种了盆薄荷，做饭的时候掐两片，味道好' },
    { id: 'g_wateringcan',  name: '小喷壶',     emoji: '🚿', fen: 980,  cat: '花草', wish: '喷壶放阳台了，浇花别再拿杯子泼了' },
    { id: 'g_flowerpress',  name: '押花器',     emoji: '🗞️', fen: 1280, cat: '花草', wish: '买了押花器，路上捡的好看的花能压成书签' },
    { id: 'g_pottingsoil',  name: '一袋营养土', emoji: '🪨', fen: 680,  cat: '花草', wish: '土给你换了一袋，那盆该换盆了' },
    { id: 'g_sunflower',    name: '一束向日葵', emoji: '🌻', fen: 1980, cat: '花草', wish: '路过买了束向日葵，插你桌上，屋里亮堂' },
    /* --- 出门 --- */
    { id: 'g_movie',     name: '电影票',   emoji: '🎬', fen: 4500,  cat: '出门', wish: '电影票买好了，你挑个时间' },
    { id: 'g_taxi',      name: '打车',     emoji: '🚕', fen: 3000,  cat: '出门', wish: '下雨天别挤地铁了，打个车回去' },
    { id: 'g_market',    name: '逛超市',   emoji: '🛒', fen: 0,     cat: '出门', wish: '晚上去逛超市吧，你挑你爱吃的' },
    { id: 'g_park',      name: '公园走走', emoji: '⛲', fen: 0,     cat: '出门', wish: '今天天气好，陪我去河边走走' },
    { id: 'g_parkfun',   name: '游乐园',   emoji: '🎡', fen: 12800, cat: '出门', wish: '周末去游乐园吧，过山车我陪你' },
    { id: 'g_show',      name: '看展',     emoji: '🖼️', fen: 3200,  cat: '出门', wish: '最近新开了个展，周末一起去' },
    { id: 'g_hike',      name: '爬山',     emoji: '⛰️', fen: 0,     cat: '出门', wish: '周中去山里走走，换换空气' },
    { id: 'g_nightmkt',  name: '逛夜市',   emoji: '🏮', fen: 0,     cat: '出门', wish: '晚上去夜市转转，想吃啥随便点' },
    { id: 'g_polaroid',  name: '拍立得',   emoji: '📸', fen: 12900, cat: '出门', wish: '想给你拍几张照片，洗出来你收着' },
    { id: 'g_concert',   name: '演出票',   emoji: '🎫', fen: 3800,  cat: '出门', wish: '你说的那个乐队来巡演了，票我抢到了' },
    { id: 'g_bike',      name: '骑车兜风', emoji: '🚲', fen: 0,     cat: '出门', wish: '傍晚风不错，陪你骑车去江边转一圈' },
    { id: 'g_kite',      name: '放风筝',   emoji: '🪁', fen: 2800, cat: '出门', wish: '周末风正好，去公园放风筝吧' },
    { id: 'g_train',     name: '来看你的车票', emoji: '🚆', fen: 12800, cat: '出门', wish: '等放假我就过去，车票都看好了' },
    { id: 'g_skate',     name: '去滑冰',   emoji: '⛸️', fen: 4800,  cat: '出门', wish: '冬天的露天冰场开了，我扶着你滑' },
    { id: 'g_bookshop',  name: '逛旧书店', emoji: '📚', fen: 0,     cat: '出门', wish: '城南那家旧书店周末开门，去淘淘' },
    { id: 'g_pickberry', name: '摘草莓',   emoji: '🧺', fen: 0,     cat: '出门', wish: '草莓园开园了，周末去摘一筐' },
    { id: 'g_sunset',    name: '江边看日落', emoji: '🌅', fen: 0,  cat: '出门', wish: '傍晚去江边看个日落，就一小会儿' },
    { id: 'g_boat',      name: '坐一回船', emoji: '⛵', fen: 2800,  cat: '出门', wish: '河边有游船，周末陪你坐一圈' },
    { id: 'g_camping',   name: '露营一晚', emoji: '⛺', fen: 5800,  cat: '出门', wish: '天气正好，找个营地搭帐篷住一晚' },
    { id: 'g_nearcity',  name: '去邻城觅食',emoji:'🚄', fen: 4800, cat: '出门', wish: '邻城那家火锅一直想去，周末我陪你去' },
    { id: 'g_aquarium',  name: '逛水族馆', emoji: '🐠', fen: 3600,  cat: '出门', wish: '新开了个水族馆，票我买好了' },
    { id: 'g_museum',    name: '逛博物馆', emoji: '🏛️', fen: 0,    cat: '出门', wish: '博物馆周末免费，一起去看看那批老物件' },
    { id: 'g_farm',      name: '去农场',   emoji: '🏡', fen: 0,     cat: '出门', wish: '郊区农场能喂小羊，周末带你去' },
    { id: 'g_sunrise',   name: '看一次日出',emoji:'🌄', fen: 0,    cat: '出门', wish: '早起一次，陪你去山顶看日出' },
    { id: 'g_karaoke',   name: '唱一下午', emoji: '🎤', fen: 1200,  cat: '出门', wish: 'KTV 包了个下午场，你点歌我听着' },
    { id: 'g_ferris',    name: '坐摩天轮', emoji: '🎡', fen: 1980,  cat: '出门', wish: '夜里的摩天轮好看，陪你坐一圈' },
    { id: 'g_onsen',     name: '泡一回温泉',emoji:'♨️',fen: 6800,  cat: '出门', wish: '天冷了，找个温泉泡一整天，慢慢来' },
    { id: 'g_bookfair',  name: '逛书展',   emoji: '📚', fen: 0,    cat: '出门', wish: '书展这周末开展，陪你去逛，看中什么我买单' },
    { id: 'g_flowerfield',name:'看一片花海',emoji:'🌷',fen: 2800,  cat: '出门', wish: '郊外的花开了，周末带你去看那一片' },
    { id: 'g_teahouse',  name: '坐一回茶馆',emoji:'🍵', fen: 3600,  cat: '出门', wish: '找了家安静的茶馆，周末坐一下午' },
    { id: 'g_oldstreet',name:'逛老街',    emoji: '🏘️', fen: 0,    cat: '出门', wish: '老街新修好了，晚上去转转，吃点小吃' },
    { id: 'g_photowalk', name: '拍照散步', emoji: '📷', fen: 0,    cat: '出门', wish: '带上相机，陪你边走边拍，不用赶时间' },
    { id: 'g_lakeside',  name: '湖边坐坐', emoji: '🦢', fen: 0,    cat: '出门', wish: '湖边那排椅子挺好，陪你坐着发会儿呆' },
    /* --- 运动（2026-11-22 新增：动一动这件事，不卖健身卡） --- */
    { id: 'g_yogamat',      name: '瑜伽垫',     emoji: '🧘', fen: 3800, cat: '运动', wish: '买了张瑜伽垫，铺开就能拉伸，先别贪多' },
    { id: 'g_jumprope',     name: '跳绳',       emoji: '🪢', fen: 680,  cat: '运动', wish: '跳绳给你放门口了，饭后跳两百下就够' },
    { id: 'g_shuttlecock',  name: '一筒羽毛球', emoji: '🏸', fen: 1280, cat: '运动', wish: '买了筒羽毛球，周末去球场打一会儿' },
    { id: 'g_runsocks',     name: '跑步袜',     emoji: '🧦', fen: 880,  cat: '运动', wish: '这双袜子跑步不磨脚，给你买了两双换着穿' },
    { id: 'g_sporttowel',   name: '运动毛巾',   emoji: '🧣', fen: 680,  cat: '运动', wish: '给你备了条运动毛巾，出汗了擦一把' },
    { id: 'g_resistanceband',name: '拉伸带',    emoji: '🎗️', fen: 980,  cat: '运动', wish: '久坐之后拉一拉，带子给你放椅子边了' },
    { id: 'g_kneepad',      name: '一副护膝',   emoji: '🦵', fen: 1800, cat: '运动', wish: '爬山给你带副护膝，膝盖别受凉' },
    { id: 'g_shaker',       name: '摇摇杯',     emoji: '🥤', fen: 1280, cat: '运动', wish: '给你买了个摇摇杯，冲东西摇一摇就匀了' },
    { id: 'g_yogablock',    name: '瑜伽砖',     emoji: '🧱', fen: 1580, cat: '运动', wish: '买两块瑜伽砖，手够不着的地方垫一下就行' },
    { id: 'g_runningbelt',  name: '跑步腰包',   emoji: '🎒', fen: 1280, cat: '运动', wish: '这个腰包手机钥匙都能装，跑步不用攥手里了' },
    { id: 'g_racket',       name: '一支球拍',   emoji: '🏸', fen: 4800, cat: '运动', wish: '挑了支轻一点的拍子，你拿着不容易累' },
    { id: 'g_foamroller',   name: '泡沫轴',     emoji: '🛼', fen: 2200, cat: '运动', wish: '泡沫轴放你床边了，滚一滚腿就没那么酸' },
    { id: 'g_goggles',      name: '泳镜',       emoji: '🥽', fen: 2800, cat: '运动', wish: '夏天去游泳吧，泳镜我给你买好了' },
    { id: 'g_frisbee',      name: '软飞盘',     emoji: '🥏', fen: 980,  cat: '运动', wish: '买了个软飞盘，周末找片草地扔一会儿' },
    { id: 'g_sportband',    name: '运动手环',   emoji: '⌚', fen: 8800, cat: '运动', wish: '给你买了个手环，记步数也看心率，别盯得太紧' },
    { id: 'g_picnicmat',    name: '野餐垫',     emoji: '🧺', fen: 1800, cat: '运动', wish: '买了张野餐垫，天好的时候带出去坐坐' },
    /* --- 陪伴 --- */
    { id: 'g_wakeup',    name: '叫你起床', emoji: '⏰', fen: 0,     cat: '陪伴', wish: '明天早上我打电话叫你起床' },
    { id: 'g_light',     name: '留一盏灯', emoji: '💡', fen: 0,     cat: '陪伴', wish: '你还没回来，我先给你留着灯' },
    { id: 'g_pickup',    name: '雨天接你', emoji: '☔', fen: 0,     cat: '陪伴', wish: '外面下雨了，你别动我来接你' },
    { id: 'g_cheer',     name: '一句加油', emoji: '💪', fen: 0,     cat: '陪伴', wish: '今天辛苦了，不管怎样有我呢' },
    { id: 'g_chat',      name: '陪你聊天', emoji: '💬', fen: 0,     cat: '陪伴', wish: '睡不着就跟我说说话，我听着' },
    { id: 'g_read',      name: '读一段书', emoji: '📖', fen: 0,     cat: '陪伴', wish: '睡前给你读一页书，助眠的' },
    { id: 'g_playlist',  name: '挑歌单',   emoji: '🎧', fen: 0,     cat: '陪伴', wish: '给你挑了个歌单，睡前听挺好' },
    { id: 'g_beside',    name: '陪你加班', emoji: '📚', fen: 0,     cat: '陪伴', wish: '你先忙，我就在旁边陪着你' },
    { id: 'g_hug',       name: '一个拥抱', emoji: '🫂', fen: 0,     cat: '陪伴', wish: '累了就过来，先抱一下再继续' },
    { id: 'g_song',      name: '给你唱首歌', emoji: '🎤', fen: 0,   cat: '陪伴', wish: '心情不好？我唱首歌给你听，跑调也得听完' },
    { id: 'g_album',     name: '翻旧照片', emoji: '📷', fen: 0,     cat: '陪伴', wish: '上次出去玩的照片洗出来了，一起翻翻' },
    { id: 'g_wait',      name: '等你下班', emoji: '⏳', fen: 0,     cat: '陪伴', wish: '你慢慢忙，我在楼下等你下班' },
    { id: 'g_call2',     name: '电话陪你入睡', emoji: '☎️', fen: 0, cat: '陪伴', wish: '今晚电话不挂，听你慢慢睡着' },
    { id: 'g_walkhome',  name: '陪你走回家', emoji: '🚶', fen: 0,   cat: '陪伴', wish: '晚上我送你，慢慢走，不着急' },
    { id: 'g_story2',   name: '睡前小故事', emoji: '📕', fen: 0,  cat: '陪伴', wish: '睡不着？给你编个没头没尾的故事，听到困为止' },
    { id: 'g_game',     name: '陪你打两把', emoji: '🎮', fen: 0,   cat: '陪伴', wish: '今晚陪你打两把，输了不许生气' },
    { id: 'g_listen',   name: '听你说会儿', emoji: '👂', fen: 0,   cat: '陪伴', wish: '今天不顺的话，跟我说说，我听着不插嘴' },
    { id: 'g_walk',     name: '陪你散步',   emoji: '🚶', fen: 0,   cat: '陪伴', wish: '饭后一起下楼走走，消消食也顺便说说话' },
    { id: 'g_waitmsg',  name: '等你忙完',   emoji: '📱', fen: 0,   cat: '陪伴', wish: '不催你，我就在这儿等你忙完' },
    { id: 'g_morning',  name: '一个早安',   emoji: '☀️', fen: 0,   cat: '陪伴', wish: '醒了吗？给你发个早安，今天也慢慢来' },
    { id: 'g_goodnight',name: '一句晚安',   emoji: '🌙', fen: 0,   cat: '陪伴', wish: '今晚早点睡，晚安，明天见' },
    { id: 'g_holdhand', name: '牵一会儿手', emoji: '🤝', fen: 0,   cat: '陪伴', wish: '过马路的时候，手给我' },
    { id: 'g_quiet',    name: '安静待着',   emoji: '🫧', fen: 0,   cat: '陪伴', wish: '不说话也行，就这么待一会儿' },
    { id: 'g_cheerup',  name: '给你鼓个劲', emoji: '🎈', fen: 0,   cat: '陪伴', wish: '你行的，我就在旁边看着呢' },
    { id: 'g_mealwith', name: '陪你好好吃顿饭',emoji:'🍚',fen:0,  cat: '陪伴', wish: '放下手里的活，好好吃顿饭，我陪你' },
    { id: 'g_raincomp', name: '雨天陪你',   emoji: '☔', fen: 0,   cat: '陪伴', wish: '下雨了，我撑伞送你，鞋湿了也不急' },
    { id: 'g_coook',     name: '一起做顿饭', emoji: '👨‍🍳', fen: 0, cat: '陪伴', wish: '周末买了菜，咱俩一起下厨，你洗我切' },
    { id: 'g_tidy',      name: '陪你收拾屋', emoji: '🧹', fen: 0,   cat: '陪伴', wish: '屋里乱了，我陪你一起收拾，边收边聊' },
    { id: 'g_video',     name: '视频到睡着', emoji: '📹', fen: 0,   cat: '陪伴', wish: '今晚开着视频，各干各的，像在一块儿' },
    { id: 'g_morningcall',name:'每天叫醒你', emoji: '🔔', fen: 0,   cat: '陪伴', wish: '往后每天早上我来叫你，懒床也给你拽起来' },
    { id: 'g_keepsake',  name: '收着你旧物', emoji: '🎁', fen: 0,   cat: '陪伴', wish: '你那些旧票根我收着呢，攒够了给你看' },
    { id: 'g_promises',  name: '答应你件事', emoji: '🤞', fen: 0,   cat: '陪伴', wish: '你上次说的那件事，我记着呢，答应你办到' }
  ];

  /* 礼物屋常用分类（2026-11-22）：
     面板折叠态只露这几枚，其余 12-N 类收进「更多」。点过哪类就把它提到队首，
     下次打开礼物屋直接落在它上面。全局一本（不按 cid），出厂前四类。
     ⚠ 读的时候现场洗：脏档、重复项、已下线的类都别让它占着前面的位置；
       只改内存不写盘，等真点了一类再由 giftCatUse 落一次账。
     已经是第一位就不写盘——别让每回打开面板都触发一次全档 stringify。 */
  /* 只露四枚：430 宽屏上四枚常用＋「更多」能同排全露；五枚就把「更多」挤出屏外了。 */
  XZ.GIFT_RECENT_MAX = 4;
  XZ.giftRecentCats = function () {
    var s = XZ.data;
    if (!Array.isArray(s.giftRecentCats)) s.giftRecentCats = [];
    var out = s.giftRecentCats.filter(function (c) { return XZ.GIFT_CATS.indexOf(c) >= 0; });
    out = out.filter(function (c, i) { return out.indexOf(c) === i; });
    s.giftRecentCats = out;
    return out;
  };
  XZ.giftCatUse = function (cat) {
    if (XZ.GIFT_CATS.indexOf(cat) < 0) return;
    var arr = XZ.giftRecentCats();
    var i = arr.indexOf(cat);
    if (i === 0) return;
    if (i > 0) arr.splice(i, 1);
    arr.unshift(cat);
    if (arr.length > XZ.GIFT_RECENT_MAX) arr.splice(XZ.GIFT_RECENT_MAX);
    XZ.touch();
  };
  /* 展开「更多」时的顺序：常用的仍在前面，其余按目录原序跟在后面——
     别把常用类在展开态换回目录序，那样刚用过的类又要找一遍。 */
  XZ.giftCatOrder = function () {
    var rec = XZ.giftRecentCats();
    return rec.concat(XZ.GIFT_CATS.filter(function (c) { return rec.indexOf(c) < 0; }));
  };

  /* ---------- 外卖（2026-11-22） ----------
     底栏第六枚「外卖」：点一顿饭，自己吃，或者给这一位点。
     跟礼物不是一回事——礼物是「挑一件送出去」，送出的那一刻就成立；
     外卖有**等它到**这一整段：下单 → 接单 → 路上 → 送到，状态按时刻往前走。
     菜单是代码即库（跟 XZ.GIFTS 同一条课），六家店各五样：
     都是过日子的店，不出现真实品牌、不写满减券与配送费。
     价格存**分**；钱走 settings.rpWalletByCid 那本「余额」（跟红包/礼物同一本）。
     账在 data.takeout，按人一本；卡片消息里的 m.takeout 是这一单的快照，
     状态由 XZ.takeoutSettle 同时写回订单与消息（msgKey 含 m.takeout，改了就重画）。
     ⚠ 这只桶在 load 白名单里（漏登记＝刷新即丢）。 */
  XZ.TAKEOUT_SHOPS = [
    {
      id: 'wms_noodle', name: '巷口面馆', icon: '🍜',
      note: '汤是清早熬的，面现拉。',
      items: [
        { id: 'wmi_n1', name: '牛肉面',   emoji: '🍜', fen: 2800, note: '牛腱切得厚，汤偏清' },
        { id: 'wmi_n2', name: '阳春面',   emoji: '🍜', fen: 1800, note: '就一碗清汤面，撒葱花' },
        { id: 'wmi_n3', name: '鲜肉馄饨', emoji: '🥟', fen: 2200, note: '皮薄，一碗十二只' },
        { id: 'wmi_n4', name: '卤蛋',     emoji: '🥚', fen: 300,  note: '卤了一夜，切两半' },
        { id: 'wmi_n5', name: '凉拌小菜', emoji: '🥬', fen: 600,  note: '拍黄瓜，蒜放得足' }
      ]
    },
    {
      id: 'wms_porridge', name: '阿婆粥铺', icon: '🥣',
      note: '粥熬到米开花，配两样小点。',
      items: [
        { id: 'wmi_p1', name: '皮蛋瘦肉粥', emoji: '🥣', fen: 1800, note: '熬得稠，姜丝切得细' },
        { id: 'wmi_p2', name: '小米粥',     emoji: '🥣', fen: 800,  note: '只放了一点糖' },
        { id: 'wmi_p3', name: '现炸油条',   emoji: '🥖', fen: 500,  note: '刚出锅，脆的' },
        { id: 'wmi_p4', name: '小笼包',     emoji: '🥟', fen: 1600, note: '一笼六只，汤汁别烫着' },
        { id: 'wmi_p5', name: '咸鸭蛋',     emoji: '🥚', fen: 400,  note: '流油的，配粥正好' }
      ]
    },
    {
      id: 'wms_stirfry', name: '老周小炒', icon: '🍳',
      note: '灶火大，菜上得快。',
      items: [
        { id: 'wmi_s1', name: '番茄炒蛋', emoji: '🍅', fen: 2600, note: '番茄熬出沙，汁多' },
        { id: 'wmi_s2', name: '青椒肉丝', emoji: '🫑', fen: 3200, note: '肉丝上过浆，嫩' },
        { id: 'wmi_s3', name: '红烧肉',   emoji: '🍖', fen: 4800, note: '小火收的汁，肥而不腻' },
        { id: 'wmi_s4', name: '米饭',     emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_s5', name: '紫菜蛋汤', emoji: '🥣', fen: 800,  note: '清口，喝完舒服' }
      ]
    },
    {
      id: 'wms_late', name: '夜班小馆', icon: '🍢',
      note: '开到后半夜，给晚归的人。',
      items: [
        { id: 'wmi_l1', name: '烤串拼盘', emoji: '🍢', fen: 3800, note: '十串，辣度可调' },
        { id: 'wmi_l2', name: '炒面',     emoji: '🍜', fen: 2200, note: '锅气足，配一碟醋' },
        { id: 'wmi_l3', name: '关东煮',   emoji: '🍥', fen: 1200, note: '萝卜和海带结多给' },
        { id: 'wmi_l4', name: '炸鸡',     emoji: '🍗', fen: 3200, note: '刚复炸过，皮是脆的' },
        { id: 'wmi_l5', name: '冰镇汽水', emoji: '🥤', fen: 500,  note: '冰的，开盖先喝一口' }
      ]
    },
    {
      id: 'wms_light', name: '青禾轻食', icon: '🥗',
      note: '菜是当天洗的，酱另装。',
      items: [
        { id: 'wmi_g1', name: '鸡胸沙拉',     emoji: '🥗', fen: 3200, note: '煎过再切，不柴' },
        { id: 'wmi_g2', name: '牛油果三明治', emoji: '🥪', fen: 2600, note: '压过一下，边是脆的' },
        { id: 'wmi_g3', name: '南瓜浓汤',     emoji: '🥣', fen: 1400, note: '没放奶油，清甜' },
        { id: 'wmi_g4', name: '无糖酸奶',     emoji: '🥛', fen: 1200, note: '配一小包燕麦' },
        { id: 'wmi_g5', name: '鲜榨橙汁',     emoji: '🧃', fen: 1500, note: '现榨，没加水' }
      ]
    },
    {
      id: 'wms_sweet', name: '甜水铺', icon: '🧋',
      note: '糖水现煮，冰热都有。',
      items: [
        { id: 'wmi_t1', name: '珍珠奶茶', emoji: '🧋', fen: 1600, note: '三分糖，去冰' },
        { id: 'wmi_t2', name: '芋圆糖水', emoji: '🍧', fen: 1800, note: '芋圆是手搓的' },
        { id: 'wmi_t3', name: '双皮奶',   emoji: '🍮', fen: 1400, note: '奶皮厚，勺子能立住' },
        { id: 'wmi_t4', name: '红豆沙',   emoji: '🥣', fen: 1200, note: '煮到起沙，不太甜' },
        { id: 'wmi_t5', name: '烤布丁',   emoji: '🍮', fen: 1000, note: '面上那层焦糖是脆的' }
      ]
    }
  ];
  XZ.takeoutShop = function (id) {
    var hit = null;
    XZ.TAKEOUT_SHOPS.forEach(function (s) { if (s.id === id) hit = s; });
    return hit;
  };
  XZ.takeoutItem = function (shopId, itemId) {
    var shop = XZ.takeoutShop(shopId);
    var hit = null;
    if (shop) shop.items.forEach(function (it) { if (it.id === itemId) hit = it; });
    return hit;
  };

  /* 三个绝对时刻：接单 5~9 秒、路上 +8~14 秒、送到 +10~20 秒（合计约 23~43 秒）。
     存时刻不存倒计时——刷新、切页、挂后台回来都能接着算。 */
  XZ.takeoutPlan = function (now) {
    now = now || Date.now();
    function r(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }
    var t1 = now + r(5000, 9000);
    var t2 = t1 + r(8000, 14000);
    var t3 = t2 + r(10000, 20000);
    return [t1, t2, t3];
  };

  XZ.takeoutOf = function (cid) {
    var c = cid || XZ.contactId();
    var t = XZ.data.takeout || (XZ.data.takeout = {});
    if (!Array.isArray(t[c])) t[c] = [];
    return t[c];
  };
  XZ.takeoutAdd = function (cid, o) {
    var arr = XZ.takeoutOf(cid);
    arr.unshift(o);
    if (arr.length > 200) arr.splice(200);
    XZ.touch();
    return o;
  };

  /* 状态只看时刻：placed → accepted → onway → arrived */
  XZ.takeoutStatusAt = function (o, now) {
    var s = (o && o.stepAt) || [];
    now = now || Date.now();
    if (s[2] && now >= s[2]) return 'arrived';
    if (s[1] && now >= s[1]) return 'onway';
    if (s[0] && now >= s[0]) return 'accepted';
    return 'placed';
  };

  /* 送达时 TA 说的那一句：这是**事件回执**，不走主字卡（字卡是用来接话的）。
     给 TA 点的必说一句；给自己点的掷一半，别每顿都有人盯着你吃饭。 */
  XZ.TAKEOUT_SAY = {
    ta: [
      '到了，我下楼拿了。',
      '这份我惦记挺久了，谢谢。',
      '刚想问你吃了没，就送来了。',
      '汤还热着，正好。',
      '我拍了张照，卖相不错。'
    ],
    me: [
      '你的外卖到了，趁热。',
      '门口那份，别忘了拿。',
      '又点这家呀，好吃吗？',
      '晚上别光吃这个，喝点热的。',
      '闻着挺香，你吃你的。'
    ]
  };

  /* 按时刻把这一位的订单推到该到的状态：订单与消息快照一起改，变了才 touch。
     TA 的回执只来一次（replied 标记）；卡被删了就不回话——
     对着一条不存在的单说「到了」很怪。 */
  XZ.takeoutSettle = function (cid) {
    var c = cid || XZ.contactId();
    var all = XZ.data.takeout;
    var list = (all && Array.isArray(all[c])) ? all[c] : [];
    if (!list.length) return false;
    var now = Date.now(), changed = false;
    var msgs = (XZ.chat(c).msgs || []);
    list.forEach(function (o) {
      if (!o || !o.id) return;
      var st = XZ.takeoutStatusAt(o, now);
      if (st === o.status) return;
      o.status = st;
      changed = true;
      var m = null;
      for (var i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i] && msgs[i].takeout && msgs[i].takeout.id === o.id) { m = msgs[i]; break; }
      }
      if (m) {
        m.takeout.status = st;
        if (st === 'arrived') m.takeout.arrivedAt = now;
      }
      if (st === 'arrived' && !o.replied) {
        o.replied = true;
        if (m && (o.to === 'ta' || Math.random() < 0.5)) {
          var pool = XZ.TAKEOUT_SAY[o.to === 'ta' ? 'ta' : 'me'];
          XZ.push('ta', pool[Math.floor(Math.random() * pool.length)], {}, c);
        }
      }
    });
    if (changed) XZ.touch();
    return changed;
  };
  XZ.takeoutSettleAll = function () {
    var t = XZ.data.takeout;
    if (!t || typeof t !== 'object') return false;
    var any = false;
    Object.keys(t).forEach(function (cid) {
      if (Array.isArray(t[cid]) && XZ.takeoutSettle(cid)) any = true;
    });
    return any;
  };

  /* 过期清扫：待领取超过 24 小时的红包卡就地转「已过期 · 退回」，钱退回发的人。
     进聊天页（mount）与开红包面板时各跑一遍——不跑常驻钟，省电，也没必要更勤。 */
  XZ.rpSweep = function () {
    var now = Date.now(), changed = false;
    var chats = XZ.data.chats || {};
    Object.keys(chats).forEach(function (cid) {
      var msgs = (chats[cid] && chats[cid].msgs) || [];
      msgs.forEach(function (m) {
        if (!m || m.kind !== 'rp' || !m.rp) return;
        if ((m.rp.status || 'pending') !== 'pending') return;
        if (!m.rp.ts || now - m.rp.ts <= XZ.RP_EXPIRY_MS) return;
        m.rp.status = 'expired';
        m.rp.expiredAt = now;
        XZ.rpWalletAdd(m.from === 'me' ? 'my' : 'ta', m.rp.fen || 0, cid);
        changed = true;
      });
    });
    return changed;
  };

  /* ---------- 通话记录（2026-11-20，言字卡 callLogs／data.calls 同源简化版）----------
     每一通（语音／视频）在**开拨那一刻**落一条账，结束（接通挂断／忙线／无人接／
     我取消）回填结局与时长；接通后 TA 从字卡库挑的那些话随说随记进 lines
     ——聊天里照常留一份（序字卡的通话本来就进聊天记录），这一页只管「每一通」。
     形状：{ id, cid, mode:'voice'|'video', outcome:'', startAt, connAt,
             endAt, durationMs, lines:[{text,t}] }
     outcome ∈ answer(接通) / busy(忙线) / miss(未接) / cancel(我取消) / drop(异常结束)。
     drop 只在一种情况出现：通话开了一半页面被刷新/关掉，账里留着 outcome:'',
     下次进站 boot 里 XZ.callSettleAll() 给它收尾——接通过的那通时长按 connAt
     起算真走过去了多久，没接通的记成 cancel，不虚报、也不悄悄消失。
     ⚠ 这只桶在 load 白名单里（跟 dailylife/gifts 同一课：漏登记＝刷新即丢）。 */
  XZ.CALLS_MAX = 400;
  XZ.calls = function () {
    if (!Array.isArray(XZ.data.calls)) XZ.data.calls = [];
    return XZ.data.calls;
  };
  /* 结局的名字只收这一处：统计页与记录页都从这取，别各写一份「忙线」。
     reject（言字卡四档之一：TA 拒了主叫那通）2026-11-20 补。 */
  XZ.CALL_OUT = { answer: '接通', reject: '拒绝', busy: '忙线', miss: '未接', cancel: '已取消', drop: '异常结束' };
  XZ.callOpen = function (cid, mode) {
    var rec = {
      id: XZ.uid('call'), cid: cid || XZ.contactId(),
      mode: mode === 'video' ? 'video' : 'voice',
      outcome: '', startAt: Date.now(), connAt: 0, endAt: 0, durationMs: 0, lines: []
    };
    var arr = XZ.calls();
    arr.push(rec);
    if (arr.length > XZ.CALLS_MAX) arr.splice(0, arr.length - XZ.CALLS_MAX);
    XZ.save();
    return rec;
  };
  XZ.callEnd = function (rec, outcome, durMs) {
    if (!rec || rec.outcome) return;
    rec.outcome = XZ.CALL_OUT[outcome] ? outcome : 'answer';
    rec.durationMs = Math.max(0, Math.round(durMs || 0));
    rec.endAt = Date.now();
    XZ.save();
  };
  /* 没收尾的账（通话中页面死了）：接通过的记 drop 并把时长按 connAt 补上，
     没接通的记 cancel。boot 里调一次，回来才不欠账。 */
  /* 没收尾的账（刷新不断话的另一半）：
     keepId＝要接回的那一通（XZ.callRestoreOrSettle 先挑好），这里不动它；
     接通过的记 drop，时长按「最后一枚心跳」补（XZ.callLiveSeenAt）——页面崩掉/关掉的话，
     Date.now() 会虚大，只认它真活着的最晚读数；一次心跳都没写过（老档）退回「接通后最多
     CALL_RESUME_MAX_MS」，不替它编到天荒地老。本该自动挂断的那档按 callMaxLen 封顶。
     没接通的：来电算 miss、主叫算 cancel（incoming 字段由通话层落账时带上）。 */
  XZ.CALL_RESUME_MAX_MS = 30 * 60 * 1000;
  XZ.CALL_LIVE_SEEN_KEY = 'xuzika-call-live-seen';
  XZ.callLiveSeenAt = function (id) {
    try {
      var o = JSON.parse(localStorage.getItem(XZ.CALL_LIVE_SEEN_KEY) || 'null');
      if (o && String(o.id) === String(id)) { var t = Number(o.at); if (isFinite(t) && t > 0) return t; }
    } catch (e) {}
    return 0;
  };
  XZ.callSettleAll = function (keepId) {
    var changed = false;
    XZ.calls().forEach(function (rec) {
      if (!rec || rec.outcome) return;
      if (keepId && String(rec.id) === String(keepId)) return;   /* 要接回的那一通不动 */
      rec.endAt = rec.endAt || Date.now();
      if (rec.connAt) {
        rec.outcome = 'drop';
        var seen = XZ.callLiveSeenAt(rec.id);
        var end = Math.max(rec.connAt, seen > rec.connAt ? seen : Math.min(Date.now(), rec.connAt + XZ.CALL_RESUME_MAX_MS));
        var cs = XZ.callCfg(rec.cid);
        var capMs = cs.noAutoHangup ? 0 : Math.max(0.05, cs.callMaxLen) * 60000;
        if (capMs > 0) end = Math.min(end, rec.connAt + capMs);
        rec.endAt = end;
        rec.durationMs = Math.max(0, end - rec.connAt);
      } else {
        rec.outcome = rec.incoming ? 'miss' : 'cancel';
        rec.durationMs = 0;
      }
      changed = true;
    });
    if (changed) XZ.save();
    return changed;
  };

  /* ---------- 通话设置（2026-11-20，言字卡 callSettings 同源）----------
     一本全局账存 settings.call（随 settings 整格进存档，老档缺格＝出厂）。
     读写只走 XZ.callCfg / XZ.callSet，面板不直翻 settings.call；
     每次读都规整一遍（缺键补出厂、越界夹回、min>max 拉平），存档里永远落规整后的形状。
     分钟一格允许 0.05（3 秒）起——量具要走快档，真机没人会填这么小。 */
  var CALL_SET_DEF = {
    /* 主叫那通掷结果：四档概率（%，和为 0 时运行时回退 60/15/15/10，言字卡 _pickCallOutcome 同口径） */
    answerProb: 60, rejectProb: 15, missProb: 15, busyProb: 10,
    /* 呼叫响多久才掷结果（秒） */
    ringMin: 2, ringMax: 5,
    /* 自动挂断：出厂关（noAutoHangup:true＝不自动挂）；开了按 callMinLen~callMaxLen 分钟 */
    noAutoHangup: true, callMinLen: 1, callMaxLen: 5,
    /* 刷新不断话（2026-11-21，言字卡 callResumeOnReload 同款）：全站一份的行为开关，
       开着＝刷新/崩掉凭活标记接回这一通（view-chuanxun XZ.callRestoreOrSettle）；
       关掉＝刷新即按「异常结束」收口。它不是按人的事，只认全局那本。 */
    resumeOnReload: true,
    /* 接通问候（言字卡 voiceGreet* 同名）：概率掷中从这位 TA 的语音字卡池抽
       voiceGreetMin~voiceGreetMax 条（1~5），语音池空回落文本字幕 */
    voiceGreetEnable: true, voiceGreetProb: 60, voiceGreetMin: 1, voiceGreetMax: 5,
    /* 视频通话收成小框后「偶尔说一句」的掷签（2026-11-21 言字卡 #2130 _vcMiniSay 口径）：
       每 talkMin~talkMax 秒掷一枚、45% 中一句；两档**全屏都不自发发消息**，
       语音小框也不说（言字卡 #985）。出厂 12~28 秒。 */
    talkEnable: true, talkMin: 12, talkMax: 28,
    /* 接通自动播报的默认值（2026-11-21，言字卡 #2087 自动念同口径）：TA 在电话里说的话
       自动念出来（MiniMax，要绑音色）。本通的开关在动作排那枚「声音」上，
       这里只管下一通接通时开不开。 */
    callSpeak: true,
    /* TA 来电：开关＋间隔（分钟）＋响铃时长（秒）＋来电是视频的几率（%） */
    incomingEnable: true, incomingMin: 10, incomingMax: 30,
    incomingRingMin: 8, incomingRingMax: 15, incomingVideoProb: 30
  };
  function callNum(v, def, lo, hi, round) {
    var n = Number(v);
    if (!isFinite(n)) n = def;
    if (round) n = Math.round(n);
    return Math.max(lo, Math.min(hi, n));
  }
  /* 规整一本账（纯函数，不写回）：缺键补出厂、越界夹回、min>max 拉平。 */
  function callNorm(c) {
    var out = {};
    Object.keys(CALL_SET_DEF).forEach(function (k) {
      var def = CALL_SET_DEF[k];
      if (typeof def === 'boolean') out[k] = c[k] === undefined ? def : c[k] === true;
      else if (k.indexOf('Prob') >= 0) out[k] = callNum(c[k], def, 0, 100, true);
      else if (k === 'ringMin' || k === 'ringMax' ||
               k === 'incomingRingMin' || k === 'incomingRingMax') out[k] = callNum(c[k], def, 1, 120, true);
      else if (k === 'callMinLen' || k === 'callMaxLen' ||
               k === 'incomingMin' || k === 'incomingMax') out[k] = callNum(c[k], def, 0.05, 1440);
      else out[k] = callNum(c[k], def, 1, 600, true);
    });
    out.ringMax = Math.max(out.ringMin, out.ringMax);
    out.callMaxLen = Math.max(out.callMinLen, out.callMaxLen);
    out.voiceGreetMax = Math.max(out.voiceGreetMin, out.voiceGreetMax);
    out.talkMax = Math.max(out.talkMin, out.talkMax);
    out.incomingMax = Math.max(out.incomingMin, out.incomingMax);
    out.incomingRingMax = Math.max(out.incomingRingMin, out.incomingRingMax);
    return out;
  }
  /* 通话设置的唯一解析口（言字卡 callSettingsOf 同口径）：
     不传 cid＝全局那本（settings.call，规整后写回）；
     传 cid＝这一位单独设过（callSettingsBy[cid] 在）就以他的那份浅合并到全局之上，
     返回**合并视图**、不写回任何一本；没单独设过＝原样返回全局。 */
  XZ.callCfg = function (cid) {
    var s = XZ.data.settings = XZ.data.settings || {};
    var c = (s.call && typeof s.call === 'object') ? s.call : {};
    var g = callNorm(c);
    s.call = g;
    if (!cid) return g;
    var own = XZ.data.callSettingsBy && XZ.data.callSettingsBy[cid];
    if (!own || typeof own !== 'object' || Array.isArray(own)) return g;
    return callNorm(Object.assign({}, g, own));
  };
  /* 写口：patch 写进哪一本——传了 cid 且这一位有自己的账＝写他的；否则写全局。
     名单外的键不收；写完规整＋落盘，返回**这一位视角**的合并视图。 */
  XZ.callSet = function (patch, cid) {
    var s = XZ.data.settings = XZ.data.settings || {};
    if (!s.call || typeof s.call !== 'object') s.call = {};
    var own = (cid && XZ.data.callSettingsBy && XZ.data.callSettingsBy[cid] &&
      typeof XZ.data.callSettingsBy[cid] === 'object' && !Array.isArray(XZ.data.callSettingsBy[cid]))
      ? XZ.data.callSettingsBy[cid] : null;
    if (patch && typeof patch === 'object') {
      var target = own || s.call;
      Object.keys(patch).forEach(function (k) {
        if (!(k in CALL_SET_DEF)) return;   /* 名单外的键不收——面板别想往里塞私货 */
        target[k] = patch[k];
      });
    }
    XZ.callCfg();
    try { XZ.save(); } catch (e) {}
    return XZ.callCfg(cid || undefined);
  };
  /* 这一位有没有自己的账（面板「单独设置」的开关读它） */
  XZ.callOwn = function (cid) {
    var b = XZ.data.callSettingsBy;
    return !!(cid && b && b[cid] && typeof b[cid] === 'object' && !Array.isArray(b[cid]));
  };
  /* 「单独设置这一位」的开关：开＝以全局当前值播种一本（言字卡同口径），
     关＝删掉键＝回到跟随全局。返回这一位现在有没有自己的账。 */
  XZ.callOwnSet = function (cid, on) {
    if (!cid) return false;
    var b = XZ.data.callSettingsBy = (XZ.data.callSettingsBy && typeof XZ.data.callSettingsBy === 'object')
      ? XZ.data.callSettingsBy : {};
    if (on) {
      if (!b[cid] || typeof b[cid] !== 'object' || Array.isArray(b[cid])) {
        b[cid] = JSON.parse(JSON.stringify(XZ.callCfg()));
      }
    } else {
      delete b[cid];
    }
    try { XZ.save(); } catch (e) {}
    return !!b[cid];
  };

  /* 恢复出厂：整本账清掉，下一次读就是默认形状（面板「恢复出厂」用）。 */
  XZ.callReset = function () {
    var s = XZ.data.settings = XZ.data.settings || {};
    s.call = {};
    XZ.callCfg();
    try { XZ.save(); } catch (e) {}
    return XZ.callCfg();
  };
  /* 接通问候的取卡池：先语音（真有声，照言字卡 voiceGreet 抽语音字卡），
     语音一张都没有才回落主字卡文本（字幕照出、没有声）。
     口径照 XZ.pickCatAt（停用的组抽不到、私有册子不进、专属只给这一位）；
     要「一手 n 张不重样」＝整池收齐再洗，不能一张一张掷。 */
  XZ.callGreetPool = function (cid, n) {
    var who = cid || XZ.contactId();
    n = Math.max(1, Math.round(Number(n) || 1));
    var voice = [];
    XZ.groups().forEach(function (g) {
      if (!g || g.category !== '语音' || g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      (g.cards || []).forEach(function (c) {
        if (typeof c === 'string' && c.indexOf(XZ.IDB_PREFIX) === 0) voice.push(c.slice(XZ.IDB_PREFIX.length));
      });
    });
    var out = [], i, j, t;
    if (voice.length) {
      for (i = voice.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = voice[i]; voice[i] = voice[j]; voice[j] = t; }
      voice.slice(0, n).forEach(function (k) {
        out.push({ voice: true, media: k, text: '', dur: 1 + Math.floor(Math.random() * 9) });
      });
      return out;
    }
    for (i = 0; i < n; i++) { t = XZ.pick('main'); if (!t) break; out.push({ voice: false, text: t }); }
    return out;
  };

  /* TA 来电的排期（言字卡 _scheduleNextIncomingCall 同口径）：排「下一次」的绝对时刻，
     不用 setTimeout——刷新/切后台钟死了账还在。到点触发在 view-chuanxun 的 XZ.callTick
     （30 秒一拍的心跳里调），这里只管写钟。 */
  XZ.callSchedule = function (cid) {
    var c = XZ.callCfg(cid || undefined);
    var lo = Math.max(0.05, c.incomingMin), hi = Math.max(lo, c.incomingMax);
    XZ.data.callAt = Date.now() + (lo + Math.random() * (hi - lo)) * 60000;
    try { XZ.save(); } catch (e) {}
    return XZ.data.callAt;
  };

  /* ---------- 信箱 ---------- */
  XZ.letters = function () {
    if (!Array.isArray(XZ.data.letters)) XZ.data.letters = [];
    return XZ.data.letters;
  };

  /* ---------- 已读 ---------- */
  XZ.markSeen = function (view) {
    XZ.data.seen = XZ.data.seen || {};
    XZ.data.seen[view] = Date.now();
    XZ.save();
  };
  XZ.lastAt = function (view) {
    if (view === 'chuanxun') {
      var ms = XZ.chat().msgs;
      var t1 = ms.length ? ms[ms.length - 1].t : 0;
      return t1;
    }
    if (view === 'letter') {
      var ls = XZ.letters();
      var t2 = ls.length ? ls[ls.length - 1].t : 0;
      return t2;
    }
    if (view === 'xinxun') {
      var s = XZ.data.xinxun.sessions || [];
      return s.length ? s[0].t : 0;
    }
    return 0;
  };
  XZ.unread = function (view) {
    var seen = (XZ.data.seen || {})[view] || 0;
    return XZ.lastAt(view) > seen;
  };

  /* ---------- 本机二进制（头像、音频都走这里，不进 data） ---------- */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    var p = new Promise(function (res, rej) {
      var r;
      try { r = indexedDB.open('xuzika', 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains('blob')) r.result.createObjectStore('blob');
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    dbp = p;
    /* 打开失败不缓存那枚 rejected promise（2026-11-18）：以前失败一次，
       本页会话内所有 idbGet/idbSet 全体跟着拒到刷新为止——隐私模式的偶发一抖
       会把整台「本机字节」判成死刑。丢掉它，下一次调用重开一次。 */
    p.catch(function () { if (dbp === p) dbp = null; });
    return dbp;
  }
  /* ---------- dataURL ⇄ Blob：媒体字节在 IndexedDB 里省约 1/3（2026-11-19） ----------
     base64 字符串比原始字节胖约 33%。落盘前把 data:image/audio 转成 Blob 存，
     读出来再转回 dataURL——对那一大堆期待 dataURL 的老代码零改动、老档零迁移
     （老档里存的字符串原样返回）。只认 value 形状不认 key：plfile: 存的是原生
     File、pllyr: 是纯文本、rp-cover 空串是删除标记，都不是 data:image/audio 开头，
     自然不会被转换。真要拿原生 Blob（播放器 plfile:）的读取方传 raw=true。 */
  function dataUrlToBlob(s) {
    if (typeof s !== 'string' || !/^data:(image|audio)\//i.test(s)) return null;
    var comma = s.indexOf(',');
    if (comma < 0) return null;
    var head = s.slice(0, comma), body = s.slice(comma + 1);
    var mime = (head.match(/^data:([^;]+)/) || [])[1] || 'application/octet-stream';
    try {
      var arr, i;
      if (/;base64/i.test(head)) {
        var bin = atob(body);
        arr = new Uint8Array(bin.length);
        for (i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      } else {
        arr = new Uint8Array(0);
        try { arr = new TextEncoder().encode(decodeURIComponent(body)); }
        catch (e2) { arr = new TextEncoder().encode(body); }
      }
      return new Blob([arr], { type: mime });
    } catch (e) { return null; }   /* 转不动就原样存，别把这张图弄丢 */
  }
  function blobToDataUrl(b, done) {
    try {
      var fr = new FileReader();
      fr.onload = function () { done(String(fr.result || '')); };
      fr.onerror = function () { done(''); };
      fr.readAsDataURL(b);
    } catch (e) { done(''); }
  }
  XZ.idbSet = function (k, v) {
    var store = dataUrlToBlob(v) || v;
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('blob', 'readwrite');
        tx.objectStore('blob').put(store, k);
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  };
  /* 孤儿豁免的唯一清单：这些 key 的「活着」证据不在 data 树里。
     - sound:   自定义音效只靠 settings.sounds.*.custom 标记，data 里没有 idb: 引用
     - plfile:/pllyr: 一起听自传的歌与词，引用记在 data.player 的 fid/lrc 标记里
     新增「不写 idb: 引用但仍在用」的字节，写入侧用 XZ.idbPin(prefix) 登记；
     「查看存储」只认这张表，别再在面板里另列前缀（曾两次把用户传的歌当孤儿）。 */
  var IDB_PINNED = ['sound:', 'plfile:', 'pllyr:', 'rpc-', 'rp-cover-'];
  XZ.idbPin = function (prefix) {
    if (typeof prefix === 'string' && prefix && IDB_PINNED.indexOf(prefix) < 0) IDB_PINNED.push(prefix);
  };
  XZ.idbPinned = function (key) {
    var s = String(key);
    for (var i = 0; i < IDB_PINNED.length; i++) {
      if (s.indexOf(IDB_PINNED[i]) === 0) return true;
    }
    return false;
  };

  function blobBytes(v) {
    if (typeof v === 'string') return v.length;
    if (v && v.size != null) return v.size;
    return (v instanceof ArrayBuffer) ? v.byteLength : 0;
  }
  function blobHead(v) {
    /* Blob 化后按 v.type 分类（老档仍是 data: 字符串，按头分类）；两条路都认。 */
    return typeof v === 'string' ? v.slice(0, 30) : (v && v.type) ? 'data:' + v.type : '';
  }
  /* 存储体检：一次游标同时给出分类统计和 key 清单（查看存储原来开两次全库游标）。
     按 dataURL 的 MIME 头分类，比按 key 前缀可靠——key 命名历史上有过几套。 */
  XZ.idbScan = function () {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var out = { items: 0, bytes: 0, image: 0, imageN: 0, audio: 0, audioN: 0, other: 0, otherN: 0, keys: [] };
        var tx = d.transaction('blob', 'readonly');
        var q = tx.objectStore('blob').openCursor();
        q.onsuccess = function () {
          var cur = q.result;
          if (!cur) { res(out); return; }
          var v = cur.value;
          var n = blobBytes(v);
          out.items++; out.bytes += n;
          out.keys.push({ key: cur.key, bytes: n });
          var head = blobHead(v);
          if (/^data:image\//i.test(head)) { out.image += n; out.imageN++; }
          else if (/^data:audio\//i.test(head)) { out.audio += n; out.audioN++; }
          else { out.other += n; out.otherN++; }
          cur.continue();
        };
        q.onerror = function () { rej(q.error); };
      });
    });
  };
  /* 老签名留给量具/旧调用；多带一个 keys 字段不影响原有断言。 */
  XZ.idbStats = function () { return XZ.idbScan(); };
  /* raw=true 取原生 Blob（播放器 plfile: 要 createObjectURL 的那种）；
     默认把媒体 Blob 转回 dataURL——调用方全按老口径拿字符串。 */
  XZ.idbGet = function (k, raw) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var q = d.transaction('blob', 'readonly').objectStore('blob').get(k);
        q.onsuccess = function () {
          var v = q.result;
          if (!raw && v && typeof Blob !== 'undefined' && v instanceof Blob &&
              /^data:(image|audio)\//i.test('data:' + (v.type || ''))) {
            blobToDataUrl(v, res);
          } else res(v);
        };
        q.onerror = function () { rej(q.error); };
      });
    });
  };
  /* 老签名保留：同一份扫描结果里取 key 清单，别再扫第二遍库。 */
  XZ.idbKeys = function () {
    return XZ.idbScan().then(function (s) { return s.keys; });
  };
  /* 孤儿判定的唯一口径：库里有字节、data 树无人引用、不是豁免前缀、不是空壳。
     传 scan 进来可复用面板刚扫过的一次结果；返回每条明细供「清了几项、腾了多少」回报。 */
  XZ.idbOrphans = function (scan) {
    var p = scan ? Promise.resolve(scan) : XZ.idbScan();
    return Promise.all([p, Promise.resolve(XZ.idbRefs())]).then(function (r) {
      var list = [], bytes = 0;
      r[0].keys.forEach(function (o) {
        var k = String(o.key);
        if (XZ.idbPinned(k)) return;              // 自定义音效 / 自传歌词的活证据不在 data 里
        if (r[1][k]) return;                      // 还有人在用（含裸 img-/voice- key）
        if (!o.bytes) return;                     // clearCustom 写的空壳不占地方
        list.push({ key: k, bytes: o.bytes });
        bytes += o.bytes;
      });
      return { keys: list.map(function (o) { return o.key; }), list: list, bytes: bytes, items: list.length };
    });
  };
  /* 一批 key 在同一个 readwrite 事务里删。
     原来 N 个并发事务在大库上容易部分失败，且只报「有一项删不掉」；这里回报
     {ok:[...],fail:[...]}，事务回滚时全数计入 fail（没删掉就别报成功）。 */
  XZ.idbDelMany = function (keys) {
    keys = (keys || []).map(String);
    if (!keys.length) return Promise.resolve({ ok: [], fail: [] });
    return db().then(function (d) {
      return new Promise(function (res) {
        var ok = [], fail = [], settled = false;
        function finish(r) { if (settled) return; settled = true; res(r); }
        var tx = d.transaction('blob', 'readwrite');
        var store = tx.objectStore('blob');
        keys.forEach(function (k) {
          var q = store.delete(k);
          q.onsuccess = function () { ok.push(k); };
          q.onerror = function () { fail.push(k); };
        });
        tx.oncomplete = function () { finish({ ok: ok, fail: fail }); };
        tx.onerror = function () {
          finish({ ok: [], fail: keys.slice() });  // 事务可能整体回滚，别把 ok 报成真删了
        };
        tx.onabort = function () { finish({ ok: [], fail: keys.slice() }); };
      });
    });
  };
  XZ.idbDel = function (k) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('blob', 'readwrite');
        tx.objectStore('blob').delete(k);
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  };
  /* 清空本机媒体字节（「全部清空」用）：以前只删 localStorage 那只键，
     IDB 里几十 MB 的图片/语音全留着，还管这叫「全部清空」。 */
  XZ.idbClear = function () {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('blob', 'readwrite');
        tx.objectStore('blob').clear();
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  };
  /* 扫整棵 data 树，收集所有 `idb:<key>` 引用里的 key。
     媒体字节不进 data，data 里只留这把钥匙——所以「活着」的 key 全在这里。 */
  XZ.idbRefs = function () {
    var seen = {};
    (function walk(node, depth) {
      if (!node || depth > 20) return;   // 别把正常嵌套的引用误截成孤儿
      if (typeof node === 'string') {
        if (node.indexOf(XZ.IDB_PREFIX) === 0) seen[node.slice(XZ.IDB_PREFIX.length)] = 1;
        /* 聊天图片/语音的 media 字段存的是**裸 key**（media.js keyOf 出的
           img- / voice-，没有 idb: 前缀）。只认前缀会把它当孤儿——用户一清
           「查看存储」就把还在聊天里的图删了。这里把这两种裸 key 也认作活着。
           其他 key（picbg- / deco 系列 / cardio 哈希）在 data 里都是带 idb: 前缀存的，
           上一行已经覆盖，别在这里乱认，免得把真孤儿判成活的。 */
        else if (/^(img|voice)-[a-z0-9]+$/i.test(node)) seen[node] = 1;
        return;
      }
      if (typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(function (x) { walk(x, depth + 1); }); return; }
      Object.keys(node).forEach(function (k) { walk(node[k], depth + 1); });
    })(XZ.data, 0);
    return seen;
  };
})();
