/* 商场共用控制器：聊天底栏面板与 #/shop 独立页面共用同一份商品、详情和购买逻辑。 */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  XZ.GiftPanel = {
    create: function (panel, opts) {
      opts = opts || {};
      var api;
      function close() { if (opts.close) opts.close(); else panel.hidden = true; }
      function reveal() { if (opts.reveal) opts.reveal(panel); else panel.hidden = false; }
      function nav(on) { if (opts.nav) opts.nav(on); }
      function bottom() { if (opts.bottom) opts.bottom(); }

    /* ---------- 商场（2026-11-24 从「礼物」改名，原参考心意集市） ----------
       ⚠ 只把挑选场所改叫商场；送出后的一切（礼物卡/礼物柜/回礼）仍叫礼物。
       面板＝清单，只管「挑一件」：抬头 → 余额行（点开「申请余额」sheet，与红包共用同一本账）→
       分类 chips → 商品格子。**点商品 → 面板原地换页进详情**（2026-11-19 三改定）：
       不开第二层弹层（两层摞着被用户退回「很突兀」，更早的整页版也被退回）——
       清单和详情共用 #giftPanel 一层，详情＝大 emoji/名字/价格/默认那句/可改的留言，
       送出行钉在面板底部。送出，面板收起回聊天看卡。
       商品库＝core 出厂那份（XZ.GIFTS，代码即库，走生活感：早饭、烤红薯、
       留一盏灯）＋我亲手添的（XZ.myShopGoods，2026-11-24 照 mochi 心意集市
       「上传我的商品」那一课）。⚠ 挑东西一律走 XZ.allGifts()，别直读出厂库，
       否则自己添的那一件在格子里看不见。主线仍是「挑一件、写一句、送出去」；
       「我的商品」是同一块面板里的换页，不开第二层弹层。
       ⚠ 全站只说「余额」：余额行与申请 sheet 同一个叫法，不再两套词。
       聊天里是一张居中的商品海报卡（kind:'gift'）：先看商品图，再读名字、留言、来源与价格，
       送出后待 TA 领取——TA 必领（3~8 秒，XZ.giftRespond），领取后
       60% 在卡上回一句、60% 回一件（出一张待我领的卡，mochi 手感）；
       礼物不设退回与过期（礼物不退人，与红包语义不同）。 */
    /* 分类走 XZ.giftRecentCats 那本账（全局一本，落 data）；2026-11-29
       价位/排序连同它们的本机偏好 xuzika-gift-view 一并撤销——用户圈图说那两枚没用。 */
    /* 2026-11-29 批量购入：page/batch/pick 都是 UI 态，不进存档；库存走 XZ.giftStock。
       pick = {gid:份数}，同款可多份（上限 99），买入时一次算总价、一次扣余额。 */
    var gf = {
      cat: XZ.GIFT_CATS[0], id: null, q: '', expanded: false,
      page: 'list', batch: false, pick: {}, wish: '', formId: '', formDraft: null,
      detailFrom: 'list'
    };
    /* 「现在正合适」货架的 UI 态（不进存档）：等待中／拒绝态／这次是谁抽的。
       冷却与抽到的件都在 XZ.data.giftNow（core 那本账），这里只记这一屏怎么画。 */
    var gfNowBusy = false, gfNowMode = 'ta', gfNowRefuse = false, gfNowTimer = 0;
    /* 冷却倒计时的轻钟（2026-12-08）：到点自刷一次，别让面板开着的人盯着不动的数字。 */
    var gfCoolStop = null;
    function pageBtnHTML() {
      /* 2026-12-01：原先是「全屏查看」四个字、零样式的系统按钮（灰底黑边方框）。改走公共那枚图标钮。 */
      return opts.page ? '' : XZ.hdExpandHTML('gf-page', '摊成整页逛商场');
    }
    function wireGiftPage(p) {
      var b = p && p.querySelector('[data-act="gf-page"]');
      if (b) b.addEventListener('click', function () {
        if (gf.page === 'form') {
          gf.formDraft = {
            id: gf.formId,
            name: (panel.querySelector('#gmName') || {}).value || '',
            emoji: (panel.querySelector('#gmEmoji') || {}).value || '',
            fen: (panel.querySelector('#gmFen') || {}).value || '',
            cat: (panel.querySelector('#gmCat') || {}).value || '',
            wish: (panel.querySelector('#gmWish') || {}).value || '',
            img: gmDraft && gmDraft.img || '', clear: !!(gmDraft && gmDraft.clear)
          };
        }
        if (opts.full) opts.full(api.state());
      });
    }
    function headerHTML(title, backAct, backText) {
      if (opts.page) {
        if (!backAct) return '';
        return '<div class="stk-hd shop-subhd">' +
          '<button class="stk-x" type="button" data-act="' + backAct + '">' + XZ.esc(backText || '‹ 返回') + '</button>' +
          '<span class="stk-t">' + XZ.esc(title) + '</span></div>';
      }
      return '<div class="stk-hd">' +
        '<span class="stk-t">' + XZ.esc(title) + '</span>' +
        (backAct ? '<button class="stk-x" type="button" data-act="' + backAct + '">' + XZ.esc(backText || '‹ 返回') + '</button>' : '') +
        pageBtnHTML() +
        '<button class="stk-x" type="button" data-act="gf-close">收起</button></div>';
    }
    /* 目录一次读齐（2026-11-26 审计）：XZ.allGifts() 每次都把出厂货与我加的
       重新拼一遍，敲字筛选／点格子不该各拼一次。整块面板重画时重建这份，
       格子查询走缓存数组、点件走 id 索引。 */
    var giftAll = [], giftById = new Map(), gfQTimer = null, gfGrid = null;
    function giftCatalog() {
      giftAll = XZ.allGifts();
      giftById = new Map();
      giftAll.forEach(function (g) { if (g && g.id) giftById.set(g.id, g); });
    }
    /* ---------- 批量挑选（2026-11-29） ----------
       gf.pick 是 UI 态不进存档；同款份数 1~99。列表批量与礼物柜共用同一套 lines。 */
    function gfPickCount() {
      var n = 0;
      Object.keys(gf.pick).forEach(function (id) { n += gf.pick[id] || 0; });
      return n;
    }
    function gfPickLines() {
      var out = [];
      Object.keys(gf.pick).forEach(function (id) {
        var g = giftById.get(id), q = Math.floor(Number(gf.pick[id]));
        if (g && isFinite(q) && q > 0) out.push({ g: g, qty: Math.min(99, q) });
      });
      return out;
    }
    function gfLinesFen(lines) {
      return (lines || []).reduce(function (s, ln) { return s + (ln.g.fen || 0) * ln.qty; }, 0);
    }
    function gfPickSet(id, qty) {
      var q = Math.floor(Number(qty));
      if (!isFinite(q) || q < 1) delete gf.pick[id];
      else gf.pick[id] = Math.min(99, q);
    }
    /* ---------- 长按直接多选（2026-12-01） ----------
       用户口径：「商场里无法直接长按多选商品进行购物」。原先进批量只能先点「批量」，
       长按毫无反应；现在按住任意商品 480ms 就当「开始多选并挑上这一件」：
       已经挑过的再长按＝从这一批里拿掉（比连点 − 快）。指针移动 >12px 视为滚动，取消；
       长按后浏览器还会补一发 click，必须吞掉，否则会弹详情／又多算一份。
       批量模式本来就存在（步进器／托盘／买入），这里只补一条入口，不另立一套。 */
    var gfHold = null, gfLongAt = 0, gfClickEat = 0;
    function gfHoldStop() {
      var h = gfHold;
      if (!h) return;
      gfHold = null;
      clearTimeout(h.timer);
      document.removeEventListener('pointermove', h.move, true);
      document.removeEventListener('pointerup', h.up, true);
      document.removeEventListener('pointercancel', h.up, true);
    }
    function gfBatchStartWith(el) {
      var id = el && el.getAttribute ? el.getAttribute('data-gfid') : '';
      var hit = id && giftById.get(id);
      if (!hit) return;
      /* contextmenu（桌面右键／触屏长按的系统菜单）与计时器可能先后各来一次 */
      if (Date.now() - gfLongAt < 320) return;
      gfLongAt = Date.now();
      gfHoldStop();
      var first = !gf.batch;
      gf.batch = true;
      gf.id = null;
      if (gf.pick[hit.id]) delete gf.pick[hit.id];
      else gf.pick[hit.id] = 1;
      gfClickEat = Date.now();
      /* 整块重画会把 .rp-body 的滚动位置打回顶上：长按多半发生在往下翻过的位置，
         挑上这一件却把人甩回第一格很难受。记一下再放回去（内容高度不变）。 */
      var body = panel.querySelector('.rp-body'), sy = body ? body.scrollTop : 0;
      paintGift();
      body = panel.querySelector('.rp-body');
      if (body) body.scrollTop = sy;
      if (XZ.haptic) XZ.haptic(8);
      XZ.toast(first ? '已进入批量挑选，再点其他商品一起买'
        : (gf.pick[hit.id] ? '又挑上一件，接着点别的' : '从这一批里拿掉了'));
    }
    function gfHoldStart(e) {
      if (!gfGrid || !e) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (gf.page !== 'list') return;
      /* 新手势开始＝上一次长按「吃掉下一发 click」的命令作废：
         某些机器长按后并不补 click，留着的标记会把紧接着的真点吞掉。 */
      gfClickEat = 0;
      var el = e.target && e.target.closest ? e.target.closest('.gift-item') : null;
      if (!el || !gfGrid.contains(el)) return;
      if (e.target.closest('[data-step]')) return;
      gfHoldStop();
      var h = {
        x: e.clientX, y: e.clientY, el: el, timer: 0,
        move: function (ev) {
          if (Math.abs(ev.clientX - h.x) > 12 || Math.abs(ev.clientY - h.y) > 12) gfHoldStop();
        },
        up: function () { gfHoldStop(); }
      };
      h.timer = setTimeout(function () {
        var still = h.el;
        gfHoldStop();
        if (!still || !still.isConnected) return;
        gfBatchStartWith(still);
      }, 480);
      gfHold = h;
      document.addEventListener('pointermove', h.move, true);
      document.addEventListener('pointerup', h.up, true);
      document.addEventListener('pointercancel', h.up, true);
    }
    /* 事件挂在容器上：格子每敲一个字都整批换掉，逐个绑点击等于反复丢弃监听器。 */
    function giftGridClick(e) {
      /* 长按触发后浏览器补的那一下 click：吃掉，别再弹详情／多算一份 */
      if (gfClickEat) {
        var ate = Date.now() - gfClickEat < 900;
        gfClickEat = 0;
        if (ate) return;
      }
      var reset = e.target && e.target.closest ? e.target.closest('[data-act="gf-reset"]') : null;
      if (reset) {
        gf.q = '';
        var qi = panel.querySelector('#gfQ');
        if (qi) { qi.value = ''; qi.focus(); }
        var qc = panel.querySelector('[data-act="gf-clear"]');
        if (qc) qc.hidden = true;
        paintGiftGrid();
        return;
      }
      var rec = e.target && e.target.closest ? e.target.closest('[data-gfrec]') : null;
      if (rec) {
        var rg = giftById.get(rec.getAttribute('data-gfrec'));
        if (rg && !gf.batch) { gf.id = rg.id; openGiftDetail(rg); }
        return;
      }
      var featAct = e.target && e.target.closest ? e.target.closest('[data-act="gf-now"]') : null;
      if (featAct && featAct.closest('.shop-feature')) { openNow(); return; }
      var feat = e.target && e.target.closest ? e.target.closest('[data-gffeature]') : null;
      if (feat) {
        var fg = giftById.get(feat.getAttribute('data-gffeature'));
        if (fg && !gf.batch) { gf.id = fg.id; openGiftDetail(fg); }
        return;
      }
      var b = e.target && e.target.closest ? e.target.closest('.gift-item') : null;
      if (!b || !gfGrid || !gfGrid.contains(b)) return;
      var hit = giftById.get(b.getAttribute('data-gfid'));
      if (!hit) return;
      if (gf.batch) {
        /* 批量模式：点整格加一份，点 −／＋ 就地调份数；不进详情。
           步进器是 span 不是 button——button 里嵌 button 是非法 HTML。 */
        var st = e.target && e.target.closest ? e.target.closest('[data-step]') : null;
        var step = st ? Number(st.getAttribute('data-step')) : 1;
        gfPickSet(hit.id, (gf.pick[hit.id] || 0) + (isFinite(step) ? step : 1));
        paintGiftGrid();
        paintGfBar();
        return;
      }
      gf.id = hit.id;
      gfGrid.querySelectorAll('.gift-item').forEach(function (x) { x.classList.toggle('sel', x === b); });
      openGiftDetail(hit);
    }
    function toggleGift() {
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      var p = panel;
      if (!p) return;
      if (!p.hidden) { close(); return; }
      close();
      /* 2026-11-22 用户改：默认落在最近用过的第一类，不常去的类折进「更多」。
         仍然没有「全部」——商场不是仓库，进了就是来挑的。 */
      gf.cat = XZ.giftRecentCats()[0] || XZ.GIFT_CATS[0];
      gf.expanded = false;
      gf.id = null;
      gf.q = '';
      gf.page = 'list'; gf.batch = false; gf.pick = {}; gf.wish = ''; gf.formId = ''; gf.formDraft = null;
      paintGift();
      reveal();
      nav(true);
      bottom();
    }

    /* 搜索命中：跨全部 17 类找（名字／出厂那句／类名／emoji），有词时不再受当前分类限制。
       没词就按当前类——商场默认还是「进了就是来挑的」，搜索是临时的找法。
       出厂货＋我加的都算（XZ.allGifts），别让自定义件搜不到。 */
    function giftHits() {
      /* 「现在正合适」不是分类：这一屏只认那本抽到的账，搜索词与当前类都不参与。 */
      if (gf.page === 'now') return XZ.giftNowGoods ? XZ.giftNowGoods(XZ.contactId()) : [];
      var q = (gf.q || '').trim();
      return giftAll.filter(function (g) {
        if (!q) return g.cat === gf.cat;
        var hay = (g.name || '') + ' ' + (g.wish || '') + ' ' + (g.cat || '') + ' ' + (g.emoji || '');
        if (XZ.lang.match(hay, q)) return true;
        /* 别名定向扩展（「围脖」→「围巾」）；单词或空格分词都按 AND 逐词查。 */
        var parts = q.split(/\s+/).filter(Boolean);
        return parts.length > 0 && parts.every(function (t) {
          return XZ.searchTermHit(hay, t, function (h, v) { return XZ.lang.match(h, v); });
        });
      });
    }
    /* 送过几次：从已有礼物册按名字现算，不新建存档，只统计我送出的。
       礼物册不封顶删旧，按「长度＋最新一条」签名缓存，敲字筛选／连点不反复全扫。 */
    var gfSentSig = '', gfSentTally = {};
    function shopSentTally() {
      var hist = XZ.giftsOf ? XZ.giftsOf(XZ.contactId()) : [], top = hist[0] || {};
      var sig = hist.length + ':' + (top.id || '') + ':' + (top.t || '');
      if (sig === gfSentSig) return gfSentTally;
      var tally = {};
      hist.forEach(function (e) {
        if (e && e.side === 'out' && e.name) tally[String(e.name).trim()] = (tally[String(e.name).trim()] || 0) + 1;
      });
      gfSentSig = sig;
      gfSentTally = tally;
      return tally;
    }
    /* 价格整数大、小数降一档：走 XZ.rpNum 与全站金额写法一致（29.9 而非 29.90），
       span 只包视觉，textContent 与 XZ.rpFen 完全一致。 */
    function priceHTML(fen) {
      if (!(fen > 0)) return '心意';
      var s = XZ.rpNum(fen), parts = s.split('.');
      return parts[0] + (parts[1] ? '<small class="gi-dec">.' + parts[1] + '</small>' : '') + ' 元';
    }
    /* 分类条下的「今日一荐」跨栏主卡：复用「现在正合适」抽到的那一件，
       不另设推荐算法；换一换仍走现有冷却与抽签，搜索/批量/抽取页都不摆。 */
    function shopFeatureHTML() {
      if (!opts.page || gf.q || gf.batch || gf.page === 'now') return '';
      var goods = XZ.giftNowGoods ? XZ.giftNowGoods(XZ.contactId()) : [];
      if (!goods.length) return '';
      var g = goods[0];
      return '<div class="shop-feature" data-gffeature="' + XZ.esc(g.id) + '" style="' + XZ.shopCatStyle(g.cat) + '">' +
        '<span class="sf-media">' + XZ.shopArtHTML(g, 'sf-art') +
        (g.imgRef ? '<img class="gi-userimg" data-gfimg="' + XZ.esc(g.id) + '" alt="">' : '') + '</span>' +
        '<span class="sf-copy"><span class="sf-kicker">今天适合送这个</span>' +
        '<b class="sf-name">' + XZ.esc(g.name) + '</b>' +
        '<span class="sf-wish">' + XZ.esc(g.wish || '') + '</span>' +
        '<span class="sf-foot"><span class="sf-price">' + priceHTML(g.fen) + '</span>' +
        '<button type="button" class="sf-more" data-act="gf-now">换一换</button></span></span></div>';
    }
    /* 搜索空态的「常送的几件」：从已送出的礼物册按名字现算，不足补当前类的前几件。
       不新建存档、不排序商品库，只给三条能点开详情的出口。 */
    function shopSearchRecs(n) {
      n = n || 3;
      var out = [], seen = {}, tally = shopSentTally();
      giftAll.forEach(function (g) {
        if (out.length >= n) return;
        var c = tally[String(g.name || '').trim()] || 0;
        if (c > 0 && !seen[g.id]) { seen[g.id] = 1; out.push(g); }
      });
      giftAll.forEach(function (g) {
        if (out.length >= n) return;
        if (g.cat === gf.cat && !seen[g.id]) { seen[g.id] = 1; out.push(g); }
      });
      giftAll.forEach(function (g) {
        if (out.length >= n) return;
        if (!seen[g.id]) { seen[g.id] = 1; out.push(g); }
      });
      return out;
    }

    /* ---------- 现在正合适（2026-12-04） ----------
       照字卡抽屉那套：tag 只开这一屏，抽不抽由两枚模式钮说了算。
       我自己抽＝800ms 短拍；请 TA 抽＝3 秒静候＋答应概率；拒绝只落 toast，
       不抽、不消费冷却。一次 2~10 件、整架覆盖，抽完 10 分钟冷却。
       账全在 XZ.giftNow*（core），这里只画。 */
    function nowCoolLeft() {
      var at = XZ.giftNowAt ? XZ.giftNowAt(XZ.contactId()) : 0;
      /* 冷却长度走设置（2026-12-08）：0＝无冷却。 */
      var ms = XZ.drawCoolMs ? XZ.drawCoolMs() : 0;
      return at && ms > 0 ? at + ms - Date.now() : 0;
    }
    function nowCoolSay(ms) {
      var s = Math.ceil(ms / 1000), m = Math.floor(s / 60);
      s = s % 60;
      return m > 0 ? m + ' 分 ' + s + ' 秒' : s + ' 秒';
    }
    function nowActRow() {
      var tw = XZ.esc(XZ.taWordOf(XZ.contactId()));
      return '<div class="stk-wrow gf-nowacts">' +
        '<button class="stk-go" type="button" data-nowact="me"' +
        ' title="当场随机抽 2~10 件，整架覆盖上一回">我自己抽一抽</button>' +
        '<button class="stk-go" type="button" data-nowact="ta"' +
        ' title="向 TA 申请让 TA 给你挑；TA 可能答应，也可能这次先不答应">请 ' + tw + ' 帮我挑</button>' +
        '</div>';
    }
    function wireNow(box) {
      if (!box) return;
      box.querySelectorAll('[data-nowact]').forEach(function (b) {
        b.addEventListener('click', function () { askNow(b.getAttribute('data-nowact')); });
      });
    }
    function askNow(mode) {
      if (gfNowBusy || gf.page !== 'now') return;
      if (nowCoolLeft() > 0) { paintGift(); return; }
      if (!XZ.giftNowPool || !XZ.giftNowPool().length) { paintGift(); return; }
      gfNowRefuse = false;
      gfNowMode = mode === 'me' ? 'me' : 'ta';
      gfNowBusy = true;
      paintGift(); /* 等待块：文案随模式走 */
      gfNowTimer = setTimeout(function () {
        gfNowTimer = 0;
        gfNowBusy = false;
        /* 人走了（回清单／进详情／收起）＝这次不算：不落账、不消费冷却。 */
        if (!panel || !panel.isConnected || panel.hidden || gf.page !== 'now') return;
        if (gfNowMode === 'ta') {
          var pct = Math.max(0, Math.min(100, Math.round(+XZ.GIFT_NOW_OK_PCT || 0)));
          if (!(Math.random() * 100 < pct)) {
            gfNowRefuse = true;
            paintGift();
            XZ.toast('「' + XZ.contactName() + '」这次没有答应');
            return;
          }
        }
        XZ.giftNowDraw(XZ.contactId(), gfNowMode);
        paintGift();
      }, gfNowMode === 'me' ? 800 : 3000);
    }
    function gfNowHTML() {
      var rec = XZ.giftNowOf ? XZ.giftNowOf(XZ.contactId()) : { ids: [], at: 0, by: '' };
      var goods = XZ.giftNowGoods ? XZ.giftNowGoods(XZ.contactId()) : [];
      var left = nowCoolLeft();
      var scene = XZ.giftNowScene ? XZ.giftNowScene() : '';
      var name = XZ.esc(XZ.contactName());
      var tw = XZ.esc(XZ.taWordOf(XZ.contactId()));
      var cap = '<div class="gf-now-hd"><span class="gf-now-kicker">' + XZ.esc(scene) + '</span>' +
        '<p>' + (goods.length ? '上次替你挑的这几件，还合意吗' : '这个点，让这一会儿替你挑几件') + '</p></div>';
      if (gfNowBusy) {
        return cap + '<div class="stk-wait">' +
          '<span class="stk-wdots" aria-hidden="true"><i></i><i></i><i></i></span>' +
          (gfNowMode === 'me'
            ? '<p>正在随机为你抽取…</p><span>洗一洗，马上就好</span>'
            : '<p>「' + name + '」正在替你挑…</p><span>静候 3 秒 · ' + tw + ' 这就去货架前看看</span>') +
          '</div>';
      }
      if (gfNowRefuse) {
        return cap + '<div class="stk-empty stk-refuse">' +
          '<p>「' + name + '」想了想，这次先没答应。</p>' +
          '<span>可以再问一次，或者自己抽一抽——点头不点头的分寸在 ' + tw + '。</span>' +
          '<div class="stk-wrow"><button class="stk-go" type="button" data-nowact="ta">再问一次</button>' +
          '<button class="stk-go" type="button" data-nowact="me">我自己抽</button></div></div>';
      }
      if (goods.length) {
        var byTxt = rec.by === 'me' ? '我抽的' : XZ.taWordOf(XZ.contactId()) + ' 抽的';
        var d = rec.at ? new Date(rec.at) : null;
        return cap + '<div class="gift-grid' + (goods.length === 2 ? ' is-two' : '') + '"></div>' +
          '<div class="gf-now-foot"><span>上次抽取：' +
          (d ? (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + XZ.hm(rec.at) : '') +
          ' · ' + XZ.esc(byTxt) +
          (left > 0 ? ' · ' + nowCoolSay(left) + '后能再抽' : '') +
          '</span></div>' +
          (left > 0 ? '' : nowActRow());
      }
      var poolN = XZ.giftNowPool ? XZ.giftNowPool().length : 0;
      var stale = rec.ids.length && !goods.length;
      var coolMin = XZ.drawCoolMin ? XZ.drawCoolMin() : 0;
      return cap + '<div class="stk-empty gf-now-empty"><p>' +
        (stale ? '上次挑的那几件已经不在货架上了。' : '这一架还没抽过。') + '</p><span>' +
        (poolN
          ? (left > 0 ? '再等 ' + nowCoolSay(left) + '，就能重新挑一批。' :
            '自己抽一抽当场就好；请 ' + tw + ' 挑要静候 3 秒，' + tw +
            ' 可能答应、也可能这次先不答应。一次 2~10 件，' +
            (coolMin > 0 ? '抽完冷却 ' + coolMin + ' 分钟。' : '冷却已关，抽完可以马上再抽。'))
          : '商场里还没有能挑的东西。') +
        '</span>' + (poolN && left <= 0 ? nowActRow() : '') + '</div>';
    }
    function gfNowTagHTML() {
      var rec = XZ.giftNowOf ? XZ.giftNowOf(XZ.contactId()) : { ids: [] };
      var left = nowCoolLeft();
      var hint = rec.ids.length ? (left > 0 ? '刚抽过' : '再挑一次') : '2~10 件';
      var wlN = XZ.wishListOf ? XZ.wishListOf(XZ.contactId()).filter(function (e) { return !e.doneAt; }).length : 0;
      return '<div class="gf-nowline"><button class="gf-nowtag" type="button" data-act="gf-now"' +
        ' title="按现在的季节和时辰，随机挑 2~10 件">' +
        '<span class="gf-nowdot" aria-hidden="true"></span>现在正合适<em>' + XZ.esc(hint) + '</em></button>' +
        /* 常驻心愿册（2026-12-24）：写在「现在正合适」同一行，不挤网格头按钮 */
        '<button class="gf-wishtag" type="button" data-act="gf-wishlist"' +
        ' title="写下想收到的东西，TA 会记着慢慢买下">心愿册<em>' + wlN + '</em></button></div>';
    }
    function openNow() {
      if (gfNowTimer) { clearTimeout(gfNowTimer); gfNowTimer = 0; }
      gfNowBusy = false; gfNowRefuse = false;
      gf.page = 'now'; gf.q = ''; gf.expanded = false; gf.id = null;
      gf.batch = false; gf.pick = {};
      paintGift();
    }

    /* 只重画商品格子——搜索框每敲一个字都走这里，不整块重排面板，
       否则 input 节点被换掉、焦点与光标当场丢掉（用户「无法搜索」多半就卡在这）。 */
    function paintGiftGrid() {
      var p = panel;
      if (!p) return;
      var box = p.querySelector('.gift-grid');
      if (!box) return;
      var q = (gf.q || '').trim();
      var gifts = giftHits();
      var stock = XZ.giftStock();
      var sent = shopSentTally();
      box.classList.remove('is-loading');
      box.setAttribute('aria-busy', 'false');
      if (!gifts.length) {
        var recHTML = shopSearchRecs(3).map(function (r) {
          return '<button type="button" class="shop-rec" data-gfrec="' + XZ.esc(r.id) + '">' +
            XZ.shopArtHTML(r, 'shop-rec-art') + '<span>' + XZ.esc(r.name) + '</span></button>';
        }).join('');
        box.innerHTML = opts.page
          ? '<div class="shop-empty"><span class="shop-empty-ic">🔎</span><b>' +
            (q ? '没找到「' + XZ.esc(q) + '」' : '这一格还是空的') + '</b>' +
            '<p>' + (q ? '换个词试试，或者清空搜索继续逛。' : '换个分类看看，好东西还在后头。') + '</p>' +
            (q ? '<button type="button" data-act="gf-reset">清空搜索</button>' : '') +
            (recHTML ? '<div class="shop-empty-rec"><span>常送的几件</span><div class="shop-empty-recs">' + recHTML + '</div></div>' : '') +
            '</div>'
          : '<p class="gf-none">没找到「' + XZ.esc(q) + '」这样的东西，换个词试试。</p>' +
            (recHTML ? '<div class="gf-recs"><span>也许想找</span>' + recHTML + '</div>' : '');
        return;
      }
      box.innerHTML = shopFeatureHTML() + gifts.map(function (g) {
        var picked = gf.pick[g.id] || 0;
        var have = stock[g.id] || 0;
        var times = sent[String(g.name || '').trim()] || 0;
        if (opts.page) {
          return '<button type="button" class="gift-item shop-item' + (!gf.batch && g.id === gf.id ? ' sel' : '') +
            (gf.batch && picked ? ' picked' : '') + '" data-gfid="' + XZ.esc(g.id) + '" data-cat="' + XZ.esc(g.cat || '') + '"' +
            ' style="' + XZ.shopCatStyle(g.cat) + '"' +
            (gf.batch ? ' aria-pressed="' + (picked ? 'true' : 'false') + '"' : '') + '>' +
            '<span class="gi-media">' + XZ.shopArtHTML(g, 'gi-art') +
            (g.imgRef ? '<img class="gi-userimg" data-gfimg="' + XZ.esc(g.id) + '" alt="">' : '') +
            (String(g.id || '').indexOf('g_custom_') === 0 ? '<span class="gi-mine">我的</span>' : '') +
            (!gf.batch && have > 0 ? '<span class="gi-stock" title="礼物柜里还有 ' + have + ' 件">柜内 ×' + have + '</span>' : '') +
            (gf.batch ? '<span class="gf-pick">' + (picked ? '<i class="ck">✓</i>' : '') + '</span>' : '') + '</span>' +
            '<span class="gi-info"><span class="gi-name">' + XZ.esc(g.name) +
            (times > 0 ? '<span class="gi-trace" title="一共送过 ' + times + ' 次">送过 ' + times + ' 次</span>' : '') +
            '</span>' +
            '<span class="gi-note">' + XZ.esc(g.wish || '') + '</span>' +
            '<span class="gi-bottom"><span class="gi-price">' + priceHTML(g.fen) + '</span>' +
            '<span class="gi-cat">' + XZ.esc(g.cat) + '</span></span>' +
            (gf.batch ? '<span class="gf-qty"><span class="gf-step" data-step="-1" role="button" aria-label="少一份">−</span>' +
              '<b>' + picked + '</b><span class="gf-step" data-step="1" role="button" aria-label="多一份">＋</span></span>' : '') +
            '</span></button>';
        }
        return '<button type="button" class="gift-item' + (!gf.batch && g.id === gf.id ? ' sel' : '') +
          (gf.batch && picked ? ' picked' : '') + '"' +
          ' data-gfid="' + XZ.esc(g.id) + '" title="' + XZ.esc(g.wish || '') + '"' +
          (gf.batch ? ' aria-pressed="' + (picked ? 'true' : 'false') + '"' : '') + '>' +
          '<span class="gi-emoji"' + (g.imgRef ? ' data-gfimg="' + XZ.esc(g.id) + '"' : '') + '>' +
          XZ.shopArtHTML(g, 'gi-art') + '</span>' +
          '<span class="gi-name">' + XZ.esc(g.name) + '</span>' +
          (have > 0 ? '<span class="gi-stock">柜内 ×' + have + '</span>' : '') +
          '<span class="gi-price">' + (g.fen > 0 ? XZ.rpFen(g.fen) : '心意') + '</span>' +
          (q ? '<span class="gi-cat">' + XZ.esc(g.cat) + '</span>' : '') +
          (String(g.id || '').indexOf('g_custom_') === 0 ? '<span class="gi-mine">我的</span>' : '') +
          (gf.batch ? '<span class="gf-pick">' + (picked ? '<i class="ck">✓</i>' : '') + '</span>' +
            '<span class="gf-qty"><span class="gf-step" data-step="-1" role="button" aria-label="少一份">−</span>' +
            '<b>' + picked + '</b>' +
            '<span class="gf-step" data-step="1" role="button" aria-label="多一份">＋</span></span>' : '') +
          '</button>';
      }).join('');
      hydrateShopImgs(box);
    }

    /* 17 类 chips 是一条横滚排：切类／重开面板后把选中那枚滚进视野
       （与周边页 #bxTags 同一条课），别让新类停在屏外让人以为没这一类。 */
    function giftCatsIntoView(p) {
      var box = p && p.querySelector('.gift-cats');
      var on = box && box.querySelector('button.on');
      if (!box || !on) return;
      var bl = on.getBoundingClientRect(), cl = box.getBoundingClientRect();
      if (bl.left < cl.left) box.scrollLeft -= (cl.left - bl.left + 6);
      else if (bl.right > cl.right) box.scrollLeft += (bl.right - cl.right + 6);
    }

    /* 分类条（2026-11-22 用户「可以折叠起来，默认最近使用的放前面，其他分类选择后打开」）：
       常驻行＝最近用过的几枚 ＋ 一枚「更多 N」（横滚单行，sticky 吸附在右端）。
       点「更多」＝**同一块面板换页**：商品格让位给一张四列目录 `.gf-catdir`，
       全 17 类一次铺开；选一类或点「收起」就回到商品格。
       ⚠ 2026-11-29 二次改：上一版展开只是把 chips 改成换行五排，确实看全了，
       但把商品格顶出屏外（用户报「展开态 5 排把商品格压到屏外」）。目录换页既不压缩
       也不需要滚——目录是暂借商品格那块地方，不是叠在它上面，`giftCatsRevealNew()`
       那套滚第一枚新柜台的补丁连同 `.is-expanded` 换行一并退场，别再挂回来。
       从目录里点了一类就把它提到队首并回到商品格——选过的类下次直接露在外面。
       这枚钮是操作不是分类，所以不挂 data-gfcat，量具与切类逻辑都靠这个区分。 */
    function giftCatChips() {
      var rec = XZ.giftRecentCats();
      var html = rec.map(function (c) {
        return '<button type="button" data-gfcat="' + XZ.esc(c) + '"' + (c === gf.cat ? ' class="on"' : '') + '>' +
          XZ.esc(XZ.GIFT_CAT_ICON[c] || '') + ' ' + XZ.esc(c) + '</button>';
      }).join('');
      var left = XZ.GIFT_CATS.length - rec.length;
      return html + '<button type="button" class="gf-more" data-act="gf-more"' +
        ' aria-expanded="' + (gf.expanded ? 'true' : 'false') + '">' +
        (gf.expanded ? '收起' : (left > 0 ? '更多 ' + left : '全部')) + '</button>';
    }
    /* 目录页：全 17 类四列铺开，常用仍在前。data-gfcat 与常驻行同一套钩子。 */
    function giftCatDir() {
      return XZ.giftCatOrder().map(function (c) {
        return '<button type="button" data-gfcat="' + XZ.esc(c) + '"' + (c === gf.cat ? ' class="on"' : '') + '>' +
          XZ.esc(XZ.GIFT_CAT_ICON[c] || '') + ' ' + XZ.esc(c) + '</button>';
      }).join('');
    }
    function shopListHTML(isStock, count) {
      if (isStock) return gfStockHTML();
      if (gf.page === 'now') return '<div class="gf-now">' + gfNowHTML() + '</div>';
      return '<div class="shop-filters">' +
        '<div class="gf-search shop-search"><span class="shop-search-ic">' + XZ.icon.search + '</span>' +
        '<input id="gfQ" class="rp-input" type="search" autocomplete="off" placeholder="搜点什么"' +
        ' value="' + XZ.esc(gf.q || '') + '" aria-label="搜索商品">' +
        '<button class="gf-clear" type="button" data-act="gf-clear" aria-label="清空搜索"' +
        (gf.q ? '' : ' hidden') + '>×</button></div>' +
        '<div class="gift-cats">' + giftCatChips() + '</div>' +
        (gf.expanded ? '<div class="gf-catdir">' + giftCatDir() + '</div>' : '') +
        gfNowTagHTML() + '</div>' +
        '<div class="gf-gridhd shop-gridhd"><div class="shop-grid-title"><b>' +
        XZ.esc(gf.q ? '搜索结果' : gf.cat) + '</b><span>' + count + ' 件</span></div>' +
        '<span class="gf-gridacts">' +
        '<button class="gf-stockbtn" type="button" data-act="gf-stock">礼物柜 <em>' + XZ.giftStockCount() + '</em></button>' +
        '<button class="gf-batchbtn' + (gf.batch ? ' on' : '') + '" type="button" data-act="gf-batch"' +
        ' title="也可以长按任意商品直接开始多选">' +
        (gf.batch ? '完成' : '批量') + '</button>' +
        '<button class="gf-mine-add" type="button" data-act="gf-mine">我的商品' +
        (XZ.myShopGoods().length ? '<em>' + XZ.myShopGoods().length + '</em>' : '') + '</button>' +
        '</span></div><div class="gift-grid"></div>' +
        (count ? '<div class="shop-grid-end">已经看到最后一件了</div>' : '');
    }
    /* 「给他看看 / 想让他买」那一行（2026-12-04，用户：「除了购买，还要可以发送到
       聊天里给联系人看，还要可以发送到聊天里申请让联系人给用户购买」）。
       放在详情正文末尾，**不并进 .gf-foot**：底部那两枚是「买」（自己留／送出去），
       这一行是「让他看／让他买」——同一排挨着放，一次误触就花错钱。
       ⚠ 面板档与整页档共用这一份：两处详情各画一遍，漏一枚就是「有的地方点不到」。 */
    function wishRowHTML(g, isFoot) {
      var nm = XZ.esc(XZ.contactName());
      return '<div class="shop-ask-row' + (isFoot ? ' is-foot' : '') + '">' +
        '<button type="button" class="shop-ask" data-act="gf-show"' +
        ' title="只发一张橱窗卡给对方看，不花钱">' +
        '<span class="sa-t">给 ' + nm + ' 看看</span>' +
        '<small class="sa-s">只发一张卡，不花钱</small></button>' +
        /* 求购只给单聊：群里「让谁买」没有唯一的人，按钮不摆（分享照旧）。 */
        (XZ.isGroup() ? '' :
          '<button type="button" class="shop-ask" data-act="gf-want"' +
          ' title="发一张心愿卡，等 TA 应下">' +
          '<span class="sa-t">让 ' + nm + ' 买给我</span>' +
          '<small class="sa-s">发一张心愿卡，等他应</small></button>') +
        '</div>' +
        /* 常驻心愿册（2026-12-24）：独立一枚小钮，不进 .shop-ask-row，
           免得挤掉「给 TA 看看 / 让 TA 买给我」那两枚的老布局与 320 宽口径。 */
        (XZ.isGroup() ? '' : (function () {
          var inList = XZ.wishListOf && XZ.wishListOf(XZ.contactId()).some(function (e) {
            return !e.doneAt && e.gid === (g.id || '') && e.name === g.name;
          });
          return '<button class="gf-wishadd" type="button" data-act="gf-wishadd"' +
            (inList ? ' disabled' : '') + '>' + (inList ? '已在心愿册里' : '＋ 放进心愿册') + '</button>';
        })());
    }
    function shopDetailHTML(g, short) {
      return '<div class="rp-body shop-detail-body"><div class="gd-view shop-detail">' +
        '<div class="gd-hero shop-detail-hero">' +
        '<div class="gd-emoji">' + XZ.shopArtHTML(g, 'gd-art') +
        (g.imgRef ? '<img class="gd-userimg" data-gfimg="' + XZ.esc(g.id) + '" alt="">' : '') + '</div>' +
        '<div class="gd-name">' + XZ.esc(g.name) + '</div>' +
        '<div class="gd-price">' + (g.fen > 0 ? XZ.rpFen(g.fen) : '心意') + '</div>' +
        '<span class="shop-detail-cat">' + XZ.esc(g.cat || '日常') + '</span></div>' +
        '<div class="shop-detail-main"><section class="shop-detail-section">' +
        '<h2>本来想跟你说</h2><p class="gd-say">' + XZ.esc(g.wish || '一份心意') + '</p></section>' +
        '<label class="gd-field"><span class="rp-sec-t">写给 ' + XZ.esc(XZ.contactName()) + ' 的话</span>' +
        '<input class="rp-input" id="gfWish" type="text" maxlength="20" placeholder="留空就送上面那句"></label>' +
        (short ? '<p class="wm-warn">余额不够，差额会记在账上，这件照送。</p>' : '') +
        '</div></div></div>' +
        /* 这两枚钉在正文外面（.rp-body 与底栏之间）：不跟着详情滚，
           打开就看得到——用户圈图「必须往下滑到底才能看到」就是写在正文末尾造成的。 */
        wishRowHTML(g, true) +
        '<div class="gf-foot shop-detail-foot"><div class="shop-foot-meta"><span>这一件</span>' +
        '<small>余额 ' + XZ.rpFen(XZ.rpWallet(XZ.contactId()).my) + '</small></div>' +
        '<div class="gf-foot-two">' +
        '<button class="pbtn ghost" type="button" data-act="gf-keep" title="买下来放进礼物柜，不送给谁">自己留着</button>' +
        '<button class="pbtn" type="button" data-act="gf-send">送给 ' + XZ.esc(XZ.contactName()) + '</button></div></div>';
    }

    /* ---------- 批量托盘（2026-11-29） ----------
       .gf-batchbar 是 .rp-body 的兄弟，跟 .gf-foot 同一个槽位——不占滚动区、
       不会把商品格顶出屏外。买入与买入并送出并列，余额不够只提示照旧可透支。 */
    function paintGfBar() {
      var p = panel;
      var bar = p && p.querySelector('.gf-batchbar');
      if (!bar) return;
      var lines = gfPickLines(), n = gfPickCount(), total = gfLinesFen(lines);
      var isStock = gf.page === 'stock';
      var short = XZ.rpWallet(XZ.contactId()).my < total;
      bar.innerHTML =
        '<span class="gf-barsum">已选 <b>' + n + '</b> 件' +
        (isStock ? '' : ' · 合计 ' + XZ.rpFen(total)) + '</span>' +
        (short && !isStock ? '<p class="wm-warn">余额不够，差额会记在账上。</p>' : '') +
        '<span class="gf-baracts">' +
        '<button type="button" data-gfbar="clear">清空</button>' +
        (isStock
          ? '<button type="button" class="pbtn" data-gfbar="stocksend"' + (n ? '' : ' disabled') + '>送出所选</button>'
          : '<button type="button" class="pbtn" data-gfbar="buy"' + (n ? '' : ' disabled') + '>买入</button>' +
            '<button type="button" class="pbtn" data-gfbar="send"' + (n ? '' : ' disabled') + '>买入并送出</button>') +
        '</span>';
      bar.querySelectorAll('[data-gfbar]').forEach(function (b) {
        b.addEventListener('click', function () {
          var a = b.getAttribute('data-gfbar');
          if (a === 'clear') { gf.pick = {}; paintGiftGrid(); paintGfBar(); return; }
          if (a === 'buy') return buyGf(false);
          if (a === 'send') return buyGf(true);
          if (a === 'stocksend') return sendFromStock();
        });
      });
    }
    /* 礼物柜页：同一块面板换页，跟 v187 分类目录一个手法。 */
    function gfStockHTML() {
      var lines = XZ.giftStockLines(), n = XZ.giftStockCount();
      var rows = lines.length ? lines.map(function (ln) {
        return '<div class="gf-stockrow" data-gfid="' + XZ.esc(ln.g.id) + '">' +
          '<span class="gs-emoji">' + XZ.shopArtHTML(ln.g, 'gs-art') +
          (ln.g.imgRef ? '<img class="gs-userimg" data-gfimg="' + XZ.esc(ln.g.id) + '" alt="">' : '') + '</span>' +
          '<span class="gs-name">' + XZ.esc(ln.g.name) + '</span>' +
          '<span class="gf-qty"><span class="gf-step" data-stockstep="-1" role="button" aria-label="少一份">−</span>' +
          '<b>' + ln.qty + '</b>' +
          '<span class="gf-step" data-stockstep="1" role="button" aria-label="多一份">＋</span></span>' +
          '<span class="gs-price">' + XZ.rpFen((ln.g.fen || 0) * ln.qty) + '</span>' +
          '</div>';
      }).join('') : '<p class="gf-none">礼物柜还是空的，去商场买几件。</p>';
      return '<div class="gf-stockhd">买进来的都在这里：挑几件一起送，或者自己留着。</div>' +
        '<label class="gf-wishline">写一句一起送' +
        '<input id="gbWish" maxlength="40" placeholder="一起送给你" value="' + XZ.esc(gf.wish || '') + '"></label>' +
        '<div class="gf-stock">' + rows + '</div>' +
        (lines.length ? '<p class="gf-stockn">柜里共 ' + n + ' 件</p>' : '');
    }
    /* 礼物柜里点 −／＋：只改本次挑选份数（不直接改库存，送出时一次扣）。 */
    function gfStockClick(e) {
      var row = e.target && e.target.closest ? e.target.closest('.gf-stockrow') : null;
      if (!row) return;
      var id = row.getAttribute('data-gfid');
      if (!giftById.get(id)) return;
      var st = e.target.closest('[data-stockstep]');
      var have = XZ.giftStock()[id] || 0;
      var cur = gf.pick[id] || 0;
      var next = st ? cur + Number(st.getAttribute('data-stockstep')) : cur + 1;
      if (!isFinite(next) || next < 1) delete gf.pick[id];
      else gf.pick[id] = Math.min(have, Math.min(99, next));
      paintGift();
    }
    function gfBoxWish(lines) {
      return (gf.wish || '').trim() || (lines && lines[0] && lines[0].g.wish) || '一起送给你';
    }
    /* 买入 / 买入并送出：一次算总价、一次扣余额（跟外卖 placeTakeout 同口径）。 */
    function buyGf(sendNow) {
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      if (XZ.careGuard && !XZ.careGuard('shop')) return;
      var lines = gfPickLines(), n = gfPickCount();
      if (!n) { XZ.toast('先点几件，再买入。'); return; }
      var total = gfLinesFen(lines);
      XZ.rpWalletAdd('my', -total, XZ.contactId());
      if (sendNow) sendGiftBox(lines, gfBoxWish(lines));
      else {
        XZ.giftStockAdd(lines);
        XZ.toast('买入 ' + n + ' 件，放进礼物柜。');
        if (!opts.page) close();
      }
      gf.pick = {}; gf.batch = false; gf.wish = '';
      if (opts.page && !sendNow) { paintGift(); if (opts.refreshContext) opts.refreshContext(); }
      XZ.touch();
    }
    function sendFromStock() {
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      if (XZ.careGuard && !XZ.careGuard('shop')) return;
      var taken = XZ.giftStockTake(gfPickLines());
      if (!taken.length) { XZ.toast('先挑几件，再送。'); return; }
      sendGiftBox(taken, gfBoxWish(taken));
      gf.pick = {}; gf.page = 'list'; gf.batch = false; gf.wish = '';
    }
    /* 一张礼盒卡：每行一件（同款已合并数量），每行各落一笔记账拿 lid。 */
    function sendGiftBox(lines, wish) {
      if (XZ.featGuard && !XZ.featGuard('gift')) return null;
      if (XZ.careGuard && !XZ.careGuard('send')) return null;
      if (XZ.careGuard && !XZ.careGuard('shop')) return null;
      if (!lines || !lines.length) return null;
      var cid = XZ.contactId(), items = [], total = 0;
      lines.forEach(function (ln) {
        var g = ln.g, q = Math.max(1, Math.floor(ln.qty || 1)), fen = (g.fen || 0) * q;
        var e = XZ.giftAdd(cid, 'out', g.name + ' ×' + q, g.emoji, wish, fen);
        items.push({ id: g.id, cat: g.cat || '', imgRef: g.imgRef || '', lid: e.id,
          name: g.name, emoji: g.emoji, fen: g.fen || 0, wish: wish, qty: q });
        total += fen;
      });
      var m = XZ.push('me', wish, { kind: 'giftbox', giftbox: {
        items: items, fen: total, wish: wish, ts: Date.now(), status: 'pending', reps: []
      } }, cid);
      close();
      XZ.touch();
      setTimeout(function () { XZ.giftRespond(cid, m.id); }, 3000 + Math.floor(Math.random() * 5000));
      XZ.toast(opts.page ? '这一盒送出去了，回到聊天看卡片' : '礼物已送出');
      return m;
    }

    /* 常驻心愿册（2026-12-24）：商场里单独一层，不挤商品网格与现有分类断言。
       在商品详情「＋ 放进心愿册」，在这里看与撤；TA 按概率从册子里悄悄买下。 */
    function openWishList() {
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      var cid = XZ.contactId(), p = panel;
      var arr = XZ.wishListOf ? XZ.wishListOf(cid) : [];
      var open = arr.filter(function (e) { return !e.doneAt; });
      var done = arr.filter(function (e) { return e.doneAt; });
      var rows = open.map(function (e) {
        return '<div class="gf-wrow" data-wl="' + XZ.esc(e.id) + '">' +
          '<span class="gf-wemo" aria-hidden="true">' + XZ.esc(e.emoji) + '</span>' +
          '<span class="gf-wmain"><b>' + XZ.esc(e.name) + '</b>' +
          '<small>' + (e.fen > 0 ? XZ.rpFen(e.fen) : '心意') + (e.cat ? ' · ' + XZ.esc(e.cat) : '') + '</small></span>' +
          '<button class="gf-wdel" type="button" data-wldel="' + XZ.esc(e.id) + '" aria-label="从心愿册拿掉">×</button></div>';
      }).join('');
      var doneHTML = done.length
        ? '<div class="gf-wdone">TA 已经悄悄买下：' + done.slice(0, 6).map(function (e) {
          return XZ.esc(e.name);
        }).join('、') + '</div>' : '';
      p.innerHTML = headerHTML('心愿册', 'gf-wlback', '‹ 回商场') +
        '<div class="rp-body gf-wishlist">' +
        '<p class="gf-wintro">写下想收到的东西，' + XZ.esc(XZ.taWord()) + ' 会记着，哪天悄悄买下。</p>' +
        (rows || '<p class="gf-wempty">还没有写下想收到的东西。逛商场时点「＋ 放进心愿册」。</p>') +
        doneHTML + '</div>';
      var backBtn = p.querySelector('[data-act="gf-wlback"]');
      if (backBtn) backBtn.addEventListener('click', function () { paintGift(); });
      var closeBtn = p.querySelector('[data-act="gf-close"]');
      if (closeBtn) closeBtn.addEventListener('click', close);
      p.querySelectorAll('[data-wldel]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (XZ.wishListDel && XZ.wishListDel(cid, b.getAttribute('data-wldel'))) openWishList();
        });
      });
    }

    function paintGift() {
      var p = panel;
      if (!p) return;
      /* 面板重画后旧格子的按住状态一律作废（否则计时器会对着已摘掉的节点说话） */
      gfHoldStop();
      /* 面板重画＝目录可能变了（刚加/改/删过自己的件）；这里重建一次索引，
         之后敲字筛选与点件都不再碰 XZ.allGifts()。 */
      if (gfQTimer) { clearTimeout(gfQTimer); gfQTimer = null; }
      giftCatalog();
      var isStock = gf.page === 'stock';
      var isNow = gf.page === 'now';
      p.classList.toggle('gf-dir-open', !!gf.expanded && !isStock && !isNow);
      p.classList.toggle('gf-stock-open', isStock);
      p.classList.toggle('gf-now-open', isNow);
      /* 2026-11-29：价位行与余额行已删；「礼物柜」「批量」收进 gridhd 那一行，
         批量托盘做 .rp-body 的兄弟，不把商品格顶出屏外。 */
      var bodyHTML = opts.page ? shopListHTML(isStock, giftHits().length) : (isStock ? gfStockHTML() :
        isNow ? '<div class="gf-now">' + gfNowHTML() + '</div>' :
        '<div class="gf-search"><input id="gfQ" class="rp-input" type="search" autocomplete="off"' +
        ' placeholder="搜点什么" value="' + XZ.esc(gf.q || '') + '">' +
        '<div class="gf-qhint">比如 围巾、热汤、香包</div></div>' +
        '<div class="gift-cats">' + giftCatChips() + '</div>' +
        (gf.expanded ? '<div class="gf-catdir">' + giftCatDir() + '</div>' : '') +
        gfNowTagHTML() +
        '<div class="gf-gridhd">' +
        '<button class="gf-stockbtn" type="button" data-act="gf-stock">礼物柜 <em>' +
        XZ.giftStockCount() + '</em></button>' +
        '<span class="gf-gridacts">' +
        '<button class="gf-batchbtn' + (gf.batch ? ' on' : '') + '" type="button" data-act="gf-batch"' +
        ' title="也可以长按任意商品直接开始多选">' +
        (gf.batch ? '退出批量' : '批量') + '</button>' +
        '<button class="gf-mine-add" type="button" data-act="gf-mine">＋ 加一件我的商品' +
        (XZ.myShopGoods().length ? '<em>已加 ' + XZ.myShopGoods().length + ' 件</em>' : '') +
        '</button></span></div>' +
        '<div class="gift-grid"></div>');
      if (gf.page !== 'stock' && gf.page !== 'now') gf.page = 'list';
      p.innerHTML =
        headerHTML(isStock ? '我的礼物柜' : (isNow ? '现在正合适' : '商场 · ' + XZ.contactName()),
          (isStock || isNow) ? 'gf-back' : '', '‹ 商场') +
        '<div class="rp-body' + (opts.page ? (isStock ? ' shop-stock-body' : ' shop-list-body') : '') + '">' + bodyHTML + '</div>' +
        ((isStock || gf.batch) ? '<div class="gf-batchbar"></div>' : '');

      gfGrid = p.querySelector('.gift-grid');
      /* 一格一监听器会随每次筛选重建而堆积；挂在容器上一次就好。 */
      if (gfGrid) {
        gfGrid.addEventListener('click', giftGridClick);
        gfGrid.addEventListener('pointerdown', gfHoldStart);
        /* 桌面右键／触屏长按弹出的系统菜单：在格子上就地换成「进批量并挑上这件」 */
        gfGrid.addEventListener('contextmenu', function (e) {
          var el = e.target && e.target.closest ? e.target.closest('.gift-item') : null;
          if (!el) return;
          e.preventDefault();
          gfBatchStartWith(el);
        });
      }
      paintGiftGrid();
      giftCatsIntoView(p);
      wireNow(p);

      var closeBtn = p.querySelector('[data-act="gf-close"]');
      if (closeBtn) closeBtn.addEventListener('click', close);
      wireGiftPage(p);
      /* 现在正合适：清单里那枚 tag 只开这一屏，抽不抽由屏里两枚模式钮说了算。 */
      var nowBtn = p.querySelector('[data-act="gf-now"]');
      if (nowBtn) nowBtn.addEventListener('click', openNow);
      var wlBtn = p.querySelector('[data-act="gf-wishlist"]');
      if (wlBtn) wlBtn.addEventListener('click', openWishList);
      /* 我的商品：同一块面板换页，不摞第二层（用户退回过两层弹层） */
      var mineBtn = p.querySelector('[data-act="gf-mine"]');
      if (mineBtn) mineBtn.addEventListener('click', openMyGoods);
      /* 批量购入（2026-11-29）：礼物柜／批量模式／回商场都是同一块面板换页。 */
      var stockBtn = p.querySelector('[data-act="gf-stock"]');
      if (stockBtn) stockBtn.addEventListener('click', function () {
        gf.page = 'stock'; gf.expanded = false; gf.batch = false; gf.pick = {};
        paintGift();
      });
      var backBtn = p.querySelector('[data-act="gf-back"]');
      if (backBtn) backBtn.addEventListener('click', function () {
        if (gfNowTimer) { clearTimeout(gfNowTimer); gfNowTimer = 0; }
        gfNowBusy = false; gfNowRefuse = false;
        gf.page = 'list'; gf.pick = {};
        paintGift();
      });
      var batchBtn = p.querySelector('[data-act="gf-batch"]');
      if (batchBtn) batchBtn.addEventListener('click', function () {
        gf.batch = !gf.batch; gf.pick = {}; gf.id = null;
        paintGift();
      });
      var wishEl = p.querySelector('#gbWish');
      if (wishEl) wishEl.addEventListener('input', function () { gf.wish = wishEl.value || ''; });
      var stockBox = p.querySelector('.gf-stock');
      if (stockBox) { stockBox.addEventListener('click', gfStockClick); hydrateShopImgs(stockBox); }
      paintGfBar();
      /* 展开／收起分类条：整块重画（目录页换进／换出），此时搜索框必是空的，不会丢焦点。 */
      var moreBtn = p.querySelector('[data-act="gf-more"]');
      if (moreBtn) moreBtn.addEventListener('click', function () {
        gf.expanded = !gf.expanded;
        paintGift();
      });
      /* 搜索：只重画格子，保留输入焦点；有词时跨类找，结果带一枚类名小标。
         120ms 去抖：输入法连拼一个词会连派好几次 input，没必要每次都整批换格子。 */
      var qi = p.querySelector('#gfQ');
      if (qi) {
        var qClear = p.querySelector('[data-act="gf-clear"]');
        function syncQClear() { if (qClear) qClear.hidden = !qi.value; }
        syncQClear();
        /* 2026-11-29 全站查同类：120ms 后整批换格子（高度会变），包 keepCaret；
           组词收尾再补一次。独立页在去抖期显示骨架，反馈「正在找」。 */
        function onGfQ(e) {
          var composing = !!(e && e.isComposing);
          var run = function () {
            gf.q = qi.value || '';
            syncQClear();
            if (gfQTimer) clearTimeout(gfQTimer);
            if (opts.page && gfGrid) { gfGrid.classList.add('is-loading'); gfGrid.setAttribute('aria-busy', 'true'); }
            gfQTimer = setTimeout(function () { gfQTimer = null; paintGiftGrid(); }, 120);
          };
          if (XZ.keepCaret) XZ.keepCaret(qi, run, composing);
          else if (!composing) run();
        }
        qi.addEventListener('input', onGfQ);
        qi.addEventListener('compositionend', function () { onGfQ(null); });
        if (qClear) qClear.addEventListener('click', function () {
          gf.q = ''; qi.value = ''; syncQClear(); qi.focus(); paintGiftGrid();
        });
      }
      p.querySelectorAll('[data-gfcat]').forEach(function (b) {
        b.addEventListener('click', function () {
          gf.cat = b.dataset.gfcat || XZ.GIFT_CATS[0];
          XZ.giftCatUse(gf.cat);   /* 选过的类提到队首、落盘；下次打开就露在外面 */
          gf.expanded = false;     /* 从「更多」里选完自动收回折叠 */
          /* 点分类＝回「按类挑」，清掉搜索词，别让搜索结果盖着新类 */
          gf.q = '';
          if (qi) qi.value = '';
          /* 只换类不动选中件：类里没有它就把选中清了，别留一个看不见的选中 */
          var still = giftAll.some(function (g) { return g.id === gf.id && g.cat === gf.cat; });
          if (!still) gf.id = null;
          /* 常用顺序与折叠态都变了，必须整块重绘 chips（不是只刷格子） */
          paintGift();
        });
      });
      /* 冷却到点自刷（2026-12-08）：只有「现在正合适」这一屏需要；离开这一屏、
         收起面板钟自己收（alive 判），到点重画一次把两枚模式钮长出来。 */
      if (gfCoolStop) { gfCoolStop(); gfCoolStop = null; }
      if (isNow && XZ.coolClock && nowCoolLeft() > 0) {
        gfCoolStop = XZ.coolClock({
          alive: function () { return !!panel && panel.isConnected && !panel.hidden && gf.page === 'now'; },
          left: nowCoolLeft,
          foot: function () { return panel && panel.querySelector('.gf-now-foot span'); },
          say: nowCoolSay,
          onZero: paintGift
        });
      }
    }

    /* ---------- 我加的商品（2026-11-24，照 mochi 心意集市「上传我的商品」） ----------
       跟「我的」书同一条规矩：用户亲手添的，单独一本账（XZ.myShopGoods），
       出厂货 XZ.GIFTS 一个字不改。清单／我的商品／表单／详情都是 #giftPanel
       这一块面板里换页——用户退回过「两层弹层摞着」，别再开 sheet。
       图先压到 480 再进 IDB，主档只留 idb: 钥匙（仓规：字节不进 localStorage）。 */

    /* 用户上传图覆盖默认插画；读不出来仍保留默认图或 emoji。 */
    function hydrateShopImgs(scope) {
      if (!scope || !scope.querySelectorAll) return;
      var nodes = scope.querySelectorAll('[data-gfimg]');
      if (!nodes.length) return;
      var goods = XZ.allGifts();
      nodes.forEach(function (el) {
        var id = el.getAttribute('data-gfimg');
        var g = null;
        goods.forEach(function (x) { if (x.id === id) g = x; });
        if (!g || !g.imgRef) return;
        XZ.shopImgSrc(g.imgRef).then(function (src) {
          if (!src || !el.isConnected) return;
          var overlay = el.tagName === 'IMG';
          var host = overlay ? el.parentNode : el;
          var img = overlay ? el : document.createElement('img');
          img.alt = '';
          img.loading = 'lazy';
          img.decoding = 'async';
          if (XZ.media && XZ.media.armImg) XZ.media.armImg(img);
          img.addEventListener('load', function () {
            if (!host.isConnected) return;
            host.classList.add('has-img');
            img.classList.add('arrive');
          }, { once: true });
          img.addEventListener('error', function () {
            img.remove();
            host.classList.remove('has-img');
          }, { once: true });
          if (!overlay && (host.classList.contains('gi-emoji') || host.classList.contains('gm-thumb'))) {
            host.innerHTML = '';
            host.appendChild(img);
          } else host.appendChild(img);
          img.src = src;
        });
      });
    }

    /* 我的商品：列表＋导出/导入，底部钉「添加一件」。
       每件都能改能删；删自己的件只动这本账，历史礼物卡不受影响。 */
    function openMyGoods() {
      var p = panel;
      if (!p) return;
      gf.page = 'mine';
      var mine = XZ.myShopGoods();
      var listHtml = mine.length
        ? '<div class="gm-list">' + mine.map(function (g) {
            return '<div class="gm-item" data-gmid="' + XZ.esc(g.id) + '">' +
              '<span class="gm-thumb">' + XZ.shopArtHTML(g, 'gm-art') +
              (g.imgRef ? '<img class="gm-userimg" data-gfimg="' + XZ.esc(g.id) + '" alt="">' : '') + '</span>' +
              '<span class="gm-info"><b>' + XZ.esc(g.name) + '</b><small>' +
              XZ.esc(g.cat) + ' · ' + (g.fen > 0 ? XZ.rpFen(g.fen) : '心意') + '</small></span>' +
              '<button class="gm-edit" type="button" data-gm-edit="' + XZ.esc(g.id) + '">改</button>' +
              '<button class="gm-del" type="button" data-gm-del="' + XZ.esc(g.id) + '">删</button>' +
              '</div>';
          }).join('') + '</div>'
        : '<p class="gm-empty">还没添过自己的东西。<br>把想送的那件放进来，挑的时候就能选它。</p>';
      p.innerHTML =
        headerHTML('我的商品', 'gm-back', '‹ 回商场') +
        '<div class="rp-body"><div class="gm-view">' + listHtml +
        '<div class="gm-data">' +
        '<button type="button" data-act="gm-export">导出我的商品</button>' +
        '<button type="button" data-act="gm-import">导入商品</button>' +
        '<input type="file" id="gmImportFile" accept="application/json,.json" hidden>' +
        '</div></div></div>' +
        '<div class="gf-foot"><button class="pbtn wide" type="button" data-act="gm-add">＋ 添加一件</button></div>';
      p.querySelector('[data-act="gm-back"]').addEventListener('click', function () { gf.page = 'list'; paintGift(); });
      var closeBtn = p.querySelector('[data-act="gf-close"]');
      if (closeBtn) closeBtn.addEventListener('click', close);
      wireGiftPage(p);
      p.querySelector('[data-act="gm-add"]').addEventListener('click', function () { openGoodForm(''); });
      p.querySelectorAll('[data-gm-edit]').forEach(function (b) {
        b.addEventListener('click', function () { openGoodForm(b.getAttribute('data-gm-edit')); });
      });
      p.querySelectorAll('[data-gm-del]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-gm-del');
          var hit = null;
          XZ.myShopGoods().forEach(function (g) { if (g.id === id) hit = g; });
          if (!hit) return;
          XZ.confirm({
            title: '删掉「' + hit.name + '」？',
            body: '只从商场里撤掉这一件，已经送出去的礼物卡不受影响。',
            okText: '删掉', danger: true
          }).then(function (yes) {
            if (!yes) return;
            XZ.myShopGoodsRemove(id);
            XZ.toast('撤掉了。');
            openMyGoods();
          });
        });
      });
      p.querySelector('[data-act="gm-export"]').addEventListener('click', exportMyGoods);
      p.querySelector('[data-act="gm-import"]').addEventListener('click', function () {
        var f = p.querySelector('#gmImportFile');
        if (f) f.click();
      });
      var imp = p.querySelector('#gmImportFile');
      if (imp) imp.addEventListener('change', function () {
        var f = imp.files && imp.files[0];
        imp.value = '';
        if (!f) return;
        (XZ.readTextFile ? XZ.readTextFile(f) : new Promise(function (res, rej) {
          var fr = new FileReader();
          fr.onload = function () { res(String(fr.result || '')); };
          fr.onerror = function () { rej(fr.error || new Error('read')); };
          fr.readAsText(f, 'utf-8');
        })).then(function (raw) { importMyGoods(String(raw || '')); })
          .catch(function () { XZ.toast('文件没读出来，再选一次'); });
      });
      hydrateShopImgs(p);
    }

    /* 添加/编辑表单：同一块面板第三页。价格填「元」，落账换算成分（跟余额一本账）。 */
    var gmDraft = null;
    function openGoodForm(id) {
      var p = panel;
      if (!p) return;
      gf.page = 'form'; gf.formId = id || '';
      var edit = null;
      XZ.myShopGoods().forEach(function (g) { if (g.id === id) edit = g; });
      var draft = gf.formDraft && gf.formDraft.id === (id || '') ? gf.formDraft : null;
      gmDraft = { id: edit ? edit.id : '', img: draft ? draft.img : '', clear: draft ? !!draft.clear : false };
      var cats = XZ.GIFT_CATS.map(function (c) {
        return '<option value="' + XZ.esc(c) + '"' + (c === (edit ? edit.cat : XZ.GIFT_CATS[0]) ? ' selected' : '') + '>' + XZ.esc(c) + '</option>';
      }).join('');
      p.innerHTML =
        headerHTML(edit ? '改这一件' : '添一件', 'gform-back', '‹ 回我的商品') +
        '<div class="rp-body"><div class="gm-form">' +
        '<label class="gm-field"><span>图片（可选，不传就用 emoji）</span>' +
        '<span class="gm-img-row" id="gmImgRow"></span>' +
        '<input type="file" id="gmImgFile" accept="image/*" hidden></label>' +
        '<div class="gm-tpls"><span>起个头</span>' +
        '<button class="pbtn ghost" type="button" data-gm-tpl="wash">免洗一次碗</button>' +
        '<button class="pbtn ghost" type="button" data-gm-tpl="song">今晚你点歌</button>' +
        '<button class="pbtn ghost" type="button" data-gm-tpl="late">迟到免罚券</button>' +
        '</div>' +
        '<label class="gm-field"><span>名字</span><input class="rp-input" id="gmName" type="text" maxlength="20"' +
        ' placeholder="想送的那件东西" value="' + XZ.esc(edit ? edit.name : '') + '"></label>' +
        '<label class="gm-field"><span>emoji</span><input class="rp-input" id="gmEmoji" type="text" maxlength="8"' +
        ' placeholder="🎁" value="' + XZ.esc(edit ? edit.emoji : '') + '"></label>' +
        '<label class="gm-field"><span>价格（元，填 0 就是只表心意）</span>' +
        '<input class="rp-input" id="gmFen" type="number" min="0" step="0.01" inputmode="decimal" data-xz-blank-ok' +
        ' value="' + (edit ? XZ.rpFixed(edit.fen) : '') + '" placeholder="0.00"></label>' +
        '<label class="gm-field"><span>放在哪一柜</span><select class="rp-input" id="gmCat">' + cats + '</select></label>' +
        '<label class="gm-field"><span>本来想跟 TA 说</span>' +
        '<input class="rp-input" id="gmWish" type="text" maxlength="60" placeholder="送给你"' +
        ' value="' + XZ.esc(edit ? edit.wish : '') + '"></label>' +
        '</div></div>' +
        '<div class="gf-foot"><button class="pbtn wide" type="button" data-act="gform-save">保存</button></div>';
      if (draft) {
        p.querySelector('#gmName').value = draft.name || '';
        p.querySelector('#gmEmoji').value = draft.emoji || '';
        p.querySelector('#gmFen').value = draft.fen || '';
        p.querySelector('#gmCat').value = draft.cat || XZ.GIFT_CATS[0];
        p.querySelector('#gmWish').value = draft.wish || '';
      }

      var imgFile = p.querySelector('#gmImgFile');
      function paintImgRow() {
        var row = p.querySelector('#gmImgRow');
        if (!row) return;
        var has = !!(gmDraft && gmDraft.img) || !!(edit && edit.imgRef && !gmDraft.clear);
        row.innerHTML = '<span class="gm-img-prev' + (gmDraft && gmDraft.img ? ' has' : '') + '">' +
          (gmDraft && gmDraft.img ? '<img src="' + XZ.esc(gmDraft.img) + '" alt="">' : '🖼️') + '</span>' +
          '<button class="pbtn ghost" type="button" data-act="gm-pick">' + (has ? '换一张' : '选一张') + '</button>' +
          (has ? '<button class="pbtn ghost" type="button" data-act="gm-clearimg">清除</button>' : '');
        var pick = row.querySelector('[data-act="gm-pick"]');
        if (pick) pick.addEventListener('click', function () { if (imgFile) imgFile.click(); });
        var clr = row.querySelector('[data-act="gm-clearimg"]');
        if (clr) clr.addEventListener('click', function () {
          gmDraft.img = ''; gmDraft.clear = true; paintImgRow();
        });
      }
      paintImgRow();
      /* 2026-12-04：三枚梗模板只预填名字/emoji/价格，不动分类与留言，也不叠新页。
         走同一块表，保存仍是我加的那本账；名字撞了照旧提示改名字。 */
      var gmTpls = {
        wash: { name: '免洗一次碗', emoji: '🍽️', fen: 0 },
        song: { name: '今晚你点歌', emoji: '🎤', fen: 0 },
        late: { name: '迟到免罚券', emoji: '⏳', fen: 0 }
      };
      Array.prototype.forEach.call(p.querySelectorAll('[data-gm-tpl]'), function (btn) {
        btn.addEventListener('click', function () {
          var t = gmTpls[btn.getAttribute('data-gm-tpl')];
          if (!t) return;
          p.querySelector('#gmName').value = t.name;
          p.querySelector('#gmEmoji').value = t.emoji;
          p.querySelector('#gmFen').value = XZ.rpFixed(t.fen);
          XZ.toast('起好头了，改成你自己的话');
        });
      });
      /* 编辑时把已存的图读出来当预览；用户要是抢先保存也没事，下面会保留旧钥匙。 */
      if (edit && edit.imgRef) XZ.shopImgGet(edit.imgRef).then(function (src) {
        if (src && gmDraft && gmDraft.id === edit.id && !gmDraft.clear) { gmDraft.img = src; paintImgRow(); }
      });
      if (imgFile) imgFile.addEventListener('change', function () {
        var f = imgFile.files && imgFile.files[0];
        imgFile.value = '';
        if (!f) return;
        if (!/^image\//.test(f.type || '')) { XZ.toast('选一张图片'); return; }
        XZ.readImageScaled(f, 480, function (src) {
          gmDraft.img = src; gmDraft.clear = false; paintImgRow();
        }, function () { XZ.toast('这张图读不出来，换一张试试'); });
      });
      p.querySelector('[data-act="gform-back"]').addEventListener('click', openMyGoods);
      var closeBtn = p.querySelector('[data-act="gf-close"]');
      if (closeBtn) closeBtn.addEventListener('click', close);
      wireGiftPage(p);
      p.querySelector('[data-act="gform-save"]').addEventListener('click', function () {
        var name = (p.querySelector('#gmName').value || '').trim();
        if (!name) { XZ.toast('先填个名字'); return; }
        var emoji = (p.querySelector('#gmEmoji').value || '').trim() || '🎁';
        var yuan = parseFloat(p.querySelector('#gmFen').value) || 0;
        var fen = Math.max(0, Math.min(99999999, Math.round(yuan * 100)));
        var cat = p.querySelector('#gmCat').value || XZ.GIFT_CATS[0];
        var wish = (p.querySelector('#gmWish').value || '').trim() || '送给你';
        var id = gmDraft.id || ('g_custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
        function done(ref) {
          var one = XZ.myShopGoodsUpsert({ id: id, name: name, emoji: emoji, fen: fen, cat: cat, wish: wish, imgRef: ref });
          if (!one) { XZ.toast('这件没存下来，看看名字'); return; }
          XZ.toast(edit ? '改好了' : '添好了，去格子里挑它');
          openMyGoods();
        }
        if (gmDraft.img) XZ.shopImgPut(id, gmDraft.img).then(done, function () { done(''); });
        else {
          if (gmDraft.clear && edit && edit.imgRef) XZ.shopImgDel(edit.imgRef);
          done(edit && edit.imgRef && !gmDraft.clear ? edit.imgRef : '');
        }
      });
    }

    /* 导出/导入：只装我加的这些（出厂货不用导），图随包走，换台设备也能还原。
       同名的（名字+价格+分类一样）导入时跳过，不会翻倍。 */
    function exportMyGoods() {
      var goods = XZ.myShopGoods();
      if (!goods.length) { XZ.toast('还没有自己的商品，先添一件'); return; }
      Promise.all(goods.map(function (g) {
        var row = { id: g.id, name: g.name, emoji: g.emoji, fen: g.fen, cat: g.cat, wish: g.wish, img: '' };
        if (!g.imgRef) return Promise.resolve(row);
        return XZ.shopImgGet(g.imgRef).then(function (src) {
          row.img = src || '';
          return row;
        });
      })).then(function (rows) {
        var json = JSON.stringify({ app: 'xuzika-shop-goods', version: 1, goods: rows }, null, 2);
        var d = new Date();
        var day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        XZ.download('序字卡-我的商品-' + day + '.json', json, 'application/json');
        XZ.toast('导出了 ' + rows.length + ' 件（含图片）。');
      });
    }
    function importMyGoods(text) {
      var data = null;
      try { data = JSON.parse(text || 'null'); } catch (e) {}
      var raw = data && Array.isArray(data.goods) ? data.goods : (Array.isArray(data) ? data : null);
      if (!raw || !raw.length) { XZ.toast('这个文件里没有商品'); return; }
      var list = XZ.myShopGoods();
      var added = 0, skipped = 0, bad = 0;
      Promise.all(raw.map(function (r) {
        return new Promise(function (resolve) {
          var name = String((r && r.name) || '').trim();
          var fen = Math.round(Number(r && r.fen) || 0);
          var cat = String((r && r.cat) || '');
          if (!name || !r || typeof r !== 'object') { bad++; resolve(); return; }
          if (list.some(function (g) { return g.name === name && g.fen === fen && g.cat === cat; })) {
            skipped++; resolve(); return;
          }
          var id = 'g_custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
          function add(ref) {
            var one = XZ.shopGoodClean({
              id: id, name: name, fen: fen, cat: cat, emoji: (r.emoji || '🎁'),
              wish: r.wish || '送给你', imgRef: ref
            });
            if (!one) { bad++; resolve(); return; }
            list.unshift(one);
            added++;
            resolve();
          }
          var img = typeof r.img === 'string' && /^data:image\//i.test(r.img) ? r.img : '';
          if (img) XZ.shopImgPut(id, img).then(add, function () { add(''); });
          else add('');
        });
      })).then(function () {
        XZ.myShopGoodsSave(list);
        openMyGoods();
        XZ.toast('导入 ' + added + ' 件' + (skipped ? '，跳过 ' + skipped + ' 件已有的' : '') +
          (bad ? '，' + bad + ' 件格式不对' : ''));
      });
    }

    /* 礼物详情（2026-11-19 三改定）：不开第二层弹层——就在礼物屋面板里原地换页。
       前两版都被用户退回：full 整页版「莫名其妙变成全屏」，XZ.sheet 半屏抽屉版
       摞在清单上面「很突兀」（三层叠罗汉：聊天/清单/抽屉）。现在清单和详情
       共用 #giftPanel 一层，像表情包面板换分组一样切内容：
       抬头「‹ 回商场」返回＋商品名＋收起；体＝大 emoji/名字/价格/本来那句/留言；
       送出行钉在面板底部（.gf-foot），不跟着体滚。
       返回＝回清单（选中件还亮着），送出＝整个面板收起回聊天。 */
    function openGiftDetail(g, from) {
      var p = panel;
      if (!p) return;
      /* 余额不足先说一声，仍照送（可透支为负，与 sendGift 同一条口径）。
         借外卖结算页那枚 .wm-warn，别再长第二副提示。 */
      var short = XZ.rpWallet(XZ.contactId()).my < (g.fen || 0);
      var fromNow = from === 'now' || gf.page === 'now';
      gf.id = g.id; gf.page = 'detail'; gf.detailFrom = fromNow ? 'now' : 'list';
      p.innerHTML = headerHTML(g.name, 'gf-back', fromNow ? '‹ 回现在正合适' : '‹ 回商场') +
        (opts.page ? shopDetailHTML(g, short) :
        '<div class="rp-body"><div class="gd-view">' +
        '<div class="gd-hero">' +
        '<div class="gd-emoji"' + (g.imgRef ? ' data-gfimg="' + XZ.esc(g.id) + '"' : '') + '>' +
        XZ.shopArtHTML(g, 'gd-art') + '</div>' +
        '<div class="gd-name">' + XZ.esc(g.name) + '</div>' +
        '<div class="gd-price">' + (g.fen > 0 ? XZ.rpFen(g.fen) : '心意') + '</div>' +
        '</div>' +
        '<div class="gd-say-t">本来想跟你说</div>' +
        '<p class="gd-say">' + XZ.esc(g.wish || '一份心意') + '</p>' +
        '<label class="gd-field"><span class="rp-sec-t">写给 ' + XZ.esc(XZ.contactName()) + ' 的话</span>' +
        '<input class="rp-input" id="gfWish" type="text" maxlength="20" placeholder="留空就送上面那句"></label>' +
        (short ? '<p class="wm-warn">余额不够，差额会记在账上，这件照送。</p>' : '') +
        '</div></div>' +
        wishRowHTML(g, true) +
        '<div class="gf-foot gf-foot-two">' +
        '<button class="pbtn ghost" type="button" data-act="gf-keep" title="买下来放进礼物柜，不送给谁">自己留着</button>' +
        '<button class="pbtn" type="button" data-act="gf-send">送给 ' + XZ.esc(XZ.contactName()) + '</button></div>');
      p.querySelector('[data-act="gf-back"]').addEventListener('click', function () {
        gf.page = fromNow ? 'now' : 'list';
        paintGift();
      });
      var closeBtn = p.querySelector('[data-act="gf-close"]');
      if (closeBtn) closeBtn.addEventListener('click', close);
      wireGiftPage(p);
      p.querySelector('[data-act="gf-send"]').addEventListener('click', function () { sendGift(g, p); });
      var keepBtn = p.querySelector('[data-act="gf-keep"]');
      if (keepBtn) keepBtn.addEventListener('click', function () { keepGift(g); });
      var showBtn = p.querySelector('[data-act="gf-show"]');
      if (showBtn) showBtn.addEventListener('click', function () { shareGift(g, false, p); });
      var wantBtn = p.querySelector('[data-act="gf-want"]');
      if (wantBtn) wantBtn.addEventListener('click', function () { shareGift(g, true, p); });
      p.querySelectorAll('[data-act="gf-wishadd"]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (XZ.wishListAdd && XZ.wishListAdd(XZ.contactId(), g)) {
            XZ.toast('记在心愿册里了，TA 会慢慢想着');
            openGiftDetail(g, gf.detailFrom === 'now' ? 'now' : 'list');
          }
        });
      });
      hydrateShopImgs(p);
    }

    /* 给 TA 看看（2026-12-04）：只发一张橱窗卡——不扣钱、不进礼物柜、不动礼物册。
       留言沿用详情里那枚「写给 TA 的话」，有就带上，没有就空着。
       ⚠ 先收面板再落消息：贴底落在最终布局上（sendGift 同一条课）；
         整页档收起会走 XZ.back('home')，所以 cid 与留言都得在 close 之前抓稳。 */
    function shareGift(g, ask, bd) {
      if (!g) return;
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      if (XZ.careGuard && !XZ.careGuard('shop')) return;
      var cid = XZ.contactId();
      /* 求购一天三次、隔一小时：不是怕 TA 烦，是怕余额被刷成负几十万。
         超了不藏钮，点了一句话说明（与限额同一条口径）。 */
      if (ask) {
        if (!XZ.wishAskLeft(cid)) { XZ.toast('今天已经问过 ' + XZ.WISH_ASK_DAILY + ' 次了，明天再问吧'); return; }
        var wait = XZ.wishAskWait(cid);
        if (wait) { XZ.toast('刚问过，过 ' + Math.max(1, Math.ceil(wait / 60000)) + ' 分钟再问'); return; }
      }
      var wishIn = bd && bd.querySelector ? bd.querySelector('#gfWish') : panel.querySelector('#gfWish');
      var note = ((wishIn && wishIn.value) || '').trim();
      close();
      var m = XZ.wishSend(cid, {
        domain: 'shop', items: [XZ.wishGoodItem(g, 1)], ask: ask ? 1 : 0, note: note
      });
      if (!m) { XZ.toast('没发出去，再试一次'); return; }
      if (ask) XZ.wishAskUse(cid);
      XZ.toast(ask ? '发过去了，等 ' + XZ.taWord() + ' 回' : '发过去了，' + XZ.taWord() + ' 能看到这张橱窗');
    }

    /* 自己留着（2026-12-01 用户「商场只能给联系人买，无法给自己买」）：
       买下来放进礼物柜，不落聊天、不惊动 TA。走的就是批量「买入」那条路
       （XZ.rpWalletAdd('my', -fen, cid) → XZ.giftStockAdd），只是单件不用先进批量。
       以后想送出去，从礼物柜挑这件照旧能送。 */
    function keepGift(g) {
      if (!g) return;
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      var cid = XZ.contactId(), fen = g.fen || 0;
      XZ.rpWalletAdd('my', -fen, cid);
      XZ.giftStockAdd([{ g: g, qty: 1 }]);
      XZ.touch();
      XZ.toast(fen > 0 ? '买下了，放进了礼物柜' : '收下了，放进了礼物柜');
      gf.pick = {}; gf.batch = false;
      if (opts.page) {
        gf.page = 'list';
        paintGift();
        /* 页面档的余额写在纸卡上（面板外面），买完当场改，别等人重进页面 */
        if (opts.refreshContext) opts.refreshContext();
      }
      else close();
    }

    /* 送出：留言来自详情页的 #gfWish（不是清单面板）。仍认旧调用（无 bd）＝用默认那句。 */
    function sendGift(g, bd) {
      if (XZ.featGuard && !XZ.featGuard('gift')) return;
      if (XZ.careGuard && !XZ.careGuard('send')) return;
      if (XZ.careGuard && !XZ.careGuard('shop')) return;
      if (!g && bd === undefined) {
        /* 老签名 sendGift()：从清单选中件兜底（兼容任何外部直接调用） */
        XZ.allGifts().forEach(function (x) { if (x.id === gf.id) g = x; });
        bd = null;
      }
      if (!g) { XZ.toast('先在格子里挑一件东西'); return; }
      var wishIn = bd && bd.querySelector('#gfWish');
      var wish = ((wishIn && wishIn.value) || '').trim() || g.wish || '心意';
      var cid = XZ.contactId();
      /* 余额不足也照送（可透支为负）——与发红包同一条口径 */
      XZ.rpWalletAdd('my', -(g.fen || 0), cid);
      /* 先落册子再推卡：m.gift.lid 记册子里那条的 id——TA 领取后在卡上回的话
         要经 giftReply 落回同一件，卡与册子是同一本账（2026-11-19）。 */
      var e = XZ.giftAdd(cid, 'out', g.name, g.emoji, wish, g.fen || 0);
      /* 先收面板再落消息：贴底落在最终布局上（sendRp 同一条课）。 */
      close();
      var m = XZ.push('me', wish, { kind: 'gift', gift: { id: g.id, cat: g.cat || '', imgRef: g.imgRef || '', lid: e.id, name: g.name, emoji: g.emoji, fen: g.fen || 0, wish: wish, ts: Date.now(), status: 'pending', reps: [] } }, cid);
      XZ.touch();
      /* TA 必领（2026-11-19 用户拍板）：3~8 秒后走 core 的 giftRespond——
         只领取＋60% 在卡上回一句，不再回赠礼物。
         cid 记下来：这几秒里人可能切走，账要落回这本聊天（rpRespond 同一条课）。 */
      XZ.toast(opts.page ? '礼物送出去了，回到聊天看卡片' : '礼物已送出');
      setTimeout(function () { XZ.giftRespond(cid, m.id); }, 3000 + Math.random() * 5000);
    }


      api = {
        toggle: toggleGift,
        open: function () {
          gf.cat = XZ.giftRecentCats()[0] || XZ.GIFT_CATS[0];
          gf.expanded = false; gf.id = null; gf.q = ''; gf.page = 'list';
          gf.batch = false; gf.pick = {}; gf.wish = ''; gf.formId = ''; gf.formDraft = null;
          paintGift(); reveal(); nav(true); bottom();
        },
        close: close,
        paint: paintGift,
        state: function () {
          return { cat: gf.cat, id: gf.id, q: gf.q, expanded: gf.expanded,
            page: gf.page, batch: gf.batch, pick: Object.assign({}, gf.pick), wish: gf.wish,
            formId: gf.formId, formDraft: gf.formDraft, detailFrom: gf.detailFrom || 'list' };
        },
        restore: function (state) {
          if (!state || typeof state !== 'object') return;
          giftCatalog();
          gf.cat = XZ.GIFT_CATS.indexOf(state.cat) >= 0 ? state.cat : XZ.GIFT_CATS[0];
          gf.id = state.id || null; gf.q = String(state.q || ''); gf.expanded = !!state.expanded;
          gf.page = ['list', 'stock', 'mine', 'form', 'detail', 'now'].indexOf(state.page) >= 0 ? state.page : 'list';
          gf.batch = !!state.batch; gf.pick = state.pick && typeof state.pick === 'object' ? Object.assign({}, state.pick) : {};
          gf.wish = String(state.wish || ''); gf.formId = String(state.formId || '');
          gf.formDraft = state.formDraft && typeof state.formDraft === 'object' ? state.formDraft : null;
          gf.detailFrom = state.detailFrom === 'now' ? 'now' : 'list';
          if (gf.page === 'mine') openMyGoods();
          else if (gf.page === 'form') openGoodForm(gf.formId);
          else if (gf.page === 'detail') {
            var g = giftById.get(gf.id);
            if (g) openGiftDetail(g, gf.detailFrom); else paintGift();
          } else paintGift();
        },
        /* 页头「偏好」轻提示点一下直达那件货：按 id 或名字在现目录里找，
           切到它所在分类再开详情，不新增记录也不改余额。 */
        jump: function (key) {
          if (!key) return false;
          giftCatalog();
          var hit = giftById.get(key), k = String(key).trim();
          if (!hit) giftAll.forEach(function (g) { if (!hit && String(g.name || '') === k) hit = g; });
          if (!hit) return false;
          gf.page = 'list'; gf.batch = false; gf.expanded = false; gf.id = hit.id; gf.q = '';
          if (gf.cat !== hit.cat) gf.cat = hit.cat;
          paintGift();
          openGiftDetail(hit);
          return true;
        },
        destroy: function () {
          if (gfQTimer) clearTimeout(gfQTimer);
          if (gfNowTimer) { clearTimeout(gfNowTimer); gfNowTimer = 0; }
        }
      };
      return api;
    }
  };
})();
