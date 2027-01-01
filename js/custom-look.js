/* 序字卡 · 用户自定义聊天外观（2026-11-20）
   对应聊天美化里的「自己调」那一页：上传 CSS 文件、手写 CSS、上传字体、可视化微调。

   三条红线：
   1. 作用域只染聊天页（html .cx）与美化面板的预览（html .lk-pv）。用户写 .msg-bubble 不会
      漏到信箱/字卡库。想放全站要用户自己把范围拨到「整站」（那一档才不包 .cx）。
   2. @import 一律剥掉：它能拉外部样式表进来，绕过作用域与「数据只在本机」的承诺。
   3. 字体字节进 IndexedDB（键 customfont:user），settings 里只留 idb: 钥匙；
      整档导出不带字节，换机器读到空钥匙就自动清掉配置、退回出厂字体，不留死链。

   这条 <style> 跟装扮权限那套气泡方案（#xzBubCss）是两枚，互不覆盖；都在 head 里，
   用户这一枚后写、特异性也更高（html.xz-uc .cx ...），所以扳起来盖得住方案池。 */
(function () {
  var CSS_ID = 'xzCustomCSS';
  var FONT_ID = 'xzCustomFontCSS';
  var FONT_FAM = 'XZUserFont';
  var FONT_RAW_KEY = 'customfont:user';
  var MAX_CSS = 40000;
  /* 中文字体常见 8~20MB：旧 6MB 线把正常字体直接挡在外面（摩托罗拉 G100 传字体报「传不上去」）。 */
  var MAX_FONT = 40 * 1024 * 1024;

  /* 可视化微调：值只认这几档白名单，老档/手改档里的野值一律退回「随主题」。
     v 就是最终写进 CSS 的声明值，不拼字符串、不接受用户输入，杜绝样式注入。 */
  var TUNE = {
    pad: [
      { n: '随主题', v: '' }, { n: '紧', v: '8px 11px' },
      { n: '中', v: '11px 14px' }, { n: '松', v: '15px 19px' }
    ],
    fs: [
      { n: '随主题', v: '' }, { n: '小', v: '14px' }, { n: '中', v: '15px' },
      { n: '大', v: '17px' }, { n: '特大', v: '19px' }
    ],
    lh: [
      { n: '随主题', v: '' }, { n: '紧', v: '1.5' },
      { n: '中', v: '1.72' }, { n: '松', v: '1.95' }
    ],
    sh: [
      { n: '随主题', v: '' }, { n: '无', v: 'none' },
      { n: '浅', v: '0 1px 3px rgba(0,0,0,.07)' },
      { n: '深', v: '0 4px 16px rgba(0,0,0,.14)' }
    ],
    bd: [
      { n: '无', v: '' }, { n: '发丝', v: '1px solid var(--line-2)' },
      { n: '实线', v: '1px solid var(--text-4)' }
    ]
  };
  var TUNE_PROP = { pad: 'padding', fs: 'font-size', lh: 'line-height', sh: 'box-shadow', bd: 'border' };

  var fontUrl = ''; // CSS 里用的地址：新档是 Blob 的 objectURL，老档是 data URL
  var fontObjUrl = ''; // 自己创建的 objectURL，换/删/还原时收回

  /* 老档的 settings.look 整格会盖掉 defaults（load 是浅合并），custom 子字段要自己补。
     同 sound.js 的 sounds()：每次读都规整一遍，写侧只往这份对象写。 */
  function cfg() {
    var d = XZ.data;
    if (!d) return null;
    d.settings = d.settings || {};
    var L = d.settings.look;
    if (!L || typeof L !== 'object') L = d.settings.look = {};
    var c = L.custom;
    if (!c || typeof c !== 'object') c = L.custom = {};
    if (typeof c.on !== 'boolean') c.on = false;
    if (typeof c.css !== 'string') c.css = '';
    if (c.css.length > MAX_CSS) c.css = c.css.slice(0, MAX_CSS);
    /* 气泡改名迁移（2026-11-21）：存量手写 CSS 里的 .bub / --me-bg 这批旧名字
       改写成新名字（XZ.migrateBubCss，幂等）；改过的值随下一次 save 落档。 */
    if (XZ.migrateBubCss) c.css = XZ.migrateBubCss(c.css);
    if (typeof c.fontKey !== 'string') c.fontKey = '';
    if (typeof c.fontName !== 'string') c.fontName = '';
    if (typeof c.fontFmt !== 'string') c.fontFmt = 'woff2';
    if (typeof c.fontOn !== 'boolean') c.fontOn = true;
    if (c.scope !== 'site') c.scope = 'chat';
    /* 卡片吃不吃这段 CSS（2026-12-04）：默认全关——提问/问卷/占卜牌都有自己的
       纸卡排版，气泡那段一压上去整张卡就变形。哪一类点名打开才吃。 */
    if (!c.cards || typeof c.cards !== 'object') c.cards = {};
    if (XZ.CARD_BUB) XZ.CARD_BUB.forEach(function (p) {
      if (typeof c.cards[p.k] !== 'boolean') c.cards[p.k] = false;
    });
    if (!c.tw || typeof c.tw !== 'object') c.tw = {};
    Object.keys(TUNE).forEach(function (k) {
      var v = c.tw[k], ok = false;
      TUNE[k].forEach(function (o) { if (o.v === v) ok = true; });
      if (!ok) c.tw[k] = '';
    });
    return c;
  }

  /* @import 能把外部样式表拖进来——既破作用域也破「不上传」的承诺，剥掉。
     顺带抹掉 </style>（虽然 textContent 不会解析它，留着只会让人起疑）。 */
  function cleanCss(s) {
    return String(s || '')
      .replace(/@import\s+[^;]+;/gi, '')
      .replace(/<\/?style[^>]*>/gi, '')
      .slice(0, MAX_CSS);
  }

  /* 2026-12-03（iQOO Neo7 APK 用户：「美化设置里调整字号没有任何反应」）：
     `fs` 这一档**不再**写成 `.msg-bubble{font-size:…}`。那条规则的特异性
     （html.xz-uc .cx .msg-bubble）高过气泡页滑杆写的 --chat-f，只要用户点过
     「自己调 → 气泡字号」，气泡页那根滑杆就永远被盖住——读数变了、字不动。
     字号只留一个真源：look.ext.fs（气泡页第一行滑杆）。老档里的 tw.fs 在
     boot 时搬进 look.ext.fs（见 migrateFs），这里只负责别再吐 CSS。 */
  var TUNE_CSS_SKIP = { fs: 1 };
  function tuneCss(c) {
    var decl = '';
    Object.keys(TUNE).forEach(function (k) {
      if (TUNE_CSS_SKIP[k]) return;
      var v = c.tw[k];
      if (v) decl += TUNE_PROP[k] + ':' + v + ';';
    });
    return decl;
  }

  function fmtFromMime(type) {
    var t = String(type || '').toLowerCase();
    if (/woff2/.test(t)) return 'woff2';
    if (/woff/.test(t)) return 'woff';
    if (/ttf|truetype/.test(t)) return 'truetype';
    if (/otf|opentype/.test(t)) return 'opentype';
    return '';
  }
  function fmtOf(name, type) {
    var m = /\.(woff2|woff|ttf|otf)$/i.exec(name || '');
    if (m) {
      var e = m[1].toLowerCase();
      return e === 'ttf' ? 'truetype' : e === 'otf' ? 'opentype' : e;
    }
    return fmtFromMime(type);
  }
  /* 有些文件管理器/内容提供方给回来的名字不带后缀，按文件头前 4 字节认字体格式。 */
  function fmtSniff(u8) {
    if (!u8 || u8.length < 4) return '';
    var a = u8[0], b = u8[1], c = u8[2], d = u8[3];
    if (a === 0x77 && b === 0x4F && c === 0x46 && d === 0x32) return 'woff2';
    if (a === 0x77 && b === 0x4F && c === 0x46 && d === 0x46) return 'woff';
    if (a === 0x4F && b === 0x54 && c === 0x54 && d === 0x4F) return 'opentype';
    if ((a === 0 && b === 1 && c === 0 && d === 0) ||
        (a === 0x74 && b === 0x72 && c === 0x75 && d === 0x65)) return 'truetype';
    if (a === 0x74 && b === 0x74 && c === 0x63 && d === 0x66) return 'truetype';
    return '';
  }
  function mimeOfFmt(fmt) {
    return fmt === 'woff2' ? 'font/woff2' : fmt === 'woff' ? 'font/woff'
      : fmt === 'opentype' ? 'font/otf' : 'font/ttf';
  }
  function setFontUrl(url, isBlob) {
    var old = fontObjUrl;
    fontUrl = url || '';
    fontObjUrl = isBlob ? fontUrl : '';
    if (old && old !== fontUrl) { try { URL.revokeObjectURL(old); } catch (e) {} }
  }
  function revokeFontUrl() {
    if (fontUrl && fontUrl.indexOf('blob:') === 0) { try { URL.revokeObjectURL(fontUrl); } catch (e) {} }
    fontObjUrl = '';
    fontUrl = '';
  }
  /* 读字体字节：优先 Blob.arrayBuffer()，不靠个别 WebView 会失败/卡死的
     FileReader.readAsDataURL（2026-12-19 摩托罗拉 G100 传字体卡住）；
     老环境退回 readAsArrayBuffer 并带 10 秒超时，绝不把面板挂死。 */
  function fontBytes(file) {
    function viaFR() {
      return new Promise(function (res) {
        var r;
        try { r = new FileReader(); } catch (e) { res(null); return; }
        var fin = false;
        function end(v) { if (fin) return; fin = true; res(v); }
        var timer = setTimeout(function () { try { r.abort(); } catch (e) {} end(null); }, 10000);
        r.onload = function () { clearTimeout(timer); end(r.result ? new Uint8Array(r.result) : null); };
        r.onerror = function () { clearTimeout(timer); end(null); };
        r.onabort = function () { clearTimeout(timer); end(null); };
        try { r.readAsArrayBuffer(file); } catch (e) { clearTimeout(timer); end(null); }
      });
    }
    if (file && typeof file.arrayBuffer === 'function') {
      return Promise.resolve(file.arrayBuffer()).then(function (buf) {
        return new Uint8Array(buf);
      }, function () { return viaFR(); });
    }
    return viaFR();
  }

  function putTag(id, css) {
    var tag = document.getElementById(id);
    if (!tag) {
      tag = document.createElement('style');
      tag.id = id;
      document.head.appendChild(tag);
    }
    if (tag.__css === css) return; // 幂等：没变就不碰 DOM，避免输入时反复重排
    tag.__css = css;
    tag.textContent = css;
  }

  XZ.CustomLook = {};

  XZ.CustomLook.cfg = cfg;
  XZ.CustomLook.TUNE = TUNE;
  XZ.CustomLook.MAX_CSS = MAX_CSS;
  XZ.CustomLook.MAX_FONT = MAX_FONT;
  XZ.CustomLook.FONT_FAM = FONT_FAM;
  /* 传 .css 文件读进来时先过这一道（剥 @import／截长），别让外部样式表绕过作用域。 */
  XZ.CustomLook.cleanCss = cleanCss;

  /* 生成两条样式：font 是全局 @font-face（只定义字体名，不染元素）；
     main 是用户 CSS＋微调，按范围包作用域。 */
  XZ.CustomLook.build = function () {
    var c = cfg();
    if (!c || !c.on) return { main: '', font: '' };

    var font = '';
    if (fontUrl && c.fontOn) {
      font = "@font-face{font-family:'" + FONT_FAM + "';src:url(\"" + fontUrl +
        "\") format('" + c.fontFmt + "');font-display:swap}\n";
    }

    var raw = '';
    var decl = tuneCss(c);
    if (decl) raw += '.msg-bubble{' + decl + '}\n';
    if (c.css) {
      /* 网页聊天模板的 .me/.friend/.bubble 先改成本站结构，再包作用域（2026-12-04）。 */
      var ucss = cleanCss(c.css);
      raw += (XZ.compatBubCss ? XZ.compatBubCss(ucss) : ucss) + '\n';
    }
    /* 上传字体那条单独一份：卡片不吃气泡 CSS，但「全聊天都用这个字体」是另一件事，
       卡片里的字照旧跟着换（卡片自己的标题/题面另有字体，不受影响）——
       所以这一条不挂卡片豁免。 */
    var fontRule = (fontUrl && c.fontOn)
      ? ".msg-bubble{font-family:'" + FONT_FAM + "',var(--f-sans)}\n" : '';

    if (!raw && !fontRule) return { main: '', font: font };

    /* 卡片豁免（2026-12-04）：用户 CSS 与格子微调压到卡片上会把纸卡挤歪，
       默认只挂在普通气泡上；哪类卡点头打开才吃（settings.look.custom.cards）。 */
    var guard = XZ.cardBubGuard ? XZ.cardBubGuard() : '';
    /* 本机气泡透明度滑杆主动调低时，连用户自己写的 CSS 底色一起叠乘；
       100%（出厂）＝原样保留作者写法。 */
    var op = XZ.bubOpPct ? XZ.bubOpPct() : '';
    var scopes = c.scope === 'site'
      ? ['html.xz-uc.xz-uc']                         // 整站：两枚类够压过 .msg.msg-out .msg-bubble
      : ['html.xz-uc .cx', 'html.xz-uc .lk-pv'];     // 聊天＋预览，各包一份
    var main = '';
    scopes.forEach(function (s) {
      if (XZ.scopeRules) {
        if (raw) main += XZ.scopeRules(raw, s, guard, op) + '\n';
        if (fontRule) main += XZ.scopeRules(fontRule, s) + '\n';
      } else {
        // core 没暴露时的兜底（不该发生，但不让样式全丢）
        main += raw + '\n' + fontRule + '\n';
      }
    });
    return { main: main, font: font };
  };

  XZ.CustomLook.apply = function () {
    var b = XZ.CustomLook.build();
    var root = document.documentElement;
    if (root.classList) root.classList.toggle('xz-uc', !!(b.main || b.font));
    putTag(CSS_ID, b.main);
    putTag(FONT_ID, b.font);
  };

  /* 启动补字体：IDB 是异步的，先把 CSS 上墙（微调与手写样式不等它），字节回来再补一发。
     换机器整档导入时钥匙还在、字节不在——读到空就把钥匙与名字清掉，别留死链。 */
  XZ.CustomLook.boot = function () {
    var c = cfg();
    /* 老档迁移（2026-12-03）：tw.fs 曾是「自己调」写死的一档字号，现在字号只认
       look.ext.fs（气泡页滑杆）。把老值搬过去一次——ext.fs 已经填过就不覆盖
       （那说明用户后来在气泡页调过，气泡页是新的真源）。搬完清空 tw.fs，
       下一次 save 落档；面板读数与聊天页从此同一份账。 */
    if (c && c.tw && c.tw.fs) {
      var m = /^(\d+(?:\.\d+)?)px$/.exec(c.tw.fs);
      var L = XZ.data && XZ.data.settings && XZ.data.settings.look;
      if (m && L) {
        L.ext = (L.ext && typeof L.ext === 'object' && !Array.isArray(L.ext)) ? L.ext : {};
        if (typeof L.ext.fs !== 'number' || !isFinite(L.ext.fs)) L.ext.fs = Math.round(+m[1]);
        try { if (XZ.save) XZ.save(); } catch (e) {}
        try { if (XZ.applyLook) XZ.applyLook(); } catch (e) {}
      }
      c.tw.fs = '';
    }
    XZ.CustomLook.apply();
    if (!c || !c.fontKey || !XZ.idbGet) return;
    var k = c.fontKey.indexOf(XZ.IDB_PREFIX) === 0
      ? c.fontKey.slice(XZ.IDB_PREFIX.length) : c.fontKey;
    Promise.resolve(XZ.idbGet(k, true)).then(function (v) {
      if (typeof v === 'string' && v.indexOf('data:') === 0) {
        setFontUrl(v, false);
      } else if (typeof Blob !== 'undefined' && v instanceof Blob) {
        var obj = '';
        try { if (typeof URL !== 'undefined' && URL.createObjectURL) obj = URL.createObjectURL(v); } catch (e) {}
        if (!obj) { c.fontKey = ''; c.fontName = ''; XZ.save(); XZ.CustomLook.apply(); return; }
        setFontUrl(obj, true);
        var fm = fmtFromMime(v.type);
        if (fm && c.fontFmt !== fm) { c.fontFmt = fm; XZ.save(); }
      } else { c.fontKey = ''; c.fontName = ''; XZ.save(); }
      XZ.CustomLook.apply();
    }).catch(function () {
      c.fontKey = ''; c.fontName = ''; XZ.save(); XZ.CustomLook.apply();
    });
  };

  XZ.CustomLook.uploadFont = function (file) {
    var c = cfg();
    if (!c || !file) return Promise.resolve(false);
    if (file.size > MAX_FONT) return Promise.resolve(false);
    if (!XZ.idbSet) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var done = function (ok) { resolve(!!ok); };
      fontBytes(file).then(function (u8) {
        if (!u8 || !u8.length || u8.length > MAX_FONT) return done(false);
        var fmt = fmtOf(file.name, file.type) || fmtSniff(u8);
        if (!fmt) return done(false);
        var blob = new Blob([u8], { type: mimeOfFmt(fmt) });
        return Promise.resolve(XZ.idbSet(FONT_RAW_KEY, blob)).then(function () {
          var obj = '';
          try { if (typeof URL !== 'undefined' && URL.createObjectURL) obj = URL.createObjectURL(blob); } catch (e) {}
          if (!obj) return done(false);
          setFontUrl(obj, true);
          c.fontKey = XZ.IDB_PREFIX + FONT_RAW_KEY;
          c.fontName = file.name || ('上传的字体.' + (fmt === 'truetype' ? 'ttf' : fmt === 'opentype' ? 'otf' : fmt));
          c.fontFmt = fmt;
          c.fontOn = true;
          c.on = true; // 传了就该看得见；页底「用这套」跟着现身并打开，别让人以为没生效
          try { XZ.save(); } catch (e) {}
          try { XZ.CustomLook.apply(); } catch (e) {}
          done(true);
        }, function () { done(false); });
      });
    });
  };

  XZ.CustomLook.clearFont = function () {
    var c = cfg();
    revokeFontUrl();
    if (c) { c.fontKey = ''; c.fontName = ''; c.fontFmt = 'woff2'; }
    try { if (XZ.idbDel) XZ.idbDel(FONT_RAW_KEY); } catch (e) {}
    XZ.save();
    XZ.CustomLook.apply();
  };

  /* 还原出厂：开关、CSS、微调、字体全清。给整页面板那枚「全部还原」用。
     keepFont（2026-12-07 四改）：只停用字体、**不删字节**。给「美化设置 → 恢复默认气泡」
     用——那个动作的本意是「样子回到出厂」，删字节是「移除字体」那一枚的事；
     分开以后「恢复默认」才能整份撤销（字节删了就还不回来了）。 */
  XZ.CustomLook.reset = function (keepFont) {
    var c = cfg();
    if (!c) return;
    c.on = false; c.css = ''; c.scope = 'chat'; c.tw = {}; c.cards = {};
    if (keepFont) {
      c.fontOn = false;
    } else {
      revokeFontUrl();
      try { if (XZ.idbDel) XZ.idbDel(FONT_RAW_KEY); } catch (e) {}
      c.fontKey = ''; c.fontName = ''; c.fontFmt = 'woff2'; c.fontOn = true;
    }
    XZ.save();
    XZ.CustomLook.apply();
  };

  /* ================= 自由 CSS 的第二本账：卡片 / 其它页面（2026-12-08） =================
     为什么不是塞进上面那只 `custom.css`：
       · 那只框一条作用域（聊天页或整站），写好的一段没法同时「只给卡片」又
         「只给信箱」；用户要的是按面各写各的，不是再学一套作用域语法。
       · 卡片本来就被人为豁免（core 的 cardBubGuard）——气泡 CSS 默认压不到
         提问/问卷/占卜/擦雾/邀请这五张卡上，所以卡片需要**自己的一条通道**。
     存哪儿：settings.look.css（全局默认）← lookByCid[cid].css（这一位的覆盖），
     与外观那几组同一套「全部 / 只改这一位」语义（core 的 LOOK_GROUPS 已收 css）。
        { card: '<css>', pages: { letter: '<css>', cards: '<css>', … } }
     ⚠ 页面键是 `body[data-view="…"]` 上那个名字（app.js 路由写的），不是地址串；
       写错键＝这段没上墙，所以面板只让从一张表里选，不让手打。
     ⚠ 作用域一律带 `html.xz-uc`（那是两只框共用的总闸）；本层自己也会在
       有内容时把 `xz-uc` 挂上——不然只写卡片 CSS、气泡那段空着，选择器全不命中。 */
  var EXTRA_ID = 'xzExtraCSS';
  var MAX_EXTRA = 20000;
  /* 五张卡的根类（与 core 的 CARD_BUB 同一份名单；改类名要两边一起改）。
     「只写声明、没写选择器」时包成这一串——一条内距/圆角五张卡一起吃到。 */
  var CARD_ROOT = '.askc,.svyc,.divine,.calmc,.invitec';

  function cssOf(cid) {
    var L = null;
    try { L = XZ.lookOf ? XZ.lookOf(cid || XZ.contactId()) : null; } catch (e) { L = null; }
    var g = (L && L.css && typeof L.css === 'object' && !Array.isArray(L.css)) ? L.css : {};
    var out = { card: '', pages: {} };
    if (typeof g.card === 'string') out.card = cleanCss(g.card).slice(0, MAX_EXTRA);
    var p = (g.pages && typeof g.pages === 'object' && !Array.isArray(g.pages)) ? g.pages : {};
    Object.keys(p).forEach(function (k) {
      if (typeof p[k] !== 'string') return;
      var v = cleanCss(p[k]).slice(0, MAX_EXTRA);
      if (v.trim()) out.pages[k] = v;
    });
    return out;
  }

  /* 没写选择器、只写声明的一段：包成卡片的根（同 compatBubCss 那条口径）。 */
  function wrapBare(css, sel) {
    var probe = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (probe && probe.indexOf('{') < 0 && probe.indexOf(':') >= 0) return sel + '{' + probe + '}';
    return String(css || '');
  }

  function buildExtra(cid) {
    /* ⚠ 必须是 XZ.scopeRules：它在 core.js 里，本文件没有同名局部函数
       （早先写成裸 scopeRules，直接 ReferenceError，整段样式没上墙）。 */
    var SR = (XZ && XZ.scopeRules) ? XZ.scopeRules : null;
    if (!SR) return '';
    var g = cssOf(cid), out = '';
    /* ⚠ 结构坏掉的一段**整段不上墙**（2026-12-08 二改）：CSS 解析器遇到
       「没有块的 prelude」（例如页面那格只写了 `padding:8px`）会把**紧跟其后的那条规则**
       一起吞掉——一段写坏的页面 CSS 能把后面另一页的规则也带走，而用户只看到
       「都没生效」。面板那边已经用 cssWarn 指到行号，这里就别把毒放进来。
       卡片排在最前，写坏会把后面的页面规则全吞掉，所以同样要过这一道。 */
    if (g.card && !cssWarn(g.card, 'card')) {
      var c = wrapBare(g.card, CARD_ROOT);
      /* 聊天页、网页版小窗、面板里的卡片预览，各包一份。 */
      out += SR(c, 'html.xz-uc .cx') + '\n';
      out += SR(c, 'html.xz-uc #xzWebFloat') + '\n';
      out += SR(c, 'html.xz-uc .lk-cc-pv') + '\n';
    }
    Object.keys(g.pages).forEach(function (v) {
      if (cssWarn(g.pages[v], 'page')) return;
      /* 整站档那枚双类（html.xz-uc.xz-uc）的写法与上面 custom.css 的整站档同一口径：
         抬一格特异性，才压得住各页自己写死的底色/圆角。
         ⚠ 用前缀 `^=`（2026-12-08 二改）：`data-view` 记的是**完整路由名**，
           监视某位是 `watch/contact`、
           通话明细 `records/calls`——精确 `=` 只命中主页，子页一个字都吃不到。
           前缀匹配让「写一次 watch」覆盖整族；键都是我们自己列出来的，不会误伤。 */
      out += SR(g.pages[v], 'html.xz-uc.xz-uc body[data-view^="' + v + '"]') + '\n';
    });
    return out;
  }

  /* 总闸：两只框任意一边有内容就要挂 xz-uc（`html.xz-uc` 是所有作用域的前缀）。 */
  function syncClass() {
    var root = document.documentElement;
    if (!root.classList) return;
    var has = false;
    try { has = !!buildExtra().trim(); } catch (e) { has = false; }
    if (has) root.classList.add('xz-uc');
    else {
      var b = XZ.CustomLook.build();
      root.classList.toggle('xz-uc', !!(b.main || b.font));
    }
    /* 自己写了气泡 CSS 并启用时，让冬季霜玻璃/天气主题背景让位——
       用户 CSS 的 background 才能真正上墙（只传字体、没写气泡 CSS 时不碰）。 */
    try {
      var cur = cfg();
      var ownCss = !!(cur && cur.on && String(cur.css || '').trim());
      if (ownCss) root.setAttribute('data-user-css', '1');
      else root.removeAttribute('data-user-css');
    } catch (e) {}
  }

  /* 轻量校验（2026-12-08 二改）：写错一段 CSS 时，浏览器**静默**丢掉整条规则，
     用户只看到「写了没反应」。这里只做三件不猜语义的事：
       ① 括号配平（少 `}` / 多 `}`，报到行号）；
       ② `@import`（cleanCss 会剥掉，写了等于没写）；
       ③ 页面那一格只写声明、没写选择器（那只框不像卡片会帮你包一层）。
     返回 null＝没问题，否则 {line, msg}。⚠ 这不是 CSS 解析器：语法再怪也照旧交给浏览器，
     这里只抓「一定会失效、而且用户看不出为什么」的那几种。 */
  function lineAt(src, idx) {
    var n = 1;
    for (var i = 0; i < idx && i < src.length; i++) if (src[i] === '\n') n++;
    return n;
  }
  function cssWarn(css, kind) {
    var s = String(css || '');
    if (!s.trim()) return null;
    /* 注释按等长空格抹掉（保留换行），行号才不会漂。 */
    var clean = s.replace(/\/\*[\s\S]*?\*\//g, function (m) { return m.replace(/[^\n]/g, ' '); });
    var imp = clean.search(/@import\b/i);
    if (imp >= 0) return { line: lineAt(clean, imp), msg: '@import 会被剥掉，这一条不会生效' };
    var depth = 0, outerLine = 0, line = 1;
    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      if (ch === '\n') { line++; continue; }
      if (ch === '{') { if (depth === 0) outerLine = line; depth++; }
      else if (ch === '}') {
        depth--;
        if (depth < 0) return { line: line, msg: '第 ' + line + ' 行多了一个 }' };
      }
    }
    if (depth > 0) return { line: outerLine, msg: '第 ' + outerLine + ' 行的 { 没有闭合' };
    if (kind === 'page') {
      var probe = clean.replace(/\s+/g, ' ').trim();
      if (probe.indexOf('{') < 0 && probe.indexOf(':') >= 0) {
        return { line: 1, msg: '这一格要写选择器，例如 .tb-title{letter-spacing:2px}' };
      }
    }
    return null;
  }

  XZ.LookCss = {
    MAX: MAX_EXTRA,
    CARD_ROOT: CARD_ROOT,
    of: cssOf,
    /* 与气泡那段同一个清洗口（剥 @import、截长）；两只新框传文件时也走它。 */
    cleanCss: cleanCss,
    /* 写错提示：见 cssWarn。app.js 在字数旁边显示，量具也用它。 */
    warn: cssWarn,
    /* kind='card' 或 kind='page'（后者要 key＝页面名）。
       scope 与外观那些控件同一副：改「全部」写全局默认并摘掉这一位的旧覆盖。 */
    set: function (kind, key, val, cid) {
      var cidNow = cid || (XZ.contactId ? XZ.contactId() : '');
      var L = (XZ.data && XZ.data.settings && XZ.data.settings.look) || {};
      var scope = (L.lookScope === 'one') ? 'one' : 'all';
      var txt = cleanCss(val).slice(0, MAX_EXTRA);
      var patch = {};
      var dropKey = (kind === 'card') ? 'card' : ('pages.' + key);
      if (scope === 'all' && XZ.lookDropBy) { try { XZ.lookDropBy(cidNow, 'css', [dropKey]); } catch (e) {} }
      patch[dropKey] = txt;
      XZ.lookSet(cidNow, scope, 'css', patch);
      XZ.LookCss.apply(cidNow);
    },
    build: buildExtra,
    apply: function (cid) {
      putTag(EXTRA_ID, buildExtra(cid));
      syncClass();
    },
    has: function (cid) { return !!buildExtra(cid).trim(); }
  };
  /* 气泡那段变化时（传文件、清空、开关）也要重算总闸——它自己那条 apply 里已经
     算过；这里把 `xz-uc` 的判据统一收进 syncClass，避免两边各 toggle 一次打架。 */
  XZ.CustomLook.apply = function () {
    var b = XZ.CustomLook.build();
    putTag(CSS_ID, b.main);
    putTag(FONT_ID, b.font);
    syncClass();
    /* 卡片开关开着时给玻璃卡片整组让位（见 core.js syncCardGuardAttr）。 */
    try { if (XZ.syncCardGuardAttr) XZ.syncCardGuardAttr(); } catch (e) {}
  };
})();

