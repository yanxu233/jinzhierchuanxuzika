/* 商场独立页（#/shop）：整页挑选、详情、我的商品与礼物柜。
   商品逻辑只在 js/gift-panel.js 一份，这里负责页面骨架与返回。 */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  XZ.ViewShop = {
    mount: function (root) {
      var name = XZ.contactName();
      root.innerHTML =
        '<div class="view shop-page">' +
        '<header class="topbar">' +
        '<button class="tb" data-go="home" aria-label="返回聊天">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">商场</span>' +
        '<div class="tb-acts"><span class="tb-txt">' + XZ.esc(name) + '</span></div>' +
        '</header>' +
        '<div class="shop-context">' +
        '<span class="shop-context-ava">' + XZ.faceHTML(XZ.contactId()) + '</span>' +
        '<span class="shop-context-copy"><b>挑一件</b>' +
        '<small>送给 ' + XZ.esc(name) + '，或自己留着 · 余额 ' + XZ.rpFen(XZ.rpWallet(XZ.contactId()).my) + '</small></span>' +
        '</div>' +
        '<div class="shop-scroll vbody"><div class="gift-panel shop-panel" id="giftPanel"></div></div>' +
        '</div>';
      var back = root.querySelector('[data-go]');
      if (back) back.addEventListener('click', function () { XZ.back('home'); });
      var panel = root.querySelector('#giftPanel');
      var saved = XZ._giftPageState;
      XZ._giftPageState = null;
      var ctl = XZ.GiftPanel.create(panel, {
        page: true,
        close: function () { XZ.back('home'); },
        reveal: function () { panel.hidden = false; },
        nav: function () {},
        bottom: function () {},
        /* 买下（自己留着 / 批量买入）就在这一页，纸卡上的余额要跟着走 */
        refreshContext: function () {
          var el = root.querySelector('.shop-context-copy small');
          if (el) el.textContent = '送给 ' + name + '，或自己留着 · 余额 ' + XZ.rpFen(XZ.rpWallet(XZ.contactId()).my);
        }
      });
      if (saved) ctl.restore(saved); else ctl.open();
      return function () {
        ctl.destroy();
        if (panel.parentNode) panel.parentNode.removeChild(panel);
      };
    }
  };
})();
