/* ===========================================================
   _smoke_lib_drawer_iso.cjs — 字卡库：取卡比例不再被抽屉误判「没卡」＋ 抽屉真隔离（2026-12-26）
   用户原话：「字卡库莫名其妙说我没字卡／无法调整使用比例／不同抽屉没有完全隔开。还能怎么优化？」
   病根：
     1. XZ.bookLive 把当前抽屉筛进去，公用字卡有自定义空抽屉（或抽屉没装这批卡）时
        整本判成「没有可用卡」→ 比例面板只剩大众 100%（滑杆只读 1 条），顶部却写 6575 张；
     2. 列表/分类计数/搜索/组详情按「整组」认抽屉：抽屉只挑 1 张卡，组详情仍露整组；
     3. 同时模式旧档/导入包可能「全部」和自定义同时开着＝并集整本；跨本搬卡会把目标组
        引用塞进别的书的抽屉。
   量这些：
     A. 静态：bookDiag/bookLive/bookPctShown/blocked、drawerUseAll、drawerSel/dwCardOk,
        抽屉条警告 #libDwWarn/#libDwWarnAll、比例面板 .bp-blocked、组详情 #libDwOnly/#lgDwAll、
        CSS v533、同时模式全部/自定义并存（全选、隔离）、drawerMoveCardRef 同本判断。
     B. 公用书被空抽屉挡住：
        - bookLive 仍 true（书里有卡）；bookLiveNow false；bookPctShown blocked.public true；
        - 列表那行仍报大众/公用两格（data-blocked="public"）；
        - 面板两条滑杆（可调），拖公用到 60 → 大众 40 落账；
        - .bp-blocked 提示「公用字卡…空屉没装它们…抽不到」并给「切回全部」；
        - 点切回全部 → 抽屉 active=all、blocked 消失、bookLiveNow.public true、比例 40/60 不动。
     C. 抽屉条警告：公用书当前抽屉空且整本有卡 → #libDwWarn 出现并写整本张数；
        点 #libDwWarnAll → 回「全部」、警告消失。
     D. 单卡抽屉真隔离（大众书 4 张挑 1 张）：
        - 列表行「1 / 4 张」＋预览只露 M2；主字卡分类计数 1；
        - 点进组：只露 1 张（M2）、横幅「1 / 4」；点「看整组」露 4 张，再点回 1 张；
        - 抽屉内搜索默认：搜 M1 0 命中（空态「这只抽屉里没有」）、搜 M2 命中 1 张。
     E. 同时模式归一：全部与自定义同时 on → 读回后全部 off、自定义留 on；
        抽屉筛只放行该抽屉里的那张卡。
     F. 跨本隔离：drawerMoveCardRef 从大众组搬到公用组 → 大众抽屉里的单卡引用摘掉，
        不往公用抽屉里塞公用组不认识的引用；setGroup 改书后旧书抽屉摘干净、新书当前
        抽屉自动挂上。
     G. 全程零控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PORT_HTTP = 8862;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dwiso-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---- A. 静态 ---- */
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  console.log('\n=== A. 静态 ===');
  ok('core 有 bookDiag / bookLive / bookLiveNow / bookPctShown / drawerUseAll',
    /XZ\.bookDiag = function/.test(core) && /XZ\.bookLive = function/.test(core) &&
    /XZ\.bookLiveNow = function/.test(core) && /XZ\.bookPctShown = function/.test(core) &&
    /XZ\.drawerUseAll = function/.test(core));
  ok('bookDiag 按 groupUsableFor / cardIsOff / drawerFilter 判，并分开记 live 与 now',
    /XZ\.bookDiag = function[\s\S]{0,1600}XZ\.groupUsableFor\(g, who\)[\s\S]{0,900}XZ\.cardIsOff\(g, c\)[\s\S]{0,300}inDrawer\(g, c\)/.test(core) &&
    /s\.blocked = s\.live && !s\.now/.test(core));
  ok('同时模式并存：纯多选不再互相踢、首进同时全亮、有「全选」抽屉口',
    !/var fullAll =/.test(core) &&
    /XZ\.drawerAllOn = function/.test(core) &&
    /if \(onN <= 1\) return \{ ok: false, why: 'last' \};/.test(core) &&
    /d\.on = last\.length \? \(last\.indexOf\(d\.id\) >= 0 \|\| !!d\.on\) : true/.test(core) &&
    /id="libDwAllOn"/.test(src) && /XZ\.drawerAllOn\(st\.scope, dCid\(st\.scope\)\)/.test(src));
  ok('drawerMoveCardRef 同本判断（sameBook / scope）',
    /XZ\.drawerMoveCardRef = function[\s\S]{0,900}sameBook = scopeT === scope/.test(core));
  ok('view-cards 有 drawerSel / dwCardOk / dwCount / dwGroupOk',
    /function drawerSel\(/.test(src) && /function dwCardOk\(/.test(src) &&
    /function dwCount\(/.test(src) && /function dwGroupOk\(/.test(src));
  ok('view-cards 比例面板带 .bp-blocked 与 data-bp-all',
    /bp-blocked/.test(src) && /data-bp-all=/.test(src) && /bk\.textContent|切回「全部」/.test(src));
  ok('view-cards 抽屉条警告 #libDwWarn / #libDwWarnAll 接线',
    /id="libDwWarn"/.test(src) && /id="libDwWarnAll"/.test(src) && /drawerUseAll\(st\.scope/.test(src));
  ok('view-cards 组详情 #libDwOnly / #lgDwAll 接线',
    /id="libDwOnly"/.test(src) && /id="lgDwAll"/.test(src) && /lg\.dwAll = !lg\.dwAll/.test(src));
  ok('CSS v533 有 .lib-dwwarn / .lib-dwonly / .bp-blocked',
    /v533/.test(css) && /\.lib-dwwarn\{/.test(css) && /\.lib-dwonly\{/.test(css) && /\.bp-blocked\{/.test(css));
  ok('优化：core 有 drawerJoinCards，view-cards 的新增路径共用 addCardsJoin',
    /XZ\.drawerJoinCards = function/.test(core) && /function addCardsJoin\(/.test(src) &&
    /var n = addCardsJoin\(g, \[t\]\)/.test(src) && /addCardsJoin\(g, refs\)/.test(src) &&
    /addCardsJoin\(g, r\.keep\)/.test(src));
  ok('优化：搜索点进被抽屉藏住的卡会给整组摊开（st.focus + dwCardOk）',
    /st\.focus != null && dwPart && !lg\.dwAll/.test(src) && /!dwCardOk\(dselG, g, fCard\)\) lg\.dwAll = true/.test(src));
  ok('优化：比例行被抽屉挡住的小标记 .lb-warn 与 .is-blocked',
    /lb-warn/.test(src) && /is-blocked/.test(src) && /\.lib-pctbtn \.lb-warn\{/.test(css) && /\.lb-v\.is-blocked\{/.test(css));

  /* ---- 起档与浏览器 ---- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8862/.test(t.url || '')) ||
      (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && (d.text || (d.exception && d.exception.description))) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash, tok) => {
      tok = tok || (String(Date.now()) + Math.random().toString(36).slice(2));
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`).catch(() => false);
        if (ready) { await sleep(400); return tok; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const sweep = async () => {
      await ev(`(function(){
        var b = document.getElementById('boot'); if (b) b.remove();
        var hs = document.querySelectorAll('.hello, .hello-ov, .hello-note');
        for (var i = 0; i < hs.length; i++) hs[i].remove();
        var c = document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var cancel = c.querySelector('[data-r="0"]');
          if (cancel) cancel.click(); else c.remove();
        }
        return 1;
      })()`);
    };
    const goCards = async () => {
      await ev(`XZ.go('cards'); 1`);
      for (let i = 0; i < 60; i++) {
        if (await ev(`!!document.querySelector('.view.lib .lib-blist') && document.querySelectorAll('.lib-head .lib-tab').length === 3`).catch(() => false)) { await sleep(350); return; }
        await sleep(120);
      }
      throw new Error('字卡库未就绪');
    };
    const clickSel = (sel) => ev(`(function(){ var b=document.querySelector(${JSON.stringify(sel)}); if(!b) return 'missing'; b.click(); return 'ok'; })()`);

    /* 干净起档：一位联系人、大众 4 张、公用 4 张 */
    await nav();
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '小猫咪', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.groups = []; raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {}; raw.libDrawers = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return 1;
    })()`);
    await nav();
    await sweep();
    const gids = await ev(`(function(){
      var a = XZ.newGroup({ name: '大众组', category: '主字卡', scope: 'mass' });
      XZ.addCards(a.id, ['M1','M2','M3','M4']);
      var b = XZ.newGroup({ name: '公用组', category: '主字卡', scope: 'public' });
      XZ.addCards(b.id, ['P1','P2','P3','P4']);
      XZ.flush();
      return JSON.stringify({ m: a.id, p: b.id });
    })()`).then(JSON.parse);

    /* ---- B. 公用书被空抽屉挡住 ---- */
    console.log('\n=== B. 公用书被空抽屉挡住：比例仍可调 · 有原因与切回全部 ===');
    await ev(`(function(){
      var d = XZ.drawerNew('public', '空屉');
      XZ.drawerSetMode('public', 'switch');
      XZ.drawerActivate('public', d.id);
      XZ.flush(); return d.id;
    })()`);
    ok('bookLive：公用仍 true（书里有卡，不被抽屉说成没卡）',
      await ev(`(function(){ var h = XZ.bookLive('c0'); return h.mass === true && h.public === true && h.own === false; })()`));
    ok('bookLiveNow：公用此刻 false；bookDiag 标 blocked 且点名空屉',
      await ev(`(function(){
        var now = XZ.bookLiveNow('c0');
        var d = XZ.bookDiag('c0');
        return now.mass === true && now.public === false &&
          d.public.live === true && d.public.now === false && d.public.blocked === true &&
          d.public.drawerNames.length === 1 && d.public.drawerNames[0] === '空屉' &&
          d.public.liveCards === 4 && d.public.drawerCards === 4;
      })()`));
    await goCards();
    await sweep();
    ok('比例行仍报两本（大众 51% · 公用 49%），data-blocked 标 public 且公用带 ! 小标记',
      await ev(`(function(){
        var b = document.querySelector('.lib-pctbtn');
        if (!b) return false;
        var t = b.textContent.replace(/\\s/g,'');
        return t.indexOf('大众51%') >= 0 && t.indexOf('公用49%') >= 0 &&
          b.dataset.live === 'mass,public' && b.dataset.blocked === 'public' &&
          !!b.querySelector('.lb-v.is-blocked .lb-warn') &&
          b.querySelector('.lb-v.is-blocked').getAttribute('title').indexOf('抽屉没装') >= 0;
      })()`));
    await ev(`document.querySelector('.lib-pctbtn').click()`);
    await sleep(350);
    ok('面板两条滑杆且都可调（不再只剩 1 条只读）',
      await ev(`(function(){
        var rows = document.querySelectorAll('.bp-row input[type=range]');
        return rows.length === 2 && !rows[0].disabled && !rows[1].disabled &&
          !!document.querySelector('#bpR-mass') && !!document.querySelector('#bpR-public');
      })()`));
    ok('面板提示：公用有 4 张可抽但当前抽屉「空屉」没装、TA 抽不到，带切回全部钮',
      await ev(`(function(){
        var b = document.querySelector('.bp-blocked');
        return !!b && b.dataset.blockedBook === 'public' &&
          b.textContent.indexOf('公用字卡有 4 张可抽的卡') >= 0 &&
          b.textContent.indexOf('空屉') >= 0 && b.textContent.indexOf('TA 现在抽不到') >= 0 &&
          !!b.querySelector('[data-bp-all="public"]') &&
          b.querySelector('[data-bp-all="public"]').textContent.indexOf('切回「全部」') >= 0;
      })()`));
    /* 320 窄屏：比例面板的抽屉提示条不横溢、按钮在屏内 */
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 920, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    ok('320 宽：.bp-blocked 提示条与切回按钮不横溢、整页不横溢',
      await ev(`(function(){
        var b = document.querySelector('.bp-blocked');
        if (!b) return false;
        var r = b.getBoundingClientRect();
        var btn = b.querySelector('[data-bp-all]');
        var br = btn ? btn.getBoundingClientRect() : null;
        return r.left >= 0 && r.right <= 321 && br && br.right <= 321 &&
          document.documentElement.scrollWidth <= 321;
      })()`));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
    /* 两条滑杆真能调：公用拉到 60 → 大众 40 */
    await ev(`(function(){
      var i = document.querySelector('#bpR-public'); i.value = 60;
      i.dispatchEvent(new Event('input', { bubbles: true })); return 1;
    })()`);
    await sleep(200);
    ok('两条滑杆能调：公用 60 → 大众 40 落账',
      await ev(`(function(){ var v = XZ.bookPct('c0'); return v.mass === 40 && v.public === 60 && v.own === 0; })()`));
    /* 点切回全部：抽屉回 all、提示消失、比例保持 40/60 */
    ok('点「切回全部」', (await clickSel('.bp-blocked [data-bp-all="public"]')) === 'ok');
    await sleep(250);
    ok('切回后：公用抽屉 active=all、blocked 消失、bookLiveNow.public true、比例不动',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var sh = XZ.bookPctShown('c0');
        var v = XZ.bookPct('c0');
        return cfg.active === 'all' && !document.querySelector('.bp-blocked') &&
          sh.blocked.public === false && XZ.bookLiveNow('c0').public === true &&
          v.mass === 40 && v.public === 60 &&
          !!document.querySelector('#bpR-public') && +document.querySelector('#bpR-public').value === 60;
      })()`));
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);

    /* ---- C. 抽屉条警告：当前抽屉里没有 TA 能抽的卡 ---- */
    console.log('\n=== C. 抽屉条警告 + 一键切回全部 ===');
    await ev(`(function(){
      var cfg = XZ.drawerCfg('public');
      var empty = cfg.list.filter(function(d){ return !d.all && d.name === '空屉'; })[0];
      XZ.drawerActivate('public', empty.id);
      XZ.flush(); return 1;
    })()`);
    await ev(`document.querySelector('.lib-head .lib-tab[data-s="public"]').click(); 1`);
    await sleep(400);
    ok('公用书当前抽屉空且整本有 4 张 → 抽屉条出现 #libDwWarn 警告与张数',
      await ev(`(function(){
        var w = document.querySelector('#libDwWarn');
        return !!w && w.textContent.indexOf('当前抽屉里没有 TA 能抽的卡') >= 0 &&
          w.textContent.indexOf('整本有 4 张') >= 0 &&
          !!document.querySelector('#libDwWarnAll');
      })()`));
    ok('点 #libDwWarnAll 切回全部', (await clickSel('#libDwWarnAll')) === 'ok');
    await sleep(300);
    ok('警告消失、抽屉回 all、列表能看见公用组',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var names = [].map.call(document.querySelectorAll('.lib-blist .lib-row .nm'), function(e){ return e.textContent.replace(/\\s/g,''); });
        return !document.querySelector('#libDwWarn') && cfg.active === 'all' &&
          names.indexOf('公用组') >= 0;
      })()`));

    /* ---- D. 单卡抽屉真隔离 ---- */
    console.log('\n=== D. 单卡抽屉真隔离（4 张挑 1 张）：列表/计数/组详情/搜索 ===');
    const dwId = await ev(`(function(){
      var d = XZ.drawerNew('mass', '一卡屉');
      XZ.drawerSet('mass', d.id, { cards: [{ g: ${JSON.stringify(gids.m)}, t: 'M2' }] });
      XZ.drawerSetMode('mass', 'switch');
      XZ.drawerActivate('mass', d.id);
      XZ.flush(); return d.id;
    })()`);
    await ev(`document.querySelector('.lib-head .lib-tab[data-s="mass"]').click(); 1`);
    await sleep(400);
    ok('列表行只算抽屉里的：计数「1 / 4 张」，预览只露 M2（不露 M1）',
      await ev(`(function(){
        var row = document.querySelector('.lib-blist .lib-brow');
        if (!row) return false;
        var ct = row.querySelector('.ct').textContent.replace(/\\s/g,'');
        var pv = row.querySelector('.pv').textContent;
        return ct === '1/4张' && pv.indexOf('M2') >= 0 && pv.indexOf('M1') < 0;
      })()`));
    ok('主字卡分类计数只算抽屉里的 1 张（不再整组 4）',
      await ev(`(function(){
        var b = document.querySelector('#libCats button[data-c="主字卡"] i');
        return !!b && b.textContent === '1';
      })()`));
    await ev(`document.querySelector('.lib-blist .lib-brow').click(); 1`);
    await sleep(500);
    ok('组详情：只露抽屉里的 1 张（M2），stamp 写 1 / 4，有横幅「1 / 4 张」与「看整组」',
      await ev(`(function(){
        var cards = [].map.call(document.querySelectorAll('.lib-cards .lib-card .tx'), function(e){ return e.textContent.trim(); });
        var bar = document.querySelector('#libDwOnly');
        var stamp = document.querySelector('.lib-stamp');
        return cards.length === 1 && cards[0] === 'M2' &&
          !!stamp && stamp.textContent.replace(/\\s/g,'') === '大众组·1/4' &&
          !!bar && bar.textContent.indexOf('1 / 4 张') >= 0 &&
          bar.querySelector('#lgDwAll').textContent === '看整组';
      })()`));
    ok('点「看整组」', (await clickSel('#lgDwAll')) === 'ok');
    await sleep(350);
    ok('看整组：4 张全露，横幅钮改成「只看抽屉里的」',
      await ev(`(function(){
        var cards = [].map.call(document.querySelectorAll('.lib-cards .lib-card .tx'), function(e){ return e.textContent.trim(); });
        var bar = document.querySelector('#libDwOnly');
        return cards.length === 4 && cards.indexOf('M1') >= 0 && cards.indexOf('M4') >= 0 &&
          bar.querySelector('#lgDwAll').textContent === '只看抽屉里的';
      })()`));
    ok('再点回只看抽屉里的', (await clickSel('#lgDwAll')) === 'ok');
    await sleep(300);
    ok('回到 1 张（M2）', await ev(`(function(){
      var cards = [].map.call(document.querySelectorAll('.lib-cards .lib-card .tx'), function(e){ return e.textContent.trim(); });
      return cards.length === 1 && cards[0] === 'M2';
    })()`));
    await ev(`(function(){
      var i = document.querySelector('#lgAdd'); i.value = 'M5';
      document.querySelector('#lgAddBtn').click(); return 1;
    })()`);
    await sleep(400);
    ok('挑单卡下加一句 M5：立即露出来、自动挂进抽屉引用、横幅变 2 / 5 张',
      await ev(`(function(){
        var cards = [].map.call(document.querySelectorAll('.lib-cards .lib-card .tx'), function(e){ return e.textContent.trim(); });
        var g = XZ.groupById(${JSON.stringify(gids.m)});
        var d = XZ.drawerById('mass', ${JSON.stringify(dwId)});
        var bar = document.querySelector('#libDwOnly');
        return cards.length === 2 && cards.indexOf('M2') >= 0 && cards.indexOf('M5') >= 0 &&
          g.cards.length === 5 &&
          (d.cards || []).some(function(x){ return x.g === g.id && x.t === 'M5'; }) &&
          !!bar && bar.textContent.indexOf('2 / 5 张') >= 0;
      })()`));
    await ev(`document.querySelector('#lgBack').click(); 1`);
    await sleep(400);
    /* 抽屉内搜索：搜 M1 应在抽屉内 0 命中并指路；搜 M2 命中 1 张 */
    const typeSearch = async (t) => {
      await ev(`(function(){
        var i = document.querySelector('#libSearchInput');
        if (!i) { var b = document.querySelector('#libSearchBtn') || document.querySelector('.lib-searchbtn'); if (b) b.click(); }
        return 1;
      })()`);
      await sleep(150);
      await ev(`(function(){
        var i = document.querySelector('#libSearchInput');
        i.value = ${JSON.stringify(t)};
        i.dispatchEvent(new Event('input', { bubbles: true }));
        return 1;
      })()`);
      await sleep(350);
    };
    await typeSearch('M1');
    ok('抽屉内搜 M1：默认抽屉内、0 命中、空态写「这只抽屉里没有」并可去整本搜',
      await ev(`(function(){
        var on = document.querySelector('.lib-qscope button.on');
        var empt = document.querySelector('.lib-body .empty');
        return !!on && on.textContent === '抽屉内' && !!empt &&
          empt.textContent.indexOf('这只抽屉里没有') >= 0 &&
          !!document.querySelector('[data-qbook]') &&
          !document.querySelector('.lib-stamp');
      })()`));
    await ev(`document.querySelector('[data-qbook]').click(); 1`);
    await sleep(400);
    ok('去整本搜到 M1（1 张）', await ev(`(function(){
      var st = document.querySelector('.lib-stamp');
      return !!st && st.textContent.indexOf('命中 1 张') >= 0 &&
        !!document.querySelector('.lib-search-row');
    })()`));
    await ev(`document.querySelector('.lib-search-row').click(); 1`);
    await sleep(450);
    ok('点被抽屉藏着的 M1 结果：自动摊开整组（5 张都露，横幅钮变「只看抽屉里的」）',
      await ev(`(function(){
        var cards = [].map.call(document.querySelectorAll('.lib-cards .lib-card .tx'), function(e){ return e.textContent.trim(); });
        var bar = document.querySelector('#libDwOnly');
        return cards.length === 5 && cards.indexOf('M1') >= 0 &&
          !!bar && bar.querySelector('#lgDwAll').textContent === '只看抽屉里的';
      })()`));
    await ev(`document.querySelector('#lgBack').click(); 1`);
    await sleep(400);
    await typeSearch('M2');
    ok('抽屉内搜 M2：命中 1 张', await ev(`(function(){
      var st = document.querySelector('.lib-stamp');
      return !!st && st.textContent.indexOf('命中 1 张') >= 0;
    })()`));
    await ev(`(function(){ var c=document.querySelector('#libSearchClear'); if(c) c.click(); return 1; })()`);
    await sleep(300);

    /* ---- E. 同时模式：纯多选，全部与自定义并存（2026-12-27 二改） ---- */
    console.log('\n=== E. 同时模式：纯多选，全部与自定义并存（同时用所有抽屉＝并集整本） ===');
    ok('手写 raw 同时开全部与一卡屉 → 读回两只都还 on，抽屉筛放行整本（M1~M4）',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        cfg.mode = 'together';
        cfg.list.forEach(function(d){ d.on = (d.all || d.id === ${JSON.stringify(dwId)}); });
        var cfg2 = XZ.drawerCfg('mass');
        var allD = cfg2.list.filter(function(d){ return d.all; })[0];
        var one = cfg2.list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        if (!allD.on || !one.on) return false;
        var f = XZ.drawerFilter('c0');
        var g = XZ.groupById(${JSON.stringify(gids.m)});
        return f(g, 'M1') === true && f(g, 'M2') === true && f(g, 'M3') === true && f(g, 'M4') === true;
      })()`));
    ok('只留一卡屉 on（全部放下）→ 抽屉筛仍只放 M2（抽屉隔离不丢）',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        cfg.list.forEach(function(d){ d.on = (d.id === ${JSON.stringify(dwId)}); });
        XZ.drawerCfg('mass');
        var f = XZ.drawerFilter('c0');
        var g = XZ.groupById(${JSON.stringify(gids.m)});
        return f(g, 'M2') === true && f(g, 'M1') === false && f(g, 'M3') === false;
      })()`));
    ok('首进同时（没 lastTogether）→ 所有抽屉都点亮（全部＋自定义）',
      await ev(`(function(){
        XZ.drawerSetMode('mass', 'switch');
        var cfg = XZ.drawerCfg('mass');
        delete cfg.lastTogether;
        XZ.drawerSetMode('mass', 'together');
        var c2 = XZ.drawerCfg('mass');
        var allD = c2.list.filter(function(d){ return d.all; })[0];
        var one = c2.list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        return allD.on === true && one.on === true;
      })()`));
    ok('同时模式点一只自定义＝纯开关它自己（全选下只关它，其它不动；再点开回来）',
      await ev(`(function(){
        XZ.drawerToggle('mass', ${JSON.stringify(dwId)});
        var c1 = XZ.drawerCfg('mass');
        var allD1 = c1.list.filter(function(d){ return d.all; })[0];
        var one1 = c1.list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        if (allD1.on !== true || one1.on !== false) return false;
        XZ.drawerToggle('mass', ${JSON.stringify(dwId)});
        var c2 = XZ.drawerCfg('mass');
        var one2 = c2.list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        return one2.on === true;
      })()`));
    ok('点「全部」只关它自己：自定义留 on、筛只放 M2；再点「全部」回来＝整本',
      await ev(`(function(){
        XZ.drawerToggle('mass', 'all');
        var c1 = XZ.drawerCfg('mass');
        var all1 = c1.list.filter(function(d){ return d.all; })[0];
        var one1 = c1.list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        var f1 = XZ.drawerFilter('c0');
        var g = XZ.groupById(${JSON.stringify(gids.m)});
        if (all1.on !== false || one1.on !== true) return false;
        if (!(f1(g, 'M2') === true && f1(g, 'M1') === false)) return false;
        XZ.drawerToggle('mass', 'all');
        var c2 = XZ.drawerCfg('mass');
        var all2 = c2.list.filter(function(d){ return d.all; })[0];
        var f2 = XZ.drawerFilter('c0');
        return all2.on === true && f2(g, 'M1') === true && f2(g, 'M2') === true;
      })()`));
    ok('drawerAllOn 全选：全部抽屉一起点亮',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        cfg.list.forEach(function(d){ d.on = d.id === ${JSON.stringify(dwId)}; });
        XZ.drawerAllOn('mass');
        var c2 = XZ.drawerCfg('mass');
        return c2.list.every(function(d){ return d.on === true; });
      })()`));

    /* ---- E2. UI：同时档纯多选 · 全选按钮 · 切回整本（2026-12-27 二改） ---- */
    await goCards();
    await ev(`document.querySelector('.lib-head .lib-tab[data-s="mass"]').click(); 1`);
    await sleep(400);
    await ev(`(function(){
      var d = XZ.drawerNew('mass', '二卡屉');
      XZ.drawerSet('mass', d.id, { cards: [{ g: ${JSON.stringify(gids.m)}, t: 'M3' }] });
      var cfg = XZ.drawerCfg('mass');
      cfg.mode = 'switch'; delete cfg.lastTogether;
      cfg.active = ${JSON.stringify(dwId)};
      cfg.list.forEach(function(x){ x.on = x.id === ${JSON.stringify(dwId)}; });
      XZ.flush(); return 1;
    })()`);
    await ev(`document.querySelector('#libDwMode [data-m="together"]').click(); 1`);
    await sleep(450);
    {
      const e2a = JSON.parse(await ev(`(function(){
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        var cfg = XZ.drawerCfg('mass');
        return JSON.stringify({
          n:chips.length,
          classes:chips.map(function(b){return b.dataset.dw+':'+b.className;}),
          onOnes:chips.filter(function(b){return b.classList.contains('on');}).map(function(b){return b.dataset.dw;}),
          cfgMode:cfg.mode, cfgActive:cfg.active, on:cfg.list.map(function(d){return d.id+':'+d.on;}),
          allOn:!!document.querySelector('#libDwAllOn'),
          ct:(document.querySelector('.lib-blist .lib-brow .ct')||{}).textContent||'',
          hd:(document.querySelector('.lib-dw-sum')||{}).textContent||''
        });
      })()`));
      ok('UI 切到同时档：三只都算同时在用（.use），当前页签仍是刚才那只（只亮它），出现「全选」钮，列表只看当前抽屉',
        e2a.n === 3 && e2a.classes.every(function(c){ return c.split(' ').indexOf('use') >= 0; }) && e2a.onOnes.length === 1 && e2a.onOnes[0] === dwId &&
        e2a.allOn && e2a.ct.replace(/\s/g,'') === '2/5张' && e2a.hd.indexOf('同时用') >= 0, JSON.stringify(e2a));
    }
    ok('UI 同时档里点另一只自定义芯片＝切到它，绝不关掉任何抽屉', await ev(`(function(){
      var b=document.querySelector('#libDwList .lib-dw[data-dw="'+Array.prototype.slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]')).filter(function(x){return x.dataset.dw!=='all' && x.dataset.dw!==${JSON.stringify('dwId')} && x.dataset.dw!==${JSON.stringify(dwId)};})[0].dataset.dw+'"]');
      if(!b) return false; b.click(); return true;
    })()`).catch(() => false));
    await sleep(450);
    ok('切过去后：三只仍全在同时用（没被关），当前页签换成新那只，列表变成那只的内容（M3 / 5）',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        var allUse = chips.length === 3 && chips.every(function(b){ return b.classList.contains('use'); });
        var onOnes = chips.filter(function(b){ return b.classList.contains('on'); }).map(function(b){ return b.dataset.dw; });
        var ct = document.querySelector('.lib-blist .lib-brow .ct');
        return cfg.list.every(function(d){ return d.on === true; }) &&
          allUse && onOnes.length === 1 && onOnes[0] !== ${JSON.stringify(dwId)} && onOnes[0] !== 'all' &&
          !!ct && ct.textContent.replace(/\\s/g,'') === '1/5张';
      })()`));
    ok('UI 点「全部」芯片：只切当前页签（列表整本 5 张），同时在用的三只一只不少',
      await ev(`(function(){
        var b = document.querySelector('#libDwList .lib-dw[data-dw="all"]');
        if(!b) return false; b.click(); return true;
      })()`));
    await sleep(450);
    ok('切到「全部」后：整本 5 张，三只仍全在 .use 里',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        var allUse = chips.length === 3 && chips.every(function(b){ return b.classList.contains('use'); });
        var allOnTab = document.querySelector('#libDwList .lib-dw[data-dw="all"]').classList.contains('on');
        var ct = document.querySelector('.lib-blist .lib-brow .ct');
        return allUse && allOnTab && cfg.list.every(function(d){ return d.on === true; }) &&
          ct && ct.textContent.replace(/\\s/g,'') === '5张';
      })()`));
    ok('同时模式里要关掉一只：点芯片不会关，走「管理抽屉 → 这只在同时模式里 开着/关着」',
      await ev(`(function(){
        var b=document.querySelector('#libDwList .lib-dw[data-dw="${dwId}"]'); if(!b) return false; b.click(); return true;
      })()`));
    await sleep(450);
    ok('切到一卡屉，打开管理抽屉', await ev(`(function(){ var s=document.querySelector('#libDwSet'); if(!s) return false; s.click(); return true; })()`));
    await sleep(350);
    ok('设置面板有「这只在同时模式里」开着按钮', await ev(`!!document.querySelector('#dwOn') && document.querySelector('#dwOn').textContent === '开着'`));
    ok('点一下「开着」→ 关着（只有这一只关掉，其它仍开着）', await ev(`(function(){
      var b=document.querySelector('#dwOn'); if(!b) return false; b.click(); return true;
    })()`));
    await sleep(350);
    ok('一卡屉 on=false、二卡屉与全部仍 on、按钮文字变「关着」',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        var one = cfg.list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        var others = cfg.list.filter(function(d){ return d.id !== ${JSON.stringify(dwId)}; });
        return one.on === false && others.every(function(d){ return d.on === true; }) &&
          document.querySelector('#dwOn').textContent === '关着';
      })()`));
    await ev(`XZ.closeSheet(); 1`);
    await sleep(350);
    ok('关掉当前页签那只后，当前页签自愈落到还开着的一只（不落在关掉的那只上）',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('mass');
        var cur = cfg.list.filter(function(d){ return d.id === cfg.active; })[0];
        return !!cur && cur.on === true && cfg.active !== ${JSON.stringify(dwId)};
      })()`));
    ok('UI 点「全选」钮', await ev(`(function(){ var b=document.querySelector('#libDwAllOn'); if(!b) return false; b.click(); return true; })()`));
    await sleep(450);
    ok('点全选后：三只芯片全亮 .use、全部 on',
      await ev(`(function(){
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        var allUse = chips.length === 3 && chips.every(function(b){ return b.classList.contains('use'); });
        var cfg = XZ.drawerCfg('mass');
        return allUse && cfg.list.every(function(d){ return d.on === true; });
      })()`));
    ok('复原切换档 + 一卡屉（供 F 段）', await ev(`(function(){
      var cfg = XZ.drawerCfg('mass');
      cfg.mode = 'switch';
      cfg.list.forEach(function(d){ d.on = d.id === ${JSON.stringify(dwId)}; });
      cfg.active = ${JSON.stringify(dwId)};
      XZ.drawerCfg('mass');
      XZ.flush(); return 1;
    })()`));

    /* ---- F. 跨本隔离 ---- */
    console.log('\n=== F. 跨本隔离：单卡引用 / 改书 ===');
    ok('drawerMoveCardRef 跨本（大众组→公用组）：摘掉大众抽屉里的引用，不往公用抽屉塞引用',
      await ev(`(function(){
        var gM = XZ.groupById(${JSON.stringify(gids.m)});
        var gP = XZ.groupById(${JSON.stringify(gids.p)});
        var dMass = XZ.drawerById('mass', ${JSON.stringify(dwId)});
        if (!(dMass.cards || []).some(function(x){ return x.g === gM.id && x.t === 'M2'; })) return false;
        var dPub = XZ.drawerNew('public', '带卡屉');
        XZ.drawerSet('public', dPub.id, { cards: [{ g: gP.id, t: 'P2' }] });
        var moved = XZ.drawerMoveCardRef(gM.id, gP.id, ['M2']);
        var m2 = XZ.drawerById('mass', ${JSON.stringify(dwId)});
        var pp = XZ.drawerById('public', dPub.id);
        return moved === true &&
          !(m2.cards || []).some(function(x){ return x.g === gM.id && x.t === 'M2'; }) &&
          !(m2.cards || []).some(function(x){ return x.g === gP.id; }) &&
          pp.cards.length === 1 && pp.cards[0].g === gP.id && pp.cards[0].t === 'P2';
      })()`));
    ok('setGroup 改书：旧书抽屉摘干净，自动挂进新书当前抽屉',
      await ev(`(function(){
        var dPub = XZ.drawerCfg('public').list.filter(function(d){ return d.name === '带卡屉'; })[0];
        if (!dPub) return false;
        XZ.drawerSetMode('public', 'switch');
        XZ.drawerActivate('public', dPub.id);
        XZ.setGroup(${JSON.stringify(gids.m)}, { scope: 'public' });
        var m2 = XZ.drawerCfg('mass').list.filter(function(d){ return d.id === ${JSON.stringify(dwId)}; })[0];
        var gM = XZ.groupById(${JSON.stringify(gids.m)});
        var pp = XZ.drawerById('public', dPub.id);
        return m2.groups.indexOf(gM.id) < 0 &&
          (m2.cards || []).every(function(x){ return x.g !== gM.id; }) &&
          pp.groups.indexOf(gM.id) >= 0;
      })()`));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
