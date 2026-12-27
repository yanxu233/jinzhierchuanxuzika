/* ===========================================================
   _smoke_lib_drawer_visible.cjs — 字卡库抽屉常显 / 列表头部收顺（2026-12-24）
   用户：「字卡库的 UI 还是设计的非常杂乱，不方便使用，也不方便查看不同抽屉，
   因为现在的 UI，用户根本就不知道还有其他抽屉」。
   守：
     A. 源码 / 样式：旧折叠摘要（libDwToggle / libDwDetail / lib-dw-summary）已撤；
        抽屉标题＋只数＋当前用法＋模式＋管理抽屉＋所有芯片＋新建一路常显；CSS v503；
        英译有「管理抽屉 / 抽屉 / ＋ 新建抽屉」。
     B. 公用书：三只抽屉的芯片默认全在 DOM 且可见（无展开动作），标题报「抽屉 3」
        与「现在用「全部」」；「＋ 新建抽屉」点开新建面板；「管理抽屉」点开设置面板；
        点「睡前」芯片后 active 切换、列表只剩那只的组、芯片挂 ✓ 与 on、标题跟着改。
     C. 没自定义抽屉的书（大众）：标题报 1、芯片只有「全部」＋「＋ 新建抽屉」，
        说明写明「现在只有「全部」这一叠」与怎么新建——把抽屉的存在说清。
     D. 专属书：「这一位」与「从哪儿取卡」排在抽屉条前面；「＋ 新建分组」已移到
        列表上方工具条（无需滚到底），按钮在首屏可见。
     E. 320 / 430 宽：抽屉卡不横溢整页，头部按钮（管理抽屉／切换同时）都在卡内；
        零控制台异常。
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
const PORT_HTTP = 8845;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dwvisible-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== A. 源码 / 样式 ===');
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const lang = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  ok('旧折叠摘要已撤（无 libDwToggle / libDwDetail / lib-dw-summary）',
    !/libDwToggle/.test(src) && !/libDwDetail/.test(src) && !/lib-dw-summary/.test(src));
  ok('抽屉条常显结构（三层版 v552：一行芯片＋有自建抽屉时的第二行工具）',
    /lib-dw-hdtxt/.test(src) && /lib-dw-num/.test(src) &&
    /lib-dwmode/.test(src) && /lib-dwtools/.test(src) && /lib-dw-sum/.test(src) &&
    /libDwSet[\s\S]{0,40}管理抽屉/.test(src) &&
    /lib-dwlist/.test(src) && /libDwNew/.test(src) && /＋ 新建抽屉/.test(src));
  ok('CSS v503 有抽屉常显与卡片样式（min-height ≥44 触控）',
    /v503 · 字卡库：抽屉条常显/.test(css) &&
    /\.lib-dwbar\{[^}]*border-radius:14px/.test(css) &&
    /\.lib-dwbar \.lib-dw\{min-height:4[4-9]px/.test(css));
  ok('英译补齐抽屉常显文案',
    /'管理抽屉': 'Manage drawers'/.test(lang) && /'抽屉': 'Drawers'/.test(lang) &&
    /'＋ 新建抽屉': '\+ New drawer'/.test(lang));
  ok('现代透明玻璃 v509/v510：三层玻璃面＋玻璃芯片＋夜/无模糊/关闭兜底',
    /v509 · 字卡库 · 现代透明玻璃视觉收口/.test(css) &&
    /v510 · 字卡库 · 透明玻璃再进一步/.test(css) &&
    /html\[data-glass="1"\] \.view\.lib \.lib-body \.lib-blist/.test(css) &&
    /color-mix\(in srgb, var\(--paper\) max\(0%, calc\(100% - \(100% - var\(--glass-pct, 72%\)\) \* 1\.6\)\)/.test(css) &&
    /html\[data-theme="night"\]\[data-glass="1"\] \.view\.lib \.lib-body \.lib-blist/.test(css) &&
    /@supports not \(\(backdrop-filter: blur\(1px\)\)/.test(css));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0) ||
      (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && (d.text || (d.exception && d.exception.description))) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 80));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    const nav = async (hash) => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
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

    await nav('#/home');
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav('#/home');
    await sweep();
    const ID = JSON.parse(await ev(`(function(){
      var c1 = XZ.addContact({ name: '阿澈' });
      XZ.switchContact('c0');
      function g(n, cards, scope, cid){ var x=XZ.newGroup({name:n, category:'主字卡', scope:scope, contactId:cid}); x.cards=cards.slice(); return x; }
      var p1 = g('晚安话', ['晚安'], 'public');
      var p2 = g('早安', ['早'], 'public');
      var p3 = g('吃饭了吗', ['吃了吗'], 'public');
      var p4 = g('晚安话', ['晚'], 'mass');
      var o0 = g('宝宝专属', ['宝宝一句'], 'own', 'c0');
      var o1 = g('阿澈专属', ['阿澈一句'], 'own', c1);
      var d1 = XZ.drawerNew('public', '睡前');
      XZ.drawerSet('public', d1.id, { groups: [p1.id] });
      var d2 = XZ.drawerNew('public', '早安屉');
      XZ.drawerSet('public', d2.id, { groups: [p2.id] });
      XZ.drawerSetMode('public', 'switch');
      XZ.drawerActivate('public', 'all');
      XZ.touch(); XZ.flush();
      return JSON.stringify({ c1: c1, d1: d1.id, d2: d2.id, p1: p1.id, p2: p2.id });
    })()`));

    await ev(`location.hash = '#/cards'; 1`);
    await waitFor(`!!document.querySelector('#libDwBar')`);
    await sleep(500);
    await sweep();

    console.log('\n=== B. 公用书：抽屉条常显（三层版：一行芯片＋第二行工具） ===');
    const bar0 = JSON.parse(await ev(`(function(){
      var bar=document.querySelector('#libDwBar');
      var chips=[].slice.call(bar.querySelectorAll('#libDwList .lib-dw[data-dw]'));
      var rs=chips.map(function(b){ var r=b.getBoundingClientRect(); return {n:b.querySelector('.n')?b.querySelector('.n').textContent.trim():'', h:Math.round(r.height), w:Math.round(r.width), on:b.classList.contains('on'), ck:!!b.querySelector('.lib-dwck')}; });
      var add=document.querySelector('#libDwNew'); var ar=add?add.getBoundingClientRect():null;
      var set=document.querySelector('#libDwSet');
      return JSON.stringify({
        n:chips.length, chips:rs, add:!!add, addH:ar?Math.round(ar.height):0,
        addTxt:add?add.textContent.trim():'', setTxt:set?set.textContent.trim():'',
        h:Math.round(bar.getBoundingClientRect().height),
        title:(bar.querySelector('.lib-dw-hdtxt b')||{}).textContent||'',
        num:(bar.querySelector('.lib-dw-num')||{}).textContent||'',
        sum:(bar.querySelector('.lib-dw-sum')||{}).textContent||'',
        toggle:!!document.querySelector('#libDwToggle'), detail:!!document.querySelector('#libDwDetail'),
        tools:!!bar.querySelector('.lib-dwtools'), mode:!!document.querySelector('#libDwMode'),
        hint:!!bar.querySelector('.lib-dwhint')
      });
    })()`));
    ok('没有折叠钮；三只抽屉芯片默认就渲染出来（全部／睡前／早安屉）',
      bar0.toggle === false && bar0.detail === false && bar0.n === 3 &&
      bar0.chips.some(c => c.n.indexOf('睡前') >= 0) && bar0.chips.some(c => c.n.indexOf('早安屉') >= 0),
      JSON.stringify(bar0.chips.map(c => c.n)));
    ok('芯片默认可见且好点（高度 ≥44、宽度 >0）',
      bar0.chips.every(c => c.h >= 44 && c.w > 0), JSON.stringify(bar0.chips));
    ok('标题写「抽屉」＋只数 3 ＋第二行工具写「现在用「全部」」',
      bar0.title === '抽屉' && bar0.num === '3' && bar0.tools === true && bar0.mode === true &&
      bar0.sum.indexOf('现在用「全部」') >= 0,
      bar0.title + ' / ' + bar0.num + ' / ' + bar0.sum);
    ok('「＋ 新建抽屉」常显且高度 ≥44', bar0.add && bar0.addH >= 44 && /新建抽屉/.test(bar0.addTxt), bar0.addTxt + ' h=' + bar0.addH);
    ok('「管理抽屉」钮常显', bar0.setTxt === '管理抽屉', bar0.setTxt);
    ok('三层版：抽屉带压成两行（≤112），长段提示 .lib-dwhint 撤掉',
      bar0.h > 60 && bar0.h <= 112 && bar0.hint === false, 'h=' + bar0.h);

    /* 点芯片睡前：active 切换、列表筛成那一只、标题跟着改 */
    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="${ID.d1}"]').click(); 1`);
    await sleep(400);
    const afterChip = JSON.parse(await ev(`(function(){
      var cfg=XZ.drawerCfg('public');
      var on=document.querySelector('#libDwList .lib-dw.on');
      var rows=[].slice.call(document.querySelectorAll('#libBody .lib-brow .nm')).map(function(e){return e.textContent;});
      return JSON.stringify({active:cfg.active, onName:on?(on.querySelector('.n')||{}).textContent.trim():'',
        ck:!!(on&&on.querySelector('.lib-dwck')),
        sum:(document.querySelector('.lib-dw-sum')||{}).textContent||'', rows:rows});
    })()`));
    ok('点「睡前」：active 切到它、芯片挂 on＋✓、标题写「现在用「睡前」」',
      afterChip.active === ID.d1 && afterChip.onName.indexOf('睡前') >= 0 && afterChip.ck &&
      afterChip.sum.indexOf('现在用「睡前」') >= 0, JSON.stringify(afterChip));
    ok('列表只剩睡前装的组（晚安话）', afterChip.rows.length === 1 && afterChip.rows[0] === '晚安话', JSON.stringify(afterChip.rows));

    /* 新建抽屉 / 管理抽屉 两个入口都点得开 */
    await ev(`document.querySelector('#libDwNew').click(); 1`);
    await sleep(300);
    const newTitle = await ev(`(document.querySelector('.sheet-hd b, .sheet-hd')||{}).textContent||''`);
    ok('点「＋ 新建抽屉」开新建面板', /新建抽屉/.test(newTitle), newTitle);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(350);
    const setOpen = await ev(`!!document.querySelector('.sheet')`);
    ok('点「管理抽屉」开抽屉设置面板', setOpen === true);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);

    console.log('\n=== C. 无自定义抽屉的书：说明怎么新建 ===');
    await ev(`(document.querySelector('.lib-tab[data-s="mass"]')||{click:function(){}}).click(); 1`);
    await sleep(450);
    const massBar = JSON.parse(await ev(`(function(){
      var bar=document.querySelector('#libDwBar');
      return JSON.stringify({
        n:bar.querySelectorAll('#libDwList .lib-dw[data-dw]').length,
        num:(bar.querySelector('.lib-dw-num')||{}).textContent||'',
        h:Math.round(bar.getBoundingClientRect().height),
        tools:!!document.querySelector('.lib-dwtools'), mode:!!document.querySelector('#libDwMode'),
        addTxt:(document.querySelector('#libDwNew')||{}).textContent||'',
        hint:!!bar.querySelector('.lib-dwhint')
      });
    })()`));
    ok('大众书只有「全部」1 只，标题报 1',
      massBar.n === 1 && massBar.num === '1', JSON.stringify(massBar));
    ok('只有「全部」时不出工具行（切换/同时/管理抽屉），抽屉带压成一行（≤64）',
      massBar.tools === false && massBar.mode === false && massBar.h <= 64 && massBar.hint === false &&
      /新建抽屉/.test(massBar.addTxt), JSON.stringify(massBar));

    console.log('\n=== D. 专属书：这一位在抽屉上面；新建分组在首屏 ===');
    await ev(`(document.querySelector('.lib-tab[data-s="own"]')||{click:function(){}}).click(); 1`);
    await sleep(450);
    const own = JSON.parse(await ev(`(function(){
      var who=document.querySelector('.lib-whorow'), src=document.querySelector('.lib-src'), bar=document.querySelector('#libDwBar');
      var before=function(a,b){ return !!(a&&b&&(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING)); };
      var nb=document.querySelector('#libNew'); var nr=nb?nb.getBoundingClientRect():null;
      var bl=document.querySelector('.lib-blist'); var br=bl?bl.getBoundingClientRect():null;
      return JSON.stringify({who:!!who, src:!!src, bar:!!bar, whoBefore:before(who,bar), srcBefore:before(src,bar),
        newBeforeList:before(nb, document.querySelector('.lib-brow')),
        inSheet:!!(bl && bl.querySelector('#libNew')),
        newVisible:!!nr && nr.top>=0 && nr.top<window.innerHeight && nr.width>0,
        newTxt:nb?nb.textContent.trim():''});
    })()`));
    ok('专属书：这一位＋从哪儿取卡都排在抽屉条前面',
      own.who && own.src && own.bar && own.whoBefore && own.srcBefore, JSON.stringify(own));
    ok('「＋ 新建分组」是纸面第一行（首组上方、在纸面里）且首屏可见（不用滚到底）',
      own.newBeforeList && own.inSheet && own.newVisible && /新建分组/.test(own.newTxt), JSON.stringify({ vis: own.newVisible, in: own.inSheet, txt: own.newTxt }));

    console.log('\n=== E. 320 窄屏不横溢 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 727, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    await ev(`(function(){var t=document.querySelector('.lib-tab[data-s="public"]'); if(t) t.click(); return 1;})()`);
    await sleep(450);
    const n320 = JSON.parse(await ev(`(function(){
      var app=document.getElementById('app')||document.documentElement;
      var bar=document.querySelector('#libDwBar'); var br=bar.getBoundingClientRect();
      var set=document.querySelector('#libDwSet'); var sr=set?set.getBoundingClientRect():null;
      var mode=document.querySelector('#libDwMode'); var mr=mode?mode.getBoundingClientRect():null;
      var add=document.querySelector('#libDwNew'); var ar=add?add.getBoundingClientRect():null;
      return JSON.stringify({
        over:Math.round((app.scrollWidth||0)-(window.innerWidth||0)),
        barL:Math.round(br.left), barR:Math.round(br.right), vw:window.innerWidth,
        setIn:!!sr && sr.left>=br.left && sr.right<=br.right+1,
        modeIn:!!mr && mr.left>=br.left && mr.right<=br.right+1,
        addH:ar?Math.round(ar.height):0
      });
    })()`));
    ok('320 宽整页不横向溢出', n320.over <= 1, JSON.stringify(n320));
    ok('320 宽抽屉卡在视口内，模式／管理钮都没溢出卡外',
      n320.barL >= 0 && n320.barR <= n320.vw + 1 && n320.setIn && n320.modeIn, JSON.stringify(n320));
    ok('320 宽「＋ 新建抽屉」仍好点（≥44）', n320.addH >= 44, String(n320.addH));

    console.log('\n=== F. 列表头部再收顺：搜索默认收起 · 书册分段 · 列表更早出现 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: true });
    await sleep(300);
    /* 顶部另有一条可关闭的说明条（.lib-note，另一条线的文案）；先点 × 再量列表首屏 */
    await ev(`(function(){var x=document.querySelector('[data-libnote-x]'); if(x) x.click(); return 1;})()`);
    await sleep(200);
    const clean = JSON.parse(await ev(`(function(){
      var s=document.querySelector('#libSearch');
      var bk=document.querySelector('#libBook');
      var tabs=document.querySelector('#libTabs');
      var first=document.querySelector('#libBody .lib-brow');
      var dwbar=document.querySelector('#libDwBar');
      return JSON.stringify({
        searchHidden:!!s && s.hidden,
        bookInDom:!!bk, bookW:bk?Math.round(bk.getBoundingClientRect().width):99,
        tabsH:tabs?Math.round(tabs.getBoundingClientRect().height):0,
        tabsDisplay:getComputedStyle(tabs).display,
        firstTop:first?Math.round(first.getBoundingClientRect().top):9999,
        vh:window.innerHeight, dwH:dwbar?Math.round(dwbar.getBoundingClientRect().height):0,
        headH:Math.round((document.querySelector('.lib-head')||{getBoundingClientRect:function(){return {height:0}}}).getBoundingClientRect().height),
        pctH:Math.round((document.querySelector('.lib-pctbtn')||{getBoundingClientRect:function(){return {height:0}}}).getBoundingClientRect().height),
        catsH:Math.round((document.querySelector('.lib-cats')||{getBoundingClientRect:function(){return {height:0}}}).getBoundingClientRect().height),
        sortH:Math.round((document.querySelector('.lib-sortrow')||{getBoundingClientRect:function(){return {height:0}}}).getBoundingClientRect().height),
        bodyTop:Math.round(document.querySelector('#libBody').getBoundingClientRect().top),
        kids:[].map.call(document.querySelector('#libBody').children,function(k){var r=k.getBoundingClientRect();return (k.className||'').split(' ')[0]+':'+Math.round(r.top)+'+'+Math.round(r.height);})
      });
    })()`));
    ok('搜索条默认收起（搜索词为空时）', clean.searchHidden === true, JSON.stringify(clean));
    ok('书名只在 DOM 留语义（不重复占首屏）', clean.bookInDom && clean.bookW <= 1, String(clean.bookW));
    ok('三本书签收成一条分段条（flex＋高度 ≤50px）', clean.tabsDisplay === 'flex' && clean.tabsH > 30 && clean.tabsH <= 50, String(clean.tabsH));
    /* 这一段是公用书·三只抽屉（多抽屉两行抽屉带），首组顶仍 < 视口 42%、抽屉带 ≤112px */
    ok('首屏能直接看到分组列表（首组顶 < 视口 42%）且抽屉带 ≤112px',
      clean.firstTop > 0 && clean.firstTop < clean.vh * 0.42 && clean.dwH <= 112,
      JSON.stringify(clean));
    await ev(`document.querySelector('.lib-bar [data-act="search"]').click(); 1`);
    await sleep(250);
    const sOpen = await ev(`(function(){ return !document.querySelector('#libSearch').hidden && document.activeElement.id==='libSearchInput'; })()`);
    ok('点顶栏放大镜才摊开搜索条并聚焦', sOpen === true);

    console.log('\n=== G. 现代透明玻璃：三层玻璃面 / 玻璃芯片 / 关闭回实底 ===');
    const glassInfo = JSON.parse(await ev(`(function(){
      function alphaOf(c){
        c=String(c||'').trim();
        if(c.indexOf('rgba(')===0){ var ps=c.slice(5,-1).split(','); return parseFloat(ps[3])||0; }
        if(c.indexOf('rgb(')===0) return 1;
        if(c.indexOf('color(srgb')===0){
          if(c.indexOf('/')>=0) return parseFloat(c.split('/')[1])||0;
          return 1;
        }
        return 0;
      }
      function st(sel){var e=document.querySelector(sel);if(!e)return null;var s=getComputedStyle(e);
        return {bg:s.backgroundColor,a:alphaOf(s.backgroundColor),bi:s.backgroundImage,bf:s.backdropFilter||s.webkitBackdropFilter||'',
          r:parseFloat(s.borderRadius)||0,bc:s.borderTopColor,ba:alphaOf(s.borderTopColor)};}
      var inact=document.querySelector('#libCats button:not(.on)')||document.querySelector('#libCats button');
      var oncat=document.querySelector('#libCats button.on');
      var dw=document.querySelector('#libDwBar .lib-dw:not(.on)');
      return JSON.stringify({
        glass:document.documentElement.getAttribute('data-glass'),
        tabs:st('.lib-head .lib-tabs'), dwbar:st('#libDwBar'), blist:st('.lib-body .lib-blist'),
        cat:st('#libCats button:not(.on)'), catOn:st('#libCats button.on'),
        catAfter:(oncat?getComputedStyle(oncat,'::after').backgroundColor:''),
        sort:st('.lib-sortrow'), newB:st('.lib-blist .lib-new'),
        newInSheet:!!(document.querySelector('.lib-blist')&&document.querySelector('.lib-blist #libNew')),
        dwChip:st('#libDwBar .lib-dw:not(.on)'), dwOn:st('#libDwBar .lib-dw.on'),
        pct:st('.lib-pctbtn')
      });
    })()`));
    ok('默认开着玻璃（data-glass=1）', glassInfo.glass === '1');
    ['tabs','blist'].forEach(k => {
      const g = glassInfo[k];
      ok('玻璃主面 ' + k + '：半透（0.3~0.95）＋模糊＋高光＋大圆角',
        !!g && g.a >= 0.3 && g.a <= 0.95 && /blur/.test(g.bf) && /gradient/.test(g.bi) && g.r >= 16,
        JSON.stringify(g));
    });
    ok('三层版：抽屉带不再是浮空玻璃面（无底、无模糊、无圆角）',
      !!glassInfo.dwbar && glassInfo.dwbar.a <= 0.05 && !/blur/.test(glassInfo.dwbar.bf) && glassInfo.dwbar.r <= 2,
      JSON.stringify(glassInfo.dwbar));
    ok('取卡比例收成玻璃小胶囊（半透＋模糊）',
      !!glassInfo.pct && glassInfo.pct.a >= 0.2 && glassInfo.pct.a <= 0.8 && /blur/.test(glassInfo.pct.bf), JSON.stringify(glassInfo.pct));
    ok('分类页签是文字页签：未选无底无模糊、选中带下划线（不再逐枚玻璃胶囊）',
      !!glassInfo.cat && glassInfo.cat.a <= 0.05 && !/blur/.test(glassInfo.cat.bf) &&
      !!glassInfo.catOn && glassInfo.catOn.a <= 0.05 && glassInfo.catAfter !== 'rgba(0, 0, 0, 0)' && glassInfo.catAfter !== '',
      JSON.stringify([glassInfo.cat, glassInfo.catOn, glassInfo.catAfter]));
    ok('列表页不再有排序行；「＋ 新建分组」是纸面第一行（静默行，不是玻璃片）',
      !glassInfo.sort && glassInfo.newInSheet === true &&
      !!glassInfo.newB && glassInfo.newB.a <= 0.05 && !/blur/.test(glassInfo.newB.bf),
      JSON.stringify([glassInfo.sort, glassInfo.newB, glassInfo.newInSheet]));
    ok('抽屉芯片：未选轻玻璃、选中更实（玻璃上的玻璃）',
      !!glassInfo.dwChip && glassInfo.dwChip.a >= 0.25 && glassInfo.dwChip.a <= 0.75 &&
      !!glassInfo.dwOn && glassInfo.dwOn.a >= 0.75 && glassInfo.dwOn.a <= 0.98,
      JSON.stringify([glassInfo.dwChip, glassInfo.dwOn]));

    /* 进组详情量玻璃纸卡 / 内层不叠模糊 / 添加栏 / 组内搜索 */
    await ev(`(function(){var r=document.querySelector('.lib-brow'); if(r) r.click(); return 1;})()`);
    await waitFor(`!!document.querySelector('.lib-cards')`);
    await sleep(350);
    const gd = JSON.parse(await ev(`(function(){
      function alphaOf(c){
        c=String(c||'').trim();
        if(c.indexOf('rgba(')===0){ var ps=c.slice(5,-1).split(','); return parseFloat(ps[3])||0; }
        if(c.indexOf('rgb(')===0) return 1;
        if(c.indexOf('color(srgb')===0){
          if(c.indexOf('/')>=0) return parseFloat(c.split('/')[1])||0;
          return 1;
        }
        return 0;
      }
      function st(sel){var e=document.querySelector(sel);if(!e)return null;var s=getComputedStyle(e);
        return {a:alphaOf(s.backgroundColor),bf:s.backdropFilter||s.webkitBackdropFilter||'',r:parseFloat(s.borderRadius)||0,bi:s.backgroundImage};}
      return JSON.stringify({cards:st('.lib-cards'), row:st('.lib-cards .lib-card'), add:st('.lib-add'),
        addIn:st('.lib-add .input'), find:st('.lib-lgfind .input')});
    })()`));
    ok('组详情玻璃纸卡：半透＋模糊＋大圆角', !!gd.cards && gd.cards.a >= 0.3 && gd.cards.a <= 0.95 && /blur/.test(gd.cards.bf) && gd.cards.r >= 16, JSON.stringify(gd.cards));
    ok('组内卡片行不再各自叠模糊（透出外层玻璃纸）', !!gd.row && !/blur/.test(gd.row.bf) && gd.row.a <= 0.05, JSON.stringify(gd.row));
    ok('底部添加栏与组内搜索都是玻璃（半透＋模糊）',
      !!gd.add && gd.add.a >= 0.3 && gd.add.a <= 0.95 && /blur/.test(gd.add.bf) &&
      !!gd.find && gd.find.a >= 0.3 && gd.find.a <= 0.95 && /blur/.test(gd.find.bf), JSON.stringify([gd.add, gd.find]));
    await ev(`document.querySelector('#lgBack').click(); 1`);
    await waitFor(`!!document.querySelector('#libCats')`);
    await sleep(300);

    /* 关掉玻璃：整段不命中、回到实底（打开再复原） */
    await ev(`XZ.glassSet({ on: false }); 1`);
    await sleep(350);
    const gOff = JSON.parse(await ev(`(function(){
      function bf(sel){var e=document.querySelector(sel);return e?(getComputedStyle(e).backdropFilter||getComputedStyle(e).webkitBackdropFilter||''):null;}
      return JSON.stringify({glass:document.documentElement.getAttribute('data-glass'),
        dwbar:bf('#libDwBar'), cat:bf('#libCats button'), blist:bf('.lib-blist')});
    })()`));
    ok('关掉玻璃：抽屉/分类/列表都不再挂模糊（data-glass=0）',
      gOff.glass === '0' && !/blur/.test(gOff.dwbar||'') && !/blur/.test(gOff.cat||'') && !/blur/.test(gOff.blist||''),
      JSON.stringify(gOff));
    await ev(`XZ.glassSet({ on: true, pct: 72 }); 1`);
    await sleep(300);
    const gOn = await ev(`document.documentElement.getAttribute('data-glass')`);
    ok('打开玻璃复原（data-glass=1）', gOn === '1');
    /* 浓度滑杆端点：100% 回到不透明实底，0% 接近全透（不把用户的滑杆锁死在 72%×系数） */
    await ev(`XZ.glassSet({ on: true, pct: 100 }); 1`);
    await sleep(300);
    const a100 = await ev(`(function(){var e=document.querySelector('.lib-blist');var c=getComputedStyle(e).backgroundColor;
      if(c.indexOf('rgb(')===0) return 1; if(c.indexOf('color(srgb')===0 && c.indexOf('/')<0) return 1;
      var m=c.split('/')[1]; return m?(parseFloat(m)||1):1;})()`);
    ok('玻璃浓度 100%：主面回到不透实底（alpha≈1）', a100 >= 0.98, String(a100));
    await ev(`XZ.glassSet({ on: true, pct: 0 }); 1`);
    await sleep(300);
    const a0 = await ev(`(function(){var e=document.querySelector('.lib-blist');var c=getComputedStyle(e).backgroundColor;
      if(c.indexOf('/')>=0) return parseFloat(c.split('/')[1])||0; if(c.indexOf('transparent')>=0) return 0; return 1;})()`);
    ok('玻璃浓度 0%：主面基本全透（alpha≤0.08）', a0 <= 0.08, String(a0));
    await ev(`XZ.glassSet({ on: true, pct: 72 }); 1`);
    await sleep(250);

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
    process.exit(fail ? 1 : 0);
  }
})();
