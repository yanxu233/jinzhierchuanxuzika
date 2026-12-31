/* ===========================================================
   _smoke_lib_drawer_switch.cjs — 字卡库：点抽屉芯片＝切到那只（不关抽屉）· 抽屉改名自动保存（2026-12-31）
   用户：「为什么字卡库，切换不同抽屉的按钮很不方便，会直接把某一个抽屉的使用关闭。
   实际上我只是需要切换抽屉，然后去里面添加字卡。这完全设计的很奇怪。
   而且无法设置不同抽屉的抽屉名字。」
   守：
     A. 静态：core XZ.drawerSwitch 只切 active、同时档只点亮不关；view-cards 芯片点击走
        drawerSwitch（不再 drawerToggle）；drawerSel 跟 active 走；改名输入边打边存
        （wireDrawerNameInput）＋ 芯片「管理抽屉」选择器里也能改名；CSS v568。
     B. 切换档：点甲屉/乙屉/全部只换列表；再点同一只也不关；在甲屉新建分组落进甲屉。
     C. 同时档：三只都在用的记号（.use）一直在；点芯片只切当前页签，不关任何抽屉；
        要关一只走「管理抽屉 → 这只在同时模式里 开着/关着」，关掉后切回来顺手点亮。
     D. 改名：抽屉设置里改名（输入即存、不等失焦）+ 选择器里逐只改名 + 打完直接点返回
        也不丢名字 + 落盘 localStorage。
     E. 320 宽不横溢，零控制台异常。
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
const PORT_HTTP = 8871;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dwswitch-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== A. 源码 / 样式 ===');
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const src = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const lang = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
  const swSrc = core.slice(core.indexOf('XZ.drawerSwitch = function'), core.indexOf('XZ.drawerUseAll = function'));
  ok('core 有 XZ.drawerSwitch：只设 active；同时档只点亮、从不关',
    /XZ\.drawerSwitch = function \(scope, id, cid\) \{[\s\S]{0,500}cfg\.active = d\.id;[\s\S]{0,200}if \(cfg\.mode === 'together' && !d\.on\) d\.on = true;[\s\S]{0,120}XZ\.touch\(\);/.test(swSrc) &&
    swSrc.length > 100 && !/d\.on = false/.test(swSrc));
  ok('view-cards：芯片点击走 drawerSwitch（不再 drawerToggle）；drawerSel 只跟 active',
    /XZ\.drawerSwitch\(st\.scope, b\.dataset\.dw, dCid\(st\.scope\)\)/.test(src) &&
    !/XZ\.drawerToggle\(st\.scope, d\.id, dCid\(st\.scope\)\)/.test(src) &&
    /function drawerSel\(scope\) \{[\s\S]{0,260}cfg\.list\.filter\(function \(d\) \{ return d\.id === cfg\.active; \}\)/.test(src));
  ok('view-cards：drawerPoolSel 另算 TA 取卡池（同时档＝on 并集），告警用它不误报',
    /function drawerPoolSel\(scope\)/.test(src) && /var dsel0 = drawerPoolSel\(st\.scope\)/.test(src));
  ok('改名输入 wireDrawerNameInput：input/change/blur/compositionend 都存；两处入口接上',
    /function wireDrawerNameInput\(inp, scope, id\)/.test(src) &&
    /inp\.addEventListener\('input', function \(e\)/.test(src) &&
    /inp\.addEventListener\('change', function \(\) \{ save\(true\); \}\)/.test(src) &&
    /wireDrawerNameInput\(nameEl, scope, id\)/.test(src) &&
    /data-dwren=/.test(src) &&
    /wireDrawerNameInput\(inp, scope, inp\.dataset\.dwren\)/.test(src));
  ok('芯片标记：同时档 .use 标记在用、.on 只标当前页签',
    /\(used \? ' use' : ''\)/.test(src) && /var used = isTogether \? !!d\.on : active;/.test(src));
  ok('CSS v568：.lib-dw.use 与 .lib-dwrename 样式在',
    /v568 · 字卡库抽屉：芯片＝页签/.test(css) &&
    /\.lib-dw\.use:not\(\.on\)/.test(css) &&
    /\.lib-dw\.use \.lib-dwck/.test(css) &&
    /\.lib-dwrename/.test(css));
  ok('英译跟着改（新说明与改名面板词条）',
    lang.indexOf('点上面的抽屉芯片就是切到那只抽屉') >= 0 &&
    /'要改哪个抽屉': 'Which drawer to edit'/.test(lang));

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
    const rows = () => ev(`[].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){ return e.textContent.replace(/\\s/g,''); })`);

    await nav('#/home');
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.ver = 6;
      raw.contacts = [{ id: 'c0', name: '宝宝', sign: '', avatar: '', status: '' }];
      raw.activeChat = 'c0';
      raw.dailyByCid = {}; raw.dailyLogByCid = {}; raw.settings = {}; raw.libDrawers = {};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav('#/home');
    await sweep();
    const ID = JSON.parse(await ev(`(function(){
      XZ.newGroup({ name: '睡前话', category: '主字卡', scope: 'public' });
      var g1 = XZ.groups().filter(function(g){ return g.name === '睡前话'; })[0];
      var g2 = XZ.newGroup({ name: '早安话', category: '主字卡', scope: 'public' });
      var g3 = XZ.newGroup({ name: '午餐话', category: '主字卡', scope: 'public' });
      g2.cards = ['早安'];
      g3.cards = ['吃饭'];
      var dA = XZ.drawerNew('public', '甲屉');
      XZ.drawerSet('public', dA.id, { groups: [g1.id] });
      var dB = XZ.drawerNew('public', '乙屉');
      XZ.drawerSet('public', dB.id, { groups: [g2.id] });
      XZ.drawerSetMode('public', 'switch');
      XZ.drawerActivate('public', 'all');
      XZ.touch(); XZ.flush();
      return JSON.stringify({ g1: g1.id, g2: g2.id, g3: g3.id, dA: dA.id, dB: dB.id });
    })()`));

    await ev(`location.hash = '#/cards'; 1`);
    await waitFor(`!!document.querySelector('#libDwBar')`);
    await sleep(500);
    await sweep();

    console.log('\n=== B. 切换档：点芯片只切当前抽屉，再点也不关 ===');
    ok('点甲屉芯片', await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); if(!b) return false; b.click(); return true; })()`));
    await sleep(400);
    ok('当前切到甲屉：列表只有睡前话，芯片挂 .on',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var b = document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]');
        return cfg.active === ${JSON.stringify(ID.dA)} && cfg.mode === 'switch' &&
          !!b && b.classList.contains('on') && b.querySelector('.lib-dwck') &&
          [].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){return e.textContent;}).join(',') === '睡前话';
      })()`));
    ok('再点甲屉芯片（已选）不关任何抽屉，列表仍是甲屉的',
      await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); b.click(); return true; })()`));
    await sleep(350);
    ok('再点后 active 仍是甲屉、列表仍是睡前话、抽屉都还开着',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var rows = [].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){return e.textContent;});
        return cfg.active === ${JSON.stringify(ID.dA)} && rows.length === 1 && rows[0] === '睡前话' &&
          cfg.list.every(function(d){ return d.on === true; });
      })()`));

    /* 在甲屉里新建分组：落进甲屉，立刻可见 */
    await ev(`document.querySelector('#libNew').click(); 1`);
    await waitFor(`!!document.querySelector('#ngName')`);
    await sleep(200);
    await ev(`(function(){ var n=document.querySelector('#ngName'); n.value='甲屉新组'; n.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#ngOk').click(); return 1; })()`);
    await sleep(500);
    ok('在甲屉里新建分组：落进甲屉、不串进乙屉、TA 抽得到',
      await ev(`(function(){
        var g = XZ.groups().filter(function(x){ return x.name === '甲屉新组'; })[0];
        var a = XZ.drawerById('public', ${JSON.stringify(ID.dA)});
        var b = XZ.drawerById('public', ${JSON.stringify(ID.dB)});
        return !!g && (a.groups||[]).indexOf(g.id) >= 0 && (b.groups||[]).indexOf(g.id) < 0 &&
          XZ.cardInDrawer(g, '试一句', 'c0') === true;
      })()`));
    await ev(`document.querySelector('#lgBack').click(); 1`);
    await sleep(400);
    ok('返回列表：甲屉两个组都在', (await rows()).includes('甲屉新组') && (await rows()).includes('睡前话'));
    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="${ID.dB}"]').click(); 1`);
    await sleep(400);
    ok('切到乙屉：列表只剩早安话（甲屉新组不串过来）', JSON.stringify(await rows()) === JSON.stringify(['早安话']));

    console.log('\n=== C. 同时档：点芯片不关抽屉；要关走管理抽屉 ===');
    await ev(`document.querySelector('#libDwMode [data-m="together"]').click(); 1`);
    await sleep(400);
    ok('进同时档：三只抽屉都算同时在用（.use），当前页签仍是乙屉；列表只看当前乙屉',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        var use3 = chips.length === 3 && chips.every(function(b){ return b.classList.contains('use'); });
        var cur = (document.querySelector('#libDwList .lib-dw.on') || {}).dataset ? document.querySelector('#libDwList .lib-dw.on').dataset.dw : '';
        var rows = [].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){ return e.textContent; });
        return cfg.mode === 'together' && use3 && cur === ${JSON.stringify(ID.dB)} &&
          rows.length === 1 && rows[0] === '早安话';
      })()`));
    ok('点甲屉芯片：切到甲屉，列表换成甲屉两组；乙屉／全部仍都在同时用（没被关）',
      await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); b.click(); return true; })()`));
    await sleep(400);
    ok('切到甲屉后：甲屉两组都在、三只仍全 .use、乙屉没关',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        var use3 = chips.length === 3 && chips.every(function(b){ return b.classList.contains('use'); });
        var rows = [].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){ return e.textContent; });
        return cfg.active === ${JSON.stringify(ID.dA)} && use3 && cfg.list.every(function(d){ return d.on === true; }) &&
          rows.length === 2 && rows.indexOf('睡前话') >= 0 && rows.indexOf('甲屉新组') >= 0;
      })()`));
    ok('再点一次当前甲屉芯片：还是开着、列表不变（点芯片永远不关抽屉）',
      await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); b.click(); return true; })()`));
    await sleep(350);
    ok('重复点后甲屉仍 on、三只仍全 .use',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var chips = [].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]'));
        return cfg.list.every(function(d){ return d.on === true; }) &&
          chips.every(function(b){ return b.classList.contains('use'); });
      })()`));

    /* 关掉一只：管理抽屉 → 这只在同时模式里 开着 → 关着 */
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(400);
    ok('管理抽屉打开：这一只在同时模式里写着「开着」', await ev(`!!document.querySelector('#dwOn') && document.querySelector('#dwOn').textContent === '开着'`));
    await ev(`document.querySelector('#dwOn').click(); 1`);
    await sleep(350);
    ok('点一下「开着」变「关着」：只有甲屉关掉，乙屉与全部还开着',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var a = cfg.list.filter(function(d){ return d.id === ${JSON.stringify(ID.dA)}; })[0];
        var others = cfg.list.filter(function(d){ return d.id !== ${JSON.stringify(ID.dA)}; });
        return a.on === false && others.every(function(d){ return d.on === true; }) &&
          document.querySelector('#dwOn').textContent === '关着';
      })()`));
    await ev(`XZ.closeSheet(); 1`);
    await sleep(400);
    ok('关掉的芯片不再 .use、当前页签自愈到还开着的一只',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var a = document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]');
        var cur = cfg.list.filter(function(d){ return d.id === cfg.active; })[0];
        return !!a && !a.classList.contains('use') && !!cur && cur.on === true && cfg.active !== ${JSON.stringify(ID.dA)};
      })()`));
    ok('再点回甲屉芯片：切过去并顺手点亮（不会把它关掉）',
      await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); b.click(); return true; })()`));
    await sleep(400);
    ok('点回后甲屉 on、当前 active=甲屉、.use 回来、列表是甲屉两组',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var a = cfg.list.filter(function(d){ return d.id === ${JSON.stringify(ID.dA)}; })[0];
        var chip = document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]');
        var rows = [].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){ return e.textContent; });
        return a.on === true && cfg.active === ${JSON.stringify(ID.dA)} && chip.classList.contains('on') &&
          chip.classList.contains('use') && rows.length === 2;
      })()`));

    console.log('\n=== C2. 同时档：新建分组只进当前抽屉（不撒进同时在用的别只） ===');
    ok('同时档里在甲屉新建分组：只进甲屉，不串进乙屉',
      await ev(`(function(){
        var g = XZ.newGroup({ name: '同档新组', category: '主字卡', scope: 'public' });
        var a = XZ.drawerById('public', ${JSON.stringify(ID.dA)});
        var b = XZ.drawerById('public', ${JSON.stringify(ID.dB)});
        return !!g && (a.groups || []).indexOf(g.id) >= 0 && (b.groups || []).indexOf(g.id) < 0;
      })()`));
    ok('同时档里给部分引用的组加卡：新卡引用只挂当前抽屉，不挂同时在用的别只',
      await ev(`(function(){
        XZ.drawerSet('public', ${JSON.stringify(ID.dA)}, { cards: [{ g: ${JSON.stringify(ID.g3)}, t: '吃饭' }] });
        XZ.drawerSet('public', ${JSON.stringify(ID.dB)}, { cards: [{ g: ${JSON.stringify(ID.g3)}, t: '吃饭' }] });
        XZ.drawerSwitch('public', ${JSON.stringify(ID.dA)});
        XZ.drawerJoinCards(${JSON.stringify(ID.g3)}, ['新菜']);
        var a = XZ.drawerById('public', ${JSON.stringify(ID.dA)});
        var b = XZ.drawerById('public', ${JSON.stringify(ID.dB)});
        function has(d, t){ return (d.cards || []).some(function(x){ return x && x.g === ${JSON.stringify(ID.g3)} && x.t === t; }); }
        return has(a, '新菜') === true && has(b, '新菜') === false;
      })()`));

    ok('同时档空态点名只写当前抽屉（不拿同时在用的别只拼名字）',
      await ev(`(function(){
        document.querySelector('#libDwList .lib-dw[data-dw="${ID.dB}"]').click();
        return true;
      })()`));
    await sleep(350);
    await ev(`(document.querySelector('#libCats button[data-c="颜文字"]')||{click:function(){}}).click(); 1`);
    await sleep(350);
    ok('空分类提示只写乙屉，不把甲屉／全部混进来',
      await ev(`(function(){
        var t = (document.querySelector('.lib-bempty')||{}).textContent || '';
        return t.indexOf('「乙屉」在这个分类下还没有分组') >= 0 && t.indexOf('甲屉') < 0 && t.indexOf('全部') < 0;
      })()`));
    await ev(`(document.querySelector('#libCats button[data-c="主字卡"]')||{click:function(){}}).click(); 1`);
    await sleep(300);
    await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); if(b) b.click(); return 1; })()`);
    await sleep(300);

    console.log('\n=== C3. 切到同时档：当前这只保持点亮，不被旧勾选记录漏掉 ===');
    ok('切换档里 active 停在关着的一只，切同时档后它被点亮且仍是 active',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        cfg.mode = 'switch';
        cfg.lastTogether = ['all'];
        cfg.list.forEach(function(d){ d.on = (d.id === 'all'); });
        cfg.active = ${JSON.stringify(ID.dB)};
        XZ.drawerSetMode('public', 'together');
        var c2 = XZ.drawerCfg('public');
        var b = c2.list.filter(function(d){ return d.id === ${JSON.stringify(ID.dB)}; })[0];
        var all = c2.list.filter(function(d){ return d.all; })[0];
        return c2.mode === 'together' && c2.active === ${JSON.stringify(ID.dB)} && b.on === true && all.on === true;
      })()`));
    await ev(`(function(){
      XZ.drawerSetMode('public', 'switch');
      XZ.drawerAllOn('public');
      XZ.drawerSetMode('public', 'together');
      XZ.drawerSwitch('public', ${JSON.stringify(ID.dA)});
      XZ.touch(); return 1;
    })()`);
    await sleep(350);

    console.log('\n=== D. 改名：设置里边打边存 · 选择器里逐只改名 · 不等失焦也不丢 ===');
    /* D1: 抽屉设置里点管理抽屉改名，输入后不等失焦（直接点返回） */
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(400);
    ok('打开甲屉设置：有名字输入框，当前值「甲屉」',
      await ev(`(function(){ var i=document.querySelector('#dwName'); return !!i && i.value === '甲屉'; })()`));
    await ev(`(function(){ var i=document.querySelector('#dwName'); i.value='甲屉改名'; i.dispatchEvent(new Event('input',{bubbles:true})); var b=document.querySelector('.sheet .sheet-back'); if(b) b.click(); return 1; })()`);
    await sleep(700);
    ok('输入后直接点返回：名字已保存（不用等失焦/change）',
      await ev(`(function(){ var d=XZ.drawerById('public', ${JSON.stringify(ID.dA)}); return !!d && d.name === '甲屉改名'; })()`));
    ok('芯片上的名字跟着变了',
      await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dA}"]'); return !!b && b.textContent.indexOf('甲屉改名') >= 0; })()`));

    /* D2: 选择器里（当前是「全部」）逐只改乙屉的名字 */
    await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="all"]'); b.click(); return 1; })()`);
    await sleep(350);
    await ev(`document.querySelector('#libDwSet').click(); 1`);
    await sleep(400);
    ok('当前在「全部」点管理抽屉：出来的是可改名的抽屉列表（每只一条名字框）',
      await ev(`(function(){
        var ins = [].slice.call(document.querySelectorAll('.sheet [data-dwren]'));
        return ins.length === 2 && ins.some(function(i){ return i.dataset.dwren === ${JSON.stringify(ID.dB)}; });
      })()`));
    await ev(`(function(){
      var i = document.querySelector('.sheet [data-dwren="${ID.dB}"]');
      i.value = '乙改名'; i.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await sleep(500);
    ok('列表里改乙屉名字：自动保存，面板不关、输入框还在',
      await ev(`(function(){
        var d = XZ.drawerById('public', ${JSON.stringify(ID.dB)});
        var i = document.querySelector('.sheet [data-dwren="${ID.dB}"]');
        return !!d && d.name === '乙改名' && !!i && i.value === '乙改名';
      })()`));
    await ev(`document.querySelector('.sheet .sheet-back').click(); 1`);
    await sleep(350);
    ok('底层芯片也变成乙改名', await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dB}"]'); return !!b && b.textContent.indexOf('乙改名') >= 0; })()`));

    /* D3: 落盘 */
    await ev(`XZ.flush(); 1`);
    await sleep(250);
    ok('改名已落 localStorage', await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      var list = raw.libDrawers && raw.libDrawers.public && raw.libDrawers.public.list || [];
      var a = list.filter(function(d){ return d.id === ${JSON.stringify(ID.dA)}; })[0];
      var b = list.filter(function(d){ return d.id === ${JSON.stringify(ID.dB)}; })[0];
      return !!a && a.name === '甲屉改名' && !!b && b.name === '乙改名';
    })()`));

    console.log('\n=== D4. 新建并挑内容：直接切到新抽屉（同时档顺手点亮）并能当场装内容 ===');
    await ev(`document.querySelector('#libDwNew').click(); 1`);
    await waitFor(`!!document.querySelector('#dwNewName')`);
    await sleep(250);
    await ev(`(function(){ var i=document.querySelector('#dwNewName'); i.value='丙屉'; i.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#dwNewPick').click(); return 1; })()`);
    await sleep(500);
    ok('新建并挑内容：立刻切到新抽屉（active=丙屉、同时档已点亮），抽屉设置已打开',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var d = cfg.list.filter(function(x){ return x.name === '丙屉'; })[0];
        var nm = document.querySelector('.sheet #dwName');
        return !!d && cfg.active === d.id && d.on === true && !!nm && nm.value === '丙屉';
      })()`));
    await ev(`(function(){ var b=document.querySelector('.sheet [data-dwg="${ID.g3}"]'); if(!b) return false; b.click(); return true; })()`);
    await sleep(400);
    await ev(`(function(){ var b=document.querySelector('.sheet .sheet-back'); if(b) b.click(); return 1; })()`);
    await sleep(500);
    ok('在新建的丙屉里勾了午餐话：返回列表后当前就是丙屉，列表只有午餐话、芯片挂 .on/.use',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        var d = cfg.list.filter(function(x){ return x.name === '丙屉'; })[0];
        var chip = d ? document.querySelector('#libDwList .lib-dw[data-dw="' + d.id + '"]') : null;
        var rows = [].map.call(document.querySelectorAll('#libBody .lib-brow .nm'), function(e){ return e.textContent; });
        return !!d && cfg.active === d.id && !!chip && chip.classList.contains('on') && chip.classList.contains('use') &&
          rows.length === 1 && rows[0] === '午餐话';
      })()`));

    console.log('\n=== D5. 「全部」抽屉设置不再摆一堆点不动的勾 · 复制抽屉的开关默认 ===');
    await ev(`(function(){
      var b=document.querySelector('#libDwList .lib-dw[data-dw="all"]');
      if(!b) return 1;
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 12, clientY: 12 }));
      return 1;
    })()`);
    await sleep(750);
    ok('长按「全部」芯片打开的是简洁设置：没有装内容清单（#dwGroups / #dwGrpQ 都不在），模式切换还在',
      await ev(`(function(){
        var sh = document.querySelector('.sheet');
        return !!sh && !sh.querySelector('#dwGroups') && !sh.querySelector('#dwGrpQ') &&
          !!sh.querySelector('#dwSetMode') && sh.textContent.indexOf('固定抽屉') >= 0;
      })()`));
    await ev(`(function(){
      var b=document.querySelector('#libDwList .lib-dw[data-dw="all"]');
      if(b) { b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); b.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })); }
      return 1;
    })()`);
    await ev(`XZ.closeSheet(); 1`);
    await sleep(300);
    ok('复制抽屉：切换档复制出的副本默认开着（切回同时在用不会被漏掉）；同时档复制仍先不启用',
      await ev(`(function(){
        XZ.drawerSetMode('public', 'switch');
        var c1 = XZ.drawerDup('public', ${JSON.stringify(ID.dA)});
        var on1 = c1 && c1.on;
        XZ.drawerSetMode('public', 'together');
        var c2 = XZ.drawerDup('public', ${JSON.stringify(ID.dA)});
        var on2 = c2 && c2.on;
        if (c1) XZ.drawerDel('public', c1.id);
        if (c2) XZ.drawerDel('public', c2.id);
        return on1 === true && on2 === false;
      })()`));
    await sleep(350);

    console.log('\n=== D6. 切抽屉列表回到顶部 · 切换档「切回全部」不乱抹同时开关 ===');
    ok('切换档点「切回全部」只换当前抽屉，不把自定义抽屉的 on 抹掉',
      await ev(`(function(){
        var cfg = XZ.drawerCfg('public');
        XZ.drawerSetMode('public', 'switch');
        cfg.list.forEach(function(d){ d.on = true; });
        XZ.drawerUseAll('public');
        var c2 = XZ.drawerCfg('public');
        return c2.mode === 'switch' && c2.active === 'all' && c2.list.every(function(d){ return d.on === true; });
      })()`));
    await ev(`(function(){
      var ids = [];
      XZ.drawerSwitch('public', ${JSON.stringify(ID.dA)});
      for (var i = 0; i < 18; i++) {
        var g = XZ.newGroup({ name: '滚动测试' + i, category: '主字卡', scope: 'public' });
        ids.push(g.id);
      }
      XZ.drawerSet('public', ${JSON.stringify(ID.dA)}, { groups: ids });
      XZ.drawerSet('public', ${JSON.stringify(ID.dB)}, { groups: ids });
      XZ.drawerSwitch('public', ${JSON.stringify(ID.dA)});
      XZ.touch();
      return 1;
    })()`);
    await sleep(500);
    await ev(`(function(){
      var b = document.querySelector('#libBody');
      if (b) b.scrollTop = 320;
      return b ? b.scrollTop : -1;
    })()`);
    await sleep(150);
    await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw[data-dw="${ID.dB}"]'); if(b) b.click(); return 1; })()`);
    await sleep(400);
    const dbg = JSON.parse(await ev(`(function(){
      var b = document.querySelector('#libBody');
      return JSON.stringify({ sh: b ? b.scrollHeight : -1, ch: b ? b.clientHeight : -1, top: b ? b.scrollTop : -1,
        rows: document.querySelectorAll('#libBody .lib-brow').length,
        cat: (document.querySelector('#libCats button.on')||{}).textContent || '',
        active: XZ.drawerCfg('public').active });
    })()`));
    ok('切到另一只抽屉后列表回到顶部（scrollTop=0），不是停在半中间',
      dbg.rows >= 10 && dbg.top === 0, JSON.stringify(dbg));

    console.log('\n=== E. 320 宽不横溢 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 727, deviceScaleFactor: 1, mobile: true });
    await sleep(350);
    const n320 = JSON.parse(await ev(`(function(){
      var app = document.getElementById('app') || document.documentElement;
      return JSON.stringify({ over: Math.round((app.scrollWidth || 0) - (window.innerWidth || 0)), vw: window.innerWidth });
    })()`));
    ok('320 宽整页不横向溢出', n320.over <= 1, JSON.stringify(n320));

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
