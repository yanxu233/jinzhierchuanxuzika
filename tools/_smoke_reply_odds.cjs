/* ===========================================================
   _smoke_reply_odds.cjs — 回话概率补全（2026-11-19，照言字卡 v32.2.9）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_reply_odds.cjs（CDP，需 Chrome）

   言字卡 defaults.behavior 里序字卡原先缺的五组，逐组量（带反向对照）：
   1. 面板：回复设置 →【聊天】三节新行都在、出厂值对、绑定真的写进 settings。
   2. 引用（quoteProb）：=100 → TA 回话带我最近一条话的引用块（m.quote + .msg-quote）；
      =0 反向不挂；我唯一一条被撤回时跳过（不引「撤回了一条消息」）。
   3. 撤回与补发（rcProb/rcRefix）：=100/0 → 回话最后一条原地变 kind:'revoke'、不补发；
      =100/100 → 撤回后再补一条；=0 反向谁也不撤。
   4. 已读不回：rn=100 → 只落「对方已读不回」不发气泡；保底＝
      下一轮必回（rn 归 0 后仍必答）；连击第 2 次起换小注；
      quick 档（继续说）不掷；开关关掉反向照常回。
      （2026-11-28「话没说出口」已按用户口径删除，相关断言随功能退场。）
   5. 主动开口（asChat/asTick）：首拍只排期；到点掷中落 minN~maxN 条；
      pct=0 / on=false 反向；过期（超宽限）只重排不补发；asAt 进 load 白名单
      ——写档刷新后那只钟还在（dailylife 漏白名单＝刷新即丢，同一课）。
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
const PROFILE = path.join(os.tmpdir(), 'xz-reply-odds-' + Date.now());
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

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 主字卡组先建一组（2026-11-20 出厂即空库后补，同 _smoke_ts_attach 那一课）：
       空库时 planReply 抽不到话，TA 一轮里只剩 system 行或 mediaReply 兜底，
       保底/quick/引用这些「正文照说」的断言全落空——那不是应用坏了，是局面没造。 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '日常', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['今天也降温了，多穿一点', '我在呢', '晚上想吃什么？']);
      XZ.touch(); XZ.flush();
      return XZ.pool('main').length;
    })()`);

    const msgsOf = () => ev(`(XZ.data.chats[XZ.contactId()] || {}).msgs || []`);
    const sendFromInput = (text) => ev(`(function(){
      var input = document.querySelector('#cxInput');
      input.value = ${JSON.stringify(text)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#cxSend').click();
      return input.value;
    })()`);
    const taN = async () => (await msgsOf()).filter(m => m.from === 'ta').length;
    const clockAhead = () => ev(`(XZ.data.asAt || {}).c0 > Date.now()`);
    const lastTa = async () => { const a = (await msgsOf()).filter(m => m.from === 'ta'); return a[a.length - 1] || null; };
    /* 等条件成立（250ms 一拍）；超时返回最后一次取到的值 */
    const waitFor = async (fn, ms) => {
      const t0 = Date.now();
      let v = await fn();
      while (!v && Date.now() - t0 < ms) { await sleep(250); v = await fn(); }
      return v;
    };
    const waitTa = async (before, ms) => {
      const hit = await waitFor(async () => (await taN()) > before ? 'hit' : '', ms || 6000);
      if (hit) await waitSettled();
      return hit;
    };
    const waitSettled = async () => {
      for (let i = 0; i < 60; i++) {
        if (await ev(`!XZ.cxPending() && !document.querySelector('.msg-bubble.dots') && XZ.data.cxReplyAt === null`)) return true;
        await sleep(150);
      }
      return false;
    };

    /* ============ [1] 面板：三节新行、出厂值、绑定（先量，别被后面的收随机盖掉） ============ */
    console.log('\n[1] 回复设置 →【聊天】：新行都在、出厂值对、绑定写档');
    const panel = await ev(`(function(){
      XZ.openReplySettings();
      var g = function(id){ var el = document.querySelector('#' + id); return el ? (el.type === 'checkbox' ? el.checked : el.value) : null; };
      var out = {
        rnOn: g('stRnOn'), rnProb: g('stRnProb'), rnTipOn: g('stRnTipOn'), rnTipProb: g('stRnTipProb'),
        hasStray: !!document.querySelector('#stStrayOn') || !!document.querySelector('#stStrayProb'),
        quote: g('stQuote'), quoteSelf: g('stQuoteSelf'), rc: g('stRc'), rcFix: g('stRcFix'),
        asOn: g('stAsOn'), asPct: g('stAsPct'), asMin: g('stAsMin'), asMax: g('stAsMax'), asNMin: g('stAsNMin'), asNMax: g('stAsNMax')
      };
      XZ.closeSheet();
      return out;
    })()`);
    ok('已读不回 出厂 开·10·换说明语 开·35', panel.rnOn === true && panel.rnProb === '10' && panel.rnTipOn === true && panel.rnTipProb === '35', JSON.stringify(panel));
    ok('「话没说出口」行已随功能删除', panel.hasStray === false);
    ok('引用/撤回/补发 出厂 10·8·35', panel.quote === '10' && panel.rc === '8' && panel.rcFix === '35', 'q=' + panel.quote + ' rc=' + panel.rc + ' fix=' + panel.rcFix);
    ok('引自己的话 出厂 10（小概率回头接自己刚说的）', panel.quoteSelf === '10', 'quoteSelf=' + panel.quoteSelf);
    ok('主动开口 出厂 开·10·1~10分·1~2条', panel.asOn === true && panel.asPct === '10' && panel.asMin === '1' && panel.asMax === '10' && panel.asNMin === '1' && panel.asNMax === '2', JSON.stringify(panel));
    const bindTest = await ev(`(function(){
      XZ.openReplySettings();
      var q = document.querySelector('#stQuote'), p = document.querySelector('#stAsPct');
      var qs = document.querySelector('#stQuoteSelf');
      q.value = 77; q.dispatchEvent(new Event('change'));
      if (qs) { qs.value = 55; qs.dispatchEvent(new Event('change')); }
      p.value = 66; p.dispatchEvent(new Event('change'));
      XZ.closeSheet();
      return { quoteProb: XZ.behaviorOf(XZ.contactId()).quoteProb, pct: XZ.asCfg().pct,
        quoteSelfProb: XZ.behaviorOf(XZ.contactId()).quoteSelfProb };
    })()`);
    ok('输入框 change → settings 真的变了（quoteProb/quoteSelfProb/asChat.pct）',
      bindTest.quoteProb === 77 && bindTest.quoteSelfProb === 55 && bindTest.pct === 66, JSON.stringify(bindTest));
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).quoteProb = 0; XZ.behaviorOf(XZ.contactId()).asChat.pct = 0; XZ.save(); })()`);

    /* 收干随机性：一条回话一条、纯文字（媒体/拍一拍/收纳/拼句全关）、信箱闭嘴，
       红包自动也关掉（它在「回完一批话」那个收尾上掷签，
       不关的话任何一轮都可能多出一张卡搅局）；回话等 1~1.5 秒。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1;
      s.cardSearchAutoOn = false; s.cardSearchPct = 0; s.cardSearchCoolMin = 0;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.stkLikePct = 0; s.stkWantPct = 0;
      s.replyMin = 1; s.replyMax = 1.5;
      s.quoteProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rnOn = true; s.rnProb = 0; s.rnTipOn = true; s.rnTipProb = 0;
      s.rpAuto = { pct: 0, daily: 0 };
      /* 2026-12-04：—段「那几秒里也没有气泡补落」会被 dailyTick 的「今日留言」随机插一条
         （实测尾部是 ta:daily）；这与已读不回无关，按本段口径先关掉这一位。 */
      s.dailyMsg = Object.assign({}, s.dailyMsg || {}, { on: false });
      /* 今日留言卡（dailyCardTick）不看 on、一天只投一张，实测会在这几秒里插一条
         ta:daily；这一位今天那张在这里先记成已投，量具只看回话闸。 */
      XZ.dailyEnsure(XZ.contactId());
      var de = XZ.dailyEntry(new Date().toDateString(), XZ.contactId());
      if (de) de.cardAt = new Date().toDateString();
      if (s.mail) s.mail.on = false;
      s.multiCard = Object.assign({}, s.multiCard || {}, { on: false });
      XZ.touch(); XZ.flush();
    })()`);
    await sleep(300);

    /* ============ [2] 引用 quoteProb ============ */
    console.log('\n[2] 引用：TA 回话带上你最近一条话');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).quoteProb = 100; XZ.behaviorOf(XZ.contactId()).quoteSelfProb = 0; XZ.save(); })()`);
    await ev(`XZ.push('me', '我最近说的这句', null, XZ.contactId()); XZ.cxReply(false);`);
    let qm = await waitFor(async () => {
      const a = (await msgsOf()).filter(m => m.from === 'ta' && m.quote);
      return a.length ? a[a.length - 1] : null;
    }, 6000);
    ok('=100：回话带了引用块', !!qm, qm && JSON.stringify(qm.quote));
    await sleep(850);
    ok('引用的是我最近那句（from:me / 原文）',
      qm && qm.quote && qm.quote.from === 'me' && qm.quote.text === '我最近说的这句',
      qm && JSON.stringify(qm.quote));
    const domQ = await ev(`document.querySelectorAll('.msg-quote').length`);
    ok('屏上画出了引用块（.msg-quote）', domQ >= 1, 'count=' + domQ);
    /* 反向：=0 不挂 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).quoteProb = 0; XZ.save(); })()`);
    let before = await taN();
    await ev(`XZ.push('me', '再测一句', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitTa(before, 6000);
    const noQ = await ev(`(function(){ var a = (XZ.data.chats[XZ.contactId()]||{}).msgs||[]; for (var i=a.length-1;i>=0;i--) if (a[i].from==='ta') return a[i].quote ? 'has' : 'none'; return 'none'; })()`);
    ok('反向 =0：这一条没挂引用', noQ === 'none', noQ);
    /* 引自己的话（2026-12-11，用户：「联系人应该也有小概率引用自己的消息」）：
       quoteSelfProb=100 → 这一轮引 TA 自己最近一句，from:'ta'，署名是联系人。 */
    const selfSrc = await ev(`(function(){ var a=(XZ.data.chats[XZ.contactId()]||{}).msgs||[]; for (var i=a.length-1;i>=0;i--) if (a[i].from==='ta' && a[i].text) return a[i].text; return ''; })()`);
    ok('先记下 TA 最近一句（引自己的对照原文）', !!selfSrc, JSON.stringify(selfSrc));
    await ev(`(function(){ var b = XZ.behaviorOf(XZ.contactId()); b.quoteProb = 100; b.quoteSelfProb = 100; XZ.save(); })()`);
    /* ⚠ 历史里已经有一条引用块（上面那轮引的我）：必须等**新增**的那条，
       否则 waitFor 会在新回话落地前先抓到旧的那条。 */
    const quoteN0 = await ev(`(function(){ var a=(XZ.data.chats[XZ.contactId()]||{}).msgs||[]; var n=0; for (var i=0;i<a.length;i++) if (a[i].from==='ta' && a[i].quote) n++; return n; })()`);
    before = await taN();
    await ev(`XZ.push('me', '这一轮该引你自己了吧', null, XZ.contactId()); XZ.cxReply(false);`);
    const qSelf = await waitFor(async () => {
      const a = (await msgsOf()).filter(m => m.from === 'ta' && m.quote);
      return a.length > quoteN0 ? a[a.length - 1] : null;
    }, 6000);
    ok('quoteSelfProb=100：回话带了引用块', !!qSelf, qSelf && JSON.stringify(qSelf.quote));
    ok('引的是 TA 自己最近那句（from:ta / 原文）',
      qSelf && qSelf.quote && qSelf.quote.from === 'ta' && qSelf.quote.text === selfSrc,
      qSelf && JSON.stringify(qSelf.quote));
    await sleep(600);
    /* 屏上署名必须还是这一位（不是「我」）：.msg-quote 抬头读得到联系人名 */
    const qSelfDom = await ev(`(function(){
      var els = document.querySelectorAll('.msg-quote'); var el = els[els.length-1];
      return el ? el.textContent : '';
    })()`);
    ok('屏上引用块署的是联系人名（不是我）',
      typeof qSelfDom === 'string' && qSelfDom.indexOf(await ev(`XZ.contactName()`)) === 0, JSON.stringify(qSelfDom.slice(0, 40)));
    /* 反向：quoteSelfProb=0 回到「永远引我」——用同一条来源做对照 */
    await ev(`(function(){ var b = XZ.behaviorOf(XZ.contactId()); b.quoteProb = 100; b.quoteSelfProb = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '回到引我的话', null, XZ.contactId()); XZ.cxReply(false);`);
    const qMine = await waitFor(async () => {
      const a = (await msgsOf()).filter(m => m.from === 'ta' && m.quote);
      return a.length && a[a.length - 1].quote && a[a.length - 1].quote.text === '回到引我的话' ? a[a.length - 1] : null;
    }, 6000);
    ok('quoteSelfProb=0：又只引我最近那句（from:me）',
      qMine && qMine.quote.from === 'me', qMine && JSON.stringify(qMine.quote));
    /* 我的正话**全都**被撤回＝没有可引的，这条就不挂引用
       （撤回的那条没有正文；往前找也找不到，就不硬引）。 */
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).quoteProb = 100;
      XZ.behaviorOf(XZ.contactId()).quoteSelfProb = 0;
      XZ.save();
      var a = (XZ.data.chats[XZ.contactId()]||{}).msgs||[];
      for (var i = a.length - 1; i >= 0; i--) {
        if (a[i].from === 'me' && !a[i].kind) XZ.revokeMsg(a[i]);
      }
      XZ.touch();
    })()`);
    before = await taN();
    await ev(`XZ.cxReply(false);`);
    await waitTa(before, 6000);
    const noQ2 = await ev(`(function(){ var a = (XZ.data.chats[XZ.contactId()]||{}).msgs||[]; for (var i=a.length-1;i>=0;i--) if (a[i].from==='ta') return a[i].quote ? 'has' : 'none'; return 'none'; })()`);
    ok('我唯一的正话被撤回＝这条不挂引用（撤回的那条没有正文可引）', noQ2 === 'none', noQ2);
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).quoteProb = 0; XZ.save(); })()`);

    /* ============ [3] 撤回与补发 rcProb / rcRefix ============ */
    console.log('\n[3] 撤回与补发：说错又撤回');
    /* 本节验的是**整条撤回**那一支：把取词钉成一张无分隔的单段卡——
       2026-11-20 起多卡气泡先走「撤某几张卡」（XZ.revokeCards，气泡留在原地），
       那是 _smoke_card_recall 的地盘；这里不钉就会被撤卡分支截胡。 */
    await ev(`(function(){ if (!XZ._pickOdds) XZ._pickOdds = XZ.pick; XZ.pick = function(){ return '好呀'; }; })()`);
    /* a) =100 / 补发=0：最后一条原地变 revoke，不补 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rcProb = 100; XZ.behaviorOf(XZ.contactId()).rcRefix = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '撤回这条试试', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitTa(before, 6000);
    const revoked = await waitFor(async () => {
      const m = await lastTa();
      return m && m.kind === 'revoke' ? m : null;
    }, 8000);
    ok('=100：TA 最后一条原地撤回（kind:revoke、载荷清空）',
      !!revoked && revoked.text === '' && !revoked.quote, revoked && JSON.stringify(revoked).slice(0, 80));
    const domRv = await ev(`document.querySelectorAll('.msg.sys.revoke').length`);
    ok('屏上落了「撤回了一条消息」那行', domRv >= 1, 'count=' + domRv);
    const n1 = await taN();
    await sleep(3500);                    /* 撤回后 0.6~1.8s 是补发窗口，补发=0 不该有 */
    ok('补发=0：撤回后没有新话', (await taN()) === n1, 'n=' + n1);
    /* b) =100 / 补发=100：撤回后再补一条 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rcRefix = 100; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '再撤一条', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitTa(before, 6000);
    await waitFor(async () => {
      const m = await lastTa();
      return m && m.kind === 'revoke' ? m : null;
    }, 8000);
    const n2 = await taN();
    const resend = await waitFor(async () => (await taN()) > n2, 8000);
    ok('补发=100：撤回后又落了一条新话', !!resend, 'taN ' + n2 + ' → ' + (await taN()));
    const lastAfter = await lastTa();
    ok('补发的是普通气泡（不是 revoke）', lastAfter && lastAfter.kind !== 'revoke' && !!(lastAfter.text || lastAfter.media), JSON.stringify(lastAfter).slice(0, 80));
    /* c) 反向 =0 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rcProb = 0; XZ.behaviorOf(XZ.contactId()).rcRefix = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '不撤的对照', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitTa(before, 6000);
    await sleep(4500);                    /* 撤回窗口 1.5~3.5s + 补发窗口 */
    const lastC = await lastTa();
    ok('反向 =0：这条好好的没被撤', !!lastC && lastC.kind !== 'revoke', JSON.stringify(lastC).slice(0, 60));
    /* 本节用完把取词还回去（后面的节照真库抽） */
    await ev(`(function(){ if (XZ._pickOdds) { XZ.pick = XZ._pickOdds; delete XZ._pickOdds; } })()`);

    /* ============ [4] 已读不回 ============ */
    console.log('\n[4] 回不回的闸：已读不回');
    const sysN = async () => (await msgsOf()).filter(m => m.from === 'system' && m.text === '对方已读不回').length;
    /* a) rn=100 → 只落一行，不发气泡 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 100; XZ.save(); })()`);
    let sysBefore = await sysN();
    before = await taN();
    await ev(`XZ.push('me', '你会回我吗', null, XZ.contactId()); XZ.cxReply(false);`);
    const rnLine = await waitFor(async () => (await sysN()) > sysBefore ? 'hit' : '', 6000);
    ok('=100：那一轮不写字，只落「对方已读不回」', rnLine === 'hit', rnLine);
    await sleep(2500);
    ok('那几秒里也没有气泡补落', (await taN()) === before, 'before=' + before);
    /* b) 保底：rn 归 0，上一轮没回 → 这轮必答 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '这轮该回了吧', null, XZ.contactId()); XZ.cxReply(false);`);
    const forced = await waitTa(before, 8000);
    ok('保底：上一轮没回，这一轮必回（不掷骰子）', forced === 'hit', forced);
    /* c) rn=100 连击 → 保底让开：第 2 次起换小注 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 100; XZ.behaviorOf(XZ.contactId()).rnTipProb = 100; XZ.save(); })()`);
    sysBefore = await sysN();
    await ev(`XZ.push('me', '连着不回试试', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await sysN()) > sysBefore, 6000);         /* 第 1 击 */
    await waitSettled();
    await ev(`XZ.push('me', '再连一次', null, XZ.contactId()); XZ.cxReply(false);`);
    const tipTexts = ['消息被阻挡 · 需要静心等待', 'TA 还没想好说什么', 'TA 在翻找字卡中', 'TA 还在忙碌中'];
    const tipLine = await waitFor(async () => {
      const a = await msgsOf();
      for (let i = a.length - 1; i >= 0; i--) {
        if (a[i].from === 'system' && tipTexts.indexOf(a[i].text) >= 0) return a[i].text;
      }
      return '';
    }, 8000);
    ok('两枚都 100＝保底让开，连击第 2 次起换了一句小注', !!tipLine, tipLine);
    /* d) quick 档不掷（「继续说」必答） */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 100; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.cxReply({ quick: true })`);
    const quickHit = await waitTa(before, 6000);
    ok('quick 档不掷：继续说必答（rn 100 也照回）', quickHit === 'hit', quickHit);
    /* e) 反向：开关关掉 */
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnOn = false; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '都关了', null, XZ.contactId()); XZ.cxReply(false);`);
    const offHit = await waitTa(before, 6000);
    ok('反向：开关全关＝照常回话', offHit === 'hit', offHit);
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).rnOn = true; XZ.behaviorOf(XZ.contactId()).rnProb = 0; XZ.behaviorOf(XZ.contactId()).rnTipProb = 0;
      XZ.save();
    })()`);

    /* f2) 真实发送路径：上一轮多气泡还没收尾时再发一句，不能撞 pending 被吞。
       钉住随机数让两条气泡间隔接近 650ms，给第二条消息留出明确的在途窗口。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.bubbles = 2; s.rnProb = 0;
      window.__xzReplyRand = Math.random;
      Math.random = function(){ return 0.99; };
      XZ.save();
    })()`);
    before = await taN();
    await sendFromInput('在途轮的第一句');
    const midRound = await waitFor(async () => (await taN()) > before && await ev(`XZ.cxPending()`) ? 'hit' : '', 6000);
    ok('真实发送：先等到上一轮第一条气泡落地、第二轮仍在途', midRound === 'hit', midRound);
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).rnProb = 100;
      XZ.behaviorOf(XZ.contactId()).rnTipProb = 0;
      Math.random = window.__xzReplyRand;
      delete window.__xzReplyRand;
      XZ.save();
    })()`);
    const tQueued = await ev(`Date.now()`);
    await sendFromInput('在途轮的第二句');
    await waitSettled();
    const falseSilent = await ev(`(function(){
      var t = ${tQueued};
      return (XZ.chat(XZ.contactId()).msgs || []).some(function(m){
        return m.from==='system' && m.t>=t && m.text==='对方已读不回';
      });
    })()`);
    ok('在途时真实发送：前一轮随后答了，后一条不误报已读不回', falseSilent === false);
    ok('连续发送：前一轮的答复没有把后一条吞掉', (await taN()) > before);
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).bubbles = 1; XZ.behaviorOf(XZ.contactId()).rnProb = 0;
      XZ.save();
    })()`);

    /* f3) 2026-12-04 用户截图：前一轮还在等（三点在跳），后一条却落「对方已读不回」——
       屏幕上就是「已读不回」和「正在输入」同时挂着，读作自相矛盾。
       造法：前一条排到 12 秒（真会说话、三点亮满），紧跟着发后一条 rn=100；
       后一条的 5 秒上限到点时，前一轮仍在途，那行不许落，三点照旧在。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 12; s.replyMax = 12; s.rnProb = 0;
      XZ.save();
      var m = XZ.push('me', '前一轮还在等', null, XZ.contactId());
      XZ.cxReply({ cid: XZ.contactId(), trigger: m });
    })()`);
    const tContra = await ev(`Date.now()`);
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.rnProb = 100; s.rnTipProb = 0;
      XZ.save();
      var m = XZ.push('me', '后一条碰巧不回', null, XZ.contactId());
      XZ.cxReply({ cid: XZ.contactId(), trigger: m });
    })()`);
    await sleep(5600);
    const contra = await ev(`(function(){
      var t = ${tContra};
      var a = XZ.chat(XZ.contactId()).msgs || [];
      return {
        line: a.some(function(m){ return m.from === 'system' && m.text === '对方已读不回' && m.t >= t; }),
        dots: !!document.querySelector('.msg-bubble.dots'),
        pending: XZ.cxPending()
      };
    })()`);
    ok('正在输入时不落「对方已读不回」（不是自相矛盾的一屏）', contra.line === false, JSON.stringify(contra));
    ok('那一行没落，三点与在途闸照旧', contra.dots === true && contra.pending === true, JSON.stringify(contra));
    await ev(`(function(){ XZ.cxReplyDel(XZ.contactId()); XZ.flush(); })()`);
    await nav();
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 1; s.replyMax = 1; s.rnProb = 0; s.rnTipProb = 0; XZ.save();
    })()`);

    /* h) 到点上限：数字字符串的 2~2 也必须严格等 2 秒，不能拼成 20.99 秒。
       这条同时守「老档字符串」与「上下限相等多送 0.5 秒」两个时间线问题。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = '2'; s.replyMax = '2'; s.rnProb = 100;
      window.__xzReplyRand = Math.random;
      Math.random = function(){ return 0.99; };
      XZ.save();
    })()`);
    sysBefore = await sysN();
    const tBound = await ev(`Date.now()`);
    await ev(`XZ.push('me', '两秒到点', null, XZ.contactId()); XZ.cxReply(false);`);
    const boundLine = await waitFor(async () => {
      const a = await msgsOf();
      return a.find(m => m.from === 'system' && m.text === '对方已读不回' && m.t >= tBound) || false;
    }, 3500);
    ok('2~2 秒（字符串档）：约 2 秒到点，没有被拼成 20 秒', !!boundLine &&
      boundLine.t - tBound >= 1500 && boundLine.t - tBound <= 2800,
      boundLine ? 'elapsed=' + (boundLine.t - tBound) + 'ms' : 'none');
    await ev(`(function(){
      Math.random = window.__xzReplyRand; delete window.__xzReplyRand;
      XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 1; XZ.save();
    })()`);

    /* h2) 用户口径：1~40 秒的局，一旦判定已读不回，最多 5 秒就触发。
       结果必须在发送时掷定并落档，不能等 40 秒到点才知道自己不会回。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 1; s.replyMax = 40; s.rnProb = 100;
      XZ.save();
    })()`);
    sysBefore = await sysN();
    const tFive = await ev(`Date.now()`);
    const fivePlan = await ev(`(function(){
      XZ.push('me', '五秒内给出不回', null, XZ.contactId());
      var sentAt = Date.now();
      XZ.cxReply(false);
      var r = XZ.data.cxReplyAt;
      return r ? { at:r.at, sentAt:sentAt, silent:r.silent, dice:r.dice } : null;
    })()`);
    ok('发送时预掷：命中已读不回，结果写进在途档', !!fivePlan && fivePlan.silent === 'rn' && fivePlan.dice === true,
      JSON.stringify(fivePlan));
    /* 2026-12-01：产品口径是「上限 5 秒」，不是「恰好 5000ms」。
       发送时刻与排期各取一次 Date.now()，两次之间隔 1ms 就变成 5001 而假红
       （这 1ms 边界一直偶发红）。给 50ms 带宽，判的仍是「没超过上限」。 */
    ok('已读不回等待上限：到点时刻不超过发送后 5 秒', !!fivePlan && fivePlan.at - fivePlan.sentAt <= 5000 + 50,
      fivePlan ? 'wait=' + (fivePlan.at - fivePlan.sentAt) + 'ms' : 'none');
    const fiveLine = await waitFor(async () => {
      const a = await msgsOf();
      return a.find(m => m.from === 'system' && m.text === '对方已读不回' && m.t >= tFive) || false;
    }, 5600);
    ok('1~40 秒的局：已读不回实际在 5 秒内显示', !!fiveLine && fiveLine.t - tFive <= 5500,
      fiveLine ? 'elapsed=' + (fiveLine.t - tFive) + 'ms' : 'none');

    /* h3) 普通回复不受这 5 秒上限影响：仍然按自己的随机区间等待。 */
    const normalPlan = await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 8; s.replyMax = 8; s.rnProb = 0;
      XZ.push('me', '普通回复仍按八秒', null, XZ.contactId());
      XZ.cxReply(false);
      var r = XZ.data.cxReplyAt;
      var out = r ? { wait:r.at-Date.now(), silent:r.silent } : null;
      /* 2026-12-03：题卡作答不再取消真会说话的普通轮，这里不能再用它当清理口；
         直接摘在途档（下一拍 nav() 把页内那只钟一起带走）。 */
      XZ.cxReplyDel(XZ.contactId());
      XZ.flush();
      return out;
    })()`);
    ok('普通回复不被误压到 5 秒：8 秒档仍排在未来', !!normalPlan && normalPlan.wait > 6000 && normalPlan.silent === '',
      JSON.stringify(normalPlan));
    await nav();   /* 把 h3 那只 8 秒钟和页内在途闸一起清掉，别堵住 h4 */

    /* h4) 刷新恢复沿用发送时掷出的 rn，不重掷、也不把 5 秒上限丢掉。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 1; s.replyMax = 40; s.rnProb = 100;
      XZ.push('me', '刷新也守住五秒', null, XZ.contactId());
      XZ.cxReply(false);
      XZ.flush();
    })()`);
    sysBefore = await sysN();
    await nav();
    const replayPlan = await ev(`(function(){
      var r = XZ.data.cxReplyAt;
      return r ? { wait:r.at-Date.now(), silent:r.silent } : null;
    })()`);
    ok('刷新恢复：预掷的已读不回结果还在', !!replayPlan && replayPlan.silent === 'rn', JSON.stringify(replayPlan));
    const replayLine = await waitFor(async () => (await sysN()) > sysBefore, 5600);
    ok('刷新恢复：仍按 5 秒内的原到点时刻显示', replayLine === true);
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 1; XZ.save();
    })()`);

    /* h5) 连续发送的独立沉默钟也要能刷新恢复：原消息带着 noReplyAt。
       ⚠ 2026-12-04：前一轮若是真会说话的普通轮，后一条的「已读不回」会被
       正在输入吞掉（不许「已读不回 + 三点」同屏，见 f3）；所以这里两轮都走
       沉默档，专测独立钟——第一条 t0 落行，第二条晚 4 秒发、按自己的 5 秒落
       （隔开一拍，别让刷新后的补钟恰好撞在一起）。 */
    await ev(`(function(){
      var cid = XZ.contactId(), s = XZ.behaviorOf(cid);
      s.replyMin = 1; s.replyMax = 40; s.rnProb = 100; s.rnTipProb = 0;
      var first = XZ.push('me', '先让上一轮跑着', null, cid);
      XZ.cxReply({ cid:cid, trigger:first });
      XZ.flush();
    })()`);
    await sleep(4000);
    await ev(`(function(){
      var cid = XZ.contactId();
      var second = XZ.push('me', '这条独立五秒', null, cid);
      XZ.cxReply({ cid:cid, trigger:second });
      XZ.flush();
    })()`);
    sysBefore = await sysN();
    await nav();
    const h5First = await waitFor(async () => (await sysN()) > sysBefore, 6000);
    ok('连续发送＋刷新：前一条的独立沉默钟先落', h5First === true);
    ok('连续发送＋刷新：后一条不跟着前一条一起落', (await sysN()) === sysBefore + 1);
    const h5Second = await waitFor(async () => (await sysN()) >= sysBefore + 2, 5000);
    ok('连续发送＋刷新：后一条的独立已读不回钟仍会补落', h5Second === true);
    await ev(`(function(){
      /* 2026-12-03：h5 那 30 秒的一轮是真会说话的普通轮，题卡作答不再取消它；
         这里改用「摘在途档 + 刷新」清理（前者免得 h4 的补钟被它堵住）。 */
      XZ.cxReplyDel(XZ.contactId());
      XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 1;
      XZ.behaviorOf(XZ.contactId()).rnProb = 0; XZ.save();
      XZ.flush();
    })()`);
    await nav();

    /* g) 问答已经作答：当前普通回复轮必须当场结清，不能随后补「已读不回」。
       先造一个 rn=100 必不回复的局，再让题卡在 1 秒内作答；旧逻辑会等到
       聊天钟到点又落一行已读不回，新逻辑应当只留下答案。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 1; s.replyMax = 1; s.bubbles = 1;
      s.rnOn = true; s.rnProb = 100;
      XZ.push('me', '这道题你会怎么答', null, XZ.contactId());
      XZ.cxReply(false);
      XZ.save();
    })()`);
    const wrongCidCancel = await ev(`XZ.cxMarkAnswered('not-this-chat')`);
    ok('问答作答只结清当前联系人：别个会话不误取消', wrongCidCancel === false);
    const askId = await ev(`(function(){
      var m = XZ.push('me', '选一个', { kind:'ask', ask:{
        type:'choice', opts:['嗯','没有'], optImgs:null, imgs:[], pickMax:null,
        status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null,
        noAns:false, dueAt:Date.now()+120
      }}, XZ.contactId());
      XZ.Ask.arm(m, XZ.contactId());
      return m.id;
    })()`);
    const askAnswered = await waitFor(async () => {
      const a = await msgsOf();
      const m = a.find(x => x.id === askId);
      return m && m.ask && m.ask.status === 'answered';
    }, 3000);
    const afterAsk = await ev(`({ pending:XZ.cxPending(), at:XZ.data.cxReplyAt })`);
    ok('问答到点：答案已经落卡', !!askAnswered, askId);
    ok('问答作答：聊天回复轮当场结清、在途钟摘掉', !afterAsk.pending && !afterAsk.at, JSON.stringify(afterAsk));
    const tAsk = await ev(`Date.now()`);
    const taBeforeAskWait = await taN();
    const sysBeforeAskWait = await sysN();
    await sleep(1600);
    const lateSilent = await ev(`(function(){
      var t = ${tAsk};
      return (XZ.chat(XZ.contactId()).msgs || []).some(function(m){
        return m.from==='system' && m.t>=t && m.text==='对方已读不回';
      });
    })()`);
    ok('问答作答后：不再补「已读不回」', lateSilent === false);
    ok('问答作答后：也不再补一条重复的普通气泡', (await taN()) === taBeforeAskWait &&
      (await sysN()) === sysBeforeAskWait);
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 40;
      XZ.behaviorOf(XZ.contactId()).rnProb = 0;
      XZ.save();
    })()`);

    /* g2) 旧问答晚答：只能结清题卡之前的那一轮，不能误取消随后新消息。
       2026-12-03 起「结清」只对**已读不回**那一轮成立——真会说话的普通轮
       不许被题卡答案取消（用户报「发提问卡打断联系人正在回复」）。 */
    const staleAsk = await ev(`(function(){
      var cid = XZ.contactId(), s = XZ.behaviorOf(cid);
      s.replyMin = 8; s.replyMax = 8; s.rnProb = 100;
      var old = XZ.push('me', '很早以前的问题', { kind:'ask', ask:{
        type:'choice', opts:['A','B'], optImgs:null, imgs:[], pickMax:null,
        status:'answered', pickIdx:0, picksIdx:null, order:null, parts:null,
        noAns:false, dueAt:Date.now()-10000
      }}, cid);
      old.t = Date.now()-10000;
      var newer = XZ.push('me', '后来发的新消息', null, cid);
      XZ.cxReply({ cid:cid, trigger:newer });
      var before = XZ.cxPending();
      var changed = XZ.cxMarkAnswered(cid, old);
      var after = XZ.cxPending();
      var cleaned = XZ.cxMarkAnswered(cid, newer);
      return { before:before, changed:changed, after:after, cleaned:cleaned };
    })()`);
    ok('旧问答晚答：不会取消更新消息的回复轮', staleAsk.before && !staleAsk.changed && staleAsk.after,
      JSON.stringify(staleAsk));
    ok('当前消息自己的问答答复：仍能结清「已读不回」那一轮', staleAsk.cleaned === true);

    /* g3) 2026-12-03：题卡答在 TA 正要回话之前落地，不许把这一轮打断。
       普通轮排期 2s（真会说话），题卡先作答；答完在途轮应仍在，
       2s 到点 TA 那一句照常落地。 */
    const realReply = await ev(`(function(){
      var cid = XZ.contactId(), s = XZ.behaviorOf(cid);
      s.replyMin = 2; s.replyMax = 2; s.rnProb = 0; s.bubbles = 1;
      XZ.save();
      var mine = XZ.push('me', '这条还得回我', null, cid);
      XZ.cxReply({ cid:cid, trigger:mine });
      var before = XZ.cxPending();
      var changed = XZ.cxMarkAnswered(cid, { t: Date.now() });
      return { before:before, changed:changed, after:XZ.cxPending() };
    })()`);
    ok('题卡作答不打断真会说话的普通轮（仍在途）',
      realReply.before && realReply.changed === false && realReply.after === true,
      JSON.stringify(realReply));
    const taBeforeReal = await taN();
    await sleep(2600);
    const taAfterReal = await taN();
    ok('题卡作答后：那一轮到点照常落一条回话', taAfterReal > taBeforeReal,
      'ta ' + taBeforeReal + '→' + taAfterReal);
    /* 气泡落地后这一轮还要走完 gap（300~950ms）才 settle，等它自己收口。 */
    const settledReal = await waitFor(async () => !(await ev(`XZ.cxPending()`)), 2500);
    ok('题卡作答后：那一轮自己收口（pending 放开）', settledReal === true);

    /* i) 刷新恢复：聊天钟与题卡都从档上接回来时，问答作答同样要结清回复轮。
       这是「发题后立刻刷新」的真实路径，不能只在当前页面里有效。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 5; s.replyMax = 5; s.rnProb = 100;
      XZ.push('me', '刷新后这题也要答', null, XZ.contactId());
      XZ.cxReply(false);
      var m = XZ.push('me', '刷新后选一个', { kind:'ask', ask:{
        type:'choice', opts:['好','再说'], optImgs:null, imgs:[], pickMax:null,
        status:'waiting', pickIdx:null, picksIdx:null, order:null, parts:null,
        noAns:false, dueAt:Date.now()+1500
      }}, XZ.contactId());
      XZ.Ask.arm(m, XZ.contactId());
      window.__xzReloadAskId = m.id;
      XZ.flush();
    })()`);
    const reloadAskId = await ev(`window.__xzReloadAskId`);
    await nav();
    const reloadAnswered = await waitFor(async () => {
      const a = await msgsOf();
      const m = a.find(x => x.id === reloadAskId);
      return m && m.ask && m.ask.status === 'answered';
    }, 4000);
    const reloadState = await ev(`({ pending:XZ.cxPending(), at:XZ.data.cxReplyAt })`);
    ok('刷新后：补回来的问答正常作答', !!reloadAnswered, reloadAskId);
    ok('刷新后：问答作答也结清补回来的聊天回复轮', !reloadState.pending && !reloadState.at,
      JSON.stringify(reloadState));
    const tReloadAsk = await ev(`Date.now()`);
    await sleep(4000);
    const reloadLateSilent = await ev(`(function(){
      var t = ${tReloadAsk};
      return (XZ.chat(XZ.contactId()).msgs || []).some(function(m){
        return m.from==='system' && m.t>=t && m.text==='对方已读不回';
      });
    })()`);
    ok('刷新后：过了原聊天钟也不再补「已读不回」', reloadLateSilent === false);

    /* ============ [5] 主动开口 asChat / asTick ============ */
    console.log('\n[5] TA 主动开口：排钟、掷中、反向、持久');
    /* 本段专量主动开口：问卷概率归 0，免得 5% 问卷顶掉普通开口把断言搅成 flaky */
    await ev(`(function(){ XZ.settingSet(XZ.contactId(), 'askSurveyPct', 0); XZ.save(); })()`);
    /* a) 没钟＝只排期不投 */
    await ev(`(function(){ delete XZ.data.asAt.c0; XZ.save(); })()`);
    let nA = await taN();
    let rA = await ev(`XZ.asTick()`);
    ok('首拍只排期：钟在未来、话一句没落',
      rA.reason === 'scheduled' && (await clockAhead()) === true && (await taN()) === nA,
      JSON.stringify(rA));
    /* b) 到点掷中：说 minN~maxN 条 */
    await ev(`(function(){
      var c = XZ.asCfg(); c.on = true; c.pct = 100; c.minN = 2; c.maxN = 2; c.minMin = 30; c.maxMin = 30;
      XZ.behaviorOf(XZ.contactId()).asChat = c;
      XZ.data.asAt.c0 = Date.now() - 1000;
      XZ.save();
    })()`);
    nA = await taN();
    let rB = await ev(`XZ.asTick()`);
    ok('到点掷中：一次说了 2 条（minN=maxN=2）',
      rB.spoke === 'c0' && (await taN()) - nA === 2, 'spoke=' + rB.spoke + ' Δ=' + ((await taN()) - nA));
    ok('说完钟重排在未来（不连发）', await clockAhead());
    /* c) 反向 pct=0 */
    await ev(`(function(){ var c = XZ.asCfg(); c.pct = 0; XZ.behaviorOf(XZ.contactId()).asChat = c; XZ.data.asAt.c0 = Date.now() - 1000; XZ.save(); })()`);
    nA = await taN();
    let rC = await ev(`XZ.asTick()`);
    ok('反向 pct=0：重排不投', rC.reason === 'miss' && (await taN()) === nA, JSON.stringify(rC));
    /* d) 反向 on=false */
    await ev(`(function(){ var c = XZ.asCfg(); c.on = false; XZ.behaviorOf(XZ.contactId()).asChat = c; XZ.data.asAt.c0 = Date.now() - 1000; XZ.save(); })()`);
    let rD = await ev(`XZ.asTick()`);
    ok('反向 on=false：钟照走、话不说', rD.reason === 'off', JSON.stringify(rD));
    /* e) 过期（超 3 分钟宽限）＝到点兑现（2026-12-27 iOS 主屏 PWA 口径）：
       后台挂起错过的那一拍，回前台时照常掷一次、只落一轮，随即重排到未来 */
    await ev(`(function(){ var c = XZ.asCfg(); c.on = true; c.pct = 100; c.minN = 2; c.maxN = 2; XZ.behaviorOf(XZ.contactId()).asChat = c; XZ.data.asAt.c0 = Date.now() - 10 * 60000; XZ.save(); })()`);
    nA = await taN();
    let rE = await ev(`XZ.asTick()`);
    ok('过期 10 分钟回前台：照常兑现落一轮（spoke=c0，2 条）',
      rE.spoke === 'c0' && (await taN()) - nA === 2, JSON.stringify(rE));
    ok('兑现完钟重排在未来（只一轮，不连发）', await clockAhead());
    /* e2) 反向：过期但 pct=0 → 重排不投 */
    await ev(`(function(){ var c = XZ.asCfg(); c.on = true; c.pct = 0; XZ.behaviorOf(XZ.contactId()).asChat = c; XZ.data.asAt.c0 = Date.now() - 10 * 60000; XZ.save(); })()`);
    nA = await taN();
    let rE2 = await ev(`XZ.asTick()`);
    ok('过期但 pct=0：只重排不投', rE2.reason === 'miss' && (await taN()) === nA, JSON.stringify(rE2));
    /* f) asAt 进 load 白名单：写档刷新后那只钟还在 */
    const stamp = Date.now() + 12345678;
    await ev(`(function(){ XZ.data.asAt.c0 = ${stamp}; XZ.save(); XZ.flush(); })()`);
    await nav();                          /* 不清档，直接刷新 */
    const after = await ev(`XZ.data.asAt.c0`);
    ok('刷新后 asAt 还在（load 白名单接住了）', after === stamp, 'got=' + after);
    /* g) 字卡库空着＝重排不投（没话可说不硬编） */
    const emptyRes = await ev(`(function(){
      var keep = XZ.data.groups; XZ.data.groups = [];
      var c = XZ.asCfg(); c.on = true; c.pct = 100; XZ.behaviorOf(XZ.contactId()).asChat = c;
      var r = (function(){
        XZ.data.asAt.c0 = Date.now() - 1000;
        return XZ.asTick();
      })();
      XZ.data.groups = keep; XZ.save();
      return r;
    })()`);
    ok('池空＝重排不投（reason:empty）', emptyRes.reason === 'empty', JSON.stringify(emptyRes));

    console.log('\n[6] 跨联系人取卡：主动开口 / 每日留言 / 延迟回话各用目标 cid');
    const scoped = await ev(`(function(){
      var a = 'c0', b = XZ.addContact({name:'范围B'}).id;
      var ga = XZ.newGroup({name:'A专属',category:'主字卡',scope:'own',contactId:a});
      var gb = XZ.newGroup({name:'B专属',category:'主字卡',scope:'own',contactId:b});
      XZ.addCards(ga.id,['A的专属句']); XZ.addCards(gb.id,['B的专属句']);
      XZ.data.groups.forEach(function(g){ g.off = g.id!==ga.id && g.id!==gb.id; });
      XZ.data.activeChat = a;
      var c = XZ.asCfg(b); c.on=true; c.pct=100; c.minN=1; c.maxN=1; c.minMin=30; c.maxMin=30;
      XZ.behaviorOf(b).multiCard = { on:false, pct:0, min:2, max:5, rand:false, syms:[' '] };
      XZ.data.asAt[a] = Date.now()+3600000; XZ.data.asAt[b] = Date.now()-1000;
      XZ.asTick();
      var as = XZ.chat(b).msgs.filter(function(m){return m.from==='ta';});
      var asText = as.length ? as[as.length-1].text : '';
      XZ.dailyLog(b).push({d:new Date().toDateString(),t:Date.now(),text:'给B留言',mine:'给B留言',mineAt:Date.now(),ta:'',taAt:Date.now()-1000,taDone:false,miss:false,cid:b});
      XZ.dailyTick();
      var dm = XZ.chat(b).msgs.filter(function(m){return m.from==='ta'&&m.kind==='daily';});
      var dailyText = dm.length ? dm[dm.length-1].text : '';
      XZ.behaviorOf(b).replyMin=1; XZ.behaviorOf(b).replyMax=1;
      XZ.cardReplyLater(b);
      return {b:b,asText:asText,dailyText:dailyText};
    })()`);
    await sleep(1500);
    const laterText = await ev(`(function(){ var a=XZ.chat(${JSON.stringify(scoped.b)}).msgs.filter(function(m){return m.from==='ta';}); return a.length?a[a.length-1].text:''; })()`);
    ok('主动开口用目标联系人的专属池', scoped.asText === 'B的专属句', JSON.stringify(scoped));
    ok('每日留言用目标联系人的专属池', scoped.dailyText === 'B的专属句', JSON.stringify(scoped));
    ok('延迟回话用目标联系人的专属池', laterText === 'B的专属句', laterText);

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
