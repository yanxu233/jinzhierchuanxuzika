/* ===========================================================
   _smoke_big_kao.cjs — 超大颜文字与大 emoji 统一：同一套大小偏好与概率
   跑法：node tools/_smoke_big_kao.cjs（自起静态服务 + 无头 Chrome）
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）

   用户口径（2026-12-27）：
     「超大颜文字，为什么联系人可以发送？
      但是用户无法发送颜文字可不可以发送超大颜文字？没有气泡框的这种。」
     「那联系人发正常颜文字也要有概率，也要可以自由设置概率。」
     「但是现在这个设计就和大emoji 正常emoji没有统一，实际上这两个功能应该统一的」

   统一口径：
     · 面板只有一格「小气泡 / 大表情」（xuzika-stk-big），emoji 与 颜文字 共用；
     · 联系人发 emoji 与 颜文字 都走「整条换成」概率（emojiProb / kaoProb），
       大小共用 bigEmojiMode（按概率 / 固定大小）与 bigEmojiProb（大表情概率）：
       没掷中＝小气泡，掷中＝无气泡大透明表情；正常颜文字概率可自由设置。
   覆盖：
   0. 静态：面板共用偏好、sendSticker 两类统一标 big、core 的 kaoProb 与
      taEmojiMed(t,s,cat) 共用、mediaReply 兜底、设置 #stKaoWhole 与共用大小模式、CSS v547、英译
   1. 面板：颜文字类与 emoji 类共用同一枚「小气泡／大表情」开关，互相同步；
      表情包类不露开关（反向对照）
   2. 运行期发送：开大表情点颜文字 → kind:sticker + big:1，
      .msg-bubble.stk.face.big-emoji（无气泡/大号/不横溢，430 与 320、长文与引用）
   3. 关开关：同一张颜文字回到 17px 有气泡
   4. 联系人（TA）统一概率：整条换成颜文字，正常（小气泡）/ 大表情按共用概率与模式掷；
      空字池兜底同口径；kaoProb=0 不出；渲染同形
   5. 回复设置：颜文字概率可填可落账（按人各记），摘要与共用大小模式文案含 emoji／颜文字
   6. 全程无运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-bigkao-' + Date.now());
const VW = 430, VH = 920;
const KAO = '(｡•́︿•̀｡)';
const LONG_KAO = '( っ˘̩╭╮˘̩ )っ';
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
  console.log('=== 超大颜文字与大 emoji 统一（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：共用偏好、TA 概率与模式共用、设置 UI、CSS v547、英译');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const cxSrc = src('js/view-chuanxun.js');
  const coreSrc = src('js/core.js');
  const appSrc = src('js/app.js');
  const cssSrc = src('css/muse-views.css');
  const enSrc = src('js/lang-en.js');
  ok('面板不再有独立颜文字偏好：只有共用的 stkBigEmoji',
    !/STK_BIG_KAO_KEY/.test(cxSrc) && !/stkBigKao/.test(cxSrc) &&
    /XZ\.stkBigEmoji = function/.test(cxSrc));
  ok('面板对 emoji 与 颜文字 两类露同一枚开关（同一个词「小气泡／大表情」）',
    /var bigOn = XZ\.stkBigEmoji \? XZ\.stkBigEmoji\(\) : false;/.test(cxSrc) &&
    /var bigBtn = \(stk\.cat === 'emoji' \|\| stk\.cat === '颜文字'\)/.test(cxSrc) &&
    /\(bigOn \? '大表情' : '小气泡'\)/.test(cxSrc));
  ok('开关点击写同一个偏好，提示词含 emoji／颜文字',
    /XZ\.stkBigEmojiSet\(next\)/.test(cxSrc) &&
    /已切换：点 emoji／颜文字发成不带气泡的大表情/.test(cxSrc) &&
    /已切换：点 emoji／颜文字发成小气泡文字/.test(cxSrc));
  ok('sendSticker 对 emoji 与 颜文字 共用同一格偏好标 big:1',
    /if \(\(cat === 'emoji' \|\| cat === '颜文字'\) && XZ\.stkBigEmoji && XZ\.stkBigEmoji\(\)\) extra\.big = 1;/.test(cxSrc));
  ok('core：出厂 kaoProb: 4、按人设置白名单含 kaoProb',
    /kaoProb:\s*4/.test(coreSrc) &&
    /'voiceProb', 'emojiProb', 'kaoProb', 'bigEmojiProb', 'bigEmojiMode', 'kaomojiProb'/.test(coreSrc));
  ok('core：taEmojiMed(t, s, cat) 共用大小逻辑，emoji 与颜文字共用 bigEmojiMode / bigEmojiProb',
    /function taEmojiMed\(t, s, cat\)/.test(coreSrc) &&
    /var c = cat \|\| 'emoji';/.test(coreSrc) &&
    /cat: c, card: t\.card/.test(coreSrc) &&
    /s\.bigEmojiMode === 'big'/.test(coreSrc) && /s\.bigEmojiMode === 'small'/.test(coreSrc) &&
    /if \(isBig\) ex\.big = 1;/.test(coreSrc));
  ok('core：bubbleMedia 加颜文字整条分支（kaoProb，与 emoji 同 gate / 同 taEmojiMed，并受颜文字权限闸）',
    /if \(stkOn && XZ\.permOn\('kaomoji', cid\) && hit\('kaoProb', 4, 'mediaWhole'\) && \(t = textOf\('颜文字'\)\)\)\s*\n\s*return taEmojiMed\(t, s, '颜文字'\);/.test(coreSrc) &&
    /if \(stkOn && hit\('emojiProb', 8, 'mediaWhole'\) && \(t = textOf\('emoji'\)\)\)\s*\n\s*return taEmojiMed\(t, s\);/.test(coreSrc));
  ok('core：mediaReply 空池兜底同口径加颜文字（kaoProb=0 显式关闭不出，并受颜文字权限闸）',
    /var kp2 = s2 && s2\.kaoProb;/.test(coreSrc) &&
    /var kaoOff = \(kp2 != null && kp2 !== '' && Math\.round\(\+kp2 \|\| 0\) <= 0\) \|\| legacyKaoProbOff\(s2\);/.test(coreSrc) &&
    /if \(stkOn2 && !kaoOff && XZ\.permOn\('kaomoji', who\) && \(t = textOf\('颜文字'\)\)\)\s*\n\s*return taEmojiMed\(t, s2, '颜文字'\);/.test(coreSrc));
  ok('core：老档全 0 且没有 kaoProb 时不会凭空按 4% 发整条颜文字（bubbleMedia + mediaReply 同口径）',
    /function legacyKaoProbOff\(s\)/.test(coreSrc) &&
    /if \(k === 'kaoProb' && legacyKaoProbOff\(s\)\) return false;/.test(coreSrc));
  ok('权限中心文案同步：整条换成图、语音或表情；颜文字权限覆盖两种发法',
    /id: 'mediaWhole',group: 'manner',\s*name: '整条换成图、语音或表情'/.test(coreSrc) &&
    /id: 'kaomoji',\s+group: 'manner',\s+name: '颜文字'/.test(coreSrc) &&
    /TA 发颜文字（正文后附，或整条换成一张）/.test(coreSrc));
  ok('core：pickCatAt 的颜文字也受表情包功能闸（与 emoji 统一）',
    /cat === '表情包' \|\| cat === 'emoji' \|\| cat === '颜文字'/.test(coreSrc));
  ok('回复设置：颜文字概率框 #stKaoWhole 接线 kaoProb，摘要含颜文字',
    /id="stKaoWhole"/.test(appSrc) &&
    /stKaoWhole:\s*'kaoProb'/.test(appSrc) &&
    /' · 颜文字 ' \+ taD\(s\.kaoProb, 4\)/.test(appSrc));
  ok('回复设置：大小模式文案统一成 emoji／颜文字共用',
    /label: 'emoji／颜文字大小模式'/.test(appSrc) &&
    /联系人发 emoji 与颜文字的模式/.test(appSrc) &&
    /固定 emoji 与颜文字大小/.test(appSrc) &&
    /这一位发 emoji 与颜文字固定只用这一种/.test(appSrc));
  ok('CSS v547：.face.big-emoji 大字号折行，窄屏收一档（不变）',
    /v547 · 超大颜文字/.test(cssSrc) &&
    /\.cx \.msg \.msg-bubble\.stk\.face\.big-emoji\{[\s\S]{0,320}font-size:clamp\(30px,10\.5vw,46px\)/.test(cssSrc));
  ok('英译：新统一文案齐全',
    enSrc.indexOf("'emoji／颜文字大小模式': 'Emoji／kaomoji size mode'") >= 0 &&
    enSrc.indexOf("'联系人发 emoji 与颜文字的模式': 'Their emoji & kaomoji style'") >= 0 &&
    enSrc.indexOf("'颜文字概率': 'Kaomoji chance'") >= 0 &&
    enSrc.indexOf("'已切换：点 emoji／颜文字发成不带气泡的大表情':") >= 0);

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

    /* 种颜文字（含用户截图那一条与一条长颜文字）、emoji 与 表情包三类，面板才都有页签 */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '量具颜文字', category: '颜文字', scope: 'public' });
      XZ.addCards(g.id, [${JSON.stringify(KAO)}, ${JSON.stringify(LONG_KAO)}]);
      var ge = XZ.newGroup({ name: '量具物件', category: 'emoji', scope: 'public' });
      XZ.addCards(ge.id, ['🙂', '🌙']);
      var gp = XZ.newGroup({ name: '量具表情包', category: '表情包', scope: 'public' });
      XZ.addCards(gp.id, ['f:量具a', 'f:量具b']);
      XZ.touch(); XZ.flush();
      return 1;
    })()`);
    await sleep(220);

    const openStk = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(280);
    };
    const clickCat = async (cat) => {
      await ev(`(function(){
        var b = Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){ return x.dataset.cat === ${JSON.stringify(cat)}; });
        if (b) b.click(); return !!b;
      })()`);
      await sleep(220);
    };
    const bigBtnState = () => ev(`(function(){
      var b = document.querySelector('#stkPanel .stk-hd .stk-big');
      return b ? { txt: b.textContent, on: b.classList.contains('on'), title: b.getAttribute('title') || '' } : null;
    })()`);

    console.log('\n[1] 面板：emoji 与 颜文字 共用同一枚「小气泡／大表情」开关');
    await openStk();
    await clickCat('颜文字');
    const b0 = await bigBtnState();
    ok('颜文字类抬头有「小气泡」开关（默认关）', !!b0 && b0.txt === '小气泡' && !b0.on, JSON.stringify(b0));
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-big').click()`);
    await sleep(180);
    const b1 = await bigBtnState();
    const keys1 = await ev(`(function(){ return {
      key: localStorage.getItem('xuzika-stk-big'), api: XZ.stkBigEmoji() }; })()`);
    ok('点一下：变「大表情」点亮、落共用键 xuzika-stk-big=1',
      !!b1 && b1.txt === '大表情' && b1.on && keys1.key === '1' && keys1.api === true, JSON.stringify({ b1, keys1 }));
    await clickCat('emoji');
    const bEmoji = await bigBtnState();
    ok('切到 emoji 类：同一枚开关也亮着「大表情」（两类共用一格偏好）',
      !!bEmoji && bEmoji.txt === '大表情' && bEmoji.on, JSON.stringify(bEmoji));
    ok('表情包类仍不露开关（反向对照）', await (async () => {
      await clickCat('表情包');
      const bb = await bigBtnState();
      await clickCat('颜文字');
      return !bb;
    })());

    console.log('\n[2] 用户发送：开大表情点颜文字 → 无气泡透明大颜文字（430 / 320 / 长文 / 引用）');
    const sent = await ev(`(function(){
      var cid = XZ.contactId();
      var c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      var b = document.querySelector('#stkPanel .stk-body [data-t]');
      var txt = b ? b.getAttribute('data-t') : '';
      if (b) b.click();
      return { txt: txt, n: c.msgs.length };
    })()`);
    await sleep(420);
    const sentInfo = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      var m = c.msgs[c.msgs.length - 1] || null;
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk');
      var st = bubble ? getComputedStyle(bubble) : null;
      var r = bubble ? bubble.getBoundingClientRect() : null;
      return {
        m: m ? { from: m.from, kind: m.kind, big: m.big, text: m.text, sticker: m.sticker } : null,
        cls: bubble ? bubble.className : '',
        fs: st ? st.fontSize : '', fsNum: st ? parseFloat(st.fontSize) : 0,
        bg: st ? st.backgroundColor : '', bgi: st ? st.backgroundImage : '',
        shadow: st ? st.boxShadow : '', radius: st ? st.borderRadius : '',
        bf: st ? (st.backdropFilter || st.webkitBackdropFilter || '') : '',
        right: r ? Math.round(r.right) : -1, vw: window.innerWidth,
        docW: document.documentElement.scrollWidth, bodyW: document.body.scrollWidth
      };
    })()`);
    ok('面板点中的是颜文字卡，消息为 kind:sticker / big:1 / 正文就是颜文字',
      !!sentInfo.m && sentInfo.m.from === 'me' && sentInfo.m.kind === 'sticker' &&
      sentInfo.m.big === 1 && sentInfo.m.sticker === sent.txt, JSON.stringify(sentInfo.m) + ' sent=' + sent.txt);
    ok('渲染成 .msg-bubble.stk.face.big-emoji（大透明颜文字）',
      /\bstk\b/.test(sentInfo.cls) && /\bface\b/.test(sentInfo.cls) && /\bbig-emoji\b/.test(sentInfo.cls),
      sentInfo.cls);
    ok('无气泡：透明底、无底图、无阴影、无圆角、无模糊',
      /rgba\(0, 0, 0, 0\)|transparent/.test(sentInfo.bg) &&
      (sentInfo.bgi === 'none' || sentInfo.bgi === '') &&
      (sentInfo.shadow === 'none' || sentInfo.shadow === '') &&
      sentInfo.radius === '0px' &&
      (sentInfo.bf === 'none' || sentInfo.bf === ''), JSON.stringify(sentInfo));
    ok('字号是大号（≥30px）且仍在屏宽内、无横溢',
      sentInfo.fsNum >= 30 && sentInfo.right <= sentInfo.vw &&
      sentInfo.docW <= sentInfo.vw && sentInfo.bodyW <= sentInfo.vw,
      JSON.stringify({ fs: sentInfo.fs, right: sentInfo.right, vw: sentInfo.vw, docW: sentInfo.docW }));

    const longInfo = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      XZ.push('me', ${JSON.stringify(LONG_KAO)}, { kind: 'sticker', sticker: ${JSON.stringify(LONG_KAO)}, big: 1 }, cid);
      XZ.touch();
      return 1;
    })()`);
    await sleep(360);
    const longDom = await ev(`(function(){
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk.big-emoji');
      var r = bubble ? bubble.getBoundingClientRect() : null;
      return { has: !!bubble, right: r ? Math.round(r.right) : -1, vw: window.innerWidth,
        docW: document.documentElement.scrollWidth, h: r ? Math.round(r.height) : 0 };
    })()`);
    ok('长颜文字（折叠）仍在屏内、无横溢', longDom.has && longDom.right <= longDom.vw &&
      longDom.docW <= longDom.vw, JSON.stringify(longDom));

    await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      XZ.push('me', ${JSON.stringify(KAO)}, { kind: 'sticker', sticker: ${JSON.stringify(KAO)}, big: 1,
        quote: { from: 'ta', text: '量具引用原话' } }, cid);
      XZ.touch();
      return 1;
    })()`);
    await sleep(360);
    const qDom = await ev(`(function(){
      var b = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk.face.big-emoji.has-quote');
      if (!b) return null;
      var st = getComputedStyle(b);
      var q = b.querySelector('.msg-quote');
      var qs = q ? getComputedStyle(q) : null;
      return { bg: st.backgroundColor, radius: st.borderRadius,
        qFound: !!q, qText: q ? q.textContent : '',
        qBg: qs ? qs.backgroundColor : '', qRadius: qs ? qs.borderRadius : '' };
    })()`);
    ok('带引用的大颜文字：本体仍无气泡（透明底/零圆角），引用在上方带自己的底与圆角',
      !!qDom && /rgba\(0, 0, 0, 0\)|transparent/.test(qDom.bg) && qDom.radius === '0px' &&
      qDom.qFound && /量具引用原话/.test(qDom.qText) &&
      !/rgba\(0, 0, 0, 0\)|transparent/.test(qDom.qBg) && qDom.qRadius !== '0px',
      JSON.stringify(qDom));

    await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      XZ.push('me', ${JSON.stringify(KAO)}, { kind: 'sticker', sticker: ${JSON.stringify(KAO)}, big: 1 }, cid);
      XZ.touch();
      return 1;
    })()`);
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const nar = await ev(`(function(){
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk.face.big-emoji');
      var st = bubble ? getComputedStyle(bubble) : null;
      var r = bubble ? bubble.getBoundingClientRect() : null;
      return { fs: st ? parseFloat(st.fontSize) : 0, right: r ? Math.round(r.right) : -1,
        vw: window.innerWidth, docW: document.documentElement.scrollWidth,
        bg: st ? st.backgroundColor : '' };
    })()`);
    ok('320 窄屏：字号收一档、仍在屏内无横溢且保持无气泡',
      nar.fs >= 24 && nar.right <= nar.vw && nar.docW <= nar.vw &&
      /rgba\(0, 0, 0, 0\)|transparent/.test(nar.bg), JSON.stringify(nar));
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await sleep(260);

    console.log('\n[3] 关掉共用偏好：同一张颜文字回到小气泡（同一开关同步两类）');
    await openStk();
    await clickCat('颜文字');
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-big').click()`);
    await sleep(180);
    const b2 = await bigBtnState();
    ok('再点一下回「小气泡」且键 = 0', !!b2 && b2.txt === '小气泡' && !b2.on &&
      (await ev(`localStorage.getItem('xuzika-stk-big')`)) === '0', JSON.stringify(b2));
    await clickCat('emoji');
    const b2e = await bigBtnState();
    ok('emoji 类同步回到「小气泡」（共用开关）', !!b2e && b2e.txt === '小气泡' && !b2e.on, JSON.stringify(b2e));
    await clickCat('颜文字');
    const sentSmall = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      var b = document.querySelector('#stkPanel .stk-body [data-t]');
      var txt = b ? b.getAttribute('data-t') : '';
      if (b) b.click();
      return txt;
    })()`);
    await sleep(420);
    const smallDom = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      var m = c.msgs[c.msgs.length - 1] || null;
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk');
      var st = bubble ? getComputedStyle(bubble) : null;
      return { kind: m && m.kind, big: m && m.big, sticker: m && m.sticker,
        cls: bubble ? bubble.className : '', fs: st ? st.fontSize : '',
        bg: st ? st.backgroundColor : '', radius: st ? st.borderRadius : '' };
    })()`);
    ok('关掉后：消息不带 big、不是 big-emoji，回到有气泡的 17px 文字表情',
      smallDom.kind === 'sticker' && !smallDom.big && smallDom.sticker === sentSmall &&
      /\bface\b/.test(smallDom.cls) && !/\bbig-emoji\b/.test(smallDom.cls) &&
      smallDom.fs === '17px' && !/rgba\(0, 0, 0, 0\)|transparent/.test(smallDom.bg) &&
      smallDom.radius !== '0px', JSON.stringify(smallDom));

    console.log('\n[4] 联系人统一概率：颜文字走 kaoProb + 共用大小模式（正常小气泡 / 大无气泡）');
    const runKao = async (o) => ev(`(function(){
      var cid = XZ.contactId();
      var s = XZ.behaviorOf(cid);
      var old = { stickerProb:s.stickerProb, imageProb:s.imageProb, voiceProb:s.voiceProb,
        emojiProb:s.emojiProb, kaomojiProb:s.kaomojiProb, kaoProb:s.kaoProb,
        bigEmojiProb:s.bigEmojiProb, bigEmojiMode:s.bigEmojiMode };
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.kaoProb = ${Number(o.kaoProb)};
      s.bigEmojiProb = ${Number(o.bigProb)};
      s.bigEmojiMode = ${JSON.stringify(o.mode || 'prob')};
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === '颜文字' ? { card: ${JSON.stringify(KAO)}, book: 'public', gid: '' } : null; };
      var oR = Math.random, seq = ${JSON.stringify(o.seq || [0.01, 0.01, 0.01, 0.01])}, i = 0;
      Math.random = function(){ return seq[i < seq.length ? i++ : seq.length - 1]; };
      var med;
      try { med = ${o.mr ? 'XZ.mediaReply(cid, cid)' : "XZ.bubbleMedia(cid, '一句')"}; }
      finally { Math.random = oR; XZ.pickCatAt = oPick; Object.assign(s, old); }
      return med ? { text: med.text, kind: med.extra && med.extra.kind, sticker: med.extra && med.extra.sticker,
        big: med.extra && med.extra.big, cat: med.cat, card: med.card, book: med.book, rand: i } : null;
    })()`);

    const tmNorm = await runKao({ kaoProb: 100, bigProb: 0, mode: 'prob', seq: [0.01] });
    ok('bubbleMedia：kaoProb 掷中 + 大表情概率 0 → 正常颜文字（kind:sticker / 无 big / cat:颜文字）',
      !!tmNorm && tmNorm.kind === 'sticker' && tmNorm.sticker === KAO && tmNorm.text === KAO &&
      !tmNorm.big && tmNorm.cat === '颜文字' && tmNorm.rand === 1, JSON.stringify(tmNorm));
    const tmBig = await runKao({ kaoProb: 100, bigProb: 100, mode: 'prob', seq: [0.01, 0.01] });
    ok('bubbleMedia：kaoProb 掷中 + 大表情概率 100 → 大颜文字（big:1 / cat:颜文字）',
      !!tmBig && tmBig.kind === 'sticker' && tmBig.sticker === KAO && tmBig.big === 1 &&
      tmBig.cat === '颜文字' && tmBig.rand === 2, JSON.stringify(tmBig));
    const tmFixedBig = await runKao({ kaoProb: 100, bigProb: 0, mode: 'big', seq: [0.01] });
    ok('固定大小「总是大」：大表情概率 0 也发大颜文字且不耗大小骰子',
      !!tmFixedBig && tmFixedBig.big === 1 && tmFixedBig.cat === '颜文字' && tmFixedBig.rand === 1, JSON.stringify(tmFixedBig));
    const tmFixedSmall = await runKao({ kaoProb: 100, bigProb: 100, mode: 'small', seq: [0.01] });
    ok('固定大小「总是小」：大表情概率 100 也只发正常小颜文字且不耗大小骰子',
      !!tmFixedSmall && tmFixedSmall.kind === 'sticker' && !tmFixedSmall.big &&
      tmFixedSmall.cat === '颜文字' && tmFixedSmall.rand === 1, JSON.stringify(tmFixedSmall));
    const tmZero = await runKao({ kaoProb: 0, bigProb: 100, mode: 'prob', seq: [0.01] });
    ok('kaoProb = 0 → 整条换成颜文字这条路关闭（返回 null）', tmZero === null, JSON.stringify(tmZero));

    const mrNorm = await runKao({ mr: true, kaoProb: 100, bigProb: 0, mode: 'prob', seq: [0.01] });
    ok('mediaReply 空池兜底：颜文字同口径，正常小气泡（无 big）',
      !!mrNorm && mrNorm.kind === 'sticker' && mrNorm.sticker === KAO &&
      !mrNorm.big && mrNorm.cat === '颜文字', JSON.stringify(mrNorm));
    const mrBig = await runKao({ mr: true, kaoProb: 100, bigProb: 100, mode: 'prob', seq: [0.5] });
    ok('mediaReply 空池兜底：大表情概率 100 → 大颜文字',
      !!mrBig && mrBig.big === 1 && mrBig.cat === '颜文字', JSON.stringify(mrBig));
    const mrZero = await runKao({ mr: true, kaoProb: 0, bigProb: 100, mode: 'prob', seq: [0.01] });
    ok('mediaReply：kaoProb = 0 显式关闭，兜底也不发颜文字', mrZero === null, JSON.stringify(mrZero));

    const legacyKao = await ev(`(function(){
      var cid = XZ.contactId(), base = XZ.data.settings, over = XZ.behaviorOf(cid);
      var hadBase = Object.prototype.hasOwnProperty.call(base, 'kaoProb'), oldBase = base.kaoProb;
      var hadOver = Object.prototype.hasOwnProperty.call(over, 'kaoProb'), oldOver = over.kaoProb;
      var old = { st:over.stickerProb, im:over.imageProb, vo:over.voiceProb, em:over.emojiProb, km:over.kaomojiProb };
      if (hadBase) delete base.kaoProb;
      if (hadOver) delete over.kaoProb;
      over.stickerProb = 0; over.imageProb = 0; over.voiceProb = 0; over.emojiProb = 0; over.kaomojiProb = 0;
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === '颜文字' ? { card: ${JSON.stringify(KAO)}, book: 'public', gid: '' } : null; };
      var oR = Math.random; Math.random = function(){ return 0.01; };
      var bm = XZ.bubbleMedia(cid, '一句');
      var mr = XZ.mediaReply(cid, cid);
      Math.random = oR; XZ.pickCatAt = oPick;
      if (hadBase) base.kaoProb = oldBase; else delete base.kaoProb;
      if (hadOver) over.kaoProb = oldOver; else delete over.kaoProb;
      over.stickerProb = old.st; over.imageProb = old.im; over.voiceProb = old.vo;
      over.emojiProb = old.em; over.kaomojiProb = old.km;
      return { bm: bm ? (bm.cat || '?') : '', mr: mr ? (mr.cat || '?') : '' };
    })()`);
    ok('老档全 0 且没有 kaoProb：整条颜文字不开、空池兜底也不发',
      legacyKao.bm === '' && legacyKao.mr === '', JSON.stringify(legacyKao));

    /* 联系人发出的正常／大颜文字渲染：正常是有气泡 17px，大是无气泡透明 */
    await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      XZ.push('ta', ${JSON.stringify(KAO)}, { kind: 'sticker', sticker: ${JSON.stringify(KAO)} }, cid);
      XZ.push('ta', ${JSON.stringify(KAO)}, { kind: 'sticker', sticker: ${JSON.stringify(KAO)}, big: 1 }, cid);
      XZ.touch();
      return 1;
    })()`);
    await sleep(420);
    const taDom = await ev(`(function(){
      var rows = Array.from(document.querySelectorAll('#chatList .msg:not(.msg-out) .msg-bubble.stk.face'));
      var norm = null, big = null;
      rows.forEach(function(b){
        var st = getComputedStyle(b);
        var it = { cls: b.className, fs: st.fontSize, bg: st.backgroundColor, radius: st.borderRadius };
        if (b.classList.contains('big-emoji')) big = it; else norm = it;
      });
      return { n: rows.length, norm: norm, big: big };
    })()`);
    ok('TA 正常颜文字：.face 不带 big-emoji、17px、有气泡底',
      !!taDom.norm && /\bface\b/.test(taDom.norm.cls) && !/big-emoji/.test(taDom.norm.cls) &&
      taDom.norm.fs === '17px' && !/rgba\(0, 0, 0, 0\)|transparent/.test(taDom.norm.bg) &&
      taDom.norm.radius !== '0px', JSON.stringify(taDom.norm));
    ok('TA 大颜文字：.face.big-emoji、大号、透明无气泡',
      !!taDom.big && /\bbig-emoji\b/.test(taDom.big.cls) && parseFloat(taDom.big.fs) >= 30 &&
      /rgba\(0, 0, 0, 0\)|transparent/.test(taDom.big.bg) && taDom.big.radius === '0px',
      JSON.stringify(taDom.big));

    /* 权限「颜文字」关掉：两种发法（整条换成 + 空池兜底）都不出，打开才出 */
    const permTest = await ev(`(function(){
      var cid = XZ.contactId(), s = XZ.behaviorOf(cid);
      var oldK = XZ.permOn('kaomoji'), oldM = XZ.permOn('mediaWhole');
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0;
      s.kaomojiProb = 0; s.kaoProb = 100; s.bigEmojiProb = 50; s.bigEmojiMode = 'prob';
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === '颜文字' ? { card: ${JSON.stringify(KAO)}, book: 'public', gid: '' } : null; };
      XZ.permSet('kaomoji', false);
      var bmOff = XZ.bubbleMedia(cid, '一句');
      var mrOff = XZ.mediaReply(cid, cid);
      XZ.permSet('kaomoji', true);
      var bmOn = XZ.bubbleMedia(cid, '一句');
      var mrOn = XZ.mediaReply(cid, cid);
      XZ.pickCatAt = oPick;
      XZ.permSet('kaomoji', oldK); XZ.permSet('mediaWhole', oldM);
      return { bmOff: !!bmOff, mrOff: !!mrOff, bmOn: !!bmOn, mrOn: !!mrOn };
    })()`);
    ok('权限「颜文字」关掉：整条换成与空池兜底都不出；打开两边才出',
      permTest.bmOff === false && permTest.mrOff === false &&
      permTest.bmOn === true && permTest.mrOn === true, JSON.stringify(permTest));

    console.log('\n[5] 回复设置：颜文字概率可自由设置（按人各记），大小模式统一文案');
    const ui = await ev(`(function(){
      var cid = XZ.contactId();
      var b = XZ.behaviorOf(cid);
      b.kaoProb = 4; b.stickerProb = 0; b.imageProb = 0; b.voiceProb = 0; b.emojiProb = 0;
      b.kaomojiProb = 0; b.bigEmojiProb = 30; b.bigEmojiMode = 'prob';
      XZ.openReplySettings();
      var row = document.querySelector('.ta-row[data-ta="media"]');
      if (row) { var k = row.querySelector('.ta-k'); if (k) k.click(); }
      var el = document.querySelector('#stKaoWhole');
      var before = el ? el.value : null;
      var bodyTxt = row ? row.textContent : '';
      var seg = document.querySelector('#stBigEmojiMode');
      var segTxt = seg ? (seg.closest('.row') || {}).textContent || '' : '';
      var bigRowTxt = document.querySelector('#stBigEmojiRow') ? document.querySelector('#stBigEmojiRow').textContent : '';
      if (el) { el.value = '60'; el.dispatchEvent(new Event('change')); }
      var now = XZ.behaviorOf(cid).kaoProb;
      var eff = XZ.settingsOf(cid).kaoProb;
      var other = XZ.settingsOf('__other__').kaoProb;
      var sumEl = row ? row.querySelector('.ta-sum') : null;
      var sumTxt = sumEl ? sumEl.textContent : '';
      if (el) { el.value = '0'; el.dispatchEvent(new Event('change')); }
      var zero = XZ.behaviorOf(cid).kaoProb;
      if (el) { el.value = '4'; el.dispatchEvent(new Event('change')); }
      var back = XZ.behaviorOf(cid).kaoProb;
      XZ.closeSheet();
      return { before: before, now: now, eff: eff, other: other, sumTxt: sumTxt,
        zero: zero, back: back, bodyTxt: bodyTxt, segTxt: segTxt, bigRowTxt: bigRowTxt };
    })()`);
    ok('回复设置里有「颜文字概率」框 #stKaoWhole，默认 4',
      ui.before === '4' && /颜文字概率/.test(ui.bodyTxt) && /整条换成一张颜文字卡/.test(ui.bodyTxt), JSON.stringify(ui));
    ok('改成 60：当前联系人落账（别位仍 4），摘要显示「颜文字 60」',
      ui.now === 60 && ui.eff === 60 && ui.other === 4 && /颜文字 60/.test(ui.sumTxt), JSON.stringify(ui));
    ok('改成 0：显式关闭可存，再改回 4 落账', ui.zero === 0 && ui.back === 4, JSON.stringify({ zero: ui.zero, back: ui.back }));
    ok('大小模式文案统一成 emoji／颜文字共用（不单写 emoji）',
      /emoji／颜文字大小模式/.test(ui.segTxt) && /emoji 或颜文字/.test(ui.segTxt) &&
      /emoji 或颜文字/.test(ui.bigRowTxt), JSON.stringify({ segTxt: ui.segTxt.slice(0, 80), bigRowTxt: ui.bigRowTxt }));

    await ev(`localStorage.removeItem('xuzika-stk-big');`);
    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill();
    try { web && web.server && web.server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch(e => { console.error('ERR', e && e.stack || e); process.exit(1); });
