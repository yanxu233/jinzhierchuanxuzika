/* ===========================================================
   序字卡 · cardio.js
   字卡库的进口与出口：认四家格式，出一家格式。

   认的（导入）：
     ① 序字卡导出的 { app:'xuzika-cards', groups:[…] }
     ② 言字卡的 { groups:[{name,category,scope,contactId,cards}] } 或顶层数组
     ③ mochi 全量 { app:'mochi-ccfull', data:{ ccPub, ccOwn, … } }
     ④ mochi 裸库 { text:[[组名,[卡…]]], kaomoji:…, emoji:… }
     ⑤ TXT（【组名】一行开一组，其余一行一张）
     ⑥ Word 文档（.docx：先解出正文，再按 TXT 的规则归类）

   出的（导出）：
     序字卡 JSON / 言字卡 JSON / mochi 全量 / mochi 单库（公用·专属）/ TXT

   内部分组一律先归一到 { name, category, scope, contactId, cards, ask, theme, private }，
   ask 是出题标记，theme/private 是抽字卡三本主题册的标记（秘密的 private
   必须跟着导出走，否则重新导入后它会漏进聊天池）。
   七类全收。带字节的三类（表情包／图片／语音）读进来是 data URL，
   写库时落进本机 IndexedDB，卡里只留 `idb:<key>`；导出时反着换回来。
   =========================================================== */
