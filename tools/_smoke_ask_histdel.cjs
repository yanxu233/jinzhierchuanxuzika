/* ===========================================================
   _smoke_ask_histdel.cjs — 提问历史记录可删（2026-12-11）

   用户「提问功能的历史记录，无法删除里面题目的记录，因为有时候提问可能打错字了」。
   以前历史页明写「这页不删记录：本体在聊天里，要删该在聊天里删」，摊开区只有
   「再问一次 / 收进题库 / 去聊天里看」——打错字的题只能跑去聊天翻到那张卡删。

   修法（js/ask.js）：历史页的题卡/问卷本体就是聊天消息（historyGroups 直接读
   XZ.chat(cid).msgs），所以删记录＝删那张聊天消息，两处一起消失，才是单一生死。
   摊开区加三枚「删掉这条 / 删掉这题 / 删掉整份」，确认后走 histDel(cid,id)：
     · id＝mid       → 整条 ask / 整份 survey 从 msgs 摘掉
     · id＝mid#qi    → 问卷里那一题，qs 与 answers 同下标一起摘
     · 先摘消息再 dropMsgMedia 收媒体字节（判活扫的是删完的树）
     · 定时器/textDrafts 一起清；不删题库里那份副本（副本是独立出口）

   量这些（源码静态反向对照 ＋ 真 CDP 点击运行期）：
   S1. ask.js 有 histDel 函数、三态分支、先摘消息再 dropMsgMedia。
   S2. 三处摊开区都挂 data-histdel（单题/子题/问卷整份）。
   S3. 点击口认 data-histdel、带确认、kind 文案分三态。
   S4. XZ.askHistDel / XZ.Ask.histDel 暴露给量具。
   S5. css 有 v430 的 .askh-del 样式（虚线描边，不带色）。
   R1. 打底：单题 + 2 题问卷 + 问卷里带图的一题都在聊天里。
   R2. 历史里单题摊开有「删掉这条」，点它＋确认 → 聊天里那条消失、列表少一条。
   R3. 反向对照：点「删掉这条」后取消确认 → 聊天里那条还在。
   R4. 问卷整份摊开有「删掉整份」，点它＋确认 → 整份问卷从聊天消失。
   R5. 问卷子题「删掉这题」＋确认 → qs/answers 同下标删，另一题留在原位。
   R6. 问卷里那道带配图的题删掉后，媒体钥匙从 data 摘掉（不再被引用）。
   R7. XZ.askHistDel 直调删 mid#qi：answers 不串位（反向：错下标返回 ok:false）。
   R8. 题库副本不随历史删除而消失（删历史那条，题库那份还在）。
   R9. 全程无控制台异常。
   跑法：node tools/_smoke_ask_histdel.cjs（需 8766 端口在跑；XZ_URL 可改）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-histdel-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- 源码静态反向对照 ---------- */
  console.log('\n[源码] histDel 收口与三处按钮');
  const askSrc = fs.readFileSync(path.join(ROOT, 'js/ask.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('S1a histDel 按 mid / mid#qi 分两支',
    /function histDel\(cid, id\)/.test(askSrc) &&
    /var qk = splitQKey\(id\)/.test(askSrc) &&
    /kind: 'q'/.test(askSrc) && /kind: s \? 'survey' : 'ask'/.test(askSrc));
  ok('S1b 先摘消息再 dropMsgMedia（判活顺序）',
    /msgs\.splice\(msgs\.indexOf\(m\), 1\)[\s\S]{0,160}dropMsgMedia/.test(askSrc));
  ok('S1c 清定时器与 textDrafts',
    /function clearAskTimers\(mid\)/.test(askSrc) &&
    /clearTimeout\(timers\[mid\]\)/.test(askSrc) &&
    /delete textDrafts\[mid\]/.test(askSrc));
  ok('S1d 问卷子题 qs 与 answers 同下标一起摘',
    /s\.qs\.splice\(qk\.qi, 1\)/.test(askSrc) &&
    /s\.answers\.splice\(qk\.qi, 1\)/.test(askSrc));
  ok('S2 三处摊开区都有删按钮（单题 / 子题 / 问卷整份）',
    /data-histdel="' \+ XZ\.esc\(m\.id\) \+ '">删掉这条/.test(askSrc) &&
    /data-histdel="' \+ XZ\.esc\(key\) \+ '">删掉这题/.test(askSrc) &&
    /data-histdel="' \+ XZ\.esc\(m\.id\) \+ '">删掉整份/.test(askSrc));
  ok('S3 点击口认 data-histdel ＋ 确认框',
    /closest\('\[data-histdel\]'\)/.test(askSrc) &&
    /XZ\.confirm\(\{ title: dTitle, body: dBody/.test(askSrc) &&
    /dr\.kind === 'q' \? '这题已删掉' : '这条记录已删掉'/.test(askSrc));
  ok('S4 暴露 XZ.askHistDel / XZ.Ask.histDel',
    /XZ\.askHistDel = function/.test(askSrc) && /histDel: histDel/.test(askSrc));
  ok('S5 css v430 删按钮样式（虚线描边不带色）',
    /v430 · 提问记录可删/.test(cssSrc) &&
    /\.askh-acts \.pbtn\.askh-del\{/.test(cssSrc) &&
    /border-style:dashed/.test(cssSrc));
  /* 反向对照：源码不能是旧口径「这页不删记录」 */
  ok('S6 反向：旧口径「这页不删记录」已撤',
    !/这页不删记录：题卡的本体在聊天里/.test(askSrc));

  /* ---------- 运行期 ---------- */
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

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
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_hdel=' + token + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf('${token}') >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    const confirmYes = async () => {
      for (let i = 0; i < 30 && !(await has('.confirm [data-r="1"]')); i++) await sleep(60);
      return ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b){b.click();return true;}return false;})()`);
    };
    const confirmNo = async () => {
      for (let i = 0; i < 30 && !(await has('.confirm [data-r="0"]')); i++) await sleep(60);
      return ev(`(function(){var b=document.querySelector('.confirm [data-r="0"]');if(b){b.click();return true;}return false;})()`);
    };
    const openHist = async () => {
      await ev(`XZ.Ask.history(); true`);
      for (let i = 0; i < 40 && !(await has('#askHistList')); i++) await sleep(100);
      await sleep(150);
    };
    const closeSheet = async () => { await ev(`XZ.closeSheet(); true`); await sleep(150); };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await sleep(400);

    const cid = await ev(`XZ.contacts()[0].id`);

    /* R1 打底：一条单题、一份两题问卷（第一题带图）、一条留在题库的副本 */
    console.log('\n[运行] 打底与历史摊开');
    const seed = await ev(`(function(){
      var cid = ${JSON.stringify(cid)};
      var q1 = XZ.push('me', '打错字的单题', { kind:'ask', ask:{
        type:'choice', opts:['甲','乙','丙'], status:'answered', pickIdx:1, dueAt:0 } }, cid);
      var s1 = XZ.push('me', '问卷 · 2 题：睡得好吗', { kind:'survey', survey:{
        by:'me',
        qs:[
          { type:'choice', text:'睡得好吗', opts:['好','一般','不好'], max:3,
            imgs:[{k:'img-hdelq1',in:''}] },
          { type:'text', text:'最近在想什么', opts:[], max:null }
        ],
        answers:[{idx:0},{text:'在想明天'}], status:'done', noticed:true, gapMs:5000 } }, cid);
      var bk = XZ.askBankAdd(cid, { type:'choice', text:'打错字的单题', opts:['甲','乙'], max:2 });
      XZ.touch();
      /* 把题库那份的 bankId 挂回单题，验证删历史不动题库副本 */
      q1.ask.bankId = bk.item.id; q1.ask.backOn = false; XZ.touch();
      return { ask:q1.id, svy:s1.id, bank:bk.item.id,
        imgsBefore:Object.keys((XZ.data&&XZ.data.blobs)||{}).length };
    })()`);
    ok('R1 打底：单题 + 2 题问卷（含配图）+ 题库副本',
      !!(seed.ask && seed.svy && seed.bank), seed);

    const inChat = (mid) => ev(`XZ.chat(${JSON.stringify(cid)}).msgs.some(function(m){return m.id===${JSON.stringify(mid)};})`);

    /* R3 反向对照先跑：取消确认，消息必须还在 */
    await openHist();
    const askRow = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#askHistList .dvhist-item:not(.svygrp)'));
      var hit=rows.filter(function(r){return /打错字的单题/.test(r.textContent);})[0];
      if(hit){hit.querySelector('.dvhist-row').click();}
      return !!hit;
    })()`);
    await sleep(150);
    const delBtn1 = await ev(`(function(){
      var b=[].slice.call(document.querySelectorAll('#askHistList .askh-del'))
        .filter(function(x){return /删掉这条/.test(x.textContent);})[0];
      if(b) b.click();
      return !!b;
    })()`);
    ok('R2a 单题摊开区有「删掉这条」', askRow && delBtn1, 'row=' + askRow + ' btn=' + delBtn1);
    await confirmNo();
    await sleep(150);
    ok('R3 反向：取消确认后消息还在', await inChat(seed.ask));

    /* R2 真删单题 */
    await ev(`(function(){
      var b=[].slice.call(document.querySelectorAll('#askHistList .askh-del'))
        .filter(function(x){return /删掉这条/.test(x.textContent);})[0];
      if(b) b.click(); return !!b;
    })()`);
    ok('R2b 确认删单题', await confirmYes());
    await sleep(250);
    ok('R2c 单题从聊天里消失', !(await inChat(seed.ask)));
    /* R8 题库副本不随历史删除消失 */
    const bankAlive = await ev(`XZ.askBank(${JSON.stringify(cid)}).items.some(function(it){return it.id===${JSON.stringify(seed.bank)};})`);
    ok('R8 删历史那条不影响题库副本', bankAlive);

    /* R4 删整份问卷 */
    await openHist();
    const svyDel = await ev(`(function(){
      var g=[].slice.call(document.querySelectorAll('#askHistList .svygrp'))
        .filter(function(x){return /睡得好吗/.test(x.textContent);})[0];
      if(!g) return 'no-group';
      g.querySelector('.dvhist-row').click();
      return 'opened';
    })()`);
    await sleep(150);
    const grpBtn = await ev(`(function(){
      var g=[].slice.call(document.querySelectorAll('#askHistList .svygrp'))
        .filter(function(x){return /睡得好吗/.test(x.textContent);})[0];
      var b=g && [].slice.call(g.querySelectorAll('.askh-del'))
        .filter(function(x){return /删掉整份/.test(x.textContent);})[0];
      if(b) b.click(); return !!b;
    })()`);
    ok('R4a 问卷摊开区有「删掉整份」', grpBtn, svyDel);
    ok('R4b 确认删整份问卷', await confirmYes());
    await sleep(250);
    ok('R4c 整份问卷从聊天里消失', !(await inChat(seed.svy)));

    await closeSheet();

    /* R5/R6/R7 子题删除：重新打一份两题问卷，带配图 */
    console.log('\n[运行] 子题删除与下标对齐');
    const seed2 = await ev(`(function(){
      var cid = ${JSON.stringify(cid)};
      var s2 = XZ.push('me', '问卷 · 2 题：子题删除', { kind:'survey', survey:{
        by:'me',
        qs:[
          { type:'choice', text:'第一道带图', opts:['对','错'], max:2, imgs:[{k:'img-hdelx1',in:''}] },
          { type:'text', text:'第二道留着', opts:[], max:null }
        ],
        answers:[{idx:0},{text:'留着'}], status:'done', noticed:true, gapMs:5000 } }, cid);
      XZ.touch();
      return { mid:s2.id };
    })()`);
    ok('R5a 打底：子题删除用的两题问卷', !!seed2.mid, seed2);

    /* R6 用直调删 mid#0（带图那题），量 answers 对齐与媒体钥匙 */
    const qdel = await ev(`(function(){
      var cid = ${JSON.stringify(cid)};
      var refKey = 'img-hdelx1';
      var before = JSON.stringify(XZ.idbRefs ? XZ.idbRefs() : {});
      var r = XZ.askHistDel(cid, ${JSON.stringify(seed2.mid)} + '#0');
      var m = XZ.chat(cid).msgs.filter(function(x){return x.id===${JSON.stringify(seed2.mid)};})[0];
      var after = JSON.stringify(XZ.idbRefs ? XZ.idbRefs() : {});
      return { ok:r.ok, kind:r.kind, qs:m && m.survey.qs.map(function(q){return q.text;}),
        answers:m && m.survey.answers,
        refBefore:before.indexOf(refKey)>=0, refAfter:after.indexOf(refKey)>=0 };
    })()`);
    ok('R5b 子题删除成功，返回 kind:q', qdel.ok && qdel.kind === 'q', qdel);
    ok('R5c qs 删掉第一题，第二题留原位',
      qdel.qs && qdel.qs.length === 1 && /第二道留着/.test(qdel.qs[0]), JSON.stringify(qdel.qs));
    ok('R7 answers 同步删下标 0，不串位（剩 text 答案）',
      qdel.answers && qdel.answers.length === 1 && qdel.answers[0].text === '留着',
      JSON.stringify(qdel.answers));
    ok('R6 媒体钥匙从 data 摘掉（不再被 idbRefs 认作活着）',
      qdel.refBefore && !qdel.refAfter, 'before=' + qdel.refBefore + ' after=' + qdel.refAfter);
    /* 反向对照：错下标（已被删空的位置）返回 ok:false */
    const badDel = await ev(`XZ.askHistDel(${JSON.stringify(cid)}, ${JSON.stringify(seed2.mid)} + '#9')`);
    ok('R7 反向：越界下标删不动', badDel && badDel.ok === false, JSON.stringify(badDel));

    /* 子题删除的 UI 按钮路径：再打一份，走真点击 */
    const seed3 = await ev(`(function(){
      var cid = ${JSON.stringify(cid)};
      var s3 = XZ.push('me', '问卷 · 2 题：子题按钮', { kind:'survey', survey:{
        by:'me',
        qs:[
          { type:'choice', text:'按钮删这题', opts:['甲','乙'], max:2 },
          { type:'text', text:'按钮留这题', opts:[], max:null }
        ],
        answers:[{idx:1},{text:'留'}], status:'done', noticed:true, gapMs:5000 } }, cid);
      XZ.touch(); return { mid:s3.id };
    })()`);
    await openHist();
    await ev(`(function(){
      var g=[].slice.call(document.querySelectorAll('#askHistList .svygrp'))
        .filter(function(x){return /子题按钮/.test(x.textContent);})[0];
      if(g) g.querySelector('.dvhist-row').click(); return !!g;
    })()`);
    await sleep(150);
    /* 点子题行会整页 paint 重画，旧节点脱挂——必须先点、再重新查一次。 */
    await ev(`(function(){
      var g=[].slice.call(document.querySelectorAll('#askHistList .svygrp'))
        .filter(function(x){return /子题按钮/.test(x.textContent);})[0];
      var sub=g && [].slice.call(g.querySelectorAll('.dvhist-sub'))
        .filter(function(x){return /按钮删这题/.test(x.textContent);})[0];
      var row=sub && sub.querySelector('.dvhist-row');
      if(row) row.click();
      return true;
    })()`);
    await sleep(150);
    const subBtn = await ev(`(function(){
      var g=[].slice.call(document.querySelectorAll('#askHistList .svygrp'))
        .filter(function(x){return /子题按钮/.test(x.textContent);})[0];
      var sub=g && [].slice.call(g.querySelectorAll('.dvhist-sub'))
        .filter(function(x){return /按钮删这题/.test(x.textContent);})[0];
      var b=sub && sub.querySelector('.askh-del');
      var label=b && b.textContent;
      if(b) b.click();
      return { label:label||'', got:!!b };
    })()`);
    ok('R5d 子题摊开区有「删掉这题」', subBtn.got && /删掉这题/.test(subBtn.label), subBtn);
    ok('R5e 确认删子题', await confirmYes());
    await sleep(250);
    const subAfter = await ev(`(function(){
      var m=XZ.chat(${JSON.stringify(cid)}).msgs.filter(function(x){return x.id===${JSON.stringify(seed3.mid)};})[0];
      return m && m.survey.qs.map(function(q){return q.text;});
    })()`);
    ok('R5f 真点击后只剩第二题',
      subAfter && subAfter.length === 1 && /按钮留这题/.test(subAfter[0]), JSON.stringify(subAfter));

    console.log('\n控制台异常：' + (errors.length ? errors.length + ' 条\n  ' + errors.slice(0, 5).join('\n  ') : '无'));
    ok('R9 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})().catch((e) => { console.error('量具跑挂了：', e && e.message || e); process.exit(1); });
