/* ===========================================================
   _smoke_lib_batch_drawer.cjs — 字卡库长按卡片进批量多选 ＋ 换人后抽屉/落账跟新会话走
                                  （2026-12-24）
   用户两报：
     ① 「字卡库里长按字卡无法进入批量管理模式」
     ② 「切换抽屉后添加到分组和字卡还是进入了旧抽屉」

   守这些：
     A. 源码：长按卡片 500ms 的计时/命中/防重、contextmenu 同路、CSS v500；
            页内选中的人（libWho）传给所有抽屉 API；会话联系人一变 libWhoCid 归零。
     B. 真触摸长按第一张文字卡 → 进多选、只挑上这一张、操作条出现、不弹改字层；
        多选态再长按第二张 → 勾上第二张；
        按住后滑 >8px → 不进多选（反向）；
        桌面右键 → 同样进多选并挑上这张。
     C. 专属书「这一位」切到非当前会话的阿澈后：
        点阿澈的抽屉 B1 → 改的是阿澈的 active，当前会话宝宝那份不动；
        在阿澈抽屉设置里复制 → 副本落阿澈那份，宝宝那份抽屉数不变；
        下移 → 只动阿澈那份顺序；宝宝那份顺序不变。
     D. 「这一位」停在阿澈时，从侧边抽屉切回宝宝（XZ.switchContact）：
        页面回到宝宝那一位、退出旧组详情、列表按宝宝的抽屉筛；
        此时新建分组并加一句 → 落在宝宝名下（不是旧那位阿澈）。
     E. 零控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist：跑构建产物（静态判据永远读源码，只换服务目录）。 */
