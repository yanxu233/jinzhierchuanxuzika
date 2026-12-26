/* ===========================================================
   _smoke_profile_all_glance.cjs — 联系人主页默认「全部」＋ 今日留言／纪念日速览（2026-12-26）
   用户三件：
   ① 主页各页签原来默认只看当天 → 改成默认摊全部；顶部「今天共 N 条消息」仍只统计当天；
   ② 日历面板加「全部」档，四枚胶囊（全部／日／周／月）默认落全部；
   ③ 当日留言与纪念日原来只在日历里 → 主页恒摆两行速览（#pfDailyCard / #pfAnnivPill），
      点开就能看/改；日历里的纪念日、当日留言两块也卡片化。
   量这些：
   S 静态：默认 span='all'、data-s="all"、速览两行钩子、v535 CSS 判据、#pfRel 仍按当天；
   1. 默认全部档：日程／状态／信件／存款／礼物／外卖六个页签都摊出今天与旧记录、标题「全部」，
      按天分组；顶部关系摘要仍只写今天 2 条；
   2. 日历默认「全部」选中、箭头收起、日期牌写「全部记录」、留言带日期戳；切「日」arrow 出来、
      只显示当天；切回「全部」恢复全部；
   3. 速览：今日留言行有今天那句与标签，点开留言面板；纪念日空态给提示、点开直接展开表单、
      存下后速览变成「在一起 · 第 N 天」、再点开是列表不是空表单；
   4. 320 宽不横溢、速览可见字号 ≥11px；零控制台异常。
   跑法：node tools/_smoke_profile_all_glance.cjs
         XZ_SERVE=dist node tools/_smoke_profile_all_glance.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const PORT_HTTP = 9055;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-all-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

function staticChecks() {
  const prof = fs.readFileSync(path.join(ROOT, 'js', 'view-profile.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const diary = fs.readFileSync(path.join(ROOT, 'js', 'diary.js'), 'utf8');
  const spirit = fs.readFileSync(path.join(ROOT, 'js', 'spirit.js'), 'utf8');
  ok('S1 默认 span=all、全部档进 inSpan/spanLabel、日历四枚胶囊',
    /var view = \{ day: todayKey\(\), span: 'all', fold: \{\} \}/.test(prof) &&
    /if \(span === 'all'\) return ts > 0/.test(prof) &&
    /if \(span === 'all'\) return '全部记录'/.test(prof) &&
    /data-s="all" type="button">全部<\/button>/.test(prof) &&
    /span === 'all' \? '全部' : spanLabel/.test(prof));
  ok('S2 速览胶囊 DOM 与接线（#pfDailyPill/#pfAnnivPill/.pf-pills/paintGlance/pfGlanceInfo/openCalendarSheet）',
    /id="pfDailyPill"/.test(prof) && /id="pfAnnivPill"/.test(prof) &&
    !/id="pfGlance"/.test(prof) && !/id="pfDailyCard"/.test(prof) &&
    /class="pf-pills"/.test(prof) && !/id="pfAnnivCard"/.test(prof) &&
    /function pfGlanceInfo\(cid\)/.test(prof) &&
    /function paintGlance\(\)/.test(prof) && /function openCalendarSheet\(opts\)/.test(prof) &&
    /openCalendarSheet\(\{ annForm: !XZ\.annivOf\(cid\)\.length \}\)/.test(prof) &&
    /XZ\.openDailyMsg\(cid\)/.test(prof) &&
    /paintRel\(\);\s*\n\s*paintGlance\(\);/.test(prof) &&
    /pf-meta-row/.test(prof));
  ok('S3 顶部关系摘要仍只统计今天（没随默认全部改口径）',
    /keyOf\(at\) !== day/.test(prof) && /今天共 ' \+ n \+ ' 条消息/.test(prof) &&
    /!n\) \{ relEl\.textContent = '今天还没有聊过'/.test(prof));
  const v535 = css.slice(css.indexOf('v535 · 联系人主页默认'));
  ok('S4 v535 CSS：速览卡、全部档收箭头、纪念日/留言卡片化、纪念日胶囊与同行 meta 行',
    v535.length > 0 && /\.pf-glance\{/.test(v535) && /\.pf-gcard\{/.test(v535) &&
    /\.pf-daynav\.is-all \.pf-nav\{display:none\}/.test(v535) &&
    /#dsDaily \.dm-day\{/.test(v535) && /\.an-empty-line::before/.test(v535) &&
    /\.pf-meta-row\{/.test(v535) && /\.pf-annpill\{/.test(v535) &&
    /\.pfpage\[data-pf-rel="0"\] \.pf-meta-row\{display:none\}/.test(v535));
  const v544 = css.slice(css.indexOf('v544 · 今日留言收成名片下小胶囊'));
  ok('S4b v544 CSS：今日留言收成名片下小胶囊、旧整行卡隐藏',
    v544.length > 0 && /\.pf-pills\{/.test(v544) && /\.pf-glance\{display:none!important\}/.test(v544) &&
    /\.pf-dailypill/.test(v544) && /\.pf-meta-row\{flex-direction:column/.test(v544));
  ok('S5 留言快照带日期戳（全部档才补）',
    /var dSt = tmp\.span === 'day' \? ''/.test(prof) && /dm-day-d/.test(prof));
  ok('S6 每年纪念日：core 白名单/yearly 倒计时/tick 文案 + 表单 #anYearly + 卡片每年签 + 日记/精神体传 yearly',
    /yearly: !!x\.yearly/.test(core) &&
    /XZ\.annivDays = function \(date, yearly\)/.test(core) &&
    /if \(yearly\) \{/.test(core) && /occOf\(today\.getFullYear\(\)\)/.test(core) &&
    /if \(a\.yearly\) \{/.test(core) && /今天就是「/.test(core) &&
    /XZ\.annivAdd = function \(cid, name, date, yearly\)/.test(core) &&
    /XZ\.annivUpdate = function \(cid, id, name, date, yearly\)/.test(core) &&
    /id="anYearly"/.test(prof) && /an-tag-yearly/.test(prof) && /· 每年/.test(prof) &&
    /XZ\.annivDays\(mainA\.date, mainA\.yearly\)/.test(diary) &&
    /XZ\.annivDays\(a\.date, a\.yearly\)/.test(spirit));
  ok('S7 美化预览含速览胶囊（无 id 克隆，用 span）：meta 行 + 今日留言/纪念日小胶囊 + 样张 560',
    /var gi = pfGlanceInfo\(cid\)/.test(prof) &&
    /pf-meta-row/.test(prof) && /pf-pills/.test(prof) && /pf-dailypill/.test(prof) && /pf-annpill/.test(prof) &&
    !/prevDaily/.test(prof) && /var W = 430, H = 560;/.test(prof));
  ok('S8 全部档自动折叠：近 7 天／按周／按月，view.fold 记状态 + 点击展开 + v543 CSS',
    /function foldRows\(rows, view\)/.test(prof) &&
    /foldBoxHTML\('near7', '近 7 天'/.test(prof) &&
    /dl-foldsec">按周</.test(prof) && /dl-foldsec">按月</.test(prof) &&
    /var view = \{ day: todayKey\(\), span: 'all', fold: \{\} \}/.test(prof) &&
    /paneEl\.addEventListener\('click'/.test(prof) && /data-fold-btn/.test(prof) &&
    /if \(view\.span === 'all'\) return foldRows\(rows, view\)/.test(prof) &&
    v535.indexOf('.dl-foldhd{') >= 0 && v535.indexOf('.dl-foldbd[hidden]') >= 0 &&
    /\.dl-fold\.is-open \.dl-foldarr\{transform:rotate\(90deg\)/.test(v535));
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  staticChecks();

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        throw new Error('eval: ' + ((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 联系人主页：默认全部 + 速览 ===');
    await nav();
    await ev(`XZ.flush()`);

    /* 前缀存档：今天与两天前的记录各一份 */
    await send('Page.navigate', { url: BASE.replace('index.html', 'favicon.ico') });
    await sleep(250);
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      var now = Date.now();
      var d0 = new Date(now), d1 = new Date(now - 86400000), d2 = new Date(now - 2 * 86400000), d3 = new Date(now - 3 * 86400000);
      var d10 = new Date(now - 10 * 86400000), d45 = new Date(now - 45 * 86400000);
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '在发呆' }];
      raw.activeChat = 'c0';
      raw.settings = {};
      raw.chats = { c0: { msgs: [
        { from: 'me', t: now - 60000, text: '今天一句' },
        { from: 'ta', t: now - 30000, text: '今天二句' },
        { from: 'ta', t: d1.getTime(), text: '昨天一句' }
      ] } };
      raw.dailyByCid = { c0: { d: d0.toDateString(), text: '今天也要好好吃饭' } };
      raw.dailyLogByCid = { c0: [
        { d: d1.toDateString(), t: d1.getTime(), text: '昨天那句留言', mine: '昨天我回的', mineAt: d1.getTime(), ta: '', taAt: 0, taDone: false, miss: true, cid: 'c0' },
        { d: d0.toDateString(), t: now, text: '今天也要好好吃饭', mine: '', mineAt: 0, ta: '', taAt: 0, taDone: false, miss: false, cid: 'c0' }
      ] };
      raw.dailylife = { c0: { cur: { t: now - 3600000, place: '今天在地铁', action: '今天整理字卡', msg: '今天想说的话' }, log: [
        { t: now, place: '今天的地铁站', action: '今天在整理字卡', msg: '今天想说的话' },
        { t: d2.getTime(), place: '两天前的地点', action: '两天前在做的事', msg: '' },
        { t: d10.getTime(), place: '十天前的地点', action: '十天前在做的事', msg: '' },
        { t: d45.getTime(), place: '四十五天前的地点', action: '四十五天前的事', msg: '' }
      ], mine: [
        { id: 'dlm1', t: now, by: 'me', place: '今天我的地方', action: '今天我的日程', msg: '' },
        { id: 'dlm2', t: d2.getTime(), by: 'me', place: '两天我的地方', action: '两天前我的日程', msg: '' }
      ] } };
      raw.misc = {
        status: [], statusPreset: { use: true, off: {}, names: {} },
        statusLog: [
          { cid: 'c0', text: '今天状态一', t: now },
          { cid: 'c0', text: '两天前状态', t: d2.getTime() },
          { cid: 'c0', text: '我今天状态', t: now, by: 'me' },
          { cid: 'c0', text: '我两天前状态', t: d2.getTime(), by: 'me' }
        ]
      };
      raw.anniv = { c0: [] };
      raw.annivSaidByCid = {};
      raw.letters = [];
      raw.gifts = {};
      raw.takeout = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    await ev(`XZ.flush()`);

    /* 字卡库放两句（每日留言与日程生成要有来源），并补信件／礼物／外卖／红包旧账 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '主页量具', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['今天也早点睡', '在听你说话']);
      var now = Date.now();
      var d2 = now - 2 * 86400000, d3 = now - 3 * 86400000;
      XZ.letters().push({ id: 'l_new', from: 'ta', kind: 'proactive', cid: 'c0', text: '今天的来信', t: now, read: true });
      XZ.letters().push({ id: 'l_old', from: 'ta', kind: 'proactive', cid: 'c0', text: '两天前的来信', t: d2, read: true });
      XZ.giftsOf('c0').push({ id: 'g_new', side: 'out', name: '今天的礼物', emoji: '🎁', wish: '', price: 0, t: now, replies: [] });
      XZ.giftsOf('c0').push({ id: 'g_old', side: 'out', name: '两天前的礼物', emoji: '🎁', wish: '', price: 0, t: d2, replies: [] });
      XZ.takeoutOf('c0').push({ id: 't_new', shopId: 's1', shop: '今天的小店', items: [{ name: '今天的菜', qty: 1 }], fen: 1200, by: 'me', to: 'me', placedAt: now, steps: {} });
      XZ.takeoutOf('c0').push({ id: 't_old', shopId: 's1', shop: '两天前的小店', items: [{ name: '两天前的菜', qty: 1 }], fen: 1500, by: 'me', to: 'me', placedAt: d2, steps: {} });
      XZ.chat('c0').msgs.push({ kind: 'rp', from: 'me', t: d2, rp: { ts: d2, fen: 500, status: 'pending' } });
      XZ.chat('c0').msgs.push({ kind: 'rp', from: 'ta', t: d3, rp: { ts: d3, fen: 300, status: 'claimed' } });
      XZ.save(); XZ.touch();
      return true;
    })()`);
    await sleep(250);

    await ev(`document.querySelector('.cx-ava').click()`);
    await sleep(500);

    /* 1. 默认全部档：顶部摘要仍今天，六块面板都摊全部 */
    const top = await ev(`(function(){
      var day = new Date().toDateString(), n = 0, total = 0;
      (XZ.chat('c0').msgs || []).forEach(function (m) {
        if (!m) return;
        var at = m.t || (m.rp && m.rp.ts) || 0;
        if (!at) return;
        total++;
        if (new Date(at).toDateString() === day) n++;
      });
      return {
        rel: (document.querySelector('#pfRel') || {}).textContent || '',
        todayN: n, totalN: total,
        day: (document.querySelector('#dlDay') || {}).textContent || '',
        count: (document.querySelector('#dlCount') || {}).textContent || '',
        hist: (document.querySelector('#dlHist') || {}).textContent || '',
        subs: [].map.call(document.querySelectorAll('#dlHist .dl-daysub'), function (x) { return x.textContent; })
      };
    })()`);
    ok('顶部摘要仍只统计今天（不把昨天的旧消息算进来）',
      top.rel.indexOf('今天共 ' + top.todayN + ' 条消息') === 0 && top.totalN > top.todayN,
      JSON.stringify({ rel: top.rel, todayN: top.todayN, totalN: top.totalN }));
    ok('日程页签默认全部：标题「全部」、共 4 条、近 7 天内今天与两天前展开且按天分组',
      top.day === '全部' && top.count === '共 4 条' &&
      top.hist.indexOf('今天的地铁站') >= 0 && top.hist.indexOf('两天前在做的事') >= 0 &&
      top.subs.indexOf('今天') >= 0 && top.subs.some(function (x) { return x.indexOf('26.') === 0; }),
      JSON.stringify({ day: top.day, count: top.count, subs: top.subs, hist: top.hist.slice(0, 160) }));

    /* 1b. 全部档自动折叠：近 7 天展开、8~30 天按周折叠、30 天以上按月折叠 */
    const fold0 = await ev(`(function(){
      var hist = document.querySelector('#dlHist');
      var folds = [].slice.call(hist.querySelectorAll('.dl-fold'));
      function info(f) {
        if (!f) return null;
        var bd = f.querySelector('.dl-foldbd');
        return {
          open: f.classList.contains('is-open'),
          hidden: bd ? bd.hidden : true,
          disp: bd ? getComputedStyle(bd).display : 'none',
          aria: f.querySelector('.dl-foldhd').getAttribute('aria-expanded'),
          text: f.querySelector('.dl-foldbd') ? f.querySelector('.dl-foldbd').textContent : '',
          head: f.querySelector('.dl-foldhd').textContent
        };
      }
      return {
        n: folds.length,
        near: info(folds.filter(function (f) { return f.getAttribute('data-fold') === 'near7'; })[0]),
        wk: info(folds.filter(function (f) { return String(f.getAttribute('data-fold')).indexOf('w:') === 0; })[0]),
        mo: info(folds.filter(function (f) { return String(f.getAttribute('data-fold')).indexOf('m:') === 0; })[0]),
        secs: [].map.call(hist.querySelectorAll('.dl-foldsec'), function (x) { return x.textContent; }),
        labels: folds.map(function (f) { return f.getAttribute('data-fold'); })
      };
    })()`);
    ok('全部档自动折叠：近 7 天默认展开（今天/两天前），按周（10 天前）与按月（45 天前）默认折叠',
      fold0.n === 3 && fold0.secs.indexOf('按周') >= 0 && fold0.secs.indexOf('按月') >= 0 &&
      fold0.near && fold0.near.open && !fold0.near.hidden && fold0.near.disp !== 'none' &&
      fold0.near.aria === 'true' && fold0.near.head.indexOf('近 7 天') >= 0 &&
      fold0.near.head.indexOf('共 2 条') >= 0 && fold0.near.text.indexOf('今天的地铁站') >= 0 &&
      fold0.wk && !fold0.wk.open && fold0.wk.hidden && fold0.wk.disp === 'none' &&
      fold0.wk.aria === 'false' && fold0.wk.head.indexOf('共 1 条') >= 0 &&
      fold0.wk.head.indexOf('–') >= 0 && fold0.wk.text.indexOf('十天前在做的事') >= 0 &&
      fold0.mo && !fold0.mo.open && fold0.mo.hidden && fold0.mo.disp === 'none' &&
      fold0.mo.head.indexOf('共 1 条') >= 0 && fold0.mo.head.indexOf('年') >= 0 &&
      fold0.mo.text.indexOf('四十五天前的事') >= 0,
      JSON.stringify(fold0));

    /* 点周/月/近 7 天标题：展开收起 + 状态跨页签重画保留 */
    const fold1 = await ev(`(function(){
      var hist = document.querySelector('#dlHist');
      var wk = hist.querySelector('.dl-fold[data-fold^="w:"]');
      var mo = hist.querySelector('.dl-fold[data-fold^="m:"]');
      var near = hist.querySelector('.dl-fold[data-fold="near7"]');
      wk.querySelector('.dl-foldhd').click();
      var wkOpen = { open: wk.classList.contains('is-open'), hidden: wk.querySelector('.dl-foldbd').hidden,
        disp: getComputedStyle(wk.querySelector('.dl-foldbd')).display,
        aria: wk.querySelector('.dl-foldhd').getAttribute('aria-expanded') };
      mo.querySelector('.dl-foldhd').click();
      var moOpen = { open: mo.classList.contains('is-open'), hidden: mo.querySelector('.dl-foldbd').hidden };
      near.querySelector('.dl-foldhd').click();
      var nearClosed = { open: near.classList.contains('is-open'), hidden: near.querySelector('.dl-foldbd').hidden,
        disp: getComputedStyle(near.querySelector('.dl-foldbd')).display };
      /* 切去状态页签再切回日程：周展开、近 7 天收起的状态仍在 */
      document.querySelector('.pf-tab[data-k="status"]').click();
      document.querySelector('.pf-tab[data-k="sched"]').click();
      var hist2 = document.querySelector('#dlHist');
      var wk2 = hist2.querySelector('.dl-fold[data-fold^="w:"]');
      var near2 = hist2.querySelector('.dl-fold[data-fold="near7"]');
      var persisted = { wkOpen: !!wk2 && wk2.classList.contains('is-open') && !wk2.querySelector('.dl-foldbd').hidden,
        nearClosed: !!near2 && !near2.classList.contains('is-open') && near2.querySelector('.dl-foldbd').hidden };
      if (near2) near2.querySelector('.dl-foldhd').click();
      return { wkOpen: wkOpen, moOpen: moOpen, nearClosed: nearClosed, persisted: persisted };
    })()`);
    ok('点分组标题可展开/收起：周与月展开、近 7 天可收起；状态跨页签重画保留',
      fold1.wkOpen.open && !fold1.wkOpen.hidden && fold1.wkOpen.disp !== 'none' && fold1.wkOpen.aria === 'true' &&
      fold1.moOpen.open && !fold1.moOpen.hidden &&
      !fold1.nearClosed.open && fold1.nearClosed.hidden && fold1.nearClosed.disp === 'none' &&
      fold1.persisted.wkOpen && fold1.persisted.nearClosed,
      JSON.stringify(fold1));

    const schedMine = await ev(`(function(){
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      return { day: document.querySelector('#dlDay').textContent,
        hist: document.querySelector('#dlHist').textContent };
    })()`);
    ok('日程「我的」默认也是全部：今天与两天前两条都在',
      schedMine.day === '全部' && schedMine.hist.indexOf('今天我的日程') >= 0 &&
      schedMine.hist.indexOf('两天前我的日程') >= 0, JSON.stringify(schedMine));

    const tabs = await ev(`(function(){
      var out = {};
      document.querySelector('.pf-tab[data-k="status"]').click();
      out.statusDay = document.querySelector('#stDay').textContent;
      out.statusHist = document.querySelector('#stHist').textContent;
      document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="me"]').click();
      out.statusMine = document.querySelector('#stHist').textContent;
      document.querySelector('.pf-tab[data-k="letter"]').click();
      out.letterDay = document.querySelector('#ltDay').textContent;
      out.letterList = document.querySelector('#ltList').textContent;
      out.letterCount = document.querySelectorAll('#ltList .lt-item').length;
      document.querySelector('.pf-tab[data-k="bank"]').click();
      out.bankDay = document.querySelector('#bkDay').textContent;
      out.bankList = document.querySelector('#bkList').textContent;
      out.bankN = document.querySelectorAll('#bkList .rp-item').length;
      document.querySelector('.pf-tab[data-k="gift"]').click();
      out.giftDay = document.querySelector('#gbDay').textContent;
      out.giftGrid = document.querySelector('#gbGrid').textContent;
      document.querySelector('.pf-tab[data-k="takeout"]').click();
      out.wmDay = document.querySelector('#wmDay').textContent;
      out.wmList = document.querySelector('#wmList').textContent;
      out.wmCount = document.querySelectorAll('#wmList .wm-hord').length;
      return out;
    })()`);
    ok('状态默认全部：TA 今天/两天前与我的 今天/两天前都在',
      tabs.statusDay === '全部' && tabs.statusHist.indexOf('今天状态一') >= 0 &&
      tabs.statusHist.indexOf('两天前状态') >= 0 &&
      tabs.statusMine.indexOf('我今天状态') >= 0 && tabs.statusMine.indexOf('我两天前状态') >= 0,
      JSON.stringify({ d: tabs.statusDay }));
    ok('信件默认全部：今天与两天前两封都在',
      tabs.letterDay === '全部' && tabs.letterCount === 2 &&
      tabs.letterList.indexOf('今天的来信') >= 0 && tabs.letterList.indexOf('两天前的来信') >= 0,
      JSON.stringify({ d: tabs.letterDay, n: tabs.letterCount }));
    ok('存款默认全部：今天与旧红包两笔流水都在',
      tabs.bankDay === '全部' && tabs.bankN === 2 &&
      tabs.bankList.indexOf('5') >= 0 && tabs.bankList.indexOf('3') >= 0,
      JSON.stringify({ d: tabs.bankDay, n: tabs.bankN, txt: tabs.bankList.slice(0, 100) }));
    ok('礼物默认全部：今天与两天前两件都在',
      tabs.giftDay === '全部' && tabs.giftGrid.indexOf('今天的礼物') >= 0 &&
      tabs.giftGrid.indexOf('两天前的礼物') >= 0, JSON.stringify({ d: tabs.giftDay }));
    ok('外卖默认全部：今天与两天前两单都在',
      tabs.wmDay === '全部' && tabs.wmCount === 2 &&
      tabs.wmList.indexOf('今天的小店') >= 0 && tabs.wmList.indexOf('两天前的小店') >= 0,
      JSON.stringify({ d: tabs.wmDay, n: tabs.wmCount }));

    /* 2. 速览胶囊：今日留言与纪念日并排小胶囊，不再有整行留言卡 */
    const glance0 = await ev(`(function(){
      var d = document.querySelector('#pfDailyPill'), a = document.querySelector('#pfAnnivPill');
      if (!d || !a) return null;
      var pills = document.querySelector('.pf-pills');
      var dr = d.getBoundingClientRect(), ar = a.getBoundingClientRect();
      var pr = pills ? pills.getBoundingClientRect() : null;
      return {
        dHidden: d.hidden, dH: dr.height, aH: ar.height,
        pillsGrouped: !!pr && Math.abs(dr.top - ar.top) < 4 &&
          dr.left >= pr.left - 1 && ar.right <= pr.right + 1,
        tops: [Math.round(dr.top), Math.round(ar.top), Math.round(pr ? pr.top : -1), Math.round(pr ? pr.bottom : -1), Math.round(dr.bottom), Math.round(ar.bottom)],
        noBigCard: !document.querySelector('#pfGlance') && !document.querySelector('#pfDailyCard'),
        hasOldCard: !!document.querySelector('#pfAnnivCard'),
        dTitle: d.title || '', dTx: d.textContent,
        aTx: a.textContent, aToday: a.classList.contains('is-today')
      };
    })()`);
    ok('今日留言收成小胶囊：无整行卡/#pfGlance，与纪念日胶囊同排同高（<36px），点开仍可留言',
      glance0 && !glance0.dHidden && glance0.noBigCard &&
      glance0.dH > 20 && glance0.dH < 36 && glance0.aH > 20 && glance0.aH < 36 &&
      glance0.pillsGrouped && !glance0.hasOldCard &&
      /今日留言/.test(glance0.dTitle) && /今日留言/.test(glance0.dTx) &&
      glance0.aTx.indexOf('设一个') >= 0 && !glance0.aToday,
      JSON.stringify(glance0));

    /* 点今日留言胶囊 → 打开留言面板 */
    await ev(`document.querySelector('#pfDailyPill').click()`);
    await sleep(350);
    const dmSheet = await ev(`(function(){
      var s = document.querySelector('.sheet');
      if (!s) return null;
      return { hasInput: !!s.querySelector('#dmText'), hasSend: !!s.querySelector('#dmSend'),
        body: s.textContent.indexOf('今天也要好好吃饭') >= 0 };
    })()`);
    ok('点今日留言速览直接开留言面板（有回一句输入框、今天那句在）',
      dmSheet && dmSheet.hasInput && dmSheet.hasSend && dmSheet.body, JSON.stringify(dmSheet));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* 3. 日历默认全部档 + 切日档 + 切回全部 */
    await ev(`document.querySelector('.pf-tab[data-k="sched"]').click()`);
    await sleep(200);
    await ev(`(function(){ var b = document.querySelector('#pfPane .pf-side-tabs .gb-tab[data-k="ta"]'); if (b) b.click(); return 1; })()`);
    await sleep(180);
    await ev(`document.querySelector('[data-act=date]').click()`);
    await sleep(350);
    const cal0 = await ev(`(function(){
      var sp = [].slice.call(document.querySelectorAll('#dsSpans .pf-span'));
      return {
        n: sp.length,
        labels: sp.map(function (b) { return b.textContent; }),
        sel: sp.filter(function (b) { return b.classList.contains('sel'); }).map(function (b) { return b.dataset.s; }),
        day: document.querySelector('#dsDay').textContent,
        isAll: document.querySelector('.pf-daynav').classList.contains('is-all'),
        prevDisp: getComputedStyle(document.querySelector('.pf-daynav [data-act=prev]')).display,
        dmStamp: (document.querySelector('#dsDaily .dm-day-d') || {}).textContent || ''
      };
    })()`);
    ok('日历四枚胶囊（全部/日/周/月）默认落「全部」，日期牌「全部记录」、箭头收起、留言带「今天 · 日期」戳',
      cal0.n === 4 && cal0.labels[0] === '全部' && cal0.labels[1] === '日' &&
      cal0.sel.length === 1 && cal0.sel[0] === 'all' &&
      cal0.day === '全部记录' && cal0.isAll && cal0.prevDisp === 'none' &&
      cal0.dmStamp.indexOf('今天 · 26.') >= 0,
      JSON.stringify(cal0));
    await ev(`document.querySelector('#dsSpans .pf-span[data-s=day]').click()`);
    await sleep(150);
    const cal1 = await ev(`(function(){
      return { day: document.querySelector('#dsDay').textContent,
        isAll: document.querySelector('.pf-daynav').classList.contains('is-all'),
        prevDisp: getComputedStyle(document.querySelector('.pf-daynav [data-act=prev]')).display };
    })()`);
    ok('切「日」档：日期牌带周几、箭头出来',
      /^今天 · 26\.\d\d\.\d\d · 周/.test(cal1.day) && !cal1.isAll && cal1.prevDisp !== 'none',
      JSON.stringify(cal1));
    await ev(`XZ.closeSheet()`);
    await sleep(250);
    const dayView = await ev(`(function(){
      var t = document.querySelector('#dlHist').textContent;
      return { day: document.querySelector('#dlDay').textContent,
        folds: document.querySelectorAll('#dlHist .dl-fold').length,
        hasToday: t.indexOf('今天的地铁站') >= 0, hasOld: t.indexOf('两天前在做的事') >= 0 };
    })()`);
    ok('关掉日历回到面板：日档只摊今天，旧记录不串进来，折叠分组退场',
      dayView.day === '今天' && dayView.hasToday && !dayView.hasOld && dayView.folds === 0,
      JSON.stringify(dayView));
    await ev(`document.querySelector('[data-act=date]').click()`);
    await sleep(300);
    await ev(`document.querySelector('#dsSpans .pf-span[data-s=all]').click()`);
    await sleep(120);
    await ev(`XZ.closeSheet()`);
    await sleep(250);
    const allBack = await ev(`(function(){
      var hist = document.querySelector('#dlHist');
      var near = hist.querySelector('.dl-fold[data-fold="near7"]');
      return { day: document.querySelector('#dlDay').textContent,
        hist: hist.textContent,
        folds: hist.querySelectorAll('.dl-fold').length,
        nearOpen: !!near && near.classList.contains('is-open') };
    })()`);
    ok('再切回「全部」：近 7 天重新摊开、周月折叠分组回来', allBack.day === '全部' &&
      allBack.hist.indexOf('今天的地铁站') >= 0 && allBack.hist.indexOf('两天前在做的事') >= 0 &&
      allBack.folds === 3 && allBack.nearOpen,
      JSON.stringify(allBack));

    /* 4. 纪念日胶囊：空态点开直接展开表单 → 存下 → 速览更新 → 每年循环 → 再点开是列表 */
    await ev(`document.querySelector('#pfAnnivPill').click()`);
    await sleep(350);
    const annFormOpen = await ev(`(function(){
      var s = document.querySelector('.sheet');
      return !!s && !!s.querySelector('#anName') && !!s.querySelector('#anDate') && !!s.querySelector('#anMain');
    })()`);
    ok('纪念日空态点速览直接展开添加表单', annFormOpen === true);
    const tenAgo = new Date(Date.now() - 10 * 86400000);
    const ymd = tenAgo.getFullYear() + '-' + ('0' + (tenAgo.getMonth() + 1)).slice(-2) + '-' + ('0' + tenAgo.getDate()).slice(-2);
    await ev(`(function(){
      var s = document.querySelector('.sheet');
      s.querySelector('#anName').value = '在一起';
      s.querySelector('#anDate').value = ${JSON.stringify(ymd)};
      s.querySelector('#anMain').checked = true;
      s.querySelector('#anSave').click();
      return 1;
    })()`);
    await sleep(300);
    const annAfter = await ev(`(function(){
      var pill = document.querySelector('#pfAnnivPill');
      return {
        card: !!document.querySelector('#dsAnn .an-card'),
        tx: pill.textContent.trim(),
        today: pill.classList.contains('is-today'),
        api: XZ.annivOf('c0').length
      };
    })()`);
    ok('存下后：日历列表有卡、胶囊更新成「在一起 · 第 11 天」、锚点落账',
      annAfter.card && /^在一起 · 第 11 天$/.test(annAfter.tx) && !annAfter.today && annAfter.api === 1,
      JSON.stringify(annAfter));

    /* 4b. 每年重复：表单有 #anYearly，存下后卡片带「每年」签、倒计时按今年/明年算 */
    const t5 = new Date(); t5.setHours(0, 0, 0, 0); t5.setDate(t5.getDate() + 5);
    const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
    const ymdYearly = '2000-' + pad2(t5.getMonth() + 1) + '-' + pad2(t5.getDate());
    await ev(`document.querySelector('#dsAnnAdd').click()`);
    await sleep(200);
    const hasYearlyBox = await ev(`!!document.querySelector('#anYearly')`);
    ok('纪念日表单有「每年重复」勾选 #anYearly', hasYearlyBox === true);
    const apiYearly = await ev(`(function(){
      var now = new Date(); now.setHours(0, 0, 0, 0);
      var t = new Date(now); t.setDate(t.getDate() + 5);
      function p(n) { return n < 10 ? '0' + n : '' + n; }
      var d5 = XZ.annivDays('2000-' + p(t.getMonth() + 1) + '-' + p(t.getDate()), true);
      var td = XZ.annivDays('2000-' + p(now.getMonth() + 1) + '-' + p(now.getDate()), true);
      var oldY = XZ.annivDays('2000-01-01', true);
      return { d5: d5, td: td, oldY: oldY };
    })()`);
    ok('每年循环口径：5 天后＝还有 5 天、今天月日＝今天、旧年份不会算成「第 N 天」',
      apiYearly.d5.kind === 'future' && apiYearly.d5.n === 5 &&
      apiYearly.td.kind === 'today' && apiYearly.oldY.kind !== 'past',
      JSON.stringify(apiYearly));
    await ev(`(function(){
      var s = document.querySelector('.sheet');
      s.querySelector('#anName').value = 'TA 的生日';
      s.querySelector('#anDate').value = ${JSON.stringify(ymdYearly)};
      s.querySelector('#anYearly').checked = true;
      s.querySelector('#anMain').checked = false;
      s.querySelector('#anSave').click();
      return 1;
    })()`);
    await sleep(300);
    const yearCard = await ev(`(function(){
      var cards = [].slice.call(document.querySelectorAll('#dsAnn .an-card'));
      var hit = cards.filter(function (c) { return c.textContent.indexOf('TA 的生日') >= 0; })[0];
      var list = XZ.annivOf('c0');
      var yr = list.filter(function (a) { return a.name === 'TA 的生日'; })[0];
      return {
        n: cards.length,
        hasCard: !!hit,
        tag: hit ? !!hit.querySelector('.an-tag-yearly') : false,
        txt: hit ? hit.textContent : '',
        yearly: !!(yr && yr.yearly),
        mainKept: (list.filter(function (a) { return a.main; })[0] || {}).name || ''
      };
    })()`);
    ok('存下每年纪念日：卡片带「每年」签与「还有 5 天」、yearly 落账、原「在一起」锚点不被抢',
      yearCard.n === 2 && yearCard.hasCard && yearCard.tag && yearCard.yearly &&
      yearCard.txt.indexOf('每年') >= 0 && yearCard.txt.indexOf('还有') >= 0 &&
      yearCard.txt.indexOf('5') >= 0 && yearCard.mainKept === '在一起',
      JSON.stringify(yearCard));
    const yearTick = await ev(`(function(){
      var list = XZ.annivOf('c0');
      var yr = list.filter(function (a) { return a.name === 'TA 的生日'; })[0];
      var mn = list.filter(function (a) { return a.name === '在一起'; })[0];
      XZ.annivSetMain('c0', yr.id);
      XZ.data.annivSaidByCid = {};
      XZ.annivTick();
      var m = XZ.chat('c0').msgs;
      var last = m[m.length - 1];
      var txt = last && last.from === 'system' ? last.text : '';
      XZ.annivSetMain('c0', mn.id);
      return txt;
    })()`);
    ok('每年纪念日当锚点：系统消息写「距离「TA 的生日」还有 5 天」',
      /距离「TA 的生日」还有 5 天/.test(yearTick || ''), JSON.stringify(yearTick));
    await ev(`XZ.closeSheet()`);
    await sleep(250);
    const pillNow = await ev(`(function(){
      var p = document.querySelector('#pfAnnivPill');
      return { tx: p.textContent, today: p.classList.contains('is-today') };
    })()`);
    ok('关掉日历：胶囊仍显示主纪念日「在一起 · 第 11 天 · 共 2 个」，不被每年那条顶掉',
      /^在一起 · 第 11 天 · 共 2 个$/.test(pillNow.tx) && !pillNow.today, JSON.stringify(pillNow));
    await ev(`document.querySelector('#pfAnnivPill').click()`);
    await sleep(300);
    const annRe = await ev(`(function(){
      var s = document.querySelector('.sheet');
      return !!s && !s.querySelector('#anName') && s.querySelectorAll('#dsAnn .an-card').length === 2 &&
        !!s.querySelector('#dsAnnAdd');
    })()`);
    ok('有纪念日后点胶囊：打开列表（两条都在、不再直接弹空表单）', annRe === true);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* 4c. 美化面板实时预览同步补上速览（今日留言卡 + 纪念日胶囊），且不泄漏真页 id */
    await ev(`XZ.openProfileLook('c0')`);
    await sleep(450);
    const pv = await ev(`(function(){
      var pv = document.querySelector('#pfPv');
      if (!pv) return null;
      var pg = pv.querySelector('.pfpage');
      var pill = pg.querySelector('.pf-annpill:not(.pf-dailypill)');
      var dpill = pg.querySelector('.pf-dailypill');
      return {
        metaRow: !!pg.querySelector('.pf-meta-row'),
        pills: !!pg.querySelector('.pf-pills'),
        card: !!pg.querySelector('.pf-glance, .pf-gcard'),
        pill: !!pill,
        pillTx: pill ? pill.textContent : '',
        dpill: !!dpill,
        dTx: dpill ? dpill.textContent : '',
        noIds: !pg.querySelector('#pfDailyPill') && !pg.querySelector('#pfAnnivPill') && !pg.querySelector('#pfRel'),
        h: pv.querySelector('.pf-real').getBoundingClientRect().height,
        H: pg.offsetHeight
      };
    })()`);
    ok('美化预览含速览胶囊（meta 行＋今日留言/纪念日小胶囊、无旧整行卡）、不带真页 id、样张按 560',
      pv && pv.metaRow && pv.pills && !pv.card && pv.pill && pv.dpill &&
      /今日留言/.test(pv.dTx) && pv.pillTx.indexOf('在一起') >= 0 &&
      pv.noIds && pv.h > 120 && pv.H === 560, JSON.stringify(pv));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* 5. 320 宽不横溢、速览字号 ≥11px */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    await ev(`document.querySelector('.pf-tab[data-k="status"]').click()`);
    await sleep(150);
    const fit320 = await ev(`(function(){
      var de = document.documentElement;
      var sizes = ['#pfDailyPill', '#pfDailyPill .pf-annpill-t', '#pfAnnivPill', '.pf-rel'].map(function (sel) {
        var e = document.querySelector(sel);
        return e ? parseFloat(getComputedStyle(e).fontSize) : 99;
      });
      var pills = [].slice.call(document.querySelectorAll('.pf-pills .pf-annpill')).map(function (e) {
        var r = e.getBoundingClientRect();
        return r.left >= -1 && r.right <= window.innerWidth + 1;
      });
      return { over: de.scrollWidth - window.innerWidth, minFs: Math.min.apply(null, sizes), pillsOk: pills.length >= 2 && pills.every(Boolean) };
    })()`);
    ok('320 宽：整页不横溢、今日留言/纪念日胶囊都在屏内、可见字号 ≥11px',
      fit320.over <= 1 && fit320.pillsOk && fit320.minFs >= 11, JSON.stringify(fit320));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
