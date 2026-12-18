/* ===========================================================
   序字卡 · 有人敲门（js/knock.js）
   ------------------------------------------------------------
   用户 2026-12-05：「当用户在 a 联系人的会话里聊天时，有概率触发其他会话的
   联系人敲门并带声音，并触发动画弹窗在聊天页。总之意思就是联系人申请和
   用户聊天。这个概率可以在监视功能里由用户自由设计概率」。

   一、这是什么
     你在这一位这儿聊天时，另一位单聊联系人可能过来敲门：聊天页顶上落一张小卡，
     木叩两声；点「开门」就切到那一位、TA 进来说一句；点「等下」或放着不管，
     门自己合上。门卡是**现场提示**：不弹系统通知、不响消息音；但敲门这一下会在
     **敲门那位**的聊天里落一条系统消息（2026-12-07 用户口径：「错过敲门动画，
     不会有系统消息发送到聊天里」「并且没有错过这个动画，也缺少系统消息」）——
     错过也好、当场开门也好，切过去都看得到「TA 来敲过门」。

   二、概率与节奏（settings.watch.knock，监视页「来敲门」那一块）
     on / pct / coolMin / daily。每发一条消息掷一次；一直聊着时约每 75 秒再掷一次
     （只在最近 8 分钟里发过消息才算「聊着」，光开着页面不算）。
     两回之间至少隔 coolMin 分钟，一天最多 daily 回；被「等下」的那位
     20 分钟内不再来敲。监视总开关关着＝没人来敲（这一页管的是「监视」这一族）。

   三、候选人
     除当前这位以外的单聊联系人，且「监视」开着（XZ.watchPermOn）——
     监视页逐位收回那一位，就不会再被敲。群聊不参与（群不是一个人，敲不了门）；
     5 分钟内刚聊过的那位也跳过——「别处来敲门」不该是刚说完话的人。

   四、接线
     view-chuanxun 的 mount 调 XZ.Knock.mount(root)、cleanup 调 leave()；
     用户发出消息那一拍调 XZ.Knock.onUserSend(cid)。声音走 sound.js 的
     XZ.sound.knock()（木叩两声，同一枚 AudioContext，静音总闸照拦）。

   ⚠ 日账落本机 localStorage['xz-knock']，不进存档：换机器不必带走，
     删联系人也不用清（候选人每拍现算，删掉的自然不在了）。
   ⚠ 入场（.cx-knock-in）与敲门抖动（.cx-knock-card）必须分节点：
     两个 transform 挤在同一枚上会互相覆盖，只剩后写的那一条。
   ⚠ 只有卡本身接点击，层是 pointer-events:none——别把消息滚动挡了。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var LOG_KEY = 'xz-knock';
  var DEF = { on: true, pct: 15, coolMin: 8, daily: 4 };
  var BEAT_MS = 75000;              /* 一直聊着时，多久掷一次 */
  var ACTIVE_MS = 8 * 60000;        /* 最近这么久里发过消息才算「在聊」 */
  var IGNORE_MS = 20 * 60000;       /* 被「等下」的那位，这么久内不再来敲 */
  var AUTO_CLOSE_MS = 22000;        /* 没人理，门自己合上 */
  /* 开门之后 TA 进来先说的那一句：不接字卡池，就是一句「我来了」的现场话。 */
  var OPEN_LINES = [
    '在吗？',
    '我进来了。',
    '刚才就想找你说句话。',
    '忙着吗，我说两句就走。',
    '门开了，我先坐会儿。',
    '正好，我也有话想跟你说。'
  ];

  var layer = null, card = null, avaEl = null, nameEl = null;
  var hideT = 0, outT = 0, beatT = 0, cur = null, pending = null;
  var lastSendAt = 0, lastBeatAt = 0, resizeFn = null;

  function now() { return Date.now(); }
  function dayKey() { return new Date().toDateString(); }
  function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }

  /* ---------- 本机日账：{ d, n:今天敲了几回, last:上一回时刻, ig:{cid:解禁时刻} } ----------
     每次读都重新解析（不缓存）：APK 主窗与小窗是两份内存，盘上那一份才是共同的。 */
  function logGet() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(LOG_KEY) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || o.d !== dayKey()) o = { d: dayKey(), n: 0, last: 0, ig: {} };
    if (typeof o.n !== 'number' || !isFinite(o.n) || o.n < 0) o.n = 0;
    if (typeof o.last !== 'number' || !isFinite(o.last) || o.last < 0) o.last = 0;
    if (!o.ig || typeof o.ig !== 'object' || Array.isArray(o.ig)) o.ig = {};
    if (!Array.isArray(o.hist)) o.hist = [];
    if (o.hist.length > 8) o.hist = o.hist.slice(-8);
    return o;
  }
  function logPut(o) { try { localStorage.setItem(LOG_KEY, JSON.stringify(o)); } catch (e) {} }

  /* ---------- 配置 ----------
     真源是 settings.watch.knock（watchNorm 负责夹区间）；这里再规整一次，
     老档没有这一格时直接给出厂值，不写回（第一次在监视页动一下才落账）。 */
  function cfg() {
    var w = (XZ.data && XZ.data.settings && XZ.data.settings.watch) || {};
    var k = (w.knock && typeof w.knock === 'object' && !Array.isArray(w.knock)) ? w.knock : {};
    function n(v, d, lo, hi) {
      v = Number(v);
      return isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d;
    }
    return {
      on: k.on !== false,
      pct: n(k.pct, DEF.pct, 0, 100),
      coolMin: n(k.coolMin, DEF.coolMin, 1, 120),
      daily: n(k.daily, DEF.daily, 0, 24)
    };
  }

  /* 现在这一页能不能敲门：聊天页、不是群、不在通话里、不是 APK 小框。 */
  function live() {
    if (!layer || !layer.isConnected) return false;
    if (XZ.view !== 'chuanxun') return false;
    if (XZ.floatPage && XZ.floatPage()) return false;
    if (XZ.callState && XZ.callState()) return false;
    var cid = XZ.contactId ? XZ.contactId() : '';
    if (!cid) return false;
    if (XZ.isGroup && XZ.isGroup(cid)) return false;
    return true;
  }

  /* 候选人：别的单聊，且这一位的监视开着（逐位收回＝不再来敲）。 */
  function candidates(except) {
    var list = XZ.contacts ? XZ.contacts() : [];
    return list.filter(function (c) {
      if (!c || !c.id || c.kind === 'group' || c.id === except) return false;
      if (XZ.watchPermOn && !XZ.watchPermOn(c.id)) return false;
      return true;
    });
  }
  function pick(except) {
    var L = logGet(), t = now();
    var list = candidates(except).filter(function (c) {
      var until = Number(L.ig[c.id]);
      if (isFinite(until) && until > t) return false;
      /* 刚聊过的那位不算「别处来敲门」：5 分钟内还说过话的跳过。
         读现成的聊天账（XZ.data.chats），不调 XZ.chat——那口会顺手新建一本。 */
      var ch = (XZ.data && XZ.data.chats) ? XZ.data.chats[c.id] : null;
      var ms = ch && ch.msgs;
      if (ms && ms.length) {
        /* 只认真人说过的话：敲门自己落的那条系统行不算「刚聊过」——
           不然敲过一回，五分钟内这一位就再当不了候选人（2026-12-07 敲门留行后必踩）。 */
        for (var i = ms.length - 1; i >= 0; i--) {
          var m = ms[i];
          if (m && m.from !== 'system') {
            if (m.t && t - m.t < 5 * 60000) return false;
            break;
          }
        }
      }
      return true;
    });
    return list.length ? pickOne(list) : null;
  }

  /* ---------- 声音：木叩两声 ----------
     只走 sound.js 那一枚 AudioContext；静音总闸、后台静默都在那边统一拦。
     不接「随天气」那一档：敲门声被换成天气音就不像敲门了。 */
  function knockSound() {
    if (!XZ.sound || !XZ.sound.knock) return;
    try { XZ.sound.knock(); } catch (e) {}
  }

  /* 门卡落在顶栏下面：顶栏高度会随安全区、视频通话放大头像而变，
     写死 top 会压住昵称名牌（430 宽实测压掉半枚胶囊）。这里按顶栏真实底边算，
     下限 96 兜住顶栏还没画出来的那一拍。 */
  function place() {
    if (!layer || !layer.parentNode) return;
    var cx = layer.parentNode;
    var hero = cx.querySelector ? cx.querySelector('.cx-hero') : null;
    var top = 124;
    if (hero && cx.getBoundingClientRect) {
      var cr = cx.getBoundingClientRect(), hr = hero.getBoundingClientRect();
      if (hr.height > 0) top = Math.max(96, Math.round(hr.bottom - cr.top + 8));
    }
    layer.style.top = top + 'px';
  }

  /* ---------- 画那张卡 ---------- */
  function show(c) {
    if (!layer || !c) return false;
    cur = { cid: c.id, name: c.name || '', at: now(), from: (XZ.contactId ? XZ.contactId() : '') };
    if (avaEl) avaEl.innerHTML = XZ.faceHTML ? XZ.faceHTML(c.id) : '';
    if (nameEl) nameEl.textContent = c.name || '联系人';
    place();
    clearTimeout(outT); outT = 0;
    layer.hidden = false;
    layer.classList.remove('is-out');
    /* 同一页里第二回来敲门：把抖动动画重新起一次（读一次 offsetWidth 强制回流）。 */
    if (card) {
      card.classList.remove('is-rap');
      void card.offsetWidth;
      card.classList.add('is-rap');
    }
    /* 记一笔「最近敲过」：监视页那块据此报今天敲了几次、上一次是谁、开没开。 */
    var L = logGet();
    L.hist.push({ cid: c.id, name: c.name || '', at: now(), open: false });
    if (L.hist.length > 8) L.hist = L.hist.slice(-8);
    logPut(L);
    /* 聊天里留一行（2026-12-07 用户口径）：错过也好、当场开门也好，那一位的
       聊天里都得有这条记录——门卡是现场提示，这一行才是落进聊天记录的凭据。
       from:'system' 不响消息音、不走通知、也不掷翻档；第四参把这一行落回
       **敲门那位**的会话（不是此刻开着的）。 */
    try {
      XZ.push('system', 'TA 来敲过门，想和你说两句', null, c.id);
      if (XZ.touch) XZ.touch();
    } catch (e) {}
    knockSound();
    if (XZ.haptic) { try { XZ.haptic(12); } catch (e) {} }
    clearTimeout(hideT);
    hideT = setTimeout(function () { close('timeout'); }, AUTO_CLOSE_MS);
    return true;
  }

  function close(reason) {
    clearTimeout(hideT); hideT = 0;
    if (!layer || layer.hidden) { cur = null; return; }
    var c = cur;
    if (reason === 'later' && c && c.cid) {
      var L = logGet();
      L.ig[c.cid] = now() + IGNORE_MS;
      logPut(L);
    }
    cur = null;
    layer.classList.add('is-out');
    clearTimeout(outT);
    outT = setTimeout(function () {
      if (!layer) return;
      outT = 0;
      layer.hidden = true;
      layer.classList.remove('is-out');
    }, 220);
  }

  function open() {
    var c = cur;
    if (!c) return;
    var cid = c.cid;
    clearTimeout(hideT); hideT = 0;
    clearTimeout(outT); outT = 0;
    cur = null;
    if (layer) { layer.hidden = true; layer.classList.remove('is-out'); }
    /* 这一笔记成「开了」（2 分钟内同一位的最近一条）——监视页那块照着报。 */
    (function () {
      var L = logGet(), t = now();
      for (var i = L.hist.length - 1; i >= 0; i--) {
        var h = L.hist[i];
        if (h && h.cid === cid && t - (h.at || 0) < 120000) { h.open = true; break; }
      }
      logPut(L);
    })();
    /* 切人走通知那条现成的路（先 switchContact 再 go）：人已经在聊天页时
       hash 不变、路由当场 return，只 XZ.go 会停在原来那位。 */
    if (XZ.notify && XZ.notify.openChat) XZ.notify.openChat(cid);
    else {
      if (XZ.switchContact) { try { XZ.switchContact(cid); } catch (e) {} }
      if (XZ.go) XZ.go('chuanxun');
    }
    /* 门开了，TA 进来先说一句：落账仍走 asSpeak（气泡媒体/未读/通知同一套；
       人已经在这一页，不会再弹横幅）。700ms 让换人与贴底先落定。 */
    setTimeout(function () {
      if (!XZ.asSpeak || XZ.view !== 'chuanxun') return;
      if (XZ.contactId && XZ.contactId() !== cid) return;
      try { XZ.asSpeak(cid, [pickOne(OPEN_LINES)], cid); } catch (e) {}
    }, 700);
  }

  /* ---------- 掷一次 ----------
     三道闸：这一页在不在聊（live）、监视总开关与敲门开关、节奏（冷却/日额）。
     返回 true 只表示「门真敲上了」。 */
  function roll() {
    var c = cfg();
    if (!c.on) return false;
    if (XZ.watchCfg && !XZ.watchCfg().on) return false;
    if (!live()) return false;
    if (layer && !layer.hidden) return false;      /* 门还开着，别叠第二张 */
    var cid = XZ.contactId();
    var L = logGet(), t = now();
    if (c.daily <= 0 || L.n >= c.daily) return false;
    if (L.last > 0 && t - L.last < c.coolMin * 60000) return false;
    if (Math.random() * 100 >= c.pct) return false;
    var who = pick(cid);
    if (!who) return false;
    L.n += 1;
    L.last = t;
    logPut(L);
    show(who);
    return true;
  }

  /* 一直聊着的那条钟：每 12 秒看一眼，到 75 秒且最近发过消息才掷。
     不另存计时器状态：lastBeatAt 只在内存里，离开这一页就归零。 */
  function beat() {
    if (!live()) return;
    var t = now();
    if (!lastSendAt || t - lastSendAt > ACTIVE_MS) return;
    if (t - lastBeatAt < BEAT_MS - 3000) return;
    lastBeatAt = t;
    roll();
  }

  /* ---------- 生命周期 ---------- */
  function mount(root) {
    var cx = root && root.querySelector ? root.querySelector('.view.cx') : null;
    if (!cx) return;
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = document.createElement('div');
    layer.className = 'cx-knock';
    layer.id = 'cxKnock';
    layer.hidden = true;
    layer.innerHTML =
      '<div class="cx-knock-in">' +
        '<div class="cx-knock-card" role="dialog" aria-live="polite" aria-label="有人敲门">' +
          '<span class="cx-knock-avaw">' +
            '<span class="cx-knock-ava" aria-hidden="true"></span>' +
            '<i class="cx-knock-ring" aria-hidden="true"></i>' +
            '<i class="cx-knock-ring r2" aria-hidden="true"></i>' +
          '</span>' +
          '<span class="cx-knock-tx">' +
            '<b class="cx-knock-nm"></b>' +
            '<small class="cx-knock-sub">在敲门 · 想和你说两句</small>' +
          '</span>' +
          '<span class="cx-knock-btns">' +
            '<button type="button" class="cx-knock-open" data-knock="open">开门</button>' +
            '<button type="button" class="cx-knock-later" data-knock="later">等下</button>' +
          '</span>' +
        '</div>' +
      '</div>';
    cx.appendChild(layer);
    card = layer.querySelector('.cx-knock-card');
    avaEl = layer.querySelector('.cx-knock-ava');
    nameEl = layer.querySelector('.cx-knock-nm');
    layer.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-knock]') : null;
      if (!b || !layer.contains(b)) return;
      e.preventDefault();
      e.stopPropagation();
      if (b.getAttribute('data-knock') === 'open') open();
      else close('later');
    });
    lastSendAt = 0;
    lastBeatAt = 0;
    place();
    clearInterval(beatT);
    beatT = setInterval(beat, 12000);
    /* 转屏／分屏：安全区与顶栏高度都会变，门卡跟着重新落位（层随页走，监听也要随页摘）。 */
    if (!resizeFn) resizeFn = function () { place(); };
    window.removeEventListener('resize', resizeFn);
    window.addEventListener('resize', resizeFn);
    /* 监视页「现在敲一次」在别的页按的：先记下来，落到聊天页再敲。 */
    if (pending) {
      var who = pending;
      pending = null;
      setTimeout(function () { if (layer && layer.isConnected) show(who); }, 650);
    }
  }

  function leave() {
    clearTimeout(hideT); hideT = 0;
    clearTimeout(outT); outT = 0;
    clearInterval(beatT); beatT = 0;
    if (resizeFn) { window.removeEventListener('resize', resizeFn); resizeFn = null; }
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null; card = null; avaEl = null; nameEl = null;
    cur = null;
    lastSendAt = 0; lastBeatAt = 0;
  }

  XZ.Knock = {
    mount: mount,
    leave: leave,
    cfg: cfg,
    /* 用户真发出去一条：这一位才算「在聊」；随后掷一次（让气泡先落定再敲门）。 */
    onUserSend: function (cid) {
      if (!live()) return false;
      var nowCid = XZ.contactId ? XZ.contactId() : '';
      if (cid && nowCid && cid !== nowCid) return false;
      lastSendAt = now();
      lastBeatAt = lastSendAt;
      setTimeout(function () { roll(); }, 1200 + Math.random() * 900);
      return true;
    },
    /* 监视页那枚「现在敲一次」：不管概率/冷却/日额，只求看见门。
       人不在聊天页就先跳过去，mount 之后补敲。 */
    test: function () {
      var cid = XZ.contactId ? XZ.contactId() : '';
      var who = pick(cid);
      if (!who) {
        if (XZ.toast) XZ.toast('没有可敲门的联系人：要有别的单聊，而且监视开着。');
        return false;
      }
      if (layer) { show(who); return true; }
      pending = who;
      if (XZ.go) XZ.go('chuanxun');
      return true;
    },
    /* 监视页那块报「今天敲了几次 / 上次是谁」用；只读本机日账。 */
    stats: function () {
      var L = logGet();
      return { n: L.n, last: L.last, hist: (L.hist || []).slice(-5) };
    },
    /* 量具/诊断：直接掷一次（照走三道闸），以及读当前状态。 */
    tryNow: roll,
    probe: function () {
      return {
        mounted: !!layer,
        visible: !!(layer && !layer.hidden),
        cid: cur ? cur.cid : '',
        name: cur ? cur.name : '',
        cfg: cfg(),
        candidates: candidates(XZ.contactId ? XZ.contactId() : '').map(function (c) { return c.id; })
      };
    },
    _showFor: function (cid) {
      var c = null;
      (XZ.contacts ? XZ.contacts() : []).forEach(function (o) { if (o && o.id === cid) c = o; });
      return c ? show(c) : false;
    }
  };
})();
