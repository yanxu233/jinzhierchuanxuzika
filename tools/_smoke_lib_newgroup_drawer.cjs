/* ===========================================================
   _smoke_lib_newgroup_drawer.cjs — 新抽屉里新建分组要落进当前抽屉（2026-12-24）
   用户：「为什么在字卡库的新抽屉里新建分组总是建到旧的抽屉里？根本没办法正常使用。」
   病根：XZ.newGroup 只把组塞进整本书，不挂进正在用的那条抽屉；
        列表按抽屉筛，自定义抽屉下新建的分组立刻被滤掉，只从旧抽屉（全部）能看见。
   守：
     A. 静态：core.js 有 XZ.drawerJoinGroup 且 XZ.newGroup 调它；view-cards 走 XZ.newGroup。
     B. 切换档＋自定义抽屉（真实 UI）：点抽屉芯片→点「＋ 新建分组」→填名→建好，
        新组挂进当前抽屉、不进别的抽屉；返回列表能看见；抽屉筛放行该组。
     C. 切换档＋「全部」：新组不污染任何自定义抽屉。
     D. 同时档：新组只挂进当前抽屉（不往同时用着的别只里乱塞）。
     E. 专属书：新组挂进「这一位」自己的抽屉，不串到别的联系人。
     F. 未绑定的专属组：不挂进任何人的抽屉（不误挂当前会话那位）。
     G. 零控制台异常。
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
const PORT_HTTP = 8846;
const PAGE = SERVE_DIST ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + PAGE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ngdw-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== A. 静态 ===');
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const vc = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
  ok('core.js 有 XZ.drawerJoinGroup',
    /XZ\.drawerJoinGroup = function \(g\)/.test(core));
  ok('XZ.newGroup 建组后调 XZ.drawerJoinGroup(g)',
    /XZ\.groups\(\)\.push\(g\);\s*XZ\.drawerJoinGroup\(g\);/.test(core));
  ok('view-cards 新建分组走 XZ.newGroup（不直接改 data.groups）',
    /var g = XZ\.newGroup\(\{/.test(vc) && !/XZ\.data\.groups\.push/.test(vc));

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
      function g(n){ var x=XZ.newGroup({name:n, category:'主字卡', scope:'public'}); return x; }
      var p1 = g('晚安话'); p1.cards = ['晚安'];
      var p2 = g('早安'); p2.cards = ['早'];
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

    console.log('\n=== B. 切换档＋新抽屉：真实 UI 新建分组 ===');
    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="${ID.d1}"]').click(); 1`);
    await sleep(400);
    await ev(`document.querySelector('#libNew').click(); 1`);
    await waitFor(`!!document.querySelector('#ngName')`);
    await sleep(200);
    await ev(`(function(){
      var n=document.querySelector('#ngName'); n.value='抽屉新组'; n.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#ngOk').click(); return 1;
    })()`);
    await sleep(500);
    const created = JSON.parse(await ev(`(function(){
      var g=null; XZ.groups().forEach(function(x){ if(x.name==='抽屉新组') g=x; });
      var d1=XZ.drawerById('public', ${JSON.stringify(ID.d1)});
      var d2=XZ.drawerById('public', ${JSON.stringify(ID.d2)});
      var inD1=!!(g && (d1.groups||[]).indexOf(g.id)>=0);
      var inD2=!!(g && (d2.groups||[]).indexOf(g.id)>=0);
      var passDrawer=false;
      if (g) { g.cards=['试一句']; passDrawer=!!XZ.cardInDrawer(g,'试一句','c0'); }
      return JSON.stringify({gid:g&&g.id, scope:g&&g.scope, inD1:inD1, inD2:inD2, passDrawer:passDrawer,
        detail:!!document.querySelector('.lib-cards')});
    })()`));
    ok('建好后进入新组详情', created.gid && created.detail === true, JSON.stringify(created));
    ok('新组挂进当前抽屉「睡前」，没串进「早安屉」', created.inD1 === true && created.inD2 === false, JSON.stringify(created));
    ok('当前抽屉的取卡筛放行新组（聊天抽得到）', created.passDrawer === true);

    await ev(`document.querySelector('#lgBack').click(); 1`);
    await waitFor(`!!document.querySelector('#libCats')`);
    await sleep(400);
    const inList1 = JSON.parse(await ev(`(function(){
      return JSON.stringify([].map.call(document.querySelectorAll('#libBody .lib-brow .nm'),function(e){return e.textContent;}));
    })()`));
    ok('返回列表就能在新抽屉里看见新组', inList1.some(t => t.indexOf('抽屉新组') >= 0), JSON.stringify(inList1));

    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="${ID.d2}"]').click(); 1`);
    await sleep(400);
    const inList2 = JSON.parse(await ev(`(function(){
      return JSON.stringify([].map.call(document.querySelectorAll('#libBody .lib-brow .nm'),function(e){return e.textContent;}));
    })()`));
    ok('旧抽屉「早安屉」里没有这个新组', !inList2.some(t => t.indexOf('抽屉新组') >= 0), JSON.stringify(inList2));

    console.log('\n=== C. 切换档＋「全部」：新组不污染自定义抽屉 ===');
    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="all"]').click(); 1`);
    await sleep(400);
    const allCase = JSON.parse(await ev(`(function(){
      var g=XZ.newGroup({name:'全部新组', category:'主字卡', scope:'public'});
      XZ.touch();
      var d1=XZ.drawerById('public', ${JSON.stringify(ID.d1)});
      var d2=XZ.drawerById('public', ${JSON.stringify(ID.d2)});
      return JSON.stringify({gid:g.id,
        inD1:(d1.groups||[]).indexOf(g.id)>=0, inD2:(d2.groups||[]).indexOf(g.id)>=0});
    })()`));
    ok('「全部」下新建的组没被塞进自定义抽屉', allCase.inD1 === false && allCase.inD2 === false, JSON.stringify(allCase));

    console.log('\n=== D. 同时档：新组只挂进当前抽屉（不往同时在用的别只里乱塞） ===');
    const bothCase = JSON.parse(await ev(`(function(){
      XZ.drawerSetMode('public', 'together');
      /* 首进同时＝都点亮；放下「全部」，只留两只自定义开着 */
      XZ.drawerToggle('public', 'all');
      /* 当前抽屉明确落在 d1（甲屉） */
      XZ.drawerSwitch('public', ${JSON.stringify(ID.d1)});
      var g=XZ.newGroup({name:'同时新组', category:'主字卡', scope:'public'});
      XZ.touch();
      var d1=XZ.drawerById('public', ${JSON.stringify(ID.d1)});
      var d2=XZ.drawerById('public', ${JSON.stringify(ID.d2)});
      var cfg=XZ.drawerCfg('public');
      return JSON.stringify({gid:g.id, active:cfg.active,
        inD1:(d1.groups||[]).indexOf(g.id)>=0, inD2:(d2.groups||[]).indexOf(g.id)>=0,
        on: cfg.list.filter(function(d){return d.on&&!d.all;}).length});
    })()`));
    ok('同时档：新组只进当前抽屉（甲），不同时塞进乙',
      bothCase.active === ID.d1 && bothCase.on === 2 &&
      bothCase.inD1 === true && bothCase.inD2 === false, JSON.stringify(bothCase));
    await ev(`(function(){ XZ.drawerSetMode('public','switch'); XZ.drawerActivate('public','all'); XZ.touch(); return 1; })()`);

    console.log('\n=== E. 专属书：新组挂进这一位自己的抽屉 ===');
    await ev(`(document.querySelector('.lib-tab[data-s="own"]')||{click:function(){}}).click(); 1`);
    await sleep(500);
    const ow = JSON.parse(await ev(`(function(){
      var c0='c0', c1=${JSON.stringify(ID.c1)};
      var d0=XZ.drawerNew('own','宝宝屉',{cid:c0});
      XZ.drawerActivate('own', d0.id, c0);
      XZ.touch(); XZ.flush();
      return JSON.stringify({d0:d0.id, c0:c0, c1:c1});
    })()`));
    await ev(`location.hash = '#/cards'; 1`);
    await waitFor(`!!document.querySelector('#libDwBar')`);
    await sleep(450);
    await ev(`(document.querySelector('.lib-tab[data-s="own"]')||{click:function(){}}).click(); 1`);
    await sleep(400);
    await ev(`document.querySelector('#libNew').click(); 1`);
    await waitFor(`!!document.querySelector('#ngName')`);
    await sleep(200);
    await ev(`(function(){
      var n=document.querySelector('#ngName'); n.value='专属新组'; n.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#ngOk').click(); return 1;
    })()`);
    await sleep(450);
    const ownCase = JSON.parse(await ev(`(function(){
      var g=null; XZ.groups().forEach(function(x){ if(x.name==='专属新组') g=x; });
      var dc0=XZ.drawerById('own', ${JSON.stringify(ow.d0)}, ${JSON.stringify(ow.c0)});
      var c1act=XZ.drawerCfg('own', ${JSON.stringify(ow.c1)}).list[0];
      var inOwn=!!(g && g.contactId==='c0' && dc0 && (dc0.groups||[]).indexOf(g.id)>=0);
      var inOther=!!(g && (c1act.groups||[]).indexOf(g.id)>=0);
      return JSON.stringify({gid:g&&g.id, cid:g&&g.contactId, inOwn:inOwn, inOther:inOther});
    })()`));
    ok('专属新组落进「这一位（宝宝）」自己的抽屉，不串到阿澈那本',
      ownCase.inOwn === true && ownCase.inOther === false, JSON.stringify(ownCase));

    console.log('\n=== F. 未绑定的专属组：不误挂任何人的抽屉 ===');
    const unbound = JSON.parse(await ev(`(function(){
      var g=XZ.newGroup({name:'未绑专属', category:'主字卡', scope:'own', contactId:''});
      var dc0=XZ.drawerById('own', ${JSON.stringify(ow.d0)}, ${JSON.stringify(ow.c0)});
      var any=false;
      ['c0',${JSON.stringify(ow.c1)}].forEach(function(cid){
        XZ.drawerCfg('own', cid).list.forEach(function(d){ if((d.groups||[]).indexOf(g.id)>=0) any=true; });
      });
      return JSON.stringify({gid:g.id, cid:g.contactId, inC0:(dc0.groups||[]).indexOf(g.id)>=0, any:any});
    })()`));
    ok('未绑定专属组（contactId 空）不挂进任何人的抽屉',
      unbound.cid === '' && unbound.inC0 === false && unbound.any === false, JSON.stringify(unbound));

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
