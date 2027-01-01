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
     · 补偿像素真变了才派 xz:vp；挪两帧 body 透明度那条「逼 WebView 重画」的
       兜底只在 APK 原生 WebView 里跑（见下），浏览器／PWA 一律不跑：
       键盘弹起时 resize 连着来，读数没变就别一遍遍惊动挂在键盘上的面板。
   ------------------------------------------------------------ */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var root = document.documentElement;
  var vv = window.visualViewport || null;
  var kb = 0, last = -1, queued = false, nudging = false, lastVvOver = false;
  /* 重画兜底只留给 APK 原生 WebView（2026-12-04 起，2026-12-26 收成能力判据）：
     下面 kickRepaint 那段是红米 K80 APK「键盘起落之后整页只剩底色」的补丁，
     挪 body 透明度会逼整棵树重新合成一次。iOS 没有那条病，跟着键盘
     每 60ms 重合成一遍整页（渐变底＋雪层＋毛玻璃）就是纯掉帧。

     2026-12-26（小米 18 Pro · 澎湃 OS 4.0.6.0 · Chrome 添加到主屏，
     「点键盘掉帧、卡出一截黑色，改数值也是」；其他机型浏览器同样出现）：
     旧闸只看 UA 里有没有 Android，把桌面 Chrome／主屏 PWA 也一起抬成独立
     合成层。键盘弹收那几拍里给 body 挂 0.999 会整棵树重新光栅化，Adreno／
     HyperOS 上就是掉帧＋一截黑带；数字框弹键盘走同一条路，所以改数值一样。
     改按**能力**认壳：只有 APK 的 XZAndroid 桥或 Capacitor 原生平台在，才跑
     这条 WebView 专用补丁；Chrome／PWA／Safari 一概不碰。不按机型或内核
     版本号写死，避免不同设备浏览器反复冒同一类问题。
     诊断口径不变：该机 dvh=811、vv=422、算出 --xzk-kb=388，让位本身是对的。 */
  function nativeShell() {
    return !!(window.XZAndroid && typeof window.XZAndroid.getSafeTop === 'function') ||
      !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' &&
         window.Capacitor.isNativePlatform());
  }
  /* 2026-12-23（iPhone 17 Pro Max · iOS 27.2.1 主屏 PWA，言字卡／序字卡／yanio 同一病根）：
     布局视口高（100dvh）**每帧现读**，不再缓存。resizes-content 内核弹键盘时会把
     100dvh 一起缩掉；缓存着旧高度去减当前 visualViewport，会先算出一份假 --xzk-kb
     （≈键盘高），等缓存失效又归零 —— 壳高一上一下，肉眼就是「页面上拉抽搐一下」。
     现读之后 --xzk-kb 恒等于「可视区收缩 − 布局视口收缩」，只补浏览器没让出的那一截；
     转屏／工具栏伸缩靠探针本身跟着变，不需要缓存与手工失效。 */
  /* 「有输入焦点时版面有没有矮掉」用的基准（2026-12-03）。
     adjustResize 型 ROM（不少安卓 WebView／APK）会把布局视口与
     visualViewport 一起缩小：底栏本来就被顶到键盘上方，px 恒为 0、
     data-kb 不挂——v129「打字时收起功能栏」那条让位规则因此失效
     （用户报：提问面板里敲字时，功能行与输入行还杵在键盘上方）。
     这里另记一份无焦点时的版面高：键盘把版面压矮 90 以上就当它开着，
     只写 data-ime 给 CSS 让位用，不参与任何高度补偿。 */
  var baseH = 0, baseW = 0, lastIme = false;
  /* 最近一次「编辑中」量到的可视区（2026-12-02，屏幕诊断读它）。
     键盘收起之后这些读数就没了：焦点期间每一拍记一份，事后也能回答
     「当时到底量到了多少」——iPhone 上「礼物留言框被键盘盖住」就是靠它定位的。 */
  var lastFocus = null;
  /* 原生报上来的键盘高（CSS px，已扣掉内容层吃过的 padding，2026-12-02 荣耀 X50）。
     荣耀 MagicOS 那批 ROM 既不缩布局视口、visualViewport 也不缩，上面那条差恒为 0
     （用户：「底部输入框会被键盘遮挡」）：只能由原生 MainActivity 的键盘探针把
     真高度推下来，这里补上去。 */
  var nkb = 0;
  /* ④ 浏览器全屏模式的键盘（2026-12-04 红米 K80 Chrome）：Fullscreen API
     全屏时安卓 Chrome 弹键盘**不缩任何视口**——布局与 visualViewport 都不动，
     ①②全量不到差（真机诊断：焦点在框里、vv=783=inner=783、--xzk-kb=0），
     底栏照旧锚在物理屏底被键盘整个盖住。VirtualKeyboard API（Chrome 94+）
     在全屏里开 overlaysContent 是行为中性的（键盘本来就盖着），geometrychange
     会把真实高度报上来——存 vkbH，measure 里照原生那一路原样补。
     退出全屏立刻关掉并清零，非全屏浏览（vv 照旧缩）行为一字不变。 */
  var vkb = null, vkbH = 0;
  try { vkb = navigator.virtualKeyboard || null; } catch (e) { vkb = null; }
  var probe = document.createElement('div');
  probe.id = 'xzkVpProbe';
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:100vh;height:100dvh;visibility:hidden;pointer-events:none;z-index:-1';
  (document.body || root).appendChild(probe);

  function dynamicHeight() {
    var h = probe.getBoundingClientRect().height;
    return h > 0 ? h : (window.innerHeight || 0);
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
  /* 重画兜底改成「停稳后补一次」（2026-12-20，用户：「点击底部输入栏，打开手机键盘时，
     屏幕左上方会闪屏」）：键盘起落里 --xzk-kb 会连着变好几拍（浏览器逐帧、原生探针
     分拍报），以前每一拍都 kick 一次 —— body 反复被抬成独立合成层再拆回去，整棵树
     每遍都要重新光栅化，GPU 机上每一遍都可能冒一帧（顶栏那几枚毛玻璃钮 / 左上角先
     重建那块最显眼）。现在只在最后一拍读数落定 180ms 后补一次；读数一直不停（个别
     ROM 来回抖）最多 700ms 也强制补一次，K80 那条「键盘起落之后整页只剩底色」的
     兜底不落空。 */
  var kickT = 0, kickDue = 0;
  function queueKick() {
    var now = Date.now();
    if (!kickDue) kickDue = now + 700;
    clearTimeout(kickT);
    var wait = Math.max(0, Math.min(180, kickDue - now));
    kickT = setTimeout(function () {
      kickT = 0;
      kickDue = 0;
      kickRepaint();
    }, wait);
  }

  /* 自定义磨砂气泡在键盘收起后的重合成（2027-01-01 荣耀 200 Pro · Edge）：
     视觉视口起落之后，个别 Chromium 内核会让已上墙的 backdrop-filter 停在前一帧
     采样——打了字发送、收起键盘那一刻，磨砂气泡忽然看着「全透明」（雨见浏览器
     不复现）。只在自定义气泡 CSS 开着时，给视口里的那几枚气泡补一拍 0.999
     透明度，逼合成器重新采样；不碰 body，免走 kickRepaint 那条掉帧/黑带的路。 */
  var glassT = 0, glassEls = [];
  function clearGlassKick() {
    glassT = 0;
    for (var i = 0; i < glassEls.length; i++) {
      try { glassEls[i].classList.remove('xz-bf-recomp'); } catch (e) {}
    }
    glassEls = [];
  }
  function recompGlass() {
    if (!root.hasAttribute('data-user-css') && !root.hasAttribute('data-bub-css')) return 0;
    var cx = document.querySelector && document.querySelector('.view.cx');
    if (!cx) return 0;
    var vh = window.innerHeight || 640;
    var list = cx.querySelectorAll('.msg-bubble:not(.xz-bf-recomp)');
    for (var i = 0; i < list.length && glassEls.length < 24; i++) {
      var el = list[i];
      var r = el.getBoundingClientRect();
      if (r.bottom < -80 || r.top > vh + 80) continue;
      /* 雪天霜玻璃把离屏气泡标成 .xz-far（backdrop-filter:none）；键盘起落
         若没触发 IntersectionObserver，这里顺手把视口内的标摘掉，免得它一直不采样。 */
      try { el.classList.remove('xz-far'); } catch (e) {}
      try { el.classList.add('xz-bf-recomp'); } catch (e) { continue; }
      glassEls.push(el);
    }
    if (!glassEls.length) return 0;
    clearTimeout(glassT);
    glassT = setTimeout(clearGlassKick, 140);
    return glassEls.length;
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

  function fsActive() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function measure() {
    var px = 0;
    /* 可视区有没有被平台整块顶上去（iOS 独立窗口点设置数字框那一类）。
       记「刚跨过 0.5 这一拍」：根滚动/可视区拉回只在首次弹起或刚被顶起时
       立刻排，不跟着键盘动画每一拍排两帧 rAF（Chrome 上偶尔顿一下的来源）。
       停稳后的两拍补拉仍由 scheduleSettle 兜住，行为一字不改。 */
    var vvOver = !!(vv && (Number(vv.offsetTop) || 0) > 0.5);
    var vvRise = vvOver && !lastVvOver;
    lastVvOver = vvOver;
    var active = document.activeElement;
    var focused = editable(active);
    var layoutAll = dynamicHeight();
    var innerAll = window.innerHeight || layoutAll;
    var shortSide = Math.min(layoutAll, innerAll);
    /* 无焦点时记基准；宽度一起变了（转屏）不算键盘，别把横竖切换读成键盘。 */
    if (!focused) { baseH = shortSide; baseW = window.innerWidth || 0; }
    var imeByLayout = focused && baseH > 0 &&
      Math.abs((window.innerWidth || 0) - baseW) <= 60 &&
      (baseH - shortSide) > 90;
    if (vv && focused) {
      var layoutH = layoutAll;
      var inner = innerAll;
      var vh = Number(vv.height) || layoutH;
      var off = Number(vv.offsetTop) || 0;
      /* ① 统一不变量：--xzk-kb 只补「可视区收缩 − 布局视口收缩」＝浏览器没让出的那截。
         layoutH 是本帧现读的 100dvh；resizes-content 内核已经把 100dvh 缩到可视带，
         这一式恒 0，CSS 的 min(100dvh - --xzk-kb, 100%) 自己就位，绝不双扣。
         ⚠ 别把 ① 换成 dvh−vv.height（没减 offsetTop）——
           iOS 把页面往上推时那一式会多扣一整屏，壳底下凭空空出一块。
         ② iPhone 独立窗口（加到主屏）：100dvh 不跟键盘缩、innerHeight 缩了 ——
            这时 ① 恒等于 0（键盘明明弹着，壳不缩，「写给 X 的话」连同页脚被键盘压住）。
            只有差得明显（>90px）才认它，浏览器工具栏动画、捏合缩放都在几十像素里。 */
      px = Math.max(0, Math.round(layoutH - vh - off));
      var byInner = Math.round(layoutH - Math.min(layoutH, inner));
      if (byInner > 90) px = Math.max(px, byInner);
      /* ③ 原生报的键盘高（荣耀 MagicOS／Nova13 APK：①②都量不到差）。
         原生报的**已经是「键盘还盖着 WebView 的那一截」**（MainActivity 的
         coveredByKeyboardPx：内容层 padding 让掉的、ROM 缩窗口让掉的都算过了），
         所以原样取——别再拿 screen.height 去减「布局已经矮掉的高度」：
         那一截正是 padding 造成的，减第二遍会把该补的像素抹成 0
         （2026-12-02 Nova13 APK「打字时底栏被键盘挡住」就是这一条）。
         ⚠ 但原生数也可能**报大**（2026-12-02 荣耀 500 Pro：键盘实际 372，
           IME 窗口上方一段透明区被算进去，报到 582）：`.app` 会比键盘上沿
           再多收一截，稿纸下面空出一条灰的，点它还会把输入法收掉。
           所以再夹一道上限：visualViewport 真的缩过（比布局矮 90 以上）时，
           原生数最多补到「布局视口 − 可视区下缘」＝键盘上沿，多出来的不认。
           ⚠ 只在 vv 明显缩过时才夹：荣耀 X50／Nova13 那批 vv 不缩的 ROM
             这一条不生效，原生数照旧原样补，否则底栏又回到键盘后面。 */
      if (nkb > 0) {
        var nativeApply = nkb;
        var visBottom = vh + off;
        if (visBottom > 0 && visBottom < layoutH - 90) {
          nativeApply = Math.min(nativeApply, Math.max(0, Math.round(layoutH - visBottom)));
        }
        px = Math.max(px, nativeApply);
      }
      /* ④ 全屏模式里 VirtualKeyboard 报的键盘高（照原生那一路原样取）。
         守卫只在真全屏里认：overlaysContent 只随 fullscreenchange 开关，
         退出全屏就清零，几何残留不该在别处生效。末尾的整体上限
         （键盘最多四分之三屏）对它一样生效。 */
      if (vkbH > 0 && fsActive()) px = Math.max(px, vkbH);
      lastFocus = {
        at: Date.now(), layoutH: Math.round(layoutH), vvH: Math.round(vh),
        vvTop: Math.round(off), inner: Math.round(inner), pix: Math.round(px),
        byInner: byInner, nativeKb: nkb, vkb: vkbH,
        active: (document.activeElement && (document.activeElement.id ||
          document.activeElement.tagName || '')) + ''
      };
      /* 输入法候选条 ＋ 浏览器工具栏偶尔也会计入差值；
         键盘最多占四分之三屏，再多就不是键盘了，别把壳压成一条。 */
      if (!isFinite(px)) px = 0;
      px = Math.max(0, Math.min(px, Math.round(layoutH * 0.75)));
    }
    /* 「键盘开着」＝需要补偿（px>0）或 ROM 已经把版面缩掉（adjustResize）。
       后者不写在 data-kb／--xzk-kb 上：那两样只表示「网页还要补多少」，
       写 0 反而会让根滚动守卫与诊断误判。data-ime 只给让位用的显隐。 */
    var ime = px > 0 || imeByLayout;
    if (ime !== lastIme) {
      lastIme = ime;
      if (ime) root.setAttribute('data-ime', '1');
      else root.removeAttribute('data-ime');
    }
    /* 2026-12-31（iPhone 17 Pro Max · iOS 27.2.1 主屏 PWA：切后台回来整页上移 62px、
       壁纸与底栏被切掉、拖动点不中）：同族病根是 visualViewport.offsetTop > 0
       （键盘/聚焦时系统把可视区整块往上推），键盘收起后 kb=0 却还停在那一截。
       没有输入焦点、也没在捏合放大时，把可视区拉回 0。 */
    if (!focused && px <= 0 && vv && (Number(vv.offsetTop) || 0) > 0.5 &&
        !(Number(vv.scale) > 1.05)) recenterSoon(0);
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
    if (px > 0 && (was <= 0 || vvRise)) pullRootBack();
    announce();
    /* 键盘量到新高（或第一次弹起）时，把正在输入的框滚进可见区。
       键盘是动画弹的，动画中途量到的可见区还偏大；以前每变一次就排三拍
       （0 / 260 / 620ms），逐帧跟手之后会排出几十枚定时器——改成「停稳后再补」：
       最后一次变化之后 200ms 滚一次，再过 360ms 再滚一次（总窗口与原来相当）。
       ⚠ 别退回「每变一拍排三枚」：iOS 上 250ms 里有十几拍。 */
    if (px > 0 && px !== was) {
      /* 第一次弹起（0 → >0）当场补一拍：键盘刚起，正在输入的那只框可能就压在
         键盘后面；之后的逐帧变化不跟着滚（每帧滚一次会把列表拽得一跳一跳），
         交给 scheduleSettle 在停稳后补两拍。 */
      if (was <= 0) {
        ensureVisible();
        if (XZ.caretAfterLayout) XZ.caretAfterLayout();
      }
      scheduleSettle();
    }
    if (was >= 0 && nativeShell()) queueKick();
    /* 键盘刚收起（was > 0 → px <= 0）：磨砂气泡补一次重合成（反向对照：
       没开自定义气泡 CSS 时 recompGlass 自己空转）。 */
    if (was > 0 && px <= 0) recompGlass();
  }

  /* 停稳后的补滚＋光标归位（合并同一拍的多次变化） */
  var settleT = 0, settleT2 = 0;
  function scheduleSettle() {
    if (settleT) clearTimeout(settleT);
    if (settleT2) { clearTimeout(settleT2); settleT2 = 0; }
    settleT = setTimeout(function () {
      settleT = 0;
      ensureVisible();
      if (XZ.caretAfterLayout) XZ.caretAfterLayout();
      pullRootBack();
      settleT2 = setTimeout(function () {
        settleT2 = 0;
        ensureVisible();
        if (XZ.caretAfterLayout) XZ.caretAfterLayout();
        pullRootBack();
      }, 360);
    }, 200);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    /* 键盘是动画弹起来的，读得太早会量到半高；下一帧再量，resize 会连着来。 */
    requestAnimationFrame(function () { queued = false; measure(); });
  }

  /* ---------- 键盘动画的跟手（2026-12-02 起；2026-12-04 改成逐帧） ----------
     用户报「聊天点开键盘时屏幕会剧烈弹跳，顶端瞬间弹出大面积白色又拉回」。
     录屏逐帧＋量具：键盘那 250ms 的弹起／收起里，iOS 的 visualViewport
     **只在动画收尾报一次 resize**（中间不报），于是 --xzk-kb 一拍跳到位——
     弹起时底栏先被键盘压着、再整块跳上来；收起时 .app 还矮着（底下空出
     一大块白），末了才跳回满高。读着就是「剧烈弹跳」。
     第一版补的是一枚 60ms 的钟。用户（iPhone 15 Pro Max · 2026-12-04）仍报
     「输入框和底部有明显分离跳动感」：探针（_scratch/xz_ios_kb_probe.cjs）量到
     250ms 的动画里壳高只改 **3 次**，底栏与键盘上沿最大差 **177px**——一拍跳
     80px，手看得很清楚。60ms 对 250ms 的动画只有四拍，根本连不成线。
     现在改成**逐帧**：有输入焦点时挂 rAF，每帧只读 vv.height / offsetTop，
     读数没变 measure 自己返回；连读 10 帧（约 160ms）都没变化就收钟。
     ⚠ 别退回 setInterval(60)：那是掉帧与「分离跳动」的直接来源。
     ⚠ 也别做成常驻 rAF：停稳就收，新焦点（focusin / pointerdown）再起。
     ⚠ 也别只靠 resize——iOS 恰恰不按帧报它（安卓 WebView 是报的，两条都在）。
     ⚠ 起钟不能只挂 focusin：焦点事件是**排在当前任务之后**才派的，量具在
       同一拍里 focus() 完读 activeElement 已经变了、focusin 却还没到；
       真机上「点一下输入框」也可能来得比键盘晚。所以在 pointerdown/touchstart
       这一拍就先起钟（那时 activeElement 还没换，头几拍空转不写值），
       再靠 focusin 兜一道。 */
  var kbRaf = 0, kbIdle = 0, kbLive = 0;
  function trackTick() {
    kbRaf = 0;
    if (!kbLive) return;
    var before = last;
    measure();
    if (last === before) {
      /* 停稳：没焦点时 10 帧就收；焦点还在框里再等 120 帧（约 2 秒）——
         键盘可能起得慢（iOS 首拍、切输入法），别在它露头之前把钟收了。
         2 秒之后读数仍不动就收钟，不做常驻 rAF；focusin／pointerdown 会再起。 */
      var still = editable(document.activeElement);
      if (++kbIdle >= (still ? 120 : 10) && (still || kb <= 0)) { stopTrack(); return; }
    } else kbIdle = 0;
    if (kbLive) kbRaf = requestAnimationFrame(trackTick);
  }
  function startTrack() {
    kbIdle = 0;
    kbLive = 1;
    if (!kbRaf) kbRaf = requestAnimationFrame(trackTick);
  }
  function stopTrack() {
    kbLive = 0;
    kbIdle = 0;
    if (kbRaf) { cancelAnimationFrame(kbRaf); kbRaf = 0; }
  }

  /* ---------- 键盘开着时把正在输入的框滚进可见区（2026-12-02） ----------
     用户（nova14 · APK）：「输入时输入框会被挡住」。
     安卓边到边下键盘只缩 visualViewport、不缩布局视口，浏览器那条
     「把聚焦元素滚进视野」因此不会触发；--xzk-kb 只把 .app 收短，
     页面里自己滚的 .vbody（写信稿纸、字卡库组内搜索、信箱搜索）照旧停在
     原位，光标那一行就落在键盘后面。
     这里补一次：从聚焦的输入框往上找第一个真能滚的祖先（overflow auto/scroll
     且内容超高），把它滚到「框的下缘在可见区下缘之上」；一个可滚祖先都没有
     说明这一块由 --xzk-kb 的壳高负责（弹层都长在 .app 里），什么都不做。
     visibleBottom 只有量具会传：真机上取 visualViewport 的下缘。 */
  function visibleBottomNow() {
    var bot = vv ? (vv.height + (vv.offsetTop || 0)) : (window.innerHeight || 0);
    /* 原生报了键盘高（--xzk-kb）但 visualViewport 没跟着缩的 ROM（荣耀 X50／Nova13 那批）：
       vv 下缘还是整屏底，照它算「框露着」就不会往上滚——再拿布局高扣掉键盘夹一道。 */
    if (kb > 0) {
      var full = dynamicHeight();
      if (full > 0) bot = Math.min(bot, full - kb);
    }
    return bot;
  }
  function ensureVisible(el, visibleBottom) {
    el = el || document.activeElement;
    if (!editable(el)) return false;
    /* 组词中不挪版面：滚动/重排会把输入法的落点甩到末尾（core 的 isComposing） */
    if (XZ.isComposing && XZ.isComposing()) return false;
    var bot = visibleBottom == null ? visibleBottomNow() : visibleBottom;
    var pad = 10;
    var r = el.getBoundingClientRect();
    if (r.bottom + pad <= bot && r.top >= -pad) return false;
    for (var n = el.parentElement; n && n !== root; n = n.parentElement) {
      var cs = null;
      try { cs = getComputedStyle(n); } catch (e) { cs = null; }
      if (!cs) continue;
      var oy = cs.overflowY;
      if (oy !== 'auto' && oy !== 'scroll') continue;
      if (n.scrollHeight <= n.clientHeight + 1) continue;
      var nr = n.getBoundingClientRect();
      /* 这块自己能露出来的下缘＝自身下缘与键盘上缘取小 */
      var nBot = Math.min(nr.bottom, bot) - pad;
      var delta = 0;
      if (r.bottom > nBot) delta = r.bottom - nBot;
      else if (r.top < nr.top + pad) delta = r.top - (nr.top + pad);
      if (delta) n.scrollTop += Math.round(delta);
      return true;
    }
    return false;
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

  /* 可视区被顶上去的收口（2026-12-31）：
     与 2026-12-24「设置页数字框把可视区顶上去」同一条路。以前只在 kb>0（键盘补偿在）
     时拉；iOS 主屏 PWA 切后台回来时键盘早已收起 kb=0，offsetTop 却还停在状态栏
     那一截（≈62px）——于是 page y=62 映射到屏幕顶端、底部留 62px 空白，整页看着
     上移、聊天壁纸与底栏被切掉，elementFromPoint / 拖动的点也跟着差一截。
     口径：scale≈1（不抢用户双指放大）时，把根滚动与 visualViewport.offsetTop
     一起拉回 0；调用点：resume（visibility/pageshow/focus/xz:resumed）与 measure
     发现 offsetTop>0 且没有键盘时。有键盘仍只由 pullRootBack 按原节奏拉。 */
  var recenterT = 0, recenterAt = 0;
  function recenterNow() {
    try {
      var se = document.scrollingElement;
      if (se && se.scrollTop > 0) se.scrollTop = 0;
      if (vv && (Number(vv.offsetTop) || 0) > 0.5 &&
          !(Number(vv.scale) > 1.05) && typeof window.scrollTo === 'function') {
        window.scrollTo(0, 0);
      }
    } catch (e) {}
  }
  function recenterSoon(delay) {
    if (kb > 0) return;             /* 键盘那一路仍走 pullRootBack */
    if (recenterT) clearTimeout(recenterT);
    recenterT = setTimeout(function () {
      recenterT = 0;
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (kb > 0) return;
          var now = Date.now();
          if (now - recenterAt < 120) return;
          recenterAt = now;
          recenterNow();
        });
      });
    }, delay || 0);
  }
  function pullRootBack() {
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        var se = document.scrollingElement;
        if (kb > 0 && se && se.scrollTop > 0) se.scrollTop = 0;
        /* 2026-12-24（用户：「在设置里修改数值时，屏幕会莫名其妙上弹」）：
           iOS 独立窗口里点设置里的数字框，系统会把**可视区**整块往上推
           （visualViewport.offsetTop > 0，布局滚动条仍是 0）来露出输入框；
           上面的 se.scrollTop 归零碰不到它，于是设置页连着顶栏被顶上去一截，
           改完值键盘一收又掉回来。键盘开着时把它拉回顶：只在没被捏合放大
           （scale≈1）时做，用户自己放大的视图不抢。 */
        try {
          if (kb > 0 && vv && (vv.offsetTop || 0) > 0.5 && !(Number(vv.scale) > 1.05) &&
              typeof window.scrollTo === 'function') {
            window.scrollTo(0, 0);
          }
        } catch (e) {}
      });
    });
  }
  function onResumeViewport() {
    recenterSoon(0);
    schedule();
    setTimeout(function () { if (kb <= 0) { recenterNow(); schedule(); } }, 180);
    setTimeout(function () { if (kb <= 0) { recenterNow(); schedule(); } }, 600);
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
      /* iOS 独立窗口里键盘弹起后页面会被往上推（只有 visualViewport 的 scroll，
         高度可能不再变）：不挂这一路，measure 就停在「没键盘」那一拍上。
         schedule 自带一帧去重、measure 读数没变就不写入，连发也不会抖。 */
      try { vv.addEventListener('scroll', schedule); } catch (e) {}
      /* 键盘已经开着时再点另一只框（键盘高度不跟着变、measure 量不到差）：
         这里也得补一次，否则新框同样落在键盘后面。
         startTrack：iOS 那 250ms 的键盘动画不按帧报 resize，靠逐帧跟手（见上）。 */
      window.addEventListener('focusin', function () {
        startTrack();
        schedule();
        if (kb > 0) { ensureVisible(); setTimeout(ensureVisible, 120); }
      });
      /* 手指按下就起钟：focusin 要等当前任务之后才派，那时键盘可能已经起动画了。
         目标本身或它所在的那一圈是输入控件才算（点消息、点空白不起钟）。 */
      function nearEditable(t) {
        if (!t || t.nodeType !== 1) return false;
        if (editable(t)) return true;
        try { return !!(t.closest && t.closest('label,input,textarea,select,[contenteditable]')); } catch (e) { return false; }
      }
      ['pointerdown', 'touchstart', 'mousedown'].forEach(function (name) {
        document.addEventListener(name, function (e) { if (nearEditable(e.target)) startTrack(); }, true);
      });
      window.addEventListener('focusout', function () { setTimeout(schedule, 0); });
      /* 切后台时 rAF 会停摆，回来重开；焦点还在框里就接着跟手。回来顺便把
         被系统顶上去的可视区拉回（2026-12-31 同族病根见 recenterNow 注释）。 */
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) stopTrack();
        else {
          if (editable(document.activeElement)) startTrack();
          onResumeViewport();
        }
      });
      window.addEventListener('pageshow', onResumeViewport);
      window.addEventListener('focus', onResumeViewport);
      document.addEventListener('resume', onResumeViewport);
      document.addEventListener('xz:resumed', onResumeViewport);
      window.addEventListener('orientationchange', function () {
        setTimeout(schedule, 250);
      });
      /* ---------- 浏览器全屏模式的键盘（2026-12-04 红米 K80 Chrome）----------
         全屏（Fullscreen API）时 Chrome 弹键盘不缩任何视口，①②量不到差，
         底栏被键盘整个盖住。VirtualKeyboard API 在全屏里开 overlaysContent
         是行为中性的，还能从 geometrychange 拿到真高度。
         ⚠ overlaysContent 只随 fullscreenchange 开关：进全屏开、退全屏关＋
           清零——别常开，非全屏下键盘本来会缩 vv，常开会把那条路径整个改掉。
         ⚠ geometrychange 只在高度真变时 schedule，读数没变不惊动面板。
         老内核没有 virtualKeyboard 时整段空转，行为与从前一致。 */
      if (vkb) {
        function fsVkbSync() {
          var on = fsActive();
          try { vkb.overlaysContent = on; } catch (e) {}
          if (!on && vkbH) vkbH = 0;
          schedule();
        }
        document.addEventListener('fullscreenchange', fsVkbSync);
        document.addEventListener('webkitfullscreenchange', fsVkbSync);
        try {
          vkb.addEventListener('geometrychange', function () {
            var h = 0;
            try { h = Math.round(Number(vkb.boundingRect && vkb.boundingRect.height) || 0); } catch (e) { h = 0; }
            if (!isFinite(h) || h < 0) h = 0;
            if (h !== vkbH) { vkbH = h; schedule(); }
          });
        } catch (e) {}
      }
    },
    /* 原生推下来的键盘高（CSS px，0＝收起）。只有 APK 壳的 MainActivity 键盘探针会调：
       网页这一路量不到差（荣耀 MagicOS 不缩布局视口／visualViewport）时靠它补。
       浏览器里没人调，nkb 恒为 0，行为与从前一字不差。 */
    nativeKb: function (px) {
      px = Math.round(Number(px) || 0);
      if (!isFinite(px) || px < 0) px = 0;
      if (px === nkb) return;
      nkb = px;
      schedule();
    },
    /* 量具钩：原生报的键盘高（CSS px）。 */
    nativeKbNow: function () { return nkb; },
    /* 量具钩：当前补偿了多少像素（px 数值，不是字符串）。 */
    keyboard: function () { return kb; },
    /* 量具钩：跟手钟状态（live＝在跑、idle＝连着几帧没变化、last＝上一拍补偿）。 */
    track: function () { return { live: kbLive, idle: kbIdle, raf: !!kbRaf, last: last }; },
    /* 量具钩：键盘开着时根滚动层被 touchmove 闸拦下的手势数。 */
    panBlocked: function () { return panBlockedCount; },
    /* 量具钩／别处手动补位：把 el（默认当前焦点）滚进可见区。
       第二参数只在量具里传，真机上按 visualViewport 算。 */
    ensureVisible: function (el, visibleBottom) { return ensureVisible(el, visibleBottom); },
    /* 量具钩：键盘收起后的磨砂气泡重合成（返回本次补了几枚，0＝没开自定义 CSS）。 */
    recompGlass: recompGlass,
    /* 屏幕诊断用：最近一次「有输入焦点」时量到的可视区读数（键盘收起后也读得到）。 */
    lastFocus: function () { return lastFocus; },
    /* 2026-12-31：回前台/别处补位——把被系统顶上去的可视区拉回（scale≈1 时）。
       量具钩：真机事件之外也能主动补一发。 */
    recenter: function () { recenterNow(); },
    recenterSoon: function (d) { recenterSoon(d || 0); },
    /* 量具钩：当前 visualViewport.offsetTop（没有 visualViewport 时为 0）。 */
    vvTop: function () { return vv ? (Number(vv.offsetTop) || 0) : 0; }
  };
})();
