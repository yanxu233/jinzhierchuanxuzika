/* ===========================================================
   _smoke_keep_time.cjs — 后台保活真实时间账 + APK / 网页两套设计（2026-12-30）
   跑法：node tools/_smoke_keep_time.cjs （自起随机端口 + 无头 Chrome；支持 XZ_SERVE=dist）

   用户三问：
     「序字卡的后台保活最久可以多久」
     「显示的后台保活时间没有按当天真实时间统计，无法查看真实时间段」
     「没有根据 apk 和网页做两种设计，本来正常来说 apk 的保活和后台消息弹窗的能力不应该更强吗」

   守这些：
     A 静态：keepLog 有默认值与 load 白名单；keepalive 账按自然日记真实起止（a/b）并暴露
       XZ.keepLog.tick/today/fmtDur；APK 用原生服务 since，网页只记后台音频在播；
       原生 keepHealth 回 since；app.js 两套徽标 / 说明 / 时间段节点；CSS v559；英译
     B 网页运行期：卡片是 kp-web（徽标「网页 · 受浏览器限制」）、没有原生体检行；
       注入今天两段真实时间 → 显示 01:00–02:30 / 14:05–14:35、总时长与最长一段；
       真切后台音频在播 → 记一段 open web，时间推进段尾变长，回前台收住
     C 模拟 APK 运行期：卡片是 kp-apk（徽标「APK 原生 · 更强」）、原生体检行与打一拍在；
       状态显示真实钟点 + 「分钟前」；XZ.keepLog 按原生 since 起段、跨零点切段、服务重启断段、
       服务停掉收段；全部用真实 HH:MM 区间显示
     D 320 窄屏不横溢 + 零异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-keep-time-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const coreSrc = src('js/core.js');
const keepSrc = src('js/keepalive.js');
const appSrc = src('js/app.js');
const cssSrc = src('css/muse-views.css');
const langSrc = src('js/lang-en.js');
const svcJava = src('android-app/android/app/src/main/java/com/xuzika/app/XzKeepAliveService.java');
const mainJava = src('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');

console.log('[A] 静态');
ok('A1 core 默认值有 keepLog，且在 load 白名单里',
  /keepLog:\s*\{\s*days:\s*\{\}\s*\}/.test(coreSrc) && /'askHistGroups',\s*'use',\s*'keepLog'/.test(coreSrc));
ok('A2 keepalive 暴露 XZ.keepLog（tick/today/fmtDur），账面按自然日真实起止记',
  /XZ\.keepLog\s*=/.test(keepSrc) && /logAdvance/.test(keepSrc) && /logDayKey/.test(keepSrc) &&
  /logDayStart/.test(keepSrc) && /a:\s*start,\s*b:\s*now,\s*k:\s*kind,\s*o:\s*1/.test(keepSrc));
ok('A3 两种口径分开：APK 用原生服务 since，网页只记 hidden + 音频真在播',
  /logApkSince/.test(keepSrc) && /h\.since|Number\(h\.since\)/.test(keepSrc) &&
  /hiddenNow\(\)\s*&&\s*engineAlive\(\)/.test(keepSrc) && /kind === 'apk'/.test(keepSrc) && /kind === 'web'/.test(keepSrc));
ok('A4 跨零点切段 + since 变化断段 + 页面关闭落盘',
  /day !== today/.test(keepSrc) && /since > s\.a \+ 5000/.test(keepSrc) &&
  /window\.addEventListener\('pagehide'/.test(keepSrc) && /close:\s*function/.test(keepSrc));
ok('A5 原生服务 onCreate/stop/onDestroy 落 since，keepHealth 回传；心跳账本 + 省电模式',
  /KEY_SINCE/.test(svcJava) && /setSince\(this, System\.currentTimeMillis\(\)\)/.test(svcJava) &&
  /setSince\(ctx, 0L\)/.test(svcJava) && /setSince\(this, 0L\)/.test(svcJava) &&
  /static long since\(Context ctx\)/.test(svcJava) && /o\.put\("since",\s*XzKeepAliveService\.since/.test(mainJava) &&
  /KEY_TICKS = "tickHistory"/.test(src('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java')) &&
  /addTick\(ctx, tickAt\)/.test(src('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java')) &&
  /static String tickHistory/.test(src('android-app/android/app/src/main/java/com/xuzika/app/XzQuickActionReceiver.java')) &&
  /o\.put\("tickHistory",\s*XzQuickActionReceiver\.tickHistory/.test(mainJava) &&
  /o\.put\("powerSave",\s*powerSave\)/.test(mainJava) && /isPowerSaveMode\(\)/.test(mainJava) &&
  /KEY_NLOG = "nk_days"/.test(svcJava) && /nativeLogStart/.test(svcJava) && /nativeLogStop/.test(svcJava) &&
  /nativeLogJson/.test(svcJava) && /o\.put\("nativeLog",\s*XzKeepAliveService\.nativeLogJson/.test(mainJava));
ok('A6 app.js 两套完整设计：platformBanner + 两套保活卡（hero/cap/health）＋两套通知能力头',
  /var nativeKeep = !!\(XZ\.native && XZ\.native\.keepAvailable\)/.test(appSrc) &&
  /var platformBanner =/.test(appSrc) && /np-plat/.test(appSrc) &&
  /class="pcard kp-card kp-apk"/.test(appSrc) && /class="pcard kp-card kp-web"/.test(appSrc) &&
  /kp-hero-ok/.test(appSrc) && /kp-hero-warn/.test(appSrc) && /kp-cap/.test(appSrc) &&
  /kp-health/.test(appSrc) && /id="kpHeroTi"/.test(appSrc) && /id="kpHeroDot"/.test(appSrc) &&
  /bgNotifyHero/.test(appSrc) && /kp-chips/.test(appSrc) &&
  /APK 原生 · 更强/.test(appSrc) && /网页 · 受浏览器限制/.test(appSrc) &&
  /id="stKeepRanges"/.test(appSrc) && /id="stKeepSum"/.test(appSrc) &&
  /paintKeepRanges/.test(appSrc) && /keepClock\(kh\.lastTick\)/.test(appSrc) &&
  /安卓 APK · 原生版/.test(appSrc) && /网页版 · 受浏览器限制/.test(appSrc) &&
  /原生系统通知 · 更强/.test(appSrc) && /浏览器通知 · 能力受限/.test(appSrc));
ok('A6b 三改优化位都在：心跳账 / 7 天历史 / 体检分与告警 / 网页分环境建议 / 引擎实话 / aria-live',
  /id="kpHeroHb"/.test(appSrc) && /id="kpHeroWarn"/.test(appSrc) && /id="kpHealthScore"/.test(appSrc) &&
  /id="kpWebGuide"/.test(appSrc) && /id="stKeepEngine"/.test(appSrc) &&
  /id="stKeepWeekBtn"/.test(appSrc) && /id="stKeepWeek"/.test(appSrc) &&
  /keepHeartbeatText/.test(appSrc) && /keepWeekHtml/.test(appSrc) && /paintKeepEngine/.test(appSrc) &&
  /aria-live="polite"/.test(appSrc) && /keepBrowserLabel/.test(appSrc) && /powerSave/.test(appSrc));
ok('A6c 信息诊断补保活账 / 引擎 / 原生体检与心跳记录',
  /keepLogSummary/.test(src('js/diag.js')) && /keepEngineSummary/.test(src('js/diag.js')) &&
  /nativeKeepSummary/.test(src('js/diag.js')) && /后台保活时段:/.test(src('js/diag.js')) &&
  /保活引擎:/.test(src('js/diag.js')) && /保活体检:/.test(src('js/diag.js')) &&
  /tickHistory/.test(src('js/diag.js')));
ok('A6d 设置页有消息提醒摘要行（APK 待补全/就绪、网页版保活开/关）',
  /k: 'notify', ic: DI\.notify, name: '消息提醒'/.test(appSrc) &&
  /APK 原生 · /.test(appSrc) && /网页版 · 保活/.test(appSrc) && /待补全 /.test(appSrc));
ok('A6f APK 仪表盘 / 向导 / 通知瓦片 / 折叠联系人 / 专属入口 / v562',
  /kp-hb-strip/.test(appSrc) && /kp-tile/.test(appSrc) && /kp-wizard/.test(appSrc) &&
  /kp-ntiles/.test(appSrc) && /kp-perfold/.test(appSrc) && /kp-extra/.test(appSrc) &&
  /paintKeepDashboard/.test(appSrc) && /paintWizard/.test(appSrc) &&
  /paintNotifyTiles/.test(appSrc) && /kpFixNext/.test(appSrc) &&
  /v562 · APK 专属仪表盘/.test(cssSrc) && /\.kp-card \.kp-hb-strip\{/.test(cssSrc) &&
  /\.kp-wizard\{/.test(cssSrc) && /\.kp-card \.kp-ntiles\{/.test(cssSrc) &&
  /\.kp-card \.kp-perfold/.test(cssSrc) && /\.kp-card \.kp-extra-grid\{/.test(cssSrc));
ok('A6e 落盘/扫描节流：60 秒落盘、15 秒扫描、7 天历史接口',
  /LOG_SAVE_EVERY = 60000/.test(keepSrc) && /lnow - logLastScan >= 15000/.test(keepSrc) &&
  /history: logHistory/.test(keepSrc) && /function logHistory/.test(keepSrc));
ok('A6g 首屏今日保活条 + 紧凑平台条 + 平台标题 / v567',
  /id="kpTopStat"/.test(appSrc) && /id="kpTopStatTx"/.test(appSrc) && /paintTopStat/.test(appSrc) &&
  /消息提醒 · ' \+ \(nativeKeep \? 'APK 原生' : '网页版'\)/.test(appSrc) &&
  /v567 · 消息提醒顶部今日统计条/.test(cssSrc) && /\.kp-topstat\{/.test(cssSrc));
ok('A6h 守护状态条 / 后台自测 / 7 天异常标 / v569 / 英译',
  /function keepStatInfo/.test(appSrc) && /id="dwKeepStat"/.test(appSrc) && /dw-keepstat/.test(appSrc) &&
  /id="stKeepSelfTest"/.test(appSrc) && /XZ\.keepTestStart = function/.test(appSrc) &&
  /XZ\.keepTestOnHidden = function/.test(appSrc) && /XZ\.keepTestOnVisible = function/.test(appSrc) &&
  /id="stKeepSelfTestRes"/.test(appSrc) && /kp-week-marks/.test(appSrc) &&
  /function logMergeNative/.test(keepSrc) && /function logMark/.test(keepSrc) &&
  /nativeLog/.test(keepSrc) && /marks:/.test(keepSrc) &&
  /v569 · 守护状态条 \/ 后台自测 \/ 7 天异常标/.test(cssSrc) && /\.dw-keepstat/.test(cssSrc) &&
  /\.kp-testres/.test(cssSrc) && /\.kp-week-marks/.test(cssSrc) &&
  /'后台自测':/.test(langSrc) && /'测 30 秒后台':/.test(langSrc));
ok('A7 旧的 APK 保活小字覆写已撤（不再两套口径）',
  !/前台服务常驻 \+ 15 分钟心跳；通知栏一直有「序字卡正在后台运行」那一条/.test(appSrc));
ok('A8 CSS v559/v560：.kp-* 与 v560 平台总览 / hero / cap / chips，且都不用 --ice',
  /v559 · 后台保活真实时间账/.test(cssSrc) &&
  /\.kp-card \.kp-badge\{/.test(cssSrc) && /\.kp-card \.kp-stat\{/.test(cssSrc) &&
  /\.kp-card \.kp-range\{/.test(cssSrc) &&
  /v560 · 消息提醒：APK 原生 \/ 网页两套完整设计/.test(cssSrc) &&
  /\.np-plat\{/.test(cssSrc) && /\.kp-card \.kp-hero\{/.test(cssSrc) &&
  /\.kp-card \.kp-cap-r\{/.test(cssSrc) && /\.kp-card \.kp-chips\{/.test(cssSrc) &&
  /v561 · 消息提醒优化/.test(cssSrc) && /\.kp-card \.kp-weekbtn\{/.test(cssSrc) &&
  /\.kp-card \.kp-hero-hb\{/.test(cssSrc) && /\.kp-card \.kp-engine\{/.test(cssSrc) &&
  !/v559 · 后台保活真实时间账[\s\S]*?--ice/.test(cssSrc.slice(cssSrc.indexOf('v559 · 后台保活真实时间账'), cssSrc.indexOf('v560 · 消息提醒'))) &&
  !/v560 · 消息提醒：APK 原生 \/ 网页两套完整设计[\s\S]*?--ice/.test(cssSrc.slice(cssSrc.indexOf('v560 · 消息提醒'))) &&
  !/v561 · 消息提醒优化[\s\S]*?--ice/.test(cssSrc.slice(cssSrc.indexOf('v561 · 消息提醒优化'))));
ok('A9 英文词条有平台徽标、总览与完整设计文案',
  /'APK 原生 · 更强'/.test(langSrc) && /'网页 · 受浏览器限制'/.test(langSrc) &&
  /'安卓 APK · 原生版'/.test(langSrc) && /'网页版 · 受浏览器限制'/.test(langSrc) &&
  /'原生系统通知 · 更强'/.test(langSrc) && /'浏览器通知 · 能力受限'/.test(langSrc) &&
  /'今天保活时段'/.test(langSrc) && /Today total/.test(langSrc) && /–now/.test(langSrc) &&
  /'电池优化': 'Battery optimization'/.test(langSrc) && /'开启系统通知':/.test(langSrc) &&
  /'锁屏显示内容':/.test(langSrc) && /'最近 7 天':/.test(langSrc) &&
  /heartbeats in 24h/.test(langSrc) && /'今天保活时段'/.test(langSrc) &&
  /'首次设置守候'/.test(langSrc) && /'APK 专属能力'/.test(langSrc) && /'本次已守'/.test(langSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result && r.result.result.value;
    };
    const evGesture = async x => {
      const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result && r.result.result.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html#/home' });
    for (let i = 0; i < 60; i++) { const got = await ev("typeof XZ==='object' && !!XZ.data && !!document.querySelector('.cx')"); if (got) break; await sleep(200); }
    await sleep(700);

    console.log('\n[B] 网页端：保活卡与真实时间段');
    await ev("XZ.openNotifySettings()");
    await sleep(500);
    const b1 = await ev(`(function(){
      var card=document.querySelector('.kp-card');
      var badge=card?card.querySelector('.kp-badge'):null;
      var plat=document.querySelector('.np-plat');
      var hero=card?card.querySelector('.kp-hero'):null;
      var caps=card?[].slice.call(card.querySelectorAll('.kp-cap-r')):[];
      return {
        cls: card ? card.className : '',
        badge: badge ? badge.textContent : '',
        platCls: plat ? plat.className : '',
        platTxt: plat ? plat.textContent : '',
        heroCls: hero ? hero.className : '',
        heroTxt: hero ? hero.textContent : '',
        notifyHero: (function(){var nc=[].slice.call(document.querySelectorAll('.kp-card')).filter(function(x){return /浏览器后台通知弹窗/.test(x.textContent);})[0]; return nc && nc.querySelector('.kp-hero') ? nc.querySelector('.kp-hero').textContent : '';})(),
        caps: caps.map(function(x){return {cls:x.className, t:x.textContent};}),
        lead: card && card.querySelector('.kp-up') ? card.querySelector('.kp-up').textContent : '',
        guide: (document.querySelector('#kpWebGuide')||{}).textContent || '',
        engine: !!document.querySelector('#stKeepEngine'),
        weekBtn: !!document.querySelector('#stKeepWeekBtn'),
        weekBox: !!document.querySelector('#stKeepWeek'),
        top: (document.querySelector('#kpTopStatTx')||{}).textContent || '',
        ranges: !!document.querySelector('#stKeepRanges'),
        sum: !!document.querySelector('#stKeepSum'),
        batt: !!document.querySelector('#stKeepBatt'),
        alarm: !!document.querySelector('#stKeepAlarm'),
        tickBtn: !!document.querySelector('#stKeepTick'),
        rangesTxt: (document.querySelector('#stKeepRanges')||{}).textContent || '',
        sumTxt: (document.querySelector('#stKeepSum')||{}).textContent || ''
      };
    })()`);
    ok('B1 网页端卡片类 = kp-web、徽标 = 网页 · 受浏览器限制', /\bkp-web\b/.test(b1.cls) && b1.badge === '网页 · 受浏览器限制', b1);
    ok('B2 顶部平台总览是网页版（.np-plat.kp-web）并写明受浏览器限制', /\bkp-web\b/.test(b1.platCls) && /网页版/.test(b1.platTxt) && /浏览器/.test(b1.platTxt), b1.platTxt);
    ok('B2b 网页保活卡有受限主卡（kp-hero-warn）＋能/不能清单 4 行（2 能 2 不能）',
      /\bkp-hero-warn\b/.test(b1.heroCls) && /无法在后台常驻/.test(b1.heroTxt) &&
      b1.caps.length === 4 && b1.caps.filter(c => /\bkp-ok\b/.test(c.cls)).length === 2 &&
      b1.caps.filter(c => /\bkp-no\b/.test(c.cls)).length === 2, b1);
    ok('B2d 网页通知卡有浏览器受限能力头（浏览器通知 · 能力受限）',
      /浏览器通知 · 能力受限/.test(b1.notifyHero) && /页面关掉/.test(b1.notifyHero), b1.notifyHero);
    ok('B2c 网页卡底部写明「要全天稳定用安卓 APK」', /安卓 APK/.test(b1.lead) && /全天稳定/.test(b1.lead), b1.lead);
    ok('B2e 网页分环境指引与引擎行在（按当前浏览器给一句能照做的建议）',
      b1.guide.length > 8 && /(Chrome|Edge|Safari|Firefox|浏览器|电脑|iPhone|Android)/.test(b1.guide) &&
      b1.engine && b1.weekBtn && b1.weekBox, { guide: b1.guide, engine: b1.engine });
    ok('B3 网页端没有原生体检三行与打一拍', !b1.batt && !b1.alarm && !b1.tickBtn, b1);
    ok('B4 时间段与汇总节点在，空账时给「今天还没有保活记录」',
      b1.ranges && b1.sum && /今天还没有保活记录/.test(b1.rangesTxt), b1);
    ok('B4b 首屏顶部今日保活条在，空账时说明前台歇着不算', /今天还没有记录/.test(b1.top) && /前台歇着不算/.test(b1.top), b1.top);

    const b4t = await ev(`(function(){
      var btn=document.querySelector('#stKeepSelfTest');
      if(btn) btn.click();
      var st=JSON.parse(localStorage.getItem('xuzika-kp-selftest')||'null');
      var res=document.querySelector('#stKeepSelfTestRes');
      var startTxt=res?res.textContent:'';
      if (XZ.keepTestOnHidden) XZ.keepTestOnHidden();
      st=JSON.parse(localStorage.getItem('xuzika-kp-selftest')||'null');
      var tl=XZ.keepLog.today();
      if (st) { st.hiddenAt=Date.now()-15000; st.baseHidden=(tl?tl.totalMs:0)-12000; localStorage.setItem('xuzika-kp-selftest', JSON.stringify(st)); }
      if (XZ.keepTestOnVisible) XZ.keepTestOnVisible();
      var res2=document.querySelector('#stKeepSelfTestRes');
      return { btn:!!btn, waiting: st && st.state==='waiting', startTxt:startTxt,
        cls:res2?res2.className:'', txt:res2?res2.textContent:'' };
    })()`);
    ok('B4c 测 30 秒后台：点开始出测试中，离开 15 秒记到 12 秒→通过',
      b4t.btn && /测试中/.test(b4t.startTxt) && /kp-ok/.test(b4t.cls) && /通过：离开 15 秒，后台记录到 12 秒/.test(b4t.txt), b4t);
    const b4f = await ev(`(function(){
      XZ.keepTestStart();
      if (XZ.keepTestOnHidden) XZ.keepTestOnHidden();
      var st=JSON.parse(localStorage.getItem('xuzika-kp-selftest')||'null');
      var tl=XZ.keepLog.today();
      if (st) { st.hiddenAt=Date.now()-15000; st.baseHidden=(tl?tl.totalMs:0); localStorage.setItem('xuzika-kp-selftest', JSON.stringify(st)); }
      if (XZ.keepTestOnVisible) XZ.keepTestOnVisible();
      var res=document.querySelector('#stKeepSelfTestRes');
      var out={ cls:res?res.className:'', txt:res?res.textContent:'' };
      if (XZ.keepTestReset) XZ.keepTestReset();
      return out;
    })()`);
    ok('B4d 没记录到后台时段→未通过并给原因',
      /kp-no/.test(b4f.cls) && /未通过：离开 15 秒，只记录到 0 秒/.test(b4f.txt) && /浏览器/.test(b4f.txt), b4f);

    /* 注入今天两段真实时段：01:00–02:30（90 分）与 14:05–14:35（30 分） */
    const inj = await ev(`(function(){
      function pad(n){return n<10?'0'+n:String(n);}
      function key(t){var d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
      var d=new Date(); d.setHours(0,0,0,0); var start=d.getTime(); var day=key(start);
      var yd=new Date(start); yd.setDate(yd.getDate()-1); var yKey=key(yd.getTime()); var yStart=yd.getTime();
      XZ.data.keepLog={days:{}};
      XZ.data.keepLog.days[day]=[
        {a:start+60*60000,  b:start+150*60000, k:'web', o:0},
        {a:start+14*3600000+5*60000, b:start+14*3600000+35*60000, k:'web', o:0}
      ];
      XZ.data.keepLog.days[yKey]=[
        {a:yStart+10*3600000, b:yStart+11*3600000, k:'web', o:0}
      ];
      XZ.closeSheet(); XZ.openNotifySettings();
      return { day: day, start: start, yKey: yKey };
    })()`);
    await sleep(450);
    const b2 = await ev(`(function(){
      return {
        ranges: (document.querySelector('#stKeepRanges')||{}).textContent || '',
        html: (document.querySelector('#stKeepRanges')||{}).innerHTML || '',
        sum: (document.querySelector('#stKeepSum')||{}).textContent || '',
        top: (document.querySelector('#kpTopStatTx')||{}).textContent || ''
      };
    })()`);
    ok('B5 显示两段真实钟点 01:00–02:30、14:05–14:35',
      /01:00–02:30/.test(b2.ranges) && /14:05–14:35/.test(b2.ranges), b2.ranges);
    ok('B6 每段带真实时长（1 小时 30 分 / 30 分钟）',
      /1 小时 30 分/.test(b2.ranges) && /30 分钟/.test(b2.ranges), b2.ranges);
    ok('B7 汇总：今天共 2 小时 · 最长一段 1 小时 30 分',
      /今天共 2 小时/.test(b2.sum) && /最长一段 1 小时 30 分/.test(b2.sum), b2.sum);
    ok('B7a 首屏顶部今日条同步：2 小时 · 最后一段 14:05–14:35', /2 小时/.test(b2.top) && /14:05–14:35/.test(b2.top), b2.top);
    /* 最近 7 天：点开折叠看昨天那一段与 7 行；7 天累计 = 昨 1 小时 + 今 2 小时 = 3 小时 */
    const b7w = await ev(`(function(){
      var btn=document.querySelector('#stKeepWeekBtn');
      if(btn) btn.click();
      var box=document.querySelector('#stKeepWeek');
      var hist=XZ.keepLog.history ? XZ.keepLog.history() : [];
      return {
        opened: box && !box.hidden,
        rows: box ? box.querySelectorAll('.kp-week-r').length : 0,
        txt: box ? box.textContent : '',
        sum: (document.querySelector('#stKeepWeekSum')||{}).textContent || '',
        histLen: hist.length,
        histTotal: hist.reduce(function(a,d){return a+d.totalMs;},0)
      };
    })()`);
    ok('B7b 最近 7 天：history() 返回 7 天、累计 3 小时', b7w.histLen === 7 && b7w.histTotal === 180 * 60000, b7w);
    ok('B7c 折叠区点开有 7 行，昨天 10:00–11:00 在，累计/最长一次显示在按钮上',
      b7w.opened && b7w.rows === 7 && /10:00–11:00/.test(b7w.txt) && /累计 3 小时/.test(b7w.sum), b7w);

    console.log('\n[B2] 网页端真切后台：记真实时段，回前台收住');
    await ev(`(function(){
      XZ.data.keepLog={days:{}};
      try{ window.__realHidden = Object.getOwnPropertyDescriptor(Document.prototype,'hidden'); }catch(e){}
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
      Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'hidden';}});
      XZ.closeSheet();
      return 1;
    })()`);
    await evGesture("XZ.keep.on()");
    await sleep(600);
    const b3 = await ev(`(function(){
      document.dispatchEvent(new Event('visibilitychange'));
      XZ.keepLog.tick();
      var t=XZ.keepLog.today();
      return { state:XZ.keep.state(), today:t, clock:XZ.keepLog.fmtDur(5000) };
    })()`);
    ok('B8 切后台保活音频在播，真账记下一段进行中的 web 段',
      b3.state.audio === true && b3.today.count >= 1 && b3.today.open === true && b3.today.kind === 'web' &&
      b3.today.segs[b3.today.segs.length - 1].o === true, JSON.stringify(b3));
    const b3a = await ev("(function(){var t=XZ.keepLog.today();return t.segs.length?t.segs[t.segs.length-1].b:t.segs.length;})()");
    await sleep(1400);
    await ev("XZ.keepLog.tick()");
    const b4 = await ev(`(function(){
      var t=XZ.keepLog.today();
      return { segs:t.segs, count:t.count, open:t.open };
    })()`);
    const lastSeg = b4.segs[b4.segs.length - 1];
    ok('B9 段尾按真实时间推进（不是固定倒计时）', lastSeg && lastSeg.b - b3a >= 1200, { b3a, lastSeg });
    /* 引擎实话：后台音频在播时打开面板，引擎行说 WebAudio 在播；state 带 lastRecover */
    const b9e = await ev(`(function(){
      XZ.openNotifySettings();
      var st=XZ.keep.state();
      return { stateKeys:Object.keys(st).join(','), hasRecover:('lastRecover' in st),
        engine:(document.querySelector('#stKeepEngine')||{}).textContent||'' };
    })()`);
    await sleep(350);
    const b9e2 = await ev("(document.querySelector('#stKeepEngine')||{}).textContent||''");
    ok('B9b 引擎行显示 WebAudio 在播；state 暴露 lastRecover',
      b9e.hasRecover && /(WebAudio|在播|后台优先)/.test(b9e2 || b9e.engine), b9e2 || b9e.engine);
    await ev("XZ.closeSheet()");
    /* 回前台：保活音频停、进行中的段收住 */
    const b5 = await ev(`(function(){
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return false;}});
      Object.defineProperty(document,'visibilityState',{configurable:true,get:function(){return 'visible';}});
      document.dispatchEvent(new Event('visibilitychange'));
      XZ.keepLog.tick();
      var t=XZ.keepLog.today();
      return { today:t, audio:XZ.keep.state().audio };
    })()`);
    ok('B10 回前台收住，不再 open、active=false 且音频停',
      b5.today.open === false && b5.today.active === false && b5.audio === false &&
      b5.today.segs[b5.today.segs.length - 1].o === false, JSON.stringify(b5));
    const fmt = await ev("JSON.stringify([XZ.keepLog.fmtDur(0),XZ.keepLog.fmtDur(30000),XZ.keepLog.fmtDur(5*60000),XZ.keepLog.fmtDur(90*60000)]) ");
    ok('B11 fmtDur：0 分钟 / 不到 1 分钟 / 5 分钟 / 1 小时 30 分',
      fmt === JSON.stringify(['0 分钟', '不到 1 分钟', '5 分钟', '1 小时 30 分']), fmt);

    console.log('\n[C] 模拟 APK：原生保活更强，时间段按服务真实 since 记');
    const c0 = await ev(`(function(){
      window.__oldNative = XZ.native;
      window.__apkNow = Date.now();
      window.__apkSince = window.__apkNow - 3*3600000;
      window.__apkService = true;
      window.__apkTick = window.__apkNow - 15*60000;
      window.__apkHealth = { batteryIgnoring:true, exactAlarm:true, powerSave:false };
      var arr=[];
      for (var m=180; m>=15; m-=15) { if (m===120 || m===105) continue; arr.push(window.__apkNow - m*60000); }
      window.__apkTicks = arr.join(',');
      window.__apkCounts = { batt:0, exact:0, auto:0, notify:0 };
      try { localStorage.removeItem('xuzika-kp-autostart-ack'); localStorage.removeItem('xuzika-kp-wizard-done'); } catch(e){}
      XZ.data.settings.bgNotify = true; XZ.data.settings.bgNotifySet = true;
      XZ.native = {
        available:true, keepAvailable:true,
        keepCache:function(){ return window.__apkService; },
        keepHealth:function(){ return { batteryIgnoring:window.__apkHealth.batteryIgnoring, exactAlarm:window.__apkHealth.exactAlarm,
          powerSave:window.__apkHealth.powerSave, service:window.__apkService,
          wanted:true, oem:'Xiaomi', api:34, lastTick:window.__apkTick, lastRevive:0, since:window.__apkSince,
          tickHistory:window.__apkTicks, nativeLog:window.__apkNativeLog || '' }; },
        keepState:function(){ return Promise.resolve(window.__apkService); },
        permCache:function(){ return 'granted'; },
        perm:function(){ return Promise.resolve('granted'); },
        ask:function(){ return Promise.resolve('granted'); },
        notify:function(){ window.__apkCounts.notify++; return Promise.resolve(true); },
        isForeground:function(){ return true; },
        requestIgnoreBattery:function(){ window.__apkCounts.batt++; return true; },
        openExactAlarmSettings:function(){ window.__apkCounts.exact++; return true; },
        openAutoStart:function(){ window.__apkCounts.auto++; return true; },
        tickNow:function(){ return true; }
      };
      XZ.data.keepLog={days:{}};
      XZ.closeSheet(); XZ.openNotifySettings();
      return window.__apkSince;
    })()`);
    await sleep(500);
    const c1 = await ev(`(function(){
      var card=document.querySelector('.kp-card');
      var badge=card?card.querySelector('.kp-badge'):null;
      var plat=document.querySelector('.np-plat');
      var hero=card?card.querySelector('.kp-hero'):null;
      var heroTi=card?card.querySelector('#kpHeroTi'):null;
      var heroDot=card?card.querySelector('#kpHeroDot'):null;
      var healthHd=card?[].slice.call(card.querySelectorAll('.kp-sec-h')).map(function(x){return x.textContent;}).join('|'):'';
      var statHd=card&&card.querySelector('.kp-stat-hd')?card.querySelector('.kp-stat-hd').textContent:'';
      var notifyCard=[].slice.call(document.querySelectorAll('.kp-card')).filter(function(x){var hd=x.querySelector('.pcard-hd');return hd && /系统通知（切后台）|浏览器后台通知弹窗/.test(hd.textContent);})[0];
      return {
        cls: card ? card.className : '',
        badge: badge ? badge.textContent : '',
        platCls: plat ? plat.className : '',
        platTxt: plat ? plat.textContent : '',
        heroTxt: hero ? hero.textContent : '',
        heroTi: heroTi ? heroTi.textContent : '',
        heroDot: heroDot ? heroDot.className : '',
        healthHd: healthHd,
        statHd: statHd,
        notifyHero: notifyCard && notifyCard.querySelector('.kp-hero') ? notifyCard.querySelector('.kp-hero').textContent : '',
        notifyChips: notifyCard ? [].slice.call(notifyCard.querySelectorAll('.kp-chips span')).map(function(x){return x.textContent;}).join('|') : '',
        batt: !!document.querySelector('#stKeepBatt'),
        alarm: !!document.querySelector('#stKeepAlarm'),
        auto: !!document.querySelector('#stKeepAuto'),
        tickBtn: !!document.querySelector('#stKeepTick'),
        state: (document.querySelector('#stKeepState')||{}).textContent || '',
        hb: (document.querySelector('#kpHeroHb')||{}).textContent || '',
        hpScore: (document.querySelector('#kpHealthScore')||{}).textContent || '',
        warnHidden: (function(){var w=document.querySelector('#kpHeroWarn');return w?w.hidden:null;})(),
        warnTxt: (document.querySelector('#kpHeroWarn')||{}).textContent || '',
        weekBtn: !!document.querySelector('#stKeepWeekBtn'),
        tiles: ['kpTileSession','kpTileToday','kpTileLongest'].map(function(id){return (document.querySelector('#'+id)||{}).textContent||'';}),
        hbSlots: document.querySelectorAll('#kpHbStrip .kp-hb-c').length,
        hbHits: document.querySelectorAll('#kpHbStrip .kp-hb-hit').length,
        hbMiss: document.querySelectorAll('#kpHbStrip .kp-hb-miss').length,
        hbPrev: document.querySelectorAll('#kpHbStrip .kp-hb-pre').length,
        wizHidden: (function(){var w=document.querySelector('#kpWizard');return w?w.hidden:null;})(),
        wizNext: (document.querySelector('#kpWizardNext')||{}).textContent || '',
        wizSteps: document.querySelectorAll('#kpWizardSteps li').length,
        wizTodo: document.querySelectorAll('#kpWizardSteps li.kp-wz-todo').length,
        extraBtns: document.querySelectorAll('.kp-extra-btn').length,
        extraIds: [].map.call(document.querySelectorAll('.kp-extra-btn'), function(x){return x.id;}).join(','),
        top: (document.querySelector('#kpTopStatTx')||{}).textContent || '',
        ntiles: {
          n: document.querySelectorAll('.kp-ntile').length,
          mode: (document.querySelector('#kpNtMode')||{}).textContent || '',
          lock: (document.querySelector('#kpNtLock')||{}).textContent || '',
          per: (document.querySelector('#kpNtPer')||{}).textContent || '',
          perCount: (document.querySelector('#kpNtPerCount')||{}).textContent || '',
          perOpen: (function(){var d=document.querySelector('#kpPerWrap');return d?d.open:null;})()
        },
        ranges: (document.querySelector('#stKeepRanges')||{}).textContent || '',
        sum: (document.querySelector('#stKeepSum')||{}).textContent || '',
        note: card && card.querySelector('.kp-note') ? card.querySelector('.kp-note').textContent : ''
      };
    })()`);
    ok('C1 APK 卡片类 = kp-apk、徽标 = APK 原生 · 更强', /\bkp-apk\b/.test(c1.cls) && c1.badge === 'APK 原生 · 更强', c1);
    ok('C1b 顶部平台总览是 APK 原生版（.np-plat.kp-apk）并写明原生能力更强',
      /\bkp-apk\b/.test(c1.platCls) && /安卓 APK/.test(c1.platTxt) && /原生/.test(c1.platTxt) && /能力更强/.test(c1.platTxt), c1.platTxt);
    ok('C2 APK 保活主卡（hero-ok）写明前台服务 / 心跳 / 自愈 / 没有内置时限，状态点是实心在守',
      /前台服务/.test(c1.heroTxt) && /心跳/.test(c1.heroTxt) && /自愈/.test(c1.heroTxt) &&
      /没有内置时限/.test(c1.heroTxt) && c1.heroTi === '正在后台守候' && /\bkp-dot\b/.test(c1.heroDot) && !/kp-dot-warn/.test(c1.heroDot), c1);
    ok('C2b APK 保活卡有「保活开关 / 系统放行体检」段头，时间段卡头只出现一次不重复',
      /保活开关/.test(c1.healthHd) && /系统放行体检/.test(c1.healthHd) &&
      /今天守候时段/.test(c1.statHd) && (c1.healthHd.match(/今天守候时段/g) || []).length === 0, { hd: c1.healthHd, stat: c1.statHd });
    ok('C2c APK 通知卡有原生能力头（原生系统通知 · 更强）与能力标签',
      /原生系统通知 · 更强/.test(c1.notifyHero) && /响铃 \/ 震动/.test(c1.notifyChips) && /锁屏隐私/.test(c1.notifyChips) &&
      /每人铃声/.test(c1.notifyChips) && /快捷回复/.test(c1.notifyChips), { h: c1.notifyHero, chips: c1.notifyChips });
    ok('C3 APK 有原生体检三行与打一拍，网页端没有', c1.batt && c1.alarm && c1.auto && c1.tickBtn === true, c1);
    ok('C4 状态用真实钟点 + 相对时间（HH:MM（N 分钟前））', /\d{2}:\d{2}（\d+ 分钟前）/.test(c1.state), c1.state);
    ok('C4a0 APK 首屏顶部今日条显示守候时长与时段（–现在）',
      c1.top.length > 3 && !/正在读/.test(c1.top) && /–现在/.test(c1.top) && /分钟|小时/.test(c1.top), c1.top);
    ok('C4b 近 24h 心跳账：10 次、最长间隔 45 分钟、标出有漏拍',
      /近 24 小时心跳 10 次/.test(c1.hb) && /最长间隔 45 分钟/.test(c1.hb) && /有漏拍/.test(c1.hb), c1.hb);
    ok('C4c 体检初始 2/3（缺自启动确认）＋告警条在，7 天按钮在',
      c1.hpScore === '体检 2/3' && c1.warnHidden === false && /自启动 \/ 后台运行没确认/.test(c1.warnTxt) && c1.weekBtn,
      { s: c1.hpScore, w: c1.warnTxt });
    ok('C4d 仪表盘：96 格心跳条（有心跳 ≥8、漏拍 ≥2）＋三数字块都有值',
      c1.hbSlots === 96 && c1.hbHits >= 8 && c1.hbMiss >= 2 &&
      c1.tiles.every(function (t) { return t && t !== '—'; }) &&
      /小时|分钟/.test(c1.tiles[0]) && /小时|分钟/.test(c1.tiles[1]) && /小时|分钟/.test(c1.tiles[2]), { tiles: c1.tiles, slots: c1.hbSlots, hits: c1.hbHits, miss: c1.hbMiss });
    const c4d = await ev(`(function(){
      var s=document.querySelector('#kpHbStrip'); s.click();
      var d=document.querySelector('#kpHbDetail');
      return { hidden:d.hidden, txt:d.textContent };
    })()`);
    ok('C4e 心跳条点开看漏拍时段与最近心跳',
      c4d.hidden === false && /漏拍时段/.test(c4d.txt) && /最近心跳/.test(c4d.txt) && /有心跳 \d+ 格/.test(c4d.txt), c4d);
    ok('C4f APK 专属入口三枚（悬浮小窗 / 通话小窗 / 屏幕常亮）',
      c1.extraBtns === 3 && /kpGoChatFloat/.test(c1.extraIds) && /kpGoCallFloat/.test(c1.extraIds) && /kpGoKeepOn/.test(c1.extraIds), c1);
    ok('C4g 通知能力瓦片四枚：档位/锁屏/每位联系人/测试，每人折叠默认收起',
      c1.ntiles.n === 4 && c1.ntiles.mode === '响铃＋震动' && c1.ntiles.lock === '完整' &&
      c1.ntiles.per === '全部跟随全局' && c1.ntiles.perCount === '全部跟随全局' && c1.ntiles.perOpen === false, c1.ntiles);
    const c4w = await ev(`(function(){
      var w=document.querySelector('#kpWizard');
      var before={ hidden:w.hidden, next:(document.querySelector('#kpWizardNext')||{}).textContent||'',
        steps:document.querySelectorAll('#kpWizardSteps li').length,
        todo:document.querySelectorAll('#kpWizardSteps li.kp-wz-todo').length };
      document.querySelector('#kpWizardNext').click();
      var after={ hidden:document.querySelector('#kpWizard').hidden,
        score:(document.querySelector('#kpHealthScore')||{}).textContent||'',
        warnHidden:(document.querySelector('#kpHeroWarn')||{}).hidden,
        counts:JSON.parse(JSON.stringify(window.__apkCounts)) };
      return { before:before, after:after };
    })()`);
    ok('C4h 首启向导：显示剩余步骤，点下一步＝确认自启动，完成后隐藏并回体检 3/3',
      c4w.before.hidden === false && /下一步：确认自启动/.test(c4w.before.next) &&
      c4w.before.steps === 4 && c4w.before.todo === 1 &&
      c4w.after.hidden === true && c4w.after.score === '体检 3/3' && c4w.after.warnHidden === true &&
      c4w.after.counts.auto === 1, c4w);
    const c4t = await ev(`(function(){
      var jump=document.querySelector('[data-kp-jump="kpPerWrap"]'); if(jump) jump.click();
      var perOpen=document.querySelector('#kpPerWrap').open;
      var mb=document.querySelector('#stNotifyMode [data-mode="silent"]'); if(mb) mb.click();
      var lb=document.querySelector('#stNotifyLock [data-lock="name"]'); if(lb) lb.click();
      var nt=document.querySelector('#kpNtTest'); if(nt) nt.click();
      return {
        perOpen: perOpen,
        mode:(document.querySelector('#kpNtMode')||{}).textContent||'',
        lock:(document.querySelector('#kpNtLock')||{}).textContent||'',
        notify: window.__apkCounts.notify
      };
    })()`);
    ok('C4i 瓦片点开每位联系人折叠；切档位/锁屏瓦片同步；原生测试立刻发一条',
      c4t.perOpen === true && c4t.mode === '静音' && c4t.lock === '只显示名字' && c4t.notify === 1, c4t);
    ok('C5 时间段按原生 since 起段，显示 HH:MM–现在 + 本次已守',
      /\d{2}:\d{2}–现在/.test(c1.ranges) && /服务在守/.test(c1.ranges) && /本次已守/.test(c1.sum), { r: c1.ranges, s: c1.sum });
    ok('C6 APK 时间段口径写明前台服务真实起止 / 自然日 / 跨零点', /前台服务真实起止/.test(c1.note) && /跨零点/.test(c1.note), c1.note);
    /* 体检缺项：电池优化未放行 + 精确闹钟未授权 + 省电模式开 → 1/3（自启动已确认）＋告警条；
       点告警条按序先叫电池优化、再叫精确闹钟；回补后 3/3 收起。 */
    const c6h = await ev(`(function(){
      window.__apkHealth={batteryIgnoring:false, exactAlarm:false, powerSave:true};
      document.dispatchEvent(new Event('visibilitychange'));
      var w=document.querySelector('#kpHeroWarn');
      var bad={score:(document.querySelector('#kpHealthScore')||{}).textContent||'', hidden:w.hidden, txt:w.textContent};
      w.click();
      var afterBatt=window.__apkCounts.batt;
      window.__apkHealth={batteryIgnoring:true, exactAlarm:false, powerSave:true};
      document.dispatchEvent(new Event('visibilitychange'));
      document.querySelector('#kpHeroWarn').click();
      var afterExact=window.__apkCounts.exact;
      window.__apkHealth={batteryIgnoring:true, exactAlarm:true, powerSave:false};
      document.dispatchEvent(new Event('visibilitychange'));
      var w2=document.querySelector('#kpHeroWarn');
      var good={score:(document.querySelector('#kpHealthScore')||{}).textContent||'', hidden:w2.hidden};
      return { bad:bad, afterBatt:afterBatt, afterExact:afterExact, good:good };
    })()`);
    ok('C6b 体检缺项：1/3 · 省电模式 + 告警条；点告警条按序叫电池优化→精确闹钟；回补后 3/3 收起',
      c6h.bad.score === '体检 1/3 · 省电模式' && c6h.bad.hidden === false &&
      /电池优化未放行/.test(c6h.bad.txt) && /精确闹钟未授权/.test(c6h.bad.txt) && /系统省电模式开着/.test(c6h.bad.txt) &&
      !/自启动/.test(c6h.bad.txt) && c6h.afterBatt === 1 && c6h.afterExact === 1 &&
      c6h.good.score === '体检 3/3' && c6h.good.hidden === true, c6h);
    const c2 = await ev(`(function(){
      var t=XZ.keepLog.today();
      var seg=t.segs[t.segs.length-1];
      var d=new Date(); d.setHours(0,0,0,0);
      return { a:seg&&seg.a, since:window.__apkSince, todayStart:d.getTime(), open:t.open, kind:t.kind };
    })()`);
    ok('C7 段起点 = 原生服务 since（跨零点则为今天 00:00）',
      c2.open === true && c2.kind === 'apk' &&
      Math.abs(c2.a - Math.max(c2.since, c2.todayStart)) < 1000, c2);

    /* 服务重启（旧段最后活着停在 90 秒前，新服务 60 秒前起）：
       旧段收住、另起新段，中间 30 秒空档不被涂平 */
    const c3 = await ev(`(function(){
      var now = Date.now();
      var t0 = XZ.keepLog.today();
      var segs0 = XZ.data.keepLog.days[t0.day];
      if (segs0 && segs0.length) segs0[segs0.length - 1].b = now - 90000;
      window.__apkSince = now - 60000;
      XZ.keepLog.tick();
      var t=XZ.keepLog.today();
      return { count:t.count, segs:t.segs };
    })()`);
    ok('C8 服务重启（since 变晚）：旧段收住、新段另起（今天 2 段）',
      c3.count >= 2 && c3.segs[c3.segs.length - 1].o === true &&
      Math.abs(c3.segs[c3.segs.length - 1].a - (Date.now() - 60000)) < 4000, c3);

    /* 服务停掉：段收住 */
    const c4 = await ev(`(function(){
      window.__apkService = false;
      XZ.keepLog.tick();
      var t=XZ.keepLog.today();
      return { open:t.open, active:t.active, lastOpen:t.segs.length?t.segs[t.segs.length-1].o:null };
    })()`);
    ok('C9 服务停掉：进行中的段收住，不再 open/active', c4.open === false && c4.active === false && c4.lastOpen === false, c4);

    /* 跨零点：昨天开着的一段 + 服务 since 在昨天 → 昨天收在零点、今天从 00:00 起 */
    const c5 = await ev(`(function(){
      function pad(n){return n<10?'0'+n:String(n);}
      function key(t){var d=new Date(t);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());}
      var d=new Date(); d.setHours(0,0,0,0); var start=d.getTime();
      var yKey=key(start - 12*3600000);
      XZ.data.keepLog={days:{}};
      XZ.data.keepLog.days[yKey]=[{a:start-6*3600000, b:start-5*3600000, k:'apk', o:1}];
      window.__apkSince = start - 7*3600000;
      window.__apkService = true;
      XZ.keepLog.tick();
      var t=XZ.keepLog.today();
      var y=XZ.data.keepLog.days[yKey] || [];
      return { todayStart:start, t:t, y:y };
    })()`);
    ok('C10 跨零点切段：今天从 00:00 起一段 open，昨天那段收成 closed 且连续服务补到 00:00',
      c5.t.count >= 1 && c5.t.segs[0].a === c5.todayStart && c5.t.segs[0].o === true &&
      c5.y.length >= 1 && c5.y[c5.y.length - 1].o === 0 && c5.y[c5.y.length - 1].b === c5.todayStart, c5);

    /* 旧账超过 7 天被清掉 */
    const c6 = await ev(`(function(){
      XZ.data.keepLog.days['2000-01-01']=[{a:1,b:2,k:'web',o:0}];
      XZ.keepLog.tick();
      return Object.keys(XZ.data.keepLog.days).indexOf('2000-01-01') < 0;
    })()`);
    ok('C11 只留最近 7 天（老日期裁掉）', c6 === true, c6);
    /* 原生独立账合并 + 异常标（2027-01-01） */
    const c12 = await ev(`(function(){
      var now=Date.now(); var d=new Date(); d.setHours(0,0,0,0); var start=d.getTime();
      function pad(n){return n<10?'0'+n:String(n);}
      function key(t){var x=new Date(t);return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate());}
      var day=key(now);
      var nl={}; nl[day]=[[start+2*3600000, start+3*3600000]];
      window.__apkNativeLog = JSON.stringify(nl);
      window.__apkSince = now - 30*60000; window.__apkService = true;
      window.__apkTicks = [now-45*60000, now-9*60000].join(',');
      XZ.data.keepLog={days:{}};
      XZ.keepLog.tick();
      var t=XZ.keepLog.today();
      var h=XZ.keepLog.history()[0];
      XZ.closeSheet(); XZ.openNotifySettings();
      return { segs:t.segs, total:t.totalMs, marks:h.marks, start:start };
    })()`);
    await sleep(350);
    const c12b = await ev("(function(){var b=document.querySelector('#stKeepWeekBtn'); if(b) b.click(); var w=document.querySelector('#stKeepWeek'); return w?w.textContent:'';})()");
    ok('C12 原生独立账合并进 today/history：02:00–03:00 那段进来且总时长 ≥ 1 小时',
      c12.segs.some(function(g){ return g.k==='apk' && Math.abs(g.a-(c12.start+2*3600000))<1000 && Math.abs(g.b-(c12.start+3*3600000))<1000; }) &&
      c12.total >= 3600000, c12);
    ok('C12b 7 天异常标：心跳漏拍 ≥1 格写进 marks 并显示在周列表',
      !!(c12.marks && c12.marks.misses >= 1) && /漏拍 \d+ 格/.test(c12b), { marks:c12.marks, txt:c12b.slice(0,160) });
    await ev("(function(){ XZ.native=window.__oldNative; XZ.closeSheet(); return 1; })()");
    /* 设置目录摘要行（2026-12-30 三改）：网页端显示「网页版 · 保活开」 */
    await ev("XZ.go('settings')"); await sleep(420);
    const d0 = await ev(`(function(){
      var r=document.querySelector('#dvList .dv-row[data-k="notify"]');
      return { has:!!r, sub:r?((r.querySelector('small')||{}).textContent||''):'' };
    })()`);
    ok('D0 设置目录摘要行：网页版 · 今日统计或保活开', d0.has && /^网页版 · (今日 .+|保活[开关])$/.test(d0.sub), d0);

    const d0b = await ev(`(function(){
      XZ.openDrawer();
      var el=document.querySelector('#dwKeepStat');
      return { has:!!el, txt:el?el.textContent:'' };
    })()`);
    await sleep(200);
    ok('D0b 侧边栏守护状态条在，显示平台与今日/保活状态',
      d0b.has && /(网页|APK)/.test(d0b.txt) && /(今日|守候|保活)/.test(d0b.txt), d0b);
    await ev("(function(){var el=document.querySelector('#dwKeepStat'); if(el) el.click(); return 1;})()");
    await sleep(320);
    const d0c = await ev("(function(){var t=document.querySelector('.sheet b'); return t?t.textContent:'';})()");
    ok('D0c 点侧边栏状态条打开消息提醒整页（网页版）', /消息提醒/.test(d0c) && /网页版/.test(d0c), d0c);
    await ev("XZ.closeSheet()");

    console.log('\n[D] 窄屏与收尾');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
    await ev("XZ.openNotifySettings()"); await sleep(350);
    const d1 = await ev(`(function(){
      var r=document.documentElement;
      var card=document.querySelector('.kp-card');
      var st=card?card.querySelector('.kp-stat'):null;
      return { sw:r.scrollWidth, cw:r.clientWidth,
        statRight: st ? st.getBoundingClientRect().right : 0,
        vw: window.innerWidth };
    })()`);
    ok('D1 320 宽保活卡与时间段不横溢', d1.sw <= d1.cw + 1 && d1.statRight <= d1.vw + 1, d1);
    await ev("XZ.closeSheet()");
    ok('D2 全程零控制台异常', exceptions.length === 0, exceptions.slice(0, 4));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
  process.exit(fail ? 1 : 0);
})();
