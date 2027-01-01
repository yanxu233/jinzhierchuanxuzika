/* ===========================================================
   _smoke_as_resume.cjs — 主动开口「到点兑现」与回前台补钟（2026-12-27）
   用户（iPhone 17 Pro Max · iOS 27.2.1 · Safari 添加到主屏）：
     「主动发消息概率100%也不会发消息」
   病根：iOS 主屏 PWA 切后台/锁屏整页定时器被挂起，等回前台时 data.asAt
   早已过点；旧 asTick 过点超 3 分钟（MAIL_GRACE）只重排不补发 → 每轮都被
   当 stale 丢掉，概率 100% 也一句不落。且回前台不立刻补拍，要干等 30 秒心跳。
   修法：
     · core.js asTick 去掉过期丢弃：过点的钟照常走夜里/关闭/通话闸与概率，
       只掷一次、最多落一轮，随即重排未来；
     · app.js 可见性/pageshow/focus/resume 回前台 120ms 后补跑一拍 asTick
       （同屏多事件连发只排一次；隐藏时不跑）。
   量具（需 8766 已起 http.server）：node tools/_smoke_as_resume.cjs
   =========================================================== */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-as-resume-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    require('http').get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  /* ---------- A. 源码口径 ---------- */
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const cxJs = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const asFn = core.slice(core.indexOf('XZ.asTick = function'), core.indexOf('XZ.watchLog = function'));
  ok('源码：asTick 不再按 MAIL_GRACE 丢弃过期钟（无 stale 分支）',
    asFn.indexOf("reason = res.reason || 'stale'") < 0 &&
    /只掷一次、最多落一轮（minN~maxN），随即重排/.test(asFn));
  ok('源码：asTick 仍有夜间/关闭/通话/概率闸',
    /XZ\.nightOn && XZ\.nightOn\(\)/.test(asFn) &&
    /if \(!c\.on\)/.test(asFn) &&
    /Math\.random\(\) \* 100 >= c\.pct/.test(asFn) &&
    /XZ\.callTalks/.test(asFn));
  ok('源码：同族过期丢弃全清（来信/露相/换装/外卖无 MAIL_GRACE、来电无 CALL_GRACE_MS）',
    !/var MAIL_GRACE/.test(core) &&
    !/now - at > MAIL_GRACE/.test(core) &&
    !/now - b\.peekNextAt > MAIL_GRACE/.test(core) &&
    !/var CALL_GRACE_MS|Date\.now\(\) - nextAt > CALL_GRACE_MS/.test(cxJs) &&
    /到点兑现（2026-12-27，与 asTick 同一口径）/.test(core));
  ok('源码：回前台补钟函数接在 visibilitychange/pageshow/focus/resume 上',
    /function resumeChatClock\(\)/.test(app) &&
    /resumeWeather\(awayFor > 15000\);\s*\n\s*resumeChatClock\(\);/.test(app) &&
    /window\.addEventListener\('pageshow', function \(\) \{ resumeWeather\(false\); resumeChatClock\(\); \}\)/.test(app) &&
    /window\.addEventListener\('focus', function \(\) \{ if \(!document\.hidden\) \{ resumeWeather\(false\); resumeChatClock\(\); \} \}\)/.test(app) &&
    /document\.addEventListener\('resume', function \(\) \{ resumeWeather\(false\); resumeChatClock\(\); \}\)/.test(app));
  ok('源码：补钟 120ms 合并多次事件、隐藏不跑、按 30 秒拍顺序补跑各支主动钟',
    app.indexOf('chatClockTimer = setTimeout(function () {') > 0 &&
    app.indexOf('if (document.hidden && !force) return;') > 0 &&
    app.indexOf('function resumeChatClockNow(force)') > 0 &&
    app.indexOf("'asTick', 'watchTick', 'careTick'") > 0 &&
    app.indexOf("'annivTick', 'glyphTick', 'decoTick', 'callTick'") > 0);

  /* ---------- B. 运行期 ---------- */
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    const list = await getJSON('/json/list');
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true });
    await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1' });
    const nav = async (tok) => {
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + tok + '#/home' });
      for (let i = 0; i < 90; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.asTick && !!document.querySelector('#cxInput')`)) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav('a'); await ev('localStorage.clear()'); await nav('b');

    /* 造局面：字卡组有卡、问卷归 0、夜间关、无通话、主动开口 100% 说 2 条 */
    const setup = await ev(`(function(){
      var bootEl = document.getElementById('boot');
      if (bootEl && bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);
      var g = XZ.newGroup({ name: '主动', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['在吗，想跟你说件事', '今天过得怎么样？', '我刚想到一句话']);
      var cid = XZ.contactId();
      var c = XZ.asCfg(cid);
      c.on = true; c.pct = 100; c.minN = 2; c.maxN = 2; c.minMin = 30; c.maxMin = 30; c.grpPct = 0;
      XZ.behaviorOf(cid).asChat = c;
      XZ.settingSet(cid, 'askSurveyPct', 0);
      XZ.data.night = { mode: 'off', on: false, by: '', exp: '', askedDay: '' };
      XZ.nightOn = function(){ return false; };
      XZ.callState = function(){ return null; };
      XZ.save();
      return { cid: cid, cards: XZ.cardCount() };
    })()`);
    ok('局面：有卡可抽、主动开口 100% 2 条', setup.cards > 0, setup);

    const taN = () => ev(`(function(){ return XZ.chat(XZ.contactId()).msgs.filter(function(m){ return m.from === 'ta'; }).length; })()`);
    const setPast = (mins, pct, n) => ev(`(function(){
      var cid = XZ.contactId(), c = XZ.asCfg(cid);
      c.on = true; c.pct = ${pct}; c.minN = ${n}; c.maxN = ${n}; c.minMin = 30; c.maxMin = 30;
      XZ.behaviorOf(cid).asChat = c;
      XZ.data.asAt[cid] = Date.now() - ${mins} * 60000;
      XZ.save();
    })()`);

    /* B1 过期 15 分钟（模拟 iOS 挂起回来）→ 真落 2 条，钟重排未来 */
    await setPast(15, 100, 2);
    let n0 = await taN();
    let r1 = await ev(`XZ.asTick()`);
    let n1 = await taN();
    let ahead = await ev(`XZ.data.asAt[XZ.contactId()] > Date.now() + 29 * 60000`);
    ok('B1 过期 15 分钟：照常兑现落一轮 2 条', r1 && r1.spoke === setup.cid && n1 - n0 === 2, r1);
    ok('B1 兑现后钟重排到未来（30 分档）', ahead === true);

    /* B2 只落一轮：连跑 asTick 不再连发 */
    await ev(`XZ.asTick()`);
    ok('B2 再拍一次不会连发', await taN() === n1);

    /* B3 过期但 pct=0 → 重排不投 */
    await setPast(15, 0, 1);
    n0 = await taN();
    let r3 = await ev(`XZ.asTick()`);
    ok('B3 过期但 pct=0：只重排不投', r3.reason === 'miss' && await taN() === n0, r3);

    /* B4 过期但关着 → reason off 不投 */
    await setPast(15, 100, 1);
    await ev(`(function(){ var cid=XZ.contactId(), c=XZ.asCfg(cid); c.on=false; XZ.behaviorOf(cid).asChat=c; XZ.save(); })()`);
    n0 = await taN();
    let r4 = await ev(`XZ.asTick()`);
    ok('B4 过期但主动开口关着：不投', r4.reason === 'off' && await taN() === n0, r4);
    await ev(`(function(){ var cid=XZ.contactId(), c=XZ.asCfg(cid); c.on=true; c.pct=100; c.minN=1; c.maxN=1; XZ.behaviorOf(cid).asChat=c; XZ.save(); })()`);

    /* B5 回前台补拍：pageshow/focus/visibilitychange 任一到来都立刻兑现，
       且同一屏多事件连发只落一次（120ms 合并） */
    await setPast(10, 100, 1);
    n0 = await taN();
    await ev(`(function(){
      window.__asCalls = 0; window.__asSpoke = 0;
      var real = XZ.asTick;
      XZ.asTick = function(){ window.__asCalls++; var r = real.apply(XZ, arguments); if (r && r.spoke) window.__asSpoke++; return r; };
      window.dispatchEvent(new Event('pageshow'));
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
      return window.__asCalls;
    })()`);
    await sleep(450);
    let nAfter = await taN();
    let calls = await ev(`window.__asCalls`);
    let spoke = await ev(`window.__asSpoke`);
    ok('B5 多路回前台事件：合并只补一拍 asTick', calls === 1, { calls });
    ok('B5 回前台补拍真的兑现落话（asTick spoke=1，聊天有新消息）', spoke === 1 && nAfter > n0, { spoke, d: nAfter - n0 });
    let ahead2 = await ev(`XZ.data.asAt[XZ.contactId()] > Date.now() + 29 * 60000`);
    ok('B5 补完后钟重排未来', ahead2 === true);

    /* B6 反向：钟在未来时 focus/pageshow 不提前投 */
    await ev(`(function(){ var cid = XZ.contactId(); XZ.data.asAt[cid] = Date.now() + 20 * 60000; XZ.save(); })()`);
    n0 = await taN();
    await ev(`window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); 1`);
    await sleep(350);
    ok('B6 未到点的钟回前台不会提前发', await taN() === n0);

    /* B7 夜里的过期钟回前台仍让过去（不补发，只重排） */
    await setPast(15, 100, 1);
    await ev(`XZ.nightOn = function(){ return true; }; 1`);
    n0 = await taN();
    await ev(`window.dispatchEvent(new Event('focus')); 1`);
    await sleep(350);
    let nightRes = await ev(`(function(){ var cid = XZ.contactId(); return { n: XZ.chat(cid).msgs.filter(function(m){return m.from==='ta';}).length, ahead: XZ.data.asAt[cid] > Date.now() }; })()`);
    ok('B7 夜里回前台：过期钟不补发、钟重排未来', nightRes.n === n0 && nightRes.ahead === true, nightRes);

    /* B8 同族：主动来信过期 20 分钟照常到点兑现写一封并重排未来 */
    const mailRes = await ev(`(function(){
      XZ.nightOn = function(){ return false; };
      var cid = XZ.contactId(), c = XZ.mailCfg(cid);
      c.on = true; c.daily = 5; c.pct = 100; c.minMin = 1; c.maxMin = 30;
      c.minCards = 2; c.maxCards = 3;
      XZ.data.mailAt = XZ.data.mailAt || {};
      XZ.data.mailAt[cid] = Date.now() - 20 * 60000;
      XZ.save();
      var n0 = XZ.letters().length;
      var r = XZ.mailTick();
      return { d: XZ.letters().length - n0, wrote: r.wrote, reason: r.reason, ahead: XZ.data.mailAt[cid] > Date.now() };
    })()`);
    ok('B8 来信过点 20 分钟：照常兑现写一封并重排未来',
      mailRes.d === 1 && mailRes.wrote === 'proactive' && mailRes.ahead === true, mailRes);

    /* B9 同族：自动换装（事件驱动，2027-01-01）——攒够热度回前台照常兑现换一样并重排未来 */
    const decoRes = await ev(`(function(){
      XZ.nightOn = function(){ return false; };
      var cid = XZ.contactId(), d = XZ.decoOf(cid), c = XZ.decoCfg(cid);
      c.on = true; c.pace = 'event'; c.rate = 2;
      d.ava.on = d.bub.on = d.bg.on = d.meAva.on = d.meNick.on = false;
      d.nick.on = true; d.nick.pool = ['阿序', '小序']; d.nick.at = '';
      d.heat = 25; d.last = 0; d.day = ''; d.dayN = 0; d.nextAt = 0;
      XZ.save();
      var name0 = XZ.contactName(cid);
      var r = XZ.decoTick();
      return { changed: r.changed, ahead: d.nextAt > Date.now(), moved: XZ.contactName(cid) !== name0 };
    })()`);
    ok('B9 换装攒够热度：照常兑现换一样并重排未来',
      decoRes.changed === setup.cid && decoRes.ahead === true && decoRes.moved === true, decoRes);

    /* B10 同族：监视露相窗过点 15 分钟照常开窗并重排未来 */
    const watchRes = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.watchSet({ on: true, minMin: 600, maxMin: 720, durMin: 5, durMax: 5, quotePct: 0, leakPct: 0 });
      XZ.watchOnSet(cid, true);
      XZ.data.watch.byCid = XZ.data.watch.byCid || {};
      var b = XZ.data.watch.byCid[cid] = { until: 0, lastLeakAt: 0, peekN: 0, peekNextAt: Date.now() - 15 * 60000, seen: null, log: [] };
      XZ.data.watch.until = 0; XZ.data.watchNextAt = 0;
      var r = XZ.watchTick();
      var out = { reason: r.reason, peeking: XZ.watchOn(cid), until: b.until, next: b.peekNextAt, now: Date.now() };
      b.until = 0; b.seen = null; XZ.touch();
      return out;
    })()`);
    ok('B10 露相窗过点 15 分钟：照常开窗（窗口在未来）',
      watchRes.reason === 'start' && watchRes.peeking === true && watchRes.until > watchRes.now,
      watchRes);

    /* B11 同族：TA 来电过点 20 分钟（旧宽限 10 分钟）照常打来，拒绝后重排下一通 */
    await ev(`(function(){
      XZ.nightOn = function(){ return false; };
      XZ.callSet({ incomingEnable: true, incomingRingMin: 1, incomingRingMax: 1, talkEnable: false, noAutoHangup: true });
      XZ.data.callAt = Date.now() - 20 * 60000;
      XZ.save();
      XZ.callTick();
      return 1;
    })()`);
    await sleep(500);
    const callOv = await ev(`(function(){
      var ov = document.querySelector('.call-ov');
      return { has: !!ov, state: ov ? ov.dataset.state : '', at: Number(XZ.data.callAt || 0), now: Date.now() };
    })()`);
    ok('B11 来电过点 20 分钟：照常弹出全屏来电', callOv.has === true && callOv.state === 'incoming', callOv);
    if (callOv.has) {
      await ev(`document.querySelector('.call-ov [data-act="reject"]').click(); 1`);
      await sleep(500);
    }
    const callAfter = await ev(`({ ov: !!document.querySelector('.call-ov'), ahead: Number(XZ.data.callAt || 0) > Date.now() })`);
    ok('B11 拒绝后来电层收起、下一通重排未来', callAfter.ov === false && callAfter.ahead === true, callAfter);

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3));
    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { chrome.kill(); } catch (e) {}
  }
})().catch(e => { console.error('量具本身出错：', e); process.exitCode = 1; });
