/* 周边页（#/box，独立整页——2026-11-19 用户口径：联系人页那排入口直接
   跳这里，不再就地嵌面板，互不挡）。
   2026-11-21 按四渠道重排（用户口径：「按 逛周边店 抽赏 线上购买 定制 4种情况分开；
   设计就是一个普通吃谷人会做的；联系人是用户喜欢的角色，同样，用户是联系人喜欢的角色」）：
   顶部四条入手的路＋一本账，账本内再分三册：
   · 逛周边店（store）：街角谷子店的货架，确定性买断；TA 也常来（小票账在页下）；
   · 抽赏（kuji，原「今日」）：一番赏——额度/付款方/拆一枚/连拆/指定赏/盒况；
   · 线上购买（online）：目录下单，付钱在先货在后；我的包裹到了亲手拆，TA 的自己拆；
   · 定制（custom）：品类＋要求＋制作费（默认价 ×2），等工期取成品；
   · 账本（books）：我抽 TA（ta）／TA 抽我（me）／杂物（junk）三册照旧。
   收到的谷子统一进一本小票账（js/box.js 的 buyBook：by 记谁、src 记哪条路），
   展柜认这本账；TA 在途的单子由 buyTick 结算（js/app.js 30 秒一拍）。
   谁抽谁文案统一动作导向（TA 全走 XZ.ta 称呼替换）；付款两本偏好照旧。
   图片字节在本机 IndexedDB，img 挂 data-media 现取（聊天页同一口径，
   inline 兜底直接当 src）。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  var WASH = 1100;

  /* 「重开一盒」的标识：一把剪刀（剪旧盒封条）。跟票根的撕口同一套语义：
     重开＝封条剪开、旧盒封存、新盒重新贴封。14 格 1.5 细线。 */
  var ICO_NOTICE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>';
  function noticeDay(t) {
    var d = new Date(t || 0);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' +
      ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  var ICO_CUT = '<svg class="seal-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="6.4" cy="17.4" r="1.7"/><circle cx="6.4" cy="6.6" r="1.7"/>' +
    '<path d="m7.9 7.9 10.3 8.2M7.9 16.1 18.2 7.9"/></svg>';

  /* 顶栏：back 是「返回哪儿」的页名（默认 home）；acts=false ＝ 右侧不留动作。
     设置与记录收进同一枚「更多」，不再并排两枚图标。 */
  function topbar(title, back, acts) {
    return '<header class="topbar">' +
      '<button class="tb" data-go="' + (back || 'home') + '" aria-label="返回">' + XZ.icon.back + '</button>' +
      '<span class="tb-title">' + title + '</span>' +
      (acts === false ? '<div class="tb-acts"></div>' :
      '<div class="tb-acts"><button class="tb" data-act="more" aria-label="更多">' + XZ.icon.dots + '</button></div>') +
      '</header>';
  }

  /* 往盒一页一行的画法（2026-11-19 提到模块级）：抽周边页内的「往盒」
     与独立记录页 #/box/log 共用同一份行，不各画一套。 */
  function archRow(r) {
    var d = new Date(r.at || 0);
    var ds = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    var parts = XZ.BOX_TIERS.filter(function (t) { return (r.by || {})[t] > 0; })
      .map(function (t) { return XZ.tierName(t) + ' ' + r.by[t]; }).join(' · ');
    return '<div class="ba-row">' +
      '<span class="ba-seal" aria-hidden="true">封存</span>' +
      '<div class="ba-top"><span class="ba-day">' + ds + '</span>' +
      '<span class="ba-own">' + (r.own === 'ta' ? XZ.ta('TA 的周边') : '我的周边') + '</span>' +
      '<span class="ba-main">' + (r.n || 0) + ' 枚 · 拆了 ' + (r.got || 0) +
      (r.hid ? ' · 隐藏 ' + r.hid : '') + '</span>' +
      '<span class="ba-money">' + (r.spent > 0 ? '花了 ' + XZ.rpFen(r.spent) : '没花钱') + '</span></div>' +
      '<div class="ba-by">' + XZ.esc(parts || '一枚都没拆') + '</div></div>';
  }

  function imgTag(it, cls) {
    if (!it) return '';
    var a = ' alt="' + XZ.esc(it.name || '周边') + '"';
    if (it.in) return '<img class="' + cls + '"' + a + ' src="' + XZ.esc(it.in) + '">';
    return '<img class="' + cls + '"' + a + ' data-media="' + XZ.esc(it.k || '') + '">';
  }
  /* 图包谷子形制壳（badge/charm/stand…，box.js 的 merchFaceHTML）：
     形制是用户在编辑层自己挑的（it.sh），这里只管套，不判类目。 */
  function faceHTML(it, cls) {
    return XZ.merchFaceHTML(it, imgTag(it, cls));
  }

  /* 价签：0 元＝免费（礼物屋「心意」同口径） */
  function priceTag(p) {
    return '<i class="pr">' + (p > 0 ? XZ.rpFen(p) : '免费') + '</i>';
  }

  /* ---------- 抽数抽选券（竖版票根；题字 2026-11-20 用户口径改「抽数」） ----------
     一枚＝一张竖版抽选券：左边一条通高的赏级色带（竖排「抽数」→ 赏级
     大字 → 竖排票号 No.001），右边才是票面（图＋名）。色板走 XZ.tierInk，
     页面/聊天共用。未拆的枚是「票袋」：只透色带和票号，票面留斜纹。
     题字沿革：一番賞 → 心动赏（2026-11-19）→ 抽数（2026-11-20 用户口径）。 */
  function tkNo(n) {
    var s = String((n | 0) || 1);
    while (s.length < 3) s = '0' + s;
    return 'No.' + s;
  }
  function tkSpine(it, no, withTag) {
    var t = (it && it.tier) || '';
    var letter = t === 'FIN' ? 'LAST' : (t || '?');
    var tag = it && it.hid ? '隐藏赏' : XZ.tierName(t);
    return '<span class="tk-spine">' +
      '<span class="tk-brand">抽数</span>' +
      '<b' + (t === 'FIN' ? ' class="fin"' : '') + '>' + XZ.esc(letter) + '</b>' +
      (withTag && tag ? '<em' + (it && it.hid ? ' class="tk-hid"' : '') + '>' + XZ.esc(tag) + '</em>' : '') +
      '<i>' + tkNo(no || (it && it.no)) + '</i>' +
      '</span>';
  }
  function tkInk(it) { return (it && XZ.tierInk(it.tier)) || XZ.tierInk(''); }

  /* 付款方 toggle（.seg 形制）：key＝'payMe'|'payTa'，实时读两本余额 */
  /* 钱包金额的短写法（2026-11-19 tag 版）：头卡里两枚付款药丸要能并排，
     五位数以上的余额写成「12.5 万」，别让一串 0 把整行撑成两行。 */
  function payShort(fen) {
    var yuan = Math.round((fen || 0) / 100);
    if (yuan >= 10000) {
      var w = yuan / 10000;
      return (w >= 100 ? Math.round(w) : Math.round(w * 10) / 10) + ' 万';
    }
    return yuan + ' 元';
  }
  /* v124：页头那种「余额」摘要才用短写法；一万以下仍走 rpFen 保住分角，
     付款确认与价签一个字都不改（把 12.34 元写成 12 元就是报错账）。 */
  function balShort(fen) {
    return (fen || 0) >= 1000000 ? payShort(fen) : XZ.rpFen(fen);
  }
  function paySeg(g, key, cid) {
    var w = XZ.rpWallet(cid);
    var me = key === 'payMe';
    return '<div class="seg bx-pay" data-pay="' + key + '">' +
      '<button type="button" data-v="me"' + (g[key] === 'me' ? ' class="on"' : '') + '>我付<i>' + payShort(w.my) + '</i></button>' +
      '<button type="button" data-v="ta"' + (g[key] === 'ta' ? ' class="on"' : '') + '>' + XZ.ta('TA 付') + '<i>' + payShort(w.ta) + '</i></button>' +
      '</div>';
  }

  XZ.ViewBox = {
    mount: function (root) {
      root.innerHTML =
        '<div class="view bpage">' +
        /* 顶栏那枚「柜子」2026-11-20 夜按用户口径搬去抽屉顶栏左侧（data-act="cabinet"）：
           这里不再摆第二个入口——「新」标跟着搬到抽屉那枚钮上（.is-new）。 */
        topbar('周边', 'home', true) +
        /* v133 页头：跟字卡库／信箱同一副左对齐标题＋一行副标；
           原来的 .bx-tags 只是入口胶囊，不是页头，别再拿它当标题。 */
        '<div class="lib-head">' +
        '<h1 class="lib-book">周边</h1>' +
        '<small class="lib-sub">逛店、抽赏、线上、定制，四条路都在这儿</small>' +
        '</div>' +
        '<div class="bx-urge" id="bxUrge" hidden></div>' +
        /* 顶部只留四条入手路径＋一本账；三本册子在「账本」里二次切换。
           计数收进各页内容，不再把顶部排成一行仪表盘。 */
        '<div class="bx-tags" id="bxTags">' +
        '<button type="button" data-t="store">逛周边店</button>' +
        '<button type="button" data-t="kuji">抽赏</button>' +
        '<button type="button" data-t="online">线上购买</button>' +
        '<button type="button" data-t="custom">定制</button>' +
        '<button type="button" data-t="books">账本</button>' +
        '</div>' +
        '<div class="bx-booktabs" id="bxBookTabs" hidden>' +
        '<button type="button" data-t="ta">' + XZ.ta('我抽 TA') + '</button>' +
        '<button type="button" data-t="me">' + XZ.ta('TA 抽我') + '</button>' +
        '<button type="button" data-t="junk">杂物</button></div>' +
        '<div class="bx-scroll">' +
        /* —— 渠道一：逛周边店（确定性：看见什么拿什么，付钱就走）—— */
        '<div class="bx-pane" data-p="store" hidden><div class="bx-zone" id="bxStoreZone"></div></div>' +
        /* —— 渠道二：抽赏（原「今日」整块搬进来：额度/付款/拆一枚/连拆/指定赏）—— */
        '<div class="bx-pane" data-p="kuji">' +
        '<div class="bx-hero" id="bxHero"></div>' +
        '<button class="send bx-draw" id="bxDraw" type="button">' + XZ.ta('拆一枚 TA 的周边') + '</button>' +
        /* v121：盒拆空时给一枚去上架的引导，别把人丢在一片空白里 */
        '<button class="se-go bx-kuji-go" id="bxKujiGo" type="button" hidden>＋ 替 TA 上架几枚</button>' +
        '<div class="seg bx-multi" id="bxMulti">' +
        '<button type="button" data-n="1" class="on">×1</button>' +
        '<button type="button" data-n="3">×3</button>' +
        '<button type="button" data-n="5">×5</button>' +
        '</div>' +
        /* 这次要花多少（2026-11-20）：两档付款形式价差很大，抽之前就得看见 */
        '<p class="bx-cost" id="bxCost" hidden></p>' +
        /* 端盒（2026-11-21 查资料回填）：真吃谷玩法——剩下的整盒包圆，不走每日额度。
           盒里余量 ≥3 才给按（一两枚直接拆完就行），照价付款、价格在确认框里给总账。 */
        '<button class="pbtn wide bx-buyall" id="bxBuyAll" type="button" hidden></button>' +
        '</div>' +
        /* —— 渠道三：线上购买（付钱在先、货在后：下单→等快递→拆包裹）—— */
        '<div class="bx-pane" data-p="online" hidden><div class="bx-zone" id="bxOnlineZone"></div></div>' +
        /* —— 渠道四：定制（给要求付制作费等工期）—— */
        '<div class="bx-pane" data-p="custom" hidden><div class="bx-zone" id="bxCustomZone"></div></div>' +
        '<div class="bx-pane" data-p="ta" hidden><div class="bx-zone" id="bxTaZone"></div></div>' +
        '<div class="bx-pane" data-p="me" hidden><div class="bx-zone" id="bxMyZone"></div></div>' +
        '<div class="bx-pane" data-p="junk" hidden><div class="bx-zone" id="bxJunkZone"></div></div>' +
        '</div>' +
        '<div class="bx-stamp" id="bxStamp" aria-hidden="true"><b>封存</b><i>旧盒 · 已归档</i></div>' +
        '</div>';
      /* 「‹」回上一页（兜底＝顶栏那枚 data-go 写的页名）：周边页可能是抽屉进的、
         聊天底栏进的、也可能是展柜里「去周边」进来的，别写死一句。 */
      root.querySelector('[data-go]').addEventListener('click', function () {
        XZ.back(this.getAttribute('data-go'));
      });
      root.querySelector('[data-act="more"]').addEventListener('click', openBoxMore);
      root.querySelector('#bxUrge').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        if (b.hasAttribute('data-urge-x')) {
          var s = XZ.data.settings || (XZ.data.settings = {});
          s.urgeSeen = urgeDay();
          s.urgeAt = 0;
          XZ.save();
          paintUrge();
          return;
        }
        if (b.hasAttribute('data-urge-go')) {
          curTab = 'me';
          var s2 = XZ.data.settings || (XZ.data.settings = {});
          s2.boxTab = 'me';
          XZ.save();
          paintTabs();
          var sc = root.querySelector('.bx-scroll');
          if (sc) sc.scrollTop = 0;
        }
      });

      var heroEl = root.querySelector('#bxHero');
      var taZoneEl = root.querySelector('#bxTaZone');
      var myZoneEl = root.querySelector('#bxMyZone');
      var junkEl = root.querySelector('#bxJunkZone');
      var storeEl = root.querySelector('#bxStoreZone');
      var onlineEl = root.querySelector('#bxOnlineZone');
      var customEl = root.querySelector('#bxCustomZone');
      var stampEl = root.querySelector('#bxStamp');
      var stampTimer = 0;

      /* 顶部四条路＋账本；账本里仍认 ta/me/junk 三册。 */
      var TOP_TABS = ['store', 'kuji', 'online', 'custom', 'books'];
      var BOOK_TABS = ['ta', 'me', 'junk'];
      var TABS = TOP_TABS.concat(BOOK_TABS);
      var curTab = 'store', lastBook = 'ta';
      var shopView = { q: '', cat: 'all', state: 'all', sort: 'default' };
      (function () {
        var s = XZ.data.settings || {};
        var t = s.boxTab === 'today' ? 'kuji' : (s.boxTab === 'shop' ? 'store' : s.boxTab);
        if (t === 'books') t = lastBook;
        if (TABS.indexOf(t) >= 0) curTab = t;
        if (XZ.pendingBoxTab && TABS.indexOf(XZ.pendingBoxTab) >= 0) {
          curTab = XZ.pendingBoxTab;
          delete XZ.pendingBoxTab;
        }
        if (BOOK_TABS.indexOf(curTab) >= 0) lastBook = curTab;
      })();
      function paintTabs() {
        var topTab = BOOK_TABS.indexOf(curTab) >= 0 ? 'books' : curTab;
        root.querySelectorAll('#bxTags button').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-t') === topTab);
        });
        var bookNav = root.querySelector('#bxBookTabs');
        if (bookNav) bookNav.hidden = BOOK_TABS.indexOf(curTab) < 0;
        root.querySelectorAll('#bxBookTabs button').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-t') === curTab);
        });
        root.querySelectorAll('.bx-pane').forEach(function (p) {
          p.hidden = p.getAttribute('data-p') !== curTab;
        });
      }
      function selectBoxTab(t) {
        if (TABS.indexOf(t) < 0) return;
        if (t === 'books') t = lastBook;
        curTab = t;
        if (BOOK_TABS.indexOf(t) >= 0) lastBook = t;
        if (sel) { sel = null; paintTaZone(); paintMyZone(); }
        var s = XZ.data.settings || (XZ.data.settings = {});
        s.boxTab = t;
        XZ.save();
        paintTabs();
        var sc = root.querySelector('.bx-scroll');
        if (sc) sc.scrollTop = 0;
      }
      root.querySelector('#bxTags').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (b) selectBoxTab(b.getAttribute('data-t'));
      });
      root.querySelector('#bxBookTabs').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (b) selectBoxTab(b.getAttribute('data-t'));
      });

      /* 重开成功后在页心盖一枚「封存」印（1.35s 自己淡掉；不挡点击） */
      function flashStamp() {
        if (!stampEl) return;
        clearTimeout(stampTimer);
        stampEl.classList.remove('show');
        void stampEl.offsetWidth;
        stampEl.classList.add('show');
        stampTimer = setTimeout(function () { stampEl.classList.remove('show'); }, 1400);
      }

      var busy = false, washTimer = null;
      /* 批量管理（2026-11-19）：sel={own:'ta'|'me', ids:{id:1}}；
         空＝普通浏览。选中时点格子只勾选，不打开编辑层。 */
      var sel = null;
      /* 收集册筛选（2026-11-19）：got=all|got|left；tier=''＝全部赏级；
         sort=no|tier|cat。只影响 TA 那一架的显示，不动数据。 */
      var filt = { got: 'all', tier: '', sort: 'no' };
      var taVisible = [];   /* 当前筛选下真正画出来的枚 id（批量全选只认这些） */
      function selIds() {
        if (!sel) return [];
        return Object.keys(sel.ids).filter(function (id) { return sel.ids[id]; });
      }
      function selCls(own, it) {
        return sel && sel.own === own && it && sel.ids[it.id] ? ' seled' : '';
      }
      function selCk(own, it) {
        return sel && sel.own === own && it && sel.ids[it.id]
          ? '<i class="ck" aria-hidden="true">✓</i>' : '';
      }
      function selBar(own) {
        if (!sel || sel.own !== own) return '';
        return '<div class="bx-selbar" data-selbar="' + own + '">' +
          '<span>已选 <b>' + selIds().length + '</b> 枚</span>' +
          '<button type="button" data-sa="all">全选</button>' +
          '<button type="button" data-sa="price">改价</button>' +
          '<button type="button" data-sa="cat">换类目</button>' +
          '<button type="button" data-sa="del">下架</button>' +
          '<button type="button" data-sa="done">完成</button></div>';
      }
      /* 勾选只就地换格子与底条（2026-11-20）：paintAll 会把两架连同图一起
         重画重取（data-media 每张新节点都重新走一遍 IDB），批量下连点就
         闪屏。勾选/全选不动数据，这里只改类名、勾记和计数，一格都不重画。 */
      function syncSelUI(zoneEl, own) {
        var pool = XZ.boxPool(own);
        zoneEl.querySelectorAll('.bx-c').forEach(function (b) {
          var it = pool[Number(b.dataset.i)];
          var on = !!(sel && sel.own === own && it && sel.ids[it.id]);
          b.classList.toggle('seled', on);
          var ck = b.querySelector('.ck');
          if (on && !ck) {
            ck = document.createElement('i');
            ck.className = 'ck';
            ck.setAttribute('aria-hidden', 'true');
            ck.textContent = '✓';
            b.appendChild(ck);
          } else if (!on && ck && ck.parentNode) {
            ck.parentNode.removeChild(ck);
          }
        });
        var bar = zoneEl.querySelector('[data-selbar]');
        var bn = bar && bar.querySelector('b');
        if (bn) bn.textContent = String(selIds().length);
      }
      var drawTier = '';   /* 指定赏级（''＝全随机；'A'|…|'FIN'＝加价指定） */
      var multiN = 1;      /* 连抽枚数（1＝单抽；3/5＝连拆） */
      var helpOpen = false;/* 头卡「?」展开的玩法一句话（默认收起，瘦身首屏） */
      /* 刚拆中的枚（id）——只给下一次重画挂翻牌动效，画完就清 */
      var revealIds = {};

      /* 页面自己那一路图片水合：与聊天页 hydrateMedia 同口径
         （data-media → 本机取回；取不到给「图不见了」，别留一张灰图）。
         加一张 key→url 缓存（2026-11-20）：批量模式里勾一下就重画的话，
         新节点每次都要重走一遍 IDB，图先空一拍再弹回——就是闪屏的根因。
         取过的钥匙同步回填，重画多少次都不再闪。 */
      var mediaCache = {};
      function hydrate(scope) {
        (scope || root).querySelectorAll('img[data-media]').forEach(function (img) {
          if (img.__xzHydrated) return;
          var key = img.getAttribute('data-media');
          if (!key || img.getAttribute('src')) return;
          img.__xzHydrated = 1;
          /* 懒加载（与聊天页 hydrateMedia 同一批口径）：铺子最多 24 枚＋历史卡，
             屏外的格子不必都抢着取字节；属性在 src 之前挂才生效。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          if (mediaCache[key]) { img.setAttribute('src', mediaCache[key]); return; }
          XZ.media.url(key).then(function (u) {
            if (!u) { markMissing(img); return; }
            mediaCache[key] = u;
            img.addEventListener('load', function () { img.classList.add('arrive'); }, { once: true });
            img.addEventListener('error', function () { markMissing(img); }, { once: true });
            img.setAttribute('src', u);
          }).catch(function () { markMissing(img); });
        });
      }
      function markMissing(img) {
        var box = document.createElement('span');
        box.className = 'img-missing bx-img-missing';
        box.textContent = '图不见了';
        try { img.parentNode.replaceChild(box, img); } catch (e) {}
      }

      /* 取一张图的画布可读源（抠图去背用）：inline 直接给；钥匙走 media.url
         （dataURL 或 objectURL 都行，cutout.js 两种都认）。取不到给 ''。 */
      function resolveImg(r) {
        if (r && r.in) return Promise.resolve(r.in);
        if (r && r.k && XZ.media && XZ.media.url) {
          return XZ.media.url(r.k).then(function (u) { return u || ''; });
        }
        return Promise.resolve('');
      }

      /* ---------- 抽什么赏：数据＋chips／盒况表／说明（头卡与层共用） ---------- */
      function tierChipData() {
        var avail = XZ.boxAvail('ta');
        var counts = {};
        avail.forEach(function (it) { if (it && it.tier) counts[it.tier] = (counts[it.tier] || 0) + 1; });
        return { avail: avail, counts: counts };
      }
      function tierChipsHTML() {
        var d = tierChipData(), counts = d.counts;
        /* 指定赏要加价（2026-11-20）：chips 上直接标百分比，别让人点到按钮才知道 */
        function pf(t) {
          return '<b class="pf">+' + (t === 'FIN' ? XZ.BOX_FIN_FEE_PCT : XZ.BOX_TIER_FEE_PCT) + '%</b>';
        }
        return '<div class="bx-grps bx-tierchips">' +
          '<button type="button" class="bx-chip sm' + (drawTier === '' ? ' on' : '') + '" data-tier="">全随机<i>' + d.avail.length + '</i></button>' +
          XZ.BOX_TIERS.map(function (t) {
            if (!(counts[t] > 0) && drawTier !== t) return '';   /* 拆完的赏级不给点 */
            return '<button type="button" class="bx-chip sm' + (drawTier === t ? ' on' : '') + '" data-tier="' + t + '">' +
              XZ.esc(XZ.tierName(t)) + '<i>' + (counts[t] || 0) + '</i>' + pf(t) + '</button>';
          }).join('') + '</div>';
      }
      function kujiHTML() {
        var d = tierChipData(), counts = d.counts;
        /* 盒况表（真实一番赏店里挂的那张）：每一赏还剩几枚，拆完的淡成灰 0；
           模板里没有、盒里也没有的赏（I赏）不占位置 */
        return '<p class="bx-kuji">' + XZ.BOX_TIERS.filter(function (t) {
          return XZ.boxTierQuota(t) > 0 || counts[t] > 0;
        }).map(function (t) {
          var c = counts[t] || 0;
          return '<span class="ku' + (c > 0 ? '' : ' zero') + '" style="--tc:' + XZ.tierInk(t) + '">' +
            '<i class="tk-dot"></i>' + XZ.esc(XZ.tierName(t)) + '<b>' + c + '</b></span>';
        }).join('') +
        '<span class="ku all">盒里还剩<b>' + d.avail.length + '</b> / ' + XZ.BOX_KUJI_TOTAL + '</span></p>';
      }
      function tierNoteHTML() {
        return '<p class="bx-pay-note">指定常规赏多付 ' + XZ.BOX_TIER_FEE_PCT + '% 指定费，指定最终赏多付 ' +
          XZ.BOX_FIN_FEE_PCT + '%（都按那枚的枚价算）；盒里的每一枚只能拆一次，拆完这盒就等上新；' +
          XZ.ta('TA 来拆时照旧全随机。') + '</p>';
      }
      /* 「抽什么赏」层：chips 选完立刻落回头卡那行，层不关也不打断；
         盒况表与说明跟着一起放这儿，首屏就不用背两段字。 */
      function openTierSheet() {
        var body = '<div class="bx-tierlayer"><div id="bxTierBox">' + tierChipsHTML() + '</div>' +
          kujiHTML() + tierNoteHTML() + '</div>';
        XZ.sheet('抽什么赏', body, function (bd) {
          var boxEl = bd.querySelector('#bxTierBox');
          boxEl.addEventListener('click', function (e) {
            var c = e.target.closest ? e.target.closest('.bx-chip') : null;
            if (!c) return;
            drawTier = c.getAttribute('data-tier') || '';
            boxEl.innerHTML = tierChipsHTML();
            paintHero(); paintDrawBtn();
          });
        });
      }

      /* ---------- 头卡：额度 ＋ 我拆的付款方 ＋ 最近拆到 ---------- */
      /* TA 来访预告（2026-11-19）：只读 g.nextAt，30 秒自己走一拍。
         我的架空着时不报时间——直接劝上架，TA 才有得拆。 */
      function etaText() {
        if (!XZ.boxAvail('me').length)
          return XZ.ta('你的架还空着——TA 没得抽。先摆几枚上去。');
        var g = XZ.boxRoot();
        var left = (g.nextAt || 0) - Date.now();
        if (left <= 0) return XZ.ta('TA 这一会儿就该来抽了。');
        var m = Math.max(1, Math.round(left / 60000));
        return XZ.ta('TA 大约 <b>' + m + ' 分钟</b>后会来抽一枚你的周边。');
      }
      function paintEta() {
        var el = root.querySelector('#bxEta');
        if (el) el.innerHTML = etaText();
      }

      function paintHero() {
        var g = XZ.boxRoot();
        var d = tierChipData();
        /* 2026-11-20 瘦身：额度和盒况并成一行，玩法一句话收进「?」，
           首屏只留抽按钮＋大卡。 */
        var luck = '<div class="gp-luck"><span>今日</span>' +
          '<span>' + (g.left > 0 ? '还可拆 ' + g.left + ' 枚' : '拆完了 · 零点再来') +
          ' · 盒里还剩 ' + d.avail.length + ' / ' + XZ.BOX_KUJI_TOTAL + '</span>' +
          '<button type="button" class="bx-help" data-help aria-label="玩法说明"' +
          (helpOpen ? ' aria-expanded="true"' : '') + '>?</button></div>' +
          (helpOpen ? '<p class="bx-pay-note sm">' +
            XZ.ta('你和 TA 各有一架周边：你抽 TA 的，TA 也会隔一阵来抽你的。') + '</p>' : '');
        var pay = '<div class="bx-payrow"><span class="bx-pay-k">' + XZ.ta('我抽 TA 的 · 谁付') + '</span>' + paySeg(g, 'payMe', XZ.contactId()) + '</div>';
        /* 抽什么赏：chips 计数按盒里**没拆走的余量**算（真实一番赏：拆一枚少一枚）。
           2026-11-19 tag 版：chips、盒况表、长说明一起收进「抽什么赏」层，
           头卡只留一行现状——首屏别再被一排赏级和两段说明占满。 */
        var tier = '<div class="bx-payrow"><span class="bx-pay-k">抽什么赏</span>' +
          '<button type="button" class="bx-tierlink" data-tier-open>' +
          (drawTier ? XZ.esc(XZ.tierName(drawTier)) : '全随机') +
          '<i>' + (drawTier ? (d.counts[drawTier] || 0) : d.avail.length) + '</i> ›</button></div>';
        var big = '';
        if (g.last) {
          var l = g.last;
          var from = l.who === 'ta' ? XZ.ta('TA 抽到的') : '你抽到的';
          var cap = (l.hid ? '隐藏赏 · ' : '') + from +
            (l.who === 'me' && l.tier && !l.hid ? XZ.tierName(l.tier) + ' · ' : '') +
            (l.cat ? ' · ' + l.cat : '') +
            (l.who === 'me' && l.pay === 'ta' ? ' · TA 付' : '') +
            (l.who === 'ta' && l.mode ? (l.mode === 'stray' ? ' · 路过没忍住' : ' · 特意来抽') : '');
          var just = !!(l.id && revealIds[l.id]);
          big = '<div class="bx-big tk' + (just ? ' just' : '') + (l.tier === 'FIN' ? ' finx' : '') +
            '" style="--tc:' + tkInk(l) + '">' +
            tkSpine(l, XZ.boxNoOf(l), true) +
            '<span class="bx-big-face">' +
            (l.in || l.k ? faceHTML(l, 'bx-big-img') : '<span class="bx-noimg">图不见了</span>') +
            '<span class="bx-big-nm">' + XZ.esc(l.name || '已下架') + '</span>' +
            '<span class="bx-big-cap">' + XZ.esc(cap) + priceTag(l.p || 0) + '</span>' +
            '<span class="gp-big note">' + (l.dup ? '册子里已经有了，叠了一枚重复。' : '一枚新的，记进册子里了。') + '</span>' +
            '</span></div>';
          /* 刚拆到的这一枚：柜子有空位就递一枚「摆进柜子」，不用先绕去窗台 */
          if (l.who === 'me' && l.id && !XZ.cabOf(XZ.contactId(), l.id) &&
              XZ.cabFree(XZ.contactId()).length) {
            big += '<button class="pbtn wide bx-to-cab" type="button" data-cab-add="' +
              XZ.esc(l.id) + '">摆进柜子</button>';
          }
        } else {
          big = '<div class="bx-big"><span class="hint">架上有 ' + XZ.boxPool('ta').length +
            ' 枚，拆中哪枚全凭运气。</span></div>';
        }
        heroEl.innerHTML = luck + pay + tier + big +
          '<p class="bx-eta" id="bxEta">' + etaText() + '</p>';
      }

      /* ---------- 区一：TA 的周边（我抽）＝集邮册 ---------- */
      function paintTaZone() {
        var g = XZ.boxRoot();
        var p = XZ.boxPool('ta');
        var s = XZ.boxStatsOf(null, 'ta');
        var inSel = !!(sel && sel.own === 'ta');
        var head = '<div class="bx-shop-hd"><b>' + XZ.ta('我来抽 TA 的周边') + '</b>' +
          '<span class="gp-stamp">收集 ' + s.got + '/' + s.total +
          (s.hid ? ' · 隐藏 ' + s.hidGot + '/' + s.hid : '') + '</span>' +
          (p.length ? '<button class="pbtn bx-selbtn" type="button" data-sel="ta">' +
            (inSel ? '退出' : '批量管理') + '</button>' : '') +
          (p.length && !inSel ? '<button class="pbtn bx-reprice" type="button" data-o="ta">整盒改价</button>' : '') +
          (p.length && !inSel ? '<button class="pbtn seal bx-reset" type="button" data-o="ta" aria-label="重开一盒">' +
            ICO_CUT + '<span>重开一盒</span><i class="seal-n">' +
            (XZ.boxAvail('ta').length ? '未拆 ' + XZ.boxAvail('ta').length : '已拆空') + '</i></button>' : '') + '</div>';
        if (!p.length) {
          taZoneEl.innerHTML = head +
            '<div class="sheet-empty"><p class="se-txt">' + XZ.ta('TA 的周边架还空着。') + '</p>' +
            '<span class="se-hint">' + XZ.ta('TA 传不了图——你替 TA 摆几枚上来，再一枚一枚抽') + '</span>' +
            '<button class="se-go" id="bxEmptyTaAdd" type="button">＋ 替 TA 上架几枚</button></div>';
          taZoneEl.querySelector('#bxEmptyTaAdd').addEventListener('click', function () { openAdd('ta'); });
          return;
        }
        var tiers = XZ.BOX_TIERS.filter(function (t) {
          return p.some(function (it) { return it && it.tier === t; });
        });
        var fbar = '<div class="bx-filters" id="bxFilters">' +
          '<div class="seg">' +
          [['all', '全部'], ['got', '已拆'], ['left', '未拆']].map(function (o) {
            return '<button type="button" data-fg="' + o[0] + '"' +
              (filt.got === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
          }).join('') + '</div>' +
          '<select data-ftier aria-label="按赏级筛选"><option value="">全部赏级</option>' +
          tiers.map(function (t) {
            return '<option value="' + t + '"' + (filt.tier === t ? ' selected' : '') + '>' +
              XZ.esc(XZ.tierName(t)) + '</option>';
          }).join('') + '</select>' +
          '<select data-fsort aria-label="排序">' +
          [['no', '票号顺序'], ['tier', '按赏级'], ['cat', '按类目']].map(function (o) {
            return '<option value="' + o[0] + '"' + (filt.sort === o[0] ? ' selected' : '') + '>' +
              o[1] + '</option>';
          }).join('') + '</select></div>';
        var list = [];
        p.forEach(function (it, i) {
          if (!it) return;
          var n = g.mine[it.id] || 0;
          if (filt.got === 'got' && !n) return;
          if (filt.got === 'left' && n) return;
          if (filt.tier && it.tier !== filt.tier) return;
          list.push({ it: it, i: i, n: n });
        });
        if (filt.sort === 'tier') {
          list.sort(function (a, b) {
            return XZ.BOX_TIERS.indexOf(a.it.tier) - XZ.BOX_TIERS.indexOf(b.it.tier) || (a.i - b.i);
          });
        } else if (filt.sort === 'cat') {
          list.sort(function (a, b) {
            return String(a.it.cat || '').localeCompare(String(b.it.cat || ''), 'zh') || (a.i - b.i);
          });
        }
        taVisible = list.map(function (e) { return e.it.id; });
        taZoneEl.innerHTML = head + fbar +
          (list.length ? '<div class="bx-grid">' + list.map(function (e) {
            var it = e.it, i = e.i, n = e.n;
            /* 盲盒感（真实一番赏口径）：没拆走的枚一律暗格，只报赏级，图和名都不给；
               隐藏款没拆中仍是「?」；拆中那一刻才翻牌显形。 */
            if (n === 0) {
              if (it.hid) {
                return '<button class="bx-c tk off hidq' + selCls('ta', it) + '" style="--tc:' + XZ.tierInk('FIN') +
                  '" type="button" data-o="ta" data-i="' + i + '">' +
                  tkSpine({ hid: true }, it.no || i + 1) +
                  '<span class="tk-face tk-bag"><span class="q">?</span><span class="nm">隐藏款</span></span>' +
                  selCk('ta', it) + '</button>';
              }
              return '<button class="bx-c tk off unk' + selCls('ta', it) + '" style="--tc:' + tkInk(it) +
                '" type="button" data-o="ta" data-i="' + i + '">' +
                tkSpine(it, it.no || i + 1) +
                '<span class="tk-face tk-bag"><span class="bx-un">未拆</span>' +
                '<span class="nm">' + XZ.esc(XZ.tierName(it.tier) || '周边') + '</span></span>' +
                selCk('ta', it) + '</button>';
            }
            var just = !!revealIds[it.id];
            return '<button class="bx-c tk me' + (it.hid ? ' hidon' : '') +
              (just ? ' just' : '') + (it.tier === 'FIN' ? ' finx' : '') + selCls('ta', it) +
              '" style="--tc:' + tkInk(it) + '" type="button" data-o="ta" data-i="' + i + '">' +
              tkSpine(it, it.no || i + 1) +
              '<span class="tk-face">' +
              (faceHTML(it, 'bx-th') || '<span class="bx-noimg">图不见了</span>') +
              '<span class="nm">' + XZ.esc(it.name) + '</span>' +
              (n > 1 ? '<i class="n">×' + n + '</i>' : '') + priceTag(it.p) +
              selCk('ta', it) +
              '</span></button>';
          }).join('') + '</div>'
            : '<p class="bx-shop-ft">这个筛选下没有枚——换个条件看看。</p>') +
          selBar('ta') +
          '<p class="bx-shop-ft">还没拆的枚都是暗格——拆中哪枚才显形；点已显形的格子可以改名、改价、换类目或下架</p>';
        wireCells(taZoneEl, 'ta');
        hydrate(taZoneEl);
      }

      /* ---------- 区二：我的周边（TA 拆）＝货架 ---------- */
      function paintMyZone() {
        var g = XZ.boxRoot();
        var p = XZ.boxPool('me');
        var inSel = !!(sel && sel.own === 'me');
        var head = '<div class="bx-shop-hd"><b>' + XZ.ta('TA 来抽我的周边') + '</b>' +
          '<span class="gp-stamp">' + p.length + ' / ' + XZ.BOX_MAX + ' 枚</span>' +
          (p.length ? '<button class="pbtn bx-selbtn" type="button" data-sel="me">' +
            (inSel ? '退出' : '批量管理') + '</button>' : '') +
          (p.length && !inSel ? '<button class="pbtn bx-reprice" type="button" data-o="me">整盒改价</button>' : '') +
          (p.length && !inSel ? '<button class="pbtn seal bx-reset" type="button" data-o="me" aria-label="重开一盒">' +
            ICO_CUT + '<span>重开一盒</span><i class="seal-n">' +
            (XZ.boxAvail('me').length ? '未拆 ' + XZ.boxAvail('me').length : '已拆空') + '</i></button>' : '') +
          '<button class="pbtn bx-addbtn" id="bxAddBtn" type="button">＋ 批量上架</button></div>' +
          '<p class="bx-pay-note">' + XZ.ta('TA 每隔一阵会自己来抽一枚——只花 TA 自己的余额（可透支，0 元枚免费），不动你的钱。') + '</p>';
        if (!p.length) {
          myZoneEl.innerHTML = head +
            '<div class="sheet-empty"><p class="se-txt">你的周边架还空着。</p>' +
            '<span class="se-hint">' + XZ.ta('批量传几张图、选个类目定个价——TA 每隔一阵会自己来抽一枚') + '</span>' +
            '<button class="se-go" id="bxEmptyAdd" type="button">＋ 批量上架第一枚</button></div>';
          myZoneEl.querySelector('#bxEmptyAdd').addEventListener('click', openAdd);
          return;
        }
        myZoneEl.innerHTML = head +
          '<div class="bx-grid">' + p.map(function (it, i) {
            if (!it) return '';
            var n = g.ta[it.id] || 0;
            var revealed = n > 0;
            var cls = 'bx-c tk' + (n ? ' ta' : ' off');
            if (it.hid && !revealed) {
              return '<button class="' + cls + ' hidq' + selCls('me', it) + '" style="--tc:' + XZ.tierInk('FIN') +
                '" type="button" data-o="me" data-i="' + i + '">' +
                tkSpine({ hid: true }, it.no || i + 1) +
                '<span class="tk-face tk-bag"><span class="q">?</span><span class="nm">隐藏款</span></span>' +
                selCk('me', it) + '</button>';
            }
            var who = revealed ? XZ.taWord() : '';
            return '<button class="' + cls + (it.hid ? ' hidon' : '') + selCls('me', it) +
              '" style="--tc:' + tkInk(it) + '" type="button" data-o="me" data-i="' + i + '">' +
              tkSpine(it, it.no || i + 1) +
              '<span class="tk-face">' +
              (faceHTML(it, 'bx-th') || '<span class="bx-noimg">图不见了</span>') +
              '<span class="nm">' + XZ.esc(it.name) + '</span>' +
              (n > 1 ? '<i class="n">×' + n + '</i>' : '') +
              (who ? '<em class="who">' + XZ.esc(who) + '</em>' : '') + priceTag(it.p) +
              selCk('me', it) +
              '</span></button>';
          }).join('') + '</div>' + selBar('me') +
          '<p class="bx-shop-ft">' + XZ.ta('TA 每隔一阵会来抽一枚你的周边；点一枚格子可以改名、改价、换类目、换隐藏标记或下架') + '</p>';
        myZoneEl.querySelector('#bxAddBtn').addEventListener('click', openAdd);
        wireCells(myZoneEl, 'me');
        hydrate(myZoneEl);
      }

      /* ---------- 区四：杂物（TA 偷偷塞的）＝杂物册 ----------
         只列已经摸到过的；一件没摸到就整块空着，不提前剧透有什么。
         开关与概率在右上角设置里（XZ.boxJunkCfg / settings.junkOn·junkPct）。 */
      function paintJunk() {
        var g = XZ.boxRoot();
        var got = XZ.BOX_JUNK.filter(function (j) { return g.junk[j.id]; });
        if (!got.length) {
          junkEl.innerHTML = '<div class="sheet-empty"><p class="se-txt">还没有摸到过杂物。</p>' +
            '<span class="se-hint">拆盒时偶尔会从盒底摸出一件不属于周边的玩意儿——都是 ' +
            XZ.ta('TA 趁你不注意塞进去的') + '</span>' +
            '<button class="se-go" id="bxEmptyJunkGo" type="button">去拆一枚</button></div>';
          junkEl.querySelector('#bxEmptyJunkGo').addEventListener('click', function () { selectBoxTab('kuji'); });
          return;
        }
        var total = got.reduce(function (s, j) { return s + (g.junk[j.id].n || 1); }, 0);
        junkEl.innerHTML =
          '<div class="bx-shop-hd"><b>TA 塞进来的东西</b>' +
          '<span class="gp-stamp">' + got.length + ' / ' + XZ.BOX_JUNK.length + ' 种 · ' + total + ' 件</span></div>' +
          '<div class="bx-junk-grid">' + got.map(function (j) {
            var n = g.junk[j.id].n || 1;
            return '<button class="bx-junk" type="button" data-junk="' + XZ.esc(j.id) + '">' +
              '<span class="bj-em">' + XZ.esc(j.em) + '</span>' +
              '<span class="bj-nm">' + XZ.esc(j.n) + '</span>' +
              (n > 1 ? '<i class="bj-n">×' + n + '</i>' : '') + '</button>';
          }).join('') + '</div>' +
          '<p class="bx-shop-ft">' + XZ.ta('都是 TA 偷偷塞进来的') +
          '——不占额度、不花钱，也没有什么用处；点一件看看上面写了什么</p>';
        junkEl.querySelectorAll('[data-junk]').forEach(function (b) {
          b.addEventListener('click', function () {
            var j = XZ.BOX_JUNK.filter(function (x) { return x.id === b.getAttribute('data-junk'); })[0];
            if (!j) return;
            XZ.sheet(j.n,
              '<div class="junk-sheet"><span class="bj-em big">' + XZ.esc(j.em) + '</span>' +
              '<p class="junk-note">' + XZ.esc(XZ.ta(j.note, XZ.contactId())) + '</p>' +
              '<p class="bx-pay-note">' + XZ.ta('这东西是 TA 偷偷塞进盒底的。') + '</p></div>');
          });
        });
      }

      /* ---------- 四渠道（2026-11-21，用户口径「按 逛周边店 抽赏 线上购买 定制
         4种情况分开；设计就是一个普通吃谷人会做的；联系人是用户喜欢的角色，
         同样，用户是联系人喜欢的角色」）----------
         抽赏＝上面 kuji 那块（原「今日」）；这里画另外三条路＋各自的小票账：
         · 逛周边店：货架按类目陈列，点一件＝按价签买下（确定性）；TA 也常来这家店。
         · 线上购买：目录下单，付钱在先、货在后；我的包裹到了要亲手拆。
         · 定制：给要求、付制作费（默认价 ×2）、等工期。
         收到的都进同一本小票账（js/box.js 的 buyBook，by＋src 记谁哪条路买的）；
         TA 在途的单子由 buyTick 结算（到点自己拆），我的到点变 ready 等我亲手拆。 */
      function shopDay(ts) {
        var d = new Date(ts || 0);
        return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
      }
      function etaMin(ms) {
        var m = Math.max(1, Math.round((ms - Date.now()) / 60000));
        return '约 ' + m + ' 分钟';
      }
      function orderItems(o) {
        return (o && Array.isArray(o.items) && o.items.length) ? o.items : (o && o.gid ? [o] : []);
      }
      function orderName(o) {
        var its = orderItems(o);
        if (its.length > 1) return its[0].n + ' 等 ' + its.length + ' 件';
        return (its[0] && its[0].n) || o.n || o.cat || '周边';
      }
      function goodStatus(g, cid) {
        if (XZ.STORE_MORE.some(function (x) { return x.id === g.id; })) {
          var now = XZ.storeNowGoods(cid);
          if (!now || now.id !== g.id) return '未上架';
          return XZ.storeStockOf(cid, g.id) <= 0 ? '已售罄' : '本期限定';
        }
        if (g.pre) return '预售';
        if (g.ol) return '线上限定';
        return '现货';
      }
      var SRC_NAME = { store: '店里买的', online: '网上买的', custom: '定制的' };
      /* 一枚小票（收到的谷子）：字印＋名字＋价＋日期（＋谁买的）。
         点开看那天的话／定制要求。 */
      function recRow(e, withBy) {
        return '<button class="bx-junk" type="button" data-shop="' + XZ.esc(e.id) + '">' +
          '<span class="bx-art">' + XZ.goodsArtHTML(e, 'goods-art sm', e.em) +
          '<i class="bj-em mini">' + XZ.esc(e.em || '物') + '</i></span>' +
          '<span class="bj-nm">' + XZ.esc(e.n || '周边') +
          (withBy ? '<em class="bj-by">' + (e.by === 'me' ? '我' : XZ.ta('TA')) + '</em>' : '') + '</span>' +
          '<i class="bj-n">' + (e.p > 0 ? XZ.rpFen(e.p) : '免费') + '</i>' +
          '<span class="bj-day">' + shopDay(e.at) + '</span></button>';
      }
      /* 小票详情：来路／谁买的／日期／价，TA 那侧带 TA 的话，定制带要求。 */
      function openRec(cid, id) {
        var ent = XZ.shopOf(id, cid);
        if (!ent) return;
        var who = ent.by === 'me' ? '我' + (SRC_NAME[ent.src] || '买的') : XZ.ta('TA ' + (SRC_NAME[ent.src] || '买的'));
        var body = '<div class="junk-sheet">' +
          XZ.goodsArtHTML(ent, 'goods-art lg', ent.em) +
          (ent.by === 'ta' && ent.note ? '<p class="junk-note">' + XZ.esc(XZ.ta(ent.note, cid)) + '</p>' : '') +
          (ent.spec ? '<p class="junk-note">定制要求：' + XZ.esc(ent.by === 'ta' ? XZ.ta(ent.spec, cid) : ent.spec) + '</p>' : '') +
          '<p class="bx-pay-note">' + who + ' · ' + shopDay(ent.at) +
          ' · ' + (ent.p > 0 ? XZ.rpFen(ent.p) + (ent.by === 'ta' ? XZ.ta('（从 TA 自己的余额出的）') : '') : '没花钱') +
          '。' + XZ.ta('不是从你架上抽的——那条路归抽赏。') + '</p></div>';
        XZ.sheet(ent.n || '周边', body, function (bd) { hydrate(bd); });
      }
      /* 我的在途单（网上/定制共用一枚行）：在途报时间，到了给「拆包裹／取成品」。 */
      function myOrderRow(o) {
        var ready = o.status === 'ready' || Date.now() >= o.arriveAt;
        var nm = orderName(o);
        return '<div class="bx-ord' + (ready ? ' ready' : '') + '">' +
          XZ.goodsArtHTML(o, 'goods-art sm', o.em) +
          '<div class="bx-ord-main"><b>' + XZ.esc(nm) + '</b>' +
          '<span>' + (o.src === 'custom' ? '定制制作中' : (o.pre ? '预定做货中' : '包裹在路上')) +
          ' · ' + (ready ? '到了' : etaMin(o.arriveAt)) +
          (o.spec ? ' · ' + XZ.esc(o.spec) : '') + '</span></div>' +
          '<button class="bx-ord-detail" type="button" data-order-detail="' + XZ.esc(o.id) + '">详情</button>' +
          (ready ? '<button class="pbtn" type="button" data-open="' + XZ.esc(o.id) + '">' +
            (o.src === 'custom' ? '取成品' : '拆包裹') + '</button>' : '') +
          '</div>';
      }
      /* TA 的在途单（只报状态，不给动手处——TA 自己会拆）。 */
      function taOrderRow(o) {
        var nm = orderName(o);
        return '<div class="bx-ord ta">' +
          XZ.goodsArtHTML(o, 'goods-art sm', o.em) +
          '<div class="bx-ord-main"><b>' + XZ.esc(nm) + '</b>' +
          '<span>' + XZ.ta('TA 的') + (o.src === 'custom' ? '定制在做' : (o.pre ? '预定等发货' : '包裹在路上')) +
          ' · ' + (Date.now() >= o.arriveAt ? '到了，' + XZ.ta('TA 这一会儿就来拆') : etaMin(o.arriveAt)) +
          (o.spec ? ' · ' + XZ.esc(XZ.ta(o.spec)) : '') + '</span></div>' +
          '</div>';
      }
      function openOrderDetail(o) {
        if (!o) return;
        var ready = o.status === 'ready' || Date.now() >= o.arriveAt;
        var its = orderItems(o);
        var body = '<div class="order-detail">' +
          '<div class="order-detail-hd"><small>' + (o.src === 'custom' ? '定制订单' : '线上订单') + '</small>' +
          '<h3>' + XZ.esc(orderName(o)) + '</h3><span>' +
          (ready ? '已到货' : (o.src === 'custom' ? '制作中' : (o.pre ? '预定做货中' : '包裹在路上'))) +
          '</span></div>' +
          '<div class="order-detail-items">' + its.map(function (it) {
            return '<div class="order-detail-item">' + XZ.goodsArtHTML(it, 'goods-art sm', it.em) +
              '<div><b>' + XZ.esc(it.n || it.cat || '周边') + '</b>' +
              '<small>' + XZ.esc(it.cat || '') + (it.pre ? ' · 预定款' : '') + '</small></div>' +
              '<strong>' + (it.p > 0 ? XZ.rpFen(it.p) : '免费') + '</strong></div>';
          }).join('') + '</div>' +
          '<div class="order-detail-meta"><p><span>下单时间</span><b>' + shopDay(o.at) + '</b></p>' +
          '<p><span>' + (o.src === 'custom' ? '预计做好' : '预计到货') + '</span><b>' +
          (ready ? '已经到了' : etaMin(o.arriveAt)) + '</b></p>' +
          '<p><span>订单合计</span><b>' + (o.p > 0 ? XZ.rpFen(o.p) : '免费') + '</b></p></div></div>';
        XZ.sheet('订单详情', body, function (bd) { hydrate(bd); });
      }
      function emptyBox(txt, hint, btn) {
        return '<div class="sheet-empty"><p class="se-txt">' + txt + '</p>' +
          '<span class="se-hint">' + hint + '</span>' + (btn || '') + '</div>';
      }

      function buyStoreGood(g) {
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        XZ.confirm({
          title: '买下「' + g.n + '」？',
          body: '价签 ' + (g.p > 0 ? XZ.rpFen(g.p) : '免费') + ' · 余额 ' + balShort(w.my) +
            '。店里现货，付钱就走。',
          okText: '买 下'
        }).then(function (yes) {
          if (!yes) return;
          var got = XZ.storeBuyMe(cid, g.id);
          if (!got) { XZ.toast('这件下架了。'); return; }
          XZ.toast('买下了「' + g.n + '」' + (g.p > 0 ? '，花了 ' + XZ.rpFen(g.p) : '，没花钱'));
          paintStore(); paintTabs();
        });
      }
      function openShopDetail(g) {
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        var status = goodStatus(g, cid);
        var soldOut = status === '已售罄';
        var canBuy = status !== '未上架' && !soldOut;
        /* v123：货池里每件都有一句自己的话，之前只用于搜索匹配、页面上一个字没露。
           详情层先让这句话出场（仿宋一档，跟站里的白话注同一族），功能说明留下一句。 */
        var voice = g.note ? '<p class="shop-detail-voice">' + XZ.esc(g.note) + '</p>' : '';
        var body = '<div class="shop-detail">' +
          '<div class="shop-detail-art">' + XZ.goodsArtHTML(g, 'goods-art lg', g.em) + '</div>' +
          '<div class="shop-detail-copy"><small>' + XZ.esc(g.cat) + ' · ' + XZ.esc(status) + '</small>' +
          '<h3>' + XZ.esc(g.n) + '</h3>' + voice +
          '<p>' + (canBuy ? '买下后会落一张小票，也能摆进展柜。' :
            (soldOut ? '这一期没赶上，下一轮再来。可以先收藏，或排队等补货。' :
            '这一期过了，下回上架会告诉你。先收藏着也行。')) + '</p></div>' +
          '<div class="shop-detail-foot"><span>价签 <b>' +
          (g.p > 0 ? XZ.rpFen(g.p) : '免费') + '</b><small>余额 ' + balShort(w.my) + '</small></span>' +
          '<div class="shop-detail-acts">' +
          (canBuy ? '<button class="pbtn" type="button" data-shop-buy>买下来</button>' :
            (soldOut ? '<button class="pbtn" type="button" data-shop-queue>排队等补货</button>' :
            '<button class="pbtn" type="button" data-shop-alert>到货提醒</button>')) +
          '<button class="shop-fav-btn" type="button" data-shop-fav>收藏</button></div></div></div>';
        XZ.sheet('商品详情', body, function (bd) {
          hydrate(bd);
          var buy = bd.querySelector('[data-shop-buy]');
          var alertBtn = bd.querySelector('[data-shop-alert]');
          var queueBtn = bd.querySelector('[data-shop-queue]');
          var favBtn = bd.querySelector('[data-shop-fav]');
          function paintActions() {
            var fav = XZ.shopFavOn(cid, g.id);
            var alertOn = XZ.shopAlertOn(cid, g.id);
            var queued = XZ.shopQueueOn(cid, g.id);
            favBtn.classList.toggle('on', fav);
            favBtn.textContent = fav ? '已收藏' : '收藏';
            if (alertBtn) {
              alertBtn.classList.toggle('on', alertOn);
              alertBtn.textContent = alertOn ? '已开启提醒' : '到货提醒';
            }
            if (queueBtn) {
              queueBtn.classList.toggle('on', queued);
              queueBtn.textContent = queued ? '已排队' : '排队等补货';
            }
          }
          paintActions();
          if (buy) buy.addEventListener('click', function () {
            XZ.closeSheet();
            buyStoreGood(g);
          });
          if (alertBtn) alertBtn.addEventListener('click', function () {
            XZ.shopAlertToggle(cid, g.id);
            paintActions();
            XZ.toast(XZ.shopAlertOn(cid, g.id) ? '下一期上架时会提醒你' : '到货提醒已关掉');
          });
          if (queueBtn) queueBtn.addEventListener('click', function () {
            XZ.shopQueueToggle(cid, g.id);
            paintActions();
            XZ.toast(XZ.shopQueueOn(cid, g.id) ? '已加入补货队列' : '已退出补货队列');
          });
          favBtn.addEventListener('click', function () {
            XZ.shopFavToggle(cid, g.id);
            paintActions();
            XZ.toast(XZ.shopFavOn(cid, g.id) ? '已放进收藏' : '已从收藏移除');
          });
        });
      }

      /* —— 渠道一：逛周边店 —— */
      function storeMatch(g, cid) {
        var q = shopView.q.trim();
        if (q && !XZ.lang.match(g.n + ' ' + g.cat + ' ' + (g.note || ''), q)) return false;
        if (shopView.cat !== 'all' && (XZ.merchGroupOf(g.cat) || '其他') !== shopView.cat) return false;
        if (shopView.state === 'fav' && !XZ.shopFavOn(cid, g.id)) return false;
        if (shopView.state === 'limited' && !XZ.STORE_MORE.some(function (x) { return x.id === g.id; })) return false;
        return true;
      }
      function paintStoreToolsState() {
        var search = storeEl.querySelector('[data-shop-search]');
        var sort = storeEl.querySelector('[data-shop-sort]');
        if (search && document.activeElement !== search) search.value = shopView.q;
        if (sort) sort.value = shopView.sort;
        storeEl.querySelectorAll('[data-shop-state]').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-shop-state') === shopView.state);
        });
        storeEl.querySelectorAll('[data-shop-cat]').forEach(function (b) {
          b.classList.toggle('on', b.getAttribute('data-shop-cat') === shopView.cat);
        });
      }
      function paintStoreShelf() {
        var cid = XZ.contactId();
        var host = storeEl.querySelector('#bxStoreShelf');
        if (!host) return;
        var pool = XZ.SHOP_GOODS.slice();
        if (shopView.state === 'fav') {
          XZ.STORE_MORE.forEach(function (g) { if (XZ.shopFavOn(cid, g.id)) pool.push(g); });
        }
        var list = pool.filter(function (g) { return storeMatch(g, cid); });
        if (shopView.sort === 'priceAsc') list.sort(function (a, b) { return a.p - b.p; });
        else if (shopView.sort === 'priceDesc') list.sort(function (a, b) { return b.p - a.p; });
        else if (shopView.sort === 'name') list.sort(function (a, b) { return a.n.localeCompare(b.n, 'zh-CN'); });
        var byGrp = {};
        var owned = {};
        (XZ.cabShopOwned ? XZ.cabShopOwned(cid) : XZ.buyBook(cid)).forEach(function (e) {
          if (e && e.gid) owned[e.gid] = (owned[e.gid] || 0) + 1;
        });
        list.forEach(function (g) {
          var grp = XZ.merchGroupOf(g.cat) || '其他';
          (byGrp[grp] || (byGrp[grp] = [])).push(g);
        });
        var limited = XZ.storeNowGoods(cid);
        var showLimited = limited && storeMatch(limited, cid) && shopView.state !== 'fav';
        var limitedStock = showLimited ? XZ.storeStockOf(cid, limited.id) : 0;
        var limitedOwned = showLimited ? (owned[limited.id] || 0) : 0;
        var limitedState = limitedStock <= 0 ? '已售罄' : '仅剩 ' + limitedStock + ' 件';
        if (limitedOwned) limitedState += ' · 已拥有';
        var limitedHtml = showLimited
          ? '<div class="bx-limwrap' + (limitedStock <= 0 ? ' is-sold' : '') + '">' +
            '<div class="bx-lim-hd">本期限定<span class="bx-lim-note">' +
            (limitedStock <= 0 ? '这一期没赶上，下一轮再来' : '这一期没拿下，就得等下一轮') + '</span></div>' +
            '<button class="bx-limrow" type="button" data-buy="' + XZ.esc(limited.id) + '" aria-label="查看 ' + XZ.esc(limited.n) + '，' + XZ.esc(limitedState) + '">' +
            XZ.goodsArtHTML(limited, 'goods-art sm', limited.em) +
            '<div class="bx-lim-main"><b>' + XZ.esc(limited.n) + '</b><span>' +
            (limited.p > 0 ? XZ.rpFen(limited.p) : '免费') + ' · ' + XZ.esc(limitedState) + '</span></div>' +
            '<em class="bx-lim-mark">' + (limitedStock <= 0 ? '售罄' : '限定') + '</em></button></div>' : '';
        var shelf = Object.keys(byGrp).map(function (grp) {
          return '<div class="bx-shelf"><div class="bx-shelf-hd">' + XZ.esc(grp) + '</div><div class="bx-goods">' +
            byGrp[grp].map(function (g) {
              var st = goodStatus(g, cid), off = st === '未上架' || st === '已售罄';
              /* v122：货池里大多 n 与 cat 是同一句话（「亚克力立牌」／「亚克力立牌」），
                 第二行再写一遍纯属占位。空白差异（「PET 色纸」／「PET色纸」）也算同一句。 */
              var sameAsName = String(g.cat || '').replace(/\s+/g, '') === String(g.n || '').replace(/\s+/g, '');
              var ownedN = owned[g.id] || 0;
              var meta = ownedN ? '已拥有' + (ownedN > 1 ? ' · ' + ownedN + ' 件' : '') : (g.note || (sameAsName ? '' : g.cat));
              return '<button class="bx-good' + (off ? ' is-off' : '') + '" type="button" data-buy="' + XZ.esc(g.id) +
                '" aria-label="查看 ' + XZ.esc(g.n) + '">' +
                '<span class="bx-good-stage">' + XZ.goodsArtHTML(g, 'goods-art sm', g.em) +
                (off ? '<span class="bx-good-state">' + XZ.esc(st) + '</span>' : '') + '</span>' +
                '<span class="bx-good-body"><span class="bj-nm">' + XZ.esc(g.n) + '</span>' +
                (meta ? '<span class="bx-good-meta' + (ownedN ? ' is-owned' : '') + '"' +
                  (ownedN ? '' : ' title="' + XZ.esc(meta) + '"') + '>' + XZ.esc(meta) + '</span>' : '') +
                '<span class="bx-good-foot"><i class="bj-n">' + (g.p > 0 ? XZ.rpFen(g.p) : '免费') + '</i>' +
                '<span class="bx-good-plus" aria-hidden="true">查看</span></span></span></button>';
            }).join('') + '</div></div>';
        }).join('');
        var count = list.length + (showLimited ? 1 : 0);
        host.innerHTML = limitedHtml + (shelf || '<div class="sheet-empty"><p class="se-txt">没有找到合适的谷子</p>' +
          '<span class="se-hint">换个关键词或筛选条件试试</span>' +
          '<button class="pbtn" type="button" data-shop-reset>清空筛选</button></div>');
        var countEl = storeEl.querySelector('[data-shop-count]');
        if (countEl) countEl.textContent = '找到 ' + count + ' 件';
        paintStoreToolsState();
      }
      function paintStore() {
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        var groups = [];
        XZ.SHOP_GOODS.concat(XZ.STORE_MORE || []).forEach(function (g) {
          var grp = XZ.merchGroupOf(g.cat) || '其他';
          if (groups.indexOf(grp) < 0) groups.push(grp);
        });
        var rec = XZ.buyBook(cid).filter(function (e) { return e.src === 'store'; });
        var mine = rec.filter(function (e) { return e.by === 'me'; });
        var tas = rec.filter(function (e) { return e.by === 'ta'; });
        storeEl.innerHTML =
          '<div class="pcard shop-store">' +
          '<div class="pcard-hd">谷子店<span>货架 ' + XZ.SHOP_GOODS.length + ' 件 · 余额 ' + balShort(w.my) + '</span>' +
          '<button class="pbtn bx-hd-btn" type="button" data-arts>谷子图鉴</button></div>' +
          /* v121：页头只留一句——长解释挪到卡尾 hint，别让三块页头各占两行 */
          '<p class="bx-shop-note">现货看得见，按价签付钱就走；' + XZ.ta('TA 也常来。') + '</p>' +
          /* v119：筛选收成两行——第一行搜＋排，第二行状态丸＋分类丸同一行横滚；
             计数与重置降成一行细字，不再各占一整行控件。data-* 一个没动。 */
          '<div class="shop-tools">' +
          /* v202：分类丸被排序与状态丸挤到只剩 51px（实测），「全部分类」被切成半字。
             排序挪回第一行（搜索旁边），第二行放「状态丸 · 分类丸 · 结果」，分类丸拿回宽度。
             data-* 一个没动，只是行内次序重排。 */
          '<div class="shop-line1"><input class="input shop-search" type="search" placeholder="搜商品" data-shop-search>' +
          '<select class="shop-sort" data-shop-sort aria-label="商品排序">' +
          '<option value="default">默认排序</option><option value="priceAsc">价格从低到高</option>' +
          '<option value="priceDesc">价格从高到低</option><option value="name">按名称</option></select>' +
          '<div class="shop-resultline"><span data-shop-count></span><button type="button" data-shop-reset>重置</button></div></div>' +
          '<div class="shop-line2"><div class="shop-filterline">' +
          '<button type="button" data-shop-state="all">全部</button><button type="button" data-shop-state="limited">限定</button>' +
          '<button type="button" data-shop-state="fav">收藏</button></div>' +
          '<div class="shop-cats"><button type="button" data-shop-cat="all">全部分类</button>' +
          groups.map(function (grp) { return '<button type="button" data-shop-cat="' + XZ.esc(grp) + '">' + XZ.esc(grp) + '</button>'; }).join('') +
          '</div></div></div>' +
          '<div id="bxStoreShelf"></div>' +
          '<p class="hint">点一件先看商品详情，再决定买不买；买到的都在下面这摞小票里，也能摆进展柜</p></div>' +
          '<div class="pcard"><div class="pcard-hd">店里买到的<span>' + rec.length + ' 件 · 共 ' +
          XZ.rpFen(rec.reduce(function (s, e) { return s + (e.p || 0); }, 0)) + '</span>' +
          '<button class="pbtn bx-hd-btn" type="button" data-shop-go>' + XZ.ta('让 TA 去逛一次') + '</button></div>' +
          (mine.length ? '<div class="bx-grp-k">我买的</div><div class="bx-junk-grid">' +
            mine.map(function (e) { return recRow(e); }).join('') + '</div>' : '') +
          (tas.length ? '<div class="bx-grp-k">' + XZ.ta('TA 买的') + '</div><div class="bx-junk-grid">' +
            tas.map(function (e) { return recRow(e); }).join('') + '</div>' +
            '<p class="hint">' + XZ.ta('TA 自己逛店买的——不是从你架上抽的，钱也从 TA 自己的余额出') +
            '；点一件看看那天 TA 说了什么</p>' : '<p class="hint">' +
            XZ.ta('TA 还没在店里买过——每隔一阵会自己来逛，也可以点上面那枚，让 TA 现在去逛一次') + '</p>') +
          '</div>';
        paintStoreShelf();
      }
      /* ---------- 谷子图鉴（2026-11-21，默认图＋自传图）----------
         店＋网店每件谷子都在册：默认是站里那幅灰阶线稿，点开一件可以
         「上传自己的图」（media.pickImage 压缩落库，settings.shopArt 记裸钥匙）
         或「撤掉」回默认。 */
      function openArtOne(g) {
        var has = XZ.shopArtKey(g.id);
        var body = '<div class="junk-sheet art-one">' +
          '<div class="art-one-view">' + XZ.goodsArtHTML(g, 'goods-art lg', g.em) + '</div>' +
          '<p class="junk-note">' + XZ.esc(g.n) + (has ? ' · 已换成你自己的图' : ' · 站里默认的图') + '</p>' +
          '<button class="pbtn wide" id="artUp" type="button">' + (has ? '换一张自己的图' : '上传自己的图') + '</button>' +
          (has ? '<button class="pbtn wide ghost" id="artDel" type="button">撤掉，回默认的图</button>' : '') +
          '<p class="bx-pay-note">自己的图存在这台设备上；「谷子图鉴」里哪件换了图，店／网店／小票／聊天卡／展柜里都跟着换。</p>' +
          '</div>';
        XZ.sheet('谷子图鉴 · ' + g.n, body, function (bd) {
          hydrate(bd);            /* 层挂在 #app 上，不在 view 根里——图要自己水合 */
          bd.querySelector('#artUp').addEventListener('click', function () {
            if (!XZ.media || !XZ.media.pickImage) { XZ.toast('这台设备传不了图。'); return; }
            XZ.media.pickImage(function (r) {
              if (!r) return;
              if (r.inline || !r.key) { XZ.toast('这台设备存不下这张图。'); return; }
              XZ.shopArtSet(g.id, r.key);
              XZ.closeSheet(); XZ.closeSheet();
              paintStore(); paintOnline(); paintCustom(); paintTabs();
              XZ.toast('「' + g.n + '」换上你自己的图了。');
            }, function () { XZ.toast('这张图读不进来。'); });
          });
          var del = bd.querySelector('#artDel');
          if (del) del.addEventListener('click', function () {
            XZ.shopArtDel(g.id);
            XZ.closeSheet(); XZ.closeSheet();
            paintStore(); paintOnline(); paintCustom(); paintTabs();
            XZ.toast('「' + g.n + '」回到默认的图。');
          });
        });
      }
      function openArtBook() {
        var items = [];
        XZ.SHOP_GOODS.forEach(function (g) {
          items.push({ gid: g.id, n: g.n, em: g.em, cat: g.cat });
        });
        XZ.ONLINE_GOODS.forEach(function (g) {
          items.push({ gid: g.id, n: g.n, em: g.em, cat: g.cat });
        });
        (XZ.STORE_MORE || []).forEach(function (g) {
          items.push({ gid: g.id, n: g.n, em: g.em, cat: g.cat });
        });
        var body = '<div class="bx-artbook">' +
          '<p class="bx-pay-note">每件谷子都有一幅站里默认的图；看惯了也可以换成自己的——图存在这台设备上，哪件换了全站跟着换。</p>' +
          '<div class="bx-artgrid">' + items.map(function (g) {
            return '<button class="bx-artcell' + (XZ.shopArtKey(g.gid) ? ' custom' : '') +
              '" type="button" data-art="' + XZ.esc(g.gid) + '">' +
              XZ.goodsArtHTML(g, 'goods-art sm', g.em) +
              '<span class="bj-nm">' + XZ.esc(g.n) + '</span>' +
              (XZ.shopArtKey(g.gid) ? '<em class="bx-artmark">自定</em>' : '') + '</button>';
          }).join('') + '</div></div>';
        XZ.sheet('谷子图鉴', body, function (bd) {
          hydrate(bd);            /* 同上：层不在 view 根里 */
          bd.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('[data-art]') : null;
            if (!b) return;
            var g = XZ.goodsOf(b.getAttribute('data-art'));
            if (g) openArtOne(g);
          });
        });
      }
      storeEl.addEventListener('input', function (e) {
        if (e.target.matches && e.target.matches('[data-shop-search]')) {
          /* 2026-11-29 全站查同类：逐字重画货架（行数/高度跟着结果变），
             包 keepCaret 兜光标；组词收尾再补一次。 */
          var el = e.target;
          var run = function () { shopView.q = el.value; paintStoreShelf(); };
          if (XZ.keepCaret) XZ.keepCaret(el, run, e.isComposing);
          else if (!e.isComposing) run();
        }
      });
      storeEl.addEventListener('compositionend', function (e) {
        if (e.target.matches && e.target.matches('[data-shop-search]')) {
          shopView.q = e.target.value;
          paintStoreShelf();
        }
      });
      storeEl.addEventListener('change', function (e) {
        if (e.target.matches && e.target.matches('[data-shop-sort]')) {
          shopView.sort = e.target.value;
          paintStoreShelf();
        }
      });
      storeEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        var cid = XZ.contactId();
        if (b.hasAttribute('data-shop-reset')) {
          shopView = { q: '', cat: 'all', state: 'all', sort: 'default' };
          paintStoreShelf();
          return;
        }
        if (b.hasAttribute('data-shop-cat')) { shopView.cat = b.getAttribute('data-shop-cat'); paintStoreShelf(); return; }
        if (b.hasAttribute('data-shop-state')) { shopView.state = b.getAttribute('data-shop-state'); paintStoreShelf(); return; }
        if (b.hasAttribute('data-arts')) { openArtBook(); return; }
        if (b.hasAttribute('data-buy')) {
          var gd = XZ.goodsOf(b.getAttribute('data-buy'));
          if (gd) openShopDetail(gd);
          return;
        }
        if (b.hasAttribute('data-shop-go')) {
          var got = XZ.shopBuy(cid);
          if (!got) { XZ.toast(XZ.ta('TA 的余额不够买一件，先给他存点。', cid)); return; }
          var gd0 = XZ.goodsOf(got.gid);
          XZ.toast(XZ.ta('TA 逛回来了，买了一件「' + (gd0 ? gd0.n : '周边') + '」', cid));
          paintStore(); paintTabs();
          return;
        }
        var id = b.getAttribute('data-shop');
        if (id) openRec(cid, id);
      });

      /* —— 渠道三：线上购买 —— */
      function paintOnline() {
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        var os = XZ.ordersOf(cid);
        var mine = os.filter(function (o) { return o.src === 'online' && o.by === 'me'; });
        var tas = os.filter(function (o) { return o.src === 'online' && o.by === 'ta'; });
        var rec = XZ.buyBook(cid).filter(function (e) { return e.src === 'online'; });
        var mineRec = rec.filter(function (e) { return e.by === 'me'; });
        var tasRec = rec.filter(function (e) { return e.by === 'ta'; });
        var cart = XZ.shopCartList(cid);
        var qty = cart.reduce(function (s, it) { return s + it.q; }, 0);
        var total = XZ.shopCartTotal(cid);
        var cartBar = qty ? '<div class="cart-bar"><span>已选 <b>' + qty + '</b> 件 · ' +
          (total > 0 ? XZ.rpFen(total) : '免费') + '</span><button type="button" data-cart-clear>清空</button>' +
          '<button class="pbtn" type="button" data-cart-checkout>合并下单</button></div>' : '';
        onlineEl.innerHTML =
          '<div class="pcard">' +
          '<div class="pcard-hd">网上那家店<span>' + XZ.ONLINE_GOODS.length + ' 件 · 余额 ' + balShort(w.my) + '</span></div>' +
          '<p class="bx-shop-note">付钱在先，选好一起下单，到了亲手拆。</p>' +
          '<div class="bx-catalog">' + XZ.ONLINE_GOODS.map(function (g) {
            var q = 0;
            cart.forEach(function (it) { if (it.g.id === g.id) q = it.q; });
            return '<div class="bx-cat-row">' + XZ.goodsArtHTML(g, 'goods-art sm', g.em) +
              '<div class="bx-cat-main"><b>' + XZ.esc(g.n) +
              (g.pre ? '<em class="bx-ol pre">预定</em>' : '') +
              (g.ol ? '<em class="bx-ol">线上限定</em>' : '') + '</b>' +
              '<span>' + (g.p > 0 ? XZ.rpFen(g.p) : '免费') + '</span></div>' +
              /* v120：没选时只露一枚＋，− 与计数留在 DOM 里收起，选中了再展开 */
              '<div class="cart-stepper' + (q ? '' : ' is-zero') + '"><button type="button" data-cart-minus="' + XZ.esc(g.id) + '" aria-label="减少一件">−</button>' +
              '<span>' + q + '</span><button type="button" data-cart-plus="' + XZ.esc(g.id) + '" aria-label="增加一件">+</button></div></div>';
          }).join('') + '</div>' + cartBar +
          '<p class="hint">标「预定」的要等做货，「线上限定」只有这儿有；购物车按联系人保存，' +
          '合并下单后预定款与现货按整单较慢的时长一起等。</p></div>' +
          ((mine.length || tas.length) ? '<div class="pcard">' +
            '<div class="pcard-hd">在途的包裹<span>' + (mine.length + tas.length) + ' 单</span></div>' +
            mine.map(function (o) { return myOrderRow(o); }).join('') +
            tas.map(function (o) { return taOrderRow(o); }).join('') + '</div>' : '') +
          (rec.length ? '<div class="pcard">' +
            '<div class="pcard-hd">网上买到的<span>' + rec.length + ' 件</span></div>' +
            (mineRec.length ? '<div class="bx-grp-k">我买的</div><div class="bx-junk-grid">' +
              mineRec.map(function (e) { return recRow(e); }).join('') + '</div>' : '') +
            (tasRec.length ? '<div class="bx-grp-k">' + XZ.ta('TA 买的') + '</div><div class="bx-junk-grid">' +
              tasRec.map(function (e) { return recRow(e); }).join('') + '</div>' +
              '<p class="hint">' + XZ.ta('TA 网上买的都是你的谷子——到货 TA 自己拆，卡会落进聊天里') + '</p>' : '') +
            '</div>' : '');
      }
      onlineEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        var cid = XZ.contactId();
        var gid = b.getAttribute('data-cart-plus') || b.getAttribute('data-cart-minus');
        if (gid) {
          var q = 0;
          XZ.shopCartList(cid).forEach(function (it) { if (it.g.id === gid) q = it.q; });
          var plus = b.hasAttribute('data-cart-plus');
          XZ.shopCartSet(cid, gid, q + (plus ? 1 : -1));
          paintOnline();
          /* v123：整行刚被重画，按钮本身留不住 :active——给新那枚计数补一下弹动 */
          if (plus) {
            var nb = onlineEl.querySelector('[data-cart-plus="' + gid + '"]');
            var num = nb && nb.parentElement.querySelector('span');
            if (num) { num.classList.remove('qty-pop'); void num.offsetWidth; num.classList.add('qty-pop'); }
          }
          return;
        }
        if (b.hasAttribute('data-cart-clear')) {
          XZ.shopCartClear(cid);
          paintOnline();
          return;
        }
        if (b.hasAttribute('data-cart-checkout')) {
          var cart = XZ.shopCartList(cid);
          if (!cart.length) { XZ.toast('购物车还是空的。'); return; }
          var gids = [];
          cart.forEach(function (it) { for (var i = 0; i < it.q; i++) gids.push(it.g.id); });
          var count = cart.reduce(function (s, it) { return s + it.q; }, 0);
          var total = XZ.shopCartTotal(cid);
          var w = XZ.rpWallet(cid);
          var hasPre = cart.some(function (it) { return it.g.pre; });
          XZ.confirm({
            title: '合并下单 ' + count + ' 件？',
            body: cart.map(function (it) { return it.g.n + ' ×' + it.q; }).join('、') +
              '。合计 ' + (total > 0 ? XZ.rpFen(total) : '免费') + ' · 余额 ' + balShort(w.my) + '。' +
              (hasPre ? '里面有预定款，整单会按做货时长等待。' : '付款后包裹会在路上，到了亲手拆。'),
            okText: '合并下单'
          }).then(function (yes) {
            if (!yes) return;
            var o = XZ.onlineOrderMany(cid, gids);
            if (!o) { XZ.toast('购物车里有已下架的谷子。'); return; }
            XZ.shopCartClear(cid);
            XZ.toast('下单了 ' + count + ' 件——包裹在路上，到了记得拆');
            paintOnline(); paintTabs();
          });
          return;
        }
        var did = b.getAttribute('data-order-detail');
        if (did) {
          var ord = null;
          XZ.ordersOf(cid).forEach(function (o) { if (o.id === did) ord = o; });
          if (ord) openOrderDetail(ord);
          return;
        }
        var oid = b.getAttribute('data-open');
        if (oid) {
          var got = XZ.orderOpen(cid, oid);
          if (!got) { XZ.toast('还没到——再等等。'); return; }
          XZ.toast(got.count ? '拆开了 ' + got.count + ' 件谷子' : '拆开了——「' + (got.n || '周边') + '」到手');
          paintOnline(); paintTabs();
          return;
        }
        var id = b.getAttribute('data-shop');
        if (id) openRec(cid, id);
      });

      /* —— 渠道四：定制 —— */
      var cuCat = XZ.CUSTOM_CATS[0].cat;
      function paintCustom() {
        var cid = XZ.contactId();
        var w = XZ.rpWallet(cid);
        var os = XZ.ordersOf(cid);
        var mine = os.filter(function (o) { return o.src === 'custom' && o.by === 'me'; });
        var tas = os.filter(function (o) { return o.src === 'custom' && o.by === 'ta'; });
        var rec = XZ.buyBook(cid).filter(function (e) { return e.src === 'custom'; });
        var mineRec = rec.filter(function (e) { return e.by === 'me'; });
        var tasRec = rec.filter(function (e) { return e.by === 'ta'; });
        var fee = XZ.customFeeOf(cuCat);
        customEl.innerHTML =
          '<div class="pcard">' +
          '<div class="pcard-hd">定制<span>制作费＝默认价 ×' + Math.round(XZ.CUSTOM_FEE_PCT / 100) + ' · 余额 ' + balShort(w.my) + '</span></div>' +
          '<p class="bx-shop-note">给一句要求，付制作费，等工期，做出来是独一无二的一件。</p>' +
          '<div class="bx-cuform">' +
          '<div class="bx-grp-k">要做成什么</div>' +
          '<div class="bx-grps" id="cuCats">' + XZ.CUSTOM_CATS.map(function (c) {
            return '<button type="button" class="bx-chip sm' + (c.cat === cuCat ? ' on' : '') +
              '" data-cat="' + XZ.esc(c.cat) + '">' + XZ.esc(c.cat) + '<i>' +
              (c.cat === cuCat ? XZ.rpFen(fee) : XZ.rpFen(XZ.customFeeOf(c.cat))) + '</i></button>';
          }).join('') + '</div>' +
          '<label class="field"><span>想在上面印／写什么（必填）</span>' +
          '<input class="input" id="cuSpec" type="text" maxlength="40" placeholder="例：印一句「今天也要好好的」"></label>' +
          '<p class="bx-cost" id="cuFee">制作费 ' + XZ.rpFen(fee) + ' · 大约 ' + XZ.CUSTOM_MAKE_MIN[0] + '~' + XZ.CUSTOM_MAKE_MIN[1] + ' 分钟后做好</p>' +
          '<button class="send bx-draw" id="cuGo" type="button">下单定制</button>' +
          '</div>' +
          '</div>' +
          ((mine.length || tas.length) ? '<div class="pcard">' +
            '<div class="pcard-hd">在途的单子<span>' + (mine.length + tas.length) + ' 单</span></div>' +
            mine.map(function (o) { return myOrderRow(o); }).join('') +
            tas.map(function (o) { return taOrderRow(o); }).join('') +
            '</div>' : '') +
          (rec.length ? '<div class="pcard">' +
            '<div class="pcard-hd">定制得到的<span>' + rec.length + ' 件</span></div>' +
            (mineRec.length ? '<div class="bx-grp-k">我定制的</div>' +
              '<div class="bx-junk-grid">' + mineRec.map(function (e) { return recRow(e); }).join('') + '</div>' : '') +
            (tasRec.length ? '<div class="bx-grp-k">' + XZ.ta('TA 定制的') + '</div>' +
              '<div class="bx-junk-grid">' + tasRec.map(function (e) { return recRow(e); }).join('') + '</div>' +
              '<p class="hint">' + XZ.ta('TA 定制的都是印着你的那一件——做好了 TA 自己取，卡会落进聊天里') + '</p>' : '') +
            '</div>' : '');
      }
      customEl.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button') : null;
        if (!b) return;
        var cid = XZ.contactId();
        var cat = b.getAttribute('data-cat');
        if (cat) {
          /* 换品类要重画报价——先把已写的要求接住，重画完再放回去（别让人白打一遍字） */
          var inp0 = customEl.querySelector('#cuSpec');
          var saved = inp0 ? inp0.value : '';
          cuCat = cat;
          paintCustom();
          var inp = customEl.querySelector('#cuSpec');
          if (inp) { inp.value = saved; inp.focus({ preventScroll: true }); }
          return;
        }
        if (b.id === 'cuGo') {
          var inp2 = customEl.querySelector('#cuSpec');
          var spec = inp2 ? String(inp2.value || '').trim() : '';
          if (!spec) { XZ.toast('先写下想在上面印／写什么。'); if (inp2) inp2.focus(); return; }
          var o = XZ.customOrder(cid, cuCat, spec);
          if (!o) { XZ.toast('这件做不了。'); return; }
          XZ.toast('定制单下了——大约 ' + XZ.CUSTOM_MAKE_MIN[0] + '~' + XZ.CUSTOM_MAKE_MIN[1] + ' 分钟后做好');
          paintCustom(); paintTabs();
          return;
        }
        var did = b.getAttribute('data-order-detail');
        if (did) {
          var ord = null;
          XZ.ordersOf(cid).forEach(function (o) { if (o.id === did) ord = o; });
          if (ord) openOrderDetail(ord);
          return;
        }
        var oid = b.getAttribute('data-open');
        if (oid) {
          var got = XZ.orderOpen(cid, oid);
          if (!got) { XZ.toast('还没做好——再等等。'); return; }
          XZ.toast('取回了成品——「' + (got.n || '周边') + '」');
          paintCustom(); paintTabs();
          return;
        }
        var id = b.getAttribute('data-shop');
        if (id) openRec(cid, id);
      });

      /* ---------- 批量管理（2026-11-19）----------
         两架都能进：点「批量管理」后，点格子只勾选；底条给全选/改价/换类目/下架。
         改的都是同一份 boxPool（XZ.boxSet / XZ.boxDel），聊天卡与往盒照旧。 */
      function batchPrice(own) {
        var ids = selIds();
        if (!ids.length) { XZ.toast('先点几枚，再改价。'); return; }
        XZ.sheet('批量改价 · ' + ids.length + ' 枚',
          '<label class="field"><span>统一价（元，0＝免费）</span>' +
          '<input class="input" id="bxBpP" type="number" min="0" step="0.01" inputmode="decimal" value="0"></label>' +
          '<p class="bx-pay-note">只改这 ' + ids.length + ' 枚的价，名字、赏级、类目都不动。</p>' +
          '<button class="pbtn wide" id="bxBpOk" type="button">改成这个价</button>',
          function (bd) {
            bd.querySelector('#bxBpOk').addEventListener('click', function () {
              var fen = Math.round(parseFloat(bd.querySelector('#bxBpP').value || '0') * 100);
              if (!isFinite(fen) || fen < 0) fen = 0;
              ids.forEach(function (id) { XZ.boxSet(id, { p: fen }); });
              XZ.closeSheet();
              sel = null;
              if (own === 'ta') paintTaZone(); else paintMyZone();
              XZ.toast('这 ' + ids.length + ' 枚改成 ' + (fen ? XZ.rpFen(fen) : '免费') + '了。');
            });
          });
      }
      function batchCat(own) {
        var ids = selIds();
        if (!ids.length) { XZ.toast('先点几枚，再换类目。'); return; }
        XZ.sheet('批量换类目 · ' + ids.length + ' 枚',
          '<div id="bxBcCat"></div>' +
          '<p class="bx-pay-note">只有还没定价（0 元）的枚会套上该类目的默认价，已定价的不动。</p>',
          function (bd) {
            bd.querySelector('#bxBcCat').appendChild(catBlock('', function (c) {
              var def = XZ.merchPriceOf(c);
              var pool = XZ.boxPool(own);
              ids.forEach(function (id) {
                var it = pool.filter(function (x) { return x && x.id === id; })[0];
                XZ.boxSet(id, { cat: c, p: it && it.p > 0 ? it.p : def });
              });
              XZ.closeSheet();
              sel = null;
              if (own === 'ta') paintTaZone(); else paintMyZone();
              XZ.toast('这 ' + ids.length + ' 枚归到「' + c + '」了。');
            }));
          });
      }
      function batchDel(own) {
        var ids = selIds();
        if (!ids.length) { XZ.toast('先点几枚，再下架。'); return; }
        XZ.confirm({
          title: '下架这 ' + ids.length + ' 枚？',
          body: '从架上取下后，之前拆到的聊天卡与往盒记录都照留；这一步不退款。',
          okText: '下 架', danger: true
        }).then(function (yes) {
          if (!yes) return;
          ids.forEach(function (id) { XZ.boxDel(id); });
          sel = null;
          if (own === 'ta') paintTaZone(); else paintMyZone();
          XZ.toast('下架了 ' + ids.length + ' 枚。');
        });
      }

      function wireCells(zoneEl, own) {
        /* 收集册筛选条：状态/赏级/排序，改完只重画这一区 */
        if (own === 'ta') {
          var fl = zoneEl.querySelector('#bxFilters');
          if (fl) {
            fl.addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('button[data-fg]') : null;
              if (!b) return;
              filt.got = b.getAttribute('data-fg');
              paintTaZone();
            });
            var ft = fl.querySelector('[data-ftier]');
            if (ft) ft.addEventListener('change', function () { filt.tier = this.value; paintTaZone(); });
            var fs = fl.querySelector('[data-fsort]');
            if (fs) fs.addEventListener('change', function () { filt.sort = this.value; paintTaZone(); });
          }
        }
        var sbtn = zoneEl.querySelector('[data-sel]');
        if (sbtn) sbtn.addEventListener('click', function () {
          sel = (sel && sel.own === own) ? null : { own: own, ids: {} };
          /* 进/出批量只改变这一架的结构（底条、区头按钮），别的区块没变 */
          if (own === 'ta') paintTaZone(); else paintMyZone();
        });
        var bar = zoneEl.querySelector('[data-selbar]');
        if (bar) bar.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('button[data-sa]') : null;
          if (!b) return;
          var act = b.getAttribute('data-sa');
          if (act === 'done') { sel = null; if (own === 'ta') paintTaZone(); else paintMyZone(); return; }
          if (act === 'all') {
            /* 只全选当前筛选下看得见的（taVisible），别把筛掉的也勾上 */
            var all = own === 'ta' ? taVisible.slice()
              : XZ.boxPool(own).filter(Boolean).map(function (it) { return it.id; });
            var full = selIds().length === all.length;
            sel.ids = {};
            if (!full) all.forEach(function (id) { sel.ids[id] = 1; });
            syncSelUI(zoneEl, own);
            return;
          }
          if (act === 'price') batchPrice(own);
          if (act === 'cat') batchCat(own);
          if (act === 'del') batchDel(own);
        });
        zoneEl.querySelectorAll('.bx-c').forEach(function (b) {
          b.addEventListener('click', function () {
            var pool = XZ.boxPool(b.dataset.o === 'ta' ? 'ta' : 'me');
            var it = pool[Number(b.dataset.i)];
            /* 批量管理模式：点格子只勾选/取消，不打开编辑层 */
            if (sel && sel.own === own) {
              if (!it) return;
              if (sel.ids[it.id]) delete sel.ids[it.id];
              else sel.ids[it.id] = 1;
              syncSelUI(zoneEl, own);
              return;
            }
            /* 盲盒感：TA 架上还没拆的暗格不给开编辑（开了就露底了） */
            if (own === 'ta' && b.classList.contains('off')) {
              XZ.toast('这枚还没拆——拆中之后才看得到它。');
              return;
            }
            if (it) openEdit(it);
          });
        });
      }

      /* ---------- 往盒不再占页内区块（2026-11-19 tag 分类）----------
         行画法仍是模块级 archRow，只在独立记录页 #/box/log 用。 */

      /* ---------- 催我上架（2026-11-19）----------
         账在 js/box.js 的 XZ.boxUrgeTick（8~48 小时一钟，架空才催）。
         页内提示条只在 mode 为 page/both、且今天还没点过「知道了」时出现；
         形制与 .bx-hero 同一张纸，不加任何彩色。 */
      var URGE_OPTS = [
        { v: 'off', n: '关', d: '安静上架，TA 不催' },
        { v: 'page', n: '页内提示', d: '只在周边页顶部出一条' },
        { v: 'chat', n: '聊天里说', d: 'TA 在聊天里开口催' },
        { v: 'both', n: '两者都要', d: '聊天说一句 ＋ 页内留条' }
      ];
      function urgeDay() {
        var d = new Date();
        return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      }
      function urgeMode() {
        var s = XZ.data.settings || (XZ.data.settings = {});
        return s.urgeMode || 'page';
      }
      function paintUrge() {
        var el = root.querySelector('#bxUrge');
        if (!el) return;
        var s = XZ.data.settings || {};
        var m = s.urgeMode || 'page';
        var show = (m === 'page' || m === 'both') && XZ.permOn('box') && s.urgeAt && s.urgeSeen !== urgeDay();
        if (!show) { el.hidden = true; el.innerHTML = ''; return; }
        el.hidden = false;
        el.innerHTML = '<p>' + XZ.esc(XZ.ta('TA 说架上有点空，想看你再摆几枚')) + '</p>' +
          '<button type="button" class="go" data-urge-go>去上架</button>' +
          '<button type="button" data-urge-x>知道了</button>';
      }
      function openBoxMore() {
        var unread = XZ.shopNoticeUnread(XZ.contactId());
        var body = '<div class="box-more">' +
          '<button class="box-more-row" type="button" data-box-notices>' + ICO_NOTICE +
          '<span><b>周边消息</b><small>到货与补货提醒' + (unread ? ' · ' + unread + ' 条未读' : '') + '</small></span><em>›</em></button>' +
          '<button class="box-more-row" type="button" data-box-set>' + XZ.icon.gear +
          '<span><b>周边设置</b><small>抽赏节奏、提醒与外观</small></span><em>›</em></button>' +
          '<button class="box-more-row" type="button" data-box-rec>' + XZ.icon.history +
          '<span><b>购买与拆赏记录</b><small>小票、包裹与往盒</small></span><em>›</em></button></div>';
        XZ.sheet('更多', body, function (bd) {
          var notices = bd.querySelector('[data-box-notices]');
          var set = bd.querySelector('[data-box-set]');
          var rec = bd.querySelector('[data-box-rec]');
          if (notices) notices.addEventListener('click', function () { XZ.closeSheet(); location.hash = '#/box/notices'; });
          if (set) set.addEventListener('click', function () { XZ.closeSheet(); openBoxSettings(); });
          if (rec) rec.addEventListener('click', function () { XZ.closeSheet(); location.hash = '#/box/log'; });
        });
      }
      /* 抽周边自己的设置层（催我上架 ＋ 盒里的意外）。
         开关立即落账，顺手重画提示条——不必等下一次整页重画。 */
      function openBoxSettings() {
        var m = urgeMode();
        var jc = XZ.boxJunkCfg();
        var pc = XZ.boxPayCfg();
        var JP = [5, 10, 15, 25, 40];
        if (JP.indexOf(jc.pct) < 0) JP.push(jc.pct);
        JP.sort(function (a, b) { return a - b; });
        /* 设置分三节折叠（2026-11-20）：付款形式默认展开，其余收起——
           一屏滚到底太累，先看标题再点开。 */
        var body = '<details class="bx-sec" open><summary>付款形式<small>' +
          XZ.esc('抽之前怎么算钱') + '</small></summary>' +
          /* 付款形式（2026-11-20 用户口径）：两档随时切换、我拆/TA 拆两方向通用 */
          '<div class="seg bx-junk-opts" id="bxPayMode">' +
          '<button type="button" data-v="draw"' + (pc.mode === 'draw' ? ' class="on"' : '') + '>抽到才付<i>按枚价</i></button>' +
          '<button type="button" data-v="pre"' + (pc.mode === 'pre' ? ' class="on"' : '') + '>抽前付·按抽数算<i>一抽一口价</i></button>' +
          '</div>' +
          '<div class="row" id="bxPayPriceRow"><span class="k">单抽价<small>' +
          XZ.esc(XZ.ta('抽之前先付钱，一抽收这么多，拆到哪枚都一样；我拆 TA 的周边和 TA 来抽都按这个算。')) +
          '</small></span><input class="input" id="bxPayPrice" type="number" min="0" step="0.01" inputmode="decimal" value="' + (pc.fen / 100).toFixed(2) + '"></div>' +
          '<p class="bx-urge-note">「抽到才付」＝原状：拆到哪枚按那枚的价付（指定赏级另加指定费）。改完立刻生效。</p>' +
          '</details>' +
          /* 节标题已经叫「催我上架」，下面不再摆一行同名标签（2026-11-21 用户报
             「弹窗里字重复」——summary 与 .k 上下叠同一个词）；说明并进 summary 那一行。 */
          '<details class="bx-sec"><summary>催我上架<small>' +
          XZ.esc(XZ.ta('TA 会隔一阵提醒你给「我的周边」补几枚；架上有货时不催。')) +
          '</small></summary>' +
          '<div class="seg bx-urge-opts" id="bxUrgeMode">' + URGE_OPTS.map(function (o) {
            return '<button type="button" data-v="' + o.v + '"' + (m === o.v ? ' class="on"' : '') + '>' +
              o.n + '<i>' + o.d + '</i></button>';
          }).join('') + '</div>' +
          /* 形式预览（2026-11-19 晚）：与「回复设置 → 出现形式」同一副——
             选哪档当场看长什么样；预览里的按钮只是画着，点不动。 */
          '<div class="pv-slot" id="bxUrgePv">' + XZ.noticePreviewHTML('urgeMode', m) + '</div>' +
          '<p class="bx-urge-note">默认「页内提示」。提醒由概率决定，不掐点刷屏；改完立刻生效。</p>' +
          '</details>' +
          /* 盒里的意外：开关 ＋ 触发概率（都落在 settings，老档缺键＝开·15%） */
          '<details class="bx-sec"><summary>盒里的意外<small>' +
          XZ.esc('开关与概率') + '</small></summary>' +
          '<div class="row"><span class="k">' + XZ.ta('TA 偷偷塞东西') +
          '<small>' + XZ.esc(XZ.ta('拆盒时偶尔从盒底摸出一件不属于周边的玩意儿，或者机器出点小故障。不占额度、不扣钱。')) +
          '</small></span><input type="checkbox" class="sw" id="bxJunkOn"' + (jc.on ? ' checked' : '') + '></div>' +
          '<div class="seg bx-junk-opts" id="bxJunkPct">' + JP.map(function (p) {
            return '<button type="button" data-v="' + p + '"' + (jc.pct === p ? ' class="on"' : '') + '>' + p + '%</button>';
          }).join('') + '</div>' +
          '<p class="bx-urge-note">' + XZ.esc(XZ.ta('概率按每一次拆盒算（连抽也只掷一次）。摸到的东西会收进「杂物」册里。')) + '</p>' +
          '</details>';
        XZ.sheet('周边 · 设置', body, function (bd) {
          var seg = bd.querySelector('#bxUrgeMode');
          seg.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            var v = b.getAttribute('data-v');
            var s = XZ.data.settings || (XZ.data.settings = {});
            s.urgeMode = v;
            if (v === 'off') s.urgeAt = 0;
            XZ.save();
            seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            var pv = bd.querySelector('#bxUrgePv');
            if (pv) pv.innerHTML = XZ.noticePreviewHTML('urgeMode', v);
            paintUrge();
            var hit = URGE_OPTS.filter(function (o) { return o.v === v; })[0];
            XZ.toast('「催我上架」已设为：' + (hit ? hit.n : ''));
          });
          /* 付款形式：档位切换＋单抽价（元→分）。抽到才付时单价一排淡下去，仍可先填好 */
          var paySeg = bd.querySelector('#bxPayMode');
          var priceRow = bd.querySelector('#bxPayPriceRow');
          var priceIn = bd.querySelector('#bxPayPrice');
          function syncPay() { priceRow.classList.toggle('dim', pc.mode !== 'pre'); }
          syncPay();
          paySeg.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            var v = b.getAttribute('data-v');
            var s = XZ.data.settings || (XZ.data.settings = {});
            s.boxPayMode = (v === 'pre') ? 'pre' : 'draw';
            pc.mode = s.boxPayMode;
            XZ.save();
            paySeg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            syncPay();
            paintDrawBtn();   /* 头卡下方的「本次花费」跟着换口径 */
            XZ.toast(v === 'pre'
              ? '付款形式：抽前付·按抽数算——一抽一口价，抽之前先付钱。'
              : '付款形式：抽到才付——拆到哪枚按那枚的价付。');
          });
          priceIn.addEventListener('change', function () {
            var fen = Math.round(parseFloat(priceIn.value || '0') * 100);
            if (!(fen >= 0)) fen = 0;
            var s = XZ.data.settings || (XZ.data.settings = {});
            s.boxDrawPrice = fen;
            pc.fen = fen;
            priceIn.value = (fen / 100).toFixed(2);
            XZ.save();
            paintDrawBtn();
            XZ.toast('单抽价：' + XZ.rpFen(fen) + '。');
          });
          /* 盒里的意外：开关 ＋ 概率；关掉时概率一排淡下去，仍可先调好 */
          var onEl = bd.querySelector('#bxJunkOn');
          var pctSeg = bd.querySelector('#bxJunkPct');
          function syncJunk() { pctSeg.classList.toggle('dim', !onEl.checked); }
          syncJunk();
          onEl.addEventListener('change', function () {
            var s = XZ.data.settings || (XZ.data.settings = {});
            s.junkOn = !!onEl.checked;
            XZ.save();
            syncJunk();
            XZ.toast(onEl.checked ? '「盒里的意外」已打开。' : '「盒里的意外」已关闭。');
          });
          pctSeg.addEventListener('click', function (e) {
            var b = e.target.closest ? e.target.closest('button') : null;
            if (!b) return;
            if (!onEl.checked) { XZ.toast('先把「TA 偷偷塞东西」打开。'); return; }
            var v = Number(b.getAttribute('data-v'));
            if (!(v >= 0 && v <= 100)) return;
            var s = XZ.data.settings || (XZ.data.settings = {});
            s.junkPct = v;
            XZ.save();
            pctSeg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            XZ.toast('「盒里的意外」触发概率：' + v + '%');
          });
        });
      }

      /* 柜子的「新」标 2026-11-20 夜跟着入口一起搬到抽屉顶栏那枚展柜钮上
         （XZ.openDrawer 里读 XZ.cabNewCount 加 .is-new），页内不再留一份。 */
      /* xz:data 每存一次档就派一遍：周边页十一张大面板全 innerHTML 太浪费
         （走一遍 hydrate 还得重取一遍图）。只把这一页真读的那几本账拍成一枚
         便宜的指纹，没变就不重画。paintAll 末尾自己刷新指纹，页内手动重画
         之后紧跟着的那次 xz:data 就不会再画第二遍。 */
      function boxSig() {
        var d = XZ.data || {}, s = d.settings || {};
        return JSON.stringify([
          XZ.contactId(),
          d.boxes || {}, d.boxPool || [], d.boxArchive || [],
          d.myShopGoods || [], d.cabinet || {},
          s.boxDrawPrice, s.boxPayMode, s.junkOn, s.junkPct, s.shopArt,
          s.urgeMode, s.urgeAt, s.urgeSeen, s.urgeNextAt,
          s.rpWallet
        ]);
      }
      var boxSigLast = '';
      function paintAll() {
        paintUrge(); paintHero(); paintTaZone(); paintMyZone(); paintJunk();
        paintDrawBtn(); paintTabs(); paintStore(); paintOnline(); paintCustom(); hydrate();
        boxSigLast = boxSig();
      }

      /* 重开一盒：二次确认后把这个池整批下架（没拆的一起作废，已拆记录清零），
         聊天卡与流水照留，额度钱包都不动。 */
      function resetBox(own) {
        var side = own === 'ta' ? 'ta' : 'me';
        if (!XZ.boxPool(side).length) { XZ.toast('这一架已经空了。'); return; }
        var left = XZ.boxAvail(side).length;
        XZ.confirm({
          title: side === 'ta' ? '重开 TA 的这盒' : '重开我的这盒',
          body: left
            ? '这一盒还有 ' + left + ' 枚没拆——剪开封条重开，它们会一起作废（拆过的记录进流水，聊天卡照留）。'
            : '这一盒已经拆完了。剪开旧封条、贴上新封条：架子清空、收集数归零，接着摆新的一批？',
          okText: '剪 开 封 条', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var n = XZ.boxReset(side);
          drawTier = '';                    /* 旧盒的赏级可能已经没了，选赏归零 */
          paintAll();
          flashStamp();
          XZ.toast('旧盒已封存（' + n + ' 枚）——新盒空着，随时可以摆。');
        });
      }

      /* 整盒改价：整架一个价或按类目默认价，只动价格 */
      function openReprice(own) {
        var side = own === 'ta' ? 'ta' : 'me';
        var n = XZ.boxPool(side).length;
        if (!n) { XZ.toast('这一架已经空了。'); return; }
        var byCat = false;
        XZ.sheet('整盒改价 · ' + (side === 'ta' ? XZ.ta('TA 的周边') : '我的周边'),
          '<p class="bx-pay-note">整架 ' + n + ' 枚一起改；只动价格，名字、赏级、隐藏标记都不动。</p>' +
          '<div class="seg bx-poolseg" id="bxRpMode">' +
          '<button type="button" data-v="one" class="on">统一一个价</button>' +
          '<button type="button" data-v="cat">按类目默认价</button></div>' +
          '<label class="field" id="bxRpField"><span>价格（元，0＝免费）</span>' +
          '<input class="input" id="bxRpP" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0"></label>' +
          '<button class="pbtn wide" id="bxRpOk" type="button">整 架 改 价</button>',
          function (bd) {
            var field = bd.querySelector('#bxRpField');
            var seg = bd.querySelector('#bxRpMode');
            seg.addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('button') : null;
              if (!b) return;
              byCat = b.dataset.v === 'cat';
              seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
              field.style.display = byCat ? 'none' : '';
            });
            bd.querySelector('#bxRpOk').addEventListener('click', function () {
              var fen = byCat ? 0 : Math.round(parseFloat(bd.querySelector('#bxRpP').value || '0') * 100) || 0;
              if (fen < 0) fen = 0;
              XZ.closeSheet();
              var k = XZ.boxReprice(side, fen, byCat);
              paintAll();
              XZ.toast('整架 ' + k + ' 枚' + (byCat ? '按类目默认价改好了。' : '都改成了 ' +
                (fen > 0 ? XZ.rpFen(fen) : '免费') + '。'));
            });
          });
      }

      /* ---------- 付款方 toggle ＋ 抽什么赏 chips：共用一路点击委托 ---------- */
      /* 这次要花多少（2026-11-20）：两档付款形式一字排开——
         pre＝单抽价×枚数（指定赏再加指定费），draw＝按枚价结算不预估。 */
      function costText(n) {
        var pc = XZ.boxPayCfg();
        if (pc.mode === 'pre') {
          var fee = drawTier ? XZ.boxTierFee(pc.fen, drawTier) : 0;
          var each = pc.fen + fee;
          return '单抽价 ' + XZ.rpFen(each) + (fee ? '（含指定费 ' + XZ.rpFen(fee) + '）' : '') +
            (n > 1 ? ' × ' + n + ' ＝ ' + XZ.rpFen(each * n) : '');
        }
        return drawTier
          ? '抽到才付：按那枚的枚价 ＋ ' +
            (drawTier === 'FIN' ? XZ.BOX_FIN_FEE_PCT : XZ.BOX_TIER_FEE_PCT) + '% 指定费'
          : '抽到才付：拆到哪枚按那枚的枚价算';
      }
      function paintDrawBtn() {
        var btn = root.querySelector('#bxDraw');
        if (!btn) return;
        var g = XZ.boxRoot();
        /* 指定的赏被拆空了：退回全随机（chips 里已经没有这一档了） */
        if (drawTier && !XZ.boxAvail('ta', drawTier).length) drawTier = '';
        var avail = XZ.boxAvail('ta');
        var tierLeft = drawTier ? XZ.boxAvail('ta', drawTier).length : avail.length;
        var left = Math.max(0, Math.min(g.left, tierLeft));
        var costEl = root.querySelector('#bxCost');
        var goEl = root.querySelector('#bxKujiGo');
        if (!avail.length) {
          btn.textContent = '这一盒空了，等下一批';
          btn.classList.add('is-done');
          if (costEl) costEl.hidden = true;
          if (goEl) goEl.hidden = false;
          return;
        }
        if (goEl) goEl.hidden = true;
        if (!g.left) {
          btn.textContent = '今天拆到这儿了，零点再来';
          btn.classList.add('is-done');
          if (costEl) costEl.hidden = true;
          return;
        }
        btn.classList.remove('is-done');
        /* 连抽/指定的即时说明：额度、赏级余量不够时当场点明，别等拆到一半停 */
        var note = '';
        if (drawTier && tierLeft < multiN) note = '（' + XZ.tierName(drawTier) + '只剩 ' + tierLeft + ' 枚）';
        else if (multiN > avail.length) note = '（盒里只剩 ' + avail.length + ' 枚）';
        else if (multiN > g.left) note = '（额度只剩 ' + g.left + ' 枚）';
        if (multiN > 1) {
          btn.textContent = (drawTier ? '指定' + XZ.tierName(drawTier) + ' 连拆 ' : '连拆 ') + left + ' 枚' + note;
        } else {
          btn.textContent = drawTier ? '指定拆 ' + XZ.tierName(drawTier)
            : (avail.length === 1 ? XZ.ta('拆最后一枚 TA 的周边') : XZ.ta('拆一枚 TA 的周边'));
          if (note) btn.textContent += note;
        }
        if (costEl) {
          costEl.hidden = false;
          costEl.textContent = costText(left);
        }
        /* 端盒钮：照价拆走剩下的全部（不走额度）；余量 <3 不给按 */
        var ba = root.querySelector('#bxBuyAll');
        if (ba) {
          var cfgAll = XZ.boxPayCfg();
          if (avail.length >= 3) {
            var sumAll = 0;
            avail.forEach(function (it) { sumAll += (cfgAll.mode === 'pre') ? cfgAll.fen : (it.p || 0); });
            ba.hidden = false;
            ba.textContent = '端盒 · 照价拆走剩下的 ' + avail.length + ' 枚（约 ' + XZ.rpFen(sumAll) + '）';
          } else ba.hidden = true;
        }
      }
      root.addEventListener('click', function (e) {
        if (!e.target || !e.target.closest) return;
        /* 头卡「?」：玩法一句话展开／收起（默认收起） */
        if (e.target.closest('[data-help]')) {
          helpOpen = !helpOpen;
          paintHero();
          return;
        }
        var ca = e.target.closest('[data-cab-add]');
        if (ca) {
          var cid = XZ.contactId();
          var cidItem = ca.getAttribute('data-cab-add');
          if (!XZ.cabPlace(cid, cidItem)) { XZ.toast('柜子满了，先收一件。'); return; }
          XZ.go('cabinet');
          return;
        }
        var rst = e.target.closest('.bx-reset');
        if (rst) { resetBox(rst.dataset.o); return; }
        var rp = e.target.closest('.bx-reprice');
        if (rp) { openReprice(rp.dataset.o); return; }
        var mn = e.target.closest('.bx-multi button');
        if (mn) {
          multiN = Number(mn.dataset.n) || 1;
          root.querySelectorAll('#bxMulti button').forEach(function (x) { x.classList.toggle('on', x === mn); });
          paintDrawBtn();
          return;
        }
        var to = e.target.closest('[data-tier-open]');
        if (to) { openTierSheet(); return; }
        var b = e.target.closest('.bx-pay button');
        if (!b) return;
        var seg = b.closest('.bx-pay');
        /* 只有我拆 TA 的周边有付款方选择；TA 拆我的周边固定花 TA 自己的余额 */
        if (seg.dataset.pay !== 'payMe') return;
        XZ.boxRoot().payMe = b.dataset.v === 'ta' ? 'ta' : 'me';
        XZ.touch();
        paintHero();
      });

      /* ---------- 类目两级选择器（批量 sheet 与编辑 sheet 共用） ---------- */
      function catBlock(cur, onPick) {
        var groups = Object.keys(XZ.MERCH_CATS);
        var grp = XZ.merchGroupOf(cur) || groups[0];
        var el = document.createElement('div');
        el.className = 'bx-cats';
        function paint() {
          el.innerHTML =
            '<div class="bx-grps">' + groups.map(function (gn) {
              return '<button type="button" class="bx-chip' + (gn === grp ? ' on' : '') + '" data-g="' + XZ.esc(gn) + '">' + XZ.esc(gn) + '</button>';
            }).join('') + '</div>' +
            '<div class="bx-grps">' + XZ.MERCH_CATS[grp].map(function (pair) {
              return '<button type="button" class="bx-chip sm' + (pair[0] === cur ? ' on' : '') + '" data-c="' + XZ.esc(pair[0]) + '">' +
                XZ.esc(pair[0]) + '<i>' + XZ.rpFen(pair[1]) + '</i></button>';
            }).join('') + '</div>';
          el.querySelectorAll('[data-g]').forEach(function (b) {
            b.addEventListener('click', function () { grp = b.dataset.g; paint(); });
          });
          el.querySelectorAll('[data-c]').forEach(function (b) {
            b.addEventListener('click', function () { onPick(b.dataset.c); });
          });
        }
        paint();
        return el;
      }

      /* ---------- 批量上架 sheet ----------
         抽数口径（题字 2026-11-20 改「抽数」）：按赏分批传图——选一个赏级（默认模板给数量）、
         数量可改、图必须**正好**选够这个赏的数量才能生成（一枚＝一张图，
         同一个赏里可以有 N 种不同样式）；名字自己取（不填沿用类目名，多枚自动带序号）；
         「自动」与「TA 随机归入」按模板比例整批配赏级，不满意上架后点格子改。 */
      /* v121：空态那枚引导钮可以指定落到哪个架（抽赏／我抽 TA 都拆 TA 的架） */
      function openAdd(pool) {
        var st = { imgs: [], pool: pool === 'ta' ? 'ta' : 'me', mode: 'fix', cat: '', p: 0, tier: '', qty: 1, fin: -1, cutted: {}, cutting: false };
        XZ.sheet('批量上架周边',
          '<button class="bx-pick" id="bxPickBtn" type="button"><span class="bx-pick-ph">选图（可多选）</span></button>' +
          '<div class="bx-thumbs" id="bxThumbs"></div>' +
          '<button class="pbtn wide" id="bxCutAll" type="button" hidden>一键智能去背</button>' +
          '<div class="dm-sec">上 到 哪 个 架</div>' +
          '<div class="seg bx-poolseg" id="bxPoolSeg">' +
          '<button type="button" data-v="me" class="on">我的周边<i>' + XZ.ta('TA 来抽') + '</i></button>' +
          '<button type="button" data-v="ta">TA 的周边<i>我来抽</i></button>' +
          '</div>' +
          '<div id="bxModeRow">' +
          '<div class="dm-sec">归 入 方 式</div>' +
          '<div class="seg bx-poolseg" id="bxModeSeg">' +
          '<button type="button" data-v="fix" class="on">我固定归入</button>' +
          '<button type="button" data-v="rand">TA 随机归入</button>' +
          '</div></div>' +
          '<div id="bxCatWrap"></div>' +
          '<label class="field" id="bxNameField"><span>名字（自己给这批赏取一个，不填就用类目名）</span>' +
          '<input class="input" id="bxAddName" maxlength="12" placeholder="不填就用类目名"></label>' +
          '<label class="field"><span>价格（元，0＝免费）</span>' +
          '<input class="input" id="bxAddP" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0"></label>' +
          '<p class="bx-pay-note">每枚上架时会随机摇一个票号（No.001~No.099，同一架不重号）；票根、聊天卡上印的就是它。</p>' +
          '<button class="pbtn wide" id="bxAddOk" type="button">上 架</button>',
          function (bd) {
            if (st.pool === 'ta')
              bd.querySelectorAll('#bxPoolSeg button').forEach(function (x) {
                x.classList.toggle('on', x.getAttribute('data-v') === 'ta');
              });
            var catWrap = bd.querySelector('#bxCatWrap');
            var priceIn = bd.querySelector('#bxAddP');
            var nameField = bd.querySelector('#bxNameField');
            var nameIn = bd.querySelector('#bxAddName');

            function paintCat() {
              /* 两个池都可选「TA 随机归入」——随机时类目/名字/价格整块收起，
                 由 TA 按模板比例配赏级并套单品默认价 */
              var showCat = st.mode !== 'rand';
              catWrap.style.display = showCat ? '' : 'none';
              nameField.style.display = showCat ? '' : 'none';
              priceIn.parentNode.style.display = showCat ? '' : 'none';
              if (!showCat) return;
              catWrap.innerHTML = '<div class="dm-sec">类 目</div>';
              catWrap.appendChild(catBlock(st.cat, function (c) {
                st.cat = c;
                st.p = XZ.merchPriceOf(c);
                priceIn.value = (st.p / 100).toFixed(2).replace(/\.00$/, '');
                paintCat();
              }));
              /* 赏级 chips：自动 ＋ 整盒 ＋ 全表 A~I＋最终赏（chip 上带默认模板的配额 ×n） */
              var sec = document.createElement('div');
              sec.className = 'dm-sec';
              sec.textContent = '赏 级';
              catWrap.appendChild(sec);
              var tg = document.createElement('div');
              tg.className = 'bx-grps';
              tg.innerHTML = [['', '自动'], ['BOX', '整盒<i>×' + XZ.BOX_KUJI_TOTAL + '</i>']].concat(
                XZ.BOX_TIERS.map(function (t) {
                  return [t, XZ.tierName(t) + '<i>×' + XZ.boxTierQuota(t) + '</i>'];
                })
              ).map(function (pair) {
                return '<button type="button" class="bx-chip sm' + (st.tier === pair[0] ? ' on' : '') + '" data-t="' + pair[0] + '">' + pair[1] + '</button>';
              }).join('');
              tg.addEventListener('click', function (e) {
                var b = e.target.closest ? e.target.closest('button') : null;
                if (!b) return;
                st.tier = b.dataset.t || '';
                /* 换赏级：数量跟着默认模板走（可改）；整盒＝固定一盒总量 */
                if (st.tier === 'BOX') st.qty = XZ.BOX_KUJI_TOTAL;
                else if (st.tier) st.qty = XZ.boxTierQuota(st.tier) || 1;
                tg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
                paintCat();
              });
              catWrap.appendChild(tg);
              /* 指定了单个赏级：数量输入可改；整盒固定总量；「自动」：模板比例小注 */
              var isBox = st.tier === 'BOX';
              var qtySec = document.createElement('div');
              qtySec.className = 'field';
              qtySec.style.display = (st.tier && !isBox) ? '' : 'none';
              qtySec.innerHTML = '<span>这一赏的数量（图要正好选够这么多张）</span>' +
                '<input class="input" id="bxAddQty" type="number" min="1" step="1" inputmode="numeric" value="' + st.qty + '">';
              catWrap.appendChild(qtySec);
              var note = document.createElement('p');
              note.className = 'bx-pay-note';
              note.textContent = isBox
                ? '整盒＝一次选正好 ' + XZ.BOX_KUJI_TOTAL + ' 张：第 1 张 A赏、第 2 张 B赏、第 3~4 张 C赏……最后 1 张最终赏。同一赏里的几张互换没关系，上架后点格子还能改。'
                : (st.tier
                  ? '「' + XZ.tierName(st.tier) + '」按默认模板是 ' + XZ.boxTierQuota(st.tier) + ' 枚，数量可以改；一枚＝一张图，这个赏里放几种不同样式都行——图必须正好选够这一赏的数量才能生成。'
                  : '整批按默认模板比例自动配赏级（A1·B1·C2·D2·E3·F4·G5·H5·最终赏1），配完不满意点格子改。');
              catWrap.appendChild(note);
              var qtyIn = qtySec.querySelector('#bxAddQty');
              qtyIn.addEventListener('change', function () {
                var n = Math.floor(parseFloat(qtyIn.value || '1')) || 1;
                if (n < 1) n = 1;
                st.qty = n;
                qtyIn.value = n;
              });
              /* 切到整盒时缩略图要变成可点选最终赏的样子 */
              paintThumbs();
            }
            paintCat();

            function paintThumbs() {
              var el = bd.querySelector('#bxThumbs');
              if (!el) return;
              /* 整盒模式：点一张把它定成最终赏（默认最后一张）——模板里 FIN 只有 1 枚，
                 提交时会把这张挪到最后，其余按模板顺序摊 */
              var boxMode = st.tier === 'BOX';
              var fin = boxMode
                ? (st.fin >= 0 && st.fin < st.imgs.length ? st.fin : st.imgs.length - 1)
                : -1;
              /* 每张一个 ✂ 角标＝抠图去背（i 不是 button——整盒模式的缩略图本身
                 是 button，button 里套 button 不合法）；抠过的转「已抠」小记 */
              el.innerHTML = st.imgs.map(function (r, i) {
                var img = r.in ? '<img src="' + XZ.esc(r.in) + '">' : '<img data-media="' + XZ.esc(r.k) + '">';
                var cut = '<i class="bx-thumb-cut' + (st.cutted[i] ? ' done' : '') +
                  '" data-cut="' + i + '" role="button" aria-label="第 ' + (i + 1) + ' 张 抠图去背">' +
                  ICO_CUT + '</i>';
                if (!boxMode) return '<span class="bx-thumb' + (st.cutted[i] ? ' cutted' : '') + '">' +
                  img + cut + '</span>';
                return '<button type="button" class="bx-thumb pick' + (i === fin ? ' fin' : '') +
                  '" data-i="' + i + '" aria-label="第 ' + (i + 1) + ' 张">' + img +
                  '<i class="bx-thumb-ix">' + (i + 1) + '</i>' + cut +
                  (i === fin ? '<i class="bx-thumb-fin">最终赏</i>' : '') + '</button>';
              }).join('') +
                (st.imgs.length ? '<span class="bx-thumb-n">' + st.imgs.length + ' 张' +
                  (boxMode ? ' · 点一张当最终赏' : '') + '</span>' : '');
              if (boxMode) {
                el.querySelectorAll('.bx-thumb.pick').forEach(function (b) {
                  b.addEventListener('click', function () {
                    st.fin = Number(b.dataset.i);
                    paintThumbs();
                  });
                });
              }
              var cutAll = bd.querySelector('#bxCutAll');
              if (cutAll) cutAll.hidden = !st.imgs.length || !!st.cutting;
              hydrate(el);
            }

            /* ---------- 抠图去背（2026-11-20）：逐张 ✂ ＋ 一键智能去背 ----------
               编辑器叠在本层之上（不关批量 sheet、选好的图不丢）；抠完换新钥匙，
               st.cutted 记「已抠」，旧钥匙留给孤儿清理。缩略图太小不放形制壳——
               形制是展示面（架上/头卡/聊天卡）的事，这里是工作台。 */
            function openCutFor(i) {
              var r = st.imgs[i];
              if (!r) return;
              resolveImg(r).then(function (src) {
                if (!src) { XZ.toast('这张图不见了，重选一张。'); return; }
                XZ.openCutout(src, { name: '第 ' + (i + 1) + ' 张' }, function (png) {
                  if (!png) { XZ.toast('这张没抠出来，再试一次。'); return; }
                  XZ.media.putData(png).then(function (put) {
                    st.imgs[i] = { k: put.key, in: put.inline || '' };
                    st.cutted[i] = 1;
                    paintThumbs();
                    XZ.toast('第 ' + (i + 1) + ' 张抠好了。');
                  });
                });
              }).catch(function () { XZ.toast('这张图不见了，重选一张。'); });
            }
            function cutAllRun() {
              if (!st.imgs.length || st.cutting) return;
              var btn = bd.querySelector('#bxCutAll');
              st.cutting = true;
              if (btn) { btn.disabled = true; btn.hidden = false; }
              var i = 0, n = st.imgs.length, ok = 0, skip = 0;
              (function step() {
                if (!bd.isConnected) return;                 /* 层关了就别再跑 */
                if (i >= n) {
                  st.cutting = false;
                  paintThumbs();
                  if (btn && btn.isConnected) { btn.disabled = false; btn.hidden = true; btn.textContent = '一键智能去背'; }
                  XZ.toast('智能去背：' + ok + ' 张抹好了' +
                    (skip ? '，' + skip + ' 张背景太满没敢动——逐张打开慢慢抹' : '') +
                    (ok ? '，细边可再逐张微调' : '') + '。');
                  return;
                }
                if (btn && btn.isConnected) btn.textContent = '去背中 ' + (i + 1) + ' / ' + n;
                resolveImg(st.imgs[i]).then(function (src) {
                  if (!src) { skip++; i++; step(); return; }
                  XZ.cutAuto(src, {}, function (png, skipped) {
                    if (png) {
                      XZ.media.putData(png).then(function (put) {
                        st.imgs[i] = { k: put.key, in: put.inline || '' };
                        st.cutted[i] = 1;
                        ok++;
                        paintThumbs();
                        i++;
                        step();
                      });
                    } else {
                      if (skipped) skip++;
                      i++;
                      step();
                    }
                  });
                }).catch(function () { skip++; i++; step(); });
              })();
            }
            /* capture 先吃掉 ✂ 的点击，免得整盒模式里连「定最终赏」一起触发 */
            bd.querySelector('#bxThumbs').addEventListener('click', function (e) {
              var c = e.target.closest ? e.target.closest('[data-cut]') : null;
              if (!c) return;
              e.preventDefault();
              e.stopPropagation();
              openCutFor(Number(c.getAttribute('data-cut')));
            }, true);
            bd.querySelector('#bxCutAll').addEventListener('click', cutAllRun);
            bd.querySelector('#bxPickBtn').addEventListener('click', function () {
              if (!XZ.media || !XZ.media.pickImages) { XZ.toast('这台设备传不了图。'); return; }
              XZ.media.pickImages(function (list) {
                /* pickImages 给 {key, inline}，账本条目认 {k, in}——选图时就映射好 */
                st.imgs = st.imgs.concat((list || []).map(function (r) {
                  return { k: r.key || '', in: r.inline || '' };
                }));
                var btn = bd.querySelector('#bxPickBtn');
                if (btn) btn.innerHTML = '<span class="bx-pick-ph">再加几张（已选 ' + st.imgs.length + ' 张）</span>';
                paintThumbs();
              }, function () {
                XZ.toast('图读不进来，换几张试试。');
              });
            });
            bd.querySelector('#bxPoolSeg').addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('button') : null;
              if (!b) return;
              st.pool = b.dataset.v;
              bd.querySelectorAll('#bxPoolSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
              paintCat();
            });
            bd.querySelector('#bxModeSeg').addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('button') : null;
              if (!b) return;
              st.mode = b.dataset.v;
              bd.querySelectorAll('#bxModeSeg button').forEach(function (x) { x.classList.toggle('on', x === b); });
              paintCat();
            });
            bd.querySelector('#bxAddOk').addEventListener('click', function () {
              if (!st.imgs.length) { XZ.toast('先选几张图。'); return; }
              var nm = (nameIn.value || '').trim();
              /* 按赏/整盒要先有类目或自己取的名——不然一批枚全叫「未命名」，序号也白排 */
              if (st.mode === 'fix' && st.tier && !st.cat && !nm) {
                XZ.toast('先选个类目，或自己取个名字——不然这几枚都叫「未命名」，分不清。');
                return;
              }
              /* 按赏/整盒上架：图必须正好等于要生成的数量（枚价/赏级整批套） */
              if (st.tier === 'BOX' && st.imgs.length !== XZ.BOX_KUJI_TOTAL) {
                XZ.toast('整盒要正好 ' + XZ.BOX_KUJI_TOTAL + ' 张图，现在选了 ' + st.imgs.length + ' 张——数量对了才能生成。');
                return;
              }
              if (st.tier && st.tier !== 'BOX' && st.mode === 'fix' && st.imgs.length !== st.qty) {
                XZ.toast('「' + XZ.tierName(st.tier) + '」要正好 ' + st.qty + ' 张图，现在选了 ' +
                  st.imgs.length + ' 张——数量对了才能生成。');
                return;
              }
              var left = XZ.BOX_MAX - XZ.boxPool(st.pool).length;
              if (st.imgs.length > left) {
                XZ.toast(st.tier === 'BOX'
                  ? '整盒要 ' + XZ.BOX_KUJI_TOTAL + ' 格，这个架只剩 ' + left + ' 格——先把旧枚取下，或改用按赏上架。'
                  : '这个架还剩 ' + left + ' 格，装不下这批（' + st.imgs.length + ' 张）。');
                return;
              }
              var fen = Math.round(parseFloat(priceIn.value || '0') * 100) || 0;
              if (fen < 0) fen = 0;
              /* 整盒：把选定的那张挪到最后（模板最后 1 枚就是最终赏） */
              var addImgs = st.imgs;
              if (st.tier === 'BOX' && st.imgs.length > 1) {
                var fi = (st.fin >= 0 && st.fin < st.imgs.length) ? st.fin : st.imgs.length - 1;
                if (fi !== st.imgs.length - 1) {
                  addImgs = st.imgs.slice(0, fi).concat(st.imgs.slice(fi + 1), [st.imgs[fi]]);
                }
              }
              var added;
              if (st.tier === 'BOX') {
                added = XZ.boxBatchAdd(addImgs, st.pool, 'box', st.cat, fen, '', null, nm);
              } else if (st.tier && st.mode === 'fix') {
                added = XZ.boxBatchAdd(st.imgs, st.pool, 'fix', st.cat, fen, st.tier, null, nm);
              } else {
                added = XZ.boxBatchAdd(st.imgs, st.pool, st.mode, st.cat, fen, '', null, nm);
              }
              if (!added || !added.length) { XZ.toast('一枚都没上成，重试一下。'); return; }
              XZ.closeSheet();
              paintAll();
              XZ.toast('上架了 ' + added.length + ' 枚' +
                (st.tier === 'BOX' ? '——整盒按模板配好了 A~H 与最终赏。' :
                 (st.tier && st.mode === 'fix' ? '，都归进' + XZ.tierName(st.tier) + '。' :
                  (st.mode === 'rand' ? '——TA 已按模板随机归入。' : '。'))));
            });
            paintThumbs();
          });
      }

      /* ---------- 改一枚 / 下架（类目、价、名、隐藏、下架、抠图去背） ---------- */
      function openEdit(it) {
        var noNow = XZ.boxNoOf(it);
        XZ.sheet('这一枚周边',
          '<div class="bx-pick has" id="bxEdPick">' + (faceHTML(it, 'bx-pick-img') || '<span class="bx-pick-ph">图不见了</span>') + '</div>' +
          '<button class="pbtn wide" id="bxEdCut" type="button">抠图去背</button>' +
          /* 形制（2026-11-20 二版）：默认原图；八枚预览就用这枚自己的图，
             挑中当场生效＋屏上预览跟着换——不满意退回原图就行。 */
          '<div class="dm-sec">形 制<span class="dm-sub">不挑就用原图；挑了才套用</span></div>' +
          '<div class="sh-pick" id="bxEdShape"></div>' +
          '<div class="pc-row bx-norow"><span class="pc-k"><b>票号</b>' +
          '<small id="bxEdNoTxt">No.' + ('00' + noNow).slice(-3) + ' · 上架时随机摇出</small></span>' +
          '<button class="pbtn ghost" id="bxEdNo" type="button">重摇</button></div>' +
          '<div class="dm-sec">类 目</div>' +
          '<div id="bxEdCat"></div>' +
          '<div class="dm-sec">赏 级</div>' +
          '<div class="bx-grps" id="bxEdTier"></div>' +
          '<label class="field"><span>名字</span>' +
          '<input class="input" id="bxEdName" maxlength="12" value="' + XZ.esc(it.name) + '"></label>' +
          '<label class="field"><span>价格（元，0＝免费）</span>' +
          '<input class="input" id="bxEdP" type="number" min="0" step="0.01" inputmode="decimal" value="' + ((it.p || 0) / 100).toFixed(2) + '"></label>' +
          '<label class="pc-row bx-hidrow" data-id="bxEdHid">' +
          '<span class="pc-k"><b>隐藏款</b><small>开着：还没拆中的人看到的是「?」</small></span>' +
          '<input type="checkbox" class="sw" id="bxEdHid"' + (it.hid ? ' checked' : '') + '>' +
          '</label>' +
          '<button class="pbtn wide bx-del" id="bxEdDel" type="button">从架上取下</button>',
          function (bd) {
            /* 抠图去背：编辑器叠在本层之上（confirm 同一条路，不关底下的便笺）；
               抠完新钥匙/inline 整对换进枚里，屏上预览直接换新图 */
            /* 票号重摇：同架不撞号；历史聊天卡保留它拆中时的号 */
            bd.querySelector('#bxEdNo').addEventListener('click', function () {
              var n = XZ.boxNoRand(it.own);
              XZ.boxSet(it.id, { no: n });
              it.no = n;
              bd.querySelector('#bxEdNoTxt').textContent =
                'No.' + ('00' + n).slice(-3) + ' · 刚重摇的';
              paintAll();
            });
            /* 形制选择器：原图＋七副形制，预览就用这枚自己的图（有图才出预览，
               没图给底纹占位）；挑中即存即生效，顶部预览同步换——退回原图随时。 */
            resolveImg(it).then(function (src) {
              var pick = bd.querySelector('#bxEdShape');
              if (!pick) return;
              var im = src ? '<img src="' + XZ.esc(src) + '" alt="">' : '';
              var names = { badge: '徽章', 'badge-sq': '方徽', charm: '挂件', stand: '立牌', paper: '纸品', sticker: '贴纸', plush: '毛绒' };
              var list = [['', '原图']].concat(XZ.MERCH_SHAPES.map(function (s) { return [s, names[s]]; }));
              function draw() {
                var cur = XZ.merchShapeOf(it);
                pick.innerHTML = list.map(function (o) {
                  var face = o[0]
                    ? '<span class="bx-sh sh-' + o[0] + '">' + (im || '<span class="sh-sw"></span>') + '</span>'
                    : (im || '<span class="sh-sw"></span>');
                  return '<button type="button" class="sh-o' + (cur === (o[0] || 'plain') ? ' on' : '') +
                    '" data-sh="' + o[0] + '"><span class="sh-face">' + face +
                    '</span><i>' + o[1] + '</i></button>';
                }).join('');
              }
              draw();
              pick.addEventListener('click', function (e) {
                var b = e.target.closest ? e.target.closest('button[data-sh]') : null;
                if (!b) return;
                var sh = b.getAttribute('data-sh') || '';
                XZ.boxSet(it.id, { sh: sh });
                draw();
                /* 顶部预览同步换：用已解析的 src 直接重建，不等水合 */
                var pvBox = bd.querySelector('#bxEdPick');
                if (pvBox) pvBox.innerHTML = im
                  ? (sh ? '<span class="bx-sh sh-' + sh + '">' + im + '</span>' : im)
                  : '<span class="bx-pick-ph">图不见了</span>';
                paintAll();
              });
            }).catch(function () {});
            bd.querySelector('#bxEdCut').addEventListener('click', function () {
              resolveImg(it).then(function (src) {
                if (!src) { XZ.toast('图不见了，抠不了。'); return; }
                XZ.openCutout(src, { name: it.name }, function (png) {
                  if (!png) { XZ.toast('这张没抠出来，再试一次。'); return; }
                  XZ.media.putData(png).then(function (put) {
                    XZ.boxSet(it.id, { k: put.key, in: put.inline || '' });
                    it.k = put.key;
                    it.in = put.inline || '';
                    var pv = bd.querySelector('.bx-pick img');
                    if (pv) { pv.setAttribute('src', png); pv.removeAttribute('data-media'); }
                    paintAll();
                    XZ.toast('抠好了——拆到的历史卡还留着原图。');
                  });
                });
              }).catch(function () { XZ.toast('图不见了，抠不了。'); });
            });
            var catEl = bd.querySelector('#bxEdCat');
            catEl.appendChild(catBlock(it.cat, function (c) {
              var def = XZ.merchPriceOf(c);
              var doSet = function (applyDef) {
                XZ.boxSet(it.id, { cat: c, p: applyDef ? def : it.p });
                paintAll();
              };
              if (def > 0 && def !== it.p) {
                XZ.confirm({
                  title: '套用默认价？',
                  body: '「' + c + '」的默认价是 ' + XZ.rpFen(def) + '，要一起改过去吗？',
                  okText: '套用', cancelText: '只换类目'
                }).then(function (ok) { doSet(!!ok); });
              } else doSet(false);
              XZ.closeSheet();
            }));
            /* 赏级手改（一番赏口径：自动分配完可以改，全表 A~I＋最终赏） */
            var tierEl = bd.querySelector('#bxEdTier');
            tierEl.innerHTML = XZ.BOX_TIERS.map(function (t) {
              return '<button type="button" class="bx-chip sm' + (it.tier === t ? ' on' : '') + '" data-t="' + t + '">' +
                XZ.esc(XZ.tierName(t)) + '</button>';
            }).join('');
            tierEl.addEventListener('click', function (e) {
              var b = e.target.closest ? e.target.closest('button') : null;
              if (!b || b.dataset.t === it.tier) return;
              XZ.boxSet(it.id, { tier: b.dataset.t });
              it.tier = b.dataset.t;
              tierEl.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
              paintAll();
              XZ.toast('这枚改成' + XZ.tierName(b.dataset.t) + '了。');
            });
            var nameIn = bd.querySelector('#bxEdName');
            nameIn.addEventListener('change', function () {
              var v = (nameIn.value || '').trim();
              if (!v) { nameIn.value = it.name; XZ.toast('名字不能是空的。'); return; }
              XZ.boxSet(it.id, { name: v });
              paintAll();
            });
            var priceIn = bd.querySelector('#bxEdP');
            priceIn.addEventListener('change', function () {
              var fen = Math.round(parseFloat(priceIn.value || '0') * 100) || 0;
              if (fen < 0) fen = 0;
              XZ.boxSet(it.id, { p: fen });
              paintAll();
              XZ.toast(fen > 0 ? '改成了 ' + XZ.rpFen(fen) + '。' : '这枚改成免费了。');
            });
            bd.querySelector('#bxEdHid').addEventListener('change', function () {
              XZ.boxSet(it.id, { hid: this.checked });
              paintAll();
              XZ.toast(this.checked ? '这一枚成了隐藏款。' : '这一枚不再是隐藏款。');
            });
            bd.querySelector('#bxEdDel').addEventListener('click', function () {
              XZ.confirm({
                title: '从架上取下这一枚？',
                body: '架子上不再有它；聊天里拆到的历史卡还留着，图也还在本机。',
                okText: '取下',
                cancelText: '先留着',
                danger: true
              }).then(function (ok) {
                if (!ok) return;
                XZ.boxDel(it.id);
                XZ.closeSheet();
                paintAll();
                XZ.toast('「' + it.name + '」已取下。');
              });
            });
          });
        var prev = document.querySelector('.sheet .bx-pick img[data-media]');
        if (prev) XZ.media.url(it.k).then(function (u) {
          if (u && prev.isConnected) prev.setAttribute('src', u);
        }).catch(function () {});
      }

      /* ---------- 端盒（2026-11-21）：整盒包圆，不赌了 ----------
         确认框给总账（draw 按枚价累加 / pre 按单抽价×枚数），落卡与战果卡全走 kernel。 */
      root.querySelector('#bxBuyAll').addEventListener('click', function () {
        if (busy) return;
        var avail = XZ.boxAvail('ta');
        if (!avail.length) { XZ.toast('这一盒空了，先上架几枚。'); return; }
        if (avail.length < 3) { XZ.toast('剩下不足 3 枚——直接拆完就行。'); return; }
        var cfg = XZ.boxPayCfg();
        var sum = 0;
        avail.forEach(function (it) { sum += (cfg.mode === 'pre') ? cfg.fen : (it.p || 0); });
        var pay = XZ.boxRoot().payMe;
        XZ.confirm({
          title: '端盒？',
          body: '把这盒剩下的 ' + avail.length + ' 枚一次搬走，约 ' + XZ.rpFen(sum) +
            '（' + (pay === 'ta' ? 'TA 付' : '我付') + '）。每日额度不动——额度管「抽」，端盒是「全要」。',
          okText: '端 盒'
        }).then(function (yes) {
          if (!yes) return;
          var r = XZ.boxBuyAll(null, pay);
          revealIds = {};
          if (r && r.got) r.got.forEach(function (l) { if (l && l.id) revealIds[l.id] = 1; });
          drawTier = '';
          paintAll();
          revealIds = {};
          if (!r) return;
          XZ.toast('端盒了——' + r.got.length + ' 枚全收' + (r.total > 0 ? '，花了 ' + XZ.rpFen(r.total) : ''));
        });
      });

      /* ---------- 拆一枚 TA 的周边（洗牌停顿再翻卡；drawTier 指定了就加价指定） ---------- */
      root.querySelector('#bxKujiGo').addEventListener('click', function () { openAdd('ta'); });
      root.querySelector('#bxDraw').addEventListener('click', function () {
        if (busy) return;
        if (!XZ.boxAvail('ta').length) {
          XZ.toast('这一盒空了——上架一批新的，就能再开一盒。');
          return;
        }
        if (drawTier && !XZ.boxAvail('ta', drawTier).length) {
          XZ.toast('架上现在没有' + XZ.tierName(drawTier) + '的余量了——换个赏级，或先往这个赏级里上架。');
          return;
        }
        var g = XZ.boxRoot();
        if (g.left <= 0) {
          XZ.toast('今天拆完了，零点再来。');
          return;
        }
        busy = true;
        var hint = heroEl.querySelector('.bx-big');
        if (hint) hint.innerHTML = '<span class="hint g-wash">周边架哗啦哗啦…</span>';
        washTimer = setTimeout(function () {
          washTimer = null;
          busy = false;
          var pay = XZ.boxRoot().payMe;
          var r = multiN > 1
            ? XZ.boxDrawMany(null, pay, drawTier, multiN)
            : XZ.boxDraw(null, pay, drawTier);
          /* 刚拆中的枚记一笔，重画时给它们挂翻牌动效；画完就清（下一次重画不再翻） */
          revealIds = {};
          if (r) {
            if (r.got) r.got.forEach(function (l) { if (l && l.id) revealIds[l.id] = 1; });
            else if (r.id) revealIds[r.id] = 1;
          }
          paintAll();
          revealIds = {};
          if (!r) return;
          /* 连抽：一条汇总 toast（哪枚是最终赏由卡上看） */
          if (r.got) {
            var fin = r.got.filter(function (l) { return l.tier === 'FIN'; }).length;
            XZ.toast('连拆 ' + r.got.length + ' 枚' +
              (r.total > 0 ? '，花了 ' + XZ.rpFen(r.total) : '，全免费') +
              (fin ? '——最终赏到手！' : (r.stop === 'empty' ? '——余量就这些了。' : '。')));
            return;
          }
          if (r.hid) XZ.toast('拆出了隐藏赏「' + (r.name || '') + '」——手气可以。');
          else if (r.tier === 'FIN') XZ.toast('最终赏「' + (r.name || '') + '」拆出来了！');
          else if (r.dup) XZ.toast((r.tier ? XZ.tierName(r.tier) : '') + '「' + (r.name || '') + '」已经有了，叠成重复。');
          else if (r.fee > 0) XZ.toast('拆中' + XZ.tierName(r.tier) + '「' + (r.name || '') + '」，含指定费 ' + XZ.rpFen(r.fee) + '。');
        }, WASH);
      });

      function onData() {
        /* 页已经切走，或正卡在 View Transition 的旧快照里（XZ.view 已换、body 还没拆），
           就别再碰 DOM：cleanup 正常会摘监听，这里再守一道。 */
        if (XZ.view !== 'box' || !root.isConnected) return;
        /* 页开着时 TA 到点来货架（boxTick）也要照进册——但只有这一页真读的
           那几本账变了才重画，别的一次存档（聊天、字卡、设置…）浪费十一张面板。 */
        var sig = boxSig();
        if (sig === boxSigLast) return;
        paintAll();
      }
      document.addEventListener('xz:data', onData);
      /* 来访预告每 30 秒走一拍（跟 boxTick 同一节拍；不整页重画） */
      var etaTimer = setInterval(paintEta, 30000);
      paintAll();

      return function () {
        document.removeEventListener('xz:data', onData);
        clearInterval(etaTimer);
        if (washTimer) { clearTimeout(washTimer); washTimer = null; }
        busy = false;
      };
    }
  };

  /* 记录页账单（2026-11-19）：往盒（已封存）＋ 当前在架的盒一起算。
     花费只算「我拆 TA 的周边」那本账（TA 拆我的不动我的钱）；
     往盒存档时 g.spent 已清零，不会重复计。 */
  function logStats() {
    var spent = 0, got = 0, hid = 0, by = {};
    XZ.boxArch().forEach(function (r) {
      spent += r.spent || 0; got += r.got || 0; hid += r.hid || 0;
      Object.keys(r.by || {}).forEach(function (t) { by[t] = (by[t] || 0) + (r.by[t] || 0); });
    });
    var pool = XZ.boxPool(), byId = {};
    pool.forEach(function (it) { if (it) byId[it.id] = it; });
    var d = XZ.data.boxes || {};
    Object.keys(d).forEach(function (cid) {
      var g = d[cid];
      if (!g) return;
      spent += g.spent || 0;
      ['mine', 'ta'].forEach(function (side) {
        Object.keys(g[side] || {}).forEach(function (id) {
          var it = byId[id];
          if (!it) return;
          var n = g[side][id] || 0;
          got += n;
          if (it.hid) hid += n;
          by[it.tier] = (by[it.tier] || 0) + n;
        });
      });
    });
    var s = XZ.boxStatsOf(null, 'ta');
    return { spent: spent, got: got, hid: hid, by: by, got0: s.got, total: s.total };
  }

  /* CSV 单元格：逗号/引号/换行一律包起来 */
  function csvCell(v) {
    v = String(v == null ? '' : v);
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  /* 记录页账单（2026-11-19）：往盒那本册铺满一页。账仍然只有 boxArchive
     一份，这里只读不写；往盒按月份分组，页头给一枚「导出 CSV」。 */
  XZ.ViewBoxLog = {
    mount: function (root) {
      var a = XZ.boxArch();
      var st = logStats();
      var tiers = XZ.BOX_TIERS.filter(function (t) { return st.by[t] > 0; });
      /* 按月分组（新→旧；a 本身已是新在前，这里只按序切组） */
      var groups = [], gm = {};
      a.forEach(function (r) {
        var d = new Date(r.at || 0);
        var k = d.getFullYear() + '-' + (d.getMonth() + 1);
        if (!gm[k]) {
          gm[k] = { y: d.getFullYear(), m: d.getMonth() + 1, rows: [], spent: 0, got: 0 };
          groups.push(gm[k]);
        }
        gm[k].rows.push(r);
        gm[k].spent += r.spent || 0;
        gm[k].got += r.got || 0;
      });
      root.innerHTML =
        '<div class="view bpage bp-log">' +
        topbar('记录', 'box', false) +
        '<div class="bx-scroll">' +
        '<div class="bx-zone">' +
        '<div class="bx-shop-hd"><b>账单</b><span class="gp-stamp">' + a.length + ' 页往盒</span>' +
        (a.length ? '<button class="pbtn" id="bxCsv" type="button">导出 CSV</button>' : '') + '</div>' +
        '<div class="bx-stat">' +
        '<div><b>' + XZ.rpFen(st.spent) + '</b><i>累计花费</i></div>' +
        '<div><b>' + st.got + ' 枚</b><i>共拆到</i></div>' +
        '<div><b>' + st.hid + ' 枚</b><i>隐藏赏</i></div>' +
        '<div><b>' + st.got0 + '/' + st.total + '</b><i>' + XZ.ta('TA 架收集') + '</i></div>' +
        '</div>' +
        (tiers.length
          ? '<div class="bx-kuji bx-stat-tiers">' + tiers.map(function (t) {
            return '<span class="ku"><i class="tk-dot" style="--tc:' + XZ.tierInk(t) + '"></i>' +
              '<b>' + XZ.esc(XZ.tierName(t)) + '</b>' + st.by[t] + '</span>';
          }).join('') + '</div>'
          : '<p class="bx-shop-ft">还没有拆到任何赏——拆中之后，这里会按赏级记一笔。</p>') +
        '</div>' +
        '<div class="bx-zone">' +
        (groups.length
          ? '<div class="bx-shop-hd"><b>往盒</b><span class="gp-stamp">' + groups.length + ' 个月</span></div>' +
            groups.map(function (gr) {
              return '<div class="bx-month"><b>' + gr.y + ' 年 ' + gr.m + ' 月</b>' +
                '<span>' + gr.rows.length + ' 页 · 拆到 ' + gr.got + ' 枚 · ' +
                (gr.spent ? XZ.rpFen(gr.spent) : '没花钱') + '</span></div>' +
                '<div class="bx-arch">' + gr.rows.map(archRow).join('') + '</div>';
            }).join('') +
            '<p class="bx-shop-ft">记的是收回来的盒：那一盒拆了几枚、谁拆的、花了多少。</p>'
          : '<p class="bx-shop-ft">还没有收过盒——拆完一盒、点「重开一盒」，那一盒的战果会记在这里。</p>') +
        '</div></div></div>';
      /* 「‹」回上一页（兜底＝顶栏那枚 data-go 写的页名）：周边页可能是抽屉进的、
         聊天底栏进的、也可能是展柜里「去周边」进来的，别写死一句。 */
      root.querySelector('[data-go]').addEventListener('click', function () {
        XZ.back(this.getAttribute('data-go'));
      });
      var csvBtn = root.querySelector('#bxCsv');
      if (csvBtn) csvBtn.addEventListener('click', function () {
        var lines = ['日期,方向,拆了几枚,拆到几枚,隐藏,花费(元),赏级明细'];
        a.forEach(function (r) {
          var d = new Date(r.at || 0);
          var ds = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) +
            '-' + ('0' + d.getDate()).slice(-2);
          var by = XZ.BOX_TIERS.filter(function (t) { return (r.by || {})[t] > 0; })
            .map(function (t) { return XZ.tierName(t) + '×' + r.by[t]; }).join(' ');
          lines.push([ds, r.own === 'ta' ? XZ.ta('TA 的周边') : '我的周边',
            r.n || 0, r.got || 0, r.hid || 0,
            ((r.spent || 0) / 100).toFixed(2), by].map(csvCell).join(','));
        });
        /* CSV 也走唯一出口：APK 里转给原生桥写「下载」，浏览器仍是 <a download>。
           BOM 留着（Excel 打开中文才不乱码），当普通文本交出去。 */
        XZ.download('周边-往盒.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
        XZ.toast('账单导出成 CSV 了。');
      });
    }
  };

  /* 周边消息中心：到货与补货提醒独立成页，未读只认真的点开。 */
  XZ.ViewBoxNotices = {
    mount: function (root) {
      var cid = XZ.contactId();
      function paint() {
        var ns = XZ.shopNotices(cid);
        var unread = ns.filter(function (n) { return !n.read; }).length;
        root.innerHTML =
          '<div class="view bpage bp-notices">' + topbar('消息', 'box', false) +
          '<div class="bx-scroll"><div class="bx-zone">' +
          '<div class="bx-shop-hd"><b>周边消息</b><span class="gp-stamp">' + unread + ' 条未读</span>' +
          (ns.length ? '<div class="notice-acts"><button class="pbtn" type="button" data-notice-readall>全部已读</button>' +
            '<button class="pbtn ghost" type="button" data-notice-clear>清空已读</button></div>' : '') + '</div>' +
          (ns.length ? '<div class="notice-list">' + ns.map(function (n) {
            return '<button class="notice-card' + (n.read ? '' : ' unread') + '" type="button" data-notice="' +
              XZ.esc(n.id) + '" data-target="' + (n.type === 'order' ? 'online' : 'store') + '">' +
              '<span class="notice-type">' + (n.type === 'order' ? '到货' : '补货') + '</span>' +
              '<span class="notice-copy"><b>' + XZ.esc(n.title) + '</b><span>' + XZ.esc(n.body) + '</span>' +
              '<small>' + noticeDay(n.at) + '</small></span>' +
              (n.read ? '' : '<em class="notice-unread">未读</em>') + '</button>';
          }).join('') + '</div>' : '<div class="sheet-empty"><p class="se-txt">还没有周边消息</p>' +
            '<span class="se-hint">限定补货和订单到货后，会统一收在这里</span></div>') +
          '</div></div></div>';
        root.querySelector('[data-go]').addEventListener('click', function () {
          XZ.back(this.getAttribute('data-go'));
        });
        var readAll = root.querySelector('[data-notice-readall]');
        var clear = root.querySelector('[data-notice-clear]');
        if (readAll) readAll.addEventListener('click', function () { XZ.shopNoticeReadAll(cid); paint(); });
        if (clear) clear.addEventListener('click', function () { XZ.shopNoticeClearRead(cid); paint(); });
        root.querySelector('.notice-list') && root.querySelector('.notice-list').addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('[data-notice]') : null;
          if (!b) return;
          XZ.shopNoticeRead(cid, b.getAttribute('data-notice'));
          XZ.pendingBoxTab = b.getAttribute('data-target');
          location.hash = '#/box';
        });
      }
      paint();
    }
  };
})();
