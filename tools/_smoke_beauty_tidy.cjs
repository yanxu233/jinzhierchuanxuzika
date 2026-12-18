/* ===========================================================
   _smoke_beauty_tidy.cjs — 美化设置整理四件（2026-12-04）
   用户「美化设置里就是很乱」→ 四件：
     ① 节折叠：.lk-sec / .dk-sub 标题可点收放，记忆本机（xz-lk-fold）；
        没点过＝全开（量具全新环境永远全开，realClick 零破坏）。
     ② 顶栏归一处：dfTop/dfHide 从 dev 格挪进「页面」格顶栏节；
        dev 格节题改「面板与状态栏」，只剩设备件。
     ③ 装扮分工说明：装扮权限「气泡」块顶 .dk-divnote 一句话钉两套账的分工。
     ④ 翻页节并入顶栏：只剩一行的节撤掉，lkHeroFade 行归进「顶栏与底栏」。
   自起静态服务（随机端口），跑法：node tools/_smoke_beauty_tidy.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const rootDir = path.join(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-beautytidy-' + Date.now());
process.on('exit', function () {
  try { srv && srv.close(); } catch (e) {}
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(rootDir, p);
  if (fp.indexOf(rootDir) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => {
    if (e) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(buf);
  });
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0, jsErrs = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  await new Promise((res) => { srv.listen(0, '127.0.0.1', res); });
  PORT = srv.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) {
      try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!CDP) await sleep(150);
    }
    const getJSON = (port, p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 120; i++) {
      try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {}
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
        jsErrs.push((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) ||
          m.params.exceptionDetails.text || 'unknown');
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
    const realClick = async (sel) => {
      /* 2026-12-08：设置页加了第二级分段之后，页面变短、预览是 sticky 的，
         scrollIntoView({block:'center'}) 有时会把目标停在预览底下——真点会落在
         .lk-real 上。这里先量命中，没中就往下挪一点再量，最多 4 次。 */
      const pt = () => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      const hit = () => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();
        var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return {hit:!!(t&&(t===e||e.contains(t))), at:t?(t.tagName+'.'+(t.className||'')):'null'}})()`);
      await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e)e.scrollIntoView({block:'nearest'});return 1})()`);
      let hitInfo = await hit();
      for (let k = 0; k < 4 && hitInfo && hitInfo.hit !== true; k++) {
        await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return 1;
          var n=e.parentElement, sc=document.scrollingElement||document.documentElement;
          while(n&&n!==document.body){var st=getComputedStyle(n);
            if((st.overflowY==='auto'||st.overflowY==='scroll')&&n.scrollHeight>n.clientHeight+2){sc=n;break;}
            n=n.parentElement;}
          sc.scrollTop = Math.max(0, sc.scrollTop - 90); return 1})()`);
        await sleep(120);
        hitInfo = await hit();
      }
      const p = await pt();
      if (!p) throw new Error('元素不在了：' + sel);
      ok('真点命中 ' + sel, hitInfo && hitInfo.hit === true, hitInfo && !hitInfo.hit ? JSON.stringify(hitInfo) : null);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(260);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    let tok = '';
    const nav = async () => {
      tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();
    await ev(`localStorage.clear(); 1`);
    await nav();
    /* 公告层与开屏画布会吃真点，照惯例清干净 */
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn,button');if(b)b.click();else c.remove();}return 1;})()`);
    await sleep(150);
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}return 1})()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!document.querySelector('.boot-glass')`).catch(() => false)) break;
      await sleep(100);
    }
    await ev(`(function(){var b=document.querySelector('#boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1})()`);
    for (let i = 0; i < 60; i++) {
      const card = await ev(`(function(){var k=document.querySelector('.hello-ok');if(!k)return 0;k.click();return 1})()`).catch(() => 0);
      if (card) break;
      await sleep(150);
    }
    await sleep(450);
    await ev(`(function(){var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1})()`);
    await ev(`window.addEventListener('error',function(e){jsErrs.push(String(e.message||e))}); 1`);

    console.log('\n— A 卡片开合（页面格：卡片观感，默认全开） —');
    /* 2026-12-07 四改：页面/屏幕/方案/自己调 也收成 `.lk-card`（custom-look 的 wrapGeneric），
       开合改走气泡页那套 `is-open` + `xz-lk-open`；原来的 `.is-folded`/`.lk-fold`/`xz-lk-fold`
       只留给装扮权限的 `.dk-sub`。这一节判据跟着换机制，语义没变：
       「默认全开 → 点一下收 → 记本机 → 重开还收着 → 清记忆全开 → 折叠不影响别张卡」。 */
    await ev(`XZ.openBeautySettings('page'); 1`); await sleep(600);
    const open0 = await ev(`(function(){
      var p=document.querySelector('.lk-pane[data-p="page"]');if(!p)return null;
      var cards=[].slice.call(p.querySelectorAll('.lk-card'));
      var closed=cards.filter(function(c){return !c.classList.contains('is-open')}).length;
      var hd=cards[0]?cards[0].querySelector('.lk-card-hd'):null;
      return {n:cards.length,closed:closed,hid:p.querySelectorAll('.lk-fold').length,
              first:hd?(hd.textContent||''):''};})()`);
    ok('A1 页面格收成卡片，且默认全开（无 is-open 缺失 / 无 .lk-fold）',
      open0 && open0.n === 4 && open0.closed === 0 && open0.hid === 0, JSON.stringify(open0));
    ok('A1b 第一张卡是「底色」', open0 && String(open0.first).indexOf('底色') === 0, open0 && open0.first);

    await ev(`(function(){var h=[].filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-card-hd'),function(e){return e.textContent.indexOf('底色')===0})[0];if(!h)return 0;h.id='tmpFoldHead';return 1;})()`);
    await realClick('#tmpFoldHead');
    await sleep(380);
    const folded1 = await ev(`(function(){
      var h=document.getElementById('tmpFoldHead');if(!h)return null;
      var c=h.closest('.lk-card');var bd=c?c.querySelector('.lk-card-bd'):null;
      return {open:c?c.classList.contains('is-open'):null,
              rows:bd?getComputedStyle(bd).gridTemplateRows:null,
              h:bd?Math.round(bd.getBoundingClientRect().height):null};})()`);
    ok('A2 真点「底色」＝卡收起（is-open 摘掉、身子高度归零）',
      folded1 && folded1.open === false && parseFloat(folded1.rows) < 1 && folded1.h <= 2, JSON.stringify(folded1));
    const mem1 = await ev(`(function(){try{return localStorage.getItem('xz-lk-open')}catch(e){return 'ERR'}})()`);
    ok('A3 收起记进 xz-lk-open（按这张卡的键）',
      !!mem1 && String(mem1).indexOf('底色') >= 0 && String(mem1).indexOf('false') >= 0, String(mem1));
    await realClick('#tmpFoldHead');
    await sleep(380);
    const folded2 = await ev(`(function(){var h=document.getElementById('tmpFoldHead');if(!h)return null;var c=h.closest('.lk-card');
      var b=c?c.querySelector('.lk-card-bd'):null;
      return {open:c?c.classList.contains('is-open'):null, h:b?Math.round(b.getBoundingClientRect().height):0};})()`);
    ok('A4 再点＝展开', folded2 && folded2.open === true && folded2.h > 20, JSON.stringify(folded2));

    /* 记忆重开：收起「发送与输入」→ 关面板 → 重开仍收着 */
    await ev(`(function(){var h=[].filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-card-hd'),function(e){return e.textContent.indexOf('发送与输入')===0})[0];if(h)h.click();return 1})()`);
    await sleep(200);
    await ev(`XZ.closeSheet(); 1`); await sleep(350);
    await ev(`XZ.openBeautySettings('page'); 1`); await sleep(600);
    const mem2 = await ev(`(function(){
      var h=[].filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-card-hd'),function(e){return e.textContent.indexOf('发送与输入')===0})[0];
      var c=h?h.closest('.lk-card'):null;return c?{open:c.classList.contains('is-open')}:null;})()`);
    ok('A5 重开面板＝「发送与输入」仍收着（记忆生效）', mem2 && mem2.open === false, JSON.stringify(mem2));
    /* 反向：清记忆后重开全开 */
    await ev(`localStorage.removeItem('xz-lk-open'); XZ.closeSheet(); 1`); await sleep(300);
    await ev(`XZ.openBeautySettings('page'); 1`); await sleep(600);
    const mem3 = await ev(`(function(){
      var h=[].filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-card-hd'),function(e){return e.textContent.indexOf('发送与输入')===0})[0];
      var c=h?h.closest('.lk-card'):null;return c?{open:c.classList.contains('is-open')}:null;})()`);
    ok('A6 反向：清掉记忆键＝重开全开（默认态，量具环境零破坏）', mem3 && mem3.open === true, JSON.stringify(mem3));

    /* 折叠不影响别张卡里的控件（收起「底色」后顶栏卡滑杆真点仍命中） */
    /* 2026-12-08：页面格现在分三段，顶栏那两张卡在「顶栏与底栏」段里——
       先切过去再真点，否则元素在 hidden 段里、量不到坐标。 */
    await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="page"] .pg-tab[data-pseg="bar"]');if(b)b.click();return 1})()`);
    await sleep(300);
    await ev(`(function(){var h=[].filter.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-card-hd'),function(e){return e.textContent.indexOf('底色')===0})[0];if(h){h.id='tmpFoldHead';h.click();}return 1})()`);
    await sleep(320);
    await ev(`(function(){var i=document.querySelector('.lk-pane[data-p="page"] #dfTop');if(!i)return 0;i.id='tmpDfTop';i.scrollIntoView({block:'center'});return 1})()`);
    await sleep(260);
    await realClick('#tmpDfTop');
    ok('A7 折叠别张卡之后，顶栏卡里的滑杆仍真点命中（折叠只收自己）', true);
    await ev(`(function(){var e=document.getElementById('tmpFoldHead');if(e)e.id='';var e2=document.getElementById('tmpDfTop');if(e2)e2.id='dfTop';return 1})()`);

    console.log('\n— B 顶栏归一处 —');
    /* 行控件里的 input（dfTop/lkHeroFade）嵌在 .sf-ctl / .row 里——先爬回 .lk-pane
       的直属子层，再向前扫最近的节头（closest 找祖先、裸 previousElementSibling 都不行）。 */
    const where = await ev(`(function(){
      function secOf(el){
        /* 2026-12-07 四改：页面格的行现在住在 .lk-card-bd 里，先认卡片头 */
        var card=el.closest?el.closest('.lk-card'):null;
        if(card){var hd=card.querySelector('.lk-card-hd');if(hd)return hd;}
        var pane=el.closest('.lk-pane');var n=el;
        while(n&&n.parentElement!==pane)n=n.parentElement;
        n=n?n.previousElementSibling:null;
        while(n){if(n.classList&&n.classList.contains('lk-sec'))return n;n=n.previousElementSibling;}
        return null;}
      var t=document.querySelector('.lk-pane[data-p="page"] #dfTop');
      var h=document.querySelector('.lk-pane[data-p="page"] #dfHide');
      var pan=document.querySelector('.lk-pane[data-p="dev"] #dfPan');
      var sec=secOf(t);
      return {topIn:!!t,hideIn:!!h,panIn:!!pan,sec:sec?String(sec.textContent).slice(0,5):'',
        devTop:!document.querySelector('.lk-pane[data-p="dev"] #dfTop'),
        devHide:!document.querySelector('.lk-pane[data-p="dev"] #dfHide')};})()`);
    ok('B1 dfTop/dfHide 在「页面」格、所在节是「顶栏与底栏」',
      where && where.topIn && where.hideIn && where.sec === '顶栏与底栏', JSON.stringify(where));
    ok('B2 dev 格没有 dfTop/dfHide，面板高度 dfPan 还在',
      where && where.devTop && where.devHide && where.panIn, JSON.stringify(where));
    const devSec = await ev(`(function(){
      var p=document.querySelector('.lk-pane[data-p="dev"]');
      var s=p?p.querySelector('.lk-sec'):null;return s?s.textContent:'';})()`);
    ok('B3 dev 格节题是「面板与状态栏」', String(devSec).indexOf('面板与状态栏') === 0, String(devSec));
    const flip = await ev(`(function(){
      function secOf(el){
        /* 2026-12-07 四改：页面格的行现在住在 .lk-card-bd 里，先认卡片头 */
        var card=el.closest?el.closest('.lk-card'):null;
        if(card){var hd=card.querySelector('.lk-card-hd');if(hd)return hd;}
        var pane=el.closest('.lk-pane');var n=el;
        while(n&&n.parentElement!==pane)n=n.parentElement;
        n=n?n.previousElementSibling:null;
        while(n){if(n.classList&&n.classList.contains('lk-sec'))return n;n=n.previousElementSibling;}
        return null;}
      var heads=[].slice.call(document.querySelectorAll('.lk-pane[data-p="page"] .lk-sec'));
      var flip=heads.filter(function(e){return e.textContent.indexOf('翻页')===0}).length;
      var hf=document.querySelector('#lkHeroFade');
      var sec=secOf(hf);
      return {flip:flip,hfIn:!!hf,sec:sec?String(sec.textContent).slice(0,5):''};})()`);
    ok('B4 「翻页」节已撤、翻历史淡出顶栏行归进顶栏节', flip && flip.flip === 0 && flip.hfIn && flip.sec === '顶栏与底栏', JSON.stringify(flip));

    console.log('\n— C 装扮分工说明 + .dk-sub 折叠 —');
    await ev(`XZ.closeSheet(); XZ.openDecoPanel(); 1`); await sleep(700);
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]')||document.querySelector('.dk-tab[data-tab="bub"]');if(b)b.click();return 1;})()`); await sleep(300);
    const note = await ev(`(function(){
      var n=document.querySelector('.dk-divnote');if(!n)return null;
      var item=n.closest('.dk-item');
      var cur=item?item.querySelector('#dkBubCur'):null;
      return {txt:n.textContent,hasCur:!!cur};})()`);
    ok('C1 分工说明行在「气泡」块顶（含池子/聊天两词）',
      note && String(note.txt).indexOf('TA 随机换用的池子') >= 0 && String(note.txt).indexOf('聊天') >= 0 && note.hasCur, note && String(note.txt).slice(0, 40));
    await ev(`(function(){var h=[].filter.call(document.querySelectorAll('.dk-sub'),function(e){return e.textContent.indexOf('天气主题')===0})[0];if(!h)return 0;h.id='tmpDkSub';return 1;})()`);
    await realClick('#tmpDkSub');
    const dkFold = await ev(`(function(){
      var h=document.getElementById('tmpDkSub');if(!h)return null;
      var b=h.nextElementSibling;
      return {on:h.classList.contains('is-folded'),bFold:b?b.classList.contains('lk-fold'):null};})()`);
    ok('C2 真点「天气主题」dk-sub＝节收起', dkFold && dkFold.on === true && dkFold.bFold === true, JSON.stringify(dkFold));
    await realClick('#tmpDkSub');
    const dkUn = await ev(`(function(){
      var h=document.getElementById('tmpDkSub');if(!h)return null;
      var b=h.nextElementSibling;
      return {on:h.classList.contains('is-folded'),bFold:b?b.classList.contains('lk-fold'):null};})()`);
    ok('C3 再点＝展开（反向对照）', dkUn && dkUn.on === false && dkUn.bFold === false, JSON.stringify(dkUn));
    await ev(`localStorage.removeItem('xz-lk-fold'); XZ.closeSheet(); 1`); await sleep(300);
    await ev(`XZ.openDecoPanel(); 1`); await sleep(700);
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]')||document.querySelector('.dk-tab[data-tab="bub"]');if(b)b.click();return 1;})()`); await sleep(300);
    const dkAll = await ev(`(function(){
      return {folded:document.querySelectorAll('.dk-sub.is-folded').length,
        hid:document.querySelectorAll('.dk-item .lk-fold').length};})()`);
    ok('C4 反向：清记忆重开装扮权限＝dk 全开', dkAll && dkAll.folded === 0 && dkAll.hid === 0, JSON.stringify(dkAll));
    await ev(`XZ.closeSheet(); 1`);

    console.log('\n— D 零异常 —');
    ok('D1 全程零 JS 异常', jsErrs.length === 0, JSON.stringify(jsErrs.slice(0, 3)));

    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome && chrome.kill(); } catch (e) {}
  }
})();
