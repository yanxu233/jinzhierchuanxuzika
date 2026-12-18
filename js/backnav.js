/* 序字卡 · 安卓返回键（2026-11-26）
   ------------------------------------------------------------
   Capacitor 7 的核心不接管返回键：壳里按实体返回／从屏幕边缘侧滑，
   直接落到 Activity.onBackPressed → finish，用户看到的就是「一退应用没了」。
   网页这边的层栈（app.js 的 layerStack）与路由返回（XZ.back）早就在，
   只是没人去拨它。这一枚补上网页侧：

     · window.__xzBack        撤一层，撤得动回 true；
     · window.__xzBackHome    已经在本机桌面根上，给一句「再按一次」提示；
     · window.XZBack.setCanBack(bool)  告诉原生现在还有没有层可撤。

   原生那一半（XzBackNav.java）拿到 canBack 后：有层就调 __xzBack；
   没层第一下只提醒，两秒内再按一下 moveTaskToBack 缩后台，全程不 finish。
   ⚠ 浏览器里 window.XZBack 不存在，这两枚钩子挂着也无人调用，页面照旧。
   ------------------------------------------------------------ */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var queued = false, lastCan = null, navWatch = null;

  /* 从最上面那一层往下排：撤的就是屏幕上最后出现的那样。
     出题面板不走 layerStack（就地面板，单独一个 hidden 节点），补在栈后面。 */
  function step() {
    var top = XZ.topLayer && XZ.topLayer();
    if (top && typeof top.close === 'function') return top.close;
    /* 问卷设计面板也是就地面板（#surveyPanel，铺满视口），但它比出题面板更上层：
       先认它。⚠ 漏了这一条，系统返回会把「问卷还开着」当成已到聊天桌面——
       第一下只提示、第二下把应用缩后台，读起来就是「点开问卷回不去」
       （2026-12-08 用户报）。 */
    var sp = document.querySelector('#surveyPanel');
    if (sp && !sp.hidden && XZ.Survey && typeof XZ.Survey.close === 'function') return XZ.Survey.close;
    var p = document.querySelector('#askPanel');
    if (p && !p.hidden && XZ.Ask && typeof XZ.Ask.close === 'function') return XZ.Ask.close;
    /* 页内层（2026-11-28）：组详情这类「视图内 state」不是路由也不在 layerStack，
       但按返回也该先退它——当前视图可挂 XZ.backIntercept()（有层返回撤层函数、
       没层返回 null），排在路由之前，出去之前先把页内层收干净。 */
    if (XZ.backIntercept) {
      var inner = XZ.backIntercept();
      if (inner) return inner;
    }
    var page = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    if (page && page !== 'home' && page !== 'chuanxun') {
      /* 子页知道自己该退到哪儿（#/watch/contact → 监视，不是聊天）：
         问 app.js 要兜底页名，别一律退 home——从监视点进某一位再按返回，
         落到聊天页等于把整间旅馆丢了。 */
      var fb = (XZ.pageBackFallback ? XZ.pageBackFallback(page) : '') || 'home';
      return function () { XZ.back(fb); };
    }
    return null;
  }

  function report(force) {
    if (!window.XZBack || typeof window.XZBack.setCanBack !== 'function') return;
    var can = !!step();
    if (!force && can === lastCan) return;
    lastCan = can;
    try { window.XZBack.setCanBack(can); } catch (e) {}
  }

  function schedule() {
    if (!window.XZBack || queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; report(false); });
  }

  /* 浏览器/PWA 没有原生返回桥：不挂全页 MutationObserver，也不每帧空转。
     APK 的 Java 接口通常首帧前已注入；晚挂时由下面轮询补上。 */
  function armWatch() {
    if (navWatch || !window.XZBack) return;
    try {
      navWatch = new MutationObserver(schedule);
      navWatch.observe(document.documentElement, {
        attributes: true, childList: true, subtree: true,
        attributeFilter: ['hidden', 'class', 'data-apk-sb']
      });
    } catch (e) {}
  }
  armWatch();
  window.addEventListener('hashchange', schedule);
  window.addEventListener('popstate', schedule);
  document.addEventListener('xz:vp', schedule);

  /* 原生按下返回时走这里。撤完立刻重报一次，下一次按就知道该继续撤还是缩后台。 */
  XZ.nativeBack = function () {
    var s = step();
    if (!s) { report(true); return false; }
    try { s(); } catch (e) { return false; }
    schedule();
    report(true);
    return true;
  };
  window.__xzBack = XZ.nativeBack;
  window.__xzBackHome = function () {
    try { XZ.toast('再按一次回手机桌面'); return true; } catch (e) { return false; }
  };

  /* WebView 的 Java 接口有时比首帧晚挂：轮询几秒，挂上就报一次初值。 */
  var tries = 0;
  var timer = setInterval(function () {
    if (window.XZBack && typeof window.XZBack.setCanBack === 'function') {
      clearInterval(timer);
      armWatch();
      report(true);
    } else if (++tries > 50) {
      clearInterval(timer);
    }
  }, 100);
})();
