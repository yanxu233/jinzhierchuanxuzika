/* ===========================================================
   _smoke_dl_card_fold.cjs — 日程聊天卡合并 ＋ 礼物柜折叠分组两列（2026-12-27）
   用户两件：
   ① 「为什么联系人单独发的图片这么大，其实问题是日程里文字和图片没有合并到一个卡片消息里」
      → dlRefresh 改为只推一条 kind:'dl'（文字＋dlImg/dlImgInline），聊天页画成一张
        小卡（左上图钉＋原文＋104px 缩略图）；老档里成对的 dl + image 消息在 load 时合并。
   ② 「图三页面ui也不正常」→ 礼物柜 #gbGrid 是两列网格，spanRows 的 .dl-fold /
      .dl-foldsec 成了网格子项只占一列；现横跨整行、组内礼物保持两列。
   量这些：
   S 静态：core 单条推送/老档合并、聊天卡渲染/DOM、v546 CSS、FWD/msgKey 字段；
   1. 自动更新推一条带 dlImg 的 dl 消息，不再另推 image；
   2. 聊天 DOM 出现 .msg-bubble.dlmsg，文字+104px 内缩略图，图已 hydrate，非大图气泡；
   3. 老档成对消息 load 后自动合并（dlImg 落回 dl、image 消失）；
   4. 礼物柜默认全部档：.dl-fold/.dl-foldsec 铺满整行，近 7 天组内两张礼物卡两列并排；
      320 宽不横溢；零控制台异常。
   跑法：node tools/_smoke_dl_card_fold.cjs
         XZ_ROOT=dist node tools/_smoke_dl_card_fold.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = (process.env.XZ_ROOT === 'dist' || process.env.XZ_SERVE === 'dist')
  ? path.join(ROOT, 'dist') : ROOT;
const PORT_HTTP = 9076;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dl-card-fold-' + Date.now());
const VW = 430, VH = 920;
const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

function staticChecks() {
  const core = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
  const cx = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');

  ok('S1 core：dlRefresh 单条推送（dExtra.dlImg/dlImgInline），不再另推 kind:image',
    /var dExtra = \{ kind: 'dl' \};/.test(core) &&
    /dExtra\.dlImg = cur\.img\.slice\(XZ\.IDB_PREFIX\.length\)/.test(core) &&
    /dExtra\.dlImgInline = cur\.img/.test(core) &&
    /var dlm = XZ\.push\('ta', XZ\.ta\(sayTxt, c\), dExtra, c\);/.test(core) &&
    !/XZ\.push\('ta', '', \{ kind: 'image', imgKind: 'image', media: cur\.img/.test(core));

  ok('S2 core：老档合并迁移 mergeLegacyDlMsgs（只合并紧邻/同向/无正文/8 秒内的 image）',
    /function mergeLegacyDlMsgs\(msgs\)/.test(core) &&
    /a\.kind !== 'dl'[\s\S]{0,120}更新了一条日程/.test(core) &&
    /b\.from !== 'ta' \|\| b\.kind !== 'image' \|\| b\.text/.test(core) &&
    /b\.imgKind === 'sticker'[\s\S]{0,80}imgs\.length > 1/.test(core) &&
    /> 8000\) continue/.test(core) &&
    /sortChatMsgs\(ch\.msgs\);\s*\n\s*mergeLegacyDlMsgs\(ch\.msgs\);/.test(core));

  ok('S3 聊天页：kind:dl 带图渲染 .msg-bubble.dlmsg（图钉＋原文＋.dl-thumb）',
    /m\.kind === 'dl' && \(m\.dlImg \|\| m\.dlImgInline\)/.test(cx) &&
    /class="msg-bubble dlmsg"/.test(cx) &&
    /class="dlmsg-ico"/.test(cx) &&
    /class="dlmsg-t"/.test(cx) &&
    /class="dl-thumb"/.test(cx) &&
    /m\.dlImg \? ' data-media="'/.test(cx) &&
    /m\.dlImgInline \? ' src="/.test(cx));

  ok('S4 聊天页：msgKey / FWD_MSG_KEYS / revoke 认 dlImg 与 dlImgInline',
    /m\.dlImg \|\| ''/.test(cx) && /m\.dlImgInline \? inlineSig\(m\.dlImgInline\)/.test(cx) &&
    /'dlImg', 'dlImgInline'/.test(cx) &&
    /dlImg: m\.dlImg \|\| ''/.test(core) && /'dlImg', 'dlImgInline', 'dur'/.test(core));

  const v548 = css.slice(css.indexOf('v548 · 日程聊天卡合并文字＋配图'));
  ok('S5 v548 CSS：日程卡小缩略图（1:1 裁切防竖长图撑大）；礼物柜 .dl-fold/.dl-foldsec 横跨整行、组内两列',
    v548.length > 0 &&
    /\.msg-bubble\.dlmsg\{/.test(v548) &&
    /\.msg-bubble\.dlmsg \.dl-thumb\{[^}]*width:104px/.test(v548) &&
    /\.dl-thumb\{[^}]*aspect-ratio:1\/1/.test(v548) &&
    /\.dl-thumb img\{[^}]*object-fit:cover/.test(v548) &&
    /\.dl-thumb \.img-missing\{[^}]*height:100%/.test(v548) &&
    /\.msg-bubble\.dlmsg \.dl-thumb img\{[^}]*object-fit:cover/.test(v548) &&
    /\.gb-grid > \.dl-fold,\s*\n\.gb-grid > \.dl-foldsec\{grid-column:1\/-1;min-width:0\}/.test(v548) &&
    /\.gb-grid \.dl-foldbd\{[\s\S]{0,140}grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(v548));

  ok('S6 引用/转发认日程卡配图；日程缩略图接进看图灯箱（bubblePicOf/bubblePicSel）',
    /k === 'dl'[\s\S]{0,180}m\.dlImg \|\| m\.dlImgInline[\s\S]{0,160}return \{ text: t, img: m\.dlImg \|\| ''/.test(cx) &&
    /t\.closest\('\.msg-bubble\.dlmsg \.dl-thumb img'\)/.test(cx) &&
    /function bubblePicSel\(img\)/.test(cx) &&
    /row\.querySelectorAll\(bubblePicSel\(img\)\)/.test(cx));

  const v549 = css.slice(css.indexOf('v549 · 商城 / 礼物柜 / 礼盒卡的自添图补齐尺寸'));
  ok('S7 v549 CSS：商城大格/礼物柜行/礼盒卡行的自添上传图有尺寸与裁切，不再按原图撑开',
    v549.length > 0 &&
    /\.shop-panel \.gi-media\.has-img \.gi-userimg\{[^}]*width:76%;height:76%;object-fit:contain/.test(v549) &&
    /\.gs-emoji\{[\s\S]{0,140}width:20px;height:20px;overflow:hidden/.test(v549) &&
    /\.gs-emoji \.gs-userimg\{[^}]*width:100%;height:100%;object-fit:cover/.test(v549) &&
    /\.gbl-emoji\{[\s\S]{0,140}width:16px;height:16px;overflow:hidden/.test(v549) &&
    /\.gbl-emoji \.gbl-userimg\{[^}]*width:100%;height:100%;object-fit:cover/.test(v549) &&
    /\.dlc-now-img\{max-height:160px;object-fit:contain\}/.test(v549) &&
    /\.wf-bimg\{max-height:200px;object-fit:contain\}/.test(v549));
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  staticChecks();

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: SERVE, stdio: 'ignore' });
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
    const page = (list || []).find(t => t.type === 'page' && String(t.url).indexOf('127.0.0.1') >= 0) || (list || []).find(t => t.type === 'page');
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
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        throw new Error('eval: ' + ((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\n=== 1. 日程自动更新：单条卡片消息（文字＋配图） ===');
    await nav();
    await ev(`XZ.flush()`);
    await ev(`XZ.idbSet('dl-card-img', ${JSON.stringify(tinyPng)}).then(function(){ return true; })`);
    await ev(`XZ.dlAddTo('own', 'pic', '', 'idb:dl-card-img', 'c0')`);
    const pushed = await ev(`(function(){
      XZ.dlRefresh('c0', false);
      var d = XZ.data.dailylife.c0;
      var gs = XZ.dlGroups('own', 'pic', 'c0');
      for (var i = 0; i < gs.length; i++) {
        var at = gs[i].cards.indexOf(${JSON.stringify(tinyPng)});
        if (at >= 0) { XZ.dlDelAt('own', 'pic', gs[i].id, at, 'c0'); break; }
      }
      XZ.dlRefresh('c0', false);
      var tries = 0;
      while (!XZ.isIdbKey(d.cur.img) && tries < 20) { XZ.dlRefresh('c0', false); tries++; }
      if (!XZ.isIdbKey(d.cur.img)) return { err: 'notIdb:' + d.cur.img };
      var oldPct = XZ.DL_PUSH_PCT;
      XZ.DL_PUSH_PCT = 100;
      var before = XZ.chat('c0').msgs.length;
      XZ.dlRefresh('c0', true);
      XZ.DL_PUSH_PCT = oldPct;
      var added = XZ.chat('c0').msgs.slice(before);
      var dl = added.filter(function (m) { return m.kind === 'dl'; });
      var img = added.filter(function (m) { return m.kind === 'image'; });
      XZ.touch();
      return {
        before: before, n: added.length, kinds: added.map(function (m) { return m.kind; }),
        dlId: dl[0] && dl[0].id, dlText: dl[0] && dl[0].text, dlImg: dl[0] && dl[0].dlImg,
        imgN: img.length
      };
    })()`);
    ok('自动更新只推一条 kind:dl，配图挂 dlImg，不再另推 kind:image',
      pushed && pushed.n === 1 && pushed.kinds[0] === 'dl' &&
      pushed.dlImg === 'dl-card-img' && pushed.imgN === 0 &&
      /更新了一条日程/.test(pushed.dlText || ''),
      JSON.stringify(pushed));

    await sleep(500);
    const dom = await ev(`(function(){
      var dlId = ${JSON.stringify(pushed && pushed.dlId)};
      var row = dlId ? document.querySelector('.msg[data-mid="' + dlId + '"]') : null;
      if (!row) {
        var rows = document.querySelectorAll('.msg');
        row = rows[rows.length - 1];
      }
      var card = row ? row.querySelector('.msg-bubble.dlmsg') : null;
      var img = card ? card.querySelector('.dl-thumb img') : null;
      var r = card ? card.getBoundingClientRect() : null;
      var ir = img ? img.getBoundingClientRect() : null;
      return {
        hasRow: !!row,
        hasCard: !!card,
        text: card ? card.querySelector('.dlmsg-t').textContent : '',
        hasIco: !!(card && card.querySelector('.dlmsg-ico svg')),
        cardW: r ? Math.round(r.width) : 0,
        imgW: ir ? Math.round(ir.width) : 0,
        imgSrc: img ? (img.getAttribute('src') || '') : '',
        hasBigPic: !!(row && row.querySelector('.msg-bubble.pic.photo'))
      };
    })()`);
    ok('聊天 DOM：渲染为 .msg-bubble.dlmsg 小卡（图钉＋原文＋缩略图宽≤110px），非大图气泡',
      dom && dom.hasRow && dom.hasCard && /更新了一条日程/.test(dom.text) && dom.hasIco &&
      dom.cardW > 80 && dom.cardW <= 310 && dom.imgW > 0 && dom.imgW <= 110 && !!dom.imgSrc && !dom.hasBigPic,
      JSON.stringify(dom));

    /* 点日程卡缩略图也能开看图灯箱（合并前那张独立大图可点看全，合并后这条别丢） */
    await ev(`(function(){
      var img = document.querySelector('.msg-bubble.dlmsg .dl-thumb img');
      if (!img) return false;
      img.click(); return true;
    })()`);
    await sleep(350);
    const light = await ev(`(function(){
      var d = document.getElementById('xzChatLight');
      if (!d) return { open: false };
      var im = d.querySelector('img');
      return { open: true, hasImg: !!im && !!im.getAttribute('src'), cls: d.className };
    })()`);
    ok('点日程卡缩略图开看图灯箱（#xzChatLight 有图）', light && light.open && light.hasImg, JSON.stringify(light));
    await ev(`(function(){ var x = document.querySelector('#xzChatLight .wf-light-x'); if (x) x.click(); return true; })()`);
    await sleep(180);

    /* 竖长配图（40×200）：缩略图仍固定 1:1（object-fit:cover），不会把日程卡撑成一张长图 */
    await ev(`(function(){
      var c = document.createElement('canvas'); c.width = 40; c.height = 200;
      var x = c.getContext('2d'); x.fillStyle = '#d33'; x.fillRect(0, 0, 40, 200);
      var u = c.toDataURL('image/png');
      return XZ.idbSet('dl-card-tall', u).then(function(){
        XZ.push('ta', '更新了一条日程——「高图测试」。', { kind: 'dl', dlImg: 'dl-card-tall' }, 'c0');
        XZ.touch(); return true;
      });
    })()`);
    let tall = null;
    for (let i = 0; i < 40; i++) {
      tall = await ev(`(function(){
        var cards = [].slice.call(document.querySelectorAll('.msg-bubble.dlmsg'));
        var card = cards.filter(function (c) { return c.textContent.indexOf('高图测试') >= 0; })[0];
        if (!card) return null;
        var img = card.querySelector('.dl-thumb img');
        if (!img || !img.getAttribute('src')) return { ready: false };
        var r = img.getBoundingClientRect(), tr = card.querySelector('.dl-thumb').getBoundingClientRect();
        return { ready: img.naturalWidth > 0, w: Math.round(r.width), h: Math.round(r.height),
          tw: Math.round(tr.width), th: Math.round(tr.height), fit: getComputedStyle(img).objectFit };
      })()`);
      if (tall && tall.ready) break;
      await sleep(150);
    }
    ok('竖长日程配图：40×200 高图缩略图仍 1:1（宽高≈104 且 object-fit:cover），不把卡片撑高',
      tall && tall.ready && tall.w > 0 && tall.w <= 110 && tall.th <= 110 &&
      Math.abs(tall.w - tall.h) <= 2 && Math.abs(tall.tw - tall.th) <= 2 && tall.fit === 'cover',
      JSON.stringify(tall));

    /* 配图读不到（本机没有这张图）：缩略图格仍保持 104×104，落「图不见了」占位不塌 */
    await ev(`(function(){
      XZ.push('ta', '更新了一条日程——「缺图测试」。', { kind: 'dl', dlImg: 'no-such-key' }, 'c0');
      XZ.touch(); return true;
    })()`);
    let missing = null;
    for (let i = 0; i < 40; i++) {
      missing = await ev(`(function(){
        var cards = [].slice.call(document.querySelectorAll('.msg-bubble.dlmsg'));
        var card = cards.filter(function (c) { return c.textContent.indexOf('缺图测试') >= 0; })[0];
        if (!card) return null;
        var box = card.querySelector('.dl-thumb .img-missing');
        if (!box) return { ready: false };
        var r = box.getBoundingClientRect();
        return { ready: true, w: Math.round(r.width), h: Math.round(r.height), tx: box.textContent };
      })()`);
      if (missing && missing.ready) break;
      await sleep(150);
    }
    ok('日程配图缺失：缩略图落「图不见了」占位且仍是 104×104，不塌不撑',
      missing && missing.ready && missing.tx.indexOf('图不见了') >= 0 &&
      missing.w >= 96 && missing.w <= 110 && missing.h >= 96 && missing.h <= 110,
      JSON.stringify(missing));

    console.log('\n=== 2. 老档成对的 dl + image 消息加载时自动合并 ===');
    await ev(`XZ.flush()`);
    await send('Page.navigate', { url: BASE.replace('index.html', 'favicon.ico') });
    await sleep(300);
    await ev(`(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      raw.chats = raw.chats || {};
      var ch = raw.chats.c0 = raw.chats.c0 || { id: 'c0', msgs: [] };
      ch.msgs = ch.msgs || [];
      var t = Date.now() - 5000;
      ch.msgs.push({ id: 'legacy_dl_1', from: 'ta', kind: 'dl', t: t, text: '更新了一条日程——「旧消息带图」。' });
      ch.msgs.push({ id: 'legacy_img_1', from: 'ta', kind: 'image', imgKind: 'image', t: t + 2, media: 'dl-card-img' });
      /* 反向对照：日程文字后紧跟的是表情包小图（sticker），不该被当成日程配图并走 */
      ch.msgs.push({ id: 'legacy_dl_2', from: 'ta', kind: 'dl', t: t + 100, text: '更新了一条日程——「不该并的贴纸」。' });
      ch.msgs.push({ id: 'legacy_stk_1', from: 'ta', kind: 'image', imgKind: 'sticker', t: t + 102, media: 'dl-card-img' });
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav();
    const migrated = await ev(`(function(){
      var ms = XZ.chat('c0').msgs || [];
      var dl = ms.filter(function (m) { return m.id === 'legacy_dl_1'; })[0];
      var img = ms.filter(function (m) { return m.id === 'legacy_img_1'; })[0];
      var dl2 = ms.filter(function (m) { return m.id === 'legacy_dl_2'; })[0];
      var stk = ms.filter(function (m) { return m.id === 'legacy_stk_1'; })[0];
      return { dl: !!dl, dlImg: dl && dl.dlImg, imgGone: !img,
        dlCount: ms.filter(function (m) { return m.kind === 'dl'; }).length,
        stkKept: !!stk, dl2NoImg: !!dl2 && !dl2.dlImg };
    })()`);
    ok('老档：紧邻的 dl 与空 image 合并为一条（dlImg 落回 dl，image 消息消失）',
      migrated && migrated.dl && migrated.dlImg === 'dl-card-img' && migrated.imgGone && migrated.dlCount >= 2,
      JSON.stringify(migrated));
    ok('老档反向对照：日程文字后紧跟表情包（sticker）不被误并，sticker 仍在、dl 不挂图',
      migrated && migrated.stkKept && migrated.dl2NoImg, JSON.stringify(migrated));

    console.log('\n=== 3. 礼物柜全部档：折叠分组铺满整行，组内礼物保持两列 ===');
    await ev(`(function(){
      var now = Date.now();
      var g = XZ.giftsOf('c0');
      g.length = 0;
      g.push({ id: 'g1', side: 'out', name: '最近礼物一', emoji: '🎁', wish: '', price: 0, t: now, replies: [] });
      g.push({ id: 'g2', side: 'out', name: '最近礼物二', emoji: '🎁', wish: '', price: 0, t: now - 3600000, replies: [] });
      g.push({ id: 'g3', side: 'out', name: '十天前礼物', emoji: '🎁', wish: '', price: 0, t: now - 10 * 86400000, replies: [] });
      g.push({ id: 'g4', side: 'out', name: '四十五天前礼物', emoji: '🎁', wish: '', price: 0, t: now - 45 * 86400000, replies: [] });
      var dl = XZ.data.dailylife.c0 = XZ.data.dailylife.c0 || { cur: {}, log: [], mine: [] };
      dl.log = dl.log || [];
      dl.log.push({ t: now, whole: '缺图日程', place: '', action: '', msg: '', img: 'idb:no-such-thumb' });
      XZ.touch();
      return true;
    })()`);
    await sleep(200);
    await ev(`XZ.openProfile('c0')`);
    for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('.pfpage')`)) break; await sleep(150); }
    await sleep(350);
    let thumbMiss = null;
    for (let i = 0; i < 30; i++) {
      thumbMiss = await ev(`(function(){
        var box = document.querySelector('#dlHist .dl-item .dl-thumb .img-missing');
        if (!box) return null;
        var r = box.getBoundingClientRect();
        return { tx: box.textContent, w: Math.round(r.width), h: Math.round(r.height) };
      })()`);
      if (thumbMiss) break;
      await sleep(150);
    }
    ok('主页日程配图缺失：缩略图格落「图不见了」占位且仍 104×104，不留空白框',
      thumbMiss && thumbMiss.tx.indexOf('图不见了') >= 0 &&
      thumbMiss.w >= 96 && thumbMiss.w <= 110 && thumbMiss.h >= 96 && thumbMiss.h <= 110,
      JSON.stringify(thumbMiss));
    await ev(`document.querySelector('.pf-tab[data-k="gift"]').click()`);
    await sleep(350);
    const layout = await ev(`(function(){
      var grid = document.querySelector('#gbGrid');
      if (!grid) return { err: 'noGrid' };
      var gr = grid.getBoundingClientRect();
      var kids = [].slice.call(grid.children);
      var folds = kids.filter(function (e) { return e.classList.contains('dl-fold'); });
      var secs = kids.filter(function (e) { return e.classList.contains('dl-foldsec'); });
      function full(e) {
        var r = e.getBoundingClientRect();
        return r.width >= grid.clientWidth - 2 && r.left >= gr.left - 1 && r.right <= gr.right + 1;
      }
      function secFit(e) {
        var r = e.getBoundingClientRect();
        return r.width >= grid.clientWidth - 20 && r.left >= gr.left - 1 && r.right <= gr.right + 1;
      }
      var near = folds.filter(function (f) { return f.getAttribute('data-fold') === 'near7'; })[0];
      var nbd = near ? near.querySelector('.dl-foldbd') : null;
      var cards = near ? [].slice.call(near.querySelectorAll('.gb-card')) : [];
      var cr = cards.map(function (c) { var r = c.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width) }; });
      return {
        foldN: folds.length, secN: secs.length,
        foldsFull: folds.length >= 3 && folds.every(full),
        secsFull: secs.length >= 2 && secs.every(secFit),
        nearOpen: !!near && near.classList.contains('is-open') && !!nbd && !nbd.hidden,
        bdDisplay: nbd ? getComputedStyle(nbd).display : '',
        bdCols: nbd ? getComputedStyle(nbd).gridTemplateColumns : '',
        cardsN: cards.length,
        twoCol: cards.length >= 2 && Math.abs(cr[0].t - cr[1].t) <= 2 && Math.abs(cr[0].l - cr[1].l) > 40,
        cardHalf: cards.length > 0 && cards.every(function (c) {
          var r = c.getBoundingClientRect();
          return r.width < grid.clientWidth * 0.6 && r.left >= gr.left - 1 && r.right <= gr.right + 1;
        }),
        cr: cr,
        gridW: Math.round(grid.clientWidth), cardsBox: cards.length,
        secTxt: secs.map(function (s) { return s.textContent; }),
        foldTxt: folds.map(function (f) { return f.querySelector('.dl-foldhd').textContent; }),
        over: document.documentElement.scrollWidth - window.innerWidth
      };
    })()`);
    ok('礼物柜全部档：.dl-fold/.dl-foldsec 都横跨整行（右半屏不再空着、按周不跑右栏）',
      layout && layout.foldN >= 3 && layout.secN >= 2 &&
      layout.foldsFull && layout.secsFull &&
      layout.secTxt.indexOf('按周') >= 0 && layout.secTxt.indexOf('按月') >= 0 &&
      layout.foldTxt.some(function (t) { return t.indexOf('近 7 天') >= 0 && t.indexOf('共 2 条') >= 0; }),
      JSON.stringify(layout));
    ok('近 7 天组内礼物卡仍按两列排（两张同顶线、左右并排、各占半宽），页面无横溢',
      layout && layout.bdDisplay === 'grid' && /px/.test(layout.bdCols || '') &&
      layout.cardsN === 2 && layout.twoCol && layout.cardHalf && layout.over <= 1,
      JSON.stringify({ bdDisplay: layout && layout.bdDisplay, bdCols: layout && layout.bdCols, cr: layout && layout.cr, over: layout && layout.over }));

    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: false });
    await sleep(300);
    const fit320 = await ev(`(function(){
      var grid = document.querySelector('#gbGrid');
      var gr = grid.getBoundingClientRect();
      var folds = [].slice.call(grid.children).filter(function (e) { return e.classList.contains('dl-fold'); });
      var full = folds.length >= 3 && folds.every(function (e) {
        var r = e.getBoundingClientRect();
        return r.width >= grid.clientWidth - 2 && r.right <= gr.right + 1;
      });
      return { over: document.documentElement.scrollWidth - window.innerWidth, full: full };
    })()`);
    ok('320 宽：礼物柜折叠分组仍铺满整行、整页不横溢',
      fit320 && fit320.full && fit320.over <= 1, JSON.stringify(fit320));

    console.log('\n=== 4. 自添图容器封口：商城大格 / 礼物柜行 / 礼盒卡行 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await ev(`(function(){
      XZ.data.myShopGoods = [{ id: 'g_custom_audit', name: '审计商品', emoji: '🎁', fen: 100,
        cat: XZ.GIFT_CATS[0], wish: '测试', imgRef: 'idb:dl-card-img' }];
      XZ.data.giftStock = { g_custom_audit: 2 };
      XZ.touch();
      XZ.go('shop');
      return true;
    })()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.view.shop-page #giftPanel .gift-item')`)) break;
      await sleep(150);
    }
    let shopImg = null;
    for (let i = 0; i < 40; i++) {
      shopImg = await ev(`(function(){
        var img = document.querySelector('.view.shop-page .gi-media .gi-userimg');
        if (!img) return null;
        var host = img.closest('.gi-media');
        if (!img.getAttribute('src')) return { ready: false };
        var r = img.getBoundingClientRect(), hr = host.getBoundingClientRect();
        return { ready: img.naturalWidth > 0, w: Math.round(r.width), h: Math.round(r.height),
          hw: Math.round(hr.width), hh: Math.round(hr.height), has: host.classList.contains('has-img'),
          over: document.documentElement.scrollWidth - window.innerWidth };
      })()`);
      if (shopImg && shopImg.ready && shopImg.has) break;
      await sleep(150);
    }
    ok('商城大格自添图：收进 .gi-media 76% 内（不按原图撑破商品格），has-img 生效、页面不横溢',
      shopImg && shopImg.ready && shopImg.has && shopImg.w > 20 && shopImg.h > 20 &&
      shopImg.w <= shopImg.hw * 0.82 && shopImg.h <= shopImg.hh * 0.82 && shopImg.over <= 1,
      JSON.stringify(shopImg));

    await ev(`(function(){ var b = document.querySelector('#giftPanel [data-act="gf-stock"]'); if (b) b.click(); return !!b; })()`);
    let stockImg = null;
    for (let i = 0; i < 40; i++) {
      stockImg = await ev(`(function(){
        var img = document.querySelector('.gf-stock .gs-emoji .gs-userimg');
        if (!img) return null;
        var host = img.closest('.gs-emoji');
        if (!img.getAttribute('src')) return { ready: false };
        var r = img.getBoundingClientRect(), row = host.closest('.gf-stockrow').getBoundingClientRect();
        return { ready: img.naturalWidth > 0, w: Math.round(r.width), h: Math.round(r.height),
          has: host.classList.contains('has-img'), rowR: Math.round(row.right),
          vw: window.innerWidth, over: document.documentElement.scrollWidth - window.innerWidth };
      })()`);
      if (stockImg && stockImg.ready && stockImg.has) break;
      await sleep(150);
    }
    ok('礼物柜行自添图：收进 20px 小格（cover），行不溢出',
      stockImg && stockImg.ready && stockImg.has && stockImg.w > 8 && stockImg.w <= 22 &&
      stockImg.h > 8 && stockImg.h <= 22 && stockImg.rowR <= stockImg.vw + 1 && stockImg.over <= 1,
      JSON.stringify(stockImg));

    await ev(`(function(){
      XZ.push('ta', '礼盒测试', { kind: 'giftbox', giftbox: {
        status: 'pending', fen: 100, wish: '测试', ts: Date.now(), reps: [],
        items: [{ lid: 'la1', id: 'g_custom_audit', cat: XZ.GIFT_CATS[0], name: '审计商品',
          emoji: '🎁', fen: 100, qty: 1, imgRef: 'idb:dl-card-img' }]
      } }, 'c0');
      XZ.go('home');
      XZ.touch();
      return true;
    })()`);
    let boxImg = null;
    for (let i = 0; i < 40; i++) {
      boxImg = await ev(`(function(){
        var img = document.querySelector('.giftbox-card .gbl-emoji .gbl-userimg');
        if (!img) return null;
        var host = img.closest('.gbl-emoji');
        if (!img.getAttribute('src')) return { ready: false };
        var r = img.getBoundingClientRect(), row = host.closest('.giftbox-line').getBoundingClientRect();
        return { ready: img.naturalWidth > 0, w: Math.round(r.width), h: Math.round(r.height),
          has: host.classList.contains('has-img'), rowR: Math.round(row.right),
          vw: window.innerWidth, over: document.documentElement.scrollWidth - window.innerWidth };
      })()`);
      if (boxImg && boxImg.ready && boxImg.has) break;
      await sleep(150);
    }
    ok('礼盒卡行自添图：收进 16px 小格（cover），礼盒卡行不撑破',
      boxImg && boxImg.ready && boxImg.has && boxImg.w > 6 && boxImg.w <= 18 &&
      boxImg.h > 6 && boxImg.h <= 18 && boxImg.rowR <= boxImg.vw + 1 && boxImg.over <= 1,
      JSON.stringify(boxImg));

    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
