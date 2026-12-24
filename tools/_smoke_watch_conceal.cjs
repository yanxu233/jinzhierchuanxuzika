/* ===========================================================
   _smoke_watch_conceal.cjs — 全天监视的「暂时隐蔽」口径
   跑法：node tools/_smoke_watch_conceal.cjs（自起 8997，CDP，需 Chrome）
   口径（2026-12-04）：
    · 监视是全天常驻的，没有「进入翻看的概率」；
    · 露相窗到点直接开（不再掷概率），平时聊天页/浮窗都不露标；
    · 只有露相窗里才出现「正在翻看」；但引用旧话/跨会话/转来不挑露相窗（2026-12-06）。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT0 = 8997;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-watch-conceal-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + n + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + n + (extra ? '  ' + JSON.stringify(extra) : '')); }
}
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  const srcOf = (f) => fs.readFileSync(path.join(rootDir, f), 'utf8');

  /* ---------- 源码口径：概率退役、标识只在露相窗 ---------- */
  console.log('\n[0] 源码：没有概率闸 / 标识走 watchOn');
  const core = srcOf('js/core.js');
  const watchSrc = srcOf('js/watch.js');
  const cxSrc = srcOf('js/view-chuanxun.js');
  const appSrc = srcOf('js/app.js');
  ok('watchNorm 不再收 pct', core.indexOf('pct: mailNum(w.pct') < 0);
  ok('watchTick 到点直接开窗', core.indexOf('到点就露相') >= 0);
  ok('监视页没有 wvPct / 概率行', watchSrc.indexOf('wvPct') < 0 && watchSrc.indexOf('id="wvPct"') < 0);
  ok('监视页改叫「露相节奏」', watchSrc.indexOf('露相节奏') >= 0);
  ok('聊天页小标走 watchOn', cxSrc.indexOf('var wpeek = !!(XZ.watchOn && XZ.watchOn(watchCid));') >= 0);
  /* ⚠ js/app.js 曾在满盘事故后被恢复成压缩短名、又恢复成可读源码：
     源码判据两套都收（引号、短名/长名），只认属性与字符串。 */
  ok('APK 小窗 watchText 走 watchOn', /=== ["']full["'] && [A-Za-z_$]+\.watchOn && [A-Za-z_$]+\.watchOn\(\) && [A-Za-z_$]+\.watchByName/.test(appSrc));
  ok('网页小窗眼睛走 watchOn', /\.watchOn && [A-Za-z_$]+\.watchByName && [A-Za-z_$]+\.watchOn\([A-Za-z_$]+\)/.test(appSrc));
  ok('回复设置里死接线已清', appSrc.indexOf('stWatchPct') < 0);
  ok('使用时长/作息有真账', core.indexOf('watchUseTick') >= 0 && core.indexOf('XZ.watchUsage') >= 0);
  ok('开场 seed 会挑 usage / routine', cxSrc.indexOf("kind: 'usage'") >= 0 && cxSrc.indexOf("kind: 'routine'") >= 0);
  ok('APK 探头另用一条钟', /\.apkNextAt/.test(appSrc) && /\.apkN = \(.*\.apkN \|\| 0\) \+ 1/.test(appSrc));
  ok('TA 会在聊天里说一句（有概率/冷却）', core.indexOf('XZ.watchMaybeSay') >= 0 && core.indexOf('3600000') >= 0);
  ok('按人范围有读/写口', core.indexOf('XZ.watchScopeOf') >= 0 && core.indexOf('XZ.watchScopeSet') >= 0);
  ok('监视页有权限钮/五格范围（2026-12-08 并进统一页）', watchSrc.indexOf('wv-scope') >= 0 && watchSrc.indexOf('data-wvps') >= 0);
  ok('夜里锁会落系统消息', srcOf('js/care.js').indexOf('把灯关了') >= 0 && srcOf('js/care.js').indexOf("XZ.push('system'") >= 0);

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT0, '127.0.0.1', r));

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let PORT = 0, ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(PORT, '/json/list'); if (list && list.length) break; } catch (e) {}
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
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' + String((d && d.exception && d.exception.description) || '').slice(0, 400));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(160); }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT0 + '/index.html?' + tok + '#/home' });
      for (let i = 0; i < 100; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(300);

    const ids = await ev(`(function(){
      var c0 = XZ.contacts()[0].id;
      var b = XZ.addContact({ name: '乙' });
      XZ.touch();
      return { c0: c0, b: b.id };
    })()`);
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.watchOnSet(${JSON.stringify(ids.b)}, true); XZ.contact(${JSON.stringify(ids.c0)});`);
    await ev(`XZ.watchSet({ on: true, minMin: 600, maxMin: 720, durMin: 5, durMax: 5, quotePct: 100 }); XZ.data.watch.byCid = {}; XZ.data.watch.until = 0; XZ.data.watchNextAt = 0; XZ.touch();`);
    await sleep(320);

    console.log('\n[1] 平时：开着也不露标');
    ok('聊天页没有标', await ev(`document.querySelector('#cxWatch').hidden`));
    ok('状态写「全天在看 · 此刻没露相」', /全天在看 · 此刻没露相/.test(await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`)), await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`));
    ok('全局摘要仍是全天常驻', /2 位全天在看/.test(await ev(`XZ.watchGlobalText()`)), await ev(`XZ.watchGlobalText()`));

    console.log('\n[2] 露相窗：到点直接开、标出现、能取料');
    await ev(`(function(){var cid=${JSON.stringify(ids.c0)};XZ.push('me','三天前的一句话',null,cid);var ms=XZ.chat(cid).msgs;ms[ms.length-1].t=Date.now()-3*86400000;XZ.touch();return 1;})()`);
    ok('窗口外也能引用（监视全天常驻）', !!(await ev(`(function(){var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}];if(b)b.lastLeakAt=0;return XZ.watchLeakQuote(${JSON.stringify(ids.c0)});})()`)));
    const ticked = await ev(`(function(){var cid=${JSON.stringify(ids.c0)};XZ.data.watch.byCid[cid]={until:0,lastLeakAt:0,peekN:0,peekNextAt:Date.now()-100,seen:null,log:[]};XZ.data.watch.until=0;XZ.data.watchNextAt=0;return XZ.watchTick();})()`);
    ok('到点就开（不再掷概率）', !!(ticked && ticked.reason === 'start') && await ev(`XZ.watchOn(${JSON.stringify(ids.c0)})`), JSON.stringify(ticked));
    await ev(`XZ.touch()`);
    await sleep(320);
    ok('露相窗里标出现', await ev(`!document.querySelector('#cxWatch').hidden`));
    ok('小标写「正在翻看」', /正在翻看/.test(await ev(`document.querySelector('#cxWatch .cwx-tx').textContent`)), await ev(`document.querySelector('#cxWatch .cwx-tx').textContent`));
    ok('title 带剩余分钟', /还剩/.test(await ev(`document.querySelector('#cxWatch').title`)) && /分钟/.test(await ev(`document.querySelector('#cxWatch').title`)), await ev(`document.querySelector('#cxWatch').title`));
    ok('窗口内引用能取到料', !!(await ev(`XZ.watchLeakQuote(${JSON.stringify(ids.c0)})`)));

    console.log('\n[3] 窗口结束：标收起、引用停下');
    await ev(`XZ.data.watch.byCid[${JSON.stringify(ids.c0)}].until = 0; XZ.data.watch.until = 0; XZ.data.watchNextAt = 0; XZ.touch()`);
    await sleep(320);
    ok('露相结束标又收起', await ev(`document.querySelector('#cxWatch').hidden`));
    ok('窗口结束引用照旧（不再挑露相）', !!(await ev(`(function(){var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}];if(b)b.lastLeakAt=0;return XZ.watchLeakQuote(${JSON.stringify(ids.c0)});})()`)));

    console.log('\n[4] 收回 / 群聊 / 总开关');
    await ev(`XZ.watchStartNow(${JSON.stringify(ids.c0)}); XZ.watchOnSet(${JSON.stringify(ids.c0)}, false); XZ.touch()`);
    await sleep(260);
    ok('收回这一位：没有标', await ev(`document.querySelector('#cxWatch').hidden`));
    ok('收回这一位：watchAlways 为假', await ev(`!XZ.watchAlways(${JSON.stringify(ids.c0)})`));
    await ev(`XZ.watchOnSet(${JSON.stringify(ids.c0)}, true); XZ.touch()`);
    const gid = await ev(`(function(){var g=XZ.addContact({name:'群',kind:'group',members:[${JSON.stringify(ids.c0)}]});XZ.touch();return g.id;})()`);
    await ev(`XZ.contact(${JSON.stringify(gid)}); XZ.touch()`);
    await sleep(320);
    ok('群聊：没有标', await ev(`document.querySelector('#cxWatch').hidden`));
    ok('群聊状态写「不参与」', /不参与/.test(await ev(`XZ.watchStatusText(${JSON.stringify(gid)})`)), await ev(`XZ.watchStatusText(${JSON.stringify(gid)})`));
    await ev(`XZ.contact(${JSON.stringify(ids.c0)}); XZ.watchSet({ on: false }); XZ.touch()`);
    await sleep(320);
    ok('总开关关：没有标', await ev(`document.querySelector('#cxWatch').hidden`));
    ok('总开关关：状态写「关着」', /关着/.test(await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`)), await ev(`XZ.watchStatusText(${JSON.stringify(ids.c0)})`));
    await ev(`XZ.watchSet({ on: true }); XZ.touch()`);

    console.log('\n[5] 监视页：概率行撤场 / 露相节奏在');
    await ev(`(function(){var now=Date.now(),d=new Date(now);XZ.data.use={day:d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2),ms:90*60000,lastAt:now,nights:[]};return 1;})()`);
    await ev(`XZ.go('watch')`);
    await until(`!!document.querySelector('.wv-page')`, 6000);
    ok('没有 #wvPct', await ev(`!document.querySelector('#wvPct')`));
    ok('两档露相节奏都在', await ev(`!!document.querySelector('#wvDurMin') && !!document.querySelector('#wvQuote') && !!document.querySelector('#wvLeak')`));
    ok('引用/转来改成全天口径（带冷却格）', await ev(`(function(){var q=document.querySelector('#wvQuote');var row=q&&q.closest('.row');var e=document.querySelector('#wvLeakCool');return !!e&&!!row&&/全天都可能/.test(row.textContent);})()`));
    ok('抬头写「全天常驻 · 平时不露标」', /全天常驻 · 平时不露标/.test(await ev(`document.querySelector('[data-wtab-body="monitor"]').textContent`)));
    ok('逐位状态写「全天在看 · 此刻没露相」', /全天在看 · 此刻没露相/.test(await ev(`document.querySelector('#wvPeople').textContent`)), await ev(`document.querySelector('#wvPeople').textContent.slice(0, 80)`));
    ok('这台设备卡显示今天用了多久', /今天用了 1 小时/.test(await ev(`document.querySelector('#wvUseToday').textContent`)), await ev(`document.querySelector('#wvUseToday').textContent`));
    ok('这台设备卡有作息一格', await ev(`!!document.querySelector('#wvUseNights')`));
    ok('护眼页签有「现在试一次」', await ev(`!!document.querySelector('#wvEyeTest')`));
    const eyeTest = await ev(`(function(){
      XZ.careSet({ eyes: { mode: 'off' } });
      var b = document.querySelector('#wvEyeTest'); if (!b) return null;
      b.click();
      return { eye: document.documentElement.getAttribute('data-eye'), st: XZ.careEyeStatus() };
    })()`);
    ok('点它真让联系人打开暖屏', !!(eyeTest && eyeTest.eye === '1' && /替你开着/.test(eyeTest.st)), JSON.stringify(eyeTest));
    await ev(`XZ.careSet({ eyes: { mode: 'off' } })`);

    console.log('\n[5a] 这一位的权限范围：五格 / 统一页');
    ok('默认五项都开', await ev(`(function(){var s=XZ.watchScopeOf(${JSON.stringify(ids.c0)});return s.chats&&s.history&&s.cross&&s.usage&&s.routine;})()`));
    ok('联系人行有「权限」钮', await ev(`!!document.querySelector('[data-wscope-cid="${ids.c0}"]')`));
    /* 2026-12-08：逐位范围不再另开弹层——点它进「这一位的权限」页（#/perm?cid=），
       五格范围、TA 行为、按人功能都在那一页。 */
    await ev(`document.querySelector('[data-wscope-cid="${ids.c0}"]').click()`);
    await until(`location.hash.indexOf('#/perm?cid=') === 0 && !!document.querySelector('#wvpOn')`, 5000);
    ok('点「权限」进统一页', (await ev(`location.hash`)).indexOf('#/perm?cid=') === 0, await ev(`location.hash`));
    ok('统一页五格范围', await ev(`document.querySelectorAll('[data-wvps]').length === 5`));
    ok('统一页带「最近看到」与「现在露一次相」', await ev(`!!document.querySelector('#wvpPeek')`));
    await sleep(360);
    ok('统一页三段（能做/能看见/能用）', await ev(`document.querySelectorAll('#wvpBody .pg-seg').length === 3 && !!document.querySelector('#wvpBody .pg-tab')`));
    await ev(`(function(){var i=document.querySelector('[data-wvps="cross"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(220);
    ok('关掉跨会话写进存档', await ev(`XZ.watchScopeOf(${JSON.stringify(ids.c0)}).cross === false`));
    await ev(`XZ.go('watch')`);
    await until(`!!document.querySelector('#wvPeople')`, 5000);
    await sleep(220);
    ok('监视页行尾状态写「范围已收」', await ev(`(function(){var el=document.querySelector('#wvPeople');return !!el && /范围已收/.test(el.textContent);})()`));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
    await sleep(220);
    const scopeR = await ev(`(function(){var b=document.querySelector('.wv-scope');if(!b)return null;var r=b.getBoundingClientRect();return {r:r.right,iw:window.innerWidth,sw:document.documentElement.scrollWidth};})()`);
    ok('320 宽「权限」钮不出界', !!(scopeR && scopeR.r <= scopeR.iw + 1 && scopeR.sw <= scopeR.iw + 1), JSON.stringify(scopeR));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, { chats: true, history: true, cross: true, usage: true, routine: true }); XZ.touch()`);
    await ev(`(function(){var b=XZ.data.watch.byCid[${JSON.stringify(ids.c0)}];b.peekNextAt=Date.now()+600000;b.until=0;XZ.touch();})()`);
    ok('名单带下一次露相时间', await ev(`(function(){var p=XZ.watchPeople().filter(function(x){return x.cid===${JSON.stringify(ids.c0)};})[0];return !!(p&&p.nextAt>Date.now());})()`));
    await sleep(200);
    await ev(`XZ.go('home')`);
    await until(`!!document.querySelector('#chatList')`, 8000);

    console.log('\n[5b] 使用时长 / 作息：有料才报');
    const uNow = await ev(`(function(){
      var now = Date.now();
      var d = new Date(now);
      var day = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      XZ.data.use = { day: day, ms: 0, lastAt: now - 30000, nights: [] };
      XZ.watchUseTick(now);
      return { v: XZ.watchUsage(), hidden: !!document.hidden };
    })()`);
    ok('前台两拍之间累计到使用时长', !!(uNow && uNow.v && uNow.v.todayMs >= 29000), JSON.stringify(uNow));
    const seedUsage = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      if (!b) b = XZ.data.watch.byCid[cid] = {until:0,lastLeakAt:0,peekN:0,peekNextAt:0,seen:null,log:[]};
      b.until = Date.now() + 60000; b.seen = null;
      var origU = XZ.watchUsage, origR = Math.random;
      XZ.watchUsage = function(){ return {todayMs: 3*3600000, minutes: 180, lateNow: false, nights: []}; };
      Math.random = function(){ return 0; };
      XZ.watchSeedSeen(cid);
      var s = XZ.watchSeen(cid);
      XZ.watchUsage = origU; Math.random = origR;
      return s ? {kind:s.kind, line:XZ.watchSeenText(cid), text:s.text} : null;
    })()`);
    ok('用够 2 小时：报使用时长', !!(seedUsage && seedUsage.kind === 'usage' && /小时/.test(seedUsage.line)), JSON.stringify(seedUsage));
    const seedRoutine = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      b.until = Date.now() + 60000; b.seen = null;
      var origU = XZ.watchUsage, origR = Math.random;
      XZ.watchUsage = function(){ return {todayMs: 30*60000, minutes: 30, lateNow: false, nights: ['2026-12-02','2026-12-03']}; };
      Math.random = function(){ return 0; };
      XZ.watchSeedSeen(cid);
      var s = XZ.watchSeen(cid);
      XZ.watchUsage = origU; Math.random = origR;
      return s ? {kind:s.kind, line:XZ.watchSeenText(cid), text:s.text} : null;
    })()`);
    ok('存下两晚作息：报作息', !!(seedRoutine && seedRoutine.kind === 'routine' && /作息|睡/.test(seedRoutine.line)), JSON.stringify(seedRoutine));
    ok('最近看到里也有这条作息', await ev(`XZ.watchLog(${JSON.stringify(ids.c0)}, 5).some(function(e){ return e.kind === 'routine'; })`));
    ok('最近看到按新的在前', await ev(`(function(){var a=XZ.watchLog(${JSON.stringify(ids.c0)}, 30);return a.length >= 2 && (a[0].at||0) >= (a[a.length-1].at||0);})()`));

    console.log('\n[5b2] 习惯 / 规律：这周和谁聊得最多');
    const habitCross = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)}, b = ${JSON.stringify(ids.b)};
      function add(cid, n, p) {
        var ms = XZ.chat(cid).msgs;
        for (var i = 0; i < n; i++) ms.push({ id: 'h' + cid + i + Math.random(), from: 'me', text: p + i, t: Date.now() });
      }
      add(c0, 25, '本周');
      add(b, 40, '别处');
      return { text: XZ.watchHabit(c0) };
    })()`);
    ok('跨会话开：习惯报「和乙聊得最多」', !!(habitCross && /和「乙」聊得最多/.test(habitCross.text)), JSON.stringify(habitCross));
    const habitNoCross = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(c0, { cross: false });
      var t = XZ.watchHabit(c0);
      XZ.watchScopeSet(c0, { cross: true });
      return t;
    })()`);
    ok('跨会话关：只报这一本', !!(habitNoCross && /这周你在这里说了/.test(habitNoCross) && !/和「/.test(habitNoCross)), JSON.stringify(habitNoCross));
    const habitSeed = await ev(`(function(){
      /* 用 b：它这一本只有最近 40 句、没有半小时前的旧话，正是「习惯补位」的场景。 */
      var c0 = ${JSON.stringify(ids.b)};
      var b = XZ.data.watch.byCid[c0]; b.until = Date.now() + 600000; b.seen = null;
      var origU = XZ.watchUsage, origR = Math.random;
      XZ.watchUsage = function(){ return {todayMs:0, minutes:0, lateNow:false, nights:[]}; };
      Math.random = function(){ return 0; };
      XZ.watchSeedSeen(c0);
      var s = XZ.watchSeen(c0);
      XZ.watchUsage = origU; Math.random = origR;
      return s ? { kind:s.kind, text:s.text } : null;
    })()`);
    ok('开场 seed 能挑到习惯', !!(habitSeed && habitSeed.kind === 'habit' && /聊得最多|这里说了/.test(habitSeed.text)), JSON.stringify(habitSeed));
    const habitSeedCross = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[c0]; b.until = 0; b.lastSayAt = 0; b.seen = null;
      var origU = XZ.watchUsage, origR = Math.random, origS = XZ.asSpeak;
      XZ.watchUsage = function(){ return {todayMs:0, minutes:0, lateNow:false, nights:[]}; };
      XZ.asSpeak = function(){};
      Math.random = function(){ return 0; };
      XZ.watchStartNow(c0);
      var s = XZ.watchSeen(c0);
      Math.random = origR; XZ.watchUsage = origU; XZ.asSpeak = origS;
      return s ? { kind:s.kind, text:s.text } : null;
    })()`);
    ok('有旧话也能挑到跨会话习惯', !!(habitSeedCross && habitSeedCross.kind === 'habit' && /和「/.test(habitSeedCross.text)), JSON.stringify(habitSeedCross));
    const habitSay = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[c0]; b.until = Date.now() + 600000; b.lastSayAt = 0;
      b.seen = {kind:'habit', cid:'', name:'', text:'这周你和「乙」聊得最多（40 句）', at:Date.now()};
      var orig = XZ.asSpeak, got = '';
      XZ.asSpeak = function(c, plan){ got = plan && plan[0]; };
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(c0, true);
      Math.random = origR; XZ.asSpeak = orig;
      return { hit:hit, got:got };
    })()`);
    ok('习惯也会真说一句', !!(habitSay && habitSay.hit === true && /这周/.test(habitSay.got)), JSON.stringify(habitSay));
    const habitOff = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(c0, { history: false });
      var b = XZ.data.watch.byCid[c0]; b.until = Date.now() + 600000; b.seen = null;
      var origU = XZ.watchUsage, origR = Math.random;
      XZ.watchUsage = function(){ return {todayMs:0, minutes:0, lateNow:false, nights:[]}; };
      Math.random = function(){ return 0; };
      XZ.watchSeedSeen(c0);
      var s = XZ.watchSeen(c0);
      XZ.watchUsage = origU; Math.random = origR;
      XZ.watchScopeSet(c0, { history: true });
      return s;
    })()`);
    ok('历史关了：习惯也不出现', habitOff === null, JSON.stringify(habitOff));
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, { chats: true, history: true, cross: true, usage: true, routine: true }); XZ.touch()`);
    const apkSep = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.watchStartNow(cid);
      var b = XZ.data.watch.byCid[cid];
      var r = { apkN: b.apkN, apkNextAt: b.apkNextAt, until: b.until };
      b.until = 0; XZ.data.watch.until = 0; XZ.touch();
      return r;
    })()`);
    ok('新露相窗把 APK 探头计数清零（两条钟分开）', !!(apkSep && apkSep.apkN === 0 && apkSep.apkNextAt === 0 && apkSep.until > Date.now()), JSON.stringify(apkSep));
    await ev(`XZ.data.watch.byCid[${JSON.stringify(ids.c0)}].until = 0; XZ.data.watch.until = 0; XZ.data.watchNextAt = 0; XZ.touch()`);

    console.log('\n[5c] TA 真在聊天里说一句：概率 + 6 小时冷却 + 主动开口权限');
    const sayLine = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      b.until = Date.now() + 600000; b.lastSayAt = 0;
      b.seen = {kind:'usage', cid:'', name:'', text:'看到你今天用了 3 小时', at:Date.now()};
      var orig = XZ.asSpeak, got = '';
      XZ.asSpeak = function(c, plan){ got = plan && plan[0]; };
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR; XZ.asSpeak = orig;
      return {hit:hit, got:got};
    })()`);
    ok('用够 2 小时：TA 真说一句', !!(sayLine && sayLine.hit === true && /小时/.test(sayLine.got) && /歇|屏幕/.test(sayLine.got)), JSON.stringify(sayLine));
    const sayCool = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      var orig = XZ.asSpeak, n = 0;
      XZ.asSpeak = function(){ n++; };
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR; XZ.asSpeak = orig;
      return {hit:hit, n:n, lastSayAt:b.lastSayAt > 0};
    })()`);
    ok('6 小时内不重复说（反向）', !!(sayCool && sayCool.hit === false && sayCool.n === 0 && sayCool.lastSayAt), JSON.stringify(sayCool));
    const sayPct = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      b.lastSayAt = 0;
      var origR = Math.random; Math.random = function(){ return 0.99; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR;
      return hit;
    })()`);
    ok('35% 没掷中就不说（反向）', sayPct === false, String(sayPct));
    const sayPerm = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      b.until = Date.now() + 600000; b.lastSayAt = 0;
      b.seen = {kind:'usage', cid:'', name:'', text:'看到你今天用了 3 小时', at:Date.now()};
      XZ.permSet('asChat', false, cid);
      var orig = XZ.asSpeak, n = 0;
      XZ.asSpeak = function(){ n++; };
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR; XZ.asSpeak = orig;
      XZ.permSet('asChat', true, cid);
      return {hit:hit, n:n};
    })()`);
    ok('关了「TA 主动开口」就不说（反向）', !!(sayPerm && sayPerm.n === 0), JSON.stringify(sayPerm));
    const sayRoutine = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      b.until = Date.now() + 600000; b.lastSayAt = 0;
      b.seen = {kind:'routine', cid:'', name:'', text:'看到你这么晚还醒着', at:Date.now()};
      var orig = XZ.asSpeak, got = '';
      XZ.asSpeak = function(c, plan){ got = plan && plan[0]; };
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR; XZ.asSpeak = orig;
      return {hit:hit, got:got};
    })()`);
    ok('深夜作息也真说一句', !!(sayRoutine && sayRoutine.hit === true && /睡|熬夜/.test(sayRoutine.got)), JSON.stringify(sayRoutine));
    const sayBubble = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      var b = XZ.data.watch.byCid[cid];
      b.until = Date.now() + 600000; b.lastSayAt = 0;
      b.seen = {kind:'usage', cid:'', name:'', text:'看到你今天用了 3 小时', at:Date.now()};
      var n0 = XZ.chat(cid).msgs.length;
      var origMed = XZ.bubbleMedia; XZ.bubbleMedia = null;
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR; XZ.bubbleMedia = origMed;
      var ms = XZ.chat(cid).msgs, last = ms[ms.length - 1];
      return {hit:hit, grew:ms.length > n0, from:last && last.from, text:last && last.text};
    })()`);
    ok('这句真落成一条 TA 气泡', !!(sayBubble && sayBubble.hit === true && sayBubble.grew && sayBubble.from === 'ta' && /小时|歇|屏幕/.test(sayBubble.text)), JSON.stringify(sayBubble));
    await ev(`XZ.data.watch.byCid[${JSON.stringify(ids.c0)}].until = 0; XZ.data.watch.until = 0; XZ.data.watchNextAt = 0; XZ.touch()`);

    console.log('\n[5d] 权限范围的三道闸');
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, { chats: true, history: true, cross: true, usage: true, routine: true }); XZ.touch()`);
    const scopeQuote = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(cid, { chats: true, history: true, cross: false, usage: true, routine: true });
      var b = XZ.data.watch.byCid[cid]; b.until = Date.now() + 600000; b.lastLeakAt = 0; b.seen = null;
      return XZ.watchLeakQuote(cid);
    })()`);
    /* 跨会话关掉后不再取别处（没有 xcid），但这一本自己的旧话仍可引（2026-12-07 单联系人回落口径）。 */
    ok('跨会话关了：引不到别处的话（只回落本会话旧话）', !scopeQuote || !scopeQuote.xcid, JSON.stringify(scopeQuote));
    const scopeHist = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(cid, { chats: true, history: false, cross: true, usage: true, routine: true });
      var b = XZ.data.watch.byCid[cid]; b.until = Date.now() + 600000; b.seen = null;
      var origU = XZ.watchUsage;
      XZ.watchUsage = function(){ return {todayMs:0,minutes:0,lateNow:false,nights:[]}; };
      XZ.watchSeedSeen(cid);
      XZ.watchUsage = origU;
      return XZ.watchSeen(cid);
    })()`);
    ok('历史关了：seed 不再翻旧话', scopeHist === null, JSON.stringify(scopeHist));
    const scopeUsage = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(cid, { chats: true, history: true, cross: true, usage: false, routine: true });
      var b = XZ.data.watch.byCid[cid];
      b.until = Date.now() + 600000; b.lastSayAt = 0;
      b.seen = {kind:'usage', cid:'', name:'', text:'看到你今天用了 3 小时', at:Date.now()};
      var origR = Math.random; Math.random = function(){ return 0; };
      var hit = XZ.watchMaybeSay(cid, true);
      Math.random = origR;
      return hit;
    })()`);
    ok('使用时长关了：TA 不说这句', scopeUsage === false, String(scopeUsage));
    const clearSeen = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(cid, { chats: true, history: true, cross: true, usage: true, routine: true });
      var b = XZ.data.watch.byCid[cid];
      b.seen = {kind:'usage', cid:'', name:'', text:'看到你今天用了 3 小时', at:Date.now()};
      XZ.watchScopeSet(cid, { usage: false });
      return XZ.watchSeen(cid);
    })()`);
    ok('关掉使用时长：最近看到里那条也清掉', clearSeen === null, JSON.stringify(clearSeen));
    const logVis = await ev(`(function(){
      var cid = ${JSON.stringify(ids.c0)};
      XZ.watchScopeSet(cid, { usage: true });
      var e = { cid: cid, kind: 'usage' };
      var withIt = XZ.watchLogVisible ? XZ.watchLogVisible(e) : true;
      XZ.watchScopeSet(cid, { usage: false });
      var without = XZ.watchLogVisible ? XZ.watchLogVisible(e) : true;
      XZ.watchScopeSet(cid, { usage: true });
      return { withIt: withIt, without: without };
    })()`);
    ok('关掉使用时长：旧日志也不列', !!(logVis && logVis.withIt === true && logVis.without === false), JSON.stringify(logVis));
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, { chats: true, history: true, cross: true, usage: true, routine: true }); XZ.touch()`);

    console.log('\n[6] 320 宽：露相标不出界');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 640, deviceScaleFactor: 2, mobile: true });
    await ev(`XZ.contact(${JSON.stringify(ids.c0)}); XZ.watchStartNow(${JSON.stringify(ids.c0)}); XZ.touch()`);
    await sleep(340);
    ok('320 宽标出现', await ev(`!document.querySelector('#cxWatch').hidden`));
    const r = await ev(`(function(){var e=document.querySelector('#cxWatch');var b=e.getBoundingClientRect();return {l:b.left,r:b.right,iw:window.innerWidth,sw:document.documentElement.scrollWidth};})()`);
    ok('320 宽标不出右缘', !!(r && r.r <= r.iw + 1), JSON.stringify(r));
    ok('320 宽无横向溢出', !!(r && r.sw <= r.iw + 1), JSON.stringify(r));

    ok('零异常', errors.length === 0, errors.slice(0, 3));
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
    try { ws.close(); } catch (e) {}
    chrome.kill();
    server.close();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error(e && e.stack || e);
    try { ws && ws.close(); } catch (e2) {}
    chrome.kill(); server.close();
    process.exit(2);
  }
})();
