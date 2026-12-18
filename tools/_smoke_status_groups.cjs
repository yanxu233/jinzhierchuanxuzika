/* ===========================================================
   _smoke_status_groups.cjs — 状态字卡库：来源 / 归属两层分类（带反向对照）
   跑法：node tools/_smoke_status_groups.cjs（自起 8773 server）

   2026-11-20 用户口径：跟 mochi 一样要有「系统预设 / 我的添加」tag，
   也要「公用 / 专属」tag；系统预设只读、可逐句停用（另有一枚总闸）。

   量这些：
   1. 新档：预设 4 组 / 20 句（8+7+3+2），我的添加为空；抽取池＝预设。
   2. 老档平铺 string[] → 我的添加「常用」一组，一句不丢；预设目录照旧。
   3. 用户删空的档（misc 在、status 空）→ 预设总闸关掉，池子为空。
   4. 界面：来源两枚、归属两枚；预设页只读、有开关、没有改/删；
      「我的添加」再分公用/专属，组内增删改照旧。
   5. 逐句停用 / 总闸 / 专属只给这一位：池子与预设计数同步变化。
   6. 老档拆档：预设组里删掉的句子回填成停用、另加的句子搬进我的添加、
      改过的组名留下。
   7. 硬隔离：状态卡不进 XZ.pool('main')，不算 cardCount。
   8. 反向对照：
      a) 把状态句子注进主池 → 「不进 pool」断言必须翻红；
      b) 往预设正文塞一条别组的句子 → 「只摆当前组」断言必须翻红；
      c) 往预设行塞一枚删除钮 → 「预设只读」断言必须翻红；
      d) 旧平铺口径加卡（不给 gid）→ 只会落进我的添加，绝不会进预设组。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8773;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-status-groups-' + Date.now());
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
    const page = (list || []).find(t => t.type === 'page');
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
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(160);
    };
    const searchFor = async (text) => {
      await ev(`(function(){
        var row = document.querySelector('#stgSearchRow');
        if (row && row.hidden) {
          var b = document.querySelector('#stgSearchBtn');
          if (b) b.click();
        }
        return true;
      })()`);
      await sleep(160);
      await ev(`(function(){
        var i = document.querySelector('#stgSearch'); if (!i) return false;
        i.value = ${JSON.stringify(text)};
        i.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
      await sleep(200);
    };
    const searchClear = async () => {
      await ev(`(function(){
        var b = document.querySelector('#stgSearchCancel');
        if (b) b.click();
        return true;
      })()`);
      await sleep(180);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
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

    console.log('\n=== 状态字卡库 · 来源 / 归属 ===');
    await nav();
    await ev(`(function(){ localStorage.removeItem('xuzika-v1'); return true; })()`);
    await nav();

    /* -- 1. 新档：预设目录与空白的我的添加 -- */
    const fresh = await ev(`(function(){
      var pgs = XZ.miscPresetGroups('status');
      return { own: XZ.miscGroups('status').length,
               n: pgs.length, names: pgs.map(function(g){return g.name;}),
               per: pgs.map(function(g){return g.cards.length;}),
               pool: XZ.miscPool('status').length,
               use: XZ.miscPreset('status').use };
    })()`);
    ok('新档：我的添加是空的', fresh.own === 0, 'own=' + fresh.own);
    ok('新档：系统预设 4 组 20 句（8+7+3+2）',
      fresh.n === 4 && fresh.pool === 20 && JSON.stringify(fresh.per) === '[8,7,3,2]', JSON.stringify(fresh.per));
    ok('预设组名按用途起（在做的事 / 此刻心情 / 困与醒 / 想起你）',
      JSON.stringify(fresh.names) === '["在做的事","此刻心情","困与醒","想起你"]', JSON.stringify(fresh.names));
    ok('预设总闸出厂是开的', fresh.use === true);

    /* -- 2. 老档平铺数组 → 我的添加「常用」 -- */
    await ev(`(function(){
      if (XZ.flush) XZ.flush();
      localStorage.removeItem('xuzika-v1');
      var raw = { ver: 6, misc: { status: ['在发呆','有点困','心情不错','在听歌','想你了'] } };
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    const legacy = await ev(`(function(){
      var gs = XZ.miscGroups('status');
      var pool = XZ.miscPool('status');
      return { n: gs.length, name: gs[0] && gs[0].name, scope: gs[0] && gs[0].scope,
               cards: gs[0] ? gs[0].cards : [], pool: pool,
               uniq: pool.filter(function(v,i){return pool.indexOf(v)===i;}).length,
               presets: XZ.miscPresetGroups('status').length };
    })()`);
    ok('老档平铺数组升成我的添加「常用」一组、默认公用',
      legacy.n === 1 && legacy.name === '常用' && legacy.scope === 'public', JSON.stringify(legacy.name));
    ok('老档 5 句原样留在我的添加里',
      JSON.stringify(legacy.cards) === '["在发呆","有点困","心情不错","在听歌","想你了"]',
      JSON.stringify(legacy.cards));
    ok('预设目录照旧 4 组；池子按原文去重、不重复报句',
      legacy.presets === 4 && legacy.pool.length === legacy.uniq, 'pool=' + legacy.pool.length);

    /* -- 3. 状态系统预设自愈（2026-12-15）：旧档删空 / 已迁移但被旧逻辑关掉总闸，
       载入时若预设一句没开且「我的添加」也没卡，一次性把预设总闸开回、池子回到 20 句，
       联系人重新抽得到状态；statusRepair2 标志保证只修一次。 -- */
    await ev(`(function(){
      if (XZ.flush) XZ.flush();
      localStorage.removeItem('xuzika-v1');
      localStorage.setItem('xuzika-v1', JSON.stringify({ ver: 8, misc: { status: [] } }));
      return true;
    })()`);
    await nav();
    const cleared = await ev(`(function(){
      return { own: XZ.miscGroups('status').length,
               pool: XZ.miscPool('status').length,
               use: XZ.miscPreset('status').use,
               presets: XZ.miscPresetGroups('status').length,
               repair: XZ.data.misc.statusRepair2 };
    })()`);
    ok('旧档删空的册子：系统预设自愈回 20 句，联系人能抽（不再永久空白）',
      cleared.own === 0 && cleared.pool === 20 && cleared.use === true && cleared.presets === 4 && cleared.repair === 1,
      JSON.stringify(cleared));

    await ev(`(function(){
      if (XZ.flush) XZ.flush();
      localStorage.removeItem('xuzika-v1');
      localStorage.setItem('xuzika-v1', JSON.stringify({ ver: 8, misc: {
        status: [], statusPreset: { use: false, off: {}, names: {} }, presetVer: 1 } }));
      return true;
    })()`);
    await nav();
    const repaired = await ev(`(function(){
      return { own: XZ.miscGroups('status').length,
               pool: XZ.miscPool('status').length,
               use: XZ.miscPreset('status').use,
               rolled: XZ.rollStatus(XZ.contactId()) };
    })()`);
    ok('已迁移但总闸被旧逻辑关掉的档：一次性自愈回预设并可抽出状态',
      repaired.own === 0 && repaired.pool === 20 && repaired.use === true && repaired.rolled.length > 0,
      JSON.stringify(repaired));

    /* 0.3.619 旧旗标已经置 1、但当时被死专属组挡住没真修的坏档：
       载入时必须再放行一次，否则池子永远 0、点「换一个」抽不出、状态页一直写「今天还没有换过状态」。 */
    await ev(`(function(){
      if (XZ.flush) XZ.flush();
      localStorage.removeItem('xuzika-v1');
      localStorage.setItem('xuzika-v1', JSON.stringify({ ver: 8, misc: {
        status: [{ id: 'sg-dead', name: '旧组', cards: ['死卡'], scope: 'own', contactId: 'c_gone' }],
        statusPreset: { use: false, off: {}, names: {} }, presetVer: 1, statusRepair2: 1 } }));
      return true;
    })()`);
    await nav();
    const legacyFlag = await ev(`(function(){
      var rolled = XZ.rollStatus(XZ.contactId());
      return { pool: XZ.miscPool('status').length,
               use: XZ.miscPreset('status').use,
               rolled: rolled,
               log: XZ.statusLogOf(XZ.contactId()).length,
               repair3: XZ.data.misc.statusRepair3 };
    })()`);
    ok('旧旗标已置位但被死专属组挡住没修：再放行一次，池子回 20、能抽出状态并落历史',
      legacyFlag.pool === 20 && legacyFlag.use === true && !!legacyFlag.rolled &&
      legacyFlag.log >= 1 && legacyFlag.repair3 === 1,
      JSON.stringify(legacyFlag));

    /* 反向对照：新版里用户自己把预设关掉（两个旗标都已在），刷新不能再把预设顶回来。 */
    await ev(`(function(){
      if (XZ.flush) XZ.flush();
      localStorage.removeItem('xuzika-v1');
      localStorage.setItem('xuzika-v1', JSON.stringify({ ver: 8, misc: {
        status: [], statusPreset: { use: false, off: {}, names: {} },
        presetVer: 1, statusRepair2: 1, statusRepair3: 1 } }));
      return true;
    })()`);
    await nav();
    const userOff = await ev(`(function(){
      return { pool: XZ.miscPool('status').length, use: XZ.miscPreset('status').use };
    })()`);
    ok('用户自己关掉的预设不再被自愈顶回来', userOff.pool === 0 && userOff.use === false, JSON.stringify(userOff));

    /* -- 4. 界面：来源 / 归属两层 -- */
    /* 2026-12-02 起正本在 IDB（xuzika-archive），只摘 localStorage 镜像会让
       上一节「删空的档」又被认领回来（预设总闸仍是关的，下面的张数/开关全红）。
       量具要的是「出厂新档」，两处一起清：镜像 + IDB 正本。 */
    await ev(`(function(){
      try {
        localStorage.removeItem('xuzika-v1');
        localStorage.removeItem('xuzika-v1-meta');
      } catch (e) {}
      return new Promise(function (res) {
        var done = false;
        function fin() { if (!done) { done = true; res(true); } }
        try {
          var r = indexedDB.deleteDatabase('xuzika-archive');
          r.onsuccess = fin; r.onerror = fin; r.onblocked = fin;
        } catch (e) { fin(); }
        setTimeout(fin, 500);
      });
    })()`);
    /* 先落到空白页，让上一页的 IDB 连接断开，删除才会真正完成。 */
    await send('Page.navigate', { url: 'about:blank' });
    await sleep(250);
    await nav();
    await ev(`XZ.openMiscLib('status')`);
    await sleep(320);
    ok('整页壳（.sheet-full）而不是半截抽屉',
      await ev(`!!document.querySelector('.ov .sheet-full')`));
    ok('来源两枚（系统预设 / 我的添加）＋ 归属两枚（公用 / 专属）',
      await ev(`document.querySelectorAll('#stgSrc [data-s]').length === 2 &&
               document.querySelectorAll('#stgBooksRow [data-b]').length === 2 &&
               document.querySelector('#stgSrc [data-s="sys"]').classList.contains('on')`));
    ok('来源页签带可用张数（预设 20／我的 0）',
      await ev(`(function(){
        var n = function(sel){ var e = document.querySelector(sel + ' i'); return e ? Number(e.textContent) : NaN; };
        return n('#stgSrc [data-s="sys"]') === 20 && n('#stgSrc [data-s="mine"]') === 0;
      })()`));
    ok('系统预设页：4 组 chips ＋ 当前组 8 句',
      await ev(`document.querySelectorAll('#stgGroups .dlc-gchip[data-g]').length === 4 &&
               document.querySelectorAll('#pfLibList .dlc-prow').length === 8`));
    ok('系统预设行是只读的：没有改/删钮，只有圆点开关',
      await ev(`document.querySelectorAll('#pfLibList [data-act]').length === 0 &&
               document.querySelectorAll('#pfLibList .dlc-prow').length === 8 &&
               !document.querySelector('#pfLibNew')`));
    /* 反向对照 c：塞一枚删除钮进去，「只读」断言必须翻红 */
    const revertRo = await ev(`(function(){
      var row = document.querySelector('#pfLibList .dlc-prow');
      var b = document.createElement('button');
      b.setAttribute('data-act', 'del'); b.textContent = 'x';
      row.appendChild(b);
      var hasDel = document.querySelectorAll('#pfLibList [data-act]').length > 0;
      b.remove();
      return hasDel;
    })()`);
    ok('【反向对照】往预设行塞删除钮后，只读断言必须失败', revertRo === true);

    const onlyDoing = await ev(`(function(){
      var t = document.querySelector('#pfLibList').textContent;
      return t.indexOf('在发呆') >= 0 && t.indexOf('心情不错') < 0 && t.indexOf('准备睡了') < 0;
    })()`);
    ok('别组的句子不在当前组正文里', onlyDoing === true);
    await ev(`(function(){ document.querySelector('#stgGroups .dlc-gchip[data-g="sg-mood"]').click(); return true; })()`);
    await sleep(180);
    ok('切到「此刻心情」，正文换成 7 句',
      await ev(`document.querySelectorAll('#pfLibList .dlc-prow').length === 7`));

    /* -- 5. 逐句停用 / 总闸 -- */
    await ev(`(function(){ document.querySelector('#stgGroups .dlc-gchip[data-g="sg-doing"]').click(); return true; })()`);
    await sleep(160);
    await ev(`document.querySelector('#pfLibList .dlc-prow').click()`);
    await sleep(200);
    const off1 = await ev(`(function(){
      var g = XZ.miscPresetGroups('status').filter(function(x){return x.id==='sg-doing';})[0];
      return { off: g.off.slice(), pool: XZ.miscPool('status').length,
               chip: document.querySelector('#stgGroups .dlc-gchip.on i').textContent };
    })()`);
    ok('逐句关掉「在发呆」：进停用表、池子少一句、chip 报 7',
      off1.off.indexOf('在发呆') >= 0 && off1.pool === 19 && off1.chip === '7', JSON.stringify(off1));
    ok('关掉的那一句在正文里压一档（.off）',
      await ev(`!!document.querySelector('#pfLibList .dlc-prow.off')`));
    await ev(`document.querySelector('#pfLibList .dlc-prow').click()`);
    await sleep(200);
    ok('再打开那一句：池子回到 20',
      await ev(`XZ.miscPool('status').length === 20`));

    /* -- 5b. 本组全关/全开 -- */
    const grpAll = await ev(`(function(){
      var b = document.querySelector('#stgGrpAll');
      if (!b) return null;
      b.click();
      var g = XZ.miscPresetGroups('status').filter(function(x){ return x.id === 'sg-doing'; })[0];
      return { off: g.off.length, pool: XZ.miscPool('status').length,
        chip: (document.querySelector('#stgGroups .dlc-gchip.on i') || {}).textContent,
        on: document.querySelector('#stgGrpAll').classList.contains('on'),
        count: (document.querySelector('#stgGrpAll') || {}).parentNode.textContent };
    })()`);
    ok('本组全关：8 句全关、池子减 8、chip 报 0、总闸变关',
      grpAll && grpAll.off === 8 && grpAll.pool === 12 && grpAll.chip === '0' &&
      grpAll.on === false, JSON.stringify(grpAll));
    await ev(`document.querySelector('#stgGrpAll').click()`);
    await sleep(180);
    ok('本组全开：池子回到 20，总闸变开',
      await ev(`XZ.miscPool('status').length === 20 &&
        document.querySelector('#stgGrpAll').classList.contains('on')`));

    /* 新 UI 没有全局总闸：直接把数据关掉再重开面板，量空池提示。 */
    await ev(`(function(){
      XZ.miscPresetSet('status', false);
      XZ.miscPresetGroups('status').forEach(function(g){ XZ.miscPresetGroupSet('status', g.id, false); });
      XZ.closeSheet();
      return true;
    })()`);
    await sleep(150);
    await ev(`XZ.openMiscLib('status')`);
    await sleep(320);
    ok('总闸关掉：预设不参与抽取（池子 0），目录还在',
      await ev(`XZ.miscPool('status').length === 0 && XZ.miscPreset('status').use === false && XZ.miscPresetGroups('status').length === 4`));
    ok('总闸关掉＋我的添加空：空池提示露面',
      await ev(`(function(){
        var w = document.querySelector('#stgWarn');
        return !!w && !w.hidden && w.textContent.indexOf('现在抽不出状态') >= 0;
      })()`));
    const rollKeep = await ev(`(function(){
      XZ.contact('c0').status = '旧状态';
      document.querySelector('#pfLibRoll').click();
      return { after: XZ.statusOf('c0') };
    })()`);
    ok('空池时「换一个」保留旧状态，不清空', rollKeep.after === '旧状态', JSON.stringify(rollKeep));
    const warnActs = await ev(`(function(){
      var el = document.querySelector('#stgWarn');
      return { n: el.querySelectorAll('.dl-warn-acts button').length,
        add: !!el.querySelector('[data-w="add"]'), preset: !!el.querySelector('[data-w="preset"]') };
    })()`);
    ok('空池提示带两枚可点动作', warnActs.n === 2 && warnActs.add && warnActs.preset, JSON.stringify(warnActs));
    await ev(`document.querySelector('#stgWarn [data-w="add"]').click()`);
    await sleep(200);
    const addFocus = await ev(`(function(){
      var s = document.querySelector('#stgSrc button.on');
      var b = document.querySelector('#stgBooksRow button.on');
      return { src: s && s.getAttribute('data-s'), book: b && b.getAttribute('data-b'),
        active: document.activeElement ? document.activeElement.id : '' };
    })()`);
    ok('「去添一句」切到我的添加·公用并聚焦输入框',
      addFocus.src === 'mine' && addFocus.book === 'pub' && addFocus.active === 'pfLibNew',
      JSON.stringify(addFocus));
    await ev(`document.querySelector('#stgWarn [data-w="preset"]').click()`);
    await sleep(200);
    ok('「把预设打开」恢复池子并收起提示',
      await ev(`XZ.miscPool('status').length === 20 &&
        document.querySelector('#stgWarn').hidden === true`));

    /* -- 6. 我的添加：公用 / 专属 -- */
    await ev(`document.querySelector('#stgSrc [data-s="mine"]').click()`);
    await sleep(200);
    ok('我的添加：公用书、空态、有「＋ 新组」',
      await ev(`document.querySelector('#stgBooksRow [data-b="pub"]').classList.contains('on') &&
               document.querySelectorAll('#stgGroups [data-g]').length === 0 &&
               !!document.querySelector('#stgNew')`));
    await ev(`(function(){
      var ta = document.querySelector('#pfLibNew');
      ta.value = '这句是我自己加的';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#pfLibAdd').click();
      return true;
    })()`);
    await sleep(220);
    const mine1 = await ev(`(function(){
      var gs = XZ.miscGroups('status');
      return { n: gs.length, name: gs[0] && gs[0].name, scope: gs[0] && gs[0].scope,
               inGroup: gs[0] && gs[0].cards.indexOf('这句是我自己加的') >= 0,
               pool: XZ.miscPool('status').length };
    })()`);
    ok('添一句自动建「常用」、落进公用书、池子加一句',
      mine1.n === 1 && mine1.name === '常用' && mine1.scope === 'public' && mine1.inGroup === true && mine1.pool === 21,
      JSON.stringify(mine1));
    ok('添一句后来源页签张数跟着涨',
      await ev(`(function(){
        var n = function(sel){ var e = document.querySelector(sel + ' i'); return e ? Number(e.textContent) : NaN; };
        return n('#stgSrc [data-s="sys"]') === 20 && n('#stgSrc [data-s="mine"]') === 1;
      })()`));
    await ev(`(function(){
      var n = document.querySelector('#stgName');
      n.value = '随手记';
      n.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await sleep(200);
    ok('组名就地改成「随手记」，chip 跟着变',
      await ev(`!!XZ.miscGroups('status')[0] && XZ.miscGroups('status')[0].name === '随手记' &&
                document.querySelector('#stgGroups').textContent.indexOf('随手记') >= 0`));

    await ev(`document.querySelector('#stgBooksRow [data-b="own"]').click()`);
    await sleep(200);
    ok('切到专属：另一本书是空的',
      await ev(`document.querySelector('#stgBooksRow [data-b="own"]').classList.contains('on') &&
               document.querySelectorAll('#stgGroups [data-g]').length === 0`));
    await ev(`(function(){
      var ta = document.querySelector('#pfLibNew');
      ta.value = '只能这一位抽到';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#pfLibAdd').click();
      return true;
    })()`);
    await sleep(220);
    const own1 = await ev(`(function(){
      var g = XZ.miscGroupsOf('status','own')[0];
      return { scope: g && g.scope, contactId: g && g.contactId,
               c0: XZ.miscPool('status','c0').indexOf('只能这一位抽到') >= 0,
               cx: XZ.miscPool('status','cx-other').indexOf('只能这一位抽到') >= 0,
               pubOther: XZ.miscPool('status','cx-other').indexOf('这句是我自己加的') >= 0,
               pool: XZ.miscPool('status','c0').length };
    })()`);
    ok('专属组绑在这一位身上（contactId=c0）', own1.scope === 'own' && own1.contactId === 'c0', JSON.stringify(own1));
    ok('专属只给这一位抽；公用每组联系人都抽得到',
      own1.c0 === true && own1.cx === false && own1.pubOther === true);
    ok('这一位的池子＝预设 20 ＋ 公用 1 ＋ 专属 1',
      own1.pool === 22, 'pool=' + own1.pool);
    ok('专属添一句：我的添加张数变 2',
      await ev(`(function(){
        var n = function(sel){ var e = document.querySelector(sel + ' i'); return e ? Number(e.textContent) : NaN; };
        return n('#stgSrc [data-s="mine"]') === 2;
      })()`));

    /* -- 6b. 搜卡：当前来源里搜，点结果跳组并闪一下 -- */
    await searchFor('只能这一位');
    const sMine = await ev(`(function(){
      var rows = document.querySelectorAll('#stgResults .dlc-rrow');
      return { paneHidden: document.querySelector('#stgPane').hidden,
        n: rows.length,
        tag: rows[0] ? rows[0].querySelector('.dlc-rtag').textContent : '',
        mark: rows[0] ? !!rows[0].querySelector('mark.lib-hit') : false };
    })()`);
    ok('搜卡：专属命中，命中字标出、带「专属 · 组名」标签',
      sMine.paneHidden && sMine.n === 1 && sMine.tag.indexOf('专属') >= 0 &&
      sMine.tag.indexOf('常用') >= 0 && sMine.mark, JSON.stringify(sMine));
    await click('#stgResults .dlc-rrow');
    await sleep(120);
    ok('点专属结果跳到那一组并闪一下',
      await ev(`(function(){
        var g = document.querySelector('#stgGroups .dlc-gchip.on');
        return !!g && g.textContent.indexOf('常用') >= 0 &&
          !document.querySelector('#stgPane').hidden &&
          !!document.querySelector('#stgPane .lib-flash');
      })()`));

    await click('#stgBooksRow [data-b="pub"]');
    await searchFor('这句是我自己');
    const sPub = await ev(`(function(){
      var rows = document.querySelectorAll('#stgResults .dlc-rrow');
      return { n: rows.length,
        tag: rows[0] ? rows[0].querySelector('.dlc-rtag').textContent : '',
        mark: rows[0] ? !!rows[0].querySelector('mark.lib-hit') : false };
    })()`);
    ok('搜卡：公用命中，带「公用 · 组名」标签',
      sPub.n === 1 && sPub.tag.indexOf('公用') >= 0 && sPub.tag.indexOf('随手记') >= 0 && sPub.mark,
      JSON.stringify(sPub));
    await click('#stgResults .dlc-rrow');
    await sleep(120);
    ok('点公用结果跳到那一组并闪一下',
      await ev(`(function(){
        var g = document.querySelector('#stgGroups .dlc-gchip.on');
        return !!g && g.textContent.indexOf('随手记') >= 0 &&
          !!document.querySelector('#stgPane .lib-flash');
      })()`));

    await click('#stgSrc [data-s="sys"]');
    await searchFor('在发呆');
    const sSys = await ev(`(function(){
      var rows = document.querySelectorAll('#stgResults .dlc-rrow');
      return { n: rows.length,
        tag: rows[0] ? rows[0].querySelector('.dlc-rtag').textContent : '',
        mark: rows[0] ? !!rows[0].querySelector('mark.lib-hit') : false };
    })()`);
    ok('搜卡：系统预设命中，带「系统 · 组名」标签',
      sSys.n === 1 && sSys.tag.indexOf('系统') >= 0 && sSys.tag.indexOf('在做的事') >= 0 && sSys.mark,
      JSON.stringify(sSys));
    await click('#stgResults .dlc-rrow');
    await sleep(120);
    ok('点系统结果回到预设组并闪一下',
      await ev(`(function(){
        var s = document.querySelector('#stgSrc button.on');
        var g = document.querySelector('#stgGroups .dlc-gchip.on');
        return !!s && s.getAttribute('data-s') === 'sys' &&
          !!g && g.textContent.indexOf('在做的事') >= 0 &&
          !!document.querySelector('#stgPane .lib-flash');
      })()`));

    await searchFor('zzz这句不存在');
    ok('搜不到有话，不把正常面板弄丢',
      await ev(`(function(){
        var e = document.querySelector('#stgResults .dlc-sempty');
        return !!e && e.textContent.indexOf('没有找到') >= 0 &&
          document.querySelector('#stgPane').hidden;
      })()`));
    await searchClear();
    ok('取消搜索回到正常面板',
      await ev(`!document.querySelector('#stgPane').hidden && document.querySelector('#stgResults').hidden`));
    await click('#stgSrc [data-s="mine"]');
    await click('#stgBooksRow [data-b="pub"]');

    /* -- 7. 删组：公用删掉、专属留着；清干净回到 20 -- */
    await ev(`document.querySelector('#stgBooksRow [data-b="pub"]').click()`);
    await sleep(180);
    await click('#stgDel');
    await click('.confirm [data-r="1"]');
    await sleep(200);
    const afterDel = await ev(`(function(){
      return { pub: XZ.miscGroupsOf('status','public').length,
               own: XZ.miscGroupsOf('status','own').length,
               pool: XZ.miscPool('status','c0').length };
    })()`);
    ok('删掉公用那一组：专属不受牵连、池子只剩预设＋专属',
      afterDel.pub === 0 && afterDel.own === 1 && afterDel.pool === 21, JSON.stringify(afterDel));
    await ev(`(function(){
      var g = XZ.miscGroupsOf('status','own')[0];
      if (g) XZ.miscDelGroup('status', g.id);
      return true;
    })()`);
    ok('清掉专属后池子回到预设 20 句', await ev(`XZ.miscPool('status','c0').length === 20`));

    /* -- 7b. 重开面板回到上次的来源/归属/分组 -- */
    await ev(`document.querySelector('#stgSrc [data-s="sys"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#stgGroups .dlc-gchip[data-g="sg-mood"]').click()`);
    await sleep(160);
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    await ev(`XZ.openMiscLib('status')`);
    await sleep(300);
    const vSys = await ev(`(function(){
      var s = document.querySelector('#stgSrc button.on');
      var b = document.querySelector('#stgBooksRow button.on');
      var g = document.querySelector('#stgGroups .dlc-gchip.on');
      return { src: s && s.getAttribute('data-s'), book: b && b.getAttribute('data-b'), group: g ? g.textContent : '' };
    })()`);
    ok('重开回到系统预设的「此刻心情」',
      vSys.src === 'sys' && vSys.book === 'pub' && vSys.group.indexOf('此刻心情') >= 0, JSON.stringify(vSys));

    await ev(`document.querySelector('#stgSrc [data-s="mine"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#stgBooksRow [data-b="own"]').click()`);
    await sleep(160);
    await ev(`(function(){
      var ta = document.querySelector('#pfLibNew');
      ta.value = '记住组用的一句';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#pfLibAdd').click();
      return true;
    })()`);
    await sleep(220);
    await ev(`XZ.closeSheet()`);
    await sleep(150);
    await ev(`XZ.openMiscLib('status')`);
    await sleep(300);
    const vMine = await ev(`(function(){
      var s = document.querySelector('#stgSrc button.on');
      var b = document.querySelector('#stgBooksRow button.on');
      var g = document.querySelector('#stgGroups .dlc-gchip.on');
      return { src: s && s.getAttribute('data-s'), book: b && b.getAttribute('data-b'), group: g ? g.textContent : '' };
    })()`);
    ok('重开回到我的添加·专属·常用',
      vMine.src === 'mine' && vMine.book === 'own' && vMine.group.indexOf('常用') >= 0, JSON.stringify(vMine));

    /* 清理这组临时卡，并把视图稳定回系统预设第一组，后面的反向对照照旧。 */
    await ev(`(function(){
      var g = XZ.miscGroupsOf('status','own')[0];
      if (g) XZ.miscDelGroup('status', g.id);
      return true;
    })()`);
    await ev(`document.querySelector('#stgSrc [data-s="sys"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#stgGroups .dlc-gchip[data-g="sg-doing"]').click()`);
    await sleep(160);

    /* -- 8. 换一个仍从全池抽 -- */
    const rolled = await ev(`(function(){
      var out = [];
      for (var i=0;i<30;i++) out.push(XZ.pickMisc('status'));
      return out.filter(function(v,i){return out.indexOf(v)===i;});
    })()`);
    ok('换一个跨组抽，能抽到不同句', Array.isArray(rolled) && rolled.length >= 3,
      '得到 ' + JSON.stringify(rolled));

    /* -- 9. 硬隔离 -- */
    ok('状态卡不进 TA 回话池',
      await ev(`(function(){
        var pool = XZ.pool('main');
        return XZ.miscCards('status').every(function(s){ return pool.indexOf(s) < 0; });
      })()`));
    ok('状态卡不算进 cardCount',
      await ev(`(function(){
        var before = XZ.cardCount();
        XZ.miscAdd('status', '绝不会进主池的一句');
        var after = XZ.cardCount();
        XZ.miscGroups('status').forEach(function(g){
          var i = g.cards.indexOf('绝不会进主池的一句');
          if (i >= 0) XZ.miscDelAt('status', g.id, i);
        });
        return before === after;
      })()`));

    /* ---- 反向对照 a：把状态句注进主池，「不进 pool」必须翻红 ---- */
    const revertPool = await ev(`(function(){
      var line = XZ.miscCards('status')[0];
      var g = XZ.newGroup({ name: '脏组', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, [line]);
      var hit = XZ.pool('main').indexOf(line) >= 0;
      XZ.delGroup(g.id);
      return hit;
    })()`);
    ok('【反向对照】注进主池后，隔离断言必须失败', revertPool === true);

    /* ---- 反向对照 b：往预设正文塞一条别组的句子 ---- */
    await ev(`XZ.openMiscLib('status')`);
    await sleep(220);
    await ev(`(function(){
      var s = document.querySelector('#stgSrc [data-s="sys"]');
      if (s && !s.classList.contains('on')) s.click();
      return true;
    })()`);
    await sleep(160);
    await ev(`(function(){
      var g = document.querySelector('#stgGroups .dlc-gchip[data-g="sg-doing"]');
      if (g && !g.classList.contains('on')) g.click();
      return true;
    })()`);
    await sleep(160);
    const revertList = await ev(`(function(){
      var host = document.querySelector('#pfLibList');
      if (!host) return false;
      var d = document.createElement('div');
      d.className = 'dlc-prow';
      d.innerHTML = '<span class="t">心情不错</span>';
      host.appendChild(d);
      var bad = host.textContent.indexOf('心情不错') >= 0;
      d.remove();
      return bad;
    })()`);
    ok('【反向对照】塞进别组句子后，当前组断言必须失败', revertList === true);

    /* ---- 反向对照 d：旧平铺口径加卡，只会落我的添加 ---- */
    const revertGid = await ev(`(function(){
      var beforePreset = XZ.miscPresetGroups('status').map(function(g){return g.cards.join('|');}).join('||');
      var beforeOwn = XZ.miscGroups('status').length;
      XZ.miscAdd('status', '绕开分组加的一句');
      var afterPreset = XZ.miscPresetGroups('status').map(function(g){return g.cards.join('|');}).join('||');
      var landed = XZ.miscGroups('status').some(function(g){ return g.cards.indexOf('绕开分组加的一句') >= 0; });
      var grew = XZ.miscGroups('status').length >= beforeOwn;
      XZ.miscGroups('status').forEach(function(g){
        var i = g.cards.indexOf('绕开分组加的一句');
        if (i >= 0) XZ.miscDelAt('status', g.id, i);
      });
      return landed && grew && beforePreset === afterPreset;
    })()`);
    ok('【反向对照】旧平铺口径只落我的添加、预设一个字不动', revertGid === true);

    /* -- 10. 老档拆档：删掉的变停用、另加的搬我的添加、改名留下 -- */
    await ev(`(function(){
      if (XZ.flush) XZ.flush();
      var seeds = XZ.miscPresetGroups('status').map(function(g){
        return { id: g.id, name: g.name, cards: g.cards.slice() };
      });
      seeds[0].cards.splice(0, 1);
      seeds[0].cards.push('我在这组里另加的一句');
      seeds[1].name = '心情这一格';
      localStorage.removeItem('xuzika-v1');
      localStorage.setItem('xuzika-v1', JSON.stringify({ ver: 8, misc: { status: seeds } }));
      return true;
    })()`);
    await nav();
    const mig = await ev(`(function(){
      var p = XZ.miscPresetGroups('status');
      var own = XZ.miscGroups('status');
      return { off: p[0].off.slice(), name1: p[1].name,
               ownCards: own.reduce(function(a,g){return a.concat(g.cards);}, []),
               ownScope: own.length ? own[0].scope : '',
               poolHasRemoved: XZ.miscPool('status').indexOf('在发呆') >= 0,
               poolHasExtra: XZ.miscPool('status').indexOf('我在这组里另加的一句') >= 0 };
    })()`);
    ok('拆档：删掉的预设句回填成停用', mig.off.indexOf('在发呆') >= 0, JSON.stringify(mig.off));
    ok('拆档：改过的预设组名留下来了', mig.name1 === '心情这一格');
    ok('拆档：往预设组里另加的句子搬进我的添加（公用）',
      mig.ownCards.indexOf('我在这组里另加的一句') >= 0 && mig.ownScope === 'public', JSON.stringify(mig.ownCards));
    ok('拆档后池子：不再抽到删掉的、抽得到搬过来的',
      mig.poolHasRemoved === false && mig.poolHasExtra === true);

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
