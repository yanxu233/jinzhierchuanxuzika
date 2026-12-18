/* 跨联系人会话隔离回归：自起 8818 server。 */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8818;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-contact-iso-' + Date.now());
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nKsAAAAASUVORK5CYII=';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails || {}).text || 'exception'));
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(String((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    const token = 'iso' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + token + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`location.search.indexOf('${token}')>=0 && typeof XZ==='object' && !!document.querySelector('.view.cx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`(function(){XZ.data.night.mode='off';XZ.data.night.on=false;var b=document.querySelector('.confirm [data-r="never"]');if(b)b.click();return 1;})()`);
    await sleep(250);
    const ids = await ev(`(function(){var a=XZ.contactId();var b=XZ.addContact({name:'B'}).id;XZ.switchContact(a);return {a:a,b:b};})()`);
    const A = ids.a, B = ids.b;

    const bridge = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzBridge.java'), 'utf8');
    ok('APK 队列单飞且按稳定 id 删除', /AtomicBoolean FLUSHING/.test(bridge) && /removeFromQueue\(ctx, id\)/.test(bridge) && /UUID\.randomUUID\(\)/.test(bridge));

    const daily = await ev(`(function(){
      XZ.data.dailyByCid={};XZ.data.dailyLogByCid={};
      XZ.behaviorOf('${A}').dailyMsg={on:false,pct:0,minSec:14,maxSec:34};
      XZ.behaviorOf('${B}').dailyMsg={on:false,pct:0,minSec:14,maxSec:34};
      XZ.dailyEnsure('${A}').text='A_DAILY';XZ.dailyEnsure('${B}').text='B_DAILY';
      var ra=XZ.dailyReply('A_REPLY','${A}'),rb=XZ.dailyReply('B_REPLY','${B}');
      var a=XZ.dailyEntry(new Date().toDateString(),'${A}');
      var b=XZ.dailyEntry(new Date().toDateString(),'${B}');
      return {aText:a.text,aMine:a.mine,bText:b.text,bMine:b.mine,ra:ra.ok,rb:rb.ok};
    })()`);
    ok('今日留言与回复按联系人隔离', daily.aText === 'A_DAILY' && daily.aMine === 'A_REPLY' && daily.bText === 'B_DAILY' && daily.bMine === 'B_REPLY' && daily.ra && daily.rb, JSON.stringify(daily));

    const draft = await ev(`(function(){
      XZ.switchContact('${A}');var inp=document.querySelector('#cxInput');inp.value='A_DRAFT';inp.dispatchEvent(new Event('input',{bubbles:true}));
      XZ.switchContact('${B}');var bVal=document.querySelector('#cxInput').value;
      XZ.switchContact('${A}');var aVal=document.querySelector('#cxInput').value;
      document.querySelector('#cxSend').click();
      var am=XZ.chat('${A}').msgs,bm=XZ.chat('${B}').msgs;
      return {bVal:bVal,aVal:aVal,aLast:am.length?am[am.length-1].text:'',bHas:bm.some(function(m){return m.text==='A_DRAFT';})};
    })()`);
    ok('草稿按会话保存且不会发给 B', draft.bVal === '' && draft.aVal === 'A_DRAFT' && draft.aLast === 'A_DRAFT' && !draft.bHas, JSON.stringify(draft));

    const quickImg = await ev(`(async function(){
      XZ.switchContact('${B}');var b0=XZ.chat('${B}').msgs.length;
      XZ.quickImage('${A}',${JSON.stringify(PNG)});XZ.switchContact('${B}');
      await new Promise(r=>setTimeout(r,700));
      var am=XZ.chat('${A}').msgs,bm=XZ.chat('${B}').msgs;
      return {aKind:am.length?am[am.length-1].kind:'',bGrew:bm.length>b0};
    })()`);
    ok('快捷图片异步落库仍归来源联系人', quickImg.aKind === 'image' && !quickImg.bGrew, JSON.stringify(quickImg));

    const slot = await ev(`(async function(){
      XZ.data.cxReplyAtByCid={};XZ.data.cxReplyAt=null;
      var sc=XZ.switchContact,cq=XZ.cxQuickSay;
      XZ.switchContact=function(){};
      XZ.cxQuickSay=null;
      XZ.quickSay('${A}','A_QUICK');XZ.quickSay('${B}','B_QUICK');
      var map=XZ.data.cxReplyAtByCid||{},a=!!map['${A}'],b=!!map['${B}'];
      XZ.cxReplyDel('${A}');XZ.cxReplyDel('${B}');
      XZ.switchContact=sc;XZ.cxQuickSay=cq;
      location.hash='#/cards';await new Promise(r=>setTimeout(r,350));
      return {a:a,b:b};
    })()`);
    ok('快捷回复待回槽按联系人保留', slot.a && slot.b, JSON.stringify(slot));

    const mail = await ev(`(async function(){
      XZ.data.mailReplyAtByCid={};XZ.data.mailReplyToByCid={};XZ.data.mailReplyAt=0;XZ.data.mailReplyCid='';
      XZ.behaviorOf('${A}').mail=Object.assign({},XZ.mailCfg('${A}'),{replyPct:100,replyMin:2,replyMax:2});
      XZ.behaviorOf('${B}').mail=Object.assign({},XZ.mailCfg('${B}'),{replyPct:100,replyMin:2,replyMax:2});
      XZ.switchContact('${A}');location.hash='#/letter';await new Promise(r=>setTimeout(r,500));
      var ca=document.querySelector('.fchip[data-scope="${A}"]');if(ca)ca.click();
      var t=document.querySelector('#letterTxt');if(t){t.value='MAIL_A';t.dispatchEvent(new Event('input',{bubbles:true}));}
      var s=document.querySelector('#ltSend');if(s)s.click();
      XZ.go('home');XZ.switchContact('${B}');location.hash='#/letter';await new Promise(r=>setTimeout(r,500));
      var cb=document.querySelector('.fchip[data-scope="${B}"]');if(cb)cb.click();
      var t2=document.querySelector('#letterTxt');if(t2){t2.value='MAIL_B';t2.dispatchEvent(new Event('input',{bubbles:true}));}
      var s2=document.querySelector('#ltSend');if(s2)s2.click();
      var map=XZ.data.mailReplyAtByCid||{};
      XZ.go('home');await new Promise(r=>setTimeout(r,400));
      return {a:!!map['${A}'],b:!!map['${B}']};
    })()`);
    ok('在途回信按联系人保留', mail.a && mail.b, JSON.stringify(mail));

    const divine = await ev(`(function(){
      XZ.xinxunOf('${A}').sessions=[{t:Date.now(),q:'A_PRIVATE_Q',text:'A',cards:[]}];
      XZ.xinxunOf('${B}').sessions=[];XZ.xinxunOf('${B}').divQ='';
      XZ.switchContact('${B}');var b=XZ.xinxunOf('${B}');
      return {bLen:b.sessions.length,bQ:b.divQ||'',alias:XZ.data.xinxun===b};
    })()`);
    ok('占卜历史与问题草稿按联系人隔离', divine.bLen === 0 && divine.bQ === '' && divine.alias, JSON.stringify(divine));

    const ask = await ev(`(function(){
      var ga=XZ.newGroup({name:'A_ASK_ONLY',category:'主字卡',scope:'own',contactId:'${A}'});XZ.addCards(ga.id,['A_ASK_CARD']);
      var gb=XZ.newGroup({name:'B_ASK_ONLY',category:'主字卡',scope:'own',contactId:'${B}'});XZ.addCards(gb.id,['B_ASK_CARD']);
      var m=XZ.push('me','A的问题',{kind:'ask',ask:{type:'text',status:'waiting',dueAt:Date.now()-1000,parts:null}},'${A}');
      XZ.switchContact('${B}');XZ.Ask.sweep();
      return {parts:m.ask.parts||[]};
    })()`);
    ok('文字问答用原联系人卡池', ask.parts.indexOf('A_ASK_CARD') >= 0 && ask.parts.indexOf('B_ASK_CARD') < 0, JSON.stringify(ask));

    const settings = await ev(`(function(){
      XZ.behaviorOf('${A}').replyMin=7;XZ.behaviorOf('${B}').replyMin=3;
      XZ.permSet('glyph',false,'${A}');
      XZ.asCfg('${A}').pct=11;XZ.mailCfg('${A}').daily=9;
      return {a:XZ.settingsOf('${A}').replyMin,b:XZ.settingsOf('${B}').replyMin,
        pa:XZ.permOn('glyph','${A}'),pb:XZ.permOn('glyph','${B}'),
        asA:XZ.asCfg('${A}').pct,asB:XZ.asCfg('${B}').pct,
        mailA:XZ.mailCfg('${A}').daily,mailB:XZ.mailCfg('${B}').daily};
    })()`);
    ok('回复设置与权限按联系人覆盖', settings.a === 7 && settings.b === 3 && settings.pa === false && settings.pb === true && settings.asA === 11 && settings.asB !== 11 && settings.mailA === 9 && settings.mailB !== 9, JSON.stringify(settings));

    const nudge = await ev(`(async function(){
      ['${A}','${B}'].forEach(function(cid){var b=XZ.behaviorOf(cid);b.replyMin=1;b.replyMax=1;b.bubbles=1;b.rnOn=false;b.rcProb=0;b.quoteProb=0;b.pokeProb=0;});
      XZ.data.cxReplyAtByCid={};XZ.data.cxReplyAt=null;
      for(var i=0;i<40&&XZ.cxPending();i++)await new Promise(r=>setTimeout(r,100));
      XZ.switchContact('${B}');var before=XZ.chat('${B}').msgs.filter(function(m){return m.from==='ta';}).length;
      XZ.switchContact('${A}');var inp=document.querySelector('#cxInput');inp.value='NUDGE_A';inp.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#cxSend').click();
      XZ.cxContinue();XZ.switchContact('${B}');await new Promise(r=>setTimeout(r,2800));
      var after=XZ.chat('${B}').msgs.filter(function(m){return m.from==='ta';}).length;
      return {before:before,after:after};
    })()`);
    ok('继续说标记不串到其他联系人', nudge.after === nudge.before, JSON.stringify(nudge));

    const recall = await ev(`(async function(){
      ['${A}','${B}'].forEach(function(cid){var b=XZ.behaviorOf(cid);b.replyMin=1;b.replyMax=1;b.bubbles=1;b.rnOn=false;b.rcProb=100;b.rcRefix=100;b.quoteProb=0;b.pokeProb=0;});
      for(var i=0;i<40&&XZ.cxPending();i++)await new Promise(r=>setTimeout(r,100));
      XZ.switchContact('${A}');var inp=document.querySelector('#cxInput');inp.value='RECALL_A';inp.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#cxSend').click();
      XZ.switchContact('${B}');await new Promise(r=>setTimeout(r,7000));
      var ta=XZ.chat('${A}').msgs.filter(function(m){return m.from==='ta';});
      return {last:ta.length?ta[ta.length-1].text:''};
    })()`);
    ok('撤回补发仍用原联系人卡池', recall.last !== 'B_ASK_CARD', JSON.stringify(recall));

    const imp = await ev(`(function(){
      XZ.switchContact('${B}');
      XZ.io.merge([{name:'A_IMPORT_ONLY',category:'主字卡',scope:'own',contactId:'${A}',cards:['A_CARD']}],{contactId:'${B}',preserveOwners:true});
      var g=XZ.groups().filter(function(g){return g.name==='A_IMPORT_ONLY';})[0];
      return {owner:g&&g.contactId||''};
    })()`);
    ok('自家包导入保留专属归属', imp.owner === A, JSON.stringify(imp));

    /* 主动开口：两位各一条钟、各落各本（2026-12-05 用户：「主动发送消息，
       不同会话独立触发」）。以前量具只单测过一位的钟，人多时没守。 */
    const asIndep = await ev(`(function(){
      ['${A}','${B}'].forEach(function(cid){
        var s=XZ.behaviorOf(cid);
        var c=XZ.asCfg(cid);c.on=true;c.pct=100;c.minMin=1;c.maxMin=1;c.minN=1;c.maxN=1;c.grpPct=0;
        XZ.settingPatch(cid,'asChat',c);
        XZ.settingSet(cid,'askSurveyPct',0);
        s.askSurveyPct=0;s.askBackPct=0;
        XZ.permSet && XZ.permSet('asChat',true,cid);
      });
      if(XZ.watchSet)XZ.watchSet({on:false});
      XZ.data.night.mode='off';XZ.data.night.on=false;
      XZ.data.chats['${A}'].msgs=[];XZ.data.chats['${B}'].msgs=[];
      XZ.data.asAt['${A}']=Date.now()-1000;XZ.data.asAt['${B}']=Date.now()+3600*1000;
      var r1=XZ.asTick();
      var afterA=XZ.chat('${A}').msgs.filter(function(m){return m.from==='ta';}).map(function(m){return m.text;});
      var afterB=XZ.chat('${B}').msgs.filter(function(m){return m.from==='ta';}).map(function(m){return m.text;});
      XZ.data.asAt['${A}']=Date.now()+3600*1000;XZ.data.asAt['${B}']=Date.now()-1000;
      XZ.asTick();
      var bothA=XZ.chat('${A}').msgs.filter(function(m){return m.from==='ta';}).map(function(m){return m.text;});
      var bothB=XZ.chat('${B}').msgs.filter(function(m){return m.from==='ta';}).map(function(m){return m.text;});
      return {r1:r1,afterA:afterA,afterB:afterB,bothA:bothA,bothB:bothB};
    })()`);
    ok('只有 A 到点：A 说了、B 一个字不落',
      asIndep.afterA.length === 1 && asIndep.afterB.length === 0, JSON.stringify(asIndep));
    ok('B 到点也只落 B 那本，两句各用各的卡池',
      asIndep.bothA.length === 1 && asIndep.bothB.length === 1 &&
      /A_/.test(asIndep.bothA[0]) && !/B_/.test(asIndep.bothA[0]) &&
      /B_/.test(asIndep.bothB[0]) && !/A_/.test(asIndep.bothB[0]), JSON.stringify(asIndep));

    /* 回话链：两位同时在途（2026-12-05 之前是全局单飞，B 要等 A 整轮说完），
       且 A 到点时人已经切在 B —— A 的回话必须仍用 A 那本卡池。 */
    const conc = await ev(`(async function(){
      ['${A}','${B}'].forEach(function(cid){
        var s=XZ.behaviorOf(cid);
        s.bubbles=1;s.rnOn=false;s.rnProb=0;s.rcProb=0;s.quoteProb=0;s.pokeProb=0;
        s.replyMin=cid==='${A}'?6:1;s.replyMax=s.replyMin;
        s.multiCard={on:false,pct:0,min:2,max:5,rand:false,syms:[' ']};
        s.asChat=Object.assign({},s.asChat||{},{on:false});
        s.stickerProb=0;s.imageProb=0;s.voiceProb=0;s.emojiProb=0;s.kaomojiProb=0;s.tsOn=false;
      });
      XZ.settingPatch('${A}','multiCard',{on:false});XZ.settingPatch('${B}','multiCard',{on:false});
      var obm=XZ.bubbleMedia,ots=XZ.tsAttach,og=XZ.giftAutoTry;
      XZ.bubbleMedia=function(){return null;};XZ.tsAttach=function(){return null;};XZ.giftAutoTry=function(){};
      XZ.data.chats['${A}'].msgs=[];XZ.data.chats['${B}'].msgs=[];
      for(var i=0;i<60&&XZ.cxPending();i++)await new Promise(r=>setTimeout(r,100));
      XZ.switchContact('${A}');
      var ma=XZ.push('me','TO_A',{},'${A}');XZ.cxReply({cid:'${A}',trigger:ma});
      XZ.switchContact('${B}');
      var mb=XZ.push('me','TO_B',{},'${B}');XZ.cxReply({cid:'${B}',trigger:mb});
      var pendA=XZ.cxPending('${A}'),pendB=XZ.cxPending('${B}');
      await new Promise(r=>setTimeout(r,3000));
      function ta(cid){return XZ.chat(cid).msgs.filter(function(m){return m.from==='ta'&&m.kind!=='daily';}).map(function(m){return m.text;});}
      var bIn3=ta('${B}').length,aIn3=ta('${A}').length;
      var pendB3=XZ.cxPending('${B}'),pendA3=XZ.cxPending('${A}');
      await new Promise(r=>setTimeout(r,4500));
      var aEnd=ta('${A}'),bEnd=ta('${B}');
      XZ.bubbleMedia=obm;XZ.tsAttach=ots;XZ.giftAutoTry=og;
      return {pendA:pendA,pendB:pendB,bIn3:bIn3,aIn3:aIn3,aEnd:aEnd,bEnd:bEnd,pendA3:pendA3,pendB3:pendB3,
        pendAfterA:XZ.cxPending('${A}'),pendAfterB:XZ.cxPending('${B}'),cur:XZ.contactId()};
    })()`);
    ok('B 的回话不再排在 A 的在途轮后面（3 秒内 B 已回、A 还在等）',
      conc.bIn3 >= 1 && conc.aIn3 === 0, JSON.stringify(conc));
    ok('A 收口后仍用 A 的卡池（人已切在 B 也不串）',
      conc.aEnd.length >= 1 && /A_/.test(conc.aEnd[0]) && !/B_/.test(conc.aEnd[0]) &&
      conc.bEnd.length >= 1 && /B_/.test(conc.bEnd[0]) && !/A_/.test(conc.bEnd[0]), JSON.stringify(conc));
    ok('在途闸按会话分开读（A 还在途时 B 已收口）',
      conc.pendA === true && conc.pendB3 === false && conc.pendA3 === true && conc.cur === B, JSON.stringify(conc));

    /* 真并行（2026-12-05 用户：「不同会话不可能互相排队，是并行的」）：
       两位同 2 秒档、各 2 条 —— 两轮同时在途、同时亮三点，气泡时间轴交错，
       而不是「A 的三条说完才轮到 B」。 */
    const par = await ev(`(async function(){
      ['${A}','${B}'].forEach(function(cid){
        var s=XZ.behaviorOf(cid);
        s.replyMin=2;s.replyMax=2;s.bubbles=2;s.rnOn=false;s.rnProb=0;s.rcProb=0;s.quoteProb=0;s.pokeProb=0;
        s.multiCard={on:false,pct:0,min:2,max:5,rand:false,syms:[' ']};
        s.asChat=Object.assign({},s.asChat||{},{on:false});
        s.stickerProb=0;s.imageProb=0;s.voiceProb=0;s.emojiProb=0;s.kaomojiProb=0;s.tsOn=false;
      });
      XZ.settingPatch('${A}','multiCard',{on:false});XZ.settingPatch('${B}','multiCard',{on:false});
      var obm=XZ.bubbleMedia,ots=XZ.tsAttach,og=XZ.giftAutoTry,orf=Math.random;
      XZ.bubbleMedia=function(){return null;};XZ.tsAttach=function(){return null;};XZ.giftAutoTry=function(){};
      Math.random=function(){return 0.9;};
      XZ.data.chats['${A}'].msgs=[];XZ.data.chats['${B}'].msgs=[];
      for(var i=0;i<80&&XZ.cxPending();i++)await new Promise(r=>setTimeout(r,100));
      var t0=Date.now();
      function ta(cid){return XZ.chat(cid).msgs.filter(function(m){return m.from==='ta'&&m.kind!=='daily';});}
      XZ.switchContact('${A}');
      var ma=XZ.push('me','TO_A',{},'${A}');XZ.cxReply({cid:'${A}',trigger:ma});
      XZ.switchContact('${B}');
      var mb=XZ.push('me','TO_B',{},'${B}');XZ.cxReply({cid:'${B}',trigger:mb});
      await new Promise(r=>setTimeout(r,1000));
      var typingBoth=!!(XZ.cxTyping('${A}')&&XZ.cxTyping('${B}'));
      var pendBoth=!!(XZ.cxPending('${A}')&&XZ.cxPending('${B}'));
      await new Promise(r=>setTimeout(r,3500));
      var A1=ta('${A}'),B1=ta('${B}');
      var seq=A1.concat(B1).sort(function(x,y){return x.t-y.t;}).map(function(m){
        return XZ.chat('${A}').msgs.indexOf(m)>=0?'a':'b';});
      var gap=A1.length&&B1.length?Math.abs(A1[0].t-B1[0].t):99999;
      var last=Math.max.apply(null,A1.concat(B1).map(function(m){return m.t;}))-t0;
      Math.random=orf;XZ.bubbleMedia=obm;XZ.tsAttach=ots;XZ.giftAutoTry=og;
      return {typingBoth:typingBoth,pendBoth:pendBoth,aN:A1.length,bN:B1.length,gap:gap,last:last,seq:seq,
        aText:A1.map(function(m){return m.text;}),bText:B1.map(function(m){return m.text;})};
    })()`);
    ok('两位同时在途、同时亮「正在输入」', par.typingBoth && par.pendBoth, JSON.stringify(par));
    ok('两轮首条几乎同时落地（差值 <1 秒，不是排队）', par.gap < 1000 && par.aN >= 1 && par.bN >= 1, JSON.stringify(par));
    ok('气泡时间轴交错，且整轮没有翻倍变慢', par.aN === 2 && par.bN === 2 &&
      par.seq.join('').indexOf('abab') >= 0 && par.last < 4500, JSON.stringify(par));
    ok('并行时也各用各的卡池', /A_/.test(par.aText.join('')) && !/B_/.test(par.aText.join('')) &&
      /B_/.test(par.bText.join('')) && !/A_/.test(par.bText.join('')), JSON.stringify(par));

    const notify = await ev(`(async function(){
      XZ.switchContact('${A}');XZ.data.night.mode='off';XZ.data.night.on=false;
      XZ.data.settings.deskPop=true;XZ.data.settings.deskPopSrc=Object.assign({},XZ.data.settings.deskPopSrc||{},{chat:true,letter:true,ask:true});
      if(XZ.closeSheet)XZ.closeSheet();if(XZ.closeDrawer)XZ.closeDrawer();if(XZ.confirmClose)XZ.confirmClose();XZ.notify.hide();
      await new Promise(r=>setTimeout(r,250));
      var nr=null,old=XZ.notifyFor;
      XZ.notifyFor=function(v,o){nr=old.call(this,v,o);return nr;};
      XZ.asSpeak('${B}',['B_NOTIFY_TEST']);
      XZ.notifyFor=old;
      await new Promise(r=>setTimeout(r,250));
      var n=document.querySelectorAll('.fg').length;var el=document.querySelector('.fg');if(el)el.click();await new Promise(r=>setTimeout(r,450));
      return {n:n,current:XZ.contactId(),nr:nr,hidden:document.hidden,view:XZ.view,
        layers:document.querySelectorAll('.ov,.drawer-ov,.confirm').length};
    })()`);
    ok('跨会话横幅与点击落点正确', notify.n === 1 && notify.current === B, JSON.stringify(notify));

    const del = await ev(`(async function(){
      XZ.data.letters=XZ.data.letters||[];XZ.data.letters.push({id:'private-letter',cid:'${B}',text:'PRIVATE'});
      XZ.data.gifts=XZ.data.gifts||{};XZ.data.gifts['${B}']=[{id:'private-gift'}];
      XZ.data.glyphs=XZ.data.glyphs||{};XZ.data.glyphs['${B}']={mine:{},ta:{},log:[]};
      XZ.data.settings.byCid=XZ.data.settings.byCid||{};XZ.data.settings.byCid['${B}']={replyMin:3};
      /* 表情架子（2026-12-08）：B 的两架要跟着人走，A 的不能动。 */
      XZ.data.stkFav=XZ.data.stkFav||{};
      XZ.data.stkFav['${A}']={like:[{t:'A_LIKE',cat:'表情包',book:'public'}],want:[]};
      XZ.data.stkFav['${B}']={like:[{t:'B_LIKE',cat:'表情包',book:'public'}],want:[{t:'B_WANT',cat:'颜文字',book:'public'}]};
      /* 聊天媒体字节（2026-12-08）：B 那本的图要一起收，A 那本的不能动。 */
      await XZ.idbSet('img-aaa111', ${JSON.stringify(PNG)});
      await XZ.idbSet('img-bbb222', ${JSON.stringify(PNG)});
      XZ.data.chats['${A}'].msgs.push({from:'ta',text:'',kind:'image',imgKind:'image',media:'img-aaa111'});
      XZ.data.chats['${B}'].msgs.push({from:'ta',text:'',kind:'image',imgKind:'image',media:'img-bbb222'});
      /* 本机那些按人各记一格的键（2026-12-08）：A 与 B 各灌一组，删 B 后只掉 B 的。 */
      var keys=['xz-bub-gap-at','xz-paper-gap-at','xz-rua-gap-at','xz-heart-gap-at','xz-fire-gap-at',
        'xz-heart-msg-at','xz-fire-msg-at','xuzika-cx-draft','xuzika-mail-draft','xz-card-search-auto'];
      keys.forEach(function(k){localStorage.setItem(k+':${A}','1');localStorage.setItem(k+':${B}','1');});
      localStorage.setItem('xuzika-cs-recent',JSON.stringify({'${A}':['甲'],'${B}':['乙']}));
      localStorage.setItem('xz-calm',JSON.stringify({d:'x',n:{'${A}':1,'${B}':2},last:{'${B}':3},fog:{'${B}':{n:1}}}));
      localStorage.setItem('xz-knock',JSON.stringify({d:'x',n:1,ig:{'${A}':1,'${B}':2}}));
      localStorage.setItem('xz-together',JSON.stringify({last:{'${A}':1,'${B}':2},skip:{'${B}':3}}));
      localStorage.setItem('xz-cx-snap','<b>snap</b>');localStorage.setItem('xz-cx-snap-cid','${B}');
      XZ.delContact('${B}');
      /* 媒体字节是异步收的（dropMsgMedia 返回 Promise）：等一拍再数。 */
      await new Promise(function(r){setTimeout(r,900);});
      var idbKeys=await XZ.idbKeys();
      var hasKey=function(k){return idbKeys.some(function(o){return String(o&&o.key!=null?o.key:o)===k;});};
      var remain=keys.filter(function(k){return localStorage.getItem(k+':${B}')!==null;});
      var keep=keys.filter(function(k){return localStorage.getItem(k+':${A}')===null;});
      var sr=JSON.parse(localStorage.getItem('xuzika-cs-recent')||'{}');
      var calm=JSON.parse(localStorage.getItem('xz-calm')||'{}');
      var knock=JSON.parse(localStorage.getItem('xz-knock')||'{}');
      var tog=JSON.parse(localStorage.getItem('xz-together')||'{}');
      return {letters:XZ.data.letters.some(function(x){return x.cid==='${B}';}),gifts:!!XZ.data.gifts['${B}'],glyphs:!!XZ.data.glyphs['${B}'],settings:!!XZ.data.settings.byCid['${B}'],
        stkA:!!XZ.data.stkFav['${A}'],stkB:!!XZ.data.stkFav['${B}'],
        mediaA:hasKey('img-aaa111'),mediaB:hasKey('img-bbb222'),
        remain:remain,keep:keep,srB:!!sr['${B}'],srA:!!sr['${A}'],
        calmB:calm.n['${B}']!==undefined||calm.last['${B}']!==undefined||!!(calm.fog||{})['${B}'],
        calmA:calm.n['${A}']===1,knockB:!!(knock.ig||{})['${B}'],knockA:(knock.ig||{})['${A}']===1,
        togB:!!(tog.last||{})['${B}']||!!(tog.skip||{})['${B}'],togA:(tog.last||{})['${A}']===1,
        snap:localStorage.getItem('xz-cx-snap')!==null||localStorage.getItem('xz-cx-snap-cid')!==null};
    })()`);
    ok('删除联系人同步清理私人账与设置', !del.letters && !del.gifts && !del.glyphs && !del.settings, JSON.stringify(del));
    ok('删联系人只清这一位的本机键（间隔/草稿/搜索/日账/预览快照）',
      del.remain.length === 0 && del.keep.length === 0 && !del.srB && del.srA &&
      !del.calmB && del.calmA && !del.knockB && del.knockA && !del.togB && del.togA && !del.snap,
      JSON.stringify(del));
    ok('删联系人连表情架子与聊天媒体字节一起收（别家的不动）',
      del.stkA && !del.stkB && del.mediaA && !del.mediaB,
      JSON.stringify({ stkA: del.stkA, stkB: del.stkB, mediaA: del.mediaA, mediaB: del.mediaB }));

    ok('无 JS 异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log(`\n${pass} PASS / ${fail} FAIL`);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('HARNESS ERROR', e && e.stack || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
