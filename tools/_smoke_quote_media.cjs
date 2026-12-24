/* ===========================================================
   _smoke_quote_media.cjs — 引用消息后发送表情包 / 图片也显示引用（2026-12-24）
   跑法：node tools/_smoke_quote_media.cjs
         XZ_SERVE=dist node tools/_smoke_quote_media.cjs（量产物）

   用户：「聊天里引用联系人的消息发送表情包或图片，无法显示出引用」。
   病根两处：
     ① sendPic / sendSticker（表情包面板「直发」与文字表情直发）没把
        pendingQuote 随消息一起落账，只有文字发送 send() 带了；
     ② bodyOf 的纯图（无正文 kind:'image'）分支和文字表情（kind:'sticker'）
        分支没调 quoteHTML，就算 m.quote 有值也画不出来。
   量这些：
     [0] 源码/样式：sendPic/sendSticker 带 quote 并清引用条；两个渲染分支调 quoteHTML；
         v498 给 .pic.has-quote / .stk.has-quote 补留白与大 emoji 回退气泡底。
     [1] 真用户路径：右键 TA 消息 → 引用 → 表情包面板点 emoji 直发 →
         m.quote 落账、气泡画出 .msg-quote、引用条收起。
     [2] 真用户路径：引用后表情包面板点表情包（真图）直发 →
         m.quote 落账、纯图气泡里画出 .msg-quote（含 .has-quote）。
     [3] 反向：不引用直发文字表情/表情包 → 没有 .msg-quote、没有 .has-quote。
     [4] 引用图片消息（带 img 钥匙）后发表情包 → 引用块缩略图 .q-thumb 也在。
     [5] 引用条 ✕ 取消后再发图 → 不带 quote（反向）。
     [6] 零控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-qmedia-' + Date.now());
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

  /* ---- 静态：源码与样式（永远读源码，不读 dist） ---- */
  const src = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  console.log('\n[0] 源码与样式');
  ok('S1 sendPic 发送时带上 pendingQuote 并收起引用条',
    /function sendPic\([\s\S]{0,1200}var pq = pendingQuote;\s*pendingQuote = null;[\s\S]{0,600}if \(pq\) exPic\.quote = pq;[\s\S]{0,200}if \(pq\) paintQuoteBar\(\);/.test(src));
  ok('S2 sendSticker 发送时带上 pendingQuote 并收起引用条',
    /function sendSticker\([\s\S]{0,800}var pq = pendingQuote;\s*pendingQuote = null;[\s\S]{0,500}if \(pq\) extra\.quote = pq;[\s\S]{0,300}if \(pq\) paintQuoteBar\(\);/.test(src));
  ok('S3 文字表情分支调 quoteHTML',
    /if \(m\.kind === 'sticker'\) \{[\s\S]{0,400}quoteHTML\(m\)[\s\S]{0,200}XZ\.esc\(m\.text\)/.test(src));
  ok('S4 纯图分支调 quoteHTML 并挂 has-quote',
    /var qHtml = quoteHTML\(m\);[\s\S]{0,220}has-quote[\s\S]{0,120}qHtml \+ grid/.test(src));
  ok('S5 样式 v498：纯图/表情带引用留白 + 大 emoji 回退气泡底',
    /v498/.test(css) &&
    /\.msg-bubble\.pic\.has-quote\{padding:9px 10px 5px\}/.test(css) &&
    /\.msg-bubble\.stk\.has-quote \.msg-quote\{/.test(css) &&
    /\.msg-bubble\.stk\.big-emoji\.has-quote\{/.test(css));
  ok('S6 录音发送时带上 pendingQuote 并收起引用条',
    /XZ\.media\.put\(XZ\.media\.keyOf\('voice'\), blob\)\.then\(function \(key\) \{[\s\S]{0,500}var pq = pendingQuote;\s*pendingQuote = null;[\s\S]{0,300}if \(pq\) exVoice\.quote = pq;[\s\S]{0,300}if \(pq\) paintQuoteBar\(\);/.test(src));
  ok('S7 语音分支调 quoteHTML 并挂 has-quote；点引用不播语音',
    /if \(m\.kind === 'voice'\) \{[\s\S]{0,450}var vq = quoteHTML\(m\);[\s\S]{0,260}vq \+/.test(src) &&
    /closest\('\.msg-quote'\)\) return;\s*playVoice\(el\)/.test(src) &&
    /\.msg-bubble\.voice\.has-quote\{flex-wrap:wrap/.test(css) &&
    /\.msg-bubble\.voice\.has-quote \.msg-quote\{flex:0 0 100%/.test(css));
  ok('S8 礼盒引用载荷不再空白（有 items 列名，没留言也给占位）',
    /else if \(k === 'giftbox'\) \{[\s\S]{0,360}gbNames[\s\S]{0,200}'\[礼盒\] ' \+/.test(src));

  /* ---- 自起 dev server（dist 档就服务产物目录） ---- */
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(SERVE, p);
    if (!fp.startsWith(SERVE) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end('no'); return;
    }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript'
      : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json'
      : ext === '.png' ? 'image/png' : ext === '.jpg' ? 'image/jpeg'
      : ext === '.woff2' ? 'font/woff2' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const SRV_PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SRV_PORT + '/index.html';
  console.log('  (自起 dev server :' + SRV_PORT + (process.env.XZ_SERVE === 'dist' ? ' · dist' : '') + ')');

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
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
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' +
          String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
        throw new Error((d.text || 'err') + ' :: ' +
          ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(150);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
      await sleep(250);
    };

    const sweepOverlays = async () => {
      await until(`!!document.querySelector('.hello, .hello-ov, .confirm')`, 2500);
      await ev(`(function(){
        var b = document.getElementById('boot'); if (b) b.remove();
        var x = document.querySelector('.hello .hello-x'); if (x) x.click();
        var hs = document.querySelectorAll('.hello, .hello-ov, .hello-note');
        for (var i = 0; i < hs.length; i++) hs[i].remove();
        var c = document.querySelector('.confirm');
        if (c && c.querySelector('h3') && /夜里免打扰/.test(c.querySelector('h3').textContent)) {
          var cancel = c.querySelector('[data-r="0"]');
          if (cancel) cancel.click(); else c.remove();
        }
        return 1;
      })()`);
      await sleep(200);
    };
    const rightClick = (sel) => ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;var b=el.getBoundingClientRect();el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:Math.round(b.left+b.width/2),clientY:Math.round(b.top+b.height/2)}));return true;})()`);
    const clickItem = async (act) => {
      await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm=${JSON.stringify(act)}]');if(b)b.click();return !!b;})()`);
      await sleep(150);
    };
    const quoteMsg = async (mid) => {
      await rightClick(`.msg[data-mid="${mid}"] .msg-bubble`);
      await sleep(160);
      await clickItem('quote');
    };
    const openStk = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(320);
    };
    const pickCat = async (text) => {
      await ev(`(function(){
        var bs = document.querySelectorAll('#stkPanel .stk-cats button');
        for (var i=0;i<bs.length;i++) if (bs[i].textContent.indexOf(${JSON.stringify(text)})===0) { bs[i].click(); return true; }
        return false;
      })()`);
      await sleep(280);
    };
    const sendFirstTextStk = async () => {
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-t]');if(b)b.click();return !!b;})()`);
      await sleep(350);
    };
    const sendFirstPicStk = async () => {
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-body [data-pic]');if(b)b.click();return !!b;})()`);
      await sleep(350);
    };
    const lastMe = () => ev(`(function(){var a=XZ.chat().msgs;for(var i=a.length-1;i>=0;i--) if(a[i].from==='me') return a[i];return null;})()`);
    const quoteBarShown = () => ev(`(function(){var b=document.querySelector('#quoteBar');return !!(b && !b.hidden);})()`);

    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await sweepOverlays();

    /* 收干随机性：不回话、不插卡；准备一条 TA 文本 + 一条 TA 图片 + 一组 emoji + 一组表情包 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1; s.replyMin = 9999; s.replyMax = 9999;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.stkLikePct = 0; s.stkWantPct = 0; s.quoteProb = 0; s.quoteSelfProb = 0;
      s.rcProb = 0; s.rcRefix = 0; s.rnOn = false; s.rnProb = 0; s.rnTipOn = false; s.rnTipProb = 0;
      s.strayOn = false; s.strayProb = 0;
      if (s.mail) s.mail.on = false;
      if (s.multiCard) s.multiCard.on = false;
      XZ.touch(); XZ.flush();
    })()`);
    const seeded = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.push('ta', '量具-引用源句：今天风很大', null, cid);
      XZ.push('ta', '', { kind:'image', imgKind:'image', inline:'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }, cid);
      function mk1(name, cat, arr){
        var g = XZ.newGroup({ name: name, category: cat, scope: 'public' });
        XZ.addCards(g.id, arr);
        return g;
      }
      mk1('量具颜文字', '颜文字', ['( ˘ ω ˘ )量具表情']);
      mk1('量具emoji', 'emoji', ['🌫']);
      mk1('量具表情包', '表情包', ['qmedia-pic-1']);
      XZ.touch();
      var a = XZ.chat(cid).msgs;
      return { ta: a[a.length-2].id, img: a[a.length-1].id };
    })()`);
    await sleep(350);
    await ev(`XZ.stkSendModeSet('direct'); XZ.stkTextModeSet('direct');`);
    ok('造好 TA 文本/图片两条消息与三组表情卡', !!(seeded && seeded.ta && seeded.img), JSON.stringify(seeded));

    /* ============ [1] 引用 TA 文本 → 直发文字表情（emoji） ============ */
    console.log('\n[1] 引用后直发文字表情（emoji）');
    await quoteMsg(seeded.ta);
    ok('引用条出现（名字＋原文）', await quoteBarShown() === true);
    await openStk();
    await pickCat('emoji');
    await sendFirstTextStk();
    let m = await lastMe();
    ok('发出的表情消息带 m.quote（from=ta、原文）',
      !!(m && m.kind === 'sticker' && m.quote && m.quote.from === 'ta' && /量具-引用源句/.test(m.quote.text)),
      JSON.stringify(m && { kind: m.kind, text: m.text, quote: m.quote }));
    const stkDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(m && m.id || '')} + '"]');
      if (!row) return { found:false };
      var b = row.querySelector('.msg-bubble.stk');
      var q = row.querySelector('.msg-quote');
      return { found:!!b, hasQuoteClass: !!b && b.classList.contains('has-quote'),
        qFound: !!q, qText: q ? q.textContent : '' };
    })()`);
    ok('表情气泡里画了 .msg-quote 且带 has-quote',
      stkDom.found && stkDom.hasQuoteClass && stkDom.qFound && /量具-引用源句/.test(stkDom.qText),
      JSON.stringify(stkDom));
    ok('发完引用条收起', await quoteBarShown() === false);

    /* ============ [2] 引用 TA 文本 → 直发表情包（真图） ============ */
    console.log('\n[2] 引用后直发表情包（真图）');
    await quoteMsg(seeded.ta);
    ok('引用条再次出现', await quoteBarShown() === true);
    await openStk();
    await pickCat('表情包');
    await sendFirstPicStk();
    m = await lastMe();
    ok('发出的表情包消息带 m.quote（from=ta、原文）',
      !!(m && m.kind === 'image' && m.imgKind === 'sticker' && m.quote && m.quote.from === 'ta' && /量具-引用源句/.test(m.quote.text)),
      JSON.stringify(m && { kind: m.kind, imgKind: m.imgKind, quote: m.quote }));
    const imgDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(m && m.id || '')} + '"]');
      if (!row) return { found:false };
      var b = row.querySelector('.msg-bubble.pic');
      var q = row.querySelector('.msg-quote');
      var im = b ? b.querySelector('img:not(.q-thumb)') : null;
      return { found:!!b, hasQuoteClass: !!b && b.classList.contains('has-quote'),
        qFound: !!q, qText: q ? q.textContent : '', hasImg: !!im };
    })()`);
    ok('纯图气泡里画了 .msg-quote 且带 has-quote',
      imgDom.found && imgDom.hasQuoteClass && imgDom.qFound && /量具-引用源句/.test(imgDom.qText) && imgDom.hasImg,
      JSON.stringify(imgDom));
    ok('发完引用条收起', await quoteBarShown() === false);

    /* ============ [3] 反向：不引用直发文字表情/表情包 ============ */
    console.log('\n[3] 反向：不引用直发');
    await openStk();
    await pickCat('emoji');
    await sendFirstTextStk();
    m = await lastMe();
    ok('反向：没引用时文字表情不带 quote', m && m.kind === 'sticker' && !m.quote, JSON.stringify(m && m.quote));
    const revDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(m && m.id || '')} + '"]');
      var b = row ? row.querySelector('.msg-bubble.stk') : null;
      return { found:!!b, q: !!(row && row.querySelector('.msg-quote')), hq: !!(b && b.classList.contains('has-quote')) };
    })()`);
    ok('反向：文字表情气泡没有 .msg-quote / .has-quote', revDom.found && !revDom.q && !revDom.hq, JSON.stringify(revDom));
    await openStk();
    await pickCat('表情包');
    await sendFirstPicStk();
    m = await lastMe();
    ok('反向：没引用时表情包不带 quote', m && m.kind === 'image' && !m.quote, JSON.stringify(m && m.quote));
    const revDom2 = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(m && m.id || '')} + '"]');
      var b = row ? row.querySelector('.msg-bubble.pic') : null;
      return { found:!!b, q: !!(row && row.querySelector('.msg-quote')), hq: !!(b && b.classList.contains('has-quote')) };
    })()`);
    ok('反向：表情包气泡没有 .msg-quote / .has-quote', revDom2.found && !revDom2.q && !revDom2.hq, JSON.stringify(revDom2));

    /* ============ [4] 引用图片消息后发表情包：引用缩略图也在 ============ */
    console.log('\n[4] 引用 TA 的图片后发表情包（引用带图缩略图）');
    await quoteMsg(seeded.img);
    const barTxt = await ev(`(function(){var b=document.querySelector('#quoteBar');return b&&!b.hidden?b.textContent:'';})()`);
    ok('引用图片消息时引用条落 [图片]', barTxt.indexOf('[图片]') >= 0, barTxt);
    await openStk();
    await pickCat('表情包');
    await sendFirstPicStk();
    m = await lastMe();
    ok('发出的表情包带图片引用的 img/inline 钥匙',
      !!(m && m.kind === 'image' && m.quote && m.quote.text === '[图片]' && /^data:/.test(m.quote.inline || '')),
      JSON.stringify(m && m.quote && { text: m.quote.text, inline: (m.quote.inline || '').slice(0, 24) }));
    const qDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(m && m.id || '')} + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      var th = q ? q.querySelector('img.q-thumb') : null;
      var br = row ? row.querySelector('.msg-bubble.pic') : null;
      var inside = false;
      if (th && br) {
        var tb = th.getBoundingClientRect(), bb = br.getBoundingClientRect();
        inside = tb.width > 20 && tb.left >= bb.left - 0.5 && tb.right <= bb.right + 0.5 && tb.bottom <= bb.bottom + 0.5;
      }
      return { q:!!q, qimg: !!(q && q.classList.contains('qimg')), thumb: !!th, inside: inside };
    })()`);
    ok('纯图气泡的引用块里画着 .q-thumb 缩略图且不溢出',
      qDom.q && qDom.qimg && qDom.thumb && qDom.inside, JSON.stringify(qDom));

    /* ============ [4b] 语音消息带引用：气泡画引用块、点引用不播语音 ============ */
    console.log('\n[4b] 语音消息带引用');
    const vId = await ev(`(function(){
      var m = XZ.push('me', '', { kind:'voice', media:'qmedia-voice-key', dur: 3,
        quote:{ from:'ta', text:'量具-语音引用的原话', sender:'', img:'', inline:'', mid:${JSON.stringify(seeded.ta)} } }, XZ.contactId());
      XZ.touch();
      return m && m.id;
    })()`);
    await sleep(350);
    const vDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(vId)} + '"]');
      var b = row ? row.querySelector('.msg-bubble.voice') : null;
      var q = row ? row.querySelector('.msg-quote') : null;
      var bb = b ? b.getBoundingClientRect() : null;
      var qb = q ? q.getBoundingClientRect() : null;
      var wv = row ? row.querySelector('.vwave') : null;
      var wb = wv ? wv.getBoundingClientRect() : null;
      return { found:!!b, hq: !!(b && b.classList.contains('has-quote')),
        q: !!q, qt: q ? q.textContent : '',
        fullRow: !!(bb && qb && qb.width >= bb.width - 40 && qb.bottom <= bb.bottom + 0.5 && qb.top >= bb.top - 0.5 &&
          wb && wb.top >= qb.bottom - 1) };
    })()`);
    ok('语音气泡画了 .msg-quote.has-quote 且引用块独占第一行',
      vDom.found && vDom.hq && vDom.q && /量具-语音引用的原话/.test(vDom.qt) && vDom.fullRow,
      JSON.stringify(vDom));
    await ev(`(function(){
      window.__vSrcCalls = 0;
      if (!window.__vSrcOrig && XZ.media && XZ.media.src) {
        window.__vSrcOrig = XZ.media.src;
        XZ.media.src = function(){ window.__vSrcCalls++; return window.__vSrcOrig.apply(this, arguments); };
      }
      return true;
    })()`);
    await ev(`(function(){var q=document.querySelector('.msg[data-mid="' + ${JSON.stringify(vId)} + '"] .msg-quote');if(q)q.click();return true;})()`);
    await sleep(200);
    ok('点语音气泡里的引用块不触发播语音', (await ev(`window.__vSrcCalls`)) === 0, 'calls=' + await ev(`window.__vSrcCalls`));
    await ev(`(function(){ if (window.__vSrcOrig) { XZ.media.src = window.__vSrcOrig; window.__vSrcOrig = null; } return true; })()`);

    /* ============ [4c] 引用礼盒消息：载荷有礼盒占位 ============ */
    console.log('\n[4c] 引用礼盒消息');
    const gbMid = await ev(`(function(){
      var m = XZ.push('ta', '', { kind:'giftbox', giftbox:{ items:[{ name:'热可可', qty:1, fen:1200 }], fen:1200, wish:'', ts:Date.now(), status:'pending', reps:[] } }, XZ.contactId());
      XZ.touch();
      return m && m.id;
    })()`);
    await sleep(350);
    await rightClick(`.msg[data-mid="${gbMid}"] .giftbox-card`);
    await sleep(160);
    await clickItem('quote');
    const gbBar = await ev(`(function(){var b=document.querySelector('#quoteBar');return b&&!b.hidden?b.textContent:'';})()`);
    ok('礼盒没写留言时引用条也有 [礼盒] + 商品名（不空白）',
      gbBar.indexOf('[礼盒]') >= 0 && gbBar.indexOf('热可可') >= 0, gbBar);
    await ev(`(function(){var x=document.querySelector('#quoteBar .qb-x');if(x)x.click();return true;})()`);
    await sleep(120);

    /* ============ [5] 引用条 ✕ 取消后再发图（反向） ============ */
    console.log('\n[5] 引用条 ✕ 取消后再发图');
    await quoteMsg(seeded.ta);
    await ev(`(function(){var x=document.querySelector('#quoteBar .qb-x');if(x)x.click();return true;})()`);
    await sleep(120);
    ok('✕ 后引用条收起', await quoteBarShown() === false);
    await openStk();
    await pickCat('表情包');
    await sendFirstPicStk();
    m = await lastMe();
    ok('反向：取消后发出的表情包不带 quote', m && m.kind === 'image' && !m.quote, JSON.stringify(m && m.quote));

    /* ============ [6] 异常 ============ */
    console.log('\n[6] 控制台异常');
    errors.slice(0, 5).forEach(e => console.log('  ERR  ' + e));
    ok('无控制台异常', errors.length === 0, 'errors=' + errors.length);

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL' + (process.env.XZ_SERVE === 'dist' ? '  [dist]' : ''));
    if (fail > 0) process.exitCode = 1;
  } catch (e) {
    console.error('\n量具自身出错：', e && e.stack || e);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
