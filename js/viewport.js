/* 序字卡 · 可视区（2026-11-24）：软键盘不许把聊天底栏顶出屏幕
   ------------------------------------------------------------
   红米 K80 APK（Android WebView）报「聊天底部栏被手机键盘遮挡」。
   病根：聊天底栏不在 fixed 层里，它是 .app → .stage → .view.cx 这条 flex 链
   末尾的 flex:0 0 auto 项；而 .app 的 100dvh 只认浏览器 UI，不认软键盘。
   APK 边到边（targetSdk 35）下 windowSoftInputMode=adjustResize 不一定缩
   布局视口——常常只缩 visualViewport。于是底栏照旧锚在物理屏底，
   键盘一盖就整排看不见；2026-11-22「点发送不收键盘」让它一直露不出来。

   口径（跟 --xzk-safe-top 那一套对称）：
     · 网页侧**只写一个变量** --xzk-kb，壳的高度全部吃它；别在各页另写
       env(safe-area-inset-bottom) 或给底栏单独加 padding，那又会叠出两种高度。
     · 真值取**当前 100dvh** 与可视区下缘的差：
         dynamicViewportHeight - (visualViewport.height + visualViewport.offsetTop)
       有些 WebView／浏览器的 100dvh 已经随键盘缩过，再拿 innerHeight 去减
       就会重复扣一次，底栏上方凭空多出一条空白；这里只补 dvh 没缩掉的那截。
     · 只在**有输入焦点时**补偿：没弹出键盘的浏览器（连桌面）一律 0，
       免得把移动端浏览器工具栏的几像素也当成键盘扣掉。
     · 没有 visualViewport 的老浏览器整段空转，页面跟从前一样。
     · 补偿像素真变了才派 xz:vp、才挪两帧 body 透明度逼 WebView 重画：
       键盘弹起时 resize 连着来，读数没变就别一遍遍惊动挂在键盘上的面板。
   ------------------------------------------------------------ */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var root = document.documentElement;
  var vv = window.visualViewport || null;
  var kb = 0, last = -1, queued = false, nudging = false;
  var probe = document.createElement('div');
  probe.id = 'xzkVpProbe';
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:100vh;height:100dvh;visibility:hidden;pointer-events:none;z-index:-1';
  (document.body || root).appendChild(probe);

  function dynamicHeight() {
    var h = probe.getBoundingClientRect().height;
    return h > 0 ? h : window.innerHeight;
  }

  /* 安卓 WebView 的老毛病（2026-11-26 红米 K80 APK）：键盘弹起／收起之后
     主内容层偶尔不重画——整页只剩底色，浮在上的提问面板只画上半截，
     要手点一下或滑一下才回来。改写 --xzk-kb 之后把 body 的透明度挪两帧
     再撤回：版式一点不动，只逼浏览器把整棵层树重新合成一次。
     0.999 肉眼看不见；nudging 挡着重入，别叠着排。
     ⚠ 切到后台 rAF 会停摆，两帧可能永远不来——opacity 就钉在 0.999、
       nudging 也一直 true（以后再改键盘高度全被挡掉）。补两条退路：
       visibilitychange 与一个超时，谁先到谁收回，restore 幂等只走一次。 */
  function kickRepaint() {
    if (nudging) return;
    var b = document.body;
    if (!b) return;
    nudging = true;
    var prev = b.style.opacity;
    var done = false;
    function restore() {
      if (done) return;
      done = true;
      clearTimeout(guard);
      document.removeEventListener('visibilitychange', onVis);
      b.style.opacity = prev;
      nudging = false;
    }
    function onVis() { restore(); }
    var guard = setTimeout(restore, 600);
    document.addEventListener('visibilitychange', onVis);
    b.style.opacity = '0.999';
    requestAnimationFrame(function () {
      requestAnimationFrame(restore);
    });
  }

  /* 补偿像素真变了才广播给挂在键盘上的就地面板，让它们按新可见高重画；
     弹起动画里连着的 resize 读数没变就不声张（measure 里已挡掉）。 */
  function announce() {
    try { document.dispatchEvent(new Event('xz:vp')); } catch (e) {}
  }

  function editable(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    var tag = el.tagName ? el.tagName.toLowerCase() : '';
    return tag === 'input' || tag === 'textarea' || tag === 'select';
  }

  function measure() {
    var px = 0;
    if (vv && editable(document.activeElement)) {
      var layoutH = dynamicHeight();
      px = Math.round(layoutH - vv.height - (vv.offsetTop || 0));
      /* 输入法候选条 ＋ 浏览器工具栏偶尔也会计入差值；
         键盘最多占四分之三屏，再多就不是键盘了，别把壳压成一条。 */
      if (!isFinite(px)) px = 0;
      px = Math.max(0, Math.min(px, Math.round(layoutH * 0.75)));
    }
    if (px === last) return;   /* 读数没变就不惊动面板，也不必重画 */
    var was = last;
    last = px;
    kb = px;
    if (px > 0) {
      root.style.setProperty('--xzk-kb', px + 'px');
      root.setAttribute('data-kb', String(px));
    } else {
      root.style.removeProperty('--xzk-kb');
      root.removeAttribute('data-kb');
    }
    if (px > 0 && !guardOn) {
      document.addEventListener('touchmove', onTouchMove, { passive: false });
      guardOn = true;
    } else if (px <= 0 && guardOn) {
      document.removeEventListener('touchmove', onTouchMove);
      guardOn = false;
    }
    if (px > 0) pullRootBack();
    announce();
    if (was >= 0) kickRepaint();
  }

  function schedule() {
    if (queued) return;
    queued = true;
    /* 键盘是动画弹起来的，读得太早会量到半高；下一帧再量，resize 会连着来。 */
    requestAnimationFrame(function () { queued = false; measure(); });
  }

  /* ---------- 根滚动层守卫（2026-11-28 红米 K80 APK 第四报） ----------
     APK 边到边下键盘不缩布局视口、只缩 visualViewport：html/body 还是整屏高，
     --xzk-kb 只把 .app 收短，.app 底下那截「键盘高」的画布空地归根滚动层管。
     手指在顶栏／输入栏这些壳内不滚的地方一滑，整页（顶栏、消息、底栏一起）
     被推上去，空白露出来——用户报「屏幕莫名其妙能滑动到空白地方」。
     本站所有滚动都发生在壳内（.vbody／各列表），根滚动层从没有正当滚动，
     所以键盘开着（data-kb 挂着）时两道闸：
     ① touchmove（passive:false）：从目标往上找「真能滚」的祖先——overflow
        auto/scroll 且内容真超高的才算，hidden 的盒子与空列表不算，输入框
        靠 scrollWidth/Height 判（computed overflow 不报内部滚）。一枚都没有
        ＝这一把要推根滚动层 → preventDefault，浏览器根本不起滚。
        监听只在键盘开着时挂上，平时触摸路径一个不碰。
     ② document 的 scroll（根滚动层才发这一路，内层滚动不冒泡）：把根
        scrollTop 归零——兜 WebView 聚焦输入框时自作主张的程序性平移
        （touch 拦不到那条），键盘刚弹起、data-kb 还没挂上那一下也在 pullRootBack
        里补拉回。键盘收起两道闸都撤，站内行为与从前一致。panBlocked() 是量具钩。 */
  var guardOn = false, panBlockedCount = 0, queuedReset = false;

  function scrollableAncestor(el) {
    var n = el;
    while (n && n !== root) {
      if (n.nodeType === 1) {
        var tag = n.tagName ? n.tagName.toLowerCase() : '';
        var oy = 'visible', ox = 'visible', cs = null;
        try { cs = getComputedStyle(n); } catch (e) { cs = null; }
        if (cs) { oy = cs.overflowY; ox = cs.overflowX; }
        var overY = n.scrollHeight > n.clientHeight + 1;
        var overX = n.scrollWidth > n.clientWidth + 1;
        var freeY = oy !== 'hidden' && oy !== 'visible' && oy !== 'clip';
        var freeX = ox !== 'hidden' && ox !== 'visible' && ox !== 'clip';
        if ((overY && freeY) || (overX && freeX)) return n;
        if ((tag === 'input' || tag === 'textarea') && (overX || overY)) return n;
      }
      n = n.parentNode;
    }
    return null;
  }

  function onTouchMove(e) {
    if (kb <= 0) return;
    if (scrollableAncestor(e.target)) return;
    e.preventDefault();
    panBlockedCount++;
  }

  function onRootScroll() {
    if (kb <= 0 || queuedReset) return;
    var se = document.scrollingElement;
    if (se && se.scrollTop > 0) {
      queuedReset = true;
      requestAnimationFrame(function () {
        queuedReset = false;
        if (kb > 0 && se.scrollTop > 0) se.scrollTop = 0;
      });
    }
  }

  function pullRootBack() {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        var se = document.scrollingElement;
        if (kb > 0 && se && se.scrollTop > 0) se.scrollTop = 0;
      });
    });
  }

  XZ.viewport = {
    boot: function () {
      if (!vv) return;
      measure();
      document.addEventListener('scroll', onRootScroll, true);
      try {
        /* vv 的 scroll 在键盘动画／滚聊天时一帧好几发，喂给同一个 scheduler
           只会把量测排满；高度变化 resize 一定报，scroll 这条索性不挂。 */
        vv.addEventListener('resize', schedule);
      } catch (e) {
        vv.onresize = schedule;
      }
      window.addEventListener('resize', schedule);
      window.addEventListener('focusin', schedule);
      window.addEventListener('focusout', function () { setTimeout(schedule, 0); });
      window.addEventListener('orientationchange', function () { setTimeout(schedule, 250); });
    },
    /* 量具钩：当前补偿了多少像素（px 数值，不是字符串）。 */
    keyboard: function () { return kb; },
    /* 量具钩：键盘开着时根滚动层被 touchmove 闸拦下的手势数。 */
    panBlocked: function () { return panBlockedCount; }
  };
})();
