/* 柜子页（#/cabinet，2026-11-19 定稿 D；2026-11-20 加柜型铺子与缩放）——
   用户选定 D：一面墙 ＋ 三块悬浮亚克力架（上层 2 位，中下各 5 位＝
   前排 3＋后排 2）。柜子本身有六种柜型（柜子铺子），我和 TA 都能买、
   都能换；整口柜子可以放大缩小（双指／滚轮／＋－，档位记进存档）。
   数据与判定全在 js/cabinet.js（cabRoot / cabOwned / cabPlace / cabTake /
   cabMove / cabSetDeco / cabSwitch / cabBuy / cabZoom / cabTick），
   页面只管画与点。

   排法要点：
   · 物件底对齐层板，后排垫高、缩一档；统一接触影，不逐件画托架。
   · 名字不常驻：点开才出小标签。
   · ⚠ 2026-11-28：展柜只放周边，不摆字卡——原「纸条」把字卡库的句子
     写在层板前沿，已整段退场（页头按钮、层板小卡、纸条册子全撤）。
   · 蓝只做「光」：灯带、新摆的 1px 霜边，大面全是中性灰。 */

(function () {
  'use strict';
  var XZ = window.XZ;
  var ICAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 7.5h3l1.2-2h6.6l1.2 2h3a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V9a1.5 1.5 0 0 1 1.5-1.5Z"/><circle cx="12" cy="13" r="3.5"/></svg>';
  var ILAYERS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></svg>';

  function imgHTML(it, cls) {
    var alt = XZ.esc((it && it.name) || '周边');
    /* 小票账上买到的那些没有图字节：画站里那幅默认线稿／用户自传的图（goodsArtHTML），
       认不出图种的老条目仍是字印纸牌（.plain）。它们本来就没有图，
       不该落成「图不见了」——那是真的丢了的时候才说的话。 */
    if (it && !it.k && !it.in && XZ.goodsArtHTML)
      return XZ.goodsArtHTML(it, 'cab-goods', it.em || '物');
    if (it && it.in) return '<img class="' + cls + '" alt="' + alt + '" src="' + XZ.esc(it.in) + '">';
    if (it && it.k) return '<img class="' + cls + '" alt="' + alt + '" data-media="' + XZ.esc(it.k) + '">';
    /* 没有 key 就没有可水合的图：别产出 src 为空的 img（浏览器画破图标＋alt）。
       走到这里的是修补不回来的老残缺快照，给一枚字印纸牌当占位。 */
    return '<span class="cab-goods plain" aria-hidden="true"><i class="ga-em">' + alt + '</i></span>';
  }
  /* 来路短签（四渠道，2026-11-21）：按 by＋src 写明白——谁的、哪条路来的。
     抽到的（非 shop）不归它管。 */
  function srcTag(it, cid) {
    if (!it || !it.shop) return it && it.by === 'ta' ? XZ.ta('TA 拆到的', cid) : '我拆到的';
    if (it.by === 'me')
      return it.src === 'custom' ? '我定制的' : (it.src === 'online' ? '我网上买的' : '我在店里买的');
    return XZ.ta(it.src === 'custom' ? 'TA 定制的'
      : it.src === 'online' ? 'TA 网上买的' : 'TA 自己买的', cid);
  }
  /* 来处长句（详情层那行）：四条路各说各的话，别把「TA 收集你」这件事说丢。 */
  function srcLine(it, cid) {
    if (!it || !it.shop)
      return it.by === 'ta' ? XZ.ta('TA 从你的周边架拆到的', cid) : XZ.ta('你从 TA 的周边架拆到的', cid);
    if (it.by === 'me') {
      if (it.src === 'custom') return XZ.ta('你定制的那一件——按你写的要求做的，独一无二', cid);
      if (it.src === 'online') return XZ.ta('你在网上买的——等快递到亲手拆开的那一件', cid);
      return XZ.ta('你在谷子店里买的——现货，看见什么拿什么', cid);
    }
    if (it.src === 'custom') return XZ.ta('TA 找店家订做的——照 TA 写的要求，印的是你', cid);
    if (it.src === 'online') return XZ.ta('TA 在网上买的——包裹到了 TA 自己拆开，印的是你', cid);
    return XZ.ta('TA 自己在谷子店买的——不是从你的周边架拆的', cid);
  }
  function dateOf(ts) {
    var d = new Date(ts || Date.now());
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  }
  function taken(g, i) {
    for (var j = 0; j < g.items.length; j++) {
      if (!g.items[j].off && g.items[j].slot === i) return true;
    }
    return false;
  }

  XZ.ViewCabinet = {
    mount: function (root) {
      var cid = XZ.contactId();
      var moving = null;
      var drag = null;
      var dragClickUntil = 0;
      var dockOpen = false;
      var seenTimer = 0;
      var wheelT = 0;
      var zoomZ = 1;
      var pinch0 = null;

      root.innerHTML =
        '<div class="view cabpage cab-page-d">' +
        '<header class="topbar">' +
        '<button class="tb" data-go="box" aria-label="返回">' + XZ.icon.back + '</button>' +
        /* 页名跟入口对齐（2026-11-20 夜）：抽屉顶栏那枚叫「展柜」，这一页也写展柜；
           页面里的「柜子」只留给柜型铺子（买哪一口柜）。 */
        '<span class="tb-title">展柜</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" type="button" data-act="shot" aria-label="拍照" title="拍照">' + ICAM + '</button>' +
        '<button class="tb" type="button" data-act="presets" aria-label="布局方案" title="布局方案">' + ILAYERS + '</button>' +
        '<button class="tb" type="button" data-act="deco" aria-label="装修">' + XZ.icon.gear + '</button>' +
        '</div></header>' +
        '<div class="cab-scene" id="cabScene" data-wall="paper">' +
        '<div class="cab-cab" id="cabCab" data-body="white" data-light="cool">' +
        '<div class="cab-top"><span class="cab-plate" id="cabPlate"></span></div>' +
        '<div class="cab-shell">' +
        '<div class="cab-back" id="cabBack"></div>' +
        '<div class="cab-stack" id="cabStack" data-no-swipe></div>' +
        '<div class="cab-glass" aria-hidden="true"></div>' +
        '</div>' +
        '<div class="cab-plinth" aria-hidden="true"></div>' +
        '</div>' +
        '<div class="cab-move-tip" id="cabMoveTip" hidden>点空位移动，点另一件互换' +
        '<button class="cab-tip-x" type="button" data-act="cancelMove">算了</button></div>' +
        '<div class="cab-zooms">' +
        '<button class="cab-zoom" type="button" data-zoom="in" aria-label="放大">＋</button>' +
        '<button class="cab-zoom" type="button" data-zoom="out" aria-label="缩小">－</button>' +
        '</div>' +
        '</div>' +
        '<div class="cab-dock" id="cabDock" hidden></div>' +
        '<div class="cab-foot">' +
        '<button class="send cab-add cta" id="cabAdd" type="button">摆一件</button>' +
        '<button class="pbtn cab-tidy" id="cabTidy" type="button">整理</button>' +
        '<button class="pbtn cab-deco" type="button" data-act="deco">装修</button>' +
        '</div>' +
        '</div>';

      var pageEl = root.querySelector('.cabpage');
      var scene = root.querySelector('#cabScene');
      var cab = root.querySelector('#cabCab');
      var plate = root.querySelector('#cabPlate');
      var backEl = root.querySelector('#cabBack');
      var stackEl = root.querySelector('#cabStack');
      var dockEl = root.querySelector('#cabDock');
      var tipEl = root.querySelector('#cabMoveTip');

      /* ---------- 图片水合（data-media → 本机 IDB；取不到给「图不见了」） ---------- */
      function hydrate(scope) {
        (scope || root).querySelectorAll('img[data-media]').forEach(function (img) {
          if (img.__xzH) return;
          var key = img.getAttribute('data-media');
          if (!key) { missing(img); return; }   /* 空 key 别留成破图标 */
          if (img.getAttribute('src')) return;
          img.__xzH = 1;
          /* 懒加载（与聊天页 hydrateMedia 同一批口径）：属性在 src 之前挂才生效。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          XZ.media.url(key).then(function (u) {
            if (!u) { missing(img); return; }
            img.addEventListener('load', function () { img.classList.add('arrive'); }, { once: true });
            img.addEventListener('error', function () { missing(img); }, { once: true });
            img.setAttribute('src', u);
          }).catch(function () { missing(img); });
        });
      }
      function missing(img) {
        var s = document.createElement('span');
        s.className = 'cab-noimg';
        s.textContent = '图不见了';
        try { img.parentNode.replaceChild(s, img); } catch (e) {}
      }

      /* ---------- 缩放（双指／滚轮／＋－；档位记进存档） ---------- */
      function applyZoom(z, persist) {
        zoomZ = Math.max(XZ.CAB_ZOOM_MIN, Math.min(XZ.CAB_ZOOM_MAX, z || 1));
        zoomZ = Math.round(zoomZ * 100) / 100;
        cab.style.transform = 'scale(' + zoomZ + ')';
        if (persist) XZ.cabZoom(cid, zoomZ);
      }
      function pinchDist(e) {
        var a = e.touches[0], b = e.touches[1];
        return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      }

      /* ---------- 画 ---------- */
      function paint() {
        var g = XZ.cabRoot(cid);
        var t = XZ.cabStyleOf(cid);
        pageEl.className = 'view cabpage ' + (t.page || '');
        scene.dataset.wall = g.deco.wall;
        cab.dataset.body = g.deco.body;
        cab.dataset.light = g.deco.light;
        cab.dataset.back = g.deco.back;
        cab.dataset.doors = g.deco.doors || 0;
        applyZoom(g.zoom || 1, false);
        paintPlate(g);
        paintBack(g);
        paintStack(g);
        paintFoot(g);
        paintDock(g, t);
        tipEl.hidden = !moving;
        hydrate(root);
        scheduleSeen();
      }

      function paintPlate(g) {
        var c = XZ.contact(cid) || {};
        var stats = XZ.cabStats(cid);
        /* 「联系人」是没起名时的兜底，不当名字印在牌上 */
        var nm = c.name && c.name !== '联系人' ? c.name : '';
        var label = nm ? (nm + '的柜子') : XZ.ta('TA 的柜子', cid);
        plate.textContent = label + ' · ' + stats.n + '/' + stats.max;
        plate.title = '拖动物件换位置，点开看详情';
      }

      function paintBack(g) {
        var d = g.deco;
        backEl.dataset.back = d.back;
        if (d.back === 'photo' && (d.backK || d.backIn)) {
          backEl.innerHTML = (d.backIn
            ? '<img class="cab-back-img" alt="" src="' + XZ.esc(d.backIn) + '">'
            : '<img class="cab-back-img" alt="" data-media="' + XZ.esc(d.backK) + '">') +
            '<span class="cab-back-veil"></span>';
        } else {
          backEl.innerHTML = '';
        }
      }

      function paintStack(g) {
        var born = g.seenAt || 0;
        var slots = XZ.cabSlotsOf(cid);
        var hasVis = g.items.some(function (x) { return !x.off; });
        var html = '';
        for (var l = 0; l < XZ.CAB_LAYERS; l++) {
          html += '<div class="cab-layer" data-l="' + l + '">';
          if (l > 0) html += '<span class="cab-riser" aria-hidden="true"></span>';
          g.items.forEach(function (it) {
            if (it.off) return;
            var s = slots[it.slot];
            if (!s || s.l !== l) return;
            var cls = 'cab-item r-' + s.r +
              (it.at > born ? ' new' : '') +
              (moving === it.id ? ' moving' : '');
            html += '<button type="button" class="' + cls + '" data-id="' + XZ.esc(it.id) + '" data-no-swipe' +
              '" style="left:' + s.x + '%;--rot:' + it.rot + 'deg" aria-label="' + XZ.esc(it.name) + '">' +
              imgHTML(it, 'cab-item-img') + '</button>';
          });
          if (!hasVis && l === 1) {
            html += '<div class="cab-vacant">柜子还空着<br><span>抽到或买到的周边会摆在这里</span></div>';
          }
          for (var i = 0; i < slots.length; i++) {
            var s2 = slots[i];
            if (s2.l !== l || taken(g, i)) continue;
            var idle = moving ? '' : ' is-idle';
            html += '<button type="button" class="cab-slot r-' + s2.r + idle + '" data-slot="' + i +
              '" style="left:' + s2.x + '%" aria-label="空位"' +
              (moving ? '' : ' tabindex="-1" aria-hidden="true"') + '><i>+</i></button>';
          }
          html += '</div>';
        }
        stackEl.innerHTML = html;
      }

      function paintFoot(g) {
        var btn = root.querySelector('#cabAdd');
        var tidyBtn = root.querySelector('#cabTidy');
        if (!btn) return;
        var owned = XZ.cabOwned(cid);
        var unplaced = owned.filter(function (it) { return !XZ.cabOf(cid, it.id); });
        var free = XZ.cabFree(cid);
        if (tidyBtn) {
          var shown = g.items.filter(function (it) { return !it.off; }).length;
          tidyBtn.disabled = shown < 2 && !g.tidyBackup;
          tidyBtn.textContent = g.tidyBackup ? '恢复布局' : '整理';
          tidyBtn.title = g.tidyBackup ? '回到整理前的摆放' : '自动留白摆放；再点可恢复';
        }
        btn.disabled = false;
        if (!owned.length) {
          btn.textContent = '先去抽一件';
          btn.dataset.mode = 'go';
        } else if (!free.length) {
          btn.textContent = '柜子满了';
          btn.dataset.mode = 'none';
          btn.disabled = true;
        } else if (!unplaced.length) {
          btn.textContent = '都摆上了';
          btn.dataset.mode = 'none';
          btn.disabled = true;
        } else {
          btn.textContent = '摆一件 · ' + unplaced.length;
          btn.dataset.mode = 'pick';
        }
      }

      /* ---------- 装修 dock（就地展开，场景实时变）＋ 柜子铺子入口 ---------- */
      function chip(k, v, n, cur) {
        return '<button type="button" class="cab-chip' + (cur === v ? ' on' : '') +
          '" data-k="' + k + '" data-v="' + v + '">' + n + '</button>';
      }
      function paintDock(g, t) {
        if (!dockOpen) { dockEl.hidden = true; return; }
        dockEl.hidden = false;
        var d = g.deco;
        var rows = '';
        /* 墙面：两种柜型都有 */
        rows += '<div class="cab-deco-row"><span class="cab-deco-k">墙面</span><div class="cab-chips">' +
          XZ.CAB_DECOS.wall.map(function (p) { return chip('wall', p[0], p[1], d.wall); }).join('') +
          '</div></div>';
        if (t.form === 'shelf') {
          /* 悬浮架：只有架色可换 */
          var shelfLabel = { white: '白', wood: '灰', dark: '深' };
          rows += '<div class="cab-deco-row"><span class="cab-deco-k">架色</span><div class="cab-chips">' +
            XZ.CAB_DECOS.body.map(function (p) {
              return chip('body', p[0], shelfLabel[p[0]] || p[1], d.body);
            }).join('') + '</div></div>';
        } else {
          /* 白漆柜固定白柜体，只改背板与灯带，不再长出第三种柜形。 */
          rows += '<div class="cab-deco-row"><span class="cab-deco-k">背板</span><div class="cab-chips">' +
            XZ.CAB_DECOS.back.map(function (p) { return chip('back', p[0], p[1], d.back); }).join('') +
            (d.backK ? '<button type="button" class="cab-chip sm" data-back-pick>换一张</button>' +
              '<button type="button" class="cab-chip sm x" data-back-clear>× 去掉</button>' : '') +
            '</div></div>';
          rows += '<div class="cab-deco-row"><span class="cab-deco-k">灯带</span><div class="cab-chips">' +
            XZ.CAB_DECOS.light.map(function (p) { return chip('light', p[0], p[1], d.light); }).join('') +
            '</div></div>';
        }
        /* 柜子铺子入口：现在用哪口 ＋ 去铺子 */
        rows += '<div class="cab-deco-row"><span class="cab-deco-k">柜子</span><div class="cab-chips">' +
          '<span class="cab-chip on">' + XZ.esc(t.name) + '</span>' +
          '<button type="button" class="cab-chip" data-shop>铺子 ›</button>' +
          '</div></div>';
        dockEl.innerHTML = '<div class="cab-dock-hd"><b>装修</b><span>点一下就地换</span></div>' + rows;
      }
      dockEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        if (b.hasAttribute('data-shop')) { openShop(); return; }
        if (b.hasAttribute('data-back-pick')) { pickBack(); return; }
        if (b.hasAttribute('data-back-clear')) {
          XZ.cabPhotoClear(cid);
          XZ.toast('背板回到素白。');
          return;
        }
        var k = b.getAttribute('data-k');
        var v = b.getAttribute('data-v');
        if (!k || !v) return;
        if (k === 'back' && v === 'photo') {
          var d = XZ.cabDeco(cid);
          if (!d.backK && !d.backIn) { pickBack(); return; }
        }
        XZ.cabSetDeco(cid, k, v);
      });
      function pickBack() {
        if (!XZ.media || !XZ.media.pickImage) { XZ.toast('这台设备传不了图。'); return; }
        XZ.media.pickImage(function (o) {
          if (XZ.cabPhotoSet(cid, o)) XZ.toast('背板换上了。');
        }, function () { XZ.toast('这张图读不进来。'); });
      }

      /* ---------- 柜子铺子：六种柜型，买／换 ---------- */
      function moneyTxt(fen) {
        if (!(fen > 0)) return '免费';
        var yuan = Math.round(fen / 100);
        if (yuan >= 10000) {
          var w = yuan / 10000;
          return (w >= 100 ? Math.round(w) : Math.round(w * 10) / 10) + ' 万';
        }
        return XZ.rpFen(fen);
      }
      function openShop() {
        var g = XZ.cabRoot(cid);
        var rows = XZ.CAB_TYPES.map(function (t) {
          var own = g.owned[t.id];
          var cur = g.style === t.id;
          var act;
          if (cur) {
            act = '<span class="cab-shop-cur">在用</span>';
          } else if (own) {
            act = '<span class="cab-shop-by">' +
              (own.by === 'ta' ? XZ.ta('TA 买的', cid) : '已购') + '</span>' +
              '<button class="pbtn" type="button" data-use="' + t.id + '">换上</button>';
          } else {
            act = '<button class="pbtn" type="button" data-buy="' + t.id + '">买下 · ' +
              moneyTxt(t.price) + '</button>';
          }
          return '<div class="cab-shop-row' + (cur ? ' on' : '') + '">' +
            '<div class="cab-shop-main"><b>' + XZ.esc(t.name) + '</b>' +
            '<span class="cab-shop-sub">' + t.max + ' 位 · ' + XZ.esc(t.desc) + '</span></div>' +
            '<div class="cab-shop-act">' + act + '</div></div>';
        }).join('');
        XZ.sheet('柜子铺子',
          '<p class="cab-shop-tip">买一口新柜子随时可以换；' + XZ.ta('TA 也会自己买。', cid) + '</p>' +
          '<div class="cab-shop-list" id="cabShopList">' + rows + '</div>',
          function (bd) {
            bd.querySelector('#cabShopList').addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('button') : null;
              if (!b) return;
              var use = b.getAttribute('data-use');
              var buy = b.getAttribute('data-buy');
              if (use) {
                XZ.closeSheet();
                XZ.cabSwitch(cid, use);
                XZ.toast('换好了。');
                return;
              }
              if (buy) {
                var t = XZ.cabTypeOf(buy);
                XZ.confirm({
                  title: '买下「' + t.name + '」',
                  body: '从我的余额付 ' + moneyTxt(t.price) +
                    '；买下后随时可以换，' + XZ.ta('TA', cid) + ' 也能用。',
                  okText: '买 下'
                }).then(function (yes) {
                  if (!yes) return;
                  if (!XZ.cabBuy(cid, buy, 'me')) { XZ.toast('已经买过了。'); return; }
                  XZ.closeSheet();
                  XZ.toast('买好了，已经换上。');
                });
              }
            });
          });
      }

      /* 2026-11-28：纸条（openNote / openNotes）整段退场——展柜只放周边。 */

      /* ---------- 多套命名布局 ---------- */
      function openPresets() {
        var t = XZ.cabStyleOf(cid);
        var body = '<div class="cab-presets">' +
          '<p class="cab-pick-tip">当前是「' + XZ.esc(t.name) + '」。方案只属于这一种柜型，应用后还能继续拖动调整。</p>' +
          '<div class="cab-preset-save"><input class="input" id="cabPresetName" maxlength="12" placeholder="给这套摆法起个名字" autocomplete="off">' +
          '<button class="pbtn" type="button" id="cabPresetSave">保存当前</button></div>' +
          '<div id="cabPresetList"></div></div>';
        XZ.sheet('布局方案', body, function (bd) {
          var listEl = bd.querySelector('#cabPresetList');
          var nameEl = bd.querySelector('#cabPresetName');
          var saveEl = bd.querySelector('#cabPresetSave');
          function paintList() {
            var g = XZ.cabRoot(cid), list = g.presets[g.style];
            saveEl.disabled = list.length >= XZ.CAB_PRESET_MAX;
            listEl.innerHTML = list.length ? list.map(function (p) {
              return '<div class="cab-preset-row" data-preset-row="' + XZ.esc(p.id) + '">' +
                '<div class="cab-preset-main"><b>' + XZ.esc(p.name) + '</b>' +
                '<span>' + p.items.filter(function (it) { return !it.off; }).length + ' 件 · ' + dateOf(p.at) + '</span></div>' +
                '<div class="cab-preset-act"><button class="pbtn" type="button" data-preset-apply="' + XZ.esc(p.id) + '">应用</button>' +
                '<button class="cab-chip sm x" type="button" data-preset-del="' + XZ.esc(p.id) + '" aria-label="删除 ' + XZ.esc(p.name) + '">删除</button></div></div>';
            }).join('') : '<div class="cab-pick-empty">还没有保存过布局方案</div>';
          }
          function save() {
            var p = XZ.cabSavePreset(cid, nameEl.value);
            if (!p) { XZ.toast(listLength() >= XZ.CAB_PRESET_MAX ? '方案已满，先删一套。' : '先给这套摆法起个名字。'); return; }
            nameEl.value = '';
            paintList();
            XZ.toast('方案保存好了。');
          }
          function listLength() { return XZ.cabRoot(cid).presets[XZ.cabRoot(cid).style].length; }
          saveEl.addEventListener('click', save);
          nameEl.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
            e.preventDefault(); save();
          });
          listEl.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            var apply = b.getAttribute('data-preset-apply');
            var del = b.getAttribute('data-preset-del');
            if (apply) {
              XZ.closeSheet();
              if (XZ.cabApplyPreset(cid, apply)) XZ.toast('方案用上了。');
              return;
            }
            if (del) {
              XZ.confirm({ title: '删除这套方案？', body: '只删布局方案，柜里的周边一件不少。', okText: '删除' }).then(function (yes) {
                if (!yes) return;
                if (XZ.cabDelPreset(cid, del)) { paintList(); XZ.toast('方案删掉了。'); }
              });
            }
          });
          paintList();
        });
      }

      /* ---------- 展柜照片 ---------- */
      function openShot(btn) {
        XZ.withBusy(btn, function () { return XZ.cabShot(cid); }, '', '这张展柜照片没生成，请再试一次。').then(function (shot) {
          var url = URL.createObjectURL(shot.blob);
          var file = window.File ? new File([shot.blob], shot.name, { type: 'image/png' }) : null;
          var canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share);
          var body = '<div class="cab-shot-preview"><img class="cab-shot-img" src="' + url + '" alt="展柜照片"></div>' +
            '<div class="cab-shot-acts"><button class="pbtn" type="button" data-shot-save>保存图片</button>' +
            (canShare ? '<button class="pbtn" type="button" data-shot-share>分享</button>' : '') + '</div>' +
            '<p class="cab-shot-tip">' + (canShare ? '可以保存到下载，也可以直接分享。' : '可以保存到下载，也可以长按图片收藏。') + '</p>';
          XZ.sheet('展柜照片', body, function (bd) {
            bd.querySelector('[data-shot-save]').addEventListener('click', function () {
              XZ.downloadBlob(shot.name, shot.blob);
              XZ.toast('图片已交给系统保存。');
            });
            var share = bd.querySelector('[data-shot-share]');
            if (share) share.addEventListener('click', function () {
              navigator.share({ files: [file], title: '序字卡 · 展柜', text: '看看我的展柜。' }).catch(function (err) {
                if (err && err.name === 'AbortError') return;
                XZ.downloadBlob(shot.name, shot.blob);
                XZ.toast('分享没成功，已改为保存图片。');
              });
            });
          });
          setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        }).catch(function () {});
      }

      /* ---------- 摆一件（半截便笺选件） ---------- */
      function openPicker() {
        var owned = XZ.cabOwned(cid).filter(function (it) { return !XZ.cabOf(cid, it.id); });
        if (!owned.length) { XZ.toast('都摆上了，等下一件。'); return; }
        var q = '', who = 'all', src = 'all', sort = 'recent';
        var body = '<p class="cab-pick-tip">只列还没摆的；挑好以后可以直接拖动，也可以点开挪。</p>' +
          '<div class="cab-pick-tools">' +
          '<input class="input cab-pick-search" id="cabPickQ" type="search" placeholder="搜名字、来路或定制要求" autocomplete="off">' +
          '<div class="cab-pick-filters" data-pick-group="who">' +
          '<button type="button" class="cab-chip on" data-pick-who="all">全部</button>' +
          '<button type="button" class="cab-chip" data-pick-who="me">我的</button>' +
          '<button type="button" class="cab-chip" data-pick-who="ta">TA</button>' +
          '</div>' +
          '<div class="cab-pick-filters" data-pick-group="src">' +
          '<button type="button" class="cab-chip on" data-pick-src="all">全部来路</button>' +
          '<button type="button" class="cab-chip" data-pick-src="draw">抽到</button>' +
          '<button type="button" class="cab-chip" data-pick-src="store">店里</button>' +
          '<button type="button" class="cab-chip" data-pick-src="online">网上</button>' +
          '<button type="button" class="cab-chip" data-pick-src="custom">定制</button>' +
          '</div>' +
          '<div class="cab-pick-meta"><span id="cabPickCount">0 件</span><div class="cab-pick-sorts">' +
          '<button type="button" class="cab-chip sm on" data-pick-sort="recent">最近入手</button>' +
          '<button type="button" class="cab-chip sm" data-pick-sort="name">按名称</button>' +
          '</div></div></div>' +
          '<div class="cab-pick-grid" id="cabPickGrid"></div>';
        XZ.sheet('摆一件', body, function (bd) {
          var grid = bd.querySelector('#cabPickGrid');
          var count = bd.querySelector('#cabPickCount');
          var qEl = bd.querySelector('#cabPickQ');
          function srcKey(it) {
            if (!it.shop) return 'draw';
            return it.src === 'custom' ? 'custom' : (it.src === 'online' ? 'online' : 'store');
          }
          function norm(s) {
            s = String(s || '').toLowerCase();
            return XZ.lang && XZ.lang.norm ? XZ.lang.norm(s) : s;
          }
          function match(it) {
            if (who !== 'all' && it.by !== who) return false;
            if (src !== 'all' && srcKey(it) !== src) return false;
            if (!q) return true;
            var text = norm([it.name, it.cat, it.spec, srcTag(it, cid)].join(' '));
            return text.indexOf(norm(q)) >= 0;
          }
          function paintPick() {
            var list = owned.filter(match);
            list.sort(function (a, b) {
              if (sort === 'name') return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
              return (b.at || 0) - (a.at || 0);
            });
            count.textContent = list.length + ' 件';
            grid.innerHTML = list.length ? list.map(function (it) {
              return '<button type="button" class="cab-pick" data-pick="' + XZ.esc(it.id) + '">' +
                '<span class="cab-pick-img">' + imgHTML(it, 'cab-pick-img-el') + '</span>' +
                '<span class="cab-pick-nm">' + XZ.esc(it.name) + '</span>' +
                '<span class="cab-pick-by">' + srcTag(it, cid) + '</span>' +
                '</button>';
            }).join('') : '<div class="cab-pick-empty">没有符合条件的周边' +
              '<button type="button" class="cab-chip sm" data-pick-reset>清空筛选</button></div>';
            bd.querySelectorAll('[data-pick-who]').forEach(function (b) {
              b.classList.toggle('on', b.getAttribute('data-pick-who') === who);
            });
            bd.querySelectorAll('[data-pick-src]').forEach(function (b) {
              b.classList.toggle('on', b.getAttribute('data-pick-src') === src);
            });
            bd.querySelectorAll('[data-pick-sort]').forEach(function (b) {
              b.classList.toggle('on', b.getAttribute('data-pick-sort') === sort);
            });
            hydrate(grid);
          }
          function readQ() { q = qEl.value; paintPick(); }
          qEl.addEventListener('input', function () { XZ.keepCaret(qEl, readQ); });
          qEl.addEventListener('compositionend', function () { XZ.keepCaret(qEl, readQ, false); });
          bd.querySelector('.cab-pick-tools').addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            if (b.hasAttribute('data-pick-reset')) {
              q = ''; who = 'all'; src = 'all'; sort = 'recent'; qEl.value = '';
              paintPick(); return;
            }
            if (b.hasAttribute('data-pick-who')) { who = b.getAttribute('data-pick-who'); paintPick(); return; }
            if (b.hasAttribute('data-pick-src')) { src = b.getAttribute('data-pick-src'); paintPick(); return; }
            if (b.hasAttribute('data-pick-sort')) { sort = b.getAttribute('data-pick-sort'); paintPick(); }
          });
          grid.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            if (b.hasAttribute('data-pick-reset')) {
              q = ''; who = 'all'; src = 'all'; sort = 'recent'; qEl.value = '';
              paintPick(); return;
            }
            if (!b.hasAttribute('data-pick')) return;
            var id = b.getAttribute('data-pick');
            XZ.closeSheet();
            if (!XZ.cabPlace(cid, id)) { XZ.toast('柜子满了，先收一件。'); return; }
            XZ.toast('摆好了。点它可以挪。');
          });
          paintPick();
        });
      }

      /* ---------- 点一件：看看来处 / 挪一下 / 收起来 ---------- */
      function openItem(id) {
        var it = XZ.cabOf(cid, id);
        if (!it) return;
        var meta = [];
        if (it.tier) meta.push(XZ.tierName(it.tier));
        if (it.shop) meta.push(srcTag(it, cid));
        meta.push(it.by === 'ta' ? XZ.ta('TA 摆的', cid) : '我摆的');
        meta.push(dateOf(it.at));
        var body = '<div class="cab-detail">' +
          '<div class="cab-detail-img">' +
          imgHTML(it, 'cab-detail-img-el') +
          '</div>' +
          '<p class="cab-detail-meta">' + XZ.esc(meta.join(' · ')) + '</p>' +
          '<p class="cab-detail-src">' +
          srcLine(it, cid) +
          (it.hid ? ' · 隐藏款' : '') + '</p>' +
          (it.shop && it.spec ? '<p class="cab-detail-spec">' + XZ.esc(
            it.by === 'ta' ? XZ.ta(it.spec, cid) : it.spec) + '</p>' : '') +
          '<div class="cab-detail-acts">' +
          '<button class="pbtn" type="button" data-dact="move">挪一下</button>' +
          '<button class="pbtn" type="button" data-dact="take">收起来</button>' +
          '</div></div>';
        XZ.sheet(it.name || '这一件', body, function (bd) {
          hydrate(bd);
          bd.querySelector('.cab-detail-acts').addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('[data-dact]') : null;
            if (!b) return;
            var a = b.getAttribute('data-dact');
            XZ.closeSheet();
            if (a === 'move') {
              moving = id;
              paint();
            } else if (a === 'take') {
              if (XZ.cabTake(cid, id)) XZ.toast('收起来了。');
            }
          });
        });
      }

      function cancelMove() {
        if (!moving) return;
        moving = null;
        paint();
      }

      /* ---------- 直接拖拽：空位移动，另一件上互换 ---------- */
      function clearDrag() {
        stackEl.querySelectorAll('.is-drop').forEach(function (el) { el.classList.remove('is-drop'); });
        var old = drag;
        drag = null;
        if (old && old.el) {
          old.el.classList.remove('is-dragging');
          old.el.style.removeProperty('--drag-x');
          old.el.style.removeProperty('--drag-y');
          try {
            if (old.pointerId != null && old.el.hasPointerCapture(old.pointerId))
              old.el.releasePointerCapture(old.pointerId);
          } catch (e) {}
        }
        pageEl.classList.remove('cab-dragging');
      }
      function dropTargetAt(x, y) {
        var best = null, bestDist = Infinity, nearest = null, nearestDist = 36;
        stackEl.querySelectorAll('.cab-item:not(.is-dragging),.cab-slot').forEach(function (el) {
          var r = el.getBoundingClientRect();
          var dist = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
          if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && dist < bestDist) {
            bestDist = dist; best = el;
          }
          if (dist < nearestDist) { nearestDist = dist; nearest = el; }
        });
        return best || nearest;
      }
      function markDrop(el) {
        stackEl.querySelectorAll('.is-drop').forEach(function (node) {
          if (node !== el) node.classList.remove('is-drop');
        });
        if (el) el.classList.add('is-drop');
      }
      function dragDown(e) {
        if (moving || e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return;
        var item = e.target.closest ? e.target.closest('.cab-item') : null;
        if (!item || item.classList.contains('moving')) return;
        drag = {
          id: item.getAttribute('data-id'), el: item, pointerId: e.pointerId,
          x0: e.clientX, y0: e.clientY, active: false
        };
        try { item.setPointerCapture(e.pointerId); } catch (err) {}
      }
      function dragMove(e) {
        if (!drag || drag.pointerId !== e.pointerId) return;
        var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
        if (!drag.active && Math.hypot(dx, dy) < 8) return;
        if (!drag.active) {
          drag.active = true;
          drag.el.classList.add('is-dragging');
          pageEl.classList.add('cab-dragging');
        }
        e.preventDefault();
        drag.el.style.setProperty('--drag-x', dx + 'px');
        drag.el.style.setProperty('--drag-y', dy + 'px');
        markDrop(dropTargetAt(e.clientX, e.clientY));
      }
      function dragUp(e) {
        if (!drag || drag.pointerId !== e.pointerId) return;
        if (!drag.active) { clearDrag(); return; }
        e.preventDefault();
        dragClickUntil = Date.now() + 400;
        var target = dropTargetAt(e.clientX, e.clientY);
        var id = drag.id;
        clearDrag();
        var changed = false, swapped = false;
        if (target && target.classList.contains('cab-item')) {
          changed = XZ.cabSwap(cid, id, target.getAttribute('data-id'));
          swapped = changed;
        } else if (target && target.classList.contains('cab-slot')) {
          changed = XZ.cabMove(cid, id, Number(target.getAttribute('data-slot')));
        }
        if (changed) {
          paint();
          XZ.toast(swapped ? '换好了。' : '挪好了。');
        }
      }
      function dragCancel(e) {
        if (!drag || drag.pointerId !== e.pointerId) return;
        dragClickUntil = Date.now() + 400;
        clearDrag();
      }

      /* ---------- 看过的界线：霜边亮一会儿再摘 ---------- */
      function scheduleSeen() {
        clearTimeout(seenTimer);
        var g = XZ.cabRoot(cid);
        var born = g.seenAt || 0;
        var has = g.items.some(function (it) { return it.at > born; });
        if (!has) return;
        seenTimer = setTimeout(function () {
          XZ.cabSeen(cid);
          root.querySelectorAll('.new').forEach(function (el) { el.classList.remove('new'); });
        }, 4200);
      }

      /* ---------- 事件 ---------- */
      /* 「‹」回上一页：抽屉顶栏进来（聊天页）就回聊天页，从周边页「柜子」进来就回周边页；
         冷启动才落 data-go 写的兜底页（box）。别在这里写死 XZ.go('box')——抽屉那枚入口
         会被退回错一层。 */
      root.querySelector('[data-go]').addEventListener('click', function () { XZ.back(this.getAttribute('data-go')); });
      root.querySelector('[data-act="cancelMove"]').addEventListener('click', cancelMove);
      root.querySelectorAll('[data-act="deco"]').forEach(function (b) {
        b.addEventListener('click', function () {
          dockOpen = !dockOpen;
          paintDock(XZ.cabRoot(cid), XZ.cabStyleOf(cid));
        });
      });
      root.querySelector('[data-act="presets"]').addEventListener('click', openPresets);
      root.querySelector('[data-act="shot"]').addEventListener('click', function () { openShot(this); });
      root.querySelector('#cabAdd').addEventListener('click', function () {
        var mode = this.dataset.mode;
        if (mode === 'go') { XZ.go('box'); return; }
        if (mode === 'pick') { openPicker(); return; }
        XZ.toast(this.textContent);
      });
      root.querySelector('#cabTidy').addEventListener('click', function () {
        if (XZ.cabRoot(cid).tidyBackup) {
          if (XZ.cabRestoreLayout(cid)) XZ.toast('恢复上次布局。');
        } else if (XZ.cabTidy(cid)) {
          XZ.toast('整理好了，再点可恢复。');
        }
      });
      root.querySelectorAll('[data-zoom]').forEach(function (b) {
        b.addEventListener('click', function () {
          applyZoom(zoomZ + (this.getAttribute('data-zoom') === 'in' ? 0.15 : -0.15), true);
        });
      });
      stackEl.addEventListener('click', function (e) {
        if (Date.now() < dragClickUntil) { e.preventDefault(); e.stopPropagation(); return; }
        var sb = e.target.closest ? e.target.closest('[data-slot]') : null;
        if (sb && moving) {
          var slot = Number(sb.getAttribute('data-slot'));
          if (XZ.cabMove(cid, moving, slot)) XZ.toast('挪好了。');
          moving = null;
          paint();
          return;
        }
        var item = e.target.closest ? e.target.closest('.cab-item') : null;
        if (item && moving) {
          if (XZ.cabSwap(cid, moving, item.getAttribute('data-id'))) XZ.toast('换好了。');
          moving = null;
          paint();
          return;
        }
        if (item && !moving) openItem(item.getAttribute('data-id'));
      });
      stackEl.addEventListener('pointerdown', dragDown);
      stackEl.addEventListener('pointermove', dragMove, { passive: false });
      stackEl.addEventListener('pointerup', dragUp);
      stackEl.addEventListener('pointercancel', dragCancel);
      stackEl.addEventListener('lostpointercapture', function () { if (drag) clearDrag(); });
      scene.addEventListener('click', function (e) {
        if (!moving) return;
        if (e.target === scene) cancelMove();
      });
      /* 双指捏合 */
      scene.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          if (drag) { dragClickUntil = Date.now() + 400; clearDrag(); }
          pinch0 = { d: pinchDist(e), z: zoomZ };
        }
      }, { passive: true });
      scene.addEventListener('touchmove', function (e) {
        if (!pinch0 || e.touches.length !== 2) return;
        applyZoom(pinch0.z * pinchDist(e) / pinch0.d, false);
      }, { passive: true });
      function pinchEnd() {
        if (!pinch0) return;
        pinch0 = null;
        XZ.cabZoom(cid, zoomZ);
      }
      scene.addEventListener('touchend', pinchEnd);
      scene.addEventListener('touchcancel', pinchEnd);
      /* 滚轮（桌面） */
      scene.addEventListener('wheel', function (e) {
        e.preventDefault();
        applyZoom(zoomZ + (e.deltaY < 0 ? 0.06 : -0.06), false);
        clearTimeout(wheelT);
        wheelT = setTimeout(function () { XZ.cabZoom(cid, zoomZ); }, 400);
      }, { passive: false });

      var onData = function () { if (!drag) paint(); };
      document.addEventListener('xz:data', onData);
      paint();

      return function () {
        document.removeEventListener('xz:data', onData);
        if (drag) clearDrag();
        clearTimeout(seenTimer);
        clearTimeout(wheelT);
      };
    }
  };
})();
