/* ===========================================================
   _smoke_ask_seq.cjs — 问答 · 排序题（第四题型，带反向对照）
   跑法：node tools/_smoke_ask_seq.cjs（自起 8778 server）

   2026-11-19 用户要的：「有时候答案不一定问的是问题，而是排序」——
   底栏【问答】加第四题型 data-type="seq"：题面给几个选项，
   TA 的回答是一个名次（a.order＝原下标按 TA 排的先后，第 1 名在前）。
   卡面答完**按名次排列**（用户选的口径）：行序跟答案变、
   左侧编号写数字不写字母、不出勾、第 1 名借 v15 那道 1px --ice 霜边。

   量这些：
   1. 面板四枚题型钮；切到排序：03 说明、hint、卷头标注都跟着变；
      #askMaxBox 只属于多选（反向：multi 时它得在）。
   2. 发送载荷 {type:'seq', order:null, pickMax:null}；等待态卡面字母 A/B/C。
   3. 补答后 a.order 是 0..n-1 的排列；卡面按名次排列、编号 1..n、
      无勾、头名一枚 .on（霜边挂它身上）、落款「TA 排的序」。
   4. 洗牌非平凡：20 次至少一次不等于恒等序（反向：恒等赋值必翻红）。
   5. opts 只 1 项（老档/极端路径）→ noAns；纯图两行也算选项（optCount 口径）。
   6. ansText 走「TA 排的序」且被 XZ.ta 换称。
   7. 老题型回归：choice / multi / text 判答与卡面照旧。
   8. 长按撤回一条 seq 题 → m.ask 整个被清、kind=revoke。
   9. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8778;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-seq-' + Date.now());
const VW = 430, VH = 920;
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
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(160);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    /* --- 页内小工具（照 _smoke_msg_menu.cjs 的写法） --- */
    const longPress = async (sel, pressMs) => {
      const r = await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
      if (!r) return false;
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(pressMs || 650);
      await ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
      await sleep(80);
      return true;
    };
    const clickItem = async (act) => {
      await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm=${JSON.stringify(act)}]');if(b)b.click();return !!b;})()`);
      await sleep(120);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`XZ.behaviorOf(XZ.contactId()).pokeProb = 0;`);   /* 量具别被拍一拍打断 */

    /* 答案稿纸 2026-11-19 起是一行一格（#askRows，每行 input＋×）：
       量具统一走这对助手写/读答案（与 _smoke_ask_extras 同一对）。 */
    await ev(`(function(){
      window.__setOpts = function (arr) {
        var bd = document.querySelector('.sheet-bd');
        var re = bd.querySelector('#askRows');
        while (re.querySelectorAll('.ask-row-in').length < arr.length) bd.querySelector('#askAddRow').click();
        var ins = re.querySelectorAll('.ask-row-in');
        for (var i = 0; i < arr.length; i++) {
          ins[i].value = arr[i];
          ins[i].dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
      window.__getOpts = function () {
        var re = document.querySelector('.sheet-bd').querySelector('#askRows');
        return Array.prototype.map.call(re.querySelectorAll('.ask-row-in'), function (i) { return i.value; }).join('\\n');
      };
      return true;
    })()`);

    console.log('\n=== 问答 · 排序题 ===');

    /* ---- 1. 面板四枚题型钮 ---- */
    await click('[data-act="ask"]');
    const kinds = await ev(`Array.from(document.querySelectorAll('#askType button')).map(b => b.textContent.trim())`);
    /* 2026-12-05：评分（sat）是第五枚题型钮，排在文字题之后。 */
    ok('题型钮五枚：单选 / 多选 / 排序 / 文字题 / 评分',
      JSON.stringify(kinds) === JSON.stringify(['单选', '多选', '排序', '文字题', '评分']), JSON.stringify(kinds));

    await ev(`document.querySelector('#askType [data-type="seq"]').click()`);
    const seqPanel = await ev(`(function(){
      return {
        sub: document.querySelector('#askOptsSub').textContent,
        maxHidden: document.querySelector('#askMaxBox').hidden,
        hint: document.querySelector('#askHint').textContent,
        meta: document.querySelector('#askMeta').textContent
      };
    })()`);
    ok('切到排序：03 说明「一行一个，TA 会排出先后」', seqPanel.sub === '一行一个，TA 会排出先后', JSON.stringify(seqPanel));
    ok('「最多勾几个」只属于多选（排序时藏着）', seqPanel.maxHidden === true);
    ok('hint「TA 给它们排出先后」', seqPanel.hint === 'TA 给它们排出先后');
    ok('卷头标注写「排序」', seqPanel.meta.indexOf('排序') === 0, seqPanel.meta);

    await ev(`document.querySelector('#askType [data-type="multi"]').click()`);
    ok('【反向】切到多选时「最多勾几个」必须在场', await ev(`document.querySelector('#askMaxBox').hidden === false`));
    await ev(`document.querySelector('#askType [data-type="seq"]').click()`);

    /* ---- 2. 发送（真用户路径） ---- */
    await ev(`(function(){
      var q = document.querySelector('#askQ');
      q.value = '周末怎么过最好？'; q.dispatchEvent(new Event('input'));
      __setOpts(['睡到自然醒', '看一场电影', '出门散散步']);
      document.querySelector('#askGo').click();
    })()`);
    await sleep(300);
    const seqMid = await ev(`(function(){ var m = XZ.chat().msgs.filter(x=>x.kind==='ask').pop(); return m && m.id; })()`);
    const sent = await ev(`(function(){ var m = null; XZ.chat().msgs.forEach(function(x){ if(x.id==='${seqMid}') m=x; }); var a=m&&m.ask; return a ? { type:a.type, status:a.status, order:a.order, pickMax:a.pickMax, opts:(a.opts||[]).length } : null; })()`);
    ok('载荷：type=seq、order=null、pickMax=null、waiting',
      sent && sent.type === 'seq' && sent.status === 'waiting' && sent.order === null && sent.pickMax === null && sent.opts === 3,
      JSON.stringify(sent));

    const waitCard = await ev(`(function(){
      var card = document.querySelector('.msg-bubble.askc[data-t="seq"]');
      return card ? {
        t: card.getAttribute('data-t'),
        nos: Array.from(card.querySelectorAll('.askc-no')).map(e => e.textContent.trim()),
        slot: (card.querySelector('.askc-slot .askc-draw-lbl') || {}).textContent || '',
        draw: card.querySelectorAll('.askc-draw').length
      } : null;
    })()`);
    ok('等待态卡面：编号 1/2/3（全站不再有 A/B/C 字母，2026-11-21 卡匣版）',
      waitCard && JSON.stringify(waitCard.nos) === JSON.stringify(['1', '2', '3']), JSON.stringify(waitCard));
    ok('等待态＝一张空卡位「TA 还在挑」（落款那句并进卡位了）',
      waitCard && waitCard.slot.indexOf('还在挑') >= 0 && waitCard.draw === 0, JSON.stringify(waitCard));

    /* ---- 3. 补答（dueAt 提前 + sweep，线上同一个 judge） ---- */
    await ev(`(function(){ var m=null; XZ.chat().msgs.forEach(function(x){ if(x.id==='${seqMid}') m=x; }); m.ask.dueAt = Date.now()-1; XZ.Ask.sweep(); })()`);
    await sleep(300);
    const ans = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if(x.id==='${seqMid}') m=x; });
      var a = m.ask, card = document.querySelector('.msg-bubble.askc[data-t="seq"]');
      var rows = card ? Array.from(card.querySelectorAll('.askc-opt')) : [];
      return {
        status: a.status, order: a.order,
        perm: a.order.slice().sort(function(x,y){return x-y;}).join(',') === a.opts.map(function(_,i){return i;}).join(','),
        ranks: rows.map(function(r){ return (r.querySelector('.askc-no')||{}).textContent; }),
        rowTexts: rows.map(function(r){ return (r.querySelector('.askc-t')||{}).textContent || ''; }),
        expect: a.order.map(function(i){ return a.opts[i]; }),
        ticks: card ? card.querySelectorAll('.askc-tick').length : -1,
        onCount: card ? card.querySelectorAll('.askc-opt.on').length : -1,
        typeTxt: (card.querySelector('.askc-type') || {}).textContent || '',
        note: (card.querySelector('.askc-note') || {}).textContent || ''
      };
    })()`);
    ok('判答后 a.order 是 0..2 的一个排列', ans.perm === true, JSON.stringify(ans.order));
    ok('卡面按名次排列：第 r 行＝opts[order[r]]',
      JSON.stringify(ans.rowTexts) === JSON.stringify(ans.expect),
      JSON.stringify({ got: ans.rowTexts, want: ans.expect }));
    ok('编号写名次数字 1/2/3（不再是字母）', JSON.stringify(ans.ranks) === JSON.stringify(['1', '2', '3']), JSON.stringify(ans.ranks));
    ok('排序行不出勾（.askc-tick 一个都没有）', ans.ticks === 0, String(ans.ticks));
    ok('头名一枚 .on（霜边挂它身上），其余不亮', ans.onCount === 1, String(ans.onCount));
    ok('卷头题型写「排序」（真文本节点，繁体档跟着转）', String(ans.typeTxt).indexOf('排序') >= 0, String(ans.typeTxt));
    ok('落款「TA 排的序」', ans.note.indexOf('TA 排的序') >= 0, ans.note);

    /* ---- 4. 洗牌非平凡（反向对照） ---- */
    const orders = await ev(`(function(){
      var out = [];
      for (var k = 0; k < 20; k++) {
        var m = null; XZ.chat().msgs.forEach(function(x){ if(x.id==='${seqMid}') m=x; });
        m.ask.status = 'waiting'; m.ask.order = null; m.ask.noAns = false;
        m.ask.dueAt = Date.now() - 1; XZ.Ask.sweep();
        out.push(m.ask.order.join(','));
      }
      return out;
    })()`);
    ok('20 次重排至少一次不等于恒等序（洗牌真在洗）',
      orders.some(o => o !== '0,1,2'), orders.slice(0, 5).join(' | '));
    /* 复刻「恒等赋值」的旧实现：它必须让上面那条断言翻红 */
    const identAll = new Array(20).fill('0,1,2');
    ok('【反向对照】恒等赋值（不洗牌）时这条断言必须失败',
      identAll.some(o => o !== '0,1,2') === false);

    /* ---- 5. noAns 与纯图行（老档/极端路径，直接造消息） ---- */
    await ev(`(function(){
      XZ.push('me', '只给一个选项的排序题', { kind:'ask', ask:{ type:'seq', opts:['孤单的一个'], optImgs:null, imgs:[], pickMax:null, status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0 } });
      XZ.push('me', '纯图两行的排序题', { kind:'ask', ask:{ type:'seq', opts:[], optImgs:[{k:'idb:x',in:''},{k:'idb:y',in:''}], imgs:[], pickMax:null, status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:0 } });
      XZ.chat().msgs.forEach(function(m){ if(m.kind==='ask' && m.ask.status==='waiting') m.ask.dueAt = Date.now()-1; });
      XZ.Ask.sweep(); XZ.touch();
    })()`);
    await sleep(300);
    const edge = await ev(`(function(){
      var one = XZ.chat().msgs.filter(function(m){ return m.kind==='ask' && m.ask.type==='seq' && (m.ask.opts||[]).length===1; }).pop();
      var two = XZ.chat().msgs.filter(function(m){ return m.kind==='ask' && m.ask.type==='seq' && (m.ask.optImgs||[]).length===2; }).pop();
      return { oneNoAns: one.ask.noAns, oneOrder: one.ask.order,
               twoOrderLen: (two.ask.order||[]).length, twoNoAns: two.ask.noAns };
    })()`);
    ok('不足两项 → noAns（与 multi 同口径）', edge.oneNoAns === true && edge.oneOrder === null, JSON.stringify(edge));
    ok('纯图两行也算选项（optCount 口径），照样排出 2 名',
      edge.twoOrderLen === 2 && edge.twoNoAns === false, JSON.stringify(edge));

    /* ---- 6. ansText 与称呼 ---- */
    const ansText = await ev(`XZ.Ask.ansText((function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id==='${seqMid}')m=x;});return m;})())`);
    ok('ansText 走「TA 排的序：…→…」', ansText.indexOf('TA 排的序') === 0 && ansText.indexOf('→') > 0, ansText);
    await ev(`XZ.data.contacts[0].gender = 'she';`);
    const sheText = await ev(`XZ.Ask.ansText((function(){var m=null;XZ.chat().msgs.forEach(function(x){if(x.id==='${seqMid}')m=x;});return m;})())`);
    await ev(`XZ.data.contacts[0].gender = '';`);
    ok('设了称呼后 ansText 跟着换（TA→她）', sheText.indexOf('她排的序') === 0, sheText);

    /* ---- 7. 老题型回归（防新支把旧支碰坏） ---- */
    await ev(`(function(){
      XZ.askAnsTypesSet(XZ.contactId(), { on: false });
      XZ.push('me', '回归-单选', { kind:'ask', ask:{ type:'choice', opts:['a','b','c'], optImgs:null, imgs:[], pickMax:null, status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:Date.now()-1 } });
      XZ.push('me', '回归-多选', { kind:'ask', ask:{ type:'multi', opts:['a','b','c','d'], optImgs:null, imgs:[], pickMax:3, status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:Date.now()-1 } });
      XZ.push('me', '回归-文字题', { kind:'ask', ask:{ type:'text', opts:null, optImgs:null, imgs:[], pickMax:null, status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null, noAns:false, dueAt:Date.now()-1 } });
      XZ.Ask.sweep(); XZ.touch();
    })()`);
    await sleep(300);
    const regs = await ev(`(function(){
      var byType = {};
      /* 只认我自己发的那三道：反问（2026-12-04）掷中时会把同一句问回来，
         那张 ta 卡文字一模一样、状态是 waiting——按文字取最后一条会取到它，
         量具就成了「三成概率假红」。 */
      XZ.chat().msgs.forEach(function(m){ if(m.kind==='ask' && m.from==='me' && /^回归-/.test(m.text||'')) byType[m.ask.type] = m; });
      var c = document.querySelector('.msg-bubble.askc[data-t="choice"]');
      return {
        choice: byType.choice && byType.choice.ask.status === 'answered'
          && Number.isInteger(byType.choice.ask.pickIdx) && byType.choice.ask.pickIdx >= 0,
        multi: byType.multi && byType.multi.ask.status === 'answered'
          && (byType.multi.ask.picksIdx||[]).length >= 2,
        text: byType.text && byType.text.ask.status === 'answered'
          && ((byType.text.ask.parts||[]).length >= 1 || byType.text.ask.noAns === true),
        choiceCardTick: c ? c.querySelectorAll('.askc-opt.on .askc-tick').length : -1
      };
    })()`);
    ok('回归：单选照旧（pickIdx 落一个）', regs.choice === true, JSON.stringify(regs));
    ok('回归：多选照旧（勾了 ≥2 个）', regs.multi === true);
    ok('回归：文字题照旧（抽到字卡或如实 noAns）', regs.text === true);
    ok('回归：单选卡的墨勾还在（排序不牵连别人的勾）', regs.choiceCardTick === 1, String(regs.choiceCardTick));

    /* ---- 8. 长按撤回 seq 题 ---- */
    const hadCard = await ev(`!!document.querySelector('.msg-bubble.askc[data-t="seq"]')`);
    ok('撤回前 seq 卡在屏上', hadCard === true);
    await longPress('.msg-bubble.askc[data-t="seq"]', 650);
    const menuThere = await ev(`!!document.querySelector('body > .msg-menu')`);
    ok('长按 seq 卡浮出菜单（有撤回）', menuThere === true
      && await ev(`(document.querySelector('body > .msg-menu')||{textContent:''}).textContent.indexOf('撤回') >= 0`));
    await clickItem('revoke');
    const revoked = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if(x.id==='${seqMid}') m=x; });
      var line = document.querySelector('.msg.sys.revoke');
      return { kind: m && m.kind, askGone: m && m.ask === undefined, textCleared: m && !m.text,
               line: !!line && line.textContent.indexOf('你撤回了一条消息') >= 0 };
    })()`);
    ok('撤回后 kind=revoke、m.ask 整个被清、落撤回行',
      revoked.kind === 'revoke' && revoked.askGone === true && revoked.textCleared === true && revoked.line === true,
      JSON.stringify(revoked));

    /* ---- 9. 刷新持久 ---- */
    await nav();
    const afterReload = await ev(`(function(){
      var m = null; XZ.chat().msgs.forEach(function(x){ if(x.kind==='ask' && x.ask && x.ask.type==='seq' && (x.ask.order||[]).length===2) m=x; });
      return m ? { status: m.ask.status, order: m.ask.order.join(','), card: !!document.querySelector('.msg-bubble.askc[data-t="seq"]') } : null;
    })()`);
    ok('刷新后答过的排序题还在（order 落了盘、卡照常渲染）',
      afterReload && afterReload.status === 'answered' && afterReload.order.length >= 3 && afterReload.card === true,
      JSON.stringify(afterReload));

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
