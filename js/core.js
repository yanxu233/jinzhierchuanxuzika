/* ===========================================================
   序字卡 · core.js
   一棵树、一把取词的尺、一本钟。
   四页只通过 XZ.* 读写，不各自抓 data。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var KEY = 'xuzika-v1';
  /* ---------- 系统浮窗模式的网页壳（2026-12-02） ----------
     APK 的聊天小窗不再用原生简版，而是第二个 WebView 加载
     index.html?float=1&cid=…：只挂聊天页、不跑后台钟/通知/声音，
     数据仍走同源 localStorage/IDB 与 rev/adoptStored 跨页认领。
     这个标记必须在 core 最前面定：contactId/chat 与各 tick 都要读它。 */
  var FLOAT = (function () {
    try {
      var q = String(location.search || '') + '&' + String(location.hash || '');
      return /[?&]float=1(?:&|$)/.test(q);
    } catch (e) { return false; }
  })();
  XZ.floatPage = function () { return FLOAT; };
  XZ.floatCid = '';
  XZ.floatLock = 'full';
  if (FLOAT) {
    try { document.documentElement.setAttribute('data-float', '1'); } catch (e) {}
    try {
      var fm = /[?&]cid=([^&#]+)/.exec(String(location.search || '') + '&' + String(location.hash || ''));
      if (fm) XZ.floatCid = decodeURIComponent(fm[1]);
      var lm = /[?&]lock=([^&#]+)/.exec(String(location.search || '') + '&' + String(location.hash || ''));
      if (lm) {
        var lv = decodeURIComponent(lm[1]);
        XZ.floatLock = (lv === 'name' || lv === 'hidden') ? lv : 'full';
        document.documentElement.setAttribute('data-float-lock', XZ.floatLock);
      }
    } catch (e) {}
  }
  /* 存档正本在 IndexedDB（2026-12-02，见 js/archive-idb.js）。localStorage 这只键降级成
     「小档副本」：整份串不超过 MIRROR_MAX 才写（老版本、36 支量具、回退都还读得到它）；
     超了就只留 IDB 正本，这只键摘掉——那 ~10MB 的桶从此不再卡存档。
     META_KEY＝「已经落到 IDB 的那一份」的刻度（rev/savedAt/字节/有没有镜像），
     大档没有镜像时，跨页新旧与写前闸都看它；
     BOOT_KEY＝开屏要的两小格（boot.js 的窗景照、minimax 的开屏语音赶在 XZ.load() 之前读）。 */
  var META_KEY = 'xuzika-v1-meta';
  var BOOT_KEY = 'xz-boot';
  var MIRROR_MAX = 1600000;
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

  /* 小玩意字卡（2026-12-16，用户：「撒爱心 / 纸飞机 / 吹泡泡 / 放烟花 / 揉精神体
     没有多种文案，也没有放在字卡库里显示系统预设字卡和可以用户自行上传的字卡」）：
     五种小互动各一册，系统预设住 window.SEED_TOY（不进存档，只记停用/改名），
     自己加/上传的组住 data.toy[kind]（shape 同 misc 的 my 组：{id,name,cards,scope,contactId?}）。
     ⚠ 这五册独立于聊天字卡库，不会被 TA 回话抽去拼句子；只给对应小玩意取一句文案。 */
  /* 2026-12-23：小玩意扩到十二册——原五册小互动 + 一册精神体 + 三册健康提醒 + 三册场景互动（红包/礼物/外卖）。
     场景三册的预设组可带 dir 标记（send/in/out/me），抽取时按方向取；用户自添的组不分方向。
     精神体册的预设组带 dirs（common:* / cat:* 等分类），用户在自添组上可选 dir。
     2026-12-24：健康提醒再加护眼 / 伸展肩颈 / 深呼吸三册；同日再加撒星星 / 飘花瓣 / 飞吻三册（共十八册）。 */
  var TOY_KINDS = ['heart', 'paper', 'bubble', 'fire', 'rua', 'star', 'petal', 'kiss', 'spirit', 'rp', 'gift', 'takeout', 'move', 'water', 'meal', 'eyes', 'stretch', 'breath'];
  var toyFreqPending = false;   /* 老档小玩意频率迁移待落盘（readArchive 标记，XZ.load 尾落一次） */
  var callFreqPending = false;  /* 老档通话频率 / 换档几率迁移待落盘（readArchive 标记，XZ.load 尾落一次） */
  var TOY_NAMES = { heart: '撒爱心', paper: '纸飞机', bubble: '吹泡泡', fire: '放烟花', rua: '揉精神体',
    star: '撒星星', petal: '飘花瓣', kiss: '飞吻', spirit: '精神体',
    rp: '红包', gift: '礼物', takeout: '外卖',
    move: '起来活动', water: '喝水', meal: '吃饭',
    eyes: '护眼', stretch: '伸展肩颈', breath: '深呼吸' };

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
      /* 写次序号（2026-12-01 晚）：每落一次盘 +1，跨页并发时认「谁后写」。
         这一枚是存档自己的账，不是用户设置；跟着存档与导出走。 */
      rev: 0,
      /* 上一次落盘的时刻（ms），rev 平手时当第二判据；同上，跟着存档走。 */
      savedAt: 0,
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
      /* 小玩意字卡库（2026-12-16）：五种小互动各一册；系统预设本体住 window.SEED_TOY，
         存档只记停用/改名（toyPreset），自己加/上传的字卡住 toy[kind]。 */
      toy: { heart: [], paper: [], bubble: [], fire: [], rua: [], star: [], petal: [], kiss: [], spirit: [], rp: [], gift: [], takeout: [], move: [], water: [], meal: [], eyes: [], stretch: [], breath: [] },
      toyPreset: { use: true, off: {}, names: {}, kindOff: {} },
      /* 日程字卡库（2026-11-20 按 mochi 寻踪字卡库重排）：两本书 × 三类 × 分组，
         形状 { v, pub:{place:[{id,name,cards}]}, own:{c0:{...}} }。
         老档 data.dlCustom（按人一本的平铺句）在 load 里一次性搬进专属「常用」组。
         dlPreset 记系统预设的总闸与逐句关闭（公用；跟状态字卡库的 statusPreset 同形）。 */
      dlLib: { v: 1, pub: {}, own: {} },
      dlPreset: { use: true, off: {} },
      /* 日程/状态字卡库的取卡来源抽屉（2026-12-07）：全局各一份，不按联系人。
         useOwn＝独立库（系统预设+我的添加）；useChat＝借用聊天字卡库的主字卡池。
         两只抽屉可单开或合用（池合并），全关没有意义——读口自愈、写口拦截。
         ⚠ 在 load 白名单里（漏登记＝刷新即丢，period/anniv 同一课）。 */
      dlDrawers: { v: 1, useOwn: true, useChat: false },
      miscDrawers: { v: 1, useOwn: true, useChat: false },
      /* 虚拟精神体的设定（名字/毛色/瞳色/形态/体型），按联系人一份。
         跟 misc.status 硬隔开：神态与小动作全现场随机，不落盘、跟状态卡无关。 */
      spirit: {},
      /* 经期记录（#/period，2026-11-20）：「我的」身体账，全局一本、不按联系人分。
         cycles＝每次经期一条 {id,start,end,note}，按开始日升序；cycleLen/periodLen
         是手动基准，只在历史不足两条时兜底。读写只走 XZ.Period，页面不直接翻。
         ⚠ 在 load 白名单里（跟 glyphs/spirit 同一课：漏登记＝刷新即丢）。 */
      period: { cycles: [], cycleLen: 28, periodLen: 5 },
      /* AI 出题（2026-12-07，js/ask-ai.js）：key/host/model/group/worldview/memory
         是这台设备一份；人设与避雷按联系人各一份（personaByCid/avoidByCid）。
         ⚠ 在 load 白名单里（2026-12-07 补登记）：之前漏了，存档写得进去、load 时
         整桶扔掉——用户每刷新一次 Key、接口、世界观、我的记忆、人设、避雷全要重填。
         ⚠ 完整备份会把它连 Key 明文带出去（「备份里打码」的口径还等用户点头）。 */
      askAI: {},
      /* 提问记录的分组（2026-12-07）：按聊天各一本 { c0: [{id,name,at}] }；
         单条记录的分组写在消息上（m.hgrp），问卷整份算一条。
         ⚠ 同在上面的漏登记之列：不落载时组定义没了，记录变孤儿、筛不出组。 */
      askHistGroups: {},
      /* 前台使用时长与深夜作息（监视「开场即翻到什么」的料，2026-12-02）：
         { day:'YYYY-MM-DD', ms, lastAt, nights:[dayKey] }，全局一本。
         ⚠ 同在上面的漏登记之列：不落载时「今天用了多久／最近几晚」永远是空的。 */
      use: { day: '', ms: 0, lastAt: 0, nights: [] },
      /* 后台保活的真实时间账（2026-12-30）：按自然日分桶，每段记真实起止时刻
         { days: { 'YYYY-MM-DD': [{ a: 开始ms, b: 最近活着ms, k:'apk'|'web', o: 进行中?1:0 }] } }。
         不是倒计时、不是「跑了多久」：a/b 都是 Date.now() 的钟点，跨零点按天切开，
         设置页据此显示「今天保活时段 HH:MM–HH:MM」与真实总时长。
         ⚠ 在 load 白名单里（漏登记＝刷新即丢）；读写只走 XZ.keepLog。 */
      keepLog: { days: {} },
      /* 纪念日（2026-11-20，联系人主页右上角「翻日历」里设置）：按人一本，
         { c0: [ { id, name, date:'YYYY-MM-DD' } ] }。只落「叫什么 + 从哪天起」，
         第几天／还有几天现场按今天算（落盘会隔一天差一天）。读写只走
         XZ.annivOf / annivAdd / annivUpdate / annivDel。
         ⚠ 在 load 白名单里（跟 period/glyphs 同一课：漏登记＝刷新即丢）。 */
      anniv: {},
      /* 反向监视 · TA 的日记（2026-12-16）：按联系人、按天各一页
         { c0: { 'YYYY-MM-DD': { d, at, title, mood, weather, lines:[], seen } } }。
         只为「已经生成过的日记」存底（同一天内容不漂）；写过的页全部保留（2026-12-24 起不再按 14 天删）。
         ⚠ 在 load 白名单里（漏登记＝刷新即丢）。 */
      diary: {},
      /* MiniMax 语音与电台主播对话（2026-11-20 夜，2026-12-18 扩）：
         把 TA 的文字念出来，也给电台主播以话题聊天。
         key/group/host/model/chatModel/speed/emotionOn 是全局一份；音色按联系人绑在
         voiceByCid[cid]（没绑的 TA 不朗读，也不冒用别人的声音）；电台主播的
         世界观 hostWorldview 与联系人人设 hostPersonaByCid 也存这一桶（与 AI 出题
         共用一份，AI 出题卸载时这里仍有备份）。
         ⚠ 在 load 白名单里（漏登记＝刷新即丢）。音频 bytes 走 IndexedDB
         （mmv:<stamp>），不进这棵 data 树。 */
      minimax: { on: false, key: '', group: '', host: '', model: '', chatModel: '', speed: 1, emotionOn: true, voiceByCid: {}, hostWorldview: '', hostPersonaByCid: {} },
      /* 通话记录（2026-11-20，言字卡 data.calls 同源）：每一通一条
         {id,cid,mode,outcome,startAt,connAt,endAt,durationMs,lines}。
         开拨落账、结束回填，页面读走 XZ.calls()，写入口只有 callOpen/callEnd。
         ⚠ 在 load 白名单里（跟 dailylife/gifts 同一课：漏登记＝刷新即丢）。 */
      calls: [],
      groups: [],
      /* 这一位从哪两本书取卡：{ c0: { pub: true, own: true } } */
      cardSrc: {},
      /* 字卡抽屉（2026-12-04）：每本书一组抽屉，决定 TA 从哪一叠里取卡。
         { public: { mode:'switch'|'together', active:'all', list:[
             { id:'all', name:'全部', all:true, on:true, groups:[], cards:[] },
             { id:'dw_x', name:'晚安', on:true, groups:['g1'], cards:[{g:'g2',t:'某一句'}] }
           ] }, mass:…, own:… }
         老档没有这一格＝懒补一枚「全部」，行为与改前一致。
         ⚠ 在 load 白名单里（漏登记＝刷新即丢）。 */
      libDrawers: {},
      /* 语音字卡的真实时长（2026-11-30）：{ '<idb key>': 秒 }。
         录音完成时把 media 报的 dur 记在这里，卡里仍只留 idb: 钥匙；
         聊天回话推语音时读它，不再现掷一个假秒数。老档没有这一格＝空对象。 */
      voiceDur: {},
      /* 语音字卡的名字（2026-12-01）：{ '<idb key>': 名字 }。
         选文件进来的用文件名起名，录音的可长按改名；卡里仍只留 idb: 钥匙，
         列表与组内搜索都读这一格。老档没有这一格＝空对象。 */
      voiceName: {},
      chats: { c0: { id: 'c0', msgs: [] } },
      activeChat: 'c0',
      /* 最近一位单聊联系人（2026-12-15 用户口径：群聊时侧边栏顶部显示上一个联系人）。
         切到单聊就更新；群聊不改它。load 里校验必须是现存非群联系人。 */
      lastSingleCid: '',
      cxReplyAt: null,
      cxReplyAtByCid: {},
      /* 群聊按成员的回复设置（2026-12-01，照言字卡 groupBh 口径）：
         { [群id]: { [成员id]: { speakPct, replyMin, replyMax, bubbles } } }
         只记改过的格（稀疏覆盖）；缺的格按这一位/本群的现有设置回落。
         speakPct＝这一轮这位开口的概率（各掷各的，全没中＝这一轮群里没人应）。
         进 load 白名单；清洗见 normGroupBh（只认现存群与在册成员）。 */
      groupBh: {},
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
      watch: { until: 0, lastLeakAt: 0, byCid: {} },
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
      /* 外卖「现在正合适」货架（2026-12-04）：按人各一本，
         { c0: { shopId, ids:[wmi_…], at, by:'me'|'ta' } }——一次抽一家店 2~10 道，
         抽完 10 分钟冷却。⚠ 在 load 白名单里，漏登记＝刷新即丢。 */
      takeoutNow: {},
      /* 常驻心愿册（2026-12-24）：按人一本 [{id,name,emoji,fen,cat,wish,imgRef,ts,doneAt}]，
         我写下想收到的东西，TA 按概率从册子里挑一件悄悄买下（走 giftAutoTry 的心跳）。
         ⚠ 在 load 白名单里，漏登记＝刷新即丢。 */
      wishList: {},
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
       /* 「现在正合适」货架（2026-12-04）：按人各一本，
          { c0: { ids:[g_…], at, by:'me'|'ta' } }——一次抽 2~10 件、整架覆盖，
          抽完 10 分钟冷却（at 存绝对时刻）。⚠ 在 load 白名单里，漏登记＝刷新即丢。 */
        giftNow: {},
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
        /* 吹泡泡（2026-12-05）：聊天页那层小玩具的「平时自己飘」开关。
           ⚠ 别跟上一行 bubbles 混——那是「TA 一次回几条消息」，这一枚是
             settings.bubToy.on：关掉只停「平时偶尔飘」，抽屉里点开一局照常。
           本机全局、不分联系人；不进 settings.byCid。 */
        bubToy: { on: true },
        /* 揉纸团（2026-12-05）：小册里揉纸团那行的「平时偶尔飞一架」开关。
           关掉只停「TA 折的纸飞机偶尔掠过聊天」，手动开一局照常；
           与 bubToy 同一口径：本机全局、不分联系人、不进 settings.byCid。 */
        paperToy: { on: true },
        /* 翻字卡动画（2026-12-04）：联系人准备回复时，概率自动翻开一张字卡库预览；
           0＝只在聊天页点「正在输入」三点时手动打开。多条回复只在第一条前播一次。 */
        cardSearchAutoOn: true,
        cardSearchPct: 25,
        cardSearchCoolMin: 0,
        /* 抽取冷却（2026-12-08，用户：「全部类似机制功能……更改为无冷却」；
           2026-12-24：「关于全站联系人抽内容的10分钟冷却，都改成无冷却，但是可以手动
           设置冷却。放在回复设置里」→ 出厂改为 0＝无冷却，仍可在回复设置里手填分钟）：
           字卡抽屉四屉／表情包【想收到】三类／商场与外卖的「现在正合适」
           共用这一格，单位分钟；0＝不冷却（抽完可以马上再抽）。出厂 0。
           这是**这台设备**的账（整本 settings，不分联系人、不进 byCid）——
           四族抽取的规矩本来就一样，别各留一份造成「改了一处、别处还是 10 分」。 */
        drawCoolMin: 0,
        /* 抽内容冷却默认改无冷却的一次性迁移记号（2026-12-24）：老档里停在旧出厂
           10 分钟的三格由 noCoolBoot 迁到 0 后写 true，之后用户自己手填 10 不再被改。 */
        nocoolDef: false,
        /* 监视两条概率默认调低的一次性迁移记号（2026-12-24 用户：
           「联系人翻出旧对话的概率太高了。这两个功能的概率都需要，可以自由设置。」）：
           老档里停在旧出厂 40／25 的两格由 watchProbBoot 迁到 15／10 后写 true。
           2026-12-25 用户再说「联系人翻出旧对话的概率太高了啊」：出厂再降到 5／2，
           停在 15／10 的由 watchProbBoot2 再挪一次、写 true（watchProbDef2）。 */
        watchProbDef: false,
        watchProbDef2: false,
        /* TA 自动送礼日额度放开的一次性迁移记号（2026-12-26 用户：
           「礼物联系人一天只能送几次，限制太死」）：出厂 daily 3 → 10、上限放到 999。
           老档 root/byCid 里还恰好停在旧出厂 3 的由 giftDailyBoot 挪到 10；
           自己填过别的数（含 0＝不限）的不碰。 */
        giftDailyDef: false,
        /* 新消息提醒两枚开关（言字卡 deskPopup / bgNotify 同口径，各管各的）：
           deskPop  = 桌面前台通知弹窗（页面开着时顶部横幅），默认开＝与加开关前逐字相同；
           bgNotify = 浏览器后台通知弹窗（切后台时系统通知），默认关＝要用户主动给权限。
           只管新消息提醒这一条链路（notify.send / notifyFor）；操作反馈不受影响。
           老档那枚没用的 notif 保留兼容，只在 load 迁移时读一次。 */
        deskPop: true,
        bgNotify: false,
        /* bgNotifySet＝用户自己动过那枚开关（开或关都算）。
           APK 首启替「从没选过的人」把系统通知打开（2026-12-01：后台有声音、
           通知一条不发的真因就是这枚开关出厂关着）；点过的人一律按自己的选，
           不替他做主。浏览器里不跑那段引导，这一枚只用来判「选过没有」。 */
        bgNotifySet: false,
        /* 后台保活：切后台播近无声静音让回复链（setTimeout）继续走，
           后台通知才弹得出来。默认开（言字卡 bgKeepAlive 同口径），
           关掉＝省电但切后台可能收不到回话。独立于两枚通知开关。 */
        keepAlive: true,
        /* 通知来源筛选（言字卡 deskPopSrc / bgNotifySrc 同口径）：
           两套各管各的——前台横幅与后台系统通知可以只挑其中几类弹。
           两类对应两条链路：chat＝TA 回话/拍一拍，letter＝信箱来信回信。
           提问没有这一层设计（2026-12-01 撤掉那枚勾），不进这排。
           缺键全开（加筛子之前就是不分来源，别把老档静音）。 */
        deskPopSrc: { chat: true, letter: true },
        bgNotifySrc: { chat: true, letter: true },
        /* 后台通知是否每条单独弹（言字卡 bgNotifyNoDedup 同口径）：
           默认关＝同一来源连发只留最后一条，不然一次回话三条能糊一屏。 */
        bgNotifyNoDedup: false,
        /* APK 后台通知的声音/震动档（2026-11-28）：all＝响铃＋震动 / vibrate＝只震动 /
           silent＝静音。原生侧据此挑通知渠道；浏览器 Notification 没这能力，只在 APK 露出。
           走 settings 整格存档，不用另进 load 白名单。 */
        notifyMode: 'all',
        /* 点通知后的打开方式（2027-01-01）：app＝进聊天页（默认）/ float＝直接开悬浮小窗；
           气泡通知（Android 11+ Bubbles）：默认关，按需在消息提醒里开。 */
        notifyOpenMode: 'app',
        notifyBubble: false,
        /* 本机系统朗读设置（APK 2027-01-01）：开关 / 是否优先本机 / 语速 / 系统音色 id。 */
        nativeTtsOn: true,
        nativeTtsPrefer: false,
        nativeTtsRate: 1,
        nativeTtsVoice: '',
        /* 前台横幅最多几行／要不要画 × 关闭钮（言字卡 deskPopRows / deskPopCloseToggle 同口径）。 */
        deskPopRows: 2,
        deskPopClose: false,
        notif: false,
        stickers: 1,
        theme: 'glass',
        season: 'winter',
        /* 天气自动模式（2026-12-18）：manual 手动（出厂）/ real 跟着真实天气 / daynight 昼夜。
           与 settings 整桶一起进 load 白名单，老档缺键＝出厂 manual，零迁移。
           real 模式的映射结果落 wxRealType（不写 weather，避免覆盖用户手动档）。 */
        wxAuto: 'manual',
        wxRealType: '',
        /* 静音模式（2026-11-20）：主闸，管全站出声的地方——消息音、来电铃、
           按钮触点音、语音播放；只改音量不暂停你主动点的歌。
           随 settings 整格进存档，老档缺键＝没静音。开关在侧边栏底栏那枚图标钮。
           2027-01-02 用户：「侧边栏的静音模式可选择静音范围」——静音模式下面
           再分六类范围（互不连坐）：msg 消息与震动 / ring 通话铃声 / tap 按钮音效 /
           inter 互动音效 / amb 天气与背景音 / voice 语音与朗读；muted 仍是
           「全部静音」总闸，二者并存、不改写各档自己的 on/vol。老档缺键＝全不勾。 */
        muted: false,
        muteScopes: { msg: false, ring: false, tap: false, inter: false, amb: false, voice: false },
        /* 天气背景音（2026-11-26）：换天气时自动放一层很轻的底噪，出厂开、音量 20。
           用户口径「要安静的氛围和声音」——它是陪着窗外的那一层，不是主角。
           2026-12-11（用户：「天气默认音量太大，踩雪和点击按钮的声音反而小了」）：
           30 → 20；老档若还停在 30，js/sound.js 的 wxVolBoot 会一次性跟着降到 20
           （自己调过的不动）。跟总闸 muted 是两件事：静音只把声音让掉，
           这一档的开关与音量原样留着。
           settings 整桶在 load 白名单里，老档缺键＝出厂值，不另设迁移桶。 */
        wxNoise: { on: true, vol: 20 },
        /* 拍一拍：TA 回话时有多大概率改成拍你一下（0～100，出厂 10，0＝从不）。
           这是**换掉**那一轮，不是多加一条。 */
        pokeProb: 5,
        /* TA 回话的媒体掷签（2026-11-18，言字卡 ATTACH 同口径）：每条回话各掷各的——
           表情包/图片/语音＝整条换成对应真图/语音（字卡库对应类别抽一张，抽不到照常发字）；
           emoji＝整条换成一张 emoji 卡（文本类）；颜文字＝整条换成或**附加**，拼在正文后面不抢正文。
           出厂：表情包 5 · 图片 3 · 语音 3 · emoji 4 · 整条颜文字 4 · 正文后附颜文字 4；
           颜文字与 emoji 的默认使用概率一致（2026-12-30 用户口径）；全 0＝回话永远是纯字。 */
        stickerProb: 5,
        imageProb: 3,
        voiceProb: 3,
        emojiProb: 4,
        /* TA 整条换成一张颜文字卡（2026-12-27 加入，2026-12-30 起固定正常气泡）：
           从「颜文字」类抽一张，与 emoji 同概率（出厂 4%）、同样整条发送，但不进大表情模式——
           颜文字永远显示成正常消息气泡，不出现超大颜文字。0＝从不；按人各记。
           与「正文后附颜文字」的 kaomojiProb（拼在正文后面）是两条路，默认同为 4%。 */
        kaoProb: 4,
        /* TA 发 emoji 的大表情概率（2026-12-24 加入；2026-12-30 起只作用于 emoji）：
           掷中 emoji 概率、整条换成一张 emoji 卡后，再按这一格掷一次
           「发成不带气泡的大透明表情（消息标 big:1）」；没掷中＝气泡里的小表情。
           0＝总是小表情、100＝总是大表情。按人各记（byCid 可覆盖）。出厂 30（言字卡同口径）。 */
        bigEmojiProb: 30,
        /* 联系人发 emoji 的大小模式（2026-12-24 加入；2026-12-30 起只作用于 emoji）：
           prob＝按上面的概率掷（出厂）；big＝总是大表情 / small＝总是小表情——
           关闭随机，这一位发 emoji 固定只用一种。
           老档缺键＝prob，按人各记（byCid 可覆盖）。 */
        bigEmojiMode: 'prob',
        /* 正文后附颜文字（拼在正文后面，不抢正文；独立概率，与整条换成颜文字不是同一条路）。
           出厂 4% 与 emoji、整条颜文字一致（2026-12-30 用户口径）。 */
        kaomojiProb: 4,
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
        quoteProb: 10,
        /* 引用的是谁的话（2026-12-11，用户：「联系人应该也有小概率引用自己的消息」）：
           掷中 quoteProb 之后，再按这一枚掷一次「引 TA 自己最近一句」；没中、
           或者 TA 自己还没有可引的话，就照旧引你最近一句。0＝永远只引你的话。
           出厂 15%——多数还是接你的话，偶尔回头接自己刚说的那句。 */
        quoteSelfProb: 10,
        rcProb: 8,
        rcRefix: 35,
        rnOn: true,
        rnProb: 10,
        rnTipOn: true,
        rnTipProb: 35,
        /* TA 反问我（2026-12-04）：TA 答完你的题之后，按这个概率把一道题问回你。
           题从统一题池里挑（历史单题、问卷里答过的题、题型库；默认全部可用）；
           这里是**全局默认**，这一位单独调的值落 settings.byCid[cid].askBackPct。
           0＝从不；总开关在权限中心「TA 反问我」（settings.perm.askBack）。
           ⚠ 判定只在 js/ask.js 的 maybeAskBack 一处，面板只调参。 */
        askBackPct: 8,
        /* TA 出问卷（2026-12-04 第六轮）：答完你的题、或 TA 主动开口那一拍，
           按这个概率组一份 2~4 题的卷问你。题同样从统一题池里抽。
           0＝从不出问卷；与 askBackPct 共用 perm.askBack 那把闸。 */
        askSurveyPct: 5,
        /* TA 出的问卷从哪抽题：历史（我答过的题）／题型库。默认两边都开；
           单题反问不受它管（那边两边一起抽）。 */
        askSurveyFrom: { history: true, bank: true },
        /* 发出提问时当场反问（2026-12-04 第八轮）：你按下「发出这道题」时，
           按这个概率让 TA 立刻问回来。命中后一半问回刚发的那道，一半从题池随机抽。
           0＝从不；与答完之后的 askBackPct 分开算。 */
        askEchoPct: 8,
        /* 正常聊天：TA 把这一轮回完，按这个概率也问回来（2026-12-05）。
           与答完题/发出时/出问卷各自独立；按联系人各记各的。0＝从不。 */
        askChatPct: 4,
        /* TA 陪你解压（2026-12-05）：calmStepPct＝你连踩雪／雨丝时，每 15 秒一次机会里
           TA「看见」并跟着踩的概率；calmFogPct＝冷天 TA 主动开口那一拍「在起雾的玻璃上
           写一句」的概率。这里是**全局默认**，这一位单独调的值落 settings.byCid[cid]。
           0＝从不；总开关在权限中心「TA 陪你解压」（settings.perm.calm）。
           ⚠ 判定只在 js/calm.js 一处，面板只调参。 */
        calmStepPct: 40,
        calmFogPct: 8,
        /* TA 吹泡泡（2026-12-05，js/bubbles.js）：聊天页平时偶尔飘的那几串泡泡，
           按 taBubPct 改由 TA 吹（从他那一侧冒上来，聊天里落一条系统消息）。
           taBubOn 是权限中心那一枚（按人可关）；0＝从不换他吹（泡泡照旧自己飘）。
           ⚠ 自动那一路在 navigator.webdriver 里不掷，见 bubbles.js 的 taMaybe。 */
        taBubOn: true,
        taBubPct: 4,
        /* 隔多久才飘一次泡泡（2026-12-06 用户：「联系人吹泡泡有点频繁了，
           需要可以由用户调整触发频率」）。按这一位各记，单位分钟，0＝从不飘。
           管「平时偶尔飘」与进聊天页的小彩蛋；手动开一局不受它管。
           旧口径每 3~9 分钟就飘一串，2026-12-15 改 30 分钟，2026-12-16 用户又说
           「撒爱心、纸飞机、吹泡泡、放烟花频率都过高」——出厂统一再放宽到 60 分钟。 */
        bubGapMin: 60,
        /* 到点后这一回真不真飘（2026-12-18 用户：「时间间隔和概率都要放进回复设置里」）：
           每次到点掷一次 bubPct，中了才飘；100＝每回都飘（保持原行为），0＝从不自己飘。 */
        bubPct: 35,
        /* TA 折纸飞机（2026-12-06，js/paper.js）：平时偶尔折一架从聊天里飞过去。
           taPaperOn 是权限中心那一枚（按人可关）；paperGapMin 是隔多久飞一架
           （分钟，0＝从不让它自己飞）。手动开一局不受这两格管。 */
        taPaperOn: true,
        paperGapMin: 60,
        /* 到点后这一回真不真飞一架（2026-12-18 同口径）：每次到点掷一次 paperPct，
           中了才飞；100＝每回都飞（保持原行为），0＝从不自己飞。 */
        paperPct: 35,
        /* 爱心与烟花（2026-12-07，js/sparks.js）：TA 偶尔撒一把小爱心／放一发烟花。
           heartTaOn/fireTaOn 是权限中心那两枚（按人可关）；heartGapMin/fireGapMin 是
           隔多久掷一次（分钟，0＝从不放，TA 回话那一路也一起停）；
           heartPct/firePct 是掷中就放的概率（两路掷的都是这一枚）。
           2026-12-16 用户反馈出场太密：出厂放宽到 60/90 分钟、15%/10%。
           2026-12-18 曾再放宽到 240 分钟 / 4%，用户嫌间隔太离奇又调回 90 分钟 / 10%
           （回话那一路也认间隔的限制保留，聊得再密也不会连着放）。 */
        heartTaOn: true,
        heartGapMin: 60,
        heartPct: 4,
        fireTaOn: true,
        fireGapMin: 90,
        firePct: 3,
        /* 撒星星 / 飘花瓣 / 飞吻（2026-12-24，js/sparks.js）：与爱心/烟花同一副机制；
           starTaOn/petalTaOn/kissTaOn 是权限中心三枚（按人可关），间隔分钟与概率按人各记，
           0＝从不放（TA 回话那一路也一起停）。 */
        starTaOn: true,
        starGapMin: 60,
        starPct: 4,
        petalTaOn: true,
        petalGapMin: 60,
        petalPct: 4,
        kissTaOn: true,
        kissGapMin: 90,
        kissPct: 3,
        /* TA 揉你的精神体（2026-12-07，js/ta-rua.js）：聊天页里偶尔伸手揉一揉**你的**
           那只精神体（爪印、呼噜圈、几枚小爱心），聊天里落一条带原因的系统消息。
           taRuaOn 是权限中心那一枚（按人可关）；ruaGapMin 是隔多久掷一次（分钟，
           0＝从不）；ruaPct 是掷中就揉的概率。不写设定、不改存档。
           2026-12-16 用户反馈频率过高：出厂 60 分钟 / 15%；
           2026-12-18 曾再放宽到 240 分钟 / 5%，用户嫌间隔太离奇又调回 60 分钟 / 15%。 */
        taRuaOn: true,
        ruaGapMin: 60,
        ruaPct: 4,
        /* 日程自动更新（2026-12-18 补进回复设置）：隔 dlGapMin~dlGapMax 分钟自己换一条日程，
           到点再按 dlPushPct 概率往聊天里播一句；出厂 120~360 分、40%。 */
        dlGapMin: 120,
        dlGapMax: 360,
        dlPushPct: 20,
        /* 日程每次抽几条（2027-01-02 完整设计）：random＝从有卡的类别里按权重随机抽
           1~3 类（不一定每次都三类齐）；three／pair／single＝每次尽量抽三／两／一类。 */
        dlForm: 'random',
        /* TA 抽到字符（2026-12-18 补进回复设置）：隔 glyphGapMin~glyphGapMax 分钟自己抽一枚，
           每天最多 glyphDaily 枚；出厂 120~300 分、2 枚（0＝从不自己抽）。
           抽到后另掷 glyphDecoPct（出厂 2%，非常小概率）决定要不要顺手换掉名字旁的字符；
           0＝从不自己换，「TA 抽到新字符就换过来」那枚勾选照旧是 100%。 */
        glyphGapMin: 120,
        glyphGapMax: 300,
        glyphDaily: 2,
        glyphDecoPct: 2,
        /* TA 来邀你（2026-12-05，js/together.js）：主动开口那一拍，按这个概率改成发一张
           「陪我踩两分钟雪」的邀请卡（顶掉这一句普通消息）。0＝从不主动邀。 */
        invitePct: 5,
        /* TA 打雪仗的准头（2026-12-16）：0~100 的性格参数，按人各记（byCid.taAim）。
           越高越准（丢得更勤、命中圈更大、雪球飞得更快），越低越好躲。出厂 55。 */
        taAim: 55,
        /* 小游戏难度（2026-12-23 用户：「打雪仗和吹泡泡功能都无法设置难度。那完全是我在碾压」）：
           打雪仗与吹泡泡各一档，四档 easy／normal／hard／hell，按人各记一分。
           留空或旧档都按 normal；各模块读不到时同样退回 normal。 */
        fightDiff: 'normal',
        bubDiff: 'normal',
        /* 反问时换题型（2026-12-04 第六轮；2026-12-27 加评分）：
           text＝改成文字题的概率；sat＝改成评分题的小概率；single＝多选收成单选的优先（文字未命中时）。
           只作用于 TA 问我；我发出去的题不换。on=false＝完全不换。 */
        askTypes: { on: true, text: 5, sat: 1, single: 5 },
        /* 答题时换题型（2026-12-24；2026-12-27 加评分；2026-12-30 概率调低）：
           你发单选题 / 多选题给 TA，TA 作答时按概率换一种题型来答：text＝改成文字题（单选/多选都可能）；
           sat＝改成评分题；multi＝单选题改多选答；single＝多选题收成单选答。
           只作用于你问 TA 的题（单题卡与问卷都算）；on=false＝完全不换。
           2026-12-30 用户：「提问功能联系人改题型的概率太高了」——两套换题型的出厂概率
           都从 20/5/25、15/5/20/25 降到 5/1/5、5/1/5/5（老档停在旧出厂的由 askTypeProbBoot 挪过来）。 */
        askAnsTypes: { on: true, text: 5, sat: 1, multi: 5, single: 5 },
        /* 反问的最短间隔（2026-12-04 第四轮）：**默认关**。
           on=true 时，两次「自动反问」之间至少隔 askBackGap 分钟（1~1440，出厂 30）；
           手动「试一个」不受它管。落 settings.byCid[cid]（按人可调）。 */
        askBackGapOn: false,
        askBackGap: 30,
        /* TA 拒答（2027-01-02 用户：「提问功能 用于提问联系人，有概率触发联系人拒绝回答，
           非常小概率。这个也需要有在提问前勾选禁止联系人触发拒绝回答，并且相关概率要显示在设置里」）：
           你发出提问、到点该 TA 答的时候，先按这个概率掷一次；中了就拒答这张卡。
           出厂 2%（非常小概率）；0＝从不拒答。按人各记（settings.byCid[cid].askRefusePct），
           题卡上勾了「禁止 TA 拒绝回答」（ask.noRefuse）的那一题不掷。 */
        askRefusePct: 2,
        /* 监视（2026-11-30；2026-12-04 改成全天常驻）：
           单聊联系人开着就一直看着，与被看见的全部单聊/历史/跨会话/时长/作息有关。
           只存在全局这一本（不按人分桶）——被看见的是所有会话之间的关系。
             on      监视总开关；
             minMin~maxMin  两次露相的间隔（分钟）；露相只管「露不露『正在翻看』标」；
             durMin~durMax  每一次露相持续多久（分钟）；
             quoteOn / quotePct  引用别处的话：开关 + 概率（0~100 自由设，出厂 5）；
             leakOn / leakPct    翻出旧对话 / 转来一段：开关 + 概率（0~100 自由设，出厂 2）；
             leakCoolMin  引用/转来两次之间至少隔几分钟（0＝无冷却，出厂 0）；
             fwdMin~fwdMax  翻出旧对话 / 转来一段时每次带几条（1~9999，可自由设置，出厂 1~3）。
           设定与判定在 core 的 XZ.watchCfg/watchSet/watchTick；
           串话的取词与落卡在 view-chuanxun（那边的可引白名单与计账都在）。 */
        watch: { on: true, pct: 25, minMin: 30, maxMin: 120, durMin: 5, durMax: 15, quoteOn: true, leakOn: true, quotePct: 5, leakPct: 2, leakCoolMin: 0, fwdMin: 1, fwdMax: 3 },
        /* TA 主动开口（言字卡 as*「主动发送」同口径）：没人理他也会按
           minMin~maxMin 分钟排一次钟，到点掷 pct，中了自己说 minN~maxN 条。
           钟在 core.js 的 XZ.asTick（mailTick 同骨架），时刻记 data.asAt[cid]
           （按人各一条，load 白名单已登记）。老档缺键＝出厂值，零迁移。
           出厂区间 1~10 分（2026-11-19 用户口径：言字卡的 1~5 对单联系人站太密）。 */
        asChat: { on: true, pct: 10, minMin: 1, maxMin: 10, minN: 1, maxN: 2, grpPct: 8 },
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
        quoteLetterPct: 10,
        mentionChatPct: 15,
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
        /* 流畅模式（2026-12-31）：默认开；旧 iPhone / 卡顿时保持开启，关掉恢复完整玻璃与动效。
           开启后由 html[data-flow=on] 统一关掉全站 backdrop-filter、模糊与大部分动画/过渡。 */
        flow: true,
        /* 站内字号（2026-12-31 用户：「网页跟 APK 的站内系统字体大小不一样，设定只能调聊天字体」）：
           整站界面比例，80~130（默认 100＝原样）；app.js 的 XZ.uiFontApply 写到 body zoom。
           它与聊天气泡字号（look.ext.fs）各管各的：气泡只在聊天里，这里管全套界面。 */
        uiFont: 100,
        look: { me: null, ta: null, radius: null, veil: null,
          /* 全站透明玻璃（2026-12-23）：on＝卡片与聊天气泡都走半透玻璃；pct 是
             玻璃面的不透明度（100＝实色，越低越透）。跟着整档走，换联系人不变。 */
          glass: { on: true, pct: 72 },
          ext: { msgGroup: false, msgGroupMin: 3 } },
        /* 开屏窗外的背景图（2026-11-26 十六改）：用户批量传的一小组照片，存的是
           本机钥匙数组（['idb:bootbg-xxx', …]），字节在 IndexedDB，入口在
           「这台设备 → 开屏图片」（app.js 的 XZ.openBootPic）；每次开屏随机抽一张。
           空数组＝没传，窗外不摆任何图、也不下雪，只留一句引导去传图。
           settings 跟着存档走，导出到别的机器时钥匙指向的字节不在那边，
           js/boot.js 读不到就退空窗+引导，不会卡住。
           ⚠ 老档的 bootPic（单张字符串）在 load 里一次性搬进 bootPics 后摘掉。 */
        bootPics: [],
        /* 开屏形态：image＝用户相册；mix＝两种随机混用；scene＝随机天气窗景。
            bootMix 是混用模式里的图片概率（0~100），天气窗景取补数。 */
        bootMode: 'mix',
        bootMix: 50,
        /* ---------- 红包（2026-11-18 照 mochi 的发红包设计） ----------
           余额**按人一本**（2026-11-19 用户三诉「每个联系人和我各自默认 100 万」）：
           my＝我的、ta＝这位联系人的，各 1,000,000 元（单位**分**，整数才不会漂）。
           运行时账本在 rpWalletByCid[cid]，各人互不串；rpWallet 那本全局账只留作
           老档与外部兼容，不再参与收发。发红包扣发的人，领取/退回/过期进同一本。 */
        rpWallet: { my: 100000000, ta: 100000000 },
        rpWalletByCid: {},
        rpAuto: { pct: 4, daily: 5, noPct: 45, noRounds: 3 },
        /* 场景互动后的随机回话（2026-12-23 用户口径）：红包/礼物/外卖发生时，
           TA 有 pct% 概率补一句；补的时候 presetPct% 从字卡库对应册（系统预设+我的添加）抽，
           其余从聊天字卡的主字卡/颜文字/emoji 抽。按人各一份，缺键＝出厂值（零迁移）。 */
        sceneReply: { rp: { pct: 60, presetPct: 60 }, gift: { pct: 60, presetPct: 60 }, takeout: { pct: 50, presetPct: 60 } },
        rpDay: { day: '', n: 0 },
        /* TA 自动送礼物（2026-11-28）：与「我送礼后 TA 回一句」彻底分开。
           用户发消息后独立掷一次，默认 5%、每天最多 10 件（2026-12-26 用户嫌 3 件太死，
           上限放到 999，0＝不限）；夜里与群聊不触发。wrapPct＝出卡时包成礼物 UI 的概率
           （默认 75%；命中随机配色/装饰，没命中直接送礼物卡）。
           开关在权限中心 giftAuto，日账在 data.giftAutoDay。 */
        giftAutoCfg: { pct: 5, daily: 10, wrapPct: 75 },
        /* TA 请你吃外卖（2026-11-24）：按人各排一次钟，到点掷 pct，
          中了就从 TA 的余额里付钱，给这一位点一顿送到你这边。
          出厂 开（权限中心 takeoutAuto 默认开）· 35% · 2~6 小时 · 一天最多 1 顿；
          老档缺键＝出厂值（跟 rpAuto 同族，零迁移）。
          ⚠ 参数只放这里，开关只在 perm 桶，两处不存副本。 */
        takeoutAutoCfg: { pct: 15, minMin: 120, maxMin: 360, daily: 1 },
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
    var scope = g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public');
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
      /* 单卡停用（2026-12-03）：按卡内容记账；大众/公用组还能按联系人禁用整组。 */
      offCards: [],
      offFor: [],
      cards: []
    };
    if (scope === 'own') out.contactId = g.contactId || 'c0';
    (Array.isArray(g.cards) ? g.cards : []).forEach(function (c) {
      if (typeof c === 'string' && c.trim()) out.cards.push(c);
      else if (c && typeof c.text === 'string' && c.text.trim()) out.cards.push(c.text);
    });
    (Array.isArray(g.offCards) ? g.offCards : []).forEach(function (c) {
      var s = typeof c === 'string' ? c : '';
      if (s && out.cards.indexOf(s) >= 0 && out.offCards.indexOf(s) < 0) out.offCards.push(s);
    });
    (Array.isArray(g.offFor) ? g.offFor : []).forEach(function (c) {
      var s = typeof c === 'string' ? c : '';
      if (s && out.offFor.indexOf(s) < 0) out.offFor.push(s);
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
    if (typeof g.dir === 'string' && g.dir.trim()) out.dir = g.dir.trim().slice(0, 32);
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
  /* 小玩意出厂字卡（code-as-data）：宿在 js/seed.js 的 window.SEED_TOY，
     按 kind 分册；存档只记停用/改名，出厂句子后续能跟着版本更新。 */
  function seedToyGroups(kind, dir) {
    var t = window.SEED_TOY || {};
    var list = (TOY_KINDS.indexOf(kind) >= 0 && Array.isArray(t[kind])) ? t[kind] : [];
    if (!dir) return list;
    return list.filter(function (g) {
      if (!g) return false;
      if (g.dir) return g.dir === dir;
      if (Array.isArray(g.dirs)) return g.dirs.indexOf(dir) >= 0;
      return true;
    });
  }
  function normToyPreset(p) {
    p = (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
    var out = { use: p.use !== false, off: {}, names: {}, kindOff: {} };
    if (p.kindOff && typeof p.kindOff === 'object' && !Array.isArray(p.kindOff)) {
      TOY_KINDS.forEach(function (k) { if (p.kindOff[k]) out.kindOff[k] = true; });
    }
    TOY_KINDS.forEach(function (kind) {
      seedToyGroups(kind).forEach(function (s) {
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

  /* 群聊按成员的回复设置清洗（2026-12-01）：
     { [群id]: { [成员id]: { speakPct, replyMin, replyMax, bubbles } } }。
     只认现存群、只认在册成员、只认这四个格；脏值夹回区间，空壳整条不留。
     与 normMembers 同一把尺——新格必须在这里落形，否则刷新就没了。 */
  function normGroupBh(book, contacts) {
    if (!book || typeof book !== 'object' || Array.isArray(book)) return {};
    var groups = {};
    (contacts || []).forEach(function (c) { if (c && c.kind === 'group') groups[c.id] = c; });
    function clamp(v, lo, hi) {
      var n = Math.round(Number(v));
      return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null;
    }
    var out = {};
    Object.keys(book).forEach(function (gid) {
      var g = groups[gid], e = book[gid];
      if (!g || !e || typeof e !== 'object' || Array.isArray(e)) return;
      var mids = {};
      (g.members || []).forEach(function (m) { if (m && m.id) mids[m.id] = 1; });
      var mem = {};
      Object.keys(e).forEach(function (mid) {
        if (!mids[mid]) return;
        var p = e[mid];
        if (!p || typeof p !== 'object' || Array.isArray(p)) return;
        var one = {};
        var sp = clamp(p.speakPct, 0, 100);
        if (sp !== null) one.speakPct = sp;
        var lo = clamp(p.replyMin, 1, 600);
        var hi = clamp(p.replyMax, 1, 600);
        if (lo !== null) one.replyMin = lo;
        if (hi !== null) one.replyMax = hi;
        if (one.replyMin !== undefined && one.replyMax !== undefined && one.replyMax < one.replyMin) {
          one.replyMax = one.replyMin;
        }
        var bb = clamp(p.bubbles, 1, 5);
        if (bb !== null) one.bubbles = bb;
        if (Object.keys(one).length) mem[mid] = one;
      });
      if (Object.keys(mem).length) out[gid] = mem;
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

  /* ---------- 主档新鲜度与「读坏了留底」（2026-12-01，2026-12-01 晚补版本号）----------
     lastRaw＝这一页最后一次读到/写出主档时的那份串。它与 localStorage 现值不一致，
     说明**别的页在本页不知情的时候改过主档**（手机浏览器把旧页冻结后唤醒收不到
     storage 事件、或两枚页面同时开着）。这时候先认别人的档，别拿自己的内存盖回去——
     用户报的「设置好字卡后一切回到初始状态」就是旧页整份写回。

     ⚠ 光判「空内存」不够（Android Edge 实报：旧页只要攒过一句话、weight>0，
     这道闸就不认它，照样把新页刚写进去的一整本字卡盖回旧样子，量具
     `_scratch/xz_stale_overwrite_probe.cjs` 复现过）。所以存档里加一枚**写次序号 rev**
     （每次落盘 +1，跟着存档走）：盘上那份 rev 比本页大 ⇒ 一定是别人后写的，先认领。
     平手（两页同一拍各写一次）再比 savedAt，谁后写谁算新。认领过的页 rev 跟着盘走，
     下一次自己写 rev+1，对方再认领——两页最终收敛，不会来回盖。
     旧档没有 rev 一律当 0；本版第一次落盘写 1，比它还老的页也会认领这一份。 */
  var BAD_KEY = 'xuzika-v1-bad';
  var lastRaw = null, archBaseRaw = null, loadBad = false, holdWrite = false, holdNotified = false;  /* 存档写次序号：数字 >0 才算数（脏档里的字符串/负数/NaN 一律当 0）。 */
  function revOf(d) {
    var n = d && d.rev;
    return (typeof n === 'number' && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  }
  function savedAtOf(d) {
    var n = d && d.savedAt;
    return (typeof n === 'number' && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  }
  /* 盘上这份比本页新？rev 大者新；rev 平手时 savedAt 大者新（两页同一拍各写一次）。
     两者都拿不到（老档）＝判不出，交给下面「空内存」那道闸与 weight 比较。 */
  function diskIsNewer(disk, mine) {
    var dr = revOf(disk), mr = revOf(mine);
    if (dr !== mr) return dr > mr;
    var ds = savedAtOf(disk), ms = savedAtOf(mine);
    if (ds && ms && ds !== ms) return ds > ms;
    return false;
  }
  /* 「清除全部数据」的墓碑（2026-12-01 晚）：清空那一页在删键之前先记一枚时刻。
     另一个开着本站的页看到主档被删，按墓碑判「这是有人主动清的」——
     它内存里那份旧账就不再写回去（以前会，等于把清空撤销掉）。 */
  var WIPED_KEY = 'xz-wiped-at';
  function wipedAt() {
    try {
      var n = parseInt(localStorage.getItem(WIPED_KEY) || '0', 10);
      return isFinite(n) && n > 0 ? n : 0;
    } catch (e) { return 0; }
  }
  function readStoredRaw() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  /* ---------- 正本刻度与开屏小件（2026-12-02）----------
     META_KEY 记的是「已经确认写进 IDB 的那一份」：rev/savedAt/字节/有没有镜像。
     它只在 archPut **回读核对通过之后**才写——所以看到它涨了，就说明 IDB 里已经有那一份，
     另一页可以放心认领。大档（镜像已摘）时，跨页新旧与写前闸都看这一枚。 */
  function readMeta() {
    try {
      var o = JSON.parse(localStorage.getItem(META_KEY) || 'null');
      return (o && typeof o === 'object') ? o : null;
    } catch (e) { return null; }
  }
  function writeMeta(rev, savedAt, bytes, mirror) {
    try {
      localStorage.setItem(META_KEY, JSON.stringify({
        rev: rev || 0, savedAt: savedAt || 0, bytes: bytes || 0,
        mirror: mirror ? 1 : 0, at: Date.now()
      }));
    } catch (e) {}
  }
  /* 开屏那两格：boot.js 的窗景照片与 minimax 的开屏语音都赶在 XZ.load() 之前读，
     大档时 localStorage 里已经没有整份串了，只能给这一枚小件（每次落盘顺手写）。 */
  function writeBoot(d) {
    try {
      var s = (d && d.settings) || {};
      localStorage.setItem(BOOT_KEY, JSON.stringify({
        settings: { bootPics: s.bootPics || null, bootPic: s.bootPic || '', bootMode: s.bootMode || 'mix', bootMix: s.bootMix == null ? 50 : s.bootMix },
        minimax: (d && d.minimax) || null
      }));
    } catch (e) {}
  }
  /* 给 app.js 的导入用：导进来的那份已经落定（IDB 或镜像），把刻度写上去。 */
  XZ.archMeta = function (rev, bytes, mirror) {
    writeMeta(rev, Date.now(), bytes || 0, !!mirror);
  };
  /* 正本可用？运行期也可能因为隐私模式/被占着而失手，所以每次都问一句。 */
  function archReady() {
    return !!(XZ.archPut && XZ.archAvailable && XZ.archAvailable());
  }
  /* 镜像能不能写：小档才写；写过一次失败（桶被内联图挤满）就这一局不再硬试。 */
  var mirrorOk = true;
  function mirrorFits(rawJson) { return mirrorOk && rawJson.length <= MIRROR_MAX; }
  function mirrorDrop() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    if (lastRaw !== null) lastRaw = null;
  }
  function quarantineBad(stored) {
    if (typeof stored !== 'string' || !stored) return true;
    var old = null;
    try { old = localStorage.getItem(BAD_KEY); } catch (e) {}
    /* 只留第一份读不出来的（最早那份多半最完整）；已经有了就别拿后一份短的盖掉它。 */
    if (old && old.length >= stored.length) return true;
    try { localStorage.setItem(BAD_KEY, stored); return true; } catch (e) { return false; }
  }
  /* 一份存档「有多少用户自己的东西」：消息、字卡、信件，外加**改过名的联系人**。
     只用来判「空内存 vs 有内容的盘」与「这份快照值不值得端上来」，不做取舍决策，
     粗一点没关系。⚠ 改名要算：只改了个名字的档也是用户的档，别让快照被人当成空档
     （_smoke_snap 就是这么量的：拿改联系人名做记号）。出厂名从 defaults() 取一次缓存。 */
  var factoryNamesCache = null;
  function factoryNames() {
    if (factoryNamesCache) return factoryNamesCache;
    var names = {};
    try {
      (defaults().contacts || []).forEach(function (c) { if (c && c.id) names[c.id] = String(c.name || ''); });
    } catch (e) {}
    factoryNamesCache = names;
    return names;
  }
  function archiveWeight(d) {
    if (!d || typeof d !== 'object') return 0;
    var n = 0;
    var chats = d.chats || {};
    Object.keys(chats).forEach(function (k) {
      var m = chats[k] && chats[k].msgs;
      if (Array.isArray(m)) n += m.length;
    });
    (d.groups || []).forEach(function (g) { if (g && Array.isArray(g.cards)) n += g.cards.length; });
    if (Array.isArray(d.letters)) n += d.letters.length;
    var fn = factoryNames();
    (d.contacts || []).forEach(function (c) {
      if (!c || !c.id) return;
      if (String(c.name || '') !== (fn[c.id] === undefined ? '' : fn[c.id])) n++;
    });
    return n;
  }
  /* 年轮里一份 raw 的重量（2026-12-04）：vaultPut 写的时候顺手存 w；老记录没存过才现解。
     解不开＝0（这份不算「有账」），别拿坏串去吓人。 */
  function weightOfRaw(raw) {
    try { return archiveWeight(JSON.parse(raw)); } catch (e) { return 0; }
  }
  /* 主档串的重量：读不出来回 -1（另按坏档处理，别当成「空盘」去覆盖）。
     2026-12-01 晚：persist 改用 rev 比新旧，这一枚只留给量具与排查读（别删，
     `_smoke_data_guard` 还按行为口径判「空档不盖有内容的盘」）。 */
  function storedWeight(raw) {
    var o = null;
    try { o = JSON.parse(raw); } catch (e) { return -1; }
    return o ? archiveWeight(o) : 0;
  }
  /* 聊天记录的时间序（2026-12-16 用户：「更新之后聊天里消息时间混乱了」）：
     消息本应按 t 排成时间轴，但补记的历史消息（例如中断通话收口时用 rec.endAt 回填的那一行）
     会在更晚的消息之后才 push；只追加不清序，那条旧时间就夹在新消息中间，日期分隔行
     也跟着 12-16 → 12-15 → 12-16 乱跳。这里统一把一本聊天按 t 稳定排序（同 t 保原序），
     只对已经乱序的档做一次重排，正常档零开销。 */
  function sortChatMsgs(msgs) {
    if (!Array.isArray(msgs) || msgs.length < 2) return false;
    var bad = false;
    for (var i = 1; i < msgs.length; i++) {
      if ((Number(msgs[i] && msgs[i].t) || 0) < (Number(msgs[i - 1] && msgs[i - 1].t) || 0)) { bad = true; break; }
    }
    if (!bad) return false;
    var wrapped = msgs.map(function (m, idx) { return { m: m, i: idx }; });
    wrapped.sort(function (a, b) {
      return ((Number(a.m && a.m.t) || 0) - (Number(b.m && b.m.t) || 0)) || (a.i - b.i);
    });
    msgs.length = 0;
    wrapped.forEach(function (o) { msgs.push(o.m); });
    return true;
  }
  /* 旧版日程自动更新把正文与配图拆成了两条消息（kind:'dl' 的「更新了一条日程」＋
     紧跟一条空的 kind:'image'）——2026-12-27 用户报「日程里文字和图片没有合并到
     一个卡片消息里」，聊天里那张大图显得又大又孤立。新推送已改成单条 dl 消息
     （配图挂在 dlImg / dlImgInline 上）；这里把老档里成对的旧消息合并回同一条，
     只认紧邻、同向 ta、无正文的图片、时间差 8 秒内，避免误并用户自己连发的图。 */
  function mergeLegacyDlMsgs(msgs) {
    if (!Array.isArray(msgs) || msgs.length < 2) return false;
    var changed = false;
    for (var i = msgs.length - 2; i >= 0; i--) {
      var a = msgs[i], b = msgs[i + 1];
      if (!a || !b) continue;
      if (a.kind !== 'dl' || a.from !== 'ta' || !a.text ||
          String(a.text).indexOf('更新了一条日程') < 0) continue;
      if (b.from !== 'ta' || b.kind !== 'image' || b.text) continue;
      /* 只并日程补的那张照片：表情包（用户/回话连发的 sticker）与多图清单不碰。 */
      if (b.imgKind === 'sticker' || (Array.isArray(b.imgs) && b.imgs.length > 1)) continue;
      if (Math.abs((Number(b.t) || 0) - (Number(a.t) || 0)) > 8000) continue;
      var key = b.media || '', inl = b.inline || '';
      if (!key && !inl) continue;
      if (key) a.dlImg = key;
      else a.dlImgInline = inl;
      msgs.splice(i + 1, 1);
      i--;
      changed = true;
    }
    return changed;
  }
  function readArchive(storedRaw) {
    var stored = (storedRaw === undefined) ? readStoredRaw() : storedRaw;
    var raw = null;
    try { raw = JSON.parse(stored || 'null'); } catch (e) { raw = null; }
    if (!raw && typeof stored === 'string' && stored) {
      /* 主档在、但读不出来：留底。抄不进去（配额满）就把写入整局挂起。 */
      loadBad = true;
      if (!quarantineBad(stored)) holdWrite = true;
    }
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
           'dailylife', 'dlCustom', 'dlLib', 'dlPreset', 'dlDrawers', 'miscDrawers', 'toy', 'toyPreset', 'gifts', 'giftRecentCats', 'myShopGoods', 'giftStock', 'giftNow', 'wishList', 'myTakeoutGoods', 'giftAutoDay', 'glyphs', 'deco', 'cdDraw', 'boxPool', 'boxes', 'boxArchive', 'cabinet', 'spirit', 'period', 'anniv', 'annivSaidByCid', 'diary', 'calls', 'minimax', 'callAt', 'night', 'callSettingsBy', 'callBoostBy', 'takeout', 'takeoutAuto', 'takeoutNow', 'wishNudgeAt', 'wishAsk', 'wishTaAsk', 'cxReplyAtByCid', 'mailReplyAtByCid', 'mailReplyToByCid', 'voiceDur', 'voiceName', 'groupBh', 'libDrawers', 'askAI', 'askHistGroups', 'use', 'keepLog'].forEach(function (k) {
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
      /* 开屏三档（2026-12-04）：新档默认混合；用户显式选过图片/天气的一律尊重。
         混用比例只认 0~100，缺格＝50（图片概率），天气窗景取补数。 */
      if (!raw.settings || (raw.settings.bootMode !== 'image' && raw.settings.bootMode !== 'mix' && raw.settings.bootMode !== 'scene')) {
        d.settings.bootMode = 'mix';
      } else {
        d.settings.bootMode = raw.settings.bootMode;
      }
      var bootMixNum = Number(d.settings.bootMix);
      d.settings.bootMix = isFinite(bootMixNum) ? Math.max(0, Math.min(100, Math.round(bootMixNum))) : 50;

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
        /* 按人各一本（2026-12-03）：每人的翻看窗、冷却、最近看到、日志都在这。
           只接干净值；联系人删了由 watchPeople 自然跳过。 */
        if (raw.watch.byCid && typeof raw.watch.byCid === 'object' && !Array.isArray(raw.watch.byCid)) {
          Object.keys(raw.watch.byCid).forEach(function (k) {
            var src = raw.watch.byCid[k];
            if (!src || typeof src !== 'object' || Array.isArray(src) || !k) return;
            var one = { until: 0, lastLeakAt: 0, peekN: 0, peekNextAt: 0, seen: null, log: [] };
            if (typeof src.until === 'number' && isFinite(src.until) && src.until > 0) one.until = src.until;
            if (typeof src.lastLeakAt === 'number' && isFinite(src.lastLeakAt) && src.lastLeakAt > 0) one.lastLeakAt = src.lastLeakAt;
            if (typeof src.peekN === 'number' && isFinite(src.peekN) && src.peekN > 0) one.peekN = src.peekN;
            if (typeof src.peekNextAt === 'number' && isFinite(src.peekNextAt) && src.peekNextAt > 0) one.peekNextAt = src.peekNextAt;
            if (src.seen && typeof src.seen === 'object' && !Array.isArray(src.seen)) {
              one.seen = {
                kind: typeof src.seen.kind === 'string' ? src.seen.kind : '',
                cid: typeof src.seen.cid === 'string' ? src.seen.cid : '',
                name: typeof src.seen.name === 'string' ? src.seen.name : '',
                text: typeof src.seen.text === 'string' ? src.seen.text : '',
                at: (typeof src.seen.at === 'number' && isFinite(src.seen.at)) ? src.seen.at : 0
              };
            }
            if (Array.isArray(src.log)) {
              src.log.slice(-30).forEach(function (e) {
                if (!e || typeof e !== 'object') return;
                one.log.push({
                  at: (typeof e.at === 'number' && isFinite(e.at)) ? e.at : 0,
                  cid: typeof e.cid === 'string' ? e.cid : k,
                  name: typeof e.name === 'string' ? e.name : '',
                  kind: typeof e.kind === 'string' ? e.kind : '',
                  text: typeof e.text === 'string' ? e.text : '',
                  srcCid: typeof e.srcCid === 'string' ? e.srcCid : '',
                  srcName: typeof e.srcName === 'string' ? e.srcName : ''
                });
              });
            }
            d.watch.byCid[k] = one;
          });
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
      if (typeof raw.lastSingleCid === 'string' && raw.lastSingleCid) d.lastSingleCid = raw.lastSingleCid;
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
    /* 小玩意字卡库（2026-12-16）：跟 misc 同一副清洗口径，每种一册。 */
    (function () {
      if (raw && raw.toy && typeof raw.toy === 'object' && !Array.isArray(raw.toy)) {
        d.toy = Object.assign(d.toy || {}, raw.toy);
      }
      if (!d.toy || typeof d.toy !== 'object' || Array.isArray(d.toy)) {
        d.toy = { heart: [], paper: [], bubble: [], fire: [], rua: [], star: [], petal: [], kiss: [], spirit: [], rp: [], gift: [], takeout: [], move: [], water: [], meal: [], eyes: [], stretch: [], breath: [] };
      }
      if (!d.toyPreset || typeof d.toyPreset !== 'object' || Array.isArray(d.toyPreset)) {
        d.toyPreset = { use: true, off: {}, names: {}, kindOff: {} };
      }
      TOY_KINDS.forEach(function (kind) {
        if (!Array.isArray(d.toy[kind])) d.toy[kind] = [];
        d.toy[kind] = normMiscStatus(d.toy[kind]);
      });
      d.toyPreset = normToyPreset(d.toyPreset);
    })();
    /* 状态系统预设自愈（2026-12-15 用户实报「状态没有系统预设字卡了，联系人也无法抽取」）：
       老档迁移遇到 `misc.status: []` 会当成「用户清空了整册」把 statusPreset.use 关成 false，
       结果预设 20 句全不露、池子 0 句，永远抽不出状态。这里一次性补回：只要
       系统预设此时一句没开（被总闸关着，或 20 句全被逐句关掉）且「我的添加」里
       也没有任何卡，就在本次载入时把系统预设总闸打开、逐句停用清空（names 留着），
       之后正常落档；新档/已修过的档由 statusRepair2 旗标跳过，用户以后自己关不再被顶回来。 */
    (function statusPresetRepairOnce() {
      var p = d.misc.statusPreset;
      var enabled = 0;
      if (p.use !== false) seedMiscGroups().forEach(function (sg) {
        var off = p.off[sg.id] || [];
        sg.cards.forEach(function (c) { if (off.indexOf(c) < 0) enabled++; });
      });
      var singleIds = {};
      (d.contacts || []).forEach(function (c) { if (c && c.kind !== 'group' && c.id) singleIds[c.id] = 1; });
      var ownCards = 0, deadOwnCards = 0;
      (d.misc.status || []).forEach(function (g) {
        if (!g) return;
        if (g.scope === 'own' && !singleIds[g.contactId]) {
          deadOwnCards += (g.cards || []).length;
          return;
        }
        ownCards += (g.cards || []).length;
      });
      /* 0.3.619 的旧旗标 statusRepair2 在「绑定已删联系人的专属组还占着卡」时也会置 1
         却没真修（0.3.620 的补全被这枚旧旗标挡在门外）。这里对这类旧档再放行一次；
         走完置 statusRepair3，此后在新版里自己关掉预设也不会被顶回来。 */
      var legacyRetry = !!d.misc.statusRepair2 && !d.misc.statusRepair3 &&
        enabled === 0 && ownCards === 0 && deadOwnCards > 0;
      if (!d.misc.statusRepair2 || legacyRetry) {
        if (enabled === 0 && ownCards === 0) {
          d.misc.statusPreset = { use: true, off: {}, names: (p.names && typeof p.names === 'object') ? p.names : {} };
        }
        d.misc.statusRepair2 = 1;
      }
      if (d.misc.statusRepair2) d.misc.statusRepair3 = 1;
    })();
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
    /* lastSingleCid 必须是现存单聊联系人：优先当前会话（单聊）、其次存值、再退第一位单聊。
       群聊时靠它给侧边栏顶部显示「上一个联系人」。 */
    (function () {
      var isSingle = function (cid) {
        if (!cid) return false;
        for (var i = 0; i < d.contacts.length; i++) {
          if (d.contacts[i].id === cid) return d.contacts[i].kind !== 'group';
        }
        return false;
      };
      if (!isSingle(d.lastSingleCid)) {
        if (isSingle(d.activeChat)) d.lastSingleCid = d.activeChat;
        else {
          var first = '';
          for (var j = 0; j < d.contacts.length; j++) {
            if (d.contacts[j].kind !== 'group') { first = d.contacts[j].id; break; }
          }
          d.lastSingleCid = first || '';
        }
      }
    })();
    /* 群聊按成员设置：contacts 已定型，只留现存群与在册成员（2026-12-01）。 */
    d.groupBh = normGroupBh(d.groupBh, d.contacts);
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
    Object.keys(d.chats).forEach(function (cid) {
      var ch = d.chats[cid];
      if (ch && Array.isArray(ch.msgs)) {
        sortChatMsgs(ch.msgs);
        mergeLegacyDlMsgs(ch.msgs);
      }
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
    /* 装扮/头像昵称池改用事件驱动（2027-01-01 用户：「头像和昵称库的机制有问题，总是不触发；
       参考言字卡的才是正常的；装扮权限其实应该和言字卡的美化库一样，这两个功能应该一起优化」）：
       旧机制的出厂是 on:false + pct:40 + 120~360 分、逐项 on 全 false，这些值被 decoCfg/decoOf
       写进了老档，光改默认救不到已有存档。这里一次性把「还停在旧出厂签名（没有 pace，且
       pct/间隔全是旧默认）」的联系人迁到新出厂：头像昵称总闸开 · pace:'event' · rate:2 ·
       美化库随机换 lookOn:true · lookRate:2 · 逐项授权开；自己改过概率/间隔或已经有 pace 的不碰。 */
    (function decoEventBoot() {
      try {
        var FLAG = 'xz-deco-event-20270101';
        if (localStorage.getItem(FLAG)) return;
        localStorage.setItem(FLAG, '1');
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        var hit = false;
        function isOldCfg(o) {
          if (!o || typeof o !== 'object') return true;
          if (o.pace === 'event' || o.pace === 'interval') return false;
          return (o.pct === undefined || Number(o.pct) === 40) &&
            (o.minMin === undefined || Number(o.minMin) === 120) &&
            (o.maxMin === undefined || Number(o.maxMin) === 360);
        }
        function fixedCfg(o) {
          return Object.assign({}, o || {}, { on: true, pace: 'event', rate: 2, lookOn: true, lookRate: 2 });
        }
        var by = (S.byCid && typeof S.byCid === 'object') ? S.byCid : null;
        var cids = {};
        if (by) Object.keys(by).forEach(function (cid) { if (by[cid] && by[cid].deco) cids[cid] = 1; });
        if (d.deco && typeof d.deco === 'object') Object.keys(d.deco).forEach(function (cid) { cids[cid] = 1; });
        /* 全局那一份也是旧出厂＝先迁（没 per-cid 的走回落）；记住迁移前的旧值作 per-cid 判据 */
        var gOld = S.deco, gIsOld = isOldCfg(gOld);
        if (gIsOld) { S.deco = fixedCfg(gOld); hit = true; }
        var gBase = S.deco || {};
        Object.keys(cids).forEach(function (cid) {
          var hasO = !!(by && by[cid] && by[cid].deco && typeof by[cid].deco === 'object');
          var raw = hasO ? by[cid].deco : gOld;
          if (hasO ? !isOldCfg(raw) : !gIsOld) return;
          if (!by) by = S.byCid = {};
          var o = by[cid] = by[cid] || {};
          o.deco = fixedCfg(Object.assign({}, gBase, hasO ? raw : {}));
          hit = true;
          /* 逐项授权：旧档存下来的 false 一起放开（旧默认就是 false，用户没碰过） */
          var rec = d.deco && d.deco[cid];
          if (rec && typeof rec === 'object') {
            ['ava', 'nick', 'bub', 'bg', 'meAva', 'meNick'].forEach(function (k) {
              var b = rec[k];
              if (b && typeof b === 'object' && b.on === false) b.on = true;
            });
          }
        });
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* 写次序号与落盘时刻：跟着存档走（老档没有＝0）。
       ⚠ 必须在这里显式接回来：白名单那一轮只管「出厂默认有同名的桶」的键，
       rev/savedAt 是裸数字，漏了就等于每次刷新都归零——跨页比新旧就全失效。 */
    if (raw && typeof raw === 'object') {
      d.rev = revOf(raw);
      d.savedAt = savedAtOf(raw);
    }
    /* 小玩意出厂频率下调（2026-12-16 用户：「撒爱心、纸飞机、吹泡泡、放烟花、揉精神体
       频率都过高了」）：老档的 settings 会把当年出厂值原样存下来，光改 defaults()
       救不到已有存档。这里一次性把「还停在旧出厂值」的九格（含 byCid 里复制过去的）
       挪到新出厂值；用户自己调成别的数的照旧不动。旗标放 localStorage、不进 data
       （与 sound.js 的 wxVolBoot 同一条口径：本机一次性记号）。 */
    (function toyFreqBoot() {
      try {
        var FLAG = 'xz-toy-freq-20261216';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var MAP = {
          bubGapMin: [30, 60], taBubPct: [15, 10],
          paperGapMin: [15, 60],
          heartGapMin: [15, 60], heartPct: [30, 15],
          fireGapMin: [20, 90], firePct: [20, 10],
          ruaGapMin: [20, 60], ruaPct: [30, 15]
        };
        var hit = false;
        Object.keys(MAP).forEach(function (k) {
          var pair = MAP[k];
          if (Number(S[k]) === pair[0]) { S[k] = pair[1]; hit = true; }
        });
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) {
            var o = by[cid];
            if (!o || typeof o !== 'object') return;
            Object.keys(MAP).forEach(function (k) {
              var pair = MAP[k];
              if (Object.prototype.hasOwnProperty.call(o, k) && Number(o[k]) === pair[0]) {
                o[k] = pair[1]; hit = true;
              }
            });
          });
        }
        if (hit) toyFreqPending = true;
      } catch (e) {}
    })();
    /* 烟花 / 揉精神体频率调回上一档（2026-12-18 用户：「你这时间间隔太离奇了吧，还不如原来的，改回来」）：
       本轮早些时候曾一次性把老档里的 90 分钟 / 10% 与 60 分钟 / 15% 改成 240 分钟 / 4% 与
       240 分钟 / 5%；现在改回原来那档，这里把已经停在 240/4、240/5 的格子（含 byCid 里的）
       挪回 90/10、60/15，自己调过的数不碰。
       与 toyFreqBoot 同口径：本机一次性记号放 localStorage、不进 data。 */
    (function toyFreqBackBoot() {
      try {
        var FLAG = 'xz-toy-freq-20261218back';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var MAP = {
          fireGapMin: [240, 90], firePct: [4, 10],
          ruaGapMin: [240, 60], ruaPct: [5, 15]
        };
        var hit = false;
        Object.keys(MAP).forEach(function (k) {
          var pair = MAP[k];
          if (Number(S[k]) === pair[0]) { S[k] = pair[1]; hit = true; }
        });
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) {
            var o = by[cid];
            if (!o || typeof o !== 'object') return;
            Object.keys(MAP).forEach(function (k) {
              var pair = MAP[k];
              if (Object.prototype.hasOwnProperty.call(o, k) && Number(o[k]) === pair[0]) {
                o[k] = pair[1]; hit = true;
              }
            });
          });
        }
        if (hit) toyFreqPending = true;
      } catch (e) {}
    })();
    /* 小动画概率再调低（2026-12-25 用户：「联系人放烟花那些小动画的概率也过高了」）：
       老档的 settings / byCid 里还停在上一版出厂值的九格一次性挪到新出厂：
       taBubPct 10→4、bubPct 100→35、paperPct 100→35、heartPct 15→4、firePct 10→3、
       starPct 15→4、petalPct 15→4、kissPct 10→3、ruaPct 15→4；自己调过的数不碰。
       与 toyFreqBoot 同口径：本机一次性记号放 localStorage、不进 data。 */
    (function toyPctBoot() {
      try {
        var FLAG = 'xz-toy-pct-20261225';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var MAP = {
          taBubPct: [10, 4], bubPct: [100, 35], paperPct: [100, 35],
          heartPct: [15, 4], firePct: [10, 3], starPct: [15, 4], petalPct: [15, 4],
          kissPct: [10, 3], ruaPct: [15, 4]
        };
        var hit = false;
        Object.keys(MAP).forEach(function (k) {
          var pair = MAP[k];
          if (Number(S[k]) === pair[0]) { S[k] = pair[1]; hit = true; }
        });
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) {
            var o = by[cid];
            if (!o || typeof o !== 'object') return;
            Object.keys(MAP).forEach(function (k) {
              var pair = MAP[k];
              if (Object.prototype.hasOwnProperty.call(o, k) && Number(o[k]) === pair[0]) {
                o[k] = pair[1]; hit = true;
              }
            });
          });
        }
        if (hit) toyFreqPending = true;
      } catch (e) {}
    })();
    /* 其余偏高概率再调一档（2026-12-26 用户：「还有其他概率高的吗」）：
       settings 与 byCid 里还停在上一版出厂值的都一次性挪到新默认；自己调过的数不碰。
       引用 30→10、引自己 15→10、撤回 25→8、已读不回 20→10、拍一拍 10→5、
       媒体整条 表情10→5/图5→3/语音5→3/emoji8→4/颜文字5→4（2026-12-30 再与 emoji 拉平）、主动开口 30→10（群 18→8）、
       主动来信 60→35、回信引用 25→10/提及 30→15、外卖 35→15、敲门 15→6、
       反问 15→8/问卷 10→5/发出时 15→8/闲聊 8→4、状态与日程推聊天 40→20。 */
    (function probTuneBoot() {
      try {
        var FLAG = 'xz-prob-tune-20261226';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var MAP = {
          quoteProb: [30, 10], quoteSelfProb: [15, 10], rcProb: [25, 8], rnProb: [20, 10],
          pokeProb: [10, 5], stickerProb: [10, 5], imageProb: [5, 3], voiceProb: [5, 3],
          emojiProb: [8, 4], kaomojiProb: [5, 4],
          askBackPct: [15, 8], askSurveyPct: [10, 5], askEchoPct: [15, 8], askChatPct: [8, 4],
          quoteLetterPct: [25, 10], mentionChatPct: [30, 15],
          dlPushPct: [40, 20], statusPushPct: [40, 20]
        };
        var hit = false;
        function fixScalars(o) {
          if (!o || typeof o !== 'object') return;
          Object.keys(MAP).forEach(function (k) {
            var pair = MAP[k];
            if (Object.prototype.hasOwnProperty.call(o, k) && Number(o[k]) === pair[0]) {
              o[k] = pair[1]; hit = true;
            }
          });
        }
        function fixObjs(o) {
          if (!o || typeof o !== 'object') return;
          if (o.asChat && typeof o.asChat === 'object') {
            if (Number(o.asChat.pct) === 30) { o.asChat.pct = 10; hit = true; }
            if (Number(o.asChat.grpPct) === 18) { o.asChat.grpPct = 8; hit = true; }
          }
          if (o.mail && typeof o.mail === 'object' && Number(o.mail.pct) === 60) { o.mail.pct = 35; hit = true; }
          if (o.takeoutAutoCfg && typeof o.takeoutAutoCfg === 'object' && Number(o.takeoutAutoCfg.pct) === 35) {
            o.takeoutAutoCfg.pct = 15; hit = true;
          }
          if (o.watch && typeof o.watch === 'object' && o.watch.knock && typeof o.watch.knock === 'object' &&
              Number(o.watch.knock.pct) === 15) { o.watch.knock.pct = 6; hit = true; }
        }
        fixScalars(S); fixObjs(S);
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) {
            var o = by[cid];
            if (!o || typeof o !== 'object') return;
            fixScalars(o); fixObjs(o);
          });
        }
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* 颜文字与 emoji 默认概率拉平（2026-12-30 用户：「序字卡的颜文字和emoji应该默认一样的使用概率」）：
       正文后附颜文字 kaomojiProb 出厂 3 → 4（与 emojiProb / kaoProb 同默认）；老档里已经停在
       probTuneBoot 旧默认 3 的（settings 与 byCid 两份）一次性挪到 4，用户自己填过别的数的不碰。
       记号放 localStorage、不进 data（与上面几条迁移同口径）。 */
    (function kaoProbEqualBoot() {
      try {
        var FLAG = 'xz-kao-equal-20261230';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var hit = false;
        function fixKao(o) {
          if (!o || typeof o !== 'object') return;
          if (Object.prototype.hasOwnProperty.call(o, 'kaomojiProb') && Number(o.kaomojiProb) === 3) {
            o.kaomojiProb = 4; hit = true;
          }
        }
        fixKao(S);
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) { fixKao(by[cid]); });
        }
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* 换题型两套出厂概率调低（2026-12-30 用户：「提问功能联系人改题型的概率太高了」）：
       askTypes 20/5/25 → 5/1/5，askAnsTypes 15/5/20/25 → 5/1/5/5；老档（settings 与
       byCid 两份）里还停在旧出厂整组的才一次性挪到新出厂，自己改过其中任何一格的不碰。
       记号放 localStorage、不进 data（与 kaoProbEqualBoot 同口径）。 */
    (function askTypeProbBoot() {
      try {
        var FLAG = 'xz-ask-type-lower-20261230';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var hit = false;
        function isOldTypes(o) {
          if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
          var hasSat = o.sat !== undefined;
          return Number(o.text) === 20 && Number(o.single) === 25 &&
            (!hasSat || Number(o.sat) === 5) && !Object.prototype.hasOwnProperty.call(o, 'multi');
        }
        function isOldAnsTypes(o) {
          if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
          var hasSat = o.sat !== undefined;
          return Number(o.text) === 15 && Number(o.multi) === 20 && Number(o.single) === 25 &&
            (!hasSat || Number(o.sat) === 5);
        }
        function fixTypes(o) {
          if (!o || typeof o !== 'object' || Array.isArray(o)) return;
          if (isOldTypes(o.askTypes)) {
            o.askTypes = { on: o.askTypes.on !== false, text: 5, sat: 1, single: 5 };
            hit = true;
          }
          if (isOldAnsTypes(o.askAnsTypes)) {
            o.askAnsTypes = { on: o.askAnsTypes.on !== false, text: 5, sat: 1, multi: 5, single: 5 };
            hit = true;
          }
        }
        fixTypes(S);
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) { fixTypes(by[cid]); });
        }
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* TA 自动送礼日额度放开（2026-12-26 用户：「礼物联系人一天只能送几次，限制太死」）：
       出厂 daily 3 → 10，上限 99 → 999；老档 root/byCid 里还停在旧出厂 3 的一次性挪到 10，
       自己填过别的数（包括 0＝不限）的一律不碰。记号落 settings.giftDailyDef。 */
    (function giftDailyBoot() {
      try {
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        if (S.giftDailyDef) return;
        function fixGift(o) {
          if (!o || typeof o !== 'object') return;
          var g = o.giftAutoCfg;
          if (g && typeof g === 'object' && !Array.isArray(g) && Number(g.daily) === 3) g.daily = 10;
        }
        fixGift(S);
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) { fixGift(by[cid]); });
        }
        S.giftDailyDef = true;
        callFreqPending = true;
      } catch (e) {}
    })();
    /* 通话频率下调 + 换档几率调低（2026-12-18 用户：「高频通话过于高频了，频率应该再调低一点」
       「联系人更换这个模式，要是这个小概率事件，你把概率设置太高了」）：
       callCfg() 每次读都会把整本规整后写回 settings.call，callSettingsBy 里也各有一份拷贝，
       所以光改 CALL_SET_DEF / CALL_BOOST_STYLES 的出厂值救不到已有存档。这里一次性把
       「还停在旧出厂值」的格子（含每位单独设置那本）挪到新出厂值；自己调成别的数的不碰。
       与 toyFreqBoot 同口径：本机一次性记号放 localStorage、不进 data。 */
    (function callFreqBoot() {
      try {
        var FLAG = 'xz-call-freq-20261218';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var hit = false;
        function fixCall(c) {
          if (!c || typeof c !== 'object' || Array.isArray(c)) return;
          if (Number(c.boostMin) === 20) { c.boostMin = 60; hit = true; }
          if (Number(c.boostMax) === 60) { c.boostMax = 150; hit = true; }
          if (Number(c.boostProb) === 70) { c.boostProb = 50; hit = true; }
          if (Number(c.modeFlipProb) === 10) { c.modeFlipProb = 2; hit = true; }
        }
        fixCall(S.call);
        var by = d.callSettingsBy;
        if (by && typeof by === 'object' && !Array.isArray(by)) {
          Object.keys(by).forEach(function (k) { fixCall(by[k]); });
        }
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* 通话频率再调稀（2026-12-23 用户：「高频通话模式太高频了，根本就不是偶尔主动发消息」）：
       三档与自定义出厂再降一档，老档停在上一版出厂 60/150/50 的一次性挪到 120/300/35；
       自己调成别的数的不碰。与 callFreqBoot 同口径：本机一次性记号放 localStorage。 */
    (function callFreqBoot2() {
      try {
        var FLAG = 'xz-call-freq-20261223';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var hit = false;
        function fixCall(c) {
          if (!c || typeof c !== 'object' || Array.isArray(c)) return;
          if (Number(c.boostMin) === 60 && Number(c.boostMax) === 150 && Number(c.boostProb) === 50) {
            c.boostMin = 120; c.boostMax = 300; c.boostProb = 35; hit = true;
          }
        }
        fixCall(S.call);
        var by = d.callSettingsBy;
        if (by && typeof by === 'object' && !Array.isArray(by)) {
          Object.keys(by).forEach(function (k) { fixCall(by[k]); });
        }
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* 通话三档默认回到「装饰挂机」第一档（2026-12-23 用户：「装饰挂机模式就是通话并不会
       增加主动发消息的频率。应该放在默认的第一档」「原来的其他两个模式不是删除，而是
       修改为合理的模式」）：老档停在旧出厂 chatMode='normal' 的一次性挪到 decor；
       自己选过 boost / decor 的不碰。本机一次性记号放 localStorage。 */
    (function callModeBoot() {
      try {
        var FLAG = 'xz-call-decor-default-20261223';
        if (localStorage.getItem(FLAG)) return;
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        localStorage.setItem(FLAG, '1');
        var hit = false;
        function fixMode(c) {
          if (!c || typeof c !== 'object' || Array.isArray(c)) return;
          if (c.chatMode === 'normal') { c.chatMode = 'decor'; hit = true; }
        }
        fixMode(S.call);
        var by = d.callSettingsBy;
        if (by && typeof by === 'object' && !Array.isArray(by)) {
          Object.keys(by).forEach(function (k) { fixMode(by[k]); });
        }
        if (hit) callFreqPending = true;
      } catch (e) {}
    })();
    /* 联系人抽内容的 10 分钟冷却改成默认无冷却（2026-12-24 用户：「关于全站联系人
       抽内容的10分钟冷却，都改成无冷却，但是可以手动设置冷却。放在回复设置里」）：
       老档里还停在旧出厂值 10 的三格（抽取冷却 / 翻字卡自动翻开冷却 / 监视引用转来
       冷却，含 byCid 里复制过去的那份）一次性挪到 0；用户自己改成别的数的不碰。
       本机一次性记号放 localStorage，与上面几只 Boot 同口径。 */
    (function noCoolBoot() {
      try {
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        if (S.nocoolDef) return;
        if (Number(S.drawCoolMin) === 10) S.drawCoolMin = 0;
        if (Number(S.cardSearchCoolMin) === 10) S.cardSearchCoolMin = 0;
        if (S.watch && typeof S.watch === 'object' && Number(S.watch.leakCoolMin) === 10) {
          S.watch.leakCoolMin = 0;
        }
        var by = S.byCid;
        if (by && typeof by === 'object') {
          Object.keys(by).forEach(function (cid) {
            var o = by[cid];
            if (!o || typeof o !== 'object') return;
            if (Number(o.cardSearchCoolMin) === 10) o.cardSearchCoolMin = 0;
          });
        }
        S.nocoolDef = true;
        callFreqPending = true;
      } catch (e) {}
    })();
    /* 监视两条概率出厂调低（2026-12-24 用户：「联系人翻出旧对话的概率太高了。
       这两个功能的概率都需要，可以自由设置。」）：旧出厂 quotePct 40 → 15、
       leakPct 25 → 10，只在老档恰好停在旧出厂值时挪一次；自己填过的数不碰。 */
    (function watchProbBoot() {
      try {
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        if (S.watchProbDef) return;
        var w = S.watch;
        if (w && typeof w === 'object' && !Array.isArray(w)) {
          if (Number(w.quotePct) === 40) w.quotePct = 15;
          if (Number(w.leakPct) === 25) w.leakPct = 10;
        }
        S.watchProbDef = true;
        callFreqPending = true;
      } catch (e) {}
    })();
    /* 监视两条概率再调低（2026-12-25 用户：「联系人翻出旧对话的概率太高了啊。」）：
       出厂 15／10 → 5／2；老档里还停在旧出厂 15／10 的一次性挪过来，自己填过
       别的数的不碰。比这更老的 40／25 会先被上一只 watchProbBoot 挪到 15／10，
       再在这里接着落 5／2（两只记号各自独立）。 */
    (function watchProbBoot2() {
      try {
        var S = d.settings;
        if (!S || typeof S !== 'object') return;
        if (S.watchProbDef2) return;
        var w = S.watch;
        if (w && typeof w === 'object' && !Array.isArray(w)) {
          if (Number(w.quotePct) === 15) w.quotePct = 5;
          if (Number(w.leakPct) === 10) w.leakPct = 2;
        }
        S.watchProbDef2 = true;
        callFreqPending = true;
      } catch (e) {}
    })();
    /* 主档没读到（被清了/写坏了）＝这一局有资格走快照兜底（见 SNAP 段注释）。 */
    if (!raw) snapEligible = true;
    return d;
  }

  XZ.load = function () {
    var stored = readStoredRaw();
    var d = readArchive(stored);
    XZ.data = d;
    lastRaw = stored;
    /* 开局就没主档：快照问题问完之前先别把出厂空档写回主档（见 snapHold 注释）。 */
    snapHold = snapEligible;
    /* 兜底：IDB 被别的页占着/接口挂着时 checkSnap 可能一直不回来——
       别让「等一个永远不来的答案」把落盘整局卡死（8 秒后照常写）。 */
    if (snapHold) {
      setTimeout(function () { snapHold = false; }, 8000);
    }
    /* 开屏小件（2026-12-02）：这里写一份，下次冷启动 boot.js/minimax.js 才有得读。 */
    writeBoot(d);
    if (toyFreqPending) {
      toyFreqPending = false;
      try { setTimeout(function () { try { XZ.save(); } catch (e) {} }, 0); } catch (e) {}
    }
    if (callFreqPending) {
      callFreqPending = false;
      try { setTimeout(function () { try { XZ.save(); } catch (e) {} }, 0); } catch (e) {}
    }
    return d;
  };

  /* ---------- 把 IDB 正本接回来（2026-12-02）----------
     XZ.load() 只读得到镜像（或出厂档），真正的账在 xuzika-archive。boot 里 await 一下：
       · IDB 比镜像新（或镜像已经摘了）→ 拿 IDB 那份（开局还没有视图攥着 msgs/cards，可以整份换）；
       · 镜像比 IDB 新（老用户第一次升级、或上一拍只落到了镜像）→ 把镜像写进 IDB；
       · IDB 打不开/没有 → 什么都不做，完全退回今天的行为（整份在 localStorage）。
     ⚠ 这里不做 UI、不派 xz:data：调用点是 boot，首屏还没画。 */
  XZ.hydrate = function () {
    if (!archReady() || !XZ.archGet) return Promise.resolve(false);
    return XZ.archGet().then(function (o) {
      var mineRev = revOf(XZ.data), mineAt = savedAtOf(XZ.data);
      if (!o) {
        /* 库里还没有：把镜像搬进去（老用户第一次升级就走这一格）。读坏的不搬。 */
        var mraw = readStoredRaw();
        if (typeof mraw === 'string' && mraw && !loadBad) {
          try { JSON.parse(mraw); } catch (e) { return false; }
          return XZ.archPut(mraw, mineRev, mineAt).then(function (r) {
            if (r && r.ok) writeMeta(mineRev, mineAt, mraw.length, 1);
            return false;
          }, function () { return false; });
        }
        return false;
      }
      var oRev = revOf(o), oAt = savedAtOf(o);
      var mirrorRaw = readStoredRaw();
      var mirrorHas = typeof mirrorRaw === 'string' && !!mirrorRaw;
      /* 镜像里**没有 rev**（老档、还没写 rev 的写入方、量具夹具）时一律以镜像为准：
         这种串只可能出自「不写 rev 的那一方」，而它写在正本之后——镜像就是更新的那份，
         正本 rev 再大也压不过它。只看 rev 会把这些档当成旧账丢掉（夹具种进去的聊天当场没了）。 */
      var newer = oRev > mineRev || (oRev === mineRev && oAt > mineAt);
      if (newer && (mineRev > 0 || !mirrorHas)) {
        var d = null;
        try { d = readArchive(o.raw); } catch (e) { d = null; }
        if (!d) return false;
        XZ.data = d;
        lastRaw = readStoredRaw();
        archBaseRaw = o.raw;
        /* 有账了：快照恢复那句话就别问了。
           snapHold 是「主档没了」才按住的闸；snapEligible 是 checkSnap 的第一道判据——
           两枚一起撤，否则正本明明接回来了，开屏还会弹「存档没了，要恢复快照吗」。 */
        if (archiveWeight(d) > 0) { snapHold = false; snapEligible = false; }
        return true;
      }
      if (mirrorHas && (oRev < mineRev || (oRev === mineRev && mineAt > oAt) || mineRev === 0)) {
        /* 镜像比正本新（或正本是旧账）：把镜像补进 IDB（下一拍落盘也会写，这里先补免得中途被杀）。 */
        var raw = mirrorRaw;
        XZ.archPut(raw, mineRev, mineAt).then(function (r) {
          if (r && r.ok) writeMeta(mineRev, mineAt, raw.length, 1);
        }, function () {});
      }
      return false;
    }, function () { return false; });
  };

  /* ---------- 跨页同步（2026-12-01）----------
     两个页面同开、或手机把旧页冻结后再唤醒，都会有一份「过时的内存」。它只要落一次盘，
     就把别人刚写进去的整份档盖回去——字卡库「设置好了，一切又回初始状态」就是这一手。
     这里的处理是**认领**：把主档重读一遍，就地同步进 XZ.data（对象/数组原地改，
     不换壳），再派 xz:data 让当前页重画；同时撤掉本页挂着的待写钟，免得刚认领就被
     自己那份旧内存写回去（也会打断两页之间的来回刷新）。
     选「就地同步」而不是整份换对象：聊天页/字卡库手里可能正攥着 msgs、cards 的引用，
     换壳会让它们往已经不在档里的旧数组上写，那才是真的丢消息。 */
  function syncInPlace(dst, src) {
    if (!src || typeof src !== 'object') return src;
    if (Array.isArray(src)) {
      if (!Array.isArray(dst)) return src.slice();
      var i;
      for (i = 0; i < src.length; i++) dst[i] = syncInPlace(dst[i], src[i]);
      if (dst.length > src.length) dst.length = src.length;
      return dst;
    }
    if (!dst || typeof dst !== 'object' || Array.isArray(dst)) dst = {};
    Object.keys(src).forEach(function (k) { dst[k] = syncInPlace(dst[k], src[k]); });
    Object.keys(dst).forEach(function (k) { if (!(k in src)) delete dst[k]; });
    return dst;
  }
  /* ---------- 双页写撞车的三方合并（2026-12-03）----------
     病根（_scratch/probe_two_page.cjs 实测）：主页改美化、浮窗页/第二实例在旁边高频
     落盘，主页每一次写都撞上「盘上比本页新」——写前闸认领（syncInPlace 整份覆盖）
     把本页挂起的未落盘改动整个洗掉：12 次美化编辑只活 3 次，而消息（浮窗页自己写的）
     一条不少。用户实报同款：只有美化回、聊天记录不丢、常用浮窗。
     修法＝认领时以「本页上次同步点」为基准做三方合并：
       · 本页没动过的键 → 认盘上的（对方的新账）；
       · 只有本页动过的键 → 保本页（美化、正在编辑的一切）；
       · 两边都动过的键 → 本页赢（本页是用户正在操作的那页），
         唯 chats 特殊：按消息并集合（两边的话都不能丢）；settings 再按子键拆一层
         （美化住 settings.look，别让整键互盖）。
     合并完照常落盘，对方页下次认领拿到的是合并结果——不再有谁洗谁。
     没有合并基准（lastRaw / archBaseRaw 缺失）时退回整份认领的老路，行为不变。 */
  function sameJSON(a, b) {
    if (a === b) return true;
    try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
  }
  /* 消息并集：盘上的全保；本页有、盘上没有的分两档——**尾部这一段无条件保**，
     更早的才认「盘上删了」；最后按 t 归位。
     ⚠ 2026-12-04（iPhone 15 Pro · iOS 27.2.1 · Safari 加到主屏，用户实拍视频：
     发出去的话在屏上出现 0.1 秒后被抹掉，TA 跟着打的回话也一起不见）：
     旧口径只在「本页相对基准（lastRaw／archBaseRaw）新增」时才追加。认领的时机
     并不保证盘上那份是真的更新——`adoptIfChanged()`（回前台／bfcache 醒来）只要
     盘上串与本页记的最后一串**不一样**就认领，哪怕盘上那份更旧（系统把 localStorage
     回滚到早一点的抄本、或另一页写回的是旧账）。这时本页刚发的那句**已经在基准里**，
     于是「基准有、盘上没有」被当成「盘上把它删了」整条摘掉：话没了、回话也没了。
     现在按时间分档（不看基准了）：
       · 比盘上最新一条还新的（再加 10 分钟重叠）＝本页尾部：一律保；
       · 更早、且盘上确实没有的＝盘上真删过：认盘上（删消息、清历史照旧生效）。
     判据只在时间上，不认平台/机型，换哪台设备都不会把刚说的话吞掉。 */
  var MSG_TAIL_KEEP_MS = 10 * 60 * 1000;
  function mergeMsgs(tm, om, bm) {
    tm = Array.isArray(tm) ? tm.slice() : [];
    om = Array.isArray(om) ? om : [];
    bm = Array.isArray(bm) ? bm : [];
    var i, s, tt, mt, have = {}, haveId = {}, adds = [], baseSet = {}, newest = 0;
    for (i = 0; i < tm.length; i++) {
      s = JSON.stringify(tm[i]); if (!(s in have)) have[s] = 1;
      if (tm[i] && tm[i].id) haveId[tm[i].id] = 1;   /* 同一条按 id 认（键序不同也不重影） */
      tt = (tm[i] && tm[i].t) || 0;
      if (tt > newest) newest = tt;
    }
    for (i = 0; i < bm.length; i++) { s = JSON.stringify(bm[i]); if (!(s in baseSet)) baseSet[s] = 1; }
    for (i = 0; i < om.length; i++) {
      s = JSON.stringify(om[i]);
      if (s in have) continue;
      if (om[i] && om[i].id && haveId[om[i].id]) continue;
      mt = (om[i] && om[i].t) || 0;
      if ((s in baseSet) && !(mt >= newest - MSG_TAIL_KEEP_MS)) continue;
      adds.push(om[i]); have[s] = 1;
      if (om[i] && om[i].id) haveId[om[i].id] = 1;
    }
    if (!adds.length) return tm;
    return tm.concat(adds).sort(function (a, b) { return ((a && a.t) || 0) - ((b && b.t) || 0); });
  }
  function mergeChatBooks(t, o, b) {
    var out = {}, cids = {}, k;
    for (k in t) if (Object.prototype.hasOwnProperty.call(t, k)) cids[k] = 1;
    for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) cids[k] = 1;
    for (k in cids) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      var tc = t[k], oc = o[k], bc = b ? b[k] : undefined;
      if (!oc) { out[k] = tc; continue; }        /* 本页没这位：认盘上的 */
      if (!tc) { out[k] = oc; continue; }        /* 盘上没这位：保本页（本页新建） */
      var merged = JSON.parse(JSON.stringify(tc));   /* 以盘上为底 */
      Object.keys(oc).forEach(function (f) {
        if (f === '__proto__' || f === 'constructor' || f === 'prototype') return;
        if (f === 'msgs') return;
        if (!sameJSON(oc[f], bc ? bc[f] : undefined)) merged[f] = oc[f];   /* 本页动过的字段保本页 */
        else if (!(f in merged)) merged[f] = oc[f];
      });
      merged.msgs = mergeMsgs(tc.msgs, oc.msgs, bc ? bc.msgs : null);
      out[k] = merged;
    }
    return out;
  }
  /* 顶层三方。入参全是「序列化域」对象（serializeData 的口径）。
     返回 { m: 合并结果, delta: 本页是否保有增量 }；没有基准（base 缺失）返回 null。 */
  function isPlainObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  /* 空内存启发式（_smoke_data_guard [B]）：本页这格空了而基准里有货，
     多半是「新开/被唤醒还没装满」的页，不是「本页删了个干净」——认盘上的，
     别拿一份空壳把人家的账洗掉。真删光走编辑层删除收口，会有别的痕迹。 */
  function oursEmptyVs(o, b) {
    if (Array.isArray(o)) return o.length === 0 && Array.isArray(b) && b.length > 0;
    if (isPlainObj(o)) return Object.keys(o).length === 0 && isPlainObj(b) && Object.keys(b).length > 0;
    return false;
  }
  /* 带 id 的数组按 id 三方对齐（groups / contacts 这类）：序照盘上的，本页新增的接尾。 */
  function mergeById(t, o, b) {
    var tIds = {}, oIds = {}, bById = {}, i, id;
    for (i = 0; i < t.length; i++) if (t[i] && t[i].id !== undefined) tIds[t[i].id] = t[i];
    for (i = 0; i < o.length; i++) if (o[i] && o[i].id !== undefined) oIds[o[i].id] = o[i];
    if (Array.isArray(b)) for (i = 0; i < b.length; i++) if (b[i] && b[i].id !== undefined) bById[b[i].id] = b[i];
    var out = [], seen = {};
    for (i = 0; i < t.length; i++) {
      id = t[i] && t[i].id;
      if (id === undefined) { out.push(t[i]); continue; }
      seen[id] = 1;
      out.push(oIds[id] !== undefined ? mergeAny(t[i], oIds[id], bById[id]) : t[i]);
    }
    for (i = 0; i < o.length; i++) {
      id = o[i] && o[i].id;
      if (id === undefined || seen[id]) continue;
      out.push(o[i]);
    }
    return out;
  }
  /* 递归三方：约定同顶层——本页没动认盘上、盘上没动保本页、双方都动本页赢，
     唯「本页空壳」认盘上（见 oursEmptyVs）；带 id 的数组按 id 对齐。 */
  function mergeAny(t, o, b) {
    if (sameJSON(o, b)) return t;
    if (sameJSON(t, b)) return o;
    if (oursEmptyVs(o, b)) return t;
    if (Array.isArray(t) && Array.isArray(o)) {
      if (!Array.isArray(b)) b = [];
      if (t.length && t[0] && t[0].id !== undefined && (!b.length || (b[0] && b[0].id !== undefined))) return mergeById(t, o, b);
      return o;   /* 无 id 数组（cards、时间线这类有序清单）：本页赢 */
    }
    if (isPlainObj(t) && isPlainObj(o)) {
      var out = {}, keys = {}, k;
      [t, o, b].forEach(function (src) { if (isPlainObj(src)) for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) keys[k] = 1; });
      for (k in keys) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = mergeAny(t[k], o[k], b ? b[k] : undefined);
      }
      return out;
    }
    return o;   /* 标量/异型冲突：本页是用户正在操作的那页，保本页 */
  }
  function mergeThree(theirs, base) {
    if (XZ._mergeOff) return null;   /* 应急总闸（兼量具反向对照开关）：关掉＝退回整份认领的老路 */
    if (typeof base === 'string') {
      try { base = JSON.parse(base); } catch (e) { return null; }
    }
    if (!base || typeof base !== 'object') return null;
    var mineRaw = serializeData();
    if (!mineRaw) return null;
    var mine;
    try { mine = JSON.parse(mineRaw); } catch (e) { return null; }
    var out = {}, keys = {}, k;
    [theirs, mine, base].forEach(function (src) {
      for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) keys[k] = 1;
    });
    for (k in keys) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      if (k === 'rev' || k === 'savedAt') { out[k] = theirs[k]; continue; }   /* 刻度以盘上为准，落盘时再抬 */
      if (k === 'chats' && isPlainObj(theirs[k]) && isPlainObj(mine[k])) {
        out[k] = mergeChatBooks(theirs[k], mine[k], base[k]); continue;   /* 消息并集：两边的话都不能丢 */
      }
      out[k] = mergeAny(theirs[k], mine[k], base[k]);
    }
    return { m: out, delta: !sameJSON(out, theirs) };   /* 保住了任何本页的东西＝有增量，认领方要补一拍写 */
  }
  /* 把合并结果就地接进 XZ.data（序列化域：profile.pics / xinxun / daily / dailyLog
     不进串，这几样照旧留在内存里，接完从旧引用还原，别被 syncInPlace 摘掉）。 */
  function takeMerged(merged, newMirrorRaw, newArchRaw, delta) {
    var ks = ['profile', 'xinxun', 'daily', 'dailyLog'], keep = {}, i;
    for (i = 0; i < ks.length; i++) if (XZ.data && XZ.data[ks[i]] !== undefined) keep[ks[i]] = XZ.data[ks[i]];
    if (XZ.data && typeof XZ.data === 'object') syncInPlace(XZ.data, merged);
    else XZ.data = merged;
    for (i = 0; i < ks.length; i++) if (keep[ks[i]] !== undefined) XZ.data[ks[i]] = keep[ks[i]];
    if (typeof newMirrorRaw === 'string') lastRaw = newMirrorRaw;
    if (typeof newArchRaw === 'string') archBaseRaw = newArchRaw;
    if (delta) {
      /* 有增量：本页挂起的待写钟【不撤】。它 120ms 内就会把合并完的内存送下去。
         撤了再补一枚 150ms 的新钟，等于给对方的高频写留出 270ms 的饥饿窗——
         对方每 800ms（实测 adopt ~300ms 一发）来一发，每发都落在窗里把钟重挂，
         本页的账就永远出不去（2026-12-03 [S2] 那一课：rev 跟着对方涨、盘上一字不落）。
         没挂着钟才补一拍兜底（persist 闸内被拦、或 storage 认领时本来就没在写）。 */
      if (!saveT) setTimeout(function () { try { XZ.save(); } catch (e) {} }, 150);
    } else {
      dropSaveT();
    }
    try { document.dispatchEvent(new CustomEvent('xz:data')); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('xz:adopt')); } catch (e) {}
    return !!delta;
  }
  /* 镜像路径的合并认领：有基准才并，返回是否并成。 */
  function mergeTakeMirror(diskObj, diskRaw) {
    if (!lastRaw || typeof lastRaw !== 'string') return false;
    var res = mergeThree(diskObj, lastRaw);
    if (!res) return false;
    takeMerged(res.m, diskRaw, null, res.delta);
    return true;
  }
  XZ.adoptStored = function () {
    try { if (window.__xzC) window.__xzC.asAll = (window.__xzC.asAll || 0) + 1; } catch (e) {}
    var stored = readStoredRaw();
    if (typeof stored === 'string' && stored) {
      if (stored === lastRaw) return false;
      /* 读不出来的串不认领（认了等于拿出厂空档顶掉坏档，坏档已在 readArchive 里留底）。 */
      try { JSON.parse(stored); } catch (e) { return false; }
      var d;
      try { d = readArchive(stored); } catch (e) { return false; }
      if (!d) return false;
      var prevRaw = lastRaw;
      lastRaw = stored;
      /* 双页写撞车：认领也走三方合并，保住本页挂起的未落盘改动（美化那一课）。
         注意：合并认领【不撤】本页的待写钟（见 takeMerged 注释），只有
         没有合并基准、整份认领的老路才撤——那种情况下旧待写确实是该作废的。 */
      var merged = null, mDelta = false;
      if (prevRaw && typeof prevRaw === 'string') {
        var diskObj = null;
        try { diskObj = JSON.parse(stored); } catch (e) { diskObj = null; }
        if (diskObj) {
          var res = mergeThree(diskObj, prevRaw);
          if (res) { merged = res.m; mDelta = res.delta; }
        }
      }
      if (merged) {
        try { if (window.__xzC) window.__xzC['asM' + (mDelta ? 'd' : 'n')] = (window.__xzC['asM' + (mDelta ? 'd' : 'n')] || 0) + 1; } catch (e) {}
        takeMerged(merged, stored, null, mDelta);
        /* 没增量才撤待写钟：本页内存相对盘上没有独有东西，挂着的钟写下去只是
           白涨一格 rev、还把快照账搅乱。有增量时钟留着——它写的就是合并完的
           内存，落地正好把增量送回盘上（[S2] 浮窗页那一课）。 */
      }
      else {
        /* 没有合并基准（lastRaw 被摘掉、或这一局还没立起来）：只有盘上那份**真的
           更新**才整份认领。以前不管新旧一律认——`adoptIfChanged()`（回前台／
           bfcache 醒来）只看「盘上串与本页记的那一串不一样」就叫到这里，撞上
           系统回滚的旧抄本或别的页写回的旧账，本页刚发的话就被整份洗掉
           （2026-12-04 iPhone：发出去的话 0.1 秒后与 TA 的回话一起消失）。
           退回 false ＝「这一拍没认领」：persist 的写前闸据此照常把本页这份写下去。 */
        if (!diskIsNewer(d, (XZ.data && typeof XZ.data === 'object') ? XZ.data : {})) {
          lastRaw = prevRaw;   /* 没认领：记号退回原样，下一拍仍看得见这处分歧 */
          return false;
        }
        dropSaveT();   /* 整份认领：本页的旧内存待写作废（真要清掉句柄，别只是置空） */
        if (XZ.data && typeof XZ.data === 'object') syncInPlace(XZ.data, d);
        else XZ.data = d;
      }
      try { document.dispatchEvent(new CustomEvent('xz:data')); } catch (e) {}
      try { document.dispatchEvent(new CustomEvent('xz:adopt')); } catch (e) {}
      return true;
    }
    /* 大档（镜像已经摘掉）：正本在 IDB，只能异步认领。
       返回 true 是给 persist 的写前闸看的——「盘上有更新的，这一拍先别写」。 */
    if (!archReady() || !XZ.archGet) return false;
    adoptFromIdb();
    return true;
  };
  /* 从 IDB 认领：只认 rev 更大（或 rev 平手 savedAt 更大）的那一份。
     就地同步而不是换壳，理由与上面同一段（视图手里可能正攥着 msgs/cards）。 */
  var adoptBusy = false;
  function adoptFromIdb() {
    if (adoptBusy) return;
    adoptBusy = true;
    XZ.archGet().then(function (o) {
      adoptBusy = false;
      if (!o) return;
      var oRev = revOf(o), oAt = savedAtOf(o);
      var mineRev = revOf(XZ.data), mineAt = savedAtOf(XZ.data);
      if (!(oRev > mineRev || (oRev === mineRev && oAt > mineAt))) return;
      var d = null;
      try { d = readArchive(o.raw); } catch (e) { d = null; }
      if (!d) return;
      var delta = false, merged = null;
      if (archBaseRaw && typeof archBaseRaw === 'string' && archBaseRaw !== o.raw) {
        var theirs = null;
        try { theirs = JSON.parse(o.raw); } catch (e) { theirs = null; }
        if (theirs) {
          var res = mergeThree(theirs, archBaseRaw);
          if (res) { merged = res.m; delta = res.delta; }
        }
      }
      if (!merged && !(archBaseRaw && typeof archBaseRaw === 'string')) {
        /* 本页还没立起 IDB 基准（自己的 archPut 老被对方的高频写 superseded，
           archLanded 一直没轮到）：镜像 lastRaw 与正本是同一份账的两个抄本
           （小档 persist 同一拍两处都写），拿它当合并基准，别整份认领——
           整份认领会把本页挂起的改动（美化！）从内存里整个洗掉
           （2026-12-03 [S2] 拍2 那一课）。 */
        var mraw = lastRaw, mt = null;
        if (typeof mraw === 'string' && mraw && mraw !== o.raw) {
          try { mt = JSON.parse(o.raw); } catch (e) { mt = null; }
          if (mt) {
            var res2 = mergeThree(mt, mraw);
            if (res2) { merged = res2.m; delta = res2.delta; }
          }
        }
      }
      if (merged) takeMerged(merged, null, o.raw, delta);
      else {
        dropSaveT();   /* 整份认领才作废旧待写；有增量的合并认领不撤（见 adoptStored 注释） */
        if (XZ.data && typeof XZ.data === 'object') syncInPlace(XZ.data, d);
        else XZ.data = d;
        archBaseRaw = o.raw;
        lastRaw = readStoredRaw();
      }
      try { document.dispatchEvent(new CustomEvent('xz:data')); } catch (e) {}
      try { document.dispatchEvent(new CustomEvent('xz:adopt')); } catch (e) {}
      /* 有增量的补钟由 takeMerged 自己管（delta && !saveT 时补 150ms 那发），
         这里不再重复挂——两枚钟会把 rev 白涨两格。 */
    }, function () { adoptBusy = false; });
  }
  XZ.adoptFromIdb = adoptFromIdb;
  /* 别的页刚写过：当场认领（storage 事件在同源其它文档里派发，本页自己写不会触发）。 */
  try {
    window.addEventListener('storage', function (e) {
      if (!e || !XZ.data) return;
      /* 整个人被浏览器/设置 clear() 掉了（e.key === null）：内存里还有账就当场写回去。
         这不是抢，是救命——清站点数据那一类操作，别的页只能靠这一手把内容顶回来。 */
      if (e.key === null) {
        try { if (archiveWeight(XZ.data) > 0) persist(); } catch (err) {}
        return;
      }
      if (e.key === META_KEY) {
        /* 正本刻度变了＝别的页把一份新档落到 IDB 了（刻度只在回读核对通过后才写）。 */
        try { XZ.adoptStored(); } catch (err) {}
        return;
      }
      if (e.key !== KEY) return;
      /* 主档被删（e.newValue === null）：本页是被「清除全部数据」清掉的另一页吗？
         是（有墓碑且墓碑比本页的账新）→ 跟着重开，别把旧账写回去把清空撤销。 */
      if (e.newValue === null) {
        var meta = readMeta();
        if (meta && !meta.mirror && (+meta.rev || 0) >= revOf(XZ.data)) {
          /* 另一页把镜像摘了（档已经大过镜像上限）：正本在 IDB，去认领，别把镜像写回来。 */
          try { XZ.adoptStored(); } catch (err) {}
          return;
        }
        var wt = wipedAt();
        if (wt && wt >= savedAtOf(XZ.data)) { try { location.reload(); } catch (err) {} return; }
        try { if (archiveWeight(XZ.data) > 0) persist(); } catch (err) {}
        return;
      }
      try { XZ.adoptStored(); } catch (err) {}
    });
  } catch (e) {}
  /* 冻结页醒来补一次（storage 在冻结期间会漏）：回前台、bfcache 恢复各查一眼。
     getItem + 串比较，主档没变就一拍不碰。 */
  function adoptIfChanged() {
    if (!XZ.data) return;
    try {
      var raw = readStoredRaw();
      if (raw !== lastRaw) { XZ.adoptStored(); return; }
      /* 大档：镜像不在了（两边都是 null），刻度涨了才去 IDB 认领。 */
      if (!raw) {
        var meta = readMeta();
        if (meta && (+meta.rev || 0) > revOf(XZ.data)) adoptFromIdb();
      }
    } catch (e) {}
  }
  try {
    document.addEventListener('visibilitychange', function () {
      if (pageHidden()) {
        /* 切后台/锁屏后系统可能随时收走 WebView：把还没落盘的改动（字号、美化等）
           当场写下去，别等防抖与空闲拍。只写真挂着的（没挂的不碰别人的档）。 */
        try { if (XZ.savePending && XZ.savePending() && XZ.flush) XZ.flush(); } catch (e) {}
        return;
      }
      adoptIfChanged();
    });
    window.addEventListener('pageshow', function (e) { if (e && e.persisted) adoptIfChanged(); });
  } catch (e) {}
  XZ.loadBad = function () { return loadBad; };
  XZ.holdWrite = function () { return holdWrite; };
  XZ.snapHold = function () { return snapHold; };
  /* 「清除全部数据」删键之前先落这枚墓碑（app.js 的 wipeAllData 调）。 */
  XZ.markWiped = function () {
    try { localStorage.setItem(WIPED_KEY, String(Date.now())); return true; } catch (e) { return false; }
  };
  XZ.badArchive = function () { try { return localStorage.getItem(BAD_KEY); } catch (e) { return null; } };

  /* 联系人行为设置：全局只作出厂默认，byCid 存这一位的稀疏覆盖。 */
  var BEHAVIOR_OBJECT_KEYS = ['mail', 'asChat', 'dailyMsg', 'multiCard', 'deco', 'rpAuto', 'giftAutoCfg', 'takeoutAutoCfg', 'sceneReply', 'perm', 'askTypes', 'askAnsTypes', 'askSurveyFrom'];
  var BEHAVIOR_SCALAR_KEYS = ['replyMin', 'replyMax', 'bubbles', 'csTriggerName', 'csNormal',
    'cardSearchAutoOn', 'cardSearchPct', 'cardSearchCoolMin',
    'rnOn', 'rnProb', 'rnTipOn', 'rnTipProb', 'pokeProb', 'stickerProb', 'imageProb',
    'voiceProb', 'emojiProb', 'kaoProb', 'bigEmojiProb', 'bigEmojiMode', 'kaomojiProb', 'quoteProb', 'quoteSelfProb', 'rcProb', 'rcRefix',
    'stkLikePct', 'quoteLetterPct', 'mentionChatPct', 'msgDelete',
    'askBackPct', 'askEchoPct', 'askChatPct', 'askSurveyPct', 'askRefusePct',
    'letterMode', 'tsOn', 'tsMin', 'tsMax', 'heroFade',
    /* TA 陪你解压的两枚概率（2026-12-05）：与 askBackPct 那一族同一待遇——
       这一位没单独调过就从全局默认起算。 */
    'calmStepPct', 'calmFogPct', 'invitePct',
    /* TA 打雪仗的准头（2026-12-16）：性格参数，按人各记。 */
    'taAim',
    /* 小游戏难度（2026-12-23）：打雪仗／吹泡泡各一档，按人各记。 */
    'fightDiff', 'bubDiff',
    /* TA 吹泡泡（2026-12-05）：开关与概率都按人各记。 */
    'taBubOn', 'taBubPct',
    /* 平时玩具的频率、出现概率与「TA 折纸飞机」开关（2026-12-06／12-18）：同样按人各记。 */
    'bubGapMin', 'bubPct', 'taPaperOn', 'paperGapMin', 'paperPct',
    /* 日程自动更新与 TA 抽字符的频率/概率（2026-12-18）：也按人各记。 */
    'dlGapMin', 'dlGapMax', 'dlPushPct', 'dlForm', 'glyphGapMin', 'glyphGapMax', 'glyphDaily', 'glyphDecoPct',
    /* 爱心/烟花（2026-12-07，js/sparks.js）与撒星星/飘花瓣/飞吻（2026-12-24）：
       开关、间隔与概率都按人各记。 */
    'heartTaOn', 'heartGapMin', 'heartPct', 'fireTaOn', 'fireGapMin', 'firePct',
    'starTaOn', 'starGapMin', 'starPct', 'petalTaOn', 'petalGapMin', 'petalPct', 'kissTaOn', 'kissGapMin', 'kissPct',
    /* TA 揉你的精神体（2026-12-07，js/ta-rua.js）：同样按人各记。 */
    'taRuaOn', 'ruaGapMin', 'ruaPct',
    /* TA 自动换状态（2026-12-15）：间隔区间与播到聊天概率，按人各记。 */
    'statusGapMin', 'statusGapMax', 'statusPushPct'];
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
  /* 抽取冷却（2026-12-08，用户：「关于圈起来的功能的全部类似机制功能，
     需要设置可以取消 10 分钟冷却……更改为无冷却」；2026-12-24 起出厂默认
     改成 0＝无冷却，回复设置里仍可手填分钟）：
     字卡抽屉四屉／表情包【想收到】三类／商场与外卖的「现在正合适」共用
     settings.drawCoolMin（分钟，0＝不冷却）。面板里的「还剩几秒／能不能再抽」
     全走这一处，别各自去读 CD_DRAW_COOL 那一族常量——那些只留作出厂值
     （现在出厂是 0）。 */
  XZ.DRAW_COOL_DEFAULT_MIN = 0;
  XZ.drawCoolMin = function () {
    var s = XZ.data && XZ.data.settings;
    var v = s ? s.drawCoolMin : null;
    if (v == null || v === '' || !isFinite(Number(v))) return XZ.DRAW_COOL_DEFAULT_MIN;
    return Math.max(0, Math.min(1440, Math.round(Number(v))));
  };
  XZ.drawCoolMs = function () { return XZ.drawCoolMin() * 60000; };
  /* 冷却倒计时的一只轻钟（2026-12-08）：四个货架（字卡抽屉／想收到／
     商场／外卖）的脚注与「能不能再抽」原来是 paint 那一刻算死的——面板开着
     不动，倒计时不动、到点了模式钮也不长出来。现在谁画完谁挂一只：
       opts.alive()  面板还在不在（收起/离页回 false，钟自己收，不留跑空的 interval）
       opts.left()   还剩多少毫秒
       opts.foot()   脚注那句 <span>（空态没有，就只等到点重画）
       opts.say(ms)  「几分几秒」的写法（各面板自己那一份）
       opts.onZero() 到点这一拍做什么（重画那一屏，把按钮长出来）
     返回 stop()。⚠ 只做「文字往下走＋到点喊一声」，别在这一秒一拍里整块重画；
     一秒一次 innerHTML 会打断选中与滚动。 */
  XZ.coolClock = function (opts) {
    var t = 0;
    function stop() { if (t) { clearInterval(t); t = 0; } }
    if (!opts || typeof opts.left !== 'function' || opts.left() <= 0) return stop;
    function tick() {
      if (!opts.alive || !opts.alive()) { stop(); return; }
      var left = opts.left();
      if (left <= 0) {
        stop();
        if (opts.onZero) opts.onZero();
        return;
      }
      var foot = opts.foot ? opts.foot() : null;
      if (foot) {
        var base = String(foot.textContent || '').replace(/ · [^·]*后能再抽$/, '');
        foot.textContent = base + ' · ' + (opts.say ? opts.say(left) : '') + '后能再抽';
      }
    }
    t = setInterval(tick, 1000);
    return stop;
  };
  XZ.settingPatch = function (cid, key, patch) {
    cid = cid || XZ.contactId();
    XZ.data.settings.byCid = XZ.data.settings.byCid || {};
    XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {};
    XZ.data.settings.byCid[cid][key] = Object.assign({}, XZ.data.settings[key] || {}, XZ.data.settings.byCid[cid][key] || {}, patch || {});
  };

  /* ---------- 第二库：存档年轮（2026-12-02）----------
     主档在 localStorage、快照在主 IndexedDB；这两处可能被同一台浏览器一起清。
     再把**最近 10 个不同版本**放进另一只 IndexedDB 数据库（xuzika-backups）：
     它与主库不是同一份存储，主库被清/写坏时还能从这里捞。仍会随「清除站点数据」
     一起没，所以它不是「绝对不会丢」，只是把误清主档这一类事故多接住一次。
     自动写只在内容真的变了、主档已写成时发生；页内 60 秒一拍，关页/切后台补一次。 */
  var VAULT_N = 10, vaultDb = null, vaultBusy = false, vaultAt = 0, vaultLast = '';
  var vaultKey = function (t) { return 'v' + t; };
  function vault() {
    if (vaultDb) return Promise.resolve(vaultDb);
    return new Promise(function (res, rej) {
      var r;
      try { r = indexedDB.open('xuzika-backups', 1); } catch (e) { rej(e); return; }
      r.onupgradeneeded = function () {
        if (!r.result.objectStoreNames.contains('archive')) r.result.createObjectStore('archive');
      };
      r.onsuccess = function () { vaultDb = r.result; res(vaultDb); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function vaultList() {
    return vault().then(function (d) {
      return new Promise(function (res, rej) {
        var out = [], tx = d.transaction('archive', 'readonly');
        var q = tx.objectStore('archive').openCursor();
        q.onsuccess = function () {
          var cur = q.result;
          if (!cur) return;
          var o = null;
          /* 2026-12-08 起年轮直接存对象（不再包一层 JSON 字符串）；老记录仍是串，两种都认。 */
          try { o = (typeof cur.value === 'string') ? JSON.parse(cur.value) : cur.value; } catch (e) {}
          /* weight（2026-12-04）：这一份年轮里有多少真账。空档也会进年轮（vaultRun 不筛），
             新装／清空过的用户主档本来就是空的——checkSnap 靠这一枚把「空档」与「真丢」
             分开，别拿「主存档和最近快照都没了」去吓一个还没聊过天的人。
             新记录在 vaultPut 里顺手存了 w（那一步本来就要 JSON.parse 一次）；
             老记录没这一格才当场解一遍——最多十条，只在「主档是空的」这一支才走。 */
          var wt = 0;
          if (o && o.raw) wt = typeof o.w === 'number' ? o.w : weightOfRaw(o.raw);
          if (o && o.raw) out.push({ key: cur.key, t: o.t, rev: o.rev, savedAt: o.savedAt, bytes: o.raw.length, weight: wt });
          cur.continue();
        };
        q.onerror = function () { rej(q.error); };
        tx.oncomplete = function () { res(out.sort(function (a, b) { return b.t - a.t; })); };
      });
    });
  }
  function vaultPut(raw, t) {
    return vault().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('archive', 'readwrite'), store = tx.objectStore('archive');
        var rev = 0, at = 0, w = 0;
        try { var parsed = JSON.parse(raw); rev = revOf(parsed); at = savedAtOf(parsed); w = archiveWeight(parsed); } catch (e) {}
        /* 直接存对象（2026-12-08）：raw 已经是整份 JSON 串，再包一层会把它整份转义一遍。
           IDB 结构化克隆更省，读口已兼容「串/对象」两种。 */
        store.put({ t: t, rev: rev, savedAt: at, w: w, raw: raw }, vaultKey(t));
        tx.oncomplete = function () { res(); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function vaultTrim(keepKey) {
    return vaultList().then(function (list) {
      var dead = list.slice(VAULT_N - 1).filter(function (o) { return o.key !== keepKey; }).map(function (o) { return o.key; });
      if (!dead.length) return;
      return vault().then(function (d) {
        return new Promise(function (res, rej) {
          var tx = d.transaction('archive', 'readwrite'), store = tx.objectStore('archive');
          dead.forEach(function (k) { store.delete(k); });
          tx.oncomplete = function () { res(); };
          tx.onerror = function () { rej(tx.error); };
        });
      });
    });
  }
  function vaultRun(raw) {
    if (vaultBusy) return;
    var now = Date.now();
    if (now - vaultAt < 60000 || raw === vaultLast) return;
    vaultBusy = true;
    var t = now;
    Promise.resolve(vaultPut(raw, t)).then(function () {
      vaultAt = t; vaultLast = raw;
      return vaultTrim(vaultKey(t));
    }).catch(function () {}).then(function () { vaultBusy = false; });
  }
  XZ.vaultSave = function () {
    if (!XZ.data) return Promise.resolve(false);
    var raw = serializeData();
    if (!raw) return Promise.resolve(false);
    vaultBusy = true;
    return Promise.resolve(vaultPut(raw, Date.now())).then(function () {
      var t = Date.now(); vaultAt = t; vaultLast = raw;
      return vaultTrim(vaultKey(t)).then(function () { return vaultList(); }).then(function (l) { return { ok: true, count: l.length }; });
    }).catch(function (e) {
      return { ok: false, error: e && e.message };
    }).then(function (r) { vaultBusy = false; return r; });
  };
  XZ.vaultList = function () {
    return vaultList().then(function (list) {
      /* 列表只报数；坏条目不挡其它好条目，真写不进去时这里也不会假装有。 */
      return list;
    });
  };
  XZ.vaultClear = function () {
    return vault().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('archive', 'readwrite');
        tx.objectStore('archive').clear();
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  };
  XZ.vaultRestore = function (key) {
    if (!key) return Promise.resolve(false);
    return vault().then(function (d) {
      return new Promise(function (res, rej) {
        var q = d.transaction('archive', 'readonly').objectStore('archive').get(key);
        q.onsuccess = function () {
          var o = null;
          try { o = (typeof q.result === 'string') ? JSON.parse(q.result) : q.result; } catch (e) {}
          if (!o || !o.raw) return res(false);
          var check = null;
          try { check = JSON.parse(o.raw); } catch (e) {}
          if (!check || typeof check !== 'object') return res(false);
          /* 先留当前活档，再恢复；恢复失败也不至于把现在这份吞掉。 */
          var current = readStoredRaw();
          if (current) quarantineBad(current);
          XZ.cancelSave();
          /* 正本进 IDB（回读核对通过才认），小档同时补一份镜像——老版本与量具读镜像。
             IDB 也写不进就退回老路：小档写镜像，写成就认。 */
          var mirrored = false;
          if (o.raw.length <= MIRROR_MAX) {
            try { localStorage.setItem(KEY, o.raw); mirrored = true; lastRaw = o.raw; } catch (e) {}
          }
          var put = archReady() ? XZ.archPut(o.raw, 1, Date.now()) : Promise.resolve({ ok: false });
          Promise.resolve(put).then(function (r) {
            if (r && r.ok) writeMeta(r.rev || 1, Date.now(), o.raw.length, mirrored ? 1 : 0);
            res(!!(r && r.ok) || mirrored);
          }, function () { res(mirrored); });
        };
        q.onerror = function () { rej(q.error); };
      });
    });
  };

  /* ---------- 存档快照（2026-12-01）----------
     主档只住 localStorage 一只键（KEY）：浏览器清站点数据、清理软件扫一遍，
     唯一的档就没了（2026-12-01 用户实报「重开网页数据全没了」）。落盘成功时
     顺手把主档串滚一份进 IndexedDB：a/b/c 三槽轮转、至多 5 分钟一拍——
     快照最多比主档旧 5 分钟。键用 xzsnap- 前缀（孤儿豁免清单 IDB_PINNED 里登记）；
     「清除全部数据」的 idbClear 连快照一起收——想清就是真清，别留尾巴。
     开局读不到主档时 checkSnap() 挑最新一份派 xz:snap-found，壳层问一句、
     点头才写回（XZ.snapRestore），绝不静默覆盖。 */
  var SNAP_KEYS = ['xzsnap-a', 'xzsnap-b', 'xzsnap-c'];
  /* 自动快照从 5 分钟一拍收到 15 秒（2026-12-02）：主档每落一次都值得留一份，
     真正写盘只写「和上一份不同」的内容；用户一直不动时不重复写。
     三槽仍只留最近三份，不随消息条数无限长。 */
  var SNAP_GAP = 15 * 1000;
  var snapAt = 0, snapI = -1, snapFound = null, snapChecked = false, snapOffer = false;
  var snapLastRaw = '', snapBusy = false, snapBad = false, snapLastErr = '', snapQueued = '';
  /* 主档缺失只在 load 那一刻认定（2026-12-01）：boot 启动就会把出厂空档写回主档键，
     事后重读 localStorage 永远「存在」，兜底永远不触发。所以 load 读不到档时
     在这里记一枚 snapEligible，checkSnap / snapRestore 都认这一枚。 */
  var snapEligible = false;
  /* 开局主档是空的：快照问题问完之前**先别把出厂空档写回主档**（2026-12-01 晚）。
     以前 boot 第一拍 XZ.save() 就把空档落成主档键，于是「主档在」这件事当场成立——
     哪怕用户没看见快照提示、或者手一滑关掉，下一局打开主档已经是一份正常的空档，
     快照永远没机会用上，那次丢档就**永久**了。现在按住这一拍：empty 状态下不写主档，
     答案（恢复 / 不要）下来才放行；没答就关掉，下一局开局还是空的，照样再问一次。
     ⚠ 只按「出厂空档」这一种：用户已经开始产生内容（weight>0）就照常落盘，
     不然等于拿「还没回答」当理由吞掉他刚打的字。 */
  var snapHold = false;
  /* snapHold 按住期间 persist 被拦时补的那发重试钟（1 秒一拍，放行即写）。
     只服务 snapHold 这一个会自解的闸；holdWrite（配额满）不重试，别空转。 */
  var shRetryT = null;
  /* 主档写过、但快照还没跟着滚（5 分钟那道闸挡着的）＝snapDirty。
     切后台/关页时只要它是 true 就补一份——用户刚设置好的东西不该等下一拍才进快照。 */
  var snapDirty = false;
  /* 主档序列化：pics 与老全局桶先摘出去（同步窗口内没人读），写完原样放回。
     落盘与快照共用这一份，别让两边的「摘哪儿」慢慢跑偏。 */
  function serializeData() {
    var d = XZ.data;
    var pics = (d.profile && d.profile.pics) ? d.profile.pics : null;
    if (pics) { try { d.profile.pics = undefined; } catch (e) {} }
    /* 老全局桶只用于迁移；运行时真值在按人分桶，别把同一份内容再序列化一份。 */
    var oldXinxun = d.xinxun, oldDaily = d.daily, oldDailyLog = d.dailyLog;
    try { d.xinxun = undefined; d.daily = undefined; d.dailyLog = undefined; } catch (e) {}
    var rawJson = null;
    try { rawJson = JSON.stringify(d); } catch (e) { rawJson = null; }
    d.xinxun = oldXinxun; d.daily = oldDaily; d.dailyLog = oldDailyLog;
    if (pics) d.profile.pics = pics;
    return rawJson;
  }
  /* 快照写成才认账（2026-12-02）：以前 idbSet 一调用就把 dirty 清掉，
     IndexedDB 真写失败时面板还说「已备份」。现在串行写、核对回读，
     成功才清 dirty／换槽；失败保留 dirty 与错误，设置页看得见。 */
  function snapWrite(rawJson) {
    if (rawJson === snapLastRaw && !snapDirty) return true;
    if (snapBusy) { snapQueued = rawJson; return true; }
    var slot = (snapI + 1) % SNAP_KEYS.length;
    var at = Date.now();
    snapBusy = true;
    var done = false;
    function finish(ok, err) {
      if (done) return;
      done = true; snapBusy = false;
      if (ok) {
        snapAt = at; snapI = slot; snapLastRaw = rawJson; snapDirty = false;
        snapBad = false; snapLastErr = '';
        /* 写在路上又来了一版：成功这一份落定后接着写最新那份，不丢最后一次。
           ⚠ 排队那份与刚落定这份**一样**时，也必须把队列清掉：
           以前只清「不一样」的那支，同一份留在队列里，等下一次写别的档时又被当成
           「更新的那份」写回去——实测出现过「刚写进新字卡，1ms 后又被一份空档盖掉」。 */
        if (snapQueued) {
          var next = snapQueued; snapQueued = '';
          if (next !== rawJson) snapWrite(next);
        }
        /* 快照写成功后再检查主档有没有被另一页抢先改掉。
           刚才这份可能已经旧了：以盘上为准再滚一份，不让三槽只留旧账。 */
        try {
          var diskNow = readStoredRaw();
          if (diskNow && diskNow !== lastRaw) XZ.adoptStored();
        } catch (e) {}
      } else {
        snapBad = true; snapLastErr = err || '写不进本机快照';
        /* 失败也留一份「还能不能恢复」的实情，让壳层提示，不再装作成功。 */
        try { document.dispatchEvent(new CustomEvent('xz:snap-bad', { detail: { error: snapLastErr } })); } catch (e) {}
      }
    }
    try {
      /* 直接存对象（2026-12-08）：省掉把整份 raw 再转义一遍；读口兼容老串。 */
      Promise.resolve(XZ.idbSet(SNAP_KEYS[slot], { t: at, raw: rawJson })).then(function () {
        return XZ.idbGet(SNAP_KEYS[slot]);
      }).then(function (v) {
        var got = null;
        try { got = (typeof v === 'string') ? JSON.parse(v) : v; } catch (e) {}
        finish(!!(got && got.t === at && got.raw === rawJson), '快照回读不一致');
      }, function (err) { finish(false, err && err.message); });
    } catch (e) { finish(false, e && e.message); }
    return true;
  }
  function snapshotRun(rawJson) {
    var now = Date.now();
    if (now - snapAt < SNAP_GAP) return;
    snapWrite(rawJson);
  }
  /* 立刻滚一份快照（不过间隔那道闸）：切后台、关页、字卡库改完这些时刻用。
     返回的是「已受理」，真正成功与否看 snapStatus / xz:snap-bad。 */
  XZ.snapSave = function (force) {
    if (!XZ.data || !XZ.idbSet) return false;
    /* 刚落过盘就直接复用那一份正本；内存里有新改动时会回落整份序列化。 */
    var rawJson = reusableRaw() || serializeData();
    if (!rawJson) return false;
    if (rawJson !== snapLastRaw || force) snapDirty = true;
    if (force) snapLastRaw = '';
    return snapWrite(rawJson);
  };
  XZ.snapStatus = function () {
    return {
      at: snapAt, slot: SNAP_KEYS[snapI] || '', dirty: snapDirty,
      bad: snapBad, error: snapLastErr, busy: snapBusy
    };
  };
  /* 改完字卡这类「一串连续写」别每次都落 IDB：攒 10 秒再滚一份。 */
  var snapSoonT = null;
  XZ.snapSoon = function (ms) {
    if (snapSoonT) clearTimeout(snapSoonT);
    snapSoonT = setTimeout(function () {
      snapSoonT = null;
      try { XZ.snapSave(); } catch (e) {}
    }, ms || 10000);
  };
  XZ.snapDirty = function () { return snapDirty; };

  /* 落盘：存不下（配额满、隐私模式禁用 localStorage）时**不能再装作存好了**。
     以前 catch 里什么都不做，结果「上传的背景照当场看着换上了，刷新又回去了」——
     用户只会觉得上传没生效。现在记一枚 saveBad，flush 把成败交回调用方，
     换图那几处据此弹一句话（别让人第二天才发现丢了）。 */
  var saveT = null, saveBad = false, saveAt = 0, saveBadNotified = false;
  /* 落盘再让一拍（2026-12-08 用户：「安卓和 iOS 使用流畅度还能怎么优化」）：
     persist() 里那一下 JSON.stringify 是整棵数据的同步活——2 万条消息时 ~300ms。
     它原来就挂在 XZ.save() 的 120ms 尾随钟上：发完消息、气泡正入场的那一拍，
     主线程被它按住，读作「打字/发送偶尔一顿」。
     现在**基准类**落盘（save 的尾随钟）再往后放一拍：
       · 有 requestIdleCallback 就等浏览器空闲，最多等 idleWait() 毫秒（大档给得长些）；
       · 没有（Safari 老版本）就先过一帧、再落宏任务——至少不压在点按/入场动画那一拍。
     ⚠ 显式落盘（flush / flushWait / 导入 / 清空 / 切后台 / pagehide）仍走**同步**
       persist()，一个字节都不许延后——那是「账还没落就换页」的那条路。
     ⚠ savePending() 必须把「排着的那一拍」也算上，否则 pagehide 看见「没有待写」
       就直接不写，用户刚发的一句会丢在离场里。
     ⚠ persistSlow 是上一次真正落盘的整体耗时（含序列化与写库）：大档据此把节流
       与空闲等待都拉长，别让小档的节奏被大档拖成一样的。 */
  var idleTok = 0, idlePending = false, persistSlow = 0;
  var rIC = (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function')
    ? window.requestIdleCallback.bind(window) : null;
  function persistTimed() {
    var perf = (typeof window !== 'undefined' && window.performance && window.performance.now)
      ? window.performance : null;
    var t0 = perf ? perf.now() : Date.now();
    try { return persist(); }
    finally { persistSlow = (perf ? perf.now() : Date.now()) - t0; }
  }
  function idleWait() { return persistSlow > 60 ? 800 : 250; }
  function schedulePersist() {
    var tok = ++idleTok;
    idlePending = true;
    var fallbackT = 0;
    function run() {
      if (tok !== idleTok) return;   /* 后面又拍过一下：这一拍作废，交给新的那拍 */
      idlePending = false;
      if (fallbackT) { try { clearTimeout(fallbackT); } catch (e) {} fallbackT = 0; }
      persistTimed();
    }
    /* 兜底钟（别省）：requestIdleCallback 在后台标签/部分 WebView 里根本不跑，
       只等空闲就等于「切走后这一笔永远不落」。1.2 秒是上限，不是常态。 */
    fallbackT = setTimeout(run, 1200);
    if (rIC) {
      try { rIC(run, { timeout: idleWait() }); return; } catch (e) { /* 个别内核参数挑食：落到下面 */ }
    }
    var raf = (typeof window !== 'undefined' && window.requestAnimationFrame)
      ? window.requestAnimationFrame.bind(window) : function (f) { return setTimeout(f, 16); };
    raf(function () { setTimeout(run, 0); });
  }
  function cancelIdlePersist() { idleTok++; idlePending = false; }
  /* 这一拍异步正本的 promise（没有 IDB 写入时为 null）。flushWait 用它等落定。 */
  var lastArchP = null;
  /* 最近一次真正序列化出来的正本（2026-12-08）：年轮与快照要用同一份数据时直接复用，
     别再整份 JSON.stringify 一遍——2 万条聊天时一次是 ~500ms（4× 节流）。
     只在「这一拍确实落过盘、且之后没有任何 save()」时才算数：
       editSeq 每调一次 XZ.save() 就 +1，persist 序列化那一刻记下当前值；
       两者相等＝内存里没有还没写下去的改动。再核一次 rev（别的页认领过就会变）。 */
  var editSeq = 0, lastPersistSeq = -1, lastPersistRev = -1, lastPersistRaw = '';
  function reusableRaw() {
    if (!lastPersistRaw) return '';
    if (lastPersistSeq !== editSeq) return '';
    if (!XZ.data || revOf(XZ.data) !== lastPersistRev) return '';
    if (XZ.savePending && XZ.savePending()) return '';
    return lastPersistRaw;
  }
  function persist() {
    /* TEMP 探针计数器（排查完删） */
    var _C = function (k) { try { if (window.__xzC) window.__xzC[k] = (window.__xzC[k] || 0) + 1; } catch (e) {} };
    _C('p');
    lastArchP = null;
        var d = XZ.data;
    /* 读不出来的旧档还躺在主档里、又抄不出留底（配额满）：这一局一个字都不许写，
       否则唯一一份（哪怕坏了）就被出厂空档顶掉。派一次事件让人知道。 */
    if (holdWrite) {
      if (!holdNotified) {
        holdNotified = true;
        try { document.dispatchEvent(new CustomEvent('xz:store-full')); } catch (e) {}
      }
      return false;
    }
    if (!d) return false;
    /* 写前一眼（2026-12-01）：主档在我们上次认账之后被别的页改过——先判谁新。
       ① 盘上那份 rev 比本页大（或被冻结的旧页根本没收到 storage 事件、rev 停在旧数）
          ⇒ 认别人的档，绝不拿自己的旧内存盖回去；
       ② rev 判不出来（老档）时退回老办法：本页内存是空的、盘上有内容 ⇒ 也认领。
       手机浏览器会漏掉 storage 事件，只有这道闸兜得住「设置好字卡后一切回初始」。 */
    var diskRaw = readStoredRaw();
    if (typeof diskRaw === 'string' && diskRaw && diskRaw !== lastRaw) {
      _C('g');
      var diskObj = null;
      try { diskObj = JSON.parse(diskRaw); } catch (e) { diskObj = null; }
      if (!diskObj || typeof diskObj !== 'object') {
        /* 主档在本次会话中途被写坏（不是 load 那一拍）：先留底，抄不进去就不许盖。 */
        if (!quarantineBad(diskRaw)) { holdWrite = true; return false; }
        lastRaw = diskRaw;   /* 坏档已留底，这一份不再反复触发留底 */
      } else if (diskIsNewer(diskObj, d)) {
        _C('dn');
        /* 双页写撞车（2026-12-03）：以前认领完直接 return，本页挂起的未落盘改动
           （美化！）被整份洗掉——浮窗页在旁边回话时，主页 12 次美化编辑只活 3 次。
           现在先三方合并：本页挂起的增量保住，合并完照常往下落盘（rev 在下面照抬）。 */
        if (!mergeTakeMirror(diskObj, diskRaw)) { _C('mn');
          if (XZ.adoptStored()) { _C('as'); return true; }   /* 没有合并基准：退回整份认领的老路 */
        } else _C('mm');
      } else if (archiveWeight(d) === 0 && archiveWeight(diskObj) > 0) {
        if (XZ.adoptStored()) return true;
      }
    } else if (!diskRaw) {
      /* 大档（镜像已经摘掉）：盘上的刻度看 META_KEY——它只在 IDB 回读核对通过后才写，
         所以它比本页新就是「别人有一份更晚的账」。 */
      var dm = readMeta();
      if (dm) {
        var dmRev = +dm.rev || 0, dmAt = +dm.savedAt || 0;
        if (dmRev > revOf(d) || (dmRev === revOf(d) && dmAt > savedAtOf(d))) {
          if (XZ.adoptStored()) return true;
        } else if (archiveWeight(d) === 0 && (+dm.bytes || 0) > 0) {
          if (XZ.adoptStored()) return true;
        }
      }
    }
    /* 开局主档是空的、快照问题还没答：出厂空档先别写回主档（见 snapHold 注释）。
       用户自己已经攒出内容（weight>0）就照常落盘，不拿「还没答」吞他刚打的字。
       ⚠ 这拍如果是防抖钟叫来的（saveT 已被钟回调清掉），直接 return 等于把账
       静静留在内存、谁也不会再叫 persist——用户在这 8 秒窗里改的东西（美化！）
       关页即丢（2026-12-03 [S2] 开机窗那一课）。snapHold 最迟 8 秒自解（load
       里的兜底钟），这里 1 秒一拍补叫 XZ.save，放行后头一拍就把账送下去。 */
    if (snapHold && archiveWeight(d) === 0) {
      _C('shh');
      if (!saveT && !shRetryT) {
        shRetryT = setTimeout(function () {
          shRetryT = null;
          try { XZ.save(); } catch (e) {}
        }, 1000);
      }
      return false;
    }
    /* 有人刚点过「清除全部数据」（另一页留下的墓碑）：本页内存比墓碑旧就别写回去，
       否则那份旧账会把清空当场撤销（2026-12-01 晚）。墓碑过期不认（5 分钟）。 */
    var wt = wipedAt();
    if (wt && Date.now() - wt < 5 * 60 * 1000 && savedAtOf(d) > 0 && wt >= savedAtOf(d)) { _C('tomb'); return false; }
    var pics = (d.profile && d.profile.pics) ? d.profile.pics : null;
    var okPics = true, okMain = true, mirrorWritten = false;
    /* pics 键先写：写不成（配额满）就别动主档——旧档还是完整的一份，
       这时候把主档盖掉等于亲手把唯一一份背景照销毁。 */
    if (picsDirty) {
      try { localStorage.setItem(PKEY, JSON.stringify(pics || {})); picsDirty = false; _C('pw'); }
      catch (e) { _C('pwf'); okPics = false; }
    }
    if (okPics) {
      /* 写次序号（2026-12-01 晚）：先在本页内存里 +1 再序列化，写成了才算数；
         写不成要还原，别让 rev 虚涨——涨了就会被别的页当成「比它新」去认领。 */
      var prevRev = revOf(d), prevAt = savedAtOf(d);
      d.rev = prevRev + 1;
      d.savedAt = Date.now();
      var rawJson = serializeData();
      if (!rawJson) { _C('sf'); d.rev = prevRev; d.savedAt = prevAt; okMain = false; }
      else {
        /* 这一份就是当前数据的正本：年轮/快照随后要同一份时直接复用，不重复序列化。 */
        lastPersistRaw = rawJson; lastPersistRev = d.rev; lastPersistSeq = editSeq;
        /* ① 镜像（小档才写）：老版本、36 支量具、回退都读它。
           大档（超过 MIRROR_MAX）不碰——那 ~10MB 的桶本来就塞不下，硬写只会白等一次异常。 */
        if (mirrorFits(rawJson)) {
          try { localStorage.setItem(KEY, rawJson); lastRaw = rawJson; mirrorWritten = true; snapDirty = true; _C('w'); }
          catch (e) { _C('wf'); mirrorOk = false; }   /* 桶被内联图挤满：这一局不再硬试镜像 */
        } else _C('wskip');
        /* ② 正本：写 IndexedDB（异步、串行、latest-wins）。成功且回读核对通过才写刻度。 */
        var archQueued = false;
        if (archReady()) {
          var putRev = d.rev, putAt = d.savedAt;
          archQueued = true;
          lastArchP = XZ.archPut(rawJson, putRev, putAt).then(function (r) {
            if (!r || !r.ok) { archWriteFailed(r && r.error, mirrorWritten); return r; }
            if (r.superseded) return r;   /* 后面那份会自己收尾 */
            archLanded(putRev, putAt, rawJson, mirrorWritten);
            return r;
          }, function (e) {
            archWriteFailed((e && e.message) || '存档写不进去', mirrorWritten);
            return { ok: false, error: (e && e.message) || '' };
          });
        }
        okMain = mirrorWritten || archQueued;
        if (!okMain) { d.rev = prevRev; d.savedAt = prevAt; }
        else {
          writeBoot(d);
          /* 快照/年轮吃完整 raw：镜像写成的那拍当场滚；
             大档等 IDB 回读核对通过后由 archLanded 滚（别在写不进去时火上浇油）。 */
          if (mirrorWritten) { snapshotRun(rawJson); vaultRun(rawJson); }
        }
        if (!okMain) {
          /* 哪儿都写不进去也不能只留在内存：IDB 还可能写得进去，先抢救一份。 */
          try { XZ.snapSave(true); } catch (e) {}
        }
      }
    }
    var wasBad = saveBad;
    if (!(okMain && okPics)) saveBad = true;
    else if (mirrorWritten) saveBad = false;   /* 同步路径：镜像落定即好；只有 IDB 排队时等 archLanded */
    /* 存不下时不能再装作没事（2026-11-30）：信件改成一封不删之后，主档可能真的写不进去。
       只在「由好变坏」那一拍派一次 xz:store-full——
       每 120ms 的防抖落盘不能每次都吵一句。恢复了就解锁，下次还能再报。
       （2026-12-02 起壳层不再把这条渲染成 toast，真相在「查看存储」。） */
    if (saveBad && !wasBad && !saveBadNotified) {
      saveBadNotified = true;
      try { document.dispatchEvent(new CustomEvent('xz:store-full')); } catch (e) {}
    }
    if (!saveBad) saveBadNotified = false;
    return okMain && okPics;
  }

  /* 正本回读核对通过之后（2026-12-02）：
     ① 写刻度（别的页据此认领；跨页只认「已经落到 IDB 的那一份」）；
     ② 档已经大过镜像上限 / 这一局镜像写不进去 → 镜像留着只会占着那 10MB 的桶，
        先补一份年轮（老版本回退的唯一退路），再摘掉；
     ③ 快照与年轮吃完整 raw，在这拍滚一份。 */
  function archLanded(rev, savedAt, rawJson, snapDone) {
    archBaseRaw = rawJson;   /* 本页在正本上的最新底账：下次认领拿它当合并基准 */
    saveBad = false;
    saveBadNotified = false;
    archErr = '';
    snapDirty = true;
    var big = rawJson.length > MIRROR_MAX;
    if (big || !mirrorOk) {
      if (readStoredRaw()) {
        try { vaultPut(rawJson, Date.now()); } catch (e) {}
        mirrorDrop();
      }
      writeMeta(rev, savedAt, rawJson.length, 0);
    } else {
      writeMeta(rev, savedAt, rawJson.length, 1);
    }
    /* 镜像写成的那一拍已经滚过快照/年轮了（snapDone）：这里别再滚一遍——
       IDB 回读可能比后面那次落盘更晚，拿旧 raw 再滚一次会把新的一份盖回旧账。 */
    if (!snapDone) { snapshotRun(rawJson); vaultRun(rawJson); }
  }
  function archWriteFailed(err, mirrorWritten) {
    archErr = String(err || '存档写不进去');
    /* 这一拍镜像写成了就不算失败（老路径照旧兜着）。
       ⚠ 别拿「盘上还有一只镜像键」判活：那可能是上一拍的旧档，这一拍并没有写进去。 */
    if (mirrorWritten) return;
    var wasBad = saveBad;
    saveBad = true;
    if (!wasBad && !saveBadNotified) {
      saveBadNotified = true;
      try { document.dispatchEvent(new CustomEvent('xz:store-full', { detail: { error: archErr } })); } catch (e) {}
    }
  }
  /* 「查看存储」用：正本这一拍写坏了没有、坏在哪。 */
  var archErr = '';
  XZ.archError = function () { return archErr; };
  XZ.saveBad = function () { return saveBad; };
  XZ.save = function () {
    var now = Date.now();
    editSeq++;   /* 内存里可能有新改动：让上一次序列化的缓存失效（见 reusableRaw） */
    /* 滑杆一路拖会把 120ms 尾随钟每次往后推，永远不落盘。记下第一次挂起的
       时刻，等过 600ms 就直接排一次（最多等这么久），这一轮落完再重新起钟。 */
    if (saveT && now - saveAt > 600) {
      clearTimeout(saveT);
      saveT = null; saveAt = 0;
      schedulePersist();
      return;
    }
    if (saveT) clearTimeout(saveT);
    else saveAt = now;
    /* 大档（上一次落盘 > 60ms）把尾随钟拉长：2 万条时每 120ms 排一次整份序列化
       等于一直在忙，拉到 320ms 手感更稳。小档仍按 120ms。 */
    var gap = persistSlow > 60 ? 320 : 120;
    saveT = setTimeout(function () {
      saveT = null; saveAt = 0;
      schedulePersist();
    }, gap);
  };
  /* 撤掉待写钟（2026-12-01 修）：原来写成「先 saveT=null 再 clearTimeout(saveT)」，
     clearTimeout(null) 什么也不做——flush 之后 120ms 还会再整份写一次（rev 白涨一格），
     cancelSave 也没真拦住，导入/清空后旧钟照样可能把旧内存写回去。先留着句柄再清。 */
  function dropSaveT() {
    var t = saveT;
    saveT = null; saveAt = 0;
    if (t) { try { clearTimeout(t); } catch (e) {} }
    /* 排着的空闲那一拍一起作废：flush 会当场同步写一份，别让它再写一遍。 */
    cancelIdlePersist();
  }
  XZ.flush = function () {
    dropSaveT();
    return persist();
  };
  /* 等**这一拍**真正落定再回（lang.js 繁→简要等正本进 IDB 再 reload：
     大档没有镜像，不等就会在异步写入完成前把文档换掉，lang 退回旧值）。
     没有 IDB 写入（小档只落镜像 / 这一拍写不了）时立即回。 */
  XZ.flushWait = function () {
    dropSaveT();
    var ok = persist();
    var p = lastArchP;
    return (p || Promise.resolve(!!ok)).then(function (r) { return r; }, function () { return false; });
  };
  /* 导入/清空会直接替换存储：只取消旧待写，不能先把旧 XZ.data 写回去。 */
  XZ.cancelSave = function () {
    dropSaveT();
  };
  /* 有没有还没落盘的防抖挂着（pagehide 兜底用）：没有就别写——
     离场时无条件 persist 会把别人刚写进 localStorage 的东西盖掉
     （量具注档、外部工具都吃这个亏），闲着没事也别白白全量序列化一遍。
     ⚠ 空闲那一拍（schedulePersist）也要算「挂着」：它已经把 editSeq 抬过，
       盘上还没有这一版——不算就是离场时漏写。 */
  XZ.savePending = function () { return !!saveT || idlePending; };

  /* 每 60 秒补一份年轮（不等人退出）：页面一直开着、系统突然收走时，
     最近一分钟的账还在第二库。页内单枚钟，XZ.vaultStart 幂等。 */
  XZ.vaultStart = function () {
    if (XZ._vaultTimer) return;
    XZ._vaultTimer = setInterval(function () {
      if (!XZ.data || pageHidden()) return;
      try { vaultRun(reusableRaw() || serializeData()); } catch (e) {}
    }, 60000);
  };

  /* ---------- 开局快照兜底（2026-12-01）----------
     load 没读到主档（snapEligible，见 SNAP 段注释）才动手：把三槽快照里最新的一份
     挑出来，派 xz:snap-found 让壳层问一句。主档正常就一拍不碰——快照只救真丢的局面。
     一个页面会话只查一次；快照也没有＝真没了，什么都不发生。 */
  XZ.checkSnap = function () {
    if (snapChecked) return;
    /* 两种局面才问（2026-12-01 晚）：
       ① 开局主档就没了/坏了（snapEligible）；
       ② 主档在，但内容是一份**空档**（weight 0）——上一版可能已经拿空档盖过一次，
          本机快照里还留着真账，这是把那次丢档捞回来的最后机会。
       有内容的主档一拍不碰：快照只救真丢，不拿来冲活档。 */
    var diskEmpty = !!snapEligible || (XZ.data ? archiveWeight(XZ.data) === 0 : false);
    if (!diskEmpty) return;
    snapChecked = true;
    if (!XZ.idbGet) { snapHold = false; return; }
    var chain = Promise.resolve();
    SNAP_KEYS.forEach(function (k) {
      chain = chain.then(function () {
        return XZ.idbGet(k).then(function (v) {
          if (!v) return;
          try {
            /* 快照现在直接存对象（2026-12-08）；老记录是 JSON 串，两种都认。 */
            var o = (typeof v === 'string') ? JSON.parse(v) : v;
            if (o && typeof o.t === 'number' && isFinite(o.t) &&
                typeof o.raw === 'string' && o.raw) {
              var sd = null;
              try { sd = JSON.parse(o.raw); } catch (e2) { sd = null; }
              /* 快照本身也得有内容：空快照救不了任何人，别拿它当「找到备份」。 */
              if (sd && typeof sd.ver === 'number' && archiveWeight(sd) > 0 &&
                  (!snapFound || o.t > snapFound.t)) snapFound = o;
            }
          } catch (e) {}
        }, function () {});
      });
    });
    chain.then(function () {
      /* 主档空、第一库也没快照：再问第二库年轮（主档和三槽可能一起被清）。
         这里只提示，不自动覆盖；壳层让用户挑一份再恢复。 */
      if (!snapFound) {
        if (XZ.vaultList && !snapSkippedAt()) {
          XZ.vaultList().then(function (list) {
            /* 年轮里只有空档＝没什么可救的（2026-12-04）：新装还没聊过天、
               或用户自己把东西清空了（archiveWeight 0），主档「在但是空的」不等于
               「丢了」。旧码只看 list.length，于是这类用户每次开都弹一句
               「主存档和最近快照都没了」——文案不实、还每题必弹（这一支不记 skip）。
               只拿**有内容**的版本去问：真丢档的用户年轮里必有一份有账的。 */
            var real = list.filter(function (x) { return (x && x.weight) > 0; });
            if (!real.length) return;
            try {
              document.dispatchEvent(new CustomEvent('xz:vault-found', { detail: { count: real.length, t: real[0].t } }));
            } catch (e) {}
          }, function () {});
        }
        snapHold = false;
        return;
      }
      var skipped = snapSkippedAt();
      /* 这一份问过了（上次说「不要」时它已经在盘上）就不再问第二遍。 */
      if (skipped && skipped >= snapFound.t) { snapHold = false; return; }
      /* 「主档还在但是空档」这一种最容易变成噪音（空库用户每 5 分钟滚一份新快照）：
         24 小时内只问一次；「主档整个没了」不设这个限——那是真丢，每次开都该提醒。 */
      if (!snapEligible && skipped && Date.now() - skipped < 24 * 3600 * 1000) { snapHold = false; return; }
      snapOffer = true;
      try { document.dispatchEvent(new CustomEvent('xz:snap-found', { detail: { t: snapFound.t } })); } catch (e) {}
    });
  };
  /* 快照问句的答案下来了（恢复或不要）——两路都要放开写闸（2026-12-01 晚）。
     「不要」时顺手记一枚「这份快照问过了」：不然下一局主档是空档、快照还在，
     每开一次都要弹一遍（那是噪音，不是安全）。 */
  var SNAP_SKIP_KEY = 'xz-snap-skip';
  function snapSkippedAt() {
    try {
      var n = parseInt(localStorage.getItem(SNAP_SKIP_KEY) || '0', 10);
      return isFinite(n) && n > 0 ? n : 0;
    } catch (e) { return 0; }
  }
  XZ.snapResolved = function (skipThisSnap) {
    snapHold = false;
    snapOffer = false;
    /* 记「说不要」的时刻（不是快照时刻）：比它旧的快照都算问过；
       「空档档位」另按 24 小时限一次，别让空库用户每滚一份新快照就被问一遍。 */
    if (skipThisSnap) {
      try { localStorage.setItem(SNAP_SKIP_KEY, String(Date.now())); } catch (e) {}
    }
  };
  /* 点头恢复（2026-12-01）：只认这一局问出来的那一份（snapOffer）——
     这时主档键里即便有内容，也只是空档（snapHold 已经按住不自写），
     直接盖掉写回重开。不是这一局的（正常档在跑）一律拒绝，别拿旧快照冲掉活档。 */
  XZ.snapRestore = function () {
    if (!snapFound || !snapOffer) return Promise.resolve(false);
    /* 活档（有内容）在跑＝一律不许冲，哪怕上面那枚标记意外的真 */
    if (XZ.data && archiveWeight(XZ.data) > 0) return Promise.resolve(false);
    var raw = snapFound.raw;
    /* 小档先写镜像（同步，量具与老版本读它）；正本写 IDB 并回读核对，成了才重开。
       两边都写不进才算没恢复成——调用方据此说那句话。 */
    var mirrored = false;
    if (raw.length <= MIRROR_MAX) {
      try { localStorage.setItem(KEY, raw); lastRaw = raw; mirrored = true; } catch (e) {}
    }
    var put = archReady() ? XZ.archPut(raw, 1, Date.now()) : Promise.resolve({ ok: false });
    return Promise.resolve(put).then(function (r) {
      if (r && r.ok) writeMeta(r.rev || 1, Date.now(), raw.length, mirrored ? 1 : 0);
      if (!(r && r.ok) && !mirrored) return false;
      location.reload();
      return true;
    }, function () {
      if (!mirrored) return false;
      location.reload();
      return true;
    });
  };

  /* ---------- 持久存储（2026-12-01）----------
     不申请的话这个站点的数据是「尽力而为」级：浏览器存储一紧张，可以把整个站的
     localStorage/IndexedDB 当缓存清掉，不问一声——同一次数据事故的另一种成因。
     启动申请一次即可，授予与否浏览器说了算（装到主屏幕、常用的站点更容易给）。
     结果记在 XZ.persistGranted（null＝还在问，true/false＝给了没给），
     「查看存储」面板拿它亮状态；给没给变了还会派 xz:persist（目前无人听，留口）。 */
  XZ.persistGranted = null;
  (function () {
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().then(function (ok) {
          XZ.persistGranted = !!ok;
          try { document.dispatchEvent(new CustomEvent('xz:persist')); } catch (e) {}
        }).catch(function () { XZ.persistGranted = false; });
      } else XZ.persistGranted = false;
    } catch (e) { XZ.persistGranted = false; }
  })();

  XZ.touch = function () {
    XZ.save();
    try { document.dispatchEvent(new CustomEvent('xz:data')); } catch (e) {}
  };

  /* ---------- 小游戏本机成绩 / TA 的挑战书（2026-12-16） ----------
     用户口径：「吹泡泡、接纸飞机也各有本机最高分和 TA 的挑战书（「他昨天破了 14 个」）」，
     以及「揉纸团投篮做成 10 球挑战，成绩落在联系人主页的一个小角标里」。
     成绩按设备 + 联系人各记一格（localStorage，不进主档，不随导出走）：
       xz-toy-best:<toy>:<cid>     我的本机最高分（number）
       xz-toy-ta:<toy>:<cid>       TA 的挑战成绩 { score, at }（TA 自己玩出来的 / 首次按这一位的固定起点）
     旧键 xz-bub-best / xz-paper-best 照旧读写（老量具与老档认它们），读侧当兜底。
     TA 的挑战书首次没有记录时按 cid+toy 稳定落一个「昨天」的成绩并记住（同一个联系人每次看到的是同一封），
     之后 TA 在局里真破了纪录会改成今天。 */
  function toyCid(cid) { return cid || (XZ.contactId && XZ.contactId()) || ''; }
  function toyHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Math.abs(h);
  }
  function toyReadNum(key) {
    try { var n = parseInt(localStorage.getItem(key) || '0', 10); return isFinite(n) && n > 0 ? n : 0; }
    catch (e) { return 0; }
  }
  function toyWrite(key, val) { try { localStorage.setItem(key, String(val)); } catch (e) {} }
  var TOY_LEGACY_BEST = { bubbles: 'xz-bub-best', paper: 'xz-paper-best', planes: 'xz-paper-best' };
  XZ.toyBest = function (toy, cid) {
    cid = toyCid(cid);
    var n = toyReadNum('xz-toy-best:' + toy + ':' + cid);
    if (!n && TOY_LEGACY_BEST[toy]) n = toyReadNum(TOY_LEGACY_BEST[toy]);
    return n;
  };
  XZ.toyBestSet = function (toy, cid, score) {
    cid = toyCid(cid);
    score = Math.max(0, Math.round(Number(score) || 0));
    var cur = XZ.toyBest(toy, cid);
    var isNew = score > cur;
    if (isNew) {
      toyWrite('xz-toy-best:' + toy + ':' + cid, score);
      if (TOY_LEGACY_BEST[toy]) toyWrite(TOY_LEGACY_BEST[toy], score);
    }
    return { best: Math.max(cur, score), isNew: isNew };
  };
  /* TA 的挑战成绩：没有就按这一位稳定种一个（分数 8~16 之间，日期落在昨天）；
     真破了纪录时写今天。 */
  var TOY_TA_BASE = { bubbles: 8, planes: 6, paper: 5, basket: 5 };
  XZ.toyTaBest = function (toy, cid) {
    cid = toyCid(cid);
    var key = 'xz-toy-ta:' + toy + ':' + cid, rec = null;
    try { rec = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { rec = null; }
    if (rec && typeof rec === 'object' && isFinite(Number(rec.score)) && Number(rec.score) >= 0 &&
        isFinite(Number(rec.at)) && Number(rec.at) > 0) {
      return { score: Math.round(Number(rec.score)), at: Number(rec.at) };
    }
    var base = TOY_TA_BASE[toy] || 6;
    var seed = { score: base + (toyHash(toy + ':' + cid) % 9), at: Date.now() - 24 * 3600 * 1000 };
    try { localStorage.setItem(key, JSON.stringify(seed)); } catch (e) {}
    return seed;
  };
  XZ.toyTaSet = function (toy, cid, score) {
    cid = toyCid(cid);
    score = Math.max(0, Math.round(Number(score) || 0));
    var cur = XZ.toyTaBest(toy, cid);
    var isNew = score > cur.score;
    if (isNew) {
      cur = { score: score, at: Date.now() };
      try { localStorage.setItem('xz-toy-ta:' + toy + ':' + cid, JSON.stringify(cur)); } catch (e) {}
    }
    return { score: cur.score, at: cur.at, isNew: isNew };
  };
  XZ.toyChallenge = function (toy, cid) {
    var rec = XZ.toyTaBest(toy, cid);
    var w = (XZ.taWordOf ? XZ.taWordOf(toyCid(cid)) : 'TA');
    if (w === 'TA') w = 'TA';
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var a = new Date(rec.at); a.setHours(0, 0, 0, 0);
    var diff = Math.round((d0.getTime() - a.getTime()) / 86400000);
    var when = diff <= 0 ? '今天' : diff === 1 ? '昨天' : diff + ' 天前';
    var lead = w + (w === 'TA' ? ' ' : '') + when;
    if (toy === 'basket') return lead + '投进了 ' + rec.score + ' 球';
    return lead + '破了 ' + rec.score + ' 个';
  };
  /* 10 球挑战的最好成绩（主页小角标读它）：{ made, attempts, at }，没有记录返回 null。 */
  XZ.toyBasketOf = function (cid) {
    cid = toyCid(cid);
    var rec = null;
    try { rec = JSON.parse(localStorage.getItem('xz-toy-basket:' + cid) || 'null'); } catch (e) { rec = null; }
    if (!rec || typeof rec !== 'object') return null;
    var made = Math.max(0, Math.round(Number(rec.made) || 0));
    var att = Math.max(1, Math.round(Number(rec.attempts) || 10));
    if (!(Number(rec.at) > 0)) return null;
    return { made: made, attempts: att, at: Number(rec.at) };
  };
  XZ.toyBasketSet = function (cid, made, attempts) {
    cid = toyCid(cid);
    made = Math.max(0, Math.round(Number(made) || 0));
    attempts = Math.max(1, Math.min(10, Math.round(Number(attempts) || 10)));
    var cur = XZ.toyBasketOf(cid);
    var better = !cur || made > cur.made || (made === cur.made && attempts <= cur.attempts);
    if (better) {
      cur = { made: made, attempts: attempts, at: Date.now() };
      try { localStorage.setItem('xz-toy-basket:' + cid, JSON.stringify(cur)); } catch (e) {}
    }
    return { rec: cur, isNew: better };
  };

  /* ---------- 功能开关：用不到的功能，入口收起、TA 也停手（2026-12-03）----------
     用户口径：「底部导航栏点 + 里的功能，还有点击联系人头像打开的功能，里面有用户
     可能不需要的」「设计类似之前做的精简模式那样，可以隐藏功能和关闭我和联系人使用
     的功能」——要的是一副跟「精简入口」同族的尺子，但按**单个功能**收，不是一刀切。

     两处入口共用这一张表：
       · 聊天底栏：点「+」请出的那一排 / 常驻第二行（都带 data-navkey）；
       · 联系人主页：点头像进去那几枚页签（.pf-tab[data-k]）。
     id 与底栏 data-navkey 同名（cards/gift/takeout/rp/ask/sticker/mic），
     礼物与外卖这两枚同时管着主页的「礼物」「外卖」页签——一个功能只有一枚开关。

     收起的不只是入口：TA 那边对应的自动动作也一起停（见下面的 PERM_FEAT），
     所以「我不用的功能」不会从别的缝里自己长出来（比如关了商场，TA 就不会再
     自己挑件礼物塞过来）。

     存 data.settings.feats：**整台设备一份**（底栏两行与抽屉是这一台机器的取舍，
     换一位联系人不该变）；只有几枚「这一位」自己的功能（per:true——日程/状态/
     信件/存款/精神体）另可写 settings.byCid[cid].feats 的稀疏例外：这台设备装着、
     但对某一位收着。缺键＝开，只有明确的 false 才算收（同 permOn 的口径）。
     挂 html[data-feat-<id>="0"]，CSS 按它藏（v305/v421 段）——这样在哪一页翻开
     开关，都不用把聊天页整块重画，切回去就是新样子。
     ⚠ 收的只是入口与 TA 的自动动作；已有数据（字卡、订单、往来信）一张不删，
       打开开关就全回来。
     ⚠ 只有 per:true 的几枚认「按人」；底栏是全站一套，别把 cards/gift/takeout
       这些也写成按人（同一枚入口没法在两位会话里长得不一样）。
     ⚠ 字卡库（侧边栏那行 + #/cards）是 lib，不是 cards：cards 是底栏「抽字卡」。
       两个 id 混了，收抽字卡就会把整座字卡库一起收掉。 */
  XZ.FEATS = [
    { id: 'cards',   g: 'chat',   name: '抽字卡',  desc: '底栏抽一张，点一张就发出去' },
    { id: 'gift',    g: 'chat',   name: '商场',    desc: '挑礼物送给你，礼物柜跟着收' },
    { id: 'takeout', g: 'chat',   name: '外卖',    desc: '点一顿送到你这边' },
    { id: 'rp',      g: 'chat',   name: '发红包',  desc: '塞一张红包发过去' },
    { id: 'ask',     g: 'chat',   name: '提问',    desc: '出一张卷子，TA 逐题答' },
    { id: 'sticker', g: 'chat',   name: '表情包',  desc: '底栏那枚笑脸，收起来就不摆' },
    { id: 'mic',     g: 'chat',   name: '语音消息', desc: '按住说话，放开就发' },
    { id: 'sched',   g: 'tab',    name: '日程',    desc: '给 TA 写的日程，到点 TA 提起', per: true },
    { id: 'status',  g: 'tab',    name: '状态',    desc: '状态记录与每日留言', per: true },
    { id: 'letter',  g: 'tab',    name: '信件',    desc: '与这一位的往来信；侧边栏「信箱」一起收', per: true },
    { id: 'bank',    g: 'tab',    name: '存款',    desc: '两本余额与流水', per: true },
    /* 侧边栏「其他功能」与「一起解压」小册（2026-12-08 扩展）：这些原来完全不归
       功能开关管，用户说「想真的卸载不需要的功能」时点了名。 */
    { id: 'lib',      g: 'drawer', name: '字卡库',         desc: '聊天与信箱使用的字卡' },
    { id: 'divine',   g: 'drawer', name: '占卜',           desc: '抽一张看看今天的运气' },
    { id: 'radio',    g: 'drawer', name: '电台',           desc: '按频道听几句，点一句给 TA 的话' },
    { id: 'period',   g: 'drawer', name: '经期记录',       desc: '把日子记下来，推算下一次' },
    { id: 'cardlib',  g: 'drawer', name: '日程与状态字卡', desc: '这两册用的字卡库' },
    { id: 'records',  g: 'drawer', name: '记录与统计',     desc: '聊过多少，每一通都在' },
    { id: 'search',   g: 'drawer', name: '搜索聊天记录',   desc: '把这一位的聊天搜出来' },
    /* 抽屉「这一位」下面那几行（2026-12-08）：不用的可以整行收走。 */
    { id: 'spirit',   g: 'tool',   name: 'TA 的精神体',   desc: '看它、设名字 · 也能揉一揉', per: true },
    { id: 'minimax',  g: 'tool',   name: 'MiniMax 语音',  desc: '这一位的声音 · Key、模型与音色' },
    { id: 'askai',    g: 'tool',   name: 'AI 出题',       desc: '接 API · 世界观与这一位的人设' },
    { id: 'callset',  g: 'tool',   name: '通话设置',      desc: '接不接、打多久 · 问候与来电' },
    { id: 'sound',    g: 'tool',   name: '音效与铃声', desc: '消息音 · 铃声 · 按钮音' }
  ];
  var FEAT_MAP = {};
  XZ.FEATS.forEach(function (m) { FEAT_MAP[m.id] = m; });
  XZ.featMap = FEAT_MAP;
  /* 这些权限归哪个功能管：功能收起来，PERM 也跟着读作关（下面 permOn 用它）。
     ⚠ 只挂**真是那个功能衍生的动作**，别把 TA 的说话花样也搭进去
       （拼句、引用、撤回用的是字卡库，跟「底栏抽字卡」这枚入口不是一件事）。 */
  var PERM_FEAT = {
    giftAuto: 'gift', takeoutAuto: 'takeout', rpAuto: 'rp',
    askBack: 'ask',
    mailWrite: 'letter', mailPush: 'letter',
    dlAuto: 'sched', dailyReply: 'status', statusAuto: 'status',
    /* 精神体整枚收起来时（整台设备或只对某一位），TA 那只手也别再伸过来揉；
       揉一揉页本身也归 spirit 管（route 守卫）。 */
    ruaTa: 'spirit'
  };
  XZ.featGateOf = function (permId) { return PERM_FEAT[permId] || ''; };
  /* 深链守卫（2026-12-08）：整页路由 → 功能 id。入口藏了还不够——书签、通知、
     别处的「去这一页看」仍能直接打开；route() 按这张表把人弹回聊天页。
     ⚠ cards 走 lib（字卡库），不是底栏的 cards；spirit/rua 共用 spirit。 */
  var FEAT_ROUTE = {
    divine: 'divine',
    letter: 'letter',
    period: 'period',
    records: 'records', 'records/calls': 'records',
    spirit: 'spirit', rua: 'spirit',
    shop: 'gift', takeout: 'takeout',
    radio: 'radio'
  };
  XZ.featRouteOf = function (raw) { return FEAT_ROUTE[raw] || ''; };
  /* 读一枚功能：缺键＝开；只有明确写 false 才算「已关闭」（导入档里一个字符串不算）。
     per:true 的几枚带 cid 时再读这一位的例外；不带 cid 只看全局（CSS/属性那一路
     与老调用都不该被「当前是谁」带着变）。
     ⚠ 整台设备上写 false＝**关闭**（2026-12-19 重做）：这个功能对用户与联系人一起关掉，
     入口、深链、TA 的自动动作全停；数据与按人设置原样保留，打开就原样回来。 */
  XZ.featOn = function (id, cid) {
    var m = FEAT_MAP[id];
    if (!m) return true;
    var s = (XZ.data && XZ.data.settings) || {};
    var f = s.feats;
    if (f && typeof f === 'object' && !Array.isArray(f) && f[id] === false) return false;
    if (!m.per || !cid) return true;
    var over = (s.byCid && s.byCid[cid]) || null;
    var pf = over && over.feats;
    if (pf && typeof pf === 'object' && !Array.isArray(pf) && pf[id] === false) return false;
    return true;
  };
  /* 这项功能在这台设备上开着没有（不管按人例外）。监视与联系人权限只认开着的那几枚，
     已关闭的功能连「能用」列表都不该出现。 */
  XZ.featInstalled = function (id) {
    return !!FEAT_MAP[id] && XZ.featOn(id);
  };
  /* 系统权限（XZ.PERMS）是否还成立：它挂在某个功能上、而那个功能已关闭时，
     这条权限也不存在了（监视的「能做」与置灰提示都按它滤）。 */
  XZ.permAvailable = function (permId) {
    var gate = PERM_FEAT[permId];
    return !gate || XZ.featOn(gate);
  };
  /* 为什么关着：''＝开着，device＝这台设备关着，person＝只对这位关着。
     「这一位的权限」页与回复设置的置灰句都从这里取，别各自猜。 */
  XZ.featOffReason = function (id, cid) {
    var m = FEAT_MAP[id];
    if (!m) return '';
    if (!XZ.featOn(id)) return 'device';
    if (m.per && cid && !XZ.featOn(id, cid)) return 'person';
    return '';
  };
  /* 统一消息出口兜底（2026-12-20）：功能关掉后，哪怕还有漏掉的定时器/旧回调想 push
     一条属于该功能的消息，也在唯一落库口 XZ.push 拦下——不写聊天、不响音、不推送。 */
  function featMsgBlocked(extra, cid) {
    if (!extra || typeof extra !== 'object') return false;
    if (!XZ.data || !XZ.featOn || !FEAT_MAP || !Object.keys(FEAT_MAP).length) return false;
    var c = cid || (XZ.contactId ? XZ.contactId() : '');
    function off(id) { return !XZ.featOn(id, c); }
    var k = extra.kind || '';
    if (k === 'gift' || k === 'giftbox') return off('gift');
    if (k === 'rp') return off('rp');
    if (k === 'ask' || k === 'survey') return off('ask');
    if (k === 'dl') return off('sched');
    if (k === 'calm' || k === 'invite') return !!(XZ.permOn && !XZ.permOn('calm', c));
    if (k === 'takeout') return off('takeout');
    if (k === 'divine') return off('divine');
    if (k === 'voice') return off('mic');
    if (k === 'sticker' || (k === 'image' && extra.imgKind === 'sticker')) return off('sticker');
    if (k === 'letter') return off('letter');
    if (k === 'daily' || k === 'status') return off('status');
    if (k === 'wish' && extra.wish && typeof extra.wish === 'object') {
      return off(extra.wish.domain === 'takeout' ? 'takeout' : 'gift');
    }
    return false;
  }
  /* 跨标签页同步（2026-12-20）：把功能开关状态广播出去，别的标签页收到后只合并
     feats / byCid[*].feats 两处并重刷 UI（不动别的存档，也不反向覆盖源标签页的保存）。 */
  function featSyncPayload() {
    var s = (XZ.data && XZ.data.settings) || {};
    var by = {};
    var b = s.byCid || {};
    Object.keys(b).forEach(function (cid) {
      var f = b[cid] && b[cid].feats;
      if (f && typeof f === 'object' && Object.keys(f).length) {
        try { by[cid] = JSON.parse(JSON.stringify(f)); } catch (e) {}
      }
    });
    var feats = {};
    try { feats = JSON.parse(JSON.stringify(s.feats || {})); } catch (e) {}
    return { t: Date.now(), feats: feats, by: by };
  }
  function featSyncPush() {
    try { localStorage.setItem('xz-feat-sync', JSON.stringify(featSyncPayload())); } catch (e) {}
  }
  function featSyncApply(raw) {
    var p = null;
    try { p = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return; }
    if (!p || typeof p !== 'object' || !XZ.data) return;
    XZ.data.settings = XZ.data.settings || {};
    if (p.feats && typeof p.feats === 'object' && !Array.isArray(p.feats)) XZ.data.settings.feats = p.feats;
    else delete XZ.data.settings.feats;
    if (p.by && typeof p.by === 'object' && !Array.isArray(p.by)) {
      var byObj = XZ.data.settings.byCid || (XZ.data.settings.byCid = {});
      Object.keys(byObj).forEach(function (cid) {
        var o = byObj[cid];
        if (!o || typeof o !== 'object') return;
        delete o.feats;
        if (!Object.keys(o).length) delete byObj[cid];
      });
      Object.keys(p.by).forEach(function (cid) {
        var f = p.by[cid];
        if (!f || typeof f !== 'object') return;
        var o = byObj[cid] || (byObj[cid] = {});
        o.feats = f;
      });
    }
    try { XZ.permApply(); } catch (e) { try { XZ.featsApply(); } catch (e2) {} }
    try { document.dispatchEvent(new CustomEvent('xz:data')); } catch (e) {}
    /* 当前页所属功能在别的标签页被关掉＝弹回聊天页。 */
    try {
      var rawHash = String(location.hash || '').replace(/^#\/?/, '').split('?')[0] || 'home';
      if (rawHash === 'chuanxun') rawHash = 'home';
      var fid = (rawHash === 'cards') ? ((XZ.featOn('lib') || XZ.featOn('cardlib')) ? '' : 'cards') : XZ.featRouteOf(rawHash);
      if (fid && !XZ.featOn(fid, XZ.contactId ? XZ.contactId() : '')) location.replace('#/home');
    } catch (e) {}
  }
  try {
    window.addEventListener('storage', function (e) {
      if (e && e.key === 'xz-feat-sync' && e.newValue) featSyncApply(e.newValue);
    });
  } catch (e) {}
  function featChanged(id, on, cid) {
    try {
      if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('xz:featchange', { detail: { id: id, on: !!on, cid: cid || '' } }));
    } catch (e) {}
    featSyncPush();
  }
  /* 写一枚功能（一个纯开关）：整台设备打开＝删掉 false 键恢复可用；整台设备关掉＝落 false，
     功能对用户与联系人一起停用。**不删数据、不清按人设置**——再打开原样回来。
     per:true 带 cid 时只写这一位的例外，而且只有这台设备还开着时才允许写。 */
  XZ.featSet = function (id, on, cid) {
    var m = FEAT_MAP[id];
    if (!m) return false;
    XZ.data = XZ.data || {};
    XZ.data.settings = XZ.data.settings || {};
    var f, owner = XZ.data.settings;
    if (m.per && cid) {
      if (!XZ.featOn(id)) return false;
      XZ.data.settings.byCid = XZ.data.settings.byCid || {};
      XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {};
      owner = XZ.data.settings.byCid[cid];
    }
    f = owner.feats;
    if (!f || typeof f !== 'object' || Array.isArray(f)) f = owner.feats = {};
    if (on) delete f[id];
    else f[id] = false;
    if (on && !Object.keys(f).length) delete owner.feats;
    XZ.featsApply();
    XZ.touch();
    featChanged(id, on, m.per && cid ? cid : '');
    return true;
  };
  /* 全部打开（页脚那枚「都用上」）：整桶删掉，回到出厂。
     ⚠ 只清整台设备那一桶；「按人单独收的例外」留给「这一位的权限」页各自清，
       否则点了这台设备的全部打开，别处还会莫名其妙少一枚。 */
  XZ.featsReset = function () {
    if (XZ.data && XZ.data.settings) delete XZ.data.settings.feats;
    XZ.featsApply();
    XZ.touch();
    featChanged('', true, '');
  };
  /* 挂到 html 上：CSS 只认这一组属性。启动与改开关各调一次（走 permApply 那一支）。 */
  XZ.featsApply = function () {
    try {
      var el = document.documentElement;
      XZ.FEATS.forEach(function (m) {
        el.setAttribute('data-feat-' + m.id, XZ.featOn(m.id) ? '1' : '0');
      });
    } catch (e) {}
  };
  /* 有多少枚被收着（抽屉行尾与面板页头报数用）。只数整台设备那一桶——
     某一位的例外不该让抽屉行尾看起来「这台机器收了一堆」。 */
  XZ.featsOffCount = function () {
    var n = 0;
    XZ.FEATS.forEach(function (m) { if (!XZ.featOn(m.id)) n++; });
    return n;
  };
  /* 这一位单独收着几枚（「监视 → 联系人权限」概览用）。 */
  XZ.featsPersonOffCount = function (cid) {
    var n = 0;
    XZ.FEATS.forEach(function (m) { if (m.per && cid && XZ.featOn(m.id) && !XZ.featOn(m.id, cid)) n++; });
    return n;
  };

  /* ---------- 联系人行为权限中心：一张表、一把尺 ----------
     ⚠ 这是「权限」不是「参数」：参数（概率、等待、条数）继续在回复设置里调，
     这里只有开／关。key 指向原来那枚布尔时，两边读写的是同一处，不存副本；
     key 为空的落在 settings.perm，由各判定点用 XZ.permOn 读。
     group：initiative＝TA 主动做的事 / manner＝TA 回话的花样 / entry＝界面入口。
     def 缺省为 true；只有 lean（精简入口）为 false；deco 2027-01-01 起也默认开（照言字卡）。 */
  /* go＝这行的「细调」跳转：概率、等待时长这些参数不搬进来（那是「权限」不是「参数」），
     点了直接跳去管它的那块设置。没有 go 的行＝没有可调参数，只给开关。 */
  XZ.PERMS = [
    { id: 'asChat',    group: 'initiative', name: 'TA 主动开口',       desc: '没人说话时自己也讲两句',         go: { p: 'rp', tab: 'chat', a: 'TA 主动开口' }, key: 'asChat.on' },
    { id: 'mailWrite', group: 'initiative', name: 'TA 主动写信',       desc: '信箱里按自己的节奏寄信来',       go: { p: 'rp', tab: 'mail' }, key: 'mail.on' },
    { id: 'mailPush',  group: 'initiative', name: '当面摊开信',         desc: '来信当场在聊天页展开',           go: { p: 'rp', tab: 'mail' }, key: 'mail.pushOn' },
    { id: 'dailyReply',group: 'initiative', name: '回每日留言',         desc: '你在状态页留言，TA 会接一句',       go: { p: 'rp', tab: 'dm' }, key: 'dailyMsg.on' },
    { id: 'deco',      group: 'initiative', name: 'TA 自己换装扮',     desc: '从你授权的池子里换头像等',       go: { p: 'deco' }, key: 'deco.on', def: true },
    { id: 'rpAuto',    group: 'initiative', name: 'TA 自动发红包',     desc: '回完话有概率顺手发一枚',         go: { p: 'rpauto' }, key: '' },
    { id: 'giftAuto',  group: 'initiative', name: 'TA 自动送礼物',     desc: '你说话后独立按概率挑一件送你',     go: { p: 'rp', tab: 'chat', a: 'TA 自动送礼物' }, key: '' },
    /* TA 请你吃外卖（2026-11-24）：另一个「主动花钱」的口子——红包是回话顺手发，
       这一枚是隔一阵按概率点一顿送到你这边；钱都从 TA 的余额里扣。 */
    { id: 'takeoutAuto', group: 'initiative', name: 'TA 请你吃外卖',   desc: '隔一阵按概率给你点一顿',         go: { p: 'rp', tab: 'chat', a: 'TA 请你吃外卖' }, key: '' },
    /* TA 反问我（2026-12-04）：答完你的题，有时把一道题问回你（题从提问记录里挑）。
       概率是 settings.askBackPct（按人可调，出厂 15）；这一行只管开/关，参数在
       回复设置「主动」那一组的行里与提问记录页里都能调。 */
    { id: 'askBack',   group: 'initiative', name: 'TA 反问我',         desc: '答完你的题，有时问回你，或出一份问卷',     key: '' },
    { id: 'dlAuto',    group: 'initiative', name: '日程自动更新',       desc: '日程那三句隔几小时自己换',       key: '' },
    { id: 'statusAuto', group: 'initiative', name: '状态自动更新',       desc: '状态隔几小时自己换一句',         go: { p: 'rp', tab: 'chat', a: '状态自动更新' }, key: '' },
    { id: 'glyph',     group: 'initiative', name: 'TA 抽到字符',       desc: '隔 2~5 小时抽一枚字符给你（每天最多 2 枚）', key: '' },
    /* TA 陪你解压（2026-12-05）：你踩雪时 TA 跟着踩；冷天在起雾的玻璃上写一句。
       这一枚只管开/关；两枚概率在回复设置「TA 主动做的事」那一组的行里调。 */
    { id: 'calm',      group: 'initiative', name: 'TA 陪你解压',       desc: '你踩雪时 TA 跟着踩；冷天在起雾的玻璃上给你写字', key: '' },
    /* TA 吹泡泡（2026-12-05）：聊天页平时偶尔飘的那几串泡泡，按概率改由 TA 吹
       （泡泡从他那一侧冒上来，聊天里落一条系统消息）。开关落 taBubOn（按人）；
       概率 taBubPct 在回复设置「TA 主动做的事」那一组的行里调。 */
    { id: 'bubTa',     group: 'initiative', name: 'TA 吹泡泡',         desc: '聊天里偶尔吹一串泡泡，飘到你这边',       go: { p: 'rp', tab: 'chat', a: 'TA 吹泡泡' }, key: 'taBubOn' },
    { id: 'paperFold', group: 'initiative', name: 'TA 折纸飞机',       desc: '聊天里偶尔折一架纸飞机飞过来，点一下接住', go: { p: 'rp', tab: 'chat', a: 'TA 折纸飞机' }, key: 'taPaperOn' },
    /* 爱心/烟花（2026-12-07，js/sparks.js）：TA 偶尔撒一把小爱心／放一发烟花，
       两条独立的行——各自有间隔与概率（回复设置里调），这里只管开/关。 */
    { id: 'heartTa',   group: 'initiative', name: 'TA 放爱心',         desc: '聊天里偶尔撒一把小爱心，飘到你这边',     go: { p: 'rp', tab: 'chat', a: 'TA 放爱心' }, key: 'heartTaOn' },
    { id: 'fireTa',    group: 'initiative', name: 'TA 放烟花',         desc: '聊天里偶尔放一发小烟花',               go: { p: 'rp', tab: 'chat', a: 'TA 放烟花' }, key: 'fireTaOn' },
    /* 撒星星 / 飘花瓣 / 飞吻（2026-12-24，js/sparks.js）：与爱心/烟花同一副骨架。 */
    { id: 'starTa',    group: 'initiative', name: 'TA 撒星星',         desc: '聊天里偶尔撒一把小星星，带一点闪烁',     go: { p: 'rp', tab: 'chat', a: 'TA 撒星星' }, key: 'starTaOn' },
    { id: 'petalTa',   group: 'initiative', name: 'TA 飘花瓣',         desc: '聊天里偶尔飘几片花瓣过来',             go: { p: 'rp', tab: 'chat', a: 'TA 飘花瓣' }, key: 'petalTaOn' },
    { id: 'kissTa',    group: 'initiative', name: 'TA 飞吻',           desc: '聊天里偶尔飞一个吻过来，配一声轻啵',     go: { p: 'rp', tab: 'chat', a: 'TA 飞吻' }, key: 'kissTaOn' },
    /* TA 揉你的精神体（2026-12-07，js/ta-rua.js）：「揉一揉」那一页只有你自己动手，
       这一枚补上 TA 的那一手——偶尔伸手揉你的精神体；间隔与概率在回复设置里调。 */
    { id: 'ruaTa',     group: 'initiative', name: 'TA 揉你的精神体',   desc: '聊天里偶尔伸手揉一揉你的那只精神体',     go: { p: 'rp', tab: 'chat', a: 'TA 揉你的精神体' }, key: 'taRuaOn' },

    { id: 'multiCard', group: 'manner',     name: '多字卡拼成一句',     desc: '一条回话可能由几张卡拼成',       go: { p: 'rp', tab: 'chat', a: '多字卡拼句' }, key: 'multiCard.on' },
    { id: 'rnOn',      group: 'manner',     name: '已读不回',           desc: '偶尔看见了先不回你',             go: { p: 'rp', tab: 'chat', a: '回不回那一轮' }, key: 'rnOn' },
    { id: 'quote',     group: 'manner',     name: '引用你的话',         desc: '回话挂上一句引用（多半是你的，偶尔他自己的）', go: { p: 'rp', tab: 'chat', a: 'TA 的语气' }, key: '' },
    { id: 'recall',    group: 'manner',     name: 'TA 撤回又补发',     desc: '发出的话有时撤了再补',           go: { p: 'rp', tab: 'chat', a: 'TA 的语气' }, key: '' },
    { id: 'poke',      group: 'manner',     name: '用拍一拍代替回话',   desc: '这一轮不写字，拍你一下',         go: { p: 'rp', tab: 'chat', a: '拍一拍' }, key: '' },
    { id: 'mediaWhole',group: 'manner',     name: '整条换成图、语音或表情', desc: '回话偶尔是表情包／图片／语音／emoji／颜文字', go: { p: 'rp', tab: 'chat', a: 'TA 发什么' }, key: '' },
    { id: 'kaomoji',   group: 'manner',     name: '颜文字',             desc: 'TA 发颜文字（正文后附，或整条换成一张）', go: { p: 'rp', tab: 'chat', a: 'TA 发什么' }, key: '' },
    { id: 'attach',    group: 'manner',     name: '文字气泡附带图片',   desc: '字照说，气泡下面跟几张图',       go: { p: 'rp', tab: 'chat', a: 'TA 发什么' }, key: 'tsOn' },
    { id: 'stkFav',    group: 'manner',     name: '自动收进表情架子',   desc: '用过的表情记进【喜欢】',         go: { p: 'rp', tab: 'chat', a: '表情收纳' }, key: '' },

    { id: 'lean',      group: 'entry',      name: '精简入口（只留聊天）', desc: '收起扩展按钮，只留聊天',       key: '', def: false }
  ];
  var PERM_MAP = {};
  XZ.PERMS.forEach(function (m) { PERM_MAP[m.id] = m; });

  /* 读一枚权限：老档缺键走表里的 def（绝大多数＝开）。true/false 之外的值
     一律按「不是 false 就是开」处理——别让导入档里一个字符串把功能全掐了。
     功能开关（2026-12-03）排在前面判：那个功能整个收起来了，它衍生的动作一律读作关，
     跟用户在这一行里拨成什么样无关（面板里那几行也据此置灰，见 taRowHTML）。 */
  XZ.permOn = function (id, cid) {
    var m = PERM_MAP[id];
    if (!m) return true;
    /* 先把 cid 落到当前这一位：功能闸要按人判（信件可以只对某一位收），
       而 settingsOf 自己兜底不会把 cid 带回来给 featOn。 */
    cid = cid || XZ.contactId();
    var gate = PERM_FEAT[id];
    if (gate && !XZ.featOn(gate, cid)) return false;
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
  /* 面板顶上那一行「已开几项 · TA 现在会…」只从这张表算，不在页面里另数一遍。
     cid 可选：「这一位的权限」页要读指定那一位，回复设置读当前这位。 */
  XZ.permSummary = function (cid) {
    var on = [], total = 0;
    XZ.PERMS.forEach(function (m) {
      if (!XZ.permAvailable(m.id)) return;
      total++;
      if (XZ.permOn(m.id, cid)) on.push(m);
    });
    return { on: on.length, total: total, list: on };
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
  /* 精简入口挂在 html 上：抽屉是每次打开现画的，页面按钮走 CSS，两边同一枚属性。
     功能开关（2026-12-03）同一副办法，一并在这里挂——启动、换人、改开关都走这一支，
     不用各自再记一遍该调哪个。 */
  XZ.permApply = function () {
    try { document.documentElement.setAttribute('data-perm-lean', XZ.permOn('lean') ? '1' : '0'); } catch (e) {}
    try { XZ.featsApply(); } catch (e) {}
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
    /* 记录（2026-11-19）：记录/统计面板右上角那枚，与齿轮并排。
       钟面＋指针，读作「记录/历史」，不是通知铃。 */
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 7.6V12l3 1.8"/></svg>',
    /* 设置（2026-11-19）：整页面板右上角那枚。用标准齿轮轮廓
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
    /* 虚拟精神体：一张猫脸（尖耳＋圆脸），24 格 / 1.5 细线 / 圆头圆角，与站内图标同套。
       联系人页顶栏那枚入口钮与 #/spirit 页共用，改要两处一起。 */
    spirit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9.2 4.4 4.6 8.6 7.4a8 8 0 0 1 6.8 0l4.2-2.8-.6 4.6"/><path d="M5 9.2a7.4 7.4 0 0 0-1 3.8c0 4.3 3.4 6.8 8 6.8s8-2.5 8-6.8a7.4 7.4 0 0 0-1-3.8"/><path d="M9 13h.01M15 13h.01M10.6 16.2h2.8"/></svg>',
    /* 揉一揉（2026-12-05）：一枚爪印（四趾＋掌心）——「#/rua」那一页与
       #/spirit 顶栏的交叉入口共用。与猫脸那枚分得开：这枚是按住揉的手势，
       那枚是「看一眼」；24 格 / 1.5 细线，与站内其余图标同套。 */
    paw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="8" cy="8.6" rx="1.7" ry="2.1"/><ellipse cx="12" cy="7.2" rx="1.7" ry="2.1"/><ellipse cx="16" cy="8.6" rx="1.7" ry="2.1"/><ellipse cx="18.4" cy="12.4" rx="1.5" ry="1.9"/><path d="M8.1 15.4c.9-2.9 2.3-4.3 3.9-4.3s3 1.4 3.9 4.3c.6 1.9-.5 3.3-2.2 3.3-.8 0-1.2-.3-1.7-.3s-.9.3-1.7.3c-1.7 0-2.8-1.4-2.2-3.3Z"/></svg>'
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
    /* 静音模式连震动一起收：用户要的是「别出动静」，不是只掐扬声器。
       2027-01-02：认「静音范围 → 消息音效与震动」这一格；总闸照旧全关。 */
    if (XZ.sound && XZ.sound.muted) { try { if (XZ.sound.muted('msg')) return; } catch (e) {} }
    if (XZ.data && XZ.data.settings && XZ.data.settings.muted === true) return;
    /* APK：走原生 Vibrator（2026-12-31）；浏览器回落 navigator.vibrate。 */
    try { if (XZ.native && XZ.native.haptic && XZ.native.haptic(ms || 8)) return; } catch (e) {}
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
  /* ---------- 读剪贴板 / 把一段字落进输入框（2026-12-02） ----------
     用户（荣耀 X50 · APK）：「增加字卡时，无法复制粘贴（单独打字可以）」。
     原生的长按选词/粘贴条在部分 ROM 的 WebView 里起不来（同一族毛病已见
     2026-12-02「聊天不能用剪贴板粘贴」那条），输入框就只剩手打一条路。
     这里补一条**不经过系统菜单**的路，给字卡库的「粘贴」钮用：
       · APK：MainActivity 的 XzAndroid.pasteText()（原生 ClipboardManager，
         只在前台可读，正好是用户点这一下的时候）；
       · 浏览器：navigator.clipboard.readText（要安全上下文；被拒时如实 reject，
         由调用方说人话，别静默当作剪贴板是空的）。
     ⚠ 别改成读 navigator.clipboard 之外的自绘剪贴板——网页拿不到系统剪贴板，
       只有这两条真路。
     ⚠ 2026-12-02：浮窗那页（index.html?float=1）只挂了 XZFloatNative，
       没有 XZAndroid；它要跟主页面同一条真路，所以第二个桥也要问一次。
       浮窗页的 navigator.clipboard.readText 实测是 Permission denied，
       不能拿它当主路。 */
  XZ.clipboardText = function () {
    try {
      if (window.XZAndroid && typeof window.XZAndroid.pasteText === 'function') {
        var s = window.XZAndroid.pasteText();
        if (typeof s === 'string') return Promise.resolve(s);
      }
    } catch (e) {}
    try {
      if (window.XZFloatNative && typeof window.XZFloatNative.pasteText === 'function') {
        var s2 = window.XZFloatNative.pasteText();
        if (typeof s2 === 'string') return Promise.resolve(s2);
      }
    } catch (e) {}
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        return Promise.resolve(navigator.clipboard.readText());
      }
    } catch (e) {}
    return Promise.reject(new Error('这一台不让读剪贴板'));
  };
  /* 把一段字落进 input/textarea：默认插在光标处（有选中就替换选中），
     尊重 maxlength；落完派一次 input（字数提示、草稿这些回调照常跑），
     再把焦点与光标放回插入段之后。返回 true＝真落了字。 */
  XZ.pasteInto = function (el, text) {
    if (!el) return false;
    /* 2026-12-03 七轮：Android 上聊天的两只框已换成 contenteditable
       （js/input-ce.js 的 .ce-box，言字卡同族）。它没有 value 可整串写，
       落字走 XZ.ceInsert（把纯文本插到 DOM 选区里，换行原样保留）。
       · el 可能是可见框本身（长按菜单的 field() 返回它），
       · 也可能是幽灵 textarea（旧调用点按 #cxInput 取到的）——两种都认。 */
    var ceBox = (el.__ceBox) || (el.isContentEditable ? el : null);
    if (ceBox) {
      if (!XZ.ceInsert) return false;
      return XZ.ceInsert(ceBox, text);
    }
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return false;
    var t = String(text == null ? '' : text);
    if (!t) return false;
    var v = String(el.value == null ? '' : el.value);
    var s = el.selectionStart, e = el.selectionEnd;
    if (typeof s !== 'number' || s < 0) s = v.length;
    if (typeof e !== 'number' || e < s) e = s;
    s = Math.min(s, v.length); e = Math.min(e, v.length);
    var head = v.slice(0, s), tail = v.slice(e);
    var max = +el.getAttribute('maxlength');
    if (max > 0) {
      var room = max - (head.length + tail.length);
      if (room <= 0) { try { el.focus(); } catch (err) {} return false; }
      if (t.length > room) t = t.slice(0, room);
    }
    el.value = head + t + tail;
    var at = head.length + t.length;
    try { el.setSelectionRange(at, at); } catch (err) {}
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) {}
    try { el.focus({ preventScroll: true }); } catch (err) { try { el.focus(); } catch (e2) {} }
    return true;
  };

  /* ---------- 全站输入框长按「粘贴」（2026-12-03，荣耀 X50 复发） ----------
     病：荣耀 X50 这类 ROM 的 WebView 长按输入框弹不出系统选词/粘贴条——打字
         正常、原生剪贴板桥也读得到。12-02 只给字卡库添加行、批量面板、聊天
         底栏各加了一枚绕过钮；组名、组内搜索、出题稿纸、写信正文、设置里的
         文本框等仍是死角（用户这次：「日程和状态里贴不进，其他输入栏也一样」）。
     法：可编辑区长按 ~520ms 且系统选择态没真起来时，弹一枚站内小菜单，主项
         「粘贴」走 XZ.clipboardText + XZ.pasteInto 两条已验证的真路。
     ⚠ 不 preventDefault 任何 contextmenu：原生菜单好用的机型照常；安卓上
         preventDefault contextmenu 会留下选区手柄把整页点死（view-chuanxun 那课）。
     ⚠ 不用自绘字符串剪贴板：网页拿不到系统剪贴板，只有原生桥与 clipboard
         API 两条真路。
     ⚠ 桌面鼠标一律不接管（右键／Ctrl+V 本来就好用）；APK 上若内核把触屏误报
         成 mouse，靠原生桥 + maxTouchPoints 认出这是触屏设备。 */
  (function () {
    /* 没有 DOM 的宿主（`tools/_smoke_mail_proactive` 这一族用 node:vm 直接把 core.js
       跑在一只假 window 上量存档逻辑）里，这门装不上也不该炸整份 core：
       少一行判据，八份 vm 量具全部 `window.addEventListener is not a function`。 */
    if (typeof window.addEventListener !== 'function') return;
    var HOLD = 520, SLOP = 10;
    var timer = 0, anchor = null, px = 0, py = 0, menu = null, lastTouchAt = 0;
    var moved = false, downAt = 0;

    function field(node) {
      if (!node || node.nodeType !== 1) return null;
      if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') {
        if (node.readOnly || node.disabled) return null;
        var ty = String(node.type || 'text').toLowerCase();
        /* ⚠ search 不能排：日程与状态字卡库的组内搜索框 #lgFind 就是
           type=search，用户报的那一个框正在这里。selection API 对 search
           与 text 一样可用（只有 number 那类才废，已另有换血）。 */
        if (/^(range|color|checkbox|radio|file|button|submit|hidden|image|reset)$/.test(ty)) return null;
        return node;
      }
      if (node.closest) {
        var ce = node.closest('[contenteditable="true"],[contenteditable="plaintext-only"],[contenteditable=""]');
        if (ce) return ce;
      }
      return null;
    }
    function close() {
      if (timer) { clearTimeout(timer); timer = 0; }
      /* anchor 不在这里清：这一按可能被 scroll 闸撤掉计时，松手那一刻还要靠它
         补入口（见 pointerup）。它在下一次 pointerdown / pointerup 换账。 */
      if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
      menu = null;
    }
    function show(f, x, y) {
      close();
      var m = document.createElement('div');
      m.className = 'xz-paste-menu';
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-act', 'paste');
      b.textContent = '粘 贴';
      b.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        var target = f;
        close();
        XZ.clipboardText().then(function (t) {
          var txt = String(t == null ? '' : t);
          if (!txt) { XZ.toast('剪贴板里没有文字'); return; }
          if (!XZ.pasteInto(target, txt)) XZ.toast('没能贴进来');
        }, function (err) {
          XZ.toast((err && err.message) || '读不到剪贴板');
        });
      });
      m.appendChild(b);
      try { document.body.appendChild(m); } catch (e) { return; }
      var r = f.getBoundingClientRect ? f.getBoundingClientRect() : null;
      var mw = m.offsetWidth || 96, mh = m.offsetHeight || 42;
      var left = Math.max(8, Math.min(x - mw / 2, (window.innerWidth || 0) - mw - 8));
      var top = (r ? r.top : y) - mh - 8;
      if (top < 8) top = (r ? r.bottom : y) + 8;
      if (top + mh > (window.innerHeight || 0) - 8) top = Math.max(8, (window.innerHeight || 0) - mh - 8);
      m.style.left = Math.round(left) + 'px';
      m.style.top = Math.round(top) + 'px';
      menu = m;
    }
    document.addEventListener('pointerdown', function (e) {
      if (menu) {
        if (e.target && e.target.closest && e.target.closest('.xz-paste-menu')) return;
        close();
      }
      var touch = e.pointerType !== 'mouse' ||
        !!(window.XZAndroid && (navigator.maxTouchPoints || 0) > 0);
      if (!touch) return;
      var f = field(e.target);
      if (!f) return;
      if (e.pointerType !== 'mouse') lastTouchAt = Date.now();
      px = e.clientX; py = e.clientY; anchor = f;
      moved = false; downAt = Date.now();
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = 0;
        if (!anchor) return;
        /* ⚠ 2026-12-03 二改（用户：「在美化设置的气泡框里粘贴没有反应」）：
           这一拍原来还要求 `window.getSelection()` 是空的——可长按一只**已经有字**
           的输入框时，平台会先选中一个词，而 Chrome 里文本域的选区
           `window.getSelection()` 读得到（实测读出「world」），这条判据当场把
           我们的菜单挡掉；有些 ROM 的选词条偏偏又弹不出来，两头落空，用户看到
           的就是「长按没反应」。现在只认 contextmenu（系统菜单真接手才撤），
           selection 再不管：宁可多一枚小菜单，也不能让人贴不进来。 */
        show(anchor, px, py);
      }, HOLD);
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!timer && !downAt) return;
      if (Math.abs(e.clientX - px) > SLOP || Math.abs(e.clientY - py) > SLOP) {
        /* 手指真挪了＝这一按不是长按（真滚动时会走到这里）。 */
        moved = true;
        close();
      }
    }, true);
    document.addEventListener('pointerup', function () {
      var held = downAt && (Date.now() - downAt >= HOLD - 40);
      var f = anchor, x = px, y = py;
      var wasMoved = moved;
      if (timer) { clearTimeout(timer); timer = 0; }
      /* 2026-12-03 七轮：这一次长按若被「键盘弹起带来的滚动」把 520ms 计时撤了
         （scroll 闸的本意是别在滚动过程中冒菜单，不是判这一按不算长按），
         松手时仍把入口补上；手指真挪过（moved）就不补。 */
      if (held && !wasMoved && !menu && f && f.isConnected) {
        setTimeout(function () { if (!menu) show(f, x, y); }, 0);
      }
      anchor = null; downAt = 0; moved = false;
    }, true);
    /* ⚠ 2026-12-03 二改：pointercancel 不再撤这一按（上面那条 pointerup 只管松手）。
       安卓上长按文本域起选词态时内核会先发 pointercancel，原来的写法把它当
       「手势被抢走」，计时在 520ms 前就被清掉——那正是用户那头「长按一点反应
       都没有」的另一半原因。真开始滚动时下面那枚 scroll 闸会当场收掉（见 scroll
       那条），手指挪动超阈值也仍由 pointermove 撤，不会在滚动中途冒菜单。 */
    document.addEventListener('contextmenu', function (e) {
      /* 2026-12-03 七轮（用户：聊天输入栏还是贴不进）：原来把 contextmenu 当
         「系统菜单一定能贴」的凭据，当场撤掉我们这一按。可部分 ROM 会派它、
         菜单里却没有可用的粘贴项（再叠上键盘弹起那次滚动的 scroll 闸，520ms
         的计时也常被撤掉）——两条路一起断，读作「长按完全没反应」。
         现在：触屏长按命中可编辑区时，这里补一枚站内「粘 贴」；原生菜单好用
         的机型会两枚都在，按哪枚都能贴（宁可多一枚小菜单，不能贴不进来）。 */
      if (Date.now() - lastTouchAt > 1200) return;   /* 桌面右键不接管 */
      var f = field(e.target);
      if (!f) return;
      var x = px || (window.innerWidth || 0) / 2, y = py || 120;
      setTimeout(function () {
        if (menu || !f.isConnected) return;
        show(f, x, y);
      }, 80);
    }, true);
    window.addEventListener('scroll', function () {
      if (menu || timer) close();   /* 滚动＝这一按不是长按（含 pointercancel 后的滚动） */
    }, true);
    window.addEventListener('blur', function () { if (menu) close(); });
    /* 暴露给量具/诊断：这门兜底是否装上、能否手动收起（同 XZ.caretStats 那套）。 */
    XZ._pasteMenu = { close: close, show: show, HOLD: HOLD };
  })();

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
    /* 可编辑区判定：原生的粘贴/选词菜单是输入框自己的语义，谁都不许替它关掉。 */
    function editableTarget(t) {
      return !!(t && t.nodeType === 1 && t.closest &&
        t.closest('input, textarea, select, [contenteditable=""], [contenteditable="plaintext-only"], [contenteditable="true"]'));
    }
    function ctx(e) {
      if (opts.ctx === false) return;
      /* ⚠ 2026-12-02（用户：nova14 · APK「聊天和气泡里不能用剪贴板粘贴」）：
         这里原来**无条件** preventDefault，而聊天底栏（.composer，含它下面所有
         面板）与字卡库长按列表都挂着 holdPress——里面的输入框（聊天输入、表情包
         搜索、批量写入）长按就再也弹不出原生的粘贴/选词菜单。
         现在：**输入框/可编辑区一个字都不碰**（也不开自家菜单）；别的位置保持
         老口径——先挡原生菜单，再按 hit 决定要不要就地开自己的菜单。 */
      if (editableTarget(e.target)) return;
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
  /* 组词中别在别处挪版面（viewport 的补滚问这一口）：组词一半被滚动/重排打断，
     安卓输入法会把落点甩到末尾——正是用户报的「字跑到末尾」那一族。 */
  XZ.isComposing = function () { return composingNow; };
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
    /* contenteditable（js/input-ce.js）不吃这一套：它没有 value 这条可被整串
       替换的账，选区就是 DOM 里的真账；再补一拍 setSelectionRange 只会把
       人刚摆的光标按回打字时那一位。只跑回调，一个字都不碰选区。 */
    if (inp && (inp.__ceBox || (inp.classList && inp.classList.contains('ce-box')))) {
      if (fn) fn();
      return;
    }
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
    var last = null;          /* 即时可信选区：{ el, v, s, e, at }（点的、键盘挪的、打完的） */
    var selStable = null;     /* 选区快照：{ el, v, s, e, at }——selectionchange 记的，带时刻 */
    var base = null;          /* 组词开始那一刻：{ el, v, s, e } */
    var pend = null;          /* 刚结束、但这一拍 value 还没变的组词起点（部分输入法先 end 后落字） */

    function field(el) {
      return el && el.nodeType === 1 && TA[el.tagName || ''] ? el : null;
    }
    function remember(el) {
      el = field(el);
      if (!el || document.activeElement !== el) return;
      last = { el: el, v: el.value, s: el.selectionStart, e: el.selectionEnd, at: Date.now() };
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
    /* 组词起点的「中间优先」（2026-12-03，iQOO Neo7 用户：中间插中文跳到末尾、
       数字却没事）。
       真机时序：点中句子中间 → 平台晚一步才把光标摆过来 → 人 250ms 内就开始打
       中文。这一拍 last 可能还记着点之前的位置（常见的是末尾），selStable 里
       却已经记下了中间那一下；而 trustedPos 的 250ms 门会把新鲜的 selStable
       挡掉，只剩末尾的 last → 组词从末尾起笔，字就进了末尾。
       这里只做一件事：两者里**新的那份**若指向中间，就以它为准。新的若还是
       末尾（人真点在末尾／平台刚甩过），一个字都不动。 */
    function composeStartPos(el, v) {
      var tp = trustedPos(el, v);
      /* last / selStable 里更新的那一份 */
      var newest = null;
      if (last && last.el === el && last.v === v && last.s <= v.length) {
        newest = { s: last.s, e: Math.min(last.e, v.length), at: last.at || 0 };
      }
      if (selStable && selStable.el === el && selStable.v === v && selStable.s <= v.length) {
        if (!newest || selStable.at > newest.at) {
          newest = { s: selStable.s, e: Math.min(selStable.e, v.length), at: selStable.at };
        }
      }
      /* 新的那份在中间、而 trustedPos 给的是末尾（或没有）→ 用新的；新的也在末尾就按旧的来 */
      if (newest && newest.s < v.length && (!tp || tp.s >= v.length)) {
        return { s: newest.s, e: newest.e };
      }
      return tp;
    }

    document.addEventListener('compositionstart', function (e) {
      composingNow = true;
      var el = field(e.target);
      if (!el) return;
      var s = el.selectionStart, e2 = el.selectionEnd;
      /* A：起点已被甩到末尾，可信位置却还在中间 → 放回去再组词 */
      var tp = composeStartPos(el, el.value);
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
      if (!el || document.activeElement !== el) return;
      var v = el.value;
      if (!v) return;
      /* 「上一串值」的候选：last（人碰过这只框的即时快照）、selStable（selectionchange
         的稳快照）、pend（刚结束、value 还没变的那次组词的起点）。
         ⚠ 2026-12-03（iQOO Neo7 用户：中间插中文跳到末尾、数字没事）：
           旧版只认 last，last 一空（focus 后就地改值／平台晚一步摆光标）就
           空手回去，追加段就留在末尾。现在三份里挑**能构成纯追加、且最长**的
           那一份——短的那份是更早的旧账，长的那份才是这一笔的上一串。 */
      var cands = [];
      if (last && last.el === el) cands.push(last);
      if (selStable && selStable.el === el) cands.push(selStable);
      if (pend && pend.el === el && Date.now() - pend.at < 4000) cands.push(pend);
      var before = '', s0 = 0, e0 = 0, d = null;
      cands.forEach(function (c) {
        if (!c || typeof c.v !== 'string' || c.v === v) return;
        var d2 = pureInsert(c.v, v);
        if (!d2 || !d2.ins) return;
        if (!d || c.v.length > before.length) { before = c.v; s0 = c.s; e0 = c.e; d = d2; }
      });
      if (!d) return;                              /* 替换/删除，不猜 */
      if (d.at < before.length) { remember(el); return; }   /* 插在中间＝插对了 */
      /* ⚠ 2026-12-02：这里原来还要求「此刻选区正好在末尾」。可我们自己
         keepCaret 的补拍常常先把选区摆回中间（值却还是平台追加的那一串），
         于是这一条一挡，追加段就留在末尾：用户看到的正是「光标明明在中间，
         打进去的字却出现在末尾」。现在只认可信位置，不再看此刻选区停在哪——
         只要平台把字追加到了串尾、而人摆的光标还在中间，就把它搬回去。 */
      var tp = trustedPos(el, before);
      var s = tp ? tp.s : s0, e2 = tp ? tp.e : e0;
      if (s >= before.length || s >= d.at) return;    /* 本来就在句尾打，正当 */
      var fixed = before.slice(0, s) + d.ins + before.slice(e2);
      var back = s + d.ins.length;
      cstat.fling++; cstat.fix++;
      try { el.value = fixed; } catch (err) { return; }
      try { el.setSelectionRange(back, back); } catch (err) {}
      last = { el: el, v: fixed, s: back, e: back, at: Date.now() };
      pend = null;
      var put = function () {
        if (document.activeElement !== el || el.value !== fixed) return;
        if (el.selectionStart === back && el.selectionEnd === back) return;
        try { el.setSelectionRange(back, back); } catch (err) {}
      };
      requestAnimationFrame(put);
      setTimeout(put, 120);
    }

    /* 预防式纠位（2026-12-02 五修，用户：写信/聊天「光标在中间，字却进末尾」）：
       前四修都在**字落错之后**把字搬回来（case B / fixAppend）。这套有个死结：
       搬回字之后，输入法自己记着的插入点还在末尾——下一次落字又追加，而 DOM
       选区已经被我们摆回中间，于是屏幕上是「光标在中间、字在末尾」。
       这里在落字**之前**纠：beforeinput 到达时若
         · 是插字/删字这一类（不是组词，也不是整段替换），
         · 此刻选区被甩在串尾，
         · 而人摆的可信位置还在中间，
       就先把选区放回可信位置，再让平台落这一笔——插入点与可见光标同一个。
       现代 WebView（Chromium 60+／安卓 8 以上）都派 beforeinput；老内核不派时
       仍由 fixAppend 兜底，两条不是二选一。
       ⚠ 别在组词中动选区：组词中途改选区等于把输入法打断（组词起点由
         compositionstart 的 case A 处理）。 */
    var BI_FIX = {
      insertText: 1, insertFromPaste: 1, insertFromPasteAsQuotation: 1,
      insertFromDrop: 1, deleteContentBackward: 1, deleteContentForward: 1
    };
    /* 症状计数（诊断页「最近编辑」那一行读它）：平台甩了几次、我们纠了几次。
       只加计数器，不改任何行为——用户报「字跑末尾」时，这几个数就是判断
       「是平台在甩」还是「我们自己在搬」的唯一凭据。 */
    var cstat = { fling: 0, fix: 0, bi: 0, layout: 0 };
    XZ.caretStats = function () { return { fling: cstat.fling, fix: cstat.fix, bi: cstat.bi, layout: cstat.layout }; };
    document.addEventListener('beforeinput', function (e) {
      if (composingNow) return;
      if (!BI_FIX[e.inputType]) return;
      var el = field(e.target);
      if (!el || document.activeElement !== el) return;
      var v = el.value;
      if (!v) return;
      /* 选区不在末尾＝平台没甩，原样放行（正当的句尾输入也走这条） */
      if (el.selectionStart !== v.length || el.selectionEnd !== v.length) return;
      var tp = trustedPos(el, v);
      if (!tp || tp.s >= v.length) return;   /* 可信位置也在末尾＝正当追加 */
      cstat.fling++; cstat.bi++;
      try { el.setSelectionRange(tp.s, Math.min(tp.e, v.length)); } catch (err) {}
    }, true);

    /* 键盘弹起／版面重排之后把光标放回原处（2026-12-02 六修）。
       安卓 WebView 在「聚焦框所在版面重排」时（键盘弹起、壳高变化、我们补滚）
       会把光标甩到 value 末尾。这一枪落在**任何字落下来之前**，所以此时把
       选区放回去是安全的（没有组词在飞，输入法的插入点跟着 DOM 走）。
       只认四条同时成立：焦点还在这只框、值非空、此刻选区在末尾、可信位置在中间。
       由 viewport 在键盘量到新高度后调用（组词中它会自己先退出）。 */
    XZ.caretAfterLayout = function () {
      if (composingNow) return false;
      var el = field(document.activeElement);
      if (!el) return false;
      var v = el.value;
      if (!v) return false;
      if (el.selectionStart !== v.length || el.selectionEnd !== v.length) return false;
      var tp = trustedPos(el, v);
      if (!tp || tp.s >= v.length) return false;
      try { el.setSelectionRange(tp.s, Math.min(tp.e, v.length)); } catch (err) { return false; }
      cstat.fling++; cstat.layout++;
      return true;
    };

    document.addEventListener('compositionend', function (e) {
      composingNow = false;
      var b = base; base = null;
      var el = field(e.target);
      if (!b || !el || b.el !== el) return;
      var v = el.value;
      if (!v || v === b.v) {
        /* ⚠ 2026-12-03（iQOO Neo7）：有些输入法先派 compositionend、下一拍才把
           字写进 value。旧代码在这里直接丢掉 base，随后那一笔 input 只能靠 last
           （往往还停在更早的一串上），追加段就留在末尾。把这次的起点留 4 秒，
           fixAppend 会用得上。 */
        pend = { el: el, v: b.v, s: b.s, e: b.e, at: Date.now() };
        return;                                    /* 取消组词／落字晚一拍 */
      }
      var d = pureInsert(b.v, v);
      if (!d || !d.ins) return;                    /* 替换/删除，不猜 */
      var caret = d.at + d.ins.length;             /* 这一笔本来该停的位置 */
      var atEnd = el.selectionStart === v.length && el.selectionEnd === v.length;
      if (d.at < b.v.length) {
        /* 字插在中间（插对了）——只有光标被甩到末尾时补一下，不动字 */
        if (!atEnd || caret >= v.length) { last = { el: el, v: v, s: el.selectionStart, e: el.selectionEnd, at: Date.now() }; pend = null; return; }
        try { el.setSelectionRange(caret, caret); } catch (err) {}
        last = { el: el, v: v, s: caret, e: caret, at: Date.now() };
        pend = null;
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
      if (b.s >= b.v.length || b.s >= d.at) { last = { el: el, v: v, s: el.selectionStart, e: el.selectionEnd, at: Date.now() }; pend = null; return; }
      var fixed = b.v.slice(0, b.s) + d.ins + b.v.slice(b.e);
      var back = b.s + d.ins.length;          /* 搬回来之后光标该停的位子 */
      try { el.value = fixed; } catch (err) { return; }
      try { el.setSelectionRange(back, back); } catch (err) {}
      last = { el: el, v: fixed, s: back, e: back, at: Date.now() };
      pend = null;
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

  /* ---------- 数字输入框换血（2026-12-03，iQOO Neo 7 用户报）----------
     病根（桌面探针 _scratch/probe_num_reverse.cjs 复现）：input[type=number]
     的选区 API 整个是废的——selectionStart 恒 null、setSelectionRange 当场抛
     InvalidStateError。移动端输入法／文本插入路径拿不到插入点，新字一律落在
     开头：输 15 落成 51、输 1440 落成 0441（unity-webview #1132 红米同款，
     桌面 CDP insertText 同样复现，不是某家 ROM 的锅）。值是真的倒了，
     「弹出去又是 15」是面板重开时从配置重画、颠倒的那串没被保存。
     绕法＝全站不再用原生 number 编辑器：落到 DOM 的 number 一律换成
     type=text + inputmode=decimal（数字键盘照旧），钳制本来就在各 change
     回调里用 Number+Math.max/min 做，业务一字不改。
     三道闸：首扫 ＋ focusin 兜漏网 ＋ MutationObserver 兜后画的面板
     （本站面板全是运行时现画的，observer 才是主力）。
     2026-12-03（红米 Turbo 4 Pro · via 浏览器「等待时长秒数回弹」）再加两条
     全站口径，见下面 ① ②；面板自己那套（回话节奏）是 ③。 */
  (function () {
    /* 安卓 WebView（2026-12-24，小米 18 Pro · HyperOS 4 / WebView 149）：
       「点输入框屏幕会闪，改设置概率那些也是」。程序 select() 一选全屏就弹系统
       「剪切 / 复制 / 全选 / 朗读」浮动条＋绿色选区把手，还常把滚动容器拽走一截
       （安卓上 select 的选区滚动与键盘弹起后的自动滚动打架，读作闪一下）。
       安卓上**不再调用 select()**：改成「聚焦后第一笔按键整串替换」——beforeinput
       拦下第一笔插入/删除直接写整串（体感仍是点进来打数字就替换），不弹选择条、
       不碰滚动。桌面 / iOS 照旧走 select()＋滚动护栏（那条 iOS 上弹的补丁不动）。
       ⚠ 程序改 value 不触发原生 change：第一笔替换后单字符失焦时浏览器不发
         change（实测），所以失焦时补发一次（原生已发过就不重复发）。 */
    var ANDROID = /Android/i.test(String(navigator.userAgent || ''));
    function swap(el) {
      if (!el || el.nodeType !== 1 || el.tagName !== 'INPUT' || el.type !== 'number') return;
      try { el.type = 'text'; } catch (e) { return; }
      el.__xzNum = 1;
      if (!el.getAttribute('inputmode')) el.setAttribute('inputmode', 'decimal');
      if (ANDROID) {
        el.addEventListener('focus', function () {
          this.__xzFresh = 1; this.__xzTouched = 0; this.__xzChgSeen = 0;
          this.__xzOrig = this.value;
        });
        el.addEventListener('compositionstart', function () { this.__xzFresh = 0; });
        el.addEventListener('beforeinput', function (e) {
          var t = this;
          if (!t.__xzFresh) return;
          var it = (e && e.inputType) || '';
          if (it === 'insertText') {
            var d = e.data;
            if (d == null || d === '') return;
            e.preventDefault();
            t.__xzFresh = 0; t.__xzTouched = 1;
            try { t.value = d; } catch (e1) {}
            try { t.setSelectionRange(t.value.length, t.value.length); } catch (e2) {}
            try { t.dispatchEvent(new Event('input', { bubbles: true })); } catch (e3) {}
            return;
          }
          if (it === 'deleteContentBackward' || it === 'deleteContentForward' || it === 'deleteByCut') {
            e.preventDefault();
            t.__xzFresh = 0; t.__xzTouched = 1;
            try { t.value = ''; } catch (e1) {}
            try { t.setSelectionRange(0, 0); } catch (e2) {}
            try { t.dispatchEvent(new Event('input', { bubbles: true })); } catch (e3) {}
            return;
          }
          if (it !== 'insertCompositionText' && it !== 'insertFromPaste' && it !== 'insertReplacementText') t.__xzFresh = 0;
        });
        el.addEventListener('change', function () { this.__xzChgSeen = 1; });
        el.addEventListener('blur', function () {
          var t = this;
          t.__xzFresh = 0;
          if (!t.__xzTouched) return;
          t.__xzTouched = 0;
          if (t.value === t.__xzOrig) return;
          /* 原生 change 紧跟 blur 之后派（同步）；它没来才由我们补发 */
          setTimeout(function () {
            if (t.__xzChgSeen) { t.__xzChgSeen = 0; return; }
            try { t.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
          }, 0);
        });
        return;
      }
      /* ① 点进来先全选：手机上再打数字是替换，不是接在旧数后面。
         聚焦的默认动作在 focus 回调之后才把光标摆到末尾，所以等一拍再选。
         2026-12-24（用户：「在设置里修改数值时，屏幕会莫名其妙上弹」）：
         程序 select() 会让浏览器/WebView 把选区滚进视野——设置里那只框上面还有
         整段表单，一选就把滚动容器（或可视区）往上拽一截，读作屏幕上弹。
         select 只是替用户全选，不该带任何滚动：先记下所有可滚祖先与页面滚动，
         选完立刻还原（下一帧与 120ms 再兜一次，防平台晚一拍又拉走）。 */
      el.addEventListener('focus', function () {
        var t = this;
        setTimeout(function () {
          if (document.activeElement !== t) return;
          var box = [], n = t;
          while (n && n.nodeType === 1) {
            /* 滚在 0 的祖先也要记：select 正是可能把它从 0 拽下去 */
            if (n.scrollTop || n.scrollLeft || n.scrollHeight > n.clientHeight + 1 ||
                n.scrollWidth > n.clientWidth + 1) {
              box.push([n, n.scrollTop, n.scrollLeft]);
            }
            n = n.parentElement;
          }
          var sx = window.scrollX || 0, sy = window.scrollY || 0;
          var put = function () {
            for (var i = 0; i < box.length; i++) {
              var b = box[i];
              try {
                if (b[0].scrollTop !== b[1]) b[0].scrollTop = b[1];
                if (b[0].scrollLeft !== b[2]) b[0].scrollLeft = b[2];
              } catch (e) {}
            }
            try {
              if ((window.scrollX || 0) !== sx || (window.scrollY || 0) !== sy) {
                if (typeof window.scrollTo === 'function') window.scrollTo(sx, sy);
              }
            } catch (e2) {}
          };
          try { t.select(); } catch (e) {}
          put();
          if (window.requestAnimationFrame) requestAnimationFrame(put);
          setTimeout(put, 120);
        }, 0);
      });
    }
    function scanRoot(root) {
      if (!root || root.nodeType !== 1) return;
      swap(root);
      if (root.querySelectorAll) {
        var n;
        try { n = root.querySelectorAll('input[type="number"]'); } catch (e) { return; }
        for (var i = 0; i < n.length; i++) swap(n[i]);
      }
    }
    try { scanRoot(document); } catch (e) {}
    document.addEventListener('focusin', function (e) {
      swap(e.target);
      var el = e.target;
      if (el && el.nodeType === 1 && el.tagName === 'INPUT' && el.__xzNum) el.__xzPrev = el.value;
    }, true);
    /* ② 空框不许被当成 0／下限：各面板的回调几乎都写着 `+this.value || 默认`，
       安卓输入法在清空、换焦点时会先派一发空串 change —— 那一下把 1/0/下限
       填回框里，用户接着打的两位数就接在后面（30 → 130，红米那条就是这个）。
       这里在**捕获阶段**（各面板回调之前）拦下：空/非数就挡住这一发 change，
       框保持空着等用户接着打，存档那一格一个字不动，只说一句要填什么。
       `data-xz-blank-ok` 的框（背景音「空＝不定时」、音量、金额输入框）照旧放行。
       ⚠ 别改成「填回聚焦时的值」——那又会回到 130（清空→回填 1→打 30）。
       ⚠ 只在捕获阶段 stopPropagation，不 preventDefault：别的输入框行为不变。 */
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || el.nodeType !== 1 || el.tagName !== 'INPUT' || !el.__xzNum) return;
      if (el.hasAttribute('data-xz-blank-ok')) return;
      var raw = String(el.value == null ? '' : el.value).trim();
      if (raw && isFinite(Number(raw))) return;
      e.stopPropagation();
      if (typeof XZ.toast !== 'function') return;
      if (!String(el.__xzPrev == null ? '' : el.__xzPrev).trim()) return;
      var lo = el.getAttribute('min'), hi = el.getAttribute('max');
      XZ.toast(lo != null && hi != null
        ? '没改 · 这里要填 ' + lo + '~' + hi + ' 的数字'
        : '没改 · 这里要填数字');
    }, true);
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var nodes = muts[i].addedNodes;
          for (var j = 0; j < nodes.length; j++) scanRoot(nodes[j]);
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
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
    /* 2026-12-26：fill 同时钉在 <svg> 与 <path> 上，不依赖 transform 的 <g>
       向上继承 currentColor —— 个别安卓 Chrome 内核在缩放 <g> 上丢 currentColor，
       头像圆牌就成一片空白（APK WebView 正常、网页空白）。 */
    return '<svg viewBox="0 0 40 40" aria-hidden="true" preserveAspectRatio="xMidYMid meet" fill="currentColor">' +
      '<g transform="translate(5 5) scale(1.25)" fill="currentColor">' +
      '<path fill="currentColor" d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/>' +
      '</g></svg>';
  };
  /* 坏头像图回默认人形（2026-12-26 小米 18 Pro Chrome 网页头像空白）：
     存档里留着坏 data:image／迁移后丢图的 <img> 会占着圆牌一片空白，不落回
     XZ.face()。error 不冒泡，用 document 捕获统一兜；只认 faceHTML／meHTML
     打过 data-xz-ava 标记的头像图，替换一次即止，不碰别的图片。 */
  XZ.avaImg = function (src) {
    return '<img data-xz-ava="1" src="' + src + '" alt="">';
  };
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('error', function (e) {
      var t = e && e.target;
      if (!t || t.tagName !== 'IMG' || t.getAttribute('data-xz-ava') !== '1') return;
      if (t.__xzFaceFallback) return;
      t.__xzFaceFallback = 1;
      var box = t.parentNode;
      if (!box || typeof XZ.face !== 'function') return;
      try {
        var wrap = document.createElement('span');
        wrap.innerHTML = XZ.face();
        if (wrap.firstChild) box.replaceChild(wrap.firstChild, t);
      } catch (err) {}
    }, true);
  }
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
      if (groupAva) return XZ.avaImg(groupAva);
      var cells = XZ.membersOf(c.id).slice(0, 4).map(function (mm) {
        var ava = '';
        var list = XZ.contacts();
        for (var i = 0; i < list.length; i++) {
          if (list[i].id === mm.id) { ava = safeSrc(list[i].avatar); break; }
        }
        return '<span class="gava-cell">' + (ava ? XZ.avaImg(ava) : XZ.face()) + '</span>';
      });
      if (!cells.length) return XZ.face();
      return '<span class="group-ava g' + cells.length + '">' + cells.join('') + '</span>';
    }
    var a = safeSrc(c.avatar);
    return a ? XZ.avaImg(a) : XZ.face();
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
    return a ? XZ.avaImg(a) : XZ.face();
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
    /* ① 正文：聊天记录、字卡卡面、信件、牌面、抽屉里那些卡、纸飞机摊开的纸条（主字卡原文） */
    '.msg', '.msg-bubble', '.askc', '.cd-card', '.cd-body', '#libBody',
    '.lt-paper', '.mail-row', '.letter-full', '.pk-i',
    '.pt-note-card-tx',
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

  /* ---------- 搜索别名（商场／外卖共用，2027-01-02） ----------
     只做「明确的别名词 → 货品/菜单里常用的叫法」定向扩展，不做全组互等：
     搜「面条／拉面」能找到「面」，搜「面」却不会把「面包／面具」全翻出来。
     繁简／大小写先走 XZ.lang.norm 归一，简体内 norm 原样返回。 */
  XZ.SEARCH_ALIAS = {
    '围脖': ['围巾'], '领巾': ['围巾'], '围巾': ['围脖'],
    '珍珠奶茶': ['奶茶'], '波霸': ['奶茶'], '珍珠': ['奶茶'], '果茶': ['奶茶'],
    '水饺': ['饺子', '蒸饺'], '饺子': ['蒸饺', '水饺'], '蒸饺': ['饺子'], '锅贴': ['饺子'],
    '面条': ['面'], '拉面': ['面'], '阳春面': ['面'], '拌面': ['面'],
    '稀饭': ['粥'], '肉包': ['包子'], '菜包': ['包子'],
    '拿铁': ['咖啡'], '美式': ['咖啡'], '卡布奇诺': ['咖啡'],
    '雨伞': ['伞'], '折叠伞': ['伞'], '太阳伞': ['伞'],
    '手霜': ['护手霜'], '护手': ['护手霜'],
    '移动电源': ['充电宝'], '充电线': ['数据线'],
    '创口贴': ['创可贴'], '邦迪': ['创可贴'],
    '保温壶': ['保温杯'], '水杯': ['杯'],
    '棒球帽': ['帽子'], '渔夫帽': ['帽子'], '毛线帽': ['帽子'],
    '盖浇饭': ['盖饭'], '冒菜': ['麻辣烫'], '煎饼果子': ['煎饼'],
    '耳麦': ['耳机'], '甜品': ['甜点'], '小食': ['小吃'], '汽水': ['饮料']
  };
  XZ.searchVariants = function (term) {
    var t = String(term == null ? '' : term).trim();
    if (XZ.lang && XZ.lang.norm) t = XZ.lang.norm(t);
    t = t.toLowerCase();
    if (!t) return [];
    var out = [t], ex = XZ.SEARCH_ALIAS[t] || [];
    ex.forEach(function (x) {
      var v = (XZ.lang && XZ.lang.norm ? XZ.lang.norm(x) : x).toLowerCase();
      if (v && out.indexOf(v) < 0) out.push(v);
    });
    return out;
  };
  /* 单词命中（含别名）；matchFn 可传 XZ.lang.match 以沿用商场繁简口径。 */
  XZ.searchTermHit = function (hay, term, matchFn) {
    var vs = XZ.searchVariants(term);
    for (var i = 0; i < vs.length; i++) {
      if (matchFn ? matchFn(hay, vs[i]) : String(hay || '').toLowerCase().indexOf(vs[i]) >= 0) return true;
    }
    return false;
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

  /* ---------- 缩放画图：竖长图不再画成一张空白（2026-12-27） ----------
     用户（iQOO Neo7）：「发长图会看不见内容，图片显示是一片空白，正常长度的图片可以显示」。
     病根：readImageScaled 把原图 drawImage 进小画布时，个别安卓机型（硬件加速画布 +
     高画质重采样 + 竖长原图）会画出整张全透明画布，toDataURL 编出的 WebP 也是全透明；
     字节存进本机后，聊天里只剩一个透出气泡底色的空白框。
     做法：竖长图/超大图先用软件画布（willReadFrequently）画；画完抽检像素——
     全透明就依次换 createImageBitmap 缩放、竖条分段画再试；还画不出来且原图不大
     就直接交回原图，宁可大一点也绝不存一张空白图。
     正常尺寸的图仍走原来的快路（GPU 画布 + high），画质与速度不变。 */
  function canvasHasInk(c) {
    if (!c || !c.width || !c.height) return false;
    try {
      var w = c.width, h = c.height;
      /* 大画布（背景图最多 2560 长边）不整张读回：缩到 128×128 探针抽检，
         省掉十几 MB 的 ImageData 与安卓上的一次大拷贝。 */
      if (w * h > 1000000) {
        var p = document.createElement('canvas');
        p.width = 128; p.height = 128;
        var pg = null;
        try { pg = p.getContext('2d', { willReadFrequently: true }); } catch (e0) { pg = null; }
        if (!pg) pg = p.getContext('2d');
        if (!pg) return true;
        try { pg.imageSmoothingEnabled = true; } catch (e1) {}
        pg.drawImage(c, 0, 0, 128, 128);
        var pd = pg.getImageData(0, 0, 128, 128).data;
        for (var k = 3; k < pd.length; k += 4) {
          if (pd[k] > 2) return true;
        }
        return false;
      }
      var g = c.getContext('2d', { willReadFrequently: true }) || c.getContext('2d');
      if (!g) return true;
      var d = g.getImageData(0, 0, w, h).data;
      var step = Math.max(1, Math.round(Math.sqrt((w * h) / 24000)));
      var stride = step * 4;
      for (var i = 3; i < d.length; i += stride) {
        if (d[i] > 2) return true;
      }
      return false;
    } catch (e) { return true; }   /* 读不了像素（个别老内核）就按画出来了算，别误伤 */
  }
  function drawScaledCanvas(img, sw, sh, tw, th, how) {
    var c = document.createElement('canvas');
    c.width = tw; c.height = th;
    var g = null;
    try {
      g = (how === 'soft' || how === 'tile')
        ? c.getContext('2d', { willReadFrequently: true })
        : c.getContext('2d');
    } catch (e) { g = null; }
    if (!g) { try { g = c.getContext('2d'); } catch (e2) { g = null; } }
    if (!g) return null;
    /* 缩图默认是 low：三千像素缩到两千，边缘会先被拍扁一道。
       high 让浏览器按面积平均，细线（窗格、发丝）才留得住。 */
    try { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; } catch (e3) {}
    try {
      if (how === 'tile') {
        /* 竖条分段：一次只画 1024px 高的一条，避开整张竖长图进 GPU 纹理。 */
        var band = Math.max(256, Math.min(sh, 1024));
        for (var sy = 0; sy < sh; sy += band) {
          var sy2 = Math.min(sh, sy + band);
          var dy0 = Math.floor((sy * th) / sh);
          var dy1 = Math.min(th, Math.ceil((sy2 * th) / sh));
          if (dy1 <= dy0) dy1 = Math.min(th, dy0 + 1);
          g.drawImage(img, 0, sy, sw, sy2 - sy, 0, dy0, tw, dy1 - dy0);
        }
      } else {
        g.drawImage(img, 0, 0, tw, th);
      }
    } catch (e4) { return null; }
    return c;
  }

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
        var sw = img.naturalWidth || img.width || 0, sh = img.naturalHeight || img.height || 0;
        if (!sw || !sh) { if (onErr) onErr(new Error('这张图打不开')); return; }
        var k = Math.min(1, 240 / Math.max(sw, sh));
        var tw = Math.max(1, Math.round(sw * k));
        var th = Math.max(1, Math.round(sh * k));
        function enc(c) {
          if (!c) return '';
          try { return c.toDataURL('image/jpeg', 0.82); } catch (e) { return ''; }
        }
        /* 竖长头像/配图同 readImageScaled：先软件画布，空白就分段画，再不行交回原图 */
        var tries = (sh > sw * 1.6 || Math.max(sw, sh) > 4096) ? ['soft', 'tile'] : ['plain', 'soft', 'tile'];
        var last = null;
        for (var i = 0; i < tries.length; i++) {
          var c = drawScaledCanvas(img, sw, sh, tw, th, tries[i]);
          if (!c) continue;
          last = c;
          if (canvasHasInk(c)) { cb(enc(c) || fr.result); return; }
        }
        if (last && fr.result && String(fr.result).length > 12 * 1024 * 1024) { cb(enc(last) || fr.result); return; }
        cb(fr.result);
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

  /* ---------- 动图（2026-12-06 用户报「表情包莫名其妙不支持动图」） ----------
     病根：上面这几条读图都先 drawImage 进 canvas 再 toDataURL，动图过这一道只剩第一帧。
     GIF／APNG／动画 WebP 只要**字节原样留着**，<img src> 自己就会动，不需要额外播放器。
     识别按文件头（不信扩展名与 MIME：文件管理器常给空 type 或 image/jpeg）：
       GIF  → GIF87a / GIF89a
       APNG → PNG 签名 + acTL 块（必须在 IDAT 之前，扫文件头一段就够）
       WebP → RIFF....WEBP + ANIM 块
     ⚠ 2026-12-12（用户：「正常应该不受限制啊」）：**不再给动图设大小上限**。
     以前 6MB 以上一律压成静图，用户带的动图刚好过线就没法用。
     现在按大小分两条路：
       小动图（≤ ANIM_BLOB_MIN）→ 回 dataURL（内联兜底、缩略预览要它）；
       大动图（> ANIM_BLOB_MIN）→ 直接回 File/Blob，调用方原字节进 IDB，
         不经 base64——读一次、写库再解一次的内存都省掉。
     ANIM_INLINE_MAX 只管「IDB 写不进时还兜不兜内联」：大动图不铺内联，
     否则同住 5MB 的 localStorage 存档会被一张图顶爆。 */
  XZ.ANIM_BLOB_MIN = 1 * 1024 * 1024;
  XZ.ANIM_INLINE_MAX = 6 * 1024 * 1024;
  XZ.animKindOf = function (buf) {
    var b;
    try { b = (buf instanceof Uint8Array) ? buf : new Uint8Array(buf); } catch (e) { return ''; }
    if (!b || b.length < 12) return '';
    /* GIF87a / GIF89a */
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'gif';
    var n = Math.min(b.length, 200000);
    /* PNG（APNG）：acTL 是动画控制块，出现在第一个 IDAT 之前 */
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) {
      for (var i = 8; i + 3 < n; i++) {
        if (b[i] === 0x61 && b[i + 1] === 0x63 && b[i + 2] === 0x54 && b[i + 3] === 0x4C) return 'apng';
      }
      return '';
    }
    /* WebP：RIFF....WEBP，动画那张一定带 ANIM 块 */
    if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
        b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
      for (var j = 12; j + 3 < n; j++) {
        if (b[j] === 0x41 && b[j + 1] === 0x4E && b[j + 2] === 0x49 && b[j + 3] === 0x4D) return 'webp';
      }
    }
    return '';
  };

  /* 大一点的图（背景照、配图）：压到 maxPx 再进 data。
     opts.anim（2026-12-06）：表情包/聊天图这一路——文件是 GIF/APNG/动画 WebP 就
     **原样留字节**（2026-12-12 起不设大小上限），不画 canvas；其余颜色与尺寸照旧压缩。
     大动图直接交回 File/Blob（见上），小动图仍回 dataURL。 */
  XZ.readImageScaled = function (file, maxPx, cb, onErr, opts) {
    /* 压缩那一路：正常尺寸走原来的快路，竖长图另走安全画法（见上 canvasHasInk 注释） */
    function compress() {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          var sw = img.naturalWidth || img.width || 0, sh = img.naturalHeight || img.height || 0;
          if (!sw || !sh) { if (onErr) onErr(new Error('这张图打不开')); return; }
          var k = Math.min(1, maxPx / Math.max(sw, sh));
          var tw = Math.max(1, Math.round(sw * k));
          var th = Math.max(1, Math.round(sh * k));
          function enc(c) {
            if (!c) return '';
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
              return out;
            } catch (e) { return ''; }
          }
          function deliver(c) {
            var out = enc(c);
            cb(out || fr.result);
          }
          var lastC = null;
          function accept(c) {
            if (!c) return false;
            lastC = c;
            if (!canvasHasInk(c)) return false;
            deliver(c);
            return true;
          }
          /* 安全路（竖长图/大图/快路画成空白）：软件画布 → createImageBitmap 缩放 → 竖条分段 → 原图 */
          function nextSafe(stage) {
            if (stage === 0) {
              if (!accept(drawScaledCanvas(img, sw, sh, tw, th, 'soft'))) nextSafe(1);
              return;
            }
            if (stage === 1) {
              if (typeof createImageBitmap === 'function') {
                var bmP = null;
                try {
                  bmP = createImageBitmap(img, { resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
                } catch (e) { bmP = null; }
                if (bmP && typeof bmP.then === 'function') {
                  bmP.then(function (bm) {
                    var c = null;
                    try {
                      c = document.createElement('canvas');
                      c.width = tw; c.height = th;
                      var cg = null;
                      try { cg = c.getContext('2d', { willReadFrequently: true }); } catch (e) { cg = null; }
                      if (!cg) cg = c.getContext('2d');
                      if (cg) {
                        try { cg.imageSmoothingEnabled = true; cg.imageSmoothingQuality = 'high'; } catch (e) {}
                        cg.drawImage(bm, 0, 0, tw, th);
                      } else c = null;
                    } catch (e) { c = null; }
                    try { if (bm && bm.close) bm.close(); } catch (e) {}
                    if (!accept(c)) nextSafe(2);
                  }, function () { nextSafe(2); });
                  return;
                }
              }
              nextSafe(2);
              return;
            }
            if (stage === 2) {
              if (!accept(drawScaledCanvas(img, sw, sh, tw, th, 'tile'))) {
                /* 全都画不出像素：原图不大就交回原图（透明图也能照常显示），
                   原图太大再退回最后一版画布，至少别把选图卡死。 */
                if (fr.result && String(fr.result).length <= 12 * 1024 * 1024) { cb(fr.result); return; }
                if (lastC) { deliver(lastC); return; }
                if (onErr) onErr(new Error('这张图压不出来'));
              }
            }
          }
          var risk = (sh > sw * 1.6) || Math.max(sw, sh) > 4096;
          if (!risk) {
            if (accept(drawScaledCanvas(img, sw, sh, tw, th, 'plain'))) return;
            nextSafe(0);
          } else {
            nextSafe(0);
          }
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
    }

    /* 不要动图旁路（头像、壁纸这些）就还是老路 */
    if (!(opts && opts.anim) || !file || !file.size || !file.slice) { compress(); return; }
    var settled = false;
    /* 先看文件头：不是动图／读不出来，都落回压缩那一路 */
    function fallback() { if (settled) return; settled = true; compress(); }
    var head = new FileReader();
    head.onerror = fallback;
    head.onload = function () {
      var kind = '';
      try { kind = XZ.animKindOf(head.result); } catch (e) {}
      if (!kind) { fallback(); return; }
      if (settled) return;
      settled = true;
      /* 大动图：把 File 原样交回（它本身就是 Blob），调用方直接进 IDB。
         不在这里 readAsDataURL——大图 base64 一进一出，内存翻两倍还多。 */
      if (file.size > XZ.ANIM_BLOB_MIN) { cb(file); return; }
      /* 小动图原样读成 dataURL：一个字节都不动，GIF 的帧与循环信息才留得住 */
      var raw = new FileReader();
      raw.onload = function () { cb(raw.result); };
      raw.onerror = function () { if (onErr) onErr(new Error('这张动图读不出来')); };
      try { raw.readAsDataURL(file); } catch (e) { if (onErr) onErr(e); }
    };
    try { head.readAsArrayBuffer(file.slice(0, 200000)); } catch (e) { fallback(); }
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
    if (key && XZ.media && (XZ.media.src || XZ.media.src)) {
      Promise.resolve((XZ.media.src || XZ.media.src)(key)).then(function (u) {
        if (u && gen === chatPicGen) paintVar('--cx-img', u, 'data-cx');
      }).catch(function () {});
      return;
    }
    paintVar('--cx-img', XZ.pics().chuanxun, 'data-cx');
  };

  /* 通话背景（2026-11-29）：美化「背景」那一块自己传的一张，铺在通话层 .call-bg 上。
     字节跟壁纸同一条路进 IndexedDB，data 里只留钥匙；没传就把变量摘掉，
     通话层 CSS 会回落到旧的「聊天的图」——老账号不用动也能照旧显示。 */
  XZ.applyCallPic = function (cid) {
    var gen = ++callPicGen;
    /* cid 可点名（2026-12-02）：开拨那一刻按**被叫那一位**再落一次，
       别只靠启动/换人时挂在根上那一份——从通话记录、通知、小窗接回来时
       当前会话未必是被叫的人，根上的图就会是上一位的（或压根没挂上）。 */
    var L = (XZ.lookOf && XZ.lookOf(cid || (XZ.contactId ? XZ.contactId() : ''))) || {};
    var CB = (L.callbg && typeof L.callbg === 'object') ? L.callbg : {};
    var key = CB.key || '';
    if (key && XZ.media && (XZ.media.src || XZ.media.src)) {
      Promise.resolve((XZ.media.src || XZ.media.src)(key, CB.inline || undefined)).then(function (u) {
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
  /* css（2026-12-08）：自由写的 CSS 也按人各记一份——`{card:'', pages:{letter:'',…}}`。
     它跟外观那几组同族：换一位是另一套，方案库里整套带走，改「全部」写全局默认。
     卡片 CSS 与「其它页面 CSS」都落在这里（见 custom-look.js 的 XZ.LookCss）。 */
  var LOOK_GROUPS = ['cust', 'ext', 'bg', 'callbg', 'me', 'ta', 'radius', 'qstyle', 'veil', 'css'];
  function lookRoot() {
    var d = XZ.data;
    d.settings = d.settings || {};
    var L = d.settings.look;
    if (!L || typeof L !== 'object') L = d.settings.look = {};
    /* 老档没有 glass 这一格：补上出厂值（缺键不落盘也无妨，applyLook 同口径兜底）。 */
    if (!L.glass || typeof L.glass !== 'object' || Array.isArray(L.glass)) {
      L.glass = { on: true, pct: 72 };
    } else {
      if (L.glass.on === undefined) L.glass.on = true;
      if (!(typeof L.glass.pct === 'number' && isFinite(L.glass.pct))) L.glass.pct = 72;
      L.glass.pct = Math.max(0, Math.min(100, L.glass.pct));
    }
    return L;
  }
  XZ.lookRoot = lookRoot;
  /* 全站透明玻璃配置的唯一读口（默认开 / 72%；pct 0~100，100＝实色）。 */
  XZ.glassCfg = function (cid) {
    var L = (cid && XZ.lookOf) ? XZ.lookOf(cid) : lookRoot();
    var G = (L && L.glass && typeof L.glass === 'object') ? L.glass : {};
    var on = G.on !== false;
    var pct = (typeof G.pct === 'number' && isFinite(G.pct)) ? G.pct : 72;
    return { on: on, pct: Math.max(0, Math.min(100, Math.round(pct))) };
  };
  /* 写全站玻璃设置：on / pct 任一缺省就保留原值；写完落盘并重铺变量。 */
  XZ.glassSet = function (patch) {
    var L = lookRoot();
    var cur = XZ.glassCfg();
    var G = (L.glass && typeof L.glass === 'object') ? L.glass : (L.glass = {});
    if (patch && typeof patch === 'object') {
      if (typeof patch.on === 'boolean') G.on = patch.on;
      if (typeof patch.pct === 'number' && isFinite(patch.pct)) {
        G.pct = Math.max(0, Math.min(100, Math.round(patch.pct)));
      }
    }
    if (!(typeof G.pct === 'number' && isFinite(G.pct))) G.pct = cur.pct;
    if (G.on === undefined) G.on = cur.on;
    XZ.save();
    if (XZ.applyLook) XZ.applyLook(XZ.contactId ? XZ.contactId() : '');
    return XZ.glassCfg();
  };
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
  /* 摘掉某一位在某一组里的覆盖键（2026-12-03）。
     为什么要有这一枚：`lookOf(cid)` 是「全局 ← 这一位覆盖」，覆盖组里只要有一个键，
     它就一直盖着全局。改「全部」时若只写全局、不动这位的覆盖，就会出现
     「面板读数变了、聊天页不动、每行 ↺ 也『回到随主题』却没反应」——用户
     原话「用了没有反应 / 数值和我拖的对不上 / 无法恢复默认数值」。
     keys：
       · 数组＝对象组里要摘的键，支持 `chrome.head` 这种点号路径；
       · null/undefined＝整组是标量（me/ta/qstyle…），整组摘掉。
     只摘这一位、只摘点名的键，别的联系人自己的设置一个都不碰。
     返回是否真删了；调用方负责 save()/applyLook()（这样能跟同一次写入合并成一次落盘）。 */
  XZ.lookDropBy = function (cid, group, keys) {
    var all = XZ.data && XZ.data.settings && XZ.data.settings.lookByCid;
    var by = all && cid ? all[cid] : null;
    if (!by || by[group] === undefined) return false;
    if (!Array.isArray(keys)) {
      delete by[group];
    } else {
      var o = by[group];
      if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
      var hit = false;
      keys.forEach(function (k) {
        var parts = String(k).split('.');
        var deeps = [o];
        for (var i = 0; i < parts.length - 1; i++) {
          var nx = deeps[i][parts[i]];
          if (!nx || typeof nx !== 'object' || Array.isArray(nx)) return;
          deeps.push(nx);
        }
        var leaf = parts[parts.length - 1];
        if (deeps[deeps.length - 1][leaf] === undefined) return;
        delete deeps[deeps.length - 1][leaf];
        hit = true;
        /* 空壳往上收：chrome.head 摘掉后 chrome 空了，别留一个空对象挂在覆盖里 */
        for (var j = deeps.length - 1; j > 0; j--) {
          if (Object.keys(deeps[j]).length) break;
          delete deeps[j - 1][parts[j - 1]];
        }
      });
      if (!hit) return false;
      if (!Object.keys(o).length) delete by[group];
    }
    if (!Object.keys(by).length) delete all[cid];
    return true;
  };
  /* 这一位有没有自己的覆盖（美化面板那句提示用）。 */
  XZ.lookHasOwn = function (cid) {
    var all = XZ.data && XZ.data.settings && XZ.data.settings.lookByCid;
    var by = all && cid ? all[cid] : null;
    return !!(by && Object.keys(by).length);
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
  /* 侧边栏顶部显示的联系人（2026-12-15）：当前会话是单聊就返回它；当前是群聊就返回
     上一个单聊联系人（data.lastSingleCid，失效时退第一位单聊）。群聊本身不在顶部露面。 */
  XZ.heroContactId = function () {
    var id = XZ.contactId();
    var list = XZ.contacts();
    var i, hit = null;
    for (i = 0; i < list.length; i++) if (list[i].id === id) { hit = list[i]; break; }
    if (hit && hit.kind !== 'group') return id;
    var last = XZ.data.lastSingleCid;
    if (last) for (i = 0; i < list.length; i++) if (list[i].id === last && list[i].kind !== 'group') return last;
    for (i = 0; i < list.length; i++) if (list[i].kind !== 'group') return list[i].id;
    return id;
  };

  /* 「拍一拍」那一行怎么念（言字卡 _pokeTransform 同口径，但本站只有你和他）。
     库里那张卡写的是一句**动作**，主语留给这里拼：
       action=''            → 只是拍一下
       我拍他：我的称呼 + 动作，句里的「你」换成他的名字
       他拍我：名字 + 动作，句里的「你」换成我的称呼
     「我」的人称照聊天页口径走 XZ.meName(cid)：没设昵称＝「我」，
     设了昵称就显示昵称（2026-11-19，别再写死「你」）。
     名字是**现取**的，改了名历史那几行跟着改；记录里只存动作原文。
     ⚠ 发送格式（2026-12-04 用户：「默认会转换格式，不能按原文发」）：
       std  标准：加主语、把「你」换成对方称呼（老口径，缺省）
       raw  原文：卡上写什么就念什么，不加主语、不换「你」
       subj 加名字：加主语，句里的「你」同样换成对方称呼（只留空格与标准区分）
       tpl  自定义：{我}{TA}{拍}{被拍}{动作} 五个占位符自己拼（{动作} 里的「你」也换成对方）
     格式与模板由发送那一刻记在消息上（m.pokeFmt/m.pokeTpl），历史不跟着改版跳。
     ⚠ 2026-12-16 用户：「我使用拍一拍人称还是错误显示成联系人使用拍一拍」——
       subj / tpl 以前保留卡上的「你」，发出去就成了「我的昵称 把你抱在怀里」，
       读起来像对方拍了我。现在这两档也把「你」按方向换成对方称呼；原文 raw 仍原样。 */
  XZ.POKE_FMTS = ['std', 'raw', 'subj', 'tpl'];
  XZ.POKE_FMT_NAME = { std: '标准', raw: '原文', subj: '加名字', tpl: '自定义' };
  XZ.POKE_TPL_DEF = '{拍} {动作}';
  /* 这一组自己绑过哪一档（没绑＝''，跟着全局默认）。
     字卡库的组设置与聊天页面板的只读行都按这一口判，别各抄一份 map 查法。 */
  XZ.pokeFmtBound = function (gid) {
    var s = (XZ.data && XZ.data.settings) || {};
    var map = (s.pokeFmtByGroup && typeof s.pokeFmtByGroup === 'object') ? s.pokeFmtByGroup : {};
    var fmt = gid ? map[gid] : '';
    return XZ.POKE_FMTS.indexOf(fmt) >= 0 ? fmt : '';
  };
  /* 这一下用哪套格式：分组里绑过就听分组的，否则跟全局默认。
     gid 为空（「只是拍一拍」/现写一句）＝只认全局。 */
  XZ.pokeFmtCfg = function (gid) {
    var s = (XZ.data && XZ.data.settings) || {};
    var fmt = XZ.pokeFmtBound(gid);
    if (!fmt) {
      fmt = XZ.POKE_FMTS.indexOf(s.pokeFmt) >= 0 ? s.pokeFmt : 'std';
    }
    return {
      fmt: fmt,
      tpl: (fmt === 'tpl') ? (typeof s.pokeTpl === 'string' ? s.pokeTpl : '') : ''
    };
  };
  XZ.pokeFmtSet = function (fmt, tpl) {
    var s = XZ.data.settings || (XZ.data.settings = {});
    if (XZ.POKE_FMTS.indexOf(fmt) >= 0) s.pokeFmt = fmt;
    if (typeof tpl === 'string') s.pokeTpl = tpl;
    XZ.touch();
    return true;
  };
  XZ.pokeFmtBind = function (gid, fmt) {
    if (!gid || XZ.POKE_FMTS.indexOf(fmt) < 0) return false;
    var s = XZ.data.settings || (XZ.data.settings = {});
    if (!s.pokeFmtByGroup || typeof s.pokeFmtByGroup !== 'object') s.pokeFmtByGroup = {};
    s.pokeFmtByGroup[gid] = fmt;
    XZ.touch();
    return true;
  };
  XZ.pokeFmtUnbind = function (gid) {
    var s = (XZ.data && XZ.data.settings) || {};
    var map = s.pokeFmtByGroup;
    if (!gid || !map || typeof map !== 'object' || !(gid in map)) return false;
    delete map[gid];
    XZ.touch();
    return true;
  };
  XZ.pokeSay = function (from, action, cid, whoName, fmt, tpl) {
    var name = whoName || XZ.contactName(cid);
    var me = XZ.meName(cid) || '我';
    var a = String(action == null ? '' : action).trim();
    /* 空动作只有「只是拍一拍」这一句，跟格式无关。 */
    if (!a) return from === 'me' ? (me + '拍了拍' + name) : (name + ' 拍了拍' + me);
    fmt = XZ.POKE_FMTS.indexOf(fmt) >= 0 ? fmt : 'std';
    if (fmt === 'raw') return a;
    /* 句首的「我」是卡里带的主语，拼主语时先摘掉，免得「我 我拍了拍…」。
       原文档在上一行已经原样回了，不受这条影响。 */
    var act = a.replace(/^我/, '');
    var actY = act.replace(/你(?!们)/g, from === 'me' ? name : me);
    var who = from === 'me' ? me : name;
    var other = from === 'me' ? name : me;
    if (fmt === 'subj') return who + ' ' + actY;
    if (fmt === 'tpl') {
      var t = String(tpl == null ? '' : tpl).trim() || XZ.POKE_TPL_DEF;
      return t.replace(/\{我\}/g, me)
        .replace(/\{TA\}/g, name)
        .replace(/\{拍\}/g, who)
        .replace(/\{被拍\}/g, other)
        .replace(/\{动作\}/g, actY);
    }
    /* 表情/符号起头的动作（如「🤏」）跟名字贴在一起会读成「阿野🤏」——
       这里只给非汉字起头的动作补一个空格；中文动词照旧紧贴（阿野摸了摸小海）。 */
    if (from === 'me') {
      var c0 = actY.charCodeAt(0);
      var cjk = c0 >= 0x4e00 && c0 <= 0x9fff;
      return me + (cjk ? '' : ' ') + actY;
    }
    return name + ' ' + act.replace(/你(?!们)/g, me);
  };
  /* 引用块里怎么念一件拍一拍（2026-12-27 用户：「联系人引用我的拍一拍发出来，
     发的是 emoji 时，格式不正常」）。
     quoteHTML 的格式是「谁：引文」——引文本身不能再带一遍主语，否则就成了
     「老婆：老婆 把好猫抱在怀里」。这里跟 pokeSay 同一套人称/格式/模板口径，
     只把主语那一段摘掉（raw 原文与模板没带主语时原样给）。同一条拍一拍被
     引用时也靠它把老档里存进去的重复主语洗掉（view-chuanxun 的 quoteTextOfPayload）。 */
  XZ.pokeQuoteText = function (from, action, cid, whoName, fmt, tpl) {
    var name = whoName || XZ.contactName(cid);
    var me = XZ.meName(cid) || '我';
    var a = String(action == null ? '' : action).trim();
    if (!a) return '拍了拍' + (from === 'me' ? name : me);
    fmt = XZ.POKE_FMTS.indexOf(fmt) >= 0 ? fmt : 'std';
    if (fmt === 'raw') return a;
    var act = a.replace(/^我/, '');
    var actY = act.replace(/你(?!们)/g, from === 'me' ? name : me);
    var who = from === 'me' ? me : name;
    var other = from === 'me' ? name : me;
    if (fmt === 'tpl') {
      var t = String(tpl == null ? '' : tpl).trim() || XZ.POKE_TPL_DEF;
      t = t.replace(/\{我\}/g, me)
        .replace(/\{TA\}/g, name)
        .replace(/\{拍\}/g, who)
        .replace(/\{被拍\}/g, other)
        .replace(/\{动作\}/g, actY);
      /* 模板开头若自己带了主语（默认 {拍} {动作} 就带），摘掉免得跟「谁：」重头 */
      if (who && t.indexOf(who) === 0) t = t.slice(who.length).replace(/^\s+/, '');
      return t;
    }
    return actY;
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
       「拉进/移出」的系统行由编辑器按前后差集现拼（谁变了谁知道）。
       2026-12-01：移出的成员在本群的按成员设置一并摘掉（留着＝下次拉回来还顶着一本旧档）。 */
    if (patch.members !== undefined) {
      c.members = normMembers(patch.members);
      if (c.kind === 'group' && XZ.data.groupBh && XZ.data.groupBh[cid]) {
        var keep = {};
        c.members.forEach(function (m) { if (m && m.id) keep[m.id] = 1; });
        Object.keys(XZ.data.groupBh[cid]).forEach(function (mid) {
          if (!keep[mid]) delete XZ.data.groupBh[cid][mid];
        });
      }
    }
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

  /* 删一位时把**本机**那些按人各记一格的键一起收掉（2026-12-08 修）：
     泡泡/纸团/揉一揉/爱心/烟花的间隔与冷却、聊天与信箱草稿、字卡搜索的自动候选、
     搜索历史、敲门/擦雾/一起玩的日账，以及给美化预览的 DOM 快照。
     ⚠ 这些都不进 data，删人时不清就会永远留一串读不到的 id；以后新加的同名联系人
     若复用同一个 id，还会继承上一位的「刚放过」「草稿」「最近搜过」。
     ⚠ 通话心跳那枚值是 {id}（不是 cid）：只在调用方给出「这一位那些通话 id」时删。 */
  function dropLocalCidState(id, callIds) {
    if (!id) return;
    try {
      ['xz-bub-gap-at', 'xz-paper-gap-at', 'xz-rua-gap-at',
        'xz-heart-gap-at', 'xz-fire-gap-at', 'xz-heart-msg-at', 'xz-fire-msg-at',
        'xuzika-cx-draft', 'xuzika-mail-draft', 'xz-card-search-auto'].forEach(function (k) {
        try { localStorage.removeItem(k + ':' + id); } catch (e) {}
      });
      /* 搜索历史：{cid:[词…]}，一格就是这一位 */
      try {
        var sr = JSON.parse(localStorage.getItem('xuzika-cs-recent') || 'null');
        if (sr && typeof sr === 'object' && Object.prototype.hasOwnProperty.call(sr, id)) {
          delete sr[id];
          localStorage.setItem('xuzika-cs-recent', JSON.stringify(sr));
        }
      } catch (e) {}
      /* 日账：{d, n/last/fog/skip/ig:{cid:…}}——只摘嵌套对象里这一格 */
      ['xz-knock', 'xz-calm', 'xz-together'].forEach(function (k) {
        try {
          var o = JSON.parse(localStorage.getItem(k) || 'null');
          if (!o || typeof o !== 'object' || Array.isArray(o)) return;
          var changed = false;
          Object.keys(o).forEach(function (f) {
            var v = o[f];
            if (v && typeof v === 'object' && !Array.isArray(v) &&
                Object.prototype.hasOwnProperty.call(v, id)) { delete v[id]; changed = true; }
          });
          if (changed) localStorage.setItem(k, JSON.stringify(o));
        } catch (e) {}
      });
      /* 正停在「与这一位的某一通」上的心跳：只删属于他那些通话的 key。 */
      if (callIds) {
        try {
          var live = JSON.parse(localStorage.getItem('xuzika-call-live-seen') || 'null');
          if (live && live.id && callIds[live.id]) localStorage.removeItem('xuzika-call-live-seen');
        } catch (e) {}
        try {
          var slive = JSON.parse(sessionStorage.getItem('xuzika-call-live') || 'null');
          if (slive && slive.cid === id) sessionStorage.removeItem('xuzika-call-live');
        } catch (e) {}
      }
      /* 聊天页那份给美化预览的 DOM 快照：记着是哪一位才删。 */
      try {
        if (localStorage.getItem('xz-cx-snap-cid') === id) {
          localStorage.removeItem('xz-cx-snap');
          localStorage.removeItem('xz-cx-snap-cid');
        }
      } catch (e) {}
    } catch (e) {}
  }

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
    /* 这一位的通话 id：本机心跳那枚键只记 id，删完 calls 就认不出来了，先留一份。 */
    var myCallIds = {};
    if (Array.isArray(XZ.data.calls)) {
      XZ.data.calls.forEach(function (x) { if (x && x.cid === id && x.id) myCallIds[x.id] = 1; });
    }
    /* 这一位那本聊天的副本：媒体字节的「活着」证据就在这些消息里，
     ⚠ 必须**在删 chats 之前**留一份——dropMsgMedia 靠扫整棵 data 树判活，
       先删再扫就认不出这些 key，一个字节也收不掉（本轮修的就是这个）。 */
    var myMsgs = [];
    if (XZ.data.chats && XZ.data.chats[id] && Array.isArray(XZ.data.chats[id].msgs)) {
      myMsgs = XZ.data.chats[id].msgs.slice();
    }
    list.splice(i, 1);
    if (XZ.data.chats) delete XZ.data.chats[id];
    if (XZ.data.cardSrc) delete XZ.data.cardSrc[id];
    XZ.groups().forEach(function (g) {
      if (g.scope === 'own' && g.contactId === id) {
        g.scope = 'public';
        g.contactId = '';
        /* 专属抽屉里指向这组的引用也摘掉：这本已翻到公用，专属那本不再认它 */
        drawerDropGroup(g.id);
      }
      /* 按联系人禁用的记账跟着人走：删了这位，别留一条永远读不到的 id */
      if (Array.isArray(g.offFor)) g.offFor = g.offFor.filter(function (x) { return x !== id; });
    });
    /* 这一位的私人账随人一起收；用户自己建的字卡与「我的」册不在这里。
       ⚠ stkFav（表情【喜欢】/【想收到】两架）是按人一本的，漏了它就会留一叠
         永远读不到的收集；id 虽是时间+随机、不会串给新联系人，但备份还带着。 */
    ['dailyByCid', 'dailyLogByCid', 'gifts', 'glyphs', 'deco', 'cdDraw', 'giftNow', 'boxes',
      'cabinet', 'spirit', 'anniv', 'annivSaidByCid', 'callSettingsBy', 'callBoostBy', 'takeout', 'takeoutNow', 'wishAsk', 'wishTaAsk', 'wishNudgeAt', 'xinxunByCid',
      'dailylife', 'giftAutoDay', 'groupBh', 'stkFav'].forEach(function (k) {
      if (XZ.data[k] && typeof XZ.data[k] === 'object') delete XZ.data[k][id];
    });
    /* 删掉的是一位成员：把他从每个群的按成员设置里一并摘掉，别留一条没人读的旧档
       （2026-12-01）。删的是群时上面已经整本摘掉，这里只扫剩下的群。 */
    if (XZ.data.groupBh) {
      Object.keys(XZ.data.groupBh).forEach(function (gid) {
        var b = XZ.data.groupBh[gid];
        if (b && typeof b === 'object' && b[id]) delete b[id];
      });
    }
    if (deletedXinxun && XZ.data.xinxun === deletedXinxun) XZ.data.xinxun = null;
    if (Array.isArray(XZ.data.letters)) XZ.data.letters = XZ.data.letters.filter(function (x) { return !x || XZ.letterCid(x) !== id; });
    if (Array.isArray(XZ.data.calls)) XZ.data.calls = XZ.data.calls.filter(function (x) { return !x || x.cid !== id; });
    if (XZ.data.dlLib && XZ.data.dlLib.own) delete XZ.data.dlLib.own[id];
    /* 专属抽屉按联系人各一本：人走了，这一叠也一起收掉。 */
    if (XZ.data.libDrawers && XZ.data.libDrawers.own && XZ.data.libDrawers.own.byCid) {
      delete XZ.data.libDrawers.own.byCid[id];
    }
    if (XZ.data.misc) {
      if (Array.isArray(XZ.data.misc.status)) XZ.data.misc.status.forEach(function (g) {
        if (g && g.scope === 'own' && g.contactId === id) { g.scope = 'public'; g.contactId = ''; }
      });
      if (Array.isArray(XZ.data.misc.statusLog)) XZ.data.misc.statusLog = XZ.data.misc.statusLog.filter(function (x) { return !x || x.cid !== id; });
      if (XZ.data.misc.statusNextAtByCid && typeof XZ.data.misc.statusNextAtByCid === 'object') delete XZ.data.misc.statusNextAtByCid[id];
    }
    /* 小玩意字卡库（2026-12-16）：删掉一位联系人时，绑在TA身上的专属组转回公用（同 misc）。 */
    if (XZ.data.toy && typeof XZ.data.toy === 'object') {
      TOY_KINDS.forEach(function (k) {
        if (Array.isArray(XZ.data.toy[k])) XZ.data.toy[k].forEach(function (g) {
          if (g && g.scope === 'own' && g.contactId === id) { g.scope = 'public'; g.contactId = ''; }
        });
      });
    }
    if (XZ.data.mailAt) delete XZ.data.mailAt[id];
    if (XZ.data.asAt) delete XZ.data.asAt[id];
    if (XZ.data.takeoutAuto) {
      if (XZ.data.takeoutAuto.at) delete XZ.data.takeoutAuto.at[id];
      if (XZ.data.takeoutAuto.day) delete XZ.data.takeoutAuto.day[id];
    }
    if (XZ.data.seen) delete XZ.data.seen['chat:' + id];
    if (XZ.data.minimax && XZ.data.minimax.voiceByCid) delete XZ.data.minimax.voiceByCid[id];
    if (XZ.data.minimax && XZ.data.minimax.hostPersonaByCid) delete XZ.data.minimax.hostPersonaByCid[id];
    /* AI 出题（2026-12-05）：人设与「上次出题时间」都按 cid 各记一份，删人时一起摘。 */
    if (XZ.data.askAI) {
      if (XZ.data.askAI.personaByCid) delete XZ.data.askAI.personaByCid[id];
      if (XZ.data.askAI.atByCid) delete XZ.data.askAI.atByCid[id];
    }
    /* 提问记录的分组（2026-12-07）：按这一本聊天各记一份，删人时一起摘。 */
    if (XZ.data.askHistGroups) delete XZ.data.askHistGroups[id];
    if (XZ.data.settings) {
      if (XZ.data.settings.byCid) delete XZ.data.settings.byCid[id];
      if (XZ.data.settings.lookByCid) delete XZ.data.settings.lookByCid[id];
      if (XZ.data.settings.rpWalletByCid) delete XZ.data.settings.rpWalletByCid[id];
    }
    if (XZ.cxReplyDel) XZ.cxReplyDel(id);
    if (XZ.mailReplyDel) XZ.mailReplyDel(id);
    if (XZ.data.activeChat === id) XZ.data.activeChat = list[0].id;
    if (XZ.data.lastSingleCid === id) {
      var nSingle = '';
      for (var li = 0; li < list.length; li++) if (list[li].kind !== 'group') { nSingle = list[li].id; break; }
      XZ.data.lastSingleCid = nSingle;
    }
    /* 他那本聊天的图片/语音字节一起收（2026-12-08）：以前只删聊天记录，字节全留在
       IndexedDB 里，只能等用户自己去「查看存储 → 清理孤儿」才回收。判活交给
       dropMsgMedia（转发/引用共用同一把 key 的照旧留着）；消息副本是上面先留好的。 */
    if (myMsgs.length && XZ.dropMsgMedia) {
      try {
        var prMedia = XZ.dropMsgMedia(myMsgs);
        if (prMedia && prMedia.catch) prMedia.catch(function () {});
      } catch (e) {}
    }
    /* 本机那些按人各记一格的键随人收走（这些不在 data 里，详见 dropLocalCidState）。 */
    dropLocalCidState(id, myCallIds);
    if (XZ.permApply) { try { XZ.permApply(); } catch (e) {} }
    XZ.touch();
    if (XZ.apkKeepBarSync) { try { XZ.apkKeepBarSync({ cid: hit.id }); } catch (e) {} }
    return true;
  };

  XZ.switchContact = function (cid) {
    var list = XZ.contacts();
    var hit = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === cid) hit = list[i];
    if (!hit) return false;
    if (hit.kind !== 'group') XZ.data.lastSingleCid = hit.id;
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
    if (XZ.apkKeepBarSync) { try { XZ.apkKeepBarSync({ cid: hit.id }); } catch (e) {} }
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
  /* ---------- 群聊按成员的回复设置（2026-12-01，照言字卡 groupBh 口径） ----------
     data.groupBh[gid][mid] 只记改过的格；读侧合并出「这一位在本群」的有效值：
       speakPct           这一轮这位开口的概率（各掷各的；缺＝100）
       replyMin/replyMax  回复前等待（秒；缺＝本群现有节奏，保持改前行为）
       bubbles            一次说几条（缺＝这一位单聊的条数，保持改前行为）
     ⚠ 判定与面板都只走 XZ.groupMemberBh，别各算各的。 */
  function _gbhNum(v, lo, hi, def) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return def;
    return Math.max(lo, Math.min(hi, n));
  }
  XZ.groupBhOf = function (gid) {
    XZ.data.groupBh = XZ.data.groupBh || {};
    var b = XZ.data.groupBh[gid];
    if (!b || typeof b !== 'object' || Array.isArray(b)) b = XZ.data.groupBh[gid] = {};
    return b;
  };
  XZ.groupMemberBh = function (gid, mid) {
    var raw = (XZ.data.groupBh && XZ.data.groupBh[gid] && XZ.data.groupBh[gid][mid]) || {};
    var gs = XZ.settingsOf(gid);
    var ms = XZ.settingsOf(mid);
    var rmin = _gbhNum(raw.replyMin, 1, 600, _gbhNum(gs.replyMin, 1, 600, 1));
    var rmax = _gbhNum(raw.replyMax, 1, 600, _gbhNum(gs.replyMax, 1, 600, 40));
    if (rmax < rmin) rmax = rmin;
    return {
      speakPct: _gbhNum(raw.speakPct, 0, 100, 100),
      replyMin: rmin,
      replyMax: rmax,
      bubbles: _gbhNum(raw.bubbles, 1, 5, _gbhNum(ms.bubbles, 1, 5, 1))
    };
  };
  XZ.groupMemberSet = function (gid, mid, key, val) {
    if (!gid || !mid) return;
    if (['speakPct', 'replyMin', 'replyMax', 'bubbles'].indexOf(key) < 0) return;
    var cur = XZ.groupMemberBh(gid, mid);
    var lo = key === 'speakPct' ? 0 : key === 'bubbles' ? 1 : 1;
    var hi = key === 'speakPct' ? 100 : key === 'bubbles' ? 5 : 600;
    var book = XZ.groupBhOf(gid);
    var one = (book[mid] && typeof book[mid] === 'object' && !Array.isArray(book[mid])) ? book[mid] : (book[mid] = {});
    one[key] = _gbhNum(val, lo, hi, cur[key]);
    /* 区间不许倒挂：改一头时把另一头跟着抬/压回来。 */
    if (key === 'replyMin' && one.replyMax != null && one.replyMax < one.replyMin) one.replyMax = one.replyMin;
    if (key === 'replyMax' && one.replyMin != null && one.replyMax < one.replyMin) one.replyMax = one.replyMin;
    XZ.touch();
  };
  XZ.groupMemberFollow = function (gid, mid) {
    var book = XZ.data.groupBh && XZ.data.groupBh[gid];
    if (book && book[mid]) { delete book[mid]; XZ.touch(); }
  };
  /* 发言人的头像：活人走他自己的脸；人没了＝默认人形，别把第一位的脸错安给他。 */
  XZ.memberFaceHTML = function (senderId) {
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) if (list[i].id === senderId) return XZ.faceHTML(senderId);
    return XZ.face();
  };
  /* 这一位发不发言先看他在不在名单里（被删成员的历史消息照旧渲染，但不再产生新话）。
     2026-12-01：改成「每位各掷一次自己在本群的开口概率」（言字卡群聊同口径）——
     命中的才有资格开口，再从命中的人里随机抽一位；全都没中就这一轮没人应（返回 ''）。
     默认全 100%＝命中的就是全名单，仍等价于原来的均匀抽。 */
  XZ.pickSpeaker = function (gid, excludeId) {
    var pool = XZ.liveMembers(gid);
    if (excludeId && pool.length > 1) {
      var rest = pool.filter(function (mm) { return mm.id !== excludeId; });
      if (rest.length) pool = rest;
    }
    if (!pool.length) return '';
    var ok = pool.filter(function (mm) {
      var p = XZ.groupMemberBh(gid, mm.id).speakPct;
      return p >= 100 || (p > 0 && Math.random() * 100 < p);
    });
    if (!ok.length) return '';
    return ok[Math.floor(Math.random() * ok.length)].id;
  };

  /* 浮窗模式（2026-12-02）：小窗钉住哪一位，就在本页内存里读哪一位，
     不写共享的 data.activeChat——否则第二个 WebView 一开就把主页面的聊天对象改掉。 */
  XZ.contactId = function () {
    if (FLOAT && XZ.floatCid) return XZ.floatCid;
    return XZ.data.activeChat || XZ.contacts()[0].id;
  };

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
  /* 第三参（2026-12-06）：字卡库里可以替另一位联系人改这枚总闸——
     不给就是此刻开着的会话（老口径一字未变）。 */
  XZ.setSrc = function (key, val, cid) {
    XZ.srcOf(cid)[key] = !!val;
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
    /* 大众/公用组可按联系人单独禁用（2026-12-03）：被点名的这一位用不到这组，
       别的人照旧。只认单聊联系人，群不参与。 */
    if (Array.isArray(g.offFor) && g.offFor.indexOf(who) >= 0) return false;
    return src.pub !== false;
  };
  XZ.groupUsable = function (g) { return XZ.groupUsableFor(g, XZ.contactId()); };

  /* ---------- 单张卡的停用（2026-12-03） ----------
     记在组上的 g.offCards（按卡内容比对，文字/语音/图片钥匙都适用）。
     停用只拦 TA 的自动取卡；库里照旧看得到、改得动、发得出去。 */
  XZ.cardIsOff = function (g, card) {
    if (!g || typeof card !== 'string') return false;
    return Array.isArray(g.offCards) && g.offCards.indexOf(card) >= 0;
  };
  XZ.setCardOff = function (gid, card, off) {
    var g = XZ.groupById(gid);
    var s = typeof card === 'string' ? card : '';
    if (!g || !s || (g.cards || []).indexOf(s) < 0) return false;
    if (!Array.isArray(g.offCards)) g.offCards = [];
    var at = g.offCards.indexOf(s);
    if (off && at < 0) g.offCards.push(s);
    else if (!off && at >= 0) g.offCards.splice(at, 1);
    else return false;
    XZ.touch();
    if (XZ.snapSoon) XZ.snapSoon();
    return true;
  };
  /* 一批卡一起停用／恢复（2026-12-04，字卡库多选）：
     口径与 setCardOff 完全相同，只是整批只 touch／snap 一次——
     几百张卡逐张调 setCardOff 会把主档 stringify 几百遍，点一下卡半天。
     返回真改动的张数（已经是目标状态的跳过，不重复记账）。 */
  XZ.setCardOffBatch = function (gid, cards, off) {
    var g = XZ.groupById(gid);
    if (!g || !Array.isArray(cards)) return 0;
    var have = g.cards || [];
    if (!Array.isArray(g.offCards)) g.offCards = [];
    var seen = {}, n = 0;
    cards.forEach(function (c) {
      var s = typeof c === 'string' ? c : '';
      if (!s || seen[s] || have.indexOf(s) < 0) return;
      seen[s] = 1;
      var at = g.offCards.indexOf(s);
      if (off && at < 0) { g.offCards.push(s); n++; }
      else if (!off && at >= 0) { g.offCards.splice(at, 1); n++; }
    });
    if (!n) return 0;
    XZ.touch();
    if (XZ.snapSoon) XZ.snapSoon();
    return n;
  };
  /* 大众/公用组：对某位联系人整组禁用（offFor 记联系人 id） */
  XZ.setGroupOffFor = function (gid, cid, off) {
    var g = XZ.groupById(gid);
    var id = String(cid || '');
    if (!g || !id) return false;
    if (!Array.isArray(g.offFor)) g.offFor = [];
    var at = g.offFor.indexOf(id);
    if (off && at < 0) g.offFor.push(id);
    else if (!off && at >= 0) g.offFor.splice(at, 1);
    else return false;
    XZ.touch();
    return true;
  };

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
    if (XZ.featOn && !XZ.featOn('lib')) return [];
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
    /* 功能开关：字卡库整枚关掉＝这一池一张都抽不到（用户与 TA 一起停）。 */
    if (XZ.featOn && !XZ.featOn('lib')) return out;
    var byGroup = arg && typeof arg === 'object' ? arg.group : '';
    var inDrawer = XZ.drawerFilter(cid);
    XZ.groups().forEach(function (g) {
      if (!XZ.groupUsableFor(g, cid, chat)) return;
      if (g.category !== '主字卡') return;
      /* private 的册子（秘密）只按组抽，绝不进通用池 —— TA 不该抽到它来回我。 */
      if (g.private && byGroup !== g.id) return;
      if (arg === 'ask') { if (!g.ask) return; }
      else if (byGroup) { if (g.id !== byGroup) return; }
      (g.cards || []).forEach(function (c) {
        if (c && !XZ.cardIsOff(g, c) && inDrawer(g, c)) out.push(c);
      });
    });
    return out;
  };

  /* 翻字卡动画用：与 XZ.pool('main', …) 同一口径收池，但把「这张卡来自哪一组」
     一起带出来（2026-12-05）。同一句话可能同时收在几个组里，只按正文反查第一
     个匹配组会把来源显示错——来源必须在收池这一步就记下。
     返回 [{ card, group }]，停用卡、私有册子与抽屉/组闸的规矩跟 XZ.pool 一致。 */
  XZ.poolAt = function (cid, chat) {
    var out = [];
    if (XZ.featOn && !XZ.featOn('lib')) return out;
    var who = cid || XZ.contactId();
    var inDrawer = XZ.drawerFilter(who);
    XZ.groups().forEach(function (g) {
      if (!XZ.groupUsableFor(g, who, chat)) return;
      if (g.category !== '主字卡') return;
      if (g.private) return;
      (g.cards || []).forEach(function (c) {
        if (c && !XZ.cardIsOff(g, c) && inDrawer(g, c)) out.push({ card: c, group: g });
      });
    });
    return out;
  };

  var recent = [];
  /* ---------- 取卡按三本书的占比（2026-12-06 用户口径） ----------
     「TA 取卡用哪本书」以前只管今日留言（XZ.dailyDraw），聊天回话的多卡拼接、
     翻字卡预览、礼物卡留言仍是等权抽——用户报「字卡库调整了比例，聊天里不按它走」。
     现在三本占比落到**TA 自动取卡**这一层：主字卡池与各类媒体池都先按书掷，
     只在还有货的书之间归一；某本没卡（空组／整组停用／卡停用／抽屉没开／取卡总闸关）
     就不占份额，与 dailyDraw 同一口径。
     ⚠ 定向抽（XZ.pick({group:…})）与「当问句用」的 ask 池不按书分：那是点名要那一组。
     ⚠ 群聊回话的 cid 是开口的那位成员（planReply 传 primary），按**他的**占比掷；
       群自己没有 trio（今日留言在群里本来就没有）。 */
  var BOOK_KEYS_ = ['mass', 'public', 'own'];
  function bookOfGroup(g) {
    return g && g.scope === 'own' ? 'own' : (g && g.scope === 'mass' ? 'mass' : 'public');
  }
  /* 主字卡池按书分组：过滤口径与 XZ.pool('main', cid, chat) 逐条一致。 */
  function poolMainByBook(cid, chat) {
    var out = { mass: [], public: [], own: [] };
    if (XZ.featOn && !XZ.featOn('lib')) return out;
    var inDrawer = XZ.drawerFilter(cid);
    XZ.groups().forEach(function (g) {
      if (!XZ.groupUsableFor(g, cid, chat)) return;
      if (g.category !== '主字卡') return;
      if (g.private) return;
      var b = bookOfGroup(g);
      (g.cards || []).forEach(function (c) {
        if (c && !XZ.cardIsOff(g, c) && inDrawer(g, c)) out[b].push(c);
      });
    });
    return out;
  }
  /* 一条条都带 book 的清单里按书掷一枚；isFresh 用来优先避开最近说过的卡
     （某一本里的卡全在 recent 里时，那一本用它的全量兜底，不会因此整本落空）。
     占份额的只有**有卡且占比 >0** 的书；某一本 0%（或全被停用/抽屉关）就不参与，
     与 dailyDraw「没货让份额」同一口径。有卡的书占比全是 0（正常不会有）
     或没有可用书时回 null，调用方走等权老路。 */
  function bookWeighted(list, cid, isFresh) {
    if (!list || !list.length) return null;
    var pct = XZ.bookPct(cid);
    var has = BOOK_KEYS_.filter(function (k) {
      return list.some(function (e) { return e.book === k; });
    });
    if (!has.length) return null;
    var sum = 0;
    has.forEach(function (k) { sum += Math.max(0, pct[k] || 0); });
    var weightOf = function (k) { return sum > 0 ? Math.max(0, pct[k] || 0) : 1; };
    var live = sum > 0 ? has.filter(function (k) { return (pct[k] || 0) > 0; }) : has;
    if (!live.length) live = has;
    var fresh = live.filter(function (k) {
      return list.some(function (e) { return e.book === k && (!isFresh || isFresh(e)); });
    });
    var use = fresh.length ? fresh : live;
    var total = 0;
    use.forEach(function (k) { total += weightOf(k); });
    var r = Math.random() * total, bk = use[use.length - 1];
    for (var i = 0; i < use.length; i++) {
      r -= weightOf(use[i]);
      if (r <= 0) { bk = use[i]; break; }
    }
    var cand = list.filter(function (e) { return e.book === bk; });
    if (isFresh) {
      var cf = cand.filter(isFresh);
      if (cf.length) cand = cf;
    }
    return cand.length ? cand[Math.floor(Math.random() * cand.length)] : null;
  }
  /* 「按书」掷一张（2026-12-08 用户口径：取卡占比以前只管聊天，信箱／日程／状态
     三册还是等权抽）：list 每项 { card, book }，与主字卡池同一份 bookWeighted。
     三本里某一本没卡时，它的份额会让给还有卡的那几本。 */
  function pickBooked(list, cid) {
    if (!list || !list.length) return null;
    return bookWeighted(list, cid || XZ.contactId(), null) || null;
  }
  XZ.pick = function (arg, cid, chat) {
    /* 主字卡按三本书的占比掷（2026-12-06）；定向组与 ask 池照旧等权。 */
    if (arg === 'main') {
      var by = poolMainByBook(cid, chat);
      var all = [];
      BOOK_KEYS_.forEach(function (k) {
        by[k].forEach(function (card) { all.push({ card: card, book: k }); });
      });
      if (all.length) {
        var e = bookWeighted(all, cid, function (x) { return recent.indexOf(x.card) < 0; });
        if (e) {
          recent.push(e.card);
          var keepB = Math.max(3, Math.min(20, all.length - 2));
          while (recent.length > keepB) recent.shift();
          return e.card;
        }
      }
    }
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
  /* 翻字卡专用：按主字卡池挑一张，并带上它实际来自哪一组；吃同一份「防重复」
     窗口，也把挑中的这张记进去（2026-12-05）。以前翻卡自己均匀抽，既不避开
     recent 也不记账——实际发出去的那张下一轮可能立刻再说一遍。
     2026-12-06：与回话同一口径，先按三本书的占比掷书再掷卡。 */
  XZ.pickAt = function (cid, chat) {
    var entries = XZ.poolAt(cid, chat);
    if (!entries.length) return null;
    entries.forEach(function (e) { e.book = bookOfGroup(e.group); });
    var fresh = function (x) { return recent.indexOf(x.card) < 0; };
    var e = bookWeighted(entries, cid || XZ.contactId(), fresh);
    if (!e) {
      var cand = entries.filter(fresh);
      if (!cand.length) cand = entries;
      e = cand[Math.floor(Math.random() * cand.length)];
    }
    recent.push(e.card);
    var keep = Math.max(3, Math.min(20, entries.length - 2));
    while (recent.length > keep) recent.shift();
    return e;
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
     （csNormal 关）只回一条，就用 planReply(1)；不给＝照旧按 bubbles 掷。
     bh（2026-12-01，群聊按成员设置配套）：可选的「这一位在本群」有效设置；
     给了就用它的 bubbles（一次几条），其余照旧按 cid 那本取卡。
     单聊与信箱一律不传，行为与改前逐字相同。 */
  XZ.planReply = function (cap, cid, chat, bh) {
    var s = bh || XZ.settingsOf(cid);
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
    if (XZ.featOn && !XZ.featOn('lib')) return null;
    if (XZ.featOn && (cat === '表情包' || cat === 'emoji' || cat === '颜文字') && !XZ.featOn('sticker')) return null;
    if (XZ.featOn && cat === '语音' && !XZ.featOn('mic')) return null;
    var who = cid || XZ.contactId();
    var pool = [];
    var inDrawer = XZ.drawerFilter(who);
    XZ.groups().forEach(function (g) {
      if (!g || g.category !== cat) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who, chat)) return;
      (g.cards || []).forEach(function (x) {
        if (x && !XZ.cardIsOff(g, x) && inDrawer(g, x)) pool.push({ card: x, book: g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public'), gid: g.id });
      });
    });
    if (!pool.length) return null;
    /* 2026-12-06：媒体也按三本书的占比掷（与主字卡同一口径）；
       bookWeighted 里三本书都 0%/没货才回 null，落回等权。 */
    return bookWeighted(pool, who, null) || pool[Math.floor(Math.random() * pool.length)];
  };
  XZ.pickCat = function (cat, cid) {
    var p = XZ.pickCatAt(cat, cid);
    return p ? p.card : '';
  };

  /* 老档没有 kaoProb（2026-12-28 补）：如果此前已把表情包 / 图片 / 语音 / emoji /
     正文后附颜文字的概率都填成 0（整类媒体已经关掉），升级后别凭空按新出厂 4%
     冒出整条颜文字；其余老档（没刻意全关）照常按 4% 兜底。 */
  function legacyKaoProbOff(s) {
    if (!s) return false;
    if (s.kaoProb != null && s.kaoProb !== '') return false;
    var keys = ['stickerProb', 'imageProb', 'voiceProb', 'emojiProb', 'kaomojiProb'];
    for (var i = 0; i < keys.length; i++) {
      var v = s[keys[i]];
      if (v == null || v === '' || Number(v) !== 0) return false;
    }
    return true;
  }
  /* TA 发 emoji／颜文字 这一条长什么样（2026-12-24 为 emoji，2026-12-30 起颜文字不再大表情）：
     整条换成一张卡（kind:'sticker'，按对应类排版；cat 不传＝emoji）。
     · emoji：按 settings.bigEmojiMode / bigEmojiProb（按人各记）定大小——
       prob（出厂）＝按 bigEmojiProb（出厂 30）掷一次，掷中带 big:1（无气泡大透明表情），
       没掷中＝气泡里的小表情；big＝总是大表情 / small＝总是小表情（关闭随机，不耗骰子）。
     · 颜文字：永远正常消息气泡（不带 big），不参与大小模式（2026-12-30 用户：
       「不该出现超大颜文字，应该正常显示消息的气泡框」）。
     两条会发 emoji／颜文字 的路（bubbleMedia 回话掷签／mediaReply 空池兜底）共用这一口，
     别各自写一份概率。 */
  function taEmojiMed(t, s, cat) {
    var c = cat || 'emoji';
    var ex = { kind: 'sticker', sticker: t.card };
    if (c !== '颜文字') {
      var mode = (s && s.bigEmojiMode === 'big') ? 'big' : ((s && s.bigEmojiMode === 'small') ? 'small' : 'prob');
      var isBig = false;
      if (mode === 'big') isBig = true;
      else if (mode === 'prob') {
        var v = s && s.bigEmojiProb;
        var p = v == null ? 30 : Math.max(0, Math.min(100, Math.round(+v || 0)));
        if (p > 0 && Math.random() * 100 < p) isBig = true;
      }
      if (isBig) ex.big = 1;
    }
    return { text: t.card, extra: ex, label: t.card, cat: c, card: t.card, book: t.book };
  }

  /* 聊天回话的媒体掷签（2026-11-18，言字卡 sticker/image/voice/emoji/kaomoji-prob 同口径）：
     每条回话先掷这一把，掷中哪档就按哪档出：
       表情包 → 整条换成表情包图（kind:'image' imgKind:'sticker'，小档 110）
       图片   → 整条换成图片（kind:'image' imgKind:'image'，大档 220）
       语音   → 整条换成语音条（kind:'voice'；库里的语音没存时长，秒数现掷只做展示，
                点开播的是真字节）
       emoji  → 整条换成一张 emoji 卡（文本类；可按大小模式成大表情）
       颜文字 → 整条换成一张颜文字卡（文本类；固定正常气泡，不出超大颜文字）
       颜文字附加 → 正文不动，后面再拼一张颜文字卡（kaomojiProb，joinCards 口径，拼接符号照常掷）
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
      if (k === 'kaoProb' && legacyKaoProbOff(s)) return false;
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
    var stkOn = !XZ.featOn || XZ.featOn('sticker');
    var micOn = !XZ.featOn || XZ.featOn('mic');
    if (stkOn && hit('stickerProb', 5, 'mediaWhole') && (k = mediaOf('表情包')))
      return { text: '', extra: { kind: 'image', imgKind: 'sticker', media: k.key }, label: '[表情包]',
        cat: '表情包', card: k.card, book: k.book };
    if (hit('imageProb', 3, 'mediaWhole') && (k = mediaOf('图片')))
      return { text: '', extra: { kind: 'image', imgKind: 'image', media: k.key }, label: '[图片]',
        cat: '图片', card: k.card, book: k.book };
    if (micOn && hit('voiceProb', 3, 'mediaWhole') && (k = mediaOf('语音'))) {
      /* 真时长优先（2026-11-30）：库里录的时候记了秒数就用它，
         老档/导入没记的才现掷一个展示值——不再让真语音配假秒数。 */
      var vd = XZ.voiceDurOf(k.card) || (1 + Math.floor(Math.random() * 9));
      return { text: '', extra: { kind: 'voice', media: k.key, dur: vd }, label: '[语音]',
        cat: '语音', card: k.card, book: k.book };
    }
    if (stkOn && hit('emojiProb', 4, 'mediaWhole') && (t = textOf('emoji')))
      return taEmojiMed(t, s);
    /* 整条换成颜文字也是「颜文字」权限的一部分（关掉它＝TA 不再发任何颜文字）：
       原先那枚权限只管正文后附，整条换成若绕过它，关了权限仍会冒出颜文字。 */
    if (stkOn && XZ.permOn('kaomoji', cid) && hit('kaoProb', 4, 'mediaWhole') && (t = textOf('颜文字')))
      return taEmojiMed(t, s, '颜文字');
    if (hit('kaomojiProb', 4, 'kaomoji') && (t = textOf('颜文字')) && text)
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
    var s2 = XZ.settingsOf(who);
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
    var stkOn2 = !XZ.featOn || XZ.featOn('sticker');
    var micOn2 = !XZ.featOn || XZ.featOn('mic');
    if (stkOn2 && (k = mediaOf('表情包')))
      return { text: '', extra: { kind: 'image', imgKind: 'sticker', media: k.key }, label: '[表情包]',
        cat: '表情包', card: k.card, book: k.book };
    if ((k = mediaOf('图片')))
      return { text: '', extra: { kind: 'image', imgKind: 'image', media: k.key }, label: '[图片]',
        cat: '图片', card: k.card, book: k.book };
    if (micOn2 && (k = mediaOf('语音')))
      return { text: '', extra: { kind: 'voice', media: k.key, dur: 1 + Math.floor(Math.random() * 9) }, label: '[语音]',
        cat: '语音', card: k.card, book: k.book };
    /* 空字池兜底不掷概率，但「emoji 概率填 0＝从不」是显式关闭：这时连兜底也不发 emoji
       （非 0 照旧不掷概率，空池该有一张就有一张）。 */
    var ep2 = s2 && s2.emojiProb;
    var emojiOff = ep2 != null && ep2 !== '' && Math.round(+ep2 || 0) <= 0;
    if (stkOn2 && !emojiOff && (t = textOf('emoji')))
      return taEmojiMed(t, s2);
    /* 颜文字同口径兜底：kaoProb 显式填 0 才不发，非 0 不额外掷概率。 */
    var kp2 = s2 && s2.kaoProb;
    var kaoOff = (kp2 != null && kp2 !== '' && Math.round(+kp2 || 0) <= 0) || legacyKaoProbOff(s2);
    if (stkOn2 && !kaoOff && XZ.permOn('kaomoji', who) && (t = textOf('颜文字')))
      return taEmojiMed(t, s2, '颜文字');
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
    if (XZ.featOn && !XZ.featOn('lib')) return null;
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
    var inDrawer = XZ.drawerFilter(cid);
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g || g.category !== cat) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, cid)) return;
      (g.cards || []).forEach(function (x) {
        if (typeof x !== 'string' || !x) return;
        if (XZ.cardIsOff(g, x)) return;
        if (!inDrawer(g, x)) return;
        if (x.indexOf(XZ.IDB_PREFIX) !== 0) return;
        if (seen[x]) return;
        seen[x] = 1;
        pool.push({ key: x.slice(XZ.IDB_PREFIX.length), card: x, book: g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public') });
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
  /* 出厂冷却（0＝无冷却，2026-12-24 起默认无冷却）。真冷却读 XZ.drawCoolMs()
     （2026-12-08 起可在设置里手填分钟）；这枚常量只留作出厂值，别在面板里直接拿它算剩余。 */
  XZ.STK_WANT_COOL = 0;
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
    if (XZ.featOn && (!XZ.featOn('sticker') || !XZ.featOn('lib'))) return { ok: false, why: 'feat' };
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
        pool.push({ t: t, book: g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public') });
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
      /* book：public/mass/own/mine 四本（2026-12-04 补上大众——大众卡发出去也归大众架子；
         2026-11-20 加「我的」——我自己攒的书里发出去的也算）。老档里的 public 原样留着。 */
      book: (rec.book === 'mass' || rec.book === 'own' || rec.book === 'mine') ? rec.book : 'public',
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
    if (XZ.featOn && !XZ.featOn('sticker')) return '';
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
  /* 一次抽 2~10 张；抽过之后这一屉默认无冷却（四屉互不牵连）。
     出厂 0；真冷却读 XZ.drawCoolMs()（设置里可手填分钟）。 */
  XZ.CD_DRAW_MIN = 2;
  XZ.CD_DRAW_MAX = 10;
  XZ.CD_DRAW_COOL = 0;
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

  /* ---------- 「现在正合适」货架（2026-12-04） ----------
     商场里的一枚 tag：按当下的季节＋时段从出厂货里挑一批应景的，一次抽 2~10 件，
     整架覆盖上一回；抽完冷却 10 分钟（绝对时刻，和字卡抽屉同一条口径）。
     两种模式照字卡抽屉：我自己抽（800ms 短拍）／请 TA 抽（3 秒静候＋答应概率）。
     池子只做「应景」这件事：季节关键词命中，再按生活四类兜底，保证有得抽；
     不收用户自添件以外的私货——XZ.allGifts() 里有什么就从里面挑。 */
  XZ.GIFT_NOW_MIN = 2;
  XZ.GIFT_NOW_MAX = 10;
  /* 出厂冷却 0＝无冷却；真冷却读 XZ.drawCoolMs()（回复设置里可手填分钟）。 */
  XZ.GIFT_NOW_COOL = 0;
  XZ.GIFT_NOW_OK_PCT = 70;
  XZ.GIFT_NOW_RULES = {
    winter: ['暖', '热', '围巾', '手套', '耳罩', '被', '汤', '火锅', '姜', '栗', '红薯',
      '晚安', '灯', '雪', '冬', '保温', '可可', '热敷', '暖贴'],
    spring: ['花', '春', '风筝', '伞', '雨', '草莓', '青团', '野餐', '新茶', '绿', '踏青', '樱', '柳', '芽'],
    summer: ['冰', '凉', '西瓜', '风扇', '防晒', '泳', '椰子', '柠檬', '绿豆', '气泡', '夏', '短袖', '凉席'],
    autumn: ['栗', '红薯', '桂花', '月', '蟹', '柚', '柿', '秋', '茶', '落叶', '毛衣', '围巾']
  };
  /* 反季词：冬天别把「天热吃这个」的绿豆糕挑进来，夏天也别把围巾暖手宝挑进来。
     只挡最扎眼的那几枚，不做严格品类过滤——「现在正合适」要的是应景，不是禁令。 */
  XZ.GIFT_NOW_NOT = {
    winter: ['天热', '夏天', '冰镇', '冰凉', '解暑', '消暑'],
    summer: ['天冷', '冬天', '降温', '保暖', '暖手', '围巾'],
    spring: [],
    autumn: []
  };

  XZ.giftNowSeason = function (d) {
    var m = (d || new Date()).getMonth() + 1;
    if (m >= 3 && m <= 5) return 'spring';
    if (m >= 6 && m <= 8) return 'summer';
    if (m >= 9 && m <= 11) return 'autumn';
    return 'winter';
  };
  XZ.giftNowScene = function (d) {
    var now = d || new Date();
    var season = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' }[XZ.giftNowSeason(now)] || '冬';
    var h = now.getHours();
    var part = h < 5 ? '深夜' : h < 9 ? '清早' : h < 12 ? '上午' : h < 14 ? '中午' :
      h < 18 ? '下午' : h < 22 ? '晚上' : '深夜';
    return season + ' · ' + part;
  };
  XZ.giftNowPool = function () {
    var season = XZ.giftNowSeason();
    var keys = XZ.GIFT_NOW_RULES[season] || [];
    var not = XZ.GIFT_NOW_NOT[season] || [];
    var all = XZ.allGifts ? XZ.allGifts() : (XZ.GIFTS || []);
    var seen = {}, out = [];
    function push(g) {
      if (!g || !g.id || seen[g.id]) return;
      seen[g.id] = 1;
      out.push(g);
    }
    all.forEach(function (g) {
      var hay = (g.name || '') + ' ' + (g.wish || '') + ' ' + (g.cat || '');
      for (var n = 0; n < not.length; n++) {
        if (hay.indexOf(not[n]) >= 0) return;
      }
      for (var i = 0; i < keys.length; i++) {
        if (hay.indexOf(keys[i]) >= 0) { push(g); return; }
      }
    });
    /* 季节词命中太少时，用生活四类兜底——「现在正合适」不能因为词表窄就空着。 */
    if (out.length < XZ.GIFT_NOW_MAX) {
      all.forEach(function (g) {
        if (['日常', '陪伴', '吃饭', '喝的', '茶点'].indexOf(g.cat) >= 0) push(g);
      });
    }
    return out;
  };

  /* 这一位那架「现在正合适」（懒补、读时滤脏档，跟 cdDrawOf 同一手法）。 */
  XZ.giftNowOf = function (cid) {
    var id = cid || XZ.contactId();
    if (!XZ.data.giftNow || typeof XZ.data.giftNow !== 'object') XZ.data.giftNow = {};
    var one = XZ.data.giftNow[id];
    if (!one || typeof one !== 'object') one = XZ.data.giftNow[id] = {};
    if (!Array.isArray(one.ids)) one.ids = [];
    one.ids = one.ids.filter(function (x) { return typeof x === 'string' && x; });
    if (typeof one.at !== 'number' || !isFinite(one.at)) one.at = 0;
    if (one.by !== 'me' && one.by !== 'ta') one.by = one.at ? 'ta' : '';
    return one;
  };
  XZ.giftNowAt = function (cid) {
    return (XZ.giftNowOf(cid) || {}).at || 0;
  };
  /* 取出这一架实际还能买到的件（我的商品删了／改名后，旧 id 自动让开）。 */
  XZ.giftNowGoods = function (cid) {
    var one = XZ.giftNowOf(cid);
    var all = XZ.allGifts ? XZ.allGifts() : (XZ.GIFTS || []);
    var map = {};
    all.forEach(function (g) { if (g && g.id) map[g.id] = g; });
    return one.ids.map(function (id) { return map[id]; }).filter(Boolean);
  };
  /* 抽一架：池子不足 2 件抽不了；先躲开这一架上一回的 id，躲完不足 2 件才回整池。 */
  XZ.giftNowDraw = function (cid, who) {
    var id = cid || XZ.contactId();
    var one = XZ.giftNowOf(id);
    var pool = XZ.giftNowPool();
    if (pool.length < XZ.GIFT_NOW_MIN) return { ok: false, why: 'empty' };
    var prev = {};
    one.ids.forEach(function (x) { prev[x] = 1; });
    var src = pool.filter(function (g) { return !prev[g.id]; });
    if (src.length < XZ.GIFT_NOW_MIN) src = pool.slice();
    var want = Math.min(XZ.GIFT_NOW_MAX,
      Math.max(XZ.GIFT_NOW_MIN, XZ.GIFT_NOW_MIN +
        Math.floor(Math.random() * (XZ.GIFT_NOW_MAX - XZ.GIFT_NOW_MIN + 1))));
    var n = Math.min(want, src.length);
    for (var i = 0; i < n; i++) {
      var j = i + Math.floor(Math.random() * (src.length - i));
      var tmp = src[i]; src[i] = src[j]; src[j] = tmp;
    }
    one.ids = src.slice(0, n).map(function (g) { return g.id; });
    one.at = Date.now();
    one.by = who === 'me' ? 'me' : 'ta';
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
    var quotePct = s.quoteLetterPct == null ? 10 : s.quoteLetterPct;
    var mentionPct = s.mentionChatPct == null ? 15 : s.mentionChatPct;
    var out = [];

    /* 回信先回应你的信（言字卡 _replyRespondLine 同口径，2026-11-18 补）：
       库里若有「信的回应」这一组（TA 心里那句应答），50% 先抬一句再进正文；
       组不在／组里没卡就整段跳过——回信退回纯字卡，不因此变空。 */
    if (Math.random() < 0.5) {
      var gl = XZ.groups().filter(function (g) {
        return g && (g.name || '') === '信的回应' && !g.private && XZ.groupUsableFor(g, who);
      })[0];
      var inDrawer0 = XZ.drawerFilter(who);
      var cl = gl ? (gl.cards || []).filter(function (x) {
        return x && !XZ.isIdbKey(x) && !XZ.cardIsOff(gl, x) && inDrawer0(gl, x);
      }) : [];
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
      pct: mailNum(m.pct, 0, 100, 35),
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
     private 的册子（秘密）不进通用池：TA 不该把秘密写进信里。
     2026-12-08：连同它来自哪本书一起摊开——回信也按「TA 取卡」那三本占比掷。 */
  function letterPoolAt(cid) {
    var c = XZ.mailCfg(cid);
    var who = cid || XZ.contactId();
    var cats = ['主字卡'];
    if (c.useKaomoji) cats.push('颜文字');
    if (c.useEmoji) cats.push('emoji');
    var out = [];
    var inDrawer = XZ.drawerFilter(who);
    XZ.groups().forEach(function (g) {
      if (!g || cats.indexOf(g.category) < 0) return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      var b = bookOfGroup(g);
      (g.cards || []).forEach(function (x) {
        if (!x || XZ.isIdbKey(x) || XZ.cardIsOff(g, x) || !inDrawer(g, x)) return;
        out.push({ card: x, book: b });
      });
    });
    return out;
  }
  XZ.letterPool = function (cid) {
    return letterPoolAt(cid).map(function (e) { return e.card; });
  };

  /* 一封新信的正文：区间内掷张数，逐张按书掷卡，再走唯一的拼接口径。
     池空时返回 ''——调用方静默跳过，不写一封空信。 */
  XZ.letterBody = function (cid) {
    var c = XZ.mailCfg(cid);
    var pool = letterPoolAt(cid);
    if (!pool.length) return '';
    var maxN = Math.min(c.maxCards, pool.length);
    var minN = Math.min(c.minCards, maxN);
    var n = minN + Math.floor(Math.random() * (maxN - minN + 1));
    var parts = [];
    for (var i = 0; i < n; i++) {
      var e = pickBooked(pool, cid);
      parts.push(e ? e.card : pool[Math.floor(Math.random() * pool.length)].card);
    }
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
    var inDrawer = XZ.drawerFilter(who);
    XZ.groups().forEach(function (g) {
      if (!g) return;
      if (g.category === '表情包') { if (!c.attachSticker) return; }
      else if (g.category === '图片') { if (!c.attachImage) return; }
      else return;
      if (g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      var b = bookOfGroup(g);
      (g.cards || []).forEach(function (x) {
        if (!x || typeof x !== 'string') return;
        if (XZ.cardIsOff(g, x) || !inDrawer(g, x)) return;
        if (seen[x]) return;
        seen[x] = 1;
        pool.push({ card: x, book: b });
      });
    });
    if (!pool.length) return [];
    var want = Math.min(pool.length,
      c.minImages + Math.floor(Math.random() * (c.maxImages - c.minImages + 1)));
    /* 夹哪几张也按书掷（2026-12-08）：掷中的那张摘走再掷下一张，同一封不重复。 */
    var picks = [];
    for (var i = 0; i < want && pool.length; i++) {
      var e = pickBooked(pool, who);
      var card = e ? e.card : pool[Math.floor(Math.random() * pool.length)].card;
      picks.push(card);
      pool = pool.filter(function (x) { return x.card !== card; });
    }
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
       从 30% 浮到实色，挂在 load 上——慢图也不会错过这一拍。
       ⚠ 部分 WebView 会遗留 animation-play-state:paused 或不派 animationend，
         淡入的 opacity:.3 就卡成最终态（看着像图蒙了一层灰/不显示）；
         动画结束与 500ms 兜底都摘掉 .arrive，最终只由正常样式说话。 */
    function arrive(img) {
      img.addEventListener('load', function () {
        if (!img.isConnected) return;
        img.classList.add('arrive');
        var settle = function () { img.classList.remove('arrive'); };
        img.addEventListener('animationend', settle, { once: true });
        setTimeout(settle, 500);
      }, { once: true });
    }
    box.querySelectorAll('img[data-ref]').forEach(function (img) {
      var ref = img.getAttribute('data-ref');
      if (!ref) return;
      if (/^(data:|https?:)/i.test(ref)) { arrive(img); img.setAttribute('src', ref); if (XZ.media && XZ.media.armImg) XZ.media.armImg(img); return; }
      if (ref.indexOf(XZ.IDB_PREFIX) === 0 && XZ.media && (XZ.media.src || XZ.media.src)) {
        Promise.resolve((XZ.media.src || XZ.media.src)(ref.slice(XZ.IDB_PREFIX.length))).then(function (u) {
          if (!u) return;
          arrive(img);
          img.setAttribute('src', u);
          if (XZ.media.armImg) XZ.media.armImg(img);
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
    var lfCid = XZ.letterCid ? XZ.letterCid(m) : XZ.contactId();
    if (XZ.featGuard ? !XZ.featGuard('letter', lfCid) : (XZ.featOn && !XZ.featOn('letter', lfCid))) return;
    opts = opts || {};
    /* 信已经摊开在眼前＝信箱那几条横幅全收掉（言字卡进信箱/读信收横幅同口径） */
    if (XZ.notify && XZ.notify.dismissSrc) XZ.notify.dismissSrc('letter');
    var mine = m.from === 'me';
    /* 2026-12-26：次级动作在前、唯一主按钮「回一封信」压在最后（底栏右端），
       与聊天里摊开（去信箱｜回一封信）同一副左右秩序；药丸铺满见 CSS v532。
       DOM 里只调顺序，id / class / 事件绑定一个不动。 */
    var acts = '';
    if (opts.goMailbox) acts += '<button class="pbtn" id="lfGo" type="button">去信箱</button>';
    /* 收藏（2026-11-18）：信箱页传 onFav 才画——聊天里那层只是顺手摊开，不摆动作。 */
    if (opts.onFav) acts += '<button class="pbtn ghost' + (m.fav ? ' on' : '') + '" id="lfFav" type="button">' +
      (m.fav ? '已收藏' : '收藏') + '</button>';
    /* 标未读（2026-11-30）：误点开一封后能退回去。只在信箱页那一层给（传了 onUnread），
       聊天里顺手摊开的那一层不摆——那是「刚好看到」，不该顺手改信箱状态。 */
    if (!mine && opts.onUnread) acts += '<button class="pbtn ghost" id="lfUnread" type="button">标未读</button>';
    /* 分享（2026-12-31）：APK 调系统分享面板把这一封信发给别的应用。 */
    if (XZ.native && XZ.native.shareText) acts += '<button class="pbtn ghost" id="lfShare" type="button">分享</button>';
    if (opts.onDelete) acts += '<button class="pbtn ghost" id="lfDel" type="button">删除</button>';
    if (!mine && opts.onReply) acts += '<button class="pbtn" id="lfReply" type="button">回一封信</button>';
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
            XZ.pendingLetterBack = '';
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
        var sh = inFoot('#lfShare');
        if (sh) sh.addEventListener('click', function () {
          try {
            var ttl = (mine ? '寄给 ' + XZ.contactName(lfCid) : XZ.contactName(lfCid) + ' 的来信');
            if (XZ.native && XZ.native.shareText) XZ.native.shareText(String(m.text || ''), ttl);
          } catch (e) {}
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
      { full: true, foot: acts ? '<div class="lf-acts">' + acts + '</div>' : '',
        /* 从别页「跳过来看这一封」：信纸手点返回要回起跳那一页（见 app.js sheetOut） */
        backTo: opts.backTo || '' });
    if (!mine && !m.read) {
      m.read = true;
      XZ.touch();
      if (opts.onRead) opts.onRead(m);
    }
  };

  /* 每封未读信只掷一次；命中后延迟重查页面，避免进页与来信各掷一次。 */
  XZ.maybePushLetter = function (cid, delay) {
    var who = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('letter', who)) return false;
    if (XZ.permOn && !XZ.permOn('mailPush', who)) return false;
    var c = XZ.mailCfg(who);
    if (!c.pushOn || c.pushPct <= 0) return false;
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
    if (XZ.featOn && !XZ.featOn('letter', who)) return null;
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
        XZ.contactName(who) + (isReply ? ' 回了你一封信 · 点开看' : ' 给你寄来了一封信 · 点开看'),
        { letter: l.id }, who);
    }
    /* 一封信到站＝装扮池的一件事（言字卡 _mbLand 的 avlibFeed 同口径，试写的那封不算）。 */
    if (!opts.test && XZ.decoFeed) {
      try { XZ.decoFeed(who, XZ.DECO_HEAT_LETTER, 'letter'); } catch (e) {}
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
        /* 这一封的 id（2026-12-14，用户：「后台通知里的消息，进聊天看没有这条」）：
           信件正文不住聊天，通知却只带 cid——APK 点通知只会进聊天，读不到信。
           带着 id，原生点通知时交给 XZ.notify.openLetter 直接摊开这一封；
           前台横幅本来就有 action，不靠它。 */
        letter: l.id,
        /* 会话级判据：信落在**当前正看着的会话**里时，聊天里已经有一行
           「TA 给你寄来一封信 · 点开看」，横幅不再压一条一模一样的；
           信落在别的会话 → 照弹，点一下直达这一封。
           页内提示那一档聊天里没有这行，就别把人判成「已经看见了」——
           不带 cid，横幅照弹。 */
        cid: hasLine ? who : '',
        action: function () {
          /* 点横幅直达**这一封**（不是只把人扔到信箱列表）。
             记下点横幅时人在哪一页：信纸左上角返回要回那里，不是留在信箱
             （2026-12-05 用户报；与聊天里那行「点开看」同一口径）。 */
          XZ.pendingLetter = l.id;
          XZ.pendingLetterBack = (typeof location !== 'undefined' && location.hash) || '#/home';
          if (XZ.go) XZ.go('letter');
        }
      });
    }
    return l;
  };

  /* 那口钟。页面每 30 秒叫一次（app.js 的 boot 里起），刷新后第一次叫也走这里：
       ① 每一位各一条钟，没有排期 → 只排一个未来时刻，当场不投（不然一进站先来一封信，像 bug）；
       ② 到点 → 过四道闸（开关 / 每日额度 / 掷概率 / 库里有卡）→ 写一封；
          过点（后台冻结、关页面回来）照常到点兑现：只掷一次、最多写一封，随即重排
          ——iOS 主屏 PWA 没有后台定时器，靠这一条保证「到点的那封」回前台时补上
          （与 asTick 2026-12-27 同一口径）；
       ③ 回信那只钟到点 → 组装一封回信（planLetter 里已含引用与提及），
          **不等宽限**：那是「你寄出那封的答复」，离开期间到点也照递（言字卡 #1083）。
     返回这一拍做了什么，量具与面板都用得上：
       { wrote:'proactive'|'reply'|'', reason:'scheduled'|'off'|'night'|'daily'|'miss'|'empty'|'' } */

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
      if (XZ.featOn && !XZ.featOn('letter', who)) continue;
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
      /* 到点兑现（2026-12-27，与 asTick 同一口径）：过点的钟不再按 MAIL_GRACE 丢弃，
         iOS 主屏切后台回来时照常走下面的夜间/关闭/额度/概率闸，只掷一次、最多写一封，
         随后重排到未来；夜里/关闭/额度满仍只重排不补。 */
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
      if (XZ.featOn && !XZ.featOn('letter', target)) return;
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
    if (XZ.featOn && !XZ.featOn('letter', who)) return null;
    var text = kind === 'reply' ? XZ.planLetter(who) : XZ.letterBody(who);
    if (!text) return null;
    return XZ.mailDeliver(text, kind === 'reply' ? 'reply' : 'proactive',
      { test: true, cid: who, imgs: XZ.mailImgs(who) });
  };

  /* ---------- 夜间免打扰（2026-11-20，言字卡 night 同口径） ----------
     夜里 23:00–07:00（固定窗，不可调）：只拦【TA 主动】的事——
     主动开口（asTick）、主动来信（mailTick 的 proactive 支）、日程往聊天里推的那句
     （dlTick 只摘推送，日常账照更新）、抽字符（glyphTick）。周边/展柜的钟
     2026-12-01 已随功能退场。不拦的：你发一句话后的回话、你寄出去的信的回信、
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
    /* APK：系统免打扰（DND）开着时跟着静下来（2026-12-31）；系统一关自动恢复。 */
    if (XZ.deviceInfo && XZ.deviceInfo.dnd === true) return true;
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
     过点（后台冻结/关页面回来）照常兑现：只掷一次、最多落一轮，随即重排到未来
     ——iOS 主屏 PWA 没有后台定时器，靠这一条保证「到点的那次」在回前台时补上。
     首次点检只排期不投（mailTick 同口径，不然一进站先来一句）。 */
  XZ.asCfg = function (cid) {
    var s = XZ.settingsOf(cid);
    var m = (s.asChat && typeof s.asChat === 'object') ? s.asChat : {};
    var minMin = mailNum(m.minMin, 1, 1440, 1);
    var minN = mailNum(m.minN, 1, 5, 1);
    var c = {
      on: m.on !== false,
      pct: mailNum(m.pct, 0, 100, 10),
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 10)),
      minN: minN,
      maxN: Math.max(minN, mailNum(m.maxN, 1, 5, 2)),
      grpPct: mailNum(m.grpPct, 0, 100, 8)
    };
    XZ.settingPatch(cid, 'asChat', c);
    return XZ.settingsOf(cid).asChat;
  };
  function asGap(cid) {
    var c = XZ.asCfg(cid);
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 批量改多位联系人的「TA 主动开口」（2026-12-30，回复设置里的「批量管理」）：
     只写传入的字段（on / pct / minMin / maxMin / minN / maxN / grpPct），
     每位没点的字段照旧保留；规整口径与 asCfg 一字不差（min≤max、概率 0~100、
     间隔 1~1440 分、条数 1~5）。群聊与不存在的 cid 跳过，整批只 save / touch 一次。
     从关改成开的那几位顺手把下一次钟排到未来（asAt），免得一打开就把旧钟当场兑现。 */
  XZ.asBatchApply = function (cids, patch) {
    var list = Array.isArray(cids) ? cids : [];
    var allowed = { on: 1, pct: 1, minMin: 1, maxMin: 1, minN: 1, maxN: 1, grpPct: 1 };
    var p = {};
    Object.keys(patch || {}).forEach(function (k) {
      if (allowed[k] && patch[k] !== undefined && patch[k] !== null && patch[k] !== '') p[k] = patch[k];
    });
    if (!Object.keys(p).length) return 0;
    var n = 0, now = Date.now(), seen = {};
    /* 自己按 contacts 建索引：XZ.contact(cid) 找不到会退到第一位联系人，
       传进一个失效/不存在的 cid 就会误改到第一位头上（量具 B13 钉过）。 */
    var byId = {};
    (XZ.contacts ? XZ.contacts() : []).forEach(function (c) { if (c && c.id) byId[c.id] = c; });
    list.forEach(function (cid) {
      if (!cid || seen[cid]) return;
      seen[cid] = 1;
      var ct = byId[cid];
      if (!ct || ct.kind === 'group') return;
      var cur = XZ.asCfg(cid);
      var wasOn = cur.on !== false;
      var minMin = p.minMin !== undefined ? mailNum(p.minMin, 1, 1440, cur.minMin) : cur.minMin;
      var minN = p.minN !== undefined ? mailNum(p.minN, 1, 5, cur.minN) : cur.minN;
      var next = {
        on: p.on !== undefined ? !!p.on : wasOn,
        pct: p.pct !== undefined ? mailNum(p.pct, 0, 100, cur.pct) : cur.pct,
        minMin: minMin,
        maxMin: Math.max(minMin, p.maxMin !== undefined ? mailNum(p.maxMin, 1, 1440, cur.maxMin) : cur.maxMin),
        minN: minN,
        maxN: Math.max(minN, p.maxN !== undefined ? mailNum(p.maxN, 1, 5, cur.maxN) : cur.maxN),
        grpPct: p.grpPct !== undefined ? mailNum(p.grpPct, 0, 100, cur.grpPct) : cur.grpPct
      };
      XZ.settingPatch(cid, 'asChat', next);
      if (!wasOn && next.on) {
        XZ.data.asAt = (XZ.data.asAt && typeof XZ.data.asAt === 'object') ? XZ.data.asAt : {};
        XZ.data.asAt[cid] = now + asGap(cid);
      }
      n++;
    });
    if (n) { XZ.save(); XZ.touch(); }
    return n;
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
     { spoke:cid|'', reason:'scheduled'|'off'|'night'|'call'|'survey'|'calm'|'invite'|'miss'|'empty'|'' } */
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
      /* 到点兑现（2026-12-27，iPhone 17 Pro Max 主屏 PWA 报「主动发消息概率 100%
         也不会发消息」）：以前过点超过 3 分钟（MAIL_GRACE）只重排不补发——
         iOS Safari 主屏切后台/锁屏会挂起整页定时器，回来时这口钟几乎必然已经过点，
         于是每一轮都被当 stale 丢掉，概率调到 100% 也一句不落。
         现在过点的钟照常走下面的闸：只掷一次、最多落一轮（minN~maxN），随即重排
         到未来；夜里免打扰／关掉／通话中照旧让过去不补。下面全是同步代码，
         30 秒拍与回前台补拍撞在一起也不会重入落两轮。 */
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
          XZ.callTalks(XZ.callCfg(who).chatMode)) {
        res.reason = res.reason || 'call';
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
        continue;
      }
      if (!c.on) {
        res.reason = res.reason || 'off';
        XZ.data.asAt[who] = now + asGap(who);
        dirty = true;
      } else if (XZ.askSurveyTick && XZ.askSurveyTick(who)) {
        /* TA 出问卷（2026-12-04 第六轮）：主动开口这一拍先掷问卷；中了就由问卷
           顶掉这一句普通开口，不另开一条钟。ask.js 里面自己守群聊 / 等答 /
           间隔 / 总开关 / 概率，这里只负责「这一拍属于他」。 */
        res.reason = res.reason || 'survey';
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
          /* 群聊设置里的「开口概率」也管主动开口（2026-12-01，用户：「多个联系人时，
             联系人主动发送消息的频率没有完全分开计算」）：
             以前落群只看本人的 asChat.grpPct，群聊设置里把某位设成 0% 也照样往群里落——
             面板写着「0＝在群里从不主动开口」，主动开口这一路却绕过了它。
             现在每个候选群各掷一次这位在本群的开口概率：0 不落、中间档按比例落；
             没掷中＝落回他自己的单聊（话照说，只是不落进这个群）。
             单人单聊本来每人一条钟（data.asAt[cid]），这里只把「落进哪个群」补齐。 */
          var okSeats = [];
          for (var si = 0; si < seats.length; si++) {
            var sp = 100;
            try { sp = XZ.groupMemberBh(seats[si], who).speakPct; } catch (e) { sp = 100; }
            if (sp <= 0) continue;
            if (sp < 100 && Math.random() * 100 >= sp) continue;
            okSeats.push(seats[si]);
          }
          if (okSeats.length) to = okSeats[Math.floor(Math.random() * okSeats.length)];
        }
        /* 擦雾看字（2026-12-05，js/calm.js）：放在**落点定了之后**才掷——
           · 只在这一拍真的落回他自己（to === who）时才可能擦雾：这一拍本该落群，
             就照旧在群里说话，不把群里的那一句抢成单聊里的一张卡；
           · 也只在这一拍真掷中了 c.pct 才擦（pct=0＝这一位从不主动开口，
             老口径是沉默，这里不能绕过它）。
           calm.js 自己守冷天／夜间／等人擦／间隔／一天几回／总开关／概率。
           ⚠ 量具（navigator.webdriver）里不自动擦雾：几十支量具都在数「主动开口这一拍
             落了什么」，随机插一张卡会把条数与文本搅乱（与「闲聊反问」同一个道理，
             那一支守在自己的调用处）。量具要量这条链就直呼 XZ.Calm.fogNow()／fogTick(cid,true)。 */
        var wdOff = false;
        try { wdOff = !!(typeof navigator !== 'undefined' && navigator.webdriver); } catch (e) {}
        if (!wdOff && to === who && XZ.calmFogTick && XZ.calmFogTick(who)) {
          res.reason = res.reason || 'calm';
          XZ.data.asAt[who] = now + asGap(who);
          dirty = true;
          continue;
        }
        /* TA 来邀你（2026-12-05，js/together.js）：与擦雾同一位置、同一套纪律——
           落点定了（to === who）才掷、只在这一拍真掷中了 c.pct 才掷；中了就**顶掉**这一句普通
           开口（不要同一拍又邀又聊）。together.js 自己守群聊／权限／夜间／天气／挂着的那张／
           冷却／概率，量具（webdriver）里不自动来。
           ⚠ 排在擦雾**之后**：同一拍两样都掷中时先擦雾（那是 TA 写了句什么），
             别把「玻璃上那句」抢成一张邀请卡。 */
        if (!wdOff && to === who && XZ.togetherTick && XZ.togetherTick(who)) {
          res.reason = res.reason || 'invite';
          XZ.data.asAt[who] = now + asGap(who);
          dirty = true;
          continue;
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
  /* ---------- 监视（2026-12-04 收口：全天常驻 · 只在露相窗露脸） ----------
     口径：
       · 监视是全天常驻状态，不靠随机时段决定「开/关」；
       · 所有单聊联系人默认开着，用户可以逐位关；
       · 开着的联系人看到同一份内容：全部单聊、聊天历史、跨会话、使用时长、作息；
       · 群聊固定不参与监视本身（群里没有监视者，也不作为被监视的一方）；
         2026-12-05 起群聊**参与转发**：群里的记录能被开着的联系人转来，
         单聊记录也能由他们转到群里（由群里开着的成员署名，view-chuanxun 收口）；
       · 随机的是「露相窗」（翻看窗口）：每人一条钟，到点直接开窗，
         **不再掷「这次要不要看」的概率**——监视一直在，只是平时不露出来；
         窗口里才显示「正在翻看」；
       · 2026-12-06：引用别处的话 / 转来一段**不再只在露相窗里**——监视是全天常驻的，
         开着的这一位随时都可能取用别处的记录；由 leakCoolMin（两次之间至少隔几分钟）
         管住节奏。露相窗从此只管「露不露『正在翻看』这枚标」，不管能不能转。
     数据：
       settings.watch＝全局节奏（pct 已退役：老档里那个数读到时忽略）
       settings.byCid[cid].watchOn＝这一位开没开（缺省＝开）
       data.watch.byCid[cid]＝{ until, lastLeakAt, peekN, peekNextAt, seen, log }
       data.watch.until / lastLeakAt / by / seen 是**老档兼容槽**：首次 tick 搬到当前联系人，
       之后每次状态变化仍镜像一份，老读者与老量具照旧读得到。 */
  function watchNorm(w) {
    w = (w && typeof w === 'object' && !Array.isArray(w)) ? w : {};
    var minMin = mailNum(w.minMin, 1, 1440, 30);
    var durMin = mailNum(w.durMin, 1, 180, 5);
    /* 来敲门（2026-12-05）：你在这一位这儿聊天时，别的单聊联系人按概率来敲一下。
       这一格独立于露相节奏——露相是「他在看什么」，敲门是「他想找你说话」。
       pct 每掷一次的中签率；coolMin 两回之间至少隔几分钟；daily 一天最多几回。 */
    var kn = (w.knock && typeof w.knock === 'object' && !Array.isArray(w.knock)) ? w.knock : {};
    return {
      on: w.on !== false,
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(w.maxMin, 1, 1440, 120)),
      durMin: durMin,
      durMax: Math.max(durMin, mailNum(w.durMax, 1, 180, 15)),
      /* 两条概率 0~100 自由设（2026-12-24 用户：「联系人翻出旧对话的概率太高了。
         这两个功能的概率都需要，可以自由设置。」）：出厂从 40／25 降到 15／10，
         2026-12-25 用户再说「联系人翻出旧对话的概率太高了啊」：再降到 5／2，
         老档停在旧出厂值的分别由 watchProbBoot / watchProbBoot2 一次性挪过来，
         自己填的数不碰。 */
      /* 两条各自的开关（2026-12-25 用户：「还需要有开启或关闭的按钮」）：老档缺键＝开（true）。 */
      quoteOn: w.quoteOn !== false,
      leakOn: w.leakOn !== false,
      quotePct: mailNum(w.quotePct, 0, 100, 5),
      leakPct: mailNum(w.leakPct, 0, 100, 2),
      /* 跨会话动作（引用别处 / 转来一段）两次之间至少隔几分钟（2026-12-06）：
         监视全天常驻，取用别处的记录不再只在露相窗里，节奏靠这一格管。
         0＝不限（连着聊时可以快一些，但不建议）。 */
      leakCoolMin: mailNum(w.leakCoolMin, 0, 240, 0),
      /* 翻出旧对话 / 转来一段时每次带几条（2026-12-24 用户：
         「为什么联系人翻出旧对话 转发聊天记录只转发1~3条 无法自由设置区间」）：
         原来写死 1~2 条（两边都有话时至少 2 条，遇到转发卡摊平后像 3 条）。
         用户 2026-12-24 追问「这个区间应该可以由用户自由设置」：不设 20 的小上限，
         1~9999 条都能填（实际受历史里可转条数限制），出厂 1~3（上限不小于下限）。 */
      fwdMin: mailNum(w.fwdMin, 1, 9999, 1),
      fwdMax: Math.max(mailNum(w.fwdMin, 1, 9999, 1), mailNum(w.fwdMax, 1, 9999, 3)),
      knock: {
        on: kn.on !== false,
        pct: mailNum(kn.pct, 0, 100, 6),
        coolMin: mailNum(kn.coolMin, 1, 120, 8),
        daily: mailNum(kn.daily, 0, 24, 4)
      }
    };
  }
  XZ.watchCfg = function () {
    var w = XZ.data && XZ.data.settings ? XZ.data.settings.watch : null;
    return watchNorm(w);
  };
  function watchGap(c) { return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000; }
  function watchDur(c) { return (c.durMin + Math.random() * (c.durMax - c.durMin)) * 60000; }
  /* ---------- 使用时长与作息（2026-12-04 第 3 步） ----------
     监视说明里写着「使用时长与作息」，这里给它一本真账：
       data.use = { day:'YYYY-MM-DD', ms, lastAt, nights:[dayKey] }
     · 只在页面前台累计；两拍间隔 >2 分钟（切后台/关页回来）不计；
     · 0~5 点还在前台用、且今天已经用够 20 分钟，才把这一晚记进 nights——
       刚打开两分钟就报「这么晚还没睡」太假，量具跑几秒也不会中。
     ⚠ 全局一本，不按联系人分：所有监视者看到的是同一份。
     ⚠ 这本书只给「开场即翻到了什么」取料用，不参与翻看窗口的开关。 */
  function watchDayKey(t) {
    var d = new Date(t);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function watchUseTick(now) {
    if (!XZ.data) return;
    var u = XZ.data.use;
    if (!u || typeof u !== 'object' || Array.isArray(u)) u = XZ.data.use = { day: '', ms: 0, lastAt: 0, nights: [] };
    if (!Array.isArray(u.nights)) u.nights = [];
    if (typeof u.ms !== 'number' || !isFinite(u.ms) || u.ms < 0) u.ms = 0;
    if (typeof u.lastAt !== 'number' || !isFinite(u.lastAt) || u.lastAt < 0) u.lastAt = 0;
    var changed = false;
    var day = watchDayKey(now);
    if (u.day !== day) { u.day = day; u.ms = 0; u.lastAt = 0; changed = true; }
    var hidden = false;
    try { hidden = !!(document && document.hidden); } catch (e) {}
    var gap = now - (u.lastAt || now);
    if (!hidden && u.lastAt > 0 && gap > 0 && gap <= 120000) {
      u.ms = Math.min(24 * 3600000, u.ms + gap);
      changed = true;
    }
    u.lastAt = hidden ? 0 : now;
    var h = new Date(now).getHours();
    if (!hidden && h >= 0 && h < 5 && u.ms >= 20 * 60000) {
      if (u.nights.indexOf(day) < 0) {
        u.nights.push(day);
        if (u.nights.length > 14) u.nights = u.nights.slice(-14);
        changed = true;
      }
    }
    if (changed) XZ.save();
  }
  /* 给「开场即翻到了什么」取料：今天用了多久、是不是还在深夜、最近几晚。 */
  XZ.watchUsage = function () {
    var u = XZ.data && XZ.data.use;
    if (!u || typeof u !== 'object' || Array.isArray(u)) return null;
    var now = Date.now();
    var day = watchDayKey(now);
    var ms = (u.day === day && u.ms > 0) ? u.ms : 0;
    var nights = Array.isArray(u.nights) ? u.nights.filter(function (x) { return typeof x === 'string'; }) : [];
    return {
      todayMs: ms,
      minutes: Math.floor(ms / 60000),
      lateNow: new Date(now).getHours() < 5,
      nights: nights.slice(-7)
    };
  };
  XZ.watchUseTick = watchUseTick;
  function watchCurrentCid() {
    var cid = (XZ.contactId ? XZ.contactId() : '') || '';
    return cid;
  }
  function watchIsGroup(cid) {
    try { return !!(XZ.isGroup && XZ.isGroup(cid)); } catch (e) { return false; }
  }
  /* 每人一本账；make=false 只读不建。 */
  function watchBucket(cid, make) {
    if (!XZ.data || !cid) return null;
    if (!XZ.data.watch || typeof XZ.data.watch !== 'object' || Array.isArray(XZ.data.watch)) {
      if (!make) return null;
      XZ.data.watch = { until: 0, lastLeakAt: 0, byCid: {} };
    }
    var w = XZ.data.watch;
    if (!w.byCid || typeof w.byCid !== 'object' || Array.isArray(w.byCid)) {
      if (!make) return null;
      w.byCid = {};
    }
    var b = w.byCid[cid];
    if ((!b || typeof b !== 'object' || Array.isArray(b))) {
      if (!make) return null;
      b = w.byCid[cid] = {};
    }
    if (typeof b.until !== 'number' || !isFinite(b.until)) b.until = 0;
    if (typeof b.lastLeakAt !== 'number' || !isFinite(b.lastLeakAt)) b.lastLeakAt = 0;
    if (typeof b.peekN !== 'number' || !isFinite(b.peekN)) b.peekN = 0;
    if (typeof b.peekNextAt !== 'number' || !isFinite(b.peekNextAt)) b.peekNextAt = 0;
    /* APK 小框「探头」自己一条钟（2026-12-04）：从前它跟露相窗共用 peekNextAt/peekN，
       后台一探头就把下一次露相排到 2~5 分钟后，露相窗几乎连成一片。 */
    if (typeof b.apkNextAt !== 'number' || !isFinite(b.apkNextAt)) b.apkNextAt = 0;
    if (typeof b.apkN !== 'number' || !isFinite(b.apkN)) b.apkN = 0;
    /* 「真在聊天里说一句」的冷却（2026-12-04）：按人算，6 小时最多一句。 */
    if (typeof b.lastSayAt !== 'number' || !isFinite(b.lastSayAt)) b.lastSayAt = 0;
    if (!b.seen || typeof b.seen !== 'object' || Array.isArray(b.seen)) b.seen = null;
    if (!Array.isArray(b.log)) b.log = [];
    if (b.log.length > 30) b.log = b.log.slice(-30);
    return b;
  }
  /* 老档兼容：把全局 until/by/seen/nextAt 搬到当前联系人；老读者直接写
     data.watch.until 时以它为准（0＝收掉）。 */
  function watchMigrateLegacy() {
    if (!XZ.data) return;
    var w = XZ.data.watch;
    if (!w || typeof w !== 'object' || Array.isArray(w)) {
      XZ.data.watch = { until: 0, lastLeakAt: 0, byCid: {} };
      w = XZ.data.watch;
    }
    if (!w.byCid || typeof w.byCid !== 'object' || Array.isArray(w.byCid)) w.byCid = {};
    var cid = watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return;
    var b = watchBucket(cid, true);
    if (!b) return;
    var dirty = false;
    if (typeof w.until === 'number' && isFinite(w.until) && w.until !== b.until) {
      b.until = w.until > 0 ? w.until : 0;
      dirty = true;
    }
    if (typeof w.lastLeakAt === 'number' && isFinite(w.lastLeakAt) && w.lastLeakAt > 0 && !(b.lastLeakAt > 0)) {
      b.lastLeakAt = w.lastLeakAt;
      dirty = true;
    }
    if (w.seen && typeof w.seen === 'object' && !b.seen) {
      b.seen = w.seen;
      dirty = true;
    }
    if (typeof w.peekN === 'number' && isFinite(w.peekN) && w.peekN > 0 && !(b.peekN > 0)) {
      b.peekN = w.peekN;
      dirty = true;
    }
    if (typeof w.peekNextAt === 'number' && isFinite(w.peekNextAt) && w.peekNextAt > 0 && !(b.peekNextAt > 0)) {
      b.peekNextAt = w.peekNextAt;
      dirty = true;
    }
    /* 老 reader / 老量具直接写 data.watchNextAt：与这一本不同就以它为准。 */
    if (typeof XZ.data.watchNextAt === 'number' && isFinite(XZ.data.watchNextAt) && XZ.data.watchNextAt > 0 &&
        XZ.data.watchNextAt !== b.peekNextAt) {
      b.peekNextAt = XZ.data.watchNextAt;
      dirty = true;
    }
    return dirty;
  }
  /* 把当前这一本镜像到老槽：老 reader / 老量具读 data.watch.until 等照旧。 */
  function watchMirrorLegacy() {
    if (!XZ.data) return;
    var cid = watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return;
    var b = watchBucket(cid, false);
    if (!b) return;
    var w = XZ.data.watch;
    if (!w || typeof w !== 'object') return;
    w.until = b.until > 0 ? b.until : 0;
    w.lastLeakAt = b.lastLeakAt > 0 ? b.lastLeakAt : 0;
    w.by = b.until > 0 ? cid : '';
    w.seen = b.seen || null;
    w.peekN = b.peekN || 0;
    w.peekNextAt = b.peekNextAt || 0;
    XZ.data.watchNextAt = b.peekNextAt || 0;
  }
  /* 这一位有没有监视权（只看按人开关；总开关另算）。 */
  XZ.watchPermOn = function (cid) {
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return false;
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : (XZ.data && XZ.data.settings) || {};
    return s.watchOn !== false;
  };
  /* 这一位能看到什么（2026-12-04）：按人各一份范围。
       chats  全部单聊（关掉＝只看你们这一本，跨会话自然也没有）
       history 聊天历史（能翻你们早前说过的话）
       cross  跨会话（能把别处的话引过来、转过来）
       usage  使用时长 / routine 作息（能看见并偶尔提一句）
     缺键一律＝开（老档零迁移）；全部单聊关掉时跨会话读作关。 */
  XZ.WATCH_SCOPES = ['chats', 'history', 'cross', 'usage', 'routine'];
  XZ.watchScopeOf = function (cid) {
    cid = cid || watchCurrentCid();
    var s = XZ.settingsOf ? XZ.settingsOf(cid) : (XZ.data && XZ.data.settings) || {};
    var m = (s.watchScope && typeof s.watchScope === 'object' && !Array.isArray(s.watchScope)) ? s.watchScope : {};
    var chats = m.chats !== false;
    return {
      chats: chats,
      history: m.history !== false,
      /* 全部单聊关了，跨会话读作关（存档里那个 true 不再有意义，UI 也跟着显示关）。 */
      cross: chats ? (m.cross !== false) : false,
      usage: m.usage !== false,
      routine: m.routine !== false
    };
  };
  XZ.watchScopeOn = function (cid, key) {
    var sc = XZ.watchScopeOf(cid);
    if (!sc) return false;
    if (key === 'cross' && !sc.chats) return false;
    return !!sc[key];
  };
  XZ.watchScopeSet = function (cid, patch) {
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return null;
    var cur = XZ.watchScopeOf(cid);
    var next = {};
    XZ.WATCH_SCOPES.forEach(function (k) {
      next[k] = (patch && Object.prototype.hasOwnProperty.call(patch, k)) ? !!patch[k] : !!cur[k];
    });
    if (!next.chats) next.cross = false;
    if (XZ.settingPatch) XZ.settingPatch(cid, 'watchScope', next);
    /* 刚关掉的那一类料，如果正是「最近看到」里挂着的那条，当场清掉——
       否则关掉使用时长后，说明层还写着「看到你今天用了 3 小时」。 */
    var b = watchBucket(cid, false);
    if (b && b.seen) {
      var k = b.seen.kind;
      var drop = (k === 'usage' && !next.usage) ||
        (k === 'routine' && !next.routine) ||
        ((k === 'old' || k === 'recall') && !next.history) ||
        (k === 'xchat' && (!next.chats || !next.cross)) ||
        (k === 'habit' && (!next.history || !next.chats || !next.cross));
      if (drop) b.seen = null;
    }
    XZ.touch();
    return XZ.watchScopeOf(cid);
  };
  /* 「最近看到」的一条属于哪一格范围（给 UI 过滤用）：关掉哪一类，旧日志也不列。 */
  XZ.watchLogKindScope = function (kind) {
    if (kind === 'usage') return 'usage';
    if (kind === 'routine') return 'routine';
    if (kind === 'old' || kind === 'recall') return 'history';
    if (kind === 'xchat') return 'cross';
    if (kind === 'habit') return 'history';
    return '';
  };
  XZ.watchLogVisible = function (e) {
    if (!e || !e.cid) return false;
    var k = XZ.watchLogKindScope(e.kind);
    if (!k) return true;
    return XZ.watchScopeOn(e.cid, k);
  };
  /* 习惯 / 规律（2026-12-04）：从已有聊天历史里算一条「他看得出来」的规律，
     只在露相窗 seed 时现算，不常驻、不新增权限。
     · 这一周你在这一本说了多少句（history）；
     · 别处聊得最多的是谁（要 chats ＋ cross，跨会话那本账）。
     阈值 20 句，太少不硬凑。 */
  XZ.watchHabit = function (cid) {
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return '';
    if (!XZ.chat || !XZ.contacts) return '';
    var now = Date.now(), week = 7 * 86400000;
    function countIn(x, mineOnly) {
      var ms = (XZ.chat(x).msgs) || [], n = 0;
      for (var i = ms.length - 1; i >= 0; i--) {
        var m = ms[i], t = (m && m.t) || 0;
        if (!t || now - t > week) continue;
        if (m.from === 'me' || (!mineOnly && m.from === 'ta')) n++;
      }
      return n;
    }
    var mine = countIn(cid, true);
    var crossOn = !XZ.watchScopeOn ||
      (XZ.watchScopeOn(cid, 'chats') && XZ.watchScopeOn(cid, 'cross'));
    if (crossOn) {
      var best = { n: 0, name: '' };
      XZ.contacts().forEach(function (o) {
        if (!o || !o.id || o.id === cid || o.kind === 'group') return;
        var n = countIn(o.id, false);
        if (n > best.n) best = { n: n, name: o.name || '' };
      });
      if (best.n >= 20 && best.n >= mine * 1.2) {
        return '这周你和「' + (best.name || '别人') + '」聊得最多（' + best.n + ' 句）';
      }
    }
    if (mine >= 20) return '这周你在这里说了 ' + mine + ' 句';
    return '';
  };
  /* 全天常驻状态：总开关 + 这一位开着 + 不是群。 */
  XZ.watchAlways = function (cid) {
    if (!XZ.data || !XZ.data.settings) return false;
    if (!XZ.watchCfg().on) return false;
    cid = cid || watchCurrentCid();
    return XZ.watchPermOn(cid);
  };
  XZ.watchPeople = function () {
    var out = [];
    var list = (XZ.contacts ? XZ.contacts() : []);
    list.forEach(function (o) {
      if (!o || !o.id || o.kind === 'group') return;
      if (!XZ.watchAlways(o.id)) return;
      var b = watchBucket(o.id, false) || {};
      out.push({
        cid: o.id,
        name: o.name || '',
        on: true,
        peeking: !!(b.until > Date.now()),
        until: b.until || 0,
        nextAt: b.peekNextAt || 0,
        lastAt: (b.seen && b.seen.at) || 0,
        seen: b.seen || null
      });
    });
    return out;
  };
  /* 收回监视权时，如果这一位正握着夜间锁，当场解掉（别等 30 秒拍）。 */
  function watchReleaseCare(cid) {
    try {
      if (!XZ.careNightState || !XZ.careNightOverride) return;
      var ns = XZ.careNightState();
      if (ns && ns.active && (!cid || ns.by === cid)) XZ.careNightOverride();
    } catch (e) {}
  }
  XZ.watchOnSet = function (cid, on) {
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return false;
    if (XZ.settingSet) XZ.settingSet(cid, 'watchOn', !!on);
    var b = watchBucket(cid, false);
    if (!on && b) { b.until = 0; b.peekNextAt = 0; b.peekN = 0; b.apkNextAt = 0; b.apkN = 0; b.lastSayAt = 0; b.seen = null; }
    /* 收回时把老兼容槽也一起清：否则下一拍 watchMigrateLegacy 会把旧 until
       搬回这一本（或搬到另一位），翻看窗“诈尸”。 */
    if (!on) { watchMirrorLegacy(); watchReleaseCare(cid); }
    XZ.touch();
    XZ.watchChromePaint();
    return true;
  };
  XZ.watchAllOff = function () {
    var list = (XZ.contacts ? XZ.contacts() : []);
    list.forEach(function (o) {
      if (!o || !o.id || o.kind === 'group') return;
      if (XZ.settingSet) XZ.settingSet(o.id, 'watchOn', false);
    });
    var w = XZ.data && XZ.data.watch;
    if (w && w.byCid) {
      Object.keys(w.byCid).forEach(function (k) {
        var b = w.byCid[k];
        if (b) { b.until = 0; b.peekNextAt = 0; b.peekN = 0; b.apkNextAt = 0; b.apkN = 0; b.lastSayAt = 0; b.seen = null; }
      });
    }
    if (w) { w.until = 0; w.by = ''; w.seen = null; }
    if (XZ.data) XZ.data.watchNextAt = 0;
    watchReleaseCare('');
    XZ.touch();
    XZ.watchChromePaint();
  };
  XZ.watchOn = function (cid) {
    if (!XZ.data) return false;
    cid = cid || watchCurrentCid();
    if (!XZ.watchAlways(cid)) return false;
    var b = watchBucket(cid, false);
    if (b && b.until > Date.now()) return true;
    var w = XZ.data.watch;
    return !!(w && w.until > Date.now() && (!w.by || w.by === cid));
  };
  XZ.watchLeftMin = function (cid) {
    cid = cid || watchCurrentCid();
    var b = watchBucket(cid, false);
    var until = b ? b.until : 0;
    if (!(until > Date.now())) {
      var w = XZ.data && XZ.data.watch;
      until = (w && w.until > Date.now()) ? w.until : 0;
    }
    if (!(until > Date.now())) return 0;
    return Math.max(1, Math.ceil((until - Date.now()) / 60000));
  };
  XZ.watchBy = function (cid) {
    cid = cid || watchCurrentCid();
    return XZ.watchOn(cid) ? cid : '';
  };
  XZ.watchByName = function (cid) {
    cid = cid || watchCurrentCid();
    if (!cid || !XZ.watchAlways(cid) || !XZ.contact) return '';
    var c = XZ.contact(cid);
    return (c && c.name) || '';
  };
  /* 页面级的极淡状态点：只要有人开着就亮（不再只在随机窗口里）。
     2026-12-03 晚起齿轮上那粒点撤场（用户圈图：删掉），状态只留 body.xz-watch-on（别的钩子读它）
     与聊天页 #cxWatch；齿轮只把状态写进 title。 */
  XZ.watchChromePaint = function () {
    try {
      if (typeof document === 'undefined' || !document.body) return;
      var people = XZ.watchPeople();
      var on = people.length > 0;
      document.body.classList.toggle('xz-watch-on', on);
      var g = document.querySelector('.dw-tool[data-k="device"]');
      if (g) {
        g.classList.remove('has-watch');
        g.title = on ? ('设置 · ' + XZ.watchGlobalText()) : '设置';
      }
    } catch (e) {}
  };
  XZ.watchGlobalText = function () {
    var c = XZ.watchCfg();
    if (!c.on) return '监视关着';
    var p = XZ.watchPeople();
    if (!p.length) return '没人有监视权';
    var peeking = p.filter(function (x) { return x.peeking; }).length;
    return p.length + ' 位全天在看' + (peeking ? ' · ' + peeking + ' 位正在翻看' : '');
  };
  /* 这一轮翻到了什么（只记最近一次）：说明层/小窗读它。 */
  XZ.watchMarkSeen = function (seen, cid) {
    if (!XZ.data) return;
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return;
    var b = watchBucket(cid, true);
    if (!b) return;
    var nm = (XZ.contact && XZ.contact(cid) && XZ.contact(cid).name) || '';
    var rec = {
      kind: (seen && seen.kind) || '',
      cid: (seen && seen.cid) || '',
      name: (seen && seen.name) || '',
      text: (seen && seen.text) || '',
      at: Date.now()
    };
    b.seen = rec;
    b.log.push({ at: rec.at, cid: cid, name: nm, kind: rec.kind, text: rec.text, srcCid: rec.cid, srcName: rec.name });
    if (b.log.length > 30) b.log = b.log.slice(-30);
    XZ.save();
  };
  XZ.watchSeen = function (cid) {
    cid = cid || watchCurrentCid();
    var b = watchBucket(cid, false);
    if (b) return b.seen || null;
    /* 只有「还没有这一本」的当前联系人，才回落到老兼容槽；
       别的联系人没有桶就是没有，不能拿当前这一位的旧记录顶上去。 */
    if (cid !== watchCurrentCid()) return null;
    var w = XZ.data && XZ.data.watch;
    return (w && w.seen && typeof w.seen === 'object') ? w.seen : null;
  };
  XZ.watchSeenText = function (cid) {
    var s = XZ.watchSeen(cid);
    if (!s) return '';
    if (s.kind === 'recall') return '刚翻到你撤回的那句';
    if (s.kind === 'old') return '翻了你早前说过的话';
    if (s.kind === 'xchat') return '看了你和' + (s.name ? '「' + s.name + '」' : '别人') + '的对话';
    if (s.kind === 'usage') return s.text || '看到你用了很久';
    if (s.kind === 'routine') return s.text || '看到你这么晚还醒着';
    if (s.kind === 'habit') return s.text || '看了你最近的聊天';
    return '';
  };
  XZ.watchLog = function (cid, n) {
    n = n || 10;
    var all = [];
    var w = XZ.data && XZ.data.watch;
    if (cid) {
      var b = watchBucket(cid, false);
      all = (b && b.log) ? b.log.slice() : [];
    } else if (w && w.byCid) {
      Object.keys(w.byCid).forEach(function (k) {
        var b = w.byCid[k];
        if (b && b.log && b.log.length) all = all.concat(b.log);
      });
    }
    /* 两条路都按「新的在前」回：从前按人取的时候直接 slice(0,n)，
       拿到的其实是**最老**的 n 条，最近看到的反而被挤掉（2026-12-04 修）。 */
    all.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return all.slice(0, n);
  };
  /* 跨会话动作冷却：按人算，别让一个人刚引/转完就接着又甩。
     2026-12-06：引用与转来共用这一条钟（都是「把别处的料搬过来」），
     间隔改成 settings.watch.leakCoolMin（默认 10 分钟，0＝不限）。 */
  XZ.watchLeakReady = function (cid) {
    cid = cid || watchCurrentCid();
    var b = watchBucket(cid, false);
    var at = (b && typeof b.lastLeakAt === 'number') ? b.lastLeakAt : 0;
    if (!(at > 0)) return true;
    var c = XZ.watchCfg();
    var cool = (c.leakCoolMin > 0 ? c.leakCoolMin : 0) * 60000;
    return !(Date.now() - at < cool);
  };
  XZ.watchMarkLeak = function (cid) {
    if (!XZ.data) return;
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return;
    var b = watchBucket(cid, true);
    if (!b) return;
    b.lastLeakAt = Date.now();
    XZ.save();
  };
  XZ.watchStatusText = function (cid) {
    var c = XZ.watchCfg();
    cid = cid || watchCurrentCid();
    if (!c.on) return '关着 · 不看也不管';
    if (!cid || watchIsGroup(cid)) return '群聊不参与监视 · 转发照常';
    if (!XZ.watchPermOn(cid)) return '这一位已收回 · 只看你们这本聊天';
    var nm = XZ.watchByName(cid);
    if (XZ.watchOn(cid)) return (nm || '这一位') + ' 正在翻看 · 还剩 ' + XZ.watchLeftMin(cid) + ' 分钟';
    return (nm || '这一位') + ' 全天在看 · 此刻没露相';
  };
  /* 露相到 usage / routine 时，TA 真在聊天里说一句（2026-12-04）。
     不另开消息通道：落账走 XZ.asSpeak（媒体/通知/未读同一套）。
     两道闸：每次露相只掷 35%，同一位 6 小时内最多一句；
     还要过「TA 主动开口」权限（asChat）——用户关了主动开口就不该有这句。 */
  function watchSayLine(s) {
    if (!s) return '';
    if (s.kind === 'habit') {
      var fact = s.text || '你最近聊得不少';
      var H = ['我看了下，' + fact, '说起来，' + fact];
      return H[Math.floor(Math.random() * H.length)];
    }
    if (s.kind === 'routine') {
      var R = ['这么晚还没睡？', '这个点还醒着，明天起得来吗', '又熬夜了，早点睡'];
      return R[Math.floor(Math.random() * R.length)];
    }
    var m = /(\d+)\s*小时/.exec(s.text || '');
    if (m) {
      var U = ['你今天都用了 ' + m[1] + ' 小时了，歇一会儿吧', '看到你用了 ' + m[1] + ' 小时，眼睛累不累'];
      return U[Math.floor(Math.random() * U.length)];
    }
    var V = ['你今天用得有点久了，歇一会儿吧', '别一直盯着屏幕，起来动一动'];
    return V[Math.floor(Math.random() * V.length)];
  }
  function sayScopeOk(cid, s) {
    if (!XZ.watchScopeOn) return true;
    if (s.kind === 'habit') return XZ.watchScopeOn(cid, 'chats') && XZ.watchScopeOn(cid, 'history');
    return XZ.watchScopeOn(cid, s.kind);
  }
  XZ.watchMaybeSay = function (cid, immediate) {
    if (!XZ.data || !XZ.data.settings) return false;
    cid = cid || watchCurrentCid();
    if (!cid || watchIsGroup(cid)) return false;
    if (!XZ.watchAlways(cid) || !XZ.watchOn(cid)) return false;
    var s = XZ.watchSeen(cid);
    if (!s || (s.kind !== 'usage' && s.kind !== 'routine' && s.kind !== 'habit')) return false;
    if (!sayScopeOk(cid, s)) return false;
    var b = watchBucket(cid, true);
    if (!b) return false;
    var now = Date.now();
    if (b.lastSayAt > 0 && now - b.lastSayAt < 6 * 3600000) return false;
    if (Math.random() * 100 >= 35) return false;
    /* 窗口太短就别排了：至少留 15 秒，让「正在翻看」先亮一会儿。 */
    if (!(b.until - now > 15000)) return false;
    var line = watchSayLine(s);
    if (!line) return false;
    b.lastSayAt = now;
    XZ.save();
    function say() {
      if (!XZ.watchAlways(cid) || !XZ.watchOn(cid)) return;
      if (!XZ.contact || !XZ.contact(cid)) return;
      if (XZ.permOn && !XZ.permOn('asChat', cid)) return;
      if (!sayScopeOk(cid, s)) return;
      if (XZ.asSpeak) { try { XZ.asSpeak(cid, [line], cid); } catch (e) {} }
    }
    if (immediate) { say(); return true; }
    setTimeout(say, 20000 + Math.random() * 70000);
    return true;
  };
  /* 立刻让某一位翻看一次（到点开启与设置里的「现在试一次」共用）。
     只改状态，不落 touch/paint：调用方各自收尾。 */
  XZ.watchStartNow = function (cid) {
    if (!XZ.data || !XZ.data.settings) return false;
    cid = cid || watchCurrentCid();
    if (!XZ.watchAlways(cid)) return false;
    var c = XZ.watchCfg();
    var b = watchBucket(cid, true);
    b.until = Date.now() + watchDur(c);
    b.peekN = (b.peekN || 0) + 1;
    /* 新的一段露相窗＝新的一段「留意期」：APK 探头重新计数、重新排第一拍。 */
    b.apkN = 0;
    b.apkNextAt = 0;
    b.seen = null;
    if (typeof XZ.watchSeedSeen === 'function') { try { XZ.watchSeedSeen(cid); } catch (e) {} }
    /* 有旧话的轮次里，跨会话习惯偶尔插一句（15%）：只换 old，不动 recall。
       放在 seed 之后、说话之前，view-chuanxun 那边不用再分叉。 */
    try {
      var seeded = XZ.watchSeen(cid);
      if (seeded && seeded.kind === 'old' && XZ.watchHabit && Math.random() < 0.15) {
        var habitNow = XZ.watchHabit(cid);
        if (habitNow && habitNow.indexOf('和「') >= 0) {
          XZ.watchMarkSeen({ kind: 'habit', cid: cid, text: habitNow }, cid);
        }
      }
    } catch (e3) {}
    if (typeof XZ.watchMaybeSay === 'function') { try { XZ.watchMaybeSay(cid); } catch (e) {} }
    watchMirrorLegacy();
    return true;
  };
  /* 返回这一拍做了什么（量具用得上）：
     { on, reason:'scheduled'|'off'|'start'|'end'|'stale'|'', people:[] } */
  XZ.watchTick = function () {
    if (!XZ.data || !XZ.data.settings) return { on: false, reason: '', people: [] };
    var now = Date.now();
    watchUseTick(now);
    var c = XZ.watchCfg();
    var res = { on: false, reason: '', people: [] };
    var dirty = watchMigrateLegacy() === true;
    XZ.watchChromePaint();
    if (!c.on) {
      var w0 = XZ.data.watch;
      if (w0 && w0.byCid) {
        Object.keys(w0.byCid).forEach(function (k) {
          var b = w0.byCid[k];
          if (b && (b.until > 0 || b.peekNextAt > 0)) {
            b.until = 0; b.peekNextAt = 0; b.peekN = 0; b.apkNextAt = 0; b.apkN = 0; b.lastSayAt = 0; b.seen = null; dirty = true;
          }
        });
      }
      if (w0) { w0.until = 0; w0.by = ''; w0.seen = null; }
      if (XZ.data.watchNextAt) { XZ.data.watchNextAt = 0; dirty = true; }
      if (dirty) XZ.touch();
      res.reason = 'off';
      return res;
    }
    var people = XZ.watchPeople();
    var started = 0;
    people.forEach(function (p) {
      var cid = p.cid;
      var b = watchBucket(cid, true);
      if (!b) return;
      if (b.until > 0) {
        if (now >= b.until) {
          b.until = 0;
          b.seen = null;
          b.peekN = 0;
          b.peekNextAt = now + watchGap(c);
          dirty = true;
          res.reason = res.reason || 'end';
        } else {
          res.on = true;
          p.peeking = true;
        }
        return;
      }
      if (!(b.peekNextAt > 0)) {
        b.peekNextAt = now + watchGap(c);
        dirty = true;
        res.reason = res.reason || 'scheduled';
        return;
      }
      if (now < b.peekNextAt) return;
      /* 到点兑现（2026-12-27，与 asTick 同一口径）：露相窗到点不再按 MAIL_GRACE 丢弃，
         iOS 主屏切后台回来照常开窗（每拍仍最多开 2 位）并把下一次排到未来。 */
      if (started >= 2) return;
      /* 到点就露相：不再掷「这次要不要看」的概率（2026-12-04）。
         监视是全天常驻的，露相窗只是它偶尔露出来的那一截。 */
      XZ.watchStartNow(cid);
      started++;
      res.on = true;
      res.reason = 'start';
      p.peeking = true;
    });
    watchMirrorLegacy();
    if (dirty) XZ.touch();
    else XZ.watchChromePaint();
    res.people = XZ.watchPeople();
    return res;
  };
  /* 只认表里这几枚：改一个字段不能把其余设成 undefined。
     关掉总开关时把所有人的翻看窗与排期一起收掉；开着时不动各人的名册。 */
  XZ.watchSet = function (patch) {
    if (!XZ.data || !XZ.data.settings) return XZ.watchCfg();
    var raw = Object.assign({}, XZ.data.settings.watch || {}, patch || {});
    var c = watchNorm(raw);
    XZ.data.settings.watch = c;
    if (!c.on) {
      var w = XZ.data.watch;
      if (w && w.byCid) {
        Object.keys(w.byCid).forEach(function (k) {
          var b = w.byCid[k];
          if (b) { b.until = 0; b.peekNextAt = 0; b.peekN = 0; b.apkNextAt = 0; b.apkN = 0; b.lastSayAt = 0; b.seen = null; }
        });
      }
      if (w) { w.until = 0; w.by = ''; w.seen = null; }
      XZ.data.watchNextAt = 0;
      /* 总开关关掉＝没人有监视权；正握着的夜间锁也当场解，别等下一拍。 */
      watchReleaseCare('');
    }
    XZ.touch();
    XZ.watchChromePaint();
    return c;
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
     过点照常兑现（只掷一次、最多换一样再重排，2026-12-27 与 asTick 同口径）；
     到点掷 settings.deco.pct，中了从「开了权限、且至少有两个选择」的项里挑一样换，
     聊天里落一行 system。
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

  /* 2027-01-01 换代（用户：「头像和昵称库的机制有问题，总是不触发；参考言字卡的才是正常的」；
     随后「装扮权限其实应该和言字卡的美化库一样，这两个功能应该一起优化」）：
     拆成两本独立账，各照言字卡对应实现，互不吃对方的热度/冷却/当日次数：
     ① **头像和昵称库**（ava/nick/meAva/meNick）＝言字卡 avatarlib 口径：
        event 档（出厂）TA 说一句 +3、来信 +8、通话 +6 → 攒够当前档位（rare 60/25/10）才换；
        夜里不换、冷却 60 分钟、当日上限 1/2/4；保留 pace:'interval' 按时间档（min~max 重抽）；
        总闸 `on` 与四项 `b.on` 默认开（老档签名迁一次）。
     ② **气泡与背景随机换**（bub/bg）＝言字卡美化库 looklib 的「随机换装」口径：
        独立开关 `lookOn`、独立三档 `lookRate`、独立账 `data.deco[cid].look`（heat/day/dayN/last）；
        同样由 TA 消息/来信/通话攒热度，池里要能抽出与当前不同的样式/背景才算有候选；
        夜里不换、60 分钟冷却、一日上限照 lookRate；切的动作走与手动点选同一条写回。
     两本账分开记账：头像换完只清头像热度/盖头像冷却，气泡换完只动 look 账；`decoTick` 一拍里
     两本各按自己的闸各最多换一样（与言字卡 avlibTick/aprandTick 同班车）。 */
  XZ.DECO_RATES = {
    1: { need: 60, max: 1, name: '很少' },
    2: { need: 25, max: 2, name: '偶尔' },
    3: { need: 10, max: 4, name: '常换' }
  };
  XZ.DECO_RATE_DEF = 2;
  XZ.DECO_HEAT_MSG = 3;
  XZ.DECO_HEAT_LETTER = 8;
  XZ.DECO_HEAT_CALL = 6;
  XZ.DECO_COOL_MS = 60 * 60 * 1000;
  XZ.DECO_HEAT_WHY = { msg: '聊得正密', letter: '刚收到一封来信', call: '刚通完电话' };
  /* 两本账的项分界：头像昵称库四格 / 美化库（气泡+背景）两格。 */
  XZ.DECO_AV_ITEMS = ['ava', 'nick', 'meAva', 'meNick'];
  XZ.DECO_LOOK_ITEMS = ['bub', 'bg'];
  function decoDayKey(ts) {
    var t = new Date(ts || Date.now());
    return t.getFullYear() + '-' + (t.getMonth() + 1) + '-' + t.getDate();
  }
  function decoLedgerNorm(o) {
    if (!o || typeof o !== 'object') o = {};
    if (typeof o.heat !== 'number' || !isFinite(o.heat) || o.heat < 0) o.heat = 0;
    if (typeof o.heatDay !== 'string') o.heatDay = '';
    if (typeof o.why !== 'string') o.why = '';
    if (typeof o.whyAt !== 'number' || !isFinite(o.whyAt)) o.whyAt = 0;
    if (typeof o.last !== 'number' || !isFinite(o.last) || o.last < 0) o.last = 0;
    if (typeof o.lastItem !== 'string') o.lastItem = '';
    if (typeof o.lastWhy !== 'string') o.lastWhy = '';
    if (typeof o.day !== 'string') o.day = '';
    if (typeof o.dayN !== 'number' || !isFinite(o.dayN) || o.dayN < 0) o.dayN = 0;
    return o;
  }
  /* 某一样该记在哪本账上：气泡/背景走美化库那本（d.look），头像昵称走 d 本体。 */
  function decoLedgerOf(d, item) {
    if (item === 'bub' || item === 'bg') {
      if (!d.look || typeof d.look !== 'object') d.look = {};
      return decoLedgerNorm(d.look);
    }
    return decoLedgerNorm(d);
  }
  XZ.decoCfg = function (cid) {
    var s = XZ.settingsOf(cid);
    var m = (s.deco && typeof s.deco === 'object') ? s.deco : {};
    var minMin = mailNum(m.minMin, 1, 1440, 120);
    var pace = m.pace === 'interval' ? 'interval' : 'event';
    var rate = (m.rate === 1 || m.rate === 2 || m.rate === 3) ? m.rate : XZ.DECO_RATE_DEF;
    var lookRate = (m.lookRate === 1 || m.lookRate === 2 || m.lookRate === 3) ? m.lookRate : XZ.DECO_RATE_DEF;
    var c = {
      /* 头像昵称库总闸（默认开，照言字卡 En 默认开）。 */
      on: m.on !== false,
      pace: pace,
      rate: rate,
      /* 美化库随机换（气泡/背景）自己的开关与节奏档（同言字卡 looklib 的 en/rate，默认也放开）。 */
      lookOn: m.lookOn !== false,
      lookRate: lookRate,
      minMin: minMin,
      maxMin: Math.max(minMin, mailNum(m.maxMin, 1, 1440, 360)),
      /* 旧字段保留读出（老档/老量具还读得到）；新机制不再掷 pct。 */
      pct: mailNum(m.pct, 0, 100, 40)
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
      /* 逐项授权默认开（对齐言字卡 En）；显式存下的 false 仍算关。 */
      b.on = b.on !== false;
      /* 图片去重的指纹索引（2026-11-28）：老档缺格补空，只有这之后新增的图
         进索引，老图之间无从比对、不追溯。 */
      if ((k === 'ava' || k === 'bg' || k === 'meAva') && (!b.sig || typeof b.sig !== 'object')) b.sig = {};
    });
    var b = (d.bub && typeof d.bub === 'object') ? d.bub : (d.bub = {});
    b.ta = (typeof b.ta === 'number' && isFinite(b.ta) && b.ta >= 0) ? b.ta : 0;
    b.radius = (typeof b.radius === 'number' && isFinite(b.radius) && b.radius >= 0) ? b.radius : 0;
    b.on = b.on !== false;
    /* 天气主题：脏值/老档一律 off（＝不启用，色板照旧）。 */
    b.wx = (typeof b.wx === 'string' && XZ.WX_BUB_TYPES.indexOf(b.wx) >= 0) ? b.wx : 'off';
    /* 自定义 CSS 方案池：{n, css}，at 存下标（-1＝用色板那套）。 */
    if (!Array.isArray(b.pool)) b.pool = [];
    b.pool = b.pool.filter(function (s) { return s && typeof s === 'object' && typeof s.css === 'string' && s.css.trim(); });
    b.at = (typeof b.at === 'number' && isFinite(b.at) && b.at >= -1 && b.at < b.pool.length) ? b.at : -1;
    if (typeof d.nextAt !== 'number' || !isFinite(d.nextAt)) d.nextAt = 0;
    /* 两本事件账（2027-01-01）：d 本体＝头像昵称库，d.look＝气泡/背景美化库随机换。 */
    decoLedgerNorm(d);
    if (!d.look || typeof d.look !== 'object') d.look = {};
    decoLedgerNorm(d.look);
    return d;
  };
  /* 事件热度唯一入口：TA 说一句 / 来信 / 通话各喂一点（群聊不参与）。
     头像昵称账：冷却窗内不攒；美化库账：总闸关/冷却窗内/池里没有可换候选时不攒
     （对齐言字卡 looklib aprandFeed：没候选不留一笔永远兑不了的热度）。 */
  XZ.decoFeed = function (cid, weight, kind) {
    if (!XZ.data) return 0;
    var c = XZ.contact(cid);
    if (!c || c.kind === 'group') return 0;
    var w = Number(weight);
    if (!isFinite(w) || w <= 0) return 0;
    var d = XZ.decoOf(cid), now = Date.now();
    var why = XZ.DECO_HEAT_WHY[kind] || '';
    if (!(d.last && now - d.last < XZ.DECO_COOL_MS)) {
      d.heat = Math.min(999, (Number(d.heat) || 0) + w);
      d.heatDay = decoDayKey(now);
      if (why) { d.why = why; d.whyAt = now; }
    }
    var lk = d.look;
    var sm = (XZ.settingsOf ? XZ.settingsOf(cid).deco : null) || {};
    var lookOn = sm.lookOn !== false;
    if (lookOn && !(lk.last && now - lk.last < XZ.DECO_COOL_MS) && decoPickable(d, XZ.DECO_LOOK_ITEMS)) {
      lk.heat = Math.min(999, (Number(lk.heat) || 0) + w);
      lk.heatDay = decoDayKey(now);
      if (why) { lk.why = why; lk.whyAt = now; }
    }
    XZ.save();
    return d.heat;
  };
  /* 换成功一次后的记账（唯一写手）：只清/盖这一样所属那本账（头像账 或 美化库账），
     清那本攒着的热度与来由、盖冷却时刻、记当日次数。 */
  function decoCharged(cid, item) {
    var d = XZ.decoOf(cid), now = Date.now(), key = decoDayKey(now);
    var o = decoLedgerOf(d, item);
    o.lastWhy = o.why || '';
    o.heat = 0; o.why = ''; o.whyAt = 0;
    o.last = now;
    o.lastItem = item || '';
    if (o.day !== key) { o.day = key; o.dayN = 0; }
    o.dayN = (Number(o.dayN) || 0) + 1;
    XZ.save();
  }
  /* 手动点池子那一枚＝现在就用：只清这一样所属那本账的热度并盖冷却时刻（言字卡同口径：
     刚亲手定下的形象/样式不该过一会儿又被自动换掉；不记进自动当日次数）。 */
  function decoManualMark(cid, item) {
    var d = XZ.decoOf(cid);
    var o = decoLedgerOf(d, item);
    o.heat = 0; o.why = ''; o.whyAt = 0;
    o.last = Date.now();
    XZ.save();
  }
  /* 这一位在指定那组里有没有「开了授权且能掷出第二样」的池子
     （默认全六项；decoTick 头像/美化两本各传自己的组做前置体检）。 */
  function decoPickable(d, keys) {
    if (!d) return false;
    var list = (keys && keys.length) ? keys : XZ.DECO_ITEMS;
    for (var i = 0; i < list.length; i++) {
      var k = list[i], b = d[k];
      if (!b || !b.on) continue;
      if (k === 'bub') {
        if (b.pool.length >= 2 || !!(XZ.LOOK && XZ.LOOK.ta && XZ.LOOK.ta.length >= 2)) return true;
      } else if (b.pool.length >= 2) return true;
    }
    return false;
  }
  /* 切节奏档（面板与量具共用）：只动头像昵称账；切到按时间＝当场排下一次（不让刚切的
     下一拍就换）；切回按热度＝清掉攒着的热度（言字卡 #3097 同口径，避免旧热度连发）。 */
  XZ.decoSetPace = function (cid, pace) {
    var next = pace === 'interval' ? 'interval' : 'event';
    var c = XZ.decoCfg(cid);
    c.pace = next;
    var d = XZ.decoOf(cid);
    d.heat = 0; d.why = ''; d.whyAt = 0;
    if (next === 'interval') {
      var lo = Math.max(1, +c.minMin || 120), hi = Math.max(lo, +c.maxMin || 360);
      d.nextAt = Date.now() + (lo + Math.random() * (hi - lo)) * 60000;
    } else {
      d.nextAt = 0;
    }
    XZ.save();
    return next;
  };
  XZ.decoSetRate = function (cid, rate) {
    var v = (Number(rate) === 1 || Number(rate) === 2 || Number(rate) === 3) ? Number(rate) : XZ.DECO_RATE_DEF;
    XZ.decoCfg(cid).rate = v;
    XZ.save();
    return v;
  };
  /* 美化库随机换（气泡/背景）：自己的开关与三档，跟头像昵称那本互不干扰。 */
  XZ.decoSetLookOn = function (cid, on) {
    XZ.decoCfg(cid).lookOn = !!on;
    XZ.save();
    return !!on;
  };
  XZ.decoSetLookRate = function (cid, rate) {
    var v = (Number(rate) === 1 || Number(rate) === 2 || Number(rate) === 3) ? Number(rate) : XZ.DECO_RATE_DEF;
    XZ.decoCfg(cid).lookRate = v;
    XZ.save();
    return v;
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
    if (wasAt) {
      /* 2026-12-25：删掉正在用的那张同样是「看得见的变化」——头像/背景/气泡当场
         退回默认，聊天记录也留一行（与池子点选/换回口径一致）；删没在用的不落行。 */
      var before = XZ.contactName(cid);
      if (item === 'bub') XZ.push('system', before + ' 给气泡换回了色板的样子', null, cid);
      else if (item === 'bg') XZ.push('system', before + ' 把这场聊天的背景换回去了', null, cid);
      else if (item === 'ava') XZ.push('system', '你把「' + before + '」的头像换回了默认', null, cid);
      else if (item === 'meAva') XZ.push('system', '你把自己的头像换回了默认', null, cid);
      XZ.touch();
    } else XZ.save();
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
  /* 气泡 CSS 兼容层（2026-12-04）：网上/mochi 那类网页聊天模板常用
     `.me / .friend / .message-me / .bubble` 这套类名，直接贴进本站会因为
     结构不同而一条都不命中。这里只在**选择器**上做一次改名，声明块原样保留：
       · `.me` / `.message-me`            → `.msg-out .msg-bubble`
       · `.friend` / `.ta` / `.message-friend` → `.msg-in .msg-bubble`
       · `.bubble` / `.bub`               → `.msg-bubble`
     容器＋气泡的写法（`.me .bubble`）先合成整条，避免变成 `.msg-out .msg-bubble .msg-bubble`。
     只在选择器段改名，`content:".me"` 这类声明一个字不动；认不出的选择器原样透传。 */
  function compatBubCss(css) {
    /* 网页聊天里习惯直接贴一段声明（没有选择器）：`border-radius:20px;box-shadow:…`。
       这种写法在本站原来的作用域解析里会被当成选择器丢掉，这里先包成 `.msg-bubble{…}`，
       两侧气泡一起生效；带 `{` 的正常样式照旧往下走。 */
    var probe = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (probe && probe.indexOf('{') < 0 && probe.indexOf(':') >= 0) {
      return '.msg-bubble{' + probe + '}';
    }
    function closeOf(text, start) {
      var depth = 0;
      for (var j = start; j < text.length; j++) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') { depth--; if (depth <= 0) return j; }
      }
      return text.length;
    }
    var ME = /(^|[\s>+~,(])\.me(?=[\s>+~.:#,)\[]|$)/g;
    var FRIEND = /(^|[\s>+~,(])\.(?:friend|ta)(?=[\s>+~.:#,)\[]|$)/g;
    var BUB = /(^|[\s>+~,(])\.(?:bubble|bub)(?=[\s>+~.:#,)\[]|$)/g;
    function one(sel) {
      var x = sel.trim(), hasBub = BUB.test(x);
      if (!x) return sel;
      /* 先认「容器＋气泡」连写（.me .bubble / .me.bubble / .me > .bubble），
         先合成整条，后面就不会再出现 .msg-bubble .msg-bubble 这种废物选择器。 */
      x = x.replace(/(^|[\s>+~,(])\.message-me\s*[>+~]?\s*\.(?:bubble|bub)(?=[\s>+~.:#,)\[]|$)/g, '$1.msg-out .msg-bubble');
      x = x.replace(/(^|[\s>+~,(])\.message-(?:friend|ta)\s*[>+~]?\s*\.(?:bubble|bub)(?=[\s>+~.:#,)\[]|$)/g, '$1.msg-in .msg-bubble');
      x = x.replace(/(^|[\s>+~,(])\.me\s*[>+~]?\s*\.(?:bubble|bub)(?=[\s>+~.:#,)\[]|$)/g, '$1.msg-out .msg-bubble');
      x = x.replace(/(^|[\s>+~,(])\.(?:friend|ta)\s*[>+~]?\s*\.(?:bubble|bub)(?=[\s>+~.:#,)\[]|$)/g, '$1.msg-in .msg-bubble');
      /* 再认整套模板自己带的「消息＋气泡」双类名。 */
      x = x.replace(/(^|[\s>+~,(])\.message-me(?=[\s>+~.:#,)\[]|$)/g, '$1.msg-out .msg-bubble');
      x = x.replace(/(^|[\s>+~,(])\.message-(?:friend|ta)(?=[\s>+~.:#,)\[]|$)/g, '$1.msg-in .msg-bubble');
      /* 只剩容器写法 `.me .bubble`：容器换成边、气泡换成本站气泡。 */
      var meSide = ME.test(x), frSide = FRIEND.test(x);
      ME.lastIndex = 0; FRIEND.lastIndex = 0; BUB.lastIndex = 0;
      if (meSide || frSide) {
        var side = meSide ? '.msg-out' : '.msg-in';
        if (hasBub) {
          x = x.replace(ME, '$1' + side).replace(FRIEND, '$1' + side).replace(BUB, '$1.msg-bubble');
        } else {
          x = x.replace(ME, '$1' + side + ' .msg-bubble').replace(FRIEND, '$1' + side + ' .msg-bubble');
        }
      } else if (hasBub) {
        x = x.replace(BUB, '$1.msg-bubble');
      }
      ME.lastIndex = 0; FRIEND.lastIndex = 0; BUB.lastIndex = 0;
      return x;
    }
    var src = String(css || ''), out = '', i = 0;
    while (i < src.length) {
      var b = src.indexOf('{', i);
      if (b < 0) { out += src.slice(i); break; }
      var sel = src.slice(i, b).trim(), e = closeOf(src, b + 1), body = src.slice(b + 1, e);
      if (sel.charAt(0) === '@') {
        out += sel + '{' + (/keyframes/i.test(sel) ? body : compatBubCss(body)) + '}';
      } else {
        out += sel.split(',').map(one).join(',') + '{' + body + '}';
      }
      i = e + 1;
    }
    return out;
  }
  XZ.compatBubCss = compatBubCss;
  /* 用户在聊天里发出去的「卡片」——它们本体也是 .msg-bubble，但各自有一套纸卡排版
     （底色/内距/圆角/行高/字体全在 muse-views.css 里写死）。用户上传的气泡 CSS 默认
     **不压到它们身上**（2026-12-04 用户：「提问功能发送的卡片现在莫名其妙直接应用
     上传的气泡 css 了」）：`.msg-bubble{background:#111;padding:2px}` 这种写法长在卡上，
     整张卷就被抹平了。
     哪一类想吃这段 CSS，由设置里的 settings.look.custom.cards 逐类打开（默认全关）；
     口径与「卡片开关」那一族一致：**默认不吃，用户点名才吃**。
     ⚠ 豁免是一串 :not()，别并成 `:not(.a,.b)`——那是 Selectors Level 4 写法，
       老 WebView 整条作废＝豁免失效（同一课在气泡方案那条注里记过）。
     ⚠ 只拦「选择器末节就是 .msg-bubble」的规则；用户明确写 `.msg-bubble.askc{…}`
       或 `.askc{…}` 仍然能单独给卡片上样式（那是他自己点名要改卡）。 */
  var CARD_BUB = [
    { k: 'ask', sel: '.askc', n: '提问卡', d: '提问 / 反问，一题一卡' },
    { k: 'survey', sel: '.svyc', n: '问卷卡', d: '一份多题的问卷' },
    { k: 'divine', sel: '.divine', n: '占卜牌卡', d: '聊天里抽到的那张牌' },
    { k: 'calm', sel: '.calmc', n: '擦雾卡', d: 'TA 写在起雾玻璃上的那句' },
    { k: 'invite', sel: '.invitec', n: '邀请卡', d: 'TA 邀你一起踩两分钟雪' }
  ];
  XZ.CARD_BUB = CARD_BUB;
  /* 当前该挂的豁免串：没打开的那几类各一枚 :not()，整串再包一层 :where()。
     ⚠ 必须是 :where()：它**零特异性**，挂上去不会让用户规则变重。早先直接拼 :not()，
       三枚类把 `.cx .msg-bubble` 从 (0,2,0) 抬到 (0,5,0)，反手压过了 v312 那条
       字号守护（(0,4,0)）——方案里写死 font-size 就又活了（_smoke_font_upload J2 当场红）。
       用 :where() 包住＝匹配照旧排除卡片、权重一分不涨。
     ⚠ 也别并成 `:not(.a,.b)`：Selectors Level 4 写法，老 WebView 整条作废＝豁免失效。 */
  function cardBubGuard() {
    var d = XZ.data;
    var c = d && d.settings && d.settings.look && d.settings.look.custom;
    var on = (c && c.cards && typeof c.cards === 'object') ? c.cards : {};
    var g = '';
    for (var i = 0; i < CARD_BUB.length; i++) {
      if (on[CARD_BUB[i].k] !== true) g += ':not(' + CARD_BUB[i].sel + ')';
    }
    return g ? ':where(' + g + ')' : '';
  }
  XZ.cardBubGuard = cardBubGuard;

  /* 本机气泡透明度（2027-01-01）：气泡页那根滑杆只在 <100 时算「用户动过」，
     出厂缺键／100% 返回空串＝按气泡作者写的原样显示，不替别人改效果。 */
  XZ.bubOpPct = function (cid) {
    var e = XZ.lookOf && XZ.lookOf(cid || (XZ.contactId ? XZ.contactId() : ''));
    var o = e && e.ext && e.ext.opacity;
    if (typeof o !== 'number' || !isFinite(o) || o >= 100) return '';
    return Math.max(0, Math.min(100, Math.round(o))) + '%';
  };
  /* 用户主动点开「卡片」开关（settings.look.custom.cards 有 true）且有自定义气泡 CSS
     时挂 data-user-card-on，让玻璃卡片整组给用户的卡片 CSS 让位，免得开关点了没反应。 */
  XZ.syncCardGuardAttr = function () {
    try {
      var c = XZ.data && XZ.data.settings && XZ.data.settings.look && XZ.data.settings.look.custom;
      var cards = c && c.cards;
      var any = !!(cards && Object.keys(cards).some(function (k) { return cards[k] === true; }));
      var cssOn = !!(c && c.on && String(c.css || '').trim());
      var d = XZ.decoOf && XZ.decoOf(XZ.contactId ? XZ.contactId() : '');
      var schemeOn = !!(d && d.bub && d.bub.at >= 0 && d.bub.pool && d.bub.pool[d.bub.at]);
      if (any && (cssOn || schemeOn)) document.documentElement.setAttribute('data-user-card-on', '1');
      else document.documentElement.removeAttribute('data-user-card-on');
    } catch (e) {}
  };

  /* CSS 作用域包裹：每条顶层规则的选择器都包上 scope；@media/@supports 递归进去，
     @keyframes 只透传（里面的百分比不是选择器）。解析不了的地方原样透传，顶多没效果。
     guard（可选）＝卡片豁免串：只挂在「末节就是 .msg-bubble」的选择器上，
     别的一字不动（一次写定，两种通道——自己调与气泡方案——同一副判据）。
     bubOp（可选）＝本机气泡透明度百分比；只在用户主动调低透明度时传，给命中
     .msg-bubble 的纯色背景再叠一层 color-mix，文字不跟着淡。 */
  var BUB_TARGET = /(^|[\s>+~])\.msg-bubble(?:[.:#][\w-]+(?:\([^()]*\))?)*$/;
  var BUB_COLOR_HEAD = /^(rgba?\([^()]*\)|hsla?\([^()]*\)|#[0-9a-fA-F]{3,8}|color-mix\((?:[^()]|\([^()]*\))*\)|var\([^()]*\)|transparent|currentColor)/i;
  function mixBubDecl(body, bubOp) {
    if (!bubOp || body.indexOf('background') < 0) return body;
    return body.replace(/(^|;)\s*(background(?:-color)?\s*:\s*)([^;]+)/gi, function (m, sep, prop, val) {
      var v = val.trim();
      var im = /\s*(!important)\s*$/i.exec(v);
      var imp = im ? im[0] : '';
      var pure = im ? v.slice(0, im.index).trim() : v;
      var hm = BUB_COLOR_HEAD.exec(pure);
      if (!hm) return m;
      return sep + prop + 'color-mix(in srgb, ' + hm[0] + ' ' + bubOp + ', transparent)' + pure.slice(hm[0].length) + imp;
    });
  }
  function scopeRules(css, scope, guard, bubOp) {
    var out = '', i = 0;
    function closeOf(start) {
      var depth = 0;
      for (var j = start; j < css.length; j++) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}') { depth--; if (depth <= 0) return j; }
      }
      return css.length;
    }
    /* 末节是 .msg-bubble（后面只许跟伪类/伪元素）：`.msg-out .msg-bubble` 命中，
       `.msg-bubble.askc` / `.msg-bubble-wrap` / `.msg-bubble .x` 不命中。 */
    var TAIL_BUB = /(^|[\s>+~])\.msg-bubble((?::[a-zA-Z-]+(?:\([^()]*\))?)*)$/;
    function one(s) {
      var t = s.trim();
      if (!t) return t;
      if (guard) t = t.replace(TAIL_BUB, function (m, sep, ps) { return sep + '.msg-bubble' + guard + ps; });
      return scope + ' ' + t;
    }
    while (i < css.length) {
      var b = css.indexOf('{', i);
      if (b < 0) { out += css.slice(i); break; }
      var sel = css.slice(i, b).trim();
      var e = closeOf(b + 1);
      var body = css.slice(b + 1, e);
      if (sel.charAt(0) === '@') {
        out += sel + '{' + (/keyframes/i.test(sel) ? body : scopeRules(body, scope, guard, bubOp)) + '}';
      } else {
        var mix = bubOp && sel.split(',').some(function (s) { return BUB_TARGET.test(s.trim()); });
        out += sel.split(',').map(one).join(',') + '{' + (mix ? mixBubDecl(body, bubOp) : body) + '}';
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
    /* 自定义方案在用时，冬季霜玻璃/天气主题那几条高特异性的背景规则要让位，
       否则方案里写的底色会被它们整套盖回去（用户：「换了方案还是没有反应」）。 */
    try {
      if (d.bub.at >= 0 && d.bub.pool[d.bub.at]) document.documentElement.setAttribute('data-bub-css', '1');
      else document.documentElement.removeAttribute('data-bub-css');
    } catch (e) {}
    /* 模板类名先改成本站结构（.me/.bubble → .msg-out .msg-bubble），再包作用域。 */
    if (s) s = compatBubCss(s);
    /* 同一套方案也铺进网页版站内小窗（#xzWebFloat）：小窗气泡带着
       .msg-bubble / .msg / .msg-out / .msg-in 这组类，作用域一换就跟着走，
       不用在 app.js 里再解释一遍用户 CSS（2026-12-02）。
       本机主动调低气泡透明度时（bubOpPct），把方案写死的底色叠乘滑杆；
       100%＝尊重作者原样，一字不改。 */
    var op = XZ.bubOpPct ? XZ.bubOpPct(cid) : '';
    var guard = cardBubGuard();
    var css = s ? (scopeRules(s, '.cx', guard, op) + '\n' + scopeRules(s, '#xzWebFloat', guard, op)) : '';
    try { if (XZ.syncCardGuardAttr) XZ.syncCardGuardAttr(); } catch (e) {}
    if (tag.__css === css) return;
    tag.__css = css;
    tag.textContent = css;
  };
  /* ---------- 换头像的「问一句」与邀请卡（2026-12-26） ----------
     用户：「我给联系人换的头像没有显示是我换的；而且联系人给我换头像，我给联系人换头像，
     都没有触发同意或拒绝或直接更换上了，也没有触发强制弹窗那些概率事件。」
     · 你给联系人换头像（编辑面板上传 / 点 TA 头像池缩略图）：
       50% 直接换上；50% 问 TA 一声——70% 同意、30% 拒绝（拒绝＝头像保持不变）。
     · 联系人给你换头像（钟响换装 / 面板「现在让 TA 换一样」抽中 meAva）：
       50% 弹一张必须点同意/拒绝的邀请卡；50% 直接换上。
     自动化量具（navigator.webdriver）默认走「直接」，不掷签（几十支量具在数消息条数）；
     量具临时设 XZ._avaForce（'direct'|'agree'|'refuse'|'invite'）可指定下一回结果。 */
  XZ.AVA_INVITE_PCT = 50;
  XZ.AVA_AGREE_PCT = 70;
  XZ._avaForce = '';
  function avaRoll(kind) {
    var f = XZ._avaForce;
    if (f) {
      XZ._avaForce = '';
      if (kind === 'taToMe') {
        if (f === 'invite' || f === 'direct') return f;
      } else if (f === 'direct' || f === 'agree' || f === 'refuse') return f;
    }
    var wd = false;
    try { wd = !!(typeof navigator !== 'undefined' && navigator.webdriver); } catch (e) {}
    if (wd) return 'direct';
    if (Math.random() * 100 >= XZ.AVA_INVITE_PCT) return 'direct';
    if (kind === 'taToMe') return 'invite';
    return Math.random() * 100 < XZ.AVA_AGREE_PCT ? 'agree' : 'refuse';
  }
  XZ.avaRoll = avaRoll;
  /* 我自己点一张＝现在就用这张（i<0＝清掉：头像/背景退回联系人本体/全局那套）。
     2026-12-25 用户：「联系人给我换头像也没有系统消息，还有类似缺陷吗？」
     池子里点一下＝让 TA 现在换成这样，聊天记录得留一行——头像已有行，
     昵称 / 我的昵称 / 背景 / 气泡方案 / 退回默认同样补上（与 decoChange 同一口径）。 */
  XZ.decoUse = function (cid, item, i) {
    var d = XZ.decoOf(cid);
    var before = XZ.contactName(cid);
    /* 气泡 CSS 方案：at 存下标；i<0＝退回色板那套（「不再用这一张」同口径）。 */
    if (item === 'bub') {
      if (i < 0) {
        if (d.bub.at === -1) { XZ.touch(); return Promise.resolve(true); }
        d.bub.at = -1;
        decoManualMark(cid, item);
        XZ.push('system', before + ' 给气泡换回了色板的样子', null, cid);
        XZ.touch();
        return Promise.resolve(true);
      }
      if (!d.bub.pool[i]) return Promise.resolve(false);
      if (d.bub.at !== i) {
        d.bub.at = i;
        decoManualMark(cid, item);
        XZ.push('system', before + ' 给气泡换了一套样式', null, cid);
      }
      XZ.touch();
      return Promise.resolve(true);
    }
    var b = d[item];
    if (!b) return Promise.resolve(false);
    if (i < 0) {
      b.at = '';
      decoManualMark(cid, item);
      if (item === 'bg') XZ.push('system', before + ' 把这场聊天的背景换回去了', null, cid);
      else if (item === 'ava') XZ.push('system', '你把「' + before + '」的头像换回了默认', null, cid);
      else if (item === 'meAva') XZ.push('system', '你把自己的头像换回了默认', null, cid);
      /* 清掉也得通知：聊天页那层背景不会自己退回（save 不派 xz:data）。 */
      XZ.touch();
      return Promise.resolve(true);
    }
    var v = b.pool[i];
    if (v == null) return Promise.resolve(false);
    if (item === 'nick' || item === 'meNick') {
      b.at = v;
      if (item === 'nick') {
        if (XZ.contact(cid).name !== v) {
          XZ.contact(cid).name = v;
          decoManualMark(cid, item);
          /* 点池子缩略图＝我动手给 TA 换的，不写成 TA 自己换的（只有 decoChange 才是 TA 自己换）。 */
          XZ.push('system', '你把「' + before + '」的昵称换成了「' + v + '」', null, cid);
        }
      } else {
        if (XZ.meOf(cid).name !== v) {
          meSet(cid, { name: v });
          decoManualMark(cid, item);
          XZ.push('system', before + ' 把你的昵称改成了「' + v + '」', null, cid);
        }
      }
      XZ.touch();
      return Promise.resolve(true);
    }
    return decoRefData(v).then(function (data) {
      if (!data) return false;
      var was = b.at;
      if (item === 'ava') {
        /* 你给 TA 换头像：真变了才掷签；拒绝＝不改 b.at / 头像，只落一行说明。
           直接换上也写明「你给「联系人」换了一枚新头像」，不再写成 TA 自己换的。 */
        var roll = was !== v ? avaRoll('meToTa') : 'direct';
        if (roll === 'refuse') {
          XZ.push('system', before + ' 拒绝了你换头像的邀请，头像保持不变', null, cid);
          if (XZ.toast) XZ.toast(before + ' 不想换头像');
          XZ.touch();
          return true;
        }
        b.at = v;
        XZ.contact(cid).avatar = data;
        decoManualMark(cid, item);
        if (was !== v) {
          if (roll === 'agree') XZ.push('system', before + ' 同意了你换头像的邀请', null, cid);
          else XZ.push('system', '你给「' + before + '」换了一枚新头像', null, cid);
        }
      } else if (item === 'meAva') {
        /* 点「我的头像」池子＝让 TA 把这张给你换上：50% 弹邀请卡，50% 直接换上。 */
        if (was !== v && typeof XZ.avaInvite === 'function') {
          var roll2 = avaRoll('taToMe');
          if (roll2 === 'invite') {
            var ask = XZ.avaInvite(cid, data);
            if (ask === false) return true;   /* 已经有一张邀请挂着：这一下先不换 */
            if (ask && typeof ask.then === 'function') {
              return ask.then(function (ok) {
                if (!ok) {
                  XZ.push('system', '你拒绝了' + before + '的换头像邀请', null, cid);
                  if (XZ.toast) XZ.toast('已拒绝');
                  XZ.touch();
                  return true;
                }
                b.at = v;
                meSet(cid, { avatar: data });
                decoManualMark(cid, item);
                XZ.push('system', '你同意了' + before + '的换头像邀请', null, cid);
                XZ.touch();
                return true;
              });
            }
          }
        }
        b.at = v;
        meSet(cid, { avatar: data });
        decoManualMark(cid, item);
        if (was !== v) XZ.push('system', before + ' 给你换了一枚新头像', null, cid);
      } else if (item === 'bg') {
        b.at = v;
        decoManualMark(cid, item);
        /* bg 不镜像进联系人：聊天页自己从本机取（applyDeco 挂在 .cx 上）。 */
        if (was !== v) XZ.push('system', before + ' 给这场聊天换了张背景', null, cid);
      }
      XZ.touch();
      return true;
    });
  };
  /* TA 换一样（decoTick 到点掷中调它；面板「现在让 TA 换一样」也直调它）。
     第三参 only（可选数组）：只在这一组项里挑——头像昵称账传 DECO_AV_ITEMS、
     美化库账传 DECO_LOOK_ITEMS，两本账互不串（不给＝六项全可挑，手动随机钮照旧）。
     返回 Promise<itemKey|''>：哪一项都没得换（没授权 / 池子不够两个）＝''。 */
  XZ.decoChange = function (cid, force, only) {
    XZ._decoRefused = '';
    var d = XZ.decoOf(cid);
    var before = XZ.contactName(cid);
    var keys = (only && only.length) ? only : XZ.DECO_ITEMS;
    var cand = keys.filter(function (k) {
      var b = d[k];
      if (!b || !b.on) return false;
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
      /* 2026-12-26 补审：手改昵称/头像会清掉 at（脱离池子），只按 b.at 排重时
         会掷回「现在就在用的那个」——看着像换了、系统行也落了，界面却没变。
         这里把当前实际值也排掉（文本按原文比；图只对得上内联 data: 的池项）。 */
      var cur = '';
      if (item === 'nick') cur = XZ.contact(cid).name || '';
      else if (item === 'meNick') cur = (XZ.meOf ? XZ.meOf(cid).name : '') || '';
      else if (item === 'ava') cur = XZ.contact(cid).avatar || '';
      else if (item === 'meAva') cur = (XZ.meOf ? XZ.meOf(cid).avatar : '') || '';
      var p = b.pool.filter(function (v) { return v !== b.at && v !== cur; });
      return p.length ? p[Math.floor(Math.random() * p.length)] : null;
    }
    if (item === 'nick' || item === 'meNick') {
      var v = pick();
      if (v == null) return Promise.resolve('');
      b.at = v;
      if (item === 'nick') XZ.contact(cid).name = v;
      else meSet(cid, { name: v });
      decoCharged(cid, item);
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
          decoCharged(cid, 'bub');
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
      decoCharged(cid, 'bub');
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
        /* 联系人给你换头像：50% 弹强制邀请卡（必须点同意/拒绝），50% 直接换上。
           已有邀请挂着时 avaInvite 回 false：这一轮不换、不落行，等上一张答完。 */
        if (item === 'meAva' && typeof XZ.avaInvite === 'function') {
          var roll = avaRoll('taToMe');
          if (roll === 'invite') {
            var ask = XZ.avaInvite(cid, data);
            if (ask === false) return '';
            if (ask && typeof ask.then === 'function') {
              return ask.then(function (ok) {
                if (!ok) {
                  XZ.push('system', '你拒绝了' + before + '的换头像邀请', null, cid);
                  XZ._decoRefused = item;
                  XZ.touch();
                  return '';
                }
                b.at = v;
                meSet(cid, { avatar: data });
                decoCharged(cid, item);
                XZ.push('system', '你同意了' + before + '的换头像邀请', null, cid);
                XZ.touch();
                return item;
              });
            }
          }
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
        decoCharged(cid, item);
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
  /* 返回这一拍做了什么（量具用得上）：{ changed, reason, lookChanged, lookReason }。
     两本独立账同班车各走各的闸：
       · changed/reason ＝ 头像和昵称库（言字卡 avatarlib：四格共用热度/冷却/当日次数，
         pace:'interval' 保留按时间档）；
       · lookChanged/lookReason ＝ 美化库随机换（言字卡 looklib：气泡/背景独立开关 lookOn、
         独立三档 lookRate、独立账 d.look 的热度/冷却/当日次数）。
     每本每次最多换一样；换成功由 decoChange 的 decoCharged 记到各自那本账上。 */
  XZ.decoTick = function (only) {
    if (!XZ.data || !XZ.data.settings) return { changed: '', reason: '', lookChanged: '', lookReason: '' };
    var now = Date.now();
    var today = decoDayKey(now);
    var res = { changed: '', reason: '', lookChanged: '', lookReason: '' };
    var dirty = false;
    var list = XZ.contacts();
    var night = !!(XZ.nightOn && XZ.nightOn());
    for (var i = 0; i < list.length; i++) {
      var who = list[i].id;
      /* 群不换装（2026-11-21）：装扮是「一位人」的事，群里没有单独的他。 */
      if (list[i].kind === 'group') continue;
      var c = XZ.decoCfg(who);
      var d = XZ.decoOf(who);

      /* ---------- ① 头像和昵称库（avatarlib 口径） ---------- */
      (function () {
        if (only === 'look') return;
        var iv = c.pace === 'interval';
        if (iv) {
          var at = d.nextAt;
          if (typeof at !== 'number' || !isFinite(at) || at <= 0) {
            /* 按时间档：首拍只排期不投（日落排期，进站不会先换一样）。 */
            d.nextAt = now + decoGap(who);
            dirty = true;
            res.reason = res.reason || 'scheduled';
            return;
          }
          if (now < at) return;
        }
        /* 夜间免打扰（2026-11-20）：换装本身不响，但它会往聊天里落一行
           「TA 换了…」的系统行——那也是 TA 主动的动静，夜里让过去。 */
        if (night) {
          d.nextAt = now + decoGap(who);
          dirty = true;
          res.reason = res.reason || 'night';
          return;
        }
        if (!c.on) {
          if (iv) { d.nextAt = now + decoGap(who); dirty = true; }
          res.reason = res.reason || 'off';
          return;
        }
        /* 四样共用一个 60 分钟冷却窗（言字卡 #1886）：刚换过谁都不许再换。 */
        if (d.last && now - d.last < XZ.DECO_COOL_MS) {
          res.reason = res.reason || 'cool';
          return;
        }
        if (!decoPickable(d, XZ.DECO_AV_ITEMS)) {
          if (iv) { d.nextAt = now + decoGap(who); dirty = true; }
          res.reason = res.reason || 'empty';
          return;
        }
        if (!iv) {
          var r = XZ.DECO_RATES[c.rate] || XZ.DECO_RATES[XZ.DECO_RATE_DEF];
          var used = (d.day === today) ? (Number(d.dayN) || 0) : 0;
          if (used >= r.max) { res.reason = res.reason || 'daily'; return; }
          if ((Number(d.heat) || 0) < r.need) { res.reason = res.reason || 'heat'; return; }
        }
        d.nextAt = now + decoGap(who);
        dirty = true;
        res.changed = who;
        res.reason = '';
        /* 换装真身可能异步（头像/背景要从本机取图），fire-and-forget；
           成功时 decoCharged 记到头像账并 touch，这里不再等。 */
        XZ.decoChange(who, '', XZ.DECO_AV_ITEMS).catch(function () {});
      })();

      /* ---------- ② 气泡与背景随机换（美化库 looklib 口径） ---------- */
      (function () {
        var lk = d.look;
        if (c.lookOn === false) { res.lookReason = res.lookReason || 'off'; return; }
        if (night) { res.lookReason = res.lookReason || 'night'; return; }
        if (lk.last && now - lk.last < XZ.DECO_COOL_MS) { res.lookReason = res.lookReason || 'cool'; return; }
        if (!decoPickable(d, XZ.DECO_LOOK_ITEMS)) { res.lookReason = res.lookReason || 'empty'; return; }
        var lr = XZ.DECO_RATES[c.lookRate] || XZ.DECO_RATES[XZ.DECO_RATE_DEF];
        var lused = (lk.day === today) ? (Number(lk.dayN) || 0) : 0;
        if (lused >= lr.max) { res.lookReason = res.lookReason || 'daily'; return; }
        if ((Number(lk.heat) || 0) < lr.need) { res.lookReason = res.lookReason || 'heat'; return; }
        res.lookChanged = who;
        res.lookReason = '';
        XZ.decoChange(who, '', XZ.DECO_LOOK_ITEMS).catch(function () {});
      })();
    }
    if (dirty) XZ.save();
    return res;
  };
  /* 只跑美化库那本（量具与单独调用用）：复用同一班车，返回 { changed, reason }。 */
  XZ.decoLookTick = function () {
    var r = XZ.decoTick('look');
    return { changed: r.lookChanged || '', reason: r.lookReason || '' };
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
    /* 群不是一个会话的联系人对象（2026-12-05 用户口径）：群聊里没有「今日留言」，
       不抽句、不落账、不投卡。老档里已经落在群名下的那几块当作不存在。 */
    if (XZ.isGroup && XZ.isGroup(cid)) return null;
    XZ.data.dailyByCid = XZ.data.dailyByCid || {};
    if (!XZ.data.dailyByCid[cid] && cid === 'c0' && XZ.data.daily) {
      XZ.data.dailyByCid[cid] = XZ.data.daily;
      XZ.data.daily = null;
    }
    return XZ.data.dailyByCid[cid] || null;
  };
  /* ---------- 今日留言怎么取卡（2026-12-04 用户口径） ----------
     从这一位可用的三本书（大众／公用／专属）里，跨三类（主字卡／颜文字／emoji）
     随机取 5~10 张，卡与卡之间固定空一格。
     三本书的占比按人配（settings.byCid[cid].cardBookPct，三本合起来正好 100）；
     某一本这天没货（空组／全停用／抽屉没开）就把它的份额让给还有货的那几本。
     ⚠ 与聊天的多卡拼接是两回事：这里固定空格，不听 multiCard 那套随机标点。 */
  var DAILY_CATS = { '主字卡': 1, '颜文字': 1, 'emoji': 1 };
  var BOOK_KEYS = ['mass', 'public', 'own'];
  function dailyBookOf(g) {
    return g && g.scope === 'own' ? 'own' : (g && g.scope === 'mass' ? 'mass' : 'public');
  }
  XZ.dailyPoolByBook = function (cid) {
    cid = cid || XZ.contactId();
    var out = { mass: [], public: [], own: [] };
    if (XZ.featOn && (!XZ.featOn('status', cid) || !XZ.featOn('lib'))) return out;
    var inDrawer = XZ.drawerFilter(cid);
    XZ.groups().forEach(function (g) {
      if (!g || !DAILY_CATS[g.category]) return;
      if (g.private) return;                 /* 秘密册只按组抽，绝不进通用池 */
      if (!XZ.groupUsableFor(g, cid, cid)) return;
      var b = dailyBookOf(g);
      (g.cards || []).forEach(function (c) {
        if (c && !XZ.cardIsOff(g, c) && inDrawer(g, c)) out[b].push(c);
      });
    });
    return out;
  };
  /* 三本书的占比：归一化成整数、合起来正好 100。缺省 34/33/33。
     余数推给「公用」那本（大众与专属都有明确归属，公用是保底那本）。 */
  function bookNorm(m) {
    m = (m && typeof m === 'object') ? m : {};
    var o = {}, t = 0;
    BOOK_KEYS.forEach(function (k) {
      var v = m[k];
      o[k] = (typeof v === 'number' && isFinite(v) && v > 0) ? v : 0;
      t += o[k];
    });
    if (t <= 0) return { mass: 34, public: 33, own: 33 };
    var mass = Math.round(o.mass * 100 / t);
    var pub = Math.round(o.public * 100 / t);
    var own = 100 - mass - pub;
    if (own < 0) { pub += own; own = 0; }
    return { mass: mass, public: pub, own: own };
  }
  XZ.bookPct = function (cid) {
    var s = XZ.settingsOf(cid).cardBookPct;
    return bookNorm(s);
  };
  XZ.bookPctSet = function (cid, o) {
    cid = cid || XZ.contactId();
    var v = bookNorm(o);
    XZ.data.settings = XZ.data.settings || {};
    XZ.data.settings.byCid = XZ.data.settings.byCid || {};
    XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {};
    XZ.data.settings.byCid[cid].cardBookPct = v;
    XZ.save();
    XZ.touch();
    return v;
  };
  /* 一本书里可抽卡明细（2026-12-26 用户：「字卡库莫名其妙说我没字卡／无法调整
     使用比例」）：分开记「这一本有没有卡」与「当前抽屉挡没挡住」。
     2026-12-24 版把抽屉筛进 bookLive，结果公用书只要有空抽屉（或抽屉没装这
     一批卡）就整本报「没有可用卡」、滑杆收成 1 条，顶部却还写着 6575 张。
     现在 live＝按功能／私密册／组可用（总闸・专属归属・按人禁用）／单卡停用
     判有没有卡；抽屉只影响 TA 此刻抽不抽得到（now / blocked）。
     ⚠ groupUsableFor 传的 cid／chat 口径与取卡池完全一致，不在这里另写一套筛。 */
  XZ.bookDiag = function (cid) {
    var who = cid || XZ.contactId();
    var out = {};
    BOOK_KEYS.forEach(function (k) {
      out[k] = {
        groups: 0, cards: 0, liveGroups: 0, liveCards: 0, nowCards: 0,
        emptyGroups: 0, privateCards: 0, offGroups: 0, offGroupCards: 0,
        bannedCards: 0, gateCards: 0, offCardCards: 0, drawerCards: 0,
        live: false, now: false, blocked: false, drawerNames: []
      };
    });
    if (XZ.featOn && !XZ.featOn('lib')) return out;
    var inDrawer = XZ.drawerFilter(who);
    var src = XZ.srcOf(who);
    XZ.groups().forEach(function (g) {
      if (!g) return;
      var b = bookOfGroup(g);
      var s = out[b];
      var cs = g.cards || [];
      s.groups++;
      s.cards += cs.length;
      if (!cs.length) { s.emptyGroups++; return; }
      if (g.private) { s.privateCards += cs.length; return; }
      if (!XZ.groupUsableFor(g, who)) {
        /* 按同一条顺序说清是哪道闸（与 groupUsableFor 的判断一致）。 */
        if (g.off) { s.offGroups++; s.offGroupCards += cs.length; }
        else if (g.scope === 'own') { s.gateCards += cs.length; }
        else if (Array.isArray(g.offFor) && g.offFor.indexOf(who) >= 0) { s.bannedCards += cs.length; }
        else { s.gateCards += cs.length; }
        return;
      }
      var anyLive = false, anyNow = false;
      cs.forEach(function (c) {
        if (!c) return;
        if (XZ.cardIsOff(g, c)) { s.offCardCards++; return; }
        anyLive = true;
        s.liveCards++;
        if (inDrawer(g, c)) { anyNow = true; s.nowCards++; }
        else s.drawerCards++;
      });
      if (anyLive) { s.liveGroups++; s.live = true; }
      if (anyNow) s.now = true;
    });
    BOOK_KEYS.forEach(function (k) {
      var s = out[k];
      s.blocked = s.live && !s.now;
      if (s.blocked) {
        var scope = k;
        var cfg = XZ.drawerCfg(scope, scope === 'own' ? who : '');
        var act = cfg.mode === 'together'
          ? cfg.list.filter(function (d) { return d.on; })
          : cfg.list.filter(function (d) { return d.id === cfg.active; });
        s.drawerNames = act.map(function (d) { return d.name; });
        if (!s.drawerNames.length) s.drawerNames = ['未选抽屉'];
      }
    });
    return out;
  };
  /* 某几本书这一位现在有没有可抽的卡（不看抽屉——抽屉只是「从哪一叠取」，
     不改变这一本有没有卡；没卡的理由见 bookDiag 的离场计数）。 */
  XZ.bookLive = function (cid) {
    var d = XZ.bookDiag(cid);
    return { mass: d.mass.live, public: d.public.live, own: d.own.live };
  };
  /* 此刻真正抽得到的（含抽屉筛）：给量具与提示用，不拿来决定书在不在列表里。 */
  XZ.bookLiveNow = function (cid) {
    var d = XZ.bookDiag(cid);
    return { mass: d.mass.now, public: d.public.now, own: d.own.now };
  };
  /* 取卡比例在界面上按「有可用卡的书」摆（2026-12-26 修）：
     没卡的书不占位置、不参与分摊，有卡的几本归一成 100%；
     一本有卡的都没有时回退三本都列（存着的比例照旧显示）。
     某本有卡但被当前抽屉挡住时仍留在 live（还能调比例），另出 blocked 提示
     并给「切回全部」快捷；返回 { live,pct,has,blocked,diag,all }。 */
  XZ.bookPctShown = function (cid) {
    var full = XZ.bookPct(cid);
    var diag = XZ.bookDiag(cid);
    var has = { mass: diag.mass.live, public: diag.public.live, own: diag.own.live };
    var blocked = { mass: diag.mass.blocked, public: diag.public.blocked, own: diag.own.blocked };
    var live = BOOK_KEYS.filter(function (k) { return has[k]; });
    if (!live.length) return { live: BOOK_KEYS.slice(), pct: full, has: has, blocked: blocked, diag: diag, all: true };
    if (live.length === BOOK_KEYS.length) return { live: live, pct: full, has: has, blocked: blocked, diag: diag, all: true };
    var p = { mass: 0, public: 0, own: 0 };
    var sum = 0;
    live.forEach(function (k) { sum += Math.max(0, full[k] || 0); });
    if (sum <= 0) {
      var rest = 100;
      live.forEach(function (k, i) {
        var v = i === live.length - 1 ? rest : Math.round(100 / live.length);
        p[k] = v; rest -= v;
      });
    } else {
      var acc = 0;
      live.forEach(function (k, i) {
        if (i === live.length - 1) { p[k] = 100 - acc; }
        else {
          var v = Math.round((full[k] || 0) * 100 / sum);
          p[k] = v; acc += v;
        }
      });
    }
    return { live: live, pct: p, has: has, blocked: blocked, diag: diag, all: false };
  };
  /* 今天那句：5~10 张，跨三本书与三类字，固定空一格。 */
  XZ.dailyDraw = function (cid) {
    cid = cid || XZ.contactId();
    var pool = XZ.dailyPoolByBook(cid);
    var books = BOOK_KEYS.filter(function (b) { return pool[b] && pool[b].length; });
    if (!books.length) return '';
    var pct = XZ.bookPct(cid);
    var live = 0;
    books.forEach(function (b) { live += (pct[b] || 0); });
    if (live <= 0) {
      pct = { mass: 1, public: 1, own: 1 };
      live = books.length;
    }
    var n = 5 + Math.floor(Math.random() * 6);   /* 5~10 */
    var used = {}, out = [];
    for (var i = 0; i < n; i++) {
      var r = Math.random() * live, pickB = books[0];
      for (var j = 0; j < books.length; j++) {
        r -= (pct[books[j]] || 0);
        if (r <= 0) { pickB = books[j]; break; }
      }
      var arr = pool[pickB];
      var cand = arr.filter(function (c) { return !used[c]; });
      if (!cand.length) cand = arr;
      var c = cand[Math.floor(Math.random() * cand.length)];
      used[c] = 1;
      out.push(c);
    }
    return XZ.joinCards(out, true, cid);
  };
  XZ.dailyEnsure = function (cid) {
    cid = cid || XZ.contactId();
    /* 群聊没有今日留言（2026-12-05）：群不是一位联系人，不抽今天的句子。 */
    if (XZ.isGroup && XZ.isGroup(cid)) return null;
    var today = new Date().toDateString();
    var root = XZ.dailyOf(cid);
    if (!root || root.d !== today) {
      root = { d: today, text: XZ.dailyDraw(cid) };
      XZ.data.dailyByCid[cid] = root;
    } else if (!root.text) {
      /* 2026-12-04：当天先打开时字卡库还空着，那句是空的；库后来有了字
         （导入/新添）就得补抽——否则今天那张留言卡一整天都不出现。 */
      root.text = XZ.dailyDraw(cid);
    }
    return root;
  };
  /* 一天一块的账，按联系人分桶。缺账当场补空数组；块里只记账，不抽正文。 */
  XZ.dailyLog = function (cid) {
    cid = cid || XZ.contactId();
    /* 群聊没有每日留言（2026-12-05）：也不给它新起一本空账。 */
    if (XZ.isGroup && XZ.isGroup(cid)) return [];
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
    /* 群聊没有每日留言（2026-12-05）：读页面板也不给它落账，只回一块临时空账。 */
    if (XZ.isGroup && XZ.isGroup(cid)) {
      return { d: d, t: Date.now(), text: '', mine: '', mineAt: 0,
        ta: '', taAt: 0, taDone: false, miss: false, cid: cid };
    }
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
    /* 群聊没有今日留言（2026-12-05）：群不是一个会话的联系人对象，回不了、也不排钟。 */
    if (XZ.isGroup && XZ.isGroup(cid)) return { ok: false, why: 'group' };
    if (XZ.featOn && (!XZ.featOn('status', cid) || !XZ.featOn('lib'))) return { ok: false, why: 'feat' };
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
  /* 今天那张卡找回来：按 e.cardMsg 认消息；被删/撤回就回 null（下面会另起一张）。 */
  function dailyCardOf(cid, e) {
    if (!e || !e.cardMsg) return null;
    var msgs = XZ.chat(cid).msgs;
    for (var i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i] && msgs[i].id === e.cardMsg) return msgs[i];
    }
    return null;
  }
  function dailyNotify(cid, body) {
    var o = {
      title: XZ.contactName(cid), body: body, src: 'chat', uid: 'chat:' + cid, cid: cid,
      action: function () { if (XZ.notify.openChat) XZ.notify.openChat(cid); }
    };
    if (XZ.view === 'chuanxun' && XZ.notifyFor) XZ.notifyFor('chuanxun', o);
    else if (XZ.notify && XZ.notify.send) XZ.notify.send(o);
  }
  /* 每天一张「今日留言」卡（2026-12-04 用户口径：「每天联系人的当日留言没有由卡片形式
     发送到聊天里」）：每位联系人每天首次到这一拍，把今天那句以卡片投进聊天，
     不用等我先回一句。一天一张，账在 e.cardAt / e.cardMsg。
     ⚠ 抽不到今天那句（字卡库空着）就不发，也不硬造一句。
     ⚠ 我回完 TA 接的那句不另起一条——dailyTick 把同一张卡补全（见下）。 */
  XZ.dailyCardTick = function () {
    var list = (typeof XZ.contacts === 'function' ? XZ.contacts() : (XZ.data.contacts || []));
    var today = new Date().toDateString();
    var hit = false;
    (list || []).forEach(function (c) {
      if (!c || !c.id) return;
      /* 群聊不投今日留言卡（2026-12-05）：群不是一位联系人，没有「今日那句」这回事。 */
      if (XZ.isGroup && XZ.isGroup(c.id)) return;
      if (XZ.featOn && (!XZ.featOn('status', c.id) || !XZ.featOn('lib'))) return;
      XZ.dailyEnsure(c.id);
      var e = XZ.dailyEntry(today, c.id);
      if (!e.text) return;
      if (e.cardAt === today) return;
      var m = XZ.push('ta', e.text, {
        kind: 'daily',
        daily: { d: today, text: e.text, mine: e.mine || '', ta: e.ta || '' }
      }, c.id);
      e.cardAt = today;
      e.cardMsg = m.id;
      hit = true;
      dailyNotify(c.id, e.text);

    });
    if (hit) { XZ.save(); XZ.touch(); }
    return hit;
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
      /* 群聊不递今日留言（2026-12-05）：老档里落在群名下的账也一并跳过。 */
      if (XZ.isGroup && XZ.isGroup(cid)) return;
      if (XZ.featOn && (!XZ.featOn('status', cid) || !XZ.featOn('lib'))) return;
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
          /* 抽中的恰好是今天那句（题）就再抽一次：卡片上「题」与「TA 接的」
             写成同一句话很傻。库只有一两张时可能还撞，渲染端另有一道去重。 */
          if (e.text && e.ta === e.text) {
            var alt = XZ.planReply(1, cid, cid);
            if (alt.length && alt[0] !== e.text) e.ta = alt[0];
          }
          /* 2026-12-04：一天一张卡。今天那张若已在（dailyCardTick 投的），
             就把 TA 接的这句补进同一张，不再多出一条消息——
             卡片上因此是「题／我回的／TA 接的」三段完整的，聊天里仍只一条。
             卡被删了才另起一张（dailyCardOf 找不到就落到 else）。 */
          var card = dailyCardOf(cid, e);
          if (card && card.daily) {
            card.text = e.ta;
            card.daily = {
              d: e.d || card.daily.d,
              text: e.text || card.daily.text || '',
              mine: e.mine || card.daily.mine || '',
              ta: e.ta
            };
            XZ.touch();
          } else {
            var mm = XZ.push('ta', e.ta, {
              kind: 'daily',
              daily: { d: e.d || '', text: e.text || '', mine: e.mine || '', ta: e.ta }
            }, cid);
            e.cardMsg = mm.id;
            e.cardAt = e.d || new Date().toDateString();
          }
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

  /* 「TA 开场提今日牌」（2026-12-04 上下午各一轮）已按用户口径整块退场：
     不再在留言卡后补提昨天抽的牌，divToday 快照仍由占卜页 todaySnap 记着
     （页顶今日牌卡还在用）。⚠ 别把这条功能加回来。 */

  /* ---------- 字卡抽屉（2026-12-04） ----------
     每本书各自一组抽屉：公用 / 大众 / 专属互不相干。
     抽屉只决定「TA 从哪一叠里取卡」，卡与分组本身不搬家：
       mode 'switch'   ＝同一时间只用 active 指定的那一个；
       mode 'together' ＝所有 on 的抽屉并成一个池子。
     默认永远有一枚「全部」（all:true，不可删），老档懒补，行为与改前一致。 */
  function drawerScopeOf(g) {
    if (g && g.scope === 'own') return 'own';
    return (g && g.scope === 'mass') ? 'mass' : 'public';
  }
  XZ.drawerScopeOf = drawerScopeOf;

  function normDrawer(d) {
    if (!d || typeof d !== 'object') return null;
    var isAll = !!d.all;
    var name = (typeof d.name === 'string' && d.name.trim()) ? d.name.trim().slice(0, 12) : (isAll ? '全部' : '新抽屉');
    var groups = [];
    (Array.isArray(d.groups) ? d.groups : []).forEach(function (x) {
      if (typeof x === 'string' && x && groups.indexOf(x) < 0) groups.push(x);
    });
    var cards = [];
    (Array.isArray(d.cards) ? d.cards : []).forEach(function (x) {
      if (!x || typeof x !== 'object') return;
      var gid = typeof x.g === 'string' ? x.g : '';
      var t = typeof x.t === 'string' ? x.t : '';
      if (!gid || !t) return;
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].g === gid && cards[i].t === t) return;
      }
      cards.push({ g: gid, t: t });
    });
    /* 整组已经装在抽屉里时，同一组的单卡引用是冗余的：会重复报「N 张」。
       老档、导入包都在这里一并收干净。 */
    if (!isAll && groups.length) {
      var gset = {};
      groups.forEach(function (gid) { gset[gid] = 1; });
      cards = cards.filter(function (x) { return !gset[x.g]; });
    }
    return {
      id: isAll ? 'all' : (typeof d.id === 'string' && d.id && d.id !== 'all' ? d.id : XZ.uid('dw')),
      name: isAll ? '全部' : name,
      all: isAll,
      on: d.on !== false,
      groups: isAll ? [] : groups,
      cards: isAll ? [] : cards
    };
  }

  /* 专属抽屉按联系人各一本（2026-12-04）：以前 own 只有一份共享配置，
     A 的抽屉会让 B 也抽同一叠。现在存 { byCid: { [cid]: {mode,active,list} } }，
     老档第一次读到时把那份共享配置按现有联系人各克隆一本，然后摘掉旧字段。 */
  function ownDrawerRoot() {
    var L = XZ.data.libDrawers;
    if (!L || typeof L !== 'object' || Array.isArray(L)) L = XZ.data.libDrawers = {};
    var root = L.own;
    if (!root || typeof root !== 'object' || Array.isArray(root)) root = L.own = {};
    if (!root.byCid || typeof root.byCid !== 'object' || Array.isArray(root.byCid)) root.byCid = {};
    if (Array.isArray(root.list)) {
      var tpl = { mode: root.mode, active: root.active, list: root.list };
      XZ.contacts().forEach(function (c) {
        if (c && c.id && !root.byCid[c.id]) root.byCid[c.id] = clone(tpl);
      });
      delete root.list;
      delete root.mode;
      delete root.active;
    }
    return root;
  }

  XZ.drawerCfg = function (scope, cid) {
    scope = (scope === 'mass' || scope === 'own') ? scope : 'public';
    if (!XZ.data.libDrawers || typeof XZ.data.libDrawers !== 'object') XZ.data.libDrawers = {};
    var raw;
    if (scope === 'own') {
      var root = ownDrawerRoot();
      var who = cid || XZ.contactId();
      raw = root.byCid[who];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = root.byCid[who] = {};
    } else {
      raw = XZ.data.libDrawers[scope];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = XZ.data.libDrawers[scope] = {};
    }
    var list = [], seen = {};
    (Array.isArray(raw.list) ? raw.list : []).forEach(function (d) {
      var x = normDrawer(d);
      if (!x || seen[x.id]) return;
      seen[x.id] = 1;
      list.push(x);
    });
    /* 「全部」永远在第一格、只有一枚 */
    var ai = -1;
    for (var i = 0; i < list.length; i++) if (list[i].all) { ai = i; break; }
    if (ai < 0) list.unshift({ id: 'all', name: '全部', all: true, on: true, groups: [], cards: [] });
    else if (ai > 0) list.unshift(list.splice(ai, 1)[0]);
    raw.list = list;
    raw.mode = raw.mode === 'together' ? 'together' : 'switch';
    if (typeof raw.active !== 'string' || !list.some(function (d) { return d.id === raw.active; })) {
      raw.active = list[0].id;
    }
    if (raw.mode === 'together') {
      /* 同时模式＝所有 on 的抽屉并集，每只各管各的（2026-12-27 修）：
         「全部」与自定义抽屉可以一起勾着——用户要「同时用所有抽屉」时
         「全部」＋几只自定义都得留下，并集就是整本；以前有自定义 on 就
         把「全部」放下，点一圈芯片最后只剩最后点的那只（只用了选择的抽屉）。 */
      /* 同时模式下一枚都没勾＝取卡池空，自愈回「全部」 */
      if (!list.some(function (d) { return d.on; })) list[0].on = true;
      /* active 只指向一盏开着的抽屉：切回「切换」时不会落到没勾的那只 */
      var actD = null;
      for (var k = 0; k < list.length; k++) if (list[k].id === raw.active) { actD = list[k]; break; }
      if (!actD || !actD.on) {
        for (var m = 0; m < list.length; m++) {
          if (list[m].on) { raw.active = list[m].id; break; }
        }
      }
    }
    return raw;
  };

  XZ.drawerList = function (scope, cid) { return XZ.drawerCfg(scope, cid).list; };
  XZ.drawerById = function (scope, id, cid) {
    var list = XZ.drawerCfg(scope, cid).list;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };
  XZ.drawerSetMode = function (scope, mode, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    var target = mode === 'together' ? 'together' : 'switch';
    /* 点的就是当前模式＝不改任何勾选。以前这里会重跑一遍
       「只留 active」，在「同时」里再点一次「同时」就把多选全抹掉了。 */
    if (cfg.mode === target) return cfg;
    if (target === 'together') {
      /* 从切换切过来：先恢复上一次「同时」勾过的那几只（还存在的）；
         头一回进同时、没有记录时把所有抽屉都点亮（同时用所有抽屉＝并集整本，
         想只看某一只点它就切到那一只），免得只留当前那只让人以为「同时」
         等于只用一只。 */
      var last = Array.isArray(cfg.lastTogether) ? cfg.lastTogether : [];
      var any = false;
      cfg.list.forEach(function (d) {
        /* 上次勾过的照旧；上次没勾的如果是「切换档期间新建、默认 on」的抽屉就顺手点上
           （2026-12-31 二改：以前按白名单恢复，新建抽屉会被悄悄关掉）。 */
        d.on = last.length ? (last.indexOf(d.id) >= 0 || !!d.on) : true;
        if (d.on) any = true;
      });
      if (!any) cfg.list.forEach(function (d) { d.on = d.id === cfg.active; });
      if (!cfg.list.some(function (d) { return d.on; })) cfg.list[0].on = true;
      /* 2026-12-31 三改：当前这只（active）切进来也必须是开着的——在切换档里点着某只
         关掉的抽屉再切「同时」，不能把用户正在看的这只悄悄换掉。 */
      var actD = null;
      for (var ai = 0; ai < cfg.list.length; ai++) if (cfg.list[ai].id === cfg.active) { actD = cfg.list[ai]; break; }
      if (actD) actD.on = true;
      else if (cfg.list[0]) cfg.active = cfg.list[0].id;
    } else {
      /* 切走前把这轮「同时」勾了哪些记下来，下次切回来照着恢复。 */
      cfg.lastTogether = cfg.list.filter(function (d) { return d.on; }).map(function (d) { return d.id; });
      /* 从同时切回切换：优先落在当前 active（若它开着），
         否则落在第一个开着的抽屉上；不把「切换」指向一只已经关掉的抽屉。 */
      var cur = null;
      for (var i = 0; i < cfg.list.length; i++) {
        if (cfg.list[i].id === cfg.active) { cur = cfg.list[i]; break; }
      }
      if (!cur || !cur.on) {
        var firstOn = null;
        for (var j = 0; j < cfg.list.length; j++) {
          if (cfg.list[j].on) { firstOn = cfg.list[j]; break; }
        }
        cfg.active = (firstOn || cfg.list[0]).id;
      }
    }
    cfg.mode = target;
    XZ.touch();
    return cfg;
  };
  /* 「同时」模式下点一枚抽屉（2026-12-27 二改：纯多选，不再有隐藏的特殊分支）：
     · 每只抽屉（包括「全部」）都是独立的勾：点一下开、再点一下关；
     · 开着的并集就是取卡池；「全部」开着＝整本都算，和自定义一起开也照算；
     · 最后一只开着的不让关（至少要留一只，免得池子空）；
     · 想一次点亮全部抽屉：drawerAllOn（字卡库抽屉条的「全选」）。 */
  XZ.drawerToggle = function (scope, id, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    var d = XZ.drawerById(scope, id, cid);
    if (!d) return { ok: false, why: 'missing' };
    if (cfg.mode !== 'together') {
      cfg.active = d.id;
      XZ.touch();
      return { ok: true };
    }
    var onN = 0;
    cfg.list.forEach(function (x) { if (x.on) onN++; });
    if (d.on) {
      if (onN <= 1) return { ok: false, why: 'last' };
      d.on = false;
    } else {
      d.on = true;
      cfg.active = d.id;
    }
    XZ.touch();
    return { ok: true };
  };
  /* 同时模式「全选」：把所有抽屉（含「全部」）一起点亮。 */
  XZ.drawerAllOn = function (scope, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    cfg.list.forEach(function (d) { d.on = true; });
    XZ.touch();
    return cfg;
  };
  XZ.drawerActivate = function (scope, id, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    if (!cfg.list.some(function (d) { return d.id === id; })) return null;
    cfg.active = id;
    XZ.touch();
    return cfg;
  };
  /* 点抽屉芯片＝切到这只抽屉（2026-12-31 用户：「切换不同抽屉的按钮很不方便，
     会直接把某一个抽屉的使用关闭。实际上我只是需要切换抽屉，然后去里面添加字卡」）。
     与 drawerToggle 的区别：这里只换「当前抽屉」（active，库页列表/分类/新建组都跟着它走），
     永远不关掉任何抽屉；同时模式下若这只还没勾上，顺手点亮（切过去就能用、能加卡），
     也绝不替用户关。要关掉某只在同时里的抽屉，走「管理抽屉 → 这只在同时模式里」。 */
  XZ.drawerSwitch = function (scope, id, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    var d = XZ.drawerById(scope, id, cid);
    if (!d) return null;
    cfg.active = d.id;
    if (cfg.mode === 'together' && !d.on) d.on = true;
    XZ.touch();
    return d;
  };
  /* 一键切回「全部」抽屉（2026-12-26：比例面板／抽屉条在「当前抽屉把整本挡住」
     时给快捷）。切换档＝active 指回全部；同时档＝只留「全部」开着。 */
  XZ.drawerUseAll = function (scope, cid) {
    scope = (scope === 'mass' || scope === 'own') ? scope : 'public';
    var cfg = XZ.drawerCfg(scope, cid);
    /* 同时档＝只留「全部」开着；切换档只换当前抽屉，别顺手把自定义抽屉的 on 全抹掉
       （以前切换档也清 on：新建抽屉被这么一按，切回同时就被漏掉了）。 */
    if (cfg.mode === 'together') {
      cfg.list.forEach(function (d) {
        if (d.all) { d.on = true; } else { d.on = false; }
      });
    }
    cfg.active = 'all';
    XZ.touch();
    return cfg;
  };
  /* 新建抽屉默认**只新建**：空抽屉，不碰当前正在用的那一只/那一组勾选。
     opts.activate=true 才把它立刻设为当前（老入口/显式要启用时用）。 */
  XZ.drawerNew = function (scope, name, opts) {
    var cfg = XZ.drawerCfg(scope, opts && opts.cid);
    var d = normDrawer({ name: name || '新抽屉' });
    cfg.list.push(d);
    var activate = !!(opts && opts.activate);
    if (activate) {
      cfg.active = d.id;
      if (cfg.mode === 'together') {
        /* 启用它＝放下「全部」，让新抽屉真的起作用 */
        cfg.list.forEach(function (x) { if (x.all) x.on = false; });
        d.on = true;
      }
    } else if (cfg.mode === 'together') {
      /* 只新建：同时模式下先不参与，别把现有抽屉的池子换掉 */
      d.on = false;
    }
    XZ.touch();
    return d;
  };
  XZ.drawerSet = function (scope, id, patch, cid) {
    var d = XZ.drawerById(scope, id, cid);
    if (!d) return null;
    patch = patch || {};
    if (patch.name !== undefined && !d.all) {
      var nm = String(patch.name == null ? '' : patch.name).trim();
      if (nm) d.name = nm.slice(0, 12);
    }
    if (patch.on !== undefined && !d.all) d.on = !!patch.on;
    if (patch.groups !== undefined && !d.all) {
      var gs = [];
      (Array.isArray(patch.groups) ? patch.groups : []).forEach(function (x) {
        if (typeof x === 'string' && x && gs.indexOf(x) < 0) gs.push(x);
      });
      d.groups = gs;
    }
    if (patch.cards !== undefined && !d.all) {
      var cs = [];
      (Array.isArray(patch.cards) ? patch.cards : []).forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        var gid = typeof x.g === 'string' ? x.g : '';
        var t = typeof x.t === 'string' ? x.t : '';
        if (!gid || !t) return;
        for (var i = 0; i < cs.length; i++) if (cs[i].g === gid && cs[i].t === t) return;
        cs.push({ g: gid, t: t });
      });
      d.cards = cs;
    }
    /* 勾了整组就不要再留同一组的单卡引用：否则「1 组 · 2 张」会把同一批卡数两遍。 */
    if (!d.all && (patch.groups !== undefined || patch.cards !== undefined)) {
      var gmap = {};
      (d.groups || []).forEach(function (gid) { gmap[gid] = 1; });
      d.cards = (d.cards || []).filter(function (x) { return !gmap[x.g]; });
    }
    XZ.touch();
    return d;
  };
  XZ.drawerDel = function (scope, id, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    if (id === 'all') return false;
    for (var i = 0; i < cfg.list.length; i++) {
      if (cfg.list[i].id === id) {
        cfg.list.splice(i, 1);
        if (cfg.mode === 'together' && !cfg.list.some(function (d) { return d.on; })) {
          cfg.list[0].on = true;
        }
        if (cfg.active === id) {
          var next = null;
          for (var j = 0; j < cfg.list.length; j++) {
            if (cfg.mode !== 'together' || cfg.list[j].on) { next = cfg.list[j]; break; }
          }
          cfg.active = (next || cfg.list[0]).id;
        }
        XZ.touch();
        return true;
      }
    }
    return false;
  };
  /* 抽屉在清单里上移/下移（「全部」永远第一格，不参与）。 */
  XZ.drawerMove = function (scope, id, dir, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    var at = -1;
    for (var i = 0; i < cfg.list.length; i++) if (cfg.list[i].id === id) { at = i; break; }
    if (at < 1) return false;
    var to = at + (dir < 0 ? -1 : 1);
    if (to < 1 || to >= cfg.list.length) return false;
    var tmp = cfg.list[at];
    cfg.list[at] = cfg.list[to];
    cfg.list[to] = tmp;
    XZ.touch();
    return true;
  };
  /* 复制一只抽屉：内容照抄，先不启用；名字补「副本」。 */
  XZ.drawerDup = function (scope, id, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    var src = XZ.drawerById(scope, id, cid);
    if (!src || src.all) return null;
    var at = cfg.list.indexOf(src);
    var d = {
      id: XZ.uid('dw'),
      name: (src.name + ' 副本').slice(0, 12),
      all: false,
      /* 同时档先不启用；切换档里 on 没意义，保持默认开着，切回同时才不会漏掉它。 */
      on: cfg.mode === 'together' ? false : true,
      groups: (src.groups || []).slice(),
      cards: (src.cards || []).map(function (x) { return { g: x.g, t: x.t }; })
    };
    cfg.list.splice(at + 1, 0, d);
    XZ.touch();
    return d;
  };
  /* 撤销删除：把抽屉插回原来的位置（id 已被占用＝拒绝）。 */
  XZ.drawerRestore = function (scope, drawer, at, cid) {
    var cfg = XZ.drawerCfg(scope, cid);
    var d = normDrawer(drawer);
    if (!d || d.all) return false;
    if (cfg.list.some(function (x) { return x.id === d.id; })) return false;
    var pos = Math.max(1, Math.min(cfg.list.length, (at | 0) || 1));
    cfg.list.splice(pos, 0, d);
    if (cfg.mode === 'together' && !cfg.list.some(function (x) { return x.on; })) cfg.list[0].on = true;
    XZ.touch();
    return true;
  };
  /* 搬卡时抽屉里的单卡引用跟着走（改名已经跟，搬组以前会丢）。
     目标组若整组已在同一只抽屉里，单卡引用就是冗余的，直接去掉。
     2026-12-26 隔离：引用只在源组／目标组同一本（同 scope，专属再同归属人）里搬；
     跨本搬走的老引用直接摘掉，不往别的书的抽屉里塞目标组 id。 */
  XZ.drawerMoveCardRef = function (fromGid, toGid, texts) {
    if (!fromGid || !toGid || fromGid === toGid || !Array.isArray(texts) || !texts.length) return false;
    var gf = XZ.groupById(fromGid), gt = XZ.groupById(toGid);
    var scopeF = gf ? drawerScopeOf(gf) : '';
    var ownerF = gf && scopeF === 'own' ? (gf.contactId || '') : '';
    var scopeT = gt ? drawerScopeOf(gt) : '';
    var ownerT = gt && scopeT === 'own' ? (gt.contactId || '') : '';
    var set = {};
    texts.forEach(function (t) { set[String(t)] = 1; });
    var moved = false;
    drawerEach(function (d, scope, owner) {
      if (scopeF && scope !== scopeF) return;
      if (scopeF === 'own' && ownerF && ownerF !== owner) return;
      var sameBook = scopeT === scope && (scope !== 'own' || ownerT === owner);
      var groups = d.groups || [];
      var toWhole = sameBook && groups.indexOf(toGid) >= 0;
      var out = [];
      (d.cards || []).forEach(function (x) {
        if (x.g !== fromGid || !set[x.t]) { out.push(x); return; }
        moved = true;
        if (!sameBook || toWhole) return;
        var has = false;
        for (var i = 0; i < out.length; i++) {
          if (out[i].g === toGid && out[i].t === x.t) { has = true; break; }
        }
        if (!has) out.push({ g: toGid, t: x.t });
      });
      d.cards = out;
    });
    if (moved) XZ.touch();
    return moved;
  };
  /* 整库替换前的清空：只动分组与抽屉，联系人/聊天/商场等私人账一概不碰。
     返回清掉的分组数；调用方负责先让用户备份。 */
  XZ.clearGroups = function () {
    var n = Array.isArray(XZ.data.groups) ? XZ.data.groups.length : 0;
    XZ.data.groups = [];
    XZ.data.libDrawers = {};
    XZ.touch();
    return n;
  };

  /* 分组/卡被删或改名时，抽屉里的引用跟着收干净，别让计数挂着一条死账。
     第三、四参把抽屉所属的书与归属人传给回调（搬卡跨本隔离要认）。 */
  function drawerEach(fn) {
    ['public', 'mass'].forEach(function (scope) {
      XZ.drawerCfg(scope).list.forEach(function (d) { if (!d.all) fn(d, scope, ''); });
    });
    /* 专属抽屉按联系人各一本：每一本都要扫到，别只清当前这一位。 */
    var root = ownDrawerRoot();
    Object.keys(root.byCid).forEach(function (cid) {
      XZ.drawerCfg('own', cid).list.forEach(function (d) { if (!d.all) fn(d, 'own', cid); });
    });
  }
  function drawerDropGroup(gid) {
    drawerEach(function (d) {
      d.groups = (d.groups || []).filter(function (x) { return x !== gid; });
      d.cards = (d.cards || []).filter(function (x) { return x.g !== gid; });
    });
  }
  function drawerDropCard(gid, text) {
    drawerEach(function (d) {
      d.cards = (d.cards || []).filter(function (x) { return !(x.g === gid && x.t === text); });
    });
  }
  function drawerRenameCard(gid, oldText, next) {
    drawerEach(function (d) {
      (d.cards || []).forEach(function (x) {
        if (x.g === gid && x.t === oldText) x.t = next;
      });
    });
  }
  function drawerPruneCards(gid, cards) {
    drawerEach(function (d) {
      d.cards = (d.cards || []).filter(function (x) {
        return x.g !== gid || cards.indexOf(x.t) >= 0;
      });
    });
  }

  /* 一次取卡前先建一把筛子：三本书的启用抽屉一次算好，
     取卡循环里只做 O(1) 查表，别每张卡都重新遍历抽屉。 */
  XZ.drawerFilter = function (cid) {
    var map = {};
    var build = function (scope, useCid) {
      var cfg = XZ.drawerCfg(scope, useCid);
      var act = cfg.mode === 'together'
        ? cfg.list.filter(function (d) { return d.on; })
        : cfg.list.filter(function (d) { return d.id === cfg.active; });
      var m = { all: false, gs: {}, cs: {} };
      act.forEach(function (d) {
        if (d.all) { m.all = true; return; }
        (d.groups || []).forEach(function (gid) { m.gs[gid] = 1; });
        (d.cards || []).forEach(function (x) { m.cs[x.g + '\u0000' + x.t] = 1; });
      });
      map[scope] = m;
    };
    var who = cid || XZ.contactId();
    build('public');
    build('mass');
    build('own', who);
    return function (g, card) {
      if (!g) return false;
      var m = map[drawerScopeOf(g)];
      if (!m) return true;
      if (m.all) return true;
      if (m.gs[g.id]) return true;
      if (typeof card === 'string' && m.cs[g.id + '\u0000' + card]) return true;
      return false;
    };
  };
  XZ.cardInDrawer = function (g, card, cid) { return XZ.drawerFilter(cid)(g, card); };

  /* 新建分组顺手挂进「当前抽屉」（2026-12-31 二改：库页列表与新建都跟 active 走；
     同时档只决定 TA 取卡并集，不再把新组往所有开着的抽屉里一起塞——以前人在甲屉里
     新建，乙屉也凭空多出一组，莫名其妙）。active＝「全部」时不挂自定义抽屉。 */
  XZ.drawerJoinGroup = function (g) {
    if (!g || !g.id) return false;
    var scope = drawerScopeOf(g);
    var cid;
    if (scope === 'own') {
      if (!g.contactId) return false;   /* 未绑定的专属组不挂，免得挂到当前会话那位头上 */
      cid = g.contactId;
    }
    var cfg = XZ.drawerCfg(scope, cid);
    var d = XZ.drawerById(scope, cfg.active, cid);
    if (!d || d.all) return false;
    if (!Array.isArray(d.groups)) d.groups = [];
    if (d.groups.indexOf(g.id) >= 0) return false;
    d.groups.push(g.id);
    XZ.touch();
    return true;
  };
  /* 往某组新加卡时，若当前生效抽屉里这组是「挑单卡」状态（没整组装进去），
     把新卡也挂进同几只抽屉（2026-12-26：组详情只看抽屉里那几张时，新加的卡
     不能一加就被抽屉挡在外面）。没抽屉装这组＝不拉进抽屉；整组已在抽屉里
     ＝天然包含，不用记引用。返回挂进去的引用数。 */
  XZ.drawerJoinCards = function (gid, cards) {
    var g = XZ.groupById(gid);
    if (!g || !Array.isArray(cards) || !cards.length) return 0;
    var scope = drawerScopeOf(g);
    var cid;
    if (scope === 'own') {
      if (!g.contactId) return 0;
      cid = g.contactId;
    }
    var cfg = XZ.drawerCfg(scope, cid);
    /* 只跟当前抽屉走（2026-12-31 二改）：同时在用的别只抽屉不该跟着多出这条引用。 */
    var d = XZ.drawerById(scope, cfg.active, cid);
    var n = 0;
    if (d && !d.all) {
      if ((d.groups || []).indexOf(g.id) >= 0) return 0;
      var hasAny = (d.cards || []).some(function (x) { return x && x.g === g.id; });
      if (!hasAny) return 0;
      if (!Array.isArray(d.cards)) d.cards = [];
      cards.forEach(function (t) {
        if (typeof t !== 'string' || !t) return;
        for (var i = 0; i < d.cards.length; i++) {
          if (d.cards[i] && d.cards[i].g === g.id && d.cards[i].t === t) return;
        }
        d.cards.push({ g: g.id, t: t });
        n++;
      });
    }
    if (n) XZ.touch();
    return n;
  };

  /* ---------- 字卡库的写入口（页面不直接改 data.groups） ---------- */
  XZ.newGroup = function (o) {
    o = o || {};
    var g = {
      id: XZ.uid('g'),
      name: (String(o.name || '').trim() || '新分组'),
      category: XZ.LIVE_CATS.indexOf(o.category) >= 0 ? o.category : '主字卡',
      scope: o.scope === 'own' ? 'own' : (o.scope === 'mass' ? 'mass' : 'public'),
      contactId: '',
      off: false,
      offCards: [],
      offFor: [],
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
    XZ.drawerJoinGroup(g);
    XZ.touch();
    return g;
  };
  XZ.setGroup = function (id, patch) {
    var g = XZ.groupById(id);
    if (!g) return null;
    patch = patch || {};
    var oldScope = g.scope || 'public';
    var oldOwner = g.contactId || '';
    if (patch.name !== undefined) {
      var n = String(patch.name).trim();
      if (n) g.name = n;
    }
    if (patch.category !== undefined && XZ.LIVE_CATS.indexOf(patch.category) >= 0) g.category = patch.category;
    if (patch.scope !== undefined) {
      g.scope = patch.scope === 'own' ? 'own' : (patch.scope === 'mass' ? 'mass' : 'public');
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
    /* 换了书（大众/公用/专属）或换了归属人：旧书抽屉里指向这组的引用
       已经不可能再抽到它了，当场摘干净——不然计数虚高，搬回来还会「重生」。 */
    if ((g.scope || 'public') !== oldScope || (g.scope === 'own' && (g.contactId || '') !== oldOwner)) {
      drawerDropGroup(g.id);
      /* 搬到新书后与新组同口径：落进新书当前在用的抽屉（自定义抽屉里才看得见）。 */
      XZ.drawerJoinGroup(g);
    }
    XZ.touch();
    return g;
  };
  XZ.delGroup = function (id) {
    var gs = XZ.groups();
    for (var i = 0; i < gs.length; i++) {
      if (gs[i].id === id) {
        gs.splice(i, 1);
        drawerDropGroup(id);
        XZ.touch();
        return true;
      }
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
    if (n) { XZ.touch(); if (XZ.snapSoon) XZ.snapSoon(); }
    return n;
  };
  /* 单卡停用记账跟着卡走（改内容＝换一句、删卡＝摘掉），别留没人读的旧账。 */
  function offCardDrop(g, card) {
    if (!g || !Array.isArray(g.offCards)) return;
    var at = g.offCards.indexOf(card);
    if (at >= 0) g.offCards.splice(at, 1);
  }
  XZ.setCard = function (id, idx, text) {
    var g = XZ.groupById(id);
    if (!g) return false;
    var s = String(text == null ? '' : text).trim();
    if (!s || idx < 0 || idx >= g.cards.length) return false;
    var old = g.cards[idx];
    g.cards[idx] = s;
    if (old !== s) {
      offCardDrop(g, old);
      drawerRenameCard(g.id, old, s);
    }
    XZ.touch();
    if (XZ.snapSoon) XZ.snapSoon();   /* 字卡库刚改完就掉过数据：别等 5 分钟那一拍 */
    return true;
  };
  XZ.delCard = function (id, idx) {
    var g = XZ.groupById(id);
    if (!g) return false;
    if (idx < 0 || idx >= g.cards.length) return false;
    var dead = g.cards[idx];
    offCardDrop(g, dead);
    drawerDropCard(g.id, dead);
    g.cards.splice(idx, 1);
    XZ.touch();
    if (XZ.snapSoon) XZ.snapSoon();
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
    next.forEach(function (c) {
      c.g.cards = c.cards;
      if (Array.isArray(c.g.offCards)) {
        c.g.offCards = c.g.offCards.filter(function (x) { return c.cards.indexOf(x) >= 0; });
      }
      drawerPruneCards(c.g.id, c.cards);
    });
    XZ.touch();
    if (XZ.snapSoon) XZ.snapSoon();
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
  /* 语音字卡的名字（2026-12-01）：与时长同一账法——按 idb key 记，卡里不动。
     选文件进来的名字取自文件名，录音的可以长按改名；空名＝删掉这一格，
     列表回落到「语音 N」。 */
  XZ.voiceNameOf = function (ref) {
    var k = voiceKey(ref);
    if (!k) return '';
    var d = XZ.data.voiceName || (XZ.data.voiceName = {});
    return typeof d[k] === 'string' ? d[k] : '';
  };
  XZ.setVoiceName = function (ref, name) {
    var k = voiceKey(ref);
    if (!k) return false;
    var s = String(name == null ? '' : name).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 30);
    var d = XZ.data.voiceName || (XZ.data.voiceName = {});
    if (!s) {
      if (!(k in d)) return false;
      delete d[k];
      XZ.touch();
      return true;
    }
    if (d[k] === s) return false;
    d[k] = s;
    XZ.touch();
    return true;
  };

  /* TA 眼下能抽到的张数（首页页脚那一条） */
  XZ.cardCount = function () { return XZ.pool('main').length; };
  /* 字卡库里一共多少张（侧边栏「字卡库」行尾那个数，2026-12-25 用户：
     「侧边栏字卡库数量不对，没有把全部用户添加的字卡算入只算了大众字卡」）：
     三本书（大众／公用／专属）与所有分类里建过的组一张不落——不按当前联系人、
     抽屉筛选、组/卡停用或功能闸收窄，私密册也算；与 cardCount「TA 此刻能抽到
     几张」是两回事，别互相顶替。 */
  XZ.libCardTotal = function () {
    var n = 0;
    XZ.groups().forEach(function (g) {
      if (g && Array.isArray(g.cards)) n += g.cards.length;
    });
    return n;
  };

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
     按原文去重（老档平铺升上来的组可能跟预设重句）。
     2026-12-08 起连同「书」一起摊开（pickMisc 按「TA 取卡」占比掷）：
     系统预设＝大众（出厂那本），我的组 public→公用 / own→专属，
     聊天字卡按它自己的组。 */
  XZ.miscPoolByBook = function (kind, cid) {
    kind = kind || 'status';
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('cardlib')) return [];
    var out = [], seen = {};
    function put(c, book) { if (seen[c]) return; seen[c] = 1; out.push({ card: c, book: book }); }
    var p = XZ.miscPreset(kind);
    if (p.use !== false) {
      seedMiscGroups().forEach(function (s) {
        var off = p.off[s.id] || [];
        s.cards.forEach(function (c) { if (off.indexOf(c) < 0) put(c, 'mass'); });
      });
    }
    XZ.miscGroups(kind).forEach(function (g) {
      if (g.scope === 'own' && g.contactId !== cid) return;
      var b = g.scope === 'own' ? 'own' : 'public';
      g.cards.forEach(function (c) { put(c, b); });
    });
    /* 「聊天字卡」抽屉开着（2026-12-07）：把聊天字卡库这一位抽得到的主字卡
       并进池（XZ.pool('main') 已含组闸/单卡停用/抽屉/私密册过滤）。
       只并纯文本——idb: 钥匙的图/语音卡不能当状态句。 */
    if (XZ.miscSrcOf().useChat) {
      XZ.poolAt(cid).forEach(function (e) {
        var c = e && e.card;
        if (typeof c !== 'string' || !c || XZ.isIdbKey(c)) return;
        put(c, bookOfGroup(e.group));
      });
    }
    return out;
  };
  XZ.miscPool = function (kind, cid) {
    return XZ.miscPoolByBook(kind, cid).map(function (e) { return e.card; });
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

  /* ---------- 小玩意字卡库（2026-12-16） ----------
     五种小互动（撒爱心 / 纸飞机 / 吹泡泡 / 放烟花 / 揉精神体）各一册；
     跟聊天字卡库、日程/状态库硬隔开：不参与 TA 回话拼句，也不进 cardCount。
     系统预设住 window.SEED_TOY（只读，可逐句关/整组关），自己加/上传的组住
     data.toy[kind]（shape 同 misc 的自添组，支持公用/专属）；抽取只走 XZ.toyPick。 */
  XZ.TOY_KINDS = TOY_KINDS.slice();
  XZ.TOY_NAMES = { heart: TOY_NAMES.heart, paper: TOY_NAMES.paper, bubble: TOY_NAMES.bubble, fire: TOY_NAMES.fire, rua: TOY_NAMES.rua,
    star: TOY_NAMES.star, petal: TOY_NAMES.petal, kiss: TOY_NAMES.kiss,
    spirit: TOY_NAMES.spirit, rp: TOY_NAMES.rp, gift: TOY_NAMES.gift, takeout: TOY_NAMES.takeout,
    move: TOY_NAMES.move, water: TOY_NAMES.water, meal: TOY_NAMES.meal,
    eyes: TOY_NAMES.eyes, stretch: TOY_NAMES.stretch, breath: TOY_NAMES.breath };
  var TOY_REMIND_KINDS = ['move', 'water', 'meal', 'eyes', 'stretch', 'breath'];
  function toyKind(kind) { return TOY_KINDS.indexOf(kind) >= 0 ? kind : 'heart'; }
  function toySeedOf(kind, gid) {
    var hit = null;
    seedToyGroups(toyKind(kind)).forEach(function (s) { if (s.id === gid) hit = s; });
    return hit;
  }
  function toyRemindSync(kind) {
    if (TOY_REMIND_KINDS.indexOf(kind) < 0) return;
    try { if (XZ.careRemindNativeSync) XZ.careRemindNativeSync(true); } catch (e) {}
  }
  XZ.toyPreset = function () {
    var d = XZ.data || (XZ.data = {});
    d.toyPreset = normToyPreset(d.toyPreset);
    return d.toyPreset;
  };
  /* 整册开关（2026-12-23 用户：「我把小玩意，健康提醒都关了，网站还是能发」）：
     关掉一册＝这一册系统预设与「我的添加」都不再被抽到，对应的提醒/小玩意自动触发也随之停
     （不是只关某几句、更不是退回内置兜底句继续发）。 */
  XZ.toyPresetKindOn = function (kind) {
    kind = toyKind(kind);
    var p = XZ.toyPreset();
    return !(p.kindOff && p.kindOff[kind]);
  };
  XZ.toyPresetKindSet = function (kind, on) {
    kind = toyKind(kind);
    var p = XZ.toyPreset();
    p.kindOff = p.kindOff || {};
    if (on) delete p.kindOff[kind];
    else p.kindOff[kind] = true;
    XZ.touch();
    toyRemindSync(kind);
    return !p.kindOff[kind];
  };
  XZ.toyPresetGroups = function (kind) {
    kind = toyKind(kind);
    var p = XZ.toyPreset();
    return seedToyGroups(kind).map(function (s) {
      return {
        id: s.id,
        name: p.names[s.id] || s.name,
        cards: s.cards.slice(),
        off: (p.off[s.id] || []).slice(),
        use: p.use
      };
    });
  };
  XZ.toyPresetSet = function (on) {
    var p = XZ.toyPreset();
    p.use = !!on;
    XZ.touch();
    TOY_REMIND_KINDS.forEach(toyRemindSync);
    return p.use;
  };
  XZ.toyPresetCardSet = function (kind, gid, card, on) {
    var seed = toySeedOf(kind, gid);
    var p = XZ.toyPreset();
    if (!seed || seed.cards.indexOf(card) < 0) return false;
    var off = p.off[gid] || (p.off[gid] = []);
    var at = off.indexOf(card);
    if (on && at >= 0) off.splice(at, 1);
    if (!on && at < 0) off.push(card);
    if (!off.length) delete p.off[gid];
    XZ.touch();
    toyRemindSync(kind);
    return true;
  };
  XZ.toyPresetGroupSet = function (kind, gid, on) {
    var seed = toySeedOf(kind, gid);
    var p = XZ.toyPreset();
    if (!seed) return false;
    if (on) delete p.off[gid];
    else p.off[gid] = seed.cards.slice();
    XZ.touch();
    toyRemindSync(kind);
    return true;
  };
  XZ.toyGroups = function (kind) {
    kind = toyKind(kind);
    var d = XZ.data || (XZ.data = {});
    var t = d.toy || (d.toy = {});
    if (!Array.isArray(t[kind])) t[kind] = [];
    if (t[kind].some(function (x) { return typeof x !== 'object' || !x || Array.isArray(x) || !Array.isArray(x.cards); })) {
      t[kind] = normMiscStatus(t[kind]);
    }
    return t[kind];
  };
  XZ.toyGroup = function (kind, id) {
    var gs = XZ.toyGroups(kind);
    for (var i = 0; i < gs.length; i++) if (gs[i].id === id) return gs[i];
    return null;
  };
  XZ.toyGroupsOf = function (kind, scope) {
    var own = scope === 'own';
    return XZ.toyGroups(kind).filter(function (g) { return (g.scope === 'own') === own; });
  };
  XZ.toyNewGroup = function (kind, name, scope, dir) {
    kind = toyKind(kind);
    var own = scope === 'own';
    var contactId = XZ.contactId && XZ.contactId();
    var g = { id: XZ.uid('tg'), name: String(name == null ? '' : name).trim() || '新分组',
      cards: [], scope: own ? 'own' : 'public' };
    if (own) g.contactId = contactId;
    if (typeof dir === 'string' && dir.trim()) g.dir = dir.trim().slice(0, 32);
    XZ.toyGroups(kind).push(g);
    XZ.touch();
    return g;
  };
  XZ.toySetGroup = function (kind, gid, patch) {
    var g = XZ.toyGroup(kind, gid);
    if (!g) return null;
    if (patch && typeof patch.name === 'string' && patch.name.trim()) g.name = patch.name.trim();
    if (patch && (patch.scope === 'own' || patch.scope === 'public')) {
      g.scope = patch.scope;
      if (g.scope === 'own') g.contactId = patch.contactId || g.contactId || XZ.contactId();
      else g.contactId = '';
    }
    if (patch && patch.dir !== undefined) {
      var dv = String(patch.dir == null ? '' : patch.dir).trim().slice(0, 32);
      if (dv) g.dir = dv; else delete g.dir;
    }
    XZ.touch();
    return g;
  };
  XZ.toyDelGroup = function (kind, gid) {
    var gs = XZ.toyGroups(kind);
    for (var i = 0; i < gs.length; i++) {
      if (gs[i].id === gid) { gs.splice(i, 1); XZ.touch(); toyRemindSync(kind); return true; }
    }
    return false;
  };
  XZ.toyAdd = function (kind, lines, gid) {
    kind = toyKind(kind);
    var gs = XZ.toyGroups(kind);
    var g = gid ? XZ.toyGroup(kind, gid) : gs[0];
    if (gid && !g) return 0;
    if (!g) {
      g = { id: XZ.uid('tg'), name: '常用', cards: [], scope: 'public' };
      gs.push(g);
    }
    var list = Array.isArray(lines) ? lines : String(lines == null ? '' : lines).split(/\r?\n/);
    var n = 0;
    list.forEach(function (l) {
      var s = String(l == null ? '' : l).replace(/^\uFEFF/, '').trim();
      if (!s || g.cards.indexOf(s) >= 0) return;
      if (s.length > 80) s = s.slice(0, 80);
      g.cards.push(s);
      n++;
    });
    if (n) { XZ.touch(); toyRemindSync(kind); }
    return n;
  };
  /* 上传字卡：认纯文本（一行一句）与轻量 JSON（数组 / {cards:[]} / {groups:[{cards:[]}]}）。
     解析出来的句子全丢给 toyAdd 按组去重；返回本次真添上的句数。 */
  XZ.toyImportText = function (kind, text, gid) {
    var src = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
    if (!src) return 0;
    var lines = [];
    function pushList(arr) {
      (Array.isArray(arr) ? arr : []).forEach(function (x) {
        if (typeof x === 'string') lines.push(x);
        else if (x && typeof x === 'object') {
          if (Array.isArray(x.cards)) pushList(x.cards);
          else if (typeof x.text === 'string') lines.push(x.text);
        }
      });
    }
    if (/^[\[{]/.test(src)) {
      var obj = null;
      try { obj = JSON.parse(src); } catch (e) { obj = null; }
      if (obj) {
        if (Array.isArray(obj)) pushList(obj);
        else if (Array.isArray(obj.cards)) pushList(obj.cards);
        else if (Array.isArray(obj.groups)) pushList(obj.groups);
        else if (Array.isArray(obj.items)) pushList(obj.items);
      }
    }
    if (!lines.length) lines = src.split(/\r?\n/);
    return XZ.toyAdd(kind, lines, gid);
  };
  XZ.toySetAt = function (kind, gid, idx, text) {
    var g = XZ.toyGroup(kind, gid);
    var s = String(text == null ? '' : text).trim();
    var i = Number(idx);
    if (!g || !s || i < 0 || i >= g.cards.length) return false;
    g.cards[i] = s;
    XZ.touch();
    toyRemindSync(kind);
    return true;
  };
  XZ.toyDelAt = function (kind, gid, idx) {
    var g = XZ.toyGroup(kind, gid);
    var i = Number(idx);
    if (!g || i < 0 || i >= g.cards.length) return false;
    g.cards.splice(i, 1);
    XZ.touch();
    toyRemindSync(kind);
    return true;
  };
  XZ.toyPool = function (kind, cid, dir) {
    kind = toyKind(kind);
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('cardlib')) return [];
    var out = [], seen = {};
    function put(s) {
      var t = typeof s === 'string' ? s.trim() : '';
      if (!t || seen[t]) return;
      seen[t] = 1;
      out.push(t);
    }
    var p = XZ.toyPreset();
    if (p.kindOff && p.kindOff[kind]) return out;
    if (p.use !== false) {
      seedToyGroups(kind, dir).forEach(function (s) {
        var off = p.off[s.id] || [];
        s.cards.forEach(function (c) { if (off.indexOf(c) < 0) put(c); });
      });
    }
    XZ.toyGroups(kind).forEach(function (g) {
      if (g.scope === 'own' && g.contactId !== cid) return;
      if (dir && g.dir) {
        var hit = g.dir === dir;
        var ci = dir.indexOf(':');
        if (!hit && ci > 0) {
          var base = dir.slice(ci + 1);
          if (g.dir === base || g.dir === 'common:' + base) hit = true;
        }
        if (!hit) return;
      }
      g.cards.forEach(put);
    });
    return out;
  };
  /* 抽一句文案：尽量不连着抽同一句（按 kind + 联系人各记一份本机内存）。
     dir（可选）：红包/礼物/外卖按场景方向抽预设组（send/in/out/me），
     自己添加的组不分方向、每个方向都能抽到。 */
  var toyLast = {};
  XZ.toyPick = function (kind, cid, dir) {
    var k = toyKind(kind);
    cid = cid || XZ.contactId();
    var pool = XZ.toyPool(k, cid, dir);
    if (!pool.length) return '';
    var key = k + '|' + (cid || '') + (dir ? '|' + dir : '');
    var last = toyLast[key] || '';
    var cand = pool.filter(function (s) { return s !== last; });
    if (!cand.length) cand = pool;
    var s = cand[Math.floor(Math.random() * cand.length)];
    toyLast[key] = s;
    return s;
  };
  /* 夜间文案池（2026-12-20）：夜里降档提醒只从「夜里轻提醒」组抽
     （系统预设组带 night:true，自己的组名字带「夜」或 id 带 night 也算），
     抽不到再回落日间池。 */
  function toyNightGroup(g) {
    if (!g) return false;
    if (g.night === true) return true;
    if (/night/i.test(String(g.id || ''))) return true;
    return /夜/.test(String(g.name || ''));
  }
  XZ.toyNightPool = function (kind, cid) {
    kind = toyKind(kind);
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('cardlib')) return [];
    var out = [], seen = {};
    function put(s) {
      var t = typeof s === 'string' ? s.trim() : '';
      if (!t || seen[t]) return;
      seen[t] = 1;
      out.push(t);
    }
    var p = XZ.toyPreset();
    if (p.kindOff && p.kindOff[kind]) return out;
    if (p.use !== false) {
      seedToyGroups(kind).forEach(function (s) {
        if (!toyNightGroup(s)) return;
        var off = p.off[s.id] || [];
        s.cards.forEach(function (c) { if (off.indexOf(c) < 0) put(c); });
      });
    }
    XZ.toyGroups(kind).forEach(function (g) {
      if (!toyNightGroup(g)) return;
      if (g.scope === 'own' && g.contactId !== cid) return;
      g.cards.forEach(put);
    });
    return out;
  };
  /* 这一册当前有没有可抽的句子（整册关着/预设全关且没有自添＝空）。
     自动触发（提醒/小玩意）在空池时直接停手，不再退回内置兜底句继续发。 */
  XZ.toyHas = function (kind, cid) {
    try { return XZ.toyPool(kind, cid).length > 0; } catch (e) { return false; }
  };
  XZ.toyPickNight = function (kind, cid) {
    var k = toyKind(kind);
    cid = cid || XZ.contactId();
    var pool = XZ.toyNightPool(k, cid);
    if (!pool.length) return XZ.toyPick(k, cid);
    var key = 'night|' + k + '|' + (cid || '');
    var last = toyLast[key] || '';
    var cand = pool.filter(function (s) { return s !== last; });
    if (!cand.length) cand = pool;
    var s = cand[Math.floor(Math.random() * cand.length)];
    toyLast[key] = s;
    return s;
  };

  /* ---------- 场景互动回话（2026-12-23 用户口径） ----------
     红包 / 礼物 / 外卖发生时，联系人按概率随机说一句话：
       · 来源一：字卡库 → 小玩意 → 红包 / 礼物 / 外卖（系统预设 + 我的添加）；
       · 来源二：聊天字卡里的【主字卡】【颜文字】【emoji】直接抽一张；
     两来源的占比与总触发概率都按联系人各调（回复设置 → 互动后随机回话）。
     dir 让系统预设按场景方向挑（send=TA 发出、in=我收 TA 的、out=TA 收我的、
     me=我自己点外卖）；用户自己添加的组不分方向，任何方向都能抽到。 */
  XZ.SCENE_KINDS = ['rp', 'gift', 'takeout'];
  XZ.SCENE_NAMES = { rp: '红包', gift: '礼物', takeout: '外卖' };
  var SCENE_DEFAULT = {
    rp: { pct: 60, presetPct: 60 },
    gift: { pct: 60, presetPct: 60 },
    takeout: { pct: 50, presetPct: 60 }
  };
  function sceneKindOk(kind) { return kind === 'rp' || kind === 'gift' || kind === 'takeout'; }
  function sceneClampPct(v, def) {
    var n = Number(v);
    if (v == null || v === '' || !isFinite(n)) n = def;
    return Math.max(0, Math.min(100, Math.round(n)));
  }
  XZ.sceneReplyCfg = function (cid) {
    cid = cid || XZ.contactId();
    var raw = XZ.settingsOf(cid).sceneReply;
    raw = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    var out = {};
    XZ.SCENE_KINDS.forEach(function (k) {
      var d = SCENE_DEFAULT[k], one = raw[k];
      one = (one && typeof one === 'object' && !Array.isArray(one)) ? one : {};
      out[k] = {
        pct: sceneClampPct(one.pct, d.pct),
        presetPct: sceneClampPct(one.presetPct, d.presetPct)
      };
    });
    XZ.settingPatch(cid, 'sceneReply', out);
    return XZ.settingsOf(cid).sceneReply;
  };
  XZ.sceneReplySet = function (cid, kind, patch) {
    if (!sceneKindOk(kind)) return null;
    cid = cid || XZ.contactId();
    var c = XZ.sceneReplyCfg(cid);
    var one = c[kind] || (c[kind] = {});
    patch = patch || {};
    if (patch.pct !== undefined) one.pct = sceneClampPct(patch.pct, one.pct);
    if (patch.presetPct !== undefined) one.presetPct = sceneClampPct(patch.presetPct, one.presetPct);
    XZ.settingPatch(cid, 'sceneReply', c);
    XZ.touch();
    return XZ.settingsOf(cid).sceneReply;
  };
  function sceneFeatOf(kind) {
    return kind === 'rp' ? 'rp' : (kind === 'gift' ? 'gift' : 'takeout');
  }
  function sceneChatShuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = arr[i];
      arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  /* 直接抽聊天字卡：主字卡 / 颜文字 / emoji 三路等概率，抽空的那一路跳过。
     只取文本类（idb:/data: 的媒体卡不算话）；抽不到返回 ''. */
  XZ.sceneChatCard = function (cid) {
    if (XZ.featOn && !XZ.featOn('lib')) return '';
    var who = cid || XZ.contactId();
    var cats = sceneChatShuffle(['主字卡', '颜文字', 'emoji']);
    for (var i = 0; i < cats.length; i++) {
      var cat = cats[i], card = '';
      if (cat === '主字卡') card = XZ.pick('main', who);
      else {
        var p = XZ.pickCatAt ? XZ.pickCatAt(cat, who) : null;
        card = p && typeof p.card === 'string' ? p.card : '';
      }
      if (card && !XZ.isIdbKey(card) && !/^data:/i.test(card)) return card;
    }
    return '';
  };
  /* 抽一句场景回话（先掷触发概率，再掷两来源的占比；来源空池时自动让给另一路）。
     opts.force＝跳过触发概率（调用方已经掷过，比如原有的必说回执）。 */
  XZ.scenePick = function (kind, cid, opts) {
    if (!sceneKindOk(kind)) return '';
    opts = opts || {};
    cid = cid || XZ.contactId();
    if (!cid) return '';
    var who = XZ.contact ? XZ.contact(cid) : null;
    if (who && who.kind === 'group') return '';
    if (XZ.isGroup && XZ.isGroup(cid)) return '';
    if (XZ.featOn && !XZ.featOn(sceneFeatOf(kind), cid)) return '';
    /* 整册关掉（字卡库这一枚「本册」关着）＝这个场景的随机回话整个停，不绕去抽聊天字卡。 */
    if (XZ.toyPresetKindOn && !XZ.toyPresetKindOn(kind)) return '';
    var cfg = XZ.sceneReplyCfg(cid);
    var one = cfg[kind] || SCENE_DEFAULT[kind];
    if (!opts.force) {
      if (one.pct <= 0) return '';
      if (Math.random() * 100 >= one.pct) return '';
    }
    var dir = opts.dir || '';
    var toyHas = XZ.toyPool(kind, cid, dir).length > 0;
    var usePreset = one.presetPct > 0 && Math.random() * 100 < one.presetPct;
    if (usePreset && toyHas) return XZ.toyPick(kind, cid, dir);
    var chat = XZ.sceneChatCard(cid);
    if (chat) return chat;
    if (toyHas) return XZ.toyPick(kind, cid, dir);
    return '';
  };
  /* 把一句场景回话落成 TA 的气泡（可延后，像正常打完字再发）。
     返回挑中的句子（没中 / 没得抽返回 ''）；extra 会补上 scene 标记便于量具区分。 */
  XZ.sceneSay = function (kind, cid, opts) {
    opts = opts || {};
    cid = cid || XZ.contactId();
    var text = XZ.scenePick(kind, cid, opts);
    if (!text) return '';
    var extra = { scene: kind, sceneDir: opts.dir || '' };
    function send() {
      if (!XZ.contact(cid)) return;
      XZ.push('ta', text, extra, cid);
      XZ.touch();
    }
    var delay = Number(opts.delay);
    if (isFinite(delay) && delay > 0) setTimeout(send, delay);
    else send();
    return text;
  };
  /* 抽一张状态：尽量不连着抽同一句（跟字卡 recent 一个道理）。
     给 gid 就只从那组抽（点名那一组，不按书分）；给 cid 就只算这一位抽得到的
     （专属组按人）。整册抽时按「TA 取卡」三本占比掷（2026-12-08）。
     空册不瞎编，返回空串，名片显示「还没写状态卡」。 */
  XZ.pickMisc = function (kind, gid, cid) {
    if (gid) {
      var arr = XZ.miscCards(kind, gid, cid);
      if (!arr.length) return '';
      var curG = kind === 'status' ? XZ.statusOf(cid) : '';
      var candG = arr.filter(function (s) { return s !== curG; });
      if (!candG.length) candG = arr;
      return candG[Math.floor(Math.random() * candG.length)];
    }
    var list = XZ.miscPoolByBook(kind, cid);
    if (!list.length) return '';
    var cur = kind === 'status' ? XZ.statusOf(cid) : '';
    var cand = list.filter(function (e) { return e.card !== cur; });
    if (!cand.length) cand = list;
    var e = pickBooked(cand, cid);
    if (e) return e.card;
    return cand[Math.floor(Math.random() * cand.length)].card;
  };
  /* 这一位的当前状态；没钉过就现场抽一张——读入口不写存档，
     要不要落盘交给打开名片的动作去做，免得渲染时反复 touch。 */
  XZ.statusOf = function (cid) {
    var c = XZ.contact(cid);
    /* 群聊不是一位联系人（2026-12-15）：群没有「此刻状态」，旧档里残留也不读。 */
    if (!c || c.kind === 'group' || (XZ.isGroup && XZ.isGroup(c.id))) return '';
    return (typeof c.status === 'string') ? c.status : '';
  };
  /* ---------- TA 自动换状态（2026-12-15 用户口径） ----------
     联系人自己更换的状态，跟「日程自动更新」同一机制：
       · 隔 statusGapMin~statusGapMax 分钟自动换一句，出厂 2~6 小时；
       · 到点必换（新状态不跟上一句重复），另有 statusPushPct（出厂 40%）概率
         往聊天里播一句「换了个状态——「…」。」（夜里照换、只摘聊天推送，跟 dlTick 同口径）；
       · 间隔与概率按人各记在 settings.byCid[cid]（回复设置里调）；
       · nextAt 记在 data.misc.statusNextAtByCid（放在 misc 桶里，load 的
         Object.assign 会整份接回，不用另登记白名单）。
     ⚠ 新档/旧档某位 status 还是空时，boot 第一拍替 TA 抽一句种子（不播聊天）；
       之后按 nextAt 走。手动「换一个」也会把下一次自动换的钟往后顺延。 */
  XZ.STATUS_AUTO_DEFAULT = { minMin: 120, maxMin: 360, pushPct: 20 };
  XZ.statusAutoCfg = function (cid) {
    cid = cid || XZ.contactId();
    var s = XZ.settingsOf(cid);
    function num(v, d, lo, hi) {
      var n = Number(v);
      if (v == null || v === '' || !isFinite(n)) n = d;
      return Math.max(lo, Math.min(hi, Math.round(n)));
    }
    var min = num(s.statusGapMin, 120, 1, 1440);
    var max = num(s.statusGapMax, 360, 1, 1440);
    if (max < min) max = min;
    var pct = num(s.statusPushPct, 20, 0, 100);
    return { minMin: min, maxMin: max, pushPct: pct };
  };
  function statusGapMs(cid) {
    var c = XZ.statusAutoCfg(cid);
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  function statusNextBucket() {
    var m = XZ.data.misc || (XZ.data.misc = {});
    if (!m.statusNextAtByCid || typeof m.statusNextAtByCid !== 'object' || Array.isArray(m.statusNextAtByCid)) {
      m.statusNextAtByCid = {};
    }
    return m.statusNextAtByCid;
  }
  XZ.statusNextAt = function (cid) {
    cid = cid || XZ.contactId();
    var v = statusNextBucket()[cid];
    return (typeof v === 'number' && isFinite(v) && v > 0) ? v : 0;
  };
  function statusSetNextAt(cid, at) {
    statusNextBucket()[cid] = at;
  }
  /* 调完间隔/概率让钟立刻照新间隔重排（改配置的输入框 change 里叫）。 */
  XZ.statusAutoReschedule = function (cid) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('status', cid)) return;
    statusSetNextAt(cid, Date.now() + statusGapMs(cid));
    XZ.touch();
  };
  /* 换一个：抽一张钉在这一位身上。空池时**留着旧状态**，不把它清成空
     （2026-11-20 用户口径：换一个不能生成空状态；面板那边会明说池子为什么空）。
     每次抽都落一条进状态历史（data.misc.statusLog，状态页要翻旧账）。
     opts.auto＝自动钟到点换的；opts.say！==false 时才按 statusPushPct 播到聊天。 */
  XZ.rollStatus = function (cid, opts) {
    var c = XZ.contact(cid);
    if (!c) return '';
    if (XZ.featOn && (!XZ.featOn('status', c.id) || !XZ.featOn('cardlib'))) return c.status || '';
    /* 群聊不是一位联系人：不给群抽状态，也不往状态历史里落群的账。 */
    if (c.kind === 'group' || (XZ.isGroup && XZ.isGroup(c.id))) return '';
    var next = XZ.pickMisc('status', null, c.id);
    if (!next) return c.status || '';
    c.status = next;
    var m = XZ.data.misc || (XZ.data.misc = {});
    if (!Array.isArray(m.statusLog)) m.statusLog = [];
    var at = Date.now();
    var entry = { cid: c.id, text: c.status, t: at };
    if (opts && opts.auto) entry.auto = 1;
    m.statusLog.push(entry);
    if (m.statusLog.length > 400) m.statusLog.splice(0, 100);
    statusSetNextAt(c.id, at + statusGapMs(c.id));
    if (opts && opts.auto && opts.say !== false) {
      var cfg = XZ.statusAutoCfg(c.id);
      if (Math.random() * 100 < cfg.pushPct) {
        var stMsg = XZ.push('ta', XZ.ta('换了个状态——「' + c.status + '」。', c), { kind: 'status' }, c.id);
        XZ.notifyTa(c.id, stMsg);
      }
    }
    XZ.touch();
    return c.status;
  };
  /* 到点自动换：nextAt 过了就换一句（自动换才掷聊天推送）。
     跟 dlTick 同一族：夜间照换、只摘聊天推送；同一本 30 分钟内最多自动换一次，
     防止旧档/多页合并把 nextAt 拨回过期导致每拍都换。 */
  XZ.statusTick = function () {
    var say = !(XZ.nightOn && XZ.nightOn());
    var list = (typeof XZ.contacts === 'function' ? XZ.contacts() : (XZ.data.contacts || []));
    var now = Date.now();
    var hit = false;
    (list || []).forEach(function (c) {
      if (!c || !c.id) return;
      if (c.kind === 'group' || (XZ.isGroup && XZ.isGroup(c.id))) return;
      if (XZ.featOn && (!XZ.featOn('status', c.id) || !XZ.featOn('cardlib'))) return;
      if (!XZ.permOn('statusAuto', c.id)) return;
      var pool = XZ.miscPool('status', c.id);
      if (!c.status) {
        if (!pool.length) return;
        XZ.rollStatus(c.id, { auto: false });
        hit = true;
        return;
      }
      var at = XZ.statusNextAt(c.id);
      if (!at) { statusSetNextAt(c.id, now + statusGapMs(c.id)); hit = true; return; }
      if (now < at) return;
      if (!pool.length) { statusSetNextAt(c.id, now + statusGapMs(c.id)); hit = true; return; }
      var log = XZ.statusLogOf(c.id);
      var last = log && log[0];
      if (last && last.t && now - last.t < 30 * 60000) {
        statusSetNextAt(c.id, last.t + statusGapMs(c.id));
        hit = true;
        return;
      }
      XZ.rollStatus(c.id, { auto: true, say: say });
      hit = true;
    });
    if (hit) XZ.touch();
    return hit;
  };
  /* 这一位的状态历史（新的在前）。读口只此一枚，页面别自己翻 data.misc.statusLog。
     2026-12-18：状态日志按「谁」分两本——TA 抽的（无 by / by!=='me'）与用户自己发布的
     （by:'me'）。默认只给 TA 那本（原来所有调用方口径不变）；传 'me' 给我的那本。 */
  XZ.statusLogOf = function (cid, side) {
    var wantMe = side === 'me';
    if (cid && XZ.isGroup && XZ.isGroup(cid)) return [];
    var m = XZ.data.misc || {};
    if (!Array.isArray(m.statusLog)) m.statusLog = [];
    return m.statusLog.filter(function (x) {
      return x && x.cid && !(XZ.isGroup && XZ.isGroup(x.cid)) &&
        ((x.by === 'me') === wantMe) &&
        (!cid || x.cid === cid);
    }).slice().reverse();
  };
  /* 我发布的状态（联系人主页「状态 → 我的」）：按联系人各记一本，落在同一条
     statusLog 里以 by:'me' 区分；不进 TA 的自动换状态 / 回话推送，不参与 rollStatus。 */
  XZ.myStatusLogOf = function (cid) { return XZ.statusLogOf(cid, 'me'); };
  XZ.myStatusOf = function (cid) {
    var log = XZ.statusLogOf(cid || XZ.contactId(), 'me');
    return (log[0] && log[0].text) || '';
  };
  XZ.myStatusPost = function (cid, text) {
    var c = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(c)) return null;
    if (XZ.featOn && !XZ.featOn('status', c)) return null;
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!s) return null;
    var m = XZ.data.misc || (XZ.data.misc = {});
    if (!Array.isArray(m.statusLog)) m.statusLog = [];
    var e = { id: XZ.uid('st'), cid: c, text: s, t: Date.now(), by: 'me' };
    m.statusLog.push(e);
    if (m.statusLog.length > 400) m.statusLog.splice(0, 100);
    XZ.touch();
    return e;
  };
  XZ.myStatusDel = function (cid, id) {
    var c = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('status', c)) return false;
    var m = XZ.data.misc || {};
    if (!Array.isArray(m.statusLog)) return false;
    for (var i = 0; i < m.statusLog.length; i++) {
      var x = m.statusLog[i];
      if (x && x.cid === c && x.by === 'me' && x.id === id) {
        m.statusLog.splice(i, 1);
        XZ.touch();
        return true;
      }
    }
    return false;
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
        date: String(x.date),
        /* 2026-12-04：其中一条可以标成「在一起」的锚点（最多一条）。
           每天聊天里那条系统消息就按它算第几天。 */
        main: !!x.main,
        /* 2026-12-26：生日／周年这类每年重复的纪念日，按今年/明年的月日算倒计时。 */
        yearly: !!x.yearly
      });
    });
    r[cid] = out;
    return out.slice();
  };
  /* 「在一起」那一条（锚点）：没有就回 null。 */
  XZ.annivMain = function (cid) {
    var arr = XZ.annivOf(cid);
    for (var i = 0; i < arr.length; i++) if (arr[i].main) return arr[i];
    return null;
  };
  /* 设／改锚点：id 传空＝取消（这一天不再发系统消息）。互斥，最多一条。 */
  XZ.annivSetMain = function (cid, id) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid), hit = false;
    arr.forEach(function (a) {
      var on = !!id && a.id === id;
      if (on) hit = true;
      if (on) a.main = 1; else delete a.main;
    });
    if (!hit && id) return false;
    annivRoot()[cid] = arr;
    XZ.touch();
    return true;
  };
  /* 每天一条「在一起第 N 天」的系统消息（2026-12-04 用户口径）。
     判据只在 data.annivSaidByCid[cid]（记当天 toDateString），一天一条；
     锚点删了就不发。文案现场按今天算，不落盘（跟 annivDays 同一口径）。
     ⚠ 由 app.js 的 boot ＋ 30 秒一拍调（XZ.annivTick），别在页面里另起钟。 */
  XZ.annivTick = function () {
    var root = XZ.data.anniv;
    if (!root || typeof root !== 'object') return false;
    var said = XZ.data.annivSaidByCid;
    if (!said || typeof said !== 'object') said = XZ.data.annivSaidByCid = {};
    var today = new Date().toDateString();
    var hit = false;
    Object.keys(root).forEach(function (cid) {
      if (cid === 'v' || !cid) return;
      var a = XZ.annivMain(cid);
      if (!a) return;
      if (said[cid] === today) return;
      var d = XZ.annivDays(a.date, a.yearly);
      var stamp = String(a.date).replace(/-/g, '.').slice(2);
      var txt;
      if (a.yearly) {
        txt = d.kind === 'future'
          ? '距离「' + (a.name || '纪念日') + '」还有 ' + d.n + ' 天'
          : '今天就是「' + (a.name || '纪念日') + '」';
      } else {
        txt = d.kind === 'future'
          ? '距离「' + (a.name || '纪念日') + '」还有 ' + d.n + ' 天'
          : '在一起第 ' + d.n + ' 天 · 从 ' + stamp + ' 起';
      }
      XZ.push('system', txt, { kind: 'anniv' }, cid);
      said[cid] = today;
      hit = true;
    });
    if (hit) { XZ.save(); XZ.touch(); }
    return hit;
  };
  XZ.annivAdd = function (cid, name, date, yearly) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid);
    var one = {
      id: XZ.uid('an'),
      name: (String(name || '').trim() || '纪念日').slice(0, 20),
      date: anParse(date) ? String(date) : anYmd(new Date())
    };
    if (yearly) one.yearly = 1;
    arr.push(one);
    annivRoot()[cid] = arr;
    XZ.touch();
    return one;
  };
  XZ.annivUpdate = function (cid, id, name, date, yearly) {
    cid = cid || XZ.contactId();
    var arr = XZ.annivOf(cid), hit = null, i;
    for (i = 0; i < arr.length; i++) if (arr[i].id === id) { hit = arr[i]; break; }
    if (!hit) return null;
    hit.name = (String(name || '').trim() || hit.name || '纪念日').slice(0, 20);
    if (anParse(date)) hit.date = String(date);
    if (arguments.length >= 5) {
      if (yearly) hit.yearly = 1; else delete hit.yearly;
    }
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
  /* 今天离这一天几天：过去＝第 n 天（起始日算第 1 天），今天＝today，将来＝还有 n 天。
     yearly=true（2026-12-26）＝只认月日、每年循环：今天/还有 N 天，不再算「第 N 天」；
     2 月 29 日落在平年按 2 月 28 日算，不跳到 3 月。 */
  XZ.annivDays = function (date, yearly) {
    var d = anParse(date);
    var today = new Date(); today.setHours(0, 0, 0, 0);
    if (!d) return { kind: 'today', n: 1 };
    if (yearly) {
      function occOf(yy) {
        var mo = d.getMonth();
        var last = new Date(yy, mo + 1, 0).getDate();
        return new Date(yy, mo, Math.min(d.getDate(), last), 0, 0, 0, 0);
      }
      var occ = occOf(today.getFullYear());
      if (occ.getTime() < today.getTime()) occ = occOf(today.getFullYear() + 1);
      var days = Math.round((occ.getTime() - today.getTime()) / 86400000);
      if (days === 0) return { kind: 'today', n: 1, yearly: true };
      return { kind: 'future', n: days, yearly: true };
    }
    var diff = Math.round((today.getTime() - d.getTime()) / 86400000);
    if (diff > 0) return { kind: 'past', n: diff + 1 };
    if (diff === 0) return { kind: 'today', n: 1 };
    return { kind: 'future', n: -diff };
  };

  /* ---------- TA 的日常（寻踪，照 mochi 的 checkin 设计） ----------
     日常是**联系人自己的**，不是我写的：三组字卡（在哪里／在做什么／想对你说）
     从有卡的类别里随机抽 1~3 类拼一条日常（2027-01-02 起不必三类齐）；
     refresh 换一条新的，旧的落历史账（data.dailylife[cid].log）。
     字卡三路：系统预设（XZ.DL_DEF，公用）＋ 我添的公用 ＋ 我添的专属
     （后两路在 data.dlLib，按书/类/组收着），抽取时合并、按原文去重——
     mochi #855「预设＋我的添加合并抽取」同一条口径。
     到点自动更新：cur.nextAt（上次更新 + dlGapMin~dlGapMax 分钟随机，出厂 2~6h）过了就换一条，
     且有概率（dlPushPct，出厂 40%）往聊天里推一句「更新了一条日程」——钟挂在 app.js 的 30 秒一拍里。 */
  XZ.DL_PUSH_PCT = 20;
  /* 日程形态（2027-01-02 完整设计）：
     用户口径「关于字卡库的【日程】，这个功能应该不一定每次触发时联系人都要发三条啊。没有做完整的设计。」
     一条日程不再强制「在哪里／在做什么／想对你说」三类齐——它可以是 1~3 条文字
     ＋可选配图，也可以是「聊天字卡」抽屉的一张整句，或三类全空时只带一张图。
     形态权重与类别权重都收在这一处，dlGen 与回复设置只读它。 */
  XZ.DL_FORM_DEF = 'random';
  XZ.DL_FORMS = ['random', 'three', 'pair', 'single'];
  XZ.DL_FORM_W = { three: 30, pair: 40, single: 30 };
  XZ.DL_CAT_W = { place: 35, action: 40, msg: 25 };
  XZ.dlFormOf = function (cid) {
    var s = XZ.settingsOf(cid || XZ.contactId());
    return XZ.DL_FORMS.indexOf(s.dlForm) >= 0 ? s.dlForm : XZ.DL_FORM_DEF;
  };
  /* 日程自动更新按人可调（2026-12-18 补进回复设置）：区间 dlGapMin~dlGapMax 分钟（出厂 120~360），
     播到聊天概率 dlPushPct（出厂 20）、每次抽几条 dlForm（出厂 random）。
     面板写的是 settings.byCid[cid] 这几格，判定读的也是它。 */
  XZ.dlAutoCfg = function (cid) {
    cid = cid || XZ.contactId();
    var s = XZ.settingsOf(cid);
    function num(v, d, lo, hi) {
      var n = Number(v);
      if (v == null || v === '' || !isFinite(n)) n = d;
      return Math.max(lo, Math.min(hi, Math.round(n)));
    }
    var min = num(s.dlGapMin, 120, 1, 1440);
    var max = num(s.dlGapMax, 360, 1, 1440);
    if (max < min) max = min;
    var pct = num(s.dlPushPct, 20, 0, 100);
    return { minMin: min, maxMin: max, pushPct: pct, form: XZ.dlFormOf(cid) };
  };
  function dlGapMs(cid) {
    var c = XZ.dlAutoCfg(cid);
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 改完间隔/概率立刻照新区间重排当前这一位的下一次日程更新。 */
  XZ.dlAutoReschedule = function (cid) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('sched', cid)) return;
    var d = XZ.data.dailylife || {};
    var cur = d[cid] && d[cid].cur;
    if (cur) cur.nextAt = Date.now() + dlGapMs(cid);
    /* 即使还没排过日程（cur 为空）也要落盘：设置值本身已经写进 byCid 了。 */
    XZ.touch();
  };
  XZ.DL_DEF = {
    place: ['在被窝里', '在窗边发呆', '在厨房煮东西', '在图书馆', '在回家的路上', '在便利店',
      '在操场走走', '在书桌前', '在阳台晒太阳', '在沙发上看剧', '在天台吹风', '在地铁站', '在老地方',
      '在早班地铁上', '在小区门口等雨停', '在超市的水果区', '在楼下便利店', '在公园长椅上',
      '在厨房等水开', '在阳台收衣服', '在书桌前发呆', '在回家的电梯里', '在旧书店的角落',
      '在路边摊前', '在窗边晒到太阳'],
    action: ['在补一部老番', '在抄喜欢的句子', '在整理字卡', '在听一张旧专辑', '在给绿植浇水',
      '在写没寄出的信', '在研究今晚吃什么', '在重读你的聊天记录', '在打盹', '在擦桌子',
      '在画小人的简笔画', '在背单词', '在拆一个快递',
      '在给手机换歌单', '在煮一锅面', '在整理相册', '在把衣服叠好', '在等咖啡冷一点',
      '在记今天的花销', '在擦窗台', '在听楼下的雨', '在挑周末的电影', '在给朋友回消息',
      '在把明天要穿的衣服放好', '在慢慢吃饭'],
    msg: ['没什么事，就是想你', '今天风很好，想分你一半', '你要是也在就好了', '刚看到一句话，想念给你听',
      '我在这儿挺好，别担心', '晚点有月色，记得抬头', '攒了一句只有你能听的话', '想你了，不多，就一点点',
      '今天也要好好吃饭', '雨停了，路应该干了', '我把窗留了个缝，给风',
      '今天有点累，但还好', '路过你爱吃的那家店', '把今天的好天气存下来了', '等你有空，我们慢慢聊',
      '刚刚想到你，就笑了', '晚饭吃了吗', '今天也没什么事，就是想和你说一声', '早点休息，别熬太晚',
      '下次见面，想抱一下', '我把今天留了一点给你']
  };
  /* ---------- 日程字卡库的存法（2026-11-20） ----------
     两本书 × 三类 × 分组：data.dlLib = { v, pub:{place:[组]}, own:{c0:{place:[组]}} }，
     组＝{ id, name, cards:[string] }。系统预设（XZ.DL_DEF）不在库里，永远是公用的底。
     老档 data.dlCustom（按人一本的平铺句）在 load 里搬进专属「常用」组。
     页面读写只走下面这几个口，别自己翻 data.dlLib。 */
  XZ.DL_KINDS = ['place', 'action', 'msg', 'pic'];
  /* 文字三类；2027-01-02 起不再要求「三类各抽一条」——一次抽 1~3 类都算一条日程。
     pic 是【图片】分类（2026-12-07），卡片存 idb: 钥匙，不参与拼句——给日程配图
     （面板缩略图＋推送附图）用；三类文字全空时也能只带一张图。 */
  XZ.DL_CORE = ['place', 'action', 'msg'];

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
     ＋公用＋专属，按原文去重。分类页签的张数、空池提示、抽取三处共用一个口径。
     2026-12-08 起连同「书」一起摊开（dlGen 按「TA 取卡」占比掷）：
     系统预设＝大众（出厂那本），公用书→公用，专属书→专属。 */
  function dlPoolByBook(kind, cid) {
    var out = [], seen = {};
    if (XZ.featOn && !XZ.featOn('cardlib')) return [];
    function put(s, book) { if (!s || seen[s]) return; seen[s] = 1; out.push({ card: s, book: book }); }
    var p = XZ.dlPreset();
    if (p.use !== false) {
      (XZ.DL_DEF[kind] || []).forEach(function (s) {
        if ((p.off[kind] || []).indexOf(s) < 0) put(s, 'mass');
      });
    }
    XZ.dlCards('pub', kind, cid).forEach(function (s) { put(s, 'public'); });
    XZ.dlCards('own', kind, cid).forEach(function (s) { put(s, 'own'); });
    return out;
  }
  XZ.dlPoolOf = function (kind, cid) {
    return dlPoolByBook(kind, cid).map(function (e) { return e.card; });
  };
  /* 「聊天字卡」抽屉这一位抽得到的整句池：主字卡文本、按原文去重。
     整句日程（2026-12-07）：一张卡＝一整条日程，不拆三类拼。
     2026-12-08：顺带记着这张来自哪本书，整句日程也按占比掷。 */
  function dlChatPoolByBook(cid) {
    var out = [], seen = {};
    XZ.poolAt(cid).forEach(function (e) {
      var c = e && e.card;
      if (typeof c !== 'string' || !c || XZ.isIdbKey(c) || seen[c]) return;
      seen[c] = 1;
      out.push({ card: c, book: bookOfGroup(e.group) });
    });
    return out;
  }
  XZ.dlChatPool = function (cid) {
    return dlChatPoolByBook(cid).map(function (e) { return e.card; });
  };
  XZ.dlPicPool = function (cid) { return XZ.dlPoolOf('pic', cid); };
  /* 哪几类已经抽不出来了（2027-01-02 灵活形态口径）：
     只在「整条日程完全抽不出」时才返回非空——独立库任一类有卡、或图片池有图
     （只图）、或聊天字卡抽屉有整句，任一路走得通就是 []。全空时返回三类类名，
     面板照这份明说「三类都没有可抽的卡」。某类空了不再整条拦下（dlEmptyKinds 给提示）。 */
  XZ.dlMissing = function (cid) {
    /* 群聊没有日程（2026-12-15）：三类都抽不出，别替群生成生活账。 */
    var who = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(who)) return XZ.DL_CORE.slice();
    var src = XZ.dlSrcOf();
    var chatOK = src.useChat && XZ.dlChatPool(who).length > 0;
    var ownText = src.useOwn && XZ.DL_CORE.some(function (k) { return XZ.dlPoolOf(k, who).length > 0; });
    var ownPic = src.useOwn && (XZ.dlPicPool(who).length > 0 || libImgAutoPool(who).length > 0);
    if (chatOK || ownText || ownPic) return [];
    return XZ.DL_CORE.slice();
  };
  /* 独立库里现在没卡的类别（只用于面板提示，不拦生成）：
     有卡的类别少就只从剩下的抽，缺的那一两类照实说，别让人以为整条坏了。 */
  XZ.dlEmptyKinds = function (cid) {
    var who = cid || XZ.contactId();
    return XZ.DL_CORE.filter(function (k) { return !XZ.dlPoolOf(k, who).length; });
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
  /* pic 卡的孤儿防删（2026-12-07，仿 gifts 商场图的口径）：删卡/删组后收集
     还剩下的 pic 引用（两本书全部 pic 组 ＋ 各人日程 cur/log 的 img）——
     还有引用（别的组、还在日程条目上挂着）的图只摘卡不删字节，
     真没人用的 idb 图才收走，别给 IndexedDB 留孤儿。 */
  function dlPicRefs() {
    var refs = [];
    var r = dlRoot();
    function fromBook(book) {
      if (!book || typeof book !== 'object' || Array.isArray(book)) return;
      (Array.isArray(book.pic) ? book.pic : []).forEach(function (g) {
        if (g && Array.isArray(g.cards)) g.cards.forEach(function (c) { if (c) refs.push(c); });
      });
    }
    fromBook(r.pub);
    Object.keys(r.own).forEach(function (cid) { fromBook(r.own[cid]); });
    var dl = XZ.data.dailylife || {};
    Object.keys(dl).forEach(function (cid) {
      var e = dl[cid];
      if (e && e.cur && e.cur.img) refs.push(e.cur.img);
      (Array.isArray(e.log) ? e.log : []).forEach(function (x) { if (x && x.img) refs.push(x.img); });
      (Array.isArray(e.mine) ? e.mine : []).forEach(function (x) { if (x && x.img) refs.push(x.img); });
    });
    return refs;
  }
  function dlPicSweep(removed) {
    if (!Array.isArray(removed)) return;
    var refs = dlPicRefs();
    removed.forEach(function (ref) {
      if (!ref || !XZ.isIdbKey(ref) || refs.indexOf(ref) >= 0) return;
      XZ.idbDel(ref.slice(XZ.IDB_PREFIX.length));
    });
  }
  XZ.dlDelAt = function (scope, kind, gid, idx, cid) {
    var g = XZ.dlGroup(scope, kind, gid, cid);
    var i = Number(idx);
    if (!g || i < 0 || i >= g.cards.length) return false;
    var gone = g.cards.splice(i, 1);
    if (kind === 'pic') dlPicSweep(gone);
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
      if (gs[i].id === gid) {
        var gone = (kind === 'pic') ? (gs[i].cards || []).slice() : null;
        gs.splice(i, 1);
        if (gone) dlPicSweep(gone);
        XZ.touch();
        return true;
      }
    }
    return false;
  };

  /* ---------- 取卡来源抽屉（2026-12-07） ----------
     日程/状态两册各两只固定抽屉：「独立库」（系统预设＋我的添加）与「聊天字卡」
     （借用聊天字卡库的主字卡池）。只开一只＝用那个；两只都开＝合用（池合并去重）；
     两只全关没有意义——写口拦下、读口自愈回 useOwn。全局各一份，不按联系人。 */
  function normSrcPair(v) {
    v = (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
    var out = { v: 1, useOwn: v.useOwn !== false, useChat: v.useChat === true };
    if (!out.useOwn && !out.useChat) out.useOwn = true;
    return out;
  }
  function srcPairOf(key) {
    var d = XZ.data;
    if (!d[key] || typeof d[key] !== 'object' || Array.isArray(d[key])) d[key] = {};
    d[key] = normSrcPair(d[key]);
    return d[key];
  }
  XZ.dlSrcOf = function () { return srcPairOf('dlDrawers'); };
  XZ.miscSrcOf = function () { return srcPairOf('miscDrawers'); };
  /* 两枚都显式给（undefined＝维持原值）。全关＝拦下（why:'last'），
     UI 提示「至少要留一个取卡来源」——照 drawerToggle 的 last 保护同一口径。 */
  function srcPairSet(key, a, b) {
    var s = srcPairOf(key);
    var no = (a === undefined) ? s.useOwn : !!a;
    var nc = (b === undefined) ? s.useChat : !!b;
    if (!no && !nc) return { ok: false, why: 'last', cfg: s };
    s.useOwn = no;
    s.useChat = nc;
    XZ.touch();
    return { ok: true, cfg: s };
  }
  XZ.dlSrcSet = function (useOwn, useChat) { return srcPairSet('dlDrawers', useOwn, useChat); };
  XZ.miscSrcSet = function (useOwn, useChat) { return srcPairSet('miscDrawers', useOwn, useChat); };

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
  /* 独立库这次抽几条（2027-01-02）：有卡的类别数封顶，dlForm 选档；
     random＝按 DL_FORM_W 在「三样／两样／单样」里掷（三类都有卡才出三样）。 */
  function dlFormCount(cid, availN) {
    if (availN <= 0) return 0;
    var mode = XZ.dlFormOf(cid);
    if (mode === 'single') return 1;
    if (mode === 'pair') return Math.min(2, availN);
    if (mode === 'three') return Math.min(3, availN);
    var w = XZ.DL_FORM_W, opts = [];
    if (availN >= 3) opts.push({ k: 3, w: w.three });
    if (availN >= 2) opts.push({ k: 2, w: w.pair });
    opts.push({ k: 1, w: w.single });
    var sum = 0;
    opts.forEach(function (o) { sum += o.w; });
    var r = Math.random() * sum;
    for (var i = 0; i < opts.length; i++) {
      r -= opts[i].w;
      if (r < 0) return opts[i].k;
    }
    return 1;
  }
  /* 从有卡的类别里挑 k 类：类别权重 DL_CAT_W（在做什么 > 在哪里 > 想对你说），
     无放回抽完再按「在哪里 → 在做什么 → 想对你说」排回固定顺序。 */
  function dlPickKinds(avail, k) {
    var pool = avail.slice(), picked = [], w = XZ.DL_CAT_W;
    if (k >= pool.length) return pool;
    for (var i = 0; i < k; i++) {
      var sum = 0;
      pool.forEach(function (x) { sum += (w[x] || 1); });
      var r = Math.random() * sum, at = 0;
      for (var j = 0; j < pool.length; j++) {
        r -= (w[pool[j]] || 1);
        if (r < 0) { at = j; break; }
      }
      picked.push(pool.splice(at, 1)[0]);
    }
    return picked.sort(function (a, b) { return XZ.DL_CORE.indexOf(a) - XZ.DL_CORE.indexOf(b); });
  }
  /* 出一条新日程（2026-12-07 双抽屉口径；2026-12-08 起按「TA 取卡」三本占比掷；
     2027-01-02 起不定每条三类齐——按形态从有卡的类别里抽 1~3 类）：
     · 独立库抽屉＝从有卡的类别里掷形态（dlFormOf）与类别，1~3 条拼句
       （系统预设＋公用＋专属合并，按原文去重；系统预设受总闸与逐句开关管）；
     · 聊天字卡抽屉＝一张卡当一整条日程（whole），不拆三类；
     · 两只都开＝掷签选形式，某一路没货就走另一路；
     · 三类文字全空、只有图时可只图（这里返回空字，dlRefresh 补上 img）。
     cur＝旧条目（对象或旧签名的一句 place 原文），同一句尽量不连着抽。 */
  XZ.dlGen = function (cid, cur) {
    if (XZ.isGroup && XZ.isGroup(cid || XZ.contactId())) return { place: '', action: '', msg: '' };
    var src = XZ.dlSrcOf();
    var oldOf = function (k) {
      if (!cur) return '';
      if (typeof cur === 'string') return k === 'place' ? cur : '';
      return k === 'whole' ? (cur.whole || '') : (cur[k] || '');
    };
    var whole = '', canWhole = false;
    if (src.useChat) {
      var cand = [];
      dlChatPoolByBook(cid).forEach(function (e) {
        if (e.card !== oldOf('whole')) cand.push(e);
      });
      if (cand.length) {
        var we = pickBooked(cand, cid);
        whole = we ? we.card : cand[Math.floor(Math.random() * cand.length)].card;
        canWhole = true;
      }
    }
    var pools = {}, avail = [];
    if (src.useOwn) {
      XZ.DL_CORE.forEach(function (k) {
        var pool = dlPoolByBook(k, cid);
        pools[k] = pool;
        if (pool.length) avail.push(k);
      });
    }
    var ownAny = avail.length > 0 || (src.useOwn && (dlPoolByBook('pic', cid).length > 0 || libImgAutoPool(cid).length > 0));
    if (canWhole && (!ownAny || Math.random() < 0.5)) return { whole: whole };
    var out = { place: '', action: '', msg: '' };
    if (!avail.length) return out;
    var pick = function (kind) {
      var pool = pools[kind] || [];
      var old = oldOf(kind);
      var cand = pool.filter(function (e) { return e.card !== old; });
      if (!cand.length) cand = pool;
      if (!cand.length) return '';
      var we = pickBooked(cand, cid);
      return we ? we.card : cand[Math.floor(Math.random() * cand.length)].card;
    };
    var kinds = dlPickKinds(avail, dlFormCount(cid, avail.length));
    kinds.forEach(function (kind) { out[kind] = pick(kind); });
    return out;
  };
  /* 一条日程压成一行（日记／电台／摘要共用）：整句优先，否则有哪几类写哪几类。 */
  XZ.dlDigest = function (x) {
    if (!x) return '';
    if (x.whole) return String(x.whole);
    return [x.place, x.action, x.msg].filter(function (s) { return !!s; }).join(' · ');
  };
  /* 这一位的当前日常（缺就现场生成一条，不落历史——落不落盘交给 refresh）。 */
  XZ.dlOf = function (cid) {
    var c = cid || XZ.contactId();
    /* 群聊不是一位联系人（2026-12-15）：群没有日程，绝不替群建一本 dailylife。 */
    if (XZ.isGroup && XZ.isGroup(c)) return { place: '', action: '', msg: '', t: 0, nextAt: 0 };
    var d = XZ.data.dailylife || (XZ.data.dailylife = {});
    if (!d[c] || typeof d[c] !== 'object') d[c] = { cur: null, log: [] };
    if (!Array.isArray(d[c].log)) d[c].log = [];
    if (!d[c].cur) d[c].cur = XZ.dlGen(c, null);
    return d[c].cur;
  };
  /* 这一位的日常历史（新的在前）。 */
  XZ.dlLogOf = function (cid) {
    var c = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(c)) return [];
    XZ.dlOf(c);
    return (XZ.data.dailylife[c].log || []).slice().reverse();
  };
  /* 我的日程（2026-12-18）：联系人主页「日程 → 我的」那本，与 TA 的 daily log 分开存在
     data.dailylife[cid].mine。只由用户发布，不参与 dlRefresh / dlTick 自动更新，不往 TA 的
     池子里抽；按联系人各记一本，删联系人时随 dailylife 一起收回。 */
  function dlMineBucket(cid) {
    var c = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(c)) return null;
    var d = XZ.data.dailylife || (XZ.data.dailylife = {});
    if (!d[c] || typeof d[c] !== 'object') d[c] = { cur: null, log: [] };
    if (!Array.isArray(d[c].mine)) d[c].mine = [];
    return d[c].mine;
  }
  XZ.dlMineOf = function (cid) {
    var mine = dlMineBucket(cid);
    return mine ? mine.slice().reverse() : [];
  };
  XZ.dlMinePost = function (cid, o) {
    if (XZ.featOn && !XZ.featOn('sched', cid || XZ.contactId())) return null;
    var mine = dlMineBucket(cid);
    if (!mine) return null;
    o = o || {};
    var place = String(o.place == null ? '' : o.place).trim().slice(0, 30);
    var action = String(o.action == null ? '' : o.action).trim().slice(0, 60);
    var msg = String(o.msg == null ? '' : o.msg).trim().slice(0, 120);
    var whole = String(o.whole == null ? '' : o.whole).trim().slice(0, 120);
    var img = dlImgOk(o.img) ? String(o.img).trim() : '';
    if (!place && !action && !msg && !whole && !img) return null;
    var e = {
      id: XZ.uid('dl'), t: Date.now(), by: 'me',
      place: place, action: action, msg: msg, whole: whole, img: img
    };
    mine.push(e);
    if (mine.length > 400) mine.splice(0, 100);
    XZ.touch();
    return e;
  };
  XZ.dlMineDel = function (cid, id) {
    if (XZ.featOn && !XZ.featOn('sched', cid || XZ.contactId())) return false;
    var mine = dlMineBucket(cid);
    if (!mine) return false;
    for (var i = 0; i < mine.length; i++) {
      if (mine[i] && mine[i].id === id) { mine.splice(i, 1); XZ.touch(); return true; }
    }
    return false;
  };
  /* 字卡库里的【表情包】【图片】——日程配图第二路（2026-12-18 用户口径）：
     TA 自动抽图与「我的日程带图」都从这里认图；只认本机钥匙或内联图。 */
  function dlImgOk(x) {
    return typeof x === 'string' && x &&
      (x.indexOf(XZ.IDB_PREFIX) === 0 || x.indexOf('data:image/') === 0);
  }
  /* TA 自动带图用：跟其它媒体抽卡同一把尺——组可用、卡没停用、抽屉里放行、非私密。 */
  function libImgAutoPool(cid) {
    var who = cid || XZ.contactId();
    var inDrawer = XZ.drawerFilter(who);
    var out = [], seen = {};
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g || g.private) return;
      if (g.category !== '表情包' && g.category !== '图片') return;
      if (!XZ.groupUsableFor(g, who)) return;
      var b = bookOfGroup(g);
      (g.cards || []).forEach(function (x) {
        if (!dlImgOk(x) || seen[x]) return;
        if (XZ.cardIsOff(g, x) || !inDrawer(g, x)) return;
        seen[x] = 1;
        out.push({ card: x, book: b });
      });
    });
    return out;
  }
  /* 「我的日程」选图弹层用（XZ.dlImgPick）：字卡库【表情包】【图片】两类全部可挑图，
     不按抽屉/停用拦（用户自己选）；专属组只列这一位的，公用＋大众都列。 */
  XZ.dlImgPick = function (cid) {
    var who = cid || XZ.contactId();
    var out = [], seen = {};
    (XZ.groups ? XZ.groups() : []).forEach(function (g) {
      if (!g || g.private) return;
      if (g.category !== '表情包' && g.category !== '图片') return;
      if (g.scope === 'own' && g.contactId !== who) return;
      var b = bookOfGroup(g);
      (g.cards || []).forEach(function (x) {
        if (!dlImgOk(x) || seen[x]) return;
        seen[x] = 1;
        out.push({ card: x, cat: g.category, book: b, gid: g.id });
      });
    });
    return out;
  };
  /* 换一条新的日常：落历史（封顶 400 条）＋排下一次自动更新（2~6h 随机）。
     say＝要不要往聊天里推一句（自动更新掷中才推；手动刷新是当着面换的，不推）。
     2027-01-02 起不再要求三类都抽得出：只要还有任一文字类或有图，就能出一条
     （部分／只图都行）；整条完全抽不出才不换，保留旧日程、钟往后排（面板会明说）。 */
  XZ.dlRefresh = function (cid, say) {
    var c = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(c)) return { place: '', action: '', msg: '', t: 0, nextAt: 0 };
    if (XZ.featOn && (!XZ.featOn('sched', c) || !XZ.featOn('cardlib'))) {
      var dv = XZ.data && XZ.data.dailylife && XZ.data.dailylife[c];
      return (dv && dv.cur) || { place: '', action: '', msg: '', t: 0, nextAt: 0 };
    }
    var d = XZ.data.dailylife || (XZ.data.dailylife = {});
    if (!d[c] || typeof d[c] !== 'object') d[c] = { cur: null, log: [] };
    if (!Array.isArray(d[c].log)) d[c].log = [];
    if (XZ.dlMissing(c).length) {
      if (d[c].cur) {
        d[c].cur.nextAt = Date.now() + dlGapMs(c);
        XZ.touch();
        return d[c].cur;
      }
      return { place: '', action: '', msg: '', t: 0, nextAt: 0 };
    }
    var old = d[c].cur;
    var cur = XZ.dlGen(c, old);
    /* 【图片】分类（2026-12-07）＋字卡库【表情包】【图片】（2026-12-18）：池里有图就
       随机附一张（旧图尽量避开）；没图不硬凑，cur.img 留空＝这条日程不带图。
       2026-12-08：附哪张也按三本占比掷（旧图避开后仍是同一口径）。 */
    var pics = dlPoolByBook('pic', c).concat(libImgAutoPool(c));
    if (pics.length) {
      var seenPic = {};
      pics = pics.filter(function (e) {
        if (!e || !e.card || seenPic[e.card]) return false;
        seenPic[e.card] = 1;
        return true;
      });
      var fresh = pics.filter(function (e) { return e.card !== (old && old.img); });
      var pe = pickBooked(fresh.length ? fresh : pics, c);
      var pbag = fresh.length ? fresh : pics;
      cur.img = pe ? pe.card : pbag[Math.floor(Math.random() * pbag.length)].card;
    } else cur.img = '';
    cur.t = Date.now();
    cur.nextAt = cur.t + dlGapMs(c);
    d[c].cur = cur;
    d[c].log.push({ t: cur.t, whole: cur.whole || '', place: cur.place || '', action: cur.action || '', msg: cur.msg || '', img: cur.img || '' });
    if (d[c].log.length > 400) d[c].log.splice(0, 100);
    /* 播到聊天概率按人读 dlPushPct；旧口径的 XZ.DL_PUSH_PCT 只留作量具强制口（改成非 40 时压过设置）。 */
    var pushPct = XZ.dlAutoCfg(c).pushPct;
    if (XZ.DL_PUSH_PCT !== 20) pushPct = XZ.DL_PUSH_PCT;
    if (say && Math.random() * 100 < pushPct) {
      /* 2027-01-02 灵活形态：这次抽到哪几类就写哪几类（顺序照日程三行：
         在哪里／在做什么／想对你说）；只带图时明说；不再硬凑「在哪里，在做什么」。 */
      var sayTxt = cur.whole
        ? '更新了一条日程——「' + cur.whole + '」。'
        : (function () {
          var sp = [cur.place, cur.action, cur.msg].filter(function (x) { return !!x; });
          return sp.length
            ? '更新了一条日程——「' + sp.join('，') + '」。'
            : '更新了一条日程——发来一张照片。';
        })();
      /* 2026-12-27 用户口径：「日程里文字和图片没有合并到一个卡片消息里」——
         有配图就挂在这同一条 dl 消息上（dlImg 走本机 idb 钥匙，dlImgInline 走内联图），
         聊天页画成「文字＋小缩略图」一张卡，不再另推一条大图消息。 */
      var dExtra = { kind: 'dl' };
      if (cur.img && XZ.isIdbKey(cur.img)) dExtra.dlImg = cur.img.slice(XZ.IDB_PREFIX.length);
      else if (cur.img && /^data:/i.test(cur.img)) dExtra.dlImgInline = cur.img;
      var dlm = XZ.push('ta', XZ.ta(sayTxt, c), dExtra, c);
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
      if (XZ.isGroup && XZ.isGroup(cid)) return;
      if (XZ.featOn && (!XZ.featOn('sched', cid) || !XZ.featOn('cardlib'))) return;
      if (!XZ.permOn('dlAuto', cid)) return;
      var cur = d[cid] && d[cid].cur;
      if (!cur || !cur.nextAt || Date.now() < cur.nextAt) return;
      /* 同一本 30 分钟内最多自动换一条：老档/多页合并偶尔把 nextAt 拨回过期，
         没这道闸会每拍都「更新了一条日程」（2026-12-15 用户报几乎一两分钟一条）。 */
      if (cur.t && Date.now() - cur.t < 30 * 60000) {
        cur.nextAt = cur.t + dlGapMs(cid);
        XZ.touch();
        return;
      }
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
  /* TA 送出去、我收下之后 TA 补的那句（2026-12-06 用户报：收下 TA 送的礼物，
     卡上冒出来的却是「挺贴心的，我收下了」——那是**收礼方**的道谢，送礼的人
     说这句就成了自己收自己。这一池是**送礼方**的收尾语气：不问「要不要收」，
     只关心「合不合手」。与 GIFT_THX 各管一边，别混用。 */
  XZ.GIFT_GIVE_SAY = [
    '合手就好，我还怕挑错了。',
    '喜欢就行，本来也没多贵。',
    '用得上就好，别跟我客气。',
    '收着吧，挑的时候想着你。',
    '你收下我就放心了。',
    '下次看到合适的再给你带。',
    '不用特地回我，用着顺手就好。',
    '不合适就跟我说，我给你换一个。'
  ];
  /* 礼物卡上「像正常聊天一样用字卡」的那一句（2026-12-06 用户口径）。
     张数与拼接走**正常回话那一套**：cardsPerBubble 按这一位的多字卡设置掷张数，
     joinCards 用同一份拼接符号——不是只抽一张裸卡。抽不到卡返回 ''，
     调用方回落预设话术，卡上不会出现空句。
     ⚠ cid 要一路传下来：收礼那一拍人可能已经切走，别拿「此刻开着的会话」凑。 */
  XZ.giftCardText = function (cid) {
    var k = XZ.cardsPerBubble ? XZ.cardsPerBubble(cid) : 1;
    var parts = [];
    for (var i = 0; i < k; i++) {
      var c = XZ.pick('main', cid);
      if (c) parts.push(c);
    }
    return parts.length ? XZ.joinCards(parts, false, cid) : '';
  };
  /* TA 在卡上回一句的话术：按「收礼后留言用字卡」那一格掷签（giftAutoCfg.cardPct，
     出厂 40%）——掷中就走 giftCardText（多卡拼接，跟正常聊天同一套），
     没掷中或字卡池空着回落预设池。GIFT_THX／GIFT_GIVE_SAY 按 side 分收礼方与送礼方。
     side：'in' ＝这张是 TA 送我的（我收下后他补的话，用 GIFT_GIVE_SAY）；
     其余（含不传）＝我送给 TA（他道谢，用 GIFT_THX）。 */
  XZ.giftSay = function (cid, side) {
    var pool = side === 'in' ? XZ.GIFT_GIVE_SAY : XZ.GIFT_THX;
    var pct = XZ.giftAutoCfg(cid).cardPct;
    if (pct > 0 && Math.random() * 100 < pct) {
      var line = XZ.giftCardText(cid);
      if (line) return line;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };
  /* 礼物与礼盒共用一套状态/回话：payload 取 m.gift 或 m.giftbox（2026-11-29）。
     礼盒的回话同步落进盒内每一行的册子（每行各有 lid），单件仍只落自己那一本。 */
  XZ.giftPayload = function (m) {
    return m && (m.kind === 'giftbox' ? m.giftbox : m.gift);
  };
  /* 这张 TA 送的礼物卡要不要带「拒收」小戏（2026-12-05）：
     只在**出卡那一拍**掷一次，命中就在 payload 里写 no:{n:0}。
     没命中、概率 0、功能开关关了，一律不写——老卡与老档因此自动没有拒收键
     （零迁移：渲染只认 payload 里有没有 no，不看设置）。 */
  function giftNoRoll(cid) {
    if (XZ.featOn && !XZ.featOn('gift')) return false;
    var cfg = XZ.giftAutoCfg(cid);
    if (cfg.noPct <= 0) return false;
    return Math.random() * 100 < cfg.noPct;
  }
  /* 卡上补一句：写进 payload.reps ＋ 同步落册子（lid 在才落）。
     side 透给 giftSay：'in'＝TA 送的卡（他说送礼方的话），否则是我送的（他道谢）。
     sayText 由场景互动引擎（XZ.scenePick）先挑好再传进来；不传则退回旧 giftSay，
     保持老调用方与旧量具的兼容。 */
  XZ.giftSayOn = function (cid, m, side, sayText) {
    var p = XZ.giftPayload(m);
    if (!p) return '';
    var say = (typeof sayText === 'string' && sayText) ? sayText : XZ.giftSay(cid, side);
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
    if (XZ.featOn && !XZ.featOn('gift', cid || XZ.contactId())) return null;
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || (m.kind !== 'gift' && m.kind !== 'giftbox') || m.from !== 'me') return null;
    var p = XZ.giftPayload(m);
    if (!p) return null;
    if (p.status && p.status !== 'pending') return null;
    p.status = 'received';
    p.claimedAt = Date.now();
    var res = { claimed: true, replied: false, back: null };
    var line = XZ.scenePick('gift', cid, { dir: 'out' });
    if (line) {
      XZ.giftSayOn(cid, m, 'out', line);
      res.replied = true;
    }
    XZ.touch();
    return res;
  };
  /* 我点 TA 的待领卡：领取后 50% 在 1.2~2 秒后补一句留言。
     ⚠ 这里是 TA 送、我收，他补的是**送礼方**的话（giftSayOn 第三参 'in'）；
       写成「收下啦，我很喜欢」就成了他说自己收下（2026-12-06 用户报的毛病）。 */
  XZ.giftClaim = function (cid, mid) {
    if (XZ.featOn && !XZ.featOn('gift', cid || XZ.contactId())) return false;
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || (m.kind !== 'gift' && m.kind !== 'giftbox') || m.from !== 'ta') return false;
    var p = XZ.giftPayload(m);
    if (!p) return false;
    if (p.status && p.status !== 'pending') return false;
    p.status = 'received';
    p.claimedAt = Date.now();
    XZ.touch();
    var line = XZ.scenePick('gift', cid, { dir: 'in' });
    if (line) {
      setTimeout(function () {
        var now = XZ.giftPayload(m);
        if (!now || now.status !== 'received') return;
        XZ.giftSayOn(cid, m, 'in', line);
      }, 1200 + Math.floor(Math.random() * 800));
    }
    return true;
  };
  /* ---------- 拒收的小戏（2026-12-05 用户口径） ----------
     用户：「可以有拒收按钮，假装可以拒收，实际骗用户的，并暂时删除隐藏了用户的
     拒收键……强制收下礼物」。所以这枚键**永远拒不掉**，概率只决定他怎么哄：
       40% 装没听见 / 35% 加码 / 25% 赖着；哄够 noRounds 回就替你收下。
     返回 { round, say, done, kind }；done 时状态已转 received、印也跟着换。
     ⚠ 动画（键收起、回弹）全在 DOM class 上，这里只负责「拍与拍之间」写 payload：
       写 no.n 会改 msgKey 触发整卡重画，安静期中途重画会把键闪回来，骗感就没了。
     ⚠ 只认 TA 送的、还 pending、且 payload 里有 no 的卡；自己送的卡与老卡一律 null。 */
  XZ.GIFT_NO_SAY = {
    deaf: ['……你说什么？我当没听见。', '风有点大，我没听清。', '刚才有人说话吗。'],
    more: ['那再搭一件，你就收了？', '再加一份，别客气。', '那我换个大点的。'],
    cling: ['不收也行，我就放这儿，放到你收。', '那我就一直举着。', '放下了啊，就放你手边。']
  };
  XZ.GIFT_NO_END = ['已经替你收好了。', '放你桌上了，别装作没看见。', '替你收着了，就这一次。'];
  /* 贵的收尾（价格 >= 200 元不哄）：不演，但要给个理由。 */
  XZ.GIFT_NO_END_PRICE = ['这个真不能退，我挑了很久。', '别的都好说，这个不行。', '退不了，收据我都撕了。'];
  /* 「再搭一件」那一拍真搭的小物：只挂在卡上，不扣钱、不进礼物册。 */
  XZ.GIFT_NO_BONUS = [
    { name: '一颗糖', emoji: '🍬' },
    { name: '一小袋橘子', emoji: '🍊' },
    { name: '一枚暖宝宝', emoji: '🔥' },
    { name: '一张贴纸', emoji: '🌙' },
    { name: '一小枝干花', emoji: '🌾' }
  ];
  XZ.giftRefuse = function (cid, mid) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('gift', cid)) return null;
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || m.from !== 'ta') return null;
    var p = XZ.giftPayload(m);
    if (!p || !p.no) return null;
    if ((p.status || 'pending') !== 'pending') return null;
    var cfg = XZ.giftAutoCfg(cid);
    var fen = Math.round(Number(p.fen) || 0);
    /* 价格分档（用户 2026-12-05 选的口径）：**贵的东西他不演**——两百块以上
       第一下就替你收下，台词也换成「这个真不能退」。便宜的仍按设置哄几回。
       ⚠ 只认 payload.fen；老卡没有价格（0）＝走设置。 */
    var rounds = fen >= 20000 ? 1 : cfg.noRounds;
    var n = (Math.max(0, Math.round(Number(p.no.n))) || 0) + 1;
    /* 安静期结束：这一拍才写 payload（清 pend、记回数）——写早了会在
       1.2~2.4 秒的空白里把键放回来，那一段就是骗感的全部。 */
    p.no.pend = 0;
    p.no.n = n;
    var say, kind;
    if (n >= rounds) {
      /* 最后一拍：不再问了，直接替你收——按钮之后不会再出现。 */
      p.status = 'received';
      p.claimedAt = Date.now();
      p.forced = true;
      var endPool = fen >= 20000 ? XZ.GIFT_NO_END_PRICE : XZ.GIFT_NO_END;
      say = endPool[Math.floor(Math.random() * endPool.length)];
      kind = 'end';
      /* 礼物柜里要看得出来这是「硬塞的」：册子那一条自己带标，
         别让柜子和卡各说各话（柜子只读 giftsOf，读不到 payload）。 */
      if (p.lid) {
        XZ.giftsOf(cid).forEach(function (e) { if (e && e.id === p.lid) e.forced = true; });
      }
    } else {
      /* 三档**按回数递进**，不是每拍重掷（用户口径：连着两次「装没听见」读起来像坏了）：
         第 1 回装傻 → 第 2 回加码 → 第 3 回赖着；noRounds=4 时三档都走得到。 */
      kind = n === 1 ? 'deaf' : (n === 2 ? 'more' : 'cling');
      var pool = XZ.GIFT_NO_SAY[kind];
      say = pool[Math.floor(Math.random() * pool.length)];
      /* 「再搭一件」不能只是嘴上说：这一拍真在卡上挂一枚小物（不扣钱、不进册子）。 */
      if (kind === 'more' && !p.bonus) {
        var bn = XZ.GIFT_NO_BONUS[Math.floor(Math.random() * XZ.GIFT_NO_BONUS.length)];
        p.bonus = { name: bn.name, emoji: bn.emoji };
      }
    }
    p.reps = p.reps || [];
    p.reps.push({ who: 'ta', text: say, t: Date.now(), no: kind });
    if (p.lid) XZ.giftReply(cid, p.lid, 'ta', say);
    if (p.items) p.items.forEach(function (it) {
      if (it && it.lid) XZ.giftReply(cid, it.lid, 'ta', say);
    });
    XZ.touch();
    return { round: n, say: say, done: kind === 'end', kind: kind };
  };
  /* ---------- 心愿卡 / 橱窗卡（2026-12-04） ----------
     用户口径：「商场的商品、外卖的菜单，除了购买，还要可以发送到聊天里给联系人看，
     还要可以发送到聊天里申请让联系人给用户购买」。一张卡两档：
       ask=0 ＝ **橱窗**（给你看看）：不花钱、不进礼物柜、不动礼物册；
       ask=1 ＝ **求购**（想让你给我买）：也不花钱，钱只在 TA 应下那一刻动，
                走的仍是现成的「TA 送一件」(giftAutoTry 那一支) 与
                「TA 点一顿」(takeoutAutoOrder，to:'me' by:'ta') 两条通道。
     ⚠ 别把这张卡接进 giftAdd / takeoutAdd：它只表达「意图」。
       一旦自己也记一笔，卡与册子就成了两本账（礼物卡那套 pending/领取语义也不适用）。
     形状：{ domain:'shop'|'takeout', form:'item'|'cart'|'shop', ask:0|1,
             items:[{id,name,emoji,art,imgRef,fen,qty,spec,cat,wish}],
             fen, note, shopId, shop, status, by, ts, doneAt, ref, reply }
     状态机：open → accepted / declined；24 小时没动静由 wishSweep 收成 expired。 */
  XZ.WISH_MAX_ITEMS = 20;
  XZ.WISH_TTL = 24 * 3600 * 1000;
  /* 连发几张橱窗只让 TA 回一轮：这是「回话节流」，不是第二条回复钟——
     真正的延迟仍由 XZ.cxReply 那一轮决定。 */
  XZ.WISH_NUDGE_MS = 3 * 60 * 1000;
  XZ.wishCleanItem = function (raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var name = String(raw.name == null ? '' : raw.name).replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return null;
    var fen = Math.round(Number(raw.fen));
    if (!isFinite(fen) || fen < 0) fen = 0;
    if (fen > 99999999) fen = 99999999;
    var qty = Math.round(Number(raw.qty));
    if (!isFinite(qty) || qty < 1) qty = 1;
    if (qty > 99) qty = 99;
    return {
      id: String(raw.id == null ? '' : raw.id).slice(0, 60),
      name: name,
      emoji: String(raw.emoji == null ? '' : raw.emoji).trim().slice(0, 8) || '🎁',
      art: String(raw.art == null ? '' : raw.art).slice(0, 24),
      imgRef: (typeof raw.imgRef === 'string' && raw.imgRef.indexOf(XZ.IDB_PREFIX) === 0) ? raw.imgRef : '',
      fen: fen, qty: qty,
      spec: String(raw.spec == null ? '' : raw.spec).trim().slice(0, 40),
      cat: String(raw.cat == null ? '' : raw.cat).trim().slice(0, 20),
      wish: String(raw.wish == null ? '' : raw.wish).trim().slice(0, 60)
    };
  };
  /* 商场一件 → 卡上的一行（qty 由批量托盘传，单件给 1）。 */
  XZ.wishGoodItem = function (g, qty) {
    if (!g) return null;
    return XZ.wishCleanItem({
      id: g.id, name: g.name, emoji: g.emoji, imgRef: g.imgRef,
      fen: g.fen || 0, qty: qty || 1, cat: g.cat || '', wish: g.wish || ''
    });
  };
  /* 外卖一道菜 → 卡上的一行；extra 是规格差价，unit 价写进 fen（小票同口径）。 */
  XZ.wishDishItem = function (it, qty, spec, extra) {
    if (!it) return null;
    return XZ.wishCleanItem({
      id: it.id, name: it.name, emoji: it.emoji, art: it.art || '', imgRef: it.imgRef || '',
      fen: Math.max(0, (it.fen || 0) + (extra || 0)), qty: qty || 1,
      spec: spec || '', cat: it.cat || ''
    });
  };
  /* 读入洗一遍再落消息：所有入口（商场详情 / 购物车 / 结算页）都走这一口。 */
  XZ.wishBuild = function (o) {
    o = o || {};
    var domain = o.domain === 'takeout' ? 'takeout' : 'shop';
    var items = [], total = 0;
    (Array.isArray(o.items) ? o.items : []).forEach(function (raw) {
      if (items.length >= XZ.WISH_MAX_ITEMS) return;
      var one = XZ.wishCleanItem(raw);
      if (!one) return;
      items.push(one);
      total += one.fen * one.qty;
    });
    /* 整店分享（form:'shop'）没有具体菜，别的档至少得有一行 */
    if (!items.length && o.form !== 'shop') return null;
    var form = domain === 'shop' ? 'item'
      : o.form === 'shop' ? 'shop' : (items.length > 1 ? 'cart' : 'item');
    return {
      domain: domain, form: form, ask: o.ask ? 1 : 0,
      items: items, fen: total,
      note: String(o.note == null ? '' : o.note).trim().slice(0, 60),
      shopId: String(o.shopId || '').slice(0, 40),
      shop: String(o.shop || '').slice(0, 40),
      status: 'open', by: 'me', ts: Date.now(), doneAt: 0, ref: '', reply: ''
    };
  };
  /* 卡上「是什么」的一句话：聊天列表、引用、导出、通知都取这一处，别各写一份。 */
  XZ.wishWhatOf = function (w) {
    if (!w) return '';
    var names = (w.items || []).map(function (x) { return x && x.name; }).filter(Boolean);
    if (names.length > 1) return names[0] + ' 等 ' + names.length + ' 样';
    if (names.length) return names[0];
    return w.shop || (w.form === 'shop' ? '一家店' : '一件东西');
  };
  /* 落进 m.text 的那一句（导出/复制/引用读它）。 */
  XZ.wishTextOf = function (w) {
    return w ? ((w.ask ? '想让你给我买 · ' : '给你看看 · ') + XZ.wishWhatOf(w)) : '';
  };
  XZ.wishOf = function (m) {
    var w = m && m.kind === 'wish' ? m.wish : null;
    return (w && typeof w === 'object' && !Array.isArray(w)) ? w : null;
  };
  /* 落一张卡。opts.by='ta' ＝ TA 发的心愿卡（不惊动回复链）。 */
  XZ.wishSend = function (cid, raw, opts) {
    opts = opts || {};
    var wantDomain = raw && raw.domain === 'takeout' ? 'takeout' : 'gift';
    if (XZ.featOn && !XZ.featOn(wantDomain)) return null;
    var w = XZ.wishBuild(raw);
    if (!w) return null;
    cid = cid || XZ.contactId();
    if (opts.by === 'ta') w.by = 'ta';
    var m = XZ.push(opts.by === 'ta' ? 'ta' : 'me', XZ.wishTextOf(w), { kind: 'wish', wish: w }, cid);
    XZ.touch();
    /* 求购是「直接问一句」，不走 3 分钟节流：一天本来就只准问三次，
       刚分享过一件也别让这张卡干等（等就要等到 sweep 的 10 分钟）。 */
    if (!opts.silent && opts.by !== 'ta') XZ.wishNudge(cid, m, !!w.ask);
    return m;
  };
  /* 橱窗/求购落进聊天后，借现成的回复链让 TA 看见并开口——不新开钟。
     连着发几张只回一轮（WISH_NUDGE_MS），否则一次挑五件就是五段回话；
     force（求购档）跳过节流，照旧记下时刻。 */
  XZ.wishNudge = function (cid, m, force) {
    if (!cid || !m) return false;
    var root = XZ.data.wishNudgeAt;
    if (!root || typeof root !== 'object' || Array.isArray(root)) root = XZ.data.wishNudgeAt = {};
    var now = Date.now(), last = Number(root[cid]) || 0;
    if (!force && last && now - last < XZ.WISH_NUDGE_MS) return false;
    root[cid] = now;
    if (XZ.cxReply) { try { XZ.cxReply({ cid: cid, trigger: m }); } catch (e) {} }
    return true;
  };
  /* ---------- 求购：TA 怎么应、我怎么应（2026-12-04） ----------
     用户口径：只按概率，余额为负也照买。所以这里**没有余额门槛**，
     只有一枚 85% 的爽快度；应下之后钱从该出的人账上扣，扣成负数照旧。
     两支回答共用一张卡：
       · TA 应我的（wishAnswer）——在正常回复轮里开一次口，不另开钟；
       · 我应 TA 的（wishBuyTa / wishDeclineTa）——用户亲手点，立刻落。
     应下生成的那张礼物卡/小票才是「真东西」；原心愿卡只改状态与 ref。 */
  XZ.WISH_ASK_PCT = 85;
  /* 一天问三次、隔一小时再问：不是怕 TA 烦，是怕余额被刷成负几十万。
     超了不藏钮，点了 toast 说清（见 wishAskLeft/Wait）。 */
  XZ.WISH_ASK_DAILY = 3;
  XZ.WISH_ASK_COOL = 60 * 60 * 1000;
  /* 回复轮丢了（刷新/进程被杀）时，进聊天页补一次：卡放太久就不再等下一句。 */
  XZ.WISH_LATE_MS = 10 * 60 * 1000;
  /* TA 主动问我的概率（分别挂在两支现成的掷签里，不新开钟）。 */
  XZ.WISH_TA_GIFT_PCT = 25;
  XZ.WISH_TA_WM_PCT = 20;
  /* TA 主动发一张橱窗给你看（不花钱、不要回应）。 */
  XZ.WISH_TA_SHARE_PCT = 18;
  /* 这一对概率由用户在「回复设置 → 主动」里调（2026-12-04 用户：「这个概率可以在设置里
     由用户自己调整」）。含义写清楚：**在他本来会送礼 / 点外卖的那一拍里**，
     有多大概率改成「只发一张卡」或「开口要一次」——不是另一条钟。
     存 settings.byCid[cid].wishTaPct（跟 giftAutoCfg/takeoutAutoCfg 同一层），
     缺键＝用上面两个出厂值；0 就是从不（两道都写 0，这一位就不会再发卡）。 */
  XZ.wishTaCfg = function (cid) {
    cid = cid || XZ.contactId();
    var raw = XZ.settingsOf(cid).wishTaPct;
    raw = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {};
    function num(v, d) {
      var n = Math.round(Number(v));
      return isFinite(n) ? Math.max(0, Math.min(100, n)) : d;
    }
    var c = { share: num(raw.share, XZ.WISH_TA_SHARE_PCT), ask: num(raw.ask, XZ.WISH_TA_GIFT_PCT) };
    XZ.settingPatch(cid, 'wishTaPct', c);
    return XZ.settingsOf(cid).wishTaPct;
  };
  XZ.wishTaSet = function (cid, patch) {
    cid = cid || XZ.contactId();
    var c = XZ.wishTaCfg(cid);
    if (!patch || typeof patch !== 'object') return c;
    function clamp(v) { var n = Math.round(Number(v)); return isFinite(n) ? Math.max(0, Math.min(100, n)) : 0; }
    if (patch.share !== undefined) c.share = clamp(patch.share);
    if (patch.ask !== undefined) c.ask = clamp(patch.ask);
    XZ.touch();
    return c;
  };
  XZ.WISH_SAY = {
    yesShop: ['好，我给你买。', '买，挑好了。', '行，这就下单。', '这件我记下了，给你买。', '别挑了，就它。'],
    yesWm: ['点好了，到了叫我。', '这一顿我请。', '行，给你点一份。', '已经下单了，等着吧。'],
    no: ['这个月先攒着，下个月给你买。', '这件先记着，等发薪。', '这次先不买啦，换个便宜点的？', '我看看，过两天再说。'],
    taNo: ['好，那我先记着。', '嗯，这次先不麻烦你。', '行，我自己留着也一样。']
  };
  function wishPick(pool) {
    if (!pool || !pool.length) return '';
    return pool[Math.floor(Math.random() * pool.length)];
  }
  /* 我问 TA 的额度（按人一本；缺键＝今天还没问过）。 */
  XZ.wishAskState = function (cid) {
    var root = XZ.data.wishAsk;
    if (!root || typeof root !== 'object' || Array.isArray(root)) root = XZ.data.wishAsk = {};
    var day = new Date().toDateString(), rec = root[cid];
    if (!rec || typeof rec !== 'object' || Array.isArray(rec) || rec.d !== day) rec = { d: day, n: 0, at: 0 };
    root[cid] = rec;
    return rec;
  };
  XZ.wishAskLeft = function (cid) {
    var r = XZ.wishAskState(cid);
    return Math.max(0, XZ.WISH_ASK_DAILY - (Math.floor(Number(r.n)) || 0));
  };
  XZ.wishAskWait = function (cid) {
    var r = XZ.wishAskState(cid), at = Number(r.at) || 0;
    return at ? Math.max(0, at + XZ.WISH_ASK_COOL - Date.now()) : 0;
  };
  XZ.wishAskUse = function (cid) {
    var r = XZ.wishAskState(cid);
    r.n = (Math.floor(Number(r.n)) || 0) + 1;
    r.at = Date.now();
    XZ.touch();
    return r;
  };
  /* 我刚发出去、还在等回应的那张求购卡（有就取最早的一张）。 */
  XZ.wishOpenOf = function (cid) {
    var msgs = XZ.chat(cid).msgs || [];
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i], w = XZ.wishOf(m);
      if (w && w.ask && w.status === 'open' && m.from === 'me') return m;
    }
    return null;
  };
  /* TA 应下这张（价格不看余额，钱扣成负数也照买——用户口径）。 */
  function wishTaAccept(cid, m, w) {
    var it = (w.items && w.items[0]) || {};
    var line = '';
    if (w.domain === 'takeout') {
      var lines = (w.items || []).map(function (x) { return { id: x.id, qty: x.qty || 1, spec: x.spec, extra: 0 }; });
      var o = XZ.takeoutAutoOrder(cid, {
        shopId: w.shopId, lines: lines,
        note: w.note || '给你点的，趁热。'
      });
      if (!o) return null;
      var last = (XZ.chat(cid).msgs || []).slice(-1)[0];
      w.ref = last ? last.id : '';
      w.reply = wishPick(XZ.WISH_SAY.yesWm);
      line = w.reply;
      /* 小票先落、这句后落：先看见「给你点了什么」，再听见「到了叫我」。 */
      XZ.notifyTa(cid, XZ.push('ta', line, null, cid));
    } else {
      var e = XZ.giftAdd(cid, 'in', it.name || '礼物', it.emoji || '🎁',
        it.wish || '给你买的', w.fen || 0);
      XZ.rpWalletAdd('ta', -(w.fen || 0), cid);
      var wp = {
        id: it.id || '', cat: it.cat || '', imgRef: it.imgRef || '', lid: e.id,
        name: it.name || '礼物', emoji: it.emoji || '🎁', fen: w.fen || 0,
        wish: w.note || it.wish || '给你买的', ts: Date.now(), status: 'pending', reps: [], wrap: 1
      };
      /* 应下的求购也是 TA 送的一件，同一条拒收小戏的掷签（出卡这一拍，只掷一次）。 */
      if (giftNoRoll(cid)) wp.no = { n: 0 };
      var gm = XZ.push('ta', wishPick(XZ.WISH_SAY.yesShop), {
        kind: 'gift',
        gift: wp
      }, cid);
      w.ref = gm.id;
      w.reply = gm.text;
      line = gm.text;
      XZ.notifyTa(cid, gm);
      if (XZ.sceneSay) XZ.sceneSay('gift', cid, { dir: 'send', delay: 900 + Math.floor(Math.random() * 1200) });
    }
    w.status = 'accepted';
    w.doneAt = Date.now();
    return line;
  }
  /* TA 回答我的求购。返回要说出口的那句（回复轮拿它落账/通知）；没声音返回 ''。 */
  XZ.wishAnswer = function (cid, m) {
    var w = XZ.wishOf(m);
    if (!w || !w.ask || w.status !== 'open' || m.from !== 'me') return '';
    /* 功能开关收了对应那一枚，衍生的动作也要停（PERM_FEAT 那套只盯着自动档，
       这里是用户亲手发的求购，单独认 featOn）。 */
    if (!XZ.featOn(w.domain === 'takeout' ? 'takeout' : 'gift')) return '';
    if (Math.random() * 100 < XZ.WISH_ASK_PCT) {
      var ok = wishTaAccept(cid, m, w);
      if (ok) { XZ.touch(); return ok; }
    }
    w.status = 'declined';
    w.doneAt = Date.now();
    w.reply = wishPick(XZ.WISH_SAY.no);
    var dm = XZ.push('ta', w.reply, null, cid);
    XZ.notifyTa(cid, dm);
    XZ.touch();
    return w.reply;
  };
  /* TA 应下后补一句留言（拒了就不补）；礼物卡那条的回执由 reply 轮带，
     这里只做「不在聊天页也能看到」的那一下。 */

  /* 我应 TA 的（用户亲手点）：钱从我的账上扣，负了照买。 */
  XZ.wishBuyTa = function (cid, mid) {
    var c = XZ.chat(cid), m = null;
    (c.msgs || []).forEach(function (x) { if (x && x.id === mid) m = x; });
    var w = XZ.wishOf(m);
    if (!w || !w.ask || m.from !== 'ta') return false;
    if (XZ.featOn && !XZ.featOn(w.domain === 'takeout' ? 'takeout' : 'gift')) return false;
    if (w.status !== 'open' && w.status !== 'declined') return false;
    var it = (w.items && w.items[0]) || {};
    if (w.domain === 'takeout') {
      var lines = (w.items || []).map(function (x) { return { id: x.id, qty: x.qty || 1, spec: x.spec, extra: 0 }; });
      var o = XZ.takeoutAutoOrder(cid, {
        shopId: w.shopId, lines: lines, to: 'ta', by: 'me', pay: 'me',
        note: w.note || '给你点的，趁热。'
      });
      if (!o) { XZ.toast && XZ.toast('这家店这会儿点不了，换一样？'); return false; }
      var last = (XZ.chat(cid).msgs || []).slice(-1)[0];
      w.ref = last ? last.id : '';
    } else {
      var e = XZ.giftAdd(cid, 'out', it.name || '礼物', it.emoji || '🎁',
        it.wish || '给你买的', w.fen || 0);
      XZ.rpWalletAdd('my', -(w.fen || 0), cid);
      var gm = XZ.push('me', wishPick(XZ.WISH_SAY.yesShop), {
        kind: 'gift',
        gift: {
          id: it.id || '', cat: it.cat || '', imgRef: it.imgRef || '', lid: e.id,
          name: it.name || '礼物', emoji: it.emoji || '🎁', fen: w.fen || 0,
          wish: w.note || it.wish || '给你买的', ts: Date.now(), status: 'pending', reps: []
        }
      }, cid);
      w.ref = gm.id;
      setTimeout(function () { if (XZ.giftRespond) XZ.giftRespond(cid, gm.id); }, 3000 + Math.floor(Math.random() * 5000));
    }
    w.status = 'accepted';
    w.doneAt = Date.now();
    XZ.touch();
    return true;
  };
  XZ.wishDeclineTa = function (cid, mid) {
    var c = XZ.chat(cid), m = null;
    (c.msgs || []).forEach(function (x) { if (x && x.id === mid) m = x; });
    var w = XZ.wishOf(m);
    if (!w || !w.ask || m.from !== 'ta' || w.status !== 'open') return false;
    if (XZ.featOn && !XZ.featOn(w.domain === 'takeout' ? 'takeout' : 'gift')) return false;
    w.status = 'declined';
    w.doneAt = Date.now();
    /* 我拒的是「这次」，不是「这件」：卡上「买给他」还在，想改主意随时点。 */
    w.reply = wishPick(XZ.WISH_SAY.taNo);
    XZ.push('ta', w.reply, null, cid);
    XZ.touch();
    return true;
  };
  /* 快捷购买并赠送（2026-12-26 用户口径：「联系人在聊天里发送给我看的礼物，长按以后
     可以有快捷购买并赠送的功能」）：TA 发来的「给你看看」橱窗卡（ask=0）本来没有按钮，
     长按菜单里给一键「买下送TA」——照卡上那件/那单直接买下，钱从我的账上扣
     （可透支，与 wishBuyTa / sendGift 同一条口径），落一张我送 TA 的礼物卡或外卖单，
     原卡只记 ref/doneAt，不改 ask/status 语义（橱窗卡不走进「应下/婉拒」那套状态机）。
     求购卡（ask=1）照旧转给 wishBuyTa，两边共用同一份扣钱与落卡口径。 */
  XZ.wishQuickGift = function (cid, mid) {
    cid = cid || XZ.contactId();
    var c = XZ.chat(cid), m = null;
    (c.msgs || []).forEach(function (x) { if (x && x.id === mid) m = x; });
    var w = XZ.wishOf(m);
    if (!w || m.from !== 'ta') return false;
    if (w.ask) return XZ.wishBuyTa(cid, mid);
    var items = Array.isArray(w.items) ? w.items : [];
    if (!items.length) return false;            /* 整店档没有具体东西，买不了 */
    var domain = w.domain === 'takeout' ? 'takeout' : 'gift';
    if (XZ.featOn && !XZ.featOn(domain)) return false;
    if (w.domain === 'takeout') {
      var lines = items.map(function (x) {
        return { id: x.id, qty: x.qty || 1, spec: x.spec, extra: 0 };
      });
      var o = XZ.takeoutAutoOrder(cid, {
        shopId: w.shopId, lines: lines, to: 'ta', by: 'me', pay: 'me',
        note: w.note || '给你点的，趁热。'
      });
      if (!o) return false;
      var last = (XZ.chat(cid).msgs || []).slice(-1)[0];
      w.ref = last ? last.id : '';
      w.doneAt = Date.now();
      XZ.touch();
      return true;
    }
    var it = items[0] || {};
    var total = Math.round(Number(w.fen) || 0);
    if (!total) {
      total = items.reduce(function (s, x) {
        return s + Math.round(Number(x && x.fen) || 0) * Math.max(1, Math.round((x && x.qty) || 1));
      }, 0);
    }
    var name = items.length > 1 ? XZ.wishWhatOf(w) : (it.name || '礼物');
    var wish = w.note || it.wish || '给你买的';
    XZ.rpWalletAdd('my', -total, cid);
    var e = XZ.giftAdd(cid, 'out', name, it.emoji || '🎁', wish, total);
    var gm = XZ.push('me', wishPick(XZ.WISH_SAY.yesShop), {
      kind: 'gift',
      gift: {
        id: it.id || '', cat: it.cat || '', imgRef: it.imgRef || '', lid: e.id,
        name: name, emoji: it.emoji || '🎁', fen: total, wish: wish,
        ts: Date.now(), status: 'pending', reps: []
      }
    }, cid);
    w.ref = gm.id;
    w.doneAt = Date.now();
    XZ.touch();
    setTimeout(function () { if (XZ.giftRespond) XZ.giftRespond(cid, gm.id); }, 3000 + Math.floor(Math.random() * 5000));
    return true;
  };

  /* TA 主动问我要（挂进两支现成的掷签，不新开钟）：一天最多一张。 */
  /* TA 那一侧的取料：商场一件 / 外卖一道菜，偶尔一整家店。
     ask 只影响备注与整店概率——「给你看看」和「想让你给我买」共用同一套货。 */
  function wishTaPayload(domain, ask, shopPct) {
    if (domain === 'takeout') {
      var shops = XZ.takeoutShops();
      var shop = shops[Math.floor(Math.random() * shops.length)];
      if (!shop) return null;
      if (Math.random() * 100 < (shopPct || 0)) {
        return {
          domain: 'takeout', form: 'shop', ask: ask ? 1 : 0, shopId: shop.id, shop: shop.name,
          note: ask
            ? wishPick(['这家我想吃好久了。', '今天想吃这家。', '你请我吃这家吧。'])
            : wishPick(['这家你应该会喜欢。', '路过看见的，改天一起吃。', '看这家的菜单，想起你。'])
        };
      }
      if (!shop.items || !shop.items.length) return null;
      var picks = [], used = {};
      var lead = shop.items.filter(function (x) { return x.tag === '招牌'; })[0] || shop.items[0];
      picks.push(lead);
      used[lead.id] = 1;
      var rest = shop.items.filter(function (x) { return !used[x.id]; });
      /* 只发看看＝就这一道（多一道就成「一单」了）；求购才允许再搭一样。 */
      if (ask && rest.length && Math.random() < 0.6) picks.push(rest[Math.floor(Math.random() * rest.length)]);
      return {
        domain: 'takeout', ask: ask ? 1 : 0, shopId: shop.id, shop: shop.name,
        items: picks.map(function (x) { return XZ.wishDishItem(x, 1, '', 0); }),
        note: ask
          ? wishPick(['想吃这个了。', '这家我想吃好久了。', '今天不想动，想吃这个。'])
          : wishPick(['这个看着不错。', '你上次说想吃来着。', '今天刷到这家，想起你。'])
      };
    }
    var gifts = XZ.allGifts ? XZ.allGifts() : (XZ.GIFTS || []);
    if (!gifts.length) return null;
    var g = gifts[Math.floor(Math.random() * gifts.length)];
    return {
      domain: 'shop', ask: ask ? 1 : 0,
      items: [XZ.wishGoodItem(g, 1)],
      note: ask
        ? wishPick(['看上这个了。', '这个想要很久了。', '陪我看一眼这个。'])
        : wishPick(['看到这个就想起你。', '这个你会喜欢吧。', '顺手发给你看看。'])
    };
  }
  /* TA 主动那一本的额度：问（n）与只发看看（sh）各一天一次。
     形状写在一处，读的时候缺哪格按 0 算——老档没有 sh 也不会当成「今天发过了」。 */
  function wishTaBucket(cid) {
    var root = XZ.data.wishTaAsk;
    if (!root || typeof root !== 'object' || Array.isArray(root)) root = XZ.data.wishTaAsk = {};
    var day = new Date().toDateString(), rec = root[cid];
    if (!rec || typeof rec !== 'object' || Array.isArray(rec) || rec.d !== day) rec = { d: day, n: 0, sh: 0 };
    if (typeof rec.n !== 'number' || !isFinite(rec.n)) rec.n = 0;
    if (typeof rec.sh !== 'number' || !isFinite(rec.sh)) rec.sh = 0;
    root[cid] = rec;
    return rec;
  }
  function wishTaCan(cid, domain) {
    if (!cid || XZ.isGroup(cid)) return false;
    if (XZ.nightOn && XZ.nightOn()) return false;
    return !!XZ.featOn(domain === 'takeout' ? 'takeout' : 'gift');
  }
  function wishTaPush(cid, payload, delay) {
    var w = XZ.wishBuild(payload);
    if (!w) return null;
    w.by = 'ta';
    var text = XZ.wishTextOf(w);
    /* delay（毫秒）＝落得晚一点。用在「用户刚发完一句」那条线上：
       2.5 秒后 TA 可能正在说那一批话，卡当场插进去会截断回话的节奏
       （礼物卡那条路本来就有 1.5~4 秒延迟，这里对齐它）。 */
    if (delay > 0) {
      var id = XZ.uid('m');
      setTimeout(function () {
        if (!XZ.contact || !XZ.contact(cid)) return;
        var mm = XZ.push('ta', text, { id: id, kind: 'wish', wish: w }, cid);
        XZ.notifyTa(cid, mm);
      }, delay);
      return { id: id, pending: true, wish: w, text: text };
    }
    var m = XZ.push('ta', text, { kind: 'wish', wish: w }, cid);
    XZ.touch();
    XZ.notifyTa(cid, m);
    return m;
  }
  /* TA 求我买（一天 1 张）。挂进 giftAutoTry / takeoutAutoTick，不新开钟。 */
  XZ.wishTaTry = function (cid, domain, pct, delay) {
    cid = cid || XZ.contactId();
    if (!wishTaCan(cid, domain)) return null;
    var rec = wishTaBucket(cid);
    if (rec.n >= 1) return null;
    if (Math.random() * 100 >= (pct == null ? XZ.wishTaCfg(cid).ask : pct)) return null;
    var payload = wishTaPayload(domain, 1, domain === 'takeout' ? 30 : 0);
    if (!payload) return null;
    var m = wishTaPush(cid, payload, delay);
    if (!m) return null;
    rec.n++;
    XZ.touch();
    return m;
  };
  /* TA 主动「给你看看」（一天 1 张）：不花钱、不要回应，就是顺手发一张橱窗。
     与求购分开计数——一天里可以先发看看、再问一次，但各只有一次。 */
  XZ.wishTaShare = function (cid, domain, pct, delay) {
    cid = cid || XZ.contactId();
    if (!wishTaCan(cid, domain)) return null;
    var rec = wishTaBucket(cid);
    if (rec.sh >= 1) return null;
    if (Math.random() * 100 >= (pct == null ? XZ.wishTaCfg(cid).share : pct)) return null;
    var payload = wishTaPayload(domain, 0, domain === 'takeout' ? 40 : 0);
    if (!payload) return null;
    var m = wishTaPush(cid, payload, delay);
    if (!m) return null;
    rec.sh++;
    XZ.touch();
    return m;
  };

  /* 过期清扫（仿 rpSweep）：进聊天页/开面板时跑一遍，不做常驻钟。
     ① 超过 24 小时没人应 → 收成「没回音」，钱一分没动；
     ② 回复轮丢了（刷新/被杀）导致 10 分钟还没人应的，这里补一次回答——
        否则那张卡会一直挂在「等你回应」。10 分钟是底座：刚发出去的还等回复轮。 */
  XZ.wishSweep = function () {
    var now = Date.now(), changed = false;
    var chats = XZ.data.chats || {};
    Object.keys(chats).forEach(function (cid) {
      var todo = [];
      ((chats[cid] && chats[cid].msgs) || []).forEach(function (m) {
        var w = XZ.wishOf(m);
        if (!w || w.status !== 'open') return;
        if (!w.ts || now - w.ts < XZ.WISH_TTL) {
          if (w.ask && m.from === 'me' && w.ts && now - w.ts > XZ.WISH_LATE_MS) todo.push(m);
          return;
        }
        w.status = 'expired';
        w.doneAt = now;
        changed = true;
      });
      todo.forEach(function (m) { if (XZ.wishAnswer(cid, m)) changed = true; });
    });
    return changed;
  };

  /* TA 自动送礼（2026-11-28，照 mochi 心意集市）：
     用户发消息后独立掷一次，默认 5%、每天最多 3 件；不是对我送礼的回赠。
     夜里与群聊不触发，钱从 TA 自己的余额扣，不够也照送。 */
  XZ.giftAutoCfg = function (cid) {
    var a = XZ.settingsOf(cid).giftAutoCfg;
    a = (a && typeof a === 'object' && !Array.isArray(a)) ? a : {};
    var pct = Math.round(Number(a.pct));
    var daily = Math.round(Number(a.daily));
    var noPct = Math.round(Number(a.noPct));
    var noRounds = Math.round(Number(a.noRounds));
    var cardPct = Math.round(Number(a.cardPct));
    var wrapPct = Math.round(Number(a.wrapPct));
    var c = {
      pct: isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 5,
      daily: isFinite(daily) ? Math.max(0, Math.min(999, daily)) : 10,
      /* 拒收的小戏（2026-12-05 用户口径）：noPct＝这张 TA 送的礼物卡带不带「拒收」
         （0＝从不，默认 45）；noRounds＝哄几回就替你收下（1~4，默认 3）。
         ⚠ 这两格必须跟 pct/daily 一起夹取并返回：设置面板是
         `XZ.giftAutoCfg()[k] = v` 改完 save，漏掉就会被 settingPatch 抹回默认。 */
      noPct: isFinite(noPct) ? Math.max(0, Math.min(100, noPct)) : 45,
      noRounds: isFinite(noRounds) ? Math.max(1, Math.min(4, noRounds)) : 3,
      /* 收礼后留言用字卡的概率（2026-12-06 用户口径）：两个方向共用一格，
         0＝全用预设话术，默认 40。同样必须夹取并返回，理由同上。 */
      cardPct: isFinite(cardPct) ? Math.max(0, Math.min(100, cardPct)) : 40,
      /* 出卡时包成礼物 UI 的概率（2026-12-26 用户口径）：默认 75，0＝总是直接送礼物卡，
         100＝总是包；同样必须夹取并返回，理由同上。 */
      wrapPct: isFinite(wrapPct) ? Math.max(0, Math.min(100, wrapPct)) : 75
    };
    XZ.settingPatch(cid, 'giftAutoCfg', c);
    return XZ.settingsOf(cid).giftAutoCfg;
  };
  /* ---------- 常驻心愿册（2026-12-24） ----------
     与「心愿卡/橱窗卡」不同：那是一次性的聊天卡，这是一直放在商场里的一本清单。
     我随手写下想收到的东西，TA 在 giftAutoTry 的心跳里按概率挑一件悄悄买下，
     落一张真礼物卡（带 wrap:1 纸包），册子里标 doneAt。 */
  XZ.WISH_LIST_MAX = 30;
  XZ.wishListOf = function (cid) {
    cid = cid || XZ.contactId();
    var root = XZ.data.wishList || (XZ.data.wishList = {});
    var arr = root[cid];
    if (!Array.isArray(arr)) { root[cid] = []; return []; }
    var clean = [];
    arr.forEach(function (e) {
      if (!e || typeof e !== 'object' || !e.name) return;
      clean.push({
        id: String(e.id || '').slice(0, 60), gid: String(e.gid || '').slice(0, 60),
        name: String(e.name).trim().slice(0, 40),
        emoji: String(e.emoji || '🎁').slice(0, 8),
        fen: isFinite(e.fen) && e.fen >= 0 ? Math.round(e.fen) : 0,
        cat: String(e.cat || '').slice(0, 20),
        wish: String(e.wish || '').slice(0, 60),
        imgRef: (typeof e.imgRef === 'string' && e.imgRef.indexOf(XZ.IDB_PREFIX) === 0) ? e.imgRef : '',
        ts: Number(e.ts) || Date.now(),
        doneAt: Number(e.doneAt) || 0
      });
    });
    if (clean.length !== arr.length) root[cid] = clean;
    return clean;
  };
  XZ.wishListAdd = function (cid, g) {
    cid = cid || XZ.contactId();
    if (!g || !g.name) return null;
    var arr = XZ.wishListOf(cid);
    var key = String(g.id || '') + '|' + String(g.name);
    if (arr.some(function (e) { return !e.doneAt && (String(e.gid || '') + '|' + e.name === key); })) return null;
    if (arr.filter(function (e) { return !e.doneAt; }).length >= XZ.WISH_LIST_MAX) return null;
    var e = {
      id: XZ.uid('wl'), gid: String(g.id || '').slice(0, 60),
      name: String(g.name).trim().slice(0, 40), emoji: String(g.emoji || '🎁').slice(0, 8),
      fen: isFinite(g.fen) && g.fen >= 0 ? Math.round(g.fen) : 0,
      cat: String(g.cat || '').slice(0, 20), wish: String(g.wish || '').slice(0, 60),
      imgRef: (typeof g.imgRef === 'string' && g.imgRef.indexOf(XZ.IDB_PREFIX) === 0) ? g.imgRef : '',
      ts: Date.now(), doneAt: 0
    };
    arr.unshift(e);
    XZ.data.wishList[cid] = arr.slice(0, XZ.WISH_LIST_MAX + 10);
    XZ.touch(); XZ.save();
    return e;
  };
  XZ.wishListDel = function (cid, id) {
    cid = cid || XZ.contactId();
    var arr = XZ.wishListOf(cid), next = arr.filter(function (e) { return e.id !== id || e.doneAt; });
    if (next.length === arr.length) return false;
    XZ.data.wishList[cid] = next; XZ.touch(); XZ.save(); return true;
  };
  XZ.wishListFulfill = function (cid) {
    cid = cid || XZ.contactId();
    if (!cid || XZ.isGroup(cid) || !XZ.permOn('giftAuto', cid)) return null;
    if (XZ.nightOn && XZ.nightOn()) return null;
    var open = XZ.wishListOf(cid).filter(function (e) { return !e.doneAt; });
    if (!open.length) return null;
    var pick = open[Math.floor(Math.random() * open.length)];
    if (XZ.rpWallet(cid).ta < pick.fen) return null;
    var e = XZ.giftAdd(cid, 'in', pick.name, pick.emoji, '你上次提过的那个', pick.fen);
    /* 拆礼物包装（2026-12-26）：按 wrapPct 掷；命中随机配色/底纹/贴纸/丝带，
       同一副样式写进礼物册记录（联系人主页礼物柜留存）+ 聊天卡 payload。 */
    var wrap = XZ.giftWrapMake ? XZ.giftWrapMake(cid) : null;
    if (wrap) { e.wrap = 1; e.wrapStyle = wrap.wrapStyle; }
    XZ.rpWalletAdd('ta', -pick.fen, cid);
    /* wishListOf 读时洗出的是新对象：doneAt 必须写回存档里的那一条，否则刷新后又变回未实现 */
    var raw = XZ.data.wishList[cid] || [];
    for (var i = 0; i < raw.length; i++) {
      if (raw[i] && raw[i].id === pick.id) { raw[i].doneAt = Date.now(); break; }
    }
    XZ.touch(); XZ.save();
    var delay = 1500 + Math.floor(Math.random() * 2000);
    setTimeout(function () {
      if (!XZ.contact(cid)) return;
      var gp = { id: pick.gid || '', cat: pick.cat || '', imgRef: pick.imgRef || '', lid: e.id,
        name: pick.name, emoji: pick.emoji, fen: pick.fen, wish: '你上次提过的那个',
        ts: Date.now(), status: 'pending', reps: [] };
      if (wrap) { gp.wrap = 1; gp.wrapStyle = wrap.wrapStyle; }
      if (giftNoRoll(cid)) gp.no = { n: 0 };
      var gm = XZ.push('ta', XZ.ta('你上次提过的那个，给你买回来了。', cid), { kind: 'gift', gift: gp }, cid);
      XZ.notifyTa(cid, gm);
      XZ.touch();
      if (XZ.sceneSay) XZ.sceneSay('gift', cid, { dir: 'send', delay: 900 + Math.floor(Math.random() * 1200) });
    }, delay);
    return { name: pick.name, delay: delay };
  };

  XZ.giftAutoTry = function (cid) {
    cid = cid || XZ.contactId();
    if (!cid || XZ.isGroup(cid) || !XZ.permOn('giftAuto', cid)) return null;
    if (XZ.nightOn && XZ.nightOn()) return null;
    var cfg = XZ.giftAutoCfg(cid);
    if (cfg.pct <= 0) return null;
    /* 心愿册里写下的东西优先（35%）：TA 悄悄划掉一件，仍占这一天的一份额度 */
    if (Math.random() < 0.35) {
      var fromList = XZ.wishListFulfill(cid);
      if (fromList) {
        var rootList = XZ.data.giftAutoDay || (XZ.data.giftAutoDay = {});
        var dayList = new Date().toDateString(), recList = rootList[cid];
        if (!recList || recList.d !== dayList) recList = { d: dayList, n: 0 };
        recList.n++;
        rootList[cid] = recList;
        XZ.save();
        return { wishList: true, name: fromList.name, delay: fromList.delay, dayN: recList.n };
      }
    }
    var root = XZ.data.giftAutoDay || (XZ.data.giftAutoDay = {});
    var day = new Date().toDateString();
    var rec = root[cid];
    if (!rec || rec.d !== day) rec = { d: day, n: 0 };
    if (cfg.daily > 0 && rec.n >= cfg.daily) return null;
    if (Math.random() * 100 >= cfg.pct) return null;
    /* 偶尔只发一张「给你看看」：不花钱、不要回应，就是顺手分享一件。
       落得晚一点（1.5~3.5 秒），与礼物卡同一条时间线，别插进正在说的那一批。 */
    var wDelay = 1500 + Math.floor(Math.random() * 2000);
    if (XZ.wishTaShare(cid, 'shop', null, wDelay)) {
      root[cid] = rec;
      XZ.save();
      return { shared: true, dayN: rec.n };
    }
    /* 偶尔不直接买，先问一句（25%）：发一张「想要这个」的心愿卡，
       我应下才花我的钱。这一天的那份额度照扣（同一笔预算）。 */
    if (XZ.wishTaTry(cid, 'shop', null, wDelay)) {
      rec.n++;
      root[cid] = rec;
      XZ.save();
      return { asked: true, dayN: rec.n };
    }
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
    /* 拆礼物包装（2026-12-26）：按 wrapPct 掷；命中随机配色/底纹/贴纸/丝带，
       同一副样式写进礼物册记录（联系人主页礼物柜留存）+ 聊天卡 payload；
       没命中就直接送一张没有包装 UI 的礼物卡。 */
    var wrap = XZ.giftWrapMake ? XZ.giftWrapMake(cid) : null;
    if (wrap) { entry.wrap = 1; entry.wrapStyle = wrap.wrapStyle; }
    var delay = 1500 + Math.floor(Math.random() * 2500);
    setTimeout(function () {
      if (!XZ.contact(cid)) return;
      var gp = { id: gift.id, cat: gift.cat || '', imgRef: gift.imgRef || '', lid: entry.id, name: gift.name,
                 emoji: gift.emoji, fen: gift.fen || 0, wish: gift.wish || '心意',
                 ts: Date.now(), status: 'pending', reps: [] };
      if (wrap) { gp.wrap = 1; gp.wrapStyle = wrap.wrapStyle; }
      /* 出卡这一拍才掷「带不带拒收键」：没中就不写 no，这张卡照旧一点就收。 */
      if (giftNoRoll(cid)) gp.no = { n: 0 };
      var gm = XZ.push('ta', XZ.ta('回你一件——' + gift.name + '。', cid), {
        kind: 'gift',
        gift: gp
      }, cid);
      /* 1.5~4 秒后才落：这期间人可能已经离开聊天页（2026-12-01 补提示）。 */
      XZ.notifyTa(cid, gm);
      XZ.touch();
      /* 礼物卡落地后，TA 按场景概率再补一句（红包/礼物/外卖互动回话）。 */
      if (XZ.sceneSay) XZ.sceneSay('gift', cid, { dir: 'send', delay: 900 + Math.floor(Math.random() * 1200) });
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

     2026-12-01（用户再报「apk 无法导出数据，导出数据手机无法下载」）——两处收口：
     ① 整包一次过桥 = 一根几十 MB 的 base64 字符串，老 WebView 上会抛；抛了又被
        下面那个 catch 吞掉、落到 `<a download>`（WebView 里什么都不做）却仍 return true
        ⇒ 界面说「已经落到本机」，文件其实没有。现在改**分片**过桥：
        saveBegin → saveChunk ×N → saveEnd，单片 ~1MB；每一片按 3 字节对齐，
        btoa 出来不带补位，拼起来正好是整段的 base64。
     ② APK 里原生说没写成，就**如实返回 false**（不再假装成功）；原生那边写不进
        「下载」会自动开系统「另存为」，用户挑个位置照样存得下。

     三条入口：
       XZ.download(name, text, mime)      文本（JSON / TXT / CSV），直接存「下载」
       XZ.downloadAs(name, text, mime)    同上，但让用户在系统窗口里自己挑位置（APK）
       XZ.downloadBlob(name, blob)        二进制（图片这类，先读成 base64）
     返回 true 只表示「已经交出去了」，不是「已经看完落盘」。 */
  function nativeSaveOn() {
    return !!(window.XZAndroid && typeof window.XZAndroid.saveFile === 'function');
  }
  /* 新壳（2026-12-01 起）才有分片口；老包只有一次性 saveFile。 */
  function nativeChunkOn() {
    return !!(window.XZAndroid
      && typeof window.XZAndroid.saveBegin === 'function'
      && typeof window.XZAndroid.saveChunk === 'function'
      && typeof window.XZAndroid.saveEnd === 'function');
  }
  /* 文本 → UTF-8 字节 */
  function textBytes(text) {
    var s = String(text == null ? '' : text);
    if (window.TextEncoder) return new TextEncoder().encode(s);
    var bin0 = unescape(encodeURIComponent(s));
    var bytes = new Uint8Array(bin0.length);
    for (var j = 0; j < bin0.length; j++) bytes[j] = bin0.charCodeAt(j);
    return bytes;
  }
  /* 一段字节 → base64：一次 apply 太大（几 MB 的导出）会爆参数上限，按 32KB 切片。 */
  function b64OfBytes(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }
  function b64OfText(text) { return b64OfBytes(textBytes(text)); }
  /* 分片 base64：B64_CHUNK 必须是 3 的倍数，否则每片尾部会补 '='，接起来是坏的。
     768KB × 4/3 = 1MB 出头的单片字符串，过桥稳当。 */
  var B64_CHUNK = 768 * 1024;
  function b64Parts(text) {
    var bytes = textBytes(text), out = [];
    for (var i = 0; i < bytes.length; i += B64_CHUNK) {
      out.push(b64OfBytes(bytes.subarray(i, i + B64_CHUNK)));
    }
    return out;
  }
  function nativeSave(name, mime, b64) {
    if (!nativeSaveOn()) return false;
    try {
      return window.XZAndroid.saveFile(name, mime || 'application/octet-stream', b64) !== false;
    } catch (e) { return false; }
  }
  /* 分片交给原生；任何一环说不成就整份作废（不留半截文件），由调用方说真话。 */
  function nativeStreamSave(name, mime, text) {
    if (!nativeChunkOn()) return false;
    var parts;
    try {
      if (window.XZAndroid.saveBegin(name, mime) === false) return false;
      parts = b64Parts(text);
      if (!parts.length) { window.XZAndroid.saveAbort(); return false; }
      for (var i = 0; i < parts.length; i++) {
        if (window.XZAndroid.saveChunk(parts[i]) === false) {
          try { window.XZAndroid.saveAbort(); } catch (e0) {}
          return false;
        }
      }
      return window.XZAndroid.saveEnd() !== false;
    } catch (e) {
      try { window.XZAndroid.saveAbort(); } catch (e2) {}
      return false;
    }
  }
  /* 浏览器那条：objectURL + <a download>。 */
  function browserSave(name, blob) {
    try {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.parentNode.removeChild(a); }, 400);
      return true;
    } catch (e) { return false; }
  }
  XZ.download = function (name, text, mime) {
    mime = mime || 'application/json';
    if (nativeChunkOn()) return nativeStreamSave(name, mime, text);
    if (nativeSaveOn()) {
      /* 老壳：没有分片口，只能一次性塞；失败就如实 false——
         APK 里 <a download> 什么也不会发生，不能再假装成功。 */
      return nativeSave(name, mime, b64OfText(text));
    }
    return browserSave(name, new Blob([text == null ? '' : text], { type: mime + ';charset=utf-8' }));
  };
  /* 让用户自己挑位置（APK 的系统「另存为」）。浏览器没有这个概念，回落普通下载。 */
  XZ.downloadAs = function (name, text, mime) {
    mime = mime || 'application/json';
    if (window.XZAndroid && typeof window.XZAndroid.saveFileAs === 'function') {
      try { return window.XZAndroid.saveFileAs(name, mime, b64OfText(text)) !== false; }
      catch (e) { return false; }
    }
    return XZ.download(name, text, mime);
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
    return browserSave(name, blob);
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
      (m.pokeWho && XZ.isGroup(cid)) ? XZ.memberName(cid, m.pokeWho) : '',
      m.pokeFmt, m.pokeTpl);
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
    else if (k === 'wish') body = (m.wish && m.wish.ask ? '[想让你买] ' : '[橱窗] ') + XZ.wishWhatOf(m.wish);
    else if (k === 'takeout') body = '[外卖] ' + (m.text || '');
    else if (k === 'ask') body = ((m.ask && m.ask.by === 'ta') ? '[反问] ' : '[提问] ') + (m.text || '');
    else if (k === 'divine') body = '[占卜] ' + (m.text || '');
    /* 擦雾卡（2026-12-05）：擦开了才给出玻璃上那句；没擦开只给「写了一句」，不剧透。 */
    else if (k === 'calm') body = '[擦雾] ' + ((m.calm && m.calm.status === 'done') ? (m.calm.text || '') : (m.text || ''));
    /* 邀请卡（2026-12-05，js/together.js）：TA 邀你一起那张，正文就是他那句邀请。 */
    else if (k === 'invite') body = '[一起] ' + (m.text || '');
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
    var id = cid || (FLOAT && XZ.floatCid) || XZ.data.activeChat || 'c0';
    XZ.data.chats = XZ.data.chats || {};
    if (!XZ.data.chats[id]) XZ.data.chats[id] = { id: id, msgs: [] };
    return XZ.data.chats[id];
  };
  /* APK 以 Activity 生命周期为准（2026-12-02）：系统悬浮聊天窗在部分 ROM 上会
     让 WebView 的 document.hidden 停在 false，消息推过来既不刷小窗也不发通知。
     ⚠ 回落必须是 document.hidden 本身，别再调 pageHidden()——那是自调用，
       浏览器环境会一路递归到栈溢出（回归量具真抓过）。 */
  function pageHidden() {
    if (XZ.native && typeof XZ.native.isForeground === 'function' && XZ.native.available) {
      return !XZ.native.isForeground();
    }
    return typeof document !== 'undefined' && document.hidden;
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
    if (featMsgBlocked(m, cid)) { m.blocked = true; return m; }
    if (from === 'ta' && XZ.isGroup(c.id) && !m.sender) {
      var spk = XZ.pickSpeaker(c.id);
      if (spk) m.sender = spk;
    }
    /* 按时间插回原位（2026-12-16）：绝大多数消息 t=现在，走末尾追加；
       只有带旧 t 补记的消息（中断通话收口等）会插到该去的位置，别把时间轴与日期分隔行搅乱。 */
    var ms = Array.isArray(c.msgs) ? c.msgs : (c.msgs = []);
    var mt = Number(m.t) || 0;
    if (!ms.length || (Number(ms[ms.length - 1] && ms[ms.length - 1].t) || 0) <= mt) {
      ms.push(m);
    } else {
      var pos = ms.length;
      while (pos > 0 && (Number(ms[pos - 1] && ms[pos - 1].t) || 0) > mt) pos--;
      ms.splice(pos, 0, m);
    }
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
    if (from !== 'system' && typeof document !== 'undefined' && pageHidden() && XZ.apkFloatSync) {
      try {
        XZ.apkFloatSync({ cid: c.id, body: XZ.msgPreviewOf ? XZ.msgPreviewOf(m, c.id) : text, cue: from === 'ta' });
      } catch (e) {}
    }
    /* 通话里换档的掷点（2026-12-07）：通话接着时，我发的话 / TA 的话都可能让 TA 顺手翻档。
       在没通话、群、没权限、冷却中、没掷中时 callFlipMaybe 自己全挡掉；翻档落的那条
       系统消息 from='system'，不会从这里再掷一遍。 */
    if ((from === 'me' || from === 'ta') && XZ.callFlipMaybe) {
      try { XZ.callFlipMaybe(c.id, from === 'me' ? 'me' : 'ta'); } catch (e) {}
    }
    /* 爱心/烟花（2026-12-07，js/sparks.js）：TA 的话落库这一拍掷一次概率，
       中了在聊天页撒一把小爱心／放一发烟花（带原因的系统消息，js/sparks.js 自己管）。
       自动那路在 webdriver 里不掷（量具在数消息条数），层不在（没开着这本）也不演。 */
    if (from === 'ta' && XZ.Sparks && XZ.Sparks.onTaMsg) {
      try { XZ.Sparks.onTaMsg(c.id); } catch (e) {}
    }
    /* 装扮/头像昵称池的事件热度（2027-01-01，对齐言字卡 avlibFeed 的唯一投递口）：
       TA 每说一句攒一点（带 src 的主动消息多一档）；群聊不参与、blocked 已在上面早退。 */
    if (from === 'ta' && XZ.decoFeed) {
      try {
        XZ.decoFeed(c.id, m.letter ? XZ.DECO_HEAT_LETTER : (m.src ? XZ.DECO_HEAT_MSG + 2 : XZ.DECO_HEAT_MSG),
          m.letter ? 'letter' : 'msg');
      } catch (e) {}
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

  /* 视图没挂时（浮窗页 / 通知回话 / 进程刚起）落库后的补钟：按这一位设置的
     replyMin~replyMax 算下一轮回复时间，别再用 1.2 秒硬编码——
     用户（Vivo S50 APK）：「语音发送完毕后没有预留回复时间，瞬间随机选一张字卡回复」。
     单聊/群聊都读 settingsOf(cid)；入场骰子与已读不回仍交给 rearm 那一轮照旧掷。 */
  function quickReplyRec(id) {
    var now = Date.now();
    var s = {};
    try { s = XZ.settingsOf ? XZ.settingsOf(id) : ((XZ.data && XZ.data.settings) || {}); } catch (e) { s = {}; }
    var lo = Math.max(1, Math.min(600, Number(s.replyMin) || 1));
    var hi = Math.max(lo, Math.min(600, Number(s.replyMax) || 40));
    var sec = lo + Math.random() * (hi - lo);
    return { at: now + Math.max(600, Math.round(sec * 1000)), dice: true, silent: '', triggerAt: now };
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
    XZ.cxReplySet(id, quickReplyRec(id));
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
    if (k === 'image') return { from: m.from, sender: m.sender || '', text: '[图片]', img: m.media || '', inline: m.inline || '', mid: m.id || '' };
    if (!k || k === 'daily') text = XZ.liveTextOf ? (XZ.liveTextOf(m, cid) || m.text || '') : (m.text || '');
    else if (k === 'voice') text = '[语音]';
    else if (k === 'poke') text = XZ.pokeQuoteText
      ? XZ.pokeQuoteText(m.from, m.text, cid,
        (m.pokeWho && XZ.isGroup(cid)) ? XZ.memberName(cid, m.pokeWho) : '',
        m.pokeFmt, m.pokeTpl)
      : (XZ.pokeSay ? XZ.pokeSay(m.from, m.text, cid,
        (m.pokeWho && XZ.isGroup(cid)) ? XZ.memberName(cid, m.pokeWho) : '',
        m.pokeFmt, m.pokeTpl) : '[拍一拍]');
    else if (k === 'rp') text = '[红包]';
    else if (k === 'gift') text = '[礼物] ' + ((m.gift && m.gift.name) || '礼物');
    else if (k === 'wish') text = (m.wish && m.wish.ask ? '[想让你买] ' : '[橱窗] ') + XZ.wishWhatOf(m.wish);
    else if (k === 'takeout') text = '[外卖] ' + ((m.takeout && m.takeout.shop) || '外卖');
    else if (k === 'ask') text = ((m.ask && m.ask.by === 'ta') ? '[反问] ' : '[提问] ') + (m.text || '');
    else if (k === 'calm') text = '[擦雾] ' + ((m.calm && m.calm.status === 'done') ? (m.calm.text || '') : (m.text || ''));
    else if (k === 'invite') text = '[一起] ' + (m.text || '');
    else text = m.text || '';
    return { from: m.from, sender: m.sender || '', text: String(text || ''), mid: m.id || '' };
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
    var qpk = XZ.pokePickOf ? XZ.pokePickOf() : { a: (XZ.pokePick && XZ.pokePick()) || '', gid: '' };
    var qcfg = XZ.pokeFmtCfg ? XZ.pokeFmtCfg(qpk.gid) : { fmt: 'std', tpl: '' };
    var qextra = { kind: 'poke', pokeFmt: qcfg.fmt };
    if (qcfg.fmt === 'tpl' && qcfg.tpl) qextra.pokeTpl = qcfg.tpl;
    quickPush(id, opId, qpk.a, qextra);
    XZ.touch();
    XZ.cxReplySet(id, quickReplyRec(id));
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
      XZ.cxReplySet(id, quickReplyRec(id));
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
        XZ.cxReplySet(id, quickReplyRec(id));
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
    XZ.cxReplySet(id, quickReplyRec(id));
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
      dlImg: m.dlImg || '',
      dlImgInline: m.dlImgInline || '',
      dur: m.dur || 0,
      imgs: Array.isArray(m.imgs) ? m.imgs : null,
      quote: m.quote || null
    };
    m.kind = 'revoke';
    m.text = '';
    m.media = ''; m.inline = '';
    ['ask', 'divine', 'rp', 'gift', 'giftbox', 'wish', 'takeout', 'plinv', 'quote', 'sticker', 'imgKind', 'dlImg', 'dlImgInline', 'dur', 'letter', 'imgs', 'cardRetracted', 'fwd', 'calm', 'invite'].forEach(function (k) {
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
  /* 消息拿来当「预览 / 小窗气泡 / 字幕条 / 桌面组件 / 搜索正文」的那一行：
     拍一拍在存档里只有**动作原文**（m.text，如「拍了拍你的头」），不带主语；
     直接拿原文当预览，句里的「你」＝用户自己，读出来就成了「联系人拍了我」。
     这里统一按 m.from / cid 现拼回「我 拍了拍 XX」那一句（与聊天页 pokeText 同尺）。 */
  XZ.msgPreviewOf = function (m, cid) {
    if (!m) return '';
    if (m.kind === 'poke') {
      var who = cid || (XZ.contactId ? XZ.contactId() : '') || (XZ.data && XZ.data.activeChat) || '';
      return XZ.pokeSay(m.from, m.text, who,
        (m.pokeWho && XZ.isGroup(who)) ? XZ.memberName(who, m.pokeWho) : '',
        m.pokeFmt, m.pokeTpl);
    }
    var t = XZ.liveTextOf ? (XZ.liveTextOf(m, cid) || '') : '';
    return t || m.text || '';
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
  /* TA 自动发红包的三个旋钮。老档没键＝出厂 4% / 每天 5 次 / 封面 100%。
     coverPct（2026-12-04 用户：「设置联系人随机使用红包封面图片的概率，和默认素白红包的概率」）：
     TA 发红包时按这个概率从 TA 那本封面里随机抽一张，其余概率素纸（不画封面）。
     这一位没有封面时无论多少都只能是素纸——概率只管「有封面可抽」的那一半。 */
  XZ.rpAutoCfg = function (cid) {
    var a = XZ.settingsOf(cid).rpAuto;
    a = (a && typeof a === 'object') ? a : {};
    var noPct = Math.round(Number(a.noPct));
    var noRounds = Math.round(Number(a.noRounds));
    var c = {
      pct: typeof a.pct === 'number' && isFinite(a.pct) ? Math.max(0, Math.min(100, a.pct)) : 4,
      daily: typeof a.daily === 'number' && isFinite(a.daily) ? Math.max(0, a.daily) : 5,
      coverPct: typeof a.coverPct === 'number' && isFinite(a.coverPct) ? Math.max(0, Math.min(100, a.coverPct)) : 100,
      /* 拒收的小戏（2026-12-20 用户口径：红包也要和礼物一样，假装可以拒收）：
         noPct＝TA 发的红包卡带不带「拒收」（0＝从不，默认 45）；
         noRounds＝哄几回就替你收下（1~4，默认 3）。同样夹取并返回，理由同 giftAutoCfg。 */
      noPct: isFinite(noPct) ? Math.max(0, Math.min(100, noPct)) : 45,
      noRounds: isFinite(noRounds) ? Math.max(1, Math.min(4, noRounds)) : 3
    };
    XZ.settingPatch(cid, 'rpAuto', c);
    return XZ.settingsOf(cid).rpAuto;
  };
  /* 这张 TA 发的红包卡要不要带「拒收」小戏（2026-12-20）：
     只在出卡那一拍掷一次，命中就在 rp 载荷里写 no:{n:0}；没命中、概率 0、
     功能开关关了都不写——老卡与老档零迁移（渲染只认 rp.no 在不在）。 */
  XZ.rpNoRoll = function (cid) {
    if (XZ.featOn && !XZ.featOn('rp')) return false;
    var cfg = XZ.rpAutoCfg(cid);
    var pct = Number(cfg && cfg.noPct);
    if (!isFinite(pct) || pct <= 0) return false;
    return Math.random() * 100 < pct;
  };
  /* ---------- 红包的拒收小戏（2026-12-20 用户口径：「红包没有和礼物一样的拒收功能」）----------
     与 giftRefuse 同一套：键永远拒不掉，概率只决定他怎么哄（装没听见 → 加码 →
     赖着），哄够 noRounds 回就替你收下（status 转 received、钱进我的余额）。
     两百元以上的红包不哄，点一下直接收，换一句「退不了」的收尾。 */
  XZ.RP_NO_SAY = {
    deaf: ['……你说什么？我这边没听见。', '红包都发出来了，哪有退的。', '刚才有人说话吗。'],
    more: ['那再搭一件，你就收了吧。', '再添一点小东西，别推了。', '那我再塞点甜头，总行了吧。'],
    cling: ['不收也行，我就放这儿挂着。', '那这枚红包一直挂着，等你点。', '我先替你收着，等你回来点。']
  };
  XZ.RP_NO_END = ['已经替你收下了，去买点喜欢的。', '替你点开了，落到你账上了。', '收好吧，别跟我客气。'];
  XZ.RP_NO_END_PRICE = ['这个红包退不了，封口都压实了。', '别的都好说，这个真不能退。', '退不回去了，收着吧。'];
  XZ.RP_NO_BONUS = [
    { name: '一张小纸条', emoji: '📝' },
    { name: '一颗糖', emoji: '🍬' },
    { name: '一枚贴纸', emoji: '🌙' },
    { name: '一小枝干花', emoji: '🌾' },
    { name: '一点好心情', emoji: '✨' }
  ];
  XZ.rpRefuse = function (cid, mid) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('rp', cid)) return null;
    var c = XZ.chat(cid);
    var m = (c.msgs || []).filter(function (x) { return x && x.id === mid; })[0];
    if (!m || m.kind !== 'rp' || m.from !== 'ta' || !m.rp) return null;
    var p = m.rp;
    if (!p.no) return null;
    if ((p.status || 'pending') !== 'pending') return null;
    var cfg = XZ.rpAutoCfg(cid);
    var fen = Math.round(Number(p.fen) || 0);
    var rounds = fen >= 20000 ? 1 : cfg.noRounds;
    var n = (Math.max(0, Math.round(Number(p.no.n))) || 0) + 1;
    p.no.pend = 0;
    p.no.n = n;
    var say, kind;
    if (n >= rounds) {
      p.status = 'received';
      p.claimedAt = Date.now();
      p.forced = true;
      XZ.rpWalletAdd('my', fen, cid);
      XZ.push('system', '红包到账，余额 +' + XZ.rpFen(fen), null, cid);
      var endPool = fen >= 20000 ? XZ.RP_NO_END_PRICE : XZ.RP_NO_END;
      say = endPool[Math.floor(Math.random() * endPool.length)];
      kind = 'end';
    } else {
      kind = n === 1 ? 'deaf' : (n === 2 ? 'more' : 'cling');
      var pool = XZ.RP_NO_SAY[kind];
      say = pool[Math.floor(Math.random() * pool.length)];
      if (kind === 'more' && !p.bonus) {
        var bn = XZ.RP_NO_BONUS[Math.floor(Math.random() * XZ.RP_NO_BONUS.length)];
        p.bonus = { name: bn.name, emoji: bn.emoji };
      }
    }
    p.reps = p.reps || [];
    p.reps.push({ who: 'ta', text: say, t: Date.now(), no: kind });
    XZ.touch();
    return { round: n, say: say, done: kind === 'end', kind: kind };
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
  /* 拆礼物线索（2026-12-24）：TA 送来的礼物先包成纸包，三条模糊提示从品类与
     名字派生，不剧透名字、不新开存档桶；同一件礼每次算出的三句一致，重画不跳。 */
  XZ.GIFT_CLUE_CAT = {
    日常: ['放在手边正好', '过日子用得上', '收起来不占地方'],
    穿戴: ['出门能带上', '贴身穿的', '搭在身上刚好'],
    香气: ['一打开就闻见', '屋里会软一点', '留着慢慢散'],
    洗护: ['洗漱时用', '带着点温和', '日日都用得上'],
    睡眠: ['夜里陪着你', '躺下才用得上', '软和的一件'],
    照顾: ['不舒服时想起', '放在包里安心', '给你备着的'],
    书房: ['摊在桌上正好', '写字翻书时用', '夹进那一页'],
    数码: ['插上就能用', '放在桌边不吵', '随身带着轻'],
    花草: ['有活的气息', '摆在窗边刚好', '会慢慢长'],
    出门: ['得空一起去', '不赶时间最好', '路上会记得'],
    运动: ['动起来用得上', '轻巧不累赘', '陪你走一段'],
    手作: ['手上慢慢做的', '带着一点笨拙', '只此一件'],
    陪伴: ['不花钱的心意', '就在你身边', '什么都不用回'],
    吃饭: ['趁热才好', '填饱肚子用', '给你留了一份'],
    喝的: ['捧在手里暖', '倒一杯正好', '润润嗓子'],
    茶点: ['配茶正好', '闲着时咬一口', '甜得很轻'],
    水果: ['洗洗就能吃', '汁水足', '挑过才带回来']
  };
  XZ.giftClues = function (g) {
    var cat = (g && g.cat) || '日常';
    var base = XZ.GIFT_CLUE_CAT[cat] || XZ.GIFT_CLUE_CAT.日常;
    var s = String((g && g.name) || '礼物');
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    var touch = ['轻的', '软的', '带点分量', '暖乎乎的', '香香的', '能捧在手心'][Math.abs(h) % 6];
    var when = ['跟今天有点关系', '天冷正合适', '放桌上刚好', '出门带着不累', '夜里也陪得住'][Math.abs(h >> 2) % 5];
    return [touch, when, base[Math.abs(h >> 4) % base.length]];
  };
  /* 礼物包装样式（2026-12-26 用户：「做成礼物，还要有装饰。是随机装饰，设计自由一点，
     让联系人随机装饰，还有随机改变这个礼物ui的颜色。但是也要美观。」）：
     配色／底纹／装饰贴纸／丝带四样随机组合，落在礼物 payload 与礼物册那一条上；
     聊天纸包与联系人主页礼物柜读同一份 wrapStyle，重画不跳。
     wrapPct 走 giftAutoCfg（出厂 75）：命中才包一层拆礼物纸，没命中直接出礼物卡。 */
  XZ.GIFT_WRAP_PALETTES = [
    { bg: '#fff7f5', bg2: '#fce0da', accent: '#e17f92', accent2: '#c25f73', ink: '#533039', soft: '#8a5762' },
    { bg: '#fbf5ec', bg2: '#f0dfc7', accent: '#c08f5d', accent2: '#9c6f40', ink: '#4c3725', soft: '#7f6147' },
    { bg: '#f3f8f1', bg2: '#dfefdb', accent: '#7da888', accent2: '#588368', ink: '#30483a', soft: '#5b7766' },
    { bg: '#f1f7fc', bg2: '#dcecf8', accent: '#6f9fc7', accent2: '#4c7ea8', ink: '#2c4154', soft: '#587287' },
    { bg: '#f7f3fc', bg2: '#e9def7', accent: '#9c80c6', accent2: '#7a5fa2', ink: '#403254', soft: '#6c5a85' },
    { bg: '#fff6ee', bg2: '#ffe3cd', accent: '#ec9968', accent2: '#c97445', ink: '#563624', soft: '#865c44' },
    { bg: '#fff4fa', bg2: '#fadfef', accent: '#de82b3', accent2: '#ba5e8f', ink: '#532f45', soft: '#865671' },
    { bg: '#f1fbf8', bg2: '#d8f2ec', accent: '#64b5a9', accent2: '#3f9084', ink: '#2b4a45', soft: '#56756f' }
  ];
  XZ.GIFT_WRAP_PATS = ['dots', 'stripes', 'plaid', 'grid', 'waves', 'confetti'];
  XZ.GIFT_WRAP_RIBS = ['cross', 'vert', 'diag'];
  XZ.GIFT_WRAP_DECOS = [
    ['🎀', '✨', '🌸', '💌'],
    ['🍓', '🍬', '🌼', '🫧'],
    ['⭐', '🌙', '🎈', '✨'],
    ['🌿', '🍀', '🌼', '🦋'],
    ['🧸', '🍪', '🎀', '💝'],
    ['🎁', '🎊', '✨', '🌟'],
    ['🍊', '🌻', '🍃', '☀️'],
    ['🫧', '🐚', '🌊', '⭐']
  ];
  XZ.giftWrapStyleNorm = function (raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var np = XZ.GIFT_WRAP_PALETTES.length;
    var p = Math.round(Number(raw.p));
    if (!isFinite(p)) return null;
    p = Math.abs(p) % np;
    var pat = XZ.GIFT_WRAP_PATS.indexOf(raw.pat) >= 0 ? raw.pat : '';
    var rib = XZ.GIFT_WRAP_RIBS.indexOf(raw.rib) >= 0 ? raw.rib : '';
    if (!pat || !rib) return null;
    var deco = [];
    if (Array.isArray(raw.deco)) {
      raw.deco.forEach(function (e) {
        if (typeof e === 'string' && e && deco.length < 3 && deco.indexOf(e) < 0) deco.push(e.slice(0, 8));
      });
    }
    if (!deco.length) deco = XZ.GIFT_WRAP_DECOS[p % XZ.GIFT_WRAP_DECOS.length].slice(0, 2);
    return { p: p, pat: pat, rib: rib, deco: deco };
  };
  XZ.giftWrapStyleRoll = function () {
    var p = Math.floor(Math.random() * XZ.GIFT_WRAP_PALETTES.length);
    var pat = XZ.GIFT_WRAP_PATS[Math.floor(Math.random() * XZ.GIFT_WRAP_PATS.length)];
    var rib = XZ.GIFT_WRAP_RIBS[Math.floor(Math.random() * XZ.GIFT_WRAP_RIBS.length)];
    var pool = XZ.GIFT_WRAP_DECOS[Math.floor(Math.random() * XZ.GIFT_WRAP_DECOS.length)].slice();
    var n = 2 + Math.floor(Math.random() * 2);
    var deco = [];
    while (deco.length < n && pool.length) {
      deco.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return { p: p, pat: pat, rib: rib, deco: deco };
  };
  /* 老档 wrap:1 没有 wrapStyle 的礼物：按名字/时间算一副稳定样式，重画不跳。 */
  XZ.giftWrapStyleOf = function (g) {
    var st = XZ.giftWrapStyleNorm(g && g.wrapStyle);
    if (st) return st;
    var seed = String((g && (g.id || g.name || 'gift')) + '|' + (g && (g.name || '')) + '|' + (g && (g.ts || g.t || '')));
    var h = 0;
    for (var i = 0; i < seed.length; i++) h = (h * 33 + seed.charCodeAt(i)) | 0;
    var a = Math.abs(h);
    var p = a % XZ.GIFT_WRAP_PALETTES.length;
    var pat = XZ.GIFT_WRAP_PATS[a % XZ.GIFT_WRAP_PATS.length];
    var rib = XZ.GIFT_WRAP_RIBS[(a >> 3) % XZ.GIFT_WRAP_RIBS.length];
    var pool = XZ.GIFT_WRAP_DECOS[(a >> 5) % XZ.GIFT_WRAP_DECOS.length];
    return { p: p, pat: pat, rib: rib, deco: pool.slice(0, 2) };
  };
  XZ.giftWrapVars = function (st) {
    var pal = XZ.GIFT_WRAP_PALETTES[(st && st.p) || 0] || XZ.GIFT_WRAP_PALETTES[0];
    return '--gw-bg:' + pal.bg + ';--gw-bg2:' + pal.bg2 + ';--gw-accent:' + pal.accent +
      ';--gw-accent2:' + pal.accent2 + ';--gw-ink:' + pal.ink + ';--gw-soft:' + pal.soft;
  };
  XZ.giftWrapCls = function (st) {
    return 'gw-pat-' + ((st && st.pat) || 'dots') + ' gw-rib-' + ((st && st.rib) || 'cross');
  };
  /* 出卡那一拍掷：先看「包成礼物 UI」的概率（wrapPct，出厂 75），
     掷中再摇一副随机装饰配色；没中返回 null（直接送礼物卡，没有包装 UI）。 */
  XZ.giftWrapMake = function (cid) {
    if (XZ.featOn && !XZ.featOn('gift', cid)) return null;
    var cfg = XZ.giftAutoCfg(cid);
    var pct = Math.round(Number(cfg.wrapPct));
    if (!isFinite(pct)) pct = 75;
    pct = Math.max(0, Math.min(100, pct));
    if (pct <= 0) return null;
    if (pct < 100 && Math.random() * 100 >= pct) return null;
    return { wrap: 1, wrapStyle: XZ.giftWrapStyleRoll() };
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
    { id: 'g_fruit_rambutan',   name: '红毛丹',     emoji: '🔴', fen: 1680, cat: '水果', wish: '红毛丹到季了，剥好了一碗给你，核别咽了' },

    /* --- 2026-12-04 商场微场景续补：10 件；不新增分类，不改旧件顺序与价格。
           ⚠ 「口袋里的糖」按穿戴边界（只身上穿的）挪进日常；wish 仍是整句人话。 --- */
    /* 日常 */
    { id: 'g_scene_umbrella2',   name: '多带的一把伞', emoji: '☂️', fen: 680, cat: '日常', wish: '包里还有把伞，忘了带那次就知道了' },
    { id: 'g_scene_pocketsugar', name: '口袋里的糖',   emoji: '🍬', fen: 180, cat: '日常', wish: '外套口袋里放了颗糖，摸到的时候别惊讶' },
    /* 香气 */
    { id: 'g_scene_sundried',    name: '晒过的味道',   emoji: '☀️', fen: 0,   cat: '香气', wish: '被子晒过了，今晚盖着就是那个味' },
    /* 睡眠 */
    { id: 'g_scene_snooze',      name: '闹钟往后十分钟', emoji: '⏰', fen: 0, cat: '睡眠', wish: '明早闹钟我往后拨了十分钟，就十分钟' },
    /* 书房 */
    { id: 'g_scene_ticketinbook', name: '夹在书里的车票', emoji: '🎫', fen: 380, cat: '书房', wish: '上次那张车票，夹在你常翻的那页里了' },
    /* 出门 */
    { id: 'g_scene_lastwalk',    name: '末班车前的散步', emoji: '🚶', fen: 0,   cat: '出门', wish: '赶不上末班车就走回去，我陪你' },
    /* 陪伴 */
    { id: 'g_scene_whofirstsleep', name: '今晚谁先睡', emoji: '😴', fen: 0, cat: '陪伴', wish: '今晚谁先睡着谁就输了，我先陪你撑一会儿' },
    /* 茶点 */
    { id: 'g_scene_halfcookie',  name: '掰开的那半块', emoji: '🍪', fen: 380, cat: '茶点', wish: '饼干掰开，大的半块给你' },
    /* 水果 */
    { id: 'g_scene_watermelonheart', name: '西瓜心那一勺', emoji: '🍉', fen: 880, cat: '水果', wish: '西瓜最中间那勺，我用勺子挖好了放碗里' },
    /* 手作 */
    { id: 'g_scene_doodle',      name: '一张涂鸦',     emoji: '✏️', fen: 0,   cat: '手作', wish: '随手画的，丑归丑，是给你的' },

    /* --- 2026-12-12 冬天续补：36 件，按原 17 类分散收在各类末尾。
           不新增分类，不改前面 576 件的顺序、价格与留言；全是过冬的小东西与整句人话。
           ⚠ 名字/emoji/价格都按已有的生活口径来，别写成节气科普或节日营销。 --- */
    /* 日常 */
    { id: 'g_win_frostwindow',  name: '窗上霜花',     emoji: '❄️', fen: 380,  cat: '日常', wish: '窗上贴了片霜花，屋里暖和，外面正下着雪' },
    { id: 'g_win_snowshovel',   name: '门口小雪铲',   emoji: '🪏', fen: 680,  cat: '日常', wish: '门口积雪我铲过了，你出门踩上去不会滑' },
    { id: 'g_win_snowbrush',    name: '扫雪刷',       emoji: '🧹', fen: 480,  cat: '日常', wish: '车顶那层雪我刷掉了，你出门不用再刮半天' },
    /* 穿戴 */
    { id: 'g_win_downcoat',     name: '羽绒服',       emoji: '🧥', fen: 12800, cat: '穿戴', wish: '今天零下，那件羽绒服给你挂在门口了' },
    { id: 'g_win_snowboots',    name: '雪地靴',       emoji: '🥾', fen: 9800, cat: '穿戴', wish: '鞋底纹深的那种，下雪天穿它，别再踩水坑' },
    { id: 'g_win_fleecepants',  name: '加绒裤',       emoji: '👖', fen: 6800, cat: '穿戴', wish: '给你买了条加绒的，穿在里面不显胖，暖和' },
    { id: 'g_win_snowglove',    name: '防水雪手套',   emoji: '🧤', fen: 3200, cat: '穿戴', wish: '要玩雪就戴这双，湿了抖一抖就干' },
    /* 香气 */
    { id: 'g_win_cinnamonbag',  name: '肉桂香包',     emoji: '🪵', fen: 980,  cat: '香气', wish: '衣柜里挂了个肉桂味的，一开柜门就是冬天' },
    { id: 'g_win_snowafter',    name: '雪后气息',     emoji: '❄️', fen: 2800, cat: '香气', wish: '买了瓶雪后味道的香薰，喷一点，像刚推开门那一下' },
    /* 洗护 */
    { id: 'g_win_bathsalt',     name: '热浴盐',       emoji: '🛁', fen: 1980, cat: '洗护', wish: '天冷泡个热水澡，我给你倒了一勺浴盐' },
    { id: 'g_win_handmask',     name: '冬季护手膜',   emoji: '🖐️', fen: 1280, cat: '洗护', wish: '手裂了就套上敷一会儿，别再拿热水烫' },
    /* 睡眠 */
    { id: 'g_win_duvet',        name: '羽绒被',       emoji: '🪶', fen: 15800, cat: '睡眠', wish: '换成羽绒被了，今晚钻进去应该就不冷了' },
    { id: 'g_win_heatedblanket', name: '电热毯',      emoji: '🔌', fen: 6800, cat: '睡眠', wish: '睡前先把电热毯开着，被窝暖了再关' },
    /* 照顾 */
    { id: 'g_win_chilblain',    name: '冻疮膏',       emoji: '💊', fen: 680,  cat: '照顾', wish: '耳朵和手背冻痒就涂一点，别挠' },
    { id: 'g_win_vitd',         name: '维生素D',      emoji: '🌤️', fen: 1280, cat: '照顾', wish: '冬天太阳少，给你备了一瓶，饭后记得吃' },
    /* 书房 */
    { id: 'g_win_firesidebook', name: '炉边读本',     emoji: '📖', fen: 1680, cat: '书房', wish: '挑了本适合冬天窝着看的，第一页就挺暖' },
    /* 花草 */
    { id: 'g_win_narcissus',    name: '一盆水仙',     emoji: '🌼', fen: 1580, cat: '花草', wish: '养了盆水仙，等它开了花，屋里就有春的意思' },
    { id: 'g_win_poinsettia',   name: '一品红',       emoji: '🌺', fen: 1280, cat: '花草', wish: '花店那盆红得挺好看，搬回来放你桌上了' },
    /* 出门 */
    { id: 'g_win_skiing',       name: '去滑雪',       emoji: '🎿', fen: 12800, cat: '出门', wish: '雪场开了，装备我租好了，周末一起去摔几跤' },
    { id: 'g_win_tearound',     name: '围炉煮茶',     emoji: '🫖', fen: 5800, cat: '出门', wish: '天冷，炉子生上了，位置订好了，一起去烤橘子' },
    { id: 'g_win_icelantern',   name: '看冰灯',       emoji: '🏮', fen: 2800, cat: '出门', wish: '那边冰灯亮了，晚上去看，记得多穿一件' },
    /* 运动 */
    { id: 'g_win_skigoggle',    name: '滑雪镜',       emoji: '🥽', fen: 3200, cat: '运动', wish: '雪地反光晃眼，这副给你戴着，别用墨镜凑合' },
    /* 手作 */
    { id: 'g_win_snowman',      name: '雪人小摆件',   emoji: '⛄', fen: 1280, cat: '手作', wish: '捏了个小雪人放桌上，算我替你堆过一个' },
    { id: 'g_win_snowcard',     name: '手写雪景卡',   emoji: '✉️', fen: 680,  cat: '手作', wish: '画了张雪景卡，字丑，但是写给你的' },
    /* 陪伴 */
    { id: 'g_win_snowhold',     name: '雪地牵手',     emoji: '🤝', fen: 0,    cat: '陪伴', wish: '路滑，今天全程牵着我，别甩开' },
    { id: 'g_win_warmcar',      name: '提前暖车',     emoji: '🚗', fen: 0,    cat: '陪伴', wish: '出门前我先把车暖好了，你上车就是热的' },
    { id: 'g_win_snowball',     name: '打一场雪仗',   emoji: '❄️', fen: 0,    cat: '陪伴', wish: '雪这么厚，别站着看了，下来打一架' },
    /* 吃饭 */
    { id: 'g_win_lambsoup',     name: '羊肉汤',       emoji: '🍲', fen: 3800, cat: '吃饭', wish: '炖了锅羊肉汤，放了白萝卜，给你盛了一大碗' },
    { id: 'g_win_oden',         name: '关东煮',       emoji: '🍢', fen: 2800, cat: '吃饭', wish: '便利店那锅关东煮，给你买了萝卜和蛋，汤也盛了' },
    { id: 'g_win_stewpot',      name: '一锅炖菜',     emoji: '🥘', fen: 4200, cat: '吃饭', wish: '天冷炖了一锅，土豆都炖软了，给你单独装了一份' },
    /* 喝的 */
    { id: 'g_win_mulledwine',   name: '热红酒',       emoji: '🍷', fen: 3200, cat: '喝的', wish: '煮了热红酒，扔了橙子和肉桂，少喝一点' },
    { id: 'g_win_gingermilk',   name: '姜撞奶',       emoji: '🥛', fen: 1200, cat: '喝的', wish: '给你点了碗姜撞奶，趁热喝，胃会舒服' },
    { id: 'g_win_cinnamoncocoa', name: '肉桂热可可',  emoji: '☕', fen: 980,  cat: '喝的', wish: '热可可里撒了点肉桂，给你也冲了一杯，别嫌甜' },
    /* 茶点 */
    { id: 'g_win_frostcookie',  name: '糖霜饼干',     emoji: '🍪', fen: 1280, cat: '茶点', wish: '烤了糖霜饼干，有几个形状歪了，都给你' },
    { id: 'g_win_roastpear',    name: '街边烤梨',     emoji: '🍐', fen: 880,  cat: '茶点', wish: '路口那摊烤梨，给你买了一个，加了枸杞' },
    /* 水果 */
    { id: 'g_win_frozenpear',   name: '冻梨',         emoji: '🍐', fen: 1280, cat: '水果', wish: '东北那种冻梨，化开了再吃，汁水特别多' },
    /* --- 2026-12-24 各类续补：17 个柜台各 8 件，只加不改，柜台与旧件顺序一字未动。
       仍是过日子的小东西与整句人话；不想写短标语，也不收宠物与母婴。 --- */
    /* 吃饭 */
    { id: 'g_more_daoxiao',   name: '刀削面',       emoji: '🍜', fen: 1800, cat: '吃饭', wish: '巷子那家刀削面，宽厚带点嚼劲，给你带了一碗' },
    { id: 'g_more_luosifen',  name: '螺蛳粉',       emoji: '🍜', fen: 2200, cat: '吃饭', wish: '你说想吃螺蛳粉，点了最辣那档，酸笋给得足' },
    { id: 'g_more_shengjian', name: '生煎包',       emoji: '🥟', fen: 1600, cat: '吃饭', wish: '生煎刚出锅，底煎得脆，小心里头汤汁烫嘴' },
    { id: 'g_more_kaoroufan', name: '烤肉拌饭',     emoji: '🍚', fen: 2600, cat: '吃饭', wish: '烤肉拌饭多放了半勺酱，给你单独装了一盒' },
    { id: 'g_more_mixian',    name: '砂锅米线',     emoji: '🍲', fen: 2000, cat: '吃饭', wish: '天冷吃砂锅米线，汤滚着端上桌，给你也点了一锅' },
    { id: 'g_more_shouzhua',  name: '手抓饭',       emoji: '🍚', fen: 3200, cat: '吃饭', wish: '羊肉手抓饭，米粒浸了油香，周末带你去吃' },
    { id: 'g_more_chunjuan',  name: '春卷',         emoji: '🥟', fen: 900,  cat: '吃饭', wish: '炸了几个春卷，外皮脆得掉渣，趁热吃最好' },
    { id: 'g_more_shiguo',    name: '石锅拌饭',     emoji: '🍚', fen: 2800, cat: '吃饭', wish: '石锅拌饭的锅巴最香，那一层我给你留着' },
    /* 喝的 */
    { id: 'g_more_guihualatte', name: '桂花拿铁',   emoji: '☕', fen: 1800, cat: '喝的', wish: '桂花拿铁上新了，奶泡上撒了干桂花，给你点一杯' },
    { id: 'g_more_yangzhi',     name: '杨枝甘露',   emoji: '🥭', fen: 1600, cat: '喝的', wish: '杨枝甘露冰镇过，芒果和西柚都给得足' },
    { id: 'g_more_heibobo',     name: '黑糖波波',   emoji: '🧋', fen: 1200, cat: '喝的', wish: '黑糖珍珠是现煮的，给你点了少冰少糖' },
    { id: 'g_more_taobai',      name: '白桃乌龙',   emoji: '🍵', fen: 1400, cat: '喝的', wish: '白桃乌龙冷泡了一夜，一开盖就是桃香' },
    { id: 'g_more_xianning',    name: '咸柠七',     emoji: '🍋', fen: 900,  cat: '喝的', wish: '咸柠檬压出味再兑汽水，喝一口就清爽了' },
    { id: 'g_more_xingren',     name: '热杏仁茶',   emoji: '🥛', fen: 800,  cat: '喝的', wish: '天冷冲了杯杏仁茶，润润的，给你也留一杯' },
    { id: 'g_more_sangshen',    name: '桑葚汁',     emoji: '🫐', fen: 1200, cat: '喝的', wish: '买了盒桑葚榨了汁，没兑水，颜色深得发亮' },
    { id: 'g_more_molijiaopao', name: '茉莉冷泡茶', emoji: '🫖', fen: 1000, cat: '喝的', wish: '茉莉冷泡茶装了一壶，镇在冰箱里，回来就能倒' },
    /* 茶点 */
    { id: 'g_more_tiramisu',  name: '提拉米苏',     emoji: '🍰', fen: 2800, cat: '茶点', wish: '提拉米苏挖了一块，可可粉没舍得撒太厚' },
    { id: 'g_more_lvbinggun', name: '绿豆冰棍',     emoji: '🍦', fen: 400,  cat: '茶点', wish: '小卖部那种绿豆冰棍，一次买了三根，给你留两根' },
    { id: 'g_more_rousong',   name: '肉松小贝',     emoji: '🍥', fen: 1200, cat: '茶点', wish: '肉松小贝外面裹得满满的，买一盒分你一半' },
    { id: 'g_more_bulei',     name: '焦糖布蕾',     emoji: '🍮', fen: 1600, cat: '茶点', wish: '焦糖布蕾敲开那层脆壳，底下还是温的' },
    { id: 'g_more_migao',     name: '桂花米糕',     emoji: '🍘', fen: 900,  cat: '茶点', wish: '桂花米糕软软的，上面点了几粒干桂花' },
    { id: 'g_more_tangyuan',  name: '黑芝麻汤圆',   emoji: '🍡', fen: 800,  cat: '茶点', wish: '煮了黑芝麻汤圆，皮软，馅流得慢慢的' },
    { id: 'g_more_sikang',    name: '抹茶司康',     emoji: '🍪', fen: 1400, cat: '茶点', wish: '抹茶司康配一点点凝脂奶油，下午茶给你留一份' },
    { id: 'g_more_songbing',  name: '蜂蜜松饼',     emoji: '🥞', fen: 1500, cat: '茶点', wish: '摊了松饼淋上蜂蜜，趁热卷起来吃最好' },
    /* 水果 */
    { id: 'g_more_cherry',    name: '车厘子',       emoji: '🍒', fen: 4800, cat: '水果', wish: '车厘子挑了最深色的那盒，颗颗都硬实' },
    { id: 'g_more_strawberry', name: '奶油草莓',   emoji: '🍓', fen: 2800, cat: '水果', wish: '奶油草莓熟得刚好，洗了一小篮给你留着' },
    { id: 'g_more_bingcheng', name: '冰糖橙',       emoji: '🍊', fen: 1200, cat: '水果', wish: '冰糖橙切了半个，汁水很足，甜得不冲' },
    { id: 'g_more_shijia',    name: '释迦果',       emoji: '🍈', fen: 2600, cat: '水果', wish: '释迦果放软了才好吃，我捂了两天给你留一个' },
    { id: 'g_more_bluebox',   name: '一盒蓝莓',     emoji: '🫐', fen: 2200, cat: '水果', wish: '蓝莓挑了大颗的，洗好装了小盒，拿起来就能吃' },
    { id: 'g_more_pome',      name: '一瓣红石榴',   emoji: '🍎', fen: 1600, cat: '水果', wish: '石榴掰开全是红籽，一瓣一瓣剥给你装满碗' },
    { id: 'g_more_coconutjelly', name: '椰子冻',    emoji: '🥥', fen: 1800, cat: '水果', wish: '椰子冻冰好了，挖一勺全是椰奶的香味' },
    { id: 'g_more_ginseng',   name: '人参果',       emoji: '🍈', fen: 1200, cat: '水果', wish: '人参果切了片，味道淡淡的，配酸奶正好' },
    /* 日常 */
    { id: 'g_more_umbrellacase', name: '折叠伞套',  emoji: '☂️', fen: 600,  cat: '日常', wish: '伞套缝了个小扣，收伞的时候不会滴水' },
    { id: 'g_more_wipesbox',     name: '桌面湿巾盒', emoji: '🧻', fen: 900,  cat: '日常', wish: '桌上放一盒湿巾，吃完东西顺手擦一下' },
    { id: 'g_more_pencilbag',    name: '布艺笔袋',  emoji: '👜', fen: 1200, cat: '日常', wish: '帆布笔袋没收口，钢笔和便签都能塞进去' },
    { id: 'g_more_doormat',      name: '门垫',      emoji: '🧹', fen: 1600, cat: '日常', wish: '进门踩一下把鞋底扫干净，给你门口换了一块' },
    { id: 'g_more_hanger',       name: '一个晾衣架', emoji: '🪝', fen: 700,  cat: '日常', wish: '阳台多装了个晾衣架，你的大衣不用挤' },
    { id: 'g_more_hanky',        name: '手帕',      emoji: '🧻', fen: 500,  cat: '日常', wish: '叠了块棉手帕放包里，比纸巾踏实一点' },
    { id: 'g_more_tray',         name: '归位小托盘', emoji: '📦', fen: 800,  cat: '日常', wish: '玄关放个托盘，钥匙零钱进门就有地方搁' },
    { id: 'g_more_enamelmug',    name: '一只搪瓷缸', emoji: '🥛', fen: 1100, cat: '日常', wish: '搪瓷缸洗得发亮，泡茶喝粥都顺手' },
    /* 睡眠 */
    { id: 'g_more_buckwheat', name: '荞麦枕',       emoji: '🛏️', fen: 2600, cat: '睡眠', wish: '荞麦枕不软塌，脖子落下去刚好托住' },
    { id: 'g_more_darkeyemask', name: '遮光眼罩',   emoji: '😴', fen: 900,  cat: '睡眠', wish: '遮光眼罩鼻梁那道压得轻，翻身也不勒' },
    { id: 'g_more_rainsound', name: '白噪雨声合集', emoji: '🌧️', fen: 0,    cat: '睡眠', wish: '收了段雨声白噪音，睡前点开就不用想别的' },
    { id: 'g_more_cottongown', name: '棉纱睡裙',    emoji: '👘', fen: 3800, cat: '睡眠', wish: '棉纱睡衣洗过一遍就软了，穿着不粘身' },
    { id: 'g_more_bedrug',    name: '床边地毯',     emoji: '🧶', fen: 2200, cat: '睡眠', wish: '下床踩到软地毯，半夜起来脚不会凉' },
    { id: 'g_more_bagcover',  name: '暖水袋绒套',   emoji: '♨️', fen: 800,  cat: '睡眠', wish: '给暖水袋缝了个绒套，抱着不烫也不冰' },
    { id: 'g_more_dimlamp',   name: '一只小夜灯',   emoji: '💡', fen: 1200, cat: '睡眠', wish: '小夜灯调到最暗那档，起夜不用开大灯' },
    { id: 'g_more_stretch',   name: '睡前拉伸十分钟', emoji: '🧘', fen: 0,  cat: '睡眠', wish: '睡前陪你拉伸十分钟，肩颈松下来再躺下' },
    /* 照顾 */
    { id: 'g_more_vc',        name: '维C泡腾片',    emoji: '🍊', fen: 1800, cat: '照顾', wish: '泡腾片丢进水里滋滋响，冲一杯给你补点维C' },
    { id: 'g_more_nosespray', name: '鼻腔喷雾',     emoji: '👃', fen: 1600, cat: '照顾', wish: '换季鼻子干，备了一瓶喷雾，不舒服就喷一下' },
    { id: 'g_more_footpad',   name: '一次性暖足贴', emoji: '🦶', fen: 700,  cat: '照顾', wish: '暖足贴贴在袜底，脚凉的时候最管用' },
    { id: 'g_more_throat',    name: '一包润喉糖',   emoji: '🍬', fen: 600,  cat: '照顾', wish: '润喉糖放在你包侧袋，说话多的时候含一颗' },
    { id: 'g_more_cooling',   name: '退热贴',       emoji: '🧊', fen: 900,  cat: '照顾', wish: '备了几片退热贴，万一半夜发热先敷上' },
    { id: 'g_more_lid',       name: '保温杯盖',     emoji: '🥤', fen: 500,  cat: '照顾', wish: '保温杯的盖子配了个新的，拧上就不漏了' },
    { id: 'g_more_thermo',    name: '一支体温计',   emoji: '🌡️', fen: 1200, cat: '照顾', wish: '换了个读数快的体温计，不用夹半天' },
    { id: 'g_more_dentist',   name: '陪你去看牙',   emoji: '🦷', fen: 0,    cat: '照顾', wish: '挂号陪你去，等的时候我就在门口守着' },
    /* 书房 */
    { id: 'g_more_mechanicalpencil', name: '一支自动铅笔', emoji: '✏️', fen: 800,  cat: '书房', wish: '自动铅笔握着不滑，写久了手指也不酸' },
    { id: 'g_more_clothnote', name: '布面笔记本',   emoji: '📒', fen: 1600, cat: '书房', wish: '布面本子摊得平，写日记不用压着页角' },
    { id: 'g_more_stickies',  name: '一盒彩色便签', emoji: '🗒️', fen: 900,  cat: '书房', wish: '彩色便签分了三层，看到哪页顺手贴一张' },
    { id: 'g_more_brassmark', name: '铜制书签',     emoji: '🔖', fen: 1200, cat: '书房', wish: '铜书签压在读到那一页，合上书也不会折角' },
    { id: 'g_more_deskslot',  name: '桌面收纳格',   emoji: '🗂️', fen: 1800, cat: '书房', wish: '书桌上加了个收纳格，信纸和票据各放一格' },
    { id: 'g_more_coloredpencil', name: '一盒彩铅', emoji: '🖍️', fen: 2200, cat: '书房', wish: '彩铅削好了排一排，随手在页边画两笔' },
    { id: 'g_more_bookcover', name: '皮质书衣',     emoji: '📙', fen: 2800, cat: '书房', wish: '书衣是软皮的，包住旧书边角就不卷了' },
    { id: 'g_more_poemcard',  name: '一张手抄诗笺', emoji: '📝', fen: 0,    cat: '书房', wish: '抄了句你喜欢的话在纸笺上，夹进常翻的那本' },
    /* 花草 */
    { id: 'g_more_rosemary',  name: '一盆迷迭香',   emoji: '🌿', fen: 1600, cat: '花草', wish: '迷迭香剪两枝插在窗台，煎牛排时随手摘' },
    { id: 'g_more_daisy',     name: '白色小雏菊',   emoji: '🌼', fen: 1200, cat: '花草', wish: '小雏菊束了一把，插在玻璃瓶里很安静' },
    { id: 'g_more_pennywort', name: '一盆铜钱草',   emoji: '🪴', fen: 900,  cat: '花草', wish: '铜钱草好养，放窗边浇水就绿回来' },
    { id: 'g_more_glassvase', name: '玻璃花器',     emoji: '🏺', fen: 1800, cat: '花草', wish: '细口玻璃瓶，只插一支花也好看' },
    { id: 'g_more_drybunch',  name: '干燥剂花束',   emoji: '🌾', fen: 1400, cat: '花草', wish: '把开败的花倒挂晾干，颜色就这么留住了' },
    { id: 'g_more_tulipbulb', name: '郁金香种球',   emoji: '🌷', fen: 2000, cat: '花草', wish: '种球埋进土里，等开春一起看它冒芽' },
    { id: 'g_more_floralshear', name: '竹制花剪',   emoji: '✂️', fen: 1100, cat: '花草', wish: '花剪刃口薄，剪花茎不会把管子压扁' },
    { id: 'g_more_ivy',       name: '一盆常春藤',   emoji: '🌱', fen: 1500, cat: '花草', wish: '常春藤挂在书架边，叶子垂下来刚好' },
    /* 出门 */
    { id: 'g_more_flowermarket', name: '逛花市',    emoji: '💐', fen: 0,    cat: '出门', wish: '周末去花市吧，挑一盆你喜欢的带回来' },
    { id: 'g_more_cablecar',  name: '坐缆车',       emoji: '🚡', fen: 2800, cat: '出门', wish: '上山那段缆车留给你，云从脚底下过' },
    { id: 'g_more_sunrise',   name: '看日出',       emoji: '🌅', fen: 0,    cat: '出门', wish: '早起一次去看日出，我把外套多带一件' },
    { id: 'g_more_bookcafe',  name: '逛书店喝咖啡', emoji: '📚', fen: 2200, cat: '出门', wish: '找家带咖啡的书店，一人挑一本坐一下午' },
    { id: 'g_more_oldtown',   name: '夜游古城',     emoji: '🏮', fen: 1800, cat: '出门', wish: '古城晚上灯亮起来，慢慢走不用赶路' },
    { id: 'g_more_slowtrain', name: '坐一趟慢火车', emoji: '🚆', fen: 1600, cat: '出门', wish: '不赶时间的慢车，窗外的田一格一格过去' },
    { id: 'g_more_orangefarm', name: '去摘橘子',    emoji: '🍊', fen: 2400, cat: '出门', wish: '橘园开放了，摘满一篮子拎回来分你一半' },
    { id: 'g_more_fleamarket', name: '逛旧货市场',  emoji: '🧺', fen: 1200, cat: '出门', wish: '旧货摊淘个小物件，回去讲它的来历给你听' },
    /* 运动 */
    { id: 'g_more_band',      name: '弹力带',       emoji: '🎗️', fen: 900,  cat: '运动', wish: '弹力带套在膝盖上，蹲起的时候稳一点' },
    { id: 'g_more_sweatband', name: '吸汗头巾',     emoji: '🧢', fen: 700,  cat: '运动', wish: '吸汗头巾绑在额前，跑步不糊眼睛' },
    { id: 'g_more_dumbbell',  name: '一副哑铃',     emoji: '🏋️', fen: 4800, cat: '运动', wish: '一对小哑铃放床边，睡前练两组也不占地方' },
    { id: 'g_more_yogasocks', name: '防滑地板袜',   emoji: '🧦', fen: 800,  cat: '运动', wish: '袜底带颗粒，踩在地板上不打滑' },
    { id: 'g_more_runbelt',   name: '贴身小腰包',   emoji: '🎒', fen: 1200, cat: '运动', wish: '腰包贴身不晃，钥匙耳机都能塞进去' },
    { id: 'g_more_rope',      name: '跳绳计数手柄', emoji: '🪢', fen: 1100, cat: '运动', wish: '换了带计数的跳绳，比着比着就多跳五十个' },
    { id: 'g_more_sportbottle', name: '刻度水壶',   emoji: '🥤', fen: 1400, cat: '运动', wish: '水壶刻度清楚，一上午喝没喝够一眼知道' },
    { id: 'g_more_walk30',    name: '一起散步半小时', emoji: '🚶', fen: 0,  cat: '运动', wish: '饭后陪你绕小区走半小时，不聊正事也行' },
    /* 手作 */
    { id: 'g_more_paintedmug', name: '手绘陶瓷杯',  emoji: '☕', fen: 3200, cat: '手作', wish: '自己拉的坯，杯沿有点歪，底色按你喜欢的调' },
    { id: 'g_more_feltbear',   name: '羊毛毡小熊',  emoji: '🧸', fen: 2400, cat: '手作', wish: '戳了只小熊，肚子那块故意留得圆一点' },
    { id: 'g_more_soap',       name: '手工香皂',    emoji: '🧼', fen: 1200, cat: '手作', wish: '冷制皂切了一块，晾够了才包起来给你' },
    { id: 'g_more_knitscarf',  name: '编织围巾',    emoji: '🧣', fen: 4800, cat: '手作', wish: '围巾织到最后一排，收针的时候想着你' },
    { id: 'g_more_leafmark',   name: '押花书签',    emoji: '🍂', fen: 900,  cat: '手作', wish: '把那天捡的银杏叶压平，封进书签里' },
    { id: 'g_more_claybowl',   name: '黏土小摆件',  emoji: '🏺', fen: 1400, cat: '手作', wish: '捏了个歪歪的小碗，放桌上盛耳环正好' },
    { id: 'g_more_handenv',    name: '手写信封',    emoji: '✉️', fen: 600,  cat: '手作', wish: '信封边角盖了枚小印，里面留了一页空白' },
    { id: 'g_more_puzzle100',  name: '拼图一百片',  emoji: '🧩', fen: 2200, cat: '手作', wish: '一百片的拼图，周末摊在桌上一起拼' },
    /* 陪伴 */
    { id: 'g_more_entrylight', name: '给你留一盏玄关灯', emoji: '💡', fen: 0, cat: '陪伴', wish: '回来前先把玄关灯开着，进门就是亮的' },
    { id: 'g_more_listen10',   name: '听你吐槽十分钟', emoji: '👂', fen: 0, cat: '陪伴', wish: '今天攒的委屈都倒给我，十分钟不插嘴' },
    { id: 'g_more_waitfood',   name: '陪你等外卖',  emoji: '🍱', fen: 0,    cat: '陪伴', wish: '点完我就陪着等，门铃响了去给你拿' },
    { id: 'g_more_sunquilt',   name: '一起晒被子',  emoji: '☀️', fen: 0,    cat: '陪伴', wish: '趁太阳好，把被子搬出去晒一下午' },
    { id: 'g_more_warmcoat',   name: '给你热一下外套', emoji: '🧥', fen: 0, cat: '陪伴', wish: '出门前把外套烘暖，穿上的时候不冰' },
    { id: 'g_more_photos',     name: '一起理旧照片', emoji: '📷', fen: 0,   cat: '陪伴', wish: '翻出那盒旧照片，一张一张讲给你听' },
    { id: 'g_more_rainpick',   name: '下雨天来接你', emoji: '☔', fen: 0,   cat: '陪伴', wish: '雨大了别急着走，我带伞在楼下等' },
    { id: 'g_more_earlysleep', name: '今晚早点睡',  emoji: '🌙', fen: 0,    cat: '陪伴', wish: '不熬了，把手机放远一点，陪你一起闭眼' },
    /* 穿戴 */
    { id: 'g_more_neckwarmer', name: '羊绒围脖',    emoji: '🧣', fen: 4200, cat: '穿戴', wish: '围脖双层织的，风钻不进去，脖子暖得很' },
    { id: 'g_more_leatherglove', name: '皮手套',    emoji: '🧤', fen: 2800, cat: '穿戴', wish: '皮手套内里加了薄绒，骑车握把不僵' },
    { id: 'g_more_linenscarf', name: '亚麻围巾',    emoji: '🧣', fen: 1800, cat: '穿戴', wish: '亚麻围巾轻，春秋搭在肩上刚好' },
    { id: 'g_more_knitbeanie', name: '针织毛线帽',  emoji: '🧶', fen: 1600, cat: '穿戴', wish: '帽檐翻上来那截松松的，不勒额头' },
    { id: 'g_more_pockethanky', name: '棉麻手帕',   emoji: '🧻', fen: 500,  cat: '穿戴', wish: '口袋里塞块棉麻手帕，擦手比纸巾柔和' },
    { id: 'g_more_totebag',    name: '帆布托特包',  emoji: '👜', fen: 2200, cat: '穿戴', wish: '托特包能塞下书和水杯，出门只背这一只' },
    { id: 'g_more_homesocks',  name: '纯棉家居袜',  emoji: '🧦', fen: 900,  cat: '穿戴', wish: '袜口不勒腿，在家踩地板也不凉' },
    { id: 'g_more_thinbelt',   name: '细腰带',      emoji: '🪢', fen: 1400, cat: '穿戴', wish: '细皮带扣是哑光的，配大衣刚好压住腰线' },
    /* 香气 */
    { id: 'g_more_figcandle',  name: '无花果香薰',  emoji: '🕯️', fen: 2400, cat: '香气', wish: '无花果的香味带点奶气，点起来屋子很软' },
    { id: 'g_more_cedarwardrobe', name: '雪松衣柜香', emoji: '🪵', fen: 1600, cat: '香气', wish: '雪松香片挂进衣柜，开柜门就是木头味' },
    { id: 'g_more_whiteteacandle', name: '白茶蜡烛', emoji: '🕯️', fen: 2200, cat: '香气', wish: '白茶蜡烛烧起来不甜，安静得像下过雨' },
    { id: 'g_more_bergamot',   name: '佛手柑精油',  emoji: '🍊', fen: 1800, cat: '香气', wish: '佛手柑滴两滴在扩香石上，屋里立刻清亮' },
    { id: 'g_more_chestnutsmell', name: '烤栗子的味道', emoji: '🌰', fen: 0, cat: '香气', wish: '路过炒货摊，顺手把那股甜香带给你' },
    { id: 'g_more_grasssmell', name: '雨后青草香',  emoji: '🌿', fen: 0,    cat: '香气', wish: '下完雨窗子开一条缝，青草味飘进来' },
    { id: 'g_more_sunsmell',   name: '衣服上晒过的香', emoji: '☀️', fen: 0, cat: '香气', wish: '收衣服的时候抱了一下，太阳味还在' },
    { id: 'g_more_inksmell',   name: '一缕墨香',    emoji: '🖋️', fen: 0,    cat: '香气', wish: '新磨的墨在纸上散开，那点味道很好闻' },
    /* 洗护 */
    { id: 'g_more_amino',      name: '氨基酸洗面奶', emoji: '🧼', fen: 1800, cat: '洗护', wish: '氨基酸洗面奶洗完不绷，换季脸干也能用' },
    { id: 'g_more_hairoil',    name: '护发精油',    emoji: '💇', fen: 2200, cat: '洗护', wish: '吹头发前抹两滴，毛躁压下去就好' },
    { id: 'g_more_bodyscrub', name: '身体磨砂膏',  emoji: '🧴', fen: 1600, cat: '洗护', wish: '磨砂膏颗粒细，洗完皮肤摸着滑一点' },
    { id: 'g_more_facetowel',  name: '棉柔洗脸巾',  emoji: '🧻', fen: 800,  cat: '洗护', wish: '洗脸巾一抽一张，晾干还能擦桌面' },
    { id: 'g_more_hydrating',  name: '保湿面膜',    emoji: '🧖', fen: 1400, cat: '洗护', wish: '补水面膜冰过再敷，贴十分钟就够' },
    { id: 'g_more_footsalt',   name: '足浴盐',      emoji: '🛁', fen: 1200, cat: '洗护', wish: '泡脚撒一勺，水温不用太热就能发汗' },
    { id: 'g_more_shampoobar', name: '固体洗发皂',  emoji: '🧼', fen: 1500, cat: '洗护', wish: '洗发皂起泡细，出差塞盒子里不漏' },
    { id: 'g_more_woodcomb',   name: '木质梳子',    emoji: '🪵', fen: 1100, cat: '洗护', wish: '木梳齿圆，梳开头发不拉扯' },
    /* 数码 */
    { id: 'g_more_magpower',   name: '磁吸充电宝',  emoji: '🔋', fen: 3600, cat: '数码', wish: '磁吸那块一贴就吸住，出门不用再找线' },
    { id: 'g_more_earplug',    name: '降噪耳塞',    emoji: '🎧', fen: 6800, cat: '数码', wish: '地铁上戴上，世界一下就安静了' },
    { id: 'g_more_deskhumid',  name: '桌面加湿器',  emoji: '💨', fen: 2200, cat: '数码', wish: '加湿器声音很轻，放键盘旁边不吵' },
    { id: 'g_more_usblamp',    name: 'USB 小台灯',  emoji: '💡', fen: 1200, cat: '数码', wish: '插上充电宝就能亮，停电那晚全靠它' },
    { id: 'g_more_bedclip',    name: '手机懒人支架', emoji: '📱', fen: 1400, cat: '数码', wish: '夹在床头，躺平看剧不用举着手机' },
    { id: 'g_more_btkeyboard', name: '蓝牙键盘',    emoji: '⌨️', fen: 4200, cat: '数码', wish: '键盘敲起来轻，打字回消息都顺手' },
    { id: 'g_more_ssd',        name: '便携硬盘',    emoji: '💾', fen: 5800, cat: '数码', wish: '照片备份进去，旧手机清空也不怕' },
    { id: 'g_more_screenclean', name: '屏幕清洁套装', emoji: '🧽', fen: 900, cat: '数码', wish: '布和喷雾一小套，屏幕擦完不发花' }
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
  /* 显示用（与商品导出/编辑回填要的 dataURL 分开）：直走 media.src，
     Blob 转 objectURL、不经过 FileReader——个别 WebView 转 dataURL 会失败。 */
  XZ.shopImgSrc = function (ref) {
    if (!XZ.isIdbKey(ref)) return Promise.resolve('');
    if (XZ.media && XZ.media.src) {
      return Promise.resolve(XZ.media.src(ref.slice(XZ.IDB_PREFIX.length))).then(function (u) { return u || ''; }, function () { return ''; });
    }
    return XZ.shopImgGet(ref);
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
    wms_midnight: 'roast', wms_tea: 'matcha', wms_sugar: 'berry', wms_home: 'citrus',
    /* 2026-12-24 新六店 */
    wms_bbq: 'roast', wms_cantonese: 'citrus', wms_seafood: 'ocean',
    wms_coffee: 'milk', wms_vegan: 'matcha', wms_latenight: 'wheat'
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
    wms_midnight: 'night', wms_tea: 'drink', wms_sugar: 'sweet', wms_home: 'home',
    wms_bbq: 'hotpot', wms_cantonese: 'breakfast', wms_seafood: 'sushi',
    wms_coffee: 'drink', wms_vegan: 'leaf', wms_latenight: 'noodle'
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
  XZ.TAKEOUT_SHOPS = [
    {
      id: 'wms_noodle', name: '巷口面馆', icon: '🍜', cat: '面食',
      note: '汤是清早熬的，面现拉。',
      items: [
        { id: 'wmi_n1', art: 'noodle', name: '牛肉面',   emoji: '🍜', fen: 2800, note: '牛腱切得厚，汤偏清', tag: '招牌' },
        { id: 'wmi_n2', art: 'noodle', name: '阳春面',   emoji: '🍜', fen: 1800, note: '就一碗清汤面，撒葱花' },
        { id: 'wmi_n3', art: 'wonton', name: '鲜肉馄饨', emoji: '🥟', fen: 2200, note: '皮薄，一碗十二只' },
        { id: 'wmi_n4', art: 'egg', name: '卤蛋',     emoji: '🥚', fen: 300,  note: '卤了一夜，切两半' },
        { id: 'wmi_n5', art: 'liangban', name: '凉拌小菜', emoji: '🥬', fen: 600,  note: '拍黄瓜，蒜放得足' },
        { id: 'wmi_n6', art: 'drynoodle', name: '红烧牛肉拌面', emoji: '🍜', fen: 3200, note: '牛肉给得实在，拌匀再吃' },
        { id: 'wmi_n7', art: 'noodle', name: '雪菜肉丝面', emoji: '🍜', fen: 2400, note: '雪菜咸香，汤头清爽' },
        { id: 'wmi_n8', art: 'tomatonoodle', name: '番茄鸡蛋面', emoji: '🍅', fen: 2000, note: '番茄熬出汁，酸甜开胃' },
        { id: 'wmi_n9', art: 'fen', name: '酸辣粉', emoji: '🍜', fen: 1800, note: '粉滑汤酸，辣度刚好' },
        { id: 'wmi_n10', art: 'luwei', name: '卤香干', emoji: '🫘', fen: 500, note: '浸透了卤汁，越嚼越香' }
      ]
    },
    {
      id: 'wms_porridge', name: '阿婆粥铺', icon: '🥣', cat: '汤粥',
      note: '粥熬到米开花，配两样小点。',
      items: [
        { id: 'wmi_p1', art: 'congee', name: '皮蛋瘦肉粥', emoji: '🥣', fen: 1800, note: '熬得稠，姜丝切得细', tag: '招牌' },
        { id: 'wmi_p2', art: 'grainCongee', name: '小米粥',     emoji: '🥣', fen: 800,  note: '只放了一点糖' },
        { id: 'wmi_p3', art: 'youtiao', name: '现炸油条',   emoji: '🥖', fen: 500,  note: '刚出锅，脆的' },
        { id: 'wmi_p4', art: 'steamer', name: '小笼包',     emoji: '🥟', fen: 1600, note: '一笼六只，汤汁别烫着' },
        { id: 'wmi_p5', art: 'egg', name: '咸鸭蛋',     emoji: '🥚', fen: 400,  note: '流油的，配粥正好' },
        { id: 'wmi_p6', art: 'congee', name: '香菇鸡丝粥', emoji: '🥣', fen: 2200, note: '香菇香，鸡丝撕得细' },
        { id: 'wmi_p7', art: 'grainCongee', name: '南瓜小米粥', emoji: '🥣', fen: 1200, note: '南瓜煮化，粥自然发甜' },
        { id: 'wmi_p8', art: 'grainCongee', name: '红豆薏米粥', emoji: '🥣', fen: 1600, note: '豆子煮得软，颗粒分明' },
        { id: 'wmi_p9', art: 'dumpling', name: '虾仁蒸饺', emoji: '🥟', fen: 2000, note: '一笼八只，馅里能吃到虾仁' },
        { id: 'wmi_p10', art: 'cake', name: '桂花糖糕', emoji: '🍰', fen: 900, note: '软糯不黏牙，桂花香很轻' }
      ]
    },
    {
      id: 'wms_stirfry', name: '老周小炒', icon: '🍳', cat: '正餐',
      note: '灶火大，菜上得快。',
      items: [
        { id: 'wmi_s1', art: 'tomatoegg', name: '番茄炒蛋', emoji: '🍅', fen: 2600, note: '番茄熬出沙，汁多' },
        { id: 'wmi_s2', art: 'shredded', name: '青椒肉丝', emoji: '🫑', fen: 3200, note: '肉丝上过浆，嫩' },
        { id: 'wmi_s3', art: 'braised', name: '红烧肉',   emoji: '🍖', fen: 4800, note: '小火收的汁，肥而不腻', tag: '招牌' },
        { id: 'wmi_s4', art: 'rice', name: '米饭',     emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_s5', art: 'eggsoup', name: '紫菜蛋汤', emoji: '🥣', fen: 800,  note: '清口，喝完舒服' },
        { id: 'wmi_s6', art: 'eggplant', name: '地三鲜',   emoji: '🍆', fen: 2400, note: '茄子软，土豆吸足汤汁' },
        { id: 'wmi_s7', art: 'gongbao', name: '宫保鸡丁', emoji: '🍗', fen: 3200, note: '荔枝口，花生最后才撒' },
        { id: 'wmi_s8', art: 'shredded', name: '鱼香肉丝', emoji: '🥩', fen: 3000, note: '酸甜微辣，鱼香味足' },
        { id: 'wmi_s9', art: 'greens', name: '蒜蓉西兰花', emoji: '🥦', fen: 1800, note: '焯得脆，蒜香不冲' },
        { id: 'wmi_s10', art: 'rice', name: '米饭', emoji: '🍚', fen: 200, note: '一碗，现焖的' }
      ]
    },
    {
      id: 'wms_late', name: '夜班小馆', icon: '🍢', cat: '夜宵',
      note: '开到后半夜，给晚归的人。',
      items: [
        { id: 'wmi_l1', art: 'skewer', name: '烤串拼盘', emoji: '🍢', fen: 3800, note: '十串，辣度可调', tag: '招牌' },
        { id: 'wmi_l2', art: 'friednoodle', name: '炒面',     emoji: '🍜', fen: 2200, note: '锅气足，配一碟醋' },
        { id: 'wmi_l3', art: 'guandong', name: '关东煮',   emoji: '🍥', fen: 1200, note: '萝卜和海带结多给' },
        { id: 'wmi_l4', art: 'chicken', name: '炸鸡',     emoji: '🍗', fen: 3200, note: '刚复炸过，皮是脆的' },
        { id: 'wmi_l5', art: 'soda', name: '冰镇汽水', emoji: '🥤', fen: 500,  note: '冰的，开盖先喝一口' },
        { id: 'wmi_l6', art: 'friedrice', name: '宵夜炒饭', emoji: '🍚', fen: 2000, note: '锅气足，配一根烤肠' },
        { id: 'wmi_l7', art: 'eggplant', name: '烤茄子', emoji: '🍆', fen: 1200, note: '蒜蓉给得多，趁热吃' },
        { id: 'wmi_l8', art: 'luwei', name: '香辣鸭脖', emoji: '🍖', fen: 1600, note: '卤透再辣炒，越啃越香' },
        { id: 'wmi_l9', art: 'fries', name: '芝士薯条', emoji: '🍟', fen: 1500, note: '外脆内软，芝士另放' },
        { id: 'wmi_l10', art: 'soymilk', name: '冰豆浆', emoji: '🥛', fen: 500, note: '微甜，冰得正好' }
      ]
    },
    {
      id: 'wms_light', name: '青禾轻食', icon: '🥗', cat: '轻食',
      note: '菜是当天洗的，酱另装。',
      items: [
        { id: 'wmi_g1', art: 'salad', name: '鸡胸沙拉',     emoji: '🥗', fen: 3200, note: '煎过再切，不柴', tag: '招牌' },
        { id: 'wmi_g2', art: 'sandwich', name: '牛油果三明治', emoji: '🥪', fen: 2600, note: '压过一下，边是脆的' },
        { id: 'wmi_g3', art: 'creamsoup', name: '南瓜浓汤',     emoji: '🥣', fen: 1400, note: '没放奶油，清甜' },
        { id: 'wmi_g4', art: 'yogurt', name: '无糖酸奶',     emoji: '🥛', fen: 1200, note: '配一小包燕麦' },
        { id: 'wmi_g5', art: 'juice', name: '鲜榨橙汁',     emoji: '🧃', fen: 1500, note: '现榨，没加水' },
        { id: 'wmi_g6', art: 'grainbowl', name: '藜麦鸡肉碗',   emoji: '🥗', fen: 3600, note: '藜麦、鸡胸和烤蔬菜铺满一碗' },
        { id: 'wmi_g7', art: 'bento', name: '照烧豆腐饭', emoji: '🍱', fen: 2800, note: '豆腐煎香，配两种蔬菜' },
        { id: 'wmi_g8', art: 'salad', name: '金枪鱼玉米沙拉', emoji: '🥗', fen: 3000, note: '玉米清甜，酱汁另装' },
        { id: 'wmi_g9', art: 'sandwich', name: '全麦鸡肉卷', emoji: '🌯', fen: 2400, note: '饼皮柔韧，鸡肉烤过' },
        { id: 'wmi_g10', art: 'lemontea', name: '热柠檬茶', emoji: '🍋', fen: 1200, note: '不另外加糖，柠檬味清爽' }
      ]
    },
    {
      id: 'wms_sweet', name: '甜水铺', icon: '🧋', cat: '甜点',
      note: '糖水现煮，冰热都有。',
      items: [
        { id: 'wmi_t1', art: 'tea', name: '珍珠奶茶', emoji: '🧋', fen: 1600, note: '三分糖，去冰', tag: '招牌' },
        { id: 'wmi_t2', art: 'tangyuan', name: '芋圆糖水', emoji: '🍧', fen: 1800, note: '芋圆是手搓的' },
        { id: 'wmi_t3', art: 'pudding', name: '双皮奶',   emoji: '🍮', fen: 1400, note: '奶皮厚，勺子能立住' },
        { id: 'wmi_t4', art: 'redbeanSoup', name: '红豆沙',   emoji: '🥣', fen: 1200, note: '煮到起沙，不太甜' },
        { id: 'wmi_t5', art: 'pudding', name: '烤布丁',   emoji: '🍮', fen: 1000, note: '面上那层焦糖是脆的' },
        { id: 'wmi_t6', art: 'herbalSoup', name: '桂花酒酿', emoji: '🥣', fen: 1600, note: '桂花香，酒味很轻' },
        { id: 'wmi_t7', art: 'mangoPancake', name: '芒果班戟', emoji: '🥭', fen: 1800, note: '奶皮薄，芒果给得足' },
        { id: 'wmi_t8', art: 'bingfen', name: '黑糖冰粉', emoji: '🍧', fen: 1300, note: '黑糖微苦，正好解腻' },
        { id: 'wmi_t9', art: 'tangyuan', name: '酒酿小圆子', emoji: '🥣', fen: 1600, note: '小圆子软糯，热着更好吃' },
        { id: 'wmi_t10', art: 'mangoSago', name: '椰汁西米露', emoji: '🥥', fen: 1700, note: '椰香清，西米煮得透亮' }
      ]
    },
    {
      id: 'wms_steam', name: '巷尾蒸笼', icon: '🥟', cat: '小吃',
      note: '一屉一屉地蒸，趁热吃。',
      items: [
        { id: 'wmi_st1', art: 'steamer', name: '小笼包', emoji: '🥟', fen: 1600, note: '一笼六只，汤汁小心', tag: '招牌' },
        { id: 'wmi_st2', art: 'bao', name: '叉烧包', emoji: '🥟', fen: 1400, note: '甜口，面皮松' },
        { id: 'wmi_st3', art: 'dumpling', name: '鲜肉蒸饺', emoji: '🥟', fen: 1500, note: '皮薄，馅带点汁' },
        { id: 'wmi_st4', art: 'shaomai', name: '糯米烧卖', emoji: '🥟', fen: 1300, note: '糯米撑得圆' },
        { id: 'wmi_st5', art: 'soymilk', name: '现磨豆浆', emoji: '🥛', fen: 400,  note: '无糖，配点心正好' },
        { id: 'wmi_st6', art: 'nuomiji', name: '糯米鸡',   emoji: '🍗', fen: 1800, note: '荷叶香，糯米里藏着鸡腿肉' },
        { id: 'wmi_st7', art: 'bao', name: '香菇菜包', emoji: '🥟', fen: 1000, note: '一笼四只，菜馅清甜' },
        { id: 'wmi_st8', art: 'dumpling', name: '玉米猪肉饺', emoji: '🥟', fen: 1700, note: '玉米脆甜，肉馅鲜' },
        { id: 'wmi_st9', art: 'hongtanggao', name: '红糖发糕', emoji: '🍞', fen: 800, note: '松软有气孔，红糖香' },
        { id: 'wmi_st10', art: 'soymilk', name: '红豆豆浆', emoji: '🥛', fen: 600, note: '豆香里带一点红豆甜' }
      ]
    },
    {
      id: 'wms_hot', name: '老陈麻辣烫', icon: '🍲', cat: '小吃',
      note: '自己挑菜，辣度你说了算。',
      items: [
        { id: 'wmi_h1', art: 'malatang', name: '麻辣烫',   emoji: '🍲', fen: 3200, note: '微辣打底，多加青菜', tag: '招牌' },
        { id: 'wmi_h2', art: 'malatang', name: '清汤冒菜', emoji: '🍲', fen: 3000, note: '不辣，汤能喝' },
        { id: 'wmi_h3', art: 'fen', name: '宽粉',     emoji: '🍜', fen: 800,  note: '滑，吸味' },
        { id: 'wmi_h4', art: 'luwei', name: '豆皮',     emoji: '🫘', fen: 600,  note: '吸满汤最好吃' },
        { id: 'wmi_h5', art: 'bingfen', name: '冰粉',     emoji: '🍧', fen: 900,  note: '压一压辣' },
        { id: 'wmi_h6', art: 'fen', name: '红薯粉',   emoji: '🍜', fen: 900,  note: '软糯弹牙，吸饱汤汁' },
        { id: 'wmi_h7', art: 'fen', name: '酸辣粉', emoji: '🍜', fen: 1600, note: '酸醋香，辣油单独装' },
        { id: 'wmi_h8', art: 'potside', name: '土豆片', emoji: '🥔', fen: 600, note: '切得薄，煮到刚软' },
        { id: 'wmi_h9', art: 'potside', name: '娃娃菜', emoji: '🥬', fen: 600, note: '清甜，煮久一点也好吃' },
        { id: 'wmi_h10', art: 'hongtanggao', name: '红糖糍粑', emoji: '🍡', fen: 1200, note: '外壳酥，里面软糯' }
      ]
    },
    {
      id: 'wms_rice', name: '海边饭堂', icon: '🍚', cat: '正餐',
      note: '家常口味，米饭管够。',
      items: [
        { id: 'wmi_r1', art: 'friedrice', name: '海鲜炒饭', emoji: '🍚', fen: 3400, note: '虾仁给得大方', tag: '招牌' },
        { id: 'wmi_r2', art: 'braised', name: '番茄牛腩', emoji: '🍖', fen: 4200, note: '炖到软，汤汁拌饭' },
        { id: 'wmi_r3', art: 'greens', name: '蒜蓉青菜', emoji: '🥬', fen: 1600, note: '清爽，解腻' },
        { id: 'wmi_r4', art: 'eggsoup', name: '紫菜蛋花汤', emoji: '🥣', fen: 700, note: '一碗，热的' },
        { id: 'wmi_r5', art: 'rice', name: '米饭',     emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_r6', art: 'fish', name: '香煎鱼排', emoji: '🐟', fen: 5800, note: '鱼皮煎得脆，配一小碟柠檬' },
        { id: 'wmi_r7', art: 'shrimp', name: '虾仁滑蛋', emoji: '🍤', fen: 3800, note: '蛋嫩，虾仁弹牙' },
        { id: 'wmi_r8', art: 'broth', name: '冬瓜排骨汤', emoji: '🥣', fen: 3200, note: '冬瓜炖透，汤清不油' },
        { id: 'wmi_r9', art: 'fish', name: '清蒸鲈鱼', emoji: '🐟', fen: 6800, note: '现蒸，葱丝用热油激香' },
        { id: 'wmi_r10', art: 'toast', name: '蒜香面包', emoji: '🍞', fen: 800, note: '烤得脆，蒜香刚好' }
      ]
    },
    {
      id: 'wms_bake', name: '午后烘焙', icon: '🥐', cat: '甜点',
      note: '烤箱下午三点开。',
      items: [
        { id: 'wmi_b1', art: 'croissant', name: '黄油可颂', emoji: '🥐', fen: 1200, note: '层层起酥', tag: '招牌' },
        { id: 'wmi_b2', art: 'toast', name: '全麦吐司', emoji: '🍞', fen: 1000, note: '烤过再抹酱' },
        { id: 'wmi_b3', art: 'tart', name: '现烤蛋挞', emoji: '🍮', fen: 900,  note: '蛋香，皮是脆的' },
        { id: 'wmi_b4', art: 'coffee', name: '美式咖啡', emoji: '☕', fen: 1200, note: '冰热都行' },
        { id: 'wmi_b5', art: 'cookie', name: '柠檬曲奇', emoji: '🍪', fen: 800,  note: '酸甜，配咖啡' },
        { id: 'wmi_b6', art: 'cake', name: '巴斯克蛋糕', emoji: '🍰', fen: 2200, note: '外层微焦，里面还是软的' },
        { id: 'wmi_b7', art: 'croissant', name: '肉桂卷', emoji: '🥐', fen: 1400, note: '肉桂香暖，卷得松软' },
        { id: 'wmi_b8', art: 'bagel', name: '海盐芝士贝果', emoji: '🥯', fen: 1600, note: '贝果有嚼劲，芝士微咸' },
        { id: 'wmi_b9', art: 'latte', name: '燕麦拿铁', emoji: '☕', fen: 1800, note: '燕麦奶香，咖啡不苦' },
        { id: 'wmi_b10', art: 'cookie', name: '蔓越莓司康', emoji: '🍪', fen: 1000, note: '外酥内软，果干酸甜' }
      ]
    },
    {
      id: 'wms_lamian', name: '老街拉面', icon: '🍜', cat: '面食',
      note: '面现拉，汤清亮，撒一把香菜。',
      items: [
        { id: 'wmi_lm1', art: 'lamian', name: '牛肉拉面',   emoji: '🍜', fen: 2800, note: '牛肉薄切，汤鲜不腻', tag: '招牌' },
        { id: 'wmi_lm2', art: 'drynoodle', name: '鸡肉拌面',   emoji: '🍜', fen: 2400, note: '鸡丝麻香，拌开更好吃' },
        { id: 'wmi_lm3', art: 'tomatonoodle', name: '番茄鸡蛋面', emoji: '🍅', fen: 1800, note: '番茄熬成沙，酸甜开胃' },
        { id: 'wmi_lm4', art: 'liangban', name: '凉拌牛肉',   emoji: '🥩', fen: 2200, note: '牛肉卤过再拌，香菜给得足' },
        { id: 'wmi_lm5', art: 'egg', name: '茶叶蛋',     emoji: '🥚', fen: 300,  note: '茶香慢慢渗进蛋黄' },
        { id: 'wmi_lm6', art: 'soda', name: '酸梅汤',     emoji: '🥤', fen: 600,  note: '冰的，解腻正好' },
        { id: 'wmi_lm7', art: 'noodle', name: '红烧牛杂面', emoji: '🍜', fen: 3400, note: '牛杂炖得软，汤头浓郁' },
        { id: 'wmi_lm8', art: 'noodle', name: '担担面', emoji: '🍜', fen: 2200, note: '芝麻酱香，微辣开胃' },
        { id: 'wmi_lm9', art: 'liangban', name: '凉拌黄瓜', emoji: '🥒', fen: 800, note: '拍过再拌，脆爽解腻' },
        { id: 'wmi_lm10', art: 'luwei', name: '卤豆干', emoji: '🫘', fen: 500, note: '薄切，卤汁浸得透' }
      ]
    },
    {
      id: 'wms_pot', name: '咕嘟小火锅', icon: '🍲', cat: '正餐',
      note: '一人一锅，热气腾腾地吃。',
      items: [
        { id: 'wmi_po1', art: 'pot', name: '番茄火锅',   emoji: '🍲', fen: 5800, note: '番茄汤底，先喝一碗汤', tag: '招牌' },
        { id: 'wmi_po2', art: 'pot', name: '菌菇火锅',   emoji: '🍄', fen: 5200, note: '好几种菌菇，鲜得很' },
        { id: 'wmi_po3', art: 'beefslices', name: '肥牛套餐',   emoji: '🥩', fen: 5500, note: '肥牛、蔬菜和一份主食' },
        { id: 'wmi_po4', art: 'shrimp', name: '手打虾滑',   emoji: '🍤', fen: 1800, note: '能吃到整颗虾肉' },
        { id: 'wmi_po5', art: 'potside', name: '蔬菜拼盘',   emoji: '🥬', fen: 1600, note: '洗得干净，种类也多' },
        { id: 'wmi_po6', art: 'noodle', name: '手擀面',     emoji: '🍜', fen: 600,  note: '最后下锅，吸满汤底' },
        { id: 'wmi_po7', art: 'pot', name: '麻辣锅底', emoji: '🌶️', fen: 4800, note: '牛油香，麻味慢慢上来' },
        { id: 'wmi_po8', art: 'beefslices', name: '羊肉卷', emoji: '🥩', fen: 3200, note: '切得薄，涮几秒就熟' },
        { id: 'wmi_po9', art: 'potside', name: '鲜豆腐', emoji: '🧊', fen: 800, note: '嫩豆腐，煮久了也不散' },
        { id: 'wmi_po10', art: 'soda', name: '酸梅汤', emoji: '🥤', fen: 600, note: '冰的，火锅搭子' }
      ]
    },
    {
      id: 'wms_sushi', name: '海风寿司', icon: '🍣', cat: '正餐',
      note: '现捏寿司，配一小碟酱油。',
      items: [
        { id: 'wmi_su1', art: 'sushi', name: '综合寿司拼盘', emoji: '🍣', fen: 4600, note: '八贯，鱼生给得新鲜', tag: '招牌' },
        { id: 'wmi_su2', art: 'sushi', name: '三文鱼寿司',   emoji: '🍣', fen: 3600, note: '六贯，油脂刚刚好' },
        { id: 'wmi_su3', art: 'bento', name: '鳗鱼饭',       emoji: '🍚', fen: 5200, note: '鳗鱼刷酱现烤，米饭温热' },
        { id: 'wmi_su4', art: 'tempura', name: '天妇罗拼盘',   emoji: '🍤', fen: 2800, note: '外皮轻脆，不油口' },
        { id: 'wmi_su5', art: 'salad', name: '海藻沙拉',     emoji: '🥗', fen: 1200, note: '清爽解腻，芝麻香' },
        { id: 'wmi_su6', art: 'miso', name: '味噌汤',       emoji: '🥣', fen: 800,  note: '一碗热的，收尾刚好' },
        { id: 'wmi_su7', art: 'sushi', name: '炙烤三文鱼寿司', emoji: '🍣', fen: 4200, note: '表面微焦，油脂香' },
        { id: 'wmi_su8', art: 'sushi', name: '加州卷', emoji: '🍣', fen: 2800, note: '六枚，蟹肉和黄瓜' },
        { id: 'wmi_su9', art: 'chicken', name: '日式炸猪排', emoji: '🍖', fen: 4800, note: '外皮酥脆，配卷心菜' },
        { id: 'wmi_su10', art: 'icedtea', name: '大麦茶', emoji: '🍵', fen: 500, note: '热饮，焙火香' }
      ]
    },
    {
      id: 'wms_breakfast', name: '早安包子铺', icon: '🥟', cat: '面食',
      note: '一笼热气，配一碗稀的。',
      items: [
        { id: 'wmi_bf1', art: 'bao', name: '鲜肉包子',   emoji: '🥟', fen: 1200, note: '一笼四只，肉馅带汁', tag: '招牌' },
        { id: 'wmi_bf2', art: 'bao', name: '香菇菜包',   emoji: '🥟', fen: 1000, note: '香菇香，青菜脆' },
        { id: 'wmi_bf3', art: 'bao', name: '红糖馒头',   emoji: '🍞', fen: 600,  note: '松软，红糖流心' },
        { id: 'wmi_bf4', art: 'egg', name: '茶叶蛋',     emoji: '🥚', fen: 300,  note: '卤得入味' },
        { id: 'wmi_bf5', art: 'soymilk', name: '现磨豆浆',   emoji: '🥛', fen: 400,  note: '无糖，豆香浓' },
        { id: 'wmi_bf6', art: 'grainCongee', name: '小米粥',     emoji: '🥣', fen: 600,  note: '熬得绵，暖胃' },
        { id: 'wmi_bf7', art: 'bao', name: '玉米猪肉包', emoji: '🥟', fen: 1300, note: '一笼四只，馅料清甜' },
        { id: 'wmi_bf8', art: 'bing', name: '酱香饼', emoji: '🫓', fen: 800, note: '刷酱烤过，切好一小盒' },
        { id: 'wmi_bf9', art: 'egg', name: '水煮蛋', emoji: '🥚', fen: 300, note: '两颗，蛋黄刚凝固' },
        { id: 'wmi_bf10', art: 'grainCongee', name: '黑米粥', emoji: '🥣', fen: 800, note: '米香浓，煮得软糯' }
      ]
    },
    {
      id: 'wms_mushroom', name: '菌菇汤馆', icon: '🍄', cat: '汤粥',
      note: '汤小火慢炖，鲜味都留在碗里。',
      items: [
        { id: 'wmi_mu1', art: 'broth', name: '菌菇鸡汤',   emoji: '🍲', fen: 3800, note: '汤清味鲜，鸡肉炖得软', tag: '招牌' },
        { id: 'wmi_mu2', art: 'broth', name: '玉米排骨汤', emoji: '🌽', fen: 4200, note: '玉米甜，排骨香' },
        { id: 'wmi_mu3', art: 'broth', name: '冬瓜丸子汤', emoji: '🥣', fen: 2800, note: '清淡，丸子给得实在' },
        { id: 'wmi_mu4', art: 'claypot', name: '菌菇豆腐煲', emoji: '🍲', fen: 2600, note: '豆腐嫩，菌菇鲜' },
        { id: 'wmi_mu5', art: 'rice', name: '米饭',       emoji: '🍚', fen: 200,  note: '一碗，配汤正好' },
        { id: 'wmi_mu6', art: 'liangban', name: '凉拌木耳',   emoji: '🥬', fen: 1200, note: '脆爽，酸香开胃' },
        { id: 'wmi_mu7', art: 'broth', name: '莲藕排骨汤', emoji: '🥣', fen: 3600, note: '莲藕粉糯，汤头清甜' },
        { id: 'wmi_mu8', art: 'claypot', name: '菌菇鸡肉煲', emoji: '🍲', fen: 4200, note: '砂锅焖的，端回还热着' },
        { id: 'wmi_mu9', art: 'eggsoup', name: '丝瓜蛋汤', emoji: '🥣', fen: 1800, note: '丝瓜清甜，蛋花嫩' },
        { id: 'wmi_mu10', art: 'greens', name: '蒜蓉油麦菜', emoji: '🥬', fen: 1800, note: '菜梗脆，蒜蓉香' }
      ]
    },
    {
      id: 'wms_bowl', name: '轻沙拉研究所', icon: '🥗', cat: '轻食',
      note: '蔬菜、蛋白质和主食一碗装好。',
      items: [
        { id: 'wmi_bo1', art: 'salad', name: '牛油果鸡胸沙拉', emoji: '🥗', fen: 3600, note: '鸡胸不柴，牛油果绵密', tag: '招牌' },
        { id: 'wmi_bo2', art: 'grainbowl', name: '三文鱼藜麦碗',   emoji: '🍣', fen: 4200, note: '三文鱼、藜麦和时蔬' },
        { id: 'wmi_bo3', art: 'grainbowl', name: '鹰嘴豆蔬菜碗',   emoji: '🥙', fen: 2800, note: '植物蛋白，饱腹感足' },
        { id: 'wmi_bo4', art: 'sandwich', name: '全麦三明治',     emoji: '🥪', fen: 2200, note: '全麦面包，夹着鸡胸和生菜' },
        { id: 'wmi_bo5', art: 'creamsoup', name: '南瓜浓汤',       emoji: '🥣', fen: 1400, note: '不奶油，南瓜本身很甜' },
        { id: 'wmi_bo6', art: 'coffee', name: '冷萃咖啡',       emoji: '☕', fen: 1800, note: '冰的，酸味柔和' },
        { id: 'wmi_bo7', art: 'bento', name: '烤鸡腿糙米饭', emoji: '🍱', fen: 3400, note: '鸡腿去皮烤，糙米有嚼劲' },
        { id: 'wmi_bo8', art: 'salad', name: '田园蔬菜沙拉', emoji: '🥗', fen: 2400, note: '六七种蔬菜，酱另装' },
        { id: 'wmi_bo9', art: 'toast', name: '鸡蛋牛油果吐司', emoji: '🥪', fen: 2600, note: '吐司烤脆，牛油果绵密' },
        { id: 'wmi_bo10', art: 'creamsoup', name: '玉米浓汤', emoji: '🌽', fen: 1400, note: '玉米味浓，不腻口' }
      ]
    },
    {
      id: 'wms_midnight', name: '深夜食堂', icon: '🍢', cat: '夜宵',
      note: '夜里也亮着灯，给饿的人留一口热的。',
      items: [
        { id: 'wmi_mi1', art: 'bento', name: '照烧鸡腿饭', emoji: '🍱', fen: 2600, note: '鸡腿现煎，酱汁拌饭很香', tag: '招牌' },
        { id: 'wmi_mi2', art: 'friednoodle', name: '日式炒面',   emoji: '🍜', fen: 2200, note: '卷心菜脆，面条有锅气' },
        { id: 'wmi_mi3', art: 'chicken', name: '炸鸡块',     emoji: '🍗', fen: 1800, note: '外皮酥，里面还多汁' },
        { id: 'wmi_mi4', art: 'guandong', name: '关东煮',     emoji: '🍢', fen: 1600, note: '萝卜、海带和鱼丸都有' },
        { id: 'wmi_mi5', art: 'softegg', name: '溏心蛋',     emoji: '🥚', fen: 400,  note: '切开刚好流心' },
        { id: 'wmi_mi6', art: 'icedtea', name: '冰乌龙',     emoji: '🧋', fen: 800,  note: '无糖，茶香清' },
        { id: 'wmi_mi7', art: 'onigiri', name: '烤饭团', emoji: '🍙', fen: 900, note: '表面刷酱，烤得微焦' },
        { id: 'wmi_mi8', art: 'chicken', name: '盐酥鸡', emoji: '🍗', fen: 1800, note: '九层塔香，现炸' },
        { id: 'wmi_mi9', art: 'edamame', name: '辣味毛豆', emoji: '🫛', fen: 1000, note: '微辣，边聊边吃' },
        { id: 'wmi_mi10', art: 'milk', name: '热牛奶', emoji: '🥛', fen: 700, note: '温的，不烫口' }
      ]
    },
    {
      id: 'wms_tea', name: '茶里茶气', icon: '🧋', cat: '饮品',
      note: '茶底现萃，甜度可以备注。',
      items: [
        { id: 'wmi_te1', art: 'tea', name: '茉莉奶绿',       emoji: '🧋', fen: 1600, note: '茉莉香，奶味柔', tag: '招牌' },
        { id: 'wmi_te2', art: 'lemontea', name: '鸭屎香柠檬茶',   emoji: '🍋', fen: 1800, note: '茶香高，柠檬清爽' },
        { id: 'wmi_te3', art: 'oolong', name: '桂花乌龙',       emoji: '🌸', fen: 1500, note: '桂花甜香，乌龙回甘' },
        { id: 'wmi_te4', art: 'latte', name: '生椰拿铁',       emoji: '☕', fen: 2000, note: '椰香浓，咖啡不苦' },
        { id: 'wmi_te5', art: 'yam', name: '手作芋泥',       emoji: '🍠', fen: 2200, note: '芋泥绵密，不另加糖' },
        { id: 'wmi_te6', art: 'cookie', name: '燕麦曲奇',       emoji: '🍪', fen: 1200, note: '配茶刚好，酥而不油' },
        { id: 'wmi_te7', art: 'oolong', name: '白桃乌龙', emoji: '🍑', fen: 1900, note: '桃香清，茶味不苦' },
        { id: 'wmi_te8', art: 'lemontea', name: '柠檬红茶', emoji: '🍋', fen: 1500, note: '柠檬现切，酸甜刚好' },
        { id: 'wmi_te9', art: 'tea', name: '红豆奶茶', emoji: '🧋', fen: 1800, note: '红豆绵密，奶茶顺滑' },
        { id: 'wmi_te10', art: 'latte', name: '冷萃美式', emoji: '☕', fen: 1400, note: '冰的，回甘不酸' }
      ]
    },
    {
      id: 'wms_sugar', name: '糖水日记', icon: '🍮', cat: '甜点',
      note: '一碗甜的，给今天收个尾。',
      items: [
        { id: 'wmi_sg1', art: 'mangoSago', name: '杨枝甘露',   emoji: '🥭', fen: 2200, note: '芒果、西柚和西米露', tag: '招牌' },
        { id: 'wmi_sg2', art: 'pudding', name: '姜撞奶',     emoji: '🍮', fen: 1800, note: '姜香暖，奶皮嫩' },
        { id: 'wmi_sg3', art: 'redbeanSoup', name: '红豆薏米汤', emoji: '🫘', fen: 1600, note: '煮到起沙，清甜' },
        { id: 'wmi_sg4', art: 'mangoSago', name: '芒果西米露', emoji: '🥭', fen: 2000, note: '芒果给得大方' },
        { id: 'wmi_sg5', art: 'redbeanSoup', name: '陈皮红豆沙', emoji: '🥣', fen: 1700, note: '陈皮香，红豆绵' },
        { id: 'wmi_sg6', art: 'oolong', name: '白桃乌龙',   emoji: '🍑', fen: 1900, note: '冰的，桃香清' },
        { id: 'wmi_sg7', art: 'herbalSoup', name: '银耳莲子汤', emoji: '🥣', fen: 1600, note: '银耳炖出胶，莲子软' },
        { id: 'wmi_sg8', art: 'mangoSago', name: '椰汁芒果西米露', emoji: '🥭', fen: 2300, note: '椰香浓，芒果清甜' },
        { id: 'wmi_sg9', art: 'cake', name: '抹茶红豆千层', emoji: '🍰', fen: 2400, note: '抹茶微苦，奶油轻盈' },
        { id: 'wmi_sg10', art: 'redbeanSoup', name: '陈皮绿豆沙', emoji: '🫘', fen: 1500, note: '绿豆起沙，陈皮香' }
      ]
    },
    {
      id: 'wms_home', name: '家常小馆', icon: '🍚', cat: '正餐',
      note: '都是下饭菜，米饭可以多添一口。',
      items: [
        { id: 'wmi_ho1', art: 'gongbao', name: '宫保鸡丁',   emoji: '🍗', fen: 3200, note: '鸡丁嫩，花生脆', tag: '招牌' },
        { id: 'wmi_ho2', art: 'shredded', name: '鱼香肉丝',   emoji: '🥩', fen: 3000, note: '酸甜微辣，特别下饭' },
        { id: 'wmi_ho3', art: 'mapo', name: '麻婆豆腐',   emoji: '🍲', fen: 2200, note: '麻辣鲜香，豆腐嫩' },
        { id: 'wmi_ho4', art: 'greens', name: '清炒时蔬',   emoji: '🥬', fen: 1800, note: '当天的新鲜蔬菜' },
        { id: 'wmi_ho5', art: 'eggsoup', name: '番茄蛋花汤', emoji: '🥣', fen: 1200, note: '清淡，番茄味浓' },
        { id: 'wmi_ho6', art: 'rice', name: '米饭',       emoji: '🍚', fen: 200,  note: '一碗，管够' },
        { id: 'wmi_ho7', art: 'braised', name: '糖醋里脊', emoji: '🍖', fen: 3800, note: '外酥里嫩，糖醋汁挂得匀' },
        { id: 'wmi_ho8', art: 'drypot', name: '干锅花菜', emoji: '🥦', fen: 2400, note: '花菜脆，腊肉香' },
        { id: 'wmi_ho9', art: 'shrimp', name: '蒜蓉粉丝虾', emoji: '🍤', fen: 5800, note: '粉丝吸足汁，虾肉弹' },
        { id: 'wmi_ho10', art: 'liangban', name: '凉拌海带丝', emoji: '🥬', fen: 1000, note: '酸香爽脆，微辣' }
      ]
    },
    /* --- 2026-12-24 新增六店六十菜：只加不改，老店 id / 菜 id / 价格一字未动。
       emoji 优先显示，art 逐菜指向现有插画库（无 emoji 老档也能回落）。 --- */
    {
      id: 'wms_bbq', name: '炭火烤肉', icon: '🥩', cat: '正餐',
      note: '炭火现烤，滋滋冒油，自己翻更香。',
      items: [
        { id: 'wmi_bb1', art: 'beef', name: '烤五花肉', emoji: '🥓', fen: 4200, note: '切得厚，烤到边微焦', tag: '招牌' },
        { id: 'wmi_bb2', art: 'beefslices', name: '烤牛舌', emoji: '🥩', fen: 5800, note: '只撒盐和黑胡椒，吃原味' },
        { id: 'wmi_bb3', art: 'chicken', name: '蜜汁烤鸡翅', emoji: '🍗', fen: 3200, note: '腌了一夜，微甜不腻' },
        { id: 'wmi_bb4', art: 'skewer', name: '黄油烤玉米', emoji: '🌽', fen: 1200, note: '刷了层黄油，甜得很' },
        { id: 'wmi_bb5', art: 'eggplant', name: '蒜蓉烤茄子', emoji: '🍆', fen: 1800, note: '蒜蓉铺满，用勺挖着吃' },
        { id: 'wmi_bb6', art: 'wrap', name: '生菜包肉', emoji: '🥬', fen: 2600, note: '配蒜片和酱，包一口刚好' },
        { id: 'wmi_bb7', art: 'bento', name: '石锅拌饭', emoji: '🍚', fen: 2800, note: '锅巴焦香，拌开吃' },
        { id: 'wmi_bb8', art: 'noodle', name: '冰镇冷面', emoji: '🍜', fen: 2400, note: '汤底酸甜，解腻正好' },
        { id: 'wmi_bb9', art: 'skewer', name: '烤年糕', emoji: '🍡', fen: 1400, note: '外脆里糯，刷了甜辣酱' },
        { id: 'wmi_bb10', art: 'liangban', name: '蒜蓉辣酱', emoji: '🫙', fen: 400, note: '一小碟，蘸什么都可以' }
      ]
    },
    {
      id: 'wms_cantonese', name: '粤式小馆', icon: '🦆', cat: '正餐',
      note: '清蒸白灼，吃的是食材本身的鲜。',
      items: [
        { id: 'wmi_ca1', art: 'chicken', name: '白切鸡', emoji: '🍗', fen: 4800, note: '皮爽肉嫩，姜葱蓉另给', tag: '招牌' },
        { id: 'wmi_ca2', art: 'braised', name: '脆皮烧鹅', emoji: '🍖', fen: 6800, note: '酸梅酱配着吃，不腻' },
        { id: 'wmi_ca3', art: 'steamer', name: '豉汁蒸排骨', emoji: '🍖', fen: 3800, note: '豆豉香，排骨蒸得脱骨' },
        { id: 'wmi_ca4', art: 'shrimp', name: '鲜虾肠粉', emoji: '🍤', fen: 2600, note: '粉皮薄，酱油是甜口的' },
        { id: 'wmi_ca5', art: 'dumpling', name: '虾饺皇', emoji: '🥟', fen: 2800, note: '一笼四只，皮透能看见虾' },
        { id: 'wmi_ca6', art: 'friednoodle', name: '干炒牛河', emoji: '🍜', fen: 3200, note: '锅气足，河粉不碎' },
        { id: 'wmi_ca7', art: 'fish', name: '清蒸鲈鱼', emoji: '🐟', fen: 5800, note: '只放葱姜和热油，肉嫩' },
        { id: 'wmi_ca8', art: 'claypot', name: '腊味煲仔饭', emoji: '🍚', fen: 3600, note: '锅巴给你留着，浇汁再拌' },
        { id: 'wmi_ca9', art: 'pudding', name: '双皮奶', emoji: '🍮', fen: 1600, note: '奶皮厚，甜得不冲' },
        { id: 'wmi_ca10', art: 'congee', name: '艇仔粥', emoji: '🍲', fen: 2200, note: '料给得足，粥底绵' }
      ]
    },
    {
      id: 'wms_seafood', name: '海鲜排档', icon: '🦐', cat: '正餐',
      note: '当天到货，现捞现做，鲜得很直接。',
      items: [
        { id: 'wmi_se1', art: 'shrimp', name: '蒜蓉粉丝扇贝', emoji: '🦪', fen: 4800, note: '六只，粉丝吸饱汁', tag: '招牌' },
        { id: 'wmi_se2', art: 'shrimp', name: '白灼基围虾', emoji: '🦐', fen: 5600, note: '只蘸酱油芥末，肉弹' },
        { id: 'wmi_se3', art: 'fish', name: '清蒸梭子蟹', emoji: '🦀', fen: 8800, note: '蟹黄满，姜茶一并给' },
        { id: 'wmi_se4', art: 'potside', name: '辣炒花蛤', emoji: '🍤', fen: 3200, note: '吐净沙，辣度可调' },
        { id: 'wmi_se5', art: 'tempura', name: '椒盐皮皮虾', emoji: '🦐', fen: 7800, note: '壳酥，虾肉还是嫩的' },
        { id: 'wmi_se6', art: 'shrimp', name: '现开生蚝', emoji: '🦪', fen: 6800, note: '挤点柠檬汁就好，别过火' },
        { id: 'wmi_se7', art: 'skewer', name: '铁板鱿鱼', emoji: '🦑', fen: 3600, note: '孜然香，须部分最入味' },
        { id: 'wmi_se8', art: 'friedrice', name: '紫菜炒饭', emoji: '🍚', fen: 2400, note: '紫菜脆，米粒分明' },
        { id: 'wmi_se9', art: 'broth', name: '手打鱼丸汤', emoji: '🍲', fen: 2200, note: '鱼丸弹得起来，汤清' },
        { id: 'wmi_se10', art: 'soda', name: '冰镇酸梅汤', emoji: '🧃', fen: 900, note: '配海鲜解腻，自己熬的' }
      ]
    },
    {
      id: 'wms_coffee', name: '街角咖啡', icon: '☕', cat: '饮品',
      note: '豆子一周一烘，奶泡打得很轻。',
      items: [
        { id: 'wmi_co1', art: 'coffee', name: '冰美式', emoji: '🧊', fen: 1600, note: '双份浓缩，苦得干净', tag: '招牌' },
        { id: 'wmi_co2', art: 'latte', name: '燕麦拿铁', emoji: '🥛', fen: 2200, note: '燕麦奶自带谷香，不抢咖啡味' },
        { id: 'wmi_co3', art: 'coffee', name: '卡布奇诺', emoji: '☕', fen: 2000, note: '奶泡厚，撒了一点可可粉' },
        { id: 'wmi_co4', art: 'latte', name: 'Dirty', emoji: '🥤', fen: 2400, note: '热浓缩沉在冰奶上，大口喝' },
        { id: 'wmi_co5', art: 'tea', name: '手冲单品', emoji: '🫖', fen: 3200, note: '当天一支浅烘，果酸清亮' },
        { id: 'wmi_co6', art: 'icedtea', name: '冷萃咖啡', emoji: '🧃', fen: 2400, note: '泡了十二小时，顺滑不酸' },
        { id: 'wmi_co7', art: 'latte', name: '抹茶拿铁', emoji: '🍵', fen: 2400, note: '抹茶微苦，奶甜压得住' },
        { id: 'wmi_co8', art: 'croissant', name: '肉桂卷', emoji: '🥐', fen: 1800, note: '现烤，肉桂糖霜还热着' },
        { id: 'wmi_co9', art: 'cake', name: '巴斯克芝士', emoji: '🍰', fen: 2600, note: '中间流心，焦香边别挑掉' },
        { id: 'wmi_co10', art: 'soda', name: '气泡美式', emoji: '🫧', fen: 2000, note: '气泡冲淡苦味，夏天喝正好' }
      ]
    },
    {
      id: 'wms_vegan', name: '青菜食堂', icon: '🥬', cat: '轻食',
      note: '一桌素菜，做得比荤菜还认真。',
      items: [
        { id: 'wmi_ve1', art: 'mapo', name: '素麻婆豆腐', emoji: '🍲', fen: 2200, note: '花椒香，豆腐嫩，不辣胃', tag: '招牌' },
        { id: 'wmi_ve2', art: 'greens', name: '香菇油菜', emoji: '🥬', fen: 1800, note: '香菇鲜，菜心焯得脆' },
        { id: 'wmi_ve3', art: 'eggplant', name: '素地三鲜', emoji: '🍆', fen: 2200, note: '茄子吸足汁，土豆绵' },
        { id: 'wmi_ve4', art: 'bao', name: '素春卷', emoji: '🥟', fen: 1600, note: '炸得脆，馅是粉丝和白菜' },
        { id: 'wmi_ve5', art: 'creamsoup', name: '菌菇浓汤', emoji: '🍲', fen: 2000, note: '三种菌菇打底，喝着暖' },
        { id: 'wmi_ve6', art: 'salad', name: '藜麦沙拉', emoji: '🥗', fen: 2600, note: '藜麦煮得松，油醋汁另放' },
        { id: 'wmi_ve7', art: 'creamsoup', name: '南瓜浓汤', emoji: '🎃', fen: 1800, note: '南瓜煮化，不加糖也甜' },
        { id: 'wmi_ve8', art: 'grainbowl', name: '杂粮饭', emoji: '🍚', fen: 600, note: '糙米和小米一起焖，有嚼头' },
        { id: 'wmi_ve9', art: 'liangban', name: '凉拌木耳', emoji: '🥬', fen: 1200, note: '酸辣爽口，蒜放得足' },
        { id: 'wmi_ve10', art: 'redbeanSoup', name: '红豆薏米粥', emoji: '🫘', fen: 1400, note: '豆子煮软，颗粒还分明' }
      ]
    },
    {
      id: 'wms_latenight', name: '凌晨面摊', icon: '🍜', cat: '夜宵',
      note: '夜里也亮着灯，给刚下班的人煮一碗。',
      items: [
        { id: 'wmi_la1', art: 'noodle', name: '红烧牛肉面', emoji: '🍜', fen: 2800, note: '牛腱炖烂，汤浓不咸', tag: '招牌' },
        { id: 'wmi_la2', art: 'drynoodle', name: '葱油拌面', emoji: '🍜', fen: 1600, note: '葱熬到发焦，香得简单' },
        { id: 'wmi_la3', art: 'noodle', name: '雪菜肉丝面', emoji: '🍜', fen: 2200, note: '雪菜咸香，汤头清爽' },
        { id: 'wmi_la4', art: 'fen', name: '酸辣粉', emoji: '🍜', fen: 1800, note: '粉滑，酸辣开胃' },
        { id: 'wmi_la5', art: 'egg', name: '卤蛋', emoji: '🥚', fen: 300, note: '泡了一夜，切两半' },
        { id: 'wmi_la6', art: 'luwei', name: '卤香干', emoji: '🫘', fen: 500, note: '浸透卤汁，越嚼越香' },
        { id: 'wmi_la7', art: 'greens', name: '烫青菜', emoji: '🥬', fen: 1000, note: '淋一点生抽和热油' },
        { id: 'wmi_la8', art: 'dumpling', name: '煎饺', emoji: '🥟', fen: 1800, note: '底脆，一盘六只' },
        { id: 'wmi_la9', art: 'friednoodle', name: '夜宵炒面', emoji: '🍜', fen: 2200, note: '锅气足，配一碟醋' },
        { id: 'wmi_la10', art: 'soda', name: '深夜酸梅汤', emoji: '🧃', fen: 800, note: '自己熬的，解腻又醒神' }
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

  /* ---------- 外卖「现在正合适」货架（2026-12-04） ----------
     照商场那套：tag 只开一屏，一次抽 2~10 道、10 分钟冷却、我自己抽／请 TA 挑。
     外卖的购物车与结算是**按店各一辆**，所以这里不跨店拼单：先按当前时段挑一家
     有 ≥2 道应景菜的店，再从这家挑 2~10 道——点行＝加进这家店的车，结算照旧。
     账按人一本：{ shopId, ids:[wmi_…], at, by }；at 存绝对时刻，不存倒计时。 */
  XZ.TAKEOUT_NOW_MIN = 2;
  XZ.TAKEOUT_NOW_MAX = 10;
  /* 出厂冷却 0＝无冷却；真冷却读 XZ.drawCoolMs()（回复设置里可手填分钟）。 */
  XZ.TAKEOUT_NOW_COOL = 0;
  XZ.TAKEOUT_NOW_OK_PCT = 70;
  XZ.TAKEOUT_NOW_RULES = {
    late: {
      cats: ['夜宵', '汤粥', '面食', '小吃'],
      words: ['粥', '面', '汤', '烤', '炸', '豆浆', '馄饨', '饺', '包', '炒饭', '炒面', '关东煮', '卤', '暖'],
      not: ['沙拉', '轻食', '冰淇淋', '雪糕']
    },
    morning: {
      cats: ['汤粥', '小吃', '面食', '甜点'],
      words: ['粥', '豆浆', '油条', '包', '饺', '面', '蛋', '饼', '馒头', '蒸', '早'],
      not: ['辣', '烤串', '炸鸡']
    },
    lunch: {
      cats: ['正餐', '面食', '汤粥', '小吃', '轻食'],
      words: ['饭', '面', '炒', '肉', '鸡', '鱼', '菜', '汤', '套餐', '饺', '包'],
      not: []
    },
    afternoon: {
      cats: ['甜点', '饮品', '轻食', '小吃'],
      words: ['茶', '奶', '甜', '果', '汁', '冰', '沙', '布丁', '蛋糕', '糖水', '西米', '芋', '芒果'],
      not: []
    },
    dinner: {
      cats: ['正餐', '面食', '汤粥', '夜宵', '小吃', '轻食'],
      words: ['饭', '面', '锅', '肉', '鸡', '鱼', '菜', '汤', '烤', '炒', '饺', '包'],
      not: []
    }
  };
  XZ.takeoutNowSlot = function (d) {
    var h = (d || new Date()).getHours();
    if (h < 5) return 'late';
    if (h < 10) return 'morning';
    if (h < 14) return 'lunch';
    if (h < 17) return 'afternoon';
    if (h < 22) return 'dinner';
    return 'late';
  };
  XZ.takeoutNowScene = function () {
    return XZ.giftNowScene ? XZ.giftNowScene() : '现在';
  };
  XZ.takeoutNowPool = function () {
    var slot = XZ.takeoutNowSlot();
    var rule = XZ.TAKEOUT_NOW_RULES[slot] || XZ.TAKEOUT_NOW_RULES.lunch;
    var season = XZ.giftNowSeason ? XZ.giftNowSeason() : '';
    var not = (rule.not || []).slice();
    if (season === 'winter') not = not.concat(['冰镇', '冰凉', '冰粉', '冰淇淋', '雪糕', '冷面', '凉皮']);
    if (season === 'summer') not = not.concat(['火锅', '砂锅', '热汤', '羊汤']);
    var out = [];
    XZ.takeoutShops().forEach(function (shop) {
      if (!shop.custom && rule.cats.indexOf(shop.cat) < 0) return;
      var items = shop.items.filter(function (it) {
        var hay = (it.name || '') + ' ' + (it.note || '') + ' ' + (it.cat || '') + ' ' +
          (shop.name || '') + ' ' + (shop.cat || '') + ' ' + (shop.note || '');
        for (var n = 0; n < not.length; n++) {
          if (hay.indexOf(not[n]) >= 0) return false;
        }
        for (var i = 0; i < rule.words.length; i++) {
          if (hay.indexOf(rule.words[i]) >= 0) return true;
        }
        return false;
      });
      if (items.length >= XZ.TAKEOUT_NOW_MIN) out.push({ shopId: shop.id, items: items });
    });
    /* 规则太窄时退回「店里至少两道菜」，保证这一架不会空着。 */
    if (!out.length) {
      XZ.takeoutShops().forEach(function (shop) {
        if (shop.items.length >= XZ.TAKEOUT_NOW_MIN) {
          out.push({ shopId: shop.id, items: shop.items.slice() });
        }
      });
    }
    return out;
  };
  XZ.takeoutNowOf = function (cid) {
    var id = cid || XZ.contactId();
    if (!XZ.data.takeoutNow || typeof XZ.data.takeoutNow !== 'object') XZ.data.takeoutNow = {};
    var one = XZ.data.takeoutNow[id];
    if (!one || typeof one !== 'object') one = XZ.data.takeoutNow[id] = {};
    one.shopId = typeof one.shopId === 'string' ? one.shopId : '';
    if (!Array.isArray(one.ids)) one.ids = [];
    one.ids = one.ids.filter(function (x) { return typeof x === 'string' && x; });
    if (typeof one.at !== 'number' || !isFinite(one.at)) one.at = 0;
    if (one.by !== 'me' && one.by !== 'ta') one.by = one.at ? 'ta' : '';
    return one;
  };
  XZ.takeoutNowAt = function (cid) {
    return (XZ.takeoutNowOf(cid) || {}).at || 0;
  };
  XZ.takeoutNowGoods = function (cid) {
    var one = XZ.takeoutNowOf(cid);
    var shop = XZ.takeoutShop(one.shopId);
    if (!shop) return { shop: null, items: [] };
    var map = {};
    shop.items.forEach(function (it) { if (it && it.id) map[it.id] = it; });
    return { shop: shop, items: one.ids.map(function (id) { return map[id]; }).filter(Boolean) };
  };
  XZ.takeoutNowDraw = function (cid, who) {
    var id = cid || XZ.contactId();
    var one = XZ.takeoutNowOf(id);
    var groups = XZ.takeoutNowPool();
    if (!groups.length) return { ok: false, why: 'empty' };
    /* 换一家：上一回那家先让开，只有一家可选时才回它。 */
    var cand = groups.filter(function (g) { return g.shopId !== one.shopId; });
    if (!cand.length) cand = groups;
    var total = cand.reduce(function (n, g) { return n + g.items.length; }, 0);
    var r = Math.random() * total, pick = cand[cand.length - 1];
    for (var g = 0; g < cand.length; g++) {
      if (r < cand[g].items.length) { pick = cand[g]; break; }
      r -= cand[g].items.length;
    }
    var prev = {};
    one.ids.forEach(function (x) { prev[x] = 1; });
    var src = pick.items.filter(function (it) { return !prev[it.id]; });
    if (src.length < XZ.TAKEOUT_NOW_MIN) src = pick.items.slice();
    var want = Math.min(XZ.TAKEOUT_NOW_MAX,
      Math.max(XZ.TAKEOUT_NOW_MIN, XZ.TAKEOUT_NOW_MIN +
        Math.floor(Math.random() * (XZ.TAKEOUT_NOW_MAX - XZ.TAKEOUT_NOW_MIN + 1))));
    var n = Math.min(want, src.length);
    for (var i = 0; i < n; i++) {
      var j = i + Math.floor(Math.random() * (src.length - i));
      var tmp = src[i]; src[i] = src[j]; src[j] = tmp;
    }
    one.shopId = pick.shopId;
    one.ids = src.slice(0, n).map(function (it) { return it.id; });
    one.at = Date.now();
    one.by = who === 'me' ? 'me' : 'ta';
    XZ.touch();
    return { ok: true, n: n, shopId: pick.shopId };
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
    if (XZ.featOn && !XZ.featOn('takeout')) return false;
    var c = cid || XZ.contactId();
    var all = XZ.data.takeout;
    var list = (all && Array.isArray(all[c])) ? all[c] : [];
    var now = Date.now(), changed = false;
    var msgs = (XZ.chat(c).msgs || []);
    var seenOrder = {};
    list.forEach(function (o) {
      if (!o || !o.id) return;
      seenOrder[o.id] = 1;
      var st = XZ.takeoutStatusAt(o, now);
      var m = null;
      for (var mi = msgs.length - 1; mi >= 0; mi--) {
        if (msgs[mi] && msgs[mi].takeout && msgs[mi].takeout.id === o.id) { m = msgs[mi]; break; }
      }
      /* 订单那边已经推到 arrived、卡片快照还停在 placed（老档/多页合并/中途被写坏）：
         以前 st===o.status 直接 return，卡片就永远停在「商家接单中」。两边逐拍对齐。 */
      if (m && m.takeout.status !== st) {
        m.takeout.status = st;
        if (st === 'arrived') m.takeout.arrivedAt = now;
        changed = true;
      }
      if (st === o.status) return;
      o.status = st;
      changed = true;
      if (st === 'arrived' && !o.replied) {
        try {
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
        } catch (e) {}
      }
    });
    /* 账本里已经没有这单了（老档/清理过 orders）但聊天里卡片还在：按卡片自己的 stepAt 继续推到 arrived，
       免得历史小票永远卡在「接单中」。没有 order 就不补回执与通知，只改卡面状态。 */
    msgs.forEach(function (m) {
      if (!m || m.kind !== 'takeout' || !m.takeout || !m.takeout.id || seenOrder[m.takeout.id]) return;
      var st2 = XZ.takeoutStatusAt(m.takeout, now);
      if (st2 !== m.takeout.status) {
        m.takeout.status = st2;
        if (st2 === 'arrived') m.takeout.arrivedAt = now;
        changed = true;
      }
    });
    if (changed) XZ.touch();
    return changed;
  };
  XZ.takeoutSettleAll = function () {
    var t = XZ.data.takeout;
    var any = false, seen = {};
    if (t && typeof t === 'object') {
      Object.keys(t).forEach(function (cid) {
        seen[cid] = 1;
        if (Array.isArray(t[cid]) && XZ.takeoutSettle(cid)) any = true;
      });
    }
    /* 账本里没有这一位/这一位订单桶丢了，但聊天里还有小票卡：也进去把卡面推到该到的状态。 */
    Object.keys((XZ.data && XZ.data.chats) || {}).forEach(function (cid) {
      if (seen[cid]) return;
      var ms = (XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
      var has = false;
      for (var i = 0; i < ms.length; i++) { if (ms[i] && ms[i].kind === 'takeout' && ms[i].takeout) { has = true; break; } }
      if (has && XZ.takeoutSettle(cid)) any = true;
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
      pct: mailNum(c.pct, 0, 100, 15),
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
  /* 这一拍做了什么：{ ordered:cid|'', reason:'scheduled'|'night'|'off'|'daily'|'busy'|'miss'|'empty'|'' }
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
      /* 到点兑现（2026-12-27，与 asTick 同一口径）：过点的钟不再按 MAIL_GRACE 丢弃，
         iOS 主屏切后台回来照常走夜间/权限/额度/概率闸，只掷一次、最多下一单，随即重排。 */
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
      /* 偶尔只分享（18%）：发一张这家店/这道菜给你看看，不花钱也不下单。 */
      if (XZ.wishTaShare(who, 'takeout')) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'share';
        continue;
      }
      /* 偶尔先问一句（20%）：不直接点，发一张「想让你给我点这个」的心愿卡。
         不占「一天最多 1 顿」的额度（愿望还没兑现），另有 wishTaAsk 一天 1 张。 */
      if (XZ.wishTaTry(who, 'takeout')) {
        root.at[who] = now + takeoutAutoGap(c);
        dirty = true;
        res.reason = res.reason || 'wish';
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
    function add(it, qty) {
      if (!it || picked[it.id]) return;
      picked[it.id] = 1;
      var q = Math.max(1, Math.min(99, Math.round(Number(qty) || 1)));
      items.push({ id: it.id, name: it.name, emoji: it.emoji, fen: it.fen, qty: q, art: it.art || '', imgRef: it.imgRef || '' });
    }
    /* lines ＝心愿卡/求购应下那条路（要按原样几份就几份）；
       itemIds 只有 id，老口径一份。 */
    if (opts.lines && opts.lines.length) {
      opts.lines.forEach(function (l) { add(XZ.takeoutItem(shop.id, l && l.id), l && l.qty); });
    } else if (opts.itemIds && opts.itemIds.length) {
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
    /* to/by/pay（2026-12-04）：TA 请我＝to:'me',by:'ta',pay:'ta'（老口径）；
       我应 TA 的心愿＝to:'ta',by:'me',pay:'me'。钱只在这三格的归属上分，
       小票卡还是同一张。 */
    var to = opts.to === 'ta' ? 'ta' : 'me';
    var by = opts.by === 'me' ? 'me' : 'ta';
    var paySide = opts.pay === 'me' ? 'my' : 'ta';
    var o = XZ.takeoutAdd(cid, {
      id: XZ.uid('wm'), shopId: shop.id, shop: shop.name,
      items: items, fen: fen, note: note, to: to, by: by,
      placedAt: Date.now(), stepAt: stepAt, status: 'placed', replied: false
    });
    /* 付账那位不够也照点（rpAuto 同口径）；另一位一分不动。 */
    XZ.rpWalletAdd(paySide, -fen, cid);
    var txt = shop.name + ' · ' + items.map(function (x) { return x.name; }).join('、');
    XZ.push(by, txt, {
      kind: 'takeout',
      takeout: {
        id: o.id, shopId: shop.id, shop: shop.name, items: items, fen: fen,
        note: note, to: to, by: by, stepAt: stepAt, status: 'placed',
        placedAt: o.placedAt, arrivedAt: 0
      }
    }, cid);
    /* takeoutAdd 的 touch 发生在 push 之前——卡片进 DOM 得靠这一下，别省。 */
    XZ.touch();
    /* 下单卡片落定后，TA 按场景概率补一句：TA 点给我=send；我给 TA 点=out；我自己点=me。 */
    if (XZ.sceneSay) XZ.sceneSay('takeout', cid, {
      dir: by === 'ta' ? 'send' : (to === 'ta' ? 'out' : 'me'),
      delay: 1400 + Math.floor(Math.random() * 1600)
    });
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
    if (XZ.featOn && !XZ.featOn('records')) { rec.unlogged = 1; return rec; }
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
    /* 接通一通电话＝装扮池的一件事（言字卡 call.js _recordCall 同口径，没接通的不算）。 */
    if (rec.outcome === 'answer' && rec.cid && XZ.decoFeed) {
      try { XZ.decoFeed(rec.cid, XZ.DECO_HEAT_CALL, 'call'); } catch (e) {}
    }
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
  /* 「这一枚心跳算不算真心跳」的下限（2026-12-07）：接通那一刻 liveWrite 会同步落一笔
     at≈connAt 的标记，它不是心跳、只是「刚接通」。心跳钟是 5 秒一拍，所以 at 若要被当成
     「活到几时」，至少得比 connAt 晚这么多；只晚几毫秒的那笔一律按「一次心跳都没有」
     处理，否则装 APK／闪退后收口会把整通算成 0 毫秒（用户实报聊天里写 00:00）。 */
  XZ.CALL_SEEN_MIN_MS = 2000;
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
        /* 有真心跳（见 CALL_SEEN_MIN_MS）＝按最后活着的读数；否则退回「重进站那一刻」估，
           不拿「刚接通」那笔假的读数把整通算成 0:00。 */
        var end = Math.max(rec.connAt, seen >= rec.connAt + XZ.CALL_SEEN_MIN_MS ? seen : Math.min(Date.now(), rec.connAt + XZ.CALL_RESUME_MAX_MS));
        var cs = XZ.callCfg(rec.cid);
        var capMs = cs.noAutoHangup ? 0 : Math.max(0.05, cs.callMaxLen) * 60000;
        if (capMs > 0) end = Math.min(end, rec.connAt + capMs);
        rec.endAt = end;
        rec.durationMs = Math.max(0, end - rec.connAt);
      } else {
        rec.outcome = rec.incoming ? 'miss' : 'cancel';
        rec.durationMs = 0;
      }
      /* 补一条聊天记录（2026-12-07 用户：「在通话中被清理/闪退，返回聊天后电话被挂断，
         但聊天界面不显示挂断记录」）：正常挂断那一行是通话层 hangup() 里 line() 落的；
         进程被系统杀掉／崩掉时那一步根本没机会跑，回来账已按 drop/miss/cancel 收口，
         聊天里就只剩空白。收口这一拍补一次——outcome 已经置上，同一条不会补第二遍。 */
      try {
        var ct = XZ.contact && XZ.contact(rec.cid);
        if (ct && XZ.push) {
          var nm = XZ.contactName ? XZ.contactName(rec.cid) : (ct.name || '联系人');
          var txt;
          if (rec.outcome === 'drop') {
            txt = '与 ' + nm + (rec.mode === 'video' ? ' 的视频通话 · ' : ' 的通话 · ') +
              XZ.durText(rec.durationMs / 1000) + '（通话中断）';
          } else if (rec.outcome === 'miss') {
            txt = '与 ' + nm + ' 的来电没接到（通话中断）';
          } else {
            txt = '给 ' + nm + ' 的呼叫中断了';
          }
          XZ.push('system', txt, { t: rec.endAt || Date.now() }, rec.cid);
          if (XZ.touch) XZ.touch();
        }
      } catch (e) {}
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
    /* ⚠ 已退役（2026-12-01）：视频小框掷签 talkEnable/talkMin/talkMax。
       原来 view-chuanxun 的 miniTalkTick 按它每 talkMin~talkMax 秒掷 45%，且**不看 chatMode**——
       「正常聊天」档下小框反倒比「安静档增频」还密（用户：「切了没有实际应用，一直在发消息」）。
       现在通话里的自主说话只有 boostTick 一处（全画面含小框），三格只留在存档口径里给老档读，
       面板上那两行已撤；新档也不再写它们。 */
    talkEnable: true, talkMin: 12, talkMax: 28,
    /* 接通自动播报的默认值（2026-11-21，言字卡 #2087 自动念同口径）：TA 在电话里说的话
       自动念出来（MiniMax，要绑音色）。本通的开关在动作排那枚「声音」上，
       这里只管下一通接通时开不开。 */
    callSpeak: true,
    /* 通话里的动静（2026-11-28 用户口径「通话时应该会增加联系人主动发消息的频率」；
       2026-12-12 三档改造，用户：「通话频率时应该像聊天一样出字，一个字卡可能很多字，
       堆起来几百字非常不合理；原通话频率不要删除，改为高频通话模式」）：
       · decor＝装饰挂机（**出厂默认、第一档**）：通话里不会增加主动开口的频率——通话本身
         不额外加话（当装饰挂着），平时聊天的主动开口照旧；你发消息后也按平时聊天的等待时间回（不压成
         1~2 秒，视频里亲手点「实时回复」才临时快回）；平时聊天里的那路主动开口照旧。
       · normal＝普通通话：通话里 TA **偶尔**主动说一句，按频率档偶尔开口；
         但**按真人聊天的长度出字**——一整张字卡先按句读断句取第一句、再按 callSayMax 硬截，
         一次最多一句话（见 XZ.callSayText）。字幕＋聊天页＋rec.lines 留底＋自动念共用 taSayLine。
       · boost＝高频通话：一次照旧吐整张字卡，偶尔想连着说几句、堆成一段的走这档；
         频率与普通通话共用同一套（同样偶尔开口、不刷屏），不是刷屏模式。
       normal 与 boost 通话期间平时那路「TA 主动开口」（asTick）都先让过去（reason:'call'）——
       劲头灌进这通电话；两档全画面都跑（全屏/舞台/小卡）；群通话与夜里（nightOn）不参与。
       三档顺序（胶囊/设置/换档同口径）：装饰挂机 decor → 普通通话 normal → 高频通话 boost → 装饰挂机。
       频率档（2026-11-30 用户口径「多种频率，联系人自行选择」，normal/boost 共用）：
       boostStyle: auto＝各联系人用自己挑的那档（默认，签在 data.callBoostBy）；
       chatty 话痨 / steady 不紧不慢 / quiet 安静＝钉某一档；custom＝用下面三个数值（＝2026-11-28 旧行为）。
       2026-12-18（用户：「高频通话过于高频了，频率应该再调低一点」）：三档与自定义出厂间隔统一
       调稀——话痨 25~60 秒 70%、不紧不慢 60~150 秒 50%、安静 180~480 秒 25%；
       2026-12-23（用户：「高频通话模式太高频了，根本不是偶尔主动发消息」）：再整体调稀——
       话痨 60~150 秒 50%、不紧不慢 120~300 秒 35%、安静 240~600 秒 20%，自定义出厂
       120~300 秒 35%；老档停在 60/150/50 的由 load 一次性挪新值（见 callFreqBoot）。
       通话接通后我发消息：普通/高频档很快回（0.6~2 秒），装饰挂机档按平时聊天等待时间回
       （2026-12-24；见 view-chuanxun planNormal 的 callFastReply / callModeTalks）。 */
    chatMode: 'decor', boostMin: 120, boostMax: 300, boostProb: 35,
    boostStyle: 'auto',
    /* 普通通话频率「一句话多长」（2026-12-12）：只在 chatMode='normal' 生效。
       一整张字卡先按句读（。！？；，、换行）断句取第一句，仍超过这个字数就硬截并补省略号；
       范围 8~200 字，出厂 32（正常人一句话的长度）。高频 boost 档完全不看它。 */
    callSayMax: 32,
    /* 通话里换档（2026-12-07 用户口径「有概率触发联系人切换通话增频和正常聊天……发送系统消息」；
       2026-12-18 用户：「现在通话有三个模式啊，应该联系人都可以更换。但是联系人更换这个模式，
       要是这个小概率事件，你把概率设置太高了」）：通话接着的时候，我在这一位的聊天里发消息、
       或 TA 自己说了话（XZ.push 里 from='me'/'ta' 各掷一次），掷中 modeFlipProb 就由 TA 自己
       把这一位的 chatMode 顺着「普通 → 高频 → 不加频 → 普通」换到下一档，并在聊天里落一条
       系统消息（XZ.callFlipMaybe / callFlipDo，见 callBoostOf 之后那段）。
       出厂 10%→2%（小概率事件）；老档停在 10 的由 load 一次性挪到 2（见 callFreqBoot）。
       modeFlipEnable:false＝这一位没这个权限（通话设置里按人关；全局关＝都不翻）。 */
    modeFlipEnable: true, modeFlipProb: 2,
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
      /* chatMode 白名单（2026-12-12 三档）：normal 普通（出厂）/ boost 高频（原增频）/ decor 不加频。
         老档里没有 normal、只有 'boost'/'decor' 的照旧认；怪话回落出厂 normal。 */
      else if (k === 'chatMode') out[k] = ['normal', 'boost', 'decor'].indexOf(c[k]) >= 0 ? c[k] : 'decor';
      else if (k === 'boostStyle') out[k] = ['auto', 'chatty', 'steady', 'quiet', 'custom'].indexOf(c[k]) >= 0 ? c[k] : 'auto';
      else if (k === 'callSayMax') out[k] = callNum(c[k], def, 8, 200, true);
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

  /* 这一档会不会在通话里说话（2026-12-12 三档改造）：normal 普通 / boost 高频都说话，
     decor 装饰挂机（出厂默认）＝通话不增加主动开口频率、通话本身不额外加话（平时聊天的
     主动开口照旧）。凡是原来写 `chatMode === 'boost'` 的「通话要不要额外开口」判断
     一律改走这里，否则普通档会一声不吭。档名对齐 callNorm 白名单，怪话按「不说」处理。 */
  XZ.callTalks = function (mode) { return mode === 'normal' || mode === 'boost'; };

  /* 普通通话频率「按真人一句话出字」（2026-12-12 用户口径）：一整张字卡可能几十上百字，
     高频档照旧整张吐；普通档先按句读断句取第一句，仍超过 callSayMax 再硬截并补省略号。
     —— 只处理展示文本，不动 XZ.pick 的防重复窗口，也不改存档。
     断句标点取中英文常见句读（。！？；!?;，,、\n）；句末标点一并带上，读着才像说完整的一句。
     ⚠ 高频 boost 档调用方根本不调这个函数，行为逐字不变。 */
  XZ.callSayText = function (text, cid) {
    var s = String(text == null ? '' : text);
    var c = XZ.callCfg(cid || undefined);
    var max = Math.max(8, Math.min(200, Math.round(Number(c.callSayMax) || 32)));
    /* 断句：取到第一个句读标点（含标点）为止；没有就整段。
       句读含中英文常见标点（。！？；!?，,、\n），英文逗号也断（聊天里常见）。 */
    var cut = -1;
    for (var i = 0; i < s.length; i++) {
      if ('。！？；!?，,、\n'.indexOf(s.charAt(i)) >= 0) { cut = i + 1; break; }
    }
    var one = cut > 0 ? s.slice(0, cut) : s;
    one = one.replace(/^[\s　]+|[\s　]+$/g, '');
    if (!one) return '';
    if (one.length > max) {
      var head = one.slice(0, max).replace(/[\s　]+$/g, '');
      /* 别让截断落在句读上导致「好，…」这种重复标点。 */
      head = head.replace(/[，,、；;。！？!?]+$/g, '');
      return head + '…';
    }
    return one;
  };

  /* ---------- 通话里的动静·频率档（2026-11-30 用户口径「多种频率，联系人自行选择」）----------
     三档频率＋自定义（2026-12-18 用户：「高频通话过于高频了，频率应该再调低一点」；
     2026-12-23 用户：「高频通话模式太高频了，根本就不是偶尔主动发消息」→ 再整体调稀）：
       chatty 话痨       隔 60~150 秒掷 50%
       steady 不紧不慢   隔 120~300 秒掷 35%
       quiet  安静       隔 240~600 秒掷 20%
     boostStyle='auto'（出厂）＝每位联系人用自己挑的那档：签存 data.callBoostBy[cid]，
     首次读到时加权随机落签（不紧不慢 40 / 安静 45 / 话痨 15）并落盘，之后不再重挑；
     boostStyle='chatty'/'steady'/'quiet'＝钉某一档（全局钉＝大家都这档，按人钉＝只这一位）；
     boostStyle='custom'＝按 boostMin~boostMax~boostProb 数值（＝2026-11-28 旧行为，
     量具要做「档位真生效」的反向对照就钉它）。
     唯一解析口 XZ.callBoostOf(cid)：boostTick / 设置面板 / 试一通 / 模式中心只认这里，
     不许各处自己拿 boostMin 拼一遍。不传 cid＝全局视角（auto 报「各挑各的」，按 steady 报数）。 */
  XZ.CALL_BOOST_STYLES = {
    chatty: { name: '话痨', hint: '隔 60~150 秒掷一次、50% 开口，算是三档里最常见的', min: 60, max: 150, prob: 50 },
    steady: { name: '不紧不慢', hint: '隔 120~300 秒掷一次、35% 开口，偶尔说一句', min: 120, max: 300, prob: 35 },
    quiet: { name: '安静', hint: '隔 240~600 秒掷一次、20% 开口，多数时候陪着', min: 240, max: 600, prob: 20 }
  };
  /* 这位自己挑的档（懒签）：没挑过＝加权随机落一签并落盘；挑过＝原样返回，不重挑。 */
  XZ.callBoostPick = function (cid) {
    if (!cid) return 'steady';
    var b = XZ.data.callBoostBy = (XZ.data.callBoostBy && typeof XZ.data.callBoostBy === 'object' &&
      !Array.isArray(XZ.data.callBoostBy)) ? XZ.data.callBoostBy : {};
    if (b[cid] && XZ.CALL_BOOST_STYLES[b[cid]]) return b[cid];
    var r = Math.random();
    var pick = r < 0.40 ? 'steady' : r < 0.85 ? 'quiet' : 'chatty';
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

  /* ---------- 通话里换档（2026-12-07 用户口径）----------
     掷点只在 XZ.push 一处（core.js）：通话接着的时候，我在这位联系人聊天里发的消息
     （from:'me'）与 TA 自己说的话（from:'ta'——增频档 boostTick 的句子、平时那路主动开口、
     回话都算）各掷一次；系统消息（from:'system'）不掷，翻档自己落的那条也不会递归。
     掷中＝TA 自己把这一位的 chatMode 顺着三档循环「装饰挂机 decor → 普通通话 normal →
     高频通话 boost → 装饰挂机 decor」换到下一档（与通话页胶囊同一顺序、同一本账：没单独账顺手开一本，换完落盘），
     并在这位联系人的聊天里落一条系统消息；通话页那枚胶囊听 xz:call-mode-flip
     跟着翻面＋按新档重排说话钟（view-chuanxun 只听不动手，判定与落账全在 core）。
     纪律：
       · 群不参与（增频对群本就空转，群通话也不摆胶囊，同一口径）；
       · modeFlipEnable:false＝这一位没这个权限（通话设置里关；全局关＝谁都不翻）；
       · 换完至少隔 CALL_FLIP_COOL_MS（2 分钟）才可能再换——免得一句换过去、下一句又换回来；
       · navigator.webdriver 不掷：几十支量具都在数聊天条数，随机系统行会假红
         （与泡泡 taMaybe 同纪律）。量具走 XZ.callFlipDo（强制口）或 callFlipMaybe(…,true)。 */
  XZ.CALL_FLIP_COOL_MS = 120000;
  var callFlipLast = 0;
  XZ.CALL_FLIP_SAY = {
    toDecor: ['电话里有点吵，还是打字说吧。', '先不说了，你打字吧，我看着。'],
    /* 2026-12-12：翻回「说话档」不再固定 boost 高频；2026-12-18 三档循环后按落到的档分池。 */
    toNormal: ['还是像平时那样一句一句聊吧。', '照普通通话的节奏来，慢慢说就好。'],
    toBoost: ['光打字没劲，电话里我多跟你说几句。', '想多听你说会儿，电话里我多说几句。']
  };
  /* 强制口：不看权限、不掷概率、不理冷却（量具与试一通走这里）；群照样不翻。
     返回换到的档（'decor'/'normal'/'boost'），没换成返回 ''。
     2026-12-23 三档循环：装饰挂机 → 普通通话 → 高频通话 → 装饰挂机（第一档＝默认；与通话页胶囊一致）。 */
  XZ.callFlipDo = function (cid, cause) {
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return '';
    var cur = XZ.callCfg(cid).chatMode;
    if (cur !== 'normal' && cur !== 'boost' && cur !== 'decor') cur = 'decor';
    var next = cur === 'decor' ? 'normal' : cur === 'normal' ? 'boost' : 'decor';
    try {
      if (!XZ.callOwn(cid)) XZ.callOwnSet(cid, true);
      XZ.callSet({ chatMode: next }, cid);
    } catch (e) { return ''; }
    callFlipLast = Date.now();
    var say = next === 'decor' ? XZ.CALL_FLIP_SAY.toDecor
            : next === 'boost' ? XZ.CALL_FLIP_SAY.toBoost : XZ.CALL_FLIP_SAY.toNormal;
    try {
      XZ.push('system', say[Math.floor(Math.random() * say.length)],
        { callFlip: true, mode: next, cause: cause || '' }, cid);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    try {
      document.dispatchEvent(new CustomEvent('xz:call-mode-flip', { detail: { cid: cid, mode: next } }));
    } catch (e) {}
    return next;
  };
  /* 掷点口：闸门（在通话／有权限／不在冷却／掷中）全过才翻。
     force＝量具强掷（免 webdriver 与概率，冷却也免——闸门顺序就是先查它）。 */
  XZ.callFlipMaybe = function (cid, cause, force) {
    if (!cid) return '';
    var cst = XZ.callState && XZ.callState();
    if (!cst || cst.state !== 'connected' || cst.cid !== cid) return '';
    var c = XZ.callCfg(cid);
    if (!c.modeFlipEnable) return '';
    if (!force) {
      if (typeof navigator !== 'undefined' && navigator.webdriver) return '';
      if (Date.now() - callFlipLast < XZ.CALL_FLIP_COOL_MS) return '';
      if (Math.random() * 100 >= c.modeFlipProb) return '';
    }
    return XZ.callFlipDo(cid, cause);
  };
  /* 接通问候的取卡池：先语音（真有声，照言字卡 voiceGreet 抽语音字卡），
     语音一张都没有才回落主字卡文本（字幕照出、没有声）。
     口径照 XZ.pickCatAt（停用的组抽不到、私有册子不进、专属只给这一位）；
     要「一手 n 张不重样」＝整池收齐再洗，不能一张一张掷。 */
  XZ.callGreetPool = function (cid, n) {
    if (XZ.featOn && !XZ.featOn('lib')) return [];
    var who = cid || XZ.contactId();
    n = Math.max(1, Math.round(Number(n) || 1));
    var voice = [];
    var inDrawer = XZ.drawerFilter(who);
    XZ.groups().forEach(function (g) {
      if (!g || g.category !== '语音' || g.private) return;
      if (!XZ.groupUsableFor(g, who)) return;
      (g.cards || []).forEach(function (c) {
        if (XZ.cardIsOff(g, c) || !inDrawer(g, c)) return;
        if (typeof c === 'string' && c.indexOf(XZ.IDB_PREFIX) === 0) voice.push(c.slice(XZ.IDB_PREFIX.length));
      });
    });
    var out = [], i, j, t;
    if (voice.length && (!XZ.featOn || XZ.featOn('mic'))) {
      for (i = voice.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = voice[i]; voice[i] = voice[j]; voice[j] = t; }
      voice.slice(0, n).forEach(function (k) {
        out.push({ voice: true, media: k, text: '', dur: 1 + Math.floor(Math.random() * 9) });
      });
      return out;
    }
    for (i = 0; i < n; i++) { t = XZ.pick('main', who); if (!t) break; out.push({ voice: false, text: t }); }
    return out;
  };

  /* TA 来电的排期（言字卡 _scheduleNextIncomingCall 同口径）：排「下一次」的绝对时刻，
     不用 setTimeout——刷新/切后台钟死了账还在。到点触发在 view-chuanxun 的 XZ.callTick
     （30 秒一拍的心跳里调），这里只管写钟。 */
  XZ.callSchedule = function (cid) {
    if (XZ.featOn && !XZ.featOn('callset')) {
      if (XZ.data) XZ.data.callAt = 0;
      return 0;
    }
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
    /* 已读时刻至少盖过这一本里最后一条消息的 t：设备时钟被调过/导入过更快设备的档时，
       m.t 可能比本机 now 还大，只写 now 会让那几条永远算未读（切过去看了也清不掉）。 */
    var ms = (XZ.data.chats && XZ.data.chats[id] && Array.isArray(XZ.data.chats[id].msgs)) ? XZ.data.chats[id].msgs : [];
    for (var i = 0; i < ms.length; i++) {
      var mt = Number((ms[i] && ms[i].t) || 0);
      if (mt >= now) now = mt + 1;
    }
    XZ.data.seen['chat:' + id] = now;
    XZ.data.seen.chuanxun = Math.max(Number(XZ.data.seen.chuanxun) || 0, now);
    XZ.save();
    if (XZ.apkKeepBarSync) { try { XZ.apkKeepBarSync({ cid: id }); } catch (e) {} }
    return true;
  };
  XZ.chatUnread = function (cid) {
    var id = cid || XZ.contactId();
    if (!id) return 0;
    var seenMap = XZ.data.seen || {};
    var seen = seenMap['chat:' + id];
    /* 老档只有全站那一枚 seen.chuanxun、没有分人键：单联系人时照旧回落它。
       多联系人时**不能**回落（2026-12-03 用户报「缺少未读数字」）：别的聊天页每落一笔
       都会 markChatSeen 把 chuanxun 顶到「刚刚」，等于把其他联系人的未读一起抹成 0。
       没分人键＝这一位还没被打开过，未读就从 TA 说过的全部算起。 */
    if (!seen && XZ.contacts().length <= 1) seen = seenMap.chuanxun || 0;
    seen = seen || 0;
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
    if (typeof s !== 'string' || !/^data:(image|audio|font)\//i.test(s)) return null;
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
  /* 把 Uint8Array 编成 base64（分块拼，别用 apply 把整个大文件摊进参数栈）。 */
  function bytesToBase64(u8) {
    var s = '', CH = 0x8000, i;
    for (i = 0; i < u8.length; i += CH) {
      s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    }
    return btoa(s);
  }
  function blobToDataUrl(b, done) {
    var fin = false, timer = 0;
    function end(s) {
      if (fin) return;
      fin = true;
      if (timer) { try { clearTimeout(timer); } catch (e) {} timer = 0; }
      done(s);
    }
    function viaFR() {
      try {
        var fr = new FileReader();
        /* 个别安卓 WebView（小米 17T Pro 等新系统）从 IDB 读出的 Blob 在
           FileReader.readAsDataURL 上会失败或一直不回调：给一个超时，
           转不出来就把原生 Blob 交回调用方（media.url 会退成 objectURL，图照旧看得见）。 */
        timer = setTimeout(function () { try { fr.abort(); } catch (e) {} end(''); }, 1600);
        fr.onload = function () { end(String(fr.result || '')); };
        fr.onerror = function () { end(''); };
        fr.onabort = function () { end(''); };
        fr.readAsDataURL(b);
      } catch (e) { end(''); }
    }
    /* 2026-12-19（摩托罗拉 G100 传字体卡住）：个别 WebView 的 FileReader
       对用户选的文件/本机 Blob 会失败或挂死；有 Blob.arrayBuffer 就走字节
       直读再 base64，FileReader 只作旧环境兜底。 */
    if (b && typeof b.arrayBuffer === 'function') {
      timer = setTimeout(function () { end(''); }, 8000);
      Promise.resolve(b.arrayBuffer()).then(function (buf) {
        if (fin) return;
        try {
          end('data:' + ((b && b.type) || 'application/octet-stream') + ';base64,' +
            bytesToBase64(new Uint8Array(buf)));
        } catch (e) { end(''); }
      }, function () {
        if (fin) return;
        if (timer) { try { clearTimeout(timer); } catch (e) {} timer = 0; }
        viaFR();
      });
      return;
    }
    viaFR();
  }
  /* 读用户选中的文本文件：优先 Blob.text() / arrayBuffer()+TextDecoder，
     避开个别安卓 WebView 会失败或一直不回调的 FileReader.readAsText
     （2026-12-19 摩托罗拉 G100 传字体 CSS 没反应 / 卡住）；FileReader 只作兜底并带超时。 */
  XZ.readTextFile = function (file) {
    if (!file) return Promise.resolve('');
    function decode(u8) {
      if (typeof TextDecoder !== 'undefined') {
        try { return new TextDecoder('utf-8').decode(u8); } catch (e) {}
      }
      var s = '';
      for (var i = 0; i < u8.length; i += 0x8000) {
        s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      }
      try { return decodeURIComponent(escape(s)); } catch (e2) { return s; }
    }
    function viaAB() {
      if (typeof file.arrayBuffer !== 'function') return Promise.reject(new Error('no arrayBuffer'));
      return Promise.resolve(file.arrayBuffer()).then(function (buf) {
        return decode(new Uint8Array(buf));
      });
    }
    function viaFR() {
      return new Promise(function (res, rej) {
        var r;
        try { r = new FileReader(); } catch (e) { rej(e); return; }
        var fin = false;
        var timer = setTimeout(function () {
          if (fin) return; fin = true;
          try { r.abort(); } catch (e) {}
          rej(new Error('timeout'));
        }, 8000);
        r.onload = function () { if (fin) return; fin = true; clearTimeout(timer); res(String(r.result || '')); };
        r.onerror = function () { if (fin) return; fin = true; clearTimeout(timer); rej(r.error || new Error('read error')); };
        r.onabort = function () { if (fin) return; fin = true; clearTimeout(timer); rej(new Error('abort')); };
        try { r.readAsText(file, 'utf-8'); } catch (e) { clearTimeout(timer); rej(e); }
      });
    }
    function withTimeout(p, ms) {
      return new Promise(function (res, rej) {
        var done = false;
        var t = setTimeout(function () { if (!done) { done = true; rej(new Error('timeout')); } }, ms);
        p.then(function (v) { if (!done) { done = true; clearTimeout(t); res(v); } },
               function (e) { if (!done) { done = true; clearTimeout(t); rej(e); } });
      });
    }
    var first = (typeof file.text === 'function')
      ? withTimeout(Promise.resolve(file.text()), 5000)
      : withTimeout(viaAB(), 5000);
    return first.catch(function () {
      return withTimeout(viaAB(), 5000).catch(viaFR);
    });
  };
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
  var IDB_PINNED = ['sound:', 'plfile:', 'pllyr:', 'rpc-', 'rp-cover-', 'xzsnap-'];
  /* ---------- 完整备份包（2026-12-02）----------
     文字账只是半份：聊天图、语音、字卡配图、头像、自定义音效的字节都在 IDB。
     完整包扫描整个 IDB，逐项读成 dataURL 内联；另带 pics 键（老全局背景图）。
     ⚠ 只在用户点「完整备份」或手动另存时用，别塞进每分钟的年轮（几十 MB 会写爆）。
     返回 missing：有钥匙但读不出来的项，页面必须如实说，不能报「全齐」。 */
  /* 导出用的文字账副本（2026-12-08 用户定口径）：**AI Key 一律省略**。
     备份文件经常被转存/发给自己，Key 明文跟着走不合适；导入那份若看到
     keyOmitted，就保留本机原来那一把（换机时本机为空，仍需重新填）。
     ⚠ 只作用于导出副本，内存与正本里的 Key 一个字不动。 */
  XZ.exportPayload = function () {
    var payload = JSON.parse(JSON.stringify(XZ.data));
    if (payload.askAI && typeof payload.askAI === 'object') {
      if (payload.askAI.key) {
        payload.askAI.key = '';
        payload.askAI.keyOmitted = true;
      } else {
        delete payload.askAI.keyOmitted;   /* 没 Key 就没什么可省：别留旧标记 */
      }
    }
    /* MiniMax 那把 Key 是同一个性质（Bearer 接口密钥），口径必须一样：
       2026-12-08 补。只省略导出副本，正本里仍留着供本机朗读用。 */
    if (payload.minimax && typeof payload.minimax === 'object') {
      if (payload.minimax.key) {
        payload.minimax.key = '';
        payload.minimax.keyOmitted = true;
      } else {
        delete payload.minimax.keyOmitted;
      }
    }
    return payload;
  };
  XZ.backupBundle = function () {
    var pics = null;
    try { pics = JSON.parse(localStorage.getItem(PKEY) || 'null'); } catch (e) {}
    var scan = (XZ.idbKeys ? XZ.idbKeys() : Promise.resolve([]));
    return Promise.resolve(scan).then(function (rows) {
      var keys = [], seen = {};
      (rows || []).forEach(function (o) {
        var k = String(o && o.key != null ? o.key : o);
        if (k && !seen[k] && k.indexOf('xzsnap-') !== 0 && k.indexOf('xzbackup-') !== 0) {
          seen[k] = 1; keys.push(k);
        }
      });
      /* 文字账里有、IDB 突然缺项的钥匙也列出来，让 missing 说实话。 */
      var refs = XZ.idbRefs ? XZ.idbRefs() : {};
      Object.keys(refs).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } });
      var media = {}, missing = [], chain = Promise.resolve();
      keys.forEach(function (k) {
        chain = chain.then(function () {
          return Promise.resolve(XZ.idbGet(k)).then(function (v) {
            if (typeof v === 'string' && v) media['idb:' + k] = v;
            else missing.push(k);
          }, function () { missing.push(k); });
        });
      });
      return chain.then(function () {
        XZ.data.lastExportAt = Date.now();
        XZ.flush();
        var payload = XZ.exportPayload();
        if (payload.profile) delete payload.profile.pics;
        if (Object.keys(media).length) payload.__xzMedia = media;
        if (pics && typeof pics === 'object') payload.__xzPics = pics;
        payload.__xzBackup = {
          version: 1, at: Date.now(), media: Object.keys(media).length, missing: missing.length
        };
        return { text: JSON.stringify(payload, null, 2), media: Object.keys(media).length, missing: missing };
      });
    });
  };
  XZ.idbPin = function (prefix) {
    if (typeof prefix === 'string' && prefix && IDB_PINNED.indexOf(prefix) < 0) IDB_PINNED.push(prefix);
  };
  XZ.idbPin('xzbackup-');   /* 全量包也住主库，但不是孤儿，别在查看存储里清掉 */
  XZ.idbPinned = function (key) {
    var s = String(key);
    for (var i = 0; i < IDB_PINNED.length; i++) {
      if (s.indexOf(IDB_PINNED[i]) === 0) return true;
    }
    return false;
  };

  function blobBytes(v) {
    if (typeof v === 'string') return v.length;
    /* 新格式快照（2026-12-08 起）是对象 {t, raw}：体积按 raw 串算，
       否则「查看存储」会把它们记成 0 字节，整页用量少报一大截。 */
    if (v && typeof v.raw === 'string') return v.raw.length;
    if (v && v.size != null) return v.size;
    return (v instanceof ArrayBuffer) ? v.byteLength : 0;
  }
  function blobHead(v) {
    /* Blob 化后按 v.type 分类（老档仍是 data: 字符串，按头分类）；两条路都认。 */
    if (v && typeof v.raw === 'string') return v.raw.slice(0, 30);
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
              /^data:(image|audio|font)\//i.test('data:' + (v.type || ''))) {
            blobToDataUrl(v, function (s) {
              /* 转成 dataURL 失败（或超时）时把原生 Blob 交回去——媒体显示那条
                 线（media.url）会拿它做 objectURL，总比返回空值让图整个消失好。 */
              res(s || v);
            });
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

  /* 存储配额提前预警（2026-11-30，2026-12-02 改口径）。
     以前按 navigator.storage.estimate() 的 85% 判——那个 quota 管的是**整个站点**
     （同一台实测报 120GB，含 IndexedDB），localStorage 吃满 10MB 时占比才 0.008%，
     所以这条从来没响过，用户只收到「真的写不进去」那一下。
     现在存档正本进了 IDB（js/archive-idb.js），localStorage 里只剩小档镜像、内联图与
     草稿，额度按这只桶自己的 ~10MB 算：用掉 85% 提醒一次，降回 70% 以下才解锁。
     ⚠ 免打扰：页面在后台（pageHidden()）不提示，只记账；回前台再判。
     读不到（隐私模式、老浏览器）就静默，别拿假数据吓人。 */
  var storeNearWarned = false;
  var LS_QUOTA = 10 * 1024 * 1024;
  XZ.storeCheck = function () {
    var used = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i) || '';
        used += (k.length + String(localStorage.getItem(k) || '').length) * 2;
      }
    } catch (e) { return Promise.resolve(null); }
    var ratio = used / LS_QUOTA;
    var info = { usage: used, quota: LS_QUOTA, ratio: ratio };
    if (ratio >= 0.85 && !storeNearWarned) {
      /* 后台不吵，也**不置位**——置了就回前台也不报了。回前台那一拍再判。 */
      if (pageHidden()) return Promise.resolve(info);
      storeNearWarned = true;
      try { document.dispatchEvent(new CustomEvent('xz:store-near', { detail: info })); } catch (e) {}
    } else if (ratio < 0.7) {
      storeNearWarned = false;   /* 降回低水位：解锁，以后满了还能再报 */
    }
    return Promise.resolve(info);
  };
  XZ.storeWatch = function () {
    /* 启动后 45 秒先量一次（别跟开屏抢），之后每 5 分钟一次。
       同一条定时器只挂一次；量具要即时判就自己调 XZ.storeCheck()。 */
    if (XZ._storeTimer) return XZ._storeTimer;
    setTimeout(function () { try { XZ.storeCheck(); } catch (e) {} }, 45000);
    XZ._storeTimer = setInterval(function () {
      if (pageHidden()) return;   /* 后台不吵，回前台下一拍再判 */
      try { XZ.storeCheck(); } catch (e) {}
    }, 5 * 60 * 1000);
    /* 回前台补判一次：后台期间跨过阈值的话，不必干等下一个 5 分钟。 */
    if (!XZ._storeVisHook) {
      XZ._storeVisHook = true;
      document.addEventListener('visibilitychange', function () {
        if (!pageHidden()) { try { XZ.storeCheck(); } catch (e) {} }
      });
    }
    return XZ._storeTimer;
  };
})();
