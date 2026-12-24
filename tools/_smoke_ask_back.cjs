/* ===========================================================
   _smoke_ask_back.cjs — 问答 · TA 反问我（2026-12-04 第二轮）
   跑法：node tools/_smoke_ask_back.cjs（自起 8823 server + 无头 Chrome）

   用户口径（五轮合起来）：
     · 「提问可能设计有概率被反问同样的问题」——TA 答完你的题，按概率把一道题问回你；
     · 「默认应该反问的全部没有勾选」→ 第五轮纠正：「默认情况下就是会触发……只有用户在
       禁用了历史记录里的问题之后，才会禁止选到它」——**默认全部可用，取消勾选才是禁用**；
     · 「全部已打勾的题目是有概率重复使用的，总之就是完全随机」——池里的题等概率、
       可重复，不做轮换；「可以设置完整的概率」——0~100 任意写；间隔默认关；
     · 「有些用户问的问题，里面的人称问的是联系人，怎么自动转换？」——名字自动换成
       「你 / 我」；「你 / 我」本身不用改（说话人换了自然反过来）；「他 / 她 / TA」
       给每题一枚开关；剩下的一律能在「改一句」里手写；
     · 卡面统一：「提问 · 单选」/「反问 · 单选」（自己发的卡不再只写「单选」）。

   量这些：
   1. 出厂：15%、权限在、读写口在；
   2. 默认全部可用（答过的单选/多选/文字题都在池里）；
   3. 取消勾选＝禁用；没答的永远不进；再勾回来＝恢复；
   4. 卡面：卷头「反问」、选项可点；历史副本只读；自己那张写「提问 · …」；
   5. 概率 100：答完就反问、来源对得上、已有待答不叠第二张；
   6. 点选项作答（单选 / 多选）＋ TA 补一句；文字题写一句；
   7. 反向：概率 0 / 权限关 / 全部禁用 → 都不反问；
   8. 人称转换：联系人名→你、我的昵称→我、「你/我」不动、「他/她」开关、
      「其他」不被误换、手改优先；反问卡真的按换好的句子与选项发；
   9. 提问记录页：默认全勾、取消即禁用、全选/清空、任意概率、预览、就地改一句；
   10. 回复设置「主动」组那一行；11. 零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8823;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-back-' + Date.now());
const VW = 430, VH = 920;
const LONG_ANS = '今天挺好的，见了朋友，还去吃了碗热汤面，晚上准备早点睡。';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => {
          try { res(JSON.parse(s)); } catch (e) { rej(e); }
        });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let token = '';
    const nav = async () => {
      token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ab=' + token + '#/home' });
      for (let i = 0; i < 90; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const dismissHello = async () => {
      for (let i = 0; i < 40; i++) {
        const st = await ev(`(function(){
          var h = document.querySelector('.hello');
          if (!h) return 'none';
          var b = h.querySelector('.hello-ok');
          if (b) { b.click(); return 'clicked'; }
          return 'wait';
        })()`);
        if (st === 'clicked' || st === 'none') break;
        await sleep(120);
      }
      await sleep(500);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await dismissHello();
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.rnOn = false; s.asChat.on = false;
      XZ.giftAutoTry = function(){};
      XZ.takeoutAutoTry = function(){};
      XZ.bubbleMedia = function(){ return null; };
      XZ.tsAttach = function(){ return null; };
      XZ.pick = function(){ return ''; };   /* TA 补一句走白话兜底，量具好认 */
      XZ.touch();
      return true;
    })()`);

    const cid = await ev(`XZ.contactId()`);
    /* 本支只量单题反问：把「TA 出问卷」关掉，免得 10% 概率插一份问卷进来
       （第六轮起 judge() 先掷问卷、没中再掷单题）；换题型也关掉，
       本支按原题型断言，换题型另有 _smoke_ask_bank 守。 */
    await ev(`XZ.askSurveySet(0); XZ.askTypesSet(XZ.contactId(),{on:false,text:0,single:0}); XZ.askAnsTypesSet(XZ.contactId(),{on:false}); true`);
    const mkAsk = async (text, type, opts, mode) => ev(`(function(){
      var a = {
        type: ${JSON.stringify(type)}, opts: ${JSON.stringify(opts)}, optImgs: null, imgs: [],
        pickMax: ${JSON.stringify(type)} === 'multi' ? 3 : null,
        status: ${JSON.stringify(mode)} === 'waiting' ? 'waiting' : 'answered',
        pickIdx: ${JSON.stringify(type)} === 'multi' ? null : 0,
        picksIdx: ${JSON.stringify(type)} === 'multi' ? [0, 1] : null,
        order: null, parts: null, noAns: false, dueAt: 0
      };
      var m = XZ.push('me', ${JSON.stringify(text)}, { kind: 'ask', ask: a });
      XZ.touch();
      return m.id;
    })()`);
    const mkTa = async (text, type, opts) => ev(`(function(){
      var m = XZ.push('ta', ${JSON.stringify(text)}, { kind: 'ask', ask: {
        type: ${JSON.stringify(type)}, opts: ${JSON.stringify(opts)}, optImgs: null, imgs: [],
        pickMax: ${JSON.stringify(type)} === 'multi' ? 2 : null,
        status: 'waiting', by: 'ta', src: '',
        pickIdx: null, picksIdx: null, order: null, parts: null, noAns: false, dueAt: 0
      } });
      XZ.touch();
      return m.id;
    })()`);
    const msgOf = (mid) => ev(`(function(){
      var out = null;
      (XZ.chat(XZ.contactId()).msgs || []).forEach(function (x) { if (x.id === ${JSON.stringify(mid)}) out = x; });
      return out;
    })()`);
    const askCount = () => ev(`XZ.chat(XZ.contactId()).msgs.filter(function(m){ return m.kind === 'ask' && m.ask && m.ask.by === 'ta'; }).length`);
    const clearPending = () => ev(`(function(){
      XZ.chat().msgs.forEach(function(m){ if (m.kind==='ask' && m.ask && m.ask.by==='ta' && m.ask.status==='waiting') {
        m.ask.status='answered'; m.ask.pickIdx=0; } });
      XZ.touch();
    })()`);
    const itemByText = (txt) => `(function(){
      var items = document.querySelectorAll('#askHistList .dvhist-item');
      for (var i=0;i<items.length;i++){ var q=items[i].querySelector('.dvhist-q');
        if (q && q.textContent.indexOf(${JSON.stringify(txt)}) >= 0) return items[i]; }
      return null;
    })()`;

    console.log('\n=== 问答 · TA 反问我 ===');

    /* ---------- [1] 出厂 ---------- */
    console.log('\n[1] 出厂：概率、权限、读写口');
    ok('出厂概率 15', (await ev(`XZ.askBackPct()`)) === 15, String(await ev(`XZ.askBackPct()`)));
    ok('权限行在（perm.askBack 出厂开）', (await ev(`XZ.PERMS.some(function(m){return m.id==='askBack';}) && XZ.permOn('askBack')`)) === true);
    ok('读写口在', (await ev(`typeof XZ.Ask.answer==='function' && typeof XZ.askBackPool==='function' && typeof XZ.askBackMark==='function' && typeof XZ.askBackMarkAll==='function' && typeof XZ.askBackSay==='function' && typeof XZ.askBackTextSet==='function'`)) === true);

    /* ---------- [2] 默认全部可用 ---------- */
    console.log('\n[2] 默认全部可用（不用先勾）');
    const idChoice = await mkAsk('池子-单选', 'choice', ['嗯', '没有'], 'answered');
    const idMulti = await mkAsk('池子-多选', 'multi', ['甲', '乙', '丙'], 'answered');
    const idText = await mkAsk('池子-文字题', 'text', null, 'answered');
    const idWait = await mkAsk('池子-还在等', 'choice', ['a', 'b'], 'waiting');
    await sleep(120);
    let poolIds = await ev(`XZ.askBackPool().map(function(m){ return m.id; })`);
    ok('默认把答过的单选/多选/文字题都放进池',
      poolIds.indexOf(idChoice) >= 0 && poolIds.indexOf(idMulti) >= 0 && poolIds.indexOf(idText) >= 0,
      JSON.stringify(poolIds));
    ok('还没答的题不进池', poolIds.indexOf(idWait) < 0);
    /* 这一张只当「没答」样本：改成 noans，免得 sweep 到点把它答了，
       后面的池子数悄悄 +1（量具偶发红的真因就是它，2026-12-04 第七轮）。 */
    await ev(`(function(){
      var m=XZ.chat().msgs.filter(function(x){return x.id===${JSON.stringify(idWait)}})[0];
      if (m && m.ask) m.ask.status='noans';
      XZ.touch();
      return true;
    })()`);
    ok('消息上没有禁用标记（默认可用）', (await ev(`(function(){
      var out=[]; XZ.chat().msgs.forEach(function(m){ if(m.kind==='ask'&&m.ask&&m.ask.by!=='ta') out.push(m.ask.backOn !== false); });
      return out.length > 0 && out.every(function(v){ return v === true; });
    })()`)) === true);

    /* ---------- [3] 取消勾选＝禁用这一道 ---------- */
    console.log('\n[3] 取消勾选才退出；没答的永远不进');
    await ev(`XZ.askBackMark(XZ.contactId(), ${JSON.stringify(idChoice)}, false)`);
    ok('取消勾选＝禁用这一道', (await ev(`XZ.askBackPool().some(function(m){return m.id===${JSON.stringify(idChoice)}})`)) === false);
    ok('禁用写在消息上（backOn=false）', (await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(idChoice)})m=x;});
      return !!m && m.ask.backOn === false;
    })()`)) === true);
    await ev(`XZ.askBackMark(XZ.contactId(), ${JSON.stringify(idChoice)}, true)`);
    ok('再勾回来＝回到默认可用', (await ev(`XZ.askBackPool().some(function(m){return m.id===${JSON.stringify(idChoice)}})`)) === true);
    ok('取消勾选不删消息上的手改 / 他她开关', (await ev(`(function(){
      var m=null; XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(idChoice)})m=x;});
      return !!m && m.ask.backText === undefined && m.ask.backHe === undefined && m.ask.backOn !== false;
    })()`)) === true);

    /* ---------- [4] 卡面 ---------- */
    console.log('\n[4] 反问卡卡面：卷头「反问」、选项可点；历史副本只读');
    const taId = await mkTa('卡面-单选', 'choice', ['一', '二']);
    const htmlLive = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(taId)})m=x;});return XZ.Ask.render(m);})()`);
    ok('卷头写「反问 · 单选」', htmlLive.indexOf('反问 ·') >= 0, htmlLive.slice(0, 120));
    const mineHtml = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(idChoice)})m=x;});return XZ.Ask.render(m);})()`);
    ok('自己的卡卷头写「提问 · 单选」（两边格式统一）', mineHtml.indexOf('提问 · 单选') >= 0, mineHtml.slice(0, 120));
    ok('单选答完写「TA 选的」（不是 TA 抽的）',
      mineHtml.indexOf('TA 选的') >= 0 && mineHtml.indexOf('TA 抽的') < 0, mineHtml.slice(0, 200));
    const multiHtml = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(idMulti)})m=x;});return XZ.Ask.render(m);})()`);
    ok('多选答完写「TA 勾的 N 项」（不是 TA 抽的）',
      multiHtml.indexOf('TA 勾的 2 项') >= 0 && multiHtml.indexOf('TA 抽的') < 0, multiHtml.slice(0, 200));
    ok('选项是按钮且带 data-ask-pick', htmlLive.indexOf('<button type="button" data-ask-pick="0"') >= 0);
    ok('还在等时写「等你答」', htmlLive.indexOf('等你答') >= 0);
    const htmlRo = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(taId)})m=x;});return XZ.Ask.render(m, true);})()`);
    ok('历史只读副本没有作答钩子', htmlRo.indexOf('data-ask-pick') < 0 && htmlRo.indexOf('去聊天里回答') >= 0);

    /* ---------- [5] 概率 100：答完就反问 ---------- */
    console.log('\n[5] 概率 100：TA 答完就反问；已有待答卡不叠');
    await ev(`XZ.Ask.answer(XZ.contactId(), ${JSON.stringify(taId)}, [0])`);
    await sleep(120);
    await ev(`XZ.askBackSet(100); XZ.askBackMarkAll(XZ.contactId(), false)`);
    const beforeN = await askCount();
    const srcId = await mkAsk('触发-这道会被问回来', 'choice', ['好', '不好'], 'waiting');
    await ev(`XZ.askBackMark(XZ.contactId(), ${JSON.stringify(srcId)}, true)`);
    await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(srcId)})m=x;});m.ask.dueAt=Date.now()-1;XZ.Ask.sweep();})()`);
    await sleep(150);
    ok('答完之后多了一张 TA 的题卡', (await askCount()) === beforeN + 1, 'before=' + beforeN + ' after=' + await askCount());
    const backCard = await ev(`(function(){
      var out = null;
      XZ.chat().msgs.forEach(function(m){ if (m.kind==='ask' && m.ask && m.ask.by==='ta' && m.ask.status==='waiting') out = m; });
      return out ? { id:out.id, text:out.text, from:out.from, src:out.ask.src, n:(out.ask.opts||[]).length } : null;
    })()`);
    ok('反问卡来自我发的那一道（题面与来源对得上）',
      !!backCard && backCard.from === 'ta' && backCard.text === '触发-这道会被问回来' && backCard.n === 2,
      JSON.stringify(backCard));
    ok('来源记的是那道题的消息 id', !!backCard && backCard.src === srcId, JSON.stringify(backCard && backCard.src));
    const beforeN2 = await askCount();
    const src2 = await mkAsk('触发-第二道', 'choice', ['x', 'y'], 'waiting');
    await ev(`XZ.askBackMark(XZ.contactId(), ${JSON.stringify(src2)}, true)`);
    await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(src2)})m=x;});m.ask.dueAt=Date.now()-1;XZ.Ask.sweep();})()`);
    await sleep(120);
    ok('反向：已有待答的反问卡时不再叠第二张', (await askCount()) === beforeN2);

    /* ---------- [6] 点选作答 ---------- */
    console.log('\n[6] 点选项作答：单选 + TA 补一句');
    const taBefore = await ev(`XZ.chat().msgs.filter(function(m){return m.from==='ta' && (!m.kind || m.kind==='') }).length`);
    const clicked = await ev(`(function(){
      var b = document.querySelector('.msg[data-mid=' + JSON.stringify(${JSON.stringify(backCard.id)}) + '] [data-ask-pick="1"]');
      if (!b) return false; b.click(); return true;
    })()`);
    ok('点了第 2 个选项', clicked === true);
    await sleep(160);
    const ans1 = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(backCard.id)})m=x;});return m&&m.ask?{st:m.ask.status,pick:m.ask.pickIdx}:null;})()`);
    ok('落成 answered + pickIdx=1', !!ans1 && ans1.st === 'answered' && ans1.pick === 1, JSON.stringify(ans1));
    const ansTxt = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(backCard.id)})m=x;});return XZ.Ask.ansText(m);})()`);
    ok('摘要写「你选了「y」」', ansTxt.indexOf('你选了') === 0, ansTxt);
    const ansHtml = await ev(`(function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id===${JSON.stringify(backCard.id)})m=x;});return XZ.Ask.render(m);})()`);
    ok('卡面翻成「你选的」且不再可点', ansHtml.indexOf('你选的') >= 0 && ansHtml.indexOf('data-ask-pick') < 0, ansHtml.slice(0, 100));
    let reacted = false;
    for (let i = 0; i < 30; i++) {
      const n = await ev(`XZ.chat().msgs.filter(function(m){return m.from==='ta' && (!m.kind || m.kind==='') }).length`);
      if (n > taBefore) { reacted = true; break; }
      await sleep(150);
    }
    ok('答完 TA 补了一句（900~2500ms）', reacted, 'taBefore=' + taBefore);

    console.log('\n[6b] 多选：勾两枚 → 「就这些」');
    const taMultiId = await mkTa('多选-你选哪几个', 'multi', ['甲', '乙', '丙']);
    await sleep(120);
    const sel = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid=' + JSON.stringify(${JSON.stringify(taMultiId)}) + ']');
      if (!row) return null;
      var ts = row.querySelectorAll('[data-ask-toggle]');
      ts[0].click(); ts[2].click();
      var okBtn = row.querySelector('[data-ask-ok]');
      return { n: row.querySelectorAll('.askc-opt.is-pick').length, dis: okBtn ? okBtn.disabled : null,
               label: okBtn ? okBtn.textContent : '' };
    })()`);
    ok('勾了两枚、确认键可用', !!sel && sel.n === 2 && sel.dis === false, JSON.stringify(sel));
    ok('确认键报数', !!sel && sel.label.indexOf('2') >= 0, JSON.stringify(sel));
    const multiAns = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid=' + JSON.stringify(${JSON.stringify(taMultiId)}) + ']');
      row.querySelector('[data-ask-ok]').click();
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(taMultiId)}) m = x; });
      return m && m.ask ? { st:m.ask.status, picks:m.ask.picksIdx } : null;
    })()`);
    ok('落成 answered + picksIdx=[0,2]', !!multiAns && multiAns.st === 'answered' &&
      JSON.stringify(multiAns.picks) === JSON.stringify([0, 2]), JSON.stringify(multiAns));

    /* ---------- [6c] 文字题反问：卡里写一句 ---------- */
    console.log('\n[6c] 文字题反问：卡里写一句');
    await clearPending();
    const idTextQ = await mkAsk('今天过得怎么样?', 'text', null, 'answered');
    await ev(`XZ.askBackMarkAll(XZ.contactId(), false); XZ.askBackMark(XZ.contactId(), ${JSON.stringify(idTextQ)}, true)`);
    await sleep(120);
    const textTry = await ev(`XZ.askBackTry()`);
    ok('试一个能抽到文字题', !!textTry && textTry.ok === true && textTry.text === '今天过得怎么样?', JSON.stringify(textTry));
    const textTa = await ev(`(function(){
      var out = null;
      XZ.chat().msgs.forEach(function(m){ if (m.kind==='ask' && m.ask && m.ask.by==='ta' && m.ask.src===${JSON.stringify(idTextQ)}) out = m; });
      return out ? { id:out.id, type:out.ask.type, myText:out.ask.myText, st:out.ask.status } : null;
    })()`);
    ok('反问卡是文字题、等着你写', !!textTa && textTa.type === 'text' && textTa.myText === '' && textTa.st === 'waiting',
      JSON.stringify(textTa));
    const textHtml = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(textTa.id)}) m = x; });
      return XZ.Ask.render(m);
    })()`);
    ok('卡面有输入框与「答」', textHtml.indexOf('data-ask-text') >= 0 && textHtml.indexOf('data-ask-send') >= 0,
      textHtml.slice(0, 140));
    /* 真 DOM：写一句、点「答」 */
    const typed = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid=' + JSON.stringify(${JSON.stringify(textTa.id)}) + ']');
      if (!row) return null;
      var ta = row.querySelector('[data-ask-text]');
      ta.value = ${JSON.stringify(LONG_ANS)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      var btn = row.querySelector('[data-ask-send]');
      var dis = btn.disabled;
      var draft = XZ.Ask.textDraft(${JSON.stringify(textTa.id)});
      btn.click();
      return { dis: dis, draft: draft };
    })()`);
    ok('写字后「答」可用、草稿记下', !!typed && typed.dis === false &&
      String(typed.draft || '').indexOf('今天挺好的') >= 0, JSON.stringify(typed));
    await sleep(160);
    const textAns = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(textTa.id)}) m = x; });
      return m && m.ask ? { st:m.ask.status, myText:m.ask.myText } : null;
    })()`);
    ok('落成 answered + myText', !!textAns && textAns.st === 'answered' &&
      textAns.myText === LONG_ANS, JSON.stringify(textAns));
    const textAnsTxt = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(textTa.id)}) m = x; });
      return XZ.Ask.ansText(m);
    })()`);
    ok('摘要写「你写了…」且长答案整句不截断', textAnsTxt === '你写了「' + LONG_ANS + '」', textAnsTxt);
    const textAnsHtml = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(textTa.id)}) m = x; });
      return XZ.Ask.render(m);
    })()`);
    ok('卡面翻成「你写的」且整句写全（不再截 16 字）', textAnsHtml.indexOf('你写的') >= 0 &&
      textAnsHtml.indexOf(LONG_ANS) >= 0 && textAnsHtml.indexOf('data-ask-text') < 0, textAnsHtml.slice(0, 200));
    /* 历史只读：再摆一张待答文字卡，展开后不能写 */
    const taTextWait = await ev(`(function(){
      var m = XZ.push('ta', '文字题-等你答', { kind:'ask', ask:{ type:'text', opts:null, optImgs:null, imgs:[],
        pickMax:null, status:'waiting', by:'ta', src:'', myText:'',
        pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0 } });
      XZ.touch(); return m.id;
    })()`);
    const textRo = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if (x.id === ${JSON.stringify(taTextWait)}) m = x; });
      var h = XZ.Ask.render(m, true);
      return { text: h.indexOf('data-ask-text') < 0 && h.indexOf('data-ask-send') < 0, note: h.indexOf('去聊天里回答') >= 0 };
    })()`);
    ok('历史副本里的文字卡只读', !!textRo && textRo.text && textRo.note, JSON.stringify(textRo));

    /* ---------- [7] 反向 ---------- */
    console.log('\n[7] 反向：概率 0 / 权限关 / 一个都没勾');
    await clearPending();
    const pushWait = (txt, check) => ev(`(function(){
      var m = XZ.push('me', ${JSON.stringify(txt)}, { kind:'ask', ask:{ type:'choice', opts:['a','b'], optImgs:null, imgs:[],
        pickMax:null, status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false,
        backOn: ${check ? 'true' : 'false'}, dueAt:Date.now()-1 } });
      return m.id;
    })()`);
    const n0 = await askCount();
    await ev(`XZ.askBackSet(0)`);
    await pushWait('反向-概率0', true); await ev(`XZ.Ask.sweep()`); await sleep(100);
    ok('概率 0：不反问', (await askCount()) === n0);
    await ev(`XZ.askBackSet(100); XZ.permSet('askBack', false, XZ.contactId())`);
    await pushWait('反向-权限关', true); await ev(`XZ.Ask.sweep()`); await sleep(100);
    ok('权限关：不反问', (await askCount()) === n0);
    await ev(`XZ.permSet('askBack', true, XZ.contactId()); XZ.askBackMarkAll(XZ.contactId(), false)`);
    await pushWait('反向-没勾', false); await ev(`XZ.Ask.sweep()`); await sleep(100);
    ok('一个都没勾：不反问', (await askCount()) === n0);
    ok('池子确实是空的', (await ev(`XZ.askBackPool().length`)) === 0);

    /* ---------- [7b] 最短间隔（默认关） ---------- */
    console.log('\n[7b] 最短间隔：默认关；开了才管自动反问');
    const gap0 = await ev(`XZ.askBackGap()`);
    ok('默认关、出厂 30 分钟', gap0.on === false && gap0.min === 30, JSON.stringify(gap0));
    await ev(`XZ.askBackGapSet(XZ.contactId(), true, 30)`);
    ok('开了报 30 分钟', (await ev(`XZ.askBackGap()`)).on === true && (await ev(`XZ.askBackGap()`)).min === 30);
    await ev(`XZ.askBackMarkAll(XZ.contactId(), false); XZ.askBackSet(100)`);
    const nG0 = await askCount();
    await pushWait('间隔-第一道', true);
    await ev(`XZ.Ask.sweep()`); await sleep(120);
    ok('间隔没到：自动反问被挡下', (await askCount()) === nG0);
    /* 把已有反问卡都往前挪 31 分钟 */
    await ev(`(function(){
      XZ.chat().msgs.forEach(function(m){ if (m.kind==='ask' && m.ask && m.ask.by==='ta') m.t = Date.now() - 31*60000; });
      XZ.touch();
    })()`);
    await pushWait('间隔-到点', true);
    await ev(`XZ.Ask.sweep()`); await sleep(120);
    ok('过了间隔：照常反问', (await askCount()) === nG0 + 1);
    await clearPending();
    const gTry = await ev(`XZ.askBackTry()`);
    ok('「试一个」不受间隔管', !!gTry && gTry.ok === true, JSON.stringify(gTry));
    await ev(`XZ.askBackGapSet(XZ.contactId(), false, 30)`);
    ok('关掉后回到不设隔', (await ev(`XZ.askBackGap()`)).on === false);

    /* ---------- [8] 人称转换 ---------- */
    console.log('\n[8] 人称：名字→你/我、「你/我」不动、「他/她」开关、手改优先');
    await ev(`(function(){
      var c = XZ.contact(XZ.contactId());
      c.name = '那刻夏'; c.me = { name: '小明' };
      XZ.touch(); return true;
    })()`);
    const idNamed = await mkAsk('那刻夏喜欢小明吗?', 'choice', ['那刻夏', '小明', '别人'], 'answered');
    const idDirect = await mkAsk('你在叫我小猫咪?', 'choice', ['嗯', '没有'], 'answered');
    const idHe = await mkAsk('他今天开心吗?', 'choice', ['开心', '不开心'], 'answered');
    const idOther = await mkAsk('其他人都到了吗?', 'choice', ['到了', '没到'], 'answered');
    const idEdit = await mkAsk('今晚吃什么?', 'choice', ['面', '饭'], 'answered');
    await sleep(120);
    const say = (mid) => ev(`XZ.askBackSay(XZ.contactId(), ${JSON.stringify(mid)})`);
    ok('联系人名 → 你；我的昵称 → 我', (await say(idNamed)) === '你喜欢我吗?', await say(idNamed));
    ok('「你 / 我」原样不动（说话人换了自然反过来）', (await say(idDirect)) === '你在叫我小猫咪?', await say(idDirect));
    ok('「他/她」默认不动', (await say(idHe)) === '他今天开心吗?', await say(idHe));
    await ev(`XZ.askBackTextSet(XZ.contactId(), ${JSON.stringify(idHe)}, '', true)`);
    ok('勾了「他/她指 TA」→ 你', (await say(idHe)) === '你今天开心吗?', await say(idHe));
    ok('「其他」不被误换', (await ev(`XZ.askBackTextSet(XZ.contactId(), ${JSON.stringify(idOther)}, '', true)`)) === true &&
      (await say(idOther)) === '其他人都到了吗?', await say(idOther));
    await ev(`XZ.askBackTextSet(XZ.contactId(), ${JSON.stringify(idEdit)}, '今天吃什么?', false)`);
    ok('手改优先（空 / 自动同句才算恢复自动）', (await say(idEdit)) === '今天吃什么?', await say(idEdit));
    /* 真发一张：只勾这一道，反问卡照着换好的句子与选项发 */
    await clearPending();
    await ev(`XZ.askBackMarkAll(XZ.contactId(), false)`);
    await ev(`XZ.askBackMark(XZ.contactId(), ${JSON.stringify(idNamed)}, true); XZ.askBackSet(100)`);
    const src3 = await pushWait('人称-触发用', false);
    await ev(`XZ.Ask.sweep()`); await sleep(150);
    const namedCard = await ev(`(function(){
      var out=null; XZ.chat().msgs.forEach(function(m){ if(m.kind==='ask'&&m.ask&&m.ask.by==='ta'&&m.ask.status==='waiting') out=m; });
      return out ? { text:out.text, opts:out.ask.opts } : null;
    })()`);
    ok('反问卡题面换成「你喜欢我吗?」', !!namedCard && namedCard.text === '你喜欢我吗?', JSON.stringify(namedCard));
    ok('选项也跟着换（那刻夏→你、小明→我）', !!namedCard && JSON.stringify(namedCard.opts) === JSON.stringify(['你', '我', '别人']),
      JSON.stringify(namedCard && namedCard.opts));

    /* ---------- [8b] 称呼：自动识别 / 手动设置 ---------- */
    console.log('\n[8b] 称呼：自动识别 / 手动设置两种模式');
    const nm0 = await ev(`XZ.askBackNames()`);
    ok('默认自动识别：联系人名 + 我的昵称', nm0.mode === 'auto' &&
      nm0.ta.indexOf('那刻夏') >= 0 && nm0.me.indexOf('小明') >= 0, JSON.stringify(nm0));
    const idAlias = await mkAsk('夏夏喜欢小明吗?', 'choice', ['夏夏', '小明', '别人'], 'answered');
    const idNewName = await mkAsk('小夏今天在吗?', 'choice', ['在', '不在'], 'answered');
    await sleep(120);
    ok('加外号「夏夏」', (await ev(`XZ.askBackNameAdd(XZ.contactId(),'ta','夏夏')`)).ok === true);
    ok('外号也认（夏夏 → 你）', (await say(idAlias)) === '你喜欢我吗?', await say(idAlias));
    ok('同一个词不能两边都加', (await ev(`XZ.askBackNameAdd(XZ.contactId(),'me','夏夏')`)).why === 'dup');
    /* 切手动：自动认到的名字会铺进列表，能删 */
    await ev(`XZ.askBackNamesMode(XZ.contactId(),'manual')`);
    const nmM = await ev(`XZ.askBackNames()`);
    ok('切手动：自动认到的名字铺进列表', nmM.mode === 'manual' &&
      nmM.ta.indexOf('那刻夏') >= 0 && nmM.ta.indexOf('夏夏') >= 0, JSON.stringify(nmM));
    await ev(`XZ.askBackNameDel(XZ.contactId(),'ta','那刻夏')`);
    ok('手动模式删掉「那刻夏」＝不再换', (await say(idNamed)) === '那刻夏喜欢我吗?', await say(idNamed));
    ok('列表里留下的「夏夏」照换', (await say(idAlias)) === '你喜欢我吗?', await say(idAlias));
    await ev(`XZ.askBackNamesMode(XZ.contactId(),'auto')`);
    ok('切回自动：现在的名字又认了', (await say(idNamed)) === '你喜欢我吗?', await say(idNamed));
    /* 手动 + 列表空 = 一个字都不换 */
    await ev(`XZ.askBackNamesMode(XZ.contactId(),'manual')`);
    await ev(`(function(){
      ['那刻夏','夏夏'].forEach(function(n){ XZ.askBackNameDel(XZ.contactId(),'ta',n); });
      ['小明'].forEach(function(n){ XZ.askBackNameDel(XZ.contactId(),'me',n); });
    })()`);
    ok('手动模式列表空＝一个字都不换', (await say(idNamed)) === '那刻夏喜欢小明吗?', await say(idNamed));
    /* 自动模式跟着「现在的名字」走（改名即生效，不用重设） */
    await ev(`XZ.askBackNamesMode(XZ.contactId(),'auto'); XZ.contact(XZ.contactId()).name='小夏'; XZ.touch()`);
    ok('自动模式改名即生效', (await say(idNewName)) === '你今天在吗?', await say(idNewName));
    /* 还原，后面历史页用 */
    await ev(`XZ.contact(XZ.contactId()).name='那刻夏'; XZ.touch()`);

    /* ---------- [9] 提问记录页 ---------- */
    console.log('\n[9] 提问记录页：默认全勾、取消即禁用、全选/清空、任意概率、预览、改一句');
    await ev(`XZ.askBackMarkAll(XZ.contactId(), true); XZ.closeSheet()`);
    await sleep(150);
    await ev(`XZ.askBackSet(15); XZ.Ask.history()`);
    await sleep(450);
    const longRow = await ev(`(function(){
      var rows = document.querySelectorAll('#askHistList .dvhist-tx');
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].textContent.indexOf(${JSON.stringify('你写了「' + LONG_ANS + '」')}) >= 0) {
          var cs = getComputedStyle(rows[i]);
          return { found: true, text: rows[i].textContent, clamp: cs.webkitLineClamp || cs.lineClamp || 'none',
            disp: cs.display, ov: cs.overflow };
        }
      }
      return { found: false };
    })()`);
    ok('提问记录里文字答案整句写全（不再截 16/22 字，也去掉两行 clamp）',
      longRow.found === true && longRow.text === '你写了「' + LONG_ANS + '」' &&
      longRow.clamp === 'none' && longRow.ov !== 'hidden' && longRow.disp !== '-webkit-box', longRow);
    ok('页顶有「TA 反问我」开关（开着）',
      (await ev(`!!document.querySelector('#askhBack') && document.querySelector('#askhBack').checked`)) === true);
    ok('默认全部勾上', (await ev(`(function(){
      var cbs=document.querySelectorAll('#askHistList input[data-back]');
      if (!cbs.length) return false;
      return Array.prototype.every.call(cbs, function(c){ return c.checked; });
    })()`)) === true);
    await sleep(200);
    const poolAll0 = await ev(`XZ.askBackPool().length`);
    ok('页顶报「已勾 N / N」', (await ev(`document.querySelector('#askhBackCnt').textContent.indexOf('已勾 ${poolAll0} / ${poolAll0}') === 0`)) === true,
      await ev(`document.querySelector('#askhBackCnt').textContent`));
    ok('三档快捷 ＋ 任意概率输入框都在', (await ev(`document.querySelectorAll('#askhBackSeg [data-p]').length === 3 && !!document.querySelector('#askhBackPct')`)) === true);
    /* 取消一道＝禁用 */
    const firstCbId = await ev(`(function(){
      var items=document.querySelectorAll('#askHistList .dvhist-item');
      for (var i=0;i<items.length;i++){ var cb=items[i].querySelector('input[data-back]'); if (cb) { cb.click(); return cb.getAttribute('data-back'); } }
      return '';
    })()`);
    const firstCb = !!firstCbId;
    await sleep(150);
    ok('点方勾＝禁用这一道（池子少一道）', firstCb === true && (await ev(`XZ.askBackPool().length`)) === poolAll0 - 1,
      'pool=' + await ev(`XZ.askBackPool().length`));
    ok('页顶报数跟着走', (await ev(`document.querySelector('#askhBackCnt').textContent.indexOf('已勾 ${poolAll0 - 1}') === 0`)) === true,
      await ev(`document.querySelector('#askhBackCnt').textContent`));
    /* 认准刚才禁用那一道再点回来：别扫「第一条没勾的」——列表重画/顺序变化时
       会点到别的行（偶发假红，112 里掉 1 的就是它）。 */
    const backUi = await ev(`(function(){
      var cb=document.querySelector('input[data-back="'+${JSON.stringify(firstCbId)}+'"]');
      if (cb) cb.click();
      return cb ? { found:true, checked:cb.checked } : { found:false };
    })()`);
    await sleep(250);
    const poolBack = await ev(`XZ.askBackPool().length`);
    ok('再点一下＝恢复可用', poolBack === poolAll0,
      JSON.stringify({ id:firstCbId, backUi:backUi, poolBack:poolBack, want:poolAll0 }));
    /* 全选 / 清空 */
    await ev(`document.querySelector('[data-backall="1"]').click()`); await sleep(200);
    const poolAll = await ev(`XZ.askBackPool().length`);
    ok('全选＝所有能反问的都进池', poolAll >= 4, String(poolAll));
    await ev(`document.querySelector('[data-backall="0"]').click()`); await sleep(200);
    ok('清空＝一个不剩', (await ev(`XZ.askBackPool().length`)) === 0);
    /* 任意概率 */
    await ev(`(function(){var i=document.querySelector('#askhBackPct'); i.value=37; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(150);
    ok('任意概率 37 写进这一位', (await ev(`XZ.askBackPct()`)) === 37, String(await ev(`XZ.askBackPct()`)));
    ok('37 时不亮三档任何一枚', (await ev(`!document.querySelector('#askhBackSeg [data-p].on')`)) === true);
    await ev(`document.querySelector('#askhBackSeg [data-p="15"]').click()`); await sleep(120);
    ok('点「偶尔」回到 15', (await ev(`XZ.askBackPct()`)) === 15);
    /* 预览 ＋ 就地改一句 */
    await ev(`(function(){
      var el = ${itemByText('那刻夏喜欢小明吗')};
      if (el) el.querySelector('[data-exp]').click();
    })()`);
    await sleep(200);
    ok('摊开后写「反问时会问」并换好人称', (await ev(`(function(){
      var el = ${itemByText('那刻夏喜欢小明吗')};
      var t = el && el.querySelector('.askh-say-t');
      return !!t && t.textContent === '你喜欢我吗?';
    })()`)) === true, await ev(`(function(){var el=${itemByText('那刻夏喜欢小明吗')};var t=el&&el.querySelector('.askh-say-t');return t&&t.textContent;})()`));
    await ev(`(function(){var el=${itemByText('那刻夏喜欢小明吗')}; el.querySelector('[data-backed]').click(); return true;})()`);
    await sleep(150);
    ok('点「改一句」就地摊开改写区（不是新弹层）',
      (await ev(`(function(){var el=${itemByText('那刻夏喜欢小明吗')}; var e=el.querySelector('.askh-say-edit'); return !!e && !e.hidden && !document.querySelector('.sheet .askh-edit');})()`)) === true);
    await ev(`(function(){
      var el = ${itemByText('那刻夏喜欢小明吗')};
      el.querySelector('.askh-say-edit textarea').value = '换个问法?';
      el.querySelector('[data-edit-save]').click();
      return true;
    })()`);
    await sleep(250);
    ok('存下后反问用这一句', (await say(idNamed)) === '换个问法?', await say(idNamed));
    ok('行上标「已改」', (await ev(`(function(){
      var el = ${itemByText('那刻夏喜欢小明吗')};
      return !!el && !!el.querySelector('.askh-say-b');
    })()`)) === true);
    /* 「他/她」开关在改写区里能改 */
    await ev(`(function(){var el=${itemByText('其他人都到了吗')}; el.querySelector('[data-exp]').click();})()`);
    await sleep(200);
    await ev(`(function(){var el=${itemByText('其他人都到了吗')}; el.querySelector('[data-backed]').click();})()`);
    await sleep(150);
    await ev(`(function(){
      var el=${itemByText('其他人都到了吗')};
      var cb=el.querySelector('[data-edit-he]'); cb.click();
      return true;
    })()`);
    await sleep(120);
    ok('勾「他/她指 TA」不动「其他」', (await ev(`(function(){
      var el=${itemByText('其他人都到了吗')};
      return el.querySelector('.askh-say-edit textarea').value === '其他人都到了吗?';
    })()`)) === true);
    /* TA 问回来的行：标签、无勾、只读副本。
       TA 那张卡的题面是换好的「你喜欢我吗?」；我自己的源题题面还是原名。 */
    ok('TA 发来的题卡行标「反问」', (await ev(`(function(){
      var tags = Array.prototype.map.call(document.querySelectorAll('#askHistList .dvhist-tag'), function(b){return b.textContent;});
      return tags.some(function(t){ return t.indexOf('反问') === 0; });
    })()`)) === true);
    ok('TA 问回来的行没有勾', (await ev(`(function(){
      var el = ${itemByText('你喜欢我吗')};
      return !!el && !el.querySelector('input[data-back]');
    })()`)) === true);
    const roOpen = await ev(`(function(){
      var el = ${itemByText('你喜欢我吗')};
      if (!el) return false; el.querySelector('[data-exp]').click(); return true;
    })()`);
    await sleep(200);
    const roHtml = await ev(`(function(){
      var el = ${itemByText('你喜欢我吗')};
      return el ? (el.querySelector('.askh-card') || {}).innerHTML || '' : '';
    })()`);
    ok('历史副本里那张待答卡没有作答按钮', !!roOpen && roHtml.indexOf('data-ask-pick') < 0 && roHtml.indexOf('data-ask-toggle') < 0,
      String(roOpen));
    ok('历史副本写「去聊天里回答 TA」', roHtml.indexOf('去聊天里回答') >= 0);

    /* ---------- [9c] 试一个 · 问过几次 · 只看反问 ---------- */
    console.log('\n[9c] 试一个 / 问过几次 / 只看反问');
    await clearPending();
    const idTry = await mkAsk('试一个专用题?', 'choice', ['甲', '乙'], 'answered');
    await ev(`XZ.askBackMarkAll(XZ.contactId(), false); XZ.askBackMark(XZ.contactId(), ${JSON.stringify(idTry)}, true)`);
    await sleep(120);
    /* 重开一次，让列表与页顶都吃到新勾的题 */
    await ev(`XZ.Ask.history()`);
    await sleep(450);
    await ev(`document.querySelector('[data-backtry]').click()`);
    await sleep(300);
    ok('试一个真的发了一张', (await ev(`XZ.chat().msgs.some(function(m){return m.kind==='ask'&&m.ask&&m.ask.by==='ta'&&m.ask.src===${JSON.stringify(idTry)};})`)) === true);
    ok('页顶报「问过 N 次」', (await ev(`document.querySelector('#askhBackCnt').textContent.indexOf('问过') >= 0`)) === true,
      await ev(`document.querySelector('#askhBackCnt').textContent`));
    await ev(`(function(){
      var items = document.querySelectorAll('#askHistList .dvhist-item');
      for (var i=0;i<items.length;i++){ var q=items[i].querySelector('.dvhist-q');
        if (q && q.textContent.indexOf('试一个专用题') >= 0 && items[i].querySelector('input[data-back]')) {
          items[i].querySelector('[data-exp]').click(); return true; } }
      return false;
    })()`);
    await sleep(220);
    ok('这一道标「问过 1 次」', (await ev(`(function(){
      var items = document.querySelectorAll('#askHistList .dvhist-item');
      for (var i=0;i<items.length;i++){ var q=items[i].querySelector('.dvhist-q');
        if (q && q.textContent.indexOf('试一个专用题') >= 0 && items[i].querySelector('input[data-back]')) {
          var s = items[i].querySelector('.askh-say-used');
          return !!s && s.textContent.indexOf('1') >= 0; } }
      return false;
    })()`)) === true, await ev(`(function(){
      var items = document.querySelectorAll('#askHistList .dvhist-item');
      for (var i=0;i<items.length;i++){ var q=items[i].querySelector('.dvhist-q');
        if (q && q.textContent.indexOf('试一个专用题') >= 0 && items[i].querySelector('input[data-back]')) {
          var s = items[i].querySelector('.askh-say-used'); return s && s.textContent; } }
      return 'none';
    })()`));
    await ev(`document.querySelector('.askh-seg [data-f="back"]').click()`);
    await sleep(250);
    ok('「反问」筛出 TA 问的', (await ev(`(function(){
      var tags = document.querySelectorAll('#askHistList .dvhist-tag');
      return tags.length > 0 && Array.prototype.every.call(tags, function(t){ return t.textContent.indexOf('反问') === 0; });
    })()`)) === true);
    ok('筛完计数写「找到 …」', (await ev(`document.querySelector('#askHistCount').textContent.indexOf('找到') === 0`)) === true,
      await ev(`document.querySelector('#askHistCount').textContent`));
    await ev(`document.querySelector('.askh-seg [data-f="all"]').click()`);
    await sleep(200);

    /* ---------- [9b] 称呼设置（界面） ---------- */
    console.log('\n[9b] 称呼设置：两种模式与别名');
    ok('称呼行在', (await ev(`!!document.querySelector('#askhNames') && !!document.querySelector('#askhNamesSum')`)) === true);
    ok('摘要写「自动 · …」', (await ev(`document.querySelector('#askhNamesSum').textContent`)).indexOf('自动 ·') === 0,
      await ev(`document.querySelector('#askhNamesSum').textContent`));
    await ev(`document.querySelector('[data-namesopen]').click()`);
    await sleep(160);
    ok('展开后两种模式与两侧列表都在',
      (await ev(`!document.querySelector('#askhNamesBd').hidden && document.querySelectorAll('#askhNamesMode [data-nm]').length === 2`)) === true);
    ok('自动模式亮着', (await ev(`document.querySelector('#askhNamesMode [data-nm="auto"]').classList.contains('on')`)) === true);
    ok('两侧自动认到的称呼都在 chip 里',
      (await ev(`document.querySelector('#askhNamesTa').textContent.indexOf('那刻夏') >= 0 && document.querySelector('#askhNamesMe').textContent.indexOf('小明') >= 0`)) === true);
    await ev(`(function(){
      var i = document.querySelector('#askhNameTaIn'); i.value = '夏宝';
      document.querySelector('[data-nameadd="ta"]').click();
    })()`);
    await sleep(220);
    ok('输入框加外号进列表', (await ev(`XZ.askBackNames().ta.indexOf('夏宝') >= 0`)) === true);
    ok('chip 出现', (await ev(`document.querySelector('#askhNamesTa').textContent.indexOf('夏宝') >= 0`)) === true);
    await ev(`(function(){
      var x = document.querySelector('#askhNamesTa [data-namedel="ta"][data-name="夏宝"]');
      if (x) x.click();
    })()`);
    await sleep(220);
    ok('点 × 删掉', (await ev(`XZ.askBackNames().ta.indexOf('夏宝') < 0`)) === true);
    await ev(`document.querySelector('#askhNamesMode [data-nm="manual"]').click()`);
    await sleep(220);
    ok('点「手动设置」切过去', (await ev(`XZ.askBackNames().mode`)) === 'manual');
    ok('切手动后自动名也铺进列表（可删）', (await ev(`XZ.askBackNames().ta.indexOf('那刻夏') >= 0`)) === true);
    await ev(`document.querySelector('#askhNamesMode [data-nm="auto"]').click()`);
    await sleep(220);
    ok('点回「自动识别」', (await ev(`XZ.askBackNames().mode`)) === 'auto');

    /* ---------- [9d] 最短间隔（界面） ---------- */
    console.log('\n[9d] 最短间隔：开关与分钟接线');
    ok('间隔开关/分钟框在',
      (await ev(`!!document.querySelector('#askhBackGapOn') && !!document.querySelector('#askhBackGapN')`)) === true);
    ok('默认关：分钟框灰着',
      (await ev(`!document.querySelector('#askhBackGapOn').checked && document.querySelector('#askhBackGapN').disabled`)) === true);
    await ev(`document.querySelector('#askhBackGapOn').click()`);
    await sleep(160);
    ok('打开后分钟框可用', (await ev(`XZ.askBackGap().on && !document.querySelector('#askhBackGapN').disabled`)) === true);
    await ev(`(function(){var i=document.querySelector('#askhBackGapN'); i.value=45; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(160);
    ok('写 45 分钟进账', (await ev(`XZ.askBackGap().min`)) === 45, String(await ev(`XZ.askBackGap().min`)));
    await ev(`document.querySelector('#askhBackGapOn').click()`);
    await sleep(160);
    ok('再关掉', (await ev(`XZ.askBackGap().on`)) === false);

    /* ---------- [10] 回复设置那一行 ---------- */
    console.log('\n[10] 回复设置「主动」组：TA 反问我 ＋ 概率接线');
    await ev(`XZ.closeSheet()`);
    await sleep(160);
    await ev(`XZ.openTaPanel()`);
    await sleep(420);
    ok('「主动」组有 TA 反问我这一行', (await ev(`!!document.querySelector('.ta-row[data-ta="askback"]')`)) === true);
    await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-k').click()`);
    await sleep(160);
    ok('展开后有概率输入框', (await ev(`!!document.querySelector('#stAskBackPct')`)) === true);
    await ev(`(function(){var i=document.querySelector('#stAskBackPct'); i.value=42; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(180);
    ok('改概率写进这一位', (await ev(`XZ.askBackPct()`)) === 42, String(await ev(`XZ.askBackPct()`)));
    ok('行摘要跟着报 42%', (await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-sum').textContent.indexOf('42%') >= 0`)) === true,
      await ev(`document.querySelector('.ta-row[data-ta="askback"] .ta-sum').textContent`));

    /* ---------- [11] 零异常 ---------- */
    console.log('\n[11] 控制台');
    ok('零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n----------------------------');
    console.log('  ' + pass + ' / ' + (pass + fail));
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('\n量具自身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(200);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
