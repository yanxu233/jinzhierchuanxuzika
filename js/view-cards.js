/* 字卡库 · 独立页（#/cards）
   两本书：公用字卡（谁都用得到）与专属字卡（只绑给这一位）；2026-12-03 起多了大众字卡一本。
   分类照 mochi 那七类，全收：主字卡（TA 说话用的）、颜文字、emoji、
   表情包、图片、拍一拍、语音。带字节的三类在本机 IndexedDB，卡里只留 idb:<key>。
   写入只走 XZ.* ：XZ.newGroup / setGroup / delGroup / addCards / setCard / delCard；
   进出格式走 XZ.io（认言字卡、mochi 全量、mochi 裸库、TXT、序字卡自家五种）。 */
(function () {
  'use strict';
  var XZ = window.XZ;

  /* 语音条名字的收口与弹层名字行（2026-12-01）：这页是懒加载的，
     样式随本页挂上，进字卡库就一定生效，不另开全局样式表。 */
  (function ensureVoiceCss() {
    if (document.getElementById('xz-voice-css')) return;
    var s = document.createElement('style');
    s.id = 'xz-voice-css';
    s.textContent =
      '.lib-voice .wvt{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.lib-voname{display:flex;align-items:center;gap:10px;margin:2px 0 12px}' +
      '.lib-voname>span{flex:0 0 auto;font-family:var(--f-sans);font-size:12px;letter-spacing:.02em;color:var(--text-2)}' +
      '.lib-voname .input{flex:1 1 auto;min-width:0;height:40px;border-radius:999px;padding:0 14px;background:var(--card-2);font-size:13.5px}' +
      '.lib-add.lib-add-audio .pbtn{flex:1 1 0;min-width:0}';
    document.head.appendChild(s);
  })();

  /* 搜索结果先摊这么多条；更多的按「显示更多」一段段接。
     5000 张的库里一次画 5000 行＝3 万个 DOM 节点，真机每敲一个字要半秒，
     所以重库再加 150ms 防抖（轻库照旧即时）。 */
  var SEARCH_PAGE = 80;
  var LIST_PAGE = 200;
  var st = { scope: 'public', cat: '主字卡', gid: null, q: '', focus: null, sp: SEARCH_PAGE,
    qscope: '', listLimit: LIST_PAGE, offOnly: false };
  /* 搜索范围三档（2026-12-07）：''＝自动（抽屉筛开着→「抽屉内」，否则「整本」），
     'dw'＝只在当前抽屉装的分组里搜，'book'＝整本，'all'＝三本（全局，不吃抽屉筛）。
     词与档位互不干扰：换档只重摊结果，不动 st.q，也不动列表页的抽屉筛。 */
  /* 字卡库这一页「在看谁」（2026-12-06）：占比面板、专属书的取卡总闸、抽屉可用张数
     共用同一位；换人只影响这一页，不动聊天页。重挂（离开再回来）时归零，
     回到当前会话那一位。 */
  var libWhoCid = '';
  /* 列表滚动位置：进组前记、返回列表时还（2026-11-28 体检实抓——返回回列表
     这一手把人送回顶部，深处第十几组又要从头滚）。fromGroup 区分「从组回来」
     与「列表内重画」——重画时保住用户此刻的高度，别拿旧值拉走。切书/跨书归零。 */
  var listScroll = 0, fromGroup = false;
  /* 切换抽屉（换当前抽屉）时列表要从头看：置一次，paintList 收尾把 scrollTop 压回 0。 */
  var resetTop = false;
  /* 分组行长按（2026-12-04）：500ms 不出 8px 就开「快捷操作」；
     松手后那一拍 click 要被吃掉，否则菜单与组详情一起弹。桌面右键同一条路。 */
  var libHoldT = 0, libHoldX = 0, libHoldY = 0, libHoldAt = 0;
  function cancelLibHold() { if (libHoldT) { clearTimeout(libHoldT); libHoldT = 0; } }
  /* 组内三态跟着 gid 走：换组/回列表/切书时清干净，别把 A 组选中的下标带到 B 组。 */
  var lastGid = null;
  /* 书架排序与置顶是本机偏好（不进存档、不随导出走）：
     每台机器的习惯不一样，也不该因为恢复备份被改掉。 */
  var LIB_SORT_KEY = 'xz-lib-sort', LIB_PIN_KEY = 'xz-lib-pin';
  function libReadSort() {
    try {
      var v = localStorage.getItem(LIB_SORT_KEY);
      return (v === 'name' || v === 'count') ? v : 'default';
    } catch (e) { return 'default'; }
  }
  function libReadPins() {
    try {
      var m = JSON.parse(localStorage.getItem(LIB_PIN_KEY) || '{}');
      return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
    } catch (e) { return {}; }
  }
  var libSort = libReadSort();
  var libPins = libReadPins();
  function libWriteSort() {
    try { localStorage.setItem(LIB_SORT_KEY, libSort); } catch (e) {}
  }
  function libWritePins() {
    try { localStorage.setItem(LIB_PIN_KEY, JSON.stringify(libPins)); } catch (e) {}
  }
  /* 「本次导入」标记（2026-12-04）：导入落库后把这一回碰到的组 id 记在本机
     （localStorage，不进存档、不随导出走），字卡库列表顶部据此给一格入口。
     ids＝所有收到卡的组（新建＋并进老组），newIds＝这一回新建的组——
     只有新建组允许整组删掉；并进老组的那份删了会连老卡一起带走。 */
  var LIB_IMP_KEY = 'xz-lib-import';
  function libImpRead() {
    try {
      var m = JSON.parse(localStorage.getItem(LIB_IMP_KEY) || 'null');
      if (!m || typeof m !== 'object') return null;
      var ids = Array.isArray(m.ids) ? m.ids.filter(function (x) { return typeof x === 'string' && x; }) : [];
      var newIds = Array.isArray(m.newIds) ? m.newIds.filter(function (x) { return typeof x === 'string' && x; }) : [];
      if (!ids.length) return null;
      return { at: +m.at || 0, ids: ids, newIds: newIds };
    } catch (e) { return null; }
  }
  function libImpWrite(m) {
    try {
      if (!m || !m.ids || !m.ids.length) localStorage.removeItem(LIB_IMP_KEY);
      else localStorage.setItem(LIB_IMP_KEY, JSON.stringify(m));
    } catch (e) {}
  }
  /* 只留库里还活着的组；被删掉的顺手从标记里摘掉（下次不用再清一遍）。 */
  function libImpLive() {
    var m = libImpRead();
    if (!m) return null;
    var have = {};
    XZ.groups().forEach(function (g) { if (g && g.id) have[g.id] = 1; });
    var ids = m.ids.filter(function (id) { return have[id]; });
    var newIds = m.newIds.filter(function (id) { return have[id]; });
    if (!ids.length) { libImpWrite(null); return null; }
    if (ids.length !== m.ids.length || newIds.length !== m.newIds.length) {
      m.ids = ids;
      m.newIds = newIds;
      libImpWrite(m);
    }
    return m;
  }
  function libImpSave(out) {
    if (!out || !Array.isArray(out.ids) || !out.ids.length) return;
    libImpWrite({
      at: Date.now(),
      ids: out.ids,
      newIds: Array.isArray(out.newIds) ? out.newIds : []
    });
  }
  function libImpDate(t) {
    var d = new Date(t || Date.now());
    if (!isFinite(d.getTime())) return '';
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }

  function freshLg() {
    return {
      gid: null, q: '', select: false, sort: false, dupOnly: false, offOnly: false, dwAll: false,
      selected: {}, dupCount: {}, dupExtra: {}, dupN: 0, dupGroups: 0,
      undo: null, view: [], prefix: [], heights: {}, metricDirty: true,
      cardsRef: null, cardsLen: -1, order: null, range: '', raf: 0,
      virtual: false, drag: null, dragAt: 0, playing: null, holdAt: 0
    };
  }
  var lg = freshLg();
  function resetLg() {
    if (lg.raf) cancelAnimationFrame(lg.raf);
    lg = freshLg();
  }
  function invalidateCards() {
    lg.metricDirty = true;
    lg.heights = {};
    lg.prefix = [];
    lg.range = '';
    lg.order = null;
  }
  function textKey(c) { return String(c == null ? '' : c).trim(); }
  /* 复制一句到剪贴板（2026-12-01）：卡片面板「复制这一句」用。
     与信讯/聊天那条链同口径：先走异步剪贴板，不行退回 execCommand。 */
  function copyPlain(text, ok, no) {
    function legacy() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        var r = document.execCommand('copy');
        document.body.removeChild(ta);
        return r;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, function () {
        if (legacy()) ok(); else if (no) no();
      });
    } else if (legacy()) ok(); else if (no) no();
  }
  function hashText(s) {
    var h = 2166136261, v = String(s == null ? '' : s);
    for (var i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36);
  }
  function dupKey(c) { return textKey(c); }

  /* 别处跳进来时可以点名要哪一本、哪一类——
     聊天页表情包面板的「管理」就带 ?scope=own&cat=表情包 过来，
     不然跳过去还停在「主字卡」，等于让人再找一次。 */
  function applyHash() {
    var q = location.hash.split('?')[1] || '';
    if (!q) return;
    var gid = '';
    q.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i < 0) return;
      var k = decodeURIComponent(kv.slice(0, i));
      var v = decodeURIComponent(kv.slice(i + 1));
      if (k === 'scope' && (v === 'public' || v === 'mass' || v === 'own')) st.scope = v;
      if (k === 'cat' && XZ.CATS.indexOf(v) >= 0) st.cat = v;
      /* 聊天页面板「去字卡库改」会点着组 id 进来：直接落到那一组的详情页，
         省得再让人在列表里找一次。找不到就照旧停在列表。 */
      if (k === 'gid') gid = v;
    });
    st.gid = null;
    if (gid) {
      var g = XZ.groupById ? XZ.groupById(gid) : null;
      if (g) { st.scope = scopeOf(g); st.cat = g.category; st.gid = g.id; }
    }
  }

  function contactName() { return XZ.contactName(); }

  /* 三本书（2026-12-03）：大众 / 公用 / 专属。大众实际也人人可用，
     只是单开一本好区分；旧档没有 mass，一律照旧落回 public。 */
  function scopeOf(g) {
    if (g && g.scope === 'own') return 'own';
    return (g && g.scope === 'mass') ? 'mass' : 'public';
  }
  function scopeLabel(s) { return s === 'own' ? '专属字卡' : (s === 'mass' ? '大众字卡' : '公用字卡'); }
  function scopeShort(s) { return s === 'own' ? '专属' : (s === 'mass' ? '大众' : '公用'); }
  /* 停用（2027-01-01 用户：「停用的分组和停用的字卡无法单独查找然后修改权限；
     已经停用的字卡无法开启」）：
        · 组停用 g.off＋单卡停用 g.offCards 都算「停用」，列表与搜索里统一筛得出来；
        · 整组停用时，组里的卡实际都抽不到：卡片行与「给 TA 用」都按有效停用
          （cardOffEff）显示，不再假装「开着」；卡片层还带「恢复这一组」一行，
          组设置里的停用钮也当场回显文案与提示（旧代码点了不更新，像点不动）。 */
  function groupHasOff(g) {
    if (!g) return false;
    if (g.off) return true;
    return Array.isArray(g.offCards) && g.offCards.length > 0;
  }
  function groupOffCardN(g) {
    if (!g || !Array.isArray(g.offCards)) return 0;
    var have = g.cards || [];
    var n = 0;
    g.offCards.forEach(function (c) { if (have.indexOf(c) >= 0) n++; });
    return n;
  }
  function cardOffEff(g, c) {
    return !!(g && g.off) || (!!XZ.cardIsOff && XZ.cardIsOff(g, c));
  }
  /* 停用管理面板里给图片／语音／文字卡一个可读名字（图与音没有原文，带序号才分得清）。 */
  function libCardLabel(g, c, i) {
    if (typeof c !== 'string') return '';
    if (g.category === '语音') return (XZ.voiceNameOf && XZ.voiceNameOf(c)) || ('语音 ' + (i + 1));
    if (g.category === '图片' || g.category === '表情包') return g.category + ' ' + (i + 1);
    return c;
  }

  /* ---------- 专属归属（2026-12-01，照言字卡绑定层移植） ----------
     病根＝XZ.contactId() 会静默回落到最近会话／第一位联系人：
     新建专属组时「绑给谁」从来没法挑，绑错了也改不了；contactId 空的专属组
     谁都抽不到（groupUsableFor：g.contactId === who 永假）＝死账，页面上
     却看不出。现在：绑人弹层一处（未绑定态明说、✓ 标当前、批量绑其余）、
     新建时给谁可选人、组设置能换人、列表行与组详情都标归属。 */

  /* 单聊联系人（群不当字卡的主人——群只继承成员的卡） */
  function singlesOf() {
    return XZ.contacts().filter(function (c) { return c && c.kind !== 'group'; });
  }
  /* 归属名：认通讯录里真有这个人，找不到（删了联系人）＝''——
     别用 XZ.contactName，它找不到会回落到第一位联系人，会念错人。 */
  function ownerNameOf(id) {
    if (!id) return '';
    var list = XZ.contacts();
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) return list[i].name || '未命名';
    }
    return '';
  }
  function boundTag(g) {
    if (scopeOf(g) !== 'own') return '';
    var nm = ownerNameOf(g.contactId);
    return nm ? '<em class="tag dim">@' + XZ.esc(nm) + '</em>'
              : '<em class="tag">未绑定</em>';
  }
  /* 这一页能选的人（2026-12-07 用户口径：「群聊里的联系人用的当然还是单聊联系人的字卡，
     应该只是把单聊现有的联系人拉进来」）：
       群聊里＝**这个群的成员**（他们本来就是单聊联系人，字卡/占比都还是自己那一本；
       群不单独占一份字卡）；群空着或成员都删了才落回全部单聊；
       单聊里＝全部单聊联系人。 */
  function libWhoPool() {
    var gid = XZ.contactId();
    if (XZ.isGroup && XZ.isGroup(gid)) {
      var out = [], seen = {};
      var ms = (XZ.liveMembers ? XZ.liveMembers(gid) : XZ.membersOf(gid)) || [];
      ms.forEach(function (m) {
        if (!m || !m.id || seen[m.id]) return;
        var c = null;
        try { c = XZ.contact(m.id); } catch (e) {}
        /* ⚠ XZ.contact 找不到会回落到第一位联系人——必须核对 id，别把别人挂成成员。 */
        if (!c || c.id !== m.id || c.kind === 'group') return;
        seen[m.id] = 1;
        out.push(c);
      });
      if (out.length) return out;
    }
    return singlesOf();
  }
  /* 这一页在看谁：先认页内选中的人（还在这一页的名单里），否则当前会话，再否则第一位。 */
  function libWho() {
    var list = libWhoPool(), i, want = XZ.contactId();
    for (i = 0; i < list.length; i++) if (list[i].id === libWhoCid) return libWhoCid;
    for (i = 0; i < list.length; i++) if (list[i].id === want) return want;
    return list.length ? list[0].id : want;
  }
  function libWhoName() {
    var id = libWho();
    var nm = ownerNameOf(id);
    return nm || XZ.contactName(id);
  }
  /* 专属抽屉是按人各一叠的：这些口一律带上「这一页在看谁」。
     ⚠ 别在 view-cards 里直呼 XZ.drawerCfg(scope)／drawerById(scope,…)：不带 cid 会读
     「当前会话」那一叠——群聊里就是群自己那本（新建到成员名下却从群里读，等于写丢）。 */
  function dCid(scope) { return (scope || st.scope) === 'own' ? libWho() : ''; }
  function dCfg(scope) { return XZ.drawerCfg(scope, dCid(scope)); }
  function dById(scope, id) { return XZ.drawerById(scope, id, dCid(scope)); }
  function dSet(scope, id, patch) { return XZ.drawerSet(scope, id, patch, dCid(scope)); }
  function dMode(scope, mode) { return XZ.drawerSetMode(scope, mode, dCid(scope)); }
  function dDel(scope, id) { return XZ.drawerDel(scope, id, dCid(scope)); }
  /* 抽屉改名输入（2026-12-31 用户：「无法设置不同抽屉的抽屉名字」）。
     以前只在 change（失焦）时保存：手机上打完结名字直接点返回/空白处关面板，
     change 不触发，名字就丢了。现在边打边存（输入法组词期间不当真），
     失焦/回车立即落账；清空则回退原名，不把抽屉改成空名。 */
  function wireDrawerNameInput(inp, scope, id) {
    if (!inp) return;
    var timer = 0;
    function save(forceReset) {
      if (timer) { clearTimeout(timer); timer = 0; }
      var cur = dById(scope, id);
      if (!cur || cur.all) return;
      var raw = String(inp.value == null ? '' : inp.value);
      var v = raw.trim();
      if (!v) {
        if (forceReset) inp.value = cur.name;
        return;
      }
      if (v !== cur.name) dSet(scope, id, { name: v });
    }
    inp.addEventListener('compositionstart', function () {
      if (timer) { clearTimeout(timer); timer = 0; }
    });
    inp.addEventListener('input', function (e) {
      if (e && e.isComposing) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = 0; save(false); }, 220);
    });
    inp.addEventListener('compositionend', function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () { timer = 0; save(false); }, 120);
    });
    inp.addEventListener('change', function () { save(true); });
    inp.addEventListener('blur', function () { save(true); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(true); inp.blur(); }
    });
  }
  /* 一只抽屉实际引用了哪些组：整组勾的 + 挑过单卡的组都算——
     单卡引用的组不列出来，那几张卡就找不着了。 */
  function drawerRefIds(d) {
    var ids = {};
    (d.groups || []).forEach(function (gid) { ids[gid] = 1; });
    (d.cards || []).forEach(function (x) { if (x && x.g) ids[x.g] = 1; });
    return ids;
  }
  /* 库页列表（及分类计数/搜索/组详情）只跟「当前抽屉」(active) 走——
     2026-12-31 二改起同时模式也只看当前这只（点芯片切换）；同时档的并集
     只影响 TA 取卡（core 的 drawerFilter）。「全部」＝整本都算（不筛）。
     2026-12-26 收严到单卡：挑过单卡的组只算/只露抽屉里那几张，不再整组露出
     （用户：「不同抽屉没有完全隔开」）。 */
  function drawerSelOf(cfg, act) {
    var sel = { all: false, scoped: false, groups: {}, cards: {}, byG: {}, cfg: cfg };
    act.forEach(function (d) {
      if (d.all) { sel.all = true; return; }
      (d.groups || []).forEach(function (gid) { sel.groups[gid] = 1; });
      (d.cards || []).forEach(function (x) {
        if (!x || !x.g || typeof x.t !== 'string') return;
        var k = x.g + '\u0000' + x.t;
        if (sel.cards[k]) return;
        sel.cards[k] = 1;
        (sel.byG[x.g] = sel.byG[x.g] || {})[x.t] = 1;
      });
    });
    sel.scoped = act.length > 0 && !sel.all;
    return sel;
  }
  /* 库页（列表／分类计数／搜索／组详情）永远只跟「当前抽屉」走（active，点芯片切换）。
     2026-12-31 用户：「切换不同抽屉的按钮很不方便，会直接把某一个抽屉的使用关闭。
     实际上我只是需要切换抽屉，然后去里面添加字卡。」——同时模式以前点芯片是开/关，
     列表又是多只并集：点一下就把正在用的抽屉关了，也看不出自己切到了哪只。
     现在同时模式只决定 TA 取卡的并集（见 core 的 drawerFilter），库页始终看当前这只。 */
  function drawerSel(scope) {
    var cfg = dCfg(scope);
    var act = cfg.list.filter(function (d) { return d.id === cfg.active; });
    return drawerSelOf(cfg, act);
  }
  /* TA 真正会抽的池子：切换档＝当前这只；同时档＝勾上的几只并集（只给提示/告警用，
     别拿它筛库页列表）。 */
  function drawerPoolSel(scope) {
    var cfg = dCfg(scope);
    var act = cfg.mode === 'together'
      ? cfg.list.filter(function (d) { return d.on; })
      : cfg.list.filter(function (d) { return d.id === cfg.active; });
    return drawerSelOf(cfg, act);
  }
  function dwCardOk(sel, g, c) {
    if (!sel || !sel.scoped) return true;
    if (sel.groups[g.id]) return true;
    var m = sel.byG[g.id];
    return !!(m && typeof c === 'string' && m[c]);
  }
  function dwCount(sel, g) {
    var arr = g.cards || [];
    if (!sel || !sel.scoped) return arr.length;
    if (sel.groups[g.id]) return arr.length;
    var m = sel.byG[g.id];
    if (!m) return 0;
    var n = 0;
    arr.forEach(function (c) { if (typeof c === 'string' && m[c]) n++; });
    return n;
  }
  function dwGroupOk(sel, g) {
    if (!sel || !sel.scoped) return true;
    if (sel.groups[g.id]) return true;
    return dwCount(sel, g) > 0;
  }
  /* 「这一位」那一排胶囊：点谁就把这一页切到谁（占比/取卡总闸/抽屉张数一起换）。
     群聊里这一排是「群里的哪一位成员」——成员用的还是自己单聊那本字卡。 */
  function whoChipsHTML(id) {
    return '<div class="lib-whorow"><span class="lib-whok">' +
      (XZ.isGroup && XZ.isGroup() ? '群里这一位' : '这一位') + '</span>' +
      '<div class="bp-who lib-whos" id="libWho" role="group" aria-label="字卡库看哪一位联系人">' +
      libWhoPool().map(function (c) {
        var on = c.id === id;
        return '<button class="bp-whobtn' + (on ? ' on' : '') + '" type="button" ' +
          'data-bpwho="' + XZ.esc(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
          '<span class="c-ava">' + XZ.faceHTML(c.id) + '</span>' +
          '<span class="bp-whonm">' + XZ.esc(c.name || '联系人') + '</span></button>';
      }).join('') + '</div></div>';
  }
  /* 绑人弹层：挑人 → onPick(id, also)。
     opts.noFree＝不给「未绑定」那一行（改专属时没有解绑可言）；
     opts.batch＝带「其余未绑定的专属组一起给 TA」的勾（言字卡 #412 同款）。 */
  function openBindPicker(cur, opts, onPick) {
    opts = opts || {};
    var owners = singlesOf();
    var rest = opts.batch ? XZ.groups().filter(function (x) {
      return x && (!opts.group || x.id !== opts.group.id) && scopeOf(x) === 'own' && !x.contactId;
    }) : [];
    var rows = [];
    if (!opts.noFree) {
      rows.push({ id: '', label: '未绑定（TA 用不到这组字卡）' });
    }
    owners.forEach(function (c) {
      rows.push({ id: c.id, label: c.name || '未命名' });
    });
    /* 群也能绑专属（#216）：这张表原来只列单聊，于是「改专属」改成先挑人之后
       （2026-12-01），在群会话里点它只能挑到某位成员，**群里那本绑不回群自己**。
       当前正开着的是一个群时，末尾补一行「这个群」——不把别的群也列进来，
       绑群的主语仍是「此刻这一本」。 */
    if (XZ.isGroup && XZ.isGroup()) {
      var gnow = XZ.contact();
      if (gnow && gnow.id) rows.push({ id: gnow.id, label: (gnow.name || '这个群') + '（这个群）' });
    }
    var body =
      (cur ? '' : '<p class="hint">这组卡现在「未绑定」＝哪位 TA 都取不到；点下面一位，这组就归 TA 用。</p>') +
      rows.map(function (r) {
        return '<div class="row"><span class="k">' + XZ.esc(r.label) + '</span>' +
          '<button class="pbtn ghost" type="button" data-bind="' + XZ.esc(r.id) + '">' +
          (cur === r.id ? '✓ 在 TA 名下' : '绑给 TA') + '</button></div>';
      }).join('') +
      (owners.length ? '' : '<p class="hint">还没有联系人：先到聊天页右上加一位，再来把字卡绑给 TA。</p>') +
      (opts.batch && rest.length
        ? '<div class="row"><span class="k">同时把其余 ' + rest.length + ' 个未绑定的专属分组也绑给 TA<small>导进来一整本时不用一组组点</small></span>' +
          '<input type="checkbox" class="sw" id="bindAlso"></div>'
        : '');
    XZ.sheet(opts.title || '绑给谁', body, function (bd) {
      bd.querySelectorAll('[data-bind]').forEach(function (b) {
        b.addEventListener('click', function () {
          var also = opts.batch && !!bd.querySelector('#bindAlso') && bd.querySelector('#bindAlso').checked;
          XZ.closeSheet();
          onPick(b.dataset.bind, also, rest);
        });
      });
    });
  }

  function catCounts(scope, sel) {
    var out = {};
    XZ.groups().forEach(function (g) {
      if (scopeOf(g) !== scope) return;
      if (!g.category) return;
      if (sel && !dwGroupOk(sel, g)) return;
      out[g.category] = (out[g.category] || 0) + (sel ? dwCount(sel, g) : (g.cards || []).length);
    });
    return out;
  }

  XZ.ViewCards = {
    mount: function (root) {
      /* 功能开关：聊天字卡（lib）关着就不进这页；若日程/状态字卡还开着，直接开那本面板。 */
      if (XZ.featOn && !XZ.featOn('lib')) {
        if (XZ.featOn('cardlib') && XZ.openCardLib) { try { XZ.openCardLib(); } catch (e) {} }
        location.hash = '#/home';
        return;
      }
      /* 每次进字卡库都从「当前会话那一位」开始（页内换人只活在这一次里）。
         ⚠ 2026-12-24：在字卡库页面上从侧边抽屉切了联系人时，页面不重挂，
         这里记住上一次会话联系人；会话联系人一变就把页内选的人和打开的组
         一起归零，回到新会话那一位（不然新组／新卡还落旧人那一叠）。 */
      libWhoCid = '';
      var lastSessionCid = XZ.contactId() || '';
      /* 搜索条默认收起（2026-12-24 再收顺）：点顶栏放大镜才摊开并聚焦，
         免得列表页首屏被一条空搜索框占掉一行；搜索词还在时保持摊开。 */
      var searchOpen = !!st.q;
      function syncSessionWho() {
        var cid = XZ.contactId() || '';
        if (cid === lastSessionCid) return;
        lastSessionCid = cid;
        libWhoCid = '';
        st.gid = null;
        listScroll = 0;
        fromGroup = false;
      }
      root.innerHTML =
        '<div class="view lib">' +
        '<header class="topbar lib-bar">' +
        '<button class="tb" data-go="home" aria-label="返回">' + XZ.icon.back + '</button>' +
        '<span class="tb-title">字卡库</span>' +
        '<div class="tb-acts">' +
        '<button class="tb" data-act="search" aria-label="搜索字卡">' + XZ.icon.search + '</button>' +
        '<button class="tb" data-act="more" aria-label="更多">' + XZ.icon.dots + '</button>' +
        '</div>' +
        '</header>' +
        '<div class="lib-head"><div class="dlc-tabs" id="libUsePage" role="tablist">' +
        '<button type="button" data-u="chat" class="on" role="tab" aria-selected="true">聊天字卡</button>' +
        '<button type="button" data-u="dl" role="tab" aria-selected="false">日程</button>' +
        '<button type="button" data-u="st" role="tab" aria-selected="false">状态</button>' +
        '<button type="button" data-u="toy" role="tab" aria-selected="false">小玩意</button></div>' +
        '<div class="lib-hd">' +
        /* 2026-12-07（用户：「ui不是一个风格」那轮之后）——头部**四层只说一句话**的病：
           顶栏「字卡库」→ 眉标「字卡册 · N 组」→ 书名「公用字卡」＋小字「N 张 · N 组」
           → 三枚页签各自再报一遍。眉标先撤（它与顶栏重复），书名只留名字，
           读数只由三本册子报——英文档不会再出现「Card library / Card library · 1 group」
           上下两行同一句话。 */
        '<h1 class="lib-book" id="libBook"></h1>' +
        '<div class="lib-tabs" id="libTabs"></div>' +
        /* 2026-12-27 三层版（参考稿同款「页签 → 筛选 → 列表」）：分类页签收进固定页头，
           随时可切；「TA 取卡」那一行挪进滚动区第一行，随内容滚走。 */
        '<div class="lib-cats" id="libCats" role="tablist" aria-label="分类"></div>' +
        '</div></div>' +
        '<div class="lib-search" id="libSearch">' +
        '<input class="input" type="search" id="libSearchInput" placeholder="搜组名或字卡内容" aria-label="搜索字卡" autocomplete="off">' +
        '<button type="button" id="libSearchClear" aria-label="清空搜索" hidden>' + XZ.icon.close + '</button>' +
        '</div>' +
        '<div class="vbody lib-body" id="libBody"></div>' +
        '</div>';

      if (XZ.featOn && !XZ.featOn('cardlib')) {
        root.querySelectorAll('#libUsePage [data-u="dl"],#libUsePage [data-u="st"],#libUsePage [data-u="toy"]').forEach(function (b) { b.style.display = 'none'; });
      }
      var bodyEl = root.querySelector('#libBody');
      var tabsEl = root.querySelector('#libTabs');
      var catsEl = root.querySelector('#libCats');
      var bookEl = root.querySelector('#libBook');
      var headEl = root.querySelector('.lib-head');
      var searchEl = root.querySelector('#libSearch');
      var searchInput = root.querySelector('#libSearchInput');
      var searchClear = root.querySelector('#libSearchClear');
      /* 搜索条常驻（2026-12-05）：换页重挂时把上一次的词带回框里，
         别出现「结果还在、输入框却空了」的对不上。 */
      searchInput.value = st.q || '';
      searchClear.hidden = !searchInput.value;

      /* 「‹」回上一页：抽屉进的回聊天页，联系人页「字卡库」进的回联系人页。
         ⚠ 组详情不是路由：在组里按顶栏返回先回组列表——不然连同一条内容区
         面包屑（‹ 公用字卡＝回列表）行为都不一样，APK 返回手势还会把人
         直接扔出字卡库丢掉列表位置（2026-11-28 用户口径）。 */
      root.querySelector('[data-go]').addEventListener('click', function () {
        if (st.gid) { st.gid = null; paint(); return; }
        XZ.back('home');
      });
      /* 顶部「聊天字卡 | 日程 | 状态」三页签（2026-12-15 轻合并）：
         聊天字卡就是本页；日程/状态打开原来的两册全屏面板（guard 在 openCardLib 里）。 */
      var useEl = root.querySelector('#libUsePage');
      if (useEl) useEl.querySelectorAll('[data-u]').forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.classList.contains('on')) return;
          var u = b.getAttribute('data-u');
          if (u === 'dl') XZ.openCardLib('dl', undefined, { quiet: true });
          else if (u === 'st') XZ.openCardLib('status', undefined, { quiet: true });
          else if (u === 'toy') XZ.openCardLib('toy', undefined, { quiet: true });
        });
      });
      root.querySelector('[data-act="more"]').addEventListener('click', openMore);
      root.querySelector('[data-act="search"]').addEventListener('click', function () {
        /* 搜索条默认收起；点这枚放大镜摊开并聚焦。在组里点时先回列表，
           不然输入框被页头一起藏起来，看着像按了没反应。 */
        searchOpen = true;
        if (st.gid) { st.gid = null; paint(); }
        searchEl.hidden = false;
        searchInput.focus();
      });
      var searchTimer = 0;
      /* 全库超过 400 张才值得等 150ms：轻库照旧一个字一搜，重库把连打合并成一拍 */
      function searchHeavy() {
        var n = 0;
        XZ.groups().forEach(function (g) { n += (g.cards || []).length; });
        return n > 400;
      }
      function commitSearch() {
        if (searchTimer) { clearTimeout(searchTimer); searchTimer = 0; }
        var q = searchInput.value.trim();
        searchClear.hidden = !searchInput.value;
        if (q === st.q && !st.gid) return;   /* 值没变就别整表重画，组词时少闪 */
        if (q !== st.q) st.sp = SEARCH_PAGE;  /* 换了词，结果从第一段重新摊 */
        st.q = q;
        st.gid = null;
        paint();
      }
      function commitSearchSoon() {
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { searchTimer = 0; commitSearch(); }, 150);
      }
      /* 组词补验（2026-12-04，iQOO Neo7）：部分 ROM 组词结束不派 compositionend，
         终态 input 仍带 isComposing=true。旧码在组词中就把半成品（拼音）认成 st.q，
         之后没有一拍再读真值，删几个字才被下一次普通 input 刷新。
         保留「组词中先认一次」（有的输入法组词值已是中文，能立刻出结果），
         并在 300/800ms 各补一次**按当时 value 重新读**的提交——拼音过了、真值
         落进框，后一拍把它纠正过来。commitSearch 自带同值去重。 */
      function commitIfConnected() {
        if (!searchInput.isConnected) return;
        /* 补验只补「值还没落准」的：框里的值已和 st.q 一致就别再提交——
           不然用户清了搜索、点进了组，迟到的补验拍会把同值的空串再提交
           一遍，同值守卫放行把组状态清掉（人被弹回列表）。 */
        if (searchInput.value.trim() === st.q) return;
        commitSearch();
      }
      function verifySearchSoon() {
        setTimeout(commitIfConnected, 300);
        setTimeout(commitIfConnected, 800);
      }
      function onSearchInput(e) {
        if (e && e.isComposing) { commitSearch(); verifySearchSoon(); return; }
        if (searchHeavy()) { commitSearchSoon(); return; }
        XZ.keepCaret(searchInput, commitSearch, false);
      }
      searchInput.addEventListener('input', onSearchInput);
      /* 输入法收尾：compositionend 那一下 WebView 常还没把 value 落到最终串，
         所以下一帧与 80ms 后各再认一次真值（commitSearch 自带同值去重）。
         ⚠ 别再要求 document.activeElement === searchInput——iQOO 上 end 那一下
         焦点会短暂离开，旧判据把终值提交挡掉，正是「删几个字才搜得出」。 */
      searchInput.addEventListener('compositionend', function () {
        if (searchHeavy()) { commitSearchSoon(); verifySearchSoon(); return; }
        XZ.keepCaret(searchInput, commitSearch, false);
        requestAnimationFrame(commitIfConnected);
        setTimeout(commitIfConnected, 80);
        verifySearchSoon();
      });
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (searchInput.value) clearSearch();
          else searchInput.blur();
        }
      });
      searchClear.addEventListener('click', clearSearch);

      /* 组详情的搜索、多选与拖拽都挂在同一个滚动容器上：虚拟窗口每次换片，
         不用给每一张卡重新绑一套监听。 */
      bodyEl.addEventListener('click', function (e) {
        var act = e.target.closest('[data-lg-act]');
        if (act && bodyEl.contains(act)) { onLgAction(act.dataset.lgAct, act); return; }
        /* 单卡右侧的「编辑／删除」钮（2026-12-30）：它们住在卡片按钮外面（兄弟节点），
           不会把按钮里的字算进卡面文字，也不会被卡片的「点整张」吞掉。 */
        var cact = e.target.closest('[data-cact]');
        if (cact && bodyEl.contains(cact)) { onCardAct(cact.dataset.cact, +cact.dataset.i); return; }
        /* 排序态的上移／下移钮（2026-12-31）：一点就换位，不靠拖。 */
        var mv = e.target.closest('[data-lg-move]');
        if (mv && bodyEl.contains(mv)) {
          if (mv.disabled) return;
          moveByIndex(+mv.dataset.i, mv.dataset.lgMove === 'up' ? -1 : 1);
          return;
        }
        var card = e.target.closest('.lib-card,.lib-img,.lib-voice');
        if (!card || !bodyEl.contains(card)) return;
        if (lg.sort) return;   /* 排序态点卡面不弹改字层，只认 ▲▼ 与把手拖动 */
        if (Date.now() - lg.dragAt < 350) return;
        /* 长按语音条已经开了改名／删除层：抬起手指那一下的 click 不再试听一遍 */
        if (lg.holdAt && Date.now() - lg.holdAt < 700) return;
        /* 语音卡挂 data-play、其余挂 data-i——两条都读，别让语音条拿到 NaN 下标 */
        var raw = card.dataset.i != null ? card.dataset.i : card.dataset.play;
        var g = XZ.groupById(st.gid), idx = +raw;
        if (!g || !isFinite(idx)) return;
        if (lg.select) {
          if (lg.selected[idx]) delete lg.selected[idx]; else lg.selected[idx] = true;
          renderCards(g, true);
          return;
        }
        if (card.classList.contains('lib-voice')) playVoice(g, idx, card);
        else if (card.classList.contains('lib-img')) openMedia(g, idx);
        else openCard(g, idx);
      });
      bodyEl.addEventListener('click', function (e) {
        if (e.target.closest('#lgFindClear')) { clearGroupFind(); return; }
      });
      bodyEl.addEventListener('input', function (e) {
        if (e.target.id !== 'lgFind') return;
        XZ.keepCaret(e.target, function () {
          lg.q = e.target.value.trim();
          var clear = bodyEl.querySelector('#lgFindClear');
          if (clear) clear.hidden = !e.target.value;
          invalidateCards();
          var g = XZ.groupById(st.gid);
          if (g) renderCards(g, true);
        }, e.isComposing);
      });
      bodyEl.addEventListener('compositionend', function (e) {
        if (e.target.id !== 'lgFind') return;
        XZ.keepCaret(e.target, function () {
          lg.q = e.target.value.trim();
          var clear = bodyEl.querySelector('#lgFindClear');
          if (clear) clear.hidden = !e.target.value;
          invalidateCards();
          var g = XZ.groupById(st.gid);
          if (g) renderCards(g, true);
        }, false);
      });
      bodyEl.addEventListener('keydown', function (e) {
        if (e.target.id === 'lgFind') {
          if (e.key === 'Escape') {
            e.preventDefault();
            if (e.target.value) clearGroupFind();
            else e.target.blur();
          }
          return;
        }
        if (e.key === 'Enter' && e.isComposing) return;
        if (!lg.sort || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        var card = e.target.closest('.lib-card,.lib-img,.lib-voice');
        if (!card) return;
        e.preventDefault();
        if (typeof moveByKeyboard !== 'function') return;
        moveByKeyboard(+card.dataset.i, e.key === 'ArrowUp' ? -1 : 1);
      });
      bodyEl.addEventListener('pointerdown', function (e) {
        var handle = e.target.closest('[data-lg-drag]');
        if (!handle || !lg.sort || lg.q || lg.dupOnly || lg.offOnly || lg.select) return;
        var card = handle.closest('.lib-card,.lib-img,.lib-voice');
        if (!card) return;
        e.preventDefault();
        if (typeof startDrag !== 'function') return;
        startDrag(+card.dataset.i, e);
      });
      /* 拖拽/滚动这几个口是并行线还没接完的占位：函数未定义时别在 mount
         阶段就抛 ReferenceError，把整页字卡库带死。真接上后这些 typeof 自然放行。 */
      if (typeof onDragMove === 'function') window.addEventListener('pointermove', onDragMove, { passive: false });
      if (typeof onDragUp === 'function') window.addEventListener('pointerup', onDragUp);
      if (typeof onDragCancel === 'function') window.addEventListener('pointercancel', onDragCancel);
      /* 切后台断了指针流（2026-12-31 用户：「切到后台之后表情包排序拖不动」）：
         iOS 不一定补 pointercancel，旧 drag/长按计时留着会让松手状态与重画错位；
         进后台/离页/失焦时当场收掉在拖的那一张与长按计时。 */
      function cardBgCancel() {
        if (!bodyEl.isConnected) {
          document.removeEventListener('visibilitychange', cardDragVis);
          window.removeEventListener('pagehide', cardBgCancel);
          window.removeEventListener('blur', cardBgCancel);
          return;
        }
        if (document.hidden) {
          if (typeof cancelCardDrag === 'function') cancelCardDrag();
          if (cardHoldT) cancelCardHold();
          if (holdT) cancelHold();
        }
      }
      function cardDragVis() { cardBgCancel(); }
      document.addEventListener('visibilitychange', cardDragVis);
      window.addEventListener('pagehide', cardBgCancel);
      window.addEventListener('blur', cardBgCancel);

      /* 长按语音条＝改名／删除（2026-12-01）：手机没有右键，长按是最短的入口；
         轻点照旧试听。移动超过 8px 或进了排序／多选／查重就取消，不跟滚动抢。 */
      var holdT = 0, holdX = 0, holdY = 0;
      function cancelHold() { if (holdT) { clearTimeout(holdT); holdT = 0; } }
      bodyEl.addEventListener('pointerdown', function (e) {
        var card = e.target.closest('.lib-voice');
        if (!card || !bodyEl.contains(card)) return;
        if (lg.select || lg.sort || lg.q || lg.dupOnly || lg.offOnly) return;
        if (e.target.closest('[data-lg-drag]')) return;
        var idx = +card.dataset.play;
        if (!isFinite(idx)) return;
        holdX = e.clientX; holdY = e.clientY;
        cancelHold();
        holdT = setTimeout(function () {
          holdT = 0;
          lg.holdAt = Date.now();
          var g = XZ.groupById(st.gid);
          if (g) openMedia(g, idx);
        }, 550);
      });
      bodyEl.addEventListener('pointermove', function (e) {
        if (!holdT) return;
        if (Math.abs(e.clientX - holdX) > 8 || Math.abs(e.clientY - holdY) > 8) cancelHold();
      });
      bodyEl.addEventListener('pointerup', cancelHold);
      bodyEl.addEventListener('pointercancel', cancelHold);
      /* 长按卡片＝进批量管理（多选）并挑上这一张（2026-12-24）；
         2026-12-30 用户：「长按单个字卡无法进入批量管理模式」——长按期间手指
         抖几像素就取消太苛刻，位移阈值放宽到 14px（仍会在翻列表时取消）；
         语音条长按仍是改名／删除（旧口径保留）。桌面右键同一条路。 */
      var cardHoldT = 0, cardHoldX = 0, cardHoldY = 0;
      function cancelCardHold() { if (cardHoldT) { clearTimeout(cardHoldT); cardHoldT = 0; } }
      function cardIdxOf(card) {
        var raw = card && (card.dataset.i != null ? card.dataset.i : card.dataset.play);
        var idx = +raw;
        return isFinite(idx) ? idx : -1;
      }
      function enterBatchAt(idx) {
        var g = XZ.groupById(st.gid);
        if (!g || idx < 0) return;
        if (lg.select) {
          if (lg.selected[idx]) delete lg.selected[idx]; else lg.selected[idx] = true;
          lg.holdAt = Date.now();
          renderCards(g);
          return;
        }
        lg.select = true;
        lg.selected = {};
        lg.selected[idx] = true;
        lg.dupOnly = false;
        lg.q = '';
        lg.offOnly = false;
        lg.sort = false;
        lg.drag = null;
        lg.holdAt = Date.now();
        paint();
      }
      bodyEl.addEventListener('pointerdown', function (e) {
        if (e.button && e.button !== 0) return;
        var card = e.target.closest('.lib-card,.lib-img');
        if (!card || !bodyEl.contains(card) || !st.gid) return;
        if (lg.sort || e.target.closest('[data-lg-drag]')) return;
        var idx = cardIdxOf(card);
        if (idx < 0) return;
        cardHoldX = e.clientX; cardHoldY = e.clientY;
        cancelCardHold();
        cardHoldT = setTimeout(function () {
          cardHoldT = 0;
          enterBatchAt(idx);
        }, 500);
      });
      bodyEl.addEventListener('pointermove', function (e) {
        if (!cardHoldT) return;
        if (Math.abs(e.clientX - cardHoldX) > 14 || Math.abs(e.clientY - cardHoldY) > 14) cancelCardHold();
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
        bodyEl.addEventListener(t, cancelCardHold);
      });
      bodyEl.addEventListener('contextmenu', function (e) {
        var card = e.target.closest && e.target.closest('.lib-card,.lib-img');
        if (!card || !bodyEl.contains(card) || !st.gid) return;
        if (e.target.closest('input, textarea, select, [contenteditable]')) return;
        if (lg.sort) return;
        e.preventDefault();
        /* 触屏长按也会冒一次 contextmenu：自家计时已进过批量的那一拍不再翻一次 */
        if (lg.holdAt && Date.now() - lg.holdAt < 700) return;
        cancelCardHold();
        enterBatchAt(cardIdxOf(card));
      });
      var resizeObs = null;
      if (window.ResizeObserver) {
        /* 这条观察者原是给虚拟滚动预留的：renderCards 未定义时它每次都静默抛
           ReferenceError，等于没重绘。2026-11-30 接上 renderCards 后它才真开始
           重画——会在搜索定位的 lib-flash rAF 之后把节点换掉（闪一下没了），还会
           因「重绘改尺寸→再触发」来回抖。现在 renderCards 只管组内三态重绘，
           不需要尺寸触发，这里只标记度量失效。 */
        resizeObs = new ResizeObserver(function () { invalidateCards(); });
        resizeObs.observe(bodyEl);
      }

      function clearSearch() {
        if (searchTimer) { clearTimeout(searchTimer); searchTimer = 0; }
        searchInput.value = '';
        st.q = '';
        st.gid = null;
        st.sp = SEARCH_PAGE;
        st.listLimit = LIST_PAGE;
        paint();
        searchInput.focus();
      }

      function onData() { paint(); }
      document.addEventListener('xz:data', onData);

      /* 安卓返回键／返回手势的层栈里没有组详情（视图内 state 不是路由）——
         挂一枚拦截：在组里按返回先回列表，不出字卡库（2026-11-28 用户拍板 2）。
         返回函数存在＝backnav 报「可返回」，系统手势有反应。 */
      XZ.backIntercept = function () {
        if (!st.gid) return null;
        return function () { st.gid = null; paint(); };
      };

      /* ---------- 书名与切书 ----------
         书名最大，切书最小。数字放书名下面，别让两个控件都在报数。 */
      function scopeTotal(scope) {
        var n = 0;
        XZ.groups().forEach(function (g) { if (scopeOf(g) === scope) n += (g.cards || []).length; });
        return n;
      }
      function bookMeta(s) {
        var n = 0, gn = 0;
        XZ.groups().forEach(function (g) {
          if (scopeOf(g) !== s) return;
          gn++;
          n += (g.cards || []).length;
        });
        /* 2026-12-24：抽屉只数挪到列表抽屉卡里报（那里有醒目的「抽屉 N」），
           册子上只留张数与组数——430 宽下不再被省略成「6 张 · 5 组 · …」。 */
        return { cards: n, groups: gn, text: n + ' 张 · ' + gn + ' 组' };
      }
      function paintTabs() {
        /* 书名只写名字（2026-12-07）：张数与组数只由下面三本册子报一次，
           h1 旁边不再复读一遍——英文档尤其明显（同一句 Card library 上下两行）。 */
        bookEl.textContent = scopeLabel(st.scope);
        /* 顺序按用户口径（2026-12-04）：大众字卡 → 公用字卡 → 专属字卡。 */
        tabsEl.innerHTML = ['mass', 'public', 'own'].map(function (s) {
          var m = bookMeta(s);
          /* 2026-12-27 三层版：三本书收成单行分段（名＋张数），组数放 title；
             原来两行字在下沿被裁掉半个字，也不该让分段条吃掉 50px。 */
          return '<button class="lib-tab' + (st.scope === s ? ' on' : '') +
            '" type="button" data-s="' + s + '" title="' + m.text + '">' +
            '<span class="bt">' + scopeLabel(s) + '</span>' +
            '<span class="bc">' + m.cards + ' 张</span></button>';
        }).join('');
        tabsEl.querySelectorAll('.lib-tab').forEach(function (b) {
          b.addEventListener('click', function () {
            st.scope = b.dataset.s;
            st.gid = null;
            st.listLimit = LIST_PAGE;
            listScroll = 0;            /* 换一本书，位置从头 */
            fromGroup = false;
            paint();
          });
        });
        paintCats();
      }
      /* 分类页签（2026-12-27 三层版）：从滚动区收进固定页头，随时可切；
         计数照旧吃当前抽屉（dwGroupOk / dwCount），抽屉一换 paint() 会重画。 */
      function paintCats() {
        if (!catsEl) return;
        var dsel = drawerSel(st.scope);
        var catN = catCounts(st.scope, dsel);
        catsEl.innerHTML = XZ.LIVE_CATS.map(function (c) {
          var n = catN[c] || 0;
          return '<button type="button" data-c="' + c + '" role="tab" aria-selected="' + (st.cat === c) + '"' +
            (st.cat === c ? ' class="on"' : '') + '>' + c + '<i>' + n + '</i></button>';
        }).join('');
        catsEl.querySelectorAll('button').forEach(function (b) {
          b.addEventListener('click', function () {
            st.cat = b.dataset.c;
            st.listLimit = LIST_PAGE;
            paint();
          });
        });
      }
      /* 「TA 取卡用哪本书」那一行整块是按钮（2026-12-27 三层版起它在滚动区第一行，
         委托挂在滚动容器 bodyEl 上（每次重挂重建，重画不丢监听）。 */
      bodyEl.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('#libBookPctGo') : null;
        if (b) openBookPct();
      });

      /* ---------- TA 取卡用哪本书（2026-12-04 用户口径） ----------
         大众／公用／专属三本按比例分：合起来 100%，拖一本另外两本按原比例分剩下的。
         这一条只管「今日留言」那一发（XZ.dailyDraw）；聊天回话的多卡拼接仍走 multiCard。
         ⚠ 占比按人存（settings.byCid[cid].cardBookPct），换联系人就是另一份。 */
      var BOOK_ROWS = [['mass', '大众字卡'], ['public', '公用字卡'], ['own', '专属字卡']];
      /* 2026-12-06 用户口径：「字卡库无法调整不同联系人，应该都可以取卡比例」
         ＋「专属书这一位从哪儿取卡也跟着换」——
         占比按人记（cardBookPct）。字卡库现在有一枚**页内选中的人**（libWhoCid）：
         占比面板、专属书的取卡总闸、抽屉可用张数都跟着它走，换人不动聊天页。
         群没有今日留言，不在这排名单里；当前会话是群时先落第一位单聊。 */
      function pctLine() {
        var cid = libWho();
        /* 2026-12-24 用户口径：「我现在没有专属字卡，那怎么调整还是取卡是三个位置？」
           只报现在有可用卡的书（没卡那本不占位置），有卡的几本归一成 100%。
           2026-12-26：有卡但被当前抽屉挡住的书仍留在这一行（能调比例），另带
           data-blocked 提醒；面板里说明原因并给「切回全部」。 */
        var sh = XZ.bookPctShown(cid);
        var rows = BOOK_ROWS.filter(function (r) { return sh.live.indexOf(r[0]) >= 0; });
        var blk = BOOK_ROWS.filter(function (r) { return sh.blocked && sh.blocked[r[0]]; })
          .map(function (r) { return r[0]; });
        var segs = rows.map(function (r) {
          var isB = !!(sh.blocked && sh.blocked[r[0]]);
          var v = Math.max(0, Math.min(100, Number(sh.pct[r[0]] || 0)));
          return '<span class="lb-seg' + (isB ? ' is-blocked' : '') + '" style="width:' + v + '%"></span>';
        }).join('');
        return '<button class="lib-pctbtn" type="button" id="libBookPctGo" data-live="' + sh.live.join(',') + '"' +
          (blk.length ? ' data-blocked="' + blk.join(',') + '"' : '') + ' ' +
          'aria-label="调整' + XZ.esc(libWhoName()) + '的 TA 取卡概率">' +
          '<span class="lb-k"><b class="lb-k2">TA 取卡</b><i class="lb-who">· ' + XZ.esc(libWhoName()) + '</i></span>' +
          '<span class="lb-track" aria-hidden="true">' + segs + '</span>' +
          '<span class="lb-leg">' + rows.map(function (r) {
            var isB = !!(sh.blocked && sh.blocked[r[0]]);
            return '<span class="lb-v' + (isB ? ' is-blocked' : '') + '"' +
              (isB ? ' title="当前抽屉没装这些卡，TA 现在抽不到"' : '') + '>' +
              '<i>' + scopeShort(r[0]) + '</i> ' + (sh.pct[r[0]] || 0) + '%' +
              (isB ? '<b class="lb-warn" aria-label="当前抽屉没装">!</b>' : '') + '</span>';
          }).join('') + '</span>' +
          '<span class="lib-go">调整</span></button>';
      }
      /* #libBookPct 挪进滚动区后每次 paintList 重新造，现查现写（搜索态／组详情没有它）。 */
      function paintPct() {
        var el = bodyEl.querySelector('#libBookPct');
        if (el) el.innerHTML = pctLine();
      }
      function openBookPct() {
        /* 群聊里列群成员（他们用的还是各自单聊那一本）；单聊里列全部单聊。 */
        var list = libWhoPool();
        if (!list.length) { XZ.toast('还没有联系人'); return; }
        var editCid = libWho();
        libWhoCid = editCid;
        /* 2026-12-24：滑杆只摆「这一位现在有可用卡」的书——
           没卡的（如还没建专属字卡）不占位置、不参与分摊，有卡的两本自由对半分。
           一本有卡的都没有时回退三本都摆（存着的比例照旧看得到、改得了）。 */
        function readState(cid) {
          var sh = XZ.bookPctShown(cid);
          var vals = { mass: sh.pct.mass || 0, public: sh.pct.public || 0, own: sh.pct.own || 0 };
          var any = BOOK_ROWS.some(function (r) { return !!(sh.has && sh.has[r[0]]); });
          return { live: sh.live.slice(), vals: vals, any: any, has: sh.has || {},
            blocked: sh.blocked || {}, diag: sh.diag || {} };
        }
        var state = readState(editCid);
        function footText() {
          return '专属那本只对绑给' + (XZ.contactName(editCid) || '这一位') + '的卡生效。';
        }
        function missWhy(k) {
          var d = state.diag && state.diag[k];
          if (!d || !d.cards) return '还没有卡';
          if (d.liveCards > 0) return '';
          if (d.privateCards === d.cards) return '都是私密册，不参与自动取卡';
          if (d.offGroupCards === d.cards) return '分组都停用了';
          if (d.bannedCards === d.cards) return '对这位联系人都禁用了';
          if (d.gateCards === d.cards) return k === 'own' ? '没绑给这一位，或专属取卡总闸关着' : '公用取卡总闸关着';
          if (d.offCardCards === d.cards) return '卡都停用了';
          var bits = [];
          if (d.offGroupCards) bits.push('停用 ' + d.offGroupCards + ' 张');
          if (d.privateCards) bits.push('私密 ' + d.privateCards + ' 张');
          if (d.bannedCards) bits.push('对这位禁用 ' + d.bannedCards + ' 张');
          if (d.gateCards) bits.push('总闸关着 ' + d.gateCards + ' 张');
          if (d.offCardCards) bits.push('单卡停用 ' + d.offCardCards + ' 张');
          if (d.emptyGroups) bits.push('空组 ' + d.emptyGroups + ' 个');
          return bits.length ? '没有可抽的（' + bits.join('、') + '）' : '没有可用的卡';
        }
        function rowsHTML() {
          var one = state.live.length === 1;
          var html = BOOK_ROWS.filter(function (r) { return state.live.indexOf(r[0]) >= 0; }).map(function (r) {
            var k = r[0];
            return '<div class="bp-row" data-b="' + k + '">' +
              '<label for="bpR-' + k + '">' + r[1] + '</label>' +
              '<input type="range" id="bpR-' + k + '" min="0" max="100" step="1" value="' + state.vals[k] + '"' + (one ? ' disabled' : '') + '>' +
              /* 2026-12-04 用户口径：百分比要能直接敲数字，不能只会拖。
                 边打边不重算（每敲一位都甩另外两本），blur／回车才落定。 */
              '<b class="bp-num" id="bpV-' + k + '">' +
              '<input type="text" inputmode="numeric" id="bpN-' + k + '" value="' + state.vals[k] + '" ' +
              'maxlength="3" aria-label="' + r[1] + '的百分比"' + (one ? ' disabled' : '') + '><i>%</i></b></div>';
          }).join('');
          var miss = BOOK_ROWS.filter(function (r) { return state.live.indexOf(r[0]) < 0; });
          var note = '';
          if (!state.any) {
            note = '<p class="hint bp-miss" id="bpMiss">库里还没有可用的字卡，先按存着的比例显示。</p>';
          } else {
            if (miss.length) {
              note += '<p class="hint bp-miss" id="bpMiss">' +
                miss.map(function (r) { return r[1]; }).join('、') +
                '现在没有可用卡，不参与分摊：只按有卡的 ' + state.live.length + ' 本分（合计 100%）。' +
                (one ? '只有这一本有卡，取卡只会用它。' : '') +
                miss.map(function (r) {
                  var why = missWhy(r[0]);
                  return why ? '<br>' + r[1] + '：' + why + '。' : '';
                }).join('') + '</p>';
            }
            var blk = BOOK_ROWS.filter(function (r) { return state.blocked && state.blocked[r[0]]; });
            if (blk.length) {
              note += blk.map(function (r) {
                var d = state.diag[r[0]] || {};
                var nm = (d.drawerNames && d.drawerNames.length)
                  ? '「' + d.drawerNames.join('、') + '」' : '当前抽屉';
                return '<div class="bp-blocked" data-blocked-book="' + r[0] + '">' +
                  '<span class="bp-blk-tx">' + r[1] + '有 ' + (d.liveCards || 0) +
                  ' 张可抽的卡，但当前抽屉' + XZ.esc(nm) + '没装它们，TA 现在抽不到。</span>' +
                  '<button type="button" class="pbtn ghost bp-blk-btn" data-bp-all="' + r[0] + '">切回「全部」</button></div>';
              }).join('');
            }
          }
          return html + note;
        }
        function whoHTML() {
          return '<div class="bp-who" id="bpWho" role="group" aria-label="改哪一位联系人的取卡占比">' +
            list.map(function (c) {
              var on = c.id === editCid;
              return '<button class="bp-whobtn' + (on ? ' on' : '') + '" type="button" ' +
                'data-bpwho="' + XZ.esc(c.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
                '<span class="c-ava">' + XZ.faceHTML(c.id) + '</span>' +
                '<span class="bp-whonm">' + XZ.esc(c.name || '联系人') + '</span></button>';
            }).join('') + '</div>';
        }
        var body = '<p class="hint bp-lead">只列现在有可用卡的书，几本合起来 100%；没卡的书（空的、整组停用、对这位禁用、私密册）不占位置、不参与分摊。' +
          '某本有卡但当前抽屉没装它们时仍留在这里（比例照旧能调），下面会提示并给「切回全部」。' +
          'TA 回话、翻字卡、礼物卡上那句、今日留言、信箱回信、日程、状态都按这一份取' +
          '（日程／状态里，系统预设算「大众」，公用组算「公用」，专属组算「专属」）。</p>' +
          '<p class="bp-who-hd">' + (XZ.isGroup && XZ.isGroup() ? '改群里的哪一位' : '改哪一位') + '</p>' +
          whoHTML() +
          '<div class="bp-rows" id="bpRows">' + rowsHTML() + '</div>' +
          '<p class="hint bp-foot" id="bpFoot">' + XZ.esc(footText()) + '</p>';
        XZ.sheet('TA 取卡用哪本书', body, function (bd) {
          var rowsEl = bd.querySelector('#bpRows');
          function paintRows() {
            state.live.forEach(function (k) {
              var inp = bd.querySelector('#bpR-' + k);
              var num = bd.querySelector('#bpN-' + k);
              if (inp && +inp.value !== state.vals[k]) inp.value = state.vals[k];
              /* 数字框正被打着（还是焦点）就不覆盖，否则敲「5」想敲「50」会被甩回去 */
              if (num && num !== document.activeElement && +num.value !== state.vals[k]) num.value = state.vals[k];
            });
            var foot = bd.querySelector('#bpFoot');
            if (foot) foot.textContent = footText();
            bd.querySelectorAll('[data-bpwho]').forEach(function (b) {
              var on = b.dataset.bpwho === editCid;
              b.classList.toggle('on', on);
              b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
          }
          /* 拖／敲一本：剩下的百分比只分给「有卡的另外几本」，没卡的书不占份额。
             只有一本有卡时没什么可调的（只读 100%），别把存着的多本比例冲掉。 */
          function setBook(k, raw) {
            if (state.live.indexOf(k) < 0) return;
            if (state.live.length < 2) { paintRows(); return; }
            var v = Math.max(0, Math.min(100, Math.round(raw)));
            var rest = 100 - v;
            var others = state.live.filter(function (x) { return x !== k; });
            if (others.length === 1) {
              state.vals[k] = v;
              state.vals[others[0]] = rest;
            } else if (others.length >= 2) {
              var a = state.vals[others[0]] || 0, b = state.vals[others[1]] || 0;
              var t = a + b;
              var av, bv;
              if (t <= 0) { av = Math.floor(rest / 2); bv = rest - av; }
              else { av = Math.round(a * rest / t); bv = rest - av; }
              state.vals[k] = v;
              state.vals[others[0]] = av;
              state.vals[others[1]] = bv;
            } else {
              state.vals[k] = 100;
            }
            BOOK_ROWS.forEach(function (r) { if (state.live.indexOf(r[0]) < 0) state.vals[r[0]] = 0; });
            paintRows();
            XZ.bookPctSet(editCid, state.vals);
          }
          function wireRows() {
            state.live.forEach(function (k) {
              var inp = bd.querySelector('#bpR-' + k);
              var num = bd.querySelector('#bpN-' + k);
              if (inp) inp.addEventListener('input', function () { setBook(k, +inp.value); });
              if (num) {
                num.addEventListener('focus', function () { num.select(); });
                num.addEventListener('keydown', function (e) { if (e.key === 'Enter') num.blur(); });
                num.addEventListener('change', function () {
                  var raw = String(num.value).trim().replace(/%$/, '');
                  if (raw === '' || !isFinite(+raw)) { num.value = state.vals[k]; return; }
                  setBook(k, +raw);          /* setBook 里自己钳 0~100，paintRows 会归位 */
                });
              }
            });
          }
          /* 某本被当前抽屉挡住时的「切回全部」：把那一本的抽屉切回全部，停着不动
             其余书；重读状态重画滑杆与提示（比例数字不动）。 */
          function wireAll() {
            bd.querySelectorAll('[data-bp-all]').forEach(function (b) {
              if (b.getAttribute('data-wired')) return;
              b.setAttribute('data-wired', '1');
              b.addEventListener('click', function () {
                var k = b.getAttribute('data-bp-all');
                if (!k) return;
                resetTop = true;
                XZ.drawerUseAll(k, k === 'own' ? editCid : '');
                state = readState(editCid);
                rowsEl.innerHTML = rowsHTML();
                wireRows();
                wireAll();
                paintRows();
              });
            });
          }
          /* 换一位：只换「字卡库这一页在看谁」，不动「现在打开的聊天」（XZ.contactId）。
             各本有没有卡跟着人走（专属／按人禁用／抽屉），所以换人时连滑杆一起重建。
             改过的已经一格一存（setBook → bookPctSet），切走不会丢。 */
          bd.querySelectorAll('[data-bpwho]').forEach(function (b) {
            b.addEventListener('click', function () {
              var id = b.dataset.bpwho;
              if (!id || id === editCid) return;
              editCid = id;
              libWhoCid = id;
              state = readState(editCid);
              rowsEl.innerHTML = rowsHTML();
              wireRows();
              wireAll();
              paintRows();
            });
          });
          wireRows();
          wireAll();
          paintRows();
        }, {
          /* 专属书背后还挂着「这一位从哪儿取卡」与抽屉张数，换过人关面板要把正文
             一起重画（只重画占比那一行的话，底下还是上一位的总闸）。 */
          onClose: function () {
            if (st.scope === 'own') paint(); else paintPct();
          }
        });
      }

      /* 一行预览：三类字给句子，带字节的只报个数。
         抽屉只挑了本组一部分时，预览也只取抽屉里那几张，不露外面的。 */
      function previewOf(g, sel) {
        var arr = g.cards || [];
        if (sel && sel.scoped && !sel.groups[g.id]) {
          arr = arr.filter(function (c) { return dwCardOk(sel, g, c); });
        }
        if (!arr.length) return '空的，还没往里放东西';
        if (g.category === '语音') {
          var last = arr[arr.length - 1];
          var nm = (XZ.voiceNameOf && XZ.voiceNameOf(last)) || '';
          return '语音 ' + arr.length + ' 条' + (nm ? ' · 最近：' + nm : '');
        }
        if (g.category === '表情包' || g.category === '图片') return '图片 ' + arr.length + ' 张';
        if (g.category === 'emoji') return arr.slice(0, 10).join(' ');
        return arr[0];
      }
      /* 图组缩略图：滚动到附近才取（IntersectionObserver），一屏几十组也不会同时读 IDB。 */
      var thumbObs = null;
      function fillThumbBox(box) {
        if (!box || box.getAttribute('data-filled') === '1') return;
        box.setAttribute('data-filled', '1');
        String(box.getAttribute('data-thumbs') || '').split('|').filter(Boolean).forEach(function (k) {
          if (!(XZ.media && XZ.media.src)) return;
          Promise.resolve(XZ.media.src(k)).then(function (u) {
            if (!u || !box.isConnected) return;
            var img = document.createElement('img');
            img.src = u;
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            box.appendChild(img);
            if (XZ.media && XZ.media.armImg) XZ.media.armImg(img);
          }).catch(function () {});
        });
      }
      function fillThumbs(root) {
        var boxes = [].slice.call(root.querySelectorAll('[data-thumbs]'));
        if (!boxes.length) return;
        if (typeof IntersectionObserver !== 'function') { boxes.forEach(fillThumbBox); return; }
        if (!thumbObs) {
          thumbObs = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
              if (!en.isIntersecting) return;
              thumbObs.unobserve(en.target);
              fillThumbBox(en.target);
            });
          }, { rootMargin: '140px' });
        }
        /* 每次重画先放下上一批（可能已经脱离文档），别让观察者攒一堆死节点。 */
        thumbObs.disconnect();
        boxes.forEach(function (b) { thumbObs.observe(b); });
      }

      function searchQuery() {
        var q = st.q.toLowerCase();
        return XZ.lang && XZ.lang.norm ? XZ.lang.norm(q) : q;
      }

      function searchableText(c) {
        if (typeof c !== 'string') return '';
        if (/^(data:|https?:)/i.test(c)) return '';
        /* 语音卡的名字记在 voiceName 账上，不在卡串里——组内搜索按名字找得到 */
        if (XZ.isIdbKey && XZ.isIdbKey(c)) return (XZ.voiceNameOf(c) || '').toLowerCase();
        return c.toLowerCase();
      }

      function markHit(text, q) {
        var src = String(text || ''), low = src.toLowerCase(), at = 0, out = '';
        while (at < src.length) {
          var i = low.indexOf(q, at);
          if (i < 0) { out += XZ.esc(src.slice(at)); break; }
          out += XZ.esc(src.slice(at, i)) + '<mark class="lib-hit">' + XZ.esc(src.slice(i, i + q.length)) + '</mark>';
          at = i + q.length;
        }
        return out;
      }

      function searchRowHtml(h, q) {
        var bk = st.qscope === 'all' ? '<span>' + scopeShort(scopeOf(h.g)) + '</span>' : '';
        var offTag = h.g.off
          ? '<em class="lib-offmini">组已停用</em>'
          : (XZ.cardIsOff(h.g, h.text) ? '<em class="lib-offmini">已停用</em>' : '');
        return '<button class="lib-row lib-search-row' + (cardOffEff(h.g, h.text) ? ' off' : '') +
          '" type="button" data-g="' + XZ.esc(h.g.id) + '" data-i="' + h.i + '">' +
          '<span class="n">' + XZ.esc(h.g.name) + '</span>' +
          '<span class="meta">' + bk + '<span>' + XZ.esc(h.g.category) + '</span>' + offTag + '</span>' +
          '<span class="p">' + markHit(h.text, q) + '</span></button>';
      }
      /* 结果行只绑一次：翻「显示更多」是往后接节点，不整表重画，滚动位置不跳。 */
      function wireSearchRows(root) {
        root.querySelectorAll('.lib-row').forEach(function (b) {
          if (b.getAttribute('data-wired')) return;
          b.setAttribute('data-wired', '1');
          b.addEventListener('click', function () {
            var gg = XZ.groupById(b.dataset.g);
            if (!gg) return;
            /* 从搜索结果点进组：词、结果页数、滚动位置都留着，
               返回时还回到这条结果上接着找（2026-12-05）。 */
            listScroll = bodyEl.scrollTop;
            fromGroup = true;
            st.scope = scopeOf(gg);
            st.cat = gg.category;
            st.gid = gg.id;
            st.focus = b.dataset.i == null ? null : +b.dataset.i;
            paint();
          });
        });
      }
      function paintSearch() {
        var q = searchQuery(), groups = [], hits = [], hitCount = 0;
        /* 范围三档：抽屉内（跟列表页的抽屉筛同一口径）／整本／三本（全局）。
           三本不吃抽屉筛；自动档在抽屉筛开着时落「抽屉内」。 */
        var dsel = drawerSel(st.scope);
        var hasDw = dsel.scoped;
        var qscope = st.qscope || (hasDw ? 'dw' : 'book');
        if (qscope === 'dw' && !hasDw) qscope = 'book';
        var scopeList = qscope === 'all' ? ['mass', 'public', 'own'] : [st.scope];
        XZ.groups().forEach(function (g) {
          if (scopeList.indexOf(scopeOf(g)) < 0) return;
          if (qscope === 'dw' && !dwGroupOk(dsel, g)) return;
          if (st.offOnly && !groupHasOff(g)) return;
          var nameHit = String(g.name || '').toLowerCase().indexOf(q) >= 0;
          if (nameHit) groups.push(g);
          (g.cards || []).forEach(function (c, i) {
            if (qscope === 'dw' && !dwCardOk(dsel, g, c)) return;
            if (st.offOnly && !cardOffEff(g, c)) return;
            if (searchableText(c).indexOf(q) < 0) return;
            hits.push({ g: g, i: i, text: c });
            hitCount++;
          });
        });
        /* 组名命中永远全列（一般就几行），句子命中先摊 SEARCH_PAGE 条。
           重库命中几千张时，DOM 从三万个节点收到几百个——这是搜索不卡的关键。 */
        var shown = hits.slice(0, st.sp);
        var rows = groups.map(function (g) {
          var bk = qscope === 'all' ? '<span>' + scopeShort(scopeOf(g)) + '</span>' : '';
          var cnt = qscope === 'dw' ? dwCount(dsel, g) : (g.cards || []).length;
          var offN = groupOffCardN(g);
          var gTag = g.off ? '<em class="lib-offmini">组已停用</em>'
            : (offN ? '<em class="lib-offmini">' + offN + ' 张停用</em>' : '');
          return '<button class="lib-row' + (g.off ? ' off' : '') +
            '" type="button" data-g="' + XZ.esc(g.id) + '">' +
            '<span class="n">' + markHit(g.name, q) + '</span>' +
            '<span class="meta">' + bk + '<span>' + XZ.esc(g.category) + '</span>' +
            '<span>' + cnt + ' 张</span>' + gTag + '</span>' +
            '<span class="p">组名命中 · 点开看全部</span></button>';
        }).concat(shown.map(function (h) { return searchRowHtml(h, q); })).join('');
        var any = groups.length || hits.length;
        var moreN = hits.length - shown.length;
        /* 空态指路（2026-12-07 扩成两层）：抽屉内搜不到先看整本，
           整本也没有再看另外两本——三层互不干扰，都保留搜索词。
           已开「三本」就不必指路。 */
        var bookCross = null;
        if (qscope === 'dw' && !any) {
          var bc = 0, bg = 0;
          XZ.groups().forEach(function (g) {
            if (scopeOf(g) !== st.scope) return;
            if (st.offOnly && !groupHasOff(g)) return;
            if (String(g.name || '').toLowerCase().indexOf(q) >= 0) bg++;
            (g.cards || []).forEach(function (c) {
              if (st.offOnly && !cardOffEff(g, c)) return;
              if (searchableText(c).indexOf(q) >= 0) bc++;
            });
          });
          if (bc || bg) bookCross = { cards: bc, groups: bg };
        }
        var crosses = [];
        if (!any && qscope !== 'all') {
          ['mass', 'public', 'own'].forEach(function (s) {
            if (s === st.scope) return;
            var cn = 0, gn = 0;
            XZ.groups().forEach(function (g) {
              if (scopeOf(g) !== s) return;
              if (st.offOnly && !groupHasOff(g)) return;
              if (String(g.name || '').toLowerCase().indexOf(q) >= 0) gn++;
              (g.cards || []).forEach(function (c) {
                if (st.offOnly && !cardOffEff(g, c)) return;
                if (searchableText(c).indexOf(q) >= 0) cn++;
              });
            });
            if (cn || gn) crosses.push({ scope: s, cards: cn, groups: gn });
          });
        }
        var ptrHtml = '';
        if (bookCross) {
          ptrHtml += '<button class="pbtn wide lib-cross" type="button" data-qbook="1">去整本搜（' +
            (bookCross.cards ? bookCross.cards + ' 张字卡' : '') +
            (bookCross.cards && bookCross.groups ? ' · ' : '') +
            (bookCross.groups ? bookCross.groups + ' 个组名' : '') + '）</button>';
        }
        ptrHtml += crosses.map(function (cross, ci) {
          /* 第一枚保留旧 id（量具/老书签认它）；三本书时其余用 data-cross 分开。 */
          return '<button class="pbtn wide lib-cross" type="button"' + (ci ? '' : ' id="libCross"') +
            ' data-cross="' + cross.scope + '">去「' +
            scopeShort(cross.scope) + '」那本搜（' +
            (cross.cards ? cross.cards + ' 张字卡' : '') +
            (cross.cards && cross.groups ? ' · ' : '') +
            (cross.groups ? cross.groups + ' 个组名' : '') + '）</button>';
        }).join('');
        var segHtml =
          '<div class="lib-sortrow lib-qscope" role="group" aria-label="搜索范围">' +
          '<span class="k">搜哪里</span>' +
          (hasDw ? '<button type="button" data-qs="dw"' + (qscope === 'dw' ? ' class="on"' : '') + '>抽屉内</button>' : '') +
          '<button type="button" data-qs="book"' + (qscope === 'book' ? ' class="on"' : '') + '>整本</button>' +
          '<button type="button" data-qs="all"' + (qscope === 'all' ? ' class="on"' : '') + '>三本</button>' +
          '<button type="button" data-qoff="1" class="lib-qoff' + (st.offOnly ? ' on' : '') + '">只看停用</button>' +
          '</div>';
        var stamp = hitCount
          ? '<span class="lib-stamp">命中 ' + hitCount + ' 张' +
            (moreN ? ' · 先显示 ' + shown.length + ' 张' : '') +
            ' · ' + groups.length + ' 个组名' + (qscope === 'all' ? ' · 三本' : '') + '</span>'
          : '';
        bodyEl.innerHTML =
          segHtml +
          '<div class="lib-list' + (any ? ' stamped' : '') + '">' +
          stamp +
          (rows || '<div class="empty">' +
            (qscope === 'dw'
              ? (bookCross
                ? '这只抽屉里没有「' + XZ.esc(st.q) + '」——这一本别处有，点下面去搜。'
                : (crosses.length
                  ? '这只抽屉里没有「' + XZ.esc(st.q) + '」——别的书里有，点下面去搜。'
                  : '这只抽屉里没有「' + XZ.esc(st.q) + '」，这一本别处也没有，换上面的范围再试。'))
              : (crosses.length
                ? '这一本里没有「' + XZ.esc(st.q) + '」——别的书里有，点下面去搜。'
                : (qscope === 'all'
                  ? '三本书里都没有「' + XZ.esc(st.q) + '」，可以换一个词再试。'
                  : '这一本里没有「' + XZ.esc(st.q) + '」，另外几本书里也没有，可以换一个词再试。'))) +
            '</div>') +
          '</div>' +
          (moreN ? '<button class="pbtn wide lib-more" type="button" id="libMore">还有 ' + moreN + ' 条 · 显示更多</button>' : '') +
          ptrHtml +
          '<p class="hint lib-hint">' + (qscope === 'all' ? '在三本书里' : qscope === 'dw' ? '在这只抽屉装的分组里' : '在当前这本书里') +
          '搜组名和文字内容；图片与语音没有可搜的文字。' +
          (st.offOnly ? '只看停用已开，只列停用的组和字卡。' : '') +
          (moreN ? '命中多时先显示 ' + shown.length + ' 条，点「显示更多」往后接。' : '') + '</p>';
        bodyEl.querySelectorAll('[data-qs]').forEach(function (b) {
          b.addEventListener('click', function () {
            st.qscope = b.dataset.qs;
            st.sp = SEARCH_PAGE;
            paint();
          });
        });
        var qoff = bodyEl.querySelector('[data-qoff]');
        if (qoff) qoff.addEventListener('click', function () {
          st.offOnly = !st.offOnly;
          st.sp = SEARCH_PAGE;
          paint();
        });
        bodyEl.querySelectorAll('[data-qbook]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            st.qscope = 'book';
            st.sp = SEARCH_PAGE;
            paint();
          });
        });
        bodyEl.querySelectorAll('[data-cross]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            st.scope = btn.dataset.cross;
            st.gid = null;
            st.qscope = 'book';          /* 指路的张数是整本口径，跳过去也按整本搜 */
            st.sp = SEARCH_PAGE;
            st.listLimit = LIST_PAGE;
            listScroll = 0;              /* 换一本书，位置从头 */
            fromGroup = false;
            paint();
          });
        });
        wireSearchRows(bodyEl);
        var more = bodyEl.querySelector('#libMore');
        if (more) more.addEventListener('click', function () {
          var start = st.sp;
          st.sp = Math.min(st.sp + SEARCH_PAGE, hits.length);
          var box = bodyEl.querySelector('.lib-list');
          if (!box) return;
          var next = hits.slice(start, st.sp);
          if (next.length) {
            box.insertAdjacentHTML('beforeend', next.map(function (h) { return searchRowHtml(h, q); }).join(''));
            wireSearchRows(box);
          }
          var left = hits.length - st.sp;
          if (left > 0) more.textContent = '还有 ' + left + ' 条 · 显示更多';
          else more.remove();
        });
        /* 从这条搜索结果点进组再回来：把滚动位置钉回去。
           和列表页那套双补同款——innerHTML 重排会让浏览器把 scrollTop 拉走。 */
        if (fromGroup) {
          var to = listScroll;
          fromGroup = false;
          if (to) {
            requestAnimationFrame(function () { bodyEl.scrollTop = to; });
            setTimeout(function () { bodyEl.scrollTop = to; }, 120);
          }
        }
      }

      /* ---------- 组列表（书架版，2026-12-04） ---------- */
      /* 这只抽屉实际能抽到几张：扣掉组停用、单卡停用、私密册、按人禁用。
         以前报「N 组 · M 张」只是引用数，空抽屉也看着有货。 */
      function effectiveDrawerCount(d) {
        var who = libWho();
        var inGroups = {}, inCards = {};
        (d.groups || []).forEach(function (gid) { inGroups[gid] = 1; });
        (d.cards || []).forEach(function (x) { inCards[x.g + '\u0000' + x.t] = 1; });
        var n = 0;
        XZ.groups().forEach(function (g) {
          if (scopeOf(g) !== st.scope) return;
          if (!XZ.groupUsableFor(g, who)) return;
          if (g.private) return;
          var whole = d.all || inGroups[g.id];
          (g.cards || []).forEach(function (c) {
            if (XZ.cardIsOff(g, c)) return;
            if (whole || inCards[g.id + '\u0000' + c]) n++;
          });
        });
        return n;
      }
      function drawerMetaText(d) {
        var n = effectiveDrawerCount(d);
        if (d.all) return '可用 ' + n + ' 张';
        var refs = (d.groups || []).length + (d.cards || []).length;
        if (!refs) return '空';
        return '可用 ' + n + ' 张' + (n ? '' : '（都停用了）');
      }
      /* 列表抽屉条的胶囊只报短数（「6 张」/「空」）：
         三只抽屉加新建在 430 宽一屏放得下，不必把「早安屉 可用…」截半个字。 */
      function drawerMetaShort(d) {
        var n = effectiveDrawerCount(d);
        if (d.all) return n + ' 张';
        var refs = (d.groups || []).length + (d.cards || []).length;
        if (!refs) return '空';
        return n + ' 张';
      }
      function drawerBarHtml() {
        var cfg = dCfg(st.scope);
        var isTogether = cfg.mode === 'together';
        var chips = cfg.list.map(function (d) {
          /* 芯片＝页签：亮起来（.on）永远只表示「当前切到这只」；同时模式里再用 .use
             和勾标记表示「TA 同时在用它」。点一下芯片只切换，绝不关抽屉。 */
          var active = d.id === cfg.active;
          var used = isTogether ? !!d.on : active;
          var showCk = isTogether ? !!d.on : active;
          var lab = '抽屉「' + XZ.esc(d.name) + '」' +
            (active ? '，当前' : '') +
            (isTogether ? (d.on ? '，同时在用' : '，同时没用') : (active ? '，正在用' : '，未用'));
          return '<button class="lib-dw' + (active ? ' on' : '') + (used ? ' use' : '') +
            '" type="button" data-dw="' + XZ.esc(d.id) + '"' +
            ' title="' + (active ? '当前抽屉' : '切到这只抽屉') + (isTogether ? (d.on ? ' · 同时在用' : ' · 同时没用') : '') + '"' +
            ' aria-label="' + lab + '" aria-current="' + (active ? 'true' : 'false') +
            '" aria-pressed="' + (isTogether ? (d.on ? 'true' : 'false') : (active ? 'true' : 'false')) + '">' +
            '<span class="n">' + (showCk ? '<i class="lib-dwck" aria-hidden="true">✓</i>' : '') + XZ.esc(d.name) + '</span>' +
            '<small>' + drawerMetaShort(d) + '</small></button>';
        }).join('');
        var activeD = cfg.list.filter(function (d) { return d.id === cfg.active; })[0] || null;
        var onList = isTogether ? cfg.list.filter(function (d) { return d.on; }) : [];
        var summary = isTogether
          ? (onList.length ? onList.map(function (d) { return d.name; }).join('、') : '未选择')
          : (activeD ? activeD.name : '未选择');
        var onlyAll = cfg.list.length <= 1;
        /* 当前抽屉把这一本整本挡住时明说 + 一键切回全部（2026-12-26）：
           以前这里不提示，TA 取卡比例／池子悄悄变空，用户只觉得「莫名其妙没字卡」。 */
        /* 把这一本整本挡住的告警看 TA 真正会抽的池子（同时档＝勾上的并集），
           别拿库页当前抽屉误报「这一本暂时用不上」。 */
        var dsel0 = drawerPoolSel(st.scope);
        var warn = '';
        if (dsel0.scoped) {
          var who0 = libWho(), bookUsable = 0, dwUsable = 0;
          XZ.groups().forEach(function (g) {
            if (scopeOf(g) !== st.scope || g.private) return;
            if (!XZ.groupUsableFor(g, who0)) return;
            (g.cards || []).forEach(function (c) {
              if (!c || XZ.cardIsOff(g, c)) return;
              bookUsable++;
              if (dwCardOk(dsel0, g, c)) dwUsable++;
            });
          });
          if (bookUsable > 0 && dwUsable === 0) {
            warn = '<div class="lib-dwwarn" id="libDwWarn">' +
              '<span>当前抽屉里没有 TA 能抽的卡，这一本暂时用不上（整本有 ' + bookUsable + ' 张）。</span>' +
              '<button type="button" id="libDwWarnAll">切回「全部」</button></div>';
          }
        }
        /* 抽屉条常显（0.4.66 用户口径：「根本不知道还有其他抽屉」）但压成一行：
           第一行＝「抽屉 N」＋所有抽屉芯片＋新建；有自建抽屉时才出第二行
           （切换／同时、全选、管理抽屉、现在用「…」）。只有「全部」这一叠时
           不摆没用的模式与管理——新建抽屉的面板里会讲清怎么分抽屉。
           旧的长段提示（.lib-dwhint）撤掉，不再白吃两三行。 */
        var tools = onlyAll ? '' :
          '<div class="lib-dwtools">' +
          '<div class="seg lib-dwmode" id="libDwMode" role="group" aria-label="抽屉怎么用">' +
          '<button type="button" data-m="switch"' + (cfg.mode === 'switch' ? ' class="on"' : '') + '>切换</button>' +
          '<button type="button" data-m="together"' + (cfg.mode === 'together' ? ' class="on"' : '') + '>同时</button>' +
          '</div>' +
          (cfg.mode === 'together' ? '<button class="lib-dwset" type="button" id="libDwAllOn">全选</button>' : '') +
          '<button class="lib-dwset" type="button" id="libDwSet">管理抽屉</button>' +
          '<small class="lib-dw-sum"' + (isTogether ? ' title="点芯片切换当前抽屉；同时用哪几只到「管理抽屉」里改"' : '') + '>' +
          (cfg.mode === 'switch' ? '现在用「' : '同时用「') + XZ.esc(summary) + '」</small></div>';
        return '<div class="lib-dw-row">' +
          '<span class="lib-dw-hdtxt"><b>抽屉</b><span class="lib-dw-num">' + cfg.list.length + '</span></span>' +
          '<div class="lib-dwlist" id="libDwList">' + chips + '</div>' +
          '<button class="lib-dw lib-dwadd" type="button" id="libDwNew" aria-label="新建抽屉"><span class="n">＋ 新建抽屉</span></button></div>' +
          tools +
          warn;
      }
      function paintList() {
        if (st.q) { paintSearch(); return; }
        /* 列表永远跟着「当前抽屉」（active，点芯片切换；同时档也一样只看当前这只）。
           2026-12-26 收严到单卡：只算抽屉里那几张（dwCount / dwCardOk）。
           2026-12-31 三改：空态点名的那只也必须是当前这只——以前同时档拿勾上的并集
           拼名字，列表明明只有当前抽屉的组，空态却写「甲、乙」两只，对不上。 */
        var dsel = drawerSel(st.scope);
        var dwOn = dsel.scoped;
        var dwLabel = '';
        var anyInDw = false;
        if (dwOn) {
          var curDw = dsel.cfg.list.filter(function (d) { return d.id === dsel.cfg.active; })[0];
          dwLabel = curDw ? curDw.name : '';
          XZ.groups().forEach(function (g) {
            if (scopeOf(g) === st.scope && dwGroupOk(dsel, g)) anyInDw = true;
          });
        }
        var src = '';
        if (st.scope === 'own') {
          var who = libWho();
          var s = XZ.srcOf(who);
          /* 2026-12-27 三层版：这一位＋从哪儿取卡并成一行（左边芯片已点名，标签不再复读人名）。 */
          src = '<div class="lib-ownrow">' + whoChipsHTML(who) +
            '<div class="lib-src">' +
            '<span class="k">从哪儿取卡</span>' +
            '<div class="seg lib-seg">' +
            '<button type="button" data-src="pub"' + (s.pub ? ' class="on"' : '') + '>公用 ' + (s.pub ? '开' : '关') + '</button>' +
            '<button type="button" data-src="own"' + (s.own ? ' class="on"' : '') + '>专属 ' + (s.own ? '开' : '关') + '</button>' +
            '</div></div></div>';
        }

        var offGrpN = 0, offCardN = 0, bookOffGrpN = 0, bookOffCardN = 0;
        XZ.groups().forEach(function (g) {
          if (scopeOf(g) !== st.scope) return;
          if (groupHasOff(g)) bookOffGrpN++;
          bookOffCardN += groupOffCardN(g);
        });
        var list = XZ.groups().filter(function (g) {
          if (scopeOf(g) !== st.scope || g.category !== st.cat || !dwGroupOk(dsel, g)) return false;
          if (groupHasOff(g)) offGrpN++;
          var oc = groupOffCardN(g);
          if (oc) offCardN += oc;
          return !st.offOnly || groupHasOff(g);
        });
        /* 置顶永远在前；其余按本机选的排序。默认保持组在存档里的先后。 */
        var order = {};
        list.forEach(function (g, i) { order[g.id] = i; });
        list.sort(function (a, b) {
          var pa = libPins[a.id] ? 1 : 0, pb = libPins[b.id] ? 1 : 0;
          if (pa !== pb) return pb - pa;
          if (libSort === 'name') {
            return String(a.name || '').localeCompare(String(b.name || '')) || (order[a.id] - order[b.id]);
          }
          if (libSort === 'count') {
            return ((b.cards || []).length - (a.cards || []).length) || (order[a.id] - order[b.id]);
          }
          return order[a.id] - order[b.id];
        });
        var shown = list.slice(0, st.listLimit);

        var rows = shown.length ? shown.map(function (g) {
          var arr = g.cards || [];
          var offN = groupOffCardN(g);
          var banN = Array.isArray(g.offFor) ? g.offFor.length : 0;
          var extra = [];
          if (banN) extra.push('禁 ' + banN + ' 人');
          var pv = previewOf(g, dwOn ? dsel : null) + (extra.length ? ' · ' + extra.join(' · ') : '');
          /* 图／表情包组：先把钥匙挂在行上，滚动到附近再取缩略图，别一屏几十组同时读 IDB。 */
          var thumbs = '';
          if (isPic(g.category)) {
            var ks = arr.filter(function (c) { return typeof c === 'string' && XZ.isIdbKey(c); })
              .slice(0, 3).map(function (c) { return c.slice(XZ.IDB_PREFIX.length); });
            if (ks.length) thumbs = '<span class="lib-bthumbs" data-thumbs="' + XZ.esc(ks.join('|')) + '"></span>';
          }
          /* 同时带 lib-row：老量具与旧书签都按这个类找组行（2026-12-04）。 */
          var pkT = g.category === '拍一拍' ? XZ.pokeFmtBound(g.id) : '';
          /* 抽屉里只挑了这组一部分时，行上写明「屉内 N / 共 M 张」，别把整组都算进来。 */
          var dwN = dwOn ? dwCount(dsel, g) : arr.length;
          var cntTxt = (dwOn && dwN < arr.length) ? (dwN + ' / ' + arr.length + ' 张') : (dwN + ' 张');
          var nm0 = String(g.name == null ? '' : g.name).trim();
          var tile0 = (Array.from ? Array.from(nm0)[0] : nm0.charAt(0)) || '·';
          return '<button class="lib-brow lib-row' + (g.off ? ' off' : '') + '" type="button" data-g="' + g.id + '">' +
            '<span class="lib-tile' + (libPins[g.id] ? ' ink' : '') + '" aria-hidden="true">' + XZ.esc(tile0) + '</span>' +
            '<span class="main"><span class="nm">' + XZ.esc(g.name) +
            (libPins[g.id] ? '<em class="tag dim">置顶</em>' : '') +
            (g.ask ? '<em class="tag">可问</em>' : '') +
            (g.off ? '<em class="tag">已停用</em>' : '') +
            (offN ? '<em class="tag dim">' + offN + ' 张停用</em>' : '') +
            (pkT ? '<em class="tag dim">' + PK_FMT_NAME[pkT] + '</em>' : '') + '</span>' +
            '<span class="pv">' + XZ.esc(pv) + '</span>' + thumbs + '</span>' +
            '<span class="ct">' + cntTxt + '</span><span class="ar">›</span></button>';
        }).join('')
          : '<div class="lib-bempty">' + (st.offOnly
            ? '这一类里没有停用的分组或字卡。'
            : (dwOn
              ? (anyInDw
                ? '「' + XZ.esc(dwLabel) + '」在这个分类下还没有分组。换上面的分类，或点「管理抽屉」装内容。'
                : '这只抽屉还是空的：不会自动带上别的抽屉的卡。点上面的「管理抽屉」勾整组或挑单卡。')
              : (st.scope === 'own'
                ? '还没有专属字卡。专属只给 ' + XZ.esc(libWhoName()) + ' 用，别的人抽不到。'
                : (st.scope === 'mass'
                  ? '还没有大众字卡。大众跟公用一样谁都用得到，只是单开一本好区分。'
                  : '这一类还没有分组。')))) + '</div>';

        /* 本次导入的痕迹（2026-12-04）：只在有活着的导入组时出现一行，
           点开是「这一回碰到的组」清单（可停用/移动/删新建）。 */
        var imp = libImpLive();
        var impBar = imp
          ? '<div class="lib-impbar" id="libImpBar">' +
            '<button class="lib-impchip" type="button" id="libImpOpen">本次导入 · ' + imp.ids.length + ' 组</button>' +
            '<span class="lib-impnote">' + XZ.esc(libImpDate(imp.at)) +
            ' · 新建 ' + imp.newIds.length + ' 组</span>' +
            '<button class="lib-impclear" type="button" id="libImpClear">清掉标记</button>' +
            '</div>'
          : '';
        var offBar = (bookOffGrpN || bookOffCardN || st.offOnly)
          ? '<div class="lib-offbar" id="libOffBar">' +
            '<button type="button" class="lib-offchip' + (st.offOnly ? ' on' : '') + '" data-lib-off="1"' +
            ' aria-pressed="' + (st.offOnly ? 'true' : 'false') + '">只看停用' +
            '<i>组 ' + offGrpN + ' · 单卡 ' + offCardN + '</i></button>' +
            '<button type="button" class="lib-offchip lib-offmgr" id="libOffMgr">停用管理' +
            '<i>' + bookOffGrpN + ' 组 · ' + bookOffCardN + ' 张 ›</i></button>' +
            (st.offOnly ? '<small>只看停用中 · 点一下看全部</small>' : '') +
            '</div>'
          : '';
        bodyEl.innerHTML =
          '<div class="lib-bookpct" id="libBookPct"></div>' +
          src +
          offBar +
          '<div class="lib-dwbar" id="libDwBar">' + drawerBarHtml() + '</div>' +
          impBar +
          '<div class="lib-blist lib-list' + (shown.length ? '' : ' is-empty') + '">' +
          '<button class="lib-new lib-newrow" type="button" id="libNew"><span class="lib-newplus" aria-hidden="true"></span>新建分组</button>' +
          rows + '</div>' +
          (list.length > shown.length
            ? '<button class="pbtn wide lib-more-groups" type="button" id="libMoreGroups">还有 ' +
              (list.length - shown.length) + ' 组 · 显示更多</button>'
            : '') +
          '<details class="lib-help"><summary>使用说明</summary>' +
          '<p class="hint lib-hint">点上面的抽屉芯片就是切到那只抽屉（只换当前查看与添加的抽屉，不会关掉别的抽屉）：「全部」列整本。往抽屉里装新组用「管理抽屉」，改名也在里面（自动保存）。「切换」模式下 TA 只按当前抽屉取卡；「同时」模式按勾上的几只一起抽（在哪只生效去「管理抽屉」里开关，点芯片不会关抽屉）。分组与卡都不搬家；长按分组可置顶／停用／改书／加抽屉；列表上方「只看停用」可单独筛出停用的分组和含停用字卡的分组，「停用管理」把整本停用的分组与单卡列在一张清单里直接恢复／改权限；' +
          '列表排序（默认／名称／张数）与「跨组查重」在右上角 ⋯，导入导出也在 ⋯；' +
          '组里每张卡右边有「编辑」「删除」钮，点卡片本身也能改字／移出；长按卡片（桌面右键）直接进批量多选：' +
          '文字卡能在主字卡、颜文字、emoji、拍一拍之间互搬，也能在移出面板里就地新建目标组；' +
          '组设置里还能整组换类。' +
          '表情包／图片／语音的字节存在本机，⋯ 里的「导出字卡」会把字节一起写进包里，换机器也能带走。' +
          '联系人在聊天里发送的字卡也是从这儿抽的：一条消息可以由几张已有字卡拼成，也可以从已有字卡中截断内容来用（像「单独撤回其中的字卡」那样按句读拆开；普通通话里长字卡会先截成一句再落进聊天，原字卡本身不动）。不想让 TA 这样用：功能开关 → 字卡库 可整项关掉；通话里不想截断，把这一位或全局切到「高频通话」或「装饰挂机」就行。</p></details>';
        paintPct();

        var offChip = bodyEl.querySelector('[data-lib-off]');
        if (offChip) offChip.addEventListener('click', function () {
          st.offOnly = !st.offOnly;
          paint();
        });
        var offMgrBtn = bodyEl.querySelector('#libOffMgr');
        if (offMgrBtn) offMgrBtn.addEventListener('click', openOffManage);
        var moreGroups = bodyEl.querySelector('#libMoreGroups');
        if (moreGroups) moreGroups.addEventListener('click', function () {
          st.listLimit += LIST_PAGE;
          paint();
        });
        /* 专属书顶上那一排「这一位」：点谁就把这一页切到谁，
           取卡总闸与抽屉张数跟着换（不动正在打开的聊天）。 */
        bodyEl.querySelectorAll('#libWho [data-bpwho]').forEach(function (b) {
          b.addEventListener('click', function () {
            var id = b.dataset.bpwho;
            if (!id || id === libWho()) return;
            libWhoCid = id;
            paint();
          });
        });
        bodyEl.querySelectorAll('[data-src]').forEach(function (b) {
          b.addEventListener('click', function () {
            var who = libWho();
            XZ.setSrc(b.dataset.src, b.dataset.src === 'pub' ? !XZ.srcOf(who).pub : !XZ.srcOf(who).own, who);
            paint();
          });
        });
        bodyEl.querySelectorAll('.lib-brow').forEach(function (b) {
          var gid = b.dataset.g;
          b.addEventListener('click', function () {
            /* 长按/右键刚开过快操作：这一拍 click 不算「进组」。 */
            if (Date.now() - libHoldAt < 800) return;
            listScroll = bodyEl.scrollTop;   /* 进组前记下，返回时还 */
            fromGroup = true;
            st.gid = gid;
            paint();
          });
          b.addEventListener('pointerdown', function (e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            libHoldX = e.clientX; libHoldY = e.clientY;
            cancelLibHold();
            libHoldT = setTimeout(function () {
              libHoldT = 0;
              libHoldAt = Date.now();
              openGroupQuick(gid);
            }, 500);
          });
          b.addEventListener('pointermove', function (e) {
            if (!libHoldT) return;
            if (Math.abs(e.clientX - libHoldX) > 8 || Math.abs(e.clientY - libHoldY) > 8) cancelLibHold();
          });
          ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
            b.addEventListener(t, cancelLibHold);
          });
          b.addEventListener('contextmenu', function (e) {
            e.preventDefault();
            cancelLibHold();
            libHoldAt = Date.now();
            openGroupQuick(gid);
          });
        });
        bodyEl.querySelector('#libNew').addEventListener('click', function () { openNew(); });
        var impOpen = bodyEl.querySelector('#libImpOpen');
        if (impOpen) impOpen.addEventListener('click', openImportReview);
        var impClear = bodyEl.querySelector('#libImpClear');
        if (impClear) impClear.addEventListener('click', function () {
          libImpWrite(null);
          XZ.toast('已清掉本次导入标记');
          paint();
        });

        /* 抽屉条：切抽屉 / 换模式 / 新建 / 长按改内容 */
        bodyEl.querySelectorAll('#libDwMode [data-m]').forEach(function (b) {
          b.addEventListener('click', function () {
            dMode(st.scope, b.dataset.m);
            paint();
          });
        });
        var allOnBtn = bodyEl.querySelector('#libDwAllOn');
        if (allOnBtn) allOnBtn.addEventListener('click', function () {
          XZ.drawerAllOn(st.scope, dCid(st.scope));
          paint();
        });
        var setBtn = bodyEl.querySelector('#libDwSet');
        if (setBtn) setBtn.addEventListener('click', function () { openDrawerPicker(); });
        var newBtn = bodyEl.querySelector('#libDwNew');
        if (newBtn) newBtn.addEventListener('click', function () { openDrawerNew(); });
        var wAllBtn = bodyEl.querySelector('#libDwWarnAll');
        if (wAllBtn) wAllBtn.addEventListener('click', function () {
          resetTop = true;
          XZ.drawerUseAll(st.scope, dCid(st.scope));
          XZ.toast('已切回「全部」抽屉');
          paint();
        });
        bodyEl.querySelectorAll('#libDwList .lib-dw[data-dw]').forEach(function (b) {
          var holdT = 0, held = false, sx = 0, sy = 0;
          function clearHold() { if (holdT) { clearTimeout(holdT); holdT = 0; } }
          b.addEventListener('pointerdown', function (e) {
            sx = e.clientX; sy = e.clientY; held = false;
            clearHold();
            holdT = setTimeout(function () {
              holdT = 0; held = true;
              openDrawerSet(b.dataset.dw);
            }, 550);
          });
          b.addEventListener('pointermove', function (e) {
            if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) clearHold();
          });
          b.addEventListener('pointerup', clearHold);
          b.addEventListener('pointercancel', clearHold);
          b.addEventListener('click', function () {
            if (held) { held = false; return; }
            /* 点芯片＝切到这只抽屉（只切换当前，不关掉任何抽屉；同时模式下顺手点亮它）。 */
            resetTop = true;   /* 先置：drawerSwitch 里的 touch 会同步触发一次 xz:data 重画 */
            if (XZ.drawerSwitch) XZ.drawerSwitch(st.scope, b.dataset.dw, dCid(st.scope));
            else XZ.drawerActivate(st.scope, b.dataset.dw, dCid(st.scope));
            paint();
          });
        });

        /* 从组详情回来还位置；列表内重画（xz:data）保住此刻的高度。
           双补（keepCaret 同款）：rAF 设一次，120ms 后再钉一次——innerHTML
           重排后浏览器的 scroll anchoring 会在布局时把 scrollTop 拉走，只补
           一帧会被它覆盖（实测 600 被压到 324）。 */
        fillThumbs(bodyEl);
        var forceTop = resetTop;
        resetTop = false;
        var to = forceTop ? 0 : (fromGroup ? listScroll : bodyEl.scrollTop);
        fromGroup = false;
        if (forceTop) {
          /* 切换抽屉＝换了一份列表，从第一组看起；压住浏览器的 scroll anchoring。 */
          bodyEl.scrollTop = 0;
          requestAnimationFrame(function () { if (!st.gid) bodyEl.scrollTop = 0; });
          setTimeout(function () { if (!st.gid) bodyEl.scrollTop = 0; }, 80);
        } else if (to) {
          requestAnimationFrame(function () { bodyEl.scrollTop = to; });
          setTimeout(function () { bodyEl.scrollTop = to; }, 120);
        }
      }

      /* 新建抽屉先问一句：只建一只空的，还是建完就进去挑内容。
         「只新建」不改变当前正在用的抽屉，也不带上别的抽屉的卡。 */
      function openDrawerNew() {
        var scope = st.scope;
        /* 两个动作放常驻底栏（sheet-ft）：手机上点输入框弹键盘时，
           按钮不会被键盘顶出屏幕——用户要能看见「只新建」。 */
        XZ.sheet('新建抽屉',
          '<label class="field"><span>抽屉名字</span>' +
          '<input class="input" id="dwNewName" maxlength="12" value="新抽屉"></label>' +
          '<p class="hint">只新建＝一只空抽屉：不会带上别的抽屉的卡，也不会改变现在正在用的抽屉；「新建并挑内容」会直接切到这只新抽屉去装内容。</p>',
          function (bd) {
            var name = bd.querySelector('#dwNewName');
            var sheet = bd.closest('.sheet');
            function create(open) {
              var cid = scope === 'own' ? libWho() : '';
              var d = XZ.drawerNew(scope, name.value.trim() || '新抽屉', { cid: cid });
              if (open) {
                /* 「新建并挑内容」立刻切到这只（同时档顺手点亮）：不然挑完一关，
                   列表还停在旧抽屉；同时档新抽屉没勾上＝装进去的内容 TA 抽不到。 */
                resetTop = true;
                if (XZ.drawerSwitch) XZ.drawerSwitch(scope, d.id, cid);
                else XZ.drawerActivate(scope, d.id, cid);
              }
              XZ.closeSheet();
              paint();
              if (open) openDrawerSet(d.id);
              else XZ.toast('已新建空抽屉「' + d.name + '」；要用时点它');
            }
            var only = sheet && sheet.querySelector('#dwNewOnly');
            var pick = sheet && sheet.querySelector('#dwNewPick');
            if (only) only.addEventListener('click', function () { create(false); });
            if (pick) pick.addEventListener('click', function () { create(true); });
          },
          {
            foot: '<button class="pbtn wide" type="button" id="dwNewOnly">只新建（空抽屉）</button>' +
              '<button class="pbtn ghost wide" type="button" id="dwNewPick" style="margin-top:8px">新建并挑内容</button>'
          });
      }

      /* 「设置」先落到当前抽屉；当前是「全部」或同时模式下没选具体一只时，
         列一张小册子让人挑要改哪一只（长按抽屉也能直达）。 */
      function openDrawerPicker() {
        var scope = st.scope;
        var cfg = dCfg(scope);
        var act = dById(scope, cfg.active);
        if (act && !act.all) { openDrawerSet(act.id); return; }
        var list = cfg.list.filter(function (d) { return !d.all; });
        if (!list.length) { openDrawerSet('all'); return; }
        if (list.length === 1) { openDrawerSet(list[0].id); return; }
        XZ.sheet('要改哪个抽屉',
          '<p class="hint">框里的字直接改就是改名（自动保存）；点「改内容」装整组或挑单卡。</p>' +
          list.map(function (d) {
            return '<div class="row lib-dwprow"><span class="k">' +
              '<input class="input lib-dwrename" type="text" maxlength="12" data-dwren="' + XZ.esc(d.id) + '"' +
              ' value="' + XZ.esc(d.name) + '" aria-label="抽屉名字">' +
              '<small>' + drawerMetaText(d) + '</small></span>' +
              '<button class="pbtn ghost" type="button" data-dwe="' + XZ.esc(d.id) + '">改内容</button></div>';
          }).join(''),
          function (bd) {
            bd.querySelectorAll('[data-dwren]').forEach(function (inp) {
              wireDrawerNameInput(inp, scope, inp.dataset.dwren);
            });
            bd.querySelectorAll('[data-dwe]').forEach(function (b) {
              b.addEventListener('click', function () {
                XZ.closeSheet();
                openDrawerSet(b.dataset.dwe);
              });
            });
          });
      }

      /* ---------- 抽屉设置（2026-12-04） ----------
         一个抽屉可以混着装：勾整组（以后组里新增的也跟着进），
         或展开「挑单卡」只拿某几张。两种都只是「引用」，
         卡与分组仍住在原来的位置。 */
      function openDrawerSet(id) {
        var scope = st.scope;
        var d0 = dById(scope, id);
        if (!d0) return;
        var isAll = !!d0.all;
        var expanded = '';
        var shownN = {};       /* 每组「显示更多」扩到第几张，别一次铺几千个 DOM */
        var cardQ = {};        /* 每组「卡内搜索」的词，收起再展开还在 */
        var gq = '';           /* 分组名搜索 */
        var otherNameByG = null; /* 其它抽屉里有哪些组：开面板算一次，别逐组重扫 */
        function now() { return dById(scope, id) || d0; }
        function groupsNow() {
          var who = scope === 'own' ? libWho() : '';
          return XZ.groups().filter(function (g) {
            if (scopeOf(g) !== scope) return false;
            /* 专属抽屉只装这一位名下的组：别人的专属组这里抽不到，列出来只会误勾。 */
            if (scope === 'own' && (g.contactId || '') !== who) return false;
            return true;
          });
        }
        function normQ(s) {
          var v = String(s == null ? '' : s).toLowerCase();
          return (XZ.lang && XZ.lang.norm) ? XZ.lang.norm(v) : v;
        }
        function cardLabel(g, c, i) {
          if (typeof c !== 'string') return '';
          /* 图与音没有可读的原文：带序号才分得清这一行是哪一张。 */
          if (g.category === '语音') return (XZ.voiceNameOf && XZ.voiceNameOf(c)) || ('语音 ' + (i + 1));
          if (isPic(g.category)) return (g.category === '图片' ? '图片 ' : '表情包 ') + (i + 1);
          return c;
        }
        function otherDrawersOf(g) {
          if (!otherNameByG) {
            otherNameByG = {};
            dCfg(scope).list.forEach(function (d) {
              if (d.all || d.id === id) return;
              var seen = {};
              (d.groups || []).forEach(function (gid) { seen[gid] = 1; });
              (d.cards || []).forEach(function (x) { if (x && x.g) seen[x.g] = 1; });
              Object.keys(seen).forEach(function (gid) {
                (otherNameByG[gid] = otherNameByG[gid] || []).push(d.name);
              });
            });
          }
          return otherNameByG[g.id] || [];
        }
        function rowMeta(g) {
          var bits = [g.category, (g.cards || []).length + ' 张'];
          if (scope === 'own') {
            var nm = ownerNameOf(g.contactId);
            if (nm) bits.push('@' + nm);
          }
          if (g.off) bits.push('已停用');
          /* 同一组同时装了几只抽屉时明写出来：不同抽屉各算各的，不悄悄重复。 */
          var also = otherDrawersOf(g);
          if (also.length) bits.push('也在：' + also.join('、'));
          return bits.join(' · ');
        }
        function cardRowHtml(g, c, i, d) {
          var on = (d.cards || []).some(function (x) { return x.g === g.id && x.t === c; });
          /* 停用的卡仍能勾（以后恢复就不用再找），但行上要写明——不然勾了也抽不到。 */
          var off = !!g.off || (Array.isArray(g.offCards) && g.offCards.indexOf(c) >= 0);
          var label = cardLabel(g, c, i) + (off ? ' · 已停用' : '');
          return '<button class="lib-dwcard' + (on ? ' on' : '') + (off ? ' off' : '') + '" type="button" data-cg="' +
            XZ.esc(g.id) + '" data-ct="' + XZ.esc(c) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' +
            ' aria-label="' + (on ? '取消' : '选上') + XZ.esc(label) + '">' +
            '<span class="ck">' + (on ? '✓' : '') + '</span>' +
            '<span class="tx">' + XZ.esc(label) + '</span></button>';
        }
        /* 这一组里符合卡内搜索的卡：返回 { c: 原文, i: 原下标 }。
           下标要留着——图片/语音的序号按原位置报，不随筛选变。 */
        function cardPairs(g, q) {
          var qq = normQ(String(q || '').trim());
          var out = [];
          (g.cards || []).forEach(function (c, i) {
            if (qq && normQ(cardLabel(g, c, i)).indexOf(qq) < 0) return;
            out.push({ c: c, i: i });
          });
          return out;
        }
        function capKeyOf(gid, q) {
          var qq = normQ(String(q || '').trim());
          return gid + (qq ? '\u0000' + qq : '');
        }
        function cardListHtml(g, q) {
          var d = now();
          var pairs = cardPairs(g, q);
          if (!pairs.length) {
            return '<p class="hint">' + (String(q || '').trim()
              ? '这一组里没有带「' + XZ.esc(String(q).trim()) + '」的卡。'
              : '这一组还没有卡。') + '</p>';
          }
          var cap = shownN[capKeyOf(g.id, q)] || 100;
          var rows = pairs.slice(0, cap).map(function (p) {
            return cardRowHtml(g, p.c, p.i, d);
          }).join('');
          if (pairs.length > cap) {
            rows += '<button class="pbtn ghost lib-dwmore" type="button" data-dwmore="' + XZ.esc(g.id) + '">' +
              '显示更多（还有 ' + (pairs.length - cap) + ' 张）</button>';
          }
          return rows;
        }
        function cardSectionHtml(g) {
          var d = now();
          if ((d.groups || []).indexOf(g.id) >= 0) {
            return '<div class="lib-dwcards"><p class="hint">整组已经在抽屉里；取消整组后才能单挑。</p></div>';
          }
          var q = cardQ[g.id] || '';
          return '<div class="lib-dwcards" data-gid="' + XZ.esc(g.id) + '">' +
            '<input class="input lib-dwq2" type="search" data-cq="' + XZ.esc(g.id) + '"' +
            ' value="' + XZ.esc(q) + '" placeholder="搜这一组的卡" aria-label="搜这一组的卡" autocomplete="off">' +
            '<div class="lib-dwclist">' + cardListHtml(g, q) + '</div></div>';
        }
        function groupsHtml() {
          var d = now();
          var q = normQ(gq.trim());
          var gs = groupsNow().filter(function (g) {
            return !q || normQ(g.name).indexOf(q) >= 0;
          });
          if (!gs.length) {
            return '<p class="hint">' + (q ? '没有名字带「' + XZ.esc(gq.trim()) + '」的分组。'
              : (scope === 'own' ? '还没有绑给 ' + XZ.esc(libWhoName()) + ' 的专属分组。' : '这本书还没有分组。')) + '</p>';
          }
          return gs.map(function (g) {
            var inG = (d.groups || []).indexOf(g.id) >= 0;
            var picks = (d.cards || []).filter(function (x) { return x.g === g.id; }).length;
            return '<div class="lib-dwgrp" data-gid="' + XZ.esc(g.id) + '">' +
              '<div class="lib-dwgrp-hd">' +
              '<button class="lib-dwck' + (inG ? ' on' : '') + '" type="button" data-dwg="' + XZ.esc(g.id) + '"' +
              ' aria-label="把「' + XZ.esc(g.name) + '」整组装进抽屉"' + (isAll ? ' disabled' : '') +
              ' aria-pressed="' + (inG ? 'true' : 'false') + '">' +
              (inG ? '✓' : '') + '</button>' +
              '<span class="k">' + XZ.esc(g.name) + '<small>' + XZ.esc(rowMeta(g)) + '</small></span>' +
              (isAll ? '' : '<button class="pbtn ghost lib-dwpick" type="button" data-dwp="' + XZ.esc(g.id) + '"' +
                ' aria-expanded="' + (expanded === g.id ? 'true' : 'false') + '">' +
                (picks ? '单卡 ' + picks : '挑单卡') + '</button>') +
              '</div>' +
              (expanded === g.id && !isAll ? cardSectionHtml(g) : '') +
              '</div>';
          }).join('');
        }
        function modeHtml() {
          var c = dCfg(scope);
          return '<div class="seg lib-dwsmode" id="dwSetMode">' +
            '<button type="button" data-m="switch"' + (c.mode === 'switch' ? ' class="on"' : '') + '>切换</button>' +
            '<button type="button" data-m="together"' + (c.mode === 'together' ? ' class="on"' : '') + '>同时</button>' +
            '</div>';
        }
        XZ.sheet(isAll ? '全部抽屉' : '抽屉设置',
          (isAll
            ? '<p class="hint">「全部」是固定抽屉：这本书里的卡都在里面，不能改名、不能删；其余抽屉可以自己装内容。</p>'
            : '<label class="field"><span>这个抽屉叫什么</span><input class="input" id="dwName" maxlength="12" value="' +
              XZ.esc(d0.name) + '"><small class="hint">改完自动保存；输入时上面的芯片名字会跟着变。</small></label>') +
          '<div class="row"><span class="k">这一本的抽屉怎么用<small>切换＝只用一个；同时＝勾上的几个一起用（「全部」＝整本）</small></span>' +
          modeHtml() + '</div>' +
          (isAll ? '' :
            '<div class="row" id="dwUseRow"><span class="k">切换模式下只用一只' +
            '<small id="dwUseTxt">现在用的是「全部」</small></span>' +
            '<button class="pbtn ghost" type="button" id="dwUse">用这只</button></div>' +
            '<div class="row" id="dwOnRow"><span class="k">这一只在同时模式里' +
            '<small id="dwOnTxt">现在开着，会参与抽取</small></span>' +
            '<button class="pbtn ghost" type="button" id="dwOn">开着</button></div>') +
          (isAll ? '' : '<p class="hint">勾整组，或展开「挑单卡」只拿某几张；两种可以混着来。卡仍留在原来的分组里。</p>' +
            '<div class="row"><span class="k">这只抽屉<small id="dwSum"></small></span></div>') +
          (isAll ? '' :
            (!((d0.groups || []).length) && !((d0.cards || []).length)
              ? '<p class="hint">这只现在还是空的：卡和分组不会从别处带进来，勾下面的组或挑单卡才会装东西。</p>'
              : '') +
            '<input class="input lib-dwq" id="dwGrpQ" type="search" placeholder="搜分组名" aria-label="搜分组名" autocomplete="off">' +
            '<div id="dwGroups">' + groupsHtml() + '</div>') +
          (isAll ? '' :
            '<div class="row"><span class="k">这只抽屉的位置<small>抽屉条里的顺序；复制会连内容一起抄一份</small></span>' +
            '<span class="lib-mg-acts">' +
            '<button class="pbtn ghost" type="button" id="dwUp">上移</button>' +
            '<button class="pbtn ghost" type="button" id="dwDown">下移</button>' +
            '<button class="pbtn ghost" type="button" id="dwDup">复制</button>' +
            '</span></div>' +
            '<div class="row"><span class="k">清空内容<small>卡不会删，只是不再从这一叠里抽</small></span>' +
            '<button class="pbtn ghost" type="button" id="dwClear">清空</button></div>' +
            '<div class="row"><span class="k">删掉这个抽屉<small>卡不会删，只是不在这一叠里抽</small></span>' +
            '<button class="pbtn ghost" type="button" id="dwDel">删除</button></div>'),
          function (bd) {
            if (!isAll) {
              var nameEl = bd.querySelector('#dwName');
              wireDrawerNameInput(nameEl, scope, id);
            }
            var box = bd.querySelector('#dwGroups');
            /* 重画整张清单时把滚动位置带回来：勾整组、展开/收起都不至于跳回顶部。
               「全部」抽屉没有装内容清单（盒不存在），直接跳过。 */
            function repaintGroups() {
              if (!box) return;
              var top = bd.scrollTop;
              box.innerHTML = groupsHtml();
              bd.scrollTop = top;
              paintDrawerActs();
            }
            /* 只把这一组的「单卡 N」改掉；不重画整张清单，滚动位置和焦点都不动。 */
            function syncPickLabel(gid) {
              if (!box) return;
              var grp = box.querySelector('.lib-dwgrp[data-gid="' + gid + '"]');
              if (!grp) return;
              var b = grp.querySelector('[data-dwp]');
              if (!b) return;
              var n = (now().cards || []).filter(function (x) { return x.g === gid; }).length;
              b.textContent = n ? '单卡 ' + n : '挑单卡';
            }
            function paintDrawerActs() {
              if (isAll) return;
              var cur = now();
              var sumEl = bd.querySelector('#dwSum');
              if (sumEl) {
                sumEl.textContent = '装 ' + (cur.groups || []).length + ' 组 · 挑 ' +
                  (cur.cards || []).length + ' 张 · 可抽 ' + effectiveDrawerCount(cur) + ' 张';
              }
              var cfg = dCfg(scope);
              var at = -1;
              cfg.list.forEach(function (x, i) { if (x.id === id) at = i; });
              var up = bd.querySelector('#dwUp'), down = bd.querySelector('#dwDown');
              if (up) up.disabled = at <= 1;
              if (down) down.disabled = at < 0 || at >= cfg.list.length - 1;
            }
            var gqEl = bd.querySelector('#dwGrpQ');
            /* 只滚面板自己，不带着背后的页面一起滚：把一块内容尽量留在视野里。 */
            function revealInBody(el) {
              if (!el) return;
              var bt = bd.getBoundingClientRect().top, bb = bd.getBoundingClientRect().bottom;
              var et = el.getBoundingClientRect().top, eb = el.getBoundingClientRect().bottom;
              if (et < bt + 4) bd.scrollTop += et - bt - 4;
              else if (eb > bb - 4) bd.scrollTop += Math.min(eb - bb + 4, et - bt - 4);
            }
            var gqSeq = 0;
            function applyGroupSearch() {
              gq = gqEl.value;
              repaintGroups();
              /* 深滚到下册再搜时，把搜索框带回视野；已经看得见就不动。 */
              var top = gqEl.getBoundingClientRect().top - bd.getBoundingClientRect().top + bd.scrollTop;
              if (bd.scrollTop > top - 8) bd.scrollTop = Math.max(0, top - 8);
            }
            if (gqEl) gqEl.addEventListener('input', function (e) {
              /* 组词中的拼音不当成搜索词：等收尾那一下再筛。
                 个别 ROM 不派 compositionend，输入事件又一直带 isComposing——
                 停手 300ms 后按当前框里的终值补验一次。 */
              if (e && e.isComposing) {
                var seq = ++gqSeq;
                setTimeout(function () { if (seq === gqSeq) applyGroupSearch(); }, 300);
                return;
              }
              gqSeq++;
              applyGroupSearch();
            });
            if (gqEl) gqEl.addEventListener('compositionend', function () { gqSeq++; applyGroupSearch(); });
            /* 卡内搜索：只重画这一组的卡列表，输入框不换，焦点与光标都不丢。 */
            var cqSeq = 0;
            function applyCardSearch(inp) {
              var gid = inp.getAttribute('data-cq');
              var g = XZ.groupById(gid);
              if (!g) return;
              cardQ[gid] = inp.value;
              var listEl = inp.parentNode ? inp.parentNode.querySelector('.lib-dwclist') : null;
              if (listEl) listEl.innerHTML = cardListHtml(g, inp.value);
            }
            if (box) box.addEventListener('input', function (e) {
              var inp = e.target && e.target.closest ? e.target.closest('[data-cq]') : null;
              if (!inp) return;
              if (e.isComposing) {
                var seq = ++cqSeq;
                setTimeout(function () { if (seq === cqSeq) applyCardSearch(inp); }, 300);
                return;
              }
              cqSeq++;
              applyCardSearch(inp);
            });
            if (box) box.addEventListener('compositionend', function (e) {
              var inp = e.target && e.target.closest ? e.target.closest('[data-cq]') : null;
              if (!inp) return;
              cqSeq++;
              applyCardSearch(inp);
            });
            if (box) box.addEventListener('click', function (e) {
              var more = e.target.closest('[data-dwmore]');
              if (more) {
                var mgid = more.dataset.dwmore;
                var mg = XZ.groupById(mgid);
                var wrap = more.closest('.lib-dwcards');
                if (!mg || !wrap) { repaintGroups(); return; }
                var q = cardQ[mgid] || '';
                var pairs = cardPairs(mg, q);
                var key = capKeyOf(mgid, q);
                var from = shownN[key] || 100;
                var cap = Math.min(pairs.length, from + 200);
                var dd = now();
                /* 就地把下一段接在按钮前面：按钮不动，滚动位置也不动。 */
                more.insertAdjacentHTML('beforebegin', pairs.slice(from, cap).map(function (p) {
                  return cardRowHtml(mg, p.c, p.i, dd);
                }).join(''));
                shownN[key] = cap;
                if (cap >= pairs.length) more.remove();
                else more.textContent = '显示更多（还有 ' + (pairs.length - cap) + ' 张）';
                return;
              }
              var ck = e.target.closest('[data-dwg]');
              if (ck) {
                var d = now();
                var next = (d.groups || []).slice();
                var at = next.indexOf(ck.dataset.dwg);
                if (at >= 0) next.splice(at, 1); else next.push(ck.dataset.dwg);
                dSet(scope, id, { groups: next });
                repaintGroups();
                return;
              }
              var pick = e.target.closest('[data-dwp]');
              if (pick) {
                var opening = expanded !== pick.dataset.dwp;
                expanded = opening ? pick.dataset.dwp : '';
                repaintGroups();
                /* 展开的卡在屏幕外时，把这一组带进视野；收起则不动。 */
                if (opening) revealInBody(box.querySelector('.lib-dwgrp[data-gid="' + pick.dataset.dwp + '"]'));
                return;
              }
              var card = e.target.closest('[data-cg][data-ct]');
              if (card) {
                var d2 = now();
                var cards = (d2.cards || []).slice();
                var gid = card.dataset.cg, t = card.dataset.ct;
                var hit = -1;
                for (var i = 0; i < cards.length; i++) {
                  if (cards[i].g === gid && cards[i].t === t) { hit = i; break; }
                }
                var on;
                if (hit >= 0) { cards.splice(hit, 1); on = false; }
                else { cards.push({ g: gid, t: t }); on = true; }
                dSet(scope, id, { cards: cards });
                /* 只改这一枚：勾、读屏状态、组头的「单卡 N」。 */
                card.classList.toggle('on', on);
                card.setAttribute('aria-pressed', on ? 'true' : 'false');
                var tx = card.querySelector('.tx');
                card.setAttribute('aria-label', (on ? '取消' : '选上') + (tx ? tx.textContent : ''));
                var ckEl = card.querySelector('.ck');
                if (ckEl) ckEl.textContent = on ? '✓' : '';
                syncPickLabel(gid);
                paintDrawerActs();
              }
            });
            /* 设置里的模式切换以「正在改的这只」为准：
               切到同时→这只保持勾上；切回切换→这只成为当前那只。
               点的就是当前模式时直接不动，别把「同时」的多选抹掉。 */
            function paintModeRows() {
              var c = dCfg(scope);
              var cur = dById(scope, id) || d0;
              var useRow = bd.querySelector('#dwUseRow');
              if (useRow) {
                useRow.style.display = c.mode === 'switch' ? '' : 'none';
                var act = dById(scope, c.active);
                var utext = bd.querySelector('#dwUseTxt');
                if (utext) utext.textContent = act ? '现在用的是「' + act.name + '」' : '';
                var ub = bd.querySelector('#dwUse');
                if (ub) {
                  ub.textContent = c.active === id ? '当前就是这只' : '用这只';
                  ub.disabled = c.active === id;
                }
              }
              var onRow = bd.querySelector('#dwOnRow');
              if (onRow) {
                onRow.style.display = c.mode === 'together' ? '' : 'none';
                var btn = onRow.querySelector('#dwOn');
                if (btn) btn.textContent = cur.on ? '开着' : '关着';
                var sm = onRow.querySelector('#dwOnTxt');
                if (sm) sm.textContent = cur.on ? '现在开着，会参与抽取' : '现在没勾上，改内容不会生效';
              }
            }
            bd.querySelectorAll('#dwSetMode [data-m]').forEach(function (b) {
              b.addEventListener('click', function () {
                var target = b.dataset.m;
                if (dCfg(scope).mode === target) return;
                if (target === 'together') {
                  resetTop = true;
                  dMode(scope, 'together');
                  /* 以正在改的这只为准：切到同时后它保持当前并点亮，不因旧 lastTogether 里没有它就把它关掉。 */
                  if (XZ.drawerSwitch) XZ.drawerSwitch(scope, id, dCid(scope));
                  else XZ.drawerActivate(scope, id, dCid(scope));
                } else {
                  resetTop = true;
                  dMode(scope, 'switch');
                  XZ.drawerActivate(scope, id, dCid(scope));
                }
                bd.querySelectorAll('#dwSetMode [data-m]').forEach(function (x) {
                  x.classList.toggle('on', x === b);
                });
                paintModeRows();
              });
            });
            var useBtn = bd.querySelector('#dwUse');
            if (useBtn) useBtn.addEventListener('click', function () {
              resetTop = true;
              XZ.drawerActivate(scope, id, dCid(scope));
              paintModeRows();
              var fresh = dById(scope, id);
              XZ.toast('已切到「' + ((fresh && fresh.name) || '这只') + '」');
            });
            var onBtn = bd.querySelector('#dwOn');
            if (onBtn) onBtn.addEventListener('click', function () {
              var cc = dCfg(scope);
              if (cc.mode !== 'together') return;
              if (cc.active === id) resetTop = true;
              var r = XZ.drawerToggle(scope, id, dCid(scope));
              if (r && r.ok === false && r.why === 'last') {
                XZ.toast('同时使用至少要留一个抽屉');
                return;
              }
              paintModeRows();
            });
            paintModeRows();
            paintDrawerActs();
            var upBtn = bd.querySelector('#dwUp');
            if (upBtn) upBtn.addEventListener('click', function () {
              if (XZ.drawerMove(scope, id, -1, dCid(scope))) { paintDrawerActs(); XZ.toast('已上移'); }
            });
            var downBtn = bd.querySelector('#dwDown');
            if (downBtn) downBtn.addEventListener('click', function () {
              if (XZ.drawerMove(scope, id, 1, dCid(scope))) { paintDrawerActs(); XZ.toast('已下移'); }
            });
            var dupBtn = bd.querySelector('#dwDup');
            if (dupBtn) dupBtn.addEventListener('click', function () {
              var nd = XZ.drawerDup(scope, id, dCid(scope));
              if (!nd) return;
              paintDrawerActs();
              XZ.toast('已复制为「' + nd.name + '」');
            });
            var clearBtn = bd.querySelector('#dwClear');
            if (clearBtn) clearBtn.addEventListener('click', function () {
              var cur = now();
              var snap = {
                groups: (cur.groups || []).slice(),
                cards: (cur.cards || []).map(function (x) { return { g: x.g, t: x.t }; })
              };
              if (!snap.groups.length && !snap.cards.length) { XZ.toast('这只本来就是空的'); return; }
              dSet(scope, id, { groups: [], cards: [] });
              repaintGroups();
              undoToast('已清空这只抽屉', function () {
                dSet(scope, id, snap);
                repaintGroups();
                return true;
              });
            });
            var del = bd.querySelector('#dwDel');
            if (del) del.addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这个抽屉',
                body: '卡与分组不会动，只是不再从这一叠里抽。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                var cur = now();
                var snap = JSON.parse(JSON.stringify(cur));
                var cfgDel = dCfg(scope);
                var at = cfgDel.list.indexOf(cur);
                if (cfgDel.active === id) resetTop = true;
                dDel(scope, id);
                XZ.closeSheet();
                paint();
                undoToast('抽屉已删掉', function () {
                  var ok = XZ.drawerRestore(scope, snap, at, dCid(scope));
                  if (ok) paint();
                  return ok;
                });
              });
            });
          });
      }

      /* ---------- 组详情 ----------
         上半屏只留三行：回来的路、组名、一行元信息。
         原来那四行设置（停用／问句／归属／批量）全收进「设置」，
         否则首屏四个胶囊按钮，字反而要滚下去才看得见。

         七类的卡形态不同，渲染分四支：
           字（主字卡／拍一拍）· 颜文字 · emoji 网格 · 图（表情包／图片）· 语音条 */
      function isPic(cat) { return cat === '表情包' || cat === '图片'; }
      /* 图／语音组的卡本该是字节钥匙（idb:…），data:/http(s): 是老包里的直链。
         别的一律是「文字被搬错了组」的历史坏账（2026-12-03：移出清单不看类，
         主字卡能搬进表情包组，那边画成一张破图）。 */
      function isMediaRef(c) {
        return /^(idb:|data:|https?:|blob:)/i.test(String(c == null ? '' : c).trim());
      }

      /* 组内可见卡：组内搜索、查重、只看停用三道筛子叠在原数组上，data-i 始终是**原下标**
         （删/移动要按它回写整组，不能用筛后序号）。 */
      function visibleList(g) {
        var arr = g.cards || [], out = [];
        var q = lg.q ? (XZ.lang && XZ.lang.norm ? XZ.lang.norm(lg.q) : lg.q).toLowerCase() : '';
        /* 当前抽屉只挑了这组一部分时，组详情也先只列抽屉里那几张（「看整组」可切回）。 */
        var dsel = scopeOf(g) === st.scope ? drawerSel(st.scope) : null;
        var part = dsel && dsel.scoped && !dsel.groups[g.id] && dsel.byG[g.id];
        arr.forEach(function (c, i) {
          if (part && !lg.dwAll && !dwCardOk(dsel, g, c)) return;
          if (q && searchableText(c).indexOf(q) < 0) return;
          if (lg.dupOnly && (lg.dupCount[dupKey(c)] || 0) < 2) return;
          if (lg.offOnly && !cardOffEff(g, c)) return;
          out.push({ i: i, c: c });
        });
        return out;
      }
      function cardListHtml(g) {
        var cat = g.category, vis = visibleList(g), all = g.cards || [];
        if (!all.length) return '<div class="empty">这一组还是空的。</div>';
        if (!vis.length) return '<div class="empty">' +
          (lg.q ? '这一组里没有「' + XZ.esc(lg.q) + '」。'
            : (lg.offOnly ? '这一组里没有停用的卡。' : '这一组里没有重复的句子。')) + '</div>';
        function cls(i) {
          return (lg.select && lg.selected[i] ? ' sel' : '') +
            (lg.dupOnly && lg.dupExtra[i] ? ' dup' : '') +
            (cardOffEff(g, g.cards[i]) ? ' off' : '');
        }
        /* 停用的卡在字卡库里照旧看得到、改得动；给自己一枚小签，别让人以为它丢了。
           整组停用时组里每张卡都抽不到：单卡停用写「已停用」，随组停用写「随组停用」。 */
        function offTag(i) {
          if (XZ.cardIsOff(g, g.cards[i])) return '<em class="lib-offtag">已停用</em>';
          if (g.off) return '<em class="lib-offtag">随组停用</em>';
          return '';
        }
        /* 单卡右侧的「编辑／删除」钮（2026-12-30，用户：「单个字卡没有编辑和删除的
           按钮，长按单个字卡无法进入批量管理模式」）：每张卡都带这两枚小钮，
           直接改／删，不必先点开整张卡；按钮住在 .lib-card 外的兄弟节点里，
           卡面文字仍只有句子本身。批量／排序态先收起它们，让出位置。 */
        var actsOff = lg.select;
        var actsCompact = isPic(cat) || cat === 'emoji';
        function acts(v) {
          if (lg.select) return '';
          /* 排序态：每张卡右侧给「上移／下移」两枚小钮（2026-12-31 用户：「按排序只有
             变浅色，没有其他反应」）——编辑删除收起后只是卡片看着变素，手指拖卡片本身
             还会被浏览器拿去滚列表；改成一眼看得见的 ▲▼，点一下就换位，拖动右上角
             把手照旧能用。首尾那张对应方向置灰。 */
          if (lg.sort) {
            var uIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6.5 14.5 5.5-5.5 5.5 5.5"/></svg>';
            var nIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/></svg>';
            var lastI = (g.cards || []).length - 1;
            return '<span class="lib-cacts lib-sortacts">' +
              '<button class="lib-cact" type="button" data-lg-move="up" data-i="' + v.i + '" aria-label="上移" title="上移"' +
              (v.i <= 0 ? ' disabled' : '') + '>' + uIco + '</button>' +
              '<button class="lib-cact" type="button" data-lg-move="down" data-i="' + v.i + '" aria-label="下移" title="下移"' +
              (v.i >= lastI ? ' disabled' : '') + '>' + nIco + '</button>' +
              '</span>';
          }
          if (actsOff) return '';
          var eIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5l1-4.2L15.8 5a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5l-4.2 1Z"/><path d="m14.2 6.6 3.2 3.2"/></svg>';
          var dIco = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h14M9.5 7V5.2c0-.7.6-1.2 1.2-1.2h2.6c.7 0 1.2.5 1.2 1.2V7M7.4 7l.8 11.2c.1.9.8 1.6 1.7 1.6h4.2c.9 0 1.6-.7 1.7-1.6L16.6 7"/><path d="M10.2 10.6v5.6M13.8 10.6v5.6"/></svg>';
          return '<span class="lib-cacts">' +
            '<button class="lib-cact" type="button" data-cact="edit" data-i="' + v.i + '" aria-label="编辑" title="编辑">' + eIco + (actsCompact ? '' : '<span>编辑</span>') + '</button>' +
            '<button class="lib-cact" type="button" data-cact="del" data-i="' + v.i + '" aria-label="删除" title="删除">' + dIco + (actsCompact ? '' : '<span>删除</span>') + '</button>' +
            '</span>';
        }
        function row(v, inner) {
          return '<div class="lib-crow' + (lg.select && lg.selected[v.i] ? ' sel' : '') + '">' + inner + acts(v) + '</div>';
        }
        /* 历史坏账：文字被搬进图／语音组时，以前一律画成 img／语音条，
           图组显示破图、字也没了。现在按文字卡露出来，点开能编辑、能搬走。 */
        function strayCard(v) {
          return row(v, '<button class="lib-card lib-stray' + cls(v.i) + '" type="button" data-i="' + v.i + '">' +
            grip() + '<span class="tx">' + XZ.esc(v.c) + '</span>' + offTag(v.i) + '</button>');
        }
        /* 排序态才给把手：平时不占位，免得每张卡右上角多一枚装饰。 */
        function grip() {
          return lg.sort ? '<span class="lg-grip" data-lg-drag aria-hidden="true"></span>' : '';
        }
        if (isPic(cat)) {
          return vis.map(function (v) {
            if (!isMediaRef(v.c)) return strayCard(v);
            return row(v, '<button class="lib-img' + cls(v.i) + '" type="button" data-i="' + v.i + '">' +
              grip() + '<img alt="" data-ref="' + XZ.esc(v.c) + '">' + offTag(v.i) + '</button>');
          }).join('');
        }
        if (cat === '语音') {
          return vis.map(function (v) {
            if (!isMediaRef(v.c)) return strayCard(v);
            var dur = XZ.voiceDurOf(v.c);
            /* 名字优先（选文件时取文件名，录音的可长按改名），没名字才按序号念 */
            var nm = XZ.voiceNameOf(v.c) || ('语音 ' + (v.i + 1));
            /* data-i 与 data-play 并存：播放委托读 play，拖拽/键盘排序读 i。
               只挂 play 的话拖语音会拿到 NaN 下标。 */
            return row(v, '<button class="lib-voice' + cls(v.i) + '" type="button" data-play="' + v.i + '" data-i="' + v.i + '" title="' + XZ.esc(nm) + '">' +
              grip() + '<span class="wv">▶</span><span class="wvt">' + XZ.esc(nm) +
              (dur ? ' · ' + dur.toFixed(1) + 's' : '') + '</span>' + offTag(v.i) + '</button>');
          }).join('');
        }
        return vis.map(function (v) {
          var n = lg.dupOnly ? '<em class="lib-dupn">' + (lg.dupCount[dupKey(v.c)] || 1) + ' 张一样</em>' : '';
          return row(v, '<button class="lib-card' + cls(v.i) + '" type="button" data-i="' + v.i + '">' +
            grip() + '<span class="tx">' + XZ.esc(v.c) + '</span>' + n + offTag(v.i) + '</button>');
        }).join('');
      }
      /* 往组里新加卡，并把它们挂进当前抽屉（该组在抽屉里是挑单卡状态时，新卡
         不能一加就被抽屉挡在外面）。只挂真正新加进去的，重复句不动。 */
      function addCardsJoin(g, texts) {
        var cur = XZ.groupById(g.id) || g;
        var arr = Array.isArray(texts) ? texts : [texts];
        var pre = cur.cards || [];
        var fresh = [];
        arr.forEach(function (t) {
          var s = typeof t === 'string' ? t.trim() : '';
          if (s && pre.indexOf(s) < 0 && fresh.indexOf(s) < 0) fresh.push(s);
        });
        var n = XZ.addCards(g.id, texts);
        if (n && fresh.length && XZ.drawerJoinCards) XZ.drawerJoinCards(g.id, fresh);
        return n;
      }
      /* stamp 与卡片同住 .lib-cards，局部重绘要连它一起重画。
         当前抽屉只看部分卡时，stamp 也写抽屉里的张数（N / 总 M），别只看总数。 */
      function cardsStamp(g) {
        var cat = g.category;
        var total = (g.cards || []).length;
        var dsel = scopeOf(g) === st.scope ? drawerSel(st.scope) : null;
        var part = !!(dsel && dsel.scoped && !dsel.groups[g.id] && dsel.byG[g.id] && !lg.dwAll);
        var n = part ? dwCount(dsel, g) : total;
        var stamped = !isPic(cat) && cat !== 'emoji' && total > 0 && !lg.q && !lg.dupOnly && !lg.offOnly;
        return stamped ? '<span class="lib-stamp">' + XZ.esc(g.name) + ' · ' + n +
          (part ? ' / ' + total : '') + '</span>' : '';
      }
      /* 只重画卡片区，不动 #lgFind 输入框（保住光标与 IME）。 */
      function renderCards(g) {
        if (!g) return;
        var box = bodyEl.querySelector('.lib-cards');
        if (!box) return;
        box.innerHTML = cardsStamp(g) + cardListHtml(g);
        fillMedia();
        updateLgBar(g);
      }

      /* 一张图／一条语音是多少字节，本机取回来才看得见 */
      function fillMedia() {
        bodyEl.querySelectorAll('img[data-ref]').forEach(function (img) {
          /* 懒加载（2026-11-19，与聊天页同一批口径）：属性在 src 之前挂才生效。 */
          img.loading = 'lazy';
          img.decoding = 'async';
          var ref = img.getAttribute('data-ref');
          if (!ref) return;
          if (/^data:/i.test(ref) || /^https?:/i.test(ref)) { img.src = ref; if (XZ.media && XZ.media.armImg) XZ.media.armImg(img); return; }
          if (ref.indexOf(XZ.IDB_PREFIX) === 0) {
            XZ.media.src(ref.slice(XZ.IDB_PREFIX.length)).then(function (u) {
              if (u) { img.src = u; if (XZ.media && XZ.media.armImg) XZ.media.armImg(img); } else markLibMissing(img);
            }).catch(function () { markLibMissing(img); });
          } else markLibMissing(img);
        });
        function markLibMissing(img) {
          var btn = img.parentNode;
          if (btn && btn.classList) btn.classList.add('is-missing');
        }
      }

      /* ---------- 组内三态：查重账 / 操作条 / 分发 ----------
         dupCount[key]＝这一句在原数组里出现几次；dupExtra[i]＝第 i 张是可并掉的重复
         （每组保留第一张）。只在进组和查重模式切换时算，卡增删由 calcDup 重跑。 */
      function calcDup(g) {
        var cnt = {}, extra = {}, arr = g.cards || [], first = {};
        arr.forEach(function (c) { var k = dupKey(c); cnt[k] = (cnt[k] || 0) + 1; });
        arr.forEach(function (c, i) {
          var k = dupKey(c);
          if (first[k]) extra[i] = true; else first[k] = true;
        });
        lg.dupCount = cnt;
        lg.dupExtra = extra;
        lg.dupN = Object.keys(extra).length;
        lg.dupGroups = Object.keys(cnt).filter(function (k) { return cnt[k] > 1; }).length;
      }
      function updateLgBar(g) {
        if (!g) return;
        var bar = bodyEl.querySelector('.lib-lgacts');
        if (!bar) return;
        var picked = Object.keys(lg.selected).filter(function (i) {
          return lg.selected[i] && (g.cards || [])[+i] !== undefined;
        }).length;
        var cntEl = bodyEl.querySelector('#lgSelCount');
        if (cntEl) cntEl.textContent = String(picked);
        var del = bar.querySelector('[data-lg-act="del"]');
        if (del) del.disabled = !picked;
        var mv = bar.querySelector('[data-lg-act="move"]');
        if (mv) mv.disabled = !picked;
        var cp = bar.querySelector('[data-lg-act="copy"]');
        if (cp) cp.disabled = !picked;
        var offB = bar.querySelector('[data-lg-act="cardoff"]');
        if (offB) offB.disabled = !picked;
        var onB = bar.querySelector('[data-lg-act="cardon"]');
        if (onB) onB.disabled = !picked;
      }
      function clearGroupFind() {
        var el = bodyEl.querySelector('#lgFind');
        if (el) el.value = '';
        lg.q = '';
        var clear = bodyEl.querySelector('#lgFindClear');
        if (clear) clear.hidden = true;
        invalidateCards();
        var g = XZ.groupById(st.gid);
        if (g) renderCards(g);
      }
      function clearGroupMulti() {
        lg.select = false;
        lg.selected = {};
        var g = XZ.groupById(st.gid);
        if (g) paint();
      }
      function onLgAction(act) {
        var g = XZ.groupById(st.gid);
        if (!g) return;
        if (act === 'multi') {
          lg.select = !lg.select;
          lg.selected = {};
          if (lg.select) { lg.dupOnly = false; lg.q = ''; }
          paint();   /* 整条操作条要换按钮组 */
          return;
        }
        if (act === 'dup') {
          lg.dupOnly = !lg.dupOnly;
          lg.q = '';
          if (lg.dupOnly) { lg.offOnly = false; lg.select = false; lg.selected = {}; calcDup(g); }
          paint();
          return;
        }
        if (act === 'offonly') {
          lg.offOnly = !lg.offOnly;
          st.offOnly = lg.offOnly;
          if (lg.offOnly) { lg.dupOnly = false; lg.sort = false; lg.drag = null; }
          /* 筛子换了，旧的下标可能已经看不见：清掉选择，别让「全选」把隐藏的也算进去。 */
          lg.selected = {};
          paint();
          return;
        }
        if (act === 'sort') {
          lg.sort = !lg.sort;
          /* 三态互斥：有筛选时卡片顺序≠原数组下标，拖拽会搬错张，所以进排序先清干净。 */
          if (lg.sort) { lg.q = ''; lg.dupOnly = false; lg.offOnly = false; lg.select = false; lg.selected = {}; lg.drag = null; }
          paint();
          return;
        }
        if (act === 'selall') {
          var vis = visibleList(g);
          var allOn = vis.length && vis.every(function (v) { return lg.selected[v.i]; });
          lg.selected = {};
          if (!allOn) vis.forEach(function (v) { lg.selected[v.i] = true; });
          renderCards(g);
          return;
        }
        if (act === 'cardoff' || act === 'cardon') {
          var offIdxs = Object.keys(lg.selected).filter(function (i) {
            return lg.selected[i] && (g.cards || [])[+i] !== undefined;
          }).map(Number);
          if (!offIdxs.length) return;
          var offCards = offIdxs.map(function (i) { return g.cards[i]; });
          var offOn = act === 'cardoff';
          var nOff = XZ.setCardOffBatch(g.id, offCards, offOn);
          if (!nOff) XZ.toast(offOn ? '选中的都已经停用了' : '选中的都开着');
          else XZ.toast((offOn ? '已停用 ' : '已恢复 ') + nOff + ' 张');
          lg.selected = {};
          renderCards(XZ.groupById(g.id) || g);
          return;
        }
        if (act === 'del' || act === 'move' || act === 'copy') {
          var idxs = Object.keys(lg.selected).filter(function (i) {
            return lg.selected[i] && (g.cards || [])[+i] !== undefined;
          }).map(Number).sort(function (a, b) { return a - b; });
          if (!idxs.length) return;
          var picked = idxs.map(function (i) { return g.cards[i]; });
          if (act === 'del') {
            XZ.confirm({
              title: '删掉这 ' + picked.length + ' 张',
              body: '从「' + XZ.esc(g.name) + '」里拿掉这 ' + picked.length + ' 张，收不回来。',
              okText: '删掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              var before = cardsSnap(g.id);
              XZ.setCardBatch([{ id: g.id, cards: g.cards.filter(function (_, i) { return idxs.indexOf(i) < 0; }) }]);
              lg.selected = {};
              st.gid = null;
              paint();
              undoToast('删掉了 ' + picked.length + ' 张', function () { return restoreCards([before]); });
            });
          } else if (act === 'copy') {
            /* 复制：源组一张不动，目标组多一份；撤销＝只把目标组写回原样 */
            openMove(picked, function () {
              lg.selected = {};
              paint();
            }, { copy: true });
          } else {
            openMove(picked, function () {
              XZ.setCardBatch([{ id: g.id, cards: g.cards.filter(function (_, i) { return idxs.indexOf(i) < 0; }) }]);
              lg.selected = {};
              st.gid = null;
              paint();
            });
          }
          return;
        }
        if (act === 'mergdup') {
          if (!lg.dupN) return;
          XZ.confirm({
            title: '并掉 ' + lg.dupN + ' 张重复',
            body: '一样的句子只留第一张，多的 ' + lg.dupN + ' 张拿掉。',
            okText: '并掉', danger: true
          }).then(function (yes) {
            if (!yes) return;
            var before = cardsSnap(g.id);
            var n = lg.dupN;
            XZ.setCardBatch([{ id: g.id, cards: g.cards.filter(function (_, i) { return !lg.dupExtra[i]; }) }]);
            lg.dupOnly = false;
            calcDup(XZ.groupById(g.id) || g);
            paint();
            undoToast('并掉了 ' + n + ' 张', function () { return restoreCards([before]); });
          });
          return;
        }
      }
      /* ---------- 组内排序（2026-11-30）：拖拽把手 + Alt+↑/↓ ----------
         只重排当前组，落定时才 XZ.setCardBatch 原子写整组（与多选删/并重同一口）；
         拖的过程中只画提示，不每动一下都写库。排序态与搜索/查重/多选互斥（见 onLgAction）。 */
      function dragCardAt(i) {
        return bodyEl.querySelector('.lib-card[data-i="' + i + '"],.lib-img[data-i="' + i + '"],.lib-voice[data-i="' + i + '"]');
      }
      function clearDragMarks() {
        bodyEl.querySelectorAll('.lgdragging,.lgdropover').forEach(function (el) {
          el.classList.remove('lgdragging', 'lgdropover');
        });
      }
      function reorderCards(g, from, to) {
        var arr = (g.cards || []).slice();
        if (from < 0 || from >= arr.length) return false;
        to = Math.max(0, Math.min(arr.length - 1, to));
        if (from === to) return false;
        var item = arr.splice(from, 1)[0];
        arr.splice(to, 0, item);
        return XZ.setCardBatch([{ id: g.id, cards: arr }]);
      }
      function cancelCardDrag() {
        var d = lg.drag;
        if (!d) return;
        if (d.raf) cancelAnimationFrame(d.raf);
        lg.drag = null;
        clearDragMarks();
        try { document.body.classList.remove('lg-dragging'); } catch (err) {}
        lg.dragAt = Date.now();
      }
      function startDrag(i, e) {
        if (!XZ.groupById(st.gid)) return;
        if (lg.drag) cancelCardDrag();   /* 上一次拖被切后台打断的残留先收掉（2026-12-31） */
        lg.drag = { from: i, to: i, raf: 0 };
        var card = dragCardAt(i);
        if (card) card.classList.add('lgdragging');
        try { document.body.classList.add('lg-dragging'); } catch (err) {}
      }
      function onDragMove(e) {
        var d = lg.drag;
        if (!d) return;
        if (document.hidden) { cancelCardDrag(); return; }
        if (e.cancelable) e.preventDefault();
        /* 每帧最多命中一次：指针事件比帧密，别每发都做 elementFromPoint。 */
        if (d.raf) return;
        var x = e.clientX, y = e.clientY;
        d.raf = requestAnimationFrame(function () {
          if (!lg.drag) return;
          lg.drag.raf = 0;
          var el = document.elementFromPoint(x, y);
          var card = el && el.closest ? el.closest('.lib-card,.lib-img,.lib-voice') : null;
          if (!card || !bodyEl.contains(card)) return;
          var raw = card.dataset.i != null ? card.dataset.i : card.dataset.play;
          var idx = +raw;
          if (!isFinite(idx) || idx === lg.drag.to) return;
          lg.drag.to = idx;
          bodyEl.querySelectorAll('.lgdropover').forEach(function (x2) { x2.classList.remove('lgdropover'); });
          card.classList.add('lgdropover');
        });
      }
      function onDragUp() {
        var d = lg.drag;
        if (!d) return;
        lg.drag = null;
        if (d.raf) cancelAnimationFrame(d.raf);
        clearDragMarks();
        try { document.body.classList.remove('lg-dragging'); } catch (err) {}
        /* 拖完这一拍别让 click 再弹一次编辑/播放 */
        lg.dragAt = Date.now();
        var g = XZ.groupById(st.gid);
        if (!g || d.from === d.to) return;
        if (reorderCards(g, d.from, d.to)) {
          paint();   /* 整页重绘：按钮态与卡片顺序一起换 */
          XZ.toast('顺序已更新');
        }
      }
      function onDragCancel() {
        cancelCardDrag();
      }
      function moveByKeyboard(i, dir) {
        var g = XZ.groupById(st.gid);
        if (!g) return;
        var to = i + dir;
        if (to < 0 || to >= (g.cards || []).length) return;
        if (!reorderCards(g, i, to)) return;
        paint();
        var el = dragCardAt(to);
        if (el) { try { el.focus({ preventScroll: true }); } catch (err) {} }
      }
      /* 排序态的 ▲▼ 钮：一次挪一位，保住滚动位置（整组重画回来别跳回顶上）。 */
      function moveByIndex(i, dir) {
        var g = XZ.groupById(st.gid);
        if (!g) return;
        var to = i + dir;
        if (to < 0 || to >= (g.cards || []).length) return;
        if (!reorderCards(g, i, to)) return;
        var top = bodyEl.scrollTop;
        paint();
        bodyEl.scrollTop = top;
        requestAnimationFrame(function () { if (st.gid) bodyEl.scrollTop = top; });
        setTimeout(function () { if (st.gid) bodyEl.scrollTop = top; }, 60);
        XZ.haptic && XZ.haptic(6);
      }
      /* ---------- 撤销（2026-12-03） ----------
         删卡／删组／移出都是立刻落库，年轮快照离得太远；在 toast 上留 6.5 秒
         「撤销」。快照只覆盖这一次动作涉及的那几组：这几秒里若又改了同一组，
         撤销会按快照写回（短窗口的取舍，换的是误删一步回来）。 */
      function undoToast(msg, fn) {
        XZ.toast(msg, {
          ms: 6500,
          action: {
            label: '撤销',
            fn: function () {
              var ok = false;
              try { ok = fn() !== false; } catch (e) { ok = false; }
              XZ.toast(ok ? '已撤销' : '撤销不了了（那一组已经不在了）');
            }
          }
        });
      }
      function cardsSnap(gid) {
        var g = XZ.groupById(gid);
        return g ? { id: gid, cards: (g.cards || []).slice() } : null;
      }
      function restoreCards(snaps) {
        snaps = (snaps || []).filter(Boolean);
        if (!snaps.length) return false;
        for (var i = 0; i < snaps.length; i++) {
          if (!XZ.groupById(snaps[i].id)) return false;
        }
        return XZ.setCardBatch(snaps) !== false;
      }
      /* 删组：把对象留在闭包里，撤销时插回原位（不克隆，几 MB 的图卡也不复制） */
      function deleteGroupUndo(g, after) {
        if (!g) return;
        var idx = XZ.groups().indexOf(g);
        var ref = g;
        var n = (g.cards || []).length;
        XZ.delGroup(g.id);
        if (after) after();
        undoToast('删掉了「' + ref.name + '」· ' + n + ' 张', function () {
          if (XZ.groupById(ref.id)) return false;
          var gs = XZ.groups();
          gs.splice(idx < 0 || idx > gs.length ? gs.length : idx, 0, ref);
          XZ.touch();
          return true;
        });
      }

      /* 多选后「移出／复制」：选一个目标组，把挑中的卡搬过去（源组交给回调删）。
         2026-12-20（用户：「主字卡里的字卡要可以移动颜文字或者拍一拍那」「补全更多自由一点的功能」）：
         文字四类（主字卡 / 颜文字 / emoji / 拍一拍）之间可以自由互搬／互拷，
         清单按分类给筛选页签，也能就地新建目标组；表情包与图片同吃字节钥匙
         可以互搬，语音只进语音组；历史坏账（文字落在图／语音组里）按字算，
         只列字类组，给一条搬回去的路。
         目标组同句已有就不重复加——沿用 XZ.addCards 的组内去重口径。 */
      var MOVE_TEXT_CATS = ['主字卡', '颜文字', 'emoji', '拍一拍'];
      function moveCatsFor(fromCat, cards) {
        var list = cards || [];
        var allMedia = list.length > 0 && list.every(isMediaRef);
        var allText = list.length > 0 && list.every(function (c) { return !isMediaRef(c); });
        var cats = {};
        if (isPic(fromCat) || fromCat === '语音') {
          if (allText) {
            /* 搬错组的文字：只许回到字类组，别再进图／音组 */
            MOVE_TEXT_CATS.forEach(function (k) { cats[k] = true; });
          } else if (allMedia) {
            if (fromCat === '语音') cats['语音'] = true;
            else { cats['表情包'] = true; cats['图片'] = true; }
          }
          /* 一半字一半字节：两边都不合适，宁可一枚目标都不列 */
        } else {
          /* 文字四类互相自由搬（主字卡也能搬进颜文字／emoji／拍一拍，反过来也行） */
          MOVE_TEXT_CATS.forEach(function (k) { cats[k] = true; });
        }
        return cats;
      }
      function moveCatList(cats) {
        return XZ.CATS.filter(function (k) { return !!cats[k]; });
      }
      /* 一组能改成哪些类：文字四类互通；表情包与图片互通；语音只留语音。
         历史坏账（文字落进图组）允许改回文字类；混着两类卡的组只留原类。 */
      function groupCatChoices(g) {
        var cat = g ? g.category : '主字卡';
        var arr = (g && g.cards) || [];
        if (MOVE_TEXT_CATS.indexOf(cat) >= 0) return MOVE_TEXT_CATS.slice();
        if (cat === '语音') return ['语音'];
        if (isPic(cat)) {
          if (!arr.length) return ['表情包', '图片'];
          var allText = arr.every(function (c) { return !isMediaRef(c); });
          var allMedia = arr.every(isMediaRef);
          if (allText) return MOVE_TEXT_CATS.slice();
          if (allMedia) return ['表情包', '图片'];
        }
        return [cat];
      }
      function openMove(picked, done, opts) {
        opts = opts || {};
        var copyMode = !!opts.copy;
        var src = XZ.groupById(st.gid);
        var fromCat = src ? src.category : '主字卡';
        var cats = moveCatsFor(fromCat, picked);
        var catList = moveCatList(cats);
        var others = XZ.groups().filter(function (x) {
          return x.id !== st.gid && cats[x.category];
        });
        var strayFix = (isPic(fromCat) || fromCat === '语音') &&
          picked.length > 0 && picked.every(function (c) { return !isMediaRef(c); });
        var textFree = MOVE_TEXT_CATS.indexOf(fromCat) >= 0 || strayFix;
        var note = '<p class="hint">' + (!catList.length
          ? '这批卡混着文字和字节，不能一起搬；先分开再搬。'
          : textFree
            ? (strayFix
              ? '这些是文字，可以放到任意字类组（主字卡／颜文字／emoji／拍一拍）。'
              : '文字卡可以在主字卡／颜文字／emoji／拍一拍之间自由' + (copyMode ? '复制' : '搬动') + '。' +
                (copyMode ? '复制过去这边不动。' : ''))
            : isPic(fromCat)
              ? '表情包与图片可以互搬；语音只进语音组。' + (copyMode ? '复制过去这边不动。' : '')
              : '语音只进语音组。' + (copyMode ? '复制过去这边不动。' : '')) + '</p>';
        /* 组多时给一把搜的筛子：一堵墙的名单逐行读小字太苦（言字卡「放入分组」同一课） */
        var many = others.length > 6;
        var actLabel = copyMode ? '复制过去' : '移过去';
        var activeCat = 'all';
        var catCount = {};
        others.forEach(function (x) { catCount[x.category] = (catCount[x.category] || 0) + 1; });
        var newCat = cats[fromCat] ? fromCat : (catList[0] || fromCat);
        function rowHtml(x) {
          return '<div class="row"><span class="k">' + XZ.esc(x.name) +
            '<small>' + XZ.esc(x.category) + ' · ' + (x.cards || []).length + ' 张</small></span>' +
            '<button class="pbtn ghost" type="button" data-mv="' + XZ.esc(x.id) + '">' + actLabel + '</button></div>';
        }
        function catsHtml() {
          if (catList.length <= 1) return '';
          return '<div class="mv-cats" id="mvCats" role="group" aria-label="目标分类">' +
            '<button type="button" data-mvcat="all" aria-pressed="' + (activeCat === 'all') + '"' + (activeCat === 'all' ? ' class="on"' : '') + '>全部<i>' + others.length + '</i></button>' +
            catList.map(function (k) {
              return '<button type="button" data-mvcat="' + XZ.esc(k) + '" aria-pressed="' + (activeCat === k) + '"' + (activeCat === k ? ' class="on"' : '') + '>' +
                XZ.esc(k) + '<i>' + (catCount[k] || 0) + '</i></button>';
            }).join('') + '</div>';
        }
        function listHtml(q) {
          if (!catList.length) return '';
          var ql = String(q || '').toLowerCase();
          var hits = others.filter(function (x) {
            if (activeCat !== 'all' && x.category !== activeCat) return false;
            if (ql && String(x.name || '').toLowerCase().indexOf(ql) < 0) return false;
            return true;
          });
          if (hits.length) return hits.map(rowHtml).join('');
          return '<p class="hint">' + (ql
            ? '没有名字对得上的组。'
            : (activeCat === 'all' ? '还没有别的可搬分组，可以在下面新建一组。'
              : '「' + XZ.esc(activeCat) + '」下还没有别的分组，可以在下面新建一组。')) + '</p>';
        }
        var newBox = !catList.length ? '' : '<div class="mv-new" id="mvNew">' +
          '<div class="mv-new-hd">没有合适的组？新建一组再' + (copyMode ? '复制' : '搬') + '过去</div>' +
          '<div class="field"><span>新组分类</span><div class="lib-catpick mv-new-cats" id="mvNewCat">' +
          catList.map(function (k) {
            return '<button type="button" data-mvnewcat="' + XZ.esc(k) + '" aria-pressed="' + (k === newCat) + '"' + (k === newCat ? ' class="on"' : '') + '>' + XZ.esc(k) + '</button>';
          }).join('') + '</div></div>' +
          '<div class="mv-new-row">' +
          '<input class="input" id="mvNewName" maxlength="24" placeholder="组名，比如：晚安" aria-label="新组名" autocomplete="off">' +
          '<button class="pbtn" type="button" id="mvNewGo">建好并' + (copyMode ? '复制' : '搬') + '过去</button></div></div>';
        XZ.sheet(copyMode ? '复制到哪一组' : '移到哪一组',
          (many
            ? '<div class="field"><span>搜组名</span><input class="input" type="search" id="mvFind" placeholder="比如：晚安" autocomplete="off"></div>'
            : '') +
          note +
          '<div id="mvWrap">' + catsHtml() + '<div id="mvList">' + listHtml('') + '</div></div>' +
          newBox,
          function (bd) {
            var find = bd.querySelector('#mvFind');
            function paintTargets() {
              var wrap = bd.querySelector('#mvWrap');
              if (!wrap) return;
              wrap.innerHTML = catsHtml() + '<div id="mvList">' + listHtml(find ? find.value : '') + '</div>';
            }
            function moveTo(to) {
              /* 再核一道类：清单是按组渲染的，目标组半路改了类也不许搬错。 */
              if (!to || !moveCatsFor(fromCat, picked)[to.category]) {
                XZ.toast('只能' + (copyMode ? '复制' : '搬') + '进可用分类的分组');
                return;
              }
              var srcBefore = src ? cardsSnap(src.id) : null;
              var toBefore = cardsSnap(to.id);
              var have = new Set(to.cards || []);
              var fresh = picked.filter(function (c) { return !have.has(String(c == null ? '' : c)); });
              var n = addCardsJoin(to, picked);
              XZ.closeSheet();
              if (!n) { XZ.toast('那一组里已经有这些了'); return; }
              /* 抽屉里挑过这几张的，引用跟着搬到新组；不然搬完就从抽屉里漏掉了。 */
              if (!copyMode && src && XZ.drawerMoveCardRef) {
                XZ.drawerMoveCardRef(src.id, to.id, fresh);
              }
              if (done) done();
              if (copyMode) {
                undoToast('复制过去 ' + n + ' 张', function () { return restoreCards([toBefore]); });
              } else {
                undoToast('移过去 ' + n + ' 张', function () {
                  var ok = restoreCards([srcBefore, toBefore]);
                  if (ok && src && XZ.drawerMoveCardRef) XZ.drawerMoveCardRef(to.id, src.id, fresh);
                  return ok;
                });
              }
            }
            function createAndMove() {
              var catBox = bd.querySelector('#mvNewCat');
              var onBtn = catBox && catBox.querySelector('button.on');
              var toCat = onBtn ? onBtn.dataset.mvnewcat : newCat;
              if (!moveCatsFor(fromCat, picked)[toCat]) {
                XZ.toast('这一类不能放这些卡');
                return;
              }
              var nameEl = bd.querySelector('#mvNewName');
              var nm = String(nameEl && nameEl.value || '').trim() || '新分组';
              var srcBefore = src ? cardsSnap(src.id) : null;
              var ng = XZ.newGroup({
                name: nm,
                category: toCat,
                scope: src ? scopeOf(src) : st.scope,
                contactId: src && scopeOf(src) === 'own' ? (src.contactId || '') : undefined
              });
              var n = addCardsJoin(ng, picked);
              XZ.closeSheet();
              if (!n) { XZ.delGroup(ng.id); XZ.toast('没有搬成新的卡'); return; }
              if (!copyMode && src && XZ.drawerMoveCardRef) {
                XZ.drawerMoveCardRef(src.id, ng.id, picked);
              }
              if (done) done();
              undoToast((copyMode ? '复制到新组「' : '搬进新组「') + ng.name + '」· ' + n + ' 张', function () {
                if (copyMode) {
                  XZ.delGroup(ng.id);
                  XZ.touch();
                  return true;
                }
                if (!src || !srcBefore) {
                  XZ.delGroup(ng.id);
                  XZ.touch();
                  return true;
                }
                var ok = restoreCards([srcBefore]);
                if (ok) {
                  if (XZ.drawerMoveCardRef) XZ.drawerMoveCardRef(ng.id, src.id, picked);
                  XZ.delGroup(ng.id);
                  XZ.touch();
                }
                return ok;
              });
            }
            bd.addEventListener('click', function (e) {
              var cb = e.target.closest ? e.target.closest('[data-mvcat]') : null;
              if (cb) {
                activeCat = cb.dataset.mvcat || 'all';
                paintTargets();
                /* 胶囊重画后把焦点还给新选中的那枚（键盘/读屏不丢位置） */
                var freshChip = bd.querySelector('#mvCats [data-mvcat="' + activeCat + '"]');
                if (freshChip) { try { freshChip.focus({ preventScroll: true }); } catch (err) {} }
                return;
              }
              var nb = e.target.closest ? e.target.closest('[data-mvnewcat]') : null;
              if (nb) {
                var box = bd.querySelector('#mvNewCat');
                if (box) box.querySelectorAll('button').forEach(function (x) {
                  x.classList.remove('on');
                  x.setAttribute('aria-pressed', 'false');
                });
                nb.classList.add('on');
                nb.setAttribute('aria-pressed', 'true');
                return;
              }
              var b = e.target.closest ? e.target.closest('[data-mv]') : null;
              if (b) moveTo(XZ.groupById(b.dataset.mv));
            });
            var goBtn = bd.querySelector('#mvNewGo');
            if (goBtn) goBtn.addEventListener('click', createAndMove);
            var nmEl = bd.querySelector('#mvNewName');
            if (nmEl) nmEl.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); createAndMove(); }
            });
            if (find) find.addEventListener('input', paintTargets);
          });
      }

      function addZoneHtml(g) {
        var cat = g.category;
        if (isPic(cat)) {
          return '<div class="lib-add"><button class="pbtn ghost wide" type="button" id="lgPick">＋ 选图片（可多选）</button></div>';
        }
        if (cat === '语音') {
          return '<div class="lib-add lib-add-audio">' +
            '<button class="pbtn ghost" type="button" id="lgPickAudio">＋ 选音频</button>' +
            '<button class="pbtn ghost" type="button" id="lgRec">● 录一段</button></div>';
        }
        return '<div class="lib-add">' +
          '<input class="input" id="lgAdd" placeholder="写一句…" maxlength="200">' +
          '<button class="pbtn ghost" type="button" id="lgPaste">粘贴</button>' +
          '<button class="pbtn" type="button" id="lgAddBtn">加进去</button>' +
          '<button class="pbtn ghost" type="button" id="lgBulk">批量</button></div>';
      }

      /* ---------- 拍一拍的念法（2026-12-05 用户口径） ----------
         大众／公用／专属这三本书的拍一拍组，念法（标准／原文／加名字／自定义）
         直接在字卡库这一组里设；「我的」那本不住在库里，仍在聊天页面板里设。
         存的是 settings.pokeFmtByGroup[gid]（core 的 pokeFmtBound/pokeFmtBind 一口读写），
         没绑＝跟随全站默认。 */
      var PK_FMT_NAME = XZ.POKE_FMT_NAME;
      function pkFmtStatText(g) {
        var bound = XZ.pokeFmtBound(g ? g.id : '');
        var cfg = XZ.pokeFmtCfg(g ? g.id : '');
        return bound
          ? '这一组单独用「' + PK_FMT_NAME[bound] + '」'
          : '跟着全站默认「' + PK_FMT_NAME[cfg.fmt] + '」';
      }
      function pkFmtRowHtml(g, idp) {
        var bound = XZ.pokeFmtBound(g.id);
        var cfg = XZ.pokeFmtCfg(g.id);
        return '<div class="lib-pkfmt" id="' + idp + '">' +
          '<div class="lib-pkfmt-hd"><span class="k">拍一拍的念法</span>' +
          '<span class="lib-pkfmt-st">' + XZ.esc(pkFmtStatText(g)) + '</span></div>' +
          '<div class="seg lib-pkfmt-seg">' +
          '<button type="button" data-pkfmt=""' + (bound ? '' : ' class="on"') + '>跟随默认</button>' +
          XZ.POKE_FMTS.map(function (k) {
            return '<button type="button" data-pkfmt="' + k + '"' + (k === bound ? ' class="on"' : '') + '>' +
              PK_FMT_NAME[k] + '</button>';
          }).join('') + '</div>' +
          '<div class="lib-pkfmt-tpl"' + (cfg.fmt === 'tpl' ? '' : ' hidden') + '>' +
          '<input class="input" type="text" maxlength="120" autocomplete="off" placeholder="' +
          XZ.esc(XZ.POKE_TPL_DEF) + '" value="' + XZ.esc(cfg.tpl || '') + '">' +
          '<span>模板全站共用：{我} 我的称呼 · {TA} 对方 · {拍} 谁拍的 · {被拍} 被拍的人 · {动作} 卡上动作（「你」会换成对方）</span>' +
          '</div></div>';
      }
      /* 就地刷新（sheet 不重开）：亮起哪一格、状态句、模板框的显隐与内容。 */
      function pkFmtRefresh(scopeEl, g) {
        if (!scopeEl || !g) return;
        var bound = XZ.pokeFmtBound(g.id);
        scopeEl.querySelectorAll('.lib-pkfmt-seg [data-pkfmt]').forEach(function (b) {
          b.classList.toggle('on', (b.dataset.pkfmt || '') === bound);
        });
        var stEl = scopeEl.querySelector('.lib-pkfmt-st');
        if (stEl) stEl.textContent = pkFmtStatText(g);
        var cfg = XZ.pokeFmtCfg(g.id);
        var tpl = scopeEl.querySelector('.lib-pkfmt-tpl');
        if (tpl) tpl.hidden = cfg.fmt !== 'tpl';
        var inp = tpl && tpl.querySelector('input');
        if (inp) inp.value = cfg.tpl || '';
      }
      function pkFmtWire(scopeEl, g, after) {
        if (!scopeEl || !g) return;
        scopeEl.querySelectorAll('.lib-pkfmt-seg [data-pkfmt]').forEach(function (b) {
          b.addEventListener('click', function () {
            var fmt = b.dataset.pkfmt || '';
            if (!fmt) XZ.pokeFmtUnbind(g.id);
            else XZ.pokeFmtBind(g.id, fmt);
            XZ.toast(fmt ? ('这一组以后按「' + PK_FMT_NAME[fmt] + '」念') : '这一组跟着全站默认');
            if (after) after();
          });
        });
        var inp = scopeEl.querySelector('.lib-pkfmt-tpl input');
        if (inp) inp.addEventListener('change', function () {
          /* 只写模板，不动全站默认那一档（pokeFmtSet 的第一参给 null 就跳过 fmt）。 */
          XZ.pokeFmtSet(null, inp.value);
          if (after) after();
        });
      }

      function paintGroup() {
        var g = XZ.groupById(st.gid);
        if (!g) { st.gid = null; paintList(); return; }

        /* 归属念**这本册子真绑的那一位/那个群**（2026-11-28 绑群配套）——
           别拿此刻开着的会话冒充（列表里混着各位的专属，标签跟着会话走会念错人）。
           没绑（或绑的人已删）＝当场明说，别装作还归谁（2026-12-01）。 */
        var who = scopeOf(g) === 'own'
          ? (ownerNameOf(g.contactId) ? '@' + ownerNameOf(g.contactId) : '未绑定（谁也抽不到）')
          : '所有人';
        var cat = g.category;
        calcDup(g);   /* 每次进组重算查重账，卡增删后不失效 */
        /* 组内搜索常驻、多选与查重的操作条只在对应态出现——三个按钮同一行，
           全是 data-lg-act 委托，局部重绘后不用重新绑。 */
        var offBanner = g.off
          ? '<div class="lib-offbanner" id="libOffBanner">' +
            '<span>这一组已停用，TA 现在抽不到组里的卡（单卡开着的也先算停用）</span>' +
            '<button type="button" id="lgRestoreGroup">恢复这一组</button></div>'
          : '';
        var barHtml = lg.select
          ? '<div class="lib-batchbar">' +
            '<div class="lib-batchinfo"><b>已选 <span id="lgSelCount">0</span> 张</b><span>轻点卡片勾选</span></div>' +
            '<div class="lib-batchact">' +
            '<button type="button" class="lib-batchlink" data-lg-act="selall">全选</button>' +
            '<button type="button" class="lib-batchdone on" data-lg-act="multi">完成</button>' +
            '</div></div>'
          : '<div class="lib-lgbar">' +
            '<div class="lib-lgfind">' +
            '<input class="input" type="search" id="lgFind" placeholder="只在这一组里找" aria-label="组内搜索" value="' + XZ.esc(lg.q) + '" autocomplete="off">' +
            '<button type="button" id="lgFindClear" aria-label="清空组内搜索"' + (lg.q ? '' : ' hidden') + '>' + XZ.icon.close + '</button>' +
            '</div>' +
            '<div class="lib-lgacts">' +
            '<button type="button" data-lg-act="multi">多选</button>' +
            '<button type="button" data-lg-act="dup"' + (lg.dupOnly ? ' class="on"' : '') + '>' + (lg.dupOnly ? '退出' : '查重') + '</button>' +
            '<button type="button" data-lg-act="offonly"' + (lg.offOnly ? ' class="on"' : '') + '>' + (lg.offOnly ? '看全部' : '只看停用') + '</button>' +
            '<button type="button" data-lg-act="sort"' + (lg.sort ? ' class="on"' : '') + '>' + (lg.sort ? '完成' : '排序') + '</button>' +
            (lg.dupOnly && lg.dupN ? '<button type="button" data-lg-act="mergdup">并掉 ' + lg.dupN + ' 张</button>' : '') +
            '</div></div>';
        var tipsHtml = lg.select ? '' :
          (lg.sort
            ? '<div class="lib-tips" aria-hidden="true">' +
              '<span>排序中：点卡片右侧 ▲▼ 上移下移，或按住右上角把手拖动</span>' +
              '<span>排好点上方「完成」退出排序</span>' +
              '</div>'
            : '<div class="lib-tips" aria-hidden="true">' +
              '<span>点卡片：改字 · 移出 · 复制 · 停用</span>' +
              '<span>长按卡片：直接进入批量多选</span>' +
              '</div>');
        var dockHtml = lg.select
          ? '<div class="lib-lgacts lib-batchdock" id="lgBatchDock">' +
            '<button type="button" data-lg-act="selall"><span class="lib-dock-ic"></span>全选</button>' +
            '<button type="button" data-lg-act="cardoff"><span class="lib-dock-ic"></span>停用</button>' +
            '<button type="button" data-lg-act="cardon"><span class="lib-dock-ic"></span>恢复</button>' +
            '<button type="button" data-lg-act="move"><span class="lib-dock-ic"></span>移出</button>' +
            '<button type="button" data-lg-act="copy"><span class="lib-dock-ic"></span>复制</button>' +
            '<button type="button" data-lg-act="del" class="danger"><span class="lib-dock-ic"></span>删除</button>' +
            '</div>'
          : '';
        /* 当前抽屉只装了这组一部分时的横幅：默认只看抽屉里那几张，可一键看整组。 */
        var dselG = scopeOf(g) === st.scope ? drawerSel(st.scope) : null;
        var dwPart = !!(dselG && dselG.scoped && !dselG.groups[g.id] && dselG.byG[g.id]);
        /* 从整本／三本搜索点进某个不在当前抽屉里的卡：自动摊开整组，目标卡不被抽屉藏掉。 */
        if (st.focus != null && dwPart && !lg.dwAll) {
          var fCard = (g.cards || [])[st.focus];
          if (fCard !== undefined && !dwCardOk(dselG, g, fCard)) lg.dwAll = true;
        }
        var dwBar = dwPart
          ? '<div class="lib-dwonly" id="libDwOnly">当前抽屉只装了这组里的 ' + dwCount(dselG, g) + ' / ' +
            (g.cards || []).length + ' 张' +
            '<button type="button" id="lgDwAll">' + (lg.dwAll ? '只看抽屉里的' : '看整组') + '</button></div>'
          : '';

        bodyEl.innerHTML =
          '<button class="lib-crumb" type="button" id="lgBack">‹ ' +
          scopeLabel(st.scope) + '</button>' +
          '<input class="lib-name" id="lgName" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="组名">' +
          '<div class="lib-gmeta">' +
          '<span>' + XZ.esc(cat) + ' · ' + (g.cards || []).length + ' 张 · ' + XZ.esc(who) + '</span>' +
          (g.ask ? '<span>· 可问</span>' : '') +
          (g.off ? '<span>· 已停用</span>' : '') +
          '<span class="sp"></span>' +
          '<button class="set" type="button" id="lgSet">设置</button>' +
          '</div>' +
          (cat === '拍一拍' ? pkFmtRowHtml(g, 'lgPkFmt') : '') +
          offBanner +
          barHtml +
          dwBar +
          '<div class="lib-cards' + (lg.sort ? ' sorting' : '') + (lg.select ? ' selecting' : '') + '" data-cat="' + XZ.esc(cat) + '">' +
          cardsStamp(g) + cardListHtml(g) + '</div>' +
          tipsHtml +
          (lg.select ? '' : addZoneHtml(g)) +
          dockHtml;

        fillMedia();
        updateLgBar(g);
        /* 拍一拍组：念法四档＋模板就地设；改完重画（toast 仍留在屏上）。 */
        if (cat === '拍一拍') pkFmtWire(bodyEl, g, paint);
        bodyEl.querySelector('#lgBack').addEventListener('click', function () { st.gid = null; paint(); });
        var dwAllBtn = bodyEl.querySelector('#lgDwAll');
        if (dwAllBtn) dwAllBtn.addEventListener('click', function () { lg.dwAll = !lg.dwAll; paint(); });
        var nameEl = bodyEl.querySelector('#lgName');
        nameEl.addEventListener('change', function () {
          XZ.setGroup(g.id, { name: nameEl.value });
          nameEl.value = XZ.groupById(g.id).name;
        });
        nameEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); nameEl.blur(); }
        });
        bodyEl.querySelector('#lgSet').addEventListener('click', function () { openGroupSet(g); });
        var restoreGrp = bodyEl.querySelector('#lgRestoreGroup');
        if (restoreGrp) restoreGrp.addEventListener('click', function () {
          XZ.setGroup(g.id, { off: false });
          XZ.toast('这一组已恢复');
          paint();
        });

        /* 卡片的点击统一走 bodyEl 那一条委托（见 mount 顶部）：以前这里又给每张卡
           直接绑一次，委托里多选 toggle 完，直接绑的 openCard 又跟着弹出来，点在
           选中态上会莫名打开「这一句」。局部重绘 renderCards 后也不必再补绑。 */
        if (st.focus != null) {
          var focusIdx = st.focus;
          st.focus = null;
          requestAnimationFrame(function () {
            var hit = bodyEl.querySelector('[data-i="' + focusIdx + '"], [data-play="' + focusIdx + '"]');
            if (!hit) return;
            hit.classList.add('lib-flash');
            try { hit.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
            catch (e) { try { hit.scrollIntoView({ block: 'center' }); } catch (e2) {} }
            setTimeout(function () { hit.classList.remove('lib-flash'); }, 2200);
          });
        }

        var pickBtn = bodyEl.querySelector('#lgPick');
        if (pickBtn) pickBtn.addEventListener('click', function () { pickPictures(g); });
        var recBtn = bodyEl.querySelector('#lgRec');
        if (recBtn) recBtn.addEventListener('click', function () { toggleRec(g, recBtn); });
        var pickAudioBtn = bodyEl.querySelector('#lgPickAudio');
        if (pickAudioBtn) pickAudioBtn.addEventListener('click', function () { pickAudioFiles(g); });

        var addEl = bodyEl.querySelector('#lgAdd');
        if (addEl) {
          function addOne() {
            var t = addEl.value.trim();
            if (!t) return;
            var n = addCardsJoin(g, [t]);
            /* 每加一句 paint() 会把 bodyEl 整个重画（#lgAdd 是的新节点）——
               焦点跟着搬过去，才能一句接一句写；重画后输入框不会自己回到手上。
               重复句不清空：留住原句（并全选）让人就地改，别把打好的字吃掉了。 */
            var next = bodyEl.querySelector('#lgAdd') || addEl;
            if (!n) {
              XZ.toast('这一组里已经有这一句了');
              try { next.focus({ preventScroll: true }); next.select(); } catch (e) {}
              return;
            }
            next.value = '';
            try { next.focus({ preventScroll: true }); } catch (e) {}
          }
          bodyEl.querySelector('#lgAddBtn').addEventListener('click', addOne);
          addEl.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addOne(); }
          });
          /* 往单行框里贴一整段（两行以上）＝用户要的「一行一个字卡」：
             别让浏览器把换行压成空格，直接摊到批量面板里去，落几个字都看得见。 */
          addEl.addEventListener('paste', function (e) {
            var t = e.clipboardData && e.clipboardData.getData('text');
            if (!t) return;
            var lines = String(t).split(/\r?\n/).filter(function (x) { return x.trim(); });
            if (lines.length < 2) return;
            e.preventDefault();
            openBulk(g, t);
          });
          /* 粘贴钮（2026-12-02）：APK 的长按选词条在部分 ROM 上起不来
             （用户：荣耀 X50「增加字卡时，无法复制粘贴，单独打字可以」），
             这里给一条不依赖系统菜单的路：原生剪贴板 → 落进框里。
             多行与直接粘贴同一口径——摊到批量面板，一行一句。 */
          var pasteBtn = bodyEl.querySelector('#lgPaste');
          if (pasteBtn) pasteBtn.addEventListener('click', function () {
            XZ.clipboardText().then(function (t) {
              var txt = String(t == null ? '' : t);
              if (!txt.trim()) { XZ.toast('剪贴板里没有文字'); return; }
              var lines = txt.split(/\r?\n/).filter(function (x) { return x.trim(); });
              if (lines.length > 1) { openBulk(g, txt); return; }
              var el = bodyEl.querySelector('#lgAdd');
              if (!el) return;
              if (!XZ.pasteInto(el, txt.trim())) XZ.toast('这一句贴不进去');
            }, function (err) {
              XZ.toast((err && err.message) || '读不到剪贴板，长按输入框试试');
            });
          });
        }
        var bulkBtn = bodyEl.querySelector('#lgBulk');
        if (bulkBtn) bulkBtn.addEventListener('click', function () { openBulk(g); });
      }

      /* ---------- 图与音：选进来、放出来、删掉 ---------- */
      /* 图片/表情包可一次挑多张（2026-12-01）：与周边上架同一把 pickImages，
         逐张读进来后一次落库；一张都不新（都在这组里）就说一句，别静默。
         ⚠ 第三参 { anim: true }（2026-12-06）：GIF/APNG/动画 WebP 原样留字节——
         走 canvas 压缩会把动图压成第一帧，用户报「表情包不支持动图」就是这条。 */
      function pickPictures(g) {
        var many = XZ.media.pickImages || XZ.media.pickImage;
        var isMany = !!XZ.media.pickImages;
        many.call(XZ.media, function (r) {
          var list = Array.isArray(r) ? r : [r];
          var jobs = list.map(function (x) {
            return x && x.inline ? XZ.io.putMedia(x.inline) : Promise.resolve(XZ.IDB_PREFIX + (x && x.key));
          });
          Promise.all(jobs).then(function (refs) {
            var n = addCardsJoin(g, refs);
            if (!n) XZ.toast(isMany && list.length > 1 ? '这几张都在这组里了' : '这张已经在这一组里了');
            else if (isMany && list.length > 1) XZ.toast('加了 ' + n + ' 张');
          }).catch(function () {
            XZ.toast('这几张没存下来，换一张试试');
          });
        }, function () {
          XZ.toast('这张图读不出来，换一张试试');
        }, { anim: true, srcMenu: true });
      }

      /* 选音频文件进组（2026-12-01）：一段一张卡，名字取文件名、秒数当场记，
         字节已经在 media 那边落好本机钥匙，这里只收钥匙。 */
      function pickAudioFiles(g) {
        XZ.media.pickAudio(function (list, skipped) {
          var refs = [];
          (list || []).forEach(function (x) {
            if (!x || !x.key) return;
            var ref = XZ.IDB_PREFIX + x.key;
            refs.push(ref);
            if (x.dur) XZ.setVoiceDur(ref, x.dur);
            if (x.name) XZ.setVoiceName(ref, x.name);
          });
          var n = refs.length ? addCardsJoin(g, refs) : 0;
          var tail = (skipped && skipped.big ? '，' + skipped.big + ' 段超过 5MB 没收' : '') +
            (skipped && skipped.bad ? '，' + skipped.bad + ' 段不是音频没收' : '') +
            (skipped && skipped.fail ? '，' + skipped.fail + ' 段存不下' : '');
          if (n) XZ.toast('加了 ' + n + ' 段语音' + tail);
          else XZ.toast('没有能用的音频' + tail);
        }, function (err, skipped) {
          var why = (skipped && skipped.big ? '，' + skipped.big + ' 段超过 5MB' : '') +
            (skipped && skipped.bad ? '，' + skipped.bad + ' 段不是音频' : '') +
            (skipped && skipped.fail ? '，' + skipped.fail + ' 段存不下' : '');
          XZ.toast(why ? '没有能用的音频' + why : '这段音频读不出来，换一个文件试试');
        });
      }

      var recOn = false;
      function toggleRec(g, btn) {
        if (!XZ.media.canRecord()) {
          XZ.toast('这一台录不了音（要 https 或 localhost）');
          return;
        }
        if (!recOn) {
          var started = XZ.media.startRecord(function (sec) {
            btn.textContent = '■ 停（' + sec.toFixed(1) + 's）';
          }, function (blob, dur) {
            recOn = false;
            XZ.media.put(XZ.media.keyOf('voice'), blob).then(function (key) {
              addCardsJoin(g, [XZ.IDB_PREFIX + key]);
              /* 真时长落账（2026-11-30）：这条语音进库时就记下秒数，
                 TA 抽到它回话时直接用，列表也能显示，不再现掷假秒数。 */
              XZ.setVoiceDur(key, dur);
            }).catch(function () {
              XZ.toast('这一台存不下语音');
            });
          }, function () {
            recOn = false;
            btn.textContent = '● 录一段';
          });
          recOn = !!started;
        } else {
          XZ.media.stopRecord();
        }
      }

      function mediaRef(g, idx) {
        var ref = (g.cards || [])[idx] || '';
        if (ref.indexOf(XZ.IDB_PREFIX) === 0) return XZ.media.src(ref.slice(XZ.IDB_PREFIX.length));
        return Promise.resolve(/^(data:|https?:)/i.test(ref) ? ref : '');
      }

      function playVoice(g, idx, btn) {
        mediaRef(g, idx).then(function (u) {
          if (!u) return;
          var a = new Audio(u);
          /* 老语音/导入的语音没记时长：元数据一到就回填一次，往后 TA 抽到它
             也用真秒数，不再拿现掷的假秒数糊弄。 */
          var ref = (g.cards || [])[idx];
          a.addEventListener('loadedmetadata', function () {
            if (isFinite(a.duration) && a.duration > 0) XZ.setVoiceDur(ref, a.duration);
          });
          /* 静音模式：语音照放（按钮动效、时长照旧），只是没声；中途切回有声也跟得上。 */
          var un = XZ.sound.guardAudio ? XZ.sound.guardAudio(a) : null;
          a.play().catch(function () { if (un) un(); });
          if (btn) {
            var off = function () { btn.classList.remove('on'); if (un) un(); };
            btn.classList.add('on');
            a.addEventListener('ended', off);
            /* 按钮亮多久按真时长算（+0.4s 收尾），没记过时仍回落到 8s 兜底。 */
            var dur = XZ.voiceDurOf(ref);
            setTimeout(off, dur ? Math.round((dur + 0.4) * 1000) : 8000);
          }
        });
      }

      function openMedia(g, idx) {
        var isVoice = g.category === '语音';
        var ref = (g.cards || [])[idx] || '';
        XZ.sheet(isVoice ? '这一条语音' : '这一张图',
          (isVoice
            ? '<label class="lib-voname"><span>名字</span>' +
              '<input class="input" id="mvName" maxlength="30" placeholder="给这条语音起个名字" value="' +
              XZ.esc(XZ.voiceNameOf(ref)) + '"></label>' +
              '<button class="pbtn wide" type="button" id="mvPlay">听一遍</button>'
            : '<div class="lib-preview"><img id="mvImg" alt=""></div>') +
          '<div class="row"><span class="k">给 TA 用<small id="mvOffHint">' +
          (g.off ? '这一组现在停用着：整组的卡 TA 都抽不到' : '停用后这一张不再被抽到，字节还在库里') +
          '</small></span>' +
          '<button class="pbtn ghost" type="button" id="mvOff">' + (XZ.cardIsOff(g, ref) ? '已停用' : '开着') + '</button></div>' +
          (g.off
            ? '<div class="row lib-grpoffrow"><span class="k">这一组已停用<small>先恢复整组，开着的卡才会被 TA 抽到</small></span>' +
              '<button class="pbtn ghost" type="button" id="mvGrpOn">恢复这一组</button></div>'
            : '') +
          '<div class="row"><span class="k">从这一组里删掉<small>字节也一起清掉，收不回来</small></span>' +
          '<button class="pbtn ghost" type="button" id="mvDel">删除</button></div>',
          function (bd) {
            bd.querySelector('#mvOff').addEventListener('click', function () {
              var btn = this;
              var fresh = XZ.groupById(g.id) || g;
              var now = !XZ.cardIsOff(fresh, ref);
              XZ.setCardOff(g.id, ref, now);
              btn.textContent = now ? '已停用' : '开着';
              fresh = XZ.groupById(g.id) || fresh;
              if (!now && fresh.off) XZ.toast('这一张已打开；这一组还停用着，恢复整组后 TA 才抽得到');
              if (fresh && bodyEl.querySelector('.lib-cards')) renderCards(fresh);
            });
            var mvGrpOn = bd.querySelector('#mvGrpOn');
            if (mvGrpOn) mvGrpOn.addEventListener('click', function () {
              XZ.setGroup(g.id, { off: false });
              XZ.toast('这一组已恢复');
              var row = this.closest('.row');
              if (row) row.remove();
              var hint = bd.querySelector('#mvOffHint');
              if (hint) hint.textContent = '停用后这一张不再被抽到，字节还在库里';
              paint();
            });
            if (isVoice) {
              bd.querySelector('#mvPlay').addEventListener('click', function () { playVoice(g, idx); });
              var nameEl = bd.querySelector('#mvName');
              nameEl.addEventListener('change', function () {
                XZ.setVoiceName(ref, nameEl.value);
                nameEl.value = XZ.voiceNameOf(ref);
              });
              nameEl.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); nameEl.blur(); }
              });
            } else {
              mediaRef(g, idx).then(function (u) { if (u) bd.querySelector('#mvImg').src = u; });
            }
            bd.querySelector('#mvDel').addEventListener('click', function () {
              XZ.confirm({
                title: isVoice ? '删掉这一条语音' : '删掉这一张',
                body: '从这一组里拿掉，本机存的字节也一起清掉。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                var before = cardsSnap(g.id);
                XZ.delCard(g.id, idx);
                XZ.closeSheet();
                undoToast(isVoice ? '删掉了这一条语音' : '删掉了这一张', function () { return restoreCards([before]); });
              });
            });
          });
      }

      /* ---------- 大众/公用组：对某位联系人禁用 ----------
         只影响「被点名的这一位 TA 抽不抽得到」；库里、面板里照旧看得到这组。
         与专属的「绑给谁」是相反的一层：专属是白名单，这里是黑名单。 */
      function openOffForPicker(g) {
        var owners = singlesOf();
        function offNow(id) {
          var cur = XZ.groupById(g.id);
          return !!(cur && Array.isArray(cur.offFor) && cur.offFor.indexOf(id) >= 0);
        }
        function rowsHtml() {
          return owners.map(function (c) {
            var off = offNow(c.id);
            return '<div class="row"><span class="k">' + XZ.esc(c.name || '未命名') +
              (off ? '<small>这一位现在抽不到这组</small>' : '') + '</span>' +
              '<button class="pbtn ghost" type="button" data-of="' + XZ.esc(c.id) + '">' +
              (off ? '✓ 已禁用' : '不让 TA 用') + '</button></div>';
          }).join('');
        }
        XZ.sheet('对谁禁用这一组',
          '<p class="hint">点一位＝这一位用不到「' + XZ.esc(g.name) + '」；再点一下恢复。别的人照旧，库里也照旧看得到这组。</p>' +
          '<div id="ofList">' + rowsHtml() + '</div>' +
          (owners.length ? '' : '<p class="hint">还没有联系人：先到聊天页右上加一位，再来设这里。</p>'),
          function (bd) {
            var box = bd.querySelector('#ofList');
            if (!box) return;
            box.addEventListener('click', function (e) {
              var b = e.target.closest('[data-of]');
              if (!b) return;
              var id = b.dataset.of;
              var now = !offNow(id);
              XZ.setGroupOffFor(g.id, id, now);
              box.innerHTML = rowsHtml();
              XZ.toast(now
                ? '已对 ' + (ownerNameOf(id) || '这一位') + ' 禁用这组'
                : '已恢复：' + (ownerNameOf(id) || '这一位') + ' 又能用到这组');
            });
          });
      }

      /* ---------- 一组的设置：四个开关全在这儿 ---------- */
      function openGroupSet(g) {
        var own = scopeOf(g) === 'own';
        var askRow = g.category === '主字卡'
          ? '<div class="row"><span class="k">当问句用<small>出题时能从这一组取一句当题目</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsAsk">' + (g.ask ? '开着' : '关着') + '</button></div>'
          : '';
        /* 整组换类（2026-12-20，用户：「补全更多自由一点的功能」）：
           文字四类（主字卡／颜文字／emoji／拍一拍）可以整组互改，表情包与图片互通；
           语音只留语音；混着两类卡的组不乱改。 */
        var catChoices = groupCatChoices(g);
        var catRow = catChoices.length > 1
          ? '<div class="field"><span>这一类</span>' +
            '<div class="lib-catpick" id="gsCat">' +
            catChoices.map(function (c) {
              return '<button type="button" data-v="' + XZ.esc(c) + '"' + (g.category === c ? ' class="on"' : '') + '>' + XZ.esc(c) + '</button>';
            }).join('') + '</div>' +
            '<small class="lib-set-hint">改类后这组里的卡跟着按新分类抽取；文字卡可在主字卡 / 颜文字 / emoji / 拍一拍之间互改。</small></div>'
          : '';
        /* 群也能绑专属（2026-11-28，#216 配套）：绑给群的这本＝这个群的私房话，
           群里谁开口都抽得到（groupUsableFor 的群支按落点会话判）；绑给成员的
           照旧只给那一位（#577 收窄不动）。写侧沿用 XZ.contactId()——群聊里
           它就是群 id，core 的读侧认 kind==='group' 的 contactId。 */
        var isGrpChat = XZ.isGroup && XZ.isGroup();
        var curScope = scopeOf(g);
        /* 三本书（2026-12-03）：大众 / 公用 / 专属。大众与公用同权，只是单开一本好区分；
           专属仍要先挑人（没绑＝谁也取不到）。 */
        var scopeDesc = curScope === 'own'
          ? (isGrpChat ? '专属：只给「' + XZ.esc(contactName()) + '」这个群——群里谁开口都抽得到'
                       : '专属：只有 ' + XZ.esc(contactName()) + ' 用得到')
          : (curScope === 'mass'
            ? '大众：每位联系人都用得到，跟公用一样，只是单开一本好区分'
            : '公用：每位联系人都用得到');
        var scopeRow = '<div class="field"><span>这本书</span>' +
          '<small class="lib-set-hint">' + scopeDesc + '</small>' +
          '<div class="seg" id="gsScopeSeg">' +
          ['mass', 'public', 'own'].map(function (s) {
            return '<button type="button" data-v="' + s + '"' + (curScope === s ? ' class="on"' : '') + '>' + scopeShort(s) + '</button>';
          }).join('') +
          '</div></div>';
        /* 大众/公用组可以单独对某位联系人关掉：被点名的这一位抽不到，别人照旧。 */
        var offFor = Array.isArray(g.offFor) ? g.offFor : [];
        var banNames = offFor.map(function (id) { return ownerNameOf(id); })
          .filter(Boolean).slice(0, 2).join('、');
        var banRow = own ? '' :
          '<div class="row"><span class="k">对某位联系人禁用<small>' +
            (offFor.length
              ? '已对 ' + XZ.esc(banNames || (offFor.length + ' 位')) +
                (offFor.length > 2 ? ' 等 ' + offFor.length + ' 位' : '') + ' 关掉这一组；别的人照旧'
              : '这一组现在每位联系人都用得到；点进去可以单独关掉某一位') +
            '</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsOffFor">' +
            (offFor.length ? '已禁 ' + offFor.length + ' 人' : '挑人') + '</button></div>';
        /* 绑给谁（2026-12-01）：专属组要能看、能换主人。没绑的当场说明后果。 */
        var bindRow = own
          ? '<div class="row"><span class="k">绑给谁<small>' +
            (ownerNameOf(g.contactId)
              ? '这组专属现在归 ' + XZ.esc(ownerNameOf(g.contactId)) + ' 用'
              : '还没绑：现在哪位 TA 都取不到这组') + '</small></span>' +
            '<button class="pbtn ghost" type="button" id="gsBind">' + (g.contactId ? '换人' : '去绑定') + '</button></div>'
          : '';
        /* 主题册与私密册（2026-11-30）：以前只能靠导入带标记的包才有，
           现在页面里也能设。选「秘密」时 core.setGroup 会强制 private；
           关掉私密册时若还是秘密主题会退回普通，别留「秘密却公开抽」的怪档。 */
        var themeOpts = [['', '普通'], ['unsaid', '没说出口'], ['wished', '想收到'], ['secret', '秘密']];
        var themeRow = '<div class="row"><span class="k">主题册<small>给这一组做个记号，导出时会带着走</small></span>' +
          '<select class="input lib-set-sel" id="gsTheme">' +
          themeOpts.map(function (o) {
            return '<option value="' + o[0] + '"' + ((g.theme || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
          }).join('') + '</select></div>' +
          '<div class="row"><span class="k">私密册<small>只按组抽，不进 TA 的通用池</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsPrivate">' + (g.private ? '开着' : '关着') + '</button></div>';
        var pinRow = '<div class="row"><span class="k">置顶<small>排在本书分组最前面（只在这台机器上记）</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsPin">' + (libPins[g.id] ? '已置顶' : '置顶') + '</button></div>';
        /* 拍一拍的念法也放在这一层：长按分组 → 设置 就能改，跟组详情里那一排同一口。 */
        var pkFmtRow = g.category === '拍一拍' ? pkFmtRowHtml(g, 'gsPkFmt') : '';
        XZ.sheet('这一组的设置',
          askRow + catRow +
          '<div class="row"><span class="k">这组给 TA 用<small>停用后这一组不再被抽到，句子还在</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsOff">' + (g.off ? '已停用' : '开着') + '</button></div>' +
          (own ? bindRow : '') + scopeRow + banRow + pkFmtRow + themeRow + pinRow +
          '<div class="row"><span class="k">批量粘贴<small>一行一句，一次加一批</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsBulk">贴一段</button></div>' +
          '<div class="row"><span class="k">删掉这一组<small>连同里面的句子一起没了</small></span>' +
          '<button class="pbtn ghost" type="button" id="gsDel">删除</button></div>',
          function (bd) {
            var askBtn = bd.querySelector('#gsAsk');
            if (askBtn) askBtn.addEventListener('click', function () {
              var now = !XZ.groupById(g.id).ask;
              XZ.setGroup(g.id, { ask: now });
              this.textContent = now ? '开着' : '关着';
              XZ.toast(now ? '这一组可以当问句用' : '这一组不再当问句用');
              paint();
            });
            var catSeg = bd.querySelector('#gsCat');
            if (catSeg) catSeg.querySelectorAll('[data-v]').forEach(function (b) {
              b.addEventListener('click', function () {
                var to = b.dataset.v;
                var cur = XZ.groupById(g.id);
                if (!cur || cur.category === to) return;
                if (groupCatChoices(cur).indexOf(to) < 0) {
                  XZ.toast('这一组不能改成「' + to + '」类');
                  return;
                }
                XZ.setGroup(g.id, { category: to });
                st.cat = to;
                XZ.toast('已改成「' + to + '」类');
                paint();
                var fresh = XZ.groupById(g.id);
                if (fresh) openGroupSet(fresh);
              });
            });
            bd.querySelector('#gsOff').addEventListener('click', function () {
              var now = !XZ.groupById(g.id).off;
              XZ.setGroup(g.id, { off: now });
              this.textContent = now ? '已停用' : '开着';
              XZ.toast(now ? '这一组已停用' : '这一组已恢复');
              paint();
            });
            var pinBtn = bd.querySelector('#gsPin');
            if (pinBtn) pinBtn.addEventListener('click', function () {
              var on = !libPins[g.id];
              if (on) libPins[g.id] = 1; else delete libPins[g.id];
              libWritePins();
              pinBtn.textContent = on ? '已置顶' : '置顶';
              XZ.toast(on ? '已置顶' : '已取消置顶');
            });
            if (g.category === '拍一拍') pkFmtWire(bd, g, function () { pkFmtRefresh(bd, g); });
            bd.querySelector('#gsTheme').addEventListener('change', function () {
              XZ.setGroup(g.id, { theme: this.value });
              /* 选「秘密」会把 private 一起点上（core 里强制），按钮文案跟上 */
              var pv = bd.querySelector('#gsPrivate');
              if (pv) pv.textContent = XZ.groupById(g.id).private ? '开着' : '关着';
            });
            bd.querySelector('#gsPrivate').addEventListener('click', function () {
              var now = !XZ.groupById(g.id).private;
              XZ.setGroup(g.id, { private: now });
              this.textContent = now ? '开着' : '关着';
              /* 关掉私密册时若主题还是「秘密」，core 会退回普通，下拉跟着回 */
              var th = bd.querySelector('#gsTheme');
              if (th) th.value = XZ.groupById(g.id).theme || '';
            });
            var scopeSeg = bd.querySelector('#gsScopeSeg');
            if (scopeSeg) scopeSeg.querySelectorAll('[data-v]').forEach(function (b) {
              b.addEventListener('click', function () {
                var to = b.dataset.v;
                var cur = XZ.groupById(g.id);
                if (!cur || scopeOf(cur) === to) return;
                XZ.closeSheet();
                if (to === 'own') {
                  /* 改专属不再悄悄绑给「此刻开着的会话」：先挑人，挑完才落账。
                     「未绑定」那行不给——专程来改专属的没有解绑可言。 */
                  openBindPicker('', { noFree: true, title: '这组专属给谁' }, function (id) {
                    if (!id) return;
                    XZ.setGroup(g.id, { scope: 'own', contactId: id });
                    st.scope = 'own';
                    paint();
                    XZ.toast('已绑给 ' + (ownerNameOf(id) || '未命名'));
                  });
                  return;
                }
                XZ.setGroup(g.id, { scope: to });
                st.scope = to;
                paint();
                XZ.toast('已改成' + scopeLabel(to) + (to === 'mass' ? '：跟公用一样谁都用得到' : ''));
              });
            });
            var offForBtn = bd.querySelector('#gsOffFor');
            if (offForBtn) offForBtn.addEventListener('click', function () {
              XZ.closeSheet();
              openOffForPicker(g);
            });
            var bindBtn = bd.querySelector('#gsBind');
            if (bindBtn) bindBtn.addEventListener('click', function () {
              openBindPicker(g.contactId, { group: g, batch: true }, function (id, also, rest) {
                var n = 0;
                if (id && also) {
                  rest.forEach(function (x) { XZ.setGroup(x.id, { contactId: id }); n++; });
                }
                XZ.setGroup(g.id, { contactId: id });
                var nm = ownerNameOf(id);
                XZ.toast(id
                  ? '已绑定：' + nm + (n ? '（连同另外 ' + n + ' 组一起给了 TA）' : '')
                  : '已解绑 · TA 用不到这组字卡');
                /* 挑人弹层会把本面板关掉（XZ.sheet 单层）——带着新归属重开，
                   「绑给谁」那一行当场念对，不用退出去再进来。 */
                var fresh = XZ.groupById(g.id);
                if (fresh) openGroupSet(fresh);
              });
            });
            bd.querySelector('#gsBulk').addEventListener('click', function () {
              XZ.closeSheet();
              openBulk(g);
            });
            bd.querySelector('#gsDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一组',
                body: '「' + XZ.groupById(g.id).name + '」这一组，里面的句子一起没了。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                deleteGroupUndo(g, function () {
                  XZ.closeSheet();
                  st.gid = null;
                  paint();
                });
              });
            });
          });
      }

      /* ---------- 单卡右侧的「编辑／删除」钮（2026-12-30） ----------
         按钮在组内卡片右上/右侧，点编辑＝开这一张的改字／看图／改名层，
         点删除＝先确认再删（带 6.5 秒撤销）。图／语音这类带字节的卡按 ref 走
         openMedia（重命名／看图／删除都在那里），文字类三组走 openCard。 */
      function onCardAct(act, idx) {
        var g = XZ.groupById(st.gid);
        if (!g || !isFinite(idx) || idx < 0) return;
        var card = (g.cards || [])[idx];
        if (card === undefined) return;
        var cat = g.category;
        var media = (isPic(cat) || cat === '语音') && isMediaRef(card);
        if (act === 'edit') {
          if (media) openMedia(g, idx);
          else openCard(g, idx);
          return;
        }
        if (act !== 'del') return;
        var isVoice = cat === '语音' && media;
        var isImg = (isPic(cat) && media) || cat === 'emoji';
        XZ.confirm({
          title: isVoice ? '删掉这一条语音' : (isImg ? '删掉这一张' : '删掉这一句'),
          body: media ? '从这一组里拿掉，本机存的字节也一起清掉。' : '这一句会从这一组里没了，收不回来。',
          okText: '删掉', danger: true
        }).then(function (yes) {
          if (!yes) return;
          var cur = XZ.groupById(st.gid);
          if (!cur) return;
          var at = idx;
          if ((cur.cards || [])[at] !== card) at = (cur.cards || []).indexOf(card);
          if (at < 0) return;
          var before = cardsSnap(cur.id);
          XZ.delCard(cur.id, at);
          undoToast(isVoice ? '删掉了这一条语音' : (isImg ? '删掉了这一张' : '删掉了这一句'), function () {
            return restoreCards([before]);
          });
        });
      }

      /* ---------- 点一句：改它、复制它、搬去别组，或者删它 ---------- */
      function openCard(g, idx) {
        var old = (g.cards || [])[idx] || '';
        XZ.sheet('这一句',
          '<label class="field"><span>改这一句</span>' +
          '<textarea class="input lib-paste one" id="edText" maxlength="200">' + XZ.esc(old) + '</textarea></label>' +
          '<button class="pbtn wide" type="button" id="edOk">存下</button>' +
          '<div class="row"><span class="k">复制这一句<small>抄到剪贴板，别处可以直接贴</small></span>' +
          '<button class="pbtn ghost" type="button" id="edCopy">复制</button></div>' +
          '<div class="row"><span class="k">移到别组 / 换分类<small>' +
          (MOVE_TEXT_CATS.indexOf(g.category) >= 0
            ? '这一句搬过去，这边就没了；主字卡 / 颜文字 / emoji / 拍一拍之间可以互搬，也能就地新建目标组'
            : isPic(g.category)
              ? '这一句搬过去，这边就没了；表情包与图片可以互搬'
              : '这一句搬过去，这边就没了；语音只进语音组') +
          '</small></span>' +
          '<button class="pbtn ghost" type="button" id="edMove">移出</button></div>' +
          '<div class="row"><span class="k">复制到别组<small>' +
          (MOVE_TEXT_CATS.indexOf(g.category) >= 0
            ? '这边留着，另一组也多一份；主字卡 / 颜文字 / emoji / 拍一拍之间也可以跨分类复制'
            : isPic(g.category)
              ? '这边留着，另一组也多一份；表情包与图片可以互拷'
              : '这边留着，另一组也多一份；语音只进语音组') +
          '</small></span>' +
          '<button class="pbtn ghost" type="button" id="edCopyTo">复制</button></div>' +
          '<div class="row"><span class="k">给 TA 用<small id="edOffHint">' +
          (g.off ? '这一组现在停用着：整组的卡 TA 都抽不到' : '停用后这一张不再被抽到，字还在库里') +
          '</small></span>' +
          '<button class="pbtn ghost" type="button" id="edOff">' + (XZ.cardIsOff(g, old) ? '已停用' : '开着') + '</button></div>' +
          (g.off
            ? '<div class="row lib-grpoffrow"><span class="k">这一组已停用<small>先恢复整组，开着的卡才会被 TA 抽到</small></span>' +
              '<button class="pbtn ghost" type="button" id="edGrpOn">恢复这一组</button></div>'
            : '') +
          '<div class="row"><span class="k">删掉这一句<small>收不回来</small></span>' +
          '<button class="pbtn ghost" type="button" id="edDel">删除</button></div>',
          function (bd) {
            var t = bd.querySelector('#edText');
            function save() {
              XZ.setCard(g.id, idx, t.value);
              XZ.closeSheet();
            }
            bd.querySelector('#edOff').addEventListener('click', function () {
              var btn = this;
              var fresh = XZ.groupById(g.id) || g;
              var now = !XZ.cardIsOff(fresh, old);
              XZ.setCardOff(g.id, old, now);
              btn.textContent = now ? '已停用' : '开着';
              fresh = XZ.groupById(g.id) || fresh;
              if (!now && fresh.off) XZ.toast('这一张已打开；这一组还停用着，恢复整组后 TA 才抽得到');
              if (fresh && bodyEl.querySelector('.lib-cards')) renderCards(fresh);
            });
            var edGrpOn = bd.querySelector('#edGrpOn');
            if (edGrpOn) edGrpOn.addEventListener('click', function () {
              XZ.setGroup(g.id, { off: false });
              XZ.toast('这一组已恢复');
              var row = this.closest('.row');
              if (row) row.remove();
              var hint = bd.querySelector('#edOffHint');
              if (hint) hint.textContent = '停用后这一张不再被抽到，字还在库里';
              paint();
            });
            bd.querySelector('#edOk').addEventListener('click', save);
            /* 键盘：Ctrl/⌘ + Enter 存下（Enter 留给多行句子自己换行） */
            t.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
            });
            bd.querySelector('#edCopy').addEventListener('click', function () {
              copyPlain(old, function () {
                XZ.closeSheet();
                XZ.toast('已复制');
              }, function () {
                XZ.toast('这一台复制不了');
              });
            });
            /* 单句「移出」复用多选那条路（openMove 会列出别的组、并做组内去重）；
               搬成功才把源组这张删掉——目标组已有同一句时不丢原句。 */
            bd.querySelector('#edMove').addEventListener('click', function () {
              XZ.closeSheet();
              openMove([old], function () { XZ.delCard(g.id, idx); });
            });
            bd.querySelector('#edCopyTo').addEventListener('click', function () {
              XZ.closeSheet();
              openMove([old], null, { copy: true });
            });
            bd.querySelector('#edDel').addEventListener('click', function () {
              XZ.confirm({
                title: '删掉这一句',
                body: '这一句会从这一组里没了，收不回来。',
                okText: '删掉', danger: true
              }).then(function (yes) {
                if (!yes) return;
                var before = cardsSnap(g.id);
                XZ.delCard(g.id, idx);
                XZ.closeSheet();
                undoToast('删掉了这一句', function () { return restoreCards([before]); });
              });
            });
            t.focus();
          });
      }

      function paint() {
        syncSessionWho();
        paintTabs();
        /* 进了组就把书名行收起来：不然「公用字卡／公用字卡／主字卡」三层标题叠在一起。
           搜索条在页头外面，同一刻手动跟着收：组里只留组内搜索。 */
        headEl.hidden = !!st.gid;
        searchEl.hidden = !!st.gid || !searchOpen;
        /* 搜索不看分类（结果跨分类、按范围和抽屉筛），分类页签在搜索态先收起。 */
        if (catsEl) catsEl.hidden = !!st.q;
        var enteringGroup = !!(st.gid && st.gid !== lastGid);
        var focusPick = st.focus != null;
        if (st.gid !== lastGid) {
          lastGid = st.gid;
          lg.q = '';
          lg.select = false;
          lg.selected = {};
          lg.dupOnly = false;
          lg.offOnly = !!st.offOnly;
          lg.dwAll = false;
        }
        if (st.gid) paintGroup();
        else paintList();
        /* 进分组从这一组的开头看（2026-12-31 用户：「点进分组后，列表会停在中间，
           不是从开头显示」）：列表与组详情共用同一只外层滚动容器；列表滑到深处再
           点进组，innerHTML 换掉后浏览器仍记着旧 scrollTop，新组就停在中段。正常进组
           归零（rAF＋80ms 双补，压过 scroll anchoring）；从搜索结果点进来带了 st.focus
           的留给 paintGroup 的 scrollIntoView 去定位那张卡。 */
        if (enteringGroup && !focusPick) {
          bodyEl.scrollTop = 0;
          requestAnimationFrame(function () { if (st.gid) bodyEl.scrollTop = 0; });
          setTimeout(function () { if (st.gid) bodyEl.scrollTop = 0; }, 80);
        }
        /* 组详情：让「写一句」无论内容多短都落在视口底（见 v240 的 flex 口径）。
           列表页不加这个类，照旧是普通文档流。 */
        bodyEl.classList.toggle('lib-body--group', !!st.gid);
        bodyEl.classList.toggle('lib-body--selecting', !!(st.gid && lg.select));
      }

      /* ---------- 新建分组 ---------- */
      /* init（2026-12-01）：「给谁」的挑人弹层会把本面板关掉（XZ.sheet 单层），
         挑完带状态重开——打了一半的组名、选好的类目不能丢。 */
      function openNew(init) {
        init = init || {};
        var scope = init.scope || st.scope;
        var cat = init.category || st.cat;
        var owner = init.owner !== undefined ? init.owner : libWho();
        var name0 = init.name || '';
        XZ.sheet('新建分组',
          '<label class="field"><span>组名</span><input class="input" id="ngName" placeholder="比如：晚安" maxlength="24"></label>' +
          '<div class="field"><span>这一类</span><div class="lib-catpick" id="ngCat">' +
          XZ.LIVE_CATS.map(function (c) {
            return '<button type="button" data-v="' + c + '"' + (c === cat ? ' class="on"' : '') + '>' + c + '</button>';
          }).join('') + '</div></div>' +
          '<div class="field"><span>归谁</span><div class="seg" id="ngScope">' +
          ['mass', 'public', 'own'].map(function (s) {
            return '<button type="button" data-v="' + s + '"' + (scope === s ? ' class="on"' : '') + '>' + scopeShort(s) + '</button>';
          }).join('') +
          '</div></div>' +
          '<div class="field" id="ngOwnRow"><span>给谁</span>' +
          '<div class="row"><span class="k" id="ngWhoName"></span>' +
          '<button class="pbtn ghost" type="button" id="ngWho">换一位</button></div></div>' +
          '<button class="pbtn wide" type="button" id="ngOk">建 好</button>',
          function (bd) {
            var name = bd.querySelector('#ngName');
            name.value = name0;
            var ownRow = bd.querySelector('#ngOwnRow');
            var whoName = bd.querySelector('#ngWhoName');
            function paintWho() {
              if (!whoName) return;
              var nm = ownerNameOf(owner);
              whoName.textContent = nm ? '这组专属只给 ' + nm + ' 用' : '还没挑人（建好后 TA 取不到）';
            }
            function paintOwnRow() { if (ownRow) ownRow.hidden = scope !== 'own'; }
            paintWho();
            paintOwnRow();
            bd.querySelectorAll('#ngCat button').forEach(function (b) {
              b.addEventListener('click', function () {
                bd.querySelectorAll('#ngCat button').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                cat = b.dataset.v;
              });
            });
            bd.querySelectorAll('#ngScope button').forEach(function (b) {
              b.addEventListener('click', function () {
                bd.querySelectorAll('#ngScope button').forEach(function (x) { x.classList.remove('on'); });
                b.classList.add('on');
                scope = b.dataset.v;
                paintOwnRow();
              });
            });
            bd.querySelector('#ngWho').addEventListener('click', function () {
              /* 本面板会被挑人弹层关掉（XZ.sheet 单层）：先把打了一半的组名
                 和这一刻的状态收好，挑完带回来重开。 */
              var keep = { name: name.value, category: cat, scope: scope, owner: owner };
              openBindPicker(owner, { noFree: true, title: '这组给谁' }, function (id) {
                if (!id) { openNew(keep); return; }
                keep.owner = id;
                openNew(keep);
              });
            });
            bd.querySelector('#ngOk').addEventListener('click', function () {
              var g = XZ.newGroup({
                name: name.value, category: cat, scope: scope,
                contactId: scope === 'own' ? owner : undefined
              });
              XZ.closeSheet();
              st.scope = scope;
              st.cat = cat;
              st.gid = g.id;
              paint();
              if (scope === 'own' && !ownerNameOf(owner)) {
                XZ.toast('还没绑人：到组里「设置 → 绑给谁」挑一位，TA 才取得到');
              }
            });
            name.focus();
          });
      }

      /* ---------- 批量写进去 ----------
         默认一行一句；「按句」档会把一整段按句末标点拆开（标点跟着前一句）。
         seed 是「从添加框直接贴进来」那一整段；面板里实时报
         「能加几句／几句已经有了／几句超长没加」，别再让人贴完心里没底。
         ⚠ 每句上限 BULK_MAX（200）与添加行 #lgAdd 的 maxlength 同口径；
           超长的**不落库、留在框里**，别在这层静默截断（截断会改掉用户的句子）。 */
      var BULK_MAX = 200;
      var BULK_SPLIT_KEY = 'xz-lib-bulk-split';   /* 'line' | 'sent'，只记本机 */
      function bulkSplitMode() {
        try { return localStorage.getItem(BULK_SPLIT_KEY) === 'sent' ? 'sent' : 'line'; }
        catch (e) { return 'line'; }
      }
      /* 句末标点（含成串的「？！」「……」）：标点挂在前一句尾巴上，不另起一句。 */
      var BULK_STOPS = '。！？!?；;…';
      function bulkPieces(text, mode) {
        var out = [];
        String(text == null ? '' : text).split(/\r?\n/).forEach(function (line) {
          var s = line.trim();
          if (!s) return;
          if (mode !== 'sent') { out.push(s); return; }
          var buf = '';
          for (var i = 0; i < s.length; i++) {
            var ch = s.charAt(i);
            buf += ch;
            if (BULK_STOPS.indexOf(ch) >= 0) {
              while (i + 1 < s.length && BULK_STOPS.indexOf(s.charAt(i + 1)) >= 0) buf += s.charAt(++i);
              var seg = buf.trim();
              if (seg) out.push(seg);
              buf = '';
            }
          }
          var tail = buf.trim();
          if (tail) out.push(tail);
        });
        return out;
      }
      function openBulk(g, seed) {
        /* 2026-12-03（用户：「批量写入为什么不是全屏功能」）：
           原来走半屏抽屉，键盘一弹，能看能写的只剩两三行，一整段贴进来读不完。
           现在走整页层（XZ.sheet 的 opts.full）：抬头＋铺满的框＋底部操作行，
           长文在框里自己滚；键盘弹起时 .app 已被 --xzk-kb 收短，框跟着短，
           「粘贴／加进去」仍落在键盘上方（整页层吃 .app 的高度，不是屏幕高度）。
           ⚠ 操作行留在正文流里、不走 opts.foot：foot 在路由托管（_sheetHost）下不画，
             将来这一层若搬进路由页，按钮会一起消失。 */
        var mode0 = bulkSplitMode();
        XZ.sheet('批量写进去',
          '<div class="bulk-hd"><span id="bkModeLb">' + (mode0 === 'sent' ? '按句断句' : '一行一句') + '</span>' +
          '<div class="seg bulk-seg" role="group" aria-label="怎么拆">' +
          '<button type="button" data-bk-split="line" aria-pressed="' + (mode0 === 'line') + '"' + (mode0 === 'line' ? ' class="on"' : '') + '>按行</button>' +
          '<button type="button" data-bk-split="sent" aria-pressed="' + (mode0 === 'sent') + '"' + (mode0 === 'sent' ? ' class="on"' : '') + '>按句</button>' +
          '</div></div>' +
          '<textarea class="input lib-paste bulk-paste" id="bkText" placeholder="今天也在想你。&#10;外面下雨了。">' + (seed ? XZ.esc(seed) : '') + '</textarea>' +
          '<p class="hint" id="bkCount"></p>' +
          /* 粘贴钮（2026-12-02，同添加行那一条）：这一框本来就是拿来贴一段的，
             系统长按菜单起不来的机器上也得有路进来。 */
          '<div class="paste-row">' +
          '<button class="pbtn ghost" type="button" id="bkPaste">粘贴</button>' +
          '<button class="pbtn grow" type="button" id="bkOk">加进去</button></div>',
          function (bd) {
            bd.classList.add('bulk-bd');
            var ta = bd.querySelector('#bkText');
            var cnt = bd.querySelector('#bkCount');
            var modeLb = bd.querySelector('#bkModeLb');
            var seg = bd.querySelector('.bulk-seg');
            var okBtn = bd.querySelector('#bkOk');
            var mode = mode0;
            /* 草稿落本机（2026-12-02）：用户在「批量写进去」里写了一半，联系人
               来一句话（xz:data）或 APK 被系统回收重开，这一框就空了——用户报
               「我写的没保存的内容会消失」。按组各存一份 localStorage：
               input 攒 400ms 落一次，重开面板先接回来，真加进去之后才删。
               ⚠ 只存这一框的文字，不上传、不进存档（与信箱草稿同一口径）。 */
            var BULK_KEY = 'xuzika-lib-bulk:' + g.id;
            var bulkT = 0;
            function bulkStore() {
              try {
                if (ta.value) localStorage.setItem(BULK_KEY, ta.value);
                else localStorage.removeItem(BULK_KEY);
              } catch (e) {}
            }
            /* 从粘贴摊开进来（seed）＝这次是新写的一段，不拿旧草稿盖它 */
            if (!seed && !ta.value) {
              try { var kept = localStorage.getItem(BULK_KEY); if (kept) ta.value = kept; } catch (e) {}
            }
            /* 一次读完，把「能加的」「剩下的（重复／超长）」一起分出来：
               · 组里已有、或这一段里出现两次以上 → 重复，不落库；
               · 超过 BULK_MAX → 不落库（别截断用户的句子）。
               两边都用 Set：老写法 have.indexOf 是 O(行×卡)，两千张卡×五千行
               量到 18ms/每键，换 Set 后 2ms（2026-12-03）。 */
            function read() {
              var cur = XZ.groupById(g.id) || g;
              var have = new Set(cur.cards || []);
              var seen = new Set();
              var total = 0, dup = 0, long = 0;
              var keep = [], rest = [];
              bulkPieces(ta.value, mode).forEach(function (s) {
                total++;
                if (s.length > BULK_MAX) { long++; rest.push(s); return; }
                if (have.has(s) || seen.has(s)) { dup++; rest.push(s); return; }
                seen.add(s);
                keep.push(s);
              });
              return { total: total, dup: dup, long: long, fresh: keep.length, keep: keep, rest: rest };
            }
            function paint() {
              var r = read();
              var ok = !!r.fresh;
              if (okBtn) okBtn.disabled = !ok;
              if (!r.total) {
                cnt.textContent = mode === 'sent' ? '按句号断句，一次加一批。' : '一行写一句，一次加一批。';
                return;
              }
              var bits = [];
              if (r.fresh) bits.push('能加 ' + r.fresh + ' 句');
              if (r.dup) bits.push(r.dup + ' 句这一组里已经有了');
              if (r.long) bits.push(r.long + ' 句超过 ' + BULK_MAX + ' 字，没加');
              cnt.textContent = bits.length ? (bits.join('；') + (r.fresh ? '' : '（没有新的句子）')) : '';
              if (!r.fresh && !bits.length) cnt.textContent = '没有可加的句子';
            }
            ta.addEventListener('input', paint);
            ta.addEventListener('input', function () {
              clearTimeout(bulkT);
              bulkT = setTimeout(bulkStore, 400);
            });
            paint();
            /* 键盘：Ctrl/⌘ + Enter 直接收（一整段贴完不用去够按钮） */
            function go() {
              var r = read();
              var n = r.keep.length ? addCardsJoin(g, r.keep) : 0;
              clearTimeout(bulkT);
              /* 加完不关（2026-12-03）：还剩重复／超长的句子就把它们留在框里，
                 就地改完再点一次；全加完（或本来就没可加的）才收层。
                 ⚠ 别把这里改回「一律 closeSheet + 清草稿」——一整段里混着重复时，
                   用户得重新贴一遍才知道剩了什么。 */
              if (!r.rest.length) {
                try { localStorage.removeItem(BULK_KEY); } catch (e) {}
                XZ.closeSheet();
                XZ.toast(n ? '加了 ' + n + ' 句' : '没有新的句子');
                return;
              }
              ta.value = r.rest.join('\n');
              try { localStorage.setItem(BULK_KEY, ta.value); } catch (e) {}
              paint();
              XZ.toast(n
                ? ('加了 ' + n + ' 句；剩 ' + r.rest.length + ' 句重复或超长')
                : ('这 ' + r.rest.length + ' 句重复或超长，没加'));
            }
            ta.addEventListener('keydown', function (e) {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); }
            });
            okBtn.addEventListener('click', go);
            /* 「按行／按句」：只换拆分口径，框里的字一个不动（用户可能正贴了一半）。
               口径记本机（localStorage），下次开还是上次那一档。 */
            seg.addEventListener('click', function (e) {
              var b = e.target && e.target.closest ? e.target.closest('[data-bk-split]') : null;
              if (!b) return;
              var m = b.getAttribute('data-bk-split') === 'sent' ? 'sent' : 'line';
              if (m === mode) return;
              mode = m;
              try { localStorage.setItem(BULK_SPLIT_KEY, mode); } catch (e2) {}
              seg.querySelectorAll('[data-bk-split]').forEach(function (x) {
                var on = x.getAttribute('data-bk-split') === mode;
                x.classList.toggle('on', on);
                x.setAttribute('aria-pressed', on ? 'true' : 'false');
              });
              if (modeLb) modeLb.textContent = mode === 'sent' ? '按句断句' : '一行一句';
              paint();
            });
            bd.querySelector('#bkPaste').addEventListener('click', function () {
              XZ.clipboardText().then(function (t) {
                var txt = String(t == null ? '' : t);
                if (!txt.trim()) { XZ.toast('剪贴板里没有文字'); return; }
                if (!XZ.pasteInto(ta, txt)) XZ.toast('没能贴进来');
              }, function (err) {
                XZ.toast((err && err.message) || '读不到剪贴板，长按输入框试试');
              });
            });
            /* 焦点（2026-12-03）：整页之后不再一开就弹键盘——从「批量」进来先看整页，
               点框才输入；只有从粘贴摊开（seed）或接回上一段草稿时才自动聚焦
               （那两种情形本来就有话要接着写）。 */
            if (seed || ta.value) { try { ta.focus(); } catch (e) {} }
          }, { full: true, quiet: true });
      }

      /* ---------- 分卷备份（.partNofM.json，2026-12-07） ----------
         上游「整份存不住」时会把同一份 JSON 的**字节**按固定大小切段，卷名带 partNofM；
         每一卷单独都不是合法 JSON（切点还常落在汉字中间），单读一卷只会得到
         「JSON 没解析出来」。这里按卷号把几卷拼回同一根字节流再解码：
           · 先拼字节、最后只解码一次——逐卷 readAsText 会在接缝处把汉字劈成乱码；
           · 判据只认文件名里的卷号，不认机型/浏览器（UA 嗅探正是「换台设备又坏」的来源）；
           · 少选、选重、混进别的备份都当场说清是哪一份，不许静默吞掉。 */
      var IM_PART_RE = /\.part(\d+)of(\d+)\.json$/i;
      /* 认这一批里有几卷、是不是同一份：没有卷返回 null；名不对／混着别的文件就抛人话。
         **不要求凑齐**——有的系统文件选择器一次只肯给一份，调用方按卷号攒起来；
         缺哪几份由调用方（imPartsAdd）报。 */
      function imPartScan(files) {
        var hits = [], all = files || [];
        all.forEach(function (f) { if (f && IM_PART_RE.test(f.name || '')) hits.push(f); });
        if (!hits.length) return null;
        if (hits.length !== all.length) {
          throw new Error('这一批里混着分卷和普通文件：只选同一份备份的那几份（part1ofN … partNofN）。');
        }
        var m0 = hits[0].name.match(IM_PART_RE);
        var base = hits[0].name.replace(IM_PART_RE, '');
        var total = parseInt(m0[2], 10) || 0;
        if (!(total > 0)) throw new Error('分卷名里的总卷数读不出来：' + hits[0].name);
        var seen = {}, list = [], size = 0;
        hits.forEach(function (f) {
          var m = f.name.match(IM_PART_RE);
          if (f.name.replace(IM_PART_RE, '') !== base || (parseInt(m[2], 10) || 0) !== total) {
            throw new Error('这几卷不是同一份备份（文件名前半段或总卷数对不上）：' + f.name);
          }
          var i = parseInt(m[1], 10) || 0;
          if (!(i >= 1 && i <= total)) throw new Error('分卷序号不对：' + f.name);
          if (seen[i]) throw new Error('第 ' + i + ' 卷选了两遍：' + f.name);
          seen[i] = 1;
          list.push({ i: i, f: f });
          size += (f.size || 0);
        });
        return { base: base, total: total, list: list, size: size };
      }

      /* ---------- 导入 ----------
         2026-12-01（接导出那条口径）：自家 JSON 是默认——⋯ 里「导入字卡」直接读回自家包；
         别的站的格式收进第二层（mode='other'），两层只换抬头与引导语，
         识别与写入仍是同一套 XZ.io.read / merge，认错格式不会静默吞掉。 */
      function openImport(mode) {
        var other = mode === 'other';
        XZ.sheet(other ? '导入别的站的格式' : '导入字卡',
          '<p class="hint">' + (other
            ? '别的站导出的字卡包也认：按类型分桶、按组、纯文本都行；分不清是哪一份时会把顶层字段列出来。'
            : '读回序字卡自己的 JSON（换机器、恢复备份用这个）；拿不准是哪一份也不会静默吞掉，会当场说认出了什么。') + '</p>' +
          '<label class="field"><span>从本机选一份（.json / .txt / .docx；分卷备份可一次多选）</span>' +
          '<div class="filepick"><input type="file" id="imFile" multiple accept=".json,.txt,.docx,application/json,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document">' +
          '<span class="fp-btn">选择文件</span>' +
          '<span class="fp-name">未选择文件</span></div></label>' +
          '<label class="field"><span>或把整份内容贴进来</span>' +
          '<textarea class="input lib-paste" id="imText" placeholder="' + (other
            ? '别的站导出的字卡包、TXT…'
            : '序字卡导出的那份 JSON，整份贴进来…') + '"></textarea></label>' +
          '<button class="pbtn wide" type="button" id="imGo">读进来</button>' +
          '<div class="lib-sum" id="imSum"></div>' +
          '<div class="im-ownbox" id="imOwnBox" hidden>' +
          '<span class="k">专属字卡绑给谁<small>别的站导出的专属分组默认落给这一位；可改，别的人不会混进来</small></span>' +
          '<select class="input" id="imOwnSel" aria-label="专属字卡绑给谁"></select></div>' +
          '<div class="lib-prev" id="imPrev"></div>' +
          '<div class="lib-acts" id="imAct"></div>' +
          '<div class="lib-altrow"><button class="lib-altbtn" type="button" id="imAlt">' +
          (other ? '读回序字卡自己的包 ›' : '从别的站导入 ›') + '</button></div>',
            function (bd) {
            var ta = bd.querySelector('#imText');
            var sum = bd.querySelector('#imSum');
            var act = bd.querySelector('#imAct');
            var goBtn = bd.querySelector('#imGo');
            var altRow = bd.querySelector('.lib-altrow');
            function showGo() { if (goBtn) goBtn.style.display = ''; if (altRow) altRow.style.display = ''; }
            function hideGo() { if (goBtn) goBtn.style.display = 'none'; if (altRow) altRow.style.display = 'none'; }
            /* 两层随时能掉头（与导出那边「默认 / 别的站」同一副口径） */
            bd.querySelector('#imAlt').addEventListener('click', function () {
              XZ.closeSheet();
              openImport(other ? 'own' : 'other');
            });
            /* 文件内容单独留在变量里。塞进 textarea.value 的话，
               十几 MB 的 JSON 就能把标签页钉死——那才是「导完直接卡死」的头号原因。 */
            var fileText = '';
            var fileDocx = null;
            /* 分卷的账：文件选择器一次只给一份时，按卷号攒在这里，凑齐才拼。
               { base, total, by:{卷号:File}, size }；换一份备份（base/total 变了）就重来。 */
            var imParts = null;
            /* 导入预览：按包里的组逐条勾，imSel[idx]=false 才不导。 */
            var imList = [], imSel = {}, imConflict = 'merge', imShown = 200;
            /* 预览筛选（2026-12-04）：大包（mochi 预设 300+ 组）不该靠一路滚。
               imBook：''＝待定（裸库还没选书）；'all'＝全部。imCat：'all'＝全部类别。 */
            var imQ = '', imBook = 'all', imCat = 'all';
            /* 外部包（言字卡/mochi/别家）的专属分组绑给谁（2026-12-31 用户：「从言字卡
               导出的专属字卡，导入序字卡分组会绑错其他人」）：以前一律 silent 落给
               libWho()（当前会话那位，往往正是「其他人」）。现在在导入页明示并可选；
               文件自带的归属若正好是这里的一位单聊联系人，按它走，其余落所选这位。 */
            var imOwner = '', imResNow = null;
            function imOwnerExists(id) {
              if (!id) return false;
              var cs = XZ.contacts() || [];
              for (var i = 0; i < cs.length; i++) {
                if (cs[i] && cs[i].kind !== 'group' && cs[i].id === id) return true;
              }
              return false;
            }
            function imOwnerCid() { return imOwnerExists(imOwner) ? imOwner : libWho(); }
            function imAliasOwner(g) {
              /* 逐组改选（2026-12-31 二改）：g._importOwner 是预览里这一组单独选的
                 联系人；没有就按文件自带归属（认得出才用），否则落全局所选。 */
              if (g && g._importOwner && imOwnerExists(g._importOwner)) return g._importOwner;
              return (g && g.contactId && imOwnerExists(g.contactId)) ? g.contactId : imOwnerCid();
            }
            function imPaintOwner(res) {
              var box = bd.querySelector('#imOwnBox');
              if (!box) return;
              var show = !!(res && res.kind !== 'xuzika' &&
                (((res.groups && res.groups.own && res.groups.own.length) || 0) > 0 || res.needScope));
              box.hidden = !show;
              if (!show) return;
              var sel = bd.querySelector('#imOwnSel');
              if (!sel) return;
              var cur = imOwnerCid();
              var list = (XZ.contacts() || []).filter(function (c) { return c && c.kind !== 'group'; });
              sel.innerHTML = list.map(function (c) {
                return '<option value="' + XZ.esc(c.id) + '"' + (c.id === cur ? ' selected' : '') + '>' +
                  XZ.esc(c.name || '未命名') + '</option>';
              }).join('');
              if (!list.length) sel.innerHTML = '<option value="">（还没有联系人）</option>';
            }
            ta.addEventListener('input', function () { fileText = ''; fileDocx = null; imParts = null; showGo(); });
            var ownSelEl = bd.querySelector('#imOwnSel');
            if (ownSelEl) ownSelEl.addEventListener('change', function () {
              imOwner = ownSelEl.value || '';
              /* 全局下拉改选＝把各组的单独改选清掉，整批跟着新的默认走。 */
              imList.forEach(function (e) {
                if (e.g && e.scope === 'own') {
                  try { delete e.g._importOwner; } catch (x) { e.g._importOwner = ''; }
                }
              });
              if (imResNow) renderPrev(imResNow);
            });

            /* 把这一批卷并进这份备份的账里（同名同总数才并；换一份备份就重来），
               返回 { total, got:[卷号], miss:[卷号], size, list:[File…] }。 */
            function imPartsAdd(scan) {
              if (imParts && (imParts.base !== scan.base || imParts.total !== scan.total)) imParts = null;
              if (!imParts) imParts = { base: scan.base, total: scan.total, by: {}, size: 0 };
              scan.list.forEach(function (it) {
                var old = imParts.by[it.i];
                if (old) imParts.size -= (old.size || 0);
                imParts.by[it.i] = it.f;
                imParts.size += (it.f.size || 0);
              });
              var list = [], got = [], miss = [];
              for (var i = 1; i <= imParts.total; i++) {
                if (imParts.by[i]) { list.push(imParts.by[i]); got.push(i); }
                else miss.push(i);
              }
              return { total: imParts.total, got: got, miss: miss, size: imParts.size, list: list };
            }

            bd.querySelector('#imFile').addEventListener('change', function () {
              var fs = [];
              var fl = this.files || [];
              for (var fi = 0; fi < fl.length; fi++) fs.push(fl[fi]);
              if (!fs.length) return;
              var f = fs[0];
              var fr = new FileReader();
              XZ.busy(bd, true);
              fileText = '';
              fileDocx = null;
              sum.textContent = '';
              act.innerHTML = '';
              /* 分卷：把这几卷并进这份备份的账，凑齐了才拼回一根字节流再解码
                 （口径见 imPartScan 上面那段）。少卷时只说「还缺第几份」，
                 不再把人推进「JSON 没解析出来」那个坑。 */
              var scan = null;
              try { scan = imPartScan(fs); } catch (e) {
                XZ.busy(bd, false);
                sum.textContent = (e && e.message) || '这几份分卷凑不起来。';
                return;
              }
              if (!scan) imParts = null;
              if (scan) {
                var acc = imPartsAdd(scan);
                if (acc.miss.length) {
                  XZ.busy(bd, false);
                  ta.hidden = false;
                  ta.value = '';
                  ta.placeholder = '分卷还没凑齐，先不读';
                  sum.textContent = '这份备份共 ' + acc.total + ' 份：已收第 ' + acc.got.join('、') +
                    ' 份；还缺第 ' + acc.miss.join('、') + ' 份。' +
                    '再点「选择文件」把剩下的选上（一次选一份也行），凑齐会自动拼。';
                  return;
                }
                var merged = new FileReader();
                var blob;
                try { blob = new Blob(acc.list); } catch (e) { blob = null; }
                if (!blob) {
                  XZ.busy(bd, false);
                  sum.textContent = '这几份分卷拼不起来，换一个浏览器再试试。';
                  return;
                }
                merged.onload = function () {
                  XZ.busy(bd, false);
                  imParts = null;
                  fileText = String(merged.result || '');
                  ta.hidden = false;
                  ta.value = '';
                  ta.placeholder = '已拼回 ' + acc.total + ' 份分卷（' +
                    (acc.size / 1048576).toFixed(1) + ' MB），下面选一本放进去';
                  /* 解析大包要跑一下，先让「已拼回」这一帧上屏 */
                  setTimeout(analyze, 16);
                };
                merged.onerror = function () {
                  XZ.busy(bd, false);
                  fileText = '';
                  sum.textContent = '这几份分卷读不出来，换一个浏览器再试试。';
                };
                merged.readAsText(blob);
                return;
              }
              fr.onload = function () {
                XZ.busy(bd, false);
                var isDocx = XZ.io.isDocxFile(f.name);
                if (isDocx) {
                  ta.value = '';
                  ta.placeholder = '正在读 Word 正文：' + f.name + '…';
                  XZ.io.readDocx(fr.result, f.name).then(function (res) {
                    fileDocx = res;
                    ta.hidden = false;
                    ta.placeholder = '已读出 Word 正文（' + res.paragraphs + ' 段），下面选一本放进去';
                    analyze();
                  }).catch(function (e) {
                    fileDocx = null;
                    sum.textContent = (e && e.message ? e.message : '这份 Word 文档没能读出来。');
                  });
                  return;
                }
                fileText = String(fr.result || '');
                ta.hidden = false;
                ta.value = '';
                ta.placeholder = '已读入 ' + f.name + '（' + (fileText.length / 1048576).toFixed(1) + ' MB），下面选一本放进去';
                analyze();
              };
              fr.onerror = function () {
                XZ.busy(bd, false);
                fileText = '';
                fileDocx = null;
                sum.textContent = '这个文件读不出来，换一份试试。';
              };
              if (XZ.io.isDocxFile(f.name)) fr.readAsArrayBuffer(f);
              else fr.readAsText(f);
            });
            bd.querySelector('#imGo').addEventListener('click', function () {
              var btn = this;
              XZ.busy(btn, true);
              /* 解析大包要跑一下，别让按钮看着像没点上 */
              setTimeout(function () { XZ.busy(btn, false); analyze(); }, 16);
            });

            /* 预览里这一组在库里有没有同名同类：用来标「新建 / 合并 / 跳过 / 替换」。 */
            function imFind(g, scope) {
              if (!scope) return null;
              var owner = '';
              if (scope === 'own') {
                if (g._importOwner && imOwnerExists(g._importOwner)) owner = g._importOwner;
                else owner = (g.contactId && imOwnerExists(g.contactId)) ? g.contactId : imOwnerCid();
              }
              var hit = null;
              XZ.groups().forEach(function (x) {
                if (hit) return;
                if ((x.name || '') !== (g.name || '')) return;
                if (x.category !== g.category) return;
                if ((x.scope || 'public') !== scope) return;
                if (scope === 'own' && (x.contactId || '') !== owner) return;
                hit = x;
              });
              return hit;
            }
            function imFiltered() {
              var q = imQ.trim().toLowerCase();
              return imList.filter(function (e) {
                if (imBook !== 'all' && (e.scope || '') !== imBook) return false;
                if (imCat !== 'all' && e.g.category !== imCat) return false;
                if (q && String(e.g.name || '').toLowerCase().indexOf(q) < 0) return false;
                return true;
              });
            }
            function imUpdateSum() {
              var el = bd.querySelector('#imSum2');
              if (!el) return;
              var n = 0, c = 0;
              imList.forEach(function (e) {
                if (imSel[e.idx] === false) return;
                n++;
                c += (e.g.cards || []).length;
              });
              var vis = imFiltered().length;
              el.textContent = '将导入 ' + n + ' 组 · ' + c + ' 张' +
                (vis !== imList.length ? ' · 当前筛出 ' + vis + ' 组' : '');
            }
            function imPaintChips(res) {
              var bookBox = bd.querySelector('#imBookChips');
              var catBox = bd.querySelector('#imCatChips');
              if (!bookBox || !catBox) return;
              var byBook = {}, byCat = {};
              imList.forEach(function (e) {
                byBook[e.scope || ''] = (byBook[e.scope || ''] || 0) + 1;
                if (imBook === 'all' || (e.scope || '') === imBook) {
                  byCat[e.g.category] = (byCat[e.g.category] || 0) + 1;
                }
              });
              var BOOK_OPTS = [['all', '全部']];
              ['mass', 'public', 'own'].forEach(function (sc) {
                if (byBook[sc]) BOOK_OPTS.push([sc, scopeShort(sc)]);
              });
              if (byBook['']) BOOK_OPTS.push(['', '待定']);
              bookBox.innerHTML = BOOK_OPTS.map(function (o) {
                return '<button type="button" data-imb="' + o[0] + '"' +
                  (imBook === o[0] ? ' class="on"' : '') + '>' + o[1] +
                  '<i>' + (o[0] === 'all' ? imList.length : byBook[o[0]]) + '</i></button>';
              }).join('');
              catBox.innerHTML = '<button type="button" data-imc2="all"' + (imCat === 'all' ? ' class="on"' : '') + '>全部<i>' +
                (imBook === 'all' ? imList.length : (byBook[imBook] || 0)) + '</i></button>' +
                XZ.LIVE_CATS.filter(function (c) { return byCat[c]; }).map(function (c) {
                  return '<button type="button" data-imc2="' + c + '"' + (imCat === c ? ' class="on"' : '') + '>' +
                    c + '<i>' + byCat[c] + '</i></button>';
                }).join('');
              bookBox.querySelectorAll('[data-imb]').forEach(function (b) {
                b.addEventListener('click', function () {
                  imBook = b.dataset.imb;
                  if (imBook !== 'all' && imCat !== 'all') {
                    var has = imList.some(function (e) {
                      return (e.scope || '') === imBook && e.g.category === imCat;
                    });
                    if (!has) imCat = 'all';
                  }
                  imShown = 200;
                  imPaintChips(res);
                  imPaintRows(res);
                });
              });
              catBox.querySelectorAll('[data-imc2]').forEach(function (b) {
                b.addEventListener('click', function () {
                  imCat = b.dataset.imc2;
                  imShown = 200;
                  imPaintChips(res);
                  imPaintRows(res);
                });
              });
            }
            function imPaintRows(res) {
              var listEl = bd.querySelector('#imPrevList');
              if (!listEl) return;
              var vis = imFiltered();
              var rows = vis.slice(0, imShown).map(function (e) {
                var hit = imFind(e.g, e.scope);
                var mark = !e.scope ? '落哪本由下面定'
                  : (hit ? (imConflict === 'skip' ? '同名 · 跳过'
                    : (imConflict === 'replace' ? '同名 · 替换' : '同名 · 合并')) : '新建');
                /* 专属组逐组选绑给谁（2026-12-31 二改）：一组一个下拉，默认跟全局所选
                   （认得出文件归属的按文件）；改哪组只动哪组，去导入时按组各走各的。 */
                var bindTxt = '';
                if (e.scope === 'own' && res.kind !== 'xuzika') {
                  var toId = imAliasOwner(e.g);
                  var cs = (XZ.contacts() || []).filter(function (c) { return c && c.kind !== 'group'; });
                  bindTxt = ' · <select class="lib-xd-target im-row-own" data-imrowowner="' + e.idx + '" aria-label="专属组绑给谁">' +
                    cs.map(function (c) {
                      return '<option value="' + XZ.esc(c.id) + '"' + (c.id === toId ? ' selected' : '') + '>' +
                        '绑给 ' + XZ.esc(c.name || '未命名') + '</option>';
                    }).join('') + '</select>';
                }
                return '<label class="xp-row" data-pi="' + e.idx + '">' +
                  '<input type="checkbox" class="xp-ck" data-imck="' + e.idx + '"' +
                  (imSel[e.idx] === false ? '' : ' checked') + ' aria-label="导入「' + XZ.esc(e.g.name) + '」">' +
                  '<span class="xp-k">' + XZ.esc(e.g.name) +
                  '<small>' + (e.scope ? scopeLabel(e.scope) + ' · ' : '') +
                  XZ.esc(e.g.category) + ' · ' + (e.g.cards || []).length + ' 张 · ' + mark + bindTxt + '</small></span></label>';
              }).join('');
              if (!vis.length) rows = '<div class="lib-bempty">没有符合筛选的组。</div>';
              listEl.innerHTML = rows;
              var moreEl = bd.querySelector('#imMoreWrap');
              if (moreEl) {
                moreEl.innerHTML = vis.length > imShown
                  ? '<button class="pbtn wide" type="button" id="imMore">还有 ' + (vis.length - imShown) + ' 组 · 显示更多</button>'
                  : '';
                var mb = moreEl.querySelector('#imMore');
                if (mb) mb.addEventListener('click', function () { imShown += 200; imPaintRows(res); });
              }
              listEl.querySelectorAll('[data-imck]').forEach(function (c) {
                c.addEventListener('change', function () {
                  imSel[+c.dataset.imck] = c.checked;
                  imUpdateSum();
                });
              });
              /* 逐组绑定下拉：改这一组只动这一组（挂在 res 的组对象上，doImport 按组读）。 */
              listEl.querySelectorAll('[data-imrowowner]').forEach(function (sl) {
                sl.addEventListener('change', function () {
                  var idx = +sl.dataset.imrowowner;
                  var e = imList.filter(function (x) { return x.idx === idx; })[0];
                  if (!e || !e.g) return;
                  e.g._importOwner = sl.value;
                  if (imResNow) imPaintRows(imResNow);
                });
              });
              imUpdateSum();
            }
            function renderPrev(res) {
              var box = bd.querySelector('#imPrev');
              if (!box) return;
              imResNow = res;
              imPaintOwner(res);
              if (!imList.length) { box.innerHTML = ''; return; }
              /* 外壳只搭一次：搜索框与 chips 不进 innerHTML，输入法与光标才不会被重画打断。 */
              if (!box.querySelector('#imPrevList')) {
                var replace = res && res.kind === 'xuzika'
                  ? '<div class="lib-altrow"><button class="lib-altbtn" type="button" id="imReplace">整库替换：先自动备份，再清空现有分组 ›</button></div>'
                  : '';
                box.innerHTML =
                  '<div class="lib-imp-filter">' +
                  '<input class="input lib-imp-q" id="imQ" type="search" value="' + XZ.esc(imQ) + '"' +
                  ' placeholder="搜组名（325 组时用这个）" aria-label="搜要导入的组名" autocomplete="off">' +
                  '<div class="lib-imp-chips" id="imBookChips"></div>' +
                  '<div class="lib-imp-chips" id="imCatChips"></div>' +
                  '</div>' +
                  '<div class="xp-tools"><span class="xp-sum" id="imSum2"></span></div>' +
                  '<div class="lib-mgbar"><button class="pbtn ghost" type="button" id="imAll">全选这些</button>' +
                  '<button class="pbtn ghost" type="button" id="imFlip">反选这些</button>' +
                  '<button class="pbtn ghost" type="button" id="imNew">只选新建</button>' +
                  '<button class="pbtn ghost" type="button" id="imNone">全部清空</button></div>' +
                  '<div class="lib-mgbar"><span class="k">同名怎么处理</span><div class="seg lib-dwsmode" id="imConflict">' +
                  [['merge', '合并'], ['skip', '跳过'], ['replace', '替换']].map(function (o) {
                    return '<button type="button" data-imc="' + o[0] + '"' +
                      (imConflict === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
                  }).join('') + '</div></div>' +
                  '<div id="imPrevList"></div><div id="imMoreWrap"></div>' + replace;
                var qEl = bd.querySelector('#imQ');
                qEl.addEventListener('input', function (e) {
                  if (e && e.isComposing) return;
                  imQ = qEl.value;
                  imShown = 200;
                  imPaintRows(res);
                });
                qEl.addEventListener('compositionend', function () {
                  imQ = qEl.value;
                  imShown = 200;
                  imPaintRows(res);
                });
                qEl.addEventListener('keydown', function (e) {
                  if (e.key !== 'Escape' || !qEl.value) return;
                  e.preventDefault();
                  qEl.value = '';
                  imQ = '';
                  imShown = 200;
                  imPaintRows(res);
                });
                bd.querySelector('#imAll').addEventListener('click', function () {
                  imFiltered().forEach(function (e) { imSel[e.idx] = true; });
                  imPaintRows(res);
                });
                bd.querySelector('#imFlip').addEventListener('click', function () {
                  imFiltered().forEach(function (e) { imSel[e.idx] = imSel[e.idx] === false; });
                  imPaintRows(res);
                });
                /* 只选新建：按**整包**算，不受当前筛选影响——
                   并进老组的那些一律不勾，新建的全勾上，一眼就是「这次只加新东西」。 */
                bd.querySelector('#imNew').addEventListener('click', function () {
                  imList.forEach(function (e) { imSel[e.idx] = !imFind(e.g, e.scope); });
                  imPaintRows(res);
                });
                bd.querySelector('#imNone').addEventListener('click', function () {
                  imList.forEach(function (e) { imSel[e.idx] = false; });
                  imPaintRows(res);
                });
                box.querySelectorAll('#imConflict [data-imc]').forEach(function (b) {
                  b.addEventListener('click', function () {
                    imConflict = b.dataset.imc;
                    box.querySelectorAll('#imConflict [data-imc]').forEach(function (x) {
                      x.classList.toggle('on', x === b);
                    });
                    imPaintRows(res);
                  });
                });
                var rep = bd.querySelector('#imReplace');
                if (rep) rep.addEventListener('click', function () { replaceAll(res, rep); });
              }
              imPaintChips(res);
              imPaintRows(res);
            }
            function replaceAll(res, btn) {
              XZ.confirm({
                title: '整库替换字卡',
                body: '会先把当前字卡库下载成一份备份，再清空现有的大众／公用／专属分组与抽屉，' +
                  '然后导入这份包。联系人、聊天、商场等别的内容不受影响。',
                okText: '先备份再替换', danger: true
              }).then(function (yes) {
                if (!yes) return;
                if (btn) btn.disabled = true;
                sum.innerHTML = '正在备份当前字卡…别关页面。';
                Promise.resolve(XZ.io.emit('xuzika', null, null)).then(function (backup) {
                  if (!backup) throw new Error('当前字卡没能导出');
                  var d = new Date();
                  var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
                  var name = '序字卡-整库备份-' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) +
                    '-' + p2(d.getHours()) + p2(d.getMinutes()) + '.json';
                  var done = XZ.download(name, backup, 'application/json');
                  if (done === false) throw new Error('备份文件没写下来，已中止');
                  XZ.clearGroups();
                  imConflict = 'merge';
                  doImport(res, 'all', btn, { replace: true, backup: name });
                }).catch(function (e) {
                  if (btn) btn.disabled = false;
                  sum.innerHTML = '整库替换中止：' + ((e && e.message) || '备份失败');
                });
              });
            }

            function analyze() {
              imResNow = null;
              imPaintOwner(null);
              var res = fileDocx;
              var text = fileDocx ? '' : (fileText || ta.value).trim();
              hideGo();
              imList = [];
              imShown = 200;
              imSel = {};
              imConflict = 'merge';
              imQ = ''; imBook = 'all'; imCat = 'all';
              var prevBox = bd.querySelector('#imPrev');
              if (prevBox) prevBox.innerHTML = '';
              if (!fileDocx) {
                sum.innerHTML = '';
                act.innerHTML = '';
                if (!text) { sum.textContent = '先选一份文件，或把内容贴进来。'; showGo(); return; }
                res = XZ.io.read(text);
              } else {
                sum.innerHTML = '';
                act.innerHTML = '';
              }

              if (res.kind === 'empty') { sum.textContent = '这份是空的。'; showGo(); return; }
              if (res.kind === 'docx' && !fileDocx) {
                sum.textContent = '这是 Word 文档。请用「从本机选一份」重新选择 .docx 文件；粘贴框只收 JSON / TXT 文本。'; showGo(); return;
              }
              if (res.kind === 'bad-json') {
                sum.textContent = '这份 JSON 没解析出来——多半是文件被截断，或者贴进来时少了半个括号。' +
                  '用「从本机选一份」直接读文件，别复制粘贴；' +
                  '若这是分卷备份（part1ofN…partNofN），要把整份的 N 个文件一起选中再读。'; showGo(); return;
              }
              if (res.kind === 'unknown') {
                var ks = (res.detectKeys || []).join('、');
                sum.textContent = '认不出这是什么格式。' +
                  (ks ? '这份文件的顶层字段是：' + ks + '。' : '') +
                  '认的是：序字卡自家、言字卡、mochi 全量、mochi 裸库、TXT（一行一张，【组名】开新组；颜文字 / emoji 按内容归类，单行也收）、Word .docx。'; showGo(); return;
              }

              var gMass = res.groups.mass || [];
              var nPub = res.groups.public.length, nMass = gMass.length, nOwn = res.groups.own.length;
              var html = '认出是 <b>' + res.label + '</b>。';
              if (nMass) html += '<br>大众 ' + nMass + ' 组 · ' + countCards(gMass) + ' 张';
              if (nPub) html += '<br>公用 ' + nPub + ' 组 · ' + countCards(res.groups.public) + ' 张';
              if (nOwn) html += '<br>专属 ' + nOwn + ' 组 · ' + countCards(res.groups.own) + ' 张';
              /* 「我的」册（2026-11-20）：自家包才带这一格 */
              if (res.mine && res.mine.length) {
                var nMine = 0;
                res.mine.forEach(function (g) { nMine += (g.list || []).length; });
                html += '<br>「我的」' + res.mine.length + ' 组 · ' + nMine + ' 张（导进来时一起带上）';
              }
              if (res.needScope) {
                /* 裸库没写落哪一边：先按公用数一遍，报数用；写库时再按选的来 */
                var probe = XZ.io.fromLib(res.lib, 'public');
                res.probe = probe;
                html += '<br>这份没写落哪一本，共 ' + probe.groups.length + ' 组 · ' + countCards(probe.groups) + ' 张，下面选一本放进去。';
              }

              /* 按七类报一遍，再报带字节的量——大包要让人有心理准备。
                 统计要把 probe 也算上，否则裸库这里永远是空的。 */
              var stat = res.groups.public.concat(gMass, res.groups.own);
              if (res.probe) stat = stat.concat(res.probe.groups);
              /* 「我的」册的字节也算进心理准备那一行 */
              if (res.mine && res.mine.length) {
                stat = stat.concat(res.mine.map(function (g) {
                  return { category: g.cat, cards: g.list || [] };
                }));
              }
              var byCat = {}, bytes = 0, nByte = 0, biggest = 0;
              stat.forEach(function (g) {
                (g.cards || []).forEach(function (c) {
                  byCat[g.category] = (byCat[g.category] || 0) + 1;
                  if (typeof c === 'string' && /^data:/i.test(c)) {
                    bytes += c.length;
                    nByte++;
                    if (c.length > biggest) biggest = c.length;
                  }
                });
              });
              var catBits = XZ.LIVE_CATS.filter(function (c) { return byCat[c]; })
                .map(function (c) { return c + ' ' + byCat[c]; });
              if (catBits.length) html += '<br>' + catBits.join(' · ');
              if (nByte) {
                html += '<br>其中 ' + nByte + ' 张带字节，约 ' + (bytes / 1048576).toFixed(1) + ' MB，' +
                  '导入时要一张张存进本机，慢一点是正常的。';
                if (biggest > 6 * 1024 * 1024) html += '<br>⚠ 有单张超过 6 MB，那一张会跳过（太大，浏览器扛不住）。';
              }
              var skip = XZ.io.skipText(res.skipped);
              if (skip) html += '<br>另有 ' + skip;
              sum.innerHTML = html;

              /* 预览：按包里顺序列组，勾中的才导入；同名标记跟着冲突策略走。 */
              imList = [];
              if (res.needScope) {
                (res.probe ? res.probe.groups : []).forEach(function (g, i) {
                  imList.push({ g: g, scope: '', idx: i });
                });
              } else {
                ['mass', 'public', 'own'].forEach(function (sc) {
                  (res.groups[sc] || []).forEach(function (g) {
                    imList.push({ g: g, scope: sc, idx: imList.length });
                  });
                });
              }
              renderPrev(res);

              /* 大包别把一坨 base64 留在输入框里：已经读进内存了，框里收起来 */
              if (text.length > 200000) {
                ta.value = '';
                ta.placeholder = '内容已读入（' + (text.length / 1048576).toFixed(1) + ' MB），改这份内容请重新选文件';
                ta.hidden = true;
              }

              if (res.needScope) {
                act.innerHTML =
                  '<button class="pbtn" type="button" data-sc="mass">导到大众</button>' +
                  '<button class="pbtn ghost" type="button" data-sc="public">导到公用</button>' +
                  '<button class="pbtn ghost" type="button" data-sc="own">导到专属</button>';
              } else {
                act.innerHTML = '<button class="pbtn" type="button" data-sc="all">导进来</button>';
              }
              act.querySelectorAll('[data-sc]').forEach(function (b) {
                b.addEventListener('click', function () {
                  doImport(res, b.dataset.sc, b);
                });
              });
            }

            function doImport(res, mode, btn, opts) {
              opts = opts || {};
              var list = [], cid = imOwnerCid();
              /* 专属归属（2026-12-31）：自家包原样保留每组的 contactId（merge 里
                 preserveOwners 只认现存联系人）；外部包若带的编号正好是这里的单聊
                 联系人就用它，否则落「专属字卡绑给谁」所选那位，不再 silent 用当前会话。 */
              function ownOwnerOf(g) {
                if (res.kind === 'xuzika') return g.contactId || '';
                if (g && g._importOwner && imOwnerExists(g._importOwner)) return g._importOwner;
                /* 裸库的 fromLib 会重建一组对象：按组名+分类找回预览里逐组选的绑定。 */
                if (g && res.needScope) {
                  for (var k = 0; k < imList.length; k++) {
                    var e = imList[k];
                    if (e.g && e.g.name === g.name && e.g.category === g.category &&
                        e.g._importOwner && imOwnerExists(e.g._importOwner)) return e.g._importOwner;
                  }
                }
                return imAliasOwner(g);
              }
              if (res.needScope) {
                var got = XZ.io.fromLib(res.lib, mode === 'own' ? 'own' : 'public');
                res.skipped = got.skipped;
                list = got.groups.map(function (g) {
                  return { name: g.name, category: g.category, scope: mode,
                    contactId: mode === 'own' ? ownOwnerOf(g) : '', cards: g.cards, ask: false };
                });
              } else if (mode === 'public' || mode === 'mass' || mode === 'own') {
                list = (res.groups[mode] || []).map(function (g) {
                  return { name: g.name, category: g.category, scope: mode,
                    contactId: mode === 'own' ? ownOwnerOf(g) : '', cards: g.cards, ask: g.ask };
                });
              } else {
                list = res.groups.public.concat(res.groups.mass || [], res.groups.own).map(function (g) {
                  var sc = g.scope === 'own' ? 'own' : (g.scope === 'mass' ? 'mass' : 'public');
                  return {
                    name: g.name, category: g.category,
                    scope: sc,
                    contactId: sc === 'own' ? ownOwnerOf(g) : '',
                    cards: g.cards, ask: g.ask,
                    offCards: g.offCards || [], offFor: g.offFor || []
                  };
                });
              }

              /* 只导预览里勾中的组：imList 与 list 是同一顺序。 */
              var picked = [];
              list.forEach(function (g, i) { if (imSel[i] !== false) picked.push(g); });
              if (!picked.length) {
                if (btn) btn.disabled = false;
                XZ.toast('一组都没勾');
                return;
              }
              list = picked;

              /* 带字节的卡要一张张落库：先把进度支起来，否则大包会像卡死 */
              var nByte = 0;
              list.forEach(function (g) {
                (g.cards || []).forEach(function (c) {
                  if (typeof c === 'string' && /^data:/i.test(c)) nByte++;
                });
              });
              act.innerHTML = '';
              if (btn) { btn.disabled = true; btn.textContent = nByte ? '存图 0/' + nByte : '正在写…'; }
              var head = opts.replace ? ('已备份为 ' + XZ.esc(opts.backup || '') + '；') : '';
              sum.innerHTML = head + (nByte
                ? '正在把 ' + nByte + ' 张图音存进本机，一张张来，别关页面。'
                : '正在写…');

              /* 让上面这两行先画出来，再开始同步遍历（几千张卡时那一步也会卡一下） */
              setTimeout(function () {
                var r = XZ.io.merge(list, {
                  contactId: cid,
                  preserveOwners: res.kind === 'xuzika',
                  /* external 包：list 里未识别归属的专属组已填成所选联系人，若还带
                     别站编号 merge 只看 preserveOwners=false 会落 contactId（所选）。 */
                  conflict: imConflict,
                  onProgress: function (d, t) {
                    if (btn) btn.textContent = '存图 ' + d + '/' + t;
                    if (sum) sum.innerHTML = '正在存第 ' + d + ' / ' + t + ' 张…别关页面。';
                  }
                });
                /* 「我的」册跟在字卡库后面落（2026-11-20）：只在「导进来」整包模式下带 */
                if (res.mine && res.mine.length && mode === 'all') {
                  r = Promise.resolve(r).then(function (out0) {
                    return XZ.io.mergeMine(res.mine, {
                      onProgress: function (d, t) {
                        if (btn) btn.textContent = '存图 ' + d + '/' + t;
                        if (sum) sum.innerHTML = '正在存「我的」第 ' + d + ' / ' + t + ' 张…别关页面。';
                      }
                    }).then(function (mout) {
                      return {
                        added: out0.added + mout.added,
                        made: out0.made,
                        dropped: out0.dropped + mout.dropped,
                        mineAdded: mout.added,
                        ids: out0.ids,
                        newIds: out0.newIds
                      };
                    });
                  });
                }
                /* 抽屉最后落：组都已经写进去，才能按名字找回新 id（2026-12-04）。 */
                if (res.drawers && res.kind === 'xuzika' && mode === 'all') {
                  r = Promise.resolve(r).then(function (out0) {
                    var dn = XZ.io.mergeDrawers(res.drawers, {
                      preserveOwners: true, contactId: cid
                    });
                    if (dn) out0.drawers = dn;
                    return out0;
                  });
                }
                Promise.resolve(r).then(function (out) {
                  libImpSave(out);
                  XZ.closeSheet();
                  st.scope = (mode === 'own' || mode === 'mass' || mode === 'public') ? mode : st.scope;
                  st.gid = null;
                  paint();
                  var skip = XZ.io.skipText(res.skipped);
                  var bits = [];
                  if (out.added) bits.push('加了 ' + out.added + ' 张');
                  if (out.mineAdded) bits.push('「我的」添了 ' + out.mineAdded + ' 张');
                  if (out.made) bits.push('新开 ' + out.made + ' 组');
                  if (out.skipped) bits.push('跳过 ' + out.skipped + ' 组同名');
                  if (out.replaced) bits.push('替换 ' + out.replaced + ' 组');
                  if (out.drawers) bits.push('恢复 ' + out.drawers + ' 个抽屉');
                  if (out.dropped) bits.push(out.dropped + ' 张太大没存下');
                  if (skip) bits.push(skip);
                  XZ.toast(bits.length ? bits.join('，') : '没有新的卡');
                }).catch(function (e) {
                  XZ.closeSheet();
                  XZ.toast('导入中断：' + ((e && e.message) || '未知错误'));
                });
              }, 30);
            }
          });
      }

      function countCards(list) {
        var n = 0;
        (list || []).forEach(function (g) { n += (g.cards || []).length; });
        return n;
      }

      /* ---------- 导出 ----------
         2026-12-01（用户：「导出序字卡 json 数据是默认的功能，导成其他网站字卡库的格式才要分开」）：
         自家 JSON 是默认动作——⋯ 里「导出字卡」点一下直接出包，不再先挑格式；
         转给别的站的格式收进第二层 openExportFormats()，两件事不混在一个面板里。 */
      /* 字卡库自己的「上次导出」记号：只认自家 JSON 那一发（转格式多半是拿去分享，
         不代表备份）；记在本机 localStorage，不进 data、不随导出走。 */
      function cardExportText() {
        var t = 0;
        try { t = +(localStorage.getItem('xz-card-export-at') || 0); } catch (e) { t = 0; }
        if (!t || !isFinite(t)) return '还没导出过';
        var d0 = new Date(t);
        d0.setHours(0, 0, 0, 0);
        var days = Math.floor((Date.now() - d0.getTime()) / 86400000);
        if (days <= 0) return '上次导出：今天';
        if (days === 1) return '上次导出：昨天';
        if (days < 30) return '上次导出：' + days + ' 天前';
        return '上次导出：' + (d0.getMonth() + 1) + ' 月 ' + d0.getDate() + ' 日';
      }
      function cardExportMark() {
        try { localStorage.setItem('xz-card-export-at', String(Date.now())); } catch (e) {}
      }

      function exportDefault(btn, pick) {
        XZ.busy(btn, true);
        /* 自家包默认整本带走（公用＋专属＋「我的」），与当前停在哪一本无关；
           导出面板勾了组就只写勾上的那些（pick，见 js/cardio.js 的 emit）。 */
        Promise.resolve(XZ.io.emit('xuzika', null, pick || null)).then(function (text) {
          XZ.busy(btn, false);
          if (!text) { XZ.toast('没有可导出的字卡'); return; }
          var name = XZ.io.filename('xuzika');
          var done = XZ.download(name, text, XZ.io.mime('xuzika'));
          if (done !== false) cardExportMark();
          XZ.closeSheet();
          XZ.toast(done === false ? '导出没写成，再试一次。' : '已导出 ' + name);
        }).catch(function (e) {
          XZ.busy(btn, false);
          XZ.toast('导出中断：' + ((e && e.message) || '未知错误'));
        });
      }

      /* ---------- 导出字卡：勾书 / 抽屉 / 单卡（2026-12-03 / 2026-12-04） ----------
         两种勾选并存：
           sel[gid]        ＝整组带走（抽屉里勾「整组」、或手动勾组行）
           cardSel[gid][t] ＝只挑这一组里的某几张（抽屉里的「单卡」条目）
         导出以组为单位写包，但一组可以只带部分卡（pick.cards）。 */
      function openExport() {
        var all = XZ.groups();
        var mineG = XZ.myStkGroups ? (XZ.myStkGroups() || []) : [];
        var mineN = mineG.reduce(function (n, g) { return n + ((g.list || []).length); }, 0);
        if (!all.length && !mineN) { XZ.toast('库里还没有字卡'); return; }

        var sel = {};
        /* 私密册与秘密主题默认不勾：导出全选＝把秘密册交出去。 */
        all.forEach(function (g) { sel[g.id] = !(g.private || g.theme === 'secret'); });
        var cardSel = {};
        var mineOn = mineN > 0;
        var gq = '';

        var scopes = ['mass', 'public', 'own'];
        var byScope = { mass: [], public: [], own: [] };
        all.forEach(function (g) { byScope[scopeOf(g)].push(g); });
        function groupsOf(scope) { return byScope[scope] || []; }
        function groupById(gid) { return XZ.groupById(gid); }

        /* 专属抽屉按联系人各一本：先列出库里出现过的归属人。 */
        function ownCids() {
          var out = [], seen = {};
          groupsOf('own').forEach(function (g) {
            var cid = g.contactId || '';
            if (!cid || seen[cid]) return;
            seen[cid] = 1;
            out.push(cid);
          });
          return out;
        }
        function groupsForDrawer(scope, cid) {
          if (scope !== 'own') return groupsOf(scope);
          return groupsOf('own').filter(function (g) { return (g.contactId || '') === (cid || ''); });
        }
        /* 一个抽屉实际牵到哪些整组与单卡（只认库里真有的组）。 */
        var refCache = {};
        function drawerRefs(scope, cid, d) {
          var key = scope + '|' + (cid || '') + '|' + d.id;
          if (refCache[key]) return refCache[key];
          var pool = groupsForDrawer(scope, cid), byId = {};
          pool.forEach(function (g) { byId[g.id] = g; });
          var gids = [], cards = [];
          if (d.all) {
            gids = pool.map(function (g) { return g.id; });
          } else {
            (d.groups || []).forEach(function (gid) {
              if (byId[gid] && gids.indexOf(gid) < 0) gids.push(gid);
            });
            (d.cards || []).forEach(function (x) {
              if (!byId[x.g] || gids.indexOf(x.g) >= 0) return;
              if (!cards.some(function (y) { return y.g === x.g && y.t === x.t; })) {
                cards.push({ g: x.g, t: x.t });
              }
            });
          }
          var out = { gids: gids, cards: cards };
          refCache[key] = out;
          return out;
        }
        var dnameMap = {};
        function addDname(scope, gid, name) {
          var k = scope + '|' + gid;
          var arr = dnameMap[k] || (dnameMap[k] = []);
          if (arr.indexOf(name) < 0) arr.push(name);
        }
        function buildNames(scope, cid) {
          XZ.drawerCfg(scope, cid).list.forEach(function (d) {
            if (d.all) return;
            var refs = drawerRefs(scope, cid, d);
            refs.gids.forEach(function (gid) { addDname(scope, gid, d.name); });
            refs.cards.forEach(function (x) { addDname(scope, x.g, d.name); });
          });
        }
        scopes.forEach(function (s) {
          if (s === 'own') ownCids().forEach(function (cid) { buildNames(s, cid); });
          else buildNames(s, '');
        });
        function drawerNamesOf(scope, gid) { return dnameMap[scope + '|' + gid] || []; }

        /* 勾选状态：整组 / 部分单卡 / 没勾 */
        function gstate(gid) {
          if (sel[gid]) return 'all';
          var m = cardSel[gid];
          return (m && Object.keys(m).length) ? 'part' : 'none';
        }
        function clearGroup(gid) { delete sel[gid]; delete cardSel[gid]; }
        function setWhole(gid) { sel[gid] = true; delete cardSel[gid]; }
        function addCard(gid, t) {
          if (sel[gid]) return;
          var g = groupById(gid);
          if (!g || (g.cards || []).indexOf(t) < 0) return;
          (cardSel[gid] = cardSel[gid] || {})[t] = true;
        }
        function removeCard(gid, t) {
          if (sel[gid]) {
            var g = groupById(gid);
            if (!g) return;
            delete sel[gid];
            var m = cardSel[gid] = {};
            (g.cards || []).forEach(function (c) { if (c !== t) m[c] = true; });
            if (!Object.keys(m).length) delete cardSel[gid];
            return;
          }
          var mm = cardSel[gid];
          if (!mm) return;
          delete mm[t];
          if (!Object.keys(mm).length) delete cardSel[gid];
        }
        function refState(refs) {
          var total = 0, on = 0;
          refs.gids.forEach(function (gid) { total++; if (sel[gid]) on++; });
          refs.cards.forEach(function (x) {
            total++;
            if (sel[x.g] || (cardSel[x.g] && cardSel[x.g][x.t])) on++;
          });
          return { total: total, on: on };
        }
        function applyRefs(refs, on) {
          if (on) {
            refs.gids.forEach(setWhole);
            refs.cards.forEach(function (x) { addCard(x.g, x.t); });
          } else {
            refs.gids.forEach(clearGroup);
            refs.cards.forEach(function (x) { removeCard(x.g, x.t); });
          }
        }
        function bookState(scope) {
          var list = groupsOf(scope);
          var allOn = list.length > 0 && list.every(function (g) { return gstate(g.id) === 'all'; });
          var anyOn = list.some(function (g) { return gstate(g.id) !== 'none'; });
          return { all: allOn, any: anyOn, n: list.length };
        }

        function bookCounts(scope) {
          var n = 0;
          groupsOf(scope).forEach(function (g) { n += (g.cards || []).length; });
          return { cards: n, groups: groupsOf(scope).length };
        }
        function groupRowHtml(g) {
          var scope = scopeOf(g);
          var st = gstate(g.id);
          var who = scope === 'own'
            ? (ownerNameOf(g.contactId) ? '@' + ownerNameOf(g.contactId) : '未绑定')
            : '';
          var dns = drawerNamesOf(scope, g.id).slice(0, 2);
          var meta = [g.category, (g.cards || []).length + ' 张'];
          if (g.theme && XZ.CARD_THEME_NAME && XZ.CARD_THEME_NAME[g.theme]) meta.push(XZ.CARD_THEME_NAME[g.theme]);
          else if (g.private) meta.push('私密');
          if (who) meta.push(who);
          if (dns.length) meta.push('屉：' + dns.join('、'));
          if (g.off) meta.push('已停用');
          if (st === 'part') meta.push('挑 ' + Object.keys(cardSel[g.id] || {}).length + ' 张');
          return '<label class="xp-row" data-g="' + XZ.esc(g.id) + '">' +
            '<input type="checkbox" class="xp-ck"' + (st === 'all' ? ' checked' : '') + '>' +
            '<span class="xp-k">' + XZ.esc(g.name) + '<small>' + XZ.esc(meta.join(' · ')) + '</small></span></label>';
        }
        function drawerChipsHtml(scope) {
          var list = groupsOf(scope);
          var st0 = bookState(scope);
          var html = '<button class="xp-dw' + (st0.all ? ' on' : (st0.any ? ' part' : '')) + '" type="button"' +
            ' data-xall="' + scope + '" aria-label="勾选' + scopeLabel(scope) + '" aria-pressed="' + (st0.all ? 'true' : 'false') + '">' +
            '全部<i>' + list.length + ' 组</i></button>';
          function one(cid) {
            var ownerTag = scope === 'own'
              ? (ownerNameOf(cid) || '未绑定') + ' · ' : '';
            XZ.drawerCfg(scope, cid).list.forEach(function (d) {
              if (d.all) return;
              var refs = drawerRefs(scope, cid, d);
              if (!refs.gids.length && !refs.cards.length) return;
              var s = refState(refs);
              var cls = s.on === 0 ? '' : (s.on === s.total ? ' on' : ' part');
              var fully = s.total > 0 && s.on === s.total;
              html += '<button class="xp-dw' + cls + '" type="button" data-xd="' + XZ.esc(d.id) + '"' +
                ' data-xs="' + scope + '" data-xc="' + XZ.esc(cid) + '"' +
                ' aria-label="按抽屉「' + XZ.esc(d.name) + '」勾选"' + ' aria-pressed="' + (fully ? 'true' : 'false') + '">' +
                XZ.esc(ownerTag + d.name) + '<i>' + s.total + ' 项</i></button>';
            });
          }
          if (scope === 'own') ownCids().forEach(one); else one('');
          return html;
        }
        function sectionHtml(scope) {
          var list = groupsOf(scope);
          if (!list.length) return '';
          var q = gq.trim().toLowerCase();
          var shown = list.filter(function (g) {
            return !q || String(g.name || '').toLowerCase().indexOf(q) >= 0;
          });
          if (!shown.length) return '';
          var c = bookCounts(scope);
          var bs = bookState(scope);
          return '<div class="xp-book">' +
            '<div class="xp-bookhd">' +
            '<button class="xp-bookck' + (bs.all ? ' on' : (bs.any ? ' part' : '')) + '" type="button" data-xb="' + scope + '"' +
            ' aria-label="勾选' + scopeLabel(scope) + '" aria-pressed="' + (bs.all ? 'true' : 'false') + '">' +
            (bs.all ? '✓' : (bs.any ? '–' : '')) + '</button>' +
            '<span class="xp-bookname">' + scopeLabel(scope) + '</span>' +
            '<span class="xp-bookmeta">' + c.cards + ' 张 · ' + c.groups + ' 组</span>' +
            '</div>' +
            '<div class="xp-drawers">' + drawerChipsHtml(scope) + '</div>' +
            '<div class="xp-groups">' + shown.map(groupRowHtml).join('') + '</div>' +
            '</div>';
        }
        function listHtml() {
          var html = scopes.map(sectionHtml).join('');
          return html || '<p class="hint">没有名字带「' + XZ.esc(gq.trim()) + '」的分组。</p>';
        }
        var privateN = all.filter(function (g) { return g.private || g.theme === 'secret'; }).length;

        XZ.sheet('导出字卡',
          '<p class="hint">按书或抽屉快速勾选，再在下面加减某一组；点抽屉会把整组与它挑的单卡一起勾上。导出以分组为单位，单卡只带勾中的那几张。</p>' +
          (privateN ? '<p class="hint">有 ' + privateN + ' 个私密／秘密分组，已默认不勾；要带走时再手动勾上，导出前会再问一次。</p>' : '') +
          '<div class="xp-tools"><span class="xp-sum" id="xpSum"></span>' +
          '<button class="pbtn ghost" type="button" id="xpAll">全选</button>' +
          '<button class="pbtn ghost" type="button" id="xpNone">全不选</button></div>' +
          '<input class="input xp-q" id="xpQ" type="search" placeholder="搜分组名" aria-label="搜分组名" autocomplete="off">' +
          '<div class="xp-list" id="xpList">' + listHtml() + '</div>' +
          (mineN ? '<button class="xp-grow xp-mine' + (mineOn ? ' on' : '') + '" type="button" id="xpMine">' +
            '<span class="xp-ck' + (mineOn ? ' on' : '') + '">' + (mineOn ? '✓' : '') + '</span>' +
            '<span class="xp-k">我的表情包<small>' + mineN + ' 个 · 只在自家包里带走</small></span></button>' : '') +
          '<div class="lib-altrow"><button class="lib-altbtn" type="button" id="xpFmt">导出成别的格式 ›</button></div>',
          function (bd) {
            var sheet = bd.closest('.sheet');
            var sum = bd.querySelector('#xpSum');
            var list = bd.querySelector('#xpList');
            var goBtn = sheet ? sheet.querySelector('#xpGo') : null;
            var mineBtn = bd.querySelector('#xpMine');
            function pick() {
              var ids = [], cards = {};
              all.forEach(function (g) {
                if (sel[g.id]) ids.push(g.id);
                else if (gstate(g.id) === 'part') {
                  var arr = Object.keys(cardSel[g.id] || {}).filter(function (t) {
                    return (g.cards || []).indexOf(t) >= 0;
                  });
                  if (arr.length) cards[g.id] = arr;
                }
              });
              return {
                ids: ids,
                cards: cards,
                /* 库里没有「我的」时照旧带上空的 mine 格（与旧包同一形状）；
                   有这一行才按勾选走。 */
                mine: mineN ? !!mineOn : true
              };
            }
            /* 私密/秘密组被手动勾上时再问一次：这些句子本来不进通用池。 */
            function guardPrivate(p, go) {
              var hit = {};
              (p.ids || []).forEach(function (id) { hit[id] = 1; });
              Object.keys(p.cards || {}).forEach(function (id) { hit[id] = 1; });
              var n = all.filter(function (g) {
                return hit[g.id] && (g.private || g.theme === 'secret');
              }).length;
              if (!n) { go(); return; }
              XZ.confirm({
                title: '这次的导出里有私密分组',
                body: '有 ' + n + ' 个私密／秘密分组在包里：它们本来是只按组抽、不进通用池的，' +
                  '带出去后拿到包的人能看到这些句子。确定要带吗？',
                okText: '仍然导出', danger: true
              }).then(function (yes) { if (yes) go(); });
            }
            function stats() {              var gs = 0, n = 0;
              all.forEach(function (g) {
                var st = gstate(g.id);
                if (st === 'all') { gs++; n += (g.cards || []).length; }
                else if (st === 'part') {
                  var k = Object.keys(cardSel[g.id] || {}).filter(function (t) {
                    return (g.cards || []).indexOf(t) >= 0;
                  }).length;
                  if (k) { gs++; n += k; }
                }
              });
              return { gs: gs, n: n };
            }
            /* 只更新变化的那几行；全表重画留给全选/全不选与搜索。 */
            function refreshRows(gids) {
              var seen = {};
              (gids || []).forEach(function (gid) {
                if (!gid || seen[gid]) return;
                seen[gid] = 1;
                var g = groupById(gid);
                if (!g) return;
                var el = list.querySelector('.xp-row[data-g="' + gid + '"]');
                if (!el) return;
                var tpl = document.createElement('div');
                tpl.innerHTML = groupRowHtml(g);
                var next = tpl.firstElementChild;
                el.parentNode.replaceChild(next, el);
                var ck = next.querySelector('.xp-ck');
                if (ck) ck.indeterminate = gstate(gid) === 'part';
              });
            }
            function syncChrome() {
              list.querySelectorAll('.xp-row').forEach(function (row) {
                var gid = row.getAttribute('data-g');
                var ck = row.querySelector('.xp-ck');
                if (!ck || !gid) return;
                var st = gstate(gid);
                ck.checked = st === 'all';
                ck.indeterminate = st === 'part';
              });
              list.querySelectorAll('[data-xb]').forEach(function (b) {
                var scope = b.getAttribute('data-xb');
                var bs = bookState(scope);
                b.classList.toggle('on', bs.all);
                b.classList.toggle('part', !bs.all && bs.any);
                b.textContent = bs.all ? '✓' : (bs.any ? '–' : '');
                b.setAttribute('aria-pressed', bs.all ? 'true' : 'false');
                b.setAttribute('aria-label', '勾选' + scopeLabel(scope) +
                  (bs.all ? '（已全选）' : (bs.any ? '（已选一部分）' : '（未选）')));
              });
              list.querySelectorAll('[data-xd]').forEach(function (b) {
                var scope = b.getAttribute('data-xs');
                var cid = b.getAttribute('data-xc') || '';
                var did = b.getAttribute('data-xd');
                var d = XZ.drawerById(scope, did, cid);
                if (!d) return;
                var s = refState(drawerRefs(scope, cid, d));
                var fully = s.total > 0 && s.on === s.total;
                b.classList.toggle('on', fully);
                b.classList.toggle('part', !fully && s.on > 0);
                b.setAttribute('aria-pressed', fully ? 'true' : 'false');
              });
              list.querySelectorAll('[data-xall]').forEach(function (b) {
                var scope = b.getAttribute('data-xall');
                var bs = bookState(scope);
                b.classList.toggle('on', bs.all);
                b.classList.toggle('part', !bs.all && bs.any);
                b.setAttribute('aria-pressed', bs.all ? 'true' : 'false');
              });
            }
            function repaintList() {
              var top = list.scrollTop;
              list.innerHTML = listHtml();
              list.scrollTop = top;
              syncChrome();
            }
            function paint() {
              var st = stats();
              var none = !st.gs && !mineOn;
              sum.textContent = none ? '还没勾任何一组'
                : ('已选 ' + st.gs + ' 组 · ' + st.n + ' 张' + (mineOn && !st.gs ? '（只有「我的」表情包）' : ''));
              if (goBtn) {
                goBtn.disabled = none;
                goBtn.textContent = none ? '没有可导出的'
                  : (st.gs ? '导出 · ' + st.gs + ' 组 · ' + st.n + ' 张' : '导出「我的」表情包');
              }
            }
            function toggleMany(ids) {
              var allOn = ids.length && ids.every(function (id) { return sel[id]; });
              ids.forEach(function (id) {
                if (allOn) clearGroup(id); else setWhole(id);
              });
              repaintList();
              paint();
            }
            list.addEventListener('click', function (e) {
              var xb = e.target.closest('[data-xb]');
              if (xb) {
                toggleMany(groupsOf(xb.getAttribute('data-xb')).map(function (g) { return g.id; }));
                return;
              }
              var xa = e.target.closest('[data-xall]');
              if (xa) {
                toggleMany(groupsOf(xa.getAttribute('data-xall')).map(function (g) { return g.id; }));
                return;
              }
              var xd = e.target.closest('[data-xd]');
              if (xd) {
                var scope = xd.getAttribute('data-xs');
                var cid = xd.getAttribute('data-xc') || '';
                var d = XZ.drawerById(scope, xd.getAttribute('data-xd'), cid);
                if (!d) return;
                var refs = drawerRefs(scope, cid, d);
                var s = refState(refs);
                applyRefs(refs, !(s.total > 0 && s.on === s.total));
                refreshRows(refs.gids.concat(refs.cards.map(function (x) { return x.g; })));
                syncChrome();
                paint();
              }
            });
            /* 组行仍是原生 checkbox（老量具与无障碍都认它）：
               只改这一行与合计，不整表重画——大库上千组也不卡。 */
            list.addEventListener('change', function (e) {
              var row = e.target && e.target.closest ? e.target.closest('.xp-row') : null;
              if (!row || !e.target.classList || !e.target.classList.contains('xp-ck')) return;
              var gid = row.getAttribute('data-g');
              if (!gid) return;
              if (e.target.checked) setWhole(gid); else clearGroup(gid);
              refreshRows([gid]);
              syncChrome();
              paint();
            });
            var qEl = bd.querySelector('#xpQ');
            if (qEl) qEl.addEventListener('input', function () { gq = qEl.value; repaintList(); });
            if (mineBtn) mineBtn.addEventListener('click', function () {
              mineOn = !mineOn;
              mineBtn.classList.toggle('on', mineOn);
              mineBtn.querySelector('.xp-ck').classList.toggle('on', mineOn);
              mineBtn.querySelector('.xp-ck').textContent = mineOn ? '✓' : '';
              paint();
            });
            bd.querySelector('#xpAll').addEventListener('click', function () {
              all.forEach(function (g) { setWhole(g.id); });
              mineOn = mineN > 0;
              repaintList();
              if (mineBtn) {
                mineBtn.classList.add('on');
                mineBtn.querySelector('.xp-ck').classList.add('on');
                mineBtn.querySelector('.xp-ck').textContent = '✓';
              }
              paint();
            });
            bd.querySelector('#xpNone').addEventListener('click', function () {
              sel = {};
              cardSel = {};
              mineOn = false;
              repaintList();
              if (mineBtn) {
                mineBtn.classList.remove('on');
                mineBtn.querySelector('.xp-ck').classList.remove('on');
                mineBtn.querySelector('.xp-ck').textContent = '';
              }
              paint();
            });
            bd.querySelector('#xpFmt').addEventListener('click', function () {
              var p = pick();
              guardPrivate(p, function () {
                XZ.closeSheet();
                openExportFormats(p);
              });
            });
            if (goBtn) goBtn.addEventListener('click', function () {
              var p = pick();
              if (!p.ids.length && !Object.keys(p.cards).length && !p.mine) { XZ.toast('一句都没勾'); return; }
              guardPrivate(p, function () { exportDefault(goBtn, p); });
            });
            syncChrome();
            paint();
          },
          { full: true, foot: '<button class="pbtn wide xpg" type="button" id="xpGo"></button>' });
      }

      function openExportFormats(pick) {
        var pickedN = pick
          ? ((pick.ids || []).length + Object.keys(pick.cards || {}).length)
          : 0;
        if (pick && !pickedN) {
          XZ.toast('先勾上至少一组，再转别的格式');
          return;
        }
        var n = XZ.groups().length, np = scopeTotal('public'), nm = scopeTotal('mass'), no = scopeTotal('own');
        var partial = !!(pick && pickedN < n);
        XZ.sheet('导出成别的格式',
          '<p class="hint">' + (partial
            ? '只导出刚才勾选的 ' + pickedN + ' 组；'
            : '') +
          '序字卡自己的 JSON 是默认：在 ⋯ 里「导出字卡」点一下就有，不用挑格式。' +
          '这里是转给别的站用的，库里现在 ' + n + ' 组（大众 ' + nm + ' 张 · 公用 ' + np + ' 张 · 专属 ' + no + ' 张）；' +
          '七类全带，表情包／图片／语音会把字节一起写进包里，文件会大一些。</p>' +

          '<div class="lib-ghd">按类型分桶的那种</div>' +
          '<div class="row"><span class="k">全量<small>公用＋专属一起，连每位归属一块儿带走</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-full">导出</button></div>' +
          '<div class="row"><span class="k">单库 · 公用<small>公用与大众两本（都人人可用）</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-pub">导出</button></div>' +
          '<div class="row"><span class="k">单库 · 专属<small>只有专属那一本</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="mochi-own">导出</button></div>' +

          '<div class="lib-ghd">按组的那种</div>' +
          '<div class="row"><span class="k">言字卡<small>内容跟「序字卡」一模一样，只去掉外层那个 app 标记</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="ordinal">导出</button></div>' +

          '<div class="lib-ghd">只要字</div>' +
          '<div class="row"><span class="k">TXT<small>【组名】一行开一组；图与音写不进去</small></span>' +
          '<button class="pbtn ghost" type="button" data-x="txt">导出</button></div>',
          function (bd) {
            bd.querySelectorAll('[data-x]').forEach(function (b) {
              b.addEventListener('click', function () {
                var kind = b.dataset.x;
                XZ.busy(b, true);
                Promise.resolve(XZ.io.emit(kind, st.scope, pick || null)).then(function (text) {
                  XZ.busy(b, false);
                  if (!text) { XZ.toast('没有可导出的字卡'); return; }
                  var name = XZ.io.filename(kind, st.scope);
                  var done = XZ.download(name, text, XZ.io.mime(kind));
                  XZ.closeSheet();
                  XZ.toast(done === false ? '导出没写成，再试一次。' : '已导出 ' + name);
                }).catch(function (e) {
                  XZ.busy(b, false);
                  XZ.toast('导出中断：' + ((e && e.message) || '未知错误'));
                });
              });
            });
          });
      }

      /* ---------- 停用管理（2027-01-01） ----------
         用户：「实际现在字卡库 UI 使用还是很不方便」。
         以前找停用的组/卡要：列表筛选 → 进组 → 只看停用 → 点卡 → 点开关；
         权限又要去 ⋯ → 管理分组 → 搜索 → 设置。现在列表一按「停用管理」打开
         整本清单：上面是停用/含停用卡的分组（恢复整组 / 看停用卡 / 设置直通权限），
         下面是单张停用的字卡（一行一键恢复），带搜索框，整本跨分类跨抽屉都列出来。 */
      function openOffManage() {
        var scope = st.scope;
        var q = '';
        function norm(s) {
          var v = String(s == null ? '' : s).toLowerCase();
          return (XZ.lang && XZ.lang.norm) ? XZ.lang.norm(v) : v;
        }
        function offGroups() {
          return XZ.groups().filter(function (g) {
            return scopeOf(g) === scope && groupHasOff(g);
          });
        }
        function offCards() {
          var out = [];
          XZ.groups().forEach(function (g) {
            if (scopeOf(g) !== scope) return;
            (g.cards || []).forEach(function (c, i) {
              if (XZ.cardIsOff(g, c)) out.push({ g: g, c: c, i: i, label: libCardLabel(g, c, i) });
            });
          });
          return out;
        }
        function gRow(g) {
          var offN = groupOffCardN(g);
          var bits = [g.category, (g.cards || []).length + ' 张'];
          if (g.off) bits.push('整组已停用');
          if (offN) bits.push(offN + ' 张单卡停用');
          return '<div class="lib-omrow" data-omg="' + XZ.esc(g.id) + '">' +
            '<span class="lib-ommain"><b>' + XZ.esc(g.name) + '</b><small>' + XZ.esc(bits.join(' · ')) + '</small></span>' +
            '<span class="lib-omacts">' +
            (g.off
              ? '<button class="pbtn ghost" type="button" data-om="restoreg">恢复整组</button>'
              : '<button class="pbtn ghost" type="button" data-om="offcards">看停用卡</button>') +
            '<button class="pbtn ghost" type="button" data-om="set">设置</button>' +
            '</span></div>';
        }
        function cRow(x) {
          var bits = ['@' + x.g.name, x.g.category, (x.i + 1) + ' 号'];
          if (x.g.off) bits.push('整组停用中');
          return '<div class="lib-omrow" data-omc="' + XZ.esc(x.g.id) + '" data-omt="' + XZ.esc(x.c) + '">' +
            '<span class="lib-ommain"><b>' + XZ.esc(x.label) + '</b><small>' + XZ.esc(bits.join(' · ')) + '</small></span>' +
            '<span class="lib-omacts">' +
            '<button class="pbtn ghost" type="button" data-om="restorec">恢复</button>' +
            '</span></div>';
        }
        function draw(bd) {
          var qq = norm(q.trim());
          var allG = offGroups(), allC = offCards();
          var gs = allG.filter(function (g) {
            if (!qq) return true;
            if (norm(g.name).indexOf(qq) >= 0) return true;
            return (g.cards || []).some(function (c, i) {
              return XZ.cardIsOff(g, c) && norm(libCardLabel(g, c, i)).indexOf(qq) >= 0;
            });
          });
          var cs = allC.filter(function (x) {
            if (!qq) return true;
            return norm(x.label).indexOf(qq) >= 0 || norm(x.g.name).indexOf(qq) >= 0;
          });
          var gBox = bd.querySelector('#omGroups');
          var cBox = bd.querySelector('#omCards');
          var gN = bd.querySelector('#omGN'), cN = bd.querySelector('#omCN');
          if (gN) gN.textContent = String(gs.length);
          if (cN) cN.textContent = String(cs.length);
          if (gBox) gBox.innerHTML = gs.length ? gs.map(gRow).join('')
            : '<p class="hint lib-omempty">' + (qq ? '没有名字或字卡带「' + XZ.esc(q.trim()) + '」的停用分组。' : '这一本没有停用或含停用字卡的分组。') + '</p>';
          if (cBox) cBox.innerHTML = cs.length ? cs.map(cRow).join('')
            : '<p class="hint lib-omempty">' + (qq ? '没有带「' + XZ.esc(q.trim()) + '」的停用字卡。' : '这一本没有单张停用的字卡。') + '</p>';
        }
        XZ.sheet('停用管理（' + scopeShort(scope) + '）',
          '<p class="hint">这一本里停用的分组与单卡都在这里（跨分类、跨抽屉）。点「恢复整组」立刻可用，' +
          '点「设置」改这一组的权限（按人禁用／绑给谁／主题册／私密册）；单张停用的字卡一行一键恢复。</p>' +
          '<input class="input lib-dwq" id="omQ" type="search" placeholder="搜组名或字卡内容" aria-label="搜停用项目" autocomplete="off">' +
          '<div class="lib-omhd">停用的分组<i id="omGN">0</i></div>' +
          '<div id="omGroups"></div>' +
          '<div class="lib-omhd">单张停用的字卡<i id="omCN">0</i></div>' +
          '<div id="omCards"></div>',
          function (bd) {
            var qEl = bd.querySelector('#omQ');
            draw(bd);
            if (qEl) qEl.addEventListener('input', function () {
              q = qEl.value;
              draw(bd);
            });
            bd.addEventListener('click', function (e) {
              var btn = e.target.closest && e.target.closest('[data-om]');
              if (!btn) return;
              var act = btn.dataset.om;
              if (act === 'restoreg') {
                var grow = btn.closest('[data-omg]');
                var g0 = XZ.groupById(grow && grow.dataset.omg);
                if (!g0 || !g0.off) return;
                XZ.setGroup(g0.id, { off: false });
                XZ.toast('已恢复「' + g0.name + '」');
                draw(bd);
                paint();
                return;
              }
              if (act === 'set') {
                var grow2 = btn.closest('[data-omg]');
                var g2 = XZ.groupById(grow2 && grow2.dataset.omg);
                if (!g2) return;
                XZ.closeSheet();
                openGroupSet(g2);
                return;
              }
              if (act === 'offcards') {
                var grow3 = btn.closest('[data-omg]');
                var g3 = XZ.groupById(grow3 && grow3.dataset.omg);
                if (!g3) return;
                XZ.closeSheet();
                st.scope = scopeOf(g3);
                st.cat = g3.category;
                st.gid = g3.id;
                st.offOnly = true;
                st.q = '';
                paint();
                return;
              }
              if (act === 'restorec') {
                var crow = btn.closest('[data-omc]');
                if (!crow) return;
                var g4 = XZ.groupById(crow.dataset.omc);
                var t4 = crow.dataset.omt;
                if (!g4) return;
                var ok4 = XZ.setCardOff(g4.id, t4, false);
                if (!ok4) return;
                XZ.toast(g4.off ? '已打开这一张；这一组还停用着，恢复整组后 TA 才抽得到' : '已恢复这一张');
                draw(bd);
                paint();
                return;
              }
            });
          });
      }

      /* ---------- 管理分组（2026-12-01，照言字卡同日那版移植） ----------
         病根＝改名只藏在「进组后点组名」一处，删组要进组再开设置，
         屏上没有任何一处能总览「我有哪些组、各归谁」。这里一张册子列全：
         行内改名（input 就地改）、停用／恢复、删除（确认），底部留新建。 */
      function openGrpManage() {
        var q = '', sort = 'default', batch = false, onlyOff = false, picked = {};

        function mq(s) {
          var v = String(s == null ? '' : s).toLowerCase();
          return (XZ.lang && XZ.lang.norm) ? XZ.lang.norm(v) : v;
        }
        function baseList() {
          return XZ.groups().filter(function (g) { return scopeOf(g) === st.scope; });
        }
        function listed() {
          var base = baseList();
          var order = {};
          base.forEach(function (g, i) { order[g.id] = i; });
          var qq = mq(q.trim());
          var list = base.filter(function (g) {
            if (onlyOff && !groupHasOff(g)) return false;
            return !qq || mq(g.name).indexOf(qq) >= 0;
          });
          if (sort === 'name') {
            list.sort(function (a, b) {
              return String(a.name || '').localeCompare(String(b.name || '')) || (order[a.id] - order[b.id]);
            });
          } else if (sort === 'count') {
            list.sort(function (a, b) {
              return ((b.cards || []).length - (a.cards || []).length) || (order[a.id] - order[b.id]);
            });
          } else {
            list.sort(function (a, b) { return order[a.id] - order[b.id]; });
          }
          return list;
        }
        function selected() {
          return baseList().filter(function (g) { return !!picked[g.id]; });
        }
        function rowHtml(g) {
          var nm = ownerNameOf(g.contactId);
          var offN = groupOffCardN(g);
          var sub = XZ.esc(g.category) + ' · ' + (g.cards || []).length + ' 张' +
            (scopeOf(g) === 'own' ? (nm ? ' · @' + XZ.esc(nm) : ' · <b>未绑定</b>') : '') +
            (g.off ? ' · 已停用' : '') +
            (offN ? ' · ' + offN + ' 张停用' : '');
          return '<div class="row" data-id="' + XZ.esc(g.id) + '">' +
            (batch
              ? '<input type="checkbox" class="xp-ck" data-mgck="' + XZ.esc(g.id) + '"' +
                (picked[g.id] ? ' checked' : '') + ' aria-label="选中「' + XZ.esc(g.name) + '」">'
              : '') +
            '<span class="k">' + XZ.esc(g.name) + '<small>' + sub + '</small></span>' +
            (batch ? '' : '<span class="lib-mg-acts">' +
              '<button class="pbtn ghost" type="button" data-mg="rename">改名</button>' +
              '<button class="pbtn ghost" type="button" data-mg="off">' + (g.off ? '恢复' : '停用') + '</button>' +
              '<button class="pbtn ghost" type="button" data-mg="set">设置</button>' +
              '<button class="pbtn ghost" type="button" data-mg="del">删</button>' +
              '</span>') + '</div>';
        }
        function draw(bd) {
          var list = listed();
          var box = bd.querySelector('#mgList');
          if (!box) return;
          box.innerHTML = list.length
            ? list.map(rowHtml).join('')
            : '<div class="empty">' + (q.trim()
              ? (onlyOff && !baseList().some(function (g) { return groupHasOff(g); })
                ? '这一本没有停用的分组。' : '没有名字带「' + XZ.esc(q.trim()) + '」的分组。')
              : (onlyOff ? '这一本没有停用的分组或含停用字卡的分组。' : '这一本还没有分组。')) + '</div>';
          var bar = bd.querySelector('#mgBatchBar');
          if (bar) {
            bar.hidden = !batch;
            var cnt = bd.querySelector('#mgSelCount');
            if (cnt) cnt.textContent = '已选 ' + selected().length + ' 组';
          }
          if (!list.length && !q.trim()) {
            var nb = box.querySelector('#mgNew');
            if (!nb) {
              box.innerHTML += '<button class="pbtn wide" type="button" id="mgNew">＋ 新建分组</button>';
              box.querySelector('#mgNew').addEventListener('click', function () {
                XZ.closeSheet();
                openNew();
              });
            }
          }
          box.querySelectorAll('[data-mgck]').forEach(function (c) {
            c.addEventListener('change', function () {
              if (c.checked) picked[c.dataset.mgck] = 1;
              else delete picked[c.dataset.mgck];
              var cnt = bd.querySelector('#mgSelCount');
              if (cnt) cnt.textContent = '已选 ' + selected().length + ' 组';
            });
          });
          box.querySelectorAll('[data-mg]').forEach(function (b) {
            b.addEventListener('click', function () {
              var row = b.closest('[data-id]');
              var g = XZ.groupById(row && row.getAttribute('data-id'));
              if (!g) return;
              var act = b.dataset.mg;
              if (act === 'off') {
                XZ.setGroup(g.id, { off: !g.off });
                XZ.toast(!g.off ? '已恢复「' + g.name + '」' : '已停用「' + g.name + '」');
                draw(bd);
                return;
              }
              if (act === 'set') {
                XZ.closeSheet();
                var freshSet = XZ.groupById(g.id);
                if (freshSet) openGroupSet(freshSet);
                return;
              }
              if (act === 'del') {
                XZ.confirm({
                  title: '删掉「' + g.name + '」',
                  body: '这一组连同里面的 ' + (g.cards || []).length + ' 张一起没了，收不回来。',
                  okText: '删掉', danger: true
                }).then(function (yes) {
                  if (!yes) return;
                  deleteGroupUndo(g, function () { draw(bd); });
                });
                return;
              }
              /* 改名：k 那块就地换 input，存下落账；Esc／空名不动 */
              if (act === 'rename') {
                var k = row.querySelector('.k');
                if (!k || k.querySelector('input')) return;
                k.innerHTML = '<input class="input lib-mg-name" value="' + XZ.esc(g.name) + '" maxlength="24" aria-label="组名">';
                var inp = k.querySelector('input');
                inp.focus();
                try { inp.select(); } catch (e) {}
                function commit() {
                  var v = inp.value.trim();
                  if (v && v !== g.name) { XZ.setGroup(g.id, { name: v }); XZ.toast('改好了'); }
                  draw(bd);
                }
                inp.addEventListener('keydown', function (e) {
                  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commit(); }
                  if (e.key === 'Escape') { e.preventDefault(); draw(bd); }
                });
                inp.addEventListener('blur', commit);
              }
            });
          });
        }
        /* 合并同名同类：留下的那组收全部卡，其余组删掉；抽屉里的单卡引用转过去。 */
        function mergeSame(bd) {
          var groups = baseList(), map = {};
          groups.forEach(function (g) {
            var key = [g.name, g.category, scopeOf(g), scopeOf(g) === 'own' ? (g.contactId || '') : ''].join('\u0000');
            (map[key] = map[key] || []).push(g);
          });
          var dups = Object.keys(map).map(function (k) { return map[k]; }).filter(function (arr) { return arr.length > 1; });
          if (!dups.length) { XZ.toast('没有同名同类的分组'); return; }
          var n = 0, names = [];
          dups.forEach(function (arr) { n += arr.length - 1; names.push(arr[0].name + '（' + arr.length + ' 组）'); });
          XZ.confirm({
            title: '合并 ' + n + ' 组重复分组',
            body: '同名同类的分组会并进第一组：卡按原文去重，后出现的组删掉；' +
              '抽屉里指向它们的单卡会转到留下的那一组。\n\n' + names.slice(0, 6).join('、') +
              (names.length > 6 ? ' 等' : ''),
            okText: '合并', danger: true
          }).then(function (yes) {
            if (!yes) return;
            dups.forEach(function (arr) {
              var keep = arr[0];
              var merged = (keep.cards || []).slice();
              arr.slice(1).forEach(function (g) { XZ.drawerMoveCardRef(g.id, keep.id, g.cards || []); });
              arr.slice(1).forEach(function (g) {
                (g.cards || []).forEach(function (c) { if (merged.indexOf(c) < 0) merged.push(c); });
              });
              if (merged.length !== (keep.cards || []).length) {
                XZ.setCardBatch([{ id: keep.id, cards: merged }]);
              }
              arr.slice(1).forEach(function (g) { XZ.delGroup(g.id); });
            });
            XZ.toast('合并好了');
            draw(bd);
          });
        }
        function batchDo(bd, action) {
          var sel = selected();
          if (!sel.length) { XZ.toast('先勾上分组'); return; }
          if (action === 'stop' || action === 'start') {
            sel.forEach(function (g) { XZ.setGroup(g.id, { off: action === 'stop' }); });
            XZ.toast(action === 'stop' ? '已停用 ' + sel.length + ' 组' : '已恢复 ' + sel.length + ' 组');
            draw(bd);
            return;
          }
          if (action === 'del') {
            var n = sel.reduce(function (a, g) { return a + (g.cards || []).length; }, 0);
            XZ.confirm({
              title: '删掉 ' + sel.length + ' 组',
              body: '一共 ' + n + ' 张，连同分组一起没了，收不回来。',
              okText: '删掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              sel.forEach(function (g) { XZ.delGroup(g.id); });
              picked = {};
              draw(bd);
            });
          }
        }
        XZ.sheet('管理分组（' + scopeShort(st.scope) + '）',
          '<p class="hint">改名只动组名，里面的字卡照旧；停用的组 TA 抽不到但句子还在。搜「只看停用」可单独找停用分组／含停用字卡的分组，点「设置」改按人禁用、绑给谁、私密册等权限。</p>' +
          '<input class="input lib-dwq" id="mgQ" type="search" placeholder="搜分组名" aria-label="搜分组名" autocomplete="off">' +
          '<div class="lib-mgbar">' +
          '<div class="seg lib-dwsmode" id="mgSort">' +
          '<button type="button" data-mgsort="default" class="on">默认</button>' +
          '<button type="button" data-mgsort="name">名称</button>' +
          '<button type="button" data-mgsort="count">张数</button></div>' +
          '<button class="pbtn ghost' + (onlyOff ? ' on' : '') + '" type="button" id="mgOnlyOff">只看停用</button>' +
          '<button class="pbtn ghost" type="button" id="mgBatch">批量</button>' +
          '<button class="pbtn ghost" type="button" id="mgMerge">合并同名</button>' +
          '</div>' +
          '<div class="lib-mgbar" id="mgBatchBar" hidden>' +
          '<span class="xp-sum" id="mgSelCount">已选 0 组</span>' +
          '<button class="pbtn ghost" type="button" id="mgAll">全选</button>' +
          '<button class="pbtn ghost" type="button" id="mgNone">全不选</button>' +
          '<button class="pbtn ghost" type="button" id="mgStop">停用</button>' +
          '<button class="pbtn ghost" type="button" id="mgStart">恢复</button>' +
          '<button class="pbtn ghost" type="button" id="mgDel">删</button>' +
          '</div>' +
          '<div id="mgList"></div>' +
          '<button class="pbtn wide" type="button" id="mgNew2">＋ 新建分组</button>',
          function (bd) {
            var box = bd.querySelector('#mgList');
            var qEl = bd.querySelector('#mgQ');
            draw(bd);
            if (qEl) qEl.addEventListener('input', function () { q = qEl.value; draw(bd); });
            bd.querySelectorAll('#mgSort [data-mgsort]').forEach(function (b) {
              b.addEventListener('click', function () {
                sort = b.dataset.mgsort;
                bd.querySelectorAll('#mgSort [data-mgsort]').forEach(function (x) {
                  x.classList.toggle('on', x === b);
                });
                draw(bd);
              });
            });
            var onlyOffBtn = bd.querySelector('#mgOnlyOff');
            if (onlyOffBtn) onlyOffBtn.addEventListener('click', function () {
              onlyOff = !onlyOff;
              onlyOffBtn.classList.toggle('on', onlyOff);
              draw(bd);
            });
            var batchBtn = bd.querySelector('#mgBatch');
            if (batchBtn) batchBtn.addEventListener('click', function () {
              batch = !batch;
              batchBtn.classList.toggle('on', batch);
              draw(bd);
            });
            bd.querySelector('#mgMerge').addEventListener('click', function () { mergeSame(bd); });
            bd.querySelector('#mgAll').addEventListener('click', function () {
              listed().forEach(function (g) { picked[g.id] = 1; });
              draw(bd);
            });
            bd.querySelector('#mgNone').addEventListener('click', function () {
              picked = {};
              draw(bd);
            });
            bd.querySelector('#mgStop').addEventListener('click', function () { batchDo(bd, 'stop'); });
            bd.querySelector('#mgStart').addEventListener('click', function () { batchDo(bd, 'start'); });
            bd.querySelector('#mgDel').addEventListener('click', function () { batchDo(bd, 'del'); });
            bd.querySelector('#mgNew2').addEventListener('click', function () {
              XZ.closeSheet();
              openNew();
            });
          });
      }

      /* ---------- 本次导入的组（2026-12-04） ----------
         导入落库后 libImpSave 记下这一回碰到的组；这一层只做「回看与整理」：
         停用/恢复、移到另一本书、删掉本次新建的组。并进老组的组不开放整组删除
         （删了会连老卡一起带走），行上明写「并入」。标记只在本机，不进存档。 */
      /* ---------- 分组长按快捷操作（2026-12-04） ----------
         以前置顶/停用/改书/加抽屉/删除都要先进组 → 设置；组一多就是十几步。
         长按（或桌面右键）直接在列表上开这一层：只做「这一组」的动作，不碰别的组。
         加抽屉只加进**当前亮着的那只**（「全部」本来就含这一组，不给加）。 */
      function openGroupQuick(gid) {
        var g = XZ.groupById(gid);
        if (!g) return;
        var sc = scopeOf(g);
        var cfg = dCfg(st.scope);
        var dw = dById(st.scope, cfg.active);
        /* 专属抽屉是按人各一只的：别人的专属组不能加进「我」这只。 */
        var foreignOwn = sc === 'own' && (g.contactId || '') !== libWho();
        var canDw = !!(dw && !dw.all) && !foreignOwn;
        var inDw = canDw && (dw.groups || []).indexOf(gid) >= 0;
        var dwName = dw ? dw.name : '全部';
        var html =
          '<p class="hint">长按分组（桌面右键）就能开这一层；只动「' + XZ.esc(g.name) + '」这一组。</p>' +
          '<div class="row"><span class="k">进这一组<small>看卡、改句、多选</small></span>' +
          '<button class="pbtn ghost" type="button" id="qkOpen">进去</button></div>' +
          '<div class="row"><span class="k">置顶<small>排在本书分组最前面（只在这台机器上记）</small></span>' +
          '<button class="pbtn ghost" type="button" id="qkPin">' + (libPins[gid] ? '已置顶' : '置顶') + '</button></div>' +
          '<div class="row"><span class="k">给 TA 用<small>停用后这一组不再被抽到，句子还在</small></span>' +
          '<button class="pbtn ghost" type="button" id="qkOff">' + (g.off ? '已停用' : '开着') + '</button></div>' +
          '<div class="row"><span class="k">这本书<small>只改归属，组与卡都不搬家</small></span>' +
          '<div class="seg lib-dwsmode" id="qkScope">' +
          ['mass', 'public', 'own'].map(function (s) {
            return '<button type="button" data-qsc="' + s + '"' + (sc === s ? ' class="on"' : '') + '>' +
              scopeShort(s) + '</button>';
          }).join('') + '</div></div>' +
          '<div class="row"><span class="k">加进抽屉<small>当前：' +
          (foreignOwn ? '这是别人的专属组，加不进「我」这只抽屉'
            : canDw ? '「' + XZ.esc(dwName) + '」' + (inDw ? '（已经在这只里）' : '')
              : '「全部」（本来就含这一组）') +
          '</small></span>' +
          '<button class="pbtn ghost" type="button" id="qkDw"' + (!canDw || inDw ? ' disabled' : '') + '>' +
          (foreignOwn ? '别人的组' : (!canDw ? '全部抽屉' : (inDw ? '已加入' : '加进去'))) + '</button></div>' +
          '<div class="row"><span class="k">这一组的设置<small>绑人、主题册、私密、批量粘贴都在那里</small></span>' +
          '<button class="pbtn ghost" type="button" id="qkSet">设置</button></div>' +
          '<div class="row"><span class="k">删掉这一组<small>连同里面的句子一起没了</small></span>' +
          '<button class="pbtn ghost danger" type="button" id="qkDel">删除</button></div>';
        XZ.sheet('「' + g.name + '」', html, function (bd) {
          bd.querySelector('#qkOpen').addEventListener('click', function () {
            XZ.closeSheet();
            listScroll = bodyEl.scrollTop;
            fromGroup = true;
            st.gid = gid;
            paint();
          });
          bd.querySelector('#qkPin').addEventListener('click', function () {
            if (libPins[gid]) delete libPins[gid]; else libPins[gid] = 1;
            libWritePins();
            XZ.toast(libPins[gid] ? '已置顶' : '已取消置顶');
            XZ.closeSheet();
            paint();
          });
          bd.querySelector('#qkOff').addEventListener('click', function () {
            XZ.setGroup(gid, { off: !XZ.groupById(gid).off });
            XZ.toast(XZ.groupById(gid).off ? '这一组已停用' : '这一组已恢复');
            XZ.closeSheet();
            paint();
          });
          bd.querySelectorAll('#qkScope [data-qsc]').forEach(function (b) {
            b.addEventListener('click', function () {
              var to = b.dataset.qsc;
              if (scopeOf(XZ.groupById(gid)) === to) { XZ.toast('已经在这本书里'); return; }
              XZ.setGroup(gid, { scope: to });
              XZ.toast('已移到' + scopeShort(to) + '字卡');
              XZ.closeSheet();
              paint();
            });
          });
          bd.querySelector('#qkDw').addEventListener('click', function () {
            var now = dCfg(st.scope);
            var d = dById(st.scope, now.active);
            if (!d || d.all) { XZ.toast('「全部」本来就含这一组，不用再加'); return; }
            var next = (d.groups || []).slice();
            if (next.indexOf(gid) >= 0) { XZ.toast('已经在「' + d.name + '」里了'); return; }
            next.push(gid);
            dSet(st.scope, d.id, { groups: next });
            XZ.toast('已加进「' + d.name + '」');
            XZ.closeSheet();
            paint();
          });
          bd.querySelector('#qkSet').addEventListener('click', function () {
            XZ.closeSheet();
            openGroupSet(g);
          });
          bd.querySelector('#qkDel').addEventListener('click', function () {
            XZ.confirm({
              title: '删掉「' + g.name + '」',
              body: '这一组和里面的 ' + (g.cards || []).length + ' 张会一起没掉，收不回来。',
              okText: '删掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              deleteGroupUndo(g, function () {
                XZ.closeSheet();
                paint();
              });
            });
          });
        });
      }

      /* ---------- 跨组查重（2026-12-04） ----------
         组内查重只管一组；这一层管「同一句话散在多个组」：
         当前这本书默认扫，点「三本一起」把大众/公用/专属并进来。
         每句只留**第一处**（按组在存档里的先后 + 卡在原组里的先后），
         其余全部从各自的组里拿掉；写库走 XZ.setCardBatch 一处，撤销走 undoToast。
         图片/语音/表情包的字节钥匙不参与（它们不是「一句话」，同钥匙多半是正常引用）。 */
      function openCrossDup() {
        /* target[k]＝这一句合并后留在哪一组（2026-12-31 用户：「选合并的那个按钮，可以
           选择合并去哪个组，而不是按了就盲去」）。默认第一处所在组，行内下拉可改。 */
        var allBooks = false, q = '', shown = 100, picked = {}, target = {};
        var entries = [], byKey = {};

        function build() {
          var map = {};
          XZ.groups().forEach(function (g) {
            if (!g) return;
            if (!allBooks && scopeOf(g) !== st.scope) return;
            (g.cards || []).forEach(function (c, i) {
              if (typeof c !== 'string') return;
              var t = c.trim();
              if (!t || isMediaRef(t)) return;
              var e = map[t];
              if (!e) e = map[t] = { text: t, occ: [] };
              e.occ.push({ g: g, i: i });
            });
          });
          entries = [];
          byKey = {};
          Object.keys(map).forEach(function (t) {
            var e = map[t], gids = {}, ng = 0;
            e.occ.forEach(function (o) {
              if (!gids[o.g.id]) { gids[o.g.id] = 1; ng++; }
            });
            /* 只在同一组里重复的交给组内「查重」，不重复列在这儿。 */
            if (ng < 2) return;
            e.ng = ng;
            e.k = hashText(t);
            byKey[e.k] = e;
            entries.push(e);
          });
          entries.sort(function (a, b) {
            return (b.ng - a.ng) || a.text.localeCompare(b.text);
          });
        }
        function filtered() {
          var qq = q.trim().toLowerCase();
          if (!qq) return entries;
          return entries.filter(function (e) { return e.text.toLowerCase().indexOf(qq) >= 0; });
        }
        function draw(bd) {
          var list = filtered();
          var listEl = bd.querySelector('#xdList');
          if (!listEl) return;
          if (!list.length) {
            listEl.innerHTML = '<div class="lib-bempty">' +
              (q.trim() ? '没有带「' + XZ.esc(q.trim()) + '」的跨组重复。'
                : (allBooks ? '三本里没有跨组的重复句子。' : '这一本没有跨组的重复句子。')) +
              '</div>';
          } else {
            listEl.innerHTML = list.slice(0, shown).map(function (e) {
              var seen = {}, bits = [], groups = [], tg = target[e.k] || '';
              e.occ.forEach(function (o) {
                if (!seen[o.g.id]) {
                  seen[o.g.id] = 1;
                  groups.push(o.g);
                  bits.push('「' + XZ.esc(o.g.name) + '」' +
                    (allBooks && scopeOf(o.g) !== st.scope ? '（' + scopeShort(scopeOf(o.g)) + '）' : '') +
                    (o.g.off ? '· 停用' : ''));
                }
              });
              if (!groups.some(function (g) { return g.id === tg; })) tg = groups[0] ? groups[0].id : '';
              /* 行内「留：」跟着目标组走：选哪一组、哪一组前面挂「留：」 */
              var ops = groups.map(function (g) {
                return (g.id === tg ? '留：' : '') + '「' + XZ.esc(g.name) + '」' +
                  (allBooks && scopeOf(g) !== st.scope ? '（' + scopeShort(scopeOf(g)) + '）' : '') +
                  (g.off ? '· 停用' : '');
              });
              var sel = groups.length > 1
                ? '<select class="lib-xd-target" data-xdt="' + e.k + '" aria-label="合并到哪一组">' +
                  groups.map(function (g) {
                    return '<option value="' + XZ.esc(g.id) + '"' + (g.id === tg ? ' selected' : '') + '>' +
                      '合并到「' + XZ.esc(g.name) + '」' +
                      (allBooks && scopeOf(g) !== st.scope ? '（' + scopeShort(scopeOf(g)) + '）' : '') + '</option>';
                  }).join('') + '</select>'
                : '';
              return '<label class="xp-row lib-xd-row" data-xd="' + e.k + '">' +
                '<input type="checkbox" class="xp-ck" data-xdck="' + e.k + '"' +
                (picked[e.k] ? ' checked' : '') + ' aria-label="选中重复句">' +
                '<span class="xp-k"><span class="lib-xd-tx" title="' + XZ.esc(e.text) + '">' + XZ.esc(e.text) + '</span>' +
                '<small>' + e.occ.length + ' 处 · ' + e.ng + ' 组 · ' + ops.join(' · ') + '</small>' + sel + '</span></label>';
            }).join('');
          }
          var moreEl = bd.querySelector('#xdMoreWrap');
          if (moreEl) {
            moreEl.innerHTML = list.length > shown
              ? '<button class="pbtn wide" type="button" id="xdMore">还有 ' + (list.length - shown) + ' 句 · 显示更多</button>'
              : '';
            var mb = moreEl.querySelector('#xdMore');
            if (mb) mb.addEventListener('click', function () { shown += 100; draw(bd); });
          }
          listEl.querySelectorAll('[data-xdck]').forEach(function (c) {
            c.addEventListener('change', function () {
              if (c.checked) picked[c.dataset.xdck] = 1;
              else delete picked[c.dataset.xdck];
              draw(bd);
            });
          });
          /* 目标组下拉：改完只重画「留：」标记，不丢输入焦点外的状态。 */
          listEl.querySelectorAll('[data-xdt]').forEach(function (s) {
            s.addEventListener('click', function (e) { e.stopPropagation(); });
            s.addEventListener('change', function () {
              target[s.dataset.xdt] = s.value;
              draw(bd);
            });
          });
          var nSel = Object.keys(picked).filter(function (k) { return !!byKey[k]; }).length;
          var sum = bd.querySelector('#xdSum');
          if (sum) {
            sum.textContent = '重复 ' + entries.length + ' 句 · ' +
              (allBooks ? '三本一起' : scopeLabel(st.scope)) +
              (q.trim() ? ' · 筛出 ' + list.length + ' 句' : '') +
              ' · 已选 ' + nSel + ' 句';
          }
          var go = bd.querySelector('#xdMerge');
          if (go) {
            go.disabled = !nSel;
            go.textContent = nSel ? '并掉选中的（' + nSel + ' 句）' : '并掉选中的';
          }
        }

        var html =
          '<p class="hint">跨组的同一句话在这里列出来；每一句默认留<b>第一处</b>，行内「合并到」下拉可以改留在哪一组，其余从各自的组里拿掉。只查文字卡，图片/语音/表情包的字节钥匙不参与。</p>' +
          '<div class="seg lib-dwsmode" id="xdBooks">' +
          '<button type="button" data-xdb="one" class="on">只查这本</button>' +
          '<button type="button" data-xdb="all">三本一起</button></div>' +
          '<input class="input lib-imp-q" id="xdQ" type="search" placeholder="搜重复句" aria-label="搜重复句" autocomplete="off">' +
          '<div class="xp-tools"><span class="xp-sum" id="xdSum"></span></div>' +
          '<div class="lib-mgbar">' +
          '<button class="pbtn ghost" type="button" id="xdAll">全选这些</button>' +
          '<button class="pbtn ghost" type="button" id="xdNone">清空选择</button>' +
          '<button class="pbtn ghost" type="button" id="xdMerge">并掉选中的</button>' +
          '</div>' +
          '<div id="xdList"></div><div id="xdMoreWrap"></div>';

        build();
        XZ.sheet('跨组查重', html, function (bd) {
          var qEl = bd.querySelector('#xdQ');
          qEl.addEventListener('input', function (e) {
            if (e && e.isComposing) return;
            q = qEl.value;
            shown = 100;
            draw(bd);
          });
          qEl.addEventListener('compositionend', function () {
            q = qEl.value;
            shown = 100;
            draw(bd);
          });
          bd.querySelectorAll('#xdBooks [data-xdb]').forEach(function (b) {
            b.addEventListener('click', function () {
              allBooks = b.dataset.xdb === 'all';
              bd.querySelectorAll('#xdBooks [data-xdb]').forEach(function (x) {
                x.classList.toggle('on', x === b);
              });
              picked = {};
              target = {};
              shown = 100;
              build();
              draw(bd);
            });
          });
          bd.querySelector('#xdAll').addEventListener('click', function () {
            filtered().forEach(function (e) { picked[e.k] = 1; });
            draw(bd);
          });
          bd.querySelector('#xdNone').addEventListener('click', function () {
            picked = {};
            draw(bd);
          });
          bd.querySelector('#xdMerge').addEventListener('click', function () {
            var keys = Object.keys(picked).filter(function (k) { return !!byKey[k]; });
            if (!keys.length) { XZ.toast('先勾上要并的重复句'); return; }
            var kill = {}, snaps = [], touched = {}, n = 0;
            keys.forEach(function (k) {
              var e = byKey[k];
              /* 留在哪一组：行内所选目标组；该组里出现的第一处保留，其余（含别组与同组
                 多出来的）全拿掉。目标组不在这一句的落点里了＝回第一处。 */
              var tg = target[k] || (e.occ[0] && e.occ[0].g.id) || '';
              var keep = -1;
              for (var fi = 0; fi < e.occ.length; fi++) {
                if (e.occ[fi].g.id === tg) { keep = fi; break; }
              }
              if (keep < 0) keep = 0;
              for (var i = 0; i < e.occ.length; i++) {
                if (i === keep) continue;
                var o = e.occ[i];
                if (!kill[o.g.id]) kill[o.g.id] = {};
                if (kill[o.g.id][o.i]) continue;
                kill[o.g.id][o.i] = 1;
                n++;
              }
            });
            if (!n) { XZ.toast('选中的句子都没有可并掉的第二处'); return; }
            Object.keys(kill).forEach(function (gid) {
              var g = XZ.groupById(gid);
              if (!g) return;
              touched[gid] = 1;
              snaps.push(cardsSnap(gid));
            });
            XZ.confirm({
              title: '并掉 ' + n + ' 张重复',
              body: '每一句只留所选那一组里的第一处（看行内「留：」），其余从各自的组里拿掉；组与别的卡都不动。',
              okText: '并掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              var changes = [];
              Object.keys(kill).forEach(function (gid) {
                var g = XZ.groupById(gid);
                if (!g) return;
                changes.push({
                  id: gid,
                  cards: (g.cards || []).filter(function (_, i) { return !kill[gid][i]; })
                });
              });
              XZ.setCardBatch(changes);
              picked = {};
              target = {};
              build();
              draw(bd);
              paint();
              undoToast('并掉了 ' + n + ' 张重复', function () { return restoreCards(snaps); });
            });
          });
          draw(bd);
        });
      }

      function openImportReview() {
        var mark = libImpLive();
        if (!mark) { XZ.toast('没有本次导入的记录了'); paint(); return; }
        var newSet = {};
        mark.newIds.forEach(function (id) { newSet[id] = 1; });
        var picked = {}, q = '', book = 'all', shown = 200;

        function isNew(g) { return !!newSet[g.id]; }
        function allOf() {
          var byId = {};
          XZ.groups().forEach(function (g) { if (g) byId[g.id] = g; });
          return mark.ids.map(function (id) { return byId[id]; }).filter(Boolean);
        }
        function listed() {
          var qq = q.trim().toLowerCase();
          return allOf().filter(function (g) {
            if (book !== 'all' && scopeOf(g) !== book) return false;
            if (qq && String(g.name || '').toLowerCase().indexOf(qq) < 0) return false;
            return true;
          });
        }
        function selList() {
          return allOf().filter(function (g) { return picked[g.id]; });
        }
        function drawChips(bd, all) {
          var box = bd.querySelector('#irBookChips');
          if (!box) return;
          var cnt = { all: all.length };
          all.forEach(function (g) { var sc = scopeOf(g); cnt[sc] = (cnt[sc] || 0) + 1; });
          box.innerHTML = [['all', '全部']].concat(['mass', 'public', 'own'].map(function (sc) {
            return [sc, scopeShort(sc)];
          })).filter(function (o) { return o[0] === 'all' || cnt[o[0]]; }).map(function (o) {
            return '<button type="button" data-irb="' + o[0] + '"' +
              (book === o[0] ? ' class="on"' : '') + '>' + o[1] + '<i>' + (cnt[o[0]] || 0) + '</i></button>';
          }).join('');
          box.querySelectorAll('[data-irb]').forEach(function (b) {
            b.addEventListener('click', function () {
              book = b.dataset.irb;
              shown = 200;
              draw(bd);
            });
          });
        }
        function draw(bd) {
          var all = allOf();
          if (book !== 'all' && !all.some(function (g) { return scopeOf(g) === book; })) book = 'all';
          var list = listed();
          drawChips(bd, all);
          var listEl = bd.querySelector('#irList');
          if (!listEl) return;
          if (!list.length) {
            listEl.innerHTML = '<div class="lib-bempty">' +
              (q.trim() ? '没有名字带「' + XZ.esc(q.trim()) + '」的组。' : '这一本书里没有本次导入的组。') +
              '</div>';
          } else {
            listEl.innerHTML = list.slice(0, shown).map(function (g) {
              var sc = scopeOf(g);
              return '<label class="xp-row lib-ir-row" data-irr="' + XZ.esc(g.id) + '">' +
                '<input type="checkbox" class="xp-ck" data-irck="' + XZ.esc(g.id) + '"' +
                (picked[g.id] ? ' checked' : '') + ' aria-label="选中「' + XZ.esc(g.name) + '」">' +
                '<span class="xp-k">' + XZ.esc(g.name) +
                '<small>' + scopeShort(sc) + ' · ' + XZ.esc(g.category) + ' · ' + (g.cards || []).length + ' 张' +
                (g.off ? ' · 已停用' : '') +
                ' · <b class="lib-ir-' + (isNew(g) ? 'new' : 'old') + '">' + (isNew(g) ? '新建' : '并入') + '</b>' +
                '</small></span></label>';
            }).join('');
          }
          var moreEl = bd.querySelector('#irMoreWrap');
          if (moreEl) {
            moreEl.innerHTML = list.length > shown
              ? '<button class="pbtn wide" type="button" id="irMore">还有 ' + (list.length - shown) + ' 组 · 显示更多</button>'
              : '';
            var mb = moreEl.querySelector('#irMore');
            if (mb) mb.addEventListener('click', function () { shown += 200; draw(bd); });
          }
          listEl.querySelectorAll('[data-irck]').forEach(function (c) {
            c.addEventListener('change', function () {
              if (c.checked) picked[c.dataset.irck] = 1;
              else delete picked[c.dataset.irck];
              draw(bd);
            });
          });
          var sel = selList();
          var sumEl = bd.querySelector('#irSum');
          if (sumEl) {
            sumEl.textContent = '共 ' + all.length + ' 组 · 新建 ' + all.filter(isNew).length +
              ' 组 · 已选 ' + sel.length + ' 组';
          }
          ['#irStop', '#irStart', '#irMovePublic', '#irMoveMass', '#irMoveOwn'].forEach(function (s) {
            var b = bd.querySelector(s);
            if (b) b.disabled = !sel.length;
          });
          var del = bd.querySelector('#irDel');
          if (del) {
            var kill = sel.filter(isNew).length;
            del.disabled = !kill;
            del.textContent = kill ? '删新建（' + kill + ' 组）' : '删新建';
          }
        }

        var html =
          '<p class="hint">导入于 ' + XZ.esc(libImpDate(mark.at)) +
          ' · 共 ' + mark.ids.length + ' 组（新建 ' + mark.newIds.length +
          ' 组）。停用只拦 TA 抽卡，句子还在；并进老组的组不开放整组删除。</p>' +
          '<input class="input lib-imp-q" id="irQ" type="search" placeholder="搜组名" aria-label="搜本次导入的组名" autocomplete="off">' +
          '<div class="lib-imp-chips" id="irBookChips"></div>' +
          '<div class="xp-tools"><span class="xp-sum" id="irSum"></span></div>' +
          '<div class="lib-mgbar">' +
          '<button class="pbtn ghost" type="button" id="irAll">全选这些</button>' +
          '<button class="pbtn ghost" type="button" id="irNone">清空选择</button>' +
          '<button class="pbtn ghost" type="button" id="irStop">停用</button>' +
          '<button class="pbtn ghost" type="button" id="irStart">恢复</button>' +
          '<button class="pbtn ghost" type="button" id="irDel">删新建</button>' +
          '</div>' +
          '<div class="lib-mgbar"><span class="k">移到</span>' +
          '<button class="pbtn ghost" type="button" id="irMoveMass">大众</button>' +
          '<button class="pbtn ghost" type="button" id="irMovePublic">公用</button>' +
          '<button class="pbtn ghost" type="button" id="irMoveOwn">专属</button>' +
          '<span class="k lib-ir-tip">只改书的归属，分组与卡不搬家</span></div>' +
          '<div id="irList"></div><div id="irMoreWrap"></div>' +
          '<div class="lib-altrow"><button class="lib-altbtn" type="button" id="irClearMark">清掉本次导入标记 ›</button></div>';

        XZ.sheet('本次导入的组', html, function (bd) {
          var qEl = bd.querySelector('#irQ');
          qEl.addEventListener('input', function (e) {
            if (e && e.isComposing) return;
            q = qEl.value;
            shown = 200;
            draw(bd);
          });
          qEl.addEventListener('compositionend', function () {
            q = qEl.value;
            shown = 200;
            draw(bd);
          });
          bd.querySelector('#irAll').addEventListener('click', function () {
            listed().forEach(function (g) { picked[g.id] = 1; });
            draw(bd);
          });
          bd.querySelector('#irNone').addEventListener('click', function () {
            picked = {};
            draw(bd);
          });
          function batchOff(off) {
            var sel = selList();
            if (!sel.length) return;
            var n = 0;
            sel.forEach(function (g) {
              if (!!g.off === off) return;
              XZ.setGroup(g.id, { off: off });
              n++;
            });
            XZ.toast(off ? ('已停用 ' + n + ' 组') : ('已恢复 ' + n + ' 组'));
            draw(bd);
            paint();
          }
          bd.querySelector('#irStop').addEventListener('click', function () { batchOff(true); });
          bd.querySelector('#irStart').addEventListener('click', function () { batchOff(false); });
          function batchMove(scope) {
            var sel = selList();
            if (!sel.length) return;
            var nm = { public: '公用', mass: '大众', own: '专属' }[scope];
            XZ.confirm({
              title: '移到' + nm + '字卡',
              body: '把选中的 ' + sel.length + ' 组改到「' + nm + '」这本书；分组名与里面的卡都不动。',
              okText: '移到' + nm
            }).then(function (yes) {
              if (!yes) return;
              var n = 0;
              sel.forEach(function (g) {
                if (scopeOf(g) === scope) return;
                XZ.setGroup(g.id, { scope: scope });
                n++;
              });
              XZ.toast('已把 ' + n + ' 组移到' + nm);
              draw(bd);
              paint();
            });
          }
          bd.querySelector('#irMovePublic').addEventListener('click', function () { batchMove('public'); });
          bd.querySelector('#irMoveMass').addEventListener('click', function () { batchMove('mass'); });
          bd.querySelector('#irMoveOwn').addEventListener('click', function () { batchMove('own'); });
          bd.querySelector('#irDel').addEventListener('click', function () {
            var sel = selList();
            var kill = sel.filter(isNew);
            var mixed = sel.length - kill.length;
            if (!kill.length) {
              XZ.toast(mixed ? '选中的都是并进老组的组，不能整组删' : '先勾上本次新建的组');
              return;
            }
            var cards = kill.reduce(function (n2, g) { return n2 + (g.cards || []).length; }, 0);
            XZ.confirm({
              title: '删掉 ' + kill.length + ' 组新建分组',
              body: '一共 ' + cards + ' 张，连同分组一起没了，收不回来。' +
                (mixed ? '\n\n另有 ' + mixed + ' 组是并进老组的，会原样留下。' : ''),
              okText: '删掉', danger: true
            }).then(function (yes) {
              if (!yes) return;
              var dead = {};
              kill.forEach(function (g) { dead[g.id] = 1; XZ.delGroup(g.id); });
              mark.ids = mark.ids.filter(function (id) { return !dead[id]; });
              mark.newIds = mark.newIds.filter(function (id) { return !dead[id]; });
              libImpWrite(mark.ids.length ? mark : null);
              if (!mark.ids.length) { XZ.closeSheet(); XZ.toast('本次导入的组都删掉了'); paint(); return; }
              picked = {};
              XZ.toast('删掉了 ' + kill.length + ' 组');
              draw(bd);
              paint();
            });
          });
          bd.querySelector('#irClearMark').addEventListener('click', function () {
            libImpWrite(null);
            XZ.closeSheet();
            XZ.toast('已清掉本次导入标记');
            paint();
          });
          draw(bd);
        });
      }

      /* ---------- 右上 ⋯ ---------- */
      var LIB_SORT_OPTS = [['default', '默认'], ['name', '名称'], ['count', '张数']];
      /* 列表排序（2026-12-27 三层版）：从列表上方那条工具条收进右上 ⋯；
         选完记本机、回列表立刻重排（置顶仍永远在前）。 */
      function openSortPick() {
        XZ.sheet('列表排序',
          '<div class="seg lib-sortpick" id="libSortPick" role="group" aria-label="分组按什么顺序排">' +
          LIB_SORT_OPTS.map(function (o) {
            return '<button type="button" data-lsort="' + o[0] + '"' +
              (libSort === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>';
          }).join('') +
          '</div><p class="hint">置顶的分组永远排在最前；其余按这里选的顺序。默认保持建组的先后。</p>',
          function (bd) {
            bd.querySelectorAll('[data-lsort]').forEach(function (b) {
              b.addEventListener('click', function () {
                libSort = b.dataset.lsort;
                libWriteSort();
                XZ.closeSheet();
                paint();
              });
            });
          });
      }
      function openMore() {
        var sortName = LIB_SORT_OPTS.filter(function (o) { return o[0] === libSort; })[0] || LIB_SORT_OPTS[0];
        var omG = 0, omC = 0;
        XZ.groups().forEach(function (g) {
          if (scopeOf(g) !== st.scope) return;
          if (groupHasOff(g)) omG++;
          omC += groupOffCardN(g);
        });
        XZ.sheet('更多',
          '<div class="row"><span class="k">列表排序<small>分组按什么顺序排</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="sort">' + sortName[1] + '</button></div>' +
          '<div class="row"><span class="k">跨组查重<small>同一句话落在多个组时，一句只留一处</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="dup">打开</button></div>' +
          '<div class="row"><span class="k">停用管理<small>' +
          (omG || omC ? '停用分组 ' + omG + ' 组 · 单卡停用 ' + omC + ' 张，集中恢复或改权限' : '这一本没有停用的项目') +
          '</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="offmanage">管理</button></div>' +
          '<div class="row"><span class="k">管理分组<small>改名／停用／删除／新建，一张册子列全</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="manage">管理</button></div>' +
          '<div class="row"><span class="k">导入字卡<small>序字卡 JSON：换机器／恢复备份用这个</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="import">导入</button></div>' +
          '<div class="row"><span class="k">导入别的站的格式<small>按类型分桶、按组、纯文本那几种</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="import-other">挑选</button></div>' +
          '<div class="row"><span class="k">导出字卡<small>序字卡 JSON，换机器用这个 · 可勾选要带走的组 · ' + cardExportText() + '</small></span>' +
          '<button class="pbtn" type="button" data-a="export">导出</button></div>' +
          '<div class="row"><span class="k">导出成别的格式<small>按类型分桶、按组、纯文字那几种</small></span>' +
          '<button class="pbtn ghost" type="button" data-a="formats">挑选</button></div>',
          function (bd) {
            bd.querySelector('[data-a="sort"]').addEventListener('click', function () {
              XZ.closeSheet();
              openSortPick();
            });
            bd.querySelector('[data-a="dup"]').addEventListener('click', function () {
              XZ.closeSheet();
              openCrossDup();
            });
            bd.querySelector('[data-a="manage"]').addEventListener('click', function () {
              XZ.closeSheet();
              openGrpManage();
            });
            bd.querySelector('[data-a="offmanage"]').addEventListener('click', function () {
              XZ.closeSheet();
              openOffManage();
            });
            bd.querySelector('[data-a="import"]').addEventListener('click', function () {
              XZ.closeSheet();
              openImport('own');
            });
            bd.querySelector('[data-a="import-other"]').addEventListener('click', function () {
              XZ.closeSheet();
              openImport('other');
            });
            bd.querySelector('[data-a="export"]').addEventListener('click', function () {
              XZ.closeSheet();
              openExport();
            });
            bd.querySelector('[data-a="formats"]').addEventListener('click', function () {
              XZ.closeSheet();
              openExportFormats();
            });
          });
      }

      applyHash();
      paint();
      return function () {
        document.removeEventListener('xz:data', onData);
        XZ.backIntercept = null;
      };
    }
  };

  /* 从哪儿都能把字卡库叫出来 */
  XZ.openCards = function () { if (XZ.go) XZ.go('cards'); };
})();
