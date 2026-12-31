/* ===========================================================
   _probe_lib_drawer_list.cjs — 字卡库列表跟着抽屉走 探针
   跑法：node tools/_probe_lib_drawer_list.cjs（自起 8792 server）

   量这些（2026-12-07 用户口径：不同抽屉的内容要完全分开）：
   1. 切换模式：点哪只抽屉，列表就只列那只抽屉装的分组
      （整组勾的 + 挑过单卡的组都算），别的抽屉的组不出现。
   2. 分类页签的计数跟着抽屉筛，不是整本的数。
   3. 「全部」抽屉＝整本都列（兜底不筛）。
   4. 同时模式＝勾上的几只并集；「全部」开着＝不筛。
   5. 抽屉没装的分类＝空态写「在这个分类下还没有分组」；
      整只空抽屉＝空态写「抽屉还是空的」。
   6. 页脚提示写明「列表跟着抽屉走」。
   =========================================================== */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8792;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lib-dwlist-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  [' + extra + ']' : '')); }
}

(async () => {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript'
      : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));

  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const errs = [];
  try {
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page') || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable');
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitReady = async (expr) => {
      for (let i = 0; i < 80; i++) {
        const v = await ev(expr).catch(() => false);
        if (v) return true;
        await sleep(150);
      }
      return false;
    };

    /* 首开 → 清存档 → 重开（照 _smoke_drawer_tidy 的双 token 口径） */
    const tok = 'dw' + Date.now();
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    await waitReady(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
    await ev(`localStorage.clear(); 1`);
    const tok2 = tok + 'b';
    await ev(`location.search='?_ms=${tok2}'; location.hash='#/home'; location.reload(); 1`);
    await waitReady(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn, button');if(b)b.click();else c.remove();}return 1;})()`);

    /* 播种：公用书两组整组、一组只挑单卡、一组谁都不装、一组放颜文字分类 */
    const ids = await ev(`(function(){
      function mk(name, cards, cat){ var g = XZ.newGroup({name:name, category:cat||'主字卡', scope:'public'}); g.cards = cards.slice(); return g; }
      var a1 = mk('甲组一', ['甲句1','甲句2']);
      var a2 = mk('甲组二', ['甲二1']);
      var b1 = mk('乙组一', ['乙句1']);
      var c1 = mk('外组', ['外句1']);
      mk('颜文字甲', ['(=^ω^=)'], '颜文字');
      var A = XZ.drawerNew('public', '甲屉');
      XZ.drawerSet('public', A.id, { groups: [a1.id], cards: [{ g: a2.id, t: '甲二1' }] });
      var B = XZ.drawerNew('public', '乙屉');
      XZ.drawerSet('public', B.id, { groups: [b1.id] });
      var C = XZ.drawerNew('public', '丙屉');
      XZ.drawerSetMode('public', 'switch');
      XZ.drawerActivate('public', A.id);
      XZ.touch();
      return JSON.stringify({ a: A.id, b: B.id, c: C.id });
    })()`);
    const ID = JSON.parse(ids);

    /* 进字卡库 */
    await ev(`XZ.go('cards'); 1`);
    await waitReady(`!!document.querySelector('.view.lib .lib-blist')`);
    /* 抽屉条常显，不必展开（旧折叠钮已撤） */
    await ev(`(function(){ return !!document.querySelector('#libDwList .lib-dw[data-dw]'); })()`);

    const rows = () => ev(`JSON.stringify([].map.call(document.querySelectorAll('.lib-blist .lib-row .nm'), function(e){ return e.textContent.replace(/\\s+/g,'').replace(/置顶|可问/g,''); }))`).then(JSON.parse);
    const catN = () => ev(`(function(){var b=document.querySelector('#libCats button.on i'); return b?b.textContent:'';})()`);
    const emptyText = () => ev(`(function(){var e=document.querySelector('.lib-bempty'); return e?e.textContent:'';})()`);
    const chip = (dwid) => ev(`(function(){var b=document.querySelector('#libDwList .lib-dw[data-dw="${dwid}"]'); if(!b) return 'missing'; b.click(); return 'ok';})()`);

    console.log('\n[1] 切换模式 · 甲屉：只列甲屉装的组（整组＋单卡引用）');
    let r = await rows();
    ok('甲组一在列', r.indexOf('甲组一') >= 0, r.join('、'));
    ok('甲组二（单卡引用）在列', r.indexOf('甲组二') >= 0);
    ok('乙屉的组不出现', r.indexOf('乙组一') < 0);
    ok('谁都不装的组不出现', r.indexOf('外组') < 0);
    ok('主字卡页签计数跟抽屉筛（3）', (await catN()) === '3', await catN());

    console.log('\n[2] 点乙屉：列表完全换成乙屉的');
    ok('点乙屉芯片', (await chip(ID.b)) === 'ok');
    r = await rows();
    ok('只剩乙组一', r.length === 1 && r[0].indexOf('乙组一') >= 0, r.join('、'));
    ok('甲屉的组不见了', r.indexOf('甲组一') < 0 && r.indexOf('甲组二') < 0);
    ok('计数换成 1', (await catN()) === '1');

    console.log('\n[3] 点「全部」：整本都列');
    ok('点全部芯片', (await chip('all')) === 'ok');
    r = await rows();
    ok('四组都在', ['甲组一', '甲组二', '乙组一', '外组'].every(function (n) { return r.indexOf(n) >= 0; }), r.join('、'));
    ok('计数回到 5', (await catN()) === '5');

    console.log('\n[4] 同时模式（甲＋乙）：点芯片只切换当前抽屉，不关掉任何抽屉；TA 取卡仍按并集');
    await ev(`document.querySelector('#libDwMode [data-m="together"]').click(); 1`);
    await sleep(350);
    ok('进同时档：点甲屉芯片只切当前页签，列表换成甲屉的；所有抽屉仍都在同时用（没被关掉）',
      await ev(`(function(){
        var b = document.querySelector('#libDwList .lib-dw[data-dw="${ID.a}"]'); if(!b) return false; b.click(); return true;
      })()`) === true);
    await sleep(400);
    {
      const rr = await rows();
      const useAll = await ev(`[].slice.call(document.querySelectorAll('#libDwList .lib-dw[data-dw]')).every(function(x){return x.classList.contains('use');})`);
      const cur = await ev(`(function(){ var b=document.querySelector('#libDwList .lib-dw.on'); return b ? b.dataset.dw : ''; })()`);
      ok('甲屉当前：甲组一／甲组二在列，外组不出现', useAll && cur === ID.a && rr.indexOf('甲组一') >= 0 && rr.indexOf('甲组二') >= 0 && rr.indexOf('外组') < 0, rr.join('、'));
    }
    ok('TA 取卡筛（drawerFilter）在同时档按 on 并集放行（含外组）',
      await ev(`(function(){ var f = XZ.drawerFilter('c0'); var out = null; XZ.groups().forEach(function(g){ if(g.name==='外组') out = g; }); return !!(out && f(out) === true); })()`));

    console.log('\n[5] 切回切换档＋乙屉＋颜文字分类：空态写「在这个分类下还没有分组」');
    await ev(`document.querySelector('#libDwMode [data-m="switch"]').click(); 1`);
    await sleep(350);
    await ev(`document.querySelector('#libDwList .lib-dw[data-dw="${ID.b}"]').click(); 1`);
    await sleep(350);
    await ev(`document.querySelector('#libCats button[data-c="颜文字"]').click(); 1`);
    await sleep(350);
    const em1 = await emptyText();
    ok('分类空态点名抽屉', em1.indexOf('在这个分类下还没有分组') >= 0, em1);
    ok('颜文字计数 0', (await catN()) === '0');
    ok('颜文字甲也不出现（它不在乙屉里）', (await rows()).length === 0);

    console.log('\n[6] 空抽屉（丙屉）：空态写「抽屉还是空的」');
    await ev(`document.querySelector('#libCats button[data-c="主字卡"]').click(); 1`);
    await sleep(300);
    ok('点丙屉芯片', (await chip(ID.c)) === 'ok');
    await sleep(300);
    const em2 = await emptyText();
    ok('空抽屉空态', em2.indexOf('抽屉还是空的') >= 0 && em2.indexOf('管理抽屉') >= 0, em2);
    ok('列表一行都没有', (await rows()).length === 0);

    console.log('\n[7] 页脚提示');
    const hint = await ev(`(function(){var e=document.querySelector('.lib-hint'); return e?e.textContent:'';})()`);
    ok('提示写明点芯片只切换抽屉、不会关抽屉，改名在管理抽屉', hint.indexOf('点上面的抽屉芯片就是切到那只抽屉') >= 0 && hint.indexOf('不会关掉') >= 0 && hint.indexOf('改名也在里面') >= 0, hint.slice(0, 50) + '…');

    console.log('\n[8] 搜索三档：抽屉内默认，整本／三本互不干扰');
    /* 回到甲屉再搜：搜乙句（不在甲屉里）→ 空态指整本 → 跳整本命中 → 切三本 →
       回抽屉内搜甲句 → 清空搜索，列表仍跟抽屉走 */
    ok('点回甲屉', (await chip(ID.a)) === 'ok');
    const typeQ = async (t) => {
      await ev(`(function(){var i=document.querySelector('#libSearchInput'); i.value=${JSON.stringify(t)}; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`);
      await waitReady(`!!document.querySelector('.lib-qscope')`);
    };
    await typeQ('乙句');
    ok('默认范围落在抽屉内',
      (await ev(`(function(){var b=document.querySelector('.lib-qscope button.on'); return b?b.textContent:'';})()`)) === '抽屉内');
    const emS = await ev(`(function(){var e=document.querySelector('.lib-body .empty'); return e?e.textContent:'';})()`);
    ok('抽屉内空态写「这只抽屉里没有」', emS.indexOf('这只抽屉里没有') >= 0, emS);
    ok('给「去整本搜」指路钮', await ev(`!!document.querySelector('[data-qbook]')`));
    await ev(`document.querySelector('[data-qbook]').click(); 1`);
    await waitReady(`(function(){var b=document.querySelector('.lib-qscope button.on'); return b&&b.textContent==='整本';})()`);
    const st1 = await ev(`(function(){var e=document.querySelector('.lib-stamp'); return e?e.textContent:'';})()`);
    ok('整本搜到乙句', st1.indexOf('命中 1 张') >= 0, st1);
    ok('搜索词保留', (await ev(`document.querySelector('#libSearchInput').value`)) === '乙句');
    await ev(`document.querySelector('[data-qs="all"]').click(); 1`);
    await waitReady(`(function(){var b=document.querySelector('.lib-qscope button.on'); return b&&b.textContent==='三本';})()`);
    const st2 = await ev(`(function(){var e=document.querySelector('.lib-stamp'); return e?e.textContent:'';})()`);
    ok('三本也命中并标三本', st2.indexOf('命中 1 张') >= 0 && st2.indexOf('三本') >= 0, st2);
    await typeQ('甲句');
    await ev(`document.querySelector('[data-qs="dw"]').click(); 1`);
    await waitReady(`(function(){var b=document.querySelector('.lib-qscope button.on'); return b&&b.textContent==='抽屉内';})()`);
    const st3 = await ev(`(function(){var e=document.querySelector('.lib-stamp'); return e?e.textContent:'';})()`);
    ok('抽屉内搜到甲屉的两张', st3.indexOf('命中 2 张') >= 0, st3);
    await ev(`document.querySelector('#libSearchClear').click(); 1`);
    await waitReady(`!!document.querySelector('.lib-blist')`);
    const r8 = await rows();
    ok('清空搜索后列表仍跟抽屉走', r8.length === 2 && r8[0].indexOf('甲组一') >= 0, r8.join('、'));

    ok('无页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  探针中断：' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (_) {}
    try { chrome.kill(); } catch (_) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {}
    server.close();
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