(function () {
  'use strict';
  var XZ = window.XZ;
  var io = XZ.io = XZ.io || {};

  /* mochi 的分类键 ↔ 序字卡的七类（tap/pai 都是「拍一拍」的老叫法，audio 同「语音」） */
  var MOCHI2CAT = {
    text: '主字卡', kaomoji: '颜文字', emoji: 'emoji',
    sticker: '表情包', image: '图片', img: '图片',
    poke: '拍一拍', tap: '拍一拍', pai: '拍一拍',
    voice: '语音', audio: '语音'
  };
  var CAT2MOCHI = { '主字卡': 'text', '颜文字': 'kaomoji', 'emoji': 'emoji', '表情包': 'sticker', '图片': 'image', '拍一拍': 'poke', '语音': 'voice' };
  /* 言字卡的分类名 → 序字卡的七类（「帮写字卡」「TA心里话」折进主字卡，句子一条不丢） */
  var ORD2CAT = { '主字卡': '主字卡', '帮写字卡': '主字卡', 'TA心里话': '主字卡', '颜文字': '颜文字', 'emoji': 'emoji', '表情包': '表情包', '图片': '图片', '拍一拍': '拍一拍', '语音': '语音' };
  /* 本站承载的七类（2026-11-17 放开：不再「只认不存」） */
  var LIVE = { '主字卡': 1, '颜文字': 1, 'emoji': 1, '表情包': 1, '图片': 1, '拍一拍': 1, '语音': 1 };
  /* 跳过的只剩「读不出来」的空卡 */
  var SKIPCN = { empty: '空卡' };

  function zeroSkipped() { return { empty: 0 }; }

  /* 一张卡在本模型里只有一句（或一个字节地址）；
     别家可能给 { text } 或 { url } / { src }，全收进来。 */
  function cardText(c) {
    if (typeof c === 'string') return c;
    if (!c || typeof c !== 'object') return '';
    if (typeof c.text === 'string') return c.text;
    if (typeof c.url === 'string') return c.url;
    if (typeof c.src === 'string') return c.src;
    if (typeof c.data === 'string') return c.data;
    return '';
  }

  /* ---------- TXT 的归类（2026-12-01） ----------
     用户报：TXT 里的颜文字全被塞进「主字卡」（摩托罗拉 G100 APK，别的机型也有）。
     TXT 格式只带【组名】、不写分类，所以导入时按内容认一次：
       · 整句只由 emoji / 变体选择符 / 连接符 / 空白组成 → emoji；
       · 没有汉字（假名可以：ヽ(´ー｀)ノ 也算）且带颜文字记号 → 颜文字；
       · 其余 → 主字卡。
     ⚠ 认不出就回主字卡——宁可漏判，也别把正常句子塞进表情那一栏。
     导出 TXT 时仍只写【组名】，别把分类塞进抬头（老版本/别家读不懂）。 */
  var RE_HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
  /* 一眼是颜文字的记号（不含 ^ / _ / 西里尔字母，免得把普通外文句子认成表情） */
  var RE_KAO_MARK = /[ω∀≧≦▽△◕‿´｀・ﾉノヽ彡＾＿°✧╥﹏ᴗˆ˘ᵕ˃˂◍₃๑ㅂ￣︶︵╭╮╯╰っςू]/;
  /* 8) 不认（Chapter 8) 这类普通外文会被误判），只认 : ; = 起头的笑脸 */
  var RE_ASCII_FACE = /[:;=][-^']?[)(\]\[dDpP3\/\\|*]/;
  var RE_EMOJI_ONLY = null;
  try {
    /* 只认「扩展象形」＋组合符；不能连数字都算 emoji（\p{Emoji} 会认 0-9） */
    RE_EMOJI_ONLY = new RegExp('^(?:[\\p{Extended_Pictographic}\\u{1F3FB}-\\u{1F3FF}\\uFE0F\\u200D\\u20E3\\u{E0020}-\\u{E007F}]|\\s)+$', 'u');
  } catch (e) { RE_EMOJI_ONLY = null; }

  function emojiOnly(s) {
    if (RE_EMOJI_ONLY) return RE_EMOJI_ONLY.test(s);
    /* 老内核（没有 \p{…}）：要有代理项 emoji，且没有字母/汉字/假名/谚文 */
    var t = String(s).replace(/[\s\uFE0F\u200D]/g, '');
    if (!t) return false;
    if (!/[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(t)) return false;
    return !/[0-9A-Za-z\u3400-\u9FFF\u3040-\u30FF\uAC00-\uD7AF]/.test(t);
  }
  function looksKaomoji(t) {
    if (RE_KAO_MARK.test(t) || RE_ASCII_FACE.test(t)) return true;
    /* ^_^ / T_T / ^^^..^^ / -_- 这类：只有 ^ 或 _、短、没有成串字母 */
    return /[\^_]/.test(t) && t.length <= 30 && !/[A-Za-z]{3,}/.test(t);
  }
  function guessTxtCat(s) {
    var t = String(s == null ? '' : s).trim();
    if (!t) return '主字卡';
    if (emojiOnly(t)) return 'emoji';
    if (!RE_HAN.test(t) && looksKaomoji(t)) return '颜文字';
    return '主字卡';
  }

  /* 带字节的卡：data URL / 直链图片 / 本机钥匙 */
  function isBytes(s) {
    return /^data:[a-z]+\/[\w.+-]+;base64,/i.test(s) || /^https?:\/\//i.test(s) || /^idb:/i.test(s);
  }
  /* 本机钥匙的编号：拿内容算一个，同一张图重复导入会复用同一个 key，天然去重 */
  function hashKey(s) {
    var h = 2166136261, n = s.length;
    var step = Math.max(1, Math.floor(n / 700));
    var acc = String(n);
    for (var i = 0; i < n; i += step) acc += s.charAt(i);
    for (var j = 0; j < acc.length; j++) {
      h ^= acc.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
    return 'm-' + (h >>> 0).toString(36);
  }

  /* 单张字节上限：超过就不收。一张 20MB 的图能让标签页直接没气。 */
  var MAX_ONE = 6 * 1024 * 1024;

  /* 落库**串行**。
     几十张图一并 Promise.all，等于同时开几十个 IDB 事务、几十份大字符串同时拷贝，
     内存峰值能翻三四倍——这就是「导完直接卡死」的原因。
     另外：存不下时**返回空串让调用方跳过**，绝不把 base64 退回卡里——
     卡里一旦混进 base64，XZ.save 的 JSON.stringify 会把主线程钉死。 */
  var writeQ = Promise.resolve();
  function toKey(s) {
    if (/^idb:/i.test(s)) return Promise.resolve(s);
    /* 直链图片不必落库，浏览器自己去取，省一次搬运 */
    if (/^https?:\/\//i.test(s)) return Promise.resolve(s);
    if (s.length > MAX_ONE) return Promise.resolve('');
    var job = writeQ.then(function () {
      var key = hashKey(s);
      var ref = XZ.IDB_PREFIX + key;
      return XZ.idbGet(key).then(function (v) {
        if (v) return ref;
        return XZ.idbSet(key, s).then(function () { return ref; });
      });
    }).catch(function () { return ''; });
    writeQ = job.then(function () {}, function () {});
    return job;
  }
  /* 反过来：钥匙换回 data URL（导出用） */
  function toBytes(s) {
    if (!/^idb:/i.test(s)) return Promise.resolve(s);
    return XZ.idbGet(s.slice(XZ.IDB_PREFIX.length)).then(function (v) {
      return (v && typeof v === 'string') ? v : '';
    }).catch(function () { return ''; });
  }

  /* mochi 裸库长这样：{ text:[[组名,[卡…]],…], kaomoji:… }
     ⚠ 不能用「所有键都得是数组」来认——真库里常带 version / time / ordOwners
     这类元数据（ordOwners 是对象），一见到就把整份判成「认不出」。 */
  function isRawLib(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
    return Object.keys(o).some(function (k) {
      if (!MOCHI2CAT[k]) return false;
      var v = o[k];
      if (!Array.isArray(v)) return false;
      if (!v.length) return false;
      return Array.isArray(v[0]) && (v[0].length === 0 || typeof v[0][0] === 'string');
    });
  }

  /* ---------- 认格式 ---------- */
  io.detect = function (text) {
    var s = String(text == null ? '' : text).trim();
    if (!s) return { kind: 'empty' };
    /* 误把 DOCX 当文本读进来时，ZIP 头会带控制字符；别把二进制包当 TXT 吞掉。 */
    if (/^PK\x03\x04/.test(s) || /^PK\x05\x06/.test(s)) return { kind: 'docx' };
    var p = null;
    var c0 = s.charAt(0);
    if (c0 === '{' || c0 === '[') { try { p = JSON.parse(s); } catch (e) { p = null; } }
    if (p) {
      if (p.app === 'mochi-ccfull' && p.data && typeof p.data === 'object') return { kind: 'mochi-full', data: p };
      if (p.app === 'xuzika-cards' || p.app === 'xuzika') return { kind: 'xuzika', data: p };
      /* 顶层数组：全是对象才算「言字卡」；[1,2] / ["笑"] 这种是文本卡，不是字卡包 */
      if (Array.isArray(p)) {
        if (!p.length || p.every(function (x) { return x && typeof x === 'object' && !Array.isArray(x); })) {
          return { kind: 'ordinal', groups: p };
        }
        return { kind: 'txt', text: s };
      }
      if (Array.isArray(p.groups)) return { kind: 'ordinal', groups: p.groups };
      /* 没壳的 mochi：直接 { ccPub, ccOwn }，或者 { data:{…} } */
      if (p.ccPub || p.ccOwn || p.ccPubFun || p.ccOwnFun) return { kind: 'mochi-full', data: p };
      if (p.data && typeof p.data === 'object' &&
        (p.data.ccPub || p.data.ccOwn || isRawLib(p.data))) return { kind: 'mochi-full', data: p };
      if (isRawLib(p)) return { kind: 'mochi-lib', lib: p };
      return { kind: 'unknown', keys: Object.keys(p).slice(0, 8) };
    }
    /* 以 { 或 [ 开头却解析不出来：只有「像 JSON」（带双引号）的才报坏包。
       文本卡也可能以 [ 开头（如 [´・ω・`]），别一律判死。 */
    if ((c0 === '{' || c0 === '[') && s.indexOf('"') >= 0) return { kind: 'bad-json' };
    /* 剩下的全是纯文本：一行一张，【组名】开新组。
       ⚠ 别再要求「有换行或带【】」——用户只粘一句颜文字/emoji 时那也是合法的 TXT。
         旧口径在这里落到 unknown，用户看到的就是「粘进来认不出、粘贴没用」。 */
    return { kind: 'txt', text: s };
  };

  /* ---------- 读成统一形状 ---------- */
  /* owners（可选）＝导出包自带的逐组归属：{ 分类键: [contactId, …] }，与 pairs 按下标对齐
     （言字卡全量导出里的 ordOwners；2026-12-31）。认出来的 id 原样带进 contactId，
     认不出（别站编号）就留空——由导入页让用户选「绑给谁」，别悄悄落到当前会话那位。 */
  function fromMochiLib(lib, scope, skipped, owners) {
    var out = [];
    Object.keys(lib || {}).forEach(function (k) {
      var cat = MOCHI2CAT[k];
      if (!cat) return;
      var pairs = lib[k];
      if (!Array.isArray(pairs)) return;
      var ow = (scope === 'own' && owners && Array.isArray(owners[k])) ? owners[k] : null;
      pairs.forEach(function (pair, pi) {
        if (!Array.isArray(pair) || typeof pair[0] !== 'string' || !Array.isArray(pair[1])) return;
        if (!LIVE[cat]) {
          pair[1].forEach(function (c) { if (c) skipped.empty++; });
          return;
        }
        var cards = [];
        pair[1].forEach(function (c) {
          var s = cardText(c);
          if (!s) { skipped.empty++; return; }
          cards.push(s);
        });
        out.push({
          name: pair[0] || '未命名', category: cat, scope: scope,
          contactId: (ow && typeof ow[pi] === 'string') ? ow[pi] : '',
          cards: cards, ask: false
        });
      });
    });
    return out;
  }

  function fromOrdinal(list, skipped) {
    var out = [];
    (list || []).forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      if (g.system) return;
      var name = (typeof g.name === 'string' && g.name) ? g.name : '未命名';
      var cat = ORD2CAT[g.category] || '主字卡';
      /* 大众书（2026-12-03）：自家包里照原样带回来；别家没有这一格＝公用。 */
      var scope = g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public');
      var arr = Array.isArray(g.cards) ? g.cards : [];
      if (!LIVE[cat]) {
        arr.forEach(function (c) { if (c) skipped.empty++; });
        return;
      }
      var cards = [];
      arr.forEach(function (c) {
        var s = cardText(c);
        if (!s) { skipped.empty++; return; }
        cards.push(s);
      });
      out.push({
        name: name, category: cat, scope: scope,
        contactId: scope === 'own' ? (g.contactId || '') : '',
        cards: cards, ask: !!g.ask,
        theme: typeof g.theme === 'string' ? g.theme : '', private: !!g.private,
        offCards: Array.isArray(g.offCards) ? g.offCards.filter(function (c) {
          return typeof c === 'string' && cards.indexOf(c) >= 0;
        }) : [],
        offFor: Array.isArray(g.offFor) ? g.offFor.filter(function (c) { return typeof c === 'string' && !!c; }) : []
      });
    });
    return out;
  }

  function fromTxt(text, label) {
    var out = [], cur = null;
    /* 剪贴板里偶尔是 \r 单独换行（老文本）或 U+2028/2029：
       先统一成 \n，否则整段会被当成「一行」。 */
    var src = String(text == null ? '' : text)
      .replace(/\r\n?/g, '\n')
      .replace(/[\u2028\u2029]/g, '\n');
    src.split('\n').forEach(function (line) {
      var s = line.trim();
      if (!s) return;
      var m = /^【(.+)】$/.exec(s);
      if (m) {
        var title = m[1].trim() || '未命名';
        var cat = '';
        /* 抬头可以写成「颜文字·小表情」或只写类名；不写就按内容认（下面统一分桶）。 */
        var cm = /^(主字卡|颜文字|emoji|表情包|图片|拍一拍|语音)(?:[·・:：\-—\s]+(.+))?$/.exec(title);
        if (cm) { cat = cm[1]; title = (cm[2] || cm[1]).trim(); }
        cur = { name: title, category: cat, scope: 'public', contactId: '', cards: [], ask: false };
        out.push(cur);
        return;
      }
      if (!cur) {
        cur = { name: '未分组', category: '', scope: 'public', contactId: '', cards: [], ask: false };
        out.push(cur);
      }
      if (cur.cards.indexOf(s) < 0) cur.cards.push(s);
    });
    /* 一个【组】里可能混着句子、颜文字、emoji：按认出来的分类拆开。
       同名不同类在库里本来就是两组（归并键＝组名+分类），不会互相覆盖。 */
    var res = [];
    out.forEach(function (g) {
      var order = [], byCat = {};
      (g.cards || []).forEach(function (c) {
        var cat = g.category || guessTxtCat(c);
        if (!byCat[cat]) {
          byCat[cat] = { name: g.name, category: cat, scope: 'public', contactId: '', cards: [], ask: false };
          order.push(cat);
        }
        if (byCat[cat].cards.indexOf(c) < 0) byCat[cat].cards.push(c);
      });
      if (!order.length) {
        /* 只有抬头没有卡：保留组壳（导入时本来就会跳过空组） */
        res.push({ name: g.name, category: g.category || '主字卡', scope: 'public', contactId: '', cards: [], ask: false });
        return;
      }
      order.forEach(function (cat) { res.push(byCat[cat]); });
    });
    if (label) res.label = label;
    return res;
  }

  /* ---------- Word（.docx） ----------
     DOCX 是一个 ZIP，里面 word/document.xml 才是正文。绝不能把 ZIP 字节
     直接 readAsText：那样读出来的是二进制乱码，还会被 TXT 归类收进主字卡。
     文件入口先 readAsArrayBuffer，确认 ZIP 头与扩展名后再走这里；
     只解 document.xml 一个条目，图片/样式/嵌入包都不碰。
     fflate 按需加载（js/vendor/fflate.js，MIT），普通 JSON/TXT 导入不下载它。 */
  function isZipBytes(buf) {
    var b = new Uint8Array(buf || []);
    return b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B &&
      ((b[2] === 0x03 && b[3] === 0x04) || (b[2] === 0x05 && b[3] === 0x06));
  }

  function xmlUnescape(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, function (all, ent) {
      if (ent.charAt(0) === '#') {
        var hex = ent.charAt(1).toLowerCase() === 'x';
        var n = parseInt(ent.slice(hex ? 2 : 1), hex ? 16 : 10);
        return isFinite(n) && n >= 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : all;
      }
      return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[ent.toLowerCase()] || all;
    });
  }

  /* 只取段落正文。用栈而不是一条 RegExp 剥标签：
     被删文字（w:del / w:delText）与域代码（w:instrText）不进导入内容。
     w:tab、w:br、w:cr 先转成换行，再交给 TXT 的一行一张规则。 */
  function docxParagraphs(xml) {
    var out = [], para = '', skip = 0;
    var src = String(xml || '');
    var token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)(w:)([A-Za-z0-9]+)\b([^>]*)>/gi;
    var entity = /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi;
    var tag, inText = false, plainAt = 0;
    while (plainAt < src.length) {
      token.lastIndex = plainAt;
      var tag = token.exec(src);
      var endText = tag ? tag.index : src.length;
      if (inText && !skip && endText > plainAt) {
        var raw = src.slice(plainAt, endText);
        para += raw.replace(entity, xmlUnescape);
      }
      if (!tag) break;
      plainAt = token.lastIndex;
      if (tag[0].slice(0, 4) === '<!--' || tag[0].slice(0, 2) === '<?') continue;
      var closing = !!tag[1], name = tag[3].toLowerCase();
      var isSelfClose = /\/\s*>$/.test(tag[0]);
      if (!closing) {
        if (name === 'del' || name === 'instrtext') { if (!isSelfClose) skip++; continue; }
        if (skip) { continue; }
        if (name === 't') { if (!isSelfClose) inText = true; }
        else if (name === 'p') { para = ''; inText = false; }
        else if (name === 'tab') para += ' ';
        else if (name === 'br' || name === 'cr') para += '\n';
      } else {
        if (name === 'del' || name === 'instrtext') { if (skip) skip--; }
        else if (name === 't') inText = false;
        else if (name === 'p' && !skip) {
          var s = para.trim();
          if (s) out.push(s);
          para = '';
        }
      }
    }
    return out;
  }

  var inflateLoad = null;
  function loadFflate() {
    if (window.fflate) return Promise.resolve(window.fflate);
    if (inflateLoad) return inflateLoad;
    inflateLoad = new Promise(function (resolve, reject) {
      var tag = document.querySelector('script[data-lazy-src^="js/vendor/fflate.js"]');
      var src = tag ? tag.getAttribute('data-lazy-src') : 'js/vendor/fflate.js';
      var s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = function () { window.fflate ? resolve(window.fflate) : reject(new Error('Word 解压组件没有加载成功')); };
      s.onerror = function () { inflateLoad = null; reject(new Error('Word 解压组件没有加载成功')); };
      document.head.appendChild(s);
    });
    return inflateLoad;
  }

  io.isDocxFile = function (name) {
    return /\.docx$/i.test(String(name || ''));
  };
  io.isDocxBytes = isZipBytes;
  io.readDocx = function (buf, name) {
    if (!isZipBytes(buf)) return Promise.reject(new Error('这不是一份 Word 文档，文件可能已经损坏'));
    return loadFflate().then(function (fflate) {
      var entry;
      try {
        var files = fflate.unzipSync(new Uint8Array(buf), { filter: function (f) {
          if (f.name !== 'word/document.xml') return false;
          entry = f;
          if (f.originalSize > 32 * 1024 * 1024) throw new Error('Word 正文超过 32 MB，没能导入');
          return true;
        } });
        var xml = new TextDecoder('utf-8').decode(files['word/document.xml']);
      } catch (e) {
        if (e && e.message === 'Word 正文超过 32 MB，没能导入') throw e;
        return Promise.reject(new Error('这份 Word 文档没能解开，请用 Word / WPS 重新另存为 .docx 后再试'));
      }
      if (!entry) return Promise.reject(new Error('这份 Word 文档里没有找到正文'));
      var paragraphs = docxParagraphs(xml);
      var groups = fromTxt(paragraphs.join('\n'), 'Word 字卡');
      return {
        kind: 'docx', label: 'Word 字卡',
        groups: { public: groups, mass: [], own: [] }, lib: null, mine: null,
        skipped: zeroSkipped(), needScope: false, detectKeys: [],
        paragraphs: paragraphs.length
      };
    });
  };

  /* 读一份东西：{ kind, label, groups:{public:[],mass:[],own:[]}, lib, skipped, needScope } */
  io.read = function (text) {
    var d = io.detect(text);
    var res = { kind: d.kind, label: '', groups: { public: [], mass: [], own: [] }, lib: null, mine: null, drawers: null, skipped: zeroSkipped(), needScope: false, detectKeys: d.keys || [] };
    if (d.kind === 'mochi-full') {
      res.label = 'mochi 字卡库';
      var src = d.data;
      /* 三种壳：{app,data:{ccPub…}} / {ccPub,ccOwn} / {data:{text:[…]}} */
      var data = (src.data && typeof src.data === 'object') ? src.data : src;
      var hasPub = !!(data.ccPub || data.ccPubFun);
      var hasOwn = !!(data.ccOwn || data.ccOwnFun);
      /* 逐组归属（2026-12-31）：全量包可能带 ordOwners（下标对齐 ccOwn）/ ordContacts
         （「组名分类」→ contactId）。带进来后专属组才不会整批落到同一个人头上。 */
      var ordOwners = (src.ordOwners && typeof src.ordOwners === 'object' && !Array.isArray(src.ordOwners)) ? src.ordOwners : null;
      var ordContacts = (src.ordContacts && typeof src.ordContacts === 'object' && !Array.isArray(src.ordContacts)) ? src.ordContacts : null;
      if (!hasPub && !hasOwn && isRawLib(data)) {
        /* 老版本：data 自己就是一个库，算公用那一本 */
        res.groups.public = fromMochiLib(data, 'public', res.skipped);
      } else {
        res.groups.public = fromMochiLib(data.ccPub, 'public', res.skipped)
          .concat(fromMochiLib(data.ccPubFun, 'public', res.skipped));
        res.groups.own = fromMochiLib(data.ccOwn, 'own', res.skipped, ordOwners)
          .concat(fromMochiLib(data.ccOwnFun, 'own', res.skipped));
      }
      if (ordContacts) {
        res.groups.own.forEach(function (g) {
          if (g.contactId) return;
          var id = ordContacts[g.name + '' + (g.category || '主字卡')];
          if (typeof id === 'string' && id) g.contactId = id;
        });
      }
      return res;
    }
    if (d.kind === 'mochi-lib') {
      res.label = 'mochi 字卡库';
      res.lib = d.lib;
      res.needScope = true;
      return res;
    }
    if (d.kind === 'xuzika' || d.kind === 'ordinal') {
      res.label = d.kind === 'xuzika' ? '序字卡字卡' : '言字卡';
      var list = d.kind === 'xuzika' ? (d.data.groups || []) : d.groups;
      fromOrdinal(list, res.skipped).forEach(function (g) {
        res.groups[g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public')].push(g);
      });
      /* 抽屉（2026-12-04）：自家包才带；落库后由 io.mergeDrawers 按组名找回新 id。 */
      if (d.kind === 'xuzika' && d.data.drawers && typeof d.data.drawers === 'object') {
        res.drawers = d.data.drawers;
      }
      /* 「我的」册（2026-11-20）：自家包才带这一格；形状不对的条目整条让开。 */
      if (d.kind === 'xuzika' && Array.isArray(d.data.mine)) {
        res.mine = d.data.mine.filter(function (g) {
          return g && typeof g === 'object' &&
            typeof g.name === 'string' && !!g.name &&
            XZ.STK_CATS.indexOf(g.cat) >= 0 && Array.isArray(g.list);
        });
      }
      return res;
    }
    if (d.kind === 'txt') {
      res.label = 'TXT 字卡';
      res.groups.public = fromTxt(d.text);
      return res;
    }
    return res;
  };

  /* 裸库没写落哪一边，当场问一句再读 */
  io.fromLib = function (lib, scope) {
    var skipped = zeroSkipped();
    return { groups: fromMochiLib(lib, scope === 'own' ? 'own' : 'public', skipped), skipped: skipped };
  };

  /* 页面里新选的图／刚录的音：字节落本机，卡里只留钥匙 */
  io.putMedia = toKey;

  /* 存档体检：cards 里**不该**有 data: 的卡（字节一律走 IndexedDB）。
     早前导入失败可能写进过几条，一条 2MB 的 base64 就够让每次 save 的
     JSON.stringify 卡半天。启动时跑一遍：能落库的换成钥匙，落不下的摘掉。 */
  io.scrub = function () {
    var dirty = [];
    XZ.groups().forEach(function (g) {
      (g.cards || []).forEach(function (c, i) {
        if (typeof c === 'string' && /^data:/i.test(c)) dirty.push({ g: g, i: i, s: c });
      });
    });
    if (!dirty.length) return Promise.resolve(0);
    var chain = Promise.resolve();
    dirty.forEach(function (d) {
      chain = chain.then(function () { return toKey(d.s); }).then(function (ref) {
        d.ref = ref || '';
      });
    });
    return chain.then(function () {
      var byG = {};
      dirty.forEach(function (d) { (byG[d.g.id] = byG[d.g.id] || []).push(d); });
      Object.keys(byG).forEach(function (id) {
        var g = XZ.groupById(id);
        if (!g) return;
        byG[id].sort(function (a, b) { return b.i - a.i; }).forEach(function (d) {
          if (d.ref) g.cards[d.i] = d.ref;
          else g.cards.splice(d.i, 1);
        });
      });
      XZ.touch();
      return dirty.length;
    });
  };

  /* 读不出来的，说人话 */
  io.skipText = function (skipped) {
    var n = skipped && skipped.empty;
    return n ? n + ' 张空卡' : '';
  };

  /* ---------- 写库：合并键＝组名+分类+归属，卡按原文去重 ----------
     带字节的卡先落本机（IndexedDB），卡里只留 `idb:<key>`，所以要等 promise。
     图片一张一张排队落库，中途报进度（onProgress(done, total)）。 */
  io.merge = function (list, opts) {
    opts = opts || {};
    var scope = opts.scope || null;
    var cid = opts.contactId || XZ.contactId();
    var conflict = opts.conflict === 'skip' || opts.conflict === 'replace' ? opts.conflict : 'merge';
    var added = 0, made = 0, dropped = 0, replaced = 0, skipped = 0, done = 0, total = 0;
    /* 本次写库碰到的组（2026-12-04）：newIds＝这一回新建的组，ids＝所有收到卡的组
       （新建＋并进老组＋替换）。字卡库的「本次导入」标记靠这两格认人；
       跳过的组不算——它一个字都没动。 */
    var madeIds = [], touchedIds = [];
    var jobs = [];

    /* 先数一遍要落库的，进度条分母才稳 */
    (list || []).forEach(function (g) {
      (g && g.cards || []).forEach(function (c) {
        if (typeof c === 'string' && isBytes(c)) total++;
      });
    });

    (list || []).forEach(function (g) {
      if (!g || !g.cards || !g.cards.length) return;
      var sc = scope || (g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public'));
      /* 自家包保留原 owner；外部包的 contactId 是别站编号，一律落到当前这一位。
         XZ.contact 找不到会回落到第一位，不能拿它判「这位还在不在」。 */
      var owner = '';
      if (sc === 'own') {
        /* 认得出的归属就照它走（2026-12-31 二改）：不再只认 preserveOwners——
           导入页逐组选好的联系人、外部包里正好对得上现存联系人的编号都在 g.contactId
           里；认不出（别站编号/已删）才回落到这一批的 contactId。 */
        var keep = g.contactId &&
          XZ.contacts().some(function (c) { return c && c.id === g.contactId; });
        owner = keep ? g.contactId : cid;
      }
      var target = null;
      XZ.groups().forEach(function (x) {
        if (target) return;
        if (x.name !== g.name) return;
        if (x.category !== g.category) return;
        if ((x.scope || 'public') !== sc) return;
        if (sc === 'own' && (x.contactId || '') !== owner) return;
        target = x;
      });
      /* 同名冲突：跳过＝原组一个字不动；替换＝清掉原组的卡再按包里的写。 */
      if (target && conflict === 'skip') { skipped++; return; }
      if (target && conflict === 'replace') {
        target.cards = [];
        target.offCards = [];
        target.offFor = [];
        /* 替换同名组时，组级设置也跟着包走（恢复备份才是原样）。 */
        if (typeof g.theme === 'string') target.theme = g.theme;
        if (g.private !== undefined) target.private = !!g.private;
        if (g.ask !== undefined) target.ask = !!g.ask;
        if (g.off !== undefined) target.off = !!g.off;
        replaced++;
      }
      if (!target) {
        target = {
          id: XZ.uid('g'), name: g.name, category: g.category, scope: sc,
          contactId: owner, off: false, ask: !!g.ask,
          theme: typeof g.theme === 'string' ? g.theme : '', private: !!g.private,
          offCards: [], offFor: [],
          cards: []
        };
        XZ.groups().push(target);
        made++;
        madeIds.push(target.id);
      }
      /* 停用记账跟着备份回来（只认这一组里真有的卡）；外部包的这一格多半是空的。 */
      if (Array.isArray(g.offCards)) {
        if (!Array.isArray(target.offCards)) target.offCards = [];
        g.offCards.forEach(function (c) {
          if (typeof c === 'string' && (g.cards || []).indexOf(c) >= 0 && target.offCards.indexOf(c) < 0) target.offCards.push(c);
        });
      }
      /* 按联系人禁用只在自家包里认（联系人 id 换站就对不上了）。 */
      if (opts.preserveOwners && Array.isArray(g.offFor)) {
        if (!Array.isArray(target.offFor)) target.offFor = [];
        g.offFor.forEach(function (c) {
          if (typeof c === 'string' && c && target.offFor.indexOf(c) < 0) target.offFor.push(c);
        });
      }
      g.cards.forEach(function (c) {
        /* 带字节的卡不 trim：几 MB 的串每张复制一遍，几十张就是几十 MB 垃圾 */
        var s = (typeof c === 'string') ? c : String(c == null ? '' : c);
        if (!s) return;
        if (isBytes(s)) {
          jobs.push(toKey(s).then(function (ref) {
            done++;
            if (opts.onProgress) { try { opts.onProgress(done, total); } catch (e) {} }
            if (!ref) { dropped++; return; }        /* 太大 / 本机存不下：跳过，别退回 data */
            if (target.cards.indexOf(ref) >= 0) return;
            target.cards.push(ref);
            added++;
          }));
          return;
        }
        s = s.trim();
        if (!s) return;
        if (target.cards.indexOf(s) >= 0) return;
        target.cards.push(s);
        added++;
      });
      if (touchedIds.indexOf(target.id) < 0) touchedIds.push(target.id);
    });
    return Promise.all(jobs).then(function () {
      XZ.touch();
      return { added: added, made: made, dropped: dropped, replaced: replaced, skipped: skipped,
        ids: touchedIds, newIds: madeIds };
    });
  };

  /* ---------- 「我的」册写库（2026-11-20）：自家包里的 mine 格 ----------
     字节落本机换钥匙；归并键＝cat+组名（同名组并进去，卡按原文去重）。
     一张一张排队落库，进度走 opts.onProgress（跟 io.merge 同一口径）。 */
  io.mergeMine = function (list, opts) {
    opts = opts || {};
    var added = 0, dropped = 0, done = 0, total = 0;
    var jobs = [];
    (list || []).forEach(function (g) {
      (g && g.list || []).forEach(function (c) {
        if (typeof c === 'string' && isBytes(c)) total++;
      });
    });
    (list || []).forEach(function (g) {
      if (!g || !Array.isArray(g.list) || !g.list.length) return;
      /* 归并：cat+组名对上的现有组直接用；没有就现建一本 */
      var target = null;
      XZ.myStkGroups().forEach(function (x) {
        if (target) return;
        if (x.cat !== g.cat || x.name !== g.name) return;
        target = x;
      });
      if (!target) target = XZ.myStkAddGroup(g.cat, g.name);
      if (!target) return;
      g.list.forEach(function (c) {
        var s = (typeof c === 'string') ? c : String(c == null ? '' : c);
        if (!s) return;
        if (isBytes(s)) {
          jobs.push(toKey(s).then(function (ref) {
            done++;
            if (opts.onProgress) { try { opts.onProgress(done, total); } catch (e) {} }
            if (!ref) { dropped++; return; }
            if (target.list.indexOf(ref) >= 0) return;
            target.list.push(ref);
            added++;
          }));
          return;
        }
        s = s.trim();
        if (!s) return;
        if (target.list.indexOf(s) >= 0) return;
        target.list.push(s);
        added++;
      });
    });
    return Promise.all(jobs).then(function () {
      if (added) XZ.touch();
      return { added: added, dropped: dropped };
    });
  };

  /* ---------- 抽屉写库（2026-12-04） ----------
     包的组引用只有名字/分类/书/归属，没有 id；落库后按这四样找回本地新组。
     已有同名抽屉就并进去，不覆盖用户在这台机器上的模式与当前抽屉。 */
  io.mergeDrawers = function (pack, opts) {
    if (!pack || typeof pack !== 'object') return 0;
    opts = opts || {};
    var fallback = opts.contactId || XZ.contactId();
    function ownerOf(cid) {
      var id = String(cid || '');
      if (!id) return fallback;
      if (!opts.preserveOwners) return fallback;
      /* XZ.contact 找不到会回落到第一位，别拿它判「这位还在不在」。 */
      var exists = XZ.contacts().some(function (c) { return c && c.id === id; });
      return exists ? id : fallback;
    }
    function findGid(ref) {
      if (!ref || typeof ref !== 'object' || typeof ref.name !== 'string') return '';
      var sc = ref.scope === 'own' ? 'own' : (ref.scope === 'mass' ? 'mass' : 'public');
      var owner = sc === 'own' ? ownerOf(ref.contactId) : '';
      var hit = null;
      XZ.groups().forEach(function (g) {
        if (hit) return;
        if ((g.name || '') !== ref.name) return;
        if (g.category !== ref.category) return;
        if ((g.scope || 'public') !== sc) return;
        if (sc === 'own' && (g.contactId || '') !== owner) return;
        hit = g;
      });
      return hit ? hit.id : '';
    }
    function applyOne(scope, cid, pc) {
      if (!pc || typeof pc !== 'object' || !Array.isArray(pc.list)) return 0;
      var cfg = XZ.drawerCfg(scope, cid);
      var hadCustom = cfg.list.some(function (d) { return !d.all; });
      var byName = {};
      cfg.list.forEach(function (d) { if (!d.all) byName[d.name] = d; });
      var made = 0, changed = false;
      pc.list.forEach(function (raw) {
        if (!raw || raw.all) return;
        var name = String(raw.name || '').trim().slice(0, 12) || '新抽屉';
        var groups = [], cards = [];
        (Array.isArray(raw.groups) ? raw.groups : []).forEach(function (ref) {
          var gid = findGid(ref);
          if (gid && groups.indexOf(gid) < 0) groups.push(gid);
        });
        (Array.isArray(raw.cards) ? raw.cards : []).forEach(function (x) {
          if (!x || !x.g) return;
          var gid = findGid(x.g);
          var t = typeof x.t === 'string' ? x.t : '';
          if (!gid || !t || groups.indexOf(gid) >= 0) return;
          var g = XZ.groupById(gid);
          if (!g || (g.cards || []).indexOf(t) < 0) return;
          if (!cards.some(function (c) { return c.g === gid && c.t === t; })) cards.push({ g: gid, t: t });
        });
        var d = byName[name];
        if (!d) {
          d = { id: XZ.uid('dw'), name: name, all: false, on: raw.on !== false, groups: [], cards: [] };
          cfg.list.push(d);
          byName[name] = d;
          made++;
        }
        groups.forEach(function (gid) { if (d.groups.indexOf(gid) < 0) d.groups.push(gid); });
        cards.forEach(function (x) {
          if (!d.cards.some(function (c) { return c.g === x.g && c.t === x.t; })) d.cards.push(x);
        });
        changed = true;
      });
      if (!changed) return 0;
      /* 哪怕只是往已有抽屉里并了几张卡（made=0），也得落一次盘。 */
      XZ.touch();
      /* 这台机器原来就有抽屉＝不动它的模式与当前抽屉，只并内容。 */
      if (!hadCustom) {
        cfg.mode = pc.mode === 'together' ? 'together' : 'switch';
        var act = null;
        cfg.list.forEach(function (d) { if (d.name === pc.active) act = d; });
        if (act) cfg.active = act.id;
        if (cfg.mode === 'together' && !cfg.list.some(function (d) { return d.on; })) cfg.list[0].on = true;
      }
      return made;
    }
    var made = applyOne('public', '', pack.public) + applyOne('mass', '', pack.mass);
    (Array.isArray(pack.own) ? pack.own : []).forEach(function (o) {
      if (!o || typeof o !== 'object') return;
      made += applyOne('own', ownerOf(o.cid), o.cfg);
    });
    if (made) XZ.touch();
    return made;
  };

  /* ---------- 出口 ---------- */
  function slim(g) {
    return {
      id: g.id, name: g.name, category: g.category,
      scope: g.scope || 'public', contactId: g.contactId || '',
      off: !!g.off, ask: !!g.ask,
      theme: typeof g.theme === 'string' ? g.theme : '', private: !!g.private,
      /* 单卡停用与按联系人禁用跟着备份走，别导回来全「复活」。 */
      offCards: Array.isArray(g.offCards) ? g.offCards.filter(function (c) {
        return typeof c === 'string' && (g.cards || []).indexOf(c) >= 0;
      }) : [],
      offFor: Array.isArray(g.offFor) ? g.offFor.filter(function (c) { return typeof c === 'string' && !!c; }) : [],
      cards: (g.cards || []).slice()
    };
  }

  /* 「我的」册（2026-11-20）导出：钥匙换回字节（expandGroups 同一课）。
     形状＝{ cat, name, list:[卡] }，id 不带走（导入按 cat+name 归并）。 */
  function expandMine(groups) {
    return Promise.all((groups || []).map(function (g) {
      return Promise.all((g.list || []).map(toBytes)).then(function (arr) {
        return { cat: g.cat, name: g.name, list: arr.filter(function (x) { return !!x; }) };
      });
    }));
  }

  /* 钥匙换回字节：导出的包里必须是真能搬走的 data URL，不是本机钥匙 */
  function expandGroups(groups) {
    return Promise.all((groups || []).map(function (g) {
      return Promise.all((g.cards || []).map(toBytes)).then(function (arr) {
        var o = {};
        Object.keys(g).forEach(function (k) { o[k] = g[k]; });
        o.cards = arr.filter(function (x) { return !!x; });
        return o;
      });
    }));
  }

  /* 一本书：{ lib, owners }——owners 与 lib 逐组对齐（言字卡的扩展字段，mochi 会忽略） */
  function buildScope(scope, groups) {
    var lib = { text: [], kaomoji: [], emoji: [], sticker: [], image: [], poke: [], voice: [] };
    var owners = {};
    (groups || []).forEach(function (g) {
      var gs = g.scope || 'public';
      /* 别的站只有公用/专属两本：大众并进公用那一本带走。 */
      if (scope === 'public' ? gs === 'own' : gs !== scope) return;
      var k = CAT2MOCHI[g.category];
      if (!k) return;
      var cards = (g.cards || []).slice();
      if (!cards.length) return;
      lib[k].push([g.name, cards]);
      owners[k] = owners[k] || [];
      owners[k].push(scope === 'own' ? (g.contactId || '') : '');
    });
    return { lib: lib, owners: owners };
  }

  function buildTxt(groups, scope) {
    var out = [];
    (groups || []).forEach(function (g) {
      var gs = g.scope || 'public';
      /* 单导公用时把大众一起带上；单导大众时只写大众。 */
      if (scope && (scope === 'public' ? gs === 'own' : gs !== scope)) return;
      /* TXT 只写得下字：带字节的三类与拍一拍留在 JSON 里 */
      if (g.category !== '主字卡' && g.category !== '颜文字' && g.category !== 'emoji') return;
      if (!g.cards || !g.cards.length) return;
      out.push('【' + (g.name || '未分组') + '】');
      g.cards.forEach(function (c) { out.push(c); });
      out.push('');
    });
    return out.join('\n');
  }

  /* ---------- 抽屉随自家包走（2026-12-04） ----------
     包里不能写组 id（换台机器 id 全变），组引用统一写成
     { name, category, scope, contactId }；导入落库后按这四样找回新组。 */
  function drawerRef(g) {
    return { name: g.name, category: g.category, scope: g.scope || 'public', contactId: g.contactId || '' };
  }
  function drawerPack(scope, cid, byId) {
    var cfg = XZ.drawerCfg(scope, cid);
    var owner = cid || '';
    var list = cfg.list.map(function (d) {
      if (d.all) return { name: '全部', all: true, on: d.on !== false, groups: [], cards: [] };
      var groups = [], cards = [];
      (d.groups || []).forEach(function (gid) {
        var g = byId[gid];
        if (!g || (g.scope || 'public') !== scope) return;
        if (scope === 'own' && (g.contactId || '') !== owner) return;
        groups.push(drawerRef(g));
      });
      (d.cards || []).forEach(function (x) {
        var g = byId[x.g];
        if (!g || (g.scope || 'public') !== scope) return;
        if (scope === 'own' && (g.contactId || '') !== owner) return;
        if (groups.some(function (r) { return r.name === g.name && r.category === g.category; })) return;
        cards.push({ g: drawerRef(g), t: x.t });
      });
      return { name: d.name, all: false, on: d.on !== false, groups: groups, cards: cards };
    });
    var active = '全部';
    for (var i = 0; i < cfg.list.length; i++) {
      if (cfg.list[i].id === cfg.active) { active = cfg.list[i].name; break; }
    }
    return { mode: cfg.mode === 'together' ? 'together' : 'switch', active: active, list: list };
  }
  function buildDrawers(gs) {
    var byId = {};
    (gs || []).forEach(function (g) { byId[g.id] = g; });
    var out = {
      public: drawerPack('public', '', byId),
      mass: drawerPack('mass', '', byId),
      own: []
    };
    var seen = {};
    (gs || []).forEach(function (g) {
      if ((g.scope || 'public') !== 'own') return;
      var cid = g.contactId || '';
      /* 未绑定的专属组不进任何人的抽屉，别把它认到「此刻这位」头上。 */
      if (!cid || seen[cid]) return;
      seen[cid] = 1;
      out.own.push({ cid: cid, cfg: drawerPack('own', cid, byId) });
    });
    return out;
  }

  /* 出口全是异步的：带字节的卡要把本机钥匙换回 data URL 才搬得走。
     pick（2026-12-03，用户：「导出选中…做成可勾选」）：可选 { ids:[组 id], mine:bool }。
     不给就照旧整本带走；给了就只写勾上的那些组，「我的」册按 pick.mine 决定
     （缺省 true——只有导出面板明确关掉它才不带）。 */
  io.emit = function (kind, scope, pick) {
    var pool = XZ.groups();
    if (pick && (Array.isArray(pick.ids) || (pick.cards && typeof pick.cards === 'object'))) {
      var ids = Array.isArray(pick.ids) ? pick.ids.map(String) : [];
      var want = new Set(ids), full = new Set(ids);
      var cardPick = (pick.cards && typeof pick.cards === 'object') ? pick.cards : null;
      if (cardPick) Object.keys(cardPick).forEach(function (k) { want.add(String(k)); });
      pool = pool.filter(function (g) { return want.has(String(g.id)); })
        .map(function (g) {
          if (!cardPick || full.has(String(g.id))) return g;
          var arr = cardPick[g.id];
          if (!Array.isArray(arr)) return g;
          var keep = {};
          arr.forEach(function (t) { keep[String(t)] = 1; });
          var o = {};
          Object.keys(g).forEach(function (k) { o[k] = g[k]; });
          o.cards = (g.cards || []).filter(function (c) { return keep[String(c)]; });
          return o;
        });
    }
    return expandGroups(pool).then(function (gs) {
      if (kind === 'xuzika') {
        /* 「我的」册跟着自家包走（2026-11-20）：言字卡/mochi 没这本书，不塞给它们。
           勾选导出时同样只按勾选走（pick.mine !== false）。 */
        var withMine = !pick || pick.mine !== false;
        return (withMine
          ? expandMine(XZ.myStkGroups ? XZ.myStkGroups() : [])
          : Promise.resolve(null)).then(function (mine) {
          var out = {
            app: 'xuzika-cards', v: 2, time: Date.now(),
            groups: gs.map(slim),
            drawers: buildDrawers(gs)
          };
          if (mine) out.mine = mine;
          return JSON.stringify(out, null, 2);
        });
      }
      if (kind === 'ordinal') {
        return JSON.stringify({ groups: gs.map(slim) }, null, 2);
      }
      if (kind === 'mochi-full') {
        var pub = buildScope('public', gs), own = buildScope('own', gs);
        var out = { app: 'mochi-ccfull', v: 1, scope: 'all', time: Date.now(), data: { ccPub: pub.lib, ccOwn: own.lib } };
        var hasOwner = Object.keys(own.owners).some(function (k) {
          return own.owners[k].some(function (id) { return !!id; });
        });
        if (hasOwner) out.ordOwners = own.owners;
        return JSON.stringify(out, null, 2);
      }
      if (kind === 'mochi-pub') return JSON.stringify(buildScope('public', gs).lib, null, 2);
      if (kind === 'mochi-own') return JSON.stringify(buildScope('own', gs).lib, null, 2);
      if (kind === 'txt') return buildTxt(gs, scope);
      return '';
    });
  };

  io.filename = function (kind, scope) {
    if (kind === 'xuzika') return '序字卡-字卡.json';
    if (kind === 'ordinal') return '言字卡-字卡.json';
    if (kind === 'mochi-full') return 'mochi自定义字卡全量.json';
    if (kind === 'mochi-pub') return 'mochi自定义字卡-公用.json';
    if (kind === 'mochi-own') return 'mochi自定义字卡-专属.json';
    if (kind === 'txt') return '序字卡-字卡-' + (scope === 'own' ? '专属' : (scope === 'mass' ? '大众' : '公用')) + '.txt';
    return '字卡.json';
  };

  io.mime = function (kind) {
    return kind === 'txt' ? 'text/plain' : 'application/json';
  };
})();
