/* ===========================================================
   _smoke_divine.cjs — 占卜页：牌的大小、洗牌、自己挑牌（2026-11-20）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_divine.cjs（CDP，需 Chrome）

   用户两张口径：「抽出来的牌面太大一个了，与页面都不符，明明大小是图二这样」＋
   「没有抽牌的动画，可以用户自己选择抽牌」。量这些：

   0. 牌背与牌面同宽（同一枚 --dv-card-w），牌面不再拖一块 139 高的说明纸壳
      （反向对照：老口径是 art 160×267 ＋ 说明纸 = 406 高，牌宽占屏 40%+）。
   1. 点一下 → 先洗牌（.dv-back.busy，屏上还没有牌面）→ 再摊五张暗牌。
   2. 铺开 12 张暗牌（4 列 × 3 行）都扣着（没有 .on、没有 img.src），不是直接丢一张翻开的过来。
   3. 自己挑：点第 3 张 → 只有那张翻（.on），计数文案跟着减。
   4. 翻完 1 张 → 落结果页（.dv-face），写进 s.divine.cards，牌册记一条。
   4b. 牌面图不再随包：默认无图走 .noart 纸卡／翻面牌名；自己导入后从 IndexedDB 取回。
   5. 反向对照：洗牌期间再点一次不多抽一手（busy 挡住）。
   6. 反向对照：挑到一半换牌副 → 这一手作废，回牌背。
   7. TA 抽：他自己一张一张翻，翻完这一手当场落进聊天（kind:'divine'，from:'ta'）。
   8. 抽 3 张：点三张不同的 → 结果 .dv-hand 三张、.dv-read 三行、牌不重复。
   9. 想问的事（2026-11-22）：抽牌前写的问题 → 牌桌、结果页、s.divine.q、历史、聊天卡都带着。
   10. 牌面册（2026-11-22）：自己导入牌面图——牌库不再 ship 图；逐张换/删、按文件名
       与按牌序批量导入都落 dvimg:<deck>:<i>；无图是常态（纸卡/牌名兜底），有图能取回。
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
const PROFILE = path.join(os.tmpdir(), 'xz-divine-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = Number(process.env.VW || 393), VH = Number(process.env.VH || 800);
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
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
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
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: Number(process.env.DPR || 2), mobile: true });

    const shot = async (name) => {
      if (!SHOT) return;
      /* 操作回执 toast 会盖在牌面册格子上，纯为出图先摘掉（不碰功能）。 */
      await ev(`(function(){var a=document.querySelectorAll('.toast-stack'); for(var i=0;i<a.length;i++) a[i].parentNode.removeChild(a[i]); return a.length;})()`);
      await sleep(60);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      await ev(`localStorage.clear()`);
      const tok2 = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok2 + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      /* 冷启动一律落回聊天页（app.js boot 的 replaceState），进占卜页得自己跳 */
      await ev(`(function(){ location.hash = '#/divine'; return 1; })()`);
      for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('#dvBox') && (!!document.querySelector('.dv-back') || !!document.querySelector('.dv-face'))`)) break; await sleep(150); }
      /* 开屏（#boot）盖满整屏 */
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
      /* 关掉首次进入那张公告卡：它在 boot 退场后 700ms 才由 cleanupTimer 创建，
         所以先等够它出现，再直接摘掉 DOM（点 × 也行，但摘节点最干净）。纯为出图，不碰功能。 */
      await sleep(900);
      await ev(`(function(){var a=document.querySelectorAll('.hello'); for(var i=0;i<a.length;i++) a[i].parentNode.removeChild(a[i]); return a.length;})()`);
      await sleep(150);
    };

    const rect = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {w:+r.width.toFixed(1),h:+r.height.toFixed(1),top:+r.top.toFixed(1),left:+r.left.toFixed(1)};})()`);
    const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const slots = () => ev(`(function(){
      return Array.prototype.map.call(document.querySelectorAll('.dv-slot'), function (e) {
        return { on: e.classList.contains('on'), src: (e.querySelector('.dv-pk .f img') || {}).getAttribute ? (e.querySelector('.dv-pk .f img').getAttribute('src') || '') : '' };
      });
    })()`);
    const clickSel = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(e) e.click(); return !!e;})()`);
    const divine = () => ev(`(function(){ var d = XZ.data.xinxun.divine; return d ? { by: d.by, n: (d.cards||[d.card]).filter(Boolean).length, names: (d.cards||[d.card]).filter(Boolean).map(function(c){return c.name;}) } : null; })()`);
    const chatDivine = () => ev(`(function(){
      var c = XZ.data.chats[XZ.contactId()]; var m = (c && c.msgs) || []; var out = [];
      for (var i = 0; i < m.length; i++) if (m[i].kind === 'divine') out.push({ from: m[i].from, n: (m[i].divine || []).length });
      return out;
    })()`);

    await nav();

    console.log('\n[0] 顶栏那枚按钮＋牌的大小');
    /* 2026-11-21 用户口径：「右上角的牌册应该修改为历史记录」——按钮文案与面板抬头都得改，
       且四个字比原来两个字宽，别跟中间的页名挤在一起。 */
    const bar = await ev(`(function(){
      var t=document.querySelector('.tb-title'), a=document.querySelector('.tb-txt[data-act="album"]');
      if(!t||!a) return null;
      var rt=t.getBoundingClientRect(), ra=a.getBoundingClientRect();
      return { txt:a.textContent.trim(), gap:Math.round(ra.left-rt.right), w:Math.round(ra.width) };
    })()`);
    ok('右上那枚按钮写的是「历史记录」', !!bar && bar.txt === '历史记录', bar && bar.txt);
    ok('它跟中间的页名不挤（间隙 ≥8px）', !!bar && bar.gap >= 8, bar && ('gap=' + bar.gap + ' w=' + bar.w));
    await clickSel('[data-act="album"]');
    await sleep(300);
    const sheetTitle = await ev(`(document.querySelector('.sheet-hd b')||{}).textContent || ''`);
    ok('点开的面板抬头也是「历史记录」', /历史记录/.test(sheetTitle), sheetTitle);
    ok('还没有记录时给一句空态（「还没有抽过牌」）',
      await ev(`/还没有抽过牌/.test((document.querySelector('.sheet')||document.body).textContent||'')`));
    await ev(`XZ.closeSheet ? XZ.closeSheet() : 1`);
    await sleep(250);

    console.log('\n[0b] 牌背与牌面同一块矩形');
    const back = await rect('.dv-back');
    ok('空态是一张牌背', !!back && back.w > 60 && back.h > 60, JSON.stringify(back));
    /* 令牌 clamp(112,30vw,136)；矮屏（≤720）另有一档 clamp(104,28vw,124)，320×640 落到 104 */
    ok('牌背宽度＝令牌量级（30vw 上下，不是半屏大牌）', back.w >= 100 && back.w <= 136, 'w=' + back.w + ' vw=' + VW);
    ok('牌背是竖牌（高/宽 ≈ 1.6）', Math.abs(back.h / back.w - 1.6) < 0.06, 'ratio=' + (back.h / back.w).toFixed(2));

    console.log('\n[1] 点一下先洗牌，不是当场丢一张牌过来');
    await clickSel('#dvDraw');
    await sleep(200);
    ok('洗牌段：牌背在摇（.dv-back.busy）', await has('.dv-back.busy'));
    ok('洗牌段：还没有牌面、也还没有暗牌', !(await has('.dv-face')) && !(await has('.dv-slot')));
    /* 反向对照：洗牌期间再点一次，不许排第二手（截图放最后，别把几百毫秒算进窗口） */
    await ev(`(function(){ var b=document.querySelector('.dv-back'); if(b) b.click(); return 1; })()`);
    await sleep(120);
    ok('洗牌期间再点不排第二手（busy 挡住）', !(await has('.dv-pile')));
    await shot('dv-smoke-wash.png');

    console.log('\n[2] 洗开之后铺开一张 4×3 的牌阵');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    const sl0 = await slots();
    ok('铺开 12 张（4 列 × 3 行）', sl0.length === 12, 'n=' + sl0.length);
    ok('12 张都扣着（没有一张已经翻开）', sl0.every(s => !s.on && !s.src));
    ok('挑牌段有提示行（还差几张）', await has('.dv-pick-n'));
    /* 牌阵是 grid 平铺，真实占位（包围盒）不许出页。
       发牌逐张淡入，落定后再量。 */
    await sleep(900);   /* 12 张逐张淡入，最后一张延迟 ~374ms ＋ 420ms 动画 */
    const spanBox = await ev(`(function(){
      var a = document.querySelectorAll('.dv-slot'), L = 1e9, R = -1e9, B = -1e9;
      for (var i = 0; i < a.length; i++) { var r = a[i].getBoundingClientRect(); L = Math.min(L, r.left); R = Math.max(R, r.right); B = Math.max(B, r.bottom); }
      return { l: Math.round(L), r: Math.round(R), b: Math.round(B) };
    })()`);
    ok('牌阵不出页（最左 ≥0、最右 ≤ 页宽）', spanBox.l >= 0 && spanBox.r <= VW, JSON.stringify(spanBox) + ' vw=' + VW);
    ok('牌阵排成 3 行（行数由 top 分组数看出）', await ev(`(function(){
      var a = document.querySelectorAll('.dv-slot'), tops = {};
      for (var i = 0; i < a.length; i++) tops[Math.round(a[i].getBoundingClientRect().top)] = 1;
      return Object.keys(tops).length === 3;
    })()`));
    await shot('dv-smoke-spread.png');

    console.log('\n[3] 自己挑：点第 3 张，只翻那一张');
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[2].click(); return 1; })()`);
    await sleep(120);
    const sl1 = await slots();
    ok('第 3 张开始翻（.on）', sl1[2].on);
    ok('只翻这一张（其余仍扣着）', sl1.filter(s => s.on).length === 1);
    /* 默认无图（图不再随包）：翻开的那一面写牌名兜底，不再塞 assets/divine 路径。 */
    ok('翻开的槽位没图也写牌名兜底（.dv-fname）', await ev(`(function(){var f=document.querySelector('.dv-slot.on .dv-pk .f');return !!(f && f.querySelector('.dv-fname') && f.querySelector('.dv-fname').textContent.length>0);})()`));
    ok('翻开的槽位没有随包图路径', !sl1[2].src || sl1[2].src.indexOf('assets/divine/') < 0, sl1[2].src);
    ok('翻牌过渡是真 3D 旋转', await ev(`(function(){var p=document.querySelector('.dv-slot.on .dv-pk'); if(!p) return false; var s=getComputedStyle(p); return /matrix3d/.test(s.transform) || s.transformStyle==='preserve-3d';})()`));
    /* 反向对照：再点一次已经翻开的那张＝什么都不做（别掉进「自动挑一张扣着的」那条分支） */
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[2].click(); return 1; })()`);
    await sleep(120);
    ok('再点已翻开的那张不再多翻一张', (await slots()).filter(s => s.on).length === 1);
    await sleep(500);
    await shot('dv-smoke-flip.png');

    console.log('\n[4] 翻完落结果页，无图走纸卡兜底');
    for (let i = 0; i < 40 && !(await has('.dv-face')); i++) await sleep(100);
    await sleep(450);   /* 牌面入场那一下是 rotateY：转着量宽度会小一两像素 */
    ok('结果页出来了（.dv-face）', await has('.dv-face'));
    /* 图不再随包：默认这一手没导入图 → .dv-face.noart 纸卡，牌名牌意落在上面。 */
    ok('默认无图走纸卡兜底（.dv-face.noart）', await has('.dv-face.noart'));
    ok('纸卡上有牌名', await ev(`(function(){var h=document.querySelector('.dv-face.noart h3');return !!(h && h.textContent.length>0);})()`));
    const faceBox = await rect('.dv-face');
    ok('纸卡不过半屏宽', !!faceBox && faceBox.w < VW * 0.7 && faceBox.w > 100, JSON.stringify(faceBox));
    ok('纸卡高度合理（不成瘦长条）', !!faceBox && faceBox.h > 100 && faceBox.h < 500, 'h=' + (faceBox && faceBox.h));
    const d1 = await divine();
    ok('这一手记进了 s.divine（1 张）', !!d1 && d1.n === 1, JSON.stringify(d1));
    ok('抽的是「我」抽的', !!d1 && d1.by === 'me');
    ok('历史记录记了一条', await ev(`(XZ.data.xinxun.sessions||[]).length >= 1`));
    /* 面板打开时截一张：那摞记录（牌副 · 牌名——牌意 · 日期时刻）才是这一页该有的样子 */
    await clickSel('[data-act="album"]');
    await sleep(350);
    ok('记录里写着这一手的牌名', await ev(`(function(){
      var s=document.querySelector('.sheet'); if(!s) return false;
      return s.textContent.indexOf(${JSON.stringify('')} + XZ.data.xinxun.sessions[0].text.slice(0, 2)) >= 0;
    })()`));
    await shot('dv-smoke-history.png');
    await ev(`XZ.closeSheet ? XZ.closeSheet() : 1`);
    await sleep(200);
    await shot('dv-smoke-face.png');

    console.log('\n[5] 反向对照：挑到一半换牌副，这一手作废');
    await clickSel('[data-a="again"]');
    await sleep(150);
    await clickSel('#dvDraw');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[0].click(); return 1; })()`);
    await sleep(120);
    await clickSel('#dvDecks [data-d="lenormand"]');
    await sleep(250);
    ok('换牌副之后牌阵收掉、回到牌背', !(await has('.dv-slot')) && (await has('.dv-back')));

    console.log('\n[6] 让 TA 抽：他自己翻，翻完当场落进聊天');
    const before = (await chatDivine()).length;
    await clickSel('#dvWho [data-w="ta"]');
    await sleep(150);
    await clickSel('#dvDraw');
    for (let i = 0; i < 60 && !(await has('.dv-slot')); i++) await sleep(100);
    ok('TA 抽也走「摊开再翻」', await has('.dv-slot'));
    ok('TA 抽的那一摊不给手插（.dv-pile.auto）', await has('.dv-pile.auto'));
    for (let i = 0; i < 80 && !(await has('.dv-face')); i++) await sleep(100);
    const d2 = await divine();
    ok('TA 抽的结果页出来了', await has('.dv-face'));
    ok('记成 TA 抽的', !!d2 && d2.by === 'ta', JSON.stringify(d2));
    const after = await chatDivine();
    ok('聊天里多了一条 TA 的牌面卡', after.length === before + 1 && after[after.length - 1].from === 'ta', JSON.stringify(after));
    await shot('dv-smoke-ta.png');

    console.log('\n[7] 抽 3 张：点三张不同的，三张都进结果');
    await clickSel('#dvWho [data-w="me"]');
    await sleep(120);
    await clickSel('#dvCounts [data-c="3"]');
    await sleep(120);
    /* 回「再抽一手」把上一手撤掉（换 hash 不重挂页面，得走页面上那枚钮） */
    await clickSel('[data-a="again"]');
    for (let i = 0; i < 30 && !(await has('#dvDraw')); i++) await sleep(100);
    await clickSel('#dvDraw');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    const n0 = (await slots()).length;
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[0].click(); return 1; })()`);
    await sleep(150);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[3].click(); return 1; })()`);
    await sleep(150);
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[4].click(); return 1; })()`);
    for (let i = 0; i < 50 && !(await has('.dv-hand')); i++) await sleep(100);
    ok('抽三张也有 12 张暗牌可挑', n0 === 12, 'n=' + n0);
    ok('结果页三张并排（.dv-hand 三枚）', await ev(`document.querySelectorAll('.dv-hand .dv-mini').length === 3`));
    await sleep(300);   /* 无图兜底要等 dvArtUrl 异步回「没有」才落牌名 */
    const dbgMini = await ev(`(function(){
      var a=document.querySelectorAll('.dv-hand .dv-mini');
      return Array.prototype.map.call(a,function(m){return {cls:m.className, fn:(m.querySelector('.dv-fname')||{}).textContent||'', im:!!m.querySelector('img')};});
    })()`);
    ok('三张小牌无图也写牌名兜底（不留空纸）', await ev(`(function(){
      var a=document.querySelectorAll('.dv-hand .dv-mini.noart .dv-fname');
      return a.length===3 && Array.prototype.every.call(a,function(e){return (e.textContent||'').length>0;});
    })()`), JSON.stringify(dbgMini));
    ok('三张各一行牌意（.dv-read 三行）', await ev(`document.querySelectorAll('.dv-read li').length === 3`));
    const d3 = await divine();
    ok('三张牌不重复', !!d3 && d3.n === 3 && new Set(d3.names).size === 3, JSON.stringify(d3));
    const handRect = await rect('.dv-hand');
    ok('三张并排不超过页宽', handRect.w <= VW, 'w=' + handRect.w);
    await sleep(600);   /* 三张是逐个淡入的，落定再截 */
    await shot('dv-smoke-three.png');

    console.log('\n[8] 想问的事：问题跟着牌走完整条链');
    /* 避开「他／她／TA」——那三个字会被全站称呼口径 taPaint 换词，跟本功能无关 */
    const Q = '这次的工作面试顺利吗';
    await clickSel('#dvCounts [data-c="1"]');
    await sleep(120);
    await clickSel('[data-a="again"]');
    for (let i = 0; i < 30 && !(await has('#dvDraw')); i++) await sleep(100);
    ok('抽牌前有「想问的事」输入行', await has('#dvAsk'));
    /* 模拟真输入：设值后派 input 事件（应用读 askEl.value 并落 s.divQ） */
    await ev(`(function(){
      var a = document.querySelector('#dvAsk'); a.value = ${JSON.stringify(Q)};
      a.dispatchEvent(new Event('input', { bubbles: true })); return 1;
    })()`);
    await sleep(120);
    ok('问题草稿落进 s.divQ', await ev(`XZ.data.xinxun.divQ === ${JSON.stringify(Q)}`));
    ok('有字时清空钮出现', await ev(`!document.querySelector('#dvAskClr').hidden`));
    await clickSel('#dvDraw');
    for (let i = 0; i < 40 && !(await has('.dv-slot')); i++) await sleep(100);
    ok('牌桌上显示写下的问题', await ev(`(function(){var e=document.querySelector('.dv-pile').parentNode.querySelector('.dv-q');return !!e && e.textContent.indexOf(${JSON.stringify(Q)})>=0;})()`));
    await ev(`(function(){ document.querySelectorAll('.dv-slot')[5].click(); return 1; })()`);
    for (let i = 0; i < 50 && !(await has('.dv-face')); i++) await sleep(100);
    ok('结果页显示问题', await ev(`(function(){var e=document.querySelector('.dv-q');return !!e && e.textContent.indexOf(${JSON.stringify(Q)})>=0;})()`));
    const dq = await ev(`(function(){var d=XZ.data.xinxun.divine;return d?(d.q||''):null;})()`);
    ok('问题存进 s.divine.q', dq === Q, 'q=' + dq);
    ok('历史记录那条带着问题', await ev(`(function(){var s=XZ.data.xinxun.sessions;return !!(s&&s[0]&&s[0].q===${JSON.stringify(Q)});})()`));
    /* 手动「记进聊天」：聊天消息文本与 divine.q 都带问题 */
    await clickSel('[data-a="keep"]');
    await sleep(250);
    ok('聊天卡的 divine.q 带着问题', await ev(`(function(){
      var m=XZ.data.chats[XZ.contactId()].msgs; for(var i=m.length-1;i>=0;i--) if(m[i].kind==='divine') return m[i].q===${JSON.stringify(Q)}; return false;
    })()`));
    ok('聊天消息文本里写了问题', await ev(`(function(){
      var m=XZ.data.chats[XZ.contactId()].msgs; for(var i=m.length-1;i>=0;i--) if(m[i].kind==='divine') return (m[i].text||'').indexOf(${JSON.stringify(Q)})>=0; return false;
    })()`));
    await sleep(300);
    await shot('dv-smoke-question.png');
    /* 清空钮：点一下问题清空、草稿也清 */
    await clickSel('[data-a="again"]');
    for (let i = 0; i < 30 && !(await has('#dvDraw')); i++) await sleep(100);
    await clickSel('#dvAskClr');
    await sleep(120);
    ok('清空钮把问题和草稿都清掉', await ev(`(function(){return document.querySelector('#dvAsk').value==='' && !XZ.data.xinxun.divQ;})()`));

    console.log('\n[10] 牌面册：图不再随包，自己导入');

    /* 牌面册按 s.divDeck 决定当前牌副；前面 [5] 切过牌副，这里固定回塔罗，
       否则册子列的是雷诺曼 40 张，下面按塔罗 78 断言就会假红。 */
    await ev(`(function(){ XZ.data.xinxun.divDeck='tarot'; XZ.save(); return 1; })()`);
    await sleep(150);

    /* 11a. 牌库里已经没有 assets/divine 路径；一律按 deck+i 换钥匙。 */
    ok('牌库不再 ship 图片路径', await ev(`(function(){
      var all=(XZ.DIVINE.tarot||[]).concat(XZ.DIVINE.lenormand||[]);
      return all.length===118 && all.every(function(c){ return !c.art && !!c.deck && !!c.i; });
    })()`));
    ok('有 dvimg 存储豁免（不被当孤儿清掉）', await ev(`XZ.idbPinned ? XZ.idbPinned('dvimg:tarot:t00') : false`));
    ok('dvArtKey 按 deck+i 拼钥匙', await ev(`XZ.dvArtKey({deck:'tarot',i:'t00'})==='dvimg:tarot:t00' && XZ.dvArtKey({deck:'lenormand',i:'l1'})==='dvimg:lenormand:l1'`));

    /* 11b. 顶栏「牌面」入口 → 册子面板：列出当前牌副所有牌。 */
    ok('顶栏有「牌面」入口', await has('[data-act="arts"]'));
    await clickSel('[data-act="arts"]');
    await sleep(400);
    ok('牌面册面板打开', /牌面册/.test(await ev(`(document.querySelector('.sheet-hd b')||{}).textContent||''`)));
    ok('册子列出当前牌副全部牌（塔罗 78）', await ev(`document.querySelectorAll('.dv-art-grid .dv-art-cell').length===78`));
    ok('每张有一枚换图格与删除钮', await ev(`document.querySelectorAll('.dv-art-cell .dv-art-face').length===78 && document.querySelectorAll('.dv-art-cell .dv-art-del').length===78`));
    ok('批量三钮齐全（按文件名/按牌序/清空）', await ev(`(function(){
      var a=Array.prototype.map.call(document.querySelectorAll('.dv-art-ops [data-batch]'),function(b){return b.dataset.batch;});
      return a.indexOf('name')>=0 && a.indexOf('order')>=0 && a.indexOf('clear')>=0;
    })()`));
    ok('默认无图：格子里没有 img，只有星号占位', await ev(`document.querySelectorAll('.dv-art-face img').length===0`));
    await shot('dv-smoke-artbook-empty.png');

    /* 11c. 切到雷诺曼 → 40 张。 */
    await clickSel('.dv-art-seg [data-v="lenormand"]');
    await sleep(200);
    ok('切牌副后列出雷诺曼 40 张', await ev(`document.querySelectorAll('.dv-art-grid .dv-art-cell').length===40`));
    await clickSel('.dv-art-seg [data-v="tarot"]');
    await sleep(200);

    /* 11d. 模拟导入一张：直接写 dvimg: 钥匙（file input 交互无法在 CDP 直接塞文件，
           但渲染取回链路与真实导入完全一致——都从这把钥匙读）。 */
    const ART = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="200"><rect width="120" height="200" fill="#7ab"/></svg>');
    /* 真实导入走 putOne → dvArtForget 会清内存缓存；这里直写 IDB 也要照做，
       否则 dvArtUrl 仍拿着「无图」的旧缓存，缩略图与结果页都取不到新图。 */
    await ev(`(function(){ XZ.dvArtForget({deck:'tarot',i:'t00'}); return XZ.idbSet('dvimg:tarot:t00', ${JSON.stringify(ART)}); })()`);
    await sleep(150);
    /* 关掉再开册子，让缩略图重取一次 */
    await ev(`XZ.closeSheet ? XZ.closeSheet() : 1`);
    await sleep(200);
    await clickSel('[data-act="arts"]');
    await sleep(450);
    ok('导入的图在册子里显示出来（缩略图 img）', await ev(`(function(){
      var c=document.querySelector('.dv-art-cell[data-card="t00"]'); return !!(c && c.querySelector('.dv-art-face img'));
    })()`));
    ok('有图的格子才露出删除钮', await ev(`(function(){
      var c=document.querySelector('.dv-art-cell[data-card="t00"]'); return !!(c && !c.querySelector('.dv-art-del').hidden);
    })()`));
    ok('有图的格子没图的仍是星号', await ev(`(function(){
      var c=document.querySelector('.dv-art-cell[data-card="t01"]'); return !!(c && !c.querySelector('.dv-art-face img'));
    })()`));
    await shot('dv-smoke-artbook-filled.png');

    /* 11e. 导入后抽牌：结果页能取回图（.dv-art 有 src，不再是纸卡）。 */
    await ev(`XZ.closeSheet ? XZ.closeSheet() : 1`);
    await sleep(200);
    await clickSel('#dvCounts [data-c="1"]');
    await clickSel('[data-a="again"]');
    for (let i = 0; i < 30 && !(await has('#dvDraw')); i++) await sleep(100);
    /* 把牌副固定成塔罗，s.divine 清掉后重抽；t00 是否被抽中随机，所以这里直接
       验证渲染函数能把已导入的图塞进去：写一手已知的 t00 进 s.divine 再重画。 */
    await ev(`(function(){
      var c=XZ.DIVINE.tarot.filter(function(x){return x.i==='t00';})[0];
      XZ.data.xinxun.divine={deck:'tarot',card:c,cards:[c],by:'me',q:''};
      XZ.save(); document.dispatchEvent(new Event('xz:data')); return 1;
    })()`);
    await sleep(500);
    ok('导入图后结果页不再是纸卡', !(await has('.dv-face.noart')));
    ok('结果页牌面 img 取回了导入的图', await ev(`(function(){var im=document.querySelector('.dv-face .dv-art');return !!(im && (im.getAttribute('src')||'').indexOf('data:image')===0);})()`));
    await shot('dv-smoke-face-imported.png');

    /* 11f. 删图：清掉 dvimg 钥匙后，图内存缓存也失效，回到纸卡兜底。 */
    await ev(`(function(){ XZ.idbDel('dvimg:tarot:t00'); XZ.dvArtForget({deck:'tarot',i:'t00'}); return 1; })()`);
    await sleep(200);
    await clickSel('[data-a="again"]');
    for (let i = 0; i < 30 && !(await has('#dvDraw')); i++) await sleep(100);
    await ev(`(function(){
      var c=XZ.DIVINE.tarot.filter(function(x){return x.i==='t00';})[0];
      XZ.data.xinxun.divine={deck:'tarot',card:c,cards:[c],by:'me',q:''};
      XZ.save(); document.dispatchEvent(new Event('xz:data')); return 1;
    })()`);
    await sleep(500);
    ok('删图后结果页回到纸卡兜底', await has('.dv-face.noart'));

    ok('整轮没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass, ' + fail + ' fail');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
