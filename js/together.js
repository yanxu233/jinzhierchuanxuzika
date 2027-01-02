/* ===========================================================
   序字卡 · 一起（js/together.js，XZ.Together）
   ------------------------------------------------------------
   2026-12-05 用户：「还能怎么优化，现在功能还是没什么互动」——挑了三样：
     ① **TA 来邀你**：TA 在聊天里发一张邀请卡（「雪还在下，陪我踩两分钟？」来／等会儿）。
        接下就进一场 120 秒的「一起」：TA 每隔一阵自己踩一脚（爪印一串走过来再踩下），
        你踩他也跟；你停手太久他会催一句；到点报「你 N 脚 · 他 M 脚」。
        拒绝也留一句（下次再问别的），20 分钟内不再来邀。
     ② **打雪仗**：60 秒一局。你点雪地＝从脚边扔一颗雪球过去，TA 在上面挪来挪去地躲，
        打中他要「嗷」一声；他每两三秒扔你一颗——落点会亮一个圈，点掉就是挡下，
        没点掉就糊你一脸（屏幕轻抖＋一层雪星）。到点报比分。
     ③ **他在场**：吹泡泡的局里 TA 会伸指头戳你刚吹的（计分条变成「你 N · TA M」），
        揉纸团扔歪了他更常捡回来（paper.js 的 PICK_PCT 18→30）。

   与 js/calm.js 的分工（别混）：
     · calm 管「TA 自己来踩一脚／擦雾」那套概率与节奏账；
     · 这里管「你和他一起做」这一层。会话期间 calm 的自动跟随**让位**（onStep 里
       `sessionOn(cid)` 直接 return），不会出现两只 TA 各踩各的。
     · 邀请是 asTick 这一拍的一种「开口」（顶掉那一句普通消息），概率与开关走
       settings.byCid[cid].invitePct（出厂 5），总闸是权限中心「TA 陪你解压」（perm.calm）。
   ⚠ 量具（navigator.webdriver）里 asTick 不自动发邀请（同擦雾／闲聊反问那一课：
     随机插一张卡会把「这一拍落了什么」的条数搅乱）；量具要量就直呼 inviteNow(cid, true)。
   ⚠ 所有计时器都挂在 sess / fight 上，leave() 一律收干净（切页、换人、开小窗都走它）。
   ⚠ 手动入口不看概率与两次间隔（那是拦「TA 自己来」的），但仍守群聊／权限／天气／
     「已经有一张等着接」——与 calm 的 stepWhy/fogWhy 同一口径。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var DUR_MS = 120000;            /* 一起两分钟 */
  var FIGHT_MS = 60000;           /* 雪仗一局 60 秒 */
  var FIGHT_ROUNDS = 3;           /* 雪仗三回合计分（每回 20 秒） */
  var FIGHT_ROUND_MS = FIGHT_MS / FIGHT_ROUNDS;
  /* 打雪仗难度（2026-12-23 用户：「打雪仗和吹泡泡功能都无法设置难度。那完全是我在碾压」）：
     四档按人记在 byCid.fightDiff（出厂 normal）；越难 TA 扔得越勤、飞得越快、命中圈越大、
     挪得越快，还会躲你的雪球。shift 是叠在「准头」性格参数（taAim，出厂 55）上的偏移，
     normal 时偏移 0＝完全保留原来的准头口径。 */
  var DIFF_ORDER = ['easy', 'normal', 'hard', 'hell'];
  var FIGHT_DIFFS = {
    easy:   { key: 'easy',   name: '简单', shift: -35, gapMin: 3000, gapMax: 4200, ballDur: 1250, hitR: 32,   moveMin: 2300, moveMax: 3600, windup: 300, first: 3000, dodge: 0,   pick: 84, land: 64 },
    normal: { key: 'normal', name: '普通', shift: 0,   gapMin: 1850, gapMax: 2950, ballDur: 960,  hitR: 42,   moveMin: 1250, moveMax: 2200, windup: 220, first: 2050, dodge: 0,   pick: 68, land: 50 },
    hard:   { key: 'hard',   name: '困难', shift: 30,  gapMin: 1150, gapMax: 1950, ballDur: 780,  hitR: 50,   moveMin: 900,  moveMax: 1600, windup: 160, first: 1400, dodge: .35, pick: 62, land: 46 },
    hell:   { key: 'hell',   name: '地狱', shift: 45,  gapMin: 620,  gapMax: 1080, ballDur: 600,  hitR: 56,   moveMin: 500,  moveMax: 1000, windup: 100, first: 850,  dodge: .6,  pick: 52, land: 38 }
  };
  var IDLE_LINE_MS = 14000;       /* 你停手多久他催一句（一场只催一次） */
  var INV_WAIT_MS = 150000;       /* 邀请卡放多久没人接就自己变成「没接上」 */
  var SKIP_COOL_MS = 20 * 60000;  /* 「等会儿」之后 20 分钟内不再来邀 */
  var LOG_KEY = 'xz-together';

  var INV_TEXT = [
    '雪还在下，陪我踩两分钟？',
    '外面雪积了一层，出来踩两下。',
    '我在这边站着，你踩哪儿我跟哪儿。',
    '就两分钟，踩完我回屋里去。'
  ];
  var INV_SUB = '你踩我也踩 · 两分钟';
  var IDLE_TEXT = ['不急，我在这儿。', '你看着也行，雪挺好听的。', '脚冷了就歇会儿，我等着。'];
  var DONE_TEXT = ['两分钟：你踩了 {a} 脚，我 {b} 脚。', '完了。你 {a} 脚，我 {b} 脚——你比我勤快。',
    '走啦。你 {a} 脚，我 {b} 脚，这雪踩得挺实。'];
  var SKIP_TEXT = ['那你先忙，我改天再问。', '行，等你空。', '哦。那我先回去了。'];
  var WIN_TEXT = ['雪仗 {a} : {b}，你还挺准。', '{a} : {b}，我输得心服口服。'];
  var LOSE_TEXT = ['雪仗 {a} : {b}，下回让着你。', '{a} : {b}，你身上全是雪。'];
  var DRAW_TEXT = ['雪仗 {a} : {b}，平了。再来一局？'];
  var TAUNT_HIT = ['呜——'],  TAUNT_DODGE = ['偏了。', '没打着。', '这儿呢。'],
    TAUNT_YOUS = ['躲开了？', '脚很快啊。', '这都躲得掉。'],
    TAUNT_TA = ['接着来啊。', '这次可躲得掉。'], TAUNT_ME = ['嘿！'];

  /* ---------- 小工具 ---------- */
  function now() { return Date.now(); }
  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(a) { return a[rand(a.length)] || ''; }
  function tpl(s, a, b) { return String(s).replace('{a}', a).replace('{b}', b); }
  function groupOf(cid) { return !!(XZ.isGroup && XZ.isGroup(cid)); }
  function permOk(cid) { return !!(XZ.permOn && XZ.permOn('calm', cid)); }
  function nightOn() { return !!(XZ.nightOn && XZ.nightOn()); }
  function floatPage() { return !!(XZ.floatPage && XZ.floatPage()); }
  function atmoEl() { return document.querySelector('.atmo'); }
  function callOn() { return !!document.querySelector('.call-ov'); }
  function inChat(cid) { return XZ.view === 'chuanxun' && (!cid || (XZ.contactId && XZ.contactId() === cid)); }
  /* 聊天页那一枚真身（美化设置里那份预览 .lk-real 与路由过渡的 ghost 都不归这里管）。 */
  function cxView() {
    var list = document.querySelectorAll('.stage > .view.cx'), v = null;
    for (var i = 0; i < list.length; i++) if (!list[i].classList.contains('xz-page-ghost')) v = list[i];
    return v || list[0] || null;
  }
  function weatherNow() { return (XZ.weather && XZ.weather.weather) ? (XZ.weather.weather() || 'none') : 'none'; }
  /* 这一场能踩的「雪」：邀请与雪仗都只做雪（雨里打雪仗不像话）。 */
  function stepKindNow() {
    var t = weatherNow();
    return (t === 'snow' || t === 'flake' || t === 'sleet' || t === 'glow') ? 'snow' : '';
  }
  /* 手动入口点了就作数：当前不是雪天（含停/晴/雨）时自动切到雪天再开，
     不再让小册因为天气把按钮灰掉（用户 2026-12-23）。 */
  function ensureSnow() {
    if (stepKindNow()) return false;
    try {
      if (XZ.weather && XZ.weather.setWeather) {
        XZ.weather.setWeather('snow');
        /* 自动天气（跟真实天气／昼夜）会盖掉手动档：切回手动再设一次，雪地动作才真有雪。 */
        if (!stepKindNow() && XZ.weather.setAuto) {
          XZ.weather.setAuto('manual');
          XZ.weather.setWeather('snow');
        }
      }
    } catch (e) {}
    return true;
  }
  function speciesOf(cid) {
    var sp = '';
    try { if (XZ.Spirit && XZ.Spirit.cfg) sp = XZ.Spirit.cfg(cid).species; } catch (e) { sp = ''; }
    if (sp === 'rabbit' || sp === 'fox') return sp;
    var d = XZ.data && XZ.data.spirit;
    d = d && d[cid];
    return (d && d.species === 'rabbit') ? 'rabbit' : 'cat';
  }
  function pctOf(cid) {
    var v = 5;
    try { v = Number(XZ.data.settings.byCid[cid].invitePct); } catch (e) { v = 5; }
    if (!isFinite(v)) v = 5;
    return Math.max(0, Math.min(100, v));
  }
  /* TA 打雪仗的「准头」性格参数（2026-12-16）：0~100，按人各记，出厂 55。
     越准：扔得越勤、雪球飞得越快、落点命中圈越大；越低越好躲。 */
  function aimOf(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var v = 55;
    try {
      var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings && XZ.data.settings.byCid && XZ.data.settings.byCid[cid]) || {});
      if (s && s.taAim != null && s.taAim !== '') v = Number(s.taAim);
    } catch (e) { v = 55; }
    if (!isFinite(v)) v = 55;
    return Math.max(0, Math.min(100, Math.round(v)));
  }
  function setAim(cid, n) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    n = Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
    try {
      if (XZ.settingSet) XZ.settingSet(cid, 'taAim', n);
      else { XZ.data.settings.byCid = XZ.data.settings.byCid || {}; XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {}; XZ.data.settings.byCid[cid].taAim = n; }
      if (XZ.save) XZ.save();
    } catch (e) {}
    if (fight && fight.cid === cid) {
      fight.aim = Math.max(0, Math.min(100, Math.round(n + ((fight.diff && fight.diff.shift) || 0))));
    }
    return n;
  }
  /* 打雪仗难度：按人记一格 fightDiff（easy／normal／hard／hell），读不到就退回 normal。 */
  function diffOf(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var v = '';
    try {
      var s = XZ.settingsOf ? XZ.settingsOf(cid) : ((XZ.data && XZ.data.settings && XZ.data.settings.byCid && XZ.data.settings.byCid[cid]) || {});
      v = s && s.fightDiff;
    } catch (e) { v = ''; }
    return FIGHT_DIFFS[v] ? v : 'normal';
  }
  function diffCfg(cid) { return FIGHT_DIFFS[diffOf(cid)]; }
  function diffName(cid) { return diffCfg(cid).name; }
  function effAimFor(cid, level) {
    var cfg = FIGHT_DIFFS[level] || FIGHT_DIFFS.normal;
    return Math.max(0, Math.min(100, Math.round(aimOf(cid) + cfg.shift)));
  }
  function applyFightDiff(f, level) {
    if (!f) return null;
    var cfg = FIGHT_DIFFS[level] || FIGHT_DIFFS.normal;
    f.diff = cfg;
    f.diffKey = cfg.key;
    f.aim = effAimFor(f.cid, cfg.key);
    paintFight();
    return cfg;
  }
  function setDiff(cid, level) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!FIGHT_DIFFS[level]) level = 'normal';
    try {
      if (XZ.settingSet) XZ.settingSet(cid, 'fightDiff', level);
      else { XZ.data.settings.byCid = XZ.data.settings.byCid || {}; XZ.data.settings.byCid[cid] = XZ.data.settings.byCid[cid] || {}; XZ.data.settings.byCid[cid].fightDiff = level; }
      if (XZ.save) XZ.save();
    } catch (e) {}
    if (fight && fight.cid === cid) {
      applyFightDiff(fight, level);
      if (fight.taT) { clearTimeout(fight.taT); fight.taT = setTimeout(taThrowLoop, 500); }
      if (fight.wanderT) { clearTimeout(fight.wanderT); fight.wanderT = setTimeout(wanderTa, 120); }
    }
    return level;
  }
  function cycleDiff(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var cur = diffOf(cid);
    var i = DIFF_ORDER.indexOf(cur);
    return setDiff(cid, DIFF_ORDER[(i < 0 ? 1 : i + 1) % DIFF_ORDER.length]);
  }
  /* 连胜账（本机、按联系人各一格）：{ streak, best, at }。 */
  var STREAK_KEY = 'xz-fight-streak';
  function streakGet(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    try {
      var all = JSON.parse(localStorage.getItem(STREAK_KEY) || '{}') || {};
      var r = all[cid];
      if (r && typeof r === 'object') return { streak: Math.max(0, Math.round(Number(r.streak) || 0)), best: Math.max(0, Math.round(Number(r.best) || 0)), at: Number(r.at) || 0 };
    } catch (e) {}
    return { streak: 0, best: 0, at: 0 };
  }
  function streakPut(cid, r) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    try {
      var all = JSON.parse(localStorage.getItem(STREAK_KEY) || '{}') || {};
      all[cid] = { streak: Math.max(0, Math.round(Number(r.streak) || 0)), best: Math.max(0, Math.round(Number(r.best) || 0)), at: Number(r.at) || 0 };
      localStorage.setItem(STREAK_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  function winmarkSVG() {
    return '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
      '<path d="M16 4v24M16 7l7 2-7 2M16 13l8 2-8 2M16 19l7 2-7 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="16" cy="25.2" r="2.2" fill="currentColor"/></svg>';
  }
  /* 「连胜有雪地里的专属痕迹」：打过 2 场以上连胜，当前雪地图层上也留一排雪地小旗/雪人印，
     不只画在雪仗页里。天气换了或连败断了会由下一次 paintSnowTrace 清掉。 */
  function paintSnowTrace(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    try {
      var atmo = document.querySelector('.atmo');
      if (!atmo) return 0;
      var st = streakGet(cid);
      var wt = weatherNow();
      var snowing = (wt === 'snow' || wt === 'flake' || wt === 'sleet' || wt === 'glow');
      if (st.streak < 2 || !snowing) {
        atmo.querySelectorAll('.atmo-winwrap').forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
        return 0;
      }
      var oldW = atmo.querySelector('.atmo-winwrap');
      if (oldW && oldW.getAttribute('data-cid') === cid && oldW.getAttribute('data-streak') === String(st.streak)) {
        return oldW.querySelectorAll('.atmo-winmark').length;
      }
      atmo.querySelectorAll('.atmo-winwrap').forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
      var wrap = document.createElement('div');
      wrap.className = 'atmo-winwrap';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.setAttribute('data-cid', cid);
      wrap.setAttribute('data-streak', String(st.streak));
      var n = Math.min(st.streak, 6), html = '';
      for (var i = 0; i < n; i++) {
        html += '<i class="atmo-winmark" style="--wm-x:' + (16 + i * 12 + (i % 2 ? 2 : 0)) + '%;--wm-y:' + (82 + (i % 3) * 4) + '%;--wm-r:' + (i % 2 ? 7 : -6) + 'deg">' + winmarkSVG() + '</i>';
      }
      html += '<span class="atmo-winlab">连胜 ' + st.streak + ' 场 · 雪地留痕</span>';
      wrap.innerHTML = html;
      atmo.appendChild(wrap);
      return n;
    } catch (e) { return 0; }
  }
  function logGet() {
    try { var o = JSON.parse(localStorage.getItem(LOG_KEY) || 'null'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function logPut(o) { try { localStorage.setItem(LOG_KEY, JSON.stringify(o)); } catch (e) {} }
  function cooling(cid) {
    var lg = logGet(), last = (lg.last && lg.last[cid]) || 0, skip = (lg.skip && lg.skip[cid]) || 0;
    if (skip && now() - skip < SKIP_COOL_MS) return 'skip';
    if (last && now() - last < 30 * 60000) return 'cool';
    return '';
  }
  function logTouch(kind, cid) {
    var lg = logGet();
    lg[kind] = lg[kind] || {};
    lg[kind][cid] = now();
    logPut(lg);
  }
  function findMsg(cid, mid) {
    var ms = (XZ.chat && XZ.chat(cid).msgs) || [];
    for (var i = ms.length - 1; i >= 0; i--) if (ms[i].id === mid) return ms[i];
    return null;
  }
  function say(cid, text) {
    if (!text) return null;
    var m = XZ.push('ta', text, {}, cid);
    if (XZ.touch) XZ.touch();
    return m;
  }

  /* ---------- ① TA 来邀你 ---------- */
  /* 还挂着一张「等着接」的邀请？同一位同时只挂一张（一场没接完不会又发一张）。 */
  function pendingInvite(cid) {
    var ms = (XZ.chat && XZ.chat(cid).msgs) || [];
    for (var i = ms.length - 1; i >= 0; i--) {
      var m = ms[i], v = m && m.invite;
      if (m && m.kind === 'invite' && v && (v.state === 'wait' || v.state === 'on')) {
        if (v.state === 'on' && !(sess && sess.mid === m.id)) continue;  /* 上一场的「on」断了（换了页）就当没挂 */
        return m;
      }
    }
    return null;
  }

  function place(cid, manual) {
    var text = pick(INV_TEXT);
    var m = XZ.push('ta', text, { kind: 'invite', invite: {
      toy: 'snow', text: text, state: 'wait', at: now(), dur: DUR_MS / 1000
    } }, cid);
    if (XZ.touch) XZ.touch();
    logTouch('last', cid);
    /* 150 秒没人接：自己变成「没接上」（不落新消息、不催、也不记他失礼）。 */
    var me = m.id;
    setTimeout(function () {
      var x = findMsg(cid, me);
      if (!x || !x.invite || x.invite.state !== 'wait') return;
      x.invite.state = 'ignored';
      if (XZ.touch) XZ.touch();
      repaintCard(cid, me);
    }, INV_WAIT_MS);
    if (!manual && XZ.notify && XZ.notify.send) {
      try { XZ.notify.send({ cid: cid, text: text, kind: 'invite' }); } catch (e) {}
    }
    return m;
  }

  function inviteWhy(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return 'nocid';
    if (groupOf(cid)) return 'group';
    if (!permOk(cid)) return 'perm';
    if (nightOn()) return 'night';
    if (callOn()) return 'call';
    if (sess) return 'busy';
    if (pendingInvite(cid)) return 'pending';
    return '';
  }
  function inviteNow(cid, manual) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var why = inviteWhy(cid);
    if (why) return { ok: false, why: why };
    if (!manual) {
      if (!stepKindNow()) return { ok: false, why: 'weather' };
      var cool = cooling(cid);
      if (cool) return { ok: false, why: cool };
      if (Math.random() * 100 >= pctOf(cid)) return { ok: false, why: 'miss' };
    } else ensureSnow();
    var m = place(cid, true);
    return { ok: true, mid: m.id, text: m.text };
  }

  /* asTick 这一拍的钩子：中了就顶掉这一句普通开口（不要同一拍又邀又聊）。 */
  function tick(cid) {
    if (!cid || groupOf(cid)) return false;
    if (!permOk(cid)) return false;
    if (nightOn() || callOn() || sess) return false;
    if (!stepKindNow()) return false;
    if (pendingInvite(cid)) return false;
    if (cooling(cid)) return false;
    if (Math.random() * 100 >= pctOf(cid)) return false;
    place(cid, false);
    return true;
  }

  /* 你刚发了一句（2026-12-05）：雪天里按小概率把邀请递过来。
     原来邀请只挂在 asTick（TA 主动开口）那一拍上，而那一拍本身还要先过
     asChat 的 30%——两层概率一乘，几小时才见一次，用户的读法是「没有随机小互动」。
     这里与 Knock（敲门）同一形制：你发完话等几秒，按 invitePct 掷一次；
     节奏仍由 cooling() 管（30 分钟一回、「等会儿」20 分钟），量具里不自动来。 */
  var sendT = 0;
  function onUserSend(cid) {
    if (!cid || groupOf(cid)) return false;
    clearTimeout(sendT);
    var tries = 0;
    function roll() {
      if (tries++ > 24) return;                       /* 半分钟还没等到一轮收口就算了 */
      var wd = false;
      try { wd = !!(typeof navigator !== 'undefined' && navigator.webdriver); } catch (e) {}
      if (wd) return;
      if (!inChat(cid)) return;                       /* 人已经切走了：这张卡不该落在别处 */
      if (XZ.cxPending && XZ.cxPending(cid)) { sendT = setTimeout(roll, 1600); return; }
      if (!stepKindNow()) return;
      if (inviteWhy(cid)) return;
      if (cooling(cid)) return;
      if (Math.random() * 100 >= pctOf(cid)) return;
      place(cid, false);
    }
    sendT = setTimeout(roll, 5200 + Math.random() * 2600);
    return true;
  }

  function render(m) {
    var v = (m && m.invite) || null;
    var line = (v && v.text) || (m && m.text) || '陪我一会儿？';
    if (!v) return '<div class="msg-bubble">' + XZ.esc('[一起] ' + line) + '</div>';
    var st = v.state || 'wait';
    var live = '';
    if (st === 'on') live = '一起踩着 · ' + clockTxt(DUR_MS);
    else if (st === 'done') live = '一起踩完了 · 你 ' + ((v.mine | 0)) + ' · 他 ' + ((v.theirs | 0));
    else if (st === 'skip') live = '这次先不了';
    else if (st === 'ignored') live = '没接上';
    /* 小窗/悬浮窗里不给按钮（.invitec 在那种页上只读）：那一格留给一句「回聊天里接」 */
    else if (st === 'wait' && floatPage()) live = '回聊天里接';
    var btns = (st === 'wait' && !floatPage())
      ? '<span class="ivc-btns">' +
        '<button type="button" class="ivc-yes" data-invite-act="on" data-invite-mid="' + XZ.esc(m.id || '') + '">来</button>' +
        '<button type="button" class="ivc-no" data-invite-act="off" data-invite-mid="' + XZ.esc(m.id || '') + '">等会儿</button>' +
        '</span>'
      : '<span class="ivc-live">' + XZ.esc(live) + '</span>';
    return '<div class="msg-bubble invitec" data-invite-state="' + st + '"' +
      ' data-invite-mid="' + XZ.esc(m.id || '') + '" data-ta-skip="1">' +
      '<div class="ivc-pane"><b class="ivc-line">' + XZ.esc(line) + '</b>' +
      '<small class="ivc-sub">' + XZ.esc(INV_SUB) + '</small></div>' +
      '<div class="ivc-ft"><span class="ivc-cap">TA 邀你一起</span>' + btns + '</div>' +
      '</div>';
  }
  /* 只重画一张卡（不整表重画：整表会把滚动位置与别处的展开态一起掀掉）。 */
  function repaintCard(cid, mid) {
    if (!inChat(cid)) return;
    var el = document.querySelector('.invitec[data-invite-mid="' + mid + '"]');
    var m = findMsg(cid, mid);
    if (!el || !m) return;
    var wrap = el.parentNode;
    if (wrap && wrap.classList && wrap.classList.contains('mwrap')) {
      var tmp = document.createElement('div');
      tmp.innerHTML = '<div class="msg-bubble invitec-placeholder"></div>';
      var holder = document.createElement('div');
      holder.innerHTML = render(m);
      var fresh = holder.firstChild;
      if (fresh) { el.parentNode.replaceChild(fresh, el); return; }
    }
    el.outerHTML = render(m);
  }

  function clockTxt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }

  /* ---------- ② 一起两分钟（雪天） ---------- */
  var sess = null;   /* {cid,mid,endAt,mine,theirs,taX,taY,tt,taT,idleT,lastMine,chided} */

  function sessionOn(cid) { return !!(sess && (!cid || sess.cid === cid)); }
  function state() {
    if (!sess) return { on: false };
    return { on: true, cid: sess.cid, mid: sess.mid, mine: sess.mine, theirs: sess.theirs,
      left: Math.max(0, sess.endAt - now()) };
  }

  function hudHTML() {
    return '<div class="inv-hud" hidden>' +
      '<span class="inv-hud-t">一起踩 · <b class="inv-hud-clock">2:00</b></span>' +
      '<i class="inv-hud-sep" aria-hidden="true"></i>' +
      '<span class="inv-hud-n">你 <b class="inv-hud-mine">0</b> · 他 <b class="inv-hud-his">0</b></span>' +
      '<button type="button" class="inv-hud-x" data-inv="stop" aria-label="结束这一场">收工</button>' +
      '</div>';
  }
  function hudEl() {
    var v = cxView();
    if (!v) return null;
    var h = v.querySelector('.inv-hud');
    if (!h) {
      var box = document.createElement('div');
      box.innerHTML = hudHTML();
      h = box.firstChild;
      v.appendChild(h);
    }
    return h;
  }
  function hudPaint() {
    var h = hudEl();
    if (!h) return;
    h.hidden = !sess;
    if (!sess) return;
    var c = h.querySelector('.inv-hud-clock'), a = h.querySelector('.inv-hud-mine'), b = h.querySelector('.inv-hud-his');
    if (c) c.textContent = clockTxt(sess.endAt - now());
    if (a) a.textContent = String(sess.mine);
    if (b) b.textContent = String(sess.theirs);
  }
  function hudClear() {
    var h = document.querySelector('.stage .inv-hud');
    if (h && h.parentNode) h.parentNode.removeChild(h);
  }
  /* 卡面那一行「一起踩着 · 1:32」跟着走（不重画整张卡）。 */
  function cardLive(cid, mid, txt) {
    if (!inChat(cid)) return;
    var el = document.querySelector('.invitec[data-invite-mid="' + mid + '"] .ivc-live');
    if (el && el.textContent !== txt) el.textContent = txt;
  }

  function startSession(cid, mid) {
    if (sess) endSession('again', true);
    /* 同一拍只跑一件事：吹泡泡／揉纸团开着就先收掉（它们各有自己的计分条，会撞）。 */
    try { if (XZ.Bubbles && XZ.Bubbles.playing && XZ.Bubbles.playing()) XZ.Bubbles.stop(); } catch (e) {}
    try { if (XZ.PaperToy && XZ.PaperToy.playing && XZ.PaperToy.playing()) XZ.PaperToy.stop(); } catch (e) {}
    var a = atmoEl();
    var r = a ? a.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    sess = { cid: cid, mid: mid, endAt: now() + DUR_MS, mine: 0, theirs: 0,
      taX: r.left - 14, taY: r.top + r.height * .45, tt: 0, taT: 0, idleT: 0,
      lastMine: null, chided: false, shield: null };
    /* 这一场里整块聊天都当雪地：铺一层透明「雪面」接住点按（与打雪仗那层同一做法）。
       不铺的话，消息卡片与气泡各自吃掉了点击（它们本来就不是雪），手机上一屏字
       就几乎找不到能踩的地方——用户报的就是「我踩不了」。计分条 z2 在这层之上，
       「收工」照旧点得到；顶栏 z5 也不受影响。点按仍由 weather 层那套几何判命中
       （落在雪花上是一个圈、落在空白处是踩一脚），这一层只是把「是谁的点击」让开。 */
    var sv = cxView();
    if (sv) {
      var sh = document.createElement('div');
      sh.className = 'cx-step';
      sh.setAttribute('aria-hidden', 'true');
      /* 底边让到输入行上面：这一场里照样能打字／发语音，雪面只盖消息那一片。 */
      var comp = sv.querySelector('.composer');
      var svr = sv.getBoundingClientRect();
      var cb = comp ? Math.max(0, Math.round(svr.bottom - comp.getBoundingClientRect().top + 4)) : 0;
      sh.style.cssText = 'position:absolute;left:0;right:0;top:0;bottom:' + cb + 'px;z-index:1;background:transparent;cursor:crosshair;' +
        'touch-action:none;overscroll-behavior:contain;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none';
      sv.appendChild(sh);
      sess.shield = sh;
      /* 雪面盖在消息上，但它不是 .chat-scroll 的后代：手指在它上面竖着拖，
         浏览器找不到可滚的祖先（用户 2026-12-07：「踩脚印打开无法上下滑动」）。
         这里自己把这一笔转给 .chat-scroll：竖拖＝滚聊天，点一下＝还是踩一脚。
         touch-action 用 none 才能保证 pointermove 不被浏览器收走、也不带动
         外面的页面；抬手时天气层那套「滑动超过 9px 不算踩」照旧生效。 */
      var sc = sv.querySelector('.chat-scroll');
      var drag = null;
      sh.addEventListener('pointerdown', function (e) {
        if (!sc || (e.pointerType === 'mouse' && e.button !== 0)) return;
        drag = { id: e.pointerId, y: e.clientY, top: sc.scrollTop, moved: false };
        try { sh.setPointerCapture(e.pointerId); } catch (err) {}
      });
      sh.addEventListener('pointermove', function (e) {
        if (!sc || !drag || e.pointerId !== drag.id) return;
        var dy = e.clientY - drag.y;
        if (!drag.moved && Math.abs(dy) < 6) return;
        drag.moved = true;
        sc.scrollTop = drag.top - dy;
        if (e.cancelable) e.preventDefault();
      });
      var endDrag = function (e) {
        if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return;
        drag = null;
        try { if (sh.releasePointerCapture && e) sh.releasePointerCapture(e.pointerId); } catch (err) {}
      };
      sh.addEventListener('pointerup', endDrag);
      sh.addEventListener('pointercancel', endDrag);
      /* 桌面滚轮同样转给聊天列表（手机上用不到，但别让「滚不动」在宽窗复现）。 */
      sh.addEventListener('wheel', function (e) {
        if (!sc) return;
        sc.scrollTop += e.deltaY;
        if (e.cancelable) e.preventDefault();
      }, { passive: false });
    }
    hudPaint();
    tickSession();
    /* 一开场先说一句怎么踩：雪地整幅都能点（不止那几片雪花），他也会自己一直踩。 */
    if (XZ.toast) { try { XZ.toast('随便点雪地就是一脚 · 他也在踩'); } catch (e) {} }
    taTurn();
    armIdle();
    return true;
  }

  function tickSession() {
    if (!sess) return;
    var left = sess.endAt - now();
    hudPaint();
    cardLive(sess.cid, sess.mid, '一起踩着 · ' + clockTxt(left));
    if (left <= 0) { endSession('time'); return; }
    sess.tt = setTimeout(tickSession, 500);
  }
  function armIdle() {
    if (!sess) return;
    clearTimeout(sess.idleT);
    sess.idleT = setTimeout(function () {
      if (!sess || sess.chided) return;
      sess.chided = true;
      say(sess.cid, XZ.ta(pick(IDLE_TEXT), sess.cid));
    }, IDLE_LINE_MS);
  }

  /* TA 自己踩一脚：从他现在站的地方走过去（每 34px 一枚爪印），到了踩下。 */
  function taTurn() {
    if (!sess) return;
    var cid = sess.cid;
    var a = atmoEl();
    if (!inChat(cid) || !a) { sess.taT = setTimeout(taTurn, 1600); return; }
    var r = a.getBoundingClientRect();
    var mx = sess.lastMine ? sess.lastMine.x : (r.left + r.right) / 2;
    var my = sess.lastMine ? sess.lastMine.y : (r.top + r.bottom) / 2;
    var off = 34 + Math.random() * 66;
    var to = {
      x: Math.max(r.left + 28, Math.min(r.right - 28, mx + (mx - off >= r.left + 28 ? -off : off))),
      y: Math.max(r.top + 92, Math.min(r.bottom - 34, my + (Math.random() * 2 - 1) * 46))
    };
    walk(cid, sess.taX, sess.taY, to, 520, function () {
      if (!sess || sess.cid !== cid) return;
      sess.theirs++;
      sess.taX = to.x; sess.taY = to.y;
      hudPaint();
      if (XZ.weather && XZ.weather.taPop) { try { XZ.weather.taPop(to.x, to.y, 'snow', Math.random() < .25); } catch (e) {} }
      if (XZ.sound && XZ.sound.taStep) { try { XZ.sound.taStep(false, false); } catch (e) {} }
    });
    sess.taT = setTimeout(taTurn, 4200 + Math.random() * 4200);
  }

  /* 爪印一串：与 calm.js 的 walk 同一形制（那边是 TA 自己来踩的那一路，这里是一场里的来回）。 */
  function walk(cid, fx, fy, to, budget, done) {
    var dx = to.x - fx, dy = to.y - fy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (!dist) { done(); return; }
    var n = Math.max(1, Math.min(12, Math.round(dist / 40)));
    var gap = Math.max(42, Math.min(120, budget / (n + 1)));
    var rot = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    var ux = dx / dist, uy = dy / dist, sp = speciesOf(cid), side = 1;
    for (var i = 1; i <= n; i++) (function (k) {
      setTimeout(function () {
        if (!sess || sess.cid !== cid || !XZ.weather || !XZ.weather.paw) return;
        var t = k / n, off = 5 * side;
        side = -side;
        XZ.weather.paw(fx + dx * t - uy * off, fy + dy * t + ux * off, rot + (Math.random() * 12 - 6), sp);
      }, Math.round(gap * k));
    })(i);
    setTimeout(function () { if (sess && sess.cid === cid) done(); }, Math.round(gap * (n + 1)) + 40);
  }

  /* 你踩了一脚（weather 层把「踩」转给 calm.onStep 之后，calm 再转给这里）。 */
  function onMyStep(cid, x, y) {
    if (!sess || (cid && sess.cid !== cid)) return false;
    sess.mine++;
    sess.lastMine = { x: x, y: y };
    sess.chided = false;
    hudPaint();
    cardLive(sess.cid, sess.mid, '一起踩着 · ' + clockTxt(sess.endAt - now()));
    armIdle();
    return true;
  }

  function endSession(reason, quiet) {
    var s = sess;
    if (!s) return false;
    clearTimeout(s.tt); clearTimeout(s.taT); clearTimeout(s.idleT);
    sess = null;
    hudClear();
    if (s.shield && s.shield.parentNode) s.shield.parentNode.removeChild(s.shield);
    var m = findMsg(s.cid, s.mid);
    if (m && m.invite) {
      m.invite.state = 'done';
      m.invite.mine = s.mine;
      m.invite.theirs = s.theirs;
      m.invite.ended = reason || 'time';
      m.invite.doneAt = now();
      if (XZ.touch) XZ.touch();
      repaintCard(s.cid, s.mid);
    }
    if (!quiet) {
      var line = tpl(pick(DONE_TEXT), s.mine, s.theirs);
      if (reason === 'stop') line = '那就到这儿——你 ' + s.mine + ' 脚，我 ' + s.theirs + ' 脚。';
      say(s.cid, XZ.ta(line, s.cid));
      if (XZ.touch) XZ.touch();
    }
    return true;
  }

  /* ---------- ③ 打雪仗 ----------
     2026-12-05 用户两句：「打雪仗我不能躲啊」「动画也很简陋。根本无法操作」。这一版重做操作与画面：
       · **两个大区，不点小圆点**：上半（0~0.52h）点哪儿＝朝哪儿扔；下半（0.52h~h）按住拖＝人跟着手指跑；
         点他本人也算扔（他有时会挪到下半来）。手机上「点一枚会动的 54px 头像」本来就没法玩。
       · 你有自己的站位 `.sf-you`（54px 头像＋脚下雪影），跑动时压扁一下再弹回来、身后留几枚脚印。
       · 他扔之前先蓄力（`.is-windup` 220ms 一缩），雪球带一道尾迹飞向你脚下亮着的暖圈；
         跑开＝砸在你刚才站的地方（扬起一片雪），不动＝糊一脸（雪星四溅＋整层一抖）。
       · 你的雪球 20px、飞 300ms、沿路撒三团雪末；打中他＝他抖一下、脸上糊一片白。
     ⚠ 你扔的落点在**扔出去那一拍**就定（他挪得快，等球飞完再判几乎打不中）；
       他扔的命中在**落地那一拍**看你此刻站哪儿——躲就躲在这里。
     ⚠ 分界按层高的 0.52，不按他画在哪儿：手指够大、意思够直白（`.sf-zones` 那两枚标签写着）。 */
  var fight = null;  /* {cid,layer,hud,ta,you,marksEl,shotsEl,feetEl,endAt,mine,theirs,dodges,tt,taT,markT,wanderT,sayT,x,y,px,py,mark,drag} */
  var FIGHT_SPLIT = .52;

  function fightWhy(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    if (!cid) return 'nocid';
    if (groupOf(cid)) return 'group';
    if (!permOk(cid)) return 'perm';
    if (fight) return 'busy';
    if (sess) return 'busy';
    return '';
  }
  function fightHTML(diffCfg) {
    var dname = (diffCfg && diffCfg.name) || FIGHT_DIFFS.normal.name;
    /* 天上那层飘雪：固定 18 片，每片自己的落速／起点／大小／透明度（都走 CSS 变量）。
       不用 canvas：这一页只要「看得见在下雪」，雪球与脚印另有各自的节点。 */
    var flakes = '';
    for (var i = 0; i < 18; i++) {
      flakes += '<i style="--x:' + (Math.random() * 100).toFixed(2) + '%;--d:' +
        (7 + Math.random() * 8).toFixed(1) + 's;--dl:-' + (Math.random() * 12).toFixed(1) +
        's;--s:' + (.5 + Math.random() * .9).toFixed(2) + ';--o:' +
        (.26 + Math.random() * .46).toFixed(2) + '"></i>';
    }
    /* 页头：标题＋玩法＋计分条（收工同一排）。
       ⚠ 注释别写在 return 与表达式之间：含换行的块注释会被 ASI 当成行终止符，整个函数返回 undefined。 */
    return '<header class="sf-head">' +
      '<div class="sf-hd"><b>打雪仗 <button type="button" class="sf-diff" data-sf="diff" aria-label="切换难度">难度 · ' + XZ.esc(dname) + '</button></b><small>点上半屏扔 · 下半屏按住拖 · 点圈挡下</small></div>' +
      '<div class="sf-hud">' +
      '<span class="sf-score">你 <b class="sf-me">0</b> : <b class="sf-him">0</b> TA</span>' +
      '<i class="sf-sep" aria-hidden="true"></i>' +
      '<span class="sf-round">第 <b class="sf-round-n">1</b>/3 回 · <b class="sf-rscore">0:0</b></span>' +
      '<i class="sf-sep" aria-hidden="true"></i>' +
      '<span class="sf-clock">1:00</span>' +
      '<button type="button" class="sf-x" data-sf="stop" aria-label="结束这一局">收工</button>' +
      '</div>' +
      '</header>' +
      /* 自己的场景：天空（光／雪丘／飘雪）＋雪地——不再是压在聊天上的一层薄纱 */
      '<div class="sf-scene" aria-hidden="true">' +
      '<i class="sf-glow"></i>' +
      '<i class="sf-hill sf-hill-far"></i><i class="sf-hill sf-hill-near"></i>' +
      '<div class="sf-flakes">' + flakes + '</div>' +
      '</div>' +
      /* 两个大区的说明：不写这两句，没人猜得到「按住拖＝跑」 */
      '<div class="sf-zones" aria-hidden="true">' +
      '<span class="sf-zone sf-zone-top">点这儿扔</span>' +
      '<span class="sf-zone sf-zone-bot">按住拖 · 往哪跑就往哪拖</span>' +
      '</div>' +
      '<div class="sf-ground" aria-hidden="true"></div>' +
      '<div class="sf-streak" aria-hidden="true"></div>' +
      '<div class="sf-roundpop" aria-hidden="true"></div>' +
      '<div class="sf-feet" aria-hidden="true"></div>' +
      '<div class="sf-ta" aria-hidden="true"><span class="sf-ta-ava"></span></div>' +
      '<div class="sf-you" aria-hidden="true"><span class="sf-you-ava"></span></div>' +
      '<div class="sf-marks"></div>' +
      '<div class="sf-shots"></div>' +
      '<div class="sf-aim" aria-hidden="true"></div>' +
      '<div class="sf-splat" aria-hidden="true"></div>';
  }
  /* 返回键／Esc：层栈先收这一页（与擦玻璃同一套）。收场按「收工」记一次比分。 */
  function fightClose() { if (fight) endFight('stop'); }
  function startFight(cid) {
    cid = cid || (XZ.contactId && XZ.contactId()) || '';
    var why = fightWhy(cid);
    if (why) return { ok: false, why: why };
    ensureSnow();
    if (!inChat(cid)) { XZ.switchContact && XZ.switchContact(cid); }
    /* 挂在 #app 上：一整页（absolute inset 0、z-index 100），聊天记录／顶栏／输入栏都在它下面。
       以前挂在 .view.cx 里那层半透明压暗上，字透上来，用户当场问「为什么没有隐藏聊天记录」。 */
    var host = document.getElementById('app') || document.body;
    var dKey = diffOf(cid), dCfg = FIGHT_DIFFS[dKey];
    var layer = document.createElement('div');
    layer.className = 'cx-sf';
    layer.innerHTML = fightHTML(dCfg);
    host.appendChild(layer);
    var ta = layer.querySelector('.sf-ta'), ava = layer.querySelector('.sf-ta-ava');
    if (ava) ava.innerHTML = (XZ.faceHTML ? XZ.faceHTML(cid) : '');
    var you = layer.querySelector('.sf-you'), yava = layer.querySelector('.sf-you-ava');
    if (yava) yava.innerHTML = (XZ.face ? XZ.face() : '');
    var a0 = { w: layer.clientWidth || 360, h: layer.clientHeight || 700 };
    var startedAt = now();
    fight = { cid: cid, layer: layer, hud: layer.querySelector('.sf-hud'),
      headEl: layer.querySelector('.sf-head'), ta: ta, you: you,
      marksEl: layer.querySelector('.sf-marks'), shotsEl: layer.querySelector('.sf-shots'),
      feetEl: layer.querySelector('.sf-feet'), aimEl: layer.querySelector('.sf-aim'),
      streakEl: layer.querySelector('.sf-streak'), roundPopEl: layer.querySelector('.sf-roundpop'),
      startedAt: startedAt, endAt: startedAt + FIGHT_MS, mine: 0, theirs: 0, dodges: 0,
      round: 1, roundMine: 0, roundTheirs: 0, rounds: [], roundWins: { me: 0, ta: 0 },
      nextRoundAt: startedAt + FIGHT_ROUND_MS, aim: effAimFor(cid, dKey), diff: dCfg, diffKey: dKey, blocks: 0,
      tt: 0, taT: 0, markT: 0, wanderT: 0, sayT: 0, pushed: false, onResize: null,
      x: 0, y: 0, px: Math.round(a0.w / 2), py: Math.round(a0.h * .78), mark: null, drag: false, footAt: null };
    if (you) you.style.transform = 'translate(' + fight.px + 'px,' + fight.py + 'px)';
    if (XZ.pushLayer) { XZ.pushLayer(fightClose, layer); fight.pushed = true; }
    /* 转屏／分屏换了盒子大小：把两个人的站位重新夹进场地（不然你自己那枚会被挤到屏外）。 */
    fight.onResize = fightLayout;
    window.addEventListener('resize', fight.onResize);
    layer.addEventListener('pointerdown', fightTap);
    layer.addEventListener('pointermove', fightDrag);
    layer.addEventListener('pointerup', fightUp);
    layer.addEventListener('pointercancel', fightUp);
    layer.addEventListener('click', fightClick);
    paintFight();
    paintFightMarks();
    paintSnowTrace(cid);
    tingFight();
    wanderTa();
    /* 头一颗雪球按难度推迟：刚开局那一下人还在看计分条，扔早了只会白挨一下。 */
    fight.taT = setTimeout(taThrowLoop, dCfg.first);
    return { ok: true };
  }
  function paintFight() {
    if (!fight) return;
    var me = fight.hud.querySelector('.sf-me'), him = fight.hud.querySelector('.sf-him'),
      cl = fight.hud.querySelector('.sf-clock');
    var rn = fight.hud.querySelector('.sf-round-n'), rs = fight.hud.querySelector('.sf-rscore');
    if (me) me.textContent = String(fight.mine);
    if (him) him.textContent = String(fight.theirs);
    if (rn) rn.textContent = String(fight.round);
    if (rs) rs.textContent = fight.roundMine + ':' + fight.roundTheirs;
    if (cl) cl.textContent = clockTxt(fight.endAt - now());
    if (fight.layer) {
      var dfb = fight.layer.querySelector('.sf-diff');
      if (dfb) dfb.textContent = '难度 · ' + ((fight.diff && fight.diff.name) || '普通');
    }
  }
  /* 三回合计分：到点把这一回的比分记进 rounds（平局两边都不加胜场），
     然后进下一回。time 到账时最后半回由 finalizeRounds 补记。 */
  function recordRound(f) {
    f.rounds.push({ n: f.round, mine: f.roundMine, theirs: f.roundTheirs });
    if (f.roundMine > f.roundTheirs) f.roundWins.me++;
    else if (f.roundTheirs > f.roundMine) f.roundWins.ta++;
    f.roundMine = 0; f.roundTheirs = 0;
  }
  function finalizeRounds(f) {
    while (f.rounds.length < f.round && f.round <= FIGHT_ROUNDS) recordRound(f);
  }
  function roundPop(text) {
    if (!fight || !fight.roundPopEl) return;
    var el = fight.roundPopEl;
    el.textContent = '';
    var s = document.createElement('span');
    s.textContent = text;
    el.appendChild(s);
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
  }
  function nextRound() {
    if (!fight) return;
    var f = fight;
    cancelMark(f);
    recordRound(f);
    f.round++;
    f.nextRoundAt = f.startedAt + f.round * FIGHT_ROUND_MS;
    var last = f.rounds[f.rounds.length - 1];
    roundPop('第 ' + last.n + ' 回 · 你 ' + last.mine + ' : ' + last.theirs + ' TA');
    paintFight();
  }
  function paintFightMarks() {
    if (!fight || !fight.streakEl) return;
    var st = streakGet(fight.cid);
    var el = fight.streakEl;
    el.innerHTML = '';
    el.setAttribute('data-streak', String(st.streak));
    if (st.streak < 2) return;
    var n = Math.min(st.streak, 6);
    var html = '';
    for (var i = 0; i < n; i++) {
      html += '<i class="sf-winmark" style="--wm-i:' + i + ';left:' + (13 + i * 18) + '%;bottom:' + (9 + (i % 2) * 6) + '%">' + winmarkSVG() + '</i>';
    }
    html += '<span class="sf-streaklab">连胜 ' + st.streak + ' 场 · 雪地留痕</span>';
    el.innerHTML = html;
  }
  function tingFight() {
    if (!fight) return;
    paintFight();
    if (now() >= fight.nextRoundAt && fight.round < FIGHT_ROUNDS) nextRound();
    if (now() >= fight.endAt) {
      finalizeRounds(fight);
      endFight('time');
      return;
    }
    fight.tt = setTimeout(tingFight, 500);
  }
  function area() {
    var l = fight && fight.layer;
    if (!l) return { w: 360, h: 600 };
    var r = l.getBoundingClientRect();
    return { w: r.width, h: r.height, r: r };
  }
  /* 场地尺寸变了（转屏／分屏／键盘）：两个人和他站的位置都按新盒子夹回来。
     ⚠ 只夹位置，不重开一局、不清分。 */
  function fightLayout() {
    if (!fight) return;
    var a = area();
    if (!a.w || !a.h) return;
    fight.px = Math.max(30, Math.min(a.w - 30, fight.px));
    fight.py = Math.max(a.h * FIGHT_SPLIT + 8, Math.min(a.h - 62, fight.py));
    if (fight.you) {
      fight.you.style.transform = 'translate(' + Math.round(fight.px) + 'px,' + Math.round(fight.py) + 'px)';
    }
    var y0 = 180;
    if (fight.headEl && a.r) {
      var hr = fight.headEl.getBoundingClientRect();
      y0 = Math.max(150, Math.round(hr.bottom - a.r.top + 26));
    }
    var y1 = Math.max(y0 + 60, a.h * FIGHT_SPLIT - 40);
    fight.x = Math.max(52, Math.min(a.w - 52, fight.x));
    fight.y = Math.max(y0, Math.min(y1, fight.y));
    if (fight.ta) {
      fight.ta.style.transform = 'translate(' + Math.round(fight.x) + 'px,' + Math.round(fight.y) + 'px)';
    }
  }
  /* TA 在上面挪：每 1.8~3 秒换一个点。上半那一条（名片以下、分界线以上）是他的地盘。 */
  function wanderTa() {
    if (!fight) return;
    var a = area();
    var x = 52 + Math.random() * Math.max(1, a.w - 104);
    /* 他的地盘从页头下沿开始：整页之后页头是实打实占地方的（以前那枚 252 是照聊天顶栏量的）。 */
    var y0 = 180;
    if (fight.headEl && a.r) {
      var hr = fight.headEl.getBoundingClientRect();
      y0 = Math.max(150, Math.round(hr.bottom - a.r.top + 26));
    }
    var y1 = Math.max(y0 + 60, a.h * FIGHT_SPLIT - 40);
    var y = y0 + Math.random() * (y1 - y0);
    fight.x = x; fight.y = y;
    try {
      fight.ta.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    } catch (e) {}
    var mcfg = fight.diff || FIGHT_DIFFS.normal;
    fight.wanderT = setTimeout(wanderTa, mcfg.moveMin + Math.random() * (mcfg.moveMax - mcfg.moveMin));
  }
  function taSay(txt) {
    if (!fight) return;
    /* 只留一枚气泡：clearTimeout 会取消上一枚的移除计时，不先摘掉就会两枚叠在同一位置。 */
    var olds = fight.ta.querySelectorAll('.sf-bubble');
    for (var i = 0; i < olds.length; i++) {
      if (olds[i].parentNode) olds[i].parentNode.removeChild(olds[i]);
    }
    var b = document.createElement('span');
    b.className = 'sf-bubble';
    b.textContent = txt;
    fight.ta.appendChild(b);
    clearTimeout(fight.sayT);
    fight.sayT = setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 1300);
  }
  /* 一团雪末：`big` 用在大片扬起（躲开、命中）。 */
  function puff(x, y, big, cls) {
    if (!fight) return;
    var p = document.createElement('span');
    p.className = 'sf-puff' + (big ? ' is-big' : '') + (cls ? ' ' + cls : '');
    p.style.left = Math.round(x) + 'px';
    p.style.top = Math.round(y) + 'px';
    fight.shotsEl.appendChild(p);
    setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 520);
  }
  /* 雪星：七八粒朝四周甩出去（用 CSS 变量给每一粒自己的方向与远近）。 */
  function specks(x, y, n, spread) {
    if (!fight) return;
    for (var i = 0; i < (n || 7); i++) {
      var s = document.createElement('i');
      s.className = 'sf-speck';
      var ang = Math.random() * 6.2832, r = (spread || 30) * (.4 + Math.random() * .8);
      s.style.left = Math.round(x) + 'px';
      s.style.top = Math.round(y) + 'px';
      s.style.setProperty('--sx', Math.round(Math.cos(ang) * r) + 'px');
      s.style.setProperty('--sy', Math.round(Math.sin(ang) * r) + 'px');
      s.style.animationDelay = (Math.random() * 60 | 0) + 'ms';
      fight.shotsEl.appendChild(s);
      (function (el) { setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 640); })(s);
    }
  }
  /* 一道尾迹：沿飞行方向撒几团小雪末（用 p 的 0~1 插值）。 */
  function trail(x1, y1, x2, y2, n, delay) {
    for (var i = 1; i <= (n || 3); i++) {
      (function (k, cnt) {
        var p = k / (cnt + 1);
        setTimeout(function () {
          if (!fight) return;
          puff(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p, false, 'is-trail');
        }, (delay || 0) + Math.round(p * 300));
      })(i, n || 3);
    }
  }

  /* TA 扔过来：蓄力一缩 → 瞄着**你现在站的地方**扔（脚下亮一个暖圈）→ 1.15 秒后看你还在不在那儿。 */
  function taThrow() {
    if (!fight) return;
    var tcfg = fight.diff || FIGHT_DIFFS.normal;
    var mk0 = document.createElement('span');
    mk0.className = 'sf-ta-wind';
    fight.ta.appendChild(mk0);
    fight.ta.classList.add('is-windup');
    setTimeout(function () {
      if (!fight) return;
      fight.ta.classList.remove('is-windup');
      if (mk0.parentNode) mk0.parentNode.removeChild(mk0);
      var tx = fight.px, ty = fight.py;
      var mk = document.createElement('span');
      mk.className = 'sf-mark is-at-you';
      mk.style.left = Math.round(tx) + 'px';
      mk.style.top = Math.round(ty) + 'px';
      mk.innerHTML = '<i class="sf-mark-hint">点圈挡下</i>';
      fight.marksEl.appendChild(mk);
      var ball = document.createElement('span');
      ball.className = 'sf-ball is-ta';
      ball.style.left = Math.round(fight.x) + 'px';
      ball.style.top = Math.round(fight.y) + 'px';
      fight.shotsEl.appendChild(ball);
      trail(fight.x, fight.y, tx, ty, 3, 60);
      /* 难度定节奏与命中圈（准头仍在此基础上微调：越高飞得越快、圈越大）。 */
      var dur = Math.max(460, Math.round(tcfg.ballDur - (fight.aim - 55) * 2.4));
      var hitR = Math.max(18, tcfg.hitR + (fight.aim - 55) * 0.10);
      try {
        ball.animate([{ transform: 'translate(0,0) scale(.62)' },
          { transform: 'translate(' + Math.round(tx - fight.x) + 'px,' + Math.round(ty - fight.y) + 'px) scale(1)' }],
          { duration: dur, easing: 'cubic-bezier(.45,.06,.55,1)' });
      } catch (e) {}
      try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('flip', .9); } catch (e) {}
      var done = false;
      var finish = function () {
        if (done || !fight) return;
        done = true;
        fight.mark = null;
        if (mk.parentNode) mk.parentNode.removeChild(mk);
        if (ball.parentNode) ball.parentNode.removeChild(ball);
        var dx = tx - fight.px, dy = ty - fight.py;
        if (dx * dx + dy * dy > hitR * hitR) {      /* 跑开了：雪球砸在你刚才站的地方 */
          fight.dodges++;
          puff(tx, ty, true, 'is-snow');
          specks(tx, ty, 6, 26);
          if (Math.random() < .45) taSay(pick(TAUNT_YOUS));
          try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('glass', .55); } catch (e) {}
        } else {
          hitMe(tx, ty);
        }
      };
      fight.mark = { x: tx, y: ty, finish: finish, mkEl: mk, ballEl: ball };
      fight.markT = setTimeout(finish, dur);
    }, tcfg.windup || 240);
  }
  function taThrowLoop() {
    if (!fight) return;
    /* 上一颗还没落地（圈还亮着）就这一拍不扔：两个圈叠在一起，跑开这个躲不掉那个。 */
    if (!fight.mark) taThrow();
    /* 难度定节奏（简单 3~4.2 秒、普通 1.85~2.95 秒、困难 1.15~1.95 秒、地狱 0.6~1.1 秒）；准头再微调。 */
    var cfg = fight.diff || FIGHT_DIFFS.normal;
    var gap = cfg.gapMin + Math.random() * (cfg.gapMax - cfg.gapMin) + (55 - fight.aim) * 6;
    gap = Math.max(420, Math.min(5200, gap));
    fight.taT = setTimeout(taThrowLoop, gap);
  }
  function cancelMark(f) {
    if (!f) return;
    if (f.markT) { clearTimeout(f.markT); f.markT = 0; }
    var m = f.mark;
    f.mark = null;
    if (!m) return;
    try { if (m.mkEl && m.mkEl.parentNode) m.mkEl.parentNode.removeChild(m.mkEl); } catch (e) {}
    try { if (m.ballEl && m.ballEl.parentNode) m.ballEl.parentNode.removeChild(m.ballEl); } catch (e) {}
  }
  /* 挡圈：点他扔过来的落点圈就算挡下（不再算被打中，也不送分）。 */
  function blockMark() {
    if (!fight || !fight.mark) return false;
    var m = fight.mark;
    cancelMark(fight);
    fight.blocks++;
    puff(m.x, m.y, true, 'is-snow');
    specks(m.x, m.y, 7, 28);
    taSay(pick(['挡下了。', '这都挡得住。', '哎，偏了。']));
    try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('glass', .8); } catch (e) {}
    paintFight();
    return true;
  }
  function hitMe(x, y) {
    if (!fight) return;
    fight.theirs++;
    fight.roundTheirs++;
    paintFight();
    fight.layer.classList.remove('is-hit');
    void fight.layer.offsetWidth;
    fight.layer.classList.add('is-hit');
    fight.you.classList.remove('is-white');
    void fight.you.offsetWidth;
    fight.you.classList.add('is-white');
    if (x != null) { specks(x, y, 9, 34); puff(x, y, true, 'is-snow'); }
    taSay(pick(TAUNT_ME));
    try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('wood', 1); } catch (e) {}
  }
  function hitTa(x, y) {
    if (!fight) return;
    fight.mine++;
    fight.roundMine++;
    paintFight();
    fight.ta.classList.remove('is-ouch');
    void fight.ta.offsetWidth;
    fight.ta.classList.add('is-ouch');
    specks(x, y, 8, 30);
    puff(x, y, false, 'is-snow');
    taSay(pick(TAUNT_HIT));
    try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('wood', .9); } catch (e) {}
  }
  /* 高难度里他会躲你扔过来的雪球：落点报下去那一拍换到别处去（离落点至少 140px）。 */
  function taDodge(x, y) {
    if (!fight) return;
    var a = area();
    var y0 = 180;
    if (fight.headEl && a.r) {
      var hr = fight.headEl.getBoundingClientRect();
      y0 = Math.max(150, Math.round(hr.bottom - a.r.top + 26));
    }
    var y1 = Math.max(y0 + 60, a.h * FIGHT_SPLIT - 40);
    var nx = fight.x, ny = fight.y, tries = 0;
    while (tries++ < 12) {
      nx = 52 + Math.random() * Math.max(1, a.w - 104);
      ny = y0 + Math.random() * Math.max(1, y1 - y0);
      var dx = nx - x, dy = ny - y;
      if (dx * dx + dy * dy > 140 * 140) break;
    }
    fight.x = nx; fight.y = ny;
    try { fight.ta.style.transform = 'translate(' + Math.round(nx) + 'px,' + Math.round(ny) + 'px)'; } catch (e) {}
    puff(x, y, false, 'is-snow');
    taSay(pick(TAUNT_DODGE));
    try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('bubble', .45); } catch (e) {}
  }
  /* 你扔：从你站的地方飞向 (x,y)。落点在扔出去这一拍就定（他挪得快）。 */
  function myThrow(x, y) {
    if (!fight) return;
    var a = area();
    var sx = fight.px, sy = fight.py - 12;
    if (x == null) { x = fight.x; y = fight.y; }
    /* 准星闪一下：点了就得有回应，不然读作「没反应」 */
    if (fight.aimEl) {
      fight.aimEl.style.left = Math.round(x) + 'px';
      fight.aimEl.style.top = Math.round(y) + 'px';
      fight.aimEl.classList.remove('is-on');
      void fight.aimEl.offsetWidth;
      fight.aimEl.classList.add('is-on');
    }
    var ball = document.createElement('span');
    ball.className = 'sf-ball is-me';
    ball.style.left = Math.round(sx) + 'px';
    ball.style.top = Math.round(sy) + 'px';
    fight.shotsEl.appendChild(ball);
    trail(sx, sy, x, y, 3, 40);
    /* 一道小弧线：直线飞过去像「一颗点在移动」，抛出去才有扔的手感 */
    var mx = (x - sx) * .5, my = (y - sy) * .5 - Math.min(90, Math.abs(x - sx) * .22 + 26);
    try {
      ball.animate([{ transform: 'translate(0,0) scale(1.15)' },
        { transform: 'translate(' + Math.round(mx) + 'px,' + Math.round(my) + 'px) scale(1.02)', offset: .52 },
        { transform: 'translate(' + Math.round(x - sx) + 'px,' + Math.round(y - sy) + 'px) scale(.9)' }],
        { duration: 320, easing: 'cubic-bezier(.3,.05,.5,1)' });
    } catch (e) {}
    if (fight.you) {
      fight.you.classList.remove('is-throw');
      void fight.you.offsetWidth;
      fight.you.classList.add('is-throw');
    }
    try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('flip', .9); } catch (e) {}
    var cfg0 = fight.diff || FIGHT_DIFFS.normal;
    var dx0 = x - fight.x, dy0 = y - fight.y;
    var aimed = (dx0 * dx0 + dy0 * dy0) <= cfg0.pick * cfg0.pick;   /* 手指那点误差留够 */
    setTimeout(function () {
      if (ball.parentNode) ball.parentNode.removeChild(ball);
      if (!fight) return;
      var dc = fight.diff || FIGHT_DIFFS.normal;
      var dodged = dc.dodge > 0 && Math.random() < dc.dodge;
      if (aimed) { if (dodged) { taDodge(x, y); return; } hitTa(x, y); return; }
      var dx = x - fight.x, dy = y - fight.y;
      if (dx * dx + dy * dy <= dc.land * dc.land) { if (dodged) { taDodge(x, y); return; } hitTa(x, y); return; }
      puff(x, y, false, 'is-snow');
      if (Math.random() < .3) taSay(pick(TAUNT_DODGE));
      try { if (XZ.sound && XZ.sound.calmTap) XZ.sound.calmTap('bubble', .5); } catch (e) {}
    }, 310);
    void a;
  }
  /* 跑：点/拖到哪儿，人就到哪儿；路上每 46px 留一枚脚印，动的那一下压扁再弹回来。 */
  function moveMe(x, y) {
    if (!fight) return false;
    var a = area();
    var nx = Math.max(30, Math.min(a.w - 30, x));
    var ny = Math.max(a.h * FIGHT_SPLIT + 8, Math.min(a.h - 62, y));
    var dx = nx - fight.px, dy = ny - fight.py;
    if (dx * dx + dy * dy < 4) return false;
    fight.px = nx; fight.py = ny;
    try { fight.you.style.transform = 'translate(' + Math.round(nx) + 'px,' + Math.round(ny) + 'px)'; } catch (e) {}
    fight.you.classList.remove('is-hop');
    void fight.you.offsetWidth;
    fight.you.classList.add('is-hop');
    /* 脚印：别每一帧都留，走一段留一枚 */
    var lastF = fight.footAt;
    if (!lastF || (nx - lastF.x) * (nx - lastF.x) + (ny - lastF.y) * (ny - lastF.y) >= 46 * 46) {
      fight.footAt = { x: nx, y: ny };
      var f = document.createElement('i');
      f.className = 'sf-foot';
      f.style.left = Math.round(nx + (Math.random() * 8 - 4)) + 'px';
      f.style.top = Math.round(ny + 15) + 'px';
      fight.feetEl.appendChild(f);
      setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 1700);
    }
    return true;
  }
  function fightTap(e) {
    if (!fight) return;
    /* 页头（标题／计分条／收工）不是场地：点它不该甩出一颗雪球。 */
    if (e.target && e.target.closest && (e.target.closest('[data-sf]') || e.target.closest('.sf-head'))) return;
    var r = fight.layer.getBoundingClientRect();
    var x = e.clientX - r.left, y = e.clientY - r.top;
    e.preventDefault();
    /* 点他扔过来的落点圈＝挡下（圈外才继续算扔/跑）。 */
    if (fight.mark) {
      var kdx = x - fight.mark.x, kdy = y - fight.mark.y;
      if (kdx * kdx + kdy * kdy <= 58 * 58) { blockMark(); return; }
    }
    var dx = x - fight.x, dy = y - fight.y;
    /* 点他身上＝扔；上半＝朝点的地方扔；下半＝按住拖着跑 */
    if (dx * dx + dy * dy <= 60 * 60 || y < r.height * FIGHT_SPLIT) { myThrow(x, y); return; }
    fight.drag = true;
    try { fight.layer.setPointerCapture(e.pointerId); } catch (err) {}
    moveMe(x, y);
  }
  function fightDrag(e) {
    if (!fight || !fight.drag) return;
    var r = fight.layer.getBoundingClientRect();
    e.preventDefault();
    moveMe(e.clientX - r.left, e.clientY - r.top);
  }
  function fightUp() { if (fight) fight.drag = false; }
  function fightClick(e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-sf]') : null;
    if (!b) return;
    if (b.getAttribute('data-sf') === 'stop') endFight('stop');
    else if (b.getAttribute('data-sf') === 'diff') {
      if (fight) cycleDiff(fight.cid);
    }
  }
  function endFight(reason) {
    var f = fight;
    if (!f) return false;
    clearTimeout(f.tt); clearTimeout(f.taT); clearTimeout(f.markT);
    clearTimeout(f.wanderT); clearTimeout(f.sayT);
    cancelMark(f);
    /* 早收工也把当前这一回的比分补进三回账里（left 静默离开不补）。 */
    if (reason !== 'left') finalizeRounds(f);
    fight = null;
    try {
      f.layer.removeEventListener('pointerdown', fightTap);
      f.layer.removeEventListener('pointermove', fightDrag);
      f.layer.removeEventListener('pointerup', fightUp);
      f.layer.removeEventListener('pointercancel', fightUp);
      f.layer.removeEventListener('click', fightClick);
      if (f.onResize) window.removeEventListener('resize', f.onResize);
    } catch (e) {}
    if (f.layer.parentNode) f.layer.parentNode.removeChild(f.layer);
    if (f.pushed && XZ.dropLayer) { try { XZ.dropLayer(fightClose); } catch (e) {} }
    var a = f.mine, b = f.theirs;
    var rw = f.roundWins || { me: 0, ta: 0 };
    var outcome = (a > b || (a === b && rw.me > rw.ta)) ? 'win'
      : (a < b || (a === b && rw.ta > rw.me)) ? 'lose' : 'draw';
    var line = outcome === 'win' ? tpl(pick(WIN_TEXT), a, b)
      : outcome === 'lose' ? tpl(pick(LOSE_TEXT), a, b) : tpl(pick(DRAW_TEXT), a, b);
    if (reason === 'stop') line = '不打了——' + a + ' : ' + b + '。';
    /* 连胜账：赢一场 +1、输一场归零、平局不断；静默离开不记。 */
    var st0 = streakGet(f.cid), st = st0, streakNow = false;
    if (reason !== 'left' && !(reason === 'stop' && !a && !b)) {
      if (outcome === 'win') { st = { streak: st0.streak + 1, best: Math.max(st0.best, st0.streak + 1), at: now() }; streakPut(f.cid, st); streakNow = st.streak >= 2; }
      else if (outcome === 'lose') { if (st0.streak) { st = { streak: 0, best: st0.best, at: now() }; streakPut(f.cid, st); } }
    }
    var rs = (f.rounds || []).map(function (r) { return r.mine + ':' + r.theirs; }).join('、');
    var sys = '雪仗 ' + a + ' : ' + b + ' · ' + (outcome === 'win' ? '你赢了。' : outcome === 'lose' ? '你被糊了一脸。' : '打平。');
    if (rs) sys += (f.rounds.length >= FIGHT_ROUNDS ? '（三回 ' : '（回 ') + rs + '）';
    if (f.blocks > 0) sys += ' 挡下 ' + f.blocks + ' 球。';
    if (streakNow) sys += ' 连胜 ' + st.streak + ' 场，雪地里留下了专属痕迹。';
    if (XZ.push) {
      XZ.push('system', sys, {}, f.cid);
    }
    if (streakNow && reason !== 'left') line += ' 雪地里那几枚痕迹，记着你的 ' + st.streak + ' 连胜。';
    say(f.cid, XZ.ta(line, f.cid));
    if (reason !== 'left') { try { paintSnowTrace(f.cid); } catch (e) {} }
    if (XZ.touch) XZ.touch();
    return true;
  }

  /* ---------- 接线 ---------- */
  /* 点「来／等会儿」：收口在 document 捕获段（与擦雾卡的「擦开看」同一课）。 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (document.querySelector('.sel-mode')) return;
    var b = t.closest('[data-invite-act]');
    if (!b || !b.closest('.stage')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var mid = b.getAttribute('data-invite-mid') || '';
    var cid = XZ.contactId && XZ.contactId();
    var m = findMsg(cid, mid);
    if (!m || !m.invite || m.invite.state !== 'wait') return;
    if (b.getAttribute('data-invite-act') === 'off') {
      m.invite.state = 'skip';
      logTouch('skip', cid);
      if (XZ.touch) XZ.touch();
      repaintCard(cid, mid);
      say(cid, XZ.ta(pick(SKIP_TEXT), cid));
      return;
    }
    m.invite.state = 'on';
    if (XZ.touch) XZ.touch();
    repaintCard(cid, mid);
    startSession(cid, mid);
  }, true);

  /* 计分条上那枚【收工】（2026-12-07 用户：「踩脚印…收工按钮点不动，倒计时结束才可以动」）：
     以前只画了 <button data-inv="stop">，全仓没有任何地方接它——只能等 DUR_MS 自然收场。
     这里与「来／等会儿」同一条 document 捕获口收掉；雪面 z1、计分条 z2，按钮本来就压在
     雪面之上，这一下不会被雪面吃掉。 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var b = t.closest('[data-inv="stop"]');
    if (!b || !b.closest('.stage')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!sess) return;
    endSession('stop');
    if (XZ.touch) XZ.touch();
  }, true);

  /* 换天气／换联系人／数据变了：雪地图层上的连胜专属痕迹跟着刷新（同一位同一档不重画）。 */
  var snowTraceT = 0;
  function scheduleSnowTrace() {
    if (snowTraceT) clearTimeout(snowTraceT);
    snowTraceT = setTimeout(function () {
      snowTraceT = 0;
      if (XZ.view !== 'chuanxun') return;
      try { paintSnowTrace(); } catch (e) {}
    }, 150);
  }
  document.addEventListener('xz:weather', scheduleSnowTrace);
  document.addEventListener('xz:data', scheduleSnowTrace);

  /* 页面这一层的挂载/收起：会话与雪仗都挂在聊天页上，离开一定收。 */
  function mount(root) {
    leave(true);
    if (!root) return false;
    var cid0 = XZ.contactId && XZ.contactId();
    if (cid0) { try { paintSnowTrace(cid0); } catch (e) {} }
    return true;
  }
  function leave(quiet) {
    if (fight) endFight('left');
    if (sess) endSession('left', quiet);
    hudClear();
    return true;
  }

  XZ.Together = {
    render: render,
    tick: tick,
    inviteNow: inviteNow,
    inviteWhy: inviteWhy,
    invitePending: function (cid) { cid = cid || (XZ.contactId && XZ.contactId()) || ''; return !!pendingInvite(cid); },
    accept: function (mid) { var cid = XZ.contactId(); var m = findMsg(cid, mid); if (!m) return false; return startSession(cid, mid); },
    decline: function (mid) {
      var cid = XZ.contactId(), m = findMsg(cid, mid);
      if (!m || !m.invite) return false;
      m.invite.state = 'skip'; logTouch('skip', cid);
      if (XZ.touch) XZ.touch();
      repaintCard(cid, mid);
      return true;
    },
    startFight: startFight,
    fightWhy: fightWhy,
    aimOf: aimOf,
    setAim: setAim,
    diffOf: diffOf,
    diffCfg: diffCfg,
    diffName: diffName,
    setDiff: setDiff,
    cycleDiff: cycleDiff,
    diffs: DIFF_ORDER.map(function (k) { return { key: k, name: FIGHT_DIFFS[k].name }; }),
    streak: function (cid) { return streakGet(cid); },
    snowTrace: paintSnowTrace,
    fight: function () { return fight ? { on: true, cid: fight.cid, mine: fight.mine, theirs: fight.theirs,
      dodges: fight.dodges, taX: fight.x, taY: fight.y, px: fight.px, py: fight.py,
      round: fight.round, roundMine: fight.roundMine, roundTheirs: fight.roundTheirs,
      rounds: fight.rounds.map(function (r) { return { n: r.n, mine: r.mine, theirs: r.theirs }; }),
      roundWins: { me: fight.roundWins.me, ta: fight.roundWins.ta },
      aim: fight.aim, diff: fight.diffKey || (fight.diff && fight.diff.key) || 'normal',
      diffName: (fight.diff && fight.diff.name) || '普通', blocks: fight.blocks,
      mark: fight.mark ? { x: fight.mark.x, y: fight.mark.y } : null,
      left: Math.max(0, fight.endAt - now()) } : { on: false }; },
    /* 量具钩子：雪仗里「朝他扔」「跑开」「挡圈」——和真手指同一条路。 */
    fightThrow: function (x, y) { if (!fight) return false; myThrow(x, y); return true; },
    fightMove: function (x, y) { return moveMe(x, y); },
    fightBlock: function () { return blockMark(); },
    state: state,
    sessionOn: sessionOn,
    onMyStep: onMyStep,
    onUserSend: onUserSend,
    endSession: endSession,
    endFight: endFight,
    mount: mount,
    leave: leave,
    /* 量具收尾：把这一场、这一局都收掉，冷却账也清（否则下一段量具被 20 分钟挡住）。 */
    reset: function () {
      leave(true);
      try { localStorage.removeItem(LOG_KEY); } catch (e) {}
    }
  };
  /* asTick 那一拍按这个名字找（与 XZ.calmFogTick / XZ.askSurveyTick 同一位置的钩子）。 */
  XZ.togetherTick = tick;
})();
