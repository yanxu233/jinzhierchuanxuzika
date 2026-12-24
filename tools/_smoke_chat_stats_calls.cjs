/* 聊天统计 ＋ 通话记录量具（tools/_smoke_chat_stats_calls.cjs）
   守六件事（2026-11-20，言字卡 stats·calllog 同源）：
   ① 账本与白名单：XZ.calls() 出厂空账、callOpen/callEnd 落账、data.calls 刷新不丢；
   ② 通话落账：开拨记一条、接通挂断＝answer 带时长、TA 的话进 lines、忙线/未接/取消；
   ③ 统计页：抽屉行→整页 sheet、tiles 与页签、消息分类、时段柱、字卡榜（撤过的卡按活正文数）；
   ④ 记录页：chips 数量、最新一通默认摊开、结局红不染（灰阶字重）、没有内容的那通；
   ⑤ 没收尾账：outcome:'' 在 boot 里收尾成 drop／cancel，不永远「通话中」；
   ⑥ 范围 chips：全部 vs 这一位，两本账分开算。
   用法：node tools/_smoke_chat_stats_calls.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL_BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-stats-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function cleanup() {
  try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {}
}

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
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
    const srvPort = 8766;
    await new Promise(r => server.listen(srvPort, '127.0.0.1', r));
  } else { console.log('  (复用 8766 上已有的本项目 dev server)'); }

  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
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
    const day = (off) => { const d = new Date(Date.now() - off * 86400000); return d; };

    const tok = 'st' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: URL_BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    const tok2 = tok + 'b';
    await ev(`location.search='?_ms=${tok2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }

    console.log('\n[1] 账本与白名单');
    pass(await ev(`typeof XZ.calls === 'function' && Array.isArray(XZ.calls()) && XZ.calls().length === 0`), 'XZ.calls() 出厂空账');
    pass(await ev(`typeof XZ.callOpen === 'function' && typeof XZ.callEnd === 'function' && typeof XZ.callSettleAll === 'function'`), 'callOpen / callEnd / callSettleAll 三个口都在');
    pass(await ev(`XZ.CALL_OUT && XZ.CALL_OUT.answer === '接通' && XZ.CALL_OUT.drop === '异常结束'`), '结局名字只收 XZ.CALL_OUT 一处');
    /* 白名单不拿 XZ.load.toString() 探——sound.js 会覆包 XZ.load，toString 只看到壳；
       真正的守卫是 [2] 里那条「刷新后 data.calls 还在」。 */
    /* 空账走一遍统计页与记录页的空态 */
    await ev(`XZ.openChatStats(); 1`); await sleep(250);
    pass(await ev(`!!document.querySelector('.ov-full .sheet-full') && document.querySelector('.ov .sheet b').textContent === '聊天统计'`), '统计页＝整页 sheet');
    pass(await ev(`(document.querySelector('#stPanel')||{innerHTML:''}).innerHTML.indexOf('还没有聊天记录') >= 0`), '空账：概览给空态话');
    await ev(`document.querySelectorAll('#stTabs [data-t="hours"], #stTabs [data-t="timeline"], #stTabs [data-t="calls"], #stTabs [data-t="listen"]').forEach(function(b){}); (document.querySelector('#stTabs [data-t="calls"]')||{click:function(){}}).click(); 1`);
    await sleep(150);
    pass(await ev(`(document.querySelector('#stPanel')||{innerHTML:''}).innerHTML.indexOf('还没有通话记录') >= 0`), '空账：通话页签给空态话');
    await ev(`XZ.closeSheet(); 1`); await sleep(150);
    await ev(`XZ.openCallLog(); 1`); await sleep(250);
    pass(await ev(`(document.querySelector('#clList')||{innerHTML:''}).innerHTML.indexOf('打通一次，这一页就记下来了') >= 0`), '记录页空账：打通一次就记下来');
    await ev(`XZ.closeSheet(); 1`); await sleep(150);

    console.log('\n[2] 通话落账');
    /* 直接走内核口模拟一通完整电话：开拨→接通→说话→挂断 */
    var live = await ev(`(function(){
      var rec = XZ.callOpen('c0', 'voice');
      rec.connAt = Date.now() - 65000;
      rec.lines.push({ text: '今天也降温了，多穿一点', t: Date.now() - 40000 });
      rec.lines.push({ text: '晚上想吃什么？', t: Date.now() - 20000 });
      XZ.callEnd(rec, 'answer', 63000);
      return { id: rec.id, outcome: rec.outcome, dur: rec.durationMs, lines: rec.lines.length };
    })()`);
    pass(live && live.outcome === 'answer' && live.lines === 2, '接通挂断＝answer，TA 的话进 lines');
    pass(live && live.dur === 63000, '时长照传入的毫秒记');
    await ev(`(function(){
      var r1 = XZ.callOpen('c0', 'video'); XZ.callEnd(r1, 'busy', 0);
      var r2 = XZ.callOpen('c0', 'voice'); XZ.callEnd(r2, 'miss', 0);
      var r3 = XZ.callOpen('c0', 'voice'); XZ.callEnd(r3, 'cancel', 0);
      return 1;
    })()`);
    pass(await ev(`XZ.calls().length === 4 && XZ.calls().filter(function(r){return r.mode==='video'}).length === 1`), '忙线/未接/取消各落一条，视频一通');
    /* callEnd 只收一次：重复收不改账 */
    pass(await ev(`(function(){var r=XZ.calls()[0];XZ.callEnd(r,'busy',1);return r.outcome==='answer' && r.durationMs===63000;})()`), 'callEnd 只收一次，重复收不改账');
    /* 刷新持久（白名单漏了这一课就在这里红） */
    await ev(`location.reload(); 1`);
    await sleep(1400);
    pass(await ev(`XZ.calls().length === 4 && XZ.calls()[0].outcome === 'answer'`), '刷新后 data.calls 还在（load 白名单接住）');

    console.log('\n[3] 没收尾账');
    await ev(`XZ.callOpen('c0', 'voice'); XZ.callOpen('c0', 'video'); 1`);
    var before = await ev(`XZ.calls().filter(function(r){return !r.outcome}).length`);
    pass(before === 2, '两条没收尾的账（通话中页面死了的局面）');
    await ev(`(function(){
      var arr = XZ.calls().filter(function(r){return !r.outcome});
      if (arr[0]) { arr[0].connAt = 0; }
      if (arr[1]) { arr[1].connAt = Date.now() - 120000; arr[1].startAt = Date.now() - 180000; arr[1].endAt = 0; }
      return 1;
    })()`);
    var settled = await ev(`(function(){ XZ.callSettleAll(); var arr=XZ.calls(); return {n:arr.filter(function(r){return !r.outcome}).length, last:arr[arr.length-1].outcome, prev:arr[arr.length-2].outcome}; })()`);
    pass(settled && settled.n === 0 && settled.last === 'drop' && settled.prev === 'cancel', 'boot 口收尾：接通过＝drop、没接通＝cancel');
    pass(await ev(`XZ.calls()[XZ.calls().length-1].durationMs > 0`), 'drop 的时长按 connAt 真走过去补，不虚报');
    /* boot 里真的调了它：再注一条脏账后 reload，回来应该已经收尾 */
    await ev(`XZ.callOpen('c0','voice'); 1`);
    await ev(`location.reload(); 1`);
    await sleep(1400);
    pass(await ev(`XZ.calls().filter(function(r){return !r.outcome}).length === 0`), 'reload 后 boot 自动收尾，没有「通话中」残留');

    console.log('\n[4] 统计页');
    /* 造一段可断言的账：文字若干、图片、语音、红包、引用、撤回，跨 3 天、落在已知钟点 */
    await ev(`(function(){
      var c = XZ.chat('c0');
      var push = function(from, text, extra, off){ var m = XZ.push(from, text, extra || {}, 'c0'); if (off !== undefined) m.t = Date.now() - off * 3600000; return m; };
      push('me', '早安', null, 30);                       /* 30 小时前 */
      push('ta', '早安呀，今天也降温了', null, 30);
      push('ta', '早安呀，今天也降温了', null, 28);        /* 重复一句 → 字卡榜第一 */
      push('me', '多穿点', null, 28);
      push('me', '表情一张', { kind: 'image', imgKind: 'sticker', media: 'k1' }, 26);
      push('me', '语音一条', { kind: 'voice', dur: 3, media: 'k2' }, 26);
      push('me', '红包一个', { kind: 'rp', rp: { fen: 100, wish: '拿去', ts: Date.now() } }, 26);
      push('ta', '占卜一句', { kind: 'divine', divine: [{ name: '星星' }] }, 26);
      var q = push('me', '被引用的句子', null, 20);
      push('ta', '引用你那句', { quote: { from: 'me', text: '被引用的句子' } }, 18);
      push('ta', '撤回一条', null, 10);
      return 1;
    })()`);
    await ev(`(function(){ var ms = XZ.chat('c0').msgs; ms[ms.length-1].kind = 'revoke'; return 1; })()`);
    await ev(`XZ.openChatStats(); 1`); await sleep(300);
    /* 页签与范围都记本机：[1] 里点过「通话」、范围还是「全部」——先切回概览与 c0 再断言 */
    await ev(`document.querySelector('#stTabs [data-t="overview"]').click(); 1`); await sleep(150);
    await ev(`document.querySelector('#stScope [data-s="c0"]').click(); 1`); await sleep(150);
    var tiles = await ev(`(function(){
      var t = [].map.call(document.querySelectorAll('#stTiles .st-tile'), function(x){ return x.textContent; });
      return t;
    })()`);
    pass(tiles && tiles.length === 3 && /消息条数/.test(tiles.join()) , '顶上三格 tiles 在');
    var acc = await ev(`(document.querySelector('#stPanel .st-acc')||{textContent:''}).textContent`);
    pass(acc && acc.indexOf('收进心里了') >= 0 && acc.indexOf('「联系人」') >= 0, '概览有一句陪伴话（带这一位的名字）');
    var lines = await ev(`(document.querySelector('#stPanel .st-lines')||{textContent:''}).textContent`);
    pass(lines && lines.indexOf('我发送') >= 0 && lines.indexOf('TA 发送') >= 0 && lines.indexOf('平均每天') >= 0, '说得多少：我／TA／系统／平均每天');
    var note = await ev(`(document.querySelector('#stPanel .st-note')||{textContent:''}).textContent`);
    pass(note && note.indexOf('1 张表情包/图片') >= 0 && note.indexOf('1 次引用') >= 0 && note.indexOf('1 条撤回') >= 0, '类型账进了总账句（图片/引用/撤回各 1）');
    var bars = await ev(`(function(){
      var rows = [].map.call(document.querySelectorAll('#stPanel .st-hbar'), function(x){ return x.textContent; });
      return rows.join('|');
    })()`);
    pass(bars.indexOf('表情包 / 图片') >= 0 && bars.indexOf('语音') >= 0 && bars.indexOf('红包') >= 0 && bars.indexOf('外卖') >= 0 && bars.indexOf('引用') >= 0 && bars.indexOf('撤回') >= 0, '类型条十一行齐全');
    /* 时段页签：柱与近 7 天 */
    await ev(`document.querySelector('#stTabs [data-t="hours"]').click(); 1`); await sleep(150);
    pass(await ev(`document.querySelectorAll('#stPanel .st-hist').length === 2 && document.querySelectorAll('#stPanel .st-col').length === 31`), '时段：24 钟头 ＋ 近 7 天两副柱（31 列）');
    pass(await ev(`document.querySelectorAll('#stPanel .st-hist')[0].querySelector('.st-col.hot') !== null`), '峰值那列加深一档（.hot）');
    /* 字卡榜：TA 的第一句是重复最多的那句 */
    await ev(`document.querySelector('#stTabs [data-t="cards"]').click(); 1`); await sleep(150);
    var r1 = await ev(`(document.querySelector('#stPanel .st-rrow p')||{textContent:''}).textContent`);
    pass(r1 === '早安呀，今天也降温了', '字卡榜第一＝重复最多的那句');
    pass(await ev(`(document.querySelector('#stPanel .st-rrow b')||{textContent:''}).textContent === '2'`), '字卡榜计数正确');
    await ev(`document.querySelector('#stSide [data-side="me"]').click(); 1`); await sleep(120);
    var r2 = await ev(`(document.querySelector('#stPanel .st-rrow p')||{textContent:''}).textContent`);
    pass(r2 === '早安' || r2 === '多穿点' || r2 === '表情一张' || r2 === '语音一条' || r2 === '红包一个' || r2 === '被引用的句子', '切「我的」后榜子换人');
    /* 通话页签：总账（注意 tiles 走 chats，通话页签自己带三格） */
    await ev(`document.querySelector('#stTabs [data-t="calls"]').click(); 1`); await sleep(150);
    var ctiles = await ev(`(document.querySelector('#stPanel .st-grid')||{textContent:''}).textContent`);
    pass(ctiles && ctiles.indexOf('总通话') >= 0 && ctiles.indexOf('已接通') >= 0 && ctiles.indexOf('累计时长') >= 0, '通话页签三格：总通话／已接通／累计时长');
    var cnote = await ev(`(document.querySelector('#stPanel .st-note')||{textContent:''}).textContent`);
    pass(cnote && cnote.indexOf('忙线 1') >= 0 && cnote.indexOf('未接 1') >= 0 && cnote.indexOf('视频') >= 0, '通话明细句：忙线/未接/视频都在');
    /* 范围 chips：全部 vs 这一位 */
    var scopeAll = await ev(`document.querySelectorAll('#stScope [data-s]').length`);
    pass(scopeAll === 2, '范围 chips：全部 ＋ 出厂那一位＝2 枚');
    /* 换回「全部」再看时光线 */
    await ev(`document.querySelector('#stScope [data-s="all"]').click(); 1`); await sleep(120);
    await ev(`document.querySelector('#stTabs [data-t="timeline"]').click(); 1`); await sleep(150);
    var tl = await ev(`(function(){
      var labs = [].map.call(document.querySelectorAll('#stPanel .st-tllab'), function(x){ return x.textContent; });
      var head = (document.querySelector('#stPanel .st-tl-head')||{textContent:''}).textContent;
      return { labs: labs, head: head };
    })()`);
    pass(tl.labs.indexOf('第一次对话') >= 0 && tl.labs.indexOf('第一次通话') >= 0, '时光线：第一次对话与第一次通话都落位');
    pass(tl.head.indexOf('相伴第') >= 0, '时光线头一句：相伴第 N 天');
    await ev(`XZ.closeSheet(); 1`); await sleep(150);

    console.log('\n[5] 记录页');
    await ev(`XZ.openCallLog(); 1`); await sleep(300);
    var chips = await ev(`(function(){
      var b = [].map.call(document.querySelectorAll('#clSeg [data-t]'), function(x){ return { t: x.dataset.t, n: (x.querySelector('i')||{textContent:''}).textContent }; });
      return b;
    })()`);
    pass(chips && chips.length === 3 && chips[0].n === '7' && chips[1].n === '5' && chips[2].n === '2', 'chips 带数量：全部 7 · 语音 5 · 视频 2（[2] 四通＋[3] 三通）');
    pass(await ev(`document.querySelectorAll('#clList .cl-rec').length === 7`), '七通全列出来');
    pass(await ev(`document.querySelector('#clList .cl-rec').classList.contains('is-open')`), '最新一通默认摊开');
    pass(await ev(`(document.querySelector('#clList .cl-rec .cl-sub em')||{textContent:''}).textContent === '已取消'`), '最新一通（boot 收尾那条）结局＝已取消');
    /* 找到接通那通（最早一笔）点开看 TA 的话 */
    var second = await ev(`(function(){
      var recs = document.querySelectorAll('#clList .cl-rec');
      var rec = null;
      for (var i = 0; i < recs.length; i++) {
        var em = recs[i].querySelector('.cl-sub em');
        if (em && em.textContent === '接通') { rec = recs[i]; break; }
      }
      if (!rec) return null;
      rec.querySelector('[data-cl-fold]').click();
      return { open: rec.classList.contains('is-open'), lines: rec.querySelectorAll('.cl-line').length,
        first: (rec.querySelector('.cl-line p')||{textContent:''}).textContent,
        em: (rec.querySelector('.cl-sub em')||{textContent:''}).textContent,
        bad: !!(rec.querySelector('.cl-sub em.bad')) };
    })()`);
    pass(second && second.open && second.lines === 2, '点开 answer 那通：摊开、两行 TA 的话');
    pass(second && second.first === '今天也降温了，多穿一点', 'TA 的话原文在记录里');
    pass(second && second.em === '接通' && !second.bad, '接通不算坏结局（不带 .bad）');
    await ev(`(function(){ var rec = document.querySelectorAll('#clList .cl-rec')[2]; rec.querySelector('[data-cl-fold]').click(); return 1; })()`);
    pass(await ev(`document.querySelectorAll('#clList .cl-rec')[2].classList.contains('is-open') && document.querySelectorAll('#clList .cl-rec')[2].querySelector('.cl-sub em.bad') !== null`), '忙线那通：摊开、结局带 .bad（灰阶字重，不上红）');
    /* chips 筛选：语音档只留 6 通 */
    await ev(`document.querySelector('#clSeg [data-t="voice"]').click(); 1`); await sleep(150);
    pass(await ev(`document.querySelectorAll('#clList .cl-rec').length === 5`), '语音档筛后只剩 5 通');
    await ev(`document.querySelector('#clSeg [data-t="video"]').click(); 1`); await sleep(150);
    pass(await ev(`document.querySelectorAll('#clList .cl-rec').length === 2`), '视频档筛后只剩 2 通');
    pass(await ev(`document.querySelectorAll('#clList .cl-rec .cl-mn i')[0].textContent === '视频通话'`), '卡头写明「视频通话」');
    await ev(`XZ.closeSheet(); 1`); await sleep(150);

    console.log('\n[6] 抽屉入口 ＋ 范围分开算（2026-11-24 两页并成一入口）');
    await ev(`XZ.openDrawer(); 1`); await sleep(250);
    pass(await ev(`!!document.querySelector('.dw-qbtn[data-k="records"]') && !document.querySelector('.drawer-item[data-k="records"]')`), '抽屉顶部有「记录与统计」按钮（搜索聊天记录左边）');
    pass(await ev(`!document.querySelector('.drawer-item[data-k="stats"]') && !document.querySelector('.drawer-item[data-k="calllog"]')`), '反向对照：老 stats/calllog 两行已撤，不再各占一处');
    await ev(`document.querySelector('.dw-qbtn[data-k="records"]').click(); 1`);
    /* v154：记录与统计是**路由页**（#/records），不再是两层弹层；等这一页挂上来。 */
    for (let i = 0; i < 60; i++) {
      if (await ev(`XZ.view === 'records' && !!document.querySelector('#stTabs')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(250);
    pass(await ev(`XZ.view === 'records' && !!document.querySelector('.pane-host #stTabs') && !document.querySelector('.ov')`),
      '点抽屉行 → 记录与统计整页（路由，不压弹层）');
    pass(await ev(`!document.querySelector('.sheet-tabs') && !!document.querySelector('#stTabs') && !!document.querySelector('#stScope')`),
      '只有一层页签（外层「聊天统计/通话明细」那排已撤）＋ 范围一排');
    /* 通话明细：统计「通话」那格里一枚「看每一通 ›」钻进去（#/records/calls）。 */
    await ev(`document.querySelector('#stTabs [data-t="calls"]').click(); 1`); await sleep(250);
    await ev(`(document.querySelector('#stToCalls')||{click:function(){}}).click(); 1`); await sleep(500);
    pass(await ev(`XZ.view === 'records/calls' && !!document.querySelector('#clSeg') && !!document.querySelector('#clList')`),
      '「看每一通 ›」→ 通话明细整页（#/records/calls）');
    pass(await ev(`(document.querySelector('.tb-title')||{}).textContent === '通话明细'`), '明细页标题＝通话明细');
    await ev(`document.querySelector('.topbar .tb[data-go]').click(); 1`); await sleep(500);
    pass(await ev(`XZ.view === 'records' && !!document.querySelector('#stTabs') && !document.querySelector('#clList')`),
      '返回落回统计页，明细层已收');
    await ev(`document.querySelector('#stTabs [data-t="overview"]').click(); 1`); await sleep(150);
    await ev(`document.querySelector('#stTabs [data-t="overview"]').click(); 1`); await sleep(120);
    /* 换一位：第二位联系人的空账不该吃到 c0 的数（chips 是 paint 时画的——
       点一枚**没开着的**页签触发重画；点已开的会因 early-return 不重画） */
    await ev(`(function(){
      XZ.contacts().push({ id: 'c9', name: '另一位', sign: '', avatar: '', gender: '' });
      XZ.data.chats['c9'] = { id: 'c9', msgs: [] };
      document.querySelector('#stTabs [data-t="hours"]').click();   /* 触发重画，c9 的 chip 画出来 */
      return 1;
    })()`); await sleep(150);
    pass(await ev(`!!document.querySelector('#stScope [data-s="c9"]')`), '新增联系人后范围 chips 重画带上他');
    await ev(`document.querySelector('#stScope [data-s="c9"]').click(); 1`); await sleep(150);
    await ev(`document.querySelector('#stTabs [data-t="overview"]').click(); 1`); await sleep(120);
    /* v154：空态从「一张大白卡里一句 .st-acc」改成单一表面两行（.pane-empty b + small）。 */
    var acc9 = await ev(`(document.querySelector('#stPanel .pane-empty')||{textContent:''}).textContent`);
    pass(acc9 && acc9.indexOf('还没有聊天记录') >= 0, '这一位的空账：空态换成两行轻纸（.pane-empty）');
    await ev(`document.querySelector('#stTabs [data-t="calls"]').click(); 1`); await sleep(150);
    pass(await ev(`(document.querySelector('#stPanel .empty')||{textContent:''}).textContent.indexOf('这位还没有通话记录') >= 0`), '通话页签按范围说「这位还没有」');
    await ev(`XZ.closeSheet(); XZ.closeDrawer(); 1`); await sleep(150);

    console.log('\n[7] 硬隔离反向对照');
    /* 统计不吃状态卡/日程库那些「另一本账」；通话账不吃聊天 system 行 */
    pass(await ev(`(function(){
      var before = XZ.calls().length;
      XZ.push('system', '语音通话 · 0:12', null, 'c0');   /* 老口径的 system 行不进通话账 */
      return XZ.calls().length === before;
    })()`), '聊天里的 system 通话行不进 data.calls（账只在通话本体落）');

    console.log('\n控制台异常：' + errs.length);
    if (errs.length) errs.slice(0, 5).forEach(e => console.log('  ! ' + e.slice(0, 200)));
    pass(errs.length === 0, '无 JS 异常');
    console.log('\n==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    ws.close();
    chrome.kill('SIGKILL');
    if (server) server.close();
    cleanup();
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('HARNESS ERROR', e && e.stack || e);
    try { cleanup(); } catch (_) {}
    process.exit(2);
  }
})();
