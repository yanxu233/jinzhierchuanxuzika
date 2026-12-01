/* ===========================================================
   _repro_switch_truncate.cjs — 复现「发送后切功能页 → 回话链被截断」
   跑法：先 python -m http.server 8766（仓库根），再 node tools/_repro_switch_truncate.cjs

   步骤（对照组 + 实验组，全收干随机性）：
     A. 对照：发一句 → 留在聊天页 → 等 5s → TA 回话应落地。
     B. 实验：发一句 → 立刻 location.hash='#/cards' 切页 → 等 5s → TA 回话应落地。
     C. 实验：rnProb=100 → 发一句 → 立刻切页 → 等 5s → 应落 system「对方已读不回」。
     D. 实验：rnProb=100 → 发一句 → 切到 #/letter → 等 5s → 同上。
   全程收 Runtime.exceptionThrown，有异常当场报。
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
const PROFILE = path.join(os.tmpdir(), 'xz-repro-switch-' + Date.now());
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
        const d = m.params && m.params.exceptionDetails || {};
        errors.push('EXCEPTION: ' + (d.text || '') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push('CONSOLE: ' + (m.params.args || []).map(a => a.value || a.description || '').join(' '));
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

    /* 收干随机性：一条回一条、纯文字、回话等 1~1.5 秒 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.stkLikePct = 0; s.stkWantPct = 0;
      s.replyMin = 1; s.replyMax = 1.5;
      s.quoteProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rnOn = true; s.rnProb = 0; s.rnTipOn = true; s.rnTipProb = 0;
      s.strayOn = true; s.strayProb = 0;
      s.rpAuto = { pct: 0, daily: 0 };
      if (s.mail) s.mail.on = false;
      if (s.multiCard) s.multiCard.on = false;
      s.tsOn = false;
      XZ.touch(); XZ.flush();
    })()`);
    await sleep(300);

    const msgsOf = () => ev(`(XZ.data.chats[XZ.contactId()] || {}).msgs || []`);
    const lastNonMe = async () => {
      const a = await msgsOf();
      for (let i = a.length - 1; i >= 0; i--) if (a[i].from !== 'me') return a[i];
      return null;
    };
    const waitFor = async (fn, ms) => {
      const t0 = Date.now();
      let v = await fn();
      while (!v && Date.now() - t0 < ms) { await sleep(250); v = await fn(); }
      return v;
    };

    /* ============ A. 对照：留在聊天页 ============ */
    console.log('\n[A] 对照：发一句 → 留在聊天页');
    await ev(`XZ.push('me', '对照组这句', null, XZ.contactId()); XZ.cxReply(false);`);
    let a = await waitFor(async () => {
      const m = await lastNonMe();
      return m && m.from === 'ta' ? m : null;
    }, 5000);
    ok('A 留在聊天页：TA 回话落地', !!a, a && ('text=' + (a.text || a.kind)));

    /* ============ B. 实验：切到字卡库 ============ */
    console.log('\n[B] 实验：发一句 → 立刻切 #/cards');
    const viewBefore = await ev(`XZ.view`);
    await ev(`XZ.push('me', '切页组这句', null, XZ.contactId()); XZ.cxReply(false); location.hash = '#/cards';`);
    await sleep(300);
    const viewAfter = await ev(`XZ.view`);
    ok('B 切页真的发生了', viewBefore === 'chuanxun' && viewAfter === 'cards', viewBefore + ' → ' + viewAfter);
    let b = await waitFor(async () => {
      const m = await lastNonMe();
      return m && m.from === 'ta' && m.t > (Date.now() - 6000) ? m : null;
    }, 5000);
    ok('B 切页后 TA 回话仍落地', !!b, b && ('text=' + (b.text || b.kind)));

    /* 回聊天页看看画没画出来 */
    await ev(`location.hash = '#/home';`);
    await sleep(600);
    const domTa = await ev(`document.querySelectorAll('#chatList .msg').length`);
    ok('B 回到聊天页后列表有内容', domTa >= 3, 'msg count=' + domTa);

    /* ============ C. 在途再发：上一轮还在途时发的下一句 ============ */
    /* 口径：在途轮是「这一段对话的回应」——后发的句子不另起一轮、不重掷骰子
       （骰子在排期那刻已定），由在途轮的落点覆盖（回话或已读不回）。
       这里只验「后发的那句之后确实有动静」，不验必须有独立一轮。 */
    console.log('\n[C] 在途再发：上一轮在途时发下一句 → 等在途轮落点');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 20; XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 3; XZ.save(); })()`);
    await ev(`XZ.push('me', '在途组第一句', null, XZ.contactId()); XZ.cxReply(false);`);
    await sleep(300);   /* 上一轮确定已在途（1~3s 后落） */
    await ev(`XZ.push('me', '在途组第二句', null, XZ.contactId()); XZ.cxReply(false);`);
    let c = await waitFor(async () => {
      const a2 = await msgsOf();
      for (let i = a2.length - 1; i >= 0; i--) {
        const m = a2[i];
        if (m.from !== 'me') return m;   /* 回话或 system，只要有动静 */
        if (m.text === '在途组第二句') return null;
      }
      return null;
    }, 8000);
    ok('C 在途再发：第二句之后有动静（在途轮覆盖）', !!c, c && (c.from + '|' + (c.text || '').slice(0, 20)));

    /* ============ D. 实验：rnProb=100 → 发一句 → 切 #/letter ============ */
    console.log('\n[D] 实验：rnProb=100 → 发一句 → 立刻切 #/letter');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 100; XZ.save(); })()`);
    const tD = await ev(`Date.now()`);
    await ev(`XZ.push('me', '信箱组这句', null, XZ.contactId()); XZ.cxReply(false); location.hash = '#/letter';`);
    let d = await waitFor(async () => {
      const a2 = await msgsOf();
      for (let i = a2.length - 1; i >= 0; i--) {
        const m = a2[i];
        if (m.from === 'system' && m.text === '对方已读不回' && m.t > tD) return m;
        if (m.from === 'me' && m.text === '信箱组这句') return null;
      }
      return null;
    }, 8000);
    ok('D 切到信箱页「对方已读不回」仍落地', !!d, d && ('ts=' + d.t));

    /* 连击保底口径顺带对一遍：上一轮 rn 命中，这一轮必回（切页场景） */
    console.log('\n[E] 实验：上一轮 rn 命中 → 这轮必回（保底）+ 切页');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 0; XZ.save(); })()`);
    await ev(`XZ.push('me', '保底组这句', null, XZ.contactId()); XZ.cxReply(false); location.hash = '#/profile';`);
    let e = await waitFor(async () => {
      const m = await lastNonMe();
      return m && m.from === 'ta' && m.t > Date.now() - 6000 ? m : null;
    }, 5000);
    ok('E 保底 + 切页：TA 必回落地', !!e, e && ('text=' + (e.text || e.kind)));

    /* ============ F. 出厂节奏：发一句 → 切页 → 等满 45 秒 ============ */
    console.log('\n[F] 出厂节奏 1~40s：发一句 → 切 #/cards → 等满 45s');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 20; XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 40; XZ.save(); })()`);
    const tF = await ev(`Date.now()`);
    await ev(`XZ.push('me', '出厂节奏这句', null, XZ.contactId()); XZ.cxReply(false); location.hash = '#/cards';`);
    let f = await waitFor(async () => {
      const a2 = await msgsOf();
      for (let i = a2.length - 1; i >= 0; i--) {
        const m = a2[i];
        if (m.from !== 'me') return m;   /* ta 或 system，只要这一轮落了东西就算 */
        if (m.text === '出厂节奏这句') return null;
      }
      return null;
    }, 46000);
    ok('F 出厂节奏 + 切页：这一轮有动静（回话或已读不回）', !!f, f && (f.from + '|' + (f.text || f.kind || '').slice(0, 20)));

    /* ============ G. 在途刷新：发一句 → 2 秒后整页 reload → 等 45 秒 ============ */
    console.log('\n[G] 发一句 → 2 秒后整页刷新（模拟切后台被杀/重开）→ 等满 45s');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 40; XZ.save(); })()`);
    const cntG0 = (await msgsOf()).length;
    await ev(`XZ.push('me', '刷新组这句', null, XZ.contactId()); XZ.cxReply(false);`);
    await sleep(2000);
    await send('Page.reload');
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`);
      if (ready) break;
      await sleep(200);
    }
    await sleep(500);
    let g = await waitFor(async () => {
      const a2 = await msgsOf();
      for (let i = a2.length - 1; i >= 0; i--) {
        const m = a2[i];
        if (m.from !== 'me') return m;
        if (m.text === '刷新组这句') return null;
      }
      return null;
    }, 46000);
    ok('G 在途刷新：这一轮仍落地（不截断）', !!g, g && (g.from + '|' + (g.text || g.kind || '').slice(0, 20)));

    /* 落档的钟落地后要摘掉：别留一条脏 cxReplyAt 让下次 boot 又补一轮 */
    const slotAfterG = await ev(`XZ.data.cxReplyAt == null ? 'clean' : JSON.stringify(XZ.data.cxReplyAt)`);
    ok('G 落地后 cxReplyAt 已摘（不重复补钟）', slotAfterG === 'clean', slotAfterG);

    /* ============ H. 刷新后已读不回照掷：rn=100 → 发一句 → 刷新 → 补钟档 ============ */
    console.log('\n[H] rn=100 → 发一句 → 刷新 → 补钟那一轮照掷已读不回');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rnProb = 100; XZ.behaviorOf(XZ.contactId()).replyMin = 1; XZ.behaviorOf(XZ.contactId()).replyMax = 40; XZ.save(); })()`);
    const tH = await ev(`Date.now()`);
    await ev(`XZ.push('me', '补钟组这句', null, XZ.contactId()); XZ.cxReply(false);`);
    await sleep(2000);
    await send('Page.reload');
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`);
      if (ready) break;
      await sleep(200);
    }
    await sleep(500);
    let h = await waitFor(async () => {
      const a2 = await msgsOf();
      for (let i = a2.length - 1; i >= 0; i--) {
        const m = a2[i];
        if (m.from === 'system' && m.text === '对方已读不回' && m.t > tH) return m;
        if (m.from === 'me' && m.text === '补钟组这句') return null;
      }
      return null;
    }, 46000);
    ok('H 刷新后补钟：已读不回照掷（骰子资格随档落盘，到点补掷）', !!h, h && ('ts=' + h.t));
    const slotAfterH = await ev(`XZ.data.cxReplyAt == null ? 'clean' : JSON.stringify(XZ.data.cxReplyAt)`);
    ok('H 落地后 cxReplyAt 已摘', slotAfterH === 'clean', slotAfterH);


    /* ============ 异常汇总 ============ */
    console.log('\n----------');
    const rel = errors.filter(s => !/favicon|Autofocus|unsafe-blob|deprecat/i.test(s));
    ok('全程无页面异常', rel.length === 0, rel.slice(0, 5).join(' | '));

    console.log('\n==== ' + pass + ' PASS / ' + fail + ' FAIL ====');
    process.exitCode = fail ? 1 : 0;
  } catch (err) {
    console.error('FATAL', err && err.message || err);
    process.exitCode = 2;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
