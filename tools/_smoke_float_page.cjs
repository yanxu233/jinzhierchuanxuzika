/* 序字卡 · 系统浮窗里的真聊天页（2026-12-02）
   量 index.html?float=1&cid=… 这一页：不开屏/不过门/不挂顶栏与功能栏、
   消息与输入栏是聊天页本体、能发送、富卡片照常画、不跑后台钟。
   用法：node tools/_smoke_float_page.cjs（自起 8935） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8935;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-floatpage-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=360,520', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1500);
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); } });
  const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => (r.result && r.result.result && r.result.result.value));
  try {
    await s('Page.navigate', { url: BASE + '?float=1&cid=c0' });
    await sleep(1200);
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ&&XZ.ViewChuanxun)')) break; await sleep(300); }
    await sleep(600);
    const st = await ev(`(function(){var h=document.querySelector('.cx-hero'),c=document.querySelector('.composer-row');return {
      float:!!XZ.floatPage(),cid:XZ.contactId(),boot:!!document.getElementById('boot'),gate:!!document.querySelector('.gate'),hello:!!document.querySelector('.hello'),
      hero:h?getComputedStyle(h).display:'',composer:c?getComputedStyle(c).display:'',input:!!document.querySelector('#cxInput'),send:!!document.querySelector('#cxSend'),
      nav:document.querySelector('.cx-nav:not(.cx-nav-pop)')?getComputedStyle(document.querySelector('.cx-nav:not(.cx-nav-pop)')).display:'none',
      attr:document.documentElement.getAttribute('data-float')};})()`);
    ok('浮窗页标记与联系人覆盖', st.float && st.cid === 'c0' && st.attr === '1', st);
    ok('不开屏、不过门、不弹公告', !st.boot && !st.gate && !st.hello, st);
    ok('只留聊天：顶栏/功能栏收起，输入栏与发送键在', st.hero === 'none' && st.nav === 'none' && st.composer === 'flex' && st.input && st.send, st);
    await ev(`(function(){var g=XZ.newGroup({name:'浮窗回话',category:'主字卡'});XZ.addCards(g.id,['在呢','嗯','听着']);XZ.data.settings.replyMin=1;XZ.data.settings.replyMax=1;XZ.data.settings.rnProb=0;return 1})()`);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='FLOAT_UI_OK';i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#cxSend').click();return true})()`);
    await sleep(800);
    const sent = await ev(`(function(){return {n:XZ.chat().msgs.length,last:(XZ.chat().msgs.slice(-1)[0]||{}).text,dom:document.querySelectorAll('#chatList .msg').length}})()`);
    ok('真输入栏发送并落库', sent.n >= 1 && sent.last === 'FLOAT_UI_OK', sent);
    const asAt0 = await ev('JSON.stringify(XZ.data.asAt||{})');
    await sleep(2200);
    const asAt1 = await ev('JSON.stringify(XZ.data.asAt||{})');
    ok('浮窗页不排主动开口的钟', asAt0 === asAt1, { a: asAt0, b: asAt1 });
    /* 浮窗页也要真的能聊起来（2026-12-04 三轮）：发完一句，等 TA 的回话落库。
       rnProb=0 / 1~1 秒：把「已读不回」与随机等待都钉死，只验回话链在浮窗页里走不走。 */
    await sleep(3000);
    const rep = await ev(`(function(){var ms=XZ.chat().msgs;var last=ms[ms.length-1]||{};return {n:ms.length,from:last.from,text:last.text}})()`);
    ok('浮窗页发完能收到 TA 回话', rep.from === 'ta', rep);
    const card = await ev(`(function(){var g=XZ.newGroup({name:'浮窗量具',category:'主字卡'});XZ.addCards(g.id,['FLOAT_CARD']);var m=XZ.push('ta','送你的',{kind:'gift',gift:{lid:'x',name:'小礼物',emoji:'🎁',fen:100,wish:'收下',ts:Date.now(),status:'received',reps:[]}},XZ.contactId());XZ.touch();return XZ.chat().msgs.length})()`);
    await sleep(800);
    const rich = await ev(`(function(){return {card:document.querySelectorAll('#chatList .gift-card').length,msgs:XZ.chat().msgs.length}})()`);
    ok('富卡片（礼物）在浮窗里照常画', rich.card >= 1, { pushed: card, rich });
    const mediaHook = await ev(`(function(){
      window.__pic=0;window.__voice=0;
      window.XZFloatNative={pickImage:function(){window.__pic++},voice:function(){window.__voice++}};
      var p=document.querySelector('#cxNavPop [data-act="pic"]');
      var v=document.querySelector('[data-act="voice"]');
      if(p)p.click(); if(v)v.click();
      return {pic:!!p,voice:!!v,calls:[window.__pic,window.__voice]};})()`);
    ok('浮窗发图/语音走原生前台卡', mediaHook.pic && mediaHook.voice && mediaHook.calls[0] === 1 && mediaHook.calls[1] === 1, mediaHook);
    /* 拍一拍＝居中系统行、提问＝题卡，不是普通气泡 */
    await ev(`(function(){XZ.push('me','拍了拍你的头',{kind:'poke'},XZ.contactId());XZ.touch();return 1})()`);
    await sleep(600);
    const poke = await ev(`(function(){return {center:document.querySelectorAll('#chatList .msg.sys.poke').length,bub:document.querySelectorAll('#chatList .msg .msg-bubble').length}})()`);
    ok('拍一拍在浮窗里是居中系统行', poke.center >= 1, poke);
    await ev(`(function(){XZ.push('me','周末去哪',{kind:'ask',ask:{type:'choice',opts:['公园','咖啡店'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:0}},XZ.contactId());XZ.touch();return 1})()`);
    await sleep(600);
    const ask = await ev(`(function(){return {card:document.querySelectorAll('#chatList .askc').length,ask:!!(window.XZ&&XZ.Ask)}})()`);
    ok('提问在浮窗里按题卡渲染', ask.card >= 1 && ask.ask, ask);
    ok('零页面异常', !(await ev('!!(window.__xzErr)')) );
    /* 隐私档：消息区遮住、输入栏保留 */
    for (const lock of ['name', 'hidden']) {
      await s('Page.navigate', { url: BASE + '?float=1&cid=c0&lock=' + lock });
      await sleep(1600);
      for (let i = 0; i < 40; i++) { if (await ev('!!(window.XZ&&XZ.ViewChuanxun)')) break; await sleep(200); }
      await sleep(500);
      const lk = await ev(`(function(){var m=document.querySelector('.float-lock-mask');var l=document.querySelector('#chatList');
        return {lock:XZ.floatLock,mask:!!m,txt:m?m.textContent:'',listVis:l?getComputedStyle(l).visibility:'',input:!!document.querySelector('#cxInput'),
          ph:(document.querySelector('#cxInput')||{}).placeholder};})()`);
      ok('隐私档 ' + lock + '：消息遮住、输入栏在', lk.lock === lock && lk.mask && lk.listVis === 'hidden' && lk.input && lk.txt.indexOf('收到一条新消息') >= 0, lk);
    }
  } finally {
    try { await send('Target.closeTarget', { targetId: tid }); } catch (e) {}
    console.log('\n浮窗真聊天页：' + pass + ' PASS / ' + fail + ' FAIL');
    try { chrome.kill(); server.kill(); } catch (e) {}
    ws.close(); bws.close(); process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });