/* ===========================================================
   序字卡 · 线上版本检测（js/update-check.js）
   ------------------------------------------------------------
   线上（GitHub Pages）每推一次 main 都会重出 dist/，version.json 跟着
   js/version.js 的产品号走。这一页开着的时候定时拉一次线上那份：
     · 线上比本页新 → 弹「发现新版本」，可以稍后，也可以立即刷新；
     · 一样或更旧 → 什么也不做。
   口径：
     · 只跑在网页里：Capacitor APK 走安装包更新，不在壳里弹；
     · 开屏／内测门／公告卡／面板／确认框／通话开着时先等着，不抢层——**等着不等于放弃**：
       这一版会一直挂到能弹为止（公告读完点「确认进入」之后马上弹）；
     · 点过「稍后」的那一版不再重复弹（换新版照旧弹）；
     · 版号两个来源（version.json ＋ js/version.js）取较新的那一个——线上一旦出现
       「json 落后、js 已新」的混合部署，只看 json 就永远等不到提示；
     · version.json 不进壳缓存（sw.js 里单独回源），断网就静默跳过；
     · 刷新带 ?v= 时间戳，并**先清掉本站壳缓存**：页面比旧壳新时 sw.js 会直接回源，
       壳缓存清空后连「?v= 没变的老部署」也骗不过去，加到桌面的老壳这才真能换成新版。
   ============================================================ */
