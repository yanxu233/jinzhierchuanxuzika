/* ===========================================================
   _smoke_typing_order.cjs — 「正在输入」那三枚点必须挂在列表最末
   跑法：node tools/_smoke_typing_order.cjs（需 8766 端口在跑）

   为什么要有这条：聊天列表走增量分支（append），新气泡只往末尾接，
   不碰「正在输入」那枚节点。于是 TA 的话一落地，三点就被留在**它上面**，
   读起来成了「他说完最后一句才开始打字」（用户 2026-11-18 截图：
   「……」夹在「怎么了」和「刚刚又想到你了。」中间）。

   量六件事：
   1. 回复链开跑（typing=true）时，三点存在且是 #chatList 的最后一个子节点；
   2. 关键：typing 还在时又落一条 TA 的话 / 我发的一句 —— 三点仍在最末，
      且几何上排在刚落地那条的**下面**（不是只看 class / 索引）；
   3. 反向对照：手工把三点挪回那条消息前面（复刻旧行为），量具必须量出「不在底部」；
   4. 收尾：回复链跑完（typing=false）三点自己收起；
   5. 第一条实际回复落地时，三点必须在同一次重画里收起，不能等气泡链的 300~650ms 尾间隔；
   6. 控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-typing-order-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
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
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    /* 量「三点在哪」：既看它在兄弟里的位置，也量几何 top——
       只认索引的话，将来 DOM 多包一层就会误判成通过。
       反向对照要把三点挪到倒数第二条的位置，那会儿它的「上一条」还是更早的消息、
       拿 prev 比 top 永远为真（假绿）。所以另外量一次「它是否压在最末那条消息之上」。 */
    const where = () => ev(`(function(){
      var list = document.querySelector('#chatList');
      if (!list) return { missingList:true };
      var kids = [].slice.call(list.children);
      var idx = -1;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].querySelector && kids[i].querySelector('.msg-bubble.dots')) { idx = i; break; }
      }
      var last = kids.length - 1;
      var dots = idx >= 0 ? kids[idx] : null;
      var prev = idx > 0 ? kids[idx - 1] : null;
      var tail = last >= 0 ? kids[last] : null;
      var dt = dots ? dots.getBoundingClientRect().top : 0;
      var pt = prev ? prev.getBoundingClientRect().top : 0;
      var tt = (tail && tail !== dots) ? tail.getBoundingClientRect().top : 0;
      return {
        count: kids.length,
        idx: idx,
        dots: !!dots,
        atEnd: idx >= 0 && idx === last,
        belowPrev: !!(dots && prev && dt > pt),
        /* 三点出现在最末那条的上面（＝旧行为：他说完最后一句才开始打字） */
        aboveTail: !!(dots && tail && tail !== dots && dt < tt),
        prevTop: Math.round(pt),
        dotsTop: Math.round(dt),
        tailTop: Math.round(tt),
        prevText: prev ? prev.textContent.replace(/\\s+/g, ' ').trim().slice(0, 24) : ''
      };
    })()`);

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 清掉出厂存档里可能残留的「正在输入」：先确保起点没有三点 */
    await ev(`(function(){ var d=document.querySelector('#chatList .msg-bubble.dots'); if(d){ var n=d.parentNode.parentNode; if(n.parentNode) n.parentNode.removeChild(n); } })()`);

    console.log('\n[1] 回复链开跑：三点挂在最末');
    await ev(`XZ.cxReply(true)`);
    await sleep(120);
    let w = await where();
    ok('三点在（typing=true）', w.dots === true, JSON.stringify(w));
    ok('三点是 #chatList 最后一个子节点', w.atEnd === true, JSON.stringify(w));

    console.log('\n[2] typing 期间又落一条 TA 的话：三点必须还在最末');
    await ev(`(function(){ XZ.push('ta', '量具-旧链的下一句', null); XZ.touch(); })()`);
    await sleep(200);
    w = await where();
    ok('三点仍在（没被新消息挤掉）', w.dots === true, JSON.stringify(w));
    ok('三点仍在最末', w.atEnd === true, JSON.stringify(w));
    ok('三点几何上排在新话下面', w.belowPrev === true && w.dotsTop > w.prevTop, JSON.stringify(w));
    ok('它上面那条就是刚落的 TA 的话', /量具-旧链的下一句/.test(w.prevText), w.prevText);

    console.log('\n[3] typing 期间我自己也发了一句：三点同样留在最末');
    await ev(`(function(){ XZ.push('me', '量具-我插一句', null); XZ.touch(); })()`);
    await sleep(200);
    w = await where();
    ok('三点仍在最末', w.atEnd === true, JSON.stringify(w));
    ok('三点排在我这句下面', w.belowPrev === true && /量具-我插一句/.test(w.prevText), JSON.stringify(w));

    console.log('\n[4] 反向对照：手工把三点挪回消息上面（复刻旧行为），量具必须红');
    await ev(`(function(){
      var list = document.querySelector('#chatList');
      var kids = [].slice.call(list.children);
      var dots = null;
      for (var i = 0; i < kids.length; i++) if (kids[i].querySelector && kids[i].querySelector('.msg-bubble.dots')) dots = kids[i];
      var before = dots.previousElementSibling;
      if (dots && before) list.insertBefore(dots, before);   /* 旧行为：三点留在已回的话上面 */
    })()`);
    await sleep(120);
    const rev = await where();
    ok('反向：三点不再是最末（量具抓得到）', rev.atEnd === false, JSON.stringify(rev));
    ok('反向：三点压在最末那条消息之上', rev.aboveTail === true, JSON.stringify(rev));
    /* 还原：这条回复链的 typing 可能刚好在这几百毫秒里跑完（量具不是真在等人的回复），
       所以每轮先重开一条回复链（pending 时 reply 自己会忽略），再落一条新话——
       syncTyping 的职责正是「每回都把三点拉回末尾」。 */
    let back = null;
    for (let i = 0; i < 12; i++) {
      await ev(`(function(){ XZ.cxReply(true); XZ.push('ta', '量具-重置${i}', null); XZ.touch(); })()`);
      await sleep(200);
      back = await where();
      if (back.dots && back.atEnd) break;
    }
    ok('还原：又回到最末', !!back && back.atEnd === true, JSON.stringify(back));

    console.log('\n[5] 回复链跑完：三点自己收起');
    let gone = false;
    for (let i = 0; i < 40; i++) {
      const s = await where();
      if (!s.dots && await ev(`!XZ.cxPending()`)) { gone = true; break; }
      await sleep(250);
    }
    ok('typing=false 后三点消失', gone === true);

    console.log('\n[6] 第一条实际回复落地：三点同帧收起，不等整轮收尾');
    await sleep(1200);
    const beforeTa = await ev(`XZ.chat().msgs.filter(function (m) { return m.from === 'ta'; }).length`);
    await ev(`(function () {
      var g = XZ.newGroup({ name: '正在输入回归', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['这句回复落地后就不该再挂着正在输入']);
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.quoteProb = 0; s.rcProb = 0;
      s.rnOn = false; s.strayOn = false;
      if (s.multiCard) s.multiCard.on = false;
      XZ.touch();
      window.__typingLateDots = 0;
      window.__typingSawReply = false;
      var oldMsgs = XZ.chat().msgs, oldLast = oldMsgs[oldMsgs.length - 1];
      window.__typingBeforeLast = oldLast ? oldLast.id : '';
      window.__typingOrigTouch = XZ.touch;
      XZ.touch = function () {
        window.__typingOrigTouch();
        var msgs = XZ.chat().msgs, last = msgs[msgs.length - 1];
        if (!window.__typingSawReply && last && last.from === 'ta' && last.id !== window.__typingBeforeLast) {
          window.__typingSawReply = true;
          if (document.querySelector('#chatList .msg-bubble.dots')) window.__typingLateDots++;
        }
      };
    })()`);
    await ev(`XZ.cxReply({ quick: true })`);
    let arrived = false;
    for (let i = 0; i < 24; i++) {
      const n = await ev(`XZ.chat().msgs.filter(function (m) { return m.from === 'ta'; }).length`);
      if (n > beforeTa) { arrived = true; break; }
      await sleep(150);
    }
    const lateDots = await ev(`window.__typingLateDots`);
    w = await where();
    ok('收到 TA 的实际回复', arrived === true);
    ok('回复落地同帧没有残留三点', lateDots === 0 && w.dots === false,
      'late=' + lateDots + ' ' + JSON.stringify(w));
    await ev(`XZ.touch = window.__typingOrigTouch`);

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
