/* ===========================================================
   _smoke_takeout_page.cjs — 外卖「全屏」＝独立 #/takeout 页面
   跑法：node tools/_smoke_takeout_page.cjs（自起 8837，不占 8766）

   量这些：
   0. 聊天面板点「全屏」进真路由页，不是覆盖层（无 .wm-full / wm-full-open）；
   1. 页面顶栏、收件人纸卡、状态恢复（店 / 购物车 / 当前页）；
   2. 独立页两列大店卡与两列菜单卡、吸顶分类；
   3. 从独立页继续点店 / 加菜 / 开规格弹层；
   4. 独立页结算下单 → 落账与小票 → 回聊天；
   5. 顶栏返回 / 安卓返回键回聊天；控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8837;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-page-' + Date.now());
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
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') +
          (d && d.exception && d.exception.description ? ' :: ' + String(d.exception.description).split('\n')[0] : ''));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    const click = async (sel) => { await ev(`document.querySelector(${JSON.stringify(sel)}).click()`); await sleep(180); };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    let token = '';
    const nav = async () => {
      token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_tp=' + token + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await sleep(300);
      await ev(`(function(){var b=document.getElementById('boot'); if(b) b.remove(); return true;})()`);
      await sleep(150);
    };
    await nav();
    await ev(`localStorage.clear();localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();

    console.log('\n[0] 全屏＝独立 #/takeout 页面');
    await click('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
    ok('聊天外卖面板打开', await ev(`!!document.querySelector('#takeoutPanel')&&!document.querySelector('#takeoutPanel').hidden`));
    /* 先换一家店、加一道菜，验跳页后状态跟过去 */
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[2].click()`);
    await sleep(150);
    await ev(`document.querySelector('#takeoutPanel [data-wmrow]').click()`);
    await sleep(180);
    const before = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {shop:(p.querySelector('[data-wmshop].on')||{}).getAttribute('data-wmshop'),sum:p.querySelector('.wm-sum').textContent};})()`);
    await click('#takeoutPanel [data-act="wm-full"]');
    await sleep(500);
    const jump = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {hash:location.hash,page:!!document.querySelector('.takeout-page'),cx:!!document.querySelector('.cx'),panel:!!p&&!p.hidden,pageMode:!!p&&p.classList.contains('wm-page'),overlay:!!document.querySelector('.wm-full')||!!document.documentElement.classList.contains('wm-full-open'),pos:p?getComputedStyle(p).position:'',title:(document.querySelector('.takeout-page .tb-title')||{}).textContent||''};})()`);
    ok('点全屏进真路由页', jump.hash === '#/takeout' && jump.page && !jump.cx, JSON.stringify(jump));
    ok('不再是全屏覆盖层', jump.panel && jump.pageMode && !jump.overlay && jump.pos !== 'fixed', JSON.stringify(jump));
    ok('专用顶栏标题＝外卖', jump.title === '外卖', JSON.stringify(jump));
    ok('有收件人纸卡与返回键', await ev(`!!document.querySelector('.takeout-context')&&!!document.querySelector('.takeout-page [data-go="home"]')`));

    console.log('\n[0b] 首屏收口：顶栏是唯一标题');
    const dedupe = await ev(`(function(){
      var page=document.querySelector('.takeout-page'),p=document.querySelector('#takeoutPanel');
      var ctx=page.querySelector('.takeout-context'),first=p.querySelector('.wm-shops button');
      var intro=p.querySelector('.wm-fs-intro'),bal=page.querySelector('.takeout-context-bal');
      return {
        dupTitle:!!p.querySelector('.stk-t'),
        panelBal:!!p.querySelector('.rp-balance'),
        intro:intro?intro.textContent.trim():'',
        ctxBal:!!bal&&bal.textContent.indexOf('余额')>=0,
        segN:ctx.querySelectorAll('.takeout-to [data-wmto]').length,
        shopY:first?Math.round(first.getBoundingClientRect().top):-1
      };
    })()`);
    ok('面板头不再重复标题', dedupe.dupTitle === false, JSON.stringify(dedupe));
    ok('面板内不再单列余额行', dedupe.panelBal === false, JSON.stringify(dedupe));
    ok('引言压成一行数字', dedupe.intro.indexOf('家店') >= 0 && dedupe.intro.indexOf('今天想吃什么') < 0, JSON.stringify(dedupe));
    ok('收件人纸卡也不摆余额行', dedupe.ctxBal === false, JSON.stringify(dedupe));
    ok('点给谁两段在收件人纸卡', dedupe.segN === 2, JSON.stringify(dedupe));
    ok('第一张店卡进首屏上半（<300px）', dedupe.shopY > 0 && dedupe.shopY < 300, 'shopY=' + dedupe.shopY);

    console.log('\n[1] 状态恢复（店 / 购物车）');
    const after = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {shop:(p.querySelector('[data-wmshop].on')||{}).getAttribute('data-wmshop'),sum:p.querySelector('.wm-sum').textContent};})()`);
    ok('独立页恢复选中的店', after.shop === before.shop, before.shop + ' -> ' + after.shop);
    ok('独立页恢复购物车', after.sum === before.sum, before.sum + ' -> ' + after.sum);

    console.log('\n[2] 独立页横滑店牌 + 两列菜单');
    const geo = await ev(`(function(){var p=document.querySelector('#takeoutPanel'),sh=p.querySelector('.wm-shops'),menu=p.querySelector('.wm-menu'),cat=p.querySelector('.wm-cats');var cs=getComputedStyle(sh),ms=getComputedStyle(menu);return {shops:cs.display==='flex'&&cs.flexWrap==='nowrap',scrollable:sh.scrollWidth>sh.clientWidth+20,menu:ms.display==='grid'&&ms.gridTemplateColumns.split(' ').length===2,sticky:cat?getComputedStyle(cat).position==='sticky':false,shopW:Math.round(sh.querySelector('button').getBoundingClientRect().width),menuW:Math.round(menu.querySelector('.wm-item').getBoundingClientRect().width)};})()`);
    ok('店牌收成一条横滑带', geo.shops && geo.scrollable, JSON.stringify(geo));
    ok('菜单两列', geo.menu, JSON.stringify(geo));
    ok('分类吸顶', geo.sticky, JSON.stringify(geo));
    ok('店牌宽度贴合 emoji 小店牌（90~160px）', geo.shopW >= 90 && geo.shopW <= 160, 'shopW=' + geo.shopW);

    console.log('\n[3] 独立页继续点单');
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[1].click()`);
    await sleep(160);
    await ev(`document.querySelector('#takeoutPanel [data-wmrow]').click()`);
    await sleep(180);
    ok('独立页加菜进车', await ev(`/共\\s*[1-9]/.test(document.querySelector('#takeoutPanel .wm-sum').textContent)`));
    await ev(`document.querySelector('.takeout-context [data-wmto="me"]').click()`);
    await sleep(180);
    ok('收件人纸卡里切「自己吃」生效', await ev(`document.querySelector('.takeout-context [data-wmto="me"]').classList.contains('on')`));
    await ev(`document.querySelector('#takeoutPanel [data-wmspec]').click()`);
    await sleep(200);
    const ovInfo = await ev(`(function(){var ov=document.querySelector('.ov');if(!ov)return {none:true};var s=getComputedStyle(ov),r=ov.getBoundingClientRect();return {z:s.zIndex,pos:s.position,w:Math.round(r.width),h:Math.round(r.height)};})()`);
    ok('独立页规格弹层在上面', !!ovInfo && !ovInfo.none && Number(ovInfo.z) > 0 && ovInfo.w > 300 && ovInfo.h > 300, JSON.stringify(ovInfo));
    await ev(`XZ.closeSheet()`);
    await sleep(150);

    console.log('\n[4] 独立页结算下单');
    await click('#takeoutPanel [data-act="wm-check"]');
    /* 规格弹层收起后会重画一次面板；180ms 偶尔不够，轮询到结算页真出现。 */
    let chkOk = false;
    for (let ci = 0; ci < 12 && !chkOk; ci++) {
      chkOk = await ev(`!!document.querySelector('#takeoutPanel .wm-check')`);
      if (!chkOk) await sleep(80);
    }
    ok('进结算页', chkOk);
    ok('纸卡切「自己吃」带进结算', await ev(`/送到你这边/.test(document.querySelector('#takeoutPanel .wm-delivery').textContent)`));
    ok('结算页不再重复送到哪一段', await ev(`!document.querySelector('#takeoutPanel .wm-seg-to')`));
    await ev(`document.querySelector('#takeoutPanel #wmNote').value='少辣'`);
    await ev(`document.querySelector('#takeoutPanel #wmNote').dispatchEvent(new Event('input',{bubbles:true}))`);
    await sleep(120);
    const n0 = await ev(`(XZ.data.takeout[XZ.contactId()]||[]).length`);
    await click('#takeoutPanel [data-act="wm-place"]');
    await sleep(600);
    const n1 = await ev(`(XZ.data.takeout[XZ.contactId()]||[]).length`);
    ok('下单落账', n1 === n0 + 1, n0 + ' -> ' + n1);
    ok('下单后回聊天', await ev(`location.hash==='#/home'&&!!document.querySelector('.cx')`));
    ok('聊天里出现小票卡', await ev(`!!document.querySelector('.msg.takeout .wm-card')`));

    console.log('\n[5] 返回链');
    await ev(`XZ.go('takeout')`);
    await until(`!!document.querySelector('.takeout-page')`, 5000);
    await click('.takeout-page [data-go="home"]');
    await sleep(360);
    ok('顶栏返回落回聊天', await ev(`location.hash==='#/home'&&!!document.querySelector('.cx')`));
    await ev(`XZ.go('takeout')`);
    await until(`!!document.querySelector('.takeout-page')`, 5000);
    await ev(`window.__xzBack&&window.__xzBack()`);
    await sleep(360);
    ok('安卓返回键落回聊天', await ev(`location.hash==='#/home'&&!!document.querySelector('.cx')`));

    console.log('\n[6] 控制台');
    ok('无异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    if (ws) ws.close();
    chrome.kill('SIGKILL');
    server.kill('SIGKILL');
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
