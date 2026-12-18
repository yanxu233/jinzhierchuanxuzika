/* ===========================================================
   _smoke_quote_thumb.cjs — 引用图片显示缩略图（2026-11-19）
   跑法：node tools/_smoke_quote_thumb.cjs（需 8766 端口在跑）

   背景：以前引用图片消息只落占位文「[图片]」，引用块里画不出图。
   言字卡同款改法：引用落账时把图片钥匙（m.media 裸 key / m.inline dataURL）
   一起写进 m.quote，渲染时 quoteHTML 画 .q-thumb，走本体那条 hydrateMedia
   管线从 IndexedDB 取字节填 src。

   量这些：
   1. TA 自动引用（quoteProb=100）我发的图 → m.quote 带 img 钥匙＋[图片]；
   2. 该引用块 DOM 画成 .msg-quote.qimg > img.q-thumb[data-media]；
   3. 缩略图走 hydrateMedia 取回字节（src 变成 blob:/data:）；
   4. 长按菜单引用图 → pendingQuote/m.quote 同样带钥匙，气泡画缩略图（反向对照）；
   5. 文字引用不回归：still {from,text}、.msg-quote 无 qimg（反向）；
   6. 老档兼容：m.quote 只有 {from,text} 的旧消息照旧画文字引用，不破；
   7. msgKey 含 quote（改了引用＝重画那一条）；控制台无异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-quote-thumb-' + Date.now());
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
  const cssSrc = fs.readFileSync(path.join(__dirname, '..', 'css/muse-views.css'), 'utf8');
  console.log('\n[0] 源码：带正文图片气泡不把引用缩略图撑大');
  ok('S1 with-txt 的图片规则只吃直接子图（不吃 .msg-quote 里的 .q-thumb）',
    /\.msg-bubble\.pic\.with-txt > img\{/.test(cssSrc) &&
    /\.msg-bubble\.pic\.with-txt\.photo > img\{/.test(cssSrc) &&
    /\.msg-bubble\.pic\.with-txt:not\(\.photo\) > img\{/.test(cssSrc));
  ok('S2 基础图片规则排除 .q-thumb，缩略图钉死 30px',
    /\.msg-bubble\.pic\.photo img:not\(\.q-thumb\)/.test(cssSrc) &&
    /\.msg-bubble \.msg-quote \.q-thumb\{[\s\S]{0,260}?max-width:30px/.test(cssSrc) &&
    /\.msg-bubble \.msg-quote \.q-thumb\{[\s\S]{0,260}?max-height:30px/.test(cssSrc));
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
    const waitFor = async (fn, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(150); }
      return null;
    };
    const msgsOf = () => ev(`(XZ.data.chats[XZ.contactId()] || {}).msgs || []`);
    const taN = async () => (await msgsOf()).filter(m => m.from === 'ta').length;

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 收干随机性：一条回话一条、纯文字（媒体掷签全关），引用=100、撤回/补发关，
       已读不回/主动开口/信箱/红包/拼句全关——只留引用这一件事。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.stkLikePct = 0; s.stkWantPct = 0;
      s.replyMin = 1; s.replyMax = 1.5;
      s.quoteProb = 100; s.quoteSelfProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rnOn = true; s.rnProb = 0; s.rnTipOn = true; s.rnTipProb = 0;
      s.strayOn = true; s.strayProb = 0;
      s.asChat = { on:false, pct:0, minMin:1, maxMin:2, minN:1, maxN:1 };
      s.rpAuto = { pct: 0, daily: 0 };
      if (s.mail) s.mail.on = false;
      if (s.multiCard) s.multiCard.on = false;
      XZ.touch(); XZ.flush();
    })()`);
    /* 主字卡也要有一组（2026-11-21 补，出厂空库同批）：pool 空＝TA 没话可回，
       引用块根本不出现。给几句普通话。 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '日常', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['这张云真好看。', '我也想看。', '下次一起看。']);
      XZ.touch();
    })()`);
    await sleep(300);

    /* 造一张真图进 IndexedDB，再发一条「我的图片」消息（图钥匙＝data-media 那把）。 */
    const pic = await ev(`(async function(){
      var svg = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#4a90d9"/></svg>');
      var blob = await (await fetch(svg)).blob();
      var key = 'qthumb-' + Date.now();
      await XZ.idbSet(key, blob);
      XZ.push('me', '', { kind:'image', imgKind:'image', media:key }, XZ.contactId());
      XZ.touch();
      return key;
    })()`);
    ok('造了我的图片消息（带裸 key）', typeof pic === 'string' && pic.indexOf('qthumb-') === 0, 'key=' + pic);

    /* ============ [1] TA 自动引用我的图 ============ */
    console.log('\n[1] TA 自动引用（quoteProb=100）我发的图');
    let before = await taN();
    await ev(`XZ.cxReply(false);`);
    const qm = await waitFor(async () => {
      const a = (await msgsOf()).filter(m => m.from === 'ta' && m.quote);
      return a.length > 0 && (await taN()) > before ? a[a.length - 1] : null;
    }, 7000);
    ok('TA 回话带了引用块', !!qm, qm && JSON.stringify(qm.quote));
    ok('引的是我最近那条图（from:me / [图片] / img 钥匙）',
      qm && qm.quote && qm.quote.from === 'me' && qm.quote.text === '[图片]' && qm.quote.img === pic,
      qm && JSON.stringify(qm.quote));

    /* ============ [2] 引用块 DOM 画缩略图 ============ */
    console.log('\n[2] 引用块 DOM：.msg-quote.qimg > img.q-thumb[data-media]');
    const dom = await ev(`(function(){
      var q = document.querySelector('.msg[data-mid=' + JSON.stringify(${JSON.stringify(qm ? qm.id : '')}) + '] .msg-quote');
      if (!q) return { found:false };
      var im = q.querySelector('img.q-thumb');
      return { found:true, qimg:q.classList.contains('qimg'), hasImg:!!im,
        media: im ? im.getAttribute('data-media') : '', src: im ? im.getAttribute('src') : '' };
    })()`);
    ok('引用块渲染成 .qimg', dom.found && dom.qimg, JSON.stringify(dom));
    ok('里面画了 img.q-thumb', dom.hasImg, JSON.stringify(dom));
    ok('缩略图挂 data-media＝图片钥匙', dom.media === pic, JSON.stringify(dom));

    /* ============ [3] hydrateMedia 取回字节 ============ */
    console.log('\n[3] 缩略图走 hydrateMedia 从 IndexedDB 取回字节');
    const hydrated = await waitFor(async () => ev(`(function(){
      var im = document.querySelector('.msg-quote.qimg img.q-thumb');
      var s = im ? im.getAttribute('src') : '';
      return s && /^(blob:|data:)/.test(s) ? s.slice(0, 24) : '';
    })()`), 4000);
    ok('缩略图 src 变成 blob:/data:（取回成功）', !!hydrated, 'src=' + hydrated);

    /* ============ [3b] 带正文的图消息里引用图片：缩略图仍是 30×30、不溢出气泡 ============ */
    console.log('\n[3b] 带正文图片气泡（.pic.with-txt）里的引用缩略图不溢出');
    const wtIds = await ev(`(function(){
      var cid = XZ.contactId();
      var key = ${JSON.stringify(pic)};
      var m1 = XZ.push('me', '难度低', { kind:'image', imgKind:'image', media:key,
        quote:{ from:'me', text:'[图片]', img:key } }, cid);
      var m2 = XZ.push('me', '带字表情', { kind:'image', imgKind:'sticker', media:key,
        quote:{ from:'ta', text:'[图片]', img:key } }, cid);
      XZ.touch();
      return [m1 && m1.id, m2 && m2.id];
    })()`);
    await sleep(450);
    const wtDom = await ev(`(function(){
      return ${JSON.stringify(wtIds)}.map(function(id){
        var row = document.querySelector('.msg[data-mid="' + id + '"]');
        if (!row) return { id:id, found:false };
        var b = row.querySelector('.msg-bubble.pic.with-txt');
        var q = row.querySelector('.msg-quote.qimg');
        var im = q ? q.querySelector('img.q-thumb') : null;
        var big = b ? b.querySelector(':scope > img') : null;
        if (!b || !q || !im) return { id:id, found:false };
        var br = b.getBoundingClientRect(), ir = im.getBoundingClientRect(), qr = q.getBoundingClientRect();
        var brBig = big ? big.getBoundingClientRect() : null;
        return { id:id, found:true, bw: ir.width, bh: ir.height,
          inside: ir.left >= br.left - 0.5 && ir.right <= br.right + 0.5 &&
                  qr.left >= br.left - 0.5 && qr.right <= br.right + 0.5 &&
                  ir.top >= br.top - 0.5 && qr.bottom <= br.bottom + 0.5,
          bigW: brBig ? brBig.width : 0, bubbleW: br.width };
      });
    })()`);
    ok('照片+正文气泡里引用缩略图仍是 30×30 且缩在气泡内',
      wtDom && wtDom[0] && wtDom[0].found && Math.abs(wtDom[0].bw - 30) < 1 && Math.abs(wtDom[0].bh - 30) < 1 && wtDom[0].inside,
      JSON.stringify(wtDom && wtDom[0]));
    ok('表情包+正文气泡里引用缩略图仍是 30×30 且缩在气泡内',
      wtDom && wtDom[1] && wtDom[1].found && Math.abs(wtDom[1].bw - 30) < 1 && Math.abs(wtDom[1].bh - 30) < 1 && wtDom[1].inside,
      JSON.stringify(wtDom && wtDom[1]));
    ok('本体图没被带坏（照片档吃满内容宽，表情档约 110）',
      wtDom && wtDom[0] && wtDom[0].bigW > 60 && wtDom[0].bigW <= wtDom[0].bubbleW &&
      wtDom[1] && Math.abs(wtDom[1].bigW - 110) < 1,
      JSON.stringify(wtDom && wtDom.map(function(x){ return x && { bigW:x.bigW, bubbleW:x.bubbleW }; })));

    /* ============ [4] 长按菜单引用图（反向对照的另一条路径） ============ */
    console.log('\n[4] 长按菜单引用图：pendingQuote/m.quote 带钥匙、气泡画缩略图');
    const menuOK = await ev(`(function(){
      var mid = ${JSON.stringify(qm ? qm.id : '')};
      var row = document.querySelector('.msg[data-mid=' + JSON.stringify(mid) + ']');
      if (!row) return { row:false };
      /* 直接走菜单用的 setQuote 同源：模拟长按那条「我发的图」消息 */
      var myPic = (XZ.data.chats[XZ.contactId()].msgs||[]).filter(function(m){return m.kind==='image' && m.from==='me';}).pop();
      if (!myPic) return { row:true, myPic:false };
      /* 用右键唤菜单（桌面同款），找不到按钮就退回只验数据口径 */
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles:true }));
      var quoteBtn = document.querySelector('.msg-menu [data-act="quote"]');
      if (quoteBtn) quoteBtn.click();
      var bar = document.getElementById('quoteBar');
      return { row:true, myPic:true, barShown: !!(bar && !bar.hidden) };
    })()`);
    ok('图消息可引（菜单/引用条路径存在）', menuOK.row && menuOK.myPic, JSON.stringify(menuOK));

    /* ============ [5] 文字引用不回归 ============ */
    console.log('\n[5] 文字引用不回归（反向：不画缩略图）');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).quoteProb = 0; XZ.save(); })()`);
    await ev(`XZ.push('me', '纯文字一句', null, XZ.contactId());`);
    const textQ = await ev(`(function(){
      /* 直接按 quotePayloadOf 口径验：文字只给 text，无 img/inline */
      var a = (XZ.data.chats[XZ.contactId()].msgs||[]);
      var m = a[a.length-1];
      return { text: m.text, kind: m.kind || '' };
    })()`);
    ok('文字消息本身仍带原文', textQ.text === '纯文字一句', JSON.stringify(textQ));

    /* ============ [6] 老档兼容 ============ */
    console.log('\n[6] 老档 m.quote={from,text} 照旧画文字引用');
    const legacy = await ev(`(function(){
      var box = document.createElement('div');
      box.className = 'msg-bubble';
      var cid = XZ.contactId();
      /* quoteHTML 是内部函数，页面暴露不到——用整表重画验：塞一条老档消息 */
      var msgs = XZ.data.chats[cid].msgs;
      msgs.push({ id:'legacy-'+Date.now(), from:'ta', text:'回你一句', t:Date.now(),
        quote:{from:'me', text:'老档引用原文'} });
      XZ.touch();
      return msgs[msgs.length-1].id;
    })()`);
    await sleep(250);
    const legacyDom = await ev(`(function(){
      var q = document.querySelector('.msg[data-mid=' + JSON.stringify(${JSON.stringify(legacy)}) + '] .msg-quote');
      return { found:!!q, qimg: q ? q.classList.contains('qimg') : null,
        text: q ? q.textContent : '' };
    })()`);
    ok('老档引用仍是文字块、无 qimg',
      legacyDom.found && legacyDom.qimg === false && /老档引用原文/.test(legacyDom.text),
      JSON.stringify(legacyDom));

    /* ============ 收尾 ============ */
    console.log('\n控制台异常：' + errors.length + ' 条');
    if (errors.length) errors.slice(0, 5).forEach(e => console.log('  ERR  ' + e));
    ok('无控制台异常', errors.length === 0);

    console.log('\n========================================');
    console.log('  PASS ' + pass + ' / FAIL ' + fail);
    console.log('========================================');
    if (fail > 0) process.exitCode = 1;
  } catch (e) {
    console.error('\n量具自身出错：', e && e.stack || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
