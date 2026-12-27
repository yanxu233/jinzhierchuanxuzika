/* ===========================================================
   _smoke_quote_recall_poke.cjs — 引用已撤回消息看得到内容 · 引用我的拍一拍不重名（2026-12-27）
   跑法：node tools/_smoke_quote_recall_poke.cjs
         XZ_SERVE=dist node tools/_smoke_quote_recall_poke.cjs（量产物）

   用户两条反馈：
     ① 「联系人引用已撤回的消息，看不了内容」——引用块只印一枚「[字卡已撤回]」；
        原文还在原消息的 m.text / m.recall 里，应能读出来（含老档已存下的占位）。
     ② 「联系人引用我的拍一拍发出来，发的是 emoji 时，格式不正常」——
        拍一拍引用把整句 pokeSay（带主语）塞进「谁：引文」，成了
        「老婆：老婆 把好猫抱在怀里」；emoji 动作还会跟名字粘连。
   量这些：
     [0] 静态：pokeQuoteText / quotePayloadOf / quoteTextOfPayload / quoteHTML / pokeSay 空格。
     [1] 运行期：加名字格式的拍一拍被引用 → 只显示「阿野：把小海抱在怀里」（新旧暂存都修）。
     [2] 运行期：emoji 拍一拍行有空格、引用不重名、不粘连。
     [3] 运行期：全部撤卡的消息被引用 → 显示原文；老档占位也洗回原文；部分撤卡仍按剩余卡。
     [4] 运行期：整条撤回留底的引用占位也能读回原文。
     [5] 零页面异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-qrp-' + Date.now());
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

  /* ---- 静态：源码（永远读源码，不读 dist） ---- */
  const src = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
  const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  console.log('\n[0] 源码');
  ok('S1 core 有 pokeQuoteText（摘掉主语、同口径替换你/模板）',
    /XZ\.pokeQuoteText = function \(from, action, cid, whoName, fmt, tpl\)/.test(core));
  ok('S2 pokeSay 对非汉字起头动作补空格',
    /var cjk = c0 >= 0x4e00 && c0 <= 0x9fff;[\s\S]{0,80}return me \+ \(cjk \? '' : ' '\) \+ actY;/.test(core));
  ok('S3 quotePayloadOf 拍一拍走 pokeQuoteText、全撤光退回 m.text',
    /else if \(k === 'poke'\) t = XZ\.pokeQuoteText/.test(src) &&
    /t = XZ\.liveTextOf\(m\) \|\| m\.text \|\| '\[字卡已撤回\]'/.test(src));
  ok('S4 quoteTextOfPayload 冲洗老档（placeholder / 拍一拍重名）并接进 quoteHTML',
    /function quoteTextOfPayload\(q, m\)/.test(src) &&
    /var qtext = quoteTextOfPayload\(q, m\);/.test(src) &&
    /XZ\.esc\(qtext \|\| ''\)/.test(src));
  ok('S5 quickQuoteOf 拍一拍也走 pokeQuoteText',
    /else if \(k === 'poke'\) text = XZ\.pokeQuoteText/.test(core));

  /* ---- 自起 dev server ---- */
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
  const BASE = 'http://127.0.0.1:' + server.address().port + '/index.html';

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
      await ev(`(function(){var b=document.getElementById('boot'); if (b) b.remove(); return 1;})()`);
      await sleep(200);
    };
    const waitDom = async (sel, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 3000)) {
        if (await ev(`!!document.querySelector(${JSON.stringify(sel)})`)) return true;
        await sleep(120);
      }
      return false;
    };
    const rightClick = (sel) => ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;var b=el.getBoundingClientRect();el.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:Math.round(b.left+b.width/2),clientY:Math.round(b.top+b.height/2)}));return true;})()`);
    const quoteRow = async (mid) => {
      await ev(`(function(){
        var row = document.querySelector('.msg[data-mid="${mid}"]');
        if (!row) return false;
        var b = row.getBoundingClientRect();
        row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
          clientX: Math.round(b.left + b.width / 2), clientY: Math.round(b.top + b.height / 2) }));
        return true;
      })()`);
      await sleep(160);
      await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm="quote"]');if(b)b.click();return !!b;})()`);
      await sleep(180);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    /* 收干随机性，固定名字与格式 */
    await ev(`(function(){
      var c = XZ.contact();
      c.name = '小海';
      c.me = { name: '阿野' };
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1; s.replyMin = 9999; s.replyMax = 9999;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.quoteProb = 0; s.quoteSelfProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rnOn = false; s.rnProb = 0; s.rnTipOn = false; s.rnTipProb = 0;
      s.strayOn = false; s.strayProb = 0;
      if (s.mail) s.mail.on = false;
      if (s.multiCard) s.multiCard.on = false;
      XZ.pokeFmtSet('subj', '');
      XZ.save(); XZ.touch();
      return 1;
    })()`);

    /* ============ [1] 引用我的拍一拍（加名字格式）不重名 ============ */
    console.log('\n[1] 引用我的拍一拍：不重名');
    const ids = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.data.chats[cid] = { id: cid, msgs: [] };
      var pk = XZ.push('me', '把你抱在怀里', { kind: 'poke', pokeFmt: 'subj' }, cid);
      XZ.touch();
      return { cid: cid, pk: pk.id };
    })()`);
    await waitDom('.msg.sys.poke[data-mid="' + ids.pk + '"]');
    const pokeLine = await ev(`(function(){var n=document.querySelector('.msg.sys.poke[data-mid="' + ${JSON.stringify(ids.pk)} + '"]');return n?n.textContent.trim():'';})()`);
    ok('加名字拍一拍行仍是「阿野 把小海抱在怀里」', pokeLine === '阿野 把小海抱在怀里', JSON.stringify(pokeLine));

    /* 新引用（长按引用 → 发送）只带动作、不重名 */
    await quoteRow(ids.pk);
    const qb1 = await ev(`(function(){var b=document.querySelector('#quoteBar');return b&&!b.hidden?b.textContent:'';})()`);
    ok('引用条显示「阿野：把小海抱在怀里」（只一遍主语）',
      qb1.indexOf('阿野：把小海抱在怀里') >= 0 && qb1.indexOf('阿野：阿野') < 0, JSON.stringify(qb1));
    await ev(`(function(){var i=document.querySelector('#cxInput'); i.value='宝宝'; i.dispatchEvent(new Event('input',{bubbles:true})); var b=document.querySelector('#cxSend'); if(b) b.click(); return 1;})()`);
    await waitDom('.msg[data-mid]:not([data-mid="' + ids.pk + '"])');
    await sleep(120);
    const newQuote = await ev(`(function(){
      var a = XZ.chat().msgs; var m = a[a.length-1];
      var row = document.querySelector('.msg[data-mid="' + m.id + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      return { text: q ? q.textContent : '', payload: m.quote || null };
    })()`);
    ok('新发的引用载荷只有动作（不带主语）',
      !!(newQuote.payload && newQuote.payload.text === '把小海抱在怀里'),
      JSON.stringify(newQuote.payload));
    ok('屏上引用块是「阿野：把小海抱在怀里」',
      newQuote.text.indexOf('阿野：把小海抱在怀里') === 0 && newQuote.text.indexOf('阿野：阿野') < 0,
      JSON.stringify(newQuote.text));

    /* 老档：已存整句的引用（带 mid）渲染时洗掉重复主语 */
    await ev(`(function(){
      var cid = XZ.contactId();
      XZ.push('ta', '老档引用', { quote: { from: 'me', text: '阿野 把小海抱在怀里', mid: ${JSON.stringify(ids.pk)} } }, cid);
      XZ.touch(); return 1;
    })()`);
    await waitDom('.msg[data-mid] .msg-quote');
    await sleep(150);
    const oldQ = await ev(`(function(){
      var a = XZ.chat().msgs; var m = a[a.length-1];
      var row = document.querySelector('.msg[data-mid="' + m.id + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      return q ? q.textContent : '';
    })()`);
    ok('老档引用（存了整句）也洗成「阿野：把小海抱在怀里」',
      oldQ.indexOf('阿野：把小海抱在怀里') === 0 && oldQ.indexOf('阿野：阿野') < 0, JSON.stringify(oldQ));

    /* 老档无 mid：按同文反查 */
    await ev(`(function(){
      var cid = XZ.contactId();
      XZ.push('ta', '老档无mid引用', { quote: { from: 'me', text: '阿野 把小海抱在怀里' } }, cid);
      XZ.touch(); return 1;
    })()`);
    await sleep(500);
    const oldNoMid = await ev(`(function(){
      var a = XZ.chat().msgs; var m = a[a.length-1];
      var row = document.querySelector('.msg[data-mid="' + m.id + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      return q ? q.textContent : '';
    })()`);
    ok('老档无 mid 的拍一拍引用也按同文反查洗掉重名',
      oldNoMid.indexOf('阿野：把小海抱在怀里') === 0 && oldNoMid.indexOf('阿野：阿野') < 0, JSON.stringify(oldNoMid));

    /* ============ [2] emoji 动作的拍一拍：空格与引用 ============ */
    console.log('\n[2] emoji 拍一拍：格式与引用');
    const sayEmoji = await ev(`XZ.pokeSay('me', '🤏', XZ.contactId(), '', 'std', '')`);
    ok('emoji 动作拍一拍行名字与 emoji 之间有空格', sayEmoji === '阿野 🤏', JSON.stringify(sayEmoji));
    const qEmoji = await ev(`XZ.pokeQuoteText('me', '🤏', XZ.contactId(), '', 'std', '')`);
    ok('emoji 拍一拍引用正文就是 emoji 本身（不带主语）', qEmoji === '🤏', JSON.stringify(qEmoji));
    const emojiIds = await ev(`(function(){
      var cid = XZ.contactId();
      var pk = XZ.push('me', '🤏', { kind: 'poke', pokeFmt: 'std' }, cid);
      XZ.push('ta', '', { kind: 'sticker', sticker: '👀', big: 1, quote: { from: 'me', text: XZ.pokeSay('me', '🤏', cid, '', 'std', ''), mid: pk.id } }, cid);
      XZ.touch();
      return { pk: pk.id, qm: XZ.chat(cid).msgs[XZ.chat(cid).msgs.length-1].id };
    })()`);
    await waitDom('.msg[data-mid="' + emojiIds.qm + '"] .msg-quote');
    const emojiDom = await ev(`(function(){
      var pk = document.querySelector('.msg.sys.poke[data-mid="' + ${JSON.stringify(emojiIds.pk)} + '"]');
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(emojiIds.qm)} + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      return { line: pk ? pk.textContent.trim() : '', q: q ? q.textContent : '', big: !!(row && row.querySelector('.msg-bubble.stk.big-emoji.has-quote')) };
    })()`);
    ok('emoji 拍一拍居中行＝「阿野 🤏」', emojiDom.line === '阿野 🤏', JSON.stringify(emojiDom.line));
    ok('大 emoji 引用我拍的 emoji 拍一拍：显示「阿野：🤏」不重名不粘连',
      emojiDom.big && emojiDom.q.indexOf('阿野：🤏') === 0 && emojiDom.q.indexOf('阿野：阿野') < 0,
      JSON.stringify(emojiDom));

    /* ============ [3] 引用已撤回（撤字卡）的消息看得到内容 ============ */
    console.log('\n[3] 引用已撤回消息：看得到内容');
    const rcIds = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('ta', '晨光卡 薄雾卡 晚风卡', null, cid);
      m.cardRetracted = [0, 1, 2];
      var qold = XZ.push('ta', '浑身疲惫不堪', { quote: { from: 'ta', sender: '', text: '[字卡已撤回]', mid: m.id } }, cid);
      XZ.touch();
      return { m: m.id, qold: qold.id };
    })()`);
    await waitDom('.msg[data-mid="' + rcIds.qold + '"] .msg-quote');
    const rcDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(rcIds.qold)} + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      var mr = document.querySelector('.msg[data-mid="' + ${JSON.stringify(rcIds.m)} + '"]');
      var btn = mr ? mr.querySelector('.card-recall') : null;
      return { q: q ? q.textContent : '', bubble: mr ? mr.textContent : '', hasBtn: !!btn };
    })()`);
    ok('原消息仍是撤卡气泡（可点开撤件清单）', rcDom.hasBtn && rcDom.bubble.indexOf('晨光卡') < 0, JSON.stringify(rcDom));
    ok('老档占位引用显示原文「晨光卡 薄雾卡 晚风卡」而不是 [字卡已撤回]',
      rcDom.q.indexOf('晨光卡 薄雾卡 晚风卡') >= 0 && rcDom.q.indexOf('[字卡已撤回]') < 0,
      JSON.stringify(rcDom.q));

    /* 新引用：长按已撤卡消息 → 引用条给原文 */
    await quoteRow(rcIds.m);
    const qb2 = await ev(`(function(){var b=document.querySelector('#quoteBar');return b&&!b.hidden?b.textContent:'';})()`);
    ok('新引用全撤卡消息：引用条给原文', qb2.indexOf('晨光卡 薄雾卡 晚风卡') >= 0 && qb2.indexOf('[字卡已撤回]') < 0, JSON.stringify(qb2));
    await ev(`(function(){var x=document.querySelector('#quoteBar .qb-x'); if(x) x.click(); return 1;})()`);
    await sleep(100);

    /* 部分撤卡：仍按剩下的卡（老口径保留） */
    const part = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('ta', '晨光卡 薄雾卡 晚风卡', null, cid);
      m.cardRetracted = [1];
      var q = XZ.push('ta', '部分引用', { quote: { from: 'ta', sender: '', text: '[字卡已撤回]', mid: m.id } }, cid);
      XZ.touch();
      return { m: m.id, q: q.id, live: XZ.liveTextOf(m) };
    })()`);
    await waitDom('.msg[data-mid="' + part.q + '"] .msg-quote');
    const partDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(part.q)} + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      return q ? q.textContent : '';
    })()`);
    ok('部分撤卡的引用仍按剩下的卡（晨光卡 晚风卡）',
      partDom.indexOf('晨光卡 晚风卡') >= 0 && partDom.indexOf('薄雾卡') < 0, JSON.stringify(partDom));

    /* ============ [4] 整条撤回留底的占位引用读回原文 ============ */
    console.log('\n[4] 整条撤回留底');
    const rv = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('me', '撤回前那句话', null, cid);
      XZ.revokeMsg(m);
      var q = XZ.push('ta', '引用撤回', { quote: { from: 'me', sender: '', text: '[字卡已撤回]', mid: m.id } }, cid);
      XZ.touch();
      return { m: m.id, q: q.id };
    })()`);
    await waitDom('.msg[data-mid="' + rv.q + '"] .msg-quote');
    const rvDom = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid="' + ${JSON.stringify(rv.q)} + '"]');
      var q = row ? row.querySelector('.msg-quote') : null;
      return q ? q.textContent : '';
    })()`);
    ok('整条撤回后引用占位也能读回原文', rvDom.indexOf('撤回前那句话') >= 0 && rvDom.indexOf('[字卡已撤回]') < 0, JSON.stringify(rvDom));

    /* ============ [5] 零异常 ============ */
    console.log('\n[5] 异常');
    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