/* ===================== 美化设置增强层（2026-12-04） =====================
   这一层不改 app.js 的面板模板，只在面板打开后用 DOM 收口：
     ① 气泡页按「字号／样式／颜色／形状／时间戳／头像」收成可折叠卡片；
     ② 「气泡样式」一张卡放一组配色预设（一键换两侧，含随主题）；
     ③ 预览补一进一出真气泡、可收起、点气泡/时间/头像跳到对应卡片；
     ④ 每张卡片头上一枚 ↺，只还原这一组，并给一枚「撤销」。
   ⚠ 原有 id / data-* / 行结构一个不改：关掉这一层，面板照旧能用；量具照旧下钩。 */
(function () {
  'use strict';
  var XZ = window.XZ;
  if (!XZ) return;

  /* 配色预设：名字、我的、TA。都是浅底深字/深底白字成对给，不会读不清。
     第一枚「随主题」＝清掉自选色，回到色板与主题那一档。 */
  var PRESETS = [
    { id: 'theme', n: '随主题', me: null, meInk: null, ta: null, taInk: null },
    { id: 'mochi', n: '墨白', me: '#111111', meInk: '#ffffff', ta: '#ffffff', taInk: '#111111' },
    { id: 'sakura', n: '樱花粉', me: '#ffd6e0', meInk: '#7a2233', ta: '#ffffff', taInk: '#111111' },
    { id: 'mist', n: '雾霭蓝', me: '#d6e4ff', meInk: '#1a56db', ta: '#ffffff', taInk: '#111111' },
    { id: 'mint', n: '薄荷绿', me: '#d8f5e0', meInk: '#146c43', ta: '#ffffff', taInk: '#111111' },
    { id: 'cream', n: '奶油黄', me: '#fff3d6', meInk: '#8a5a00', ta: '#ffffff', taInk: '#111111' },
    { id: 'lilac', n: '淡紫', me: '#e8dcff', meInk: '#5b3fb0', ta: '#ffffff', taInk: '#111111' },
    { id: 'peach', n: '暖橘', me: '#ffdcc0', meInk: '#9a4a10', ta: '#ffffff', taInk: '#111111' },
    { id: 'charcoal', n: '炭灰', me: '#3a3a3a', meInk: '#ffffff', ta: '#ffffff', taInk: '#111111' }
  ];
  var OPEN_DEF = { fs: true, font: true, css: true, cardcss: true, preset: true, color: true, shape: false, time: false, group: false, av: false };
  /* 大小与圆角快选：照网页聊天里那三档内距、四档圆角来；「标准」跟出厂一致。
     滑杆仍保留——快选只是把常用的几档摆出来，两者写的是同一份 ext.pad / ext.radius。 */
  var QPAD = [[10, '紧凑'], [14, '标准'], [18, '宽松']];
  var QRAD = [[6, '小'], [12, '标准'], [18, '大'], [28, '特圆']];
  var SUM_DEF = { fs: '', font: '', css: '', cardcss: '', pagecss: '', preset: '', color: '', shape: '', time: '', group: '', av: '' };
  var KEYS = {
    fs: { ext: ['fs', 'textAdj'] },
    preset: { me: null, ta: null, cust: ['meBg', 'meInk', 'taBg', 'taInk'] },
    color: { me: null, ta: null, cust: ['meBg', 'meInk', 'taBg', 'taInk'] },
    shape: { ext: ['pad', 'radius', 'opacity'], qstyle: null },
    time: { ext: ['tstyle', 'tink', 'tdx', 'tdy'] },
    group: { ext: ['msgGroup', 'msgGroupMin'] },
    av: { ext: ['avShape'] }
  };
  var TSTYLE = { under: '气泡下方', 'under-av': '头像下方', pill: '时间胶囊', float: '悬浮', center: '上方居中', divider: '分隔线', hidden: '隐藏' };

  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function same(a, b) {
    return String(a || '').toLowerCase() === String(b || '').toLowerCase();
  }
  function openMap() {
    try { var m = JSON.parse(ls('xz-lk-open', '{}')); return (m && typeof m === 'object') ? m : {}; } catch (e) { return {}; }
  }
  function isOpen(k) {
    var m = openMap();
    return typeof m[k] === 'boolean' ? m[k] : !!OPEN_DEF[k];
  }
  function setOpen(k, v) {
    var m = openMap();
    m[k] = !!v;
    lsSet('xz-lk-open', JSON.stringify(m));
  }
  function last(sel) {
    var list = document.querySelectorAll(sel);
    return list.length ? list[list.length - 1] : null;
  }

  /* 写一格：跟 app.js 面板同一口径（改全部时顺手摘掉这一位的同名覆盖）。 */
  function write(group, patch) {
    var cid = XZ.contactId();
    var scope = (XZ.data.settings.look.lookScope === 'one') ? 'one' : 'all';
    if (scope === 'all' && XZ.lookDropBy) {
      var keys = (patch && typeof patch === 'object' && !Array.isArray(patch)) ? Object.keys(patch) : null;
      XZ.lookDropBy(cid, group, keys);
    }
    XZ.lookSet(cid, scope, group, patch);
    XZ.applyLook(cid);
  }
  function reopen() {
    var hasTabs = !!(document.querySelector('.sheet-bd #lkTabs'));
    /* 卡片头 ↺ / 快选写完之后重开一次：把滚动位置带回来（2026-12-07 二改）。 */
    if (XZ.lkKeepScroll) { try { XZ.lkKeepScroll(); } catch (e) {} }
    try { XZ.closeSheet(); } catch (e) {}
    if (hasTabs) XZ.openBeautySettings();
    else XZ.openBeautySettings('bub');
  }

  function activePreset(CU) {
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i];
      if (p.id === 'theme') {
        if (!(CU.meBg || CU.meInk || CU.taBg || CU.taInk)) return p;
      } else if (same(CU.meBg, p.me) && same(CU.meInk, p.meInk) &&
        same(CU.taBg, p.ta) && same(CU.taInk, p.taInk)) {
        return p;
      }
    }
    return null;
  }

  /* ---- 卡片头：标题包成一段、右侧放摘要 + ↺ + 折角 ---- */
  function titleOf(sec) {
    var s = '';
    [].slice.call(sec.childNodes).forEach(function (n) {
      if (n.nodeType === 3) s += n.nodeValue;
    });
    return s.replace(/\s+/g, ' ').trim();
  }
  function makeHead(sec, key, title, sum) {
    sec.classList.add('lk-card-hd');
    sec.setAttribute('role', 'button');
    sec.setAttribute('tabindex', '0');
    sec.setAttribute('aria-label', title + '设置');
    /* 标题保持原文字节点不动：节题是 .lk-sec 的第一段文字，说明与量具都按它读。 */
    var s = document.createElement('span');
    s.className = 'lk-card-s';
    s.setAttribute('data-sum', key);
    s.textContent = sum || '';
    sec.appendChild(s);
    /* ↺ 只在「这一组真有还原路径」时才有：look 组在 KEYS 里，气泡 CSS 走
       resetCard 里那条单独的。字体卡（2026-12-07 拆出来的）没有可一键还原的
       东西（移除字体要删字节、还得确认），就不摆一枚点了没反应的钮。 */
    if (KEYS[key] || key === 'css' || key === 'cardcss') {
      var r = document.createElement('button');
      r.type = 'button';
      r.className = 'lk-card-r';
      r.setAttribute('data-creset', key);
      r.setAttribute('aria-label', '恢复' + title + '默认');
      r.title = '恢复这一组默认';
      r.textContent = '↺';
      sec.appendChild(r);
    }
    var x = document.createElement('i');
    x.className = 'lk-card-x';
    x.setAttribute('aria-hidden', 'true');
    sec.appendChild(x);
    sec.setAttribute('aria-expanded', isOpen(key) ? 'true' : 'false');
  }

  function makeCard(key, sec, nodes) {
    var card = document.createElement('section');
    card.className = 'lk-card' + (isOpen(key) ? ' is-open' : '');
    card.setAttribute('data-card', key);
    var bd = document.createElement('div');
    bd.className = 'lk-card-bd';
    var inn = document.createElement('div');
    inn.className = 'lk-card-in';
    var box = sec.parentNode;
    box.insertBefore(card, sec);
    card.appendChild(sec);
    nodes.forEach(function (n) { inn.appendChild(n); });
    bd.appendChild(inn);
    card.appendChild(bd);
    return card;
  }

  function keyOf(sec) {
    var tx = (sec.textContent || '').replace(/\s+/g, '');
    if (tx.indexOf('字号') === 0) return 'fs';
    if (tx.indexOf('字体') === 0) return 'font';
    if (tx.indexOf('气泡CSS') === 0) return 'css';
    if (tx.indexOf('卡片CSS') === 0) return 'cardcss';
    if (tx.indexOf('颜色') === 0) return 'color';
    if (tx.indexOf('形状') === 0) return 'shape';
    if (tx.indexOf('时间戳') === 0) return 'time';
    if (tx.indexOf('消息分组') === 0) return 'group';
    if (tx.indexOf('头像') === 0) return 'av';
    return '';
  }

  function sumOf(key) {
    var L = XZ.lookOf(XZ.contactId()) || {};
    var E = (L.ext && typeof L.ext === 'object') ? L.ext : {};
    var CU = (L.cust && typeof L.cust === 'object') ? L.cust : {};
    if (key === 'fs') {
      var fs = (typeof E.fs === 'number' && isFinite(E.fs)) ? E.fs : 15;
      var adj = (typeof E.textAdj === 'number' && isFinite(E.textAdj)) ? E.textAdj : 0;
      return (fs + adj) + 'px';
    }
    if (key === 'font') {
      /* 字体卡（2026-12-07 拆出来的）：报现在用的是哪一份，空着就直说。 */
      var FC = (XZ.CustomLook && XZ.CustomLook.cfg) ? XZ.CustomLook.cfg() : null;
      return (FC && FC.fontKey) ? (FC.fontName || '已上传字体') : '主题自带';
    }
    if (key === 'preset') { var p = activePreset(CU); return p ? p.n : '自定义'; }
    if (key === 'css') {
      /* 气泡 CSS 这张卡的摘要（2026-12-07）：报「现在气泡吃的是哪一套」——
         就是 app.js 那张卡的卡片头右端，和「自己调」同一本账。
         三档：自己写的（开着才算）／装扮权限里 TA 换着的方案／出厂色板。
         ⚠ 只读 `XZ.decoOf`（per-contact 那本），别叫 decoCfg——它会顺手
           settingPatch 写一格，摘要每帧都跑，不该带写。 */
      var C = (XZ.CustomLook && XZ.CustomLook.cfg) ? XZ.CustomLook.cfg() : null;
      var mine = C ? String(C.css || '').trim() : '';
      if (mine && C.on) return '自己写的 · ' + mine.split(/\r?\n/).length + ' 行';
      if (mine) return '关着';
      var dk = null;
      try { dk = XZ.decoOf ? XZ.decoOf(XZ.contactId()) : null; } catch (e) { dk = null; }
      var bb = (dk && dk.bub) ? dk.bub : null;
      if (bb && bb.at >= 0 && bb.pool && bb.pool[bb.at]) return '方案「' + bb.pool[bb.at].n + '」';
      return '出厂色板';
    }
    if (key === 'color') return (CU.meBg || CU.meInk || CU.taBg || CU.taInk) ? '自定义' : '随主题';
    /* 两张自由 CSS 卡（2026-12-08）：报「写了多少」，空着就直说没写——
       别报一个看起来像已经生效的 0。 */
    if (key === 'cardcss' || key === 'pagecss') {
      var C2 = (XZ.LookCss && XZ.LookCss.of) ? XZ.LookCss.of(XZ.contactId()) : { card: '', pages: {} };
      if (key === 'cardcss') {
        var card = String(C2.card || '').trim();
        return card ? ('自己写的 · ' + card.split(/\r?\n/).length + ' 行') : '没写';
      }
      var n = Object.keys(C2.pages || {}).length;
      return n ? (n + ' 页 · 各一份') : '没写';
    }
    if (key === 'shape') {
      return '内距 ' + ((typeof E.pad === 'number') ? E.pad : 14) +
        ' · 圆角 ' + ((typeof E.radius === 'number') ? E.radius : 18);
    }
    if (key === 'time') return TSTYLE[E.tstyle] || '气泡下方';
    if (key === 'group') return E.msgGroup === true ? ((E.msgGroupMin || 3) + ' 分钟') : '关闭';
    if (key === 'av') return E.avShape === 'square' ? '方形' : '圆形';
    return '';
  }

  function paintSums(pane) {
    [].slice.call(pane.querySelectorAll('[data-sum]')).forEach(function (el) {
      var k = el.getAttribute('data-sum');
      if (SUM_DEF.hasOwnProperty(k)) el.textContent = sumOf(k);
    });
    var strip = pane.querySelector('#mlBubPresets');
    if (strip && XZ.lookOf) {
      var CU = (XZ.lookOf(XZ.contactId()) || {}).cust || {};
      var on = activePreset(CU);
      [].slice.call(strip.querySelectorAll('[data-bp]')).forEach(function (b) {
        b.classList.toggle('on', !!on && b.getAttribute('data-bp') === on.id);
      });
    }
    paintShapeQuick(pane);
  }
  /* 给 app.js 那两只新编辑器用：写完就地刷卡片头摘要，不必重开面板。 */
  XZ.CustomLook.paintSums = paintSums;

  function paintShapeQuick(pane) {
    var E = ((XZ.lookOf(XZ.contactId()) || {}).ext) || {};
    var pad = (typeof E.pad === 'number' && isFinite(E.pad)) ? E.pad : 14;
    var rad = (typeof E.radius === 'number' && isFinite(E.radius)) ? E.radius : 18;
    [].slice.call(pane.querySelectorAll('[data-mlpad]')).forEach(function (b) {
      b.classList.toggle('on', +b.getAttribute('data-mlpad') === pad);
    });
    [].slice.call(pane.querySelectorAll('[data-mlrad]')).forEach(function (b) {
      b.classList.toggle('on', +b.getAttribute('data-mlrad') === rad);
    });
  }

  /* ---- 方案缩略图（2026-12-05 重做，照 mochi「聊天美化方案」那张小样的口径）----
     名字下面画一小块「迷你聊天」：壁纸（方案里图库选中那张＋压暗）、两侧气泡
     （颜色／圆角／内距／字号／透明度都按方案自己的值等比缩）、头像形状、时间戳档。
     这里是**手画**的小样——方案没有套在当前这一位身上，拿不到它那套 CSS 变量；
     真 CSS 渲染那一路在装扮权限的「自定义 CSS 方案」池（app.js 的 schemeCell）。
     ⚠ 方案会从导入的 JSON 进来（beautyClean 只保证是字符串），颜色一律先过
       thColor（只收 #hex / rgb() / rgba() / transparent）再拼进 style=""，
       别直接拼原值。 */
  var TH_K = 0.6;
  var TH_TA = '今晚有雾，别走河边', TH_ME = '绕远路了，慢十分钟', TH_TIME = '21:08';
  var TH_TS = ['under', 'under-av', 'pill', 'float', 'center', 'divider', 'hidden'];
  function thNum(v, dflt) { return (typeof v === 'number' && isFinite(v)) ? v : dflt; }
  function thColor(v, dflt) {
    var s = String(v == null ? '' : v).trim();
    if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
    if (/^rgba?\(\s*[\d.]+\s*[, ]\s*[\d.]+\s*[, ]\s*[\d.]+\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i.test(s)) return s;
    if (/^transparent$/i.test(s)) return s;
    return dflt;
  }
  function palOf(kind, idx, dflt) {
    var arr = (XZ.LOOK && XZ.LOOK[kind]) || [];
    var o = arr[idx | 0] || arr[0] || {};
    return { bg: thColor(o.bg, dflt.bg), ink: thColor(o.text, dflt.ink) };
  }
  function schemeLook(d) {
    d = d || {};
    var cu = d.cust || {}, E = d.ext || {}, B = (d.bg && typeof d.bg === 'object') ? d.bg : {};
    var meP = palOf('me', d.me, { bg: '#f4f4f5', ink: '#272727' });
    var taP = palOf('ta', d.ta, { bg: '#ffffff', ink: '#242424' });
    var rad = thNum(E.radius, null);
    if (rad === null && d.radius != null) {
      var rr = ((XZ.LOOK && XZ.LOOK.radius) || [])[d.radius];
      if (rr && rr.v) rad = parseFloat(rr.v);
    }
    var gal = Array.isArray(B.gallery) ? B.gallery : [];
    var wk = gal[thNum(B.active, 0) | 0] || '';
    var veil = thNum(E.veilPct, null);
    return {
      meBg: thColor(cu.meBg, meP.bg), meInk: thColor(cu.meInk, meP.ink),
      taBg: thColor(cu.taBg, taP.bg), taInk: thColor(cu.taInk, taP.ink),
      radius: Math.max(0, Math.min(60, thNum(rad, 18))),
      pad: Math.max(4, Math.min(40, thNum(E.pad, 14))),
      fs: Math.max(8, Math.min(40, thNum(E.fs, 15) + thNum(E.textAdj, 0))),
      op: Math.max(0, Math.min(100, thNum(E.opacity, 100))),
      ts: TH_TS.indexOf(E.tstyle) >= 0 ? E.tstyle : 'under',
      tink: thColor(E.tink, ''),
      avSq: E.avShape === 'square',
      wall: String(wk || ''),
      fit: ['cover', 'contain', 'tile', 'stretch'].indexOf(B.fit) >= 0 ? B.fit : 'cover',
      posX: Math.max(0, Math.min(100, thNum(B.posX, 50))),
      posY: Math.max(0, Math.min(100, thNum(B.posY, 50))),
      zoom: Math.max(100, Math.min(300, thNum(B.size, 100))),
      veil: veil === null ? null : Math.max(0, Math.min(14, veil))
    };
  }
  function thWallStyle(s) {
    if (!s.wall) return '';
    var size = s.fit === 'contain' ? 'contain'
      : s.fit === 'stretch' ? '100% 100%'
        : s.fit === 'tile' ? 'auto' : s.zoom + '%';
    return 'background-size:' + size + ';background-position:' + s.posX + '% ' + s.posY + '%;' +
      (s.fit === 'tile' ? 'background-repeat:repeat;' : '');
  }
  function schThumbHTML(d) {
    var s = schemeLook(d);
    var fs = Math.max(8, Math.min(14, Math.round(s.fs * TH_K)));
    var py = Math.max(2, Math.round(s.pad * 0.78 * TH_K));
    var px = Math.max(4, Math.round(s.pad * TH_K));
    var r = Math.max(1, Math.min(20, Math.round(s.radius * TH_K)));
    var bub = 'font-size:' + fs + 'px;padding:' + py + 'px ' + px + 'px;line-height:1.35;' +
      (s.op < 100 ? 'opacity:' + (s.op / 100) + ';' : '');
    var av = 'lk-sch-av' + (s.avSq ? ' sq' : '');
    var tink = s.tink ? ';color:' + s.tink : '';
    var topLine = (s.ts === 'pill' || s.ts === 'center' || s.ts === 'divider');
    var under = (s.ts === 'under' || s.ts === 'under-av');
    var tTop = s.ts === 'pill' ? '<span class="lk-sch-tpill">' + TH_TIME + '</span>'
      : s.ts === 'center' ? '<span class="lk-sch-tc">' + TH_TIME + '</span>'
        : s.ts === 'divider' ? '<span class="lk-sch-tdiv"><i></i><span>' + TH_TIME + '</span><i></i></span>'
          : '';
    var taShell = 'background:' + s.taBg + ';color:' + s.taInk + ';border-radius:' +
      r + 'px ' + r + 'px ' + r + 'px 3px;' + bub;
    var meShell = 'background:' + s.meBg + ';color:' + s.meInk + ';border-radius:' +
      r + 'px ' + r + 'px 3px ' + r + 'px;' + bub;
    return '<div class="lk-sch-pv' + (s.wall ? ' has-wall' : '') + (topLine ? ' t-top' : '') +
      (under ? ' has-under' : '') + '"' +
      (s.wall ? ' data-wall="' + XZ.esc(s.wall) + '"' : '') +
      (s.veil != null ? ' style="--th-veil:rgba(26,28,30,' + (s.veil / 100) + ')"' : '') + '>' +
      (s.wall ? '<span class="lk-sch-wall" style="' + thWallStyle(s) + '"></span>' +
        '<span class="lk-sch-veil"></span>' : '') +
      tTop +
      '<span class="lk-sch-r ta">' +
        '<i class="' + av + '"></i>' +
        '<span class="lk-sch-bw">' +
          '<span class="lk-sch-b" style="' + taShell + '">' + TH_TA + '</span>' +
          (s.ts === 'under' ? '<span class="lk-sch-t under"' + tink + '>' + TH_TIME + '</span>' : '') +
        '</span>' +
        (s.ts === 'under-av' ? '<span class="lk-sch-t under-av"' + tink + '>' + TH_TIME + '</span>' : '') +
        (s.ts === 'float' ? '<span class="lk-sch-t float"' + tink + '>' + TH_TIME + '</span>' : '') +
      '</span>' +
      '<span class="lk-sch-r me">' +
        '<span class="lk-sch-b" style="' + meShell + '">' + TH_ME + '</span>' +
        '<i class="' + av + '"></i>' +
      '</span>' +
      '</div>';
  }
  /* 壁纸是异步的：idb: 钥匙走 XZ.media.src 取 objectURL，data:/http(s) 直接用。 */
  function thumbWall(pv) {
    var w = pv.querySelector('.lk-sch-wall');
    var key = pv.getAttribute('data-wall') || '';
    if (!w || !key) return;
    var done = function (u) {
      if (!u || !w.isConnected) return;
      w.style.backgroundImage = 'url("' + String(u).replace(/"/g, '%22') + '")';
    };
    if (XZ.isIdbKey && XZ.isIdbKey(key)) {
      if (XZ.media && XZ.media.src) {
        XZ.media.src(key.slice(String(XZ.IDB_PREFIX || 'idb:').length)).then(done, function () {});
      }
      return;
    }
    if (/^(data:|blob:|https?:|\/|\.)/.test(key)) { done(key); return; }
    if (XZ.media && XZ.media.src) XZ.media.src(key).then(done, function () {});
  }
  function paintSchemeThumbs() {
    var box = last('#lkSchList');
    if (!box || !XZ.beautySchemes) return;
    var list = XZ.beautySchemes();
    [].slice.call(box.querySelectorAll('.lk-sch')).forEach(function (card) {
      var i = +card.getAttribute('data-si');
      var s = list[i];
      if (!s) return;
      var old = card.querySelector('.lk-sch-pv');
      if (old) old.remove();
      var wrap = document.createElement('div');
      wrap.innerHTML = schThumbHTML(s.data || {});
      var node = wrap.firstChild;
      var sum = card.querySelector('.lk-sch-sum');
      if (sum) card.insertBefore(node, sum);
      else card.appendChild(node);
      if (node.getAttribute && node.getAttribute('data-wall')) thumbWall(node);
    });
  }
  function watchSchemes() {
    var box = last('#lkSchList');
    if (!box) return;
    if (!box.__mlObs && window.MutationObserver) {
      box.__mlObs = new MutationObserver(function () {
        setTimeout(paintSchemeThumbs, 0);
      });
      box.__mlObs.observe(box, { childList: true });
    }
    paintSchemeThumbs();
  }

  function shapeQuickHTML() {
    function row(kind, label, list) {
      return '<div class="lk-qrow" data-qkind="' + kind + '"><span class="lk-qlab">' + label + '</span>' +
        list.map(function (it) {
          return '<button type="button" class="lk-qbtn" data-' + kind + '="' + it[0] + '">' + it[1] + '</button>';
        }).join('') + '</div>';
    }
    return row('mlpad', '内距', QPAD) + row('mlrad', '圆角', QRAD);
  }

  function presetStrip() {
    return '<div class="lk-bp" id="mlBubPresets">' + PRESETS.map(function (p) {
      var theme = p.id === 'theme';
      /* 「随主题」只当样张：跟出厂那对中性色走。别直接吃 --msg-out-bg——
         那枚令牌可能是深色，真实气泡靠透明度才显浅，照搬会画出一整块黑。 */
      var taBg = theme ? '#ffffff' : p.ta;
      var taInk = theme ? '#242424' : p.taInk;
      var meBg = theme ? '#f4f4f5' : p.me;
      var meInk = theme ? '#272727' : p.meInk;
      return '<button type="button" class="lk-bp-i" data-bp="' + p.id + '" aria-label="用「' + p.n + '」">' +
        '<span class="lk-bp-pv">' +
        '<span class="lk-bp-b" style="background:' + taBg + ';color:' + taInk + '">在</span>' +
        '<span class="lk-bp-b out" style="background:' + meBg + ';color:' + meInk + '">好</span>' +
        '</span><span class="lk-bp-n">' + p.n + '</span></button>';
    }).join('') + '</div>' +
      shapeQuickHTML() +
      '<p class="hint">左右滑选配色。预览里拖气泡右边／右下角能调内距和圆角；' +
      '按住预览左上角「拖动」能把整块预览拖到顺手的地方（拖回顶上归位）；' +
      '只写声明（如 border-radius:20px）或 <b>.me</b> / <b>.friend</b> / <b>.bubble</b> 也认。</p>';
  }

  function insertPresetCard(pane) {
    if (pane.querySelector('.lk-card[data-card="preset"]')) return;
    var color = pane.querySelector('.lk-card[data-card="color"]');
    var card = document.createElement('section');
    card.className = 'lk-card' + (isOpen('preset') ? ' is-open' : '');
    card.setAttribute('data-card', 'preset');
    card.setAttribute('data-tier', 'common');
    card.innerHTML = '<div class="lk-sec lk-card-hd" role="button" tabindex="0" aria-expanded="' +
      (isOpen('preset') ? 'true' : 'false') + '" aria-label="气泡样式设置">气泡样式' +
      '<small class="lk-sec-note">一键换两侧配色</small>' +
      '<span class="lk-card-s" data-sum="preset"></span>' +
      '<button type="button" class="lk-card-r" data-creset="preset" aria-label="恢复气泡样式默认" title="恢复这一组默认">↺</button>' +
      '<i class="lk-card-x" aria-hidden="true"></i></div>' +
      '<div class="lk-card-bd"><div class="lk-card-in">' + presetStrip() + '</div></div>';
    if (color && color.parentNode) color.parentNode.insertBefore(card, color);
    else pane.appendChild(card);
  }

  /* 分段（2026-12-08 XZ.sectionSeg）之后，节头与行被搬进 [data-pseg-body]
     容器里；包装卡片时要把容器拆开看孩子，否则整页一张卡都包不出来。
     ⚠ 条本身（.pg-bar）别当节头：它落在第一个 .lk-sec 之前，cur 还是 null，自然跳过。 */
  function segKids(pane) {
    var out = [];
    [].forEach.call(pane.children, function (n) {
      if (n.nodeType === 1 && n.hasAttribute && n.hasAttribute('data-pseg-body')) {
        [].forEach.call(n.children, function (c) { out.push(c); });
      } else out.push(n);
    });
    return out;
  }

  function wrapCards(pane) {
    var kids = segKids(pane);
    var segmented = !!pane.querySelector('[data-pseg-body]');
    var groups = [], cur = null;
    kids.forEach(function (n) {
      if (n.classList && n.classList.contains('lk-sec') && !n.closest('.lk-card')) {
        cur = { sec: n, nodes: [] };
        groups.push(cur);
      } else if (n.id === 'lkBubResetRow') {
        cur = null;
      } else if (cur) {
        cur.nodes.push(n);
      }
    });
    groups.forEach(function (g) {
      var key = keyOf(g.sec);
      if (!key) return;
      makeHead(g.sec, key, titleOf(g.sec), sumOf(key));
      var card = makeCard(key, g.sec, g.nodes);
      card.setAttribute('data-tier', (key === 'time' || key === 'group' || key === 'av') ? 'advanced' : 'common');
    });
    /* 常用项在前：字号、样式、颜色、形状先摊开；时间戳／消息分组／头像收进「更多设置」。
       只加分组题，不把卡片搬出原来的 .lk-pane，id/data-* 与写入接线全不动。
       ⚠ 分段之后不再摆这两枚分组题（2026-12-08）：段条已经写着「字号与字体 / 气泡 / 其它」，
         再来一行「常用设置」「更多设置」就是两层目录。 */
    var firstCard = segmented ? null : pane.querySelector('.lk-card[data-card="fs"]');
    if (firstCard && !pane.querySelector('.lk-common-hd')) {
      var common = document.createElement('div');
      common.className = 'lk-common-hd';
      common.innerHTML = '<span>常用设置</span><small>先调最常用的几项</small>';
      firstCard.parentNode.insertBefore(common, firstCard);
    }
    var timeCard = segmented ? null : pane.querySelector('.lk-card[data-card="time"]');
    if (timeCard && !pane.querySelector('.lk-more-hd')) {
      var more = document.createElement('div');
      more.className = 'lk-more-hd';
      more.innerHTML = '<span>更多设置</span><small>时间戳、消息分组与头像</small>';
      timeCard.parentNode.insertBefore(more, timeCard);
    }
  }

  /* ---- 其它页签也收成卡片（2026-12-07 四改，用户选了「页面/屏幕 统一成卡片观感」）----
     气泡页那一套（标题＋折角＋发丝分隔＋记忆开合）搬到 页面 / 背景 / 屏幕 / 方案 / 自己调：
     这些页的 `.lk-sec` 原来只有一枚字符折角、没有卡片；一页之内两种语言，切页签像换了个 App。
     与气泡页的差别只有两点：**没有摘要**（这些节的值没有统一口径，先不瞎报）、
     **没有 ↺**（一键还原的语义还是只给气泡那几张卡）。
     ⚠ 折法统一走 `is-open`（`xz-lk-open`），不再用 `wireFoldSection` 那套
       `.is-folded` + `.lk-fold`：app.js 那边点节头时会跳过 `.lk-card` 里的头，
       `bodyToggle` 也不碰 `.lk-card-bd`。两套折法同时挂着就会出现「箭头朝上、身子没了」。
     ⚠ 老档 `xz-lk-fold` 里记的收起状态不再生效（这几页会以全开出现）——一次性。 */
  /* 通用卡片默认全开（气泡页那套靠 OPEN_DEF 逐项配，这里没有语义可配）。 */
  function isOpenG(key) {
    var m = openMap();
    return typeof m[key] === 'boolean' ? m[key] : true;
  }

  /* 通用节里哪一张有「真账」（摘要＋↺）：目前只有「其它页面 CSS」。
     ⚠ 按节题开头认，别拿整句比——说明文字随时会改。 */
  function genericKey(title) {
    var t = String(title || '').replace(/\s+/g, '');
    if (t.indexOf('其它页面') === 0) return 'pagecss';
    return '';
  }

  function wrapGeneric(pane) {    if (!pane || pane.__mlGeneric) return;
    pane.__mlGeneric = true;
    var kids = segKids(pane);
    var groups = [], cur = null;
    kids.forEach(function (n) {
      if (n.classList && n.classList.contains('lk-sec') && !n.closest('.lk-card')) {
        cur = { sec: n, nodes: [] };
        groups.push(cur);
      } else if (cur) {
        cur.nodes.push(n);
      }
    });
    groups.forEach(function (g) {
      /* 只用节题（直系文字），别把 `<small>` 说明也算进键与 aria-label——
         说明一改，键跟着漂。 */
      var title = titleOf(g.sec);
      /* 「其它页面 CSS」这张卡有真账可报、也有可撤回的还原路径（2026-12-08）：
         它与气泡页那几张一样配摘要与 ↺；其余通用节仍照旧空着。 */
      var gk = genericKey(title);
      var key = gk || ('g:' + title.replace(/\s+/g, '').slice(0, 8));
      g.sec.classList.add('lk-card-hd');
      g.sec.classList.remove('is-folded');
      g.sec.setAttribute('role', 'button');
      g.sec.setAttribute('tabindex', '0');
      g.sec.setAttribute('aria-label', title + '设置');
      g.sec.setAttribute('aria-expanded', isOpenG(key) ? 'true' : 'false');
      /* 空的摘要位：`.lk-card-s` 带着 margin-left:auto，有它折角才落到最右
         （没有摘要的气泡卡也是这么摆的）。没有 data-sum，paintSums 不会碰它。 */
      var sp = document.createElement('span');
      sp.className = 'lk-card-s';
      if (gk) { sp.setAttribute('data-sum', gk); sp.textContent = sumOf(gk); }
      g.sec.appendChild(sp);
      if (gk) {
        var rr = document.createElement('button');
        rr.type = 'button';
        rr.className = 'lk-card-r';
        rr.setAttribute('data-creset', gk);
        rr.setAttribute('aria-label', '恢复' + title + '默认');
        rr.title = '恢复这一组默认';
        rr.textContent = '↺';
        g.sec.appendChild(rr);
      }
      var x = document.createElement('i');
      x.className = 'lk-card-x';
      x.setAttribute('aria-hidden', 'true');
      g.sec.appendChild(x);

      var card = document.createElement('section');
      card.className = 'lk-card' + (isOpenG(key) ? ' is-open' : '');
      card.setAttribute('data-card', key);
      var bd = document.createElement('div');
      bd.className = 'lk-card-bd';
      var inn = document.createElement('div');
      inn.className = 'lk-card-in';
      var host = g.sec.parentNode;
      host.insertBefore(card, g.sec);
      card.appendChild(g.sec);
      g.nodes.forEach(function (n) {
        /* wireFoldSection 可能先按老记忆挂过 .lk-fold（那时还没卡片）；
           搬进来前摘掉，否则卡片开着、身子却被藏起来。 */
        if (n.classList) n.classList.remove('lk-fold');
        inn.appendChild(n);
      });
      bd.appendChild(inn);
      card.appendChild(bd);
    });
    wirePlainCards(pane);
  }

  /* 只绑「开合」：点卡片头 / 键盘 Enter·Space。摘要、预设、↺ 都不在这一层。 */
  function wirePlainCards(pane) {
    if (pane.__mlPlainWire) return;
    pane.__mlPlainWire = true;
    pane.addEventListener('click', function (e) {
      var r = e.target.closest ? e.target.closest('[data-creset]') : null;
      if (r) {
        e.preventDefault();
        e.stopPropagation();
        resetCard(r.getAttribute('data-creset'));
        return;
      }
      var hd = e.target.closest ? e.target.closest('.lk-card-hd') : null;
      if (!hd) return;
      if (e.target.closest && e.target.closest('button,input,select,textarea,a')) return;
      var card = hd.closest('.lk-card');
      var key = card && card.getAttribute('data-card');
      if (!key) return;
      var on = !card.classList.contains('is-open');
      card.classList.toggle('is-open', on);
      setOpen(key, on);
      hd.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    pane.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var hd = e.target.closest ? e.target.closest('.lk-card-hd') : null;
      if (!hd) return;
      e.preventDefault();
      hd.click();
    });
  }

  /* ---- 预览：保证一进一出、可收起、点哪跳哪 ---- */
  function hhmm(ms) {
    var d = new Date(ms), p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function ensurePvBubbles(pv) {
    var list = pv.querySelector('.lk-real .chat-list');
    if (!list) return;
    var hasIn = !!list.querySelector('.msg-in .msg-bubble:not(.dots)');
    var hasOut = !!list.querySelector('.msg-out .msg-bubble:not(.dots)');
    if (hasIn && hasOut) return;
    var cid = XZ.contactId();
    /* 补的样张只写到分钟：预览里 `02:44:47` 那种秒数看着像日志，不像聊天时刻。 */
    var t1 = hhmm(Date.now() - 60000);
    var t2 = hhmm(Date.now());
    if (!hasIn) {
      list.insertAdjacentHTML('afterbegin', '<div class="msg msg-in"><span class="mav">' +
        (XZ.faceHTML ? XZ.faceHTML(cid) : '') + '</span><div class="mwrap"><div class="msg-bubble">' +
        '今晚有雾，别走河边。</div><span class="mt">' + XZ.esc(t1) + '</span></div></div>');
    }
    if (!hasOut) {
      list.insertAdjacentHTML('beforeend', '<div class="msg msg-out"><div class="mwrap"><div class="msg-bubble">' +
        '绕远路了，慢十分钟。</div><span class="mt">' + XZ.esc(t2) + '</span></div>' +
        '<span class="mav me">' + (XZ.meHTML ? XZ.meHTML(cid) : '') + '</span></div>');
    }
    var sc = pv.querySelector('.lk-real .chat-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }

  function jumpTo(key) {
    var pane = last('.lk-pane[data-p="bub"]');
    if (!pane) return;
    var card = pane.querySelector('.lk-card[data-card="' + key + '"]');
    if (!card) return;
    card.classList.add('is-open');
    setOpen(key, true);
    var hd = card.querySelector('.lk-card-hd');
    if (hd) hd.setAttribute('aria-expanded', 'true');
    try { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { card.scrollIntoView(); }
    card.classList.add('is-flash');
    setTimeout(function () { card.classList.remove('is-flash'); }, 900);
    /* 预览被拖到中间时，卡片可能正好落在它底下：等那边滚完再挪一次。 */
    var pv = last('#lkPv');
    if (pv && pv.classList.contains('is-float')) {
      setTimeout(function () { avoidPv(pv, card); }, 430);
    }
  }

  /* ---- 预览拖动：拖气泡右边＝内距，拖右下角＝圆角 ---- */
  function pvScale(pv) {
    var inner = pv.querySelector('.lk-real .view.cx');
    if (!inner) return 1;
    var tr = getComputedStyle(inner).transform;
    if (!tr || tr === 'none') return 1;
    var m = /matrix\(([^)]+)\)/.exec(tr);
    if (!m) return 1;
    var a = parseFloat(m[1].split(',')[0]);
    return (a > 0 && isFinite(a)) ? a : 1;
  }
  function startDrag(e, pv, pane, kind) {
    e.preventDefault();
    e.stopPropagation();
    var k = pvScale(pv);
    var sx = e.clientX, sy = e.clientY;
    var L = XZ.lookOf(XZ.contactId()) || {}, E = L.ext || {};
    var sp = (typeof E.pad === 'number' && isFinite(E.pad)) ? E.pad : 14;
    var sr = (typeof E.radius === 'number' && isFinite(E.radius)) ? E.radius : 18;
    var moved = false, last = null;
    function valueOf(ev) {
      var dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k;
      if (kind === 'pad') return Math.max(6, Math.min(24, Math.round(sp + dx * 0.5)));
      return Math.max(0, Math.min(40, Math.round(sr + (dx + dy) * 0.4)));
    }
    function move(ev) {
      if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3) moved = true;
      var v = valueOf(ev);
      if (v === last) return;
      last = v;
      var patch = {};
      patch[kind] = v;
      write('ext', patch);
      if (pane) {
        syncRange(pane, kind, v);
        paintShapeQuick(pane);
      }
    }
    function end() {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', end);
      document.removeEventListener('pointercancel', end);
      if (moved) {
        /* 拖完那一下别被当成「点气泡跳颜色」；click 在同一拍里还会来，先立旗。 */
        pv.__mlDragged = true;
        setTimeout(function () { pv.__mlDragged = false; }, 350);
      }
      if (pane) paintSums(pane);
    }
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  }
  function ensureHandles(pv, pane, b) {
    if (b.querySelector('.ml-h-pad')) return;
    ['pad', 'radius'].forEach(function (kind) {
      var h = document.createElement('span');
      h.className = 'ml-h ml-h-' + (kind === 'pad' ? 'pad' : 'rad');
      h.setAttribute('role', 'button');
      h.setAttribute('tabindex', '-1');
      h.setAttribute('aria-label', kind === 'pad' ? '拖动调气泡内距' : '拖动调气泡圆角');
      h.title = kind === 'pad' ? '拖动调内距' : '拖动调圆角';
      h.addEventListener('pointerdown', function (e) { startDrag(e, pv, pane, kind); });
      h.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
      b.appendChild(h);
    });
  }
  function installDrag(pv, pane) {
    if (!pv) return;
    var lastIn = null, lastOut = null;
    [].slice.call(pv.querySelectorAll('.msg-in .msg-bubble, .msg-out .msg-bubble')).forEach(function (b) {
      if (b.classList.contains('dots') || b.classList.contains('pic') || b.classList.contains('voice') ||
        b.classList.contains('divine') || b.classList.contains('stk') || b.classList.contains('askc')) return;
      if (b.closest('.msg-out')) lastOut = b;
      else lastIn = b;
    });
    if (lastIn) ensureHandles(pv, pane, lastIn);
    if (lastOut) ensureHandles(pv, pane, lastOut);
  }

  /* ---- 预览整块拖动（2026-12-05，用户：「做预览拖动」）----
     吸顶的预览会把控件区顶到屏幕下半截，小屏调一格得来回滚。按住左上角
     「⠿ 拖动」把整块预览拖到任意位置，松手就停在那儿（记本机，下次打开还在）；
     拖回顶上（离滚动口 28px 以内）自动归位，回到吸顶。
     要点：
       · 只有把手那一根手指进拖动态（touch-action:none），面板别处照旧滚动；
       · 进浮动那一拍把 position 换成 fixed，坐标相对「最近的可视夹取盒」——
         sheet 的滚动区 / 路由页的 .pane-body；一路 clamp 在盒子里；
       · 先找最近的 transform/filter/contain 祖先：有它时 fixed 是相对它定位，
         直接拿视口算会偏（.sheet 进场动画就带 transform）；
       · 浮动时不自动收 is-mini（那是吸顶态为了不挡控件的样子），
         app.js 的滚动监听按 .is-float 跳过这一拍；
       · 记的是比例（rx/ry），换屏/转屏后按新盒子重算。 */
  var PV_POS_KEY = 'xz-lk-pvpos';
  function pvPosRead(k) {
    try { return (JSON.parse(localStorage.getItem(PV_POS_KEY) || '{}') || {})[k] || null; }
    catch (e) { return null; }
  }
  function pvPosSave(k, v) {
    var all = {};
    try { all = JSON.parse(localStorage.getItem(PV_POS_KEY) || '{}') || {}; } catch (e) { all = {}; }
    if (v) all[k] = v; else delete all[k];
    try { localStorage.setItem(PV_POS_KEY, JSON.stringify(all)); } catch (e) {}
  }
  function pvModeKey(pv) {
    return (pv.closest && pv.closest('.pane-body')) ? 'route' : 'sheet';
  }
  function scrollBoxOf(pv) {
    var a = pv.parentElement;
    while (a && a !== document.body && a !== document.documentElement) {
      var cs = getComputedStyle(a);
      if (/(auto|scroll)/.test(cs.overflowY + ' ' + cs.overflow)) return a;
      a = a.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }
  function fixedRootOf(el) {
    var a = el.parentElement;
    while (a && a !== document.documentElement) {
      var cs = getComputedStyle(a);
      if (cs.transform !== 'none' || cs.filter !== 'none' ||
        /(paint|layout|strict|content)/.test(cs.contain) ||
        /(transform|perspective|filter)/.test(cs.willChange || '')) return a;
      a = a.parentElement;
    }
    return null;
  }
  function pvBox(pv) {
    var box = scrollBoxOf(pv), root = fixedRootOf(pv);
    return {
      box: box, root: root,
      br: box.getBoundingClientRect(),
      rr: root ? root.getBoundingClientRect() : { left: 0, top: 0 }
    };
  }
  function enterFloat(pv) {
    /* 宽度先在流里量（进 fixed 之后就是 shrink-to-fit 了）：浮动后不再吃滚动区的宽，
       里面那张真样张的缩放才不跳；小屏上也就没得左右挪，主要是上下让开控件。
       2026-12-24 修（路由页拖动一松手就被吸回去）：吸顶规则的 top:0 会带进
       position:fixed，进浮动那一拍整块跳到滚动口顶上，getBoundingClientRect
       拿到的 top 是 0 ⇒ wireGrip 的 offY 算成「按下点相对视口顶」，拖 150px
       落在滚动口内 28px 又被 dockPv 吸回去。现在先把进浮动前的位置按夹取盒
       坐标钉住（applyFloat），再让调用方用真实 rect 算 offset。 */
    var before = pv.getBoundingClientRect();
    var wIn = pv.offsetWidth || 320;
    pv.classList.remove('is-mini');
    pv.classList.add('is-float');
    var f = pvBox(pv);
    pv.__fl = f;
    var w = Math.round(Math.min(wIn, Math.max(200, f.br.width - 8)));
    pv.style.width = w + 'px';
    applyFloat(pv, before.left - f.rr.left, before.top - f.rr.top);
    return pv.getBoundingClientRect();
  }
  function applyFloat(pv, x, y) {
    var f = pv.__fl;
    if (!f) return;
    var w = pv.offsetWidth, h = pv.offsetHeight;
    var minX = f.br.left + 4 - f.rr.left, maxX = f.br.right - 4 - f.rr.left - w;
    var minY = f.br.top + 4 - f.rr.top, maxY = f.br.bottom - 4 - f.rr.top - h;
    if (maxX < minX) maxX = minX;
    if (maxY < minY) maxY = minY;
    x = Math.max(minX, Math.min(maxX, x));
    y = Math.max(minY, Math.min(maxY, y));
    f.x = x; f.y = y;
    pv.style.left = Math.round(x) + 'px';
    pv.style.top = Math.round(y) + 'px';
  }
  function dockPv(pv) {
    pv.classList.remove('is-float', 'is-placed', 'is-grabbing');
    pv.style.left = ''; pv.style.top = ''; pv.style.width = '';
    pv.__fl = null;
    pvPosSave(pvModeKey(pv), null);
    /* 让 app.js 那条滚动监听按当前滚动位置重算 is-mini（合成一次 scroll）。 */
    try { pvBox(pv).box.dispatchEvent(new Event('scroll')); } catch (e) {}
    if (XZ.toast) XZ.toast('预览回到顶上');
  }
  function restorePvPos(pv) {
    var st = pvPosRead(pvModeKey(pv));
    if (!st) return;
    enterFloat(pv);
    var f = pv.__fl;
    if (!f) return;
    var w = pv.offsetWidth, h = pv.offsetHeight;
    var rw = Math.max(1, f.br.width - 8 - w), rh = Math.max(1, f.br.height - 8 - h);
    applyFloat(pv,
      (f.br.left + 4 - f.rr.left) + Math.max(0, Math.min(1, +st.rx || 0)) * rw,
      (f.br.top + 4 - f.rr.top) + Math.max(0, Math.min(1, +st.ry || 0)) * rh);
    pv.classList.add('is-placed');
  }
  /* 浮动时点气泡跳卡片：滚完之后卡片可能正好藏在预览底下，再挪一次。 */
  function avoidPv(pv, card) {
    if (!pv || !card || !pv.classList.contains('is-float')) return;
    var f = pvBox(pv), br = f.br;
    var cr = card.getBoundingClientRect(), pr = pv.getBoundingClientRect();
    if (!(cr.left < pr.right && cr.right > pr.left && cr.top < pr.bottom && cr.bottom > pr.top)) return;
    var gap = 10;
    var d = (pr.top + pr.height / 2) < (br.top + br.height / 2)
      ? (cr.top - pr.bottom - gap)      /* 预览在上半：卡片往下让（内容上滚） */
      : (cr.bottom - pr.top + gap);     /* 预览在下半：卡片往上让（内容下滚） */
    var box = f.box;
    var max = Math.max(0, box.scrollHeight - box.clientHeight);
    var want = Math.max(0, Math.min(max, (box.scrollTop || 0) + d));
    if (Math.abs(want - (box.scrollTop || 0)) < 2) return;
    try { box.scrollTo({ top: want, behavior: 'smooth' }); }
    catch (e) { box.scrollTop = want; }
  }
  function wireGrip(pv) {
    if (pv.querySelector('#mlPvGrip')) return;
    var g = document.createElement('button');
    g.type = 'button';
    g.id = 'mlPvGrip';
    g.className = 'lk-pv-grip';
    g.setAttribute('aria-label', '拖动预览');
    g.title = '按住拖动预览；拖回顶上归位';
    g.innerHTML = '<i aria-hidden="true"></i><span>拖动</span>';
    pv.appendChild(g);
    var drag = null;
    g.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, offX: 0, offY: 0 };
      try { g.setPointerCapture(e.pointerId); } catch (err) {}
      pv.classList.add('is-grabbing');
    });
    g.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 5) return;
        drag.moved = true;
        var pr = enterFloat(pv);
        drag.offX = drag.x0 - pr.left;
        drag.offY = drag.y0 - pr.top;
        var ff = pv.__fl || { rr: { left: 0, top: 0 } };
        applyFloat(pv, pr.left - (ff.rr.left || 0), pr.top - (ff.rr.top || 0));
      }
      applyFloat(pv, e.clientX - drag.offX, e.clientY - drag.offY);
    });
    function end(e) {
      if (!drag || (e && e.pointerId != null && e.pointerId !== drag.id)) return;
      var moved = drag.moved;
      drag = null;
      pv.classList.remove('is-grabbing');
      try { g.releasePointerCapture(e && e.pointerId); } catch (err) {}
      if (!moved) return;
      var f = pv.__fl;
      var pr = pv.getBoundingClientRect();
      /* 拖回顶上＝归位（吸顶）；否则停在这儿，记比例。 */
      if (!f || (pr.top - f.br.top) < 28) { dockPv(pv); return; }
      var w = pv.offsetWidth, h = pv.offsetHeight;
      var rw = Math.max(1, f.br.width - 8 - w), rh = Math.max(1, f.br.height - 8 - h);
      pvPosSave(pvModeKey(pv), {
        rx: (f.x - (f.br.left + 4 - f.rr.left)) / rw,
        ry: (f.y - (f.br.top + 4 - f.rr.top)) / rh
      });
      pv.classList.add('is-placed');
    }
    g.addEventListener('pointerup', end);
    g.addEventListener('pointercancel', end);
    g.addEventListener('lostpointercapture', function (e) { if (drag) end(e); });
    g.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    g.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); });
    /* 转屏／分屏／键盘：夹取盒变了就按新盒子重夹一次（比例不变）。 */
    if (!pv.__mlRs) {
      pv.__mlRs = true;
      window.addEventListener('resize', function () {
        if (!pv.classList.contains('is-float') || !pv.__fl) return;
        var x = pv.__fl.x, y = pv.__fl.y;
        var st = pvPosRead(pvModeKey(pv));
        pv.__fl = pvBox(pv);
        applyFloat(pv, x, y);
        if (st && pv.classList.contains('is-placed')) restorePvPos(pv);
      });
    }
  }

  function decoPv(pv, pane) {
    if (!pv) return;
    if (pane) pv.__mlPane = pane;
    pane = pane || pv.__mlPane || last('.lk-pane[data-p="bub"]');
    ensurePvBubbles(pv);
    installDrag(pv, pane);
    /* 整块拖动（2026-12-05）：把手只加一次；位置记忆每个面板实例恢复一次
       （切页签时 app.js 会把 #lkPv 的 innerHTML 换掉，节点本身还在）。 */
    wireGrip(pv);
    if (!pv.__mlRestored) { pv.__mlRestored = true; restorePvPos(pv); }
    var folded = ls('xz-lk-pvfold', '0') === '1';
    function sync() {
      pv.classList.toggle('ml-fold', folded);
      var b = pv.querySelector('#mlPvFold');
      if (b) {
        b.textContent = folded ? '展开预览' : '收起预览';
        b.setAttribute('aria-expanded', folded ? 'false' : 'true');
      }
    }
    if (!pv.querySelector('#mlPvFold')) {
      var b = document.createElement('button');
      b.type = 'button';
      b.id = 'mlPvFold';
      b.className = 'lk-pv-fold';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        folded = !folded;
        lsSet('xz-lk-pvfold', folded ? '1' : '0');
        sync();
      });
      pv.appendChild(b);
    }
    if (!pv.__mlJump) {
      pv.__mlJump = true;
      pv.addEventListener('click', function (e) {
        if (pv.__mlDragged) { pv.__mlDragged = false; return; }
        if (e.target.closest && e.target.closest('#mlPvFold')) return;
        var t = e.target;
        var k = t.closest && t.closest('.mt,.msg-time') ? 'time'
          : t.closest && t.closest('.mav') ? 'av'
            : t.closest && t.closest('.msg-bubble') ? 'color' : '';
        if (k) jumpTo(k);
      });
    }
    /* 面板内切页签时 app.js 会把 #lkPv 的 innerHTML 整个换掉（真样张/迷你页），
       收起钮与补气泡得跟着补回来。只盯 childList，不递归，避免自己触发自己。 */
    if (!pv.__mlObs && window.MutationObserver) {
      pv.__mlObs = new MutationObserver(function () { decoPv(pv); });
      pv.__mlObs.observe(pv, { childList: true });
    }
    sync();
  }

  /* ---- 这一组的还原 / 撤销 ---- */
  function snapshot(key) {
    var L = XZ.lookOf(XZ.contactId()) || {};
    var out = {};
    var g = KEYS[key];
    if (!g) return out;
    Object.keys(g).forEach(function (grp) {
      var keys = g[grp];
      if (keys === null) out[grp] = (L[grp] === undefined) ? null : L[grp];
      else {
        var src = (L[grp] && typeof L[grp] === 'object') ? L[grp] : {};
        out[grp] = {};
        keys.forEach(function (k) {
          out[grp][k] = (src[k] === undefined) ? null : src[k];
        });
      }
    });
    return out;
  }
  function restore(snap) {
    Object.keys(snap).forEach(function (grp) {
      var v = snap[grp];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        var patch = {};
        Object.keys(v).forEach(function (k) { patch[k] = v[k]; });
        write(grp, patch);
      } else {
        write(grp, v);
      }
    });
  }
  /* 两张自由 CSS 卡的还原（2026-12-08）：它们不在 KEYS 那张 look 组表里
     （写的是 settings.look.css ← lookByCid[cid].css），所以单独一条。
     口径与其它卡一致：**按当下的「改全部 / 只改这一位」落**——
       · 只改这一位：把这一位的覆盖写成空；
       · 改全部：先摘这一位的覆盖，再把全局默认清空（否则这位的旧值还盖着）。
     撤销把清掉的那份原样写回同一个范围。 */
  function resetCssExtra(kind) {
    var LC = XZ.LookCss;
    if (!LC || !LC.of) return;
    var cid = XZ.contactId();
    var L = (XZ.data && XZ.data.settings && XZ.data.settings.look) || {};
    var scope = (L.lookScope === 'one') ? 'one' : 'all';
    var before = LC.of(cid);
    var isEmpty = kind === 'card'
      ? !String(before.card || '').trim()
      : !Object.keys(before.pages || {}).length;
    if (isEmpty) { XZ.toast(kind === 'card' ? '卡片 CSS 还是空的' : '这几页都还没写'); return; }
    var patch = (kind === 'card') ? { card: '' } : { pages: {} };
    if (scope === 'all') {
      try { XZ.lookDropBy(cid, 'css', kind === 'card' ? ['card'] : ['pages']); } catch (e) {}
      XZ.lookSet(cid, 'all', 'css', patch);
    } else {
      XZ.lookSet(cid, 'one', 'css', patch);
    }
    LC.apply(cid);
    var restorePatch = (kind === 'card') ? { card: before.card } : { pages: before.pages };
    XZ.toast((kind === 'card' ? '卡片 CSS' : '页面的 CSS') + ' 已清掉', {
      ms: 3200,
      action: {
        label: '撤销',
        fn: function () {
          if (scope === 'all') {
            try { XZ.lookDropBy(cid, 'css', kind === 'card' ? ['card'] : ['pages']); } catch (e) {}
            XZ.lookSet(cid, 'all', 'css', restorePatch);
          } else {
            XZ.lookSet(cid, 'one', 'css', restorePatch);
          }
          LC.apply(cid);
          if (kind !== 'card') {
            try { XZ.closeSheet(); } catch (e) {}
            XZ.openBeautySettings('page');
          } else reopen();
          XZ.toast('已撤销');
        }
      }
    });
    if (kind === 'card') reopen();
    else {
      XZ.lkKeepScroll && XZ.lkKeepScroll();
      try { XZ.closeSheet(); } catch (e) {}
      XZ.openBeautySettings('page');
    }
  }

  function resetCard(key) {
    /* 卡片 CSS / 其它页面 CSS（2026-12-08）：见 resetCssExtra。 */
    if (key === 'cardcss' || key === 'pagecss') {
      resetCssExtra(key === 'cardcss' ? 'card' : 'pages');
      return;
    }
    /* 气泡 CSS（2026-12-07）：它不在这张表的 look 组里——写的是
       settings.look.custom（XZ.CustomLook 那一本账），所以单独一条：
       清 CSS ＋ 关开关，撤销把两样一起还回去。 */
    if (key === 'css') {
      var UC = XZ.CustomLook;
      if (!UC || !UC.cfg) return;
      var c0 = UC.cfg();
      var beforeCss = { css: c0.css, on: c0.on };
      c0.css = '';
      c0.on = false;
      XZ.save();
      UC.apply();
      XZ.toast('气泡 CSS 已清掉', {
        ms: 3200,
        action: {
          label: '撤销',
          fn: function () {
            var c1 = UC.cfg();
            c1.css = beforeCss.css;
            c1.on = beforeCss.on;
            XZ.save();
            UC.apply();
            reopen();
            XZ.toast('已撤销');
          }
        }
      });
      reopen();
      return;
    }
    var g = KEYS[key];
    if (!g) return;
    var before = snapshot(key);
    Object.keys(g).forEach(function (grp) {
      var keys = g[grp];
      if (keys === null) { write(grp, null); return; }
      var patch = {};
      keys.forEach(function (k) { patch[k] = null; });
      write(grp, patch);
    });
    var label = { fs: '字号', font: '字体', css: '气泡 CSS', preset: '气泡样式', color: '颜色', shape: '形状', time: '时间戳', group: '消息分组', av: '头像' }[key] || '这一组';
    XZ.toast(label + '已恢复默认', {
      ms: 3200,
      action: {
        label: '撤销',
        fn: function () { restore(before); reopen(); XZ.toast('已撤销'); }
      }
    });
    reopen();
  }

  function applyPreset(id) {
    var p = null;
    for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].id === id) p = PRESETS[i];
    if (!p) return;
    write('me', null);
    write('ta', null);
    var patch = p.id === 'theme'
      ? { meBg: null, meInk: null, taBg: null, taInk: null }
      : { meBg: p.me, meInk: p.meInk, taBg: p.ta, taInk: p.taInk };
    write('cust', patch);
    XZ.toast(p.id === 'theme' ? '颜色回到随主题' : '已换成「' + p.n + '」');
    reopen();
  }

  /* 快选写完后，把同一格滑杆的读数与位置一起对齐（不然刚点的档和滑杆显示两本账）。 */
  function syncRange(pane, key, v) {
    var box = pane.querySelector('.lk-range[data-rk="' + key + '"]');
    if (!box) return;
    var inp = box.querySelector('input');
    var rv = box.querySelector('.lk-rv');
    var row = box.closest ? box.closest('.lk-row') : null;
    if (inp) inp.value = v;
    if (rv) rv.textContent = v + 'px';
    if (row) row.classList.remove('is-def');
  }

  function wire(pane) {
    /* 折叠：点卡片头；键盘也认。恢复钮不触发折叠。 */
    pane.addEventListener('click', function (e) {
      var r = e.target.closest ? e.target.closest('[data-creset]') : null;
      if (r) {
        e.preventDefault();
        e.stopPropagation();
        resetCard(r.getAttribute('data-creset'));
        return;
      }
      var bp = e.target.closest ? e.target.closest('[data-bp]') : null;
      if (bp) { applyPreset(bp.getAttribute('data-bp')); return; }
      var q = e.target.closest ? e.target.closest('[data-mlpad],[data-mlrad]') : null;
      if (q) {
        var isPad = q.hasAttribute('data-mlpad');
        var key = isPad ? 'pad' : 'radius';
        var v = +(isPad ? q.getAttribute('data-mlpad') : q.getAttribute('data-mlrad'));
        var patch = {};
        patch[key] = v;
        write('ext', patch);
        syncRange(pane, key, v);
        paintShapeQuick(pane);
        return;
      }
      var hd = e.target.closest ? e.target.closest('.lk-card-hd') : null;
      if (!hd) return;
      var card = hd.closest('.lk-card');
      var key = card && card.getAttribute('data-card');
      if (!key) return;
      var on = !card.classList.contains('is-open');
      card.classList.toggle('is-open', on);
      setOpen(key, on);
      hd.setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    pane.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var hd = e.target.closest ? e.target.closest('.lk-card-hd') : null;
      if (!hd || (e.target.closest && e.target.closest('[data-creset]'))) return;
      e.preventDefault();
      hd.click();
    });
    /* 控件一动，卡片头摘要跟着变（停 40ms 等 app 那边写完）。 */
    var timer = 0;
    function tick() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        paintSums(pane);
        paintSchemeThumbs();
      }, 40);
    }
    pane.addEventListener('input', tick, true);
    pane.addEventListener('change', tick, true);
    pane.addEventListener('click', tick, true);
  }

  function decorate() {
    var pane = last('.lk-pane[data-p="bub"]');
    if (!pane) return;
    if (!pane.__mlDone) {
      pane.__mlDone = true;
      wrapCards(pane);
      insertPresetCard(pane);
      wire(pane);
    }
    /* 字体页（2026-12-16 独立成页）：与气泡页同一副卡片观感，一张「字体」卡，
       摘要报主题自带 / 已上传那份；它不摆 ↺（移字体要删字节、走「移除字体」）。 */
    var fPane = last('.lk-pane[data-p="font"]');
    if (fPane && !fPane.__mlDone) {
      fPane.__mlDone = true;
      wrapCards(fPane);
      wire(fPane);
      paintSums(fPane);
    }
    /* 其它页签同一副卡片观感（2026-12-07 四改）：页面 / 背景 / 屏幕 / 方案 / 自己调。
       「这一位」只有一行、没有 .lk-sec，wrapGeneric 自己会空转。 */
    ['page', 'bg', 'dev', 'sch', 'user', 'one'].forEach(function (k) {
      var pn = last('.lk-pane[data-p="' + k + '"]');
      wrapGeneric(pn);
      /* 通用卡里带真账的那几张（目前只有「其它页面 CSS」）也要刷摘要。 */
      if (pn && k === 'page') paintSums(pn);
    });
    paintSums(pane);
    watchSchemes();
    decoPv(last('#lkPv'), pane);
  }

  /* app.js 在 custom-look 之后加载：等它把面板函数挂出来，再包一层「打开后装饰」。 */
  function boot() {
    if (!XZ || typeof XZ.openBeautySettings !== 'function') { setTimeout(boot, 200); return; }
    if (!XZ.__mlHooked) {
      XZ.__mlHooked = true;
      var orig = XZ.openBeautySettings;
      XZ.openBeautySettings = function () {
        var r = orig.apply(this, arguments);
        setTimeout(decorate, 0);
        return r;
      };
    }
    setTimeout(decorate, 0);
  }
  boot();
})();
