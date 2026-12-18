/* ===========================================================
   _smoke_seed_empty.cjs — 字卡库出厂即空库（2026-11-20 用户口径
   「把系统预设字卡删掉」＋口径答复：只清字卡库两本书，状态册/日程册不动，
   出厂即空库——恢复出厂也是空的）

   跑法：node tools/_smoke_seed_empty.cjs（自起 8803 server）

   验什么：
   A. 新档（fresh profile）：SEED_GROUPS 空壳 → 字卡库 0 组 0 张、
      池子全空（pick/pokePick/cdPool），抽屉返回 why:'empty'，状态册照旧 4 组。
   B. 老档 ver 7 迁移：预设组按句对号摘走；往预设组里添的自己卡留住；
      自己建的组一根毛不动；摘空了的组连壳删；ver 落盘 8，重载不再动。
   C. 迁移后 UI：字卡库页头「0 张 · 0 组」级别的空态文案。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8803;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-seedempty-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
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
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash, sel) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector(${JSON.stringify(sel || '.view.cx')})`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== A. 新档：出厂即空库 ===');
    await nav('#/home', '.view.cx');

    ok('SEED_GROUPS 是空壳（出厂不给预设卡）', (await ev(`window.SEED_GROUPS.length`)) === 0);
    ok('新档字卡库 0 组', (await ev(`XZ.data.groups.length`)) === 0,
      'groups=' + (await ev(`XZ.data.groups.length`)));
    ok('通用池空：XZ.pick 返回空串', (await ev(`XZ.pick('main')`)) === '');
    ok('拍一拍动作池空：pokePick 返回空串（面板仍有「只是拍一拍」）', (await ev(`XZ.pokePick()`)) === '');
    /* 2026-11-20 状态字卡库改成「出厂预设（SEED_MISC）＋ 我的添加」两本：
       出厂组不再落进 data.misc.status，读口走 XZ.miscPresetGroups。 */
    ok('状态册不动：出厂照旧 4 组', (await ev(`XZ.miscPresetGroups('status').length`)) === 4,
      JSON.stringify((await ev(`XZ.miscPresetGroups('status').map(function(g){return g.name;})`))));
    ok('状态册出厂句还在（「在发呆」）', (await ev(`(function(){var s=XZ.miscPresetGroups('status')[0];return s.id==='sg-doing'&&s.cards.indexOf('在发呆')>=0;})()`)) === true);
    ok('抽屉池空：cdDraw 返回 {ok:false, why:"empty"}',
      JSON.stringify(await ev(`XZ.cdDraw('c0','wish','me')`)) === JSON.stringify({ ok: false, why: 'empty' }));
    ok('回话排卡空池不炸：planReply 返回空数组', (await ev(`XZ.planReply(1).length`)) === 0);
    ok('空聊天空态提供「去添字卡」入口',
      await ev(`!!document.querySelector('#chatList [data-empty-cards]')`));
    await ev(`document.querySelector('#chatList [data-empty-cards]').click()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.view.lib')`)) break;
      await sleep(150);
    }
    ok('空态入口当场打开字卡库', await ev(`!!document.querySelector('.view.lib')`));

    await nav('#/home', '.view.cx');
    await ev(`(function(){
      XZ.chat('c0').msgs = [];
      var s=XZ.behaviorOf(XZ.contactId()); s.replyMin = 40; s.replyMax = 40;
      s.rnOn = false; s.strayOn = false;
      s.pokeProb = 0; XZ.touch();
      return true;
    })()`);
    const emptyStart = Date.now();
    await ev(`XZ.cxReply(false)`);
    await sleep(1800);
    const emptyElapsed = Date.now() - emptyStart;
    const emptyReply = await ev(`(function(){ var a=XZ.chat('c0').msgs, m=a[a.length-1]; return m?{from:m.from,text:m.text,emptyCards:!!m.emptyCards}:null; })()`);
    ok('空池回复不再干等 40 秒', emptyElapsed < 2600, emptyElapsed + 'ms');
    ok('空池回复落可操作的系统提示',
      emptyReply && emptyReply.from === 'system' && emptyReply.emptyCards === true, JSON.stringify(emptyReply));
    await ev(`document.querySelector('#chatList .msg.sys[data-cards]').click()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.view.lib')`)) break;
      await sleep(150);
    }
    ok('空池系统提示也能直达字卡库', await ev(`!!document.querySelector('.view.lib')`));
    ok('日程册桶在 load 白名单里（与字卡库无关，原样接档）',
      /'dailylife'/.test(await ev(`(async function(){ var t = await (await fetch('js/core.js')).text(); return t; })()`)));
    await ev(`XZ.touch()`);
    ok('存档 ver 已是 8（出厂即空库版本）',
      (await ev(`JSON.parse(localStorage.getItem('xuzika-v1')).ver`)) === 8);

    /* -- C. 迁移后的字卡库页空态 --
       2026-11-20 起冷启动一律落回聊天页，深链不再直接开子页；
       先落聊天，再用 XZ.go('cards') 进字卡库。 */
    await nav('#/home', '.view.cx');
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.view.lib')`)) break;
      await sleep(150);
    }
    /* 2026-12-08 改判据：书名从 0.3.595 起只写名字（「公用字卡」），
       张数与组数只由三本册子各报一次——旧断言读 #libBook 会永远红。 */
    ok('字卡库三本册子都报「0 张 · 0 组」',
      await ev(`(function(){
        var bs = document.querySelectorAll('#libTabs .lib-tab .bc');
        if (bs.length !== 3) return false;
        return Array.prototype.every.call(bs, function(b){ return /0 张 · 0 组/.test(b.textContent||''); });
      })()`));
    ok('空类摆空态文案（「这一类还没有分组。」）',
      /这一类还没有分组/.test(String(await ev(`(document.querySelector('#libBody')||{}).textContent||''`))));
    ok('「新建分组」入口还在（空库也能当场建）',
      !!await ev(`document.querySelector('#libNew')`));

    console.log('\n=== B. 老档 ver7 → 8：迁移摘预设、留自添 ===');
    /* 造一份 ver7 老档：全部出厂组 + 往 g-main 里添的自己卡 + 自己建的组 */
    const built = await ev(`(function(){
      var d = JSON.parse(localStorage.getItem('xuzika-v1'));
      var ret = window.SEED_RETIRED_GROUPS.map(function(g){ return JSON.parse(JSON.stringify(g)); });
      ret.forEach(function(g){ if(g.id==='g-main'){ g.cards.push('我自己写进预设组的一句'); } });
      ret.push({id:'g-user1', name:'我们的话', category:'主字卡', scope:'public', off:false, cards:['这是我自建组的一句']});
      d.ver = 7; d.groups = ret;
      localStorage.setItem('xuzika-v1', JSON.stringify(d));
      return ret.length;
    })()`);
    ok('老档造好：11 组出厂 + 1 组自建 = 12 组', built === 12, 'n=' + built);

    await nav('#/home', '.view.cx');
    ok('迁移跑完：自建组还在', await ev(`!!XZ.groupById('g-user1') && XZ.groupById('g-user1').cards.length===1`));
    ok('预设组里我添的那句留住了（g-main 只剩它）',
      JSON.stringify(await ev(`(XZ.groupById('g-main')||{cards:[]}).cards`)) === JSON.stringify(['我自己写进预设组的一句']));
    const seedIds = await ev(`window.SEED_RETIRED_GROUPS.map(function(s){return s.id;})`);
    const leftover = await ev(`(function(){
      var seedIds = ${JSON.stringify(seedIds)};
      var preset = {};
      window.SEED_RETIRED_GROUPS.forEach(function(s){ (s.cards||[]).forEach(function(c){ preset[c]=1; }); });
      return XZ.data.groups.filter(function(g){ return seedIds.indexOf(g.id)>=0; }).map(function(g){
        /* 活下来的退役组必须是「里面有非出厂卡」——纯出厂卡一张不许剩 */
        var foreign = (g.cards||[]).filter(function(c){ return !preset[c]; });
        return { id: g.id, foreign: foreign.length };
      });
    })()`);
    ok('退役组里出厂句一张不剩（带自添卡的 g-main 合法存活）',
      leftover.every(function(x){ return x.foreign > 0; }), JSON.stringify(leftover));
    ok('迁移后字卡库只剩 2 组（g-main 1 卡 + g-user1 1 卡）',
      (await ev(`XZ.data.groups.length`)) === 2 &&
      (await ev(`XZ.data.groups.reduce(function(n,g){return n+g.cards.length;},0)`)) === 2);
    ok('状态册没被迁移碰（还是 4 组）', (await ev(`XZ.miscPresetGroups('status').length`)) === 4);
    await ev(`XZ.touch()`);
    const verOnDisk = await ev(`JSON.parse(localStorage.getItem('xuzika-v1')).ver`);
    ok('ver 落盘 8（迁移只跑一次）', verOnDisk === 8, 'ver=' + verOnDisk);

    /* 重载第二遍：迁移不得再动任何东西 */
    await nav('#/home', '.view.cx');
    ok('重载一遍账不重动：还是 2 组 2 张',
      (await ev(`XZ.data.groups.length`)) === 2 &&
      (await ev(`XZ.data.groups.reduce(function(n,g){return n+g.cards.length;},0)`)) === 2 &&
      JSON.stringify(await ev(`(XZ.groupById('g-main')||{cards:[]}).cards`)) === JSON.stringify(['我自己写进预设组的一句']));
    ok('重载后状态册照旧', (await ev(`XZ.miscPresetGroups('status').length`)) === 4);

    console.log('\n=== B2. ver=8 档残留预设组也照样清（2026-11-20 晚：认值不认 ver）===');
    /* 真实事故形态：白天有中间版本已经把 ver 落成 8，清卡代码晚上才进来——
       这种档老判据 rawVer<8 永远不跑，信里全是库里已经看不见的出厂句。 */
    const built8 = await ev(`(function(){
      var d = JSON.parse(localStorage.getItem('xuzika-v1'));
      d.ver = 8;
      d.groups = window.SEED_RETIRED_GROUPS.map(function(g){ return JSON.parse(JSON.stringify(g)); });
      d.groups.push({id:'g-user2', name:'只我们的', category:'主字卡', scope:'public', off:false, cards:['自建组的一句']});
      localStorage.setItem('xuzika-v1', JSON.stringify(d));
      return d.groups.length;
    })()`);
    ok('ver=8 老档造好：11 组出厂 + 1 组自建', built8 === 12, 'n=' + built8);
    await nav('#/home', '.view.cx');
    ok('ver=8 档照样清：退役组出厂句一张不剩',
      (await ev(`(function(){
        var preset = {};
        window.SEED_RETIRED_GROUPS.forEach(function(s){ (s.cards||[]).forEach(function(c){ preset[c]=1; }); });
        return XZ.data.groups.filter(function(g){
          return window.SEED_RETIRED_GROUPS.some(function(s){ return s.id===g.id; }) &&
            (g.cards||[]).some(function(c){ return preset[c]; });
        }).length;
      })()`)) === 0);
    ok('自建组没事', await ev(`!!XZ.groupById('g-user2') && XZ.groupById('g-user2').cards.length===1`));
    ok('信池抽不到出厂句（letterPool 干净）',
      (await ev(`(function(){
        var preset = {};
        window.SEED_RETIRED_GROUPS.forEach(function(s){ (s.cards||[]).forEach(function(c){ preset[c]=1; }); });
        return XZ.letterPool('c0').filter(function(c){ return preset[c]; }).length;
      })()`)) === 0);

    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n==== _smoke_seed_empty : ' + pass + ' PASS / ' + fail + ' FAIL ====');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    setTimeout(() => { try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }, 300);
  }
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
