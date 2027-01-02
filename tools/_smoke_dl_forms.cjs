/* ===========================================================
   _smoke_dl_forms.cjs — 字卡库 → 日程「灵活形态」（2027-01-02）
   用户口径：「关于字卡库的【日程】，这个功能应该不一定每次触发时联系人都要发三条啊。
   没有做完整的设计。」
   这一支盯完整设计：
     · 独立库不再强制「在哪里／在做什么／想对你说」三类各抽一条——每次从有卡的
       类别里按形态抽 1~3 类（random 默认：three 30 / pair 40 / single 30，类别权重
       action 40 > place 35 > msg 25）；缺一类照有卡的抽；三类全空只有图＝只图；
       聊天字卡抽屉的「整句」与独立库仍按 50/50 掷；推送文案按实际抽到的类拼。
     · dlMissing 只在整条完全抽不出时才非空；新增 dlEmptyKinds 给面板提示。
     · 回复设置 → 日程自动更新 新增「每次抽几条」分段钮（随机／三条／两条／一条）。
     · 字卡库 → 日程预览：1~3 行原样摊开、只图不留「抽不出」、页脚写抽了几类、空类提示。
   跑法：node tools/_smoke_dl_forms.cjs
         XZ_SERVE=dist node tools/_smoke_dl_forms.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 9197;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dl-forms-' + Date.now());
const VW = 430, VH = 920;
const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 420) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + String(extra).slice(0, 420) : '')); }
}

function staticChecks() {
  const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const en = fs.readFileSync(path.join(ROOT, 'js', 'lang-en.js'), 'utf8');
  const diary = fs.readFileSync(path.join(ROOT, 'js', 'diary.js'), 'utf8');
  const radio = fs.readFileSync(path.join(ROOT, 'js', 'view-radio.js'), 'utf8');

  ok('S1 core：形态常量与 dlForm 默认/白名单',
    /XZ\.DL_FORM_DEF = 'random'/.test(core) &&
    /XZ\.DL_FORMS = \['random', 'three', 'pair', 'single'\]/.test(core) &&
    /XZ\.DL_FORM_W = \{ three: 30, pair: 40, single: 30 \}/.test(core) &&
    /XZ\.DL_CAT_W = \{ place: 35, action: 40, msg: 25 \}/.test(core) &&
    /XZ\.dlFormOf = function/.test(core) &&
    /dlForm: 'random'/.test(core) &&
    /'dlGapMin', 'dlGapMax', 'dlPushPct', 'dlForm'/.test(core) &&
    /form: XZ\.dlFormOf\(cid\)/.test(core));

  ok('S2 core：dlGen 按形态抽 1~3 类（不再三类必须齐）',
    /function dlFormCount\(cid, availN\)/.test(core) &&
    /function dlPickKinds\(avail, k\)/.test(core) &&
    /var out = \{ place: '', action: '', msg: '' \};/.test(core) &&
    /if \(!avail\.length\) return out;/.test(core) &&
    /var kinds = dlPickKinds\(avail, dlFormCount\(cid, avail\.length\)\);/.test(core) &&
    /kinds\.forEach\(function \(kind\) \{ out\[kind\] = pick\(kind\); \}\);/.test(core) &&
    /var ownAny = avail\.length > 0 \|\| \(src\.useOwn && \(dlPoolByBook\('pic', cid\)\.length > 0 \|\| libImgAutoPool\(cid\)\.length > 0\)\)/.test(core));

  ok('S3 core：dlMissing 只在完全抽不出时非空；dlEmptyKinds 另出',
    /XZ\.dlMissing = function/.test(core) &&
    /var ownText = src\.useOwn && XZ\.DL_CORE\.some/.test(core) &&
    /var ownPic = src\.useOwn && \(XZ\.dlPicPool\(who\)\.length > 0 \|\| libImgAutoPool\(who\)\.length > 0\)/.test(core) &&
    /if \(chatOK \|\| ownText \|\| ownPic\) return \[\];/.test(core) &&
    /XZ\.dlEmptyKinds = function/.test(core) &&
    /XZ\.dlDigest = function/.test(core));

  ok('S4 core：推送文案按实际抽到的类拼；只图明说照片',
    /var sp = \[cur\.place, cur\.action, cur\.msg\]\.filter\(function \(x\) \{ return !!x; \}\);/.test(core) &&
    /sp\.join\('，'\)/.test(core) &&
    /更新了一条日程——发来一张照片。/.test(core) &&
    /var dExtra = \{ kind: 'dl' \};/.test(core));

  ok('S5 app：字卡库 → 日程预览/提示/说明 与回复设置「每次抽几条」',
    /每次从有卡的类别里随机抽 1~3 类，不一定三类齐/.test(app) &&
    /data-lab="' \+ x\[0\] \+ '"/.test(app) &&
    /XZ\.dlEmptyKinds/.test(app) &&
    /这次抽了 ' \+ lines\.length \+ ' 类/.test(app) &&
    /这次只带了一张图/.test(app) &&
    /图片池里也没有图/.test(app) &&
    /id="stDlForm"/.test(app) &&
    /每次抽几条/.test(app) &&
    /taS\(\)\.dlForm = v;/.test(app) &&
    /每次三条/.test(app));

  ok('S6 diary / radio 走 dlDigest 兼容部分日程；英译补新词',
    /XZ\.dlDigest \? XZ\.dlDigest\(x\)/.test(diary) &&
    /XZ\.dlDigest \? XZ\.dlDigest\(x\)/.test(radio) &&
    /'每次抽几条': 'Lines per schedule'/.test(en) &&
    /'这次只带了一张图': 'Just a photo this time'/.test(en) &&
    /这次抽了 \(\\d\+\) 类/.test(en));
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  staticChecks();

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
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
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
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
        if (ready) { await sleep(450); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const waitSheet = async (sel) => {
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) { await sleep(320); return; }
        await sleep(150);
      }
      throw new Error('找不到面板：' + sel);
    };

    console.log('\n=== 1. 默认随机形态：1/2/3 类都出现，卡来自各自类别池 ===');
    await nav();
    await ev(`(function(){ try { localStorage.removeItem('xuzika-v1'); localStorage.removeItem('xuzika-v1-meta'); } catch (e) {} return true; })()`);
    await nav();
    await ev(`(function(){
      XZ.data.dlLib = { v: 1, pub: {}, own: {} };
      XZ.dlSrcSet(true, false);
      XZ.dlPresetSet(true);
      XZ.DL_CORE.forEach(function (k) { XZ.dlPresetKindSet(k, true); });
      XZ.settingSet(XZ.contactId(), 'dlForm', 'random');
      XZ.touch();
      return true;
    })()`);
    const dist = await ev(`(function(){
      var cnt = { 1: 0, 2: 0, 3: 0 }, bad = 0;
      var D = XZ.DL_DEF;
      for (var i = 0; i < 600; i++) {
        var g = XZ.dlGen('c0', null);
        if (g.whole || ('pic' in g)) { bad++; continue; }
        var n = 0;
        ['place', 'action', 'msg'].forEach(function (k) {
          if (!g[k]) return;
          n++;
          if ((D[k] || []).indexOf(g[k]) < 0) bad++;
        });
        if (!n || n > 3) bad++; else cnt[n]++;
      }
      return { cnt: cnt, bad: bad };
    })()`);
    ok('默认随机：600 次里 1 类 / 2 类 / 3 类都出现，卡都来自各自类别池',
      dist.bad === 0 && dist.cnt[1] >= 20 && dist.cnt[2] >= 20 && dist.cnt[3] >= 20,
      JSON.stringify(dist));

    console.log('\n=== 2. 形态档位：three / pair / single 精确控条数 ===');
    const forms = await ev(`(function(){
      var out = {};
      ['three', 'pair', 'single'].forEach(function (f) {
        XZ.settingSet('c0', 'dlForm', f);
        var okAll = true, seen = {};
        for (var i = 0; i < 80; i++) {
          var g = XZ.dlGen('c0', null);
          var n = (g.place ? 1 : 0) + (g.action ? 1 : 0) + (g.msg ? 1 : 0);
          var want = f === 'three' ? 3 : (f === 'pair' ? 2 : 1);
          if (n !== want) okAll = false;
          seen[n] = 1;
        }
        out[f] = { ok: okAll, seen: Object.keys(seen) };
      });
      XZ.settingSet('c0', 'dlForm', 'random');
      return out;
    })()`);
    ok('three 恒 3 类、pair 恒 2 类、single 恒 1 类',
      forms.three.ok && forms.pair.ok && forms.single.ok, JSON.stringify(forms));

    console.log('\n=== 3. 回复设置：每次抽几条分段钮按人落账 ===');
    await ev(`XZ.openTaPanel()`);
    await waitSheet('#stDlForm');
    const ui0 = await ev(`(function(){
      var seg = document.querySelector('#stDlForm');
      var row = seg ? seg.closest('.ta-row') : null;
      return { n: seg ? seg.querySelectorAll('button').length : 0,
        on: seg && seg.querySelector('button.on') ? seg.querySelector('button.on').getAttribute('data-form') : '',
        forms: seg ? [].map.call(seg.querySelectorAll('button'), function (b) { return b.getAttribute('data-form'); }) : [],
        text: row ? row.textContent : '' };
    })()`);
    ok('回复设置日程自动更新里有「每次抽几条」四档，出厂落在随机',
      ui0.n === 4 && ui0.on === 'random' &&
      JSON.stringify(ui0.forms) === JSON.stringify(['random', 'three', 'pair', 'single']) &&
      ui0.text.indexOf('每次抽几条') >= 0, JSON.stringify(ui0));
    await ev(`document.querySelector('#stDlForm [data-form="pair"]').click()`);
    await sleep(200);
    const ui1 = await ev(`(function(){
      var seg = document.querySelector('#stDlForm');
      var sum = (document.querySelector('.ta-row[data-ta="dlAuto"] .ta-sum') || {}).textContent || '';
      var g = XZ.dlGen('c0', null);
      return { stored: XZ.settingsOf('c0').dlForm, cfg: XZ.dlAutoCfg('c0').form,
        on: seg.querySelector('button.on') ? seg.querySelector('button.on').getAttribute('data-form') : '',
        sum: sum, n: (g.place ? 1 : 0) + (g.action ? 1 : 0) + (g.msg ? 1 : 0) };
    })()`);
    ok('点「两条」：按人落账 dlForm=pair、摘要带「每次两条」、dlGen 抽两条',
      ui1.stored === 'pair' && ui1.cfg === 'pair' && ui1.on === 'pair' &&
      ui1.sum.indexOf('每次两条') >= 0 && ui1.n === 2, JSON.stringify(ui1));
    await ev(`document.querySelector('#stDlForm [data-form="random"]').click()`);
    await sleep(150);
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\n=== 4. 缺两类也照抽（只剩「想对你说」）＋推送文案只写这一句 ===');
    const msgOnly = await ev(`(function(){
      XZ.dlPresetKindSet('place', false);
      XZ.dlPresetKindSet('action', false);
      var miss = XZ.dlMissing('c0');
      var before = XZ.chat('c0').msgs.length;
      var oldPct = XZ.DL_PUSH_PCT;
      XZ.DL_PUSH_PCT = 100;
      XZ.dlRefresh('c0', true);
      XZ.DL_PUSH_PCT = oldPct;
      var cur = XZ.dlOf('c0');
      var msgs = XZ.chat('c0').msgs.slice(before);
      var log = XZ.data.dailylife.c0.log || [];
      return { miss: miss.length, cur: cur, added: msgs.length,
        kind: msgs[0] && msgs[0].kind, text: msgs[0] && msgs[0].text,
        lastLog: log[log.length - 1], empty: XZ.dlEmptyKinds('c0') };
    })()`);
    ok('只剩 msg 一类：dlMissing 为空、照样换一条只带 msg 的日程',
      msgOnly.miss === 0 && msgOnly.cur && !!msgOnly.cur.msg &&
      !msgOnly.cur.place && !msgOnly.cur.action &&
      JSON.stringify(msgOnly.empty) === JSON.stringify(['place', 'action']), JSON.stringify(msgOnly.cur));
    ok('推送只写抽到的那一句（不硬凑三类）',
      msgOnly.added === 1 && msgOnly.kind === 'dl' &&
      msgOnly.text === '更新了一条日程——「' + msgOnly.cur.msg + '」。' &&
      msgOnly.lastLog && msgOnly.lastLog.msg === msgOnly.cur.msg &&
      !msgOnly.lastLog.place && !msgOnly.lastLog.action, JSON.stringify({ text: msgOnly.text, log: msgOnly.lastLog }));

    await ev(`XZ.openDlLib()`);
    await waitSheet('#dlNow');
    const panel1 = await ev(`(function(){
      var el = document.querySelector('#dlNow');
      var lines = [].map.call(el.querySelectorAll('.dlc-now-line'), function (e) { return e.textContent; });
      return { n: lines.length, lines: lines,
        foot: (el.querySelector('.dlc-now-foot') || {}).textContent || '',
        miss: (el.querySelector('.dlc-now-miss') || {}).textContent || '',
        warn: !document.querySelector('#dlWarn').hidden };
    })()`);
    ok('字卡库预览：只摊 1 行、页脚写「这次抽了 1 类」、空类提示不拦、告警不露',
      panel1.n === 1 && panel1.lines[0] === msgOnly.cur.msg &&
      panel1.foot.indexOf('这次抽了 1 类') >= 0 &&
      panel1.miss.indexOf('还没有可抽的卡') >= 0 && panel1.warn === false, JSON.stringify(panel1));
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\n=== 5. 三类全空、图片池有图 → 只图日程（无字） ===');
    const picOnly = await ev(`(function(){
      XZ.dlPresetKindSet('msg', false);
      return XZ.idbSet('form-img', ${JSON.stringify(tinyPng)}).then(function () { return true; });
    })()`);
    await ev(`XZ.dlAddTo('own', 'pic', '', 'idb:form-img', 'c0')`);
    const picRun = await ev(`(function(){
      var miss = XZ.dlMissing('c0');
      XZ.dlRefresh('c0', false);
      var cur = XZ.dlOf('c0');
      var before = XZ.chat('c0').msgs.length;
      var oldPct = XZ.DL_PUSH_PCT; XZ.DL_PUSH_PCT = 100;
      XZ.dlRefresh('c0', true);
      XZ.DL_PUSH_PCT = oldPct;
      var msgs = XZ.chat('c0').msgs.slice(before);
      var log = XZ.data.dailylife.c0.log || [];
      return { miss: miss.length, cur: cur, added: msgs.length, kind: msgs[0] && msgs[0].kind,
        text: msgs[0] && msgs[0].text, dlImg: msgs[0] && msgs[0].dlImg,
        lastLog: log[log.length - 1] };
    })()`);
    ok('三类文字全空但有图：dlMissing 为空、日程只带图（无字）',
      picOnly === true && picRun.miss === 0 && picRun.cur.img === 'idb:form-img' &&
      !picRun.cur.place && !picRun.cur.action && !picRun.cur.msg && !picRun.cur.whole &&
      picRun.lastLog && picRun.lastLog.img === 'idb:form-img', JSON.stringify(picRun.cur));
    ok('只图推送：一条 kind:dl「发来一张照片」，配图挂 dlImg',
      picRun.added === 1 && picRun.kind === 'dl' &&
      picRun.text === '更新了一条日程——发来一张照片。' && picRun.dlImg === 'form-img',
      JSON.stringify({ text: picRun.text, dlImg: picRun.dlImg }));
    await ev(`XZ.openDlLib()`);
    await waitSheet('#dlNow');
    const panel2 = await ev(`(function(){
      var el = document.querySelector('#dlNow');
      return { lines: el.querySelectorAll('.dlc-now-line').length,
        img: !!el.querySelector('.dlc-now-img'),
        empty: !!el.querySelector('.dlc-now-empty'),
        foot: (el.querySelector('.dlc-now-foot') || {}).textContent || '',
        warn: !document.querySelector('#dlWarn').hidden };
    })()`);
    ok('字卡库预览：只图不显示「抽不出」，有图格，页脚写「这次只带了一张图」',
      panel2.lines === 0 && panel2.img && !panel2.empty &&
      panel2.foot.indexOf('这次只带了一张图') >= 0 && panel2.warn === false, JSON.stringify(panel2));
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\n=== 6. 整条完全抽不出：才拦、才报缺、才出告警 ===');
    const dead = await ev(`(function(){
      XZ.data.groups.forEach(function (g) {
        if (g.category === '表情包' || g.category === '图片') g.cards = [];
      });
      var gs = XZ.dlGroups('own', 'pic', 'c0');
      for (var i = 0; i < gs.length; i++) {
        while (gs[i].cards.length) XZ.dlDelAt('own', 'pic', gs[i].id, 0, 'c0');
      }
      XZ.touch();
      var miss = XZ.dlMissing('c0');
      var n0 = XZ.dlLogOf('c0').length;
      var cur0 = XZ.dlOf('c0');
      XZ.dlRefresh('c0', false);
      var same = XZ.dlLogOf('c0').length === n0 && XZ.dlOf('c0').t === cur0.t;
      return { miss: miss.slice(), same: same, n0: n0 };
    })()`);
    ok('三类文字 + 图片池全空：dlMissing 报三类、dlRefresh 不生成空日程、保留旧条',
      dead.miss.length === 3 && dead.same === true, JSON.stringify(dead));
    await ev(`XZ.openDlLib()`);
    await waitSheet('#dlNow');
    const warn = await ev(`(function(){
      var w = document.querySelector('#dlWarn');
      var n0 = XZ.dlLogOf('c0').length;
      document.querySelector('#dlbRoll').click();
      return { shown: w && !w.hidden, text: w ? w.textContent : '',
        same: XZ.dlLogOf('c0').length === n0,
        empty: !!document.querySelector('.dlc-now-empty') };
    })()`);
    ok('空池告警露面、文案说三类和图片池都没卡；「换一条」不落空条',
      warn.shown && warn.text.indexOf('现在抽不出日程') >= 0 &&
      warn.text.indexOf('图片池里也没有图') >= 0 && warn.same === true, JSON.stringify(warn));
    await ev(`XZ.closeSheet()`);
    await sleep(250);

    console.log('\n=== 7. 联系人页部分日程渲染与 dlDigest ===');
    const prof = await ev(`(function(){
      XZ.DL_CORE.forEach(function (k) { XZ.dlPresetKindSet(k, true); });
      XZ.dlPresetSet(true);
      XZ.dlPresetKindSet('place', false);
      XZ.dlPresetKindSet('action', false);
      XZ.settingSet('c0', 'dlForm', 'single');
      XZ.dlRefresh('c0', false);
      var cur = XZ.dlOf('c0');
      var dig = { m: XZ.dlDigest({ msg: '只一句' }), pm: XZ.dlDigest({ place: '甲地', msg: '一句话' }),
        w: XZ.dlDigest({ whole: '整句日程' }), empty: XZ.dlDigest({ img: 'idb:x' }) };
      XZ.go('profile');
      return { cur: cur, dig: dig };
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.pf-pane #dlHist .dl-item')`)) break;
      await sleep(150);
    }
    await sleep(400);
    const pRow = await ev(`(function(){
      var it = document.querySelector('.pf-pane #dlHist .dl-item');
      return { title: it && it.querySelector('.dl-title') ? it.querySelector('.dl-title').textContent : '',
        sub: it && it.querySelector('.dl-sub') ? it.querySelector('.dl-sub').textContent : '',
        say: it && it.querySelector('.dl-say') ? it.querySelector('.dl-say').textContent : '' };
    })()`);
    ok('联系人页只抽到 msg 的日程：标题就是那句，不空条',
      !!prof.cur.msg && pRow.title === prof.cur.msg, JSON.stringify({ cur: prof.cur, row: pRow }));
    ok('dlDigest：msg 兜底 / place+msg / whole 优先 / 只图空字',
      prof.dig.m === '只一句' && prof.dig.pm === '甲地 · 一句话' &&
      prof.dig.w === '整句日程' && prof.dig.empty === '', JSON.stringify(prof.dig));

    console.log('\n=== 8. 320 宽字卡库面板不横溢 ===');
    await ev(`XZ.go('home')`);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(260);
    await ev(`XZ.openDlLib()`);
    await waitSheet('#dlNow');
    const narrow = await ev(`(function(){
      var bd = document.querySelector('.sheet-bd');
      return { xOver: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bdOver: bd ? bd.scrollWidth - bd.clientWidth : 0 };
    })()`);
    ok('320 宽：页面与面板都不横滚', narrow.xOver === 0 && narrow.bdOver <= 0, JSON.stringify(narrow));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    fail++;
    console.error('SMOKE ERROR:', e && e.message);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
