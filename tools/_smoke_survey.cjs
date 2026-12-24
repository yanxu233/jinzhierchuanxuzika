/* ===========================================================
   _smoke_survey.cjs — 批量问卷：设计 / 发送 / 逐题作答 / 交卷 / 详情

   参考 mochi「批量设置问卷」在序字卡落地：用户设计多题问卷 → 发到聊天
   成一张长卡 → 联系人逐题作答 → 进度写回同一张卡 → 点卡看完整答案。
   本量自起随机端口，跑法：node tools/_smoke_survey.cjs

   守这些：
     A 静态：js/survey.js 三处接线（index / shell / sw）＋ 面板容器 ＋
       单题卷头部的「问卷」入口 ＋ 聊天页渲染分派与点击委派 ＋ CSS v338
     B 面板：默认一题三行；加题/删题/切题型/加删答案行；关掉重开草稿还在
     C 发送：三题卷（单选/多选/文字题）落 kind:'survey' 的消息，卡上题目选项齐全
     D 作答：逐题答、进度回写卡、交卷 status=done；详情层逐题带答案
     E 反向对照（四条，判据必须翻红）：
       ① 把消息 kind 改成 ask → 不再渲染 svyc 卡
       ② 抹掉卡上的 data-svy-open → 点它不再开详情
       ③ 清空 answers 但留 status=done → 详情不再有对勾
       ④ 从单题卷头部摘掉「问卷」按钮 → 入口断言必须红
     F 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-survey-' + Date.now());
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
const surveySrc = src('js/survey.js');
const askSrc = src('js/ask.js');
const cxSrc = src('js/view-chuanxun.js');
const htmlSrc = src('index.html');
const shellSrc = src('tools/shell-manifest.json');
const swSrc = src('sw.js');
const cssSrc = src('css/muse-views.css');

console.log('[A] 静态接线');
/* 戳别写死：并行线会抬全家 ?v=，只判「survey 与 ask 同一戳」这件事本身 */
var mAsk = htmlSrc.match(/js\/ask\.js\?v=(\d+)/), mSvy = htmlSrc.match(/js\/survey\.js\?v=(\d+)/);
ok('index.html 挂了 js/survey.js（与 ask.js 同一戳）',
  !!mAsk && !!mSvy && mAsk[1] === mSvy[1], (mAsk && mAsk[1]) + ' vs ' + (mSvy && mSvy[1]));
ok('shell-manifest / sw.js SHELL 都收了 survey.js',
  /"js\/survey\.js"/.test(shellSrc) && /'\.\/js\/survey\.js'/.test(swSrc));
