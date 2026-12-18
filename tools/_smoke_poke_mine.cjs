/* ===========================================================
   _smoke_poke_mine.cjs — 拍一拍面板第三本书「我的」（2026-11-21）
   跑法：node tools/_smoke_poke_mine.cjs（自起 8798 server）

   口径：拍一拍面板的「存入」去处也要有用户自己的一本——表情包面板
   「我的」（data.myStk）同款：data.myPoke，跟字卡库硬隔离，
   管理就在本书里（右上「管理」开本册管理器）。

   量这些：
   1. 硬隔离（反向对照）：字卡库里一组「拍一拍」都没有时——
      TA 抽话的旧口径 XZ.pokeGroups() 一组不剩、pokePick() 抽不出动作；
      而「我的」书里明明有句子——TA 的池子永不摸这本私账。
   2. 面板口径：pokeGroupsFor() 把「我的」组端出来（scope==='mine'）；
      开面板兜底落在有货的那本书（这里＝直接落在「我的」）。
   3. 「我的」书翻阅：chips 带张数、卡列表出我的句子、「只是拍一拍」恒在最前；
      点卡＝当场拍（kind:'poke' 落账）。
   4. 存入：存进当前选中的「我的」组、原文去重；
      「我的」书一组都没有时自动建「常用」组接住（日程字卡库同一条口径）。
   5. 本册管理器：建组/改组名/添句（一行一句、重复让开）/删句（×）/删组
      （带确认）；「管理」钮只在「我的」这一本摆，换书＝退出管理器。
   6. 空态有去处：「去添加」开管理器，不指去字卡库（这本册子不住在库里）。
   7. 持久：data.myPoke 在 load 白名单里——刷新后册子还在。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8798;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-pokemine-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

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

    const nav = async () => {
      const tok = 'pm' + Date.now() + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const openPoke = async () => {
      await ev(`XZ.push('ta', '进面板'); XZ.touch();`);
      await sleep(300);
      await ev(`(function(){var a=document.querySelector('.msg.msg-in .mav'); if(a) a.click(); return true;})()`);
      await sleep(300);
    };

    console.log('\n=== 拍一拍「我的」书（表情包同款第三本） ===');
    await nav();
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    await nav();

    /* -- 造局面：字卡库一组「拍一拍」都没有；「我的」书里放一组两句 -- */
    await ev(`(function(){
      var g = XZ.myPokeAddGroup('我的小动作');
      XZ.myPokeAddCards(g.id, ['揉了揉你的耳朵', '戳了戳你的手背']);
      XZ.touch();
      return true;
    })()`);
    await sleep(250);

    /* 1. 反向对照：TA 的池子不摸「我的」这本私账 */
    ok('【反向对照】字卡库没有「拍一拍」组时 TA 池一组不剩（pokeGroups().length===0）',
      await ev(`XZ.pokeGroups().length === 0`));
    const pickEmpty = await ev(`XZ.pokePick()`);
    ok('【反向对照】TA 主动拍抽不出动作（pokePick()===""，尽管「我的」书里有句子）',
      pickEmpty === '', '得到 ' + JSON.stringify(pickEmpty));

    /* 2. 面板口径：我的组端出来 */
    const mineG = await ev(`(function(){var gs=XZ.pokeGroupsFor();return JSON.stringify({n:gs.length,scope:gs[0]&&gs[0].scope,name:gs[0]&&gs[0].n});})()`);
    ok('面板口径 pokeGroupsFor() 把「我的」组端出来（scope=mine）',
      JSON.parse(mineG).n === 1 && JSON.parse(mineG).scope === 'mine' && JSON.parse(mineG).name === '我的小动作', mineG);

    /* 3. 开面板：兜底直接落在有货的「我的」书 */
    await openPoke();
    ok('面板开着', await ev(`!document.querySelector('#pokePanel').hidden`));
    ok('抬头有 公用/大众/专属/我的 四枚页签',
      await ev(`(function(){var b=document.querySelectorAll('#pokePanel .stk-books button');return b.length===4 && b[3].textContent==='我的';})()`));
    ok('开面板落在「我的」这本书（兜底挑有货的）',
      await ev(`(function(){var b=document.querySelector('#pokePanel .stk-books button[data-book="mine"]');return !!b && b.classList.contains('on');})()`));
    ok('「我的」是当前书时右上才有「管理」钮（公用/专属不摆）',
      await ev(`!!document.querySelector('#pokePanel [data-act="pk-mng"]')`));
    const mineChips = await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-chip')).map(function(c){return c.textContent;}).join(' | ')`);
    ok('chips 里有「我的小动作」组（带张数 2）', /我的小动作/.test(mineChips) && /2/.test(mineChips), mineChips);
    const mineList = await ev(`Array.from(document.querySelectorAll('#pokePanel .pk-list .pk-say')).map(function(s){return s.textContent;}).join('|')`);
    ok('卡列表出「我的」句子，头一条仍是「只是拍一拍」',
      mineList.indexOf('只是拍一拍') === 0 && mineList.indexOf('揉了揉你的耳朵') >= 0, mineList.slice(0, 60));

    /* 3b. 点卡＝当场拍 */
    await ev(`(function(){var c=Array.from(document.querySelectorAll('#pokePanel .pk-list .pk-i')).find(function(x){return x.textContent.indexOf('揉了揉你的耳朵')>=0;}); c.click(); return true;})()`);
    await sleep(350);
    const lastMsg = await ev(`(function(){var ms=XZ.chat().msgs;var m=ms[ms.length-1];return JSON.stringify({kind:m.kind,text:m.text,closed:document.querySelector('#pokePanel').hidden});})()`);
    ok('点「我的」卡当场拍（kind=poke、正文＝动作原文，面板收起）',
      JSON.parse(lastMsg).kind === 'poke' && JSON.parse(lastMsg).text === '揉了揉你的耳朵' &&
      JSON.parse(lastMsg).closed === true, lastMsg);

    /* 4. 存进选中的「我的」组 + 原文去重 */
    await openPoke();
    await ev(`(function(){var i=document.querySelector('#pkInput'); i.value='碰了碰你的额头'; return true;})()`);
    await ev(`(function(){document.querySelector('#pokePanel [data-act="pk-save"]').click(); return true;})()`);
    await sleep(250);
    let mineCnt = await ev(`XZ.data.myPoke[0].list.length`);
    ok('「存入」存进当前选中的「我的」组（张数 2→3）', mineCnt === 3, '得到 ' + mineCnt);
    await ev(`(function(){var i=document.querySelector('#pkInput'); i.value='碰了碰你的额头'; return true;})()`);
    await ev(`(function(){document.querySelector('#pokePanel [data-act="pk-save"]').click(); return true;})()`);
    await sleep(250);
    mineCnt = await ev(`XZ.data.myPoke[0].list.length`);
    ok('同一句再存一次不重复入库（原文去重）', mineCnt === 3, '得到 ' + mineCnt);

    /* 5. 「我的」书空时存入自动建「常用」 */
    await ev(`XZ.data.myPoke = []; XZ.touch();`);
    await ev(`(function(){var b=document.querySelector('#pokePanel .stk-books button[data-book="mine"]'); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('「我的」书空时空态有去处（「去添加」，不指去字卡库）',
      await ev(`(function(){var e=document.querySelector('#pokePanel .stk-empty');var go=document.querySelector('#pokePanel [data-act="pk-my-open"]');var lib=document.querySelector('#pokePanel [data-act="pk-manage"]');return !!e && !!go && !lib;})()`));
    await ev(`(function(){var i=document.querySelector('#pkInput'); i.value='扯了扯你的袖口'; return true;})()`);
    await ev(`(function(){document.querySelector('#pokePanel [data-act="pk-save"]').click(); return true;})()`);
    await sleep(250);
    const autoG = await ev(`(function(){var r=XZ.data.myPoke;return JSON.stringify({n:r.length,name:r[0]&&r[0].name,first:r[0]&&r[0].list[0]});})()`);
    ok('书空时「存入」自动建「常用」组接住这句',
      (function(){var o=JSON.parse(autoG);return o.n===1 && o.name==='常用' && o.first==='扯了扯你的袖口';})(), autoG);

    /* 6. 本册管理器 */
    await ev(`(function(){var b=document.querySelector('#pokePanel [data-act="pk-mng"]'); if(b) b.click(); return true;})()`);
    await sleep(250);
    ok('「管理」开本册管理器（.stk-my 在，正文换掉、底下存入行收起）',
      await ev(`!!document.querySelector('#pokePanel .stk-my') && !document.querySelector('#pkInput')`));
    ok('管理器抬头那枚「管理」变「返回」',
      await ev(`(function(){var b=document.querySelector('#pokePanel [data-act="pk-mng"]');return !!b && b.textContent==='返回';})()`));
    /* 建组 */
    await ev(`(function(){var i=document.querySelector('#pokePanel .stk-my-new .stk-my-nm'); i.value='神态'; return true;})()`);
    await ev(`(function(){var b=document.querySelector('#pokePanel [data-myact="new"]'); b.click(); return true;})()`);
    await sleep(250);
    const newG = await ev(`(function(){var r=XZ.data.myPoke;return JSON.stringify(r.map(function(g){return g.name;}));})()`);
    ok('新建组落库（常用 + 神态）且新组当场展开',
      JSON.parse(newG).join(',') === '常用,神态' &&
      await ev(`!!document.querySelector('#pokePanel .stk-my-g.open')`), newG);
    /* 改组名 */
    await ev(`(function(){var i=document.querySelector('#pokePanel .stk-my-g.open .stk-my-nm2'); i.value='神态 · 二'; return true;})()`);
    await ev(`(function(){var b=document.querySelector('#pokePanel .stk-my-g.open [data-myact="rename"]'); b.click(); return true;})()`);
    await sleep(250);
    ok('改组名落库',
      await ev(`XZ.data.myPoke[1].name === '神态 · 二'`));
    /* 添句（一行一句，重复让开） */
    await ev(`(function(){var t=document.querySelector('#pokePanel .stk-my-g.open .stk-my-tx'); t.value='眨了眨眼\\n冲你眨了眨眼\\n冲你眨了眨眼'; return true;})()`);
    await ev(`(function(){var b=document.querySelector('#pokePanel .stk-my-g.open [data-myact="addtx"]'); b.click(); return true;})()`);
    await sleep(250);
    ok('textarea 添句去重后只添新的（2 句进账，重复的让开）',
      await ev(`(function(){var g=XZ.data.myPoke[1];return g.list.length===2 && g.list[0]==='眨了眨眼' && g.list[1]==='冲你眨了眨眼';})()`));
    /* 删句（×） */
    await ev(`(function(){var x=document.querySelector('#pokePanel .stk-my-g.open .stk-my-x'); x.click(); return true;})()`);
    await sleep(250);
    ok('× 删句落库（剩 1 句）',
      await ev(`(function(){var g=XZ.data.myPoke[1];return g.list.length===1 && g.list[0]==='冲你眨了眨眼';})()`));
    /* 删组（带确认，覆写 confirm 直接放行） */
    await ev(`XZ.confirm = function(){ return Promise.resolve(true); }; 1`);
    await ev(`(function(){var b=document.querySelector('#pokePanel .stk-my-g.open [data-myact="delgroup"]'); b.click(); return true;})()`);
    await sleep(350);
    const afterDel = await ev(`(function(){return JSON.stringify(XZ.data.myPoke.map(function(g){return g.name;}));})()`);
    ok('删组落库（只剩「常用」）', JSON.parse(afterDel).join(',') === '常用', afterDel);
    /* 换书＝退出管理器 */
    await ev(`(function(){var b=document.querySelector('#pokePanel .stk-books button[data-book="public"]'); b.click(); return true;})()`);
    await sleep(250);
    ok('换书＝退出管理器（.stk-my 消失、存入行回来）',
      await ev(`!document.querySelector('#pokePanel .stk-my') && !!document.querySelector('#pkInput')`));
    ok('公用/专属书不摆「管理」钮（反向对照）',
      await ev(`!document.querySelector('#pokePanel [data-act="pk-mng"]')`));

    /* 6b. 空态的「去添加」直接开管理器 */
    await ev(`(function(){var b=document.querySelector('#pokePanel .stk-books button[data-book="mine"]'); b.click(); return true;})()`);
    await sleep(250);
    ok('「我的」书只剩「常用」一组（不空，管理器此前已退）',
      await ev(`document.querySelectorAll('#pokePanel .pk-chip').length === 1`));

    /* 7. 持久：myPoke 在 load 白名单里 */
    await ev(`XZ.flush(); 1`);
    await sleep(300);
    await ev(`location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    const persisted = await ev(`(function(){var r=(XZ.data&&XZ.data.myPoke)||[];return JSON.stringify(r.map(function(g){return g.name+':'+g.list.join('/');}));})()`);
    ok('刷新后「我的」册子还在（load 白名单）',
      JSON.parse(persisted).length === 1 && /常用/.test(persisted) && /扯了扯你的袖口/.test(persisted), persisted);

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
