/* ===========================================================
   序字卡 · chuanxun-online.js   （未接入主站）

   传讯页「联系人 / TA 发送」的联网文字源。只取已过保护期的古籍原文，
   不改 core.js 的取词口径，四页之间也不互相调函数。

   ---- 为什么是这几条源（三层权利要分开看）----
   1. 文字本身：《著作权法》第 23 条，作者终生 + 死后 50 年；第 22 条，
      署名权无期限。诗经 / 论语 / 唐诗宋词的「原文」是公版，可自由复制、
      改编、商用。但现代译文、注释、赏析、点校本另有著作权，只取原文。
   2. 数据层：chinese-poetry 数据集为 MIT（覆盖的是「整理成果」，不影响
      原文公版状态）。用 jsDelivr CDN 直取 JSON，没有接口服务条款要遵守，
      也不存在「抓取保存别人接口数据」的违约问题。
   3. 接口层：v2.jinrishici.com 文档明确「本接口不开放商用」「不使用自动化
      工具有目的地抓取保存本接口的数据」。所以这里只保留 v1 的「实时一句」，
      并且不要把它的结果 install() 进字卡库长期保存。

   ---- 明确不用的源 ----
   - 一言 hitokoto：句子库是 AGPL，除超链接调用外的使用方式可能触发开源
     传染；且库里含动漫 / 游戏 / 现代原创句子，仍在保护期。
   - 维基文库 / 维基语录：贡献层 CC BY-SA 4.0（SA 有传染性），且近现代
     作品按美国法判公版，口径与中国法不同。
   - 各类「随机语录 / 毒鸡汤 / 每日一句（含译文）」API：权源不明或译文
     另有版权。

   ---- 接入约定 ----
   拉到的句子只有两个去处：① 塞进 XZ.data.groups 里一个 cat:'main' 的组，
   之后照旧走 XZ.pool / XZ.pick / XZ.planReply；② 页面自己 XZ.push('ta', 文本)。
   网络失败一律静默回落到出厂字卡，绝不让联网成为回复链的前置条件。
   只挂 XZ.OnlineText，不调用任何页面函数；脚本按 AGENTS.md 插在 app.js 之前。
   注意：file:// 双击时浏览器可能拦跨域 fetch，请用本地 http 服务打开。
   sw.js 的 fetch 处理对跨域请求直接 return，不会把它缓存成离线旧数据。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var CDN = 'https://cdn.jsdelivr.net/gh/chinese-poetry/chinese-poetry@master/';
  var V1 = 'https://v1.jinrishici.com/';
  var GROUP_ID = 'g-online';

  var SOURCES = {
    shijing: { name: '诗经', file: '诗经/shijing.json', right: '原文公版 · 数据集 MIT', size: '约 157 KB', kind: 'corpus' },
    lunyu: { name: '论语', file: '论语/lunyu.json', right: '原文公版 · 数据集 MIT', size: '约 75 KB', kind: 'corpus' },
    cisong: { name: '宋词', file: '宋词/ci.song.0.json', right: '原文公版 · 数据集 MIT', size: '约 407 KB', kind: 'corpus' },
    jinrishici: { name: '今日诗词 v1（实时一句）', file: 'all.json', right: '诗句公版；接口条款另算', size: '约 0.2 KB', kind: 'one' }
  };

  /* ---------- 地址 ---------- */
  function corpusURL(key) {
    var s = SOURCES[key];
    if (!s || s.kind !== 'corpus') throw new Error('未知语料源：' + key);
    return CDN + encodeURI(s.file);
  }
  function oneURL(cat) {
    return V1 + (cat ? encodeURI(cat) : 'all') + '.json';
  }

  /* ---------- 带超时的跨域 GET ---------- */
  function get(url, ms) {
    ms = ms || 12000;
    if (typeof window.fetch !== 'function') return Promise.reject(new Error('浏览器不支持 fetch'));
    var ctl = window.AbortController ? new window.AbortController() : null;
    var opt = ctl ? { signal: ctl.signal } : undefined;
    var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, ms) : null;
    function done() { if (timer) clearTimeout(timer); }
    return window.fetch(url, opt).then(function (r) {
      done();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) {
      done();
      throw e;
    });
  }

  /* ---------- 把各种语料 JSON 摊平成短句 ---------- */
  /* 已知结构：诗经 {title,chapter,section,content:[]}、
     论语 {chapter,paragraphs:[]}、宋词 {author,paragraphs:[]}。
     这里按字段名兼容，别硬编码某一种。 */
  function stringsOf(v) {
    var out = [];
    if (typeof v === 'string') return [v];
    if (Array.isArray(v)) {
      for (var i = 0; i < v.length; i++) out = out.concat(stringsOf(v[i]));
      return out;
    }
    if (v && typeof v === 'object') {
      ['content', 'paragraphs', 'sentences', 'lines', 'text'].forEach(function (k) {
        if (v[k]) out = out.concat(stringsOf(v[k]));
      });
    }
    return out;
  }

  function clean(s) {
    return String(s || '')
      .replace(/[「」『』“”"']/g, '')
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/^[^：:]{1,5}[：:]/, '')      /* 去掉「子曰：」「有子曰：」 */
      .replace(/^[，,、\s]+/, '')
      .trim();
  }

  /* 按句读切，但把句末标点留在句子里，别让卡片看起来像被截断 */
  function splitLines(s) {
    var out = [];
    var chunks = String(s).match(/[^。！？!?；;\n\r]+[。！？!?；;]?/g) || [];
    chunks.forEach(function (part) {
      var t = clean(part);
      if (!t || /https?:\/\//i.test(t)) return;
      if (t.length > 34) {
        t.split(/[，,、]+/).forEach(function (p) {
          var q = clean(p);
          if (q.length >= 4 && q.length <= 28) out.push(q);
        });
      } else if (t.length >= 4) {
        out.push(t);
      }
    });
    return out;
  }

  function label(key, o) {
    var s = SOURCES[key] || { name: key };
    var bits = [s.name];
    if (o.chapter) bits.push(o.chapter);
    if (o.author) bits.push(o.author);
    if (o.title) bits.push(o.title);
    return bits.join(' · ');
  }

  function parseCorpus(key, data) {
    var arr = Array.isArray(data) ? data
      : (data && Array.isArray(data.data) ? data.data : [data]);
    var out = [], seen = {};
    arr.forEach(function (o) {
      if (!o || typeof o !== 'object') return;
      var f = label(key, o);
      stringsOf(o).forEach(function (raw) {
        splitLines(raw).forEach(function (t) {
          if (seen[t]) return;
          seen[t] = 1;
          out.push({ t: t, f: f });
        });
      });
    });
    return out;
  }

  /* ---------- 两个对外取词入口 ---------- */
  function fetchCorpus(key, opt) {
    opt = opt || {};
    return get(corpusURL(key), opt.timeout).then(function (d) {
      var items = parseCorpus(key, d);
      if (!items.length) throw new Error('语料解析结果为空');
      return items;
    });
  }

  function fetchOne(cat, opt) {
    opt = opt || {};
    return get(oneURL(cat), opt.timeout).then(function (d) {
      var t = clean(d && d.content);
      if (!t) throw new Error('接口没返回句子');
      var f = [d.author, d.origin].filter(Boolean).join(' · ') || '古诗词 · 一言';
      return { t: t, f: f };
    });
  }

  /* ---------- 装进字卡库：仍然只有 XZ.pick 一条取词口径 ---------- */
  function toCards(items, opt) {
    opt = opt || {};
    return items.slice(0, opt.limit || 60).map(function (x) {
      return opt.source && x.f ? x.t + '　— ' + x.f : x.t;
    });
  }

  function install(cards, opt) {
    opt = opt || {};
    if (!XZ.data || !Array.isArray(XZ.data.groups)) throw new Error('XZ.data 未初始化');
    uninstall(true);
    XZ.data.groups.push({
      id: GROUP_ID,
      name: opt.name || '线上公版',
      cat: opt.cat || 'main',
      scope: 'public',
      off: false,
      cards: cards.slice(0, opt.limit || 60)
    });
    if (typeof XZ.touch === 'function') XZ.touch();
    return status();
  }

  function uninstall(quiet) {
    if (!XZ.data || !Array.isArray(XZ.data.groups)) return;
    XZ.data.groups = XZ.data.groups.filter(function (g) { return g && g.id !== GROUP_ID; });
    if (!quiet && typeof XZ.touch === 'function') XZ.touch();
  }

  function status() {
    var gs = (XZ.data && XZ.data.groups) || [];
    var g = null;
    for (var i = 0; i < gs.length; i++) if (gs[i] && gs[i].id === GROUP_ID) { g = gs[i]; break; }
    return { on: !!g, size: g ? (g.cards || []).length : 0, cat: g ? g.cat : '' };
  }

  /* 只做「实时一条」时的抽样，recent 是最近不重复窗口 */
  function pick(items, recent) {
    var a = items || [], r = recent || [];
    var c = a.filter(function (x) { return r.indexOf(x.t) < 0; });
    if (!c.length) c = a;
    return c.length ? c[Math.floor(Math.random() * c.length)] : null;
  }

  XZ.OnlineText = {
    SOURCES: SOURCES,
    CDN: CDN,
    GROUP_ID: GROUP_ID,
    corpusURL: corpusURL,
    oneURL: oneURL,
    fetchCorpus: fetchCorpus,
    fetchOne: fetchOne,
    parseCorpus: parseCorpus,
    toCards: toCards,
    install: install,
    uninstall: uninstall,
    status: status,
    pick: pick
  };
})();
