/* 音讯 · 官方外链与合规取句
   ------------------------------------------------------------------
   只做三件被官方允许的事：
   1) 嵌网易云「官方外链播放器」—— iframe 里是网易云自己的页面，来源标识保留；
   2) 搜索时跳到网易云官方搜索页，不在站内播放、不做实质替代；
   3) 随机一句只从「公版文本 / 开放许可 / 自有字卡库」里抽，不抓商业歌词。

   法理备注：标注歌名歌手只解决署名权（《著作权法》第 10 条第一款第二项），
   复制权 / 信息网络传播权（第五、十二项）仍需单独许可；《著作权法》第 24 条
   「应当指明作者姓名、作品名称」是合理使用的必要条件而非充分条件。
   歌名、歌手等事实性元数据不构成作品（第 5 条、北京高院审理指南 2.4/2.5），可自由展示。

   红线：不取音频直链、不抓歌词全文、不缓存封面、不复制榜单歌单、不放 privateKey。
   只挂 XZ.*，不调用任何其他页面；脚本按 AGENTS.md 插在 app.js 之前。
------------------------------------------------------------------ */
(function (root) {
  'use strict';
  var XZ = root.XZ || (root.XZ = {});
  var HOST = 'https://music.163.com';
  var doc = root.document;

  /* 公版短句：作者逝世远超「终生 + 50 年」保护期（《著作权法》第 23 条），
     原文可自由抽取、改编、商用；署名权无期限（第 22 条），所以仍标出处。
     只取古籍原文，不取现代点校本的标点、注释、白话译文（点校本另有著作权）。 */
  var LINES = [
    { t: '行到水穷处，坐看云起时。', f: '王维 · 终南别业' },
    { t: '山高月小，水落石出。', f: '苏轼 · 后赤壁赋' },
    { t: '蒹葭苍苍，白露为霜。', f: '诗经 · 秦风 · 蒹葭' },
    { t: '昔我往矣，杨柳依依。', f: '诗经 · 小雅 · 采薇' },
    { t: '关关雎鸠，在河之洲。', f: '诗经 · 周南 · 关雎' },
    { t: '桃之夭夭，灼灼其华。', f: '诗经 · 周南 · 桃夭' },
    { t: '采菊东篱下，悠然见南山。', f: '陶渊明 · 饮酒' },
    { t: '但愿人长久，千里共婵娟。', f: '苏轼 · 水调歌头' },
    { t: '落霞与孤鹜齐飞，秋水共长天一色。', f: '王勃 · 滕王阁序' },
    { t: '海内存知己，天涯若比邻。', f: '王勃 · 送杜少府之任蜀州' },
    { t: '海上生明月，天涯共此时。', f: '张九龄 · 望月怀远' },
    { t: '大漠孤烟直，长河落日圆。', f: '王维 · 使至塞上' },
    { t: '明月松间照，清泉石上流。', f: '王维 · 山居秋暝' },
    { t: '春江潮水连海平，海上明月共潮生。', f: '张若虚 · 春江花月夜' },
    { t: '举头望明月，低头思故乡。', f: '李白 · 静夜思' },
    { t: '长风破浪会有时，直挂云帆济沧海。', f: '李白 · 行路难' },
    { t: '会当凌绝顶，一览众山小。', f: '杜甫 · 望岳' },
    { t: '随风潜入夜，润物细无声。', f: '杜甫 · 春夜喜雨' },
    { t: '竹杖芒鞋轻胜马，一蓑烟雨任平生。', f: '苏轼 · 定风波' },
    { t: '晚来天欲雪，能饮一杯无？', f: '白居易 · 问刘十九' },
    { t: '野火烧不尽，春风吹又生。', f: '白居易 · 赋得古原草送别' },
    { t: '日出江花红胜火，春来江水绿如蓝。', f: '白居易 · 忆江南' },
    { t: '人生如逆旅，我亦是行人。', f: '苏轼 · 临江仙' },
    { t: '大江东去，浪淘尽，千古风流人物。', f: '苏轼 · 念奴娇 · 赤壁怀古' },
    { t: '回首向来萧瑟处，归去，也无风雨也无晴。', f: '苏轼 · 定风波' },
    { t: '无可奈何花落去，似曾相识燕归来。', f: '晏殊 · 浣溪沙' },
    { t: '衣带渐宽终不悔，为伊消得人憔悴。', f: '柳永 · 蝶恋花' },
    { t: '两情若是久长时，又岂在朝朝暮暮。', f: '秦观 · 鹊桥仙' },
    { t: '莫道不销魂，帘卷西风，人比黄花瘦。', f: '李清照 · 醉花阴' },
    { t: '山重水复疑无路，柳暗花明又一村。', f: '陆游 · 游山西村' },
    { t: '纸上得来终觉浅，绝知此事要躬行。', f: '陆游 · 冬夜读书示子聿' },
    { t: '问渠那得清如许？为有源头活水来。', f: '朱熹 · 观书有感' },
    { t: '庭有枇杷树，吾妻死之年所手植也。', f: '归有光 · 项脊轩志' },
    { t: '落红不是无情物，化作春泥更护花。', f: '龚自珍 · 己亥杂诗' },
    { t: '知者不惑，仁者不忧，勇者不惧。', f: '论语 · 子罕' },
    { t: '三人行，必有我师焉。', f: '论语 · 述而' },
    { t: '上善若水，水善利万物而不争。', f: '道德经' },
    { t: '路漫漫其修远兮，吾将上下而求索。', f: '屈原 · 离骚' },
    { t: '不以物喜，不以己悲。', f: '范仲淹 · 岳阳楼记' },
    { t: '出淤泥而不染，濯清涟而不妖。', f: '周敦颐 · 爱莲说' },
    { t: '天苍苍，野茫茫，风吹草低见牛羊。', f: '敕勒歌' },
    { t: '少壮不努力，老大徒伤悲。', f: '汉乐府 · 长歌行' }
  ];

  /* 生成官方外链播放器地址。
     type: 0 = 歌单 / 2 = 单曲
     height: 32 = 小（只有进度条）、66 = 中（封面 + 进度）、其它 = 大（含曲目列表）
     id 请从网易云官网「生成外链播放器」复制，不要自己猜。 */
  function embedURL(o) {
    o = o || {};
    var id = String(o.id == null ? '' : o.id).replace(/\D/g, '');
    if (!id) return '';
    var q = [
      'type=' + (o.type === 2 ? 2 : 0),
      'id=' + id,
      'auto=' + (o.auto ? 1 : 0),
      'height=' + (parseInt(o.height, 10) > 0 ? parseInt(o.height, 10) : 430)
    ];
    var bg = String(o.bg || '').replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(bg)) q.push('bg=' + bg);
    return HOST + '/outchain/player?' + q.join('&');
  }

  /* src 里的 height 决定播放器长相，iframe 自身的 height 决定外框高度，两者不是一回事 */
  function frameHeight(styleHeight) {
    var h = parseInt(styleHeight, 10);
    if (h === 32) return 66;
    if (h === 66) return 110;
    return 430;
  }

  function mountEmbed(el, o) {
    if (!el || !doc) return null;
    var src = embedURL(o);
    el.innerHTML = '';
    if (!src) {
      el.innerHTML = '<p class="hint">先填一个有效的歌单 / 单曲 ID</p>';
      return null;
    }
    var f = doc.createElement('iframe');
    f.title = '网易云音乐官方外链播放器';
    f.setAttribute('frameborder', 'no');
    f.setAttribute('border', '0');
    f.setAttribute('marginwidth', '0');
    f.setAttribute('marginheight', '0');
    f.setAttribute('allow', 'autoplay');
    f.setAttribute('loading', 'lazy');
    f.width = String(o.width || 330);
    f.height = String(o.frameHeight || frameHeight(o.height));
    f.src = src;
    el.appendChild(f);
    return f;
  }

  /* 搜索：整页跳到网易云官方搜索结果，不在自己站内播放 */
  function searchURL(kw) {
    return HOST + '/#/search/m/?s=' + encodeURIComponent(String(kw || '').trim());
  }

  function openSearch(kw) {
    var s = String(kw || '').trim();
    if (!s) return false;
    root.open(searchURL(s), '_blank', 'noopener');
    return true;
  }

  /* 解析从官网「生成外链播放器」复制出来的 iframe 代码，避免手敲参数出错 */
  function parseOutchain(code) {
    var m = String(code || '').match(/outchain\/player\?([^"'\s<>]+)/);
    if (!m) return null;
    var qs = {};
    m[1].split('&').forEach(function (kv) {
      var p = kv.split('=');
      if (p[0]) qs[p[0]] = decodeURIComponent(p[1] || '');
    });
    var id = String(qs.id || '').replace(/\D/g, '');
    if (!id) return null;
    return {
      type: qs.type === '2' ? 2 : 0,
      id: id,
      auto: qs.auto === '1',
      height: parseInt(qs.height, 10) > 0 ? parseInt(qs.height, 10) : 430,
      bg: /^[0-9a-fA-F]{6}$/.test(String(qs.bg || '').replace(/^#/, '')) ? qs.bg : ''
    };
  }

  /* pool 可传自有字卡库（形如 [{t,f}]），recent 是最近不重复窗口，口径与 XZ.pick 一致 */
  function pickLine(pool, recent) {
    var a = (pool && pool.length) ? pool : LINES;
    var r = recent || [];
    var c = a.filter(function (x) { return r.indexOf(x.t) < 0; });
    if (!c.length) c = a;
    return c[Math.floor(Math.random() * c.length)];
  }

  /* 把外部语料统一成 [{t,f}]：支持字符串数组 / {t,f} / {text,source} / {content,from}。
     只管格式，不管版权——调用方须自己确认这批句子可自由使用（公版 / CC / 自有）。
     用途：从 chinese-poetry 之类 MIT 数据集、维基文库公版原文、或自有字卡库导入。 */
  function normalizePool(raw) {
    if (!raw || !raw.length) return [];
    return raw.map(function (x) {
      if (typeof x === 'string') return { t: x, f: '' };
      x = x || {};
      return {
        t: String(x.t || x.text || x.content || x.line || ''),
        f: String(x.f || x.source || x.from || x.author || '')
      };
    }).filter(function (x) { return x.t.length > 0; });
  }

  /* 「今日歌卡」：只展示歌名 / 歌手 / 出处这类事实性元数据，歌词文字不进页面，
     点击后跳官方歌曲页。作品标题、人物称谓一般不作为作品保护（北京高院审理指南 2.5）。 */
  function songURL(id) {
    var n = String(id == null ? '' : id).replace(/\D/g, '');
    return n ? HOST + '/#/song?id=' + n : '';
  }
  function openSong(id) {
    var u = songURL(id);
    if (!u) return false;
    root.open(u, '_blank', 'noopener');
    return true;
  }

  XZ.OfficialMusic = {
    HOST: HOST,
    LINES: LINES,
    embedURL: embedURL,
    frameHeight: frameHeight,
    mountEmbed: mountEmbed,
    searchURL: searchURL,
    openSearch: openSearch,
    parseOutchain: parseOutchain,
    pickLine: pickLine,
    normalizePool: normalizePool,
    songURL: songURL,
    openSong: openSong
  };
})(typeof window !== 'undefined' ? window : this);
