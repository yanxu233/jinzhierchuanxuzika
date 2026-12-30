/* ===========================================================
   _smoke_big_kao.cjs — 颜文字与 emoji 同默认概率 · 颜文字不再超大（固定正常气泡）
   跑法：node tools/_smoke_big_kao.cjs（自起静态服务 + 无头 Chrome）
         加 XZ_SERVE=dist 量 dist（静态断言仍读源码）

   用户口径（2026-12-30）：
     「序字卡的颜文字和emoji应该默认一样的使用概率」
     「序字卡不该出现超大颜文字，应该正常显示消息的气泡框」

   本轮口径：
     · 默认概率拉平：emojiProb = kaoProb = kaomojiProb = 4（正文后附颜文字 3→4，
       老档停在旧默认 3 的由 kaoProbEqualBoot 一次性挪到 4）；
       bubbleMedia 各档 fallback 与 settings 出厂值对齐。
     · 大表情只作用于 emoji：颜文字（整条发送 / 正文后附 / 空池兜底）永远普通消息气泡，
       发送不带 big、taEmojiMed 不掷大小骰子、渲染面 .face 不带 big-emoji（老消息 big:1 也不认）。
     · 面板的「小气泡／大表情」只在 emoji 类露出，颜文字类没有这枚开关；
       回复设置的大小模式文案回到纯 emoji。
   覆盖：
   0. 静态：默认值/迁移/fallback、taEmojiMed 保护、发送与渲染闸、面板与设置 UI、英译
   1. 面板：颜文字类无大小开关，emoji 类有；开关只写 emoji 偏好
   2. 用户发送：开大表情点颜文字仍不带 big、正常 17px 气泡；点 emoji 才 big:1
   3. 旧消息：带 big:1 的颜文字渲染仍回到普通气泡（不自带 big-emoji）
   4. 联系人：颜文字在 prob/固定大 模式下都不出 big，emoji 仍按模式/概率出大表情；
      权限「颜文字」关掉两边都不出
   5. 回复设置：默认4 与 emoji 一致，文案只提 emoji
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
  console.log('=== 颜文字与 emoji 同默认概率 · 颜文字正常气泡（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');

  /* ---------- [0] 静态 ---------- */
  console.log('\n[0] 静态：默认值/迁移/fallback、taEmojiMed 保护、发送与渲染闸、面板与设置 UI、英译');
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const cxSrc = src('js/view-chuanxun.js');
  const coreSrc = src('js/core.js');
  const appSrc = src('js/app.js');
  const enSrc = src('js/lang-en.js');

  ok('core：emoji / 整条颜文字 / 正文后附颜文字默认都是 4%',
    /emojiProb:\s*4/.test(coreSrc) && /kaoProb:\s*4/.test(coreSrc) && /kaomojiProb:\s*4/.test(coreSrc));
  ok('core：老档停在旧默认 3 的正文后附颜文字由 kaoProbEqualBoot 一次性挪到 4',
    /kaoProbEqualBoot/.test(coreSrc) &&
    /xz-kao-equal-20261230/.test(coreSrc) &&
    /Number\(o\.kaomojiProb\) === 3/.test(coreSrc) &&
    /o\.kaomojiProb = 4/.test(coreSrc));
  ok('core：bubbleMedia 各档 fallback 与出厂默认对齐（表情包5 图3 语音3 emoji4 kao4 kaomoji4）',
    /hit\('stickerProb', 5, 'mediaWhole'\)/.test(coreSrc) &&
    /hit\('imageProb', 3, 'mediaWhole'\)/.test(coreSrc) &&
    /hit\('voiceProb', 3, 'mediaWhole'\)/.test(coreSrc) &&
    /hit\('emojiProb', 4, 'mediaWhole'\)/.test(coreSrc) &&
    /hit\('kaoProb', 4, 'mediaWhole'\)/.test(coreSrc) &&
    /hit\('kaomojiProb', 4, 'kaomoji'\)/.test(coreSrc));
  ok('core：taEmojiMed 只让 emoji 进大小模式，颜文字不走 big（if (c !== \'颜文字\')）',
    /function taEmojiMed\(t, s, cat\)/.test(coreSrc) &&
    /if \(c !== '颜文字'\)/.test(coreSrc) &&
    /if \(isBig\) ex\.big = 1;/.test(coreSrc) &&
    /return \{ text: t\.card, extra: ex, label: t\.card, cat: c, card: t\.card, book: t\.book \};/.test(coreSrc));
  ok('core：bubbleMedia / mediaReply 的颜文字整条分支与权限闸保留',
    /if \(stkOn && XZ\.permOn\('kaomoji', cid\) && hit\('kaoProb', 4, 'mediaWhole'\) && \(t = textOf\('颜文字'\)\)\)\s*\n\s*return taEmojiMed\(t, s, '颜文字'\);/.test(coreSrc) &&
    /if \(stkOn2 && !kaoOff && XZ\.permOn\('kaomoji', who\) && \(t = textOf\('颜文字'\)\)\)\s*\n\s*return taEmojiMed\(t, s2, '颜文字'\);/.test(coreSrc));
  ok('面板：大小开关只在 emoji 类露出（不再含 颜文字），提示/落键回到 emoji 单类',
    /var bigBtn = \(stk\.cat === 'emoji'\)/.test(cxSrc) &&
    /\(bigOn \? '大表情' : '小气泡'\)/.test(cxSrc) &&
    /已切换：点 emoji 发成不带气泡的大表情/.test(cxSrc) &&
    /已切换：点 emoji 发成小气泡文字/.test(cxSrc));
  ok('sendSticker：只有 cat === \'emoji\' 才标 big:1（颜文字不带 big）',
    /if \(cat === 'emoji' && XZ\.stkBigEmoji && XZ\.stkBigEmoji\(\)\) extra\.big = 1;/.test(cxSrc) &&
    !/cat === '颜文字'.*extra\.big/.test(cxSrc));
  ok('渲染：只有 g === \'thing\'（emoji）才挂 big-emoji；face 颜文字即使老消息 big:1 也普通气泡',
    /var bigCls = \(m\.big && g === 'thing'\) \? ' big-emoji' : '';/.test(cxSrc) &&
    /'<div class="msg-bubble stk ' \+ g \+ bigCls/.test(cxSrc));
  ok('回复设置：颜文字概率框 #stKaoWhole 接线 kaoProb，摘要含颜文字；正文后附默认 4',
    /id="stKaoWhole"/.test(appSrc) &&
    /stKaoWhole:\s*'kaoProb'/.test(appSrc) &&
    /' · 颜文字 ' \+ taD\(s\.kaoProb, 4\)/.test(appSrc) &&
    /taD\(taS\(\)\.kaomojiProb, 4\)/.test(appSrc));
  ok('回复设置：大小模式文案回到 emoji 单类（不再写 emoji／颜文字）',
    /label: 'emoji 大小模式'/.test(appSrc) &&
    /联系人发 emoji 的模式/.test(appSrc) &&
    /固定 emoji 大小/.test(appSrc) &&
    /这一位发 emoji 固定只用这一种/.test(appSrc) &&
    /整条换成一张颜文字卡（「颜文字」类抽一张，正常气泡显示）/.test(appSrc) &&
    !/emoji／颜文字大小模式/.test(appSrc));
  ok('英译：emoji 单类与颜文字正常气泡文案齐全',
    enSrc.indexOf("'emoji 大小模式': 'Emoji size mode'") >= 0 &&
    enSrc.indexOf("'联系人发 emoji 的模式': 'Their emoji style'") >= 0 &&
    enSrc.indexOf("'关闭随机，这一位发 emoji 固定只用这一种':") >= 0 &&
    enSrc.indexOf("'固定 emoji 大小':") >= 0 &&
    enSrc.indexOf("'整条换成一张颜文字卡（「颜文字」类抽一张，正常气泡显示）；0＝从不':") >= 0 &&
    enSrc.indexOf("'已切换：点 emoji 发成不带气泡的大表情':") >= 0);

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

    /* 种颜文字、emoji 与 表情包三类，面板才都有页签 */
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

    console.log('\n[0b] 运行期默认值：emoji / 整条颜文字 / 正文后附颜文字 同为 4');
    const defs = await ev(`(function(){
      var s = XZ.settingsOf(XZ.contactId());
      return { emoji: s.emojiProb, kao: s.kaoProb, kaomoji: s.kaomojiProb };
    })()`);
    ok('出厂设置 emojiProb = kaoProb = kaomojiProb = 4',
      defs.emoji === 4 && defs.kao === 4 && defs.kaomoji === 4, JSON.stringify(defs));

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

    console.log('\n[1] 面板：颜文字类没有大小开关，emoji 类才有');
    await openStk();
    await clickCat('颜文字');
    const kaoBig = await bigBtnState();
    ok('颜文字类抬头不露「小气泡／大表情」开关', kaoBig === null, JSON.stringify(kaoBig));
    await clickCat('emoji');
    const b0 = await bigBtnState();
    ok('emoji 类抬头有「小气泡」开关（默认关）', !!b0 && b0.txt === '小气泡' && !b0.on, JSON.stringify(b0));
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-big').click()`);
    await sleep(180);
    const b1 = await bigBtnState();
    const keys1 = await ev(`(function(){ return {
      key: localStorage.getItem('xuzika-stk-big'), api: XZ.stkBigEmoji() }; })()`);
    ok('点一下：emoji 开关变「大表情」点亮、落键 xuzika-stk-big=1',
      !!b1 && b1.txt === '大表情' && b1.on && keys1.key === '1' && keys1.api === true, JSON.stringify({ b1, keys1 }));
    ok('表情包类也不露开关（反向对照）', await (async () => {
      await clickCat('表情包');
      const bb = await bigBtnState();
      return !bb;
    })());

    console.log('\n[2] 用户发送：开着大表情点颜文字仍是正常气泡；点 emoji 才大表情');
    await clickCat('颜文字');
    const sentKao = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      var b = document.querySelector('#stkPanel .stk-body [data-t]');
      var txt = b ? b.getAttribute('data-t') : '';
      if (b) b.click();
      return { txt: txt, n: c.msgs.length };
    })()`);
    await sleep(420);
    const kaoDom = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      var m = c.msgs[c.msgs.length - 1] || null;
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk');
      var st = bubble ? getComputedStyle(bubble) : null;
      var r = bubble ? bubble.getBoundingClientRect() : null;
      return {
        m: m ? { from: m.from, kind: m.kind, big: m.big, text: m.text, sticker: m.sticker } : null,
        cls: bubble ? bubble.className : '',
        fs: st ? st.fontSize : '', bg: st ? st.backgroundColor : '', radius: st ? st.borderRadius : '',
        right: r ? Math.round(r.right) : -1, vw: window.innerWidth,
        docW: document.documentElement.scrollWidth
      };
    })()`);
    ok('点颜文字：消息 kind:sticker 且不带 big（即便大表情偏好开着）',
      !!kaoDom.m && kaoDom.m.from === 'me' && kaoDom.m.kind === 'sticker' &&
      !kaoDom.m.big && kaoDom.m.sticker === sentKao.txt, JSON.stringify(kaoDom.m) + ' sent=' + sentKao.txt);
    ok('颜文字渲染为 .stk.face、17px、有气泡底与圆角、不出 big-emoji、不横溢',
      /\bstk\b/.test(kaoDom.cls) && /\bface\b/.test(kaoDom.cls) && !/\bbig-emoji\b/.test(kaoDom.cls) &&
      kaoDom.fs === '17px' && !/rgba\(0, 0, 0, 0\)|transparent/.test(kaoDom.bg) &&
      kaoDom.radius !== '0px' && kaoDom.right <= kaoDom.vw && kaoDom.docW <= kaoDom.vw,
      JSON.stringify({ cls: kaoDom.cls, fs: kaoDom.fs, bg: kaoDom.bg, radius: kaoDom.radius }));

    await openStk();
    await clickCat('emoji');
    const sentEmo = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      var b = document.querySelector('#stkPanel .stk-body .stk-grid.thing [data-t]');
      var txt = b ? b.getAttribute('data-t') : '';
      if (b) b.click();
      return { txt: txt, n: c.msgs.length };
    })()`);
    await sleep(420);
    const emoDom = await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      var m = null;
      for (var i = c.msgs.length - 1; i >= 0; i--) {
        if (c.msgs[i] && c.msgs[i].from === 'me' && c.msgs[i].kind === 'sticker') { m = c.msgs[i]; break; }
      }
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk');
      var st = bubble ? getComputedStyle(bubble) : null;
      return { kind: m && m.kind, big: m && m.big, sticker: m && m.sticker,
        cls: bubble ? bubble.className : '', fs: st ? st.fontSize : '', bg: st ? st.backgroundColor : '' };
    })()`);
    ok('点 emoji：消息带 big:1，渲染 .stk.thing.big-emoji（大号无气泡）',
      emoDom.kind === 'sticker' && emoDom.big === 1 && emoDom.sticker === sentEmo.txt &&
      /\bthing\b/.test(emoDom.cls) && /\bbig-emoji\b/.test(emoDom.cls) &&
      parseFloat(emoDom.fs) >= 40 && /rgba\(0, 0, 0, 0\)|transparent/.test(emoDom.bg),
      JSON.stringify(emoDom));

    console.log('\n[3] 旧消息兜底：带 big:1 的颜文字渲染也回到普通气泡');
    await ev(`(function(){
      var cid = XZ.contactId(), c = XZ.chat(cid);
      c.msgs.length = 0; XZ.touch();
      XZ.push('me', ${JSON.stringify(LONG_KAO)}, { kind: 'sticker', sticker: ${JSON.stringify(LONG_KAO)}, big: 1 }, cid);
      XZ.touch();
      return 1;
    })()`);
    await sleep(360);
    const oldBigDom = await ev(`(function(){
      var bubble = document.querySelector('#chatList .msg.msg-out .msg-bubble.stk');
      var st = bubble ? getComputedStyle(bubble) : null;
      var r = bubble ? bubble.getBoundingClientRect() : null;
      return { cls: bubble ? bubble.className : '', fs: st ? st.fontSize : '',
        bg: st ? st.backgroundColor : '', radius: st ? st.borderRadius : '',
        right: r ? Math.round(r.right) : -1, vw: window.innerWidth,
        docW: document.documentElement.scrollWidth };
    })()`);
    ok('老消息 big:1 颜文字：不是 big-emoji、17px、有气泡、长文不横溢',
      /\bface\b/.test(oldBigDom.cls) && !/\bbig-emoji\b/.test(oldBigDom.cls) &&
      oldBigDom.fs === '17px' && !/rgba\(0, 0, 0, 0\)|transparent/.test(oldBigDom.bg) &&
      oldBigDom.radius !== '0px' && oldBigDom.right <= oldBigDom.vw && oldBigDom.docW <= oldBigDom.vw,
      JSON.stringify(oldBigDom));

    console.log('\n[4] 联系人：颜文字在 prob/固定大 都不出 big；emoji 仍按模式出大表情');
    const runMed = async (o) => ev(`(function(){
      var cid = XZ.contactId();
      var s = XZ.behaviorOf(cid);
      var old = { stickerProb:s.stickerProb, imageProb:s.imageProb, voiceProb:s.voiceProb,
        emojiProb:s.emojiProb, kaomojiProb:s.kaomojiProb, kaoProb:s.kaoProb,
        bigEmojiProb:s.bigEmojiProb, bigEmojiMode:s.bigEmojiMode };
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.kaoProb = ${Number(o.kaoProb || 0)};
      s.emojiProb = ${Number(o.emojiProb || 0)};
      s.bigEmojiProb = ${Number(o.bigProb)};
      s.bigEmojiMode = ${JSON.stringify(o.mode || 'prob')};
      var card = ${JSON.stringify(o.cat === 'emoji' ? '🙂' : KAO)};
      var oPick = XZ.pickCatAt;
      XZ.pickCatAt = function(cat){ return cat === ${JSON.stringify(o.cat || '颜文字')} ? { card: card, book: 'public', gid: '' } : null; };
      var oR = Math.random, seq = ${JSON.stringify(o.seq || [0.01, 0.01, 0.01, 0.01])}, i = 0;
      Math.random = function(){ return seq[i < seq.length ? i++ : seq.length - 1]; };
      var med;
      try { med = ${o.mr ? 'XZ.mediaReply(cid, cid)' : "XZ.bubbleMedia(cid, '一句')"}; }
      finally { Math.random = oR; XZ.pickCatAt = oPick; Object.assign(s, old); }
      return med ? { text: med.text, kind: med.extra && med.extra.kind, sticker: med.extra && med.extra.sticker,
        big: med.extra && med.extra.big, cat: med.cat, card: med.card, book: med.book, rand: i } : null;
    })()`);

    const tmProb = await runMed({ cat: '颜文字', kaoProb: 100, bigProb: 100, mode: 'prob', seq: [0.01, 0.01] });
    ok('bubbleMedia 颜文字：apply 概率 100 / 大表情概率 100 → 仍正常颜文字（无 big，且不耗大小骰子）',
      !!tmProb && tmProb.kind === 'sticker' && tmProb.sticker === KAO && !tmProb.big &&
      tmProb.cat === '颜文字' && tmProb.rand === 1, JSON.stringify(tmProb));
    const tmFixed = await runMed({ cat: '颜文字', kaoProb: 100, bigProb: 100, mode: 'big', seq: [0.01] });
    ok('bubbleMedia 颜文字：固定「总是大」也只发正常颜文字（无 big）',
      !!tmFixed && tmFixed.kind === 'sticker' && !tmFixed.big && tmFixed.cat === '颜文字' && tmFixed.rand === 1,
      JSON.stringify(tmFixed));
    const tmZero = await runMed({ cat: '颜文字', kaoProb: 0, bigProb: 100, mode: 'big', seq: [0.01] });
    ok('kaoProb = 0 → 整条换成颜文字关闭（返回 null）', tmZero === null, JSON.stringify(tmZero));

    const mrFixed = await runMed({ mr: true, cat: '颜文字', kaoProb: 100, bigProb: 100, mode: 'big', seq: [0.01] });
    ok('mediaReply 空池兜底：颜文字固定「总是大」也仍无 big、正常气泡',
      !!mrFixed && mrFixed.kind === 'sticker' && mrFixed.sticker === KAO && !mrFixed.big &&
      mrFixed.cat === '颜文字', JSON.stringify(mrFixed));
    const mrZero = await runMed({ mr: true, cat: '颜文字', kaoProb: 0, bigProb: 100, mode: 'big', seq: [0.01] });
    ok('mediaReply：kaoProb = 0 显式关闭，兜底也不发颜文字', mrZero === null, JSON.stringify(mrZero));

    const emoBigProb = await runMed({ cat: 'emoji', emojiProb: 100, bigProb: 100, mode: 'prob', seq: [0.01, 0.01] });
    ok('反向对照：emoji 概率 100 + 大表情概率 100 → 仍出大表情（big:1 / cat:emoji）',
      !!emoBigProb && emoBigProb.kind === 'sticker' && emoBigProb.sticker === '🙂' &&
      emoBigProb.big === 1 && emoBigProb.cat === 'emoji', JSON.stringify(emoBigProb));
    const emoBigFixed = await runMed({ cat: 'emoji', emojiProb: 100, bigProb: 0, mode: 'big', seq: [0.01] });
    ok('反向对照：emoji 固定「总是大」→ big:1 且不耗大小骰子',
      !!emoBigFixed && emoBigFixed.big === 1 && emoBigFixed.cat === 'emoji' && emoBigFixed.rand === 1,
      JSON.stringify(emoBigFixed));
    const emoMr = await runMed({ mr: true, cat: 'emoji', emojiProb: 100, bigProb: 100, mode: 'big', seq: [0.01] });
    ok('反向对照：mediaReply 空池兜底 emoji 仍按固定大出 big:1',
      !!emoMr && emoMr.kind === 'sticker' && emoMr.big === 1 && emoMr.cat === 'emoji', JSON.stringify(emoMr));

    /* 权限「颜文字」关掉：整条换成 + 空池兜底都不出，打开才出 */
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

    console.log('\n[5] 回复设置：默认 4 与 emoji 一致，大小模式只写 emoji');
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
    ok('大小模式文案回到 emoji 单类（不再写颜文字共用）',
      /emoji 大小模式/.test(ui.segTxt) && !/emoji／颜文字/.test(ui.segTxt) &&
      /emoji/.test(ui.segTxt) && !/颜文字/.test(ui.segTxt) &&
      /TA 发 emoji 时/.test(ui.bigRowTxt) && !/颜文字/.test(ui.bigRowTxt),
      JSON.stringify({ segTxt: ui.segTxt.slice(0, 80), bigRowTxt: ui.bigRowTxt }));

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
