/* ===========================================================
   _smoke_lib_undo_copy_search.cjs — 字卡库三件（2026-12-03）
   用户选了这三件优化：
     ① 搜索：重库防抖 + 结果先摊 80 条、「显示更多」往后接；
     ② 删卡 / 删组 / 移出后可「撤销」；
     ③ 单句面板与多选都能「复制到别组」（源组不动）。
   跑：node tools/_smoke_lib_undo_copy_search.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8969;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-libucs-' + Date.now());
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
    await send('Page.navigate', { url: BASE + '?_ms=libucs#/home' });
    for (let i = 0; i < 100; i++) {
      const okc = await ev("typeof XZ==='object'&&!!document.querySelector('.view.cx')").catch(() => false);
      if (okc) { await sleep(500); break; }
      await sleep(150);
    }
    for (let i = 0; i < 80; i++) {
      const gone = await ev(`!document.getElementById('boot') || (document.getElementById('boot').classList.contains('boot--out') && getComputedStyle(document.getElementById('boot')).pointerEvents==='none')`).catch(() => true);
      if (gone) break;
      await sleep(200);
    }

    console.log('\n=== A. 造库（505 张，够触发重库防抖） ===');
    const seed = await ev(`(function(){
      XZ.groups().slice().forEach(function(g){ XZ.delGroup(g.id); });
      function mk(name, cards, cat){
        var g = XZ.newGroup({name:name, category:cat||'主字卡', scope:'public'});
        if (cards && cards.length) XZ.addCards(g.id, cards);
        return g.id;
      }
      var ids = {
        a: mk('甲册', ['甲一','甲二','甲三','甲四']),
        b: mk('乙册', ['乙一']),
        c: mk('丙册', []),
        big: mk('晚安大库', (function(){ var a=[]; for(var i=0;i<500;i++) a.push('晚安第'+i+'句'); return a; })())
      };
      window.__ids = ids;
      return {a:ids.a,b:ids.b,c:ids.c,big:ids.big,total:XZ.groups().reduce(function(n,g){return n+g.cards.length;},0)};
    })()`);
    ok('505 张、四本主字卡册', seed.total === 505, JSON.stringify(seed));

    const goCards = async () => {
      await ev(`(function(){var b=document.querySelector('#lgBack');if(b){b.click();return true;}return false;})()`);
      await sleep(120);
      await ev(`XZ.go('home')`);
      await sleep(160);
      await ev(`XZ.go('cards')`);
      for (let i = 0; i < 60; i++) {
        if (await ev(`!!document.querySelector('#libBody')`).catch(() => false)) break;
        await sleep(100);
      }
      await sleep(160);
    };
    const openGroup = async (gid) => {
      await goCards();
      const cat = await ev(`(function(){var g=XZ.groupById(${JSON.stringify(gid)});return g?g.category:'';})()`);
      await ev(`(function(){var b=document.querySelector('#libBody [data-c="${cat}"]');if(b)b.click();return true;})()`);
      await sleep(150);
      const hit = await ev(`(function(){
        var rows=document.querySelectorAll('#libBody .lib-row');
        for(var i=0;i<rows.length;i++){ if(rows[i].dataset.g===${JSON.stringify(gid)}){rows[i].click();return true;} }
        return false;
      })()`);
      if (!hit) throw new Error('openGroup 没找到行 ' + gid);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#libBody .lib-cards')`).catch(() => false)) break;
        await sleep(100);
      }
      await sleep(120);
    };
    const confirmYes = async () => {
      await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return true;})()`);
      await sleep(280);
    };
    const clickObj = async (sel) => ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
    const cardsOf = async (gid) => ev(`(function(){var g=XZ.groupById(${JSON.stringify(gid)});return g?g.cards.slice():null;})()`);

    console.log('\n=== B. 搜索：重库防抖 + 先摊 80 条 + 显示更多 ===');
    await goCards();
    await clickObj('[data-act="search"]');
    await ev(`(function(){var e=document.querySelector('#libSearchInput');e.value='晚安';e.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
    await sleep(40);
    const early = await ev(`document.querySelectorAll('#libBody .lib-search-row').length`);
    ok('防抖窗口里还没画结果（40ms）', early === 0, String(early));
    await sleep(260);
    const s1 = await ev(`(function(){
      var b=document.body;
      var more=document.querySelector('#libMore');
      return {rows:document.querySelectorAll('#libBody .lib-search-row').length,
              first:(document.querySelector('#libBody .lib-row .n')||{}).textContent||'',
              stamp:(document.querySelector('#libBody .lib-stamp')||{}).textContent||'',
              more:more?more.textContent:'', nodes:document.querySelectorAll('#libBody *').length};
    })()`);
    ok('防抖后先画 80 条（500 命中）', s1.rows === 80, JSON.stringify(s1));
    ok('组名命中置顶（晚安大库在第一行）', s1.first === '晚安大库', JSON.stringify(s1.first));
    ok('抬头写「命中 500 · 先显示 80」', /命中 500/.test(s1.stamp) && /先显示 80/.test(s1.stamp), s1.stamp);
    ok('「显示更多」报剩余 420', /还有 420/.test(s1.more), s1.more);
    ok('DOM 节点压到 1500 以内（不是三万）', s1.nodes < 1500, String(s1.nodes));
    await clickObj('#libMore');
    await sleep(120);
    const s2 = await ev(`(function(){
      var more=document.querySelector('#libMore');
      return {rows:document.querySelectorAll('#libBody .lib-search-row').length, more:more?more.textContent:''};
    })()`);
    ok('点一次接到 160 条、剩余 340', s2.rows === 160 && /还有 340/.test(s2.more), JSON.stringify(s2));
    /* 点一条搜索结果能进组，搜索词自动清掉 */
    await ev(`(function(){var b=document.querySelector('#libBody .lib-search-row');if(b)b.click();return true;})()`);
    await sleep(300);
    const entered = await ev(`(function(){
      var g=XZ.groupById(window.__ids.big);
      return {cards:!!document.querySelector('#libBody .lib-cards'), inBig:document.querySelector('#libBody .lib-name')?document.querySelector('#libBody .lib-name').value===g.name:false,
              q:document.querySelector('#libSearchInput').value};
    })()`);
    ok('点结果进那一组、搜索词清空', entered.cards === true && entered.q === '', JSON.stringify(entered));

    console.log('\n=== C. 单句删除的撤销 ===');
    await openGroup(seed.a);
    await ev(`(function(){var c=document.querySelector('#libBody .lib-card[data-i="1"]');if(c)c.click();return true;})()`);
    await sleep(220);
    await clickObj('#edDel');
    await sleep(150);
    await confirmYes();
    const d1 = await cardsOf(seed.a);
    const t1 = await ev(`(function(){var t=document.querySelector('.toast.has-act');return t?{tx:t.querySelector('.toast-tx').textContent,act:t.querySelector('.toast-act').textContent}:null;})()`);
    ok('删掉「甲二」', d1.length === 3 && d1.indexOf('甲二') < 0, JSON.stringify(d1));
    ok('toast 上有「撤销」', !!t1 && t1.act === '撤销', JSON.stringify(t1));
    await clickObj('.toast.has-act .toast-act');
    await sleep(320);
    const d2 = await cardsOf(seed.a);
    ok('撤销后「甲二」回到原位', d2.length === 4 && d2[1] === '甲二', JSON.stringify(d2));

    console.log('\n=== D. 移出的撤销 ===');
    await openGroup(seed.a);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(120);
    await ev(`(function(){var c=document.querySelector('#libBody .lib-card[data-i="0"]');if(c)c.click();return true;})()`);
    await sleep(100);
    await clickObj('[data-lg-act="move"]');
    await sleep(200);
    await ev(`(function(){var b=document.querySelector('[data-mv="${seed.b}"]');if(b)b.click();return true;})()`);
    await sleep(350);
    const mv1 = await ev(`(function(){return {a:XZ.groupById(window.__ids.a).cards.length,b:XZ.groupById(window.__ids.b).cards.length};})()`);
    ok('移出后甲 3 / 乙 2', mv1.a === 3 && mv1.b === 2, JSON.stringify(mv1));
    await clickObj('.toast.has-act .toast-act');
    await sleep(320);
    const mv2 = await ev(`(function(){return {a:XZ.groupById(window.__ids.a).cards.slice(),b:XZ.groupById(window.__ids.b).cards.slice()};})()`);
    ok('撤销移出：两边都回原样', mv2.a.length === 4 && mv2.b.length === 1 && mv2.b[0] === '乙一', JSON.stringify(mv2));

    console.log('\n=== E. 单句「复制到别组」 ===');
    await openGroup(seed.a);
    await ev(`(function(){var c=document.querySelector('#libBody .lib-card[data-i="0"]');if(c)c.click();return true;})()`);
    await sleep(220);
    const hasCopyTo = await ev(`!!document.querySelector('#edCopyTo')`);
    ok('单句面板有「复制到别组」', hasCopyTo === true);
    await clickObj('#edCopyTo');
    await sleep(200);
    await ev(`(function(){var b=document.querySelector('[data-mv="${seed.c}"]');if(b)b.click();return true;})()`);
    await sleep(350);
    const cp1 = await ev(`(function(){return {a:XZ.groupById(window.__ids.a).cards.length,c:XZ.groupById(window.__ids.c).cards.length,first:XZ.groupById(window.__ids.c).cards[0]};})()`);
    ok('复制：源组仍是 4 张、目标组多一张', cp1.a === 4 && cp1.c === 1 && cp1.first === '甲一', JSON.stringify(cp1));
    await clickObj('.toast.has-act .toast-act');
    await sleep(320);
    const cp2 = await ev(`XZ.groupById(window.__ids.c).cards.length`);
    ok('撤销复制：目标组回到 0 张', cp2 === 0, String(cp2));

    console.log('\n=== F. 多选「复制」 ===');
    await openGroup(seed.a);
    await ev(`document.querySelector('[data-lg-act="multi"]').click()`);
    await sleep(120);
    await ev(`(function(){var c=document.querySelector('#libBody .lib-card[data-i="2"]');if(c)c.click();return true;})()`);
    await sleep(100);
    const hasCopyBtn = await ev(`!!document.querySelector('[data-lg-act="copy"]')`);
    ok('多选条有「复制」钮', hasCopyBtn === true);
    await clickObj('[data-lg-act="copy"]');
    await sleep(200);
    await ev(`(function(){var b=document.querySelector('[data-mv="${seed.c}"]');if(b)b.click();return true;})()`);
    await sleep(350);
    const cp3 = await ev(`(function(){
      return {a:XZ.groupById(window.__ids.a).cards.length,c:XZ.groupById(window.__ids.c).cards.length,
              inGroup:!!document.querySelector('#libBody .lib-cards'),
              sel:document.querySelectorAll('#libBody .lib-card.sel').length,
              first:XZ.groupById(window.__ids.c).cards[0]};
    })()`);
    ok('多选复制：甲不动、丙 +1、仍留在组里', cp3.a === 4 && cp3.c === 1 && cp3.first === '甲三' && cp3.inGroup === true, JSON.stringify(cp3));
    ok('复制完清掉勾选', cp3.sel === 0, JSON.stringify(cp3));
    await clickObj('.toast.has-act .toast-act');
    await sleep(300);

    console.log('\n=== G. 删组的撤销 ===');
    await openGroup(seed.a);
    await clickObj('#lgSet');
    await sleep(200);
    await clickObj('#gsDel');
    await sleep(150);
    await confirmYes();
    const g1 = await ev(`(function(){return {gone:!XZ.groupById(window.__ids.a), list:!!document.querySelector('#libBody .lib-list'), toast:!!document.querySelector('.toast.has-act')};})()`);
    ok('删组后组没了、回到列表、有撤销', g1.gone === true && g1.list === true && g1.toast === true, JSON.stringify(g1));
    await clickObj('.toast.has-act .toast-act');
    await sleep(350);
    const g2 = await ev(`(function(){var g=XZ.groupById(window.__ids.a);return {back:!!g, cards:g?g.cards.slice():null};})()`);
    ok('撤销后整组连同 4 张回来', g2.back === true && g2.cards && g2.cards.length === 4 && g2.cards[1] === '甲二', JSON.stringify(g2));

    console.log('\n=== H. 零异常 ===');
    ok('全程没有脚本异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));

    console.log('\n=== 结果：' + pass + '/' + fail + ' ===');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('FATAL ' + (e && e.stack || e)); process.exit(1); });
