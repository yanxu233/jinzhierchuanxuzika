/* 占卜 · 两副牌
   塔罗七十八（大 22 ＋ 小 56）、雷诺曼四十；每张只留「牌名 + 一行牌意」，
   不写长释义：抽到就是抽到，不用读一段解释。
   牌意取自言字卡同一份表（kw）。
   牌面图不 shipped：2026-11-22 用户口径「把默认的占卜牌面删掉，更换成用户自行导入」——
   随包 118 张 WebP 连同 art 字段一并撤掉；图从占卜页「牌面册」导入，
   按 deck+i 落 IndexedDB。老聊天卡里的牌对象也带 deck+i，导入后自动对上号。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var LENORMAND = [
    { deck: 'lenormand', i: 'l1', n: 1, name: '骑士', en: 'Rider', mean: '消息、来、快、逼近' },
    { deck: 'lenormand', i: 'l2', n: 2, name: '三叶草', en: 'Clover', mean: '小好运、偶然、轻松一下' },
    { deck: 'lenormand', i: 'l3', n: 3, name: '船', en: 'Ship', mean: '远、移动、向往、外面' },
    { deck: 'lenormand', i: 'l4', n: 4, name: '房子', en: 'House', mean: '家、稳定、日常、圈子' },
    { deck: 'lenormand', i: 'l5', n: 5, name: '树', en: 'Tree', mean: '健康、慢、根、长期' },
    { deck: 'lenormand', i: 'l6', n: 6, name: '云', en: 'Clouds', mean: '不清楚、疑、情绪、迷雾' },
    { deck: 'lenormand', i: 'l7', n: 7, name: '蛇', en: 'Snake', mean: '绕、复杂、竞争、不直' },
    { deck: 'lenormand', i: 'l8', n: 8, name: '棺材', en: 'Coffin', mean: '结束、静、收、空' },
    { deck: 'lenormand', i: 'l9', n: 9, name: '花束', en: 'Bouquet', mean: '礼物、欣赏、开心、递过来' },
    { deck: 'lenormand', i: 'l10', n: 10, name: '镰刀', en: 'Scythe', mean: '切、突然、决断、危险' },
    { deck: 'lenormand', i: 'l11', n: 11, name: '鞭子', en: 'Whip', mean: '争、重复、拉扯、痛' },
    { deck: 'lenormand', i: 'l12', n: 12, name: '鸟', en: 'Birds', mean: '说话、紧张、两个人' },
    { deck: 'lenormand', i: 'l13', n: 13, name: '小孩', en: 'Child', mean: '新、小、天真、刚开始' },
    { deck: 'lenormand', i: 'l14', n: 14, name: '狐狸', en: 'Fox', mean: '精明、自保、留一手、工作' },
    { deck: 'lenormand', i: 'l15', n: 15, name: '熊', en: 'Bear', mean: '分量、保护、掌控、年长' },
    { deck: 'lenormand', i: 'l16', n: 16, name: '星星', en: 'Stars', mean: '希望、梦、网络、远方、清' },
    { deck: 'lenormand', i: 'l17', n: 17, name: '鹳鸟', en: 'Stork', mean: '变、搬迁、升级、来回' },
    { deck: 'lenormand', i: 'l18', n: 18, name: '狗', en: 'Dog', mean: '朋友、熟、忠诚、一直在' },
    { deck: 'lenormand', i: 'l19', n: 19, name: '塔', en: 'Tower', mean: '孤立、权威、机构、高' },
    { deck: 'lenormand', i: 'l20', n: 20, name: '花园', en: 'Garden', mean: '公共、群体、场合、外面' },
    { deck: 'lenormand', i: 'l21', n: 21, name: '山', en: 'Mountain', mean: '阻、硬、慢、冷' },
    { deck: 'lenormand', i: 'l22', n: 22, name: '岔路', en: 'Crossroads', mean: '选择、多条、犹豫、分岔' },
    { deck: 'lenormand', i: 'l23', n: 23, name: '老鼠', en: 'Mice', mean: '啃、损耗、焦虑、偷偷少' },
    { deck: 'lenormand', i: 'l24', n: 24, name: '心', en: 'Heart', mean: '爱、情、暖、心动' },
    { deck: 'lenormand', i: 'l25', n: 25, name: '戒指', en: 'Ring', mean: '约、承诺、连、循环' },
    { deck: 'lenormand', i: 'l26', n: 26, name: '书', en: 'Book', mean: '未知、藏着、学问、内情' },
    { deck: 'lenormand', i: 'l27', n: 27, name: '信', en: 'Letter', mean: '文字、消息、纸面、屏幕' },
    { deck: 'lenormand', i: 'l28', n: 28, name: '男人', en: 'Gentleman', mean: '男方本人、故事里的那一位' },
    { deck: 'lenormand', i: 'l29', n: 29, name: '女人', en: 'Lady', mean: '女方本人、故事里的那一位' },
    { deck: 'lenormand', i: 'l30', n: 30, name: '百合', en: 'Lily', mean: '成熟、平静、身体、长辈、冬' },
    { deck: 'lenormand', i: 'l31', n: 31, name: '太阳', en: 'Sun', mean: '亮、旺、成功、公开' },
    { deck: 'lenormand', i: 'l32', n: 32, name: '月亮', en: 'Moon', mean: '情绪、名分、直觉、夜、梦' },
    { deck: 'lenormand', i: 'l33', n: 33, name: '钥匙', en: 'Key', mean: '定了、解法、重要、必至' },
    { deck: 'lenormand', i: 'l34', n: 34, name: '鱼', en: 'Fish', mean: '钱、流动、多、深' },
    { deck: 'lenormand', i: 'l35', n: 35, name: '锚', en: 'Anchor', mean: '定、稳、久、抓住' },
    { deck: 'lenormand', i: 'l36', n: 36, name: '十字架', en: 'Cross', mean: '负担、命定、痛、终结' },
    { deck: 'lenormand', i: 'l37', n: 37, name: '灵性', en: 'Spirit', mean: '看不见的、直觉、念着、祖先' },
    { deck: 'lenormand', i: 'l38', n: 38, name: '香炉', en: 'Incense Burner', mean: '祈愿、净化、念想、把话说给看不见的人听' },
    { deck: 'lenormand', i: 'l39', n: 39, name: '床', en: 'Bed', mean: '亲密、睡、养、两人关起门来' },
    { deck: 'lenormand', i: 'l40', n: 40, name: '市场', en: 'Market', mean: '人多、公开、买卖、热闹' }
  ];

  var TAROT = [
    /* —— 大阿尔克那 —— */
    { deck: 'tarot', i: 't00', n: 0, name: '愚人', en: 'The Fool', mean: '新开始、说走就走、不设防、没计划' },
    { deck: 'tarot', i: 't01', n: 1, name: '魔术师', en: 'The Magician', mean: '会来事、手上有牌、主动开口、能推进' },
    { deck: 'tarot', i: 't02', n: 2, name: '女祭司', en: 'The High Priestess', mean: '知道但不说、安静、直觉、藏着话' },
    { deck: 'tarot', i: 't03', n: 3, name: '皇后', en: 'The Empress', mean: '照顾、舒服、被养着、实在的好' },
    { deck: 'tarot', i: 't04', n: 4, name: '皇帝', en: 'The Emperor', mean: '定规矩、撑住、说了算、不肯低头' },
    { deck: 'tarot', i: 't05', n: 5, name: '教皇', en: 'The Hierophant', mean: '讲规矩、认传统、愿意带、摆到台面上' },
    { deck: 'tarot', i: 't06', n: 6, name: '恋人', en: 'The Lovers', mean: '相互选、心动、对味、摆在眼前的选择' },
    { deck: 'tarot', i: 't07', n: 7, name: '战车', en: 'The Chariot', mean: '往前推、要结果、压着情绪干活、快' },
    { deck: 'tarot', i: 't08', n: 8, name: '力量', en: 'Strength', mean: '稳着来、耐性、以柔克刚、撑得住' },
    { deck: 'tarot', i: 't09', n: 9, name: '隐士', en: 'The Hermit', mean: '一个人待、往里看、不解释、要静' },
    { deck: 'tarot', i: 't10', n: 10, name: '命运之轮', en: 'Wheel of Fortune', mean: '转到下一格、外力推着变、循环、时机' },
    { deck: 'tarot', i: 't11', n: 11, name: '正义', en: 'Justice', mean: '讲对等、算清、公事公办、不偏' },
    { deck: 'tarot', i: 't12', n: 12, name: '倒吊人', en: 'The Hanged Man', mean: '停一停、换个角度看、不挣、等' },
    { deck: 'tarot', i: 't13', n: 13, name: '死神', en: 'Death', mean: '一截结束、翻篇、断干净、不可回退' },
    { deck: 'tarot', i: 't14', n: 14, name: '节制', en: 'Temperance', mean: '调和、慢慢加、不过头、会拿捏' },
    { deck: 'tarot', i: 't15', n: 15, name: '恶魔', en: 'The Devil', mean: '放不下、被牵着、欲望、明知不该还做' },
    { deck: 'tarot', i: 't16', n: 16, name: '塔', en: 'The Tower', mean: '突然塌、话摊开、藏不住、当场变' },
    { deck: 'tarot', i: 't17', n: 17, name: '星星', en: 'The Star', mean: '有盼头、软下来、愿意信一点、距离美' },
    { deck: 'tarot', i: 't18', n: 18, name: '月亮', en: 'The Moon', mean: '看不清、疑心、梦里的事、话有第二层' },
    { deck: 'tarot', i: 't19', n: 19, name: '太阳', en: 'The Sun', mean: '亮堂、直说、高兴、没藏事' },
    { deck: 'tarot', i: 't20', n: 20, name: '审判', en: 'Judgement', mean: '重新算一次、醒过来、旧事定论、该交代' },
    { deck: 'tarot', i: 't21', n: 21, name: '世界', en: 'The World', mean: '圆满、成一局、闭环、到位置' },

    /* —— 权杖 · 火 —— */
    { deck: 'tarot', i: 'wA', name: '权杖首牌', en: 'Ace of Wands', mean: '一股劲起来了、新冲动、想动' },
    { deck: 'tarot', i: 'w2', name: '权杖二', en: 'Two of Wands', mean: '拿着图在选、站稳再走' },
    { deck: 'tarot', i: 'w3', name: '权杖三', en: 'Three of Wands', mean: '已经动身、等回音、看远处' },
    { deck: 'tarot', i: 'w4', name: '权杖四', en: 'Four of Wands', mean: '稳、庆一下、有个家样' },
    { deck: 'tarot', i: 'w5', name: '权杖五', en: 'Five of Wands', mean: '争、各说各、较劲' },
    { deck: 'tarot', i: 'w6', name: '权杖六', en: 'Six of Wands', mean: '被看见、赢了、公开' },
    { deck: 'tarot', i: 'w7', name: '权杖七', en: 'Seven of Wands', mean: '守住、顶着、不肯让位' },
    { deck: 'tarot', i: 'w8', name: '权杖八', en: 'Eight of Wands', mean: '快、连着来、消息不断' },
    { deck: 'tarot', i: 'w9', name: '权杖九', en: 'Nine of Wands', mean: '撑、带着伤守、警觉' },
    { deck: 'tarot', i: 'w10', name: '权杖十', en: 'Ten of Wands', mean: '背太多、压着走、不肯放' },
    { deck: 'tarot', i: 'wp', name: '权杖侍者', en: 'Page of Wands', mean: '小消息、新苗头、试探' },
    { deck: 'tarot', i: 'wk', name: '权杖骑士', en: 'Knight of Wands', mean: '冲过来、行动派、热得快' },
    { deck: 'tarot', i: 'wq', name: '权杖王后', en: 'Queen of Wands', mean: '热络、有魅力、会带气氛' },
    { deck: 'tarot', i: 'wki', name: '权杖国王', en: 'King of Wands', mean: '说了算、给方向、不外露' },

    /* —— 圣杯 · 水 —— */
    { deck: 'tarot', i: 'cA', name: '圣杯首牌', en: 'Ace of Cups', mean: '情感冒头、心动、愿意给' },
    { deck: 'tarot', i: 'c2', name: '圣杯二', en: 'Two of Cups', mean: '两个人对上、互相递、约定' },
    { deck: 'tarot', i: 'c3', name: '圣杯三', en: 'Three of Cups', mean: '聚会、开心、有人在旁边' },
    { deck: 'tarot', i: 'c4', name: '圣杯四', en: 'Four of Cups', mean: '不满意、眼前的不看、闷' },
    { deck: 'tarot', i: 'c5', name: '圣杯五', en: 'Five of Cups', mean: '失落、盯着没了的那部分' },
    { deck: 'tarot', i: 'c6', name: '圣杯六', en: 'Six of Cups', mean: '旧人旧事、回忆、单纯' },
    { deck: 'tarot', i: 'c7', name: '圣杯七', en: 'Seven of Cups', mean: '选择多、想得多、不落地' },
    { deck: 'tarot', i: 'c8', name: '圣杯八', en: 'Eight of Cups', mean: '走了、主动退、去寻别的' },
    { deck: 'tarot', i: 'c9', name: '圣杯九', en: 'Nine of Cups', mean: '满足、如愿、自己过得不错' },
    { deck: 'tarot', i: 'c10', name: '圣杯十', en: 'Ten of Cups', mean: '圆满、一家人、长期' },
    { deck: 'tarot', i: 'cp', name: '圣杯侍者', en: 'Page of Cups', mean: '温柔的消息、示好、敏感' },
    { deck: 'tarot', i: 'ck', name: '圣杯骑士', en: 'Knight of Cups', mean: '浪漫、来靠近、表白' },
    { deck: 'tarot', i: 'cq', name: '圣杯王后', en: 'Queen of Cups', mean: '深情、照顾、直觉准' },
    { deck: 'tarot', i: 'cki', name: '圣杯国王', en: 'King of Cups', mean: '情绪稳、不外露、会疼人' },

    /* —— 宝剑 · 风 —— */
    { deck: 'tarot', i: 'sA', name: '宝剑首牌', en: 'Ace of Swords', mean: '想清楚了、一句话切开' },
    { deck: 'tarot', i: 's2', name: '宝剑二', en: 'Two of Swords', mean: '两难、僵持、先不动' },
    { deck: 'tarot', i: 's3', name: '宝剑三', en: 'Three of Swords', mean: '伤心、被扎到、明白的痛' },
    { deck: 'tarot', i: 's4', name: '宝剑四', en: 'Four of Swords', mean: '停、休息、退出静一静' },
    { deck: 'tarot', i: 's5', name: '宝剑五', en: 'Five of Swords', mean: '赢了但难看、争胜' },
    { deck: 'tarot', i: 's6', name: '宝剑六', en: 'Six of Swords', mean: '离开去别处、过渡、慢慢好' },
    { deck: 'tarot', i: 's7', name: '宝剑七', en: 'Seven of Swords', mean: '藏着、不全说、绕路' },
    { deck: 'tarot', i: 's8', name: '宝剑八', en: 'Eight of Swords', mean: '被困、动不了、自己绑自己' },
    { deck: 'tarot', i: 's9', name: '宝剑九', en: 'Nine of Swords', mean: '夜里难受、焦虑、想太多' },
    { deck: 'tarot', i: 's10', name: '宝剑十', en: 'Ten of Swords', mean: '到底了、最坏一幕、也见光' },
    { deck: 'tarot', i: 'sp', name: '宝剑侍者', en: 'Page of Swords', mean: '新想法、警觉、直白的话' },
    { deck: 'tarot', i: 'sk', name: '宝剑骑士', en: 'Knight of Swords', mean: '快、直接、冲' },
    { deck: 'tarot', i: 'sq', name: '宝剑王后', en: 'Queen of Swords', mean: '清醒、有边界、看得穿' },
    { deck: 'tarot', i: 'ski', name: '宝剑国王', en: 'King of Swords', mean: '讲理、判断、不感情用事' },

    /* —— 钱币 · 土 —— */
    { deck: 'tarot', i: 'pA', name: '钱币首牌', en: 'Ace of Pentacles', mean: '实际的东西落地、机会' },
    { deck: 'tarot', i: 'p2', name: '钱币二', en: 'Two of Pentacles', mean: '两头顾、灵活、接得住' },
    { deck: 'tarot', i: 'p3', name: '钱币三', en: 'Three of Pentacles', mean: '合作、手艺、搭台' },
    { deck: 'tarot', i: 'p4', name: '钱币四', en: 'Four of Pentacles', mean: '守着、不肯给、攒' },
    { deck: 'tarot', i: 'p5', name: '钱币五', en: 'Five of Pentacles', mean: '缺、冷、被关在外面' },
    { deck: 'tarot', i: 'p6', name: '钱币六', en: 'Six of Pentacles', mean: '给和收、不对等、帮忙' },
    { deck: 'tarot', i: 'p7', name: '钱币七', en: 'Seven of Pentacles', mean: '等收成、耐心、盘算值不值' },
    { deck: 'tarot', i: 'p8', name: '钱币八', en: 'Eight of Pentacles', mean: '埋头做、练、日常' },
    { deck: 'tarot', i: 'p9', name: '钱币九', en: 'Nine of Pentacles', mean: '自足、过得好、一个人也满' },
    { deck: 'tarot', i: 'p10', name: '钱币十', en: 'Ten of Pentacles', mean: '家业、长期、结构' },
    { deck: 'tarot', i: 'pp', name: '钱币侍者', en: 'Page of Pentacles', mean: '实在的小消息、开始学' },
    { deck: 'tarot', i: 'pk', name: '钱币骑士', en: 'Knight of Pentacles', mean: '稳慢、按时候到、可靠' },
    { deck: 'tarot', i: 'pq', name: '钱币王后', en: 'Queen of Pentacles', mean: '会照顾、务实、身体感' },
    { deck: 'tarot', i: 'pki', name: '钱币国王', en: 'King of Pentacles', mean: '稳、有资源、给保障' }
  ];

  XZ.DECKS = [
    { id: 'tarot', name: '塔罗', sub: '七十八张' },
    { id: 'lenormand', name: '雷诺曼', sub: '四十张' }
  ];
  XZ.DIVINE = { tarot: TAROT, lenormand: LENORMAND };

  XZ.deckName = function (id) {
    var d = XZ.DECKS.filter(function (x) { return x.id === id; })[0];
    return d ? d.name : '占卜';
  };

  XZ.drawDivine = function (deck) {
    var pile = XZ.DIVINE[deck] || TAROT;
    return pile[Math.floor(Math.random() * pile.length)];
  };

  /* 一次抽 1~3 张（2026-11-20 用户口径「可以抽1~3张牌」）：同一手牌里不重复，
     逐张从剩下的牌堆里抽——不是连抽三次再剔重，那样张数会不足。 */
  XZ.drawDivineN = function (deck, n) {
    var pile = (XZ.DIVINE[deck] || TAROT).slice();
    var k = Math.max(1, Math.min(3, parseInt(n, 10) || 1));
    var out = [];
    while (out.length < k && pile.length) {
      out.push(pile.splice(Math.floor(Math.random() * pile.length), 1)[0]);
    }
    return out;
  };

  /* ---------- 牌面图：用户自己导入（2026-11-22） ----------
     随包那 118 张 WebP 已撤掉。图进 IndexedDB，钥匙 = dvimg:<deck>:<i>。
     牌册、结果页、聊天卡都只凭这张牌的 deck+i 换钥匙——老存档里的牌对象也带
     这两格，所以「先抽了牌、后来才导入图」能对上号，不用回写历史消息。
     没有图的牌不塞空 src，走 CSS 的 .noart 文字牌面。 */
  var ART_PREFIX = 'dvimg:';
  var artCache = {};                  /* key → dataUrl：一次读库，翻牌／重画不再读 */
  XZ.idbPin(ART_PREFIX);              /* 图不进 data 树，存储面板靠这张豁免认活 */

  XZ.dvArtKey = function (c) {
    if (!c || !c.i) return '';
    return ART_PREFIX + (c.deck || 'tarot') + ':' + c.i;
  };

  XZ.dvArtUrl = function (c) {
    var key = XZ.dvArtKey(c);
    if (!key) return Promise.resolve('');
    if (artCache[key]) return Promise.resolve(artCache[key]);
    return Promise.resolve(XZ.idbGet(key)).then(function (v) {
      /* idbGet 默认把 Blob 转 dataUrl；我们存进去的本来就是 dataUrl，两条都认。 */
      var u = typeof v === 'string' ? v : '';
      if (u) artCache[key] = u;
      return u;
    }).catch(function () { return ''; });
  };

  XZ.dvArtForget = function (c) {
    var key = XZ.dvArtKey(c);
    if (!key) return;
    delete artCache[key];
    if (XZ.media && XZ.media.forget) XZ.media.forget(key);
  };

  /* 导入时压到 400px 长边：牌面显示约 136px，2× 屏仍留足余量，图不糊。 */
  XZ.dvArtRead = function (file, cb, onErr) {
    if (!XZ.readImageScaled) { if (onErr) onErr(new Error('图片工具还没就绪')); return; }
    XZ.readImageScaled(file, 400, cb, onErr);
  };
})();
