/* 站内日期字段量具（tools/_smoke_date_field.cjs，2026-11-21）
   守一件事：纪念日「从哪天起」与经期「开始/结束那天」不再弹浏览器原生日历，
   两处都换成站内自绘的 XZ.dateField（字段按钮 + 一页灰阶月历）。

   五组断言：
   ① 组件在：XZ.dateField 已定义，两处表单出厂 DOM 里没有 input[type=date]；
   ② 经期表单：#pdStart/#pdEnd 收成 hidden 桩子，旁边有 .df-btn，无原生框；
   ③ 真点摊开：用 Input.dispatchMouseEvent 真点 .df-btn，.df-cal 摊开（月历有 7 列星期 + 格子 + 今天环）；
   ④ 真点选日：真点某一天格子，桩子 .value 写成 YYYY-MM-DD、按钮显示 YYYY.MM.DD，存下后落账；
   ⑤ 反向对照：把桩子注回 type=date、「没有原生框」判据必须翻假——证明 ① 不是空转。

   ⚠ 三条铁律（血泪）：导航带 ?_ms=token（同 URL hash 导航不重载、种子读不进）；
     种子文案别写「他」（会渲染成 TA）；跑前 df -h /c，finally 自清 profile。
   用法：node tools/_smoke_date_field.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const PORT = 0;
const BASE_PORT = 8791;
const URL_BASE = 'http://127.0.0.1:' + BASE_PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-df-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let devPort = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let okN = 0, failN = 0;
function pass(cond, name, extra) {
  if (cond) { okN++; console.log('  ok  ' + name); }
  else { failN++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}
function cleanup() { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {} }

(async () => {
  const rootDir = path.join(__dirname, '..');
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(BASE_PORT, '127.0.0.1', r));

  let chrome = null, ws = null;
  try {
    try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
    chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
      '--no-default-browser-check', '--remote-debugging-port=' + PORT,
      '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      const top = r.error; if (top) throw new Error('CDP: ' + JSON.stringify(top));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 真点：先 elementFromPoint 拿几何中心，再 dispatch 真鼠标事件（.click() 绕不过 pointer-events） */
    const realClick = async (sel) => {
      const xy = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();var x=r.left+r.width/2,y=r.top+r.height/2;var hit=document.elementFromPoint(x,y);return {x:x,y:y,hit:!!hit&&(e===hit||e.contains(hit))};})()`);
      if (!xy || !xy.hit) return false;
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: xy.x, y: xy.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: xy.x, y: xy.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: xy.x, y: xy.y, button: 'left', clickCount: 1 });
      return true;
    };

    const tok = 'df' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: URL_BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && typeof XZ.dateField === 'function' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    const tok2 = tok + 'b';
    await ev(`location.search='?_ms=${tok2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && typeof XZ.dateField === 'function' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    /* 开屏公告卡（hello 一族，2026-12-04 问候卡）是浮层：挂在那儿吃 hit test，
       真点全打在卡上（与 _smoke_ask_dismiss 同一条坑）。点掉再走。 */
    await ev(`(function(){
      var btns=document.querySelectorAll('.hello button, .hello [data-act]');
      for (var i=0;i<btns.length;i++){ var t=(btns[i].textContent||''); if(/确认进入|进入|知道了|好/.test(t)){ btns[i].click(); return true; } }
      var h=document.querySelector('.hello-note'); if(h){h.click(); return true;}
      return false;
    })()`);
    await sleep(300);

    console.log('\n[1] 组件在 + 出厂无原生日期框');
    pass(await ev(`typeof XZ.dateField === 'function'`), 'XZ.dateField 组件已定义');
    pass(await ev(`document.querySelectorAll('input[type=date]').length === 0`), '主页出厂没有原生日期框');

    console.log('\n[2] 经期表单：桩子 + 站内字段，无原生框');
    await ev(`location.hash='#/period'; 1`); await sleep(420);
    pass(await ev(`!!document.querySelector('.view.pdpage')`), '进到 #/period 整页');
    await ev(`document.querySelector('#pdAdd').click(); 1`); await sleep(220);
    pass(await ev(`!!document.querySelector('.ov .sheet-bd #pdStart') && !!document.querySelector('.ov .sheet-bd #pdEnd')`), '记一次面板有开始/结束两格');
    pass(await ev(`document.querySelectorAll('.ov input[type=date]').length === 0`), '面板内没有原生 date 框');
    pass(await ev(`(function(){var s=document.querySelector('#pdStart'),e=document.querySelector('#pdEnd');return s.type==='hidden' && e.type==='hidden' && s.parentNode.classList.contains('df') && e.parentNode.classList.contains('df');})()`), '两格收成 hidden 桩子、包在 .df 里');
    pass(await ev(`document.querySelectorAll('.ov .sheet-bd .df-btn').length === 2`), '两格各有站内字段按钮 .df-btn');
    pass(await ev(`(function(){var b=document.querySelector('#pdStart').parentNode.querySelector('.df-btn');return b.getAttribute('aria-expanded')==='false';})()`), '字段按钮初始未摊开');

    console.log('\n[3] 真点摊开月历');
    const hit = await realClick('.ov .sheet-bd #pdStart ~ .df-btn');
    pass(hit, '【真点】按钮在 elementFromPoint 命中的位置（不是空点）', '命中失败');
    await sleep(180);
    pass(await ev(`(function(){var c=document.querySelector('#pdStart').parentNode.querySelector('.df-cal');return !!c && !c.hidden;})()`), '真点后月历摊开');
    pass(await ev(`(function(){var c=document.querySelector('#pdStart').parentNode.querySelector('.df-cal');return c.querySelectorAll('.df-wk i').length===7 && c.querySelectorAll('.df-cell[data-day]').length>=28;})()`), '月历有 7 列星期 + 整月格子');
    pass(await ev(`!!document.querySelector('#pdStart').parentNode.querySelector('.df-cell.today')`), '月历里今天有一枚描边环');
    pass(await ev(`(function(){var b=document.querySelector('#pdStart').parentNode.querySelector('.df-btn');return b.getAttribute('aria-expanded')==='true';})()`), '摊开后 aria-expanded=true');

    console.log('\n[3b] 触摸热区补齐到 44px（项目铁律）');
    var hz = await ev(`(function(){
      var w=document.querySelector('#pdStart').parentNode;
      var g=e=>getComputedStyle(e,'::after');
      var btn=w.querySelector('.df-btn'),nav=w.querySelector('.df-nav'),
          now=w.querySelector('.df-now'),cell=w.querySelector('.df-cell[data-day]');
      return {btn:g(btn).height,navH:g(nav).height,navW:g(nav).width,
              nowH:g(now).height,cellHeat:g(cell).height,
              cellW:cell.getBoundingClientRect().width,cellH:cell.getBoundingClientRect().height};
    })()`);
    pass(hz && parseFloat(hz.btn) >= 44, '字段按钮纵向热区 ≥44px（视觉仍 38px）', JSON.stringify(hz));
    pass(hz && parseFloat(hz.navH) >= 44 && parseFloat(hz.navW) >= 44, '翻页箭头热区 44×44', JSON.stringify(hz));
    pass(hz && parseFloat(hz.nowH) >= 44, '「今天/清空」纵向热区 ≥44px', JSON.stringify(hz));
    pass(hz && parseFloat(hz.cellHeat) >= 44, '日期格子纵向热区 ≥44px', JSON.stringify(hz));
    pass(hz && Math.abs(hz.cellW - hz.cellH) < 1.5, '格子仍是正方形（视觉未被撑高、月历不长个）', JSON.stringify(hz));
    pass(await ev(`(function(){
      var nav=document.querySelector('#pdStart').parentNode.querySelector('.df-nav');
      var st=document.createElement('style'); st.textContent='.df-nav::after{height:0!important;width:0!important}';
      document.head.appendChild(st);
      var cs=getComputedStyle(nav,'::after');
      var small=parseFloat(cs.height)<44||parseFloat(cs.width)<44;
      st.remove(); return small;
    })()`), '【反向】摘掉箭头伪元素后热区立刻 <44（量具不是空转）');

    console.log('\n[3c] 「今天」按钮＝跳到今天所在月');
    await ev(`(function(){var e=document.querySelector('#pdStart');e.value='2020-03-15';return 1;})()`);
    await ev(`XZ.dateField._open && XZ.dateField._open.close(); 1`); await sleep(80);
    await realClick('.ov .sheet-bd #pdStart ~ .df-btn'); await sleep(140);
    var hdOld = await ev(`document.querySelector('#pdStart').parentNode.querySelector('.df-hd b').textContent`);
    pass(/2020\s*年\s*3\s*月/.test(hdOld || ''), '有值时打开先落在已选的 2020 年 3 月', 'hd=' + hdOld);
    await realClick('.ov .sheet-bd #pdStart ~ .df-btn + .df-cal .df-now'); await sleep(140);
    var hdNow = await ev(`document.querySelector('#pdStart').parentNode.querySelector('.df-hd b').textContent`);
    var todayYm = await ev(`(function(){var d=new Date();return d.getFullYear()+' 年 '+(d.getMonth()+1)+' 月';})()`);
    pass(!!hdNow && hdNow.replace(/\s/g, '') === todayYm.replace(/\s/g, ''), '【真点】点「今天」跳到今天所在月（不是已选月）', 'hd=' + hdNow + ' expect=' + todayYm);
    pass(await ev(`!!document.querySelector('#pdStart').parentNode.querySelector('.df-cal .df-cell.today')`), '跳到本月后今天格带描边环');
    pass(!/if \(n === 0\) anchor\(\);/.test(fs.readFileSync(path.join(rootDir, 'js', 'core.js'), 'utf8')),
      '【反向】源码里「今天＝anchor()」旧分支已不在');
    await ev(`XZ.dateField._open && XZ.dateField._open.close(); 1`); await sleep(80);

    console.log('\n[4] 真点选日 + 落账（存下后读账）');
    /* [3c] 末尾收起了月历，这里先真点重开 */
    await ev(`(function(){var e=document.querySelector('#pdStart').parentNode.querySelector('.df-btn');e.scrollIntoView({block:'center'});return 1;})()`); await sleep(80);
    pass(await realClick('.ov .sheet-bd #pdStart ~ .df-btn'), '【真点】重新摊开月历'); await sleep(140);
    /* 选今天之前的那天，避开未来；真点第一个非 pad 格子（先滚进 sheet 可视区） */
    await ev(`(function(){var c=document.querySelector('#pdStart').parentNode.querySelector('.df-cal .df-cell[data-day]');c.scrollIntoView({block:'center'});return 1;})()`); await sleep(80);
    const dayHit = await realClick('.ov .sheet-bd #pdStart ~ .df-btn + .df-cal .df-cell[data-day]');
    pass(dayHit, '【真点】某一天格子命中可点');
    await sleep(150);
    var picked = await ev(`document.querySelector('#pdStart').value`);
    pass(/^\d{4}-\d{2}-\d{2}$/.test(picked || ''), '真点选日后桩子写成 YYYY-MM-DD', 'picked=' + picked);
    pass(await ev(`(function(){var b=document.querySelector('#pdStart').parentNode.querySelector('.df-btn');return b.textContent.replace(/\\s/g,'').indexOf(${JSON.stringify((picked||'').replace(/-/g,'.'))})>=0;})()`), '按钮显示成 YYYY.MM.DD');
    pass(await ev(`(function(){var c=document.querySelector('#pdStart').parentNode.querySelector('.df-cal');return c.hidden;})()`), '选完月历自动收起');
    /* 清空按钮：真点后桩子回空 */
    await ev(`(function(){var e=document.querySelector('#pdStart').parentNode.querySelector('.df-btn');e.scrollIntoView({block:'center'});return 1;})()`); await sleep(80);
    var reHit = await realClick('.ov .sheet-bd #pdStart ~ .df-btn');
    pass(reHit, '【真点】重开月历的按钮严格命中（不是被祖先兜底）');
    await sleep(120);
    await ev(`(function(){var e=document.querySelector('#pdStart').parentNode.querySelector('.df-clear');e.scrollIntoView({block:'center'});return 1;})()`); await sleep(80);
    var clearHit = await realClick('.ov .sheet-bd #pdStart ~ .df-btn + .df-cal .df-clear');
    pass(clearHit, '【真点】清空按钮严格命中');
    await sleep(120);
    pass(await ev(`document.querySelector('#pdStart').value === ''`), '真点「清空」后桩子回空');
    /* 重新选一天并存下 */
    await realClick('.ov .sheet-bd #pdStart ~ .df-btn'); await sleep(120);
    const dNew = await ev(`XZ.Period.addDays(XZ.Period.today(),-40)`);
    await ev(`(function(){var e=document.querySelector('#pdStart');e.value=${JSON.stringify(dNew)};e.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    var nBefore = await ev(`XZ.Period.records().length`);
    await ev(`document.querySelector('.ov .sheet-ft #pdSave').click(); 1`); await sleep(260);
    pass(await ev(`XZ.Period.records().length === ${nBefore}+1`), '存下后落账 +1（读值口径未变）');
    pass(await ev(`XZ.Period.records().some(function(c){return c.start===${JSON.stringify(dNew)};})`), '落账的开始日正是选的那天');

    console.log('\n[5] 纪念日表单：同样换成站内日历');
    await ev(`location.hash='#/home'; 1`); await sleep(300);
    await ev(`document.querySelector('.cx-ava').click()`); await sleep(380);
    pass(await ev(`!!document.querySelector('.view.pfpage')`), '进到联系人主页');
    await ev(`document.querySelector('[data-act=date]').click()`); await sleep(250);
    pass(await ev(`!!document.querySelector('#dsAnnAdd')`), '翻日历里有「设一个」');
    await ev(`document.querySelector('#dsAnnAdd').click()`); await sleep(220);
    pass(await ev(`!!document.querySelector('#anDate')`), '纪念日表单有日期桩子');
    pass(await ev(`document.querySelectorAll('.ov input[type=date]').length === 0`), '纪念日面板内没有原生 date 框');
    pass(await ev(`(function(){var d=document.querySelector('#anDate');return d.type==='hidden' && d.parentNode.classList.contains('df') && !!d.parentNode.querySelector('.df-btn');})()`), '#anDate 收成 hidden 桩子 + 站内字段按钮');
    var anHit = await realClick('.ov .sheet-bd #anDate ~ .df-btn');
    pass(anHit, '【真点】纪念日字段按钮命中可点');
    await sleep(160);
    pass(await ev(`(function(){var c=document.querySelector('#anDate').parentNode.querySelector('.df-cal');return !!c && !c.hidden;})()`), '真点后纪念日日历摊开');
    await realClick('.ov .sheet-bd #anDate ~ .df-btn + .df-cal .df-cell[data-day]'); await sleep(140);
    pass(/^\d{4}-\d{2}-\d{2}$/.test((await ev(`document.querySelector('#anDate').value`)) || ''), '纪念日选日后桩子写成 YYYY-MM-DD');

    console.log('\n[6] 反向对照（证明上面「无原生框」判据不是空转）');
    pass(await ev(`(function(){
      var d = document.querySelector('#anDate');
      var wrap = d.parentNode;
      var btn = wrap.querySelector('.df-btn'), cal = wrap.querySelector('.df-cal');
      if (btn) btn.remove(); if (cal) cal.remove();
      d.setAttribute('type','date'); d.style.display='';
      var hasNative = document.querySelectorAll('.ov input[type=date]').length >= 1;
      var stillNoNative = document.querySelectorAll('.ov input[type=date]').length === 0;
      /* 还原现场，别污染 */
      d.setAttribute('type','hidden'); d.style.display='none';
      XZ.dateField._open = null;
      return hasNative && !stillNoNative;
    })()`), '【反向】注回 type=date 后，「无原生框」判据必须翻假');

    console.log('\n[7] 运行期无「本次改动相关」异常');
    /* 只看日期字段这条链路的异常。boot.js 开屏退场的 cleanupTimer 未声明
       （并行会话 18:29 的在途改动，非本量具职责）不在这里判，免得误红。 */
    var dfErrs = errs.filter(function (s) {
      return /dateField|\bdf\b|\.df-|XZ\.dateField/.test(s);
    });
    pass(dfErrs.length === 0, '日期字段链路没有 Runtime 异常', dfErrs.slice(0, 2).join(' | '));
    if (errs.length) console.log('  (note 与本量具无关的既存异常 ' + errs.length + ' 条：' + errs[0].split('\n')[0] + ')');

  } catch (e) {
    failN++; console.log('\n  FAIL 量具自身异常: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (_) {}
    try { if (chrome) chrome.kill(); } catch (_) {}
    try { server.close(); } catch (_) {}
    cleanup();
  }
  console.log('\n==== ' + okN + ' PASS / ' + failN + ' FAIL ====');
  process.exit(failN ? 1 : 0);
})();
