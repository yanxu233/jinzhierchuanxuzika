/* 全站横滑翻页：跟手拖动、历史栈、抽屉跳页共用一套方向。 */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};
  var root = document.documentElement;
  var entries = [], pos = -1, ready = false, pendingDir = '', popDir = '';
  var pendingDx = 0, busyUntil = 0, lastTransition = null, popAt = 0;
  var oldGo = XZ.go, oldBack = XZ.back;

  function canon(hash) {
    var s = String(hash || '').replace(/^#\/?/, '') || 'home';
    return s === 'chuanxun' ? 'home' : s;
  }
  function current() { return canon(location.hash); }
  function find(full) {
    for (var i = 0; i < entries.length; i++) if (entries[i].full === full) return i;
    return -1;
  }
  function direction(dir, dx) {
    pendingDir = dir || '';
    pendingDx = dx || 0;
    root.dataset.navDir = dir || 'forward';
    root.style.setProperty('--xz-swipe-dx', (dx || 0) + 'px');
  }
  function stamp() {
    try {
      var s = Object.assign({}, history.state || {});
      s.xzSwipeNav = pos;
      history.replaceState(s, '', location.href);
    } catch (e) {}
  }
  function jump(full) { location.hash = '#/' + String(full).replace(/^#\/?/, ''); }
  function browserPeer(dir) {
    var nav = window.navigation;
    if (!nav || !nav.entries || !nav.currentEntry) return false;
    var list = nav.entries(), at = nav.currentEntry.index + (dir === 'back' ? -1 : 1);
    var peer = list[at];
    if (!peer) return false;
    try {
      var u = new URL(peer.url, location.href);
      if (u.origin !== location.origin || u.pathname !== location.pathname) return false;
    } catch (e) { return false; }
    var want = pos + (dir === 'back' ? -1 : 1);
    var state = typeof peer.getState === 'function' ? peer.getState() : peer.state;
    return !!state && state.xzSwipeNav === want;
  }
  function sync() {
    if (!ready) return null;
    var full = current(), wasPop = !!popDir && Date.now() - popAt < 400, dir = pendingDir || (wasPop ? popDir : '') || 'forward', dx = pendingDx;
    popDir = '';
    pendingDir = ''; pendingDx = 0;
    var at = find(full);
    if (at >= 0 && at !== pos && !wasPop) dir = at > pos ? 'forward' : 'back';
    if (wasPop && at === pos + 1) dir = 'forward';
    if (wasPop && at === pos - 1) dir = 'back';
    if (at === pos) {
      root.dataset.navDir = dir;
      if (dx) root.style.setProperty('--xz-swipe-dx', dx + 'px');
      stamp();
      return full;
    }
    if (at >= 0) {
      pos = at;
    } else {
      entries = entries.slice(0, pos + 1);
      entries.push({ full: full });
      pos = entries.length - 1;
    }
    root.dataset.navDir = dir;
    root.style.setProperty('--xz-swipe-dx', dx + 'px');
    lastTransition = { dir: dir, dx: dx };
    stamp();
    return full;
  }
  function record() {
    var full = sync();
    if (!full) return;
    try { window.dispatchEvent(new CustomEvent('xz:swipenav', { detail: { full: full, dir: root.dataset.navDir } })); } catch (e) {}
  }
  function seed() {
    entries = [{ full: current() }];
    pos = 0;
    ready = true;
    stamp();
  }
  function canBack() { return ready && pos > 0; }
  function canForward() { return ready && pos + 1 < entries.length; }
  function back(fallback, dx) {
    if (!ready) return oldBack(fallback);
    direction('back', dx);
    if (!XZ.from && !XZ.fromHash) return oldBack(fallback);
    if (canBack()) {
      if (browserPeer('back')) history.back();
      else jump(entries[pos - 1].full);
      return true;
    }
    if (XZ.fromHash || XZ.from) return oldBack(fallback);
    return false;
  }
  function forward(dx) {
    if (!ready || !canForward()) return false;
    direction('forward', dx);
    if (browserPeer('forward')) history.forward();
    else jump(entries[pos + 1].full);
    return true;
  }

  XZ.go = function (name) {
    direction('forward');
    return oldGo(name);
  };
  XZ.back = back;
  XZ.swipeNav = {
    mark: direction,
    sync: sync,
    takeTransition: function () { var t = lastTransition; lastTransition = null; return t; },
    back: back,
    forward: forward,
    canBack: canBack,
    canForward: canForward,
    state: function () {
      return { ready: ready, index: pos, depth: entries.length, current: current(), canBack: canBack(), canForward: canForward() };
    }
  };

  window.addEventListener('hashchange', record, true);
  window.addEventListener('popstate', function (e) {
    /* ⚠ 赋 location.hash（XZ.go／抽屉切页／视图里直接写 hash）Chrome 也会先派一发
       popstate，再派 hashchange，且这时新条目的 state 是 null。旧版不分来源一律记成
       「系统后退」，于是**每一次前进切页**都被当成后退：旧页 ghost 往右甩出
       （translate3d 0 → +屏宽）。这不是后退——只有带 stamp() 写的 xzSwipeNav 的条目
       才是真正的历史回退/前进；其它直接 return，方向交给 direction()/sync() 的 entries 判。 */
    var st = e && e.state;
    if (!st || typeof st.xzSwipeNav !== 'number') return;
    popDir = 'back';
    popAt = Date.now();
    pendingDir = 'back';
  });
  window.addEventListener('popstate', function () {
    setTimeout(function () { popDir = ''; }, 80);
  });

  var gesture = null, suppressClickUntil = 0, suppressClearT = 0;
  /* 边缘起手（2026-12-01，用户：「左右滑动切换页面设计的不好，容易误触」）：
     只有从视口最左/最右 EDGE 内起手才接管，页面中间横滑一律不切页。
     28px 是手指按下时边缘可稳定命中的宽度，也是各家系统返回手势的常用带；
     手势一旦从边缘起手，方向锁/接管/松手三道闸照旧（见 move/end）。 */
  var EDGE = 28;
  function blockedTarget(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.closest('.drawer-ov,.ov,.sheet-full,#askPanel,.ask-panel,.stk-panel,.composer,.cx-nav,.call-ov,.call-mini,.cut-ov,.cx-topadj,.cx-panadj,.msg-menu,.cs-menu,.attach-bar,.quote-bar,.confirm,[data-no-swipe]')) return true;
    if (el.closest('input,textarea,select,[contenteditable="true"]')) return true;
    return false;
  }
  function horizontalScroller(el, view) {
    for (var n = el; n && n !== view; n = n.parentElement) {
      if (n.nodeType !== 1) continue;
      var ox = getComputedStyle(n).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true;
    }
    return false;
  }
  function pageView() { return document.querySelector('.stage > .view'); }
  /* 最近一小段时间的横向速度（px/ms）。旧版拿 Date.now()-g.t（从手指按下算起），
     按住一会儿再滑就被摊薄、 Velocity 判定失效；这里只取最近 110ms 的样本，
     松手前那一下有多快就是多快，跟起手前停了多久无关。 */
  function recentSpeed(g) {
    return XZ.recentSpeed ? XZ.recentSpeed(g.samples) : 0;
  }
  function begin(x, y, id, type) {
    if (busyUntil > Date.now() || root.classList.contains('xz-vt')) return null;
    /* 2026-12-31：先做零布局的粗筛——绝大多数点击都在屏幕中间，原版每一下 touchstart
       都去读页面容器 rect、elementFromPoint、逐层 getComputedStyle/scrollWidth
       （强制同步布局）；雪/动画在跑时这一下就是几十毫秒，按键就发钝、屏上还抽。
       只有落在屏幕左右边缘带内（先按 window.innerWidth 判，不碰 DOM）才进下面的深检。 */
    var vw = window.innerWidth || document.documentElement.clientWidth || 0;
    if (vw > 0 && x > EDGE + 2 && x < vw - EDGE - 2) return null;
    var view = pageView();
    if (!view) return null;
    /* 起手点必须在页面容器左右边缘带内；中间区域的横滑不接管（不跟手、不吞点击）。 */
    var vr = view.getBoundingClientRect();
    var fromLeft = x <= vr.left + EDGE;
    var fromRight = x >= vr.right - EDGE;
    if (!fromLeft && !fromRight) return null;
    var el = document.elementFromPoint(x, y);
    if (blockedTarget(el)) return null;
    if (horizontalScroller(el, view)) return null;
    /* 聊天页的横滑不是历史翻页：往左开侧边栏、往右开联系人主页（2026-11-30 用户口径）。
       ⚠ 多选态里横滑不接管——那是勾选/滚动的手势场，别把选了一半的人甩去 drawer。 */
    var chat = (XZ.view === 'chuanxun' || document.body.dataset.view === 'chuanxun');
    if (chat && XZ.fwdSelOn && XZ.fwdSelOn()) return null;
    return { id: id, type: type, x: x, y: y, t: Date.now(), dx: 0, dy: 0, dir: '', active: false, blocked: false, preheated: false, raf: 0, paintX: 0, view: view, chat: chat, edge: fromLeft ? 'left' : 'right', samples: [{ x: x, t: Date.now() }] };
  }
  function move(g, x, y, e) {
    if (!g) return;
    g.dx = x - g.x; g.dy = y - g.y;
    var now = Date.now();
    g.samples.push({ x: x, t: now });
    while (g.samples.length > 2 && now - g.samples[0].t > 110) g.samples.shift();
    if (!g.dir) {
      /* 方向锁（2026-11-28 再收紧）：18px 起判、横向要压过纵向 1.5 倍。
         旧版 12px / 1.25 —— 竖向列表里第一下带点斜向手抖（dx 14、dy 10）就被
         认成横滑，整页跟着抖、还把原生滚动 preventDefault 掉。这里把起判距离
         和横向优势一起抬高，斜着下滑会稳定落到 'y' 交回列表滚。 */
      if (Math.max(Math.abs(g.dx), Math.abs(g.dy)) < 18) return;
      g.dir = Math.abs(g.dx) > Math.abs(g.dy) * 1.5 ? 'x' : 'y';
      if (g.dir === 'y') { gesture = null; return; }
      if (g.chat) {
        /* 聊天页两边都接（口袋里有 drawer/profile），不按历史栈判 blocked */
        g.blocked = false;
      } else {
        var wantBack = g.dx > 0;
        g.blocked = wantBack ? !canBack() : !canForward();
        if (!g.blocked && !g.preheated) {
          g.preheated = true;
          var target = wantBack ? entries[pos - 1] : entries[pos + 1];
          if (target && XZ.preloadRoute) XZ.preloadRoute(target.full);
        }
      }
    }
    if (g.dir !== 'x') return;
    /* 接管与方向锁分开：方向判成横向后还要横向真走够 26px 才让整页跟手。
       旧版一过 12px 就 active，点按时手指那点横移（10~20px）就足以触发——
       页面抖一下、touchend 还把 click 吞掉，用户点了东西没反应＝最主要的误触。
       现在 26px 以下的横移既不动页面、也不吞点击，轻点照常落下去。 */
    if (!g.active) {
      if (Math.abs(g.dx) < 26) return;
      g.active = true;
      g.view.classList.add('xz-swiping');
      g.view.dataset.swipeDir = g.dx > 0 ? 'back' : 'forward';
      root.classList.add('xz-swiping');
    }
    var w = g.view.clientWidth || innerWidth;
    var d = Math.max(-w * 0.46, Math.min(w * 0.46, g.dx * (g.blocked ? 0.16 : 0.72)));
    g.paintX = d;
    if (!g.raf) {
      g.raf = requestAnimationFrame(function () {
        g.raf = 0;
        if (g.active) g.view.style.transform = 'translate3d(' + g.paintX + 'px,0,0)';
      });
    }
    if (e && e.cancelable) e.preventDefault();
  }
  function paintBack(g) {
    g.view.style.transition = 'transform .2s cubic-bezier(.22,.8,.3,1)';
    g.view.style.transform = 'translate3d(0,0,0)';
    setTimeout(function () {
      g.view.classList.remove('xz-swiping');
      delete g.view.dataset.swipeDir;
      g.view.style.transition = '';
      g.view.style.transform = '';
      root.classList.remove('xz-swiping');
    }, 210);
  }
  function end(g, cancel) {
    if (!g) return;
    if (!g.active) { gesture = null; return; }
    if (g.raf) { cancelAnimationFrame(g.raf); g.raf = 0; }
    var w = g.view.clientWidth || innerWidth;
    var adx = Math.abs(g.dx);
    /* 松手判定＝「距离够」或「最近这一段确实甩得快」二选一，两闸都先过方向/未取消：
       · 距离闸 w*0.14（手机上约 60px、桌面封顶 88）——正常拖一段就翻，不再
         要拖到屏宽 20%（430 屏上 86px）才肯走，否则那段就是「莫名其妙回弹」。
       · 速度闸（2026-11-28 再收紧）要求至少 56px 且最近 110ms 内 >0.65px/ms：
         旧版 46px / 0.5 —— 快速甩一下 50px 就翻，正是「轻轻一抖就换页」。
         56px 已逼近距离闸，速度之路只留给「确实甩得远又快」的那一下，
         30~50px 的急抖一律回弹。 */
    var distGate = Math.max(52, Math.min(w * 0.14, 88));
    var fire = !cancel && !g.blocked &&
      (adx > distGate || (adx > 56 && recentSpeed(g) > 0.65));
    var dir = g.dx > 0 ? 'back' : 'forward';
    var d = Math.max(-w * 0.46, Math.min(w * 0.46, g.dx * (g.blocked ? 0.16 : 0.72)));
    /* 吞 click 只管鼠标这一路：pointerup 之后紧跟着那一发必然来，短闸够用。
       触屏那边在 touchend 里直接 preventDefault 掐掉合成 click——旧版两路都设
       450ms 全局闸，触摸拖完常常根本没有 click，闸就一直留着把下一跳合法点击
       一起吞掉（用户报的「点了一下没反应」就是这么来的）。 */
    if (g.type === 'mouse') {
      suppressClickUntil = Date.now() + 120;
      clearTimeout(suppressClearT);
      suppressClearT = setTimeout(function () { suppressClickUntil = 0; }, 120);
    }
    if (fire) {
      if (!g.chat) direction(dir, d);
      busyUntil = Date.now() + 280;
      g.view.style.transition = '';
      g.view.style.transform = '';
      g.view.classList.remove('xz-swiping');
      delete g.view.dataset.swipeDir;
      root.classList.remove('xz-swiping');
      if (g.chat) {
        /* 聊天页：往左（dx<0）开侧边栏；往右（dx>0）开联系人主页（与点头像同一口）。
           ⚠ 开抽屉前先收掉底栏面板，跟顶栏那枚三横线按钮同一口径。 */
        if (g.dx < 0) {
          if (XZ.cxHidePanels) { try { XZ.cxHidePanels(); } catch (e) {} }
          if (XZ.openDrawer) XZ.openDrawer();
        } else if (XZ.openProfile) {
          direction('forward', d);
          XZ.openProfile();
        }
      } else if (dir === 'back') {
        back('home', d);
      } else {
        forward(d);
      }
    } else {
      paintBack(g);
    }
    gesture = null;
  }

  document.addEventListener('touchstart', function (e) {
    /* 第二根手指落下＝这一按作废。旧版直接 gesture=null，要是那会儿已经
       拖起来了（.xz-swiping + transform 都挂着），页面就永远卡在半路：
       既没翻页也不回弹。走 end(cancel) 让它完整回滚。 */
    if (e.touches.length !== 1) {
      if (gesture && gesture.type === 'touch') end(gesture, true);
      return;
    }
    var t = e.touches[0];
    gesture = begin(t.clientX, t.clientY, t.identifier, 'touch');
  }, { passive: true, capture: true });
  document.addEventListener('touchmove', function (e) {
    if (!gesture || gesture.type !== 'touch') return;
    if (e.touches.length !== 1) { end(gesture, true); return; }
    var t = e.touches[0];
    if (t.identifier !== gesture.id) return;
    move(gesture, t.clientX, t.clientY, e);
  }, { passive: false, capture: true });
  document.addEventListener('touchend', function (e) {
    if (!gesture || gesture.type !== 'touch') return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === gesture.id) {
        /* 拖过就掐掉这次触摸的兼容 click，免得松手那一下点到页面里的东西。
           被动监听里 preventDefault 无效，所以这一支改成 {passive:false}。 */
        if (gesture.active && e.cancelable) e.preventDefault();
        end(gesture, false);
        return;
      }
    }
  }, { passive: false, capture: true });
  document.addEventListener('touchcancel', function (e) {
    if (!gesture || gesture.type !== 'touch') return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === gesture.id) { end(gesture, true); return; }
    }
  }, { passive: true, capture: true });

  document.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    gesture = begin(e.clientX, e.clientY, e.pointerId, 'mouse');
  }, true);
  document.addEventListener('pointermove', function (e) {
    if (!gesture || gesture.type !== 'mouse' || e.pointerId !== gesture.id) return;
    move(gesture, e.clientX, e.clientY, e);
  }, true);
  document.addEventListener('pointerup', function (e) {
    if (!gesture || gesture.type !== 'mouse' || e.pointerId !== gesture.id) return;
    end(gesture, false);
  }, true);
  document.addEventListener('pointercancel', function (e) {
    if (!gesture || gesture.type !== 'mouse' || e.pointerId !== gesture.id) return;
    end(gesture, true);
  }, true);
  document.addEventListener('dragstart', function (e) { if (gesture && gesture.active) e.preventDefault(); }, true);
  document.addEventListener('selectstart', function (e) { if (gesture && gesture.active) e.preventDefault(); }, true);
  document.addEventListener('click', function (e) {
    if (Date.now() > suppressClickUntil) return;
    suppressClickUntil = 0;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', seed, { once: true });
  else seed();
})();
