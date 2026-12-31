/* ===========================================================
   序字卡 · 诊断（信息诊断 / 屏幕诊断）
   ------------------------------------------------------------
   为什么要有：用户报「闪退 / 排版错 / 键盘挡住输入框」时，手机上的控制台拿不到，
   光靠截图只能猜。这里给两条只读的出口，都在「设置 → 这台设备」里：
     · 信息诊断：应用与设备、运行环境、存档体量、关键设置、APK 原生状态、最近错误；
     · 屏幕诊断：视口 / 安全区 / 键盘、横向溢出、过小字号、浮层 z-index、当前页面。
   两页都能「复制」和「导出 .txt」；导出的文件走 XZ.download（APK 里分片交给原生写「下载」，
   写不进去会自己弹系统「另存为」）。

   错误沉淀从本文件加载那一刻就挂上（它排在 core.js 之前）：window error、
   unhandledrejection、资源加载失败，各记最近 40 条到 localStorage——
   「打开 App 就报错」那一发也抓得到，不用等用户学会开控制台。

   ⚠ 两条纪律：
     ① 只读：不写样式、不改数据、不新开定时器（屏幕诊断的 FPS 是点开面板才量 0.5 秒）；
     ② 不收集内容：只记条数、字节数、版本与错误堆栈，绝不把聊天正文/字卡正文写进报告。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var EKEY = 'xz-diag-errs';
  var CAP = 40;

  /* ---------------- 小工具 ---------------- */
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function hhmmss(d) { return pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()); }
  function ymd(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
  function stamp(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function bytes(n) {
    n = Number(n) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(1) + 'MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + 'KB';
    return n + 'B';
  }
  function yes(v) { return v ? '是' : '否'; }
  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }

  function uaParse(ua) {
    ua = String(ua || '');
    var os = /Android/i.test(ua) ? 'Android ' + ((/Android\s([\d.]+)/i.exec(ua) || [])[1] || '?')
      : /iPhone|iPad|iPod/i.test(ua) ? 'iOS ' + ((/OS\s([\d_]+)/.exec(ua) || [])[1] || '?').replace(/_/g, '.')
      : /Windows/i.test(ua) ? 'Windows'
      : /Mac OS X/i.test(ua) ? 'macOS'
      : '其它';
    var br = /MicroMessenger/i.test(ua) ? '微信内置'
      : /EdgA?\//i.test(ua) ? 'Edge'
      : /Chrome\/([\d.]+)/i.test(ua) ? 'Chrome ' + (/Chrome\/([\d.]+)/i.exec(ua) || [])[1]
      : /Safari\/([\d.]+)/i.test(ua) ? 'Safari'
      : /Firefox\/([\d.]+)/i.test(ua) ? 'Firefox ' + (/Firefox\/([\d.]+)/i.exec(ua) || [])[1]
      : '未知内核';
    if (/; wv\)/i.test(ua) || /Version\/[\d.]+.*Chrome/i.test(ua)) br += '（WebView）';
    return os + ' / ' + br;
  }

  function lsBytes() {
    var n = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i) || '';
        n += (k.length + String(localStorage.getItem(k) || '').length) * 2;
      }
    } catch (e) {}
    return n;
  }

  function envSafe() {
    var v = { top: 0, right: 0, bottom: 0, left: 0 };
    try {
      var el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(el);
      var cs = getComputedStyle(el);
      v = {
        top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0,
        bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0
      };
      el.parentNode.removeChild(el);
    } catch (e) {}
    return v;
  }

  function gpuName() {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return '';
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    } catch (e) { return ''; }
  }

  function nativeInfo() {
    try {
      if (window.XZAndroid && typeof window.XZAndroid.diagNative === 'function') {
        return JSON.parse(window.XZAndroid.diagNative() || '{}');
      }
    } catch (e) {}
    return null;
  }

  function apkOn() { return !!(XZ.apk && XZ.apk.on && safe(function () { return XZ.apk.on(); }, false)); }

  function counts() {
    var out = { contacts: 0, groups: 0, chats: 0, msgs: 0, cards: 0, letters: 0 };
    /* ⚠ 只读 XZ.data 里的现成桶：XZ.chat() 会顺手建一本空聊天、XZ.contacts() 会兜底建一位，
       诊断页不该改存档（哪怕只是空壳）。 */
    try {
      var cs = (XZ.data && XZ.data.contacts) || [];
      out.contacts = cs.length;
      cs.forEach(function (c) { if (c && c.kind === 'group') out.groups++; });
    } catch (e) {}
    try {
      var chats = (XZ.data && XZ.data.chats) || {};
      Object.keys(chats).forEach(function (cid) {
        var ch = chats[cid];
        if (ch && ch.msgs && ch.msgs.length) { out.chats++; out.msgs += ch.msgs.length; }
      });
    } catch (e) {}
    out.cards = safe(function () { return XZ.cardCount ? XZ.cardCount() : 0; }, 0);
    out.letters = safe(function () {
      return (XZ.data && XZ.data.letters && XZ.data.letters.length) ||
        (typeof XZ.letters === 'function' && (XZ.letters() || []).length) || 0;
    }, 0);
    return out;
  }

  /* 保活账 / 引擎 / 原生体检（2026-12-30 优化）：报障时一眼看出守了多久、有没有漏拍。 */
  function keepLogSummary() {
    return safe(function () {
      if (!XZ.keepLog || !XZ.keepLog.today) return '无记录';
      var tl = XZ.keepLog.today();
      var hist = XZ.keepLog.history ? XZ.keepLog.history() : [];
      var all = 0, best = 0;
      hist.forEach(function (d) { all += d.totalMs; if (d.longestMs > best) best = d.longestMs; });
      var fmt = XZ.keepLog.fmtDur || function (ms) { return Math.round((Number(ms) || 0) / 60000) + ' 分钟'; };
      return '今日 ' + (tl.count ? (tl.count + ' 段 / ' + fmt(tl.totalMs)) : '无记录') +
        ' · 近7天 ' + fmt(all) + ' / 最长 ' + fmt(best);
    }, '?');
  }
  function keepEngineSummary() {
    return safe(function () {
      if (!XZ.keep || !XZ.keep.state) return '?';
      var st = XZ.keep.state();
      var parts = [
        '开关=' + (st.on ? '开' : '关'),
        '模式=' + st.mode + '/' + st.effective,
        '音频=' + (st.audio ? '在播' : '歇着'),
        '引擎=' + (st.el !== 'none' ? ('audio:' + st.el) : ('WebAudio:' + st.ctx))
      ];
      if (st.lastRecover) parts.push('最近自愈=' + stamp(new Date(st.lastRecover)));
      return parts.join(' · ');
    }, '?');
  }
  function nativeKeepSummary() {
    return safe(function () {
      if (!XZ.native || !XZ.native.keepHealth) return '?';
      var h = XZ.native.keepHealth();
      if (!h) return '?';
      var parts = [
        '服务=' + (h.service ? '在跑' : '没跑'),
        '电池优化=' + (h.batteryIgnoring === false ? '未放行' : '已放行'),
        '精确闹钟=' + (h.exactAlarm === false ? '未授权' : '已授权'),
        '省电模式=' + (h.powerSave === true ? '开' : '关')
      ];
      if (h.since) parts.push('since=' + stamp(new Date(h.since)));
      if (h.lastTick) parts.push('上次心跳=' + stamp(new Date(h.lastTick)));
      if (h.lastRevive) parts.push('上次自愈=' + stamp(new Date(h.lastRevive)));
      var now = Date.now();
      var arr = String(h.tickHistory || '').split(',').map(Number)
        .filter(function (t) { return isFinite(t) && t > 0 && now - t <= 24 * 3600000; })
        .sort(function (a, b) { return a - b; });
      if (arr.length) {
        var maxGap = 0;
        for (var i = 1; i < arr.length; i++) maxGap = Math.max(maxGap, arr[i] - arr[i - 1]);
        parts.push('近24h心跳=' + arr.length + '次' + (arr.length > 1 ? '（最长间隔 ' + Math.round(maxGap / 60000) + ' 分）' : ''));
      } else parts.push('近24h心跳=无记录');
      return parts.join(' · ');
    }, '?');
  }

  function settingsSummary() {
    var s = {};
    try { s = (XZ.data && XZ.data.settings) || {}; } catch (e) {}
    var parts = [];
    parts.push('主题=' + (s.theme === 'night' ? '夜' : '昼'));
    parts.push('语言=' + (s.lang || 'zh-CN'));
    parts.push('通知档=' + (s.notifyMode || 'all'));
    parts.push('后台保活=' + (s.keepAlive === false ? '关' : '开'));
    /* 聊天小窗不是 settings 里的键，是 localStorage 的本机偏好（xuzika-chatfloat）。
       原来读 s.chatFloat 恒为 undefined → 永远报「关」，报障时反而误导（2026-12-01）。 */
    parts.push('聊天小窗=' + safe(function () {
      if (!XZ.apkFloatOn) return '?';
      return XZ.apkFloatOn() ? '开' : '关';
    }, '?'));
    /* 夜间免打扰的真实状态在 data.night（nightCfg/nightOn），不在 settings.nightDnd——
       旧写法读一个不存在的键，永远报「关」，用户夜里测「主动开口 100% 也没消息」
       时正好被这行误导（2026-12-31）。 */
    parts.push('夜间免打扰=' + safe(function () {
      if (!XZ.nightCfg) return '?';
      var n = XZ.nightCfg();
      var blocking = !!(XZ.nightOn && XZ.nightOn());
      return (blocking ? '开（此刻拦截中）' : (n.on ? '开（不在夜间窗口）' : '关')) +
        ' · 模式=' + (n.mode || '?');
    }, '?'));
    parts.push('监视=' + safe(function () {
      if (!XZ.watchAlways) return '?';
      var cid = XZ.contactId ? XZ.contactId() : '';
      return (XZ.watchAlways(cid) ? '开' : '关') + (XZ.watchGlobalText ? ' · ' + XZ.watchGlobalText() : '');
    }, '?'));
    /* 精简入口与功能开关（2026-12-04）：抽屉「其他功能」整组消失的报障（OPPO Reno14 /
       荣耀 50）根因就是 perm.lean 开着——以前诊断里不报，光看截图只能猜。
       这里 runtime 才跑，permOn / featsOffCount 到那时都已加载（diag.js 虽排在 core.js 前）。 */
    parts.push('精简入口=' + safe(function () {
      return XZ.permOn ? (XZ.permOn('lean') ? '开（抽屉其他功能收着）' : '关') : '?';
    }, '?'));
    parts.push('功能收着=' + safe(function () {
      return XZ.featsOffCount ? (XZ.featsOffCount() + ' 枚') : '?';
    }, '?'));
    /* 提问二期（2026-12-04）：反问 / 问卷 / 换题型 / 题池与题型库。
       以后报「TA 怎么不问」「题库里的题怎么没被抽到」，看这一行就能定位。 */
    /* 主动开口摘要（2026-12-31）：报「概率 100% 没消息」时先看这一行——开关、概率、
       间隔与此刻是否被夜间免打扰拦住，一眼定位。 */
    parts.push('主动开口=' + safe(function () {
      if (!XZ.asCfg) return '?';
      var cid = XZ.contactId ? XZ.contactId() : '';
      var c = XZ.asCfg(cid);
      return (c.on ? '' : '关 · ') + c.pct + '% · 隔 ' + c.minMin + '~' + c.maxMin + ' 分 · ' +
        c.minN + '~' + c.maxN + ' 条' +
        (XZ.nightOn && XZ.nightOn() ? ' · 夜间免打扰中' : '');
    }, '?'));
    parts.push('提问=' + safe(function () {
      var cid = XZ.contactId ? XZ.contactId() : '';
      var pool = XZ.askPool ? XZ.askPool(cid).length : '?';
      var all = XZ.askPoolAll ? XZ.askPoolAll(cid).length : '?';
      /* 共享题库（2026-12-05）：报「全库 N 道 · 这一位可问 M 道」——
         报「TA 怎么不问」时先看 M 是不是 0（题在库里，但没给这位权限）。 */
      var bank = '?';
      if (XZ.askBank) {
        var items = XZ.askBank(cid).items;
        var can = items.filter(function (it) {
          return XZ.askBankCan ? XZ.askBankCan(cid, it.id) : true;
        }).length;
        bank = items.length + '（这一位可问 ' + can + '）';
      }
      var tc = XZ.askTypes ? XZ.askTypes(cid) : null;
      var ac = XZ.askAnsTypes ? XZ.askAnsTypes(cid) : null;
      var sf = XZ.askSurveyFrom ? XZ.askSurveyFrom(cid) : null;
      return '反问 ' + (XZ.askBackPct ? XZ.askBackPct(cid) : '?') + '%'
        + ' · 问卷 ' + (XZ.askSurveyPct ? XZ.askSurveyPct(cid) : '?') + '%'
        + ' · 发出 ' + (XZ.askEchoPct ? XZ.askEchoPct(cid) : '?') + '%'
        + ' · 闲聊 ' + (XZ.askChatPct ? XZ.askChatPct(cid) : '?') + '%'
        + (sf ? '（' + (sf.history ? '历史' : '') + (sf.bank ? (sf.history ? '+题库' : '题库') : '') + '）' : '')
        + (tc ? ' · 换题型 ' + (tc.on ? '开（文字' + tc.text + '% / 评分' + (tc.sat || 0) + '% / 多选转单选' + tc.single + '%）' : '关') : '')
        + (ac ? ' · 答题换题型 ' + (ac.on ? '开（文字' + ac.text + '% / 评分' + (ac.sat || 0) + '% / 多选' + ac.multi + '% / 单选' + ac.single + '%）' : '关') : '')
        + ' · 题池 ' + pool + '/' + all + ' · 题库 ' + bank;
    }, '?'));
    return parts.join(' · ');
  }

  /* ---------------- 错误沉淀（加载即挂） ---------------- */
  function readErrs() {
    try {
      var a = JSON.parse(localStorage.getItem(EKEY) || '[]');
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }
  function writeErrs(a) {
    try { localStorage.setItem(EKEY, JSON.stringify(a.slice(-CAP))); } catch (e) {}
  }
  function pushErr(kind, msg, stack) {
    if (!msg) return;
    var list = readErrs();
    list.push({
      t: Date.now(),
      k: String(kind || '错误').slice(0, 12),
      m: String(msg).slice(0, 300),
      s: String(stack || '').split('\n').slice(0, 4).join('\n').slice(0, 600),
      v: (XZ.VERSION || ''),
      h: String(location.hash || '#/home').slice(0, 60)
    });
    writeErrs(list);
  }
  function onErr(ev) {
    try {
      if (ev && ev.target && ev.target !== window && (ev.target.src || ev.target.href)) {
        pushErr('资源', String(ev.target.src || ev.target.href).slice(0, 200));
        return;
      }
      pushErr('脚本', (ev && ev.message) || '未知脚本错误', ev && ev.error && ev.error.stack);
    } catch (e) {}
  }
  function onRej(ev) {
    try {
      var r = ev && ev.reason;
      pushErr('Promise', (r && (r.message || r)) || '未处理的 Promise 拒绝', r && r.stack);
    } catch (e) {}
  }
  if (!XZ.__diagSink) {
    XZ.__diagSink = true;
    window.addEventListener('error', onErr, true);
    window.addEventListener('unhandledrejection', onRej);
  }

  /* ---------------- 信息诊断 ---------------- */
  function infoText() {
    var L = [];
    var d = new Date();
    var ua = navigator.userAgent || '';
    var scr = window.screen || {};
    var na = nativeInfo();
    var c = counts();

    L.push('=== 序字卡 · 信息诊断 ===');
    L.push('生成时间: ' + stamp(d));
    L.push('');
    L.push('--- 应用 ---');
    L.push('版本: ' + (XZ.VERSION || '?') + ' · ' + (XZ.VERSION_STAGE || ''));
    var assetV = '';
    try {
      var lk = document.querySelector('link[rel="stylesheet"]');
      var mv = lk && /[?&]v=(\d+)/.exec(lk.href || '');
      if (mv) assetV = mv[1];
    } catch (e) {}
    L.push('资源版本: ?v=' + (assetV || '?'));
    L.push('页面模式: ' + (apkOn() ? 'APK' : (window.matchMedia('(display-mode: standalone)').matches ? '已添加到主屏幕' : '普通网页')));
    L.push('当前页面: ' + (location.hash || '#/home'));
    L.push('页面地址: ' + String(location.href || '').replace(/[?#].*$/, ''));
    L.push('');
    L.push('--- 设备信息 ---');
    L.push('平台: ' + (navigator.platform || '?'));
    L.push('UA: ' + ua);
    L.push('UA解析: ' + uaParse(ua));
    L.push('语言: ' + (navigator.language || '?') + ' · 可用: ' + ((navigator.languages || []).join(', ') || '?'));
    L.push('时区: ' + safe(function () { return Intl.DateTimeFormat().resolvedOptions().timeZone; }, '?'));
    L.push('CPU 核心: ' + (navigator.hardwareConcurrency || '?') + ' · 触摸点: ' + (navigator.maxTouchPoints || 0) +
      (navigator.deviceMemory ? ' · 内存: ' + navigator.deviceMemory + 'GB' : ''));
    L.push('屏幕: ' + (scr.width || '?') + '×' + (scr.height || '?') + ' · 可用: ' + (scr.availWidth || '?') + '×' + (scr.availHeight || '?') +
      ' · DPR: ' + (window.devicePixelRatio || 1) + ' · 色深: ' + (scr.colorDepth || '?') + 'bit');
    L.push('视口: ' + window.innerWidth + '×' + window.innerHeight +
      ' · visual: ' + safe(function () { return Math.round(visualViewport.width) + '×' + Math.round(visualViewport.height); }, '?') +
      ' · 根字号: ' + safe(function () { return getComputedStyle(document.documentElement).fontSize; }, '?'));
    L.push('安全区(实测): top=' + envSafe().top + 'px bottom=' + envSafe().bottom + 'px');
    L.push('安全区(桥): --xzk-safe-top=' + safe(function () {
      return (getComputedStyle(document.documentElement).getPropertyValue('--xzk-safe-top') || '').trim() || '0px';
    }, '?'));
    try {
      var di = (XZ.deviceSync ? XZ.deviceSync() : XZ.deviceInfo) || null;
      if (di) L.push('设备状态: 电量 ' + (di.battery >= 0 ? di.battery + '%' : '?') +
        (di.charging ? ' · 充电中' : '') + ' · 系统免打扰: ' + (di.dnd ? '开' : '关') +
        ' · 系统夜间: ' + (di.night ? '开' : '关'));
    } catch (eDv) {}
    L.push('');
    L.push('--- 系统偏好 ---');
    var mq = function (q) { return safe(function () { return window.matchMedia(q).matches; }, false); };
    L.push('深色: ' + (mq('(prefers-color-scheme: dark)') ? '深色' : '浅色') +
      ' · 减少动态: ' + (mq('(prefers-reduced-motion: reduce)') ? '开' : '关') +
      ' · 减少透明: ' + (mq('(prefers-reduced-transparency: reduce)') ? '开' : '关'));
    L.push('指针: ' + (mq('(pointer: coarse)') ? '粗(触摸)' : '细(鼠标)') +
      ' · 悬停: ' + (mq('(hover: hover)') ? '支持' : '不支持') +
      ' · 方向: ' + safe(function () { return screen.orientation.type; }, '?'));
    L.push('');
    L.push('--- 运行环境 ---');
    L.push('安全上下文: ' + yes(window.isSecureContext) + ' · 协议: ' + (location.protocol || '?'));
    L.push('Service Worker: ' + safe(function () { return navigator.serviceWorker.controller ? '已接管' : '未接管'; }, '?'));
    var idbOk = safe(function () { return !!window.indexedDB; }, false);
    L.push('IndexedDB: ' + (idbOk ? '可用' : '不可用') + ' · localStorage: ' + lsBytes() + ' · WebGL: ' + (gpuName() ? '支持' : '不支持'));
    if (gpuName()) L.push('GPU: ' + gpuName());
    L.push('网络: ' + (navigator.onLine ? '在线' : '离线') + safe(function () {
      var c2 = navigator.connection;
      return c2 ? ' · ' + (c2.effectiveType || '?') + (c2.saveData ? ' · 省流开' : '') : '';
    }, ''));
    L.push('JS 堆: ' + safe(function () {
      var m = performance.memory;
      return m ? 'used=' + bytes(m.usedJSHeapSize) + ' limit=' + bytes(m.jsHeapSizeLimit) : '不可读';
    }, '不可读'));
    L.push('');
    L.push('--- 存档（只记条数，不含内容） ---');
    L.push('联系人: ' + c.contacts + '（群 ' + c.groups + '） · 有消息的会话: ' + c.chats + ' · 消息: ' + c.msgs +
      ' · 字卡: ' + c.cards + ' · 信件: ' + c.letters);
    L.push('localStorage 占用: ' + bytes(lsBytes()));
    L.push('设置摘要: ' + settingsSummary());
    L.push('后台保活时段: ' + keepLogSummary());
    L.push('保活引擎: ' + keepEngineSummary());
    if (na) {
      L.push('');
      L.push('--- APK 原生 ---');
      L.push('版本: ' + (na.versionName || '?') + '（' + (na.versionCode || '?') + '）');
      L.push('WebView: ' + (na.webView || '?'));
      /* 输入管线（2026-12-04）：「字总到末尾 / 只能粘一行」的判据就在这两格。
         壳类名应是 XzWebView；「简化键盘」必须是关——开着＝Chromium 自己的
         IME 管线不在场，输入法拿不到插入点，打什么都落在末尾。 */
      L.push('输入管线: ' + (na.wvClass || '?') + ' · 简化键盘: ' +
        (na.captureInput === true ? '⚠ 开着（字会落到末尾）' : '关'));
      /* 输入框接管（2026-12-04 第八轮）：Android/iOS 上聊天输入是 contenteditable 那只
         可见框，原 textarea 退成 1px 幽灵。真机「键盘起来了、框里一片空白」就是焦点被
         内核留在了幽灵上——拉回与捞回的次数记在这里（两格都是 0＝走的是正常链路）。 */
      L.push('输入框接管: ' + safe(function () {
        var st = XZ.ceStat || {};
        return (XZ.ceOn === true ? '可编辑框' : '原生框') +
          ' · 焦点拉回 ' + (st.handover || 0) + ' · 字捞回 ' + (st.rescued || 0);
      }, '?'));
      L.push('通知权限: ' + (na.notif || '?') + ' · 悬浮窗: ' + yes(na.overlay));
      /* 两张系统小窗出不来时，先看这一行：开关是本机偏好、悬浮窗是系统权限，
         两件都满足才浮得出来（2026-12-01 用户报「小窗没了」后补的判据）。 */
      L.push('聊天小窗: ' + safe(function () { return XZ.apkFloatOn() ? '开' : '关'; }, '?') +
        ' · 通话小窗: ' + safe(function () { return XZ.apkCallFloatOn() ? '开' : '关'; }, '?') +
        ' · 浮窗权限: ' + (yes(na.overlay) === '是' ? '有' : '没有') +
        (na.overlay && !safe(function () { return XZ.apkFloatOn(); }, false) ? '（开关没开）' : '') +
        (na.safeMode ? ' · ⚠ 安全模式（本次启动跳过了原生桥/保活）' : ''));
      L.push('保活服务: ' + (na.keepAlive ? '在跑' : '没跑') + ' · 连续异常启动: ' + (na.badBoots || 0) +
        ' · 崩溃文件: ' + (na.crashFiles || 0));
      L.push('保活体检: ' + nativeKeepSummary());
      if (na.bootTail) {
        L.push('启动轨迹（末尾）:');
        String(na.bootTail).split('\n').forEach(function (l) { if (l) L.push('  ' + l); });
      }
    } else if (apkOn()) {
      L.push('');
      L.push('--- APK 原生 ---');
      L.push('（老壳没有 diagNative，升到最新 APK 才有这一节）');
    } else if (safe(function () {
      return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    }, false)) {
      /* 跑在 APK 里却连 XZAndroid 都没有：小窗/通知/导出全体不可用。
         安全模式（连续异常启动 ≥3 次，本次跳过原生桥）是一条；壳初始化异常是另一条。
         两种都只能重启 App 一次——启动成功一次计数即归零。 */
      L.push('');
      L.push('--- APK 原生 ---');
      L.push('⚠ 原生桥没挂上（XZAndroid 缺失）：小窗 / 通知 / 导出都不可用。');
      L.push('多半是安全模式或壳初始化失败；完全退出 App 再开一次即可恢复。');
    }
    var errs = readErrs();
    L.push('');
    L.push('--- 最近错误（' + errs.length + ' 条，最多留 ' + CAP + '） ---');
    if (!errs.length) L.push('无');
    else {
      errs.slice(-12).forEach(function (e) {
        L.push(stamp(new Date(e.t)) + ' [' + e.k + '] v' + (e.v || '?') + ' ' + (e.h || '') + ' — ' + e.m);
        if (e.s) String(e.s).split('\n').forEach(function (l) { L.push('    ' + l); });
      });
    }
    return L.join('\n');
  }

  /* ---------------- 屏幕诊断 ---------------- */
  function fitWidth() {
    var vv = window.visualViewport;
    var sc = vv ? Number(vv.scale) || 1 : 1;
    var w = vv ? Number(vv.width) || 0 : 0;
    return (sc < 0.99 && w > 0) ? Math.round(w * sc) : (window.innerWidth || 0);
  }

  function overflowScan(fit) {
    var out = { total: 0, scanned: 0, list: [] };
    try {
      var all = document.body.querySelectorAll('div,section,main,button,input,textarea,img,svg,pre,table,a,span,p');
      out.total = all.length;
      var lim = Math.min(all.length, 6000);
      out.scanned = lim;
      var app = document.querySelector('.app') || document.body;
      var ar = app.getBoundingClientRect();
      for (var i = 0; i < lim && out.list.length < 5; i++) {
        var el = all[i];
        var r = el.getBoundingClientRect();
        if (!(r.width > 0) || !(r.height > 0)) continue;
        if (r.right <= fit + 1) continue;
        /* 与壳同宽（左右缘都对上）＝被撑大后的度量残留，不点名 */
        if (ar && Math.abs(r.left - ar.left) <= 2 && Math.abs(r.right - ar.right) <= 2) continue;
        var name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
          (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '');
        out.list.push(name + ' 右缘超出 ' + Math.round(r.right - fit) + 'px');
      }
    } catch (e) {}
    return out;
  }

  function smallFontScan() {
    var out = [];
    try {
      var els = document.body.querySelectorAll('p,span,div,li,b,small,em,button,a,label,time');
      var lim = Math.min(els.length, 1500);
      for (var i = 0; i < lim && out.length < 10; i++) {
        var el = els[i];
        if (el.classList && (el.classList.contains('diag-out') || el.closest && el.closest('.diag-wrap'))) continue;
        var r = el.getBoundingClientRect();
        if (!(r.width > 0) || !(r.height > 0)) continue;
        if (!(el.textContent || '').trim()) continue;
        /* 只认「真文字块」：子节点里还有可见文字的不算，免得每层容器都报一遍 */
        var txt = '';
        for (var j = 0; j < el.childNodes.length; j++) {
          if (el.childNodes[j].nodeType === 3) txt += el.childNodes[j].nodeValue;
        }
        if (!txt.trim()) continue;
        var fs = parseFloat(getComputedStyle(el).fontSize) || 0;
        /* v156 口径：正文与标签 ≥11px，只有 mono 小戳（pcard-hd span / lib-stamp / gp-stamp）留 9.5 */
        if (el.closest && el.closest('.pcard-hd, .lib-stamp, .gp-stamp')) continue;
        if (fs > 0 && fs < 10.9) {
          out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '')) +
            '=' + fs + 'px 「' + txt.trim().slice(0, 12) + '」');
        }
      }
    } catch (e) {}
    return out;
  }

  function layers() {
    var out = [];
    try {
      var all = document.body.querySelectorAll('*');
      var lim = Math.min(all.length, 3000);
      for (var i = 0; i < lim; i++) {
        var el = all[i];
        var cs = getComputedStyle(el);
        if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
        var r = el.getBoundingClientRect();
        if (!(r.width > 0) || !(r.height > 0)) continue;
        var z = parseInt(cs.zIndex, 10);
        if (!z && z !== 0) continue;
        if (z < 20) continue;
        out.push({ z: z, name: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
          (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '') });
      }
      out.sort(function (a, b) { return b.z - a.z; });
    } catch (e) {}
    return out.slice(0, 8);
  }

  function vhProbe() {
    var r = {};
    try {
      var el = document.createElement('div');
      el.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;visibility:hidden;pointer-events:none';
      document.body.appendChild(el);
      ['100vh', '100dvh', '100svh', '100lvh'].forEach(function (u) {
        el.style.height = u;
        r[u] = Math.round(el.getBoundingClientRect().height);
      });
      el.parentNode.removeChild(el);
    } catch (e) {}
    return r;
  }

  function screenText(fps) {
    var L = [];
    var d = new Date();
    var fit = fitWidth();
    var over = overflowScan(fit);
    var small = smallFontScan();
    var ly = layers();
    var vh = vhProbe();
    var sa = envSafe();
    var kb = safe(function () {
      return (getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb') || '').trim();
    }, '');
    /* 原生量到的键盘高（APK 壳才有）：与网页那一路对一眼，就能分出
       「ROM 没把键盘报给 WebView」还是「网页没补」。
       raw＝原生量到的总高、pad＝内容层已经让掉、need＝还要网页补的。 */
    var nk = safe(function () {
      if (!window.XZAndroid || typeof XZAndroid.diagNative !== 'function') return null;
      var o = JSON.parse(XZAndroid.diagNative());
      return { raw: Number(o.kbRaw) || 0, pad: Number(o.kbPad) || 0, need: Number(o.kb) || 0 };
    }, null);
    var docW = safe(function () { return document.documentElement.scrollWidth; }, 0);
    var S = window.screen || {};

    L.push('=== 序字卡 · 屏幕诊断 ===');
    L.push('生成时间: ' + stamp(d));
    L.push('');
    L.push('--- 视口 ---');
    L.push('屏幕: ' + (S.width || '?') + '×' + (S.height || '?') + ' · 可用: ' + (S.availWidth || '?') + '×' + (S.availHeight || '?'));
    L.push('inner: ' + window.innerWidth + '×' + window.innerHeight + ' · outer: ' + window.outerWidth + '×' + window.outerHeight);
    L.push('visualViewport: ' + safe(function () {
      return Math.round(visualViewport.width) + '×' + Math.round(visualViewport.height) +
        ' · scale=' + (visualViewport.scale || 1).toFixed(2) +
        ' · offset=' + Math.round(visualViewport.offsetTop) + '/' + Math.round(visualViewport.offsetLeft);
    }, '不可用'));
    L.push('DPR: ' + (window.devicePixelRatio || 1) + ' · 方向: ' + safe(function () { return screen.orientation.type; }, '?'));
    L.push('文档宽: ' + docW + '（视口 ' + window.innerWidth + '）' + (docW > window.innerWidth + 1 ? ' ⚠ 横向可滚' : ' ✓ 不横向滚'));
    L.push('100vh=' + (vh['100vh'] || '?') + 'px · 100dvh=' + (vh['100dvh'] || '?') + 'px · 100svh=' + (vh['100svh'] || '?') + 'px');
    L.push('');
    L.push('--- 安全区与键盘 ---');
    L.push('env(): top=' + sa.top + ' right=' + sa.right + ' bottom=' + sa.bottom + ' left=' + sa.left + '（CSS px）');
    L.push('--xzk-safe-top: ' + safe(function () {
      return (getComputedStyle(document.documentElement).getPropertyValue('--xzk-safe-top') || '0px').trim();
    }, '?'));
    L.push('键盘 --xzk-kb: ' + (kb || '0px') + (parseFloat(kb) > 0 ? '（键盘弹起中）' : ''));
    L.push('原生键盘高: ' + (nk == null ? '无原生桥（浏览器）'
      : ('量到 ' + nk.raw + 'px · 布局已让 ' + nk.pad + 'px · 还要网页补 ' + nk.need + 'px' +
        (nk.raw <= 0 ? '（原生也没量到）' : ''))));
    /* 底栏到底在不在可视区里：量到键盘时最该看这一行（2026-12-02 荣耀 X50）。
       ROM 不缩 visualViewport 时它给出的还是整屏高，所以键盘底要从原生那份扣。 */
    L.push((function () {
      var comp = document.querySelector('.cx .composer');
      if (!comp) return '底栏: 这一页没有聊天底栏';
      var r = comp.getBoundingClientRect();
      var vis = (visualViewport ? visualViewport.height + (visualViewport.offsetTop || 0) : window.innerHeight);
      if (nk && nk.raw > 0) vis = Math.min(vis, Math.round((S.height || vis) - nk.raw));
      return '底栏: top=' + Math.round(r.top) + ' · bottom=' + Math.round(r.bottom) +
        ' · 可视区下缘=' + Math.round(vis) +
        (r.bottom > vis + 1 ? ' ⚠ 被挡 ' + Math.round(r.bottom - vis) + 'px' : ' ✓ 在可视区内');
    })());
    /* 最近一次编辑时的可视区（2026-12-02）：键盘收起后 --kb 会归零，光看上面那行
       分不出「键盘压根没量到」。这里把焦点那一刻的几个数原样留下，
       报「输入框被输入法遮住」时，截图里就能直接看出设备到底报了哪些值。 */
    L.push((function () {
      var lf = null;
      try { lf = XZ.viewport && XZ.viewport.lastFocus ? XZ.viewport.lastFocus() : null; } catch (e) {}
      if (!lf) return '最近编辑: 这次打开后还没点过输入框';
      var ago = Math.max(0, Math.round((Date.now() - lf.at) / 1000));
      return '最近编辑: ' + ago + ' 秒前 · dvh=' + lf.layoutH + ' · vv=' + lf.vvH +
        ' · vvTop=' + lf.vvTop + ' · inner=' + lf.inner +
        ' · 算出 --xzk-kb=' + lf.pix + (lf.byInner > 90 ? '（走了 innerHeight 那一路）' : '') +
        (lf.nativeKb ? ' · 原生报 ' + lf.nativeKb + 'px' : '') +
        (lf.vkb ? ' · 全屏键盘报 ' + lf.vkb + 'px' : '') +
        ' · 焦点 ' + (lf.active || '?');
    })());
    /* 光标被甩的账（2026-12-02）：报「字跑到末尾」时，这几个数就是凭据——
       fling＝平台把选区甩到末尾的次数，fix／bi／layout＝我们各在哪一层搬回去。
       全是 0 ＝这台机器这次没出现，别拿它当有病。 */
    L.push((function () {
      var s = null;
      try { s = XZ.caretStats ? XZ.caretStats() : null; } catch (e) {}
      if (!s) return '光标纠位: 这一版没有计数器';
      return '光标纠位: 平台甩到末尾 ' + s.fling + ' 次 · 组词后搬回 ' + s.fix +
        ' · 落字前纠位 ' + s.bi + ' · 键盘弹起后放回 ' + s.layout;
    })());
    L.push('');
    L.push('--- 检查 ---');
    L.push((over.list.length ? '✗' : '✓') + ' 横向溢出：' + (over.list.length ? over.list.length + ' 枚（扫了 ' + over.scanned + '/' + over.total + ' 个节点）' : '没找到越界元素（扫了 ' + over.scanned + ' 个节点）'));
    over.list.forEach(function (s) { L.push('    ' + s); });
    if (over.total > over.scanned) L.push('    ⚠ 节点太多，只扫了前 ' + over.scanned + ' 个；名单为空不代表整页都没越界');
    L.push((small.length ? '✗' : '✓') + ' 字号地板（正文 ≥11px）：' + (small.length ? small.length + ' 枚偏小' : '符合'));
    small.forEach(function (s) { L.push('    ' + s); });
    L.push('✓ 视口单位：dvh 与 inner 高差 ' + Math.abs((vh['100dvh'] || window.innerHeight) - window.innerHeight) + 'px');
    L.push((parseFloat(kb) > 0 ? '⚠' : '✓') + ' 键盘让位：' +
      (parseFloat(kb) > 0 ? '键盘弹起 ' + kb + '，正文区应已缩'
        : (nk && nk.need > 0 ? '⚠ 原生量到键盘、还要补 ' + nk.need + 'px，网页没补上'
          : (nk && nk.raw > 0 ? '布局已让过（原生量到 ' + nk.raw + 'px，不用网页再补）' : '键盘没弹起'))));
    L.push('');
    L.push('--- 浮层（fixed/sticky，z≥20，取最高 8 层） ---');
    if (!ly.length) L.push('无');
    ly.forEach(function (x) { L.push('z=' + x.z + '  ' + x.name); });
    L.push('');
    L.push('--- 当前页面 ---');
    L.push('hash: ' + (location.hash || '#/home') + ' · 视图类: ' + safe(function () {
      var v = document.querySelector('.view');
      return v ? String(v.className).replace(/\s+/g, ' ').trim() : '无';
    }, '?'));
    L.push('滚动: scrollY=' + Math.round(window.scrollY || 0) + ' · 根字号: ' + safe(function () {
      return getComputedStyle(document.documentElement).fontSize;
    }, '?') + ' · 元素数: ' + document.getElementsByTagName('*').length);
    L.push('帧率: ' + (fps ? fps + ' fps（0.5 秒实测）' : '未测'));
    return L.join('\n');
  }

  /* ---------------- 面板 ---------------- */
  function esc(s) {
    return safe(function () { return XZ.esc(s); }, String(s || '').replace(/[&<>]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c];
    }));
  }

  function fileOf(kind) {
    var d = new Date();
    return '序字卡-' + kind + '-' + ymd(d) + '-' + hhmmss(d) + '.txt';
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          if (XZ.toast) XZ.toast('已复制，粘贴给作者就行');
        }, function () { fallbackCopy(text); });
        return;
      }
    } catch (e) {}
    fallbackCopy(text);
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.parentNode.removeChild(ta);
      if (XZ.toast) XZ.toast('已复制，粘贴给作者就行');
    } catch (e) {
      if (XZ.toast) XZ.toast('这台机器不让复制，用「导出 .txt」吧');
    }
  }

  function open(kind) {
    kind = kind === 'screen' ? 'screen' : 'info';
    var title = kind === 'screen' ? '屏幕诊断' : '信息诊断';
    var kindName = kind === 'screen' ? '屏幕诊断' : '信息诊断';
    var text = kind === 'screen' ? screenText() : infoText();
    var errCount = readErrs().length;
    var body =
      '<div class="diag-wrap">' +
      '<p class="hint">这一页只读：把下面这段发给作者，比截图更容易定位。不含聊天、字卡正文。</p>' +
      '<div class="diag-acts">' +
      '<button type="button" class="diag-btn" data-act="copy">复制</button>' +
      '<button type="button" class="diag-btn" data-act="save">导出 .txt</button>' +
      (kind === 'screen' ? '<button type="button" class="diag-btn" data-act="remeasure">重新量</button>' : '') +
      (kind === 'info' ? '<button type="button" class="diag-btn" data-act="clear"' + (errCount ? '' : ' disabled') + '>清空错误（' + errCount + '）</button>' : '') +
      '</div>' +
      '<pre class="diag-out" id="diagOut">' + esc(text) + '</pre>' +
      '</div>';
    XZ.sheet(title, body, function (bd) {
      var out = bd.querySelector('#diagOut');
      function render(t) { if (out) out.textContent = t; }
      function wire() {
        bd.querySelectorAll('[data-act]').forEach(function (b) {
          b.addEventListener('click', function () {
            var act = b.getAttribute('data-act');
            if (act === 'copy') copyText(out ? out.textContent : '');
            else if (act === 'save') {
              var ok = safe(function () {
                return XZ.download && XZ.download(fileOf(kindName), out ? out.textContent : '', 'text/plain');
              }, false);
              if (XZ.toast) XZ.toast(ok ? '已导出到「下载」' : '没导出去，先用「复制」');
            } else if (act === 'clear') {
              try { localStorage.removeItem(EKEY); } catch (e) {}
              b.disabled = true;
              b.textContent = '清空错误（0）';
              if (XZ.toast) XZ.toast('错误记录已清空');
            } else if (act === 'remeasure') {
              var t2 = screenText();
              render(t2);
              measureFps(function (fps) { render(screenText(fps)); });
            }
          });
        });
      }
      wire();
      if (kind === 'screen') measureFps(function (fps) { render(screenText(fps)); });
    }, { full: true });
  }

  /* 0.5 秒实测帧率：只在这一页点开时跑，静息零开销。 */
  function measureFps(cb) {
    try {
      var frames = 0;
      var t0 = performance.now();
      (function tick() {
        frames++;
        var dt = performance.now() - t0;
        if (dt < 500) requestAnimationFrame(tick);
        else cb(Math.round(frames * 1000 / dt));
      })();
    } catch (e) { cb(0); }
  }

  XZ.Diag = {
    open: open,
    info: infoText,
    screen: screenText,
    errs: readErrs,
    clearErrs: function () { try { localStorage.removeItem(EKEY); } catch (e) {} },
    pushErr: pushErr
  };
})();
