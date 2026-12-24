/* ===========================================================
   _smoke_ask_text_count.cjs — 提问文字题：回复字卡张数区间可自定义（2026-12-24）
   跑法：node tools/_smoke_ask_text_count.cjs
         （自起随机端口 + 无头 Chrome；XZ_SERVE=dist 可量产物）

   用户口径：「提问的文字题要可以自定义回复字卡数量的区间」。
   出厂 1~2 张（与旧口径一致），可设 1~99；TA 在「最少~最多」之间随机抽几张答你。
   区间跟着题走：单题 / 问卷 / 题库 / 反问 / 复用都带着，旧题缺格仍按 1~2。

   守这些：
     A 静态：ask.js / survey.js / CSS v499 / 英译
     B 出题面板：文字题露出区间一格、默认 1~2、改值即时更新提示与偏好、越界夹回、最少最多互顶
     C 真发题：ask 载荷带 textMin/textMax；judge 按区间抽（边界 0→3 张、0.999→5 张）
     D 旧题兼容：没有区间字段→1~2；池子比最少还少→有多少抽多少
     E 区间跟着题走：题库存取/发出/反问都保留；reuse 带进面板
     F 问卷：编辑器有区间格、草稿回显；发出的问卷带区间；TA 作答按区间抽
     G 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-text-count-' + Date.now());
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

const src = f => fs.readFileSync(path.join(SERVE, f), 'utf8');
const rootSrc = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const askSrc = rootSrc('js/ask.js');
const svySrc = rootSrc('js/survey.js');
const cssSrc = rootSrc('css/muse-views.css');
const enSrc = rootSrc('js/lang-en.js');
const aiSrc = rootSrc('js/ask-ai.js');

console.log('[A] 静态接线');
ok('ask.js 有文字题张数区间常量与夹值/区间函数',
  /var TEXT_MIN = 1, TEXT_MAX = 99, TEXT_MIN_DEF = 1, TEXT_MAX_DEF = 2;/.test(askSrc) &&
  /function textMinClamp/.test(askSrc) && /function textMaxClamp/.test(askSrc) &&
  /function textRangeOf/.test(askSrc));
ok('ask.js 出题卷有「回复字卡」区间一格（最少~最多）',
  /id="askTextBox"/.test(askSrc) && /id="askTextMin"/.test(askSrc) &&
  /id="askTextMax"/.test(askSrc) && /回复字卡/.test(askSrc));
ok('ask.js 判答按 textRangeOf 在区间里抽（旧题默认 1~2）',
  /var tr = textRangeOf\(a\);/.test(askSrc) &&
  /var lo = Math\.min\(tr\.min, bag\.length\);/.test(askSrc) &&
  /var hi = Math\.max\(lo, Math\.min\(tr\.max, bag\.length\)\);/.test(askSrc) &&
  /var want = lo \+ Math\.floor\(Math\.random\(\) \* \(hi - lo \+ 1\)\);/.test(askSrc));
ok('ask.js 数据链路带 textMin/textMax（题卡/题库/反问/复用/导出）',
  /textMin: type === 'text' \? pref\.textMin : null/.test(askSrc) &&
  /textMin: type === 'text' \? textRangeOf\(it\)\.min : null/.test(askSrc) &&
  /textMin: t === 'text' \? textRangeOf\(a\)\.min : null/.test(askSrc) &&
  /textMin: it\.type === 'text' \? textRangeOf\(it\)\.min : null/.test(askSrc) &&
  /textMin: t === 'text' \? textRangeOf\(q\)\.min : null/.test(askSrc) &&
  /textMin: a\.type === 'text' \? textRangeOf\(a\)\.min : null/.test(askSrc) &&
  /textMin: q\.type === 'text' \? textRangeOf\(q\)\.min : null/.test(askSrc));
ok('ask.js 题库编辑器有文字题区间输入并随表单保存',
  /id="askhBankTextBox"/.test(askSrc) && /id="askhBankTextMin"/.test(askSrc) &&
  /id="askhBankTextMax"/.test(askSrc) && /textMin: formType === 'text' \? trMin : null/.test(askSrc));
ok('survey.js 同样有区间常量、抽卡按区间、载荷与编辑格带区间',
  /var TEXT_MIN = 1, TEXT_MAX = 99, TEXT_MIN_DEF = 1, TEXT_MAX_DEF = 2;/.test(svySrc) &&
  /var tr = textRangeOfQ\(q\);/.test(svySrc) &&
  /var lo = Math\.min\(tr\.min, bag\.length\);/.test(svySrc) &&
  /svy-textmin-in/.test(svySrc) && /svy-textmax-in/.test(svySrc) &&
  /textMin: q\.type === 'text' \? tr\.min : null/.test(svySrc));
ok('ask-ai.js 把问卷题的 textMin/textMax 透传给 Survey.taSend',
  /textMin: it\.type === 'text' \? \(it\.textMin \|\| 1\) : null/.test(aiSrc));
ok('CSS v499 有区间控件与窄屏折行',
  /v499 · 提问文字题/.test(cssSrc) && /\.ask-fill-num\{/.test(cssSrc) &&
  /\.svy-textrange\{/.test(cssSrc) && /\.svy-tilde\{/.test(cssSrc));
ok('英译补了回复字卡与动态区间句',
  /'回复字卡': 'Reply cards'/.test(enSrc) &&
  /TA 随机抽 \(\\d\+\)~\(\\d\+\) 张字卡答你/.test(enSrc) &&
  /TA 抽 \(\\d\+\)~\(\\d\+\) 张字卡/.test(enSrc));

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

    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?' + Date.now() + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        if (await ev(`!!(window.XZ&&XZ.Ask&&XZ.Survey&&XZ.data&&typeof XZ.contacts==='function'&&document.body.dataset.view)`)) break;
        await sleep(200);
      }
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
    await sleep(300);

    /* 关掉可能插进来的自动反问/问卷；建一本只有测试卡的公用主字卡组 */
    const cid = await ev(`XZ.contacts()[0].id`);
    const poolInfo = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.askBackSet(0, cid); XZ.askSurveySet(0, cid);
      var lines = [];
      for (var i = 1; i <= 12; i++) lines.push('文字卡' + ('0' + i).slice(-2));
      var g = XZ.newGroup({ name: '文字题测试组', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, lines);
      window.__testGId = g.id;
      window.__savedGroups = XZ.data.groups;
      return { gid: g.id, n: XZ.pool('main', cid, cid).length, hasAll: lines.every(function(x){ return XZ.pool('main', cid, cid).indexOf(x) >= 0; }) };
    })()`);
    ok('测试卡组已入库且进主字卡池（12 句）', poolInfo.hasAll && poolInfo.n >= 12, poolInfo);

    console.log('\n[B] 出题面板：文字题回复字卡区间');
    const panel0 = await ev(`(function(){
      XZ.Ask.open();
      var bd = document.querySelector('#askPanel .sheet-bd');
      bd.querySelector('#askType [data-type="text"]').click();
      return {
        box: !bd.querySelector('#askTextBox').hidden,
        bodyHidden: bd.querySelector('#askOptsBody').hidden,
        optsShown: !bd.querySelector('#askOptsBox').hidden,
        min: bd.querySelector('#askTextMin').value,
        max: bd.querySelector('#askTextMax').value,
        title: bd.querySelector('#askOptsTitle').textContent,
        sub: bd.querySelector('#askOptsSub').textContent,
        hint: bd.querySelector('#askHint').textContent,
        pref: JSON.parse(localStorage.getItem('xz.ask.pref') || '{}')
      };
    })()`);
    ok('切文字题露出「回复字卡」一格，答案稿纸收起', panel0.box && panel0.bodyHidden && panel0.optsShown, panel0);
    ok('默认区间 1~2 张（旧口径），标题与提示同步',
      panel0.min === '1' && panel0.max === '2' && panel0.title === '回复字卡' &&
      /1~2/.test(panel0.sub) && /1~2/.test(panel0.hint), panel0);

    const panel1 = await ev(`(function(){
      var bd = document.querySelector('#askPanel .sheet-bd');
      var mi = bd.querySelector('#askTextMin'), ma = bd.querySelector('#askTextMax');
      mi.value = '3'; mi.dispatchEvent(new Event('input', { bubbles: true }));
      ma.value = '5'; ma.dispatchEvent(new Event('input', { bubbles: true }));
      ma.dispatchEvent(new Event('change', { bubbles: true }));
      var pref1 = JSON.parse(localStorage.getItem('xz.ask.pref') || '{}');
      var sub1 = bd.querySelector('#askOptsSub').textContent;
      var hint1 = bd.querySelector('#askHint').textContent;
      /* 最少顶过最多：最多一起顶上去 */
      mi.value = '8'; mi.dispatchEvent(new Event('change', { bubbles: true }));
      var both1 = mi.value + '~' + ma.value;
      /* 最多低于最少：最少一起降下来 */
      ma.value = '2'; ma.dispatchEvent(new Event('change', { bubbles: true }));
      var both2 = mi.value + '~' + ma.value;
      /* 越界夹回 1~99 */
      ma.value = '999'; ma.dispatchEvent(new Event('change', { bubbles: true }));
      var hiClamped = ma.value;
      mi.value = '0'; mi.dispatchEvent(new Event('change', { bubbles: true }));
      var loClamped = mi.value;
      /* 留回 3~5 供发题 */
      mi.value = '3'; mi.dispatchEvent(new Event('change', { bubbles: true }));
      ma.value = '5'; ma.dispatchEvent(new Event('change', { bubbles: true }));
      return { pref1: pref1, sub1: sub1, hint1: hint1, both1: both1, both2: both2,
        hiClamped: hiClamped, loClamped: loClamped,
        final: mi.value + '~' + ma.value };
    })()`);
    ok('改 3~5 即时写进偏好与提示', panel1.pref1.textMin === 3 && panel1.pref1.textMax === 5 &&
      /3~5/.test(panel1.sub1) && /3~5/.test(panel1.hint1), panel1);
    ok('最少顶过最多 / 最多压低最少时两格互相对齐',
      panel1.both1 === '8~8' && panel1.both2 === '2~2', panel1);
    ok('越界夹回 1~99', panel1.hiClamped === '99' && panel1.loClamped === '1', panel1);
    ok('改回 3~5 生效', panel1.final === '3~5', panel1.final);

    console.log('\n[C] 真发一道文字题：按区间抽字卡');
    const sent = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var bd = document.querySelector('#askPanel .sheet-bd');
      var q = bd.querySelector('#askQ');
      q.value = '写下今天的三件小事'; q.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#askGo').click();
      for (var i = 0; i < 20; i++) {
        var ms = XZ.chat(cid).msgs;
        for (var j = ms.length - 1; j >= 0; j--) {
          if (ms[j] && ms[j].kind === 'ask' && ms[j].text === '写下今天的三件小事') {
            return { id: ms[j].id, type: ms[j].ask.type, min: ms[j].ask.textMin, max: ms[j].ask.textMax,
              opts: ms[j].ask.opts, pref: JSON.parse(localStorage.getItem('xz.ask.pref') || '{}') };
          }
        }
      }
      return null;
    })()`);
    ok('发出的文字题带着 textMin=3 / textMax=5，不改偏好', !!sent && sent.type === 'text' &&
      sent.min === 3 && sent.max === 5 && sent.opts === null, sent);

    const draw = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sent.id)};
      var m = XZ.chat(cid).msgs.filter(function(x){ return x.id === mid; })[0];
      var savedG = XZ.data.groups;
      XZ.data.groups = savedG.filter(function(g){ return g.id === window.__testGId; });
      var orig = Math.random;
      try {
        Math.random = function () { return 0; };
        m.ask.dueAt = Date.now() - 1;
        XZ.Ask.sweep();
        var loParts = (m.ask.parts || []).slice();
        var loAns = XZ.Ask.ansText(m);
        Math.random = function () { return 0.999999; };
        var m2 = XZ.push('me', '下一道文字题', { kind: 'ask', ask: {
          type: 'text', opts: null, optImgs: null, imgs: [], pickMax: null, satMax: null,
          textMin: 3, textMax: 5, status: 'waiting', pickIdx: null, picksIdx: null,
          order: null, parts: null, noAns: false, dueAt: Date.now() - 1
        } }, cid);
        XZ.Ask.sweep();
        var hiParts = (m2.ask.parts || []).slice();
        /* 旧题：缺 textMin/textMax → 仍按 1~2 */
        var oldM = XZ.push('me', '旧文字题', { kind: 'ask', ask: {
          type: 'text', opts: null, optImgs: null, imgs: [], pickMax: null, satMax: null,
          status: 'waiting', pickIdx: null, picksIdx: null, order: null, parts: null,
          noAns: false, dueAt: Date.now() - 1
        } }, cid);
        XZ.Ask.sweep();
        var oldHi = (oldM.ask.parts || []).length;
        Math.random = function () { return 0; };
        var oldM2 = XZ.push('me', '旧文字题2', { kind: 'ask', ask: {
          type: 'text', opts: null, optImgs: null, imgs: [], pickMax: null, satMax: null,
          status: 'waiting', pickIdx: null, picksIdx: null, order: null, parts: null,
          noAns: false, dueAt: Date.now() - 1
        } }, cid);
        XZ.Ask.sweep();
        var oldLo = (oldM2.ask.parts || []).length;
        /* 池子 12 张、要 50~60 → 最多抽满池子 12 张，不 NaN/不空 */
        Math.random = function () { return 0; };
        var manyM = XZ.push('me', '池子不够时', { kind: 'ask', ask: {
          type: 'text', opts: null, optImgs: null, imgs: [], pickMax: null, satMax: null,
          textMin: 50, textMax: 60, status: 'waiting', pickIdx: null, picksIdx: null,
          order: null, parts: null, noAns: false, dueAt: Date.now() - 1
        } }, cid);
        XZ.Ask.sweep();
        var manyN = (manyM.ask.parts || []).length;
        return { loParts: loParts, hiParts: hiParts, loAns: loAns,
          oldHi: oldHi, oldLo: oldLo, manyN: manyN };
      } finally {
        Math.random = orig;
        XZ.data.groups = savedG;
      }
    })()`);
    ok('边界 0 → 抽最少 3 张，ansText 报 3 张', draw.loParts.length === 3 && /3 张字卡/.test(draw.loAns), draw.loAns);
    ok('边界 0.999 → 抽最多 5 张', draw.hiParts.length === 5, draw.hiParts);
    ok('旧题没有区间字段仍按 1~2 张（0→1、0.999→2）', draw.oldLo === 1 && draw.oldHi === 2, draw);
    ok('池子比最少还少时抽满池子（50~60 → 12 张）', draw.manyN === 12, draw.manyN);

    const card = await ev(`(function(){
      var cid=${JSON.stringify(cid)}, mid=${JSON.stringify(sent.id)};
      var m = XZ.chat(cid).msgs.filter(function(x){ return x.id === mid; })[0];
      var el = document.querySelector('.msg[data-mid="' + mid + '"] .askc');
      return { inDom: !!el, cards: el ? el.querySelectorAll('.askc-draw-t').length : -1,
        lbl: el ? (el.querySelector('.askc-draw-lbl') || {}).textContent || '' : '' };
    })()`);
    ok('题卡上按 3 张卡摊开，标题写「从字卡库抽的 3 张」',
      card.inDom && card.cards === 3 && /从字卡库抽的 3 张/.test(card.lbl), card);

    const prefReopen = await ev(`(function(){
      XZ.Ask.close(); XZ.Ask.open();
      var bd = document.querySelector('#askPanel .sheet-bd');
      bd.querySelector('#askType [data-type="text"]').click();
      return { min: bd.querySelector('#askTextMin').value, max: bd.querySelector('#askTextMax').value };
    })()`);
    ok('关掉重开面板仍回显上次区间 3~5', prefReopen.min === '3' && prefReopen.max === '5', prefReopen);

    const reuseRange = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var m = XZ.push('me', '复用历史文字题', { kind: 'ask', ask: {
        type: 'text', opts: null, optImgs: null, imgs: [], pickMax: null, satMax: null,
        textMin: 7, textMax: 9, status: 'answered', pickIdx: null, picksIdx: null,
        order: null, parts: ['文字卡01'], noAns: false, dueAt: 0
      } }, cid);
      XZ.Ask.close();
      XZ.Ask.reuse(m);
      var bd = document.querySelector('#askPanel .sheet-bd');
      var onBtn = bd.querySelector('#askType .on');
      return { type: onBtn && onBtn.dataset.type, min: bd.querySelector('#askTextMin').value,
        max: bd.querySelector('#askTextMax').value, q: bd.querySelector('#askQ').value,
        boxShown: !bd.querySelector('#askTextBox').hidden };
    })()`);
    ok('历史题「复用/再问」把原题区间 7~9 带回面板',
      reuseRange.type === 'text' && reuseRange.boxShown && reuseRange.min === '7' &&
      reuseRange.max === '9' && reuseRange.q === '复用历史文字题', reuseRange);
    /* 回面板偏回 3~5，给下一段问卷/导出不添乱 */
    await ev(`(function(){
      XZ.Ask.close();
      var pref = JSON.parse(localStorage.getItem('xz.ask.pref') || '{}');
      pref.textMin = 3; pref.textMax = 5;
      localStorage.setItem('xz.ask.pref', JSON.stringify(pref));
      return true;
    })()`);

    console.log('\n[D] 区间跟着题走：题库 / 发出 / 反问 / 复用');
    const bankFlow = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r = XZ.askBankAdd(cid, { type: 'text', text: '题库文字题：今天最开心的事？', textMin: 4, textMax: 6 });
      var it = r.item || {};
      var bad = XZ.askBankAdd(cid, { type: 'text', text: '越界文字题', textMin: 500, textMax: 0 });
      var badIt = bad.item || {};
      var inv = XZ.askBankAdd(cid, { type: 'text', text: '倒挂文字题', textMin: 8, textMax: 3 });
      var invIt = inv.item || {};
      var send = XZ.Ask.bankSend(cid, it.id);
      var m = send && send.m;
      var bm = m && m.ask;
      return { bankMin: it.textMin, bankMax: it.textMax,
        badMin: badIt.textMin, badMax: badIt.textMax,
        invMin: invIt.textMin, invMax: invIt.textMax,
        sentMin: bm && bm.textMin, sentMax: bm && bm.textMax,
        mid: m && m.id, text: m && m.text };
    })()`);
    ok('题库保存区间 4~6 并在「发出去」时带到题卡', bankFlow.bankMin === 4 && bankFlow.bankMax === 6 &&
      bankFlow.sentMin === 4 && bankFlow.sentMax === 6, bankFlow);
    ok('题库越界夹回 1~99；最少>最多时收拢到最少',
      bankFlow.badMin === 99 && bankFlow.badMax === 99 && bankFlow.invMin === 8 && bankFlow.invMax === 8, bankFlow);

    const echo = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.chat(cid).msgs = XZ.chat(cid).msgs.filter(function(m){
        return !(m.ask && m.ask.by === 'ta') && !(m.survey && m.survey.by === 'ta');
      });
      var m = XZ.push('me', '反问原题', { kind: 'ask', ask: {
        type: 'text', opts: null, optImgs: null, imgs: [], pickMax: null, satMax: null,
        textMin: 4, textMax: 6, status: 'answered', pickIdx: null, picksIdx: null,
        order: null, parts: ['文字卡01'], noAns: false, dueAt: 0
      } }, cid);
      XZ.askBackSet(100, cid); XZ.askSurveySet(0, cid); XZ.askEchoSet(100, cid);
      var orig = Math.random;
      var back = null;
      try {
        Math.random = function () { return 0; };
        back = XZ.Ask.maybeEchoBack(cid, m);
      } finally { Math.random = orig; XZ.askBackSet(0, cid); XZ.askEchoSet(0, cid); }
      var ba = back && back.ask;
      return { ok: !!back, type: ba && ba.type, min: ba && ba.textMin, max: ba && ba.textMax,
        by: ba && ba.by, changed: ba && ba.changed };
    })()`);
    ok('反问回来仍带原题的 4~6 区间', echo.ok && echo.type === 'text' && echo.min === 4 && echo.max === 6 &&
      echo.by === 'ta' && !echo.changed, echo);

    console.log('\n[E] 问卷：编辑器与作答都按区间');
    const svyUi = await ev(`(function(){
      XZ.Ask.close();
      XZ.Survey.close();
      XZ.Survey.open();
      var p = document.querySelector('#surveyPanel'), bd = p.querySelector('.sheet-bd');
      bd.querySelector('.svy-q [data-type="text"]').click();
      var sec = p.querySelector('.svy-q');
      var mi = sec.querySelector('.svy-textmin-in'), ma = sec.querySelector('.svy-textmax-in');
      var hint = (sec.querySelector('.svy-hint') || {}).textContent || '';
      var def = mi.value + '~' + ma.value;
      mi.value = '3'; mi.dispatchEvent(new Event('input', { bubbles: true }));
      ma.value = '5'; ma.dispatchEvent(new Event('input', { bubbles: true }));
      ma.dispatchEvent(new Event('change', { bubbles: true }));
      var draft1 = XZ.Survey.draftOf().qs[0];
      mi.value = '8'; mi.dispatchEvent(new Event('change', { bubbles: true }));
      var both1 = mi.value + '~' + ma.value;
      ma.value = '2'; ma.dispatchEvent(new Event('change', { bubbles: true }));
      var both2 = mi.value + '~' + ma.value;
      mi.value = '3'; mi.dispatchEvent(new Event('change', { bubbles: true }));
      ma.value = '5'; ma.dispatchEvent(new Event('change', { bubbles: true }));
      XZ.Survey.close(); XZ.Survey.open();
      var sec2 = document.querySelector('#surveyPanel .svy-q');
      var reopen = sec2.querySelector('.svy-textmin-in').value + '~' + sec2.querySelector('.svy-textmax-in').value;
      return { def: def, hint: hint, draftMin: draft1.textMin, draftMax: draft1.textMax,
        both1: both1, both2: both2, reopen: reopen };
    })()`);
    ok('问卷文字题多「回复字卡 最少~最多」一格，默认 1~2',
      svyUi.def === '1~2' && /随机抽几张字卡/.test(svyUi.hint), svyUi);
    ok('问卷改 3~5 写进草稿；最少最多互顶；重开回显',
      svyUi.draftMin === 3 && svyUi.draftMax === 5 && svyUi.both1 === '8~8' &&
      svyUi.both2 === '2~2' && svyUi.reopen === '3~5', svyUi);

    const svyRun = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      XZ.Survey.close();
      XZ.Survey.setDraft({ gap: 3600, unit: 's', qs: [
        { type: 'text', text: '问卷文字题：说一句', opts: [], max: 3, textMin: 3, textMax: 5 }
      ] });
      XZ.Survey.open();
      var p = document.querySelector('#surveyPanel');
      p.querySelector('#svyGo').click();
      var ms = XZ.chat(cid).msgs, m = null;
      for (var i = ms.length - 1; i >= 0; i--) if (ms[i] && ms[i].kind === 'survey' && ms[i].survey && ms[i].survey.by === 'me') { m = ms[i]; break; }
      if (!m) return { none: true };
      var q = m.survey.qs[0];
      var savedG = XZ.data.groups;
      XZ.data.groups = savedG.filter(function(g){ return g.id === window.__testGId; });
      var orig = Math.random;
      var ansHi = '', ansLo = '', ansMany = '';
      try {
        Math.random = function () { return 0.999999; };
        XZ.Survey.step(m, cid);
        ansHi = (m.survey.answers[0] || {}).text || '';
        Math.random = function () { return 0; };
        var m2 = XZ.push('me', '问卷 · 1 题：下限', { kind: 'survey', survey: {
          by: 'me', qs: [{ type: 'text', text: '下限题', opts: [], max: null, textMin: 3, textMax: 5 }],
          answers: [], status: 'waiting', noticed: false, gapMs: 3600
        } }, cid);
        XZ.Survey.step(m2, cid);
        ansLo = (m2.survey.answers[0] || {}).text || '';
        var m3 = XZ.push('me', '问卷 · 1 题：池子不够', { kind: 'survey', survey: {
          by: 'me', qs: [{ type: 'text', text: '池子不够', opts: [], max: null, textMin: 50, textMax: 60 }],
          answers: [], status: 'waiting', noticed: false, gapMs: 3600
        } }, cid);
        Math.random = function () { return 0; };
        XZ.Survey.step(m3, cid);
        ansMany = (m3.survey.answers[0] || {}).text || '';
      } finally {
        Math.random = orig;
        XZ.data.groups = savedG;
      }
      return { type: q.type, min: q.textMin, max: q.textMax, mid: m.id,
        ansHi: ansHi, ansLo: ansLo, ansMany: ansMany,
        hiN: (ansHi.match(/文字卡/g) || []).length,
        loN: (ansLo.match(/文字卡/g) || []).length,
        manyN: (ansMany.match(/文字卡/g) || []).length };
    })()`);
    ok('发出的问卷文字题带 textMin=3 / textMax=5', !svyRun.none && svyRun.type === 'text' &&
      svyRun.min === 3 && svyRun.max === 5, svyRun);
    ok('问卷作答按区间抽（0.999→5 张，0→3 张，池子不够抽满 12 张）',
      svyRun.hiN === 5 && svyRun.loN === 3 && svyRun.manyN === 12, svyRun);

    const hist = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var hs = XZ.askHistExport(cid, 'all');
      var b = XZ.askBankExport(cid, 'all');
      var hAsk = null, hSvy = null;
      (hs.records || []).forEach(function(r){
        if (r.kind === 'ask' && r.text === '反问原题') hAsk = r;
        if (r.kind === 'survey' && r.questions && r.questions.some(function(q){ return q.text === '问卷文字题：说一句'; })) hSvy = r;
      });
      var hq = hSvy && hSvy.questions.filter(function(q){ return q.text === '问卷文字题：说一句'; })[0];
      var bi = (b.items || []).filter(function(it){ return it.text === '题库文字题：今天最开心的事？'; })[0];
      return { askMin: hAsk && hAsk.textMin, askMax: hAsk && hAsk.textMax,
        svyMin: hq && hq.textMin, svyMax: hq && hq.textMax,
        bankMin: bi && bi.textMin, bankMax: bi && bi.textMax };
    })()`);
    ok('历史与题库导出都带区间', hist.askMin === 4 && hist.askMax === 6 &&
      hist.svyMin === 3 && hist.svyMax === 5 && hist.bankMin === 4 && hist.bankMax === 6, hist);

    console.log('\n[F] 窄屏 320：区间控件不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 2, mobile: true });
    const narrowAsk = await ev(`(function(){
      XZ.Survey.close();
      XZ.Ask.open();
      var bd = document.querySelector('#askPanel .sheet-bd');
      bd.querySelector('#askType [data-type="text"]').click();
      var box = bd.querySelector('#askTextBox');
      var r = box.getBoundingClientRect(), br = bd.getBoundingClientRect();
      var cr = bd.querySelector('#askOptsBox').getBoundingClientRect();
      return { boxSW: box.scrollWidth, boxCW: box.clientWidth,
        right: r.right, bdRight: br.right, optsRight: cr.right, vw: innerWidth };
    })()`);
    ok('320 宽出题卷的「回复字卡」区间格收在面板里不横溢',
      narrowAsk.boxSW <= narrowAsk.boxCW + 1 && narrowAsk.right <= narrowAsk.bdRight + 1 &&
      narrowAsk.optsRight <= narrowAsk.vw + 1, narrowAsk);
    const narrowSvy = await ev(`(function(){
      XZ.Ask.close();
      XZ.Survey.open();
      var p = document.querySelector('#surveyPanel'), bd = p.querySelector('.sheet-bd');
      p.querySelector('.svy-q [data-type="text"]').click();
      var sec = p.querySelector('.svy-q');
      var rng = sec.querySelector('.svy-textrange');
      var r = rng.getBoundingClientRect(), br = bd.getBoundingClientRect();
      return { sw: rng.scrollWidth, cw: rng.clientWidth, right: r.right, bdRight: br.right, vw: innerWidth };
    })()`);
    ok('320 宽问卷文字题的区间格收在面板里不横溢',
      narrowSvy.sw <= narrowSvy.cw + 1 && narrowSvy.right <= narrowSvy.bdRight + 1 &&
      narrowSvy.right <= narrowSvy.vw + 1, narrowSvy);
    await ev(`XZ.Survey.close(); true`);

    console.log('\n[G] 零异常');
    ok('控制台无异常', exceptions.length === 0, exceptions.slice(0, 3));

  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
