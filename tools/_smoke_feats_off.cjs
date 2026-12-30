/* _smoke_feats_off.cjs — 功能开关「关了＝真的不能用」（2026-12-19 重新设计）
   跑法：node tools/_smoke_feats_off.cjs（自启 8975 server，430×920）
   守：关闭后用户侧动作 / 池子 / 面板 与 TA 侧自动行为全部停；数据保留；打开即恢复。 */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8975;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-featsoff-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); } catch (e) {}
  }
});
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const CORE = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const MM = fs.readFileSync(path.join(ROOT, 'js/minimax.js'), 'utf8');
const AI = fs.readFileSync(path.join(ROOT, 'js/ask-ai.js'), 'utf8');
const SVY = fs.readFileSync(path.join(ROOT, 'js/survey.js'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  console.log('\n[A] 源码闸门');
  ok('core：TA 池/取卡受 lib/cardlib 闸', /XZ\.featOn\('lib'\).*return out/.test(CORE) && /XZ\.featOn\('cardlib'\).*return \[\]/.test(CORE));
  ok('core：mailTick 认 letter 加 per 闸', /XZ\.featOn\('letter', who\)/.test(CORE) && /XZ\.featOn\('letter', target\)/.test(CORE));
  ok('core：daily/status/dlTick 都认各自功能', /XZ\.featOn\('status', cid\)/.test(CORE) && /XZ\.featOn\('sched', cid\)/.test(CORE));
  ok('core：bubbleMedia/mediaReply 认 sticker/mic', /stkOn/.test(CORE) && /micOn/.test(CORE));
  ok('core：callSchedule/callTick 认 callset', /XZ\.featOn\('callset'\)/.test(CORE));
  ok('minimax：usable/chat 认 minimax', /XZ\.featOn\('minimax'\)/.test(MM));
  ok('ask-ai：usable 认 askai', /XZ\.featOn\('askai'\)/.test(AI));
  ok('core/survey：提问关闭闸覆盖问卷（消息出口 + 计时/作答）',
    /k === 'ask' \|\| k === 'survey'/.test(CORE) && /function askFeatOff\(/.test(SVY) &&
    /askFeatOff\(cid\)\) return false/.test(SVY) && /askFeatOff\(cid\)\) return;/.test(SVY));
  ok('core/sound：日程 dl 出口与互动音也认功能闸',
    /k === 'dl'\) return off\('sched'\)/.test(CORE) &&
    (fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8').match(/featOn\('sound'\)/g) || []).length >= 14);
  ok('app.js：featGuard 支持 cid', /function featGuard\(id, cid\)/.test(fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8')));
  ok('CSS：callset 关掉藏话筒', /html\[data-feat-callset="0"\] \.cx-fab\[data-act="call"\]/.test(fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8')));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 160));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false)) { await sleep(450); break; }
      await sleep(150);
    }
    const cid = await ev(`XZ.contactId()`);

    console.log('\n[B] 运行期：逐项关掉 → 双方都停；打开 → 恢复');
    ok('出厂功能开关：全开', await ev(`XZ.FEATS.every(function(m){return XZ.featOn(m.id);}) && XZ.featsOffCount()===0`));

    /* 数据保留 + 恢复 */
    await ev(`(function(){
      XZ.data.gifts = { ${JSON.stringify(cid)}: [{id:'g1', name:'一件礼物'}] };
      XZ.data.period = { cycles: [{ id: 'p1', start: '2026-01-01', end: '2026-01-05', note: 'x' }], cycleLen: 28, periodLen: 5 };
      XZ.data.spirit = { x: { name: '团子' } };
      XZ.featSet('gift', false); XZ.featSet('period', false); XZ.featSet('spirit', false);
      return 1;
    })()`);
    ok('关掉不清数据（礼物/经期/精神体原样）', await ev(`!!XZ.data.gifts[${JSON.stringify(cid)}] && XZ.data.period.cycles.length===1 && Object.keys(XZ.data.spirit).length===1`));
    await ev(`(function(){ XZ.featSet('gift', true); XZ.featSet('period', true); XZ.featSet('spirit', true); return 1; })()`);
    ok('打开后功能与数据都恢复', await ev(`XZ.featOn('gift') && XZ.permOn('giftAuto') && XZ.data.gifts[${JSON.stringify(cid)}].length===1`));

    /* lib / cardlib / sticker / mic */
    await ev(`(function(){ XZ.featSet('lib', false); return 1; })()`);
    ok('lib 关：抽卡池/取卡/预览全空', await ev(`XZ.pool('main').length===0 && XZ.pick('main')==='' && XZ.pickAt(${JSON.stringify(cid)})===null`));
    await ev(`(function(){ XZ.featSet('lib', true); XZ.featSet('cardlib', false); return 1; })()`);
    ok('cardlib 关：状态/日程/小玩意池全空', await ev(`XZ.miscPool('status',${JSON.stringify(cid)}).length===0 && XZ.dlPoolOf('place',${JSON.stringify(cid)}).length===0 && XZ.toyPool('heart',${JSON.stringify(cid)}).length===0`));
    await ev(`(function(){ XZ.featSet('cardlib', true); XZ.featSet('sticker', false); XZ.featSet('mic', false); return 1; })()`);
    ok('sticker 关：想收到抽不了、表情收纳不收、媒体池不抽表情包', await ev(`(function(){
      var r = XZ.stkWantDraw(${JSON.stringify(cid)}, '表情包', 'me');
      return r && r.ok===false && r.why==='feat' && XZ.stkFavCollect(${JSON.stringify(cid)}, {cat:'表情包',card:'idb:x'})==='' && XZ.pickCatAt('表情包',${JSON.stringify(cid)})===null;
    })()`));
    ok('mic 关：语音卡抽不到', await ev(`XZ.pickCatAt('语音',${JSON.stringify(cid)})===null`));
    await ev(`(function(){ XZ.featSet('sticker', true); XZ.featSet('mic', true); return 1; })()`);

    /* letter */
    await ev(`(function(){ XZ.featSet('letter', false); return 1; })()`);
    ok('letter 关：投递/测试/当面摊开都停', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      var before = (XZ.letters()||[]).length;
      XZ.data.mailAt = XZ.data.mailAt || {}; XZ.data.mailAt[c] = Date.now() - 1000;
      var d = XZ.mailDeliver('test', 'proactive', { cid: c });
      var t = XZ.mailTest('proactive', c);
      XZ.mailTick();
      return d===null && t===null && XZ.maybePushLetter(c)===false && (XZ.letters()||[]).length===before;
    })()`));
    await ev(`(function(){ XZ.featSet('letter', true); return 1; })()`);

    /* status / sched / daily */
    await ev(`(function(){ XZ.featSet('status', false); XZ.featSet('sched', false); return 1; })()`);
    ok('status 关：留言/今日卡/状态 tick/发状态都停', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      var r = XZ.dailyReply('hi', c);
      var st0 = XZ.statusOf(c);
      return r.ok===false && r.why==='feat' && XZ.dailyCardTick()===false && XZ.dailyTick()===false && XZ.statusTick()===false && XZ.myStatusPost(c,'x')===null && XZ.rollStatus(c)===(st0||'');
    })()`));
    ok('sched 关：我的日程发不了、自动刷新不换、dlTick 不跑、dl 消息出口也拦', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      XZ.data.dailylife = XZ.data.dailylife || {};
      XZ.data.dailylife[c] = { cur: { place:'x', action:'y', msg:'z', t: 1 }, log: [] };
      var r = XZ.dlRefresh(c);
      XZ.data.dailylife[c].cur.nextAt = 1;
      XZ.dlTick();
      var blocked = XZ.push('ta', '更新了一条日程——「测试」。', { kind: 'dl' }, c).blocked === true;
      return XZ.dlMinePost(c,{msg:'x'})===null && r && r.place==='x' && XZ.data.dailylife[c].cur.place==='x' && blocked;
    })()`));
    await ev(`(function(){ XZ.featSet('status', true); XZ.featSet('sched', true); return 1; })()`);
    await ev(`(function(){ XZ.permSet('calm', false, ${JSON.stringify(cid)}); return 1; })()`);
    ok('calm 关：calm / invite 消息出口也拦', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      return XZ.push('ta', 'x', { kind: 'calm' }, c).blocked === true &&
        XZ.push('ta', 'x', { kind: 'invite' }, c).blocked === true;
    })()`));
    await ev(`(function(){ XZ.permSet('calm', true, ${JSON.stringify(cid)}); return 1; })()`);

    /* gift / takeout / rp / ask */
    await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      var m1 = XZ.push('me', '问卷 · 1 题：将停', {kind:'survey', survey:{by:'me', qs:[{type:'choice', text:'将停', opts:['甲','乙'], max:null}], answers:[], status:'waiting', gapMs:5000, dueAt:1, noticed:false}}, c);
      if (m1) m1.id = 'm_ask_off_my';
      var m2 = XZ.push('ta', '反问 · 问卷 · 1 题：答吗', {kind:'survey', survey:{by:'ta', qs:[{type:'choice', text:'答吗', opts:['甲','乙'], max:null}], answers:[null], status:'waiting', gapMs:0, dueAt:0, noticed:false}}, c);
      if (m2) m2.id = 'm_ask_off_ta';
      XZ.featSet('gift', false); XZ.featSet('takeout', false); XZ.featSet('rp', false); XZ.featSet('ask', false);
      return 1;
    })()`);
    ok('gift 关：领/回/拒收/发心愿/求购都停', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      return XZ.giftClaim(c,'x')===false && XZ.giftRespond(c,'x')===null && XZ.giftRefuse(c,'x')===null && XZ.wishSend(c,{domain:'shop',items:[{name:'a',fen:100}]})===null && XZ.wishBuyTa(c,'x')===false;
    })()`));
    ok('takeout 关：结算/应求购都停', await ev(`XZ.takeoutSettle(${JSON.stringify(cid)})===false && XZ.wishDeclineTa(${JSON.stringify(cid)},'x')===false`));
    ok('ask 关：答题/长按反问/打开都拦', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      var ok1 = XZ.Ask.answer(c,'none',[0])===false && XZ.Ask.answerText(c,'none','x')===false;
      XZ.Ask.open();
      var panel = document.querySelector('#askPanel');
      var closed = !panel || panel.hidden;
      XZ.Ask.sweep();
      return ok1 && closed;
    })()`));
    ok('ask 关：问卷链也停（计时不推进 / 作答交卷拦 / 发送拦 / 消息出口拦 survey）', await ev(`(function(){
      var c = ${JSON.stringify(cid)};
      var ms = XZ.chat(c).msgs;
      var my = ms.filter(function(x){return x.id==='m_ask_off_my';})[0];
      var ta = ms.filter(function(x){return x.id==='m_ask_off_ta';})[0];
      XZ.Survey.sweep();
      XZ.Survey.step(my, c);
      var stay = !!my && my.survey.status === 'waiting' && (my.survey.answers||[]).length === 0;
      var answers = XZ.Survey.answerPick(c,'m_ask_off_ta',0,0) === false &&
        XZ.Survey.answerText(c,'m_ask_off_ta',0,'x') === false &&
        XZ.Survey.answerOrder(c,'m_ask_off_ta',0,0) === false &&
        XZ.Survey.submit(c,'m_ask_off_ta') === false;
      var sendNo = XZ.Survey.send() === false &&
        XZ.Survey.taSend(c, [{type:'choice', text:'x', opts:['a','b'], max:null}]) === null;
      var blocked = XZ.push('ta','x',{kind:'survey', survey:{by:'me', qs:[], answers:[], status:'waiting'}}, c).blocked === true;
      return stay && answers && sendNo && blocked;
    })()`));
    await ev(`(function(){
      XZ.featSet('gift', true); XZ.featSet('takeout', true); XZ.featSet('rp', true); XZ.featSet('ask', true);
      var c = ${JSON.stringify(cid)}, ms = XZ.chat(c).msgs;
      for (var i = ms.length - 1; i >= 0; i--) if (/^m_ask_off_/.test(ms[i].id || '')) ms.splice(i, 1);
      XZ.touch();
      return 1;
    })()`);

    /* callset / minimax / askai / sound */
    await ev(`(function(){ XZ.featSet('callset', false); XZ.data.callAt = Date.now() + 5000; return 1; })()`);
    ok('callset 关：callTick 清钟不弹来电；话筒按钮藏掉', await ev(`(function(){
      XZ.callTick();
      var b = document.querySelector('.cx-fab[data-act="call"]');
      return (XZ.data.callAt||0)===0 && (!b || getComputedStyle(b).display==='none') && XZ.featGuard('callset', ${JSON.stringify(cid)})===false;
    })()`));
    await ev(`(function(){ XZ.featSet('callset', true); XZ.MiniMax.set({ on: true, key: 'test-key' }); return 1; })()`);
    ok('minimax 开着时 usable=true', await ev(`XZ.MiniMax.usable()===true`));
    await ev(`(function(){ XZ.featSet('minimax', false); return 1; })()`);
    ok('minimax 关：usable=false、chat 拒绝、朗读钮不出', await ev(`(async function(){
      var u = XZ.MiniMax.usable();
      var rej = false;
      try { await XZ.MiniMax.chat([{role:'user',content:'hi'}]); } catch (e) { rej = true; }
      var btn = XZ.MiniMax.speakBtnHTML({from:'ta', kind:'', text:'你好', id:'m1'});
      return u===false && rej && btn==='';
    })()`));
    await ev(`(function(){ XZ.featSet('minimax', true); XZ.AskAI.set({ on: true, key: 'k', host: 'https://example.com', model: 'm' }); return 1; })()`);
    ok('askai 开着时 usable=true', await ev(`XZ.AskAI.usable()===true`));
    await ev(`(function(){ XZ.featSet('askai', false); return 1; })()`);
    ok('askai 关：usable=false、自动出题返回 null、生成拒绝', await ev(`(async function(){
      var u = XZ.AskAI.usable();
      var m = XZ.AskAI.maybeAsk(${JSON.stringify(cid)}, true);
      var rej = false;
      try { await XZ.AskAI.generate(${JSON.stringify(cid)}, 1); } catch (e) { rej = true; }
      return u===false && m===null && rej;
    })()`));
    await ev(`(function(){ XZ.featSet('askai', true); XZ.featSet('sound', false); return 1; })()`);
    ok('sound 关：play/tapVariant/knock/ringStart 全静音', await ev(`(function(){
      return XZ.sound.play('tap')===false && XZ.sound.tapVariant('tap',1)===false && XZ.sound.knock()===false && XZ.sound.ringStart(false)===false;
    })()`));
    ok('sound 关：互动音也全静音（吹气/天气触碰/雷声/踩雪/擦玻璃/揉精神体）', await ev(`(function(){
      return XZ.sound.blow(.5,600)===false && XZ.sound.weatherTap(.5,'snow','drop')===false &&
        XZ.sound.rumble(.5)===false && XZ.sound.taStep(true,false)===false &&
        XZ.sound.calmWipe(.5,'snow')===false && XZ.sound.petRub(.5)===false &&
        XZ.sound.petPurr(true)===false && XZ.sound.petPat()===false;
    })()`));
    await ev(`(function(){ XZ.featSet('sound', true); return 1; })()`);

    /* 全关：用户与 TA 都停、数据不丢、面板计数与开关状态一致 */
    await ev(`(function(){ XZ.FEATS.forEach(function(m){ XZ.featSet(m.id, false); }); return 1; })()`);
    ok('全关：featsOffCount=23 且 html 属性全 0', await ev(`XZ.featsOffCount()===23 && XZ.FEATS.every(function(m){ return document.documentElement.getAttribute('data-feat-'+m.id)==='0'; })`));
    ok('全关时数据没丢（礼物/经期/精神体还在）', await ev(`!!XZ.data.gifts[${JSON.stringify(cid)}] && XZ.data.period.cycles.length===1`));
    await ev(`(function(){ XZ.featsReset(); return 1; })()`);
    ok('全部开启：featsOffCount=0', await ev(`XZ.featsOffCount()===0`));

    await send('Runtime.evaluate', { expression: 'XZ.featsReset(); 1' }).catch(() => {});
    console.log('\n[C] 异常');
    ok('零未捕获异常', errors.length === 0, errors.join(' | '));
    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 败');
    if (fail) process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
