/* 占卜 · 两副牌（纯文字牌意）
   塔罗七十八（大 22 ＋ 小 56）、雷诺曼四十；每张给「关键词＋一句核心牌意」，
   塔罗另带正位／逆位两栏。只报这一张牌自己的意思，不写长释义、不预测。
   2026-11-26 用户口径「序字卡只需要显示牌面意思，去掉图片，纯文字」：
   随包图与「牌面册」用户导入图一并退场，dvimg: 钥匙不再使用；老存档里的
   mean／无 u 的牌照旧读得到，不迁移存档。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var LENORMAND = [
    { deck: 'lenormand', i: 'l1', n: 1, name: '骑士', en: 'Rider', mean: '消息、来、快、逼近', kw: '消息、来、快、逼近', core: '有东西正往这边赶。' },
    { deck: 'lenormand', i: 'l2', n: 2, name: '三叶草', en: 'Clover', mean: '小好运、偶然、轻松一下', kw: '小好运、偶然、轻松一下', core: '撞上一件小事，不大但舒服。' },
    { deck: 'lenormand', i: 'l3', n: 3, name: '船', en: 'Ship', mean: '远、移动、向往、外面', kw: '远、移动、向往、外面', core: '方向和距离，东西在远处。' },
    { deck: 'lenormand', i: 'l4', n: 4, name: '房子', en: 'House', mean: '家、稳定、日常、圈子', kw: '家、稳定、日常、圈子', core: '落得了地的地方。' },
    { deck: 'lenormand', i: 'l5', n: 5, name: '树', en: 'Tree', mean: '健康、慢、根、长期', kw: '健康、慢、根、长期', core: '慢慢长、慢慢好的东西。' },
    { deck: 'lenormand', i: 'l6', n: 6, name: '云', en: 'Clouds', mean: '不清楚、疑、情绪、迷雾', kw: '不清楚、疑、情绪、迷雾', core: '看不清方向，因为光被挡住了。' },
    { deck: 'lenormand', i: 'l7', n: 7, name: '蛇', en: 'Snake', mean: '绕、复杂、竞争、不直', kw: '绕、复杂、竞争、不直', core: '通往目标的路是弯的。' },
    { deck: 'lenormand', i: 'l8', n: 8, name: '棺材', en: 'Coffin', mean: '结束、静、收、空', kw: '结束、静、收、空', core: '一截到此为止，中间是空的。' },
    { deck: 'lenormand', i: 'l9', n: 9, name: '花束', en: 'Bouquet', mean: '礼物、欣赏、开心、递过来', kw: '礼物、欣赏、开心、递过来', core: '有人把好看的东西递到你手上。' },
    { deck: 'lenormand', i: 'l10', n: 10, name: '镰刀', en: 'Scythe', mean: '切、突然、决断、危险', kw: '切、突然、决断、危险', core: '一刀下去，事前没有铺垫。' },
    { deck: 'lenormand', i: 'l11', n: 11, name: '鞭子', en: 'Whip', mean: '争、重复、拉扯、痛', kw: '争、重复、拉扯、痛', core: '同一件事反复撞。' },
    { deck: 'lenormand', i: 'l12', n: 12, name: '鸟', en: 'Birds', mean: '说话、紧张、两个人', kw: '说话、紧张、两个人', core: '一堆话在嘴上飞，落不定。' },
    { deck: 'lenormand', i: 'l13', n: 13, name: '小孩', en: 'Child', mean: '新、小、天真、刚开始', kw: '新、小、天真、刚开始', core: '不成熟但真的那一块。' },
    { deck: 'lenormand', i: 'l14', n: 14, name: '狐狸', en: 'Fox', mean: '精明、自保、留一手、工作', kw: '精明、自保、留一手、工作', core: '它在算，不是在帮你。' },
    { deck: 'lenormand', i: 'l15', n: 15, name: '熊', en: 'Bear', mean: '分量、保护、掌控、年长', kw: '分量、保护、掌控、年长', core: '有力量压在那儿的那一只。' },
    { deck: 'lenormand', i: 'l16', n: 16, name: '星星', en: 'Stars', mean: '希望、梦、网络、远方、清', kw: '希望、梦、网络、远方、清', core: '夜里还看得见的那一点。' },
    { deck: 'lenormand', i: 'l17', n: 17, name: '鹳鸟', en: 'Stork', mean: '变、搬迁、升级、来回', kw: '变、搬迁、升级、来回', core: '位置换了，事情就变了。' },
    { deck: 'lenormand', i: 'l18', n: 18, name: '狗', en: 'Dog', mean: '朋友、熟、忠诚、一直在', kw: '朋友、熟、忠诚、一直在', core: '不刺激但一直在的那只。' },
    { deck: 'lenormand', i: 'l19', n: 19, name: '塔', en: 'Tower', mean: '孤立、权威、机构、高', kw: '孤立、权威、机构、高', core: '一个人站着，离人群远。' },
    { deck: 'lenormand', i: 'l20', n: 20, name: '花园', en: 'Garden', mean: '公共、群体、场合、外面', kw: '公共、群体、场合、外面', core: '人前的那一面。' },
    { deck: 'lenormand', i: 'l21', n: 21, name: '山', en: 'Mountain', mean: '阻、硬、慢、冷', kw: '阻、硬、慢、冷', core: '就挡在那儿，绕不过去。' },
    { deck: 'lenormand', i: 'l22', n: 22, name: '岔路', en: 'Crossroads', mean: '选择、多条、犹豫、分岔', kw: '选择、多条、犹豫、分岔', core: '不止一条路，得挑一条。' },
    { deck: 'lenormand', i: 'l23', n: 23, name: '老鼠', en: 'Mice', mean: '啃、损耗、焦虑、偷偷少', kw: '啃、损耗、焦虑、偷偷少', core: '不是一次砸掉，是一点点啃走。' },
    { deck: 'lenormand', i: 'l24', n: 24, name: '心', en: 'Heart', mean: '爱、情、暖、心动', kw: '爱、情、暖、心动', core: '感情本身，不绕。' },
    { deck: 'lenormand', i: 'l25', n: 25, name: '戒指', en: 'Ring', mean: '约、承诺、连、循环', kw: '约、承诺、连、循环', core: '套上去的那一圈，会转回来。' },
    { deck: 'lenormand', i: 'l26', n: 26, name: '书', en: 'Book', mean: '未知、藏着、学问、内情', kw: '未知、藏着、学问、内情', core: '还没翻开的那一本。' },
    { deck: 'lenormand', i: 'l27', n: 27, name: '信', en: 'Letter', mean: '文字、消息、纸面、屏幕', kw: '文字、消息、纸面、屏幕', core: '递到手上的那一张。' },
    { deck: 'lenormand', i: 'l28', n: 28, name: '男人', en: 'Gentleman', mean: '男方本人、故事里的那一位', kw: '男方本人、故事里的那一位', core: '指人，不指事。' },
    { deck: 'lenormand', i: 'l29', n: 29, name: '女人', en: 'Lady', mean: '女方本人、故事里的那一位', kw: '女方本人、故事里的那一位', core: '指人，不指事。' },
    { deck: 'lenormand', i: 'l30', n: 30, name: '百合', en: 'Lily', mean: '成熟、平静、身体、长辈、冬', kw: '成熟、平静、身体、长辈、冬', core: '沉下来之后还剩的那份。' },
    { deck: 'lenormand', i: 'l31', n: 31, name: '太阳', en: 'Sun', mean: '亮、旺、成功、公开', kw: '亮、旺、成功、公开', core: '全照亮，没什么可藏。' },
    { deck: 'lenormand', i: 'l32', n: 32, name: '月亮', en: 'Moon', mean: '情绪、名分、直觉、夜、梦', kw: '情绪、名分、直觉、夜、梦', core: '夜里的那一面，和被看见的名字。' },
    { deck: 'lenormand', i: 'l33', n: 33, name: '钥匙', en: 'Key', mean: '定了、解法、重要、必至', kw: '定了、解法、重要、必至', core: '该开的锁开了，没有回头。' },
    { deck: 'lenormand', i: 'l34', n: 34, name: '鱼', en: 'Fish', mean: '钱、流动、多、深', kw: '钱、流动、多、深', core: '在流动的资源里游。' },
    { deck: 'lenormand', i: 'l35', n: 35, name: '锚', en: 'Anchor', mean: '定、稳、久、抓住', kw: '定、稳、久、抓住', core: '落下去了，不飘了。' },
    { deck: 'lenormand', i: 'l36', n: 36, name: '十字架', en: 'Cross', mean: '负担、命定、痛、终结', kw: '负担、命定、痛、终结', core: '背着走的那一块分量。' },
    { deck: 'lenormand', i: 'l37', n: 37, name: '灵性', en: 'Spirit', mean: '看不见的、直觉、念着、祖先', kw: '看不见的、直觉、念着、祖先', core: '有一样东西在看不见的地方起着作用。' },
    { deck: 'lenormand', i: 'l38', n: 38, name: '香炉', en: 'Incense Burner', mean: '祈愿、净化、念想、把话说给看不见的人听', kw: '祈愿、净化、念想、把话说给看不见的人听', core: '把心意点着，让它慢慢烧上去。' },
    { deck: 'lenormand', i: 'l39', n: 39, name: '床', en: 'Bed', mean: '亲密、睡、养、两人关起门来', kw: '亲密、睡、养、两人关起门来', core: '关起门来的那一块地方。' },
    { deck: 'lenormand', i: 'l40', n: 40, name: '市场', en: 'Market', mean: '人多、公开、买卖、热闹', kw: '人多、公开、买卖、热闹', core: '人多嘴杂、什么都在摆上台面的地方。' },
  ];

  var TAROT = [
    /* —— 大阿尔克那 —— */
    { deck: 'tarot', i: 't00', n: 0, name: '愚人', en: 'The Fool', mean: '新开始、说走就走、不设防、没计划', kw: '新开始、说走就走、不设防、没计划', core: '还没看清路就先迈出去，好坏都不在预期里。', rvKw: '莽撞、不敢动、漏算风险、临时变卦', rv: '要么莽撞，要么干脆不敢迈；说好的事也会临时变卦。' },
    { deck: 'tarot', i: 't01', n: 1, name: '魔术师', en: 'The Magician', mean: '会来事、手上有牌、主动开口、能推进', kw: '会来事、手上有牌、主动开口、能推进', core: '手边的东西够用，就看谁先动手把它拼起来。', rvKw: '耍滑、话过头、能力没使出来、拖', rv: '话说过头了，手上其实没使上劲，还往后拖。' },
    { deck: 'tarot', i: 't02', n: 2, name: '女祭司', en: 'The High Priestess', mean: '知道但不说、安静、直觉、藏着话', kw: '知道但不说、安静、直觉、藏着话', core: '看得比谁都清，只是不打算现在开口。', rvKw: '憋不住、装作没看见、情绪内漏', rv: '装作没看见，可那点情绪已经漏出来了。' },
    { deck: 'tarot', i: 't03', n: 3, name: '皇后', en: 'The Empress', mean: '照顾、舒服、被养着、实在的好', kw: '照顾、舒服、被养着、实在的好', core: '把日子过软、把人喂饱，好意落在具体事情上。', rvKw: '付出失衡、管太多、只顾自己舒服', rv: '给得有点失衡：管得太多，或者只顾自己舒服。' },
    { deck: 'tarot', i: 't04', n: 4, name: '皇帝', en: 'The Emperor', mean: '定规矩、撑住、说了算、不肯低头', kw: '定规矩、撑住、说了算、不肯低头', core: '用规则和立场把局面顶住，情绪不外露。', rvKw: '硬撑、控制、面子压人、不肯认错', rv: '硬撑着那个位置，脸面压下来，认错的话说不出口。' },
    { deck: 'tarot', i: 't05', n: 5, name: '教皇', en: 'The Hierophant', mean: '讲规矩、认传统、愿意带、摆到台面上', kw: '讲规矩、认传统、愿意带、摆到台面上', core: '按大家都认的那套来，把私人感情放进公共秩序里。', rvKw: '嘴上道理、被规矩卡住、说教', rv: '在讲道理，被「应该」卡住；这轮的话听着像说教。' },
    { deck: 'tarot', i: 't06', n: 6, name: '恋人', en: 'The Lovers', mean: '相互选、心动、对味、摆在眼前的选择', kw: '相互选、心动、对味、摆在眼前的选择', core: '两边互相看得上，但要落一个选择。', rvKw: '犹豫、偏好不同、口头答应、把选择拖着', rv: '心里是动的，却把那个选择拖着；口头答应的先别当真。' },
    { deck: 'tarot', i: 't07', n: 7, name: '战车', en: 'The Chariot', mean: '往前推、要结果、压着情绪干活、快', kw: '往前推、要结果、压着情绪干活、快', core: '把几股不同的力拢在一个方向上硬推。', rvKw: '冲过头、方向乱、半路撤、力不从心', rv: '冲出去了，方向有点乱，劲使到一半就泄。' },
    { deck: 'tarot', i: 't08', n: 8, name: '力量', en: 'Strength', mean: '稳着来、耐性、以柔克刚、撑得住', kw: '稳着来、耐性、以柔克刚、撑得住', core: '不是硬压，是能一直待在这个局面里不崩。', rvKw: '撑不住、忍到翻、使蛮力、心虚', rv: '忍得吃力，再压一下就要翻；底子里有点心虚。' },
    { deck: 'tarot', i: 't09', n: 9, name: '隐士', en: 'The Hermit', mean: '一个人待、往里看、不解释、要静', kw: '一个人待、往里看、不解释、要静', core: '退出人群去看自己的东西。', rvKw: '孤立、钻牛角、把自己关过头', rv: '把自己关太久了，钻在牛角尖里，这时候敲门未必进得去。' },
    { deck: 'tarot', i: 't10', n: 10, name: '命运之轮', en: 'Wheel of Fortune', mean: '转到下一格、外力推着变、循环、时机', kw: '转到下一格、外力推着变、循环、时机', core: '事情不由人，节点到了就转。', rvKw: '卡住、错过、反复、不想变', rv: '卡着没转过来，像错过了一个节点，也不太肯变。' },
    { deck: 'tarot', i: 't11', n: 11, name: '正义', en: 'Justice', mean: '讲对等、算清、公事公办、不偏', kw: '讲对等、算清、公事公办、不偏', core: '按分量给，不讲情面。', rvKw: '失衡、算旧账、偏心、不敢裁', rv: '在算旧账，秤有点偏；这一刀迟迟不敢下。' },
    { deck: 'tarot', i: 't12', n: 12, name: '倒吊人', en: 'The Hanged Man', mean: '停一停、换个角度看、不挣、等', kw: '停一停、换个角度看、不挣、等', core: '主动停住，用另一个姿势看同一件事。', rvKw: '白等、僵住、不肯换法、憋着不动', rv: '挂着不动，憋着也不肯换个姿势看这件事。' },
    { deck: 'tarot', i: 't13', n: 13, name: '死神', en: 'Death', mean: '一截结束、翻篇、断干净、不可回退', kw: '一截结束、翻篇、断干净、不可回退', core: '一段到此为止，新的从空出来的地方长。', rvKw: '拖着不断、不敢收、旧事复燃', rv: '没断干净，旧事又冒头了；该收的那一段还收不了。' },
    { deck: 'tarot', i: 't14', n: 14, name: '节制', en: 'Temperance', mean: '调和、慢慢加、不过头、会拿捏', kw: '调和、慢慢加、不过头、会拿捏', core: '两边掺着来，找到刚好的比例。', rvKw: '失衡、忽冷忽热、加太多、没分寸', rv: '这轮忽冷忽热，分寸没拿准——热的时候过了量。' },
    { deck: 'tarot', i: 't15', n: 15, name: '恶魔', en: 'The Devil', mean: '放不下、被牵着、欲望、明知不该还做', kw: '放不下、被牵着、欲望、明知不该还做', core: '自己愿意被套住的那部分最牢。', rvKw: '松一点、看清钩子在哪、想走、戒一半', rv: '看见那个钩子了，想松一点，可只戒了一半。' },
    { deck: 'tarot', i: 't16', n: 16, name: '塔', en: 'The Tower', mean: '突然塌、话摊开、藏不住、当场变', kw: '突然塌、话摊开、藏不住、当场变', core: '撑不住的那根柱子当场断。', rvKw: '拖着才崩、内伤、不拆但裂、勉强撑住', rv: '撑着没塌，里面已经裂了；这轮的话会更硬更直。' },
    { deck: 'tarot', i: 't17', n: 17, name: '星星', en: 'The Star', mean: '有盼头、软下来、愿意信一点、距离美', kw: '有盼头、软下来、愿意信一点、距离美', core: '局面没立刻变好，但人愿意再看一眼。', rvKw: '不敢期待、灰、失望、把话收回去', rv: '不太敢期待了，话说到一半收回去，人有点灰。' },
    { deck: 'tarot', i: 't18', n: 18, name: '月亮', en: 'The Moon', mean: '看不清、疑心、梦里的事、话有第二层', kw: '看不清、疑心、梦里的事、话有第二层', core: '光不够，看见的都是影子——但影子也是什么东西留下的。', rvKw: '东西浮上来、疑心落地、最怕的那件过去', rv: '心里那件没说的正在浮上来；最怕的那件，其实快过去了。' },
    { deck: 'tarot', i: 't19', n: 19, name: '太阳', en: 'The Sun', mean: '亮堂、直说、高兴、没藏事', kw: '亮堂、直说、高兴、没藏事', core: '一切都看得见，没什么需要绕。', rvKw: '高兴不起来、话打折扣、晒得累', rv: '这轮亮不起来，话说得打折扣，人也有点乏。' },
    { deck: 'tarot', i: 't20', n: 20, name: '审判', en: 'Judgement', mean: '重新算一次、醒过来、旧事定论、该交代', kw: '重新算一次、醒过来、旧事定论、该交代', core: '到点了，把旧账摊开来定一个论。', rvKw: '不敢面对、拖着不结、反复不判', rv: '反复在判却不下结论，旧账拖着不结。' },
    { deck: 'tarot', i: 't21', n: 21, name: '世界', en: 'The World', mean: '圆满、成一局、闭环、到位置', kw: '圆满、成一局、闭环、到位置', core: '这一圈走完了，东西都落到位。', rvKw: '差一步、没收尾、原地循环', rv: '还差一步没走完，事情在原地绕圈。' },

    /* —— 权杖 · 火 —— */
    { deck: 'tarot', i: 'wA', name: '权杖首牌', en: 'Ace of Wands', mean: '一股劲起来了、新冲动、想动', kw: '一股劲起来了、新冲动、想动', core: '火种刚点着，劲头是全新的。', rvKw: '点不着、三分钟热、延后', rv: '这股劲点不着，三分钟热度，或者干脆往后推了' },
    { deck: 'tarot', i: 'w2', name: '权杖二', en: 'Two of Wands', mean: '拿着图在选、站稳再走', kw: '拿着图在选、站稳再走', core: '已成的握在手里，下一步在心里盘。', rvKw: '不敢定、守着不动、临时改主', rv: '不敢定，守着自己那一格不动，主意又临时改了' },
    { deck: 'tarot', i: 'w3', name: '权杖三', en: 'Three of Wands', mean: '已经动身、等回音、看远处', kw: '已经动身、等回音、看远处', core: '船已放出去，就等远处的回音。', rvKw: '落空、等不到、方向错', rv: '放出去的话没等来回音，方向可能一开始就偏' },
    { deck: 'tarot', i: 'w4', name: '权杖四', en: 'Four of Wands', mean: '稳、庆一下、有个家样', kw: '稳、庆一下、有个家样', core: '到站了，先把这份安稳庆祝掉。', rvKw: '不稳、庆祝不成、临时变动', rv: '松快劲没稳住，事情临时变了一趟' },
    { deck: 'tarot', i: 'w5', name: '权杖五', en: 'Five of Wands', mean: '争、各说各、较劲', kw: '争、各说各、较劲', core: '一场谁也不服谁的乱战，未必有赢家。', rvKw: '不想吵、撤出、表面和气', rv: '不想吵了，表面和气，心里已经撤出这场' },
    { deck: 'tarot', i: 'w6', name: '权杖六', en: 'Six of Wands', mean: '被看见、赢了、公开', kw: '被看见、赢了、公开', core: '打了胜仗回来，正被众人看见。', rvKw: '掉链、不被认、得意过头', rv: '这轮没被看见，或者得意过了头，落了空' },
    { deck: 'tarot', i: 'w7', name: '权杖七', en: 'Seven of Wands', mean: '守住、顶着、不肯让位', kw: '守住、顶着、不肯让位', core: '站位占得高，守住就赢一半。', rvKw: '守不住、疲、放弃阵地', rv: '挡得累了，那块地方快守不住' },
    { deck: 'tarot', i: 'w8', name: '权杖八', en: 'Eight of Wands', mean: '快、连着来、消息不断', kw: '快、连着来、消息不断', core: '事情忽然快起来，消息一根接一根飞。', rvKw: '卡住、延迟、断线', rv: '卡住了，消息延迟或者断线' },
    { deck: 'tarot', i: 'w9', name: '权杖九', en: 'Nine of Wands', mean: '撑、带着伤守、警觉', kw: '撑、带着伤守、警觉', core: '伤没好利索，人还站着守。', rvKw: '崩、不想守、疑心过头', rv: '戒心过了头，带着伤也不想再守' },
    { deck: 'tarot', i: 'w10', name: '权杖十', en: 'Ten of Wands', mean: '背太多、压着走、不肯放', kw: '背太多、压着走、不肯放', core: '担子全自己揽的，压弯了也不放。', rvKw: '放下、超载、推掉责任', rv: '身上压得太满，这轮想撂下一点' },
    { deck: 'tarot', i: 'wp', name: '权杖侍者', en: 'Page of Wands', mean: '小消息、新苗头、试探', kw: '小消息、新苗头、试探', core: '新火苗乱蹿，见什么都想试一把。', rvKw: '消息不到、幼稚、忽冷', rv: '那点试探忽冷忽热，话发出去又缩回来' },
    { deck: 'tarot', i: 'wk', name: '权杖骑士', en: 'Knight of Wands', mean: '冲过来、行动派、热得快', kw: '冲过来、行动派、热得快', core: '热劲一上头就冲，先动再想。', rvKw: '迟到、过头、忽来忽去', rv: '来得急去得也快，这回迟到，或者冲过了头' },
    { deck: 'tarot', i: 'wq', name: '权杖王后', en: 'Queen of Wands', mean: '热络、有魅力、会带气氛', kw: '热络、有魅力、会带气氛', core: '自带热乎气，走到哪点亮到哪。', rvKw: '善妒、冷、掌控过头', rv: '这轮冷了，或者控制欲上来——热情变成压' },
    { deck: 'tarot', i: 'wki', name: '权杖国王', en: 'King of Wands', mean: '说了算、给方向、不外露', kw: '说了算、给方向、不外露', core: '方向TA说了算，火收在炉膛里慢慢烧。', rvKw: '独断、失责、硬', rv: '独断起来，规矩压下来，软话一句没有' },

    /* —— 圣杯 · 水 —— */
    { deck: 'tarot', i: 'cA', name: '圣杯首牌', en: 'Ace of Cups', mean: '情感冒头、心动、愿意给', kw: '情感冒头、心动、愿意给', core: '心里那杯满了，头一回愿意递出去。', rvKw: '堵住、给不出、空', rv: '情绪堵着，递不出来，杯子是空的' },
    { deck: 'tarot', i: 'c2', name: '圣杯二', en: 'Two of Cups', mean: '两个人对上、互相递、约定', kw: '两个人对上、互相递、约定', core: '两颗心对上号，杯子互相递。', rvKw: '不同步、单方、口头算数', rv: '两边没踩在一个点上：一头在给，一头只是嘴上说' },
    { deck: 'tarot', i: 'c3', name: '圣杯三', en: 'Three of Cups', mean: '聚会、开心、有人在旁边', kw: '聚会、开心、有人在旁边', core: '几个人碰杯，好消息在场子里传。', rvKw: '热闹但空、玩过头', rv: '热闹归热闹，杯里其实空，玩得有点过' },
    { deck: 'tarot', i: 'c4', name: '圣杯四', en: 'Four of Cups', mean: '不满意、眼前的不看、闷', kw: '不满意、眼前的不看、闷', core: '递到眼前的也不接，人闷着。', rvKw: '想通、接住递来的', rv: '这轮转过来了，肯接住递到眼前的那一杯' },
    { deck: 'tarot', i: 'c5', name: '圣杯五', en: 'Five of Cups', mean: '失落、盯着没了的那部分', kw: '失落、盯着没了的那部分', core: '盯着打翻的那几杯，没看见还立着的。', rvKw: '走出来、收住、认了', rv: '从那几杯里走出来了，肯认下没了的那些' },
    { deck: 'tarot', i: 'c6', name: '圣杯六', en: 'Six of Cups', mean: '旧人旧事、回忆、单纯', kw: '旧人旧事、回忆、单纯', core: '旧时光递来一朵花，接住的是回忆。', rvKw: '活在过去、不肯回头', rv: '浸在旧事里没出来，也还不肯回头' },
    { deck: 'tarot', i: 'c7', name: '圣杯七', en: 'Seven of Cups', mean: '选择多、想得多、不落地', kw: '选择多、想得多、不落地', core: '满天杯子都想要，没一个摸得着。', rvKw: '收拢、挑一个、清醒', rv: '把满天的杯子收回了一个，心里清了' },
    { deck: 'tarot', i: 'c8', name: '圣杯八', en: 'Eight of Cups', mean: '走了、主动退、去寻别的', kw: '走了、主动退、去寻别的', core: '杯子摆齐了，人转身去找缺的那一杯。', rvKw: '留下、回不来、犹豫', rv: '没走成，留在原地犹豫：回不来，也走不远' },
    { deck: 'tarot', i: 'c9', name: '圣杯九', en: 'Nine of Cups', mean: '满足、如愿、自己过得不错', kw: '满足、如愿、自己过得不错', core: '想要的都到手了，抱臂一乐。', rvKw: '不满足、表面得意', rv: '那副得意是端出来的，心里其实空着一块' },
    { deck: 'tarot', i: 'c10', name: '圣杯十', en: 'Ten of Cups', mean: '圆满、一家人、长期', kw: '圆满、一家人、长期', core: '彩虹底下一家人，情分落了地。', rvKw: '家里不合、理想破、差一点', rv: '想的长远那幅画裂了一角，还差一点才圆满' },
    { deck: 'tarot', i: 'cp', name: '圣杯侍者', en: 'Page of Cups', mean: '温柔的消息、示好、敏感', kw: '温柔的消息、示好、敏感', core: '杯里探出条鱼，好奇比胆子大。', rvKw: '含糊、幼稚情绪', rv: '那点软是含糊的，情绪还像小孩——递出来的东西说不清' },
    { deck: 'tarot', i: 'ck', name: '圣杯骑士', en: 'Knight of Cups', mean: '浪漫、来靠近、表白', kw: '浪漫、来靠近、表白', core: '骑着白马递杯来，浪漫摆在明处。', rvKw: '不来、夸张、情绪化', rv: '这次没真来，或者动作夸张，情绪大过内容' },
    { deck: 'tarot', i: 'cq', name: '圣杯王后', en: 'Queen of Cups', mean: '深情、照顾、直觉准', kw: '深情、照顾、直觉准', core: '心思全盛在杯里，看水就知道人。', rvKw: '依赖、冷战、情绪淹', rv: '软得往下沉，情绪漫出来，或者干脆冷下来' },
    { deck: 'tarot', i: 'cki', name: '圣杯国王', en: 'King of Cups', mean: '情绪稳、不外露、会疼人', kw: '情绪稳、不外露、会疼人', core: '浪头再大，手里的杯子端得稳。', rvKw: '压抑、拿情绪控人', rv: '把情绪压着不说，压久了像在拿情绪当筹码' },

    /* —— 宝剑 · 风 —— */
    { deck: 'tarot', i: 'sA', name: '宝剑首牌', en: 'Ace of Swords', mean: '想清楚了、一句话切开', kw: '想清楚了、一句话切开', core: '一剑劈开乱局，话有了定论。', rvKw: '想法乱、话伤、决定不了', rv: '还没想清就开口，话尖得有点伤人，决定也拿不定' },
    { deck: 'tarot', i: 's2', name: '宝剑二', en: 'Two of Swords', mean: '两难、僵持、先不动', kw: '两难、僵持、先不动', core: '眼蒙着剑横着，先不表态。', rvKw: '定了、摊牌、拖不下去', rv: '那点僵持撑到头了，这轮得摊牌' },
    { deck: 'tarot', i: 's3', name: '宝剑三', en: 'Three of Swords', mean: '伤心、被扎到、明白的痛', kw: '伤心、被扎到、明白的痛', core: '三把剑穿心，疼得明白。', rvKw: '恢复、不撕了、缓', rv: '在缓，那口气不撕了，正往回顺' },
    { deck: 'tarot', i: 's4', name: '宝剑四', en: 'Four of Swords', mean: '停、休息、退出静一静', kw: '停、休息、退出静一静', core: '从仗里撤下来，先躺着蓄力。', rvKw: '被迫回来、静不下', rv: '想歇却静不下来，又被赶回场里' },
    { deck: 'tarot', i: 's5', name: '宝剑五', en: 'Five of Swords', mean: '赢了但难看、争胜', kw: '赢了但难看、争胜', core: '仗是赢了，捡起来的全是输掉的东西。', rvKw: '认输、和解、觉得不值得', rv: '不争了：这场赢下来也不值，愿意收手' },
    { deck: 'tarot', i: 's6', name: '宝剑六', en: 'Six of Swords', mean: '离开去别处、过渡、慢慢好', kw: '离开去别处、过渡、慢慢好', core: '载着剑摆渡去对岸，闷但不翻船。', rvKw: '走不了、被困、旧地', rv: '想挪却挪不动，还困在原来的地方' },
    { deck: 'tarot', i: 's7', name: '宝剑七', en: 'Seven of Swords', mean: '藏着、不全说、绕路', kw: '藏着、不全说、绕路', core: '趁没人，抱着剑从营里溜了。', rvKw: '摊开、承认、被抓到', rv: '留的那一半藏不住了，这轮会摊开，或者被拆穿' },
    { deck: 'tarot', i: 's8', name: '宝剑八', en: 'Eight of Swords', mean: '被困、动不了、自己绑自己', kw: '被困、动不了、自己绑自己', core: '绑住人的是软绳，脚却一步没挪。', rvKw: '松绑、敢动、找到出口', rv: '那根软绳松了，开始敢动，出口看见了' },
    { deck: 'tarot', i: 's9', name: '宝剑九', en: 'Nine of Swords', mean: '夜里难受、焦虑、想太多', kw: '夜里难受、焦虑、想太多', core: '半夜惊坐起，身上的剑一把没落。', rvKw: '缓过来、说出来、天亮了', rv: '夜里憋着的那口说出来了，正在缓过来' },
    { deck: 'tarot', i: 's10', name: '宝剑十', en: 'Ten of Swords', mean: '到底了、最坏一幕、也见光', kw: '到底了、最坏一幕、也见光', core: '背后插满了剑，天边也亮了。', rvKw: '撑回来、复原', rv: '从最坏那一幕里往回撑，正在复原' },
    { deck: 'tarot', i: 'sp', name: '宝剑侍者', en: 'Page of Swords', mean: '新想法、警觉、直白的话', kw: '新想法、警觉、直白的话', core: '举着剑四处打听，消息跑得比人快。', rvKw: '话冲、消息不实', rv: '开口就是冲话，传过来的消息也不一定准' },
    { deck: 'tarot', i: 'sk', name: '宝剑骑士', en: 'Knight of Swords', mean: '快、直接、冲', kw: '快、直接、冲', core: '剑比话先到，冲得没留神。', rvKw: '停、过头、迟到', rv: '那阵冲劲停了，或者冲过了头才想起来' },
    { deck: 'tarot', i: 'sq', name: '宝剑王后', en: 'Queen of Swords', mean: '清醒、有边界、看得穿', kw: '清醒、有边界、看得穿', core: '眼泪擦干了才举剑，看得太穿所以冷。', rvKw: '刻薄、冷处理', rv: '看得太清，话说得刻薄，这轮冷处理' },
    { deck: 'tarot', i: 'ski', name: '宝剑国王', en: 'King of Swords', mean: '讲理、判断、不感情用事', kw: '讲理、判断、不感情用事', core: '剑举在头顶当断，道理面前不讲情。', rvKw: '冷酷、拿道理压人', rv: '拿道理压人，情绪全收着，有点冷' },

    /* —— 钱币 · 土 —— */
    { deck: 'tarot', i: 'pA', name: '钱币首牌', en: 'Ace of Pentacles', mean: '实际的东西落地、机会', kw: '实际的东西落地、机会', core: '一枚金币从手里递出，实在的落地了。', rvKw: '机会没接住、空谈', rv: '那个机会没接住，说的多过做的' },
    { deck: 'tarot', i: 'p2', name: '钱币二', en: 'Two of Pentacles', mean: '两头顾、灵活、接得住', kw: '两头顾、灵活、接得住', core: '两枚币抛着接，脚下浪大也接得住。', rvKw: '失衡、掉一手、顾不过来', rv: '两头顾不过来，掉了一手，节奏乱了' },
    { deck: 'tarot', i: 'p3', name: '钱币三', en: 'Three of Pentacles', mean: '合作、手艺、搭台', kw: '合作、手艺、搭台', core: '三双手搭同一座楼，各干各的活。', rvKw: '不配合、返工、各干各', rv: '配合不上，事情返工，各干各的' },
    { deck: 'tarot', i: 'p4', name: '钱币四', en: 'Four of Pentacles', mean: '守着、不肯给、攒', kw: '守着、不肯给、攒', core: '币搂在怀里，脚下还踩着一枚。', rvKw: '松手、花、守不住', rv: '这轮松了手：花出去，或者守不住了' },
    { deck: 'tarot', i: 'p5', name: '钱币五', en: 'Five of Pentacles', mean: '缺、冷、被关在外面', kw: '缺、冷、被关在外面', core: '雪里走过庙门口，谁也没抬头。', rvKw: '缓过来、有人开门', rv: '那个缺口缓过来了，有人开了门' },
    { deck: 'tarot', i: 'p6', name: '钱币六', en: 'Six of Pentacles', mean: '给和收、不对等、帮忙', kw: '给和收、不对等、帮忙', core: '手里一杆秤，给多给少心里有数。', rvKw: '还清、拒收、失衡', rv: '把账还清了，或者不肯再伸手接' },
    { deck: 'tarot', i: 'p7', name: '钱币七', en: 'Seven of Pentacles', mean: '等收成、耐心、盘算值不值', kw: '等收成、耐心、盘算值不值', core: '果子挂满枝头，停下盘算值不值。', rvKw: '白种、急着收、撤', rv: '等不及了，急着收——甚至想撤' },
    { deck: 'tarot', i: 'p8', name: '钱币八', en: 'Eight of Pentacles', mean: '埋头做、练、日常', kw: '埋头做、练、日常', core: '一锤一锤刻同一样东西，手艺在长。', rvKw: '敷衍、停手、急躁', rv: '手上那点活敷衍着做，坐不住' },
    { deck: 'tarot', i: 'p9', name: '钱币九', en: 'Nine of Pentacles', mean: '自足、过得好、一个人也满', kw: '自足、过得好、一个人也满', core: '园子丰收，连鸟都啄不着果。', rvKw: '虚、不满足', rv: '那份自足是撑出来的，心里有点空' },
    { deck: 'tarot', i: 'p10', name: '钱币十', en: 'Ten of Pentacles', mean: '家业、长期、结构', kw: '家业、长期、结构', core: '拱门底下三代同坐，家底成了。', rvKw: '家事乱、根基裂', rv: '家底有点乱，根基那一层在裂' },
    { deck: 'tarot', i: 'pp', name: '钱币侍者', en: 'Page of Pentacles', mean: '实在的小消息、开始学', kw: '实在的小消息、开始学', core: '金币捧在眼前端详，学得认真。', rvKw: '消息慢、不落地', rv: '那个小东西递得很慢，迟迟不落地' },
    { deck: 'tarot', i: 'pk', name: '钱币骑士', en: 'Knight of Pentacles', mean: '稳慢、按时候到、可靠', kw: '稳慢、按时候到、可靠', core: '骑着慢马驮着币，一步不错地到。', rvKw: '迟到、卡、不肯走', rv: '这回迟到或者卡住了，干脆不肯往前挪' },
    { deck: 'tarot', i: 'pq', name: '钱币王后', en: 'Queen of Pentacles', mean: '会照顾、务实、身体感', kw: '会照顾、务实、身体感', core: '园里的玫瑰是打理出来的，日子过得实。', rvKw: '顾不上、拿物质管人', rv: '顾不上照顾了，或者拿吃穿用度来管人' },
    { deck: 'tarot', i: 'pki', name: '钱币国王', en: 'King of Pentacles', mean: '稳、有资源、给保障', kw: '稳、有资源、给保障', core: '坐在葡萄架下，稳稳当全城的底。', rvKw: '只谈条件、硬', rv: '这轮只谈条件，话说得硬' },
  ];

  XZ.DECKS = [
    { id: 'tarot', name: '塔罗', sub: '七十八张 · 分正逆' },
    { id: 'lenormand', name: '雷诺曼', sub: '四十张 · 不分正逆' }
  ];
  XZ.DIVINE = { tarot: TAROT, lenormand: LENORMAND };

  XZ.deckName = function (id) {
    var d = XZ.DECKS.filter(function (x) { return x.id === id; })[0];
    return d ? d.name : '占卜';
  };

  /* 按 deck + 牌号反查牌；历史记录与牌意册都凭这一口把牌意现算出来。 */
  XZ.divineCardOf = function (deck, i) {
    var pile = XZ.DIVINE[deck || 'tarot'] || TAROT;
    for (var k = 0; k < pile.length; k++) if (pile[k].i === i) return pile[k];
    return null;
  };

  /* 统一牌意出口：rev=true 取逆位那一面；雷诺曼没有正逆，恒取自己那一栏。 */
  XZ.divineMeaning = function (c, rev) {
    if (!c) return { kw: '', text: '', rev: false };
    if (c.deck === 'tarot' && rev) {
      return { kw: c.rvKw || c.mean, text: c.rv || c.core || c.mean, rev: true };
    }
    return { kw: c.kw || c.mean, text: c.core || c.mean, rev: false };
  };

  /* 抽到的那张带一份副本＋朝向，不往牌库原件上写（牌库是只读表）。 */
  function withU(c) {
    var out = {}, k;
    for (k in c) if (Object.prototype.hasOwnProperty.call(c, k)) out[k] = c[k];
    out.u = Math.random() < 0.5;
    return out;
  }

  XZ.drawDivine = function (deck) {
    var pile = XZ.DIVINE[deck] || TAROT;
    var c = pile[Math.floor(Math.random() * pile.length)];
    return c.deck === 'tarot' ? withU(c) : c;
  };

  /* 一次抽 1~3 张（2026-11-20 用户口径「可以抽1~3张牌」）：同一手牌里不重复，
     逐张从剩下的牌堆里抽——不是连抽三次再剔重，那样张数会不足。
     塔罗当场定正逆（u=true 逆位），雷诺曼不带这一格。 */
  XZ.drawDivineN = function (deck, n) {
    var pile = (XZ.DIVINE[deck] || TAROT).slice();
    var k = Math.max(1, Math.min(3, parseInt(n, 10) || 1));
    var out = [];
    while (out.length < k && pile.length) {
      var c = pile.splice(Math.floor(Math.random() * pile.length), 1)[0];
      out.push(c.deck === 'tarot' ? withU(c) : c);
    }
    return out;
  };
})();
