/* 商场独立页（#/shop）：整页挑选、详情、我的商品与礼物柜。
   商品逻辑只在 js/gift-panel.js 一份，这里负责页面骨架与返回。 */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  /* 页头一行「偏好」轻提示：把心愿册与送过记录合成一句可读的话，点一下直达那件货。
     只读已有账，不落新存档；心愿册没写时退回送过最多的那件。 */
  function shopPrefOf(cid) {
    var wish = XZ.wishListOf ? XZ.wishListOf(cid).filter(function (e) { return !e.doneAt; }) : [];
    if (wish.length) return { text: '心愿册里记着 ' + wish[0].name, key: wish[0].gid || wish[0].name };
    var hist = XZ.giftsOf ? XZ.giftsOf(cid) : [], tally = {}, best = null, bestN = 0;
    hist.forEach(function (e) {
      if (!e || e.side !== 'out' || !e.name) return;
      var k = String(e.name).trim(), n = (tally[k] = (tally[k] || 0) + 1);
      if (n > bestN) { bestN = n; best = k; }
    });
    if (best) return { text: '送过最多 ' + best + ' · ' + bestN + ' 次', key: best };
    return null;
  }

  XZ.ViewShop = {
    mount: function (root) {
      var name = XZ.contactName();
      var pref = shopPrefOf(XZ.contactId());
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
        (pref ? '<button type="button" class="shop-pref" data-shoppref="1"><span>' +
          XZ.esc(pref.text) + '</span><em>去看看 ›</em></button>' : '') +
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
      var prefBtn = root.querySelector('.shop-pref');
      if (prefBtn && pref) prefBtn.addEventListener('click', function () { ctl.jump(pref.key); });
      if (saved) ctl.restore(saved); else ctl.open();
      return function () {
        ctl.destroy();
        if (panel.parentNode) panel.parentNode.removeChild(panel);
      };
    }
  };
})();
