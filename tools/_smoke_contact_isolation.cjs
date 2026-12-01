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

    const del = await ev(`(function(){
      XZ.data.letters=XZ.data.letters||[];XZ.data.letters.push({id:'private-letter',cid:'${B}',text:'PRIVATE'});
      XZ.data.gifts=XZ.data.gifts||{};XZ.data.gifts['${B}']=[{id:'private-gift'}];
      XZ.data.glyphs=XZ.data.glyphs||{};XZ.data.glyphs['${B}']={mine:{},ta:{},log:[]};
      XZ.data.settings.byCid=XZ.data.settings.byCid||{};XZ.data.settings.byCid['${B}']={replyMin:3};
      XZ.delContact('${B}');
      return {letters:XZ.data.letters.some(function(x){return x.cid==='${B}';}),gifts:!!XZ.data.gifts['${B}'],glyphs:!!XZ.data.glyphs['${B}'],settings:!!XZ.data.settings.byCid['${B}']};
    })()`);
    ok('删除联系人同步清理私人账与设置', !del.letters && !del.gifts && !del.glyphs && !del.settings, JSON.stringify(del));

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
