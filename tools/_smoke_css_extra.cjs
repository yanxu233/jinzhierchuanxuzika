/* ===========================================================
   _smoke_css_extra.cjs — 自由写 CSS 的另外两处（卡片 / 其它页面）+ 页壳对照表（2026-12-08）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_css_extra.cjs
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   用户口径：「还有什么地方美化适合自由写入 css？」
   落地的三件：
     A. 卡片 CSS——气泡 CSS 被 cardBubGuard 挡在五张卡外，卡片要有自己的通道；
     B. 其它页面 CSS——按 body[data-view="页名"] 一页一份；
     C. 页壳并入现有「自己调 → 写 CSS」那只框（不开第三只框），补一张类名对照表。
   两份新账都按人各记一份（settings.look.css ← lookByCid[cid].css）。

   量这些：
   0. 静态：LOOK_GROUPS 收 css；XZ.LookCss 的 id / 五类根 / 页面作用域 / cleanCss；
      app.js 两张新卡与接线、applyLook 挂上；CSS v417 的零件在位
   1. 卡片 CSS：面板里有卡与真卡片小样；写一段 → 落账、上墙、小样当场变、
      摘要跟着变、气泡本体不受影响
   2. 按人：只改这一位 → lookByCid[cid]；别的联系人读不到
   3. 其它页面：选信箱写一段 → 样式里出现 body[data-view="letter"]；
      去这一页 → 路由跳过去、样式真生效
   4. ↺：卡片 CSS 清空＋撤销还回来，且不顺手把卡折起来
   5. 零运行时异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-css-extra-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 自由 CSS：卡片 / 其它页面（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：存储组、Two-book 口、界面与 CSS 段');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const coreSrc = src('js/core.js');
  const clSrc = src('js/custom-look.js');
  const appSrc = src('js/app.js');
  const cssSrc = src('css/muse-views.css');
  ok('LOOK_GROUPS 收下 css 组（按人各记一份）', /LOOK_GROUPS\s*=\s*\[[^\]]*'css'/.test(coreSrc));
  ok('custom-look 有 xzExtraCSS 与 XZ.LookCss', clSrc.indexOf("EXTRA_ID = 'xzExtraCSS'") >= 0 && /XZ\.LookCss\s*=/.test(clSrc));
  ok('五类卡片根齐（ask/svyc/divine/calmc/invitec）',
    /CARD_ROOT = '\.askc,\.svyc,\.divine,\.calmc,\.invitec'/.test(clSrc));
  ok('页面作用域用 body[data-view=…]', clSrc.indexOf('body[data-view="') >= 0);
  ok('总闸 syncClass 会挂/摘 xz-uc', /function syncClass\(\)/.test(clSrc) && clSrc.indexOf("classList.add('xz-uc')") >= 0);
  ok('气泡那只框的 apply 也走同一道总闸', /XZ\.CustomLook\.apply = function/.test(clSrc) && clSrc.indexOf('syncClass();') >= 0);
  ok('applyLook 末尾挂上 LookCss.apply', /XZ\.LookCss[^\n]*\.apply\(cidNow\)|XZ\.LookCss\)\s*\{\s*try\s*\{\s*XZ\.LookCss\.apply/.test(appSrc));
  ok('卡片 CSS 卡与编辑器在位', appSrc.indexOf('id="lkCardCssSec"') >= 0 && appSrc.indexOf('id="lkCardCss"') >= 0);
  ok('卡片小样是一张真提问卡（.askc）', appSrc.indexOf('class="msg-bubble askc"') >= 0);
  ok('其它页面：下拉 + 编辑器 + 去这一页',
    appSrc.indexOf('id="lkPgCssSel"') >= 0 && appSrc.indexOf('id="lkPgCss"') >= 0 && appSrc.indexOf('id="lkPgGo"') >= 0);
  ok('页壳对照表在「自己调」里（.cx-hero/.composer/.atmo）',
    appSrc.indexOf('id="ucWhatB"') >= 0 && appSrc.indexOf('.cx-hero') >= 0 && appSrc.indexOf('.composer') >= 0 && appSrc.indexOf('.atmo') >= 0);
  ok('CSS v417：小样/胶囊/下拉的零件在位',
    cssSrc.indexOf('v417 · 自由 CSS') >= 0 && cssSrc.indexOf('.lk-cc-pv') >= 0 && cssSrc.indexOf('.lk-pgsel') >= 0 && cssSrc.indexOf('.uc-what-t') >= 0);
  ok('页面作用域用前缀（子页也覆盖）', clSrc.indexOf('body[data-view^="') >= 0);
  ok('五张卡小样都在（ask/svyc/divine/calmc/invitec）',
    ['ask', 'svyc', 'divine', 'calmc', 'invitec'].every(function (k) {
      return appSrc.indexOf('data-cc-kind="' + k + '"') >= 0;
    }));
  ok('每页类名清单（PG_HINT）在位', appSrc.indexOf('var PG_HINT') >= 0 && appSrc.indexOf("'.lib-tab'") >= 0);
  ok('结构坏掉的一段整段不上墙（不拖累后面的规则）',
    clSrc.indexOf("cssWarn(g.card, 'card')") >= 0 && clSrc.indexOf("cssWarn(g.pages[v], 'page')") >= 0);
  ok('写错提示口 LookCss.warn 与两个提示行',
    clSrc.indexOf('warn: cssWarn') >= 0 && appSrc.indexOf('id="lkCcWarn"') >= 0 && appSrc.indexOf('id="lkPgWarn"') >= 0);
  ok('CSS v418：小样切换/胶囊选中/警示色',
    cssSrc.indexOf('v418 · 自由 CSS') >= 0 && cssSrc.indexOf('.lk-cc-one.is-on') >= 0 && cssSrc.indexOf('.lk-csswarn') >= 0);

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async (hash) => {
      const tok = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + tok + (hash || '#/chuanxun') });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(300);
    const cid = await ev(`XZ.contactId()`);

    /* 开面板：气泡页（带卡片 CSS 那张卡） */
    await ev(`XZ.openBeautySettings('bub')`);
    await sleep(420);
    const has = await ev(`(function(){
      var sec=document.querySelector('#lkCardCssSec');
      var card=document.querySelector('.lk-card[data-card="cardcss"]');
      return {sec:!!sec, card:!!card, ta:!!document.querySelector('#lkCardCss'),
        chips:document.querySelectorAll('[data-cc-snip]').length,
        pv:!!document.querySelector('.lk-cc-pv .msg-bubble.askc')};})()`);
    ok('气泡页有「卡片 CSS」卡与编辑器', has.sec && has.card && has.ta, JSON.stringify(has));
    ok('五枚卡片名 + 一张真卡片小样', has.chips === 5 && has.pv, JSON.stringify(has));

    /* ---------- [1] 卡片 CSS 上墙 ---------- */
    console.log('\n[1] 卡片 CSS：落账 → 上墙 → 小样当场变');
    const before = await ev(`(function(){
      var b=document.querySelector('.msg-bubble:not(.askc)');
      return {bub:b?getComputedStyle(b).borderRadius:'', pv:getComputedStyle(document.querySelector('.lk-cc-pv .msg-bubble.askc')).borderRadius};})()`);
    await ev(`(function(){var t=document.querySelector('#lkCardCss');
      t.value='.askc{border-radius:10px}\\n.askc-q{letter-spacing:2px}';
      t.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(260);
    const after = await ev(`(function(){
      var b=document.querySelector('.msg-bubble:not(.askc)');
      var sum=document.querySelector('.lk-card[data-card="cardcss"] .lk-card-s[data-sum="cardcss"]');
      var tag=document.getElementById('xzExtraCSS');
      return {card:(XZ.LookCss.of(XZ.contactId())||{}).card||'',
        pv:getComputedStyle(document.querySelector('.lk-cc-pv .msg-bubble.askc')).borderRadius,
        lsp:getComputedStyle(document.querySelector('.lk-cc-pv .askc-q')).letterSpacing,
        bub:b?getComputedStyle(b).borderRadius:'',
        sum:sum?sum.textContent:'', tag:!!tag, css:tag?tag.textContent:''};})()`);
    ok('卡片 CSS 落账了', after.card.indexOf('border-radius:10px') >= 0, after.card.slice(0, 40));
    ok('小样当场变（圆角 10px）', after.pv === '10px', String(after.pv));
    ok('小样里的题面也吃到（字距 2px）', after.lsp === '2px', String(after.lsp));
    ok('气泡本体不受影响', after.bub === before.bub, before.bub + ' → ' + after.bub);
    ok('卡片头摘要改「自己写的 · N 行」', /自己写的 · 2 行/.test(after.sum), after.sum);
    ok('样式表里带 .lk-cc-pv 与卡片根', after.tag && after.css.indexOf('.lk-cc-pv') >= 0 && after.css.indexOf('.askc') >= 0);

    /* ---------- [2] 按人各一份 ---------- */
    console.log('\n[2] 按人：只改这一位 → lookByCid');
    const other = await ev(`(function(){
      var cs=(XZ.data.contacts||[]).map(function(c){return c.id;}).filter(function(i){return i!==XZ.contactId();});
      return cs[0]||'';})()`);
    const per = await ev(`(function(){
      XZ.data.settings.look.lookScope='one';
      var t=document.querySelector('#lkCardCss');
      t.value='.askc{border-radius:7px}';
      t.dispatchEvent(new Event('input',{bubbles:true}));
      var cid=XZ.contactId();
      var by=(XZ.data.settings.lookByCid||{})[cid]||{};
      return {own:!!(by.css&&by.css.card), mine:(XZ.LookCss.of(cid)||{}).card};})()`);
    await sleep(200);
    ok('这笔写进这一位的覆盖（lookByCid[cid].css.card）', per.own, JSON.stringify(per));
    const iso = other ? await ev(`(function(){
      var g=XZ.LookCss.of(${JSON.stringify(other)})||{card:''};
      return String(g.card||'');})()`) : '';
    ok('别的联系人读不到这段', !other || iso === '', other ? iso : '(只有一个联系人)');

    /* ---------- [3] 其它页面 CSS ---------- */
    console.log('\n[3] 其它页面：选信箱写一段 → 去这一页看');
    await ev(`XZ.openBeautySettings('page')`);
    await sleep(420);
    const pg = await ev(`(function(){
      var sel=document.querySelector('#lkPgCssSel'), ta=document.querySelector('#lkPgCss');
      if(!sel||!ta) return {ok:false};
      sel.value='letter'; sel.dispatchEvent(new Event('change',{bubbles:true}));
      ta.value='.tb-title{letter-spacing:9px}';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      var g=XZ.LookCss.of(XZ.contactId())||{pages:{}};
      var tag=document.getElementById('xzExtraCSS');
      return {ok:true, page:((g.pages||{}).letter||''), css:tag?tag.textContent:''};})()`);
    await sleep(220);
    ok('页面下拉与编辑器在位', pg.ok);
    ok('这一段落进 pages.letter', String(pg.page).indexOf('letter-spacing:9px') >= 0, String(pg.page).slice(0, 40));
    ok('样式里带着 body[data-view^="letter"]（前缀＝子页也覆盖）',
      String(pg.css).indexOf('body[data-view^="letter"]') >= 0);
    await ev(`document.querySelector('#lkPgGo').click()`);
    for (let i = 0; i < 40; i++) {
      const at = await ev(`(document.body.dataset.view||'')`);
      if (at === 'letter') break;
      await sleep(150);
    }
    await sleep(350);
    const letter = await ev(`(function(){
      var t=document.querySelector('.tb-title');
      return {view:document.body.dataset.view||'', lsp:t?getComputedStyle(t).letterSpacing:'', sheet:!!document.querySelector('.sheet-bd')};})()`);
    ok('「去这一页看」真走到信箱', letter.view === 'letter', letter.view);
    ok('这一页的 CSS 真生效（标题字距 9px）', letter.lsp === '9px', letter.lsp);

    /* ---------- [4] ↺ 与撤销 ---------- */
    console.log('\n[4] 卡片 CSS 的 ↺：清空 + 撤销，且不顺手折卡');
    await ev(`XZ.openBeautySettings('bub')`);
    await sleep(420);
    await ev(`(function(){var r=document.querySelector('.lk-card[data-card="cardcss"] [data-creset="cardcss"]'); if(r)r.click(); return 1;})()`);
    await sleep(500);
    const reset = await ev(`(function(){
      var c=(XZ.LookCss.of(XZ.contactId())||{}).card||'';
      var act=document.querySelectorAll('.toast-act');
      var card=document.querySelector('.lk-card[data-card="cardcss"]');
      return {card:String(c), acts:act.length,
        open:!!(card&&card.classList.contains('is-open')),
        fold:!!(card&&card.querySelector('.lk-card-bd.lk-fold'))};})()`);
    /* ⚠ 只改这一位那笔清的是这位的覆盖；全局那份还在，读口会是全局——
       所以两次读法都算「没写就通过」：只要不是刚写的那段 7px 就行。 */
    ok('↺ 把这一段清掉了（不再是刚写的 7px）', reset.card.indexOf('7px') < 0 && reset.card.indexOf('10px') < 0, reset.card.slice(0, 40));
    ok('↺ 不把这张卡折起来', reset.open && !reset.fold, JSON.stringify({ open: reset.open, fold: reset.fold }));
    ok('回执上有「撤销」', reset.acts >= 1, String(reset.acts));
    await ev(`(function(){var a=document.querySelectorAll('.toast-act'); if(a.length)a[a.length-1].click(); return 1;})()`);
    await sleep(500);
    const undo = await ev(`(function(){
      var c=(XZ.LookCss.of(XZ.contactId())||{}).card||'';
      return String(c);})()`);
    ok('撤销把 CSS 还回来了', undo.indexOf('border-radius') >= 0, undo.slice(0, 40));

    /* ---------- [5] 五张卡小样切换 / 页面类名清单 / 写错提示 / 子页作用域 ---------- */
    console.log('\n[5] 小样切换 · 类名清单 · 写错提示 · 子页');
    await ev(`XZ.openBeautySettings('bub')`);
    await sleep(420);
    await ev(`(function(){
      var t=document.querySelector('.lk-pane[data-p="bub"] .pg-tab[data-pseg="bub"]');
      if(t && !t.classList.contains('on')) t.click(); return 1})()`);
    await sleep(260);
    const sw = await ev(`(function(){
      var b=document.querySelector('[data-cc-snip="svyc"]'); if(b)b.click();
      return {cur:document.querySelector('#lkCcPv').getAttribute('data-cc-cur'),
        on:[].map.call(document.querySelectorAll('.lk-cc-one.is-on'),function(n){return n.getAttribute('data-cc-kind')}),
        askVis:getComputedStyle(document.querySelector('.lk-cc-one[data-cc-kind="ask"]')).display,
        svycVis:getComputedStyle(document.querySelector('.lk-cc-one[data-cc-kind="svyc"]')).display};})()`);
    await sleep(150);
    ok('点「问卷卡」把小样切过去（提问那张收起）',
      sw.cur === 'svyc' && sw.on.join() === 'svyc' && sw.askVis === 'none' && sw.svycVis !== 'none', JSON.stringify(sw));

    /* 写错提示：少一个 } 必须直说哪一行；补上就收回去 */
    await ev(`(function(){var t=document.querySelector('#lkCardCss');
      t.value='.askc{color:red'; t.dispatchEvent(new Event('input',{bubbles:true})); return 1})()`);
    await sleep(200);
    const w1 = await ev(`(function(){var w=document.querySelector('#lkCcWarn');return {hid:w.hidden,txt:w.textContent}})()`);
    ok('括号没闭合：当场提示第 1 行', w1.hid === false && /第 1 行的 \{ 没有闭合/.test(w1.txt), w1.txt);
    await ev(`(function(){var t=document.querySelector('#lkCardCss');
      t.value='.askc{color:red}'; t.dispatchEvent(new Event('input',{bubbles:true})); return 1})()`);
    await sleep(200);
    ok('补上括号：提示收起', await ev(`document.querySelector('#lkCcWarn').hidden`) === true);

    /* 页面：类名清单跟着换页；只写声明要给「要写选择器」 */
    await ev(`XZ.openBeautySettings('page')`);
    await sleep(420);
    await ev(`(function(){var t=document.querySelector('.lk-pane[data-p="page"] .pg-tab[data-pseg="pages"]');if(t)t.click();return 1})()`);
    await sleep(260);
    const hint1 = await ev(`(function(){var sel=document.querySelector('#lkPgCssSel');sel.value='letter';sel.dispatchEvent(new Event('change',{bubbles:true}));
      return document.querySelector('#lkPgHint').textContent})()`);
    await sleep(150);
    ok('信箱的类名清单在（.lt-panel / .lt-sel）', hint1.indexOf('.lt-panel') >= 0 && hint1.indexOf('.lt-sel') >= 0, hint1.slice(0, 60));
    const hint2 = await ev(`(function(){var sel=document.querySelector('#lkPgCssSel');sel.value='cards';sel.dispatchEvent(new Event('change',{bubbles:true}));
      return document.querySelector('#lkPgHint').textContent})()`);
    await sleep(150);
    ok('换到字卡库清单也换（.lib-tab / .lib-card）', hint2.indexOf('.lib-tab') >= 0 && hint2.indexOf('.lib-card') >= 0, hint2.slice(0, 60));
    const snip = await ev(`(function(){var b=document.querySelector('#lkPgHint [data-pg-snip]');if(!b)return null;b.click();
      return document.querySelector('#lkPgCss').value})()`);
    await sleep(200);
    ok('起手片段点一下就写进框里', !!snip && snip.indexOf('{') >= 0, String(snip).slice(0, 40));
    await ev(`(function(){var t=document.querySelector('#lkPgCss');t.value='padding:8px';t.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
    await sleep(200);
    const w2 = await ev(`(function(){var w=document.querySelector('#lkPgWarn');return {hid:w.hidden,txt:w.textContent}})()`);
    ok('页面只写声明：提示「要写选择器」', w2.hid === false && w2.txt.indexOf('选择器') >= 0, w2.txt);

    /* 子页作用域：watch 的 CSS 必须也命中 watch/contact。
       ⚠ 分两拍：input 走 keepCaret，可能延到下一帧才落账/上墙——同一拍里量会读到旧样式。 */
    await ev(`(function(){
      var sel=document.querySelector('#lkPgCssSel');sel.value='watch';sel.dispatchEvent(new Event('change',{bubbles:true}));
      var t=document.querySelector('#lkPgCss');
      t.value='.probe-sub{letter-spacing:6px}';t.dispatchEvent(new Event('input',{bubbles:true}));
      return 1})()`);
    await sleep(320);
    const sub = await ev(`(function(){
      var d=document.createElement('div');d.className='probe-sub';d.textContent='x';document.body.appendChild(d);
      var keep=document.body.dataset.view;
      document.body.dataset.view='watch/contact';
      var got=getComputedStyle(d).letterSpacing;
      document.body.dataset.view=keep; d.parentNode.removeChild(d);
      return got;})()`);
    /* 这一拍同时验两件事：① 子页 watch/contact 命中父页 watch；② 上面那页写坏的
       `padding:8px`（没有选择器）被整段跳过，**不拖累**后面这一页的规则。 */
    ok('子页也吃到（watch 命中 watch/contact）且坏掉的一页不拖累别的页', sub === '6px', String(sub));

    ok('零运行时异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
  console.log('\n=== ' + pass + ' / ' + (pass + fail) + ' ===');
  if (fail) process.exitCode = 1;
})().catch((e) => { console.error('\n!! ' + (e && e.stack || e)); process.exitCode = 1; });
