/* ===========================================================
   _smoke_reply_odds.cjs — 回话概率补全（2026-11-19，照言字卡 v32.2.9）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_reply_odds.cjs（CDP，需 Chrome）

   言字卡 defaults.behavior 里序字卡原先缺的五组，逐组量（带反向对照）：
   1. 面板：回复设置 →【聊天】三节新行都在、出厂值对、绑定真的写进 settings。
   2. 引用（quoteProb）：=100 → TA 回话带我最近一条话的引用块（m.quote + .msg-quote）；
      =0 反向不挂；我唯一一条被撤回时跳过（不引「撤回了一条消息」）。
   3. 撤回与补发（rcProb/rcRefix）：=100/0 → 回话最后一条原地变 kind:'revoke'、不补发；
      =100/100 → 撤回后再补一条；=0 反向谁也不撤。
   4. 已读不回 / 话没说出口：rn=100 → 只落「对方已读不回」不发气泡；保底＝
      下一轮必回（rn 归 0 后仍必答）；两枚都 100 时保底让开、连击第 2 次起换小注；
      stray=100 优先于 rn=100；quick 档（继续说）不掷；两开关全关反向照常回。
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

    /* ============ [1] 面板：三节新行、出厂值、绑定（先量，别被后面的收随机盖掉） ============ */
    console.log('\n[1] 回复设置 →【聊天】：新行都在、出厂值对、绑定写档');
    const panel = await ev(`(function(){
      XZ.openReplySettings();
      var g = function(id){ var el = document.querySelector('#' + id); return el ? (el.type === 'checkbox' ? el.checked : el.value) : null; };
      var out = {
        rnOn: g('stRnOn'), rnProb: g('stRnProb'), rnTipOn: g('stRnTipOn'), rnTipProb: g('stRnTipProb'),
        strayOn: g('stStrayOn'), strayProb: g('stStrayProb'),
        quote: g('stQuote'), rc: g('stRc'), rcFix: g('stRcFix'),
        asOn: g('stAsOn'), asPct: g('stAsPct'), asMin: g('stAsMin'), asMax: g('stAsMax'), asNMin: g('stAsNMin'), asNMax: g('stAsNMax')
      };
      XZ.closeSheet();
      return out;
    })()`);
    ok('已读不回 出厂 开·20·换说明语 开·35', panel.rnOn === true && panel.rnProb === '20' && panel.rnTipOn === true && panel.rnTipProb === '35', JSON.stringify(panel));
    ok('话没说出口 出厂 开·5', panel.strayOn === true && panel.strayProb === '5', 'stray=' + panel.strayProb);
    ok('引用/撤回/补发 出厂 30·25·35', panel.quote === '30' && panel.rc === '25' && panel.rcFix === '35', 'q=' + panel.quote + ' rc=' + panel.rc + ' fix=' + panel.rcFix);
    ok('主动开口 出厂 开·30·1~10分·1~2条', panel.asOn === true && panel.asPct === '30' && panel.asMin === '1' && panel.asMax === '10' && panel.asNMin === '1' && panel.asNMax === '2', JSON.stringify(panel));
    const bindTest = await ev(`(function(){
      XZ.openReplySettings();
      var q = document.querySelector('#stQuote'), p = document.querySelector('#stAsPct');
      q.value = 77; q.dispatchEvent(new Event('change'));
      p.value = 66; p.dispatchEvent(new Event('change'));
      XZ.closeSheet();
      return { quoteProb: XZ.data.settings.quoteProb, pct: XZ.asCfg().pct };
    })()`);
    ok('输入框 change → settings 真的变了（quoteProb/asChat.pct）',
      bindTest.quoteProb === 77 && bindTest.pct === 66, JSON.stringify(bindTest));
    await ev(`(function(){ XZ.data.settings.quoteProb = 0; XZ.data.settings.asChat.pct = 0; XZ.save(); })()`);

    /* 收干随机性：一条回话一条、纯文字（媒体/拍一拍/收纳/拼句全关）、信箱闭嘴，
       红包自动与「一起听」的 TA 邀请也关掉（它们都在「回完一批话」那个收尾上掷签，
       不关的话任何一轮都可能多出一张卡搅局）；回话等 1~1.5 秒。 */
    await ev(`(function(){
      var s = XZ.data.settings;
      s.pokeProb = 0; s.bubbles = 1;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.stkLikePct = 0; s.stkWantPct = 0;
      s.replyMin = 1; s.replyMax = 1.5;
      s.quoteProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rnOn = true; s.rnProb = 0; s.rnTipOn = true; s.rnTipProb = 0;
      s.strayOn = true; s.strayProb = 0;
      s.rpAuto = { pct: 0, daily: 0 };
      try { var pc = XZ.plCfg(); pc.reqProb = 0; XZ.data.settings.player = pc; } catch (e) {}
      if (s.mail) s.mail.on = false;
      s.multiCard = Object.assign({}, s.multiCard || {}, { on: false });
      XZ.touch(); XZ.flush();
    })()`);
    await sleep(300);

    /* ============ [2] 引用 quoteProb ============ */
    console.log('\n[2] 引用：TA 回话带上你最近一条话');
    await ev(`(function(){ XZ.data.settings.quoteProb = 100; XZ.save(); })()`);
    await ev(`XZ.push('me', '我最近说的这句', null, XZ.contactId()); XZ.cxReply(false);`);
    let qm = await waitFor(async () => {
      const a = (await msgsOf()).filter(m => m.from === 'ta' && m.quote);
      return a.length ? a[a.length - 1] : null;
    }, 6000);
    ok('=100：回话带了引用块', !!qm, qm && JSON.stringify(qm.quote));
    ok('引用的是我最近那句（from:me / 原文）',
      qm && qm.quote && qm.quote.from === 'me' && qm.quote.text === '我最近说的这句',
      qm && JSON.stringify(qm.quote));
    const domQ = await ev(`document.querySelectorAll('.msg-quote').length`);
    ok('屏上画出了引用块（.msg-quote）', domQ >= 1, 'count=' + domQ);
    /* 反向：=0 不挂 */
    await ev(`(function(){ XZ.data.settings.quoteProb = 0; XZ.save(); })()`);
    let before = await taN();
    await ev(`XZ.push('me', '再测一句', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 6000);
    const noQ = await ev(`(function(){ var a = (XZ.data.chats[XZ.contactId()]||{}).msgs||[]; for (var i=a.length-1;i>=0;i--) if (a[i].from==='ta') return a[i].quote ? 'has' : 'none'; return 'none'; })()`);
    ok('反向 =0：这一条没挂引用', noQ === 'none', noQ);
    /* 我的正话**全都**被撤回＝没有可引的，这条就不挂引用
       （撤回的那条没有正文；往前找也找不到，就不硬引）。 */
    await ev(`(function(){
      XZ.data.settings.quoteProb = 100; XZ.save();
      var a = (XZ.data.chats[XZ.contactId()]||{}).msgs||[];
      for (var i = a.length - 1; i >= 0; i--) {
        if (a[i].from === 'me' && !a[i].kind) XZ.revokeMsg(a[i]);
      }
      XZ.touch();
    })()`);
    before = await taN();
    await ev(`XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 6000);
    const noQ2 = await ev(`(function(){ var a = (XZ.data.chats[XZ.contactId()]||{}).msgs||[]; for (var i=a.length-1;i>=0;i--) if (a[i].from==='ta') return a[i].quote ? 'has' : 'none'; return 'none'; })()`);
    ok('我唯一的正话被撤回＝这条不挂引用（撤回的那条没有正文可引）', noQ2 === 'none', noQ2);
    await ev(`(function(){ XZ.data.settings.quoteProb = 0; XZ.save(); })()`);

    /* ============ [3] 撤回与补发 rcProb / rcRefix ============ */
    console.log('\n[3] 撤回与补发：说错又撤回');
    /* 本节验的是**整条撤回**那一支：把取词钉成一张无分隔的单段卡——
       2026-11-20 起多卡气泡先走「撤某几张卡」（XZ.revokeCards，气泡留在原地），
       那是 _smoke_card_recall 的地盘；这里不钉就会被撤卡分支截胡。 */
    await ev(`(function(){ if (!XZ._pickOdds) XZ._pickOdds = XZ.pick; XZ.pick = function(){ return '好呀'; }; })()`);
    /* a) =100 / 补发=0：最后一条原地变 revoke，不补 */
    await ev(`(function(){ XZ.data.settings.rcProb = 100; XZ.data.settings.rcRefix = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '撤回这条试试', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 6000);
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
    await ev(`(function(){ XZ.data.settings.rcRefix = 100; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '再撤一条', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 6000);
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
    await ev(`(function(){ XZ.data.settings.rcProb = 0; XZ.data.settings.rcRefix = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '不撤的对照', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 6000);
    await sleep(4500);                    /* 撤回窗口 1.5~3.5s + 补发窗口 */
    const lastC = await lastTa();
    ok('反向 =0：这条好好的没被撤', !!lastC && lastC.kind !== 'revoke', JSON.stringify(lastC).slice(0, 60));
    /* 本节用完把取词还回去（后面的节照真库抽） */
    await ev(`(function(){ if (XZ._pickOdds) { XZ.pick = XZ._pickOdds; delete XZ._pickOdds; } })()`);

    /* ============ [4] 已读不回 / 话没说出口 ============ */
    console.log('\n[4] 回不回的闸：已读不回 / 话没说出口');
    const sysN = async () => (await msgsOf()).filter(m => m.from === 'system' && (m.text === '对方已读不回' || m.text === '有句话没说出口')).length;
    /* a) rn=100 → 只落一行，不发气泡 */
    await ev(`(function(){ XZ.data.settings.rnProb = 100; XZ.data.settings.strayProb = 0; XZ.save(); })()`);
    let sysBefore = await sysN();
    before = await taN();
    await ev(`XZ.push('me', '你会回我吗', null, XZ.contactId()); XZ.cxReply(false);`);
    const rnLine = await waitFor(async () => (await sysN()) > sysBefore ? 'hit' : '', 6000);
    ok('=100：那一轮不写字，只落「对方已读不回」', rnLine === 'hit', rnLine);
    await sleep(2500);
    ok('那几秒里也没有气泡补落', (await taN()) === before, 'before=' + before);
    /* b) 保底：rn 归 0，上一轮没回 → 这轮必答 */
    await ev(`(function(){ XZ.data.settings.rnProb = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '这轮该回了吧', null, XZ.contactId()); XZ.cxReply(false);`);
    const forced = await waitFor(async () => (await taN()) > before ? 'hit' : '', 8000);
    ok('保底：上一轮没回，这一轮必回（不掷骰子）', forced === 'hit', forced);
    /* c) 两枚都 100 → 保底让开：连击第 2 次起换小注 */
    await ev(`(function(){ XZ.data.settings.rnProb = 100; XZ.data.settings.rnTipProb = 100; XZ.save(); })()`);
    sysBefore = await sysN();
    await ev(`XZ.push('me', '连着不回试试', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await sysN()) > sysBefore, 6000);         /* 第 1 击 */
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
    /* d) stray 优先于 rn（拿落行的时间戳当记号，别认上一轮的旧行） */
    await ev(`(function(){ XZ.data.settings.strayProb = 100; XZ.data.settings.rnProb = 100; XZ.save(); })()`);
    const tD = await ev(`Date.now()`);
    await ev(`XZ.push('me', '先掷哪枚', null, XZ.contactId()); XZ.cxReply(false);`);
    const strayLine = await waitFor(async () => {
      const a = await msgsOf();
      for (let i = a.length - 1; i >= 0; i--) {
        if (a[i].from === 'system' && a[i].t > tD) {
          if (a[i].text === '有句话没说出口') return 'stray';
          if (a[i].text === '对方已读不回') return 'rn';
        }
      }
      return '';
    }, 6000);
    ok('两枚都 100：先掷「话没说出口」（它优先）', strayLine === 'stray', strayLine);
    /* e) quick 档不掷（「继续说」必答） */
    await ev(`(function(){ XZ.data.settings.rnProb = 100; XZ.data.settings.strayProb = 100; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.cxReply({ quick: true })`);
    const quickHit = await waitFor(async () => (await taN()) > before ? 'hit' : '', 6000);
    ok('quick 档不掷：继续说必答（rn/stray 全 100 也照回）', quickHit === 'hit', quickHit);
    /* f) 反向：两枚开关全关 */
    await ev(`(function(){ XZ.data.settings.rnOn = false; XZ.data.settings.strayOn = false; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '都关了', null, XZ.contactId()); XZ.cxReply(false);`);
    const offHit = await waitFor(async () => (await taN()) > before ? 'hit' : '', 6000);
    ok('反向：开关全关＝照常回话', offHit === 'hit', offHit);
    await ev(`(function(){
      XZ.data.settings.rnOn = true; XZ.data.settings.rnProb = 0; XZ.data.settings.rnTipProb = 0;
      XZ.data.settings.strayOn = true; XZ.data.settings.strayProb = 0;
      XZ.save();
    })()`);

    /* ============ [5] 主动开口 asChat / asTick ============ */
    console.log('\n[5] TA 主动开口：排钟、掷中、反向、持久');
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
      XZ.data.settings.asChat = c;
      XZ.data.asAt.c0 = Date.now() - 1000;
      XZ.save();
    })()`);
    nA = await taN();
    let rB = await ev(`XZ.asTick()`);
    ok('到点掷中：一次说了 2 条（minN=maxN=2）',
      rB.spoke === 'c0' && (await taN()) - nA === 2, 'spoke=' + rB.spoke + ' Δ=' + ((await taN()) - nA));
    ok('说完钟重排在未来（不连发）', await clockAhead());
    /* c) 反向 pct=0 */
    await ev(`(function(){ var c = XZ.asCfg(); c.pct = 0; XZ.data.settings.asChat = c; XZ.data.asAt.c0 = Date.now() - 1000; XZ.save(); })()`);
    nA = await taN();
    let rC = await ev(`XZ.asTick()`);
    ok('反向 pct=0：重排不投', rC.reason === 'miss' && (await taN()) === nA, JSON.stringify(rC));
    /* d) 反向 on=false */
    await ev(`(function(){ var c = XZ.asCfg(); c.on = false; XZ.data.settings.asChat = c; XZ.data.asAt.c0 = Date.now() - 1000; XZ.save(); })()`);
    let rD = await ev(`XZ.asTick()`);
    ok('反向 on=false：钟照走、话不说', rD.reason === 'off', JSON.stringify(rD));
    /* e) 过期（超 3 分钟宽限）＝只重排不补发 */
    await ev(`(function(){ var c = XZ.asCfg(); c.on = true; c.pct = 100; XZ.data.settings.asChat = c; XZ.data.asAt.c0 = Date.now() - 10 * 60000; XZ.save(); })()`);
    nA = await taN();
    let rE = await ev(`XZ.asTick()`);
    ok('过期不补发：只重排（后台冻结回来的口径）', rE.reason === 'stale' && (await taN()) === nA, JSON.stringify(rE));
    /* f) asAt 进 load 白名单：写档刷新后那只钟还在 */
    const stamp = Date.now() + 12345678;
    await ev(`(function(){ XZ.data.asAt.c0 = ${stamp}; XZ.save(); XZ.flush(); })()`);
    await nav();                          /* 不清档，直接刷新 */
    const after = await ev(`XZ.data.asAt.c0`);
    ok('刷新后 asAt 还在（load 白名单接住了）', after === stamp, 'got=' + after);
    /* g) 字卡库空着＝重排不投（没话可说不硬编） */
    const emptyRes = await ev(`(function(){
      var keep = XZ.data.groups; XZ.data.groups = [];
      var r = (function(){
        XZ.data.asAt.c0 = Date.now() - 1000;
        return XZ.asTick();
      })();
      XZ.data.groups = keep; XZ.save();
      return r;
    })()`);
    ok('池空＝重排不投（reason:empty）', emptyRes.reason === 'empty', JSON.stringify(emptyRes));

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
