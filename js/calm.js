/* ===========================================================
   序字卡 · TA 陪你解压（js/calm.js）
   ------------------------------------------------------------
   两件小事，都长在天气上（2026-12-05）。用户：「还能怎么设计更多解压功能吗？
   类似天气里的点击雪花触碰踩雪，以及背景音的白噪音。但是我想设计可以和联系人
   一起互动，或者联系人随机触发的功能」——从七条提案里选了 1 ＋ 2：

   ① 一起踩雪／踩水花（step）
      你在聊天页点雪花／踩雨丝，连踩几下，TA 按概率「看见」：TA 那一脚落在你旁边
      （更闷、雪雾大一圈；雨天是水花），精神体踩着一串爪印从左边走过来；之后二十秒里
      你踩一下、TA 隔半拍也踩一下，有一定概率踩到同一颗（「踩到一块」，雪雾翻倍）。
      **不加卡种、不落消息、不出文字**：winter.js 的 onAtmoDown 把落点报过来
      （XZ.Calm.onStep），判定在这里，画面与声音借天气层现成的那套
      （XZ.weather.taPop / paw、XZ.sound.taStep）。

   ② 擦雾看字（fog）
      冷天 TA 主动开口那一拍按概率「在起雾的玻璃上写了一句」，落一张 kind:'calm' 的卡；
      聊天页蒙一层雾，手指擦过的地方雾散开又慢慢合上，擦到藏着字的位置才看得到。
      **雾底下那句是 TA 从自己那本字卡里抽的一张**（planReply，与平时回话同一口）——
      这张卡不替 TA 说话：卡面与雾层上的提示全是中性界面文案，正文只有那一句。

   照办的站内规矩：
     · 声音只用 sound.js 那枚 AudioContext；点了才响。TA 的动作带的那一声只在这场
       互动里有，不往底噪里塞（底噪「不做偶尔自动一声」是用户定过的）。
     · 精神体只能是动物、不说话：踩雪时 TA 只留爪印。
     · 夜间让位、群聊不触发、一次只挂一张；概率按人各记（calmStepPct / calmFogPct）。
     · 日账与间隔是本机的节奏账，不进存档（localStorage['xz-calm']）：换机器不必带走，
       也就不用进 load 白名单、删联系人不必清。
     · 正文不换称呼：雾层上那句挂 data-ta-skip（core 的 TA_SKIP 名单认它），跟气泡一个待遇。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* ---------- 常量 ---------- */
  /* 哪几种「点中」算踩：雪花／雪地／雨丝／玻璃水珠。月亮、晴天那团光、风、雾不算。 */
  var STEP_KIND = { snow: 1, field: 1, rain: 1, drop: 1 };
  var STEP_MIN = 3;                 /* 连踩几下才掷一次 */
  var BURST_MS = 9000;              /* 这几下要落在这么多毫秒里 */
  var ROLL_COOL_MS = 15000;         /* 掷过一次之后，隔这么久才许再掷（一直踩也只每 15 秒一次机会） */
  var FOLLOW_MS = 20000;            /* 你停手这么久，TA 就走开 */
  var STEP_GAP_MS = 3 * 60000;      /* 两次「看见」之间至少隔这么久 */
  var STEP_DAILY = 8;               /* 一天最多跟几回 */
  var SAME_PCT = 18;                /* TA 那一脚踩到同一颗的概率 */
  var STEP_PCT = 40;                /* 出厂：每 15 秒一次机会里「看见」的概率 */
  var FOG_PCT = 8;                  /* 出厂：TA 主动开口那一拍写字的概率 */
  var FOG_DAILY = 2;                /* 一天最多写几回 */
  var FOG_GAP_MS = 20 * 60000;      /* 两回之间至少隔这么久 */
  var FOG_PENDING_MS = 6 * 3600000; /* 上一张多久之内还没擦开算「挂着」 */
  var COLD = { snow: 1, flake: 1, sleet: 1, glow: 1, fog: 1 };
  var FOG_TEXT = '在起雾的玻璃上写了一句';   /* 消息的 text：通知、列表摘要念的都是它，不带正文 */
  var SNOW_TEXT = '在落雪的玻璃上写了一句';
  var LOG_KEY = 'xz-calm';
  /* 擦玻璃这一场的尺度：笔刷半径 / 手停多久开始回雾 / 回雾多久 / 底雾厚度 / 水光留多久 /
     没擦开之前擦过的地方还留几成雾（一抹总带点水汽，擦够那一刻才干透）。
     ⚠ 2026-12-05 用户：「聊天页面是透明的？而不是只显示擦玻璃里的独立页面内容」——
     这一场现在是一整页（固定的窗框＋窗外景），底雾只负责盖住**玻璃这一块**；
     .93 让窗外那点冷光在没擦开时也隐约透上来一点，玻璃才不像一块灰板。 */
  var FOG_R = 22, FOG_IDLE_MS = 2200, FOG_REFOG_MS = 5200, FOG_A = 1, FOG_SHEEN_MS = 1000, FOG_WET = .86;
  var FOG_COVER = .92, FOG_MIN_PX = 420, FOG_MIN_MS = 600;   /* 字格子带到这么多 ＋ 累计擦够这么长 ＋ 开擦够这么久 ＝ 擦开了 */

  /* ---------- 小工具 ---------- */
  function dayKey() { return new Date().toDateString(); }
  /* 本机节奏账：{ d: 日子, n: {cid:今天跟了几回}, last: {cid:上回时刻}, fog: {cid:{n,at}} }。
     每次读都重新解析（不缓存）：APK 主窗与小窗是两份内存，盘上那一份才是共同的。 */
  function logGet() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(LOG_KEY) || 'null'); } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || o.d !== dayKey()) o = { d: dayKey(), n: {}, last: {}, fog: {} };
    if (!o.n || typeof o.n !== 'object') o.n = {};
    if (!o.last || typeof o.last !== 'object') o.last = {};
    if (!o.fog || typeof o.fog !== 'object') o.fog = {};
    return o;
  }
  function logPut(o) { try { localStorage.setItem(LOG_KEY, JSON.stringify(o)); } catch (e) {} }
  function logDrop() { try { localStorage.removeItem(LOG_KEY); } catch (e) {} }

  function pctOf(cid, key, def) {
    var v = NaN;
    try { v = Number(XZ.settingsOf(cid)[key]); } catch (e) { v = NaN; }
    return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : def;
  }
  function groupOf(cid) { return !!(XZ.isGroup && XZ.isGroup(cid)); }
  function callBusy() {
    try { return !!(XZ.callState && XZ.callState()); } catch (e) { return false; }
  }
  /* 通话是不是**真摆在眼前**（整页那一张 .call-ov）——玻璃页只让它，不看「这一通还在不在」。
     2026-12-05 用户：「玻璃点开会自动关闭啊，无法正常显示」——通话收成一枚小卡
     （.call-mini，ov.hidden=true 还留在 DOM 里）之后，callBusy() 照样为真、
     `.call-ov` 那条选择器也照样命中 hidden 的壳：手动点开的玻璃在守卫钟 700ms 那一拍
     被收掉，读起来就是「点开就自己关了」。小卡是浮标、视频舞台只是聊天页上半屏，
     都不挡这一页；只有整页通话真亮着（来电/全屏通话，z140 压在玻璃上）才让位。 */
  function callCovering() {
    var ov = document.querySelector('.call-ov');
    return !!(ov && !ov.hidden && ov.offsetParent !== null);
  }
  function floatPage() { return !!(XZ.floatPage && XZ.floatPage()); }
  function weatherNow() { return (XZ.weather && XZ.weather.weather) ? (XZ.weather.weather() || 'none') : 'none'; }
  /* 这块玻璃上现在是雪还是雾（2026-12-05 用户：「玻璃上还是要可以有雪，在雪的玻璃上擦
     和在雾气上擦玻璃 2 种不是更合理吗？」）：下雪／雪光的档位落雪，薄雾起雾。
     老卡没有 kind 一律当雾（零迁移）。 */
  function glassKind() {
    var t = weatherNow();
    return (t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow') ? 'snow' : 'fog';
  }
  function snowStepOk(t) { return t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow'; }
  function wetStepOk(t) { return t === 'rain' || t === 'storm' || t === 'sleet' || t === 'afterrain'; }
  function kindOk(kind, t) {
    return (kind === 'rain' || kind === 'drop') ? wetStepOk(t) : snowStepOk(t);
  }
  function atmoEl() { return document.querySelector('.atmo'); }
  function inChat(cid) { return XZ.view === 'chuanxun' && (!cid || (XZ.contactId && XZ.contactId() === cid)); }
  function findMsg(cid, mid) {
    if (!mid || !XZ.chat) return null;
    var ms = XZ.chat(cid).msgs || [];
    for (var i = 0; i < ms.length; i++) if (ms[i] && ms[i].id === mid) return ms[i];
    return null;
  }
  /* 这一位的精神体是什么：猫／兔／狐。spirit.js 是懒加载的（长按头像才取），
     没加载时直接读 data.spirit 里那一份设定；读不到一律当猫。 */
  function speciesOf(cid) {
    var sp = '';
    try { if (XZ.Spirit && XZ.Spirit.cfg) sp = XZ.Spirit.cfg(cid).species; } catch (e) { sp = ''; }
    if (sp === 'rabbit' || sp === 'fox') return sp;
    var d = XZ.data && XZ.data.spirit;
    d = d && d[cid];
    return (d && d.species === 'rabbit') ? 'rabbit' : 'cat';
  }

  /* ===========================================================
     ① 一起踩雪／踩水花
     =========================================================== */
  var st = { hits: [], nextRollAt: 0, on: false, cid: '', kind: '', x: 0, y: 0,
    timer: 0, idleT: 0, seq: 0, joins: 0, steps: 0, same: 0 };

  function canJoin(cid, now) {
    if (!cid || groupOf(cid)) return false;
    /* 「一起两分钟」正开着（js/together.js）：TA 已经在你边上，别再让他「自己过来一脚」。 */
    if (XZ.Together && XZ.Together.sessionOn(cid)) return false;
    if (!(XZ.permOn && XZ.permOn('calm', cid))) return false;
    if (XZ.nightOn && XZ.nightOn()) return false;
    if (callBusy()) return false;
    var lg = logGet();
    if ((lg.n[cid] || 0) >= STEP_DAILY) return false;
    var last = lg.last[cid] || 0;
    if (last && now - last < STEP_GAP_MS) return false;
    return true;
  }

  /* winter.js 的 onAtmoDown 在你踩中的那一拍调这里（只报「踩」的那几类）。 */
  function onStep(kind, x, y) {
    if (!STEP_KIND[kind]) return;
    var now = Date.now();
    st.hits.push(now);
    while (st.hits.length && now - st.hits[0] > BURST_MS) st.hits.shift();
    var cid = XZ.contactId ? XZ.contactId() : '';
    /* 「一起两分钟」正在进行（js/together.js）：这一脚归那一场，calm 自己的自动跟随让位——
       不然会冒出两只 TA 各踩各的（一只按会话节奏、一只按这一套概率）。 */
    if (XZ.Together && XZ.Together.sessionOn(cid)) { XZ.Together.onMyStep(cid, x, y); return; }
    if (st.on) {
      if (st.cid === cid) queueFollow(kind, x, y);
      return;
    }
    if (st.hits.length < STEP_MIN || now < st.nextRollAt) return;
    st.nextRollAt = now + ROLL_COOL_MS;
    if (!inChat(cid) || !atmoEl() || !kindOk(kind, weatherNow())) return;
    if (!canJoin(cid, now)) return;
    if (Math.random() * 100 >= pctOf(cid, 'calmStepPct', STEP_PCT)) return;
    join(cid, kind, x, y);
  }

  /* TA 那一脚落在哪：偏在你落点左边 38~108px（TA 的气泡在左边那一侧），
     你踩得贴着左缘时就落到右边；上下各让 44px，别总是并排一条线。
     头顶 90px 是名片与两枚圆钮的地盘，不落进去。 */
  function spotNear(x, y, loose) {
    var a = atmoEl();
    var r = a ? a.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    var off = (loose ? 46 : 38) + Math.random() * (loose ? 60 : 70);
    var dx = (x - off >= r.left + 30) ? -off : off;
    var dy = (Math.random() * 2 - 1) * (loose ? 46 : 44);
    return {
      x: Math.max(r.left + 30, Math.min(r.right - 30, x + dx)),
      y: Math.max(r.top + 90, Math.min(r.bottom - 30, y + dy))
    };
  }

  /* 精神体从 (fx,fy) 走到 to：每 34px 落一枚爪印，左右交替错开一点（步幅），
     爪尖顺着走的方向；在 budget 毫秒左右走完，走完了才踩下那一脚（done）。
     seq 是这一场的流水号：TA 走开／换页会把号抬掉，排着的爪印与那一脚一并作废。 */
  function walk(cid, fx, fy, to, budget, done) {
    var dx = to.x - fx, dy = to.y - fy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var n = Math.max(1, Math.min(16, Math.round(dist / 34)));
    var gap = Math.max(45, Math.min(150, budget / (n + 1)));
    var rot = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    var ux = dist ? dx / dist : 1, uy = dist ? dy / dist : 0;
    var sp = speciesOf(cid);
    var seq = st.seq, side = 1;
    function one(i) {
      setTimeout(function () {
        if (seq !== st.seq || !atmoEl() || !XZ.weather || !XZ.weather.paw) return;
        var t = i / n, off = 5.5 * side;
        side = -side;
        XZ.weather.paw(fx + dx * t - uy * off, fy + dy * t + ux * off, rot + (Math.random() * 14 - 7), sp);
      }, Math.round(gap * i));
    }
    for (var i = 1; i <= n; i++) one(i);
    setTimeout(function () { if (seq === st.seq) done(); }, Math.round(gap * (n + 1)) + 40);
  }

  function taStep(kind, x, y, same) {
    st.steps++;
    if (same) st.same++;
    if (XZ.weather && XZ.weather.taPop) XZ.weather.taPop(x, y, kind, same);
    if (XZ.sound && XZ.sound.taStep) XZ.sound.taStep(kind === 'rain' || kind === 'drop', same);
  }

  function armIdle() {
    clearTimeout(st.idleT);
    st.idleT = setTimeout(function () { if (st.on) leave(true); }, FOLLOW_MS);
  }

  function join(cid, kind, x, y) {
    st.on = true; st.cid = cid; st.kind = kind; st.joins++;
    clearTimeout(st.timer); st.timer = 0;
    var lg = logGet();
    lg.n[cid] = (lg.n[cid] || 0) + 1;
    lg.last[cid] = Date.now();
    logPut(lg);
    var p = spotNear(x, y, true);
    st.x = p.x; st.y = p.y;
    var a = atmoEl(), r = a.getBoundingClientRect();
    walk(cid, r.left - 16, p.y + (Math.random() * 60 - 30), p, 900, function () { taStep(kind, p.x, p.y, false); });
    armIdle();
  }

  /* 你又踩了一下：TA 隔 0.5~1.3 秒也踩一下，落点在你这一脚旁边。
     TA 那一脚还排着时不插队——TA 有自己的节奏，你连点十下他也只跟一两步。 */
  function queueFollow(kind, x, y) {
    st.kind = kind;
    armIdle();
    if (st.timer) return;
    var cid = st.cid, seq = ++st.seq;
    st.timer = setTimeout(function () {
      st.timer = 0;
      if (!st.on || seq !== st.seq) return;
      if (!inChat(cid) || !atmoEl() || !kindOk(kind, weatherNow())) { leave(false); return; }
      var same = Math.random() * 100 < SAME_PCT;
      var p = same ? { x: x, y: y } : spotNear(x, y, false);
      var fx = st.x, fy = st.y;
      st.x = p.x; st.y = p.y;
      walk(cid, fx, fy, p, 520, function () { taStep(kind, p.x, p.y, same); });
    }, 520 + Math.random() * 780);
  }

  /* TA 走开：walkOff＝从现在站的地方踩着爪印走回左边（不出声）。 */
  function leave(walkOff) {
    clearTimeout(st.timer); clearTimeout(st.idleT);
    st.timer = 0; st.idleT = 0;
    if (!st.on) return;
    var cid = st.cid, x = st.x, y = st.y;
    st.on = false; st.cid = '';
    st.seq++;
    if (walkOff && atmoEl() && inChat(cid)) {
      var r = atmoEl().getBoundingClientRect();
      walk(cid, x, y, { x: r.left - 16, y: y + (Math.random() * 80 - 40) }, 700, function () {});
    }
  }

  /* 量具钩子：不掷概率，当场让 TA 过来（落点由调用方给）。 */
  function stepNow(x, y, kind) {
    var cid = XZ.contactId ? XZ.contactId() : '';
    if (!cid || st.on || !atmoEl()) return false;
    var k = STEP_KIND[kind] ? kind : (snowStepOk(weatherNow()) ? 'snow' : 'rain');
    join(cid, k, x, y);
    return true;
  }
  function stepState() {
    return { on: st.on, cid: st.cid, kind: st.kind, x: Math.round(st.x), y: Math.round(st.y),
      joins: st.joins, steps: st.steps, same: st.same, hits: st.hits.length };
  }

  /* ===========================================================
     ② 擦雾看字
     =========================================================== */
  function coldNow() { return COLD[weatherNow()] === 1; }

  /* 这一位名下还挂着一张没擦开的（六小时内）：一次只挂一张。 */
  function pendingFog(cid) {
    var ms = (XZ.chat && XZ.chat(cid).msgs) || [];
    var now = Date.now();
    for (var i = ms.length - 1; i >= 0; i--) {
      var m = ms[i];
      if (!m || m.kind !== 'calm' || !m.calm) continue;
      if (m.calm.status === 'wait' && now - (m.t || 0) < FOG_PENDING_MS) return m;
    }
    return null;
  }

  /* 玻璃上那一句：TA 从自己那本字卡里抽一张（与平时回话同一口 planReply）。
     抽出来的是钥匙（图／语音的本机钥匙）或网址就不写——玻璃上只写字。 */
  function pickLine(cid) {
    var s = '';
    try {
      var plan = XZ.planReply(1, cid, cid) || [];
      s = String(plan[0] || '').replace(/\s+/g, ' ').trim();
    } catch (e) { s = ''; }
    if (!s || s.length > 400) return '';
    if (XZ.isIdbKey ? XZ.isIdbKey(s) : /^idb:/.test(s)) return '';
    if (/^(data:|https?:|blob:|plfile:|pllyr:|dvimg:)/i.test(s)) return '';
    return s;
  }

  function notifyFog(cid, kind) {
    if (!XZ.notify || (!XZ.notify.send && !XZ.notifyFor)) return;
    var o = {
      title: XZ.contactName ? XZ.contactName(cid) : '',
      body: (kind === 'snow' ? SNOW_TEXT : FOG_TEXT) + ' · 擦开看',
      src: 'chat',
      uid: 'chat:' + cid,
      cid: cid,
      action: function () { if (XZ.notify.openChat) XZ.notify.openChat(cid); }
    };
    try {
      if (XZ.view === 'chuanxun' && XZ.notifyFor) XZ.notifyFor('chuanxun', o);
      else XZ.notify.send(o);
    } catch (e) {}
  }

  /* 正开着聊天、手没在输入框里、面前没挡着别的层：卡落下来 0.65 秒后雾自己蒙上来。
     不满足就只留卡，等人点「擦开看」。 */
  function maybeAutoOpen(cid, mid) {
    setTimeout(function () {
      if (!inChat(cid) || floatPage()) return;
      if (fog) return;
      var ae = document.activeElement;
      if (ae && ae.closest && ae.closest('input,textarea,[contenteditable="true"]')) return;
      if (document.querySelector('.ov,.sheet-full,.call-ov,.call-mini,.drawer-ov,.sel-mode,.msg-menu')) return;
      if (callBusy()) return;
      fogOpen(mid, true);
    }, 650);
  }

  /* TA 主动开口那一拍（core 的 asTick，紧跟「出问卷」那一掷）：中了就由这张卡顶掉
     那一句普通开口，这一拍算他的。force＝不掷概率（手动入口／量具）。 */
  function fogTick(cid, force) {
    /* 设置在 XZ.data.settings（站里没有 XZ.settings 这个全局——别照 asTick 那行顺手写错）。 */
    if (!XZ.data || !XZ.data.settings || !XZ.chat || !XZ.planReply) return false;
    if (!cid || groupOf(cid)) return false;
    if (!(XZ.permOn && XZ.permOn('calm', cid))) return false;
    if (XZ.nightOn && XZ.nightOn()) return false;
    if (callBusy()) return false;
    if (pendingFog(cid)) return false;
    var lg = logGet();
    var f = lg.fog[cid] || (lg.fog[cid] = { n: 0, at: 0 });
    if ((f.n || 0) >= FOG_DAILY) return false;
    if (f.at && Date.now() - f.at < FOG_GAP_MS) return false;
    if (!force) {
      var pct = pctOf(cid, 'calmFogPct', FOG_PCT);
      if (pct <= 0 || Math.random() * 100 >= pct) return false;
    }
    var line = pickLine(cid);
    if (!line) return false;
    f.n = (f.n || 0) + 1; f.at = Date.now();
    logPut(lg);
    fogPlace(cid, line);
    return true;
  }

  /* 真把一张擦玻璃卡落下来（自动与手动共用这一口）。
     2026-12-05：落卡时把「这一场是雪还是雾」记进 payload（m.calm.kind）——
     卡面、全屏页、提示话与擦声都按它走；老卡没有这一格，渲染时按雾处理。 */
  function fogPlace(cid, line) {
    var kind = glassKind();
    var m = XZ.push('ta', kind === 'snow' ? SNOW_TEXT : FOG_TEXT,
      { kind: 'calm', calm: { toy: 'fog', kind: kind, text: line, status: 'wait', at: Date.now() } }, cid);
    if (XZ.touch) XZ.touch();
    notifyFog(cid, kind);
    maybeAutoOpen(cid, m.id);
    return m;
  }

  /* ---------- 手动入口（2026-12-05 用户：「没有用户主动用这个功能的按钮」） ----------
     抽屉顶上那枚「一起解压」点开的两个动作。⚠ 手动**不看**概率／两回间隔／一天几回——
     那几道闸拦的是「TA 自己来」，不该拦你亲手叫他；所以手动也不写那本自动节奏账
     （不占「TA 今天自己来过几回」的额度）。仍然守：群聊不参与、一次只挂一张、
     字卡库空着不硬编。不再挑天气：踩一脚在当前不是可踩天气时自动切到雪天再踩，
     擦玻璃任何天气都能擦（雪天落雪玻璃，其余档位起雾玻璃）。
     返回 {ok:true,…} 或 {ok:false, why:'group'|'perm'|'nopage'|'pending'|'empty'}。 */
  function stepWeatherOk(t) { return snowStepOk(t) || wetStepOk(t); }
  /* 手动踩一脚/踩水花：不能踩的天气直接切到雪天（用户 2026-12-23：不要因为天气点不了）。 */
  function ensureStepWeather() {
    if (stepWeatherOk(weatherNow())) return false;
    try {
      if (XZ.weather && XZ.weather.setWeather) {
        XZ.weather.setWeather('snow');
        /* 自动天气（跟真实天气／昼夜）会盖掉手动档：切回手动再设一次，动作才能真踩得到。 */
        if (!stepWeatherOk(weatherNow()) && XZ.weather.setAuto) {
          XZ.weather.setAuto('manual');
          XZ.weather.setWeather('snow');
        }
      }
    } catch (e) {}
    return true;
  }
  function stepWhy(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return 'nocid';
    if (groupOf(cid)) return 'group';
    if (!(XZ.permOn && XZ.permOn('calm', cid))) return 'perm';
    if (!inChat(cid)) return 'nopage';
    return '';
  }
  function stepManual(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var why = stepWhy(cid);
    if (why) return { ok: false, why: why };
    ensureStepWeather();
    if (!atmoEl()) return { ok: false, why: 'nopage' };
    var r = atmoEl().getBoundingClientRect();
    /* 落点给屏幕中下部：底栏上方、名片下面，看得见又不压字（join 自己再偏到一侧）。 */
    var x = r.left + r.width * (0.34 + Math.random() * 0.26);
    var y = r.top + r.height * (0.56 + Math.random() * 0.16);
    var wt = weatherNow();
    /* 天气名归一到踩踏音/判定的四种：雷雨、雨后走雨那一套，雪光、小雪、雨夹雪走雪那一套。 */
    var kind = STEP_KIND[wt] ? wt : (snowStepOk(wt) ? 'snow' : 'rain');
    /* 人已经在跟着走：再按一下＝他又踩一脚（走过去的距离短，不重开一场）。 */
    if (st.on) { queueFollow(kind, x, y); return { ok: true, kind: kind, again: true }; }
    join(cid, kind, x, y);
    return { ok: true, kind: kind };
  }
  function fogWhy(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return 'nocid';
    if (groupOf(cid)) return 'group';
    if (!(XZ.permOn && XZ.permOn('calm', cid))) return 'perm';
    /* 挂着一张「还没擦开」的卡时照旧拦；只有通话中例外（2026-12-07 用户：
       「擦玻璃在打电话时打不开」）：通话里 maybeAutoOpen 让位，卡会一直停在 wait，
       这时点这一行该把那一张直接擦开，而不是报「上一张还没擦开」。 */
    if (pendingFog(cid) && !callBusy()) return 'pending';
    if (!pickLine(cid)) return 'empty';
    return '';
  }
  function fogManual(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!XZ.data || !XZ.data.settings || !XZ.chat || !XZ.planReply) return { ok: false, why: 'off' };
    if (groupOf(cid)) return { ok: false, why: 'group' };
    if (!(XZ.permOn && XZ.permOn('calm', cid))) return { ok: false, why: 'perm' };
    /* 整页通话压着时先把这一通收成小卡（2026-12-07）：玻璃页 z100 在通话页 z140 之下，
       不收就只会「点开又没了」。小卡继续接着打，玻璃也能用。 */
    if (callCovering() && XZ.callFold) { try { XZ.callFold(); } catch (e) {} }
    var pend = pendingFog(cid);
    if (pend) {
      /* 通话中：把那张 wait 的卡直接擦开（上面 fogWhy 已放行这一行）。 */
      if (callBusy()) {
        var opened = fogOpen(pend.id, false);
        return opened ? { ok: true, mid: pend.id, text: pend.calm && pend.calm.text, opened: true }
          : { ok: false, why: 'pending' };
      }
      return { ok: false, why: 'pending' };
    }
    var line = pickLine(cid);
    if (!line) return { ok: false, why: 'empty' };
    var m = fogPlace(cid, line);
    return { ok: true, mid: m.id, text: line };
  }

  /* ---------- 聊天里的卡 ---------- */
  /* 还没擦开的卡**不把正文写进 DOM**：只画一行磨砂的「擦开看」。
     擦开后正文留在卡上（data-ta-skip：那是 TA 的话，不换称呼）。
     小窗页只给看：不挂 data-calm-open，点了没动作。 */
  function render(m) {
    var c = m && m.calm;
    if (!c || c.toy !== 'fog') {
      return '<div class="msg-bubble">' + XZ.esc('[擦雾] ' + ((m && m.text) || '')) + '</div>';
    }
    var done = c.status === 'done';
    var snow = c.kind === 'snow';
    var cid = XZ.contactId ? XZ.contactId() : '';
    var cap = done ? '擦开了'
      : XZ.ta(snow ? 'TA 在霜上写了一句' : 'TA 在雾上写了一句', cid);
    return '<div class="msg-bubble calmc' + (done ? ' done' : '') + (snow ? ' is-snow' : ' is-fog') + '"' +
      (floatPage() ? '' : ' data-calm-open="' + XZ.esc(m.id || '') + '" role="button" tabindex="0"') +
      ' data-calm-status="' + (done ? 'done' : 'wait') + '"' +
      ' data-calm-kind="' + (snow ? 'snow' : 'fog') + '"' +
      ' aria-label="' + (done ? '再擦一次' : '擦开看') + '">' +
      '<div class="calmc-pane">' +
      '<span class="calmc-sky" aria-hidden="true"></span>' +
      '<span class="calmc-frost" aria-hidden="true"></span>' +
      '<span class="calmc-gloss" aria-hidden="true"></span>' +
      (done
        ? '<b class="calmc-line" data-ta-skip="1">' + XZ.esc(c.text || '') + '</b>'
        : '<b class="calmc-line is-hidden" aria-hidden="true">擦开看</b>') +
      '</div>' +
      '<div class="calmc-ft"><span class="calmc-cap">' + XZ.esc(cap) + '</span>' +
      '<span class="calmc-go">' + (done ? '再擦一次' : '擦开看') + '</span></div>' +
      '</div>';
  }

  /* ---------- 擦玻璃这一场 ----------
     2026-12-05 用户：「擦玻璃为什么聊天页面是透明的？而不是只显示擦玻璃里的独立页面内容」
     「这个玻璃的卡片也根本不像玻璃」「玻璃上还是要可以有雪，在雪的玻璃上擦和在雾气上擦玻璃 2 种」。
     重做后的口径：
       · 这一场是**独立的一整页**（固定层＋窗框＋窗外景），背后不再透出聊天；画布只铺玻璃面，
         窗外那点冷光从底雾里隐约透上来，玻璃才不像一块灰板；
       · 两种玻璃：下雪天是「落雪的玻璃」（白霜雪毯＋雪堆＋四角冰花），其余冷天是
         「起雾的玻璃」（凝雾厚薄＋细水珠＋旧水痕）；卡面与全屏页用同一个 kind；
       · 擦过的地方留在一张「擦痕蒙版」上（不是每帧重放几百个点）：蒙版整体慢慢回雾——
         手停 FOG_IDLE_MS 后 FOG_REFOG_MS 内合上；再碰一下 180ms 内都回来（上一笔不白擦）；
       · 擦痕带一道一秒内退掉的水光；雾版边上会挂水珠往下淌，雪版会掉雪屑；
       · 「擦开」＝字占的格子 ≥ FOG_COVER 都带到 **且** 累计擦过 ≥ FOG_MIN_PX **且** 开擦 ≥ FOG_MIN_MS
         ——以前只看字那几行，短句一抹就 100%，这就是「才擦一点点就擦完」；
       · 字随擦随现（--reveal 跟着覆盖率走），全擦开那一刻雾散（模糊＋淡出）、字吸一口气立起来。 */
  var fog = null;    /* { el, pane, cv, ctx, mask, mctx, sp, hint, mid, cid, kind, grid, base, brush, trail, drops, crumbs, … } */

  function fogActive() { return (fog && fog.el && fog.el.isConnected) ? fog.mid : ''; }

  function hazeOf(f) {
    var v = '';
    try { v = getComputedStyle(f.el).getPropertyValue('--calm-haze'); } catch (e) { v = ''; }
    v = String(v || '').trim();
    return /^\d{1,3},\s*\d{1,3},\s*\d{1,3}$/.test(v) ? v.replace(/\s/g, '') : '233,237,240';
  }

  /* 夜里雾色是深的：同样一道白水光会变成一条亮杠，按雾色亮度打折。 */
  function hazeDark(f) {
    var p = hazeOf(f).split(',');
    return (+p[0] * .299 + +p[1] * .587 + +p[2] * .114) < 120;
  }

  /* 细颗粒瓦片（只做一次）：真雾近看不是一色的，有细纹。 */
  var fogGrain = null;
  function grainTile() {
    if (fogGrain) return fogGrain;
    var s = 96, c = document.createElement('canvas');
    c.width = s; c.height = s;
    var g = c.getContext('2d'), im = g.createImageData(s, s), d = im.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = 96 + ((Math.random() * 104) | 0);
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    fogGrain = c;
    return c;
  }

  /* 凝雾上的细水珠：一圈很淡的灰边＋一点偏左上的高光。边上的更密（雾先结在玻璃边上）。 */
  function fogDroplets(g, w, h) {
    var n = Math.min(260, Math.max(36, Math.round(w * h / 4200)));
    for (var i = 0; i < n; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      if (Math.random() < .42) {
        var pad = Math.random() * Math.min(w, h) * .17, edge = (Math.random() * 4) | 0;
        if (edge === 0) x = pad; else if (edge === 1) x = w - pad;
        else if (edge === 2) y = pad; else y = h - pad;
      }
      var r = .7 + Math.random() * 1.9;
      g.beginPath(); g.arc(x, y, r, 0, 6.2832);
      g.fillStyle = 'rgba(116,136,154,.16)'; g.fill();
      g.beginPath(); g.arc(x - r * .3, y - r * .34, Math.max(.35, r * .38), 0, 6.2832);
      g.fillStyle = 'rgba(255,255,255,.82)'; g.fill();
    }
  }

  /* 冰花：从角上往里长的几枝（雪版）。画在霜面上，宁淡不浓。 */
  function fogFern(g, x, y, ang, len, depth) {
    if (depth <= 0 || len < 3) return;
    var x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
    g.strokeStyle = 'rgba(255,255,255,' + (.24 + depth * .06).toFixed(2) + ')';
    g.lineWidth = Math.max(.6, depth * .5);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    fogFern(g, x2, y2, ang, len * .56, depth - 1);
    fogFern(g, x2, y2, ang - .64, len * .44, depth - 1);
    fogFern(g, x2, y2, ang + .64, len * .44, depth - 1);
  }

  /* 底雾／底雪：只画一次收进离屏画布，每一帧整张贴回来。 */
  function fogBase(f, w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * f.dpr));
    c.height = Math.max(1, Math.round(h * f.dpr));
    var g = c.getContext('2d');
    g.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    var rgb = hazeOf(f), i, gr, lg;
    if (f.kind === 'snow') {
      /* ── 落雪的玻璃：一整片白霜雪毯，底部雪堆，四角冰花 ── */
      g.fillStyle = 'rgba(238,246,252,1)';
      g.fillRect(0, 0, w, h);
      /* 雪不是一色平涂：几团更厚、几团薄到透出夜色 */
      for (i = 0; i < 6; i++) {
        var sx = ((i * 0.41 + 0.09) % 1) * w, sy = ((i * 0.57 + 0.17) % 1) * h;
        var sr = Math.min(w, h) * (0.22 + (i % 3) * 0.08);
        gr = g.createRadialGradient(sx, sy, 0, sx, sy, sr);
        gr.addColorStop(0, 'rgba(255,255,255,.62)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
      }
      /* 底部雪堆：一条起伏的厚边（窗台积起来的雪） */
      var driftY = h - Math.max(24, h * 0.075);
      g.beginPath();
      g.moveTo(0, h);
      g.lineTo(0, driftY);
      for (var x = 0; x <= w; x += Math.max(12, w / 16)) {
        var y = driftY - (Math.sin(x * .021 + 1.7) * .5 + .5) * Math.min(30, h * .055);
        g.lineTo(x, y);
      }
      g.lineTo(w, h);
      g.closePath();
      g.fillStyle = 'rgba(255,255,255,.97)';
      g.fill();
      /* 雪堆上沿的一线冷影，白才立得起来 */
      g.strokeStyle = 'rgba(158,180,199,.20)';
      g.lineWidth = 1.6;
      g.stroke();
      /* 四边更厚：雪先压住框 */
      gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7);
      gr.addColorStop(0, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(255,255,255,.72)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      /* 四角冰花 */
      var fs = Math.min(w, h);
      fogFern(g, 0, 0, .34, fs * .17, 4);
      fogFern(g, w, 0, Math.PI - .34, fs * .15, 4);
      fogFern(g, 0, h, -.28, fs * .14, 3);
      fogFern(g, w, h, Math.PI + .28, fs * .13, 3);
      /* 雪粒：小、白、带一点灰影，近看才不是一张白纸 */
      for (i = 0; i < 160; i++) {
        var px = Math.random() * w, py = Math.random() * h, pr = .6 + Math.random() * 1.9;
        g.beginPath(); g.arc(px, py, pr, 0, 6.2832);
        g.fillStyle = 'rgba(160,184,208,.26)'; g.fill();
        g.beginPath(); g.arc(px - pr * .2, py - pr * .2, Math.max(.35, pr * .62), 0, 6.2832);
        g.fillStyle = 'rgba(255,255,255,.9)'; g.fill();
      }
    } else {
      /* ── 起雾的玻璃：厚薄不均的凝雾，边上先起雾，留几道旧水痕 ── */
      g.fillStyle = 'rgba(' + rgb + ',' + FOG_A + ')';
      g.fillRect(0, 0, w, h);
      for (i = 0; i < 7; i++) {
        var cx = ((i * 0.37 + 0.11) % 1) * w, cy = ((i * 0.61 + 0.23) % 1) * h;
        var rr = Math.min(w, h) * (0.22 + (i % 3) * 0.07);
        gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
        gr.addColorStop(0, 'rgba(' + rgb + ',.20)');
        gr.addColorStop(1, 'rgba(' + rgb + ',0)');
        g.fillStyle = gr;
        g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2);
      }
      /* 细颗粒 */
      try {
        g.globalAlpha = .14; g.globalCompositeOperation = 'overlay';
        g.fillStyle = g.createPattern(grainTile(), 'repeat');
        g.fillRect(0, 0, w, h);
      } catch (e) {}
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      /* 四边更厚（玻璃边先起雾） */
      gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.22, w / 2, h / 2, Math.max(w, h) * 0.72);
      gr.addColorStop(0, 'rgba(' + rgb + ',0)');
      gr.addColorStop(1, 'rgba(' + rgb + ',.26)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      /* 早先淌过的三道水痕：细、淡，像有人哈过气又化开了一点。
         ⚠ 不能用 destination-out 挖穿底雾：底下那句字会从三条细缝里漏出黑笔画
         （2026-12-05 用户：「没擦前还是能看清内容」——那几条就是漏出来的字）。
         改成在雾面上画一道略深的冷线，不透明、不漏字。 */
      g.globalCompositeOperation = 'source-over';
      g.lineCap = 'round';
      var dripRgb = hazeDark(f) ? '255,255,255' : '186,202,216';
      for (i = 0; i < 3; i++) {
        var dx = w * (0.17 + i * 0.335), dy = h * (0.1 + (i % 2) * 0.19), len = h * (0.1 + (i % 3) * 0.055);
        lg = g.createLinearGradient(0, dy, 0, dy + len);
        lg.addColorStop(0, 'rgba(' + dripRgb + ',.20)');
        lg.addColorStop(1, 'rgba(' + dripRgb + ',0)');
        g.strokeStyle = lg; g.lineWidth = 2.5 + i * 1.2;
        g.beginPath(); g.moveTo(dx, dy); g.lineTo(dx + 1.6, dy + len); g.stroke();
      }
      /* 细水珠：这是「玻璃」而不是「灰板」的关键一笔 */
      fogDroplets(g, w, h);
    }
    /* 斜过来的一道反光（两种玻璃共用；雪面反光弱一点） */
    lg = g.createLinearGradient(0, 0, w * .72, h * .6);
    lg.addColorStop(0, 'rgba(255,255,255,' + (f.kind === 'snow' ? .20 : .12) + ')');
    lg.addColorStop(.42, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.fillRect(0, 0, w, h);
    return c;
  }

  /* 笔刷：一枚软边的圆（中心最实、边缘渐无），盖进擦痕蒙版。画成 2 倍大，贴的时候缩回 CSS 尺寸。 */
  function fogBrush() {
    var s = FOG_R * 4, c = document.createElement('canvas');
    c.width = s; c.height = s;
    var g = c.getContext('2d');
    var gr = g.createRadialGradient(FOG_R * 2, FOG_R * 2, 0, FOG_R * 2, FOG_R * 2, FOG_R * 2);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(.5, 'rgba(0,0,0,.92)');
    gr.addColorStop(.82, 'rgba(0,0,0,.46)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    return c;
  }

  /* 「擦开」怎么算：按字真正占的那几行铺格子（约 16×12 一格）。要把每一格都带到。
     坐标是**玻璃面局部**的（全屏页里画布不再从 0,0 铺到聊天页顶）。 */
  function fogGrid(f) {
    var pane = f.pane || f.cv, er = pane.getBoundingClientRect(), cells = [];
    try {
      var rg = document.createRange();
      rg.selectNodeContents(f.sp);
      var rs = rg.getClientRects();
      for (var i = 0; i < rs.length; i++) {
        var r = rs[i];
        if (!r.width || !r.height) continue;
        var cols = Math.max(3, Math.round(r.width / 16)), rows = Math.max(2, Math.round(r.height / 12));
        for (var c = 0; c < cols; c++) {
          for (var q = 0; q < rows; q++) {
            cells.push({ x: r.left - er.left + (c + .5) * r.width / cols,
              y: r.top - er.top + (q + .5) * r.height / rows, on: false });
          }
        }
      }
    } catch (e) {}
    f.grid = cells;
  }

  /* 玻璃上的整句不截断：句子长就把字号从 21px 往下收，直到整句落在玻璃面里。 */
  function fogFit(f) {
    var tx = f.tx, pane = f.pane;
    if (!tx || !pane) return;
    var ph = Math.max(1, pane.clientHeight);
    var maxH = Math.max(80, ph * .84);
    var size = 21;
    tx.style.fontSize = size + 'px';
    while (size > 9 && tx.scrollHeight > maxH + 1) {
      size -= 1;
      tx.style.fontSize = size + 'px';
    }
    f.txSize = size;
  }

  /* 量尺寸：画布只铺玻璃面（窗框里面的那一块）。键盘弹起、横竖屏都会改这个盒子——
     守卫钟每一拍顺手量一次，没变就什么都不做。 */
  function fogLayout(f) {
    var pane = f.pane;
    if (!pane || !pane.isConnected) return;
    var w = Math.max(1, Math.round(pane.clientWidth)), h = Math.max(1, Math.round(pane.clientHeight));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === f.w && h === f.h && dpr === f.dpr && f.base) return;
    f.w = w; f.h = h; f.dpr = dpr;
    f.cv.width = Math.round(w * dpr);
    f.cv.height = Math.round(h * dpr);
    f.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!f.mask) { f.mask = document.createElement('canvas'); f.mctx = f.mask.getContext('2d'); }
    f.mask.width = f.cv.width;
    f.mask.height = f.cv.height;
    f.mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    f.base = fogBase(f, w, h);
    f.sheenK = hazeDark(f) ? .36 : 1;
    if (!f.brush) f.brush = fogBrush();
    fogFit(f);
    fogGrid(f);
    /* 尺寸一变，蒙版跟着清空：擦过的账也要归零，不然会「看不见的进度」把字判成擦开。 */
    if (f.maskA > 0 || f.len > 0) fogReset(f);
    fogPaint(f, performance.now());
  }

  /* 水珠往下淌：在蒙版上清出一条细道（destination-out 的反面＝往蒙版里画），自己越淌越小。 */
  function dropStep(f, now, dt) {
    var m = f.mctx;
    if (!m) { f.drops = []; return; }
    m.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    m.globalCompositeOperation = 'source-over';
    m.globalAlpha = 1;
    m.lineCap = 'round';
    var live = [];
    for (var i = 0; i < f.drops.length; i++) {
      var d = f.drops[i], age = (now - d.t) / 1000;
      if (age > 2.6 || d.r < .9 || d.y > f.h + 8) continue;
      live.push(d);
      d.vy = Math.min(150, d.vy + 230 * dt);
      var ny = d.y + d.vy * dt;
      m.strokeStyle = 'rgba(0,0,0,' + (.78 * Math.min(1, d.r / 2.4)).toFixed(3) + ')';
      m.lineWidth = d.r * 1.25;
      m.beginPath(); m.moveTo(d.x, d.y); m.lineTo(d.x, ny); m.stroke();
      d.y = ny;
      d.r -= .22 * dt;
    }
    f.drops = live;
  }

  function paintDrops(f, g) {
    for (var i = 0; i < f.drops.length; i++) {
      var d = f.drops[i], r = Math.max(.6, d.r);
      var gr = g.createRadialGradient(d.x - r * .35, d.y - r * .4, r * .1, d.x, d.y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.85)');
      gr.addColorStop(.55, 'rgba(255,255,255,.22)');
      gr.addColorStop(1, 'rgba(80,100,120,.18)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(d.x, d.y, r, 0, 6.2832); g.fill();
    }
  }

  /* 雪版专有：抹下来的雪屑，落一段、淡掉（雾版不掉屑）。 */
  function crumbStep(f, now, dt) {
    var live = [];
    for (var i = 0; i < f.crumbs.length; i++) {
      var c = f.crumbs[i], age = (now - c.t) / 1000;
      if (age > .9 || c.y > f.h + 6) continue;
      live.push(c);
      c.vy = Math.min(120, c.vy + 160 * dt);
      c.y += c.vy * dt;
      c.x += c.vx * dt;
    }
    f.crumbs = live;
  }

  function paintCrumbs(f, g) {
    for (var i = 0; i < f.crumbs.length; i++) {
      var c = f.crumbs[i], a = .85 * Math.max(0, 1 - (performance.now() - c.t) / 900);
      if (a <= .01) continue;
      g.beginPath(); g.arc(c.x, c.y, c.r, 0, 6.2832);
      g.fillStyle = 'rgba(255,255,255,' + a.toFixed(3) + ')'; g.fill();
      g.beginPath(); g.arc(c.x + c.r * .2, c.y + c.r * .25, c.r * .55, 0, 6.2832);
      g.fillStyle = 'rgba(180,200,218,' + (a * .35).toFixed(3) + ')'; g.fill();
    }
  }

  /* 每一帧：底雾／底雪 → 按蒙版挖掉（蒙版整体淡出＝回雾）→ 水光 → 水珠／雪屑。 */
  function fogPaint(f, now) {
    var g = f.ctx, i;
    g.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, f.w, f.h);
    if (f.base) g.drawImage(f.base, 0, 0, f.w, f.h);
    if (f.mask && f.maskA > .002) {
      /* 没擦开之前擦过的地方留一层水汽（FOG_WET），擦够那一刻才干透 */
      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = Math.min(1, f.maskA * (f.done ? 1 : FOG_WET));
      g.drawImage(f.mask, 0, 0, f.w, f.h);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    if (f.trail.length) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      var live = [], sk = f.sheenK, i2 = 0;
      /* 水光按「连着的一段」一次描成：一段一段分别描，接头处圆头叠圆头会叠出两三倍亮（一条白杠）。 */
      while (i2 < f.trail.length) {
        var s = f.trail[i2], age = (now - s.t) / FOG_SHEEN_MS;
        if (age >= 1) { i2++; continue; }
        var j = i2, k = 1 - age;
        live.push(s);
        while (j + 1 < f.trail.length) {
          var nx = f.trail[j + 1], nage = (now - nx.t) / FOG_SHEEN_MS;
          if (nage >= 1 || Math.abs(nx.x1 - f.trail[j].x2) > .5 || Math.abs(nx.y1 - f.trail[j].y2) > .5) break;
          j++; live.push(nx);
          if (1 - nage < k) k = 1 - nage;
        }
        k = k * k * f.maskA * sk;
        g.strokeStyle = 'rgba(255,255,255,' + (.16 * k).toFixed(3) + ')';
        g.lineWidth = FOG_R * 1.1;
        g.beginPath(); g.moveTo(s.x1, s.y1);
        for (i = i2 + 1; i <= j; i++) g.lineTo(f.trail[i].x2, f.trail[i].y2);
        if (j === i2) g.lineTo(s.x2, s.y2);
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,' + (.11 * k).toFixed(3) + ')';
        g.lineWidth = FOG_R * .42;
        g.stroke();
        i2 = j + 1;
      }
      f.trail = live;
    }
    if (f.kind === 'snow') paintCrumbs(f, g);
    paintDrops(f, g);
  }

  function fogFrame(f) {
    f.raf = 0;
    if (fog !== f || !f.el.isConnected) return;
    var now = performance.now();
    var dt = Math.min(.06, (now - (f.tick || now - 16)) / 1000);
    f.tick = now;
    var anim = false;
    /* 擦过了（这一笔刚落、或回雾到一半又碰了一下）：整片擦痕 180ms 内显回来。
       ⚠ 只看「手按着」会漏：一抹就抬手的那一两帧里若没赶上动画帧，maskA 停在 0，
         这一笔就永远显不出来（快甩一下＝白擦）。所以只要落过笔就一直涨到满。 */
    if (!f.done && !f.refog && f.maskA > 0 && f.maskA < 1) {
      f.maskA = Math.min(1, f.maskA + dt * 1000 / 180);
      anim = true;
    }
    /* 手停了一会儿（fogArmIdle 叫起来的）：整片擦痕一起慢慢合上 */
    if (!f.done && f.refog && !f.down && f.maskA > 0) {
      f.maskA = Math.max(0, f.maskA - dt * 1000 / FOG_REFOG_MS);
      if (f.maskA <= 0) fogReset(f); else { anim = true; fogHint(f); }
    }
    if (f.drops.length) { dropStep(f, now, dt); if (f.drops.length) anim = true; }
    if (f.crumbs.length) { crumbStep(f, now, dt); if (f.crumbs.length) anim = true; }
    if (f.trail.length && !f.done) anim = true;
    if (now - f.painted >= 30) { f.painted = now; fogPaint(f, now); }
    if (anim || now - f.painted < 30) f.raf = requestAnimationFrame(function () { fogFrame(f); });
    else fogPaint(f, now);
  }
  function fogKick(f) {
    if (!f.raf) f.raf = requestAnimationFrame(function () { fogFrame(f); });
  }
  /* 手抬起来后：过 FOG_IDLE_MS 没再碰，就把回雾那段叫起来（平时不空转 rAF）。 */
  function fogArmIdle(f) {
    clearTimeout(f.idleT);
    f.idleT = setTimeout(function () {
      f.idleT = 0;
      if (fog !== f || f.done || f.down) return;
      f.refog = true;
      fogKick(f);
    }, FOG_IDLE_MS + 30);
  }

  /* 回雾回满：擦过的账归零（蒙版清空、格子全灭、行程与计时重来）。 */
  function fogReset(f) {
    if (f.mctx) f.mctx.clearRect(0, 0, f.w, f.h);
    f.maskA = 0; f.refog = false; f.len = 0; f.t0 = 0; f.cover = 0; f.coverShown = -1; f.dropAcc = 0;
    if (f.grid) for (var i = 0; i < f.grid.length; i++) f.grid[i].on = false;
    f.el.style.setProperty('--reveal', '0');
    f.hint.textContent = f.kind === 'snow' ? '把玻璃上的雪抹开' : '用手指把雾擦开';
    if (f.raf) fogKick(f);
  }

  function fogPush(f, x, y, now, seg) {
    var m = f.mctx;
    if (m && f.brush) {
      m.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
      m.globalCompositeOperation = 'source-over';
      m.globalAlpha = 1;
      m.drawImage(f.brush, x - FOG_R, y - FOG_R, FOG_R * 2, FOG_R * 2);
    }
    f.len += seg || 0;
    var g = f.grid, rr = FOG_R * .72;
    if (!g || !g.length) return;
    for (var i = 0; i < g.length; i++) {
      var c = g[i], dx = c.x - x, dy = c.y - y;
      if (dx * dx + dy * dy <= rr * rr) c.on = true;
    }
  }

  function fogHint(f) {
    var snow = f.kind === 'snow', t;
    if (f.done) t = '擦开了';
    else if (f.refog) t = snow ? '雪又盖回来了 · 接着擦' : '雾又合上来了 · 接着擦';
    else if (!f.wiped) t = snow ? '把玻璃上的雪抹开' : '用手指把雾擦开';
    else if (f.cover >= FOG_COVER) t = '字露出来了 · 再抹两下把玻璃擦干';
    else t = (f.cover >= .6 ? '快看到了，再擦擦'
      : (snow ? '接着擦 · 字还在雪里' : '接着擦 · 字还在雾里'));
    if (f.hint.textContent !== t) f.hint.textContent = t;
  }

  function fogProgress(f, now) {
    var g = f.grid, on = 0, i;
    if (g && g.length) for (i = 0; i < g.length; i++) if (g[i].on) on++;
    f.cover = (g && g.length) ? on / g.length : 0;
    if (Math.abs(f.cover - f.coverShown) >= .05) {
      f.coverShown = f.cover;
      f.el.style.setProperty('--reveal', f.cover.toFixed(2));
    }
    fogHint(f);
    if (f.cover >= FOG_COVER && f.len >= FOG_MIN_PX && now - f.t0 >= FOG_MIN_MS) fogFinish(f);
  }

  function fogAdd(f, x, y) {
    if (f.done) return;
    var now = performance.now(), last = f.last;
    f.lastTouch = now;
    if (!f.t0) f.t0 = now;
    f.refog = false;                 /* 手一碰，回雾就停 */
    if (f.maskA <= 0) f.maskA = .004;   /* 起个头，交给 fogFrame 180ms 内涨到满（见那边的 ⚠） */
    if (last) {
      var dx = x - last.x, dy = y - last.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 6) return;
      var n = Math.min(16, Math.ceil(d / 7)), seg = d / n;
      for (var i = 1; i <= n; i++) fogPush(f, last.x + dx * i / n, last.y + dy * i / n, now, seg);
      f.trail.push({ x1: last.x, y1: last.y, x2: x, y2: y, t: now });
      if (f.trail.length > 90) f.trail.splice(0, 30);
      /* 水珠：抹出一条道，边上挂着的水会聚成珠子往下淌 */
      f.dropAcc += d;
      if (f.dropAcc >= 64) {
        f.dropAcc = 0;
        if (f.kind === 'snow') {
          /* 雪版不掉水珠，掉雪屑：从笔道边上甩出去、往下落一段 */
          if (f.crumbs.length < 24 && Math.random() < .8) {
            f.crumbs.push({ x: x + (Math.random() * 2 - 1) * FOG_R * .8, y: y + (Math.random() * 2 - 1) * 6,
              vx: (Math.random() * 2 - 1) * 22, vy: 10 + Math.random() * 26,
              r: 1 + Math.random() * 2.2, t: now });
          }
        } else if (f.drops.length < 14 && Math.random() < .6) {
          f.drops.push({ x: x + (Math.random() * 2 - 1) * FOG_R * .75, y: y + FOG_R * .55 + Math.random() * 6,
            r: 2 + Math.random() * 1.7, vy: 8 + Math.random() * 18, t: now });
        }
      }
      /* 擦玻璃的那一声跟着指速走：快＝响一点，慢＝轻一点（sound.js 自己限频）。
         雪版是擦雪的碎响，雾版是抹布蹭过磨砂玻璃的「沙——」。 */
      if (XZ.sound && XZ.sound.calmWipe) XZ.sound.calmWipe(d / Math.max(1, now - last.t), f.kind);
    } else {
      fogPush(f, x, y, now, 0);
    }
    f.last = { x: x, y: y, t: now };
    f.wiped++;
    if (!f.el.classList.contains('is-wiped')) f.el.classList.add('is-wiped');
    fogProgress(f, now);
    fogKick(f);
  }

  function fogFinish(f) {
    if (f.done) return;
    f.done = true; f.down = false; f.last = null;
    clearTimeout(f.idleT); f.idleT = 0;
    f.maskA = 1;
    f.el.style.setProperty('--reveal', '1');
    f.el.classList.remove('is-down');
    var m = findMsg(f.cid, f.mid);
    if (m && m.calm) {
      m.calm.status = 'done';
      m.calm.doneAt = Date.now();
      if (XZ.touch) XZ.touch();
    }
    f.el.classList.add('is-done');
    f.hint.textContent = '擦开了';
    f.sp.removeAttribute('aria-hidden');
    if (XZ.sound && XZ.sound.tapVariant) { try { XZ.sound.tapVariant('glass', 1); } catch (e) {} }
    fogKick(f);
    var me = f;
    setTimeout(function () { if (fog === me) fogRemove(); }, 2400);
  }

  function fogClose() {
    var f = fog;
    if (!f || f.closing) return;
    f.closing = true;
    f.el.classList.add('is-out');
    setTimeout(function () { if (fog === f) fogRemove(); }, 360);
  }

  function fogRemove() {
    var f = fog;
    fog = null;
    if (!f) return;
    if (f.raf) cancelAnimationFrame(f.raf);
    clearTimeout(f.idleT);
    if (f.guard) clearInterval(f.guard);
    if (f.unbind) f.unbind();
    if (f.onResize) window.removeEventListener('resize', f.onResize);
    if (f.pushed && XZ.dropLayer) { try { XZ.dropLayer(fogClose); } catch (e) {} }
    if (f.el.parentNode) f.el.parentNode.removeChild(f.el);
  }

  function bindFog(f) {
    var el = f.el, pane = f.pane;
    function pos(e) {
      var r = pane.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function down(e) {
      if (f.done || f.closing) return;
      if (e.target && e.target.closest && e.target.closest('button,a,[data-calm-x]')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var p = pos(e);
      /* 手指落在窗框／窗台／标题栏上不算擦：只认玻璃面里那一块 */
      var r = pane.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      f.down = true; f.last = null;
      clearTimeout(f.idleT); f.idleT = 0;
      f.lastTouch = performance.now();
      f.el.classList.add('is-down');
      try { pane.setPointerCapture(e.pointerId); } catch (err) {}
      fogAdd(f, p.x, p.y);
      e.preventDefault();
    }
    function move(e) {
      if (!f.down || f.done) return;
      var p = pos(e);
      fogAdd(f, p.x, p.y);
      e.preventDefault();
    }
    function up() {
      f.down = false; f.last = null;
      f.el.classList.remove('is-down');
      fogArmIdle(f);
    }
    function noMenu(e) { e.preventDefault(); }
    function click(e) {
      if (!(e.target && e.target.closest && e.target.closest('[data-calm-x]'))) return;
      e.preventDefault();
      e.stopPropagation();
      fogClose();
    }
    pane.addEventListener('pointerdown', down);
    pane.addEventListener('pointermove', move);
    pane.addEventListener('pointerup', up);
    pane.addEventListener('pointercancel', up);
    pane.addEventListener('contextmenu', noMenu);
    el.addEventListener('click', click);
    f.unbind = function () {
      pane.removeEventListener('pointerdown', down);
      pane.removeEventListener('pointermove', move);
      pane.removeEventListener('pointerup', up);
      pane.removeEventListener('pointercancel', up);
      pane.removeEventListener('contextmenu', noMenu);
      el.removeEventListener('click', click);
    };
  }

  /* 开一场擦玻璃。mid＝那一张卡；auto＝卡刚落下来时自己蒙上（没人点）。
     2026-12-05 用户：「聊天页面是透明的？而不是只显示擦玻璃里的独立页面内容」——
     现在它是一整页自己的玻璃窗（挂在 #app 里、z100、不透出聊天），
     顶栏有标题与「先不擦」，中间一只窗框＋窗台，画布只铺玻璃面。
     玻璃上摆的是整句（不截断）；句子长时按玻璃面等比收小字号，全文都看得全。 */
  function fogOpen(mid, auto) {
    var cid = XZ.contactId ? XZ.contactId() : '';
    var m = findMsg(cid, mid);
    if (!m || !m.calm || m.calm.toy !== 'fog' || typeof m.calm.text !== 'string' || !m.calm.text) return false;
    if (floatPage() || !inChat(cid)) return false;
    /* 整页通话压着时先收成小卡（2026-12-07 用户：「擦玻璃在打电话时打不开」）：
       玻璃页 z100 在通话页 z140 之下，且下面那只守卫钟 700ms 会把它收掉。
       收成小卡＝这一通照打，玻璃也能摊开；来电/呼叫中不折（minimize 自己会挡）。 */
    if (callCovering() && XZ.callFold) { try { XZ.callFold(); } catch (e) {} }
    if (callCovering()) return false;
    if (fog) fogRemove();
    var kind = m.calm.kind === 'snow' ? 'snow' : 'fog';
    var snow = kind === 'snow';
    var line = m.calm.text;
    var el = document.createElement('div');
    el.className = 'calm-fog gls-' + kind + ' is-' + kind + (auto ? ' is-auto' : '');
    el.id = 'calmFog';
    el.setAttribute('data-no-swipe', '1');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', snow ? '落雪的玻璃' : '起雾的玻璃');
    el.setAttribute('tabindex', '-1');
    var flakes = '';
    for (var fi = 0; fi < 14; fi++) {
      flakes += '<i class="gls-flake" style="--x:' + (4 + Math.random() * 92).toFixed(1) +
        '%;--s:' + (1.6 + Math.random() * 2.4).toFixed(1) +
        'px;--d:' + (11 + Math.random() * 11).toFixed(1) +
        's;--dl:-' + (Math.random() * 13).toFixed(1) +
        's;--dx:' + ((Math.random() * 30 - 15) | 0) +
        'px;--o:' + (.22 + Math.random() * .46).toFixed(2) + '"></i>';
    }
    el.innerHTML =
      '<div class="gls-bar">' +
        '<div class="gls-hd"><b>' + (snow ? '落雪的玻璃' : '起雾的玻璃') + '</b>' +
          '<small>' + (snow ? 'TA 用手指在霜上写了几个字' : 'TA 在雾气里写了几个字') + '</small></div>' +
        '<button type="button" class="calm-fog-x" data-calm-x="1">先不擦</button>' +
      '</div>' +
      '<div class="gls-stage"><div class="gls-frame">' +
        '<div class="gls-pane" data-gls-pane="1">' +
          '<div class="gls-backdrop" aria-hidden="true"><i class="gls-glow"></i>' +
            '<i class="gls-hill gls-hill-h1"></i><i class="gls-hill gls-hill-h2"></i>' + flakes + '</div>' +
          '<canvas class="calm-fog-cv"></canvas>' +
          '<div class="calm-fog-tx"><span data-ta-skip="1" aria-hidden="true"></span></div>' +
          '<span class="gls-edge" aria-hidden="true"></span>' +
          '<span class="gls-sheen" aria-hidden="true"></span>' +
        '</div>' +
        '<span class="gls-sill" aria-hidden="true"></span>' +
      '</div></div>' +
      '<div class="calm-fog-hint">' + (snow ? '把玻璃上的雪抹开' : '用手指把雾擦开') + '</div>';
    var pane = el.querySelector('.gls-pane');
    var cv = el.querySelector('.calm-fog-cv');
    var tx = el.querySelector('.calm-fog-tx');
    var sp = tx.querySelector('span');
    sp.textContent = line;
    var hint = el.querySelector('.calm-fog-hint');
    var host = document.getElementById('app') || document.body;
    host.appendChild(el);
    var f = { el: el, pane: pane, cv: cv, ctx: cv.getContext('2d'), mask: null, mctx: null, tx: tx, sp: sp, hint: hint,
      mid: mid, cid: cid, kind: kind, snow: snow,
      auto: !!auto, grid: null, base: null, brush: null, trail: [], drops: [], crumbs: [], dropAcc: 0,
      sheenK: 1, pushed: false,
      len: 0, cover: 0, coverShown: -1, t0: 0, lastTouch: -1e9, maskA: 0, refog: false,
      raf: 0, guard: 0, idleT: 0, last: null, tick: 0,
      down: false, done: false, closing: false, wiped: 0, w: 0, h: 0, dpr: 1, painted: 0 };
    fog = f;
    /* 层栈：Esc／安卓返回先收这一页（与弹层同一套；焦点陷阱也归它管）。 */
    if (XZ.pushLayer) { XZ.pushLayer(fogClose, el); f.pushed = true; }
    bindFog(f);
    try { el.focus({ preventScroll: true }); } catch (e) {}
    f.onResize = function () { if (fog === f) fogLayout(f); };
    window.addEventListener('resize', f.onResize);
    fogLayout(f);
    /* 守卫钟：人离开聊天页／换了一位／面前开了别的层（电话、弹层）就把玻璃收掉；
     分屏／转屏改了窗框大小也在这里顺手补量。 */
    f.guard = setInterval(function () {
      if (fog !== f) return;
      if (!f.el.isConnected || !inChat(f.cid) || callCovering() ||
          document.querySelector('.ov,.sheet-full,.drawer-ov,.sel-mode')) { fogRemove(); return; }
      fogLayout(f);
    }, 700);
    try { if (XZ.taPaint) XZ.taPaint(el, cid); } catch (e) {}
    if (!auto && XZ.sound && XZ.sound.tapVariant) { try { XZ.sound.tapVariant('glass', .7); } catch (e) {} }
    return true;
  }

  /* 点卡开雾：收口在 document 捕获段（与问卷卡同一课）——聊天列表那条委派会被别的
     功能重绑／抢先 return，走自己的捕获口最稳。多选态让位给勾选。
     延到下一拍再开：同一个 click 里别处可能调 closeSheet，当场开的新层会被它顺手关掉。 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var c = t.closest('[data-calm-open]');
    if (!c || !c.closest('.stage')) return;
    if (document.querySelector('.sel-mode')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var mid = c.getAttribute('data-calm-open') || '';
    setTimeout(function () { fogOpen(mid, false); }, 0);
  }, true);

  function fogProbe() {
    var f = fog;
    if (!f || !f.el.isConnected) return { open: false };
    var on = 0;
    if (f.grid) for (var i = 0; i < f.grid.length; i++) if (f.grid[i].on) on++;
    return { open: true, mid: f.mid, cid: f.cid, auto: f.auto, done: f.done, wiped: f.wiped,
      kind: f.kind, snow: f.snow,
      pts: f.trail.length, cells: f.grid ? f.grid.length : 0, on: on, cover: f.cover, len: Math.round(f.len),
      maskA: Math.round(f.maskA * 100) / 100, drops: f.drops.length, crumbs: f.crumbs.length,
      reveal: f.el.style.getPropertyValue('--reveal'),
      elapsed: f.t0 ? Math.round(performance.now() - f.t0) : 0, w: f.w, h: f.h,
      text: f.sp.textContent };
  }

  /* 量具用：在雾上抹一笔（从 (x1,y1) 到 (x2,y2)，都是雾层内的 CSS 像素）。 */
  function fogStroke(x1, y1, x2, y2, steps) {
    var f = fog;
    if (!f || f.done) return false;
    f.down = true; f.last = null; f.maskA = 1;
    var n = Math.max(1, steps || 12);
    fogAdd(f, x1, y1);
    for (var i = 1; i <= n; i++) fogAdd(f, x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n);
    f.down = false; f.last = null;
    fogArmIdle(f);
    return true;
  }

  XZ.Calm = {
    onStep: onStep,
    stepNow: stepNow,
    stepState: stepState,
    /* 手动入口（抽屉顶「一起解压」）：why 给面板报「为什么点不了」，Manual 真做一下。 */
    stepWhy: stepWhy,
    stepManual: stepManual,
    fogWhy: fogWhy,
    fogManual: fogManual,
    fogTick: fogTick,
    /* 「这一场是雪还是雾」：小册副标／toast 按它改口（量具也读它）。 */
    glassKind: glassKind,
    fogNow: function (cid) { return fogTick(cid || (XZ.contactId && XZ.contactId()), true); },
    fogOpen: fogOpen,
    fogClose: fogClose,
    fogActive: fogActive,
    fogStroke: fogStroke,
    render: render,
    pct: pctOf,
    cold: coldNow,
    probe: function () {
      var lg = null;
      try { lg = JSON.parse(localStorage.getItem(LOG_KEY) || 'null'); } catch (e) {}
      return { step: stepState(), fog: fogProbe(), log: lg, cold: coldNow(), weather: weatherNow() };
    },
    /* 量具收尾：停钟、收雾、清本机节奏账（冷却也清——否则 15 秒内的下一段量具
       全被冷却挡住，反向对照会假绿）。 */
    reset: function () {
      leave(false);
      st.hits = []; st.nextRollAt = 0; st.joins = 0; st.steps = 0; st.same = 0; st.kind = '';
      fogRemove();
      logDrop();
    }
  };
  /* asTick 那一拍按这个名字找（与 XZ.askSurveyTick 同一个位置的另一枚钩子）。 */
  XZ.calmFogTick = fogTick;
})();
