/* ===========================================================
   _smoke_ask_sat.cjs — 提问新题型【评分】：10 分满分（2026-12-05）
   跑法：node tools/_smoke_ask_sat.cjs（自起随机端口 + 无头 Chrome；不出网）

   用户口径：「帮我在提问加类似言字卡提问的评分的功能，10 分满分；
   题型新增一个【评分】」。

   守这些：
     A 静态：ask.js 的题型表/常量/题库归一/题池/反问/卡面/出题面板；
       survey.js 的问卷支持；ask-ai.js 的提示词；CSS v385
     B 我问 TA：arm 后 TA 给分 → 打卡片、分数/档位/十格刻度、ansText
     C TA 问我：卡上十枚数字，真点第 8 枚 → answered、8/10、档位
     D 题库里的评分：加一道 → bankSend（我问 TA）→ taAskBank（TA 问我）
     E 问卷：TA 出卷含评分（点分→交卷）；我发卷含评分（TA 作答）
     F 题库编辑器：评分题型按钮 → 答案框收起 → 存成 sat
     G 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-sat-' + Date.now());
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
const svySrc = src('js/survey.js');
const aiSrc = src('js/ask-ai.js');
const cssSrc = src('css/muse-views.css');

console.log('[A] 静态接线');
ok('题型表多了「评分」＋ 满分 5~100（出厂 10）与五档',
  /sat: '评分'/.test(askSrc) && /var SAT_DEF = 10, SAT_MIN = 5, SAT_MAX = 100;/.test(askSrc) &&
  /function satTiers/.test(askSrc) && /function satTier/.test(askSrc) &&
  /function satMaxClamp/.test(askSrc));
ok('题库归一：sat 不要选项、不算坏题',
  /raw\.type === 'sat'/.test(askSrc) && /type !== 'sat' && opts\.length < 2/.test(askSrc));
ok('题池/反问：sat 不按选项数判、不参与换题型',
  /t !== 'sat' && optCount/.test(askSrc) && /type === 'sat'\) return type/.test(askSrc) &&
  /function taAskBank/.test(askSrc));
ok('作答：TA 给分走 judge（1~满分随机）、我点数字走 answer',
  /a\.type === 'sat'/.test(askSrc) && /=== 'sat' \? satMaxOf\(a\) : optCount/.test(askSrc) &&
  /Math\.floor\(Math\.random\(\) \* satMaxOf\(a\)\)/.test(askSrc));
ok('卡面：十枚数字 / 评分单 / 五档印章',
  /askc-sat-nums/.test(askSrc) && /askc-satdraw/.test(askSrc) &&
  /askc-gradebar/.test(askSrc) && /askc-grade-chip/.test(askSrc) &&
  /data-ask-pick="' \+ \(s10 - 1\)/.test(askSrc));
ok('出题面板：多一枚评分、答案区收起、发出时不带选项',
  /data-type="sat"/.test(askSrc) && /type === 'text' \|\| type === 'sat'/.test(askSrc));
ok('问卷：认 sat、满分可设、点格/滑杆作答',
  /q\.type === 'sat'/.test(svySrc) && /svyc-sats/.test(svySrc) &&
  /q\.type === 'sat' \? satMaxOfQ\(q\) :/.test(svySrc) && /satTier/.test(svySrc) &&
  /svyc-satslide/.test(svySrc));
ok('AI 出题能生成评分', /"sat"/.test(aiSrc) && /评分题/.test(aiSrc) &&
  /type === 'score' \|\| type === 'rating'/.test(aiSrc));
ok('CSS v385 有评分一族', /v385 · 评分/.test(cssSrc) &&
  /\.askc-sat-nums\{/.test(cssSrc) && /\.svyc-sats\{/.test(cssSrc) &&
  /\.askc-score b\{/.test(cssSrc) && /\.askc-grade-chip\.on\{/.test(cssSrc));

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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const shot = async (name, sel) => {
      if (!process.env.XZ_SHOT) return;
      if (sel) await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)}); if(el&&el.scrollIntoView) el.scrollIntoView({block:'center'}); return true;})()`);
      await sweep();
      await sleep(420);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      const out = path.join(ROOT, '_shots', 'probe', name + (process.env.XZ_VW ? '_' + process.env.XZ_VW : '') + '.png');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
      console.log('  · 截图：' + path.relative(ROOT, out));
    };
    const sweep = () => ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) { if (await ev('!!(window.XZ&&XZ.Ask&&XZ.Survey&&document.body.dataset.view)')) break; await sleep(200); }
    };
    await nav();
    await ev('localStorage.clear()');
    await nav();
    await sweep();
    for (let i = 0; i < 40; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break; await sleep(200);
    }
    for (let i = 0; i < 20; i++) {
      const d = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
      if (!d) break; await sleep(120);
    }
    await sleep(300);
    const cid = await ev(`XZ.contacts()[0].id`);

    console.log('\n[B] 我问 TA：TA 给一个分');
    const mine = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m=XZ.push('me','今晚这顿饭吃得满意吗？',{kind:'ask',ask:{
        type:'sat',opts:null,optImgs:null,imgs:[],pickMax:null,status:'waiting',
        pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()+220
      }},cid);
      XZ.Ask.arm(m,cid);
      return m.id;
    })()`);
    await sleep(1200);
    const mine2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(mine)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var a=m&&m.ask;
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .askc');
      var chip=card&&card.querySelector('.askc-grade-chip.on');
      return { status:a&&a.status, pick:a&&a.pickIdx, done:!!(a&&a.status==='answered'),
        draw:!!(card&&card.querySelector('.askc-satdraw')),
        score:(card&&card.querySelector('.askc-score b')||{}).textContent,
        tier:(chip||{}).textContent,
        chips:card?card.querySelectorAll('.askc-grade-chip').length:-1,
        onChips:card?card.querySelectorAll('.askc-grade-chip.on').length:-1,
        ans:XZ.Ask.ansText(m),
        type:(card&&card.querySelector('.askc-type')||{}).textContent };
    })()`);
    ok('TA 作答：status=answered、pickIdx 0~9',
      mine2.done && Number.isInteger(mine2.pick) && mine2.pick >= 0 && mine2.pick < 10, mine2);
    ok('卡片是打分卡：大分数＝pickIdx+1、写着 /10', mine2.draw &&
      Number(mine2.score) === mine2.pick + 1, mine2);
    ok('五档印章跟着分走：五格、只有当前档落墨',
      /(欠佳|一般|合格|良好|优秀)/.test(mine2.tier || '') &&
      mine2.chips === 5 && mine2.onChips === 1, mine2);
    ok('ansText 报「TA 打了 N/10 · 档位」', new RegExp('TA 打了 ' + (mine2.pick + 1) + '/10 · ').test(mine2.ans || ''), mine2.ans);
    ok('卡头写「提问 · 评分」', /提问 · 评分/.test(mine2.type || ''), mine2.type);

    console.log('\n[C] TA 问我：点一枚数字就答');
    const back = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m=XZ.push('ta','最近和我聊天，你满意吗？',{kind:'ask',ask:{
        type:'sat',opts:null,optImgs:null,imgs:[],pickMax:null,status:'waiting',by:'ta',
        pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:0
      }},cid);
      return m.id;
    })()`);
    /* XZ.push 只落账，不保证聊天列表重画；换页再回来等于重新挂一次。 */
    await ev(`(function(){ XZ.go('home'); XZ.go('chuanxun'); return true; })()`);
    await sleep(700);
    const keys = await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${back}"] .askc');
      return { n:card?card.querySelectorAll('.askc-sat-n').length:0,
        type:(card&&card.querySelector('.askc-type')||{}).textContent,
        st:(card&&card.querySelector('.askc-st')||{}).textContent,
        ends:(card&&card.querySelector('.askc-rate-legend')||{}).textContent };
    })()`);
    ok('TA 问我的卡上是十枚数字', keys.n === 10 && /反问 · 评分/.test(keys.type || '') && keys.st === '等你答', keys);
    ok('五档写着 欠佳…优秀', /欠佳/.test(keys.ends || '') && /优秀/.test(keys.ends || ''), keys.ends);
    await shot('ask_sat_keys', '.msg[data-mid="' + back + '"]');
    const tap = await ev(`(function(){
      var b=document.querySelector('.msg[data-mid="${back}"] .askc-sat-n[data-ask-pick="7"]');
      if(!b) return null;
      b.click();
      return true;
    })()`);
    await sleep(300);
    const back2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(back)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .askc');
      return { ok:true, status:m.ask.status, pick:m.ask.pickIdx, ans:XZ.Ask.ansText(m),
        score:(card&&card.querySelector('.askc-score b')||{}).textContent,
        tier:(card&&card.querySelector('.askc-grade-chip.on')||{}).textContent };
    })()`);
    ok('点第 8 枚：answered、pickIdx=7（＝8 分）',
      tap && back2.status === 'answered' && back2.pick === 7 && back2.score === '8', back2);
    ok('你给的分数与档位写得出来', /你打了 8\/10 · 良好/.test(back2.ans || '') &&
      back2.tier === '良好', back2);
    await shot('ask_sat_done', '.msg[data-mid="' + back + '"]');

    console.log('\n[D] 题库里的评分：发出去 / 反问回来');
    const bankSat = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r=XZ.askBankAdd(cid,{type:'sat',text:'这周过得满意吗？'});
      var it=r.ok?r.item:null;
      return { ok:r.ok, type:it&&it.type, opts:it&&(it.opts||[]).length, id:it&&it.id,
        pool:XZ.askPool(cid).filter(function(x){return x.kind==='bank'&&x.type==='sat'}).length };
    })()`);
    ok('加一道评分进题库：type=sat、没有选项、进了题池',
      bankSat.ok && bankSat.type === 'sat' && bankSat.opts === 0 && bankSat.pool >= 1, bankSat);

    const sent = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r=XZ.Ask.bankSend(cid, ${JSON.stringify(bankSat.id)});
      var m=r&&r.m, a=m&&m.ask;
      /* pushAskFromItem 自己已经 arm 过一次（2~8 秒才答）；这里只把到点时间提前，
         到点后 sweep() 会接手判答——同一张卡不重复排第二个定时器。 */
      if(a) a.dueAt=Date.now()+180;
      return { id:m&&m.id, type:a&&a.type, opts:a&&a.opts };
    })()`);
    ok('题库「发」出来的是评分题（不铺选项）', sent.id && sent.type === 'sat' && !sent.opts, sent);
    await sleep(400);
    await ev(`XZ.Ask.sweep(); true`);
    await sleep(500);
    const sent2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sent.id)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .askc');
      return { status:m&&m.ask&&m.ask.status, draw:!!(card&&card.querySelector('.askc-satdraw')),
        score:(card&&card.querySelector('.askc-score b')||{}).textContent };
    })()`);
    ok('TA 照常给分、卡片照常是打分卡',
      sent2.status === 'answered' && sent2.draw && Number(sent2.score) >= 1, sent2);

    const taAsk = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Ask.dropPending(cid);
      var m=XZ.Ask.taAskBank(cid, ${JSON.stringify(bankSat.id)});
      var a=m&&m.ask;
      return { id:m&&m.id, by:a&&a.by, type:a&&a.type, opts:a&&a.opts };
    })()`);
    await ev(`(function(){ XZ.go('home'); XZ.go('chuanxun'); return true; })()`);
    await sleep(700);
    const taKeys = await ev(`document.querySelectorAll('.msg[data-mid="${taAsk.id || ''}"] .askc-sat-n').length`);
    ok('taAskBank 把题库的评分问回给我（十枚数字）',
      taAsk.id && taAsk.by === 'ta' && taAsk.type === 'sat' && !taAsk.opts && taKeys === 10,
      { taAsk, taKeys });
    await ev(`(function(){
      var b=document.querySelector('.msg[data-mid="${taAsk.id || ''}"] .askc-sat-n[data-ask-pick="4"]');
      if(b) b.click();
      return true;
    })()`);
    await sleep(250);
    const taAsk2 = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(taAsk.id)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      return { pick:m&&m.ask&&m.ask.pickIdx, ans:XZ.Ask.ansText(m) };
    })()`);
    ok('点第 5 枚：5/10 · 一般', taAsk2.pick === 4 && /你打了 5\/10 · 合格/.test(taAsk2.ans || ''), taAsk2);

    console.log('\n[E] 问卷里的评分');
    const sur = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Ask.dropPending(cid);
      var m=XZ.Survey.taSend(cid, [
        {type:'sat', text:'这周过得满意吗？', opts:[], max:null},
        {type:'choice', text:'周末想做什么？', opts:['出门','在家'], max:null}
      ]);
      return m.id;
    })()`);
    await sleep(350);
    const surUi = await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${sur}"] .svyc');
      return { card:!!card, sats:card?card.querySelectorAll('.svyc-sat').length:0,
        kind:(card&&card.querySelector('.svyc-kind')||{}).textContent };
    })()`);
    ok('TA 的问卷里有十格评分', surUi.card && surUi.sats === 10 && surUi.kind === '评分', surUi);
    await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${sur}"] .svyc');
      var sat=card&&card.querySelector('.svyc-sat[data-i="4"]');
      if(sat) sat.click();
      return true;
    })()`);
    await sleep(250);
    await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${sur}"] .svyc');
      var b=card&&card.querySelector('.svyc-q:nth-of-type(2) .svyc-opt[data-i="1"]') ||
            card&&card.querySelectorAll('.svyc-q')[1]&&card.querySelectorAll('.svyc-q')[1].querySelector('.svyc-opt[data-i="1"]');
      if(b) b.click();
      return true;
    })()`);
    await sleep(250);
    const surSubmit = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sur)};
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .svyc');
      var go=card&&card.querySelector('[data-svy-submit]');
      var dis=go&&go.disabled;
      if(go&&!dis) go.click();
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      return { disabled:dis, status:m.survey.status, a0:m.survey.answers[0], a1:m.survey.answers[1] };
    })()`);
    ok('点一格＝答完一分；答满后交卷', surSubmit.disabled === false &&
      surSubmit.status === 'done' && surSubmit.a0 && surSubmit.a0.idx === 4 &&
      surSubmit.a1 && surSubmit.a1.idx === 1, surSubmit);

    const mineSur = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Survey.setDraft({ qs:[
        {type:'sat', text:'今晚这顿饭吃得满意吗？'},
        {type:'text', text:'还有什么想说？'}
      ], gap: 1, unit: 's' });
      XZ.Survey.open();
      var go=document.querySelector('#svyGo');
      if(go) go.click();
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].kind==='survey'&&ms[i].survey.by==='me'){m=ms[i];break;} }
      return { id:m&&m.id, type:m&&m.survey.qs[0].type, opts:m&&(m.survey.qs[0].opts||[]).length,
        stale:(function(){ if(!m) return null; XZ.Survey.step(m,cid); XZ.Survey.step(m,cid);
          return { status:m.survey.status, a0:m.survey.answers[0], a1:m.survey.answers[1] }; })() };
    })()`);
    ok('我发的问卷里评分不带选项', mineSur.id && mineSur.type === 'sat' && mineSur.opts === 0, mineSur);
    ok('TA 答分（1~10）＋文字题照旧作答，问卷交卷',
      mineSur.stale && mineSur.stale.status === 'done' &&
      mineSur.stale.a0 && Number.isInteger(mineSur.stale.a0.idx) &&
      mineSur.stale.a0.idx >= 0 && mineSur.stale.a0.idx < 10 &&
      mineSur.stale.a1 && typeof mineSur.stale.a1.text === 'string', mineSur.stale);
    await sleep(300);
    const mineSurUi = await ev(`(function(){
      var mid=${JSON.stringify(mineSur.id)};
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .svyc');
      var ans=card?card.querySelectorAll('.svyc-ans'):[];
      return { ansN:ans.length, ans0:ans[0]&&ans[0].textContent };
    })()`);
    ok('卷底报「TA 打了 N/10 · 档位」', mineSurUi.ansN >= 1 &&
      /TA 打了 \d+\/10 · /.test(mineSurUi.ans0 || ''), mineSurUi);

    console.log('\n[F] 题库编辑器：评分题型');
    await sweep();
    await ev(`XZ.Ask.history(); true`);
    for (let i = 0; i < 30 && !(await has('#askhBankBd')); i++) await sleep(100);
    await ev(`document.querySelector('[data-bankopen]').click(); true`);
    await sleep(200);
    const form = await ev(`(function(){
      document.querySelector('[data-banknew]').click();
      var f=document.querySelector('#askhBankForm');
      var sat=f.querySelector('[data-btype="sat"]');
      sat.click();
      var optsHidden=document.querySelector('#askhBankOpts').hidden;
      document.querySelector('#askhBankText').value='今天出门走走满意吗？';
      document.querySelector('[data-banksave]').click();
      var b=XZ.askBank(${JSON.stringify(cid)});
      var last=b.items[b.items.length-1]||{};
      return { optsHidden:optsHidden, type:last.type, opts:(last.opts||[]).length, text:last.text };
    })()`);
    ok('评分按钮把答案框收起', form.optsHidden === true, form);
    ok('存下的是评分题、没有选项', form.type === 'sat' && form.opts === 0 &&
      /出门走走/.test(form.text || ''), form);

    await ev(`XZ.closeSheet(); true`);
    ok('全程零控制台异常：' + exceptions.slice(0, 2).join(' | '), exceptions.length === 0);

    console.log('\n[G] 满分可设 5~100：用户自设 · TA 在 1~满分随机打分');
    await ev(`XZ.closeSheet(); XZ.Ask.open(); true`);
    await sleep(250);
    const panelSat = await ev(`(function(){
      var bd=document.querySelector('#askPanel .sheet-bd');
      var satBtn=bd.querySelector('#askType [data-type="sat"]');
      satBtn.click();
      var box=bd.querySelector('#askSatBox');
      var inp=bd.querySelector('#askSatMax');
      var def=inp.value;
      inp.value='20'; inp.dispatchEvent(new Event('input',{bubbles:true}));
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      var sub=bd.querySelector('#askOptsSub').textContent;
      var hint=bd.querySelector('#askHint').textContent;
      var bodyHidden=bd.querySelector('#askOptsBody').hidden;
      inp.value='999'; inp.dispatchEvent(new Event('change',{bubbles:true}));
      var hi=inp.value;
      inp.value='1'; inp.dispatchEvent(new Event('change',{bubbles:true}));
      var lo=inp.value;
      inp.value='20'; inp.dispatchEvent(new Event('input',{bubbles:true}));
      inp.dispatchEvent(new Event('change',{bubbles:true}));
      return { def:def, boxShown:!box.hidden, bodyHidden:bodyHidden, sub:sub, hint:hint, hi:hi, lo:lo, val:inp.value };
    })()`);
    ok('评分面板出现「满分」一格：默认 10，稿纸收起，说明跟着满分',
      panelSat.boxShown && panelSat.bodyHidden && panelSat.def === '10' &&
      /满分 5~100/.test(panelSat.sub) && /1~20/.test(panelSat.sub) &&
      /TA 打 1~20 分/.test(panelSat.hint), panelSat);
    ok('满分越界夹回 5~100', panelSat.hi === '100' && panelSat.lo === '5' && panelSat.val === '20', panelSat);

    const sent20 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var bd=document.querySelector('#askPanel .sheet-bd');
      var q=bd.querySelector('#askQ'); q.value='给今晚这顿饭打个分（20分制）';
      q.dispatchEvent(new Event('input',{bubbles:true}));
      document.querySelector('#askGo').click();
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].kind==='ask' && /20分制/.test(ms[i].text||'')){ m=ms[i]; break; } }
      return { id:m&&m.id, satMax:m&&m.ask&&m.ask.satMax, type:m&&m.ask&&m.ask.type };
    })()`);
    ok('发出的评分题带着用户设的满分 20', sent20.id && sent20.type === 'sat' && sent20.satMax === 20, sent20);
    await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sent20.id)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      if(m&&m.ask){ m.ask.dueAt=Date.now()-1; XZ.Ask.sweep(); }
      return true;
    })()`);
    await sleep(400);
    const sent20b = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sent20.id)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .askc');
      return { status:m&&m.ask&&m.ask.status, pick:m&&m.ask&&m.ask.pickIdx,
        score:(card&&card.querySelector('.askc-score b')||{}).textContent,
        slash:(card&&card.querySelector('.askc-score span')||{}).textContent,
        ans:XZ.Ask.ansText(m) };
    })()`);
    ok('TA 在 1~20 里随机打分，卡片写 /20', sent20b.status === 'answered' &&
      Number.isInteger(sent20b.pick) && sent20b.pick >= 0 && sent20b.pick < 20 &&
      Number(sent20b.score) === sent20b.pick + 1 && sent20b.slash === '/20' &&
      new RegExp('TA 打了 ' + (sent20b.pick + 1) + '/20 · ').test(sent20b.ans || ''), sent20b);

    const rnd = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      function mk(max, tag){
        return XZ.push('me','随机范围 '+tag,{kind:'ask',ask:{
          type:'sat',satMax:max,opts:null,optImgs:null,imgs:[],pickMax:null,status:'waiting',
          pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:Date.now()-1
        }},cid);
      }
      var orig=Math.random, out=[];
      var m1=mk(20,'max'); Math.random=function(){return 0.999;}; XZ.Ask.sweep();
      out.push({tag:'max',pick:m1.ask.pickIdx});
      var m2=mk(20,'min'); Math.random=function(){return 0;}; XZ.Ask.sweep();
      out.push({tag:'min',pick:m2.ask.pickIdx});
      var m3=mk(100,'h100'); Math.random=function(){return 0.9999;}; XZ.Ask.sweep();
      out.push({tag:'h100',pick:m3.ask.pickIdx,ans:XZ.Ask.ansText(m3)});
      Math.random=orig;
      return out;
    })()`);
    ok('随机打分落在 1~满分两端：20 分制 0.999→20、0→1；100 分制 0.9999→100',
      rnd[0].pick === 19 && rnd[1].pick === 0 && rnd[2].pick === 99 &&
      /100\/100 · 优秀/.test(rnd[2].ans || ''), rnd);

    const back20 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m=XZ.push('ta','20分制反问',{kind:'ask',ask:{
        type:'sat',satMax:20,opts:null,optImgs:null,imgs:[],pickMax:null,status:'waiting',by:'ta',
        pickIdx:null,picksIdx:null,order:null,parts:null,noAns:false,dueAt:0
      }},cid);
      return m.id;
    })()`);
    await ev(`(function(){ XZ.go('home'); XZ.go('chuanxun'); return true; })()`);
    await sleep(700);
    const back20ui = await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${back20}"] .askc');
      var rng=card&&card.querySelector('[data-ask-satrange]');
      var btns=card?card.querySelectorAll('.askc-sat-n').length:0;
      var out={ slide:!!(card&&card.querySelector('.askc-sat-slide')), btns:btns,
        min:rng&&rng.getAttribute('min'), max:rng&&rng.getAttribute('max') };
      if(rng){ rng.value='15'; rng.dispatchEvent(new Event('input',{bubbles:true})); }
      out.read=(card&&card.querySelector('[data-ask-satval]')||{}).textContent;
      return out;
    })()`);
    ok('20 分制反问卡改摆滑杆（1~20），拖动时读数跟着变',
      back20ui.slide && back20ui.btns === 0 && back20ui.min === '1' &&
      back20ui.max === '20' && back20ui.read === '15', back20ui);
    await ev(`document.querySelector('.msg[data-mid="${back20}"] [data-ask-satgo]').click(); true`);
    await sleep(300);
    const back20b = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(back20)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .askc');
      return { status:m.ask.status, pick:m.ask.pickIdx, ans:XZ.Ask.ansText(m),
        score:(card&&card.querySelector('.askc-score b')||{}).textContent,
        slash:(card&&card.querySelector('.askc-score span')||{}).textContent,
        tier:(card&&card.querySelector('.askc-grade-chip.on')||{}).textContent };
    })()`);
    ok('点「就这个分」：15/20 · 良好，评分单写 /20',
      back20b.status === 'answered' && back20b.pick === 14 && back20b.score === '15' &&
      back20b.slash === '/20' && back20b.tier === '良好' &&
      /你打了 15\/20 · 良好/.test(back20b.ans || ''), back20b);

    const sur20 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Ask.dropPending(cid);
      var m=XZ.Survey.taSend(cid, [{type:'sat', text:'问卷20分制', opts:[], max:null, satMax:20}]);
      return m.id;
    })()`);
    await sleep(350);
    const sur20ui = await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${sur20}"] .svyc');
      var rng=card&&card.querySelector('[data-svy-satrange]');
      var out={ slide:!!(card&&card.querySelector('.svyc-satslide')),
        btns:card?card.querySelectorAll('.svyc-sat').length:0,
        max:rng&&rng.getAttribute('max') };
      if(rng){ rng.value='17'; rng.dispatchEvent(new Event('input',{bubbles:true})); }
      out.read=(card&&card.querySelector('[data-svy-satval]')||{}).textContent;
      return out;
    })()`);
    ok('问卷里的 20 分制评分也摆滑杆（1~20）', sur20ui.slide && sur20ui.btns === 0 &&
      sur20ui.max === '20' && sur20ui.read === '17', sur20ui);
    await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${sur20}"] .svyc');
      var go=card&&card.querySelector('[data-svy-satgo]'); if(go) go.click();
      return true;
    })()`);
    await sleep(200);
    await ev(`(function(){
      var card=document.querySelector('.msg[data-mid="${sur20}"] .svyc');
      var go=card&&card.querySelector('[data-svy-submit]'); if(go&&!go.disabled) go.click();
      return true;
    })()`);
    await sleep(250);
    const sur20b = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sur20)};
      var m=XZ.chat(cid).msgs.filter(function(x){return x.id===mid})[0];
      var card=document.querySelector('.msg[data-mid="'+mid+'"] .svyc');
      return { status:m.survey.status, a0:m.survey.answers[0],
        ans:(card&&card.querySelector('.svyc-ans')||{}).textContent };
    })()`);
    ok('问卷 20 分制作答：17/20 · 优秀', sur20b.status === 'done' &&
      sur20b.a0 && sur20b.a0.idx === 16 && /你打了 17\/20 · 优秀/.test(sur20b.ans || ''), sur20b);

    const mineSur20 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Survey.setDraft({ qs:[{type:'sat', text:'我发20分制问卷', satMax:20}], gap: 1, unit: 's' });
      XZ.Survey.open();
      var go=document.querySelector('#svyGo');
      var maxIn=document.querySelector('.svy-satmax-in');
      var shown=maxIn&&maxIn.value;
      if(go) go.click();
      var ms=XZ.chat(cid).msgs, m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].kind==='survey'&&ms[i].survey.by==='me'&&/我发20分制/.test(ms[i].text||'')){m=ms[i];break;} }
      var out={ shown:shown, id:m&&m.id, satMax:m&&m.survey.qs[0].satMax, a0:null, ans:'' };
      if(m){
        XZ.Survey.step(m,cid);
        out.a0=m.survey.answers[0];
        out.status=m.survey.status;
      }
      return out;
    })()`);
    ok('问卷编辑器回显满分 20；TA 在 1~20 里随机答分', mineSur20.id && mineSur20.shown === '20' &&
      mineSur20.satMax === 20 && mineSur20.status === 'done' && mineSur20.a0 &&
      Number.isInteger(mineSur20.a0.idx) && mineSur20.a0.idx >= 0 && mineSur20.a0.idx < 20, mineSur20);

    const bank50 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r=XZ.askBankAdd(cid,{type:'sat',text:'题库50分制',satMax:50});
      var it=r.ok?r.item:null;
      return { ok:r.ok, satMax:it&&it.satMax, id:it&&it.id };
    })()`);
    ok('题库里的评分也能带满分 50', bank50.ok && bank50.satMax === 50, bank50);
    const sent50 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r=XZ.Ask.bankSend(cid, ${JSON.stringify(bank50.id)});
      var m=r&&r.m, a=m&&m.ask;
      return { id:m&&m.id, satMax:a&&a.satMax, type:a&&a.type };
    })()`);
    ok('题库发出来的 50 分制题带着 satMax=50', sent50.id && sent50.type === 'sat' && sent50.satMax === 50, sent50);
    const ta50 = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Ask.dropPending(cid);
      var m=XZ.Ask.taAskBank(cid, ${JSON.stringify(bank50.id)});
      return { id:m&&m.id, satMax:m&&m.ask&&m.ask.satMax };
    })()`);
    ok('题库反问回来的 50 分制题也带着 satMax=50', ta50.id && ta50.satMax === 50, ta50);

    console.log('\n结果：' + pass + '/' + (pass + fail) + (fail ? '  FAIL ' + fail : ' 全部通过'));
    ws.close(); chrome.kill(); server.close();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.log('量具崩了：' + (e && e.message));
    try { ws.close(); } catch (x) {}
    try { chrome.kill(); } catch (x) {}
    try { server.close(); } catch (x) {}
    process.exit(2);
  }
})();
