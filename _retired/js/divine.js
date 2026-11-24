/* 占卜 · 22 张大阿尔克那
   只给「牌名 + 一句意思」，不写长释义：抽到就是抽到，不用读一段解释。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  XZ.DIVINE = [
    { n: 0, name: '愚者', en: 'The Fool', mean: '先走一步，路会自己出现。' },
    { n: 1, name: '魔术师', en: 'The Magician', mean: '你手上的东西已经够了。' },
    { n: 2, name: '女祭司', en: 'The High Priestess', mean: '别急着问，答案在安静里。' },
    { n: 3, name: '皇后', en: 'The Empress', mean: '把照顾分一点给自己。' },
    { n: 4, name: '皇帝', en: 'The Emperor', mean: '先立一条规矩，事情就稳了。' },
    { n: 5, name: '教皇', en: 'The Hierophant', mean: '照老办法做，这次是对的。' },
    { n: 6, name: '恋人', en: 'The Lovers', mean: '心里已经选好了，只是还没承认。' },
    { n: 7, name: '战车', en: 'The Chariot', mean: '想清楚方向，再用力。' },
    { n: 8, name: '力量', en: 'Strength', mean: '不是压住它，是慢慢安抚它。' },
    { n: 9, name: '隐者', en: 'The Hermit', mean: '一个人待一会儿，不是逃避。' },
    { n: 10, name: '命运之轮', en: 'Wheel of Fortune', mean: '时候到了，它会自己转。' },
    { n: 11, name: '正义', en: 'Justice', mean: '把秤摆平，别替谁找理由。' },
    { n: 12, name: '倒吊人', en: 'The Hanged Man', mean: '换个方向看，事情就变了。' },
    { n: 13, name: '死神', en: 'Death', mean: '有一样东西该结束了。' },
    { n: 14, name: '节制', en: 'Temperance', mean: '少一点，反而刚好。' },
    { n: 15, name: '恶魔', en: 'The Devil', mean: '你被什么绑住了，先看清绳子。' },
    { n: 16, name: '塔', en: 'The Tower', mean: '塌的是假的，剩下的才是真的。' },
    { n: 17, name: '星星', en: 'The Star', mean: '还没有结果，但方向是对的。' },
    { n: 18, name: '月亮', en: 'The Moon', mean: '现在看到的不全是真的。' },
    { n: 19, name: '太阳', en: 'The Sun', mean: '可以放心高兴一会儿。' },
    { n: 20, name: '审判', en: 'Judgement', mean: '该回应的，别装作没听见。' },
    { n: 21, name: '世界', en: 'The World', mean: '这一段走完了，收好它。' }
  ];
  XZ.drawDivine = function () {
    return XZ.DIVINE[Math.floor(Math.random() * XZ.DIVINE.length)];
  };
})();
