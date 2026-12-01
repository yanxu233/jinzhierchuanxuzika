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
  /* 字卡主题册标记（2026-11-30 开放到 UI）：'unsaid' 没说出口 / 'wished' 想收到 /
     'secret' 秘密（private 恒 true，不进通用池）。空串＝普通组。
     ⚠ app.js 那个 THEMES 是换肤，不是这一枚，别混。 */
  XZ.CARD_THEMES = ['unsaid', 'wished', 'secret'];
  XZ.CARD_THEME_NAME = { unsaid: '没说出口', wished: '想收到', secret: '秘密' };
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
      /* 整份存档上次导出的时刻（2026-11-29）：这是存档自己的账，不是用户设置；
         换机/清缓存就没了，设置页据此给一行轻提醒。裸数字在 load 里单独接回。 */
      lastExportAt: 0,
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
      /* 语音字卡的真实时长（2026-11-30）：{ '<idb key>': 秒 }。
         录音完成时把 media 报的 dur 记在这里，卡里仍只留 idb: 钥匙；
         聊天回话推语音时读它，不再现掷一个假秒数。老档没有这一格＝空对象。 */
      voiceDur: {},
      chats: { c0: { id: 'c0', msgs: [] } },
      activeChat: 'c0',
      cxReplyAt: null,
      cxReplyAtByCid: {},
      xinxun: { sessions: [], hands: { me: [], ta: [] } },
      xinxunByCid: {},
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
      /* 那封在路上回信是回给谁的（老档兼容槽；新档按 mailReplyAtByCid 分人）。 */
      mailReplyCid: '',
      mailReplyAtByCid: {},
      /* 在途回信具体回哪一封：只存信 id，刷新后仍把回信接回原信。 */
      mailReplyToByCid: {},
      mailAt: {},
      /* TA 主动开口的钟（2026-11-19，按人各一条，mailAt 同口径）：
         asAt[cid]＝这一位下一次「自己说话」掷签的绝对时刻，排期见 XZ.asTick。
         ⚠ 这只桶在 load 白名单里（跟 dailylife/dlCustom/gifts 同一课：
           漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
      asAt: {},
      /* 被监视状态（2026-11-30）：全站随机时段，不看是哪一位。
         watch.until     ＝这一轮监视到什么时候结束（0＝没在监视）；
         watch.lastLeakAt＝上一次「跨会话转发」漏话的时刻（冷却用）；
         watchNextAt     ＝下一次点检掷签的绝对时刻（排期见 XZ.watchTick）。
         ⚠ 三只都在 load 白名单里（跟 asAt 同一课：漏登记＝刷新即丢）。 */
      watch: { until: 0, lastLeakAt: 0 },
      watchNextAt: 0,
      /* 抽字符（#/glyph，2026-11-19）：QQ 幸运字符口径的集邮账，按人各一本
         （glyphRoot 懒补厂，形状由 js/glyph.js 现场清洗）。
         ⚠ 这只桶也在 load 白名单里（跟 dailylife/gifts/asAt 同一课：
           漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。 */
      glyphs: {},
      seen: {},
      daily: null,
      /* 今日留言按联系人各一本；daily/dailyLog 只留给老档迁移。 */
      dailyByCid: {},
      dailyLogByCid: {},
      dailyLog: [],
      /* 表情收纳的架子（2026-11-18，按联系人一本）：{ c0: { like: [...], want: [...] } }。
         条目＝{ t: 卡内容（真图是 idb:<key>）, cat: 哪一类, book: 公用/专属, n: 记过几次, at: 最后一次 }。
         这里只记「TA 用过的那张」，字节不进主档（真图仍是钥匙）。 */
      stkFav: {},
      /* 商场常用分类（2026-11-22 定折叠机制，2026-11-24 扩常用位）：
         数组＝按最近使用排序的类名，只露前几枚，其余收进「更多」。
         **全局一本，不按联系人**——挑东西的习惯是我自己的，跟这会儿聊的是谁无关。
         脏值/已下线的类由 XZ.giftRecentCats() 现场洗掉。
         ⚠ 2026-11-24：出厂从四枚扩到九枚——穿戴/香气/洗护/数码/手作五个新柜台用户当场看不见，
         加在「更多」后面等于白加；chips 是横滚＋「更多」sticky 钉右端，多露几枚不会挤掉折叠入口。
         九枚＝日常 ＋ 五个新柜台 ＋ 原三枚（睡眠/照顾/书房）；吃食四类与出门/运动/花草/陪伴仍收在更多里。
         ⚠ 顺序要「新柜台紧跟在日常后面」：390 宽的 chips 区一屏只放得下 4~5 枚，
         把新柜台排在睡眠/照顾/书房后头，它们照样在屏外（2026-11-24 截图实测，量具补了可视区断言）。
         老档「恰好是旧出厂四枚」在 XZ.load 里一次性升到这九枚；用户点过排过序的一个不碰。
         ⚠ 在 load 白名单里（跟 stkFav/glyphs 同一课：漏登记＝刷新即丢）。 */
      giftRecentCats: ['日常', '穿戴', '香气', '洗护', '数码', '手作', '睡眠', '照顾', '书房'],
      /* 我加的商品（2026-11-24，商场自定义柜台）：全局一本，只装用户亲手添的
         {id:'g_custom_…',name,emoji,fen,cat,wish,imgRef}。跟出厂 XZ.GIFTS 硬隔离；
         图片只留 idb: 钥匙，字节在 IndexedDB。
         ⚠ 在 load 白名单里（跟 giftRecentCats/gifts 同一课：漏登记＝刷新即丢）。 */
      myShopGoods: [],
      /* 礼物柜（2026-11-29 批量购入）：全局一本 `{ [gid]: qty }`，装**买进来还没送**的礼物。
         这是「库存」不是「账本」——送出去就扣掉；已送出的历史仍在 data.gifts。
         gid 必须是 XZ.allGifts() 里有的，qty 1~99，最多 200 种；图片仍只留 idb: 钥匙。
         ⚠ 在 load 白名单里（跟 myShopGoods/giftRecentCats 同一课：漏登记＝刷新即丢）。 */
      giftStock: {},
      /* 我添的外卖菜品：{id:'wm_custom_…',name,emoji,fen,cat,note,imgRef}。
         全局一本，图片只留 idb: 钥匙；跟商场自添商品分开记账。 */
      myTakeoutGoods: [],
      /* TA 自动送礼的日账（2026-11-28 照 mochi 心意集市拆出）：
         { cid:{d:本地日期键,n:今天送了几件} }。它与我送礼后的回话无关，
         只在用户发消息后独立掷一次；default 5%、每天最多 3 件。
         ⚠ 在 load 白名单里，漏登记＝刷新即丢。 */
      giftAutoDay: {},
      /* 外卖（2026-11-22，底栏第六枚）：按人一本的订单账
         { c0: [ {id, shopId, shop, items, fen, note, to, placedAt, stepAt, status, replied} ] }。
         钱仍走 settings.rpWalletByCid 那一本（跟红包/礼物同一条「余额」）；
         stepAt＝接单/路上/送到三个绝对时刻，刷新后接着算，不存倒计时。
         ⚠ 在 load 白名单里（跟 gifts/asAt 同一课：漏登记＝刷新即丢）。 */
      takeout: {},
      /* TA 请你吃外卖的钟与日额度（2026-11-24）：
         { at:{cid: 下次掷签的绝对时刻}, day:{cid:{d:本地日期键,n:今天点了几顿}} }。
         存时刻不存 setTimeout —— 刷新、切后台回来接着算（asAt 同口径）。
         ⚠ 在 load 白名单里（跟 takeout/asAt 同一课：漏登记＝刷新即丢）。 */
      takeoutAuto: { at: {}, day: {} },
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
      /* 通话里的动静·TA 自己挑的频率档（2026-11-30 用户口径「频率要做多种档，联系人自行选择」）：
         callBoostBy[cid]＝这位联系人自己挑的那一档（'chatty'|'steady'|'quiet'），
         首次读到时加权随机落签并落盘——像每个人都有自己的通话习惯，不是共用一把尺子。
         钉档（auto 之外的 boostStyle）在 settings.call / callSettingsBy 的 boostStyle 里，
         这只桶只存「TA 自己挑的」。读侧一律走 XZ.callBoostOf / XZ.callBoostPick。
         ⚠ 这只桶在 load 白名单里（漏登记＝刷新即丢，callSettingsBy 同一课），
         删联系人时随人收走（dropContact 那串名单）。 */
      callBoostBy: {},
      /* 夜间免打扰（2026-11-20，言字卡 night 同口径）：夜里 23:00–07:00（固定窗）
         这一档只拦【TA 主动】——主动开口／主动来信／日程往聊天里推的那一句／
         抽字符／拆盲盒／催上架；你发消息他照回，回信照到（判据见各 tick 里的闸）。
         mode：ask 每晚问我 / auto 到点自动开 / off 不用了；
         on＝现在开着（by: manual 手动｜auto 到点；到点开的那档出窗自动解，
         手动开的留着但出窗本来就不生效）；askedDay＝这一晚问过了（夜键，见 nightNightKey）。
         ⚠ night 在 load 白名单里（漏登记＝刷新即丢，callAt 同一课）。 */
      night: { mode: 'ask', on: false, by: '', exp: '', askedDay: '' },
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
        /* APK 后台通知的声音/震动档（2026-11-28）：all＝响铃＋震动 / vibrate＝只震动 /
           silent＝静音。原生侧据此挑通知渠道；浏览器 Notification 没这能力，只在 APK 露出。
           走 settings 整格存档，不用另进 load 白名单。 */
        notifyMode: 'all',
        /* 前台横幅最多几行／要不要画 × 关闭钮（言字卡 deskPopRows / deskPopCloseToggle 同口径）。 */
        deskPopRows: 2,
        deskPopClose: false,
        notif: false,
        stickers: 1,
        theme: 'glass',
        season: 'winter',
        /* 静音模式（2026-11-20）：主闸，管全站出声的地方——消息音、来电铃、
           按钮触点音、语音播放；只改音量不暂停你主动点的歌。
           随 settings 整格进存档，老档缺键＝没静音。开关在侧边栏底栏那枚图标钮。 */
        muted: false,
        /* 天气背景音（2026-11-26）：换天气时自动放一层很轻的底噪，出厂开、音量 30。
           用户口径「要安静的氛围和声音」——它是陪着窗外的那一层，不是主角。
           跟总闸 muted 是两件事：静音只把声音让掉，这一档的开关与音量原样留着。
           settings 整桶在 load 白名单里，老档缺键＝出厂值，不另设迁移桶。 */
        wxNoise: { on: true, vol: 30 },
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
           这几组出厂值照言字卡 v32.2.9 对齐；判定在 view-chuanxun 的 reply 链与
           core 的 XZ.asTick，这里只存数。
           · quoteProb  TA 回话有概率引用你最近一条话（言字卡 doQuote 同口径）。
           · rcProb/rcRefix  TA 一批回话落地后有概率把最后一条**原地撤回**
             （kind:'revoke'，长按菜单同一种改写），撤了还有概率补发一句。
             只认普通文本/媒体气泡——红包、礼物、占卜、邀请卡不撤。
           · rnOn/rnProb + rnTipOn/rnTipProb  已读不回：回话钟到点先掷这一把，
             中了不写字、只落一行系统话（「对方已读不回」；连续第 2 次起按
             rnTipProb 换一句小注，四句照言字卡原文）。保底＝上一轮没回，
             这一轮这枚骰子不掷、必回（等待已压到 45 秒内），连着的不回最多一次。
           ⚠ 2026-11-28 按用户口径删掉「话没说出口」（原 strayOn/strayProb）：
             删后 TA 不再有「有句话没说出口」那种只落一行、不回话的形态；
             老档残留的这两个键不再读（load 不登记、判定不看），等同没这功能。
           quick 档（「让对方继续说」）不掷这枚骰子——点了没反应是本仓零容忍一族。 */
        quoteProb: 30,
        rcProb: 25,
        rcRefix: 35,
        rnOn: true,
        rnProb: 20,
        rnTipOn: true,
        rnTipProb: 35,
        /* 被监视状态（2026-11-30）：全站随机的「有人正看着这些对话」时段。
           只存在全局这一本（不按人分桶）——被看见的是所有会话之间的关系。
             on      是否允许进入监视期；
             pct     每次点检进入监视的概率（0～100）；
             minMin~maxMin  两次点检的间隔（分钟）；
             durMin~durMax  每一次监视持续多久（分钟）；
             quotePct 监视期里 TA 回话改成「引用别处的话」的概率；
             leakPct  监视期里 TA 把别处的一段转给当前会话的概率。
           设定与判定在 core 的 XZ.watchCfg/watchSet/watchTick；
           串话的取词与落卡在 view-chuanxun（那边的可引白名单与计账都在）。 */
        watch: { on: true, pct: 25, minMin: 30, maxMin: 120, durMin: 5, durMax: 15, quotePct: 40, leakPct: 25 },
        /* TA 主动开口（言字卡 as*「主动发送」同口径）：没人理他也会按
           minMin~maxMin 分钟排一次钟，到点掷 pct，中了自己说 minN~maxN 条。
           钟在 core.js 的 XZ.asTick（mailTick 同骨架），时刻记 data.asAt[cid]
           （按人各一条，load 白名单已登记）。老档缺键＝出厂值，零迁移。
           出厂区间 1~10 分（2026-11-19 用户口径：言字卡的 1~5 对单联系人站太密）。 */
        asChat: { on: true, pct: 30, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 18 },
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
        /* 开屏窗外的背景图（2026-11-26 十六改）：用户批量传的一小组照片，存的是
           本机钥匙数组（['idb:bootbg-xxx', …]），字节在 IndexedDB，入口在
           「这台设备 → 开屏图片」（app.js 的 XZ.openBootPic）；每次开屏随机抽一张。
           空数组＝没传，窗外不摆任何图、也不下雪，只留一句引导去传图。
           settings 跟着存档走，导出到别的机器时钥匙指向的字节不在那边，
           js/boot.js 读不到就退空窗+引导，不会卡住。
           ⚠ 老档的 bootPic（单张字符串）在 load 里一次性搬进 bootPics 后摘掉。 */
        bootPics: [],
        /* ---------- 红包（2026-11-18 照 mochi 的发红包设计） ----------
           余额**按人一本**（2026-11-19 用户三诉「每个联系人和我各自默认 100 万」）：
           my＝我的、ta＝这位联系人的，各 1,000,000 元（单位**分**，整数才不会漂）。
           运行时账本在 rpWalletByCid[cid]，各人互不串；rpWallet 那本全局账只留作
           老档与外部兼容，不再参与收发。发红包扣发的人，领取/退回/过期进同一本。 */
        rpWallet: { my: 100000000, ta: 100000000 },
        rpWalletByCid: {},
        rpAuto: { pct: 4, daily: 5 },
        rpDay: { day: '', n: 0 },
        /* TA 自动送礼物（2026-11-28）：与「我送礼后 TA 回一句」彻底分开。
           用户发消息后独立掷一次，默认 5%、每天最多 3 件；夜里与群聊不触发。
           开关在权限中心 giftAuto，日账在 data.giftAutoDay。 */
        giftAutoCfg: { pct: 5, daily: 3 },
        /* TA 请你吃外卖（2026-11-24）：按人各排一次钟，到点掷 pct，
          中了就从 TA 的余额里付钱，给这一位点一顿送到你这边。
          出厂 开（权限中心 takeoutAuto 默认开）· 35% · 2~6 小时 · 一天最多 1 顿；
          老档缺键＝出厂值（跟 rpAuto 同族，零迁移）。
          ⚠ 参数只放这里，开关只在 perm 桶，两处不存副本。 */
        takeoutAutoCfg: { pct: 35, minMin: 120, maxMin: 360, daily: 1 },
        /* ---------- 联系人行为权限中心（2026-11-19） ----------
           抽屉顶部那一枚入口管的是「TA 会自己做什么、回话会玩什么花样」，
           不是把原来的参数再抄一份。这里只放**没有布尔总闸**的那几项；
           已有总闸的（asChat.on / mail.on / dailyMsg.on / deco.on / multiCard.on /
           rnOn / tsOn）权限中心直接读写原来那枚键，两边永远同一份账。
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

  /* 群成员名单规整（2026-11-21；2026-11-26 补三位按成员设置）：
     [{id, name, nick?, voice?, bh?}]，id 不能空。
     normContact 与 setContact（编辑器整份重存）共用这一把尺——
     新增字段必须在这里落形，否则刷新就没了。
     · nick＝群里单独称呼（署名、@、导出都认它）；
     · voice＝这一位在群里的朗读音色（空＝用他自己那一份）；
     · bh＝群内记号，只给管理界面看，不参与判定。 */
  function normMembers(arr) {
    var out = [];
    (Array.isArray(arr) ? arr : []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var mid = String(x.id || '').trim();
      if (!mid) return;
      var one = { id: mid, name: String(x.name == null ? '' : x.name).trim() };
      ['nick', 'voice', 'bh'].forEach(function (k) {
        if (typeof x[k] === 'string') one[k] = x[k].trim().slice(0, 24);
      });
      out.push(one);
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
      /* 这一位的通知声音档（2026-11-28）：''＝跟随全局；all/vibrate/silent。
         每个联系人独立一本，APK 侧按 cid 建自己的通知渠道——不同人的消息
         不能共用一个渠道，否则声音根本改不动（安卓渠道 importance 不可变）。 */
      notifyMode: (c.notifyMode === 'all' || c.notifyMode === 'vibrate' || c.notifyMode === 'silent')
        ? c.notifyMode : '',
      /* 这一位单独选的通知铃声 URI；空＝跟随系统默认。 */
      notifyRingtone: typeof c.notifyRingtone === 'string' ? c.notifyRingtone.slice(0, 500) : '',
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
      /* player（一起听，2026-11-26 已退场）整格照收：只为兼容老存档留着，
         运行时没有任何入口读它；代码在 _retired/js/player.js，要接回时仍用原清洗口径。 */
      /* dailylife / dlCustom / dlLib / dlPreset / gifts（日程、老自添日程卡、日程字卡库、礼物册）：
         之前漏在白名单外——存档写进去了，load 时整桶扔掉，刷新即丢。
         量具 tools/_smoke_dl_lib.cjs 实抓：自添的日程句刷新后不见了。
         dlCustom 是老桶（2026-11-20 起由 dlLib 接手，load 里搬完就摘）。 */
         ['me', 'settings', 'chats', 'xinxun', 'xinxunByCid', 'seen', 'daily', 'dailyLog', 'dailyByCid', 'dailyLogByCid', 'cardSrc', 'player', 'stkFav', 'myStk', 'myPoke',
           'dailylife', 'dlCustom', 'dlLib', 'dlPreset', 'gifts', 'giftRecentCats', 'myShopGoods', 'giftStock', 'myTakeoutGoods', 'giftAutoDay', 'glyphs', 'deco', 'cdDraw', 'boxPool', 'boxes', 'boxArchive', 'cabinet', 'spirit', 'period', 'anniv', 'calls', 'minimax', 'callAt', 'night', 'callSettingsBy', 'callBoostBy', 'takeout', 'takeoutAuto', 'cxReplyAtByCid', 'mailReplyAtByCid', 'mailReplyToByCid', 'voiceDur'].forEach(function (k) {
        if (raw[k] === undefined || raw[k] === null) return;
        if (typeof raw[k] === 'object' && !Array.isArray(raw[k]) && d[k] && typeof d[k] === 'object') {
          /* 整包导入是别人的字：__proto__/constructor/prototype 这几枚键不能进
             Object.assign（改到的是原型不是数据）。chats 那本账再按条目洗一遍：
             条目不是对象、msgs 不是数组的整条重建，别让坏档把 XZ.chat().msgs
             之类的读法带崩；形状对的条目原样保留，下面的迁移照旧走。 */
          var src = {};
          Object.keys(raw[k]).forEach(function (kk) {
            if (kk === '__proto__' || kk === 'constructor' || kk === 'prototype') return;
            var vv = raw[k][kk];
            if (k === 'chats' && (!vv || typeof vv !== 'object' || Array.isArray(vv) || !Array.isArray(vv.msgs))) {
              vv = { id: kk, msgs: [] };
            }
            src[kk] = vv;
          });
          d[k] = Object.assign(d[k], src);
        } else {
          d[k] = raw[k];
        }
      });
      /* 混合快照：老 daily 与新 dailyByCid 同时存在时，按人桶已有空壳不能挡住旧正文。 */
      if (raw.daily && typeof raw.daily === 'object' && raw.daily.d && raw.daily.text) {
        d.dailyByCid = d.dailyByCid || {};
        var oldDailyOwner = (d.contacts && d.contacts[0] && d.contacts[0].id) || 'c0';
        if (!d.dailyByCid[oldDailyOwner] || !d.dailyByCid[oldDailyOwner].text) {
          d.dailyByCid[oldDailyOwner] = raw.daily;
        }
      }
      if (Array.isArray(raw.dailyLog)) {
        d.dailyLogByCid = d.dailyLogByCid || {};
        var oldDailyLog = d.dailyLogByCid.c0 || (d.dailyLogByCid.c0 = []);
        raw.dailyLog.forEach(function (e) {
          if (!e || typeof e !== 'object' || !e.d) return;
          if (!oldDailyLog.some(function (x) { return x && x.d === e.d; })) oldDailyLog.push(e);
        });
        oldDailyLog.sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
        if (oldDailyLog.length > 400) oldDailyLog.splice(0, oldDailyLog.length - 400);
      }
      if (raw.xinxun && typeof raw.xinxun === 'object' && !Array.isArray(raw.xinxun)) {
        d.xinxunByCid = d.xinxunByCid || {};
        if (!d.xinxunByCid.c0) d.xinxunByCid.c0 = raw.xinxun;
      }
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
      /* 商场常用分类出厂从四枚扩到九枚（2026-11-24 用户要新柜台默认可见）。
         判据＝恰好是旧出厂那四枚、顺序也一字不差；用户点过任何一类都会触发
         giftCatUse 把那类提到队首（顺序就变了），所以「恰好旧形状」必然是没动过的档。
         动过的一键不碰：他自己排的常用位，不替他做主。 */
      var OLD_GIFT_RECENT = ['日常', '睡眠', '照顾', '书房'];
      if (Array.isArray(raw.giftRecentCats) && raw.giftRecentCats.length === 4 &&
          OLD_GIFT_RECENT.every(function (c, i) { return raw.giftRecentCats[i] === c; })) {
        d.giftRecentCats = defaults().giftRecentCats.slice();
      }
      /* 开屏背景图从单张搬成一组（2026-11-26 十六改）：老档 settings.bootPic
         是一把 'idb:bootbg-xxx'，新档是 bootPics 数组。只认老键还在、新键还没
         用过的档——用户已经在面板里传过图的新档一个字不碰。搬完摘掉老键，
         别让同一把钥匙在 data 树里出现两遍（idbRefs 按引用认活字节，重复无害但脏）。 */
      if (raw.settings && typeof raw.settings === 'object' &&
          typeof raw.settings.bootPic === 'string' && raw.settings.bootPic &&
          (!Array.isArray(raw.settings.bootPics) || !raw.settings.bootPics.length)) {
        if (d.settings.bootPic) {
          d.settings.bootPics = [d.settings.bootPic];
          delete d.settings.bootPic;
        }
      } else if (!Array.isArray(d.settings.bootPics)) {
        d.settings.bootPics = [];
      }
      delete d.settings.bootPic;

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
      /* 上次导出的时刻也是裸数字，照 mailNextAt 那一条验数再接回：脏档里的字符串
         不能混进来（stWhen 拿它 new Date 会出 Invalid Date），老档缺键＝0＝还没导过。 */
      if (typeof raw.lastExportAt === 'number' && isFinite(raw.lastExportAt) && raw.lastExportAt > 0) {
        d.lastExportAt = raw.lastExportAt;
      }
      /* 信箱那两只钟是顶层的裸数字，不在上面那份白名单里，得单独接回来——
         漏了它，刷新一次「下一封大约什么时候到」就重新掷一遍，永远等不到。 */
      if (typeof raw.mailNextAt === 'number' && isFinite(raw.mailNextAt)) d.mailNextAt = raw.mailNextAt;
      if (typeof raw.mailReplyAt === 'number' && isFinite(raw.mailReplyAt)) d.mailReplyAt = raw.mailReplyAt;
      if (typeof raw.mailReplyCid === 'string') d.mailReplyCid = raw.mailReplyCid;
      if (raw.mailReplyAtByCid && typeof raw.mailReplyAtByCid === 'object' && !Array.isArray(raw.mailReplyAtByCid)) {
        Object.keys(raw.mailReplyAtByCid).forEach(function (k) {
          var v = raw.mailReplyAtByCid[k];
          if (k && typeof v === 'number' && isFinite(v) && v > 0) d.mailReplyAtByCid[k] = v;
        });
      }
      if (raw.mailReplyToByCid && typeof raw.mailReplyToByCid === 'object' && !Array.isArray(raw.mailReplyToByCid)) {
        d.mailReplyToByCid = {};
        Object.keys(raw.mailReplyToByCid).forEach(function (k) {
          var v = raw.mailReplyToByCid[k];
          if (k && k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && typeof v === 'string' && v) {
            d.mailReplyToByCid[k] = v;
          }
        });
      }
      if (d.mailReplyAt > 0 && d.mailReplyCid && !d.mailReplyAtByCid[d.mailReplyCid]) {
        d.mailReplyAtByCid[d.mailReplyCid] = d.mailReplyAt;
      }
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
      /* 被监视状态的两只钟（2026-11-30）：只接干净数字，脏档丢掉由 watchTick 重排。 */
      if (raw.watch && typeof raw.watch === 'object' && !Array.isArray(raw.watch)) {
        if (typeof raw.watch.until === 'number' && isFinite(raw.watch.until) && raw.watch.until > 0) {
          d.watch.until = raw.watch.until;
        }
        if (typeof raw.watch.lastLeakAt === 'number' && isFinite(raw.watch.lastLeakAt) && raw.watch.lastLeakAt > 0) {
          d.watch.lastLeakAt = raw.watch.lastLeakAt;
        }
        /* 这一轮是谁在看（2026-11-30）：只接非空字符串，联系人没了由 watchTick 重挑。 */
        if (typeof raw.watch.by === 'string' && raw.watch.by) d.watch.by = raw.watch.by;
        /* 小框探头（2026-11-30）：本段留意期已探过几次、下次什么时候掷签。 */
        if (typeof raw.watch.peekN === 'number' && isFinite(raw.watch.peekN) && raw.watch.peekN > 0) {
          d.watch.peekN = raw.watch.peekN;
        }
        if (typeof raw.watch.peekNextAt === 'number' && isFinite(raw.watch.peekNextAt) && raw.watch.peekNextAt > 0) {
          d.watch.peekNextAt = raw.watch.peekNextAt;
        }
        if (raw.watch.seen && typeof raw.watch.seen === 'object' && !Array.isArray(raw.watch.seen)) {
          d.watch.seen = {
            kind: typeof raw.watch.seen.kind === 'string' ? raw.watch.seen.kind : '',
            cid: typeof raw.watch.seen.cid === 'string' ? raw.watch.seen.cid : '',
            name: typeof raw.watch.seen.name === 'string' ? raw.watch.seen.name : '',
            text: typeof raw.watch.seen.text === 'string' ? raw.watch.seen.text : '',
            at: (typeof raw.watch.seen.at === 'number' && isFinite(raw.watch.seen.at)) ? raw.watch.seen.at : 0
          };
        }
      }
      if (typeof raw.watchNextAt === 'number' && isFinite(raw.watchNextAt) && raw.watchNextAt > 0) {
        d.watchNextAt = raw.watchNextAt;
      }
      /* 回话在途钟：新档按 cid 各一条，老档的单槽搬进 c0 对应的那一本。 */
      function normCxReply(r) {
        if (!r || typeof r !== 'object' || Array.isArray(r) ||
            typeof r.at !== 'number' || !isFinite(r.at) ||
            typeof r.cid !== 'string' || !r.cid) return null;
        var o = { cid: r.cid, at: r.at, dice: r.dice === true };
        if (typeof r.triggerAt === 'number' && isFinite(r.triggerAt)) o.triggerAt = r.triggerAt;
        if (r.silent === '' || r.silent === 'rn') o.silent = r.silent;
        else if (r.silent === 'stray') o.silent = '';
        /* 断点续发（2026-12-01）：TA 一批话说到一半被重载/进程被杀截断时，
           已经排好的剩下几条就挂在这笔账上（≤8 条、每条 ≤4000 字，只收真字符串）。
           ⚠ 漏接＝回来只剩前半批、后半批凭空消失（用户报「联系人说到一半停住」）。 */
        if (Array.isArray(r.plan)) {
          var pl = r.plan.filter(function (x) { return typeof x === 'string' && x && x.length <= 4000; }).slice(0, 8);
          if (pl.length) o.plan = pl;
        }
        if (typeof r.primary === 'string' && r.primary && r.primary.length <= 64) o.primary = r.primary;
        return o;
      }
      if (raw.cxReplyAtByCid && typeof raw.cxReplyAtByCid === 'object' && !Array.isArray(raw.cxReplyAtByCid)) {
        Object.keys(raw.cxReplyAtByCid).forEach(function (k) {
          var o = normCxReply(raw.cxReplyAtByCid[k]);
          if (o && o.cid === k) d.cxReplyAtByCid[k] = o;
        });
      }
      var oldCxReply = normCxReply(raw.cxReplyAt);
      if (oldCxReply) {
        d.cxReplyAt = oldCxReply;
        if (!d.cxReplyAtByCid[oldCxReply.cid]) d.cxReplyAtByCid[oldCxReply.cid] = oldCxReply;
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

  /* 联系人行为设置：全局只作出厂默认，byCid 存这一位的稀疏覆盖。 */
  var BEHAVIOR_OBJECT_KEYS = ['mail', 'asChat', 'dailyMsg', 'multiCard', 'deco', 'rpAuto', 'giftAutoCfg', 'takeoutAutoCfg', 'perm'];
  var BEHAVIOR_SCALAR_KEYS = ['replyMin', 'replyMax', 'bubbles', 'csTriggerName', 'csNormal',
    'rnOn', 'rnProb', 'rnTipOn', 'rnTipProb', 'pokeProb', 'stickerProb', 'imageProb',
    'voiceProb', 'emojiProb', 'kaomojiProb', 'quoteProb', 'rcProb', 'rcRefix',
    'stkLikePct', 'quoteLetterPct', 'mentionChatPct', 'msgDelete', 'urgeMode', 'urgeAt',
    'letterMode', 'tsOn', 'tsMin', 'tsMax', 'heroFade', 'urgeNextAt', 'urgeAt', 'urgeSeen', 'boxGap'];
  XZ.settingsOf = function (cid) {
    cid = cid || XZ.contactId();
    var base = XZ.data.settings || {};
    var over = (base.byCid && base.byCid[cid]) || {};
    var out = {};
    Object.keys(base).forEach(function (k) { if (k !== 'byCid') out[k] = base[k]; });
    Object.keys(over).forEach(function (k) { out[k] = over[k]; });
    BEHAVIOR_OBJECT_KEYS.forEach(function (k) {
      if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k])) out[k] = over[k];
    });
    return out;
  };
  XZ.behaviorOf = function (cid) {
    cid = cid || XZ.contactId();
    var base = XZ.data.settings || {};
    base.byCid = base.byCid || {};
    base.byCid[cid] = base.byCid[cid] || {};
    var over = base.byCid[cid];
    BEHAVIOR_SCALAR_KEYS.forEach(function (k) {
      if (base[k] !== undefined && !Object.prototype.hasOwnProperty.call(over, k)) over[k] = base[k];
    });
    BEHAVIOR_OBJECT_KEYS.forEach(function (k) {
      if ((base[k] || over[k]) && (!over[k] || typeof over[k] !== 'object' || Array.isArray(over[k]))) {
        over[k] = Object.assign({}, base[k] || {});
      }
    });
    return over;
  };
  XZ.settingSet = function (cid, key, value) {
    cid = cid || XZ.contactId();
    XZ.data.settings.byCid = XZ.data.settings.byCid || {};
    XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {};
    XZ.data.settings.byCid[cid][key] = value;
  };
  XZ.settingPatch = function (cid, key, patch) {
    cid = cid || XZ.contactId();
    XZ.data.settings.byCid = XZ.data.settings.byCid || {};
    XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {};
    XZ.data.settings.byCid[cid][key] = Object.assign({}, XZ.data.settings[key] || {}, XZ.data.settings.byCid[cid][key] || {}, patch || {});
  };

  /* 落盘：存不下（配额满、隐私模式禁用 localStorage）时**不能再装作存好了**。
     以前 catch 里什么都不做，结果「上传的背景照当场看着换上了，刷新又回去了」——
     用户只会觉得上传没生效。现在记一枚 saveBad，flush 把成败交回调用方，
     换图那几处据此弹一句话（别让人第二天才发现丢了）。 */
  var saveT = null, saveBad = false, saveAt = 0, saveBadNotified = false;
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
      /* 老全局桶只用于迁移；运行时真值在按人分桶，别把同一份内容再序列化一份。 */
      var oldXinxun = d.xinxun, oldDaily = d.daily, oldDailyLog = d.dailyLog;
      try { d.xinxun = undefined; d.daily = undefined; d.dailyLog = undefined; } catch (e) {}
      try { localStorage.setItem(KEY, JSON.stringify(d)); }
      catch (e) { okMain = false; }
      d.xinxun = oldXinxun; d.daily = oldDaily; d.dailyLog = oldDailyLog;
      if (pics) d.profile.pics = pics;
    }
    var wasBad = saveBad;
    saveBad = !(okMain && okPics);
    /* 存不下时不能再装作没事（2026-11-30）：信件改成一封不删之后，主档可能真的写不进去。
       只在「由好变坏」那一拍派一次 xz:store-full，让信箱页提示先导出备份——
       每 120ms 的防抖落盘不能每次都吵一句。恢复了就解锁，下次还能再报。 */
    if (saveBad && !wasBad && !saveBadNotified) {
      saveBadNotified = true;
      try { document.dispatchEvent(new CustomEvent('xz:store-full')); } catch (e) {}
    }
    if (!saveBad) saveBadNotified = false;
    return okMain && okPics;
  }
  XZ.saveBad = function () { return saveBad; };
  XZ.save = function () {
    var now = Date.now();
    /* 滑杆一路拖会把 120ms 尾随钟每次往后推，永远不落盘。记下第一次挂起的
       时刻，等过 600ms 就直接写一次（最多等这么久），这一轮落完再重新起钟。 */
    if (saveT && now - saveAt > 600) {
      clearTimeout(saveT);
      saveT = null; saveAt = 0;
      persist();
      return;
    }
    if (saveT) clearTimeout(saveT);
    else saveAt = now;
    saveT = setTimeout(function () {
      saveT = null; saveAt = 0;
      persist();
    }, 120);
  };
  XZ.flush = function () {
    if (saveT) { saveT = null; saveAt = 0; clearTimeout(saveT); }
    return persist();
  };
  /* 导入/清空会直接替换存储：只取消旧待写，不能先把旧 XZ.data 写回去。 */
  XZ.cancelSave = function () {
    if (saveT) { saveT = null; saveAt = 0; clearTimeout(saveT); }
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
    { id: 'giftAuto',  group: 'initiative', name: 'TA 自动送礼物',     desc: '你说话后独立按概率挑一件送你',     go: { p: 'rp', tab: 'chat', a: 'TA 自动送礼物' }, key: '' },
    /* TA 请你吃外卖（2026-11-24）：另一个「主动花钱」的口子——红包是回话顺手发，
       这一枚是隔一阵按概率点一顿送到你这边；钱都从 TA 的余额里扣。 */
    { id: 'takeoutAuto', group: 'initiative', name: 'TA 请你吃外卖',   desc: '隔一阵按概率给你点一顿',         go: { p: 'rp', tab: 'chat', a: 'TA 请你吃外卖' }, key: '' },
    { id: 'dlAuto',    group: 'initiative', name: '日程自动更新',       desc: '日程那三句隔几小时自己换',       key: '' },
    { id: 'glyph',     group: 'initiative', name: 'TA 抽到字符',       desc: '隔 2~5 小时抽一枚字符给你（每天最多 2 枚）', key: '' },
    { id: 'box',       group: 'initiative', name: 'TA 来抽你的周边',   desc: '隔一阵来你的周边架拆你上架的周边', key: '' },
    { id: 'cabinet',   group: 'initiative', name: 'TA 来摆柜子',       desc: '把拆到的周边摆进柜子', key: '' },
    /* TA 自己买周边（2026-11-20 夜起家，2026-11-21 扩成四渠道）：不从 TA 上架的池子里出，
       是自己花自己的钱买的日常——逛店（确定性）、网购（等快递）、定制（等工期）三条路
       都归这一枚开关；抽赏那条路归 box（来抽我的周边）。
       与 box 是两条手：一条是「来我这儿拆」，一条是「自己上街入手」。 */
    { id: 'shop',      group: 'initiative', name: 'TA 自己去买周边',   desc: '隔一阵自己逛店、网上下单、定制谷子——花自己的余额', key: '' },

    { id: 'multiCard', group: 'manner',     name: '多字卡拼成一句',     desc: '一条回话可能由几张卡拼成',       go: { p: 'rp', tab: 'chat', a: '多字卡拼句' }, key: 'multiCard.on' },
    { id: 'rnOn',      group: 'manner',     name: '已读不回',           desc: '偶尔看见了先不回你',             go: { p: 'rp', tab: 'chat', a: '回不回那一轮' }, key: 'rnOn' },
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
  XZ.permOn = function (id, cid) {
    var m = PERM_MAP[id];
    if (!m) return true;
    var s = XZ.settingsOf(cid);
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
  /* 写一枚权限：有原键的写回对应行为设置，没有的落这一位的 perm 桶。 */
  XZ.permSet = function (id, on, cid) {
    var m = PERM_MAP[id];
    if (!m) return;
    cid = cid || XZ.contactId();
    var yes = !!on;
    if (m.key) {
      var parts = m.key.split('.');
      if (parts.length === 1) XZ.settingSet(cid, parts[0], yes);
      else {
        var patch = {};
        patch[parts[1]] = yes;
        XZ.settingPatch(cid, parts[0], patch);
      }
    } else {
      var p = {}; p[id] = yes;
      XZ.settingPatch(cid, 'perm', p);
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
  XZ.permSetMany = function (map, cid) {
    cid = cid || XZ.contactId();
    Object.keys(map).forEach(function (id) {
      var m = PERM_MAP[id];
      if (!m) return;
      var yes = !!map[id];
      if (m.key) {
        var parts = m.key.split('.');
        if (parts.length === 1) XZ.settingSet(cid, parts[0], yes);
        else {
          var patch = {};
          patch[parts[1]] = yes;
          XZ.settingPatch(cid, parts[0], patch);
        }
      } else {
        var p = {}; p[id] = yes;
        XZ.settingPatch(cid, 'perm', p);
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
    /* 放大镜（2026-11-27）：抽屉搜索与字卡库搜索共用这一枚，24 格 / 1.5 细线，
       别再在页面里另画一副。v131 字卡库顶栏曾误用 XZ.icon.search 而这里没注册，
       真机渲染出字面量 undefined，故收进全局图标表统一给两处取。 */
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.8" cy="10.8" r="6.2"/><path d="m15.4 15.4 4.4 4.4"/></svg>',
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

  /* ---------- 手势收编（2026-11-28） ----------
     最近 110ms 的横向速度（px/ms）。旧版各处拿 Date.now()-按下时刻 摊平均，
     按住一会儿再甩就被摊薄、速度闸失效；只取近端样本才跟「松手那一下」一致。
     供全站横滑翻页（swipe-nav.js）与抽屉侧滑（app.js）共用同一把尺。 */
  XZ.recentSpeed = function (samples) {
    if (!samples || samples.length < 2) return 0;
    var a = samples[0], b = samples[samples.length - 1];
    var dt = b.t - a.t;
    return dt > 0 ? Math.abs(b.x - a.x) / dt : 0;
  };
  /* 长按统一收尾：计时到只**置旗**，真正的动作等松手（window 捕获层 pointerup）再跑。
     ⚠ 铁律（2026-11-22 红米 K80 两次实报）：手指还按着不许拆触摸目标所在的 DOM——
       hash 换页／closeDrawer／整表重画都算。计时即开那几处全改到这里。
     pointercancel（来电横幅／系统手势抢走）＝不进，也不吞下一次点击。
     吞 click 只挂在 el 自己身上、一次性且 300ms 后自摘：不会像全局时间闸那样
     把下一跳合法点击一起吃掉。contextmenu 一律先挡住原生菜单（WebView 会顺势进
     文本选择态）；opts.ctx==='mouse' 时桌面右键就地开（触屏仍走松手那条路）。

       opts.ms      长按毫秒，默认 500
       opts.slop    手指蹭动容忍，默认 8
       opts.hit(e)  返回真值算这一按有效，命中信息交给 fire
       opts.fire(hit, x, y)  松手后执行的动作
       opts.ctx     true（默认，只挡）／'mouse'（桌面右键就地开）／false（不挡）
       opts.click   false 不吞 click，默认吞
     返回 dispose()，cleanup 里调一次即可。 */
  XZ.holdPress = function (el, opts) {
    if (!el || !opts || typeof opts.fire !== 'function') return function () {};
    var ms = opts.ms || 500;
    var slop = opts.slop == null ? 8 : opts.slop;
    var timer = null, fired = false, hit = null, px = 0, py = 0, mouse = false;
    var disarm = null, swallowT = null;

    function stop() { if (timer) { clearTimeout(timer); timer = null; } }
    function unarm() { if (disarm) { disarm(); disarm = null; } }
    function run(h, x, y) { try { opts.fire(h, x, y); } catch (e) {} }
    function swallow() {
      if (opts.click === false) return;
      var cap = function (e) {
        el.removeEventListener('click', cap, true);
        e.preventDefault();
        e.stopPropagation();
      };
      el.addEventListener('click', cap, true);
      clearTimeout(swallowT);
      swallowT = setTimeout(function () { el.removeEventListener('click', cap, true); }, 300);
    }
    function arm(h, x, y) {
      fired = true;
      var up = function () {
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', cancel, true);
        disarm = null;
        swallow();      /* 一次性 capture，不靠 fired 等 click */
        fired = false;  /* 复位：下一次裸右键不会被误判成「还在按」 */
        run(h, x, y);
      };
      var cancel = function () {
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', cancel, true);
        disarm = null;
        fired = false;   /* cancel 回滚：不吞下一次点击 */
      };
      disarm = function () {
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', cancel, true);
        disarm = null;
      };
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', cancel, true);
    }
    function down(e) {
      /* 右键的 pointerdown（button=2）也要记下 pointerType，后面的 contextmenu
         才知道这是桌面那一支、可以就地开。 */
      mouse = e.pointerType === 'mouse';
      if (e.button && e.button !== 0) return;
      stop(); unarm();
      fired = false;
      hit = opts.hit ? opts.hit(e) : true;
      if (!hit) return;
      px = e.clientX; py = e.clientY;
      timer = setTimeout(function () {
        timer = null;
        var h = hit; hit = null;
        if (!h) return;
        fired = true;
        arm(h, px, py);   /* 只置旗，动作等松手 */
      }, ms);
    }
    function move(e) {
      if (!timer) return;
      if (Math.abs(e.clientX - px) > slop || Math.abs(e.clientY - py) > slop) { stop(); hit = null; }
    }
    function end() { stop(); hit = null; }
    function ctx(e) {
      if (opts.ctx === false) return;
      e.preventDefault();
      if (opts.ctx !== 'mouse') return;
      var h = opts.hit ? opts.hit(e) : true;
      if (!h) return;
      /* 手上有正在按的一按＝触屏长按冒的原生菜单：只挡，动作等松手那条路。
         裸 contextmenu（桌面右键、量具与辅助技术都这么派）＝就地开。 */
      if (!mouse && !fired && !timer) {
        swallow(); run(h, e.clientX, e.clientY);
        return;
      }
      if (!mouse) return;
      stop(); unarm();
      swallow(); run(h, e.clientX, e.clientY);
    }
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', end, true);
    el.addEventListener('pointercancel', end, true);
    el.addEventListener('pointerleave', end, true);
    if (opts.ctx !== false) el.addEventListener('contextmenu', ctx, true);
    function dispose() {
      stop(); unarm(); clearTimeout(swallowT);
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', end, true);
      el.removeEventListener('pointercancel', end, true);
      el.removeEventListener('pointerleave', end, true);
      if (opts.ctx !== false) el.removeEventListener('contextmenu', ctx, true);
    }
    var api = dispose;
    /* 滚动时只取消当前这一按，监听器留着（下次还能长按）；cleanup 才调 dispose。 */
    api.cancel = function () { stop(); unarm(); hit = null; fired = false; };
    return api;
  };
  /* ---------- 打字保光标（2026-11-28 全站收编，2026-11-29 补强） ----------
     病根（ask.js 2026-11-26／11-27 两轮真机实抓）：input 回调里只要动了
     兄弟节点的显隐（hidden/display 切换、flex 行重排），正在输入的那只
     输入框盒子跟着变——安卓 WebView 与桌面输入法都把「聚焦元素尺寸变了」
     当一次打断，在回调**之后**把光标甩到 value 末尾，正在打的字就被塞到
     最末。同步 setSelectionRange 白补，要下一帧与 120ms 后再补。
     所以两条腿：
       ① 显隐一律走 layout 中性（visibility／恒占位），见 muse-views.css v157；
       ② 每个会碰 DOM 的 input 回调都包一层 XZ.keepCaret，真被挪了就补回去。
     ⚠ 2026-11-29：输入法那次甩光标发生在回调**之后**——回调里量不到盒子变没变，
     旧版只在「回调自己把选区挪了／盒子变了」时才排补拍，安卓上仍有漏网的
     （用户复报聊天输入栏还是插不进中间）。现在只要焦点还在、值没变，一律在
     下一帧与 120ms 后各补一次：platform 晚一步甩的光标也收得回来；用户真用
     手指挪了光标也不会被抢——`put` 只在值仍是同一串时补，真挪过（值变了）
     立刻放手。
     inp        聚焦中的输入框
     fn         原本的回调（改状态／重画），可为 null
     composing  e.isComposing——组词那一下连重排都不能有，直接不跑 fn
     （ask.js 出题稿纸那排是第一处用例，那排按钮的显隐已改 visibility）。 */
  /* ---------- 用户亲手碰光标的记号（2026-12-01 四修） ----------
     补拍 put 有个自伤：打完一个字、马上点句子中间想接着插——点上去之后
     **值没变**（动的只是选区），120ms 的 put 就把光标抢回句尾，于是
     「怎么插都在最末」。而且点输入框、拖输入法的光标把手都**不派任何
     指针事件给页面**，put 毫无察觉。所以全站记一枚「用户亲手碰过这只框」
     的记号：userCaret＝最近一次可信的手动光标动作（时刻＋元素）；
     lastInputAt＝该元素最近一次 input 回调（供 selectionchange 分拣）。
     put 一看记号比回调新，立刻撒手——用户摆的光标就是他要的光标。 */
  var userCaret = { el: null, at: 0 };
  var lastInputAt = new WeakMap();
  var composingNow = false;      /* 组词中的 selectionchange 全是临时态，别认 */
  var caretHook = null;          /* 下面输入法兜底 IIFE 挂进来：可信的选区变化也喂给 last */
  function isCaretField(el) {
    return el && el.nodeType === 1 && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA');
  }
  function noteUserCaret(el, t) {
    if (!isCaretField(el)) return;
    userCaret.el = el; userCaret.at = t || Date.now();
  }
  /* 点／按输入框本身＝在摆光标（按下就记，抢在平台甩之前） */
  document.addEventListener('pointerdown', function (e) { noteUserCaret(e.target); }, true);
  document.addEventListener('pointerup', function (e) { noteUserCaret(e.target); }, true);
  /* selectionchange 要两头分拣：平台甩光标也派它（离上一次 input 回调
     <150ms 的不算人挪，留给 put 补）；输入法光标把手拖动又只派它
     （没有任何指针事件）——所以按「离上次 input 够久」分拣：
     久的是人挪的，记下来还要喂给兜底那层的 last。 */
  document.addEventListener('selectionchange', function () {
    if (composingNow) return;
    var el = document.activeElement;
    if (!isCaretField(el)) return;
    var now = Date.now();
    var lastIn = lastInputAt.get(el) || 0;
    if (now - lastIn < 150) return;   /* 平台甩的那一下，别认 */
    noteUserCaret(el, now);
    if (caretHook) caretHook(el);
  }, true);

  XZ.keepCaret = function (inp, fn, composing) {
    if (composing) return;
    var focused = inp && document.activeElement === inp;
    if (!focused) { if (fn) fn(); return; }
    var s = inp.selectionStart, e = inp.selectionEnd, v = inp.value;
    var t0 = Date.now();
    lastInputAt.set(inp, t0);
    if (fn) fn();
    var moved = inp.selectionStart !== s || inp.selectionEnd !== e;
    var put = function () {
      if (document.activeElement !== inp || inp.value !== v) return;
      /* 四修：回调之后用户亲手碰过这只框（点了中间／拖了把手）＝
         现在的选区就是他要的，别再补拍抢回去 */
      if (userCaret.el === inp && userCaret.at > t0) return;
      if (inp.selectionStart === s && inp.selectionEnd === e) return;
      try { inp.setSelectionRange(s, e); } catch (err) {}
    };
    if (moved) put();
    /* 不再拿 moved/resized 当开关：输入法那次甩光标在回调之后，回调里量不到。
       只要还聚焦、值没变，就排两拍补（put 自己会再核一遍值/焦点）。 */
    requestAnimationFrame(put);
    setTimeout(put, 120);
  };
  /* ---------- 输入法把新字插到句末的兜底（2026-11-30 用户第三报） ----------
     现象（用户两张真机图）：在句子中间点好位置（光标把手停在「交」后），
     打中文提交后那一个字却跑到整句末尾。
     ⚠ 这不是 keepCaret 能补的：字已经落到末尾，补选区等于承认这个错位置。
     真机时序是「组词开始时位置还对，提交那一下平台把插入点挪到 value 末尾」，
     于是新串成了「原串 + 追加」。这里在 capture 阶段（先于页面自己的
     compositionend / input 回调读到 value）兜两种情形：
       A 组词开始时光标已甩到末尾，而刚才那个可信位置还在中间
         → 先把光标放回去，再让输入法组词；
       B 提交后 value 恰好是「原串 + 追加」，组词起点却在中间
         → 把追加的那一小段挪回组词起点。
     三道判据同时成立才动手：只认 INPUT/TEXTAREA、只认纯追加、只认起点不在
     末尾。桌面浏览器、正常输入法、正当的句尾输入，一个字都不会被搬走。 */
  (function () {
    var TA = { INPUT: 1, TEXTAREA: 1 };
    var last = null;          /* 即时可信选区：{ el, v, s, e }（点的、键盘挪的、打完的） */
    var selStable = null;     /* 选区快照：{ el, v, s, e, at }——selectionchange 记的，带时刻 */
    var base = null;          /* 组词开始那一刻：{ el, v, s, e } */

    function field(el) {
      return el && el.nodeType === 1 && TA[el.tagName || ''] ? el : null;
    }
    function remember(el) {
      el = field(el);
      if (!el || document.activeElement !== el) return;
      last = { el: el, v: el.value, s: el.selectionStart, e: el.selectionEnd };
    }
    /* 用户点的位置、拖的光标、键盘挪的，都算「可信位置」——
       A 判据靠它区分「平台甩到末尾」和「用户自己点到末尾」。
       ⚠ 指针抬起后隔一拍再记：WebView 常常在 touchup 之后才把光标落到位。 */
    document.addEventListener('pointerup', function (e) {
      var el = e.target;
      setTimeout(function () { remember(el); }, 0);
      setTimeout(function () { remember(el); }, 60);
    }, true);
    document.addEventListener('click', function (e) { remember(e.target); }, true);
    document.addEventListener('focusin', function (e) { remember(e.target); }, true);
    document.addEventListener('keyup', function (e) {
      /* 输入法的 229 keyup 别记：组词中间态会把可信位置污染掉，case A 就瞎了 */
      if (e.keyCode === 229 || e.isComposing) return;
      remember(document.activeElement);
    }, true);
    /* 可信的 selectionchange（远离上一次 input、非组词）只记快照不写 last——
       输入法光标把手拖动不派指针事件，只有这条路能把「人挪的位置」记上账；
       但平台甩光标也派它，所以用的时候还要看它「稳不稳」（trustedPos）。 */
    caretHook = function (el) {
      if (!el || document.activeElement !== el) return;
      selStable = { el: el, v: el.value, s: el.selectionStart, e: el.selectionEnd, at: Date.now() };
    };
    /* 这一笔该落在哪：优先一块**稳定的**快照（人挪的、离现在 >250ms、串没变），
       否则用 last；都不行返回 null。250ms 这道门是分水岭——平台甩光标和
       commit 是同一口气（相差几毫秒），人拖把手到落笔中间隔得远。 */
    function trustedPos(el, v) {
      var now = Date.now();
      if (selStable && selStable.el === el && selStable.v === v
          && selStable.s <= v.length && now - selStable.at > 250) {
        return { s: selStable.s, e: Math.min(selStable.e, v.length) };
      }
      if (last && last.el === el && last.v === v && last.s <= v.length) {
        return { s: last.s, e: Math.min(last.e, v.length) };
      }
      return null;
    }

    document.addEventListener('compositionstart', function (e) {
      composingNow = true;
      var el = field(e.target);
      if (!el) return;
      var s = el.selectionStart, e2 = el.selectionEnd;
      /* A：起点已被甩到末尾，可信位置却还在中间 → 放回去再组词 */
      var tp = trustedPos(el, el.value);
      if (tp && s === el.value.length && e2 === s && tp.s < el.value.length) {
        s = tp.s;
        e2 = Math.min(tp.e, el.value.length);
        try { el.setSelectionRange(s, e2); } catch (err) {}
      }
      base = { el: el, v: el.value, s: s, e: e2 };
    }, true);

    /* 前后两串只差「中间多插了一段」时，返回插入点与插入段；替换/删除返回 null。
       真机上平台还可能「字插对了、只是把光标甩到末尾」——那种也要认出来。 */
    function pureInsert(before, after) {
      if (after.length <= before.length) return null;
      var n = before.length, i = 0;
      while (i < n && before.charAt(i) === after.charAt(i)) i++;
      var j = 0;
      while (j < n - i && before.charAt(n - 1 - j) === after.charAt(after.length - 1 - j)) j++;
      return { at: i, ins: after.slice(i, after.length - j) };
    }

    /* 非组词路径的句尾兜底（2026-12-01 四修）：很多中文输入法点**联想条**落词
       不走组词事件，直接 commitText——平台要是刚好把光标甩到了末尾，字就
       落在最末，composition 那套兜底（case A/B）全程不在场。这里对同样的
       三道判据补一份：只认纯句尾追加、只认可信位置还在中间、只认现在
       选区被甩到了末尾。正当的句尾输入一个字都不会被搬走。 */
    function fixAppend(el) {
      var l = last;
      if (!l || l.el !== el || document.activeElement !== el) return;
      var v = el.value;
      if (!v || v === l.v) return;
      var d = pureInsert(l.v, v);
      if (!d || !d.ins) return;                    /* 替换/删除，不猜 */
      if (d.at < l.v.length) { remember(el); return; }   /* 插在中间＝插对了 */
      if (el.selectionStart !== v.length || el.selectionEnd !== v.length) return;
      var tp = trustedPos(el, l.v);
      var s = tp ? tp.s : l.s, e2 = tp ? tp.e : l.e;
      if (s >= l.v.length || s >= d.at) return;    /* 本来就在句尾打，正当 */
      var fixed = l.v.slice(0, s) + d.ins + l.v.slice(e2);
      var back = s + d.ins.length;
      try { el.value = fixed; } catch (err) { return; }
      try { el.setSelectionRange(back, back); } catch (err) {}
      last = { el: el, v: fixed, s: back, e: back };
      var put = function () {
        if (document.activeElement !== el || el.value !== fixed) return;
        if (el.selectionStart === back && el.selectionEnd === back) return;
        try { el.setSelectionRange(back, back); } catch (err) {}
      };
      requestAnimationFrame(put);
      setTimeout(put, 120);
    }

    document.addEventListener('compositionend', function (e) {
      composingNow = false;
      var b = base; base = null;
      var el = field(e.target);
      if (!b || !el || b.el !== el) return;
      var v = el.value;
      if (!v || v === b.v) return;                 /* 取消了组词，没落字 */
      var d = pureInsert(b.v, v);
      if (!d || !d.ins) return;                    /* 替换/删除，不猜 */
      var caret = d.at + d.ins.length;             /* 这一笔本来该停的位置 */
      var atEnd = el.selectionStart === v.length && el.selectionEnd === v.length;
      if (d.at < b.v.length) {
        /* 字插在中间（插对了）——只有光标被甩到末尾时补一下，不动字 */
        if (!atEnd || caret >= v.length) { last = { el: el, v: v, s: el.selectionStart, e: el.selectionEnd }; return; }
        try { el.setSelectionRange(caret, caret); } catch (err) {}
        last = { el: el, v: v, s: caret, e: caret };
        requestAnimationFrame(function () {
          if (document.activeElement === el && el.value === v && el.selectionStart === v.length) {
            try { el.setSelectionRange(caret, caret); } catch (err) {}
          }
        });
        setTimeout(function () {
          if (document.activeElement === el && el.value === v && el.selectionStart === v.length) {
            try { el.setSelectionRange(caret, caret); } catch (err) {}
          }
        }, 120);
        return;
      }
      /* 平台把字接到了末尾（d.at === b.v.length）。组词起点也在末尾＝正当追加；
         起点在中间＝那次甩光标，把追加段搬回组词起点。
         ⚠ 值我们改过，页面随后的 compositionend/input 回调读 el.value 就是对的，
           不需要再派一遍事件。 */
      if (b.s >= b.v.length || b.s >= d.at) { last = { el: el, v: v, s: el.selectionStart, e: el.selectionEnd }; return; }
      var fixed = b.v.slice(0, b.s) + d.ins + b.v.slice(b.e);
      var back = b.s + d.ins.length;          /* 搬回来之后光标该停的位子 */
      try { el.value = fixed; } catch (err) { return; }
      try { el.setSelectionRange(back, back); } catch (err) {}
      last = { el: el, v: fixed, s: back, e: back };
      /* 平台那次甩光标可能又晚一步：值没变就再补两拍 */
      var put = function () {
        if (document.activeElement !== el || el.value !== fixed) return;
        if (el.selectionStart === back && el.selectionEnd === back) return;
        try { el.setSelectionRange(back, back); } catch (err) {}
      };
      requestAnimationFrame(put);
      setTimeout(put, 120);
    }, true);

    document.addEventListener('input', function (e) {
      /* 组词中 value 是临时串，别当成可信位置；非组词的 input 先过一遍句尾兜底 */
      if (e.isComposing) return;
      var el = field(e.target);
      if (el) fixAppend(el);
      remember(e.target);
    }, true);
  })();
  /* v139→v140 手感：松手回弹的一下「Q」。由 sound.js 的全局触点委托调用
     （那里已经判住滑动／长按／输入框，不重复造第二条监听器）。
     ⚠ 只动独立变换属性 scale，绝不碰 transform——.cx-hero-reveal / .cx-ava 那类
       靠 transform 定位或手势的控件会被 transform 动画整个搬走。scale 与 transform
       是两套独立属性，相乘合成，因此原有 :active 的 scale(.985) 压缩照旧生效。
     ⚠ scale 写「两个值」才有 Q 弹：先横压竖拉（按下），再横伸竖压（过冲），最后回 1。
       比单一 scale 更像按在一颗软东西上，不是整块均匀放大。
     ⚠ CSS 的 reduced-motion 全局 kill switch 只管 CSS 动画，管不到 WAAPI，这里必须自己判。
     ⚠ 动画自带回收，不挂类、不改 DOM；「手指按着时不拆触摸目标 DOM」的铁律照旧。 */
  XZ.qPop = function (el, big, strong) {
    if (!el || typeof el.animate !== 'function') return;
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      /* 三档：整行宽的条目收着弹（别顶出容器）；开关类给足形变配「弹开/弹合」；其余标准。 */
      var kf = big
        ? [{ scale: '0.98 1.01', offset: 0 }, { scale: '1.012 .995', offset: .55 }, { scale: '1 1', offset: 1 }]
        : strong
          ? [{ scale: '0.92 1.06', offset: 0 }, { scale: '1.07 .94', offset: .55 }, { scale: '1 1', offset: 1 }]
          : [{ scale: '0.94 1.04', offset: 0 }, { scale: '1.05 .96', offset: .55 }, { scale: '1 1', offset: 1 }];
      el.animate(kf, { duration: 280, easing: 'cubic-bezier(.2,1.45,.35,1)' });
    } catch (e) {}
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
  /* 头像 src 白名单（2026-11-26）：整包导入能把任意字符串塞进 avatar，
     早先直接拼进 '<img src="' + a + '"' 的写法，一条 " onerror=… 就能跑出来。
     只放 data:image/、blob: 与同源 http(s)，其余当没头像、回落默认人形。
     用正则不用 new URL：畸形串进 new URL 会抛，头像渲染不该被一条脏档带崩。 */
  function safeSrc(v) {
    if (typeof v !== 'string' || !v) return '';
    var ok = false;
    if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(v)) ok = true;
    else if (/^blob:/i.test(v)) ok = true;
    else if (/^https?:\/\//i.test(v) && typeof location !== 'undefined' && location.host) {
      var m = /^(https?):\/\/([^\/?#:]+)(:\d+)?(?=[\/?#]|$)/i.exec(v);
      if (m) {
        var sch = m[1].toLowerCase();
        var port = m[3] ? m[3].slice(1) : (sch === 'https' ? '443' : '80');
        var lp = location.port || (location.protocol === 'https:' ? '443' : '80');
        ok = sch + ':' === location.protocol.toLowerCase() &&
          m[2].toLowerCase() === location.hostname.toLowerCase() && port === lp;
      }
    }
    if (!ok) return '';
    if (typeof XZ.esc === 'function') return XZ.esc(v);
    /* XZ.esc 在本文件靠后定义；真赶上初始化期调用也不能把引号漏出去。 */
    return String(v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  XZ.faceHTML = function (cid) {
    var c = XZ.contact(cid);
    /* 群头像（2026-11-21，言字卡 groupAvatarHTML 同形）：成员各自的聊天头像
       2×2 拼格，至多四格；没头像/人已删的格子落默认人形，一格成员都没有＝单枚默认。
       挂 class 而不是直接 <img>，格子排法交给 CSS（muse-views.css v78）。
       单聊那支一字未动。 */
    if (c.kind === 'group') {
      /* 2026-11-26：群编辑器里上传过头像就用那一张；没传才回 2×2 拼格。
         走同一把 safeSrc，老档没这一键／脏值都自然落回拼格（量具那条还在）。 */
      var groupAva = safeSrc(c.avatar);
      if (groupAva) return '<img src="' + groupAva + '" alt="">';
      var cells = XZ.membersOf(c.id).slice(0, 4).map(function (mm) {
        var ava = '';
        var list = XZ.contacts();
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === mm.id) { ava = safeSrc(list[i].avatar); break; }
        }
        return '<span class="gava-cell">' + (ava ? '<img src="' + ava + '" alt="">' : XZ.face()) + '</span>';
      });
      if (!cells.length) return XZ.face();
      return '<span class="group-ava g' + cells.length + '">' + cells.join('') + '</span>';
    }
    var a = safeSrc(c.avatar);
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
    var a = safeSrc(m.avatar);
    return a ? '<img src="' + a + '" alt="">' : XZ.face();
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
    var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var el = node.nodeType === 1 ? node : node.parentNode;
        if (!el || el.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
        if (TA_SKIP_TAG[el.nodeName] || (el.closest && el.closest(TA_SKIP))) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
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
  /* 整页重画的观察器闸门（2026-11-26）：繁體档有两枚全页 MutationObserver
     （这里换称呼、lang.js 转繁），一次 innerHTML 重画两枚各走一遍树。批量替换
     的地方先用 XZ.domBatch 把它们摘掉，收尾再接回——中间那段改动不再触发回调。 */
  var domObs = [];
  XZ.registerDomObserver = function (disc, conn) {
    domObs.push({ disc: disc, conn: conn });
  };
  XZ.domBatch = function (fn) {
    var i, live = [];
    for (i = 0; i < domObs.length; i++) {
      live.push(domObs[i]);
      try { domObs[i].disc(); } catch (e) {}
    }
    try { return fn(); } finally {
      for (i = 0; i < live.length; i++) { try { live[i].conn(); } catch (e) {} }
    }
  };

  /* 后到的文案：弹层、抽屉、现画的清单都在首屏之后才进 DOM，
     挂一枚观察器兜住——只订阅 childList（taPaint 改的是 characterData，不会自己触发自己）。
     换人／改称呼时屏上那批旧节点不重画，另由 app.js 再补一发整壳重画。 */
  (function watchTa() {
    if (typeof MutationObserver !== 'function') return;
    var app = document.getElementById('app');
    if (!app) return;
    var opts = { childList: true, subtree: true };
    var obs = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var added = list[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var nd = added[j];
          if (!nd || nd.nodeType !== 1 || nd.id === 'chatList') continue;
          /* [data-no-conv] 是语言层的逃生口，那底下的字归 lang.js 管也不归这枚管；
             早退，别为它白走一次 textContent + TreeWalker。 */
          if (nd.closest && (nd.closest('[data-no-conv]') || nd.closest(TA_SKIP))) continue;
          var tx = nd.textContent || '';
          if (tx.indexOf('他') >= 0 || tx.indexOf('TA') >= 0) XZ.taPaint(nd);
        }
      }
    });
    obs.observe(app, opts);
    if (XZ.registerDomObserver) XZ.registerDomObserver(function () { obs.disconnect(); }, function () { obs.observe(app, opts); });
  })();

  XZ.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* 抬头「摊成整页」钮（2026-12-01，用户：「全屏的按钮没有任何设计，一个莫名其妙的方框」）。
     · 商场那枚 .gf-full 此前**一条样式都没有**＝浏览器默认按钮：灰底 rgb(240,240,240)
       ＋2px 黑边＋直角＋13.5px 黑字，比标题还重，就是用户圈的那个方框。
     · 外卖那枚 .wm-full-btn 挂在 .stk-x 上，跟旁边的「收起」长得一模一样（11px 灰字），
       四个字「搜索/订单/我的菜/全屏」平铺一行，读不出哪个是「摊开」。
     现在两处共用这一枚：四角括号向外（与抽屉「全屏模式」同一形状，同语义同一个图标）
     ＋26px 轻玻璃圆钮（材质照 .stk-books：--card-2 底＋--edge-hair 内描边）。
     它与旁边文字「收起」分成两层：圆钮＝把这一屏摊成整页，文字＝退出。
     ⚠ 这是次要操作：别加实底强调色、别写回「全屏查看」四个字（半屏抬头放不下第二串字）。 */
  XZ.hdExpandHTML = function (act, label) {
    var t = XZ.esc(label || '摊成整页');
    return '<button class="hd-exp" type="button" data-act="' + XZ.esc(act) + '" aria-label="' + t + '" title="' + t + '">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M9.4 4H5.9C4.85 4 4 4.85 4 5.9V9.4"/><path d="M14.6 4h3.5c1.05 0 1.9.85 1.9 1.9V9.4"/>' +
      '<path d="M20 14.6v3.5c0 1.05-.85 1.9-1.9 1.9H14.6"/><path d="M4 14.6v3.5c0 1.05.85 1.9 1.9 1.9H9.4"/>' +
      '</svg></button>';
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
  /* 图是异步换地址的：换人、清图后早先那把钥匙的 Promise 还可能晚到。
     两条路各记一个代次，只有最新的一拍准落 paintVar，旧图不许再挂回根变量。 */
  var chatPicGen = 0, callPicGen = 0;
  XZ.applyChatPic = function () {
    var gen = ++chatPicGen;
    var L = (XZ.lookOf && XZ.lookOf(XZ.contactId ? XZ.contactId() : '')) || {};
    var bg = (L.bg && typeof L.bg === 'object') ? L.bg : {};
    var key = (Array.isArray(bg.gallery) && bg.gallery[bg.active]) || '';
    if (key && XZ.media && XZ.media.url) {
      Promise.resolve(XZ.media.url(key)).then(function (u) {
        if (u && gen === chatPicGen) paintVar('--cx-img', u, 'data-cx');
      }).catch(function () {});
      return;
    }
    paintVar('--cx-img', XZ.pics().chuanxun, 'data-cx');
  };

  /* 通话背景（2026-11-29）：美化「背景」那一块自己传的一张，铺在通话层 .call-bg 上。
     字节跟壁纸同一条路进 IndexedDB，data 里只留钥匙；没传就把变量摘掉，
     通话层 CSS 会回落到旧的「聊天的图」——老账号不用动也能照旧显示。 */
  XZ.applyCallPic = function () {
    var gen = ++callPicGen;
    var L = (XZ.lookOf && XZ.lookOf(XZ.contactId ? XZ.contactId() : '')) || {};
    var CB = (L.callbg && typeof L.callbg === 'object') ? L.callbg : {};
    var key = CB.key || '';
    if (key && XZ.media && XZ.media.url) {
      Promise.resolve(XZ.media.url(key, CB.inline || undefined)).then(function (u) {
        if (u && gen === callPicGen) paintVar('--callbg-img', u, 'data-callbg');
      }).catch(function () {});
      return;
    }
    paintVar('--callbg-img', '', 'data-callbg');
  };

  /* ---------- 聊天美化 v2（2026-11-21）：每联系人可覆盖 ----------
     settings.look 仍是全局默认；settings.lookByCid[cid] 是稀疏覆盖（只写改过的组）。
     「方案库」存 settings.look.schemes（全局，跟着整包导出走）。
     ⚠ 只合并这一张清单里的组——lookTab / lookScope / schemes / custom（自己调）
     这些是流程与全局账，按人覆盖没有意义，别塞进来。 */
  var LOOK_GROUPS = ['cust', 'ext', 'bg', 'callbg', 'me', 'ta', 'radius', 'qstyle', 'veil'];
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
    /* 通话背景的字节在本机 IndexedDB，钥匙换台机器就对不上了——跟壁纸相册的
       数组一样不进导入；本机存的方案照旧能被 beautyApply 原样还原。 */
    if (out.callbg && typeof out.callbg === 'object') delete out.callbg;
    /* 只剩这一组时 out 已被清空，不能再拿循环里留下的 any=true 骗过导入口。 */
    return Object.keys(out).length ? out : null;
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
    var shortcutDirty = false;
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
      if (n && n !== c.name) { c.name = n; shortcutDirty = true; }
    }
    if (patch.sign !== undefined) c.sign = String(patch.sign || '').trim();
    if (patch.avatar !== undefined && String(patch.avatar || '') !== c.avatar) {
      c.avatar = String(patch.avatar || ''); shortcutDirty = true;
    }
    /* 称呼：只认 'he' / 'she'，别的（含空串）都是「没设置」。
       传 undefined＝这次不动它（编辑面板没开这一格时别把它抹掉）。 */
    if (patch.gender !== undefined) c.gender = (patch.gender === 'he' || patch.gender === 'she') ? patch.gender : '';
    if (patch.notifyRingtone !== undefined) c.notifyRingtone = String(patch.notifyRingtone || '').slice(0, 500);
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
    if (shortcutDirty && XZ.apkShortcutsSync) { try { XZ.apkShortcutsSync(true); } catch (e) {} }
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
    var deletedXinxun = XZ.data.xinxunByCid && XZ.data.xinxunByCid[id];
    list.splice(i, 1);
    if (XZ.data.chats) delete XZ.data.chats[id];
    if (XZ.data.cardSrc) delete XZ.data.cardSrc[id];
    XZ.groups().forEach(function (g) {
      if (g.scope === 'own' && g.contactId === id) { g.scope = 'public'; g.contactId = ''; }
    });
    /* 这一位的私人账随人一起收；用户自己建的字卡与「我的」册不在这里。 */
    ['dailyByCid', 'dailyLogByCid', 'gifts', 'glyphs', 'deco', 'cdDraw', 'boxes',
      'cabinet', 'spirit', 'anniv', 'callSettingsBy', 'callBoostBy', 'takeout', 'xinxunByCid',
      'dailylife', 'giftAutoDay'].forEach(function (k) {
      if (XZ.data[k] && typeof XZ.data[k] === 'object') delete XZ.data[k][id];
    });
    if (deletedXinxun && XZ.data.xinxun === deletedXinxun) XZ.data.xinxun = null;
    if (Array.isArray(XZ.data.letters)) XZ.data.letters = XZ.data.letters.filter(function (x) { return !x || XZ.letterCid(x) !== id; });
    if (Array.isArray(XZ.data.calls)) XZ.data.calls = XZ.data.calls.filter(function (x) { return !x || x.cid !== id; });
    if (XZ.data.dlLib && XZ.data.dlLib.own) delete XZ.data.dlLib.own[id];
    if (XZ.data.misc) {
      if (Array.isArray(XZ.data.misc.status)) XZ.data.misc.status.forEach(function (g) {
        if (g && g.scope === 'own' && g.contactId === id) { g.scope = 'public'; g.contactId = ''; }
      });
      if (Array.isArray(XZ.data.misc.statusLog)) XZ.data.misc.statusLog = XZ.data.misc.statusLog.filter(function (x) { return !x || x.cid !== id; });
    }
    if (XZ.data.mailAt) delete XZ.data.mailAt[id];
    if (XZ.data.asAt) delete XZ.data.asAt[id];
    if (XZ.data.takeoutAuto) {
      if (XZ.data.takeoutAuto.at) delete XZ.data.takeoutAuto.at[id];
      if (XZ.data.takeoutAuto.day) delete XZ.data.takeoutAuto.day[id];
    }
    if (XZ.data.seen) delete XZ.data.seen['chat:' + id];
    if (XZ.data.minimax && XZ.data.minimax.voiceByCid) delete XZ.data.minimax.voiceByCid[id];
    if (XZ.data.settings) {
      if (XZ.data.settings.byCid) delete XZ.data.settings.byCid[id];
      if (XZ.data.settings.lookByCid) delete XZ.data.settings.lookByCid[id];
      if (XZ.data.settings.rpWalletByCid) delete XZ.data.settings.rpWalletByCid[id];
    }
    if (XZ.cxReplyDel) XZ.cxReplyDel(id);
    if (XZ.mailReplyDel) XZ.mailReplyDel(id);
    if (XZ.data.activeChat === id) XZ.data.activeChat = list[0].id;
    if (XZ.permApply) { try { XZ.permApply(); } catch (e) {} }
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
    /* 桌面小组件徽标收掉 + 长按图标「回给 <名字>」按最近会话换人（APK；其余平台空转）。
       切人喊一声最省事：这两口自己节流/判据，浏览器里摸不到桥就是 no-op。 */
    if (XZ.markChatSeen) { try { XZ.markChatSeen(hit.id); } catch (e) {} }
    if (XZ.apkWidgetSeen) { try { XZ.apkWidgetSeen(hit.id); } catch (e) {} }
    if (XZ.apkShortcutsSync) { try { XZ.apkShortcutsSync(); } catch (e) {} }
    if (XZ.permApply) { try { XZ.permApply(); } catch (e) {} }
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
  /* 这一位在群里的按成员设置（2026-11-26）：没设过返回 null。 */
  XZ.memberCfg = function (gid, senderId) {
    if (!gid || !senderId) return null;
    var ms = XZ.membersOf(gid);
    for (var i = 0; i < ms.length; i++) if (ms[i].id === senderId) return ms[i];
    return null;
  };
  /* 群里那一条消息署谁的名：群内单独称呼 > 活人现名（改名跟着改） > 快照（言字卡口径）。 */
  XZ.memberName = function (gid, senderId) {
    if (!senderId) return '';
    var cfg = XZ.memberCfg(gid, senderId);
    if (cfg && cfg.nick) return cfg.nick;
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) if (list[i].id === senderId) return list[i].name || '联系人';
    return (cfg && cfg.name) || '已退出的成员';
  };
  /* 群里的朗读音色：按成员设了的优先，没设就由调用方回落到他自己那一份。 */
  XZ.memberVoice = function (gid, senderId) {
    var cfg = XZ.memberCfg(gid, senderId);
    return (cfg && cfg.voice) || '';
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
     不能拿「此刻开着的会话」冒充收信人——言字卡 groupUsableFor 同一条课）。
     第三参 chat（2026-11-28，绑群配套）：这句话**落在哪本会话**——绑给群的专属
     只在那一本群里用得上；不给＝照旧按此刻开着的会话（回话链就是活会话，等价）。 */
  XZ.groupUsableFor = function (g, cid, chat) {
    if (!g || g.off) return false;
    var who = cid || XZ.contactId();
    var to = chat || XZ.contactId();
    var src = XZ.srcOf(who);
    if (g.scope === 'own') {
      /* 绑给群：这本专属属于那个群——群里谁开口都抽得到（言字卡 utils.js
         chatCardOwners 的群那一半；绑给成员的照旧只给那一位，#577 收窄不动）。 */
      if (XZ.isGroup && XZ.isGroup(g.contactId)) return g.contactId === to && XZ.srcOf(to).own !== false;
      return g.contactId === who && src.own !== false;
    }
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
     群里说话按**发言人自己**那一本收窄（言字卡 BUGS #577 同口径），显式传成员 cid。
     第三参 chat（2026-11-28 绑群配套）：这句话落在哪本会话——绑给群的专属按它判。 */
  XZ.pool = function (arg, cid, chat) {
    var out = [];
    var byGroup = arg && typeof arg === 'object' ? arg.group : '';
    XZ.groups().forEach(function (g) {
      if (!XZ.groupUsableFor(g, cid, chat)) return;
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
  XZ.pick = function (arg, cid, chat) {
    var pool = XZ.pool(arg, cid, chat);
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
  XZ.multiCfg = function (cid) {
    var s = XZ.settingsOf(cid);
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
  XZ.cardsPerBubble = function (cid) {
    var c = XZ.multiCfg(cid);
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
  XZ.joinCards = function (parts, forceSpace, cid) {
    var list = (parts || []).filter(function (x) { return x !== '' && x != null; });
    if (list.length <= 1) return list.join('');
    var c = XZ.multiCfg(cid);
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
  XZ.planReply = function (cap, cid, chat) {
    var s = XZ.settingsOf(cid);
    var n = 1 + Math.floor(Math.random() * Math.max(1, s.bubbles || 1));
    if (cap != null && cap > 0) n = Math.min(n, Math.max(1, Math.round(cap)));
    var out = [];
    for (var i = 0; i < n; i++) {
      var k = XZ.cardsPerBubble(cid);
      var parts = [];
      for (var j = 0; j < k; j++) { var c = XZ.pick('main', cid, chat); if (c) parts.push(c); }
      if (parts.length) out.push(XZ.joinCards(parts, false, cid));
    }
    return out;
  };

  /* 按类别抽一张：字卡库七类里，聊天回话的媒体掷签（XZ.bubbleMedia）用这一枚取卡。
     口径照 XZ.mailImgs 那条线：私有册子不进通用池，停用的组抽不到（groupUsableFor），
     池空返回 ''——掷中了没货就照常发字，**回话不会因此变空**。
     pickCatAt（2026-11-18）多带两枚：这张是从哪一本书（公用/专属）、哪个组抽出来的。
     表情收纳要凭这两枚把 TA 用过的卡归回原架子——只给一个字符串就不知道它属于谁。 */
  XZ.pickCatAt = function (cat, cid, chat) {
    var who = cid || XZ.contactId();
    var pool = [];
    XZ.groups().forEach(function (g) {
      if (!g || g.category !== cat) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who, chat)) return;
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
  XZ.bubbleMedia = function (cid, text, chat) {
    var s = XZ.settingsOf(cid);
    function hit(k, def, gate) {
      /* 权限中心的总闸在掷签之前：关掉时一颗骰子都不掷，概率原样留着。 */
      if (gate && !XZ.permOn(gate, cid)) return false;
      var v = s[k];
      var p = v == null ? def : Math.max(0, Math.min(100, Math.round(+v || 0)));
      return p > 0 && Math.random() * 100 < p;
    }
    function mediaOf(cat) {
      var p = XZ.pickCatAt(cat, cid, chat);
      if (!p || typeof p.card !== 'string' || p.card.indexOf(XZ.IDB_PREFIX) !== 0) return null;
      return { key: p.card.slice(XZ.IDB_PREFIX.length), card: p.card, book: p.book };
    }
    function textOf(cat) {
      var p = XZ.pickCatAt(cat, cid, chat);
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
    if (hit('voiceProb', 5, 'mediaWhole') && (k = mediaOf('语音'))) {
      /* 真时长优先（2026-11-30）：库里录的时候记了秒数就用它，
         老档/导入没记的才现掷一个展示值——不再让真语音配假秒数。 */
      var vd = XZ.voiceDurOf(k.card) || (1 + Math.floor(Math.random() * 9));
      return { text: '', extra: { kind: 'voice', media: k.key, dur: vd }, label: '[语音]',
        cat: '语音', card: k.card, book: k.book };
    }
    if (hit('emojiProb', 8, 'mediaWhole') && (t = textOf('emoji')))
      return { text: t.card, extra: null, label: t.card, cat: 'emoji', card: t.card, book: t.book };
    if (hit('kaomojiProb', 5, 'kaomoji') && (t = textOf('颜文字')) && text)
      return { text: XZ.joinCards([text, t.card], false, cid), extra: null, label: XZ.joinCards([text, t.card], false, cid),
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
  XZ.mediaReply = function (cid, chat) {
    if (XZ.permOn && !XZ.permOn('mediaWhole', cid)) return null;
    var who = cid || XZ.contactId();
    function mediaOf(cat) {
      var p = XZ.pickCatAt(cat, who, chat);
      if (!p || typeof p.card !== 'string' || p.card.indexOf(XZ.IDB_PREFIX) !== 0) return null;
      return { key: p.card.slice(XZ.IDB_PREFIX.length), card: p.card, book: p.book };
    }
    function textOf(cat) {
      var p = XZ.pickCatAt(cat, who, chat);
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
     落账、收纳、通知与 asSpeak 同一套，只是不再二次掷签。
     第三参 to（2026-11-28 #216 配套）：落点会话，与 asSpeak 同一套署名/横幅口径。 */
  XZ.asSpeakMedia = function (cid, med, to) {
    if (!med) return 0;
    to = to || cid;
    var grp = to !== cid;
    var extra = med.extra;
    if (grp) extra = Object.assign({}, extra || null, { sender: cid });
    XZ.push('ta', med.text, extra, to);
    if (XZ.stkFavCollect) XZ.stkFavCollect(cid, med);
    XZ.touch();
    var o = {
      title: XZ.contactName(to),
      body: (grp ? XZ.memberName(to, cid) + '：' : '') + (med.label || med.text),
      src: 'chat',
      uid: 'chat:' + to,
      cid: to,
      med: med,
      action: function () { XZ.notify.openChat(to); }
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
    var s = XZ.settingsOf(cid);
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
    if (!XZ.permOn('stkFav', cid)) return '';
    if (!med || typeof med !== 'object') return '';
    if (XZ.STK_FAV_CATS.indexOf(med.cat) < 0) return '';
    if (typeof med.card !== 'string' || !med.card) return '';
    /* 内联 data: 的真图不收（把一张大图钉进 localStorage）；面板里的卡都是 idb: 钥匙。 */
    if (/^data:/i.test(med.card)) return '';
    /* 已经在架子上的不再掷：同一张不许重复归入（含「换个架子再记一次」）。 */
    if (XZ.stkFavAt(cid, med.card, med.cat)) return '';
    var s = XZ.settingsOf(cid);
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
    var s = XZ.settingsOf(cid);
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
  XZ.mailCfg = function (cid) {
    var s = XZ.settingsOf(cid);
    var m = (s.mail && typeof s.mail === 'object') ? s.mail : {};
    var minMin = mailNum(m.minMin, 1, 1440, 1);
    /* 一封信几张卡：1~999（2026-11-20 照言字卡抬的，原先钉在 1~10＝信只有一两句话），
       出厂 10~25（2026-11-20 晚改小） */
    var minCards = mailNum(m.minCards, 1, 999, 10);
    var minImages = mailNum(m.minImages, 0, 9, 0);
    var replyMin = mailNum(m.replyMin, 1, 3600, 14);
    var c = {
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
    XZ.settingPatch(cid, 'mail', c);
    return XZ.settingsOf(cid).mail;
  };

  /* 写信能用的文本卡池（按**收信那一位**取）：
     主字卡 恒在；颜文字 / emoji 按上面两枚勾选叠加。
     图片卡是 idb: 钥匙，拼进正文只会印出乱码——挡在池外（言字卡 cardText 那把尺同口径）。
     private 的册子（秘密）不进通用池：TA 不该把秘密写进信里。 */
  XZ.letterPool = function (cid) {
    var c = XZ.mailCfg(cid);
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
    var c = XZ.mailCfg(cid);
    var pool = XZ.letterPool(cid);
    if (!pool.length) return '';
    var maxN = Math.min(c.maxCards, pool.length);
    var minN = Math.min(c.minCards, maxN);
    var n = minN + Math.floor(Math.random() * (maxN - minN + 1));
    var parts = [];
    for (var i = 0; i < n; i++) parts.push(pool[Math.floor(Math.random() * pool.length)]);
    /* 信内部那枚总闸关着＝只按空格拼（不借聊天页「拼接随机标点」） */
    return XZ.joinCards(parts, !c.punct, cid);
  };

  /* 信里夹的图（言字卡 _mbAttachImgs 同口径）：
     池＝这一位取得到的「表情包」（attachSticker）/「图片」（attachImage）两类真图；
     张数在下限~上限里现掷，顶到库里那么多张为止；同一封不夹同一张两次。
     返回的是卡里那把 `idb:key` 钥匙，展示时由页面换回地址。 */
  XZ.mailImgs = function (cid) {
    var c = XZ.mailCfg(cid);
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

  /* 列表与往来条共用的一行提要：跳过引用行，空信也不留空白。 */
  XZ.letterHead = function (m) {
    var lines = String((m && m.text) || '').split('\n');
    return lines.filter(function (x) { return x && x.indexOf('> ') !== 0; })[0] || lines[0] || '（空白的信）';
  };

  /* 一封回信所在的整条往来：沿 replyTo 找到最早那封，再把后续回信按时间接回来。
     只读真账，不新建关系字段；老信没有 replyTo 时就是单独一封。 */
  XZ.letterThread = function (m) {
    if (!m) return [];
    var book = XZ.letterBook(XZ.letterCid(m)), byId = {}, children = {};
    book.forEach(function (l) {
      if (!l || !l.id) return;
      byId[l.id] = l;
      if (l.replyTo) (children[l.replyTo] = children[l.replyTo] || []).push(l);
    });
    Object.keys(children).forEach(function (id) {
      children[id].sort(function (a, b) { return (a.t || 0) - (b.t || 0); });
    });
    var root = m, guard = 0;
    while (root && root.replyTo && byId[root.replyTo] && guard++ < 800) root = byId[root.replyTo];
    var out = [], seen = {};
    function walk(l) {
      if (!l || !l.id || seen[l.id]) return;
      seen[l.id] = 1;
      out.push(l);
      (children[l.id] || []).forEach(walk);
    }
    walk(root || m);
    return out.some(function (l) { return l.id === m.id; }) ? out : [m];
  };

  /* 读信纸上的往来条：最多七封，当前那封永远在中间；点一枚直接跳到同一册的另一封。 */
  XZ.letterThreadHTML = function (m) {
    var all = XZ.letterThread(m);
    if (all.length < 2) return '';
    var at = all.findIndex(function (l) { return l.id === m.id; });
    var start = Math.max(0, Math.min(all.length - 7, at - 3));
    var rows = all.slice(start, start + 7);
    return '<div class="lf-thread"><span class="lf-thread-t">往来</span><div class="lf-thread-list">' +
      rows.map(function (l) {
        var cur = l.id === m.id;
        return '<button type="button" class="lf-thread-item' + (cur ? ' is-current' : '') + '"' +
          (cur ? ' aria-current="true"' : '') + ' data-thread-jump="' + XZ.esc(l.id) + '">' +
          '<span>' + (l.from === 'me' ? '我' : XZ.contactName(XZ.letterCid(l))) + '</span>' +
          '<b>' + XZ.esc(XZ.letterHead(l)) + '</b><time>' + XZ.dayLabel(l.t) + '</time></button>';
      }).join('') + '</div></div>';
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
      XZ.letterThreadHTML(m) +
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

  /* 标为未读（2026-11-30）：误点开一封之后能退回去。只认来信——
     自己寄出的信 read 恒 true，标未读没有语义；「拆封才已读」的唯一入口仍是
     openLetterSheet，这一枚是它明确的反向操作，不是第二条清未读的路。 */
  XZ.letterMarkUnread = function (id) {
    var l = XZ.letterById(id);
    if (!l || l.from !== 'ta' || !l.read) return false;
    l.read = false;
    XZ.touch();
    return true;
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

  /* 带图的信箱包（2026-11-30）：老 mailExportText 只带 idb: 钥匙，换台机器
     夹图全成指不着的空壳，读信那头还静默吞掉。这一对把信里**真正用到**的字节
     读出来内联进 __mailMedia，导入时写回同一把钥匙的 IDB。
     ⚠ 只扫信件自身的 img / imgs，不碰字卡库、聊天、装扮的图，也不遍历整只 IDB。
     老包没有 __mailMedia 照样导入（media=0），老接口 mailExportText/mailImportText
     一字未动，旧量具与别处调用都不受影响。 */
  function mailRefsOf(l) {
    var out = [], seen = {};
    function add(v) {
      if (typeof v === 'string' && v.indexOf(XZ.IDB_PREFIX) === 0 && !seen[v]) { seen[v] = 1; out.push(v); }
    }
    if (l) { add(l.img); (Array.isArray(l.imgs) ? l.imgs : []).forEach(add); }
    return out;
  }
  XZ.mailExportBundle = function () {
    var letters = XZ.letters();
    var refs = {}, media = {}, chain = Promise.resolve();
    letters.forEach(function (l) { mailRefsOf(l).forEach(function (r) { refs[r] = 1; }); });
    Object.keys(refs).forEach(function (ref) {
      chain = chain.then(function () {
        /* idbGet 默认把 Blob 读回 dataURL——正是要内联进 JSON 的形状（core.js Blob 化口径）。 */
        return Promise.resolve(XZ.idbGet(ref.slice(XZ.IDB_PREFIX.length))).then(function (v) {
          if (typeof v === 'string' && v) media[ref] = v;
        }, function () {});
      });
    });
    return chain.then(function () {
      var got = Object.keys(media).length;
      var payload = {
        app: 'xuzika-mail', version: 2, exportedAt: Date.now(),
        count: letters.length, letters: letters
      };
      if (got) { payload.__mailMedia = media; payload.mediaCount = got; }
      return { text: JSON.stringify(payload, null, 2), media: got, missing: Object.keys(refs).length - got };
    });
  };
  /* 导入＝按老口径合并信件 + 串行写回图片字节（写不成不挡信件）。
     返回老字段 {added,skipped,bad} 原样，另加 {media,missing,settle} 给页面出提示。
     settle 是那条写回链，页面等它落定再说「带回来 N 张图」。 */
  XZ.mailImportBundle = function (text) {
    var raw;
    try { raw = JSON.parse(text); } catch (e) {
      return { added: 0, skipped: 0, bad: true, media: 0, missing: 0, settle: Promise.resolve() };
    }
    var base = XZ.mailImportText(text);
    if (base.bad) {
      return { added: 0, skipped: 0, bad: true, media: 0, missing: 0, settle: Promise.resolve() };
    }
    var media = (raw && typeof raw === 'object' && raw.__mailMedia && typeof raw.__mailMedia === 'object')
      ? raw.__mailMedia : {};
    var want = {}, have = Object.keys(media);
    have.forEach(function (r) { want[r] = 1; });
    (Array.isArray(raw.letters) ? raw.letters : []).forEach(function (l) {
      mailRefsOf(l).forEach(function (r) { if (!want[r]) want[r] = 1; });
    });
    var chain = Promise.resolve();
    have.forEach(function (ref) {
      chain = chain.then(function () {
        return Promise.resolve(XZ.idbSet(ref.slice(XZ.IDB_PREFIX.length), media[ref])).then(function () {}, function () {});
      });
    });
    base.media = have.length;
    base.missing = Object.keys(want).length - have.length;
    base.settle = chain;
    return base;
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
    /* 标未读（2026-11-30）：误点开一封后能退回去。只在信箱页那一层给（传了 onUnread），
       聊天里顺手摊开的那一层不摆——那是「刚好看到」，不该顺手改信箱状态。 */
    if (!mine && opts.onUnread) acts += '<button class="pbtn ghost" id="lfUnread" type="button">标未读</button>';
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
        bd.querySelectorAll('[data-thread-jump]').forEach(function (b) {
          b.addEventListener('click', function () {
            var t = XZ.letterById(b.getAttribute('data-thread-jump'));
            if (t) XZ.openLetterSheet(t, opts);
            else XZ.toast('它可能已经被删掉了。');
          });
        });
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
        var unread = inFoot('#lfUnread');
        if (unread) unread.addEventListener('click', function () {
          XZ.closeSheet();
          if (opts.onUnread) opts.onUnread(m);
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

  /* 每封未读信只掷一次；命中后延迟重查页面，避免进页与来信各掷一次。 */
  XZ.maybePushLetter = function (cid, delay) {
    var c = XZ.mailCfg();
    if (!c.pushOn || c.pushPct <= 0) return false;
    var who = cid || XZ.contactId();
    var m = XZ.letterBook(who).filter(function (l) {
      return l && l.from === 'ta' && !l.read;
    })[0];
    if (!m || m.pushOpening) return false;
    var hit;
    if (m.pushTried) {
      hit = m.pushHit === true;
    } else {
      hit = Math.random() * 100 < c.pushPct;
      m.pushTried = true;
      m.pushHit = hit;
      XZ.save();
    }
    if (!hit) return false;
    var wait = typeof delay === 'number' ? delay : 700;
    m.pushOpening = true;
    setTimeout(function () {
      m.pushOpening = false;
      var now = XZ.mailCfg();
      if (!now.pushOn || now.pushPct <= 0 || m.read || !document.body) return;
      if (document.body.dataset.view !== 'chuanxun' && document.body.dataset.view !== 'chat') return;
      if (XZ.contactId() !== who || document.querySelector('.ov')) return;
      var say = XZ.contactName(who) + (m.kind === 'reply'
        ? ' 回你一封信，摊开给你看'
        : ' 写了一封信，摊开给你看');
      var msgs = (XZ.chat(who).msgs || []);
      var line = null;
      for (var i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i] && msgs[i].from === 'system' && msgs[i].letter === m.id) {
          line = msgs[i];
          break;
        }
      }
      if (line) {
        line.text = say;
        line.mbPush = 1;
      } else {
        XZ.push('system', say, { letter: m.id, mbPush: 1 }, who);
      }
      XZ.touch();
      XZ.openLetterSheet(m, {
        goMailbox: true,
        onReply: function (mm) {
          XZ.pendingCompose = XZ.letterCid(mm);
          XZ.pendingReplyTo = mm.id;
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

  function mailGap(cid) {
    var c = XZ.mailCfg(cid);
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
    /* 信件全量保留（2026-11-30 用户口径「我要保存全部信件的」）：原先超 800 就删最旧 200，
       旧信就这么静默没了。现在一封不删——图片字节另住 IDB，主档里一封信不过几百字节，
       真正撑爆存储的是媒体不是文本。真写不进去时 persist 派 xz:store-full，界面提示导出备份，
       绝不再静默丢信。 */
    /* 聊天里那一行：带 letter 键，聊天页据此把它做成可点的指针（点了直达这一封）。
       from:'system' → 不走气泡那套，也不响消息音。落回**收信那一位**的会话，不落此刻开着的。
       提醒形式（2026-11-19）：settings.letterMode 四档，默认 page——来信不再往聊天里落行，
       只在信箱页顶部亮一条；chat/both 才保留这一行。回信与主动来信同一档。 */
    var lmode = XZ.settingsOf(who).letterMode || 'page';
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
      var c = XZ.mailCfg(who);
      var at = XZ.data.mailAt[who];
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        /* 升级迁移：旧全局那枚槽摊给每一位当起点（不摊＝升级那一刻全体同时到点，涌出一批信） */
        var seed = (typeof XZ.data.mailNextAt === 'number' && XZ.data.mailNextAt > now) ? XZ.data.mailNextAt : now + mailGap(who);
        XZ.data.mailAt[who] = seed;
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 过期不补发：重新排期（后台冻结回来一口气收到三封才像 bug） */
        XZ.data.mailAt[who] = now + mailGap(who);
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜间免打扰（2026-11-20）：只拦【TA 主动】这一支——夜里到点的信让过去，
         钟往后排不补发；下面 ② 的回信不归它管（你寄出的信照常到）。 */
      if (XZ.nightOn && XZ.nightOn()) {
        res.reason = res.reason || 'night';
        XZ.data.mailAt[who] = now + mailGap(who);
        dirty = true;
        continue;
      }
      if (!c.on) {
        res.reason = res.reason || 'off';
        XZ.data.mailAt[who] = now + mailGap(who);
        dirty = true;
      } else if (c.daily <= 0 || XZ.mailTodayCount(who) >= c.daily) {
        res.reason = res.reason || 'daily';
        XZ.data.mailAt[who] = mailTomorrow();
        dirty = true;
      } else if (Math.random() * 100 >= c.pct) {
        /* 到点没掷中＝这一轮不写，钟照常走向下一次（不攒着、不补发） */
        res.reason = res.reason || 'miss';
        XZ.data.mailAt[who] = now + mailGap(who);
        dirty = true;
      } else {
        var body = XZ.letterBody(who);
        if (!body) {
          res.reason = res.reason || 'empty';
          XZ.data.mailAt[who] = now + mailGap(who);
          dirty = true;
        } else {
          XZ.mailDeliver(body, 'proactive', { cid: who, imgs: XZ.mailImgs(who) });
          res.wrote = 'proactive';
          res.reason = '';
          XZ.data.mailAt[who] = now + mailGap(who);
          dirty = true;
        }
      }
    }
    /* 旧槽用完了就清掉，别让它一直当种子（否则新加的联系人也会继承一个陈年时刻） */
    if (XZ.data.mailNextAt && now > XZ.data.mailNextAt) { XZ.data.mailNextAt = 0; dirty = true; }
    if (dirty) XZ.save();

    /* ---- ② 回信（我寄出那封的应答；不受每日上限管） ---- */
    var dueReplies = XZ.mailReplyDue(now);
    dueReplies.forEach(function (r) {
      var target = r.cid;
      XZ.mailReplyDel(target);
      dirty = true;
      var rb = XZ.planLetter(target);
      if (rb) {
        /* 回的是排期那一封，不是回信到达时又新寄出的另一封；老档没有 target 时回落最近一封。 */
        var mine = XZ.letterBook(target).filter(function (x) { return x.from === 'me'; });
        var pinned = r.replyTo ? XZ.letterById(r.replyTo) : null;
        var replyTo = pinned && pinned.from === 'me' && XZ.letterCid(pinned) === target ? pinned.id : (mine.length ? mine[0].id : '');
        XZ.mailDeliver(rb, 'reply', {
          cid: target,
          imgs: XZ.mailImgs(target),
          replyTo: replyTo
        });
        res.wrote = res.wrote || 'reply';
      }
    });
    if (dirty) XZ.save();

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
       nightCfg（懒清洗） / nightSetMode（三档） / nightSetNow（「现在开启」＝只开今晚，exp 记夜键）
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
    /* exp＝手动开记的「那一晚」夜键（nightNightKey 口径）。老档没有这枚＝
       「开了不知道哪晚」——照过期算，nightTick 第一拍就收掉（2026-11-28 用户报
       「昨晚开的免打扰今天还在拦」：手动开永不过期，按钮整天亮着、每晚都拦）。 */
    if (typeof d.night.exp !== 'string') d.night.exp = '';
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
  /* 「现在开启」＝**只开今晚**：on 存住 + exp 记下这一晚的夜键，夜里生效、
     早上 7 点 nightTick 收摊（按钮跟着灭）。白天打开也存着——今晚 23:00 起才算数。
     夜里手动关掉＝今晚不再弹问（夜键记成这一晚）；mode 在「不用了」时开它＝回到「每晚问我」。
     想每晚都拦走「到点自动开」那一档（auto，出窗自动解，不记 exp）。 */
  XZ.nightSetNow = function (on) {
    var s = XZ.nightCfg();
    s.on = !!on;
    s.by = on ? 'manual' : '';
    s.exp = on ? XZ.nightNightKey() : '';
    if (!on) s.askedDay = XZ.nightNightKey();
    if (on && s.mode === 'off') s.mode = 'ask';
    XZ.save();
    return s;
  };
  XZ.nightWindow = function (d) {
    var h = (d ? new Date(d) : new Date()).getHours();
    return h >= NIGHT_FROM_HOUR || h < NIGHT_TO_HOUR;
  };
  /* 拦不拦只认这一枚：开着**且**在窗口里才算数（白天手动开着＝压着今晚生效）。
     手动开还多认一层「是不是开的那一晚」（exp 对不上今天的夜键＝已经过期，
     钟还没来得及收的间隙也不放行——boot 里 asTick 跑在 nightTick 前面，就靠这里兜住）。 */
  XZ.nightOn = function (d) {
    var s = XZ.nightCfg();
    if (!(s && s.on === true && XZ.nightWindow(d))) return false;
    if (s.by === 'manual' && s.exp !== XZ.nightNightKey(d)) return false;
    return true;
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
  /* 夜问「开启」那一下／到点自动开走这里：by 只认 auto｜manual。
     auto（每晚的那一档）不记 exp——出窗 nightTick 自己解；manual 记今晚的夜键。 */
  XZ.nightTurnOn = function (by) {
    var s = XZ.nightCfg();
    if (s.on) return s;
    s.on = true;
    s.by = by === 'manual' ? 'manual' : 'auto';
    s.exp = s.by === 'manual' ? XZ.nightNightKey() : '';
    XZ.save();
    return s;
  };
  XZ.nightStatusText = function (d) {
    var s = XZ.nightCfg();
    if (s.on) {
      if (s.by === 'manual') {
        /* 白天开着的＝今晚那一晚还没到：明说「今晚起效」，别让钮看起来像「现在正拦着」 */
        return XZ.nightWindow(d) ? '开着 · 早上 ' + NIGHT_TO_HOUR + ' 点自动解除' : '今晚生效 · 早上 7 点结束';
      }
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
  XZ.asCfg = function (cid) {
    var s = XZ.settingsOf(cid);
    var m = (s.asChat && typeof s.asChat === 'object') ? s.asChat : {};
    var minMin = mailNum(m.minMin, 1, 1440, 1);
    var minN = mailNum(m.minN, 1, 5, 1);
    var c = {
      on: m.on !== false,
      pct: mailNum(m.pct, 0, 100, 30),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 10)),
      minN: minN,
      maxN: Math.max(minN, mailNum(m.maxN, 1, 5, 2)),
      grpPct: mailNum(m.grpPct, 0, 100, 18)
    };
    XZ.settingPatch(cid, 'asChat', c);
    return XZ.settingsOf(cid).asChat;
  };
  function asGap(cid) {
    var c = XZ.asCfg(cid);
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 这一位到点开口时能落进哪些群（言字卡 _asGroupSeats 同口径）：
     他如今还在成员名单里的群才算座位——被移出/群解散了就落不进去。
     成员按 cid 存（群聊数据模型），直接对 id；群自己不占钟（#216），
     这里就是「落点」的全部，不留第二份实现。 */
  XZ.asGroupSeats = function (cid) {
    var out = [];
    var me = XZ.contact(cid);
    if (!me || me.kind === 'group') return out;
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      var g = list[i];
      if (!g || g.kind !== 'group') continue;
      var ms = XZ.liveMembers(g.id);
      for (var j = 0; j < ms.length; j++) {
        if (ms[j].id === cid) { out.push(g.id); break; }
      }
    }
    return out;
  };
  /* 返回这一拍做了什么（量具与面板用得上）：
     { spoke:cid|'', reason:'scheduled'|'off'|'night'|'miss'|'empty'|'stale'|'' } */
  XZ.asTick = function () {
    if (!XZ.data || !XZ.data.settings) return { spoke: '', reason: '' };
    var now = Date.now();
    var res = { spoke: '', reason: '' };
    var dirty = false;
    XZ.data.asAt = (XZ.data.asAt && typeof XZ.data.asAt === 'object') ? XZ.data.asAt : {};

    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不占主动开口的钟（2026-11-21，#216）：群没有自己的排期桶——
         群里每一句主动消息都由某位成员自己的钟落进来（下面的落点掷），
         所以这里跳过群只是「不给群摊格子」，不是「群里不会有人说话」。 */
      if (list[i].kind === 'group') continue;
      var c = XZ.asCfg(who);
      var at = XZ.data.asAt[who];
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        /* 首次点检只排期不投（一进站先来一句 ＝ 那不是他找你，是钟到了） */
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 过期不补发：重排（回来一口气三句才像 bug） */
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜间免打扰（2026-11-20，言字卡 _activeSendTick 的 muted 同口径）：
         夜里这一轮让过去，钟往后排——不攒账，早上不补发。 */
      if (XZ.nightOn && XZ.nightOn()) {
        res.reason = res.reason || 'night';
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
        continue;
      }
      /* 通话里增频（2026-11-28 用户口径「通话时应该会增加联系人主动发消息的频率」）：
         这一位正跟我在电话里（增频档）时，主动开口的劲头全灌进这通电话——
         view-chuanxun 的 boostTick 每隔一阵说一句（字幕＋聊天页＋留底＋念），
         这一路先让过去，钟往后排不攒账（挂了之后下一拍重新起算）。装饰档不经过这里。
         core 不知道通话内部，只经 XZ.callState() 问一嘴（与 nightOn 同款跨模块守卫）。 */
      var cst = XZ.callState && XZ.callState();
      if (cst && cst.cid === who && cst.state === 'connected' &&
          XZ.callCfg(who).chatMode === 'boost') {
        res.reason = res.reason || 'call';
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
        continue;
      }
      if (!c.on) {
        res.reason = res.reason || 'off';
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
      } else if (Math.random() * 100 >= c.pct) {
        res.reason = res.reason || 'miss';
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
      } else {
        /* 落点（2026-11-28，言字卡 #216 同口径）：开口那一刻才决定「说给谁」——
           grpPct 那点概率均分给他所在的每个群（群越多每群分得越少，与开了几个群无关），
           没掷中就落回他自己的单聊。落点定了不再回落（「本来要说给你、结果说给了群」
           那种串味是这一族的老病，反过来也一样）；取池按开口这位算（#497），
           通知署名也署他——asSpeak/asSpeakMedia 里显式给 sender，不让 push 随机抽。 */
        var to = who;
        var seats = XZ.asGroupSeats(who);
        if (seats.length && c.grpPct > 0 && Math.random() * 100 < c.grpPct) {
          to = seats[Math.floor(Math.random() * seats.length)];
        }
        /* 「一次说几条」是**定值区间**（言字卡 asCountMin~Max），不是封顶——
           planReply 的 cap 是上限（bubbles 掷几条它最多几条），逐条取才能说到点上。 */
        var n = c.minN + Math.floor(Math.random() * (c.maxN - c.minN + 1));
        var plan = [];
        for (var j = 0; j < n; j++) {
          var one = XZ.planReply(1, who, to);
          if (one.length) plan.push(one[0]);
        }
        if (!plan.length) {
          /* 空字池的兜底（2026-11-20 出厂即空库配套）：正文没货不等于这一轮哑掉，
             媒体类（表情包/图片/语音/emoji）有货就单发一张（XZ.mediaReply）；
             全空才真的 empty——照旧只重排不投。 */
          var medOnly = (XZ.mediaReply && XZ.mediaReply(who, to)) || null;
          if (medOnly) {
            XZ.asSpeakMedia(who, medOnly, to);
            res.spoke = who;
            res.reason = '';
          } else {
            res.reason = res.reason || 'empty';
          }
          XZ.data.asAt[who] = now + asGap(who);
          dirty = true;
        } else {
          XZ.asSpeak(who, plan, to);
          res.spoke = who;
          res.reason = '';
          XZ.data.asAt[who] = now + asGap(who);
          dirty = true;
        }
      }
    }
    if (dirty) XZ.save();
    return res;
  };
  /* ---------- 被监视状态（2026-11-30，用户口径） ----------
     全站随机的「有人正看着这些对话」时段。它是**全局**的，不按联系人分桶：
     监视期里被连起来的是会话与会话之间的关系，不是某一位的脾气。
     排期照 asTick 的骨架：data.watchNextAt 存绝对时刻，首拍只排期、
     到点掷 pct，中了开一段 durMin~durMax 的监视；过点超 3 分钟只重排不补开。
     它自己不落任何消息——跨会话的引用/转发在 view-chuanxun 的回话链里做，
     这边只回答「现在算不算被看着」。 */
  function watchNorm(w) {
    w = (w && typeof w === 'object' && !Array.isArray(w)) ? w : {};
    var minMin = mailNum(w.minMin, 1, 1440, 30);
    var durMin = mailNum(w.durMin, 1, 180, 5);
    return {
      on: w.on !== false,
      pct: mailNum(w.pct, 0, 100, 25),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(w.maxMin, 1, 1440, 120)),
      durMin: durMin,
      durMax: Math.max(durMin, mailNum(w.durMax, 1, 180, 15)),
      quotePct: mailNum(w.quotePct, 0, 100, 40),
      leakPct: mailNum(w.leakPct, 0, 100, 25)
    };
  }
  XZ.watchCfg = function () {
    var w = XZ.data && XZ.data.settings ? XZ.data.settings.watch : null;
    return watchNorm(w);
  };
  function watchGap(c) { return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000; }
  function watchDur(c) { return (c.durMin + Math.random() * (c.durMax - c.durMin)) * 60000; }
  /* 只认表里这几枚：改一个字段不能把其余设成 undefined。 */
  XZ.watchSet = function (patch) {
    if (!XZ.data || !XZ.data.settings) return XZ.watchCfg();
    var raw = Object.assign({}, XZ.data.settings.watch || {}, patch || {});
    var c = watchNorm(raw);
    XZ.data.settings.watch = c;
    XZ.data.watch = (XZ.data.watch && typeof XZ.data.watch === 'object') ? XZ.data.watch : { until: 0, lastLeakAt: 0 };
    if (!c.on) {
      XZ.data.watch.until = 0;
      XZ.data.watchNextAt = 0;
      XZ.data.watch.by = '';
      XZ.data.watch.seen = null;
      XZ.data.watch.peekN = 0;
      XZ.data.watch.peekNextAt = 0;
    } else if (!(XZ.data.watch.until > 0) && !(XZ.data.watchNextAt > 0)) {
      XZ.data.watchNextAt = Date.now() + watchGap(c);
    }
    XZ.touch();
    XZ.watchChromePaint();
    return c;
  };
  XZ.watchOn = function () {
    var w = XZ.data && XZ.data.watch;
    return !!(w && typeof w.until === 'number' && w.until > Date.now());
  };
  /* 页面级的极淡状态点：子页顶栏标题后、抽屉齿轮上各一粒（见 v230）。
     聊天页有那枚 #cxWatch，不靠这个。 */
  XZ.watchChromePaint = function () {
    try {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('xz-watch-on', XZ.watchOn());
      }
    } catch (e) {}
  };
  XZ.watchLeftMin = function () {
    var w = XZ.data && XZ.data.watch;
    if (!(w && w.until > Date.now())) return 0;
    return Math.max(1, Math.ceil((w.until - Date.now()) / 60000));
  };
  /* 这一轮是谁在看（2026-11-30）：监视者从「匿名」变成某一位。
     只有一位联系人时就是这位——这就是「一个联系人也能被看着」的那条路：
     偷看对象不再是「别的会话」，而是你自己留下的东西（见 view-chuanxun 的 peekOwnChat）。 */
  XZ.watchBy = function () {
    var w = XZ.data && XZ.data.watch;
    return (w && typeof w.by === 'string') ? w.by : '';
  };
  XZ.watchByName = function () {
    var id = XZ.watchBy();
    if (!id || !XZ.contact) return '';
    var c = XZ.contact(id);
    return (c && c.name) || '';
  };
  function watchPickBy() {
    var list = (XZ.contacts ? XZ.contacts() : []).filter(function (o) {
      return o && o.id && o.kind !== 'group';
    });
    if (!list.length) return '';
    if (list.length === 1) return list[0].id;
    /* 多联系人：六成挑「最近说过话」的那位，其余随机——被看得有点来由，
       但不是每次都同一个人，免得写成「只有 A 会偷看」。 */
    var latest = null, lt = 0;
    list.forEach(function (o) {
      var ms = XZ.chat(o.id).msgs || [];
      var t = ms.length ? (ms[ms.length - 1].t || 0) : 0;
      if (t > lt) { lt = t; latest = o; }
    });
    if (latest && Math.random() < 0.6) return latest.id;
    return list[Math.floor(Math.random() * list.length)].id;
  }
  /* 这一轮偷看到了什么（只记最近一次）：说明层与小窗那行字都读它。
     kind＝recall（撤回的那句）／old（同一会话早前的话）／xchat（别处会话）。 */
  XZ.watchMarkSeen = function (seen) {
    if (!XZ.data) return;
    XZ.data.watch = (XZ.data.watch && typeof XZ.data.watch === 'object') ? XZ.data.watch : { until: 0, lastLeakAt: 0 };
    XZ.data.watch.seen = {
      kind: (seen && seen.kind) || '',
      cid: (seen && seen.cid) || '',
      name: (seen && seen.name) || '',
      text: (seen && seen.text) || '',
      at: Date.now()
    };
    XZ.save();
  };
  XZ.watchSeen = function () {
    var w = XZ.data && XZ.data.watch;
    return (w && w.seen && typeof w.seen === 'object') ? w.seen : null;
  };
  XZ.watchSeenText = function () {
    var s = XZ.watchSeen();
    if (!s) return '';
    if (s.kind === 'recall') return '刚翻到你撤回的那句';
    if (s.kind === 'old') return '翻了你早前说过的话';
    if (s.kind === 'xchat') return '看了你和' + (s.name ? '「' + s.name + '」' : '别人') + '的对话';
    return '';
  };
  XZ.watchStatusText = function () {
    var c = XZ.watchCfg();
    if (!c.on) return '关着 · 不会进入被监视';
    if (XZ.watchOn()) {
      var nm = XZ.watchByName();
      return (nm ? nm + ' 在看' : '被监视') + ' · 还剩 ' + XZ.watchLeftMin() + ' 分钟';
    }
    var at = XZ.data && XZ.data.watchNextAt;
    if (!(at > Date.now())) return '没被监视 · 等下一拍';
    return '没被监视 · 约 ' + Math.max(1, Math.ceil((at - Date.now()) / 60000)) + ' 分钟后可能开始';
  };
  /* 跨会话转发另有一道冷却：同一次监视里别把「转来」一张接一张地甩。 */
  XZ.watchLeakReady = function () {
    var w = XZ.data && XZ.data.watch;
    var at = (w && typeof w.lastLeakAt === 'number') ? w.lastLeakAt : 0;
    return !(at > 0 && Date.now() - at < 3 * 60000);
  };
  XZ.watchMarkLeak = function () {
    if (!XZ.data) return;
    XZ.data.watch = (XZ.data.watch && typeof XZ.data.watch === 'object') ? XZ.data.watch : { until: 0, lastLeakAt: 0 };
    XZ.data.watch.lastLeakAt = Date.now();
    XZ.save();
  };
  /* 返回这一拍做了什么（量具用得上）：
     { on:bool, reason:'scheduled'|'off'|'start'|'end'|'miss'|'stale'|'' } */
  XZ.watchTick = function () {
    if (!XZ.data || !XZ.data.settings) return { on: false, reason: '' };
    var now = Date.now();
    var c = XZ.watchCfg();
    var res = { on: false, reason: '' };
    XZ.watchChromePaint();
    XZ.data.watch = (XZ.data.watch && typeof XZ.data.watch === 'object') ? XZ.data.watch : { until: 0, lastLeakAt: 0 };
    var w = XZ.data.watch;
    if (!c.on) {
      if (w.until > 0 || XZ.data.watchNextAt > 0) {
        w.until = 0;
        XZ.data.watchNextAt = 0;
        w.by = '';
        w.seen = null;
        w.peekN = 0;
        w.peekNextAt = 0;
        XZ.touch();
        XZ.watchChromePaint();
      }
      return res;
    }
    if (w.until > 0) {
      if (now >= w.until) {
        /* 这一轮结束：立刻排下一次点检，不接着开（连轴转就不像「偶然被看见」了） */
        w.until = 0;
        w.by = '';
        w.seen = null;
        w.peekN = 0;
        w.peekNextAt = 0;
        XZ.data.watchNextAt = now + watchGap(c);
        XZ.touch();
        res.reason = 'end';
      } else {
        res.on = true;
      }
      XZ.watchChromePaint();
      return res;
    }
    var at = XZ.data.watchNextAt;
    if (!(at > 0)) {
      /* 首拍只排期不投（asTick 同口径：一进站不会先被监视） */
      XZ.data.watchNextAt = now + watchGap(c);
      XZ.touch();
      res.reason = 'scheduled';
      return res;
    }
    if (now < at) return res;
    if (now - at > MAIL_GRACE) {
      /* 后台冻结/关页面回来，过点太久＝这一窗错过，只重排 */
      XZ.data.watchNextAt = now + watchGap(c);
      XZ.touch();
      res.reason = 'stale';
      return res;
    }
    if (Math.random() * 100 < c.pct) {
      w.until = now + watchDur(c);
      /* 谁在看：只有一位联系人时就是这位；一位都没有就退回匿名。 */
      w.by = watchPickBy();
      w.seen = null;
      w.peekN = 0;
      w.peekNextAt = 0;
      XZ.data.watchNextAt = 0;
      res.on = true;
      res.reason = 'start';
    } else {
      XZ.data.watchNextAt = now + watchGap(c);
      res.reason = 'miss';
    }
    XZ.touch();
    XZ.watchChromePaint();
    return res;
  };
  /* 主动开口的落账口（asTick 用；量具也直调它单测「落几条」）：
     plan 是 XZ.planReply 取好的一串正文，媒体掷签照常走 bubbleMedia，
     通知与回话链同一套（正看着这一位不弹、看着别人弹了点一下切过来）。
     第三参 to（2026-11-28 #216 配套）：落点会话，不给＝落回这位的单聊。
     落进群＝显式署开口这位自己的名（言字卡同口径，不让 push 的自动署名随机抽），
     横幅正文前缀成员名（回话链群聊同款）。 */
  XZ.asSpeak = function (cid, plan, to) {
    if (!plan || !plan.length) return 0;
    to = to || cid;
    var grp = to !== cid;
    var out = [];
    for (var i = 0; i < plan.length; i++) {
      var med = (XZ.bubbleMedia && XZ.bubbleMedia(cid, plan[i], to)) || null;
      var text = med ? med.text : plan[i];
      var extra = med ? med.extra : null;
      if (grp) extra = Object.assign({}, extra || null, { sender: cid });
      var m = XZ.push('ta', text, extra, to);
      if (med && XZ.stkFavCollect) XZ.stkFavCollect(cid, med);
      out.push(m);
      var o = {
        title: XZ.contactName(to),
        body: (grp ? XZ.memberName(to, cid) + '：' : '') + (med ? (med.label || text) : text),
        src: 'chat',
        uid: 'chat:' + to,
        cid: to,
        med: med,
        action: function () { XZ.notify.openChat(to); }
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
     ⚠ 不掷聊天页那组「回不回」的形态（已读不回／拍一拍／引用）——
     那是「你说话之后 TA 怎么回」的页面机制；从联系人页发出去的卡保底必回一句。 */
  XZ.cardReplyLater = function (cid) {
    var s = XZ.settingsOf(cid);
    var lo = Math.max(1, Math.round(+s.replyMin || 1));
    var hi = Math.max(lo, Math.round(+s.replyMax || 40));
    setTimeout(function () {
      if (!XZ.contact(cid)) return;
      /* 第三参把落点钉在这一位的单聊上：延迟 1~40 秒里用户可能切到别的会话
         （甚至切进某个群）——绑给那个群的专属不该被这一句抽走（2026-11-28）。 */
      XZ.asSpeak(cid, XZ.planReply(1, cid, cid), cid);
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
  /* 装扮池不设张数上限（2026-11-28 用户口径「不要上限 12 张」）：旧的 XZ.DECO_MAX=12
     连常量带裁剪一起撤了。真图只留 IDB 钥匙，写不进的那张自己跳过，不再按固定数丢旧图。 */
  /* 天气主题气泡（2026-11-28）：档位表收口在这里，装扮面板按它画 chip，
     清洗按它认账。'off'＝不用（走色板），'auto'＝跟着网站天气走；
     其余 11 档与 js/winter.js 的 TYPES 一一对应（量具 _smoke_wx_bubble 守一致）。
     ⚠ 顺序即面板 chip 顺序，别重排；老档缺字段＝off，不改现有气泡。 */
  XZ.WX_BUB_TYPES = ['off', 'auto', 'none', 'rain', 'sleet', 'snow', 'flake', 'fog',
    'glow', 'storm', 'wind', 'afterrain', 'clear'];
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

  XZ.decoCfg = function (cid) {
    var s = XZ.settingsOf(cid);
    var m = (s.deco && typeof s.deco === 'object') ? s.deco : {};
    var minMin = mailNum(m.minMin, 1, 1440, 120);
    var c = {
      /* 默认关：这是「授权」，得用户亲手开——跟 asChat（默认开）不是一个语义。 */
      on: m.on === true,
      pct: mailNum(m.pct, 0, 100, 40),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 360))
    };
    XZ.settingPatch(cid, 'deco', c);
    return XZ.settingsOf(cid).deco;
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
      /* 图片去重的指纹索引（2026-11-28）：老档缺格补空，只有这之后新增的图
         进索引，老图之间无从比对、不追溯。 */
      if ((k === 'ava' || k === 'bg' || k === 'meAva') && (!b.sig || typeof b.sig !== 'object')) b.sig = {};
    });
    var b = (d.bub && typeof d.bub === 'object') ? d.bub : (d.bub = {});
    b.ta = (typeof b.ta === 'number' && isFinite(b.ta) && b.ta >= 0) ? b.ta : 0;
    b.radius = (typeof b.radius === 'number' && isFinite(b.radius) && b.radius >= 0) ? b.radius : 0;
    b.on = b.on === true;
    /* 天气主题：脏值/老档一律 off（＝不启用，色板照旧）。 */
    b.wx = (typeof b.wx === 'string' && XZ.WX_BUB_TYPES.indexOf(b.wx) >= 0) ? b.wx : 'off';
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
    /* 存储失败（隐私模式/配额满）不再静默丢图：退回内联 dataURL 原串进池。
       读侧 decoRefData／缩略图都认 data:，这条回退路径本来就该通（2026-11-28 修）。
       ⚠ 内联串会跟着 data 进 localStorage，所以入池前已压到 240px／封顶 2560px。 */
    return XZ.idbSet(k, dataUrl).then(function () { return XZ.IDB_PREFIX + k; }, function () { return dataUrl; });
  }
  /* 内容指纹（2026-11-28）：不做密码学 hash，长度＋头尾采样足够挡住
     「同一张图再传一遍」，又不给每次上传加 CPU 开销。 */
  function decoSig(s) {
    return (typeof s === 'string' && s) ? (s.length + ':' + s.slice(0, 48) + ':' + s.slice(-48)) : '';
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
  XZ.decoPoolAdd = function (cid, item, val, silent) {
    var b = XZ.decoOf(cid)[item];
    if (!b || typeof val !== 'string' || !val) return Promise.resolve('');
    var isPic = (item === 'ava' || item === 'bg' || item === 'meAva');
    var sig = isPic ? decoSig(val) : '';
    var add = isPic ? decoStore(val, 'deco' + item) : Promise.resolve(val);
    return add.then(function (entry) {
      if (!entry) return '';
      if (b.pool.indexOf(entry) >= 0) return entry;
      /* 文本按原文去重；图片按内容指纹去重（2026-11-28）：同一张图不再占第二份
         IDB 字节，去掉上限后这条尤其要守。命中时撤掉刚写的那份，别留孤儿；
         返回 '' 让调用方按「重复跳过」计数，不报错。 */
      if (sig) {
        if (!b.sig || typeof b.sig !== 'object') b.sig = {};
        var prior = b.sig[sig];
        if (prior && b.pool.indexOf(prior) >= 0) {
          if (XZ.isIdbKey(entry)) { try { XZ.idbDel(entry.slice(XZ.IDB_PREFIX.length)); } catch (e) {} }
          return '';
        }
      }
      /* 不裁旧条目：池子不设上限（2026-11-28），旧图留着，只有用户自己删时才销字节。 */
      b.pool.unshift(entry);
      if (sig) b.sig[sig] = entry;
      /* 批量上传传 silent=true：整批结束由调用方一次 flush，避免 N 次全量序列化。 */
      if (!silent) XZ.save();
      return entry;
    });
  };
  XZ.decoPoolDel = function (cid, item, i) {
    var b = XZ.decoOf(cid)[item];
    if (!b || i < 0 || i >= b.pool.length) return false;
    var v = b.pool.splice(i, 1)[0];
    if (b.sig) { Object.keys(b.sig).forEach(function (s) { if (b.sig[s] === v) delete b.sig[s]; }); }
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
    var name = String(n == null ? '' : n).trim();
    if (!name) {
      /* 自动命名避开现存名字（池子不限量后反复增删，撞名就分不清是哪套）。 */
      var seq = b.pool.length + 1;
      name = '方案 ' + seq;
      while (b.pool.some(function (s) { return s.n === name; })) name = '方案 ' + (++seq);
    }
    var entry = { n: name, css: css };
    /* 不裁旧方案：池子不设上限（2026-11-28）。at 存的是下标，unshift 插到
       头部必须同步把选中位往后挪一格，否则用户没点过就被悄悄换了方案。 */
    if (b.at >= 0) b.at += 1;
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
      /* 自定义 CSS 方案与色板轮着来（2026-11-28）：方案再多也只占一半机会，
         别让色板颜色和圆角永远掷不到。force（量具/确定性调用）仍强制切方案。 */
      if (b.pool.length >= 2 && (force === 'bub' || Math.random() < 0.5)) {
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
    /* 真图项（bg/ava/meAva）：可能撞上「钥匙在、字节没了」（跨设备导入、
       清过 IDB、存储失败）。取不到就当场把死钥匙从池子里清掉再试，最多三轮——
       用户看到的是一次成功换装，而不是「钟响了却什么都没发生」（2026-11-28 修）。 */
    var tries = 0;
    function tryImage() {
      var v = pick();
      if (v == null) return Promise.resolve('');
      return decoRefData(v).then(function (data) {
        if (!data) {
          var ix = b.pool.indexOf(v);
          if (ix >= 0) b.pool.splice(ix, 1);
          if (b.at === v) b.at = '';
          if (b.sig) { Object.keys(b.sig).forEach(function (s) { if (b.sig[s] === v) delete b.sig[s]; }); }
          XZ.save();
          if (++tries < 3) return tryImage();
          return '';
        }
        b.at = v;
        if (item === 'bg') XZ.push('system', before + ' 给这场聊天换了张背景', null, cid);
        else if (item === 'meAva') {
          meSet(cid, { avatar: data });
          XZ.push('system', before + ' 给你换了一枚新头像', null, cid);
        } else {
          XZ.contact(cid).avatar = data;
          XZ.push('system', before + ' 换了一枚新头像', null, cid);
        }
        XZ.touch();
        return item;
      });
    }
    return tryImage();
  };
  function decoGap(cid) {
    var c = XZ.decoCfg(cid);
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 返回这一拍做了什么（量具用得上）：{ changed:cid|'', reason:'' } */
  XZ.decoTick = function () {
    if (!XZ.data || !XZ.data.settings) return { changed: '', reason: '' };
    var now = Date.now();
    var res = { changed: '', reason: '' };
    var dirty = false;
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不换装（2026-11-21）：装扮是「一位人」的事，群里没有单独的他。 */
      if (list[i].kind === 'group') continue;
      var c = XZ.decoCfg(who);
      var d = XZ.decoOf(who);
      var at = d.nextAt;
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        /* 首次点检只排期不投（asTick 同口径）。 */
        d.nextAt = now + decoGap(who);
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 过期不补：回来一口气换三样才像 bug。 */
        d.nextAt = now + decoGap(who);
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜间免打扰（2026-11-20）：换装本身不响，但它会往聊天里落一行
         「TA 换了…」的系统行——那也是 TA 主动的动静，夜里让过去，钟往后排。 */
      if (XZ.nightOn && XZ.nightOn()) {
        d.nextAt = now + decoGap(who);
        dirty = true;
        res.reason = res.reason || 'night';
        continue;
      }
      if (!c.on) {
        d.nextAt = now + decoGap(who);
        dirty = true;
        res.reason = res.reason || 'off';
        continue;
      }
      if (Math.random() * 100 >= c.pct) {
        d.nextAt = now + decoGap(who);
        dirty = true;
        res.reason = res.reason || 'miss';
        continue;
      }
      d.nextAt = now + decoGap(who);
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
  XZ.dailyCfg = function (cid) {
    var m = XZ.settingsOf(cid).dailyMsg;
    m = (m && typeof m === 'object') ? m : {};
    var minSec = (typeof m.minSec === 'number' && isFinite(m.minSec) && m.minSec >= 1) ? m.minSec : 14;
    var maxSec = (typeof m.maxSec === 'number' && isFinite(m.maxSec) && m.maxSec >= 1) ? m.maxSec : 34;
    return {
      on: m.on !== false,
      pct: Math.max(0, Math.min(100, typeof m.pct === 'number' && isFinite(m.pct) ? m.pct : 70)),
      minSec: minSec,
      maxSec: Math.max(minSec, maxSec)
    };
  };
  /* 今天的正文按联系人各一本；老档的全局 daily 只迁给最早那位 c0。 */
  XZ.dailyOf = function (cid) {
    cid = cid || XZ.contactId();
    XZ.data.dailyByCid = XZ.data.dailyByCid || {};
    if (!XZ.data.dailyByCid[cid] && cid === 'c0' && XZ.data.daily) {
      XZ.data.dailyByCid[cid] = XZ.data.daily;
      XZ.data.daily = null;
    }
    return XZ.data.dailyByCid[cid] || null;
  };
  XZ.dailyEnsure = function (cid) {
    cid = cid || XZ.contactId();
    var today = new Date().toDateString();
    var root = XZ.dailyOf(cid);
    if (!root || root.d !== today) {
      root = { d: today, text: XZ.pick('main', cid, cid) || '' };
      XZ.data.dailyByCid[cid] = root;
    }
    return root;
  };
  /* 一天一块的账，按联系人分桶。缺账当场补空数组；块里只记账，不抽正文。 */
  XZ.dailyLog = function (cid) {
    cid = cid || XZ.contactId();
    XZ.data.dailyLogByCid = XZ.data.dailyLogByCid || {};
    if (!Array.isArray(XZ.data.dailyLogByCid[cid])) {
      XZ.data.dailyLogByCid[cid] = (cid === 'c0' && Array.isArray(XZ.data.dailyLog)) ? XZ.data.dailyLog : [];
      XZ.data.dailyLog = [];
      XZ.data.dailyLogByCid[cid].forEach(function (e) { if (e && !e.cid) e.cid = cid; });
    }
    return XZ.data.dailyLogByCid[cid];
  };
  /* 某天的账（d = new Date().toDateString()）。今天那块的正文跟着这一位的 daily 走；
     过去的日子读原账，不回头改。 */
  XZ.dailyEntry = function (d, cid) {
    cid = cid || XZ.contactId();
    var log = XZ.dailyLog(cid);
    var e = log.filter(function (x) { return x && x.d === d; })[0];
    if (!e) {
      e = { d: d, t: Date.now(), text: '',
        mine: '', mineAt: 0, ta: '', taAt: 0, taDone: false, miss: false, cid: cid };
      log.push(e);
      /* 一天一块的账也封顶（2026-11-18）：400 块＝一年多的日子，超了删最旧 100 块 */
      if (log.length > 400) log.splice(0, 100);
    }
    var root = XZ.dailyOf(cid);
    if (root && root.d === d && root.text) e.text = root.text;
    if (!e.cid) e.cid = cid;
    if (typeof e.t !== 'number' || !isFinite(e.t)) e.t = Date.now();
    return e;
  };
  /* 我回今日的留言（一天一回）：落账 + 按口径掷钟。
     返回 { ok, scheduled, at }；ok=false＝今天已经回过了（面板不该再给输入框）。 */
  XZ.dailyReply = function (text, cid) {
    cid = cid || XZ.contactId();
    var e = XZ.dailyEntry(new Date().toDateString(), cid);
    if (e.mine) return { ok: false, why: 'done' };
    e.mine = String(text || '').trim();
    e.mineAt = Date.now();
    e.cid = cid;
    e.ta = ''; e.taAt = 0; e.taDone = false; e.miss = false;
    var c = XZ.dailyCfg(cid);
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
    XZ.dailyLog('c0');
    var byCid = XZ.data.dailyLogByCid || {};
    var cids = Object.keys(byCid);
    var now = Date.now();
    var hit = false, dirty = false;
    cids.forEach(function (cid) {
      var cfg = XZ.dailyCfg(cid);
      (byCid[cid] || []).forEach(function (e) {
        if (!e || e.taDone || !e.taAt) return;
        if (!cfg.on) {
          e.taDone = true; e.taAt = 0; e.miss = true; dirty = true;
          return;
        }
        if (now < e.taAt) return;
        var plan = XZ.planReply(1, cid, cid);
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
      });
    });
    if (hit || dirty) { XZ.save(); XZ.touch(); }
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
      /* 主题册标记与私密册（2026-11-30）：以前只能靠导入带标记的包才有，
         页面新建／设置里现在也能写。theme 只认三本主题册或空，private 布尔。 */
      theme: XZ.CARD_THEMES.indexOf(o.theme) >= 0 ? o.theme : '',
      private: !!o.private,
      cards: []
    };
    if (g.scope === 'own') {
      /* 显式给 '' ＝有意建「未绑定」的专属组（页面上明说 TA 取不到）；
         不给 ＝照旧落此刻会话那位。别拿 falsy 一刀切——'' 会被静默换成
         当前联系人，「绑给谁」就没法表达「还没绑」了（2026-12-01）。 */
      g.contactId = o.contactId === undefined ? XZ.contactId() : String(o.contactId || '');
    }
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
    if (patch.theme !== undefined) {
      var th = XZ.CARD_THEMES.indexOf(patch.theme) >= 0 ? patch.theme : '';
      g.theme = th;
      /* 秘密册必是私密：不许设成「秘密」却还留在通用池里被 TA 抽走；
         反过来普通组显式给 private 也照写，两种入口都认。 */
      if (th === 'secret') g.private = true;
    }
    if (patch.private !== undefined) {
      g.private = !!patch.private;
      if (!g.private && g.theme === 'secret') g.theme = '';
    }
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
  /* 多组字卡一次写完：移动、排序、撤销都走这里，避免半张卡已经换组、
     另一半还没落下的中间态。调用方给完整数组，空串与坏类型在这里挡掉。 */
  XZ.setCardBatch = function (changes) {
    if (!Array.isArray(changes) || !changes.length) return false;
    var seen = {}, next = [], changed = false;
    for (var i = 0; i < changes.length; i++) {
      var c = changes[i] || {};
      if (!c.id || seen[c.id] || !Array.isArray(c.cards)) return false;
      var g = XZ.groupById(c.id);
      if (!g) return false;
      var cards = [];
      for (var j = 0; j < c.cards.length; j++) {
        var s = String(c.cards[j] == null ? '' : c.cards[j]).trim();
        if (s) cards.push(s);
      }
      if (cards.length !== g.cards.length || cards.some(function (s, k) { return s !== g.cards[k]; })) changed = true;
      seen[c.id] = true;
      next.push({ g: g, cards: cards });
    }
    if (!changed) return false;
    next.forEach(function (c) { c.g.cards = c.cards; });
    XZ.touch();
    return true;
  };
  /* ---------- 语音字卡时长（2026-11-30） ----------
     录音完成时 media 会报真实秒数，记进 data.voiceDur[<key>]；
     卡里仍只留 idb: 钥匙，聊天推语音时凭这把钥匙读回真秒数。
     导入的老语音没有这一格：播放到 loadedmetadata 时回填一次（见 view-cards）。
     账按 key 认、不按组认——移动／复制卡不会丢时长；删了字节的孤儿条目无害。 */
  function voiceKey(ref) {
    var s = String(ref == null ? '' : ref);
    return s.indexOf(XZ.IDB_PREFIX) === 0 ? s.slice(XZ.IDB_PREFIX.length) : s;
  }
  XZ.voiceDurOf = function (ref) {
    var k = voiceKey(ref);
    if (!k) return 0;
    var d = XZ.data.voiceDur || (XZ.data.voiceDur = {});
    var v = +d[k];
    return v > 0 && isFinite(v) ? v : 0;
  };
  XZ.setVoiceDur = function (ref, sec) {
    var k = voiceKey(ref);
    var v = Math.round((+sec || 0) * 10) / 10;
    if (!k || v <= 0) return false;
    var d = XZ.data.voiceDur || (XZ.data.voiceDur = {});
    if (d[k] === v) return false;
    d[k] = v;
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
      var dlm = XZ.push('ta', XZ.ta('更新了一条日程——「' + cur.place + '，' + cur.action + '」。', c), { kind: 'dl' }, c);
      /* 这条是钟自己到点发生的，人不在聊天页时要有提示（2026-12-01）。 */
      XZ.notifyTa(c, dlm);
    }
    XZ.touch();
    return cur;
  };
  /* 到点自动更新：nextAt 过了就换一条（自动更新才掷聊天推送）。 */
  XZ.dlTick = function () {
    /* 夜间免打扰（2026-11-20）：夜里日常账照更新（TA 的日子照过），只摘往聊天里
       推的那一句——那是 TA 主动发消息；联系人的日程面板照常翻。 */
    var say = !(XZ.nightOn && XZ.nightOn());
    var d = XZ.data.dailylife || {};
    Object.keys(d).forEach(function (cid) {
      if (!XZ.permOn('dlAuto', cid)) return;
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
    /* 2026-12-01 用户口径：册子要留全部历史，不再 400 件封顶删旧礼物。 */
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
  /* 礼物与礼盒共用一套状态/回话：payload 取 m.gift 或 m.giftbox（2026-11-29）。
     礼盒的回话同步落进盒内每一行的册子（每行各有 lid），单件仍只落自己那一本。 */
  XZ.giftPayload = function (m) {
    return m && (m.kind === 'giftbox' ? m.giftbox : m.gift);
  };
  /* 卡上补一句：写进 payload.reps ＋ 同步落册子（lid 在才落）。 */
  XZ.giftSayOn = function (cid, m) {
    var p = XZ.giftPayload(m);
    if (!p) return '';
    var say = XZ.giftSay(cid);
    p.reps = p.reps || [];
    p.reps.push({ who: 'ta', text: say, t: Date.now() });
    if (p.lid) XZ.giftReply(cid, p.lid, 'ta', say);
    if (p.items) p.items.forEach(function (it) {
      if (it && it.lid) XZ.giftReply(cid, it.lid, 'ta', say);
    });
    XZ.touch();
    return say;
  };
  /* 我送出的礼物 TA 必领（3~8 秒由发送方 setTimeout 调，回话时人可能已切走，
     所以 cid 是参数不是现场取）。这里只负责收下与按概率回一句；
     TA 主动送礼物是另一条独立行为，见 XZ.giftAutoTry，绝不在这里回赠。 */
  XZ.giftRespond = function (cid, mid) {
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || (m.kind !== 'gift' && m.kind !== 'giftbox') || m.from !== 'me') return null;
    var p = XZ.giftPayload(m);
    if (!p) return null;
    if (p.status && p.status !== 'pending') return null;
    p.status = 'received';
    p.claimedAt = Date.now();
    var res = { claimed: true, replied: false, back: null };
    if (Math.random() < 0.6) {
      XZ.giftSayOn(cid, m);
      res.replied = true;
    }
    XZ.touch();
    return res;
  };
  /* 我点 TA 的待领卡：领取后 50% 在 1.2~2 秒后补一句留言（同一话术池）。 */
  XZ.giftClaim = function (cid, mid) {
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || (m.kind !== 'gift' && m.kind !== 'giftbox') || m.from !== 'ta') return false;
    var p = XZ.giftPayload(m);
    if (!p) return false;
    if (p.status && p.status !== 'pending') return false;
    p.status = 'received';
    p.claimedAt = Date.now();
    XZ.touch();
    if (Math.random() < 0.5) {
      setTimeout(function () {
        var now = XZ.giftPayload(m);
        if (!now || now.status !== 'received') return;
        XZ.giftSayOn(cid, m);
      }, 1200 + Math.floor(Math.random() * 800));
    }
    return true;
  };
  /* TA 自动送礼（2026-11-28，照 mochi 心意集市）：
     用户发消息后独立掷一次，默认 5%、每天最多 3 件；不是对我送礼的回赠。
     夜里与群聊不触发，钱从 TA 自己的余额扣，不够也照送。 */
  XZ.giftAutoCfg = function (cid) {
    var a = XZ.settingsOf(cid).giftAutoCfg;
    a = (a && typeof a === 'object' && !Array.isArray(a)) ? a : {};
    var pct = Math.round(Number(a.pct));
    var daily = Math.round(Number(a.daily));
    var c = {
      pct: isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 5,
      daily: isFinite(daily) ? Math.max(0, Math.min(99, daily)) : 3
    };
    XZ.settingPatch(cid, 'giftAutoCfg', c);
    return XZ.settingsOf(cid).giftAutoCfg;
  };
  XZ.giftAutoTry = function (cid) {
    cid = cid || XZ.contactId();
    if (!cid || XZ.isGroup(cid) || !XZ.permOn('giftAuto', cid)) return null;
    if (XZ.nightOn && XZ.nightOn()) return null;
    var cfg = XZ.giftAutoCfg(cid);
    if (cfg.pct <= 0) return null;
    var root = XZ.data.giftAutoDay || (XZ.data.giftAutoDay = {});
    var day = new Date().toDateString();
    var rec = root[cid];
    if (!rec || rec.d !== day) rec = { d: day, n: 0 };
    if (cfg.daily > 0 && rec.n >= cfg.daily) return null;
    if (Math.random() * 100 >= cfg.pct) return null;
    var gifts = XZ.allGifts();
    if (!gifts.length) return null;
    var balance = XZ.rpWallet(cid).ta;
    var affordable = gifts.filter(function (g) { return (g.fen || 0) <= balance; });
    var pool = affordable.length ? affordable : gifts;
    var gift = pool[Math.floor(Math.random() * pool.length)];
    rec.n++;
    root[cid] = rec;
    XZ.rpWalletAdd('ta', -(gift.fen || 0), cid);
    var entry = XZ.giftAdd(cid, 'in', gift.name, gift.emoji, gift.wish, gift.fen || 0);
    var delay = 1500 + Math.floor(Math.random() * 2500);
    setTimeout(function () {
      if (!XZ.contact(cid)) return;
      var gm = XZ.push('ta', XZ.ta('回你一件——' + gift.name + '。', cid), {
        kind: 'gift',
        gift: { id: gift.id, cat: gift.cat || '', imgRef: gift.imgRef || '', lid: entry.id, name: gift.name,
                emoji: gift.emoji, fen: gift.fen || 0, wish: gift.wish || '心意',
                ts: Date.now(), status: 'pending', reps: [] }
      }, cid);
      /* 1.5~4 秒后才落：这期间人可能已经离开聊天页（2026-12-01 补提示）。 */
      XZ.notifyTa(cid, gm);
      XZ.touch();
    }, delay);
    XZ.save();
    return { name: gift.name, delay: delay, dayN: rec.n };
  };
  /* 旧回礼池只留给老档与外部兼容；自动回赠已移除，不再由 giftRespond 使用。 */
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

  /* ---------- 落盘一个文件（导出字卡、存档、图片都走这里） ----------

     2026-11-28（用户报「APK 无法导出数据，没有任何反应」）：APK 里原来那条
     `<a download>` + blob: 是彻底静默的——WebView 没有 DownloadListener、blob:
     也不归 DownloadManager 管，点了什么都不发生。现在先问一句原生桥：
     XZAndroid.saveFile(name, mime, base64) 由 MainActivity 写进系统「下载」
     （Q+ 走 MediaStore，不弹权限）。桥不在（浏览器/PWA/老包）才落到原来那条。

     两条入口：
       XZ.download(name, text, mime)      文本（JSON / TXT / CSV）
       XZ.downloadBlob(name, blob)        二进制（图片这类，先读成 base64）
     返回 true 只表示「已经交出去了」，不是「已经看完落盘」。 */
  function nativeSaveOn() {
    return !!(window.XZAndroid && typeof window.XZAndroid.saveFile === 'function');
  }
  /* 文本 → base64（UTF-8）：TextEncoder 拿字节，再分批拼成二进制串过 btoa，
     一次 apply 太大（几 MB 的导出）会爆参数上限，所以按 32KB 切片。 */
  function b64OfText(text) {
    var s = String(text == null ? '' : text);
    var bytes;
    if (window.TextEncoder) bytes = new TextEncoder().encode(s);
    else {
      var bin0 = unescape(encodeURIComponent(s));
      bytes = new Uint8Array(bin0.length);
      for (var j = 0; j < bin0.length; j++) bytes[j] = bin0.charCodeAt(j);
    }
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }
  function nativeSave(name, mime, b64) {
    if (!nativeSaveOn()) return false;
    try {
      /* 桥那头自己会返回写没写成：false 就落回浏览器那条（正常 APK 不会走到） */
      return window.XZAndroid.saveFile(name, mime || 'application/octet-stream', b64) !== false;
    } catch (e) { return false; }
  }
  XZ.download = function (name, text, mime) {
    mime = mime || 'application/json';
    try {
      if (nativeSave(name, mime, b64OfText(text))) return true;
    } catch (e) {}
    try {
      var blob = new Blob([text], { type: mime + ';charset=utf-8' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 400);
      return true;
    } catch (e) { return false; }
  };
  /* 二进制落盘（图片 / 压缩包）：APK 走同一条桥，浏览器仍用 objectURL。 */
  XZ.downloadBlob = function (name, blob) {
    if (!blob) return false;
    var mime = blob.type || 'application/octet-stream';
    if (nativeSaveOn()) {
      try {
        var r = new FileReader();
        r.onload = function () {
          var u = String(r.result || ''), i = u.indexOf(',');
          nativeSave(name, mime, i >= 0 ? u.slice(i + 1) : '');
        };
        r.readAsDataURL(blob);
        return true;
      } catch (e) {}
    }
    try {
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
    else if (k === 'ask') body = '[提问] ' + (m.text || '');
    else if (k === 'divine') body = '[占卜] ' + (m.text || '');
    else if (k === 'box') body = '[周边] ' + (m.text || '');
    else if (k === 'fwd') {
      /* 转发 / 转来（2026-11-30）：导出只给一句提要，逐条正文在卡片里 */
      var fw = m.fwd || {};
      var fn = fw.fname || '';
      body = (fw.leak ? '[转来] ' : '[转发] ') +
        ((Array.isArray(fw.items) && fw.items.length) || 0) + ' 条消息' +
        (fn ? ' · 来自与「' + fn + '」的对话' : '');
    }
    else if (m.letter) body = '[一封信 · 去信箱读]';
    else {
      body = m.text || '';
      /* 撤过字卡的那条（2026-11-19）：导出的正文只给剩下的卡——
         撤掉的那几张不进这份导出（它们只在屏上的撤件清单里看得到）。 */
      if (Array.isArray(m.cardRetracted) && m.cardRetracted.length) {
        body = XZ.liveTextOf(m) || '（字卡已撤回）';
      }
    }
    var prefix = m.quote ? '（引用 ' +
      (m.quote.xcid ? '「' + (m.quote.xname || XZ.contactName(m.quote.xcid) || '别处') + '」那边的话：' : '') +
      (m.quote.text || '') + '）\n    ' : '';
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
    /* 2026-12-01 用户口径：聊天记录要留全部历史，不再超 600 条砍最旧 200 条。
       配额真满时 persist() 会明示（saveBad），不至于静默坏档。 */
    /* 消息音效只认这一处落库口：ta 来消息 / me 发消息各响各的，system 不响。
       sound.js 未加载时静默跳过（脚本顺序保证它在 app 之前，这里纯防御）。 */
    if (XZ.sound && XZ.sound.onPush) XZ.sound.onPush(from);
    /* 悬浮小窗实时刷新（2026-11-30）：用户要在游戏里看到微信小框那种实时对话。
       消息无论走前台横幅（notifyFor）还是后台通知（notify.send），都会经过这一处；
       在这里推一次，reply 的两条分支都漏不掉。app 在后台才推，前台有整页聊天。
       cue＝「TA 说的这条要不要让小窗轻震一下」：真正判定在 app.js 的 apkFloatSync——
       只有这一条不会弹系统通知、且不是静音档时才震（避免双提示）。 */
    if (from !== 'system' && typeof document !== 'undefined' && document.hidden && XZ.apkFloatSync) {
      try { XZ.apkFloatSync({ cid: c.id, body: text, cue: from === 'ta' }); } catch (e) {}
    }
    return m;
  };

  /* TA 主动说的一句要不要提示（2026-12-01）：日程自动更新、礼物回礼、通话里增频
     说的那些话与接通问候，过去只落聊天、不走通知——人不在聊天页就只剩一个红点，
     还真以为「TA 没说话」。统一从这一口走，判据全在 notify.send 里：
     正看着这位（watching）吞掉、后台走系统通知、开关/静音/按人设置都照旧生效。
     ⚠ 用户当场看着结果的那几处（拆盒、占卜牌面）**别接**：页面上已经画出来了，
       再弹一条横幅只是噪音。
     med 是 bubbleMedia 那种 {label,...}，有就用标签出词（表情/图片不说「[图片]」）。 */
  XZ.notifyTa = function (cid, m, med) {
    if (!cid || !m || !XZ.notify || !XZ.notify.send) return;
    if (m.from && m.from !== 'ta') return;
    var body = (med && med.label) || m.text || '';
    if (!body) return;
    var o = {
      title: XZ.contactName ? XZ.contactName(cid) : '',
      body: body,
      src: 'chat',
      uid: 'chat:' + cid,
      cid: cid,
      med: med || null,
      action: function () { if (XZ.notify.openChat) XZ.notify.openChat(cid); }
    };
    try { XZ.notify.send(o); } catch (e) {}
  };

  /* ---------- 按联系人的在途钟 ---------- */
  XZ.cxReplySet = function (cid, rec) {
    if (!cid || !rec) return;
    XZ.data.cxReplyAtByCid = XZ.data.cxReplyAtByCid || {};
    XZ.data.cxReplyAtByCid[cid] = Object.assign({}, rec, { cid: cid });
    XZ.data.cxReplyAt = XZ.data.cxReplyAtByCid[cid];
  };
  XZ.cxReplyDel = function (cid) {
    XZ.data.cxReplyAtByCid = XZ.data.cxReplyAtByCid || {};
    delete XZ.data.cxReplyAtByCid[cid];
    if (XZ.data.cxReplyAt && XZ.data.cxReplyAt.cid === cid) XZ.data.cxReplyAt = null;
  };
  XZ.mailReplySet = function (cid, at, replyTo) {
    if (!cid || !at) return;
    XZ.data.mailReplyAtByCid = XZ.data.mailReplyAtByCid || {};
    XZ.data.mailReplyToByCid = XZ.data.mailReplyToByCid || {};
    XZ.data.mailReplyAtByCid[cid] = at;
    if (replyTo) XZ.data.mailReplyToByCid[cid] = replyTo;
    else delete XZ.data.mailReplyToByCid[cid];
    XZ.data.mailReplyAt = at;
    XZ.data.mailReplyCid = cid;
  };
  XZ.mailReplyDel = function (cid) {
    XZ.data.mailReplyAtByCid = XZ.data.mailReplyAtByCid || {};
    XZ.data.mailReplyToByCid = XZ.data.mailReplyToByCid || {};
    delete XZ.data.mailReplyAtByCid[cid];
    delete XZ.data.mailReplyToByCid[cid];
    if (XZ.data.mailReplyCid === cid) {
      XZ.data.mailReplyAt = 0;
      XZ.data.mailReplyCid = '';
    }
  };
  XZ.mailReplyDue = function (now) {
    var map = XZ.data.mailReplyAtByCid || {};
    var targets = XZ.data.mailReplyToByCid || {};
    return Object.keys(map).map(function (cid) {
      return { cid: cid, at: map[cid], replyTo: targets[cid] || '' };
    }).filter(function (r) {
      return r.at > 0 && r.at <= now;
    }).sort(function (a, b) { return a.at - b.at; });
  };

  /* ---------- 小框回话（2026-11-28） ----------
     APK 通知栏「回一句 / 拍一拍」、悬浮小窗、长按图标「回一句」共用这一口。
     以前只有聊天页里的输入框能发消息，send/reply 锁在视图闭包里；通知栏摸不到。
     这里只做路由与降级：
       · 聊天页挂着（XZ.cxQuickSay）→ 交给它，内部复用 send 的收尾（音效/存档/回复）；
       · 没挂（人在别的页 / 进程刚起）→ 先把这句落库，再借 cxReplyAt 这只钟记一笔
         「到点补回话」——进聊天页时现有的补钟逻辑（view-chuanxun 的 rearm）会接住，
         刷新/重开也不丢（cxReplyAt 在 load 白名单里，2026-11-19 就有了）。
     ⚠ 不新增存档字段：一条消息 + cxReplyAt 就够，不为这个功能多养一只账。 */
  function quickHas(cid, opId) {
    if (!opId) return false;
    var ms = XZ.chat(cid).msgs || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id === opId) return true;
    return false;
  }
  function quickPush(cid, opId, text, extra) {
    if (opId && quickHas(cid, opId)) return false;
    var ex = Object.assign({}, extra || {});
    if (opId) ex.id = opId;
    XZ.push('me', text, ex, cid);
    return true;
  }
  XZ.quickPush = quickPush;
  function quickAck(opId, ok) {
    if (!opId) return;
    try {
      if (window.XZAndroid && typeof window.XZAndroid.quickAck === 'function') {
        window.XZAndroid.quickAck(String(opId), !!ok);
      }
    } catch (e) {}
  }
  function quickCommit(opId) {
    var ok = false;
    try { ok = !!XZ.flush(); } catch (e) {}
    quickAck(opId, ok);
    return ok;
  }

  function quickSayDo(cid, text, quote, opId) {
    var s = String(text == null ? '' : text).trim();
    if (!s) { quickAck(opId, false); return false; }
    var id = cid || (XZ.data && XZ.data.activeChat) || (XZ.contactId ? XZ.contactId() : '');
    if (id && XZ.contact && XZ.contact(id) && XZ.switchContact) XZ.switchContact(id);
    /* 在通知/小窗回过话＝这一位看过了：桌面徽标当场收掉（以前只有 switchContact
       那条清零路径，回话走广播不经过它，widget 就一直亮着未读）。 */
    if (XZ.apkWidgetSeen) { try { XZ.apkWidgetSeen(id); } catch (e) {} }
    if (XZ.cxQuickSay) { XZ.cxQuickSay(s, opId, quote || null); quickCommit(opId); return true; }
    quickPush(id, opId, s, quote ? { quote: quote } : null);
    if (XZ.haptic) XZ.haptic(8);
    XZ.touch();
    XZ.cxReplySet(id, { at: Date.now() + 1200, dice: true, silent: '' });
    quickCommit(opId);
    return true;
  }
  XZ.quickSay = function (cid, text, opId) {
    return quickSayDo(cid, text, null, opId);
  };
  /* 悬浮窗长按引用：原生只交消息 id，网页按这一位的真实消息现取载荷。
     引用的原话绝不经过繁体显示层，落进 m.quote 的永远是简体存档原文。 */
  XZ.quickQuoteOf = function (cid, mid) {
    if (!cid || !mid || !XZ.chat) return null;
    var ms = XZ.chat(cid).msgs || [], m = null;
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id === mid) { m = ms[i]; break; }
    if (!m) return null;
    var k = m.kind || '', text = '';
    if (k === 'image') return { from: m.from, sender: m.sender || '', text: '[图片]', img: m.media || '', inline: m.inline || '' };
    if (!k || k === 'daily') text = XZ.liveTextOf ? (XZ.liveTextOf(m, cid) || m.text || '') : (m.text || '');
    else if (k === 'voice') text = '[语音]';
    else if (k === 'poke') text = XZ.pokeSay ? XZ.pokeSay(m.from, m.text, cid,
      (m.pokeWho && XZ.isGroup(cid)) ? XZ.memberName(cid, m.pokeWho) : '') : '[拍一拍]';
    else if (k === 'rp') text = '[红包]';
    else if (k === 'gift') text = '[礼物] ' + ((m.gift && m.gift.name) || '礼物');
    else if (k === 'takeout') text = '[外卖] ' + ((m.takeout && m.takeout.shop) || '外卖');
    else if (k === 'ask') text = '[提问] ' + (m.text || '');
    else if (k === 'box') text = '[周边] ' + (m.text || '');
    else text = m.text || '';
    return { from: m.from, sender: m.sender || '', text: String(text || '') };
  };
  XZ.quickSayQuote = function (cid, payload, opId) {
    var o = {};
    try { o = typeof payload === 'string' ? JSON.parse(payload) : (payload || {}); } catch (e) {}
    var quote = XZ.quickQuoteOf(cid, o.mid || o.quote || '');
    return quickSayDo(cid, o.text || '', quote, opId);
  };

  /* 「拍一拍」同一口：视图挂着就走 doPoke（动作原文、群成员署名都在那边），
     没挂就先落一条 kind:'poke'，回复同样靠 cxReplyAt 补。 */
  XZ.quickPoke = function (cid, opId) {
    var id = cid || (XZ.data && XZ.data.activeChat) || (XZ.contactId ? XZ.contactId() : '');
    if (id && XZ.contact && XZ.contact(id) && XZ.switchContact) XZ.switchContact(id);
    if (XZ.apkWidgetSeen) { try { XZ.apkWidgetSeen(id); } catch (e) {} }
    if (XZ.cxQuickPoke) { XZ.cxQuickPoke(opId); quickCommit(opId); return true; }
    quickPush(id, opId, (XZ.pokePick && XZ.pokePick()) || '', { kind: 'poke' });
    XZ.touch();
    XZ.cxReplySet(id, { at: Date.now() + 1200, dice: true, silent: '' });
    quickCommit(opId);
    return true;
  };

  /* 小框里的附件（2026-11-28）：通知回话卡上的「发张图 / 发段语音」。
     落库格式跟聊天页那两口一模一样（view-chuanxun 的 sendPic / 录音回调）：
       image = { kind:'image', imgKind:'image', media:key, inline? }
       voice = { kind:'voice', media:key, dur:秒 }
     视图挂着交给 XZ.cxQuick*（内部同样走 reply）；没挂就落库＋借 cxReplyAt 补回。 */
  XZ.quickImage = function (cid, dataUrl, opId) {
    if (!dataUrl) { quickAck(opId, false); return false; }
    var id = cid || (XZ.data && XZ.data.activeChat) || (XZ.contactId ? XZ.contactId() : '');
    if (id && XZ.contact && XZ.contact(id) && XZ.switchContact) XZ.switchContact(id);
    if (XZ.apkWidgetSeen) { try { XZ.apkWidgetSeen(id); } catch (e) {} }
    if (XZ.cxQuickImage) {
      Promise.resolve(XZ.cxQuickImage(dataUrl, opId)).then(function () { quickCommit(opId); }, function () { quickAck(opId, false); });
      return true;
    }
    XZ.media.putData(dataUrl).then(function (r) {
      quickPush(id, opId, '', { kind: 'image', imgKind: 'image', media: (r && r.key) || '', inline: (r && r.inline) || '' });
      XZ.touch();
      XZ.cxReplySet(id, { at: Date.now() + 1200, dice: true, silent: '' });
      quickCommit(opId);
    }, function () { quickAck(opId, false); });
    return true;
  };
  /* payload 是原生拼的 { data:dataURL, dur:秒 } 字符串。 */
  XZ.quickVoice = function (cid, payload, opId) {
    var o = {};
    try { o = typeof payload === 'string' ? JSON.parse(payload) : (payload || {}); } catch (e) {}
    if (!o.data) { quickAck(opId, false); return false; }
    var id = cid || (XZ.data && XZ.data.activeChat) || (XZ.contactId ? XZ.contactId() : '');
    if (id && XZ.contact && XZ.contact(id) && XZ.switchContact) XZ.switchContact(id);
    if (XZ.apkWidgetSeen) { try { XZ.apkWidgetSeen(id); } catch (e) {} }
    if (XZ.cxQuickVoice) {
      Promise.resolve(XZ.cxQuickVoice(o, opId)).then(function () { quickCommit(opId); }, function () { quickAck(opId, false); });
      return true;
    }
    fetch(o.data).then(function (r) { return r.blob(); }).then(function (blob) {
      return XZ.media.put(XZ.media.keyOf('voice'), blob).then(function (key) {
        quickPush(id, opId, '', { kind: 'voice', media: key, dur: o.dur || 1 });
        XZ.touch();
        XZ.cxReplySet(id, { at: Date.now() + 1200, dice: true, silent: '' });
        quickCommit(opId);
      });
    }).catch(function () { quickAck(opId, false); });
    return true;
  };
  /* 小窗表情条（2026-11-30）：原生只交一个 media 钥匙——表情包的字节本来就在本机，
     不再走一遍 dataURL。落库形状跟聊天页发表情一致（kind:'image' + imgKind:'sticker'），
     所以气泡、引用、转发、记录统计全都认得它。 */
  XZ.quickSticker = function (cid, key, opId) {
    key = String(key == null ? '' : key);
    if (!key) { quickAck(opId, false); return false; }
    var id = cid || (XZ.data && XZ.data.activeChat) || (XZ.contactId ? XZ.contactId() : '');
    if (id && XZ.contact && XZ.contact(id) && XZ.switchContact) XZ.switchContact(id);
    if (XZ.apkWidgetSeen) { try { XZ.apkWidgetSeen(id); } catch (e) {} }
    quickPush(id, opId, '', { kind: 'image', imgKind: 'sticker', media: key });
    XZ.touch();
    XZ.cxReplySet(id, { at: Date.now() + 1200, dice: true, silent: '' });
    quickCommit(opId);
    return true;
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
    ['ask', 'divine', 'rp', 'gift', 'takeout', 'plinv', 'quote', 'sticker', 'imgKind', 'dur', 'letter', 'imgs', 'cardRetracted', 'fwd'].forEach(function (k) {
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
  XZ.rpAutoCfg = function (cid) {
    var a = XZ.settingsOf(cid).rpAuto;
    a = (a && typeof a === 'object') ? a : {};
    var c = {
      pct: typeof a.pct === 'number' && isFinite(a.pct) ? Math.max(0, Math.min(100, a.pct)) : 4,
      daily: typeof a.daily === 'number' && isFinite(a.daily) ? Math.max(0, a.daily) : 5
    };
    XZ.settingPatch(cid, 'rpAuto', c);
    return XZ.settingsOf(cid).rpAuto;
  };
  /* 自动红包当日计数：本地日期键，跨天翻篇（UTC 口径会把凌晨记到前一天，mochi #1256 同一条课）。 */
  XZ.rpDaily = function (cid) {
    cid = cid || XZ.contactId();
    var d = XZ.settingsOf(cid).rpDay;
    if (!d || typeof d !== 'object') d = { day: '', n: 0 };
    var now = new Date();
    var day = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();
    if (d.day !== day) { d.day = day; d.n = 0; }
    if (typeof d.n !== 'number' || !isFinite(d.n) || d.n < 0) d.n = 0;
    XZ.settingSet(cid, 'rpDay', d);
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
     分类 17 种（2026-11-24 商场扩柜台，见下面那段新注释），各带一枚小图标（GIFT_CAT_ICON）；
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
     分类 17 种（原七类 + 睡眠/照顾/书房/花草/运动 + 穿戴/香气/洗护/数码/手作），各带一枚小图标（GIFT_CAT_ICON）。⚠ **生活日常打头，吃食挪后**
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
  /* 17 类（2026-11-24 商场扩柜台）：原七类相对顺序不动、日常仍打头；
     2026-11-22 五类都是过日子里的分段（睡眠/照顾/书房/花草是屋里的事，运动是出门那一路的）；
     2026-11-24 再收五类——穿戴/香气/洗护是身上的讲究，数码/手作是手里的事。
     ⚠ 用户明令：「不要宠物，不要任何母婴」——这两类不收，商品里也不许夹带。
     边界：书房不收数码（数码另立）、照顾不卖洗护（洗护另立）；香气只管气味，
     睡眠里的助眠小件不挪过来。
     ⚠ 别把「全部」加回来，也别把吃食挪到生活类前面。 */
  XZ.GIFT_CATS = ['日常', '穿戴', '香气', '洗护', '睡眠', '照顾', '书房', '数码', '花草', '出门', '运动', '手作', '陪伴', '吃饭', '喝的', '茶点', '水果'];
  XZ.GIFT_CAT_ICON = {
    日常: '🧦', 穿戴: '🧣', 香气: '🕯️', 洗护: '🧴', 睡眠: '🛌', 照顾: '🩺',
    书房: '📖', 数码: '🎧', 花草: '🌿', 出门: '🎬', 运动: '🏃', 手作: '🧶',
    陪伴: '🌙', 吃饭: '🍚', 喝的: '🥛', 茶点: '🍪', 水果: '🍓'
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
    { id: 'g_humid',     name: '加湿器',   emoji: '💨', fen: 3200,  cat: '日常', wish: '屋里太干了，开着加湿器睡' },
    { id: 'g_hotbag',    name: '热水袋',   emoji: '♨️', fen: 1200,  cat: '日常', wish: '灌好热水袋了，被窝不会凉了' },
    { id: 'g_bandaid',   name: '创可贴',   emoji: '🩹', fen: 350,   cat: '日常', wish: '创可贴放你桌上了，磕到能用' },
    { id: 'g_plant',     name: '一小盆绿植', emoji: '🪴', fen: 1580, cat: '日常', wish: '给你桌上挑了盆小绿萝，看着心情好' },
    { id: 'g_teddy',     name: '小熊',     emoji: '🧸', fen: 6600,  cat: '日常', wish: '看到一只小熊很像你，就抱回来了' },
    { id: 'g_vit',       name: '维C',      emoji: '💊', fen: 880,   cat: '日常', wish: '换季容易感冒，维C放你桌上了' },
    { id: 'g_sunq',      name: '晒过的被子', emoji: '🛏️', fen: 0,   cat: '日常', wish: '今天太阳好，被子晒过了，今晚睡得香' },
    { id: 'g_bouquet',   name: '一小束花', emoji: '💐', fen: 3900,  cat: '日常', wish: '路过花店顺手买的一小束，插你桌上那个瓶里' },
    { id: 'g_slippers',  name: '居家拖鞋', emoji: '🩴', fen: 3600,  cat: '日常', wish: '居家拖鞋给你换了双新的，软底的' },
    { id: 'g_earmuff',   name: '毛绒耳罩', emoji: '🎧', fen: 1680,  cat: '日常', wish: '天冷耳朵冻得慌，给你买了副毛绒耳罩' },
    { id: 'g_thermal',   name: '保暖内衣', emoji: '🧥', fen: 6800,  cat: '日常', wish: '要降温了，给你买了套保暖的，贴身穿' },
    { id: 'g_silkscarf', name: '一条丝巾', emoji: '🧣', fen: 3800,  cat: '日常', wish: '丝巾很衬你，给你挑了条素净的' },
    { id: 'g_bookmark',  name: '一枚书签', emoji: '🔖', fen: 280,   cat: '日常', wish: '看到个木质书签，上头刻了句你爱听的话' },
    { id: 'g_notebook',  name: '一本空白本',emoji:'📓', fen: 1800,  cat: '日常', wish: '给你买了本空白的，想到什么就往上写' },
    { id: 'g_pen',       name: '一支顺滑的笔',emoji:'🖊️',fen:1200, cat: '日常', wish: '这支笔写起来很顺，给你也买了一支' },
    { id: 'g_mug',       name: '一只厚马克杯',emoji:'☕',fen:2200, cat: '日常', wish: '这杯子厚实，早上捧着暖手，给你挑了一只' },
    { id: 'g_earplug',   name: '一副软耳塞',emoji:'🎧', fen: 380,   cat: '日常', wish: '你睡眠浅，买了副软耳塞，今晚试试' },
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
    { id: 'g_promises',  name: '答应你件事', emoji: '🤞', fen: 0,   cat: '陪伴', wish: '你上次说的那件事，我记着呢，答应你办到' },
    /* --- 穿戴（2026-11-24 商场扩柜台）：身上穿的、出门戴的，不收包和鞋类大件 --- */
    { id: 'g_wear_scarf',    name: '羊毛围巾',   emoji: '🧣', fen: 2800,  cat: '穿戴', wish: '天冷了，这条围巾给你围上，别让风灌进脖子' },
    { id: 'g_wear_shawl',    name: '羊绒披肩',   emoji: '🧣', fen: 9800,  cat: '穿戴', wish: '空调房里冷，这条披肩放你椅子上了' },
    { id: 'g_wear_beanie',   name: '针织帽',     emoji: '🧶', fen: 1800,  cat: '穿戴', wish: '买了顶软一点的毛线帽，起风的时候戴上' },
    { id: 'g_wear_socks',    name: '羊毛袜',     emoji: '🧦', fen: 1280,  cat: '穿戴', wish: '天凉了，给你买了双厚袜子，脚别冻着' },
    { id: 'g_wear_slippers', name: '棉拖鞋',     emoji: '🩴', fen: 1200,  cat: '穿戴', wish: '家里那双拖鞋底磨平了，换双新的给你' },
    { id: 'g_wear_lounge',   name: '家居服',     emoji: '👕', fen: 3800,  cat: '穿戴', wish: '给你买了套家居服，回家就换上，别穿着外衣瘫着' },
    { id: 'g_wear_silk',     name: '真丝睡衣',   emoji: '👘', fen: 12800, cat: '穿戴', wish: '你上次说睡衣勒，挑了件真丝的，不勒' },
    { id: 'g_wear_linen',    name: '亚麻衬衫',   emoji: '👔', fen: 6800,  cat: '穿戴', wish: '天热穿亚麻的透气，给你买了一件，试试看' },
    { id: 'g_wear_tee',      name: '纯棉T恤',    emoji: '👕', fen: 2800,  cat: '穿戴', wish: '基本款纯棉的，买了一件给你打底穿' },
    { id: 'g_wear_coat',     name: '薄外套',     emoji: '🧥', fen: 8800,  cat: '穿戴', wish: '早晚温差大，这件外套塞包里不占地方' },
    { id: 'g_wear_gloves',   name: '针织手套',   emoji: '🧤', fen: 980,   cat: '穿戴', wish: '手套放你包里了，骑车的时候戴上' },
    { id: 'g_wear_sleeves',  name: '袖套',       emoji: '🎽', fen: 680,   cat: '穿戴', wish: '洗碗别湿袖子，给你买了副袖套' },
    { id: 'g_wear_hairband', name: '发带',       emoji: '🎀', fen: 580,   cat: '穿戴', wish: '你碎发总挡眼睛，这个发带压一下就好' },
    { id: 'g_wear_clip',     name: '发夹',       emoji: '📎', fen: 380,   cat: '穿戴', wish: '看到这个小夹子，想起你总别不住头发' },
    { id: 'g_wear_silkscarf',name: '丝巾',       emoji: '🧣', fen: 1980,  cat: '穿戴', wish: '丝巾给你系包上了，风一吹就好看' },
    { id: 'g_wear_apron',    name: '围裙',       emoji: '🧑‍🍳', fen: 1280, cat: '穿戴', wish: '你做饭总弄脏衣服，围裙挂厨房了' },
    { id: 'g_wear_yogasock', name: '瑜伽袜',     emoji: '🧦', fen: 880,   cat: '穿戴', wish: '练瑜伽别光脚踩垫子，给你买了双防滑的' },
    { id: 'g_wear_earmuff',  name: '保暖耳罩',   emoji: '☃️', fen: 780,   cat: '穿戴', wish: '冬天耳朵冻红了，给你买了个软耳罩' },
    /* --- 香气（2026-11-24）：只管气味这件事；睡眠类的助眠小件不挪过来 --- */
    { id: 'g_scent_candle',  name: '香薰蜡烛',   emoji: '🕯️', fen: 2800,  cat: '香气', wish: '点了一整晚雪松味，屋里有味道了才像住进来' },
    { id: 'g_scent_incense', name: '线香',       emoji: '🪵', fen: 980,   cat: '香气', wish: '买了盒檀香，你睡前点一支，别烧一半就吹了' },
    { id: 'g_scent_stone',   name: '扩香石',     emoji: '🪨', fen: 1280,  cat: '香气', wish: '扩香石放你桌上了，滴两滴就行，别倒太多' },
    { id: 'g_scent_sachet',  name: '衣橱香袋',   emoji: '🌸', fen: 580,   cat: '香气', wish: '衣柜里挂了个香袋，找衣服的时候会闻到' },
    { id: 'g_scent_perfume', name: '香水小样',   emoji: '💐', fen: 1980,  cat: '香气', wish: '柜台上闻了一圈，挑了支不冲的给你试试' },
    { id: 'g_scent_spray',   name: '香氛喷雾',   emoji: '💨', fen: 880,   cat: '香气', wish: '枕头边喷了一点，闻着像晒过太阳的被子' },
    { id: 'g_scent_sage',    name: '鼠尾草',     emoji: '🌿', fen: 680,   cat: '香气', wish: '买了束鼠尾草，你说屋里该有点清清爽爽的味道' },
    { id: 'g_scent_orange',  name: '柑橘香膏',   emoji: '🍊', fen: 480,   cat: '香气', wish: '剥橘子的时候想起这个，给你买了一小盒' },
    { id: 'g_scent_chip',    name: '雪松香片',   emoji: '🪵', fen: 680,   cat: '香气', wish: '衣柜里夹了两片雪松，木头味很淡' },
    { id: 'g_scent_car',     name: '车载香薰',   emoji: '🚗', fen: 1280,  cat: '香气', wish: '你车上那股味该换了，挂个清淡的' },
    { id: 'g_scent_lamp',    name: '香薰灯',     emoji: '💡', fen: 1680,  cat: '香气', wish: '那种小小的香薰灯，睡前开着不刺眼' },
    { id: 'g_scent_oil',     name: '精油',       emoji: '🌱', fen: 1580,  cat: '香气', wish: '买了瓶甜橙精油，滴在扩香石上整屋都是甜的' },
    { id: 'g_scent_osman',   name: '桂花香囊',   emoji: '🌼', fen: 380,   cat: '香气', wish: '路过桂花树下买的，装了一小袋给你' },
    { id: 'g_scent_whitetea',name: '白茶香薰',   emoji: '🍵', fen: 1980,  cat: '香气', wish: '白茶味很轻，不像香水那么闹，适合你' },
    { id: 'g_scent_wood',    name: '木质调香水', emoji: '🪵', fen: 6800,  cat: '香气', wish: '你说喜欢木头味，这支留香不久，正好' },
    { id: 'g_scent_warmer',  name: '暖手香袋',   emoji: '🔥', fen: 580,   cat: '香气', wish: '冬天手冷就攥着这个，还有点淡淡的香气' },
    { id: 'g_scent_bodymist',name: '浴后香雾',   emoji: '🛁', fen: 980,   cat: '香气', wish: '洗完澡喷一点，像刚晒过的衣服那样干净' },
    { id: 'g_scent_bookmark',name: '书签香片',   emoji: '🔖', fen: 380,   cat: '香气', wish: '书里夹一片，翻到那页就有味道' },
    /* --- 洗护（2026-11-24）：日常打理；照顾类只管身体不舒服时的照料 --- */
    { id: 'g_care_hand',     name: '护手霜',     emoji: '🧴', fen: 480,   cat: '洗护', wish: '你手总是干，护手霜塞你包里了' },
    { id: 'g_care_lip',      name: '润唇膏',     emoji: '💄', fen: 380,   cat: '洗护', wish: '风大嘴唇裂了，这支涂着不黏' },
    { id: 'g_care_body',     name: '身体乳',     emoji: '🧴', fen: 1280,  cat: '洗护', wish: '洗完澡趁湿涂，皮肤不会发紧' },
    { id: 'g_care_shower',   name: '沐浴露',     emoji: '🛁', fen: 1280,  cat: '洗护', wish: '换了瓶味道淡的，你皮肤敏感别用太冲的' },
    { id: 'g_care_shampoo',  name: '洗发水',     emoji: '🧴', fen: 1580,  cat: '洗护', wish: '你说头皮容易油，买了瓶控油的试试' },
    { id: 'g_care_rinse',    name: '护发素',     emoji: '💇', fen: 980,   cat: '洗护', wish: '洗完头别省这一步，不然梳不开' },
    { id: 'g_care_mask',     name: '发膜',       emoji: '🧖', fen: 1980,  cat: '洗护', wish: '周末有空做个发膜，头发会软很多' },
    { id: 'g_care_face',     name: '洗面奶',     emoji: '🧼', fen: 880,   cat: '洗护', wish: '氨基酸那支温和，你早上用这个' },
    { id: 'g_care_sheet',    name: '补水面膜',   emoji: '🧖‍♀️', fen: 1280, cat: '洗护', wish: '熬夜那晚给你贴一片，别不把脸当回事' },
    { id: 'g_care_wash',     name: '洗手液',     emoji: '🧼', fen: 380,   cat: '洗护', wish: '洗手液换了个味道好闻的，放洗手台上了' },
    { id: 'g_care_tooth',    name: '软毛牙刷',   emoji: '🪥', fen: 280,   cat: '洗护', wish: '牙刷该换了，买了软毛的，别再刷出血' },
    { id: 'g_care_mouth',    name: '漱口水',     emoji: '🥤', fen: 680,   cat: '洗护', wish: '吃完火锅用这个漱一下，嘴里清爽' },
    { id: 'g_care_toner',    name: '护肤水',     emoji: '💧', fen: 1980,  cat: '洗护', wish: '你那瓶快见底了，补了一瓶同款的' },
    { id: 'g_care_cream',    name: '面霜',       emoji: '🫙', fen: 2800,  cat: '洗护', wish: '天干，面霜放你梳妆台上了' },
    { id: 'g_care_sun',      name: '防晒霜',     emoji: '☀️', fen: 1280,  cat: '洗护', wish: '出门记得涂，别又晒脱皮' },
    { id: 'g_care_clean',    name: '卸妆膏',     emoji: '🧽', fen: 1580,  cat: '洗护', wish: '化完妆别拿纸巾硬擦，用这个卸' },
    { id: 'g_care_comb',     name: '木梳',       emoji: '🪵', fen: 580,   cat: '洗护', wish: '牛角梳不好找，先给你一把木的，顺头发不拉扯' },
    { id: 'g_care_nail',     name: '指甲刀',     emoji: '💅', fen: 280,   cat: '洗护', wish: '指甲长了，给你买了套小的，放包里' },
    /* --- 数码（2026-11-24）：书房只管读写、不收数码，这边是手里那点小电器 --- */
    { id: 'g_digi_earbuds',  name: '蓝牙耳机',   emoji: '🎧', fen: 16800, cat: '数码', wish: '你通勤路上总没东西听，这副耳机续航长' },
    { id: 'g_digi_battery',  name: '充电宝',     emoji: '🔋', fen: 9800,  cat: '数码', wish: '手机老没电，充电宝放你包里，线也配好了' },
    { id: 'g_digi_case',     name: '手机壳',     emoji: '📱', fen: 2800,  cat: '数码', wish: '挑了个素色的壳，不花哨，摔了也不心疼' },
    { id: 'g_digi_glass',    name: '钢化膜',     emoji: '🛡️', fen: 980,   cat: '数码', wish: '你屏幕那道划痕该遮一下了，贴膜买好了' },
    { id: 'g_digi_speaker',  name: '蓝牙音箱',   emoji: '🔊', fen: 12800, cat: '数码', wish: '周末在家放歌用这个，比手机外放好多了' },
    { id: 'g_digi_night',    name: '小夜灯',     emoji: '💡', fen: 1280,  cat: '数码', wish: '起夜别开大灯，这个小夜灯插上就行' },
    { id: 'g_digi_stand',    name: '桌面支架',   emoji: '📐', fen: 1280,  cat: '数码', wish: '手机架起来看，别再低头驼着背' },
    { id: 'g_digi_wireless', name: '无线充电器', emoji: '⚡', fen: 6800,  cat: '数码', wish: '桌上放一个，手机往上一搁就充电' },
    { id: 'g_digi_usb',      name: 'U盘',        emoji: '💾', fen: 2800,  cat: '数码', wish: '你要的那个文件我拷进 U 盘了，别总传微信' },
    { id: 'g_digi_keyboard', name: '机械键盘',   emoji: '⌨️', fen: 18800, cat: '数码', wish: '你说打字手感重要，挑了个声音轻的' },
    { id: 'g_digi_mouse',    name: '鼠标',       emoji: '🖱️', fen: 8800,  cat: '数码', wish: '你那个滚轮不顺了，换一个' },
    { id: 'g_digi_lamp',     name: '台灯',       emoji: '🪔', fen: 15800, cat: '数码', wish: '你总在暗处看屏幕，台灯放桌上了，光线柔一点' },
    { id: 'g_digi_frame',    name: '电子相框',   emoji: '🖼️', fen: 12800, cat: '数码', wish: '把你那几张照片放进去，会自动轮着放' },
    { id: 'g_digi_recorder', name: '录音笔',     emoji: '🎙️', fen: 9800,  cat: '数码', wish: '你说想记点东西，录下来比手写快' },
    { id: 'g_digi_alarm',    name: '闹钟音箱',   emoji: '⏰', fen: 6800,  cat: '数码', wish: '早上闹钟太刺耳，这个能放音乐叫你' },
    { id: 'g_digi_cable',    name: '数据线',     emoji: '🔌', fen: 680,   cat: '数码', wish: '充电线又坏了，买了两根，一根放包里' },
    { id: 'g_digi_pen',      name: '平板手写笔', emoji: '🖊️', fen: 18800, cat: '数码', wish: '你画东西总说不准，这支笔尖细' },
    { id: 'g_digi_fan',      name: '便携风扇',   emoji: '🌀', fen: 2800,  cat: '数码', wish: '天热的时候拿着，别总拿扇子扇' },
    /* --- 手作（2026-11-24）：两个人一起动手，做完的东西才算数 --- */
    { id: 'g_craft_puzzle',  name: '拼图',       emoji: '🧩', fen: 2800,  cat: '手作', wish: '买了盒一千片的，周末一起拼，别急着看结局' },
    { id: 'g_craft_clay',    name: '陶艺体验',   emoji: '🏺', fen: 9800,  cat: '手作', wish: '周末去拉坯吧，做歪了也算我们的' },
    { id: 'g_craft_book',    name: '手账本',     emoji: '📔', fen: 3800,  cat: '手作', wish: '给你买了本手账，想记什么就往上贴' },
    { id: 'g_craft_tape',    name: '和纸胶带',   emoji: '🎨', fen: 1280,  cat: '手作', wish: '买齐了几种颜色，配你那本手账正好' },
    { id: 'g_craft_embroid', name: '刺绣材料包', emoji: '🪡', fen: 1980,  cat: '手作', wish: '绣个歪歪扭扭的也行，做完我给你裱起来' },
    { id: 'g_craft_yarn',    name: '毛线团',     emoji: '🧶', fen: 1280,  cat: '手作', wish: '你上次说想织围巾，先给你起个头' },
    { id: 'g_craft_hook',    name: '钩针',       emoji: '🪝', fen: 680,   cat: '手作', wish: '针买了，线也买了，别再说手痒没工具' },
    { id: 'g_craft_water',   name: '水彩套装',   emoji: '🎨', fen: 6800,  cat: '手作', wish: '挑了十二色，够你画一整本' },
    { id: 'g_craft_dryflower',name:'干花相框',   emoji: '🖼️', fen: 1980,  cat: '手作', wish: '路边那几朵花晒干了，夹进相框就留住了' },
    { id: 'g_craft_candle',  name: '蜡烛套件',   emoji: '🕯️', fen: 2800,  cat: '手作', wish: '自己做的蜡烛味道怪一点也没关系' },
    { id: 'g_craft_leather', name: '皮革钥匙扣', emoji: '🔑', fen: 1280,  cat: '手作', wish: '给你刻了个字母，别弄丢' },
    { id: 'g_craft_postcard',name: '手绘明信片', emoji: '💌', fen: 580,   cat: '手作', wish: '画了张丑丑的明信片，寄给你' },
    { id: 'g_craft_coaster', name: '编织杯垫',   emoji: '🧺', fen: 880,   cat: '手作', wish: '杯垫自己编的，放在你杯子上歪了一点' },
    { id: 'g_craft_dye',     name: '天然染布',   emoji: '🧵', fen: 1980,  cat: '手作', wish: '用茶叶染了块布，颜色很淡，适合你' },
    { id: 'g_craft_spoon',   name: '木工小件',   emoji: '🪚', fen: 2800,  cat: '手作', wish: '做了个小木勺，丑是丑了点，能用' },
    { id: 'g_craft_starmap', name: '星图海报',   emoji: '🌌', fen: 3800,  cat: '手作', wish: '你生日那天的星空，我找人印出来了' },
    { id: 'g_craft_copy',    name: '字帖',       emoji: '✒️', fen: 1280,  cat: '手作', wish: '你说字丑，买本字帖慢慢写，不急' },
    { id: 'g_craft_seal',    name: '印章',       emoji: '📜', fen: 980,   cat: '手作', wish: '刻了枚小印章，写好的纸都盖一下' },

    /* --- 2026-11-24 商场再补一轮：17 类各 6 件，仍是过日子的小东西与整句人话。
           ⚠ 不收宠物、不收母婴（用户明令）；新件只排各类末尾，目录顺序不动。 --- */
    /* 日常 */
    { id: 'g_daily_clip',     name: '晾衣夹',     emoji: '🧺', fen: 280,   cat: '日常', wish: '晾衣夹坏了，顺手换了一把，晒被子正用得上' },
    { id: 'g_daily_bag',      name: '收纳袋',     emoji: '🎒', fen: 380,   cat: '日常', wish: '找了个小袋子，你那些零碎终于有地方放' },
    { id: 'g_daily_umbrella', name: '伞套',       emoji: '☂️', fen: 180,   cat: '日常', wish: '伞湿了别往包里塞，套上这个' },
    { id: 'g_daily_cup',      name: '搪瓷杯',     emoji: '🥛', fen: 680,   cat: '日常', wish: '买了只旧样子的杯子，早上喝水都慢一点' },
    { id: 'g_daily_photo',    name: '旧照片袋',   emoji: '🖼️', fen: 280,   cat: '日常', wish: '你那些照片别压箱底了，找个袋子装好' },
    { id: 'g_daily_hook',     name: '门后挂钩',   emoji: '🪝', fen: 380,   cat: '日常', wish: '门后钉了个钩子，你的外套不用再堆椅子上' },
    /* 睡眠 */
    { id: 'g_sleep_pillowcase', name: '亚麻枕巾', emoji: '🛏️', fen: 580,  cat: '睡眠', wish: '换了条亚麻枕巾，夏天睡着不闷' },
    { id: 'g_sleep_cloud',    name: '云朵抱枕',   emoji: '☁️', fen: 1280,  cat: '睡眠', wish: '抱枕软得像云，你加班回来抱着歇会儿' },
    { id: 'g_sleep_lavender', name: '薰衣草枕',   emoji: '💜', fen: 980,   cat: '睡眠', wish: '薰衣草的枕头，闻着人就慢下来了' },
    { id: 'g_sleep_cap',      name: '针织睡帽',   emoji: '🧶', fen: 380,   cat: '睡眠', wish: '天冷了戴这个睡，头发不会乱' },
    { id: 'g_sleep_nightlight', name: '定时小夜灯', emoji: '💡', fen: 680, cat: '睡眠', wish: '夜灯定了一小时，够你起夜看路' },
    { id: 'g_sleep_goodnight', name: '一夜好梦',  emoji: '🌙', fen: 0,     cat: '睡眠', wish: '不花钱的，今晚早点睡' },
    /* 照顾 */
    { id: 'g_care_facemask',  name: '一次性口罩', emoji: '😷', fen: 180,   cat: '照顾', wish: '出门带着，人多的地方戴上' },
    { id: 'g_care_swab',      name: '碘伏棉签',   emoji: '🩹', fen: 280,   cat: '照顾', wish: '小伤口别不管，棉签一折就能用' },
    { id: 'g_care_lozenge',   name: '润喉含片',   emoji: '🍬', fen: 380,   cat: '照顾', wish: '你说话多了嗓子哑，含一片' },
    { id: 'g_care_eyepatch',  name: '热敷眼罩',   emoji: '👁️', fen: 680,   cat: '照顾', wish: '盯屏幕一天了，敷十分钟再说' },
    { id: 'g_care_alcohol',   name: '消毒棉片',   emoji: '🧴', fen: 180,   cat: '照顾', wish: '钥匙手机擦一擦，回家安心点' },
    { id: 'g_care_doctor',    name: '陪你看医生', emoji: '🩺', fen: 0,     cat: '照顾', wish: '挂号我约好了，你只管跟着去' },
    /* 书房 */
    { id: 'g_study_binder',   name: '活页本',     emoji: '📒', fen: 680,   cat: '书房', wish: '活页的，写错了能换，不用从头来' },
    { id: 'g_study_envelope', name: '牛皮纸袋',   emoji: '✉️', fen: 280,   cat: '书房', wish: '散纸都收进去，桌面上清爽点' },
    { id: 'g_study_ink',      name: '墨水瓶',     emoji: '🖋️', fen: 480,   cat: '书房', wish: '买了瓶墨水，你那支笔又有得写了' },
    { id: 'g_study_readlight', name: '阅读灯',    emoji: '💡', fen: 1280,  cat: '书房', wish: '灯夹在书页上，躺床上看也不刺眼' },
    { id: 'g_study_shelf',    name: '书架隔板',   emoji: '📚', fen: 980,   cat: '书房', wish: '加了层隔板，你的书不用再摞地上' },
    { id: 'g_study_note',     name: '一页摘抄',   emoji: '📝', fen: 0,     cat: '书房', wish: '今天读到一句，抄下来给你看' },
    /* 花草 */
    { id: 'g_plant_rose',     name: '小玫瑰',     emoji: '🌹', fen: 1980,  cat: '花草', wish: '阳台上放了盆玫瑰，开花了叫你' },
    { id: 'g_plant_hyacinth', name: '风信子',     emoji: '🌸', fen: 1280,  cat: '花草', wish: '水培的风信子，香味能飘一屋子' },
    { id: 'g_plant_succulent', name: '多肉拼盘',  emoji: '🪴', fen: 1680,  cat: '花草', wish: '拼了一盘多肉，少浇水反而长得好' },
    { id: 'g_plant_watering', name: '铜制喷壶',   emoji: '🚿', fen: 880,   cat: '花草', wish: '喷壶换了铜的，浇花也像回事' },
    { id: 'g_plant_gloves',   name: '园艺手套',   emoji: '🧤', fen: 380,   cat: '花草', wish: '换盆的时候戴上，别扎着手' },
    { id: 'g_plant_aloe',     name: '一盆芦荟',   emoji: '🌵', fen: 680,   cat: '花草', wish: '芦荟好养，忘了浇水也不死' },
    /* 出门 */
    { id: 'g_out_snow',       name: '看一场雪',   emoji: '❄️', fen: 0,     cat: '出门', wish: '下雪了叫你，我们出去走一圈' },
    { id: 'g_out_nightbus',   name: '坐夜班公交', emoji: '🚌', fen: 280,   cat: '出门', wish: '末班车还没走，带你绕一圈回去' },
    { id: 'g_out_park',       name: '逛公园',     emoji: '🌳', fen: 0,     cat: '出门', wish: '公园的树都绿了，去坐一会儿' },
    { id: 'g_out_firework',   name: '看一场烟火', emoji: '🎆', fen: 380,   cat: '出门', wish: '广场今晚放烟花，我占了位置' },
    { id: 'g_out_seaside',    name: '去海边',     emoji: '🌊', fen: 2800,  cat: '出门', wish: '海风大，记得多穿一件' },
    { id: 'g_out_market',     name: '早市逛逛',   emoji: '🥬', fen: 680,   cat: '出门', wish: '早市热闹，带你去吃刚出锅的' },
    /* 运动 */
    { id: 'g_sport_insoles',  name: '散步鞋垫',   emoji: '👟', fen: 380,   cat: '运动', wish: '垫了这双，走一天脚也不酸' },
    { id: 'g_sport_ball',     name: '瑜伽球',     emoji: '🏐', fen: 1280,  cat: '运动', wish: '球放在角落，看电视的时候能靠着' },
    { id: 'g_sport_wrist',    name: '护腕',       emoji: '🧤', fen: 480,   cat: '运动', wish: '手腕疼就戴上，别硬撑' },
    { id: 'g_sport_hairband', name: '运动发带',   emoji: '🎽', fen: 280,   cat: '运动', wish: '跑步时头发不挡眼睛了' },
    { id: 'g_sport_balance',  name: '平衡垫',     emoji: '🟡', fen: 880,   cat: '运动', wish: '站在上面刷手机，练着玩' },
    { id: 'g_sport_jog',      name: '一场慢跑',   emoji: '🏃', fen: 0,     cat: '运动', wish: '陪你跑一圈，不快，能说话那种' },
    /* 陪伴 */
    { id: 'g_together_rain',  name: '陪你等雨停', emoji: '🌧️', fen: 0,    cat: '陪伴', wish: '伞下站着，雨停了再走' },
    { id: 'g_together_door',  name: '给你留门',   emoji: '🚪', fen: 0,     cat: '陪伴', wish: '再晚也给你留着，不用敲门' },
    { id: 'g_together_stars', name: '一起数星星', emoji: '✨', fen: 0,     cat: '陪伴', wish: '今晚星星多，抬头看一会儿' },
    { id: 'g_together_oldfilm', name: '陪你看老电影', emoji: '🎬', fen: 680, cat: '陪伴', wish: '翻出那部旧的，再看一遍' },
    { id: 'g_together_tuck',  name: '给你盖好被子', emoji: '🛌', fen: 0,   cat: '陪伴', wish: '睡着了别踢被子，我给你掖好' },
    { id: 'g_together_side',  name: '站在你这边', emoji: '🤝', fen: 0,     cat: '陪伴', wish: '不管怎样，我站你这边' },
    /* 穿戴 */
    { id: 'g_wear_corduroy',  name: '灯芯绒帽',   emoji: '🧢', fen: 880,   cat: '穿戴', wish: '灯芯绒的帽子，戴上像旧电影里的人' },
    { id: 'g_wear_linenshirt', name: '棉麻衬衫',  emoji: '👕', fen: 1980,  cat: '穿戴', wish: '棉麻的，夏天穿不贴背' },
    { id: 'g_wear_vest',      name: '针织背心',   emoji: '🧥', fen: 1280,  cat: '穿戴', wish: '天转凉了，套件背心刚好' },
    { id: 'g_wear_scrunchie', name: '绒布发圈',   emoji: '🎀', fen: 280,   cat: '穿戴', wish: '绒布的，不勒头发' },
    { id: 'g_wear_leatherglove', name: '羊皮手套', emoji: '🧤', fen: 1680, cat: '穿戴', wish: '皮的挡风，手不僵' },
    { id: 'g_wear_handkerchief', name: '亚麻手帕', emoji: '🧻', fen: 180, cat: '穿戴', wish: '手帕收在口袋里，比纸巾好用' },
    /* 香气 */
    { id: 'g_scent_sandal',   name: '檀香',       emoji: '🪵', fen: 680,   cat: '香气', wish: '点了根檀香，屋里一下就静了' },
    { id: 'g_scent_neroli',   name: '橙花精油',   emoji: '🍊', fen: 980,   cat: '香气', wish: '橙花的味道，像刚剥开橘子' },
    { id: 'g_scent_pine',     name: '松木香片',   emoji: '🌲', fen: 380,   cat: '香气', wish: '挂车里，像开过一片林子' },
    { id: 'g_scent_camphor',  name: '香樟木条',   emoji: '🪵', fen: 280,   cat: '香气', wish: '衣柜里放两根，衣服是干净的味' },
    { id: 'g_scent_rosewater', name: '玫瑰纯露',  emoji: '🌹', fen: 680,   cat: '香气', wish: '喷一点在枕头上，睡得踏实' },
    { id: 'g_scent_rain',     name: '雨后气息',   emoji: '🌧️', fen: 880,   cat: '香气', wish: '雨后那股土腥味，我做成了香' },
    /* 洗护 */
    { id: 'g_wash_hairoil',   name: '润发精油',   emoji: '💇', fen: 980,   cat: '洗护', wish: '头发毛躁，抹一点就顺了' },
    { id: 'g_wash_scrub',     name: '磨砂膏',     emoji: '🧴', fen: 680,   cat: '洗护', wish: '洗澡时用，皮肤滑一点' },
    { id: 'g_wash_foot',      name: '洗脚盐',     emoji: '🦶', fen: 380,   cat: '洗护', wish: '泡脚放一勺，走一天的路都松了' },
    { id: 'g_wash_floss',     name: '牙线',       emoji: '🪥', fen: 180,   cat: '洗护', wish: '牙线放在显眼处，记得用' },
    { id: 'g_wash_cotton',    name: '棉柔巾',     emoji: '🧻', fen: 280,   cat: '洗护', wish: '棉柔巾比毛巾干净，洗脸用这个' },
    { id: 'g_wash_nail',      name: '护甲油',     emoji: '💅', fen: 480,   cat: '洗护', wish: '涂了一层，指甲看着精神' },
    /* 数码 */
    { id: 'g_digital_case',   name: '耳机收纳盒', emoji: '🎧', fen: 380,   cat: '数码', wish: '耳机别在包里乱缠，装进这个' },
    { id: 'g_digital_strap',  name: '手机腕带',   emoji: '📱', fen: 280,   cat: '数码', wish: '拿着手机不容易滑，手也解放了' },
    { id: 'g_digital_cable',  name: '桌面理线器', emoji: '🔌', fen: 180,   cat: '数码', wish: '桌上线太乱，夹一下就齐了' },
    { id: 'g_digital_adapter', name: '转接头',    emoji: '🔌', fen: 280,   cat: '数码', wish: '出门带着，什么口都能接' },
    { id: 'g_digital_magnetic', name: '磁吸充电线', emoji: '🔋', fen: 680, cat: '数码', wish: '靠近就吸上，不用摸黑找口' },
    { id: 'g_digital_selfie', name: '蓝牙自拍杆', emoji: '🤳', fen: 880,   cat: '数码', wish: '两个人合影，不用麻烦别人' },
    /* 手作 */
    { id: 'g_craft_felt',     name: '羊毛毡',     emoji: '🐑', fen: 680,   cat: '手作', wish: '戳了个小东西，丑是丑，是我戳的' },
    { id: 'g_craft_resin',    name: '滴胶饰品',   emoji: '💎', fen: 880,   cat: '手作', wish: '滴胶里封了朵花，做成小挂件' },
    { id: 'g_craft_bracelet', name: '手编手链',   emoji: '🧶', fen: 380,   cat: '手作', wish: '编了条手链，你手腕细，正好' },
    { id: 'g_craft_pressflower', name: '压花书签', emoji: '🍂', fen: 280, cat: '手作', wish: '夹在书里压干的花，做成书签' },
    { id: 'g_craft_claycup',  name: '陶土杯',     emoji: '🏺', fen: 1280,  cat: '手作', wish: '自己拉的杯，歪是歪了点，能用' },
    { id: 'g_craft_doll',     name: '布艺玩偶',   emoji: '🧸', fen: 980,   cat: '手作', wish: '缝了个小玩偶，放桌上陪你' },
    /* 吃食四类也补 6 件（17 类齐）：仍按原来的次序收在最后，不把吃食挪到生活类前面。 */
    { id: 'g_meal_wonton',    name: '一碗馄饨',   emoji: '🥟', fen: 680,   cat: '吃饭', wish: '馄饨摊还开着，给你带了一碗，趁热吃' },
    { id: 'g_meal_scallion',  name: '葱油拌面',   emoji: '🍜', fen: 580,   cat: '吃饭', wish: '简单一碗拌面，葱油是现熬的' },
    { id: 'g_meal_xiaolong',  name: '小笼包',     emoji: '🥠', fen: 980,   cat: '吃饭', wish: '一屉小笼包，汤汁多，慢点咬' },
    { id: 'g_meal_braised',   name: '卤味拼盘',   emoji: '🍖', fen: 1680,  cat: '吃饭', wish: '切了一盘卤味，你下酒我陪着' },
    { id: 'g_meal_tomatoegg', name: '番茄鸡蛋面', emoji: '🍲', fen: 580,   cat: '吃饭', wish: '你没好好吃饭，煮碗面送过去' },
    { id: 'g_meal_baozi',     name: '烤包子',     emoji: '🥐', fen: 680,   cat: '吃饭', wish: '街口那家烤包子出炉了，排队买的' },
    { id: 'g_drink_oolong',   name: '桂花乌龙',   emoji: '🍵', fen: 980,   cat: '喝的', wish: '桂花开过那季的乌龙，留了一罐给你' },
    { id: 'g_drink_soy',      name: '热豆浆',     emoji: '🥛', fen: 380,   cat: '喝的', wish: '早市刚磨的豆浆，烫，小口喝' },
    { id: 'g_drink_winter',   name: '冬瓜茶',     emoji: '🧊', fen: 480,   cat: '喝的', wish: '天热，冰了一壶冬瓜茶等你' },
    { id: 'g_drink_oat',      name: '燕麦拿铁',   emoji: '☕', fen: 1280,  cat: '喝的', wish: '你爱喝的那款燕麦拿铁，今天我请' },
    { id: 'g_drink_mint',     name: '薄荷冰水',   emoji: '🥤', fen: 280,   cat: '喝的', wish: '杯子里放了薄荷叶，喝着凉快' },
    { id: 'g_drink_lemon',    name: '酸柠檬水',   emoji: '🍋', fen: 380,   cat: '喝的', wish: '你说太甜，这杯我少放了糖' },
    { id: 'g_snack_yolk',     name: '蛋黄酥',     emoji: '🥮', fen: 980,   cat: '茶点', wish: '蛋黄酥买回来了，一人一半' },
    { id: 'g_snack_snow',     name: '雪花酥',     emoji: '🍬', fen: 880,   cat: '茶点', wish: '雪花酥甜而不腻，下午配茶刚好' },
    { id: 'g_snack_mung',     name: '绿豆糕',     emoji: '🍮', fen: 680,   cat: '茶点', wish: '天热吃这个不腻，给你买了盒' },
    { id: 'g_snack_walnut',   name: '桃仁酥',     emoji: '🥧', fen: 980,   cat: '茶点', wish: '桃仁酥脆，掉渣，记得拿纸接着' },
    { id: 'g_snack_rice',     name: '米花糖',     emoji: '🍘', fen: 380,   cat: '茶点', wish: '小时候那种米花糖，买了一包给你尝' },
    { id: 'g_snack_hawthorn', name: '山楂片',     emoji: '🍒', fen: 280,   cat: '茶点', wish: '吃多了消消食，山楂片放桌上了' },
    { id: 'g_fruit_mango',    name: '小台芒',     emoji: '🥭', fen: 1680,  cat: '水果', wish: '小台芒最甜那批，挑了几个给你' },
    { id: 'g_fruit_grape',    name: '青提',       emoji: '🍇', fen: 1980,  cat: '水果', wish: '青提脆，洗干净装盒了' },
    { id: 'g_fruit_jujube',   name: '冬枣',       emoji: '🫒', fen: 1280,  cat: '水果', wish: '冬枣正甜，一把一把吃别停不下' },
    { id: 'g_fruit_pomelo',   name: '蜜柚',       emoji: '🍊', fen: 980,   cat: '水果', wish: '柚子我剥好了，你只管吃' },
    { id: 'g_fruit_loquot',   name: '枇杷',       emoji: '🍑', fen: 1680,  cat: '水果', wish: '枇杷季短，看见了就买了' },
    { id: 'g_fruit_mulberry', name: '桑葚',       emoji: '🫐', fen: 880,   cat: '水果', wish: '桑葚会染手，吃的时候小心衣服' },

    /* --- 2026-11-29 商场续补：17 类各 4 件，566 件；不新增分类，不改旧件顺序与价格。 --- */
    /* 日常 */
    { id: 'g_daily_cart',       name: '折叠购物车', emoji: '🛒', fen: 980,  cat: '日常', wish: '买菜回来不用拎得手疼，这个折起来塞门后就行' },
    { id: 'g_daily_bin',        name: '桌面小垃圾桶', emoji: '🗑️', fen: 1280, cat: '日常', wish: '你桌上纸团没处扔，买了个小的，满了顺手倒掉' },
    { id: 'g_daily_choprest',   name: '陶瓷筷架',   emoji: '🥢', fen: 380,  cat: '日常', wish: '吃饭时筷子不用搁碗沿了，这两个正好摆一副' },
    { id: 'g_daily_underbag',   name: '内衣收纳袋', emoji: '👜', fen: 580,  cat: '日常', wish: '柜子里分了几格，找衣服不用翻得乱七八糟' },
    /* 穿戴 */
    { id: 'g_wear_cap',         name: '棒球帽',     emoji: '🧢', fen: 980,  cat: '穿戴', wish: '出门晒的时候戴这顶，帽檐往下压一点' },
    { id: 'g_wear_belt',        name: '皮革腰带',   emoji: '🪢', fen: 1980, cat: '穿戴', wish: '你那条腰带磨得掉皮了，换了条素一点的' },
    { id: 'g_wear_touchglove',  name: '触屏手套',   emoji: '🧤', fen: 680,  cat: '穿戴', wish: '冬天回消息不用摘手套了，指尖能感应屏幕' },
    { id: 'g_wear_homepants',   name: '棉麻家居裤', emoji: '👖', fen: 1980, cat: '穿戴', wish: '在家穿这条松快，腰头不勒，洗了也不容易皱' },
    /* 香气 */
    { id: 'g_scent_diffuser',   name: '无火香薰瓶', emoji: '🫙', fen: 1680, cat: '香气', wish: '不用点火，插几根藤条就行，味道会慢慢散出来' },
    { id: 'g_scent_card',       name: '香氛挂卡',   emoji: '🏷️', fen: 280,  cat: '香气', wish: '衣柜和包里各挂一张，是淡淡的皂香' },
    { id: 'g_scent_incense2',   name: '桂花线香',   emoji: '🌸', fen: 680,  cat: '香气', wish: '点了支桂花香，不像香水那么冲，留一点就够了' },
    { id: 'g_scent_refill',     name: '香薰补充液', emoji: '🧴', fen: 880,  cat: '香气', wish: '你那个瓶子快空了，按原来的味道补了一瓶' },
    /* 洗护 */
    { id: 'g_wash_hairspray',   name: '护发喷雾',   emoji: '💧', fen: 980,  cat: '洗护', wish: '头发毛躁的时候喷两下，梳开会省点劲' },
    { id: 'g_wash_cottonpad',   name: '卸妆棉',     emoji: '☁️', fen: 280,  cat: '洗护', wish: '买了包软的，卸妆的时候别来回使劲擦' },
    { id: 'g_wash_shave',       name: '剃须泡沫',   emoji: '🫧', fen: 580,  cat: '洗护', wish: '刮胡子前先抹开，刀片走过去会顺很多' },
    { id: 'g_wash_footcream',   name: '足部护理膏', emoji: '🦶', fen: 680,  cat: '洗护', wish: '脚跟干了就涂一点，穿袜子前抹匀，别蹭到床单上' },
    /* 睡眠 */
    { id: 'g_sleep_neckpillow', name: '记忆棉颈枕', emoji: '🛏️', fen: 3800, cat: '睡眠', wish: '午睡靠着这个，脖子不用歪到一边去' },
    { id: 'g_sleep_fitted',     name: '珊瑚绒床笠', emoji: '🧶', fen: 3800, cat: '睡眠', wish: '床单换成珊瑚绒的了，半夜踢被子也不冰' },
    { id: 'g_sleep_bedrest',    name: '床头靠垫',   emoji: '🛋️', fen: 2800, cat: '睡眠', wish: '你睡前总靠着床头刷手机，这个垫着腰会松快点' },
    { id: 'g_sleep_fastener',   name: '床品固定器', emoji: '📌', fen: 380,  cat: '睡眠', wish: '被套老在里面拧成一团，固定住就不跑了' },
    /* 照顾 */
    { id: 'g_care_coldbag',     name: '冷敷袋',     emoji: '🧊', fen: 1280, cat: '照顾', wish: '磕到肿起来先冷敷，别揉，敷一会儿再说' },
    { id: 'g_care_bandage',     name: '弹性绷带',   emoji: '🩹', fen: 480,  cat: '照顾', wish: '绷带给你放抽屉里了，别缠得太紧，手麻就松开' },
    { id: 'g_care_monitor',     name: '电子血压计', emoji: '💓', fen: 9800, cat: '照顾', wish: '买了个在家量的，不舒服的时候别自己瞎猜' },
    { id: 'g_care_tape',        name: '医用胶带',   emoji: '🩹', fen: 380,  cat: '照顾', wish: '固定敷贴用这个，撕下来的时候慢一点，别扯着皮肤' },
    /* 书房 */
    { id: 'g_study_readingstand', name: '阅读架',  emoji: '📖', fen: 1980, cat: '书房', wish: '书给你架起来，不用一直低着头，手也能歇歇' },
    { id: 'g_study_nib',        name: '钢笔尖',     emoji: '🖋️', fen: 480,  cat: '书房', wish: '你那支钢笔的尖磨钝了，换一个写着就又顺了' },
    { id: 'g_study_index',      name: '索引贴',     emoji: '🗂️', fen: 380,  cat: '书房', wish: '常翻的那几页贴上小角标，找起来不用一页页翻' },
    { id: 'g_study_notebox',    name: '便签收纳盒', emoji: '🗃️', fen: 680,  cat: '书房', wish: '桌上零碎便签都收进这个盒子，终于不会一吹就散了' },
    /* 数码 */
    { id: 'g_digi_screenlamp',  name: '屏幕挂灯',   emoji: '💡', fen: 12800, cat: '数码', wish: '灯挂在屏幕上不占桌面，晚上照着键盘不晃眼' },
    { id: 'g_digi_tabletstand', name: '平板支架',   emoji: '📱', fen: 1980,  cat: '数码', wish: '平板架上放，吃饭的时候追剧不用一直手拿着' },
    { id: 'g_digi_keyboardtray', name: '键盘托',    emoji: '⌨️', fen: 2800,  cat: '数码', wish: '键盘搁在这个托上，手腕不用悬着打字了' },
    { id: 'g_digi_lenspen',     name: '镜头清洁笔', emoji: '🖊️', fen: 480,   cat: '数码', wish: '镜头上都是指纹，用这个擦比拿衣服擦强' },
    /* 花草 */
    { id: 'g_plant_selfwater',  name: '自动吸水花盆', emoji: '🪴', fen: 1280, cat: '花草', wish: '底下能存水，你忙起来忘了浇水也不至于干透' },
    { id: 'g_plant_babybreath', name: '满天星干花', emoji: '🌼', fen: 880,  cat: '花草', wish: '这束满天星不用换水，插在空瓶里也好看' },
    { id: 'g_plant_support',    name: '植物支撑杆', emoji: '🎋', fen: 580,  cat: '花草', wish: '那盆长得太高歪了，给它绑根杆慢慢扶正' },
    { id: 'g_plant_leafbrush',  name: '叶片护理刷', emoji: '🍃', fen: 280,  cat: '花草', wish: '大叶子上灰擦不掉，用这个软毛慢慢刷就行' },
    /* 出门 */
    { id: 'g_out_talkshow',     name: '看一场脱口秀', emoji: '🎤', fen: 3800, cat: '出门', wish: '最近那个专场很火，给你留了张票，周末笑一场' },
    { id: 'g_out_botanical',    name: '逛植物园',   emoji: '🌿', fen: 800,  cat: '出门', wish: '植物园新开了一片温室，一起去认认那些花' },
    { id: 'g_out_cycling',      name: '城市骑行',   emoji: '🚲', fen: 0,    cat: '出门', wish: '挑条不挤的路骑一圈，风大就骑慢点' },
    { id: 'g_out_craftmarket',  name: '逛手作市集', emoji: '🧺', fen: 680,  cat: '出门', wish: '周末广场有手作市集，去看看有没有你喜欢的小玩意' },
    /* 运动 */
    { id: 'g_sport_ankle',      name: '运动护踝',   emoji: '🦶', fen: 980,  cat: '运动', wish: '跑步觉得脚踝空就戴上，别等扭了才想起来' },
    { id: 'g_sport_ring',       name: '弹力圈',     emoji: '⭕', fen: 380,  cat: '运动', wish: '看电视的时候套腿上练两下，不用专门换衣服' },
    { id: 'g_sport_timer',      name: '运动计时器', emoji: '⏱️', fen: 680,  cat: '运动', wish: '练间歇不用一直看手机，定好时间练一组' },
    { id: 'g_sport_fasciaball', name: '筋膜球',     emoji: '🔵', fen: 580,  cat: '运动', wish: '走累了踩在脚下滚滚，别太用力，酸就停' },
    /* 手作 */
    { id: 'g_craft_beads',      name: '串珠材料包', emoji: '📿', fen: 880,  cat: '手作', wish: '颜色都配好了，你串你的，我串我的，看谁先做完' },
    { id: 'g_craft_paperlamp',  name: '纸艺灯材料包', emoji: '🏮', fen: 1280, cat: '手作', wish: '折好了装上小灯，晚上亮起来特别柔和' },
    { id: 'g_craft_waxseal',    name: '蜡封套装',   emoji: '✉️', fen: 680,  cat: '手作', wish: '以后写给你的信都盖一个小印，烧蜡的时候慢点' },
    { id: 'g_craft_hangingbag', name: '布艺收纳挂袋', emoji: '🧵', fen: 980, cat: '手作', wish: '零碎布头终于有地方装了，这个挂袋我们一起缝' },
    /* 陪伴 */
    { id: 'g_together_daze',    name: '陪你发呆',   emoji: '☁️', fen: 0,    cat: '陪伴', wish: '今天不想说话也没关系，我陪你坐一会儿' },
    { id: 'g_together_bag',     name: '替你背包',   emoji: '🎒', fen: 0,    cat: '陪伴', wish: '包给我，你空着手走，想买什么再往里头放' },
    { id: 'g_together_warmhand', name: '给你捂手', emoji: '🤲', fen: 0,    cat: '陪伴', wish: '手怎么这么凉，先放我手里暖一会儿' },
    { id: 'g_together_show',    name: '一起看综艺', emoji: '📺', fen: 0,    cat: '陪伴', wish: '零食拿好，新一期开始了，看完再洗碗' },
    /* 吃饭 */
    { id: 'g_meal_hotnoodle',   name: '酸辣粉',     emoji: '🍲', fen: 880,  cat: '吃饭', wish: '下雨天就想吃这口，给你点了一份，辣油少放' },
    { id: 'g_meal_chickenrice', name: '香菇鸡丁饭', emoji: '🍚', fen: 1680, cat: '吃饭', wish: '鸡丁炖得烂，拌饭很香，给你单独装了一份' },
    { id: 'g_meal_drypot',      name: '干锅',       emoji: '🍛', fen: 4800, cat: '吃饭', wish: '那家干锅出新口味了，周末一起去尝尝' },
    { id: 'g_meal_grillednoodle', name: '烤冷面',  emoji: '🍜', fen: 680,  cat: '吃饭', wish: '路边那份烤冷面加蛋加肠，还是你爱吃的口味' },
    /* 喝的 */
    { id: 'g_drink_chenpi',     name: '陈皮普洱',   emoji: '🍵', fen: 1280, cat: '喝的', wish: '饭后泡一壶陈皮普洱，解腻，慢慢喝' },
    { id: 'g_drink_jujubetea',  name: '红枣桂圆茶', emoji: '🍵', fen: 580, cat: '喝的', wish: '红枣桂圆煮好了，趁热喝，甜度刚刚好' },
    { id: 'g_drink_americano',  name: '冰美式',     emoji: '☕', fen: 880,  cat: '喝的', wish: '下午这杯我请，苦的话跟我说，下次给你加奶' },
    { id: 'g_drink_coconutwater', name: '椰子水',  emoji: '🥥', fen: 680,  cat: '喝的', wish: '买了两瓶椰子水，这瓶放你手边，冰过了' },
    /* 茶点 */
    { id: 'g_snack_mochi',      name: '麻薯',       emoji: '🍡', fen: 880,  cat: '茶点', wish: '买了一盒麻薯，软软的，吃的时候慢点别噎着' },
    { id: 'g_snack_peacake',    name: '豌豆黄',     emoji: '🍰', fen: 680,  cat: '茶点', wish: '老店刚出锅的豌豆黄，给你留了一小块' },
    { id: 'g_snack_eggroll',    name: '蛋卷',       emoji: '🥖', fen: 580,  cat: '茶点', wish: '蛋卷罐子给你放桌上了，喝茶的时候开一罐' },
    { id: 'g_snack_coconutcake', name: '椰蓉酥',  emoji: '🥥', fen: 980,  cat: '茶点', wish: '椰蓉酥不腻，配杯热茶正好，给你带了两块' },
    /* 水果 */
    { id: 'g_fruit_waxberry',   name: '杨梅',       emoji: '🫐', fen: 1980, cat: '水果', wish: '杨梅用盐水泡好了，酸酸甜甜的，给你装了一盒' },
    { id: 'g_fruit_apricot',    name: '杏子',       emoji: '🍑', fen: 1280, cat: '水果', wish: '杏子挑了几个软的，酸的话先放两天再吃' },
    { id: 'g_fruit_passion',    name: '百香果',     emoji: '🌺', fen: 880,  cat: '水果', wish: '百香果挖好放杯子里了，喝的时候冲点水' },
    { id: 'g_fruit_rambutan',   name: '红毛丹',     emoji: '🔴', fen: 1680, cat: '水果', wish: '红毛丹到季了，剥好了一碗给你，核别咽了' }
  ];

  /* 商场常用分类（2026-11-22 定，2026-11-24 扩柜台后沿用）：
     面板折叠态只露这几枚，其余 17-N 类收进「更多」。点过哪类就把它提到队首，
     下次打开商场直接落在它上面。全局一本（不按 cid），出厂前九枚。
     ⚠ 2026-11-24 从四枚扩到九枚：新柜台不塞常用位＝加了用户也看不见（横滚要手动找，
       「更多」菜单里没人会翻）。chips 横滚＋「更多」sticky 钉右端，多露几枚不挤掉折叠入口。
       老档「恰好旧出厂四枚」在 XZ.load 一次性升九枚；动过的档不碰。
     ⚠ 读的时候现场洗：脏档、重复项、已下线的类都别让它占着前面的位置；
       只改内存不写盘，等真点了一类再由 giftCatUse 落一次账。
     已经是第一位就不写盘——别让每回打开面板都触发一次全档 stringify。 */
  /* 九枚：原四枚常用 + 五个新柜台（穿戴/香气/洗护/数码/手作）。「更多」sticky 钉右端，
     横滚区多露几枚不影响折叠入口；再多的类点过之后按最近使用顶替末尾。 */
  XZ.GIFT_RECENT_MAX = 9;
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

  /* ---------- 我加的商品（2026-11-24，商场自定义柜台） ----------
     照 mochi 心意集市「上传我的商品」那一课：用户自己往商场里添东西。
     ⚠ 这本来数只装**我加的**，跟 XZ.GIFTS（代码即库的出厂货）硬隔离：
       出厂库不改、不覆盖、不删除；这里删掉一件也不影响礼物卡与历史账
       （卡里存的是当时的名字/emoji/价格快照，不是引用）。
     全局一本，不按联系人——我添的围巾跟这会儿聊的是谁无关（与 giftRecentCats 同口径）。
     形状：{ id:'g_custom_<时间戳>_<随机>', name, emoji, fen(分), cat, wish, imgRef }
     ⚠ 图片字节不进主档：imgRef 是 `idb:shopimg-…` 钥匙，真图在 IndexedDB
       （与 stkFav / 背景照同一条仓规；data:image 会被 idbSet 转 Blob 存）。
     ⚠ 读时现场洗（同 giftRecentCats）：脏档/重复 id/下线类一律丢，只改内存不写盘；
       真添删由 myShopGoodsSave 落一次账。 */
  XZ.SHOP_GOOD_MAX = 200;
  XZ.shopGoodClean = function (g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    var id = String(g.id == null ? '' : g.id);
    if (!/^g_custom_[A-Za-z0-9_]+$/.test(id)) return null;
    var name = String(g.name == null ? '' : g.name).replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!name) return null;
    var fen = Math.round(Number(g.fen));
    if (!isFinite(fen) || fen < 0 || fen > 99999999) return null;
    var cat = XZ.GIFT_CATS.indexOf(g.cat) >= 0 ? g.cat : XZ.GIFT_CATS[0];
    var emoji = String(g.emoji == null ? '' : g.emoji).trim().slice(0, 8) || '🎁';
    var wish = String(g.wish == null ? '' : g.wish).trim().slice(0, 60) || '送给你';
    var imgRef = (typeof g.imgRef === 'string' && g.imgRef.indexOf(XZ.IDB_PREFIX) === 0) ? g.imgRef : '';
    return { id: id, name: name, emoji: emoji, fen: fen, cat: cat, wish: wish, imgRef: imgRef };
  };
  XZ.myShopGoods = function () {
    var d = XZ.data;
    if (!Array.isArray(d.myShopGoods)) d.myShopGoods = [];
    var out = [], seen = {};
    d.myShopGoods.forEach(function (g) {
      var one = XZ.shopGoodClean(g);
      if (!one || seen[one.id]) return;
      seen[one.id] = 1;
      out.push(one);
    });
    return out;
  };
  /* 商场实际在卖的＝出厂货 + 我加的（我加的排前面，方便一打开就看到）。
     ⚠ 所有「挑一件」的路径都走这里，别再直接读 XZ.GIFTS——那样自定义商品
       在格子里看不见，详情与送出也找不到。出厂静态量具仍只查 XZ.GIFTS。 */
  XZ.allGifts = function () {
    return XZ.myShopGoods().concat(XZ.GIFTS);
  };
  /* ---------- 礼物柜（2026-11-29 批量购入） ----------
     `{gid:qty}` 全局一本：买进来还没送的礼物。已送出的历史仍在 data.gifts，
     这里只管库存；送出就扣掉。⚠ 读时现场洗（跟 giftRecentCats/myShopGoods 同课）：
     已经下架的自定义商品、脏数量都别带进界面，只改内存不写盘。 */
  XZ.GIFT_STOCK_MAX = 200;
  XZ.giftStock = function () {
    var d = XZ.data;
    if (!d.giftStock || typeof d.giftStock !== 'object' || Array.isArray(d.giftStock)) d.giftStock = {};
    var live = {}, out = {}, n = 0;
    XZ.allGifts().forEach(function (g) { if (g && g.id) live[g.id] = 1; });
    Object.keys(d.giftStock).forEach(function (id) {
      var q = Math.floor(Number(d.giftStock[id]));
      if (!live[id] || !isFinite(q) || q < 1 || n >= XZ.GIFT_STOCK_MAX) return;
      out[id] = Math.min(99, q);
      n++;
    });
    d.giftStock = out;
    return out;
  };
  XZ.giftStockCount = function () {
    var s = XZ.giftStock(), n = 0;
    Object.keys(s).forEach(function (id) { n += s[id]; });
    return n;
  };
  XZ.giftStockLines = function () {
    var s = XZ.giftStock(), by = {}, out = [];
    XZ.allGifts().forEach(function (g) { by[g.id] = g; });
    Object.keys(s).forEach(function (id) { if (by[id]) out.push({ g: by[id], qty: s[id] }); });
    return out;
  };
  /* 写口一次只 touch 一次：批量买入/送出调用方自己攒好 lines 再进来。 */
  XZ.giftStockAdd = function (lines) {
    var s = XZ.giftStock();
    (lines || []).forEach(function (ln) {
      if (!ln || !ln.g || !ln.g.id) return;
      var id = ln.g.id, q = Math.floor(Number(ln.qty));
      if (!isFinite(q) || q < 1) return;
      if (!s[id] && Object.keys(s).length >= XZ.GIFT_STOCK_MAX) return;
      s[id] = Math.min(99, (s[id] || 0) + q);
    });
    XZ.touch();
  };
  /* 按 lines 扣柜，不够就只扣有的（返回真实拿到的数量，别报假成功）。 */
  XZ.giftStockTake = function (lines) {
    var s = XZ.giftStock(), taken = [];
    (lines || []).forEach(function (ln) {
      if (!ln || !ln.g || !ln.g.id) return;
      var id = ln.g.id, have = s[id] || 0, q = Math.min(have, Math.floor(Number(ln.qty)));
      if (!isFinite(q) || q < 1) return;
      s[id] = have - q;
      if (s[id] < 1) delete s[id];
      taken.push({ g: ln.g, qty: q });
    });
    XZ.touch();
    return taken;
  };
  XZ.giftStockSet = function (gid, qty) {
    var s = XZ.giftStock(), q = Math.floor(Number(qty));
    if (!gid || !isFinite(q) || q < 1) delete s[gid];
    else {
      if (!s[gid] && Object.keys(s).length >= XZ.GIFT_STOCK_MAX) return;
      s[gid] = Math.min(99, q);
    }
    XZ.touch();
  };
  XZ.myShopGoodsSave = function (list) {
    XZ.data.myShopGoods = Array.isArray(list) ? list.slice(0, XZ.SHOP_GOOD_MAX) : [];
    XZ.save();
  };
  XZ.myShopGoodsUpsert = function (raw) {
    var one = XZ.shopGoodClean(raw);
    if (!one) return null;
    var list = XZ.myShopGoods();
    var at = -1;
    list.forEach(function (g, i) { if (g.id === one.id) at = i; });
    if (at >= 0) list[at] = one; else list.unshift(one);
    XZ.myShopGoodsSave(list);
    return one;
  };
  XZ.myShopGoodsRemove = function (id) {
    var list = XZ.myShopGoods();
    var next = list.filter(function (g) { return g.id !== id; });
    if (next.length === list.length) return false;
    var hit = null;
    list.forEach(function (g) { if (g.id === id) hit = g; });
    /* 已经送出去的礼物卡带着 imgRef 快照：商品撤架时不能把历史卡的图也删掉。
       没有聊天引用时才清字节；有引用就留给 idbRefs 管，避免出现「卡还在、图没了」。 */
    var used = false;
    if (hit && hit.imgRef) {
      Object.keys(XZ.data.chats || {}).forEach(function (chatId) {
        var msgs = XZ.data.chats[chatId] && XZ.data.chats[chatId].msgs;
        if (!Array.isArray(msgs)) return;
        msgs.forEach(function (m) {
          if (m && m.gift && m.gift.imgRef === hit.imgRef) used = true;
        });
      });
    }
    if (hit && hit.imgRef && !used) XZ.shopImgDel(hit.imgRef);
    XZ.myShopGoodsSave(next);
    return true;
  };
  XZ.shopImgKey = function (id) { return 'shopimg-' + id; };
  XZ.shopImgPut = function (id, dataUrl) {
    if (!/^data:image\//i.test(String(dataUrl || ''))) return Promise.resolve('');
    return XZ.idbSet(XZ.shopImgKey(id), dataUrl).then(function () {
      return XZ.IDB_PREFIX + XZ.shopImgKey(id);
    }, function () { return ''; });
  };
  XZ.shopImgGet = function (ref) {
    if (!XZ.isIdbKey(ref)) return Promise.resolve('');
    return XZ.idbGet(ref.slice(XZ.IDB_PREFIX.length)).then(function (v) {
      return typeof v === 'string' ? v : '';
    }, function () { return ''; });
  };
  XZ.shopImgDel = function (ref) {
    if (!XZ.isIdbKey(ref)) return;
    try { XZ.idbDel(ref.slice(XZ.IDB_PREFIX.length)); } catch (e) {}
  };

  /* ---------- 外卖（2026-11-22） ----------
     底栏第六枚「外卖」：点一顿饭，自己吃，或者给这一位点。
     跟礼物不是一回事——礼物是「挑一件送出去」，送出的那一刻就成立；
     外卖有**等它到**这一整段：下单 → 接单 → 路上 → 送到，状态按时刻往前走。
     菜单是代码即库（跟 XZ.GIFTS 同一条课），十家店各五样（2026-11-24 二改）：
     都是过日子的店，不出现真实品牌、不写满减券与配送费。
     价格存**分**；钱走 settings.rpWalletByCid 那本「余额」（跟红包/礼物同一本）。
     账在 data.takeout，按人一本；卡片消息里的 m.takeout 是这一单的快照，
     状态由 XZ.takeoutSettle 同时写回订单与消息（msgKey 含 m.takeout，改了就重画）。
     ⚠ 这只桶在 load 白名单里（漏登记＝刷新即丢）。 */
  /* 2026-11-24 二改：六家店扩到十家；2026-11-29 再扩到二十店二百菜，
     分类补面食、夜宵与饮品。⚠ 只加不改：老店 id/菜 id/价格一个没动，
      老档里的订单快照照旧认得出；cat 与 tag 缺了也不影响渲染。 */
  XZ.TAKEOUT_CATS = ['全部', '正餐', '面食', '汤粥', '小吃', '轻食', '甜点', '夜宵', '饮品'];
  /* 店铺品牌色只做内容层的小面积识别：店头、缩略图底盘与小票卡头。
     低饱和、不带荧光，卡片正文仍是白灰；老档没有 tone 也不影响，按店 id 现取。 */
  XZ.TAKEOUT_TONES = {
    wheat:  { ink: '#8a6a35', soft: '#f3ead8', line: '#d8c49e' },
    grain:  { ink: '#8b8172', soft: '#f1ede6', line: '#d8d0c3' },
    tomato: { ink: '#a15f4e', soft: '#f4e2dc', line: '#ddb9ad' },
    roast:  { ink: '#5f6f7a', soft: '#e3e9ec', line: '#bac8cf' },
    matcha: { ink: '#65785a', soft: '#e6ecdf', line: '#c2d0b6' },
    milk:   { ink: '#8a6f5a', soft: '#eee6de', line: '#d5c3b3' },
    berry:  { ink: '#986577', soft: '#f2e3e8', line: '#dbb9c5' },
    ocean:  { ink: '#527788', soft: '#e0ebef', line: '#b7d0da' },
    citrus: { ink: '#9a7a3f', soft: '#f5ecd7', line: '#dfcda2' },
    neutral:{ ink: '#6a6a6a', soft: '#f0f0f0', line: '#d8d8d8' }
  };
  XZ.TAKEOUT_SHOP_TONE = {
    wms_noodle: 'wheat', wms_porridge: 'grain', wms_stirfry: 'tomato', wms_late: 'roast',
    wms_light: 'matcha', wms_sweet: 'milk', wms_steam: 'grain', wms_hot: 'tomato',
    wms_rice: 'ocean', wms_bake: 'berry', wms_lamian: 'wheat', wms_pot: 'tomato',
    wms_sushi: 'ocean', wms_breakfast: 'grain', wms_mushroom: 'matcha', wms_bowl: 'matcha',
    wms_midnight: 'roast', wms_tea: 'matcha', wms_sugar: 'berry', wms_home: 'citrus'
  };
  XZ.takeoutTone = function (shop) {
    var id = typeof shop === 'string' ? shop : (shop && shop.id);
    return XZ.TAKEOUT_TONES[XZ.TAKEOUT_SHOP_TONE[id]] || XZ.TAKEOUT_TONES.neutral;
  };
  /* 店型纹样：横幅右侧的大线稿与卡头暗纹共用一枚，按店 id 现取。
     颜色仍走店铺 tone，这里只给形状，不引入新色相。 */
  XZ.TAKEOUT_MOTIFS = {
    noodle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16c-.5 6-3.5 9-8 9s-7.5-3-8-9Z"/><path d="M7 8c-2-2 2-3 0-5M12 7c-2-2 2-3 0-5M17 8c-2-2 2-3 0-5M8 5l9 9M11 3l9 9"/></svg>',
    congee: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h16c-.5 6-3.5 9-8 9s-7.5-3-8-9Z"/><path d="M8 8c-2-2 2-3 0-5M12 7c-2-2 2-3 0-5M16 8c-2-2 2-3 0-5"/><circle cx="9" cy="12" r=".7" fill="currentColor"/><circle cx="14" cy="13" r=".7" fill="currentColor"/></svg>',
    wok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11h13c0 5-3 8-7 8s-6-3-6-8ZM17 12l4-3M6 7c-1-2 2-2 1-4M11 6c-1-2 2-2 1-4"/><path d="M8 11c1-2 3-2 4 0"/></svg>',
    snack: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="m7 21 9-18M10 22l9-18M5 17l4-2M9 12l4-2M13 7l4-2"/><path d="M5 5c2-2 4-2 6 0M11 3c2-2 4-2 6 0"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 4C9 3 4 8 5 15c6 3 13-1 14-11Z"/><path d="M4 21c2-6 6-10 12-13M9 15l-1-5M13 11l5 1"/></svg>',
    sweet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10h12l-2 10H8Z"/><path d="M5 10h14M9 7c-2-2 2-3 0-5M14 7c-2-2 2-3 0-5"/><circle cx="11" cy="15" r="1" fill="currentColor"/><circle cx="14" cy="17" r="1" fill="currentColor"/></svg>',
    night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15A8 8 0 0 1 9 4a8 8 0 1 0 9 11Z"/><path d="M17 4v4M15 6h4M20 9v2M19 10h2"/></svg>',
    drink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10l-2 14H9Z"/><path d="M6 7h12M14 7l3-5"/><circle cx="11" cy="16" r="1" fill="currentColor"/><circle cx="14" cy="18" r="1" fill="currentColor"/></svg>',
    sushi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 13c3-5 9-7 16-4-2 6-8 9-14 7Z"/><path d="m4 13-2-4M9 16l-1 4M15 15l2 4"/><circle cx="15" cy="11" r=".8" fill="currentColor"/></svg>',
    bakery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 18c-4-5-1-12 5-13 3-1 5 1 7 1s4-2 7-1c-1 3-1 5 0 8-4 7-13 9-19 5Z"/><path d="M9 6c-2 4-1 8 2 11M15 6c-2 4-1 8 2 11"/></svg>',
    hotpot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v5c0 4-16 4-16 0Z"/><path d="M3 10h18M8 7c-2-2 2-3 0-5M13 6c-2-2 2-3 0-5M18 7c-2-2 2-3 0-5"/></svg>',
    breakfast: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="15" rx="9" ry="4"/><path d="M3 15v3c0 2 18 2 18 0v-3M7 12c0-4 10-4 10 0M9 8c-1-2 2-2 1-4M14 8c-1-2 2-2 1-4"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M2 7v10M22 7v10"/></svg>'
  };
  XZ.TAKEOUT_SHOP_MOTIF = {
    wms_noodle: 'noodle', wms_porridge: 'congee', wms_stirfry: 'wok', wms_late: 'night',
    wms_light: 'leaf', wms_sweet: 'sweet', wms_steam: 'breakfast', wms_hot: 'hotpot',
    wms_rice: 'home', wms_bake: 'bakery', wms_lamian: 'noodle', wms_pot: 'hotpot',
    wms_sushi: 'sushi', wms_breakfast: 'breakfast', wms_mushroom: 'leaf', wms_bowl: 'leaf',
    wms_midnight: 'night', wms_tea: 'drink', wms_sugar: 'sweet', wms_home: 'home'
  };
  XZ.takeoutMotif = function (shop) {
    var id = typeof shop === 'string' ? shop : (shop && shop.id);
    return XZ.TAKEOUT_SHOP_MOTIF[id] || 'home';
  };
  XZ.takeoutMotifIcon = function (shop) {
    return XZ.TAKEOUT_MOTIFS[XZ.takeoutMotif(shop)] || XZ.TAKEOUT_MOTIFS.home;
  };
  /* 菜品插画：同一套 64 格、细线、柔和实色，避免每道菜各找一张图。
     只按菜品关键字/emoji 映射，未知菜品回落通用餐盘；颜色属于内容层。 */
  XZ.TAKEOUT_ART = {
    noodle: '<svg viewBox="0 0 64 64" fill="none" stroke="#8a6a45" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="54" rx="23" ry="4" fill="#000" opacity=".08"/><path d="M9 29h46c-2 16-9 24-23 24S11 45 9 29Z" fill="#f7f0e4"/><path d="M14 36c8 5 28 5 36 0" stroke="#fff" opacity=".55"/><ellipse cx="32" cy="29" rx="23" ry="7" fill="#efd08a"/><path d="M17 28c3-6 8-9 15-9s12 3 15 9" stroke="#f7e7b7" stroke-width="3"/><path d="M20 23c5-5 10-7 16-6M26 27c5-3 10-4 15-2" stroke="#d59b3f" stroke-width="2"/><ellipse cx="39" cy="27" rx="8" ry="5.5" fill="#fffdf7" stroke="#d8cdbb"/><circle cx="39" cy="27" r="3.7" fill="#f3c85c" stroke="#d8a93e"/><path d="M19 30c2-5 7-7 11-4-2 4-6 6-11 4Z" fill="#8fae72"/><path d="m42 7 14 17M47 5l10 16" stroke="#8b6a4a" stroke-width="2"/></svg>',
    dumpling: '<svg viewBox="0 0 64 64" fill="none" stroke="#b89f7d" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="49" rx="25" ry="7" fill="#efe7d9"/><ellipse cx="32" cy="47" rx="21" ry="5" fill="#faf5ea"/><path d="M12 35c2-10 8-15 14-15s12 5 14 15c-7 6-21 6-28 0Z" fill="#fffaf0"/><path d="M17 29l5 4 5-4 5 4 5-4M25 21v12M36 21v12" stroke="#d2bf9f"/><path d="M34 42c2-8 7-12 12-12s9 4 10 12c-6 5-16 5-22 0Z" fill="#fffaf0"/><path d="m40 34 4 3 4-3" stroke="#d2bf9f"/><path d="M17 39c4 2 8 2 12 0" stroke="#fff" stroke-width="2" opacity=".8"/></svg>',
    rice: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="52" rx="22" ry="4" fill="#000" opacity=".07"/><path d="M11 31h42c-1 14-8 21-21 21S12 45 11 31Z" fill="#f7f0e4"/><path d="M15 30c1-10 8-16 17-16s16 6 17 16" fill="#fffdf7"/><path d="M21 23h.1M28 19h.1M35 22h.1M42 20h.1M25 28h.1M33 26h.1" stroke="#d8cdbb" stroke-width="2.4"/><ellipse cx="37" cy="29" rx="9" ry="7" fill="#fff" stroke="#d8cdbb"/><circle cx="37" cy="29" r="4" fill="#f3c85c" stroke="#d8a93e"/></svg>',
    salad: '<svg viewBox="0 0 64 64" fill="none" stroke="#5f6f52" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="51" rx="22" ry="4" fill="#000" opacity=".07"/><path d="M10 30h44c-2 15-9 22-22 22S12 45 10 30Z" fill="#f4f6ee"/><path d="M18 28c-4-7 2-13 8-10 2-8 12-8 14-1 7-2 12 5 8 11" fill="#9fbf7a"/><path d="M22 27c0-5 4-8 8-6 3-5 9-3 9 2" fill="#c8dba6"/><circle cx="24" cy="30" r="4" fill="#d9755f" stroke="#a95443"/><circle cx="40" cy="31" r="3.5" fill="#d9755f" stroke="#a95443"/><path d="m31 20 3 4 5-2" stroke="#6f8e55"/></svg>',
    sandwich: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a6148" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m10 44 22-30 22 30Z" fill="#f1d39a"/><path d="M14 39h36M17 33h30M20 27h24" stroke="#fff7e6" stroke-width="3"/><path d="M12 44h40v6H12Z" fill="#e7b86f"/><path d="M17 47h30" stroke="#7fae67" stroke-width="3"/><path d="M18 50h28" stroke="#c96b55" stroke-width="2"/></svg>',
    soup: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="52" rx="22" ry="4" fill="#000" opacity=".07"/><path d="M11 31h42c-1 14-8 21-21 21S12 45 11 31Z" fill="#f7f0e4"/><ellipse cx="32" cy="31" rx="21" ry="5" fill="#d9b878"/><path d="M22 20c-4-5 4-7 0-12M32 19c-4-5 4-7 0-12M42 20c-4-5 4-7 0-12" stroke="#b9b2a8"/><circle cx="25" cy="30" r="2.5" fill="#8fae72"/><circle cx="38" cy="31" r="2.5" fill="#8fae72"/></svg>',
    skewer: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m17 53 25-42M28 55 53 13M10 45 35 3" stroke="#b08a5f" stroke-width="2"/><path d="M13 35c4-3 9-3 13 0s9 3 13 0" stroke="#c46f4e" stroke-width="7"/><path d="M20 25c4-3 9-3 13 0s9 3 13 0" stroke="#8fae72" stroke-width="7"/><path d="M27 15c4-3 9-3 13 0s9 3 13 0" stroke="#d8a85b" stroke-width="7"/></svg>',
    chicken: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a5238" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="49" rx="24" ry="7" fill="#f4efe6"/><path d="M13 37c2-8 8-12 14-9 3-7 12-7 15 0 7-2 12 4 10 11-5 7-31 8-39-2Z" fill="#d99a4e"/><path d="M20 31c3-3 7-3 10 0M34 28c3-3 7-3 10 0" stroke="#f3c77f" stroke-width="3"/><circle cx="24" cy="40" r="1.5" fill="#7a5238"/><circle cx="39" cy="39" r="1.5" fill="#7a5238"/></svg>',
    tea: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a6148" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="55" rx="19" ry="3.5" fill="#000" opacity=".07"/><path d="M17 19h30l-4 33H21Z" fill="#e7cfaa"/><path d="M20 25h24l-2 24H22Z" fill="#c99b68"/><path d="M16 19h32v6H16Z" fill="#fff7e9"/><path d="m38 19 7-14" stroke="#8b6a4a" stroke-width="3"/><circle cx="27" cy="44" r="3.2" fill="#4f3b2e"/><circle cx="36" cy="47" r="3.2" fill="#4f3b2e"/><circle cx="28" cy="49" r="2.7" fill="#4f3b2e"/><path d="M22 28h16" stroke="#fff" stroke-width="2" opacity=".35"/><path d="M21 34c8 3 16 3 24 0" stroke="#fff" opacity=".18"/></svg>',
    dessert: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a6148" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="51" rx="23" ry="5" fill="#f4efe6"/><path d="M17 28h30l-5 20H22Z" fill="#f3d58f"/><path d="M17 28c0-5 7-8 15-8s15 3 15 8" fill="#fff7e6"/><path d="M24 23c3-3 6-4 9-3" stroke="#d6a748" stroke-width="2"/><circle cx="32" cy="17" r="4" fill="#c96b55"/></svg>',
    sushi: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="49" rx="24" ry="6" fill="#f4efe6"/><path d="M12 37c0-5 9-8 20-8s20 3 20 8-9 8-20 8-20-3-20-8Z" fill="#fffdf7"/><path d="M14 32c4-6 12-8 22-6 7 1 11 5 10 9-5 5-24 4-32-3Z" fill="#e8896f"/><path d="m22 27 5 6M31 25l5 7M40 25l4 6" stroke="#f6c1a8"/><path d="M19 45c0-4 6-6 13-6s13 2 13 6-6 6-13 6-13-2-13-6Z" fill="#fffdf7"/><path d="M20 42c4-4 10-5 18-3" stroke="#8fae72" stroke-width="3"/></svg>',
    bakery: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a6148" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 43c-6-8-2-20 7-24 4-2 7 0 11 0s7-2 11 0c9 4 13 16 7 24-5 6-13 3-18 3s-13 3-18-3Z" fill="#e7b86f"/><path d="M21 22c-3 7-2 15 3 21M32 19c-3 8-2 17 3 24M43 22c-3 7-2 15 3 21" stroke="#b97f3e"/><path d="M18 38c4 3 9 2 13 0M36 38c4 2 8 2 12-1" stroke="#f7d79d" stroke-width="3"/></svg>',
    pot: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="51" rx="23" ry="4" fill="#000" opacity=".07"/><path d="M11 29h42v14c0 8-42 8-42 0Z" fill="#e6e1d8"/><ellipse cx="32" cy="29" rx="21" ry="6" fill="#c96b55"/><path d="M19 22c-3-4 3-6 0-10M32 20c-3-4 3-6 0-10M45 22c-3-4 3-6 0-10" stroke="#b9b2a8"/><circle cx="24" cy="29" r="3" fill="#8fae72"/><circle cx="39" cy="30" r="3" fill="#f0d18a"/><path d="M14 35h36" stroke="#9b948a"/></svg>',
    fish: '<svg viewBox="0 0 64 64" fill="none" stroke="#5f6f72" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="49" rx="24" ry="6" fill="#f4efe6"/><path d="M14 34c8-13 26-15 38-4-8 13-27 15-38 4Z" fill="#f2d7a2"/><path d="m20 29 5 7 6-8 6 8 6-7" stroke="#d19b52"/><circle cx="45" cy="31" r="1.8" fill="#5f6f72"/><path d="m17 39 7 3 7-3" stroke="#8fae72" stroke-width="3"/></svg>',
    shrimp: '<svg viewBox="0 0 64 64" fill="none" stroke="#a95f49" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M43 17c-12-8-27 1-26 14 1 10 12 16 22 11-5-4-7-9-5-14 2-4 6-6 11-5" fill="#ed9a78"/><path d="m39 16 6-6 3 9M22 43l-6 6-2-8" fill="#ed9a78"/><path d="M24 23c5-4 12-4 17 0M20 30c5-4 12-4 17 0M20 37c5-4 12-4 17 0" stroke="#f6c2a8"/><circle cx="45" cy="18" r="1.6" fill="#5b4638"/></svg>',
    beef: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a4f43" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="49" rx="24" ry="6" fill="#f4efe6"/><path d="M13 33c8-10 18-13 29-8 5 2 8 6 8 11-9 8-26 8-37-3Z" fill="#b96b5b"/><path d="M19 30c6-5 14-6 22-2M18 36c7-4 15-4 23-1" stroke="#e7a18c"/><path d="m28 24 4 5 5-5" stroke="#8fae72" stroke-width="3"/></svg>',
    drink: '<svg viewBox="0 0 64 64" fill="none" stroke="#5f6f72" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M19 18h26l-4 34H23Z" fill="#e7f0f2"/><path d="M18 18h28v6H18Z" fill="#fff"/><path d="m37 18 6-13" stroke="#8b6a4a" stroke-width="3"/><path d="M24 31h16v13H24Z" fill="#f3d18a" opacity=".8"/><circle cx="29" cy="45" r="2" fill="#c96b55"/></svg>',
    coffee: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M16 25h29v18c0 7-29 7-29 0Z" fill="#f4efe6"/><path d="M45 28h4c6 0 6 10 0 10h-4" stroke="#6b5848"/><path d="M23 18c-4-4 4-6 0-10M32 18c-4-4 4-6 0-10M41 18c-4-4 4-6 0-10" stroke="#b9b2a8"/><ellipse cx="30" cy="25" rx="14" ry="4" fill="#8b6a4a"/></svg>',
    bun: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a6148" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="47" rx="25" ry="8" fill="#e7d3ac"/><ellipse cx="32" cy="43" rx="25" ry="8" fill="#f5e8c9"/><path d="M15 37c1-9 8-14 17-14s16 5 17 14c-8 6-26 6-34 0Z" fill="#fffaf0"/><path d="m23 27 4 4 4-4 4 4 4-4" stroke="#c9b89e"/><path d="M34 41c1-7 6-10 11-10s9 3 10 10c-6 4-15 4-21 0Z" fill="#fffaf0"/><path d="m40 35 3 3 3-3" stroke="#c9b89e"/></svg>',
    wrap: '<svg viewBox="0 0 64 64" fill="none" stroke="#7a6148" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14h24c4 0 7 3 7 7v27c0 5-4 8-8 8H21c-5 0-8-3-8-8V21c0-4 3-7 7-7Z" fill="#f1d39a"/><path d="M20 14c4 5 20 5 24 0M18 47h28" stroke="#fff7e6" stroke-width="3"/><path d="M22 35h20M22 40h20" stroke="#8fae72" stroke-width="3"/><path d="M25 26c3-4 6-4 9 0" stroke="#c96b55" stroke-width="3"/></svg>',
    food: '<svg viewBox="0 0 64 64" fill="none" stroke="#6b5848" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="32" cy="34" rx="23" ry="15" fill="#f7f0e4"/><ellipse cx="32" cy="32" rx="17" ry="10" fill="#fffdf7"/><path d="M23 30c3-4 7-5 11-2M31 35c3-3 7-3 10-1" stroke="#c9b89e"/><circle cx="25" cy="35" r="3" fill="#9fbf7a"/><circle cx="39" cy="30" r="3" fill="#d9755f"/></svg>'
  };
  XZ.takeoutArt = function (item) {
    var it = item || {}, name = String(it.name || ''), note = String(it.note || ''), emoji = String(it.emoji || '');
    var key = it.art || '';
    if (!key) {
      if (/饭|粽/.test(name)) key = 'rice';
      else if (/面|粉/.test(name)) key = 'noodle';
      else if (/粥|汤|锅|火锅|煲/.test(name)) key = /火锅|锅/.test(name) ? 'pot' : 'soup';
      else if (/饺|包|馄饨|烧卖|糯米鸡/.test(name)) key = 'dumpling';
      else if (/沙拉|蔬菜|时蔬|木耳/.test(name)) key = 'salad';
      else if (/三明治|吐司|卷|饭团/.test(name)) key = 'sandwich';
      else if (/串|关东煮|签/.test(name)) key = 'skewer';
      else if (/鸡|炸鸡|鸡腿/.test(name)) key = 'chicken';
      else if (/奶茶|茶|拿铁|咖啡|饮|汽水|果汁|乌龙|奶绿|柠檬茶/.test(name)) key = /咖啡|拿铁/.test(name) ? 'coffee' : (/奶茶|茶|饮|汽水|果汁|乌龙|奶绿|柠檬茶/.test(name) ? 'tea' : 'drink');
      else if (/布丁|蛋糕|曲奇|蛋挞|可颂|烘焙|吐司|甜|糖水|西米|芒果|红豆|酒酿|姜撞奶|巴斯克/.test(name)) key = 'dessert';
      else if (/寿司|鱼排|鱼/.test(name)) key = 'sushi';
      else if (/虾|虾滑/.test(name)) key = 'shrimp';
      else if (/牛|肉|肥牛|羊肉|猪/.test(name)) key = 'beef';
      else if (/蛋/.test(name)) key = 'food';
    }
    if (!key) {
      if (/🍜|🍚|🥣/.test(emoji)) key = 'noodle';
      else if (/🥟|🥟/.test(emoji)) key = 'dumpling';
      else if (/🥗|🥬/.test(emoji)) key = 'salad';
      else if (/🥪|🥙|🍞/.test(emoji)) key = 'sandwich';
      else if (/🍢|🍥/.test(emoji)) key = 'skewer';
      else if (/🍗|🍖/.test(emoji)) key = 'chicken';
      else if (/🧋|🥤|🧃|☕/.test(emoji)) key = 'tea';
      else if (/🍮|🍰|🍧|🍪|🥐/.test(emoji)) key = 'dessert';
      else if (/🍣|🐟/.test(emoji)) key = 'sushi';
      else if (/🍤/.test(emoji)) key = 'shrimp';
      else if (/🥩/.test(emoji)) key = 'beef';
      else if (/🍲|🥘/.test(emoji)) key = 'pot';
    }
    return XZ.TAKEOUT_ART[key] || XZ.TAKEOUT_ART.food;
  };
  XZ.TAKEOUT_SHOPS = [
    {
      id: 'wms_noodle', name: '巷口面馆', icon: '🍜', cat: '面食',
      note: '汤是清早熬的，面现拉。',
      items: [
        { id: 'wmi_n1', name: '牛肉面',   emoji: '🍜', fen: 2800, note: '牛腱切得厚，汤偏清', tag: '招牌' },
        { id: 'wmi_n2', name: '阳春面',   emoji: '🍜', fen: 1800, note: '就一碗清汤面，撒葱花' },
        { id: 'wmi_n3', name: '鲜肉馄饨', emoji: '🥟', fen: 2200, note: '皮薄，一碗十二只' },
        { id: 'wmi_n4', name: '卤蛋',     emoji: '🥚', fen: 300,  note: '卤了一夜，切两半' },
        { id: 'wmi_n5', name: '凉拌小菜', emoji: '🥬', fen: 600,  note: '拍黄瓜，蒜放得足' },
        { id: 'wmi_n6', name: '红烧牛肉拌面', emoji: '🍜', fen: 3200, note: '牛肉给得实在，拌匀再吃' },
        { id: 'wmi_n7', name: '雪菜肉丝面', emoji: '🍜', fen: 2400, note: '雪菜咸香，汤头清爽' },
        { id: 'wmi_n8', name: '番茄鸡蛋面', emoji: '🍅', fen: 2000, note: '番茄熬出汁，酸甜开胃' },
        { id: 'wmi_n9', name: '酸辣粉', emoji: '🍜', fen: 1800, note: '粉滑汤酸，辣度刚好' },
        { id: 'wmi_n10', name: '卤香干', emoji: '🫘', fen: 500, note: '浸透了卤汁，越嚼越香' }
      ]
    },
    {
      id: 'wms_porridge', name: '阿婆粥铺', icon: '🥣', cat: '汤粥',
      note: '粥熬到米开花，配两样小点。',
      items: [
        { id: 'wmi_p1', name: '皮蛋瘦肉粥', emoji: '🥣', fen: 1800, note: '熬得稠，姜丝切得细', tag: '招牌' },
        { id: 'wmi_p2', name: '小米粥',     emoji: '🥣', fen: 800,  note: '只放了一点糖' },
        { id: 'wmi_p3', name: '现炸油条',   emoji: '🥖', fen: 500,  note: '刚出锅，脆的' },
        { id: 'wmi_p4', name: '小笼包',     emoji: '🥟', fen: 1600, note: '一笼六只，汤汁别烫着' },
        { id: 'wmi_p5', name: '咸鸭蛋',     emoji: '🥚', fen: 400,  note: '流油的，配粥正好' },
        { id: 'wmi_p6', name: '香菇鸡丝粥', emoji: '🥣', fen: 2200, note: '香菇香，鸡丝撕得细' },
        { id: 'wmi_p7', name: '南瓜小米粥', emoji: '🥣', fen: 1200, note: '南瓜煮化，粥自然发甜' },
        { id: 'wmi_p8', name: '红豆薏米粥', emoji: '🥣', fen: 1600, note: '豆子煮得软，颗粒分明' },
        { id: 'wmi_p9', name: '虾仁蒸饺', emoji: '🥟', fen: 2000, note: '一笼八只，馅里能吃到虾仁' },
        { id: 'wmi_p10', name: '桂花糖糕', emoji: '🍰', fen: 900, note: '软糯不黏牙，桂花香很轻' }
      ]
    },
    {
      id: 'wms_stirfry', name: '老周小炒', icon: '🍳', cat: '正餐',
      note: '灶火大，菜上得快。',
      items: [
        { id: 'wmi_s1', name: '番茄炒蛋', emoji: '🍅', fen: 2600, note: '番茄熬出沙，汁多' },
        { id: 'wmi_s2', name: '青椒肉丝', emoji: '🫑', fen: 3200, note: '肉丝上过浆，嫩' },
        { id: 'wmi_s3', name: '红烧肉',   emoji: '🍖', fen: 4800, note: '小火收的汁，肥而不腻', tag: '招牌' },
        { id: 'wmi_s4', name: '米饭',     emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_s5', name: '紫菜蛋汤', emoji: '🥣', fen: 800,  note: '清口，喝完舒服' },
        { id: 'wmi_s6', name: '地三鲜',   emoji: '🍆', fen: 2400, note: '茄子软，土豆吸足汤汁' },
        { id: 'wmi_s7', name: '宫保鸡丁', emoji: '🍗', fen: 3200, note: '荔枝口，花生最后才撒' },
        { id: 'wmi_s8', name: '鱼香肉丝', emoji: '🥩', fen: 3000, note: '酸甜微辣，鱼香味足' },
        { id: 'wmi_s9', name: '蒜蓉西兰花', emoji: '🥦', fen: 1800, note: '焯得脆，蒜香不冲' },
        { id: 'wmi_s10', name: '米饭', emoji: '🍚', fen: 200, note: '一碗，现焖的' }
      ]
    },
    {
      id: 'wms_late', name: '夜班小馆', icon: '🍢', cat: '夜宵',
      note: '开到后半夜，给晚归的人。',
      items: [
        { id: 'wmi_l1', name: '烤串拼盘', emoji: '🍢', fen: 3800, note: '十串，辣度可调', tag: '招牌' },
        { id: 'wmi_l2', name: '炒面',     emoji: '🍜', fen: 2200, note: '锅气足，配一碟醋' },
        { id: 'wmi_l3', name: '关东煮',   emoji: '🍥', fen: 1200, note: '萝卜和海带结多给' },
        { id: 'wmi_l4', name: '炸鸡',     emoji: '🍗', fen: 3200, note: '刚复炸过，皮是脆的' },
        { id: 'wmi_l5', name: '冰镇汽水', emoji: '🥤', fen: 500,  note: '冰的，开盖先喝一口' },
        { id: 'wmi_l6', name: '宵夜炒饭', emoji: '🍚', fen: 2000, note: '锅气足，配一根烤肠' },
        { id: 'wmi_l7', name: '烤茄子', emoji: '🍆', fen: 1200, note: '蒜蓉给得多，趁热吃' },
        { id: 'wmi_l8', name: '香辣鸭脖', emoji: '🍖', fen: 1600, note: '卤透再辣炒，越啃越香' },
        { id: 'wmi_l9', name: '芝士薯条', emoji: '🍟', fen: 1500, note: '外脆内软，芝士另放' },
        { id: 'wmi_l10', name: '冰豆浆', emoji: '🥛', fen: 500, note: '微甜，冰得正好' }
      ]
    },
    {
      id: 'wms_light', name: '青禾轻食', icon: '🥗', cat: '轻食',
      note: '菜是当天洗的，酱另装。',
      items: [
        { id: 'wmi_g1', name: '鸡胸沙拉',     emoji: '🥗', fen: 3200, note: '煎过再切，不柴', tag: '招牌' },
        { id: 'wmi_g2', name: '牛油果三明治', emoji: '🥪', fen: 2600, note: '压过一下，边是脆的' },
        { id: 'wmi_g3', name: '南瓜浓汤',     emoji: '🥣', fen: 1400, note: '没放奶油，清甜' },
        { id: 'wmi_g4', name: '无糖酸奶',     emoji: '🥛', fen: 1200, note: '配一小包燕麦' },
        { id: 'wmi_g5', name: '鲜榨橙汁',     emoji: '🧃', fen: 1500, note: '现榨，没加水' },
        { id: 'wmi_g6', name: '藜麦鸡肉碗',   emoji: '🥗', fen: 3600, note: '藜麦、鸡胸和烤蔬菜铺满一碗' },
        { id: 'wmi_g7', name: '照烧豆腐饭', emoji: '🍱', fen: 2800, note: '豆腐煎香，配两种蔬菜' },
        { id: 'wmi_g8', name: '金枪鱼玉米沙拉', emoji: '🥗', fen: 3000, note: '玉米清甜，酱汁另装' },
        { id: 'wmi_g9', name: '全麦鸡肉卷', emoji: '🌯', fen: 2400, note: '饼皮柔韧，鸡肉烤过' },
        { id: 'wmi_g10', name: '热柠檬茶', emoji: '🍋', fen: 1200, note: '不另外加糖，柠檬味清爽' }
      ]
    },
    {
      id: 'wms_sweet', name: '甜水铺', icon: '🧋', cat: '甜点',
      note: '糖水现煮，冰热都有。',
      items: [
        { id: 'wmi_t1', name: '珍珠奶茶', emoji: '🧋', fen: 1600, note: '三分糖，去冰', tag: '招牌' },
        { id: 'wmi_t2', name: '芋圆糖水', emoji: '🍧', fen: 1800, note: '芋圆是手搓的' },
        { id: 'wmi_t3', name: '双皮奶',   emoji: '🍮', fen: 1400, note: '奶皮厚，勺子能立住' },
        { id: 'wmi_t4', name: '红豆沙',   emoji: '🥣', fen: 1200, note: '煮到起沙，不太甜' },
        { id: 'wmi_t5', name: '烤布丁',   emoji: '🍮', fen: 1000, note: '面上那层焦糖是脆的' },
        { id: 'wmi_t6', name: '桂花酒酿', emoji: '🥣', fen: 1600, note: '桂花香，酒味很轻' },
        { id: 'wmi_t7', name: '芒果班戟', emoji: '🥭', fen: 1800, note: '奶皮薄，芒果给得足' },
        { id: 'wmi_t8', name: '黑糖冰粉', emoji: '🍧', fen: 1300, note: '黑糖微苦，正好解腻' },
        { id: 'wmi_t9', name: '酒酿小圆子', emoji: '🥣', fen: 1600, note: '小圆子软糯，热着更好吃' },
        { id: 'wmi_t10', name: '椰汁西米露', emoji: '🥥', fen: 1700, note: '椰香清，西米煮得透亮' }
      ]
    },
    {
      id: 'wms_steam', name: '巷尾蒸笼', icon: '🥟', cat: '小吃',
      note: '一屉一屉地蒸，趁热吃。',
      items: [
        { id: 'wmi_st1', name: '小笼包', emoji: '🥟', fen: 1600, note: '一笼六只，汤汁小心', tag: '招牌' },
        { id: 'wmi_st2', name: '叉烧包', emoji: '🥟', fen: 1400, note: '甜口，面皮松' },
        { id: 'wmi_st3', name: '鲜肉蒸饺', emoji: '🥟', fen: 1500, note: '皮薄，馅带点汁' },
        { id: 'wmi_st4', name: '糯米烧卖', emoji: '🥟', fen: 1300, note: '糯米撑得圆' },
        { id: 'wmi_st5', name: '现磨豆浆', emoji: '🥛', fen: 400,  note: '无糖，配点心正好' },
        { id: 'wmi_st6', name: '糯米鸡',   emoji: '🍗', fen: 1800, note: '荷叶香，糯米里藏着鸡腿肉' },
        { id: 'wmi_st7', name: '香菇菜包', emoji: '🥟', fen: 1000, note: '一笼四只，菜馅清甜' },
        { id: 'wmi_st8', name: '玉米猪肉饺', emoji: '🥟', fen: 1700, note: '玉米脆甜，肉馅鲜' },
        { id: 'wmi_st9', name: '红糖发糕', emoji: '🍞', fen: 800, note: '松软有气孔，红糖香' },
        { id: 'wmi_st10', name: '红豆豆浆', emoji: '🥛', fen: 600, note: '豆香里带一点红豆甜' }
      ]
    },
    {
      id: 'wms_hot', name: '老陈麻辣烫', icon: '🍲', cat: '小吃',
      note: '自己挑菜，辣度你说了算。',
      items: [
        { id: 'wmi_h1', name: '麻辣烫',   emoji: '🍲', fen: 3200, note: '微辣打底，多加青菜', tag: '招牌' },
        { id: 'wmi_h2', name: '清汤冒菜', emoji: '🍲', fen: 3000, note: '不辣，汤能喝' },
        { id: 'wmi_h3', name: '宽粉',     emoji: '🍜', fen: 800,  note: '滑，吸味' },
        { id: 'wmi_h4', name: '豆皮',     emoji: '🫘', fen: 600,  note: '吸满汤最好吃' },
        { id: 'wmi_h5', name: '冰粉',     emoji: '🍧', fen: 900,  note: '压一压辣' },
        { id: 'wmi_h6', name: '红薯粉',   emoji: '🍜', fen: 900,  note: '软糯弹牙，吸饱汤汁' },
        { id: 'wmi_h7', name: '酸辣粉', emoji: '🍜', fen: 1600, note: '酸醋香，辣油单独装' },
        { id: 'wmi_h8', name: '土豆片', emoji: '🥔', fen: 600, note: '切得薄，煮到刚软' },
        { id: 'wmi_h9', name: '娃娃菜', emoji: '🥬', fen: 600, note: '清甜，煮久一点也好吃' },
        { id: 'wmi_h10', name: '红糖糍粑', emoji: '🍡', fen: 1200, note: '外壳酥，里面软糯' }
      ]
    },
    {
      id: 'wms_rice', name: '海边饭堂', icon: '🍚', cat: '正餐',
      note: '家常口味，米饭管够。',
      items: [
        { id: 'wmi_r1', name: '海鲜炒饭', emoji: '🍚', fen: 3400, note: '虾仁给得大方', tag: '招牌' },
        { id: 'wmi_r2', name: '番茄牛腩', emoji: '🍖', fen: 4200, note: '炖到软，汤汁拌饭' },
        { id: 'wmi_r3', name: '蒜蓉青菜', emoji: '🥬', fen: 1600, note: '清爽，解腻' },
        { id: 'wmi_r4', name: '紫菜蛋花汤', emoji: '🥣', fen: 700, note: '一碗，热的' },
        { id: 'wmi_r5', name: '米饭',     emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_r6', name: '香煎鱼排', emoji: '🐟', fen: 5800, note: '鱼皮煎得脆，配一小碟柠檬' },
        { id: 'wmi_r7', name: '虾仁滑蛋', emoji: '🍤', fen: 3800, note: '蛋嫩，虾仁弹牙' },
        { id: 'wmi_r8', name: '冬瓜排骨汤', emoji: '🥣', fen: 3200, note: '冬瓜炖透，汤清不油' },
        { id: 'wmi_r9', name: '清蒸鲈鱼', emoji: '🐟', fen: 6800, note: '现蒸，葱丝用热油激香' },
        { id: 'wmi_r10', name: '蒜香面包', emoji: '🍞', fen: 800, note: '烤得脆，蒜香刚好' }
      ]
    },
    {
      id: 'wms_bake', name: '午后烘焙', icon: '🥐', cat: '甜点',
      note: '烤箱下午三点开。',
      items: [
        { id: 'wmi_b1', name: '黄油可颂', emoji: '🥐', fen: 1200, note: '层层起酥', tag: '招牌' },
        { id: 'wmi_b2', name: '全麦吐司', emoji: '🍞', fen: 1000, note: '烤过再抹酱' },
        { id: 'wmi_b3', name: '现烤蛋挞', emoji: '🍮', fen: 900,  note: '蛋香，皮是脆的' },
        { id: 'wmi_b4', name: '美式咖啡', emoji: '☕', fen: 1200, note: '冰热都行' },
        { id: 'wmi_b5', name: '柠檬曲奇', emoji: '🍪', fen: 800,  note: '酸甜，配咖啡' },
        { id: 'wmi_b6', name: '巴斯克蛋糕', emoji: '🍰', fen: 2200, note: '外层微焦，里面还是软的' },
        { id: 'wmi_b7', name: '肉桂卷', emoji: '🥐', fen: 1400, note: '肉桂香暖，卷得松软' },
        { id: 'wmi_b8', name: '海盐芝士贝果', emoji: '🥯', fen: 1600, note: '贝果有嚼劲，芝士微咸' },
        { id: 'wmi_b9', name: '燕麦拿铁', emoji: '☕', fen: 1800, note: '燕麦奶香，咖啡不苦' },
        { id: 'wmi_b10', name: '蔓越莓司康', emoji: '🍪', fen: 1000, note: '外酥内软，果干酸甜' }
      ]
    },
    {
      id: 'wms_lamian', name: '老街拉面', icon: '🍜', cat: '面食',
      note: '面现拉，汤清亮，撒一把香菜。',
      items: [
        { id: 'wmi_lm1', name: '牛肉拉面',   emoji: '🍜', fen: 2800, note: '牛肉薄切，汤鲜不腻', tag: '招牌' },
        { id: 'wmi_lm2', name: '鸡肉拌面',   emoji: '🍜', fen: 2400, note: '鸡丝麻香，拌开更好吃' },
        { id: 'wmi_lm3', name: '番茄鸡蛋面', emoji: '🍅', fen: 1800, note: '番茄熬成沙，酸甜开胃' },
        { id: 'wmi_lm4', name: '凉拌牛肉',   emoji: '🥩', fen: 2200, note: '牛肉卤过再拌，香菜给得足' },
        { id: 'wmi_lm5', name: '茶叶蛋',     emoji: '🥚', fen: 300,  note: '茶香慢慢渗进蛋黄' },
        { id: 'wmi_lm6', name: '酸梅汤',     emoji: '🥤', fen: 600,  note: '冰的，解腻正好' },
        { id: 'wmi_lm7', name: '红烧牛杂面', emoji: '🍜', fen: 3400, note: '牛杂炖得软，汤头浓郁' },
        { id: 'wmi_lm8', name: '担担面', emoji: '🍜', fen: 2200, note: '芝麻酱香，微辣开胃' },
        { id: 'wmi_lm9', name: '凉拌黄瓜', emoji: '🥒', fen: 800, note: '拍过再拌，脆爽解腻' },
        { id: 'wmi_lm10', name: '卤豆干', emoji: '🫘', fen: 500, note: '薄切，卤汁浸得透' }
      ]
    },
    {
      id: 'wms_pot', name: '咕嘟小火锅', icon: '🍲', cat: '正餐',
      note: '一人一锅，热气腾腾地吃。',
      items: [
        { id: 'wmi_po1', name: '番茄火锅',   emoji: '🍲', fen: 5800, note: '番茄汤底，先喝一碗汤', tag: '招牌' },
        { id: 'wmi_po2', name: '菌菇火锅',   emoji: '🍄', fen: 5200, note: '好几种菌菇，鲜得很' },
        { id: 'wmi_po3', name: '肥牛套餐',   emoji: '🥩', fen: 5500, note: '肥牛、蔬菜和一份主食' },
        { id: 'wmi_po4', name: '手打虾滑',   emoji: '🍤', fen: 1800, note: '能吃到整颗虾肉' },
        { id: 'wmi_po5', name: '蔬菜拼盘',   emoji: '🥬', fen: 1600, note: '洗得干净，种类也多' },
        { id: 'wmi_po6', name: '手擀面',     emoji: '🍜', fen: 600,  note: '最后下锅，吸满汤底' },
        { id: 'wmi_po7', name: '麻辣锅底', emoji: '🌶️', fen: 4800, note: '牛油香，麻味慢慢上来' },
        { id: 'wmi_po8', name: '羊肉卷', emoji: '🥩', fen: 3200, note: '切得薄，涮几秒就熟' },
        { id: 'wmi_po9', name: '鲜豆腐', emoji: '🧊', fen: 800, note: '嫩豆腐，煮久了也不散' },
        { id: 'wmi_po10', name: '酸梅汤', emoji: '🥤', fen: 600, note: '冰的，火锅搭子' }
      ]
    },
    {
      id: 'wms_sushi', name: '海风寿司', icon: '🍣', cat: '正餐',
      note: '现捏寿司，配一小碟酱油。',
      items: [
        { id: 'wmi_su1', name: '综合寿司拼盘', emoji: '🍣', fen: 4600, note: '八贯，鱼生给得新鲜', tag: '招牌' },
        { id: 'wmi_su2', name: '三文鱼寿司',   emoji: '🍣', fen: 3600, note: '六贯，油脂刚刚好' },
        { id: 'wmi_su3', name: '鳗鱼饭',       emoji: '🍚', fen: 5200, note: '鳗鱼刷酱现烤，米饭温热' },
        { id: 'wmi_su4', name: '天妇罗拼盘',   emoji: '🍤', fen: 2800, note: '外皮轻脆，不油口' },
        { id: 'wmi_su5', name: '海藻沙拉',     emoji: '🥗', fen: 1200, note: '清爽解腻，芝麻香' },
        { id: 'wmi_su6', name: '味噌汤',       emoji: '🥣', fen: 800,  note: '一碗热的，收尾刚好' },
        { id: 'wmi_su7', name: '炙烤三文鱼寿司', emoji: '🍣', fen: 4200, note: '表面微焦，油脂香' },
        { id: 'wmi_su8', name: '加州卷', emoji: '🍣', fen: 2800, note: '六枚，蟹肉和黄瓜' },
        { id: 'wmi_su9', name: '日式炸猪排', emoji: '🍖', fen: 4800, note: '外皮酥脆，配卷心菜' },
        { id: 'wmi_su10', name: '大麦茶', emoji: '🍵', fen: 500, note: '热饮，焙火香' }
      ]
    },
    {
      id: 'wms_breakfast', name: '早安包子铺', icon: '🥟', cat: '面食',
      note: '一笼热气，配一碗稀的。',
      items: [
        { id: 'wmi_bf1', name: '鲜肉包子',   emoji: '🥟', fen: 1200, note: '一笼四只，肉馅带汁', tag: '招牌' },
        { id: 'wmi_bf2', name: '香菇菜包',   emoji: '🥟', fen: 1000, note: '香菇香，青菜脆' },
        { id: 'wmi_bf3', name: '红糖馒头',   emoji: '🍞', fen: 600,  note: '松软，红糖流心' },
        { id: 'wmi_bf4', name: '茶叶蛋',     emoji: '🥚', fen: 300,  note: '卤得入味' },
        { id: 'wmi_bf5', name: '现磨豆浆',   emoji: '🥛', fen: 400,  note: '无糖，豆香浓' },
        { id: 'wmi_bf6', name: '小米粥',     emoji: '🥣', fen: 600,  note: '熬得绵，暖胃' },
        { id: 'wmi_bf7', name: '玉米猪肉包', emoji: '🥟', fen: 1300, note: '一笼四只，馅料清甜' },
        { id: 'wmi_bf8', name: '酱香饼', emoji: '🫓', fen: 800, note: '刷酱烤过，切好一小盒' },
        { id: 'wmi_bf9', name: '水煮蛋', emoji: '🥚', fen: 300, note: '两颗，蛋黄刚凝固' },
        { id: 'wmi_bf10', name: '黑米粥', emoji: '🥣', fen: 800, note: '米香浓，煮得软糯' }
      ]
    },
    {
      id: 'wms_mushroom', name: '菌菇汤馆', icon: '🍄', cat: '汤粥',
      note: '汤小火慢炖，鲜味都留在碗里。',
      items: [
        { id: 'wmi_mu1', name: '菌菇鸡汤',   emoji: '🍲', fen: 3800, note: '汤清味鲜，鸡肉炖得软', tag: '招牌' },
        { id: 'wmi_mu2', name: '玉米排骨汤', emoji: '🌽', fen: 4200, note: '玉米甜，排骨香' },
        { id: 'wmi_mu3', name: '冬瓜丸子汤', emoji: '🥣', fen: 2800, note: '清淡，丸子给得实在' },
        { id: 'wmi_mu4', name: '菌菇豆腐煲', emoji: '🍲', fen: 2600, note: '豆腐嫩，菌菇鲜' },
        { id: 'wmi_mu5', name: '米饭',       emoji: '🍚', fen: 200,  note: '一碗，配汤正好' },
        { id: 'wmi_mu6', name: '凉拌木耳',   emoji: '🥬', fen: 1200, note: '脆爽，酸香开胃' },
        { id: 'wmi_mu7', name: '莲藕排骨汤', emoji: '🥣', fen: 3600, note: '莲藕粉糯，汤头清甜' },
        { id: 'wmi_mu8', name: '菌菇鸡肉煲', emoji: '🍲', fen: 4200, note: '砂锅焖的，端回还热着' },
        { id: 'wmi_mu9', name: '丝瓜蛋汤', emoji: '🥣', fen: 1800, note: '丝瓜清甜，蛋花嫩' },
        { id: 'wmi_mu10', name: '蒜蓉油麦菜', emoji: '🥬', fen: 1800, note: '菜梗脆，蒜蓉香' }
      ]
    },
    {
      id: 'wms_bowl', name: '轻沙拉研究所', icon: '🥗', cat: '轻食',
      note: '蔬菜、蛋白质和主食一碗装好。',
      items: [
        { id: 'wmi_bo1', name: '牛油果鸡胸沙拉', emoji: '🥗', fen: 3600, note: '鸡胸不柴，牛油果绵密', tag: '招牌' },
        { id: 'wmi_bo2', name: '三文鱼藜麦碗',   emoji: '🍣', fen: 4200, note: '三文鱼、藜麦和时蔬' },
        { id: 'wmi_bo3', name: '鹰嘴豆蔬菜碗',   emoji: '🥙', fen: 2800, note: '植物蛋白，饱腹感足' },
        { id: 'wmi_bo4', name: '全麦三明治',     emoji: '🥪', fen: 2200, note: '全麦面包，夹着鸡胸和生菜' },
        { id: 'wmi_bo5', name: '南瓜浓汤',       emoji: '🥣', fen: 1400, note: '不奶油，南瓜本身很甜' },
        { id: 'wmi_bo6', name: '冷萃咖啡',       emoji: '☕', fen: 1800, note: '冰的，酸味柔和' },
        { id: 'wmi_bo7', name: '烤鸡腿糙米饭', emoji: '🍱', fen: 3400, note: '鸡腿去皮烤，糙米有嚼劲' },
        { id: 'wmi_bo8', name: '田园蔬菜沙拉', emoji: '🥗', fen: 2400, note: '六七种蔬菜，酱另装' },
        { id: 'wmi_bo9', name: '鸡蛋牛油果吐司', emoji: '🥪', fen: 2600, note: '吐司烤脆，牛油果绵密' },
        { id: 'wmi_bo10', name: '玉米浓汤', emoji: '🌽', fen: 1400, note: '玉米味浓，不腻口' }
      ]
    },
    {
      id: 'wms_midnight', name: '深夜食堂', icon: '🍢', cat: '夜宵',
      note: '夜里也亮着灯，给饿的人留一口热的。',
      items: [
        { id: 'wmi_mi1', name: '照烧鸡腿饭', emoji: '🍱', fen: 2600, note: '鸡腿现煎，酱汁拌饭很香', tag: '招牌' },
        { id: 'wmi_mi2', name: '日式炒面',   emoji: '🍜', fen: 2200, note: '卷心菜脆，面条有锅气' },
        { id: 'wmi_mi3', name: '炸鸡块',     emoji: '🍗', fen: 1800, note: '外皮酥，里面还多汁' },
        { id: 'wmi_mi4', name: '关东煮',     emoji: '🍢', fen: 1600, note: '萝卜、海带和鱼丸都有' },
        { id: 'wmi_mi5', name: '溏心蛋',     emoji: '🥚', fen: 400,  note: '切开刚好流心' },
        { id: 'wmi_mi6', name: '冰乌龙',     emoji: '🧋', fen: 800,  note: '无糖，茶香清' },
        { id: 'wmi_mi7', name: '烤饭团', emoji: '🍙', fen: 900, note: '表面刷酱，烤得微焦' },
        { id: 'wmi_mi8', name: '盐酥鸡', emoji: '🍗', fen: 1800, note: '九层塔香，现炸' },
        { id: 'wmi_mi9', name: '辣味毛豆', emoji: '🫛', fen: 1000, note: '微辣，边聊边吃' },
        { id: 'wmi_mi10', name: '热牛奶', emoji: '🥛', fen: 700, note: '温的，不烫口' }
      ]
    },
    {
      id: 'wms_tea', name: '茶里茶气', icon: '🧋', cat: '饮品',
      note: '茶底现萃，甜度可以备注。',
      items: [
        { id: 'wmi_te1', name: '茉莉奶绿',       emoji: '🧋', fen: 1600, note: '茉莉香，奶味柔', tag: '招牌' },
        { id: 'wmi_te2', name: '鸭屎香柠檬茶',   emoji: '🍋', fen: 1800, note: '茶香高，柠檬清爽' },
        { id: 'wmi_te3', name: '桂花乌龙',       emoji: '🌸', fen: 1500, note: '桂花甜香，乌龙回甘' },
        { id: 'wmi_te4', name: '生椰拿铁',       emoji: '☕', fen: 2000, note: '椰香浓，咖啡不苦' },
        { id: 'wmi_te5', name: '手作芋泥',       emoji: '🍠', fen: 2200, note: '芋泥绵密，不另加糖' },
        { id: 'wmi_te6', name: '燕麦曲奇',       emoji: '🍪', fen: 1200, note: '配茶刚好，酥而不油' },
        { id: 'wmi_te7', name: '白桃乌龙', emoji: '🍑', fen: 1900, note: '桃香清，茶味不苦' },
        { id: 'wmi_te8', name: '柠檬红茶', emoji: '🍋', fen: 1500, note: '柠檬现切，酸甜刚好' },
        { id: 'wmi_te9', name: '红豆奶茶', emoji: '🧋', fen: 1800, note: '红豆绵密，奶茶顺滑' },
        { id: 'wmi_te10', name: '冷萃美式', emoji: '☕', fen: 1400, note: '冰的，回甘不酸' }
      ]
    },
    {
      id: 'wms_sugar', name: '糖水日记', icon: '🍮', cat: '甜点',
      note: '一碗甜的，给今天收个尾。',
      items: [
        { id: 'wmi_sg1', name: '杨枝甘露',   emoji: '🥭', fen: 2200, note: '芒果、西柚和西米露', tag: '招牌' },
        { id: 'wmi_sg2', name: '姜撞奶',     emoji: '🍮', fen: 1800, note: '姜香暖，奶皮嫩' },
        { id: 'wmi_sg3', name: '红豆薏米汤', emoji: '🫘', fen: 1600, note: '煮到起沙，清甜' },
        { id: 'wmi_sg4', name: '芒果西米露', emoji: '🥭', fen: 2000, note: '芒果给得大方' },
        { id: 'wmi_sg5', name: '陈皮红豆沙', emoji: '🥣', fen: 1700, note: '陈皮香，红豆绵' },
        { id: 'wmi_sg6', name: '白桃乌龙',   emoji: '🍑', fen: 1900, note: '冰的，桃香清' },
        { id: 'wmi_sg7', name: '银耳莲子汤', emoji: '🥣', fen: 1600, note: '银耳炖出胶，莲子软' },
        { id: 'wmi_sg8', name: '椰汁芒果西米露', emoji: '🥭', fen: 2300, note: '椰香浓，芒果清甜' },
        { id: 'wmi_sg9', name: '抹茶红豆千层', emoji: '🍰', fen: 2400, note: '抹茶微苦，奶油轻盈' },
        { id: 'wmi_sg10', name: '陈皮绿豆沙', emoji: '🫘', fen: 1500, note: '绿豆起沙，陈皮香' }
      ]
    },
    {
      id: 'wms_home', name: '家常小馆', icon: '🍚', cat: '正餐',
      note: '都是下饭菜，米饭可以多添一口。',
      items: [
        { id: 'wmi_ho1', name: '宫保鸡丁',   emoji: '🍗', fen: 3200, note: '鸡丁嫩，花生脆', tag: '招牌' },
        { id: 'wmi_ho2', name: '鱼香肉丝',   emoji: '🥩', fen: 3000, note: '酸甜微辣，特别下饭' },
        { id: 'wmi_ho3', name: '麻婆豆腐',   emoji: '🍲', fen: 2200, note: '麻辣鲜香，豆腐嫩' },
        { id: 'wmi_ho4', name: '清炒时蔬',   emoji: '🥬', fen: 1800, note: '当天的新鲜蔬菜' },
        { id: 'wmi_ho5', name: '番茄蛋花汤', emoji: '🥣', fen: 1200, note: '清淡，番茄味浓' },
        { id: 'wmi_ho6', name: '米饭',       emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_ho7', name: '糖醋里脊', emoji: '🍖', fen: 3800, note: '外酥里嫩，糖醋汁挂得匀' },
        { id: 'wmi_ho8', name: '干锅花菜', emoji: '🥦', fen: 2400, note: '花菜脆，腊肉香' },
        { id: 'wmi_ho9', name: '蒜蓉粉丝虾', emoji: '🍤', fen: 5800, note: '粉丝吸足汁，虾肉弹' },
        { id: 'wmi_ho10', name: '凉拌海带丝', emoji: '🥬', fen: 1000, note: '酸香爽脆，微辣' }
      ]
    }
  ];
  /* 我的外卖：自添菜品合成一张虚拟店，沿用同一套购物车、搜索、订单与复购。
     菜品 id 由商品 id 派生，老店与老订单的 id 一字不动。 */
  XZ.TAKEOUT_CUSTOM_SHOP = 'wms_custom';
  XZ.TAKEOUT_GOOD_MAX = 200;
  XZ.takeoutGoodClean = function (g) {
    if (!g || typeof g !== 'object' || Array.isArray(g)) return null;
    var id = String(g.id == null ? '' : g.id);
    if (!/^wm_custom_[A-Za-z0-9_]+$/.test(id)) return null;
    var name = String(g.name == null ? '' : g.name).replace(/\s+/g, ' ').trim().slice(0, 30);
    if (!name) return null;
    var fen = Math.round(Number(g.fen));
    if (!isFinite(fen) || fen < 0 || fen > 99999999) return null;
    var cat = XZ.TAKEOUT_CATS.indexOf(g.cat) > 0 ? g.cat : '正餐';
    return {
      id: id, name: name, fen: fen, cat: cat,
      emoji: String(g.emoji == null ? '' : g.emoji).trim().slice(0, 8) || '🍽️',
      note: String(g.note == null ? '' : g.note).trim().slice(0, 60),
      imgRef: typeof g.imgRef === 'string' && g.imgRef.indexOf(XZ.IDB_PREFIX) === 0 ? g.imgRef : ''
    };
  };
  XZ.myTakeoutGoods = function () {
    if (!XZ.data) return [];
    if (!Array.isArray(XZ.data.myTakeoutGoods)) XZ.data.myTakeoutGoods = [];
    var out = [], seen = {};
    XZ.data.myTakeoutGoods.forEach(function (g) {
      var one = XZ.takeoutGoodClean(g);
      if (!one || seen[one.id]) return;
      seen[one.id] = 1;
      out.push(one);
    });
    return out;
  };
  XZ.myTakeoutGoodsSave = function (list) {
    XZ.data.myTakeoutGoods = Array.isArray(list) ? list.slice(0, XZ.TAKEOUT_GOOD_MAX) : [];
    XZ.save();
  };
  XZ.myTakeoutGoodsUpsert = function (raw) {
    var one = XZ.takeoutGoodClean(raw);
    if (!one) return null;
    var list = XZ.myTakeoutGoods(), at = -1;
    list.forEach(function (g, i) { if (g.id === one.id) at = i; });
    if (at >= 0) list[at] = one; else list.unshift(one);
    XZ.myTakeoutGoodsSave(list);
    return one;
  };
  XZ.myTakeoutGoodsDropImage = function (ref) {
    if (!ref || !XZ.isIdbKey(ref)) return;
    var used = false;
    Object.keys(XZ.data.takeout || {}).forEach(function (cid) {
      (XZ.data.takeout[cid] || []).forEach(function (o) {
        (o.items || []).forEach(function (it) { if (it.imgRef === ref) used = true; });
      });
    });
    Object.keys(XZ.data.chats || {}).forEach(function (cid) {
      ((XZ.data.chats[cid] || {}).msgs || []).forEach(function (m) {
        ((m.takeout || {}).items || []).forEach(function (it) { if (it.imgRef === ref) used = true; });
      });
    });
    if (!used) XZ.shopImgDel(ref);
  };
  XZ.myTakeoutGoodsRemove = function (id) {
    var list = XZ.myTakeoutGoods(), hit = null;
    var next = list.filter(function (g) { if (g.id === id) hit = g; return g.id !== id; });
    if (next.length === list.length) return false;
    if (hit && hit.imgRef) XZ.myTakeoutGoodsDropImage(hit.imgRef);
    XZ.myTakeoutGoodsSave(next);
    return true;
  };
  XZ.takeoutShops = function () {
    var mine = XZ.myTakeoutGoods();
    if (!mine.length) return XZ.TAKEOUT_SHOPS.slice();
    return XZ.TAKEOUT_SHOPS.concat([{
      id: XZ.TAKEOUT_CUSTOM_SHOP, name: '我的外卖', icon: '🍱', cat: '全部', custom: true,
      note: '自己上传的菜，图片和口味都听你的。',
      items: mine.map(function (g) {
        return { id: 'wmi_' + g.id, name: g.name, emoji: g.emoji, fen: g.fen, cat: g.cat, note: g.note, imgRef: g.imgRef, goodId: g.id };
      })
    }]);
  };
  XZ.takeoutShop = function (id) {
    var hit = null, shops = XZ.takeoutShops();
    shops.forEach(function (s) { if (s.id === id) hit = s; });
    return hit;
  };
  XZ.takeoutItem = function (shopId, itemId) {
    var shop = XZ.takeoutShop(shopId), hit = null;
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
    /* 2026-12-01 用户口径：账本要留全部历史，不再 200 条封顶删旧单。 */
    XZ.touch();
    return o;
  };
  /* 常点店：按这一位的历史单数排，同数按最近一单排在前面；只收还在菜单里的店。
     面板用它摆「常点」那一排（拿 data.takeout 现算，不另开存档桶）。 */
  XZ.takeoutFav = function (cid, n) {
    var arr = XZ.takeoutOf(cid), tally = {};
    arr.forEach(function (o) {
      if (!o || !o.shopId || !XZ.takeoutShop(o.shopId)) return;
      if (!tally[o.shopId]) tally[o.shopId] = { shopId: o.shopId, count: 0, last: 0 };
      tally[o.shopId].count++;
      if ((o.placedAt || 0) > tally[o.shopId].last) tally[o.shopId].last = o.placedAt || 0;
    });
    return Object.keys(tally).map(function (k) { return tally[k]; })
      .sort(function (a, b) { return (b.count - a.count) || (b.last - a.last); })
      .slice(0, n || 3);
  };

  /* 状态只看时刻：placed → accepted → onway → arrived。
     老档/坏档缺 stepAt 时按 placedAt 加固定中值兜底（接单 7s／路上 21s／送到 36s），
     别每次随机——takeoutPlan 是下单时掷一次的，钟到哪就是哪。
     不兜底的话这些单永远停在 placed，takeoutAutoTick 的「路上单互斥」会把这一位挡死。 */
  XZ.takeoutStatusAt = function (o, now) {
    var s = (o && o.stepAt) || [];
    now = now || Date.now();
    if (s[2] && now >= s[2]) return 'arrived';
    if (s[1] && now >= s[1]) return 'onway';
    if (s[0] && now >= s[0]) return 'accepted';
    if (!s.length && o && o.placedAt) {
      if (now >= o.placedAt + 36000) return 'arrived';
      if (now >= o.placedAt + 21000) return 'onway';
      if (now >= o.placedAt + 7000) return 'accepted';
    }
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
      '我拍了张照，卖相不错。',
      '袋子放前台了，我一会儿去取。',
      '嗯，闻着就饿了。',
      '你记得我口味，谢啦。'
    ],
    me: [
      '你的外卖到了，趁热。',
      '门口那份，别忘了拿。',
      '又点这家呀，好吃吗？',
      '晚上别光吃这个，喝点热的。',
      '闻着挺香，你吃你的。',
      '我听见门铃了，是你的吧。',
      '这份看着不少，慢慢吃。',
      '到了，别放凉了。'
    ],
    /* TA 主动请客那一单的送达回执：他既然开口说了要请，到了就必说一句，
       不再掷那一半的概率（我只给自己点那一档才掷）。 */
    pro: [
      '给你点的那份到了，趁热。',
      '你那份送到了，别放凉了。',
      '我顺手点的，到了记得拿。',
      '看看合不合口，吃完说一声。',
      '门口那份是你的，热着呢。',
      '你那顿我包了，慢慢吃。',
      '刚那家送到了，你尝尝。',
      '那份给你，别省着。'
    ]
  };
  /* 连着几单别说同一句：跟 XZ.pick 同一套 recent 不连重口径，只是池子换成事件回执。
     存的是句子本身（三池不交叉），8 句留最近 6 句；全撞过就整池重来。 */
  var takeoutSayRecent = [];
  function takeoutSay(pool) {
    if (!pool || !pool.length) return '';
    var cand = pool.filter(function (s) { return takeoutSayRecent.indexOf(s) < 0; });
    if (!cand.length) cand = pool;
    var s = cand[Math.floor(Math.random() * cand.length)];
    takeoutSayRecent.push(s);
    var keep = Math.max(3, Math.min(20, pool.length - 2));
    while (takeoutSayRecent.length > keep) takeoutSayRecent.shift();
    return s;
  }

  /* 按时刻把这一位的订单推到该到的状态：订单与消息快照一起改，变了才 touch。
     TA 的回执只来一次（replied 标记）；卡被删了就不回话——
     对着一条不存在的单说「到了」很怪。
     送达另走 notifyFor 推一条：XZ.push 本身不发通知（通知都是调用点自己发的），
     外卖原先只落小票卡，挂后台或停在别的会话就完全没动静。 */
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
        var pro = o.by === 'ta';
        /* 缺 stepAt 的老单是靠 placedAt 兜底推到「送到」的：别隔了几个月补一句
           「到了」，也别为它弹一条通知。 */
        var legacy = !o.stepAt;
        var said = false;
        if (!legacy && m && (pro || o.to === 'ta' || Math.random() < 0.5)) {
          var pool = pro ? XZ.TAKEOUT_SAY.pro : XZ.TAKEOUT_SAY[o.to === 'ta' ? 'ta' : 'me'];
          /* takeoutSay 这枚记号只做一件事：告诉 TA 的自动撤回「这是到点回执，别撤它」
             （view-chuanxun 的 taMaybeRecall 见到它就停手）。回执不是「说不出口的话」，
             撤了聊天里只剩一行「TA 撤回了一条消息」，而通知已经发出去了
             ——2026-11-28 用户报「有通知、聊天里没有相关消息」的一路。 */
          XZ.push('ta', takeoutSay(pool), { takeoutSay: o.id }, c);
          said = true;
        }
        if (!legacy) {
          var names = (o.items || []).map(function (it) { return it && it.name; }).filter(Boolean).join('、');
          var arriveTxt = (pro ? 'TA 请你吃的外卖到了：' : '外卖到了：') +
            (o.shop || '外卖') + (names ? ' · ' + names : '');
          /* 通知必发，聊天里就必须有一句能对上的：TA 没抽到那句话（自己吃那一档只掷
             一半）、或小票卡已被删（「卡删了不回话」那条口径不动），就落一行系统小字。
             正文与通知同一句，点开通知进来看得见——别让通知成孤儿。 */
          if (!said) XZ.push('system', arriveTxt, { takeoutArrived: o.id }, c);
          if (XZ.notifyFor) {
            XZ.notifyFor('chuanxun', {
              cid: c, src: 'chat',
              title: XZ.contactName(c),
              body: arriveTxt,
              action: function () { XZ.notify.openChat(c); }
            });
          }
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

  /* ---------- TA 请你吃外卖（2026-11-24） ----------
     上面那一路是「我点」；这一路是联系人自己按钟按概率点一顿送到我这边。
     骨架照 asTick（按人各一条排期、首拍只排期、过点只重排不补发、夜里让位），
     另加两条外卖自己的规矩：一天封顶（参数 daily，0＝不限）、
     这一位还有单在路上时不叠第二顿。
     钱从 TA 的余额扣（跟 rpAuto 同一条「不够也照花」口径），
     消息从 TA 那边落一张小票卡（from='ta' / by='ta' / to='me'），
     状态仍走上面 XZ.takeoutSettle 那一套，送达时 TA 再说一句。 */
  XZ.takeoutAutoCfg = function (cid) {
    var c = XZ.settingsOf(cid).takeoutAutoCfg;
    c = (c && typeof c === 'object') ? c : {};
    var out = {
      pct: mailNum(c.pct, 0, 100, 35),
      minMin: mailNum(c.minMin, 1, 1440, 120),
      maxMin: Math.max(mailNum(c.minMin, 1, 1440, 120), mailNum(c.maxMin, 1, 1440, 360)),
      daily: mailNum(c.daily, 0, 99, 1)
    };
    XZ.settingPatch(cid, 'takeoutAutoCfg', out);
    return XZ.settingsOf(cid).takeoutAutoCfg;
  };
  XZ.takeoutAutoRoot = function () {
    var r = XZ.data.takeoutAuto;
    if (!r || typeof r !== 'object' || Array.isArray(r)) {
      r = { at: {}, day: {} };
      XZ.data.takeoutAuto = r;
    }
    if (!r.at || typeof r.at !== 'object' || Array.isArray(r.at)) r.at = {};
    if (!r.day || typeof r.day !== 'object' || Array.isArray(r.day)) r.day = {};
    return r;
  };
  function takeoutAutoDayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  /* 这一位今天的额度（拿的是原对象，落一顿就 n++）。跨天翻篇，本地日期键。 */
  XZ.takeoutAutoDay = function (cid) {
    var r = XZ.takeoutAutoRoot(), k = takeoutAutoDayKey(), e = r.day[cid];
    if (!e || e.d !== k || typeof e.n !== 'number' || !isFinite(e.n) || e.n < 0) {
      e = { d: k, n: 0 };
      r.day[cid] = e;
    }
    return e;
  };
  function takeoutAutoGap(c) {
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 这一拍做了什么：{ ordered:cid|'', reason:'scheduled'|'night'|'off'|'daily'|'busy'|'miss'|'empty'|'stale'|'' }
     app.js 的 boot 与 30 秒一拍都叫它（含隐藏那一拍，跟 takeoutSettleAll 同族——
     送饭是到点兑现的事，不等人盯不盯着屏幕）。 */
  XZ.takeoutAutoTick = function () {
    if (!XZ.data || !XZ.data.settings) return { ordered: '', reason: '' };
    var root = XZ.takeoutAutoRoot(), now = Date.now();
    var res = { ordered: '', reason: '' }, dirty = false;
    var list = XZ.contacts() || [];
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不是能收外卖的人（与面板「群聊只点自己的那份」同一条）。 */
      if (list[i].kind === 'group') continue;
      var c = XZ.takeoutAutoCfg(who);
      var at = root.at[who];
      if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'scheduled';
        continue;
      }
      if (now < at) continue;
      if (now - at > MAIL_GRACE) {
        /* 关了一整天回来不补一串：只重排下一次。 */
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'stale';
        continue;
      }
      /* 夜里不送饭：这一轮让过去，钟往后排，不攒账。 */
      if (XZ.nightOn && XZ.nightOn()) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'night';
        continue;
      }
      if (!XZ.permOn('takeoutAuto', who)) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'off';
        continue;
      }
      var day = XZ.takeoutAutoDay(who);
      if (c.daily > 0 && day.n >= c.daily) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'daily';
        continue;
      }
      /* 上一顿还在路上／刚送到不到一小时：不叠第二单。 */
      var arr = XZ.takeoutOf(who), busy = false;
      for (var j = 0; j < arr.length; j++) {
        var o = arr[j];
        if (!o || !o.id || !o.status || o.status === 'arrived') continue;
        if (now - (o.placedAt || 0) > 3600000) continue;
        busy = true;
        break;
      }
      if (busy) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'busy';
        continue;
      }
      if (Math.random() * 100 >= c.pct) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'miss';
        continue;
      }
      var made = XZ.takeoutAutoOrder(who);
      /* 只有真下了单才算这一天的额度。takeoutAutoOrder 在没店可挑／没菜可点时
         返回 null（下面 reason='empty'），旧写法白扣一次，今天就不请客了。 */
      if (made) day.n++;
      root.at[who] = now + takeoutAutoGap(c);
      dirty = true;
      if (made) { res.ordered = who; res.reason = ''; }
      else { res.reason = res.reason || 'empty'; }
    }
    if (dirty) XZ.save();
    return res;
  };
  /* TA 留在这张小票上的话（点单时写进 note，送达时另有一句回执）。
     不写「他」，taPaint 会按称呼渲染。 */
  XZ.TAKEOUT_AUTO_NOTE = [
    '别太辣，趁热吃。',
    '看见这家还开着，就给你点了。',
    '今天别凑合，吃口热的。',
    '点了一份你上次说想吃的那家。'
  ];
  /* 落单口：opts 可钉 shopId / itemIds（量具用），正常掷签时五成从常点店里挑，
     招牌菜先入篮，再随机添一两样。钱、账、消息都走既有那几个口子，不另起一套。 */
  XZ.takeoutAutoOrder = function (cid, opts) {
    cid = cid || XZ.contactId();
    opts = opts || {};
    var shop = opts.shopId ? XZ.takeoutShop(opts.shopId) : null;
    if (!shop) {
      var pool = XZ.takeoutShops();
      var fav = XZ.takeoutFav(cid, 2);
      if (fav.length && Math.random() < 0.5) {
        var near = fav.map(function (f) { return XZ.takeoutShop(f.shopId); }).filter(Boolean);
        if (near.length) pool = near;
      }
      shop = pool[Math.floor(Math.random() * pool.length)] || XZ.TAKEOUT_SHOPS[0];
    }
    if (!shop) return null;
    var picked = {}, items = [];
    function add(it) {
      if (!it || picked[it.id]) return;
      picked[it.id] = 1;
      items.push({ id: it.id, name: it.name, emoji: it.emoji, fen: it.fen, qty: 1, art: it.art || '', imgRef: it.imgRef || '' });
    }
    if (opts.itemIds && opts.itemIds.length) {
      opts.itemIds.forEach(function (id) { add(XZ.takeoutItem(shop.id, id)); });
    } else {
      var lead = shop.items.filter(function (it) { return it.tag === '招牌'; });
      add(lead.length ? lead[Math.floor(Math.random() * lead.length)] : shop.items[0]);
      var rest = shop.items.filter(function (it) { return !picked[it.id]; });
      for (var k = rest.length - 1; k > 0; k--) {
        var q = Math.floor(Math.random() * (k + 1)), tmp = rest[k];
        rest[k] = rest[q]; rest[q] = tmp;
      }
      var more = 1 + Math.floor(Math.random() * 2);
      for (var n = 0; n < more && n < rest.length; n++) add(rest[n]);
    }
    if (!items.length) return null;
    var fen = 0;
    items.forEach(function (it) { fen += it.fen * it.qty; });
    var note = opts.note || XZ.TAKEOUT_AUTO_NOTE[Math.floor(Math.random() * XZ.TAKEOUT_AUTO_NOTE.length)];
    var stepAt = XZ.takeoutPlan();
    var o = XZ.takeoutAdd(cid, {
      id: XZ.uid('wm'), shopId: shop.id, shop: shop.name,
      items: items, fen: fen, note: note, to: 'me', by: 'ta',
      placedAt: Date.now(), stepAt: stepAt, status: 'placed', replied: false
    });
    /* TA 自己付账，不够也照点（rpAuto 同口径）。我的余额一分不动。 */
    XZ.rpWalletAdd('ta', -fen, cid);
    var txt = shop.name + ' · ' + items.map(function (x) { return x.name; }).join('、');
    XZ.push('ta', txt, {
      kind: 'takeout',
      takeout: {
        id: o.id, shopId: shop.id, shop: shop.name, items: items, fen: fen,
        note: note, to: 'me', by: 'ta', stepAt: stepAt, status: 'placed',
        placedAt: o.placedAt, arrivedAt: 0
      }
    }, cid);
    /* takeoutAdd 的 touch 发生在 push 之前——卡片进 DOM 得靠这一下，别省。 */
    XZ.touch();
    return o;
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
  /* 第三参 member 只给群通话用（2026-11-26）：cid 仍是群 id（账按群归拢），
     member 记下这一通是跟群里哪一位说的。单聊不传，记录形状一字不变。 */
  XZ.callOpen = function (cid, mode, member) {
    var rec = {
      id: XZ.uid('call'), cid: cid || XZ.contactId(),
      mode: mode === 'video' ? 'video' : 'voice',
      outcome: '', startAt: Date.now(), connAt: 0, endAt: 0, durationMs: 0, lines: []
    };
    if (typeof member === 'string' && member.trim()) rec.member = member.trim();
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
    /* 通话里的动静（2026-11-28 用户口径「通话时应该会增加联系人主动发消息的频率」）：
       boost＝增频（出厂）：通话里 TA 隔 boostMin~boostMax 秒掷 boostProb 说一句
       （字幕＋聊天页＋rec.lines 留底＋自动念，共用 taSayLine 一条链，view-chuanxun boostTick）；
       通话期间平时那路「TA 主动开口」（asTick）先让过去（reason:'call'）——劲头灌进这通电话。
       decor＝装饰：通话只是挂着当装饰，TA 不在通话里加话，平时主动开口照旧。
       增频全画面都跑（全屏/舞台/小卡）；群通话与夜里（nightOn）不参与。
       频率档（2026-11-30 用户口径「多种频率，联系人自行选择」）：
       boostStyle: auto＝各联系人用自己挑的那档（默认，签在 data.callBoostBy）；
       chatty 话痨 / steady 不紧不慢 / quiet 安静＝钉某一档；custom＝用下面三个数值（＝2026-11-28 旧行为）。 */
    chatMode: 'boost', boostMin: 20, boostMax: 60, boostProb: 70,
    boostStyle: 'auto',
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
      else if (k === 'chatMode') out[k] = c[k] === 'decor' ? 'decor' : 'boost';
      else if (k === 'boostStyle') out[k] = ['auto', 'chatty', 'steady', 'quiet', 'custom'].indexOf(c[k]) >= 0 ? c[k] : 'auto';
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
    out.boostMax = Math.max(out.boostMin, out.boostMax);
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

  /* ---------- 通话里的动静·频率档（2026-11-30 用户口径「多种频率，联系人自行选择」）----------
     三档频率＋自定义：
       chatty 话痨       隔 8~25 秒掷 85%
       steady 不紧不慢   隔 20~60 秒掷 70%（＝2026-11-28 的出厂数值）
       quiet  安静       隔 90~240 秒掷 35%
     boostStyle='auto'（出厂）＝每位联系人用自己挑的那档：签存 data.callBoostBy[cid]，
     首次读到时加权随机落签（不紧不慢 45 / 安静 30 / 话痨 25）并落盘，之后不再重挑；
     boostStyle='chatty'/'steady'/'quiet'＝钉某一档（全局钉＝大家都这档，按人钉＝只这一位）；
     boostStyle='custom'＝按 boostMin~boostMax~boostProb 数值（＝2026-11-28 旧行为，
     量具要做「档位真生效」的反向对照就钉它）。
     唯一解析口 XZ.callBoostOf(cid)：boostTick / 设置面板 / 试一通 / 模式中心只认这里，
     不许各处自己拿 boostMin 拼一遍。不传 cid＝全局视角（auto 报「各挑各的」，按 steady 报数）。 */
  XZ.CALL_BOOST_STYLES = {
    chatty: { name: '话痨', hint: '隔 8~25 秒掷一次、85% 开口，说个不停', min: 8, max: 25, prob: 85 },
    steady: { name: '不紧不慢', hint: '隔 20~60 秒掷一次、70% 开口，有话则长', min: 20, max: 60, prob: 70 },
    quiet: { name: '安静', hint: '隔 90~240 秒掷一次、35% 开口，主要陪着', min: 90, max: 240, prob: 35 }
  };
  /* 这位自己挑的档（懒签）：没挑过＝加权随机落一签并落盘；挑过＝原样返回，不重挑。 */
  XZ.callBoostPick = function (cid) {
    if (!cid) return 'steady';
    var b = XZ.data.callBoostBy = (XZ.data.callBoostBy && typeof XZ.data.callBoostBy === 'object' &&
      !Array.isArray(XZ.data.callBoostBy)) ? XZ.data.callBoostBy : {};
    if (b[cid] && XZ.CALL_BOOST_STYLES[b[cid]]) return b[cid];
    var r = Math.random();
    var pick = r < 0.45 ? 'steady' : r < 0.75 ? 'quiet' : 'chatty';
    b[cid] = pick;
    try { XZ.save(); } catch (e) {}
    return pick;
  };
  /* 唯一解析口：返回 { style, name, hint, min, max, prob }。
     style 是**落定后的档**：auto 已经换成这位自己挑的那档（全局视角保留 'auto'）；
     面板 seg 的选中态要看 callCfg().boostStyle（钉了什么），别拿这里的 style 画选中。 */
  XZ.callBoostOf = function (cid) {
    var c = XZ.callCfg(cid || undefined);
    var style = c.boostStyle;
    if (style === 'auto') style = cid ? XZ.callBoostPick(cid) : 'auto';
    if (style === 'auto') {
      var s = XZ.CALL_BOOST_STYLES.steady;
      return { style: 'auto', name: '各挑各的', hint: '每位联系人自己挑一档频率（通话设置里点这位能看）',
        min: s.min, max: s.max, prob: s.prob };
    }
    var b = XZ.CALL_BOOST_STYLES[style];
    if (!b) return { style: 'custom', name: '自定义',
      hint: '隔 ' + c.boostMin + '~' + c.boostMax + ' 秒掷一次、' + c.boostProb + '% 开口',
      min: c.boostMin, max: c.boostMax, prob: c.boostProb };
    return { style: style, name: b.name, hint: b.hint, min: b.min, max: b.max, prob: b.prob };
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

  XZ.xinxunOf = function (cid) {
    cid = cid || XZ.contactId();
    XZ.data.xinxunByCid = XZ.data.xinxunByCid || {};
    var root = XZ.data.xinxunByCid[cid];
    if (!root || typeof root !== 'object' || Array.isArray(root)) {
      var old = XZ.data.xinxun;
      root = (cid === 'c0' && old && typeof old === 'object' && !Array.isArray(old))
        ? old : { sessions: [], hands: { me: [], ta: [] } };
      XZ.data.xinxunByCid[cid] = root;
    }
    if (!Array.isArray(root.sessions)) root.sessions = [];
    if (!root.hands || typeof root.hands !== 'object' || Array.isArray(root.hands)) root.hands = { me: [], ta: [] };
    if (!Array.isArray(root.hands.me)) root.hands.me = [];
    if (!Array.isArray(root.hands.ta)) root.hands.ta = [];
    XZ.data.xinxun = root;
    return root;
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
      var s = XZ.xinxunOf().sessions || [];
      return s.length ? s[0].t : 0;
    }
    return 0;
  };
  XZ.unread = function (view) {
    var seen = (XZ.data.seen || {})[view] || 0;
    return XZ.lastAt(view) > seen;
  };
  /* APK 小组件／悬浮窗要的是「这一位还有几句没看」，不是全站那枚布尔未读。
     键仍住在已有 seen 桶里，不新增顶层存档；老档没有分人键时回落全局聊天已读时刻。 */
  XZ.markChatSeen = function (cid) {
    var id = cid || XZ.contactId();
    if (!id) return false;
    XZ.data.seen = XZ.data.seen || {};
    var now = Date.now();
    XZ.data.seen['chat:' + id] = now;
    XZ.data.seen.chuanxun = now;
    XZ.save();
    return true;
  };
  XZ.chatUnread = function (cid) {
    var id = cid || XZ.contactId();
    if (!id) return 0;
    var seen = (XZ.data.seen || {})['chat:' + id];
    if (!seen) seen = (XZ.data.seen || {}).chuanxun || 0;
    var ms = XZ.chat(id).msgs || [], n = 0;
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m && m.from !== 'me' && Number(m.t || 0) > seen) n++;
    }
    return n;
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
     （老档里存的字符串原样返回）。只认 value 形状不认 key：plfile:（一起听已退场，
     老字节仍兼容保留）存的是原生 File、pllyr: 是纯文本、rp-cover 空串是删除标记，
     都不是 data:image/audio 开头，自然不会被转换。要拿原生 Blob 的读取方传 raw=true。 */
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
     - plfile:/pllyr: 一起听（2026-11-26 已退场）老存档自传的歌与词，
                    引用记在 data.player 的 fid/lrc 标记里；功能撤了，字节仍不能被当孤儿清掉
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
  /* raw=true 取原生 Blob（老一起听字节要 createObjectURL 的那种，功能已退场）；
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
  /* 删消息时把媒体字节一起收掉（2026-11-30）。
     ⚠ 判活靠 idbRefs 扫整棵 data 树——**先 splice 消息，再调本函数**，
     否则那条消息自己还带着 key，会被认成活着、删不掉。
     撤回是把媒体挪进 m.recall，删撤回条时 recall 一起没，key 也一起收。
     引用/转发复用同一把 key 时，idbRefs 扫到活引用自然不删（判活交给它，别自己数）。 */
  XZ.dropMsgMedia = function (m) {
    if (!m) return Promise.resolve({ ok: [], fail: [] });
    /* 清空聊天会一次传整本：一次扫活、一个事务删净，别逐条重扫 N 遍树。 */
    var many = Array.isArray(m) ? m : [m];
    var keys = {};
    function take(v) {
      if (typeof v !== 'string' || !v) return;
      /* 聊天的 media/imgs 是裸 key（img-/voice-）；inline 是 data: 不进 IDB */
      var k = v.indexOf(XZ.IDB_PREFIX) === 0 ? v.slice(XZ.IDB_PREFIX.length) : v;
      if (/^(img|voice)-[a-z0-9]+$/i.test(k)) keys[k] = 1;
    }
    function scanOne(o) {
      if (!o || typeof o !== 'object') return;
      take(o.media);
      if (Array.isArray(o.imgs)) o.imgs.forEach(function (it) {
        take(it && typeof it === 'object' ? it.k : it);
      });
      if (o.recall) scanOne(o.recall);   /* 撤回条：媒体挪在 recall 里 */
    }
    many.forEach(scanOne);
    var list = Object.keys(keys);
    if (!list.length) return Promise.resolve({ ok: [], fail: [] });
    var live = XZ.idbRefs();
    var dead = list.filter(function (k) { return !live[k]; });
    if (!dead.length) return Promise.resolve({ ok: [], fail: [] });
    return XZ.idbDelMany(dead);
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

  /* 存储配额提前预警（2026-11-30）。
     以前只有「真写不进去」那一拍才派 xz:store-full（persist 里），用户是第二天
     才发现新信没落盘。这里补一个提前量：定时问 navigator.storage.estimate()，
     用掉 85% 就先提醒一次去备份，降回 70% 以下才解锁（下次还能再报）。
     ⚠ 免打扰：页面在后台（document.hidden）不提示，只记账；回前台再判。
     用量/配额读不到（隐私模式、老浏览器）就静默，别拿假数据吓人。 */
  var storeNearWarned = false;
  XZ.storeCheck = function () {
    if (!(navigator.storage && navigator.storage.estimate)) return Promise.resolve(null);
    return navigator.storage.estimate().then(function (q) {
      var usage = +q.usage || 0, quota = +q.quota || 0;
      var ratio = quota > 0 ? usage / quota : 0;
      var info = { usage: usage, quota: quota, ratio: ratio };
      if (ratio >= 0.85 && !storeNearWarned) {
        /* 后台不吵，也**不置位**——置了就回前台也不报了。回前台那一拍再判。 */
        if (document.hidden) return info;
        storeNearWarned = true;
        try { document.dispatchEvent(new CustomEvent('xz:store-near', { detail: info })); } catch (e) {}
      } else if (ratio < 0.7) {
        storeNearWarned = false;   /* 降回低水位：解锁，以后满了还能再报 */
      }
      return info;
    }).catch(function () { return null; });
  };
  XZ.storeWatch = function () {
    /* 启动后 45 秒先量一次（别跟开屏抢），之后每 5 分钟一次。
       同一条定时器只挂一次；量具要即时判就自己调 XZ.storeCheck()。 */
    if (XZ._storeTimer) return XZ._storeTimer;
    setTimeout(function () { try { XZ.storeCheck(); } catch (e) {} }, 45000);
    XZ._storeTimer = setInterval(function () {
      if (document.hidden) return;   /* 后台不吵，回前台下一拍再判 */
      try { XZ.storeCheck(); } catch (e) {}
    }, 5 * 60 * 1000);
    /* 回前台补判一次：后台期间跨过阈值的话，不必干等下一个 5 分钟。 */
    if (!XZ._storeVisHook) {
      XZ._storeVisHook = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) { try { XZ.storeCheck(); } catch (e) {} }
      });
    }
    return XZ._storeTimer;
  };
})();
