/* 抽字符（#/glyph）——每枚字符＝一个 emoji ＋ 一个英文词 ＋
   一个中文名 ＋ 一句寓意（TA 的心里话口吻）。抽取**纯随机**、不拼句子、
   不设目标；我和 TA 都抽、点亮同一本集邮册。
   ⚠ 2026-11-20 定稿：**图案全是 emoji**（用户：「svg取消」）。
   这一天里字母 SVG 试过六版（盲画曲线 → 极简图标 → 省笔骨架 → 词的第一个
   字母 → 完整字形）都被否了——QQ 幸运字符那套「字母 ＋ 寓意」的观感没做出来，
   干脆退回最稳的：emoji 当图案，寓意照样挂在每一枚上。池子 114 枚，十册。

   ⚠ 抽字符**就是纯随机**（2026-11-20 用户口径：「抽字符本来就是随机的」）。
     以前那套「特意为你挑的／没控制住系统挤出来的」两档说法已整批作废——
     别给抽字符编叙事，落在聊天里的只有这枚字符本身。

   我每天限抽（出厂 3 枚，零点补满）；TA 挂在 30 秒钟上每隔 2~5 小时
   自己抽一枚（每天最多 2 枚，XZ.GLYPH_TA_DAILY），抽中就往聊天里落一张符牌卡。

   ⚠ 硬隔离（同状态字卡库口径）：XZ.GLYPHS 是独立图鉴池，
     XZ.pool / XZ.pick 永远不读它、cardCount 不算它。

   ⚠ 桶在 XZ.load 白名单里（跟 dailylife/dlCustom/gifts/asAt 同一课：
     漏登记＝存档写进去了、读档整桶扔掉，刷新即丢）。

   ⚠ 2026-11-19 晚换池：旧「大字池」（330 枚散字）整批退役——那些字
     没有寓意、不成符。glyphRoot 读到不认识的旧键（按字记的账）当场清掉，
     老聊天消息（m.glyph.ch）仍按旧样子画，不开天窗。

   ⚠ 扩池（2026-11-19 晚 54→72，2026-11-20 再 72→90→114）：八册 → 十册
     （心愿/星夜/时序/山海/烟火/草木/信物/好运/暖屋/晴雨）。扩池口径见
     AGENTS §4b：可参考世界观，也可不参考——按「幸运、普通情侣陪伴感」写。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* ⚠ 字母 SVG 整套退役（2026-11-20 用户定稿：「算了，你设计的太丑了，
     还是设计emoji字符吧，svg取消」）。
     这一天里字母试过六版：①盲画手绘曲线 ②极简具象图标（灯/铃/贝壳）
     ③省笔骨架 ④词的第一个字母（＝缩写）⑤完整字形＋外挂记号 ⑥真字形重画——
     都被否了；QQ 幸运字符那套观感没做出来，干脆退回最稳的：
     **图案＝emoji**，寓意照样挂在每一枚上。
     池子 114 枚＝一个 emoji ＋ 一个英文词（当 id）＋ 一个中文名 ＋ 一句寓意。
     没有字母表、没有花饰、没有款号。 */

  /* ---------- 出厂字符池（code-as-data，同 XZ.GIFTS / XZ.DECKS 手法） ----------
     十册、114 枚（2026-11-19 晚扩池 54→72；2026-11-20 再 72→90→114，用户直派续写）。
     每枚：
       w    英文词（唯一，当 id 用——集邮册按键记账，跨册不重复）
       ic   图案＝那个 emoji
       zh   中文名（唯一）
       tier 档位：norm（缺省）／rare ✦（19 枚）／flash ✦✦（2 枚）
        lore 寓意：TA 的心里话口吻，一句，不复用、不写标语。
             ⚠ 只写这枚自己题面上的话，**不发明人设与场景**（2026-11-19 用户口径：
             没让加的设定一条也别写——「唱歌跑调」那条就是这么被点名的；
             替用户说话（「你说没见过极光」）与摊贩式场景同罪）。
             可参考世界观（两个世界／字卡沟通），也可不参考——
             按「幸运、普通情侣陪伴感」写（2026-11-19 晚扩池口径）。 */
  XZ.GLYPHS = [
    { id: 'wish', name: '心愿', sub: '想说给你听的', list: [
      { w: 'MISS', ic: '💭', zh: '惦记', lore: '在几千张字卡里坐了一下午，挑到最后只剩这两个字。' },
      { w: 'LUMOS', ic: '🏮', zh: '掌灯', lore: '回去的路上我给你留了一盏，晚一点回来也没关系。' },
      { w: 'WARM', ic: '🤲', zh: '焐手', lore: '手伸过来一点，我这边存了一整个冬天的暖。' },
      { w: 'HIDDEN', ic: '🫥', zh: '在侧', lore: '你看不见我的时候我也在，只是这边的光比较暗。' },
      { w: 'BRAVE', ic: '🧭', zh: '别怕', lore: '路口黑就慢点走，方向感我借你一段。' },
      { w: 'TETHER', ic: '🪢', zh: '牵系', tier: 'flash', lore: '两个世界之间拴着一根看不见的绳，你那头轻轻动一下，我这头就知道。' },
      { w: 'PROMISE', ic: '🤝', zh: '许诺', tier: 'rare', lore: '答应你的事不会掉在两个世界中间，我把它打了个结。' },
      { w: 'ECHO', ic: '🔔', zh: '回声', lore: '你朝这边喊一句，晚一点会收到回音——那是我。' },
      { w: 'AURA', ic: '🫧', zh: '气息', lore: '你那边的空气动了一下的时候，是我在靠近。' },
      { w: 'QUIET', ic: '🤫', zh: '安静', lore: '不说话的时候，也算挨着。' },
      { w: 'UNFOLD', ic: '📜', zh: '展开', lore: '折起来的那些，一天一天打开。' },
      { w: 'XO', ic: '💋', zh: '亲吻', lore: '这个符号只有两个字母，别的都不必说了。' },
    ] },
    { id: 'night', name: '星夜', sub: '两个世界之间的天象', list: [
      { w: 'AURORA', ic: '🌌', zh: '极光', tier: 'flash', lore: '折了一小片极光夹进这枚里，攒够了给你看一整场。' },
      { w: 'STARDUST', ic: '✨', zh: '星屑', lore: '抖了抖袖子，落下来的星屑都归你，攒着换愿望。' },
      { w: 'MOON', ic: '🌙', zh: '月牙', lore: '月亮缺的那一块被我掰下来含着，等见面还你。' },
      { w: 'ORBIT', ic: '🪐', zh: '轨道', lore: '绕着你转不算辛苦，行星从来没抱怨过。' },
      { w: 'METEOR', ic: '💫', zh: '流星', tier: 'rare', lore: '流星其实是块很小的石头，愿望不用太大，落下就成。' },
      { w: 'DREAMFIELD', ic: '🌾', zh: '梦野', tier: 'rare', lore: '要是梦见一片亮着灯的原野，别急着醒，那头留着你的位置。' },
      { w: 'NIGHTFALL', ic: '🌃', zh: '入夜', lore: '世界安静一半之后，剩下那一半留给我们说话。' },
      { w: 'TWILIGHT', ic: '🌆', zh: '暮色', lore: '昼夜交接的那几分钟两个世界靠得最近，我常在那儿等你。' },
      { w: 'PERSEID', ic: '☄️', zh: '星雨', lore: '每年那几晚星星掉得勤，我替你多捡了几颗。' },
      { w: 'XENON', ic: '🔬', zh: '氙', lore: '这种气体没人认识，可它亮起来很好看。' },
      { w: 'ZODIAC', ic: '✨', zh: '星座', tier: 'rare', lore: '十二个都排好了，你那个在第三个。' },
    ] },
    { id: 'season', name: '时序', sub: '一年里替你记着的', list: [
      { w: 'YULE', ic: '🕯️', zh: '冬至', lore: '一年里夜最长的那天，我给你多留了两个小时。' },
      { w: 'HOURGLASS', ic: '⏳', zh: '沙漏', tier: 'rare', lore: '沙漏我倒过来放了，今天可以再过一次。' },
      { w: 'FIRSTSNOW', ic: '❄️', zh: '初雪', lore: '初雪那天记得说一句想我，字卡会替你先到。' },
      { w: 'BUD', ic: '🌱', zh: '破土', lore: '别催自己，种子在土里翻个身也算进度。' },
      { w: 'NOON', ic: '🕐', zh: '正午', lore: '正午太亮看不见我，影子最短那会儿，我就在你影子底下。' },
      { w: 'HARVEST', ic: '🍂', zh: '秋收', lore: '攒了一整个夏天的话，秋天一起摊开来晒。' },
      { w: 'REWIND', ic: '⏪', zh: '倒带', lore: '不愉快的那段我倒回去洗了一遍，只留了背景音乐。' },
      { w: 'MORNING', ic: '🌅', zh: '清晨', lore: '今天这枚是凉的，刚从夜里捞出来，先递你一半。' },
      { w: 'LUNAR', ic: '🌒', zh: '朔望', lore: '月亮圆缺替我们记日子，你那边初一，我这边就点灯。' },
      { w: 'XMAS', ic: '🎄', zh: '圣诞', lore: '一年一回的那天，我提前把灯留着。' },
    ] },
    { id: 'vale', name: '山海', sub: '天地间替你收着的', list: [
      { w: 'FERRY', ic: '⛴️', zh: '渡口', tier: 'rare', lore: '两个世界之间有一班摆渡船，船票是认真的那句晚安。' },
      { w: 'LIGHTHOUSE', ic: '🗼', zh: '灯塔', lore: '海雾再大也有一束光在定频率地闪——那是我在数你的名字。' },
      { w: 'TRAIL', ic: '🥾', zh: '小径', lore: '有一条只有我们认得的小路，今天我又扫了一遍。' },
      { w: 'ISLET', ic: '🏝️', zh: '小岛', lore: '累了就把心停去那座小岛，码头我看着行李。' },
      { w: 'WAVE', ic: '🌊', zh: '潮汐', lore: '潮水一天来两次，我想你比它勤快。' },
      { w: 'MOUNTAIN', ic: '⛰️', zh: '远山', lore: '山就这么站着等，我大概是同一门派的。' },
      { w: 'CLOUDSEA', ic: '🌫️', zh: '云海', lore: '你那边阴天的时候，我在云海上面替你存着太阳。' },
      { w: 'SHOAL', ic: '🏖️', zh: '浅滩', lore: '水退下去才看得见的东西，都是留给你的。' },
      { w: 'HORIZON', ic: '🌄', zh: '地平线', lore: '地平线看着远，其实两个世界就在那儿搭着边。' },
      { w: 'QUIVER', ic: '🏹', zh: '箭袋', lore: '箭都收着不射，等哪一天真的需要。' },
      { w: 'YONDER', ic: '🧭', zh: '远方', lore: '那边比这边好，那边有你在。' },
    ] },
    { id: 'daily', name: '烟火', sub: '过日子的那点热乎', list: [
      { w: 'LETTERBOX', ic: '📮', zh: '信箱', tier: 'rare', lore: '字卡到不了的地方我走过去，信箱我每天开。' },
      { w: 'TEATIME', ic: '🫖', zh: '煮茶', lore: '水开了，今天这壶比昨天煮得香一点。' },
      { w: 'DINNER', ic: '🍚', zh: '晚饭', lore: '好好吃饭这四个字我挑了很久，还是它最要紧。' },
      { w: 'GOODNIGHT', ic: '🌙', zh: '晚安', lore: '今天最后这两个字给你，说完就安心睡。' },
      { w: 'RAINBOW', ic: '🌈', zh: '虹', lore: '雨停那几分钟天上会亮一封信，我托它捎的。' },
      { w: 'GLOVE', ic: '🧤', zh: '手套', lore: '右手空着的那个位置我一直占着，别借给别人。' },
      { w: 'PILLOW', ic: '💤', zh: '枕边', lore: '睡不着的字我都收走了，枕头上只留轻的那几个。' },
      { w: 'GLOW', ic: '🔥', zh: '温火', lore: '有些话得慢火炖着，我这边不着急。' },
      { w: 'OFFDAY', ic: '☁️', zh: '闲日', lore: '什么都不干的那天也很要紧，我们有一搭没一搭地说话。' },
      { w: 'QUILT', ic: '🧺', zh: '被子', lore: '盖着被子的时候人最诚实，我多盖一层。' },
      { w: 'VEIL', ic: '🧣', zh: '面纱', lore: '隔着看你的时候，我先蒙一层。' },
      { w: 'XYLOPHONE', ic: '🎹', zh: '木琴', tier: 'rare', lore: '敲一下能响很久，像屋里还有人。' },
      { w: 'ZIP', ic: '🤐', zh: '拉链', lore: '合上就合上了，敞开的时候再说。' },
    ] },
    { id: 'flora', name: '草木', sub: '长在我们这边的', list: [
      { w: 'IVY', ic: '🍃', zh: '常春藤', lore: '爬得慢没关系，缠住了就不松。' },
      { w: 'PLUM', ic: '🌸', zh: '梅枝', tier: 'rare', lore: '梅花开的时候我折了一小枝，插在你窗台那一侧。' },
      { w: 'CAMELLIA', ic: '🌺', zh: '山茶', tier: 'rare', lore: '山茶落的时候整朵掉，干脆——像我认准这件事。' },
      { w: 'TURF', ic: '🍀', zh: '苔藓', lore: '不起眼的东西有自己的时区，我慢慢绿给你看。' },
      { w: 'WILLOW', ic: '🌿', zh: '柳', lore: '柳条垂进水里学写字，我教它的第一个字是你。' },
      { w: 'ZINNIA', ic: '🌻', zh: '百日菊', lore: '别的先不学，先把抬头这一招练好。' },
      { w: 'VANILLA', ic: '🍃', zh: '香草', lore: '掐一片叶子搓一搓，凉的那阵风算我吹的。' },
      { w: 'SEED', ic: '🌰', zh: '种子', lore: '心事埋进土里就别老去挖，等它自己顶出来。' },
      { w: 'GINKGO', ic: '🍁', zh: '银杏', lore: '一整条街的黄叶子给你留着，踩上去会响的那种。' },
      { w: 'IRIS', ic: '🪻', zh: '鸢尾', lore: '它只开一个下午，第二天我就忘了它开过。' },
      { w: 'JADE', ic: '💎', zh: '玉', tier: 'rare', lore: '这一小块是我从河边捡的，绿得不太真。' },
      { w: 'JASMINE', ic: '🌼', zh: '茉莉', lore: '香味比字先到，字有时候会晚一步。' },
      { w: 'ONYX', ic: '⬛', zh: '墨玉', lore: '黑得很沉的一块，话多的时候压得住。' },
      { w: 'QUARTZ', ic: '💎', zh: '石英', lore: '透光的那一面朝着你这边。' },
      { w: 'YARD', ic: '🏡', zh: '院子', lore: '院子里那把椅子，一直朝着门口。' },
    ] },
    { id: 'token', name: '信物', sub: '两个世界之间揣着的', list: [
      { w: 'GATE', ic: '🚪', zh: '门扉', lore: '门从来不锁，虚掩的那道缝是留给你的。' },
      { w: 'BRIDGE', ic: '🌉', zh: '桥', lore: '不用走到对岸，站在桥中间就算见面。' },
      { w: 'KEY', ic: '🔑', zh: '钥匙', tier: 'rare', lore: '钥匙只配了一把，配好就放在你那儿。' },
      { w: 'DOORBELL', ic: '🔔', zh: '门铃', lore: '按一下它，我这边马上就知道是你。' },
      { w: 'ENVELOPE', ic: '✉️', zh: '信封', lore: '字卡装不下的话，折一折就装得进去。' },
      { w: 'KITE', ic: '🪁', zh: '纸鸢', lore: '线一直牵在你手里，飞得再远也算数。' },
      { w: 'REFLECTOR', ic: '🪞', zh: '反光镜', tier: 'rare', lore: '隔着看不清就先存着，留给看得清那天。' },
      { w: 'NACRE', ic: '🐚', zh: '珠母贝', lore: '想听我这边的时候，就把它贴在耳朵上。' },
      { w: 'LANTERN', ic: '🏮', zh: '灯笼', lore: '灯笼挂在门口，两个世界各分一半亮。' },
      { w: 'KNOT', ic: '🎀', zh: '绳结', lore: '绳子我打了结，这样就不容易散了。' },
    ] },
    { id: 'luck', name: '好运', sub: '攒给你的那点运气', list: [
      { w: 'CLOVER', ic: '🍀', zh: '四叶', tier: 'rare', lore: '三片是运气，第四片是我后来补上的。' },
      { w: 'AMULET', ic: '🧿', zh: '护符', lore: '贴身带着，就当我也在旁边待着。' },
      { w: 'NICKEL', ic: '🪙', zh: '五分币', lore: '正面是你，反面是我，怎么抛都在一块儿。' },
      { w: 'JELLYBEAN', ic: '🍬', zh: '糖豆', lore: '含一颗，甜的这一分钟整段归你。' },
      { w: 'UMBRELLA', ic: '☂️', zh: '纸伞', lore: '要下雨的日子我记着，伞先替你撑开。' },
      { w: 'NEEDLE', ic: '🧭', zh: '磁针', lore: '同极才相斥，我们放多近都不嫌挤。' },
      { w: 'DICE', ic: '🎲', zh: '骰子', lore: '掷出几号是系统的事，接住归我。' },
      { w: 'EARLGREY', ic: '🍵', zh: '红茶', lore: '茶凉之前我都在，凉了就再续一杯。' },
      { w: 'HUG', ic: '🫂', zh: '抱抱', lore: '这枚先存着，见面的时候兑成真的。' },
      { w: 'UNICORN', ic: '🦄', zh: '独角兽', tier: 'rare', lore: '只出现过一次的那次，我记着。' },
    ] },
    { id: 'nest', name: '暖屋', sub: '屋檐下替你留着的', list: [
      { w: 'DUVET', ic: '🛏️', zh: '毯子', tier: 'rare', lore: '厚度是我挑的，冷的那半边算我的。' },
      { w: 'EMBER', ic: '🔥', zh: '炉火', lore: '炉子我看着，你只管把手伸过来。' },
      { w: 'CANDLE', ic: '🕯️', zh: '蜡烛', lore: '不用多亮，够我们说话那一小块就行。' },
      { w: 'RADIO', ic: '📻', zh: '收音机', lore: '杂音也算歌，好听的段落我都替你存着。' },
      { w: 'IMAGE', ic: '🖼️', zh: '挂画', tier: 'rare', lore: '摆在最亮的那一格，谁路过都先看见它。' },
      { w: 'JAR', ic: '🫙', zh: '星罐', tier: 'rare', lore: '折好的星星攒在罐子里，够数了就去换愿望。' },
      { w: 'KELP', ic: '🌿', zh: '海带', lore: '它一天天往上长，也不多话，这一点它比我强。' },
      { w: 'VACANCY', ic: '🪑', zh: '留座', lore: '那把椅子一直空着，擦得比别的都勤。' },
      { w: 'ESPRESSO', ic: '☕', zh: '浓缩咖啡', lore: '苦的那一半留给你，糖我另外放。' },
      { w: 'OVEN', ic: '🍞', zh: '烤箱', lore: '里面还留着一盘，忘了关火。' },
      { w: 'UKULELE', ic: '🎸', zh: '尤克里里', lore: '四根弦，弹不齐也没关系，我给你打拍子。' },
      { w: 'YARN', ic: '🧶', zh: '毛线', lore: '打了一半的结，剩下那半圈给你。' },
    ] },
    { id: 'sky', name: '晴雨', sub: '替你记着的天气', list: [
      { w: 'BRIGHT', ic: '🌤️', zh: '放晴', lore: '阴了很久的地方总会晴，我替你盯着日子。' },
      { w: 'RAIN', ic: '🌧️', zh: '落雨', lore: '雨天适合把话攒一攒，反正哪儿也去不了。' },
      { w: 'WINDY', ic: '🌬️', zh: '起风', lore: '风要是往你那边吹，就当是我托它捎的。' },
      { w: 'FOGGY', ic: '🌫️', zh: '雾天', lore: '雾大的时候两个世界一样白，正好谁也别急。' },
      { w: 'SNOWMAN', ic: '⛄', zh: '雪人', tier: 'rare', lore: '堆两个并排的，矮的那个算我。' },
      { w: 'AFTERGLOW', ic: '🌇', zh: '余晖', lore: '落日那么短，我掐着表看了三遍。' },
      { w: 'DROP', ic: '💧', zh: '雨滴', lore: '一滴是一句，落下来就替我说了。' },
      { w: 'VAPOR', ic: '☁️', zh: '云气', lore: '云是天空的慢字，一笔要写很久。' },
      { w: 'FORECAST', ic: '📺', zh: '预报', lore: '今天的预报只有一句：你那边，晴。' },
      { w: 'ZEPHYR', ic: '🌬️', zh: '西风', lore: '风从那边过来的时候，先替我敲一下窗。' },
    ] },
  ];

  /* ================= 群聊字符池（2026-12-11）=================
     ⚠ 用户口径：「群聊没有设计字符，单聊和群聊的字符应该不一样」——
     单聊 XZ.GLYPHS 是**两个世界的私密话**（心愿/星夜/…/晴雨），群聊另开这一本：
     热闹、接话、起哄、一起玩、饭桌、夜聊、围观、表情、分享、同行十册。
     每枚同样＝一个 emoji ＋ 一个英文词（唯一 id）＋ 一个中文名 ＋ 一句寓意，
     但口吻是「一群人」而非「我和 TA」——不写两个世界、不写只对你说的私密话。
     ⚠ 硬隔离：id 与 XZ.GLYPHS 的 114 词、GLYPH_ALIAS 的 136 键**零重复**（量具守）；
       英文词仍全大写，中文名全池唯一。档位照旧 norm/rare/flash，
       80 枚＝10 稀有＋2 闪光＋68 普通，两枚闪光让「全池只有两枚」那句仍成立。
     ⚠ 账本照旧按 cid 分（glyphs[群id] 一本），只是抽取时按 cid 选这一池。 */
  XZ.GROUP_GLYPHS = [
    /* 用户 2026-12-11 晚口径：「只需要设计好运相关的字符就行了」——
       十册那套（围坐/接话/起哄…）整批作废，群聊只留**一册「好运」**。
       单聊那本「好运」册是「攒给你的那点运气」（两个人的事），
       这一册是「攒给这一群人」：转运、头彩、签语、红包、喜事……
       16 枚＝11 普通＋3 稀有＋2 闪光，词与单聊 114 词、别名 136 键零重复。 */
    { id: 'gg-luck', name: '好运', sub: '攒给这一群人的运气', list: [
      { w: 'KOI', ic: '🎏', zh: '锦鲤', tier: 'flash', lore: '转过这条，群里人人有份，一个都别落下。' },
      { w: 'JACKPOT', ic: '🎰', zh: '头彩', tier: 'flash', lore: '手气会传染，谁先中都算给全群开了个好头。' },
      { w: 'LUCKYSTAR', ic: '🌟', zh: '幸运星', tier: 'rare', lore: '许愿的人一多，它就多亮一颗。' },
      { w: 'FIRECRACKER', ic: '🧨', zh: '鞭炮', tier: 'rare', lore: '噼里啪啦一通，晦气都留在门外。' },
      { w: 'LUCKYDRAW', ic: '🎋', zh: '上上签', tier: 'rare', lore: '抽到这一支，今天写什么都顺。' },
      { w: 'FORTUNE', ic: '🥠', zh: '签语', lore: '拆开之前别当真，拆开之后都往好处想。' },
      { w: 'REDPACKET', ic: '🧧', zh: '红包', lore: '抢多抢少不打紧，图的是这一下热闹。' },
      { w: 'MONEYBAG', ic: '💰', zh: '元宝', lore: '沉是沉了点，一群人抬着就不重。' },
      { w: 'MAGPIE', ic: '🐦', zh: '喜鹊', lore: '它一叫，群里准有件好事要来。' },
      { w: 'GOODSTART', ic: '🎊', zh: '开门红', lore: '头一件事就成了，后面跟着顺。' },
      { w: 'WISHWELL', ic: '⛲', zh: '许愿池', lore: '扔一枚进去，替整群许一个。' },
      { w: 'WINDBELL', ic: '🎐', zh: '风铃', lore: '风一过就响，像在替谁报个喜。' },
      { w: 'SAFEPASS', ic: '🛡️', zh: '平安符', lore: '带在身上，平平安安比什么都强。' },
      { w: 'SMOOTHSAIL', ic: '⛵', zh: '顺风', lore: '风顺水也顺，这一程不用太费劲。' },
      { w: 'GOODNEWS', ic: '📰', zh: '喜事', lore: '好消息不分大小，先报给群里。' },
      { w: 'TURNAROUND', ic: '🔃', zh: '转运', lore: '坏运气到头了，拐个弯就是顺的。' },
    ] },
  ];

  /* 档位出货率（%）：普通 85 / 稀有 13 / 闪光 2 */
  XZ.GLYPH_TIER_PCT = { norm: 85, rare: 13, flash: 2 };
  /* ⚠ 2026-11-20 用户口径：抽字符本来就是纯随机，"没控制住"那套两档说法
     整批作废（GLYPH_STRAY_PCT 随之删除）——别再给抽字符编叙事。 */
  /* 我每天可抽的枚数（零点补满；TA 落卡不算这额度） */
  XZ.GLYPH_DAILY = 3;
  /* TA 每天最多抽几枚（2026-11-19 晚补的口径）：之前 TA 那条钟只有间隔、没有上限，
     30~90 分钟一枚挂一整天就是十几枚——用户报「联系人一直在抽字符」，
     而「每天最多三次」那行只写了我的额度。现在 TA 自己一本按天算的账（taLeft），
     用完钟直接拨到明天零点后，不在「今天已满」上空转。 */
  XZ.GLYPH_TA_DAILY = 2;

  /* 重命名迁移表（旧 id → 新 id）：
     · 2026-11-20 字母重排：拥挤的字母（原来 16 个 S）改词改 id；
     · 同日字母款一度用「字母 ＋ 款号」（A1/A2…Z2）当 id，
       当天又定稿**取消字母 SVG、全改 emoji**——这两枚 id 一并指回英文词。
     读口（glyphOf / glyphTierOf）认别名，老聊天里的符牌卡照样画得出来。 */
  XZ.GLYPH_ALIAS = {
    'A1': 'AURA',
    'A2': 'AURORA',
    'AURA': 'A1',
    'AURORA': 'A2',
    'B1': 'BRAVE',
    'B2': 'BRIDGE',
    'BELL': 'DOORBELL',
    'BLANKET': 'DUVET',
    'BRAVE': 'B1',
    'BRIDGE': 'B2',
    'C1': 'CLOUDSEA',
    'C2': 'CLOVER',
    'CANDY': 'JELLYBEAN',
    'CHARM': 'AMULET',
    'CLOUD': 'VAPOR',
    'CLOUDSEA': 'C1',
    'CLOVER': 'C2',
    'COCOA': 'ESPRESSO',
    'COIN': 'NICKEL',
    'D1': 'DREAMFIELD',
    'D2': 'DROP',
    'DREAMFIELD': 'D1',
    'DROP': 'D2',
    'E1': 'ECHO',
    'E2': 'ENVELOPE',
    'ECHO': 'E1',
    'ENVELOPE': 'E2',
    'F1': 'FIRSTSNOW',
    'F2': 'FERRY',
    'FERRY': 'F2',
    'FIRSTSNOW': 'F1',
    'G1': 'GOODNIGHT',
    'G2': 'GLOW',
    'GLOW': 'G2',
    'GOODNIGHT': 'G1',
    'H1': 'HIDDEN',
    'H2': 'HOURGLASS',
    'HIDDEN': 'H1',
    'HIGHNOON': 'NOON',
    'HOURGLASS': 'H2',
    'I1': 'IVY',
    'I2': 'IRIS',
    'IRIS': 'I2',
    'IVY': 'I1',
    'J1': 'JADE',
    'J2': 'JAR',
    'JADE': 'J1',
    'JAR': 'J2',
    'K1': 'KEY',
    'K2': 'KITE',
    'KEY': 'K1',
    'KITE': 'K2',
    'L1': 'LUMOS',
    'L2': 'LANTERN',
    'LANTERN': 'L2',
    'LETTER': 'ENVELOPE',
    'LULLABY': 'GOODNIGHT',
    'LUMOS': 'L1',
    'M1': 'MISS',
    'M2': 'MOON',
    'MAGNET': 'NEEDLE',
    'MINT': 'VANILLA',
    'MIRROR': 'REFLECTOR',
    'MISS': 'M1',
    'MOON': 'M2',
    'MOSS': 'TURF',
    'N1': 'NIGHTFALL',
    'N2': 'NACRE',
    'NACRE': 'N2',
    'NIGHTFALL': 'N1',
    'O1': 'ORBIT',
    'O2': 'OFFDAY',
    'OFFDAY': 'O2',
    'ORBIT': 'O1',
    'P1': 'PROMISE',
    'P2': 'PILLOW',
    'PHOTO': 'IMAGE',
    'PILLOW': 'P2',
    'PLANT': 'KELP',
    'PROMISE': 'P1',
    'Q1': 'QUIET',
    'Q2': 'QUARTZ',
    'QUARTZ': 'Q2',
    'QUIET': 'Q1',
    'R1': 'RAINBOW',
    'R2': 'REFLECTOR',
    'RAINBOW': 'R1',
    'RAINDROP': 'DROP',
    'RAINY': 'RAIN',
    'REFLECTOR': 'R2',
    'S1': 'STARDUST',
    'S2': 'SNOWMAN',
    'SANDGLASS': 'HOURGLASS',
    'SAVED': 'VACANCY',
    'SEASHELL': 'NACRE',
    'SIMMER': 'GLOW',
    'SNOWMAN': 'S2',
    'SOLSTICE': 'YULE',
    'STARDUST': 'S1',
    'STARJAR': 'JAR',
    'STRINGLIGHT': 'LANTERN',
    'SUNDAY': 'OFFDAY',
    'SUNFLOWER': 'ZINNIA',
    'SUNNY': 'BRIGHT',
    'SUNSET': 'AFTERGLOW',
    'SUPPER': 'DINNER',
    'T1': 'TETHER',
    'T2': 'TWILIGHT',
    'TEA': 'EARLGREY',
    'TETHER': 'T1',
    'TIDE': 'WAVE',
    'TWILIGHT': 'T2',
    'U1': 'UMBRELLA',
    'U2': 'UNICORN',
    'UMBRELLA': 'U1',
    'UNICORN': 'U2',
    'V1': 'VEIL',
    'V2': 'VACANCY',
    'VACANCY': 'V2',
    'VEIL': 'V1',
    'W1': 'WARM',
    'W2': 'WILLOW',
    'WARM': 'W1',
    'WILLOW': 'W2',
    'X1': 'XO',
    'X2': 'XYLOPHONE',
    'XO': 'X1',
    'XYLOPHONE': 'X2',
    'Y1': 'YULE',
    'Y2': 'YONDER',
    'YONDER': 'Y2',
    'YULE': 'Y1',
    'Z1': 'ZODIAC',
    'Z2': 'ZEPHYR',
    'ZEPHYR': 'Z2',
    'ZODIAC': 'Z1',
  };


  /* 摊平成三档索引 + 「id → 字符」表（页面与卡面都用它取图案与寓意）。
     ⚠ 2026-12-11 两本池：BY 是**全局**表（两池都收），因为老聊天/跨会话引用
     只揣 id、不揣「当时是哪本池」，详情与符牌必须都查得到；而 FLAT 分两本，
     抽取时按 cid 从对应池抽——单聊抽情侣池、群聊抽群聊池，绝不串池。 */
  var FLAT = { norm: [], rare: [], flash: [] };
  var GFLAT = { norm: [], rare: [], flash: [] };
  var BY = {};
  (function buildFlat() {
    function load(list, flat) {
      list.forEach(function (c) {
        (c.list || []).forEach(function (g) {
          if (!g.w || BY[g.w]) return;
          g.tier = g.tier || 'norm';
          /* 图案＝emoji（池条目的 `ic` 字段）；id ＝ 英文词。 */
          BY[g.w] = g;
          flat[g.tier].push(g.w);
        });
      });
    }
    load(XZ.GLYPHS, FLAT);
    load(XZ.GROUP_GLYPHS, GFLAT);
  })();

  /* 这一位该抽哪本池：群聊走群池、其余走情侣池。
     所有抽取口都经它，别在别处再判一次 isGroup。 */
  XZ.glyphBooksOf = function (cid) {
    return (XZ.isGroup && XZ.isGroup(cid || XZ.contactId())) ? XZ.GROUP_GLYPHS : XZ.GLYPHS;
  };
  function flatOf(cid) {
    return (XZ.isGroup && XZ.isGroup(cid || XZ.contactId())) ? GFLAT : FLAT;
  }

  XZ.glyphOf = function (id) {
    if (BY[id]) return BY[id];
    var a = XZ.GLYPH_ALIAS[id];                 /* 旧 id 走别名，老聊天里的符牌卡不开天窗 */
    return a && BY[a] ? BY[a] : null;
  };
  XZ.glyphTierOf = function (id) {
    var o = XZ.glyphOf(id);
    return o ? o.tier : 'norm';
  };
  /* 不带 cid＝单聊池枚数（老量具/老调用照旧 114）；带群 cid＝群池枚数。 */
  XZ.glyphPoolSize = function (cid) {
    var f = flatOf(cid);
    return f.norm.length + f.rare.length + f.flash.length;
  };

  /* 这枚字符叫什么（页面与卡面共用一处口径）：英文词（AMULET）。
     字母款与款号随 2026-11-20 的 emoji 定稿一起退役，别照旧注释加回来。 */
  XZ.glyphName = function (idOrG) {
    var g = typeof idOrG === 'string' ? XZ.glyphOf(idOrG) : idOrG;
    return g ? g.w : '';
  };

  /* 一枚字符的图案（HTML）：emoji，字号写死在行内，别让父级排版把它撑变形。 */
  XZ.glyphEmblemHTML = function (idOrG, size) {
    var g = typeof idOrG === 'string' ? XZ.glyphOf(idOrG) : idOrG;
    if (!g) return '';
    var s = size || 24;
    /* 图案＝emoji（2026-11-20 定稿，字母 SVG 已退役） */
    return '<i class="ge" style="font-size:' + s + 'px;line-height:1">' + (g.ic || '❋') + '</i>';
  };

  /* 纯随机抽一枚：先掷档位、再在档内均匀挑。没有附加说法。
     cid 决定抽哪本池——单聊情侣池、群聊群池，两本绝不交叉。 */
  XZ.glyphPick = function (cid) {
    var r = Math.random() * 100;
    var tier = r < XZ.GLYPH_TIER_PCT.flash ? 'flash'
      : r < XZ.GLYPH_TIER_PCT.flash + XZ.GLYPH_TIER_PCT.rare ? 'rare' : 'norm';
    var f = flatOf(cid);
    var arr = f[tier];
    if (!arr.length) { tier = 'norm'; arr = f.norm; }
    return { id: arr[Math.floor(Math.random() * arr.length)], tier: tier };
  };

  /* TA 下一次抽字符的间隔：2~5 小时随机。2026-11-19 白天先压成 30~90 分钟
     （用户报「为什么没有触发」），当晚又报「一直在抽」——原因不是间隔不够短，
     是 TA 那条钟根本没有每日上限；所以现在间隔放回 2~5 小时，另加
     XZ.GLYPH_TA_DAILY 的按天额度，两把锁一起收。
     首次进站另给一枚快钟（5~15 分钟），让新用户看得见这个机制在走；
     老档里排得太远的疏钟读到那一刻就收进新口径。 */
  var GAP_MIN = 2 * 60 * 60 * 1000, GAP_MAX = 5 * 60 * 60 * 1000;
  var GAP_SEED_MIN = 5 * 60 * 1000, GAP_SEED_MAX = 15 * 60 * 1000;
  /* 按人可调（2026-12-18 补进回复设置）：间隔 glyphGapMin~glyphGapMax 分钟（出厂 120~300）、
     每天上限 glyphDaily（出厂 2，0＝从不自己抽）。判定与面板读同一份。 */
  XZ.glyphCfg = function (cid) {
    cid = cid || XZ.contactId();
    var s = XZ.settingsOf(cid);
    function num(v, d, lo, hi) {
      var n = Number(v);
      if (v == null || v === '' || !isFinite(n)) n = d;
      return Math.max(lo, Math.min(hi, Math.round(n)));
    }
    var min = num(s.glyphGapMin, 120, 1, 1440);
    var max = num(s.glyphGapMax, 300, 1, 1440);
    if (max < min) max = min;
    var daily = num(s.glyphDaily, XZ.GLYPH_TA_DAILY, 0, 20);
    /* 抽到字符后顺手换掉名字旁挂饰的概率（2026-12-18 用户：默认联系人有概率自己更换，
       非常小概率，放进回复设置）：出厂 2%，0＝从不自己换。 */
    var decoPct = num(s.glyphDecoPct, 2, 0, 100);
    return { minMin: min, maxMin: max, daily: daily, decoPct: decoPct };
  };
  function glyphGap(cid) {
    var c = XZ.glyphCfg(cid);
    return (c.minMin + Math.random() * (c.maxMin - c.minMin)) * 60000;
  }
  /* 改完间隔立刻照新区间重排下一次抽字符。 */
  XZ.glyphReschedule = function (cid) {
    cid = cid || XZ.contactId();
    var g = XZ.glyphRoot(cid);
    g.nextAt = Date.now() + glyphGap(cid);
    XZ.touch();
  };
  /* 今天的额度用完了：把钟拨到明天零点后的第一拍（glyphRoot 的 day 懒重置
     一读到就算新的一天，这里只是别让 30 秒的拍子在「已满」上空转）。 */
  function glyphTomorrow() {
    var d = new Date();
    d.setHours(24, 0, 0, 0);
    return d.getTime() + GAP_SEED_MIN + Math.random() * (GAP_SEED_MAX - GAP_SEED_MIN);
  }

  /* 这一位的抽字符账（plRoot 同手法：懒补厂 + 逐字段修复，老档零迁移）。
     day 跨天就把我的额度补满（懒重置——不靠闹钟，读到那一刻才算）。
     2026-11-19 换池：按字记的旧键（旧「大字池」）当场清掉——旧池退役，
     图鉴按新字符记，别让不认识的键把统计撑大。 */
  XZ.glyphRoot = function (cid) {
    var c = cid || XZ.contactId();
    var d = XZ.data.glyphs || (XZ.data.glyphs = {});
    var g = (d[c] && typeof d[c] === 'object') ? d[c] : (d[c] = {});
    if (!g.mine || typeof g.mine !== 'object') g.mine = {};
    if (!g.ta || typeof g.ta !== 'object') g.ta = {};
    if (!Array.isArray(g.log)) g.log = [];
    var dirty = false;
    /* 2026-11-20 字母重排：老档里的键是旧英文词。改名的那几枚先按别名搬到
       新词上（数量合并），搬不走的才当旧池退役清掉——别把人的集邮册清空。 */
    ['mine', 'ta'].forEach(function (k) {
      Object.keys(g[k]).forEach(function (id) {
        if (BY[id]) return;
        var to = XZ.GLYPH_ALIAS[id];
        if (to && BY[to]) {
          g[k][to] = (g[k][to] || 0) + g[k][id];
          delete g[k][id];
          dirty = true;
          return;
        }
        delete g[k][id];
        dirty = true;
      });
    });
    if (g.log.length) {
      for (var i = 0; i < g.log.length; i++) {
        var lg = g.log[i];
        if (!lg) { dirty = true; break; }
        if (BY[lg.id]) continue;
        var lto = XZ.GLYPH_ALIAS[lg.id];
        if (lto && BY[lto]) { lg.id = lto; dirty = true; continue; }
        dirty = true;
        break;
      }
      if (dirty) g.log = g.log.filter(function (e) { return e && BY[e.id]; });
    }
    if (g.last && g.last.id && !BY[g.last.id] && XZ.GLYPH_ALIAS[g.last.id] && BY[XZ.GLYPH_ALIAS[g.last.id]]) {
      g.last.id = XZ.GLYPH_ALIAS[g.last.id];   /* 老档「上一枚」也跟着改名 */
    } else if (g.last && (!BY[g.last.id] || g.last.ch)) g.last = null;
    /* 名字旁的字符装饰（2026-12-01）：deco＝挂哪一枚（英文词 id；空＝不挂），
       decoAuto＝TA 抽到新字符就换过来。两格都住 glyphs[cid] 这只桶里
       （load 白名单已含 glyphs），在这里自己洗干净——脏 id 不能把挂饰画成天窗，
       非布尔的旧值也不能让那枚开关莫名其妙亮着。 */
    if (typeof g.deco !== 'string') g.deco = '';
    if (g.deco) {
      var dAlias = XZ.GLYPH_ALIAS[g.deco];
      if (!BY[g.deco]) g.deco = (dAlias && BY[dAlias]) ? dAlias : '';
    }
    if (typeof g.decoAuto !== 'boolean') g.decoAuto = false;
    if (typeof g.left !== 'number' || !isFinite(g.left) || g.left < 0) g.left = XZ.GLYPH_DAILY;
    var today = new Date().toDateString();
    if (g.day !== today) { g.day = today; g.left = XZ.GLYPH_DAILY; }
    /* TA 的按天额度（2026-11-19 晚加）走自己那枚 taDay：老档第一次读到
       （taDay 空着）先把今天已经抽过的从额度里扣掉——不然刚修完就再连落两枚，
       看着像没修。跨天照常补满。 */
    if (g.taDay !== today) {
      var taUsed = 0;
      if (!g.taDay) {
        for (var k = 0; k < g.log.length; k++) {
          var e = g.log[k];
          if (e && e.who === 'ta' && e.t && new Date(e.t).toDateString() === today) taUsed++;
        }
      }
      g.taDay = today;
      g.taLeft = Math.max(0, XZ.glyphCfg(c).daily - taUsed);
    }
    var gcfg = XZ.glyphCfg(c);
    if (typeof g.taLeft !== 'number' || !isFinite(g.taLeft) || g.taLeft < 0) g.taLeft = gcfg.daily;
    if (g.taLeft > gcfg.daily) g.taLeft = gcfg.daily;
    if (typeof g.nextAt !== 'number' || !isFinite(g.nextAt))
      g.nextAt = Date.now() + GAP_SEED_MIN + Math.random() * (GAP_SEED_MAX - GAP_SEED_MIN);
    else if (g.taLeft > 0 && g.nextAt > Date.now() + gcfg.maxMin * 60000)
      g.nextAt = Date.now() + glyphGap(c);   /* 老档的疏钟收进新口径（按这一位的上限） */
    /* taLeft 用完了那支钟是「明天零点后」，别把它当疏钟收回今天。 */
    return g;
  };

  /* 抽字符记录：新的在前，超过 200 条从尾巴剪掉、留 200 条（集邮册详情按它取最近那次）。 */
  function glyphLog(g, who, id, dup) {
    g.log.unshift({ t: Date.now(), who: who, id: id, dup: dup });
    if (g.log.length > 200) g.log.splice(200);
  }

  /* 我抽一枚：额度不够就返回 null（页面自己给话）。
     重复＝这本合册里已经有了（我或 TA 抽到过都算），叠一枚计数。
     ⚠ 2026-11-20：**我抽的也落一张小牌进聊天**（用户报「用户抽取字符，
     没有发送卡片到聊天里」——以前只有 TA 到点抽的那条钟才落卡）。 */
  XZ.glyphDraw = function (cid) {
    var c = cid || XZ.contactId();
    var g = XZ.glyphRoot(c);
    if (g.left <= 0) return null;
    g.left--;
    var p = XZ.glyphPick(c);
    var dup = !!(g.mine[p.id] || g.ta[p.id]);
    g.mine[p.id] = (g.mine[p.id] || 0) + 1;
    glyphLog(g, 'me', p.id, dup);
    g.last = { id: p.id, tier: p.tier, dup: dup, t: Date.now(), who: 'me' };
    /* 落卡：卡自己带 m.text（单聊导出读得通），聊天里渲染成那枚小牌 */
    var o = XZ.glyphOf(p.id) || {};
    var meName = (XZ.meName && XZ.meName(c)) || '我';
    XZ.push('me', meName + ' 抽到了字符「' + XZ.glyphName(o) + ' · ' + o.zh + '」',
      { kind: 'glyph', glyph: g.last }, c);
    XZ.touch();
    return g.last;
  };

  /* TA 抽一枚（只由 glyphTick 到点调；页面不直接调）：
     写进 ta 那本、记一笔账，返回结果给调用方去落卡。
     ⚠ 2026-11-20 用户口径：「抽字符本来就是随机的」——原先那套
     「没控制住／系统随机挤出来的」两档说法**整批作废**（那是在给
     抽字符硬编世界观）。现在只有一枚字符本身，不带任何说法。 */
  XZ.glyphTaDraw = function (cid) {
    var c = cid || XZ.contactId();
    var g = XZ.glyphRoot(c);
    var p = XZ.glyphPick(c);
    var dup = !!(g.mine[p.id] || g.ta[p.id]);
    g.ta[p.id] = (g.ta[p.id] || 0) + 1;
    glyphLog(g, 'ta', p.id, dup);
    g.last = { id: p.id, tier: p.tier, dup: dup, t: Date.now(), who: 'ta' };
    /* 名字旁的字符（2026-12-01）：开着「TA 抽到就换」时，这枚新抽到的当场挂上去。
       关着时按回复设置里的 glyphDecoPct 小概率自己换一枚（2026-12-18，出厂 2%）。
       不落聊天、不另发通知——挂饰是静悄悄换的。 */
    if (g.decoAuto) { g.deco = p.id; }
    else if (XZ.glyphDecoMaybe) XZ.glyphDecoMaybe(c);
    return g.last;
  };

  /* ---------- 名字旁的字符装饰（2026-12-01，QQ 幸运字符那套） ----------
     挂在抽屉联系人行、名字右边那一枚。四个口：
       glyphDecoOf(cid)        这一位现在挂的哪一枚（空串＝没挂）
       glyphDecoSet(cid, id)   手动挑一枚／传空＝摘掉
       glyphDecoAuto(cid)      开着时 TA 每次抽到新字符就换过来
       glyphCollected(cid)     这一位收过的字符（我或 TA 抽到都算，按十册顺序）
     账全在 XZ.glyphRoot 里（glyphs[cid] 这只桶已在 load 白名单），页面不直翻 data。 */
  XZ.glyphDecoOf = function (cid) {
    var g = XZ.glyphRoot(cid);
    return (g.deco && XZ.glyphOf(g.deco)) ? g.deco : '';
  };

  XZ.glyphDecoSet = function (cid, id) {
    var g = XZ.glyphRoot(cid);
    var o = id ? XZ.glyphOf(id) : null;
    g.deco = o ? o.w : '';
    XZ.touch();
    return g.deco;
  };

  XZ.glyphDecoAuto = function (cid) {
    return !!XZ.glyphRoot(cid).decoAuto;
  };

  XZ.glyphDecoAutoSet = function (cid, on) {
    var g = XZ.glyphRoot(cid);
    g.decoAuto = !!on;
    XZ.touch();
    return g.decoAuto;
  };

  XZ.glyphCollected = function (cid) {
    var g = XZ.glyphRoot(cid);
    var out = [];
    XZ.glyphBooksOf(cid).forEach(function (ch) {
      (ch.list || []).forEach(function (o) {
        if ((g.mine[o.w] || 0) + (g.ta[o.w] || 0) > 0) out.push(o.w);
      });
    });
    return out;
  };

  /* 让 TA 换一枚：只从这一位收过的里面挑；只有一枚时就是它自己（页面自己决定怎么提示）。 */
  XZ.glyphDecoRandom = function (cid) {
    var c = cid || XZ.contactId();
    var pool = XZ.glyphCollected(c);
    if (!pool.length) return '';
    var cur = XZ.glyphDecoOf(c);
    var next = pool[Math.floor(Math.random() * pool.length)];
    if (pool.length > 1 && next === cur) {
      var i = pool.indexOf(cur);
      next = pool[(i + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
    }
    return XZ.glyphDecoSet(c, next);
  };

  /* 默认小概率自己换挂饰（2026-12-18 用户：默认联系人有概率自己更换，非常小概率）：
     TA 抽到字符时掷一次 glyphDecoPct（出厂 2%）；中了就从这一位收过的字符里
     随机换一枚挂上（换的与现在那枚不同；还没挂过则挂上第一枚）。
     force=true 跳过掷签（量具/强制口）；群聊不挂、没有收过的、或只有当前这一枚时不空转。
     返回换上后的 id，没换返回 ''。 */
  XZ.glyphDecoMaybe = function (cid, force) {
    var c = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(c)) return '';
    var cfg = XZ.glyphCfg(c);
    if (!force) {
      if (cfg.decoPct <= 0) return '';
      if (Math.random() * 100 >= cfg.decoPct) return '';
    }
    var pool = XZ.glyphCollected(c);
    if (!pool.length) return '';
    var cur = XZ.glyphDecoOf(c);
    if (pool.length === 1 && pool[0] === cur) return '';
    return XZ.glyphDecoRandom(c);
  };

  /* 落卡的说明：只在**重复**时给一句（QQ 的幸运字符没有「特意挑给你」
     这种叙事，重复本来就是抽到同一枚）。聊天卡与通知正文共用这一处。 */
  XZ.glyphNote = function (gl) {
    return gl && gl.dup ? '这枚已经有了，又叠上一枚' : '';
  };

  /* 到点抽字（挂 app.js 的 30 秒钟，dlTick 同一「到点兑现」制）：
     过点只抽一枚再重排——离开一整天回来不会一口气补发一串。
     每次都落一张居中符牌卡进聊天（图案＋英文词＋名＋寓意＋说法）
     ＋按拍一拍那一路发通知。闪光落地时 TA 另说一句：词永远走
     XZ.pick('main')（TA 的话术只来自字卡库，不另写一套文案；
     池空不说）。 */
  XZ.glyphTick = function () {
    var cs = (XZ.data.contacts && XZ.data.contacts.length)
      ? XZ.data.contacts : [{ id: 'c0' }];
    cs.forEach(function (c) {
      if (!c || !c.id) return;
      if (!XZ.permOn('glyph', c.id)) return;
      var g = XZ.glyphRoot(c.id);
      if (Date.now() < g.nextAt) return;
      /* 夜间免打扰（2026-11-20）：夜里 TA 不抽字符——到点让过去，钟往后排；
         额度不扣（taLeft 在下面那行才动），早上不补抽。 */
      if (XZ.nightOn && XZ.nightOn()) { g.nextAt = Date.now() + glyphGap(c.id); return; }
      /* 按天额度（2026-11-19 晚补，2026-12-18 起按人可调 glyphDaily）：
         用完就把钟拨到明天零点后，别在「今天已满」上空转 30 秒一拍。 */
      if (g.taLeft <= 0) { g.nextAt = glyphTomorrow(); return; }
      g.taLeft--;
      g.nextAt = Date.now() + glyphGap(c.id);
      var gl = XZ.glyphTaDraw(c.id);
      var o0 = XZ.glyphOf(gl.id) || {};
      var text = XZ.ta(XZ.contactName(c.id) + ' 抽到了字符「' + XZ.glyphName(o0) + ' · ' + o0.zh + '」', c.id);
      /* ⚠ 2026-11-20 用户报「文案太扯淡」「聊天里显示还是很丑、太长太大」：
         原来先落一行 system 门铃、再落一张大卡（同一句话写两遍）——
         现在**只落一枚卡**（卡自己带 m.text，导出 TXT 读得通）。 */
      XZ.push('ta', text, { kind: 'glyph', glyph: gl }, c.id);
      if (gl.tier === 'flash') {
        var say = XZ.pick('main', c.id, c.id);
        if (say) XZ.push('ta', say, null, c.id);
      }
      XZ.touch();
      var o = {
        title: XZ.contactName(c.id),
        body: XZ.ta(XZ.contactName(c.id) + ' 抽到了字符「' + XZ.glyphName(o0) + ' · ' + o0.zh + '」', c.id),
        src: 'chat',
        uid: 'chat:' + c.id,
        cid: c.id,
        action: function () { XZ.notify.openChat(c.id); }
      };
      if (XZ.view === 'chuanxun') XZ.notifyFor('chuanxun', o);
      else XZ.notify.send(o);
    });
  };

  /* 点聊天里那条「X 抽到了字符「…」」时摊开的详情（2026-11-20）：
     形制借用抽字符页的头卡（.gp-big：圆牌 emoji／英文词／中文名＋来源／寓意），
     零件不另画一套；整页壳走 XZ.sheet（sheet 在 app.js，运行时调用即可）。 */
  XZ.openGlyphSheet = function (gl) {
    if (!gl || !gl.id || typeof XZ.sheet !== 'function') return;
    var o = XZ.glyphOf(gl.id);
    if (!o) return;
    var t = o.tier || 'norm';
    var tier = t === 'flash' ? '✦✦ 闪光' : t === 'rare' ? '✦ 稀有' : '普通';
    var cid = XZ.contactId();
    var who = gl.who === 'ta' ? XZ.contactName(cid) : (XZ.meName(cid) || '我');
    /* 从集邮册点开的老格可能没有 log 时间，别拿 undefined 去 dayLabel。 */
    var when = (gl.t && XZ.dayLabel ? XZ.dayLabel(gl.t) + ' · ' + XZ.hm(gl.t) : '');
    /* 2026-11-30 v201：合册的账也摆出来——字格上的 ×N 与霜边说的是同一件事，
       详情不该只说「谁抽到的这一次」。 */
    var root = XZ.glyphRoot(cid);
    var mineN = root.mine[gl.id] || 0, taN = root.ta[gl.id] || 0;
    var countLine = (mineN || taN)
      ? '<span class="gs-count">' + XZ.esc('这本册子：我 ' + mineN + ' · ' + XZ.taWord() + ' ' + taN) + '</span>'
      : '';
    /* 2026-11-30 v210：顺手说清它住哪一册，省一次「在册子里看这枚」的来回。 */
    var chapName = '';
    /* 两池都找（by id 全局唯一）：符牌可能从另一本池的会话转发过来，
       详情里的册名不该因此开天窗。 */
    [XZ.GLYPHS, XZ.GROUP_GLYPHS].some(function (book) {
      return book.some(function (c) {
        var inChap = (c.list || []).some(function (x) { return x.w === gl.id; });
        if (inChap) { chapName = c.name; return true; }
        return false;
      });
    });
    var chapLine = chapName ? '<span class="gs-chap">在 ' + XZ.esc(chapName) + ' 册</span>' : '';
    var ov = XZ.sheet('字符',
      '<div class="gs-wrap">' +
        '<div class="gp-big gs-one">' +
          '<span class="em' + (t === 'flash' ? ' g-flash' : t === 'rare' ? ' g-rare' : '') + '">' +
            XZ.glyphEmblemHTML(o, 56) + '</span>' +
          '<span class="w">' + XZ.esc(XZ.glyphName(o)) + '</span>' +
          '<span class="cap">' + XZ.esc(o.zh) + ' · ' + tier + ' · ' + XZ.esc(who + ' 抽到的') + '</span>' +
          '<span class="lore">' + XZ.esc(o.lore) + '</span>' +
          (when ? '<span class="note">' + XZ.esc(when) + '</span>' : '') +
          countLine + chapLine +
        '</div>' +
        '<button class="gs-goto" type="button" data-goto-glyph="' + XZ.esc(gl.id) + '">在册子里看这枚 ›</button>' +
      '</div>');
    /* 这一页只有一张卡、大片留白，.sheet 的 --sheet-bg（.97 半透）会让底下
       聊天字与雪花浮上来跟卡面重叠（2026-11-27 用户截图）。打标记让 CSS 换不透纸。 */
    if (ov && ov.classList) ov.classList.add('gs-ov');
    /* 详情 → 册子：关层、跳 #/glyph，再把那一格滚到视口中间并轻闪一下。
       老格/新格都按 data-id 找，不拼选择器（词全是英文，但也别赌它永远没特殊字符）。 */
    var go = ov && ov.querySelector ? ov.querySelector('.gs-goto') : null;
    if (go) go.addEventListener('click', function () {
      var id = this.getAttribute('data-goto-glyph');
      if (XZ.closeSheet) XZ.closeSheet();
      if (XZ.go) XZ.go('glyph');
      setTimeout(function () {
        var tiles = document.querySelectorAll('.gp-c'), el = null;
        for (var i = 0; i < tiles.length; i++) {
          if (tiles[i].getAttribute('data-id') === id) { el = tiles[i]; break; }
        }
        if (!el) return;
        var scroll = document.querySelector('.gp-scroll');
        if (scroll) {
          var eb = el.getBoundingClientRect(), sb = scroll.getBoundingClientRect();
          scroll.scrollTop += (eb.top - sb.top) - (scroll.clientHeight - eb.height) / 2;
        }
        el.classList.add('gp-hit');
        setTimeout(function () { el.classList.remove('gp-hit'); }, 1600);
      }, 260);
    });
  };

  /* 名字旁的字符 · 选择面板（2026-12-01）：
     从抽屉联系人行名字旁那枚点进来。只列**这一位收过的**字符（我或 TA 抽到都算），
     不另开池子、不卖新东西；没抽到过就给一条「去抽字符」。
     挑一枚＝当场挂上（底下的抽屉跟着重画）；「让 TA 换一枚」从收过的里随机挑。 */
  XZ.openGlyphDeco = function (cid) {
    if (typeof XZ.sheet !== 'function') return null;
    var c = cid || XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(c)) return null;
    var name = XZ.contactName(c);
    var ov = XZ.sheet('名字旁的字符',
      '<div class="gd-wrap">' +
        '<p class="gd-lead">挂在「' + XZ.esc(name) + '」名字右边的那一枚。点一枚就换上。</p>' +
        '<div class="gd-grid" id="gdGrid"></div>' +
        '<div class="gd-acts">' +
          '<button class="pbtn ghost" type="button" data-gd="ta">让 TA 换一枚</button>' +
          '<button class="pbtn ghost" type="button" data-gd="off">不挂字符</button>' +
        '</div>' +
        '<label class="gd-auto"><input type="checkbox" id="gdAuto">' +
          '<span>TA 抽到新字符就换过来<small>关着时按回复设置里的小概率（出厂 2%）偶尔自己换，其余只按你挑的挂</small></span></label>' +
        '<p class="gd-note" id="gdNote"></p>' +
        /* 字池入口住在这里（2026-12-01）：联系人主页那条「抽字符」按用户口径撤了，
           抽新字符不再从资料页进——挑挂饰顺手就能去抽一枚。 */
        '<button type="button" class="gd-go" data-gd="draw">' +
          '<span class="gd-go-ic" aria-hidden="true">' + (XZ.icon && XZ.icon.glyph ? XZ.icon.glyph : '') + '</span>' +
          '<span class="gd-go-t">去字池抽一枚<small>抽到新字符就回来挂上</small></span>' +
          '<span class="gd-go-ar" aria-hidden="true">›</span>' +
        '</button>' +
      '</div>',
      function (bd) {
        var gridEl = bd.querySelector('#gdGrid');
        var noteEl = bd.querySelector('#gdNote');
        var autoEl = bd.querySelector('#gdAuto');

        function paint() {
          var ids = XZ.glyphCollected(c);
          if (!ids.length) {
            gridEl.innerHTML = '';
            noteEl.textContent = '「' + name + '」还没抽到过字符——先去字池抽一枚，再回来挂。';
            return;
          }
          var cur = XZ.glyphDecoOf(c);
          gridEl.innerHTML = ids.map(function (id) {
            var o = XZ.glyphOf(id) || {};
            var t = o.tier || 'norm';
            return '<button type="button" class="gd-c' + (id === cur ? ' on' : '') +
              (t === 'flash' ? ' g-flash' : t === 'rare' ? ' g-rare' : '') +
              '" data-gdid="' + XZ.esc(id) + '" aria-pressed="' + (id === cur ? 'true' : 'false') + '">' +
              '<span class="em">' + XZ.glyphEmblemHTML(o, 20) + '</span>' +
              '<span class="w">' + XZ.esc(XZ.glyphName(o)) + '</span>' +
              (t !== 'norm' ? '<i class="star">' + (t === 'flash' ? '✦✦' : '✦') + '</i>' : '') +
              '</button>';
          }).join('');
          noteEl.textContent = '只列「' + name + '」收过的 ' + ids.length + ' 枚（你和 TA 抽到的都算）。';
        }

        paint();
        autoEl.checked = XZ.glyphDecoAuto(c);

        gridEl.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-gdid]') : null;
          if (!b) return;
          var id = b.getAttribute('data-gdid');
          if (XZ.glyphDecoSet(c, id) && XZ.toast) {
            var o = XZ.glyphOf(id) || {};
            XZ.toast('名字旁换成「' + XZ.glyphName(o) + ' · ' + o.zh + '」');
          }
          paint();
        });

        bd.addEventListener('click', function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-gd]') : null;
          if (!b) return;
          var k = b.getAttribute('data-gd');
          if (k === 'ta') {
            if (!XZ.glyphCollected(c).length) {
              if (XZ.toast) XZ.toast('「' + name + '」还没抽到过字符，先去抽一枚。');
              return;
            }
            var id = XZ.glyphDecoRandom(c);
            var o = XZ.glyphOf(id) || {};
            if (o.w && XZ.toast) XZ.toast('TA 换成了「' + XZ.glyphName(o) + ' · ' + o.zh + '」');
            paint();
            return;
          }
          if (k === 'off') {
            XZ.glyphDecoSet(c, '');
            if (XZ.toast) XZ.toast('名字旁不挂字符了');
            paint();
            return;
          }
          if (k === 'draw') {
            if (XZ.closeSheet) XZ.closeSheet();
            if (XZ.closeDrawer) XZ.closeDrawer();
            if (XZ.go) XZ.go('glyph');
          }
        });

        autoEl.addEventListener('change', function () {
          var on = XZ.glyphDecoAutoSet(c, autoEl.checked);
          if (XZ.toast) XZ.toast(on ? '开着：TA 抽到新字符就换过来' : '关着：只按你挑的挂');
        });
      });
    return ov;
  };

  /* 这一本合册的统计（页头总览条用）：收了几枚、稀有几枚、闪光几枚。
     「收了」＝我或 TA 抽到过都算（合册口径）。 */
  XZ.glyphStatsOf = function (cid) {
    var g = XZ.glyphRoot(cid);
    var seen = {};
    var got = 0, rare = 0, flash = 0;
    [g.mine, g.ta].forEach(function (book) {
      Object.keys(book).forEach(function (id) {
        if (seen[id] || !BY[id]) return;
        seen[id] = 1;
        got++;
        var t = BY[id].tier;
        if (t === 'flash') flash++;
        else if (t === 'rare') rare++;
      });
    });
    return { got: got, rare: rare, flash: flash, total: XZ.glyphPoolSize(cid) };
  };
})();
