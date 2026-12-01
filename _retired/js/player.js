/* 已退场（2026-11-26）：功能整体删除，此文件仅留档，运行时不加载。
   老存档里的 data.player / settings.player 与 plfile: / pllyr: 字节仍兼容保留，
   将来要接回从这里拿（据 AGENTS.md §4a）。 */
/* ===== 一起听（播放器 · 精简版，2026-11-18）=====
   三面一壳的言字卡版在那边（8000+ 行）；本仓是同源精简版：一张页（正在播 ＋ 曲单）
   ＋ 一枚贴底小面板 ＋ 聊天里那枚邀请卡。权限面板先不做——概率全走 XZ.plCfg() 出厂值，
   日后要按人分档再抬出来（言字卡 PL_PERMS 那套是现成参考）。

   音源三路（own-only，2026-11-18 侵权评估后定的口径，比言字卡保守）：
     ① 本机文件   —— IndexedDB 'plfile:<id>'（Blob 直存，≤25MB／首）。个人欣赏，零风险。
     ② 音频直链   —— 用户自己贴的 URL。链是人贴的，站只做播放器。
     ③ 网易云     —— **搜歌／导歌单只走用户自填的接口**（settings.player.ncmApi，NeteaseCloudMusicApi 形状）。
       不内置任何公开 meting 实例＝本站不替访问者挑第三台机器；没填＝搜歌与歌单导入这两件不出现。
       但**单首的歌不填也能放**：贴歌曲链接时走网易自己的外链跳转（/song/media/outer/url，302 到 CDN，
       浏览器直接从网易取流，站里零字节；VIP/版权受限的歌它会 404，由播放器照实说）。
       言字卡 #4711 复核过：填了自己那台就该只用自己那台，own-only 是最轻的合规形态。
     屏上一行音源说明（XZ.PL_SRC_SAY，与言字卡 #4711 同一句口径）。

   TA 侧（照 mochi／言字卡触发口径；概率出厂值，播放器设置弹层里可调——
     言字卡 PL_PERMS 那套的精简版，另给一档「让 TA 全权选歌」预设）：
     · TA 回完一批话 2 秒后掷 reqProb（5%）邀你一起听；冷却 coolMin 分钟；
       正在放歌不打断（没声音时才邀）；曲库空着不邀。
     · 曲终依次掷 taNextProb（15%）切下一首 ∶ taRandProb（10%）随手挑一首；
       都没中就按模式走（顺序／单曲／随机）＝音乐自己接着响，TA 只是偶尔插手。
     · taFavProb（20%）帮你收藏＝t.fav 记一笔＋聊天里说一声。
     · 摘一句 lyricProb（60%）∶这一首进度过了 30% 掷一次；两张之间隔 12 分钟；
       有词才掷（网易云自带 ∶ 自传的 .lrc），没词＝不掷，不装作有。
     · 听到中段搭一句 taSayProb（15%）∶进度过 45% 从主字卡库抽一句——TA 的话术
       永远来自字卡库，不另写一套文案；与摘一句共用 chatDone 这枚每轨闸＝同一首最多插一句。
     · 我邀 TA ∶ 70% 答应（「好呀，一起听。」）30% 说先不听——答的话走普通气泡，
       不为答复另画一种卡（精简版不造第二种零件）。

   词 ∶ 展示不落盘（内存缓存一场归零，比「摘一句进聊天」还轻）。本机／直链可自传
     .lrc：字节存本机 IDB（pllyr:<tid>），轨上 t.lrc 只记一枚有词标记——own-only 精神。
   音量 ∶ settings.player.vol（0~100，出厂 80）。定时停止「陪你到睡着」存**绝对时刻**
     settings.player.sleepAt（0＝关，不存倒计时——本仓「存时刻不存 setTimeout」口径）：
     最后 10 秒渐弱，到点停声＋TA 道一声晚安；过点的旧钟在下次开播前静默作废。
   听歌的账 ∶ data.player 里 firstAt（第一次一起听）∶ tracks[].plays（听过几次）∶
     log（一天一首只记一笔，状态页摞时间线用；上限 400 剪回 100＝statusLog 同一档）。
   ncm 的声音直链有时效（约 20 分钟）：urlCache 按 {u,at} 存，过 18 分钟作废重取。

   数据：data.player（老档缺键当场补出厂＝rpAuto 同一手法，零迁移）∶
     settings.player（读只走 XZ.plCfg()，缺项回落出厂）。
   页面 js/view-player.js ∶ 排法在 css/muse-views.css 的 .plpage 一段（零件全引 muse 那套）。
   聊天卡画手 XZ.PlInv.render 由 js/view-chuanxun.js 按 kind==='plinv' 分发（与 XZ.Ask.render 同一手法）。
   量具 tools/_smoke_pl_together.cjs。 */