ok('聊天页有 #surveyPanel 容器', /id="surveyPanel"/.test(cxSrc));
ok('消息渲染分派认 kind:survey', /m\.kind === 'survey' && XZ\.Survey/.test(cxSrc));
ok('问卷自己收口点卡详情（document 捕获段，多选举让位）',
  /document\.addEventListener\('click'/.test(surveySrc) &&
  /\.msg-bubble\.svyc\[data-svy-open\]/.test(surveySrc) &&
  /\.sel-mode/.test(surveySrc));
ok('单题卷头部有「问卷」入口并接去 XZ.Survey.open',
  /data-act="ask-survey"/.test(askSrc) && /XZ\.Survey\.open\(\)/.test(askSrc));
ok('CSS v338 有问卷面板 / 卷卡 / 详情三族',
  /\.svy-q\{/.test(cssSrc) && /\.msg \.msg-bubble\.svyc\{/.test(cssSrc) && /\.svy-detail-q\{/.test(cssSrc));
ok('问卷不碰单题卷的判答内核（judge 仍在 ask.js 里、survey.js 不改写它）',
  /function judge\(/.test(askSrc) && !/XZ\.Ask\.judge/.test(surveySrc));
ok('文字题答案显示不截断（ask.js 撤掉 16/22 字切片，survey.js 撤掉 22 字切片，dvhist-tx 不再行裁切）',
  !/tx\.length > 16/.test(askSrc) && !/t\.length > 22/.test(askSrc) && !/t\.length > 22/.test(surveySrc) &&
  !/\.dvhist-tx\{[^}]*-webkit-line-clamp/.test(cssSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;   /* 动态端口：不跟残留 http.server 抢号 */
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
    /* 摘掉开屏/确认层，免得它们挡住面板 */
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
    /* 本支只量「我发问卷 / TA 逐题答」：把交卷后的自动反问与出问卷关掉，
       免得 15%/10% 概率插进来的 TA 卡改掉消息计数（第六轮起 finish 会掷）。 */
    await ev(`XZ.askSurveySet(0); XZ.askBackSet(0); true`);

    console.log('\n[B] 设计面板：默认形状 / 增删 / 草稿');
    await ev(`XZ.Ask.open(); !!document.querySelector('#askPanel [data-act="ask-survey"]')`);
    ok('单题卷头部真的渲染出「问卷」入口',
      await ev(`document.querySelector('#askPanel [data-act="ask-survey"]').textContent === '问卷'`));
    await ev(`document.querySelector('#askPanel [data-act="ask-survey"]').click(); true`);
    for (let i = 0; i < 30 && !(await has('#surveyPanel .svy-q')); i++) await sleep(100);
    const p0 = await ev(`(function(){
      var p=document.querySelector('#surveyPanel');
      return { open: !p.hidden, nq: p.querySelectorAll('.svy-q').length,
        rows: p.querySelectorAll('.svy-q:first-child .svy-row-in').length,
        foot: (p.querySelector('#svyGo')||{}).textContent,
        bdScroll: getComputedStyle(p.querySelector('.sheet-bd')).overflowY };
    })()`);
    ok('入口点开问卷面板（单题卷已收起）', p0.open && !(await has('#askPanel .svy-q')), p0);
    ok('问卷设计面板是全屏（.svy-full，fixed 铺满视口）', (await ev(`(function(){
      var p=document.querySelector('#surveyPanel');
      if(!p) return false;
      var s=getComputedStyle(p), r=p.getBoundingClientRect();
      return p.classList.contains('svy-full') && s.position==='fixed' &&
        Math.abs(r.width-innerWidth)<2 && r.height>=innerHeight-2;
    })()`)) === true);
    ok('开局一道题、三行答案纸', p0.nq === 1 && p0.rows === 3, p0);
    /* 2026-12-05：问卷编辑器也多了评分（sat），第五枚。 */
    ok('五种题型按钮都在（单选/多选/排序/文字题/评分）',
      (await ev(`document.querySelectorAll('#surveyPanel .svy-type [data-type]').length === 5`)) === true);
    ok('主操作在常驻底栏、不在滚动区里', p0.foot === '发出问卷' && p0.bdScroll === 'auto', p0);

    const edit = await ev(`(function(){
      var p=document.querySelector('#surveyPanel'), bd=p.querySelector('.sheet-bd');
      var q=function(){return p.querySelectorAll('.svy-q')};
      p.querySelector('[data-act="q-add"]').click();                       /* 第二题 */
      q()[1].querySelector('[data-type="multi"]').click();                  /* 切成多选 */
      var sec=q()[1];
      sec.querySelector('.svy-q-in').value='第二题？';
      sec.querySelector('.svy-q-in').dispatchEvent(new Event('input',{bubbles:true}));
      var rows=sec.querySelectorAll('.svy-row-in');
      rows[0].value='甲'; rows[0].dispatchEvent(new Event('input',{bubbles:true}));
      rows[1].value='乙'; rows[1].dispatchEvent(new Event('input',{bubbles:true}));
      p.querySelector('[data-act="opt-add"][data-q="1"]').click();          /* 加一行 */
      var nAdd=q()[1].querySelectorAll('.svy-row-in').length;
      q()[1].querySelector('[data-act="opt-del"][data-q="1"][data-i="2"]').click(); /* 删回去 */
      var nDel=q()[1].querySelectorAll('.svy-row-in').length;
      XZ.Survey.close();
      XZ.Survey.open();
      var p2=document.querySelector('#surveyPanel');
      return { nq:p2.querySelectorAll('.svy-q').length,
        t2:p2.querySelectorAll('.svy-q-in')[1].value,
        type2:(p2.querySelectorAll('[data-act="type"] .on')[1]||{}).textContent,
        multiRow:!!p2.querySelector('[data-q="1"] .svy-max-in'),
        nAdd:nAdd, nDel:nDel };
    })()`);
    ok('加一题 → 两题；切多选出题自带「最多选几个」', edit.nq === 2 && edit.type2 === '多选' && edit.multiRow, edit);
    ok('加答案行 / 删答案行都当场生效', edit.nAdd === 4 && edit.nDel === 3, edit);
    ok('关掉面板再开：题目和题型都还在（草稿不丢）', edit.t2 === '第二题？' && edit.type2 === '多选', edit);
    await ev(`XZ.Survey.close(); true`);

    console.log('\n[C] 发送：三题卷落成一张聊天卡');
    /* 答题换题型默认开着：这一节量的是原题型作答，先关掉免得掷中换题型（专项量具另测）。 */
    await ev(`XZ.askAnsTypesSet(XZ.contactId(), { on: false }); true`);
    await ev(`XZ.Survey.close(); XZ.Survey.setDraft({ gap: 3600, unit: 's', qs: [
      { type:'choice', text:'今晚吃什么？', opts:['火锅','寿司','烧烤'], max:3 },
      { type:'multi', text:'想带什么？', opts:['伞','外套','耳机'], max:2 },
      { type:'text', text:'说一句想对我讲的', opts:[], max:3 }
    ]}); XZ.Survey.open(); true`);
    ok('面板回读到三题草稿', await ev(`document.querySelectorAll('#surveyPanel .svy-q').length === 3`));
    await ev(`document.querySelector('#svyGo').click(); true`);
    for (let i = 0; i < 40 && !(await has('.msg-bubble.svyc')); i++) await sleep(100);
    const sent = await ev(`(function(){
      var ms = XZ.chat().msgs || [];
      var m = null; for (var i=ms.length-1;i>=0;i--) if (ms[i] && ms[i].kind==='survey') { m=ms[i]; break; }
      if (!m) return null;
      var s = m.survey || {};
      var card = document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      return { id:m.id, kind:m.kind, nq:(s.qs||[]).length, status:s.status,
        q1:(s.qs||[])[0] && s.qs[0].text, opts1:(s.qs||[])[0] && s.qs[0].opts.join('|'),
        gap:s.gapMs, inDom:!!card,
        cardText:card ? card.textContent : '',
        cardStatus:card ? card.getAttribute('data-svy-status') : '',
        closed:document.querySelector('#surveyPanel').hidden };
    })()`);
    ok('发出的是 kind:survey 消息、三题齐全、状态 waiting',
      !!sent && sent.kind === 'survey' && sent.nq === 3 && sent.status === 'waiting', sent);
    ok('间隔设置落进消息（3600 秒 → 3600000 毫秒）', !!sent && sent.gap === 3600000, sent && sent.gap);
    ok('卷卡画在聊天里，题目与选项都在卡面上',
      !!sent && sent.inDom && /今晚吃什么/.test(sent.cardText) && /火锅/.test(sent.cardText) && /想带什么/.test(sent.cardText),
      { opts1: sent && sent.opts1, q1: sent && sent.q1 });
    ok('发出后面板收起', !!sent && sent.closed === true);

    console.log('\n[D] 作答：逐题落账 / 进度回写 / 详情');
    const step1 = await ev(`(function(){
      var ms=XZ.chat().msgs, m=null;
      for(var i=ms.length-1;i>=0;i--) if(ms[i]&&ms[i].kind==='survey'){m=ms[i];break;}
      XZ.Survey.step(m, XZ.contactId());
      var card=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      return { n:m.survey.answers.length, st:m.survey.status,
        cardText:card?card.textContent:'', ans:(m.survey.answers[0]||{}).idx };
    })()`);
    ok('答第一题：账里一条答案、卡上进度变 1/3',
      step1.n === 1 && /1\/3/.test(step1.cardText) && Number.isInteger(step1.ans), step1);
    ok('卡上给出 TA 的选择（不是只记个数）', /TA 选了|TA 勾了/.test(step1.cardText), step1.cardText.slice(0, 160));
    const done = await ev(`(function(){
      var ms=XZ.chat().msgs, m=null;
      for(var i=ms.length-1;i>=0;i--) if(ms[i]&&ms[i].kind==='survey'){m=ms[i];break;}
      XZ.Survey.step(m,XZ.contactId()); XZ.Survey.step(m,XZ.contactId());
      XZ.Survey.step(m,XZ.contactId());   /* 已交卷再推进一次：应空手 */
      var card=document.querySelector('.msg[data-mid="'+m.id+'"] .msg-bubble.svyc');
      var a=m.survey.answers||[];
      return { n:a.length, st:m.survey.status,
        multi:Array.isArray(a[1]&&a[1].idx), text:!!(a[2]&&a[2].text),
        cardSt:card&&card.getAttribute('data-svy-status'), cardText:card?card.textContent:'' };
    })()`);
    ok('三题全答完：状态 done、答案三条、多选是下标数组、文字题有文本',
      done.n === 3 && done.st === 'done' && done.multi && done.text, done);
    ok('再推进不产生第四条答案（交卷不重复）', done.n === 3);
    ok('卡片同步翻成「已交卷」', done.cardSt === 'done' && /已交卷/.test(done.cardText), done.cardSt);

    await ev(`document.querySelector('.msg-bubble.svyc[data-svy-open]').click(); true`);
    for (let i = 0; i < 30 && !(await has('.svy-detail-q')); i++) await sleep(100);
    const det = await ev(`(function(){
      var qs=document.querySelectorAll('.svy-detail-q');
      return { n:qs.length, on:document.querySelectorAll('.svy-detail-opt.on').length,
        answers:document.querySelectorAll('.svy-detail-a').length,
        tail:qs.length?qs[qs.length-1].textContent:'' };
    })()`);
    ok('点卷卡开只读详情：三题逐题摊开', det.n === 3, det);
    ok('详情里选项打勾、每题一行答案', det.on >= 1 && det.answers === 3 && /TA 写了/.test(det.tail), det);
    await ev(`XZ.closeSheet(); true`);
    const svLong = await ev(`(function(){
      var long = '这是我自己写的一整句很长的回答，不能被截成二十二个字加省略号。';
      var m = { id: 'svlong', kind: 'survey', survey: { by: 'me', status: 'done',
        qs: [{ type: 'text', text: '题干' }], answers: [{ text: long }] } };
      var box = document.createElement('div'); box.innerHTML = XZ.Survey.render(m);
      var a = box.querySelector('.svyc-ans');
      return { text: a ? a.textContent : '', has: a ? a.textContent.indexOf(long) >= 0 : false,
        ell: a ? /…/.test(a.textContent) : true };
    })()`);
    ok('文字题答案整句写进问卷卡（不再截 22 字加省略号）',
      svLong.has === true && svLong.ell === false, svLong);

    console.log('\n[E] 反向对照：四条判据必须翻红');
    /* ① 消息不再是 survey：即使 DOM 上还留着卡，也不能按问卷重画 */
    const rev1 = await ev(`(function(){
      var ms=XZ.chat().msgs, m=null;
      for(var i=ms.length-1;i>=0;i--) if(ms[i]&&ms[i].kind==='survey'){m=ms[i];break;}
      var old=m.kind; m.kind='ask';
      var box=document.createElement('div'); box.innerHTML=XZ.Survey.render(m);
      var noCard=!box.querySelector('.msg-bubble.svyc');
      m.kind=old;
      return noCard;
    })()`);
    ok('反向①：把 kind 改成 ask → 问卷卡渲染判据翻红', rev1 === true);
    /* ② 抹掉卡上的 data-svy-open：点它不再开详情 */
    await ev(`XZ.closeSheet(); (function(){
      var c=document.querySelector('.msg-bubble.svyc[data-svy-open]');
      c.removeAttribute('data-svy-open'); return 1;
    })()`);
    await ev(`document.querySelector('.msg-bubble.svyc').click(); true`);
    await sleep(250);
    const rev2 = await ev(`!document.querySelector('.svy-detail-q')`);
    ok('反向②：抹掉卡上的 open 钩子 → 点卡不再开详情', rev2 === true);
    /* ③ 清空 answers 但留 done：详情里不再有对勾 */
    const rev3 = await ev(`(function(){
      var ms=XZ.chat().msgs, m=null;
      for(var i=ms.length-1;i>=0;i--) if(ms[i]&&ms[i].kind==='survey'){m=ms[i];break;}
      var saved=m.survey.answers; m.survey.answers=[];
      XZ.Survey.detail(m.id);
      var on=document.querySelectorAll('.svy-detail-opt.on').length;
      var wait=document.querySelectorAll('.svy-detail-a').length;
      m.survey.answers=saved; XZ.closeSheet();
      return { on:on, wait:wait };
    })()`);
    ok('反向③：答案清空 → 详情对勾消失、三题都念「还没答」',
      rev3.on === 0 && rev3.wait === 3, rev3);
    /* ④ 从单题卷头部摘掉入口按钮：入口断言必须红 */
    const rev4 = await ev(`(function(){
      XZ.Ask.open();
      var b=document.querySelector('#askPanel [data-act="ask-survey"]');
      var exists=!!b; if(b) b.parentNode.removeChild(b);
      var after=!!document.querySelector('#askPanel [data-act="ask-survey"]');
      XZ.Ask.close();
      return { before:exists, after:after };
    })()`);
    ok('反向④：摘掉「问卷」按钮 → 入口断言翻红',
      rev4.before === true && rev4.after === false, rev4);

    console.log('\n[F] 零异常');
    ok('控制台无异常', exceptions.length === 0, exceptions.slice(0, 5));

  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
