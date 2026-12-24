/* ===========================================================
   _smoke_ta_big_emoji.cjs — 联系人发 emoji：按概率发大表情（无气泡）或小表情（有气泡）
   跑法：node tools/_smoke_ta_big_emoji.cjs（自起静态服务 + 无头 Chrome）
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）

   用户口径（2026-12-24）：
     「关于联系人发送emoji要，和yanio一样，有概率触发联系人发送的是没有气泡的大表情，
      也有概率是有气泡的小表情。」

   覆盖：
   0. 静态：出厂 bigEmojiProb: 30 与 bigEmojiMode: 'prob'、按人设置白名单、
      taEmojiMed 共用口（prob / 总是大 / 总是小）、bubbleMedia / mediaReply 两条发 emoji
      的路都带 kind:'sticker'、回复设置 #stBigEmoji 与 #stBigEmojiMode、摘要含「大表情」、
      英译、撤回归档认 sticker
   1. 运行期概率与模式：默认 30 / prob；<30 → 大表情（big:1）；>=30 → 小表情；
      0 → 总是小；100 → 总是大；模式固定＝不耗大表情骰子且不受概率影响（总是大/总是小）；
      mediaReply 空池兜底同口径；bubbleMedia 只认 emoji 时 kind:'sticker'、sticker=正文
   2. 运行期渲染：push 出来的大表情消息是 .msg-bubble.stk.big-emoji（64px、透明底、无模糊），
      小表情是 .msg-bubble.stk.thing（32px、有气泡底、不带 big-emoji）
   3. asSpeak 落账走同一口（大表情消息带 kind:'sticker' + big:1）
   4. 回复设置：大表情概率默认 30、改成 60 落当前联系人、别位仍是 30、改回 30；
      模式三档（按概率／总是大表情／总是小表情）点击落账、摘要跟着换、别位仍按概率；
      功能开关「表情包」关掉时两条发 emoji 的路都不出（反向对照）
   5. 零运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-ta-bigemoji-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(SERVE, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  console.log('=== 联系人 emoji 大表情概率（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：出厂值、共用口、两条发 emoji 的路、设置行、英译');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const coreSrc = src('js/core.js');
  const appSrc = src('js/app.js');
  const cxSrc = src('js/view-chuanxun.js');
  const enSrc = src('js/lang-en.js');

  ok('settings 出厂 bigEmojiProb: 30 与 bigEmojiMode: \'prob\'',
    /bigEmojiProb:\s*30/.test(coreSrc) && /bigEmojiMode:\s*'prob'/.test(coreSrc));
  ok('按人设置白名单含 bigEmojiProb / bigEmojiMode',
    /'voiceProb', 'emojiProb', 'bigEmojiProb', 'bigEmojiMode', 'kaomojiProb'/.test(coreSrc));
  ok('taEmojiMed 共用口：标 kind:\'sticker\'，固定模式优先、按概率时掷 big:1',
    /function taEmojiMed\(t, s\)/.test(coreSrc) &&
    /var ex = \{ kind: 'sticker', sticker: t\.card \}/.test(coreSrc) &&
    /s\.bigEmojiMode === 'big'/.test(coreSrc) && /s\.bigEmojiMode === 'small'/.test(coreSrc) &&
    /if \(mode === 'big'\) isBig = true;/.test(coreSrc) &&
    /else if \(mode === 'prob'\)/.test(coreSrc) &&
    /var p = v == null \? 30 : Math\.max\(0, Math\.min\(100, Math\.round\(\+v \|\| 0\)\)\)/.test(coreSrc) &&
    /if \(p > 0 && Math\.random\(\) \* 100 < p\) isBig = true;/.test(coreSrc) &&
    /if \(isBig\) ex\.big = 1;/.test(coreSrc));
  ok('bubbleMedia 的 emoji 分支受表情包功能闸并走 taEmojiMed',
    /if \(stkOn && hit\('emojiProb', 8, 'mediaWhole'\) && \(t = textOf\('emoji'\)\)\)\s*\n\s*return taEmojiMed\(t, s\);/.test(coreSrc));
  ok('mediaReply 空池兜底的 emoji 分支同样受闸并走 taEmojiMed',
    /var s2 = XZ\.settingsOf\(who\)/.test(coreSrc) &&
    /if \(stkOn2 && \(t = textOf\('emoji'\)\)\)\s*\n\s*return taEmojiMed\(t, s2\);/.test(coreSrc));
  ok('回复设置有大表情概率输入框与按人落账接线',
    /id="stBigEmoji"/.test(appSrc) &&
    /stBigEmoji:\s*'bigEmojiProb'/.test(appSrc) &&
    /大表情概率<small>/.test(appSrc));
  ok('回复设置有大表情模式三档（按概率／总是大表情／总是小表情）',
    /id: 'stBigEmojiMode'/.test(appSrc) &&
    /\{ v: 'prob', n: '按概率' \}, \{ v: 'big', n: '总是大表情' \}, \{ v: 'small', n: '总是小表情' \}/.test(appSrc) &&
    /taS\(\)\.bigEmojiMode = \(v === 'big' \|\| v === 'small'\) \? v : 'prob'/.test(appSrc));
  ok('「整条换成图或语音」摘要按模式显示（总是大 / 总是小 / N%）',
    /var b = m === 'big' \? '总是大' : \(m === 'small' \? '总是小'/.test(appSrc) &&
    /' · 大表情 ' \+ b/.test(appSrc));
  ok('英译有新行名、模式与说明',
    enSrc.indexOf("'大表情概率': 'Big emoji chance'") >= 0 &&
    enSrc.indexOf("'按概率': 'By chance'") >= 0 &&
    enSrc.indexOf("'总是大表情': 'Always big'") >= 0 &&
    enSrc.indexOf("'总是小表情': 'Always small'") >= 0 &&
    enSrc.indexOf("'联系人发 emoji 的模式': 'Their emoji style'") >= 0 &&
    enSrc.indexOf("'TA 发 emoji 时，按此概率发成不带气泡的大表情；其余是气泡里的小表情；0＝总是小表情；仅「按概率」模式生效'") >= 0);
  ok('TA 撤回仍能挑中文字表情消息（kind:sticker 进撤回任选）',
    /m\.kind === 'voice' \|\| m\.kind === 'sticker'/.test(cxSrc));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });

  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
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
    const errors = [];
    let id = 0; const waits = new Map();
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
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_to=' + tok + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(320); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){
      try { XZ.splash.hide(); } catch (e) {}
      var b = document.getElementById('boot'); if (b) b.classList.add('boot--out');
      var h = document.querySelector('.hello-x'); if (h) h.click();
      var ok = document.querySelector('.hello-ok'); if (ok) ok.click();
      return 1;
    })()`);
    await sleep(260);

    /* 种一组 emoji 卡（pickCatAt 能抽到；findSticker 能认出 thing） */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '量具物件', category: 'emoji', scope: 'public' });
      XZ.addCards(g.id, ['🙂', '🌙']);
      XZ.touch(); XZ.flush();
      return XZ.pickCatAt('emoji', XZ.contactId()) ? 1 : 0;
    })()`);

    console.log('\n[1] 运行期：默认值与两条路的概率/形态');
    const defProb = await ev(`XZ.settingsOf(XZ.contactId()).bigEmojiProb`);
    ok('默认大表情概率 30', defProb === 30, String(defProb));
    const defMode = await ev(`XZ.settingsOf(XZ.contactId()).bigEmojiMode`);
    ok('默认大表情模式 prob（按概率）', defMode === 'prob', String(defMode));

    /* 造一个确定性调用：pickCatAt 固定回 emoji 卡（不耗 random），random 按序列走。
       bubbleMedia 的 random 顺序：emojiProb 掷签 → bigEmojiProb 掷签；
       mediaReply 不掷 emojiProb，只有 bigEmojiProb 一次。 */
    const runMed = async (mode, prob, seq, bigMode) => ev(`(function(){
      var cid = XZ.contactId();
      var s = XZ.behaviorOf(cid);
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.kaomojiProb = 0;
      s.emojiProb = 100; s.bigEmojiProb = ${Number(prob)}; s.bigEmojiMode = ${JSON.stringify(bigMode || 'prob')}; s.tsOn = false;
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === 'emoji' ? { card: '🙂', book: 'public', gid: '' } : null; };
      var oR = Math.random, seq = ${JSON.stringify(seq)}, i = 0;
      Math.random = function(){ return seq[i < seq.length ? i++ : seq.length - 1]; };
      var med;
      try { med = ${mode === 'mr' ? 'XZ.mediaReply(cid, cid)' : "XZ.bubbleMedia(cid, '一句')"}; }
      finally { Math.random = oR; XZ.pickCatAt = oPick; }
      return med ? { text: med.text, kind: med.extra && med.extra.kind, sticker: med.extra && med.extra.sticker,
        big: med.extra && med.extra.big, cat: med.cat, label: med.label, card: med.card, book: med.book, rand: i } : null;
    })()`);

    const bmBig = await runMed('bm', 30, [0.01, 0.1]);
    ok('bubbleMedia：emoji 掷中 + 大表情掷中 → kind:sticker / big:1 / 正文就是 emoji',
      !!bmBig && bmBig.kind === 'sticker' && bmBig.sticker === '🙂' && bmBig.big === 1 &&
      bmBig.text === '🙂' && bmBig.cat === 'emoji' && bmBig.card === '🙂', JSON.stringify(bmBig));
    const bmSmall = await runMed('bm', 30, [0.01, 0.5]);
    ok('bubbleMedia：emoji 掷中但大表情没中 → kind:sticker 小表情（无 big）',
      !!bmSmall && bmSmall.kind === 'sticker' && bmSmall.sticker === '🙂' && !bmSmall.big, JSON.stringify(bmSmall));
    const bmZero = await runMed('bm', 0, [0.01]);
    ok('大表情概率 0 → 总是小表情（不耗第二枚骰子）',
      !!bmZero && bmZero.kind === 'sticker' && !bmZero.big, JSON.stringify(bmZero));
    const bm100 = await runMed('bm', 100, [0.01, 0.999]);
    ok('大表情概率 100 → 总是大表情', !!bm100 && bm100.big === 1, JSON.stringify(bm100));

    const mrBig = await runMed('mr', 30, [0.1]);
    ok('mediaReply 空池兜底同口径：<30 → 大表情', !!mrBig && mrBig.kind === 'sticker' && mrBig.big === 1, JSON.stringify(mrBig));
    const mrSmall = await runMed('mr', 30, [0.5]);
    ok('mediaReply 空池兜底同口径：>=30 → 小表情', !!mrSmall && mrSmall.kind === 'sticker' && !mrSmall.big, JSON.stringify(mrSmall));

    /* 固定模式：关闭随机，只认模式——概率填 0 也发大表情，填 100 也只发小表情；
       且不再耗大表情那枚骰子（bubbleMedia 只掷 emojiProb 一次 / mediaReply 0 次）。 */
    const bmForceBig = await runMed('bm', 0, [0.01], 'big');
    ok('模式「总是大表情」：概率 0 也发大表情，且不耗大表情骰子',
      !!bmForceBig && bmForceBig.kind === 'sticker' && bmForceBig.big === 1 && bmForceBig.rand === 1, JSON.stringify(bmForceBig));
    const bmForceSmall = await runMed('bm', 100, [0.01], 'small');
    ok('模式「总是小表情」：概率 100 也只发小表情，且不耗大表情骰子',
      !!bmForceSmall && bmForceSmall.kind === 'sticker' && !bmForceSmall.big && bmForceSmall.rand === 1, JSON.stringify(bmForceSmall));
    const mrForceBig = await runMed('mr', 0, [0.5], 'big');
    ok('mediaReply 同样认固定模式：总是大表情（0 次掷签）',
      !!mrForceBig && mrForceBig.kind === 'sticker' && mrForceBig.big === 1 && mrForceBig.rand === 0, JSON.stringify(mrForceBig));
    const mrForceSmall = await runMed('mr', 100, [0.5], 'small');
    ok('mediaReply 同样认固定模式：总是小表情（0 次掷签）',
      !!mrForceSmall && mrForceSmall.kind === 'sticker' && !mrForceSmall.big && mrForceSmall.rand === 0, JSON.stringify(mrForceSmall));

    /* 功能开关「表情包」关掉：两条路都不出 emoji（也不会推出一条会被 push 拦掉的空消息） */
    const featOff = await ev(`(function(){
      var cid = XZ.contactId();
      var s = XZ.behaviorOf(cid);
      s.emojiProb = 100; s.kaomojiProb = 0;
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === 'emoji' ? { card: '🙂', book: 'public', gid: '' } : null; };
      XZ.featSet('sticker', false);
      var pickDirect = oPick('emoji', cid);
      var bm = XZ.bubbleMedia(cid, '一句');
      var mr = XZ.mediaReply(cid, cid);
      XZ.featSet('sticker', true);
      XZ.pickCatAt = oPick;
      return { pick: !!pickDirect, bm: !!bm, mr: !!mr };
    })()`);
    ok('表情包功能关掉 → pickCatAt/bubbleMedia/mediaReply 的 emoji 路都不出（反向对照）',
      featOff.pick === false && featOff.bm === false && featOff.mr === false, JSON.stringify(featOff));

    console.log('\n[2] 运行期渲染：大表情无气泡 64px，小表情有气泡 32px');
    const render = await ev(`(function(){
      var cid = XZ.contactId();
      var c = XZ.chat(cid);
      c.msgs.length = 0;
      var mBig = XZ.push('ta', '🙂', { kind: 'sticker', sticker: '🙂', big: 1, mtag: 'big' }, cid);
      var mSmall = XZ.push('ta', '🌙', { kind: 'sticker', sticker: '🌙', mtag: 'small' }, cid);
      XZ.touch();
      return { big: { kind: mBig.kind, big: mBig.big, sticker: mBig.sticker },
        small: { kind: mSmall.kind, big: !!mSmall.big, sticker: mSmall.sticker } };
    })()`);
    await sleep(600);
    const dom = await ev(`(function(){
      var rows = Array.from(document.querySelectorAll('#chatList .msg .msg-bubble.stk'));
      var big = null, small = null;
      rows.forEach(function(b){
        var st = getComputedStyle(b);
        var item = { cls: b.className, fs: st.fontSize, bg: st.backgroundColor, bgi: st.backgroundImage,
          bf: st.backdropFilter || st.webkitBackdropFilter || '' };
        if (b.classList.contains('big-emoji')) big = item;
        else if (b.classList.contains('thing')) small = item;
      });
      return { n: rows.length, big: big, small: small };
    })()`);
    ok('push 的两条消息都画成 .msg-bubble.stk（thing 类）', dom.n === 2 && !!dom.big && !!dom.small, JSON.stringify({ n: dom.n, bigCls: dom.big && dom.big.cls, smallCls: dom.small && dom.small.cls }));
    ok('大表情：.big-emoji 64px、透明底、无模糊',
      !!dom.big && dom.big.cls.indexOf('big-emoji') >= 0 && dom.big.fs === '64px' &&
      /rgba\(0, 0, 0, 0\)|transparent/.test(dom.big.bg) &&
      (dom.big.bgi === 'none' || dom.big.bgi === '') && (dom.big.bf === 'none' || dom.big.bf === ''), JSON.stringify(dom.big));
    ok('小表情：不带 big-emoji、32px、有气泡底（不是透明）',
      !!dom.small && dom.small.cls.indexOf('big-emoji') < 0 && dom.small.fs === '32px' &&
      !/rgba\(0, 0, 0, 0\)|transparent/.test(dom.small.bg), JSON.stringify(dom.small));

    console.log('\n[3] asSpeak 落账走同一口');
    const speak = await ev(`(function(){
      var cid = XZ.contactId();
      var c = XZ.chat(cid);
      c.msgs.length = 0;
      var s = XZ.behaviorOf(cid);
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.kaomojiProb = 0;
      s.emojiProb = 100; s.bigEmojiProb = 30; s.bigEmojiMode = 'prob'; s.tsOn = false;
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === 'emoji' ? { card: '🙂', book: 'public', gid: '' } : null; };
      var oR = Math.random, seq = [0.01, 0.1, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], i = 0;
      Math.random = function(){ return seq[i < seq.length ? i++ : seq.length - 1]; };
      try { XZ.asSpeak(cid, ['一句'], cid); }
      finally { Math.random = oR; XZ.pickCatAt = oPick; }
      var m = c.msgs[c.msgs.length - 1];
      return m ? { from: m.from, kind: m.kind, sticker: m.sticker, big: m.big, text: m.text } : null;
    })()`);
    ok('asSpeak 落出 kind:sticker + big:1 的大表情消息',
      !!speak && speak.from === 'ta' && speak.kind === 'sticker' && speak.big === 1 && speak.text === '🙂', JSON.stringify(speak));

    console.log('\n[4] 回复设置：大表情概率行、模式三档与按人落账');
    const ui = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.behaviorOf(cid).bigEmojiProb = 30;
      XZ.behaviorOf(cid).bigEmojiMode = 'prob';
      XZ.openReplySettings();
      var el = document.querySelector('#stBigEmoji');
      var before = el ? el.value : null;
      var rowTxt = el ? el.closest('.row').textContent : '';
      if (el) { el.value = '60'; el.dispatchEvent(new Event('change')); }
      var now = XZ.behaviorOf(cid).bigEmojiProb;
      var eff = XZ.settingsOf(cid).bigEmojiProb;
      var other = XZ.settingsOf('__other__').bigEmojiProb;
      if (el) { el.value = '30'; el.dispatchEvent(new Event('change')); }
      var back = XZ.behaviorOf(cid).bigEmojiProb;
      /* 模式三档：分段钮在行上，点哪枚写 bigEmojiMode，摘要跟着换 */
      var seg = document.querySelector('#stBigEmojiMode');
      var opts = seg ? Array.from(seg.querySelectorAll('button')).map(function(b){ return b.textContent; }) : [];
      var on0 = seg ? (seg.querySelector('button.on') || {}).textContent : '';
      var sumEl = document.querySelector('.ta-row[data-ta="media"] .ta-sum');
      function click(m){ var b = seg ? seg.querySelector('button[data-v="' + m + '"]') : null; if (b) b.click(); }
      click('big');
      var mBig = XZ.behaviorOf(cid).bigEmojiMode;
      var sumBig = sumEl ? sumEl.textContent : '';
      click('small');
      var mSmall = XZ.behaviorOf(cid).bigEmojiMode;
      var sumSmall = sumEl ? sumEl.textContent : '';
      click('prob');
      var mProb = XZ.behaviorOf(cid).bigEmojiMode;
      var sumProb = sumEl ? sumEl.textContent : '';
      var otherMode = XZ.settingsOf('__other__').bigEmojiMode;
      XZ.behaviorOf(cid).bigEmojiProb = 30;
      XZ.behaviorOf(cid).bigEmojiMode = 'prob';
      XZ.closeSheet();
      return { before: before, rowTxt: rowTxt, now: now, eff: eff, other: other, back: back,
        opts: opts, on0: on0, mBig: mBig, sumBig: sumBig, mSmall: mSmall, sumSmall: sumSmall,
        mProb: mProb, sumProb: sumProb, otherMode: otherMode };
    })()`);
    ok('回复设置里有「大表情概率」行，默认 30',
      ui.before === '30' && /大表情概率/.test(ui.rowTxt) && /不带气泡的大表情/.test(ui.rowTxt), JSON.stringify(ui));
    ok('改成 60：当前联系人落账（别位仍 30）', ui.now === 60 && ui.eff === 60 && ui.other === 30, JSON.stringify(ui));
    ok('改回 30：按人值跟着回来', ui.back === 30, String(ui.back));
    ok('模式三档齐：按概率／总是大表情／总是小表情，默认按概率点亮',
      ui.opts.join('|') === '按概率|总是大表情|总是小表情' && ui.on0 === '按概率', JSON.stringify({ opts: ui.opts, on0: ui.on0 }));
    ok('点「总是大表情」：bigEmojiMode=big、摘要写「总是大」',
      ui.mBig === 'big' && /大表情 总是大/.test(ui.sumBig), JSON.stringify({ m: ui.mBig, s: ui.sumBig }));
    ok('点「总是小表情」：bigEmojiMode=small、摘要写「总是小」',
      ui.mSmall === 'small' && /大表情 总是小/.test(ui.sumSmall), JSON.stringify({ m: ui.mSmall, s: ui.sumSmall }));
    ok('点回「按概率」：bigEmojiMode=prob、摘要写 30%，别位仍按概率',
      ui.mProb === 'prob' && /大表情 30%/.test(ui.sumProb) && ui.otherMode === 'prob',
      JSON.stringify({ m: ui.mProb, s: ui.sumProb, other: ui.otherMode }));

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill();
    try { web && web.server && web.server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });
