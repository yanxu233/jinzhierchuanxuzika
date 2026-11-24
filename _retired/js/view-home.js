/* 首页 · 柜台（满幅浮玻璃版）：标题居中，三个入口是浮起来的玻璃胶囊，
   下面一块浮起来的「今日一句」，最底一行小字。
   配图是用户自己上传的；没上传就不出现图片位。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var ITEMS = [
    { k: 'chuanxun', no: '01', name: '聊天', pic: 'chuanxun', sub: '说一句，等 TA 挑话回你' },
    { k: 'letter', no: '02', name: '写信', pic: 'letter', sub: '写一封，等回信' },
    { k: 'xinxun', no: '03', name: '牌桌', pic: 'xinxun', sub: '抽一张牌看看' }
  ];

  function picOf(key) {
    var p = XZ.pics ? XZ.pics() : {};
    return p[key] || '';
  }

  XZ.ViewHome = {
    mount: function (root) {
      var today = new Date().toDateString();
      if (!XZ.data.daily || XZ.data.daily.d !== today) {
        XZ.data.daily = { d: today, text: XZ.pick('main') || '' };
        XZ.save();
      }
      var cards = XZ.cardCount ? XZ.cardCount() : 0;

      var rows = ITEMS.map(function (it) {
        var p = picOf(it.pic);
        return '<a class="ent" href="#/' + it.k + '" data-k="' + it.k + '" data-no="' + it.no + '">' +
          '<span class="no">' + it.no + '<i class="dot" hidden></i></span>' +
          '<span class="nm">' + it.name + '</span>' +
          (p ? '<span class="pic" data-act="pic" data-pic="' + it.pic + '" style="background-image:url(' + p + ')"></span>' : '') +
          /* 「进入 →」只给主卡：副卡有一行说明就够了，
             两处都放会互相抢，层级反而糊掉。 */
          (it.sub ? '<span class="sub">' + it.sub + '</span>' : '') +
          (it.k === 'chuanxun' ? '<span class="go">进入 →</span>' : '') +
          '<span class="chev">›</span>' +
          '</a>';
      }).join('');

      root.innerHTML =
        '<div class="home">' +

        '<header class="home-hd">' +
        '<div class="brand">序字卡</div>' +
        '<p class="slogan">把话存在纸上，等它自己到</p>' +
        '</header>' +

        '<nav class="ent-list">' + rows + '</nav>' +

        '<div class="daily">' +
        '<span class="hd">今日一句</span>' +
        '<p>' + XZ.esc(XZ.data.daily.text || '') + '</p>' +
        '<span class="sig">— ' + XZ.esc(XZ.data.profile.name) + '</span>' +
        '<span class="wax daily-seal">藏</span>' +
        '</div>' +

        '<footer class="home-ft">' +
        '<button type="button" data-act="set">设置</button>' +
        '<button type="button" data-act="lib">字卡库</button>' +
        '<span class="cnt">' + cards + ' 条</span>' +
        '</footer>' +
        '</div>';

      function syncDots() {
        root.querySelectorAll('[data-k]').forEach(function (a) {
          var dot = a.querySelector('.dot');
          if (dot) dot.hidden = !XZ.unread(a.dataset.k);
        });
      }

      root.querySelector('[data-act="set"]').addEventListener('click', function () {
        if (XZ.openSettings) XZ.openSettings();
      });
      root.querySelector('[data-act="lib"]').addEventListener('click', function () {
        if (XZ.openCards) XZ.openCards();
      });
      root.querySelectorAll('[data-act="pic"]').forEach(function (el) {
        el.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          var k = el.dataset.pic;
          var name = k === 'chuanxun' ? '聊 天 的 图' : (k === 'letter' ? '写 信 的 图' : '牌 桌 的 图');
          XZ.openPicSheet(k, name, function () { XZ.go('home'); });
        });
      });

      document.addEventListener('xz:data', syncDots);
      syncDots();

      return function () { document.removeEventListener('xz:data', syncDots); };
    }
  };
})();
