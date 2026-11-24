/* 虚拟精神体内核（js/spirit.js）
   ---------------------------------------------------------------
   **动物塑**（2026-11-21 用户二次划线：「真的是精神体，精神体是动物塑，
   不要拟人」）＝把这一位想象成一只动物形精神体：是 TA 意识的延伸，
   不是独立宠物，更不是一个长着动物耳朵的人。它不站、不穿、不摆手势、
   不打哑谜、不说话——只做动物会做的事、只呈现精神体会有的样子。
   ⚠ 文案判据写在 MANIFEST 上方那段注释里，改池子前先读它。
   ⚠ 2026-11-21 七改：形态不再只有猫——猫/狗/兔/狐/鹿/狼 六种
     （见 SPECIES，画法 dispatch 在文件末尾的 bodySVG）；同日九改用户嫌蛇/鸟
     形象太丑，两种连同画法一并删掉；2026-11-24 十三改用户口径「只留猫狐兔狗」，
     鹿/狼两种连同画法一并删掉——老档里存着删掉的形态靠 spValid 自动回落猫，
     不写迁移。开场可能被联系人
     两只一起换形（formSwap），体型四档（SIZES，含每次掷的 rand）。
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
    { k: 'tabby', n: '虎斑' },
    { k: 'calico', n: '三花' },
    { k: 'tuxedo', n: '奶牛' }
  ];

  /* 神态：决定眼型 / 耳位 / 尾形 / 实体化程度，不决定颜色——颜色由用户定。
     ⚠ 名字用**身体说法**，不用人类情绪词（2026-11-21 用户：「我本来就是
       自己从这个虚拟精神体里观察联系人的状态，而不需要你多嘴」）——
       写「炸毛／塌耳／揣手」，不写「生气／委屈／想你了」。
       情绪词一写上去，等于替用户把观察结论说完了；身体词把这一步留给他。 */
  var MOODS = [
    { k: 'happy', n: '呼噜', eye: 'squint', ear: 'up', tail: 'curl', solid: 0.92 },
    { k: 'calm', n: '半阖', eye: 'half', ear: 'up', tail: 'sway', solid: 0.68 },
    { k: 'miss', n: '张望', eye: 'round', ear: 'up', tail: 'sway', solid: 0.8 },
    { k: 'shy', n: '偏头', eye: 'half', ear: 'side', tail: 'wrap', solid: 0.74 },
    { k: 'nervous', n: '炸毛', eye: 'wide', ear: 'back', tail: 'puff', solid: 0.96 },
    { k: 'upset', n: '塌耳', eye: 'droop', ear: 'down', tail: 'low', solid: 0.58 },
    { k: 'angry', n: '哈气', eye: 'slit', ear: 'back', tail: 'swish', solid: 0.98 },
    { k: 'sleepy', n: '揣手', eye: 'closed', ear: 'soft', tail: 'wrap', solid: 0.42 },
    { k: 'miss-you', n: '立尾', eye: 'round', ear: 'up', tail: 'curl', solid: 0.86 }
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
    '它把尾巴绕上你的手腕，绕了两圈，收得有点紧。',
    '它用鼻尖蹭你的下巴，蹭完低头去舔爪子，却没走。',
    '它趴在你胸口，耳朵贴着你的心跳；你呼吸重一点，它就抬头看你。'
  ];
  var TERRITORY = [
    '你身上带了别人的气味，它凑近闻了很久，然后把脸埋进你怀里蹭。',
    '你对着手机笑，它走过来，一屁股坐在屏幕和你之间。',
    '它在你和门之间卧下，尾巴横过来，把路挡了一半。',
    '你叫了别人的名字，它耳朵动了一下，转身去舔爪子，舔得很用力。',
    '它把你随手放下的东西一件一件扒到自己窝里，堆成一堆。',
    '有别的精神体靠近你，它不叫，只挤到中间，把你整个挡住。',
    '它趴在你常坐的位置上，你来了也不挪，只把尾巴让出一点地方。'
  ];
  var PLAY = [
    '你把手机放下，它伸爪把手机推远一点，然后看着你。',
    '它叼着你的袖口往门口拖，拖两步就回头看你跟不跟。',
    '你摸它两下就停，它用头顶你的手，顶到你继续摸为止。',
    '它扑你的脚踝，扑到一半收住爪子，改成用肉垫拍了一下。',
    '它把一件小东西放在你键盘上，坐在旁边等你发现。',
    '你伸手逗它，它躲开，绕一圈又回到你手边，再躲一次。',
    '它追自己的尾巴，追着追着停下来，看你有没有在看。',
    '它把笔叼走放到门口，蹲在那里守着，等你来拿。'
  ];
  var EMOTION = [
    '你回来晚了，它没过来；你坐下以后，它才贴着你的脚踝卧下。',
    '它背对着你，尾巴一下一下拍地板；你叫它，它只动耳朵。',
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
    '你一开门，它从很远的地方跑过来，爪子在地板上打滑。',
    '你收拾行李，它跳进箱子里卧下，怎么叫都不出来。'
  ];
  /* 双向：两只精神体之间那点事。{a}=TA 的，{b}=我的，抽完替换成各自名字。
     同样只写动作，但每一句都要有「谁先让、谁在等、谁不肯先开口」的分量。 */
  var MUTUAL = [
    '{a}把 {b} 圈进自己的尾巴里，{b} 挣了一下，就趴下了。',
    '{b}用屁股把 {a} 挤开半步，占住离你更近的那块地板，{a} 没动。',
    '{a}凑过去闻 {b} 的耳根，{b} 偏头躲开，又自己凑回去。',
    '{b}追着 {a} 的尾巴绕圈，{a} 慢下来，{b} 撞上去也没停。',
    '{a}把下巴搁在 {b} 背上，{b} 的耳朵动了动，没躲。',
    '{b}叼来一团看不见的东西放在 {a} 面前，退后一步，{a} 低头闻了闻。',
    '{a}冲别处哈了一口气，转过身把 {b} 从头到尾舔了一遍。',
    '{b}把 {a} 的一只爪子扒到自己肚皮底下，按着不让抽走。',
    '{a}和 {b} 各占一头，谁也不过界，尾巴尖在中间碰着。'
  ];
  /* 我的精神体自处：它自己那点没处放的心事 */
  var ME_ACTIONS = [
    '它守着门口，听见脚步声就抬起头，听清不是你，又趴回去。',
    '它把你的枕头踩出一个窝，卧进去，只留半边给你。',
    '它舔着舔着爪子停下来，看着你，慢慢眨了一下眼。',
    '它把下巴搁在你手背上，呼噜声压得很低。',
    '它蹲在你房门口，门关着，它也不叫，就蹲着。',
    '它把自己团成一团，尾巴盖住鼻子，耳朵还朝着你的方向。',
    '它闻了闻你的杯子，用头顶了一下，杯子挪了半寸。'
  ];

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

  /* ---------- 形态（2026-11-21 七改，九改删蛇/鸟）----------
     用户口径：「现在的虚拟精神体只有猫。正常来说我还要有其他的，狗，兔子，
     狐狸，小鹿，狼，蛇，鸟」。⚠ 同日用户再看一眼：「设计的形象太丑了，
     把蛇和鸟删掉」——蛇/鸟两种从池子、画法、设定面板一并撤掉，只剩
     猫/狗/兔/狐/鹿/狼 六种，同一套圆萌画法（大头、圆身、眨巴眼、腮红、
     光点），只换轮廓：耳、尾、角、吻——不是六套风格。
     ⚠ 老档回落：data.spirit[cid].species / .me.species 若还存着 snake/bird，
       spValid 已不认（SP_BY_K 里没有）→ cfg/cfgMe 自动回 cat，无需迁移。
     ⚠ 开场还有「联系人换形」的随机事件（见 view-spirit 的 FORM_SWAP_PCT）：
       两位一起换成新的形态，换完落账（data.spirit[cid].species / .me.species）；
       formSwap 从 SPECIES 抽，自然再抽不到蛇/鸟。
     ⚠ 画风仍是**可爱**那一档（用户 2026-11-21：「动画和页面肯定是要设计图可爱
       一点……不是单纯可爱，你别跑偏了」）——情绪分量在动作文案里，不在画风上。 */
  var SPECIES = [
    { k: 'cat', n: '猫' },
    { k: 'dog', n: '狗' },
    { k: 'rabbit', n: '兔' },
    { k: 'fox', n: '狐' }
  ];
  var SP_BY_K = {};
  SPECIES.forEach(function (s) { SP_BY_K[s.k] = s; });
  function spName(k) { return (SP_BY_K[k] || SP_BY_K.cat).n; }
  function spValid(k) { return !!SP_BY_K[k]; }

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
    d: 'M103 104 C96 82 98 58 108 38 Q112 31 118 38 C137 54 154 74 172 92 Q177 99 167 104 Z',
    flap: 'M108 39 C98 31 86 34 80 43 Q77 49 83 52 Q91 52 98 45 C103 42 108 41 108 39 Z',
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
  /* 一条语境（类别名 → 池子里抽一句） */
  function lineOf(k) {
    var c = BY_K[k];
    return c ? { k: c.k, n: c.n, text: XZ.Spirit.pick('line:' + k, c.pool) } : null;
  }
  /* 一场显现带哪两条语境：四类里随机取两类（各抽一句），同一场不重类。
     forceSep＝太久没来，先把「离 合」那一类放进来（旧版是页脚单摆一句）。 */
  function ctxDraw(forceSep) {
    var kinds = CTX_KEYS.slice();
    var out = [];
    if (forceSep && kinds.indexOf('separation') >= 0) {
      out.push(lineOf('separation'));
      kinds = kinds.filter(function (k) { return k !== 'separation'; });
    }
    while (out.length < CTX_PER_SCENE && kinds.length) {
      var k = XZ.Spirit.pick('ctxcat', kinds);
      kinds = kinds.filter(function (x) { return x !== k; });
      var it = lineOf(k);
      if (it) out.push(it);
    }
    return out;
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
    SPECIES: SPECIES, SIZES: SIZES, speciesName: spName,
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

    /* 一条呈现：key 是类别名（manifest/link/…）或 'all'。 */
    line: function (key) {
      var pool = key === 'all' ? CATS : (BY_K[key] ? [BY_K[key]] : [BY_K.manifest]);
      var item = XZ.Spirit.pick('cat', pool);
      return item ? { k: item.k, n: item.n, text: XZ.Spirit.pick('line:' + item.k, item.pool) } : null;
    },
    /* 抽一个心情 */
    mood: function () { return XZ.Spirit.pick('mood', MOODS); },
    /* 我的猫自己的小场景：独立抽一份心情 + 一句它自处的小动作 */
    meScene: function () {
      return { mood: XZ.Spirit.mood(), act: XZ.Spirit.pick('meact', ME_ACTIONS) };
    },
    /* 两猫互动：{a}=TA 的猫，{b}=我的猫，抽完替换成名字。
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
    mutual: function (cid) {
      return XZ.Spirit.mutualOf(cid, XZ.Spirit.pick('mutual', MUTUAL));
    },
    /* 当前场景：TA 的猫（心情/显现/靠近/信号）+ 我的猫（me）+ 两猫互动 + 两条随机语境。
       全是现场抽；ctx 抽到哪两类、哪两句，每次都不一样（2026-11-21 六改）。 */
    scene: function (cid, opts) {
      var id = cid || XZ.contactId();
      var o = opts || {};
      var m = XZ.Spirit.mood() || MOODS[1];
      var mt = XZ.Spirit.pick('mutual', MUTUAL);
      return {
        mood: m,
        me: XZ.Spirit.meScene(),
        manifest: XZ.Spirit.pick('line:manifest', MANIFEST),
        read: XZ.Spirit.pick('line:link', LINK),
        mutualTpl: mt,
        mutual: XZ.Spirit.mutualOf(id, mt),
        signal: 1 + Math.floor(Math.random() * 5),
        ctx: ctxDraw(!!o.forceSeparation)
      };
    },
    solidWord: solidWord,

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
        var dot = '<ellipse cx="' + x1 + '" cy="' + cy + '" rx="6.5" ry="' + ry + '" fill="' + eye + '"/>' +
          '<ellipse cx="' + x2 + '" cy="' + cy + '" rx="6.5" ry="' + ry + '" fill="' + eye + '"/>' +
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
          return '<g>' + fold + '</g>' +
            '<g transform="translate(290,0) scale(-1,1)">' + fold + '</g>';
        }
        var ang = { up: 0, side: 8, back: 18 }[ear] || 0;
        var sc = { back: .9 }[ear] || 1;
        var tf = '';
        if (ang) tf += ' rotate(-' + ang + ' 145 98)';
        if (sc < 1) tf += ' translate(145 98) scale(' + sc + ') translate(-145 -98)';
        var one =
          '<g' + (tf ? ' transform="' + tf.trim() + '"' : '') + '>' +
          '<path d="M102 105 C94 79 96 42 106 16 Q109 10 115 17 C136 40 154 68 174 92 Q178 99 168 104 Z" fill="' + coat + '"/>' +
          '<path d="M103 72 Q100 48 107 27 Q126 43 146 61 Z" fill="' + pink + '" opacity=".85"/>' +
          '</g>';
        return one + '<g transform="translate(290,0) scale(-1,1)">' + one + '</g>';
      }
      /* 尾：右后方一笔卷尾，六种心情姿态；炸毛另添几根刺 */
      function tail() {
        var d = {
          curl:  'M186 190 C 232 194, 252 174, 248 144 C 246 132, 232 130, 230 140 C 234 160, 220 176, 184 176 Z',
          sway:  'M186 196 C 226 204, 246 196, 248 172 C 248 162, 236 160, 234 170 C 232 184, 214 188, 184 184 Z',
          puff:  'M186 186 C 226 176, 244 152, 240 128 C 238 114, 224 112, 222 122 C 226 144, 210 164, 182 172 Z',
          low:   'M186 196 C 216 212, 240 208, 248 190 C 250 182, 240 178, 237 185 C 231 197, 212 200, 184 190 Z',
          swish: 'M186 190 C 224 186, 240 158, 236 122 C 234 110, 222 110, 221 120 C 224 146, 212 168, 182 174 Z',
          wrap:  'M186 192 C 228 200, 246 186, 244 160 C 242 148, 230 146, 228 156 C 232 174, 218 184, 184 180 Z'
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
        return '<path d="' + d + '" fill="' + coat + '"/>' + fur;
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
        return '<ellipse cx="' + CX + '" cy="113" rx="4.2" ry="3" fill="' + pink + '" stroke="' + lineC + '" stroke-width=".8"/>' +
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
      /* 左上位：耳尖贴顶（local y=10）；右下位：身子底贴 228。
         一样大那一档两只都落同一条底线（240），看起来才是「一样大」。 */
      var txA = 100 - 145 * sa;
      var tyA = mode === 'same' ? 240 - 224 * sa : -10 * sa;
      var txB = 210 - 145 * sb, tyB = (mode === 'same' ? 240 : 228) - 224 * sb;
      return '<svg class="sp-cat-svg" viewBox="0 0 300 260" aria-hidden="true">' +
        '<g data-sp="' + (spValid(A.species) ? A.species : 'cat') + '" transform="translate(' + r1(txA) + ',' + r1(tyA) + ') scale(' + sa + ')">' +
        bodySVG(A, Am, 'spMistA') + '</g>' +
        '<g data-sp="' + (spValid(B.species) ? B.species : 'cat') + '" transform="translate(' + r1(txB) + ',' + r1(tyB) + ') scale(' + sb + ')">' +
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
    var out = '<ellipse cx="' + x1 + '" cy="' + cy + '" rx="' + rx + '" ry="' + r1(ry) + '" fill="' + eyeC + '"/>' +
      '<ellipse cx="' + x2 + '" cy="' + cy + '" rx="' + rx + '" ry="' + r1(ry) + '" fill="' + eyeC + '"/>' +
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
  function muzzleOf(G, lineC, pink, muzzleC) {
    var noseC = G.noseC || pink;
    var out = '';
    if (G.mw) {
      out += '<ellipse cx="' + G.cx + '" cy="' + G.my + '" rx="' + G.mw + '" ry="' + G.mh +
        '" fill="' + muzzleC + '" opacity=".92"/>';
    }
    out += '<ellipse cx="' + G.cx + '" cy="' + G.ny + '" rx="' + G.nr + '" ry="' + G.nry +
      '" fill="' + noseC + '" stroke="' + lineC + '" stroke-width=".8"/>';
    var my = G.ny + G.nry + 1;
    out += '<path d="M' + G.cx + ' ' + my + ' Q' + (G.cx - 4) + ' ' + (my + 7) + ' ' + (G.cx - 10) + ' ' + (my + 3) +
      '" fill="none" stroke="' + lineC + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M' + G.cx + ' ' + my + ' Q' + (G.cx + 4) + ' ' + (my + 7) + ' ' + (G.cx + 10) + ' ' + (my + 3) +
      '" fill="none" stroke="' + lineC + '" stroke-width="1.6" stroke-linecap="round"/>';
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
      dog:    { cx: 145, cy: 102, rx: 53, ry: 47, ex: 21, ey: 104, erx: 6.2, ery: 9.2, ny: 115, nr: 3.8, nry: 2.8, my: 121, mw: 17, mh: 11, noseC: '#6b5b52' },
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
      if (sp === 'dog') {
        /* 软垂耳：向外露在头轮廓外（上一稿缩太贴头＝看不见耳朵），垂到脸颊就收 */
        one = '<path d="M114 74 C 88 78, 70 100, 74 124 C 77 140, 95 140, 99 124 C 103 106, 108 88, 114 74 Z" fill="' + coat + '"/>' +
          '<path d="M108 88 C 92 94, 80 110, 83 124 C 85 136, 94 136, 97 123 C 100 108, 104 96, 108 88 Z" fill="' + pink + '" opacity=".55"/>';
      } else if (sp === 'rabbit') {
        one = '<path d="M115 72 C 102 40, 100 8, 114 5 C 128 2, 139 32, 136 72 Z" fill="' + coat + '"/>' +
          '<path d="M119 66 C 111 40, 110 18, 117 16 C 125 14, 129 38, 128 66 Z" fill="' + pink + '" opacity=".78"/>';
      } else if (sp === 'fox') {
        /* 狐耳（十一改）：用户报「狐耳朵都飞了」——旧耳尖外撇 14px＋大深色三角
           （12×22px）＝一对黑翅膀。现照猫耳那副语言：尖降低往里收、耳根深扎头圆，
           深耳尖缩到 8×12px 一小笔，只留一点机灵感。 */
        one = '<path d="M108 102 Q98 62 102 26 Q150 52 178 88 Z" fill="' + coat + '"/>' +
          '<path d="M105 68 Q102 48 104 32 Q125 48 143 58 Z" fill="' + pink + '" opacity=".62"/>' +
          '<path d="M102 26 L107 35 L99 38 Z" fill="' + (dark ? 'rgba(255,255,255,.5)' : '#6b5b52') + '" opacity=".5"/>';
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
      return '<g' + (tf ? ' transform="' + tf + '"' : '') + '>' + one + '</g>' +
        '<g transform="translate(290,0) scale(-1,1)">' + one + '</g>';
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
      if (sp === 'dog') {
        return '<path d="M182 190 C 206 196, 218 188, 218 174 C 218 166, 208 166, 207 176 C 205 186, 194 188, 182 182 Z" fill="' + coat + '"/>';
      }
      if (sp === 'rabbit') {
        return '<path d="M177 202 C179 197 183 194 188 195 C191 190 197 190 201 194 C207 193 212 197 211 202 C215 206 212 211 207 212 C204 216 198 216 195 212 C189 215 184 211 185 206 C180 205 179 203 177 202 Z" fill="' + coat + '"/>' +
          '<path d="M189 198 Q197 194 204 198" fill="none" stroke="' + lineC + '" stroke-width="1.2" opacity=".18" stroke-linecap="round"/>';
      }
      if (sp === 'fox') {
        /* 蓬松大尾但横着收住，尾尖一小块浅色＝狐尾一眼认得出，不再立成问号 */
        return '<path d="M180 194 C 210 206, 236 194, 238 168 C 239 154, 228 150, 224 162 C 219 178, 202 186, 180 180 Z" fill="' + coat + '"/>' +
          '<path d="M218 158 C 228 146, 241 150, 242 166 C 243 178, 234 186, 222 187 C 230 178, 230 168, 218 158 Z" fill="' + cream + '" opacity=".95"/>';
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

    var body =
      '<g class="sp-cat-body" style="opacity:' + (0.55 + solid * 0.45).toFixed(2) + '">' +
      tail() +
      '<ellipse cx="' + G.cx + '" cy="' + bodyCy + '" rx="' + bodyRx + '" ry="' + bodyRy + '" fill="' + coat + '"/>' +
      patBody() +
      (sp === 'deer' ? '<g fill="#fff" opacity=".32"><circle cx="126" cy="170" r="3"/><circle cx="141" cy="161" r="2.6"/>' +
        '<circle cx="156" cy="170" r="3"/><circle cx="170" cy="178" r="2.4"/></g>' : '') +
      ears() +
      (sp === 'deer' ? antlers() : '') +
      '<ellipse cx="' + G.cx + '" cy="' + G.cy + '" rx="' + G.rx + '" ry="' + G.ry + '" fill="' + coat + '"/>' +
      patFace() +
      /* 十改：旧狐的大白吻（从 y112 盖到 y154＝半张脸）与狼的额头白纹（臭鼬感）全撤。
         狐靠尖耳＋尾尖那一点浅色认，狼靠竖耳深耳尖认；脸交给共用的小吻部（mw 17）。 */
      eyesOf(G, m, lineC, eye) +
      muzzleOf(G, lineC, pink, muzzleC) +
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
