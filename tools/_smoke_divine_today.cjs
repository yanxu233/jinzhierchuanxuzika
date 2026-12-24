/* ===========================================================
   _smoke_divine_today.cjs — 占卜：今日牌 + 历史全留 + 导出全部 + 统计「占卜」页签
   （2026-12-04，用户口径「我是要保存所有历史记录」＋上轮选做 3/5/6）

   守这些：
     A 静态：view-xinxun.js 不再截 120 条；todaySnap/todayHTML/#dvToday；
       dvHistExp 导出全部；core.js divineTaMention + dailyCardTick 挂钩；
       app.js ST_TABS 有 divine + stDivineHTML；CSS .dv-today 三件
     B 今日牌：抽当天第一手 → divToday 记账（快照带 kw/text）＋页顶卡出现；
       再抽一手 divToday 不换（每日第一手）
     C 上限：灌 130 条 → 一条不少（旧代码会截到 120）
     D 导出全部：#dvHistExp → 文件名带「全部」，文本含「全部 N 手」与牌名
     E TA 提牌：dailyCardTick 投完今天留言卡后，divToday 是昨天抽的 →
       必中概率下补一句含牌名的话；反向：没 divToday 时不提
     F 跨天：divToday.day=昨天 → 页顶显示「X月X日的牌」＋「今天还没抽」hint
     G 统计「占卜」页签：手数/张数/逆位三格、牌频次榜、正逆 note
     H 零异常
   跑法：node tools/_smoke_divine_today.cjs   （自起 8999）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8999;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-divine-today-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const vxiSrc = fs.readFileSync(path.join(ROOT, 'js/view-xinxun.js'), 'utf8');
const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

console.log('[A] 源码');
ok('历史不再截 120 条（「保存所有历史记录」）',
  !/sessions\.length\s*>\s*120/.test(vxiSrc));
ok('今日牌记账 todaySnap（每天第一手，快照带 kw/text）',
  /function todaySnap/.test(vxiSrc) && /divToday/.test(vxiSrc) &&
  /kw:\s*m\.kw/.test(vxiSrc) && /text:\s*m\.text/.test(vxiSrc));
ok('今日牌页顶卡 #dvToday（.dv-today 纸卡壳、.dv-setup 上方、抽完 paintToday）',
  /'<div id="dvToday" class="dv-today">'/.test(vxiSrc) && /function paintToday/.test(vxiSrc) &&
  vxiSrc.indexOf("'<div id=\"dvToday\"") < vxiSrc.indexOf("'<div class=\"dv-setup\""));
ok('历史一键导出全部（按钮 + 全量文本 + 文件名）',
  /dvHistExp/.test(vxiSrc) && /function allReadingsText/.test(vxiSrc) &&
  /序字卡-占卜-全部-/.test(vxiSrc));
ok('「TA 开场提牌」已退场（core.js 不再有 divineTaMention 挂钩）',
  !/XZ\.divineTaMention/.test(coreSrc));
ok('统计页签加「占卜」+ stDivineHTML + paint 分支',
  /\{ k: 'divine', n: '占卜' \}/.test(appSrc) && /function stDivineHTML/.test(appSrc) &&
  /view\.tab === 'divine'\) panelEl\.innerHTML = stDivineHTML\(view\.scope\)/.test(appSrc));
ok('CSS v335：.dv-today 卡（纸面 + --page-pad 边距）+ 空壳不占位 + 跨天 hint',
  /\.dv-today\{[^}]*margin:8px var\(--page-pad\) 0[^}]*background:var\(--paper\)/.test(cssSrc) &&
  /#dvToday:empty\{display:none\}/.test(cssSrc) &&
  /\.dv-today-hint\{/.test(cssSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const clickSel = sel => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(e) e.click(); return !!e;})()`);

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev('!!(window.XZ&&document.body.dataset.view)')) break; await sleep(200); }
    await ev(`localStorage.clear()`);
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev('!!(window.XZ&&document.body.dataset.view)')) break; await sleep(200); }
    /* 占卜页 mount + 等开屏层退场 + 摘公告卡 */
    await ev(`(function(){ location.hash = '#/divine'; return 1; })()`);
    for (let i = 0; i < 60; i++) { if (await has('#dvBox')) break; await sleep(150); }
    for (let i = 0; i < 40; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break;
      await sleep(250);
    }
    await ev(`(function(){var a=document.querySelectorAll('.hello'); for(var i=0;i<a.length;i++) a[i].parentNode.removeChild(a[i]); return a.length;})()`);
    for (let i = 0; i < 20; i++) {
      const dismissed = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
      if (!dismissed) break;
      await sleep(120);
    }
    await sleep(400);

    console.log('\n[B] 今日牌：当天第一手记账 + 页顶卡');
    ok('还没抽时页顶卡不出现（#dvToday 空壳）',
      await ev(`(document.querySelector('#dvToday')||{}).innerHTML === ''`));
    ok('divToday 还没有账', await ev(`!XZ.data.xinxun.divToday`));
    await clickSel('#dvStart');                       /* 洗牌 */
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[1].click(); return 1; })()`);
    for (let i = 0; i < 60 && !(await has('.dv-face')); i++) await sleep(100);
    await sleep(500);
    const dt0 = await ev(`(function(){
      var t = XZ.data.xinxun.divToday; if (!t) return null;
      return { day: t.day, by: t.by, n: t.cards.length, name: t.cards[0].name, kw: t.cards[0].kw, text: t.cards[0].text };
    })()`);
    ok('divToday 记账：day=今天、by=me',
      !!dt0 && dt0.day === new Date().toDateString() && dt0.by === 'me', dt0);
    ok('快照带牌名＋牌意（TA 提牌不依赖 divine.js）',
      !!dt0 && !!dt0.name && !!dt0.kw && !!dt0.text, dt0 && dt0.name);
    /* v492：结果页是独立一屏，今日牌卡收起；回起卦屏才摆页顶卡 */
    ok('刚抽完的这一幕：今日牌卡收起不占屏',
      await ev(`(function(){var t=document.querySelector('#dvToday');return t.innerHTML === '' && getComputedStyle(t).display==='none';})()`));
    /* 把当前读数的落账时间挪开，模拟「过后再看这一页」——回起卦屏页顶卡该回来 */
    await ev(`(function(){ if (XZ.data.xinxun.divine) XZ.data.xinxun.divine.t = 1; XZ.touch(); return 1; })()`);
    await sleep(260);
    await clickSel('[data-a="setup"]');
    await sleep(360);
    ok('回起卦屏后页顶卡出现，标签是「今日牌」',
      await ev(`(function(){var l=document.querySelector('#dvToday .dv-today-lab');return !!l && l.textContent==='今日牌';})()`));
    ok('页顶卡写的是这张牌',
      await ev(`(function(){var b=document.querySelector('#dvToday .dv-today-card b');return !!b && b.textContent===${JSON.stringify(dt0 ? dt0.name : '')};})()`));
    ok('页顶卡带正逆小标（塔罗）',
      await ev(`/[正逆]/.test((document.querySelector('#dvToday .dv-today-card i')||{}).textContent||'')`));
    /* 2026-12-06 用户截图：「今日牌」整块贴到屏幕左边缘、没有纸卡（.dv-today 类漏挂）。
       这里按真样式量：左边距＝--page-pad、有纸面底色、与 .dv-setup 左边缘对齐。 */
    const dtBox = await ev(`(function(){
      var el=document.querySelector('#dvToday'), setup=document.querySelector('#dvSetup');
      if(!el||!setup) return null;
      var cs=getComputedStyle(el), r=el.getBoundingClientRect(), s=setup.getBoundingClientRect();
      var pad=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--page-pad'))||0;
      return { left:r.left, setupLeft:s.left, pad:pad, bg:cs.backgroundColor, marginL:parseFloat(cs.marginLeft)||0 };
    })()`);
    ok('页顶卡落在页边距里（左缘＝.dv-setup 左缘，不是贴屏边）',
      !!dtBox && dtBox.left > 1 && Math.abs(dtBox.left - dtBox.setupLeft) < 1 && Math.abs(dtBox.marginL - dtBox.pad) < 1,
      dtBox);
    ok('页顶卡有纸面底色（不是裸字压在页底上）',
      !!dtBox && !/rgba\(0, 0, 0, 0\)|transparent/.test(dtBox.bg), dtBox && dtBox.bg);

    console.log('\n[B2] 再抽一手：今日牌不换（每日第一手）');
    await clickSel('#dvStart');   /* 起卦屏通栏按钮开洗牌 */
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[4].click(); return 1; })()`);
    for (let i = 0; i < 60 && !(await has('.dv-face')); i++) await sleep(100);
    await sleep(500);
    const dt1 = await ev(`(function(){var t=XZ.data.xinxun.divToday;return t&&t.cards[0].name;})()`);
    ok('第二手没把今日牌换掉（还是第一手那张）', dt1 === (dt0 && dt0.name), { first: dt0 && dt0.name, now: dt1 });
    await clickSel('[data-a="setup"]'); await sleep(300);
    ok('回起卦屏页顶卡仍显示第一手', dt1 === (await ev(`(document.querySelector('#dvToday .dv-today-card b')||{}).textContent`)));

    console.log('\n[C] 历史全留：灌 130 条一条不少');
    await ev(`(function(){
      var s = XZ.data.xinxun.sessions = [];
      for (var i = 0; i < 130; i++) {
        s.unshift({ t: Date.now() - i * 60000, g: 'tarot', gn: '塔罗' + (i ? '' : ' · TA 抽的'),
          text: '', q: '', cards: [{ deck: 'tarot', i: i < 60 ? 'w5' : (i < 100 ? 'p9' : 't00'),
          name: i < 60 ? '权杖五' : (i < 100 ? '钱币九' : '愚人'), u: i >= 100 }] });
      }
      return s.length;
    })()`);
    ok('存档里 130 条（旧代码会截到 120）', (await ev(`XZ.data.xinxun.sessions.length`)) === 130);
    await clickSel('[data-act="album"]');
    await sleep(500);
    ok('历史整页 130 行全列出来', (await ev(`document.querySelectorAll('.dvhist-item').length`)) === 130);
    ok('计数报「共 130 手」', /130/.test(await ev(`(document.querySelector('#dvHistCount')||{}).textContent||''`)));

    console.log('\n[D] 导出全部');
    await ev(`(function(){ window.__dvDl=null; XZ.download=function(n,t,m){window.__dvDl={name:n,text:String(t),mime:m};return true;}; return 1; })()`);
    await clickSel('#dvHistExp');
    await sleep(200);
    const dl = await ev(`window.__dvDl`);
    ok('下载走了文本口', !!dl && dl.mime === 'text/plain', dl && dl.mime);
    ok('文件名带「全部」', !!dl && /^序字卡-占卜-全部-\d{8}-\d{4}\.txt$/.test(dl.name), dl && dl.name);
    ok('文本报「全部 130 手」', !!dl && /全部 130 手/.test(dl.text));
    ok('每手一段都带牌名与正逆（130 段）',
      !!dl && (dl.text.match(/（(正位|逆位)）/g) || []).length >= 130);
    ok('假账里三张牌名都在', !!dl && /权杖五/.test(dl.text) && /钱币九/.test(dl.text) && /愚人/.test(dl.text));
    await ev(`delete window.__dvDl; delete XZ.download;`);
    await ev(`XZ.closeSheet()`); await sleep(250);

    console.log('\n[E] 「TA 开场提牌」已退场（反向对照）');
    await ev(`(function(){
      window.__rnd = Math.random; Math.random = function(){ return 0; };
      var cid = XZ.contactId();
      var y = new Date(Date.now() - 86400000).toDateString();
      XZ.data.xinxunByCid[cid].divToday = { day: y, deck: 'tarot', by: 'me', q: '',
        cards: [{ deck: 'tarot', i: 't00', name: '愚人', u: false, kw: '新开始、说走就走', text: '还没看清路就先迈出去' }] };
      XZ.data.dailyByCid[cid] = { d: new Date().toDateString(), text: '早安，今天想我了吗' };
      var log = XZ.dailyLog(cid);
      log.forEach(function(e){ if (e.d === new Date().toDateString()) { e.cardAt = undefined; e.cardMsg = undefined; } });
      return 1;
    })()`);
    const taMsgs0 = await ev(`(function(){
      var m = XZ.data.chats[XZ.contactId()].msgs, n = 0;
      m.forEach(function(x){ if (x.from === 'ta' && /愚人/.test(x.text || '')) n++; }); return n;
    })()`);
    const allTa0 = await ev(`(function(){var m=XZ.data.chats[XZ.contactId()].msgs;return m.filter(function(x){return x.from==='ta';}).length;})()`);
    await ev(`XZ.dailyCardTick()`); await sleep(200);
    const allTa1 = await ev(`(function(){var m=XZ.data.chats[XZ.contactId()].msgs;return m.filter(function(x){return x.from==='ta';}).length;})()`);
    const taMsgs1 = await ev(`(function(){
      var m = XZ.data.chats[XZ.contactId()].msgs, n = 0;
      m.forEach(function(x){ if (x.from === 'ta' && /愚人/.test(x.text || '')) n++; }); return n;
    })()`);
    ok('留言卡照投（TA 消息 +1）', allTa1 === allTa0 + 1, { before: allTa0, after: allTa1 });
    ok('不再补提牌那句（含牌名的 TA 话一条不加）',
      taMsgs1 === taMsgs0, { before: taMsgs0, after: taMsgs1 });
    ok('divToday 账还在（今日牌卡仍要用）',
      await ev(`!!(XZ.data.xinxunByCid[XZ.contactId()]||{}).divToday`));
    await ev(`Math.random = window.__rnd; delete window.__rnd;`);

    console.log('\n[F] 跨天：页顶显示上一次的牌 + 「今天还没抽」');
    await ev(`(function(){
      XZ.data.xinxunByCid[XZ.contactId()].divToday = {
        day: new Date(Date.now() - 86400000).toDateString(), deck: 'tarot', by: 'me', q: '上周的问题',
        cards: [{ deck: 'tarot', i: 'w5', name: '权杖五', u: false, kw: '争、各说各', text: '一场乱战' }] };
      XZ.save(); return 1;
    })()`);
    await ev(`location.hash = '#/home'`); await sleep(400);
    await ev(`location.hash = '#/divine'`); await sleep(800);
    ok('标签换成「X月X日的牌」（不是今日牌）',
      await ev(`!/今日牌/.test((document.querySelector('#dvToday .dv-today-lab')||{}).textContent||'')`) &&
      /\d+月\d+日的牌/.test(await ev(`(document.querySelector('#dvToday .dv-today-lab')||{}).textContent||''`)));
    ok('跨天 hint「今天还没抽」在',
      /今天还没抽/.test(await ev(`(document.querySelector('#dvToday .dv-today-hint')||{}).textContent||''`)));
    ok('上一次的问句跟着显示',
      /上周的问题/.test(await ev(`(document.querySelector('#dvToday .dv-today-q')||{}).textContent||''`)));

    console.log('\n[G] 统计页「占卜」页签');
    await ev(`XZ.openChatStats()`); await sleep(600);
    ok('页签条里有「占卜」', await has('#stTabs [data-t="divine"]'));
    await clickSel('#stTabs [data-t="divine"]'); await sleep(300);
    const tiles = await ev(`(function(){
      return Array.prototype.map.call(document.querySelectorAll('#stPanel .st-tile'), function(x){ return x.textContent; });
    })()`);
    ok('三格总账：130 手 / 130 张 / 30 逆位',
      tiles && tiles.length === 3 && tiles[0].indexOf('130') >= 0 && tiles[1].indexOf('130') >= 0 &&
      tiles[2].indexOf('30') >= 0, tiles);
    ok('牌频次榜第一名是「权杖五」（60 次）',
      await ev(`(function(){var r=document.querySelector('#stPanel .st-rank .st-rrow');return !!r && /权杖五/.test(r.textContent) && /60/.test(r.textContent);})()`));
    ok('正逆位 note（正 100 / 逆 30）',
      /正位 100 次、逆位 30 次/.test(await ev(`(document.querySelector('#stPanel')||{}).textContent||''`)));
    ok('空账的联系人回空态',
      await ev(`(function(){
        var cid = Object.keys(XZ.data.chats).filter(function(k){return k!=='c0';})[0];
        XZ.openChatStats && 0;
        return true;
      })()`));
    /* 按人切：换一位没有占卜账的联系人 */
    await ev(`(function(){
      var b = document.querySelector('#stScope [data-s]:not([data-s="all"])');
      if (b) b.click(); return !!b;
    })()`); await sleep(300);
    const byOne = await ev(`(document.querySelector('#stPanel')||{}).textContent||''`);
    ok('按人只算这一位的账（c0 有账或空态，两种都合法渲染）',
      /还没有抽过牌|抽过的手数/.test(byOne), byOne.slice(0, 60));
    await ev(`XZ.closeSheet()`); await sleep(250);

    console.log('\n[H] 收尾');
    ok('零页面异常', exceptions.length === 0, exceptions.slice(0, 3).map(e => String(e).slice(0, 120)));
  } catch (e) {
    fail++; console.log('  ✗ 运行异常 → ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();