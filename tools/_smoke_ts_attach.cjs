/* ===========================================================
   _smoke_ts_attach.cjs — 图文并发（2026-11-19，言字卡 tsEnabled 同款）
   跑法：node tools/_smoke_ts_attach.cjs（自起 8794 server）

   三件都在这一把里量：
   1. 表情包面板点击行为三档（自动／插入／直发）：chip 循环、本机持久；
      插入档点格子 → 附件条攒图（面板不关、不发消息）。
   2. 我这一侧图文并发：附件条（单摘 ×／全部移除）＋ 文字与图**同一条气泡**
      （正文在 m.text、第一张在 m.media、两张以上另写 m.imgs）。
   3. TA 侧附带（XZ.tsAttach）：先图片后表情包、一条只带一种、张数 tsMin~tsMax、
      池空不带、开关关不带；回话链接线（图文气泡真的画得出来）；
      「整条换」（bubbleMedia）不受牵连的反向对照。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8794;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-tsattach-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

/* 1×1 透明 PNG：种子图，落 IndexedDB 后钥匙换得回地址 */
const TINY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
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
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + (hash || '#/home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    const msgCount = () => ev(`XZ.chat().msgs.filter(function(m){return m.from==='me';}).length`);
    const lastMine = () => ev(`(function(){var a=XZ.chat().msgs; for(var i=a.length-1;i>=0;i--){ if(a[i].from!=='me') continue; var m=a[i]; return JSON.stringify({kind:m.kind||'',text:m.text||'',imgKind:m.imgKind||'',media:m.media||'',imgs:(m.imgs||[]).map(function(x){return x.k;})}); } return '';})()`);
    const lastMsg = () => ev(`(function(){var a=XZ.chat().msgs;var m=a[a.length-1];return m?JSON.stringify({kind:m.kind||'',text:m.text||'',from:m.from,imgKind:m.imgKind||'',media:m.media||'',imgs:(m.imgs||[]).map(function(x){return x.k;})}):'';})()`);
    const openStk = async () => {
      const open = await ev(`(function(){var p=document.querySelector('#stkPanel'); return !!p && !p.hidden;})()`);
      if (open) return;
      await ev(`(function(){var b=document.querySelector('.cx-sticker[data-act="sticker"]'); if(b) b.click(); return true;})()`);
      await sleep(300);
    };
    const clickCat = async (name) => {
      await ev(`(function(){var b=Array.from(document.querySelectorAll('#stkPanel .stk-cats button')).find(function(x){return x.textContent.indexOf(${JSON.stringify(name)})===0;}); if(b) b.click(); return true;})()`);
      await sleep(250);
    };
    const setInput = async (v) => {
      await ev(`(function(){var i=document.querySelector('#cxInput'); i.value=${JSON.stringify(v)}; i.dispatchEvent(new Event('input')); return true;})()`);
    };
    /* 强排期之前先把上一轮等干净（2026-12-03 修量具老化）：
       回话时长放宽后，这一段的 2400ms 里上一轮可能还在途；`cxReply(true)`
       撞上在途会被排队而不是当场落，最后一条就成了上一轮的气泡——
       本支曾随机 28~30 PASS / 2~0 FAIL，红的两条都栽在这上面，与功能无关。
       投一轮前先等 pending 清空（最多 10 秒）。 */
    const flushPending = async () => {
      for (let i = 0; i < 100; i++) {
        if (!(await ev(`XZ.cxPending ? XZ.cxPending() : false`))) break;
        await sleep(100);
      }
    };

    console.log('\n=== 图文并发：面板三档 ＋ 我侧附件条 ＋ TA 侧附带 ===');
    await nav();

    /* -- 造局面：两张表情包、两张图片（真落 IndexedDB）。
          ⚠ 回话链不能冻（replyMin 拉大会把 pending 卡死一小时，cxReply 全被吞）——
          压到 1 秒让它快落，静音的是它带来的旁支：rn/stray/poke/quote/rc/自动红包。
          后面所有「我发的」断言一律认 from:'me' 的最后一条，不受 TA 什么时候回话牵连。 */
    await ev(`(async function(){
      await XZ.idbSet('ts-a', ${JSON.stringify(TINY)});
      await XZ.idbSet('ts-b', ${JSON.stringify(TINY)});
      await XZ.idbSet('ts-img-a', ${JSON.stringify(TINY)});
      await XZ.idbSet('ts-img-b', ${JSON.stringify(TINY)});
      var g = XZ.newGroup({ name: '猫猫', category: '表情包', scope: 'public' });
      XZ.addCards(g.id, ['idb:ts-a', 'idb:ts-b']);
      var g2 = XZ.newGroup({ name: '相册', category: '图片', scope: 'public' });
      XZ.addCards(g2.id, ['idb:ts-img-a', 'idb:ts-img-b']);
      /* 主字卡也要有一组（2026-11-20 补）：出厂即空库后，TA 回话 plan 为空会走
         XZ.mediaReply 媒体兜底（直抽一张表情包、正文空）——lm3/lmC/lm4 三段
         「正文照说」的断言全被它顶掉。给一句普通话，回话链才有正文。 */
      var g3 = XZ.newGroup({ name: '日常', category: '主字卡', scope: 'public' });
      XZ.addCards(g3.id, ['普通回复一句']);
      /* 颜文字也要一组：[A] 段要切到颜文字类验文字两档的钮，没这组页签都不摆 */
      var g4 = XZ.newGroup({ name: '小表情', category: '颜文字', scope: 'public' });
      XZ.addCards(g4.id, ['( ˘ ω ˘ )甲', '( ˘ ω ˘ )乙']);
      var s = XZ.behaviorOf(XZ.contactId());
      s.replyMin = 1; s.replyMax = 1; s.bubbles = 1;
      s.rnOn = false; s.strayOn = false; s.pokeProb = 0;
      s.quoteProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rpAuto = { pct: 0, daily: 5 };
      XZ.__plBak = XZ.plAfterReply; XZ.plAfterReply = function(){};
      XZ.touch();
      return true;
    })()`);
    await sleep(300);

    /* ---------- [A] 面板三档 ---------- */
    ok('缺省档＝auto（旧行为）', await ev(`XZ.stkSendMode()`) === 'auto');

    await openStk();
    await clickCat('表情包');
    /* 2026-11-20 模式钮搬进顶栏：文案从「自动」变「自动 · 切换」，位置在 .stk-hd 里 */
    ok('表情包类顶栏摆着模式钮（chip 显示「自动 · 切换」）',
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-hd .stk-mode'); return b?b.textContent:'无';})()`) === '自动 · 切换');
    await ev(`document.querySelector('#stkPanel .stk-hd .stk-mode').click()`);
    await sleep(250);
    ok('点一下 chip → 切到 insert（本机持久）',
      await ev(`XZ.stkSendMode()`) === 'insert' &&
      await ev(`(function(){var b=document.querySelector('#stkPanel .stk-hd .stk-mode'); return b?b.textContent:'无';})()`) === '插入 · 切换');
    ok('颜文字那类换文字两档的钮（缺省「直发 · 切换」）',
      (await clickCat('颜文字'), await ev(`(function(){var b=document.querySelector('#stkPanel .stk-hd .stk-mode'); return b?b.textContent:'无';})()`) === '直发 · 切换'));
    ok('旧的那排 .stk-modrow 整行作废（2026-11-20 搬进顶栏）',
      await ev(`!!document.querySelector('#stkPanel .stk-modrow')`) === false);
    await clickCat('表情包');

    /* 插入档：连点两张 → 附件条攒着，不发消息 */
    const beforeA = await msgCount();
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[0].click()`);
    await sleep(200);
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[1].click()`);
    await sleep(250);
    ok('插入档连点两张 → 消息一条没发（攒在附件条）', await msgCount() === beforeA);
    ok('附件条出现，两张缩略图',
      await ev(`!document.querySelector('#attachBar').hidden`) &&
      await ev(`document.querySelectorAll('#attachBar .attach-thumb').length`) === 2);
    ok('提示行报得出张数', /2 张/.test(await ev(`document.querySelector('#attachTip').textContent`)),
      await ev(`document.querySelector('#attachTip').textContent`));

    /* 图文并发：文字＋两张同一条气泡 */
    await setInput('看这两只');
    await ev(`document.querySelector('#cxSend').click()`);
    await sleep(400);
    const lm1 = JSON.parse(await lastMine() || '{}');
    ok('发送＝文字与图同一条气泡（kind:image 带正文）',
      lm1.kind === 'image' && lm1.text === '看这两只' && lm1.imgKind === 'sticker', JSON.stringify(lm1));
    ok('第一张落 media、两张以上另写 imgs 全清单',
      /^ts-/.test(lm1.media) && Array.isArray(lm1.imgs) && lm1.imgs.length === 2 &&
      lm1.imgs[0] === lm1.media, JSON.stringify(lm1.imgs));
    ok('附件条发完收起、输入框清空',
      await ev(`document.querySelector('#attachBar').hidden`) &&
      await ev(`document.querySelector('#cxInput').value`) === '');
    ok('屏上画的是图文气泡：正文在上、两列网格在下',
      await ev(`(function(){var bs=document.querySelectorAll('.chat-scroll .msg-bubble.with-txt'); for(var i=0;i<bs.length;i++){var t=bs[i].querySelector('.pic-txt'); var g=bs[i].querySelector('.pic-grid'); if(t&&t.textContent==='看这两只') return t.textContent+'|'+(g?g.querySelectorAll('img').length:0);} return '';})()`) === '看这两只|2');
    ok('导出行把正文与张数带出来',
      /看这两只 \[表情包\] ×2/.test(await ev(`(function(){var a=XZ.chat().msgs; for(var i=a.length-1;i>=0;i--){var m=a[i]; if(m.from==='me'&&m.text==='看这两只') return XZ.chatMsgLine(XZ.contactId(), m);} return '';})()`)),
      await ev(`(function(){var a=XZ.chat().msgs; for(var i=a.length-1;i>=0;i--){var m=a[i]; if(m.from==='me'&&m.text==='看这两只') return XZ.chatMsgLine(XZ.contactId(), m);} return '';})()`));

    /* 单摘 ×：只摘这一张，其余留着 */
    await ev(`XZ.stkSendModeSet('insert')`);
    await openStk();
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[0].click()`);
    await sleep(200);
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[1].click()`);
    await sleep(250);
    await ev(`document.querySelectorAll('#attachBar .attach-x')[0].click()`);
    await sleep(200);
    ok('单摘 ×：只摘第一张，第二张留着',
      await ev(`document.querySelectorAll('#attachBar .attach-thumb').length`) === 1);
    await ev(`document.querySelector('#attachBar [data-act="attach-clear"]').click()`);
    await sleep(200);
    ok('「全部移除」清完整条（附件条收起）',
      await ev(`document.querySelector('#attachBar').hidden`) &&
      await ev(`document.querySelectorAll('#attachBar .attach-thumb').length`) === 0);

    /* 直发档：当场单独发，输入栏的草稿不动 */
    await ev(`XZ.stkSendModeSet('direct')`);
    await openStk();
    await setInput('一句草稿');
    const beforeD = await msgCount();
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[0].click()`);
    await sleep(300);
    const lm2 = JSON.parse(await lastMine() || '{}');
    ok('直发档：当场单独发一条（纯图、不带字）',
      await msgCount() === beforeD + 1 && lm2.kind === 'image' && lm2.text === '', JSON.stringify(lm2));
    ok('直发不动输入栏的草稿', await ev(`document.querySelector('#cxInput').value`) === '一句草稿');
    await setInput('');

    /* auto 档（缺省行为）：空着直发、有字插入 */
    await ev(`XZ.stkSendModeSet('auto')`);
    await openStk();
    const beforeAuto = await msgCount();
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[0].click()`);
    await sleep(300);
    ok('auto＋输入栏空着 → 照旧直接发', await msgCount() === beforeAuto + 1);
    await setInput('配一句话');
    await openStk();   /* 上一下直发把面板关了：有字这一支重开再点 */
    await ev(`document.querySelectorAll('#stkPanel .stk-body .stk[data-pic]')[0].click()`);
    await sleep(300);
    ok('auto＋输入栏有字 → 插进附件条（不直接发）',
      await msgCount() === beforeAuto + 1 &&
      await ev(`!document.querySelector('#attachBar').hidden`));
    await ev(`document.querySelector('#attachBar [data-act="attach-clear"]').click()`);
    await setInput('');
    await ev(`XZ.stkSendModeSet('auto')`);

    /* ---------- [B] TA 侧附带（XZ.tsAttach 单测 + 回话链接线） ----------
       ⚠ 先把 [A] 段最后一发 reply(false) 等落地（pending 得清干净，cxReply 才进得去）；
       链上那一头全用 XZ.cxReply(true)（强制路径：800~1800ms 必落、不掷已读不回）。 */
    await sleep(1600);
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.bubbles = 1;
      s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.tsOn = true; s.tsMin = 2; s.tsMax = 2;
      /* 单测直调 XZ.tsAttach，不经回话链——imageProb 给足让它确定掷中
         （回话链那一头的「整条换优先」在后面单独量）。 */
      s.imageProb = 100; s.stickerProb = 0;
      return true;
    })()`);
    const ts1 = await ev(`XZ.tsAttach(XZ.contactId(), '正文一句')`);
    ok('图片侧附带：imageProb 掷中 → 带两张图片（imgKind=image、不重复）',
      ts1 && ts1.extra.imgKind === 'image' && Array.isArray(ts1.extra.imgs) &&
      ts1.extra.imgs.length === 2 &&
      new Set(ts1.extra.imgs.map(x => x.k)).size === 2, JSON.stringify(ts1 && ts1.extra));
    ok('池子只认 idb 钥匙（两张都在库里）',
      ts1.extra.imgs.every(x => /^ts-img-[ab]$/.test(x.k)), JSON.stringify(ts1.extra.imgs));

    await ev(`(function(){ var s = XZ.behaviorOf(XZ.contactId()); s.imageProb = 0; s.stickerProb = 100; s.tsMin = 1; s.tsMax = 3; return true; })()`);
    let sawN = [];
    for (let i = 0; i < 6; i++) {
      const t = await ev(`XZ.tsAttach(XZ.contactId(), '正文一句')`);
      if (t) sawN.push(t.extra.imgs ? t.extra.imgs.length : 1);
    }
    ok('表情包侧附带：stickerProb 掷中 → 表情包小档、张数在 1~3',
      sawN.length >= 3 && sawN.every(n => n >= 1 && n <= 3) &&
      (await ev(`XZ.tsAttach(XZ.contactId(), '正文一句')`)).extra.imgKind === 'sticker',
      sawN.join(','));

    ok('开关关了就不带（反向）',
      (await ev(`(function(){XZ.behaviorOf(XZ.contactId()).tsOn=false; var r=XZ.tsAttach(XZ.contactId(),'正文'); XZ.behaviorOf(XZ.contactId()).tsOn=true; return r;})()`)) === null);
    ok('正文空着不带（附在字上才有意义）',
      (await ev(`XZ.tsAttach(XZ.contactId(), '')`)) === null);
    ok('选中的那一类池子空 → 自动跳过（这一条不带）',
      (await ev(`(function(){var s=XZ.behaviorOf(XZ.contactId()); s.imageProb=100; s.stickerProb=0; XZ.groups().forEach(function(g){if(g.category==='图片')g.off=true;}); var r=XZ.tsAttach(XZ.contactId(),'正文'); XZ.groups().forEach(function(g){if(g.category==='图片')g.off=false;}); return r;})()`)) === null);

    /* 回话链接线：把「整条换」短路掉，ts 的掷签就能确定性地走通全链 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.stickerProb = 0; s.imageProb = 100;
      s.tsMin = 2; s.tsMax = 2; s.tsOn = true;
      window.__bmBak = XZ.bubbleMedia; XZ.bubbleMedia = function(){ return null; };
      XZ.data.stkFav[XZ.contactId()] = { like: [], want: [] };
      XZ.behaviorOf(XZ.contactId()).stkLikePct = 100;
      return true;
    })()`);
    await flushPending();
    await ev(`(function(){ XZ.cxReply(true); return true; })()`);
    await sleep(2400);
    const lm3 = JSON.parse(await lastMsg() || '{}');
    ok('回话链真落了图文并发（正文照说＋两张图跟在下面）',
      lm3.kind === 'image' && lm3.text && lm3.imgKind === 'image' &&
      Array.isArray(lm3.imgs) && lm3.imgs.length === 2, JSON.stringify(lm3));

    /* 附带的表情包走 ts 那一侧的收纳（仍短路 bubbleMedia，stickerProb=100 → ts 必中） */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.stickerProb = 100; s.imageProb = 0; s.tsMin = 1; s.tsMax = 1;
      XZ.data.stkFav[XZ.contactId()] = { like: [], want: [] };
      return true;
    })()`);
    await flushPending();
    await ev(`(function(){ XZ.cxReply(true); return true; })()`);
    await sleep(2400);
    const lmC = JSON.parse(await lastMsg() || '{}');
    const likeN = await ev(`(XZ.stkFav(XZ.contactId()).like || []).length`);
    ok('TA 附带的表情包照走【喜欢】收纳（ts 那一侧掷中、只认表情包）',
      lmC.kind === 'image' && lmC.text && lmC.imgKind === 'sticker' && likeN >= 1,
      JSON.stringify(lmC) + ' like=' + likeN);

    /* ts 关掉：正文气泡干干净净（反向） */
    await ev(`(function(){ var s=XZ.behaviorOf(XZ.contactId()); s.stickerProb=0; s.imageProb=0; s.tsOn=false; return true; })()`);
    await flushPending();
    await ev(`(function(){ XZ.cxReply(true); return true; })()`);
    await sleep(2400);
    const lm4 = JSON.parse(await lastMsg() || '{}');
    ok('tsOn 关 → 照常纯文字气泡（不带图）',
      lm4.kind !== 'image' && lm4.text && (lm4.imgs || []).length === 0, JSON.stringify(lm4));

    /* 整条换不受牵连：bubbleMedia 还原，stickerProb=100 → 纯表情包、字没了 */
    await ev(`(function(){
      XZ.bubbleMedia = window.__bmBak;
      var s=XZ.behaviorOf(XZ.contactId()); s.tsOn=true; s.stickerProb=100; s.imageProb=0;
      return true;
    })()`);
    await flushPending();
    await ev(`(function(){ XZ.cxReply(true); return true; })()`);
    await sleep(2400);
    const lm5 = JSON.parse(await lastMsg() || '{}');
    ok('「整条换」优先于「附带」：stickerProb=100 → 纯表情包、不带字（media_size 那族的地）',
      lm5.kind === 'image' && lm5.text === '' && lm5.imgKind === 'sticker' && (lm5.imgs || []).length === 0, JSON.stringify(lm5));

    ok('全程无页面异常', errors.length === 0, errors.slice(0, 3).join(' / '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
  } catch (e) {
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
