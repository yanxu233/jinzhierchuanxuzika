/* ===========================================================
   _smoke_lib_three_tier.cjs — 字卡库「聊天字卡」页三层化（v552，2026-12-27）
   用户：「字卡库的ui太丑，不方便使用」。
   改法（照参考稿 v2「页签 → 筛选 → 列表」三层；旧 CSS 段不动，末尾 v552 覆盖）：
     固定页头 = 用途页签＋三本书单行分段条＋七类文字页签（细下划线，随时可切）；
     滚动区 = TA 取卡一行 → 专属一行（这一位＋从哪儿取卡）→ 抽屉带一行（有自建抽屉才出
     第二行工具：切换／同时、全选、管理抽屉、现在用「…」）→ 分组纸面（第一行是「＋ 新建分组」）；
     说明条撤掉（内容在底部使用说明）；排序与跨组查重收进 ⋯；组详情标题回衬线、搜索／操作钮收紧凑。
   量这些：
     A. 静态：v552 段在位、#libCats 在页头模板、#libBookPct 进滚动区、说明条/抽屉长提示/列表排序行
        撤干净、「＋ 新建分组」在纸面第一行、⋯ 菜单有排序与查重、paintCats/搜索态隐藏、英译词条。
     B. 首屏（430×920，公用书·只有「全部」）：固定页头 ≤136、首组顶 ≤340（旧 484）；
        书签单行不截字、分类是文字页签（未选无底无边无模糊、选中下划线）；
        抽屉带 ≤64（无工具行、无提示段）、芯片/新建 ≥44；纸面在；「＋ 新建分组」是纸面第一行、
        首屏可见、点开新建面板；玻璃材质保留（列表面/书签轨道模糊，抽屉带无面）。
     C. 多抽屉：两只自建抽屉 → 第二行工具出现（切换/同时、管理抽屉、现在用「全部」），
        抽屉带 ≤112、芯片 ≥44、首组顶 ≤400、点「管理抽屉」开面板。
     D. ⋯ 菜单：列表排序 → 三选一面板 → 选「名称」→ 回列表按名称重排、落本机；跨组查重开面板。
     E. 搜索态：分类页签收起不占位；清空后七枚回来。
     F. 专属书：这一位与从哪儿取卡并成一行（标签「从哪儿取卡」）、首组顶 ≤400、开关仍可切。
     G. 窄屏 320／360：整页不横溢、分类七枚不截字、书签不截字。
     H. 夜间：抽屉带仍无面、列表面仍有底、分类页签无底。
     I. 组详情：标题衬线 600、组内搜索 36px、操作钮 30px、页头收起。
     J. 全程零控制台异常。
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
const PORT_HTTP = 8877;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libtier-' + Date.now());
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
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const le = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  console.log('\n=== A. 静态 ===');
  ok('CSS v552 段在位：分类文字页签 / 抽屉带去面 / 列表纸面 / 组详情衬线',
    /v552 · 字卡库「聊天字卡」页三层化/.test(css) &&
    /\.view\.lib \.lib-head \.lib-cats\{/.test(css) &&
    /\.view\.lib \.lib-dwbar\{margin:10px 0 0;padding:0;border:0;border-radius:0;background:none;box-shadow:none\}/.test(css) &&
    /\.view\.lib \.lib-body \.lib-blist\{[\s\S]{0,260}background:var\(--paper\);border:1px solid var\(--edge-hair\)/.test(css) &&
    /\.view\.lib \.lib-body--group \.lib-name\{font-family:var\(--f-serif\)/.test(css));
  ok('页头模板：#libCats 在 .lib-head 里（书签下面）',
    /'<div class="lib-tabs" id="libTabs"><\/div>' \+[\s\S]{0,400}'<div class="lib-cats" id="libCats"/.test(src));
  ok('滚动区：#libBookPct 改在 paintList 里画、paintPct 现查现写',
    /'<div class="lib-bookpct" id="libBookPct"><\/div>' \+/.test(src) &&
    /var el = bodyEl\.querySelector\('#libBookPct'\)/.test(src));
  ok('说明条撤干净：源码无 libNoteHtml / wireLibNote / xz-lib-cardnote-off',
    !/libNoteHtml|wireLibNote|lib-cardnote-off/.test(src));
  const li0 = src.indexOf("'<div class=\"lib-bookpct\" id=\"libBookPct\"></div>' +");
  const listBlock = li0 >= 0 ? src.slice(li0, src.indexOf('paintPct();', li0)) : '';
  ok('列表模板里没有抽屉长提示／列表排序行／说明条',
    !!listBlock && !/class="lib-dwhint"/.test(src) && !/lib-sortrow/.test(listBlock) && !/libNote/.test(listBlock) && !/data-lsort/.test(listBlock));
  ok('「＋ 新建分组」是纸面第一行（#libNew 在 .lib-blist 里）',
    /'<div class="lib-blist lib-list' \+ \(shown\.length \? '' : ' is-empty'\) \+ '">' \+[\s\S]{0,160}id="libNew"/.test(src));
  ok('⋯ 菜单有列表排序与跨组查重（openSortPick / data-a="sort" / data-a="dup"）',
    /function openSortPick\(/.test(src) && /data-a="sort"/.test(src) && /data-a="dup"/.test(src) &&
    /libSort = b\.dataset\.lsort/.test(src) && /openCrossDup\(\);/.test(src));
  ok('分类页签画在页头：paintCats 吃当前抽屉、搜索态藏起来',
    /function paintCats\(/.test(src) && /catsEl\.hidden = !!st\.q/.test(src) && /paintCats\(\);/.test(src));
  ok('专属书一行：.lib-ownrow 包住这一位与从哪儿取卡，标签去人名前缀',
    /'<div class="lib-ownrow">' \+ whoChipsHTML\(who\)/.test(src) && /<span class="k">从哪儿取卡<\/span>/.test(src));
  ok('英译补齐：列表排序／从哪儿取卡／现在用「…」正则／使用说明整串',
    /'列表排序':/.test(le) && /'从哪儿取卡':/.test(le) &&
    /\/\^现在用「\(\.\+\)」\$\/, 'Using “\$1”'/.test(le) &&
    /列表排序（默认／名称／张数）与「跨组查重」在右上角 ⋯/.test(le));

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
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0) ||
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });

    const nav = async (hash) => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const waitFor = async (expr) => {
      for (let i = 0; i < 80; i++) {
        const v = await ev(expr).catch(() => false);
        if (v) return true;
        await sleep(150);
      }
      return false;
    };
    const sweep = async () => {
      await ev(`(function(){
        var b=document.getElementById('boot'); if (b) b.remove();
        var o=document.querySelector('.hello-ok')||document.querySelector('.hello-x'); if (o) o.click();
        var h=document.querySelector('.hello'); if (h) h.remove();
        var c=document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var x=c.querySelector('[data-r="0"]'); if (x) x.click(); else c.remove();
        }
        document.querySelectorAll('.fg-stack .fg').forEach(function(f){ f.remove(); });
        return 1;
      })()`);
    };
    const remount = async () => {
      await ev(`location.hash='#/home'; 1`);
      await sleep(450);
      await ev(`location.hash='#/cards'; 1`);
      await waitFor(`!!document.querySelector('#libDwBar') && !!document.querySelector('.lib-blist')`);
      await sleep(350);
      await sweep();
      /* 流畅模式（xz-flow，默认开）会把 backdrop-filter 摘掉；本支量玻璃材质口径，先关掉它。 */
      await ev(`(function(){if (XZ.flowSet) XZ.flowSet(false); return 1;})()`);
      await sleep(200);
    };

    await nav('#/home');
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }, { id: 'c1', name: '阿澈', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav('#/home');
    await sweep();
    const ID = JSON.parse(await ev(`(function(){
      XZ.switchContact('c0');
      function g(n, cards, scope, cid){ var x = XZ.newGroup({ name: n, category: '主字卡', scope: scope, contactId: cid }); x.cards = cards.slice(); return x; }
      var p1 = g('banana 晚安话', ['晚安', '睡吧'], 'public');
      var p2 = g('apple 早安', ['早'], 'public');
      var p3 = g('cherry 吃饭了吗', ['吃了吗', '吃过了', '还没'], 'public');
      var o1 = g('宝宝专属', ['宝宝一句'], 'own', 'c0');
      var m1 = g('大众组', ['大众一句'], 'mass');
      XZ.touch(); XZ.flush();
      return JSON.stringify({ p1: p1.id, p2: p2.id, p3: p3.id });
    })()`));

    await ev(`location.hash = '#/cards'; 1`);
    await waitFor(`!!document.querySelector('#libDwBar') && !!document.querySelector('.lib-blist')`);
    await sleep(400);
    await sweep();

    /* ---- B. 首屏（公用书 · 只有「全部」） ---- */
    console.log('\n=== B. 首屏：三层版（公用书 · 只有「全部」） ===');
    const b = JSON.parse(await ev(`(function(){
      var cs = function(e,p){ return getComputedStyle(e, p||null); };
      var head = document.querySelector('.lib-head');
      var hr = head.getBoundingClientRect();
      var first = document.querySelector('.lib-brow');
      var fr = first.getBoundingClientRect();
      var tab = document.querySelector('#libTabs .lib-tab');
      var bt = tab.querySelector('.bt'), bc = tab.querySelector('.bc');
      var cats = document.querySelector('#libCats');
      var catOff = cats.querySelector('button:not(.on)');
      var catOn = cats.querySelector('button.on');
      var dw = document.querySelector('#libDwBar');
      var dwr = dw.getBoundingClientRect();
      var nb = document.querySelector('#libNew');
      var nbr = nb.getBoundingClientRect();
      var bl = document.querySelector('.lib-blist');
      return JSON.stringify({
        headIn: !!head.querySelector('#libCats'),
        headH: Math.round(hr.height),
        firstTop: Math.round(fr.top), vh: innerHeight,
        tabH: Math.round(tab.getBoundingClientRect().height),
        tabClip: tab.scrollHeight > tab.clientHeight + 1,
        btT: Math.round(bt.getBoundingClientRect().top), bcT: Math.round(bc.getBoundingClientRect().top),
        bcTxt: bc.textContent, bcDisp: cs(bc).display,
        catN: cats.querySelectorAll('button').length,
        catOffBg: cs(catOff).backgroundColor, catOffBorder: cs(catOff).borderTopWidth,
        catOffBf: cs(catOff).backdropFilter || cs(catOff).webkitBackdropFilter || '',
        catOnAfter: cs(catOn, '::after').backgroundColor,
        dwH: Math.round(dwr.height), tools: !!document.querySelector('.lib-dwtools'),
        modeBtn: !!document.querySelector('#libDwMode'), setBtn: !!document.querySelector('#libDwSet'),
        hint: !!document.querySelector('.lib-dwhint'),
        chipH: Math.round(document.querySelector('#libDwList .lib-dw').getBoundingClientRect().height),
        addH: Math.round(document.querySelector('#libDwNew').getBoundingClientRect().height),
        noteEl: !!document.querySelector('.lib-note'),
        sortRow: !!document.querySelector('.lib-body .lib-sortrow'),
        newInSheet: !!bl.querySelector('#libNew'), newTop: Math.round(nbr.top), newTxt: nb.textContent.trim(),
        sheetBg: cs(bl).backgroundColor
      });
    })()`));
    ok('固定页头含分类页签，页头 ≤136px', b.headIn === true && b.headH > 60 && b.headH <= 136, JSON.stringify({ headH: b.headH, headIn: b.headIn }));
    ok('首组顶 ≤340px（旧 484px），首屏直接看见分组', b.firstTop > 0 && b.firstTop <= 340, JSON.stringify({ firstTop: b.firstTop, vh: b.vh }));
    ok('三本书签单行（高 ≤40、.bt/.bc 同一行、不截字、「N 张」）',
      b.tabH > 26 && b.tabH <= 40 && b.tabClip === false && Math.abs(b.btT - b.bcT) <= 8 && /^\d+ 张$/.test(b.bcTxt.trim()) && b.bcDisp !== 'none',
      JSON.stringify({ tabH: b.tabH, clip: b.tabClip, btT: b.btT, bcT: b.bcT, bc: b.bcTxt }));
    ok('分类页签是文字页签：未选无底无边无模糊、选中带下划线（7 枚）',
      b.catN === 7 && b.catOffBg === 'rgba(0, 0, 0, 0)' && b.catOffBorder === '0px' && !/blur/.test(b.catOffBf) &&
      b.catOnAfter !== 'rgba(0, 0, 0, 0)' && b.catOnAfter !== 'transparent', JSON.stringify(b));
    ok('只有「全部」时抽屉带一行 ≤64：无工具行、无提示段，芯片/新建 ≥44',
      b.dwH > 36 && b.dwH <= 64 && b.tools === false && b.modeBtn === false && b.setBtn === false &&
      b.hint === false && b.chipH >= 44 && b.addH >= 44, JSON.stringify({ dwH: b.dwH, tools: b.tools, chipH: b.chipH, addH: b.addH }));
    ok('说明条与列表排序行都已撤掉', b.noteEl === false && b.sortRow === false);
    ok('「＋ 新建分组」是纸面第一行、首屏可见、纸面带底',
      b.newInSheet === true && b.newTop > 0 && b.newTop < b.vh * 0.45 && /新建分组/.test(b.newTxt) &&
      b.sheetBg !== 'rgba(0, 0, 0, 0)' && b.sheetBg !== 'transparent', JSON.stringify({ newTop: b.newTop, newTxt: b.newTxt, bg: b.sheetBg }));

    const glass = JSON.parse(await ev(`(function(){
      var cs = function(e){ return getComputedStyle(e); };
      var bl = document.querySelector('.lib-blist'), dw = document.querySelector('#libDwBar');
      return JSON.stringify({ glass: document.documentElement.getAttribute('data-glass'),
        blBf: cs(bl).backdropFilter || cs(bl).webkitBackdropFilter || '',
        dwBg: cs(dw).backgroundColor, dwBf: cs(dw).backdropFilter || cs(dw).webkitBackdropFilter || '',
        tabsBf: cs(document.querySelector('#libTabs')).backdropFilter || cs(document.querySelector('#libTabs')).webkitBackdropFilter || '' });
    })()`));
    ok('玻璃材质保留：列表面与书签轨道仍模糊；抽屉带不再是浮空玻璃面',
      glass.glass === '1' && /blur/.test(glass.blBf) && /blur/.test(glass.tabsBf) &&
      (glass.dwBg === 'rgba(0, 0, 0, 0)' || glass.dwBg === 'transparent') && !/blur/.test(glass.dwBf), JSON.stringify(glass));

    await ev(`document.querySelector('#libNew').click(); 1`);
    await sleep(350);
    const newSheetT = await ev(`(document.querySelector('.sheet-hd b, .sheet-hd')||{}).textContent||''`);
    ok('点列表第一行「＋ 新建分组」开新建面板', /新建分组/.test(newSheetT), newSheetT);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);

    /* ---- C. 多抽屉 ---- */
    console.log('\n=== C. 多抽屉：第二行工具才出现 ===');
    const D = JSON.parse(await ev(`(function(){
      var d1 = XZ.drawerNew('public', '睡前');
      XZ.drawerSet('public', d1.id, { groups: [${JSON.stringify(ID.p1)}] });
      var d2 = XZ.drawerNew('public', '早安屉');
      XZ.drawerSet('public', d2.id, { groups: [${JSON.stringify(ID.p2)}] });
      XZ.drawerSetMode('public', 'switch');
      XZ.drawerActivate('public', 'all');
      XZ.touch(); XZ.flush();
      return JSON.stringify({ d1: d1.id, d2: d2.id });
    })()`));
    await remount();
    const c = JSON.parse(await ev(`(function(){
      var dw = document.querySelector('#libDwBar'); var r = dw.getBoundingClientRect();
      var chips = [].slice.call(dw.querySelectorAll('#libDwList .lib-dw[data-dw]'));
      var sum = document.querySelector('.lib-dw-sum');
      var fr = document.querySelector('.lib-brow');
      return JSON.stringify({ h: Math.round(r.height), n: chips.length,
        chipH: chips.map(function(b){ return Math.round(b.getBoundingClientRect().height); }),
        tools: !!document.querySelector('.lib-dwtools'), mode: !!document.querySelector('#libDwMode'),
        set: !!document.querySelector('#libDwSet'), sum: sum ? sum.textContent : '',
        firstTop: fr ? Math.round(fr.getBoundingClientRect().top) : -1 });
    })()`));
    ok('多抽屉：抽屉带一行芯片＋一行工具（切换/同时、管理抽屉、现在用「全部」）≤112',
      c.tools && c.mode && c.set && c.n === 3 && /现在用「全部」/.test(c.sum) && c.h > 60 && c.h <= 112, JSON.stringify(c));
    ok('多抽屉：芯片仍 ≥44 好点、首组顶仍 ≤400', c.chipH.every(h => h >= 44) && c.firstTop > 0 && c.firstTop <= 400,
      JSON.stringify({ firstTop: c.firstTop }));
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(350);
    const setOpen = await ev(`!!document.querySelector('.sheet')`);
    ok('点「管理抽屉」照旧开抽屉设置面板', setOpen === true);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);

    /* ---- D. ⋯ 菜单 ---- */
    console.log('\n=== D. ⋯ 菜单：列表排序与跨组查重 ===');
    await ev(`document.querySelector('.lib-bar [data-act="more"]').click(); 1`);
    await sleep(400);
    const moreTxt = await ev(`(document.querySelector('.sheet')||{}).textContent||''`);
    ok('⋯ 菜单里有「列表排序」与「跨组查重」', /列表排序/.test(moreTxt) && /跨组查重/.test(moreTxt), moreTxt.slice(0, 80));
    await ev(`document.querySelector('[data-a="sort"]').click(); 1`);
    await sleep(400);
    const sortOk = await ev(`(function(){
      var t = (document.querySelector('.sheet')||{}).textContent || '';
      return /列表排序/.test(t) && document.querySelectorAll('#libSortPick [data-lsort]').length === 3 &&
        !!document.querySelector('#libSortPick [data-lsort].on');
    })()`);
    ok('点「列表排序」开小面板（三选一、当前选中亮着）', sortOk === true);
    await ev(`(function(){var bs=document.querySelectorAll('#libSortPick [data-lsort]');for(var i=0;i<bs.length;i++){ if(bs[i].dataset.lsort==='name'){ bs[i].click(); return 1; } } return 0;})()`);
    await sleep(500);
    const sorted = JSON.parse(await ev(`(function(){
      var names = [].slice.call(document.querySelectorAll('.lib-blist .lib-brow .nm')).map(function(e){ return e.textContent; });
      var expect = names.slice().sort(function(a,b){ return a.localeCompare(b); });
      return JSON.stringify({ names: names, expect: expect, ls: localStorage.getItem('xz-lib-sort'), sheet: !!document.querySelector('.sheet') });
    })()`));
    ok('选「名称」：面板关掉、落本机、列表按名称重排',
      sorted.ls === 'name' && sorted.sheet === false && sorted.names.length === 3 && JSON.stringify(sorted.names) === JSON.stringify(sorted.expect),
      JSON.stringify(sorted.names));
    await ev(`document.querySelector('.lib-bar [data-act="more"]').click(); 1`);
    await sleep(350);
    await ev(`document.querySelector('[data-a="dup"]').click(); 1`);
    await sleep(450);
    const dupTxt = await ev(`(document.querySelector('.sheet-hd')||{}).textContent||''`);
    ok('点「跨组查重」开查重面板', /查重/.test(dupTxt), dupTxt);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);
    /* 排序改回默认（别影响后面的段） */
    await ev(`document.querySelector('.lib-bar [data-act="more"]').click(); 1`);
    await sleep(350);
    await ev(`document.querySelector('[data-a="sort"]').click(); 1`);
    await sleep(350);
    await ev(`(function(){var bs=document.querySelectorAll('#libSortPick [data-lsort]');for(var i=0;i<bs.length;i++){ if(bs[i].dataset.lsort==='default'){ bs[i].click(); return 1; } } return 0;})()`);
    await sleep(450);

    /* ---- E. 搜索态 ---- */
    console.log('\n=== E. 搜索态：分类页签收起，清词回来 ===');
    await ev(`document.querySelector('.lib-bar [data-act="search"]').click(); 1`);
    await sleep(350);
    await ev(`(function(){var i=document.querySelector('#libSearchInput'); i.value='晚安'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await sleep(500);
    const s1 = JSON.parse(await ev(`(function(){
      var c = document.querySelector('#libCats');
      return JSON.stringify({ hidden: c ? c.hidden : null, disp: c ? getComputedStyle(c).display : '',
        hits: document.querySelectorAll('#libBody .lib-row').length });
    })()`));
    ok('搜索时分类页签收起（不占位），结果照常出', s1.hidden === true && s1.disp === 'none' && s1.hits >= 1, JSON.stringify(s1));
    await ev(`document.querySelector('#libSearchClear').click(); 1`);
    await sleep(450);
    const s2 = JSON.parse(await ev(`(function(){
      var c = document.querySelector('#libCats');
      return JSON.stringify({ hidden: c.hidden, disp: getComputedStyle(c).display, n: c.querySelectorAll('button').length });
    })()`));
    ok('清空搜索后分类页签回来（七枚）', s2.hidden === false && s2.n === 7 && s2.disp !== 'none', JSON.stringify(s2));
    await remount();

    /* ---- F. 专属书 ---- */
    console.log('\n=== F. 专属书：这一位与从哪儿取卡并成一行 ===');
    await ev(`(function(){var bs=document.querySelectorAll('#libTabs button');for(var i=0;i<bs.length;i++){ if(bs[i].dataset.s==='own'){ bs[i].click(); return 1; } } return 0;})()`);
    await sleep(500);
    const f = JSON.parse(await ev(`(function(){
      var who = document.querySelector('.lib-whorow'), src = document.querySelector('.lib-src');
      var own = document.querySelector('.lib-ownrow');
      var wr = who ? who.getBoundingClientRect() : null, sr = src ? src.getBoundingClientRect() : null;
      var fr = document.querySelector('.lib-brow');
      var label = src && src.querySelector('.k') ? src.querySelector('.k').textContent : '';
      return JSON.stringify({ own: !!own, sameRow: !!(wr && sr) && Math.abs(wr.top - sr.top) < 14,
        ownH: own ? Math.round(own.getBoundingClientRect().height) : 0, label: label,
        firstTop: fr ? Math.round(fr.getBoundingClientRect().top) : -1,
        tools: !!document.querySelector('.lib-dwtools') });
    })()`));
    ok('专属书：「这一位」与「从哪儿取卡」并成一行，标签不再复读人名',
      f.own && f.sameRow && f.ownH <= 60 && f.label === '从哪儿取卡', JSON.stringify(f));
    ok('专属书：只有「全部」→ 无工具行；首组顶 ≤400', f.tools === false && f.firstTop > 0 && f.firstTop <= 400,
      JSON.stringify({ firstTop: f.firstTop }));
    const beforeOwn = await ev(`XZ.srcOf('c0').own`);
    await ev(`document.querySelector('.lib-src [data-src="own"]').click(); 1`);
    await sleep(400);
    const afterOwn = await ev(`XZ.srcOf('c0').own`);
    ok('「从哪儿取卡」开关照旧可切', beforeOwn !== afterOwn, beforeOwn + '→' + afterOwn);
    await ev(`document.querySelector('.lib-src [data-src="own"]').click(); 1`);
    await sleep(300);

    /* ---- G. 窄屏 320／360 ---- */
    console.log('\n=== G. 窄屏 320／360：不横溢、页签不截字 ===');
    for (const w of [360, 320]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 740, deviceScaleFactor: 1, mobile: true });
      await sleep(450);
      const r = JSON.parse(await ev(`(function(){
        var v = document.querySelector('.view.lib');
        var cats = document.querySelector('#libCats');
        var cb = [].slice.call(cats.querySelectorAll('button'));
        var cut = cb.filter(function(b){ return b.scrollWidth > b.clientWidth + 1; });
        var tabs = [].slice.call(document.querySelectorAll('#libTabs .lib-tab'));
        var cutT = tabs.filter(function(b){ return b.scrollWidth > b.clientWidth + 1; });
        return JSON.stringify({ over: Math.round(v.scrollWidth - v.clientWidth), n: cb.length,
          cut: cut.map(function(b){ return b.textContent; }), cutT: cutT.map(function(b){ return b.textContent; }) });
      })()`));
      ok(w + ' 宽整页不横向溢出', r.over <= 1, JSON.stringify(r));
      ok(w + ' 宽分类七枚不截字、书签不截字', r.n === 7 && r.cut.length === 0 && r.cutT.length === 0, JSON.stringify(r));
    }
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await sleep(400);

    /* ---- H. 夜间 ---- */
    console.log('\n=== H. 夜间 ===');
    await ev(`document.documentElement.setAttribute('data-theme','night'); 1`);
    await sleep(450);
    const h = JSON.parse(await ev(`(function(){
      var cs = function(e){ return getComputedStyle(e); };
      var dw = document.querySelector('#libDwBar'), bl = document.querySelector('.lib-blist');
      var cat = document.querySelector('#libCats button:not(.on)');
      return JSON.stringify({ dwBg: cs(dw).backgroundColor, dwBi: cs(dw).backgroundImage,
        blBg: cs(bl).backgroundColor, catBg: cs(cat).backgroundColor });
    })()`));
    ok('夜间：抽屉带仍无面，列表面仍有底，分类页签无底',
      (h.dwBg === 'rgba(0, 0, 0, 0)' || h.dwBg === 'transparent') && h.dwBi === 'none' &&
      h.blBg !== 'rgba(0, 0, 0, 0)' && (h.catBg === 'rgba(0, 0, 0, 0)' || h.catBg === 'transparent'), JSON.stringify(h));
    await ev(`document.documentElement.removeAttribute('data-theme'); 1`);
    await sleep(300);

    /* ---- I. 组详情 ---- */
    console.log('\n=== I. 组详情收顺 ===');
    await ev(`(function(){var bs=document.querySelectorAll('#libTabs button');for(var i=0;i<bs.length;i++){ if(bs[i].dataset.s==='public'){ bs[i].click(); return 1; } } return 0;})()`);
    await sleep(500);
    await ev(`(function(){var r=document.querySelector('.lib-brow'); if(r) r.click(); return 1;})()`);
    await waitFor(`!!document.querySelector('.lib-cards')`);
    await sleep(400);
    const g = JSON.parse(await ev(`(function(){
      var cs = function(e){ return getComputedStyle(e); };
      var nm = document.querySelector('.lib-name'), find = document.querySelector('.lib-lgfind .input');
      var act = document.querySelector('.lib-lgacts button');
      return JSON.stringify({ nameFF: cs(nm).fontFamily, nameW: cs(nm).fontWeight,
        findH: Math.round(find.getBoundingClientRect().height), actH: Math.round(act.getBoundingClientRect().height),
        headHidden: !!document.querySelector('.lib-head').hidden, back: !!document.querySelector('#lgBack') });
    })()`));
    ok('组详情：标题回衬线 600、组内搜索 36px、操作钮 30px、页头收起',
      /serif|Songti|SimSun|Noto Serif/i.test(g.nameFF) && Number(g.nameW) >= 600 &&
      g.findH >= 34 && g.findH <= 40 && Math.abs(g.actH - 30) <= 3 && g.headHidden && g.back, JSON.stringify(g));
    await ev(`document.querySelector('#lgBack').click(); 1`);
    await waitFor(`!!document.querySelector('#libDwBar') && !!document.querySelector('.lib-blist')`);
    await sleep(300);

    console.log('\n=== J. 零异常 ===');
    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
