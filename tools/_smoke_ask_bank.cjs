/* ===========================================================
   _smoke_ask_bank.cjs — 提问二期：逐题入册 / 题型库 / 换题型（2026-12-04）
   跑法：node tools/_smoke_ask_bank.cjs（自起随机端口 + 无头 Chrome）

   用户口径：
     · 批量问卷里的问题也按一个一个题目进历史记录，方便触发联系人反问；
       历史里也能看完整问卷，再点「查看全部」。
     · 用户自己设置题型库（和 mochi 一样）；题型库与历史记录里的题都能被随机问回来。
     · 联系人反问时可以按概率换题型：原题改成文字题，或多选收成单选。
     · 全部四型：单选、多选、排序、文字题；TA 可以拿历史题组一份问卷让用户做答，
       问卷题目可从「历史」「题型库」里选。

   守这些：
     A 静态：ask.js 的统一题池 / 题库 / 组卷钩子；survey.js 的 TA 问卷入口；
       core.js 的 askTypes / askSurveyFrom 白名单与 asTick 钩子；CSS v345/v349
     B 历史：问卷组一行 + 逐题子行；「查看全部」在；子行勾选只禁用这一道
     C 题库：增 / 重不增 / 改 / 启停 / 删；题库条目进池；UI 加一道
     D 换题型（单题）：文字 100 → 无选项；多选转单选 100 → 单选；关掉不换
     E TA 问卷：组 2~4 题、作答、交卷、历史标「反问」；问卷内文字题最多一道
     H 排序题：进池 / 单题反问按顺序点 / 改文字 / TA 组卷 / 问卷作答 / 来源筛选
     F 反向：问卷概率 0 不出；TA 问卷等答时不再组第二份
     G 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
/* XZ_SERVE=dist：静态服务改指向构建产物（静态断言仍读源码）。 */
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-bank-' + Date.now());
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
const askSrc = src('js/ask.js');
const surveySrc = src('js/survey.js');
const cxSrc = src('js/view-chuanxun.js');
const coreSrc = src('js/core.js');
const appSrc = src('js/app.js');
const cssSrc = src('css/muse-views.css');

console.log('[A] 静态接线');
ok('统一题池：问卷题/题库条目都编进池', /function itemOfSurveyQ/.test(askSrc) &&
  /function itemOfBank/.test(askSrc) && /function poolItems/.test(askSrc));
ok('题库读写口在', /function askBankOf/.test(askSrc) && /XZ\.askBankAdd\s*=/.test(askSrc) &&
  /XZ\.askBankImport\s*=/.test(askSrc));
ok('题库是共享一本 + 每题带 perms + 旧数据迁移', /function bankEnsureShared/.test(askSrc) &&
  /settings\.askBank/.test(askSrc) && /perms: bankNormPerms/.test(askSrc) &&
  /XZ\.askBankPerm\s*=/.test(askSrc) && /function bankAllowed/.test(askSrc));
ok('换题型与组卷钩子在', /function typeRoll/.test(askSrc) && /function maybeAskSurvey/.test(askSrc) &&
  /function askSurveyNow/.test(askSrc));
ok('survey.js 有 TA 问卷落消息/作答/交卷', /function taSend/.test(surveySrc) &&
  /function answerPick/.test(surveySrc) && /function submit/.test(surveySrc) &&
  /s\.by === 'ta'/.test(surveySrc));
ok('core.js 收了 askTypes 且 asTick 有问卷钩子', /'askTypes'/.test(coreSrc) &&
  /XZ\.askSurveyTick/.test(coreSrc) && /askSurveyPct: 5/.test(coreSrc));
