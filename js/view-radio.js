/* 序字卡 · 电台（#/radio，2026-12-16；2026-12-18 扩充）
   ------------------------------------------------------------
   侧边栏「其他功能 → 电台」进来的独立整页。
   几件事：
     · 频道：深夜台 / 雨天台 / 炉火台 / 海边台 / 清晨台 / TA 的私语台；
       每台 20+ 句稿子，按当前时段（清晨/白天/傍晚/深夜）插一句、按日期轮换顺序；
       TA 的私语台从你们的真实账里现剪（天气、状态、每日留言、上一句聊天、
       信箱、礼物、日记里偷看过的那页、精神体……）。
     · 播放：一句一句往下轮（没接语音时每句约 12 秒；接了 MiniMax 就等 TA
       念完这一句再进下一句），上一句 / 下一句 / 暂停 / 单句循环；
       底下一行是今日节目单，点哪一句就跳到哪一句；每台各自记住播到第几句。
     · 声景：每台自带一层 WebAudio 现场合成的环境底（雨/柴火/海浪/风与鸟/
       夜噪/低语），带音量滑杆，不占资源包、不碰全局背景音设置。
     · 点播：写一句给这一位的话，会进节目单、每台都播；只存本机
       localStorage（xuzika-radio-req-v1），最多 50 条，可逐条删掉。
     · 收藏：播到喜欢的一句可以收藏（xuzika-radio-fav-v1），点收藏里的
       任意一句就从那一句开始播收藏单。
     · 睡眠定时：关 / 15 / 30 / 60 分钟轮换，到点淡出并暂停。
     · 朗读：走「这一位」在 MiniMax 语音里绑定的音色（XZ.MiniMax.speak(cid, …)），
       用 TA 的声音把每一句念给你听，可在页面关掉；没开 MiniMax、没 Key 或
       这一位没绑 voice_id 时按钮直接写「未接通」，点一下提示去哪儿配，不静默假开。
     · 主播：主播就是当前联系人；世界观与这一位的人设与 AI 出题共用
       data.askAI（同时在 data.minimax 留一份副本）；可以以话题找 TA 聊天，
       走 MiniMax 文本对话接口（XZ.MiniMax.chat，复用同一把 Key / 地址），
       回复会插进当前节目单并用 TA 的 MiniMax 音色念出来。
     · AI 节目（2026-12-19 / 12-24 智能化）：「今日节目单」上一枚「AI 生成一期」——
       把最近聊天原话 + 天气/时段 + 真实小事 + 点播结构化喂给模型，按频道主题 +
       世界观 + 人设现写一期有开场/主段/转场/收尾的节目单（9~12 句），接进节目单直接播；
       「换一期」轮换切入角度并避开上一期开场与意象；
       同一台同一天缓存本机（xuzika-radio-ai-v1），「换一期」才重新调接口扣费；
       「更多设置」里「开播自动生成」默认关、webdriver 里永不自动触发（防量具污染）。
       未接通/群聊/失败都给状态提示，可取消、可重试；离开时 abort 干净。
   ⚠ 频道/节目单/点播/收藏/聊天记录都只活在这一页与本机；离开时 cleanup 会把钟、声景与朗读停干净。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  var SAVE_KEY = 'xuzika-radio-v1';
  var REQ_KEY = 'xuzika-radio-req-v1';
  var FAV_KEY = 'xuzika-radio-fav-v1';
  var CHAT_KEY = 'xuzika-radio-chat-v1';
  var AI_KEY = 'xuzika-radio-ai-v1';   /* AI 生成的节目单缓存：按 频道|日期 存，换一期才重调 */
  var STEP_MS = 12000;
  var SPEAK_GAP_MS = 650;     /* 一句念完到下一句的呼吸 */
  var BREATH_GAP_MS = 1600;   /* AI 节目转场前的那一拍：比句间呼吸明显长一点 */
  var SPEAK_WATCH_MS = 22000; /* 合成/播报回调没回来时的兜底，别把这一台卡死 */
  var MAX_REQ = 50;
  var MAX_FAV = 30;
  var SLEEP_OPTS = [0, 15, 30, 60];

  var WX_NAME = {
    rain: '下雨', sleet: '雨夹雪', snow: '下雪', flake: '小雪', fog: '薄雾',
    glow: '雪光', storm: '雷雨', wind: '大风', afterrain: '雨后', clear: '晴天', none: '停'
  };

  var CHANNELS = [
    { k: 'night', n: '深夜台', freq: 'FM 23.0', sub: '夜里的慢频道', lines: [
      '这里是深夜台，灯关了一半，剩下的那半留给还醒着的人。',
      '夜里说话不用太响，听得见就行。',
      '窗外的声音都退远了，只剩这间屋子还亮着一点。',
      '如果你也还没睡，就把这一句当成有人陪着你坐了一会儿。',
      '今天到这儿也可以了，明天的事明天再想。',
      '夜里电台不关，留一点声音给还没睡的人。',
      '窗外的灯一盏盏暗下去，这里还亮着。',
      '你要是翻来覆去，就把呼吸放慢一点。',
      '夜很长，但不至于难熬。',
      '白天没来得及想的事，现在也不用急着想。',
      '听一会儿，什么也不做也可以。',
      '远处的车声稀了，屋檐下只剩风。',
      '水杯里的水凉了，记得再倒一点热的。',
      '现在这个时间，说给谁听都不太算打扰。',
      '今天的疲惫先放在门外，别带进被子里。',
      '如果眼皮开始沉了，就让它慢慢合上。',
      '明天醒来，这些声音还在。',
      '睡不着的人不止你一个，我也醒着。',
      '猫在窗台上换了个姿势，夜又静了一点。',
      '说一句晚安，不是结束，是把灯留给明天。'
    ], time: {
      late: '都这个点了，听两句就关灯吧。',
      morning: '天快亮了，夜里剩下的这几句先替你守着。',
      day: '白天的深夜台也播，只是声音更轻一点。',
      evening: '夜深之前，先让心慢下来。'
    } },
    { k: 'rain', n: '雨天台', freq: 'FM 86.4', sub: '窗外下雨的时候听', lines: [
      '雨天台，正在播一场不急着停的雨。',
      '雨点落在屋檐上，一声接一声，像有人在慢慢数日子。',
      '出门记得带伞；不想出门，就在窗边多坐一会儿。',
      '这种天气最适合把没说完的话，留到下一场雨再讲。',
      '雨小了一点，路上的水洼还亮着。',
      '雨点敲窗的声音很匀，像有人在慢慢打拍子。',
      '雨天适合把步子放慢，路不急在这一时。',
      '屋檐下那串水珠，一滴接着一滴。',
      '你要是出门，鞋别踩进深水洼里。',
      '雨天的房间总是显得更暖一点。',
      '听雨的时候，话可以少说两句。',
      '雨云压得低低的，把城市的噪音都盖住了。',
      '伞收在门口，还在往下滴水。',
      '如果有没回的消息，等雨小一点再说。',
      '这一台播的都是雨声，不催你做任何事。',
      '雨夜里，远处偶尔有车开过水面的声音。',
      '窗玻璃上起了雾，可以拿指尖画一笔。',
      '雨会停的，但不用急着它停。',
      '有人喜欢雨天，因为雨声会帮忙藏住心事。',
      '炉子上要是有水，很快就该响了。'
    ], time: {
      late: '这么晚的雨，落在窗外格外清楚。',
      morning: '早上的雨不大，撑不撑伞都行。',
      day: '午后的雨说来就来，先躲一躲。',
      evening: '傍晚的雨把路灯照得一圈一圈的。'
    } },
    { k: 'fire', n: '炉火台', freq: 'FM 77.2', sub: '离火近一点', lines: [
      '炉火台，柴火刚添过，屋子里慢慢暖起来。',
      '火苗舔着炉壁，偶尔噼啪响一声。',
      '手边要是有杯热的，就捧一会儿。',
      '不用做什么，看着火发会儿呆也算正经事。',
      '火还旺着，再坐一会儿吧。',
      '柴火在炉膛里塌了一下，又稳稳烧起来。',
      '烤火的时候，连时间都走得慢一点。',
      '屋里有火，心里就不太慌。',
      '添一根柴，火苗重新窜起来。',
      '炉边的空气是干的、暖的。',
      '听柴火轻轻响，比什么音乐都安神。',
      '火光照在墙上，影子也跟着晃。',
      '冬天要是有这样一间屋子，就不算难熬。',
      '坐在炉边的人，话都会软一点。',
      '火候正好，暖和但还不烫人。',
      '炉子上的水慢慢热着，会咕嘟一下。',
      '木柴断了一小截，火星跳起来又落下。',
      '外面风再大，隔着门也只剩一点嗡声。',
      '烤过的橘子皮味道，会让人想起小时候。',
      '火会一直烧到你不想坐为止。'
    ], time: {
      late: '夜深了，炉火调小了一点，够暖就行。',
      morning: '清晨的炉子刚生起来，屋里还带点凉。',
      day: '白天的火不旺，只是慢慢温着屋子。',
      evening: '天黑透了，炉火正合适，坐近一点吧。'
    } },
    { k: 'sea', n: '海边台', freq: 'FM 104.6', sub: '风从海上来', lines: [
      '海边台，今天的浪不快，一下一下推着沙。',
      '风里有盐味，远处的船笛隔很久才响一次。',
      '退潮之后沙滩上会留下一些小东西，捡不捡都行。',
      '海不催人，你站多久，它就陪你多久。',
      '潮水又涨了一点，把白天的脚印盖住了。',
      '浪一遍遍推上来，又慢慢退回去。',
      '海风咸咸的，吹在脸上不冷。',
      '海鸥叫了一两声，又飞远了。',
      '潮水有它自己的时间表，不慌不忙。',
      '坐在岸边，什么都不想也挺好。',
      '远处的灯塔白天不说话，晚上才亮。',
      '沙滩上留着一串脚印，很快会被抹平。',
      '船比岸慢，岸比船静。',
      '海的声音很大，但听着反而心里安静。',
      '把烦恼写在沙上，浪会带走。',
      '天和海在远处接在一起，分不清边界。',
      '海边的风总带着一点远方的味道。',
      '贝壳贴在耳边，能听见很小的潮声。',
      '浪花碎在礁石上，白白的一小片。',
      '你坐多久，海就陪你多久。'
    ], time: {
      late: '夜里的海黑漆漆的，只有浪声是亮的。',
      morning: '早上的海面泛着浅金色的光。',
      day: '正午的海风正好，把热气吹散了一些。',
      evening: '傍晚的海边，天边红了一整片。'
    } },
    { k: 'dawn', n: '清晨台', freq: 'FM 06.8', sub: '天刚亮', lines: [
      '清晨台，天边刚亮出一条浅色的线。',
      '街上还没什么人，早点铺的灯先亮了。',
      '新的一天不用一下子想清楚，先喝口水再说。',
      '窗台上的光慢慢挪过来，落在手边。',
      '早安。今天也会好好过去的。',
      '街灯还没熄，早点铺已经开门了。',
      '空气凉凉的，吸一口整个人都醒了。',
      '鸟叫从窗外传进来，一声比一声清楚。',
      '清晨的路人不多，脚步声都听得见。',
      '阳光刚爬过屋檐，落在窗台上。',
      '水壶响了，一天从这里慢慢开始。',
      '昨晚的事就留在昨晚吧。',
      '天边先是灰的，后来变成淡淡的橘色。',
      '树叶上还挂着一点露水。',
      '第一班公交开过去，城市醒过来了。',
      '今天不用太用力，稳稳过就好。',
      '喝一口温水，再睁开眼。',
      '窗帘拉开一点，让光自己进来。',
      '早晨的风有点凉，出门记得加件外套。',
      '愿你今天遇到的，都是不累人的事。'
    ], time: {
      late: '夜还没走完，清晨台先小声放着。',
      morning: '早安，新的一天已经开始了。',
      day: '白天的清晨台重播，像又开了一次窗。',
      evening: '把清晨的声音放到晚上，像把一天重新过了一遍。'
    } },
    { k: 'whisper', n: 'TA 的私语台', freq: 'FM 52.0', sub: '从你们的聊天里现剪', lines: [
      '这里是 TA 的私语台，今天的话从你们的账里现剪。',
      '这些话不是凭空来的，是一天天攒下来的。',
      '听的时候可以想一想，此刻 TA 在做什么。',
      '你说过的话，TA 都记着一些。',
      '有些小事情，攒多了就成了你们的日子。',
      '如果今天还没来得及说话，这一句就当是提醒。',
      '这一台没有固定节目单，你们过成什么样，它就播什么样。',
      '听到哪一句，就当 TA 在旁边也听了一遍。',
      '说错了也没关系，TA 不会真的计较。',
      '今天也好好过，明天醒来还可以接着聊。'
    ], time: {
      late: '都这么晚了，把今天的话收个尾吧。',
      morning: '新的一天刚开始，这一台先替你念念旧账。',
      day: '白天的私语台也开着，声音放得很轻。',
      evening: '傍晚了，把今天攒下的话翻出来听听。'
    } }
  ];

  /* 每台自己的声景：level＝声景基准音量（再乘用户滑杆百分比）。 */
  var BEDS = {
    night:   { level: 0.055 },
    rain:    { level: 0.065 },
    fire:    { level: 0.060 },
    sea:     { level: 0.062 },
    dawn:    { level: 0.048 },
    whisper: { level: 0.038 }
  };

  function esc(s) { return XZ.esc ? XZ.esc(s) : String(s == null ? '' : s); }
  function hash32(s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function clampInt(v, a, b, d) {
    var n = Number(v);
    if (!isFinite(n)) return d;
    return Math.max(a, Math.min(b, Math.round(n)));
  }
  function loadSave() {
    var o = {};
    try { o = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { o = {}; }
    var sm = Number(o.sleepMin);
    if (SLEEP_OPTS.indexOf(sm) < 0) sm = 0;
    /* 睡眠剩余毫秒：跟随 sleepMin 一起存，重进续上而不是从头开始。
       老档没这个键时回落到满档，且夹在 0~满档之间防脏数据。 */
    var sl = Number(o.sleepLeft);
    if (!isFinite(sl) || sl < 0) sl = sm * 60000;
    else sl = Math.min(sl, sm * 60000);
    var pos = {};
    if (o.pos && typeof o.pos === 'object' && !Array.isArray(o.pos)) {
      Object.keys(o.pos).forEach(function (k) {
        var n = Number(o.pos[k]);
        if (isFinite(n) && n >= 0) pos[k] = Math.floor(n);
      });
    }
    return {
      ch: typeof o.ch === 'string' ? o.ch : 'night',
      voice: o.voice !== false,
      vol: clampInt(o.vol, 0, 100, 70),
      loop: !!o.loop,
      sleepMin: sm,
      sleepLeft: sl,
      pos: pos,
      aiAuto: o.aiAuto === true,  /* 开播自动生成：出厂关，绝不默认调接口 */
      aiAngle: Math.max(0, Math.floor(Number(o.aiAngle) || 0)) /* 换一期角度跨会话轮换 */
    };
  }
  function saveSave(o) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(o)); } catch (e) {}
  }
  function loadReqs() {
    try {
      var a = JSON.parse(localStorage.getItem(REQ_KEY) || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(function (x) { return x && typeof x.t === 'string' && x.t.trim(); }).slice(-MAX_REQ);
    } catch (e) { return []; }
  }
  function saveReqs(a) {
    try { localStorage.setItem(REQ_KEY, JSON.stringify((a || []).slice(-MAX_REQ))); } catch (e) {}
  }
  function pushReq(text) {
    var t = String(text || '').trim().slice(0, 80);
    if (!t) return { dup: false, added: false, list: loadReqs() };
    var a = loadReqs();
    /* 同一句不重复点播：节目单按条插，重复只会堆一长串一样的行。 */
    for (var i = 0; i < a.length; i++) if (a[i].t === t) return { dup: true, added: false, list: a };
    a.push({ t: t, at: Date.now() });
    a = a.slice(-MAX_REQ);
    saveReqs(a);
    return { dup: false, added: true, list: a };
  }
  function loadFavs() {
    try {
      var a = JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(function (x) { return x && typeof x.t === 'string' && x.t.trim(); }).slice(0, MAX_FAV);
    } catch (e) { return []; }
  }
  function saveFavs(a) {
    try { localStorage.setItem(FAV_KEY, JSON.stringify((a || []).slice(0, MAX_FAV))); } catch (e) {}
  }
  function isFav(text) {
    var a = loadFavs();
    for (var i = 0; i < a.length; i++) if (a[i].t === text) return true;
    return false;
  }
  function stationOf(k) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].k === k) return CHANNELS[i];
    return CHANNELS[0];
  }
  function weatherName() {
    try {
      var w = XZ.season && XZ.season.weather ? XZ.season.weather() : '';
      return WX_NAME[w] || '';
    } catch (e) { return ''; }
  }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function slotKey() {
    var h = new Date().getHours();
    return h < 5 ? 'late' : h < 11 ? 'morning' : h < 18 ? 'day' : 'evening';
  }
  function rotate(arr, n) {
    if (!arr || !arr.length) return (arr || []).slice();
    var k = ((n % arr.length) + arr.length) % arr.length;
    return k ? arr.slice(k).concat(arr.slice(0, k)) : arr.slice();
  }

  /* 从真实账里现剪句子：天气、状态、每日留言、日程、聊天、信箱、礼物、
     日记（只读已偷看过的页，不偷生成）、精神体…… */
  function dataLines(cid) {
    var out = [];
    var keys = {};
    function add(s) {
      s = String(s || '').trim();
      if (!s || s.length > 110 || keys[s]) return;
      keys[s] = 1; out.push(s);
    }
    try {
      var w = weatherName();
      if (w) add('先说天气：今天' + w + '。' + (w === '停' ? '没有天气，那就听点别的。' : '就是这么个天，你那边呢。'));
    } catch (e) {}
    try {
      var st = XZ.statusOf && XZ.statusOf(cid);
      if (st) add('这一位的状态是「' + st + '」。');
    } catch (e) {}
    try {
      var dm = XZ.dailyOf && XZ.dailyOf(cid);
      if (dm && dm.text) add('每日留言里写着：「' + dm.text + '」。');
    } catch (e) {}
    try {
      var dl = XZ.dlLogOf && XZ.dlLogOf(cid);
      if (dl && dl.length) {
        var x = dl[dl.length - 1];
        if (x && (x.whole || x.action || x.place)) add('日程上记着一句：' + (x.whole || ((x.action || '') + ' · ' + (x.place || ''))).trim() + '。');
      }
    } catch (e) {}
    try {
      var ms = (XZ.data && XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
      var n = 0, last = '', lastMine = '';
      ms.forEach(function (m) {
        if (!m || !m.t || typeof m.t !== 'number') return;
        var d = new Date(m.t);
        var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
        if (k === todayKey()) n++;
      });
      for (var i = ms.length - 1; i >= 0; i--) {
        var m = ms[i];
        if (!m || !m.text || typeof m.text !== 'string') continue;
        if (m.kind && m.kind !== 'text') continue;
        if (m.from === 'ta' && !last) { last = m.text.trim(); }
        if (m.from === 'me' && !lastMine) { lastMine = m.text.trim(); }
        if (last && lastMine) break;
      }
      if (n) add('今天你们已经说了 ' + n + ' 句话。');
      if (last) add('上一句回应里有一句：「' + last.slice(0, 48) + '」。');
      if (lastMine) add('你最近说过一句：「' + lastMine.slice(0, 42) + '」。');
    } catch (e) {}
    try {
      if (XZ.giftsOf) {
        var all = XZ.giftsOf(cid) || [];
        var gs = all.filter(function (g) { return g && g.side === 'in'; });
        if (gs.length) {
          var g = gs[gs.length - 1];
          add('你送过 TA 一件「' + (g.name || '小礼物') + '」，它好像一直记着。');
        }
        var outs = all.filter(function (g) { return g && g.side === 'out'; });
        if (outs.length) add('你也给 TA 送过 ' + outs.length + ' 件小礼物。');
      }
    } catch (e) {}
    try {
      var lb = XZ.letterBook ? XZ.letterBook(cid) : [];
      if (lb && lb.length) {
        add('信箱里已经攒了 ' + lb.length + ' 封信，翻到哪一封都还能读。');
        var lh = XZ.letterHead ? String(XZ.letterHead(lb[0]) || '').trim() : '';
        if (lh) add('最近一封信里写着：「' + lh.slice(0, 40) + '」。');
      }
    } catch (e) {}
    try {
      var diar = (XZ.Diary && XZ.Diary.list) ? XZ.Diary.list(cid) : [];
      var seen = null;
      for (var q = 0; q < diar.length; q++) {
        if (diar[q] && diar[q].seen && Array.isArray(diar[q].lines) && diar[q].lines.length) { seen = diar[q]; break; }
      }
      if (seen) {
        var dt = String(seen.title || '').trim();
        var dline = '';
        for (var j = 0; j < seen.lines.length; j++) {
          var s = String(seen.lines[j] || '').trim();
          if (s && s !== dt) { dline = s; break; }
        }
        if (dline) add('你偷看过的那页日记里写着：「' + dline.slice(0, 46) + '」。');
        else if (dt) add('你偷看过的那页日记，标题是「' + dt.slice(0, 30) + '」。');
      }
    } catch (e) {}
    try {
      var sp = XZ.data && XZ.data.spirit && XZ.data.spirit[cid];
      if (sp) add('精神体今天也在，窗边那一块阳光归它了。');
    } catch (e) {}
    if (!out.length) add('今天还没什么可剪的，先听一会儿频道里的风吧。');
    return out;
  }

  function buildPlaylist(chKey, cid) {
    var st = stationOf(chKey);
    var out;
    /* 当天该台已有 AI 节目就以它为主体（AI 已经把真实素材写进稿里，不再插 dataLines）；
       没有就回落到写死的 20 句 + 时段句 + 真实账现剪。点播在两种情况下都置顶。 */
    var ai = getAIShow(chKey, cid);
    if (ai) {
      out = ai.lines.slice();
    } else {
      var base = (st.lines || []).slice();
      var sl = st.time && st.time[slotKey()] ? [st.time[slotKey()]] : [];
      var dl = dataLines(cid);
      if (chKey === 'whisper') {
        out = dl.concat(sl, base);
      } else {
        out = base.slice();
        if (sl.length) out.splice(Math.min(3, out.length), 0, sl[0]);
        if (dl.length) out.splice(Math.min(2, out.length), 0, dl[0]);
        if (dl.length > 1) out.splice(Math.min(6, out.length), 0, dl[1]);
      }
      out = rotate(out, hash32(todayKey() + '|' + chKey));
    }
    var reqs = loadReqs();
    reqs.forEach(function (r, i) {
      out.splice(Math.min(1 + i, out.length), 0, '点播：' + r.t);
    });
    return out.filter(Boolean);
  }
  function buildFavList() {
    return loadFavs().map(function (x) { return x.t; });
  }
  function loadChat(cid) {
    try {
      var a = JSON.parse(localStorage.getItem(CHAT_KEY + ':' + cid) || '[]');
      if (!Array.isArray(a)) return [];
      return a.filter(function (x) {
        return x && (x.role === 'me' || x.role === 'ta') && typeof x.t === 'string' && x.t.trim();
      }).slice(-16);
    } catch (e) { return []; }
  }
  function saveChat(cid, arr) {
    try { localStorage.setItem(CHAT_KEY + ':' + cid, JSON.stringify((arr || []).slice(-16))); } catch (e) {}
  }
  /* AI 节目单缓存：键 = 频道|日期|联系人，每槽留最近 3 期可回切，槽位最多 12 个。
     新档 { list:[{lines,pauses,at,angle}], cur, lines, pauses, at, angle }；
     顶层字段镜像当前期，老档 {lines,at} 照读不误。 */
  var AI_MAX_EP = 3;
  function aiSlotKey(ch, cid) { return ch + '|' + todayKey() + '|' + String(cid || ''); }
  function loadAI() {
    try {
      var o = JSON.parse(localStorage.getItem(AI_KEY) || '{}');
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  }
  function slotList(v) {
    if (!v) return [];
    if (Array.isArray(v.list) && v.list.length) {
      return v.list.filter(function (x) {
        return x && Array.isArray(x.lines) && x.lines.length;
      }).slice(-AI_MAX_EP);
    }
    if (Array.isArray(v.lines) && v.lines.length) {
      return [{ lines: v.lines, pauses: Array.isArray(v.pauses) ? v.pauses : [], at: Number(v.at) || 0, angle: Number(v.angle) || 0 }];
    }
    return [];
  }
  function getAIShowList(ch, cid) {
    return slotList(loadAI()[aiSlotKey(ch, cid)]);
  }
  function getAIShow(ch, cid) {
    var all = loadAI(), v = all[aiSlotKey(ch, cid)];
    var list = slotList(v);
    if (!list.length) return null;
    var idx = Math.min(Math.max(0, Number(v.cur) || 0), list.length - 1);
    var ep = list[idx];
    var lines = ep.lines.filter(function (s) { return typeof s === 'string' && s.trim(); }).slice(0, 20);
    return lines.length ? {
      lines: lines,
      pauses: Array.isArray(ep.pauses) ? ep.pauses.slice(0, 20) : [],
      at: Number(ep.at) || 0,
      angle: Number(ep.angle) || 0,
      idx: idx,
      total: list.length
    } : null;
  }
  function putAIShow(ch, cid, lines, pauses, angle) {
    var all = loadAI(), k = aiSlotKey(ch, cid);
    var list = slotList(all[k]);
    var ep = {
      lines: lines.slice(0, 20),
      pauses: Array.isArray(pauses) ? pauses.slice(0, 20) : [],
      at: Date.now(),
      angle: Number(angle) || 0
    };
    list.push(ep);
    if (list.length > AI_MAX_EP) list.splice(0, list.length - AI_MAX_EP);
    all[k] = { list: list, cur: list.length - 1, lines: ep.lines, pauses: ep.pauses, at: ep.at, angle: ep.angle };
    var keys = Object.keys(all);
    if (keys.length >= 12) {
      keys.sort(function (a, b) { return (Number(all[a].at) || 0) - (Number(all[b].at) || 0); });
      for (var i = 0; i < keys.length - 11; i++) delete all[keys[i]];
    }
    try { localStorage.setItem(AI_KEY, JSON.stringify(all)); } catch (e) {}
  }
  function setAIShowCur(ch, cid, idx) {
    var all = loadAI(), k = aiSlotKey(ch, cid), v = all[k];
    var list = slotList(v);
    if (!list.length) return null;
    var n = Math.min(Math.max(0, Number(idx) || 0), list.length - 1);
    var ep = list[n];
    v.list = list;
    v.cur = n;
    v.lines = ep.lines;
    v.pauses = ep.pauses || [];
    v.at = ep.at || 0;
    v.angle = ep.angle || 0;
    try { localStorage.setItem(AI_KEY, JSON.stringify(all)); } catch (e) {}
    return getAIShow(ch, cid);
  }
  function dropAIShow(ch, cid) {
    var all = loadAI();
    delete all[aiSlotKey(ch, cid)];
    try { localStorage.setItem(AI_KEY, JSON.stringify(all)); } catch (e) {}
  }
  function speechEstimate(text) {
    var n = String(text || '').length;
    return Math.max(4500, Math.min(20000, 1400 + n * 230));
  }
  function sleepLabel(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  /* 模型回复清洗：去掉常见的 markdown / 代码围栏 / 外层引号，压成一行再入节目单。 */
  function cleanReply(raw) {
    var s = String(raw == null ? '' : raw).replace(/\r/g, '').trim();
    s = s.replace(/^```[a-zA-Z0-9_-]*\s*/, '').replace(/\s*```$/, '');
    s = s.replace(/^\s{0,3}#{1,6}\s*/gm, '');
    s = s.replace(/^\s*(?:[-*]\s+|\d+[.、)]\s*)/gm, '');
    s = s.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1');
    s = s.replace(/`([^`]+)`/g, '$1');
    s = s.replace(/^[\s"“”「」『』]+|[\s"“”「」『』]+$/g, '');
    s = s.replace(/\s+/g, ' ').trim();
    return s.slice(0, 220);
  }

  /* 当前这一位的 MiniMax 朗读是否真的接通，以及没接通的原因（给按钮/提示用）。 */
  function voiceCid() {
    try { return (XZ.contactId && XZ.contactId()) || ''; } catch (e) { return ''; }
  }
  function voiceReason() {
    var cid = voiceCid();
    if (cid && XZ.isGroup && XZ.isGroup(cid)) {
      return { ok: false, cid: cid, why: '群聊里没有单独的 TA 音色，回单聊再让 TA 念。' };
    }
    if (!XZ.MiniMax || !XZ.MiniMax.speak || !XZ.MiniMax.usable) {
      return { ok: false, cid: cid, why: '语音模块还没加载。' };
    }
    if (!XZ.MiniMax.usable()) {
      var v = XZ.MiniMax.cfg ? XZ.MiniMax.cfg() : {};
      if (!v.on) return { ok: false, cid: cid, why: 'MiniMax 语音还没开启：在侧边栏「这一位 → 通话设置与 MiniMax 语音」里打开。' };
      return { ok: false, cid: cid, why: '还没填 MiniMax 的 API Key：在侧边栏「这一位 → 通话设置与 MiniMax 语音」里填。' };
    }
    if (!XZ.MiniMax.voiceFor || !XZ.MiniMax.voiceFor(cid)) {
      return { ok: false, cid: cid, why: '这一位还没绑定朗读音色：在「通话设置与 MiniMax 语音 → MiniMax 语音」里填这一位的 voice_id。' };
    }
    return { ok: true, cid: cid, why: '' };
  }

  XZ.ViewRadio = {
    mount: function (root) {
      if (!XZ.featOn || !XZ.featOn('radio')) {
        if (XZ.toast) XZ.toast('「电台」已关闭 · 去 设置 → 功能开关 打开');
        location.hash = '#/home';
        return;
      }
      var cid = XZ.contactId ? XZ.contactId() : (XZ.data && XZ.data.activeChat) || 'c0';
      var saved = loadSave();
      var state = {
        ch: stationOf(saved.ch).k,
        voice: saved.voice,
        vol: saved.vol,
        loop: saved.loop,
        sleepMin: saved.sleepMin,
        sleepLeft: saved.sleepLeft,
        pos: saved.pos,
        favMode: false,
        playing: false,
        idx: 0,
        list: [],
        elapsed: 0,
        tick: 0,
        auto: 0,
        sleepLast: 0,
        sleepSaveAt: 0,
        speakSeq: 0,
        startedAt: 0,
        lineStart: 0,
        lineDur: STEP_MS,
        chatBusy: false,
        chatError: '',
        chatLastError: '',
        chatAbort: null,
        chatSeq: 0,
        /* AI 节目：auto=开播自动生成开关；busy=正在生成；abort/seq 防串台；err/state 状态提示 */
        aiAuto: saved.aiAuto,
        aiBusy: false,
        aiAbort: null,
        aiSeq: 0,
        aiErr: '',
        aiStamp: 0,
        aiAngle: saved.aiAngle,
        listPauses: []
      };
      var bed = null, actx = null;
      var alive = true;

      root.innerHTML =
        '<div class="view rd-page">' +
        '<header class="topbar rd-bar">' +
        '<button class="tb" id="rdBack" type="button" aria-label="返回">' + (XZ.icon && (XZ.icon.back || XZ.icon.close) || '‹') + '</button>' +
        '<span class="tb-title">序 字 卡 电 台</span>' +
        '</header>' +
        '<div class="vbody rd-body">' +
        '<section class="rd-hero">' +
        '<div class="rd-dial">' +
        '<span class="rd-wave" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
        '<b id="rdFreq">FM 23.0</b>' +
        '<small id="rdChanSub"></small>' +
        '</div>' +
        '<div class="rd-now" id="rdNow">' +
        '<span class="rd-state" id="rdState">未开播</span>' +
        '<b class="rd-line" id="rdLine">按一下播放，电台就开始读今天的节目单。</b>' +
        '</div>' +
        '<div class="rd-prog"><i id="rdBar"></i></div>' +
        '<div class="rd-ctrl">' +
        '<button class="rd-btn ghost" id="rdPrev" type="button">上一句</button>' +
        '<button class="rd-btn main" id="rdPlay" type="button">播 放</button>' +
        '<button class="rd-btn ghost" id="rdNext" type="button">下一句</button>' +
        '</div>' +
        '<div class="rd-favrow">' +
        '<button class="rd-chip" id="rdVoice" type="button" aria-pressed="false">朗读</button>' +
        '<button class="rd-chip" id="rdFav" type="button" aria-pressed="false">收藏本句</button>' +
        '<button class="rd-chip rd-more" id="rdMore" type="button" aria-expanded="false">更多设置</button></div>' +
        '<div class="rd-morebox" id="rdMoreBox" hidden>' +
        '<p class="rd-vnote" id="rdVoiceNote"></p>' +
        '<div class="rd-opt">' +
        '<label class="rd-vol"><span>声景</span><input type="range" id="rdVol" min="0" max="100" step="1" aria-label="声景音量"><small id="rdVolVal"></small></label>' +
        '<div class="rd-opt-row">' +
        '<button class="rd-chip" id="rdSleep" type="button" aria-pressed="false">睡眠 · 关</button>' +
        '<button class="rd-chip" id="rdLoop" type="button" aria-pressed="false">单句循环</button>' +
        '</div>' +
        '<div class="rd-opt-row">' +
        '<button class="rd-chip" id="rdAiAuto" type="button" aria-pressed="false">开播自动生成 · 关</button>' +
        '</div>' +
        '</div>' +
        '</div>' +
        '</section>' +
        '<section class="rd-sec">' +
        '<h2 class="rd-h">频 道</h2>' +
        '<div class="rd-chans" id="rdChans">' +
        CHANNELS.map(function (c) {
          return '<button class="rd-chan" type="button" data-ch="' + c.k + '">' +
            '<b>' + esc(c.n) + '</b><small>' + esc(c.sub) + '</small></button>';
        }).join('') +
        '</div>' +
        '</section>' +
        '<section class="rd-sec">' +
        '<div class="rd-qhd"><h2 class="rd-h">今 日 节 目 单</h2><span class="rd-meta" id="rdCount"></span></div>' +
        '<div class="rd-aibox" id="rdAiBox">' +
        '<div class="rd-aihd">' +
        '<span class="rd-aititle">✦ 主播现写</span>' +
        '<span class="rd-aistate" id="rdAiBadge"></span>' +
        '</div>' +
        '<div class="rd-airow">' +
        '<button class="rd-btn main" id="rdAiGen" type="button">✦ AI 生成一期节目</button>' +
        '<button class="rd-chip" id="rdAiRedo" type="button" hidden>换一期</button>' +
        '</div>' +
        '<div class="rd-ainav" id="rdAiNav" hidden>' +
        '<button class="rd-aistep" id="rdAiPrev" type="button">‹ 上一期</button>' +
        '<span class="rd-aipage" id="rdAiPage"></span>' +
        '<button class="rd-aistep" id="rdAiNext" type="button">下一期 ›</button>' +
        '</div>' +
        '<p class="rd-aihint" id="rdAiHint"></p>' +
        '</div>' +
        '<ol class="rd-queue" id="rdQueue"></ol>' +
        '</section>' +
        '<section class="rd-sec">' +
        '<h2 class="rd-h">点 播</h2>' +
        '<div class="rd-req">' +
        '<input class="input" id="rdReqIn" maxlength="80" placeholder="写一句想在这一台里听到的话…">' +
        '<button class="rd-btn main" id="rdReqGo" type="button">点 播</button>' +
        '</div>' +
        '<p class="hint">点播只存在这台设备上；每台频道都会播一次，也能让 TA 念出来；播过的点播在下面可删。</p>' +
        '<ol class="rd-reqs" id="rdReqList"></ol>' +
        '</section>' +
        '<section class="rd-sec" id="rdFavSec">' +
        '<div class="rd-qhd"><h2 class="rd-h">我 的 收 藏 <span class="rd-favmode" id="rdFavMode" hidden>正在播这一单</span></h2><span class="rd-meta" id="rdFavCount"></span></div>' +
        '<ol class="rd-favs" id="rdFavList"></ol>' +
        '</section>' +
        '<section class="rd-sec rd-hostsec">' +
        '<div class="rd-qhd"><h2 class="rd-h">主 播 · <span id="rdHostName"></span></h2><span class="rd-meta" id="rdHostState"></span></div>' +
        '<p class="rd-hostline" id="rdHostLine"></p>' +
        '<div class="rd-opt">' +
        '<button class="rd-chip" id="rdHostEdit" type="button" aria-expanded="false">编辑世界观与人设</button>' +
        '<button class="rd-chip" id="rdChatJump" type="button">和 TA 聊话题</button>' +
        '</div>' +
        '<div class="rd-host-edit" id="rdHostBox" hidden>' +
        '<label class="rd-field"><span>世界观<small>全站一份；与 AI 出题共用</small></span>' +
        '<textarea class="input rd-ta" id="rdWorld" rows="3" maxlength="1200" placeholder="例如：近未来沿海小城，冬天很长，人们用字卡交换没说出口的话。"></textarea></label>' +
        '<label class="rd-field"><span>「<b id="rdPersonaName"></b>」的人设<small>这一位一份；与 AI 出题共用</small></span>' +
        '<textarea class="input rd-ta" id="rdPersona" rows="3" maxlength="600" placeholder="例如：住你隔壁的插画师，话少但记得住小事，问话直来直去。"></textarea></label>' +
        '<div class="rd-opt"><button class="rd-btn main" id="rdHostSave" type="button">保存主播设定</button>' +
        '<button class="rd-chip" id="rdHostClose" type="button">收起</button></div>' +
        '</div>' +
        '</section>' +
        '<section class="rd-sec rd-chatsec" id="rdChatSec">' +
        '<div class="rd-qhd"><h2 class="rd-h">和 主 播 聊 聊</h2><span class="rd-meta" id="rdChatState"></span></div>' +
        '<p class="hint" id="rdChatHint"></p>' +
        '<div class="rd-req">' +
        '<input class="input" id="rdTopicIn" maxlength="120" placeholder="聊一个话题，或问 TA 一句…">' +
        '<button class="rd-btn main" id="rdTopicGo" type="button">开 聊</button>' +
        '</div>' +
        '<ol class="rd-chatlog" id="rdChatLog"></ol>' +
        '<div class="rd-opt"><button class="rd-chip" id="rdChatClear" type="button">清空聊天记录</button></div>' +
        '</section>' +
        '</div>' +
        '</div>';

      var elFreq = root.querySelector('#rdFreq');
      var elSub = root.querySelector('#rdChanSub');
      var elState = root.querySelector('#rdState');
      var elLine = root.querySelector('#rdLine');
      var elBar = root.querySelector('#rdBar');
      var elQueue = root.querySelector('#rdQueue');
      var elCount = root.querySelector('#rdCount');
      var elPlay = root.querySelector('#rdPlay');
      var elVoice = root.querySelector('#rdVoice');
      var elVoiceNote = root.querySelector('#rdVoiceNote');
      var elReqList = root.querySelector('#rdReqList');
      var elFavList = root.querySelector('#rdFavList');

      function persist() {
        saveSave({
          ch: state.ch, voice: state.voice, vol: state.vol,
          loop: state.loop, sleepMin: state.sleepMin, sleepLeft: state.sleepLeft, pos: state.pos,
          aiAuto: state.aiAuto, aiAngle: state.aiAngle
        });
      }
      /* 节目单里主播回复是运行时临时插的行；记进度时扣掉它们，免得刷新/切台后错位。 */
      function isHostLine(t) { return String(t || '').indexOf('主播：') === 0; }
      function savePos() {
        if (state.favMode) return;
        if (isHostLine(curLine())) return;
        var n = 0;
        for (var i = 0; i < state.idx && i < state.list.length; i++) if (isHostLine(state.list[i])) n++;
        state.pos[state.ch] = Math.max(0, state.idx - n);
      }
      function stopSpeech() {
        state.speakSeq++;
        try {
          if (XZ.MiniMax && XZ.MiniMax.speak && XZ.MiniMax.stop) XZ.MiniMax.stop();
        } catch (e) {}
      }

      /* ---------- 声景底噪：每台一层 WebAudio 现场合成 ---------- */
      function ensureActx() {
        try {
          if (!actx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            actx = new AC();
          }
          if (actx.state === 'suspended' && actx.resume) { try { actx.resume(); } catch (e) {} }
          return actx;
        } catch (e) { return null; }
      }
      function bedTarget() {
        var cfg = BEDS[state.ch] || BEDS.night;
        return Math.max(0, cfg.level * (state.vol / 100));
      }
      function startBed() {
        stopBed(false);
        var a = ensureActx();
        if (!a) return;
        try {
          var ch = BEDS[state.ch] ? state.ch : 'night';
          var buf = a.createBuffer(1, Math.floor(a.sampleRate * 2), a.sampleRate);
          var d = buf.getChannelData(0), last = 0;
          for (var i = 0; i < d.length; i++) {
            var w = Math.random() * 2 - 1;
            last = (last + 0.03 * w) / 1.03;
            d[i] = last * 2.6;
          }
          var master = a.createGain();
          master.gain.value = 0.0001;
          master.connect(a.destination);
          var mix = a.createGain();
          mix.gain.value = 1;
          mix.connect(master);
          var parts = [];
          function addSrc(type, freq, q, gv) {
            var s = a.createBufferSource(); s.buffer = buf; s.loop = true;
            var f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q != null) f.Q.value = q;
            var g = a.createGain(); g.gain.value = gv;
            s.connect(f); f.connect(g); g.connect(mix);
            s.start();
            parts.push(s);
            return g;
          }
          if (ch === 'rain') {
            addSrc('bandpass', 1500, 0.6, 0.55);
            addSrc('lowpass', 520, 0.7, 0.35);
          } else if (ch === 'fire') {
            addSrc('lowpass', 380, 0.8, 0.7);
            addSrc('bandpass', 1100, 1.5, 0.16);
          } else if (ch === 'sea') {
            addSrc('lowpass', 620, 0.5, 0.62);
            addSrc('bandpass', 1800, 0.8, 0.06);
          } else if (ch === 'dawn') {
            addSrc('bandpass', 950, 0.7, 0.32);
            addSrc('highpass', 2400, 0.6, 0.06);
          } else if (ch === 'whisper') {
            addSrc('lowpass', 300, 0.7, 0.55);
          } else {
            addSrc('lowpass', 250, 0.7, 0.7);
          }
          if (ch === 'sea' || ch === 'night' || ch === 'whisper') {
            var osc = a.createOscillator();
            osc.type = 'sine';
            osc.frequency.value = ch === 'sea' ? 0.085 : (ch === 'night' ? 0.05 : 0.07);
            var og = a.createGain();
            og.gain.value = ch === 'sea' ? 0.38 : 0.14;
            osc.connect(og); og.connect(mix.gain);
            osc.start();
            parts.push(osc);
          }
          var timer = 0;
          if (ch === 'fire' || ch === 'dawn' || ch === 'rain') {
            timer = setInterval(function () {
              if (!alive || !state.playing || !bed || bed.ch !== ch) return;
              try {
                var now = a.currentTime;
                if (ch === 'fire' && Math.random() < 0.6) {
                  var pop = a.createBufferSource(); pop.buffer = buf;
                  var pf = a.createBiquadFilter(); pf.type = 'bandpass';
                  pf.frequency.value = 680 + Math.random() * 1400; pf.Q.value = 2.2;
                  var pg = a.createGain();
                  pg.gain.setValueAtTime(0.0001, now);
                  pg.gain.exponentialRampToValueAtTime(0.25 + Math.random() * 0.35, now + 0.008);
                  pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.055 + Math.random() * 0.05);
                  pop.connect(pf); pf.connect(pg); pg.connect(mix);
                  pop.start(now, Math.random() * 1.4, 0.14);
                  pop.stop(now + 0.14);
                } else if (ch === 'dawn' && Math.random() < 0.42) {
                  var co = a.createOscillator(); co.type = 'sine';
                  var f0 = 1900 + Math.random() * 900;
                  co.frequency.setValueAtTime(f0, now);
                  co.frequency.exponentialRampToValueAtTime(f0 * 1.18, now + 0.09);
                  var cg = a.createGain();
                  cg.gain.setValueAtTime(0.0001, now);
                  cg.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
                  cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
                  co.connect(cg); cg.connect(mix);
                  co.start(now); co.stop(now + 0.18);
                } else if (ch === 'rain' && Math.random() < 0.35) {
                  var dr = a.createOscillator(); dr.type = 'sine';
                  dr.frequency.setValueAtTime(900 + Math.random() * 900, now);
                  var dg = a.createGain();
                  dg.gain.setValueAtTime(0.0001, now);
                  dg.gain.exponentialRampToValueAtTime(0.035, now + 0.006);
                  dg.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
                  dr.connect(dg); dg.connect(mix);
                  dr.start(now); dr.stop(now + 0.05);
                }
              } catch (e) {}
            }, 700);
          }
          bed = { ch: ch, master: master, mix: mix, parts: parts, timer: timer };
          try {
            master.gain.setValueAtTime(0.0001, a.currentTime);
            master.gain.linearRampToValueAtTime(bedTarget(), a.currentTime + 0.45);
          } catch (e) { try { master.gain.value = bedTarget(); } catch (e2) {} }
        } catch (e) { stopBed(false); }
      }
      function stopBed(closeCtx) {
        if (bed) {
          var b = bed; bed = null;
          if (b.timer) { try { clearInterval(b.timer); } catch (e) {} }
          (b.parts || []).forEach(function (n) {
            try { if (n.stop) n.stop(); } catch (e) {}
            try { n.disconnect(); } catch (e) {}
          });
          try { if (b.master) b.master.disconnect(); } catch (e) {}
          try { if (b.mix) b.mix.disconnect(); } catch (e) {}
        }
        if (closeCtx && actx) {
          try { actx.close(); } catch (e) {}
          actx = null;
        }
      }
      function applyBedVol() {
        if (!bed || !actx) return;
        try { bed.master.gain.setTargetAtTime(bedTarget(), actx.currentTime, 0.06); }
        catch (e) { try { bed.master.gain.value = bedTarget(); } catch (e2) {} }
      }

      /* 排下一条（先清掉旧钟）：念完回调/兜底钟/无声 12 秒都走这里。 */
      function armAdvance(ms) {
        if (state.auto) { clearTimeout(state.auto); state.auto = 0; }
        state.auto = setTimeout(function () {
          state.auto = 0;
          if (!alive || !state.playing) return;
          if (state.loop) { startLine(); return; }
          gotoTrack(state.idx + 1);
        }, ms);
      }
      /* 开念当前这一句：接通 MiniMax 就用这一位的音色念，念完（onEnded）再接下一句；
         没接通/关掉朗读就照旧按 12 秒轮。 */
      function startLine() {
        if (state.auto) { clearTimeout(state.auto); state.auto = 0; }
        var seq = ++state.speakSeq;
        if (!alive || !state.playing) return;
        var text = String(curLine() || '');
        var vr = state.voice ? voiceReason() : { ok: false };
        /* AI 节目标了转场呼吸点：这一句念完后多停一拍，再进下一段。 */
        var breath = (state.listPauses && state.listPauses[state.idx]) ? BREATH_GAP_MS : 0;
        state.lineStart = Date.now();
        state.lineDur = vr.ok ? speechEstimate(text) : STEP_MS + breath;
        if (!vr.ok) { armAdvance(STEP_MS + breath); return; }
        var settled = false;
        var done = function () {
          if (settled) return;
          settled = true;
          if (!alive || !state.playing || seq !== state.speakSeq) return;
          /* 语音真正念完：把进度条补满，别停在估算值的六七成再跳下一句。
             MiniMax 只给完成回调、没有逐字进度，所以到点补满是最稳的口径。 */
          elBar.style.width = '100%';
          armAdvance(SPEAK_GAP_MS + breath);
        };
        armAdvance(SPEAK_WATCH_MS);
        try {
          /* 换句/重点播：上一句的合成晚到也不许压掉新的一句。 */
          try { if (XZ.MiniMax.stop) XZ.MiniMax.stop(); } catch (e) {}
          XZ.MiniMax.speak(vr.cid, text, done);
        } catch (e) {
          armAdvance(STEP_MS + breath);
        }
      }
      function curLine() { return state.list[state.idx] || ''; }
      function paintQueue() {
        var favSet = {}, ps = state.listPauses || [];
        loadFavs().forEach(function (x) { favSet[x.t] = 1; });
        elCount.textContent = state.list.length ? '共 ' + state.list.length + ' 句' : '';
        elQueue.innerHTML = state.list.map(function (t, i) {
          return '<li class="rd-qi' + (i === state.idx ? ' on' : '') + (favSet[t] ? ' is-fav' : '') +
            (ps[i] ? ' is-breath' : '') + '" data-qi="' + i + '">' +
            '<span class="rd-qn">' + (i + 1) + '</span><span class="rd-qt">' + esc(t) + '</span></li>';
        }).join('');
      }
      function paintReqs() {
        var a = loadReqs();
        elReqList.innerHTML = a.length ? a.map(function (x, i) {
          return '<li class="rd-req-row">' +
            '<button class="rd-req-t" type="button" data-ri="' + i + '">' + esc(x.t) + '</button>' +
            '<button class="rd-req-del" type="button" data-rdel="' + i + '" aria-label="删掉这条点播">×</button></li>';
        }).join('') : '<li class="rd-empty">还没有点播，写一句试试。</li>';
      }
      function paintFavs() {
        var a = loadFavs();
        var cnt = root.querySelector('#rdFavCount');
        if (cnt) cnt.textContent = a.length ? a.length + ' 句' : '';
        elFavList.innerHTML = a.length ? a.map(function (x, i) {
          return '<li class="rd-fav-row">' +
            '<button class="rd-fav-t" type="button" data-fi="' + i + '">' + esc(x.t) + '</button>' +
            '<button class="rd-fav-del" type="button" data-fdel="' + i + '" aria-label="删掉这条收藏">×</button></li>';
        }).join('') : '<li class="rd-empty">播到喜欢的一句，点上面的「收藏本句」就留在这里。</li>';
      }
      function paintFavBtn() {
        var b = root.querySelector('#rdFav');
        if (!b) return;
        var on = isFav(curLine());
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.textContent = on ? '★ 已收藏' : '收藏本句';
      }
      /* ---------- 主播设定与话题聊天（主播＝当前联系人） ---------- */
      function hostName() {
        try { return (XZ.contactName && XZ.contactName(cid)) || 'TA'; } catch (e) { return 'TA'; }
      }
      function isGroupChat() {
        try { return !!(XZ.isGroup && XZ.isGroup(cid)); } catch (e) { return false; }
      }
      function askEnabled() {
        try { return !XZ.featOn || XZ.featOn('askai'); } catch (e) { return true; }
      }
      function askCfgSafe() {
        try { if (XZ.AskAI && XZ.AskAI.cfg) return XZ.AskAI.cfg() || {}; } catch (e) {}
        return {};
      }
      function mmCfgSafe() {
        try { if (XZ.MiniMax && XZ.MiniMax.cfg) return XZ.MiniMax.cfg() || {}; } catch (e) {}
        return {};
      }
      function hostWorldview() {
        var a = askEnabled() ? String(askCfgSafe().worldview || '') : '';
        if (a.trim()) return a;
        return String(mmCfgSafe().hostWorldview || '');
      }
      function hostPersona() {
        var a = '';
        if (askEnabled() && XZ.AskAI && XZ.AskAI.personaOf) {
          try { a = String(XZ.AskAI.personaOf(cid) || ''); } catch (e) { a = ''; }
        }
        if (a.trim()) return a;
        var m = mmCfgSafe().hostPersonaByCid;
        return String((m && typeof m === 'object' && m[cid]) || '');
      }
      function saveHostSettings(world, persona) {
        var w = String(world == null ? '' : world).slice(0, 1200);
        var p = String(persona == null ? '' : persona).slice(0, 600);
        if (XZ.AskAI && XZ.AskAI.set) {
          try { XZ.AskAI.set({ worldview: w }); } catch (e) {}
        }
        if (XZ.AskAI && XZ.AskAI.setPersona) {
          try { XZ.AskAI.setPersona(cid, p); } catch (e) {}
        }
        if (XZ.MiniMax && XZ.MiniMax.set) {
          var mm = mmCfgSafe();
          var src = mm && mm.hostPersonaByCid && typeof mm.hostPersonaByCid === 'object' ? mm.hostPersonaByCid : {};
          var pm = {};
          Object.keys(src).forEach(function (k) { pm[k] = src[k]; });
          if (p.trim()) pm[cid] = p; else delete pm[cid];
          try { XZ.MiniMax.set({ hostWorldview: w, hostPersonaByCid: pm }); } catch (e) {}
        }
        return true;
      }
      function chatReady() {
        try {
          if (XZ.MiniMax && XZ.MiniMax.chatUsable) return !!XZ.MiniMax.chatUsable();
          return !!(XZ.MiniMax && XZ.MiniMax.chat && XZ.MiniMax.usable && XZ.MiniMax.usable());
        } catch (e) { return false; }
      }
      /* ---------- AI 生成一期节目（2026-12-19） ----------
         让主播按频道 + 世界观 + 人设 + 真实账现写一期节目单；同一台同一天缓存本机，
         点「换一期」才重新调接口。所有失败只落状态提示，不静默假装成功。 */
      function parseShowLines(raw) {
        var s = String(raw == null ? '' : raw).replace(/\r/g, '');
        /* minimax 的 chatTextOf 会把换行压成空格，所以提示词让模型用 ｜ 分隔；
           ‖ 替代该处的 ｜（模型也可能写成 ‖｜ / ｜‖），统一归一成「前句末尾带呼吸占位 + 一个 ｜」，
           这样主段末句与转场句仍切成两句，呼吸点落在主段末句之后。 */
        var BR = '\u0001';
        s = s.replace(/[｜|]*‖[｜|]*/g, BR + '｜');
        var parts;
        if (/[｜|]/.test(s)) parts = s.split(/[｜|]+/);
        else if (/[\n；;]/.test(s)) parts = s.split(/[\n；;]+/);
        else {
          parts = [];
          var buf = '';
          for (var q = 0; q < s.length; q++) {
            buf += s.charAt(q);
            if (/[。！？!?]/.test(s.charAt(q))) { parts.push(buf); buf = ''; }
          }
          if (buf.trim()) parts.push(buf);
        }
        var out = [], pauses = [], seen = {};
        parts.forEach(function (p) {
          var br = p.indexOf(BR) >= 0;
          var t = cleanReply(p.replace(/\u0001/g, ''));
          if (!t) return;
          /* 模型爱写「1.」「-」「·」开头，cleanReply 已去一部分，这里兜底。 */
          t = t.replace(/^[\d]+[\.、)]\s*/, '').replace(/^[-—*·]\s*/, '').trim();
          if (t.length < 6 || seen[t]) return;
          seen[t] = 1;
          out.push(t.slice(0, 90));
          pauses.push(br ? 1 : 0);
        });
        return { lines: out.slice(0, 14), pauses: pauses.slice(0, 14) };
      }
      /* 真实素材采集：把具体原话与细节结构化喂给模型，而不是只给「今天说了 N 句话」这类统计。
         文字、图片/语音/字卡等非文本消息、今日留言、信、礼物、外卖、点播都读真账；
         取不到就少给，不编造。 */
      function msgLabel(m) {
        var k = m.kind || '';
        var tx = typeof m.text === 'string' ? m.text.replace(/\s+/g, ' ').trim() : '';
        var tag = '';
        if (k === 'image') tag = m.imgKind === 'sticker' ? '[发了一张表情包]' : '[发了一张图片]';
        else if (k === 'voice') tag = '[发了一条语音' + (m.dur ? '，' + Math.round(Number(m.dur)) + ' 秒' : '') + ']';
        else if (k === 'takeout') tag = '[发了外卖小票]';
        else if (k === 'gift') tag = '[送了一件礼物]';
        else if (k === 'ordinal' || k === 'glyph' || k === 'card') tag = '[发了字卡]';
        else if (k === 'fwd') tag = '[转发了一条消息]';
        else if (k === 'sticker') tag = '[发了一个表情]';
        else if (k === 'ask') tag = '[聊了一个话题]';
        else if (k && k !== 'text') return '';  /* 系统/通话/撤回等噪音不喂模型 */
        return tag + (tx ? (tag ? ' ' : '') + tx.slice(0, 60) : '');
      }
      function showContext() {
        var bits = [];
        function line(s) {
          s = String(s || '').replace(/\s+/g, ' ').trim();
          if (s) bits.push(s);
        }
        var d = new Date();
        var wd = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()] || '';
        var slotName = { late: '深夜', morning: '清晨', day: '白天', evening: '傍晚' }[slotKey()] || '现在';
        var hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
        var nm = hostName();
        line('【此刻】' + todayKey() + ' ' + wd + ' ' + hh + ' · ' + slotName + (weatherName() ? ' · 天气' + weatherName() : ''));
        line('【主播与听者】主播是「' + nm + '」，听的人就是「你」，直接对「你」说话。');
        /* 最近真实聊天：文字与非文本消息都收，图文同条的正文一并留着 */
        try {
          var ms = (XZ.data && XZ.data.chats && XZ.data.chats[cid] && XZ.data.chats[cid].msgs) || [];
          var recent = [];
          for (var i = ms.length - 1; i >= 0 && recent.length < 12; i--) {
            var m = ms[i];
            if (!m || m.from === 'system' || m.recall || m.recalled || m.deleted || m.blocked) continue;
            var body = msgLabel(m);
            if (!body || body.length < 2) continue;
            recent.unshift((m.from === 'me' ? '你' : nm) + '：' + body.slice(0, 60));
          }
          if (recent.length) {
            line('【最近聊过的原话（按顺序；化用里面的具体人、物、动作或情绪，别逐字照抄）】\n' + recent.join('\n'));
          }
        } catch (e) {}
        try {
          var dl = dataLines(cid).filter(function (s) {
            return !/已经说了 \d+ 句话|攒了 \d+ 封信|送过 \d+ 件小礼物|今天还没什么可剪的/.test(s);
          }).slice(0, 5);
          if (dl.length) line('【这一位的真实小事】\n' + dl.map(function (s) { return '· ' + s; }).join('\n'));
        } catch (e) {}
        /* 今日留言：只取真实写过的原话，不取空账与统计句 */
        try {
          if (XZ.dailyLog) {
            var lg = XZ.dailyLog(cid) || [], dm = [];
            for (var k = lg.length - 1; k >= 0 && dm.length < 3; k--) {
              var e = lg[k];
              if (!e) continue;
              if (e.text && !/已经说了 \d+ 句话/.test(e.text)) dm.push('留言：「' + String(e.text).slice(0, 50) + '」');
              if (e.mine) dm.push('你在今日留言里回过：「' + String(e.mine).slice(0, 50) + '」');
              if (e.ta) dm.push(nm + '在今日留言里写过：「' + String(e.ta).slice(0, 50) + '」');
            }
            if (dm.length) line('【今日留言里的原话】\n' + dm.slice(0, 3).map(function (s) { return '· ' + s; }).join('\n'));
          }
        } catch (e) {}
        /* 最近的信：取开头一句，让节目能接住信里真说过的事 */
        try {
          var lb = XZ.letterBook ? XZ.letterBook(cid) : [];
          if (lb && lb.length) {
            var lt = lb.slice(0, 2).map(function (l) {
              var hd = XZ.letterHead ? String(XZ.letterHead(l) || '').trim() : '';
              return hd ? '· ' + (l.from === 'me' ? '你写的信' : nm + '写的信') + '：「' + hd.slice(0, 60) + '」' : '';
            }).filter(Boolean);
            if (lt.length) line('【信箱里最近的信】\n' + lt.join('\n'));
          }
        } catch (e) {}
        /* 最近的礼物与外卖：giftsOf / takeoutOf 都是新的一条在前 */
        try {
          var gs = XZ.giftsOf ? (XZ.giftsOf(cid) || []).slice(0, 2) : [];
          var gn = gs.filter(function (g) { return g && g.name; }).map(function (g) {
            return '· ' + (g.side === 'in' ? '你送给 ' + nm + ' 的' : nm + '送给你的') + '「' + String(g.name).slice(0, 30) + '」';
          });
          if (gn.length) line('【最近送过的礼物】\n' + gn.join('\n'));
        } catch (e) {}
        try {
          var to = XZ.takeoutOf ? (XZ.takeoutOf(cid) || []) : [];
          if (to.length && to[0] && to[0].shop) {
            var o = to[0];
            var names = (o.items || []).map(function (x) { return x && x.name; }).filter(Boolean).slice(0, 3).join('、');
            line('【最近一单外卖】' + (o.by === 'ta' ? nm + '点的' : '你点的') + String(o.shop).slice(0, 24) + (names ? '，' + names.slice(0, 40) : '') + '。');
          }
        } catch (e) {}
        try {
          var rq = loadReqs().slice(-2).map(function (r) { return '· ' + String(r.t || '').slice(0, 50); });
          if (rq.length) line('【听众点播过的话（可以自然接住，不必念成点播）】\n' + rq.join('\n'));
        } catch (e) {}
        return bits.join('\n').slice(0, 2200);
      }
      var SHOW_ANGLES = [
        '从最近那句聊天里的一个具体物件或动作切入',
        '从窗外的天气或此刻的时间切入',
        '从你们之间一件具体旧事（信、礼物、日记、日程）切入',
        '从听者此刻可能的心情切入，不直接说教'
      ];
      function showSystemPrompt() {
        var nm = hostName();
        var st = stationOf(state.ch);
        var world = hostWorldview().trim();
        var persona = hostPersona().trim();
        var slotName = { late: '深夜', morning: '清晨', day: '白天', evening: '傍晚' }[slotKey()] || '现在';
        return '你是「' + nm + '」，正在序字卡电台「' + st.n + '」（' + st.freq + ' · ' + st.sub + '）当主播，此刻是' + slotName + '。\n' +
          '你要写的是「一期节目单」——一串照着念给「你」听的话，不是一组互不相干的氛围句。\n' +
          '【世界观】' + (world || '普通人日常生活的现实世界，不另设架空背景。') + '\n' +
          '【「' + nm + '」的人设】' + (persona || '熟悉「你」、说话自然、记得住小事的普通朋友，不用书面腔。') + '\n' +
          '【频道调性】' + st.sub + '\n' +
          '【节目结构（仍按一条用｜隔开输出，不写段落标题）】\n' +
          '· 开场 1~2 句：点一下这一台、这个时间，像熟人刚坐下来开口。\n' +
          '· 主段 4~6 句：至少两句必须化用【真实素材】里的具体细节——某句原话里的物件、动作、天气、日程、礼物、信、点播；把细节接成这一期真正要聊的事，不许只写「今天很累」「夜很长」这类空话。\n' +
          '· 转场 1~2 句：从那件小事轻轻挪开一点，留出呼吸。\n' +
          '· 收尾 1~2 句：收在「你」身上，像主播对这个人说完这一段，不煽情不总结。\n' +
          '【呼吸记号】主段最后一句和转场第一句之间，用全角双竖线「‖」替代那一处的「｜」（全文只放这一个，例如 主段末句‖转场第一句），给播音留一拍；其余句间一律用「｜」。\n' +
          '【硬性要求】\n' +
          '1. 一共 9~12 句，每句 14~45 字；语气安静、具体、有画面，像轻声说话。\n' +
          '2. 句与句之间用一个全角竖线「｜」隔开（例如 第一句｜第二句｜第三句），一条连成一行输出。「‖」不算一句、不念出来，只替代主段与转场之间那一个「｜」。只输出节目单本身，不要编号、不要序号、不要 markdown、不要引号、不要标题。\n' +
          '3. 全程以「' + nm + '」的口吻直接对「你」说，多用「你」，不要自称大模型、AI 或助手，不要解释你在写节目单。\n' +
          '4. 避开这些套话：「夜很长，但不至于难熬」「听一会儿，什么也不做也可以」「明天的事明天再想」「把灯留给明天」，以及任何可以原封不动贴到别人身上的句子。\n' +
          '5. 如果真实素材很少，就写此刻的时间、天气和屋子里一个看得见的小物件，不要凭空编你们的事。';
      }
      function showUserPrompt(force, prev) {
        var st = stationOf(state.ch);
        var angle = SHOW_ANGLES[(state.aiAngle || 0) % SHOW_ANGLES.length];
        var s = '给「' + st.n + '」写今天这一期节目单，9~12 句，句与句用全角竖线「｜」隔开连成一行。\n' +
          '【本期切入角度】' + angle + '\n' +
          showContext() + '\n' +
          '记住：至少两句要化用上面的具体细节，别写成放之四海皆准的安慰句；句间用｜，主段与转场之间放一个‖；只输出节目单，别输出别的。';
        if (force && prev && prev.lines && prev.lines.length) {
          s += '\n【上一期已经说过，这次别重复开场和意象】' + prev.lines.slice(0, 3).join('｜');
        }
        return s;
      }
      function aiStatus(msg, isErr) {
        state.aiErr = isErr ? String(msg || '') : '';
        var h = root.querySelector('#rdAiHint');
        if (h) {
          h.textContent = msg || '';
          h.classList.toggle('is-err', !!isErr);
        }
      }
      function paintAI() {
        var gen = root.querySelector('#rdAiGen');
        var redo = root.querySelector('#rdAiRedo');
        var auto = root.querySelector('#rdAiAuto');
        var badge = root.querySelector('#rdAiBadge');
        var cached = getAIShow(state.ch, cid);
        var nav = root.querySelector('#rdAiNav');
        var prevBtn = root.querySelector('#rdAiPrev');
        var nextBtn = root.querySelector('#rdAiNext');
        var page = root.querySelector('#rdAiPage');
        var total = cached ? cached.total : 0, idx = cached ? cached.idx : 0;
        var grp = isGroupChat();
        var off = grp || !chatReady();
        if (gen) {
          gen.textContent = state.aiBusy ? '生成中…（点一下取消）'
            : (off ? '✦ 接通后可生成' : '✦ AI 生成一期节目');
          gen.disabled = grp || (!state.aiBusy && !chatReady());
          gen.classList.toggle('is-off', off);
        }
        if (badge) {
          badge.textContent = grp ? '仅单聊'
            : state.aiBusy ? '写节目中'
            : !chatReady() ? '待接通'
            : cached ? '今天已有' : '可现写';
          badge.classList.toggle('on', !off);
        }
        if (redo) redo.hidden = !(cached && !state.aiBusy);
        if (nav) nav.hidden = !(cached && total > 1 && !state.aiBusy);
        if (page) page.textContent = '第 ' + (idx + 1) + ' / ' + total + ' 期';
        if (prevBtn) prevBtn.disabled = idx <= 0;
        if (nextBtn) nextBtn.disabled = idx >= total - 1;
        if (auto) {
          var on = !!state.aiAuto;
          auto.classList.toggle('on', on);
          auto.setAttribute('aria-pressed', on ? 'true' : 'false');
          auto.disabled = grp;
          auto.textContent = '开播自动生成 · ' + (on ? '开' : '关');
        }
        var h = root.querySelector('#rdAiHint');
        /* 群聊是硬约束：即便上一步留下 aiErr，也要盖成群聊提示，不显示过期的错误。 */
        if (grp) {
          if (h) { h.textContent = '群聊里没有单独的主播，回单聊再让 AI 写节目。'; h.classList.remove('is-err'); }
        } else if (!state.aiErr) {
          var hint;
          if (!chatReady()) hint = '还没接通 MiniMax API：去「这一位 → MiniMax 语音」打开并填 API Key，接通后就能让主播现写一期节目。';
          else if (state.aiBusy) hint = '主播正在写这一期的节目单，写完会插进上面的节目单直接播。';
          else if (cached) hint = '这一台今天存了 ' + total + ' 期 AI 节目，当前第 ' + (idx + 1) + ' 期（' + (cached.at ? new Date(cached.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '本机') + '）。点「换一期」换个角度重写，留最近 3 期可翻看。';
          else hint = '让主播读你们最近聊过的原话、图片语音、留言与信，按频道和人设现写一期节目单。同一台同一天只生成一次，换一期会换个入口重写。';
          if (h) { h.textContent = hint; h.classList.remove('is-err'); }
        }
      }
      function cancelAI() {
        if (!state.aiBusy) return;
        state.aiSeq++;
        if (state.aiAbort) { try { state.aiAbort.abort(); } catch (e) {} }
        state.aiAbort = null;
        state.aiBusy = false;
        paintAI();
        if (XZ.toast) XZ.toast('已取消这次 AI 生成。');
      }
      /* force=true 换一期（忽略当天缓存重调接口）；silent=true 开播自动生成，失败不弹 toast。 */
      function generateShow(force, silent) {
        if (state.aiBusy) return;
        if (isGroupChat()) { if (!silent) aiStatus('群聊里没有单独的主播，回单聊再让 AI 写节目。', true); return; }
        if (!chatReady()) {
          var why = '还没接通 MiniMax API：去「这一位 → MiniMax 语音」打开并填 API Key。';
          aiStatus(why, true);
          if (!silent && XZ.toast) XZ.toast(why);
          return;
        }
        var ch = state.ch, who = cid;
        if (!force) {
          var hit = getAIShow(ch, who);
          if (hit) {
            applyShow(hit.lines, hit.at, hit.pauses, hit.angle);
            if (!silent && XZ.toast) XZ.toast('已载入今天这一台的 AI 节目。');
            return;
          }
        }
        state.aiBusy = true;
        aiStatus('', false);
        paintAI();
        var prev = force ? getAIShow(ch, who) : null;
        if (force) { state.aiAngle = (state.aiAngle || 0) + 1; persist(); }
        var msgs = [{ role: 'system', content: showSystemPrompt() }, { role: 'user', content: showUserPrompt(force, prev) }];
        var seq = ++state.aiSeq;
        var ac = null;
        try { if (typeof AbortController === 'function') ac = new AbortController(); } catch (e) {}
        state.aiAbort = ac;
        var opts = { maxTokens: 1200, temperature: 0.95, timeoutMs: 45000 };
        if (ac) opts.signal = ac.signal;
        Promise.resolve().then(function () {
          return XZ.MiniMax.chat(msgs, opts);
        }).then(function (reply) {
          if (!alive || seq !== state.aiSeq) return;
          var parsed = parseShowLines(reply);
          var lines = parsed.lines;
          if (lines.length < 3) throw new Error('主播这次没写出够句子。');
          var angle = state.aiAngle || 0;
          putAIShow(ch, who, lines, parsed.pauses, angle);
          state.aiBusy = false;
          state.aiAbort = null;
          if (ch === state.ch && who === cid) applyShow(lines, Date.now(), parsed.pauses, angle);
          paintAI();
          if (!silent && XZ.toast) XZ.toast('AI 节目写好了，已经插进节目单。');
        }).catch(function (e) {
          if (!alive || seq !== state.aiSeq) return;
          state.aiBusy = false;
          state.aiAbort = null;
          if (e && e.cancelled) {
            if (!silent && XZ.toast) XZ.toast('已取消这次 AI 生成。');
            paintAI();
            return;
          }
          var wy = (XZ.MiniMax && XZ.MiniMax.why) ? XZ.MiniMax.why(e) : ((e && e.message) || '没接通');
          aiStatus('没生成出来：' + wy + '（点「AI 生成一期节目」重试）', true);
          paintAI();
          if (!silent && XZ.toast) XZ.toast('AI 节目没生成：' + wy);
        });
      }
      /* 把一期 AI 稿接进节目单并从头播：buildPlaylist 已按当前缓存期拼好 AI 行+点播。
         切期也走这里，pauses 与角度一起同步，翻回旧期照样有原来的呼吸点。 */
      function applyShow(lines, at, pauses, angle) {
        state.aiStamp = Number(at) || 0;
        state.aiPauses = Array.isArray(pauses) ? pauses.slice() : [];
        if (typeof angle === 'number') state.aiAngle = angle;
        rebuild(false);
        state.idx = 0;
        savePos();               /* 记下 AI 节目从第 0 句起，刷新/切回不错位 */
        persist();
        paintLine();
        paintAI();
        if (state.playing) startLine();
      }
      function switchShow(delta) {
        var hit = getAIShow(state.ch, cid);
        if (!hit) return;
        var to = hit.idx + delta;
        if (to < 0 || to >= hit.total) return;
        var ep = setAIShowCur(state.ch, cid, to);
        if (!ep) return;
        applyShow(ep.lines, ep.at, ep.pauses, ep.angle);
        if (XZ.toast) XZ.toast('已翻到第 ' + (to + 1) + ' 期。');
      }
      function paintHost() {
        var nm = hostName();
        var grp = isGroupChat();
        var hn = root.querySelector('#rdHostName'); if (hn) hn.textContent = nm;
        var pn = root.querySelector('#rdPersonaName'); if (pn) pn.textContent = nm;
        var w = hostWorldview().trim(), p = hostPersona().trim();
        var hl = root.querySelector('#rdHostLine');
        if (hl) hl.textContent = grp
          ? '群聊里没有单独的联系人：世界观仍共用，这一位的人设与 TA 的音色要在单聊里用。'
          : '世界观：' + (w ? '已设（' + w.length + ' 字）' : '未设') +
            ' · 「' + nm + '」人设：' + (p ? '已设（' + p.length + ' 字）' : '未设');
        var hs = root.querySelector('#rdHostState');
        if (hs) hs.textContent = grp ? '群聊无单独主播' : (chatReady() ? 'MiniMax API 已接通' : 'MiniMax API 未接通');
        var hint = root.querySelector('#rdChatHint');
        if (hint) {
          if (grp) hint.textContent = '群聊里没有单独的主播：回单聊才能设置这一位的人设并用 TA 的音色聊。';
          else if (!chatReady()) hint.textContent = '主播就是「' + nm + '」；还没接通 MiniMax API：去 侧边栏「这一位 → MiniMax 语音」里打开并填 API Key。';
          else {
            var vb = false;
            try { vb = !!voiceReason().ok; } catch (e) { vb = false; }
            hint.textContent = '主播就是「' + nm + '」；写一个话题或问题，TA 会用这一位的口径回你，回复也会插进节目单用 TA 的 MiniMax 音色念。' +
              (vb ? '' : ' 这一位还没绑 voice_id：聊天能回，但不会自动念出来，去 MiniMax 语音里绑上就行。');
          }
        }
        var he = root.querySelector('#rdHostEdit');
        if (he) { he.disabled = grp; he.title = grp ? '群聊里没有单独的联系人，回单聊再设' : ''; }
        var cs = root.querySelector('#rdChatState');
        if (cs && !state.chatError) cs.textContent = grp ? '群聊不可用' : (chatReady() ? '已接通' : '未接通');
        paintChatBusy();
      }
      function paintChatState(text) {
        state.chatError = text || '';
        var cs = root.querySelector('#rdChatState');
        if (cs) cs.textContent = state.chatError || (isGroupChat() ? '群聊不可用' : (chatReady() ? '已接通' : '未接通'));
      }
      function paintChatBusy() {
        var grp = isGroupChat();
        var b = root.querySelector('#rdTopicGo');
        if (b) {
          b.disabled = grp;
          b.textContent = grp ? '群聊不可用' : (state.chatBusy ? '取 消' : '开 聊');
        }
        var inp = root.querySelector('#rdTopicIn');
        if (inp) inp.disabled = !!state.chatBusy || grp;
        var clr = root.querySelector('#rdChatClear');
        if (clr) clr.disabled = !!state.chatBusy;
      }
      function paintChatLog() {
        var box = root.querySelector('#rdChatLog');
        if (!box) return;
        var all = loadChat(cid), shown = all.slice(-12);
        var html = shown.length ? shown.map(function (m, i) {
          var ta = m.role === 'ta';
          return '<li class="rd-msg ' + (ta ? 'is-ta' : 'is-me') + '">' +
            '<span class="rd-msg-who">' + esc(ta ? hostName() : '我') + '</span>' +
            '<p class="rd-msg-tx">' + esc(m.t) + '</p>' +
            (ta ? '<button class="rd-msg-play" type="button" data-msgplay="' + i + '">听 TA 说</button>' : '') +
            '</li>';
        }).join('') : '<li class="rd-empty">还没有聊起来。上面写一个话题，比如「今晚睡不着，陪我聊两句」。</li>';
        if (state.chatLastError) {
          html += '<li class="rd-msg is-err">' +
            '<span class="rd-msg-who">没接通</span>' +
            '<p class="rd-msg-tx">' + esc(state.chatLastError) + '</p>' +
            '<button class="rd-msg-retry" type="button" data-chat-retry="1">重 试</button></li>';
        }
        box.innerHTML = html;
      }
      function hostSystemPrompt() {
        var nm = hostName();
        var st = stationOf(state.ch);
        var world = hostWorldview().trim();
        var persona = hostPersona().trim();
        var nowLine = curLine() ? String(curLine()).slice(0, 60) : '';
        return '你现在是「' + nm + '」，正在序字卡电台「' + st.n + '」（' + st.freq + ' · ' + st.sub + '）当主播，和用户面对面聊天。\n' +
          '【世界观】' + (world || '按普通人日常生活的现实世界来写。') + '\n' +
          '【「' + nm + '」的人设】' + (persona || '按一个熟悉用户、说话自然的普通朋友来写。') + '\n' +
          '【此刻节目】' + (nowLine ? '正在播：「' + nowLine + '」' : '节目刚开播。') + '\n' +
          '【说话要求】\n' +
          '1. 始终以「' + nm + '」的身份和口吻回答，不要自称大模型、AI 或助手。\n' +
          '2. 围绕用户给的话题或问题聊，1~3 句、60 字以内，像电台里随口说话，自然、具体、有来有回。\n' +
          '3. 不要用列表、标题、markdown、括号舞台说明或表情符号，不要把设定原样复述出来。\n' +
          '4. 可以顺着话题反问一句，但别每句都问。';
      }
      function addHostLine(reply) {
        var line = '主播：' + String(reply || '').slice(0, 220);
        if (!line.trim()) return;
        if (state.favMode) { state.favMode = false; rebuild(); }
        var at = Math.min(state.idx + 1, state.list.length);
        state.list.splice(at, 0, line);
        if (state.playing) {
          state.idx = at;
          persist();
          paintLine();
          startLine();
        } else {
          paintQueue();
        }
      }
      function cancelChat() {
        if (!state.chatBusy) return;
        state.chatSeq++;
        if (state.chatAbort) { try { state.chatAbort.abort(); } catch (e) {} }
        state.chatAbort = null;
        state.chatBusy = false;
        paintChatBusy();
        paintChatState('已取消等主播回话。');
        if (XZ.toast) XZ.toast('已取消等主播回话。');
      }
      function submitTopic(v, isRetry) {
        v = String(v || '').trim();
        if (!v) { if (XZ.toast) XZ.toast('写一个话题再开聊。'); return; }
        if (state.chatBusy) return;
        if (isGroupChat()) {
          paintChatState('群聊里没有单独的主播，回单聊再聊。');
          if (XZ.toast) XZ.toast('群聊里没有单独的主播，回单聊再聊。');
          return;
        }
        if (!chatReady()) {
          paintChatState('未接通 · 去 侧边栏「这一位 → MiniMax 语音」里打开并填 API Key');
          if (XZ.toast) XZ.toast('主播还没接通 MiniMax API：去 侧边栏「这一位 → MiniMax 语音」里打开并填 API Key。');
          return;
        }
        if (!isRetry) {
          var h0 = loadChat(cid);
          h0.push({ role: 'me', t: v.slice(0, 200), at: Date.now() });
          saveChat(cid, h0.slice(-16));
        }
        var inp = root.querySelector('#rdTopicIn');
        if (inp && !isRetry) inp.value = '';
        state.chatLastError = '';
        paintChatState('');
        paintChatLog();
        state.chatBusy = true;
        paintChatBusy();
        var hist = loadChat(cid);
        var msgs = [{ role: 'system', content: hostSystemPrompt() }];
        hist.slice(-10).forEach(function (m) {
          msgs.push({ role: m.role === 'ta' ? 'assistant' : 'user', content: String(m.t || '').slice(0, 400) });
        });
        var seq = ++state.chatSeq;
        var ac = null;
        try { if (typeof AbortController === 'function') ac = new AbortController(); } catch (e) {}
        state.chatAbort = ac;
        var opts = { maxTokens: 500, temperature: 0.9, timeoutMs: 30000 };
        if (ac) opts.signal = ac.signal;
        Promise.resolve().then(function () {
          return XZ.MiniMax.chat(msgs, opts);
        }).then(function (reply) {
          if (!alive || seq !== state.chatSeq) return;
          var r = cleanReply(reply);
          if (!r) throw new Error('主播这次没说出话。');
          var h = loadChat(cid);
          h.push({ role: 'ta', t: r, at: Date.now() });
          saveChat(cid, h.slice(-16));
          state.chatBusy = false;
          state.chatAbort = null;
          state.chatLastError = '';
          paintChatBusy();
          paintChatLog();
          paintChatState('');
          addHostLine(r);
        }).catch(function (e) {
          if (!alive || seq !== state.chatSeq) return;
          state.chatBusy = false;
          state.chatAbort = null;
          if (e && e.cancelled) {
            paintChatBusy();
            paintChatState('已取消等主播回话。');
            return;
          }
          var wy = (XZ.MiniMax && XZ.MiniMax.why) ? XZ.MiniMax.why(e) : ((e && e.message) || '没接通');
          state.chatLastError = wy;
          paintChatBusy();
          paintChatLog();
          paintChatState('没接通 · ' + wy);
          if (XZ.toast) XZ.toast('主播没接通：' + wy);
        });
      }
      function sendTopic() {
        var inp = root.querySelector('#rdTopicIn');
        submitTopic(inp && inp.value, false);
      }
      function retryTopic() {
        var hist = loadChat(cid);
        var last = hist.length ? hist[hist.length - 1] : null;
        if (!last || last.role !== 'me') { if (XZ.toast) XZ.toast('没有可重试的话题。'); return; }
        submitTopic(last.t, true);
      }
      function speakChatMessage(idx) {
        var list = loadChat(cid).slice(-12);
        var m = list[idx];
        if (!m || !m.t) return;
        var vr = voiceReason();
        if (!vr.ok) { if (XZ.toast) XZ.toast(vr.why); return; }
        var wasPlaying = state.playing;
        if (wasPlaying && state.auto) { clearTimeout(state.auto); state.auto = 0; }
        stopSpeech();
        var my = state.speakSeq;
        var resumeT = 0;
        function resume() {
          if (resumeT) { clearTimeout(resumeT); resumeT = 0; }
          if (!alive || my !== state.speakSeq) return;
          if (wasPlaying && state.playing) startLine();
        }
        if (wasPlaying) {
          resumeT = setTimeout(function () {
            resumeT = 0;
            if (alive && my === state.speakSeq && state.playing) startLine();
          }, 30000);
        }
        try {
          XZ.MiniMax.speak(vr.cid, String(m.t || ''), resume);
        } catch (e) { resume(); }
      }
      function paintChannel() {
        var st = stationOf(state.ch);
        /* 收藏单是隐藏状态：不标明的话，呼号不变、六个台全灭，看着像换台坏了。 */
        elFreq.textContent = state.favMode ? 'FM · 收藏' : st.freq;
        elSub.textContent = state.favMode ? '正在播你的收藏单' : st.sub;
        var fm = root.querySelector('#rdFavMode');
        if (fm) fm.hidden = !state.favMode;
        var fs = root.querySelector('#rdFavSec');
        if (fs) fs.classList.toggle('on', !!state.favMode);
        root.querySelectorAll('.rd-chan').forEach(function (b) {
          var on = b.getAttribute('data-ch') === state.ch && !state.favMode;
          b.classList.toggle('on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      function paintLine() {
        var t = curLine();
        elLine.textContent = t || '这一台暂时没有稿子。';
        elBar.style.width = '0%';
        paintQueue();
        paintFavBtn();
        elState.textContent = state.playing ? '正在播出' : (state.startedAt ? '已暂停' : '未开播');
      }
      function paintPlay() {
        elPlay.textContent = state.playing ? '暂 停' : '播 放';
        elPlay.classList.toggle('on', state.playing);
        var vr = voiceReason();
        var on = !!(state.voice && vr.ok);
        var name = (vr.cid && XZ.contactName) ? XZ.contactName(vr.cid) : '';
        elVoice.classList.toggle('on', on);
        elVoice.classList.toggle('is-off', !vr.ok);
        elVoice.setAttribute('aria-pressed', on ? 'true' : 'false');
        elVoice.textContent = !vr.ok ? '朗读 · 未接通' : (on ? '朗读 · 开' : '朗读 · 关');
        elVoice.title = !vr.ok ? vr.why : (on ? '正在用「' + name + '」的 MiniMax 音色念（点一下关掉）' : '点一下用「' + name + '」的 MiniMax 音色念');
        elVoice.setAttribute('aria-label', elVoice.title);
        if (elVoiceNote) {
          if (!vr.ok) elVoiceNote.textContent = '朗读未接通：' + vr.why;
          else if (on) elVoiceNote.textContent = '朗读：用「' + name + '」的 MiniMax 音色念每一句';
          else elVoiceNote.textContent = '朗读关着：点「朗读」让「' + name + '」念给你听';
        }
        elState.textContent = state.playing ? '正在播出' : (state.startedAt ? '已暂停' : '未开播');
      }
      function paintSleep() {
        var b = root.querySelector('#rdSleep');
        if (!b) return;
        if (state.sleepMin > 0) {
          b.classList.add('on');
          b.setAttribute('aria-pressed', 'true');
          b.textContent = '睡眠 · ' + sleepLabel(state.sleepLeft);
          b.title = '到点自动停播；再点一下换下一档';
        } else {
          b.classList.remove('on');
          b.setAttribute('aria-pressed', 'false');
          b.textContent = '睡眠 · 关';
          b.title = '睡眠定时：关 → 15 分 → 30 分 → 60 分';
        }
      }
      function paintLoop() {
        var b = root.querySelector('#rdLoop');
        if (!b) return;
        b.classList.toggle('on', state.loop);
        b.setAttribute('aria-pressed', state.loop ? 'true' : 'false');
        b.title = state.loop ? '这一句会一直重播' : '一句接一句往下播';
      }
      function paintVol() {
        var inp = root.querySelector('#rdVol');
        var vv = root.querySelector('#rdVolVal');
        if (inp) inp.value = String(state.vol);
        if (vv) vv.textContent = String(state.vol);
      }
      function rebuild(keepIdx) {
        state.list = state.favMode ? buildFavList() : buildPlaylist(state.ch, cid);
        if (!state.list.length && state.favMode) {
          state.favMode = false;
          state.list = buildPlaylist(state.ch, cid);
        }
        /* AI 转场呼吸点按句子文本对齐到节目单：点播插在中间也不会错位 */
        state.listPauses = [];
        if (!state.favMode) {
          var aiNow = getAIShow(state.ch, cid);
          if (aiNow && aiNow.pauses && aiNow.pauses.length) {
            var pauseByText = {};
            aiNow.lines.forEach(function (t, j) { if (aiNow.pauses[j]) pauseByText[t] = 1; });
            state.listPauses = state.list.map(function (t) { return pauseByText[t] ? 1 : 0; });
          }
        }
        if (!keepIdx) {
          var p = state.favMode ? -1 : state.pos[state.ch];
          state.idx = (typeof p === 'number' && p >= 0 && p < state.list.length) ? p : 0;
        } else if (state.idx >= state.list.length) {
          state.idx = 0;
        }
        state.elapsed = 0;
        state.lineDur = STEP_MS;
        paintChannel();
        paintLine();
        paintFavBtn();
      }
      function gotoTrack(n) {
        if (!state.list.length) rebuild();
        var len = state.list.length || 1;
        state.idx = ((n % len) + len) % len;
        state.elapsed = 0;
        savePos();
        persist();
        paintLine();
        if (state.playing) startLine();
      }
      function sleepEnd() {
        state.sleepMin = 0;
        state.sleepLeft = 0;
        pause();
        paintSleep();
        if (XZ.toast) XZ.toast('睡眠定时到了，电台先睡了。');
      }
      function play() {
        if (state.playing) return;
        state.playing = true;
        state.startedAt = Date.now();
        state.sleepLast = Date.now();  /* 睡眠按真实时间差扣，暂停期间不累计 */
        if (!state.list.length) rebuild();
        paintPlay();
        paintLine();
        startBed();
        startLine();
        if (!state.tick) {
          state.tick = setInterval(function () {
            if (!alive || !state.playing) return;
            var now = Date.now();
            var dt = now - (state.sleepLast || now);
            state.sleepLast = now;
            state.elapsed += dt;
            var pct = state.lineDur > 0
              ? Math.max(0, Math.min(100, (now - state.lineStart) / state.lineDur * 100))
              : 0;
            elBar.style.width = pct.toFixed(1) + '%';
            if (state.sleepMin > 0) {
              state.sleepLeft = Math.max(0, (state.sleepLeft || 0) - dt);
              if (state.sleepLeft <= 0) { sleepEnd(); return; }
              paintSleep();
              /* 每 5 秒落盘一次剩余，播放中直接关页面/切后台被杀也能续上 */
              if (now - (state.sleepSaveAt || 0) >= 5000) { state.sleepSaveAt = now; persist(); }
            }
          }, 200);
        }
      }
      function pause() {
        state.playing = false;
        if (state.auto) { clearTimeout(state.auto); state.auto = 0; }
        if (state.tick) { clearInterval(state.tick); state.tick = 0; }
        stopBed(false);
        stopSpeech();
        paintPlay();
        paintLine();
        savePos();
        persist();
      }

      function delReq(i) {
        var a = loadReqs();
        if (i < 0 || i >= a.length) return;
        var curT = curLine();
        a.splice(i, 1);
        saveReqs(a);
        state.list = state.favMode ? buildFavList() : buildPlaylist(state.ch, cid);
        if (!state.list.length && state.favMode) {
          state.favMode = false;
          state.list = buildPlaylist(state.ch, cid);
        }
        var hit = state.list.indexOf(curT);
        if (hit < 0) state.idx = Math.min(state.idx, Math.max(0, state.list.length - 1));
        else state.idx = hit;
        savePos();
        persist();
        paintReqs();
        paintChannel();
        paintLine();
        if (state.playing && hit < 0) startLine();
      }
      function delFav(i) {
        var a = loadFavs();
        if (i < 0 || i >= a.length) return;
        var curT = curLine();
        a.splice(i, 1);
        saveFavs(a);
        paintFavs();
        paintFavBtn();
        if (state.favMode) {
          state.list = buildFavList();
          if (!state.list.length) {
            state.favMode = false;
            rebuild();
            if (state.playing) startLine();
          } else {
            var hit = state.list.indexOf(curT);
            state.idx = hit >= 0 ? hit : Math.min(state.idx, state.list.length - 1);
            paintLine();
            if (state.playing) startLine();
          }
        } else {
          paintQueue();
        }
      }

      root.querySelector('#rdBack').addEventListener('click', function () {
        if (XZ.back) XZ.back('home'); else XZ.go('home');
      });
      (function () {
        var btn = root.querySelector('#rdMore');
        var box = root.querySelector('#rdMoreBox');
        btn.addEventListener('click', function () {
          var open = box.hidden;
          box.hidden = !open;
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
          btn.textContent = open ? '收起设置' : '更多设置';
        });
      })();
      root.querySelector('#rdPlay').addEventListener('click', function () {
        if (state.playing) pause(); else play();
      });
      root.querySelector('#rdPrev').addEventListener('click', function () { gotoTrack(state.idx - 1); });
      root.querySelector('#rdNext').addEventListener('click', function () { gotoTrack(state.idx + 1); });
      elVoice.addEventListener('click', function () {
        var vr = voiceReason();
        if (!vr.ok) {
          if (XZ.toast) XZ.toast(vr.why);
          return;
        }
        state.voice = !state.voice;
        persist();
        paintPlay();
        if (!state.voice) stopSpeech();
        if (state.playing) startLine();
      });
      root.querySelector('#rdChans').addEventListener('click', function (ev) {
        var b = ev.target.closest ? ev.target.closest('.rd-chan') : null;
        if (!b) return;
        var k = b.getAttribute('data-ch');
        if (k === state.ch && !state.favMode) return;
        savePos();
        state.favMode = false;
        state.ch = stationOf(k).k;
        state.idx = 0;
        state.elapsed = 0;
        state.aiErr = '';
        rebuild();
        persist();
        paintAI();
        if (state.playing) { startBed(); startLine(); }
      });
      elQueue.addEventListener('click', function (ev) {
        var li = ev.target.closest ? ev.target.closest('.rd-qi') : null;
        if (!li) return;
        gotoTrack(Number(li.getAttribute('data-qi')) || 0);
      });

      var volIn = root.querySelector('#rdVol');
      volIn.addEventListener('input', function () {
        var n = clampInt(volIn.value, 0, 100, state.vol);
        state.vol = n;
        var vv = root.querySelector('#rdVolVal');
        if (vv) vv.textContent = String(n);
        applyBedVol();
        persist();
      });
      root.querySelector('#rdSleep').addEventListener('click', function () {
        var i = SLEEP_OPTS.indexOf(state.sleepMin);
        if (i < 0) i = 0;
        state.sleepMin = SLEEP_OPTS[(i + 1) % SLEEP_OPTS.length];
        state.sleepLeft = state.sleepMin * 60000;
        persist();
        paintSleep();
        if (XZ.toast) XZ.toast(state.sleepMin ? '睡眠定时：' + state.sleepMin + ' 分钟。' : '睡眠定时已关。');
      });
      root.querySelector('#rdLoop').addEventListener('click', function () {
        state.loop = !state.loop;
        persist();
        paintLoop();
        if (XZ.toast) XZ.toast(state.loop ? '单句循环开着：这一句会一直重播。' : '单句循环关着：一句接一句往下播。');
      });
      root.querySelector('#rdFav').addEventListener('click', function () {
        var t = curLine();
        if (!t) return;
        var a = loadFavs();
        var idx = -1;
        for (var i = 0; i < a.length; i++) if (a[i].t === t) { idx = i; break; }
        if (idx >= 0) {
          a.splice(idx, 1);
          if (XZ.toast) XZ.toast('已取消收藏。');
        } else {
          a.unshift({ t: t, at: Date.now() });
          if (a.length > MAX_FAV) a = a.slice(0, MAX_FAV);
          if (XZ.toast) XZ.toast('已收藏这一句。');
        }
        saveFavs(a);
        paintFavs();
        paintFavBtn();
        paintQueue();
        if (state.favMode) {
          state.list = buildFavList();
          if (!state.list.length) {
            state.favMode = false;
            rebuild();
            if (state.playing) startLine();
          } else {
            if (state.idx >= state.list.length) state.idx = 0;
            paintLine();
            if (state.playing) startLine();
          }
        }
      });
      elFavList.addEventListener('click', function (ev) {
        var del = ev.target.closest ? ev.target.closest('.rd-fav-del') : null;
        if (del) { delFav(Number(del.getAttribute('data-fdel')) || 0); return; }
        var go = ev.target.closest ? ev.target.closest('.rd-fav-t') : null;
        if (!go) return;
        var i = Number(go.getAttribute('data-fi')) || 0;
        var list = buildFavList();
        if (!list.length) return;
        state.favMode = true;
        state.list = list;
        state.idx = Math.max(0, Math.min(list.length - 1, i));
        state.elapsed = 0;
        paintChannel();
        paintLine();
        if (state.playing) startLine();
      });
      elReqList.addEventListener('click', function (ev) {
        var del = ev.target.closest ? ev.target.closest('.rd-req-del') : null;
        if (del) { delReq(Number(del.getAttribute('data-rdel')) || 0); return; }
        var go = ev.target.closest ? ev.target.closest('.rd-req-t') : null;
        if (!go) return;
        var idx = Number(go.getAttribute('data-ri')) || 0;
        var rs = loadReqs();
        if (!rs[idx]) return;
        var txt = '点播：' + rs[idx].t;
        if (state.favMode) {
          state.favMode = false;
          state.list = buildPlaylist(state.ch, cid);
        }
        var hit = state.list.indexOf(txt);
        if (hit < 0) { state.list = buildPlaylist(state.ch, cid); hit = state.list.indexOf(txt); }
        state.idx = hit >= 0 ? hit : 0;
        state.elapsed = 0;
        savePos();
        persist();
        paintChannel();
        paintLine();
        if (state.playing) startLine();
      });
      function doReq() {
        var inp = root.querySelector('#rdReqIn');
        var v = (inp.value || '').trim();
        if (!v) { if (XZ.toast) XZ.toast('写一句再点播。'); return; }
        var pr = pushReq(v);
        inp.value = '';
        if (pr.dup) {
          /* 已点播过：不重复加，直接跳到节目单里那一句 */
          state.favMode = false;
          state.list = buildPlaylist(state.ch, cid);
          var dhit = state.list.indexOf('点播：' + v.trim().slice(0, 80));
          if (dhit >= 0) state.idx = dhit;
          state.elapsed = 0;
          savePos(); persist(); paintChannel(); paintLine();
          if (state.playing) startLine();
          if (XZ.toast) XZ.toast('这句已经点播过了，直接跳到它。');
          return;
        }
        state.favMode = false;
        /* 把新点播插到当前句后面并跳过去（比整表重排更像“点了就播”）。 */
        state.list = buildPlaylist(state.ch, cid);
        var hit = -1;
        for (var i = 0; i < state.list.length; i++) {
          if (state.list[i] === '点播：' + v.trim().slice(0, 80)) { hit = i; break; }
        }
        if (hit >= 0) state.idx = hit;
        state.elapsed = 0;
        savePos();
        persist();
        paintReqs();
        paintChannel();
        paintLine();
        if (state.playing) startLine();
        if (XZ.toast) XZ.toast('点播已经排在节目单里了。');
      }
      root.querySelector('#rdReqGo').addEventListener('click', doReq);
      root.querySelector('#rdReqIn').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); doReq(); }
      });

      /* AI 节目：生成/取消、换一期、开播自动生成开关。 */
      root.querySelector('#rdAiGen').addEventListener('click', function () {
        if (state.aiBusy) cancelAI(); else generateShow(false, false);
      });
      root.querySelector('#rdAiRedo').addEventListener('click', function () {
        generateShow(true, false);
      });
      root.querySelector('#rdAiPrev').addEventListener('click', function () { switchShow(-1); });
      root.querySelector('#rdAiNext').addEventListener('click', function () { switchShow(1); });
      root.querySelector('#rdAiAuto').addEventListener('click', function () {
        if (isGroupChat()) { if (XZ.toast) XZ.toast('群聊里没有单独的主播，回单聊再开。'); return; }
        state.aiAuto = !state.aiAuto;
        persist();
        paintAI();
        if (XZ.toast) XZ.toast(state.aiAuto ? '开播自动生成已开：进电台自动让主播写一期（当天已有就不重调）。' : '开播自动生成已关。');
      });

      var hostEditBtn = root.querySelector('#rdHostEdit');
      hostEditBtn.addEventListener('click', function () {
        var box = root.querySelector('#rdHostBox');
        var open = box.hidden;
        if (open) {
          root.querySelector('#rdWorld').value = hostWorldview();
          root.querySelector('#rdPersona').value = hostPersona();
        }
        box.hidden = !open;
        hostEditBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      root.querySelector('#rdHostClose').addEventListener('click', function () {
        root.querySelector('#rdHostBox').hidden = true;
        hostEditBtn.setAttribute('aria-expanded', 'false');
      });
      root.querySelector('#rdHostSave').addEventListener('click', function () {
        saveHostSettings(root.querySelector('#rdWorld').value, root.querySelector('#rdPersona').value);
        root.querySelector('#rdHostBox').hidden = true;
        hostEditBtn.setAttribute('aria-expanded', 'false');
        paintHost();
        if (XZ.toast) XZ.toast('主播设定已保存。');
      });
      root.querySelector('#rdChatJump').addEventListener('click', function () {
        var sec = root.querySelector('#rdChatSec');
        var ti = root.querySelector('#rdTopicIn');
        /* 聊天区在页尾：先 focus 输入框（阻止浏览器默认瞬跳），再自己平滑滚过去，
           给一句提示，免得滚动距离长、用户以为点了没反应。 */
        if (ti) { try { ti.focus({ preventScroll: true }); } catch (e) { ti.focus(); } }
        if (sec && sec.scrollIntoView) {
          try { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
        }
        if (XZ.toast) XZ.toast('往下滚到「和主播聊聊」了，说一句吧。');
      });
      root.querySelector('#rdTopicGo').addEventListener('click', function () {
        if (state.chatBusy) cancelChat(); else sendTopic();
      });
      root.querySelector('#rdTopicIn').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); sendTopic(); }
      });
      root.querySelector('#rdChatClear').addEventListener('click', function () {
        if (state.chatBusy) return;
        state.chatSeq++;
        saveChat(cid, []);
        state.chatLastError = '';
        paintChatLog();
        paintChatState('');
        if (XZ.toast) XZ.toast('聊天记录已清空。');
      });
      root.querySelector('#rdChatLog').addEventListener('click', function (ev) {
        var retry = ev.target.closest ? ev.target.closest('.rd-msg-retry') : null;
        if (retry) { retryTopic(); return; }
        var b = ev.target.closest ? ev.target.closest('.rd-msg-play') : null;
        if (!b) return;
        speakChatMessage(Number(b.getAttribute('data-msgplay')) || 0);
      });

      /* MiniMax 的开关/Key/音色在别的面板改完会派 xz:data：回来当场改按钮态。 */
      function onData() { if (alive) { paintPlay(); paintHost(); paintAI(); } }
      document.addEventListener('xz:data', onData);

      state.list = buildPlaylist(state.ch, cid);
      var initP = state.pos[state.ch];
      state.idx = (typeof initP === 'number' && initP >= 0 && initP < state.list.length) ? initP : 0;
      paintVol();
      paintSleep();
      paintLoop();
      paintReqs();
      paintFavs();
      paintHost();
      paintChatLog();
      paintChatBusy();
      paintChannel();
      paintPlay();
      paintLine();
      paintAI();

      /* 开播自动生成：出厂关、群聊不触发、webdriver（量具）里永不自动触发；
         当天该台已有缓存就只载入不重调。放进下一拍，先把页面 paint 完。 */
      if (state.aiAuto && !isGroupChat() && chatReady() && !(navigator && navigator.webdriver)) {
        setTimeout(function () {
          if (alive && state.aiAuto && !getAIShow(state.ch, cid)) generateShow(false, true);
        }, 60);
      }

      return function cleanup() {
        alive = false;
        state.chatSeq++;
        state.aiSeq++;
        if (state.chatAbort) { try { state.chatAbort.abort(); } catch (e) {} state.chatAbort = null; }
        if (state.aiAbort) { try { state.aiAbort.abort(); } catch (e) {} state.aiAbort = null; }
        document.removeEventListener('xz:data', onData);
        if (state.auto) { clearTimeout(state.auto); state.auto = 0; }
        if (state.tick) { clearInterval(state.tick); state.tick = 0; }
        savePos();
        persist();
        stopBed(true);
        stopSpeech();
      };
    }
  };
})();
