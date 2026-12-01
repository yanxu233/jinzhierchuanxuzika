/* ===========================================================
   _smoke_shop.cjs — 周边四渠道（2026-11-21 用户口径，带反向对照）
   跑法：node tools/_smoke_shop.cjs（自起 8793 server）

   用户原话：「就是需要按 逛周边店 抽赏 线上购买 定制 4种情况分开，
   要知道设计就是一个普通吃谷人会做的；联系人是用户喜欢的角色，
   同样，用户是联系人喜欢的角色。」

   一个普通吃谷人入手谷子就这四条路，四条各是各的脾气，双向都成立
   （我收 TA 的谷子、TA 收我的谷子）。量这些（每条都带反向对照或边界）：
   A. 目录：店池 18 件物价照类目表；网店目录 id 不与店池重；
      定制品类的制作费＝默认价 ×2。
   B. 硬隔离：店/网店目录不进 boxPool、不占 BOX_MAX。
   C. TA 逛店（shopTick/shopBuy 原口径）：扣 TA 的钱（我的不动）、门铃写
      「从自己的余额付了」不写「抽到」；钱不够不赊账（反向：给够就买得成）；
      0 元写「没花钱」。
   D. 小票账一本（buyBook）：封顶 SHOP_KEEP、坏条目就地清、老档条目
      懒兜底 by:'ta'/src:'store'（零迁移）。
   E. 我的店买（storeBuyMe）：扣我的钱、小票 by me、system＋谷子卡
      （kind 'shop'，tag「TA 的谷子」）；网上下单 onlineOrder 付钱在先。
   F. 拆包裹（orderOpen）：没到点拆不成（反向）；到点拆开＝订单出列＋
      system「包裹到了」＋卡＋小票。
   G. 定制（customOrder）：要求必填、制作费 ×2；到点取成品，spec 进小票与卡。
   H. TA 网购/定制钟（buyTick）：首拍只排期不下单；到点下单扣 TA 的钱、
      system 写「是你的谷子」；TA 的定制要求来自 TA_CUSTOM_SPECS。
   I. TA 到货自拆：订单出列、小票 by ta、system「印的是你」、卡 tag「你的谷子」
      带 goods note；夜里不下单也不拆包裹（反向：白天照走）。
   J. 权限：shop 关着 buyTick 全停；开着照走（反向对照）。
   A2. 默认图：SHOP_ART 覆盖全部目录条目、goodsArtHTML 三态（SVG/自传 img/.plain 纸牌）、
       自传 set→img→del→SVG 往返与 data: 内联反向；「谷子图鉴」开层格数齐全、
       自传图全站跟随（货架 img＋图鉴「自定」标）；聊天卡带默认图。
   K. 页面：四条渠道＋账本（账本内 ta/me/junk）、货架按类目分组、
      点货架一件→详情→确认→落小票＋聊天卡；线上面板目录行与「线上限定」签、
      到点出「拆包裹」钮；定制表单空要求不给下单、切品类报价跟着变。
   L. 抽屉顶栏四枚钮（展柜·周边·抽字符·搜索）、各自跳对页；周边页无柜子钮。
   M. 展柜认这本账（双向）：TA 买的/我买的各归各侧、字印纸牌渲染、
      详情层按来路写明白、定制带 spec 行；刷新持久、快照自足。
   N. 权限中心有 shop（出厂开）；全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8793;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shop-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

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
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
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

    let navToken = '';
    /* 冷启动一律落回聊天页（app.js 用 replaceState 抹 hash），所以先开首页、再由页面内写 hash。 */
    const nav = async (hash, sel) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view.cx')`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') { await ev('location.hash = ' + JSON.stringify(hash)); await sleep(120); }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!document.querySelector(${JSON.stringify(sel || '.view.cx')})`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时：' + hash);
    };

    console.log('\n=== 周边四渠道（逛店／抽赏／线上／定制，双向）===');
    await nav('#/home', '.view.cx');

    /* ---------------- A. 三份目录 ---------------- */
    const pool = await ev(`(function(){
      var g = XZ.SHOP_GOODS || [];
      var ids = {}, dup = false;
      g.forEach(function(x){ if(ids[x.id]) dup = true; ids[x.id] = 1; });
      var badPrice = g.filter(function(x){ return XZ.merchPriceOf(x.cat) !== x.p; }).map(function(x){ return x.id; });
      var missing = g.filter(function(x){ return !x.n || !x.cat || !x.em || !x.note; }).length;
      return { n: g.length, dup: dup, badPrice: badPrice, missing: missing };
    })()`);
    ok('出厂店池 ≥12 件、id 不重、每件都有名字/类目/字印/一句话',
      pool.n >= 12 && !pool.dup && pool.missing === 0, JSON.stringify(pool));
    ok('店池物价照类目表（不另定一套物价）', pool.badPrice.length === 0, JSON.stringify(pool.badPrice));

    const online = await ev(`(function(){
      var g = XZ.ONLINE_GOODS || [];
      var sids = {}; (XZ.SHOP_GOODS||[]).forEach(function(x){ sids[x.id]=1; });
      var clash = g.filter(function(x){ return sids[x.id]; }).map(function(x){ return x.id; });
      var missing = g.filter(function(x){ return !x.n || !x.cat || !x.em || !x.note; }).length;
      var badPrice = g.filter(function(x){ return XZ.merchPriceOf(x.cat) !== x.p; }).map(function(x){ return x.id; });
      var ol = g.filter(function(x){ return x.ol; }).length;
      return { n: g.length, clash: clash, missing: missing, badPrice: badPrice, ol: ol };
    })()`);
    ok('网店目录 ≥8 件、id 不与店池撞、物价照类目表，至少两件「线上限定」',
      online.n >= 8 && online.clash.length === 0 && online.missing === 0 &&
      online.badPrice.length === 0 && online.ol >= 2, JSON.stringify(online));

    const custom = await ev(`(function(){
      var g = XZ.CUSTOM_CATS || [];
      var bad = g.filter(function(x){ return XZ.customFeeOf(x.cat) !== Math.ceil((XZ.merchPriceOf(x.cat)||0) * XZ.CUSTOM_FEE_PCT / 100); }).length;
      return { n: g.length, bad: bad, fee: XZ.customFeeOf('徽章'), base: XZ.merchPriceOf('徽章') };
    })()`);
    ok('定制品类 ≥4，制作费＝该类目默认价 ×2',
      custom.n >= 4 && custom.bad === 0 && custom.fee === custom.base * 2, JSON.stringify(custom));

    /* ---------------- A2. 默认图（谷子图鉴的底子） ---------------- */
    const art = await ev(`(function(){
      var all = [].concat(XZ.SHOP_GOODS, XZ.ONLINE_GOODS);
      var missKind = all.filter(function(g){ return !XZ.goodsArtKind(g) || !XZ.SHOP_ART[XZ.goodsArtKind(g)]; });
      var missCat = XZ.CUSTOM_CATS.filter(function(c){ return !XZ.goodsArtKind(c) || !XZ.SHOP_ART[XZ.goodsArtKind(c)]; });
      var svg = XZ.goodsArtHTML({ gid: 'stand' });
      var plain = XZ.goodsArtHTML({ em: '物' });
      return { n: all.length, missKind: missKind, missCat: missCat,
        svgOk: svg.indexOf('<svg') >= 0, plainOk: plain.indexOf('ga-em') >= 0,
        kinds: Object.keys(XZ.SHOP_ART).length };
    })()`);
    ok('默认图集齐：店＋网店＋定制的每件都有图种、SHOP_ART 里真有那幅 SVG；认不出图种的回字印纸牌',
      art.missKind.length === 0 && art.missCat.length === 0 && art.svgOk && art.plainOk && art.kinds >= 20,
      JSON.stringify(art));

    const artCyc = await ev(`(function(){
      XZ.shopArtSet('stand', 'img-artprobe');
      var k = XZ.shopArtKey('stand');
      var html = XZ.goodsArtHTML({ gid: 'stand' });
      var imgOk = html.indexOf('data-media="img-artprobe"') >= 0 && html.indexOf('<img') >= 0;
      XZ.shopArtDel('stand');
      var back = XZ.goodsArtHTML({ gid: 'stand' }).indexOf('<svg') >= 0 && XZ.shopArtKey('stand') === '';
      var bad = XZ.shopArtSet('lamp', 'data:image/png;base64,xxxx');
      return { k: k, imgOk: imgOk, back: back, badRejected: bad === null };
    })()`);
    ok('自传图往返：set→img[data-media]→del→回默认 SVG；data: 内联一律不收（反向对照）',
      artCyc.imgOk && artCyc.back && artCyc.badRejected, JSON.stringify(artCyc));

    /* ---------------- B. 硬隔离 ---------------- */
    const iso = await ev(`(function(){
      XZ.data.boxPool = [];
      XZ.boxAdd({ name: '占位一枚', k: 'img-x1', own: 'me', cat: '明信片', p: 500 });
      var before = XZ.boxPool().length;
      return { before: before,
        inPool: XZ.boxPool().filter(function(it){ return it.id === 'stand' || it.id === 'ol-badge' || it.id === 'doll'; }).length };
    })()`);
    ok('硬隔离：店/网店目录不进 boxPool、不占 24 枚上限',
      iso.before === 1 && iso.inPool === 0, JSON.stringify(iso));

    /* ---------------- C. TA 逛店（原口径） ---------------- */
    const buy = await ev(`(function(){
      var w = XZ.rpWallet('c0');
      w.my = 50000; w.ta = 50000;
      var g = XZ.boxRoot('c0');
      g.bought = []; g.shopNextAt = Date.now() + 3600000;
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var e = XZ.shopBuy('c0', 'stand');
      var gd = XZ.shopGoods('stand');
      var w2 = XZ.rpWallet('c0');
      var last = chat.msgs[chat.msgs.length - 1] || {};
      var ent = XZ.shopBook('c0')[0] || {};
      return { ok: !!e, n: XZ.shopBook('c0').length, p: e && e.p, price: gd.p,
        ta: w2.ta, my: w2.my, kind: last.kind, from: last.from, txt: last.text || '',
        by: ent.by, src: ent.src, gid: ent.gid };
    })()`);
    ok('TA 逛店买一件：小票 by ta·src store，扣的是 TA 自己的钱（我的余额一分不动）',
      buy.ok && buy.n === 1 && buy.p === buy.price && buy.ta === 50000 - buy.price &&
      buy.my === 50000 && buy.by === 'ta' && buy.src === 'store', JSON.stringify(buy));
    ok('同时落一行 system 门铃，写明「自己去逛」＋「从自己的余额付了」，不写「抽到」',
      (buy.kind === 'system' || buy.from === 'system') && buy.txt.indexOf('自己') >= 0 &&
      buy.txt.indexOf('从自己的余额付了') >= 0 && buy.txt.indexOf('抽到') < 0, buy.txt);

    const poor = await ev(`(function(){
      var w = XZ.rpWallet('c0'); w.ta = 0;
      var g = XZ.boxRoot('c0'); g.bought = [];
      var a = XZ.shopBuy('c0', 'doll');
      var n1 = XZ.shopBook('c0').length;
      w.ta = 100000;
      var b = XZ.shopBuy('c0', 'doll');
      var n2 = XZ.shopBook('c0').length;
      return { a: a, n1: n1, b: !!b, n2: n2 };
    })()`);
    ok('钱不够不赊账：余额 0 时买不成（账不动）；给够钱同一件就买得成（反向对照）',
      poor.a === null && poor.n1 === 0 && poor.b && poor.n2 === 1, JSON.stringify(poor));

    const free = await ev(`(function(){
      XZ.SHOP_GOODS.push({ id: 'gift0', n: '店里的赠品', cat: '明信片', p: 0, em: '赠', note: '不要钱，顺手拿的。' });
      var chat = XZ.chat('c0'); chat.msgs = [];
      var e = XZ.shopBuy('c0', 'gift0');
      var last = chat.msgs[chat.msgs.length - 1] || {};
      return { p: e && e.p, txt: last.text || '' };
    })()`);
    ok('0 元件写「没花钱」，不写「付了 0 元」', free.p === 0 && free.txt.indexOf('没花钱') >= 0, free.txt);

    /* ---------------- D. 小票账一本（buyBook） ---------------- */
    const cap = await ev(`(function(){
      var g = XZ.boxRoot('c0'); g.bought = [];
      for (var i = 0; i < XZ.SHOP_KEEP + 5; i++) XZ.shopBuy('c0', 'gift0');
      var n = XZ.shopBook('c0').length;
      /* 脏条目：不认得的货号、不是对象、缺 id —— 一律就地清掉，不抛错 */
      g.bought.push({ gid: 'nope', at: Date.now(), p: 1 });
      g.bought.push('x');
      g.bought.push({ gid: 'stand', at: Date.now() });
      var n2 = XZ.shopBook('c0').length;
      /* 老档条目（只有 gid/at/p）懒兜底：by 'ta'、src 'store'，不迁移不丢 */
      g.bought = [{ id: 'old1', gid: 'stand', at: Date.now() - 60000, p: 2500 }];
      var old = XZ.shopBook('c0')[0] || {};
      return { n: n, keep: XZ.SHOP_KEEP, n2: n2, oldBy: old.by, oldSrc: old.src, oldN: old.n };
    })()`);
    ok('小票账封顶 SHOP_KEEP 张；坏条目就地清掉；老档条目兜底成 TA·store',
      cap.n === cap.keep && cap.n2 === cap.keep && cap.oldBy === 'ta' && cap.oldSrc === 'store' &&
      cap.oldN === '亚克力立牌', JSON.stringify(cap));

    /* ---------------- E. 我的店买 ＋ 网上下单 ---------------- */
    const meBuy = await ev(`(function(){
      var w = XZ.rpWallet('c0'); w.my = 50000; w.ta = 50000;
      var g = XZ.boxRoot('c0'); g.bought = []; g.orders = [];
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var e = XZ.storeBuyMe('c0', 'stand');
      var w2 = XZ.rpWallet('c0');
      var sys = chat.msgs.filter(function(m){ return m.from === 'system'; })[0] || {};
      var card = chat.msgs.filter(function(m){ return m.kind === 'shop'; })[0] || {};
      var ent = XZ.shopBook('c0')[0] || {};
      return { ok: !!e, ta: w2.ta, my: w2.my, sysTxt: sys.text || '',
        cardFrom: card.from, cardTag: card.shop && card.shop.tag, cardSrc: card.shop && card.shop.src,
        by: ent.by, src: ent.src, n: XZ.shopBook('c0').length };
    })()`);
    ok('我在店里买：扣我的钱、TA 的不动；system 行＋谷子卡（from me，tag「TA 的谷子」）；小票 by me',
      meBuy.ok && meBuy.my === 50000 - 2500 && meBuy.ta === 50000 &&
      meBuy.sysTxt.indexOf('在谷子店里挑了') >= 0 && meBuy.cardFrom === 'me' &&
      meBuy.cardTag === 'TA 的谷子' && meBuy.cardSrc === 'store' && meBuy.by === 'me',
      JSON.stringify(meBuy));

    const meOrder = await ev(`(function(){
      var w = XZ.rpWallet('c0'); w.my = 50000;
      var g = XZ.boxRoot('c0'); g.orders = []; g.bought = [];
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var o = XZ.onlineOrder('c0', 'ol-badge');
      var w2 = XZ.rpWallet('c0');
      var sys = chat.msgs[chat.msgs.length - 1] || {};
      var os = XZ.ordersOf('c0');
      return { ok: !!o, my: w2.my, price: o && o.p, src: o && o.src, by: o && o.by,
        status: o && o.status, arriveIn: o && (o.arriveAt - Date.now() > 0),
        n: os.length, txt: sys.text || '', inBook: XZ.shopBook('c0').length };
    })()`);
    ok('网上下单：付钱在先（下单那一刻扣款）、落订单 src online·by me·status go，还不到货不进小票账',
      meOrder.ok && meOrder.my === 50000 - 800 && meOrder.src === 'online' && meOrder.by === 'me' &&
      meOrder.status === 'go' && meOrder.arriveIn && meOrder.n === 1 &&
      meOrder.txt.indexOf('在网上下单了') >= 0 && meOrder.inBook === 0, JSON.stringify(meOrder));

    /* ---------------- F. 拆包裹 ---------------- */
    const openShip = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var o = XZ.ordersOf('c0')[0];
      var early = XZ.orderOpen('c0', o.id);            /* 没到点：拆不成 */
      o.arriveAt = Date.now() - 1000;                  /* 到点 */
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var e = XZ.orderOpen('c0', o.id);
      var sys = chat.msgs.filter(function(m){ return m.from === 'system'; })[0] || {};
      var card = chat.msgs.filter(function(m){ return m.kind === 'shop'; })[0] || {};
      var ent = XZ.shopBook('c0')[0] || {};
      return { early: early, ok: !!e, left: XZ.ordersOf('c0').length,
        sysTxt: sys.text || '', cardFrom: card.from, cardSrc: card.shop && card.shop.src,
        by: ent.by, src: ent.src, gid: ent.gid };
    })()`);
    ok('拆包裹：没到点拆不成（反向）；到点拆开＝订单出列＋system「包裹到了」＋卡＋小票（src online·by me）',
      openShip.early === null && openShip.ok && openShip.left === 0 &&
      openShip.sysTxt.indexOf('包裹到了') >= 0 && openShip.cardFrom === 'me' &&
      openShip.cardSrc === 'online' && openShip.by === 'me' && openShip.src === 'online' &&
      openShip.gid === 'ol-badge', JSON.stringify(openShip));

    /* ---------------- G. 定制 ---------------- */
    const meCustom = await ev(`(function(){
      var w = XZ.rpWallet('c0'); w.my = 50000;
      var g = XZ.boxRoot('c0'); g.orders = []; g.bought = [];
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var none = XZ.customOrder('c0', '徽章', '   ');            /* 空要求不给下 */
      var o = XZ.customOrder('c0', '徽章', '印一句今天也要好好的');
      var w2 = XZ.rpWallet('c0');
      var fee = XZ.customFeeOf('徽章');
      var sys = chat.msgs[chat.msgs.length - 1] || {};
      var os = XZ.ordersOf('c0');
      o.arriveAt = Date.now() - 1000;
      var e = XZ.orderOpen('c0', o.id);
      var card = chat.msgs.filter(function(m){ return m.kind === 'shop'; })[0] || {};
      var ent = XZ.shopBook('c0')[0] || {};
      return { none: none, ok: !!o, my: w2.my, fee: fee, p: o && o.p,
        spec: o && o.spec, os: os.length, sysTxt: sys.text || '',
        cardSpec: card.shop && card.shop.spec, entSpec: ent.spec,
        src: ent.src, by: ent.by, left: XZ.ordersOf('c0').length };
    })()`);
    ok('定制：要求必填（空白不给下，反向）；制作费＝默认价×2，下单扣款落订单',
      meCustom.none === null && meCustom.ok && meCustom.p === meCustom.fee &&
      meCustom.my === 50000 - meCustom.fee && meCustom.os === 1 &&
      meCustom.sysTxt.indexOf('定制') >= 0, JSON.stringify(meCustom));
    ok('取成品：小票带 spec（src custom·by me）、卡上的 spec 就是那句话、订单出列',
      meCustom.entSpec === '印一句今天也要好好的' && meCustom.cardSpec === '印一句今天也要好好的' &&
      meCustom.src === 'custom' && meCustom.by === 'me' && meCustom.left === 0,
      JSON.stringify(meCustom));

    /* ---------------- H. TA 网购/定制钟（buyTick） ---------------- */
    const seedT = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      g.orders = []; g.bought = [];
      delete g.onlineNextAt; delete g.customNextAt;
      var w = XZ.rpWallet('c0'); w.ta = 100000;
      XZ.buyTick();
      var now = Date.now();
      return { on: Math.round((g.onlineNextAt - now) / 60000),
        cu: Math.round((g.customNextAt - now) / 60000),
        os: XZ.ordersOf('c0').length };
    })()`);
    ok('buyTick 首拍只排期：网购 40~90 分钟、定制 60~120 分钟后才动，一进站不下单',
      seedT.on >= 39 && seedT.on <= 91 && seedT.cu >= 59 && seedT.cu <= 121 && seedT.os === 0,
      JSON.stringify(seedT));

    const taOrder = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var w = XZ.rpWallet('c0'); w.ta = 100000;
      g.onlineNextAt = Date.now() - 1000;
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      XZ.buyTick();
      var os = XZ.ordersOf('c0').filter(function(o){ return o.by === 'ta' && o.src === 'online'; });
      var w2 = XZ.rpWallet('c0');
      var sys = chat.msgs[chat.msgs.length - 1] || {};
      var o = os[0] || {};
      return { os: os.length, by: o.by, price: o.p, ta: w2.ta,
        notYet: XZ.orderOpen === null ? 0 : (Date.now() < o.arriveAt),
        txt: sys.text || '', next: g.onlineNextAt > Date.now() };
    })()`);
    ok('TA 到点网上下单：扣 TA 自己的钱、system 写「是你的谷子」，包裹没到不拆',
      taOrder.os === 1 && taOrder.by === 'ta' && taOrder.ta < 100000 &&
      taOrder.txt.indexOf('是你的谷子') >= 0 && taOrder.notYet && taOrder.next,
      JSON.stringify(taOrder));

    const taUnbox = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var os = XZ.ordersOf('c0').filter(function(o){ return o.by === 'ta' && o.src === 'online'; });
      var o = os[0];
      var gd = XZ.goodsOf(o.gid);
      o.arriveAt = Date.now() - 1000;
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      XZ.buyTick();
      var sys = chat.msgs.filter(function(m){ return m.from === 'system'; })[0] || {};
      var card = chat.msgs.filter(function(m){ return m.kind === 'shop'; })[0] || {};
      var ent = XZ.shopBook('c0')[0] || {};
      return { left: XZ.ordersOf('c0').length, sysTxt: sys.text || '',
        cardFrom: card.from, cardTag: card.shop && card.shop.tag, cardNote: card.shop && card.shop.note,
        by: ent.by, src: ent.src, gid: ent.gid, noteOk: card.shop && card.shop.note === gd.note };
    })()`);
    ok('TA 的包裹到点自己拆：订单出列、system「印的是你」、卡 from ta·tag「你的谷子」带 goods note、小票 by ta',
      taUnbox.left === 0 && taUnbox.sysTxt.indexOf('印的是你') >= 0 &&
      taUnbox.cardFrom === 'ta' && taUnbox.cardTag === '你的谷子' && taUnbox.noteOk &&
      taUnbox.by === 'ta' && taUnbox.src === 'online', JSON.stringify(taUnbox));

    const taCustom = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var w = XZ.rpWallet('c0'); w.ta = 100000;
      g.customNextAt = Date.now() - 1000;
      XZ.buyTick();
      var os = XZ.ordersOf('c0').filter(function(o){ return o.by === 'ta' && o.src === 'custom'; });
      var o = os[0] || {};
      var fee = o.p;
      var w2 = XZ.rpWallet('c0');
      var specInPool = XZ.TA_CUSTOM_SPECS.indexOf(o.spec || '') >= 0;
      o.arriveAt = Date.now() - 1000;
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      XZ.buyTick();
      var sys = chat.msgs.filter(function(m){ return m.from === 'system'; })[0] || {};
      var card = chat.msgs.filter(function(m){ return m.kind === 'shop'; })[0] || {};
      var ent = XZ.shopBook('c0')[0] || {};
      return { os: os.length, fee: fee, ta: w2.ta, specInPool: specInPool,
        sysTxt: sys.text || '', cardSpec: card.shop && card.shop.spec,
        by: ent.by, src: ent.src, left: XZ.ordersOf('c0').length };
    })()`);
    ok('TA 定制：到点下单扣 TA 的钱、要求来自 TA_CUSTOM_SPECS（TA 的声音）；做好了自己取，卡带 spec',
      taCustom.os === 1 && taCustom.fee > 0 && taCustom.ta < 100000 && taCustom.specInPool &&
      taCustom.sysTxt.indexOf('TA 的定制做好了') >= 0 && taCustom.cardSpec &&
      taCustom.by === 'ta' && taCustom.src === 'custom' && taCustom.left === 0,
      JSON.stringify(taCustom));

    const nightT = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var old = XZ.nightOn;
      XZ.nightOn = function(){ return true; };
      var b0 = XZ.shopBook('c0').length;
      var w = XZ.rpWallet('c0'); w.ta = 100000;
      g.onlineNextAt = Date.now() - 1000;
      g.customNextAt = Date.now() - 1000;
      XZ.buyTick();
      var b1 = XZ.shopBook('c0').length;
      var os1 = XZ.ordersOf('c0').filter(function(o){ return o.by === 'ta'; }).length;
      XZ.nightOn = function(){ return false; };
      g.onlineNextAt = Date.now() - 1000;
      XZ.buyTick();
      var os2 = XZ.ordersOf('c0').filter(function(o){ return o.by === 'ta'; }).length;
      XZ.nightOn = old;
      return { nightBought: b1 - b0, nightOs: os1, dayOs: os2 - os1 };
    })()`);
    ok('夜里 TA 不下单也不拆包裹（订单不动）；白天照走（反向对照）',
      nightT.nightBought === 0 && nightT.nightOs === 0 && nightT.dayOs === 1, JSON.stringify(nightT));

    const gateT = await ev(`(function(){
      XZ.permSet('shop', false);
      var g = XZ.boxRoot('c0');
      var w = XZ.rpWallet('c0'); w.ta = 100000;
      var b0 = XZ.shopBook('c0').length;
      g.shopNextAt = Date.now() - 1000;
      g.onlineNextAt = Date.now() - 1000;
      XZ.shopTick(); XZ.buyTick();
      var b1 = XZ.shopBook('c0').length;
      XZ.permSet('shop', true);
      g.shopNextAt = Date.now() - 1000;
      XZ.shopTick();
      var b2 = XZ.shopBook('c0').length;
      return { off: b1 - b0, on: b2 - b1 };
    })()`);
    ok('权限「TA 自己去买周边」关着：逛店/网购/定制全停；开着照买（反向对照）',
      gateT.off === 0 && gateT.on === 1, JSON.stringify(gateT));

    /* ---------------- K. 页面：七枚页签与三块新面板 ---------------- */
    await nav('#/box', '.bpage');
    const pageInfo = await ev(`(function(){
      var tabs = [].map.call(document.querySelectorAll('#bxTags button'), function(b){ return b.getAttribute('data-t'); });
      var storeTab = document.querySelector('#bxTags [data-t="store"]');
      var pane = document.querySelector('.bx-pane[data-p="store"]');
      var books = [].map.call(document.querySelectorAll('#bxBookTabs button'), function(b){ return b.getAttribute('data-t'); });
      return { tabs: tabs, books: books, title: (document.querySelector('.tb-title')||{}).textContent,
        paneShown: !!pane && !pane.hidden,
        cabBtn: document.querySelectorAll('.bpage [data-act="cab"]').length };
    })()`);
    ok('周边页顶部四条渠道＋账本，账本内三册，标题是「周边」',
      pageInfo.tabs.join(',') === 'store,kuji,online,custom,books' &&
      pageInfo.books.join(',') === 'ta,me,junk' && pageInfo.title === '周边',
      JSON.stringify(pageInfo));
    ok('页内不再有「柜子」钮（入口在抽屉顶栏那枚展柜）；默认落在逛店面板',
      pageInfo.cabBtn === 0 && pageInfo.paneShown, JSON.stringify(pageInfo));

    const shelf = await ev(`(function(){
      var goods = document.querySelectorAll('#bxStoreZone .bx-good');
      var shelves = document.querySelectorAll('#bxStoreZone .bx-shelf').length;
      var first = goods[0];
      var grid = document.querySelector('#bxStoreZone .bx-goods');
      var stage = first && first.querySelector('.bx-good-stage');
      return { n: goods.length, shelves: shelves,
        cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 0,
        stageW: stage ? Math.round(stage.getBoundingClientRect().width) : 0,
        hasName: first && !!first.querySelector('.bj-nm'), hasPrice: first && !!first.querySelector('.bj-n'),
        hasArt: first && !!first.querySelector('.goods-art svg'),
        meta: first && first.querySelector('.bx-good-meta') ? first.querySelector('.bx-good-meta').textContent : '',
        action: first && first.querySelector('.bx-good-plus') ? first.querySelector('.bx-good-plus').textContent : '' };
    })()`);
    ok('货架按类目分组陈列，两列大图，件数＝店池件数，每格有名字与价＋一幅默认图',
      shelf.n === (await ev('XZ.SHOP_GOODS.length')) && shelf.shelves > 0 && shelf.cols === 2 &&
      shelf.stageW >= 120 && shelf.hasName && shelf.hasPrice && shelf.hasArt, JSON.stringify(shelf));
    ok('货卡露一句商品原句，动作明确写「查看」而不是像加购的加号',
      !!shelf.meta && shelf.action === '查看', JSON.stringify({ meta: shelf.meta, action: shelf.action }));

    const shopFind = await ev(`(function(){
      var z = document.querySelector('#bxStoreZone');
      var input = z.querySelector('[data-shop-search]');
      input.value = '立牌'; input.dispatchEvent(new Event('input',{bubbles:true}));
      var searched = z.querySelectorAll('.bx-good').length;
      z.querySelector('[data-shop-reset]').click();
      var sort = z.querySelector('[data-shop-sort]');
      sort.value = 'priceAsc'; sort.dispatchEvent(new Event('change',{bubbles:true}));
      var prices = [].map.call(z.querySelector('.bx-goods').querySelectorAll('.bj-n'), function(e){
        return parseFloat(e.textContent.replace(/[^0-9.]/g,'')) || 0;
      });
      var sorted = prices.every(function(v,i){ return i===0 || prices[i-1] <= v; });
      z.querySelector('[data-shop-reset]').click();
      return { searched: searched, sorted: sorted, prices: prices };
    })()`);
    ok('店内搜索与价格排序当场生效，不重画顶部工具', shopFind.searched >= 1 && shopFind.sorted,
      JSON.stringify(shopFind));

    const shopFav = await ev(`(function(){
      var z = document.querySelector('#bxStoreZone');
      z.querySelector('[data-buy="stand"]').click();
      var fav = document.querySelector('[data-shop-fav]');
      fav.click();
      var on = XZ.shopFavOn('c0','stand');
      XZ.closeSheet();
      z.querySelector('[data-shop-state="fav"]').click();
      var n = z.querySelectorAll('.bx-good').length;
      z.querySelector('[data-shop-reset]').click();
      return { on: on, n: n };
    })()`);
    ok('商品详情可收藏，收藏筛选只留下这一位收藏的谷子', shopFav.on && shopFav.n >= 1,
      JSON.stringify(shopFav));

    const restockAlert = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var target = XZ.STORE_MORE.find(function(x){ return x.id !== g.storeNow; });
      var other = XZ.STORE_MORE.find(function(x){ return x.id !== target.id; });
      XZ.shopFavToggle('c0', target.id);
      XZ.shopAlertToggle('c0', target.id);
      g.storeNow = other.id; g.storeNextAt = Date.now()-1000;
      var rnd = Math.random; Math.random = function(){ return 0; };
      XZ.storeRestockTick();
      Math.random = rnd;
      var msgs = XZ.chat('c0').msgs || [];
      var last = msgs[msgs.length-1] || {};
      return { alert: XZ.shopAlertOn('c0',target.id), now: g.storeNow, target: target.id,
        text: last.text || '', hit: String(last.text||'').indexOf('你留意') >= 0 };
    })()`);
    ok('收藏的限定款开启提醒后，补货钟上架时落专属提醒', restockAlert.alert &&
      restockAlert.now === restockAlert.target && restockAlert.hit, JSON.stringify(restockAlert));

    const stockQueue = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var target = XZ.STORE_MORE[0], other = XZ.STORE_MORE[1];
      XZ.rpWallet('c0').my = 100000;
      g.storeNow = target.id; g.storeStock[target.id] = 1; g.notices = [];
      var first = XZ.storeBuyMe('c0', target.id);
      var sold = XZ.storeSoldOut('c0', target.id);
      var blocked = XZ.storeBuyMe('c0', target.id);
      XZ.shopQueueToggle('c0', target.id);
      var queued = XZ.shopQueueOn('c0', target.id);
      g.storeNow = other.id; g.storeNextAt = Date.now()-1000;
      var rnd = Math.random; Math.random = function(){ return 0; };
      XZ.storeRestockTick();
      Math.random = rnd;
      var notice = XZ.shopNotices('c0').filter(function(n){return n.type==='restock'&&n.gid===target.id;})[0];
      return { first: !!first, sold: sold, blocked: blocked===null, queued: queued,
        leftQueue: XZ.shopQueueOn('c0', target.id), now: g.storeNow, target: target.id,
        stock: XZ.storeStockOf('c0', target.id), notice: !!notice, unread: XZ.shopNoticeUnread('c0') };
    })()`);
    ok('限定款按余量购买、售罄拦截，补货队列到期出队并写入通知中心',
      stockQueue.first && stockQueue.sold && stockQueue.blocked && stockQueue.queued &&
      !stockQueue.leftQueue && stockQueue.now === stockQueue.target && stockQueue.stock >= 2 &&
      stockQueue.notice && stockQueue.unread >= 1, JSON.stringify(stockQueue));

    const buyFlow = await ev(`(function(){
      var b = document.querySelector('#bxStoreZone [data-buy="stand"]');
      b.click();
      var detail = document.querySelector('.shop-detail');
      var go = detail && detail.querySelector('[data-shop-buy]');
      if (go) go.click();
      var cf = document.querySelector('.confirm');
      var txt = cf ? cf.querySelector('h3').textContent : '';
      var okBtn = cf && cf.querySelector('[data-r="1"]');
      if (okBtn) okBtn.click();
      return { hadDetail: !!detail, had: !!cf, title: txt };
    })()`);
    await sleep(300);
    const buyFlow2 = await ev(`(function(){
      var n = XZ.shopBook('c0').filter(function(e){ return e.by === 'me' && e.src === 'store'; }).length;
      var card = document.querySelector('#bxStoreZone [data-buy="stand"]');
      var meta = card && card.querySelector('.bx-good-meta');
      return { n: n, owned: !!meta && meta.classList.contains('is-owned') && meta.textContent.indexOf('已拥有') >= 0 };
    })()`);
    ok('点货架一件→商品详情→购买确认→确认＝落一张我买的小票',
      buyFlow.hadDetail && buyFlow.had && buyFlow.title.indexOf('买下') >= 0 && buyFlow2.n >= 1,
      JSON.stringify({ step1: buyFlow, step2: buyFlow2 }));
    ok('买过的货卡当场换成「已拥有」状态', buyFlow2.owned, JSON.stringify(buyFlow2));

    const artBook = await ev(`(function(){
      var b = document.querySelector('#bxStoreZone [data-arts]');
      if (!b) return { had: false };
      b.click();
      var s = document.querySelectorAll('.ov .sheet');
      var sh = s[s.length - 1];
      var cells = sh ? sh.querySelectorAll('.bx-artcell') : [];
      var svg = sh ? sh.querySelectorAll('.bx-artcell svg').length : 0;
      return { had: true, title: sh ? sh.querySelector('.sheet-hd b').textContent : '',
        cells: cells.length, svg: svg };
    })()`);
    ok('「谷子图鉴」开层：店＋网店＋补货池每件一格、每格都画着默认彩色图',
      artBook.had && artBook.title === '谷子图鉴' &&
      artBook.cells === (await ev('XZ.SHOP_GOODS.length + XZ.ONLINE_GOODS.length + (XZ.STORE_MORE||[]).length')) &&
      artBook.svg === artBook.cells,
      JSON.stringify(artBook));
    await ev(`(function(){ var b=document.querySelector('.ov:last-of-type .sheet-back, .sheet-back'); if(b) b.click(); return 1; })()`);
    await sleep(250);

    /* 自传图落到页面上：给「纸雕灯」塞一枚假钥匙再刷页面——货架里那件画成 img[data-media] */
    const artUser = await ev(`(async function(){
      /* 塞真字节：假钥匙水合会落成「图不见了」，量到的就不是图了 */
      await XZ.idbSet('img-lamp-art', 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="#8aa5b8"/></svg>'));
      XZ.shopArtSet('lamp', 'img-lamp-art');
      XZ.touch();
      return 1;
    })()`);
    await sleep(250);
    const artUser2 = await ev(`(function(){
      var lamp = document.querySelector('#bxStoreZone [data-buy="lamp"]');
      var isImg = lamp && lamp.querySelector('img[data-media="img-lamp-art"]');
      /* 点开图鉴，那一格标「自定」 */
      var b = document.querySelector('#bxStoreZone [data-arts]');
      b.click();
      var ss = document.querySelectorAll('.ov .sheet');
      var sh = ss[ss.length - 1];
      var cell = sh.querySelector('[data-art="lamp"]');
      var marked = cell && cell.classList.contains('custom') && !!cell.querySelector('.bx-artmark');
      var img = cell && !!cell.querySelector('img[data-media="img-lamp-art"]');
      if (sh) { var bk = sh.querySelector('.sheet-back'); if (bk) bk.click(); }
      XZ.shopArtDel('lamp');
      return { isImg: !!isImg, marked: marked, img: img };
    })()`);
    ok('自传图全站跟随：货架那件画成 img；图鉴格标「自定」；撤掉回默认（反向对照含在 set/del 往返里）',
      artUser === 1 && artUser2.isImg && artUser2.marked && artUser2.img, JSON.stringify(artUser2));

    await ev(`XZ.touch()`); await sleep(200);
    const onlinePane = await ev(`(function(){
      document.querySelector('#bxTags [data-t="online"]').click();
      var z = document.querySelector('#bxOnlineZone');
      var rows = z.querySelectorAll('.bx-cat-row').length;
      var ol = z.querySelectorAll('.bx-ol').length;
      var pkg = z.querySelectorAll('.bx-ord').length;
      return { rows: rows, ol: ol, pkg: pkg, z: z.textContent.indexOf('线上限定') >= 0 };
    })()`);
    ok('线上面板：目录行数＝网店件数、「线上限定」签在、我的在途包裹行在',
      onlinePane.rows === (await ev('XZ.ONLINE_GOODS.length')) && onlinePane.ol >= 2 &&
      onlinePane.pkg >= 1, JSON.stringify(onlinePane));

    const orderNotice = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      g.onlineNextAt = Date.now()+3600000; g.customNextAt = Date.now()+3600000;
      var night = XZ.nightOn; XZ.nightOn = function(){ return false; };
      var o = XZ.onlineOrder('c0','ol-stick'); o.arriveAt = Date.now()-1000;
      XZ.buyTick(); XZ.nightOn = night;
      var n = XZ.shopNotices('c0').filter(function(x){return x.type==='order'&&x.oid===o.id;})[0];
      return { had: !!n, read: n && n.read, title: n && n.title };
    })()`);
    ok('我的订单到货时写入一条未读到货通知', orderNotice.had && !orderNotice.read,
      JSON.stringify(orderNotice));
    await ev(`location.hash='#/box/notices';true`); await sleep(500);
    const noticePage = await ev(`(function(){
      var cards = document.querySelectorAll('.notice-card').length;
      var stamp = document.querySelector('.gp-stamp');
      var before = stamp ? stamp.textContent : '';
      var b = document.querySelector('[data-notice-readall]'); if(b)b.click();
      var stamp2 = document.querySelector('.gp-stamp');
      var after = stamp2 ? stamp2.textContent : '';
      return { cards: cards, before: before, after: after, has: !!document.querySelector('.bp-notices'),
        stage: document.querySelector('#stage').innerText.slice(0,120) };
    })()`);
    ok('周边消息独立成页，能看全部消息并一键全部已读',
      noticePage.cards >= 1 && noticePage.before.indexOf('0 条') < 0 &&
      noticePage.after.indexOf('0 条') >= 0, JSON.stringify(noticePage));
    await ev(`location.hash='#/box';true`); await sleep(450);
    await ev(`document.querySelector('#bxTags [data-t="online"]').click();true`); await sleep(200);

    const cartFlow = await ev(`(function(){
      var z = document.querySelector('#bxOnlineZone');
      z.querySelector('[data-cart-plus="ol-badge"]').click();
      z.querySelector('[data-cart-plus="ol-badge"]').click();
      z.querySelector('[data-cart-plus="ol-stick"]').click();
      var before = { qty: XZ.shopCartList('c0').reduce(function(s,x){return s+x.q;},0),
        total: XZ.shopCartTotal('c0') };
      z.querySelector('[data-cart-checkout]').click();
      var ok = document.querySelector('.confirm [data-r="1"]'); if(ok) ok.click();
      return { before: before };
    })()`);
    await sleep(250);
    const cartOrder = await ev(`(function(){
      var order = XZ.ordersOf('c0').filter(function(o){return o.by==='me'&&o.src==='online'&&o.items;})[0];
      return { order: order, cart: XZ.shopCartList('c0').length };
    })()`);
    const orderDetail = await ev(`(function(){
      var o = XZ.ordersOf('c0').filter(function(x){return x.by==='me'&&x.src==='online'&&x.items;})[0];
      var b = document.querySelector('[data-order-detail="'+o.id+'"]'); if(b)b.click();
      var sh = document.querySelector('.order-detail');
      var out = { had: !!sh, items: sh ? sh.querySelectorAll('.order-detail-item').length : 0 };
      if(sh){var back=sh.closest('.sheet').querySelector('.sheet-back');if(back)back.click();}
      o.arriveAt = Date.now()-1000; XZ.touch();
      return out;
    })()`);
    await sleep(250);
    const mergedOpen = await ev(`(function(){
      var o = XZ.ordersOf('c0').filter(function(x){return x.by==='me'&&x.src==='online'&&x.items;})[0];
      var before = XZ.shopBook('c0').length;
      var b = document.querySelector('[data-open="'+o.id+'"]'); if(b)b.click();
      return { before: before, after: XZ.shopBook('c0').length, left: XZ.ordersOf('c0').filter(function(x){return x.id===o.id;}).length };
    })()`);
    ok('网购购物车合并下单、订单详情列齐商品，到货一次拆出多张小票',
      cartFlow.before.qty === 3 && cartFlow.before.total === 2400 && cartOrder.order &&
      cartOrder.order.items.length === 3 && cartOrder.order.p === 2400 && cartOrder.cart === 0 && orderDetail.had &&
      orderDetail.items === 3 && mergedOpen.after === mergedOpen.before + 3 && mergedOpen.left === 0,
      JSON.stringify({cart:cartFlow,order:cartOrder.order,detail:orderDetail,open:mergedOpen}));

    /* 造一枚「我的、到点」的网上订单（内核测试里那一单已经拆掉了），刷一遍页面再看钮 */
    const seedReady = await ev(`(function(){
      var o = XZ.onlineOrder('c0', 'ol-stick');
      o.arriveAt = Date.now() - 1000;
      XZ.touch();
      return { ok: !!o };
    })()`);
    await sleep(250);
    const openBtn = await ev(`(function(){
      var z = document.querySelector('#bxOnlineZone');
      var btn = z.querySelector('[data-open]');
      if (!btn) return { had: false };
      var book0 = XZ.shopBook('c0').length;
      btn.click();
      return { had: true, label: btn.textContent, book0: book0,
        book1: XZ.shopBook('c0').length };
    })()`);
    ok('到点的包裹出「拆包裹」钮，点了落成小票（账 +1）',
      seedReady.ok && openBtn.had && openBtn.label.indexOf('拆包裹') >= 0 &&
      openBtn.book1 === openBtn.book0 + 1, JSON.stringify({ seed: seedReady, btn: openBtn }));

    const customPane = await ev(`(function(){
      document.querySelector('#bxTags [data-t="custom"]').click();
      var z = document.querySelector('#bxCustomZone');
      var inp = z.querySelector('#cuSpec');
      var go = z.querySelector('#cuGo');
      go.click();                                   /* 空要求：不给下 */
      var fee0 = (z.querySelector('#cuFee')||{}).textContent || '';
      var chip = z.querySelector('[data-cat="PET色纸"]');
      if (chip) chip.click();
      var fee1 = (z.querySelector('#cuFee')||{}).textContent || '';
      return { hasForm: !!inp && !!go,
        emptyBlocked: XZ.ordersOf('c0').filter(function(o){ return o.by === 'me' && o.src === 'custom'; }).length === 0,
        fee0Has: fee0.indexOf('制作费') >= 0, feeChanged: fee0 !== fee1 };
    })()`);
    ok('定制面板：表单在；空要求点「下单定制」被拦下（反向）；切品类报价跟着变',
      customPane.hasForm && customPane.emptyBlocked && customPane.fee0Has && customPane.feeChanged,
      JSON.stringify(customPane));

    const customFlow = await ev(`(function(){
      var z = document.querySelector('#bxCustomZone');
      var inp = z.querySelector('#cuSpec');
      inp.value = '印上一枚小月亮';
      z.querySelector('#cuGo').click();
      var os = XZ.ordersOf('c0').filter(function(o){ return o.by === 'me' && o.src === 'custom'; });
      var o = os[0];
      o.arriveAt = Date.now() - 1000;
      XZ.touch();
      return { os: os.length, spec: o && o.spec, fee: o && o.p };
    })()`);
    await sleep(200);
    const customPick = await ev(`(function(){
      var z = document.querySelector('#bxCustomZone');
      var btn = z.querySelector('[data-open]');
      if (!btn) return { had: false };
      btn.click();
      var ent = XZ.shopBook('c0')[0] || {};
      return { had: true, label: btn.textContent, spec: ent.spec, src: ent.src };
    })()`);
    ok('定制流程走通：下单落单（spec 进单）→到点出「取成品」→点了小票带 spec',
      customFlow.os === 1 && customFlow.spec === '印上一枚小月亮' &&
      customPick.had && customPick.label.indexOf('取成品') >= 0 &&
      customPick.spec === '印上一枚小月亮' && customPick.src === 'custom',
      JSON.stringify({ flow: customFlow, pick: customPick }));

    /* 聊天里的谷子卡：kind 'shop' 渲染成收藏票根（左图右文＋撕口＋编号） */
    await nav('#/home', '.view.cx');
    const chatCard = await ev(`(function(){
      var el = document.querySelector('.box-card.shop-card');
      if (!el) return { had: false };
      var t = el.textContent;
      var art = el.querySelector('.shop-stub-art');
      var copy = el.querySelector('.shop-stub-copy');
      return { had: true, stub: !!el.classList.contains('shop-stub'),
        split: !!art && !!copy && getComputedStyle(el).display === 'grid',
        no: /COLLECTION · \\d{3}/.test(t),
        tag: t.indexOf('TA 的谷子') >= 0 || t.indexOf('你的谷子') >= 0,
        src: t.indexOf('店里买的') >= 0 || t.indexOf('网上买的') >= 0 || t.indexOf('定制的') >= 0,
        art: !!el.querySelector('.goods-art svg') || !!el.querySelector('.goods-art img') ||
             !!el.querySelector('.goods-art.plain'),
        empty: el.querySelectorAll('.img-missing').length };
    })()`);
    ok('聊天里的谷子卡：收藏票根左图右文、稳定编号、tag＋来路行＋默认图，不是「图不见了」',
      chatCard.had && chatCard.stub && chatCard.split && chatCard.no && chatCard.tag && chatCard.src && chatCard.art && chatCard.empty === 0, JSON.stringify(chatCard));

    /* ---------------- L2. 端盒／本期限定／预定款（2026-11-21 查资料回填） ---------------- */
    const buyAll = await ev(`(function(){
      XZ.data.boxPool = [];
      [0,1,2,3,4].forEach(function(i){
        XZ.boxAdd({ name: '赏' + i, own: 'ta', cat: '明信片', p: 1000 + i * 100 });
      });
      var w = XZ.rpWallet('c0'); w.my = 100000;
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var left0 = XZ.boxRoot('c0').left;
      var r = XZ.boxBuyAll('c0', 'me');
      var w2 = XZ.rpWallet('c0');
      var sys = chat.msgs.filter(function(m){ return m.from === 'system'; })[0] || {};
      var cards = chat.msgs.filter(function(m){ return m.kind === 'box'; }).length;
      var avail = XZ.boxAvail('ta').length;
      var empty = XZ.boxBuyAll('c0', 'me');
      return { n: r && r.got.length, total: r && r.total,
        leftUnchanged: XZ.boxRoot('c0').left === left0,
        paid: w2.my, cards: cards, availEmpty: avail === 0,
        emptyNull: empty === null, sysTxt: sys.text || '' };
    })()`);
    ok('端盒：剩下的整包搬走（额度不动、照价付款、每枚落卡、盒空落战果；反向：盒空返回 null）',
      buyAll.n === 5 && buyAll.total === 6000 && buyAll.leftUnchanged &&
      buyAll.paid === 100000 - 6000 && buyAll.cards >= 5 && buyAll.availEmpty &&
      buyAll.emptyNull && buyAll.sysTxt.indexOf('端盒') >= 0, JSON.stringify(buyAll));

    const restock = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      delete g.storeNextAt;
      XZ.storeRestockTick();
      var now = Date.now();
      var seeded = Math.round((g.storeNextAt - now) / 60000);
      g.storeNextAt = now - 1000;
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      XZ.storeRestockTick();
      var it = XZ.storeNowGoods('c0');
      var sys = chat.msgs[chat.msgs.length - 1] || {};
      return { seededMin: seeded, gid: it && it.id,
        inPool: it && !!XZ.STORE_MORE.some(function(x){ return x.id === it.id; }),
        txt: sys.text || '', next: g.storeNextAt > now };
    })()`);
    ok('店里补货：首拍只排期（40~90 分钟）；到点从补货池上「本期限定」＋ system 门铃',
      restock.seededMin >= 39 && restock.seededMin <= 91 && restock.inPool &&
      restock.txt.indexOf('本期限定') >= 0 && restock.next, JSON.stringify(restock));

    const limBuy = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var it = XZ.storeNowGoods('c0');
      var w = XZ.rpWallet('c0'); w.my = 100000; w.ta = 100000;
      var oldNight = XZ.nightOn; XZ.nightOn = function(){ return false; };
      XZ.data.chat = XZ.data.chat || {};
      var chat = XZ.chat('c0'); chat.msgs = [];
      var e = XZ.storeBuyMe('c0', it.id);
      /* 换期就买不成（反向对照：现货售罄→等补货） */
      var other = XZ.STORE_MORE.filter(function(x){ return x.id !== it.id; })[0];
      var blocked = XZ.storeBuyMe('c0', other.id);
      /* TA 赶限定：把随机钉在 0.01 → 三成概率那支必中 */
      var _r = Math.random; Math.random = function(){ return 0.01; };
      g.shopNextAt = Date.now() - 1000;
      XZ.shopTick();
      Math.random = _r;
      XZ.nightOn = oldNight;
      var taLast = XZ.shopBook('c0')[0] || {};
      return { ok: !!e, gid: e && e.gid, blockedNull: blocked === null,
        taGid: taLast.gid, taBy: taLast.by };
    })()`);
    ok('本期限定：挂着买得成、换期买不成（反向）；TA 赶限定（概率那支钉中限定）',
      limBuy.ok && limBuy.gid === restock.gid && limBuy.blockedNull &&
      limBuy.taGid === restock.gid && limBuy.taBy === 'ta', JSON.stringify(limBuy));

    const preOrder = await ev(`(function(){
      var g = XZ.boxRoot('c0'); g.orders = [];
      var w = XZ.rpWallet('c0'); w.my = 100000;
      var gd = XZ.goodsOf('ol-doll');
      var o = XZ.onlineOrder('c0', 'ol-doll');
      var hrs = o ? (o.arriveAt - o.at) / 3600000 : 0;
      var os = XZ.ordersOf('c0');
      return { pre: gd && gd.pre === 1, ok: !!o, preOrder: o && o.pre,
        hrs: Math.round(hrs * 10) / 10, os: os.length };
    })()`);
    ok('预定款：ol-doll 标 pre、下单走预定档（3~5 小时后发货，限时受注口径）',
      preOrder.pre && preOrder.ok && preOrder.preOrder &&
      preOrder.hrs >= 2.9 && preOrder.hrs <= 5.1, JSON.stringify(preOrder));

    /* 页面侧：限定格挂着就能买；端盒钮在盒里余量够时露出来 */
    await nav('#/box', '.bpage');
    const limCell = await ev(`(function(){
      XZ.touch();
      return { lim: !!document.querySelector('#bxStoreZone .bx-limrow'),
        mark: (document.querySelector('#bxStoreZone .bx-lim-mark') || {}).textContent || '',
        state: (document.querySelector('#bxStoreZone .bx-lim-main span') || {}).textContent || '',
        buy: !!document.querySelector('#bxStoreZone [data-buy]') };
    })()`);
    ok('店里补货页面侧：货架顶上挂「本期限定」精选位，有限定或售罄状态',
      limCell.lim && (limCell.mark === '限定' || limCell.mark === '售罄') && limCell.buy, JSON.stringify(limCell));
    ok('限定款把剩余库存或售罄写在明面上',
      /仅剩 \d+ 件|已售罄/.test(limCell.state), JSON.stringify(limCell));

    const buyAllBtn = await ev(`(function(){
      [0,1,2].forEach(function(i){
        XZ.boxAdd({ name: '补' + i, own: 'ta', cat: '明信片', p: 800 });
      });
      XZ.touch();
      document.querySelector('#bxTags [data-t="kuji"]').click();
      var b = document.querySelector('#bxBuyAll');
      return { had: !!b, hidden: b && b.hidden, label: b ? b.textContent : '' };
    })()`);
    ok('端盒钮：盒里余量 ≥3 时露出来（照价总账写进钮上）',
      buyAllBtn.had && buyAllBtn.hidden === false &&
      buyAllBtn.label.indexOf('端盒') >= 0 && buyAllBtn.label.indexOf('3 枚') >= 0,
      JSON.stringify(buyAllBtn));

    /* ---------------- L. 抽屉入口（v189 起顶栏那排图标已收进列表） ---------------- */
    const drawer = await ev(`(function(){
      XZ.openDrawer();
      var d = document.querySelector('.drawer');
      var bar = d.scrollWidth + '/' + d.clientWidth;
      return { list: !!d.querySelector('.drawer-list'), bar: bar,
        n: d.querySelectorAll('.drawer-item').length };
    })()`);
    ok('抽屉列表在场、入口齐全且不横向溢出',
      drawer.list && drawer.n >= 6 && drawer.bar.split('/')[0] === drawer.bar.split('/')[1], JSON.stringify(drawer));

    /* v189 起「周边／展柜」从抽屉挪进联系人主页 .pf-play-b，别再按抽屉 data-k 找。 */
    const goBox = await ev(`(async function(){
      XZ.go('profile');
      await new Promise(function (r) { setTimeout(r, 320); });
      var p = document.querySelector('.pf-play-b[data-k="box"]');
      if (!p) return { hash: location.hash, missing: true };
      p.click();
      await new Promise(function (r) { setTimeout(r, 280); });
      return { hash: location.hash, drawer: !!document.querySelector('.drawer-ov') };
    })()`);
    await sleep(600);
    ok('从主页点「周边」跳 #/box', goBox.hash === '#/box', JSON.stringify(goBox));

    await nav('#/home', '.view.cx');
    const goCab = await ev(`(async function(){
      XZ.go('profile');
      await new Promise(function (r) { setTimeout(r, 320); });
      var p = document.querySelector('.pf-play-b[data-k="cabinet"]');
      if (!p) return { hash: location.hash, missing: true };
      p.click();
      await new Promise(function (r) { setTimeout(r, 280); });
      return { hash: location.hash, drawer: !!document.querySelector('.drawer-ov') };
    })()`);
    await sleep(900);
    const cabPage = await ev(`(function(){
      return { title: (document.querySelector('.cabpage .tb-title')||{}).textContent,
        hasScene: !!document.querySelector('#cabScene') };
    })()`);
    ok('从主页点「展柜」跳 #/cabinet，页名写「展柜」',
      goCab.hash === '#/cabinet' && cabPage.title === '展柜' && cabPage.hasScene,
      JSON.stringify({ goCab: goCab, cabPage: cabPage }));

    const pf = await ev(`(function(){
      XZ.go('profile');
      return true;
    })()`);
    await sleep(800);
    const pf2 = await ev(`(function(){
      return { baracts: !!document.querySelector('.pf-baracts'),
        anyBox: document.querySelectorAll('.pf-bar [data-k="box"]').length };
    })()`);
    ok('联系人页顶栏不再有周边钮（那排整块摘掉，不留空壳）',
      !pf2.baracts && pf2.anyBox === 0, JSON.stringify(pf2));

    /* ---------------- M. 展柜认这本账（双向） ---------------- */
    const cab = await ev(`(function(){
      var cid = 'c0';
      var g = XZ.boxRoot(cid);
      g.bought = []; g.orders = [];
      XZ.shopBuy(cid, 'doll', true);            /* TA 店里买 */
      XZ.buyAdd(cid, { id: 'ol_t1', gid: 'ol-lamp', n: '纸雕灯', em: '灯', p: 4500, at: Date.now(), by: 'ta', src: 'online' });
      XZ.buyAdd(cid, { id: 'cu_m1', cat: '亚克力挂件', n: '亚克力挂件', em: '挂', spec: '刻我的名字', p: 3000, at: Date.now(), by: 'me', src: 'custom' });
      var all = XZ.cabShopOwned(cid);
      var taSide = XZ.cabOwned(cid, 'ta').filter(function(it){ return it.shop; });
      var meSide = XZ.cabOwned(cid, 'me').filter(function(it){ return it.shop; });
      XZ.cabRoot(cid).items = [];
      var placedTa = XZ.cabPlace(cid, taSide[0].id);
      var placedMe = XZ.cabPlace(cid, meSide[0].id);
      return { n: all.length, ta: taSide.length, me: meSide.length,
        taBy: placedTa && placedTa.by, taEm: placedTa && placedTa.em, taSrc: placedTa && placedTa.src,
        meBy: placedMe && placedMe.by, meSpec: placedMe && placedMe.spec,
        items: XZ.cabRoot(cid).items.length };
    })()`);
    ok('展柜双向认账：TA 买的归 TA 侧、我买的归我侧（字印/来路/定制 spec 都跟着进柜）',
      cab.n === 3 && cab.ta === 2 && cab.me === 1 && cab.taBy === 'ta' && !!cab.taEm &&
      (cab.taSrc === 'store' || cab.taSrc === 'online') && cab.meBy === 'me' &&
      cab.meSpec === '刻我的名字', JSON.stringify(cab));

    await nav('#/cabinet', '.cabpage');
    const render = await ev(`(function(){
      var g = XZ.cabRoot('c0');
      var gi = document.querySelector('.cab-goods');
      var imgs = document.querySelectorAll('.cab-item img[data-media=""]').length;
      var noimg = document.querySelectorAll('.cab-item .cab-noimg').length;
      var arts = document.querySelectorAll('.cab-item .cab-goods svg').length;
      return { items: g.items.length, goods: !!gi, arts: arts,
        emptyMedia: imgs, lost: noimg };
    })()`);
    ok('柜里没图字节的那件画默认线稿（不是「图不见了」、也不是空 src 的 img）',
      render.items === 2 && render.goods && render.arts === 2 &&
      render.emptyMedia === 0 && render.lost === 0, JSON.stringify(render));

    /* 两件各开一次详情：TA 那件写 TA 的来路，我那件写我的来路＋定制 spec 行。
       旧 sheet 关闭是退场动画（节点还在 DOM），读的时候取最后一枚 .ov .sheet。 */
    const detail = await ev(`(function(){
      function lastSheet() {
        var ss = document.querySelectorAll('.ov .sheet');
        return ss.length ? ss[ss.length - 1] : null;
      }
      var items = document.querySelectorAll('.cab-item');
      var out = {};
      /* 摆位是随机落位的，别按 DOM 序挑——按字印找：TA 那件「灯」（网购纸雕灯）、我那件「挂」（定制挂件） */
      /* 摆位随机、件面只画图不带字——按 data-id 找（摆件快照沿用来源 id） */
      var taItem = document.querySelector('.cab-item[data-id="ol_t1"]');
      var meItem = document.querySelector('.cab-item[data-id="cu_m1"]');
      if (taItem) {
        taItem.click();
        var s = lastSheet();
        var t0 = s ? s.textContent : '';
        out.first = { open: !!s,
          taStore: t0.indexOf('TA 自己在谷子店买的') >= 0 || t0.indexOf('TA 在网上买的') >= 0 || t0.indexOf('TA 找店家订做的') >= 0 };
      }
      if (!meItem) meItem = document.querySelectorAll('.cab-item')[0];
      meItem.click();
      var s2 = lastSheet();
      var t = s2 ? s2.textContent : '';
      out.second = { open: !!s2,
        mine: t.indexOf('我定制的') >= 0 || t.indexOf('你在网上买的') >= 0 || t.indexOf('你在谷子店里买的') >= 0,
        spec: t.indexOf('刻我的名字') >= 0 };
      if (s2) { var back2 = s2.querySelector('.sheet-back'); if (back2) back2.click(); }
      return out;
    })()`);
    ok('详情层按来路写明白：TA 那件写 TA 的来路、我那件写我的来路＋定制 spec 行',
      detail.first && detail.first.open && detail.first.taStore &&
      detail.second && detail.second.open && detail.second.mine && detail.second.spec,
      JSON.stringify(detail));

    /* ---------------- N. 刷新持久（快照自足 ＋ boxes 白名单） ---------------- */
    const beforeReload = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      XZ.shopCartSet('c0','ol-lamp',2); XZ.flush();
      return { bought: XZ.shopBook('c0').length, items: XZ.cabRoot('c0').items.length,
        id: (g.bought[0]||{}).id, fav: XZ.shopFavOn('c0','stand'),
        alertId: Object.keys(g.alert)[0] || '', cart: XZ.shopCartList('c0').length };
    })()`);
    await nav('#/cabinet', '.cabpage');
    const afterReload = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      return { bought: XZ.shopBook('c0').length, items: XZ.cabRoot('c0').items.length,
        goods: document.querySelectorAll('.cab-goods').length, id: (g.bought[0]||{}).id,
        fav: XZ.shopFavOn('c0','stand'), alertId: Object.keys(g.alert)[0] || '',
        cart: XZ.shopCartList('c0').length };
    })()`);
    ok('刷新后小票、收藏、到货提醒与购物车都还在（boxes 在 load 白名单上）',
      afterReload.bought === beforeReload.bought && afterReload.items === beforeReload.items &&
      afterReload.id === beforeReload.id && afterReload.goods >= 1 && afterReload.fav && beforeReload.fav &&
      afterReload.alertId === beforeReload.alertId && afterReload.cart === beforeReload.cart,
      JSON.stringify({ a: beforeReload, b: afterReload }));

    const snap = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      g.bought = [];            /* 小票账清空：柜里那件是快照，不该跟着消失 */
      var g2 = XZ.cabRoot('c0');
      return { bought: XZ.shopBook('c0').length, items: g2.items.length,
        shop: !!(g2.items[0] && g2.items[0].shop) };
    })()`);
    ok('账清了柜里那件照在（快照自足，不跟着小票账一起没）',
      snap.bought === 0 && snap.items === 2 && snap.shop === true, JSON.stringify(snap));

    /* ---------------- O. 权限中心 ---------------- */
    const perm = await ev(`(function(){
      var m = XZ.PERMS.filter(function(x){ return x.id === 'shop'; })[0];
      return { has: !!m, group: m && m.group, name: m && m.name, on: XZ.permOn('shop'),
        def: m && m.def !== false };
    })()`);
    ok('权限中心有「TA 自己去买周边」（initiative 组、出厂开着，管逛店/网购/定制三条路）',
      perm.has && perm.group === 'initiative' && perm.on && perm.def, JSON.stringify(perm));

    /* ---------------- 收尾 ---------------- */
    ok('全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常：' + (e && e.message ? e.message : e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  }
})();
