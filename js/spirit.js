/* 虚拟精神体内核（js/spirit.js）
   ---------------------------------------------------------------
   **动物塑**（2026-11-21 用户二次划线：「真的是精神体，精神体是动物塑，
   不要拟人」）＝把这一位想象成一只动物形精神体：是 TA 意识的延伸，
   不是独立宠物，更不是一个长着动物耳朵的人。它不站、不穿、不摆手势、
   不打哑谜、不说话——只做动物会做的事、只呈现精神体会有的样子。
   ⚠ 文案判据写在 MANIFEST 上方那段注释里，改池子前先读它。
   ⚠ 当前形态只保留猫／兔／狐。狗、鹿、狼、蛇、鸟均已从池子与画法删除；
     老档里存着这些形态时靠 spValid 自动回落猫，不写迁移。
     开场可能被联系人两只一起换形（formSwap），体型四档（SIZES，含每次掷的 rand）。
     形态/体型是**用户内容**，跟名字/毛色一样落 data.spirit。

   它的出现、神态、小动作、传话**全部现场随机**，
   跟联系人页的状态卡（data.misc.status）没有任何关系（2026-11-20 用户定）。

   随机口径照 XZ.pick：均匀 Math.random + 最近若干条不重复（recent 窗口），
   页面只调 XZ.Spirit.scene / pick，不自己 Math.random 翻池。

   设定（名字／毛色／瞳色／花纹／形态／体型）按联系人各存一份在 data.spirit；
   毛色瞳色是「用户给精神体设定的形象」，属用户内容（同头像/背景图），
   不走全站去色相那条规矩；UI 骨架仍守灰阶＋冰蓝。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* ---------- 出厂设定 ---------- */
  var COATS = [
    { k: 'snow', n: '雪', c: '#efeeec' },
    { k: 'ash', n: '烟灰', c: '#b9b8b6' },
    { k: 'ink', n: '墨', c: '#4a4a4d' },
    { k: 'cream', n: '奶油', c: '#d9c9ad' },
    { k: 'ginger', n: '橘', c: '#c98f5a' },
    { k: 'silver', n: '银', c: '#cfd3d6' },
    { k: 'brown', n: '棕', c: '#8b7359' },
    { k: 'white', n: '白', c: '#ffffff' }
  ];
  var EYES = [
    { k: 'gold', n: '金', c: '#c9a227' },
    { k: 'amber', n: '琥珀', c: '#b5651d' },
    { k: 'bluegray', n: '灰蓝', c: '#6d8b9c' },
    { k: 'green', n: '碧', c: '#5c8a5a' },
    { k: 'ice', n: '冰', c: '#7fa9b8' },
    { k: 'dark', n: '墨', c: '#3b3b3f' }
  ];
  var PATTERNS = [
    { k: 'solid', n: '纯色' },
    { k: 'tabby', n: '条纹' },
    { k: 'calico', n: '花斑' },
    { k: 'tuxedo', n: '白肚皮' }
  ];

  /* 神态：决定眼型 / 耳位 / 尾形 / 实体化程度，不决定颜色——颜色由用户定。
     ⚠ 名字用**身体说法**，不用人类情绪词（2026-11-21 用户：「我本来就是
       自己从这个虚拟精神体里观察联系人的状态，而不需要你多嘴」）——
       写「炸毛／塌耳／揣手」，不写「生气／委屈／想你了」。
       情绪词一写上去，等于替用户把观察结论说完了；身体词把这一步留给他。 */
  var MOODS = [
    { k: 'calm', n: '半阖', eye: 'half', ear: 'up', tail: 'sway', mouth: 'soft', solid: 0.68 },
    { k: 'happy', n: '呼噜', eye: 'squint', ear: 'up', tail: 'curl', mouth: 'smile', solid: 0.92 },
    { k: 'shy', n: '偏头', eye: 'half', ear: 'side', tail: 'wrap', mouth: 'small', solid: 0.74 },
    { k: 'miss-you', n: '立尾', eye: 'round', ear: 'up', tail: 'high', mouth: 'smile', solid: 0.86 }
  ];

  /* 七类语境。每类是一句「呈现」文案，抽到哪句全凭运气。
     ⚠ 口径（2026-11-21 六改，用户原话：「精神体的行为是要替恋人说出 ta
     说不出口的话，而不是单纯可爱」＋上一条「精神体是动物塑，不要拟人」）：
     两件事一起守——
     ① **只写动物身体做得出来的事**（闻／舔／蹭／蹲／趴／钻／挡／拖／守／
        收爪／贴／跟／让／抬头／低头），不写人的台词、不写心理旁白；
     ② **每个动作都要落在「说不出口的那句话」上**：想你、别走、看我、
        我吃醋了、对不起、我怕你不要我、我等你很久了、我先低头但你得接住。
        动作本身负责把这句话做出来，页面一个字都不替它说出口。
     ✗ 三个都要删：纯可爱（追光点、扑空、踩奶到眯眼）、拟人（「像在」「假装」
       「故意」「摆出一副」「替 TA」「没好意思说出口」）、以及替用户下结论
       （「那是 TA 没说出口的想念」）。
     ✓ 人这一侧只写生理与动作（手停在半空、呼吸慢半拍、把手机放下），
       让读者自己把那句话接上。 */
  var MANIFEST = [
    '你还没进门，门缝底下先探进来半只爪子。',
    '你叫它，它不过来；你不叫了，它从柜子后面慢慢走出来。',
    '它总在你背过身的时候才凝实，你一回头，又淡下去。',
    '它浮在你一臂远的地方，你走近一步，它退半步，始终不让你碰着。',
    '你说话的时候它不现身，等屋里静下来，它才在你脚边成形。',
    '你伸手，它偏开头；你把手收回去，它又把鼻尖凑回来。',
    '你很久没叫它，它把自己摊在你看得见的地板上，一动不动。'
  ];
  var LINK = [
    '它把额头抵在你手心里，抵了很久，直到你手指发酸。',
    '它钻进你外套的下摆，只露出一截尾巴，热得你不敢动。',
    '它跳上你的膝头，爪子全收着，整个重量都压下来，你一动它也不起。',
    '你刚一抬手，它就把脑袋塞进你掌心。',
    '它贴着你坐下，肩膀抵着你的腿；你挪一寸，它跟一寸。',
    '它用鼻尖蹭你的下巴，蹭完低头去舔爪子，却没走。',
    '它趴在你胸口，耳朵贴着你的心跳；你呼吸重一点，它就抬头看你。'
  ];
  var TERRITORY = [
    '你身上带了别人的气味，它凑近闻了很久，然后把脸埋进你怀里蹭。',
    '你对着手机笑，它走过来，一屁股坐在屏幕和你之间。',
    '你叫了别人的名字，它耳朵动了一下，转身去舔爪子，舔得很用力。',
    '它把你随手放下的东西一件一件扒到自己窝里，堆成一堆。',
    '有别的精神体靠近你，它不叫，只挤到中间，把你整个挡住。',
    '它趴在你常坐的位置上，你来了也不挪。'
  ];
  var PLAY = [
    '你把手机放下，它伸爪把手机推远一点，然后看着你。',
    '你摸它两下就停，它用头顶你的手，顶到你继续摸为止。',
    '它扑你的脚踝，扑到一半收住爪子，改成用肉垫拍了一下。',
    '它把一件小东西放在你键盘上，坐在旁边等你发现。',
    '你伸手逗它，它躲开，绕一圈又回到你手边，再躲一次。'
  ];
  var EMOTION = [
    '你回来晚了，它没过来；你坐下以后，它才贴着你的脚踝卧下。',
    '它把自己塞进柜子和墙的缝里，只留一截尾巴在外面。',
    '你语气重了一点，它耳朵塌下去，退到墙角，眼睛还看着你。',
    '它趴着，鼻尖贴地；你伸手，它就闭上眼，不躲也不迎。',
    '它把脸埋进你的衣服里，肩膀一抽一抽，没出声。',
    '你哄它，它别过头；你不哄了，它自己慢慢挪回来，趴在你脚边。'
  ];
  var SEPARATION = [
    '你走的时候它送到门口；门关上，它在门后蹲到天黑。',
    '分开的日子它一天比一天淡；你回来那天，它一点点重新变实。',
    '它守在你上次坐过的那块地板，谁来都不让。',
    '你回来，它先冲过来，到你面前又刹住，转身走开两步，再回头。',
    '它把你的旧衣服拖进窝里，睡在上面，睡了很多天。',
    '你一开门，它从很远的地方跑过来，爪子在地板上打滑。'
  ];
  /* 双向：两只精神体之间那点事。{a}=发起动作的那只，{b}=另一只，抽完替换成各自名字。 */
  var MUTUAL = [
    '{a}凑到 {b} 身边卧下，{b} 往后缩了缩，又自己挨回来。',
    '{b}用屁股把 {a} 挤开半步，占住离你更近的那块地板，{a} 没动。',
    '{a}凑过去闻 {b} 的耳根，{b} 偏头躲开，又自己凑回去。',
    '{a}把下巴搁在 {b} 背上，{b} 的耳朵动了动，没躲。',
    '{a}冲别处哈了一口气，转过身把 {b} 从头到尾舔了一遍。',
    '{b}把 {a} 的一只爪子扒到自己肚皮底下，按着不让抽走。'
  ];
  /* 我的精神体：{ta}=联系人，{a}=联系人的精神体，{b}=我的精神体。
     只写它主动亲近联系人或对方精神体的动作，不写等待用户、守用户的物品。
     模板在渲染时才换成当下名字；历史仍存那一刻的成句。 */
  var ME_ACTIONS = [
    '它凑到{ta}身边，用鼻尖轻轻碰了碰{ta}的手背。',
    '它挨着{ta}坐下，把下巴搁在{ta}的膝上。',
    '{ta}伸手的时候，它主动把额头抵进对方掌心。',
    '它绕着{ta}走了一圈，最后贴在{ta}脚边卧下。',
    '它蹲在{ta}身旁，耳朵一直朝着{ta}说话的方向。',
    '它把脑袋探到{a}面前，慢慢眨了一下眼。',
    '它凑近{a}闻了闻，又用额头轻轻抵住对方。',
    '它挨着{a}卧下，谁也没先挪开。'
  ];

  /* 物种动作：共同池保留亲近/分离，特征动作只进对应物种，避免兔也卷长尾。 */
  var SPECIES_BEHAVIOR = {
    cat: {
      link: [
        '它把尾尖绕上你的手腕，绕了一圈，收得有点紧。',
        '它贴着你的颈侧卧下，尾巴搭在你肩上，呼吸一下一下落在你手上。',
        '它把前爪搭在你手腕上，压住你要收回去的那一下。'
      ],
      territory: [
        '它横过尾巴挡在你和门之间，你抬脚，它就把尾巴再挪过来一点。',
        '它霸住你的键盘，你伸手赶，它只用爪子按住那只手。'
      ],
      play: [
        '它追自己的尾巴，追着追着停下来，看你有没有在看。',
        '它把笔叼走放到门口，蹲在那里守着，等你来拿。'
      ],
      emotion: [
        '它背对着你，尾巴一下一下拍地板；你叫它，它只动耳朵。'
      ],
      separation: [
        '你收拾行李，它把尾巴搭在箱扣上，你伸手，它又挪回来。',
        '你换好鞋，它先把尾巴横在门口，又在你伸手时慢慢让开。'
      ],
      taSelf: [
        '它把自己团成一团，尾巴盖住鼻子，耳朵还朝着你的方向。',
        '它守着你的空椅子，尾巴尖一下一下扫过椅面。'
      ],
      me: [
        '它凑到{ta}的猫身边，把尾巴轻轻搭在对方背上。',
        '它用鼻尖碰{ta}的猫的耳朵，碰完又挨近一点。',
        '它把前爪搭在{ta}的猫的爪子上，两只一起收了收。'
      ],
      mutual: [
        '{a}把尾巴搭在 {b} 背上，{b} 动了一下，{a} 也没收。',
        '{b}去碰 {a} 的尾尖，{a} 把尾巴收回半寸，又放回来。',
        '{a}用爪子按住 {b} 的爪子，两只谁也没先抽走。'
      ]
    },
    rabbit: {
      link: [
        '它竖起耳朵听你说话，听完了才把鼻尖抵进你掌心。',
        '它靠过来坐下，后脚贴着你的脚踝，一缩一缩地蹭。',
        '你摸它的背，它把身体压低，耳朵却一直朝着你的声音。'
      ],
      territory: [
        '它挡在你和门口，两只前爪扒住门缝，你怎么叫也不挪。',
        '你伸手拿它的草球，它立刻用头顶住你的手心，死活不给。'
      ],
      play: [
        '它蹦到你脚边，又突然定住，只有鼻尖还在一耸一耸。',
        '它把你放在地上的草叶一根根拖回窝里，拖完还守在那堆旁边。'
      ],
      emotion: [
        '它背对着你，后脚一下一下蹬地；你叫它，它只把耳朵压下去。',
        '它钻进纸箱最里面，只露出两只耳朵，你伸手也看不到它的眼睛。'
      ],
      separation: [
        '你收拾行李，它跳进箱角卧下，任你怎么叫也不出来。',
        '你走到门口，它追上来又停下，两只后脚在原地蹬了两下。'
      ],
      taSelf: [
        '它把自己的草窝扒成一个坑，卧进去，只把鼻尖留在外面。',
        '它守着你脱下的鞋，耳朵一直朝着门口的方向。'
      ],
      me: [
        '它凑到{ta}的兔旁边，用鼻尖轻轻碰了碰对方的耳朵。',
        '它和{ta}的兔并肩蹲着，两只耳朵一起朝着声音来的方向。',
        '它往{ta}的兔身边挪了挪，给对方让出半个草窝。'
      ],
      mutual: [
        '{a}竖起耳朵，用鼻尖把 {b} 往自己身边顶了顶。',
        '{a}拿短尾巴轻轻碰了碰 {b}，{b} 往前挪了半步。',
        '{b}靠近 {a} 时，{a} 用后脚蹬了蹬草，又让出身边的位置。'
      ]
    },
    fox: {
      link: [
        '它把蓬松的尾巴铺在你脚边，自己紧挨着你的腿坐下。',
        '它叼着你的袖口往怀里带，带一下就抬头看你。',
        '它把鼻尖埋进你掌心，尾巴一圈一圈扫过你的手背。'
      ],
      territory: [
        '它用大尾巴扫过你和门之间的空位，自己往中间一坐。',
        '它把你落在椅上的外套拖到自己身下，压着不让你拿。'
      ],
      play: [
        '它绕着你走了一圈，尾巴扫过你的裤脚，又回到你面前蹲下。',
        '它把一件小东西叼到你脚边，退后一步等你捡。'
      ],
      emotion: [
        '它把脸埋进蓬松的尾巴里，只露一截鼻尖，你伸手它才慢慢抬头。',
        '它退到纸箱后面，尾巴却留在外面，一下一下扫着地板。'
      ],
      separation: [
        '你换好鞋，它咬住你的衣摆往屋里拖，拖两步又松开。',
        '你关门以后，它把尾巴横在门缝上，守着那一点没散尽的温度。'
      ],
      taSelf: [
        '它把尾巴盖在鼻子上，耳朵却还朝着你的声音。',
        '它守着你坐过的位置，蓬松的尾巴在身前铺成一片。'
      ],
      me: [
        '它凑到{ta}的狐身边，用鼻尖碰了碰对方的耳根。',
        '它把尾巴铺在{ta}的狐脚边，自己紧挨着对方坐下。',
        '它低头拨了拨{ta}的狐嘴边的叶子，又往对方身边靠了靠。'
      ],
      mutual: [
        '{a}把大尾巴铺到 {b} 脚边，{b} 踩上去，{a} 也没动。',
        '{b}去咬 {a} 的尾尖，{a} 轻轻一甩，又让 {b} 咬住。',
        '{a}叼来一片羽毛放在 {b} 面前，退后一步，{b} 低头拨了拨。'
      ]
    }
  };

  var CATS = [
    { k: 'manifest', n: '显 现', pool: MANIFEST },
    { k: 'link', n: '联 动', pool: LINK },
    { k: 'territory', n: '领 地', pool: TERRITORY },
    { k: 'play', n: '互 动', pool: PLAY },
    { k: 'emotion', n: '情 绪', pool: EMOTION },
    { k: 'separation', n: '离 合', pool: SEPARATION },
    { k: 'mutual', n: '双 向', pool: MUTUAL }
  ];
  var BY_K = {};
  CATS.forEach(function (c) { BY_K[c.k] = c; });

  /* ---------- 形态：猫／兔／狐 ----------
     狗、鹿、狼、蛇、鸟已删除；老档存着这些值时 spValid 不认，cfg/cfgMe 自动回猫。
     开场换形从 SPECIES 抽，不会再抽到已删形态。画风保持圆萌。 */
  var SPECIES = [
    { k: 'cat', n: '猫' },
    { k: 'rabbit', n: '兔' },
    { k: 'fox', n: '狐' }
  ];
  var SP_BY_K = {};
  SPECIES.forEach(function (s) { SP_BY_K[s.k] = s; });
  function spName(k) { return (SP_BY_K[k] || SP_BY_K.cat).n; }
  function spValid(k) { return !!SP_BY_K[k]; }
  var MOOD_NAMES = {
    cat: { calm: '半阖', happy: '呼噜', shy: '偏头', 'miss-you': '立尾' },
    rabbit: { calm: '半垂耳', happy: '鼻尖轻动', shy: '偏头', 'miss-you': '竖耳' },
    fox: { calm: '半阖眼', happy: '轻摆尾', shy: '偏头', 'miss-you': '立尾' }
  };
  function moodName(species, mood) {
    var names = MOOD_NAMES[spValid(species) ? species : 'cat'];
    return names && mood ? (names[mood.k] || mood.n) : '';
  }

  /* 体型四档：一样大／TA 大／我 大／随机（每次显现掷一次，TA 大或我 大） */
  var SIZES = [
    { k: 'same', n: '一样大' },
    { k: 'ta', n: 'TA 大' },
    { k: 'me', n: '我 大' },
    { k: 'rand', n: '随机' }
  ];
  function sizeValid(k) { return SIZES.some(function (s) { return s.k === k; }); }
  function sizeResolve(k) {
    if (k === 'rand') return Math.random() < 0.5 ? 'ta' : 'me';
    return sizeValid(k) ? k : 'ta';
  }

  /* 折耳形（塌耳／揣手专用，2026-11-24 十二改）：画的是**左耳**，右耳镜像。
     半塌＝耳根还立着一点、耳尖往外折下来：d＝立着的那截，flap＝折下来的耳尖
     （两笔同一个毛色，合起来是一整只耳朵），pi＝粉内耳（照解剖只露一点点，
     折下来的耳背挡掉大半）。坐标与 catG 的 300×260 同一套（头圆 cx145 cy98）。 */
  /* 折耳形（塌耳／揣手专用，2026-11-24 十二改）：画的是**左耳**，右耳镜像。
     半塌＝耳根还立着一点、耳尖往外折下来：d＝立着的那截耳根，flap＝折下来的
     耳尖（两笔同一个毛色，合起来是一整只耳朵）。**不画粉内耳**——耳朵折过去
     看到的是耳背，粉内耳要画在耳根上就成了一块浮在头顶的粉斑（试过，更丑）。
     坐标与 catG 的 300×260 同一套（头圆 cx145 cy98 rx58 ry50）。 */
  var FOLD_EAR = {
    d: 'M103 96 C97 74 100 48 110 26 Q114 18 121 27 C137 46 153 68 167 87 Q171 95 160 99 Z',
    flap: 'M110 27 C101 20 92 23 87 31 Q84 37 90 40 Q97 40 103 34 C107 32 111 30 110 27 Z',
    pi: ''
  };


  /* 2026-11-21 六改：这一页**只用来查看**（用户：「我只是用来看彩蛋的」），
     所以不再摆七枚语境钮让人点——那会把观察变成点菜，还画成一格一格的表格。
     现在每次显现从下面四类里随机带出两条（显/联动/双向是固定三行，不再重复抽）：
     抽到哪两类、各是哪一句，全走 XZ.pick（均匀 + recent 不连重）。
     页面不自己翻池，改「出现什么」只改这里。 */
  var CTX_KEYS = ['territory', 'play', 'emotion', 'separation'];
  var CTX_PER_SCENE = 2;

  /* 实体化程度 → 一句人话（页面与历史共用，别在两处各写一档阈值） */
  function solidWord(s) {
    if (s >= 0.9) return '凝实';
    if (s >= 0.7) return '清晰';
    if (s >= 0.5) return '半透';
    return '很淡';
  }

  /* ===================== 日定场 · 有因随机（2026-11-29） =====================
     用户口径：「保持随机机制，但要有趣、可以探索联系人想法」＋「同一件事看一整天，
     变化才有意义」。以前每次 mount 整场重掷，看十次是十次抽奖；现在分两层：
       ① **当天的底**（神态／实体化／两枚信号／带哪两类语境）由 date + cid 定死，
          且落进 data.spirit[cid].day，同一天回来看是同一只，跨天才换；
       ② **每场的句子**仍现场现抽（XZ.pick），所以「再显现一次」换的是动作，不是这只动物。
     ⚠ 权重只偏置「抽到哪一类」的机会，不指定结果，也不写「你没回消息它就难过」那种因果；
       页面一个字都不解释——它仍是观察，不是催债。
     ⚠ `scene()` 不带 `{daily:true}` 时口径一字未变（量具里 80 次随机那几条照旧走老路）。 */
  function dayKeyOf(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function hash32(s) {
    var h = 2166136261;
    s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* 加权取一枚：weightOf 返回 <=0 就是「这次不想要它」，不是禁用 */
  function wpick(rnd, list, weightOf) {
    var total = 0, i, w;
    for (i = 0; i < list.length; i++) total += Math.max(0, weightOf(list[i], i) || 0);
    if (!(total > 0)) return list[Math.floor(rnd() * list.length)];
    var x = rnd() * total;
    for (i = 0; i < list.length; i++) {
      w = Math.max(0, weightOf(list[i], i) || 0);
      x -= w;
      if (x <= 0) return list[i];
    }
    return list[list.length - 1];
  }
  function dayStart(ts) {
    var d = new Date(ts || Date.now());
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /* 这一位此刻的真实状态：只读，不改任何账。
     gapH＝距最后一句过了几小时；lastFrom＝最后一句是谁说的；unread＝TA 那几句还没看；
     todayN＝今天说了几句；days＝从第一句到今天第几天；streak＝连着第几天说话；
     annivIn＝最近一个纪念日还有几天；night＝夜里；has*=近七天有没有信／礼物／通话。 */
  function stateOf(cid) {
    var id = cid || XZ.contactId();
    var ms = [];
    try {
      ms = (XZ.chat(id).msgs || []).filter(function (m) { return m && m.from !== 'system' && m.t; });
    } catch (e) { ms = []; }
    var last = ms.length ? ms[ms.length - 1] : null;
    var now = Date.now();
    var gapH = last ? (now - last.t) / 3600000 : 999;
    var day0 = dayStart(now);
    var todayN = ms.filter(function (m) { return m.t >= day0; }).length;
    var firstAt = ms.length ? ms[0].t : 0;
    var days = firstAt ? Math.floor((day0 - dayStart(firstAt)) / 86400000) + 1 : 0;
    var byDay = {};
    ms.forEach(function (m) { byDay[dayStart(m.t)] = 1; });
    var streak = 0, cursor = day0;
    if (!byDay[cursor]) cursor -= 86400000;
    while (byDay[cursor]) { streak++; cursor -= 86400000; }
    var unread = 0;
    var seenAt = (XZ.data.seen || {})['chat:' + id];
    if (!seenAt) seenAt = (XZ.data.seen || {}).chuanxun || 0;
    ms.forEach(function (m) { if (m.from === 'ta' && m.t > seenAt) unread++; });
    var annivIn = null;
    try {
      XZ.annivOf(id).forEach(function (a) {
        var g = XZ.annivDays(a.date);
        /* 只认「今天」与「还有几天」；已经过去的那一天不算临近，
           否则任何一个旧纪念日都会常驻，「临近」就永远成立。 */
        if (g.kind === 'past') return;
        var n = g.kind === 'today' ? 0 : g.n;
        if (annivIn === null || n < annivIn) annivIn = n;
      });
    } catch (e) {}
    var hop = now - 7 * 86400000;
    var hasLetter = false, hasGift = false, hasCall = false;
    try {
      hasLetter = (XZ.data.letters || []).some(function (l) {
        return l && l.t >= hop && XZ.letterCid(l) === id;
      });
    } catch (e) {}
    try {
      hasGift = ((XZ.data.gifts || {})[id] || []).some(function (g) { return g && g.t >= hop; });
    } catch (e) {}
    try {
      hasCall = (XZ.data.calls || []).some(function (c) {
        return c && c.cid === id && c.startAt >= hop && c.outcome === 'answer';
      });
    } catch (e) {}
    var hour = new Date(now).getHours();
    return {
      gapH: gapH, lastFrom: last ? last.from : '', unread: unread, todayN: todayN,
      days: days, streak: streak, annivIn: annivIn, night: hour >= 23 || hour < 7,
      hasLetter: hasLetter, hasGift: hasGift, hasCall: hasCall
    };
  }

  /* 真实状态 → 权重。只偏置概率，不保证任何一条；
     症状越重（越久没来）越偏「离合／情绪」，刚有过往来越偏「互动／联动」。 */
  function biasOf(st) {
    var w = {
      cat: { manifest: 1, link: 1, territory: 1, play: 1, emotion: 1, separation: 1 },
      mood: { calm: 1, happy: 1, shy: 1, 'miss-you': 1 },
      solid: 0, signal: 0
    };
    function mul(k, v) { w.cat[k] = (w.cat[k] || 1) * v; }
    function mood(k, v) { w.mood[k] = (w.mood[k] || 1) * v; }
    /* 还没说过话的新档不按「冷落」算——没有消息不等于被晾着。 */
    if (!st.days) return w;
    if (st.gapH > 72) {
      mul('separation', 3.2); mul('emotion', 1.8); mul('manifest', 1.6);
      w.solid -= 0.18; w.signal -= 1; mood('calm', 2.6);
    } else if (st.gapH > 24) {
      mul('separation', 2); mul('emotion', 1.5);
      w.solid -= 0.1; w.signal -= 1; mood('calm', 1.8);
    } else if (st.gapH < 2) {
      mul('link', 1.9); mul('play', 1.6);
      w.solid += 0.08; w.signal += 1; mood('happy', 1.8);
    }
    if (st.lastFrom === 'ta' && st.unread > 0) {
      mul('territory', 2.8); mul('emotion', 1.6); mul('link', 1.3);
      w.solid += 0.04; mood('shy', 2.2);
    }
    if (st.todayN >= 20) {
      mul('play', 1.8); mul('link', 1.4);
      w.solid += 0.08; w.signal += 1; mood('happy', 1.6);
    }
    if (st.night) { w.solid -= 0.08; mul('play', 0.55); mood('calm', 1.5); }
    if (st.hasGift || st.hasLetter) {
      mul('play', 1.7); mul('link', 1.4);
      w.solid += 0.08; w.signal += 1; mood('happy', 1.7);
    }
    if (st.hasCall) { mul('link', 1.6); w.solid += 0.05; mood('happy', 1.3); }
    if (st.annivIn !== null && st.annivIn <= 7) {
      mul('link', 1.5); w.solid += 0.06; mood('miss-you', 1.9);
    }
    if (st.days >= 30) mul('link', 1.15);
    return w;
  }

  function clamp01(n) { return Math.max(0.3, Math.min(1, n)); }
  function moodClone(m, solid) {
    return {
      k: m.k, n: m.n, eye: m.eye, ear: m.ear, tail: m.tail, mouth: m.mouth,
      solid: Math.round(clamp01(solid) * 100) / 100
    };
  }
  /* 当天的底（ts 只在量具里传：传了就不读/不写缓存，按那一刻现算，便于验种子） */
  function dayStateOf(cid, ts) {
    var id = cid || XZ.contactId();
    var key = dayKeyOf(ts);
    var pinned = ts != null;
    var d = root()[id];
    if (!pinned && d && d.day && d.day.key === key && d.day.mood && Array.isArray(d.day.ctxKinds)) {
      return d.day;
    }
    var rnd = mulberry32(hash32('xzsp|' + key + '|' + id));
    var st = stateOf(id);
    var w = biasOf(st);
    var m = wpick(rnd, MOODS, function (x) { return w.mood[x.k]; });
    var mood = moodClone(m, m.solid + w.solid + (rnd() - 0.5) * 0.06);
    var mm = wpick(rnd, MOODS, function (x) { return w.mood[x.k]; });
    var meMood = moodClone(mm, mm.solid + (rnd() - 0.5) * 0.08);
    var sig = Math.max(1, Math.min(5, Math.round(1 + rnd() * 4 + w.signal)));
    var sigMe = Math.max(1, Math.min(5, Math.round(1 + rnd() * 4 + w.signal)));
    var kinds = CTX_KEYS.slice(), picked = [];
    while (picked.length < CTX_PER_SCENE && kinds.length) {
      var k = wpick(rnd, kinds, function (x) { return w.cat[x]; });
      kinds = kinds.filter(function (x) { return x !== k; });
      picked.push(k);
    }
    var out = { key: key, mood: mood, meMood: meMood, signal: sig, signalMe: sigMe, ctxKinds: picked };
    if (!pinned) {
      var r = root();
      if (!r[id] || typeof r[id] !== 'object' || Array.isArray(r[id])) r[id] = XZ.Spirit.defaults();
      r[id].day = out;
      XZ.touch();
    }
    return out;
  }

  /* ---------- 它的窝（2026-11-29）----------
     「窝里的东西」不另存一份：全部从真实账本按 cid 现读现排（信／礼物／通话／纪念日），
     所以不会重复、不会过期、也不会凭空多出一件。翻窝＝翻这段关系里真发生过的事。
     每条只写事实（哪天、是什么），不写心理、不替谁说话。 */
  var NEST_MAX = 8;
  function agoWord(t) {
    var n = Math.floor((dayStart(Date.now()) - dayStart(t)) / 86400000);
    if (n < 0) return Math.abs(n) + ' 天后';
    if (n === 0) return '今天';
    if (n === 1) return '昨天';
    if (n < 30) return n + ' 天前';
    return Math.floor(n / 30) + ' 个月前';
  }
  function nestOf(cid) {
    var id = cid || XZ.contactId();
    var out = [];
    function push(k, t, name, ago) {
      if (!t || t < 0) return;
      out.push({ k: k, t: t, name: name, ago: ago || '' });
    }
    try {
      (XZ.data.letters || []).forEach(function (l) {
        if (!l || !l.t || XZ.letterCid(l) !== id) return;
        push('letter', l.t, l.from === 'me' ? '你寄的信' : '它寄来的信');
      });
    } catch (e) {}
    try {
      ((XZ.data.gifts || {})[id] || []).forEach(function (g) {
        if (!g || !g.t) return;
        push('gift', g.t, g.name || '一份心意');
      });
    } catch (e) {}
    try {
      (XZ.data.calls || []).forEach(function (c) {
        if (!c || c.cid !== id || !c.startAt || c.outcome !== 'answer') return;
        push('call', c.startAt, c.mode === 'video' ? '那次视频' : '那通电话');
      });
    } catch (e) {}
    try {
      XZ.annivOf(id).forEach(function (a) {
        var ts = new Date(String(a.date).replace(/-/g, '/') + ' 00:00:00').getTime();
        if (!ts) return;
        /* 纪念日按「第几天／还有几天」报，不按「几个月前」——那是它记着的日子，不是旧物。 */
        var g = XZ.annivDays(a.date);
        var ago = g.kind === 'future' ? ('还有 ' + g.n + ' 天') : g.kind === 'today' ? '今天' : ('第 ' + g.n + ' 天');
        push('anniv', Math.min(ts, Date.now()), a.name || '那一天', ago);
      });
    } catch (e) {}
    out.sort(function (a, b) { return b.t - a.t; });
    return out.slice(0, NEST_MAX).map(function (o) {
      o.ago = o.ago || agoWord(o.t);
      o.day = XZ.dayLabel(o.t);
      return o;
    });
  }

  /* 只记「偶遇」的四类语境（显现/靠近/双向每场都在，计进来就把进度撑满了）
     ＋三种形态。存在 data.spirit[cid].seen；只加不减。清空历史不动它（那是另一本账）。 */
  function seenOf(cid) {
    var id = cid || XZ.contactId();
    var d = root()[id];
    var raw = d && d.seen && typeof d.seen === 'object' ? d.seen : {};
    var out = { cat: {}, sp: {}, n: 0, spN: 0, firstAt: Number(raw.firstAt) || 0, lastAt: Number(raw.lastAt) || 0 };
    CTX_KEYS.forEach(function (k) { out.cat[k] = Math.max(0, Number(raw.cat && raw.cat[k]) || 0); });
    SPECIES.forEach(function (s) { out.sp[s.k] = Math.max(0, Number(raw.sp && raw.sp[s.k]) || 0); });
    CTX_KEYS.forEach(function (k) { if (out.cat[k]) out.n++; });
    SPECIES.forEach(function (s) { if (out.sp[s.k]) out.spN++; });
    return out;
  }
  function seenMark(cid, kinds, species) {
    var id = cid || XZ.contactId();
    var r = root();
    if (!r[id] || typeof r[id] !== 'object' || Array.isArray(r[id])) r[id] = XZ.Spirit.defaults();
    var d = r[id];
    if (!d.seen || typeof d.seen !== 'object') d.seen = { cat: {}, sp: {} };
    if (!d.seen.cat || typeof d.seen.cat !== 'object') d.seen.cat = {};
    if (!d.seen.sp || typeof d.seen.sp !== 'object') d.seen.sp = {};
    var now = Date.now();
    (Array.isArray(kinds) ? kinds : []).forEach(function (k) {
      if (!BY_K[k]) return;
      d.seen.cat[k] = Math.max(0, Number(d.seen.cat[k]) || 0) + 1;
    });
    var sp = spValid(species) ? species : 'cat';
    d.seen.sp[sp] = Math.max(0, Number(d.seen.sp[sp]) || 0) + 1;
    d.seen.firstAt = d.seen.firstAt || now;
    d.seen.lastAt = now;
    XZ.touch();
    return seenOf(id);
  }

  /* 历史里的「变化」：只报事实（实体化比上一次显现更实／更淡、最常出现哪一类），不解释。
     ⚠ 「上一次」＝**上一个不同日子的那条**：日定场之后同一天刷好几次，实体化本来就一样，
       跟同日的上一条比永远「一样」，读不出病程。类别也按「每天只算最新一场」计。 */
  function histTrend(cid) {
    var id = cid || XZ.contactId();
    var list = histRaw(id).filter(function (h) { return h && h.t && Array.isArray(h.lines); });
    if (list.length < 2) return null;
    var a = list[0];
    var keyA = dayKeyOf(a.t);
    var prev = null;
    for (var i = 1; i < list.length; i++) {
      if (dayKeyOf(list[i].t) !== keyA) { prev = list[i]; break; }
    }
    var out = { sameDay: !prev, solid: '', cat: null };
    if (prev && typeof a.sd === 'number' && typeof prev.sd === 'number') {
      var dd = a.sd - prev.sd;
      out.solid = Math.abs(dd) < 0.05 ? '一样' : dd > 0 ? '更实' : '更淡';
    }
    var counts = {}, top = '', topN = 0, seenDay = {};
    var nameToK = {};
    CATS.forEach(function (c) { nameToK[c.n] = c.k; });
    list.forEach(function (h) {
      var dk = dayKeyOf(h.t);
      if (seenDay[dk]) return;      /* 一天只算最新那一场 */
      seenDay[dk] = 1;
      (h.lines || []).forEach(function (r) {
        if (!r || !r.n) return;
        var k = r.k || nameToK[r.n];
        if (CTX_KEYS.indexOf(k) < 0) return;
        counts[r.n] = (counts[r.n] || 0) + 1;
        if (counts[r.n] > topN) { topN = counts[r.n]; top = r.n; }
      });
    });
    if (top) out.cat = { n: top, v: topN };
    return out;
  }

  /* ---------- 历史账（2026-11-21）----------
     用户口径：「右上角要有历史记录」——这一页只看，看过的样子得留得下来。
     按联系人记在 data.spirit[cid].hist：每次显现一条，最多 HIST_MAX 条。
     ⚠ 存的是**那一刻的话**（名字已换好、语气已落定），不是引用池子；
       cat 改名后旧记录仍念旧名——历史是日志，不是实时视图。
     ⚠ setCfg 里要保住 hist（见下），它是站内唯一需要它活着的一层。 */
  var HIST_MAX = 40;
  function histRaw(cid) {
    var d = root()[cid];
    return d && Array.isArray(d.hist) ? d.hist : [];
  }
  /* 一条语境（类别名 → 共同池 + 当前物种动作） */
  function behaviorPool(k, species) {
    var c = BY_K[k], sp = spValid(species) ? species : 'cat';
    var extra = SPECIES_BEHAVIOR[sp] && SPECIES_BEHAVIOR[sp][k];
    return c ? c.pool.concat(extra || []) : [];
  }
  function speciesText(k, species) {
    var sp = spValid(species) ? species : 'cat';
    var pool = SPECIES_BEHAVIOR[sp] && SPECIES_BEHAVIOR[sp][k];
    if (pool && pool.length) return XZ.Spirit.pick('species:' + k + ':' + sp, pool);
    if (k === 'taSelf') return XZ.Spirit.pick('line:taSelf', TA_SELF_ACTIONS);
    if (k === 'me') return XZ.Spirit.pick('line:me', ME_ACTIONS);
    return XZ.Spirit.pick('line:' + k, BY_K[k] ? BY_K[k].pool : []);
  }
  /* 我的精神体只朝向联系人或对方的精神体；名字按这一页的 cid 现取。 */
  function myAction(cid) {
    var id = cid || XZ.contactId();
    return String(speciesText('me', XZ.Spirit.cfgMe(id).species) || '')
      .replace(/\{ta\}/g, XZ.contactName(id))
      .replace(/\{a\}/g, XZ.Spirit.name(id))
      .replace(/\{b\}/g, XZ.Spirit.nameMe(id));
  }
  function lineOf(k, species) {
    var c = BY_K[k];
    return c ? { k: c.k, n: c.n, text: XZ.Spirit.pick('line:' + k + ':' + (spValid(species) ? species : 'cat'), behaviorPool(k, species)) } : null;
  }
  /* 一场显现带哪两条语境：四类里随机取两类（各抽一句），同一场不重类。
     forceSep＝太久没来，先把「离 合」那一类放进来（旧版是页脚单摆一句）。 */
  function ctxDraw(forceSep, species, kinds) {
    /* kinds 由日定场给（当天带哪两类、次序也定）；没给就现抽（老路，量具走这条）。
       forceSep＝太久没来，先把「离 合」放进第一位，再补够两类。 */
    var given = Array.isArray(kinds) && kinds.length > 0;
    var ks = (given ? kinds : CTX_KEYS).slice();
    var out = [];
    if (forceSep) {
      var sep = lineOf('separation', species);
      if (sep) out.push(sep);
      ks = ks.filter(function (k) { return k !== 'separation'; });
    }
    while (out.length < CTX_PER_SCENE && ks.length) {
      /* 有给定次序就照次序取；没有就现抽（均匀 + recent 不连重，跟老口径一致）。 */
      var k = given ? ks[0] : XZ.Spirit.pick('ctxcat', ks);
      ks = ks.filter(function (x) { return x !== k; });
      var it = lineOf(k, species);
      if (it) out.push(it);
    }
    return out.slice(0, CTX_PER_SCENE);
  }

  /* ---------- 设定读写：按联系人一份，落 data.spirit ---------- */
  function root() {
    if (!XZ.data.spirit || typeof XZ.data.spirit !== 'object' || Array.isArray(XZ.data.spirit)) {
      XZ.data.spirit = {};
    }
    return XZ.data.spirit;
  }
  function hex(v, fallback) {
    return /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fallback;
  }
  XZ.Spirit = {
    COATS: COATS, EYES: EYES, PATTERNS: PATTERNS, MOODS: MOODS, CATS: CATS,
    SPECIES: SPECIES, SIZES: SIZES, CTX_KEYS: CTX_KEYS, speciesName: spName, moodName: moodName,
    defaults: function () {
      return { name: '', coat: '#b9b8b6', eye: '#6d8b9c', pattern: 'solid', species: 'cat', sizeMode: 'ta', lastAt: 0 };
    },
    cfg: function (cid) {
      var id = cid || XZ.contactId();
      var d = root()[id];
      var f = XZ.Spirit.defaults();
      if (!d || typeof d !== 'object') return f;
      f.name = String(d.name == null ? '' : d.name).slice(0, 12);
      f.coat = hex(d.coat, f.coat);
      f.eye = hex(d.eye, f.eye);
      f.pattern = PATTERNS.some(function (p) { return p.k === d.pattern; }) ? d.pattern : 'solid';
      f.species = spValid(d.species) ? d.species : 'cat';
      f.sizeMode = sizeValid(d.sizeMode) ? d.sizeMode : 'ta';
      f.lastAt = Number(d.lastAt) || 0;
      return f;
    },
    setCfg: function (cid, patch) {
      var id = cid || XZ.contactId();
      var r = root();
      var cur = XZ.Spirit.cfg(id);
      var p = patch || {};
      if (p.name !== undefined) cur.name = String(p.name == null ? '' : p.name).trim().slice(0, 12);
      if (p.coat !== undefined) cur.coat = hex(p.coat, cur.coat);
      if (p.eye !== undefined) cur.eye = hex(p.eye, cur.eye);
      if (p.pattern !== undefined && PATTERNS.some(function (x) { return x.k === p.pattern; })) cur.pattern = p.pattern;
      if (p.species !== undefined && spValid(p.species)) cur.species = p.species;
      if (p.sizeMode !== undefined && sizeValid(p.sizeMode)) cur.sizeMode = p.sizeMode;
      if (p.lastAt !== undefined) cur.lastAt = Number(p.lastAt) || 0;
      /* 我的精神体设定也存在同一位名下（data.spirit[cid].me），改 TA 的猫别把它冲掉 */
      if (r[id] && r[id].me && typeof r[id].me === 'object') cur.me = r[id].me;
      /* 历史账同理：setCfg 是从 defaults 重建的，不显式挂回来就会被冲掉 */
      if (r[id] && Array.isArray(r[id].hist)) cur.hist = r[id].hist;
      /* 日定场的「当天的底」与观察册也是同一位名下的账，别在改颜色/形态时冲掉 */
      if (r[id] && r[id].day && typeof r[id].day === 'object') cur.day = r[id].day;
      if (r[id] && r[id].seen && typeof r[id].seen === 'object') cur.seen = r[id].seen;
      r[id] = cur;
      XZ.touch();
      return cur;
    },
    name: function (cid) {
      var c = XZ.Spirit.cfg(cid);
      return c.name || (XZ.taWordOf(cid) + ' 的' + spName(c.species));
    },

    /* ---------- 我的精神体：同一联系人名下的另一份设定 ---------- */
    cfgMe: function (cid) {
      var id = cid || XZ.contactId();
      var r = root();
      var d = r[id] && typeof r[id] === 'object' ? r[id].me : null;
      var f = { name: '', coat: '#cfd3d6', eye: '#7fa9b8', pattern: 'solid', species: 'cat' };
      if (!d || typeof d !== 'object') return f;
      f.name = String(d.name == null ? '' : d.name).slice(0, 12);
      f.coat = hex(d.coat, f.coat);
      f.eye = hex(d.eye, f.eye);
      f.pattern = PATTERNS.some(function (p) { return p.k === d.pattern; }) ? d.pattern : 'solid';
      f.species = spValid(d.species) ? d.species : 'cat';
      return f;
    },
    setCfgMe: function (cid, patch) {
      var id = cid || XZ.contactId();
      var r = root();
      if (!r[id] || typeof r[id] !== 'object' || Array.isArray(r[id])) r[id] = XZ.Spirit.defaults();
      var cur = XZ.Spirit.cfgMe(id);
      var p = patch || {};
      if (p.name !== undefined) cur.name = String(p.name == null ? '' : p.name).trim().slice(0, 12);
      if (p.coat !== undefined) cur.coat = hex(p.coat, cur.coat);
      if (p.eye !== undefined) cur.eye = hex(p.eye, cur.eye);
      if (p.pattern !== undefined && PATTERNS.some(function (x) { return x.k === p.pattern; })) cur.pattern = p.pattern;
      if (p.species !== undefined && spValid(p.species)) cur.species = p.species;
      r[id].me = cur;
      XZ.touch();
      return cur;
    },
    nameMe: function (cid) {
      var c = XZ.Spirit.cfgMe(cid);
      return c.name || ('我的' + spName(c.species));
    },

    /* ---------- 形态：设定 + 开场换形 ---------- */
    species: function (cid) { return XZ.Spirit.cfg(cid).species; },
    speciesMe: function (cid) { return XZ.Spirit.cfgMe(cid).species; },
    sizeMode: function (cid) { return XZ.Spirit.cfg(cid).sizeMode; },
    /* 掷一次体型（rand ＝ 这次是 TA 大还是我大） */
    sizeNow: function (cid) { return sizeResolve(XZ.Spirit.sizeMode(cid)); },
    /* 联系人把两只一起换个样子：抽到的必定跟现在不同（换得看得出来）。
       'rand' 的体型档不动——那是用户自己设的，不是换形事件的一部分。 */
    formSwap: function (cid) {
      var id = cid || XZ.contactId();
      var a = XZ.Spirit.cfg(id).species, b = XZ.Spirit.cfgMe(id).species;
      function other(cur) {
        var cand = SPECIES.filter(function (s) { return s.k !== cur; });
        return cand[Math.floor(Math.random() * cand.length)].k;
      }
      var na = other(a), nb = other(b);
      XZ.Spirit.setCfg(id, { species: na });
      XZ.Spirit.setCfgMe(id, { species: nb });
      return { ta: na, me: nb };
    },

    /* ---------- 随机：照 XZ.pick 口径——均匀 + 最近不重复 ---------- */
    /* recent 只在本页内存里，不落盘——每次进来都是一场新的「显现」。 */
    _recent: {},
    pick: function (key, pool) {
      if (!pool || !pool.length) return null;
      var r = XZ.Spirit._recent[key] || (XZ.Spirit._recent[key] = []);
      var cand = pool.filter(function (x) { return r.indexOf(x) < 0; });
      if (!cand.length) cand = pool;
      var x = cand[Math.floor(Math.random() * cand.length)];
      r.push(x);
      var keep = Math.max(2, Math.min(6, pool.length - 1));
      while (r.length > keep) r.shift();
      return x;
    },
    resetRecent: function () { XZ.Spirit._recent = {}; },

    /* 一条呈现：key 是类别名（manifest/link/…）或 'all'；species 决定特征动作。 */
    line: function (key, species) {
      var sp = species || XZ.Spirit.species();
      var pool = key === 'all' ? CATS : (BY_K[key] ? [BY_K[key]] : [BY_K.manifest]);
      var item = XZ.Spirit.pick('cat', pool);
      return item ? { k: item.k, n: item.n, text: XZ.Spirit.pick('line:' + item.k + ':' + sp, behaviorPool(item.k, sp)) } : null;
    },
    /* 抽一个心情 */
    mood: function () { return XZ.Spirit.pick('mood', MOODS); },
    /* 我的精神体自己的小场景：独立抽一份心情 + 一句朝向联系人或对方精神体的动作 */
    meScene: function (cid) {
      return { mood: XZ.Spirit.mood(), act: myAction(cid) };
    },
    /* 两猫互动：{a}=TA 的猫，{b}=我的猫，抽完替换成名字。
       ⚠ 模板按真正发起动作的那只抽取；若抽到我这一侧，先互换 {a}/{b}，
         否则兔的「短尾巴」会安到 TA 的狐身上。
       ⚠ 名字要按**这一页的 cid**取（XZ.contactId() 是当前会话，从别人聊天页
         长按进来时不是同一位——旧版就错在这儿，换人看会念成别人的猫名）。
       ⚠ 形态/名字是用户随时会改的：模板与成句分开给（mutualTpl / mutualOf），
         页面上那行要按当下重拼，否则换了形态还念「TA 的猫」。 */
    mutualOf: function (cid, tpl) {
      var id = cid || XZ.contactId();
      return String(tpl || '')
        .replace(/\{a\}/g, XZ.Spirit.name(id))
        .replace(/\{b\}/g, XZ.Spirit.nameMe(id));
    },
    mutualTpl: function (cid) {
      var id = cid || XZ.contactId();
      var a = XZ.Spirit.cfg(id).species, b = XZ.Spirit.cfgMe(id).species;
      var sp = a === b || Math.random() < 0.5 ? a : b;
      var tpl = XZ.Spirit.pick('mutual:' + sp, SPECIES_BEHAVIOR[sp].mutual);
      return sp === b && sp !== a ? tpl.replace(/\{([ab])\}/g, function (_, who) {
        return who === 'a' ? '{b}' : '{a}';
      }) : tpl;
    },
    mutual: function (cid) {
      return XZ.Spirit.mutualOf(cid, XZ.Spirit.mutualTpl(cid));
    },
    /* 只刷新行为层：设定里换物种时保留当前神态、显现与时间。
       ctxKinds 由日定场给（当天带哪两类）；不传就现抽。 */
    behaviorOf: function (cid, forceSeparation, meMood, ctxKinds) {
      var id = cid || XZ.contactId();
      var taSp = XZ.Spirit.cfg(id).species;
      var mt = XZ.Spirit.mutualTpl(id);
      return {
        /* 两只各自的小动作不再共用一池：TA 那行观察用户；我的只亲近联系人或
           对方的精神体。同一物种时 recent 窗口会让两句不重样。 */
        ta: { act: speciesText('taSelf', taSp) },
        me: { mood: meMood || XZ.Spirit.mood(), act: myAction(id) },
        read: speciesText('link', taSp),
        mutualTpl: mt,
        mutual: XZ.Spirit.mutualOf(id, mt),
        ctx: ctxDraw(!!forceSeparation, taSp, ctxKinds)
      };
    },
    /* 当前场景：TA 的精神体（心情/显现/靠近/信号）+ 我的（me）+ 双向互动 + 两条随机语境。
       opts.daily＝走日定场（页面用）：神态/实体化/信号/语境类别当天固定，句子仍现抽。
       opts.ts 只在量具里传，按那一刻的种子现算，不读写当天的缓存。 */
    scene: function (cid, opts) {
      var id = cid || XZ.contactId();
      var o = opts || {};
      var m, signal, signalMe, behavior, dayKey = '';
      if (o.daily) {
        var ds = XZ.Spirit.dayState(id, o.ts);
        m = ds.mood;
        signal = ds.signal;
        signalMe = ds.signalMe;
        dayKey = ds.key;
        behavior = XZ.Spirit.behaviorOf(id, o.forceSeparation, ds.meMood, ds.ctxKinds);
      } else {
        m = XZ.Spirit.mood() || MOODS[1];
        signal = 1 + Math.floor(Math.random() * 5);
        signalMe = 1 + Math.floor(Math.random() * 5);
        behavior = XZ.Spirit.behaviorOf(id, o.forceSeparation);
      }
      return {
        mood: m,
        manifest: XZ.Spirit.pick('line:manifest', MANIFEST),
        /* 两枚信号独立掷：页面按 TA / 我各画一排（历史里 sig 仍记 TA 那枚，老档照旧读）。 */
        signal: signal,
        signalMe: signalMe,
        dayKey: dayKey,
        ta: behavior.ta,
        me: behavior.me,
        read: behavior.read,
        mutualTpl: behavior.mutualTpl,
        mutual: behavior.mutual,
        ctx: behavior.ctx
      };
    },
    solidWord: solidWord,

    /* ---------- 日定场 / 有因随机 / 窝 / 观察册（2026-11-29） ---------- */
    dayKey: function (ts) { return dayKeyOf(ts); },
    dayState: function (cid, ts) { return dayStateOf(cid, ts); },
    state: function (cid) { return stateOf(cid); },
    bias: function (cid) { return biasOf(stateOf(cid)); },
    nestOf: function (cid) { return nestOf(cid); },
    seenOf: function (cid) { return seenOf(cid); },
    seenMark: function (cid, kinds, species) { return seenMark(cid, kinds, species); },
    histTrend: function (cid) { return histTrend(cid); },

    /* ---------- 历史账读写（按联系人，只走这三个口） ---------- */
    histOf: function (cid) {
      var id = cid || XZ.contactId();
      return histRaw(id).filter(function (h) {
        return h && typeof h === 'object' && h.t && Array.isArray(h.lines);
      }).slice(0, HIST_MAX);
    },
    histAdd: function (cid, rec) {
      var id = cid || XZ.contactId();
      var r = root();
      if (!r[id] || typeof r[id] !== 'object' || Array.isArray(r[id])) r[id] = XZ.Spirit.defaults();
      if (!Array.isArray(r[id].hist)) r[id].hist = [];
      r[id].hist.unshift(rec);
      if (r[id].hist.length > HIST_MAX) r[id].hist.length = HIST_MAX;
      XZ.touch();
      return rec;
    },
    histClear: function (cid) {
      var id = cid || XZ.contactId();
      var d = root()[id];
      if (d && typeof d === 'object') {
        d.hist = [];
        XZ.touch();
      }
    },

    /* ---------- 程序化猫 v3：圆萌坐猫（2026-11-20 用户定稿 1 号）----------
       大头小身、圆耳粉内耳、圆瞳高光眼、W 嘴、腮红、胡须、卷尾、四周光点。
       无手（用户砍）、无渐变（实底色）；精神体感靠光点浓度＋整体透明度随心情变。
       心情只动眼型／耳位／尾巴／泪滴怒眉；毛色瞳色花纹照旧取用户设定。
       深色毛自动换浅色线稿，墨猫白猫五官都看得清。 */
    catG: function (cfg, mood, gid) {
      gid = gid || 'spMist';
      var coat = hex(cfg.coat, '#b9b8b6');
      var eye = hex(cfg.eye, '#6d8b9c');
      var pat = cfg.pattern || 'solid';
      var m = mood || MOODS[1];
      var solid = m.solid;
      var e = m.eye, ear = m.ear, tailK = m.tail;
      function lum(c) {
        var n = parseInt(c.slice(1), 16);
        return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
      }
      var dark = lum(coat) < 0.42;
      var lineC = dark ? 'rgba(255,255,255,.72)' : 'rgba(74,58,50,.78)';
      var moteC = lum(coat) > 0.85 ? '#cfc9bf' : coat;
      var pink = '#f2b3b3', cream = '#fff6ea';
      var CX = 145;

      /* 眼：圆瞳高光为底，按心情换形——弯弯（开心/害羞闭成弧）／圆瞪（紧张）／
         半闭（平静）／怒眼斜眉（生气）／垂泪（委屈）／闭眼（困倦）。瞳色＝用户设定 */
      function eyes() {
        var x1 = CX - 22, x2 = CX + 22, y = 102;
        if (e === 'closed') {
          return '<path d="M' + (x1 - 7) + ' ' + y + ' Q' + x1 + ' ' + (y + 8) + ' ' + (x1 + 7) + ' ' + y +
            '" fill="none" stroke="' + lineC + '" stroke-width="2.6" stroke-linecap="round"/>' +
            '<path d="M' + (x2 - 7) + ' ' + y + ' Q' + x2 + ' ' + (y + 8) + ' ' + (x2 + 7) + ' ' + y +
            '" fill="none" stroke="' + lineC + '" stroke-width="2.6" stroke-linecap="round"/>';
        }
        if (e === 'squint') {
          return '<path d="M' + (x1 - 7) + ' ' + (y - 2) + ' Q' + x1 + ' ' + (y - 10) + ' ' + (x1 + 7) + ' ' + (y - 2) +
            '" fill="none" stroke="' + lineC + '" stroke-width="2.8" stroke-linecap="round"/>' +
            '<path d="M' + (x2 - 7) + ' ' + (y - 2) + ' Q' + x2 + ' ' + (y - 10) + ' ' + (x2 + 7) + ' ' + (y - 2) +
            '" fill="none" stroke="' + lineC + '" stroke-width="2.8" stroke-linecap="round"/>';
        }
        var ry = e === 'wide' ? 11 : e === 'droop' ? 8.5 : e === 'slit' ? 6.5 : 9.5;
        var cy = e === 'droop' ? y + 2 : y;
        var dot = '<ellipse class="sp-eye" cx="' + x1 + '" cy="' + cy + '" rx="6.5" ry="' + ry + '" fill="' + eye + '"/>' +
          '<ellipse class="sp-eye" cx="' + x2 + '" cy="' + cy + '" rx="6.5" ry="' + ry + '" fill="' + eye + '"/>' +
          '<circle cx="' + (x1 + 2.4) + '" cy="' + (cy - 3.4) + '" r="2.6" fill="#fff"/>' +
          '<circle cx="' + (x2 + 2.4) + '" cy="' + (cy - 3.4) + '" r="2.6" fill="#fff"/>';
        var extra = '';
        if (e === 'half') {
          extra = '<path d="M' + (x1 - 7) + ' ' + (cy - 5) + ' q7 -4 14 0 M' + (x2 - 7) + ' ' + (cy - 5) + ' q7 -4 14 0" fill="none" stroke="' + lineC + '" stroke-width="1.8" stroke-linecap="round"/>';
        }
        if (e === 'slit') {
          extra = '<path d="M' + (x1 - 8) + ' ' + (y - 14) + ' l14 6 M' + (x2 + 8) + ' ' + (y - 14) + ' l-14 6" stroke="' + lineC + '" stroke-width="2.2" stroke-linecap="round"/>';
        }
        if (e === 'droop') {
          extra = '<ellipse cx="' + (x1 - 8) + '" cy="' + (cy + 12) + '" rx="3" ry="4.5" fill="#bfe0ea" opacity=".85"/>' +
            '<ellipse cx="' + (x2 + 8) + '" cy="' + (cy + 12) + '" rx="3" ry="4.5" fill="#bfe0ea" opacity=".85"/>';
        }
        return dot + extra;
      }
      /* 耳：圆萌短耳＋粉内耳。2026-11-20 用户报「耳朵飞了」——
         老耳形的两个底角都正好落在头的圆周上，侧偏／压后／耷拉一旋转，
         整只耳朵被甩到圆外、只剩一个点挨着头（放大看就是一道白缝）。
         现在两个底角（104,104）（184,86）深深扎进头圆里，旋转轴也从耳根
         挪到头心（145,98）：头是后画的，永远盖住耳根，转到什么角度耳朵
         都长在头上。左右同一只：右耳借 translate(290,0) scale(-1,1) 镜像。
         2026-11-24 用户圈图再修：外轮廓收成圆角三角，尖只留一枚圆头，
         别再长成两片贴在头上的椭圆耳片；底两角仍深扎头圆。
         2026-11-24 十二改（用户截图原话：「虚拟精神体 半塌耳朵设计太丑」）：
         塌耳／揣手不再走「绕头心转 22° ＋ 缩 0.82」——那只耳的长边一转就
         几乎贴着头的切线，头把这半只连同耳根整个吃掉，只剩耳尖挑出一根细刺，
         放大看就是两片刀，还左右不像一对。现在改走模块级的 FOLD_EAR：
         耳根留一小截立着、耳尖折下来挂在外侧，露在头的轮廓外是一整块耳背。
         立耳／偏头／压后（0°/8°/18°，耳朵还在头顶）仍走原来的转动。 */
      function ears() {
        if (ear === 'down' || ear === 'soft') {
          var fold = '<path d="' + FOLD_EAR.d + '" fill="' + coat + '"/>' +
            (FOLD_EAR.flap ? '<path d="' + FOLD_EAR.flap + '" fill="' + coat + '"/>' : '') +
            (FOLD_EAR.pi ? '<path d="' + FOLD_EAR.pi + '" fill="' + pink + '" opacity=".85"/>' : '');
          return '<g class="sp-ear sp-ear-l">' + fold + '</g>' +
            '<g transform="translate(290,0) scale(-1,1)"><g class="sp-ear sp-ear-r">' + fold + '</g></g>';
        }
        var ang = { up: 0, side: 8, back: 18 }[ear] || 0;
        var sc = { back: .9 }[ear] || 1;
        var tf = '';
        if (ang) tf += ' rotate(-' + ang + ' 145 98)';
        if (sc < 1) tf += ' translate(145 98) scale(' + sc + ') translate(-145 -98)';
        var paths =
          '<path d="M103 96 C97 74 100 48 110 26 Q114 18 121 27 C137 46 153 68 167 87 Q171 95 160 99 Z" fill="' + coat + '"/>' +
          '<path d="M108 80 Q107 58 114 36 Q130 52 145 70 Z" fill="' + pink + '" opacity=".85"/>';
        var tfAttr = tf ? ' transform="' + tf.trim() + '"' : '';
        return '<g class="sp-ear sp-ear-l"' + tfAttr + '>' + paths + '</g>' +
          '<g transform="translate(290,0) scale(-1,1)"><g class="sp-ear sp-ear-r"' + tfAttr + '>' + paths + '</g></g>';
      }
      /* 尾：右后方一笔卷尾，六种心情姿态；炸毛另添几根刺 */
      function tail() {
        var d = {
          curl:  'M186 190 C 232 194, 252 174, 248 144 C 246 132, 232 130, 230 140 C 234 160, 220 176, 184 176 Z',
          sway:  'M186 196 C 226 204, 246 196, 248 172 C 248 162, 236 160, 234 170 C 232 184, 214 188, 184 184 Z',
          puff:  'M186 186 C 226 176, 244 152, 240 128 C 238 114, 224 112, 222 122 C 226 144, 210 164, 182 172 Z',
          low:   'M186 196 C 216 212, 240 208, 248 190 C 250 182, 240 178, 237 185 C 231 197, 212 200, 184 190 Z',
          swish: 'M186 190 C 224 186, 240 158, 236 122 C 234 110, 222 110, 221 120 C 224 146, 212 168, 182 174 Z',
          wrap:  'M186 192 C 228 200, 246 186, 244 160 C 242 148, 230 146, 228 156 C 232 174, 218 184, 184 180 Z',
          high:  'M186 190 C 214 184, 226 162, 220 142 C 217 132, 207 133, 206 143 C 210 162, 198 174, 182 176 Z'
        }[tailK] || 'M186 190 C 232 194, 252 174, 248 144 C 246 132, 232 130, 230 140 C 234 160, 220 176, 184 176 Z';
        /* 炸毛 2026-11-20 改：旧版是三根深灰细线戳在尾尖，画法跟脸上胡须一模一样
           （等长、平行、圆头、半透明），一眼看成「尾巴长胡须」。改成沿尾巴外缘的
           一圈同色锯齿毛尖——让轮廓本身毛糙蓬起，毛和尾巴连成一整块，不再是「线」。 */
        var fur = '';
        if (tailK === 'puff') {
          /* 每项＝外缘基线点 x,y ＋ 外凸方向 dx,dy ＋ 尖长。基线贴着 puff 尾右侧→尾尖，
             同色填充＋一圈淡描边，浅猫深猫都看得出毛糙轮廓。 */
          var teeth = [
            [200, 182, 0.15, -0.99, 8],
            [209, 176, 0.35, -0.94, 10],
            [219, 167, 0.60, -0.80, 11],
            [229, 157, 0.85, -0.53, 11],
            [237, 146, 0.97, -0.24, 10],
            [242, 135, 1.00, 0.00, 9],
            [241, 126, 0.95, -0.10, 9],
            [233, 120, 0.45, -0.60, 8],
            [226, 119, -0.10, -0.95, 8]
          ];
          var fd = 'M' + teeth[0][0] + ' ' + teeth[0][1];
          for (var ti = 0; ti < teeth.length; ti++) {
            var tt = teeth[ti];
            fd += ' L' + (tt[0] + tt[2] * tt[4]).toFixed(1) + ' ' + (tt[1] + tt[3] * tt[4]).toFixed(1);
            if (ti + 1 < teeth.length) fd += ' L' + teeth[ti + 1][0] + ' ' + teeth[ti + 1][1];
          }
          fd += ' Z';
          /* 不描边：整只猫是「无描边纯色块」的扁平风格，给毛尖描边反而像铁丝、跟风格打架。
             同色锯齿叠在尾巴外缘，超出的部分就是毛尖，跟身体尾巴连成一整块毛糙轮廓。 */
          fur = '<path d="' + fd + '" fill="' + coat + '"/>';
        }
        return '<g class="sp-tail"><path d="' + d + '" fill="' + coat + '"/>' + fur + '</g>';
      }
      /* 花纹两段：身上斑（画在头之前）＋脸上纹（画在头之后），都淡淡的 */
      function patBody() {
        if (pat === 'calico') return '<ellipse cx="178" cy="170" rx="15" ry="11" fill="' + eye + '" opacity=".24"/>';
        if (pat === 'tuxedo') return '<ellipse cx="' + CX + '" cy="192" rx="25" ry="20" fill="' + cream + '" opacity=".85"/>';
        return '';
      }
      function patFace() {
        if (pat === 'tabby') {
          return '<g stroke="' + lineC + '" stroke-width="2.4" opacity=".3" fill="none" stroke-linecap="round">' +
            '<path d="M128 56 v11 M140 53 v13 M152 56 v11"/></g>';
        }
        if (pat === 'calico') return '<ellipse cx="170" cy="60" rx="16" ry="12" fill="' + eye + '" opacity=".28"/>';
        return '';
      }
      function face() {
        var nose = '<ellipse class="sp-nose" cx="' + CX + '" cy="113" rx="4.2" ry="3" fill="' + pink + '" stroke="' + lineC + '" stroke-width=".8"/>';
        if (m.k === 'angry') {
          return nose + '<ellipse cx="' + CX + '" cy="124" rx="5.2" ry="4.2" fill="#6b5b52"/>' +
            '<path d="M141 125 Q145 128 149 125" fill="none" stroke="' + pink + '" stroke-width="1.8" stroke-linecap="round"/>';
        }
        if (m.k === 'upset') {
          return nose + '<path d="M135 123 Q145 116 155 123" fill="none" stroke="' + lineC + '" stroke-width="1.8" stroke-linecap="round"/>';
        }
        if (m.k === 'happy' || m.k === 'miss-you') {
          return nose + '<path d="M136 119 Q145 127 154 119" fill="none" stroke="' + lineC + '" stroke-width="1.8" stroke-linecap="round"/>';
        }
        if (m.k === 'nervous' || m.k === 'miss') {
          return nose + '<ellipse cx="' + CX + '" cy="123" rx="3.1" ry="3.8" fill="' + lineC + '" opacity=".72"/>';
        }
        if (m.k === 'sleepy') {
          return nose + '<path d="M141 122 Q145 125 149 122" fill="none" stroke="' + lineC + '" stroke-width="1.5" stroke-linecap="round"/>';
        }
        return nose +
          '<path d="M' + CX + ' 116 Q' + (CX - 4) + ' 123 ' + (CX - 10) + ' 119" fill="none" stroke="' + lineC + '" stroke-width="1.6" stroke-linecap="round"/>' +
          '<path d="M' + CX + ' 116 Q' + (CX + 4) + ' 123 ' + (CX + 10) + ' 119" fill="none" stroke="' + lineC + '" stroke-width="1.6" stroke-linecap="round"/>';
      }
      function blush() {
        var big = m.k === 'shy' ? 1.35 : 1;
        var op = m.k === 'shy' ? .7 : .55;
        return '<g fill="' + pink + '" opacity="' + op + '">' +
          '<ellipse cx="' + (CX - 40) + '" cy="116" rx="' + (9 * big) + '" ry="' + (5 * big) + '"/>' +
          '<ellipse cx="' + (CX + 40) + '" cy="116" rx="' + (9 * big) + '" ry="' + (5 * big) + '"/></g>';
      }
      function whiskers() {
        return '<g stroke="' + lineC + '" stroke-width="1.2" opacity=".6" fill="none">' +
          '<path d="M91 102 l-22 -4"/><path d="M91 106 l-23 2"/><path d="M91 111 l-21 8"/>' +
          '<path d="M199 102 l22 -4"/><path d="M199 106 l23 2"/><path d="M199 111 l21 8"/></g>';
      }
      /* 四周光点：精神散开又聚拢，情绪越满越亮 */
      var motes = '<g class="sp-motes" fill="' + moteC + '" opacity="' + (0.3 + solid * 0.3).toFixed(2) + '">' +
        '<circle cx="36" cy="60" r="2"/><circle cx="52" cy="150" r="1.6"/><circle cx="26" cy="120" r="1.4"/>' +
        '<circle cx="258" cy="70" r="2"/><circle cx="272" cy="140" r="1.6"/><circle cx="250" cy="210" r="1.4"/>' +
        '<circle cx="160" cy="26" r="1.8"/><circle cx="40" cy="220" r="1.4"/><circle cx="268" cy="240" r="1.5"/>' +
        '</g>';
      /* 组装顺序：尾（根部被身体盖）→ 身 → 身上斑 → 耳 → 头 → 脸纹 → 胡须 → 眼 → 嘴鼻 → 腮红 */
      var body =
        '<g class="sp-cat-body" style="opacity:' + (0.55 + solid * 0.45).toFixed(2) + '">' +
        tail() +
        '<ellipse cx="' + CX + '" cy="182" rx="54" ry="42" fill="' + coat + '"/>' +
        patBody() +
        ears() +
        '<ellipse cx="' + CX + '" cy="98" rx="58" ry="50" fill="' + coat + '"/>' +
        patFace() +
        whiskers() +
        eyes() +
        face() +
        blush() +
        '</g>';
      return motes + body;
    },
    /* 单形态整卡（预览／量具用） */
    catSVG: function (cfg, mood) {
      return '<svg class="sp-cat-svg" viewBox="0 0 300 260" aria-hidden="true">' +
        bodySVG(cfg, mood, 'spMist') + '</svg>';
    },
    bodyG: function (cfg, mood, gid) { return bodySVG(cfg, mood, gid); },
    /* 双形态同框：大的一只在左上（后），小的一只在右下（前）。
       2026-11-20 用户报「体型差距过大」→ 比值钉在 ≈0.71；
       2026-11-21 七改：体型变成用户可选项（一样大／TA 大／我 大／随机），
       所以落位跟着「谁大」走——大的那只占左上主位，小的在右下；
       一样大时两位同一条地平线、同一档大小（不再用远近假装差一截）。
       ⚠ 'rand' 在这里掷一次（每次显现都可能换边），不是每次绘制都掷。 */
    pairSVG: function (cfgTa, moodTa, cfgMe, moodMe, sizeMode) {
      var mode = sizeResolve(sizeMode);
      var A, Am, B, Bm, sa, sb;
      if (mode === 'me') {
        A = cfgMe; Am = moodMe; B = cfgTa; Bm = moodTa;
        sa = 0.82; sb = 0.58;
      } else if (mode === 'same') {
        A = cfgTa; Am = moodTa; B = cfgMe; Bm = moodMe;
        sa = 0.66; sb = 0.66;
      } else {
        A = cfgTa; Am = moodTa; B = cfgMe; Bm = moodMe;
        sa = 0.82; sb = 0.58;
      }
      /* 兔耳顶边约 y=2；按形态留 10px 顶距，避免大兔耳被 viewBox 裁切。 */
      var artTop = { cat: 18, rabbit: 2, fox: 8 };
      var txA = 100 - 145 * sa;
      var tyA = mode === 'same' ? 240 - 224 * sa : 10 - artTop[spValid(A.species) ? A.species : 'cat'] * sa;
      var txB = 210 - 145 * sb, tyB = (mode === 'same' ? 240 : 228) - 224 * sb;
      return '<svg class="sp-cat-svg" viewBox="0 0 300 260" aria-hidden="true">' +
        '<g data-sp="' + (spValid(A.species) ? A.species : 'cat') + '" data-mood="' + Am.k + '" transform="translate(' + r1(txA) + ',' + r1(tyA) + ') scale(' + sa + ')">' +
        bodySVG(A, Am, 'spMistA') + '</g>' +
        '<g data-sp="' + (spValid(B.species) ? B.species : 'cat') + '" data-mood="' + Bm.k + '" transform="translate(' + r1(txB) + ',' + r1(tyB) + ') scale(' + sb + ')">' +
        bodySVG(B, Bm, 'spMistB') + '</g>' +
        '</svg>';
    }
  };

  /* ===================== 六形态的画法（2026-11-21 七改，十改重画四形态） =====================
     猫沿用 v3 那套（catG 一字未动）；兔沿用九改那副（用户点名猫兔好看，当标杆）。
     十改重画狗/狐/鹿/狼：口径＝「耳从头顶长、脸干净、一两笔认得出」——
       旧版狗耳垂到下巴、狐白吻糊半脸、鹿耳横成米老鼠、狼额纹像臭鼬，全撤。
     ⚠ 用户 2026-11-21 九改嫌蛇/鸟形象太丑，两套画法连函数整段撤掉——
       别再把 snakeSVG/birdSVG 加回来。
     ⚠ 所有轮廓都在 300×260 的坐标系里：头心 (145,~100)、身子 (145,~182)。 */

  function r1(n) { return Math.round(n * 10) / 10; }

  function lumOf(c) {
    var n = parseInt(String(c).slice(1), 16);
    return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  }

  /* 四周光点：八形态共用 */
  function motesOf(coat, solid) {
    var moteC = lumOf(coat) > 0.85 ? '#cfc9bf' : coat;
    return '<g class="sp-motes" fill="' + moteC + '" opacity="' + (0.3 + solid * 0.3).toFixed(2) + '">' +
      '<circle cx="36" cy="60" r="2"/><circle cx="52" cy="150" r="1.6"/><circle cx="26" cy="120" r="1.4"/>' +
      '<circle cx="258" cy="70" r="2"/><circle cx="272" cy="140" r="1.6"/><circle cx="250" cy="210" r="1.4"/>' +
      '<circle cx="160" cy="26" r="1.8"/><circle cx="40" cy="220" r="1.4"/><circle cx="268" cy="240" r="1.5"/>' +
      '</g>';
  }

  /* 眼：跟猫同六档，但眼位/眼幅按形态收放 */
  function eyesOf(G, m, lineC, eyeC) {
    var e = m.eye;
    var x1 = G.cx - G.ex, x2 = G.cx + G.ex, y = G.ey;
    var rx = G.erx || 6.5, rb = G.ery || 9.5;
    var hl = Math.max(2, rx * 0.4);
    if (e === 'closed' || e === 'squint') {
      var up = e === 'squint' ? -2 : 0, qy = e === 'squint' ? -10 : 8;
      return '<path d="M' + (x1 - rx) + ' ' + (y + up) + ' Q' + x1 + ' ' + (y + qy) + ' ' + (x1 + rx) + ' ' + (y + up) +
        '" fill="none" stroke="' + lineC + '" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M' + (x2 - rx) + ' ' + (y + up) + ' Q' + x2 + ' ' + (y + qy) + ' ' + (x2 + rx) + ' ' + (y + up) +
        '" fill="none" stroke="' + lineC + '" stroke-width="2.6" stroke-linecap="round"/>';
    }
    var ry = e === 'wide' ? rb * 1.15 : e === 'droop' ? rb * 0.9 : e === 'slit' ? rb * 0.68 : rb;
    var cy = e === 'droop' ? y + 2 : y;
    var out = '<ellipse class="sp-eye" cx="' + x1 + '" cy="' + cy + '" rx="' + rx + '" ry="' + r1(ry) + '" fill="' + eyeC + '"/>' +
      '<ellipse class="sp-eye" cx="' + x2 + '" cy="' + cy + '" rx="' + rx + '" ry="' + r1(ry) + '" fill="' + eyeC + '"/>' +
      '<circle cx="' + (x1 + hl * .6) + '" cy="' + (cy - hl * .9) + '" r="' + r1(hl) + '" fill="#fff"/>' +
      '<circle cx="' + (x2 + hl * .6) + '" cy="' + (cy - hl * .9) + '" r="' + r1(hl) + '" fill="#fff"/>';
    if (e === 'half') {
      out += '<path d="M' + (x1 - rx) + ' ' + (cy - 5) + ' q' + rx + ' -4 ' + (rx * 2) + ' 0 M' +
        (x2 - rx) + ' ' + (cy - 5) + ' q' + rx + ' -4 ' + (rx * 2) + ' 0" fill="none" stroke="' + lineC +
        '" stroke-width="1.8" stroke-linecap="round"/>';
    }
    if (e === 'slit') {
      out += '<path d="M' + (x1 - rx - 2) + ' ' + (y - 14) + ' l14 6 M' + (x2 + rx + 2) + ' ' + (y - 14) +
        ' l-14 6" stroke="' + lineC + '" stroke-width="2.2" stroke-linecap="round"/>';
    }
    if (e === 'droop') {
      out += '<ellipse cx="' + (x1 - rx - 1) + '" cy="' + (cy + 12) + '" rx="3" ry="4.5" fill="#bfe0ea" opacity=".85"/>' +
        '<ellipse cx="' + (x2 + rx + 1) + '" cy="' + (cy + 12) + '" rx="3" ry="4.5" fill="#bfe0ea" opacity=".85"/>';
    }
    return out;
  }

  /* 鼻嘴（可带一块浅色吻部）：狗狐狼鹿用；猫有自己那套。
     G.noseC 给了就用它（犬科/鹿的鼻子是深色，不是猫那枚粉鼻头）。 */
  function muzzleOf(G, lineC, pink, muzzleC, m) {
    var noseC = G.noseC || pink;
    var out = '';
    if (G.mw) {
      out += '<ellipse cx="' + G.cx + '" cy="' + G.my + '" rx="' + G.mw + '" ry="' + G.mh +
        '" fill="' + muzzleC + '" opacity=".92"/>';
    }
    out += '<ellipse class="sp-nose" cx="' + G.cx + '" cy="' + G.ny + '" rx="' + G.nr + '" ry="' + G.nry +
      '" fill="' + noseC + '" stroke="' + lineC + '" stroke-width=".8"/>';
    var my = G.ny + G.nry + 1;
    if (m.k === 'angry') {
      out += '<ellipse cx="' + G.cx + '" cy="' + (my + 6) + '" rx="4.8" ry="3.8" fill="#6b5b52"/>' +
        '<path d="M' + (G.cx - 4) + ' ' + (my + 7) + ' Q' + G.cx + ' ' + (my + 10) + ' ' + (G.cx + 4) + ' ' + (my + 7) +
        '" fill="none" stroke="' + pink + '" stroke-width="1.6" stroke-linecap="round"/>';
    } else if (m.k === 'upset') {
      out += '<path d="M' + (G.cx - 10) + ' ' + (my + 7) + ' Q' + G.cx + ' ' + (my) + ' ' + (G.cx + 10) + ' ' + (my + 7) +
        '" fill="none" stroke="' + lineC + '" stroke-width="1.7" stroke-linecap="round"/>';
    } else if (m.k === 'happy' || m.k === 'miss-you') {
      out += '<path d="M' + (G.cx - 9) + ' ' + (my + 3) + ' Q' + G.cx + ' ' + (my + 11) + ' ' + (G.cx + 9) + ' ' + (my + 3) +
        '" fill="none" stroke="' + lineC + '" stroke-width="1.7" stroke-linecap="round"/>';
    } else if (m.k === 'nervous' || m.k === 'miss') {
      out += '<ellipse cx="' + G.cx + '" cy="' + (my + 6) + '" rx="2.8" ry="3.4" fill="' + lineC + '" opacity=".7"/>';
    } else if (m.k === 'sleepy') {
      out += '<path d="M' + (G.cx - 4) + ' ' + (my + 6) + ' Q' + G.cx + ' ' + (my + 9) + ' ' + (G.cx + 4) + ' ' + (my + 6) +
        '" fill="none" stroke="' + lineC + '" stroke-width="1.4" stroke-linecap="round"/>';
    } else {
      out += '<path d="M' + G.cx + ' ' + my + ' Q' + (G.cx - 4) + ' ' + (my + 7) + ' ' + (G.cx - 10) + ' ' + (my + 3) +
        '" fill="none" stroke="' + lineC + '" stroke-width="1.6" stroke-linecap="round"/>' +
        '<path d="M' + G.cx + ' ' + my + ' Q' + (G.cx + 4) + ' ' + (my + 7) + ' ' + (G.cx + 10) + ' ' + (my + 3) +
        '" fill="none" stroke="' + lineC + '" stroke-width="1.6" stroke-linecap="round"/>';
    }
    return out;
  }

  function blushOf(G, m, pink, cx, cy) {
    var big = m.k === 'shy' ? 1.35 : 1;
    var op = m.k === 'shy' ? .7 : .55;
    return '<g fill="' + pink + '" opacity="' + op + '">' +
      '<ellipse cx="' + (G.cx - cx) + '" cy="' + cy + '" rx="' + (8 * big) + '" ry="' + (4.6 * big) + '"/>' +
      '<ellipse cx="' + (G.cx + cx) + '" cy="' + cy + '" rx="' + (8 * big) + '" ry="' + (4.6 * big) + '"/></g>';
  }

  function earTf(m, cx, cy) {
    var ang = { up: 0, side: 8, back: 18, down: 22, soft: 22 }[m.ear] || 0;
    var sc = { back: .9, down: .82, soft: .82 }[m.ear] || 1;
    var tf = '';
    if (ang) tf += ' rotate(-' + ang + ' ' + cx + ' ' + cy + ')';
    if (sc < 1) tf += ' translate(' + cx + ' ' + cy + ') scale(' + sc + ') translate(-' + cx + ' -' + cy + ')';
    return tf.trim();
  }

  /* 四足形态（狗／兔／狐／鹿／狼） */
  function beastSVG(cfg, mood, gid, sp) {
    gid = gid || 'spMist';
    var coat = hex(cfg.coat, '#b9b8b6');
    var eye = hex(cfg.eye, '#6d8b9c');
    var m = mood || MOODS[1];
    var solid = m.solid;
    var dark = lumOf(coat) < 0.42;
    var lineC = dark ? 'rgba(255,255,255,.72)' : 'rgba(74,58,50,.78)';
    var pink = '#f2b3b3';
    var cream = '#fff6ea';
    var muzzleC = lumOf(coat) > 0.86 ? '#e7e0d5' : cream;
    var pat = cfg.pattern || 'solid';

    /* 2026-11-21 十改重画：狗/狐/鹿/狼的吻部一律收到兔那档（mw 17 / mh 12 上下），
       深色鼻头缩小一档——旧版 mw 24~27 + nr 5 的大深色块把半张脸糊成猴子/白胡子。
       兔子的 G 一字未动（用户点名它好看，当标杆）。 */
    var G = {
      rabbit: { cx: 145, cy: 104, rx: 52, ry: 46, ex: 20, ey: 105, erx: 6, ery: 9, ny: 116, nr: 3.4, nry: 2.8, my: 121, mw: 17, mh: 12 },
      fox:    { cx: 145, cy: 100, rx: 53, ry: 47, ex: 21, ey: 103, erx: 6.2, ery: 9.2, ny: 114, nr: 3.8, nry: 2.8, my: 120, mw: 17, mh: 11, noseC: '#6b5b52' },
      deer:   { cx: 145, cy: 104, rx: 51, ry: 45, ex: 20, ey: 106, erx: 6, ery: 9, ny: 117, nr: 3.6, nry: 2.8, my: 122, mw: 15, mh: 10, noseC: '#6b5b52' },
      wolf:   { cx: 145, cy: 102, rx: 53, ry: 47, ex: 21, ey: 104, erx: 6.2, ery: 9.2, ny: 115, nr: 4, nry: 2.9, my: 121, mw: 17, mh: 11, noseC: '#6b5b52' }
    }[sp];
    var bodyRx = sp === 'deer' ? 46 : 54, bodyRy = sp === 'deer' ? 39 : 41, bodyCy = sp === 'deer' ? 187 : 182;

    /* 耳（2026-11-21 十改重画）：用户点名猫/兔好看——共性是「耳从头顶长、收得干净」。
       旧版狗耳垂到下巴、鹿耳横着长成米老鼠、狐狼耳横扫半边头，全撤。
       兔子的那对长耳一字未动（标杆）。 */
    function ears() {
      var tf = earTf(m, 145, 98);
      var one = '';
      if (sp === 'rabbit') {
        one = '<path d="M115 72 C 102 40, 100 8, 114 5 C 128 2, 139 32, 136 72 Z" fill="' + coat + '"/>' +
          '<path d="M119 66 C 111 40, 110 18, 117 16 C 125 14, 129 38, 128 66 Z" fill="' + pink + '" opacity=".78"/>';
      } else if (sp === 'fox') {
        /* 狐耳：高尖、窄身、白内耳；双耳中间留空，不在头顶连成一片。 */
        one = '<path d="M104 90 C98 68 100 40 110 14 Q114 8 120 16 C134 34 146 54 160 76 Q164 84 156 90 Z" fill="' + coat + '"/>' +
          '<path d="M110 62 Q108 42 115 24 Q128 40 143 56 Z" fill="' + cream + '" opacity=".9"/>';
      } else if (sp === 'deer') {
        /* 叶耳：斜向上外伸（旧版纯横长＝米老鼠），粉芯一笔 */
        one = '<path d="M112 82 C 96 62, 76 58, 72 70 C 68 84, 90 96, 110 92 Z" fill="' + coat + '"/>' +
          '<path d="M104 82 C 94 70, 82 68, 80 74 C 78 82, 92 88, 103 87 Z" fill="' + pink + '" opacity=".5"/>';
      } else {
        /* 狼耳（十一改）：跟狐同副收法，但尖更矮、耳更宽——狐尖窄长、狼尖宽矮，
           靠耳形＋尾尖深浅分开，不再靠一对飞出去的大黑耳。 */
        one = '<path d="M110 102 Q106 66 112 34 Q152 56 178 88 Z" fill="' + coat + '"/>' +
          '<path d="M110 70 Q108 52 113 40 Q132 54 148 62 Z" fill="' + pink + '" opacity=".5"/>' +
          '<path d="M112 34 L118 42 L109 45 Z" fill="' + (dark ? 'rgba(255,255,255,.5)' : '#6b5b52') + '" opacity=".45"/>';
      }
      return '<g class="sp-ear sp-ear-l"' + (tf ? ' transform="' + tf + '"' : '') + '>' + one + '</g>' +
        '<g transform="translate(290,0) scale(-1,1)"><g class="sp-ear sp-ear-r">' + one + '</g></g>';
    }

    /* 鹿角：两枚短粗分叉，长在两耳之间（旧版细枝像天线，现收成小权） */
    function antlers() {
      var a = 'M133 62 Q128 46 123 32 M125 46 Q117 42 113 32';
      return '<g stroke="' + lineC + '" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9">' +
        '<path d="' + a + '"/></g>' +
        '<g transform="translate(290,0) scale(-1,1)"><g stroke="' + lineC + '" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9">' +
        '<path d="' + a + '"/></g></g>';
    }

    /* 尾（十改重画）：狐那根竖成「?」、狼那根长扫把全撤，改成猫/兔那种短圆团子；
       兔尾 2026-11-24 再收成整笔连身短绒尾——旧版三颗圆球叠出来像三个分开的屁屁；
       外沿用八枚柔和扇贝收成绒球，体积比猫尾根更圆、更蓬。 */
    function tail() {
      if (sp === 'rabbit') {
        return '<g class="sp-tail"><path d="M177 202 C179 197 183 194 188 195 C191 190 197 190 201 194 C207 193 212 197 211 202 C215 206 212 211 207 212 C204 216 198 216 195 212 C189 215 184 211 185 206 C180 205 179 203 177 202 Z" fill="' + coat + '"/>' +
          '<path d="M189 198 Q197 194 204 198" fill="none" stroke="' + lineC + '" stroke-width="1.2" opacity=".18" stroke-linecap="round"/></g>';
      }
      if (sp === 'fox') {
        /* 蓬松大尾但横着收住，尾尖一小块浅色＝狐尾一眼认得出，不再立成问号 */
        return '<g class="sp-tail"><path d="M180 194 C 210 206, 236 194, 238 168 C 239 154, 228 150, 224 162 C 219 178, 202 186, 180 180 Z" fill="' + coat + '"/>' +
          '<path d="M218 158 C 228 146, 241 150, 242 166 C 243 178, 234 186, 222 187 C 230 178, 230 168, 218 158 Z" fill="' + cream + '" opacity=".95"/></g>';
      }
      if (sp === 'deer') {
        return '<path d="M184 194 C 197 199, 206 195, 204 187 C 203 182, 195 183, 193 189 Z" fill="' + coat + '"/>' +
          '<path d="M204 187 C 203 182, 195 183, 193 189 C 196 191, 201 191, 204 187 Z" fill="#fff" opacity=".8"/>';
      }
      /* 狼尾：短蓬尾＋深尾尖（狐是浅尾尖、细长耳），两种犬科一眼分得开 */
      return '<path d="M182 192 C 202 200, 218 194, 218 180 C 218 172, 208 171, 206 181 C 203 190, 192 190, 182 184 Z" fill="' + coat + '"/>' +
        '<path d="M206 181 C 208 171, 218 172, 218 180 C 218 185, 214 188, 209 189 C 212 186, 210 183, 206 181 Z" fill="' +
        (dark ? 'rgba(255,255,255,.42)' : '#6b5b52') + '" opacity=".7"/>';
    }

    function patBody() {
      if (pat === 'calico') return '<ellipse cx="' + (G.cx + 33) + '" cy="' + (bodyCy - 8) + '" rx="15" ry="11" fill="' + eye + '" opacity=".24"/>';
      if (pat === 'tuxedo') return '<ellipse cx="' + G.cx + '" cy="' + (bodyCy + 6) + '" rx="24" ry="22" fill="' + cream + '" opacity=".85"/>';
      return '';
    }
    function patFace() {
      if (pat === 'tabby') {
        return '<g stroke="' + lineC + '" stroke-width="2.2" opacity=".28" fill="none" stroke-linecap="round">' +
          '<path d="M' + (G.cx - 16) + ' ' + (G.cy - 42) + ' v10 M' + (G.cx - 4) + ' ' + (G.cy - 45) + ' v12 M' +
          (G.cx + 8) + ' ' + (G.cy - 42) + ' v10"/></g>';
      }
      if (pat === 'calico') return '<ellipse cx="' + (G.cx + 24) + '" cy="' + (G.cy - 34) + '" rx="14" ry="10" fill="' + eye + '" opacity=".26"/>';
      return '';
    }

    var torso = '<ellipse' + (sp === 'rabbit' ? ' class="sp-haunch"' : '') + ' cx="' + G.cx + '" cy="' + bodyCy + '" rx="' + bodyRx + '" ry="' + bodyRy + '" fill="' + coat + '"/>';
    var head = '<ellipse cx="' + G.cx + '" cy="' + G.cy + '" rx="' + G.rx + '" ry="' + G.ry + '" fill="' + coat + '"/>';
    var body =
      '<g class="sp-cat-body" style="opacity:' + (0.55 + solid * 0.45).toFixed(2) + '">' +
      tail() + torso + patBody() +
      (sp === 'deer' ? '<g fill="#fff" opacity=".32"><circle cx="126" cy="170" r="3"/><circle cx="141" cy="161" r="2.6"/>' +
        '<circle cx="156" cy="170" r="3"/><circle cx="170" cy="178" r="2.4"/></g>' : '') +
      ears() +
      (sp === 'deer' ? antlers() : '') +
      head +
      patFace() +
      /* 十改：旧狐的大白吻（从 y112 盖到 y154＝半张脸）与狼的额头白纹（臭鼬感）全撤。
         狐靠尖耳＋尾尖那一点浅色认，狼靠竖耳深耳尖认；脸交给共用的小吻部（mw 17）。 */
      eyesOf(G, m, lineC, eye) +
      muzzleOf(G, lineC, pink, muzzleC, m) +
      blushOf(G, m, pink, sp === 'deer' ? 33 : sp === 'rabbit' ? 34 : 37, G.cy + 15) +
      '</g>';
    return motesOf(coat, solid) + body;
  }

  /* 统一出口：按 cfg.species 选画法（不认识的形态一律回猫，别把 undefined 丢进 beastSVG）。
     ⚠ 老档里的 snake/bird 已被 spValid 判为无效 → 走到这里就是 cat，不会画蛇鸟。 */
  function bodySVG(cfg, mood, gid) {
    var sp = cfg && spValid(cfg.species) ? cfg.species : 'cat';
    if (sp !== 'cat') return beastSVG(cfg, mood, gid, sp);
    return XZ.Spirit.catG(cfg, mood, gid);
  }
})();