ok('回复设置那一行接了问卷/换题型', /stAskSurveyPct/.test(appSrc) && /stAskTypeOn/.test(appSrc));
ok('CSS v345 有题库/子行/TA 问卷三族', /v345 · 提问二期/.test(cssSrc) &&
  /\.askh-bank-i\{/.test(cssSrc) && /\.svyc-sub\{/.test(cssSrc) && /\.dvhist-sub\{/.test(cssSrc));
ok('排序题全链路接线（反问卡 / 问卷卡 / 来源）', /answerSeqToggle/.test(askSrc) &&
  /data-ask-ord/.test(askSrc) && /answerOrder/.test(surveySrc) &&
  /data-svy-ord/.test(surveySrc) && /askSurveyFrom/.test(coreSrc));
ok('CSS v345 有排序题与问卷来源/题库筛选', /\.askc-seq-hint/.test(cssSrc) &&
  /\.svyc-ordclear/.test(cssSrc) && /\.askh-bank-filter/.test(cssSrc) && /\.askh-back-src/.test(cssSrc));
/* ⚠ 不钉 CSS 段号：muse-views.css 被并行覆盖后恢复时，样式并进了 v364，
   选择器还在就行（钉 v361 会假红）。 */
ok('CSS 有共享题库的权限 chip 与整本开关', 
  /\.askh-bank-perm\{/.test(cssSrc) && /\.askh-bank-perms-c\{/.test(cssSrc) &&
  /\.askh-bank-pc\.on\{/.test(cssSrc) && /\.askh-bank-pall\{/.test(cssSrc) &&
  /data-bankpall/.test(askSrc));
ok('记录分组与两份导出接线（不同 kind、分开的文件名）',
  /xuzika-ask-history/.test(askSrc) && /xuzika-ask-bank/.test(askSrc) &&
  /function histGroupsOf/.test(askSrc) && /XZ\.askHistGroupAdd/.test(askSrc) &&
  /XZ\.askHistExport/.test(askSrc) && /XZ\.askBankExport/.test(askSrc) &&
  /data-histexp/.test(askSrc) && /data-bankexp/.test(askSrc) &&
  /data-histgnew/.test(askSrc) && /data-bankgren/.test(askSrc) && /data-bankgdel/.test(askSrc));
ok('删联系人时记录分组一起摘；CSS v397 有记录分组与小标',
  /if \(XZ\.data\.askHistGroups\) delete XZ\.data\.askHistGroups\[id\]/.test(coreSrc) &&
  /v397 · 提问记录/.test(cssSrc) && /\.dvhist-gtag\{/.test(cssSrc) &&
  /\.askh-hist-gsel\{/.test(cssSrc));
ok('长按「反问 TA」＋发出时回声接线', /askecho/.test(cxSrc) && /echoToTa/.test(askSrc) &&
  /maybeEchoBack/.test(askSrc) && /askEchoPct/.test(coreSrc) && /id="askhEchoPct"/.test(askSrc));
ok('正常回话反问：roundDone 钩子 ＋ askChatPct', /function roundDone\(\)/.test(cxSrc) &&
  /maybeChatBack/.test(cxSrc) && /askChatPct/.test(coreSrc) && /stAskChatPct/.test(appSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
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

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ&&XZ.Survey&&document.body.dataset.view)')) break; await sleep(200); }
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

    const cid = await ev(`XZ.contacts()[0].id`);
    /* 本支按原题型断言反问/问卷；答题时换题型（默认可掷）关掉，专项量具是 _smoke_ans_type。 */
    await ev(`XZ.askAnsTypesSet(${JSON.stringify(cid)}, { on: false }); true`);
    const seed = await ev(`(function(){
      var cid = ${JSON.stringify(cid)};
      var q1 = XZ.push('me', '你最喜欢哪本书？', { kind:'ask', ask:{
        type:'choice', opts:['甲书','乙书','丙书'], status:'answered', pickIdx:1, dueAt:0 } }, cid);
      var s1 = XZ.push('me', '问卷 · 2 题：你睡得好吗？', { kind:'survey', survey:{
        by:'me',
        qs:[
          { type:'choice', text:'你睡得好吗？', opts:['好','一般','不好'], max:3 },
          { type:'text', text:'最近在想什么？', opts:[], max:null }
        ],
        answers:[{idx:0},{text:'在想明天'}], status:'done', noticed:true, gapMs:5000
      } }, cid);
      XZ.touch();
      return { ask:q1.id, svy:s1.id };
    })()`);
    ok('打底：单题 + 2 题问卷都在聊天里', !!(seed.ask && seed.svy), seed);

    console.log('\n[B] 统一题池与历史逐题入册');
    const pool0 = await ev(`(function(){
      var a = XZ.askPoolAll(${JSON.stringify(cid)});
      return { n:a.length, kinds:a.map(function(x){return x.kind}), keys:a.map(function(x){return x.key}) };
    })()`);
    ok('池子＝单题 1 + 问卷题 2', pool0.n === 3 && pool0.kinds.filter(k => k === 'surveyQ').length === 2, pool0);
    ok('问卷题 key 带 mid#qi', pool0.keys.some(k => /^svy:.+#\d+$/.test(k)), pool0.keys);

    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askHistList')); i++) await sleep(100);
    const hist0 = await ev(`(function(){
      var l=document.querySelector('#askHistList');
      var grp=l.querySelector('.svygrp');
      return { grp:!!grp, all:!!l.querySelector('.askh-all'),
        tag:(grp&&grp.querySelector('.dvhist-tag')||{}).textContent,
        count:document.querySelector('#askHistCount').textContent };
    })()`);
    ok('历史里有问卷组 + 「查看全部」', hist0.grp && hist0.all && /问卷/.test(hist0.tag || ''), hist0);
    ok('计数按「题」报（1 + 2）', /共 3 题 · 1 份问卷/.test(hist0.count || ''), hist0.count);

    await ev(`document.querySelector('#askHistList .svygrp .dvhist-row').click(); true`);
    await sleep(200);
    const kids = await ev(`(function(){
      var g=document.querySelector('#askHistList .svygrp');
      return { n:g.querySelectorAll('.dvhist-sub').length,
        tags:Array.prototype.map.call(g.querySelectorAll('.dvhist-sub .dvhist-tag'),function(b){return b.textContent}),
        picks:g.querySelectorAll('.dvhist-sub input[data-back]').length };
    })()`);
    ok('问卷组展开成 2 条逐题子行', kids.n === 2, kids);
    ok('子行标签写「问卷 · 题型」且每题都有可反问勾', kids.tags.join('|').indexOf('问卷 · ') === 0 && kids.picks === 2, kids);

    const mark = await ev(`(function(){
      var cb=document.querySelector('input[data-back="${seed.svy}#0"]');
      var before=XZ.askPool(${JSON.stringify(cid)}).length;
      cb.click();
      var q=XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(m){return m.id==='${seed.svy}'})[0];
      return { before:before, after:XZ.askPool(${JSON.stringify(cid)}).length,
        backOn:q.survey.qs[0].backOn, checked:cb.checked };
    })()`);
    ok('取消子行勾选＝只禁用这一道', mark.after === mark.before - 1 && mark.backOn === false && mark.checked === false, mark);
    await ev(`document.querySelector('input[data-back="${seed.svy}#0"]').click(); true`);
    await ev(`XZ.closeSheet(); true`);

    console.log('\n[C] 题型库：增 / 重不增 / 改 / 启停 / 删 / 进池');
    const bank0 = await ev(`(function(){
      var r1 = XZ.askBankAdd(${JSON.stringify(cid)}, {type:'multi', text:'周末想做什么？', opts:['睡觉','出门','打游戏'], max:2});
      var r2 = XZ.askBankAdd(${JSON.stringify(cid)}, {type:'choice', text:'周末想做什么？', opts:['A','B']});
      var b = XZ.askBank(${JSON.stringify(cid)});
      return { ok:r1.ok, dup:r2.why, n:b.items.length, id:(b.items[0]||{}).id,
        pool:XZ.askPool(${JSON.stringify(cid)}).length,
        poolBank:XZ.askPool(${JSON.stringify(cid)}).filter(function(x){return x.kind==='bank'}).length };
    })()`);
    ok('加一道进题库', bank0.ok === true && bank0.n === 1, bank0);
    ok('同题面重复不再加', bank0.dup === 'dup' && bank0.n === 1, bank0);
    ok('题库条目进统一题池', bank0.pool === 4 && bank0.poolBank === 1, bank0);

    const bank1 = await ev(`(function(){
      var id=${JSON.stringify(bank0.id)};
      var e=XZ.askBankSet(${JSON.stringify(cid)}, id, {text:'周末想去哪？', opts:['近郊','远一点','家里']});
      var off=XZ.askBankMark(${JSON.stringify(cid)}, id, false);
      var nOff=XZ.askPool(${JSON.stringify(cid)}).length;
      var on=XZ.askBankMark(${JSON.stringify(cid)}, id, true);
      var nOn=XZ.askPool(${JSON.stringify(cid)}).length;
      return { text:(e||{}).text, off:off, nOff:nOff, on:on, nOn:nOn };
    })()`);
    ok('改题面/答案生效', bank1.text === '周末想去哪？', bank1);
    ok('题库开关＝进不进池（关少一道、开回来）', bank1.off && bank1.nOff === 3 && bank1.on && bank1.nOn === 4, bank1);

    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhBankBd')); i++) await sleep(100);
    await ev(`document.querySelector('[data-bankopen]').click(); true`);
    await sleep(200);
    const bankUi = await ev(`(function(){
      var sum=document.querySelector('#askhBankSum').textContent;
      var rows=document.querySelectorAll('#askhBankList .askh-bank-i').length;
      document.querySelector('[data-banknew]').click();
      var f=document.querySelector('#askhBankForm');
      var shown=!f.hidden;
      document.querySelector('#askhBankText').value='最近单曲循环哪首？';
      document.querySelector('#askhBankText').dispatchEvent(new Event('input',{bubbles:true}));
      var tb=f.querySelector('[data-btype="text"]'); tb.click();
      document.querySelector('[data-banksave]').click();
      return { sum:sum, rows:rows, shown:shown, after:XZ.askBank(${JSON.stringify(cid)}).items.length,
        lastType:(XZ.askBank(${JSON.stringify(cid)}).items.slice(-1)[0]||{}).type };
    })()`);
    ok('题库块报数并列出条目', /1 道 · 这一位可问 1/.test(bankUi.sum || '') && bankUi.rows === 1, bankUi);
    ok('UI「加一道」能存进文字题', bankUi.shown && bankUi.after === 2 && bankUi.lastType === 'text', bankUi);
    await ev(`XZ.closeSheet(); true`);

    const del = await ev(`(function(){
      var b=XZ.askBank(${JSON.stringify(cid)});
      var id=b.items.slice(-1)[0].id;
      var okDel=XZ.askBankDel(${JSON.stringify(cid)}, id);
      return { ok:okDel, n:XZ.askBank(${JSON.stringify(cid)}).items.length };
    })()`);
    ok('删一道题库题', del.ok === true && del.n === 1, del);

    console.log('\n[D] 换题型（单题反问）');
    const typeText = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askBackMarkAll(cid,false);
      var b=XZ.askBank(cid).items[0];
      XZ.askBankMark(cid,b.id,true);
      XZ.askTypesSet(cid,{on:true,text:100,single:0});
      var r=XZ.askBackTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, type:m&&m.ask.type, changed:m&&m.ask.changed,
        fromType:m&&m.ask.fromType, opts:m&&m.ask.opts };
    })()`);
    ok('文字 100%：反问卡变成文字题、选项撤掉', typeText.ok && typeText.type === 'text' &&
      typeText.changed === 'text' && typeText.fromType === 'multi' && !typeText.opts, typeText);
    await ev(`XZ.Ask.answerText(${JSON.stringify(cid)}, ${JSON.stringify(typeText.id)}, '随便写一句'); true`);

    const typeSat = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askTypesSet(cid,{on:true,text:0,sat:100,single:0});
      var r=XZ.askBackTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, type:m&&m.ask.type, changed:m&&m.ask.changed,
        fromType:m&&m.ask.fromType, opts:m&&m.ask.opts, satMax:m&&m.ask.satMax,
        text:m&&m.ask ? (document.querySelector('.msg[data-mid="'+m.id+'"] .askc')||{}).textContent : '' };
    })()`);
    ok('改成评分 100%：反问卡变成评分题、选项撤掉、满分 10', typeSat.ok && typeSat.type === 'sat' &&
      typeSat.changed === 'sat' && typeSat.fromType === 'multi' && !typeSat.opts && typeSat.satMax === 10, typeSat);
    ok('反问卡写「原题是多选，TA 改成了评分」', /原题是多选，TA 改成了评分/.test(typeSat.text || ''), (typeSat.text || '').slice(0, 160));
    await ev(`XZ.Ask.answer(${JSON.stringify(cid)}, ${JSON.stringify(typeSat.id)}, [0]); true`);

    /* TA 组卷也会按同一条 typeRoll 掷到评分：问卷题落 sat / changed='sat'，
       问卷卡按评分摆 10 格并能作答交卷；作答后清掉待答，别影响后面的反问。 */
    const surveySat = await ev(`(async function(){
      var cid=${JSON.stringify(cid)};
      XZ.askBackMarkAll(cid,true);
      XZ.askTypesSet(cid,{on:true,text:0,sat:100,single:0});
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      var qs=m?m.survey.qs:[];
      var satQ=qs.filter(function(q){return q.type==='sat'&&q.changed==='sat'&&q.fromType&&q.satMax===10;})[0];
      XZ.Ask.dropPending(cid);
      var one=XZ.Survey.taSend(cid,[{type:'sat',text:'换算评分的问卷题',opts:[],max:null,satMax:10,changed:'sat',fromType:'choice'}]);
      await new Promise(function(z){setTimeout(z,260);});
      var el=document.querySelector('.msg[data-mid="'+one.id+'"] .msg-bubble.svyc');
      var cells=el?el.querySelectorAll('.svyc-sat').length:0;
      var txt=el?el.textContent:'';
      var picked=XZ.Survey.answerPick(cid,one.id,0,4);
      var done=XZ.Survey.submit(cid,one.id);
      var got=XZ.chat(cid).msgs.filter(function(x){return x.id===one.id;})[0];
      var ans=got&&got.survey&&got.survey.answers&&got.survey.answers[0];
      /* 恢复本节后续用例的题池：只留题库第一道（多选）开着。 */
      XZ.askBackMarkAll(cid,false);
      var bb=XZ.askBank(cid).items[0];
      if(bb) XZ.askBankMark(cid,bb.id,true);
      return { ok:r.ok, n:qs.length, sats:qs.filter(function(q){return q.type==='sat'&&q.changed==='sat';}).length,
        satQ: satQ?{type:satQ.type,changed:satQ.changed,from:satQ.fromType,satMax:satQ.satMax,opts:satQ.opts}:null,
        cells:cells, hasChg:/原题单选 → 评分/.test(txt), picked:picked, done:done,
        ans:ans&&ans.idx, status:got&&got.survey&&got.survey.status };
    })()`);
    ok('TA 组卷按概率换评分：卷题成为 sat、changed=sat、满分 10、选项清空',
      surveySat.ok && surveySat.sats >= 1 && surveySat.satQ &&
      surveySat.satQ.type === 'sat' && surveySat.satQ.changed === 'sat' &&
      (surveySat.satQ.from === 'multi' || surveySat.satQ.from === 'choice') && surveySat.satQ.satMax === 10 &&
      (!surveySat.satQ.opts || surveySat.satQ.opts.length === 0), surveySat);
    ok('问卷卡：换算后的评分题摆 10 格、写「原题单选 → 评分」，点一格并交卷',
      surveySat.cells === 10 && surveySat.hasChg && surveySat.picked === true &&
      surveySat.ans === 4 && surveySat.done === true && surveySat.status === 'done', surveySat);
    await ev(`XZ.Ask.dropPending(${JSON.stringify(cid)}); true`);

    const typeSingle = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askTypesSet(cid,{on:true,text:0,sat:0,single:100});
      var r=XZ.askBackTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, type:m&&m.ask.type, changed:m&&m.ask.changed,
        fromType:m&&m.ask.fromType, opts:(m&&m.ask.opts||[]).length };
    })()`);
    ok('多选转单选 100%：题型收成单选、选项还在', typeSingle.ok && typeSingle.type === 'choice' &&
      typeSingle.changed === 'single' && typeSingle.fromType === 'multi' && typeSingle.opts === 3, typeSingle);
    await ev(`XZ.Ask.answer(${JSON.stringify(cid)}, ${JSON.stringify(typeSingle.id)}, [0]); true`);

    const typeOff = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var r=XZ.askBackTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, type:m&&m.ask.type, changed:m&&m.ask.changed };
    })()`);
    ok('关掉换题型：原题型原样问回来', typeOff.ok && typeOff.type === 'multi' && !typeOff.changed, typeOff);
    await ev(`XZ.Ask.answer(${JSON.stringify(cid)}, ${JSON.stringify(typeOff.id)}, [0]); true`);

    console.log('\n[E] TA 出问卷：组卷 / 作答 / 交卷 / 历史');
    const ta0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askBackMarkAll(cid,true);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, n:m&&m.survey.qs.length,
        by:m&&m.survey.by, status:m&&m.survey.status,
        nulls:(m&&m.survey.answers||[]).filter(function(a){return a===null}).length,
        text:m&&m.text, card:!!document.querySelector('.msg-bubble.svyc[data-svy-open="'+(m&&m.id)+'"]') };
    })()`);
    ok('试一份问卷：2~4 题、by=ta、answers 全空', ta0.ok && ta0.by === 'ta' &&
      ta0.n >= 2 && ta0.n <= 4 && ta0.status === 'waiting' && ta0.nulls === ta0.n, ta0);
    ok('卡在聊天里，卷头写「反问 · 问卷」', ta0.card &&
      (await ev(`(function(){var c=document.querySelector('.msg-bubble.svyc[data-svy-open="${ta0.id}"]');return c.querySelector('.svyc-t').textContent})()`)) === '反问 · 问卷 · ' + ta0.n + ' 题');
    const svyCardUi = await ev(`(function(){
      var c=document.querySelector('.msg-bubble.svyc[data-svy-open=${JSON.stringify(ta0.id)}]');
      if(!c) return null;
      return { w:Math.round(c.getBoundingClientRect().width),
        inline:c.querySelectorAll('.svyc-qt .svyc-chg').length };
    })()`);
    ok('卷卡撑满可读宽（不再缩成窄条），题头没有「改」丸',
      svyCardUi && svyCardUi.w >= 300 && svyCardUi.inline === 0, svyCardUi);

    const ans0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(ta0.id)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var s=m.survey, out={};
      for(var i=0;i<s.qs.length;i++){
        var q=s.qs[i];
        if(q.type==='text') out[i]=XZ.Survey.answerText(cid,mid,i,'我的答案');
        else out[i]=XZ.Survey.answerPick(cid,mid,i,0);
      }
      var btn=document.querySelector('.msg-bubble.svyc[data-svy-open="'+mid+'"] [data-svy-submit]');
      return { out:out, done:XZ.Survey.countDone(s), total:s.qs.length,
        disabled:btn?btn.disabled:null };
    })()`);
    ok('逐题作答（单选/多选/文字题都落账）', ans0.done === ans0.total, ans0);
    ok('答满后交卷键可用', ans0.disabled === false, ans0);

    const sub0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(ta0.id)};
      var okSub=XZ.Survey.submit(cid,mid);
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var c=document.querySelector('.msg-bubble.svyc[data-svy-open="'+mid+'"]');
      return { ok:okSub, status:m.survey.status, noticed:m.survey.noticed,
        blocks:c?c.querySelectorAll('[data-svy-pick],[data-svy-tog],[data-svy-submit]').length:null,
        again:XZ.Survey.submit(cid,mid) };
    })()`);
    ok('交卷：status=done、只交一次', sub0.ok && sub0.status === 'done' && sub0.noticed && sub0.again === false, sub0);
    ok('交卷后卡上不再有作答按钮', sub0.blocks === 0, sub0);

    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askHistList')); i++) await sleep(100);
    const histTa = await ev(`(function(){
      var l=document.querySelector('#askHistList');
      var groups=l.querySelectorAll('.svygrp');
      for(var i=0;i<groups.length;i++){
        var t=(groups[i].querySelector('.dvhist-tag')||{}).textContent||'';
        if(/^反问 · 问卷/.test(t)){ groups[i].querySelector('.dvhist-row').click(); break; }
      }
      var tags=Array.prototype.map.call(l.querySelectorAll('.svygrp .dvhist-tag'),function(b){return b.textContent});
      var backs=Array.prototype.map.call(l.querySelectorAll('.dvhist-sub .dvhist-tag'),function(b){return b.textContent});
      var picks=l.querySelectorAll('.dvhist-sub input[data-back]').length;
      return { tags:tags, backs:backs, picks:picks };
    })()`);
    ok('TA 问卷在历史里标「反问 · 问卷」', histTa.tags.some(t => /^反问 · 问卷 · \d+ 题$/.test(t)), histTa);
    ok('TA 问卷的子行标「反问 · 题型」且没有可反问勾', histTa.backs.some(t => /^反问 · /.test(t)) && histTa.picks === 0,
      histTa);
    await ev(`XZ.closeSheet(); true`);

    console.log('\n[E2] TA 问卷：真点选项 / 真交卷（捕获段不抢开详情）');
    const ui0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m=XZ.Survey.taSend(cid,[
        {type:'choice',text:'选一个',opts:['A','B','C'],max:3},
        {type:'multi',text:'选几个',opts:['X','Y','Z'],max:2},
        {type:'text',text:'写一句',opts:[],max:null}
      ]);
      XZ.touch();
      return { id:m.id };
    })()`);
    await sleep(250);
    const ui1 = await ev(`(function(){
      var mid=${JSON.stringify(ui0.id)};
      var card=document.querySelector('.msg-bubble.svyc[data-svy-open="'+mid+'"]');
      if(!card) return { card:false };
      card.querySelector('[data-svy-pick="0"][data-i="1"]').click();
      card.querySelector('[data-svy-tog="1"][data-i="0"]').click();
      card.querySelector('[data-svy-tog="1"][data-i="2"]').click();
      var ta=card.querySelector('[data-svy-text="2"]');
      ta.value='嗯，这样';
      ta.dispatchEvent(new Event('input',{bubbles:true}));
      var btn=card.querySelector('[data-svy-submit]');
      var m=XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(x){return x.id===mid})[0];
      var ta2=card.querySelector('[data-svy-text="2"]');
      var picked=card.querySelector('.svyc-opt.on');
      return { card:true, a0:m.survey.answers[0], a1:m.survey.answers[1], a2:m.survey.answers[2],
        disabled:btn?btn.disabled:null, ov:document.querySelectorAll('.ov').length,
        taResize:ta2?getComputedStyle(ta2).resize:null,
        pickShadow:picked?getComputedStyle(picked).boxShadow:null };
    })()`);
    ok('卡上真点选项：单选落一个、多选落两个', ui1.card && ui1.a0 && ui1.a0.idx === 1 &&
      ui1.a1 && Array.isArray(ui1.a1.idx) && ui1.a1.idx.length === 2, ui1);
    ok('卡上真写文字题并落账', ui1.a2 && ui1.a2.text === '嗯，这样', ui1);
    ok('答满后交卷键可点（不用重画整卡）', ui1.disabled === false, ui1);
    ok('回答框没有原生 resize 把手、选中项不再黑环', ui1.taResize === 'none' &&
      ui1.pickShadow === 'none', ui1);
    ok('待答时点卡面不弹只读详情层', ui1.ov === 0, ui1);
    const ui2 = await ev(`(function(){
      var mid=${JSON.stringify(ui0.id)};
      var card=document.querySelector('.msg-bubble.svyc[data-svy-open="'+mid+'"]');
      card.querySelector('[data-svy-submit]').click();
      var m=XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(x){return x.id===mid})[0];
      return { status:m.survey.status, btn:!!document.querySelector('.msg-bubble.svyc[data-svy-open="'+mid+'"] [data-svy-submit]') };
    })()`);
    ok('真点「交卷」→ done、按钮退场', ui2.status === 'done' && ui2.btn === false, ui2);

    console.log('\n[E3] 交卷后的触发：问卷先掷、没中再掷单题');
    const trig0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      /* 清掉所有待答 TA 卡，保证从零起 */
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta'&&m.ask.status==='waiting') ||
                 (m.survey&&m.survey.by==='ta'&&m.survey.status==='waiting'));
      });
      XZ.touch();
      XZ.askSurveySet(100,cid);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var mine=XZ.push('me','问卷 · 1 题：交卷触发',{kind:'survey',survey:{
        by:'me', qs:[{type:'choice',text:'交卷触发？',opts:['会','不会'],max:3}],
        answers:[], status:'waiting', gapMs:5000, dueAt:0, noticed:false }},cid);
      XZ.Survey.step(mine,cid);
      var ms=XZ.chat(cid).msgs;
      var taSur=null, taAsk=null;
      for(var i=ms.length-1;i>=0;i--){
        if(!taSur && ms[i].survey && ms[i].survey.by==='ta') taSur=ms[i];
        if(!taAsk && ms[i].ask && ms[i].ask.by==='ta') taAsk=ms[i];
      }
      return { done:!!mine.survey.status==='done', status:mine.survey.status,
        survey:!!taSur, ask:!!taAsk };
    })()`);
    ok('TA 答完我的问卷 → 问卷概率 100 时回一份问卷', trig0.status === 'done' && trig0.survey === true, trig0);

    const trig1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      XZ.askSurveySet(0,cid);
      XZ.askBackSet(100,cid);
      var mine=XZ.push('me','问卷 · 1 题：单题兜底',{kind:'survey',survey:{
        by:'me', qs:[{type:'choice',text:'单题兜底？',opts:['会','不会'],max:3}],
        answers:[], status:'waiting', gapMs:5000, dueAt:0, noticed:false }},cid);
      XZ.Survey.step(mine,cid);
      var ms=XZ.chat(cid).msgs;
      var taSur=null, taAsk=null;
      for(var i=ms.length-1;i>=0;i--){
        if(!taSur && ms[i].survey && ms[i].survey.by==='ta') taSur=ms[i];
        if(!taAsk && ms[i].ask && ms[i].ask.by==='ta') taAsk=ms[i];
      }
      XZ.askSurveySet(10,cid);
      XZ.askBackSet(15,cid);
      return { status:mine.survey.status, survey:!!taSur, ask:!!taAsk };
    })()`);
    ok('问卷概率 0 → 落在单题反问（同一条交卷链）', trig1.status === 'done' && trig1.survey === false && trig1.ask === true, trig1);

    const trig2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      XZ.askSurveySet(100,cid);
      var hit=XZ.askSurveyTick(cid);
      var ms=XZ.chat(cid).msgs, taSur=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey && ms[i].survey.by==='ta'){taSur=ms[i];break;} }
      XZ.askSurveySet(10,cid);
      return { hit:hit, survey:!!taSur };
    })()`);
    ok('asTick 钩子：主动开口那一拍也能掷出问卷', trig2.hit === true && trig2.survey === true, trig2);

    const taText = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      XZ.askTypesSet(cid,{on:true,text:100,single:0});
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      if(!m) return { ok:false };
      var texts=m.survey.qs.filter(function(q){return q.type==='text'}).length;
      var changed=m.survey.qs.filter(function(q){return q.changed==='text'}).length;
      return { ok:r.ok, id:m.id, n:m.survey.qs.length, texts:texts, changed:changed };
    })()`);
    ok('问卷内文字换题型最多一道（不把整卷变输入框）', taText.ok && taText.changed <= 1, taText);
    await sleep(250);
    const chgUi = await ev(`(function(){
      var c=document.querySelector('.msg-bubble.svyc[data-svy-open=${JSON.stringify(taText.id)}]');
      if(!c) return null;
      var line=c.querySelector('.svyc-chgline');
      return { inline:c.querySelectorAll('.svyc-qt .svyc-chg').length,
        line:!!(line && line.querySelector('.svyc-chg')),
        text:line?line.textContent:'' };
    })()`);
    ok('「改」丸在说明行、不挤题面', chgUi && chgUi.inline === 0 && chgUi.line === true &&
      /原题/.test(chgUi.text || '') && /→/.test(chgUi.text || ''), chgUi);
    /* 清掉这份待答 TA 问卷，别影响后面的反向对照 */
    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){ return !(m.survey&&m.survey.by==='ta'&&m.survey.status==='waiting'); });
      XZ.touch(); return true;
    })()`);

    console.log('\n[E4] 答完单题的触发：问卷先掷、没中再单题');
    const trig3 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      XZ.askSurveySet(100,cid);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var m=XZ.push('me','单题触发问卷',{kind:'ask',ask:{
        type:'choice',opts:['A','B'],optImgs:null,imgs:[],pickMax:null,
        status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1
      }},cid);
      XZ.Ask.sweep();
      var ms=XZ.chat(cid).msgs, taSur=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){taSur=ms[i];break;} }
      XZ.askSurveySet(10,cid);
      return { status:m.ask.status, survey:!!taSur };
    })()`);
    ok('TA 答完我的单题 → 问卷概率 100 时回一份问卷', trig3.status === 'answered' && trig3.survey === true, trig3);

    const trig4 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      XZ.askSurveySet(0,cid);
      XZ.askBackSet(100,cid);
      var m=XZ.push('me','单题触发单题',{kind:'ask',ask:{
        type:'choice',opts:['A','B'],optImgs:null,imgs:[],pickMax:null,
        status:'waiting',pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1
      }},cid);
      XZ.Ask.sweep();
      var ms=XZ.chat(cid).msgs, taSur=null, taAsk=null;
      for(var i=ms.length-1;i>=0;i--){
        if(!taSur && ms[i].survey&&ms[i].survey.by==='ta') taSur=ms[i];
        if(!taAsk && ms[i].ask&&ms[i].ask.by==='ta') taAsk=ms[i];
      }
      XZ.askSurveySet(10,cid);
      XZ.askBackSet(15,cid);
      return { status:m.ask.status, survey:!!taSur, ask:!!taAsk };
    })()`);
    ok('问卷概率 0 → 答完单题落单题反问', trig4.status === 'answered' && trig4.survey === false && trig4.ask === true, trig4);

    console.log('\n[H] 排序题：反问 / 问卷 / 题库 / 来源');
    const seqSeed = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      var q = XZ.push('me','排序：周末先做什么？',{kind:'ask',ask:{
        type:'seq', opts:['睡觉','出门','打游戏'], optImgs:null, imgs:[], pickMax:null,
        status:'answered', pickIdx:null, picksIdx:null, order:[2,0,1], parts:null, noAns:false, dueAt:0
      }},cid);
      var s = XZ.push('me','问卷 · 1 题：排序',{kind:'survey',survey:{
        by:'me', qs:[{type:'seq',text:'按喜欢的顺序排',opts:['A','B','C'],max:null}],
        answers:[{order:[1,0,2]}], status:'done', noticed:true, gapMs:5000
      }},cid);
      XZ.touch();
      var b1 = XZ.askBankAdd(cid,{type:'seq',text:'题库排序一',opts:['X','Y','Z']});
      var b2 = XZ.askBankAdd(cid,{type:'seq',text:'题库排序二',opts:['P','Q','R']});
      return { ask:q.id, svy:s.id, b1:b1.item&&b1.item.id, b2:b2.item&&b2.item.id,
        pool:XZ.askPool(cid).length,
        seqs:XZ.askPool(cid).filter(function(x){return x.type==='seq'}).length };
    })()`);
    ok('排序题进统一题池（单题 + 问卷题 + 题库）', seqSeed.pool >= 8 && seqSeed.seqs >= 4, seqSeed);

    const mySeq = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askSurveySet(0,cid); XZ.askBackSet(0,cid);
      XZ.Survey.setDraft({ gap:1, unit:'s', qs:[
        { type:'seq', text:'我出的排序题', opts:['甲','乙','丙'], max:3 }
      ]});
      var okSend=XZ.Survey.send();
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='me'){m=ms[i];break;} }
      if(!m) return { send:okSend };
      XZ.Survey.step(m,cid);
      var ans=m.survey.answers[0];
      return { send:okSend, status:m.survey.status, type:m.survey.qs[0].type,
        order:ans&&ans.order, card:(document.querySelector('.msg[data-mid="'+m.id+'"] .svyc')||{}).textContent||'' };
    })()`);
    ok('我发的问卷也能出排序题、TA 排出完整名次', mySeq.send === true && mySeq.type === 'seq' &&
      mySeq.status === 'done' && Array.isArray(mySeq.order) && mySeq.order.length === 3, mySeq);
    ok('排序题答完卡上写「TA 排的序」', /TA 排的序/.test(mySeq.card || ''), mySeq.card);
    await ev(`(function(){ XZ.askSurveySet(10); XZ.askBackSet(15); return true })()`);

    const seqAskId = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.askBackMarkAll(cid,false);
      XZ.askBackMark(cid, ${JSON.stringify(seqSeed.ask)}, true);
      XZ.askSurveySet(0,cid);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var r=XZ.askBackTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, type:m&&m.ask.type, order:m&&m.ask.order };
    })()`);
    await sleep(300);
    const seqUi0 = await ev(`(function(){
      var mid=${JSON.stringify(seqAskId.id)};
      var c=document.querySelector('.msg[data-mid="'+mid+'"] .msg-bubble.askc');
      return { card:!!c, ords:c?c.querySelectorAll('[data-ask-ord]').length:0,
        done:c?!!c.querySelector('[data-ask-seqdone]'):false,
        disabled:c?c.querySelector('[data-ask-seqdone]').disabled:null,
        hint:c?(c.querySelector('.askc-seq-hint')||{}).textContent:'' };
    })()`);
    ok('排序反问卡：三个选项 + 「排好了」先灰着', seqAskId.ok && seqAskId.type === 'seq' &&
      seqUi0.card && seqUi0.ords === 3 && seqUi0.done && seqUi0.disabled === true &&
      /第 1 名先点/.test(seqUi0.hint || ''), { id:seqAskId, ui:seqUi0 });
    for (const k of [2, 0, 1]) {
      await ev(`(function(){
        var c=document.querySelector('.msg[data-mid="${seqAskId.id}"] .msg-bubble.askc');
        var b=c.querySelector('[data-ask-ord="${k}"]'); if(b)b.click(); return !!b;
      })()`);
      await sleep(120);
    }
    const seqUi1 = await ev(`(function(){
      var mid=${JSON.stringify(seqAskId.id)};
      var c=document.querySelector('.msg[data-mid="'+mid+'"] .msg-bubble.askc');
      var m=XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(x){return x.id===mid})[0];
      return { order:m.ask.order, disabled:c.querySelector('[data-ask-seqdone]').disabled,
        ranks:Array.prototype.map.call(c.querySelectorAll('[data-ask-ord] .askc-no'),function(x){return x.textContent}) };
    })()`);
    ok('按顺序点：第 2、0、1 项依次入列', Array.isArray(seqUi1.order) && seqUi1.order.join(',') === '2,0,1' &&
      seqUi1.disabled === false && seqUi1.ranks.join(',') === '2,3,1', seqUi1);
    await ev(`document.querySelector('.msg[data-mid="${seqAskId.id}"] [data-ask-seqdone]').click(); true`);
    await sleep(250);
    const seqUi2 = await ev(`(function(){
      var mid=${JSON.stringify(seqAskId.id)};
      var m=XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(x){return x.id===mid})[0];
      return { status:m.ask.status, text:XZ.Ask.ansText(m),
        draw:(document.querySelector('.msg[data-mid="'+mid+'"] .askc-draw-lbl')||{}).textContent };
    })()`);
    ok('点「排好了」→ 已答、落款写「你排的序」', seqUi2.status === 'answered' &&
      /你排的序/.test(seqUi2.text || '') && seqUi2.draw === '你排的序', seqUi2);

    const seqText = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.askBackMarkAll(cid,false);
      XZ.askBackMark(cid, ${JSON.stringify(seqSeed.ask)}, true);
      XZ.askTypesSet(cid,{on:true,text:100,single:0});
      var r=XZ.askBackTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, type:m&&m.ask.type, fromType:m&&m.ask.fromType,
        changed:m&&m.ask.changed, opts:m&&m.ask.opts };
    })()`);
    ok('排序题也能按概率改成文字题', seqText.ok && seqText.type === 'text' &&
      seqText.fromType === 'seq' && seqText.changed === 'text' && !seqText.opts, seqText);
    await ev(`XZ.Ask.answerText(${JSON.stringify(cid)}, ${JSON.stringify(seqText.id)}, '排好了'); true`);

    const seqSurvey = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.askBackMarkAll(cid,false);
      XZ.askBackMark(cid, ${JSON.stringify(seqSeed.ask)}, true);
      XZ.askBackMark(cid, ${JSON.stringify(seqSeed.svy)}+'#0', true);
      XZ.askBankMark(cid, ${JSON.stringify(seqSeed.b1)}, true);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      XZ.askSurveyFromSet(cid,{history:true,bank:true});
      XZ.askSurveySet(100,cid);
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, n:m&&m.survey.qs.length,
        types:(m&&m.survey.qs||[]).map(function(q){return q.type}) };
    })()`);
    ok('TA 组卷能组出排序题（全池都是排序时）', seqSurvey.ok && seqSurvey.n >= 2 &&
      seqSurvey.types.every(t => t === 'seq'), seqSurvey);
    const seqSurveyAns = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(seqSurvey.id)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var s=m.survey;
      for(var i=0;i<s.qs.length;i++){
        for(var j=0;j<(s.qs[i].opts||[]).length;j++) XZ.Survey.answerOrder(cid,mid,i,j);
      }
      return { done:XZ.Survey.countDone(s), total:s.qs.length,
        orders:s.answers.map(function(a){return a&&a.order}) };
    })()`);
    ok('排序问卷题逐项点完才算答完', seqSurveyAns.done === seqSurveyAns.total &&
      seqSurveyAns.orders.every(o => Array.isArray(o) && o.length >= 2), seqSurveyAns);
    const seqSurveySub = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(seqSurvey.id)};
      var okSub=XZ.Survey.submit(cid,mid);
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      return { ok:okSub, status:m.survey.status };
    })()`);
    ok('排序问卷能交卷', seqSurveySub.ok === true && seqSurveySub.status === 'done', seqSurveySub);

    const seqTypeSvy = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.askTypesSet(cid,{on:true,text:100,single:0});
      XZ.askSurveySet(100,cid);
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, id:m&&m.id, types:(m&&m.survey.qs||[]).map(function(q){return q.type}),
        changed:(m&&m.survey.qs||[]).filter(function(q){return q.changed==='text'}).length };
    })()`);
    ok('问卷里的排序题也能改成文字题（仍最多一道）', seqTypeSvy.ok && seqTypeSvy.changed === 1 &&
      seqTypeSvy.types.every(t => t === 'text' || t === 'seq'), seqTypeSvy);

    const srcHis = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      XZ.askSurveyFromSet(cid,{history:true,bank:false});
      XZ.askSurveySet(100,cid);
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, srcs:(m&&m.survey.qs||[]).map(function(q){return q.src||''}) };
    })()`);
    ok('问卷题目来源：只选历史时一道题库题都不抽', srcHis.ok && srcHis.srcs.length >= 2 &&
      srcHis.srcs.every(s => s.indexOf('bank:') !== 0), srcHis);

    const srcBank = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      /* 题库里只留两道排序题进池，历史那边全关 */
      XZ.askBackMarkAll(cid,false);
      XZ.askBankMark(cid, ${JSON.stringify(seqSeed.b1)}, true);
      XZ.askBankMark(cid, ${JSON.stringify(seqSeed.b2)}, true);
      XZ.askSurveyFromSet(cid,{history:false,bank:true});
      XZ.askSurveySet(100,cid);
      var r=XZ.askSurveyTry(cid);
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].survey&&ms[i].survey.by==='ta'){m=ms[i];break;} }
      return { ok:r.ok, srcs:(m&&m.survey.qs||[]).map(function(q){return q.src||''}) };
    })()`);
    ok('问卷题目来源：只选题库时全从 bank: 抽', srcBank.ok && srcBank.srcs.length >= 2 &&
      srcBank.srcs.every(s => s.indexOf('bank:') === 0), srcBank);

    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.askSurveyFromSet(cid,{history:true,bank:true});
      XZ.askSurveySet(10,cid);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      XZ.askBankDel(cid, ${JSON.stringify(seqSeed.b1)});
      XZ.askBankDel(cid, ${JSON.stringify(seqSeed.b2)});
      XZ.askBackMarkAll(cid,true);
      XZ.touch();
      return true;
    })()`);

    console.log('\n[I] 长按反问 TA ＋ 发出时回声');
    const echoSeed = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.askEchoSet(100,cid); XZ.askSurveySet(0,cid);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var ta=XZ.push('ta','TA 问你的题',{kind:'ask',ask:{
        type:'multi', opts:['甲','乙','丙'], optImgs:null, imgs:[], pickMax:2,
        status:'waiting', by:'ta', src:'', myText:'', pickIdx:null, picksIdx:null,
        order:null, parts:null, noAns:false, dueAt:0
      }},cid);
      var mine=XZ.push('me','我刚发出的题',{kind:'ask',ask:{
        type:'choice', opts:['A','B'], optImgs:null, imgs:[], pickMax:null,
        status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0
      }},cid);
      XZ.touch();
      return { ta:ta.id, mine:mine.id };
    })()`);
    await sleep(300);
    const lpRect = await ev(`(function(){
      var el=document.querySelector('.msg[data-mid="${echoSeed.ta}"] .msg-bubble');
      if(!el) return null;
      var b=el.getBoundingClientRect();
      return { x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2) };
    })()`);
    if (lpRect) {
      await ev(`(function(){
        var el=document.querySelector('.msg[data-mid="${echoSeed.ta}"] .msg-bubble');
        el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${lpRect.x},clientY:${lpRect.y},button:0,pointerId:7,isPrimary:true}));
        return true;
      })()`);
      await sleep(650);
      await ev(`(function(){
        var el=document.querySelector('.msg[data-mid="${echoSeed.ta}"] .msg-bubble');
        if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${lpRect.x},clientY:${lpRect.y},button:0,pointerId:7,isPrimary:true}));
        return true;
      })()`);
      await sleep(120);
    }
    const menuNow = await ev(`(function(){
      var m=document.querySelector('body > .msg-menu');
      return m ? [].map.call(m.querySelectorAll('.mm-i'),function(b){return b.textContent.trim()}) : null;
    })()`);
    ok('长按 TA 的题卡有「反问 TA」', !!menuNow && menuNow.some(t => /反问 TA/.test(t)), menuNow);
    const clickedEcho = await ev(`(function(){
      var b=document.querySelector('body > .msg-menu [data-mm="askecho"]');
      if(b) b.click();
      return !!b;
    })()`);
    await sleep(250);
    const echoByMenu = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ms=XZ.chat(cid).msgs, out=null;
      for(var i=ms.length-1;i>=0;i--){
        if(ms[i].from==='me' && ms[i].kind==='ask' && ms[i].text==='TA 问你的题'){ out=ms[i]; break; }
      }
      return { found:!!out, type:out&&out.ask.type, opts:(out&&out.ask.opts||[]), status:out&&out.ask.status };
    })()`);
    ok('菜单点「反问 TA」真的发出我的新题卡', clickedEcho && echoByMenu.found &&
      echoByMenu.type === 'multi' && echoByMenu.opts.join(',') === '甲,乙,丙' && echoByMenu.status === 'waiting',
      echoByMenu);

    const echoApi = await ev(`(function(){
      var out=XZ.Ask.echoToTa(${JSON.stringify(echoSeed.ta)});
      return { ok:!!out, from:out&&out.from, type:out&&out.ask.type,
        opts:(out&&out.ask.opts||[]), text:out&&out.text, status:out&&out.ask.status };
    })()`);
    ok('长按「反问 TA」：同一题原样发回给 TA', echoApi.ok && echoApi.from === 'me' &&
      echoApi.type === 'multi' && echoApi.opts.join(',') === '甲,乙,丙' &&
      echoApi.text === 'TA 问你的题' && echoApi.status === 'waiting', echoApi);

    const echoSame = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      var mine=null;
      XZ.chat(cid).msgs.forEach(function(m){ if(m.id===${JSON.stringify(echoSeed.mine)}) mine=m; });
      var orig=Math.random;
      Math.random=function(){ return 0.1; };
      var out=XZ.Ask.maybeEchoBack(cid,mine);
      Math.random=orig;
      return { ok:!!out, text:out&&out.text, type:out&&out.ask.type,
        src:out&&out.ask.src, opts:(out&&out.ask.opts||[]) };
    })()`);
    ok('发出时回声：命中后一半问回刚发的那道', echoSame.ok && echoSame.text === '我刚发出的题' &&
      echoSame.src === echoSeed.mine && echoSame.type === 'choice' &&
      echoSame.opts.join(',') === 'A,B', echoSame);

    const echoRand = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      var mine=null;
      XZ.chat(cid).msgs.forEach(function(m){ if(m.id===${JSON.stringify(echoSeed.mine)}) mine=m; });
      var orig=Math.random;
      Math.random=function(){ return 0.9; };
      var out=XZ.Ask.maybeEchoBack(cid,mine);
      Math.random=orig;
      return { ok:!!out, src:out&&out.ask.src, text:out&&out.text };
    })()`);
    ok('发出时回声：另一半从历史/题库随机抽（不再问回同一道）', echoRand.ok &&
      echoRand.src !== echoSeed.mine, echoRand);

    const echoOff = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask&&m.ask.by==='ta') && !(m.survey&&m.survey.by==='ta');
      });
      XZ.touch();
      XZ.askEchoSet(0,cid);
      var mine=null;
      XZ.chat(cid).msgs.forEach(function(m){ if(m.id===${JSON.stringify(echoSeed.mine)}) mine=m; });
      var out=XZ.Ask.maybeEchoBack(cid,mine);
      XZ.askEchoSet(15,cid);
      return { none:out===null };
    })()`);
    ok('发出时概率 0＝不当场反问', echoOff.none === true, echoOff);

    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhEchoPct')); i++) await sleep(100);
    const echoUi = await ev(`(function(){
      var el=document.querySelector('#askhEchoPct');
      if(!el) return null;
      el.value=35;
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    })()`);
    await sleep(200);
    ok('提问记录页「发出时」概率可写', echoUi === true && (await ev(`XZ.askEchoPct()`)) === 35,
      await ev(`XZ.askEchoPct()`));
    await ev(`(function(){ XZ.askEchoSet(15); XZ.closeSheet(); XZ.touch(); return true })()`);

    console.log('\n[J] 「试一个」被挡：说清是哪一张 ＋ 去聊天里答');
    const pendSvy = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.touch();
      var m=XZ.Survey.taSend(cid,[
        {type:'choice',text:'待答问卷一',opts:['A','B'],max:3},
        {type:'text',text:'待答问卷二',opts:[],max:null}
      ]);
      XZ.touch();
      var r=XZ.askBackTry(cid);
      return { id:m.id, why:r.why, kind:r.pend&&r.pend.kind, n:r.pend&&r.pend.n,
        mid:r.pend&&r.pend.mid };
    })()`);
    ok('有 TA 问卷在等答：试一个返回 pending 并带上问卷信息', pendSvy.why === 'pending' &&
      pendSvy.kind === 'survey' && pendSvy.n === 2 && pendSvy.mid === pendSvy.id, pendSvy);
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhPend')); i++) await sleep(100);
    const pendUi = await ev(`(function(){
      var box=document.querySelector('#askhPend');
      return { hidden:box?box.hidden:null, text:(document.querySelector('#askhPendT')||{}).textContent||'',
        go:!!document.querySelector('[data-gopend]') };
    })()`);
    ok('记录页出现「问卷还在等你答（2 题）· 去聊天里答」', pendUi.hidden === false &&
      /问卷/.test(pendUi.text) && /2 题/.test(pendUi.text) && pendUi.go, pendUi);
    await ev(`XZ.closeSheet(); true`);

    const pendAsk = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      var m=XZ.push('ta','待答单题',{kind:'ask',ask:{
        type:'choice',opts:['A','B'],optImgs:null,imgs:[],pickMax:null,
        status:'waiting',by:'ta',src:'',myText:'',pickIdx:null,picksIdx:null,
        order:null,parts:null,noAns:false,dueAt:0
      }},cid);
      XZ.touch();
      var r=XZ.askBackTry(cid);
      return { id:m.id, why:r.why, kind:r.pend&&r.pend.kind, mid:r.pend&&r.pend.mid };
    })()`);
    ok('有 TA 单题在等答：试一个返回 pending 并带上题卡 id', pendAsk.why === 'pending' &&
      pendAsk.kind === 'ask' && pendAsk.mid === pendAsk.id, pendAsk);
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhPend')); i++) await sleep(100);
    const pendUi2 = await ev(`(function(){
      var box=document.querySelector('#askhPend');
      return { hidden:box?box.hidden:null, text:(document.querySelector('#askhPendT')||{}).textContent||'' };
    })()`);
    ok('单题待答时那行写「一道题还在等你答」', pendUi2.hidden === false && /一道题/.test(pendUi2.text || ''), pendUi2);
    const dropped = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var okDrop=XZ.Ask.dropPending(cid);
      var r=XZ.askBackTry(cid);
      return { ok:okDrop, why:r.why };
    })()`);
    ok('「清掉这张」后试一个不再被挡', dropped.ok === true && dropped.why !== 'pending', dropped);
    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.closeSheet();
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.touch();
      return true;
    })()`);


    console.log('\n[K] 题库分组 / 历史勾选移到题库 / 搜索 / 发到聊天 / 闲聊触发');
    const kg = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.touch();
      var q1=XZ.push('me','批量移动单选',{kind:'ask',ask:{
        type:'choice', opts:['甲','乙'], optImgs:null, imgs:[], pickMax:null,
        status:'answered', pickIdx:0, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0
      }},cid);
      var s1=XZ.push('me','问卷 · 1 题：批量移动问卷',{kind:'survey',survey:{
        by:'me', qs:[{type:'multi',text:'批量移动多选',opts:['A','B','C'],max:2}],
        answers:[{idx:[0]}], status:'done', noticed:true, gapMs:5000
      }},cid);
      XZ.touch();
      var g=XZ.askBankGroupAdd(cid,'美食');
      return { q1:q1.id, s1:s1.id, gid:g.group&&g.group.id, gok:g.ok };
    })()`);
    ok('题库分组：加一个「美食」组', kg.gok === true && !!kg.gid, kg);

    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhPickBar')); i++) await sleep(100);
    const pickOpen = await ev(`(function(){
      var pm=document.querySelector('[data-pickmode]');
      if(pm) pm.click();
      return { mode:!!document.querySelector('.has-bankpick'),
        bar:!!document.querySelector('#askhPickBar:not([hidden])'),
        gopt:Array.prototype.map.call(document.querySelectorAll('#askhPickGroup option'),function(o){return o.textContent}) };
    })()`);
    ok('选择模式打开：每行小方勾 ＋ 选组下拉在', pickOpen.mode === true && pickOpen.bar === true &&
      pickOpen.gopt.indexOf('美食') >= 0, pickOpen);

    const allNone = await ev(`(function(){
      var a=document.querySelector('[data-pickall]'); if(a) a.click();
      var n1=(document.querySelector('#askhPickCnt')||{}).textContent||'';
      var c=document.querySelector('[data-picknone]'); if(c) c.click();
      var n2=(document.querySelector('#askhPickCnt')||{}).textContent||'';
      return { n1:n1, n2:n2, checks:document.querySelectorAll('input[data-bankpick]:checked').length };
    })()`);
    ok('选择模式有「全选 / 清空」', /已选 [1-9]/.test(allNone.n1) && /已选 0/.test(allNone.n2) &&
      allNone.checks === 0, allNone);

    const chatPctUi = await ev(`(function(){
      var el=document.querySelector('#askhChatPct');
      if(!el) return null;
      el.value=35;
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    })()`);
    await sleep(150);
    ok('提问记录页「闲聊时」概率可写', chatPctUi === true && (await ev(`XZ.askChatPct()`)) === 35,
      await ev(`XZ.askChatPct()`));
    await ev(`XZ.askChatSet(8); true`);

    const grpUi = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var bd=document.querySelector('#askhBankBd'); if(!bd) return null;
      bd.hidden=false;
      var n=document.querySelector('[data-bankgnew]'); if(n) n.click();
      var inp=document.querySelector('#askhBankGName'); if(inp) inp.value='旅行';
      var sv=document.querySelector('[data-bankgsave]'); if(sv) sv.click();
      var b=XZ.askBank(cid);
      return { names:b.groups.map(function(g){return g.name}),
        chips:Array.prototype.map.call(document.querySelectorAll('#askhBankGFilter [data-gfilter]'),function(x){return x.textContent}) };
    })()`);
    ok('题库「＋分组」UI 真能加一组', grpUi && grpUi.names.indexOf('旅行') >= 0 &&
      grpUi.chips.indexOf('旅行') >= 0, grpUi);

    const moveRes = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var a=document.querySelector('input[data-bankpick=${JSON.stringify(kg.q1)}]');
      var b=document.querySelector('input[data-bankpick=${JSON.stringify(kg.s1+'#0')}]');
      if(a) a.click();
      if(b) b.click();
      var sel=document.querySelector('#askhPickGroup');
      if(sel) sel.value=${JSON.stringify(kg.gid)};
      var mv=document.querySelector('[data-movepick]');
      if(mv) mv.click();
      var m1=XZ.chat(cid).msgs.filter(function(x){return x.id===${JSON.stringify(kg.q1)}})[0];
      var s1=XZ.chat(cid).msgs.filter(function(x){return x.id===${JSON.stringify(kg.s1)}})[0];
      var q=s1&&s1.survey.qs[0];
      var bank=XZ.askBank(cid);
      var b1=null,b2=null;
      bank.items.forEach(function(it){
        if(!b1 && it.text==='批量移动单选') b1=it;
        if(!b2 && it.text==='批量移动多选') b2=it;
      });
      return { aBadge:!!(a&&a.click), mBankId:m1&&m1.ask.bankId, mBack:m1&&m1.ask.backOn,
        qBankId:q&&q.bankId, qBack:q&&q.backOn,
        b1:b1&&{id:b1.id,gid:b1.gid}, b2:b2&&{id:b2.id,gid:b2.gid},
        poolHas: XZ.askPool(cid).some(function(it){return it.key==='ask:'+${JSON.stringify(kg.q1)} || it.key==='svy:'+${JSON.stringify(kg.s1)}+'#0'}) };
    })()`);
    ok('勾两题移到题库：两条源都写 bankId、关掉可反问', !!moveRes.mBankId && moveRes.mBack === false &&
      !!moveRes.qBankId && moveRes.qBack === false, moveRes);
    ok('题库条目落在「美食」组', moveRes.b1 && moveRes.b1.gid === kg.gid &&
      moveRes.b2 && moveRes.b2.gid === kg.gid, moveRes);
    ok('已进题库的两条不再进反问池', moveRes.poolHas === false, moveRes);

    const bankedUi = await ev(`(function(){
      var l=document.querySelector('#askHistList');
      var grp=l.querySelector('.svygrp [data-exp=${JSON.stringify(kg.s1)}]');
      if(grp) grp.click();
      l=document.querySelector('#askHistList');
      return { badges:l.querySelectorAll('.askh-pick.is-banked').length,
        grpBadge:(l.querySelector('.askh-grp-banked')||{}).textContent||'',
        backChecks:l.querySelectorAll('input[data-back]').length,
        notes:Array.prototype.map.call(l.querySelectorAll('.askh-banked-note'),function(x){return x.textContent}).slice(0,3) };
    })()`);
    ok('历史行显示「已添加题库」且不再摆可反问勾', bankedUi.badges >= 2 &&
      /已进题库/.test(bankedUi.grpBadge || ''), bankedUi);

    const editBank = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var bank=XZ.askBank(cid); var hit=null;
      bank.items.forEach(function(it){ if(!hit && it.text==='批量移动单选') hit=it; });
      var r=hit?XZ.askBankSet(cid,hit.id,{text:'编辑后的题',gid:${JSON.stringify(kg.gid)}}):null;
      var b2=null; XZ.askBank(cid).items.forEach(function(it){ if(!b2 && it.id===(hit&&hit.id)) b2=it; });
      return { ok:!!r, text:b2&&b2.text, gid:b2&&b2.gid, id:hit&&hit.id };
    })()`);
    ok('移到题库后能正常编辑题面/分组', editBank.ok && editBank.text === '编辑后的题' &&
      editBank.gid === kg.gid, editBank);

    /* 搜索从 2026-12-08 起有 140ms 防抖：派发 input 之后要等一拍再读列表。 */
    await ev(`(function(){
      var bd=document.querySelector('#askhBankBd');
      if(bd && bd.hidden) bd.hidden=false;
      var allG=document.querySelector('#askhBankGFilter [data-gfilter="all"]');
      if(allG) allG.click();
      var el=document.querySelector('#askhBankQ');
      if(!el) return null;
      el.value='编辑后'; el.dispatchEvent(new Event('input',{bubbles:true}));
      return 1;
    })()`);
    await sleep(220);
    const bankSearch = await ev(`(function(){
      var rows=document.querySelectorAll('#askhBankList .askh-bank-i');
      return { n:rows.length, text:rows[0]?rows[0].textContent:'' };
    })()`);
    ok('题库搜索能筛出这一道', bankSearch && bankSearch.n === 1 && /编辑后的题/.test(bankSearch.text || ''), bankSearch);

    const bankSent = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var b=document.querySelector('[data-banksend=${JSON.stringify(editBank.id)}]');
      if(b) b.click();
      return !!b;
    })()`);
    await sleep(250);
    const bankSentMsg = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ms=XZ.chat(cid).msgs, out=null;
      for(var i=ms.length-1;i>=0;i--){
        if(ms[i].from==='me' && ms[i].kind==='ask' && ms[i].text==='编辑后的题'){out=ms[i];break;}
      }
      return { ok:!!out, type:out&&out.ask.type, status:out&&out.ask.status };
    })()`);
    ok('题库行尾「发」直接发到聊天问 TA', bankSent && bankSentMsg.ok &&
      bankSentMsg.status === 'waiting', bankSentMsg);

    const chatTrig = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.touch();
      XZ.askChatSet(100,cid);
      XZ.askTypesSet(cid,{on:false,text:0,single:0});
      var orig=Math.random;
      Math.random=function(){ return 0.5; };
      var out=XZ.Ask.maybeChatBack(cid);
      Math.random=orig;
      var ms=XZ.chat(cid).msgs, ta=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].ask&&ms[i].ask.by==='ta'){ta=ms[i];break;} }
      XZ.askChatSet(8,cid);
      return { ok:!!out, ta:!!ta, type:ta&&ta.ask.type };
    })()`);
    ok('正常聊天回话后按「闲聊时」概率反问', chatTrig.ok === true && chatTrig.ta === true, chatTrig);

    const chatIndep = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askChatSet(100,cid);
      XZ.askChatSet(0,'c_other_probe');
      var a=XZ.askChatPct(cid), b=XZ.askChatPct('c_other_probe');
      XZ.askChatSet(8,cid);
      return { a:a, b:b };
    })()`);
    ok('不同联系人的闲聊概率各记各的', chatIndep.a === 100 && chatIndep.b === 0, chatIndep);

    const delBank = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var ok=XZ.askBankDel(cid, ${JSON.stringify(editBank.id)});
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===${JSON.stringify(kg.q1)}})[0];
      var inAll=XZ.askPoolAll(cid).some(function(it){return it.key==='ask:'+${JSON.stringify(kg.q1)}});
      return { ok:ok, bankId:m&&m.ask.bankId, inAll:inAll };
    })()`);
    ok('删掉题库那一份：历史源的 bankId 摘掉、重新进池（待再勾）', delBank.ok === true &&
      delBank.bankId === undefined && delBank.inAll === true, delBank);

    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.touch();
      XZ.closeSheet();
      return true;
    })()`);


    console.log('\n[I] 记录分组与两份导出');
    const hg0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var g1=XZ.askHistGroupAdd(cid,'日常'), g2=XZ.askHistGroupAdd(cid,'夜里');
      XZ.askHistGroupSet(cid, ${JSON.stringify(seed.ask)}, g1.group.id);
      XZ.askHistGroupSet(cid, ${JSON.stringify(seed.svy)}, g2.group.id);
      var dup=XZ.askHistGroupAdd(cid,'日常');
      var m1=(XZ.chat(cid).msgs.filter(function(m){return m.id===${JSON.stringify(seed.ask)}})[0]||{});
      return { n:XZ.askHistGroups(cid).length, g1:g1.group, g2:g2.group, dup:dup.why, m1:m1.hgrp };
    })()`);
    ok('记录分组：建两组、同名不加、两条记录各进一组',
      hg0 && hg0.n === 2 && hg0.dup === 'dup' && hg0.m1 === hg0.g1.id, hg0);

    const hx0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var all=XZ.askHistExport(cid,'all');
      var one=XZ.askHistExport(cid, ${JSON.stringify(hg0.g1.id)});
      var none=XZ.askHistExport(cid,'');
      var bankAll=XZ.askBankExport(cid,'all');
      return { allKind:all.kind, allN:all.records.length, gN:one.records.length,
        gName:one.scope.group, noneKind:none.kind, bankKind:bankAll.kind,
        bankN:bankAll.items.length, apart:all.kind!==bankAll.kind,
        rec:all.records.filter(function(r){return r.id===${JSON.stringify(seed.ask)}})[0] };
    })()`);
    ok('两份 JSON 各是不同 kind（题库 / 记录），按组导出只收那一组',
      hx0 && hx0.allKind === 'xuzika-ask-history' && hx0.bankKind === 'xuzika-ask-bank' &&
      hx0.apart && hx0.allN >= 2 && hx0.gN === 1 && hx0.gName === '日常' &&
      hx0.noneKind === 'xuzika-ask-history', hx0);
    ok('记录导出带题面、答案与分组名',
      hx0 && hx0.rec && hx0.rec.text === '你最喜欢哪本书？' &&
      hx0.rec.group === '日常' && /乙书/.test(hx0.rec.answerText || ''), hx0 && hx0.rec);

    await ev(`XZ.closeSheet(); XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askHistList')); i++) await sleep(100);
    const hui0 = await ev(`(function(){
      var chips=[].slice.call(document.querySelectorAll('#askHistGFilter [data-hfilter]'));
      var tags=document.querySelectorAll('#askHistList .dvhist-gtag').length;
      var target=chips.filter(function(b){return b.textContent==='日常'})[0];
      if(target) target.click();
      return { chips:chips.map(function(b){return b.textContent}), tags:tags,
        rows:document.querySelectorAll('#askHistList .dvhist-item').length,
        renShown:!document.querySelector('[data-histgren]').hidden,
        delShown:!document.querySelector('[data-histgdel]').hidden };
    })()`);
    ok('记录页有分组胶囊；点「日常」只剩那一条，且出现改名/删组',
      hui0 && hui0.chips.length === 4 && hui0.tags >= 2 && hui0.rows === 1 &&
      hui0.renShown && hui0.delShown, hui0);
    const tab0 = await ev(`(function(){
      var root=document.querySelector('.dvhist.askh');
      var bank=document.getElementById('askhBank');
      var list=document.getElementById('askHistList');
      return { tab:root.getAttribute('data-htab'),
        bankHidden:getComputedStyle(bank).display==='none',
        listShown:getComputedStyle(list).display!=='none',
        tabs:document.querySelectorAll('#askhHistTabs [data-htab]').length,
        on:(document.querySelector('#askhHistTabs [data-htab].on')||{}).getAttribute&&
           document.querySelector('#askhHistTabs [data-htab].on').getAttribute('data-htab') };
    })()`);
    ok('顶部三 tag：默认落在「记录」，题库与设置在藏',
      tab0 && tab0.tab === 'log' && tab0.tabs === 3 && tab0.bankHidden && tab0.listShown &&
      tab0.on === 'log', tab0);

    const tab1 = await ev(`(function(){
      document.querySelector('#askhHistTabs [data-htab="bank"]').click();
      var root=document.querySelector('.dvhist.askh');
      return { tab:root.getAttribute('data-htab'),
        bankShown:getComputedStyle(document.getElementById('askhBank')).display!=='none',
        listHidden:getComputedStyle(document.getElementById('askHistList')).display==='none',
        bdOpen:!document.getElementById('askhBankBd').hidden,
        bankChrome:getComputedStyle(document.getElementById('askhBank').closest('.askh-back')).borderTopWidth };
    })()`);
    ok('点「题库」：题库摊开、记录与设置收起、外圈设置卡不再画边框',
      tab1 && tab1.tab === 'bank' && tab1.bankShown && tab1.listHidden && tab1.bdOpen &&
      tab1.bankChrome === '0px', tab1);
    const tab2 = await ev(`(function(){
      document.querySelector('#askhHistTabs [data-htab="cfg"]').click();
      var root=document.querySelector('.dvhist.askh');
      var back=document.getElementById('askhBack');
      return { tab:root.getAttribute('data-htab'),
        bankHidden:getComputedStyle(document.getElementById('askhBank')).display==='none',
        listHidden:getComputedStyle(document.getElementById('askHistList')).display==='none',
        backShown:!!back && getComputedStyle(back.closest('.askh-back')).display!=='none',
        border:getComputedStyle(back.closest('.askh-back')).borderTopWidth };
    })()`);
    ok('点「设置」：只剩设置卡（恢复边框），题库与记录都收起',
      tab2 && tab2.tab === 'cfg' && tab2.bankHidden && tab2.listHidden && tab2.backShown &&
      tab2.border !== '0px', tab2);
    const tabOff = await ev(`(function(){
      var sw=document.getElementById('askhBack');
      sw.checked=false; sw.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#askhHistTabs [data-htab="bank"]').click();
      var bank=document.getElementById('askhBank');
      var bankOk=getComputedStyle(bank).display!=='none' && bank.getBoundingClientRect().height>0;
      document.querySelector('#askhHistTabs [data-htab="log"]').click();
      var more=document.querySelector('[data-histmore]');
      if(more) more.click();
      var bulk=document.getElementById('askHistBulk');
      var bulkOk=!!bulk && !bulk.hidden && getComputedStyle(bulk).display!=='none';
      sw.checked=true; sw.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#askhHistTabs [data-htab="log"]').click();
      return { bankOk:bankOk, bulkOk:bulkOk };
    })()`);
    ok('关掉「TA 反问我」后切题库/记录：题库与批量动作不跟着消失',
      tabOff && tabOff.bankOk && tabOff.bulkOk, tabOff);

    if (process.env.XZ_SHOT) {
      /* 公告卡会盖住半屏（0.7s 后补挂上来），拍之前先扫掉；
         再把「⋯」收回去，拍默认状态（批量动作不该常驻）。 */
      await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);
      await ev(`(function(){var b=document.getElementById('askHistBulk'); if(b) b.hidden=true;
        var m=document.querySelector('[data-histmore]'); if(m){m.classList.remove('on');m.setAttribute('aria-expanded','false');}
        return true;})()`);
      for (const [tab, name] of [['log','log'],['bank','bank'],['cfg','cfg']]) {
        await ev(`(function(){var b=document.querySelector('#askhHistTabs [data-htab="${tab}"]'); if(b) b.click(); return true;})()`);
        await sleep(320);
        if (name === 'log') {
          /* 顺带拍一张灰底回执条（2026-12-07 用户：提示不该是黑的）。 */
          await ev(`XZ.toast('已加分组「旅行」'); true`);
          await sleep(140);
        }
        try {
          const r = await send('Page.captureScreenshot', { format: 'png' });
          const out = path.join(ROOT, '_shots', 'probe', 'ask_hist_' + name + '_393.png');
          fs.mkdirSync(path.dirname(out), { recursive: true });
          fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
          console.log('  · 截图：' + path.relative(ROOT, out));
        } catch (e) {}
      }
    }
    await ev(`(function(){document.querySelector('#askhHistTabs [data-htab="log"]').click(); return true;})()`);
    await sleep(150);


    await ev(`(function(){var r=document.querySelector('#askHistList .dvhist-row'); if(r) r.click(); return true;})()`);
    await sleep(200);
    const hui1 = await ev(`(function(){
      var sel=document.querySelector('#askHistList select[data-hgrp]');
      return { has:!!sel, val:sel&&sel.value, v1:${JSON.stringify(hg0.g1.id)},
        opts:sel?sel.options.length:0 };
    })()`);
    ok('摊开一条记录：分组下拉带当前组', hui1 && hui1.has && hui1.val === hui1.v1, hui1);

    const hui2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var sel=document.querySelector('#askHistList select[data-hgrp]');
      sel.value=${JSON.stringify(hg0.g2.id)};
      sel.dispatchEvent(new Event('change',{bubbles:true}));
      var m=(XZ.chat(cid).msgs.filter(function(x){return x.id===${JSON.stringify(seed.ask)}})[0]||{});
      return { hgrp:m.hgrp, rows:document.querySelectorAll('#askHistList .dvhist-item').length };
    })()`);
    ok('下拉换组：落账到消息，当前「日常」筛里当场少一条',
      hui2 && hui2.hgrp === hg0.g2.id && hui2.rows === 0, hui2);

    const hui3 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var chips=[].slice.call(document.querySelectorAll('#askHistGFilter [data-hfilter]'));
      var t=chips.filter(function(b){return b.textContent==='夜里'})[0];
      if(!t) return null;
      t.click();
      document.querySelector('[data-histgren]').click();
      var inp=document.getElementById('askHistGName');
      inp.value='深夜';
      document.querySelector('[data-histgsave]').click();
      return { names:XZ.askHistGroups(cid).map(function(g){return g.name}),
        chips:[].slice.call(document.querySelectorAll('#askHistGFilter [data-hfilter]')).map(function(b){return b.textContent}) };
    })()`);
    ok('改名：分组名从「夜里」改成「深夜」，胶囊跟着换',
      hui3 && hui3.names.indexOf('深夜') >= 0 && hui3.names.indexOf('夜里') < 0 &&
      hui3.chips.indexOf('深夜') >= 0, hui3);

    const hui4 = await ev(`(function(){
      var chips=[].slice.call(document.querySelectorAll('#askHistGFilter [data-hfilter]'));
      var t=chips.filter(function(b){return b.textContent==='深夜'})[0];
      if(t) t.click();
      document.querySelector('[data-histgdel]').click();
      return { hasConfirm:!!document.querySelector('.confirm') };
    })()`);
    await sleep(150);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); return true;})()`);
    await sleep(200);
    const hui4b = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m=(XZ.chat(cid).msgs.filter(function(x){return x.id===${JSON.stringify(seed.ask)}})[0]||{});
      return { names:XZ.askHistGroups(cid).map(function(g){return g.name}),
        hgrp:m.hgrp, filterOn:(document.querySelector('#askHistGFilter [data-hfilter].on')||{}).textContent };
    })()`);
    ok('删组：组消失、记录回到未分组、筛选回到全部',
      hui4 && hui4.hasConfirm && hui4b && hui4b.names.length === 1 &&
      hui4b.names.indexOf('深夜') < 0 && !hui4b.hgrp && hui4b.filterOn === '全部', hui4b);

    const exp = await ev(`(function(){
      window.__dl=[]; window.__realDownload=XZ.download;
      XZ.download=function(name,text,mime){ window.__dl.push({name:name,text:text,mime:mime}); return true; };
      document.querySelector('[data-histexp]').click();
      var h=window.__dl[0]||{};
      var hj=null; try{ hj=JSON.parse(h.text); }catch(e){}
      var bdEl=document.getElementById('askhBankBd');
      if(bdEl && bdEl.hidden){ var hb=document.querySelector('[data-bankopen]'); if(hb) hb.click(); }
      document.querySelector('[data-bankexp]').click();
      var b=window.__dl[1]||{};
      var bj=null; try{ bj=JSON.parse(b.text); }catch(e){}
      return { histName:h.name, histKind:hj&&hj.kind, histN:hj&&hj.count,
        bankName:b.name, bankKind:bj&&bj.kind, bankN:bj&&bj.count,
        twoFiles:!!(h.name&&b.name&&h.name!==b.name) };
    })()`);
    ok('两枚导出按钮各出一份文件：记录 xuzika-ask-history / 题库 xuzika-ask-bank',
      exp && exp.histKind === 'xuzika-ask-history' && exp.bankKind === 'xuzika-ask-bank' &&
      exp.twoFiles && /提问记录/.test(exp.histName || '') && /题库/.test(exp.bankName || '') &&
      typeof exp.histN === 'number' && typeof exp.bankN === 'number', exp);
    await ev(`XZ.download = window.__realDownload || XZ.download; XZ.closeSheet(); true`);

    console.log('\n[F] 反向对照');
    const rev0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askSurveySet(0,cid);
      var a=XZ.Ask.maybeAskSurvey(cid,'test');
      XZ.askSurveySet(10,cid);
      XZ.Survey.taSend(cid,[{type:'choice',text:'先挂一张等你答',opts:['A','B'],max:3}]);
      var b=XZ.askSurveyTry(cid);
      return { zero:a===null, why:b.why };
    })()`);
    ok('问卷概率 0＝不出', rev0.zero === true, rev0);
    ok('已有 TA 问卷在等答＝不再组第二份', rev0.why === 'pending', rev0);

    const rev1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){ return !(m.survey&&m.survey.by==='ta'&&m.survey.status==='waiting'); });
      XZ.touch();
      return XZ.askPoolAll(cid).filter(function(x){ return x.kind==='surveyQ' && x.mid; }).every(function(x){
        var m=XZ.chat(cid).msgs.filter(function(y){return y.id===x.mid})[0];
        return !(m&&m.survey&&m.survey.by==='ta');
      });
    })()`);
    ok('TA 问卷的题不会回流进题池', rev1 === true, rev1);

    const persist = await ev(`(function(){
      XZ.askTypesSet(${JSON.stringify(cid)},{on:true,text:20,single:25});
      XZ.save();
      var b=XZ.askBank(${JSON.stringify(cid)});
      return { n:b.items.length, text:(b.items[0]||{}).text, types:XZ.askTypes(${JSON.stringify(cid)}) };
    })()`);
    ok('题库与换题型参数落盘可读', persist.n >= 1 && persist.text === '周末想去哪？' &&
      persist.types.on === true && persist.types.text === 20 && persist.types.single === 25, persist);

    console.log('\n[L] 共享题库 + 每人权限');
    const shared0 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var b=XZ.addContact({name:'乙'});
      XZ.touch();
      var bank=XZ.askBank(cid); var item=null;
      bank.items.forEach(function(it){ if(!item && it.text==='周末想去哪？') item=it; });
      return { bid:b.id, n:bank.items.length, id:item&&item.id,
        seenByB:XZ.askBank(b.id).items.length,
        canA:XZ.askBankCan(cid,item?item.id:''), canB:XZ.askBankCan(b.id,item?item.id:''),
        poolA:XZ.askPool(cid).filter(function(x){return x.kind==='bank'}).length,
        poolB:XZ.askPool(b.id).filter(function(x){return x.kind==='bank'}).length,
        rows:bank.items.filter(function(it){return it.perms&&Object.keys(it.perms).length}).length };
    })()`);
    ok('共享：两位看到同一本题库', shared0.n >= 1 && shared0.seenByB === shared0.n, shared0);
    ok('权限：甲可问、乙默认不可问（池里没有这道）', shared0.canA === true && shared0.canB === false &&
      shared0.poolA >= 1 && shared0.poolB === 0, shared0);

    const perm1 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, bid=${JSON.stringify(shared0.bid)}, id=${JSON.stringify(shared0.id)};
      var before=XZ.askPool(bid).filter(function(x){return x.kind==='bank'}).length;
      var ok=XZ.askBankPerm(bid,id,true);
      var poolB=XZ.askPool(bid).filter(function(x){return x.kind==='bank'}).length;
      var canA=XZ.askBankCan(cid,id), canB=XZ.askBankCan(bid,id);
      return { ok:ok, before:before, poolB:poolB, canA:canA, canB:canB };
    })()`);
    ok('给乙授权：只有乙的池多这一道，甲不受影响', perm1.ok === true && perm1.before === 0 &&
      perm1.poolB === 1 && perm1.canA === true && perm1.canB === true, perm1);

    const perm0 = await ev(`(function(){
      var bid=${JSON.stringify(shared0.bid)}, id=${JSON.stringify(shared0.id)};
      var ok=XZ.askBankPerm(bid,id,false);
      return { ok:ok, canB:XZ.askBankCan(bid,id),
        poolB:XZ.askPool(bid).filter(function(x){return x.kind==='bank'}).length };
    })()`);
    ok('收回乙的权限：池里当场少一道', perm0.ok === true && perm0.canB === false && perm0.poolB === 0, perm0);

    /* 用户口径：「在哪个会话点击【提问】问的问题，就是哪个联系人的权限」。
       题库行尾「发」到乙的聊天＝默认给乙授权（之后权限仍可自由改）。 */
    const defGrant = await ev(`(function(){
      var bid=${JSON.stringify(shared0.bid)}, id=${JSON.stringify(shared0.id)};
      XZ.askEchoSet(0,bid);
      var res=XZ.Ask.bankSend(bid,id);
      var can=XZ.askBankCan(bid,id);
      var m=res&&res.m;
      if(m) XZ.chat(bid).msgs = XZ.chat(bid).msgs.filter(function(x){ return x.id!==m.id; });
      XZ.touch();
      XZ.askEchoSet(15,bid);
      return { sent:!!m, can:can, after:XZ.askBankCan(bid,id) };
    })()`);
    ok('在乙的会话里发题＝默认给乙这项权限（落盘）', defGrant.sent === true &&
      defGrant.can === true && defGrant.after === true, defGrant);

    const dupGrant = await ev(`(function(){
      var bid=${JSON.stringify(shared0.bid)}, id=${JSON.stringify(shared0.id)};
      XZ.askBankPerm(bid,id,false);
      var before=XZ.askBank(bid).items.length;
      var r=XZ.askBankAdd(bid,{type:'choice',text:'周末想去哪？',opts:['近郊','远一点']});
      var after=XZ.askBank(bid).items.length;
      var can=XZ.askBankCan(bid,id);
      XZ.askBankPerm(bid,id,false);
      return { why:r.why, before:before, after:after, can:can };
    })()`);
    ok('同题面从另一位再收一次：不新建，只把权限并进来', dupGrant.why === 'dup' &&
      dupGrant.before === dupGrant.after && dupGrant.can === true, dupGrant);

    /* UI：行上的「可问/不可问」与编辑器里的联系人 chip。 */
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhBankBd')); i++) await sleep(100);
    await ev(`(function(){var b=document.querySelector('[data-bankopen]');if(b&&document.querySelector('#askhBankBd').hidden)b.click();return true})()`);
    await sleep(200);
    const permUi = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, id=${JSON.stringify(shared0.id)};
      var chip=document.querySelector('[data-bankperm="'+id+'"]');
      if(!chip) return null;
      var before=XZ.askBankCan(cid,id);
      chip.click();
      var after=XZ.askBankCan(cid,id);
      var label=document.querySelector('[data-bankperm="'+id+'"]').textContent;
      document.querySelector('[data-bankperm="'+id+'"]').click();
      return { before:before, after:after, label:label, back:XZ.askBankCan(cid,id),
        sum:(document.querySelector('#askhBankSum')||{}).textContent||'',
        tip:(document.querySelector('#askhBankTip')||{}).textContent||'' };
    })()`);
    ok('题库行「可问/不可问」点一下真切换当前这位', permUi && permUi.before === true &&
      permUi.after === false && /不可问/.test(permUi.label || '') && permUi.back === true, permUi);
    ok('题库报数/说明写明「这一位可问」与共享', /这一位可问/.test(permUi.sum || '') &&
      /共享题库/.test(permUi.tip || ''), permUi);

    const permForm = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, bid=${JSON.stringify(shared0.bid)}, id=${JSON.stringify(shared0.id)};
      document.querySelector('[data-bankedit="'+id+'"]').click();
      var chips=document.querySelectorAll('#askhBankPerms [data-bankpermc]');
      var n=chips.length;
      var bOn=!!document.querySelector('[data-bankpermc="'+bid+'"]');
      var aOn=/ on/.test((document.querySelector('[data-bankpermc="'+cid+'"]')||{}).className||'');
      if(bOn) document.querySelector('[data-bankpermc="'+bid+'"]').click();
      document.querySelector('[data-banksave]').click();
      var canB=XZ.askBankCan(bid,id);
      XZ.askBankPerm(bid,id,false);
      return { n:n, bOn:bOn, aOn:aOn, canB:canB, contacts:XZ.contacts().length };
    })()`);
    ok('编辑器给全部联系人摆权限 chip，能勾给第二位并落账', permForm &&
      permForm.n === permForm.contacts && permForm.bOn === true && permForm.aOn === true &&
      permForm.canB === true, permForm);

    const permAll = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var bank=XZ.askBank(cid), n=bank.items.length;
      var all=document.querySelector('[data-bankpall]');
      if(all) all.click();
      var onN=XZ.askBank(cid).items.filter(function(it){return XZ.askBankCan(cid,it.id)}).length;
      var none=document.querySelector('[data-bankpnone]');
      if(none) none.click();
      var offN=XZ.askBank(cid).items.filter(function(it){return XZ.askBankCan(cid,it.id)}).length;
      var back=document.querySelector('[data-bankpall]');
      if(back) back.click();
      var backN=XZ.askBank(cid).items.filter(function(it){return XZ.askBankCan(cid,it.id)}).length;
      return { n:n, onN:onN, offN:offN, backN:backN };
    })()`);
    ok('整本「这一位全可问 / 全不问」一键切换', permAll && permAll.onN === permAll.n &&
      permAll.offN === 0 && permAll.backN === permAll.n, permAll);
    await ev(`XZ.closeSheet(); true`);

    /* 旧存档迁移：每位一本 byCid[cid].askBank → 共享一本 + perms。 */
    const migrate = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, bid=${JSON.stringify(shared0.bid)};
      var base=XZ.data.settings;
      var keep=JSON.parse(JSON.stringify(base.askBank));
      delete base.askBank;
      base.byCid[cid]=base.byCid[cid]||{};
      base.byCid[cid].askBank={v:1,groups:[{id:'qgA',name:'旧组',at:1}],items:[
        {id:'qbOldA',type:'choice',text:'旧题甲',opts:['A','B'],on:true,gid:'qgA'}]};
      base.byCid[bid]=base.byCid[bid]||{};
      base.byCid[bid].askBank={v:1,groups:[{id:'qgB',name:'旧组',at:2}],items:[
        {id:'qbOldB1',type:'choice',text:'旧题甲',opts:['A','B'],on:true,gid:'qgB'},
        {id:'qbOldB2',type:'text',text:'旧题乙',on:true}]};
      var m=XZ.askBank(cid);
      var by={}; m.items.forEach(function(it){ by[it.text]=it; });
      var one=by['旧题甲'], two=by['旧题乙'];
      var out={ v:m.v, n:m.items.length, groups:m.groups.map(function(g){return g.name}),
        sameGroup:!!(one&&two&&m.groups[0]&&one.gid===m.groups[0].id),
        permA:!!(one&&one.perms[cid]), permB:!!(one&&one.perms[bid]),
        permA2:!!(two&&two.perms[cid]), permB2:!!(two&&two.perms[bid]),
        oldA:!!base.byCid[cid].askBank, oldB:!!base.byCid[bid].askBank,
        v2:base.askBank.v };
      base.askBank=keep; XZ.touch();
      return out;
    })()`);
    ok('迁移：两位旧库并成一本，同名组合并、同题只留一条', migrate && migrate.v === 2 &&
      migrate.n === 2 && migrate.groups.length === 1 && migrate.sameGroup === true &&
      migrate.oldA === false && migrate.oldB === false && migrate.v2 === 2, migrate);
    ok('迁移后每道题的 perms 各归各位', migrate && migrate.permA === true && migrate.permB === true &&
      migrate.permA2 === false && migrate.permB2 === true, migrate);

    console.log('\n[L] 顶部 tag 记住上次停在哪一块');
    await ev(`(function(){try{localStorage.removeItem('xuzika-ask-hist-view')}catch(e){} XZ.closeSheet(); return true;})()`);
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhHistTabs')); i++) await sleep(100);
    const tabMem0 = await ev(`(function(){var r=document.querySelector('.dvhist.askh');
      return {tab:r&&r.getAttribute('data-htab')};})()`);
    ok('没有存档时仍默认落在「记录」', tabMem0 && tabMem0.tab === 'log', tabMem0);

    const tabA11y = await ev(`(function(){
      var bs=[].slice.call(document.querySelectorAll('#askhHistTabs [data-htab]'));
      var log=document.getElementById('askHistList');
      return { roles:bs.map(function(b){return b.getAttribute('role')}),
        controls:bs.map(function(b){return b.getAttribute('aria-controls')}),
        ti:bs.map(function(b){return b.getAttribute('tabindex')}),
        panelRole:log.getAttribute('role'), panelBy:log.getAttribute('aria-labelledby') };
    })()`);
    ok('三 tag 是 tab 语义、各有 aria-controls、当前那枚 tabindex 0',
      tabA11y && tabA11y.roles.join() === 'tab,tab,tab' &&
      tabA11y.controls.join() === 'askHistList,askhBank,askhBackCtl' &&
      tabA11y.ti[0] === '0' && tabA11y.ti[1] === '-1' && tabA11y.ti[2] === '-1' &&
      tabA11y.panelRole === 'tabpanel' && tabA11y.panelBy === 'askhTabLog', tabA11y);

    const tabKey = await ev(`(function(){
      var b=document.querySelector('#askhHistTabs [data-htab="log"]'); b.focus();
      b.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
      var root=document.querySelector('.dvhist.askh');
      var on=document.querySelector('#askhHistTabs [data-htab].on');
      return {tab:root.getAttribute('data-htab'), on:on&&on.getAttribute('data-htab'),
        focus:document.activeElement&&document.activeElement.getAttribute('data-htab')};
    })()`);
    ok('→ 键把选择挪到下一块（焦点跟过去）', tabKey && tabKey.tab === 'bank' &&
      tabKey.on === 'bank' && tabKey.focus === 'bank', tabKey);

    await ev(`document.querySelector('#askhHistTabs [data-htab="cfg"]').click(); true`);
    await sleep(120);
    const tabMem1 = await ev(`(function(){try{return JSON.parse(localStorage.getItem('xuzika-ask-hist-view')||'null')}catch(e){return null}})()`);
    ok('点「设置」后把这一块记在本机', tabMem1 && tabMem1.tab === 'cfg', tabMem1);

    await ev(`XZ.closeSheet(); XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhHistTabs')); i++) await sleep(100);
    const tabMem2 = await ev(`(function(){var r=document.querySelector('.dvhist.askh');
      return {tab:r&&r.getAttribute('data-htab')};})()`);
    ok('再打开直接回到「设置」', tabMem2 && tabMem2.tab === 'cfg', tabMem2);

    await ev(`XZ.closeSheet(); XZ.Ask.history({bank:true}); true`);
    for (let i = 0; i < 30 && !(await has('#askhHistTabs')); i++) await sleep(100);
    const tabMem3 = await ev(`(function(){var r=document.querySelector('.dvhist.askh');
      var stored=null; try{stored=JSON.parse(localStorage.getItem('xuzika-ask-hist-view')||'null')}catch(e){}
      return {tab:r&&r.getAttribute('data-htab'), stored:stored};})()`);
    ok('AI 出题带 {bank:true} 照旧直达题库，且不改存档', tabMem3 && tabMem3.tab === 'bank' &&
      tabMem3.stored && tabMem3.stored.tab === 'cfg', tabMem3);
    await ev(`(function(){try{localStorage.removeItem('xuzika-ask-hist-view')}catch(e){} XZ.closeSheet(); return true;})()`);

    /* ===================== [N] 分组小标 / 题库批量 / 记录归组 / 只读答案 ===================== */
    console.log('\n[N] 分组小标 / 题库批量 / 记录批量归组 / 只读答案');
    const bulkSeed = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var g=XZ.askBankGroupAdd(cid,'批量组');
      var a=XZ.askBankAdd(cid,{type:'choice',text:'批量甲',opts:['甲一','甲二'],max:1,gid:g.group&&g.group.id});
      var b=XZ.askBankAdd(cid,{type:'multi',text:'批量乙',opts:['乙一','乙二','乙三'],max:2,gid:g.group&&g.group.id});
      var c2=XZ.askBankAdd(cid,{type:'text',text:'批量丙',opts:[],max:0});
      XZ.touch();
      return { gid:g.group&&g.group.id, a:a.item&&a.item.id, b:b.item&&b.item.id, c:c2.item&&c2.item.id };
    })()`);
    ok('批量用的三道题与一个分组就位', !!(bulkSeed.gid && bulkSeed.a && bulkSeed.b && bulkSeed.c), bulkSeed);

    await ev(`XZ.Ask.history({bank:true}); true`);
    for (let i = 0; i < 30 && !(await has('#askhBankList')); i++) await sleep(100);
    await sleep(250);

    const bulkFrow = await ev(`(function(){
      var k=document.querySelector('.askh-frow-k');
      return { t:k&&k.textContent, inFrow:!!document.querySelector('.askh-frow .askh-bank-gfilter') };
    })()`);
    ok('题库分组那排有「分组」小标', bulkFrow.t === '分组' && bulkFrow.inFrow, bulkFrow);

    const bulkOpts = await ev(`(function(){
      var q=document.querySelector('[data-bankopenq="${bulkSeed.a}"]');
      if(!q) return { ok:false };
      q.click();
      var box=document.querySelector('.askh-bank-opts');
      return { ok:!!box, n:box?box.querySelectorAll('.askh-bank-opt').length:0,
        txt:box?box.textContent:'', exp:q.getAttribute('aria-expanded') };
    })()`);
    ok('点题面摊开只读答案（甲一/甲二 两行）', bulkOpts.ok && bulkOpts.n === 2 &&
      /甲一/.test(bulkOpts.txt || ''), bulkOpts);

    const bulkPickOn = await ev(`(function(){
      var more=document.querySelector('[data-bankmore]'); if(more) more.click();
      var pm=document.querySelector('[data-bankpickmode]'); if(!pm) return { ok:false };
      pm.click();
      var bar=document.getElementById('askhBankPickBar');
      var pall=document.getElementById('askhBankPall');
      return { ok:!!bar && !bar.hidden,
        boxes:document.querySelectorAll('#askhBankList input[data-bankpickb]').length,
        pallHidden:!!pall && pall.hidden };
    })()`);
    ok('题库「选择」：底条出现、每条一颗勾、「⋯」那排收起', bulkPickOn.ok && bulkPickOn.boxes >= 3 &&
      bulkPickOn.pallHidden, bulkPickOn);

    const bulkAll = await ev(`(function(){
      var b=document.querySelector('[data-bankpickall]'); if(b) b.click();
      var n=document.querySelectorAll('#askhBankList input[data-bankpickb]:checked').length;
      var cnt=document.getElementById('askhBankPickCnt');
      return { n:n, cnt:cnt&&cnt.textContent };
    })()`);
    ok('全选只勾当前可见的，计数同时跟上', bulkAll.n >= 3 &&
      new RegExp('已选 ' + bulkAll.n + ' 道').test(bulkAll.cnt || ''), bulkAll);

    const bulkOff = await ev(`(function(){
      var b=document.querySelector('[data-bankpickoff]'); if(b) b.click();
      var cid=${JSON.stringify(cid)};
      var ids=[${JSON.stringify(bulkSeed.a)},${JSON.stringify(bulkSeed.b)},${JSON.stringify(bulkSeed.c)}];
      function itemOf(id){ var hit=null; XZ.askBank(cid).items.forEach(function(x){ if(x.id===id) hit=x; }); return hit; }
      var off=ids.every(function(id){ var it=itemOf(id); return it && it.on === false; });
      return { off:off, hidden:document.getElementById('askhBankPickBar').hidden };
    })()`);
    ok('停用：勾中的几道一起关掉、条收起', bulkOff.off && bulkOff.hidden, bulkOff);

    const bulkGroup = await ev(`(function(){
      document.querySelector('[data-bankpickmode]').click();
      document.querySelector('[data-bankpickall]').click();
      var sel=document.getElementById('askhBankPickG');
      sel.value=${JSON.stringify(bulkSeed.gid)};
      document.querySelector('[data-bankpickgroup]').click();
      var cid=${JSON.stringify(cid)}, hit=0;
      XZ.askBank(cid).items.forEach(function(it){ if(it.gid===${JSON.stringify(bulkSeed.gid)}) hit++; });
      return { hit:hit, hidden:document.getElementById('askhBankPickBar').hidden };
    })()`);
    ok('移入分组：勾中的都落到「批量组」', bulkGroup.hit >= 3 && bulkGroup.hidden, bulkGroup);

    const bulkDelOpen = await ev(`(function(){
      document.querySelector('[data-bankpickmode]').click();
      var cb=document.querySelector('[data-bankpickb="${bulkSeed.c}"]');
      if(cb) cb.click();
      document.querySelector('[data-bankpickdel]').click();
      return !!document.querySelector('.confirm');
    })()`);
    await sleep(150);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); return true;})()`);
    await sleep(250);
    const bulkDelDone = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, still=false;
      XZ.askBank(cid).items.forEach(function(it){ if(it.id==='${bulkSeed.c}') still=true; });
      return { still:still, hidden:document.getElementById('askhBankPickBar').hidden };
    })()`);
    ok('批量删除：确认后只删勾中的那道', bulkDelOpen && !bulkDelDone.still, bulkDelDone);

    /* 记录批量归组：与「移到题库」并列的第二条去处。 */
    await ev(`(function(){var b=document.querySelector('#askhHistTabs [data-htab="log"]'); if(b)b.click(); return true;})()`);
    await sleep(200);
    const bulkHist = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var g=XZ.askHistGroupAdd(cid,'批量归组');
      var gid=g.group&&g.group.id;
      var more=document.querySelector('[data-histmore]'); if(more) more.click();
      var pm=document.querySelector('[data-pickmode]'); if(pm) pm.click();
      var svyBox=!!document.querySelector('.dvhist-item.svygrp input[data-bankpick]');
      var cb=document.querySelector('#askHistList input[data-bankpick]');
      if(cb) cb.click();
      var sel=document.getElementById('askhPickHistG');
      if(sel) sel.value=gid;
      var mv=document.querySelector('[data-movehistg]');
      if(mv) mv.click();
      var n=0; (XZ.chat(cid).msgs||[]).forEach(function(m){ if(gid && m.hgrp===gid) n++; });
      return { gid:gid, n:n, barHidden:document.getElementById('askhPickBar').hidden, svyBox:svyBox };
    })()`);
    ok('记录批量归组：整份问卷也能勾、勾一条移进新建的组',
      !!bulkHist.gid && bulkHist.n >= 1 && bulkHist.barHidden && bulkHist.svyBox, bulkHist);

    /* 空态：没有记录时那枚「去提一道题」应当收起记录页、就地打开出题面板。 */
    const emptyContact = await ev(`(function(){
      XZ.closeSheet();
      var c=XZ.addContact({name:'空账'});
      if(XZ.switchContact) XZ.switchContact(c.id); else XZ.data.activeChat=c.id;
      try{localStorage.removeItem('xuzika-ask-hist-view')}catch(e){}
      XZ.Ask.history({tab:'log'});
      return c.id;
    })()`);
    await sleep(450);
    const emptyUi = await ev(`(function(){
      var e=document.querySelector('.dvhist-empty');
      return { btn:!!document.querySelector('[data-goask]'), txt:e?e.textContent:'' };
    })()`);
    ok('没有记录时的空态给一枚「去提一道题」', emptyUi.btn && /去提一道题/.test(emptyUi.txt || ''), emptyUi);

    await ev(`(function(){var b=document.querySelector('[data-goask]'); if(b) b.click(); return 1;})()`);
    await sleep(350);
    const goAsk = await ev(`(function(){
      return { panel:!!document.querySelector('#askPanel .ask-f'), q:!!document.querySelector('#askQ') };
    })()`);
    ok('点它收起记录页并打开出题面板', goAsk.panel && goAsk.q, goAsk);
    await ev(`(function(){
      try{ XZ.Ask.close(); }catch(e){}
      if(XZ.switchContact) XZ.switchContact(${JSON.stringify(cid)});
      return 1;
    })()`);
    await sleep(150);

    await ev(`(function(){
      var bid=${JSON.stringify(shared0.bid)};
      XZ.chat(bid).msgs = XZ.chat(bid).msgs.filter(function(m){
        return !((m.ask&&m.ask.by==='ta') || (m.survey&&m.survey.by==='ta'));
      });
      XZ.touch();
      return true;
    })()`);

    console.log('\n[G] 控制台');
    ok('零控制台异常', exceptions.length === 0, exceptions.slice(0, 5));

    console.log('\n----------------------------');
    console.log('  ' + pass + ' / ' + (pass + fail));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})().catch(e => { console.error('FATAL', e && e.stack || e); process.exit(1); });
