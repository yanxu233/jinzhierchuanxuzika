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
     ③ 六种形态（猫狗兔狐鹿狼；2026-11-21 用户嫌蛇/鸟丑，两种已删）＋ 开场 22% 概率被联系人把两只一起换形
        ＋ 体型四档（一样大／TA 大／我 大／随机）。形态/体型落 data.spirit。
   页面不自己 Math.random 翻池，只调 XZ.Spirit.scene / line / pairSVG。
   ⚠ 设定（名字/毛色/瞳色/花纹/形态）是用户内容：TA 的与我的各按 cid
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
      '<span class="tb-title">虚拟精神体</span>' +
      '<div class="tb-acts">' +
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
      var c0 = XZ.contact(cId || XZ.contactId());
      if (!c0) { location.hash = '#/home'; return; }
      var cid = c0.id;

      root.innerHTML =
        '<div class="view sppage">' + topbar() +
        '<div class="vbody sp-body">' +

        /* 显现手记：动物、双方名牌与当下的身体状态收在同一页。 */
        '<section class="sp-stage" id="spStage"></section>' +

        /* 观察记录：不套第二张卡，直接像手账一样逐条写下。 */
        '<section class="sp-read" id="spRead"></section>' +

        '<div class="sp-after">' +
        '<button class="send sp-roll" id="spRoll" type="button">再显现一次</button>' +
        '<span>每次显现都会留下一页</span>' +
        '</div>' +

        '</div></div>';

      var stageEl = root.querySelector('#spStage');
      var readEl = root.querySelector('#spRead');
      var rollEl = root.querySelector('#spRoll');
      var scene = null, sceneAt = Date.now(), washTimer = null, busy = false;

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
        var taName = XZ.Spirit.name(cid), meName = XZ.Spirit.nameMe(cid);
        stageEl.innerHTML =
          '<div class="sp-page-head">' +
          '<span class="sp-page-kicker">显现手记</span>' +
          '<time class="sp-page-time" datetime="' + new Date(sceneAt).toISOString() + '">' +
          XZ.esc(XZ.dayLabel(sceneAt)) + ' · ' + XZ.esc(XZ.hm(sceneAt)) + '</time>' +
          '</div>' +
          '<div class="sp-cat-wrap" id="spCatWrap">' +
          '<div class="sp-presence" aria-hidden="true"></div>' +
          XZ.Spirit.pairSVG(cfg, m, cfgMe, mm, scene.size) + '</div>' +
          '<div class="sp-pair">' +
          '<div class="sp-person">' +
          '<span class="sp-person-k">' + XZ.esc(XZ.taWordOf(cid)) + '</span>' +
          '<h1 class="sp-nm">' + XZ.esc(taName) + '</h1>' +
          '<p class="sp-person-state">' + XZ.esc(XZ.Spirit.speciesName(cfg.species)) + ' · ' +
          XZ.esc(m.n) + ' · ' + XZ.esc(solidWord(m.solid)) + '</p></div>' +
          '<span class="sp-pair-mark" aria-hidden="true">／</span>' +
          '<div class="sp-person sp-person-me">' +
          '<span class="sp-person-k">我</span>' +
          '<h2 class="sp-nm-me">' + XZ.esc(meName) + '</h2>' +
          '<p class="sp-person-state">' + XZ.esc(XZ.Spirit.speciesName(cfgMe.species)) + ' · ' +
          XZ.esc(mm.n) + ' · ' + XZ.esc(solidWord(mm.solid)) + '</p></div>' +
          '</div>' +
          '<p class="sp-mine"><span>我的精神体</span>' + XZ.esc(scene.me.act || '') + '</p>' +
          '<div class="sp-sig"><span>精神信号</span><span class="sp-sig-bar">' + signalHTML(scene.signal) + '</span></div>';
      }

      /* 这一场摊开的几行：三行固定（显现／靠近／双向）＋当场抽到的两条语境。
         ⚠ 标题只描述**看得见的层次**，不写「读心」这类替用户下结论的口吻
         （2026-11-21 用户：「我本来就是自己从这个虚拟精神体里观察联系人的状态，
         而不需要你多嘴」）。 */
      function sceneRows() {
        return [
          { n: '显 现', t: scene.manifest || '' },
          { n: '靠 近', t: XZ.ta(scene.read || '', cid) },
          /* 双向那行按**当下**的形态/名字重拼（模板在 scene.mutualTpl）：
             在设定里把猫换成狐，这一行不能还念「TA 的猫」。 */
          { n: '双 向', t: scene.mutualTpl ? XZ.Spirit.mutualOf(cid, scene.mutualTpl) : (scene.mutual || '') }
        ].concat(scene.ctx.map(function (c) {
          return { n: c.n, t: XZ.ta(c.text, cid) };
        }));
      }

      function paintRead() {
        var rows = sceneRows();
        readEl.innerHTML =
          '<div class="sp-read-hd"><span>观察记录</span><span>本页 ' + rows.length + ' 则</span></div>' +
          '<div class="sp-entries">' + rows.map(function (r) {
            return '<div class="sp-rd"><span class="sp-rd-t">' + XZ.esc(r.n) + '</span>' +
              '<p>' + XZ.esc(r.t) + '</p></div>';
          }).join('') + '</div>';
      }

      /* 落一条历史（每位最多 40 条）：两只的形态 + 神态 + 信号 + 这一场摊开的每一行。
         存的是**那一刻的话**（名字/称呼已换好），历史面板直接照着画。 */
      function recordScene() {
        var cfg = XZ.Spirit.cfg(cid), cfgMe = XZ.Spirit.cfgMe(cid);
        XZ.Spirit.histAdd(cid, {
          t: Date.now(),
          st: XZ.Spirit.speciesName(cfg.species),
          sm: XZ.Spirit.speciesName(cfgMe.species),
          sz: scene.size,
          mt: scene.mood.n + ' · ' + solidWord(scene.mood.solid),
          mm: scene.me.mood.n + ' · ' + solidWord(scene.me.mood.solid),
          sig: scene.signal,
          lines: sceneRows()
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
          scene = XZ.Spirit.scene(cid);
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
         毛色/瞳色给预设色卡 + 自由取色；花纹四档；名字一行。 */
      function openSettings() {
        function formHTML(tag, cfg, ph) {
          function swatches(list, key, sel) {
            return list.map(function (o) {
              return '<button class="sp-sw' + (sel === o.c ? ' sel' : '') + '" type="button" ' +
                'data-k="' + key + '" data-v="' + o.c + '" title="' + XZ.esc(o.n) + '" ' +
                'aria-label="' + XZ.esc(o.n) + '"><i style="background:' + o.c + '"></i></button>';
            }).join('');
          }
          function segPatterns(sel) {
            return XZ.Spirit.PATTERNS.map(function (p) {
              return '<button class="sp-pat' + (sel === p.k ? ' sel' : '') + '" type="button" ' +
                'data-v="' + p.k + '">' + p.n + '</button>';
            }).join('');
          }
          function segSpecies(sel) {
            return XZ.Spirit.SPECIES.map(function (p) {
              var preview = {
                name: cfg.name, coat: cfg.coat, eye: cfg.eye, pattern: cfg.pattern, species: p.k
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
            '<section class="sp-set-card"><div class="sp-card-hd"><span>毛 色</span><small>身体与耳背</small></div>' +
            '<div class="sp-sws" data-role="coat">' + swatches(XZ.Spirit.COATS, 'coat', cfg.coat) + '</div>' +
            '<div class="sp-custom"><span>任意颜色</span>' +
            '<input type="color" data-role="coatX" value="' + cfg.coat + '" aria-label="毛色取色盘">' +
            '<input class="input sp-hex" data-role="coatHex" maxlength="7" spellcheck="false" ' +
            'aria-label="毛色色值" placeholder="#RRGGBB" value="' + cfg.coat + '"></div></section>' +
            '<section class="sp-set-card"><div class="sp-card-hd"><span>瞳 色</span><small>眼睛里的光</small></div>' +
            '<div class="sp-sws" data-role="eye">' + swatches(XZ.Spirit.EYES, 'eye', cfg.eye) + '</div>' +
            '<div class="sp-custom"><span>任意颜色</span>' +
            '<input type="color" data-role="eyeX" value="' + cfg.eye + '" aria-label="瞳色取色盘">' +
            '<input class="input sp-hex" data-role="eyeHex" maxlength="7" spellcheck="false" ' +
            'aria-label="瞳色色值" placeholder="#RRGGBB" value="' + cfg.eye + '"></div></section>' +
            '<section class="sp-set-card"><div class="sp-card-hd"><span>花 纹</span><small>留一点自己的记号</small></div>' +
            '<div class="sp-pats" data-role="pats">' + segPatterns(cfg.pattern) + '</div></section>';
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
          '<button class="sp-tab sel" type="button" data-t="ta">' +
          XZ.esc(XZ.taWordOf(cid)) + ' 的' + XZ.esc(XZ.Spirit.speciesName(cfgTaNow.species)) + '</button>' +
          '<button class="sp-tab" type="button" data-t="me">我的' + XZ.esc(XZ.Spirit.speciesName(cfgMeNow.species)) + '</button></div>' +
          '<div class="sp-set-form" id="spFormTa">' +
          formHTML('ta', cfgTaNow, XZ.esc(XZ.taWordOf(cid)) + ' 的' + XZ.esc(XZ.Spirit.speciesName(cfgTaNow.species))) + '</div>' +
          '<div class="sp-set-form" id="spFormMe" hidden>' +
          formHTML('me', cfgMeNow, '我的' + XZ.esc(XZ.Spirit.speciesName(cfgMeNow.species))) + '</div>' +
          '<section class="sp-set-card sp-paircard"><div class="sp-card-hd"><span>体 型</span><small>这一对之间的距离</small></div>' +
          '<div class="sp-pats" id="spSizes">' + sizeHTML(cfgTaNow.sizeMode) + '</div>' +
          '<p class="sp-set-note">「随机」＝每次显现掷一次，可能 ' + XZ.esc(XZ.taWordOf(cid)) + ' 大，也可能我大。</p></section>' +
          '<p class="sp-set-note sp-set-foot">颜色随你定；两只的样子都可能被 TA 忽然换掉。</p>' +
          '</div>';

        XZ.sheet('虚拟精神体 · 设定', body, function (bd) {
          var drafts = { ta: XZ.Spirit.cfg(cid), me: XZ.Spirit.cfgMe(cid) };
          function formEl(tag) {
            return bd.querySelector(tag === 'ta' ? '#spFormTa' : '#spFormMe');
          }
          function paintSel(tag) {
            var f = formEl(tag), d = drafts[tag];
            f.querySelectorAll('.sp-sw').forEach(function (b) {
              b.classList.toggle('sel', b.dataset.v.toLowerCase() === d[b.dataset.k].toLowerCase());
            });
            f.querySelectorAll('.sp-pat[data-v]').forEach(function (b) {
              if (b.classList.contains('sp-sp')) {
                var picked = b.dataset.v === d.species;
                b.classList.toggle('sel', picked);
                var art = b.querySelector('.sp-sp-art');
                if (art) {
                  var preview = {
                    name: d.name, coat: d.coat, eye: d.eye, pattern: d.pattern, species: b.dataset.v
                  };
                  art.innerHTML = XZ.Spirit.catSVG(preview, XZ.Spirit.MOODS[1]);
                }
              } else b.classList.toggle('sel', b.dataset.v === d.pattern);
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
          }
          function commit(tag) {
            if (tag === 'ta') XZ.Spirit.setCfg(cid, drafts.ta);
            else XZ.Spirit.setCfgMe(cid, drafts.me);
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
            paintStage();
            paintRead();   /* 名字/形态改了，双向那行要跟着重拼 */
          }
          function bindForm(tag) {
            var f = formEl(tag);
            var nameEl = f.querySelector('#spSetName-' + tag);
            nameEl.addEventListener('input', function () { drafts[tag].name = this.value; });
            /* change 也读一次：自动填充／脚本改值只派 change 不派 input，
               只挂 input 会让这类改动丢掉（量具实抓过）。 */
            nameEl.addEventListener('change', function () {
              drafts[tag].name = this.value;
              commit(tag);
            });
            ['coat', 'eye'].forEach(function (role) {
              f.querySelector('[data-role="' + role + '"]').addEventListener('click', function (e) {
                var b = e.target.closest ? e.target.closest('.sp-sw') : null;
                if (!b) return;
                drafts[tag][role] = b.dataset.v;
                paintSel(tag); commit(tag);
              });
              f.querySelector('[data-role="' + role + 'X"]').addEventListener('input', function () {
                if (/^#[0-9a-fA-F]{6}$/.test(this.value)) {
                  drafts[tag][role] = this.value.toLowerCase();
                  paintSel(tag); commit(tag);
                }
              });
              /* 色值框：手打 #RRGGBB / #RGB 都能落账。输入途中不重写这一格
                 （一 rewrite 就把人家正敲的字换成旧值），只有落成合法六位才上色；
                 blur 时再归一成 #rrggbb。 */
              var hexEl = f.querySelector('[data-role="' + role + 'Hex"]');
              hexEl.addEventListener('input', function () {
                var v = normHex(this.value);
                if (!v) return;
                drafts[tag][role] = v;
                f.querySelector('[data-role="' + role + 'X"]').value = v;
                commit(tag);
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
            f.querySelector('[data-role="pats"]').addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('.sp-pat') : null;
              if (!b) return;
              drafts[tag].pattern = b.dataset.v;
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
        }, { full: true });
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
            (h.sig ? '<span class="sp-hi-signal">信号 ' + h.sig + '</span>' : '') +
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
        var body = list.length
          ? '<div class="sp-hist">' + list.map(cardHTML).join('') +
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
      scene = XZ.Spirit.scene(cid, { forceSeparation: gap > 6 * 60 * 60 * 1000 });
      scene.size = XZ.Spirit.sizeNow(cid);
      paintAll();
      recordScene();
      XZ.Spirit.setCfg(cid, { lastAt: Date.now() });

      /* 「‹」回**上一页**（从聊天页长按头像进来就回聊天页）；冷启动才落兜底 home。 */
      root.querySelector('[data-go]').addEventListener('click', function () {
        XZ.back('home');
      });
      root.querySelector('[data-act="set"]').addEventListener('click', openSettings);
      root.querySelector('[data-act="hist"]').addEventListener('click', openHistory);

      rollEl.addEventListener('click', reroll);

      /* 不挂 document 级 xz:data：设定在面板里改、改完自己重画，
         神态与互动是内存里的随机场景，刷新才重掷——别让别处的 touch 把它洗掉。
         （历史账走 histAdd 自己 touch，那是另一本账，不参与这里的重画。） */
      return function () {
        if (washTimer) { clearTimeout(washTimer); washTimer = null; }
        busy = false;
      };
    }
  };
})();
