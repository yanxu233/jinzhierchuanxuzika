/* 经期记录量具（tools/_smoke_period.cjs）
   守五件事（2026-11-20）：
   ① 内核与出厂：XZ.Period 在、data.period 出厂档在、load 白名单接得住（刷新不丢）；
   ② 记录与预测：add/update/remove，平均周期按相邻开始日算，nextStart = 末次 + 周期；
   ③ 日历状态：dayState 把实际经期/预测/平常分开，过去的预测不画；
   ④ 入口与整页：抽屉「其他功能」有经期记录行，点了进 #/period 整页；
   ⑤ DOM 交互：点「记一次」开面板、填日期存下、列表更新、点行改、基准设置。
   用法：node tools/_smoke_period.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL_BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-period-' + Date.now());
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
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('period.js') >= 0;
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

    const tok = 'pd' + Date.now() + Math.random().toString(36).slice(2);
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

    console.log('\n[1] 内核与出厂');
    pass(await ev(`typeof XZ.Period === 'object' && typeof XZ.ViewPeriod === 'object'`), 'XZ.Period / XZ.ViewPeriod 都在');
    pass(await ev(`XZ.data.period && Array.isArray(XZ.data.period.cycles) && XZ.data.period.cycleLen===28`), 'data.period 出厂档在');
    pass(await ev(`XZ.Period.records().length === 0 && XZ.Period.nextStart() === null`), '空档：没有记录、没有预测');
    pass(await ev(`XZ.Period.stale() === null`), '空档没有过期未收尾的记录');
    /* 加权口径单独验：早期 20、近期 40 两段，全程平均 30，越近权重越大应偏到 33 */
    var wtest = await ev(`(function(){
      var P=XZ.Period,t=P.today();
      var a=P.add({start:P.addDays(t,-60),end:P.addDays(t,-56)});
      var b=P.add({start:P.addDays(t,-40),end:P.addDays(t,-36)});
      var c=P.add({start:t,end:''});
      var got=P.avgCycle();
      P.remove(a.id);P.remove(b.id);P.remove(c.id);
      return got;
    })()`);
    pass(wtest === 33, '平均周期按最近加权：早 20 近 40 得 33，不拿全程平均 30');
    /* 浮动窗口跟着波动走：规律 28/28 → ±1，忽长忽短 20/40 → ±4 */
    var fz = await ev(`(function(){
      var P=XZ.Period,t=P.today(),a,b,c,out={};
      a=P.add({start:P.addDays(t,-56),end:''});b=P.add({start:P.addDays(t,-28),end:''});c=P.add({start:t,end:''});
      out.regular=P.diff(P.rangeOf(t).lo,t);
      P.remove(a.id);P.remove(b.id);P.remove(c.id);
      a=P.add({start:P.addDays(t,-60),end:''});b=P.add({start:P.addDays(t,-40),end:''});c=P.add({start:t,end:''});
      out.rough=P.diff(P.rangeOf(t).lo,t);
      P.remove(a.id);P.remove(b.id);P.remove(c.id);
      return out;
    })()`);
    pass(fz && fz.regular === 1 && fz.rough === 4, '预测区间跟着波动走：规律 ±1、忽长忽短 ±4');

    console.log('\n[2] 记录与预测');
    /* 造三次记录：开始日相隔 28、30 天，各持续 5 天 —— 平均周期按间隔算 ≈29。 */
    var seeded = await ev(`(function(){
      var P=XZ.Period, t=P.today();
      var d1=P.addDays(t,-70), d2=P.addDays(d1,28), d3=P.addDays(d2,30);
      var a=P.add({start:d1,end:P.addDays(d1,4),note:'第一次'});
      var b=P.add({start:d2,end:P.addDays(d2,4)});
      var c=P.add({start:d3,end:''});   /* 进行中，没填结束 */
      return {n:P.records().length, avg:P.avgCycle(), len:P.avgPeriod(), next:P.nextStart(), last:c.start, ids:[a.id,b.id,c.id]};
    })()`);
    pass(seeded && seeded.n === 3, 'add 三次，records 拿到 3 条');
    pass(seeded && seeded.avg === 29, '平均周期按相邻开始日间隔算＝29（28 与 30 的平均）');
    pass(seeded && seeded.len === 5, '平均经期天数＝5');
    pass(seeded && seeded.next === await ev(`XZ.Period.addDays(${JSON.stringify(seeded.last)},29)`), 'nextStart = 末次开始日 + 平均周期');
    pass(await ev(`XZ.Period.predict(3).length===3 && XZ.Period.predict(3)[0].start===XZ.Period.nextStart()`), 'predict 给未来三次，第一次＝nextStart');
    pass(await ev(`(function(){var P=XZ.Period,p=P.predict(1)[0],r=P.rangeOf(p.start),f=P.diff(r.lo,p.start);return f>=1&&f<=4&&f===P.diff(p.start,r.hi)&&p.lo===r.lo&&p.hi===r.hi;})()`), '预测带前后对称的浮动窗口（1~4 天），不写死一个日子');
    pass(await ev(`(function(){var P=XZ.Period;var s=P.status();return s.kind==='wait' && s.days>=0;})()`), 'status：未来时给 wait 态');

    console.log('\n[3] 日历标记 dayState');
    pass(await ev(`(function(){var P=XZ.Period;var r=P.records()[0],sp=P.spanOf(r);return P.dayState(sp.start)==='period' && P.dayState(sp.end)==='period';})()`), '实际经期首末日都标 period');
    pass(await ev(`(function(){var P=XZ.Period;var nx=P.nextStart();return P.dayState(nx)==='predict';})()`), '下一次开始日标 predict');
    pass(await ev(`(function(){var P=XZ.Period;var old=P.addDays(P.today(),-120);return P.dayState(old)==='';})()`), '很久以前的非经期日不画过去的预测');
    pass(await ev(`(function(){var P=XZ.Period;var d=P.addDays(P.nextStart(),3);return P.dayState(d)==='predict';})()`), '预测经期区间内都标 predict');

    console.log('\n[4] 改 / 删 / 基准');
    var id0 = seeded.ids[0];
    pass(await ev(`(function(){var P=XZ.Period,c=P.update(${JSON.stringify(id0)},{note:'改过的备注'});return !!c && c.note==='改过的备注';})()`), 'update 改备注生效');
    pass(await ev(`(function(){var P=XZ.Period;P.setSettings({cycleLen:31,periodLen:6});var s=P.settings();return s.cycleLen===31&&s.periodLen===6;})()`), 'setSettings 改基准生效');
    pass(await ev(`(function(){var P=XZ.Period;return P.avgCycle()===29;})()`), '有两条以上记录时，平均周期仍按实际算（基准只兜底）');
    pass(await ev(`(function(){var P=XZ.Period;var n=P.records().length;P.remove(${JSON.stringify(id0)});return P.records().length===n-1;})()`), 'remove 删一条生效');
    /* 删到只剩 1 条 → 平均周期回落到基准 31 */
    pass(await ev(`(function(){var P=XZ.Period;P.remove(${JSON.stringify(seeded.ids[1])});return P.records().length===1 && P.avgCycle()===31;})()`), '记录不足两条时平均周期回落到基准 31');

    console.log('\n[5] 刷新后还在（load 白名单）');
    var before = await ev(`JSON.stringify(XZ.Period.records())+'|'+XZ.Period.settings().cycleLen`);
    const tok3 = tok + 'c';
    await ev(`location.search='?_ms=${tok3}'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok3)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    var after = await ev(`JSON.stringify(XZ.Period.records())+'|'+XZ.Period.settings().cycleLen`);
    pass(before === after, '刷新后记录与基准都在（period 白名单接住了）');

    console.log('\n[6] 抽屉入口与整页');
    await ev(`location.hash='#/home'; 1`); await sleep(400);
    await ev(`XZ.openDrawer(); 1`); await sleep(250);
    pass(await ev(`!!document.querySelector('.drawer-item[data-k="period"]')`), '抽屉「其他功能」有经期记录行');
    var row = await ev(`(function(){var e=document.querySelector('.drawer-item[data-k="period"]');if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    if (row) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: row.x, y: row.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: row.x, y: row.y, button: 'left', clickCount: 1 });
    }
    await sleep(500);
    pass(await ev(`location.hash==='#/period' && !!document.querySelector('.view.pdpage')`), '点击进 #/period 整页');
    pass(await ev(`!!document.querySelector('.pd-hero') && !!document.querySelector('.pd-cal') && !!document.querySelector('.pd-list')`), '整页有状态卡 / 月历 / 记录列表');
    pass(await ev(`document.querySelectorAll('.pd-cell.period').length > 0`), '月历把记过的经期染出来了');
    /* 预测往往落在下个月，而月历默认停在当月——翻到预测那个月再看（翻月是本地行为，不落盘）。 */
    var predictMonth = await ev(`(function(){var n=XZ.Period.nextStart();return n?+n.split('-')[1]:0;})()`);
    var curMonth = await ev(`(function(){var d=new Date();return d.getMonth()+1;})()`);
    var step = (predictMonth - curMonth + 12) % 12;
    for (var s = 0; s < step; s++) { await ev(`document.querySelector('.pd-nav[data-nav="1"]').click(); 1`); await sleep(60); }
    pass(await ev(`document.querySelectorAll('.pd-cell.predict').length > 0`), '翻到预测月，月历把预测的经期描出来了');
    /* 记录行的「距上次」必须恒为正——早先写反过方向，最新那条显示成「距下次 -26 天」。 */
    pass(await ev(`(function(){var t=Array.prototype.map.call(document.querySelectorAll('.pd-row-m small'),function(e){return e.textContent;}).join('|');return t.indexOf('-')<0;})()`), '记录行的间隔数没有负数');
    pass(await ev(`document.querySelector('.pd-stats').textContent.indexOf('下次预计')>=0`), '顶部三格第三格换成下次预计，不再是计数');
    pass(await ev(`document.querySelector('.pd-hero-word small').textContent.indexOf('前后浮动')>=0`), '等待态的预计日子用区间口径说出来');

    console.log('\n[7] DOM 交互：记一次');
    await ev(`document.querySelector('#pdAdd').click(); 1`); await sleep(200);
    pass(await ev(`!!document.querySelector('.ov .sheet-bd #pdStart') && !!document.querySelector('.ov .sheet-ft #pdSave')`), '点「记一次」开面板，底栏有存钮');
    var nBefore = await ev(`XZ.Period.records().length`);
    /* 用一个日期填进开始框，再点存 */
    var dNew = await ev(`XZ.Period.addDays(XZ.Period.today(),-40)`);
    await ev(`(function(){var e=document.querySelector('#pdStart');e.value=${JSON.stringify(dNew)};e.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await ev(`document.querySelector('.ov .sheet-ft #pdSave').click(); 1`); await sleep(250);
    pass(await ev(`XZ.Period.records().length === ${nBefore}+1`), '存下后记录 +1');
    pass(await ev(`!document.querySelector('.ov .sheet-bd #pdStart')`), '存下后面板关闭');

    console.log('\n[8] 基准设置面板');
    await ev(`document.querySelector('#pdSet').click(); 1`); await sleep(200);
    pass(await ev(`!!document.querySelector('#pdCycle') && !!document.querySelector('#pdLen')`), '基准面板有两格输入');
    await ev(`(function(){document.querySelector('#pdCycle').value=30;document.querySelector('#pdLen').value=6;return 1;})()`);
    await ev(`document.querySelector('.ov .sheet-ft #pdSetSave').click(); 1`); await sleep(250);
    pass(await ev(`XZ.Period.settings().cycleLen===30 && XZ.Period.settings().periodLen===6`), '基准存下后生效');

    console.log('\n[8.5] 过期提醒 / 收尾 / 经期态下次 / 今天辨识 / 未来只读');
    /* 此时 c(t-12 进行中) 已远超平均天数 → stale；dNew(t-40) 有结束日 */
    pass(await ev(`(function(){var c=XZ.Period.stale();return !!c && !c.end;})()`), '远超平均天数的进行中记录被判为过期');
    pass(await ev(`!!document.querySelector('#pdNudgeBtn')`), '过期记录在大卡下方给出补结束日的提示条');
    await ev(`document.querySelector('#pdNudgeBtn').click(); 1`); await sleep(220);
    pass(await ev(`!!document.querySelector('.ov .sheet-bd #pdEnd') && !document.querySelector('#pdFinish')`), '点提示条打开那条记录，且不给「就在今天结束」（免拉出几十天假经期）');
    await ev(`XZ.closeSheet(); 1`); await sleep(160);
    /* 把开始日改到昨天，变成正常进行中——再验一键收尾与经期态 */
    await ev(`(function(){
      var P=XZ.Period;
      P.records().forEach(function(x){ if(!x.end) P.update(x.id,{end:P.addDays(x.start,4)}); });
      var c=P.records().slice(-1)[0];
      P.update(c.id,{start:P.addDays(P.today(),-1),end:''});
      return 1;
    })()`);
    await ev(`location.hash='#/home'; 1`); await sleep(300);
    await ev(`location.hash='#/period'; 1`); await sleep(420);
    pass(await ev(`!document.querySelector('#pdNudgeBtn')`), '补正后过期提示条消失');
    pass(await ev(`(function(){var t=document.querySelector('.pd-hero-word small').textContent;return t.indexOf('结束')>=0 && t.indexOf('下次')>=0;})()`), '经期中大卡也说出预计结束日与下次');
    pass(await ev(`(function(){var e=document.querySelector('.pd-cell.today');return !!e && e.classList.contains('period') && getComputedStyle(e).boxShadow.indexOf('inset')>=0;})()`), '今天落在经期实底上仍有内环，认得出是哪天');
    pass(await ev(`(function(){var e=document.querySelector('.pd-row');if(!e)return false;var c=XZ.Period.byId(e.dataset.id);return !!c && !c.end;})()`), '列表最新那条是正常进行中的记录');
    await ev(`document.querySelector('.pd-row').click(); 1`); await sleep(220);
    pass(await ev(`!!document.querySelector('.ov .sheet-bd #pdFinish')`), '正常进行中的记录面板有「就在今天结束」');
    await ev(`document.querySelector('#pdFinish').click(); 1`); await sleep(260);
    pass(await ev(`XZ.Period.records().slice(-1)[0].end===XZ.Period.today()`), '一键收尾把结束日落到今天');
    pass(await ev(`!document.querySelector('.ov .sheet-bd #pdFinish')`), '收尾后面板自动关闭');
    /* 翻到下个月点第一格（必定是未来日），确认不弹新增面板 */
    await ev(`document.querySelector('.pd-nav[data-nav="1"]').click(); 1`); await sleep(140);
    var fut = await ev(`(function(){var e=document.querySelector('[data-day]');return e?e.dataset.day:'';})()`);
    if (fut) {
      await ev(`document.querySelector('[data-day="${fut}"]').click(); 1`); await sleep(160);
      pass(await ev(`!document.querySelector('.ov .sheet-bd #pdStart')`), '点未来日子不弹新增面板');
    } else pass(true, '点未来日子不弹新增面板（无可选未来日）');

    console.log('\n[9] 回聊天页不串账');
    await ev(`location.hash='#/home'; 1`); await sleep(350);
    /* 前面删了两条、新记一条：3-2+1=2 条 */
    pass(await ev(`!!document.querySelector('.view.cx') && XZ.Period.records().length === 2`), '回聊天页正常，经期账还在');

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
