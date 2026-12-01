/* 已退场（2026-11-26）：功能整体删除，此文件仅留档，运行时不加载。
   路由与懒加载引用已从 app.js / index.html / sw.js / shell-manifest.json 一并撤掉。 */
/* ===== 一起听 · 播放器页（#/player，2026-11-18）=====
   一张页三段：正在播（碟片＋当前句词＋进度＋控制排）→ 添加（本机 ∶ 直链 ∶ 网易云）→ 曲单（＋TA 的歌单）。
   零件全引 muse 那套（topbar/tb/pbtn/sheet/confirm/row/seg/num），本件只排位置；
   排法在 css/muse-views.css 的 .plpage 一段。设置弹层分四节（2026-11-18 晚扩）：
   接口（own-only 地址＋「测一下」真敲一敲那台）∶ 声音（音量＋「陪你到睡着」定时）∶
   TA 插手的分寸（五枚概率＋冷却＋「让 TA 全权选歌」预设）∶ 摘一句（概率＋行数）。
   内核与引擎都在 js/player.js，本页只读写 XZ.pl* 这一层。 */
(function () {

  function nm(t) { return (t && t.name) || ''; }
  function ar(t) {
    if (!t) return '';
    return (t.artist || '') + (t.fav ? ' · ♥' : '');
  }

  XZ.ViewPlayer = {
    mount: function (root) {
      var html =
        '<div class="view plpage">' +
        '<header class="topbar pl-bar">' +
        '<button class="tb" data-act="back" aria-label="回到聊天" title="回到聊天">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">一 起 听</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" data-act="set" aria-label="播放器设置" title="播放器设置">' + XZ.icon.dots + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="vbody pl-body">' +

        /* ---------- 正在播 ---------- */
        '<section class="pl-now">' +
        /* 两个人的小记号：只写真实发生过的事（邀请发出没答＝等一句），不造「TA 正在听」 */
        '<div class="pl-pair" aria-label="一起听的两个人">' +
        '<span class="pl-dot me" aria-hidden="true"></span><span>你</span>' +
        '<span class="pl-pair-sep" aria-hidden="true">·</span>' +
        '<span class="pl-dot ta" aria-hidden="true"></span><span id="plPairSay">' + XZ.esc(XZ.taWord()) + ' · 还没邀</span>' +
        '</div>' +
        '<div class="pl-disc" id="plDisc" aria-hidden="true"><span class="pl-disc-ic">' + XZ.plIcons.music + '</span></div>' +
        '<h2 class="pl-nm" id="plNm" aria-live="polite">还没放歌</h2>' +
        '<p class="pl-ar" id="plAr">从下面的曲单挑一首，或先加几首进来</p>' +
        /* 当前句词（有词才显）：上一句 ∶ 当前句 ∶ 下一句，仍只是展示不落盘 */
        '<div class="pl-lyrbox">' +
        '<p class="pl-lyr side" id="plLyrPrev" hidden aria-hidden="true"></p>' +
        '<p class="pl-lyr" id="plLyr" hidden aria-live="polite"></p>' +
        '<p class="pl-lyr side" id="plLyrNext" hidden aria-hidden="true"></p>' +
        '</div>' +
        /* 配词入口（本机/直链）＋定时提示行 */
        '<button class="pl-lyr-src" id="plLrcBtn" type="button" hidden></button>' +
        '<p class="pl-sleep" id="plSleep" hidden></p>' +
        '<input type="file" id="plLrcFile" accept=".lrc,.txt,text/plain" hidden>' +
        '<div class="pl-line">' +
        '<span class="pl-t" id="plT0">0:00</span>' +
        '<input type="range" class="pl-seek" id="plSeek" min="0" max="1000" value="0" aria-label="播放进度">' +
        '<span class="pl-t" id="plT1">0:00</span>' +
        '</div>' +
        '<div class="pl-ctrl">' +
        '<button class="pl-cb pl-mode" id="plMode" type="button" aria-label="播放模式" title="播放模式">顺序</button>' +
        '<button class="pl-cb" id="plPrev" type="button" aria-label="上一首">' + I.prev + '</button>' +
        '<button class="pl-cb pl-play" id="plPlay" type="button" aria-label="播放或暂停">' + XZ.plIcons.play + '</button>' +
        '<button class="pl-cb" id="plNext" type="button" aria-label="下一首">' + I.next + '</button>' +
        '</div>' +
        /* 邀 TA 是这页的正面动作，不跟「顺序」挤一排；没歌也留着入口，只把原因说清 */
        '<div class="pl-invrow">' +
        '<button class="pl-inv" id="plInv" type="button" aria-label="邀 TA 听这首" title="邀 TA 听这首">邀 TA 一起听这首</button>' +
        '<span class="pl-invsay" id="plInvSay">从下面的曲单挑一首，TA 才有歌可邀。</span>' +
        '</div>' +
        '</section>' +

        /* ---------- 添加 ---------- */
        '<section class="pl-add">' +
        /* 2026-11-19 页面语法：每一段都带一枚小标题（「添加」与「曲单」平行）。
           原来这一段光秃秃三枚钮，页面上像多出来一块没归位的零件。 */
        '<div class="pl-lib-hd"><b>添加</b></div>' +
        '<div class="pl-add-row">' +
        '<label class="pbtn ghost pl-file-btn">本机文件<input type="file" id="plFile" accept="audio/*" multiple hidden></label>' +
        '<input type="url" class="pl-in" id="plLinkIn" placeholder="音频直链，或网易云歌曲 / 歌单的分享链接">' +
        '<button class="pbtn ghost" id="plLinkBtn" type="button">加</button>' +
        '</div>' +
        '<div class="pl-add-row" id="plNcmRow" hidden>' +
        '<input type="search" class="pl-in" id="plNcmIn" placeholder="歌名 / 歌手，或贴歌单链接">' +
        '<button class="pbtn ghost" id="plNcmBtn" type="button">搜</button>' +
        '</div>' +
        '<div class="pl-note" id="plNcmNote"></div>' +
        '<div class="pl-res" id="plRes" hidden></div>' +
        /* 贴链接先「看一眼」：填了接口才取得到歌名/封面/会员标记；确认才写库 */
        '<div class="pl-inspect" id="plInspect" hidden></div>' +
        '</section>' +

        /* ---------- 曲单 ＋ TA 的歌单（收藏都是 TA 插手落的，有才出现） ---------- */
        '<section class="pl-lib">' +
        '<div class="pl-lib-hd"><b>曲单</b><span id="plCnt"></span>' +
        '<input type="search" class="cd-q pl-find" id="plFind" placeholder="找一首" aria-label="在曲单里找歌">' +
        '<button class="pl-btog" id="plBtog" type="button">批量</button></div>' +
        '<div class="pl-bbar" id="plBbar" hidden>' +
        '<span class="pl-bcount" id="plBcount">选了 0 首</span>' +
        '<button class="pl-bbtn" type="button" data-b="all">全选</button>' +
        '<button class="pl-bbtn" type="button" data-b="fav">加入' + XZ.esc(XZ.taWord()) + '的歌单</button>' +
        '<button class="pl-bbtn" type="button" data-b="vip">清会员歌</button>' +
        '<button class="pl-bbtn danger" type="button" data-b="del">删除</button>' +
        '<button class="pl-bbtn" type="button" data-b="exit">退出</button>' +
        '</div>' +
        '<div class="pl-rows" id="plRows"></div>' +
        '</section>' +
        '<section class="pl-lib pl-favlib" id="plFavWrap" hidden>' +
        '<div class="pl-lib-hd"><b>TA 的歌单</b><span id="plFavCnt"></span></div>' +
        '<div class="pl-rows" id="plFavRows"></div>' +
        '</section>' +

        '<p class="pl-note pl-srcsay">' + XZ.esc(XZ.PL_SRC_SAY) + '。</p>' +
        '</div>' +
        '</div>';

      root.innerHTML = html;

      var el = function (id) { return root.querySelector('#' + id); };
      var seeking = false;
      /* 当前句词的轨级缓存：tid 记在放哪首，lines 是解析好的行（一场一份，随 XZ.plLyricsOf 的内存缓存走） */
      var lyr = { tid: '', lines: null };
      /* 批量模式：on 开着时曲行前多一枚勾选，点行＝勾选不播放；sel 是本场选中集合（tid→1）。 */
      var batch = { on: false, sel: {} };
      /* 贴链接预览：存 XZ.plInspectNcm 的返回，确认后才真正写库。 */
      var inspect = null;

      function srcTag(t) {
        var s = XZ.plSrcName(t);
        return s ? '<i class="pl-tag">' + s + '</i>' : '';
      }

      /* 拆重绘：timeupdate 约每 250ms 一次，只走 paintNow；曲库/搜索/预览真变了才 paintList。
         marked 记上次点亮的行，切歌才摸 DOM，不跟着时钟整页重建 innerHTML。 */
      var marked = '';
      var invitedTid = '';
      var findText = '';

      function paintNow() {
        var t = XZ.plCur();
        var pos = XZ.plPos();
        var cfg = XZ.plCfg();

        /* 正在播 */
        el('plDisc').classList.toggle('spin', !!pos.playing);
        el('plNm').textContent = t ? nm(t) : '还没放歌';
        el('plAr').textContent = t ? ar(t) : '从下面的曲单挑一首，或先加几首进来';
        var dur = pos.dur || 0;
        el('plT0').textContent = XZ.durText(pos.cur);
        el('plT1').textContent = XZ.durText(dur);
        var seek = el('plSeek');
        var pct = dur ? Math.max(0, Math.min(100, pos.cur / dur * 100)) : 0;
        if (!seeking) seek.value = Math.round(pct * 10);
        seek.style.setProperty('--pl-pct', pct.toFixed(1) + '%');
        el('plPlay').innerHTML = pos.playing ? XZ.plIcons.pause : XZ.plIcons.play;
        var MODE_NAME = { order: '顺序', loopOne: '单曲', shuffle: '随机' };
        el('plMode').textContent = MODE_NAME[XZ.plRoot().mode] || '顺序';
        var inv = el('plInv');
        inv.disabled = !t;
        inv.textContent = (t && invitedTid === t.id) ? '已邀 · 等 ' + XZ.taWord() + ' 一句' : '邀 TA 一起听这首';
        var invSay = !t ? '从下面的曲单挑一首，TA 才有歌可邀。'
          : invitedTid === t.id ? '邀请发出去了，等 TA 回一句。' : '把这首递过去，TA 可能在聊天里答你。';
        if (el('plInvSay').textContent !== invSay) el('plInvSay').textContent = invSay;
        var pairSay = XZ.taWord() + (!t ? ' · 还没歌' : invitedTid === t.id ? ' · 等一句' : ' · 还没邀');
        if (el('plPairSay').textContent !== pairSay) el('plPairSay').textContent = pairSay;

        /* ---- 当前句：有词才显（网易云自带 ∶ 自传的 .lrc）；没词＝整行不出现，不装作有 ---- */
        var lyrEl = el('plLyr'), prevEl = el('plLyrPrev'), nextEl = el('plLyrNext');
        function hideLyr() { lyrEl.hidden = true; prevEl.hidden = true; nextEl.hidden = true; }
        if (!t) { lyr.tid = ''; lyr.lines = null; hideLyr(); }
        else if (lyr.tid !== t.id) {
          lyr.tid = t.id; lyr.lines = null;
          hideLyr();
          XZ.plLyricsOf(t).then(function (ls) {
            if (!ls) return;
            if (!XZ.plCur() || XZ.plCur().id !== lyr.tid) return;   /* 又切走了就算了 */
            lyr.lines = ls;
            paintNow();
          });
        }
        var idx = -1, curTxt = '';
        if (t && lyr.lines && lyr.lines.length) {
          var lc = pos.cur + 0.2;
          for (var li = 0; li < lyr.lines.length; li++) {
            if (lyr.lines[li].sec <= lc) { idx = li; curTxt = lyr.lines[li].txt; } else break;
          }
        }
        if (curTxt) {
          if (lyrEl.textContent !== curTxt) {
            lyrEl.textContent = curTxt;
            lyrEl.classList.remove('in'); void lyrEl.offsetWidth; lyrEl.classList.add('in');
          }
          lyrEl.hidden = false;
          var pv = idx > 0 ? lyr.lines[idx - 1].txt : '';
          var nx = idx + 1 < lyr.lines.length ? lyr.lines[idx + 1].txt : '';
          prevEl.textContent = pv; prevEl.hidden = !pv;
          nextEl.textContent = nx; nextEl.hidden = !nx;
        } else hideLyr();
        /* 配词入口只给没自带词的那两路（网易云走接口自带词） */
        var lrcBtn = el('plLrcBtn');
        if (t && t.src !== 'ncm') {
          lrcBtn.hidden = false;
          lrcBtn.textContent = t.lrc ? '换个词' : '配一张词';
        } else lrcBtn.hidden = true;
        /* 定时停止的提示行：上了钟才显 */
        var slEl = el('plSleep');
        var slAt = Number(cfg.sleepAt) || 0;
        if (t && slAt > Date.now()) {
          slEl.hidden = false;
          slEl.textContent = '约 ' + XZ.leftText(slAt - Date.now()) + '后停';
        } else slEl.hidden = true;
        /* 切歌才点亮行：只改 class，不重建列表 */
        var curId = (XZ.plRoot().current) || '';
        if (curId !== marked) {
          marked = curId;
          Array.prototype.forEach.call(document.querySelectorAll('.plpage .pl-row[data-tid]'), function (r) {
            r.classList.toggle('on', r.getAttribute('data-tid') === curId);
          });
        }
      }

      function paintList() {
        var p = XZ.plRoot();
        var all = XZ.plTracks();
        var q = String(findText || '').trim();
        var list = q ? all.filter(function (x) { return XZ.lang.match(nm(x) + ' ' + ar(x), q); }) : all;

        /* 添加区：网易云那一路只在填了接口时出现（own-only） */
        el('plNcmRow').hidden = !XZ.plNcmBase();
        el('plNcmNote').innerHTML = XZ.plNcmBase() ? '' :
          '网易云的歌贴链接就能放（走网易自己的外链）；搜歌与导歌单要先有一台自己的接口（播放器设置里填）。';

        /* 曲单（行也是 TA 歌单用的同一副）；小注里带「听过 N 次」。
           封面只做外链 <img>——浏览器直连网易 CDN，站里零字节、不缓存。 */
        function vipTag(x) {
          return XZ.plIsVip(x) ? '<i class="pl-vip">会员</i>' : '';
        }
        function coverHTML(x) {
          return x.cover
            ? '<span class="pl-cov"><img src="' + XZ.esc(x.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></span>'
            : '<span class="pl-cov ph">' + XZ.plIcons.music + '</span>';
        }
        function rowHTML(x) {
          var ck = batch.on
            ? '<span class="pl-ck' + (batch.sel[x.id] ? ' on' : '') + '" data-ck="' + XZ.esc(x.id) + '" role="checkbox" aria-checked="' + (batch.sel[x.id] ? 'true' : 'false') + '"></span>'
            : '';
          return '<div class="pl-row' + (p.current === x.id ? ' on' : '') + (batch.on && batch.sel[x.id] ? ' picked' : '') + '" data-tid="' + XZ.esc(x.id) + '" role="button" tabindex="0" aria-label="播放《' + XZ.esc(nm(x)) + '》">' +
            ck + coverHTML(x) +
            '<span class="pl-rmain"><b>' + XZ.esc(nm(x)) + '</b>' +
            '<small>' + XZ.esc(ar(x)) + ' ' + srcTag(x) + vipTag(x) + (x.plays ? ' · 听过 ' + x.plays + ' 次' : '') + '</small></span>' +
            '<span class="pl-rdur">' + (x.dur ? XZ.durText(x.dur) : '—') + '</span>' +
            (batch.on ? '' : '<button class="pl-rdel" type="button" data-del="' + XZ.esc(x.id) + '" aria-label="从曲单删掉这首" title="删掉">' + XZ.icon.close + '</button>') +
            '</div>';
        }
        el('plCnt').textContent = q ? list.length + ' / ' + all.length + ' 首' : (all.length ? all.length + ' 首' : '');
        el('plRows').innerHTML = list.length ? list.map(rowHTML).join('')
          : '<div class="pl-empty">' + (q ? '没找到「' + XZ.esc(findText) + '」' : '纸是新的：先加几首进来，TA 才有歌可邀。') + '</div>';
        /* 批量条：开着才显；选中数跟着 sel 走。空库时批量按钮也关掉，免得点了没反应。 */
        el('plBtog').hidden = !all.length;
        el('plBtog').textContent = batch.on ? '完成' : '批量';
        el('plBbar').hidden = !batch.on;
        if (batch.on) {
          var ids = Object.keys(batch.sel).filter(function (k) { return batch.sel[k] && XZ.plById(k); });
          el('plBcount').textContent = '选了 ' + ids.length + ' 首';
        }
        /* TA 的歌单：t.fav 记的那些（曲终帮你收藏落的），有才出现 */
        var favs = all.filter(function (x) { return x.fav; });
        el('plFavWrap').hidden = !favs.length;
        if (favs.length) {
          el('plFavCnt').textContent = favs.length + ' 首';
          el('plFavRows').innerHTML = favs.map(rowHTML).join('');
        }
        marked = p.current || '';

        /* 贴链接预览：有结果才显，确认按钮认 plInspect 的 kind 决定收歌还是导单 */
        var insEl = el('plInspect');
        insEl.hidden = !inspect;
        if (inspect) {
          var ih = '';
          if (inspect.ok && inspect.kind === 'song') {
            ih = '<div class="pi-head"><span class="pl-cov"><img src="' + XZ.esc(inspect.cover) + '" alt="" referrerpolicy="no-referrer"></span>' +
              '<span class="pi-txt"><b>' + XZ.esc(inspect.name) + '</b><small>' + XZ.esc(inspect.artist) +
              (inspect.dur ? ' · ' + XZ.durText(inspect.dur) : '') + '</small></span>' +
              (inspect.vip ? '<i class="pl-vip">会员</i>' : '') + '</div>' +
              (inspect.vip ? '<p class="pi-warn">这首是会员／需购专辑，网页外链多半放不了。</p>' : '');
          } else if (inspect.ok && inspect.kind === 'playlist') {
            ih = '<div class="pi-head"><span class="pi-txt"><b>歌单 · ' + inspect.total + ' 首</b><small>' +
              inspect.sample.map(function (s) { return XZ.esc(s.name); }).join('、') + (inspect.total > 5 ? ' …' : '') + '</small></span></div>' +
              (inspect.vip ? '<p class="pi-warn">其中 ' + inspect.vip + ' 首是会员歌，导进来也放不了。</p>' : '');
          } else {
            ih = '<p class="pi-warn">' + XZ.esc(inspect.say || '没读到信息') + '</p>';
          }
          var canAdd = inspect.ok || (inspect.kind === 'need-api' && inspect.want === 'song');
          ih += '<div class="pi-acts"><button class="pbtn" type="button" id="piOk">' +
            (inspect.kind === 'playlist' ? '整单导入' : canAdd ? '收进曲单' : '知道了') + '</button>' +
            '<button class="pbtn ghost" type="button" id="piNo">取消</button></div>';
          insEl.innerHTML = ih;
        }

        /* 搜索结果（有结果才显） */
        var res = plResRows;
        el('plRes').hidden = !res;
        if (res) {
          el('plRes').innerHTML = res.say
            ? '<div class="pl-res-say">' + XZ.esc(res.say) + '</div>'
            : res.rows.map(function (r) {
              return '<div class="pl-res-row" data-nid="' + XZ.esc(r.id) + '">' +
                '<span class="pl-rmain"><b>' + XZ.esc(r.name) + '</b><small>' + XZ.esc(r.artist) + '</small></span>' +
                '<button class="pl-rcv' + (r.added ? ' ok' : '') + '" type="button" data-cv="' + XZ.esc(r.id) + '">' + (r.added ? '在库' : '收') + '</button>' +
                '</div>';
            }).join('');
        }
      }

      function paint() { paintNow(); paintList(); }

      /* ---------- 网易云搜索（own-only：接口没填＝这一路不出现） ---------- */
      var plResRows = null;
      function ncmSearch(kw) {
        var base = XZ.plNcmBase();
        if (!base || !kw) return Promise.resolve();
        plResRows = { say: '正在搜「' + kw + '」…', rows: [] };
        paintList();
        return fetch(base + '/search?keywords=' + encodeURIComponent(kw) + '&timestamp=' + Date.now())
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) {
            var songs = j && j.result && Array.isArray(j.result.songs) ? j.result.songs : [];
            if (!songs.length) { plResRows = { say: '没搜到（接口答了但列表是空）', rows: [] }; }
            else plResRows = {
              rows: songs.slice(0, 30).map(function (s) {
                return {
                  id: s.id,
                  name: s.name || '',
                  artist: (s.artists || []).map(function (a) { return a.name || ''; }).join(' / '),
                  dur: Math.round((s.duration || 0) / 1000),
                  added: !!XZ.plTracks().find(function (t) { return t.nid === String(s.id); })
                };
              })
            };
          })
          .catch(function () { plResRows = { say: '那台接口没答上（连不上／超时）·先在设置里「测」一下', rows: [] }; })
          .then(paintList);
      }

      /* ---------- 设置弹层：接口 ∶ 声音 ∶ TA 的分寸 ∶ 摘一句（sheet 里的 id 一律 ps* 前缀，
         免得跟页面上 #plNext 这些撞名） ---------- */
      function openSet() {
        var cfg = XZ.plCfg();
        function numRow(id, k, hint, val, unit, min, max) {
          return '<div class="row"><span class="k">' + k + (hint ? '<small>' + hint + '</small>' : '') + '</span>' +
            '<div class="num"><input class="input" id="' + id + '" type="number" min="' + min + '" max="' + max + '" value="' + val + '">' +
            (unit ? '<span>' + unit + '</span>' : '') + '</div></div>';
        }
        /* 定时那枚 seg 选中谁：关着＝「关」；走着＝按剩余分钟落最近那档 */
        var slLeft = cfg.sleepAt > Date.now() ? cfg.sleepAt - Date.now() : 0;
        var slOn = !slLeft ? '0' : slLeft <= 30 * 60000 + 999 ? '30' : slLeft <= 60 * 60000 + 999 ? '60' : '90';
        var body =
          '<div class="plset">' +

          /* ---- 接口 ---- */
          '<div class="sec-hd">接 口<span>own-only · 搜歌／歌单要它</span></div>' +
          '<div class="pl-set-lab">网易云接口地址<small>NeteaseCloudMusicApi 形状</small></div>' +
          '<div class="pl-add-row"><input type="url" class="pl-in" id="psApiIn" value="' + XZ.esc(cfg.ncmApi) + '" placeholder="https://你自己那台:3000">' +
          '<button class="pbtn" id="psApiOk" type="button">存</button>' +
          '<button class="pbtn ghost" id="psTest" type="button">测一下</button></div>' +
          '<details class="pl-help"><summary>接口说明（展开）</summary>' +
          '<div class="pl-set-note">没填＝搜歌与歌单导入不出现，贴链接也<b>只有声音没有歌名/封面</b>（按歌号记着，照样能放）；<b>贴歌曲链接照样能放</b>——走网易自己的外链跳转（浏览器直接从网易取流，站里不存字节；VIP 或版权受限的歌可能放不了）。填了接口：贴链接会先「看一眼」给你歌名/歌手/封面，并标出会员歌（只读接口返回的 info，不下载封面、不碰登录）。本站不内置任何公开接口＝不替你连别人的机器。自己的接口这样跑：电脑装 Node.js，命令行敲 <code>npx NeteaseCloudMusicApi</code>（默认 3000 端口），把 https 地址填进来。</div></details>' +

          /* ---- 声音 ---- */
          '<div class="sec-hd">声 音<span>音量与定时</span></div>' +
          '<div class="row"><span class="k">音量<small>0＝静音</small></span>' +
          '<div class="num"><input type="range" id="psVol" min="0" max="100" value="' + cfg.vol + '">' +
          '<span id="psVolVal">' + cfg.vol + '%</span></div></div>' +
          '<p class="hint" id="psMuteHint" hidden></p>' +
          '<div class="row"><span class="k">陪你到睡着<small>到点前 10 秒渐弱停声，' + XZ.esc(XZ.taWord()) + '会道一声晚安</small></span>' +
          '<div class="seg" id="psSleepSeg">' +
          '<button type="button" data-v="0"' + (slOn === '0' ? ' class="on"' : '') + '>关</button>' +
          '<button type="button" data-v="30"' + (slOn === '30' ? ' class="on"' : '') + '>30 分</button>' +
          '<button type="button" data-v="60"' + (slOn === '60' ? ' class="on"' : '') + '>60 分</button>' +
          '<button type="button" data-v="90"' + (slOn === '90' ? ' class="on"' : '') + '>90 分</button>' +
          '</div></div>' +
          '<p class="hint" id="psSleepVal"></p>' +

          /* ---- TA 插手的分寸 ---- */
          '<div class="sec-hd">TA 插手的分寸<span>概率都是 %</span></div>' +
          numRow('psReq', '邀你一起听', '回完一批话后掷一次（两次之间另有冷却）', cfg.reqProb, '%', 0, 100) +
          numRow('psNext', '曲终替你切歌', '', cfg.taNextProb, '%', 0, 100) +
          numRow('psRand', '曲终随手挑一首', '', cfg.taRandProb, '%', 0, 100) +
          numRow('psFav', '曲终帮你收藏', '收进「TA 的歌单」', cfg.taFavProb, '%', 0, 100) +
          numRow('psSay', '听到中段搭一句', '从主字卡库里挑——库里写什么就说什么', cfg.taSayProb, '%', 0, 100) +
          numRow('psCool', '邀你的冷却', '两次「一起听吗」之间至少隔', cfg.coolMin, '分钟', 1, 720) +
          '<button class="pbtn ghost wide" id="psDJ" type="button">让 TA 全权选歌</button>' +
          '<div class="pl-set-note">「全权」＝切歌 70 ＋ 随手 30，两枚相加一百＝曲终必是 TA 挑的那首。</div>' +

          /* ---- 摘一句 ---- */
          '<div class="sec-hd">摘 一 句<span>词进聊天</span></div>' +
          numRow('psLyrP', '这首过三成时掷一次', '有词才掷：网易云自带 ∶ 你配的 .lrc', cfg.lyricProb, '%', 0, 100) +
          numRow('psLyrM', '一次摘几行', '', cfg.lyricMax, '行', 1, 4) +
          '<div class="pl-set-note">' + XZ.esc(XZ.PL_SRC_SAY) + '。</div>' +
          '</div>';
        XZ.sheet('播放器设置', body, function (bd) {
          /* 接口：存（own-only 口径原样） */
          bd.querySelector('#psApiOk').addEventListener('click', function () {
            var s = String(bd.querySelector('#psApiIn').value || '').trim().replace(/\/+$/, '');
            if (s && !/^https?:\/\/\S+$/i.test(s)) { XZ.toast('填一整条 https 地址'); return; }
            XZ.plCfg().ncmApi = s;
            XZ.touch();
            XZ.toast(s ? '接口地址存了' : '清空了＝网易云这一路收起');
            XZ.closeSheet();
          });
          /* 测一下：真去敲一敲那台接口（屏上那句「先测一下」原来没钮，是句空话） */
          bd.querySelector('#psTest').addEventListener('click', function () {
            var base = String(bd.querySelector('#psApiIn').value || '').trim().replace(/\/+$/, '');
            if (!/^https?:\/\/\S+$/i.test(base)) { XZ.toast('先填一整条 https 地址'); return; }
            var btn = this;
            btn.disabled = true;
            var settled = false;
            var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
            var timer = setTimeout(function () {
              if (settled) return; settled = true;
              if (ctl) { try { ctl.abort(); } catch (e) {} }
              btn.disabled = false;
              XZ.toast('没答上（6 秒超时）——地址对吗？那台跑着吗？');
            }, 6000);
            fetch(base + '/search?keywords=%E6%B5%8B%E8%AF%95&limit=1&timestamp=' + Date.now(), ctl ? { signal: ctl.signal } : undefined)
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (j) {
                if (settled) return; settled = true; clearTimeout(timer); btn.disabled = false;
                if (j && j.result && Array.isArray(j.result.songs)) XZ.toast('通了：那台接口答上来了');
                else XZ.toast('答了但形状不对——不是 NeteaseCloudMusicApi 那个形状？');
              })
              .catch(function () {
                if (settled) return; settled = true; clearTimeout(timer); btn.disabled = false;
                XZ.toast('没答上（连不上／被拦）——先看那台接口跑着没');
              });
          });
          /* 音量：input 只动现场与读数，change 才落存（app.js 按钮音 sndTapVol 同款） */
          var volIn = bd.querySelector('#psVol');
          volIn.addEventListener('input', function () {
            bd.querySelector('#psVolVal').textContent = this.value + '%';
            XZ.plVol(this.value, false);
          });
          volIn.addEventListener('change', function () { XZ.plVol(this.value); });
          /* 静音总闸压的是现场音量，档位原样留着；这里把话说明，免得以为滑杆坏了 */
          var muteHint = bd.querySelector('#psMuteHint');
          function muteSay() {
            var m = !!(XZ.sound && XZ.sound.muted && XZ.sound.muted());
            muteHint.hidden = !m;
            muteHint.textContent = m ? '总闸静音中 · 这个档位留着，关掉静音就原样回来。' : '';
          }
          function onMute() {
            if (!document.getElementById('psMuteHint')) {
              document.removeEventListener('xz:mute', onMute);
              return;
            }
            muteSay();
          }
          document.addEventListener('xz:mute', onMute);
          muteSay();
          /* 定时停止：seg 四档；倒计时一行，弹层开着时自己走、关了自停（邮件面板同款） */
          var segEl = bd.querySelector('#psSleepSeg');
          function sleepSay() {
            var at = Number(XZ.plCfg().sleepAt) || 0;
            bd.querySelector('#psSleepVal').textContent = at > Date.now() ? '约 ' + XZ.leftText(at - Date.now()) + '后停' : '';
          }
          segEl.addEventListener('click', function (e) {
            var b = e.target.closest('[data-v]');
            if (!b) return;
            segEl.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
            var min = Number(b.dataset.v) || 0;
            XZ.plSleep(min);
            XZ.toast(min ? '设了：约 ' + min + ' 分钟后停声，到点渐弱' : '取消了定时');
            sleepSay();
          });
          sleepSay();
          var cd = setInterval(function () {
            if (!document.getElementById('psSleepVal')) { clearInterval(cd); return; }
            sleepSay();
          }, 15000);
          /* 五枚概率＋摘一句概率：改了就 clamp＋落存（回复设置 CHAT_PCT 同款写法） */
          var PCT = { psReq: 'reqProb', psNext: 'taNextProb', psRand: 'taRandProb', psFav: 'taFavProb', psSay: 'taSayProb', psLyrP: 'lyricProb' };
          Object.keys(PCT).forEach(function (id) {
            bd.querySelector('#' + id).addEventListener('change', function () {
              var v = Math.max(0, Math.min(100, Math.round(+this.value || 0)));
              this.value = v;
              XZ.plCfg()[PCT[id]] = v;
              XZ.save();
            });
          });
          bd.querySelector('#psCool').addEventListener('change', function () {
            var v = Math.max(1, Math.min(720, Math.round(+this.value || 1)));
            this.value = v; XZ.plCfg().coolMin = v; XZ.save();
          });
          bd.querySelector('#psLyrM').addEventListener('change', function () {
            var v = Math.max(1, Math.min(4, Math.round(+this.value || 1)));
            this.value = v; XZ.plCfg().lyricMax = v; XZ.save();
          });
          /* 让 TA 全权选歌：切 70 ∶ 随手 30＝曲终必是 TA 挑；面板两枚跟着亮 */
          bd.querySelector('#psDJ').addEventListener('click', function () {
            var c = XZ.plCfg();
            c.taNextProb = 70; c.taRandProb = 30;
            bd.querySelector('#psNext').value = 70;
            bd.querySelector('#psRand').value = 30;
            XZ.save();
            XZ.toast('以后曲终都由' + XZ.taWord() + '挑');
          });
        });
      }

      /* ---------- 事件 ---------- */
      el('plFile').addEventListener('change', function () {
        var files = this.files;
        if (!files || !files.length) return;
        XZ.plAddFiles(files).then(function (r) {
          var say = '加好了 ' + r.ok + ' 首';
          if (r.bad.length) say += ' · 有 ' + r.bad.length + ' 首没进来（' + r.bad[0] + (r.bad.length > 1 ? ' 等' : '') + '）';
          XZ.toast(say);
        });
        this.value = '';
      });
      /* 一条输入通吃：网易云链接先「看一眼」（plInspectNcm，只问不写库），
         把歌名/歌手/封面/会员标记摊给用户看清，确认才真正写库；其余照旧当音频直链直接加。 */
      var inspectText = '';
      function smartAdd(inputEl) {
        var v = String(inputEl.value || '').trim();
        if (!v) return;
        var nc = XZ.plParseNcm(v);
        if (!nc) {
          XZ.plAddSmart(v).then(function (r) { XZ.toast(r.say); if (r.ok) inputEl.value = ''; });
          return;
        }
        inspectText = v;
        inspect = { ok: false, kind: 'loading', say: '正在看这首歌…' };
        paintList();
        XZ.plInspectNcm(v).then(function (r) {
          inspect = r;
          paintList();
        });
      }
      /* 预览卡：确认＝真正写库；「知道了」与「取消」都只是收起预览。 */
      el('plInspect').addEventListener('click', function (e) {
        if (e.target.closest('#piNo')) { inspect = null; paintList(); return; }
        if (!e.target.closest('#piOk')) return;
        var r = inspect;
        if (!r || r.kind === 'loading') return;
        /* need-api 的歌曲：没有接口也要照贴（能放），这里 r.ok=false 但要放行 */
        var allowed = r.ok || (r.kind === 'need-api' && r.want === 'song');
        if (!allowed) { inspect = null; paintList(); return; }
        var txt = inspectText;
        XZ.plAddSmart(txt).then(function (out) {
          XZ.toast(out.say);
          inspect = null;
          el('plLinkIn').value = '';
          el('plNcmIn').value = '';
          paintList();
        });
      });
      el('plLinkBtn').addEventListener('click', function () { smartAdd(el('plLinkIn')); });
      el('plLinkIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') el('plLinkBtn').click(); });
      el('plNcmBtn').addEventListener('click', function () {
        var kw = el('plNcmIn').value.trim();
        if (!kw) return;
        /* 贴的是歌/歌单链接就不再当关键词搜——走通吃入口 */
        if (XZ.plParseNcm(kw)) { smartAdd(el('plNcmIn')); return; }
        ncmSearch(kw);
      });
      el('plNcmIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') el('plNcmBtn').click(); });
      el('plRes').addEventListener('click', function (e) {
        var b = e.target.closest('[data-cv]');
        if (!b) return;
        var row = plResRows && plResRows.rows.find(function (r) { return String(r.id) === b.dataset.cv; });
        if (!row) return;
        var t = XZ.plAddNcm(row.id, row.name, row.artist, row.dur);
        row.added = true;
        XZ.toast('《' + t.name + '》收进曲单了');
        paintList();
      });
      function activateRow(row, fromMain) {
        if (batch.on && fromMain) {
          var id = row.dataset.tid;
          if (batch.sel[id]) delete batch.sel[id]; else batch.sel[id] = 1;
          paintList();
          return;
        }
        XZ.plPlay(row.dataset.tid);
      }
      function onRows(e) {
        var del = e.target.closest('[data-del]');
        if (del) {
          var t = XZ.plById(del.dataset.del);
          XZ.confirm({
            title: '删 掉', body: '把《' + nm(t) + '》从曲单里删掉？' + (t && t.src === 'file' ? '本机文件一起清。' : ''),
            okText: '删', danger: true
          }).then(function (ok) { if (ok) XZ.plDel(del.dataset.del); });
          return;
        }
        var row = e.target.closest('[data-tid]');
        if (!row) return;
        /* 批量模式：点整行＝切勾选，不播放（TA 歌单那本不走批量） */
        activateRow(row, e.currentTarget === el('plRows'));
      }
      function onRowKey(e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var row = e.target.closest('[data-tid]');
        if (!row || e.target !== row) return;
        e.preventDefault();
        activateRow(row, e.currentTarget === el('plRows'));
      }
      el('plRows').addEventListener('click', onRows);
      el('plFavRows').addEventListener('click', onRows);
      el('plRows').addEventListener('keydown', onRowKey);
      el('plFavRows').addEventListener('keydown', onRowKey);
      /* 曲单里翻找：只过滤显示，不动曲库；批量「全选」跟着可见那几首走 */
      el('plFind').addEventListener('input', function () { findText = this.value; paintList(); });

      /* ---------- 批量：切换 / 全选 / 加入 TA 歌单 / 清会员歌 / 删除 / 退出 ---------- */
      el('plBtog').addEventListener('click', function () {
        batch.on = !batch.on;
        if (!batch.on) batch.sel = {};
        paintList();
      });
      function selIds() { return Object.keys(batch.sel).filter(function (k) { return batch.sel[k] && XZ.plById(k); }); }
      el('plBbar').addEventListener('click', function (e) {
        var b = e.target.closest('[data-b]');
        if (!b) return;
        var act = b.dataset.b;
        var ids = selIds();
        if (act === 'all') {
          var q = String(findText || '').trim();
          var all = XZ.plTracks().filter(function (x) {
            return !q || XZ.lang.match(nm(x) + ' ' + ar(x), q);
          });
          if (ids.length === all.length) batch.sel = {};
          else { batch.sel = {}; all.forEach(function (t) { batch.sel[t.id] = 1; }); }
          paintList();
          return;
        }
        if (act === 'exit') { batch.on = false; batch.sel = {}; paintList(); return; }
        if (act === 'fav') {
          if (!ids.length) { XZ.toast('先勾几首'); return; }
          var r = XZ.plBatchFav(ids, true);
          XZ.toast(r.changed ? '把 ' + r.changed + ' 首加进了' + XZ.taWord() + '的歌单' : '这几首早就在里面了');
          batch.sel = {}; paintList();
          return;
        }
        if (act === 'vip') {
          var vids = XZ.plVipIds();
          if (!vids.length) { XZ.toast('没有标着会员的歌（要填了接口导入才会标）'); return; }
          XZ.confirm({
            title: '清会员歌', body: '把标着会员／需购专辑的 ' + vids.length + ' 首从曲单里清掉？这些网页外链多半放不了。',
            okText: '清掉', danger: true
          }).then(function (ok) {
            if (!ok) return;
            var r = XZ.plBatchDel(vids);
            XZ.toast('清掉了 ' + r.removed + ' 首');
            batch.sel = {}; paintList();
          });
          return;
        }
        if (act === 'del') {
          if (!ids.length) { XZ.toast('先勾几首'); return; }
          XZ.confirm({
            title: '删 掉', body: '把选中的 ' + ids.length + ' 首从曲单里删掉？本机文件与自传的词会一起清。',
            okText: '删', danger: true
          }).then(function (ok) {
            if (!ok) return;
            var r = XZ.plBatchDel(ids);
            XZ.toast('删掉了 ' + r.removed + ' 首');
            batch.sel = {}; paintList();
          });
        }
      });
      el('plPlay').addEventListener('click', function () { XZ.plToggle(); });
      el('plPrev').addEventListener('click', function () { XZ.plPrev(); });
      el('plNext').addEventListener('click', function () { XZ.plNext(); });
      el('plMode').addEventListener('click', function () { XZ.plMode(); });
      el('plInv').addEventListener('click', function () {
        var t = XZ.plCur();
        if (t && XZ.plInviteMy(t.id)) {
          invitedTid = t.id;   /* 只记「我发出去了」；TA 有没有答应不臆测 */
          paintNow();
          XZ.toast('邀出去了，等 TA 一句');
        }
      });
      /* 配词：读用户自己的 .lrc 文本（字节走本机 IDB，pllyr:<tid>）。
         认不出 [分:秒] 时间标签＝照实说「不是一张词」，不硬收。 */
      el('plLrcBtn').addEventListener('click', function () { el('plLrcFile').click(); });
      el('plLrcFile').addEventListener('change', function () {
        var f = this.files && this.files[0];
        this.value = '';
        var t = XZ.plCur();
        if (!f || !t) return;
        var rd = new FileReader();
        rd.onload = function () {
          XZ.plLrcSet(t.id, String(rd.result || '')).then(function (r) {
            if (r) XZ.toast('词配好了（认出 ' + r.n + ' 行），放这首就能看着词听');
            else XZ.toast('这不是一张词：没认出 [分:秒] 时间标签');
          }, function () { XZ.toast('这张词没存下（本机存不了）'); });
        };
        rd.onerror = function () { XZ.toast('这张词读不进来'); };
        rd.readAsText(f);
      });
      var seekEl = el('plSeek');
      seekEl.addEventListener('pointerdown', function () { seeking = true; });
      seekEl.addEventListener('input', function () {   /* 拖着走时填充也跟着走 */
        this.style.setProperty('--pl-pct', (this.value / 10).toFixed(1) + '%');
      });
      seekEl.addEventListener('change', function () {
        XZ.plSeek(this.value / 1000);
        seeking = false;
      });
      /* 「‹」回上一页：聊天页浮条／面板进来的回聊天页，别的页进来的回那一页。 */
      root.querySelector('[data-act="back"]').addEventListener('click', function () { XZ.back('home'); });
      root.querySelector('[data-act="set"]').addEventListener('click', openSet);
      /* 权限中心「细调」跳进来（2026-11-19）：直接翻出播放器设置弹层。 */
      XZ.plOpenSet = openSet;

      /* ---------- 重画与清理 ---------- */
      var onData = function () { paint(); };
      var onPl = function () { paintNow(); };   /* 时钟只走这一路，曲单不跟着重建 */
      document.addEventListener('xz:data', onData);
      document.addEventListener('xz:pl', onPl);
      paint();
      return function () {
        document.removeEventListener('xz:data', onData);
        document.removeEventListener('xz:pl', onPl);
      };
    }
  };

  var I = {
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 5.6v12.8L9.4 12 19 5.6Z" fill="currentColor" stroke="none"/><path d="M5.6 5.6v12.8"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5.6v12.8L14.6 12 5 5.6Z" fill="currentColor" stroke="none"/><path d="M18.4 5.6v12.8"/></svg>'
  };
})();
