/* ===========================================================
   序字卡 · MiniMax 语音（js/minimax.js，2026-11-20 夜）
   ------------------------------------------------------------
   照言字卡 js/minimax.js 的口径搬到 XZ 命名空间：把 TA 说的文字
   用 MiniMax t2a_v2 念出来。浏览器直连官方接口（官方 CORS 放行），
   Key 由用户自备、存本机；音频 bytes 落 IndexedDB，data 里只留钥匙。

   只做「文字消息朗读」这一条主线，言字卡那几样本站无根的东西不硬搬：
     - 没有群聊 / 通话问候 / 帮写字数记账 / 去重 imk 令牌 —— 不接；
     - 没有情绪字卡系统 —— 情绪从消息正文的词表猜（emotionOn），不依赖 _emoLiveIdx；
     - 语音字卡库 / mmref: 树内引用 —— 简化成「同句同音色同参数」的 stamp 缓存；
     - 音频 context 单例 —— 本站播放走 <audio> + XZ.sound.guardAudio（尊重静音）。

   合规：只把用户点播的那句话发往 MiniMax 官方接口，不抓、不缓存第三方音频。
   Key 与内容都只在这台设备上。

   发版：index.html / sw.js 的 ?v= 与 VER 一起 +1，SHELL 加本文件。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  /* ---------- 候选地址（照言字卡 _MM_HOSTS，2026-11-06 官方域名口径） ----------
     实测这些域名的 /v1/t2a_v2、/v1/get_voice、/v1/models 都认且 CORS 放行。
     legacy 的两条只在填了 GroupId 时才纳入（老控制台 Key 才要 GroupId）。 */
  var HOSTS = [
    { host: 'https://api.minimaxi.com', legacy: false },
    { host: 'https://api.minimax.cn', legacy: false },
    { host: 'https://api-bj.minimaxi.com', legacy: false },
    { host: 'https://api.minimax.chat', legacy: true },
    { host: 'https://api.minimaxi.chat', legacy: true },
    { host: 'https://api.minimax.io', legacy: false }
  ];
  /* 在售语音模型（官方 body.model enum，2.8 最新 / 01 最早）。
     名单写死不靠接口回：MiniMax 的 /v1/models 只列对话模型，语音模型不在里面。 */
  var MODEL_PICKS = [
    'speech-2.8-hd', 'speech-2.8-turbo',
    'speech-2.6-hd', 'speech-2.6-turbo',
    'speech-02-hd', 'speech-02-turbo',
    'speech-01-hd', 'speech-01-turbo'
  ];
  var TRY_MODELS = ['speech-02-turbo', 'speech-2.8-turbo'];

  var TEXTS = {
    off: 'MiniMax 语音还没开启，在侧边栏「这一位 → MiniMax 语音」里打开。',
    noKey: '还没填 MiniMax 的 API Key，在侧边栏「这一位 → MiniMax 语音」里填，两处是同一份。',
    noTimbre: '这一位还没绑定音色：在「回复设置 → 朗读音色」里填一个 voice_id；没绑的 TA 不会冒用别人的声音。',
    noWords: '这条消息里没有能念的文字。',
    noNet: '连不上 MiniMax：要么这台设备没网，要么网页不让请求这个地址。',
    noAudio: 'MiniMax 连上了，但这次没传回来声音。',
    allMiss: '试了几个 MiniMax 服务器地址，都没连上。',
    keyAtHost: '这几台 MiniMax 地址都没认这把 Key：国内站（platform.minimax.cn）和国际站（platform.minimaxi.com）的 Key 不通用，确认你填的是哪一站的。'
  };

  /* ---------- 配置：data.minimax 一处账 ---------- */
  function cfg() {
    if (!XZ.data) return { on: false, key: '', group: '', host: '', model: '', chatModel: '', speed: 1, emotionOn: true, voiceByCid: {}, hostWorldview: '', hostPersonaByCid: {} };
    if (!XZ.data.minimax || typeof XZ.data.minimax !== 'object') {
      XZ.data.minimax = { on: false, key: '', group: '', host: '', model: '', chatModel: '', speed: 1, emotionOn: true, voiceByCid: {}, hostWorldview: '', hostPersonaByCid: {} };
    }
    var v = XZ.data.minimax;
    v.key = typeof v.key === 'string' ? v.key : '';
    v.group = typeof v.group === 'string' ? v.group : '';
    v.host = typeof v.host === 'string' ? v.host : '';
    v.model = typeof v.model === 'string' ? v.model : '';
    v.chatModel = typeof v.chatModel === 'string' ? v.chatModel : '';
    /* 2026-12-19：MiniMax-M2 / MiniMax-Text-01 / abab6.5s-chat 已下线，
       旧档里如果还留着这几枚当对话模型，回空走当前在售的默认列表。 */
    if (/^(MiniMax-M2(\.\d+)?|MiniMax-Text-01|abab6\.5s-chat)$/i.test(v.chatModel.trim())) v.chatModel = '';
    v.hostWorldview = typeof v.hostWorldview === 'string' ? v.hostWorldview : '';
    if (!v.hostPersonaByCid || typeof v.hostPersonaByCid !== 'object' || Array.isArray(v.hostPersonaByCid)) v.hostPersonaByCid = {};
    var sp = Number(v.speed); v.speed = isFinite(sp) ? Math.min(2, Math.max(0.5, sp)) : 1;
    if (typeof v.emotionOn !== 'boolean') v.emotionOn = true;
    if (!v.voiceByCid || typeof v.voiceByCid !== 'object' || Array.isArray(v.voiceByCid)) v.voiceByCid = {};
    return v;
  }
  function usable() { if (XZ.featOn && !XZ.featOn('minimax')) return false; var v = cfg(); return !!(v.on && v.key.trim()); }
  function set(patch) {
    var v = cfg();
    Object.keys(patch || {}).forEach(function (k) { v[k] = patch[k]; });
    if (patch && patch.on === false) stop();
    /* 开屏寄语在 XZ.load() 之前读 xz-boot 里的 minimax：这里当场同步一份，
       别等 120ms 尾随落盘——关掉语音后马上重开也不会被旧快照再念一次。 */
    try {
      var raw = JSON.parse(localStorage.getItem('xz-boot') || 'null');
      if (raw && typeof raw === 'object') {
        raw.minimax = JSON.parse(JSON.stringify(v));
        localStorage.setItem('xz-boot', JSON.stringify(raw));
      }
    } catch (e) {}
    XZ.touch();
    return v;
  }
  /* 音色绑定：按联系人一份，空＝未绑（不冒用别人）。 */
  function voiceFor(cid) {
    var v = cfg();
    return String(v.voiceByCid[cid || XZ.contactId()] || '').trim();
  }
  function setVoice(cid, id) {
    var v = cfg();
    id = String(id || '').trim();
    if (id) v.voiceByCid[cid] = id; else delete v.voiceByCid[cid];
    XZ.touch();
  }
  function voiceLabel(cid) { return voiceFor(cid) || '未绑定'; }

  /* ---------- 情绪：从正文词表猜（没有情绪字卡系统的降级） ---------- */
  var EMO_WORDS = Object.create(null);
  function fill(list, e) { String(list).split(' ').forEach(function (w) { if (w) EMO_WORDS[w] = e; }); }
  fill('开心 快乐 愉悦 高兴 满足 幸福 安心 放松 轻松 温暖 舒心 欣慰 愉快 期待 兴奋 惊喜 雀跃 充实 踏实 庆幸 感激 感动 欣喜 释然 喜欢 在意 珍惜 信任 依赖 亲近 想念 思念 牵挂 心软 心疼 怜惜 宠溺 偏爱 包容 依恋 骄傲 自豪 自信 放心了 松了一口气', 'happy');
  fill('难过 伤心 失落 遗憾 孤单 孤独 寂寞 委屈 无奈 疲惫 疲倦 低落 沮丧 失望 心酸 苦涩 空虚 迷茫 沉重 压抑 痛苦 悲伤 落寞 羞愧 自责 后悔 内疚 舍不得 无力', 'sad');
  fill('生气 愤怒 恼火 烦躁 不耐烦 不满 厌烦 抗拒 恼怒 不甘 嫉妒 吃醋 愤懑 赌气 冷淡 疏离 不甘心', 'angry');
  fill('害怕 恐惧 担心 忧虑 焦虑 紧张 不安 慌张 慌乱 忐忑 不知所措 心慌 担忧 压力 拘谨', 'fearful');
  fill('惊讶 意外 震惊 疑惑 困惑 好奇', 'surprised');
  fill('平静 冷静 克制 忍耐 沉默 压下情绪 隐藏情绪 假装平静 心里在意 不愿表达 淡然 害羞 不好意思 脸红 羞涩 尴尬 腼腆 小心翼翼 犹豫 迟疑 说不清 沉思 认真 专注 接受 放下', 'calm');
  fill('普通 平常 随意 自然 放空 发呆 安静 观察 等待', 'neutral');
  var EMO_LABEL = { happy: '开心', sad: '低落', angry: '生气', fearful: '不安', surprised: '惊讶', calm: '平静', neutral: '平常', '': '自动' };
  function emotionLabel(e) { return EMO_LABEL[e] || e || '自动'; }
  function emotionOf(text) {
    var v = cfg();
    if (v.emotionOn === false || !text) return '';
    var s = String(text);
    /* 长句取后段：情绪多半落在句尾那半句上。 */
    var tail = s.length > 80 ? s.slice(-80) : s;
    var keys = Object.keys(EMO_WORDS);
    for (var i = 0; i < keys.length; i++) if (tail.indexOf(keys[i]) >= 0) return EMO_WORDS[keys[i]];
    return '';
  }

  /* ---------- 文案清洗：只留能念的字 ---------- */
  function speakable(text) {
    var s = String(text || '');
    /* 引用前缀「名字：」、占位、URL、dataURL 都不念。 */
    s = s.replace(/\[(图片|语音|表情包|拍一拍|红包|礼物|占卜|一起听|字卡)\]/g, ' ');
    s = s.replace(/data:[^\s]+/g, ' ').replace(/https?:\/\/\S+/g, ' ');
    /* 引用小名走 m.quote 单独一块、不在这段正文里，别拿 `^…：` 去剥——
       会把「注意：明天见」这类正常开头也吞掉。 */
    return s.replace(/\s+/g, ' ').trim().slice(0, 500);
  }
  function stamp(words, timbre, emo, sp, model) {
    /* 整句进哈希：只取前 200 字会让「同头不同尾」的两句落到同一份缓存、念错内容。
       words 已被 speakable 截到 500 字，没有额外开销；旧缓存键自然失效，下次点播重合成一次。 */
    var src = words + '\n' + timbre + '\n' + sp + '\n' + model + (emo ? '\n#' + emo : '');
    var h = 5381;
    for (var i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) | 0;
    return 't' + (h >>> 0).toString(36);
  }

  /* ---------- 音频缓存：同句同参数不重复花钱 ----------
     内存 Map（当次会话）＋ IndexedDB（换页/刷新还在）；bytes 不进 data。
     key 用 `mmv:<stamp>`，不进 idbRefs 的活引用表也无妨——清缓存时连缓存一起清，
     下一次点播会重新合成，丢得起。 */
  var memCache = new Map();
  var MEM_MAX = 120;
  function cacheKey(st) { return 'mmv:' + st; }
  function cacheGet(st) {
    if (memCache.has(st)) return Promise.resolve(memCache.get(st));
    if (!XZ.idbGet) return Promise.resolve(null);
    return XZ.idbGet(cacheKey(st)).then(function (v) { return v || null; })
      .catch(function () { return null; });
  }
  function cachePut(st, url) {
    memCache.set(st, url);
    if (memCache.size > MEM_MAX) {
      var old = memCache.keys().next().value;
      memCache.delete(old);
    }
    if (XZ.idbSet) XZ.idbSet(cacheKey(st), url).catch(function () {});
  }

  function why(e) {
    var m = String((e && e.message) || e || '');
    var low = m.toLowerCase();
    if (/不通用/.test(m)) return m;
    /* 具体的先认：GroupId 不匹配的回话里也含 token，落到下面那句「Key 不对」就指错了地方。
       网络判断放末尾——像 "authentication failed" 这种英文错误里带 failed，
       先按网络报会把 Key 错说成断网。 */
    if (/token not match group/i.test(low)) return '这个 Key 和填的 GroupId 不是一组，去掉 GroupId 试试';
    if ((e && e.auth) || /auth|token|key|permission|un-author/i.test(low)) return m + '（API Key 不对，或者不是这个账户的 Key）';
    if (/insufficient|balance|quota|limit/i.test(low)) return m + '（账户额度不够或被限流了，去 MiniMax 控制台看看）';
    if (/_sensitive|sensitive|risk/i.test(low)) return m + '（这句话被接口的内容风控拦下了，换一句试试）';
    if (/fetch|network|timeout|failed|offline/i.test(low) || (e && e.net)) return TEXTS.noNet;
    return m || TEXTS.allMiss;
  }

  /* ---------- 合成：host × model 候选轮询 ---------- */
  function candidates(v) {
    var hosts = HOSTS.filter(function (h) { return !h.legacy || v.group.trim(); });
    if (v.host.trim()) {
      var custom = v.host.trim().replace(/\/$/, '');
      hosts = [{ host: custom, legacy: false }].concat(hosts);
    }
    var models = v.model.trim() ? [v.model.trim()] : TRY_MODELS;
    var out = [];
    hosts.forEach(function (h) {
      models.forEach(function (m) { out.push({ host: h.host, legacy: h.legacy, model: m }); });
    });
    return out;
  }
  function errOf(msg, flag) { var e = new Error(msg); if (flag) e[flag] = true; return e; }

  function request(cand, v, text, timbre, emo, sp) {
    var q = cand.legacy && v.group.trim() ? '?GroupId=' + encodeURIComponent(v.group.trim()) : '';
    var voice = { voice_id: timbre, speed: sp, vol: 1, pitch: 0 };
    /* emotion 只有 2.8 那两枚认；老模型带了会报错，别硬塞。 */
    if (emo && /speech-2\.8/.test(cand.model)) voice.emotion = emo;
    var body = {
      model: cand.model, text: text, stream: false,
      voice_setting: voice,
      audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 },
      language_boost: 'auto'
    };
    return fetch(cand.host + '/v1/t2a_v2' + q, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + v.key.trim() },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (j) {
        if (!j) {
          var he = errOf('HTTP ' + res.status + '：没拿到语音数据');
          if (res.status === 401 || res.status === 403) { he.auth = true; he.noRetry = true; }
          throw he;
        }
        var st = j.base_resp;
        if (st && st.status_code !== 0) {
          var em = String(st.status_msg || '');
          var e = errOf(em || ('错误码 ' + st.status_code));
          e.auth = /auth|token|key|permission|un-author/i.test(em);
          /* 账户/额度/内容问题换地址换模型都没用，标住别轮询一整轮。 */
          e.noRetry = e.auth || /insufficient|balance|quota|limit|_sensitive|sensitive|risk|invalid|param/i.test(em);
          throw e;
        }
        var hex = j.data && j.data.audio;
        if (!hex) throw errOf(TEXTS.noAudio, 'noRetry');
        return hexToDataUrl(hex);
      });
    });
  }
  function hexToDataUrl(hex) {
    var clean = String(hex).replace(/[^0-9a-fA-F]/g, '');
    var bytes = new Uint8Array(Math.floor(clean.length / 2));
    for (var i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
    var bin = '';
    for (var k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000));
    return 'data:audio/mpeg;base64,' + btoa(bin);
  }
  function synthesize(v, words, timbre, emo) {
    if (!v.on) return Promise.reject(errOf(TEXTS.off));
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    if (!timbre) return Promise.reject(errOf(TEXTS.noTimbre));
    if (navigator.onLine === false) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    var list = candidates(v), i = 0, last = null;
    function next() {
      if (i >= list.length) return Promise.reject(last || errOf(TEXTS.allMiss, 'net'));
      var cand = list[i++];
      return request(cand, v, words, timbre, emo, v.speed).catch(function (e) {
        last = e;
        if (e && e.noRetry) return Promise.reject(e);
        return next();
      });
    }
    return next();
  }
  /* synth＝聊天页/通话那条主线（跟着 XZ.data 走）；开屏点播走下面的
     splashSpeak——它自己带一份配置，不经过 cfg()。 */
  function synth(words, timbre, emo) { return synthesize(cfg(), words, timbre, emo); }

  /* ---------- 本机系统朗读（APK 专属，2026-12-31） ----------
     WebView 没有可靠的 speechSynthesis；MiniMax 要 Key / 音色 / 联网。
     APK 走 Android 自带 TextToSpeech 当兜底：离线、免配置，MiniMax 总开关打开
     但没填 Key / 没绑音色 / 合成失败时，就用系统声音念；念完由原生派 xz:tts-done。 */
  var sysTts = { active: false, done: null };
  function nativeTtsAvailable() {
    try { return !!(XZ.native && XZ.native.ttsAvailable && XZ.native.ttsAvailable()); } catch (e) { return false; }
  }
  function ttsCfg() {
    var st = (XZ.data && XZ.data.settings) || {};
    var rate = Number(st.nativeTtsRate);
    if (!isFinite(rate)) rate = 1;
    return {
      on: st.nativeTtsOn !== false,
      prefer: st.nativeTtsPrefer === true,
      rate: Math.max(0.5, Math.min(2, rate)),
      voice: String(st.nativeTtsVoice || '')
    };
  }
  function saveTts(patch) {
    if (!XZ.data.settings) XZ.data.settings = {};
    var st = XZ.data.settings;
    if (patch.on !== undefined) st.nativeTtsOn = !!patch.on;
    if (patch.prefer !== undefined) st.nativeTtsPrefer = !!patch.prefer;
    if (patch.rate !== undefined) {
      var r = Number(patch.rate);
      st.nativeTtsRate = isFinite(r) ? Math.max(0.5, Math.min(2, r)) : 1;
    }
    if (patch.voice !== undefined) {
      st.nativeTtsVoice = String(patch.voice || '');
      try { if (XZ.native && XZ.native.ttsSetVoice) XZ.native.ttsSetVoice(st.nativeTtsVoice); } catch (e) {}
    }
    try { if (XZ.touch) XZ.touch(); } catch (e) {}
    return ttsCfg();
  }
  function nativeTtsEnabled() { return nativeTtsAvailable() && ttsCfg().on; }
  /* 静音模式（2027-01-02）：语音/朗读归「语音与朗读」那一格范围；总闸照旧全关。 */
  function voiceMuted() {
    if (XZ.sound && XZ.sound.muted) { try { return XZ.sound.muted('voice'); } catch (e) {} }
    return !!(XZ.data && XZ.data.settings && XZ.data.settings.muted === true);
  }
  function sysTtsAllowed() {
    if (XZ.featOn && XZ.featOn('sound') === false) return false;
    if (voiceMuted()) return false;
    if (XZ.data && XZ.data.settings && XZ.data.settings.nativeTtsOn === false) return false;
    return true;
  }
  function nativeTtsStop() {
    if (!sysTts.active) return;
    sysTts.active = false;
    sysTts.done = null;
    try { if (XZ.native && XZ.native.ttsStop) XZ.native.ttsStop(); } catch (e) {}
  }
  function nativeTtsSpeak(words, onEnded) {
    nativeTtsStop();
    if (!sysTtsAllowed()) { if (onEnded) { try { onEnded(); } catch (e) {} } return false; }
    sysTts.active = true;
    sysTts.done = onEnded || null;
    var ok = false;
    try {
      ok = !!(XZ.native && XZ.native.ttsSpeak && XZ.native.ttsSpeak(String(words || ''), ttsCfg().rate));
    } catch (e) { ok = false; }
    if (!ok) {
      sysTts.active = false;
      sysTts.done = null;
      if (onEnded) { try { onEnded(); } catch (e) {} }
    }
    return ok;
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('xz:tts-done', function () {
      if (!sysTts.active) return;
      sysTts.active = false;
      var cb = sysTts.done;
      sysTts.done = null;
      if (cb) { try { cb(); } catch (e) {} }
    });
  }

  /* ---------- 播放：一次只响一条，尊重静音 ---------- */
  var cur = null, gen = 0, speakReq = 0, nativeVoiceDone = null;
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('xz:radio-voice-done', function () {
      var cb = nativeVoiceDone;
      nativeVoiceDone = null;
      if (cb) { try { cb(); } catch (e) {} }
    });
  }
  /* 静音模式切到「语音与朗读」（或总闸）时，正在播的朗读/原生朗读当场收声。 */
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('xz:mute', function () {
      try { if (voiceMuted()) stop(); } catch (e) {}
    });
  }
  function stop() {
    gen++;
    speakReq++;
    nativeTtsStop();
    nativeVoiceDone = null;
    if (XZ.radioNativeAudio && XZ.native && XZ.native.radioVoiceStop) {
      try { XZ.native.radioVoiceStop(); } catch (e) {}
    }
    if (!cur) return;
    try { if (cur.audio) cur.audio.pause(); } catch (e) {}
    if (cur.un) { try { cur.un(); } catch (e) {} }
    if (cur.btn) {
      cur.btn.classList.remove('playing');
      cur.btn.innerHTML = ICON_PLAY;
    }
    cur = null;
  }
  function play(url, btn, onEnded, onError, onStarted) {
    stop();
    /* APK 电台原生音频（2027-01-01）：dataURL 朗读交给原生 MediaPlayer，
       锁屏/切后台/熄屏也能继续念；进度由原生播完回 xz:radio-voice-done。 */
    if (XZ.radioNativeAudio && XZ.native && XZ.native.radioVoicePlay && /^data:audio/i.test(String(url || ''))) {
      if (voiceMuted()) { if (onEnded) onEnded(); return; }
      var myv = ++gen;
      if (btn) { btn.classList.add('playing'); btn.innerHTML = ICON_STOP; }
      cur = { audio: null, btn: btn, un: null, native: true };
      nativeVoiceDone = function () {
        if (myv !== gen) return;
        if (btn) { btn.classList.remove('playing'); btn.innerHTML = ICON_PLAY; }
        cur = null;
        nativeVoiceDone = null;
        if (onEnded) onEnded();
      };
      if (XZ.native.radioVoicePlay(url)) {
        if (onStarted) onStarted();
      } else {
        nativeVoiceDone = null;
        if (btn) { btn.classList.remove('playing'); btn.innerHTML = ICON_PLAY; }
        cur = null;
        if (onError) onError(); else if (onEnded) onEnded();
      }
      return;
    }
    var my = ++gen, a = new Audio(url);
    var un = XZ.sound && XZ.sound.guardAudio ? XZ.sound.guardAudio(a) : null;
    a.addEventListener('ended', function () {
      if (my !== gen) return;
      if (btn) { btn.classList.remove('playing'); btn.innerHTML = ICON_PLAY; }
      if (un) { try { un(); } catch (e) {} }
      cur = null;
      if (onEnded) onEnded();
    });
    a.play().then(function () {
      if (my !== gen) { try { a.pause(); } catch (e) {} return; }
      if (btn) { btn.classList.add('playing'); btn.innerHTML = ICON_STOP; }
      cur = { audio: a, btn: btn, un: un };
      if (onStarted) onStarted();
    }).catch(function () {
      if (my !== gen) return;
      if (un) { try { un(); } catch (e) {} }
      cur = null;
      /* 自动播（开屏寄语）被拦要单独走 onError：那不是「念完了」，不能退场，
         得把喇叭留给人点。没传 onError 的（聊天点播/通话）照旧 toast＋onEnded。 */
      if (onError) { onError(); return; }
      if (XZ.toast) XZ.toast('浏览器把这个音频拦下了。');
      if (onEnded) onEnded();
    });
  }

  var ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M9 6.2v11.6L18 12 9 6.2Z"/></svg>';
  var ICON_STOP = '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="8" height="8" rx="1"/></svg>';
  var ICON_SPEAK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.4L12 5.8v12.4l-4.6-3.7H4z"/><path d="M15.2 9.2a4 4 0 0 1 0 5.6M17.8 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>';

  /* ---------- 消息上的小喇叭 ----------
     只给「TA 发的、有可念正文、且这一位绑了音色」的普通文字消息。
     语音条本身已有播放键，不重复摆。 */
  function speakBtnHTML(m) {
    var v = cfg();
    var sysOk = nativeTtsEnabled();
    if (!v.on) return '';
    if (m.from !== 'ta') return '';
    if (m.kind && m.kind !== 'cardRetracted') return '';
    if (!speakable(m.text)) return '';
    if (!usable() && !sysOk) return '';
    if (!voiceFor(XZ.contactId()) && !sysOk) return '';
    return '<button type="button" class="mm-speak" data-mm-speak="' + XZ.esc(m.id) +
      '" aria-label="朗读这一句" title="点一下听 ' + XZ.esc(XZ.taWord()) + ' 怎么说">' + ICON_SPEAK + '</button>';
  }
  function findMsg(id) {
    var msgs = XZ.chat().msgs;
    for (var i = msgs.length - 1; i >= 0; i--) if (msgs[i].id === id) return msgs[i];
    return null;
  }
  function toggle(btn, force) {
    if (XZ.featOn && !XZ.featOn('minimax')) { if (XZ.toast) XZ.toast('「MiniMax 语音」已关闭 · 去 设置 → 功能开关 打开'); return; }
    var id = btn.getAttribute('data-mm-speak');
    if (cur && cur.btn === btn) { stop(); return; }
    if (voiceMuted()) { if (XZ.toast) XZ.toast('静音模式正在静音「语音与朗读」'); return; }
    var sysOk = nativeTtsEnabled();
    if (!usable() && !sysOk) { XZ.toast(cfg().on ? TEXTS.noKey : TEXTS.off); return; }
    var m = findMsg(id);
    if (!m) { XZ.toast('这条消息不在了。'); return; }
    var words = speakable(m.text);
    if (!words) { XZ.toast(TEXTS.noWords); return; }
    var timbre = voiceFor(XZ.contactId());
    if (!timbre && !sysOk) { XZ.toast(TEXTS.noTimbre); return; }
    if (!usable() || !timbre || (sysOk && ttsCfg().prefer)) {
      stop();
      if (!nativeTtsSpeak(words, function () {
        if (cur && cur.btn === btn) stop();
      })) return;
      if (btn) { btn.classList.add('playing'); btn.innerHTML = ICON_STOP; }
      cur = { audio: null, btn: btn, un: null };
      return;
    }
    var v = cfg(), emo = emotionOf(m.text), st = stamp(words, timbre, emo, v.speed, v.model || TRY_MODELS[0]);
    btn.classList.add('busy');
    var got = force ? Promise.resolve(null) : cacheGet(st);
    got.then(function (url) {
      if (!usable()) { btn.classList.remove('busy'); return null; }
      if (url) { btn.classList.remove('busy'); play(url, btn); return null; }
      return synth(words, timbre, emo).then(function (u) {
        if (!usable()) { btn.classList.remove('busy'); return null; }
        cachePut(st, u);
        btn.classList.remove('busy');
        play(u, btn);
        return null;
      });
    }).catch(function (e) {
      btn.classList.remove('busy');
      XZ.toast(why(e));
    });
  }
  /* 渲染层整表重画后，把「正在朗读」那枚按钮的态接回来。 */
  function restorePlaying(list) {
    if (!cur || !cur.btn) return;
    var live = list.querySelector('[data-mm-speak="' + cur.btn.getAttribute('data-mm-speak') + '"]');
    if (live && live !== cur.btn) {
      live.classList.add('playing');
      live.innerHTML = ICON_STOP;
      cur.btn = live;
    }
  }
  /* 事件委托交给 view-chuanxun 的 hydrateMedia，带 data-wired 防增量重绘重复绑。 */
  function wire(list) {
    list.querySelectorAll('[data-mm-speak]').forEach(function (el) {
      if (el.getAttribute('data-wired')) return;
      el.setAttribute('data-wired', '1');
      el.addEventListener('click', function () { toggle(el, false); });
    });
    restorePlaying(list);
  }

  /* ---------- 诊断 / 拉取：设置面板里的两个按钮 ---------- */
  function probe(path, method, body) {
    var v = cfg();
    var hosts = HOSTS.filter(function (h) { return !h.legacy || v.group.trim(); });
    if (v.host.trim()) hosts = [{ host: v.host.trim().replace(/\/$/, ''), legacy: false }].concat(hosts);
    var opt = { method: method || 'GET', headers: { Authorization: 'Bearer ' + v.key.trim() } };
    if (body) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    var i = 0, last = null;
    function next() {
      if (i >= hosts.length) return Promise.reject(last || errOf(TEXTS.allMiss, 'net'));
      var h = hosts[i++];
      var q = h.legacy && v.group.trim() ? '?GroupId=' + encodeURIComponent(v.group.trim()) : '';
      return fetch(h.host + path + q, opt).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (j) {
          if (!j) {
            var he = errOf('HTTP ' + r.status);
            if (r.status === 401 || r.status === 403) { he.auth = true; he.noRetry = true; }
            throw he;
          }
          var st = j.base_resp;
          if (st && st.status_code !== 0) {
            var em = String(st.status_msg || '');
            var e = errOf(em || ('错误码 ' + st.status_code));
            e.auth = /auth|token|key|permission|un-author/i.test(em);
            e.noRetry = e.auth || /insufficient|balance|quota|limit/i.test(em);
            throw e;
          }
          return { data: j.data, host: h.host };
        });
      }).catch(function (e) {
        last = e;
        if (e && e.noRetry) return Promise.reject(e);
        return next();
      });
    }
    return next();
  }
  function pullVoices() {
    return probe('/v1/get_voice', 'GET').then(function (r) {
      var d = r.data || {};
      var arr = d.voices || d.voice_list || (Array.isArray(d) ? d : []);
      return (arr || []).map(function (o) {
        return { id: String(o.voice_id || o.id || ''), name: String(o.voice_name || o.name || o.voice_id || '') };
      }).filter(function (o) { return o.id; }).slice(0, 60);
    });
  }
  function check() {
    var v = cfg();
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    return probe('/v1/models', 'GET').then(function (r) {
      return '通了：' + r.host + '（Key 认了，真念一句会另花一次额度）';
    });
  }
  function liveTest(cid) {
    if (!usable()) return Promise.reject(errOf(cfg().on ? TEXTS.noKey : TEXTS.off));
    var v = cfg(), timbre = voiceFor(cid);
    if (!timbre) return Promise.reject(errOf(TEXTS.noTimbre));
    return synth('你好，这是序字卡的一句话试听。', timbre, '').then(function (u) {
      if (usable()) play(u, null);
      return '已经念了一句，听听看。';
    });
  }

  /* ---------- 开屏寄语点播（js/boot.js 调，2026-12-01）----------
     开屏那句每日寄语下面的小喇叭：点一下把那句话念出来。
     音色从「绑了 voice_id 的联系人」里现掷一枚——有几个人绑就几个人的声音
     随机挑一个，每次点各掷各的，不落盘。
     开屏跑在 XZ.load() 之前，XZ.data 这会儿多半还没挂：这里自己读一眼那两枚键
     （localStorage 'xz-boot' 是每次落盘顺手写的小件；大档的整份存档已经搬进
     IndexedDB（2026-12-02），旧键 'xuzika-v1' 只剩小档副本，做回落），
     拿到一份临时配置直接走 synthesize()，**不写 XZ.data**——正式 load 会
     自己把整档挂回来，中途塞半份档反而会骗过别的读取方。 */
  function rawCfg() {
    if (XZ.data && XZ.data.minimax && typeof XZ.data.minimax === 'object') return cfg();
    try {
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem('xz-boot') || 'null'); } catch (e) { raw = null; }
      var mm = raw && raw.minimax;
      if (!mm || typeof mm !== 'object') {
        try { raw = JSON.parse(localStorage.getItem('xuzika-v1') || 'null'); } catch (e) { raw = null; }
        mm = raw && raw.minimax;
      }
      if (mm && typeof mm === 'object' && !Array.isArray(mm)) {
        mm.on = mm.on === true;
        mm.key = typeof mm.key === 'string' ? mm.key : '';
        mm.group = typeof mm.group === 'string' ? mm.group : '';
        mm.host = typeof mm.host === 'string' ? mm.host : '';
        mm.model = typeof mm.model === 'string' ? mm.model : '';
        mm.chatModel = typeof mm.chatModel === 'string' ? mm.chatModel : '';
        mm.hostWorldview = typeof mm.hostWorldview === 'string' ? mm.hostWorldview : '';
        if (!mm.hostPersonaByCid || typeof mm.hostPersonaByCid !== 'object' || Array.isArray(mm.hostPersonaByCid)) mm.hostPersonaByCid = {};
        var sp = Number(mm.speed); mm.speed = isFinite(sp) ? Math.min(2, Math.max(0.5, sp)) : 1;
        mm.emotionOn = mm.emotionOn !== false;
        if (!mm.voiceByCid || typeof mm.voiceByCid !== 'object' || Array.isArray(mm.voiceByCid)) mm.voiceByCid = {};
        return mm;
      }
    } catch (e) {}
    return cfg();
  }
  /* 音色池：绑了 voice_id 的联系人各出一枚，去重（两个人绑同一音色算一枚）。 */
  function voicePoolOf(v) {
    var m = (v && v.voiceByCid) || {}, out = [], seen = {};
    Object.keys(m).forEach(function (k) {
      var id = String(m[k] || '').trim();
      if (id && !seen[id]) { seen[id] = 1; out.push(id); }
    });
    return out;
  }
  function voicePool() { return voicePoolOf(rawCfg()); }
  /* 开屏那只小喇叭摆不摆：开着＋填了 Key＋至少一位绑了音色。 */
  function splashAvail() {
    if (XZ.featOn && !XZ.featOn('minimax')) return false;
    var v = rawCfg();
    return !!(v.on && v.key.trim() && voicePoolOf(v).length);
  }
  /* 念开屏那句：音色现掷一枚，其余（情绪/缓存/计费口径）与聊天点播同一条线。 */
  function splashSpeak(words) {
    if (XZ.featOn && !XZ.featOn('minimax')) return Promise.reject(errOf(TEXTS.off));
    var v = rawCfg();
    var pool = voicePoolOf(v);
    if (!v.on) return Promise.reject(errOf(TEXTS.off));
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    if (!pool.length) return Promise.reject(errOf(TEXTS.noTimbre));
    var timbre = pool[Math.floor(Math.random() * pool.length)];
    var emo = v.emotionOn === false ? '' : emotionOf(words);
    var st = stamp(words, timbre, emo, v.speed, v.model || TRY_MODELS[0]);
    return cacheGet(st).then(function (url) {
      if (url) return url;
      return synthesize(v, words, timbre, emo).then(function (u) {
        cachePut(st, u);
        return u;
      });
    });
  }

  /* ---------- 设置面板（侧边栏「这一位 → MiniMax 语音」，2026-12-05 从齿轮的设备页移来） ---------- */
  function openPanel() {
    /* 功能开关里收起「MiniMax 语音」时这扇门也关（2026-12-08）。 */
    if (XZ.featGuard && !XZ.featGuard('minimax')) return;
    /* 群聊里没有单独的一位 TA 与音色（2026-12-15）：抽屉已收起，直调也挡住。 */
    if (XZ.isGroup && XZ.isGroup()) {
      if (XZ.toast) XZ.toast('群聊里没有单独的 TA，语音只在单聊里绑。');
      return;
    }
    var v = cfg(), cid = XZ.contactId();
    var voicing = voiceFor(cid);
    var models = MODEL_PICKS.slice();
    if (v.model.trim() && models.indexOf(v.model.trim()) < 0) models.unshift(v.model.trim());
    var body =
      '<p class="hint">点播的那一句会发往 MiniMax 官方接口，按官方计费。' +
      (nativeTtsAvailable() ? 'APK 上没填 Key／没绑音色时，朗读会自动改用手机自带系统朗读（离线）。' : '') + '</p>' +
      '<div class="pcard mx">' +
      '<div class="pcard-hd">账号与模型<span>Key 自备 · 只存这台设备</span></div>' +
      '<div class="row"><span class="k">使用 MiniMax 语音<small>关掉时全站不发请求、不花额度</small></span>' +
      '<input type="checkbox" class="sw" id="mmOn"' + (v.on ? ' checked' : '') + '></div>' +
      '<div class="row"><span class="k">API Key<small>账户管理 → API 密钥</small></span>' +
      '<input class="input" id="mmKey" type="password" autocomplete="off" placeholder="粘贴 Key" value="' + XZ.esc(v.key) + '"></div>' +
      '<div class="row"><span class="k">账户组 GroupId<small>老控制台 Key 才要；新平台留空</small></span>' +
      '<input class="input" id="mmGroup" autocomplete="off" placeholder="可留空" value="' + XZ.esc(v.group) + '"></div>' +
      '<div class="row"><span class="k">接口地址<small>留空＝自动挨个试官方域名</small></span>' +
      '<input class="input" id="mmHost" autocomplete="off" placeholder="https://api.minimaxi.com" value="' + XZ.esc(v.host) + '"></div>' +
      '<div class="row stack"><span class="k">语音模型<small>留空＝先试 speech-02-turbo，再试 2.8</small></span>' +
      '<div class="seg" id="mmModels">' + models.map(function (m) {
        return '<button type="button" data-m="' + XZ.esc(m) + '"' + (v.model.trim() === m ? ' class="on"' : '') + '>' + XZ.esc(m.replace('speech-', '')) + '</button>';
      }).join('') + '</div></div>' +
      '<div class="row"><span class="k">对话模型<small>电台主播聊天用；留空＝先试 MiniMax-M4 / M3.1-Flash</small></span>' +
      '<input class="input" id="mmChatModel" autocomplete="off" placeholder="MiniMax-M4 / MiniMax-M3.1-Flash" value="' + XZ.esc(v.chatModel) + '"></div>' +
      '<div class="row"><span class="k">语速<small>0.5 ~ 2</small></span>' +
      '<input class="input" id="mmSpeed" type="number" min="0.5" max="2" step="0.1" value="' + v.speed + '"></div>' +
      '<div class="row"><span class="k">语气跟着话走<small>2.8 模型按正文情绪读；其它模型自动</small></span>' +
      '<input type="checkbox" class="sw" id="mmEmo"' + (v.emotionOn ? ' checked' : '') + '></div>' +
      '<div class="mx-act"><button type="button" class="pbtn" id="mmCheck">检测 Key</button><span class="mx-note" id="mmCheckNote"></span></div>' +
      '</div>' +
      '<div class="pcard mx"><div class="pcard-hd">这一位的声音 · ' + XZ.esc(XZ.contactName()) + '</div>' +
      '<div class="row"><span class="k">音色 voice_id<small>没绑的 TA 不会显示朗读按钮</small></span>' +
      '<input class="input" id="mmVoice" autocomplete="off" placeholder="例如 speech-02 的 voice_id" value="' + XZ.esc(voicing) + '"></div>' +
      '<div class="mx-act"><button type="button" class="pbtn ghost" id="mmPull">读取我的音色</button>' +
      '<button type="button" class="pbtn ghost" id="mmTest">试听一句</button><span class="mx-note" id="mmVoiceNote"></span></div>' +
      '<div class="seg mm-chips" id="mmVoiceChips" hidden></div>' +
      '</div>' +
      (function () {
        if (!nativeTtsAvailable()) return '';
        var tc = ttsCfg(), list = [];
        try { if (XZ.native && XZ.native.ttsVoices) list = XZ.native.ttsVoices() || []; } catch (e) { list = []; }
        var opts = '<option value="">跟随系统</option>' + (Array.isArray(list) ? list.map(function (x) {
          return '<option value="' + XZ.esc(x.id) + '"' + (tc.voice === x.id ? ' selected' : '') + '>' +
            XZ.esc(x.name + (x.lang ? ' · ' + x.lang : '')) + '</option>';
        }).join('') : '');
        return '<div class="pcard mx" id="mmTtsCard"><div class="pcard-hd">本机系统朗读<span>APK · 离线 · 免 Key</span></div>' +
          '<div class="row"><span class="k">开启本机朗读<small>MiniMax 没配好或合成失败时用手机自带声音念</small></span>' +
          '<input type="checkbox" class="sw" id="mmTtsOn"' + (tc.on ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">优先用本机朗读<small>开着＝连 MiniMax 音色也不调，直接系统朗读</small></span>' +
          '<input type="checkbox" class="sw" id="mmTtsPrefer"' + (tc.prefer ? ' checked' : '') + '></div>' +
          '<div class="row"><span class="k">朗读语速<small>0.5 ~ 2</small></span>' +
          '<input class="input" id="mmTtsRate" type="number" min="0.5" max="2" step="0.1" value="' + tc.rate + '"></div>' +
          '<div class="row"><span class="k">系统音色<small>跟随系统，或从系统给出的音色里挑一个</small></span>' +
          '<select class="input" id="mmTtsVoice">' + opts + '</select></div>' +
          '</div>';
      })();

    XZ.sheet('MiniMax 语音', body, function (bd) {
      function saveCommon() {
        var spEl = bd.querySelector('#mmSpeed');
        var sp = Math.min(2, Math.max(0.5, +spEl.value || 1));
        set({
          on: bd.querySelector('#mmOn').checked,
          key: bd.querySelector('#mmKey').value.trim(),
          group: bd.querySelector('#mmGroup').value.trim(),
          host: bd.querySelector('#mmHost').value.trim(),
          chatModel: bd.querySelector('#mmChatModel').value.trim(),
          speed: sp,
          emotionOn: bd.querySelector('#mmEmo').checked
        });
        /* 语速 0.5~2：cfg() 读的时候会夹，夹完必须写回框里，
           否则框里留着 5、重开面板又变 2（与回话节奏同族的「回弹」）。 */
        var real = cfg().speed;
        if (Number(spEl.value) !== Number(real)) {
          spEl.value = real;
          XZ.toast('已保存 · 语速只能填 0.5~2，已改成 ' + real);
        }
      }
      ['mmOn', 'mmKey', 'mmGroup', 'mmHost', 'mmChatModel', 'mmSpeed', 'mmEmo'].forEach(function (id) {
        bd.querySelector('#' + id).addEventListener('change', saveCommon);
      });
      bd.querySelector('#mmModels').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-m]') : null;
        if (!b) return;
        var m = b.dataset.m === v.model.trim() ? '' : b.dataset.m;
        /* 点中再点一次＝取消（回到自动试那两枚）。 */
        set({ model: m });
        this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x.dataset.m === m); });
      });
      function note(id, s) { var el = bd.querySelector('#' + id); if (el) el.textContent = s; }
      bd.querySelector('#mmCheck').addEventListener('click', function () {
        saveCommon();
        note('mmCheckNote', '检测中…');
        check().then(function (s) { note('mmCheckNote', s); }, function (e) { note('mmCheckNote', why(e)); });
      });
      var voiceInput = bd.querySelector('#mmVoice');
      voiceInput.addEventListener('change', function () { setVoice(cid, this.value); note('mmVoiceNote', this.value.trim() ? '已绑定。' : '已解绑。'); });
      bd.querySelector('#mmPull').addEventListener('click', function () {
        saveCommon();
        note('mmVoiceNote', '读取中…');
        pullVoices().then(function (list) {
          var box = bd.querySelector('#mmVoiceChips');
          if (!list.length) { note('mmVoiceNote', '没读到音色，可直接手填 voice_id。'); return; }
          box.innerHTML = list.map(function (o) {
            return '<button type="button" data-v="' + XZ.esc(o.id) + '" title="' + XZ.esc(o.name) + '">' + XZ.esc(o.name) + '</button>';
          }).join('');
          box.hidden = false;
          note('mmVoiceNote', '读到了 ' + list.length + ' 枚，点一枚填上。');
        }, function (e) { note('mmVoiceNote', why(e)); });
      });
      bd.querySelector('#mmVoiceChips').addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('button[data-v]') : null;
        if (!b) return;
        voiceInput.value = b.dataset.v;
        setVoice(cid, b.dataset.v);
        note('mmVoiceNote', '已绑定：' + b.dataset.v);
      });
      bd.querySelector('#mmTest').addEventListener('click', function () {
        saveCommon();
        setVoice(cid, voiceInput.value);
        note('mmVoiceNote', '合成中…');
        liveTest(cid).then(function (s) { note('mmVoiceNote', s); }, function (e) { note('mmVoiceNote', why(e)); });
      });
      /* 本机系统朗读设置（2027-01-01） */
      var ttsOnEl = bd.querySelector('#mmTtsOn');
      if (ttsOnEl) ttsOnEl.addEventListener('change', function () { saveTts({ on: this.checked }); XZ.toast(this.checked ? '已开启本机朗读' : '已关闭本机朗读'); });
      var ttsPreferEl = bd.querySelector('#mmTtsPrefer');
      if (ttsPreferEl) ttsPreferEl.addEventListener('change', function () { saveTts({ prefer: this.checked }); XZ.toast(this.checked ? '优先用本机朗读' : '优先用 MiniMax 音色'); });
      var ttsRateEl = bd.querySelector('#mmTtsRate');
      if (ttsRateEl) ttsRateEl.addEventListener('change', function () {
        var c = saveTts({ rate: this.value });
        if (Number(this.value) !== c.rate) { this.value = c.rate; XZ.toast('朗读语速只能填 0.5~2，已改成 ' + c.rate); }
        else XZ.toast('本机朗读语速已保存 · ' + c.rate);
      });
      var ttsVoiceEl = bd.querySelector('#mmTtsVoice');
      if (ttsVoiceEl) ttsVoiceEl.addEventListener('change', function () { saveTts({ voice: this.value }); XZ.toast(this.value ? '已切换系统音色' : '系统音色：跟随系统'); });
    });
  }

  /* ---------- 回复设置里那一行（按人音色）的正文 ---------- */
  function voiceRowHTML() {
    var cid = XZ.contactId(), v = cfg();
    return '<div class="row mm-voice-row"><span class="k">TA 的 voice_id<small>留空＝这一位不朗读</small></span>' +
      '<input class="input" id="mmRowVoice" autocomplete="off" placeholder="MiniMax 音色编号" value="' + XZ.esc(v.voiceByCid[cid] || '') + '"></div>' +
      '<p class="hint">接口地址、Key 与试听在「这一位 → MiniMax 语音」里。</p>';
  }
  function wireVoiceRow(bd) {
    var el = bd.querySelector('#mmRowVoice');
    if (!el) return;
    el.addEventListener('change', function () { setVoice(XZ.contactId(), this.value); XZ.toast(this.value.trim() ? '这一位的朗读音色已绑定。' : '这一位的朗读音色已解绑。'); });
  }

  /* ---------- 通话自动播报（view-chuanxun 通话层调，2026-11-21）----------
     通话里 TA 每落一句就念一句：与聊天页的小喇叭共用同一套「一次只响一条」的
     cur/gen——通话念着、聊天点播会自然顶掉，不叠两道声。同句同音色先查缓存
     （不重复花额度）；念不出（没 Key/没音色/断网/风控）不堵队——onEnded 照常回，
     由调用方按自己的 hold 排下一句。返回 true＝接了这单（调用方等 onEnded）；
     没接（正文没可念的字）＝立刻回了 onEnded。 */
  function callSpeak(cid, text, onEnded) {
    /* 总闸关着（或功能开关收起）就整条停手——包括缓存里念过的句子，不能再播出来。
       2026-12-23 用户：「minimax语音我也关了，有时候对方发消息还是能听到他的声音」。 */
    if (XZ.featOn && !XZ.featOn('minimax')) { if (onEnded) onEnded(); return false; }
    /* 静音模式「语音与朗读」开着：合成也省了（不白花额度），照常回 onEnded 不堵队。 */
    if (voiceMuted()) { if (onEnded) { try { onEnded(); } catch (e) {} } return false; }
    var vOn = cfg().on;
    if (!vOn) { if (onEnded) onEnded(); return false; }
    var words = speakable(text);
    if (!words) { if (onEnded) onEnded(); return true; }
    var timbre = voiceFor(cid);
    if (ttsCfg().prefer && nativeTtsEnabled()) { nativeTtsSpeak(words, onEnded); return true; }
    if (!usable() || !timbre) {
      /* MiniMax 开着但没配好（没 Key / 没绑音色）：APK 用本机系统朗读兜底。 */
      if (nativeTtsEnabled()) { nativeTtsSpeak(words, onEnded); return true; }
      if (onEnded) onEnded();
      return !!usable();
    }
    var v = cfg(), emo = emotionOf(words);
    var st = stamp(words, timbre, emo, v.speed, v.model || TRY_MODELS[0]);
    /* 这一单的号：合成期间要是又点/又切了下一句（或 stop() 了），
       晚到的旧音频不许再冒出来压掉新的一句。 */
    var my = ++speakReq;
    function stale() {
      if (my === speakReq) return false;
      if (onEnded) onEnded();
      return true;
    }
    function offNow() {
      if (usable()) return false;
      if (onEnded) onEnded();
      return true;
    }
    function failFallback() {
      if (stale() || offNow()) return;
      if (nativeTtsEnabled()) nativeTtsSpeak(words, onEnded);
      else if (onEnded) onEnded();
    }
    cacheGet(st).then(function (url) {
      if (stale() || offNow()) return;
      if (url) { play(url, null, onEnded); return; }
      synth(words, timbre, emo).then(function (u) {
        if (stale() || offNow()) return;
        cachePut(st, u);
        play(u, null, onEnded);
      }).catch(failFallback);
    }).catch(failFallback);
    return true;
  }

  /* ---------- 文本对话（2026-12-18，2026-12-19 换到在售模型）：电台主播以话题聊天 ----------
     与语音合成共用 data.minimax 的开关 / Key / 地址 / GroupId；模型单独一格
     chatModel（语音模型填在 model，两个别混）。2026-12-19 起 MiniMax-M2 /
     MiniMax-Text-01 / abab6.5s-chat 已下线，改走 OpenAI 兼容的
     /v1/chat/completions（官方 CORS 放行），默认模型 MiniMax-M4 → M3.1-Flash → M3
     （随时可换）；推理模型关掉 thinking，免得额度花在思考上回空正文。
     连不上时按候选域名依次试，错误交回 why() 说人话。 */
  var CHAT_MODELS = ['MiniMax-M4', 'MiniMax-M3.1-Flash', 'MiniMax-M3'];
  function chatUsable() { return usable(); }
  function chatEndpoint(host) {
    var h = String(host || '').trim().replace(/\/+$/, '');
    if (!h) return '';
    if (/\/(chat\/completions|text\/chatcompletion_v2|chatcompletion_v2)$/i.test(h)) return h;
    if (/\/v1$/i.test(h)) return h + '/chat/completions';
    var rest = h.replace(/^https?:\/\//i, '');
    if (rest.indexOf('/') >= 0) return h + '/chat/completions';
    return h + '/v1/chat/completions';
  }
  function chatModelsOf(v) {
    var m = String((v && v.chatModel) || '').trim();
    if (m) return [m];
    return CHAT_MODELS.slice();
  }
  function chatHostsOf(v) {
    var hosts = HOSTS.filter(function (h) { return !h.legacy || (v && v.group.trim()); });
    var custom = String((v && v.host) || '').trim().replace(/\/$/, '');
    if (custom) hosts = [{ host: custom, legacy: false }].concat(hosts.filter(function (h) { return h.host !== custom; }));
    return hosts;
  }
  function chatTextOf(j) {
    var ch = j && j.choices && j.choices[0];
    var c = ch && ch.message ? ch.message.content : (ch && ch.text);
    if (c == null && j) c = j.reply;
    if (Array.isArray(c)) {
      return c.map(function (x) { return (x && (x.text || x.content)) || ''; }).join('').replace(/\s+/g, ' ').trim();
    }
    return String(c == null ? '' : c).replace(/\s+/g, ' ').trim();
  }
  function chat(messages, opts) {
    opts = opts || {};
    if (XZ.featOn && !XZ.featOn('minimax')) return Promise.reject(errOf(TEXTS.off));
    var v = cfg();
    if (!v.on) return Promise.reject(errOf(TEXTS.off));
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    if (navigator.onLine === false) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    if (!Array.isArray(messages) || !messages.length) return Promise.reject(errOf('没有要发给主播的内容。'));
    var f = (typeof window !== 'undefined' && window.fetch) ? window.fetch : (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    var models = chatModelsOf(v), hosts = chatHostsOf(v);
    var maxTokens = Math.max(80, Math.min(1200, Math.round(Number(opts.maxTokens) || 360)));
    var temp = Number(opts.temperature);
    if (!isFinite(temp)) temp = 0.9;
    temp = Math.max(0, Math.min(1.5, temp));
    var ext = opts.signal;
    var budget = Number(opts.timeoutMs);
    budget = isFinite(budget) && budget > 0 ? Math.max(200, Math.min(120000, budget)) : 30000;
    var deadline = Date.now() + budget;
    function cancelledErr() { var e = errOf('已取消这次对话。'); e.cancelled = true; e.noRetry = true; return e; }
    function timeoutErr() { var e = errOf('等太久了，接口一直没回。'); e.net = true; e.timeout = true; e.noRetry = true; return e; }
    if (ext && ext.aborted) return Promise.reject(cancelledErr());
    function one(host, model) {
      var url = chatEndpoint(host);
      if (v.group.trim() && /^https?:\/\/api\.minimax(i)?\.chat(\/|$)/i.test(url) && !/(?:[?&])GroupId=/i.test(url)) {
        url += (url.indexOf('?') >= 0 ? '&' : '?') + 'GroupId=' + encodeURIComponent(v.group.trim());
      }
      var body = { model: model, messages: messages, temperature: temp, max_completion_tokens: maxTokens, stream: false };
      /* 2026-12-20：官方明确 MiniMax-M4 / M4-Highspeed / M3.1-Flash 不接受
         thinking:"disabled"（返回 2013 requires adaptive thinking）——昨天那句把前两个
         候选模型全打成了 400，电台因此「接了 Key 还是用不了」。官方口径：MiniMax
         系列 temperature 固定 1，思考深度走 reasoning_effort（low 最省）；只有
         DeepSeek-Flash 才能关思考，且要对象写法。 */
      if (/^MiniMax-/i.test(model)) {
        body.temperature = 1;
        body.reasoning_effort = 'low';
      } else if (/^DeepSeek-Flash/i.test(model)) {
        body.thinking = { type: 'disabled' };
      }
      var timer = null, ac = null, timedOut = false, aborted = false;
      function clean() {
        if (timer) { clearTimeout(timer); timer = null; }
        if (ext && onExt && ext.removeEventListener) { try { ext.removeEventListener('abort', onExt); } catch (e) {} }
      }
      var onExt = null;
      try {
        if (typeof AbortController === 'function') {
          ac = new AbortController();
          timer = setTimeout(function () {
            timedOut = true;
            try { ac.abort(); } catch (e) {}
          }, Math.max(50, Math.min(45000, deadline - Date.now())));
        }
      } catch (e) {}
      if (ext && ext.addEventListener && ac) {
        onExt = function () { aborted = true; try { ac.abort(); } catch (e) {} };
        try { ext.addEventListener('abort', onExt); } catch (e) {}
      }
      var o = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + v.key.trim() },
        body: JSON.stringify(body)
      };
      if (ac) o.signal = ac.signal;
      var req;
      try { req = f(url, o); } catch (err) { clean(); return Promise.reject(errOf(TEXTS.noNet, 'net')); }
      return Promise.resolve(req).then(function (res) {
        clean();
        if (aborted || (ext && ext.aborted)) throw cancelledErr();
        return res.text().then(function (txt) {
          if (aborted || (ext && ext.aborted)) throw cancelledErr();
          var j = null;
          try { j = JSON.parse(txt); } catch (e) { j = null; }
          if (!res.ok) {
            var msg = (j && ((j.error && (j.error.message || j.error)) || (j.base_resp && j.base_resp.status_msg))) || ('HTTP ' + res.status);
            var e = errOf(String(msg));
            e.status = res.status;
            /* 国内站 api.minimax.cn 与国际站 api.minimaxi.com 的 Key 不通用：
               一台 401 不代表 Key 错，继续换下一台，全试完才报 Key 问题。 */
            if (res.status === 401 || res.status === 403) { e.auth = true; e.authFail = true; e.noRetry = true; }
            else if (res.status === 400 || res.status === 404) e.tryNext = true;
            throw e;
          }
          if (!j) throw errOf('接口回来了，但没给出能用的回复。', 'noRetry');
          if (j.base_resp && j.base_resp.status_code && j.base_resp.status_code !== 0) {
            var st = String(j.base_resp.status_msg || ('错误码 ' + j.base_resp.status_code));
            var e2 = errOf(st);
            if (/auth|token|key|permission|un-author/i.test(st)) { e2.auth = true; e2.noRetry = true; }
            else if (/invalid|model|not exist|unknown|param|unsupported/i.test(st)) e2.tryNext = true;
            else e2.noRetry = true;
            throw e2;
          }
          var text = chatTextOf(j);
          /* 空正文也换下一个模型/地址：推理模型把额度耗在思考上时会出现这种“成功但没话”。 */
          if (!text) { var e4 = errOf('主播这次没说出话（接口没回正文）。'); e4.tryNext = true; throw e4; }
          return text;
        });
      }, function (e) {
        clean();
        if (aborted || (ext && ext.aborted)) throw cancelledErr();
        if (timedOut) throw timeoutErr();
        throw errOf(TEXTS.noNet, 'net');
      });
    }
    var last = null, anyAuth = false;
    function next(hi, mi) {
      if (ext && ext.aborted) return Promise.reject(cancelledErr());
      if (Date.now() >= deadline) return Promise.reject(last && last.timeout ? last : timeoutErr());
      if (hi >= hosts.length) {
        if (anyAuth) return Promise.reject(errOf(TEXTS.keyAtHost, 'noRetry'));
        return Promise.reject(last || errOf(TEXTS.allMiss, 'net'));
      }
      var host = hosts[hi].host;
      return one(host, models[mi]).catch(function (e) {
        last = e;
        /* 鉴权失败：这台不认 Key，换下一台——国内/国际站 Key 不通用。 */
        if (e && e.authFail) { anyAuth = true; return next(hi + 1, 0); }
        if (e && e.noRetry) throw e;
        if (e && e.tryNext) {
          if (mi + 1 < models.length) return next(hi, mi + 1);
          return next(hi + 1, 0);
        }
        /* 网络 / 429 / 5xx：同一台换模型没用，直接换下一台服务器。 */
        return next(hi + 1, 0);
      });
    }
    return next(0, 0);
  }

  XZ.MiniMax = {    cfg: cfg, usable: usable, set: set,
    voiceFor: voiceFor, setVoice: setVoice, voiceLabel: voiceLabel,
    emotionOf: emotionOf, emotionLabel: emotionLabel, speakable: speakable,
    speakBtnHTML: speakBtnHTML, wire: wire, stop: stop, play: play,
    openPanel: openPanel, voiceRowHTML: voiceRowHTML, wireVoiceRow: wireVoiceRow,
    check: check, liveTest: liveTest, speak: callSpeak,
    nativeTts: nativeTtsEnabled, nativeTtsAvailable: nativeTtsAvailable,
    nativeTtsCfg: ttsCfg, nativeTtsSave: saveTts,
    nativeTtsSpeak: nativeTtsSpeak, nativeTtsStop: nativeTtsStop,
    splashAvail: splashAvail, splashSpeak: splashSpeak, voicePool: voicePool,
    hosts: HOSTS, models: MODEL_PICKS,
    chat: chat, chatUsable: chatUsable, chatEndpoint: chatEndpoint,
    chatModels: CHAT_MODELS.slice(), why: why,
    _cacheGet: cacheGet, _cachePut: cachePut, _stamp: stamp
  };
})();
