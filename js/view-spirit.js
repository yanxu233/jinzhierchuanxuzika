/* 虚拟精神体页（#/spirit）——双向版 · 只看的观察页
   从聊天页**长按顶栏头像**进来（`#/spirit?cid=c0`，view-chuanxun.js 的
   TOP_PRESS_MS 那一段），一整页看两位精神体：
   TA 的（大，居左）＋ 我的（小，右下），互动现场随机。
   ⚠ 入口只有一个（2026-11-20 夜联系人页顶栏那排撤掉后没有第二个），
     所以顶栏「‹」回的是**聊天页**；别照旧口径写 #/profile——
     从聊天页进来却退到联系人页，等于退错一层（用户 2026-11-21 报过）。
   ⚠ 跟联系人页「此刻」状态卡无关（2026-11-20 用户定）：神态、显现、
     小动作、传话、两条随机语境全部现场随机，走 XZ.Spirit（XZ.pick 同口径）。
   ⚠ 2026-11-21 七改（用户三句）：
     ① 只用来查看——不再摆七枚语境钮，语境每场随机带两条；
     ② 右上角「历史记录」——每次显现落一条（data.spirit[cid].hist，最多 40）；
     ③ 三种形态（猫／兔／狐）＋ 开场 22% 概率被联系人把两只一起换形
        ＋ 体型四档（一样大／TA 大／我 大／随机）。形态/体型落 data.spirit。
   页面不自己 Math.random 翻池，只调 XZ.Spirit.scene / line / pairSVG。
   ⚠ 设定（名字/毛色/瞳色/形态）是用户内容：TA 的与我的各按 cid
     存在 data.spirit[cid] 与 data.spirit[cid].me。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  function cidFromHash() {
    var m = location.hash.match(/[?&]cid=([^&]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  /* 任意色值：接受 #RGB / #RRGGBB（# 可省），三位自动展开；不合法返回 ''。
     毛色/瞳色是用户内容（同头像），全站去色相那条规矩不管它们。 */
  function normHex(v) {
    var s = String(v == null ? '' : v).trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(s)) {
      s = s.split('').map(function (c) { return c + c; }).join('');
    }
    return /^[0-9a-fA-F]{6}$/.test(s) ? '#' + s.toLowerCase() : '';
  }

  function topbar() {
    return '<header class="topbar">' +
      '<button class="tb" data-go="home" aria-label="返回聊天">' + XZ.icon.back + '</button>' +
      /* 标题＝换一位（2026-12-05 用户：「虚拟精神体……直接在侧边栏打开要可以切换联系人」）：
         这一页从侧边栏进来时只是一个入口，不是「这一位」的专属页；点标题摊一份单聊名单。
         长按头像进来时也认这一下（同一页，不另做第二套入口）。
         ⚠ 小箭头用 SVG（不是文字）：`.tb-title` 的 textContent 仍是「虚拟精神体」，
           老量具按那句断言，别换成「▾」这种字。 */
      '<span class="tb-title tb-title-who" role="button" tabindex="0" data-act="who" ' +
      'aria-label="虚拟精神体 · 换一位联系人" title="换一位联系人看">虚拟精神体' +
      '<svg class="sp-who-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 10 4 4 4-4"/></svg>' +
      '</span>' +
      '<div class="tb-acts">' +
      /* 2026-12-05：揉一揉搬出去成了独立页（#/rua）。这一页只负责看，
         揉从这枚爪印过去——两页互相认得，但 UI 各是各的。 */
      '<button class="tb" data-act="rua" type="button" aria-label="去揉一揉" title="去揉一揉">' +
      (XZ.icon.paw || '') + '</button>' +
      '<button class="tb" data-act="hist" type="button" aria-label="历史记录" title="历史记录">' + XZ.icon.history + '</button>' +
      '<button class="tb" data-act="set" aria-label="设定虚拟精神体" title="设定虚拟精神体">' + XZ.icon.gear + '</button>' +
      '</div></header>';
  }

  /* 一小格信号：几格亮、几格暗（距离远近的比喻） */
  function signalHTML(n) {
    var s = '';
    for (var i = 1; i <= 5; i++) s += '<i' + (i <= n ? ' class="on"' : '') + '></i>';
    return s;
  }

  XZ.ViewSpirit = {
    mount: function (root) {
      var cId = cidFromHash();
      var c0 = cId ? XZ.contacts().filter(function (c) { return c.id === cId; })[0] : XZ.contact();
      if (!c0 || XZ.isGroup(c0.id)) { location.hash = '#/home'; return; }
      if (XZ.featOn && !XZ.featOn('spirit', c0.id)) { if (XZ.toast) XZ.toast('「TA 的精神体」已关闭 · 去 设置 → 功能开关 打开'); location.hash = '#/home'; return; }
      var cid = c0.id;

      root.innerHTML =
        '<div class="view sppage">' + topbar() +
        '<div class="vbody sp-body">' +

        /* 显现手记：动物、双方名牌与当下的身体状态收在同一页。 */
        '<section class="sp-stage" id="spStage"></section>' +

        /* 观察记录住在一张纸卡里（v170）：页底是灰，纸卡是白，
           三层材质跟站内别的整页一致；DOM 与量具钩子一个没动。 */
        '<div class="sp-papers">' +
        /* 观察记录是这一页唯一的内容——首屏先看到它这一场做了什么（360×800 量具守着前两则）。
           ⚠ 「窝」与「观察册」都已撤（2026-12-01 用户：「这个窝本来就是多余的，里面显示的内容
           明明是其他功能里的」／「观察册的 ui 很莫名其妙，我只想看观察记录的全部记录」）。 */
        '<section class="sp-read" id="spRead"></section>' +
        '</div>' +

        '<div class="sp-after">' +
        '<button class="send sp-roll" id="spRoll" type="button">再显现一次</button>' +
        '<span>每次显现都会留下一页</span>' +
        '</div>' +

        '</div></div>';

      var stageEl = root.querySelector('#spStage');
      var readEl = root.querySelector('#spRead');
      var rollEl = root.querySelector('#spRoll');
      var scene = null, sceneAt = Date.now(), washTimer = null, busy = false;
      /* 太久没来那一场先带一条「离合」；首次与「再显现一次」同一口径。 */
      var forceSep = false;

      /* 揉一揉的入门提示只出现到第一次真揉为止（本机记，不进存档）。 */
      var PET_HINT_KEY = 'xz-spirit-pet-hint';
      function petHintOn() {
        try { return !localStorage.getItem(PET_HINT_KEY); } catch (e) { return false; }
      }
      function petHintDone() {
        try { localStorage.setItem(PET_HINT_KEY, '1'); } catch (e) {}
      }

      /* 实体化程度：把 solid 画成一句人话，别摆数字 */
      var solidWord = XZ.Spirit.solidWord;

      /* 开场换形：联系人偶尔会把两只一起换个样子（2026-11-21 七改，用户口径
         「每次打开这个功能还有概率触发联系人更换了精神体的形态，把两个人的都更换了」）。
         概率钉在这儿；换完落账（setCfg/setCfgMe），所以刷新也还是新样子。
         'rand' 的体型档不属于换形事件——那是用户自己设的。 */
      var FORM_SWAP_PCT = 22;

      function paintStage() {
        var cfg = XZ.Spirit.cfg(cid);
        var cfgMe = XZ.Spirit.cfgMe(cid);
        var m = scene.mood, mm = scene.me.mood;
        stageEl.dataset.mood = m.k;
        var taName = XZ.Spirit.name(cid), meName = XZ.Spirit.nameMe(cid);
        /* 大日期戳：这一页的编辑感来自字号落差，不来自多加色块。
           `<time>` 节点保留（量具按它找），戳只是旁边的装饰。 */
        var dt = new Date(sceneAt);
        var stampDay = ('0' + dt.getDate()).slice(-2);
        var stampMon = ('0' + (dt.getMonth() + 1)).slice(-2);
        /* 期号取真实历史条数（v174）：这是这一页唯一「越看越多」的数字，
           放在抬头当一期手记的刊号，比再添一枚装饰图形有内容。 */
        var issueNo = Math.max(1, XZ.Spirit.histOf(cid).length);
        /* 自定义展示（2026-12-23）：某一侧勾了「不显示原来的动物」，那一侧就换成
           用户写的文字 / 放的图片；另一侧若仍是动物，就单画那一只。 */
        function pairSideHTML(tag, c, mood) {
          if (c.hide) {
            return '<div class="sp-cust-side sp-cust-' + tag + '" data-who="' + tag + '">' +
              '<div class="sp-squish sp-cust-in">' + XZ.Spirit.customHTML(c) + '</div></div>';
          }
          return '<div class="sp-cust-side sp-animal-side">' +
            '<svg class="sp-cat-svg" viewBox="0 0 300 260" aria-hidden="true">' +
            '<g data-sp="' + XZ.esc(c.species) + '" data-mood="' + mood.k + '" data-who="' + tag + '" ' +
            'transform="translate(15,14) scale(0.9)"><g class="sp-squish">' +
            XZ.Spirit.bodyG(c, mood, tag === 'ta' ? 'spMistA' : 'spMistB') +
            '</g></g></svg></div>';
        }
        var pairArt = (cfg.hide || cfgMe.hide)
          ? '<div class="sp-cust-pair">' + pairSideHTML('ta', cfg, m) + pairSideHTML('me', cfgMe, mm) + '</div>'
          : XZ.Spirit.pairSVG(cfg, m, cfgMe, mm, scene.size);
        stageEl.innerHTML =
          /* 两层包壳留在 DOM（v172 暗窗已由 v173 撤回，这里只作结构用），钩子一个没动。 */
          '<div class="sp-window">' +
          '<div class="sp-page-head">' +
          '<div class="sp-head-l">' +
          '<span class="sp-page-kicker">显现手记</span>' +
          '<time class="sp-page-time" datetime="' + dt.toISOString() + '">' +
          XZ.esc(XZ.dayLabel(sceneAt)) + ' · ' + XZ.esc(XZ.hm(sceneAt)) + '</time>' +
          '<span class="sp-issue">第 ' + issueNo + ' 次显现</span>' +
          '</div>' +
          '<div class="sp-stamp" aria-hidden="true"><b>' + stampDay + '</b>' +
          '<span>' + stampMon + ' / ' + dt.getFullYear() + '</span></div>' +
          '</div>' +
          '<div class="sp-cat-wrap" id="spCatWrap">' +
          '<div class="sp-presence" aria-hidden="true"></div>' +
          pairArt +
          /* 揉一揉的入门提示（2026-12-05）：只给第一次来的人看一眼，
             真揉过一下就写本机旗标，之后不再占版面。 */
          (petHintOn() ? '<span class="sp-pet-tip" id="spPetTip">按住揉一揉</span>' : '') +
          '</div>' +
          '<div class="sp-pair">' +
          '<div class="sp-person">' +
          '<span class="sp-person-k">' + XZ.esc(XZ.taWordOf(cid)) + '</span>' +
          /* 名字＝设定入口（2026-12-05 用户报「无法设置名字」）：侧边栏那行写着「设名字」，
             人第一反应是点名字，而不是去右上角找齿轮；点这里直接开设定、并落在这一只的页签上。 */
          '<h1 class="sp-nm"><button class="sp-nm-tap" type="button" data-name="ta" ' +
          'title="点一下改名字与样子" aria-label="改这一只的名字与样子">' + XZ.esc(taName) + '</button></h1>' +
          '<p class="sp-person-state">' + XZ.esc(XZ.Spirit.speciesName(cfg.species)) + ' · ' +
          XZ.esc(XZ.Spirit.moodName(cfg.species, m)) + ' · ' + XZ.esc(solidWord(m.solid)) + '</p></div>' +
          '<span class="sp-pair-mark" aria-hidden="true">／</span>' +
          '<div class="sp-person sp-person-me">' +
          '<span class="sp-person-k">我</span>' +
          '<h2 class="sp-nm-me"><button class="sp-nm-tap" type="button" data-name="me" ' +
          'title="点一下改名字与样子" aria-label="改我的这一只的名字与样子">' + XZ.esc(meName) + '</button></h2>' +
          '<p class="sp-person-state">' + XZ.esc(XZ.Spirit.speciesName(cfgMe.species)) + ' · ' +
          XZ.esc(XZ.Spirit.moodName(cfgMe.species, mm)) + ' · ' + XZ.esc(solidWord(mm.solid)) + '</p></div>' +
          '</div>' +
          '</div>' + /* /sp-window */
          '<div class="sp-readout">' +
          /* 两只各自的自处小动作各一行：只用来观察 TA 的状态，所以 TA 那行在前、
             我的在后（2026-11-28 用户圈图：「圈起来的地方不应该显示联系人的虚拟精神体的状态吗」）。
             ⚠ DOM 仍只留一个 .sp-mine（量具按它取 textContent），别拆成两个。 */
          '<div class="sp-mine">' +
          '<span class="sp-mine-row"><b>' + XZ.esc(XZ.taWordOf(cid)) + '的精神体</b>' +
          XZ.esc((scene.ta && scene.ta.act) || '') + '</span>' +
          '<span class="sp-mine-row"><b>我的精神体</b>' + XZ.esc(scene.me.act || '') + '</span>' +
          '</div>' +
          /* 信号也成双：TA 一列、我一列，两枚独立掷（同一句「精神信号」领着）。 */
          '<div class="sp-sig"><span class="sp-sig-k">精神信号</span><span class="sp-sig-pair">' +
          '<span class="sp-sig-row"><i>' + XZ.esc(XZ.taWordOf(cid)) + '</i><span class="sp-sig-bar">' +
          signalHTML(scene.signal) + '</span></span>' +
          '<span class="sp-sig-row"><i>我</i><span class="sp-sig-bar">' +
          signalHTML(scene.signalMe || scene.signal) + '</span></span>' +
          '</span></div>' +
          '</div>'; /* /sp-readout */
        if (XZ.Spirit.hydrateCustom) XZ.Spirit.hydrateCustom(stageEl);
      }

      /* 这一场摊开的几行：三行固定（显现／靠近／双向）＋当场抽到的两条语境。
         ⚠ 标题只描述**看得见的层次**，不写「读心」这类替用户下结论的口吻
         （2026-11-21 用户：「我本来就是自己从这个虚拟精神体里观察联系人的状态，
         而不需要你多嘴」）。 */
      function sceneRows() {
        return [
          { n: '显 现', k: 'manifest', cls: 'fix', t: scene.manifest || '' },
          { n: '靠 近', k: 'link', cls: 'fix', t: XZ.ta(scene.read || '', cid) },
          /* 双向那行按**当下**的形态/名字重拼（模板在 scene.mutualTpl）：
             在设定里把猫换成狐，这一行不能还念「TA 的猫」。 */
          { n: '双 向', k: 'mutual', cls: 'fix',
            t: scene.mutualTpl ? XZ.Spirit.mutualOf(cid, scene.mutualTpl) : (scene.mutual || '') }
        ].concat(scene.ctx.map(function (c) {
          return { n: c.n, k: c.k, cls: 'ctx', t: XZ.ta(c.text, cid) };
        }));
      }

      function paintRead() {
        var rows = sceneRows();
        /* 三行「这一场固定看到的」与两行「偶遇」分成两段：不是加线把内容切格，
           而是一根短发丝＋小题，让读者知道前 three 行是常设、后两行是这次撞见的。
           ⚠ 分隔条不是 .sp-rd，量具按 .sp-read .sp-rd 数仍是 5。 */
        /* 编号是排版不是新控件：mono 序号放在 data-n，由 CSS 伪元素画出来。
           ⚠ 不写进 .sp-rd-t 的文本——量具按它的 textContent 钉「显现」等标签原文。 */
        function rowHTML(r) {
          return '<div class="sp-rd ' + (r.cls || '') + '"><span class="sp-rd-t" data-n="' +
            ('0' + (rows.indexOf(r) + 1)).slice(-2) + '">' + XZ.esc(r.n) + '</span>' +
            '<p>' + XZ.esc(r.t) + '</p></div>';
        }
        var fixed = rows.filter(function (r) { return r.cls !== 'ctx'; });
        var extra = rows.filter(function (r) { return r.cls === 'ctx'; });
        readEl.innerHTML =
          '<div class="sp-read-hd"><span>观察记录</span><span>本页 ' + rows.length + ' 则</span></div>' +
          '<div class="sp-entries">' + fixed.map(rowHTML).join('') +
          (extra.length ? '<div class="sp-rd-sep"><span>这一场偶遇</span><i></i></div>' + extra.map(rowHTML).join('') : '') +
          '</div>';
      }

      /* 落一条历史（每位最多 40 条）：两只的形态 + 神态 + 信号 + 这一场摊开的每一行。
         存的是**那一刻的话**（名字/称呼已换好），历史面板直接照着画。 */
      function recordScene() {
        var cfg = XZ.Spirit.cfg(cid), cfgMe = XZ.Spirit.cfgMe(cid);
        var rows = sceneRows();
        XZ.Spirit.histAdd(cid, {
          t: Date.now(),
          st: XZ.Spirit.speciesName(cfg.species),
          sm: XZ.Spirit.speciesName(cfgMe.species),
          sz: scene.size,
          mt: XZ.Spirit.moodName(cfg.species, scene.mood) + ' · ' + solidWord(scene.mood.solid),
          mm: XZ.Spirit.moodName(cfgMe.species, scene.me.mood) + ' · ' + solidWord(scene.me.mood.solid),
          sig: scene.signal,
          sigMe: scene.signalMe,
          /* sd/msd＝那一刻的实体化数值：历史里的「比上一次更实/更淡」只认它，
             老档没有这两个数就不报那一条，不拿文字反推。 */
          sd: scene.mood.solid,
          msd: scene.me.mood.solid,
          dk: scene.dayKey || '',
          lines: rows
        });
      }

      function paintAll() { paintStage(); paintRead(); }

      function reroll() {
        if (busy) return;
        busy = true;
        rollEl.disabled = true;
        /* 洗牌那半秒先淡下去，落定再凝实——「情绪波动时实体化」的手感 */
        var pg = root.querySelector('.sppage');
        if (pg) pg.classList.add('xz-wash');
        washTimer = setTimeout(function () {
          sceneAt = Date.now();
          /* 日定场：当天的底不变，只换这一场的句子。 */
          scene = XZ.Spirit.scene(cid, { daily: true, forceSeparation: forceSep });
          scene.size = XZ.Spirit.sizeNow(cid);
          paintAll();
          recordScene();
          if (pg) pg.classList.remove('xz-wash');
          rollEl.disabled = false;
          busy = false;
          washTimer = null;
        }, 520);
      }

      /* 设定面板：整页壳，顶部两枚页签切「TA 的猫 / 我的猫」，两张表单同一副骨架。
         毛色/瞳色给预设色卡 + 自由取色；名字一行（花纹已删）。
         first＝先摊哪一只（'me' 从「我的」名字点进来时为 'me'；齿轮进来仍是 TA 那只）。 */
      function openSettings(first) {
        var pick = first === 'me' ? 'me' : 'ta';
        function formHTML(tag, cfg, ph) {
          function swatches(list, key, sel) {
            return list.map(function (o) {
              return '<button class="sp-sw' + (sel === o.c ? ' sel' : '') + '" type="button" ' +
                'data-k="' + key + '" data-v="' + o.c + '" title="' + XZ.esc(o.n) + '" ' +
                'aria-label="' + XZ.esc(o.n) + '"><i style="background:' + o.c + '"></i></button>';
            }).join('');
          }
          function segSpecies(sel) {
            return XZ.Spirit.SPECIES.map(function (p) {
              var preview = {
                name: cfg.name, coat: cfg.coat, eye: cfg.eye, species: p.k
              };
              return '<button class="sp-pat sp-sp' + (sel === p.k ? ' sel' : '') + '" type="button" ' +
                'data-v="' + p.k + '"><span class="sp-sp-art">' +
                XZ.Spirit.catSVG(preview, XZ.Spirit.MOODS[1]) + '</span><span>' + p.n + '</span></button>';
            }).join('');
          }
          return '<div class="sp-idcard">' +
            '<div class="sp-live" data-role="preview">' +
            XZ.Spirit.catSVG(cfg, XZ.Spirit.MOODS[1]) + '<span>此刻形象</span></div>' +
            '<div class="sp-idfields"><label for="spSetName-' + tag + '">名字</label>' +
            '<input class="input" id="spSetName-' + tag + '" maxlength="12" placeholder="' + ph +
            '" value="' + XZ.esc(cfg.name) + '"></div></div>' +
            '<section class="sp-set-card"><div class="sp-card-hd"><span>形 态</span><small>选一个轮廓</small></div>' +
            '<div class="sp-pats sp-sps" data-role="sps">' + segSpecies(cfg.species) + '</div></section>' +
            '<section class="sp-set-card"><div class="sp-card-hd"><span>颜 色</span><small>毛色与瞳色</small></div>' +
            '<div class="sp-color-row"><div class="sp-color-label"><span>毛色</span><small>身体与耳背</small></div>' +
            '<div class="sp-sws" data-role="coat">' + swatches(XZ.Spirit.COATS, 'coat', cfg.coat) + '</div>' +
            '<div class="sp-custom"><span>任意颜色</span>' +
            '<input type="color" data-role="coatX" value="' + cfg.coat + '" aria-label="毛色取色盘">' +
            '<input class="input sp-hex" data-role="coatHex" maxlength="7" spellcheck="false" ' +
            'aria-label="毛色色值" placeholder="#RRGGBB" value="' + cfg.coat + '"></div></div>' +
            '<div class="sp-color-row"><div class="sp-color-label"><span>瞳色</span><small>眼睛里的光</small></div>' +
            '<div class="sp-sws" data-role="eye">' + swatches(XZ.Spirit.EYES, 'eye', cfg.eye) + '</div>' +
            '<div class="sp-custom"><span>任意颜色</span>' +
            '<input type="color" data-role="eyeX" value="' + cfg.eye + '" aria-label="瞳色取色盘">' +
            '<input class="input sp-hex" data-role="eyeHex" maxlength="7" spellcheck="false" ' +
            'aria-label="瞳色色值" placeholder="#RRGGBB" value="' + cfg.eye + '"></div></div></section>' +
            '<section class="sp-set-card sp-custcard"><div class="sp-card-hd"><span>自 定 义</span><small>隐藏原动物，换成文字或图片</small></div>' +
            '<label class="sp-cust-hiderow"><input type="checkbox" data-role="hide"' + (cfg.hide ? ' checked' : '') + '> ' +
            '<span>不显示原来的动物</span><small>勾上后，两只页面里这一侧都显示下面的文字/图片</small></label>' +
            '<div class="sp-cust-row"><label for="spCustText-' + tag + '">文字</label>' +
            '<textarea class="input sp-cust-text" id="spCustText-' + tag + '" data-role="text" maxlength="300" rows="2" ' +
            'placeholder="想写什么就写什么（可留空）">' + XZ.esc(cfg.text) + '</textarea></div>' +
            '<div class="sp-cust-imrow">' +
            '<button class="pbtn ghost" type="button" data-role="imgPick">放一张图片</button>' +
            '<button class="pbtn ghost" type="button" data-role="imgDel">移除图片</button>' +
            '<span class="sp-cust-imtip">图片存在本机，不上传</span></div>' +
            '<div class="sp-cust-prev" data-role="customPrev" hidden></div></section>';
        }
        function sizeHTML(sel) {
          return XZ.Spirit.SIZES.map(function (s) {
            var n = s.k === 'ta' ? (XZ.taWordOf(cid) + ' 大') : s.n;
            return '<button class="sp-pat sp-size' + (sel === s.k ? ' sel' : '') + '" type="button" ' +
              'data-v="' + s.k + '">' + XZ.esc(n) + '</button>';
          }).join('');
        }
        var cfgTaNow = XZ.Spirit.cfg(cid), cfgMeNow = XZ.Spirit.cfgMe(cid);
        var body =
          '<div class="sp-set">' +
          '<div class="sp-tabs" id="spSetTabs">' +
          '<button class="sp-tab' + (pick === 'ta' ? ' sel' : '') + '" type="button" data-t="ta">' +
          XZ.esc(XZ.taWordOf(cid)) + ' 的' + XZ.esc(XZ.Spirit.speciesName(cfgTaNow.species)) + '</button>' +
          '<button class="sp-tab' + (pick === 'me' ? ' sel' : '') + '" type="button" data-t="me">我的' + XZ.esc(XZ.Spirit.speciesName(cfgMeNow.species)) + '</button></div>' +
          '<div class="sp-set-form" id="spFormTa"' + (pick === 'me' ? ' hidden' : '') + '>' +
          formHTML('ta', cfgTaNow, XZ.esc(XZ.taWordOf(cid)) + ' 的' + XZ.esc(XZ.Spirit.speciesName(cfgTaNow.species))) + '</div>' +
          '<div class="sp-set-form" id="spFormMe"' + (pick === 'ta' ? ' hidden' : '') + '>' +
          formHTML('me', cfgMeNow, '我的' + XZ.esc(XZ.Spirit.speciesName(cfgMeNow.species))) + '</div>' +
          '<section class="sp-set-card sp-paircard"><div class="sp-card-hd"><span>体 型</span><small>这一对之间的距离</small></div>' +
          '<div class="sp-pats" id="spSizes">' + sizeHTML(cfgTaNow.sizeMode) + '</div>' +
          '<p class="sp-set-note">「随机」＝每次显现掷一次，可能 ' + XZ.esc(XZ.taWordOf(cid)) + ' 大，也可能我大。</p></section>' +
          '<p class="sp-set-note sp-set-foot">颜色随你定；两只的样子都可能被 TA 忽然换掉。</p>' +
          '</div>';

        /* drafts 提到这一层：面板关掉时 onClose 还要再写一遍名字（有些 WebView 摘节点不派 change）。 */
        var drafts = null;
        XZ.sheet('虚拟精神体 · 设定', body, function (bd) {
          drafts = { ta: XZ.Spirit.cfg(cid), me: XZ.Spirit.cfgMe(cid) };
          function formEl(tag) {
            return bd.querySelector(tag === 'ta' ? '#spFormTa' : '#spFormMe');
          }
          function paintCustPrev(tag) {
            var f = formEl(tag), d = drafts[tag];
            var pv = f.querySelector('[data-role="customPrev"]');
            if (!pv) return;
            pv.hidden = !d.hide;
            if (!d.hide) { pv.innerHTML = ''; return; }
            pv.innerHTML = '<span class="sp-cust-prev-k">自定义展示预览</span>' +
              '<div class="sp-cust-prev-b">' + XZ.Spirit.customHTML(d) + '</div>';
            if (XZ.Spirit.hydrateCustom) XZ.Spirit.hydrateCustom(pv);
          }
          function paintSel(tag) {
            var f = formEl(tag), d = drafts[tag];
            f.querySelectorAll('.sp-sw').forEach(function (b) {
              b.classList.toggle('sel', b.dataset.v.toLowerCase() === d[b.dataset.k].toLowerCase());
            });
            f.querySelectorAll('.sp-sp[data-v]').forEach(function (b) {
              var picked = b.dataset.v === d.species;
              b.classList.toggle('sel', picked);
              var art = b.querySelector('.sp-sp-art');
              if (art) {
                var preview = {
                  name: d.name, coat: d.coat, eye: d.eye, species: b.dataset.v
                };
                art.innerHTML = XZ.Spirit.catSVG(preview, XZ.Spirit.MOODS[1]);
              }
            });
            var live = f.querySelector('[data-role="preview"]');
            if (live) {
              var old = live.querySelector('.sp-cat-svg');
              if (old) old.outerHTML = XZ.Spirit.catSVG(d, XZ.Spirit.MOODS[1]);
            }
            f.querySelector('[data-role="coatX"]').value = d.coat;
            f.querySelector('[data-role="eyeX"]').value = d.eye;
            f.querySelector('[data-role="coatHex"]').value = d.coat;
            f.querySelector('[data-role="eyeHex"]').value = d.eye;
            var hdEl = f.querySelector('[data-role="hide"]');
            if (hdEl) hdEl.checked = !!d.hide;
            var txEl = f.querySelector('[data-role="text"]');
            if (txEl && document.activeElement !== txEl) txEl.value = d.text || '';
            paintCustPrev(tag);
          }
          function commit(tag) {
            var beforeSp = tag === 'ta' ? XZ.Spirit.cfg(cid).species : XZ.Spirit.cfgMe(cid).species;
            if (tag === 'ta') XZ.Spirit.setCfg(cid, drafts.ta);
            else XZ.Spirit.setCfgMe(cid, drafts.me);
            var changedSp = beforeSp !== (tag === 'ta' ? XZ.Spirit.cfg(cid).species : XZ.Spirit.cfgMe(cid).species);
            /* 页签上写的是形态名（「TA 的狐」），改了形态当场换字 */
            var tab = bd.querySelector('#spSetTabs .sp-tab[data-t="' + tag + '"]');
            if (tab) {
              tab.textContent = tag === 'ta'
                ? XZ.taWordOf(cid) + ' 的' + XZ.Spirit.speciesName(drafts.ta.species)
                : '我的' + XZ.Spirit.speciesName(drafts.me.species);
            }
            /* 名字框的占位也跟着形态走（空名时把它当默认名给人看） */
            var nm = bd.querySelector('#spSetName-' + tag);
            if (nm) {
              nm.placeholder = tag === 'ta'
                ? XZ.taWordOf(cid) + ' 的' + XZ.Spirit.speciesName(drafts.ta.species)
                : '我的' + XZ.Spirit.speciesName(drafts.me.species);
            }
            scene = scene || XZ.Spirit.scene(cid);
            if (changedSp) {
              var behavior = XZ.Spirit.behaviorOf(cid, false, scene.me.mood);
              scene.ta = behavior.ta;
              scene.me = behavior.me;
              scene.read = behavior.read;
              scene.mutualTpl = behavior.mutualTpl;
              scene.mutual = behavior.mutual;
              scene.ctx = behavior.ctx;
            }
            paintStage();
            paintRead();   /* 名字/形态改了，双向那行要跟着重拼 */
          }
          function bindForm(tag) {
            var f = formEl(tag);
            var nameEl = f.querySelector('#spSetName-' + tag);
            /* 名字边打边存（2026-12-05 用户报「无法设置名字」）：
               以前只在 change（失焦）那一刻落账，打完字直接按返回/切页，面板被摘掉时
               有些 WebView 不派 change——读起来就是「写了名字没留下」。
               这里每敲一字只把名字这一格写进存档，不重画舞台（每字重画整只猫太费）；
               颜色/形态仍走 commit，change 再把名字补齐并重画名牌。 */
            function saveName() {
              if (tag === 'ta') XZ.Spirit.setCfg(cid, { name: drafts.ta.name });
              else XZ.Spirit.setCfgMe(cid, { name: drafts.me.name });
            }
            nameEl.addEventListener('input', function () {
              drafts[tag].name = this.value;
              saveName();
            });
            /* change 也读一次：自动填充／脚本改值只派 change 不派 input，
               只挂 input 会让这类改动丢掉（量具实抓过）。 */
            nameEl.addEventListener('change', function () {
              drafts[tag].name = this.value;
              commit(tag);
            });
            /* 自定义展示（2026-12-23）：不显示原动物 · 文字 · 图片（本机 IDB） */
            function saveCustom(fields) {
              if (tag === 'ta') XZ.Spirit.setCfg(cid, fields);
              else XZ.Spirit.setCfgMe(cid, fields);
            }
            var hideEl = f.querySelector('[data-role="hide"]');
            hideEl.addEventListener('change', function () {
              drafts[tag].hide = this.checked;
              commit(tag); paintSel(tag);
            });
            var txEl = f.querySelector('[data-role="text"]');
            txEl.addEventListener('input', function () {
              drafts[tag].text = this.value;
              saveCustom({ text: drafts[tag].text });
              paintCustPrev(tag);
            });
            txEl.addEventListener('change', function () {
              drafts[tag].text = this.value;
              commit(tag); paintSel(tag);
            });
            f.querySelector('[data-role="imgPick"]').addEventListener('click', function () {
              if (!XZ.media || !XZ.media.pickImage) { if (XZ.toast) XZ.toast('这里不能选图片'); return; }
              XZ.media.pickImage(function (r) {
                var old = drafts[tag].img;
                if (old && old !== r.key && XZ.media.forget) { try { XZ.media.forget(old); } catch (err) {} }
                drafts[tag].img = r.key;
                drafts[tag].imgInline = r.inline || '';
                saveCustom({ img: drafts[tag].img, imgInline: drafts[tag].imgInline });
                commit(tag); paintSel(tag);
                if (XZ.toast) XZ.toast('图片放好了');
              }, function () { if (XZ.toast) XZ.toast('这张图读不进来'); });
            });
            f.querySelector('[data-role="imgDel"]').addEventListener('click', function () {
              var old = drafts[tag].img;
              if (old && XZ.media && XZ.media.forget) { try { XZ.media.forget(old); } catch (err) {} }
              drafts[tag].img = '';
              drafts[tag].imgInline = '';
              saveCustom({ img: '', imgInline: '' });
              commit(tag); paintSel(tag);
            });
            ['coat', 'eye'].forEach(function (role) {
              f.querySelector('[data-role="' + role + '"]').addEventListener('click', function (e) {
                var b = e.target.closest ? e.target.closest('.sp-sw') : null;
                if (!b) return;
                drafts[tag][role] = b.dataset.v;
                paintSel(tag); commit(tag);
              });
              /* 2026-11-29 全站查同类：上色会重画选中态与预览，包 keepCaret 兜光标。 */
              var spColorEl = f.querySelector('[data-role="' + role + 'X"]');
              spColorEl.addEventListener('input', function (e) {
                var el = this;
                var run = function () {
                  if (/^#[0-9a-fA-F]{6}$/.test(el.value)) {
                    drafts[tag][role] = el.value.toLowerCase();
                    paintSel(tag); commit(tag);
                  }
                };
                if (XZ.keepCaret) XZ.keepCaret(el, run, e.isComposing);
                else if (!e.isComposing) run();
              });
              spColorEl.addEventListener('compositionend', function () {
                if (/^#[0-9a-fA-F]{6}$/.test(this.value)) {
                  drafts[tag][role] = this.value.toLowerCase();
                  paintSel(tag); commit(tag);
                }
              });
              /* 色值框：手打 #RRGGBB / #RGB 都能落账。输入途中不重写这一格
                 （一 rewrite 就把人家正敲的字换成旧值），只有落成合法六位才上色；
                 blur 时再归一成 #rrggbb。 */
              var hexEl = f.querySelector('[data-role="' + role + 'Hex"]');
              hexEl.addEventListener('input', function (e) {
                var el = this;
                var run = function () {
                  var v = normHex(el.value);
                  if (!v) return;
                  drafts[tag][role] = v;
                  f.querySelector('[data-role="' + role + 'X"]').value = v;
                  commit(tag);
                };
                if (XZ.keepCaret) XZ.keepCaret(el, run, e.isComposing);
                else if (!e.isComposing) run();
              });
              hexEl.addEventListener('change', function () {
                var v = normHex(this.value);
                if (!v) { this.value = drafts[tag][role]; return; }
                this.value = v;
                drafts[tag][role] = v;
                f.querySelector('[data-role="' + role + 'X"]').value = v;
                paintSel(tag); commit(tag);
              });
            });
            f.querySelector('[data-role="sps"]').addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('.sp-sp') : null;
              if (!b) return;
              drafts[tag].species = b.dataset.v;
              paintSel(tag); commit(tag);
            });
            paintSel(tag);
          }
          bd.querySelector('#spSetTabs').addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('.sp-tab') : null;
            if (!b) return;
            bd.querySelectorAll('.sp-tab').forEach(function (x) { x.classList.toggle('sel', x === b); });
            bd.querySelector('#spFormTa').hidden = b.dataset.t !== 'ta';
            bd.querySelector('#spFormMe').hidden = b.dataset.t !== 'me';
          });
          /* 体型是「这一对」的事，不挂在两只各自的表单里 */
          bd.querySelector('#spSizes').addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('.sp-size') : null;
            if (!b) return;
            XZ.Spirit.setCfg(cid, { sizeMode: b.dataset.v });
            bd.querySelectorAll('#spSizes .sp-size').forEach(function (x) { x.classList.toggle('sel', x === b); });
            scene = scene || XZ.Spirit.scene(cid);
            scene.size = XZ.Spirit.sizeNow(cid);
            paintStage();
          });
          bindForm('ta');
          bindForm('me');
        }, {
          full: true,
          /* 面板被程序关掉（返回键 / 切页 / 手势）时再把两个名字写一遍：这条路上
             有的 WebView 不派 change。写的是 drafts，不碰颜色形态（它们点了就存了）。 */
          onClose: function () {
            if (!drafts) return;
            XZ.Spirit.setCfg(cid, { name: drafts.ta.name, hide: drafts.ta.hide, text: drafts.ta.text,
              img: drafts.ta.img, imgInline: drafts.ta.imgInline });
            XZ.Spirit.setCfgMe(cid, { name: drafts.me.name, hide: drafts.me.hide, text: drafts.me.text,
              img: drafts.me.img, imgInline: drafts.me.imgInline });
            if (stageEl && stageEl.isConnected) { paintStage(); paintRead(); }
          }
        });
      }

      /* 历史记录（2026-11-21 六改，用户口径「右上角要有历史记录」）：
         每次显现落一条，最新在上。每条收成一枚可点开的卡片——
         收起时只露时间／两猫神态＋第一句（显现），点开才是这一场摊开的全部几行；
         最新一条默认摊开（同通话记录那副账的读法，40 条全摊开会滚到天边）。 */
      function openHistory() {
        function cardHTML(h, i) {
          var lines = h.lines || [];
          var sum = lines[0] ? lines[0].t : '';
          return '<article class="sp-hi' + (i === 0 ? ' open' : '') + '">' +
            '<button class="sp-hi-hd" type="button" aria-expanded="' + (i === 0 ? 'true' : 'false') + '">' +
            '<span class="sp-hi-tm">' + XZ.esc(XZ.dayLabel(h.t)) + ' · ' + XZ.esc(XZ.hm(h.t)) + '</span>' +
            '<span class="sp-hi-meta">' +
            '<span class="sp-hi-animal"><em class="sp-hi-who">' + XZ.esc(XZ.taWordOf(cid)) + '</em>' +
            XZ.esc(h.st || '猫') + ' · ' + XZ.esc(h.mt || '') + '</span>' +
            '<span class="sp-hi-animal"><em class="sp-hi-who">我</em>' +
            XZ.esc(h.sm || '猫') + ' · ' + XZ.esc(h.mm || '') + '</span>' +
            /* 历史里也成双：老档没有 sigMe，那一截就不写，别给人一个「我 0」的假读数。 */
            (h.sig ? '<span class="sp-hi-signal">' + XZ.esc(XZ.taWordOf(cid)) + ' ' + h.sig +
              (h.sigMe ? ' · 我 ' + h.sigMe : '') + '</span>' : '') +
            '</span>' +
            '</button>' +
            '<p class="sp-hi-sum">' + XZ.esc(sum) + '</p>' +
            '<div class="sp-hi-b">' + lines.map(function (r) {
              return '<div class="sp-hi-row"><span>' + XZ.esc(r.n) + '</span>' +
                '<p>' + XZ.esc(r.t) + '</p></div>';
            }).join('') + '</div>' +
            '</article>';
        }
        var list = XZ.Spirit.histOf(cid);
        /* 变化只报事实：实体化比上一条更实/更淡、最常出现哪一类。
           老档没有 sd（那天的数值）就不报那半句，不拿文字反推。 */
        var tr = XZ.Spirit.histTrend(cid);
        var diff = '';
        if (tr) {
          var bits = [];
          if (tr.solid) bits.push('实体化比上次显现' + tr.solid);
          if (tr.cat) bits.push('最常出现 ' + tr.cat.n + '（' + tr.cat.v + ' 次）');
          if (bits.length) diff = '<div class="sp-hist-diff">' + XZ.esc(bits.join(' · ')) + '</div>';
        }
        var body = list.length
          ? diff + '<div class="sp-hist">' + list.map(cardHTML).join('') +
            '<button class="sp-hi-clear" type="button" data-act="clear">清 空 记 录</button></div>'
          : '<div class="empty">它还没在这里显现过。点一次「再显现一次」，这里就留一笔。</div>';

        XZ.sheet('历史记录', body, function (bd) {
          bd.addEventListener('click', function (e) {
            var clr = e.target.closest ? e.target.closest('[data-act="clear"]') : null;
            if (clr) {
              XZ.confirm({
                title: '清 空 历 史',
                body: '这一位显现过的样子都会删掉，撤不回来。',
                okText: '清 空',
                danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.Spirit.histClear(cid);
                XZ.closeSheet();
              });
              return;
            }
            var hd = e.target.closest ? e.target.closest('.sp-hi-hd') : null;
            if (!hd) return;
            var card = hd.parentNode;
            var open = card.classList.toggle('open');
            hd.setAttribute('aria-expanded', open ? 'true' : 'false');
          });
        }, { full: true });
      }

      /* 换一位（2026-12-05）：侧边栏那一行进来的是「入口」，不是某一位的专属页，
         所以这一页要能换人——点标题摊一份单聊名单，选谁就切到谁并重开这一页。
         ⚠ 群不在名单里：群没有单独的一只精神体（mount 也把群挡回聊天页）。 */
      function openWhoPicker() {
        var list = XZ.contacts().filter(function (c) { return c.kind !== 'group'; });
        if (list.length < 2) { XZ.toast('只有这一位联系人'); return; }
        var rows = list.map(function (c) {
          return '<button class="sp-who-row' + (c.id === cid ? ' on' : '') + '" type="button" ' +
            'data-wcid="' + XZ.esc(c.id) + '">' +
            '<span class="c-ava">' + XZ.faceHTML(c.id) + '</span>' +
            '<span class="sp-who-nm">' + XZ.esc(c.name) + '</span>' +
            (c.id === cid ? '<span class="sp-who-cur">当前</span>' : '') +
            '</button>';
        }).join('');
        XZ.sheet('看谁的精神体', '<p class="hint">换一位就切到那一位，看的是他自己的那一只。</p>' +
          '<div class="sp-who-list">' + rows + '</div>', function (bd) {
          bd.querySelectorAll('[data-wcid]').forEach(function (b) {
            b.addEventListener('click', function () {
              var id = b.dataset.wcid;
              XZ.closeSheet();
              if (id === cid) return;
              try { XZ.switchContact(id); } catch (e) {}
              XZ.go('spirit?cid=' + encodeURIComponent(id));
            });
          });
        });
      }

      /* 进入即落一次「回来留着温度」的时间；太久没来，这一场先带一条「离 合」
         （旧版是在页脚单摆一句，现在并进观察卡的两条随机语境里）。 */
      var cfgNow = XZ.Spirit.cfg(cid);
      var gap = cfgNow.lastAt ? Date.now() - cfgNow.lastAt : 0;

      /* 开场换形事件：联系人偶尔把两只一起换个样子（换完落账，刷新也还在）。 */
      if (Math.random() * 100 < FORM_SWAP_PCT) {
        var sw = XZ.Spirit.formSwap(cid);
        XZ.toast(XZ.taWordOf(cid) + ' 把两只的样子都换了：' +
          XZ.Spirit.speciesName(sw.ta) + ' ／ ' + XZ.Spirit.speciesName(sw.me));
      }

      sceneAt = Date.now();
      forceSep = gap > 6 * 60 * 60 * 1000;
      /* daily：神态/实体化/信号/语境类别当天定死；句子仍现抽。 */
      scene = XZ.Spirit.scene(cid, { daily: true, forceSeparation: forceSep });
      scene.size = XZ.Spirit.sizeNow(cid);
      paintAll();
      recordScene();
      XZ.Spirit.setCfg(cid, { lastAt: Date.now() });

      /* 「‹」回**上一页**（从聊天页长按头像进来就回聊天页）；冷启动才落兜底 home。 */
      root.querySelector('[data-go]').addEventListener('click', function () {
        XZ.back('home');
      });
      root.querySelector('[data-act="set"]').addEventListener('click', function () { openSettings(); });
      root.querySelector('[data-act="hist"]').addEventListener('click', openHistory);
      /* 标题＝换一位；键盘（Enter／空格）也开。 */
      var whoEl = root.querySelector('[data-act="who"]');
      if (whoEl) {
        whoEl.addEventListener('click', openWhoPicker);
        whoEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
            e.preventDefault();
            openWhoPicker();
          }
        });
      }
      /* 名字点一下＝开设定（并落在这一只的页签上）：侧边栏那行写着「设名字」，
         人先去点名字，别逼他去右上角找齿轮。 */
      stageEl.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-name]') : null;
        if (!b) return;
        openSettings(b.getAttribute('data-name'));
      });
      /* 去「揉一揉」那一页（只揉的独立页）；这一页仍是观察手记。 */
      var ruaBtn = root.querySelector('[data-act="rua"]');
      if (ruaBtn) ruaBtn.addEventListener('click', function () {
        XZ.go('rua?cid=' + encodeURIComponent(cid));
      });

      rollEl.addEventListener('click', reroll);

      /* ---------- 揉一揉精神体（2026-12-05） ----------
         鼠标/手指按在某一只有 data-who 的动物上来回揉：它被压扁一下、过一会儿回弹，
         每揉一小段有一记很轻的木叩（像呼噜的节拍），揉够一阵它会出一声——
         TA 的那只给一句短话，我的那只只报动作。不落消息、不进存档、不改神态：
         跟踩雪/擦雾那两件解压互动同一口径（用户 2026-12-05：还有没有其他解压小互动）。
         ⚠ 揉用 pointermove 的累计行程，不用 click：鼠标停住不动不算揉。
         ⚠ 压扁加在**外层 g** 的 `.is-pet` 上，CSS 只动内层 `.sp-squish`：
            外层 g 的 transform 是落位（translate/scale），不能拿来做受力形变。
         ⚠ 手势落在动物上时 preventDefault，别让这一下变成滚页；页面其余地方照旧能滚。 */
      var pet = { down: false, g: null, x: 0, y: 0, acc: 0, total: 0, snd: 0, offT: 0, quiet: 0 };
      function petPick(a) { return a[Math.floor(Math.random() * a.length)]; }
      function petDrop() {
        if (pet.g) pet.g.classList.remove('is-pet');
        pet.g = null;
        pet.down = false;
      }
      function petSay(who) {
        var wrap = stageEl.querySelector('#spCatWrap');
        if (!wrap) return;
        var old = wrap.querySelector('.sp-pet-say');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        var ta = XZ.taWordOf(cid);
        var lines = who === 'ta'
          ? ['{ta}：好了，再揉就秃了。', '{ta}：…再揉一会儿。', '{ta}：手拿开。', '{ta}：…轻一点。']
          : ['它翻了个身，把肚子露出来。', '它眯起眼睛，尾巴慢慢扫了一下。', '它把脑袋往你手心里顶。'];
        var pool = [];
        try { if (XZ.toyPool) pool = XZ.toyPool('spirit', cid, 'pet:' + who) || []; } catch (err) {}
        var n = document.createElement('span');
        n.className = 'sp-pet-say';
        n.textContent = String(petPick(pool.length ? pool : lines)).replace(/\{ta\}/g, ta);
        wrap.appendChild(n);
        setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 3200);
      }
      stageEl.addEventListener('pointerdown', function (e) {
        var g = e.target && e.target.closest ? e.target.closest('#spCatWrap [data-who]') : null;
        if (!g) return;
        e.preventDefault();
        pet.down = true; pet.g = g;
        pet.x = e.clientX; pet.y = e.clientY;
        pet.acc = 0; pet.total = 0;
        g.classList.add('is-pet');
        try { stageEl.setPointerCapture(e.pointerId); } catch (err) {}
      });
      stageEl.addEventListener('pointermove', function (e) {
        if (!pet.down || !pet.g) return;
        var dx = e.clientX - pet.x, dy = e.clientY - pet.y;
        pet.x = e.clientX; pet.y = e.clientY;
        var d = Math.sqrt(dx * dx + dy * dy);
        pet.acc += d; pet.total += d;
        if (d > .5) {
          pet.g.classList.add('is-pet');
          if (pet.offT) { clearTimeout(pet.offT); pet.offT = 0; }
          pet.offT = setTimeout(function () {
            pet.offT = 0;
            if (pet.g) pet.g.classList.remove('is-pet');
          }, 170);
        }
        if (pet.total > 8 && petHintOn()) {
          petHintDone();
          var tip = stageEl.querySelector('#spPetTip');
          if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
        }
        if (pet.acc >= 26) {
          pet.acc = 0;
          if (Date.now() - pet.snd > 175) {
            pet.snd = Date.now();
            try { if (XZ.sound && XZ.sound.spiritPet) XZ.sound.spiritPet(); } catch (err) {}
          }
        }
        /* 揉够一阵（约 420px 行程）出一声，冷却 9 秒，免得一句话刷屏。 */
        if (pet.total >= 420 && Date.now() - pet.quiet > 9000) {
          pet.quiet = Date.now();
          pet.total = 0;
          petSay(pet.g.getAttribute('data-who'));
        }
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
        stageEl.addEventListener(t, function (e) {
          if (!pet.down) return;
          pet.down = false;
          if (pet.offT) { clearTimeout(pet.offT); pet.offT = 0; }
          var g = pet.g;
          setTimeout(function () { if (g) g.classList.remove('is-pet'); }, 140);
          pet.g = null;
          try { stageEl.releasePointerCapture(e.pointerId); } catch (err) {}
        });
      });

      /* 不挂 document 级 xz:data：设定在面板里改、改完自己重画，
         神态与互动是内存里的随机场景，刷新才重掷——别让别处的 touch 把它洗掉。
         （历史账走 histAdd 自己 touch，那是另一本账，不参与这里的重画。） */
      return function () {
        if (washTimer) { clearTimeout(washTimer); washTimer = null; }
        if (pet.offT) { clearTimeout(pet.offT); pet.offT = 0; }
        petDrop();
        busy = false;
      };
    }
  };
})();
