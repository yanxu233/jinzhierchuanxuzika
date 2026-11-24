/* 字卡库 · 独立页（#/cards）
   两本书：公用字卡（谁都用得到）与专属字卡（只绑给这一位）。
   分类照 mochi 那七类，全收：主字卡（TA 说话用的）、颜文字、emoji、
   表情包、图片、拍一拍、语音。带字节的三类在本机 IndexedDB，卡里只留 idb:<key>。
   写入只走 XZ.* ：XZ.newGroup / setGroup / delGroup / addCards / setCard / delCard；
   进出格式走 XZ.io（认言字卡、mochi 全量、mochi 裸库、TXT、序字卡自家五种）。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  var st = { scope: 'public', cat: '主字卡', gid: null };

  /* 别处跳进来时可以点名要哪一本、哪一类——
     聊天页表情包面板的「管理」就带 ?scope=own&cat=表情包 过来，
     不然跳过去还停在「主字卡」，等于让人再找一次。 */
  function applyHash() {
    var q = location.hash.split('?')[1] || '';
    if (!q) return;
    q.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i < 0) return;
      var k = decodeURIComponent(kv.slice(0, i));
      var v = decodeURIComponent(kv.slice(i + 1));
      if (k === 'scope' && (v === 'public' || v === 'own')) st.scope = v;
      if (k === 'cat' && XZ.CATS.indexOf(v) >= 0) st.cat = v;
    });
    st.gid = null;
  }

  function contactName() { return XZ.contactName(); }

  function scopeOf(g) { return (g && g.scope) === 'own' ? 'own' : 'public'; }

  function catCount(scope, cat) {
    var n = 0;
    XZ.groups().forEach(function (g) {
      if (scopeOf(g) !== scope) return;
      if (g.category !== cat) return;
      n += (g.cards || []).length;
    });
    return n;
  }

  XZ.ViewCards = {
    mount: function (root) {
      root.innerHTML =
        '<div class="view lib">' +
        '<header class="topbar lib-bar">' +
        '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">字卡库</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" data-act="more" aria-label="更多">' + XZ.icon.dots + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="lib-head"><div class="lib-hd">' +
        '<h1 class="lib-book" id="libBook"></h1>' +
        '<div class="lib-tabs" id="libTabs"></div>' +
        '</div></div>' +
        '<div class="vbody lib-body" id="libBody"></div>' +
        '</div>';

      var bodyEl = root.querySelector('#libBody');
      var tabsEl = root.querySelector('#libTabs');
      var bookEl = root.querySelector('#libBook');
      var headEl = root.querySelector('.lib-head');

      /* 「‹」回上一页：抽屉进的回聊天页，联系人页「字卡库」进的回联系人页。 */
      root.querySelector('[data-go]').addEventListener('click', function () { XZ.back('home'); });
      root.querySelector('[data-act="more"]').addEventListener('click', openMore);

      function onData() { paint(); }
      document.addEventListener('xz:data', onData);

      /* ---------- 书名与切书 ----------
         书名最大，切书最小。数字放书名下面，别让两个控件都在报数。 */
      function scopeTotal(scope) {
        var n = 0;
        XZ.groups().forEach(function (g) { if (scopeOf(g) === scope) n += (g.cards || []).length; });
        return n;
      }
      function paintTabs() {
        var n = scopeTotal(st.scope);
        var gn = XZ.groups().filter(function (g) { return scopeOf(g) === st.scope; }).length;
        bookEl.innerHTML = (st.scope === 'own' ? '专属字卡' : '公用字卡') +
          '<small>' + n + ' 张 · ' + gn + ' 组</small>';
        tabsEl.innerHTML =
          '<button class="lib-tab' + (st.scope === 'public' ? ' on' : '') + '" type="button" data-s="public">公用</button>' +
          '<button class="lib-tab' + (st.scope === 'own' ? ' on' : '') + '" type="button" data-s="own">专属</button>';
        tabsEl.querySelectorAll('.lib-tab').forEach(function (b) {
          b.addEventListener('click', function () {
            st.scope = b.dataset.s;
            st.gid = null;
            paint();
          });
        });
      }

      /* 一行预览：三类字给句子，带字节的只报个数 */
      function previewOf(g) {
        var arr = g.cards || [];
        if (!arr.length) return '空的，还没往里放东西';
        if (g.category === '语音') return '语音 ' + arr.length + ' 条';
        if (g.category === '表情包' || g.category === '图片') return '图片 ' + arr.length + ' 张';
        if (g.category === 'emoji') return arr.slice(0, 10).join(' ');
        return arr[0];
      }

      /* ---------- 组列表 ---------- */
      function paintList() {
        var cats = XZ.LIVE_CATS.map(function (c) {
          var n = catCount(st.scope, c);
          return '<button type="button" data-c="' + c + '"' + (st.cat === c ? ' class="on"' : '') + '>' +
            c + '<i>' + n + '</i></button>';
        }).join('');

        var src = '';
        if (st.scope === 'own') {
          var s = XZ.srcOf();
          src =
            '<div class="lib-src">' +
            '<span class="k">这一位从哪儿取卡</span>' +
            '<div class="seg lib-seg">' +
            '<button type="button" data-src="pub"' + (s.pub ? ' class="on"' : '') + '>公用 ' + (s.pub ? '开' : '关') + '</button>' +
            '<button type="button" data-src="own"' + (s.own ? ' class="on"' : '') + '>专属 ' + (s.own ? '开' : '关') + '</button>' +
            '</div></div>';
        }

        var list = XZ.groups().filter(function (g) {
          return scopeOf(g) === st.scope && g.category === st.cat;
        });

        /* 每行带首句：认组靠句子，不靠组名。 */
        var rows = list.length ? list.map(function (g) {
          var arr = g.cards || [];
          return '<button class="lib-row' + (g.off ? ' off' : '') + '" type="button" data-g="' + g.id + '">' +
            '<span class="n">' + XZ.esc(g.name) + '</span>' +
            '<span class="meta">' +
            (g.ask ? '<em class="tag">可问</em>' : '') +
            (g.off ? '<em class="tag dim">已停用</em>' : '') +
            '<span>' + arr.length + ' 张</span>' +
            '</span>' +
            '<span class="p">' + XZ.esc(previewOf(g)) + '</span>' +
            '</button>';
        }).join('')
          : '<div class="empty">' + (st.scope === 'own'
            ? '还没有专属字卡。专属只给 ' + XZ.esc(contactName()) + ' 用，别的人抽不到。'
            : '这一类还没有分组。') + '</div>';

        /* 来源总闸放在页签上面：页签是索引牌，要跟下面的叠纸连成一体，
           中间不能隔一层。 */
        bodyEl.innerHTML =
          src +
          '<div class="lib-cats" id="libCats">' + cats + '</div>' +
          '<div class="lib-list' + (list.length ? ' stamped' : '') + '">' +
          (list.length
            ? '<span class="lib-stamp">' + XZ.esc(st.cat) + ' · ' + list.length + ' 组</span>'
            : '') +
          rows + '</div>' +
          '<button class="lib-new" type="button" id="libNew">＋ 新建分组</button>' +
          '<p class="hint lib-hint">导入在右上角 ⋯。七类都收；' +
          '表情包／图片／语音的字节存在本机，不进存档（所以换机器只带得走字，带不走图）。</p>';

        bodyEl.querySelectorAll('#libCats button').forEach(function (b) {
          b.addEventListener('click', function () { st.cat = b.dataset.c; paint(); });
        });
        bodyEl.querySelectorAll('[data-src]').forEach(function (b) {
          b.addEventListener('click', function () {
            XZ.setSrc(b.dataset.src, b.dataset.src === 'pub' ? !XZ.srcOf().pub : !XZ.srcOf().own);
            paint();
          });
        });
        bodyEl.querySelectorAll('.lib-row').forEach(function (b) {
          b.addEventListener('click', function () { st.gid = b.dataset.g; paint(); });
        });
        bodyEl.querySelector('#libNew').addEventListener('click', function () { openNew(); });
      }

      /* ---------- 组详情 ----------
         上半屏只留三行：回来的路、组名、一行元信息。
         原来那四行设置（停用／问句／归属／批量）全收进「设置」，
         否则首屏四个胶囊按钮，字反而要滚下去才看得见。

         七类的卡形态不同，渲染分四支：
           字（主字卡／拍一拍）· 颜文字 · emoji 网格 · 图（表情包／图片）· 语音条 */
      function isPic(cat) { return cat === '表情包' || cat === '图片'; }

      function cardListHtml(g) {
        var cat = g.category, arr = g.cards || [];
        if (!arr.length) return '<div class="empty">这一组还是空的。</div>';
        if (isPic(cat)) {
          return arr.map(function (c, i) {
            return '<button class="lib-img" type="button" data-i="' + i + '">' +
              '<img alt="" data-ref="' + XZ.esc(c) + '"></button>';
          }).join('');
        }
        if (cat === '语音') {
          return arr.map(function (c, i) {
            return '<button class="lib-voice" type="button" data-play="' + i + '">' +
              '<span class="wv">▶</span><span class="wvt">语音 ' + (i + 1) + '</span></button>';
          }).join('');
        }
        return arr.map(function (c, i) {
          return '<button class="lib-card" type="button" data-i="' + i + '">' +
            '<span class="tx">' + XZ.esc(c) + '</span></button>';
        }).join('');
      }

      /* 一张图／一条语音是多少字节，本机取回来才看得见 */
      function fillMedia() {
        bodyEl.querySelectorAll('img[data-ref]').forEach(function (img) {
          /* 懒加载（2026-11-19，与聊天页同一批口径）：属性在 src 之前挂才生效。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          var ref = img.getAttribute('data-ref');
          if (!ref) return;
          if (/^data:/i.test(ref) || /^https?:/i.test(ref)) { img.src = ref; return; }
          if (ref.indexOf(XZ.IDB_PREFIX) === 0) {
            XZ.media.url(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) {
              if (u) img.src = u;
            }).catch(function () {});
          }
        });
      }

      function addZoneHtml(g) {
        var cat = g.category;
        if (isPic(cat)) {
          return '<div class="lib-add"><button class="pbtn ghost wide" type="button" id="lgPick">＋ 选图片</button></div>';
        }
        if (cat === '语音') {
          return '<div class="lib-add"><button class="pbtn ghost wide" type="button" id="lgRec">● 录一段</button></div>';
        }
        return '<div class="lib-add">' +
          '<input class="input" id="lgAdd" placeholder="写一句…" maxlength="200">' +
          '<button class="pbtn" type="button" id="lgAddBtn">加进去</button></div>';
      }

      function paintGroup() {
        var g = XZ.groupById(st.gid);
        if (!g) { st.gid = null; paintList(); return; }

        var who = scopeOf(g) === 'own' ? contactName() : '所有人';
        var cat = g.category;
        /* 戳只给「一行一条」的类别：emoji／表情包／图片是网格，戳会压住第一格 */
        var stamped = !isPic(cat) && cat !== 'emoji' && (g.cards || []).length > 0;

        bodyEl.innerHTML =
          '<button class="lib-crumb" type="button" id="lgBack">‹ ' +
          (st.scope === 'own' ? '专属字卡' : '公用字卡') + '</button>' +
          '<input class="lib-name" id="lgName" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="组名">' +
          '<div class="lib-gmeta">' +
          '<span>' + XZ.esc(cat) + ' · ' + (g.cards || []).length + ' 张 · ' + XZ.esc(who) + '</span>' +
          (g.ask ? '<span>· 可问</span>' : '') +
          (g.off ? '<span>· 已停用</span>' : '') +
          '<span class="sp"></span>' +
          '<button class="set" type="button" id="lgSet">设置</button>' +
          '</div>' +
          '<div class="lib-cards' + (stamped ? ' stamped' : '') + '" data-cat="' + XZ.esc(cat) + '">' +
          (stamped
            ? '<span class="lib-stamp">' + XZ.esc(g.name) + ' · ' + (g.cards || []).length + '</span>'
            : '') +
          cardListHtml(g) + '</div>' +
          addZoneHtml(g);

        fillMedia();
        bodyEl.querySelector('#lgBack').addEventListener('click', function () { st.gid = null; paint(); });
        var nameEl = bodyEl.querySelector('#lgName');
        nameEl.addEventListener('change', function () {
          XZ.setGroup(g.id, { name: nameEl.value });
          nameEl.value = XZ.groupById(g.id).name;
        });
        nameEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); nameEl.blur(); }
        });
        bodyEl.querySelector('#lgSet').addEventListener('click', function () { openGroupSet(g); });

        bodyEl.querySelectorAll('.lib-card').forEach(function (b) {
          b.addEventListener('click', function () { openCard(g, +b.dataset.i); });
        });
        bodyEl.querySelectorAll('.lib-img').forEach(function (b) {
          b.addEventListener('click', function () { openMedia(g, +b.dataset.i); });
        });
        bodyEl.querySelectorAll('[data-play]').forEach(function (b) {
          b.addEventListener('click', function () { playVoice(g, +b.dataset.play, b); });
        });

        var pickBtn = bodyEl.querySelector('#lgPick');
        if (pickBtn) pickBtn.addEventListener('click', function () { pickPictures(g); });
        var recBtn = bodyEl.querySelector('#lgRec');
        if (recBtn) recBtn.addEventListener('click', function () { toggleRec(g, recBtn); });

        var addEl = bodyEl.querySelector('#lgAdd');
        if (addEl) {
          function addOne() {
            var t = addEl.value.trim();
            if (!t) return;
            var n = XZ.addCards(g.id, [t]);
            addEl.value = '';
            if (!n) XZ.toast('这一组里已经有这一句了');
          }
          bodyEl.querySelector('#lgAddBtn').addEventListener('click', addOne);
          addEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addOne(); }
          });
        }
      }

      /* ---------- 图与音：选进来、放出来、删掉 ---------- */
      function pickPictures(g) {
        XZ.media.pickImage(function (r) {
          var job = r.inline ? XZ.io.putMedia(r.inline) : Promise.resolve(XZ.IDB_PREFIX + r.key);
          job.then(function (ref) {
            var n = XZ.addCards(g.id, [ref]);
            if (!n) XZ.toast('这张已经在这一组里了');
          });
        }, function () {
          XZ.toast('这张图读不出来，换一张试试');
        });
      }

      var recOn = false;
      function toggleRec(g, btn) {
        if (!XZ.media.canRecord()) {
          XZ.toast('这一台录不了音（要 https 或 localhost）');
          return;
        }
        if (!recOn) {
          var started = XZ.media.startRecord(function (sec) {
            btn.textContent = '■ 停（' + sec.toFixed(1) + 's）';
          }, function (blob, dur) {
            recOn = false;
            XZ.media.put(XZ.media.keyOf('voice'), blob).then(function (key) {
              XZ.addCards(g.id, [XZ.IDB_PREFIX + key]);
            }).catch(function () {
              XZ.toast('这一台存不下语音');
            });
          }, function () {
            recOn = false;
            btn.textContent = '● 录一段';
          });
          recOn = !!started;
        } else {
          XZ.media.stopRecord();
        }
      }

      function mediaRef(g, idx) {
        var ref = (g.cards || [])[idx] || '';
        if (ref.indexOf(XZ.IDB_PREFIX) === 0) return XZ.media.url(ref.slice(XZ.IDB_PREFIX.length));
        return Promise.resolve(/^(data:|https?:)/i.test(ref) ? ref : '');
      }

      function playVoice(g, idx, btn) {
        mediaRef(g, idx).then(function (u) {
          if (!u) return;
          var a = new Audio(u);
          /* 静音模式：语音照放（按钮动效、时长照旧），只是没声；中途切回有声也跟得上。 */
          var un = XZ.sound.guardAudio ? XZ.sound.guardAudio(a) : null;
          a.play().catch(function () { if (un) un(); });
          if (btn) {
            var off = function () { btn.classList.remove('on'); if (un) un(); };
            btn.classList.add('on');
            a.addEventListener('ended', off);
            setTimeout(off, 8000);
          }
        });
      }

      function openMedia(g, idx) {
        var isVoice = g.category === '语音';
        XZ.sheet(isVoice ? '这一条语音' : '这一张图',
          (isVoice
            ? '<button class="pbtn wide" type="button" id="mvPlay">听一遍</button>'
            : '<div class="lib-preview"><img id="mvImg" alt=""></div>') +
          '<div class="row"><span class="k">从这一组里删掉<small>字节也一起清掉，收不回来</small></span>' +
          '<button class="pbtn ghost" type="button" id="mvDel">删除</button></div>',
          function (bd) {
            if (isVoice) {
              bd.querySelector('#mvPlay').addEventListener('click', function () { playVoice(g, idx); });
            } else {
              mediaRef(g, idx).then(function (u) { if (u) bd.querySelector('#mvImg').src = u; });
            }
            bd.querySelector('#mvDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一张',
                body: '从这一组里拿掉，本机存的字节也一起清掉。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.delCard(g.id, idx);
                XZ.closeSheet();
              });
            });
          });
      }

      /* ---------- 一组的设置：四个开关全在这儿 ---------- */
      function openGroupSet(g) {
        var own = scopeOf(g) === 'own';
        var askRow = g.category === '主字卡'
          ? '<div class="row"><span class="k">当问句用<small>出题时能从这一组取一句当题目</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsAsk">' + (g.ask ? '开着' : '关着') + '</button></div>'
          : '';
        /* 群不绑专属（2026-11-21）：群说话按各成员自己那一本取卡，绑给「这个群」的
           专属组永远没人抽得到——那行就地换成一句实话与去处，不摆死键。 */
        var scopeRow = (own || !XZ.isGroup())
          ? '<div class="row"><span class="k">' + (own ? '改成公用' : '只给这一位用') +
            '<small>' + (own ? '公用：每位联系人都用得到' : '专属：只有 ' + XZ.esc(contactName()) + ' 用得到') + '</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsScope">' + (own ? '转公用' : '改专属') + '</button></div>'
          : '<p class="hint">群聊不绑专属组：TA 在群里说话用的是各成员自己的字卡。想给某位单独存句子，先切到他的单聊。</p>';
        XZ.sheet('这一组的设置',
          askRow +
          '<div class="row"><span class="k">这组给 TA 用<small>停用后这一组不再被抽到，句子还在</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsOff">' + (g.off ? '已停用' : '开着') + '</button></div>' +
          scopeRow +
          '<div class="row"><span class="k">批量粘贴<small>一行一句，一次加一批</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsBulk">贴一段</button></div>' +
          '<div class="row"><span class="k">删掉这一组<small>连同里面的句子一起没了</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsDel">删除</button></div>',
          function (bd) {
            var askBtn = bd.querySelector('#gsAsk');
            if (askBtn) askBtn.addEventListener('click', function () {
              XZ.setGroup(g.id, { ask: !XZ.groupById(g.id).ask });
            });
            bd.querySelector('#gsOff').addEventListener('click', function () {
              XZ.setGroup(g.id, { off: !XZ.groupById(g.id).off });
            });
            var scopeBtn = bd.querySelector('#gsScope');
            if (scopeBtn) scopeBtn.addEventListener('click', function () {
              var cur = XZ.groupById(g.id);
              if (scopeOf(cur) === 'own') XZ.setGroup(g.id, { scope: 'public' });
              else XZ.setGroup(g.id, { scope: 'own', contactId: XZ.contactId() });
              XZ.closeSheet();
            });
            bd.querySelector('#gsBulk').addEventListener('click', function () {
              XZ.closeSheet();
              openBulk(g);
            });
            bd.querySelector('#gsDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一组',
                body: '「' + XZ.groupById(g.id).name + '」这一组，里面的句子一起没了。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.delGroup(g.id);
                XZ.closeSheet();
                st.gid = null;
                paint();
              });
            });
          });
      }

      /* ---------- 点一句：改它，或者删它 ---------- */
      function openCard(g, idx) {
        var old = (g.cards || [])[idx] || '';
        XZ.sheet('这一句',
          '<label class="field"><span>改这一句</span>' +
          '<textarea class="input lib-paste one" id="edText" maxlength="200">' + XZ.esc(old) + '</textarea></label>' +
          '<button class="pbtn wide" type="button" id="edOk">存下</button>' +
          '<div class="row"><span class="k">删掉这一句<small>收不回来</small></span>' +
          '<button class="pbtn ghost" type="button" id="edDel">删除</button></div>',
          function (bd) {
            var t = bd.querySelector('#edText');
            bd.querySelector('#edOk').addEventListener('click', function () {
              XZ.setCard(g.id, idx, t.value);
              XZ.closeSheet();
            });
            bd.querySelector('#edDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一句',
                body: '这一句会从这一组里没了，收不回来。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                XZ.delCard(g.id, idx);
                XZ.closeSheet();
              });
            });
            t.focus();
          });
      }

      function paint() {
        paintTabs();
        /* 进了组就把书名行收起来：不然「公用字卡／公用字卡／主字卡」三层标题叠在一起。 */
        headEl.hidden = !!st.gid;
        if (st.gid) paintGroup();
        else paintList();
      }

      /* ---------- 新建分组 ---------- */
      function openNew() {
        var scope = st.scope;
        var cat = st.cat;
        XZ.sheet('新建分组',
          '<label class="field"><span>组名</span><input class="input" id="ngName" placeholder="比如：晚安" maxlength="24"></label>' +
          '<div class="field"><span>这一类</span><div class="lib-catpick" id="ngCat">' +
          XZ.LIVE_CATS.map(function (c) {
            return '<button type="button" data-v="' + c + '"' + (c === cat ? ' class="on"' : '') + '>' + c + '</button>';
          }).join('') + '</div></div>' +
          '<div class="field"><span>归谁</span><div class="seg" id="ngScope">' +
          '<button type="button" data-v="public"' + (scope === 'public' ? ' class="on"' : '') + '>公用</button>' +
          '<button type="button" data-v="own"' + (scope === 'own' ? ' class="on"' : '') + '>专属</button>' +
          '</div></div>' +
          '<button class="pbtn wide" type="button" id="ngOk">建 好</button>',
          function (bd) {
            var name = bd.querySelector('#ngName');
            bd.querySelectorAll('#ngCat button').forEach(function (b) {
              b.addEventListener('click', function () {
                bd.querySelectorAll('#ngCat button').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                cat = b.dataset.v;
              });
            });
            bd.querySelectorAll('#ngScope button').forEach(function (b) {
              b.addEventListener('click', function () {
                bd.querySelectorAll('#ngScope button').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                scope = b.dataset.v;
              });
            });
            bd.querySelector('#ngOk').addEventListener('click', function () {
              var g = XZ.newGroup({ name: name.value, category: cat, scope: scope });
              XZ.closeSheet();
              st.scope = scope;
              st.cat = cat;
              st.gid = g.id;
              paint();
            });
            name.focus();
          });
      }

      /* ---------- 批量粘贴 ---------- */
      function openBulk(g) {
        XZ.sheet('贴一段',
          '<label class="field"><span>一行一句</span>' +
          '<textarea class="input lib-paste" id="bkText" placeholder="今天也在想你。&#10;外面下雨了。"></textarea></label>' +
          '<button class="pbtn wide" type="button" id="bkOk">加进去</button>',
          function (bd) {
            bd.querySelector('#bkOk').addEventListener('click', function () {
              var n = XZ.addCards(g.id, bd.querySelector('#bkText').value);
              XZ.closeSheet();
              XZ.toast(n ? '加了 ' + n + ' 句' : '没有新的句子');
            });
          });
      }

      /* ---------- 导入 ---------- */
      function openImport() {
        XZ.sheet('导入字卡',
          '<label class="field"><span>从本机选一份（.json / .txt）</span>' +
          '<div class="filepick"><input type="file" id="imFile" accept=".json,.txt,application/json,text/plain">' +
          '<span class="fp-btn">选择文件</span>' +
          '<span class="fp-name">未选择文件</span></div></label>' +
          '<label class="field"><span>或把整份内容贴进来</span>' +
          '<textarea class="input lib-paste" id="imText" placeholder="言字卡导出的字卡包、mochi 的字卡库、TXT…"></textarea></label>' +
          '<button class="pbtn wide" type="button" id="imGo">读进来</button>' +
          '<div class="lib-sum" id="imSum"></div>' +
          '<div class="lib-acts" id="imAct"></div>',
          function (bd) {
            var ta = bd.querySelector('#imText');
            var sum = bd.querySelector('#imSum');
            var act = bd.querySelector('#imAct');
            /* 文件内容单独留在变量里。塞进 textarea.value 的话，
               十几 MB 的 JSON 就能把标签页钉死——那才是「导完直接卡死」的头号原因。 */
            var fileText = '';
            ta.addEventListener('input', function () { fileText = ''; });

            bd.querySelector('#imFile').addEventListener('change', function () {
              var f = this.files && this.files[0];
              if (!f) return;
              var fr = new FileReader();
              XZ.busy(bd, true);
              fr.onload = function () {
                XZ.busy(bd, false);
                fileText = String(fr.result || '');
                ta.hidden = false;
                ta.value = '';
                ta.placeholder = '已读入 ' + f.name + '（' + (fileText.length / 1048576).toFixed(1) + ' MB），点「读进来」';
                analyze();
              };
              fr.onerror = function () {
                XZ.busy(bd, false);
                fileText = '';
                sum.textContent = '这个文件读不出来，换一份试试。';
              };
              fr.readAsText(f);
            });
            bd.querySelector('#imGo').addEventListener('click', function () {
              var btn = this;
              XZ.busy(btn, true);
              /* 解析大包要跑一下，别让按钮看着像没点上 */
              setTimeout(function () { XZ.busy(btn, false); analyze(); }, 16);
            });

            function analyze() {
              var text = (fileText || ta.value).trim();
              sum.innerHTML = '';
              act.innerHTML = '';
              if (!text) { sum.textContent = '先选一份文件，或把内容贴进来。'; return; }
              var res = XZ.io.read(text);

              if (res.kind === 'empty') { sum.textContent = '这份是空的。'; return; }
              if (res.kind === 'bad-json') {
                sum.textContent = '这份 JSON 没解析出来——多半是文件被截断，或者贴进来时少了半个括号。' +
                  '用「从本机选一份」直接读文件，别复制粘贴。';
                return;
              }
              if (res.kind === 'unknown') {
                var ks = (res.detectKeys || []).join('、');
                sum.textContent = '认不出这是什么格式。' +
                  (ks ? '这份文件的顶层字段是：' + ks + '。' : '') +
                  '认的是：序字卡自家、言字卡、mochi 全量、mochi 裸库、TXT（【组名】一行开一组）。';
                return;
              }

              var nPub = res.groups.public.length, nOwn = res.groups.own.length;
              var html = '认出是 <b>' + res.label + '</b>。';
              if (nPub) html += '<br>公用 ' + nPub + ' 组 · ' + countCards(res.groups.public) + ' 张';
              if (nOwn) html += '<br>专属 ' + nOwn + ' 组 · ' + countCards(res.groups.own) + ' 张';
              /* 「我的」册（2026-11-20）：自家包才带这一格 */
              if (res.mine && res.mine.length) {
                var nMine = 0;
                res.mine.forEach(function (g) { nMine += (g.list || []).length; });
                html += '<br>「我的」' + res.mine.length + ' 组 · ' + nMine + ' 张（导进来时一起带上）';
              }
              if (res.needScope) {
                /* 裸库没写落哪一边：先按公用数一遍，报数用；写库时再按选的来 */
                var probe = XZ.io.fromLib(res.lib, 'public');
                res.probe = probe;
                html += '<br>这份没写落哪一本，共 ' + probe.groups.length + ' 组 · ' + countCards(probe.groups) + ' 张，下面选一本放进去。';
              }

              /* 按七类报一遍，再报带字节的量——大包要让人有心理准备。
                 统计要把 probe 也算上，否则裸库这里永远是空的。 */
              var stat = res.groups.public.concat(res.groups.own);
              if (res.probe) stat = stat.concat(res.probe.groups);
              /* 「我的」册的字节也算进心理准备那一行 */
              if (res.mine && res.mine.length) {
                stat = stat.concat(res.mine.map(function (g) {
                  return { category: g.cat, cards: g.list || [] };
                }));
              }
              var byCat = {}, bytes = 0, nByte = 0, biggest = 0;
              stat.forEach(function (g) {
                (g.cards || []).forEach(function (c) {
                  byCat[g.category] = (byCat[g.category] || 0) + 1;
                  if (typeof c === 'string' && /^data:/i.test(c)) {
                    bytes += c.length;
                    nByte++;
                    if (c.length > biggest) biggest = c.length;
                  }
                });
              });
              var catBits = XZ.LIVE_CATS.filter(function (c) { return byCat[c]; })
                .map(function (c) { return c + ' ' + byCat[c]; });
              if (catBits.length) html += '<br>' + catBits.join(' · ');
              if (nByte) {
                html += '<br>其中 ' + nByte + ' 张带字节，约 ' + (bytes / 1048576).toFixed(1) + ' MB，' +
                  '导入时要一张张存进本机，慢一点是正常的。';
                if (biggest > 6 * 1024 * 1024) html += '<br>⚠ 有单张超过 6 MB，那一张会跳过（太大，浏览器扛不住）。';
              }
              var skip = XZ.io.skipText(res.skipped);
              if (skip) html += '<br>另有 ' + skip;
              sum.innerHTML = html;

              /* 大包别把一坨 base64 留在输入框里：已经读进内存了，框里收起来 */
              if (text.length > 200000) {
                ta.value = '';
                ta.placeholder = '内容已读入（' + (text.length / 1048576).toFixed(1) + ' MB），改这份内容请重新选文件';
                ta.hidden = true;
              }

              if (res.needScope) {
                act.innerHTML =
                  '<button class="pbtn" type="button" data-sc="public">导到公用</button>' +
                  '<button class="pbtn ghost" type="button" data-sc="own">导到专属</button>';
              } else {
                act.innerHTML = '<button class="pbtn" type="button" data-sc="all">导进来</button>';
              }
              act.querySelectorAll('[data-sc]').forEach(function (b) {
                b.addEventListener('click', function () {
                  doImport(res, b.dataset.sc, b);
                });
              });
            }

            function doImport(res, mode, btn) {
              var list = [], cid = XZ.contactId();
              if (res.needScope) {
                var got = XZ.io.fromLib(res.lib, mode === 'own' ? 'own' : 'public');
                res.skipped = got.skipped;
                list = got.groups.map(function (g) {
                  return { name: g.name, category: g.category, scope: mode, contactId: cid, cards: g.cards, ask: false };
                });
              } else if (mode === 'public' || mode === 'own') {
                list = res.groups[mode === 'own' ? 'own' : 'public'].map(function (g) {
                  return { name: g.name, category: g.category, scope: mode, contactId: cid, cards: g.cards, ask: g.ask };
                });
              } else {
                list = res.groups.public.concat(res.groups.own).map(function (g) {
                  return {
                    name: g.name, category: g.category,
                    scope: g.scope === 'own' ? 'own' : 'public',
                    contactId: g.scope === 'own' ? cid : '',
                    cards: g.cards, ask: g.ask
                  };
                });
              }

              /* 带字节的卡要一张张落库：先把进度支起来，否则大包会像卡死 */
              var nByte = 0;
              list.forEach(function (g) {
                (g.cards || []).forEach(function (c) {
                  if (typeof c === 'string' && /^data:/i.test(c)) nByte++;
                });
              });
              act.innerHTML = '';
              if (btn) { btn.disabled = true; btn.textContent = nByte ? '存图 0/' + nByte : '正在写…'; }
              sum.innerHTML = nByte
                ? '正在把 ' + nByte + ' 张图音存进本机，一张张来，别关页面。'
                : '正在写…';

              /* 让上面这两行先画出来，再开始同步遍历（几千张卡时那一步也会卡一下） */
              setTimeout(function () {
                var r = XZ.io.merge(list, {
                  contactId: cid,
                  onProgress: function (d, t) {
                    if (btn) btn.textContent = '存图 ' + d + '/' + t;
                    if (sum) sum.innerHTML = '正在存第 ' + d + ' / ' + t + ' 张…别关页面。';
                  }
                });
                /* 「我的」册跟在字卡库后面落（2026-11-20）：只在「导进来」整包模式下带 */
                if (res.mine && res.mine.length && mode === 'all') {
                  r = Promise.resolve(r).then(function (out0) {
                    return XZ.io.mergeMine(res.mine, {
                      onProgress: function (d, t) {
                        if (btn) btn.textContent = '存图 ' + d + '/' + t;
                        if (sum) sum.innerHTML = '正在存「我的」第 ' + d + ' / ' + t + ' 张…别关页面。';
                      }
                    }).then(function (mout) {
                      return {
                        added: out0.added + mout.added,
                        made: out0.made,
                        dropped: out0.dropped + mout.dropped,
                        mineAdded: mout.added
                      };
                    });
                  });
                }
                Promise.resolve(r).then(function (out) {
                  XZ.closeSheet();
                  st.scope = mode === 'own' ? 'own' : (mode === 'public' ? 'public' : st.scope);
                  st.gid = null;
                  paint();
                  var skip = XZ.io.skipText(res.skipped);
                  var bits = [];
                  if (out.added) bits.push('加了 ' + out.added + ' 张');
                  if (out.mineAdded) bits.push('「我的」添了 ' + out.mineAdded + ' 张');
                  if (out.made) bits.push('新开 ' + out.made + ' 组');
                  if (out.dropped) bits.push(out.dropped + ' 张太大没存下');
                  if (skip) bits.push(skip);
                  XZ.toast(bits.length ? bits.join('，') : '没有新的卡');
                }).catch(function (e) {
                  XZ.closeSheet();
                  XZ.toast('导入中断：' + ((e && e.message) || '未知错误'));
                });
              }, 30);
            }
          });
      }

      function countCards(list) {
        var n = 0;
        (list || []).forEach(function (g) { n += (g.cards || []).length; });
        return n;
      }

      /* ---------- 导出 ---------- */
      function openExport() {
        var n = XZ.groups().length, c = XZ.cardCount(), all = scopeTotal(st.scope);
        XZ.sheet('导出字卡',
          '<p class="hint">库里现在 ' + n + ' 组，这一本 ' + all + ' 张（TA 说话用得到 ' + c + ' 张）。' +
          '七类全带；表情包／图片／语音会把字节一起写进包里，文件会大一些。</p>' +

          '<div class="lib-ghd">备份 · 换机器用这个</div>' +
          '<div class="row"><span class="k">序字卡<small>自家格式：外层带 app 标记，导回来一句不丢</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="xuzika">导出</button></div>' +

          '<div class="lib-ghd">给 mochi 用 · 它是按类型分桶的</div>' +
          '<div class="row"><span class="k">全量<small>公用＋专属一起，连每位归属一块儿带走</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-full">导出</button></div>' +
          '<div class="row"><span class="k">单库 · 公用<small>只有公用那一本</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-pub">导出</button></div>' +
          '<div class="row"><span class="k">单库 · 专属<small>只有专属那一本</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-own">导出</button></div>' +

          '<div class="lib-ghd">给言字卡用 · 按组，跟本站是同一套</div>' +
          '<div class="row"><span class="k">言字卡<small>内容跟「序字卡」一模一样，只去掉外层那个 app 标记</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="ordinal">导出</button></div>' +

          '<div class="lib-ghd">只要字</div>' +
          '<div class="row"><span class="k">TXT<small>【组名】一行开一组；图与音写不进去</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="txt">导出</button></div>',
          function (bd) {
            bd.querySelectorAll('[data-x]').forEach(function (b) {
              b.addEventListener('click', function () {
                var kind = b.dataset.x;
                XZ.busy(b, true);
                Promise.resolve(XZ.io.emit(kind, st.scope)).then(function (text) {
                  XZ.busy(b, false);
                  if (!text) { XZ.toast('没有可导出的字卡'); return; }
                  XZ.download(XZ.io.filename(kind, st.scope), text, XZ.io.mime(kind));
                  XZ.closeSheet();
                  XZ.toast('已导出 ' + XZ.io.filename(kind, st.scope));
                });
              });
            });
          });
      }

      /* ---------- 右上 ⋯ ---------- */
      function openMore() {
        XZ.sheet('更多',
          '<div class="row"><span class="k">导入字卡<small>言字卡 / mochi / TXT 都认</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="import">导入</button></div>' +
          '<div class="row"><span class="k">导出字卡<small>导成言字卡或 mochi 认得的格式</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="export">导出</button></div>' +
          '<div class="row"><span class="k">新建分组</span>' +
          '<button class="pbtn ghost" type="button" data-a="new">新建</button></div>',
          function (bd) {
            bd.querySelector('[data-a="import"]').addEventListener('click', function () {
              XZ.closeSheet();
              openImport();
            });
            bd.querySelector('[data-a="export"]').addEventListener('click', function () {
              XZ.closeSheet();
              openExport();
            });
            bd.querySelector('[data-a="new"]').addEventListener('click', function () {
              XZ.closeSheet();
              openNew();
            });
          });
      }

      applyHash();
      paint();
      return function () { document.removeEventListener('xz:data', onData); };
    }
  };

  /* 从哪儿都能把字卡库叫出来 */
  XZ.openCards = function () { if (XZ.go) XZ.go('cards'); };
})();
