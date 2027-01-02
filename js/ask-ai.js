/* ===========================================================
   序字卡 · 提问 · AI 出题（js/ask-ai.js，2026-12-05）
   ------------------------------------------------------------
   用户口径：「帮我在提问功能里加入类似星言项目的可以接入 api 随机触发联系人
   提问＋补充题库内容存入题库；可以自己设置世界观和联系人人设」。

   ⇒ 这一支只做三件事，别的都不碰：
     ① **接 API 出题**：OpenAI 兼容的 /chat/completions（DeepSeek、OpenAI、通义、
        Kimi、智谱都认这一形制；MiniMax 走它自己的 /v1/text/chatcompletion_v2，
        地址里带 minimax 自动换路径）。Key 自备、只存这台设备。
     ② **入共享题库**：出的题走 XZ.askBankAdd 进 `settings.askBank`（全站一本），
        默认只给「提问的这一位」权限，分组自动落「AI 出题」，然后照常参与反问/组卷。
     ③ **随机触发**：TA 正常回完一轮之后（view-chuanxun 的 roundDone，与
        maybeChatBack 同一个时机）按概率掷一次；中了就先让 AI 现场出 N 道，
        存进题库，再拿其中一道当场问回来。失败不吭声、不落半张卡。

   2026-12-07 增补（用户口径）：
     · 出的题先摊成可编辑的草稿（题型/题面/选项可改、不要的取消勾），
       点「存入题库」才入账，可顺手「存入并问一道」；
     · 新增三段设定：「我的记忆」（全站一份：你的生活习惯）、「TA 的生活习惯」
       （按联系人各一份）、「示例题」（按联系人各一份：用户手写这位会问的题
       当范例），都进提示词；
     · 面板给世界观/人设/记忆/示例题的写法提示，提示词要求贴人设与记忆出题；
     · 正门多一枚「打开题库」：直接开提问记录并自动摊开题库块（ask.js 的
       openHistory 认 {bank:true}）。

   2026-12-07 第二轮（用户「1 2 3 4 要可选开关 5 6 7 8 9 10 11 12 15 16 17」）：
     · 四项行为开关（默认开，老档缺字段＝开）：noTrunc 题面/选项不截断、
       keepMax 保留 AI 给的多选上限、allowSeq 允许出排序题、qaCtx 带上
       最近答过的问答（题＋你的答案，模型才能顺着追问）；
     · 温度进面板（temp 一直是死配置）、parseList 扫第一个配平的数组；
     · 出题可取消（AbortController 挂到 active 上）、显示已等秒数；
       429/5xx 退避重试一次，max_tokens 随 n 缩放，finish_reason=length
       如实报「被截断」；
     · 提示词多两段：避雷清单（avoidByCid，按联系人）与已问过的话题（topic）；
       cleanItems 做近重过滤（bigram Dice；完全相同的照旧留给 store 报重）；
     · 一次少给题时自动补足一次；预览每道多一枚「重写」；
     · AI 题带 tag，题库列表给 from=ai 一枚徽标；组卷时按 tag/题型摊开；
     · 「AI 出题」分组按天命名（AI 出题 12-07），面板里有「停用/删掉 AI 出的题」；
     · 面板折成「接口 / 设定 / 怎么问」三层，摘要行显示字数与上次出题时间。

   ⚠ 不动的既有口径：
     · 群聊不问（`XZ.isGroup` 直接 false；群体没有单独的人设）；
     · 总闸仍是权限 perm.askBack——反问关着的时候 AI 也不问；
     · 一次只挂一张（`XZ.Ask.pendingInfo`，与 maybeChatBack 同一把闸）；
     · `navigator.webdriver` 里不自动触发——几十支量具都在数聊天消息条数，
       随机插一张网络来的题卡会假红。量具要量就直呼 `XZ.AskAI.generate` /
       `XZ.AskAI.askNow`（它们不走概率闸）。
     · 不落未读/通知：题卡就是普通反问卡（kind:'ask'），照既有那条链走。

   钱与频次：`pct` 按聊天回话掷；`daily` 一天最多出几回；两次 AI 出题之间
   这一位至少隔 10 分钟（AI_GAP_MS）——接口按次计费，别让闲聊把额度刷空。

   发版：index.html / sw.js 的 ?v= 与 VER 一起 +1，SHELL 与 shell-manifest 加本文件。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  /* 一键填（地址＋模型）：照言字卡 BX_PRESETS 的整份清单搬过来（2026-12-05 用户
     「参考言字卡的 key 补全 ai 地址那些」），只是省手打，填完仍可改。
     ⚠ 这些地址大多以 /v1 或 /v4 收尾，也有 /v1beta/openai、/api/v1、/openai/v1
       这种带前缀的——endpointOf 按「有没有路径」判断，不再猜版本号；
       MiniMax 2026-12-19 起改走 OpenAI 兼容的 /v1/chat/completions（原
       chatcompletion_v2 与 MiniMax-Text-01 已下线）。 */
  var PICKS = [
    { k: 'openai', name: 'OpenAI', host: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
    { k: 'deepseek', name: 'DeepSeek', host: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    { k: 'zhipu', name: '智谱', host: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
    { k: 'qwen', name: '通义', host: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    { k: 'minimax', name: 'MiniMax', host: 'https://api.minimaxi.com/v1', model: 'MiniMax-M4' },
    { k: 'kimi', name: 'Kimi', host: 'https://api.moonshot.cn/v1', model: 'kimi-latest' },
    { k: 'siliconflow', name: '硅基流动', host: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
    { k: 'hunyuan', name: '混元', host: 'https://api.hunyuan.cloud.tencent.com/v1', model: 'hunyuan-turbos-latest' },
    { k: 'gemini', name: 'Gemini', host: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
    { k: 'grok', name: 'Grok', host: 'https://api.x.ai/v1', model: 'grok-3-mini' },
    { k: 'groq', name: 'Groq', host: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
    { k: 'openrouter', name: 'OpenRouter', host: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
    { k: 'opencodego', name: 'OpenCode Go', host: 'https://opencode.ai/inference/go/openai/v1', model: 'kimi-k3' },
    { k: 'relay', name: '中转站', host: '', model: '' }
  ];

  var AI_GAP_MS = 10 * 60 * 1000;   /* 同一位两次 AI 出题至少隔 10 分钟 */
  var AI_TIMEOUT = 45000;           /* 一次请求最多等 45 秒 */
  var AI_MAX_N = 6;                 /* 一次最多出 6 道（再多题库也会去重） */
  var AI_DEF_N = 3;
  var AI_TITLE_MAX = 60;            /* 塞给模型的「已有题面」最多几行 */

  var TEXTS = {
    off: 'AI 出题还没开启：在「提问记录 → 题型库 → AI 出题」里打开。',
    noKey: '还没填 API Key：在「提问记录 → 题型库 → AI 出题」里填，只存这台设备。',
    noHost: '还没填接口地址：点一排预设，或填 OpenAI 兼容的地址。',
    noModel: '还没填模型名：例如 deepseek-chat / gpt-4o-mini / qwen-plus。',
    noNet: '连不上接口：这台设备没网，或者网页不让请求这个地址（CORS）。',
    bad: '接口回来了，但没给出能用的题（不是 JSON 数组，或每题缺题面/选项）。',
    blocked: '群聊里不问；数据库里这一位没有「反问」权限时也不问。'
  };

  /* ---------- 配置：data.askAI 一处账 ----------
     key/host/model/pct/daily/n 是这台设备一份；世界观全站一份；
     人设按联系人各一份（personaByCid，与 MiniMax 的 voiceByCid 同一存法）。
     都不进 byCid 设置白名单——那套是按联系人的聊天行为，这里是「这台设备接不接口」。 */
  function cfg() {
    if (!XZ.data) XZ.data = {};
    if (!XZ.data.askAI || typeof XZ.data.askAI !== 'object' || Array.isArray(XZ.data.askAI)) {
      XZ.data.askAI = {};
    }
    var v = XZ.data.askAI;
    v.on = v.on === true;
    v.key = typeof v.key === 'string' ? v.key : '';
    v.host = typeof v.host === 'string' ? v.host : '';
    v.model = typeof v.model === 'string' ? v.model : '';
    /* 老控制台（api.minimax.chat）的 Key 才要 GroupId；新平台留空。 */
    v.group = typeof v.group === 'string' ? v.group : '';
    v.worldview = typeof v.worldview === 'string' ? v.worldview : '';
    /* 我的记忆（2026-12-07 用户「加记忆 里面可以写用户的生活习惯之类的」）：
       全站一份，写的是用户自己——TA 出题时贴着这些习惯问，题才不像模板。 */
    v.memory = typeof v.memory === 'string' ? v.memory : '';
    var p = Number(v.pct); v.pct = isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : 12;
    var d = Number(v.daily); v.daily = isFinite(d) ? Math.max(0, Math.min(50, Math.round(d))) : 6;
    var n = Number(v.n); v.n = isFinite(n) ? Math.max(1, Math.min(AI_MAX_N, Math.round(n))) : AI_DEF_N;
    var t = Number(v.temp); v.temp = isFinite(t) ? Math.max(0, Math.min(1.5, t)) : 0.9;
    v.ctx = v.ctx !== false;
    /* 四项行为开关（2026-12-07 第二轮）：老档没有这几格，一律当开——
       它们是「更好的默认」，想回到老口径的用户自己拨掉。 */
    v.noTrunc = v.noTrunc !== false;    /* 题面/选项不截断 */
    v.keepMax = v.keepMax !== false;    /* 保留 AI 给的多选上限 */
    v.allowSeq = v.allowSeq !== false;  /* 允许出排序题 */
    v.qaCtx = v.qaCtx !== false;        /* 带上最近答过的问答 */
    if (!v.personaByCid || typeof v.personaByCid !== 'object' || Array.isArray(v.personaByCid)) v.personaByCid = {};
    /* 生活习惯（2026-12-07 用户「写我或联系人的生活习惯」）：TA 的按联系人各一份
       （habitByCid）；我的是全站一份（v.memory）。 */
    if (!v.habitByCid || typeof v.habitByCid !== 'object' || Array.isArray(v.habitByCid)) v.habitByCid = {};
    /* 示例题（2026-12-07 用户「用户自己写问题举例…给AI举例」）：按联系人各一份，
       学用户手写的口气与题材，但不照抄原文。 */
    if (!v.exByCid || typeof v.exByCid !== 'object' || Array.isArray(v.exByCid)) v.exByCid = {};
    /* 避雷清单（2026-12-07 第二轮）：按联系人各一份，「这类事别问」的负面清单。 */
    if (!v.avoidByCid || typeof v.avoidByCid !== 'object' || Array.isArray(v.avoidByCid)) v.avoidByCid = {};
    if (!v.atByCid || typeof v.atByCid !== 'object' || Array.isArray(v.atByCid)) v.atByCid = {};
    if (!v.day || typeof v.day !== 'object' || Array.isArray(v.day)) v.day = { k: '', n: 0 };
    /* AI 问卷（2026-12-09 用户「根据聊天内容生成问卷存入题库 / 随机概率触发 /
       用户自选范围」）：取材范围、题数区间、生成概率、一天上限，以及
       「生成后让 TA 问我」的概率（0＝只存题库）。老档没有这几格，一次补上。 */
    var svyR = String(v.svyRange || '7d');
    v.svyRange = /^(30|100|day|3d|7d|all)$/.test(svyR) ? svyR : '7d';
    var mn = Number(v.svyNMin), mx = Number(v.svyNMax);
    v.svyNMin = isFinite(mn) ? Math.max(2, Math.min(AI_MAX_N, Math.round(mn))) : 2;
    v.svyNMax = isFinite(mx) ? Math.max(2, Math.min(AI_MAX_N, Math.round(mx))) : 4;
    if (v.svyNMax < v.svyNMin) v.svyNMax = v.svyNMin;
    var sp = Number(v.svyPct);
    v.svyPct = isFinite(sp) ? Math.max(0, Math.min(100, Math.round(sp))) : 5;
    var sd = Number(v.svyDaily);
    v.svyDaily = isFinite(sd) ? Math.max(0, Math.min(20, Math.round(sd))) : 3;
    var ss = Number(v.svySendPct);
    v.svySendPct = isFinite(ss) ? Math.max(0, Math.min(100, Math.round(ss))) : 0;
    if (!v.svyAtByCid || typeof v.svyAtByCid !== 'object' || Array.isArray(v.svyAtByCid)) v.svyAtByCid = {};
    if (!v.svyDay || typeof v.svyDay !== 'object' || Array.isArray(v.svyDay)) v.svyDay = { k: '', n: 0 };
    return v;
  }
  function set(patch) {
    var v = cfg();
    Object.keys(patch || {}).forEach(function (k) { v[k] = patch[k]; });
    /* 电台主播与 AI 出题共用世界观/人设：这里改动或清空时一并镜像到 data.minimax 备份，
       避免电台在主动清空后又把旧备份读回来。 */
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'worldview') && XZ.data) {
      if (!XZ.data.minimax || typeof XZ.data.minimax !== 'object' || Array.isArray(XZ.data.minimax)) XZ.data.minimax = {};
      XZ.data.minimax.hostWorldview = String(patch.worldview == null ? '' : patch.worldview);
    }
    XZ.touch();
    return cfg();
  }
  function usable() {
    if (XZ.featOn && !XZ.featOn('askai')) return false;
    var v = cfg();
    return !!(v.on && v.key.trim() && v.host.trim() && v.model.trim());
  }
  function personaOf(cid) {
    var v = cfg();
    return String(v.personaByCid[cid || XZ.contactId()] || '');
  }
  function setPersona(cid, text) {
    var v = cfg();
    cid = cid || XZ.contactId();
    var s = String(text == null ? '' : text).slice(0, 600);
    if (s.trim()) v.personaByCid[cid] = s; else delete v.personaByCid[cid];
    /* 镜像到 radio 主播备份（与世界观同一口径，清空也会同步删）。 */
    if (XZ.data) {
      if (!XZ.data.minimax || typeof XZ.data.minimax !== 'object' || Array.isArray(XZ.data.minimax)) XZ.data.minimax = {};
      if (!XZ.data.minimax.hostPersonaByCid || typeof XZ.data.minimax.hostPersonaByCid !== 'object' || Array.isArray(XZ.data.minimax.hostPersonaByCid)) XZ.data.minimax.hostPersonaByCid = {};
      if (s.trim()) XZ.data.minimax.hostPersonaByCid[cid] = s; else delete XZ.data.minimax.hostPersonaByCid[cid];
    }
    XZ.touch();
    return s;
  }
  /* 示例题：与 personaOf/setPersona 同一套存法（exByCid），只是存的是题面范例。 */
  function exampleOf(cid) {
    var v = cfg();
    return String(v.exByCid[cid || XZ.contactId()] || '');
  }
  function setExample(cid, text) {
    var v = cfg();
    cid = cid || XZ.contactId();
    var s = String(text == null ? '' : text).slice(0, 1200);
    if (s.trim()) v.exByCid[cid] = s; else delete v.exByCid[cid];
    XZ.touch();
    return s;
  }
  /* TA 的生活习惯：同一套存法（habitByCid）。 */
  function habitOf(cid) {
    var v = cfg();
    return String(v.habitByCid[cid || XZ.contactId()] || '');
  }
  function setHabit(cid, text) {
    var v = cfg();
    cid = cid || XZ.contactId();
    var s = String(text == null ? '' : text).slice(0, 1200);
    if (s.trim()) v.habitByCid[cid] = s; else delete v.habitByCid[cid];
    XZ.touch();
    return s;
  }
  /* 避雷（2026-12-07 第二轮）：这一位别问什么。与 habit 同一套存法。 */
  function avoidOf(cid) {
    var v = cfg();
    return String(v.avoidByCid[cid || XZ.contactId()] || '');
  }
  function setAvoid(cid, text) {
    var v = cfg();
    cid = cid || XZ.contactId();
    var s = String(text == null ? '' : text).slice(0, 1200);
    if (s.trim()) v.avoidByCid[cid] = s; else delete v.avoidByCid[cid];
    XZ.touch();
    return s;
  }
  /* cleanOne/cleanItems 的开关快照：量具与「重写」也走同一份口径。 */
  function cleanOpt() {
    var v = cfg();
    return { noTrunc: v.noTrunc, keepMax: v.keepMax, allowSeq: v.allowSeq };
  }

  /* ---------- 频率账 ---------- */
  function dayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function dayCount() {
    var v = cfg();
    return v.day && v.day.k === dayKey() ? (Number(v.day.n) || 0) : 0;
  }
  function bumpDay() {
    var v = cfg();
    if (!v.day || v.day.k !== dayKey()) v.day = { k: dayKey(), n: 0 };
    v.day.n = (Number(v.day.n) || 0) + 1;
    XZ.touch();
  }
  /* AI 问卷的频率账：与单题那本分开放（两件事各有概率与上限，互不占额度）。 */
  function svyDayCount() {
    var v = cfg();
    return v.svyDay && v.svyDay.k === dayKey() ? (Number(v.svyDay.n) || 0) : 0;
  }
  function bumpSvyDay() {
    var v = cfg();
    if (!v.svyDay || v.svyDay.k !== dayKey()) v.svyDay = { k: dayKey(), n: 0 };
    v.svyDay.n = (Number(v.svyDay.n) || 0) + 1;
    XZ.touch();
  }
  function svyLastAt(cid) {
    var v = cfg();
    return Number(v.svyAtByCid[cid || XZ.contactId()]) || 0;
  }
  function svyGapOk(cid) {
    var last = svyLastAt(cid);
    return !last || Date.now() - last >= AI_GAP_MS;
  }
  function lastAt(cid) {
    var v = cfg();
    return Number(v.atByCid[cid || XZ.contactId()]) || 0;
  }
  function gapOk(cid) {
    var last = lastAt(cid);
    return !last || Date.now() - last >= AI_GAP_MS;
  }
  /* 「上次：x 分钟前」用（2026-12-07 第二轮）：只有面板摘要读它。 */
  function agoText(ms) {
    var d = Math.max(0, Date.now() - (Number(ms) || 0));
    var m = Math.floor(d / 60000);
    if (m < 1) return '刚刚';
    if (m < 60) return m + ' 分钟前';
    var h = Math.floor(m / 60);
    if (h < 24) return h + ' 小时前';
    return Math.floor(h / 24) + ' 天前';
  }
  /* 正在跑的那一发（取消用）：request 把 AbortController 挂到它上面。 */
  var active = null;
  function cancel() {
    if (!active) return false;
    active.cancel = true;
    try { if (active.ac) active.ac.abort(); } catch (e) {}
    return true;
  }

  /* ---------- 接口地址与请求 ----------
     用户填的可以是 base（自动补 /chat/completions），也可以直接是完整地址——
     认「已经带 chat/completions 或 chatcompletion」的不再拼。 */
  function endpointOf(host) {
    var h = String(host || '').trim().replace(/\/+$/, '');
    if (!h) return '';
    if (/\/chatcompletion/i.test(h) || /\/chat\/completions$/i.test(h)) return h;
    /* 已经有路径（/v1、/v4、/v1beta/openai、/api/v1、/openai/v1 …）就只补
       /chat/completions；只有一个域名才补 /v1/chat/completions。
       别按「结尾是不是 /v数字」猜：Gemini、OpenRouter、Groq 的地址都会猜错。 */
    var rest = h.replace(/^https?:\/\//i, '');
    return rest.indexOf('/') >= 0 ? h + '/chat/completions' : h + '/v1/chat/completions';
  }
  function errOf(msg, flag) { var e = new Error(msg); if (flag) e[flag] = true; return e; }
  function why(e) {
    var m = String((e && e.message) || e || '');
    var low = m.toLowerCase();
    if ((e && e.auth) || /invalid.*(key|token)|unauthor|401|403|authentication|incorrect api key/i.test(low)) {
      return m + '（API Key 不对，或这个 Key 没有这个模型的权限）';
    }
    if (/insufficient|balance|quota|rate limit|429|limit exceeded/i.test(low)) {
      return m + '（额度不够或被限流了，去服务商控制台看看）';
    }
    if (/cors|access-control|failed to fetch|network|timeout|aborted|offline/i.test(low) || (e && e.net)) return TEXTS.noNet;
    return m || TEXTS.bad;
  }

  /* ---------- 读取模型（2026-12-05 用户「无法直接拉取模型」） ----------
     与合成接口同一套地址规则：把 /chat/completions 或 MiniMax 的 chatcompletion_v2
     去掉，再接 /models。OpenAI 兼容各家都认；个别家（MiniMax 原生文本接口）
     不给清单，就照实说「手填」。
     ⚠ 不传 key 时先报 noKey：有的家 /models 不鉴权，不挡的话会拿回一份空表、
       让人以为「这家没有模型」。 */
  function modelsUrlOf(host) {
    var h = String(host || '').trim().replace(/\/+$/, '');
    if (!h) return '';
    h = h.replace(/\/(text\/chatcompletion_v2|chat\/completions)$/i, '');
    var rest = h.replace(/^https?:\/\//i, '');
    return rest.indexOf('/') >= 0 ? h + '/models' : h + '/v1/models';
  }
  function pullModels() {
    var v = cfg();
    var url = modelsUrlOf(v.host);
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    if (!url) return Promise.reject(errOf(TEXTS.noHost));
    if (navigator.onLine === false) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    var f = (typeof window !== 'undefined' && window.fetch) ? window.fetch : (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    return f(url, { method: 'GET', headers: { Authorization: 'Bearer ' + v.key.trim() } }).then(function (res) {
      return res.text().then(function (txt) {
        var j = null;
        try { j = JSON.parse(txt); } catch (e) { j = null; }
        if (!res.ok) {
          var e2 = errOf('HTTP ' + res.status + (j && j.error && j.error.message ? '：' + j.error.message : ''));
          if (res.status === 401 || res.status === 403) e2.auth = true;
          throw e2;
        }
        if (!j) throw errOf(TEXTS.bad);
        var arr = Array.isArray(j) ? j
          : Array.isArray(j.data) ? j.data
            : Array.isArray(j.models) ? j.models : [];
        var ids = [], seen = {};
        arr.forEach(function (x) {
          var id = typeof x === 'string' ? x : (x && (x.id || x.model || x.name));
          id = String(id == null ? '' : id).trim();
          if (id && !seen[id]) { seen[id] = 1; ids.push(id); }
        });
        return ids.slice(0, 80);
      });
    }, function () { throw errOf(TEXTS.noNet, 'net'); });
  }

  /* 一发生成请求。meta 可选：调用方（generate/rewrite）把「取消」与
     「被长度截断」两件事挂在它上面——取消时 abort 当前 AbortController，
     截断时置 meta.truncated，让上层报一句人话而不是「不是 JSON」。 */
  function request(messages, maxTokens, meta) {
    var v = cfg();
    var url = endpointOf(v.host);
    /* 老 Key（api.minimax.chat / api.minimaxi.chat）要靠 GroupId 认账户；
       新平台与其它家都不带（带了反而可能被判参数错），只在老域名上追加。 */
    if (v.group.trim() && /^https?:\/\/api\.minimax(i)?\.chat(\/|$)/i.test(url) &&
        !/(?:[?&])GroupId=/i.test(url)) {
      url += (url.indexOf('?') >= 0 ? '&' : '?') + 'GroupId=' + encodeURIComponent(v.group.trim());
    }
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    if (!url) return Promise.reject(errOf(TEXTS.noHost));
    if (!v.model.trim()) return Promise.reject(errOf(TEXTS.noModel));
    if (navigator.onLine === false) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    var body = {
      model: v.model.trim(),
      messages: messages,
      temperature: v.temp,
      max_tokens: maxTokens || 1400,
      stream: false
    };
    /* ⚠ 用 window.fetch 现取、不在模块顶层捕获：量具与测试要能替换它。 */
    var f = (typeof window !== 'undefined' && window.fetch) ? window.fetch : (typeof fetch === 'function' ? fetch : null);
    if (!f) return Promise.reject(errOf(TEXTS.noNet, 'net'));
    var attempt = 0;
    function once() {
      var timer = null, ac = null, timedOut = false;
      try {
        if (typeof AbortController === 'function') {
          ac = new AbortController();
          if (meta) meta.ac = ac;
          timer = setTimeout(function () { timedOut = true; try { ac.abort(); } catch (e) {} }, AI_TIMEOUT);
        }
      } catch (e) {}
      var opt = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + v.key.trim() },
        body: JSON.stringify(body)
      };
      if (ac) opt.signal = ac.signal;
      return f(url, opt).then(function (res) {
        if (timer) { clearTimeout(timer); timer = null; }
        return res.text().then(function (txt) {
          var j = null;
          try { j = JSON.parse(txt); } catch (e) { j = null; }
          if (!res.ok) {
            var msg = (j && ((j.error && (j.error.message || j.error)) || (j.base_resp && j.base_resp.status_msg))) || ('HTTP ' + res.status);
            var e2 = errOf(String(msg));
            e2.status = res.status;
            if (res.status === 401 || res.status === 403) { e2.auth = true; e2.noRetry = true; }
            throw e2;
          }
          if (!j) throw errOf(TEXTS.bad);
          /* MiniMax 老包式回话：base_resp.status_code 非 0 才是错，choices 照旧在。 */
          if (j.base_resp && j.base_resp.status_code && j.base_resp.status_code !== 0) {
            var e3 = errOf(String(j.base_resp.status_msg || ('错误码 ' + j.base_resp.status_code)));
            e3.auth = /auth|token|key|permission/i.test(String(j.base_resp.status_msg || ''));
            throw e3;
          }
          /* finish_reason=length：题多/题长时 max_tokens 被顶满，JSON 常被切在半句。
             如实记在 meta 上，由 generate 报「被截断」而不是「没给出能用的题」。 */
          if (meta) {
            var ch0 = j.choices && j.choices[0];
            meta.truncated = !!(ch0 && ch0.finish_reason === 'length');
          }
          return contentOf(j);
        });
      }, function (e) {
        if (timer) { clearTimeout(timer); timer = null; }
        if (meta && meta.cancel) { var ce = errOf('已取消这次出题。'); ce.cancelled = true; throw ce; }
        if (timedOut) {
          var te = errOf('等太久了（45 秒），接口一直没回。');
          te.net = true; te.timeout = true; throw te;
        }
        throw errOf(TEXTS.noNet, 'net');
      });
    }
    /* 429/5xx 与断网退避 1.2 秒重试一次（接口按次计费，只重试一次，不连环打）。
       超时与主动取消不重试。 */
    function run() {
      attempt++;
      return once().then(null, function (e) {
        var canRetry = !(meta && meta.cancel) && !(e && (e.timeout || e.cancelled)) &&
          (e && ((e.status === 429) || (e.status >= 500 && e.status <= 599) ||
            (e.net && navigator.onLine !== false)));
        if (!canRetry || attempt >= 2) throw e;
        return new Promise(function (go) { setTimeout(go, 1200); }).then(run);
      });
    }
    return run();
  }
  function contentOf(j) {
    var ch = j && j.choices && j.choices[0];
    var c = ch && (ch.message ? ch.message.content : ch.text);
    if (Array.isArray(c)) {
      return c.map(function (x) { return (x && (x.text || x.content)) || ''; }).join('');
    }
    return String(c == null ? '' : c);
  }
  /* 模型很爱把 JSON 包在 ```json 里，或在前后说一句「好的，这是题目[1]：」。
     2026-12-07 第二轮：从第一个 [ 起扫「配平的」括号（引号里的 [ ] 不算），
     只解析真正闭合的那一段——前后带方括号说明时旧写法（first '[' + last ']'）
     会把说明一起切进去、整批判坏。 */
  function balancedEnd(s, start) {
    var depth = 0, inStr = false, esc = false, quote = '';
    for (var i = start; i < s.length; i++) {
      var c = s.charAt(i);
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (c === '\\') { esc = true; continue; }
        if (c === quote) inStr = false;
        continue;
      }
      if (c === '"' || c === "'") { inStr = true; quote = c; continue; }
      if (c === '[') depth++;
      else if (c === ']') { depth--; if (!depth) return i; }
    }
    return -1;
  }
  function parseList(text) {
    var s = String(text || '');
    var first = null;
    var start = s.indexOf('[');
    while (start >= 0) {
      var end = balancedEnd(s, start);
      if (end > start) {
        var raw = s.slice(start, end + 1);
        var arr = null;
        try { arr = JSON.parse(raw); } catch (e) { arr = null; }
        if (Array.isArray(arr) && arr.length) {
          /* 前后说明里常带「题目[1]」这种方括号：`[1]` 也是合法数组，
             但不能当题目。优先挑「里面至少有一个对象」的那一段。 */
          var hasObj = arr.some(function (x) { return x && typeof x === 'object' && !Array.isArray(x); });
          if (hasObj) return arr;
          if (!first) first = arr;
        }
      }
      start = s.indexOf('[', start + 1);
    }
    if (first) return first;
    /* 兜底：去掉代码块围栏后整段再试一次（模型把数组拆成几段时会走到这里）。 */
    var clean = s.replace(/```(?:json)?/gi, '').trim();
    if (clean !== s) {
      try { var a2 = JSON.parse(clean); if (Array.isArray(a2)) return a2; } catch (e) {}
    }
    return null;
  }

  /* ---------- 题面清洗 ----------
     与 ask.js 的 bankNormItem 同一套底线，但这里先洗一遍：
     模型会给出 5 个选项、把「A.」写进选项、题面里带「问题：」。
     2026-12-07 第二轮的四项开关都在这里生效（opt 由 cleanOpt() 现取）：
       noTrunc  关掉＝题面 100 字、选项 60 字（老口径）；
       keepMax  关掉＝多选上限写死 2（老口径）；
       allowSeq 关掉＝排序题按选择题收，不出 seq。 */
  function cleanOne(raw, opt) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var o = opt || {};
    var noTrunc = o.noTrunc === true;
    var allowSeq = o.allowSeq === true;
    var type = String(raw.type || '').toLowerCase();
    /* 模型有时写 score / rating / satisfaction：都当评分题。 */
    if (type === 'score' || type === 'rating' || type === 'satisfaction') type = 'sat';
    if (type === 'seq' && !allowSeq) type = '';
    if (type !== 'choice' && type !== 'multi' && type !== 'text' && type !== 'sat' && type !== 'seq') {
      type = raw.opts && raw.opts.length ? 'choice' : 'text';
    }
    var text = String(raw.text || raw.q || raw.question || '').replace(/\s+/g, ' ').trim()
      .replace(/^(问题|题目|问)\s*[:：]\s*/, '');
    if (!noTrunc) text = text.slice(0, 100);
    if (text.length < 4) return null;
    var opts = [];
    if (type !== 'text' && type !== 'sat') {
      opts = (Array.isArray(raw.opts) ? raw.opts : (Array.isArray(raw.options) ? raw.options : []))
        .map(function (x) {
          var one = String(x == null ? '' : x).replace(/\s+/g, ' ').trim()
            .replace(/^[A-Da-d][.、)]\s*/, '');
          return noTrunc ? one : one.slice(0, 60);
        })
        .filter(Boolean);
      var seen = {};
      opts = opts.filter(function (s) { if (seen[s]) return false; seen[s] = 1; return true; });
      if (opts.length < 2) return null;
      if (opts.length > 4) opts = opts.slice(0, 4);
    }
    var max = 2;
    if (type === 'multi') {
      max = o.keepMax === true
        ? Math.max(2, Math.min(Number(raw.max) || 2, 4, opts.length))
        : 2;
    }
    var topic = String(raw.topic || raw.tag || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    return {
      type: type, text: text,
      opts: (type === 'text' || type === 'sat') ? [] : opts,
      max: type === 'multi' ? max : null,
      topic: topic
    };
  }
  /* 近重判定（2026-12-07 第二轮）：中文按二元组算 Dice 相似度。
     完全相同的题照旧「放进来」——交给 store 报「已在库里」，
     用户看到的是「重 4 道」而不是整批消失；只有「换个说法」的近重
     在这里悄悄不放进来（题库里不再越攒越像）。 */
  function bigrams(s) {
    s = String(s || '').toLowerCase()
      .replace(/[\s\u3000]+/g, '')
      .replace(/[，。！？、；：""''（）()【】\[\]…—·「」《》<>,.!?;:'"]/g, '');
    var seen = {}, out = [];
    for (var i = 0; i < s.length - 1; i++) {
      var g = s.slice(i, i + 2);
      if (!seen[g]) { seen[g] = 1; out.push(g); }
    }
    return out;
  }
  function dice(a, b) {
    if (!a.length || !b.length) return 0;
    var m = {}, hit = 0;
    a.forEach(function (g) { m[g] = (m[g] || 0) + 1; });
    b.forEach(function (g) { if (m[g]) { m[g]--; hit++; } });
    return 2 * hit / (a.length + b.length);
  }
  function cleanItems(list, opt, existing) {
    var out = [], seen = {}, exExact = {}, exGrams = [], outGrams = [];
    (Array.isArray(existing) ? existing : []).forEach(function (t) {
      var s = String(t || '').trim();
      if (!s) return;
      exExact[s.toLowerCase()] = 1;
      var g = bigrams(s);
      if (g.length >= 4) exGrams.push(g);
    });
    (Array.isArray(list) ? list : []).forEach(function (x) {
      var it = cleanOne(x, opt);
      if (!it) return;
      var key = it.text.toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      var g = bigrams(it.text);
      /* 与库里某道只是换了个说法：不放进这一批（完全相同的不算，留给 store 报重）。 */
      if (!exExact[key] && g.length >= 4) {
        var near = false;
        for (var i = 0; i < exGrams.length; i++) {
          if (dice(g, exGrams[i]) >= 0.8) { near = true; break; }
        }
        if (near) return;
      }
      /* 同一批里两道题太像：只留先出现的那一道。 */
      if (g.length >= 4) {
        for (var j = 0; j < outGrams.length; j++) {
          if (dice(g, outGrams[j]) >= 0.8) return;
        }
        outGrams.push(g);
      }
      out.push(it);
    });
    return out;
  }

  /* ---------- 取材范围（2026-12-09） ----------
     用户口径「用户自选范围 / 随机概率触发根据某范围生成问卷」：范围指**聊天内容的
     一段**——最近多少条、今天、最近几天、还是全部。问卷从这里找话题，不把整本
     聊天塞给模型（一行截 60 字、总量封顶），免得钱都花在搬运行上。 */
  var RANGES = {
    '30':  { label: '最近 30 条',  kind: 'count', n: 30 },
    '100': { label: '最近 100 条', kind: 'count', n: 100 },
    'day': { label: '今天',        kind: 'days',  n: 1 },
    '3d':  { label: '最近 3 天',   kind: 'days',  n: 3 },
    '7d':  { label: '最近 7 天',   kind: 'days',  n: 7 },
    'all': { label: '全部聊天',    kind: 'all',   n: 0 }
  };
  function rangeKeyOf(key) { return RANGES[String(key || '')] ? String(key) : '7d'; }
  function rangeLabel(key) { return RANGES[rangeKeyOf(key)].label; }
  /* 返回 { key, label, lines }：lines 里按天插【M-D】，说话人照聊天页的「我 / 名字」。
     ⚠ 只读现成的那本（别调 XZ.chat：问语境不该顺手新建会话）；
       「全部聊天」也不是整本——请求体封顶 4500 字 / 90 行。 */
  function rangeChat(cid, key) {
    cid = cid || XZ.contactId();
    var kk = rangeKeyOf(key);
    var r = RANGES[kk];
    var book = XZ.data && XZ.data.chats && XZ.data.chats[cid];
    var ms = (book && book.msgs) || [];
    var cut = 0;
    if (r.kind === 'days') {
      var d0 = new Date();
      d0.setHours(0, 0, 0, 0);
      cut = d0.getTime() - (r.n - 1) * 86400000;
    }
    var limit = r.kind === 'count' ? r.n : (r.kind === 'all' ? 120 : 200);
    var picked = [];
    for (var i = ms.length - 1; i >= 0 && picked.length < limit; i--) {
      var m = ms[i];
      if (!m || !m.t) continue;
      if (r.kind === 'days' && m.t < cut) break;
      if (m.kind === 'survey') continue;   /* 卷卡正文是摘要，不是话题 */
      if (m.from !== 'ta' && m.from !== 'me') continue;
      if (!String(m.text || '').trim()) continue;
      picked.unshift(m);
    }
    var out = [], lastDay = '', chars = 0;
    picked.forEach(function (m) {
      var d = new Date(m.t);
      var day = (d.getMonth() + 1) + '-' + d.getDate();
      if (day !== lastDay) {
        if (chars >= 4500 || out.length >= 90) return;
        out.push('【' + day + '】');
        lastDay = day;
        chars += day.length + 2;
      }
      if (chars >= 4500 || out.length >= 90) return;
      var who = m.from === 'ta' ? (XZ.contactName(cid) || 'TA') : '我';
      var t = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      var line = who + '：' + t;
      out.push(line);
      chars += line.length;
      if (m.kind === 'ask' && m.ask && m.ask.status === 'answered' && XZ.Ask && XZ.Ask.ansText) {
        var a = String(XZ.Ask.ansText(m) || '').replace(/\s+/g, ' ').trim();
        if (a && !/等你回答|还没答/.test(a) && chars < 4400) {
          var al = '（我当时答：' + a.slice(0, 50) + '）';
          out.push(al);
          chars += al.length;
        }
      }
    });
    return { key: kk, label: r.label, lines: out };
  }

  /* ---------- 提示词 ----------
     世界观全站一份；人设/习惯/避雷/示例按联系人；已有题面只塞前 60 道
     （每行 30 字）——塞整本是给模型送钱，也让它更容易机械照抄。 */
  function recentChat(cid, max) {
    /* ⚠ 别调 XZ.chat(cid)：那口会顺手给没有会话的联系人新建一本。
       这里只读现成的那本（问语境，不是造会话）。 */
    var book = XZ.data && XZ.data.chats && XZ.data.chats[cid];
    var ms = (book && book.msgs) || [];
    var out = [];
    for (var i = ms.length - 1; i >= 0 && out.length < max; i--) {
      var m = ms[i];
      if (!m || !m.text) continue;
      if (m.kind && m.kind !== 'cardRetracted') continue;
      var who = m.from === 'ta' ? (XZ.contactName(cid) || 'TA') : '我';
      var t = String(m.text).replace(/\s+/g, ' ').slice(0, 50);
      if (t) out.unshift(who + '：' + t);
    }
    return out;
  }
  /* 最近答过的问答（2026-12-07 第二轮）：题面在 m.text，答案在 m.ask
     （myText/pickIdx/picksIdx/order），而 recentChat 会跳过所有带 kind 的消息。
     不补这一段，模型只能看见闲聊、看不见「你上次怎么答的」，没法顺着追问。
     用 ask.js 的 ansText 出人话；没答完的跳过。 */
  function recentQA(cid, max) {
    var book = XZ.data && XZ.data.chats && XZ.data.chats[cid];
    var ms = (book && book.msgs) || [];
    var out = [];
    for (var i = ms.length - 1; i >= 0 && out.length < max; i--) {
      var m = ms[i];
      if (!m || m.kind !== 'ask' || !m.ask || !m.text) continue;
      if (m.ask.status !== 'answered') continue;
      if (m.ask.noAns) continue;
      /* 拒答（2027-01-02）：TA 拒答 / 我拒答的题不是 Q&A，别喂给 AI 当答过的题。 */
      if (m.ask.refused || m.ask.myRefused) continue;
      var ans = XZ.Ask && XZ.Ask.ansText ? String(XZ.Ask.ansText(m) || '') : '';
      ans = ans.replace(/\s+/g, ' ').trim();
      if (!ans || /等你回答|还没答/.test(ans)) continue;
      out.unshift('问：' + String(m.text).replace(/\s+/g, ' ').slice(0, 60) + '｜' + ans.slice(0, 60));
    }
    return out;
  }
  function topicList(cid) {
    var out = [], seen = {};
    if (!XZ.askBank) return out;
    (XZ.askBank(cid).items || []).forEach(function (it) {
      var t = String(it.tag || '').replace(/\s+/g, ' ').trim();
      if (!t || seen[t] || out.length >= 30) return;
      seen[t] = 1; out.push(t);
    });
    return out;
  }
  /* 世界观 / 人设 / 双方习惯 / 避雷 / 示例题 / 已问话题 / 最近问答——单题与问卷共用。
     返回 { name, me, titles, avoid, ex, block }；block 就是提示词里那一段（含结尾换行）。
     两边只在「【要求】」那一段分叉，贴人设的写法只维护这一处。 */
  function identityBlock(cid) {
    var v = cfg();
    var name = XZ.contactName(cid) || '联系人';
    var me = (XZ.meName ? XZ.meName(cid) : '') || '我';
    var persona = personaOf(cid).trim();
    var ex = exampleOf(cid).trim();
    var habit = habitOf(cid).trim();
    var avoid = avoidOf(cid).trim();
    var world = v.worldview.trim();
    var titles = [];
    if (XZ.askBank) {
      (XZ.askBank(cid).items || []).forEach(function (it) {
        if (titles.length >= AI_TITLE_MAX) return;
        var t = String(it.text || '').replace(/\s+/g, ' ').slice(0, 30);
        if (t) titles.push('- ' + t);
      });
    }
    var topics = topicList(cid);
    var qa = v.qaCtx ? recentQA(cid, 4) : [];
    var block = '【世界观】' + (world || '未设定：按普通人日常生活的现实世界来写。') + '\n' +
      '【' + name + ' 的人设】' + (persona || '未设定：按一个熟悉用户、说话自然的普通朋友来写。') + '\n' +
      '【' + name + ' 的生活习惯】' + (habit || '未记录：按普通人的日常习惯出题。') + '\n' +
      '【用户的记忆/生活习惯】' + (v.memory.trim() || '未记录：按普通人的日常习惯出题。') + '\n' +
      (avoid ? '【不要问】下面是用户明确不希望被问到的事，一句都别碰：\n' +
        avoid.split(/\n+/).slice(0, 12).map(function (s) { return '- ' + s.replace(/\s+/g, ' ').slice(0, 60); }).join('\n') + '\n'
      : '') +
      (ex ? '【示例题（用户手写，学这个口气与题材）】\n' +
        ex.split(/\n+/).slice(0, 8).map(function (s) { return '- ' + s.replace(/\s+/g, ' ').slice(0, 60); }).join('\n') + '\n'
      : '') +
      (topics.length ? '【已经问过的话题（换个话题，别再围着这些转）】' + topics.join('、') + '\n' : '') +
      (qa.length ? '【最近答过的（有可追的点就顺着问，别原句照搬）】\n' + qa.join('\n') + '\n' : '');
    return { name: name, me: me, titles: titles, avoid: avoid, ex: ex, block: block };
  }
  /* opts：{ skip: [本次已出的题面], rewrite: {type,text,opts} } ——
     skip 只给「自动补足」用；rewrite 只给预览里那枚「重写」用。 */
  function promptOf(cid, n, opts) {
    var v = cfg();
    var o = opts || {};
    var id = identityBlock(cid);
    var name = id.name, me = id.me, titles = id.titles, avoid = id.avoid, ex = id.ex;
    var typeList = '"choice"｜"multi"｜"text"｜"sat"' + (v.allowSeq ? '｜"seq"' : '');
    var sys = '你在为「序字卡」这款私密手账应用写东西。用户手机里有一位联系人「' + name +
      '」，用户自称「' + me + '」。现在要由 ' + name + ' 以第一人称向用户提几个问题，' +
      '像日常聊天里顺口问出来的一句，而不是问卷或面试。\n' +
      id.block +
      '【要求】\n' +
      '1. 只输出一个 JSON 数组，不要解释、不要 Markdown 代码块。\n' +
      '2. 每题一个对象：{"type":' + typeList + ',"text":"题面","opts":["选项"],"max":2,"topic":"话题"}\n' +
      '   - choice：单选，2~4 个选项；multi：多选，2~4 个选项，max 为最多可选数；text：不需要 opts；\n' +
      '     sat：评分题，答案为 1~10 分（1 欠佳 → 10 优秀），不需要 opts。题面要指向一件具体的事（例如「给今晚这顿饭打个分」），\n' +
      '     不要写成空泛的「你给几分」。\n' +
      (v.allowSeq ? '     seq：排序题，2~4 个选项；作答时把它们排出先后，不需要 max。\n' : '') +
      '   - topic 是这道题的两个字到四个字的话题标签（例如「晚饭」「加班」「周末」），用来避免重复。\n' +
      '3. 题面是 ' + name + ' 会说的话，口语、具体、有生活细节，10~45 字；' +
      '不要出现「问卷」「题目」「选项」这类词，不要用「您」。\n' +
      '4. 问的事要与人设挂钩：身份、和用户的关系、说话习惯不同，问的事就应该不同；' +
      '「生活习惯」与「用户的记忆」里有就优先贴着问（像熟人记得彼此的生活那样），但不要把原文照抄成题面。\n' +
      '5. 有「最近答过的」时，优先从里面找一个能接下去的点问（例如你上次说周末都在家，这周呢），' +
      '比随机换题更像熟人。\n' +
      (avoid ? '6. 「不要问」里列的事一律避开，也不要换个说法绕回去。\n' : '') +
      (ex ? (avoid ? '7' : '6') + '. 有示例题：照着示例的口气与题材出，别照抄示例原文。\n' : '') +
      (function () {
        var k = 6 + (avoid ? 1 : 0) + (ex ? 1 : 0);
        return k + '. 选项要具体、彼此有区别（场景/做法/偏好），不要「是/否/看情况」这类空泛项。\n' +
          (k + 1) + '. 题型混合：文字题至少一道，单选与多选尽量都有' +
          (v.allowSeq ? '，排序题偶尔出一道' : '') + '；评分题最多一道（sat：评分）。\n' +
          (k + 2) + '. 不要与下面已有的题重复或近似（换个说法也算重复）：\n' +
          (titles.length ? titles.join('\n') : '（题库还是空的）');
      })();
    var lines = recentChat(cid, 8);
    var user = (v.ctx && lines.length
      ? '最近几轮聊天（只用来对齐语气与近况，不要照抄）：\n' + lines.join('\n') + '\n\n'
      : '') +
      (o.skip && o.skip.length
        ? '这一批已经出了下面这些，不要重复或近似：\n' +
          o.skip.map(function (s) { return '- ' + String(s).replace(/\s+/g, ' ').slice(0, 50); }).join('\n') + '\n\n'
        : '') +
      (o.rewrite
        ? '【改写这一道】保持原题的题型与话题，换一个说法重写；选项也换一换，别照抄原句。\n' +
          '原题：' + String(o.rewrite.text || '').replace(/\s+/g, ' ').slice(0, 120) + '\n' +
          ((o.rewrite.opts || []).length ? '原选项：' + o.rewrite.opts.join(' / ') + '\n' : '') +
          '\n请只回 1 道，只回 JSON 数组。'
        : '请出 ' + n + ' 道，只回 JSON 数组。');
    return [
      { role: 'system', content: sys },
      { role: 'user', content: user }
    ];
  }
  /* 问卷提示词（2026-12-09）：同一套设定，额外要求「同一话题、有递进」，
     并把用户选的那段聊天塞进用户段。opt：{ range, hint, skip }。 */
  function promptOfSurvey(cid, want, opt) {
    var v = cfg();
    var o = opt || {};
    var id = identityBlock(cid);
    var name = id.name, me = id.me, titles = id.titles, avoid = id.avoid, ex = id.ex;
    var rg = rangeChat(cid, o.range || v.svyRange);
    var typeList = '"choice"｜"multi"｜"text"｜"sat"' + (v.allowSeq ? '｜"seq"' : '');
    var sys = '你在为「序字卡」这款私密手账应用写东西。用户手机里有一位联系人「' + name +
      '」，用户自称「' + me + '」。现在要由 ' + name + ' 以第一人称向用户提一份问卷里的 ' +
      want + ' 个问题，像熟人找了个由头一口气问几句，而不是问卷或面试。\n' +
      id.block +
      '【要求】\n' +
      '1. 只输出一个 JSON 数组，不要解释、不要 Markdown 代码块。\n' +
      '2. 一共 ' + want + ' 道题，必须是同一份问卷：围着同一个话题或同一段近况，' +
      '按「先问发生了什么 → 再问感受 → 最后问打算」递进，不要让每道题各问一件事。\n' +
      '3. 每题一个对象：{"type":' + typeList + ',"text":"题面","opts":["选项"],"max":2,"topic":"话题"}\n' +
      '   - choice：单选，2~4 个选项；multi：多选，2~4 个选项，max 为最多可选数；text：不需要 opts；\n' +
      '     sat：评分题，答案为 1~10 分（1 欠佳 → 10 优秀），不需要 opts。题面要指向一件具体的事（例如「给今晚这顿饭打个分」），\n' +
      '     不要写成空泛的「你给几分」。\n' +
      (v.allowSeq ? '     seq：排序题，2~4 个选项；作答时把它们排出先后，不需要 max。\n' : '') +
      '   - topic 是这道题的两个字到四个字的话题标签；同一份卷尽量用同一个词。\n' +
      '4. 题面是 ' + name + ' 会说的话，口语、具体、有生活细节，10~45 字；' +
      '不要出现「问卷」「题目」「选项」这类词，不要用「您」。\n' +
      '5. 问的事要贴人设与「最近聊到的」：优先从下面这段聊天里挑还热着的事，但不要把原句照抄成题面。\n' +
      (avoid ? '6. 「不要问」里列的事一律避开，也不要换个说法绕回去。\n' : '') +
      (ex ? (avoid ? '7' : '6') + '. 有示例题：照着示例的口气与题材出，别照抄示例原文。\n' : '') +
      (function () {
        var k = 6 + (avoid ? 1 : 0) + (ex ? 1 : 0);
        return k + '. 题型混合：文字题最多一道；单选与多选尽量都有' +
          (v.allowSeq ? '，排序题最多一道' : '') + '；评分题最多一道（sat：评分）。\n' +
          (k + 1) + '. 选项要具体、彼此有区别（场景/做法/偏好），不要「是/否/看情况」这类空泛项。\n' +
          (k + 2) + '. 不要与下面已有的题重复或近似（换个说法也算重复）：\n' +
          (titles.length ? titles.join('\n') : '（题库还是空的）');
      })();
    var user = '以下是「' + rg.label + '」里你和「我」的聊天（只用来找话题与近况，不要照抄原句）：\n' +
      (rg.lines.length ? rg.lines.join('\n') : '（这段聊天里还没有可用的内容：按人设与记忆出题。）') + '\n\n' +
      (o.hint ? '【这次想问什么】' + String(o.hint).replace(/\s+/g, ' ').slice(0, 120) + '\n\n' : '') +
      (o.skip && o.skip.length
        ? '这一份已经出了下面这些，不要重复或近似：\n' +
          o.skip.map(function (s) { return '- ' + String(s).replace(/\s+/g, ' ').slice(0, 50); }).join('\n') + '\n\n'
        : '') +
      '请出 ' + want + ' 道，只回 JSON 数组。';
    return [
      { role: 'system', content: sys },
      { role: 'user', content: user }
    ];
  }

  /* ---------- 生成 ----------
     2026-12-07 第二轮：
       · 输出走 parseList（配平括号），清洗走当前四项开关；
       · 少给题时自动补足一次（同一发里再要剩下的，不再另记一次数）；
       · max_tokens 随 n 缩放；被 finish_reason=length 截断时如实报；
       · 可取消：abort 当前请求；取消后不补足、不重试。 */
  function tokensFor(n) {
    return Math.max(600, Math.min(6000, 600 + Math.round(n) * 320));
  }
  function generate(cid, n, opt) {
    cid = cid || XZ.contactId();
    if (XZ.featOn && !XZ.featOn('askai')) return Promise.reject(errOf(TEXTS.off));
    n = Math.max(1, Math.min(AI_MAX_N, Math.round(Number(n) || cfg().n)));
    if (XZ.isGroup && XZ.isGroup(cid)) return Promise.reject(errOf(TEXTS.blocked));
    var v = cfg();
    if (!v.on) return Promise.reject(errOf(TEXTS.off));
    if (!v.key.trim()) return Promise.reject(errOf(TEXTS.noKey));
    if (!v.host.trim()) return Promise.reject(errOf(TEXTS.noHost));
    if (!v.model.trim()) return Promise.reject(errOf(TEXTS.noModel));
    var o = opt || {};
    var ctl = { ac: null, cancel: false, truncated: false };
    active = ctl;
    var co = cleanOpt();
    var bankTexts = [];
    if (XZ.askBank) {
      (XZ.askBank(cid).items || []).forEach(function (it) { if (it && it.text) bankTexts.push(it.text); });
    }
    function done() { if (active === ctl) active = null; }
    function step(need, skip, extra) {
      if (ctl.cancel) return Promise.reject(errOf('已取消这次出题。', 'cancelled'));
      ctl.truncated = false;
      return request(promptOf(cid, need, { skip: skip || o.skip }), tokensFor(need), ctl).then(function (text) {
        if (ctl.cancel) throw errOf('已取消这次出题。', 'cancelled');
        var existing = extra ? bankTexts.concat(extra) : bankTexts;
        var items = cleanItems(parseList(text), co, existing);
        if (!items.length) {
          if (ctl.truncated) throw errOf('模型回的话被长度截断了：把「一次出几道」调小，或再试一次。', 'trunc');
          throw errOf(TEXTS.bad);
        }
        return items;
      });
    }
    var got = [];
    return step(n).then(function (first) {
      got = first.slice(0, n);
      if (got.length >= n) return got;
      /* 少给了：同一发里补一次。补的这一发失败也不吞掉已经出来的题。 */
      return step(n - got.length, got.map(function (it) { return it.text; }).concat(o.skip || []),
        got.map(function (it) { return it.text; })).then(function (more) {
        var out = got.slice(), have = {};
        out.forEach(function (it) { have[it.text.toLowerCase()] = 1; });
        more.forEach(function (it) {
          if (out.length >= n || have[it.text.toLowerCase()]) return;
          have[it.text.toLowerCase()] = 1;
          out.push(it);
        });
        return out;
      }, function (e) {
        if (ctl.cancel || (e && e.cancelled)) throw e;
        return got;   /* 第二发失败：第一发照交 */
      });
    }).then(function (items) {
      done();
      return items;
    }, function (e) {
      done();
      throw e;
    });
  }
  /* ---------- 生成一份问卷（2026-12-09） ----------
     与单题共用请求/解析/清洗；区别只有两处：提示词要求「同一话题、有递进」，
     并把用户选的那段聊天喂进去；题数在 svyNMin~svyNMax 之间随机取。
     不足 2 道时补发一次（问卷至少要两道），仍不足就明确报错，不落半份。
     opt：{ range, hint, nMin, nMax }。返回 Promise<{items,n,range}>。 */
  function generateSurvey(cid, opt) {
    cid = cid || XZ.contactId();
    var o = opt || {};
    var v = cfg();
    if (XZ.isGroup && XZ.isGroup(cid)) return Promise.reject(errOf(TEXTS.blocked));
    if (!v.on) return Promise.reject(errOf(TEXTS.off));
    if (!usable()) {
      return Promise.reject(errOf(!v.key.trim() ? TEXTS.noKey
        : !v.host.trim() ? TEXTS.noHost : TEXTS.noModel));
    }
    var nMin = Math.max(2, Math.min(AI_MAX_N, Math.round(Number(o.nMin) || v.svyNMin)));
    var nMax = Math.max(nMin, Math.min(AI_MAX_N, Math.round(Number(o.nMax) || v.svyNMax)));
    var want = nMin + Math.floor(Math.random() * (nMax - nMin + 1));
    var range = rangeKeyOf(o.range || v.svyRange);
    var hint = o.hint || '';
    var ctl = { ac: null, cancel: false, truncated: false };
    active = ctl;
    var co = cleanOpt();
    var bankTexts = [];
    if (XZ.askBank) {
      (XZ.askBank(cid).items || []).forEach(function (it) { if (it && it.text) bankTexts.push(it.text); });
    }
    function done() { if (active === ctl) active = null; }
    function step(need, skip) {
      if (ctl.cancel) return Promise.reject(errOf('已取消这次生成。', 'cancelled'));
      ctl.truncated = false;
      return request(promptOfSurvey(cid, need, { range: range, hint: hint, skip: skip || [] }), tokensFor(need), ctl)
        .then(function (text) {
          if (ctl.cancel) throw errOf('已取消这次生成。', 'cancelled');
          var items = cleanItems(parseList(text), co, bankTexts.concat(skip || []));
          if (!items.length) {
            if (ctl.truncated) throw errOf('模型回的话被长度截断了：把题数调小，或再试一次。', 'trunc');
            throw errOf(TEXTS.bad);
          }
          return items;
        });
    }
    return step(want).then(function (first) {
      if (first.length >= 2) {
        done();
        return { items: first.slice(0, want), n: Math.min(first.length, want), range: range };
      }
      /* 只出了一道（或清洗后只剩一道）：补发一次，凑够两份再交。 */
      return step(2 - first.length, first.map(function (it) { return it.text; })).then(function (more) {
        var out = first.slice(), have = {};
        out.forEach(function (it) { have[it.text.toLowerCase()] = 1; });
        more.forEach(function (it) {
          if (out.length >= want || have[it.text.toLowerCase()]) return;
          have[it.text.toLowerCase()] = 1;
          out.push(it);
        });
        if (out.length < 2) throw errOf('这次只出了 ' + out.length + ' 道，不够组成一份问卷；再试一次。');
        return { items: out, n: out.length, range: range };
      }, function (e) {
        if (ctl.cancel || (e && e.cancelled)) throw e;
        throw errOf('这次只出了 ' + first.length + ' 道，不够组成一份问卷；再试一次。');
      });
    }).then(function (r) { done(); return r; }, function (e) { done(); throw e; });
  }

  /* 预览里那道「重写」：同一套设定与避雷，只把这一道换个说法。不落库。 */
  function rewrite(cid, it) {
    cid = cid || XZ.contactId();
    var v = cfg();
    if (XZ.isGroup && XZ.isGroup(cid)) return Promise.reject(errOf(TEXTS.blocked));
    if (!v.on) return Promise.reject(errOf(TEXTS.off));
    if (!usable()) {
      return Promise.reject(errOf(!v.key.trim() ? TEXTS.noKey
        : !v.host.trim() ? TEXTS.noHost : TEXTS.noModel));
    }
    var ctl = { ac: null, cancel: false, truncated: false };
    active = ctl;
    function done() { if (active === ctl) active = null; }
    return request(promptOf(cid, 1, { rewrite: it || {} }), 1000, ctl).then(function (text) {
      if (ctl.cancel) throw errOf('已取消这次重写。', 'cancelled');
      var items = cleanItems(parseList(text), cleanOpt(), []);
      if (!items.length) throw errOf(ctl.truncated ? '重写被长度截断了，再试一次。' : TEXTS.bad);
      return items[0];
    }).then(function (one) { done(); return one; }, function (e) { done(); throw e; });
  }

  /* 把出的题落进共享题库：单题按天建「AI 出题 12-07」，问卷固定用一本「AI 问卷」，
     默认只给当前这一位权限——「在谁的会话里出的，就算谁的」，与手动出题同口径；
     要在别位也能问，用题库那块「这一位全可问」。
     ⚠ 分组名上限 12 字；问卷不按天铺，免得把 20 组上限翻倍吃掉。 */
  function aiGroupName(kind) {
    if (kind === 'svy') return 'AI 问卷';
    var d = new Date();
    return 'AI 出题 ' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function aiGroupId(cid, kind) {
    if (!XZ.askBank || !XZ.askBankGroupAdd) return '';
    var bank = XZ.askBank(cid);
    var want = aiGroupName(kind), legacy = kind === 'svy' ? 'AI 问卷' : 'AI 出题';
    var hit = '', old = '', any = '';
    (bank.groups || []).forEach(function (g) {
      if (!hit && g.name === want) hit = g.id;
      if (!old && g.name === legacy) old = g.id;
      /* 分组数到顶（20 组）时的去处：最近一个同族的 AI 分组。
         按天命名用久了必然撞上限，别让新题掉成「未分组」。 */
      if (g.name.indexOf(legacy) === 0) any = g.id;
    });
    if (hit) return hit;
    var r = XZ.askBankGroupAdd(cid, want);
    if (r && r.ok) return r.group.id;
    return old || any;
  }
  function store(cid, items, kind) {
    var gid = aiGroupId(cid, kind);
    var perms = {};
    var c = XZ.contact ? XZ.contact(cid) : null;
    if (!c || c.kind !== 'group') perms[cid] = true;
    var added = [], dup = 0;
    (items || []).forEach(function (it) {
      if (!XZ.askBankAdd) return;
      var r = XZ.askBankAdd(cid, {
        type: it.type, text: it.text, opts: it.opts, max: it.max,
        gid: gid, from: 'ai', perms: perms, tag: it.topic || ''
      });
      if (r && r.ok) added.push(r.item);
      else if (r && r.why === 'dup') dup++;
    });
    return { added: added, dup: dup };
  }
  /* 题库里 AI 出的题（维护入口与量具用）。 */
  function aiItems(cid) {
    if (!XZ.askBank) return [];
    return (XZ.askBank(cid).items || []).filter(function (it) { return it.from === 'ai'; });
  }
  /* 停用/删掉所有 AI 出的题：返回做到几道。删掉会连带摘掉历史里的 bankId
     （ask.js 的 bankDel 自己扫全部聊天），不会留下死链。 */
  function purgeAI(cid, del) {
    var list = aiItems(cid), n = 0;
    list.forEach(function (it) {
      var ok = del
        ? (XZ.askBankDel ? XZ.askBankDel(cid, it.id) : false)
        : (XZ.askBankMark ? XZ.askBankMark(cid, it.id, false) : false);
      if (ok) n++;
    });
    return n;
  }

  /* 手动「只补题库」/「补完并问一道」共用：生成 → 入库 → 可选当场问一道。 */
  function run(cid, n, askOne) {
    cid = cid || XZ.contactId();
    var lastErr = null;
    return generate(cid, n).then(function (items) {
      var got = store(cid, items);
      var asked = null;
      if (askOne && (got.added.length || got.dup)) {
        var pick = got.added.length ? got.added[Math.floor(Math.random() * got.added.length)] : null;
        /* 模型这次又出了库里已有的题（很常见）：那就把这道现成的问出来——
           「随机问一道」不该因为去重而整回空手。权限/启停再由 taAskBank 把一道。 */
        if (!pick && got.dup && XZ.askBank) {
          var texts = {};
          items.forEach(function (it) { texts[it.text] = 1; });
          XZ.askBank(cid).items.forEach(function (it) {
            if (!pick && texts[it.text] && it.on && it.perms && it.perms[cid]) pick = it;
          });
        }
        if (pick && XZ.Ask && XZ.Ask.taAskBank) asked = XZ.Ask.taAskBank(cid, pick.id);
        if (!asked) {
          /* 已经有一张在等答（或权限被撤了）就不硬塞：题已经进库，下次照常会被抽到。 */
          var pend = XZ.Ask && XZ.Ask.pendingInfo ? XZ.Ask.pendingInfo(cid) : null;
          lastErr = pend ? 'TA 还有一张题卡在等你答，这次只补进了题库' : '题已经进题库，但没问出来（这一位没有反问权限）';
        }
      }
      bumpDay();
      cfg().atByCid[cid] = Date.now();
      XZ.touch();
      return { ok: true, items: items, added: got.added.length, dup: got.dup, asked: asked, note: lastErr };
    }, function (e) {
      lastErr = why(e);
      /* 失败也记一笔这一位的时间：Key 错 / 断网时，若不记，下一轮回话又会再试一次，
         闲聊会把请求与限流额度刷空。10 分钟后再试（不占当天成功次数）。 */
      try { cfg().atByCid[cid] = Date.now(); XZ.touch(); } catch (e2) {}
      return { ok: false, why: lastErr, err: e };
    });
  }

  /* ---------- 随机触发（view-chuanxun 的 roundDone 调） ----------
     与 maybeChatBack 同一拍、同一套纪律：
       · 群聊 / 权限关 / 一次只挂一张 / 这一位最短间隔 / 一天上限 / 概率；
       · webdriver 里不掷（量具的聊天条数不能被网络来的随机卡搅乱）。
     命中后返回 Promise（接口要等几秒），期间不占聊天；失败静默。 */
  function maybeAsk(cid, force) {
    cid = cid || XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return null;
    /* force 只给量具用：绕过 webdriver 这一道，其余闸（群聊/权限/待答/间隔/
       日上限/概率）照旧——别在业务代码里传它。 */
    if (!force && typeof navigator !== 'undefined' && navigator.webdriver) return null;
    var v = cfg();
    if (!usable()) return null;
    if (XZ.permOn && !XZ.permOn('askBack', cid)) return null;
    if (XZ.Ask && XZ.Ask.pendingInfo && XZ.Ask.pendingInfo(cid)) return null;
    if (!gapOk(cid)) return null;
    if (dayCount() >= v.daily) return null;
    if (v.pct <= 0 || Math.random() * 100 >= v.pct) return null;
    return run(cid, v.n, true);
  }

  /* ---------- AI 问卷：存进题库 / 让 TA 发来（2026-12-09） ----------
     sendSurvey 把一份题摊成问卷卡（by:'ta'，由**我**答）；已有待答卡时不发，
     只把题留在题库里。默认只存题库——「生成后让 TA 问我」由 svySendPct 决定。
     ⚠ 手动「存入并让 TA 问我」不受反问总闸限制（用户亲手按的），
       但自动那一路仍守 perm.askBack（TA 主动行为）。 */
  function sendSurvey(cid, items, added) {
    cid = cid || XZ.contactId();
    if (!XZ.Survey || !XZ.Survey.taSend) return null;
    if (XZ.Ask && XZ.Ask.pendingInfo && XZ.Ask.pendingInfo(cid)) return null;
    var byText = {};
    (added || []).forEach(function (it) { if (it && it.text) byText[it.text] = it.id; });
    var qs = [];
    (items || []).forEach(function (it) {
      if (!it || !it.text) return;
      var q = {
        type: it.type, text: it.text,
        opts: (it.type === 'text' || it.type === 'sat') ? [] : (it.opts || []),
        max: it.type === 'multi' ? (it.max || null) : null,
        satMax: it.type === 'sat' ? (it.satMax || 10) : null,
        textMin: it.type === 'text' ? (it.textMin || 1) : null,
        textMax: it.type === 'text' ? (it.textMax || 2) : null
      };
      /* 题库里那份同步挂上：之后「整份收进题库」认得已收过，不重复落账。 */
      if (byText[it.text]) { q.bankId = byText[it.text]; q.backOn = false; }
      qs.push(q);
    });
    if (qs.length < 2) return null;
    return XZ.Survey.taSend(cid, qs);
  }
  /* 随机触发（view-chuanxun 的 roundDone 调）：按概率生成一份问卷存进题库；
     再按 svySendPct 决定发不发。返回 null＝没掷中/闸拦住了；
     Promise<{ok,...}>＝真发了一发（成功或失败都算）。
     force 只给量具，绕过 webdriver；其余闸照旧。 */
  function maybeGenSurvey(cid, force) {
    cid = cid || XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) return null;
    if (!force && typeof navigator !== 'undefined' && navigator.webdriver) return null;
    var v = cfg();
    if (!usable()) return null;
    if (v.svyPct <= 0) return null;
    if (XZ.permOn && !XZ.permOn('askBack', cid)) return null;
    if (XZ.Ask && XZ.Ask.pendingInfo && XZ.Ask.pendingInfo(cid)) return null;
    if (!svyGapOk(cid)) return null;
    if (svyDayCount() >= v.svyDaily) return null;
    if (Math.random() * 100 >= v.svyPct) return null;
    return generateSurvey(cid, { range: v.svyRange }).then(function (got) {
      var st = store(cid, got.items, 'svy');
      var sent = false;
      if (v.svySendPct > 0 && Math.random() * 100 < v.svySendPct) {
        sent = !!sendSurvey(cid, got.items, st.added);
      }
      bumpSvyDay();
      cfg().svyAtByCid[cid] = Date.now();
      XZ.touch();
      return {
        ok: true, items: got.items, n: got.n, range: got.range,
        added: st.added.length, dup: st.dup, sent: sent
      };
    }, function (e) {
      /* 失败也记一笔这一位的时间：Key 错/断网时，下一轮回话别又试一次刷额度。 */
      try { cfg().svyAtByCid[cid] = Date.now(); XZ.touch(); } catch (e2) {}
      return { ok: false, why: why(e), err: e };
    });
  }

  /* 设置面板里的「检测」：一发极小的请求，确认地址/Key/模型三样都认。
     返回一句话；失败带上人话原因。 */
  function check() {
    return request([{ role: 'user', content: '只回复两个字：可用' }], 12).then(function (t) {
      return '通了：' + endpointOf(cfg().host) + (t ? '（回了「' + String(t).trim().slice(0, 12) + '」）' : '');
    }, function (e) {
      throw errOf(why(e));
    });
  }

  /* 独立入口（侧边栏「这一位 → AI 出题」）：与题库里那一块共用同一套字段与账，
     只是默认摊开。群聊不摆这一行（app 的抽屉过滤与这里各守一道）。
     tab 可选（2026-12-09）：问卷面板的「AI 生成」进来直接落在「问卷」那一段。 */
  function openPanel(tab) {
    /* 功能开关里收起「AI 出题」时这扇门也关（2026-12-08）：抽屉行藏了，
       老快照/别处按函数名直调仍会把它请出来。 */
    if (XZ.featGuard && !XZ.featGuard('askai')) return false;
    var cid = XZ.contactId();
    if (!cid || (XZ.isGroup && XZ.isGroup(cid))) {
      if (XZ.toast) XZ.toast('群聊没有单独的一位 TA，AI 出题只在单聊里用。');
      return false;
    }
    if (!XZ.sheet) return false;
    /* 全屏（2026-12-05 用户「页面没有全屏」）：世界观/人设都是长文 + 十四家预设，
       半屏 sheet 里挤不下；与美妆、读信那几页同一副 .sheet-full 壳。
       standalone：正门进来多一枚「打开题库」（题库块里那处本来就住问题库里，不摆）。 */
    XZ.sheet('提问的题库与AI出题扩充题库 · ' + (XZ.contactName ? XZ.contactName(cid) : ''), bankBlockHTML(cid, true), function (bd) {
      try { wireBankBlock(bd, cid, null, true); } catch (e) {}
      var hd = bd.querySelector('[data-aiopen]');
      if (hd) hd.click();   /* 正门进来直接摊开，不再点一层 */
      if (tab) {
        var tb = bd.querySelector('[data-aitab="' + tab + '"]');
        if (tb) tb.click();
      }
    }, { full: true });
    return true;
  }

  /* ---------- 题库那一块的面板 ----------
     接在 ask.js 的「题型库」里（就地展开，不另开 sheet——弹层会把这一页关掉，
     搜索/滚动全丢，跟题型库那段同一考虑）。值都即时落账（改一格存一格），
     只有「存下并出 N 道」这类按钮才真发请求。 */
  function summary(cid) {
    var v = cfg();
    cid = cid || XZ.contactId();
    if (!v.on) return '关着';
    if (!usable()) return '还没填全';
    var s = v.pct + '% · 今天 ' + dayCount() + '/' + v.daily + ' · ' + v.n + ' 道';
    var last = lastAt(cid);
    if (last) s += ' · 上次 ' + agoText(last);
    return s;
  }
  function bankBlockHTML(cid, standalone) {
    cid = cid || XZ.contactId();
    var v = cfg();
    var persona = personaOf(cid);
    var ex = exampleOf(cid);
    var habit = habitOf(cid);
    var avoid = avoidOf(cid);
    var aiN = aiItems(cid).length;
    var apiBody =
      '<div class="askh-ai-row"><span class="k">使用 AI 出题<small>关掉时不发请求、不花额度</small></span>' +
      '<input type="checkbox" class="sw" id="askAiOn"' + (v.on ? ' checked' : '') + '></div>' +
      /* 一排预设：省得手打地址与模型名；点了只是填框，仍可改。 */
      '<div class="askh-ai-picks" id="askhAIPicks" role="group" aria-label="常用接口">' +
      PICKS.map(function (p) {
        return '<button type="button" data-aipick="' + XZ.esc(p.k) + '">' + XZ.esc(p.name) + '</button>';
      }).join('') +
      '</div>' +
      '<div class="askh-ai-row stack"><span class="k">接口地址<small>OpenAI 兼容；带 /v1 可省略 /chat/completions</small></span>' +
      '<input class="input" id="askAiHost" autocomplete="off" placeholder="https://api.deepseek.com/v1" value="' + XZ.esc(v.host) + '"></div>' +
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">模型<small>例如 deepseek-chat</small></span>' +
      '<button type="button" class="askh-ai-exp" id="askAiPull">读取模型</button></div>' +
      '<input class="input" id="askAiModel" autocomplete="off" placeholder="deepseek-chat" value="' + XZ.esc(v.model) + '">' +
      '<div class="askh-ai-models" id="askAiModels" hidden></div></div>' +
      '<div class="askh-ai-row stack"><span class="k">API Key<small>只存这台设备</small></span>' +
      '<input class="input" id="askAiKey" type="password" autocomplete="off" placeholder="粘贴 Key" value="' + XZ.esc(v.key) + '"></div>' +
      /* 老 MiniMax 控制台（api.minimax.chat）的 Key 要 GroupId；其余家留空。
         与「这一位 → MiniMax 语音」里那格是两回事（语音 Key 与文本 Key 不通用）。 */
      '<div class="askh-ai-row stack"><span class="k">账户组 GroupId<small>只有老 MiniMax Key 才要；新平台与其它家留空</small></span>' +
      '<input class="input" id="askAiGroup" autocomplete="off" placeholder="可留空" value="' + XZ.esc(v.group) + '"></div>';
    var cfgBody =
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">世界观<small>全站一份：这一页所有联系人都活在这里面</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aiexp="world">全屏写</button></div>' +
      '<textarea class="input askh-ai-tx" id="askAiWorld" rows="3" maxlength="1200" placeholder="例如：近未来沿海小城，冬天很长，人们用字卡交换没说出口的话。">' + XZ.esc(v.worldview) + '</textarea></div>' +
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">「' + XZ.esc(XZ.contactName(cid)) + '」的人设<small>这一位一份：身份、说话习惯、和你是什么关系</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aiexp="persona">全屏写</button></div>' +
      '<textarea class="input askh-ai-tx" id="askAiPersona" rows="3" maxlength="600" placeholder="例如：住你隔壁的插画师，话少但记得住小事，问话直来直去，口头禅是「说真的」。">' + XZ.esc(persona) + '</textarea></div>' +
      /* TA 的生活习惯（2026-12-07 用户「写我或联系人的生活习惯」）：这一位一份。 */
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">「' + XZ.esc(XZ.contactName(cid)) + '」的生活习惯<small>这一位一份：作息、口味、工作节奏、在意的事</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aiexp="habit">全屏写</button></div>' +
      '<textarea class="input askh-ai-tx" id="askAiHabit" rows="3" maxlength="1200" placeholder="一行一条。例如：早上六点去海边跑步；接稿多的时候几天不回消息；睡前必须喝热牛奶。">' + XZ.esc(habit) + '</textarea></div>' +
      /* 我的记忆（2026-12-07 用户「加记忆 里面可以写用户的生活习惯之类的」）：
         全站一份，写的是用户自己。 */
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">我的记忆<small>全站一份：你的生活习惯、口味、作息、在意的事</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aiexp="memory">全屏写</button></div>' +
      '<textarea class="input askh-ai-tx" id="askAiMemory" rows="3" maxlength="1200" placeholder="一行一条。例如：习惯熬夜到一点；不吃香菜；每周三晚上要开会；养了只叫阿咪的猫。">' + XZ.esc(v.memory) + '</textarea></div>' +
      /* 示例题（2026-12-07 用户「用户自己写问题举例…给AI举例」）：按联系人各一份。 */
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">「' + XZ.esc(XZ.contactName(cid)) + '」的示例题<small>这一位一份：手写几句 TA 会问的话，一行一句</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aiexp="ex">全屏写</button></div>' +
      '<textarea class="input askh-ai-tx" id="askAiEx" rows="3" maxlength="1200" placeholder="一行一句。例如：今天画稿改第几遍了？／说真的，你这周有没有好好吃饭？">' + XZ.esc(ex) + '</textarea></div>' +
      /* 避雷（2026-12-07 第二轮）：按联系人一份的负面清单。 */
      '<div class="askh-ai-row stack"><div class="askh-ai-krow">' +
      '<span class="k">「' + XZ.esc(XZ.contactName(cid)) + '」的避雷<small>这一位一份：别问什么，一行一条（工作、体重、前任…）</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aiexp="avoid">全屏写</button></div>' +
      '<textarea class="input askh-ai-tx" id="askAiAvoid" rows="2" maxlength="1200" placeholder="一行一条。例如：别问工作上的事；别提体重；别问和家里人的关系。">' + XZ.esc(avoid) + '</textarea></div>';
    var paceBody =
      '<div class="askh-ai-row"><span class="k">随机问你的概率<small>回完一轮掷一次；0＝不问</small></span>' +
      '<div class="num"><input class="input" id="askAiPct" type="number" min="0" max="100" value="' + v.pct + '"><span>%</span></div></div>' +
      '<div class="askh-ai-row"><span class="k">一次出几道<small>1~6；多出来的也一起进题库</small></span>' +
      '<div class="num"><input class="input" id="askAiN" type="number" min="1" max="6" value="' + v.n + '"><span>道</span></div></div>' +
      '<div class="askh-ai-row"><span class="k">一天最多几回<small>0＝不自动问；手动出题不受它管</small></span>' +
      '<div class="num"><input class="input" id="askAiDaily" type="number" min="0" max="50" value="' + v.daily + '"><span>回</span></div></div>' +
      /* 温度（2026-12-07 第二轮）：一直是 cfg 里的死配置，补上格子。
         高分更发散、更像闲聊；低分更稳、题更规整。 */
      '<div class="askh-ai-row"><span class="k">发散程度<small>0~1.5：高一点更活，低一点更稳</small></span>' +
      '<div class="num"><input class="input" id="askAiTemp" type="number" min="0" max="1.5" step="0.1" value="' + v.temp + '"></div></div>' +
      '<div class="askh-ai-row"><span class="k">带上最近几句聊天<small>语气更像这一位；关掉只按设定出题</small></span>' +
      '<input type="checkbox" class="sw" id="askAiCtx"' + (v.ctx ? ' checked' : '') + '></div>' +
      /* 四项行为开关（2026-12-07 第二轮）：默认开，关掉就是老口径。 */
      '<div class="askh-ai-row"><span class="k">题面与选项不截断<small>关掉＝题面 100 字、选项 60 字</small></span>' +
      '<input type="checkbox" class="sw" id="askAiNoTrunc"' + (v.noTrunc ? ' checked' : '') + '></div>' +
      '<div class="askh-ai-row"><span class="k">保留多选上限<small>关掉＝所有多选最多选 2 个</small></span>' +
      '<input type="checkbox" class="sw" id="askAiKeepMax"' + (v.keepMax ? ' checked' : '') + '></div>' +
      '<div class="askh-ai-row"><span class="k">允许出排序题<small>关掉只出单选/多选/文字/评分</small></span>' +
      '<input type="checkbox" class="sw" id="askAiAllowSeq"' + (v.allowSeq ? ' checked' : '') + '></div>' +
      '<div class="askh-ai-row"><span class="k">带上答过的问答<small>让 AI 顺着你上次的回答问；关掉只带闲聊</small></span>' +
      '<input type="checkbox" class="sw" id="askAiQaCtx"' + (v.qaCtx ? ' checked' : '') + '></div>';
    /* 问卷（2026-12-09 用户「根据聊天内容生成问卷存入题库 / 随机概率触发 /
       用户自选范围」）：取材范围与题数区间是「范围」的两面；下面两格控制
       自动生成的频率，最后一格控制「生成后要不要发到聊天里让我答」。 */
    var svyBody =
      '<div class="askh-ai-row stack"><span class="k">取材范围<small>从哪一段聊天里找话题（「全部」也截到最近 120 条）</small></span>' +
      '<select class="input" id="askAiSvyRange">' +
      [['30', '最近 30 条'], ['100', '最近 100 条'], ['day', '今天'],
        ['3d', '最近 3 天'], ['7d', '最近 7 天'], ['all', '全部聊天']]
        .map(function (x) {
          return '<option value="' + x[0] + '"' + (v.svyRange === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
        }).join('') +
      '</select></div>' +
      '<div class="askh-ai-row"><span class="k">题数区间<small>在这个区间里随机取一份的题数</small></span>' +
      '<div class="askh-ai-svy-n">' +
      '<input class="input" id="askAiSvyNMin" type="number" min="2" max="6" inputmode="numeric" value="' + v.svyNMin + '">' +
      '<span>~</span>' +
      '<input class="input" id="askAiSvyNMax" type="number" min="2" max="6" inputmode="numeric" value="' + v.svyNMax + '">' +
      '<span>道</span></div></div>' +
      '<div class="askh-ai-row"><span class="k">随机生成问卷<small>回完一轮掷一次；0 ＝ 不自动生成</small></span>' +
      '<div class="num"><input class="input" id="askAiSvyPct" type="number" min="0" max="100" value="' + v.svyPct + '"><span>%</span></div></div>' +
      '<div class="askh-ai-row"><span class="k">一天最多生成<small>0 ＝ 不自动生成；手动生成不受它管</small></span>' +
      '<div class="num"><input class="input" id="askAiSvyDaily" type="number" min="0" max="20" value="' + v.svyDaily + '"><span>份</span></div></div>' +
      '<div class="askh-ai-row"><span class="k">生成后让 TA 问我<small>0 ＝ 只存题库；100 ＝ 每次都发一份来</small></span>' +
      '<div class="num"><input class="input" id="askAiSvySendPct" type="number" min="0" max="100" value="' + v.svySendPct + '"><span>%</span></div></div>' +
      '<div class="askh-ai-row stack"><span class="k">这次想问什么<small>可留空；只影响这一次手动生成</small></span>' +
      '<input class="input" id="askAiSvyHint" autocomplete="off" maxlength="120" placeholder="例如：这周加班的事"></div>' +
      '<div class="askh-ai-acts">' +
      '<button type="button" class="pbtn" id="askAiSvyGen">生成问卷 · 先改再存</button>' +
      '</div>';
    /* 顶部四 tag（2026-12-09 在「接口 / 设定 / 怎么问」后补「问卷」）；
       一次只摊一段，默认落在「接口」（还没填全）或「设定」（已填好）。 */
    var startTab = usable() ? 'cfg' : 'api';
    function aiTab(k, label) {
      var K = k.charAt(0).toUpperCase() + k.slice(1), on = startTab === k;
      return '<button type="button" role="tab" data-aitab="' + k + '" id="askhAITab' + K + '"' +
        ' aria-controls="askhAIPane' + K + '" aria-selected="' + (on ? 'true' : 'false') + '"' +
        ' tabindex="' + (on ? '0' : '-1') + '"' + (on ? ' class="on"' : '') + '>' + label + '</button>';
    }
    function aiPane(k, inner) {
      var K = k.charAt(0).toUpperCase() + k.slice(1);
      return '<div class="askh-ai-pane" id="askhAIPane' + K + '" data-aipane="' + k + '"' +
        ' role="tabpanel" aria-labelledby="askhAITab' + K + '"' +
        (startTab === k ? '' : ' hidden') + '>' + inner + '</div>';
    }
    return '<div class="askh-ai' + (standalone ? ' is-standalone' : '') + '" id="askhAI">' +
      /* 正门（整页）进来已经有页头「AI 出题 · 名字」，这一行折头是题库里用的；
         再摆一遍就是第二个标题，还会把整页折成一行。standalone 时直接不画。 */
      (standalone ? '' :
        '<button type="button" class="askh-ai-hd" data-aiopen="1" aria-expanded="false">' +
        '<span class="askh-back-lb">AI 出题</span>' +
        '<span class="askh-ai-sum" id="askhAISum">' + XZ.esc(summary(cid)) + '</span>' +
        '<span class="askh-names-go" aria-hidden="true">›</span>' +
        '</button>') +
      '<div class="askh-ai-bd" id="askhAIBd"' + (standalone ? '' : ' hidden') + '>' +
      '<div class="askh-ai-tabs" id="askhAITabs" role="tablist" aria-label="AI 出题分区">' +
      aiTab('api', '接口') + aiTab('cfg', '设定') + aiTab('pace', '怎么问') + aiTab('svy', '问卷') +
      '</div>' +
      aiPane('api',
        '<p class="askh-ai-panesum" id="askhAISecApi">' + XZ.esc(apiSum(cid)) + '</p>' + apiBody) +
      aiPane('cfg',
        '<p class="askh-ai-panesum" id="askhAISecCfg">' + XZ.esc(cfgSum(cid)) + '</p>' +
        /* 写法提示（2026-12-07 用户「怎么样才能让输入的人设世界观这些是有效内容」）：
           设定写「具体的」才有效——模型跟着例子走，不跟着形容词走。
           现在只住在「设定」这一段里，要看的人点开；不再压首屏。 */
        '<details class="askh-ai-guidewrap">' +
        '<summary>怎么写才有效</summary>' +
        '<p class="askh-ai-guide">想让出的题贴人设，设定就写「具体的」：' +
        '① 世界观——年代、地方、规矩、人们怎么说话，带一句例句最管用；' +
        '② 人设——身份、和你的关系、性格、口头禅、会主动关心什么；' +
        '③ 生活习惯与记忆——TA 的写在这一位，你的写在「我的记忆」（作息、口味、工作、在意的事），TA 会照着这些问；' +
        '④ 示例题——手写几句这位会问的话当范例，学的口气比任何形容词都准；' +
        '⑤ 避雷——不想被问的事写一行，AI 会绕开。' +
        '空泛的形容词，不如两三个具体例子。</p></details>' + cfgBody) +
      aiPane('pace',
        '<p class="askh-ai-panesum" id="askhAISecPace">' + XZ.esc(paceSum(cid)) + '</p>' + paceBody) +
      aiPane('svy',
        '<p class="askh-ai-panesum" id="askhAISecSvy">' + XZ.esc(svySum(cid)) + '</p>' + svyBody) +
      /* AI 题维护（2026-12-07 第二轮）：分组按天命名之后，这里给一口总账与两个出口。 */
      '<div class="askh-ai-maint" id="askhAIMaint">' +
      '<span class="k">AI 出的题<small id="askhAIMaintN">' + XZ.esc(maintText(cid)) + '</small></span>' +
      '<button type="button" class="askh-ai-exp" data-aimoff="1"' + (aiN ? '' : ' disabled') + '>停用</button>' +
      '<button type="button" class="askh-ai-exp" data-aimdel="1"' + (aiN ? '' : ' disabled') + '>删掉</button>' +
      '</div>' +
      '<div class="askh-ai-acts askh-ai-acts2">' +
      '<button type="button" class="pbtn ghost" id="askAiCheck">检测</button>' +
      (standalone ? '<button type="button" class="pbtn ghost" data-aibank="1">打开题库</button>' : '') +
      '</div>' +
      '<div class="askh-ai-acts">' +
      '<button type="button" class="pbtn" id="askAiGen">出几道 · 先改再存</button>' +
      '</div>' +
      /* 出题预览（2026-12-07 用户「生成内容可编辑可放入题库」）：出完不直接入账，
         摊成可改的草稿列表——题型/题面/选项都能改、不要的取消勾，点「存入题库」才入账。 */
      '<div class="askh-ai-prev" id="askhAIPrev" hidden></div>' +
      '<p class="askh-ai-note" id="askhAINote"></p>' +
      '</div></div>';
  }
  /* 三层摘要与维护行（面板重画、改设定、停用/删掉之后都重算一遍）。 */
  function apiSum(cid) {
    var v = cfg();
    if (!v.on) return '关着';
    return usable() ? '已填好 · ' + v.model : '还没填全';
  }  function cfgSum(cid) {
    var v = cfg();
    var n = function (s) { return String(s || '').trim().length; };
    return '世界观 ' + n(v.worldview) + ' 字 · 人设 ' + n(personaOf(cid)) +
      ' 字 · 习惯 ' + n(habitOf(cid)) + ' 字';
  }
  function paceSum(cid) {
    var v = cfg();
    var last = lastAt(cid);
    return v.pct + '% · 今天 ' + dayCount() + '/' + v.daily + (last ? ' · 上次 ' + agoText(last) : '');
  }
  /* 「问卷」页签的摘要（2026-12-09）：取材 / 题数 / 生成 / 发出，一眼看全。 */
  function svySum(cid) {
    var v = cfg();
    return '取材 ' + rangeLabel(v.svyRange) + ' · 题数 ' + v.svyNMin + '~' + v.svyNMax +
      ' · 生成 ' + v.svyPct + '%（今天 ' + svyDayCount() + '/' + v.svyDaily + '）' +
      ' · 发出 ' + (v.svySendPct ? v.svySendPct + '%' : '只存题库');
  }
  function maintText(cid) {
    var n = aiItems(cid).length;
    return n ? '共 ' + n + ' 道 · 按天分在「AI 出题 ' + (new Date().getMonth() + 1) + '-' +
      new Date().getDate() + '」里' : '还没有 AI 出的题';
  }
  function wireBankBlock(bd, cid, repaint, standalone) {
    cid = cid || XZ.contactId();
    var box = bd.querySelector('#askhAIBd');
    var head = bd.querySelector('[data-aiopen]');
    var sumEl = bd.querySelector('#askhAISum');
    var noteEl = bd.querySelector('#askhAINote');
    function note(s) { if (noteEl) noteEl.textContent = s || ''; }
    function paintSum() {
      if (sumEl) sumEl.textContent = summary(cid);
      var secs = { askhAISecApi: apiSum(cid), askhAISecCfg: cfgSum(cid), askhAISecPace: paceSum(cid), askhAISecSvy: svySum(cid) };
      Object.keys(secs).forEach(function (id) {
        var el = bd.querySelector('#' + id);
        if (el) el.textContent = secs[id];
      });
      paintMaint();
    }
    function paintMaint() {
      var n = aiItems(cid).length;
      var t = bd.querySelector('#askhAIMaintN');
      if (t) t.textContent = maintText(cid);
      var off = bd.querySelector('[data-aimoff]');
      var del = bd.querySelector('[data-aimdel]');
      if (off) off.disabled = !n;
      if (del) del.disabled = !n;
    }
    if (head && box) {
      head.addEventListener('click', function () {
        var open = box.hidden;
        box.hidden = !open;
        head.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) paintSum();
      });
    }
    /* 顶部三 tag（2026-12-08）：接口 / 设定 / 怎么问，一次只摊一段；
       正门里切段回顶（页签吸在顶上，切完不该停在上一段的半截）。 */
    var tabsEl = bd.querySelector('#askhAITabs');
    function setAITab(name, focus) {
      if (!name) return;
      bd.querySelectorAll('[data-aitab]').forEach(function (b) {
        var on = b.getAttribute('data-aitab') === name;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        if (on && focus) {
          try { b.focus({ preventScroll: true }); }
          catch (e) { try { b.focus(); } catch (e2) {} }
        }
      });
      bd.querySelectorAll('[data-aipane]').forEach(function (p) {
        p.hidden = p.getAttribute('data-aipane') !== name;
      });
      paintSum();
      if (standalone) {
        var sc = box ? box.closest('.sheet-bd') : null;
        if (sc) sc.scrollTop = 0;
      }
    }
    if (tabsEl) {
      tabsEl.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-aitab]') : null;
        if (b) setAITab(b.getAttribute('data-aitab'), false);
      });
      tabsEl.addEventListener('keydown', function (e) {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(e.key) < 0) return;
        var list = Array.prototype.slice.call(tabsEl.querySelectorAll('[data-aitab]'));
        var cur = list.findIndex(function (b) { return b.classList.contains('on'); });
        var next = cur;
        if (e.key === 'ArrowLeft') next = (cur + list.length - 1) % list.length;
        else if (e.key === 'ArrowRight') next = (cur + 1) % list.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = list.length - 1;
        if (next < 0) return;
        e.preventDefault();
        setAITab(list[next].getAttribute('data-aitab'), true);
      });
    }
    function num(id, def) { var el = bd.querySelector('#' + id); return el ? Number(el.value) : def; }
    function chk(id) { var el = bd.querySelector('#' + id); return !!(el && el.checked); }
    function saveCommon() {
      var patch = {
        on: chk('askAiOn'),
        host: bd.querySelector('#askAiHost').value.trim(),
        model: bd.querySelector('#askAiModel').value.trim(),
        key: bd.querySelector('#askAiKey').value.trim(),
        group: bd.querySelector('#askAiGroup').value.trim(),
        worldview: bd.querySelector('#askAiWorld').value,
        memory: (bd.querySelector('#askAiMemory') || {}).value || '',
        pct: num('askAiPct', 12),
        n: num('askAiN', AI_DEF_N),
        daily: num('askAiDaily', 6),
        temp: num('askAiTemp', 0.9),
        ctx: chk('askAiCtx'),
        noTrunc: chk('askAiNoTrunc'),
        keepMax: chk('askAiKeepMax'),
        allowSeq: chk('askAiAllowSeq'),
        qaCtx: chk('askAiQaCtx')
      };
      /* 问卷那几格（2026-12-09）：只在元素在时才写，别让缺格的旧壳把账抹成 null。 */
      var svyRange = bd.querySelector('#askAiSvyRange');
      if (svyRange) patch.svyRange = svyRange.value;
      var svyMin = bd.querySelector('#askAiSvyNMin');
      if (svyMin) patch.svyNMin = svyMin.value;
      var svyMax = bd.querySelector('#askAiSvyNMax');
      if (svyMax) patch.svyNMax = svyMax.value;
      var svyPct = bd.querySelector('#askAiSvyPct');
      if (svyPct) patch.svyPct = svyPct.value;
      var svyDaily = bd.querySelector('#askAiSvyDaily');
      if (svyDaily) patch.svyDaily = svyDaily.value;
      var svySend = bd.querySelector('#askAiSvySendPct');
      if (svySend) patch.svySendPct = svySend.value;
      set(patch);
      /* 夹过的数写回框里：pct 填 500、n 填 99 之后，框里不能还留着原值。 */
      var vv = cfg();
      bd.querySelector('#askAiPct').value = vv.pct;
      bd.querySelector('#askAiN').value = vv.n;
      bd.querySelector('#askAiDaily').value = vv.daily;
      bd.querySelector('#askAiTemp').value = vv.temp;
      if (svyMin) svyMin.value = vv.svyNMin;
      if (svyMax) svyMax.value = vv.svyNMax;
      if (svyPct) svyPct.value = vv.svyPct;
      if (svyDaily) svyDaily.value = vv.svyDaily;
      if (svySend) svySend.value = vv.svySendPct;
      paintSum();
    }
    ['askAiOn', 'askAiHost', 'askAiModel', 'askAiKey', 'askAiGroup', 'askAiWorld', 'askAiMemory',
      'askAiPct', 'askAiN', 'askAiDaily', 'askAiTemp', 'askAiCtx',
      'askAiNoTrunc', 'askAiKeepMax', 'askAiAllowSeq', 'askAiQaCtx',
      /* 问卷那几格（2026-12-09）：改一格存一格，与上面同一副口径。 */
      'askAiSvyRange', 'askAiSvyNMin', 'askAiSvyNMax', 'askAiSvyPct', 'askAiSvyDaily', 'askAiSvySendPct']
      .forEach(function (id) {
        var el = bd.querySelector('#' + id);
        if (el) el.addEventListener('change', function () {
          saveCommon();
          setPersona(cid, bd.querySelector('#askAiPersona').value);
        });
      });
    var personaEl = bd.querySelector('#askAiPersona');
    if (personaEl) personaEl.addEventListener('change', function () { setPersona(cid, personaEl.value); note('这一位的人设已存下。'); paintSum(); });
    var exEl = bd.querySelector('#askAiEx');
    if (exEl) exEl.addEventListener('change', function () { setExample(cid, exEl.value); note('示例题已存下。'); paintSum(); });
    var habitEl = bd.querySelector('#askAiHabit');
    if (habitEl) habitEl.addEventListener('change', function () { setHabit(cid, habitEl.value); note('这一位的生活习惯已存下。'); paintSum(); });
    var avoidEl = bd.querySelector('#askAiAvoid');
    if (avoidEl) avoidEl.addEventListener('change', function () { setAvoid(cid, avoidEl.value); note('避雷清单已存下。'); paintSum(); });
    var picks = bd.querySelector('#askhAIPicks');
    if (picks) {
      picks.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('[data-aipick]') : null;
        if (!b) return;
        var p = null;
        PICKS.forEach(function (x) { if (!p && x.k === b.dataset.aipick) p = x; });
        if (!p) return;
        bd.querySelector('#askAiHost').value = p.host;
        bd.querySelector('#askAiModel').value = p.model;
        saveCommon();
        picks.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (!p.host) {
          note('填你自己的中转地址（OpenAI 兼容）与模型名；只写域名会自动补 /v1/chat/completions。');
          try { bd.querySelector('#askAiHost').focus(); } catch (e) {}
        } else {
          note('已填 ' + p.name + ' 的地址与模型；还差 Key。');
        }
      });
    }
    /* 全屏写（2026-12-05 用户「输入世界观和人设无法打开独立全屏」）：
       **不能再用 XZ.sheet**——它开头就 XZ.closeSheet()，会把底下这层 AI 设置一起关掉，
       写完回来人得重开面板。这里自己叠一层 .ov-full（与擦玻璃同一副层栈口径）：
       压在最上面、安卓返回先收它、关层时把字写回原框并补一次 change（照常落账）。
       输入实时回写，写到一半按返回也不会丢。 */
    function openFullTx(which, ta) {
      var isWorld = which === 'world';
      var isMem = which === 'memory';
      var isEx = which === 'ex';
      var isHb = which === 'habit';
      var isAv = which === 'avoid';
      var title = isWorld ? '世界观' : isMem ? '我的记忆（全站一份）'
        : isEx ? '「' + XZ.contactName(cid) + '」的示例题'
        : isHb ? '「' + XZ.contactName(cid) + '」的生活习惯'
        : isAv ? '「' + XZ.contactName(cid) + '」的避雷'
        : '「' + XZ.contactName(cid) + '」的人设';
      var max = isWorld || isMem || isEx || isHb || isAv ? 1200 : 600;
      var el = document.createElement('div');
      /* 整屏写作层也是 .sheet-full：跟 XZ.sheet 的整页面板同口径静默铺满，
         别重播 shfull 半透明滑入（2026-12-23，同类闪屏预防）。 */
      el.className = 'ov ov-full ov-quiet ai-tx-ov';
      el.innerHTML =
        '<div class="sheet sheet-full ai-tx-sheet">' +
        '<div class="sheet-hd"><button class="sheet-back" type="button" aria-label="返回">' +
        (XZ.icon && XZ.icon.back ? XZ.icon.back : '‹') + '</button><b>' + XZ.esc(title) + '</b></div>' +
        '<div class="sheet-bd"><div class="ai-full"><textarea class="ai-full-tx" id="aiFullTx" maxlength="' + max + '"' +
        ' placeholder="' + (isWorld
          ? '写这个世界：年代、地点、规矩、人们怎么说话…'
          : isMem
          ? '写你自己的生活习惯与近况：作息、口味、工作、在意的事…一行一条更好用。'
          : isEx
          ? '手写几句这一位会问的话，一行一句——AI 学这个口气与题材，但不会照抄原文。'
          : isHb
          ? '写这一位的生活习惯与近况：作息、口味、工作节奏、在意的事…一行一条更好用。'
          : isAv
          ? '写不想被问的事，一行一条——例如「别问工作上的事」「别提体重」「别问和家里人的关系」。'
          : '写这一位：身份、性格、说话习惯、和你的关系…') + '"></textarea></div></div>' +
        '<div class="sheet-ft"><button type="button" class="pbtn wide" id="aiFullSave">存 下</button></div>' +
        '</div>';
      var host = document.getElementById('app') || document.body;
      host.appendChild(el);
      var tx = el.querySelector('#aiFullTx');
      var closed = false;
      tx.value = ta.value;
      tx.addEventListener('input', function () { ta.value = tx.value; });
      function closeIt() {
        if (closed) return;
        closed = true;
        ta.value = tx.value;
        try { ta.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
        try { if (el.parentNode) el.parentNode.removeChild(el); } catch (e) {}
        if (XZ.dropLayer) { try { XZ.dropLayer(closeIt); } catch (e) {} }
      }
      el.querySelector('.sheet-back').addEventListener('click', closeIt);
      el.querySelector('#aiFullSave').addEventListener('click', closeIt);
      /* 点遮罩也关（与 XZ.sheet 的手感一致）；层本身 pointer-events 由 .ov 管。 */
      el.addEventListener('click', function (e) { if (e.target === el) closeIt(); });
      if (XZ.pushLayer) { try { XZ.pushLayer(closeIt, el.querySelector('.sheet')); } catch (e) {} }
      try { tx.focus(); tx.setSelectionRange(tx.value.length, tx.value.length); } catch (e) {}
    }
    bd.querySelectorAll('[data-aiexp]').forEach(function (b) {
      b.addEventListener('click', function () {
        var which = b.getAttribute('data-aiexp');
        var ta = bd.querySelector(which === 'persona' ? '#askAiPersona'
          : which === 'memory' ? '#askAiMemory'
          : which === 'ex' ? '#askAiEx'
          : which === 'habit' ? '#askAiHabit'
          : which === 'avoid' ? '#askAiAvoid' : '#askAiWorld');
        if (ta) openFullTx(which, ta);
      });
    });

    /* 读取模型：成功后给一排 chip，点一枚就填上；失败照实说原因。 */
    var pullBtn = bd.querySelector('#askAiPull');
    if (pullBtn) pullBtn.addEventListener('click', function () {
      saveCommon();
      note('读取中…');
      pullModels().then(function (ids) {
        var box = bd.querySelector('#askAiModels');
        if (!ids.length) { note('接口没给出模型清单，直接手填模型名。'); return; }
        box.innerHTML = ids.map(function (id) {
          return '<button type="button" data-aimodel="' + XZ.esc(id) + '"' +
            (id === cfg().model ? ' class="on"' : '') + '>' + XZ.esc(id) + '</button>';
        }).join('');
        box.hidden = false;
        note('读到 ' + ids.length + ' 个模型，点一个填上。');
      }, function (e) { note(why(e)); });
    });
    var modelBox = bd.querySelector('#askAiModels');
    if (modelBox) modelBox.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-aimodel]') : null;
      if (!b) return;
      bd.querySelector('#askAiModel').value = b.getAttribute('data-aimodel');
      saveCommon();
      modelBox.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      note('已填模型：' + b.getAttribute('data-aimodel'));
    });

    var btnCheck = bd.querySelector('#askAiCheck');
    if (btnCheck) btnCheck.addEventListener('click', function () {
      saveCommon();
      note('检测中…');
      check().then(function (s) { note(s); }, function (e) { note(why(e)); });
    });
    /* ---------- 出题 → 预览改题 → 存题库（2026-12-07 用户「生成内容可编辑可放入题库」）----------
       出完不直接入账：先摊成草稿列表，题型/题面/选项都能改、不要的取消勾，
       点「存入题库」才入账。随机触发（maybeAsk）与量具口 fill/askNow 仍走 run() 直存。 */
    var prevItems = null;
    /* 'q'＝单题那一批；'svy'＝一份问卷（动作按钮与入库分组都跟着换）。 */
    var prevMode = 'q';
    var prevBox = bd.querySelector('#askhAIPrev');
    var TYPE_NAMES = { choice: '单选', multi: '多选', seq: '排序', text: '文字', sat: '评分' };
    function paintPrevN() {
      var el = bd.querySelector('#askhAIPrevN');
      if (el) el.textContent = String(prevItems ? prevItems.filter(function (it) { return it.use; }).length : 0);
    }
    function paintPrev() {
      if (!prevBox) return;
      if (!prevItems || !prevItems.length) { prevBox.hidden = true; prevBox.innerHTML = ''; return; }
      var types = ['choice', 'multi', 'text', 'sat'];
      if (cfg().allowSeq) types.splice(2, 0, 'seq');
      var maxlen = cfg().noTrunc ? '' : ' maxlength="100"';
      prevBox.hidden = false;
      prevBox.innerHTML =
        '<div class="askh-ai-prev-hd' + (prevMode === 'svy' ? ' is-svy' : '') + '"><span>' +
        (prevMode === 'svy' ? '这是一份问卷 · 改一改再存' : '改一改再存 · 不要的取消勾') + '</span>' +
        '<button type="button" class="askh-ai-exp" data-aipdrop="1">放弃</button></div>' +
        prevItems.map(function (it, i) {
          return '<div class="askh-ai-prev-i' + (it.use ? '' : ' off') + '">' +
            '<label class="askh-ai-prev-use" title="存不存这道">' +
            '<input type="checkbox" data-puse="' + i + '"' + (it.use ? ' checked' : '') + '></label>' +
            '<select class="askh-ai-prev-type" data-ptype="' + i + '" aria-label="题型">' +
            types.map(function (t) {
              return '<option value="' + t + '"' + (it.type === t ? ' selected' : '') + '>' + (TYPE_NAMES[t] || t) + '</option>';
            }).join('') + '</select>' +
            '<input class="input askh-ai-prev-tx" data-ptext="' + i + '"' + maxlen + ' value="' + XZ.esc(it.text) + '">' +
            '<button type="button" class="askh-ai-exp askh-ai-prev-rew" data-prew="' + i + '" title="让 AI 换一个说法重写这道">重写</button>' +
            (it.type === 'text' || it.type === 'sat' ? '' :
              '<textarea class="input askh-ai-prev-opts" data-popts="' + i + '" rows="2" placeholder="一行一个选项">' +
              XZ.esc((it.opts || []).join('\n')) + '</textarea>') +
            '</div>';
        }).join('') +
        '<div class="askh-ai-prev-acts">' +
        '<button type="button" class="pbtn ghost" data-ipsave="1">存入题库（<b id="askhAIPrevN">0</b> 道）</button>' +
        (prevMode === 'svy'
          ? '<button type="button" class="pbtn" data-ipsavesend="1">存入并让 TA 问我</button>'
          : '<button type="button" class="pbtn" data-ipsaveask="1">存入并问一道</button>') +
        '</div>';
      paintPrevN();
    }
    if (prevBox) prevBox.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute) return;
      var pi = t.getAttribute('data-ptext');
      if (pi != null && prevItems && prevItems[+pi]) { prevItems[+pi].text = t.value; return; }
      var po = t.getAttribute('data-popts');
      if (po != null && prevItems && prevItems[+po]) {
        prevItems[+po].opts = String(t.value).split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
      }
    });
    if (prevBox) prevBox.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.getAttribute || !prevItems) return;
      var pu = t.getAttribute('data-puse');
      if (pu != null && prevItems[+pu]) {
        prevItems[+pu].use = !!t.checked;
        var row = t.closest('.askh-ai-prev-i');
        if (row) row.classList.toggle('off', !t.checked);
        paintPrevN();
        return;
      }
      var pt = t.getAttribute('data-ptype');
      if (pt != null && prevItems[+pt]) { prevItems[+pt].type = t.value; paintPrev(); }
    });
    function savePrev(askOne) {
      if (!prevItems || !prevItems.length) return;
      var items = [];
      var co = cleanOpt();
      prevItems.forEach(function (it) {
        if (!it.use) return;
        var c = cleanOne({ type: it.type, text: it.text, opts: it.opts, max: it.max, topic: it.topic }, co);
        if (c) items.push(c);
      });
      if (!items.length) { note('勾着的题还没一道能用：题面至少 4 个字，选择题至少 2 个选项。'); return; }
      /* 问卷模式（2026-12-09）：拆题进题库（分组「AI 问卷」），第二枚按钮＝让 TA 发来让我答。 */
      if (prevMode === 'svy') {
        if (items.length < 2) { note('问卷至少要有两道能用的题。'); return; }
        var stS = store(cid, items, 'svy');
        var sentM = null, whyS = '';
        if (askOne) {
          var pendS = XZ.Ask && XZ.Ask.pendingInfo ? XZ.Ask.pendingInfo(cid) : null;
          if (pendS) whyS = 'TA 还有一张在等你答，这次只存进了题库';
          else {
            sentM = sendSurvey(cid, items, stS.added);
            if (!sentM) whyS = '问卷已进题库，但没发出去（问卷模块不可用）';
          }
        }
        bumpSvyDay();
        cfg().svyAtByCid[cid] = Date.now();
        XZ.touch();
        prevItems = null;
        paintPrev();
        note('这份问卷存进题库 ' + stS.added.length + ' 道' + (stS.dup ? '（' + stS.dup + ' 道已在库里）' : '') +
          (sentM ? '，TA 已经发来让你答' : '') + (whyS ? '。' + whyS : '') + '。');
        paintSum();
        if (repaint) repaint();
        return;
      }
      var st = store(cid, items);
      var asked = null, why2 = '';
      if (askOne) {
        var pick = st.added.length ? st.added[Math.floor(Math.random() * st.added.length)] : null;
        /* 存的全是库里已有的题（都记成重）：把一道现成的问出来，别空手。 */
        if (!pick && st.dup) {
          var texts = {};
          items.forEach(function (it) { texts[it.text] = 1; });
          if (XZ.askBank) XZ.askBank(cid).items.forEach(function (it) {
            if (!pick && texts[it.text] && it.on && it.perms && it.perms[cid]) pick = it;
          });
        }
        if (pick && XZ.Ask && XZ.Ask.taAskBank) asked = XZ.Ask.taAskBank(cid, pick.id);
        if (!asked) {
          var pend = XZ.Ask && XZ.Ask.pendingInfo ? XZ.Ask.pendingInfo(cid) : null;
          why2 = pend ? 'TA 还有一张题卡在等你答，这次只补进了题库' : '题已进库，但没问出来（这一位没有反问权限）';
        }
      }
      bumpDay();
      cfg().atByCid[cid] = Date.now();
      XZ.touch();
      prevItems = null;
      paintPrev();
      note('存进题库 ' + st.added.length + ' 道' + (st.dup ? '（' + st.dup + ' 道已在库里）' : '') +
        (asked ? '，已问出一道' : '') + (why2 ? '。' + why2 : '') + '。');
      paintSum();
      if (repaint) repaint();
    }
    /* 单题重写（2026-12-07 第二轮）：同一套设定，只把这一道换个说法。 */
    function rewriteOne(i) {
      if (!prevItems || !prevItems[i]) return;
      var it = prevItems[i];
      if (!usable()) { note(cfg().on ? TEXTS.noKey : TEXTS.off); return; }
      note('在重写这一道…');
      var btn = prevBox && prevBox.querySelector('[data-prew="' + i + '"]');
      if (btn) btn.disabled = true;
      rewrite(cid, it).then(function (one) {
        if (!prevItems || !prevItems[i]) return;
        prevItems[i].type = one.type;
        prevItems[i].text = one.text;
        prevItems[i].opts = (one.opts || []).slice();
        prevItems[i].max = one.max;
        paintPrev();
        note('这一道重写好了。');
      }, function (e) {
        if (btn) btn.disabled = false;
        note(why(e));
      });
    }
    if (prevBox) prevBox.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!t) return;
      if (t.hasAttribute('data-aipdrop')) { prevItems = null; paintPrev(); note('这一批放掉了，再点「出几道」重出。'); return; }
      if (t.hasAttribute('data-ipsave')) { savePrev(false); return; }
      if (t.hasAttribute('data-ipsaveask')) { savePrev(true); return; }
      if (t.hasAttribute('data-ipsavesend')) { savePrev(true); return; }
      var ri = t.getAttribute('data-prew');
      if (ri != null) { rewriteOne(+ri); return; }
    });
    var bGen = bd.querySelector('#askAiGen');
    var genTimer = null;
    function genReset() {
      if (genTimer) { clearInterval(genTimer); genTimer = null; }
      bGen.dataset.busy = '';
      bGen.disabled = false;
      bGen.textContent = '出几道 · 先改再存';
    }
    if (bGen) bGen.addEventListener('click', function () {
      /* 出题途中同一枚按钮变「取消」：接口要等几秒，45 秒的请求不能只能干等。 */
      if (bGen.dataset.busy === '1') {
        if (XZ.AskAI && XZ.AskAI.cancel) XZ.AskAI.cancel();
        note('已取消。');
        return;
      }
      saveCommon();
      setPersona(cid, bd.querySelector('#askAiPersona').value);
      var exEl2 = bd.querySelector('#askAiEx');
      if (exEl2) setExample(cid, exEl2.value);
      var hbEl2 = bd.querySelector('#askAiHabit');
      if (hbEl2) setHabit(cid, hbEl2.value);
      var avEl2 = bd.querySelector('#askAiAvoid');
      if (avEl2) setAvoid(cid, avEl2.value);
      if (!usable()) { note(cfg().on ? TEXTS.noKey : TEXTS.off); return; }
      note('在出题…');
      bGen.dataset.busy = '1';
      bGen.disabled = false;
      var t0 = Date.now();
      bGen.textContent = '取消这次 · 0s';
      genTimer = setInterval(function () {
        bGen.textContent = '取消这次 · ' + Math.floor((Date.now() - t0) / 1000) + 's';
      }, 500);
      generate(cid, cfg().n).then(function (items) {
        genReset();
        if (!items.length) { note(TEXTS.bad); return; }
        prevMode = 'q';
        prevItems = items.map(function (it) {
          return {
            type: it.type, text: it.text, opts: (it.opts || []).slice(), max: it.max,
            topic: it.topic || '', use: true
          };
        });
        paintPrev();
        note('出了 ' + items.length + ' 道：改一改、勾一勾，再点「存入题库」。');
        paintSum();
        if (prevBox && prevBox.scrollIntoView) { try { prevBox.scrollIntoView({ block: 'nearest' }); } catch (e2) {} }
      }, function (e) {
        genReset();
        note(why(e));
      });
    });
    /* 生成问卷（2026-12-09）：取材范围与题数区间都取面板现值；
       预览与单题共用一块，prevMode='svy' 决定入库分组与动作按钮。 */
    var bSvyGen = bd.querySelector('#askAiSvyGen');
    var svyTimer = null;
    function svyReset() {
      if (svyTimer) { clearInterval(svyTimer); svyTimer = null; }
      bSvyGen.dataset.busy = '';
      bSvyGen.disabled = false;
      bSvyGen.textContent = '生成问卷 · 先改再存';
    }
    if (bSvyGen) bSvyGen.addEventListener('click', function () {
      /* 与单题那一枚同一副「同一枚按钮变取消」的手感。 */
      if (bSvyGen.dataset.busy === '1') {
        if (XZ.AskAI && XZ.AskAI.cancel) XZ.AskAI.cancel();
        note('已取消。');
        return;
      }
      saveCommon();
      if (!usable()) { note(cfg().on ? TEXTS.noKey : TEXTS.off); return; }
      var v = cfg();
      var hintEl = bd.querySelector('#askAiSvyHint');
      note('在生成问卷…');
      bSvyGen.dataset.busy = '1';
      bSvyGen.disabled = false;
      var t0 = Date.now();
      bSvyGen.textContent = '取消这次 · 0s';
      svyTimer = setInterval(function () {
        bSvyGen.textContent = '取消这次 · ' + Math.floor((Date.now() - t0) / 1000) + 's';
      }, 500);
      generateSurvey(cid, { range: v.svyRange, hint: hintEl ? hintEl.value : '' }).then(function (got) {
        svyReset();
        if (!got.items.length) { note(TEXTS.bad); return; }
        prevMode = 'svy';
        prevItems = got.items.map(function (it) {
          return {
            type: it.type, text: it.text, opts: (it.opts || []).slice(), max: it.max,
            topic: it.topic || '', use: true
          };
        });
        paintPrev();
        note('按「' + rangeLabel(got.range) + '」出了 ' + got.items.length + ' 道：改一改、勾一勾，再点「存入题库」。');
        paintSum();
        if (prevBox && prevBox.scrollIntoView) { try { prevBox.scrollIntoView({ block: 'nearest' }); } catch (e2) {} }
      }, function (e) {
        svyReset();
        note(why(e));
      });
    });
    /* 打开题库（2026-12-07 用户「没有直接点击进入提问功能的题库的功能」）：
       提问记录那页自己也是一层 sheet，直接开它会顶掉这块面板——
       带 {bank:true} 让那边把题库块自动摊开并滚过去。 */
    var goBank = bd.querySelector('[data-aibank]');
    if (goBank) goBank.addEventListener('click', function () {
      if (XZ.Ask && XZ.Ask.history) { try { XZ.Ask.history({ bank: true }); } catch (e2) {} }
    });
    /* AI 题维护（2026-12-07 第二轮）：停用/删掉所有 from=ai 的题。
       删掉是不可逆的，走 XZ.confirm；停用只是退出题池，随时能再打开。 */
    function afterPurge(n, del) {
      note(del ? '删掉了 ' + n + ' 道 AI 出的题。' : '停用了 ' + n + ' 道 AI 出的题（题库里还在，随时能再打开）。');
      paintSum();
      if (repaint) repaint();
    }
    var offBtn = bd.querySelector('[data-aimoff]');
    if (offBtn) offBtn.addEventListener('click', function () {
      var n = purgeAI(cid, false);
      afterPurge(n, false);
    });
    var delBtn = bd.querySelector('[data-aimdel]');
    if (delBtn) delBtn.addEventListener('click', function () {
      var n = aiItems(cid).length;
      if (!n) return;
      var go = function () { afterPurge(purgeAI(cid, true), true); };
      if (XZ.confirm) {
        XZ.confirm({
          title: '删掉 AI 出的题？',
          body: '会把题库里 ' + n + ' 道 AI 出的题一并删掉（历史里的引用会自动摘掉）。这个动作不能撤销；只想让它们暂时不被抽到，用「停用」。',
          okText: '删 掉', danger: true
        }).then(function (yes) { if (yes) go(); });
      } else go();
    });
    paintSum();
  }

  XZ.AskAI = {
    cfg: cfg, set: set, usable: usable,
    personaOf: personaOf, setPersona: setPersona,
    exampleOf: exampleOf, setExample: setExample,
    habitOf: habitOf, setHabit: setHabit,
    avoidOf: avoidOf, setAvoid: setAvoid,
    generate: generate, store: store, rewrite: rewrite,
    /* AI 问卷（2026-12-09）：按聊天范围出一份卷、存进题库、按概率让 TA 发来。 */
    generateSurvey: generateSurvey, promptOfSurvey: promptOfSurvey,
    rangeChat: rangeChat, rangeLabel: rangeLabel,
    sendSurvey: sendSurvey, maybeGenSurvey: maybeGenSurvey, svySum: svySum,
    cancel: cancel, aiItems: aiItems, purgeAI: purgeAI,
    /* 手动：只补题库 / 补完并问一道（返回 Promise<{ok,added,dup,asked,why?}>）。 */
    fill: function (cid, n) { return run(cid, n, false); },
    askNow: function (cid, n) { return run(cid, n, true); },
    maybeAsk: maybeAsk,
    check: check, why: why, pullModels: pullModels, modelsUrlOf: modelsUrlOf,
    dayCount: dayCount, lastAt: lastAt, gapOk: gapOk, agoText: agoText,
    endpointOf: endpointOf, parseList: parseList, cleanItems: cleanItems, cleanOne: cleanOne,
    promptOf: promptOf, summary: summary, cleanOpt: cleanOpt,
    bankBlockHTML: bankBlockHTML, wireBankBlock: wireBankBlock, openPanel: openPanel,
    picks: PICKS, texts: TEXTS,
    _gapMs: AI_GAP_MS
  };
})();