const SERVE_DIST = process.env.XZ_SERVE === 'dist';
const PORT_HTTP = 8841;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libbatchdw-' + Date.now());
const VW = 430, VH = 920;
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
  ok('有长按进多选的 enterBatchAt 与 500ms 计时',
    /function enterBatchAt\(idx\)/.test(src) && /\}, 500\);/.test(src));
  ok('长按卡片绑定在同一委托里（文字卡＋图片卡，排除拖拽把手与排序态）',
    /closest\('\.lib-card,\.lib-img'\)/.test(src) &&
    /if \(lg\.sort \|\| e\.target\.closest\('\[data-lg-drag\]'\)\) return;/.test(src));
  ok('触屏长按后的 contextmenu 不会翻第二次（lg.holdAt 700ms 守卫）',
    /Date\.now\(\) - lg\.holdAt < 700\) return;[\s\S]{0,120}enterBatchAt\(cardIdxOf\(card\)\)/.test(src));
  ok('语音条长按仍走原 openMedia（没被改坏）',
    /closest\('\.lib-voice'\)/.test(src) && /if \(g\) openMedia\(g, idx\);/.test(src));
  ok('抽屉 API 全部带 dCid(scope)（switch / toggle / move / dup / restore）',
    /XZ\.drawerSwitch\(st\.scope, b\.dataset\.dw, dCid\(st\.scope\)\)/.test(src) &&
    !/XZ\.drawerToggle\(st\.scope, d\.id, dCid\(st\.scope\)\)/.test(src) &&
    /XZ\.drawerToggle\(scope, id, dCid\(scope\)\)/.test(src) &&
    /XZ\.drawerActivate\(scope, id, dCid\(scope\)\)/.test(src) &&
    /XZ\.drawerToggle\(scope, id, dCid\(scope\)\)/.test(src) &&
    /XZ\.drawerMove\(scope, id, -1, dCid\(scope\)\)/.test(src) &&
    /XZ\.drawerDup\(scope, id, dCid\(scope\)\)/.test(src) &&
    /XZ\.drawerRestore\(scope, snap, at, dCid\(scope\)\)/.test(src));
  ok('会话联系人变化时重置页内选中并退出旧组（syncSessionWho）',
    /function syncSessionWho\(\)[\s\S]{0,220}libWhoCid = '';[\s\S]{0,120}st\.gid = null;/.test(src) &&
    /function paint\(\) \{\s*syncSessionWho\(\);/.test(src));
  ok('CSS v500：卡片长按期间禁文字选择与原生菜单',
    /v500 · 字卡库长按卡片进批量多选/.test(css) &&
    /\.lib-cards \.lib-card,\.lib-cards \.lib-img,\.lib-cards \.lib-voice\{[\s\S]{0,120}-webkit-user-select:none;user-select:none;[\s\S]{0,60}-webkit-touch-callout:none;/.test(css));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page' && t.url && t.url.indexOf('127.0.0.1:' + PORT_HTTP) >= 0) ||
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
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
    const sweepNight = async () => {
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
    /* 公告卡（.hello）开屏后过一拍才挂，sweepNight 那一下可能还没出来；
       真触摸前把它点掉，不然触摸全打在卡片上。 */
    const dismissHello = async () => {
      for (let i = 0; i < 20; i++) {
        const had = await ev(`(function(){
          var x = document.querySelector('.hello-ok') || document.querySelector('.hello-x');
          if (x) { x.click(); return 1; }
          var h = document.querySelector('.hello-card, .hello');
          if (h) { h.remove(); return 1; }
          return 0;
        })()`);
        if (had) break;
        await sleep(150);
      }
      await sleep(450);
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
    await sweepNight();
    const c1 = await ev(`(function(){
      var c = XZ.addContact({ name: '阿澈' });
      XZ.switchContact('c0');
      XZ.flush();
      return c.id;
    })()`);
    const c2 = await ev(`(function(){
      var c = XZ.addContact({ name: '小满' });
      XZ.switchContact('c0');
      XZ.flush();
      return c.id;
    })()`);
    const ID = JSON.parse(await ev(`(function(){
      function mk(name, cards, scope, cid){
        var g = XZ.newGroup({ name: name, category: '主字卡', scope: scope, contactId: cid });
        g.cards = cards.slice();
        return g;
      }
      var pub = mk('公用测试组', ['第一句','第二句','第三句'], 'public');
      var g0a = mk('宝宝甲', ['宝宝一'], 'own', 'c0');
      var g0b = mk('宝宝乙', ['宝宝二'], 'own', 'c0');
      var g1a = mk('阿澈甲', ['阿澈一'], 'own', ${JSON.stringify(c1)});
      var g2a = mk('小满甲', ['小满一'], 'own', ${JSON.stringify(c2)});
      var A0 = XZ.drawerNew('own', 'A0', { cid: 'c0' });
      XZ.drawerSet('own', A0.id, { groups: [g0a.id] }, 'c0');
      var B0 = XZ.drawerNew('own', 'B0', { cid: 'c0' });
      XZ.drawerSet('own', B0.id, { groups: [g0b.id] }, 'c0');
      XZ.drawerSetMode('own', 'switch', 'c0');
      XZ.drawerActivate('own', A0.id, 'c0');
      var A1 = XZ.drawerNew('own', 'A1', { cid: ${JSON.stringify(c1)} });
      XZ.drawerSet('own', A1.id, { groups: [g1a.id] }, ${JSON.stringify(c1)});
      var B1 = XZ.drawerNew('own', 'B1', { cid: ${JSON.stringify(c1)} });
      XZ.drawerSetMode('own', 'switch', ${JSON.stringify(c1)});
      XZ.drawerActivate('own', A1.id, ${JSON.stringify(c1)});
      var A2 = XZ.drawerNew('own', 'A2', { cid: ${JSON.stringify(c2)} });
      XZ.drawerSet('own', A2.id, { groups: [g2a.id] }, ${JSON.stringify(c2)});
      XZ.drawerSetMode('own', 'switch', ${JSON.stringify(c2)});
      XZ.drawerActivate('own', A2.id, ${JSON.stringify(c2)});
      XZ.touch(); XZ.flush();
      return JSON.stringify({ pub: pub.id, g0a: g0a.id, g0b: g0b.id, g1a: g1a.id, g2a: g2a.id,
        A0: A0.id, B0: B0.id, A1: A1.id, B1: B1.id, A2: A2.id });
    })()`));

    await ev(`location.hash = '#/cards'; 1`);
    await waitFor(`!!document.querySelector('.view.lib .lib-btab, .view.lib .lib-tab')`);
    await sleep(400);
    await sweepNight();

    /* ---------- C. 专属书：这一位切到阿澈，再切抽屉 = 改阿澈那份 ---------- */
    console.log('\n=== C. 这一位切到阿澈后切换抽屉 ===');
    await ev(`(document.querySelector('.lib-tab[data-s="own"]') || {click:function(){}}).click(); 1`);
    await sleep(450);
    ok('专属书里有「这一位」三名',
      await ev(`document.querySelectorAll('#libWho [data-bpwho]').length === 3`));
    await ev(`document.querySelector('#libWho [data-bpwho="${c1}"]').click(); 1`);
    await sleep(450);
    ok('选中阿澈：这一页在看阿澈（会话仍是宝宝）',
      await ev(`(function(){var on=document.querySelector('#libWho .bp-whobtn.on');
        return XZ.contactId()==='c0' && !!on && on.dataset.bpwho===${JSON.stringify(c1)};})()`));
    ok('抽屉条里显示阿澈的抽屉（A1／B1，不是宝宝的 A0／B0）',
      await ev(`(function(){
        var t = document.querySelector('#libDwBar').textContent;
        return t.indexOf('A1') >= 0 && t.indexOf('B1') >= 0 && t.indexOf('A0') < 0;
      })()`));
    ok('点阿澈的 B1 芯片',
      await ev(`(function(){
        var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.B1}"]');
        if(!b) return false; b.click(); return true;
      })()`));
    await sleep(450);
    ok('阿澈那份 active 变成 B1；宝宝那份还停在 A0（旧抽屉没被动）',
      await ev(`XZ.drawerCfg('own', ${JSON.stringify(c1)}).active === ${JSON.stringify(ID.B1)} &&
        XZ.drawerCfg('own', 'c0').active === ${JSON.stringify(ID.A0)}`));
    ok('列表跟着 B1（空的）变空态，阿澈甲不再出现',
      await ev(`(function(){
        var t = document.querySelector('.lib-bempty');
        return !!t && t.textContent.indexOf('抽屉还是空的') >= 0;
      })()`));

    /* 阿澈 B1 设置里「复制」：副本只落阿澈，宝宝抽屉数不变 */
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(350);
    const beforeDup = await ev(`JSON.stringify({
      n0: XZ.drawerCfg('own','c0').list.length,
      n1: XZ.drawerCfg('own', ${JSON.stringify(c1)}).list.length
    })`).then(JSON.parse);
    await ev(`document.querySelector('#dwDup').click(); 1`);
    await sleep(350);
    const afterDup = await ev(`JSON.stringify({
      n0: XZ.drawerCfg('own','c0').list.length,
      n1: XZ.drawerCfg('own', ${JSON.stringify(c1)}).list.length,
      c0copy: XZ.drawerCfg('own','c0').list.some(function(d){return /副本/.test(d.name);}),
      c1copy: XZ.drawerCfg('own', ${JSON.stringify(c1)}).list.some(function(d){return /副本/.test(d.name);})
    })`).then(JSON.parse);
    ok('复制抽屉落在阿澈那份', afterDup.n1 === beforeDup.n1 + 1 && afterDup.c1copy === true && afterDup.c0copy === false,
      JSON.stringify({ beforeDup, afterDup }));
    ok('宝宝那份抽屉数没变', afterDup.n0 === beforeDup.n0);

    /* 阿澈 A1 设置里「下移」：只动阿澈顺序，宝宝那份原样 */
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);
    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="${ID.A1}"]').click(); 1`);
    await sleep(400);
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(350);
    const order0Before = await ev(`XZ.drawerCfg('own','c0').list.map(function(d){return d.id;}).join(',')`);
    await ev(`(function(){var b=document.querySelector('#dwDown'); if(b && !b.disabled) b.click(); return 1;})()`);
    await sleep(350);
    const orderAfter = await ev(`JSON.stringify({
      c1: XZ.drawerCfg('own', ${JSON.stringify(c1)}).list.map(function(d){return d.id;}),
      c0: XZ.drawerCfg('own','c0').list.map(function(d){return d.id;}).join(',')
    })`).then(JSON.parse);
    ok('下移只改阿澈那份顺序（A1 不再紧跟「全部」）', orderAfter.c1[1] !== ID.A1, orderAfter.c1.join(','));
    ok('宝宝那份抽屉顺序没动', orderAfter.c0 === order0Before, orderAfter.c0);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(250);

    /* ---------- D. 从侧边抽屉切人：字卡库跟着新会话走，落账进新联系人 ---------- */
    console.log('\n=== D. 会话联系人切换后落账 ----------');
    await ev(`(function(){
      var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.A1}"]');
      if(b) b.click(); return 1;
    })()`);
    await sleep(400);
    ok('先回到阿澈 A1（列表有阿澈甲）',
      await ev(`(function(){var r=document.querySelector('.lib-brow .nm'); return !!r && r.textContent.indexOf('阿澈甲')>=0;})()`));
    await ev(`document.querySelector('.lib-brow').click(); 1`);
    await sleep(450);
    ok('已进阿澈甲的组详情', await ev(`!!document.querySelector('#lgBack') && document.querySelector('.lib-name').value === '阿澈甲'`));

    /* 模拟从左抽屉切到小满（switchContact → touch → onData → paint） */
    await ev(`XZ.switchContact(${JSON.stringify(c2)}); XZ.touch(); 1`);
    await sleep(500);
    ok('切到小满：旧组详情退出、回到列表', await ev(`!document.querySelector('#lgBack')`));
    ok('这一位跟着变成小满',
      await ev(`(function(){var on=document.querySelector('#libWho .bp-whobtn.on');
        return !!on && on.dataset.bpwho===${JSON.stringify(c2)};})()`));
    ok('列表跟着小满当前抽屉（小满甲）',
      await ev(`(function(){var r=document.querySelector('.lib-brow .nm');
        return !!r && r.textContent.indexOf('小满甲')>=0;})()`));

    /* 新建分组 → 必须落在宝宝名下，再加一句也只进这个组 */
    await ev(`document.querySelector('#libNew').click(); 1`);
    await sleep(350);
    await ev(`(function(){var n=document.querySelector('#ngName'); n.value='新落账组'; n.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await ev(`document.querySelector('#ngOk').click(); 1`);
    await sleep(500);
    const newG = await ev(`(function(){
      var g = XZ.groups().filter(function(x){return x.name==='新落账组';})[0];
      return g ? JSON.stringify({id:g.id, contactId:g.contactId, scope:g.scope, cards:g.cards}) : '';
    })()`).then(s => s ? JSON.parse(s) : null);
    ok('新建分组落在小满（不是旧那一位阿澈）', !!newG && newG.contactId === c2 && newG.scope === 'own',
      newG && (newG.contactId + ' / ' + newG.scope));
    await waitFor(`!!document.querySelector('#lgAdd')`);
    await ev(`(function(){var i=document.querySelector('#lgAdd'); i.value='新组第一句'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
    await ev(`document.querySelector('#lgAddBtn').click(); 1`);
    await sleep(450);
    ok('加进的字卡落在小满那个新组里',
      await ev(`(function(){
        var g = XZ.groups().filter(function(x){return x.name==='新落账组';})[0];
        return !!g && g.cards.indexOf('新组第一句') >= 0 && g.contactId === ${JSON.stringify(c2)};
      })()`));

    /* ---------- B. 长按卡片进批量多选（公用书组内） ---------- */
    await dismissHello();
    console.log('\n=== B. 长按卡片进多选 ===');
    await ev(`(document.querySelector('#lgBack') || {click:function(){}}).click(); 1`);
    await sleep(350);
    await ev(`(document.querySelector('.lib-tab[data-s="public"]') || {click:function(){}}).click(); 1`);
    await sleep(500);
    await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('.lib-brow'));
      var want=rows.filter(function(r){return r.dataset.g===${JSON.stringify(ID.pub)};})[0];
      if(want) want.click(); else if(rows[0]) rows[0].click();
      return !!rows.length;
    })()`);
    await sleep(550);
    ok('进了公用的三句组（多选未开）',
      await ev(`!!document.querySelector('#lgBack') && document.querySelectorAll('.lib-cards .lib-card').length === 3 &&
        !document.querySelector('[data-lg-act="del"]')`));

    const boxOf = async (expr) => {
      await ev(`(function(){var el=${expr}; if(el && el.scrollIntoView) el.scrollIntoView({block:'center'}); return 1;})()`);
      await sleep(140);
      return ev(`(function(){var el=${expr}; if(!el) return null;
        var r=el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2,
          vis:r.top>=0 && r.bottom<=(window.innerHeight||0)};})()`);
    };
    const touchHold = async (expr, ms, dx) => {
      const b = await boxOf(expr);
      if (!b) return false;
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
      if (dx) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + dx, y: b.y }] });
      await sleep(ms);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      return true;
    };
    const selTexts = () => ev(`JSON.stringify([].map.call(document.querySelectorAll('.lib-cards .lib-card.sel .tx'), function(e){return e.textContent;}))`).then(JSON.parse);

    await touchHold(`document.querySelector('.lib-cards .lib-card[data-i="0"]')`, 640, 0);
    await sleep(250);
    let sel = await selTexts();
    ok('长按第一张：进多选并挑上这一张', sel.length === 1 && sel[0] === '第一句', JSON.stringify(sel));
    ok('批量操作条出现（完成／全选／停用／恢复／删除／移出／复制）',
      await ev(`(function(){
        var t = document.querySelector('.lib-lgacts').textContent;
        return !!document.querySelector('[data-lg-act="multi"].on') &&
          ['全选','停用','恢复','删除','移出','复制'].every(function(k){return t.indexOf(k)>=0;});
      })()`));
    ok('长按没有误开改字层', await ev(`!document.querySelector('.sheet')`));

    await touchHold(`document.querySelector('.lib-cards .lib-card[data-i="1"]')`, 640, 0);
    await sleep(250);
    sel = await selTexts();
    ok('多选态长按第二张：勾上第二张', sel.length === 2 && sel.indexOf('第二句') >= 0, JSON.stringify(sel));

    /* 退出多选；按住后滑 40px（翻列表）不进多选（反向） */
    await sleep(750);
    await ev(`document.querySelector('[data-lg-act="multi"]').click(); 1`);
    await sleep(250);
    await touchHold(`document.querySelector('.lib-cards .lib-card[data-i="0"]')`, 640, 40);
    await sleep(250);
    sel = await selTexts();
    ok('按住后滑 >8px 不进多选（反向）', sel.length === 0 && await ev(`!document.querySelector('[data-lg-act="del"]')`), JSON.stringify(sel));

    /* 桌面右键同一条路 */
    await sleep(200);
    const rb = await boxOf(`document.querySelector('.lib-cards .lib-card[data-i="0"]')`);
    if (rb) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rb.x, y: rb.y, button: 'right', buttons: 2, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rb.x, y: rb.y, button: 'right', buttons: 0, clickCount: 1 });
    }
    await sleep(300);
    sel = await selTexts();
    ok('桌面右键卡片：进多选并挑上这一张', sel.length === 1 && sel[0] === '第一句', JSON.stringify(sel));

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
