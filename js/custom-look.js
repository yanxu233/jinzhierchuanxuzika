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
  var MAX_FONT = 6 * 1024 * 1024;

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

  var fontUrl = ''; // 启动/上传后从 IDB 读回的 data URL，内存缓存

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

  function tuneCss(c) {
    var decl = '';
    Object.keys(TUNE).forEach(function (k) {
      var v = c.tw[k];
      if (v) decl += TUNE_PROP[k] + ':' + v + ';';
    });
    return decl;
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
    if (fontUrl && c.fontOn) {
      raw += ".msg-bubble{font-family:'" + FONT_FAM + "',var(--f-sans)}\n";
    }
    if (c.css) raw += cleanCss(c.css) + '\n';

    if (!raw) return { main: '', font: font };

    var scopes = c.scope === 'site'
      ? ['html.xz-uc.xz-uc']                         // 整站：两枚类够压过 .msg.msg-out .msg-bubble
      : ['html.xz-uc .cx', 'html.xz-uc .lk-pv'];     // 聊天＋预览，各包一份
    var main = '';
    scopes.forEach(function (s) {
      if (XZ.scopeRules) main += XZ.scopeRules(raw, s) + '\n';
      else main += raw + '\n'; // core 没暴露时的兜底（不该发生，但不让样式全丢）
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
    XZ.CustomLook.apply();
    if (!c || !c.fontKey || !XZ.idbGet) return;
    var k = c.fontKey.indexOf(XZ.IDB_PREFIX) === 0
      ? c.fontKey.slice(XZ.IDB_PREFIX.length) : c.fontKey;
    Promise.resolve(XZ.idbGet(k)).then(function (v) {
      if (typeof v === 'string' && v.indexOf('data:') === 0) fontUrl = v;
      else { c.fontKey = ''; c.fontName = ''; XZ.save(); }
      XZ.CustomLook.apply();
    }).catch(function () {
      c.fontKey = ''; c.fontName = ''; XZ.save(); XZ.CustomLook.apply();
    });
  };

  function fmtOf(name) {
    var m = /\.(woff2|woff|ttf|otf)$/i.exec(name || '');
    if (!m) return '';
    var e = m[1].toLowerCase();
    return e === 'ttf' ? 'truetype' : e === 'otf' ? 'opentype' : e;
  }

  XZ.CustomLook.uploadFont = function (file) {
    var c = cfg();
    if (!c || !file) return Promise.resolve(false);
    var fmt = fmtOf(file.name);
    if (!fmt) return Promise.resolve(false);
    if (file.size > MAX_FONT) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var r = new FileReader();
      r.onload = function () {
        var url = String(r.result || '');
        if (!XZ.idbSet) { resolve(false); return; }
        Promise.resolve(XZ.idbSet(FONT_RAW_KEY, url)).then(function () {
          fontUrl = url;
          c.fontKey = XZ.IDB_PREFIX + FONT_RAW_KEY;
          c.fontName = file.name || '上传的字体';
          c.fontFmt = fmt;
          c.fontOn = true;
          c.on = true; // 传了就该看得见；页底「用这套」跟着现身并打开，别让人以为没生效
          XZ.save();
          XZ.CustomLook.apply();
          resolve(true);
        }).catch(function () { resolve(false); });
      };
      r.onerror = function () { resolve(false); };
      r.readAsDataURL(file);
    });
  };

  XZ.CustomLook.clearFont = function () {
    var c = cfg();
    fontUrl = '';
    if (c) { c.fontKey = ''; c.fontName = ''; c.fontFmt = 'woff2'; }
    try { if (XZ.idbDel) XZ.idbDel(FONT_RAW_KEY); } catch (e) {}
    XZ.save();
    XZ.CustomLook.apply();
  };

  /* 还原出厂：开关、CSS、微调、字体全清。给整页面板那枚「全部还原」用。 */
  XZ.CustomLook.reset = function () {
    var c = cfg();
    if (!c) return;
    c.on = false; c.css = ''; c.scope = 'chat'; c.tw = {};
    fontUrl = '';
    try { if (XZ.idbDel) XZ.idbDel(FONT_RAW_KEY); } catch (e) {}
    c.fontKey = ''; c.fontName = ''; c.fontFmt = 'woff2'; c.fontOn = true;
    XZ.save();
    XZ.CustomLook.apply();
  };
})();