(function () {

  /* ---------- 音源说明（与言字卡 #4711 同一句，常量只此一份） ---------- */
  XZ.PL_SRC_SAY = '音源来自网易云的接口，仅供个人试听 · 喜欢这首歌请去官方 App 支持正版';
  XZ.PL_FILE_MAX = 25 * 1024 * 1024;   // 单个音频上限（言字卡 #1933 同款：Blob 直存＝原字节数）
  /* 自传的歌与词：引用只记在 data.player 的 fid/lrc 标记里，不写 idb: 钥匙。
     写入侧登记豁免前缀，免得「查看存储」把人传进来的歌当孤儿清掉。 */
  if (XZ.idbPin) { XZ.idbPin('plfile:'); XZ.idbPin('pllyr:'); }

  /* ---------- 数据（老档零迁移：缺键当场补，脏形状当场收） ---------- */
  XZ.plRoot = function () {
    var d = XZ.data;
    if (!d.player || typeof d.player !== 'object' || Array.isArray(d.player)) {
      d.player = { tracks: [], current: '', mode: 'order', lastInviteAt: 0, lastLyricAt: 0, lyricDone: {}, firstAt: 0, log: [], chatDone: {} };
    }
    var p = d.player;
    if (!Array.isArray(p.tracks)) p.tracks = [];
    p.tracks = p.tracks.filter(function (t) {
      return t && typeof t === 'object' && t.id && (t.src === 'file' ? !!t.fid : t.src === 'link' ? !!t.url : t.src === 'ncm' ? !!t.nid : false);
    });
    /* 封面与会员标记（2026-11-19）：只收字符串外链 URL（浏览器直连网易 CDN，站里零字节），
       fee 收数字（0 免费 / 1 会员 / 4 需购专辑）。脏形状当场抹掉，别让坏数据进渲染。 */
    p.tracks.forEach(function (t) {
      if (t.cover !== undefined && typeof t.cover !== 'string') delete t.cover;
      if (t.cover && !/^https?:\/\//i.test(t.cover)) delete t.cover;
      if (t.fee !== undefined) {
        var f = Number(t.fee);
        if (!isFinite(f) || f < 0) delete t.fee; else t.fee = Math.round(f);
      }
    });
    if (p.mode !== 'order' && p.mode !== 'loopOne' && p.mode !== 'shuffle') p.mode = 'order';
    if (typeof p.lastInviteAt !== 'number' || !isFinite(p.lastInviteAt) || p.lastInviteAt < 0) p.lastInviteAt = 0;
    if (typeof p.lastLyricAt !== 'number' || !isFinite(p.lastLyricAt) || p.lastLyricAt < 0) p.lastLyricAt = 0;
    if (!p.lyricDone || typeof p.lyricDone !== 'object' || Array.isArray(p.lyricDone)) p.lyricDone = {};
    /* chatDone ∶ 摘一句与中段搭话共用的每轨一句闸；log ∶ 一天一首一笔的听歌账 */
    if (!p.chatDone || typeof p.chatDone !== 'object' || Array.isArray(p.chatDone)) p.chatDone = {};
    if (!Array.isArray(p.log)) p.log = [];
    if (typeof p.firstAt !== 'number' || !isFinite(p.firstAt) || p.firstAt < 0) p.firstAt = 0;
    if (typeof p.current !== 'string') p.current = '';
    return p;
  };
  /* 权限中心的「一起听里 TA 搭话」总闸：只管 TA 主动发出的那几路
     （邀请／切歌／收藏／摘词／中段搭话），不管播放本身。 */
  function taOn() { return !XZ.permOn || XZ.permOn('player'); }

  XZ.plCfg = function () {
    var s = XZ.data.settings;
    if (!s.player || typeof s.player !== 'object') s.player = {};
    var c = s.player;
    if (typeof c.ncmApi !== 'string') c.ncmApi = '';
    function pct(k, dv) {
      var n = Number(c[k]);
      if (!isFinite(n) || n < 0) n = dv;
      if (n > 100) n = 100;
      c[k] = Math.round(n);
    }
    pct('reqProb', 5); pct('taNextProb', 15); pct('taRandProb', 10); pct('taFavProb', 20); pct('lyricProb', 60); pct('taSayProb', 15);
    var lm = Number(c.lyricMax); if (!isFinite(lm) || lm < 1) lm = 1; if (lm > 4) lm = 4; c.lyricMax = Math.round(lm);
    var cm = Number(c.coolMin); if (!isFinite(cm) || cm < 1) cm = 1; if (cm > 720) cm = 720; c.coolMin = Math.round(cm);
    /* 音量档（0~100，出厂 80）与定时停止（绝对时刻，0＝关）。过点的旧钟不在这里作废：
       sleepTick 在播着时到场兑现（渐弱＋晚安），plPlay 开播前把陈钟静默丢掉。 */
    var vv = Number(c.vol); if (!isFinite(vv) || vv < 0) vv = 80; if (vv > 100) vv = 100; c.vol = Math.round(vv);
    var sa = Number(c.sleepAt) || 0; if (sa < 0) sa = 0; c.sleepAt = sa;
    return c;
  };
  /* 网易云接口基地址：**own-only，没有兜底**（与言字卡 _plNcmBase 的 own || 公开不同——
     本仓不内置公开实例，没填就是没有这一路，屏上照实说）。
     注意：没填＝搜歌/歌单导入不出现；**单首的歌贴链接照样能放**，走下面 plOuter 那条外链。 */
  XZ.plNcmBase = function () { return XZ.plCfg().ncmApi.trim().replace(/\/+$/, ''); };
  /* 网易外链跳转的基地址：默认就是网易自己（302 到 CDN，不经过第三台机器）。
     量具把它指到 mock（XZ.plOuterBase = 'http://127.0.0.1:…'），生产永远走默认。 */
  XZ.plOuterBase = '';
  XZ.plOuter = function () { return XZ.plOuterBase || 'https://music.163.com'; };

  XZ.plTracks = function () { return XZ.plRoot().tracks; };
  XZ.plById = function (id) { return XZ.plTracks().find(function (t) { return t.id === id; }) || null; };
  XZ.plCur = function () { return XZ.plById(XZ.plRoot().current); };

  var SRC_NAME = { file: '本机', link: '直链', ncm: '网易云' };
  XZ.plSrcName = function (t) { return SRC_NAME[t && t.src] || ''; };

  /* ---------- 曲库写入口（页面不直接改 data.player） ---------- */
  function newTrack(o) {
    var p = XZ.plRoot();
    p.tracks.push(o);
    XZ.touch();
    return o;
  }
  /* 本机文件：一批进来逐个验（超限与不是音频的当场说，不悄悄丢）。 */
  XZ.plAddFiles = function (files) {
    files = Array.prototype.slice.call(files || []);
    var ok = 0, bad = [];
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (!f) return;
        if (!/^audio\//i.test(f.type || '') && !/\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(f.name || '')) { bad.push(f.name + '（不是音频）'); return; }
        if (f.size > XZ.PL_FILE_MAX) { bad.push(f.name + '（超过 25MB）'); return; }
        var id = XZ.uid('t');
        return XZ.idbSet('plfile:' + id, f).then(function () {
          newTrack({ id: id, name: String(f.name || '').replace(/\.[a-z0-9]+$/i, ''), artist: '本机', src: 'file', fid: id, dur: 0, added: Date.now() });
          ok++;
        }, function () { bad.push(f.name + '（本机存不下）'); });
      });
    });
    return chain.then(function () { return { ok: ok, bad: bad }; });
  };
  XZ.plAddLink = function (url, name) {
    var u = String(url || '').trim();
    if (!/^https?:\/\/\S+$/i.test(u)) return null;
    var nm = String(name || '').trim() || decodeURIComponent(u.split('/').pop() || '').split('?')[0] || '直链的歌';
    return newTrack({ id: XZ.uid('t'), name: nm.slice(0, 60), artist: '直链', src: 'link', url: u, dur: 0, added: Date.now() });
  };
  XZ.plAddNcm = function (nid, name, artist, durSec, cover, fee) {
    var t = { id: XZ.uid('t'), name: String(name || ('歌 ' + nid)).slice(0, 60), artist: String(artist || '网易云').slice(0, 40), src: 'ncm', nid: String(nid), dur: Math.round(durSec || 0), added: Date.now() };
    if (typeof cover === 'string' && /^https?:\/\//i.test(cover)) t.cover = cover;
    if (fee !== undefined && fee !== null && isFinite(Number(fee))) t.fee = Math.round(Number(fee));
    return newTrack(t);
  };
  /* 会员标记：网易 fee 字段 1=VIP 专属 / 4=需购专辑，网页外链都放不了。
     只读接口返回的元数据，不探测音频、不碰登录态。 */
  XZ.plIsVip = function (t) { return !!t && (t.src === 'ncm') && (t.fee === 1 || t.fee === 4); };
  /* 从接口返回的歌曲对象里取封面外链：al.picUrl ∶ album.picUrl ∶ pic ∶ cover。
     只留 URL 字符串给浏览器直连网易 CDN，不下载、不缓存字节（own-only 精神）。 */
  function pickCover(s) {
    if (!s) return '';
    var c = (s.al && s.al.picUrl) || (s.album && (s.album.picUrl || s.album.blurPicUrl)) || s.pic || s.cover || '';
    c = String(c || '').replace(/^http:\/\//i, 'https://');
    return /^https:\/\//i.test(c) ? c : '';
  }
  function pickFee(s) {
    var f = s ? Number(s.fee) : 0;
    return isFinite(f) && f >= 0 ? Math.round(f) : 0;
  }

  /* ---------- 网易云的「贴链接」：认得出歌曲与歌单，走自己那台接口（own-only 不变） ----------
     认三种壳：music.163.com/#/song?id=…（用户复制的那种）∶ music.163.com/song?id=…
     ∶ y.music.163.com/m/song?id=…（App 分享文案里的）；歌单同理（playlist）。
     分享文案整段贴进来也认（在全文里找那一段链接）。 */
  XZ.plParseNcm = function (text) {
    var s = String(text || '');
    var m = s.match(/music\.163\.com\/(?:#\/)?(song|playlist)\?[^#\s]*?\bid=(\d+)/);
    if (!m) m = s.match(/y\.music\.163\.com\/m\/(song|playlist)\?[^#\s]*?\bid=(\d+)/);
    if (!m) return null;
    return { kind: m[1] === 'song' ? 'song' : 'playlist', id: m[2] };
  };
  /* 贴歌曲链接收歌：**不需要接口**——没配接口也能收（放的时候走网易外链）；
     配了接口就先问 `/song/detail` 要歌名/歌手/时长，答不上照歌号落个占位名。 */
  XZ.plAddNcmByUrl = function (nid) {
    nid = String(nid);
    var got = XZ.plTracks().filter(function (t) { return t.src === 'ncm' && String(t.nid) === nid; })[0];
    if (got) return Promise.resolve({ ok: true, kind: 'dup', say: '《' + got.name + '》已经在曲单里了' });
    var base = XZ.plNcmBase();
    if (!base) {
      XZ.plAddNcm(nid, '网易云 ' + nid, '网易云', 0);
      return Promise.resolve({ ok: true, kind: 'song', say: '收进曲单了（没接口取不到歌名，先按歌号记着；放的时候走网易外链）' });
    }
    return fetch(base + '/song/detail?ids=' + encodeURIComponent(nid) + '&timestamp=' + Date.now())
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var s = j && Array.isArray(j.songs) && j.songs[0];
        var name = (s && s.name) || ('网易云 ' + nid);
        var ar = s && (s.ar || s.artists) || [];
        var artist = ar.map(function (a) { return a.name || ''; }).filter(Boolean).join(' / ') || '网易云';
        var dur = s ? Math.round((s.dt || s.duration || 0) / 1000) : 0;
        XZ.plAddNcm(nid, name, artist, dur, pickCover(s), pickFee(s));
        var vip = XZ.plIsVip({ src: 'ncm', fee: pickFee(s) });
        return { ok: true, kind: 'song', say: '收进曲单了：《' + name + '》' + (vip ? '（会员歌，网页外链可能放不了）' : ''), vip: vip };
      }, function () {
        XZ.plAddNcm(nid, '网易云 ' + nid, '网易云', 0);
        return { ok: true, kind: 'song', say: '收进曲单了（歌名没取到，先按歌号 ' + nid + ' 记着）' };
      });
  };
  /* 贴歌单链接整单导入：**要读一份列表 JSON，浏览器直连 music.163.com 会被 CORS 挡住**，
     所以这条路必须先有一台自己的接口（单首的歌不用——贴链接走网易外链就能放）。
     先 /playlist/track/all（新接口），答不上退 /playlist/detail 的 playlist.tracks。
     按歌号去重（已在曲单的不重复收）；一单最多先收 300 首；一批只 touch 一次（别逐首刷页面）。 */
  XZ.plImportPlaylist = function (pid) {
    var base = XZ.plNcmBase();
    if (!base) return Promise.resolve({ ok: false, kind: 'need-api', say: '导歌单要先有一台你自己的接口（浏览器读不到网易的歌单列表）；单首的歌贴链接就能放' });
    var cap = 300;
    function pick(j) {
      if (!j) return null;
      var songs = j.songs || (j.playlist && j.playlist.tracks);
      return Array.isArray(songs) ? songs : null;
    }
    return fetch(base + '/playlist/track/all?id=' + encodeURIComponent(String(pid)) + '&limit=' + cap + '&timestamp=' + Date.now())
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (j) {
        var songs = pick(j);
        if (songs) return songs;
        return fetch(base + '/playlist/detail?id=' + encodeURIComponent(String(pid)) + '&timestamp=' + Date.now())
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; })
          .then(function (j2) { return pick(j2); });
      })
      .then(function (songs) {
        if (!songs || !songs.length) return { ok: false, kind: 'none', say: '这单没导进来（接口没答上，或这单本来就空）' };
        var p = XZ.plRoot();
        var have = {};
        p.tracks.forEach(function (t) { if (t.src === 'ncm') have[String(t.nid)] = 1; });
        var added = 0, vipN = 0;
        songs.slice(0, cap).forEach(function (s) {
          if (!s || !s.id || have[String(s.id)]) return;
          var ar = s.ar || s.artists || [];
          var artist = ar.map(function (a) { return a.name || ''; }).filter(Boolean).join(' / ');
          var fee = pickFee(s);
          var cover = pickCover(s);
          p.tracks.push({
            id: XZ.uid('t'), name: String(s.name || ('歌 ' + s.id)).slice(0, 60),
            artist: String(artist || '网易云').slice(0, 40), src: 'ncm', nid: String(s.id),
            dur: Math.round((s.dt || s.duration || 0) / 1000), added: Date.now(),
            cover: cover, fee: fee
          });
          if (fee === 1 || fee === 4) vipN++;
          have[String(s.id)] = 1;
          added++;
        });
        if (added) XZ.touch();
        return {
          ok: true, kind: 'playlist', added: added, total: songs.length, vip: vipN,
          say: added
            ? '歌单导进来了：收了 ' + added + ' 首' + (vipN ? '（其中 ' + vipN + ' 首会员歌，网页外链放不了）' : '') + (songs.length > cap ? '（一单先收前 ' + cap + ' 首）' : '')
            : '这单的歌已经都在曲单里了'
        };
      });
  };
  /* 贴链接前的「看一眼」：只问详情不写库，给用户看清歌名/歌手/封面/会员标记再决定收不收。
     同样守 own-only——没接口就照实说（歌曲仍可贴链接放，歌单没接口读不到）；不登录、不探测音频字节。 */
  XZ.plInspectNcm = function (text) {
    var nc = XZ.plParseNcm(String(text || '').trim());
    if (!nc) return Promise.resolve({ ok: false, kind: 'bad', say: '这不是网易云的歌曲 / 歌单链接' });
    var base = XZ.plNcmBase();
    if (!base) {
      return Promise.resolve({
        ok: false, kind: 'need-api', want: nc.kind, id: nc.id,
        say: nc.kind === 'song'
          ? '没接口取不到歌名与封面；不过这首贴进去照样能放（走网易外链）'
          : '读歌单要先有一台你自己的接口（浏览器读不到网易的列表）'
      });
    }
    if (nc.kind === 'song') {
      return fetch(base + '/song/detail?ids=' + encodeURIComponent(nc.id) + '&timestamp=' + Date.now())
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var s = j && Array.isArray(j.songs) && j.songs[0];
          if (!s) return { ok: false, kind: 'none', say: '接口答了，但没给这首歌的信息' };
          var ar = s.ar || s.artists || [];
          return {
            ok: true, kind: 'song', id: nc.id,
            name: String(s.name || ('歌 ' + nc.id)),
            artist: ar.map(function (a) { return a.name || ''; }).filter(Boolean).join(' / '),
            cover: pickCover(s), fee: pickFee(s), vip: (pickFee(s) === 1 || pickFee(s) === 4),
            dur: Math.round((s.dt || s.duration || 0) / 1000)
          };
        }, function () { return { ok: false, kind: 'no-answer', say: '那台接口没答上（连不上／超时）' }; });
    }
    return fetch(base + '/playlist/track/all?id=' + encodeURIComponent(nc.id) + '&limit=300&timestamp=' + Date.now())
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (j) {
        var songs = j && j.songs;
        if (!Array.isArray(songs) || !songs.length) {
          return fetch(base + '/playlist/detail?id=' + encodeURIComponent(nc.id) + '&timestamp=' + Date.now())
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; })
            .then(function (j2) { return { songs: j2 && j2.playlist && j2.playlist.tracks }; });
        }
        return { songs: songs };
      })
      .then(function (j) {
        var songs = j && Array.isArray(j.songs) ? j.songs : [];
        if (!songs.length) return { ok: false, kind: 'none', say: '这单没读到（接口没答上，或本来就空）' };
        var vipN = 0, sample = [];
        for (var i = 0; i < songs.length; i++) {
          var s = songs[i]; if (!s) continue;
          var f = pickFee(s); if (f === 1 || f === 4) vipN++;
          if (sample.length < 5) {
            var ar = s.ar || s.artists || [];
            sample.push({ name: String(s.name || ''), artist: ar.map(function (a) { return a.name || ''; }).filter(Boolean).join(' / '), vip: (f === 1 || f === 4) });
          }
        }
        return { ok: true, kind: 'playlist', id: nc.id, total: songs.length, vip: vipN, sample: sample };
      }, function () { return { ok: false, kind: 'no-answer', say: '那台接口没答上（连不上／超时）' }; });
  };
  /* 一条输入通吃的入口：网易云歌/歌单链接 → 上面两条路；其余照旧当音频直链。
     页面照返回的 say 说话，别自己再编文案。 */
  XZ.plAddSmart = function (text) {
    var s = String(text || '').trim();
    var nc = XZ.plParseNcm(s);
    if (nc) return nc.kind === 'song' ? XZ.plAddNcmByUrl(nc.id) : XZ.plImportPlaylist(nc.id);
    var t = XZ.plAddLink(s);
    if (!t) return Promise.resolve({ ok: false, kind: 'bad', say: '贴一条 http(s) 音频直链，或网易云歌曲 / 歌单的分享链接' });
    return Promise.resolve({ ok: true, kind: 'link', say: '加好了《' + t.name + '》' });
  };
  XZ.plDel = function (id) {
    var p = XZ.plRoot();
    var i = p.tracks.findIndex(function (t) { return t.id === id; });
    if (i < 0) return false;
    var t = p.tracks[i];
    p.tracks.splice(i, 1);
    if (t.src === 'file') { try { XZ.idbDel('plfile:' + t.fid); } catch (e) {} }
    if (t.lrc) { try { XZ.idbDel('pllyr:' + t.id); } catch (e) {} }   /* 自传的词文件一起清 */
    delete lyricCache[id];
    /* 删到正在播那首＝真停声（XZ.plStopAll 才是公开的停手，engine 只露 fire；
       旧句 engine.stop() 是死调用，删到 current 时抛 TypeError，量具 H7 逮住）。 */
    if (p.current === id) { if (XZ.plStopAll) XZ.plStopAll(); p.current = ''; }
    XZ.touch();
    return true;
  };
  /* 批量操作（2026-11-19，纯本地曲库动作，零合规面）：都是用户勾选后的显式动作，
     不模拟 TA 说话、不碰聊天。批量删复用 plDel（本机字节与自传词一起清、正在播的那首会停）。 */
  XZ.plBatchDel = function (ids) {
    ids = Array.isArray(ids) ? ids.slice() : [];
    var n = 0;
    ids.forEach(function (id) { if (XZ.plDel(id)) n++; });
    return { removed: n, left: XZ.plTracks().length };
  };
  XZ.plBatchFav = function (ids, on) {
    ids = Array.isArray(ids) ? ids.slice() : [];
    var n = 0;
    ids.forEach(function (id) {
      var t = XZ.plById(id);
      if (!t) return;
      if (on) { if (!t.fav) { t.fav = 1; n++; } }
      else { if (t.fav) { delete t.fav; n++; } }
    });
    if (n) XZ.touch();
    return { changed: n };
  };
  /* 一键清会员歌：把接口标过 fee 1/4 的挑出来（自己的标记，不重新探测音频）。 */
  XZ.plVipIds = function () {
    return XZ.plTracks().filter(XZ.plIsVip).map(function (t) { return t.id; });
  };

  /* ---------- 播放引擎 ---------- */
  var urlCache = {};   // nid → 声音直链（一场一份，刷新归零——plSrcOf 在外面用，必须住模块层）
  var engine = (function () {
    var audio = null, objUrl = '';
    /* 静音模式（2026-11-20）：只把音量压到 0，不 pause——歌单、进度、定时停照走。
       用户自己调的音量档留在 XZ.plCfg().vol 里没动，关掉静音就原样回来。 */
    function volNow() {
      var v = Math.max(0, Math.min(1, XZ.plCfg().vol / 100));
      return (XZ.sound && XZ.sound.muted && XZ.sound.muted()) ? 0 : v;
    }
    document.addEventListener('xz:mute', function () {
      if (audio) audio.volume = volNow();
      fire();
    });
    function el() {
      if (audio) return audio;
      audio = new Audio();
      audio.preload = 'metadata';
      audio.volume = volNow();
      audio.addEventListener('ended', onEnded);
      audio.addEventListener('loadedmetadata', function () {
        var t = XZ.plCur();
        if (t && audio.duration && isFinite(audio.duration) && !t.dur) { t.dur = Math.round(audio.duration); XZ.touch(); }
      });
      audio.addEventListener('timeupdate', onTime);
      audio.addEventListener('error', function () {
        if (!audio.src) return;
        /* 源放不出来分档说清：外链 404＝VIP/版权；接口空 url＝版权/登录；直链失效；本机文件被清 */
        var t = XZ.plCur();
        var say = t && t.src === 'ncm'
          ? (XZ.plNcmBase()
              ? '这首放不出来：那台接口没给声音（版权或要登录的 VIP）'
              : '这首放不出来：网易外链不给放（可能是 VIP 或版权受限；配一台接口可以再试）')
          : (t && t.src === 'file' ? '这首放不出来（本机文件可能被清掉了）' : '这首放不出来（链接可能失效了）');
        try { XZ.toast(say); } catch (e) {}
      });
      return audio;
    }
    function fire() { try { document.dispatchEvent(new CustomEvent('xz:pl')); } catch (e) {} }
    function playing() { return !!(audio && !audio.paused && audio.src); }

    function onTime() {
      fire();
      lyricMaybe();
      sayMaybe();
      sleepTick();
    }
    function onEnded() {
      var p = XZ.plRoot(), cur = XZ.plCur();
      fire();
      if (!cur) return;
      taFavMaybe(cur);                       // 收藏独立掷：切不切歌都算「这一首听完了」
      var cfg = XZ.plCfg(), cid = XZ.contactId();
      var nextT = null, said = '';
      if (taOn() && cfg.taNextProb > 0 && Math.random() * 100 < cfg.taNextProb) {
        nextT = nextInOrder(cur); said = '替你切到下一首';
      } else if (taOn() && cfg.taRandProb > 0 && Math.random() * 100 < cfg.taRandProb) {
        var pool = p.tracks.filter(function (t) { return t.id !== cur.id; });
        nextT = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null; said = '随手挑了一首';
      }
      if (!nextT) nextT = p.mode === 'loopOne' ? cur : (p.mode === 'shuffle' ? (p.tracks[Math.floor(Math.random() * p.tracks.length)] || cur) : nextInOrder(cur));
      if (said) taSay(XZ.ta(said + '——《' + cur.name + '》挺适合的。'), cid);
      if (nextT) XZ.plPlay(nextT.id);
    }
    function nextInOrder(cur) {
      var p = XZ.plRoot(), i = p.tracks.findIndex(function (t) { return t.id === cur.id; });
      if (i < 0) return p.tracks[0] || null;
      return p.tracks[(i + 1) % p.tracks.length] || null;
    }
    function stop() { try { if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); } } catch (e) {} if (objUrl) { try { URL.revokeObjectURL(objUrl); } catch (e) {} objUrl = ''; } fire(); }

  XZ.plPlay = function (id) {
    var t = XZ.plById(id);
    if (!t) return Promise.resolve(false);
    var p = XZ.plRoot();
    /* 过点的旧钟（页面关着跨过 22:30 这类）静默作废：不道晚安也不停声，
       今晚要听就重新上钟；还在走 or 刚到点的钟交给 sleepTick 兑现。 */
    var c0 = XZ.plCfg();
    if (c0.sleepAt && c0.sleepAt <= Date.now()) { c0.sleepAt = 0; }
    p.current = id;
    XZ.touch();
    fire();
    return XZ.plSrcOf(t).then(function (u) {
      if (XZ.plRoot().current !== id) return false;
      if (!u) {
        /* 走到这里只剩「配了接口、那台回了空 url」（版权或要登录）与「直链失效」两种 */
        var say = t.src === 'ncm'
          ? '这首那台接口没给声音（版权限制或要登录的 VIP 歌）'
          : '这首取不到声音（链接可能失效了）';
        try { XZ.toast(say); } catch (e) {}
        return false;
      }
      var a = el();
      if (objUrl) { try { URL.revokeObjectURL(objUrl); } catch (e) {} objUrl = ''; }
      if (/^blob:/.test(u)) objUrl = u;
      a.src = u;
      /* 等 play() 真落地再回话：被浏览器拦了自动播放＝照实回 false 并说一句，
         不许「说播了其实没响」（言字卡 #514 那一族「一声不响」的教训）。 */
      return Promise.resolve(a.play()).then(function () {
        /* 账三笔，只在真响起来那一刻落：听过几次、第一次是何时、今天听过哪些（一天一首一笔） */
        t.plays = (Number(t.plays) || 0) + 1;
        if (!p.firstAt) p.firstAt = Date.now();
        plLogPush(XZ.contactId(), t);
        XZ.touch();
        fire();
        return true;
      }, function () {
        /* play() 被拒有两族：自动播放被拦（元素没有 error）／源根本放不出来（error 有值）。
           外链 404（VIP/版权）属于后一族——错怪成「浏览器拦了自动播放」会让人白点半天。 */
        var aRef = a;
        setTimeout(function () {
          if (aRef.error) return;   /* 源放不出来：交给 error 监听说更准的那句 */
          try { XZ.toast('浏览器拦了自动播放——再点一下播放键'); } catch (e) {}
        }, 300);
        fire();
        return false;
      });
    });
  };
    XZ.plToggle = function () {
      var a = el(), cur = XZ.plCur();
      if (!cur) { var p = XZ.plRoot(); if (p.tracks.length) return XZ.plPlay(p.tracks[0].id); return Promise.resolve(false); }
      if (a.paused) { if (!a.src) return XZ.plPlay(cur.id); var pr = a.play(); if (pr && pr.catch) pr.catch(function () {}); }
      else a.pause();
      fire();
      return Promise.resolve(true);
    };
    XZ.plPrev = function () {
      var p = XZ.plRoot(), cur = XZ.plCur();
      if (!p.tracks.length) return;
      var i = cur ? p.tracks.findIndex(function (t) { return t.id === cur.id; }) : 0;
      XZ.plPlay(p.tracks[(i - 1 + p.tracks.length) % p.tracks.length].id);
    };
    XZ.plNext = function () {
      var p = XZ.plRoot(), cur = XZ.plCur();
      if (!p.tracks.length) return;
      var n = cur ? nextInOrder(cur) : p.tracks[0];
      XZ.plPlay(p.mode === 'shuffle' ? (p.tracks[Math.floor(Math.random() * p.tracks.length)] || n).id : n.id);
    };
    XZ.plMode = function () {
      var p = XZ.plRoot();
      p.mode = p.mode === 'order' ? 'loopOne' : p.mode === 'loopOne' ? 'shuffle' : 'order';
      XZ.touch(); fire();
      return p.mode;
    };
    XZ.plSeek = function (ratio) {
      var a = el();
      if (a.duration && isFinite(a.duration)) a.currentTime = Math.max(0, Math.min(1, ratio)) * a.duration;
      fire();
    };
    /* 音量档（0~100）：save=false 只动现场不落存——range 的 input 一秒几十发，
       change 才持久（app.js 按钮音 sndTapVol 同一款写法）。 */
    XZ.plVol = function (v, save) {
      var n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
      XZ.plCfg().vol = n;
      if (audio) audio.volume = volNow();
      if (save !== false) XZ.touch();
      return n;
    };
    /* 定时停止（陪你到睡着）：存绝对时刻不存倒计时，刷新／关页面回来还认账。
       min=0＝取消。兑现全在 sleepTick（播着才走得到；过点的陈钟由 plPlay 丢）。 */
    XZ.plSleep = function (min) {
      var c = XZ.plCfg();
      c.sleepAt = min > 0 ? Date.now() + min * 60000 : 0;
      XZ.touch();
      return c.sleepAt;
    };
    function restoreVol() { if (audio) audio.volume = volNow(); }
    function sleepTick() {
      var c = XZ.plCfg();
      if (!c.sleepAt) { restoreVol(); return; }
      var left = c.sleepAt - Date.now();
      if (left <= 0) {
        c.sleepAt = 0;
        restoreVol();
        stop();
        XZ.touch();
        fire();
        taSay(XZ.ta('歌就放到这儿，晚安。'), XZ.contactId());
        return;
      }
      /* 最后 10 秒渐弱收声；没到窗口就保持档位（取消后音量自己爬回来） */
      if (left < 10000) {
        /* 静音时别让 Math.max(0.02, …) 把 0 抬成一丝声音。 */
        if (audio) audio.volume = volNow() > 0 ? Math.max(0.02, volNow() * (left / 10000)) : 0;
      } else restoreVol();
    }
    XZ.plPlaying = playing;
    /* err＝元素当前带着 media error（src 放不出来）。play() 的 promise 对「连不上」可能先
       resolve 后报错，判「真响没响」以 err 为准（量具 G3 逮的）。 */
    XZ.plPos = function () { var a = audio; return { cur: a && a.currentTime || 0, dur: a && a.duration && isFinite(a.duration) ? a.duration : (XZ.plCur() || {}).dur || 0, metaDur: a && isFinite(a.duration) ? a.duration : 0, playing: playing(), ended: !!(a && a.ended), err: !!(a && a.error), vol: a ? a.volume : null }; };
    XZ.plStopAll = stop;
    return { fire: fire };
  })();

  /* 三路音源各回一条可播的地址；取不到回空串（调用方照实说，不拿假链凑）。 */
  XZ.plSrcOf = function (t) {
    if (!t) return Promise.resolve('');
    if (t.src === 'link') return Promise.resolve(t.url || '');
    if (t.src === 'file') {
      return XZ.idbGet('plfile:' + t.fid, true).then(function (v) { return v ? URL.createObjectURL(v) : ''; }, function () { return ''; });
    }
    /* ncm 两档取流：
       ① 配了自己那台接口（搜歌／导歌单本来就要它）→ `/song/url/v1` 取正式直链；
          url 按歌号缓存一场（刷新归零），按 {u,at} 存——那头直链有时效（约 20 分钟），过龄作废重取。
       ② **没配接口 → 网易自己的外链跳转**（`/song/media/outer/url?id=<nid>.mp3`，302 到 CDN）：
          单首的歌不填任何东西也能放。这不是第三台代理——音频由浏览器直接从网易 CDN 取，
          站里一个字节都不存（与「用户自己贴 CDN 直链」同性质）；VIP/版权受限的歌它会 404，
          由 plPlay 照实说「外链不给放」。 */
    var base = XZ.plNcmBase();
    if (!t.nid) return Promise.resolve('');
    if (!base) return Promise.resolve(XZ.plOuter() + '/song/media/outer/url?id=' + encodeURIComponent(String(t.nid)) + '.mp3');
    var hit = urlCache[t.nid];
    if (hit && Date.now() - hit.at < 18 * 60000) return Promise.resolve(hit.u);
    return fetch(base + '/song/url/v1?id=' + encodeURIComponent(String(t.nid)) + '&level=standard&timestamp=' + Date.now())
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var u = j && Array.isArray(j.data) && j.data[0] && j.data[0].url || '';
        if (u) urlCache[t.nid] = { u: u, at: Date.now() };
        return u;
      })
      .catch(function () { return ''; });
  };

  /* ---------- TA 侧 ---------- */
  function taSay(text, cid) {
    XZ.push('ta', text, null, cid || XZ.contactId());
    XZ.touch();
    var who = cid || XZ.contactId();
    var o = {
      title: XZ.contactName(who), body: text, src: 'chat', uid: 'chat:' + who, cid: who,
      action: function () { XZ.notify.openChat(who); }
    };
    if (XZ.view === 'chuanxun') { if (XZ.notifyFor) XZ.notifyFor('chuanxun', o); }
    else if (XZ.notify && XZ.notify.send) XZ.notify.send(o);
  }

  /* TA 回完一批话 2 秒后掷一次（js/view-chuanxun.js 的 reply 两处收尾各调）。
     正在放歌不打断；冷却 coolMin 分钟；曲库空着不邀。 */
  XZ.plAfterReply = function (cid) {
    if (!taOn()) return;
    setTimeout(function () {
      if (!taOn()) return;
      var p = XZ.plRoot(), cfg = XZ.plCfg();
      if (!p.tracks.length) return;
      if (XZ.plPlaying()) return;            // 正在放歌不打断（playing 判据走对外读手，不摸引擎闭包）
      var now = Date.now();
      if (now - p.lastInviteAt < cfg.coolMin * 60000) return;
      if (!(cfg.reqProb > 0) || Math.random() * 100 >= cfg.reqProb) return;
      var t = p.tracks[Math.floor(Math.random() * p.tracks.length)];
      p.lastInviteAt = now;
      XZ.push('ta', '', { kind: 'plinv', plinv: { tid: t.id, name: t.name, artist: t.artist, src: t.src } }, cid);
      XZ.touch();
      var o = {
        title: XZ.contactName(cid), body: XZ.ta('邀你一起听《' + t.name + '》', cid), src: 'chat', uid: 'chat:' + cid, cid: cid,
        action: function () { XZ.notify.openChat(cid); }
      };
      if (XZ.view === 'chuanxun') { if (XZ.notifyFor) XZ.notifyFor('chuanxun', o); }
      else if (XZ.notify && XZ.notify.send) XZ.notify.send(o);
    }, 2000);
  };

  /* 我邀 TA：卡落进聊天，TA 过一会儿用普通气泡答（答应 ∶ 先不听，70 ∶ 30）。 */
  XZ.plInviteMy = function (tid) {
    var t = XZ.plById(tid);
    if (!t) return false;
    XZ.push('me', '', { kind: 'plinv', plinv: { tid: t.id, name: t.name, artist: t.artist, src: t.src } });
    XZ.touch();
    var cid = XZ.contactId();
    setTimeout(function () {
      var yes = Math.random() * 100 < 70;
      var say = yes
        ? ['好呀，一起听。', '这首我也想听，放吧。', '来，一起听。'][Math.floor(Math.random() * 3)]
        : ['这首先不听啦，换别的。', '等会儿再听这首好不好。'][Math.floor(Math.random() * 2)];
      taSay(XZ.ta(say), cid);
    }, 1400 + Math.random() * 2600);
    return true;
  };

  /* 曲终帮你收藏：t.fav 记一笔＋聊天里说一声（同一首不重复收）。 */
  function taFavMaybe(t) {
    if (!taOn()) return;
    var cfg = XZ.plCfg();
    if (t.fav) return;
    if (!(cfg.taFavProb > 0) || Math.random() * 100 >= cfg.taFavProb) return;
    t.fav = 1;
    taSay(XZ.ta('把《' + t.name + '》收进了歌单。'), XZ.contactId());
  }

  /* ---------- 词：展示不落盘（内存缓存一场归零），页面当前句与摘一句共用这一口 ----------
     取词优先级：自传的 .lrc（本机 IDB，pllyr:<tid>）＞ 网易云那台自己的接口 ＞ 没词＝null。
     本机／直链没有词不装作有。 */
  var lyricCache = {};   // tid → [{sec, txt}] | null（只活内存，不进 data）
  function parseLrc(s) {
    return String(s || '').split(/\r?\n/).map(function (ln) {
      var m = ln.match(/^\s*\[(\d+):(\d+(?:\.\d+)?)\](.*)$/);
      if (!m || !m[3].trim()) return null;
      return { sec: parseInt(m[1], 10) * 60 + parseFloat(m[2]), txt: m[3].trim() };
    }).filter(Boolean).sort(function (a, b) { return a.sec - b.sec; });
  }
  XZ.plLyricsOf = function (t) {
    if (!t) return Promise.resolve(null);
    if (t.id in lyricCache) return Promise.resolve(lyricCache[t.id]);
    var pr;
    if (t.lrc) {
      pr = XZ.idbGet('pllyr:' + t.id).then(function (s) { return s || ''; }, function () { return ''; });
    } else if (t.src === 'ncm') {
      var base = XZ.plNcmBase();
      if (!base || !t.nid) { lyricCache[t.id] = null; return Promise.resolve(null); }
      pr = fetch(base + '/lyric?id=' + encodeURIComponent(String(t.nid)) + '&timestamp=' + Date.now())
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { return (j && j.lrc && j.lrc.lyric) || ''; })
        .catch(function () { return ''; });
    } else { lyricCache[t.id] = null; return Promise.resolve(null); }
    return pr.then(function (s) {
      var lines = parseLrc(s);
      lyricCache[t.id] = lines.length ? lines : null;
      return lyricCache[t.id];
    });
  };
  /* 给本机／直链配一张词（用户自己的 .lrc 文件＝own-only 精神，字节存本机 IDB，轨上只记一枚 lrc 标记）。
     认不出 [分:秒] 时间标签＝null（页面照实说「不是一张词」），不硬收。 */
  XZ.plLrcSet = function (tid, text) {
    var t = XZ.plById(tid);
    if (!t) return Promise.resolve(null);
    var lines = parseLrc(text);
    if (!lines.length) return Promise.resolve(null);
    return XZ.idbSet('pllyr:' + tid, String(text)).then(function () {
      t.lrc = 1;
      delete lyricCache[tid];
      XZ.touch();
      return { n: lines.length };
    });
  };

  /* 摘一句：这一首进度过 30% 掷一次；两张之间隔 12 分钟。
     有词才掷（网易云自带 ∶ 自传的 .lrc）；掷中把每轨一句的闸也合上——同一首歌不两路插话。 */
  function lyricMaybe() {
    if (!taOn()) return;
    var t = XZ.plCur();
    if (!t) return;
    /* 读数走 XZ.plPos()（对外读手），不摸引擎闭包里的元素——
       上一版在这儿直引 audio＝ReferenceError，摘一句整条哑掉（量具 C1 逮住）。 */
    var pos = XZ.plPos();
    var p = XZ.plRoot(), cfg = XZ.plCfg();
    if (p.lyricDone[t.id]) return;
    if (!(pos.dur > 0) || pos.cur < pos.dur * 0.3) return;
    if (Date.now() - p.lastLyricAt < 12 * 60000) return;
    p.lyricDone[t.id] = 1;
    if (!(cfg.lyricProb > 0) || Math.random() * 100 >= cfg.lyricProb) return;
    XZ.plLyricsOf(t).then(function (lines) {
      if (!lines || !lines.length) return;
      p.lastLyricAt = Date.now();
      p.chatDone[t.id] = 1;                 /* 与「中段搭话」共用每轨一句的闸 */
      var n = 1 + Math.floor(Math.random() * cfg.lyricMax);
      var i = Math.floor(Math.random() * lines.length);
      var pick = lines.slice(i, i + n).map(function (x) { return x.txt; });
      if (!pick.length) return;
      taSay(pick.join('\n') + '\n—— ' + t.name, XZ.contactId());
    });
  }

  /* 听到中段搭一句：进度过 45% 掷 taSayProb；话从主字卡库里抽（XZ.pick('main')）——
     TA 的话术永远来自字卡库，不另写一套文案；池空＝没话可说，不装作有。
     与摘一句共用 chatDone 每轨闸（摘了词就不搭话，45% 在 30% 后面，谁先到谁说）。 */
  function sayMaybe() {
    if (!taOn()) return;
    var p = XZ.plRoot(), cfg = XZ.plCfg();
    var t = XZ.plCur();
    if (!t || p.chatDone[t.id]) return;
    var pos = XZ.plPos();
    if (!(pos.dur > 0) || pos.cur < pos.dur * 0.45) return;
    p.chatDone[t.id] = 1;
    if (!(cfg.taSayProb > 0) || Math.random() * 100 >= cfg.taSayProb) return;
    var say = XZ.pick('main');
    if (!say) return;
    taSay(XZ.ta(say), XZ.contactId());
  }

  /* ---------- 听歌的账（data.player.log）：一天一首只记一笔 ----------
     2026-11-19 用户圈图直派：这本账不再进联系人主页的状态时间线（用户点名
     「为什么一起听也有个卡片在这个页面」）——读口只剩 plStats（入口搬去侧边栏后仍留作统计）。 */
  function plLogPush(cid, t) {
    /* 没接口取不到歌名时是「网易云 12345」这种占位名——这种先不入账，
       免得状态时间线摆一串歌号；等哪天名字真拿到了，当天再记一笔真名的 */
    var nm = String(t.name || '').trim();
    if (!nm || /^网易云 \d+$/.test(nm)) return;
    var p = XZ.plRoot();
    if (!Array.isArray(p.log)) p.log = [];
    var day = new Date().toDateString();
    if (p.log.some(function (x) { return x && x.d === day && x.tid === t.id; })) return;
    p.log.push({ d: day, tid: t.id, cid: cid || XZ.contactId(), name: t.name, t: Date.now() });
    if (p.log.length > 400) p.log.splice(0, 100);   /* 与 statusLog 同一档：超 400 剪掉最老 100 */
    XZ.touch();
  }
  XZ.plLogOf = function (cid) {
    return XZ.plRoot().log.filter(function (x) { return x && x.t && (!cid || x.cid === cid); }).slice().reverse();
  };
  /* 一起听的统计读口（页面不直接翻 data.player；音乐入口卡搬去侧边栏后仍保留）。 */
  XZ.plStats = function () {
    var p = XZ.plRoot();
    var plays = 0, favs = 0;
    p.tracks.forEach(function (t) { plays += Number(t.plays) || 0; if (t.fav) favs++; });
    return { firstAt: p.firstAt || 0, plays: plays, favs: favs, tracks: p.tracks.length };
  };

  /* ---------- 聊天卡画手（view-chuanxun 按 kind==='plinv' 分发，与 XZ.Ask.render 同一手法）----------
     居中的一张卡（与红包同形制：不站边、不带头像）。点它＝开播并进播放器页；
     歌已删＝照实说「不在曲库里」，点了不空跳。 */
  XZ.PlInv = {
    render: function (m) {
      var v = m.plinv || {};
      var mine = m.from === 'me';
      var alive = !!XZ.plById(v.tid);
      /* data-mid：长按消息菜单认的那一格（view-chuanxun 的 .msg[data-mid] 代理） */
      return '<div class="msg pl" data-mid="' + XZ.esc(m.id) + '"><div class="pl-card' + (alive ? '' : ' dead') + '"' +
        (alive ? ' data-plinv="' + XZ.esc(m.id) + '"' : '') + ' role="button" tabindex="0"' +
        (alive ? ' aria-label="点开一起听"' : '') + '>' +
        '<div class="pl-top"><span class="pl-ico" aria-hidden="true">' + I.music + '</span>' +
        '<span class="pl-cap">' + (mine ? '邀 ' + XZ.taWord() + ' 听这首' : '一起听吗') + '</span></div>' +
        '<b class="pl-nm">' + XZ.esc(v.name || '') + '</b>' +
        '<span class="pl-ar">' + XZ.esc(v.artist || '') + (v.src === 'ncm' ? ' · 网易云' : v.src === 'file' ? ' · 本机' : ' · 直链') + '</span>' +
        '<div class="pl-foot"><span>' + (mine ? '我 发出' : XZ.esc(XZ.contactName()) + ' 邀你') + '</span>' +
        '<span class="pl-st">' + (alive ? '点开就放' : '这首已经不在曲库里') + '</span></div>' +
        '</div></div>';
    },
    /* 点击代理：view-chuanxun 的 hydrateMedia 里对 [data-plinv] 各接一次。 */
    wire: function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-plinv');
        var msg = (XZ.chat().msgs || []).find(function (x) { return x.id === id; });
        var tid = msg && msg.plinv && msg.plinv.tid;
        if (!tid || !XZ.plById(tid)) { try { XZ.toast('这首已经不在曲库里了'); } catch (e) {} return; }
        XZ.plPlay(tid).then(function () { if (XZ.go) XZ.go('player'); });
      });
    }
  };

  /* 共用小图标（本件自用三枚，不进 XZ.icon——别的页面用不上） */
  var I = {
    music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="17.4" r="2.6"/><circle cx="17" cy="15.4" r="2.6"/><path d="M9.6 17.4V6.8l9.9-2v10.6"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12 8 5.2Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7.5 5.5h3.2v13H7.5zM13.3 5.5h3.2v13h-3.2z"/></svg>'
  };
  XZ.plIcons = I;

  /* ---------- 贴底小面板（有歌在放且不在播放器页时浮着） ---------- */
  var floatEl = null, dockTop = 0;
  function paintFloat() {
    var t = XZ.plCur();
    var need = t && XZ.view !== 'player';
    if (!need) {
      if (floatEl && floatEl.parentNode) floatEl.parentNode.removeChild(floatEl);
      floatEl = null;
      return;
    }
    if (!floatEl || !floatEl.parentNode) {
      floatEl = document.createElement('div');
      floatEl.className = 'pl-float';
      floatEl.innerHTML = '<button class="plf-main" type="button" aria-label="回到一起听">' +
        '<span class="plf-ico" aria-hidden="true">' + I.music + '</span>' +
        '<span class="plf-nm"></span></button>' +
        '<button class="plf-tg" type="button" aria-label="播放或暂停"></button>' +
        '<span class="plf-prog" aria-hidden="true"><i></i></span>';
      document.body.appendChild(floatEl);
      floatEl.querySelector('.plf-main').addEventListener('click', function () { if (XZ.go) XZ.go('player'); });
      floatEl.querySelector('.plf-tg').addEventListener('click', function () { XZ.plToggle(); });
    }
    var pos = XZ.plPos();
    floatEl.querySelector('.plf-nm').textContent = t.name;
    floatEl.querySelector('.plf-tg').innerHTML = pos.playing ? I.pause : I.play;
    floatEl.classList.toggle('on', pos.playing);
    var dur = pos.dur || 0;
    floatEl.style.setProperty('--plf-pct', (dur ? Math.max(0, Math.min(100, pos.cur / dur * 100)) : 0).toFixed(1) + '%');
    /* 贴底栏上沿：量真高度，不把 176px 写死；量到了才写变量，免得每 tick 改 style */
    var dock = document.querySelector('.composer-dock');
    var r = dock && dock.getBoundingClientRect();
    var top = (r && r.height > 0 && r.top < window.innerHeight)
      ? Math.max(8, Math.round(window.innerHeight - r.top + 8)) : 176;
    if (Math.abs(top - dockTop) > 1) {
      dockTop = top;
      document.documentElement.style.setProperty('--cx-dock-top', top + 'px');
    }
  }
  document.addEventListener('xz:data', paintFloat);
  document.addEventListener('xz:pl', paintFloat);
  /* 晚一拍再量：route 可能走 View Transitions，XZ.view 要到 apply 那帧才换；
     早一拍读到旧值就会把小面板摘掉，暂停中没有 timeupdate 补画便一直不出现。
     播放中本来每 250ms 就有一拍，这枚延时只兜「暂停着切页」。 */
  window.addEventListener('hashchange', function () { setTimeout(paintFloat, 300); });

})();
