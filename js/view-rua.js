/* 揉一揉 · 独立整页（#/rua?cid=c0）
   2026-12-05。用户：「只是rua虚拟精神体，没有设计与虚拟精神体页面的ui区分的页面」——
   原来「一起解压 → 揉一揉精神体」直接跳去 #/spirit（那一页是**观察手记**：显现手记、
   观察记录、再显现一次、历史与设定），揉只是它角落里的一段手势，读起来像附赠的。

   这一页只做一件事：揉。所以它的 UI 与精神体页完全分开：
     · 没有手记抬头／观察记录／显现期号／历史／设定——那些属于观察那一页；
     · 一只软垫、一只动物（默认 TA 的那只，可切到我那只）、一条「呼噜条」；
     · 手势：按住来回揉（累计行程）→ 呼噜条涨满 → 它呼噜一声、冒小心心、出一句话；
       轻点一下＝摸头。呼噜三次之后它就在手边趴下来（本场有效，不存档）。
     · 页脚一本本机小账（今天揉了 N 下 · 呼噜 M 次），与敲门那本同一口径：
       只记本机、只报今天，不落消息、不进档、不改神态。
   顶栏右上角那枚猫脸＝去精神体页看它一眼（两页互相认得，但各是各的 UI）。

   ⚠ 动物画法与受力层完全复用 XZ.Spirit：bodyG(cfg, mood, gid) 画身体，
     **外层 g 管落位、内层 .sp-squish 管压扁**——两套 transform 不能写在同一枚上。
   ⚠ 揉用 pointermove 的累计行程，不用 click：鼠标停住不动不算揉；
     手势落在动物上时 preventDefault，别让这一下变成滚页。
   ⚠ 换心情只换内层 HTML（squishEl.innerHTML = bodyG(...)），不重画整个 SVG：
     整块重画会把按住的那只手（pointer capture 与 .is-pet）丢掉。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  function cidFromHash() {
    var m = location.hash.match(/[?&]cid=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  /* 呼噜需要的累计行程（px）——比精神体页那段（420）同一手感。 */
  var NEED = 420;
  /* 本机小账只记今天：跨天自动从零开始算。 */
  var STAT_KEY = 'xz-rua';

  /* 呼噜时那句：只写动物身体做得出来的事（与精神体页同一条口径），
     TA 的那只由它替 TA 表态，我的那只只报动作。 */
  var PURR = {
    ta: [
      '它把下巴搁在你手心里，不动了。',
      '它翻过身，把最软的肚子露给你。',
      '它眯起眼，尾巴在你腕上绕了一圈。',
      '它收着爪，只把头往你掌心里顶。',
      '它喉咙里滚出一串呼噜，越揉越响。',
      '它半阖着眼，慢慢把耳朵放平了。'
    ],
    me: [
      '它顺着你的手躺下去，肚皮朝天。',
      '它把尾巴搭在你手背上，一动不动。',
      '它打了个哈欠，脑袋歪进你掌心。',
      '它四只爪子都松开了，任你揉。',
      '它把耳朵往后压，眼睛眯成两条缝。',
      '它蹭了蹭你的手，再没挪开。'
    ]
  };
  /* 轻点一下＝摸头：只给一句很轻的反应，不抢戏。 */
  var PAT = {
    ta: ['它抬眼看你一下，又低下头。', '它的耳朵动了一下。', '它把耳朵转向你的手。'],
    me: ['它眯了一下眼。', '它的尾巴尖弹了一下。', '它抬头，又趴回去。']
  };

  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function loadStat() {
    var st = { d: todayKey(), pats: 0, purrs: 0 };
    try {
      var raw = JSON.parse(localStorage.getItem(STAT_KEY) || 'null');
      if (raw && raw.d === st.d) {
        st.pats = Math.max(0, Number(raw.pats) || 0);
        st.purrs = Math.max(0, Number(raw.purrs) || 0);
      }
    } catch (e) {}
    return st;
  }
  function saveStat(st) {
    try { localStorage.setItem(STAT_KEY, JSON.stringify(st)); } catch (e) {}
  }

  XZ.ViewRua = {
    mount: function (root) {
      var cId = cidFromHash();
      var c0 = cId ? XZ.contacts().filter(function (c) { return c.id === cId; })[0] : XZ.contact();
      if (!c0 || XZ.isGroup(c0.id)) { location.hash = '#/home'; return; }
      if (XZ.featOn && !XZ.featOn('spirit', c0.id)) { if (XZ.toast) XZ.toast('「TA 的精神体」已关闭 · 去 设置 → 功能开关 打开'); location.hash = '#/home'; return; }
      var cid = c0.id;

      var who = 'ta';
      var stageEl, pageEl, artEl, fxEl, sayEl, nameEl, subEl, fillEl, meterVEl, noteEl, statEl;
      var gEl = null, squishEl = null;
      var acc = 0;              /* 这一只的呼噜条（当前这一只的累计行程） */
      var moodOf = { ta: 'calm', me: 'calm' };
      var session = { ta: 0, me: 0 };   /* 本场呼噜次数，用来判「趴下来」 */
      var stat = loadStat();
      var moodT = 0, sayT = 0, purrT = 0, patT = 0, offT = 0, quietT = 0, zzzT = 0;

      root.innerHTML =
        '<div class="view ruapage">' +
        '<header class="topbar ru-bar">' +
        '<button class="tb" data-go="home" aria-label="返回聊天">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">揉 一 揉</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" data-act="look" type="button" aria-label="去精神体页看它一眼" title="去精神体页看它一眼">' +
        XZ.icon.spirit + '</button>' +
        '</div></header>' +

        '<div class="vbody ru-body">' +
        '<div class="ru-head">' +
        '<h1 class="ru-name" id="ruName"></h1>' +
        '<p class="ru-sub" id="ruSub"></p>' +
        '</div>' +

        '<section class="ru-stage" id="ruStage" aria-label="揉一揉它的精神体">' +
        '<span class="ru-badge" id="ruBadge"></span>' +
        '<span class="ru-mat" aria-hidden="true"></span>' +
        '<div class="ru-art" id="ruArt"></div>' +
        '<div class="ru-fx" id="ruFx" aria-hidden="true"></div>' +
        '<div class="ru-say" id="ruSay" hidden></div>' +
        '</section>' +

        '<div class="ru-who" id="ruWho">' +
        '<button class="ru-chip sel" type="button" data-who="ta"></button>' +
        '<button class="ru-chip" type="button" data-who="me"></button>' +
        '</div>' +

        /* 我那只没设过时的一句提示（2026-12-06）：默认灰猫不是用户设过的自己，
           标出来并留一条去设定的路，别让它悄悄冒充。 */
        '<p class="ru-tip" id="ruTip" hidden>' +
        '<button class="ru-link" type="button" data-act="setme">这一只还没设过名字与样子 · 去设定</button></p>' +

        '<div class="ru-meter">' +
        '<div class="ru-meter-hd"><span class="ru-meter-k">呼 噜</span>' +
        '<span class="ru-meter-v" id="ruMeterV">还没呼噜</span></div>' +
        '<div class="ru-track"><i class="ru-fill" id="ruFill"></i></div>' +
        '</div>' +

        '<p class="ru-note" id="ruNote">按住它来回揉 · 轻点一下是摸头。不落消息，也不进存档。</p>' +
        '<p class="ru-stat" id="ruStat"></p>' +
        '</div></div>';

      stageEl = root.querySelector('#ruStage');
      pageEl = root.querySelector('.ruapage');
      artEl = root.querySelector('#ruArt');
      fxEl = root.querySelector('#ruFx');
      sayEl = root.querySelector('#ruSay');
      nameEl = root.querySelector('#ruName');
      subEl = root.querySelector('#ruSub');
      fillEl = root.querySelector('#ruFill');
      meterVEl = root.querySelector('#ruMeterV');
      noteEl = root.querySelector('#ruNote');
      statEl = root.querySelector('#ruStat');

      function cfgOf(w) { return w === 'me' ? XZ.Spirit.cfgMe(cid) : XZ.Spirit.cfg(cid); }
      function moodOfKey(w) {
        return XZ.Spirit.MOODS.filter(function (m) { return m.k === moodOf[w]; })[0] || XZ.Spirit.MOODS[0];
      }
      function gidOf(w) { return w === 'me' ? 'ruMistMe' : 'ruMistTa'; }
      /* 这一只是谁的（2026-12-06）：页头、垫子角、胶囊三处都写同一句话，
         别让人对着一只默认灰猫猜「这到底是不是我的」。 */
      function roleOf(w) {
        return w === 'me' ? '我的精神体' : (XZ.taWordOf(cid) + ' 的精神体');
      }
      function nameOf(w) {
        return w === 'me' ? XZ.Spirit.nameMe(cid) : XZ.Spirit.name(cid);
      }
      /* 胶囊里的小头像：取身体画法的头肩一段（viewBox 裁到脸与胸口），
         两只毛色不同，一眼分得清；gid 各一枚，别跟舞台那只撞 id。
         自定义展示（2026-12-23）时不画动物：有图片用图片，没图片用文字首字。 */
      function chipAva(w) {
        var cfg = cfgOf(w), m = moodOfKey(w);
        if (cfg.hide) {
          if (cfg.img) {
            return '<span class="ru-chip-ava ru-chip-cust" aria-hidden="true">' +
              '<img alt="" data-sp-img="' + XZ.esc(cfg.img) + '"' +
              (cfg.imgInline ? ' data-sp-img-inline="' + XZ.esc(cfg.imgInline) + '"' : '') + '></span>';
          }
          var ch = String(cfg.text || nameOf(w) || '·').replace(/\s+/g, '').slice(0, 1) || '·';
          return '<span class="ru-chip-ava ru-chip-cust" aria-hidden="true">' + XZ.esc(ch) + '</span>';
        }
        return '<span class="ru-chip-ava" aria-hidden="true">' +
          '<svg viewBox="58 40 174 148">' + XZ.Spirit.bodyG(cfg, m, w === 'me' ? 'ruAvaMe' : 'ruAvaTa') + '</svg>' +
          '</span>';
      }
      /* 字卡库「精神体」册抽一句：先抽库，库空回落内置（2026-12-23）。 */
      function toySay(dir, fallback) {
        var pool = [];
        try { if (XZ.toyPool) pool = XZ.toyPool('spirit', cid, dir) || []; } catch (e) {}
        return pick(pool.length ? pool : fallback);
      }

      function paintHead() {
        var cfg = cfgOf(who);
        var m = moodOfKey(who);
        nameEl.textContent = nameOf(who);
        /* 名字若是默认的「TA 的猫」，再写一遍「猫」就重复了——这一行报这一只是谁的、
           神态与实体化，不报形态（形态在胶囊上已经写着）。 */
        subEl.textContent = roleOf(who) + ' · ' + XZ.Spirit.moodName(cfg.species, m) + ' · ' + XZ.Spirit.solidWord(m.solid);
        root.querySelector('.ru-chip[data-who="ta"]').innerHTML =
          chipAva('ta') + '<span class="ru-chip-tx"><b>' + XZ.esc(nameOf('ta')) + '</b><i>' + XZ.esc(roleOf('ta')) + '</i></span>';
        root.querySelector('.ru-chip[data-who="me"]').innerHTML =
          chipAva('me') + '<span class="ru-chip-tx"><b>' + XZ.esc(nameOf('me')) + '</b><i>' + XZ.esc(roleOf('me')) +
          (!XZ.Spirit.meSet(cid) ? ' · 还没设' : '') + '</i></span>';
        var chips = root.querySelectorAll('.ru-chip');
        chips.forEach(function (b) { b.classList.toggle('sel', b.dataset.who === who); });
        stageEl.setAttribute('data-who', who);
        var badgeEl = root.querySelector('#ruBadge');
        if (badgeEl) badgeEl.textContent = roleOf(who);
        var tipEl = root.querySelector('#ruTip');
        if (tipEl) tipEl.hidden = !(who === 'me' && !XZ.Spirit.meSet(cid));
        if (XZ.Spirit.hydrateCustom) XZ.Spirit.hydrateCustom(root);
      }

      /* 画身体：外层 g 是落位，内层 .sp-squish 是受力层（压扁只加在内层）。
         自定义展示（2026-12-23）：勾了「不显示原来的动物」就用文字/图片顶替，
         外层仍挂 .ru-g、内层仍是 .sp-squish，揉一揉的手势照旧生效。 */
      function paintArt() {
        var cfg = cfgOf(who), m = moodOfKey(who);
        if (cfg.hide) {
          artEl.innerHTML = '<div class="ru-g ru-custom" data-who="' + who + '">' +
            '<div class="sp-squish ru-cust-in">' + XZ.Spirit.customHTML(cfg) + '</div></div>';
          gEl = artEl.querySelector('.ru-g');
          squishEl = artEl.querySelector('.sp-squish');
          if (XZ.Spirit.hydrateCustom) XZ.Spirit.hydrateCustom(artEl);
        } else {
          artEl.innerHTML =
            '<svg class="sp-cat-svg ru-cat" viewBox="0 0 300 260" aria-hidden="true">' +
            '<ellipse class="ru-floor" cx="150" cy="238" rx="76" ry="11"/>' +
            '<g class="ru-g" data-who="' + who + '"><g class="sp-squish">' +
            XZ.Spirit.bodyG(cfg, m, gidOf(who)) +
            '</g></g></svg>';
          gEl = artEl.querySelector('.ru-g');
          squishEl = artEl.querySelector('.sp-squish');
        }
        stageEl.setAttribute('data-who', who);
      }

      /* 换心情只换内层：外层 g 与 pointer capture 都得留着。
         自定义展示时内层是用户文字/图片，不替换。 */
      function setMood(w, key) {
        moodOf[w] = key;
        if (w !== who || !squishEl) { if (w === who) paintHead(); return; }
        var cfg = cfgOf(w), m = moodOfKey(w);
        if (!cfg.hide) squishEl.innerHTML = XZ.Spirit.bodyG(cfg, m, gidOf(who === w ? w : who));
        paintHead();
      }

      function updateMeter() {
        var pct = Math.min(1, acc / NEED);
        fillEl.style.width = (pct * 100).toFixed(1) + '%';
        stageEl.classList.toggle('is-near', pct >= .5);
        if (pageEl) pageEl.classList.toggle('is-near', pct >= .5);
        if (session[who] > 0) meterVEl.textContent = '呼噜 × ' + session[who] + (pct > .05 ? ' · 又揉起来了' : '');
        else if (pct >= .98) meterVEl.textContent = '就差一下';
        else if (pct >= .5) meterVEl.textContent = '揉起来了';
        else if (pct > .05) meterVEl.textContent = '再揉一会儿';
        else meterVEl.textContent = '还没呼噜';
      }

      function paintStat() {
        statEl.textContent = '本机小账 · 今天揉了 ' + stat.pats + ' 下 · 呼噜 ' + stat.purrs + ' 次';
      }

      function say(text, hold) {
        if (sayT) { clearTimeout(sayT); sayT = 0; }
        sayEl.textContent = text;
        sayEl.hidden = false;
        sayEl.classList.remove('is-in');
        void sayEl.offsetWidth;
        sayEl.classList.add('is-in');
        sayT = setTimeout(function () {
          sayT = 0;
          sayEl.hidden = true;
          sayEl.classList.remove('is-in');
        }, hold || 3200);
      }

      /* 指尖蹭过的那一圈小涟漪（0.6 秒散掉；位置是舞台内的 CSS 像素） */
      function touchRipple(x, y) {
        var t = document.createElement('i');
        t.className = 'ru-touch';
        t.style.left = x.toFixed(0) + 'px';
        t.style.top = y.toFixed(0) + 'px';
        fxEl.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 700);
      }
      /* 呼噜时那一圈往外漾的光环（垫子上的一枚圆，0.9 秒散掉） */
      function ring() {
        var r = document.createElement('i');
        r.className = 'ru-ring';
        fxEl.appendChild(r);
        setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 1000);
      }
      /* 一圈小星点，从它身上往四周散（每枚一个角度、一个距离） */
      function sparkles(n) {
        for (var i = 0; i < n; i++) {
          var sp = document.createElement('i');
          sp.className = 'ru-spark';
          sp.style.setProperty('--a', ((i / n) * 360 + Math.random() * 24).toFixed(0) + 'deg');
          sp.style.setProperty('--d', (34 + Math.random() * 46).toFixed(0) + 'px');
          sp.style.setProperty('--dl', (Math.random() * .12).toFixed(2) + 's');
          fxEl.appendChild(sp);
          (function (node) {
            setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1100);
          })(sp);
        }
      }
      function hearts(n) {
        for (var i = 0; i < n; i++) {
          var h = document.createElement('i');
          h.className = 'ru-heart';
          h.style.setProperty('--x', (30 + Math.random() * 40).toFixed(1) + '%');
          h.style.setProperty('--dx', ((Math.random() * 46 - 23) | 0) + 'px');
          h.style.setProperty('--dl', (Math.random() * .36).toFixed(2) + 's');
          h.style.setProperty('--s', (.75 + Math.random() * .7).toFixed(2));
          h.style.setProperty('--rot', ((Math.random() * 36 - 18) | 0) + 'deg');
          h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.4S3.9 14.7 3.9 9.6a4.5 4.5 0 0 1 8.1-2.5 4.5 4.5 0 0 1 8.1 2.5c0 5.1-8.1 10.8-8.1 10.8Z" fill="currentColor"/></svg>';
          fxEl.appendChild(h);
          (function (node) {
            setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 1900);
          })(h);
        }
      }
      /* 趴下之后每 2.4 秒冒一枚 z（最多三枚在飞） */
      function zzzLoop(on) {
        if (zzzT) { clearInterval(zzzT); zzzT = 0; }
        if (!on) return;
        zzzT = setInterval(function () {
          if (!fxEl.isConnected || fxEl.querySelectorAll('.ru-zzz').length > 2) return;
          var z = document.createElement('i');
          z.className = 'ru-zzz';
          z.textContent = 'z';
          z.style.setProperty('--dx', ((Math.random() * 18 - 2) | 0) + 'px');
          fxEl.appendChild(z);
          setTimeout(function () { if (z.parentNode) z.parentNode.removeChild(z); }, 3000);
        }, 1900);
      }

      function purr() {
        if (quietT) return;
        quietT = setTimeout(function () { quietT = 0; }, 620);
        acc = 0;
        session[who]++;
        stat.purrs++;
        saveStat(stat);
        stageEl.classList.add('is-purr');
        if (purrT) clearTimeout(purrT);
        purrT = setTimeout(function () { purrT = 0; stageEl.classList.remove('is-purr'); }, 680);
        /* 呼噜三件一起上：低频那串（趴下之后更低更长）、垫子上一圈光环、一圈散开的小星点。 */
        try { XZ.sound.petPurr(session[who] >= 3); } catch (e) {}
        ring();
        sparkles(6);
        hearts(5 + Math.floor(Math.random() * 4));
        if (moodT) clearTimeout(moodT);
        setMood(who, 'happy');
        /* 揉到第三回它就趴下了：这一场有效，换页/刷新又从坐姿开始。 */
        if (session[who] === 3) {
          stageEl.classList.add('is-melt');
          zzzLoop(true);
          say('它在你手边趴下了，不打算起来。', 3600);
          noteEl.textContent = '它已经趴下了。这一页关掉之前，它大概不会起来。';
        } else {
          say(toySay('purr:' + who, PURR[who]));
        }
        /* 9 秒没再揉就回到半阖（happy 是「正被揉」的样子，不是常态）。 */
        moodT = setTimeout(function () {
          moodT = 0;
          if (session[who] < 3) setMood(who, 'calm');
        }, 9000);
        updateMeter();
        paintStat();
      }

      function pat() {
        stat.pats++;
        saveStat(stat);
        stageEl.classList.add('is-pat');
        if (patT) clearTimeout(patT);
        patT = setTimeout(function () { patT = 0; stageEl.classList.remove('is-pat'); }, 260);
        try { XZ.sound.petPat(); } catch (e) {}
        ring();
        sparkles(3);
        acc = Math.min(NEED - 1, acc + 46);
        if (Math.random() < .5) say(toySay('pat:' + who, PAT[who]));
        updateMeter();
        paintStat();
      }

      /* ---------- 手势 ---------- */
      var pet = { down: false, x: 0, y: 0, total: 0, snd: 0, t0: 0, rect: null, mv: 0 };

      function artDown(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        var g = e.target && e.target.closest ? e.target.closest('.ru-g') : null;
        if (!g) return;
        e.preventDefault();
        pet.down = true; pet.x = e.clientX; pet.y = e.clientY;
        pet.total = 0; pet.t0 = Date.now(); pet.mv = 0;
        pet.rect = stageEl.getBoundingClientRect();
        if (quietT) { clearTimeout(quietT); quietT = 0; }
        stageEl.classList.add('is-petting');
        if (offT) { clearTimeout(offT); offT = 0; }
        try { stageEl.setPointerCapture(e.pointerId); } catch (err) {}
      }
      function artMove(e) {
        if (!pet.down) return;
        var dx = e.clientX - pet.x, dy = e.clientY - pet.y;
        pet.x = e.clientX; pet.y = e.clientY;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d <= .4) return;
        pet.total += d;
        acc = Math.min(NEED, acc + d);
        /* 指尖涟漪：每 4 次移动一枚——手在毛上蹭过去， pads 看得见 */
        if (pet.rect && ++pet.mv % 4 === 0) touchRipple(e.clientX - pet.rect.left, e.clientY - pet.rect.top);
        /* 压扁只在动的时候生效；停住 170ms 回弹（跟精神体页同一手感）。 */
        stageEl.classList.add('is-petting');
        if (offT) { clearTimeout(offT); offT = 0; }
        offT = setTimeout(function () {
          offT = 0;
          if (pet.down) stageEl.classList.remove('is-petting');
        }, 170);
        /* 蹭毛声：每 80ms 至多一记（限频在 sound.js 里），响度跟着这一下的速度走。 */
        try { XZ.sound.petRub(d / 12); } catch (err) {}
        updateMeter();
        if (acc >= NEED) purr();
        e.preventDefault();
      }
      function artUp() {
        if (!pet.down) return;
        var quick = pet.total < 8 && Date.now() - pet.t0 < 500;
        pet.down = false;
        if (offT) { clearTimeout(offT); offT = 0; }
        stageEl.classList.remove('is-petting');
        if (quick) pat();
      }

      /* 换一只揉：呼噜条按「这一只」重算，心情各自记。 */
      function setWho(w) {
        if (w === who) return;
        who = w;
        acc = 0;
        stageEl.classList.toggle('is-melt', session[who] >= 3);
        zzzLoop(session[who] >= 3);
        noteEl.textContent = session[who] >= 3
          ? '它已经趴下了。这一页关掉之前，它大概不会起来。'
          : '按住它来回揉 · 轻点一下是摸头。不落消息，也不进存档。';
        paintArt();
        paintHead();
        updateMeter();
      }

      paintArt();
      paintHead();
      updateMeter();
      paintStat();

      /* 「‹」回上一页（从一起解压小册进来就回聊天页），冷启动才落 home。 */
      root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
      root.querySelector('[data-act="look"]').addEventListener('click', function () {
        XZ.go('spirit?cid=' + encodeURIComponent(cid));
      });
      /* 「还没设 · 去设定」：直接落到观察页（那一页右上角就是设定面板），
         这一页自己不写设定（量具守「只揉不记账」）。 */
      root.querySelector('[data-act="setme"]').addEventListener('click', function () {
        XZ.go('spirit?cid=' + encodeURIComponent(cid));
      });
      root.querySelector('#ruWho').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('.ru-chip') : null;
        if (!b) return;
        setWho(b.dataset.who === 'me' ? 'me' : 'ta');
      });

      stageEl.addEventListener('pointerdown', artDown);
      stageEl.addEventListener('pointermove', artMove);
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
        stageEl.addEventListener(t, artUp);
      });
      stageEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

      return function () {
        if (moodT) { clearTimeout(moodT); moodT = 0; }
        if (sayT) { clearTimeout(sayT); sayT = 0; }
        if (purrT) { clearTimeout(purrT); purrT = 0; }
        if (patT) { clearTimeout(patT); patT = 0; }
        if (offT) { clearTimeout(offT); offT = 0; }
        if (quietT) { clearTimeout(quietT); quietT = 0; }
        if (zzzT) { clearInterval(zzzT); zzzT = 0; }
        pet.down = false;
        gEl = null; squishEl = null;
      };
    }
  };
})();
