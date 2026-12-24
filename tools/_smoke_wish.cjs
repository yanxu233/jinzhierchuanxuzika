/* ===========================================================
   _smoke_wish.cjs — 橱窗卡／心愿卡（2026-12-04）
   跑法：node tools/_smoke_wish.cjs（自起 8966 server，430×920）

   用户口径：「商场的商品、外卖的菜单，除了购买，还要可以发送到聊天里给联系人看，
   还要可以发送到聊天里申请让联系人给用户购买」；追问后定：
     · 只看概率，余额为负也照买（没有余额门槛）；
     · 外卖三档都要：单菜／整单／整店；
     · 反向也做：TA 可以发一张「想要这个」给我，我点「买给他 / 这次不买」。

   这一支守三件事：
   ① 卡只表达意图——分享与求购都不花钱，钱只在「应下」那一刻动，
      而且走的是现成的礼物卡 / takeoutAutoOrder 两条通道，不另立账本；
   ② 五个入口（商场详情／外卖购物车／外卖结算页／外卖店头／反向卡）；
   ③ 限额、过期、群里不出求购钮、摘要与转发认得这一格。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8966;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wish-' + Date.now());
process.on('exit', function () {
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
function strip(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ''); }

const CORE = strip(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8'));
const VIEW = strip(fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8'));
const GIFTP = strip(fs.readFileSync(path.join(ROOT, 'js/gift-panel.js'), 'utf8'));
const CSS = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n=== 源码 ===');
  ok('core 有 wishSend / wishOf', /XZ\.wishSend = function/.test(CORE) && /XZ\.wishOf = function/.test(CORE));
  ok('core 有应下两支（TA 应我 / 我应 TA）',
    /XZ\.wishAnswer = function/.test(CORE) && /XZ\.wishBuyTa = function/.test(CORE) &&
    /XZ\.wishDeclineTa = function/.test(CORE));
  ok('求购不设余额门槛（只掷概率）', /XZ\.WISH_ASK_PCT = 85/.test(CORE) && !/WISH_ASK_PCT[\s\S]{0,80}balance/.test(CORE));
  ok('限额一天三次＋一小时冷却', /XZ\.WISH_ASK_DAILY = 3/.test(CORE) && /XZ\.WISH_ASK_COOL = 60 \* 60 \* 1000/.test(CORE));
  ok('TA 也会只发一张橱窗（与求购分开计数）',
    /XZ\.wishTaShare = function/.test(CORE) && /rec\.sh >= 1/.test(CORE) &&
    /wishTaShare\(cid, 'shop'/.test(CORE) &&
    /wishTaShare\(who, 'takeout'\)/.test(CORE));
  ok('TA 发来的求购卡抬头写给自己那边（不写「想让 TA 给我买」）',
    /m\.from === 'ta' \? '想让你买这个'/.test(VIEW));
  ok('TA 主动开口挂在两支现成掷签里',
    /wishTaTry\(cid, 'shop'/.test(CORE) &&
    /wishTaTry\(who, 'takeout'\)/.test(CORE));
  ok('takeoutAutoOrder 支持 lines / to / by / pay',
    /opts\.lines && opts\.lines\.length/.test(CORE) && /var to = opts\.to === 'ta'/.test(CORE) &&
    /var by = opts\.by === 'me'/.test(CORE) && /opts\.pay === 'me' \? 'my' : 'ta'/.test(CORE));
  ok('清扫会补答（10 分钟）也会过期（24 小时）',
    /XZ\.WISH_LATE_MS = 10 \* 60 \* 1000/.test(CORE) && /w\.status = 'expired'/.test(CORE));
  ok('view 画 wish 卡（两档一张卡）', /m\.kind === 'wish' && m\.wish/.test(VIEW) && /wish-card/.test(VIEW));
  ok('两枚动作只在 TA 发来的求购卡上', /m\.from === 'ta' && wAsk && \(wStat === 'open' \|\| wStat === 'declined'\)/.test(VIEW));
  ok('回复轮只认这条卡触发的轮', /wTrig && wTrig\.ask && wTrig\.status === 'open'/.test(VIEW));
  ok('msgKey 认得 wish（状态改了会重画）', /m\.wish \? payloadSig\(m\.wish\)/.test(VIEW));
  ok('转发白名单带 wish', /'ask', 'divine', 'rp', 'gift', 'giftbox', 'wish', 'takeout'/.test(VIEW));
  ok('商场详情两枚入口（面板与整页共用一份）',
    /data-act="gf-show"/.test(GIFTP) && /data-act="gf-want"/.test(GIFTP));
  ok('外卖四枚入口（单菜 / 整单 / 求购 / 整店）',
    /data-wmshare=/.test(VIEW) && /data-act="wm-share-order"/.test(VIEW) &&
    /data-act="wm-ask-order"/.test(VIEW) && /data-act="wm-share-shop"/.test(VIEW));
  ok('商场那排钉在正文外（底栏上方，两档都钉）',
    (GIFTP.match(/wishRowHTML\(g, true\)/g) || []).length === 2 &&
    !/wishRowHTML\(g\)\s*\+/.test(GIFTP) && /\.shop-ask-row\.is-foot\{/.test(CSS));
  ok('外卖菜品详情对所有菜开放（无规格也开）',
    !/if \(!defs\.length\) return;/.test(VIEW) && /data-wmspecask/.test(VIEW) &&
    /wm-spec-wish/.test(CSS) && /function wmSheetWish/.test(VIEW));
  ok('每道菜都有入口（有规格写规格、没有写详情）',
    /\(defs\.length \? '规格' : '详情'\)/.test(VIEW));
  ok('群聊不摆求购钮（分享照旧）', /XZ\.isGroup\(\) \? '' :[\s\S]{0,200}gf-want/.test(GIFTP) &&
    /grp \? '' : '<button type="button" class="wm-share-btn" data-act="wm-ask-order"/.test(VIEW));
  ok('CSS v325 段在（卡面 / 动作 / 店招）',
    /v325 · 橱窗卡/.test(CSS) && /\.wish-card\{/.test(CSS) && /\.wish-acts\{/.test(CSS) &&
    /\.wish-stage-shop\{/.test(CSS));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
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
    const page = (list || []).find(t => t.type === 'page');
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    await send('Page.navigate', { url: BASE + '?_ms=' + Date.now() + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(600); break; }
      await sleep(150);
    }
    const dismiss = () => ev(`(function(){['.gate','.hello','#boot','.confirm','.ov'].forEach(function(s){
      document.querySelectorAll(s).forEach(function(n){ if(!n.classList.contains('cx')) n.remove(); }); }); return true;})()`);
    await dismiss();

    /* 先掐掉自动回复：这一支自己调 wishAnswer 做确定性验证。
       真回复链那条另在 [C] 段用原函数量一次。 */
    const setup = await ev(`(function(){
      XZ._cxReplyOrig = XZ.cxReply;
      XZ.cxReply = null;                    /* wishNudge 见没有就跳过 */
      XZ._nightOrig = XZ.nightOn;
      XZ.nightOn = function(){ return false; };
      var cid = XZ.contactId();
      return { cid: cid, wallet: XZ.rpWallet(cid).my, ta: XZ.rpWallet(cid).ta, msgs: XZ.chat(cid).msgs.length };
    })()`);
    const cid = setup.cid;
    const wallet = () => ev(`(function(){var w=XZ.rpWallet(${JSON.stringify(cid)});return {my:w.my,ta:w.ta};})()`);
    const lastWish = () => ev(`(function(){
      var ms=XZ.chat(${JSON.stringify(cid)}).msgs;
      for (var i=ms.length-1;i>=0;i--) if (ms[i].kind==='wish') return {m:ms[i], i:i};
      return null;
    })()`);
    const openShopDetail = async () => {
      await ev(`(function(){ if(location.hash!=='#/shop'){ location.hash='#/shop'; return 'nav'; } return 'same'; })()`);
      await sleep(700);
      await dismiss();
      await ev(`(function(){var b=document.querySelector('.shop-page .gift-item');if(b&&!document.querySelector('[data-act="gf-show"]'))b.click();return true;})()`);
      await sleep(500);
    };

    /* 打开外卖面板（不是切换）：分享之后面板可能还开着，再点 nav 会关掉。 */
    const openTakeout = async () => {
      await ev(`(function(){var p=document.querySelector('#takeoutPanel');
        if(!p||p.hidden){var b=document.querySelector('[data-navkey="takeout"]'); if(b) b.click();}
        return true;})()`);
      await sleep(650);
    };
    console.log('\n=== [A] 商场橱窗（P1） ===');
    await openShopDetail();
    ok('详情里有「给 TA 看看」', await ev(`!!document.querySelector('[data-act="gf-show"]')`));
    ok('详情里有「让 TA 买给我」', await ev(`!!document.querySelector('[data-act="gf-want"]')`));
    await ev(`(function(){
      var i=document.querySelector('#gfWish'); if(i){i.value='天冷了，看见这个';i.dispatchEvent(new Event('input',{bubbles:true}));}
      document.querySelector('[data-act="gf-show"]').click(); return true;})()`);
    await sleep(700);
    const A = await ev(`(function(){
      var ms=XZ.chat(${JSON.stringify(cid)}).msgs, m=ms[ms.length-1];
      var w=m&&m.wish||{};
      return {kind:m&&m.kind, ask:w.ask, note:w.note, items:(w.items||[]).length,
        wallet:XZ.rpWallet(${JSON.stringify(cid)}).my,
        card:!!document.querySelector('.wish-card'), stage:!!document.querySelector('.wish-stage'),
        acts:document.querySelectorAll('.wish-acts').length,
        name:(document.querySelector('.wish-name')||{}).textContent||'',
        src:(document.querySelector('.wish-src')||{}).textContent||''};
    })()`);
    ok('落了一条 wish 卡', A.kind === 'wish', JSON.stringify(A));
    ok('橱窗档 ask=0、一件', A.ask === 0 && A.items === 1);
    ok('详情里的留言跟着卡走', A.note === '天冷了，看见这个');
    ok('不花钱', A.wallet === setup.wallet, setup.wallet + ' → ' + A.wallet);
    ok('卡面画出来了（舞台＋来源）', A.card && A.stage && /商场/.test(A.src));
    ok('我发的卡上没有动作钮', A.acts === 0);

    console.log('\n=== [A2] 商场那排是不是钉住了（本轮用户圈图）===');
    await ev(`(function(){ location.hash='#/home'; return true; })()`);
    await sleep(600);
    await dismiss();
    await ev(`document.querySelector('[data-navkey="gift"]').click(); true`);
    await sleep(700);
    await ev(`(function(){var b=document.querySelector('#giftPanel .gift-item'); if(b) b.click(); return true;})()`);
    await sleep(600);
    const pin = await ev(`(function(){
      var row=document.querySelector('.shop-ask-row');
      var body=document.querySelector('#giftPanel .rp-body');
      if(!row||!body) return null;
      var t=function(){return Math.round(row.getBoundingClientRect().top);};
      body.scrollTop=0; var t1=t();
      body.scrollTop=body.scrollHeight; var t2=t();
      body.scrollTop=0;
      return {inBody:!!row.closest('.rp-body'), t1:t1, t2:t2, sh:body.scrollHeight, ch:body.clientHeight};
    })()`);
    ok('那排不在滚动区里（.rp-body 之外）', pin && pin.inBody === false, JSON.stringify(pin));
    ok('正文真能滚，那排滚到顶/到底都不动', pin && pin.sh > pin.ch && pin.t1 === pin.t2, pin && (pin.sh + '>' + pin.ch + ' ' + pin.t1 + '/' + pin.t2));
    await ev(`(function(){var b=document.querySelector('#giftPanel [data-act="gf-close"]'); if(b) b.click(); return true;})()`);
    await sleep(300);

    console.log('\n=== [B] 求购（商场）：落卡 / 限额 ===');
    await openShopDetail();
    await ev(`document.querySelector('[data-act="gf-want"]').click(); true`);
    await sleep(700);
    const B = await ev(`(function(){
      var ms=XZ.chat(${JSON.stringify(cid)}).msgs, m=ms[ms.length-1];
      var w=m&&m.wish||{};
      return {kind:m&&m.kind, ask:w.ask, status:w.status, wallet:XZ.rpWallet(${JSON.stringify(cid)}).my,
        st:(Array.from(document.querySelectorAll('.wish-st')).pop()||{}).textContent||'',
        n:ms.length, ask1:XZ.wishAskLeft(${JSON.stringify(cid)}), wait:XZ.wishAskWait(${JSON.stringify(cid)})>0,
        taAfter:XZ.rpWallet(${JSON.stringify(cid)}).ta};
    })()`);
    ok('求购卡 ask=1 / open', B.kind === 'wish' && B.ask === 1 && B.status === 'open', JSON.stringify(B));
    ok('求购也不花钱（两边都没动）', B.wallet === setup.wallet && B.taAfter === setup.ta);
    ok('状态行写「等你回应」', B.st === '等你回应');
    ok('额度扣一格、进入冷却', B.ask1 === 2 && B.wait);

    const nBefore = B.n;
    await openShopDetail();
    await ev(`document.querySelector('[data-act="gf-want"]').click(); true`);
    await sleep(500);
    ok('冷却内再问不落第二条', await ev(`XZ.chat(${JSON.stringify(cid)}).msgs.length`) === nBefore);
    await ev(`(function(){var r=XZ.data.wishAsk[${JSON.stringify(cid)}]; if(r) r.at=0; return true;})()`);

    console.log('\n=== [C] TA 应下 / 婉拒（确定性） ===');
    const cAsk = await lastWish();
    await ev(`XZ.WISH_ASK_PCT = 100; true`);
    const cRes = await ev(`(function(){
      var mm=null; XZ.chat(${JSON.stringify(cid)}).msgs.forEach(function(x){ if(x.id===${JSON.stringify(cAsk.m.id)}) mm=x; });
      var r = XZ.wishAnswer(${JSON.stringify(cid)}, mm);
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs;
      var w = null, g = null;
      ms.forEach(function(x){ if(x.id===${JSON.stringify(cAsk.m.id)}) w=x; });
      var last = ms[ms.length-1];
      return {line:r, status:(w&&w.wish||{}).status, ref:(w&&w.wish||{}).ref,
        lastKind:last&&last.kind, lastFrom:last&&last.from, lastStatus:(last&&last.gift||{}).status,
        my:XZ.rpWallet(${JSON.stringify(cid)}).my, ta:XZ.rpWallet(${JSON.stringify(cid)}).ta,
        done:document.querySelectorAll('.wish-done').length, pending:last&&last.gift&&last.gift.status};
    })()`);
    ok('应下：卡转 accepted 并留 ref', cRes.status === 'accepted' && !!cRes.ref, JSON.stringify(cRes));
    /* 动作是在商场页发的，卡在聊天页里：先回去再量 DOM。 */
    await ev(`(function(){ location.hash='#/home'; return true; })()`);
    await sleep(700);
    await dismiss();
    const cDom = await ev(`(function(){
      var c=document.querySelector('[data-wish="${cAsk.m.id}"]');
      return {found:!!c, cls:c?c.className:'', done:document.querySelectorAll('.wish-done').length,
        txt:c?c.textContent.replace(/\s+/g,' ').slice(0,60):''};
    })()`);
    ok('应下：卡上补「见下面那张」', cDom.done > 0, JSON.stringify(cDom));
    ok('应下：落一张 TA 的待领礼物卡', cRes.lastKind === 'gift' && cRes.lastFrom === 'ta' && cRes.pending === 'pending');
    ok('应下：钱从 TA 那边扣，我一分没动', cRes.my === setup.wallet && cRes.ta < setup.ta,
      setup.ta + ' → ' + cRes.ta);

    await openShopDetail();
    await ev(`(function(){var r=XZ.data.wishAsk[${JSON.stringify(cid)}]; if(r) r.at=0; return true;})()`);
    await ev(`document.querySelector('[data-act="gf-want"]').click(); true`);
    await sleep(600);
    const dAsk = await lastWish();
    const taBeforeD = (await wallet()).ta;
    await ev(`XZ.WISH_ASK_PCT = 0; true`);
    const dRes = await ev(`(function(){
      var mm=null; XZ.chat(${JSON.stringify(cid)}).msgs.forEach(function(x){ if(x.id===${JSON.stringify(dAsk.m.id)}) mm=x; });
      var r = XZ.wishAnswer(${JSON.stringify(cid)}, mm);
      var ms = XZ.chat(${JSON.stringify(cid)}).msgs;
      var w=null; ms.forEach(function(x){ if(x.id===${JSON.stringify(dAsk.m.id)}) w=x; });
      return {line:r, status:(w&&w.wish||{}).status, ta:XZ.rpWallet(${JSON.stringify(cid)}).ta,
        lastFrom:ms[ms.length-1].from, lastKind:ms[ms.length-1].kind, lastText:ms[ms.length-1].text};
    })()`);
    ok('婉拒：卡转 declined 且留一句', dRes.status === 'declined' && !!dRes.line, JSON.stringify(dRes));
    ok('婉拒：TA 的钱没动', dRes.ta === taBeforeD);
    ok('婉拒：落的是 TA 的一句白话（不是卡）', dRes.lastFrom === 'ta' && !dRes.lastKind);

    console.log('\n=== [D] 真回复链：TA 在回复轮里应下 ===');
    await openShopDetail();
    await ev(`(function(){
      var r=XZ.data.wishAsk[${JSON.stringify(cid)}]; if(r){r.at=0;} return true;})()`);
    await ev(`document.querySelector('[data-act="gf-want"]').click(); true`);
    await sleep(600);
    const eAsk = await lastWish();
    await ev(`(function(){
      XZ.WISH_ASK_PCT = 100;
      XZ._cxReplyOrig({ cid: ${JSON.stringify(cid)}, trigger: XZ.chat(${JSON.stringify(cid)}).msgs[${eAsk.i}], quick: true });
      return true;})()`);
    await sleep(1800);
    const eRes = await ev(`(function(){
      var m=null; XZ.chat(${JSON.stringify(cid)}).msgs.forEach(function(x){ if(x.id===${JSON.stringify(eAsk.m.id)}) m=x; });
      return {status:(m&&m.wish||{}).status};
    })()`);
    ok('回复轮应下（没另开钟、没掷字卡）', eRes.status === 'accepted', JSON.stringify(eRes));

    console.log('\n=== [E] 反向：TA 发心愿卡，我买给他 / 这次不买 ===');
    const rv = await ev(`(function(){
      var m = XZ.wishTaTry(${JSON.stringify(cid)}, 'takeout', 100);
      if (!m) return null;
      return {kind:m.kind, from:m.from, ask:m.wish.ask, domain:m.wish.domain,
        acts:document.querySelectorAll('.wish-acts').length,
        btns:Array.from(document.querySelectorAll('.wish-act')).map(function(b){return b.textContent;})};
    })()`);
    ok('TA 会主动发求购卡（外卖）', !!rv && rv.kind === 'wish' && rv.from === 'ta' && rv.ask === 1, JSON.stringify(rv));
    ok('反向卡上有两枚动作', rv && rv.acts > 0 && rv.btns.length >= 2, rv && rv.btns.join('/'));
    const wBeforeBuy = (await wallet()).my;
    const ordersBefore = await ev(`XZ.takeoutOf(${JSON.stringify(cid)}).length`);
    await ev(`(function(){
      var cards=document.querySelectorAll('[data-wish]');
      var last=cards[cards.length-1];
      last.querySelector('[data-wish-act="buy"]').click(); return true;})()`);
    await sleep(700);
    const buyRes = await ev(`(function(){
      var list=XZ.takeoutOf(${JSON.stringify(cid)});
      var o=list[list.length-1];
      var ms=XZ.chat(${JSON.stringify(cid)}).msgs;
      var w=null; ms.forEach(function(x){ if(x.kind==='wish'&&x.from==='ta') w=x; });
      return {n:list.length, to:o&&o.to, by:o&&o.by,
        my:XZ.rpWallet(${JSON.stringify(cid)}).my,
        status:w&&w.wish&&w.wish.status, lastKind:ms[ms.length-1].kind};
    })()`);
    ok('买给他：真下了一单、送到 TA 那边、由我买', buyRes.n === ordersBefore + 1 &&
      buyRes.to === 'ta' && buyRes.by === 'me', JSON.stringify(buyRes));
    ok('买给他：钱从我的账上扣', buyRes.my < wBeforeBuy, wBeforeBuy + ' → ' + buyRes.my);
    ok('买给他：原卡转 accepted', buyRes.status === 'accepted');

    const rv2 = await ev(`(function(){
      XZ.data.wishTaAsk[${JSON.stringify(cid)}] = { d: new Date().toDateString(), n: 0 };
      var m = XZ.wishTaTry(${JSON.stringify(cid)}, 'shop', 100);
      return m ? m.id : '';
    })()`);
    await sleep(400);
    const wBeforeNo = (await wallet()).my;
    const clicked = await ev(`(function(){
      var card = document.querySelector('[data-wish="${rv2}"]');
      var b = card && card.querySelector('[data-wish-act="no"]');
      if (b) b.click();
      return !!b;})()`);
    ok('反向卡上点得到「这次不买」', clicked === true, String(clicked));
    await sleep(500);
    const noRes = await ev(`(function(){
      var m=null; XZ.chat(${JSON.stringify(cid)}).msgs.forEach(function(x){ if(x.id===${JSON.stringify(rv2)}) m=x; });
      return {status:(m&&m.wish||{}).status, my:XZ.rpWallet(${JSON.stringify(cid)}).my,
        cards:document.querySelectorAll('[data-wish]').length};
    })()`);
    ok('这次不买：卡转 declined、钱不动', noRes.status === 'declined' && noRes.my === wBeforeNo, JSON.stringify(noRes));

    console.log('\n=== [E2] TA 主动发橱窗给我看 ===');
    const shareA = await ev(`(function(){
      XZ.data.wishTaAsk[${JSON.stringify(cid)}] = { d: new Date().toDateString(), n: 0, sh: 0 };
      var before = XZ.rpWallet(${JSON.stringify(cid)});
      var m = XZ.wishTaShare(${JSON.stringify(cid)}, 'shop', 100);
      return {ok:!!m, from:m&&m.from, ask:m&&m.wish&&m.wish.ask,
        my:XZ.rpWallet(${JSON.stringify(cid)}).my, ta:XZ.rpWallet(${JSON.stringify(cid)}).ta,
        before:before, again:!!XZ.wishTaShare(${JSON.stringify(cid)}, 'shop', 100)};
    })()`);
    ok('TA 也能发橱窗卡（from=ta / ask=0）', shareA.ok && shareA.from === 'ta' && shareA.ask === 0, JSON.stringify(shareA));
    ok('TA 分享不花钱（两边都没动）', shareA.my === shareA.before.my && shareA.ta === shareA.before.ta);
    ok('一天只发一张', shareA.again === false);

    const shareB = await ev(`(function(){
      XZ.data.wishTaAsk[${JSON.stringify(cid)}] = { d: new Date().toDateString(), n: 0, sh: 0 };
      var m = XZ.wishTaShare(${JSON.stringify(cid)}, 'takeout', 100);
      if (!m) return null;
      return {domain:m.wish.domain, form:m.wish.form, ask:m.wish.ask,
        shop:!!m.wish.shop, items:(m.wish.items||[]).length};
    })()`);
    ok('TA 的外卖分享：一道菜或一家店', !!shareB && shareB.domain === 'takeout' && shareB.ask === 0 &&
      ((shareB.form === 'item' && shareB.items >= 1) || (shareB.form === 'shop' && shareB.items === 0)),
      JSON.stringify(shareB));

    const off = await ev(`(function(){
      XZ.data.wishTaAsk[${JSON.stringify(cid)}] = { d: new Date().toDateString(), n: 0, sh: 0 };
      XZ.featSet('gift', false);
      var m = XZ.wishTaShare(${JSON.stringify(cid)}, 'shop', 100);
      XZ.featSet('gift', true);
      return !!m;
    })()`);
    ok('功能开关收了 gift，TA 也不会再发', off === false);

    console.log('\n=== [F] 外卖三个入口 ===');
    await ev(`(function(){ location.hash='#/home'; return true; })()`);
    await sleep(600);
    await dismiss();
    await openTakeout();
    /* 菜品详情（本轮补的）：每道菜都能点开，里面就是同一套两枚。 */
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmspec]'); if(b) b.click(); return true;})()`);
    await sleep(550);
    const dsheet = await ev(`(function(){
      var s=document.querySelector('[data-wmspecshare]'), a=document.querySelector('[data-wmspecask]');
      var g=document.querySelector('[data-wmspecgo]');
      return {share:!!s, ask:!!a, go:!!g,
        above:!!(s&&g)&&s.getBoundingClientRect().top<g.getBoundingClientRect().top};
    })()`);
    ok('菜品详情里有那两枚，且在「加入购物车」上面', dsheet.share && dsheet.ask && dsheet.go && dsheet.above, JSON.stringify(dsheet));
    await ev(`(function(){var r=XZ.data.wishAsk['${JSON.stringify(cid)}']; if(r){r.n=0;r.at=0;} return true;})()`);
    /* 额度和点击放在同一拍里做：拆成两条 eval 的话，中间任何一次认领/落盘
       都可能把刚清掉的 n 又读回 3。 */
    const dAskClick = await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var r=XZ.wishAskState(cid); r.n=0; r.at=0; XZ.touch();
      var b=document.querySelector('[data-wmspecask]');
      if(!b) return {clicked:false};
      b.click();
      return {clicked:true, left:XZ.wishAskLeft(cid)};
    })()`);
    await sleep(650);
    ok('菜品详情的求购钮点得动（额度清零后）', dAskClick.clicked === true, JSON.stringify(dAskClick));
    const dAsk2 = await lastWish();
    ok('菜品详情里求购：takeout / ask=1 / 一道菜', !!dAsk2 && dAsk2.m.wish.domain==='takeout' && dAsk2.m.wish.ask===1 && dAsk2.m.wish.items.length===1,
      dAsk2 && JSON.stringify({d:dAsk2.m.wish.domain,f:dAsk2.m.wish.form,n:dAsk2.m.wish.items.length,ask:dAsk2.m.wish.ask,t:typeof dAsk2.m.wish.ask}));

    ok('店头有整店分享钮', await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-share-shop"]')`));
    await ev(`(function(){var rows=document.querySelectorAll('#takeoutPanel [data-wmrow]');rows[0].click();return true;})()`);
    await sleep(300);
    await ev(`(function(){var rows=document.querySelectorAll('#takeoutPanel [data-wmrow]');rows[1].click();return true;})()`);
    await sleep(300);
    await ev(`(function(){var rows=document.querySelectorAll('#takeoutPanel [data-wmrow]');rows[1].click();return true;})()`);
    await sleep(300);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-cart"]').click(); true`);
    await sleep(450);
    ok('购物车行尾有分享钮', await ev(`!!document.querySelector('#takeoutPanel [data-wmshare]')`));
    await ev(`document.querySelector('#takeoutPanel [data-wmshare]').click(); true`);
    await sleep(700);
    const f1 = await lastWish();
    ok('单菜：一道菜 / takeout', f1 && f1.m.wish.domain === 'takeout' && f1.m.wish.items.length === 1 &&
      f1.m.wish.form === 'item', f1 && JSON.stringify({ d: f1.m.wish.domain, n: f1.m.wish.items.length, f: f1.m.wish.form }));

    await openTakeout();
    await ev(`(function(){var rows=document.querySelectorAll('#takeoutPanel [data-wmrow]');rows[0].click();return true;})()`);
    await sleep(300);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-cart"]').click(); true`);
    await sleep(400);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click(); true`);
    await sleep(600);
    ok('结算页有整单分享与求购两枚',
      await ev(`!!document.querySelector('[data-act="wm-share-order"]') && !!document.querySelector('[data-act="wm-ask-order"]')`));
    await ev(`document.querySelector('[data-act="wm-share-order"]').click(); true`);
    await sleep(700);
    const f2 = await lastWish();
    ok('整单：form=cart、按行画、没下单', f2 && f2.m.wish.form === 'cart' && f2.m.wish.items.length >= 2 &&
      await ev(`XZ.takeoutOf(${JSON.stringify(cid)}).length`) === ordersBefore + 1,
      f2 && JSON.stringify({ f: f2.m.wish.form, n: f2.m.wish.items.length }));

    /* 整店：回到外卖页点店头那一枚 */
    await openTakeout();
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-share-shop"]').click(); true`);
    await sleep(700);
    const f3 = await lastWish();
    ok('整店：form=shop、没有菜、卡上画店招', f3 && f3.m.wish.form === 'shop' && f3.m.wish.items.length === 0 &&
      await ev(`!!document.querySelector('.wish-stage-shop')`), f3 && JSON.stringify({ f: f3.m.wish.form }));

    /* 2026-12-24 用户：「分享外卖店铺，聊天里卡片里的内容显示不全」——
       通用 .wish-stage svg 把 24 格店招撑成 132×132，112px 舞台上下都裁。 */
    const fitShop = await ev(`(function(){
      var cards=document.querySelectorAll('.view.cx .wish-card');
      var c=cards[cards.length-1];
      var st=c&&c.querySelector('.wish-stage-shop');
      var svg=st&&st.querySelector('.wish-shop-ico svg');
      var nm=st&&st.querySelector('.wish-shop-nm'), mt=st&&st.querySelector('.wish-shop-mt');
      if(!st||!svg||!nm||!mt) return null;
      var sr=st.getBoundingClientRect(), vr=svg.getBoundingClientRect(),
          nr=nm.getBoundingClientRect(), mr=mt.getBoundingClientRect();
      function inside(r){ return r.top>=sr.top-0.5 && r.bottom<=sr.bottom+0.5; }
      return { sw:Math.round(vr.width), sh:Math.round(vr.height),
        sc:st.scrollHeight, ch:st.clientHeight,
        inSvg:inside(vr), inNm:inside(nr), inMt:inside(mr),
        nm:nm.textContent, mt:mt.textContent };
    })()`);
    ok('整店店招完整不裁：图标 44px、店名与菜数都在舞台内',
      fitShop && fitShop.sw === 44 && fitShop.sh === 44 && fitShop.inSvg && fitShop.inNm && fitShop.inMt &&
      fitShop.sc <= fitShop.ch + 1, JSON.stringify(fitShop));

    const fitDish = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.push('ta', '给你看看 · 粥', { kind:'wish', wish:{ domain:'takeout',
        items:[{ name:'皮蛋瘦肉粥', art:'congee', fen:1800, qty:1 }],
        shopId:'wms_porridge', shop:'阿婆粥铺', fen:1800, ask:0, status:'open', ts:Date.now() } }, cid);
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var cards=document.querySelectorAll('.view.cx .wish-card');
          var c=cards[cards.length-1];
          var st=c&&c.querySelector('.wish-stage'), svg=st&&st.querySelector('svg');
          if(!st||!svg) return res(null);
          var sr=st.getBoundingClientRect(), vr=svg.getBoundingClientRect();
          res({ sw:Math.round(vr.width), sh:Math.round(vr.height),
            inSvg:vr.top>=sr.top-0.5 && vr.bottom<=sr.bottom+0.5,
            sc:st.scrollHeight, ch:st.clientHeight });
        }, 500);
      });
    })()`);
    ok('单菜兜底 SVG 也收进 112px 舞台（不再上下裁）',
      fitDish && fitDish.sh === 96 && fitDish.inSvg && fitDish.sc <= fitDish.ch + 1, JSON.stringify(fitDish));

    const tkEmoji = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.push('ta', '给你看看 · 粥 emoji', { kind:'wish', wish:{ domain:'takeout', form:'item',
        items:[{ name:'皮蛋瘦肉粥', emoji:'🥣', fen:1800, qty:1 }],
        shopId:'wms_porridge', shop:'阿婆粥铺', fen:1800, ask:0, status:'open', ts:Date.now() } }, cid);
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var cards=document.querySelectorAll('.view.cx .wish-card');
          var c=cards[cards.length-1];
          var st=c&&c.querySelector('.wish-stage'), art=st&&st.querySelector('.wish-tk-art');
          if(!st||!art) return res(null);
          var cs=getComputedStyle(art);
          res({ fs: parseFloat(cs.fontSize), lh: cs.lineHeight, text: art.textContent.trim(),
            h: Math.round(art.getBoundingClientRect().height) });
        }, 500);
      });
    })()`);
    ok('单菜 emoji 舞台按 56px 摆（不再继承正文 13.5px 缩成一点）',
      tkEmoji && tkEmoji.fs === 56 && tkEmoji.text === '🥣' && tkEmoji.h >= 50, JSON.stringify(tkEmoji));

    const longShop = await ev(`(function(){
      var cid=XZ.contactId();
      var nm='SupercalifragilisticexpialidociousRestaurantNameWithoutAnySpace';
      XZ.push('ta', '给你看看 · 长店名', { kind:'wish', wish:{ domain:'takeout', form:'shop',
        shop:nm, shopId:'wms_porridge', items:[], fen:0, ask:0, status:'open', ts:Date.now() } }, cid);
      XZ.touch();
      return new Promise(function(res){
        setTimeout(function(){
          var cards=document.querySelectorAll('.view.cx .wish-card');
          var c=cards[cards.length-1];
          var st=c&&c.querySelector('.wish-stage-shop'), name=c&&c.querySelector('.wish-shop-nm');
          if(!st||!name) return res(null);
          var cr=c.getBoundingClientRect(), nr=name.getBoundingClientRect();
          var over=false;
          c.querySelectorAll('*').forEach(function(el){
            var r=el.getBoundingClientRect();
            if(r.width>0 && (r.right>cr.right+1 || r.left<cr.left-1)) over=true;
          });
          res({ inCard:nr.left>=cr.left-0.5 && nr.right<=cr.right+0.5,
            lines:Math.round(nr.height/24), h:Math.round(st.getBoundingClientRect().height), over:over,
            sw:c.scrollWidth, cw:c.clientWidth });
        }, 500);
      });
    })()`);
    ok('整店长店名换行不出卡、舞台跟着撑高、无横溢',
      longShop && longShop.inCard && longShop.lines >= 2 && longShop.h > 112 && !longShop.over &&
      longShop.sw <= longShop.cw, JSON.stringify(longShop));

    console.log('\n=== [G] 群聊只给分享，不给求购 ===');
    const gid = await ev(`(function(){
      var g = XZ.addContact({ kind: 'group', name: '小群', members: [{ id: 'g1', name: '甲' }, { id: 'g2', name: '乙' }] });
      XZ.switchContact(g.id);
      return g.id;
    })()`);
    await sleep(600);
    await ev(`(function(){ location.hash='#/shop'; return true; })()`);
    await sleep(800);
    await dismiss();
    await ev(`(function(){var b=document.querySelector('.shop-page .gift-item');if(b)b.click();return true;})()`);
    await sleep(500);
    const G = await ev(`(function(){return {show:!!document.querySelector('[data-act="gf-show"]'),
      want:!!document.querySelector('[data-act="gf-want"]'), isG:XZ.isGroup(${JSON.stringify(gid)})};})()`);
    ok('群里：分享在、求购不在', G.isG && G.show && !G.want, JSON.stringify(G));
    await ev(`(function(){ location.hash='#/home'; return true; })()`);
    await sleep(400);
    await ev(`(function(){ XZ.switchContact(${JSON.stringify(cid)}); return true; })()`);
    await sleep(500);

    console.log('\n=== [H] 过期与补答 ===');
    const stale = await ev(`(function(){
      /* 新造一张，别指望前面剩的（前面几张都已被应下/婉拒）。 */
      var m = XZ.wishSend(${JSON.stringify(cid)}, { domain:'shop', ask:1,
        items:[XZ.wishGoodItem({ id:'w_stale', name:'放旧的那件', emoji:'🕰️', fen:100, cat:'日常' },1)] }, { silent:true });
      if(!m) return null;
      m.wish.ts = Date.now() - 11*60*1000;
      XZ.wishSweep();
      return {status:m.wish.status};
    })()`);
    ok('放 11 分钟没回的，进页补一次答（不再挂着）', stale && stale.status !== 'open', JSON.stringify(stale));
    const expired = await ev(`(function(){
      var m = XZ.wishSend(${JSON.stringify(cid)}, { domain:'shop', ask:1,
        items:[XZ.wishGoodItem({ id:'w_probe', name:'探测', emoji:'🧪', fen:100, cat:'日常' },1)] }, { silent:true });
      m.wish.ts = Date.now() - 25*3600*1000;
      XZ.wishSweep();
      return {status:m.wish.status};
    })()`);
    ok('超过 24 小时 → 没回音', expired && expired.status === 'expired', JSON.stringify(expired));

    console.log('\n=== [I] 摘要 / 引用 / 导出同一口径 ===');
    const text = await ev(`(function(){
      var m=null; XZ.chat(${JSON.stringify(cid)}).msgs.forEach(function(x){ if(x.kind==='wish') m=x; });
      return {line:XZ.chatMsgLine(${JSON.stringify(cid)}, m), quote:(XZ.quickQuoteOf(${JSON.stringify(cid)}, m.id)||{}).text,
        what:XZ.wishWhatOf(m.wish)};
    })()`);
    ok('导出一行带 [橱窗]/[想让你买]', /\[(橱窗|想让你买)\]/.test(text.line), text.line);
    ok('引用同样一句话', /\[(橱窗|想让你买)\]/.test(text.quote || ''), text.quote);
    ok('wishWhatOf 只说是什么', !!text.what && !/橱窗|想让你买/.test(text.what), text.what);

    console.log('\n=== [K] 概率可调（回复设置里那两枚） ===');
    const wdef = await ev(`(function(){ var w=XZ.wishTaCfg(); return {share:w.share, ask:w.ask}; })()`);
    ok('出厂：分享 18% · 求购 25%', wdef.share === 18 && wdef.ask === 25, JSON.stringify(wdef));
    const wclamp = await ev(`(function(){
      var c=XZ.wishTaSet(${JSON.stringify(cid)}, { share: 150, ask: -5 });
      return {share:c.share, ask:c.ask};
    })()`);
    ok('写口会夹回 0~100', wclamp.share === 100 && wclamp.ask === 0, JSON.stringify(wclamp));
    const wzero = await ev(`(function(){
      XZ.wishTaSet(${JSON.stringify(cid)}, { share: 0, ask: 0 });
      XZ.data.wishTaAsk[${JSON.stringify(cid)}] = { d: new Date().toDateString(), n: 0, sh: 0 };
      return {try:!!XZ.wishTaTry(${JSON.stringify(cid)}, 'shop'), share:!!XZ.wishTaShare(${JSON.stringify(cid)}, 'shop')};
    })()`);
    ok('两边都写 0 → 一张都不发', wzero.try === false && wzero.share === false, JSON.stringify(wzero));
    const wui = await ev(`(function(){
      XZ.wishTaSet(${JSON.stringify(cid)}, { share: 18, ask: 25 });
      XZ.openReplySettings();
      var row=document.querySelector('.ta-row[data-ta="taWish"]');
      var k=row&&row.querySelector('.ta-k'); if(k) k.click();
      var a=document.querySelector('#stWishAsk'), sh=document.querySelector('#stWishShare');
      var before={ask:a&&a.value, share:sh&&sh.value, row:!!row};
      if(a){ a.value='40'; a.dispatchEvent(new Event('change')); }
      var s=XZ.wishTaCfg();
      XZ.closeSheet();
      return {before:before, ask:s.ask, share:s.share};
    })()`);
    ok('回复设置那一行在、出厂读数对', wui.before.row && wui.before.ask === '25' && wui.before.share === '18', JSON.stringify(wui.before));
    ok('改成 40% 立刻写进这一位的设置', wui.ask === 40 && wui.share === 18, JSON.stringify(wui));
    await ev(`(function(){ XZ.wishTaSet(${JSON.stringify(cid)}, { share: 18, ask: 25 }); XZ.save(); return true; })()`);

    console.log('\n=== [J] 320 宽不出界 ===');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    await ev(`(function(){ if(XZ.cxReplay) XZ.cxReplay(); return true; })()`);
    await sleep(600);
    const nar = await ev(`(function(){
      var card=document.querySelector('.wish-card');
      var r=card?card.getBoundingClientRect():null;
      return {sw:document.documentElement.scrollWidth, cw:card?Math.round(r.width):0,
        right:r?Math.round(r.right):0, vw:innerWidth};
    })()`);
    ok('320 宽：卡不越右缘、无横向溢出', nar.right <= nar.vw && nar.sw <= nar.vw,
      JSON.stringify(nar));

    /* 320 宽：商场那排与菜品详情底栏也得放得下（两枚并排，字不能被裁）。 */
    await ev(`(function(){ location.hash='#/home'; return true; })()`);
    await sleep(500);
    await dismiss();
    await ev(`document.querySelector('[data-navkey="gift"]').click(); true`);
    await sleep(650);
    await ev(`(function(){var b=document.querySelector('#giftPanel .gift-item'); if(b) b.click(); return true;})()`);
    await sleep(550);
    const nrow = await ev(`(function(){
      var row=document.querySelector('.shop-ask-row'); if(!row) return null;
      var bs=Array.from(row.querySelectorAll('.shop-ask'));
      var r=row.getBoundingClientRect();
      return {right:Math.round(r.right), vw:innerWidth,
        clipped:bs.some(function(b){return b.scrollWidth > b.clientWidth + 1;}),
        two:bs.length};
    })()`);
    ok('320 宽：商场那排不越界、两枚都在、字不裁', nrow && nrow.right <= nrow.vw && nrow.two === 2 && nrow.clipped === false, JSON.stringify(nrow));

    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n' + pass + ' pass / ' + fail + ' fail');
    if (fail) process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})().catch(e => { console.error('量具崩了：', e); process.exit(2); });