(function () {
  'use strict';
  var XZ = window.XZ = window.XZ || {};

  var REMOTE_URL = 'version.json';
  var SKIP_KEY = 'xz-upd-skip';          /* 点过「稍后」的那一版（本机） */
  var CHECK_GAP = 30 * 60 * 1000;        /* 开着页面时的巡检间隔 */
  var RECHECK_GAP = 2 * 60 * 1000;       /* 回前台重查：离上次太近就不查 */
  var FETCH_TIMEOUT = 8000;

  var lastCheck = 0, checking = null, remoteVer = '', dismissed = '', painted = '';

  /* ---------- 更新进度框（参考言字卡） ---------- */
  var upgpEl = null, upgpTimer = 0, upgpRetry = null, upgpMuted = false, refreshing = false;

  function upgpEnsure() {
    if (upgpEl && document.body && document.body.contains(upgpEl)) return upgpEl;
    if (!document.body) return null;
    var d = document.createElement('div');
    d.id = 'updProg'; d.className = 'upgp'; d.hidden = true;
    d.setAttribute('role', 'group');
    d.innerHTML = '<div class="upgp-hd"><span class="upgp-t" role="status" aria-live="polite">正在更新</span>' +
      '<span class="upgp-v"></span><button type="button" class="upgp-x" aria-label="收起">×</button></div>' +
      '<div class="upgp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i class="upgp-fill"></i></div>' +
      '<div class="upgp-ft"><span class="upgp-s"></span><button type="button" class="upgp-retry" hidden>再试一次</button></div>';
    d.querySelector('.upgp-x').addEventListener('click', function () {
      upgpMuted = true;
      upgpHide(0);
    });
    d.querySelector('.upgp-retry').addEventListener('click', function () {
      var f = upgpRetry;
      if (typeof f === 'function') { try { f(); } catch (e) {} }
    });
    document.body.appendChild(d);
    upgpEl = d;
    return d;
  }
  function upgpPaint(st, o) {
    o = o || {};
    var d = upgpEnsure();
    if (!d) return null;
    if (upgpTimer) { clearTimeout(upgpTimer); upgpTimer = 0; }
    if (o.hide || (upgpMuted && st !== 'fail')) { d.hidden = true; return d; }
    d.hidden = false;
    d.dataset.st = st;
    var q = function (s) { return d.querySelector(s); };
    q('.upgp-t').textContent = o.title || '正在更新';
    q('.upgp-v').textContent = o.ver || '';
    q('.upgp-s').textContent = o.sub || '';
    var fill = q('.upgp-fill'), bar = q('.upgp-bar');
    if (st === 'dl' || st === 'done' || st === 'same') {
      var pct = Math.max(0, Math.min(100, Math.round(o.pct || 0)));
      fill.style.width = pct + '%';
      if (bar) {
        bar.setAttribute('aria-valuenow', String(pct));
        bar.setAttribute('aria-valuetext', o.sub || (pct + '%'));
      }
    } else {
      fill.style.width = '';
      if (bar) {
        bar.setAttribute('aria-valuenow', '0');
        bar.setAttribute('aria-valuetext', o.sub || '正在检查');
      }
    }
    var rt = q('.upgp-retry');
    upgpRetry = (typeof o.retry === 'function') ? o.retry : null;
    rt.hidden = !upgpRetry;
    rt.textContent = o.retryLabel || '再试一次';
    if (o.autoHide > 0) upgpTimer = setTimeout(function () { upgpHide(0); }, o.autoHide);
    return d;
  }
  function upgpHide(ms) {
    if (upgpTimer) { clearTimeout(upgpTimer); upgpTimer = 0; }
    var go = function () { if (upgpEl) upgpEl.hidden = true; };
    if (ms > 0) upgpTimer = setTimeout(go, ms);
    else go();
  }
  function upgpVerText() {
    var v = remoteVer || localVer();
    return v ? 'v' + v : '';
  }
  function upgpProg(done, total) {
    var pct = total > 0 ? Math.min(99, Math.round(done / total * 100)) : 0;
    upgpPaint('dl', {
      title: '正在更新', ver: upgpVerText(), pct: pct,
      sub: '已到 ' + done + '/' + total + ' 件（' + pct + '%）· 别退出，拉完自己会重开'
    });
  }
  function upgpFail(sub, retry) {
    upgpPaint('fail', { title: '没更新成功', ver: upgpVerText(), sub: sub, retry: retry });
  }
  function upgpDone() {
    upgpPaint('done', { title: '更新完成', ver: upgpVerText(), pct: 100, sub: '正在重开…' });
    upgpTimer = setTimeout(function () {
      if (!upgpEl || upgpEl.hidden) return;
      upgpPaint('done', {
        title: '更新完成', ver: upgpVerText(), pct: 100, sub: '没能自动重开 · 点这里',
        retry: hardReload, retryLabel: '重开'
      });
    }, 5000);
  }

  function fetchFresh(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var done = false, ctl = null, timer = 0;
      try { ctl = new AbortController(); } catch (e) { ctl = null; }
      function fin(err, res) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) reject(err); else resolve(res);
      }
      timer = setTimeout(function () {
        try { if (ctl) ctl.abort(); } catch (e) {}
        fin(new Error('timeout'));
      }, timeoutMs || 25000);
      try {
        var opts = { cache: 'reload', credentials: 'same-origin' };
        if (ctl) opts.signal = ctl.signal;
        fetch(url, opts).then(function (res) {
          if (!res || !res.ok) fin(new Error('HTTP'));
          else fin(null, res);
        }, function (err) { fin(err); });
      } catch (e) { fin(e); }
    });
  }

  function parseIndexRefs(html, baseUrl) {
    var out = [], seen = {};
    if (!html) return out;
    var doc = null;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { doc = null; }
    if (!doc) return out;
    var nodes = doc.querySelectorAll('script[src], script[data-lazy-src], link[rel="stylesheet"][href]');
    for (var i = 0; i < nodes.length; i++) {
      var raw = nodes[i].getAttribute('src') || nodes[i].getAttribute('data-lazy-src') || nodes[i].getAttribute('href') || '';
      if (!raw) continue;
      var abs = '';
      try { abs = new URL(raw, baseUrl).href; } catch (e) { continue; }
      if (abs.indexOf(location.origin + '/') !== 0) continue;
      if (/\/version\.json(\?|$)/.test(abs)) continue;
      if (abs === baseUrl || seen[abs]) continue;
      seen[abs] = 1;
      out.push(abs);
    }
    return out;
  }

  function prefetchUpdate() {
    return new Promise(function (resolve, reject) {
      (async function () {
        var base = new URL('./', location.href).href;
        var indexUrl = new URL('index.html', base).href;
        var rootRes = await fetchFresh(indexUrl, 25000);
        var html = await rootRes.clone().text();
        var refs = parseIndexRefs(html, indexUrl);
        var targets = [indexUrl].concat(refs);
        var total = targets.length;
        var done = 1, okN = 1, failed = 0;
        var failedNames = [];
        upgpPaint('dl', { title: '正在更新', ver: upgpVerText(), pct: 0, sub: '准备开始下载…' });
        upgpProg(done, total);
        var deadline = Date.now() + 150000;
        var cursor = 1;
        var worker = async function () {
          while (cursor < targets.length) {
            var u = targets[cursor++];
            var left = deadline - Date.now();
            if (left <= 0) {
              failed++;
              if (failedNames.length < 5) failedNames.push(u.replace(location.origin + '/', ''));
              done++;
              upgpProg(done, total);
              continue;
            }
            try {
              await fetchFresh(u, Math.min(25000, left));
              okN++;
            } catch (e) {
              failed++;
              if (failedNames.length < 5) failedNames.push(u.replace(location.origin + '/', ''));
            }
            done++;
            upgpProg(done, total);
          }
        };
        var workers = [];
        var n = Math.min(6, targets.length - 1);
        for (var i = 0; i < n; i++) workers.push(worker());
        await Promise.all(workers);
        resolve({ ok: failed === 0, okN: okN, done: done, total: total, failed: failed, failedNames: failedNames });
      })().catch(reject);
    });
  }

  function localVer() { return String(XZ.VERSION || ''); }

  /* "v0.3.326" / "0.3.326" → [0,3,326]；认不出来给 null */
  function parseVer(v) {
    var m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '').trim());
    return m ? [+m[1], +m[2], +m[3]] : null;
  }
  function isNewer(a, b) {
    var x = parseVer(a), y = parseVer(b);
    if (!x || !y) return false;
    for (var i = 0; i < 3; i++) {
      if (x[i] !== y[i]) return x[i] > y[i];
    }
    return false;
  }
  function skipVer() {
    try { return String(localStorage.getItem(SKIP_KEY) || ''); } catch (e) { return ''; }
  }
  function setSkip(v) {
    try { if (v) localStorage.setItem(SKIP_KEY, v); else localStorage.removeItem(SKIP_KEY); } catch (e) {}
  }
  /* APK 壳里不弹：安装包更新是另一条路（WebView 里拉到的还是包内那份，永远「一样」） */
  function inApp() {
    try {
      if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' &&
        window.Capacitor.isNativePlatform()) return true;
    } catch (e) {}
    return false;
  }
  function splashOn() {
    var b = document.getElementById('boot');
    if (!b || b.classList.contains('boot--out')) return false;
    try { return getComputedStyle(b).display !== 'none'; } catch (e) { return true; }
  }
  /* 现在能不能弹：开屏、内测门、公告卡、面板、确认框、通话——任一个在都先让路 */
  function busy() {
    try {
      if (document.hidden || document.visibilityState === 'hidden') return true;
      if (splashOn()) return true;
      if (XZ.gate && typeof XZ.gate.on === 'function' && XZ.gate.on()) return true;
    } catch (e) {}
    if (document.querySelector('.hello, .ov, .confirm, .call-ov')) return true;
    return false;
  }

  /* iOS：弹键盘/缩放时可见区比布局视口小。fixed 仍按布局视口居中，
     面板下半截会被键盘盖住——把遮罩收进当前可见区，并在弹出前收起键盘。 */
  function fitVisual() {
    if (!mask) return;
    var vv = window.visualViewport;
    if (!vv) return;
    var h = Math.round(vv.height || 0);
    var top = Math.round(vv.offsetTop || 0);
    if (h > 0 && h < window.innerHeight - 40) {
      mask.style.top = top + 'px';
      mask.style.height = h + 'px';
      mask.style.bottom = 'auto';
    } else {
      mask.style.top = '';
      mask.style.height = '';
      mask.style.bottom = '';
    }
  }
  function bindVisual() {
    if (bindVisual._on) return;
    bindVisual._on = true;
    try {
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', fitVisual);
        window.visualViewport.addEventListener('scroll', fitVisual);
      }
      window.addEventListener('resize', fitVisual);
    } catch (e) {}
  }
  function blurEditing() {
    var el = document.activeElement;
    if (!el) return;
    var t = String(el.tagName || '').toUpperCase();
    if (t === 'INPUT' || t === 'TEXTAREA' || el.isContentEditable) {
      try { el.blur(); } catch (e) {}
    }
  }

  /* 2026-12-03：弹窗前收键盘是 iOS 的必需动作（可见区被键盘压掉一半，面板下半截
     会盖住），但无条件 blur 会把正在写的那一句打断——点「稍后」回来，光标丢了、
     得重新点回输入框再找位置。收键盘前记下焦点与选区，「稍后」关窗时原样还回去。
     ⚠ 只记输入控件；「先导出一份备份」那一路不还原（导出面板自己会抢焦点）。 */
  var focusBack = null;
  function inputAt() {
    var el = document.activeElement;
    if (!el) return null;
    var t = String(el.tagName || '').toUpperCase();
    return (t === 'INPUT' || t === 'TEXTAREA' || el.isContentEditable) ? el : null;
  }
  function rememberFocus() {
    var el = inputAt();
    if (!el) { focusBack = null; return; }
    var a = null, b = null;
    try { if (typeof el.selectionStart === 'number') { a = el.selectionStart; b = el.selectionEnd; } } catch (e) {}
    focusBack = { el: el, a: a, b: b, tag: el.tagName };
  }
  function restoreFocus() {
    var f = focusBack;
    focusBack = null;
    if (!f || !f.el || !document.contains || !document.contains(f.el)) return;
    try { f.el.focus(); } catch (e) {}
    try {
      if (typeof f.a === 'number' && typeof f.el.setSelectionRange === 'function') {
        f.el.setSelectionRange(f.a, typeof f.b === 'number' ? f.b : f.a);
      }
    } catch (e) {}
  }

  /* ---------- 弹窗（一次建好，之后只换文案） ---------- */
  var mask = null;
  var REFRESH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/>' +
    '<path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10"/><path d="M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/></svg>';

  /* ---------- 样式兜底（2026-12-03 · vivo X100s / 永恒浏览器） ----------
     现象：点输入框、点页面任意处，屏幕上一闪而过一枚巨大的「圆环箭头」，
     正是这张提醒的图标。
     量下来（_scratch/xz_upd_flash_probe*.cjs）：`.xz-upd` 的规则全在
     css/muse-views.css 末尾；有些设备的壳缓存里那份 CSS 还停在**这张提醒
     出现之前**（新 JS ＋ 旧 CSS 的混住窗口），遮罩就退回普通 div——
     图标按 SVG 默认尺寸铺成整屏宽（393×393），整块 643px 高排在 .app 底下
     （y=873，正好是首屏下沿）。点输入框时键盘弹起、浏览器要把输入框滚进
     视野，页面正好多出这段可滚区，这块就被带上来；键盘一收又滚回去，
     读作「一闪而过的圆环」。
     这里只在 `.xz-upd` 确实没生效时，就地补一份最小可用的样式：
     规则齐全的设备连 <style> 都不建，正常外观一个字不动。
     ⚠ 规则都挂在 `html.xz-upd-fb` 下：真 CSS 后来到了，把类摘掉就干净退回。
     ⚠ 别改成给所有设备常驻注入——那会和 muse-views.css 两处打架。 */
  var FB_ID = 'xzUpdFb';
  var FB_CSS = [
    'html.xz-upd-fb .xz-upd{position:fixed;top:0;right:0;bottom:0;left:0;z-index:170;display:flex;align-items:flex-start;justify-content:center;box-sizing:border-box;padding:calc(20px + var(--xzk-safe-top,env(safe-area-inset-top,0px))) 18px calc(20px + env(safe-area-inset-bottom,0px));background:rgba(30,30,30,.42);overflow-y:auto;-webkit-overflow-scrolling:touch}',
    'html.xz-upd-fb .xz-upd[hidden]{display:none!important}',
    'html.xz-upd-fb .xz-upd-panel{width:100%;max-width:360px;flex:0 0 auto;margin:auto;box-sizing:border-box;background:var(--paper,#fff);color:var(--text,#242424);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.28);padding:22px 20px 16px;text-align:center}',
    'html.xz-upd-fb .xz-upd-badge{width:42px;height:42px;margin:0 auto 10px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--card-2,#f2f2f2);color:var(--text-2,#555);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}',
    'html.xz-upd-fb .xz-upd-badge svg{width:21px;height:21px}',
    'html.xz-upd-fb .xz-upd-tt{margin:0 0 4px;font-size:15.5px;line-height:1.4;letter-spacing:.02em;font-weight:600}',
    'html.xz-upd-fb .xz-upd-when{margin:0 0 10px;font-size:11.5px;line-height:1.5;letter-spacing:.02em;color:var(--text-3,#888)}',
    'html.xz-upd-fb .xz-upd-bd{margin:0 0 16px;font-size:12.5px;line-height:1.75;color:var(--text-2,#555);text-align:left}',
    'html.xz-upd-fb .xz-upd-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
    'html.xz-upd-fb .xz-upd-btn{height:38px;border-radius:999px;border:0;font:inherit;font-size:13px;letter-spacing:.06em;cursor:pointer;background:var(--tint,#ececec);color:var(--text,#242424);box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}',
    'html.xz-upd-fb .xz-upd-btn.ghost{background:transparent;color:var(--text-2,#555)}',
    'html.xz-upd-fb .xz-upd-btn[disabled]{opacity:.6;pointer-events:none}',
    'html.xz-upd-fb .xz-upd-note{margin:12px 0 0;font-size:10.5px;line-height:1.6;color:var(--text-3,#888)}',
    'html.xz-upd-fb .xz-upd-backup{margin-top:6px;padding:4px 2px;border:0;background:none;font:inherit;font-size:11.5px;color:var(--text-2,#555);text-decoration:underline;text-underline-offset:3px;cursor:pointer}'
  ].join('\n');

  /* 真正的样式到没到：遮罩必须是 fixed，圆环得量得出宽。
     只查 position 不够——半套 CSS（圆环那条丢了）照样会把 SVG 撑成整屏宽；
     矮屏那份 v267 会把圆环收到 34/17，这里只要求「量得出一个正宽度」，
     不写死 42/21（否则矮屏上会被误判成没样式）。 */
  function pxw(v) {
    var n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }
  function styleLive(el) {
    try {
      if (getComputedStyle(el).position !== 'fixed') return false;
      var badge = el.querySelector('.xz-upd-badge');
      var svg = el.querySelector('.xz-upd-badge svg');
      if (badge && pxw(getComputedStyle(badge).width) <= 0) return false;
      if (svg && pxw(getComputedStyle(svg).width) <= 0) return false;
      return true;
    } catch (e) { return false; }
  }
  function ensureFallback(el) {
    if (!el || !document.documentElement) return;
    var root = document.documentElement;
    if (styleLive(el)) {
      if (root.classList.contains('xz-upd-fb')) root.classList.remove('xz-upd-fb');
      return;
    }
    if (!document.getElementById(FB_ID)) {
      var tag = document.createElement('style');
      tag.id = FB_ID;
      tag.textContent = FB_CSS;
      (document.head || root).appendChild(tag);
    }
    root.classList.add('xz-upd-fb');
  }

  function ensureMask() {
    if (mask && mask.parentNode) return mask;
    mask = document.createElement('div');
    mask.className = 'xz-upd';
    mask.id = 'xzUpd';
    mask.hidden = true;
    mask.innerHTML =
      '<div class="xz-upd-panel" role="alertdialog" aria-modal="true" aria-labelledby="xzUpdTitle" aria-describedby="xzUpdBd">' +
        '<div class="xz-upd-badge">' + REFRESH_ICON + '</div>' +
        '<p class="xz-upd-tt" id="xzUpdTitle">发现新版本</p>' +
        '<p class="xz-upd-when"></p>' +
        '<p class="xz-upd-bd" id="xzUpdBd">线上又更新了。刷新一下就进新版，只要几秒。<br>' +
          '数据只保存在这台设备的浏览器里，刷新前可以先导出一份备份。</p>' +
        '<div class="xz-upd-acts">' +
          '<button class="xz-upd-btn ghost" type="button" data-upd="later">稍 后</button>' +
          '<button class="xz-upd-btn" type="button" data-upd="go">立即刷新</button>' +
        '</div>' +
        '<p class="xz-upd-note">刷新会重新加载页面，正在看的这一屏会回到开头</p>' +
        '<button class="xz-upd-backup" type="button" data-upd="backup">先导出一份备份 ›</button>' +
      '</div>';
    document.body.appendChild(mask);
    mask.addEventListener('click', onMaskClick);
    return mask;
  }

  function closeMask(restore) { if (mask) mask.hidden = true; if (restore) restoreFocus(); }

  function paint(v) {
    var m = ensureMask();
    /* 这一张写的是哪一版：点「稍后」记它，不记 remoteVer——
       量具/调试走 show() 直弹某一版时，两者可能不是同一个号。 */
    painted = String(v || '');
    /* 样式缺了就先把兜底挂上，再亮出来——绝不把没样式的整块排进正文流。 */
    ensureFallback(m);
    /* 先记下正在写字的落点，再收键盘：iOS 上键盘会把可见区压到一半，
       面板下半截会被盖住——键盘照收，点「稍后」再把光标还回去。 */
    rememberFocus();
    blurEditing();
    var when = m.querySelector('.xz-upd-when');
    if (when) when.textContent = '最新 ' + v + ' · 这一页还是 ' + localVer();
    var go = m.querySelector('[data-upd="go"]');
    if (go) { go.disabled = false; go.textContent = '立即刷新'; }
    m.hidden = false;
    bindVisual();
    fitVisual();
    try { requestAnimationFrame(fitVisual); } catch (e) { setTimeout(fitVisual, 30); }
  }

  function onMaskClick(e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-upd]') : null;
    if (!b || !mask || !mask.contains(b)) return;
    var act = b.getAttribute('data-upd');
    if (act === 'later') {
      /* 这一版不再弹；换一版线上号照旧会再弹（记眼前这张写的号，不记 remoteVer） */
      dismissed = painted || remoteVer;
      setSkip(dismissed);
      closeMask(true);   /* 接着写：焦点与光标回到原处 */
      return;
    }
    if (act === 'go') {
      if (b.disabled) return;
      b.disabled = true;
      b.textContent = '正在刷新…';
      refresh();
      return;
    }
    if (act === 'backup') {
      closeMask(false);   /* 导出面板自己会抢焦点，别把光标塞回聊天框 */
      try { if (XZ.openExportData) XZ.openExportData(); } catch (err) {}
      /* 备份面板关掉之后，如果还没刷新、也没点稍后，再把这张提醒放回来 */
      rearmAfterSheet(painted || remoteVer);
    }
  }

  /* 备份面板一开，DOM 里就有 .ov；等它被摘掉再放提醒。
     ⚠ 别拿 XZ._sheetEl 判：closeSheet 只把 ov 置空，_sheetEl 留着旧节点。 */
  function rearmAfterSheet(v) {
    var t0 = Date.now();
    var tick = setInterval(function () {
      if (Date.now() - t0 > 3 * 60 * 1000) { clearInterval(tick); return; }
      if (document.querySelector('.ov, .confirm')) return;
      clearInterval(tick);
      maybeShow(v);
    }, 700);
  }

  /* ---------- 刷新 ---------- */
  function hardReload() {
    try {
      location.replace(location.pathname + '?v=' + Date.now() + (location.hash || ''));
    } catch (e) {
      try { location.reload(); } catch (e2) {}
    }
  }
  /* 清壳（2026-12-04，用户：「ios 和安卓，浏览器网页添加到桌面使用的总是拉取最新版失败，
     没有版本更新的提示」）。最顽固的一种壳：线上 index.html 的 ?v= 和 sw.js 的 VER
     都没变（那次部署没盖戳），sw 的「带 ?v= 就缓存优先」就永远发回安装那一代的旧 JS，
     点多少次「立即刷新」都还是旧版。壳删掉之后哪怕旧 worker 还在，
     caches.match 落空也会走网络，新版这一下就下来了；新 worker 起来会自己重灌壳。
     ⚠ 断网时不动手（不然重开只剩一张白页）：在线才清。 */
  function purgeShell() {
    try {
      if (!('caches' in window)) return Promise.resolve();
      if (navigator.onLine === false) return Promise.resolve();
      return caches.keys().then(function (ks) {
        return Promise.all(
          ks.filter(function (k) { return /^xz-v/.test(k); })
            .map(function (k) { return caches.delete(k); })
        );
      }).catch(function () {});
    } catch (e) { return Promise.resolve(); }
  }
  /* 光删壳还不够（2026-12-04 实测）：没盖戳的那次部署里 index.html 的 ?v= 也没变，
     下一趟加载还是那几个 URL —— 浏览器自己的 HTTP 缓存（GitHub Pages 给 max-age=600）
     里躺着的还是上一份，sw 拿到的也是它。所以刷新前把**本页正在用的**脚本/样式
     挨个用 cache:'reload' 抓一遍：reload 绕过 HTTP 缓存、把新字节写回去，
     顺带让 sw 的 fetchAndCache 也换成新的。用 6 条并发，最多等 4500ms（refresh 里的兜底）。 */
  function freshUrls() {
    var seen = {}, out = [];
    var push = function (u) {
      if (!u) return;
      try {
        var abs = new URL(u, location.href).href;
        if (!/^https?:/.test(abs) || seen[abs]) return;
        seen[abs] = 1; out.push(abs);
      } catch (e) {}
    };
    try {
      var ns = document.querySelectorAll('script[src], link[rel="stylesheet"][href]');
      for (var i = 0; i < ns.length; i++) {
        push(ns[i].getAttribute('src') || ns[i].getAttribute('href'));
      }
    } catch (e) {}
    push('index.html');
    return out;
  }
  function warmFresh() {
    var urls = freshUrls(), i = 0, workers = 6;
    var one = function () {
      if (i >= urls.length) return Promise.resolve();
      var u = urls[i++];
      return fetch(u, { cache: 'reload', credentials: 'same-origin' })
        .catch(function () {})
        .then(one);
    };
    var list = [];
    for (var k = 0; k < workers; k++) list.push(one());
    return Promise.all(list);
  }
  function refresh() {
    /* 带进度框的整套更新（参考言字卡）：
       ① 拉线上新版 index，解析它引用的全部 JS/CSS（含 data-lazy-src），逐件下载并推进度；
       ② 把新 worker 叫起来 + 删掉旧壳缓存 + reload 预热一次，让新字节进 HTTP 缓存；
       ③ 全部到齐才带 ?v= 时间戳硬刷；中途失败就停在「没更新成功」并给「再试一次」。 */
    if (refreshing) return;
    refreshing = true;
    upgpMuted = false;
    try { if (mask && !mask.hidden) closeMask(false); } catch (e) {}
    var retry = function () { refresh(); };
    upgpPaint('check', { title: '正在更新', ver: upgpVerText(), sub: '正在检查新版本…' });
    /* 线上版号只用来给进度框标版本，拉不到不挡下载 */
    fetchRemote().then(function (d) {
      if (d && d.ver) {
        remoteVer = String(d.ver);
        if (upgpEl && !upgpEl.hidden && upgpEl.dataset.st === 'check') upgpPaint('check', { title: '正在更新', ver: upgpVerText(), sub: '正在检查新版本…' });
      }
    }, function () {});
    var reg = null;
    try { reg = navigator.serviceWorker && navigator.serviceWorker.getRegistration ? navigator.serviceWorker.getRegistration() : null; } catch (e) {}
    /* 把新 worker 叫起来（它会 skipWaiting，安装期用 cache:'reload' 重灌壳）；
       不阻塞进度框：真正保底的换版由预取 + 清壳 + ?v= 时间戳完成 */
    try {
      if (reg && typeof reg.then === 'function') {
        reg.then(function (r) {
          if (r && typeof r.update === 'function') return Promise.resolve(r.update());
        }).catch(function () {});
      }
    } catch (e) {}
    if (!/^https?:$/.test(location.protocol) || typeof fetch !== 'function') {
      refreshing = false;
      upgpFail('这个环境没法在线更新 · 点「再试一次」或手动刷新', retry);
      return;
    }
    purgeShell().catch(function () {}).then(prefetchUpdate).then(function (r) {
      if (!r.ok) {
        refreshing = false;
        var tn = r.total ? '（已下载 ' + r.okN + '/' + r.total + ' 件）' : '';
        upgpFail('新版没下完' + tn + ' · 换个网络再点「再试一次」', retry);
        return;
      }
      return warmFresh().catch(function () {}).then(function () {
        upgpDone();
        setTimeout(hardReload, 120);
        /* 极少数环境会拦下 reload：3.5 秒后放开闸门，别让后续更新点不动 */
        setTimeout(function () { refreshing = false; }, 3500);
      });
    }, function () {
      refreshing = false;
      upgpFail('问不到新版本 · 连上网后点「再试一次」', retry);
    });
  }

  /* ---------- 拉线上版本 ----------
     两个来源，**取较新的那一个**（2026-12-04 实测线上就是这样）：
       · version.json —— 构建时从 js/version.js 重出，本该最权威，但部署有可能只换了
         js 没换它（线上那份停在 0.3.452，而 js/version.js 已经是 0.3.485）；
       · js/version.js —— 站点自己的版本文件，跟着代码走。
     只看 json 会一直报「线上也是这一版」：加到桌面的壳永远等不到提示，用户读到
     「拉取最新版失败」。两个都问一遍，谁新信谁；两个都问不到才算失败。 */
  function fetchJsonVer() {
    var url = REMOTE_URL + '?ts=' + Date.now();
    return new Promise(function (resolve, reject) {
      var to = setTimeout(function () { reject(new Error('timeout')); }, FETCH_TIMEOUT);
      fetch(url, { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
        clearTimeout(to);
        if (!r.ok) { reject(new Error('http ' + r.status)); return; }
        r.json().then(function (d) {
          var v = d && d.ver != null ? String(d.ver) : '';
          if (parseVer(v)) resolve(v); else reject(new Error('bad version.json'));
        }, reject);
      }, function (e) { clearTimeout(to); reject(e); });
    });
  }
  function fetchJsVer() {
    /* ⚠ 线上那份是 minify 过的，变量名被压成 E.VERSION —— 别按 XZ.VERSION 认字；
       也别匹配 VERSION_DATE / VERSION_STAGE（那个 `=` 紧跟 VERSION 的要求已经排掉了）。
       不带查询串：sw 里 cacheKey 只摘 `v`，多一个时间戳参数会让壳缓存一路涨。 */
    return new Promise(function (resolve, reject) {
      var to = setTimeout(function () { reject(new Error('timeout')); }, FETCH_TIMEOUT);
      fetch('js/version.js', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) {
        clearTimeout(to);
        if (!r.ok) { reject(new Error('http ' + r.status)); return; }
        r.text().then(function (t) {
          var m = /\.VERSION\s*=\s*['"]([^'"]+)['"]/.exec(String(t || ''));
          var v = m ? m[1].trim() : '';
          if (parseVer(v)) resolve(v); else reject(new Error('bad version.js'));
        }, reject);
      }, function (e) { clearTimeout(to); reject(e); });
    });
  }
  function fetchRemote() {
    var a = fetchJsonVer().then(function (v) { return v; }, function () { return ''; });
    var b = fetchJsVer().then(function (v) { return v; }, function () { return ''; });
    return Promise.all([a, b]).then(function (r) {
      var av = r[0], bv = r[1], best = av || bv;
      if (!best) throw new Error('no remote version');
      if (av && bv && isNewer(bv, av)) best = bv;
      return { ver: best };
    });
  }

  /* 线上有新版、这会儿却弹不出来（公告卡／面板／通话／后台）时，**不许把这一版丢掉**
     （2026-12-04 用户实报「没有版本更新的提示」）：公告卡要人读完点「确认进入」，
     旧口径 40×1.5s 一到就撒手，下一次巡检又在 30 分钟后——等于整场不提示。
     现在改成挂着这一版：每 1.2 秒看一眼，能弹了就弹，不看次数；
     人点了「稍后」、或者本页自己追上了，才把挂着的清掉。 */
  var pendingVer = '', pendingTimer = null;
  function clearPending() {
    pendingVer = '';
    if (pendingTimer) { clearInterval(pendingTimer); pendingTimer = null; }
  }
  function kickPending() {
    if (!pendingVer || pendingTimer) return;
    pendingTimer = setInterval(function () {
      var v = pendingVer;
      if (!v) { clearPending(); return; }
      if (skipVer() === v || dismissed === v) { clearPending(); return; }
      if (!isNewer(v, localVer())) { clearPending(); return; }
      if (mask && !mask.hidden) return;            /* 已经开着 */
      if (busy()) return;
      clearPending();
      paint(v);
    }, 1200);
  }
  function maybeShow(v) {
    v = String(v || '');
    if (!v || !isNewer(v, localVer())) { if (pendingVer === v) clearPending(); return; }
    if (skipVer() === v || dismissed === v) return;
    if (mask && !mask.hidden) return;              /* 已经开着 */
    if (busy()) { pendingVer = v; kickPending(); return; }
    clearPending();
    paint(v);
  }

  function check() {
    if (inApp()) return Promise.resolve('app');
    if (checking) return checking;
    var here = localVer();
    if (!parseVer(here)) return Promise.resolve('no-ver');
    checking = fetchRemote().then(function (d) {
      checking = null;
      lastCheck = Date.now();
      var v = d && d.ver != null ? String(d.ver) : '';
      if (!parseVer(v)) return 'fail';
      remoteVer = v;
      if (!isNewer(v, here)) {
        /* 已经追上（或线上更旧）：清掉旧的「稍后」记号，免得下一次同号被它挡住 */
        if (skipVer() && !isNewer(skipVer(), here)) setSkip('');
        clearPending();     /* 本页已经是这一版了，挂着的那张不用再等 */
        return 'same';
      }
      if (skipVer() === v || dismissed === v) return 'skip';
      maybeShow(v);
      return 'newer';
    }, function () {
      checking = null;
      lastCheck = Date.now();
      return 'fail';
    });
    return checking;
  }

  function boot() {
    /* 系统浮窗页不查版本、更不弹刷新——它只是一扇聊天窗。 */
    if (XZ.floatPage && XZ.floatPage()) return;
    /* 先等开屏落定。公告卡要用户点「确认进入」，busy() 会一直等到那一步。 */
    var wait = 4200;
    try { wait = Math.max(1200, 4200 - performance.now()); } catch (e) {}
    setTimeout(check, wait);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      kickPending();      /* 挂着的那一版：回到前台先补一次（公告/面板刚关掉也算） */
      if (Date.now() - lastCheck < RECHECK_GAP) return;
      check();
    });
    setInterval(function () { if (!document.hidden) check(); }, CHECK_GAP);
  }

  XZ.updateCheck = {
    check: check,
    /* 量具/调试：直接按某一版弹出来（不经过网络） */
    show: function (v) { maybeShow(String(v || remoteVer)); },
    /* ---------- 公告卡「检查更新」那一行（2026-12-04，参考言字卡 #ageGateUpdate）----------
       只问一次线上版号、把结果原话回执给调用方，自己不弹窗、不落 skip、不碰 dismissed——
       弹窗是后台 check() 的职责，公告卡这一行只负责「当着人的面查一遍＋给一条手动拉新版的路」。
       回执 state：newer（线上更新）／same（一样或更旧）／fail（网络没答上）／app（APK 壳，不查）／no-ver。
       ⚠ APK 壳沿用本文件口径：拉到的还是包内那份 version.json，永远「一样」＝假话，直接回 app 不亮行。 */
    probe: function (cb) {
      cb = typeof cb === 'function' ? cb : function () {};
      if (inApp()) { cb('app', ''); return; }
      if (!parseVer(localVer())) { cb('no-ver', ''); return; }
      fetchRemote().then(function (d) {
        var v = d && d.ver != null ? String(d.ver) : '';
        if (!parseVer(v)) { cb('fail', ''); return; }
        remoteVer = v;
        if (isNewer(v, localVer())) { cb('newer', v); return; }
        /* 已经追上：顺手清掉旧的「稍后」记号（与 check() 同一条，免得下一次同号被它挡住） */
        if (skipVer() && !isNewer(skipVer(), localVer())) setSkip('');
        cb('same', v);
      }, function () { cb('fail', ''); });
    },
    /* 手动拉新版：公告卡「点按拉取新版」走这条——与弹窗「立即刷新」同一只手
      （先把 SW 叫起来，再带 ?v= 时间戳硬刷，页面比旧壳新时 sw.js 直接回源）。 */
    refresh: refresh,
    state: function () {
      return {
        here: localVer(), remote: remoteVer, skip: skipVer(),
        dismissed: dismissed, last: lastCheck, busy: busy(),
        pending: pendingVer
      };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
