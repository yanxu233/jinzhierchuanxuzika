/* ===========================================================
   _smoke_lib_tidy.cjs — 字卡库四项优化（2026-11-28 用户拍板「1 2 3 4」）
   1 跨书搜索：这本搜不到时看另一本（#libCross 一键切书续搜，保留搜索词）
   2 组详情返回：顶栏返回与安卓返回手势（XZ.backIntercept）在组里先回列表，
     不把人扔出字卡库
   3 添加框沉底：.lib-add sticky 贴底，进组即可添话
   4 列表密度：.lib-row 上下内距 9px / 行距 2px（字号不动，v156 底线守住）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8817;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-libtidy-' + Date.now());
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      const okc = await ev("typeof XZ==='object'&&!!document.querySelector('.view.cx')").catch(() => false);
      if (okc) { await sleep(500); break; }
      await sleep(150);
    }
    for (let i = 0; i < 100; i++) {
      const gone = await ev(`!document.getElementById('boot') || (document.getElementById('boot').classList.contains('boot--out') && getComputedStyle(document.getElementById('boot')).pointerEvents==='none')`).catch(() => true);
      if (gone) break;
      await sleep(200);
    }

    /* 造数据：公用两本 + 专属一本（专属卡内容在公用书搜不到） */
    await ev(`(function(){
      var g1 = XZ.newGroup({ name: '晚安话', category: '主字卡', scope: 'public' });
      XZ.addCards(g1.id, ['今天也要好好睡觉呀', '做个好梦']);
      var g2 = XZ.newGroup({ name: '早安', category: '主字卡', scope: 'public' });
      XZ.addCards(g2.id, ['早上好呀']);
      var g3 = XZ.newGroup({ name: '专属悄悄话', category: '主字卡', scope: 'own', contactId: XZ.contactId() });
      XZ.addCards(g3.id, ['这是只说给你听的话', '小秘密糖']);
      return XZ.groups().length;
    })()`);

    const goCards = async () => {
      await ev(`XZ.go('cards')`);
      for (let i = 0; i < 60; i++) {
        const okc = await ev(`!!document.querySelector('#libBody')`).catch(() => false);
        if (okc) break;
        await sleep(100);
      }
      await sleep(300);
    };

    console.log('\n=== 1. 跨书搜索 ===');
    await goCards();
    await ev(`(function(){
      document.querySelector('[data-act="search"]').click();
      var i = document.querySelector('#libSearchInput');
      i.value = '小秘密糖';                     /* 只在专属那本里 */
      i.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      return 1;
    })()`);
    await sleep(350);
    const empty = await ev(`(function(){
      return {
        empty: !!document.querySelector('#libBody .empty'),
        emptyText: (document.querySelector('#libBody .empty') || {}).textContent || '',
        cross: !!document.querySelector('#libCross'),
        crossText: (document.querySelector('#libCross') || {}).textContent || ''
      };
    })()`);
    ok('公用书搜专属卡给空态', empty.empty && /这一本里没有/.test(empty.emptyText), empty.emptyText || '');
    ok('空态给跨书指路钮', empty.cross === true, empty.crossText);
    await ev(`document.querySelector('#libCross').click()`);
    await sleep(350);
    const crossed = await ev(`(function(){
      var rows = Array.prototype.map.call(document.querySelectorAll('#libBody .lib-row'), function (r) { return r.textContent; });
      var book = (document.querySelector('#libBook') || {}).textContent || '';
      return { rows: rows, book: book, q: document.querySelector('#libSearchInput').value };
    })()`);
    ok('一键切到专属书出结果（搜索词保留）', /专属悄悄话/.test(crossed.rows.join('')) && crossed.q === '小秘密糖',
       'rows=' + JSON.stringify(crossed.rows));

    console.log('\n=== 2. 组详情返回 ===');
    /* 进组详情 */
    await ev(`(function(){
      document.querySelector('#libSearchClear').click();
      document.querySelector('#libBody .lib-row').click();
      return 1;
    })()`);
    await sleep(300);
    const inGroup = await ev(`({
      gid: !!document.querySelector('#lgBack'),
      name: (document.querySelector('#lgName') || {}).value || ''
    })`);
    ok('进到组详情', inGroup.gid === true && !!inGroup.name, inGroup.name);
    const hookGroup = await ev(`(function(){
      var f = XZ.backIntercept ? XZ.backIntercept() : null;
      return { hasFn: typeof f === 'function' };
    })()`);
    ok('组详情态返回拦截有层', hookGroup.hasFn === true);
    await ev(`document.querySelector('[data-go]').click()`);
    await sleep(300);
    const backToList = await ev(`({
      stillCards: location.hash.indexOf('#/cards') === 0,
      list: !!document.querySelector('#libCats'),
      group: !document.querySelector('#lgBack')
    })`);
    ok('组详情按顶栏返回→回列表（不出字卡库）', backToList.stillCards && backToList.list && backToList.group,
       JSON.stringify(backToList));
    const hookList = await ev(`(function(){ return XZ.backIntercept ? (XZ.backIntercept() === null) : false; })()`);
    ok('列表态返回拦截无层', hookList === true);
    /* backnav step() 集成：源码里排在路由之前 */
    const src = fs.readFileSync(path.join(ROOT, 'js', 'backnav.js'), 'utf8');
    ok('backnav step() 查 backIntercept 且排在路由之前',
       src.indexOf('backIntercept') > 0 && src.indexOf('backIntercept') < src.indexOf("page !== 'home'"));

    console.log('\n=== 3. 添加框沉底 ===');
    /* 进一个长组（多卡），不滚动量 .lib-add 位置 */
    await ev(`(function(){
      var g = XZ.groupById((function(){
        var rows = document.querySelectorAll('#libBody .lib-row');
        return rows[0].dataset.g;
      })());
      var more = [];
      for (var i = 0; i < 30; i++) more.push('填充句 ' + i);
      XZ.addCards(g.id, more);
      document.querySelector('#libBody .lib-row').click();
      return 1;
    })()`);
    await sleep(350);
    const sticky = await ev(`(function(){
      var a = document.querySelector('.lib-add');
      var cs = getComputedStyle(a);
      var vb = document.querySelector('#libBody');
      var r = a.getBoundingClientRect();
      return { pos: cs.position, bottom: cs.bottom, bg: cs.backgroundColor,
               visBottom: Math.round(r.bottom), vh: Math.round(vb.getBoundingClientRect().height),
               vbTop: Math.round(vb.getBoundingClientRect().top),
               input: !!document.querySelector('#lgAdd') };
    })()`);
    ok('添加框 sticky 贴底', sticky.pos === 'sticky' && sticky.input === true, JSON.stringify(sticky));
    ok('一进组添加框就在视口内（不用滚）',
       sticky.visBottom > 0 && sticky.visBottom <= sticky.vbTop + sticky.vh + 2,
       'visBottom=' + sticky.visBottom + ' 视口底=' + (sticky.vbTop + sticky.vh));
    ok('添加框有底色（内容滚过不穿字）', sticky.bg !== 'rgba(0, 0, 0, 0)', sticky.bg);

    console.log('\n=== 4. 列表密度 ===');
    await ev(`document.querySelector('#lgBack').click()`);
    await sleep(300);
    const dense = await ev(`(function(){
      var r = document.querySelector('#libBody .lib-row');
      var cs = getComputedStyle(r);
      return { pt: cs.paddingTop, pb: cs.paddingBottom, rg: cs.rowGap, h: Math.round(r.getBoundingClientRect().height) };
    })()`);
    ok('行内距 11px（v554 去行线后靠留白分段，字号没动）', dense.pt === '11px' && dense.pb === '11px', JSON.stringify(dense));
    ok('行距 2px', dense.rg === '2px', dense.rg);

    console.log('\n=== 5. 返回列表滚动位置 ===');
    /* 深处进组 → 顶栏返回 → 位置还在（2026-11-28 体检实抓后修的） */
    await ev(`(function(){
      for (var i = 0; i < 12; i++) {
        var g = XZ.newGroup({ name: '滚动组' + (i < 10 ? '0' : '') + i, category: '主字卡', scope: 'public' });
        XZ.addCards(g.id, ['滚动测试第 ' + i + ' 组']);
      }
      return XZ.groups().length;
    })()`);
    /* 前面几节把书切到了专属——公用书造的组要切回公用才看得见 */
    await ev(`(function(){
      var t = document.querySelector('.lib-tab[data-s="public"]');
      if (t && !t.classList.contains('on')) t.click();
      return 1;
    })()`);
    await sleep(300);
    await sleep(350);
    const sc = await ev(`(function(){
      var vb = document.querySelector('#libBody');
      var rows = document.querySelectorAll('#libBody .lib-row');
      if (rows.length < 4) return -1;
      vb.scrollTop = 600;          /* 列表矮时会钳到 maxScroll——记实际值 */
      var real = Math.round(vb.scrollTop);
      rows[rows.length - 3].click();
      return real;
    })()`);
    await sleep(300);
    await ev(`document.querySelector('[data-go]').click()`);
    await sleep(300);
    const backSc = await ev(`Math.round(document.querySelector('#libBody').scrollTop)`);
    ok('深处进组返回后滚动位置保留（' + sc + '→' + backSc + '）', sc > 0 && backSc >= sc - 50, 'scrollTop=' + backSc);

    console.log('\n=== E. JS 异常 ===');
    ok('无 JS 异常', errors.length === 0, errors.join(' | ').slice(0, 300));

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + e.message);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
