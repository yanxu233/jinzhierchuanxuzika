/* ===========================================================
   _probe_cards_mgr.cjs — 字卡库分组管理复现探针
   用户报：无法创建字卡分组／无法批量移动字卡到分组／无法管理分组与字卡。
   量：
   1. #/cards 页面挂载（列表、#libNew、顶栏 ⋯ 在位）+ 全程 JS 异常收集
   2. 新建分组：#libNew → sheet → 填组名 → 建好 → data.groups 增、进组
   3. 组内加卡：#lgAdd → 加进去 → 卡出现
   4. 多选移出：先建目标组 → 多选 → 点卡 → 移出 → 卡换组、源组减
   5. ⋯ 菜单里的「新建分组」入口
   6. 组设置 sheet、删组
   跑法：node tools/_probe_cards_mgr.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8791;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cards-mgr-' + Date.now());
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
    '--no-proxy-server', '--disable-extensions',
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
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0)
      || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' +
          String((d && d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error :: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(200);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      await send('Page.navigate', { url: BASE + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); break; }
        await sleep(150);
      }
      if (hash && hash !== '#/home') {
        await ev(`XZ.go(${JSON.stringify(hash.replace(/^#\//, ''))})`);
        await sleep(400);
      }
    };
    const gN = () => ev('(window.XZ && XZ.data && Array.isArray(XZ.data.groups)) ? XZ.data.groups.length : -1');
    const gCards = (name) => ev(`(function(){var g=(XZ.data.groups||[]).filter(function(x){return x.name==${JSON.stringify(name)}})[0];return g&&g.cards?g.cards.slice():null;})()`);

    /* ---- 1. 挂载 ---- */
    await nav('#/cards');
    ok('字卡库路由落在 #/cards', await ev('location.hash.indexOf("#/cards")>=0'));
    ok('组列表画出来（#libNew 在位）', await ev('!!document.querySelector("#libNew")'));
    ok('顶栏 ⋯ 在位', await ev('!!document.querySelector(\'[data-act="more"]\')'));
    ok('分类页签在位', await ev('document.querySelectorAll("#libCats button").length>0'));
    const g0 = await gN();

    /* ---- 2. 新建分组 ---- */
    await click('#libNew');
    ok('新建分组 sheet 弹出', await ev('!!document.querySelector(".ov .sheet")'));
    ok('sheet 里有组名输入框', await ev('!!document.querySelector("#ngName")'));
    await ev(`(function(){var i=document.querySelector("#ngName");if(!i)return false;i.value="探针组A";return true;})()`);
    await click('#ngOk');
    ok('建组后 data.groups +1（' + g0 + '→' + await gN() + '）', (await gN()) === g0 + 1);
    ok('建组后直接进组（#lgName=探针组A）', await ev('var n=document.querySelector("#lgName");!!n&&n.value==="探针组A"'));

    /* ---- 3. 组内加卡 ---- */
    await ev(`(function(){var i=document.querySelector("#lgAdd");if(!i)return false;i.value="探针句子一";return true;})()`);
    await click('#lgAddBtn');
    ok('加卡后组里有了这句', JSON.stringify(await gCards('探针组A')).indexOf('探针句子一') >= 0);
    ok('加卡后卡片区画出 .lib-card', await ev('document.querySelectorAll(".lib-card").length>=1'));
    await ev(`(function(){var i=document.querySelector("#lgAdd");if(!i)return false;i.value="探针句子二";return true;})()`);
    await click('#lgAddBtn');

    /* ---- 4. 多选移出（先建目标组 B，sheet 里才有「移过去」） ---- */
    await ev('XZ.closeSheet()');
    await sleep(150);
    await ev('XZ.newGroup({name:"探针组B",category:"主字卡",scope:"public"})');
    await ev('XZ.closeSheet()');
    await sleep(150);
    await click('[data-lg-act="multi"]');
    ok('点多选进入选择态（按钮变「完成」）', await ev('(function(){var b=document.querySelector(\'[data-lg-act="multi"]\');return !!b&&b.textContent==="完成";})()'));
    ok('移出钮在位（选中前禁用）', await ev('(function(){var b=document.querySelector(\'[data-lg-act="move"]\');return !!b&&b.disabled;})()'));
    await click('.lib-card');
    ok('点卡选中（.sel）', await ev('document.querySelectorAll(".lib-card.sel").length===1'));
    ok('选中后移出钮解禁', await ev('(function(){var b=document.querySelector(\'[data-lg-act="move"]\');return !!b&&!b.disabled;})()'));
    await click('[data-lg-act="move"]');
    ok('移出 sheet 弹出（列出目标组）', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("移过去")>=0;})()'));
    const mvBtn = await ev(`(function(){var b=document.querySelector('.ov .sheet [data-mv]');if(!b)return false;b.click();return true;})()`);
    ok('目标组行有「移过去」钮并点了', mvBtn === true);
    await sleep(300);
    const cardsA = await gCards('探针组A'), cardsB = await gCards('探针组B');
    ok('A 组清空（卡移走了）', Array.isArray(cardsA) && cardsA.length === 0, JSON.stringify(cardsA));
    ok('B 组收到 2 张', Array.isArray(cardsB) && cardsB.length === 2, JSON.stringify(cardsB));
    ok('移动后回组列表', await ev('!!document.querySelector("#libNew")'));
    ok('列表里两枚组行都在', await ev('document.querySelectorAll(".lib-row").length===2'));

    /* ---- 5. ⋯ 菜单的新建入口 ---- */
    await click('[data-act="more"]');
    ok('⋯ sheet 弹出且有「新建」行', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("新建")>=0;})()'));
    await click('.ov .sheet [data-a="new"]');
    ok('⋯→新建 sheet 弹出（#ngName）', await ev('!!document.querySelector("#ngName")'));
    await ev(`(function(){var i=document.querySelector("#ngName");if(!i)return false;i.value="探针组C";return true;})()`);
    await click('#ngOk');
    ok('⋯入口也能建组（探针组C 在账上）', (await ev('(XZ.data.groups||[]).some(function(g){return g.name==="探针组C"})')) === true);

    /* ---- 6. 组设置 + 删组 ---- */
    await ev('XZ.closeSheet()');
    await sleep(150);
    const rowC = await ev(`(function(){var rs=[].slice.call(document.querySelectorAll(".lib-row"));var r=rs.filter(function(x){var n=x.querySelector(".n");return n&&n.textContent==="探针组C"})[0];if(!r)return false;r.click();return true;})()`);
    ok('进探针组C', rowC === true);
    await sleep(250);
    await click('#lgSet');
    ok('组设置 sheet 弹出', await ev('(function(){var o=document.querySelector(".ov .sheet");return !!o&&o.textContent.indexOf("这一组的设置")>=0;})()'));
    await click('#gsDel');
    await sleep(150);
    await click('.confirm [data-r="1"]');
    await sleep(250);
    ok('删组后 C 从账上消失', (await ev('(XZ.data.groups||[]).some(function(g){return g.name==="探针组C"})')) === false);

    /* ---- 异常汇总 ---- */
    const realErr = errors.filter(function (e) { return e.indexOf('favicon') < 0; });
    ok('全程无 JS 异常', realErr.length === 0, realErr.slice(0, 4).join(' | '));

    console.log('\n===== ' + pass + ' PASS / ' + fail + ' FAIL =====');
  } catch (e) {
    console.log('BOOT FAIL: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
