/* ===========================================================
   _smoke_takeout_auto.cjs — TA 概率请你吃外卖（2026-11-24）
   跑法：node tools/_smoke_takeout_auto.cjs（自带 server，端口 8813）

   量这些：
   0. 出厂配置／权限默认开／首拍只排期不落单／设置面板那一行可调；
   1. 概率 0、权限关、夜间、一天封顶、路上已有单都挡得住（均有反向对照）；过点照常到点兑现；
   2. 命中：TA 付钱、我的余额不动、TA 侧小票卡带「请你」题签、账与卡同 id；
   3. 送达：TA 专属回执必来一次、删了卡就不回、自己点那一档仍掷一半；
   4. 群聊不排期、刷新后排期／订单／卡都在、控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8813;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-auto-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 852;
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 4000);
      while (Date.now() < end) {
        if (await ev(expr)) return true;
        await sleep(100);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ta=' + navToken + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await sleep(300);
      await ev(`(function(){var b=document.getElementById('boot'); if(b) b.remove(); return true;})()`);
      await sleep(150);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    /* 夜里这一轮会不会落，得由量具钉死——不拿跑测的钟点碰运气。 */
    await ev(`window.__nightReal = XZ.nightOn; XZ.nightOn = function(){return false;}; true`);

    console.log('\n[0] 出厂、首拍只排期、设置面板');
    const d0 = await ev(`(function(){
      var c=XZ.takeoutAutoCfg(), r=XZ.takeoutAutoRoot();
      var perm=XZ.PERMS.filter(function(m){return m.id==='takeoutAuto'})[0];
      return {cfg:{pct:c.pct,min:c.minMin,max:c.maxMin,daily:c.daily},
        on:XZ.permOn('takeoutAuto'), perm:!!perm, permDef:perm?perm.def!==false:false,
        at:r.at.c0||0, now:Date.now(), orders:XZ.takeoutOf('c0').length,
        msgs:[].filter.call(XZ.chat('c0').msgs,function(m){return m.kind==='takeout'}).length};
    })()`);
    ok('出厂 15% · 120~360 分 · 一天 1 顿', d0.cfg.pct === 15 && d0.cfg.min === 120 && d0.cfg.max === 360 && d0.cfg.daily === 1, JSON.stringify(d0.cfg));
    ok('权限项存在且默认开', d0.on === true && d0.perm === true && d0.permDef === true);
    ok('首拍只排期不落单', d0.at > d0.now && d0.orders === 0 && d0.msgs === 0, 'at-now=' + (d0.at - d0.now));

    const ui = await ev(`(function(){
      XZ.openTaPanel();
      var pctEl=document.querySelector('#stWmPct');
      var row=pctEl?pctEl.closest('.ta-row'):null;
      if(!row) return {row:false};
      var ids=['stWmAutoOn','stWmPct','stWmMin','stWmMax','stWmDaily'];
      var got={};ids.forEach(function(k){var e=document.querySelector('#'+k);got[k]=!!e});
      got.row=row.textContent.indexOf('TA 请你吃外卖')>=0;
      got.sum=row.querySelector('.ta-sum')?row.querySelector('.ta-sum').textContent:'';
      var pct=document.querySelector('#stWmPct');
      pct.value='77'; pct.dispatchEvent(new Event('change',{bubbles:true}));
      got.saved=XZ.takeoutAutoCfg().pct;
      pct.value='35'; pct.dispatchEvent(new Event('change',{bubbles:true}));
      got.restored=XZ.takeoutAutoCfg().pct;
      return got;
    })()`);
    ok('设置面板有这一行', ui.row === true, JSON.stringify(ui));
    ok('四个参数控件齐', ui.stWmAutoOn && ui.stWmPct && ui.stWmMin && ui.stWmMax && ui.stWmDaily);
    ok('摘要带概率与每日上限（现行口径，不再重复间隔）', /15%/.test(ui.sum) && /一天最多 1 顿/.test(ui.sum) && !/120~360/.test(ui.sum), ui.sum);
    ok('改概率当场落进判定的那份配置', ui.saved === 77 && ui.restored === 35, ui.saved + '/' + ui.restored);

    /* 每次掷签前把钟拨到过点、额度清零、闸全开；不督查后台那只 30 秒的钟。 */
    const arm = async (pct, keepDay) => ev(`(function(){
      var c=XZ.takeoutAutoCfg(), r=XZ.takeoutAutoRoot();
      c.pct=${pct}; r.at.c0=Date.now()-1000;
      if(!${!!keepDay}) XZ.takeoutAutoDay('c0').n=0;
      XZ.permSet('takeoutAuto',true); XZ.nightOn=function(){return false;};
      return true;
    })()`);
    const snap = async () => ev(`(function(){
      var arr=XZ.takeoutOf('c0'), w=XZ.rpWallet('c0');
      var t=arr.filter(function(o){return o&&o.by==='ta'});
      return {n:arr.length, pro:t.length, myFen:w.my, taFen:w.ta,
        day:XZ.takeoutAutoDay('c0').n,
        at:XZ.takeoutAutoRoot().at.c0, now:Date.now(),
        cards:[].filter.call(XZ.chat('c0').msgs,function(m){return m.kind==='takeout'}).length};
    })()`);

    /* 2026-12-04：TA 那一侧多了「只发看看 / 求我买」两条姊妹分支（各一天一次）。
       这一支量的是「真点一顿」，先把这两条的概率钉成 0。 */
    await ev(`(function(){XZ.wishTaSet('c0', {share:0, ask:0});return true;})()`);
    console.log('\n[1] 概率、总闸、夜间、过期、额度、路上单');
    await arm(0);
    const r0 = await ev(`XZ.takeoutAutoTick()`);
    const s0 = await snap();
    ok('概率 0 不点单（反向）', r0.reason === 'miss' && s0.n === 0 && s0.cards === 0, r0.reason);
    ok('没中也重排下一次', s0.at > s0.now, 'at-now=' + (s0.at - s0.now));

    await arm(100);
    const off = await ev(`(function(){XZ.permSet('takeoutAuto',false); return XZ.takeoutAutoTick()})()`);
    const sOff = await snap();
    ok('总闸关着不点单（反向）', off.reason === 'off' && sOff.n === 0, off.reason);
    await ev(`XZ.permSet('takeoutAuto',true); true`);

    await arm(100);
    const night = await ev(`(function(){XZ.nightOn=function(){return true;}; var r=XZ.takeoutAutoTick(); XZ.nightOn=function(){return false;}; return r})()`);
    const sNight = await snap();
    ok('夜间让过去（反向）', night.reason === 'night' && sNight.n === 0, night.reason);

    await arm(100);
    const overdue = await ev(`(function(){XZ.takeoutAutoRoot().at.c0=Date.now()-20*60*1000; return XZ.takeoutAutoTick()})()`);
    const sOverdue = await snap();
    ok('过点 20 分钟回前台照常到点兑现下一单并重排未来',
      overdue.ordered === 'c0' && sOverdue.pro === 1 && sOverdue.at > sOverdue.now, JSON.stringify(overdue));
    /* 这一单是兑现验证造的：清掉订单与额度，免得挡住下面「命中落账」那一段 */
    await ev(`(function(){ XZ.data.takeout.c0 = []; XZ.takeoutAutoDay('c0').n = 0; XZ.touch(); return true; })()`);

    console.log('\n[2] 命中落账：TA 付钱、TA 侧小票卡');
    await arm(100);
    const before = await snap();
    const hit = await ev(`XZ.takeoutAutoTick()`);
    const after = await snap();
    await until(`(function(){var e=document.querySelector('.msg.takeout .wm-by');return !!e && e.textContent.indexOf('请你')>=0})()`, 2500);
    const card = await ev(`(function(){
      var ms=XZ.chat('c0').msgs, m=null;
      for(var i=ms.length-1;i>=0;i--) if(ms[i]&&ms[i].kind==='takeout'){m=ms[i];break;}
      var el=document.querySelector('.msg.takeout .wm-by');
      return {from:m&&m.from, by:m&&m.takeout&&m.takeout.by, to:m&&m.takeout&&m.takeout.to,
        id:m&&m.takeout&&m.takeout.id, note:m&&m.takeout&&m.takeout.note,
        badge:el?el.textContent:'', shop:m&&m.takeout&&m.takeout.shop};
    })()`);
    ok('掷中落一单', hit.ordered === 'c0' && after.n === before.n + 1 && after.pro === 1, hit.reason + ' n=' + after.n);
    ok('钱从 TA 余额扣，我的不动', after.taFen < before.taFen && after.myFen === before.myFen, before.taFen + '→' + after.taFen);
    ok('卡是 TA 发的、送到你这边', card.from === 'ta' && card.by === 'ta' && card.to === 'me', JSON.stringify(card));
    ok('卡上有「TA 请你」题签', card.badge.indexOf('请你') >= 0, card.badge);
    ok('单、卡、账同一 id', await ev(`(function(){var o=XZ.takeoutOf('c0')[0],ms=XZ.chat('c0').msgs;
      return ms.some(function(m){return m.kind==='takeout'&&m.takeout.id===o.id})})()`));
    ok('当天额度记了一顿', after.day === 1 && after.at > after.now, 'day=' + after.day);

    await arm(100, true);
    const capped = await ev(`XZ.takeoutAutoTick()`);
    const sCap = await snap();
    ok('一天封顶挡住第二顿', capped.reason === 'daily' && sCap.n === 1, capped.reason);
    /* 先让第一单送到，否则「路上单互斥」会抢在额度前面，把反向对照吃掉。 */
    await ev(`(function(){
      var o=XZ.takeoutOf('c0')[0];
      o.stepAt=[Date.now()-90000,Date.now()-60000,Date.now()-30000];
      o.status='placed'; XZ.takeoutSettle('c0'); return true;
    })()`);
    await ev(`XZ.takeoutAutoCfg().daily=2; true`);
    await arm(100, true);
    const uncapped = await ev(`XZ.takeoutAutoTick()`);
    const sUncap = await snap();
    ok('反向：放宽到两顿就能再点', uncapped.ordered === 'c0' && sUncap.n === 2, uncapped.reason + ' n=' + sUncap.n);

    await ev(`XZ.takeoutAutoCfg().daily=3; true`);
    await arm(100, true);
    const busy = await ev(`XZ.takeoutAutoTick()`);
    const sBusy = await snap();
    ok('已有单在路上不叠单（反向）', busy.reason === 'busy' && sBusy.n === 2, busy.reason + ' n=' + sBusy.n);

    await ev(`(function(){
      var list=XZ.contacts();
      list.push({id:'g1',name:'测试群',kind:'group',members:[]});
      return true;
    })()`);
    await arm(100);
    await ev(`XZ.takeoutAutoTick()`);
    const grp = await ev(`(function(){var r=XZ.takeoutAutoRoot();return {at:r.at.g1||0,orders:(XZ.data.takeout.g1||[]).length}})()`);
    ok('群聊不排期不点单', grp.at === 0 && grp.orders === 0, JSON.stringify(grp));
    await ev(`(function(){XZ.data.contacts=XZ.data.contacts.filter(function(c){return c.id!=='g1'}); return true})()`);

    console.log('\n[3] 送达回执：专属话池，只来一次');
    const receipt = await ev(`(function(){
      var o=XZ.takeoutOf('c0').filter(function(x){return x.by==='ta'})[0];
      var ms=XZ.chat('c0').msgs, card=ms.filter(function(m){return m.kind==='takeout'&&m.takeout.id===o.id})[0];
      XZ.data.takeout.c0=XZ.data.takeout.c0.filter(function(x){return x!==o});
      o.status='placed'; o.replied=false; o.stepAt=[Date.now()-90000,Date.now()-60000,Date.now()-30000];
      XZ.data.takeout.c0.unshift(o);
      card.takeout.status='placed'; card.takeout.arrivedAt=0;
      var n=ms.length;
      XZ.takeoutSettle('c0');
      var added=ms.slice(n);
      var first=added.map(function(m){return m.text||''});
      var n2=ms.length;
      XZ.takeoutSettle('c0');
      return {st:o.status, replied:o.replied, first:first, dup:ms.length-n2,
        pro:XZ.TAKEOUT_SAY.pro.indexOf(first[0])>=0, from:added[0]&&added[0].from};
    })()`);
    ok('状态推到已送达', receipt.st === 'arrived', receipt.st);
    ok('TA 必说一句且用请客话池', receipt.first.length === 1 && receipt.pro && receipt.from === 'ta', receipt.first.join('|'));
    ok('回执只来一次', receipt.dup === 0, 'dup=' + receipt.dup);

    const noCard = await ev(`(function(){
      var o=XZ.takeoutAutoOrder('c0',{shopId:'wms_noodle',itemIds:['wmi_n1'],note:'量具用'});
      var ms=XZ.chat('c0').msgs;
      for(var i=ms.length-1;i>=0;i--) if(ms[i]&&ms[i].kind==='takeout'&&ms[i].takeout.id===o.id){ms.splice(i,1);break;}
      o.stepAt=[Date.now()-90000,Date.now()-60000,Date.now()-30000]; o.status='placed'; o.replied=false;
      var n=ms.filter(function(m){return XZ.TAKEOUT_SAY.pro.indexOf(m.text)>=0}).length;
      XZ.takeoutSettle('c0');
      return {replied:o.replied, added:ms.filter(function(m){return XZ.TAKEOUT_SAY.pro.indexOf(m.text)>=0}).length-n,
        sys:ms.filter(function(m){return m.from==='system'&&m.takeoutArrived===o.id}).length};
    })()`);
    ok('反向：小票被删就不对着空气回话', noCard.replied === true && noCard.added === 0, JSON.stringify(noCard));
    ok('小票被删也要留一行系统小字（通知不对空）', noCard.sys === 1, JSON.stringify(noCard));

    const half = await ev(`(function(){
      var rand=Math.random, o={id:'wmSelfProbe',stepAt:[Date.now()-90000,Date.now()-60000,Date.now()-30000],
        status:'placed',replied:false,to:'me',fen:100};
      XZ.takeoutOf('c0').unshift(o);
      var ms=XZ.chat('c0').msgs;
      var dummy={id:'mSelfProbe',from:'me',text:'',t:Date.now(),kind:'takeout',
        takeout:{id:'wmSelfProbe',status:'placed'}};
      ms.push(dummy);
      var n=ms.length;
      Math.random=function(){return 0.9};
      XZ.takeoutSettle('c0');
      /* 2026-11-28 新口径：没抽到那句也要留一行系统小字（通知必发，聊天里得对得上）。
         取数照 from/kind 抓，别只数条数。 */
      var a1=ms.slice(n).map(function(m){return {from:m.from,kind:m.kind||'',text:m.text||'',mark:m.takeoutArrived||''}});
      o.replied=false; o.status='placed';
      Math.random=function(){return 0.1};
      XZ.takeoutSettle('c0');
      var a2=ms.slice(n+a1.length).map(function(m){return {from:m.from,kind:m.kind||'',text:m.text||'',mark:m.takeoutSay||''}});
      Math.random=rand;
      XZ.data.takeout.c0=XZ.data.takeout.c0.filter(function(x){return x!==o});
      for(var i=ms.length-1;i>=0;i--) if(ms[i]===dummy){ms.splice(i,1);break;}
      return {skip:a1,said:a2};
    })()`);
    ok('自己吃那档仍只掷一半：没中落一行系统小字', half.skip.length === 1 &&
      half.skip[0].from === 'system' && half.skip[0].mark === 'wmSelfProbe' &&
      half.skip[0].text.indexOf('外卖到了：') === 0, JSON.stringify(half.skip));
    ok('掷中那句仍是 TA 回执、带禁撤回记号', half.said.length === 1 &&
      half.said[0].from === 'ta' && half.said[0].mark === 'wmSelfProbe', JSON.stringify(half.said));

    console.log('\n[4] 刷新持久与控制台');
    const beforeReload = await ev(`(function(){
      var o=XZ.takeoutOf('c0')[0];
      return {n:XZ.takeoutOf('c0').length, at:XZ.takeoutAutoRoot().at.c0, id:o&&o.id};
    })()`);
    await nav();
    await ev(`XZ.nightOn=function(){return false;}; true`);
    const afterReload = await ev(`(function(){
      var o=XZ.takeoutOf('c0')[0];
      return {n:XZ.takeoutOf('c0').length, at:XZ.takeoutAutoRoot().at.c0, id:o&&o.id,
        badge:!!document.querySelector('.msg.takeout .wm-by')};
    })()`);
    ok('刷新后排期还在', afterReload.at === beforeReload.at, beforeReload.at + ' / ' + afterReload.at);
    ok('刷新后订单与卡还在', afterReload.n === beforeReload.n && afterReload.id === beforeReload.id && afterReload.badge,
      afterReload.n + ' / ' + afterReload.badge);
    const own = errors.filter(function (e) { return /takeoutAuto|takeoutAutoCfg|takeoutAutoTick|wm-by/.test(e); });
    ok('无本功能异常', own.length === 0, own.slice(0, 3).join(' | '));
    if (errors.length) console.log('  （页面其它异常 ' + errors.length + ' 条，已按来源过滤）');

    console.log('\n合计 ' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具崩了：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
