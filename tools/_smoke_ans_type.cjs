/* ===========================================================
   _smoke_ans_type.cjs — 用户单选题 / 多选题：TA 作答时按概率换题型（2026-12-24）
   跑法：node tools/_smoke_ans_type.cjs（自起随机端口 server + 无头 Chrome）
         加 XZ_SERVE=dist 跑产物（静态断言仍读源码）

   用户口径：「用户使用单选题和多选题提问要有概率触发联系人更换题型回答
   并且可以勾选取消这个功能或自由设置概率」。
   守这些：
     静态：core 默认值 + 行为白名单；ask.js 三枚出口与 judge 接线；
           survey.js 作答前掷一次；两处设置 UI（回复设置 / 提问记录设置）；
           CSS v500。
     运行期：
       1. 出厂 {on:true,text:5,sat:1,multi:5,single:5}（2026-12-30 调低）；夹值 0~100；开关关掉；
       2. 单题卡：单选→多选 / 多选→单选 / 改文字 / 关掉原样 / 空过；
          卡面说明与答案渲染对得上；
       3. 批量问卷：同样四路（step 时掷）；卡面写「原题单选 → 多选」等；
       4. 概率：单选改多选按百分比命中／不中，文字优先；
       5. 提问记录设置页：复选框取消整项、三格改值落账并回显；
       6. 回复设置「TA 反问我」展开有同一组控件，改值落账；
       7. 零异常。
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ans-type-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const coreSrc = src('js/core.js');
const askSrc = src('js/ask.js');
const surveySrc = src('js/survey.js');
const appSrc = src('js/app.js');
const cxSrc = src('js/view-chuanxun.js');
const cssSrc = src('css/muse-views.css');

console.log('[A] 静态接线');
ok('core.js 出厂 askAnsTypes 并进行为白名单（2026-12-30 调低为 5/1/5/5、5/1/5）',
  /askAnsTypes:\s*\{\s*on:\s*true,\s*text:\s*5,\s*sat:\s*1,\s*multi:\s*5,\s*single:\s*5\s*\}/.test(coreSrc) &&
  /'askAnsTypes'/.test(coreSrc) &&
  /askTypes:\s*\{\s*on:\s*true,\s*text:\s*5,\s*sat:\s*1,\s*single:\s*5\s*\}/.test(coreSrc) &&
  /function askTypeProbBoot\(\)/.test(coreSrc) &&
  /xz-ask-type-lower-20261230/.test(coreSrc));
ok('ask.js 有三枚出口与 judge 接线',
  /function ansTypesCfg\(/.test(askSrc) && /function ansTypeRoll\(/.test(askSrc) &&
  /function ansTypeApply\(/.test(askSrc) && /ansTypeApply\(a, cid \|\| XZ\.contactId\(\)\)/.test(askSrc) &&
  /XZ\.askAnsTypes\s*=/.test(askSrc) && /XZ\.askAnsTypesSet\s*=/.test(askSrc) &&
  /XZ\.askAnsTypePick\s*=/.test(askSrc));
ok('ask.js 卡面与历史小卡都认「单选→多选」',
  /原题是单选，TA 改成了多选/.test(askSrc) && /原题是单选，TA 改成了多选/.test(askSrc));
ok('survey.js 作答前掷一次并改题型',
  /function rollAnswerType\(/.test(surveySrc) && /rollAnswerType\(q, cid\)/.test(surveySrc) &&
  /原题单选 → 多选/.test(surveySrc));
ok('长按聊天题卡重新提问接线（ask / survey / 聊天菜单）',
  /function reaskAsk\(/.test(askSrc) && /reask:\s*reaskAsk/.test(askSrc) &&
  /function reask\(/.test(surveySrc) && /reask:\s*reask/.test(surveySrc) &&
  /act:\s*'reask'/.test(cxSrc) && /重新提问/.test(cxSrc));
ok('两处设置 UI 都有开关与四格概率（含改成评分）',
  /id="stAskAnsTypeOn"/.test(appSrc) && /id="stAskAnsTypeMulti"/.test(appSrc) &&
  /id="stAskAnsTypeSingle"/.test(appSrc) && /id="stAskAnsTypeText"/.test(appSrc) &&
  /id="stAskAnsTypeSat"/.test(appSrc) && /id="stAskTypeSat"/.test(appSrc) &&
  /id="askhAnsTypesOn"/.test(askSrc) && /id="askhAnsTypeMulti"/.test(askSrc) &&
  /id="askhAnsTypeSingle"/.test(askSrc) && /id="askhAnsTypeText"/.test(askSrc) &&
  /id="askhAnsTypeSat"/.test(askSrc) && /id="askhTypeSat"/.test(askSrc));
ok('CSS v500 三格窄屏 + v546 改成评分排布',
  /v500 · 答题换题型/.test(cssSrc) && /\.askh-ans-tset/.test(cssSrc) &&
  /v546 · 换题型加「改成评分」/.test(cssSrc) &&
  /askh-back-tset:not\(\.askh-ans-tset\) \.askh-back-tf:last-child/.test(cssSrc) &&
  /askh-ans-tset \.askh-back-tf:last-child\{grid-column:auto\}/.test(cssSrc));
ok('ask.js / survey.js 认 changed=sat 并渲染「改成评分」来路',
  /changed === 'sat'/.test(askSrc) && /TA 改成了评分/.test(askSrc) &&
  /changed === 'sat'/.test(surveySrc) && /→ 评分/.test(surveySrc) &&
  /askTypesSet = function[\s\S]*?sat:/.test(askSrc) &&
  /askAnsTypesSet = function[\s\S]*?sat:/.test(askSrc));
ok('改成多选由 TA 先随机定区间（ask.js）',
  /function multiRangeRoll\(/.test(askSrc) && /a\.pickMin = rg\.min/.test(askSrc) &&
  /a\.pickMax = rg\.max/.test(askSrc) && !/a\.pickMax = Math\.max\(2, Math\.min\(3/.test(askSrc) &&
  /var lo = Math\.max\(2, Math\.min\(Number\(a\.pickMin\) \|\| 2, total\)\)/.test(askSrc) &&
  /随机定 /.test(askSrc));
ok('改成多选由 TA 先随机定区间（survey.js）',
  /function multiRangeRoll\(/.test(surveySrc) && /q\.pickMin = rg\.min/.test(surveySrc) &&
  /q\.max = rg\.max/.test(surveySrc) && !/q\.max = Math\.max\(2, Math\.min\(3/.test(surveySrc) &&
  /Number\(q\.pickMin\) \|\| 2/.test(surveySrc) && /随机定 /.test(surveySrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const SERVE_ROOT = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE_ROOT, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 110));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const longPressMenu = async (mid, sel) => {
      await ev(`(function(){var row=document.querySelector('.msg[data-mid=${JSON.stringify(mid)}]'); if(row) row.scrollIntoView({block:'center'}); return !!row;})()`);
      await sleep(160);
      const box = await ev(`(function(){var row=document.querySelector('.msg[data-mid=${JSON.stringify(mid)}]'); var el=row&&row.querySelector(${JSON.stringify(sel||'.msg-bubble')}); if(!el)return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2)};})()`);
      if (!box) return false;
      await ev(`(function(){var row=document.querySelector('.msg[data-mid=${JSON.stringify(mid)}]'); var el=row&&row.querySelector(${JSON.stringify(sel||'.msg-bubble')}); if(!el)return false; el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${box.x},clientY:${box.y},button:0,pointerId:7,isPrimary:true})); return true;})()`);
      await sleep(650);
      await ev(`(function(){var row=document.querySelector('.msg[data-mid=${JSON.stringify(mid)}]'); var el=row&&row.querySelector(${JSON.stringify(sel||'.msg-bubble')}); if(el) el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${box.x},clientY:${box.y},button:0,pointerId:7,isPrimary:true})); return true;})()`);
      await sleep(150);
      return true;
    };

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ&&XZ.Ask&&XZ.Survey&&document.body.dataset.view)')) break; await sleep(200); }
    };
    await nav();
    await ev('localStorage.clear()');
    await nav();
    await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);
    for (let i = 0; i < 40; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break; await sleep(200);
    }
    for (let i = 0; i < 20; i++) {
      const d = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
      if (!d) break; await sleep(120);
    }
    await sleep(400);
    /* 别让自动反问/出问卷插卡影响计数 */
    await ev(`XZ.askSurveySet(0); XZ.askBackSet(0); XZ.askEchoSet(0); XZ.askChatSet(0); true`);
    /* 「改文字」作答要从字卡库抽一张：给这一位备两张主字卡，别落到空池兜底 */
    await ev(`(function(){ var cid=XZ.contactId();
      var g=XZ.newGroup({name:'答题换题型_主卡',category:'主字卡',scope:'own',contactId:cid});
      XZ.addCards(g.id, ['换个说法答你', '抽一张字卡回你']);
      return true; })()`);

    console.log('\n[1] 配置：出厂值 / 夹值 / 开关 / 概率');
    const cfg0 = await ev(`XZ.askAnsTypes()`);
    ok('出厂 on + 5 / 1 / 5 / 5（2026-12-30 调低）',
      cfg0 && cfg0.on === true && cfg0.text === 5 && cfg0.sat === 1 && cfg0.multi === 5 && cfg0.single === 5, cfg0);
    const tc0 = await ev(`XZ.askTypes()`);
    ok('反问换题型出厂 5 / 1 / 5', tc0 && tc0.on === true && tc0.text === 5 && tc0.sat === 1 && tc0.single === 5, tc0);
    const legacy = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.settingSet(cid,'askTypes',{on:true,text:0,single:0});
      XZ.settingSet(cid,'askAnsTypes',{on:true,text:0,multi:0,single:0});
      var a={t:XZ.askTypes(), a:XZ.askAnsTypes()};
      XZ.settingSet(cid,'askTypes',{on:true,text:0,single:25});
      var b={t:XZ.askTypes()};
      XZ.askTypesSet(cid,{on:true,text:20,sat:5,single:25});
      XZ.askAnsTypesSet(cid,{on:true,text:15,sat:5,multi:20,single:25});
      return {allZeroT:a.t.sat, allZeroA:a.a.sat, partial:b.t.sat};
    })()`);
    ok('老档全 0 的配置不凭空开评分，其余老档按新出厂 1% 兜底',
      legacy.allZeroT === 0 && legacy.allZeroA === 0 && legacy.partial === 1, legacy);
    const clamped = await ev(`XZ.askAnsTypesSet(XZ.contactId(), { text:150, sat:-7, multi:-5, single:88 })`);
    ok('百分比夹到 0~100（含 sat）', clamped.text === 100 && clamped.sat === 0 && clamped.multi === 0 && clamped.single === 88, clamped);
    const off = await ev(`(function(){ var r=XZ.askAnsTypesSet(XZ.contactId(), { on:false }); return { r:r, pick:XZ.askAnsTypePick(XZ.contactId(),'choice') }; })()`);
    ok('开关关掉＝不换（概率保留）', off.r.on === false && off.r.text === 100 && off.pick === 'choice', off);
    const roll = await ev(`(function(){
      var cid=XZ.contactId(), r0=Math.random, out={};
      XZ.askAnsTypesSet(cid, { on:true, text:0, sat:0, multi:20, single:0 });
      Math.random=function(){ return 0.19; }; out.hit=XZ.askAnsTypePick(cid,'choice');
      Math.random=function(){ return 0.21; }; out.miss=XZ.askAnsTypePick(cid,'choice');
      XZ.askAnsTypesSet(cid, { on:true, text:0, sat:5, multi:100, single:100 });
      Math.random=function(){ return 0.04; }; out.satHit=XZ.askAnsTypePick(cid,'choice');
      Math.random=function(){ return 0.06; }; out.satMiss=XZ.askAnsTypePick(cid,'choice');
      XZ.askAnsTypesSet(cid, { on:true, text:50, sat:100, multi:100, single:100 });
      Math.random=function(){ return 0.10; }; out.textFirst=XZ.askAnsTypePick(cid,'choice');
      Math.random=r0;
      return out;
    })()`);
    ok('概率按百分比命中/不中，文字优先、评分次之',
      roll.hit === 'multi' && roll.miss === 'choice' && roll.satHit === 'sat' &&
      roll.satMiss === 'multi' && roll.textFirst === 'text', roll);

    console.log('\n[2] 单题卡：TA 作答前换题型');
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:0, multi:100, single:0 }); true`);
    const askCM = await ev(`(function(){
      var m=XZ.push('me','单选变多选',{kind:'ask',ask:{type:'choice',opts:['甲','乙','丙'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      XZ.Ask.sweep();
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.askc');
      return { type:m.ask.type, changed:m.ask.changed, from:m.ask.fromType, pickMax:m.ask.pickMax,
        picks:m.ask.picksIdx, pickIdx:m.ask.pickIdx, text:el?el.textContent:'' };
    })()`);
    ok('单选→多选：type=multi、changed=multi、勾了 ≥2 项',
      askCM.type === 'multi' && askCM.changed === 'multi' && askCM.from === 'choice' &&
      Array.isArray(askCM.picks) && askCM.picks.length >= 2 && askCM.pickIdx === null, askCM);
    ok('单题卡题面下说明「原题是单选，TA 改成了多选」并写 TA 勾的',
      /原题是单选，TA 改成了多选/.test(askCM.text) && /TA 勾的 \d+ 项/.test(askCM.text), askCM.text.slice(0,120));

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:0, multi:0, single:100 }); true`);
    const askMS = await ev(`(function(){
      var m=XZ.push('me','多选变单选',{kind:'ask',ask:{type:'multi',opts:['甲','乙','丙'],optImgs:null,imgs:[],pickMax:3,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      XZ.Ask.sweep();
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.askc');
      return { type:m.ask.type, changed:m.ask.changed, from:m.ask.fromType,
        picks:m.ask.picksIdx, pickIdx:m.ask.pickIdx, text:el?el.textContent:'' };
    })()`);
    ok('多选→单选：type=choice、changed=single、只选一个',
      askMS.type === 'choice' && askMS.changed === 'single' && askMS.from === 'multi' &&
      Number.isInteger(askMS.pickIdx) && askMS.pickIdx >= 0 && askMS.picks === null, askMS);
    ok('单题卡说明「原题是多选，TA 收成了单选」并写 TA 选的',
      /原题是多选，TA 收成了单选/.test(askMS.text) && /TA 选的/.test(askMS.text), askMS.text.slice(0,120));

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:100, sat:0, multi:0, single:0 }); true`);
    const askCT = await ev(`(function(){
      var m=XZ.push('me','单选改文字',{kind:'ask',ask:{type:'choice',opts:['甲','乙'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      XZ.Ask.sweep();
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.askc');
      return { id:m.id, opts:m.ask.opts, type:m.ask.type, changed:m.ask.changed, from:m.ask.fromType,
        parts:m.ask.parts, pickIdx:m.ask.pickIdx, text:el?el.textContent:'' };
    })()`);
    ok('单选→文字：type=text、changed=text、抽到字卡',
      askCT.type === 'text' && askCT.changed === 'text' && askCT.from === 'choice' &&
      Array.isArray(askCT.parts) && askCT.parts.length >= 1 && askCT.pickIdx === null && !askCT.noAns, askCT);
    ok('单题卡说明「原题是单选，TA 改成了文字题」',
      /原题是单选，TA 改成了文字题/.test(askCT.text), askCT.text.slice(0,120));
    ok('改成文字题后原输入的答案还在（opts 不删）',
      Array.isArray(askCT.opts) && askCT.opts.join('|') === '甲|乙', askCT.opts);
    const reuseAsk = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(askCT.id)})m=x;});
      XZ.Ask.reuse(m);
      var panel=document.querySelector('#askPanel');
      var on=panel?panel.querySelector('#askType button.on'):null;
      var rows=[].slice.call(panel?panel.querySelectorAll('.ask-row-in'):[]).map(function(i){return i.value;});
      var out={ type:on?on.getAttribute('data-type'):'', q:(panel&&panel.querySelector('#askQ')||{}).value, rows:rows };
      XZ.Ask.close();
      return out;
    })()`);
    ok('「再问一次」按原题单选还原：题型、题面与答案都带回来',
      reuseAsk.type === 'choice' && reuseAsk.q === '单选改文字' &&
      reuseAsk.rows.length >= 2 && reuseAsk.rows[0] === '甲' && reuseAsk.rows[1] === '乙', reuseAsk);

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:false, text:100, multi:100, single:100 }); true`);
    const askOff = await ev(`(function(){
      var m=XZ.push('me','关掉不换',{kind:'ask',ask:{type:'choice',opts:['甲','乙'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      XZ.Ask.sweep();
      return { type:m.ask.type, changed:m.ask.changed, pickIdx:m.ask.pickIdx };
    })()`);
    ok('勾选关掉后原样作答（choice + pickIdx，无 changed）',
      askOff.type === 'choice' && askOff.changed === undefined && Number.isInteger(askOff.pickIdx), askOff);

    console.log('\n[2b] 改成多选：TA 自己随机定区间，再在区间里随机勾');
    const rangeHit = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.askAnsTypesSet(cid, { on:true, text:0, sat:0, multi:100, single:0 });
      var m=XZ.push('me','六选变多选宽',{kind:'ask',ask:{type:'choice',opts:['甲','乙','丙','丁','戊','己'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      var r0=Math.random, q=[0.9,0.9,0.9]; Math.random=function(){ return q.length?q.shift():0.9; };
      XZ.Ask.sweep();
      Math.random=r0;
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.askc');
      return { pickMin:m.ask.pickMin, pickMax:m.ask.pickMax, n:(m.ask.picksIdx||[]).length,
        picks:m.ask.picksIdx, text:el?el.textContent:'' };
    })()`);
    ok('六选：TA 随机定 5~6 的区间并勾 6 项（旧版写死最多 3 个）',
      rangeHit.pickMin === 5 && rangeHit.pickMax === 6 && rangeHit.n === 6 &&
      Array.isArray(rangeHit.picks) && rangeHit.picks.slice().sort(function(a,b){return a-b;}).join(',') === '0,1,2,3,4,5', rangeHit);
    ok('卡面写出「随机定 5~6 个」与勾的项数',
      /原题是单选，TA 改成了多选（随机定 5~6 个）/.test(rangeHit.text) && /TA 勾的 6 项/.test(rangeHit.text), rangeHit.text.slice(0,140));

    const rangeNarrow = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.askAnsTypesSet(cid, { on:true, text:0, sat:0, multi:100, single:0 });
      var m=XZ.push('me','六选变多选窄',{kind:'ask',ask:{type:'choice',opts:['甲','乙','丙','丁','戊','己'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      var r0=Math.random, q=[0,0,0]; Math.random=function(){ return q.length?q.shift():0; };
      XZ.Ask.sweep();
      Math.random=r0;
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.askc');
      return { pickMin:m.ask.pickMin, pickMax:m.ask.pickMax, n:(m.ask.picksIdx||[]).length, text:el?el.textContent:'' };
    })()`);
    ok('同是六选：随机定 2~2 就只勾 2 项，卡面写「随机定 2 个」',
      rangeNarrow.pickMin === 2 && rangeNarrow.pickMax === 2 && rangeNarrow.n === 2 &&
      /原题是单选，TA 改成了多选（随机定 2 个）/.test(rangeNarrow.text), rangeNarrow);

    console.log('\n[2c] 改成评分：TA 把单选 / 多选题答成评分（小概率，可调可关）');
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:100, multi:0, single:0 }); true`);
    const askCSat = await ev(`(function(){
      var m=XZ.push('me','单选改评分',{kind:'ask',ask:{type:'choice',opts:['甲','乙','丙'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      XZ.Ask.sweep();
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.askc');
      return { id:m.id, type:m.ask.type, changed:m.ask.changed, from:m.ask.fromType,
        satMax:m.ask.satMax, pickIdx:m.ask.pickIdx, opts:m.ask.opts, text:el?el.textContent:'' };
    })()`);
    ok('单选→评分：type=sat、changed=sat、随机打了 1~10 分',
      askCSat.type === 'sat' && askCSat.changed === 'sat' && askCSat.from === 'choice' &&
      askCSat.satMax === 10 && Number.isInteger(askCSat.pickIdx) &&
      askCSat.pickIdx >= 0 && askCSat.pickIdx < 10 && askCSat.opts.join('|') === '甲|乙|丙', askCSat);
    ok('单题卡写「原题是单选，TA 改成了评分」并显示分数',
      /原题是单选，TA 改成了评分/.test(askCSat.text) && /TA 打了/.test(askCSat.text), askCSat.text.slice(0,160));
    const askSatReuse = await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id===${JSON.stringify(askCSat.id)}) m=x; });
      XZ.Ask.reuse(m);
      var panel=document.querySelector('#askPanel');
      var on=panel?panel.querySelector('#askType button.on'):null;
      var rows=[].slice.call(panel?panel.querySelectorAll('.ask-row-in'):[]).map(function(i){return i.value;});
      var out={ type:on?on.getAttribute('data-type'):'', q:(panel&&panel.querySelector('#askQ')||{}).value, rows:rows };
      XZ.Ask.close();
      return out;
    })()`);
    ok('改成评分后「再问一次」按原题单选还原',
      askSatReuse.type === 'choice' && askSatReuse.q === '单选改评分' &&
      askSatReuse.rows.join('|') === '甲|乙|丙', askSatReuse);
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:0, multi:0, single:0 }); true`);
    const askSatOff = await ev(`(function(){
      var m=XZ.push('me','关掉评分不换',{kind:'ask',ask:{type:'choice',opts:['甲','乙'],optImgs:null,imgs:[],pickMax:null,status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1}});
      XZ.Ask.sweep();
      return { type:m.ask.type, changed:m.ask.changed, pickIdx:m.ask.pickIdx };
    })()`);
    ok('评分概率 0 时原样单选作答', askSatOff.type === 'choice' && askSatOff.changed === undefined && Number.isInteger(askSatOff.pickIdx), askSatOff);

    console.log('\n[3] 批量问卷：TA 逐题作答前换题型');
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:0, multi:100, single:0 }); true`);
    const svyCM = await ev(`(function(){
      var m=XZ.push('me','问卷 · 1 题：换题型',{kind:'survey',survey:{by:'me',qs:[{type:'choice',text:'选一个',opts:['甲','乙','丙'],max:null}],answers:[],status:'waiting',gapMs:5000,dueAt:0,noticed:false}});
      XZ.Survey.step(m, XZ.contactId());
      var q=m.survey.qs[0], a=m.survey.answers[0]||{};
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      return { type:q.type, changed:q.changed, from:q.fromType, max:q.max,
        idx:a.idx, text:el?el.textContent:'' };
    })()`);
    ok('问卷单选→多选：type=multi、changed=multi、答案是数组 ≥2',
      svyCM.type === 'multi' && svyCM.changed === 'multi' && svyCM.from === 'choice' &&
      Array.isArray(svyCM.idx) && svyCM.idx.length >= 2, svyCM);
    ok('问卷卡写「原题单选 → 多选」并写 TA 勾了',
      /原题单选 → 多选/.test(svyCM.text) && /TA 勾了/.test(svyCM.text), svyCM.text.slice(0,140));

    const svyRange = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.askAnsTypesSet(cid, { on:true, text:0, sat:0, multi:100, single:0 });
      var m=XZ.push('me','问卷 · 1 题：随机区间',{kind:'survey',survey:{by:'me',qs:[{type:'choice',text:'五选',opts:['甲','乙','丙','丁','戊'],max:null}],answers:[],status:'waiting',gapMs:5000,dueAt:0,noticed:false}});
      var r0=Math.random, q=[0.5,0.5,0]; Math.random=function(){ return q.length?q.shift():0; };
      XZ.Survey.step(m, cid);
      Math.random=r0;
      var qq=m.survey.qs[0], a=m.survey.answers[0]||{};
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      return { pickMin:qq.pickMin, max:qq.max, type:qq.type, changed:qq.changed,
        n:Array.isArray(a.idx)?a.idx.length:0, idx:a.idx, text:el?el.textContent:'' };
    })()`);
    ok('问卷五选：TA 随机定 3~3 的区间并勾 3 项，区间落 pickMin/max',
      svyRange.type === 'multi' && svyRange.changed === 'multi' &&
      svyRange.pickMin === 3 && svyRange.max === 3 && svyRange.n === 3, svyRange);
    ok('问卷卡写「原题单选 → 多选（随机定 3 个）」',
      /原题单选 → 多选（随机定 3 个）/.test(svyRange.text), svyRange.text.slice(0,160));

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:100, multi:0, single:0 }); true`);
    const svySat = await ev(`(function(){
      var m=XZ.push('me','问卷 · 1 题：改评分',{kind:'survey',survey:{by:'me',qs:[{type:'choice',text:'打个分',opts:['甲','乙'],max:null}],answers:[],status:'waiting',gapMs:5000,dueAt:0,noticed:false}});
      XZ.Survey.step(m, XZ.contactId());
      var q=m.survey.qs[0], a=m.survey.answers[0]||{};
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      var re=XZ.Survey.reask(m.id);
      return { id:m.id, type:q.type, changed:q.changed, from:q.fromType, satMax:q.satMax,
        idx:a.idx, opts:q.opts, card:el?el.textContent:'',
        re: re ? { type:re.survey.qs[0].type, opts:re.survey.qs[0].opts } : null };
    })()`);
    ok('问卷单选→评分：type=sat、changed=sat、答案是 1~10 的整数',
      svySat.type === 'sat' && svySat.changed === 'sat' && svySat.from === 'choice' &&
      svySat.satMax === 10 && Number.isInteger(svySat.idx) && svySat.idx >= 0 && svySat.idx < 10, svySat);
    ok('问卷卡写「原题单选 → 评分」并写 TA 打了分',
      /原题单选 → 评分/.test(svySat.card) && /TA 打了/.test(svySat.card), svySat.card.slice(0,160));
    ok('改成评分的问卷「重新提问」按原题单选与选项还原',
      svySat.re && svySat.re.type === 'choice' && svySat.re.opts.join('|') === '甲|乙', svySat.re);

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:0, sat:0, multi:0, single:100 }); true`);
    const svyMS = await ev(`(function(){
      var m=XZ.push('me','问卷 · 1 题：多选收单选',{kind:'survey',survey:{by:'me',qs:[{type:'multi',text:'选几个',opts:['甲','乙','丙'],max:3}],answers:[],status:'waiting',gapMs:5000,dueAt:0,noticed:false}});
      XZ.Survey.step(m, XZ.contactId());
      var q=m.survey.qs[0], a=m.survey.answers[0]||{};
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      return { type:q.type, changed:q.changed, from:q.fromType, fromMax:q.fromMax, opts:q.opts, idx:a.idx, text:el?el.textContent:'' };
    })()`);
    ok('问卷多选→单选：type=choice、changed=single、答案是单个整数',
      svyMS.type === 'choice' && svyMS.changed === 'single' && svyMS.from === 'multi' &&
      Number.isInteger(svyMS.idx), svyMS);
    ok('问卷多选改单选：原选项与「最多选几个」都还留着',
      svyMS.fromMax === 3 && Array.isArray(svyMS.opts) && svyMS.opts.join('|') === '甲|乙|丙', svyMS);
    ok('问卷卡写「原题多选 → 单选」并写 TA 选了',
      /原题多选 → 单选/.test(svyMS.text) && /TA 选了/.test(svyMS.text), svyMS.text.slice(0,140));

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:100, sat:0, multi:0, single:0 }); true`);
    const svyCT = await ev(`(function(){
      var m=XZ.push('me','问卷 · 1 题：改文字',{kind:'survey',survey:{by:'me',qs:[{type:'choice',text:'说一句',opts:['甲','乙'],max:null}],answers:[],status:'waiting',gapMs:5000,dueAt:0,noticed:false}});
      XZ.Survey.step(m, XZ.contactId());
      var q=m.survey.qs[0], a=m.survey.answers[0]||{};
      var el=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      return { id:m.id, opts:q.opts, type:q.type, changed:q.changed, from:q.fromType, textA:a.text, card:el?el.textContent:'' };
    })()`);
    ok('问卷单选→文字：type=text、changed=text、答案是抽到的字卡',
      svyCT.type === 'text' && svyCT.changed === 'text' && svyCT.from === 'choice' &&
      typeof svyCT.textA === 'string' && svyCT.textA.length > 0 && svyCT.textA !== '……', svyCT);
    ok('问卷卡写「原题单选 → 文字题」并写 TA 写了',
      /原题单选 → 文字题/.test(svyCT.card) && /TA 写了/.test(svyCT.card), svyCT.card.slice(0,140));
    ok('问卷改成文字后原输入的答案还在（opts 不删）',
      Array.isArray(svyCT.opts) && svyCT.opts.join('|') === '甲|乙', svyCT.opts);
    /* 提问记录 → 这一题的「再问一次」：原题型与选项都带回来 */
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('[data-exp="${svyCT.id}"]')`)) break;
      await sleep(100);
    }
    await ev(`document.querySelector('[data-exp="${svyCT.id}"]').click(); true`);
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('[data-exp="${svyCT.id}#0"]')`)) break;
      await sleep(100);
    }
    await ev(`document.querySelector('[data-exp="${svyCT.id}#0"]').click(); true`);
    await sleep(160);
    await ev(`document.querySelector('[data-againq="${svyCT.id}#0"]').click(); true`);
    await sleep(300);
    const reuseSvy = await ev(`(function(){
      var panel=document.querySelector('#askPanel');
      var on=panel?panel.querySelector('#askType button.on'):null;
      var rows=[].slice.call(panel?panel.querySelectorAll('.ask-row-in'):[]).map(function(i){return i.value;});
      var out={ type:on?on.getAttribute('data-type'):'', q:(panel&&panel.querySelector('#askQ')||{}).value, rows:rows };
      XZ.Ask.close();
      return out;
    })()`);
    ok('问卷「再问一次」也按原题单选还原（题型、题面、选项都在）',
      reuseSvy.type === 'choice' && reuseSvy.q === '说一句' &&
      reuseSvy.rows.length >= 2 && reuseSvy.rows[0] === '甲' && reuseSvy.rows[1] === '乙', reuseSvy);

    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:false, text:100, multi:100, single:100 }); true`);
    const svyOff = await ev(`(function(){
      var m=XZ.push('me','问卷 · 1 题：关掉',{kind:'survey',survey:{by:'me',qs:[{type:'choice',text:'选一个',opts:['甲','乙'],max:null}],answers:[],status:'waiting',gapMs:5000,dueAt:0,noticed:false}});
      XZ.Survey.step(m, XZ.contactId());
      var q=m.survey.qs[0], a=m.survey.answers[0]||{};
      return { type:q.type, changed:q.changed, idx:a.idx };
    })()`);
    ok('问卷关掉后原样作答（choice + 单个整数，无 changed）',
      svyOff.type === 'choice' && svyOff.changed === undefined && Number.isInteger(svyOff.idx), svyOff);

    console.log('\n[3b] 聊天里长按我发的题卡 / 问卷：重新提问让 TA 再答一次');
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:false }); XZ.closeSheet(); true`);
    await longPressMenu(askCT.id, '.msg-bubble.askc');
    const askMenu = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu');
      return m ? { has:!!m.querySelector('[data-mm="reask"]'),
        items:[].map.call(m.querySelectorAll('.mm-i'),function(b){return b.textContent.trim()}) } : null;
    })()`);
    ok('长按我发的题卡有「重新提问」', !!askMenu && askMenu.has && askMenu.items.some(function(t){return /重新提问/.test(t);}), askMenu);
    const beforeAskReask = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){ var b=document.querySelector('body > .msg-menu [data-mm="reask"]'); if(b)b.click(); return !!b; })()`);
    await sleep(180);
    const askReask = await ev(`(function(){
      var cid=XZ.contactId(), ms=XZ.chat(cid).msgs, orig=null, neu=null;
      ms.forEach(function(x){ if(x.id===${JSON.stringify(askCT.id)}) orig=x; });
      for(var i=ms.length-1;i>=0;i--){
        if(ms[i].kind==='ask' && ms[i].from==='me' && ms[i].text==='单选改文字' && ms[i].id!==${JSON.stringify(askCT.id)}){ neu=ms[i]; break; }
      }
      return { n:ms.length, orig:{type:orig&&orig.ask.type, changed:orig&&orig.ask.changed, status:orig&&orig.ask.status},
        neu: neu?{type:neu.ask.type, opts:neu.ask.opts, pickIdx:neu.ask.pickIdx, status:neu.ask.status, changed:neu.ask.changed}:null };
    })()`);
    ok('单题卡「重新提问」：原卡与答案留在聊天，新卡按原题单选与选项重发、等待作答',
      askReask.n === beforeAskReask + 1 && askReask.orig.type === 'text' &&
      askReask.orig.changed === 'text' && askReask.orig.status === 'answered' &&
      askReask.neu && askReask.neu.type === 'choice' &&
      askReask.neu.opts.join('|') === '甲|乙' && askReask.neu.status === 'waiting' &&
      !askReask.neu.changed && askReask.neu.pickIdx === null, askReask);

    await longPressMenu(svyCT.id, '.msg-bubble.svyc');
    const svyMenu = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu');
      return m ? { has:!!m.querySelector('[data-mm="reask"]'),
        items:[].map.call(m.querySelectorAll('.mm-i'),function(b){return b.textContent.trim()}) } : null;
    })()`);
    ok('长按我发的问卷卡有「重新提问」', !!svyMenu && svyMenu.has && svyMenu.items.some(function(t){return /重新提问/.test(t);}), svyMenu);
    const beforeSvyReask = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){ var b=document.querySelector('body > .msg-menu [data-mm="reask"]'); if(b)b.click(); return !!b; })()`);
    await sleep(180);
    const svyReask = await ev(`(function(){
      var cid=XZ.contactId(), ms=XZ.chat(cid).msgs, orig=null, neu=null;
      ms.forEach(function(x){ if(x.id===${JSON.stringify(svyCT.id)}) orig=x; });
      for(var i=ms.length-1;i>=0;i--){
        if(ms[i].kind==='survey' && ms[i].survey.by==='me' && ms[i].id!==${JSON.stringify(svyCT.id)} &&
           String(ms[i].text||'').indexOf('问卷 · 1 题：说一句')===0){ neu=ms[i]; break; }
      }
      var q=neu&&neu.survey.qs[0];
      return { n:ms.length, origType:orig&&orig.survey.qs[0].type,
        neu: neu?{type:q.type, opts:q.opts, status:neu.survey.status, nAns:(neu.survey.answers||[]).length, gap:neu.survey.gapMs}:null };
    })()`);
    ok('问卷卡「重新提问」：原卷留在聊天，新卷按原题题型/选项重发、答案清空等待作答',
      svyReask.n === beforeSvyReask + 1 && svyReask.origType === 'text' &&
      svyReask.neu && svyReask.neu.type === 'choice' &&
      svyReask.neu.opts.join('|') === '甲|乙' && svyReask.neu.status === 'waiting' &&
      svyReask.neu.nAns === 0 && svyReask.neu.gap === 5000, svyReask);

    console.log('\n[4] 提问记录 → 设置：复选框与三格概率');
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:15, sat:5, multi:20, single:25 }); true`);
    await ev(`XZ.permSet('askBack', true); XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhAnsTypesOn')); i++) await sleep(100);
    ok('提问记录设置页有答题换题型的一组控件（含改成评分）',
      (await ev(`!!document.querySelector('#askhAnsTypesOn') && !!document.querySelector('#askhAnsTypeMulti') && !!document.querySelector('#askhAnsTypeSingle') && !!document.querySelector('#askhAnsTypeText') && !!document.querySelector('#askhAnsTypeSat') && !!document.querySelector('#askhTypeSat')`)) === true);
    ok('两处概率回显出厂值（含改成评分 5）',
      (await ev(`document.querySelector('#askhAnsTypeSat').value === '5' && document.querySelector('#askhTypeSat').value === '5'`)) === true);
    await ev(`(function(){ var b=document.querySelector('#askhAnsTypeMulti'); b.value=66; b.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(160);
    ok('改「单选→多选」概率落账', (await ev(`XZ.askAnsTypes().multi`)) === 66, String(await ev(`XZ.askAnsTypes().multi`)));
    await ev(`(function(){ var b=document.querySelector('#askhAnsTypeSat'); b.value=9; b.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(160);
    ok('改「改成评分」概率落账', (await ev(`XZ.askAnsTypes().sat`)) === 9, String(await ev(`XZ.askAnsTypes().sat`)));
    await ev(`(function(){ var b=document.querySelector('#askhTypeSat'); b.value=7; b.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(160);
    ok('改「反问换成评分」概率落账', (await ev(`XZ.askTypes().sat`)) === 7, String(await ev(`XZ.askTypes().sat`)));
    await ev(`document.querySelector('#askhAnsTypesOn').click()`);
    await sleep(160);
    const histOff = await ev(`(function(){ var c=XZ.askAnsTypes(); return { on:c.on, multi:document.querySelector('#askhAnsTypeMulti').disabled,
      text:document.querySelector('#askhAnsTypeText').disabled, single:document.querySelector('#askhAnsTypeSingle').disabled,
      sat:document.querySelector('#askhAnsTypeSat').disabled }; })()`);
    ok('取消勾选＝整项关掉，四格一起灰', histOff.on === false && histOff.multi && histOff.text && histOff.single && histOff.sat, histOff);
    await ev(`document.querySelector('#askhAnsTypesOn').click()`);
    await sleep(160);
    ok('再勾回来恢复', (await ev(`XZ.askAnsTypes().on && !document.querySelector('#askhAnsTypeMulti').disabled && !document.querySelector('#askhAnsTypeSat').disabled`)) === true);
    await ev(`XZ.closeSheet(); true`);

    console.log('\n[5] 回复设置「TA 反问我」：同一组控件');
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on:true, text:15, sat:5, multi:20, single:25 }); XZ.askTypesSet(XZ.contactId(), { on:true, text:20, sat:5, single:25 }); true`);
    await ev(`XZ.openTaPanel()`);
    await sleep(420);
    await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-k').click()`);
    await sleep(180);
    ok('回复设置行摘要写「答题换题型开」',
      /答题换题型开/.test(await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-sum').textContent`)));
    ok('展开有 #stAskAnsTypeOn / Multi / Single / Text / Sat 与 #stAskTypeSat',
      (await ev(`!!document.querySelector('#stAskAnsTypeOn') && !!document.querySelector('#stAskAnsTypeMulti') && !!document.querySelector('#stAskAnsTypeSingle') && !!document.querySelector('#stAskAnsTypeText') && !!document.querySelector('#stAskAnsTypeSat') && !!document.querySelector('#stAskTypeSat')`)) === true);
    await ev(`(function(){ var b=document.querySelector('#stAskAnsTypeSingle'); b.value=77; b.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(160);
    ok('回复设置改「多选→单选」概率落账并回写框', (await ev(`XZ.askAnsTypes().single === 77 && document.querySelector('#stAskAnsTypeSingle').value === '77'`)) === true);
    await ev(`(function(){ var b=document.querySelector('#stAskAnsTypeSat'); b.value=11; b.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(160);
    ok('回复设置改「改成评分」概率落账并回写框', (await ev(`XZ.askAnsTypes().sat === 11 && document.querySelector('#stAskAnsTypeSat').value === '11'`)) === true);
    await ev(`(function(){ var b=document.querySelector('#stAskTypeSat'); b.value=8; b.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await sleep(160);
    ok('回复设置改「反问改成评分」概率落账并回写框', (await ev(`XZ.askTypes().sat === 8 && document.querySelector('#stAskTypeSat').value === '8'`)) === true);
    await ev(`document.querySelector('#stAskAnsTypeOn').click()`);
    await sleep(180);
    ok('回复设置取消勾选＝关，四格概率框一起灰',
      (await ev(`XZ.askAnsTypes().on === false && ['#stAskAnsTypeMulti','#stAskAnsTypeSingle','#stAskAnsTypeText','#stAskAnsTypeSat'].every(function(s){var e=document.querySelector(s);return !!(e&&e.disabled);})`)) === true);
    ok('行摘要不再写「答题换题型开」，改写「答题换题型关」',
      !/答题换题型开/.test(await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-sum').textContent`)) &&
      /答题换题型关/.test(await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-sum').textContent`)));
    await ev(`document.querySelector('#stAskTypeOn').click()`);
    await sleep(180);
    ok('回复设置取消勾选「换题型」＝关，三格概率框一起灰',
      (await ev(`XZ.askTypes().on === false && ['#stAskTypeText','#stAskTypeSat','#stAskTypeSingle'].every(function(s){var e=document.querySelector(s);return !!(e&&e.disabled);})`)) === true);
    ok('行摘要写「换题型关」',
      /换题型关/.test(await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-sum').textContent`)));

    console.log('\n[5b] 老档换题型概率迁移（2026-12-30 调低）');
    await ev(`(async function(){
      var cid=XZ.contactId();
      var S=XZ.data.settings;
      S.byCid=S.byCid||{};
      S.askTypes={on:true,text:20,sat:5,single:25};
      S.askAnsTypes={on:true,text:15,sat:5,multi:20,single:25};
      S.byCid[cid]=S.byCid[cid]||{};
      S.byCid[cid].askTypes={on:true,text:20,sat:5,single:25};
      S.byCid[cid].askAnsTypes={on:true,text:15,sat:5,multi:20,single:25};
      S.byCid.c_keep_custom={askTypes:{on:true,text:20,sat:5,single:7},askAnsTypes:{on:true,text:15,sat:5,multi:5,single:25}};
      try{localStorage.removeItem('xz-ask-type-lower-20261230');}catch(e){}
      await XZ.flushWait();
      return true;
    })()`);
    await nav();
    await sleep(300);
    const mig = await ev(`(function(){
      var S=XZ.data.settings, cid=XZ.contactId(), by=S.byCid||{};
      return { gt:S.askTypes, ga:S.askAnsTypes,
        t:XZ.askTypes(cid), a:XZ.askAnsTypes(cid),
        kt:(by.c_keep_custom||{}).askTypes, ka:(by.c_keep_custom||{}).askAnsTypes };
    })()`);
    ok('老档停在旧出厂整组的一次性挪到 5/1/5、5/1/5/5（root 与 byCid）',
      mig.gt && mig.gt.text === 5 && mig.gt.sat === 1 && mig.gt.single === 5 &&
      mig.ga && mig.ga.text === 5 && mig.ga.sat === 1 && mig.ga.multi === 5 && mig.ga.single === 5 &&
      mig.t.text === 5 && mig.t.sat === 1 && mig.t.single === 5 &&
      mig.a.text === 5 && mig.a.sat === 1 && mig.a.multi === 5 && mig.a.single === 5, mig);
    ok('自己改过其中一格的不碰',
      mig.kt && mig.kt.single === 7 && mig.kt.text === 20 &&
      mig.ka && mig.ka.multi === 5 && mig.ka.single === 25, mig);

    console.log('\n[6] 零异常');
    ok('控制台无异常', exceptions.length === 0, exceptions.slice(0, 5));

  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
