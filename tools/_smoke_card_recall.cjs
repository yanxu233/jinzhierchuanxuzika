/* ===========================================================
   _smoke_card_recall.cjs — 撤字卡：TA 只撤气泡里的某几张（2026-11-20）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_card_recall.cjs（CDP，需 Chrome）

   用户口径（2026-11-19）：「还是没有 mochi 和言字卡一样的联系人可以撤回
   某几个字卡里的内容，而不是只能撤回一整条消息」。机制照言字卡
   cardRetracted / _rcCardSegs / msgLiveText 同口径：

   1. 拆卡口径：XZ.rcSegsOf 硬断（。！？；换行）＋ 软断（空格/逗号，两端都是字、
      前段≥2 字）；碎片并上一张；不足两张＝一张。
   2. 撤卡：XZ.revokeCards 只撤剩余里的 1~3 张，下标进 m.cardRetracted，
      m.text 一个字不动；单段/图片地址返回 0（调用方退回整条撤回）。
   3. 自动链：rcProb 掷中且这条是多卡文字气泡 → 气泡留在原地、余下的卡照拼、
      尾部一枚「撤回了 N 张字卡 ▾」；点开灰显逐张原文（.cr-peek），再点收起。
      单卡气泡与图/语音 → 整条撤回（kind:revoke，.msg.sys.revoke 那行）。
   4. 取词口径：引用/复制/导出走 XZ.liveTextOf，撤掉的卡不再借道出现；
      全撤光导出给「（字卡已撤回）」占位。
   5. msgKey 带 cardRetracted（重画不落后）；刷新后账还在（chats 本就在白名单）。

   全部带反向对照：rcProb=0 不撤；单卡不撤卡只整条撤；媒体整条撤；
   全撤光 revokeCards 返回 0；无 cardRetracted 的导出逐字不变。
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
const PROFILE = path.join(os.tmpdir(), 'xz-card-recall-' + Date.now());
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

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    const msgsOf = () => ev(`(XZ.data.chats[XZ.contactId()] || {}).msgs || []`);
    const taN = async () => (await msgsOf()).filter(m => m.from === 'ta').length;
    const lastTa = async () => { const a = (await msgsOf()).filter(m => m.from === 'ta'); return a[a.length - 1] || null; };
    const waitFor = async (fn, ms) => {
      const t0 = Date.now();
      let v = await fn();
      while (!v && Date.now() - t0 < ms) { await sleep(250); v = await fn(); }
      return v;
    };
    /* 找一个真能点的中心点（elementFromPoint 校验：按钮没被任何东西盖住） */
    const hitPoint = async (sel) => ev(`(function(){
      var el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      var r = el.getBoundingClientRect();
      var x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      var hit = document.elementFromPoint(x, y);
      return { x: x, y: y, ok: !!(hit && (hit === el || el.contains(hit))),
        r: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        hit: hit ? (hit.tagName + '.' + (typeof hit.className === 'string' ? hit.className : '')) : null };
    })()`);
    const clickAt = async (p) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    };

    /* 基线设置：关掉所有会岔开回话的掷签，只留 rcProb 这一枚变量。
       multiCard 开到 100%·2~3 张＝必出多卡气泡；取词钉成四张无分隔短卡。 */
    await ev(`(function(){
      var s = XZ.behaviorOf(XZ.contactId());
      s.pokeProb = 0; s.bubbles = 1;
      s.stickerProb = 0; s.imageProb = 0; s.voiceProb = 0; s.emojiProb = 0; s.kaomojiProb = 0;
      s.stkLikePct = 0; s.stkWantPct = 0;
      s.replyMin = 1; s.replyMax = 1.5;
      s.quoteProb = 0; s.rcProb = 0; s.rcRefix = 0;
      s.rnOn = true; s.rnProb = 0; s.rnTipOn = true; s.rnTipProb = 0;
      s.strayOn = true; s.strayProb = 0;
      s.tsOn = false;
      s.rpAuto = { pct: 0, daily: 0 };
      if (s.mail) s.mail.on = false;
      s.multiCard = { on: true, pct: 100, min: 2, max: 3, rand: false, syms: [' '] };
      if (!XZ._pickCard) XZ._pickCard = XZ.pick;
      XZ.pick = function(){ var a = ['甲卡','乙卡','丙卡','丁卡']; return a[(XZ._pk = ((XZ._pk || 0) + 1) % 4)]; };
      XZ.touch(); XZ.flush();
    })()`);
    await sleep(300);

    /* ============ [1] 拆卡 / 取活文 / 撤卡 单测（全带反向对照） ============ */
    console.log('\n[1] XZ.rcSegsOf / XZ.liveTextOf / XZ.revokeCards');
    const seg = await ev(`(function(){
      var S = XZ.rcSegsOf;
      return {
        hard: S('甲卡。乙卡。丙卡。'),          /* 句末硬断 */
        space: S('甲卡 乙卡 丙卡'),             /* 拼接口径的空格软断 */
        comma: S('今天降温了，多穿点'),          /* 卡内逗号两端都是字：言字卡同口径＝断 */
        single: S('嗯。'),
        empty: S(''),
        frag: S('甲卡 嗯 乙卡')                 /* ≤1 字碎片并进上一张 */
      };
    })()`);
    ok('硬断：三句＝三张', JSON.stringify(seg.hard) === JSON.stringify(['甲卡。', '乙卡。', '丙卡。']), JSON.stringify(seg.hard));
    ok('软断：空格隔开的三张', JSON.stringify(seg.space) === JSON.stringify(['甲卡', '乙卡', '丙卡']), JSON.stringify(seg.space));
    ok('逗号两端都是字＝两张（言字卡同一条尺）', seg.comma.length === 2, JSON.stringify(seg.comma));
    ok('单段：不足两张＝一张', seg.single.length === 1, JSON.stringify(seg.single));
    ok('空串＝空单子', seg.empty.length === 0, JSON.stringify(seg.empty));
    ok('碎片不单独成段（≤1 字的并进当前段，言字卡同口径）',
      seg.frag.length === 2 && seg.frag[0] === '甲卡', JSON.stringify(seg.frag));
    const unit = await ev(`(function(){
      var m = { text: '甲卡 乙卡 丙卡', cardRetracted: [1] };
      var live = XZ.liveTextOf(m);
      var raw = XZ.liveTextOf({ text: '甲卡 乙卡' });       /* 没撤过＝原文 */
      var allGone = XZ.liveTextOf({ text: '甲卡 乙卡', cardRetracted: [0, 1] });
      var p = { text: '甲卡 乙卡 丙卡 丁卡' };
      var n1 = XZ.revokeCards(p);
      var after1 = p.cardRetracted.slice();
      var n2 = XZ.revokeCards(p);
      var single = { text: '嗯呀' };
      var nS = XZ.revokeCards(single);
      var img = { text: 'data:image/png;base64,AAA' };
      var nImg = XZ.revokeCards(img);
      var gone = { text: '甲卡 乙卡', cardRetracted: [0, 1] };
      var nGone = XZ.revokeCards(gone);
      return { live: live, raw: raw, allGone: allGone,
        n1: n1, after1: after1, n2: n2, idx2: p.cardRetracted,
        nS: nS, nImg: nImg, nGone: nGone, textSame: p.text === '甲卡 乙卡 丙卡 丁卡' };
    })()`);
    ok('liveTextOf 剥掉撤过的那张', unit.live === '甲卡 丙卡', unit.live);
    ok('没撤过＝原文（反向）', unit.raw === '甲卡 乙卡', unit.raw);
    ok('全撤光＝空串（反向）', unit.allGone === '', JSON.stringify(unit.allGone));
    ok('revokeCards：多卡只撤 1~3 张', unit.n1 >= 1 && unit.n1 <= 3 && unit.after1.length === unit.n1, 'n=' + unit.n1 + ' gone=' + JSON.stringify(unit.after1));
    ok('revokeCards：m.text 一个字不动', unit.textSame);
    ok('revokeCards：再次只撤剩下的、下标不重叠', unit.n2 >= 0 && unit.n2 <= 3 &&
      unit.idx2.length === unit.after1.length + unit.n2 &&
      unit.idx2.every(function (v, i, a) { return a.indexOf(v) === i; }), 'idx=' + JSON.stringify(unit.idx2));
    ok('revokeCards：单段＝0（反向，退回整条撤）', unit.nS === 0);
    ok('revokeCards：图片地址＝0（反向）', unit.nImg === 0);
    ok('revokeCards：全撤光＝0（反向，交给整条撤）', unit.nGone === 0);

    /* ============ [2] 自动链：多卡气泡只撤几张（rcProb=100 / rcRefix=0） ============ */
    console.log('\n[2] 自动撤回走撤卡分支：气泡留在原地，尾部折叠钮');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rcProb = 100; XZ.behaviorOf(XZ.contactId()).rcRefix = 0; XZ.save(); })()`);
    let before = await taN();
    let rvBefore = await ev(`document.querySelectorAll('.msg.sys.revoke').length`);
    await ev(`XZ.push('me', '多卡试试', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 8000);
    const origText = (await lastTa()).text;
    const recalled = await waitFor(async () => {
      const m = await lastTa();
      return m && Array.isArray(m.cardRetracted) && m.cardRetracted.length ? m : null;
    }, 12000);
    ok('rcProb=100：多卡气泡被撤掉几张（m.cardRetracted 1~3）',
      !!recalled && recalled.cardRetracted.length >= 1 && recalled.cardRetracted.length <= 3,
      recalled && JSON.stringify(recalled.cardRetracted));
    ok('气泡还在原地：仍是普通文字气泡（不是 kind:revoke）、m.text 一个字不动',
      !!recalled && recalled.kind !== 'revoke' && recalled.text === origText,
      recalled && ('kind=' + recalled.kind + ' text=' + recalled.text));
    const rvAfter = await ev(`document.querySelectorAll('.msg.sys.revoke').length`);
    ok('反向：没落「撤回了一条消息」那行（撤卡不整条撤）', rvAfter === rvBefore, rvBefore + '→' + rvAfter);
    const dom = await ev(`(function(){
      var m = null, a = (XZ.data.chats[XZ.contactId()]||{}).msgs || [];
      for (var i = a.length - 1; i >= 0; i--) if (a[i].from === 'ta' && a[i].cardRetracted && a[i].cardRetracted.length) { m = a[i]; break; }
      if (!m) return null;
      /* 按这一条的 mid 取行（列表里可能已有别的撤卡气泡，别拿第一个） */
      var row = document.querySelector('.msg[data-mid="' + m.id + '"]');
      var bub = row ? row.querySelector('.msg-bubble.has-card-recall') : null;
      var live = bub ? bub.querySelector('.cr-live') : null;
      var btn = bub ? bub.querySelector('[data-card-recall]') : null;
      var segs = XZ.rcSegsOf(m.text);
      var dead = segs.filter(function (s, i) { return m.cardRetracted.indexOf(i) >= 0; });
      return {
        has: !!bub,
        liveText: live ? live.textContent : null,
        liveWant: XZ.liveTextOf(m),
        btnText: btn ? btn.textContent : null,
        dead: dead
      };
    })()`);
    ok('屏上画了撤卡气泡（.msg-bubble.has-card-recall）', !!dom && dom.has);
    /* 全撤光时正文落「…」兜底（言字卡同款）；否则＝liveTextOf */
    ok('余下的卡照拼（正文＝liveTextOf；全撤光＝…）',
      !!dom && (dom.liveWant ? dom.liveText === dom.liveWant : dom.liveText === '…'),
      dom && JSON.stringify(dom.liveText) + ' want=' + JSON.stringify(dom.liveWant));
    ok('尾部那枚「撤回了 N 张字卡」', !!dom && /撤回了 \d+ 张字卡/.test(dom.btnText || ''), dom && dom.btnText);
    ok('正文里没有撤掉的那几张', !!dom && dom.dead.every(function (s) { return dom.liveWant.indexOf(s) < 0; }),
      dom && JSON.stringify(dom.dead));

    /* 点开折叠钮（真鼠标：elementFromPoint 先验没被盖住）——钉到这一条的行上 */
    const sel2 = '.msg[data-mid="' + (recalled ? recalled.id : '') + '"] [data-card-recall]';
    /* 公告卡/开屏节点在无头里不会自己退（真机点掉或动画退场）——真点前先撤掉，
       否则 .hello-ft 会盖住气泡底部的折叠钮（2026-12-04 审计）。 */
    await ev(`(function(){var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var b=document.getElementById('boot');if(b){b.classList.add('boot--out');if(b.parentNode)b.parentNode.removeChild(b);}return 1})()`);
    await sleep(180);
    const pt = await hitPoint(sel2);
    ok('折叠钮真能点到（没被盖住）', !!pt && pt.ok, pt && JSON.stringify(pt));
    if (pt && pt.ok) {
      await clickAt(pt);
      await sleep(250);
      const peek = await ev(`(function(){
        var p = document.querySelector('.msg.cr-peek');
        if (!p) return null;
        var rows = Array.prototype.slice.call(p.querySelectorAll('.cr-row')).map(function (r) { return r.textContent; });
        var btn = document.querySelector(${JSON.stringify(sel2)});
        return { rows: rows, expanded: btn ? btn.getAttribute('aria-expanded') : null };
      })()`);
      ok('点开：插入撤件清单 .cr-peek', !!peek, JSON.stringify(peek));
      ok('清单逐张「（已撤回）原文」、张数对得上',
        !!peek && peek.rows.length === (recalled ? recalled.cardRetracted.length : -1) &&
        peek.rows.every(function (t) { return t.indexOf('（已撤回）') === 0; }),
        peek && JSON.stringify(peek.rows));
      ok('按钮标了 aria-expanded=true', !!peek && peek.expanded === 'true', peek && peek.expanded);
      const pt2 = await hitPoint(sel2);
      if (!pt2) console.log('DBG', JSON.stringify(await ev(`(function(){return {n:document.querySelectorAll('[data-card-recall]').length, mids:[].map.call(document.querySelectorAll('.msg[data-mid]'),function(e){return e.getAttribute('data-mid');}).slice(-6), view:document.body.dataset.view, hash:location.hash, peek:document.querySelectorAll('.cr-peek').length};})()`)));
      if (pt2 && pt2.ok) {
        await clickAt(pt2);
        await sleep(250);
        const gone = await ev(`!document.querySelector('.msg.cr-peek')`);
        ok('再点收起：清单没了', gone === true);
      } else ok('再点收起：清单没了', false, '按钮找不到了 ' + JSON.stringify(pt2));
    } else {
      ok('点开：插入撤件清单 .cr-peek', false, '跳过了（按钮点不到）');
      ok('清单逐张「（已撤回）原文」、张数对得上', false, '跳过了');
      ok('按钮标了 aria-expanded=true', false, '跳过了');
      ok('再点收起：清单没了', false, '跳过了');
    }

    /* msgKey 带 cardRetracted：注一条定值气泡，改下标 → 屏上立刻跟着变
       （增量重画只认 renderedKeys 前缀；下标不进签名就会被吞掉）。
       注完这条顺手清掉，别留给后面的节。 */
    const mk = await ev(`(function(){
      var cid = XZ.contactId();
      var m = XZ.push('ta', '晨光卡 薄雾卡 晚风卡', null, cid);
      m.cardRetracted = [0];
      XZ.touch();
      return { id: m.id };
    })()`);
    await sleep(300);
    const mk1 = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid=${JSON.stringify(mk && mk.id)}]');
      var bub = row ? row.querySelector('.msg-bubble.has-card-recall') : null;
      var btn = bub ? bub.querySelector('[data-card-recall]') : null;
      return { live: bub ? (bub.querySelector('.cr-live')||{}).textContent : null,
               btn: btn ? btn.textContent : null,
               want: (function(){ var a=(XZ.data.chats[XZ.contactId()]||{}).msgs||[];
                 for (var i=a.length-1;i>=0;i--) if (a[i].id===${JSON.stringify(mk && mk.id)}) return XZ.liveTextOf(a[i]); return null; })() };
    })()`);
    ok('msgKey：写下标后当场重画（余下两张、按钮 1 张）',
      !!mk1 && mk1.live === '薄雾卡 晚风卡' && /撤回了 1 张字卡/.test(mk1.btn || '') && mk1.live === mk1.want,
      JSON.stringify(mk1));
    const mk2 = await ev(`(function(){
      var a = (XZ.data.chats[XZ.contactId()]||{}).msgs || [];
      for (var i = a.length - 1; i >= 0; i--) if (a[i].id === ${JSON.stringify(mk && mk.id)}) { a[i].cardRetracted = [0, 2]; XZ.touch(); return true; }
      return false;
    })()`);
    await sleep(300);
    const mk3 = await ev(`(function(){
      var row = document.querySelector('.msg[data-mid=${JSON.stringify(mk && mk.id)}]');
      var bub = row ? row.querySelector('.msg-bubble.has-card-recall') : null;
      var btn = bub ? bub.querySelector('[data-card-recall]') : null;
      return { live: bub ? (bub.querySelector('.cr-live')||{}).textContent : null, btn: btn ? btn.textContent : null };
    })()`);
    ok('msgKey：下标变了屏上跟着变（两张、正文只剩一张）',
      mk2 === true && !!mk3 && mk3.live === '薄雾卡' && /撤回了 2 张字卡/.test(mk3.btn || ''),
      JSON.stringify(mk3));

    /* ============ [3] 反向：rcProb=0 谁也别撤 ============ */
    console.log('\n[3] 反向对照：rcProb=0 不撤卡');
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).rcProb = 0; XZ.behaviorOf(XZ.contactId()).rcRefix = 0; XZ.save(); })()`);
    before = await taN();
    await ev(`XZ.push('me', '不撤的对照', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 8000);
    await sleep(4500);                     /* 撤回窗口 1.5~3.5s 走完 */
    const lastC = await lastTa();
    ok('rcProb=0：最后这条没被撤卡', !!lastC && !Array.isArray(lastC.cardRetracted) && lastC.kind !== 'revoke',
      JSON.stringify(lastC).slice(0, 90));

    /* ============ [4] 单卡气泡 → 整条撤回（不撤卡） ============ */
    console.log('\n[4] 单卡气泡：退回整条撤回');
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).rcProb = 100; XZ.behaviorOf(XZ.contactId()).rcRefix = 0;
      XZ.behaviorOf(XZ.contactId()).multiCard = { on: false, pct: 100, min: 2, max: 3, rand: false, syms: [' '] };
      XZ.save();
    })()`);
    before = await taN();
    await ev(`XZ.push('me', '单卡试一条', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 8000);
    const rv1 = await waitFor(async () => {
      const m = await lastTa();
      return m && m.kind === 'revoke' ? m : null;
    }, 12000);
    ok('单卡：整条撤回（kind:revoke、没有 cardRetracted）',
      !!rv1 && !rv1.cardRetracted, rv1 && JSON.stringify(rv1.cardRetracted));
    const rvLine = await ev(`document.querySelectorAll('.msg.sys.revoke').length`);
    ok('单卡：屏上落了「撤回了一条消息」', rvLine >= 1, 'count=' + rvLine);

    /* ============ [4b] 单卡但自带句读 → 仍走撤卡（不是整条） ============
       拆卡尺只看「拆不拆得出两段」，不看是不是拼句——一张卡自己带逗号/句号
       也拆得出来（出厂卡几乎都带标点，所以绝大多数文字气泡都走撤卡）。
       真正整条撤的只有：无句读无空格的短卡、图/语音。 */
    console.log('\n[4b] 单卡自带句读：拆得出两段就只撤卡');
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).rcProb = 100; XZ.behaviorOf(XZ.contactId()).rcRefix = 0;
      if (!XZ._pickCard2) XZ._pickCard2 = XZ.pick;
      XZ.pick = function(){ return '今天降温了，记得多穿一点。'; };
      XZ.save();
    })()`);
    before = await taN();
    await ev(`XZ.push('me', '长卡试一条', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 8000);
    const pc1 = await waitFor(async () => {
      const m = await lastTa();
      return m && Array.isArray(m.cardRetracted) && m.cardRetracted.length ? m : null;
    }, 12000);
    ok('单卡自带句读：仍撤卡（气泡在原地、m.text 不动、撤 1~2 段、不是 revoke）',
      !!pc1 && pc1.kind !== 'revoke' && pc1.text === '今天降温了，记得多穿一点。' &&
      pc1.cardRetracted.length >= 1 && pc1.cardRetracted.length <= 2,
      pc1 && ('kind=' + pc1.kind + ' gone=' + JSON.stringify(pc1.cardRetracted)));
    const pcDom = await ev(`(function(){
      var a = (XZ.data.chats[XZ.contactId()]||{}).msgs || [];
      for (var i = a.length - 1; i >= 0; i--) if (a[i].from === 'ta' && a[i].cardRetracted && a[i].cardRetracted.length) {
        var row = document.querySelector('.msg[data-mid="' + a[i].id + '"]');
        var bub = row ? row.querySelector('.msg-bubble.has-card-recall') : null;
        var live = bub ? (bub.querySelector('.cr-live')||{}).textContent : null;
        return { has: !!bub, live: live, want: XZ.liveTextOf(a[i]) };
      }
      return null;
    })()`);
    ok('单卡自带句读：屏上仍是撤卡气泡（余下那句照拼）',
      !!pcDom && pcDom.has && (pcDom.want ? pcDom.live === pcDom.want : pcDom.live === '…'),
      pcDom && JSON.stringify(pcDom));
    await ev(`(function(){ if (XZ._pickCard2) { XZ.pick = XZ._pickCard2; delete XZ._pickCard2; } })()`);

    /* ============ [5] 媒体气泡 → 整条撤回（拆不了卡） ============ */
    console.log('\n[5] 媒体气泡：拆不了卡，整条撤回');
    await ev(`(function(){
      XZ.behaviorOf(XZ.contactId()).stickerProb = 100;
      var keep = XZ.data.groups;
      /* 表情包池空着时 bubbleMedia 会落空，那就临时注一张（idb: 钥匙口径由 mediaOf 验） */
      var has = false;
      (keep || []).forEach(function (g) { if (g.category === '表情包' && (g.cards || []).some(function (c) { return String(c).indexOf('idb:') === 0; })) has = true; });
      if (!has) {
        keep = keep || [];
        keep.push({ id: 'smoke-stk', name: '量具表情包', category: '表情包', scope: 'public', on: true, cards: ['idb:smoke-stk-key'] });
        XZ.data.groups = keep;
      }
      XZ.save();
    })()`);
    before = await taN();
    await ev(`XZ.push('me', '表情包试一条', null, XZ.contactId()); XZ.cxReply(false);`);
    await waitFor(async () => (await taN()) > before, 8000);
    const rv2 = await waitFor(async () => {
      const m = await lastTa();
      return m && m.kind === 'revoke' ? m : null;
    }, 12000);
    ok('媒体：整条撤回（kind:revoke）', !!rv2, JSON.stringify(rv2).slice(0, 80));
    await ev(`(function(){ XZ.behaviorOf(XZ.contactId()).stickerProb = 0; XZ.save(); })()`);

    /* ============ [6] 取词口径：导出/引用不给撤掉的原文 ============ */
    console.log('\n[6] 取词口径：exportText 只给剩下的卡');
    const exp = await ev(`(function(){
      var cid = XZ.contactId();
      XZ.data.chats[cid].msgs = [];
      var m = XZ.push('ta', '晨光卡 薄雾卡 晚风卡', null, cid);
      m.cardRetracted = [1];
      XZ.touch();
      var txt = XZ.chatExportText(cid);
      var live = XZ.liveTextOf(m);
      var q = XZ.chatMsgLine(cid, m);
      /* 全撤光的那条 */
      var m2 = { id: 'z1', from: 'ta', t: Date.now(), text: '晨光卡 薄雾卡', cardRetracted: [0, 1] };
      var line2 = XZ.chatMsgLine(cid, m2);
      /* 反向：没撤过的逐字不变 */
      var m3 = { id: 'z2', from: 'ta', t: Date.now(), text: '晨光卡 薄雾卡' };
      var line3 = XZ.chatMsgLine(cid, m3);
      return { txt: txt, live: live, q: q, line2: line2, line3: line3 };
    })()`);
    ok('导出：不含被撤的那张', exp.txt.indexOf('薄雾卡') < 0, JSON.stringify(exp.q).slice(0, 90));
    ok('导出：含剩下的两张', exp.txt.indexOf('晨光卡') >= 0 && exp.txt.indexOf('晚风卡') >= 0);
    ok('导出行＝剩下的卡（liveTextOf 同口径）', exp.q.indexOf(exp.live) >= 0 && exp.live === '晨光卡 晚风卡', JSON.stringify(exp.live));
    ok('全撤光：导出给「（字卡已撤回）」占位', exp.line2.indexOf('（字卡已撤回）') >= 0, exp.line2);
    ok('反向：没撤过的一条逐字不变', exp.line3.indexOf('晨光卡 薄雾卡') >= 0 && exp.line3.indexOf('撤回') < 0, exp.line3);

    /* ============ [7] 刷新持久：撤卡账跟着消息走 ============ */
    console.log('\n[7] 刷新后撤卡账还在（chats 本就在 load 白名单）');
    await ev(`XZ.flush()`);
    await nav();
    const persisted = await ev(`(function(){
      var a = (XZ.data.chats[XZ.contactId()]||{}).msgs || [];
      var m = null;
      for (var i = a.length - 1; i >= 0; i--) if (a[i].from === 'ta' && Array.isArray(a[i].cardRetracted) && a[i].cardRetracted.length) { m = a[i]; break; }
      var bub = document.querySelector('.msg-bubble.has-card-recall');
      return { gone: m ? m.cardRetracted : null, hasBub: !!bub,
        live: bub ? (bub.querySelector('.cr-live') || {}).textContent : null,
        want: m ? XZ.liveTextOf(m) : null };
    })()`);
    ok('刷新后 m.cardRetracted 还在', !!persisted && Array.isArray(persisted.gone) && persisted.gone.length > 0,
      JSON.stringify(persisted && persisted.gone));
    ok('刷新后屏上仍画撤卡气泡、正文对得上', !!persisted && persisted.hasBub && persisted.live === persisted.want,
      persisted && JSON.stringify({ live: persisted.live, want: persisted.want }));

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
})();
