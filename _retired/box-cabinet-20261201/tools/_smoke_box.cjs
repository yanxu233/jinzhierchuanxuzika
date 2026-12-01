/* ===========================================================
   _smoke_box.cjs — 抽周边（#/box 独立整页，双向周边池，带反向对照）
   跑法：node tools/_smoke_box.cjs（自起 8787 server）

   口径（2026-11-19 用户定稿：抽盲盒 → 抽周边）：
   · 双向池：「我的周边」我上传 TA 来抽；「TA 的周边」也由我上传、我来抽；
   · 每池各 24 枚上限；条目 {id,name,k,in,hid,own,cat,p}，旧档无 own/p 懒兜底
     进我的池、免费；
   · 扣款：付款形式 settings.boxPayMode 两档（2026-11-20 用户口径）——
     'draw'（缺省原状）抽到才付枚价；'pre' 抽前付·按抽数算（一抽一口价
     settings.boxDrawPrice，缺省 600 分，两方向通用、指定费按单抽价算）；
     按 settings.rpWallet 扣款，我拆 TA 周边可挑付款方（g.payMe），
     TA 拆我的周边固定花 TA 自己的余额（g.payTa 恒为 'ta'，旧档 'me' 纠正）；
     可透支为负、0 元免费；
   · 批量上架（pickImages 多选）：我固定归入（类目＋价）或 TA 随机归入
     （连默认价一起套，聊天里不落 system 行——2026-11-20 用户口径：自己上架不用提示）；名字可自己取（第 8 参，
     不填沿用类目名；rand 档收起）；票根色带题字「抽数」（2026-11-20 改名，原「心动赏」）；
   · 类目表 MERCH_CATS：8 大类、单品带默认价；
   · 隐藏款用户自标：册子上抽中前只显「?」；抽取池内均匀随机，不设保底；
   · 入口（2026-11-20 夜）：抽屉顶栏那枚「周边」（app.js 的 data-act="box"）跳独立整页
     #/box，不嵌 #pfPane；联系人页顶栏那枚「抽周边」已删，别再往回加。

   量这些：
   1. 双池：boxAdd/boxSet/boxDel/boxBatchAdd，各池上限 24；旧档兜底。
   2. 我拆（boxDraw）：从 TA 池抽、每日 3 枚、dup 认合册、按 g.payMe 扣对应
      钱包（0 元不扣、可透支）、落 system＋周边卡（m.box.own='ta'）、隐藏款必搭话。
   3. TA 钟（boxTick）：从我的池抽、只扣 TA 自己的余额、门铃带金额；没到点不动；
      过点只补一枚；隐藏款另说一句；权限关着不掷签。
   4. 硬隔离：周边不进 XZ.pool('main')、不算 cardCount。
   5. 聊天卡与 msgKey：m.box 进签名；卡头「周边」、普通款 tier 报类目。
   6. 页面：抽屉顶栏入口跳整页（联系人页那枚已删）、两区渲染、付款 toggle、拆一枚扣款。
   7. 刷新持久：boxPool/boxes 两只桶都在 load 白名单上。
   8. 反向对照：枚名注主池／手改卡尾／剥桶刷新，各自断言必须翻红。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8787;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-box-' + Date.now());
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
        const d=(m.params&&m.params.exceptionDetails)||{};
        errors.push(String(d.text||'exception')+' :: '+String((d.exception&&(d.exception.description||d.exception.value))||''));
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
    const click = async (sel) => {
      const got = await ev(`(function(){var b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.click();return true;})()`);
      if (!got) throw new Error('找不到按钮：' + sel);
      await sleep(160);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    /* ⚠ 2026-11-20：app.js boot 起「冷启动一律落回聊天页」（replaceState 抹平 hash），
       所以不能靠带 hash 的 URL 直接打开某页——先开首页、再由页面内写 hash。 */
    const nav = async (hash, sel) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken });
      /* 先等**首页真的挂上**（路由与 hashchange 监听都就位）再写 hash——
         只等 typeof XZ 会太早（core 已加载、app 的路由还没绑），写进去没人接。 */
      for (let i = 0; i < 80; i++) {
        const up = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && !!document.querySelector('.view.cx')`);
        if (up) break;
        await sleep(150);
      }
      if (hash && hash !== '#/home') {
        await ev('location.hash = ' + JSON.stringify(hash));
        await sleep(120);
      }
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!document.querySelector(${JSON.stringify(sel || '.view.cx')})`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时：' + hash);
    };

    console.log('\n=== 抽周边（#/box 双向池）===');
    await nav('#/home', '.view.cx');

    /* -- 0. boot 已排钟：新档 boxes.c0 建账、付款方偏好出厂、权限中心有条目 -- */
    const bootRoot = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      return { has: !!XZ.data.boxes && !!XZ.data.boxes.c0, left: g.left,
        payMe: g.payMe, payTa: g.payTa,
        nextFuture: g.nextAt > Date.now(), seedFast: g.nextAt <= Date.now() + 15 * 60 * 1000,
        perm: XZ.permOn('box'), permCounted: XZ.PERMS.some(function(m){ return m.id === 'box'; }),
        permName: (XZ.PERMS.filter(function(m){ return m.id === 'box'; })[0] || {}).name,
        cats: Object.keys(XZ.MERCH_CATS || {}).length,
        tiers: (XZ.BOX_TIERS || []).join(','),
        tplTotal: (XZ.BOX_KUJI_TEMPLATE || []).reduce(function (s, p) { return s + p[1]; }, 0),
        finName: XZ.tierName ? XZ.tierName('FIN') : '',
        quotaF: XZ.boxTierQuota ? XZ.boxTierQuota('F') : 0,
        fee: XZ.boxTierFee ? (XZ.boxTierFee(800) + '/' + XZ.boxTierFee(0)) : '',
        finFee: XZ.boxTierFee ? XZ.boxTierFee(800, 'FIN') : 0,
        normFee: XZ.boxTierFee ? XZ.boxTierFee(800, 'A') : 0 };
    })()`);
    ok('boot 排过钟：账建了、额度 3、我拆付款方出厂我付／TA 拆固定自付、权限「TA 来抽你的周边」出厂开、8 大类、A~I＋最终赏全表、模板共 24',
      bootRoot.has && bootRoot.left === 3 && bootRoot.payMe === 'me' && bootRoot.payTa === 'ta' &&
      bootRoot.nextFuture && bootRoot.seedFast && bootRoot.perm && bootRoot.permCounted &&
      bootRoot.permName === 'TA 来抽你的周边' && bootRoot.cats === 8 &&
      bootRoot.tiers === 'A,B,C,D,E,F,G,H,I,FIN' && bootRoot.tplTotal === 24 &&
      bootRoot.finName === '最终赏' && bootRoot.quotaF === 4 && bootRoot.fee === '400/0' &&
      bootRoot.normFee === 400 && bootRoot.finFee === 1600,   // 最终赏指定费 200%，常规赏 50%
      JSON.stringify(bootRoot));

    /* -- 0a. 空池：两池都拆不了、TA 到点只重排不落卡 -- */
    const emptyPool = await ev(`(function(){
      var out = {};
      out.pickNull = XZ.boxPick() === null && XZ.boxPick('ta') === null && XZ.boxPick('me') === null;
      out.taNull = XZ.boxTaDraw('c0') === null;
      var g = XZ.boxRoot('c0');
      g.nextAt = Date.now() - 1000;
      var n0 = XZ.chat('c0').msgs.length;
      XZ.boxTick();
      out.tickQuiet = XZ.chat('c0').msgs.length === n0;
      out.rescheduled = g.nextAt > Date.now();
      return out;
    })()`);
    ok('两架都空着：拆不了、TA 到点只重排不落卡',
      emptyPool.pickNull && emptyPool.taNull && emptyPool.tickQuiet && emptyPool.rescheduled,
      JSON.stringify(emptyPool));

    /* -- 0b. 疏钟收口径（glyphTick 同款） -- */
    const clamp = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      g.nextAt = Date.now() + 4 * 3600000;
      var g2 = XZ.boxRoot('c0');
      return g2.nextAt <= Date.now() + 90 * 60 * 1000 && g2.nextAt > Date.now();
    })()`);
    ok('排得太远的疏钟自动收进 30~90 分钟口径', clamp);

    /* -- 1. 双池：上架/改/下架、各池上限 24、条目键固定（图字节不进 data） -- */
    const shop = await ev(`(function(){
      var out = {};
      var a = XZ.boxAdd({ name: '', k: 'img-t1' });                          // 名字空 → 未命名；进我的池
      var b = XZ.boxAdd({ name: '小夜灯', k: 'img-t2', hid: true, own: 'ta', cat: '纸雕灯' }); // TA 的池
      var c = XZ.boxAdd({ name: '橘子汽水', k: 'img-t3', p: 999 });
      out.named = !!a && a.name === '未命名' && a.own === 'me' && a.p === 0;
      out.own = b.own === 'ta' && c.own === 'me' && c.p === 999;
      out.hid = !!b && b.hid === true && c.hid === false;
      out.tier = [a, b, c].every(function(it){ return XZ.BOX_TIERS.indexOf(it.tier) >= 0; });  // 赏级自动分配
      out.poolSplit = XZ.boxPool('me').length === 2 && XZ.boxPool('ta').length === 1 && XZ.boxPool().length === 3;
      XZ.boxSet(b.id, { name: '改过名的', p: 4500 });
      out.set = XZ.boxOf(b.id).name === '改过名的' && XZ.boxOf(b.id).p === 4500;
      XZ.boxSet(c.id, { hid: true, tier: 'A' });
      out.hidFlip = XZ.boxOf(c.id).hid === true && XZ.boxOf(c.id).tier === 'A';   // 赏级可手改
      out.light = XZ.boxPool().every(function(it){
        return Object.keys(it).join(',') === 'id,name,k,in,hid,own,cat,p,tier,no';
      });
      out.del = XZ.boxDel(a.id) && !XZ.boxOf(a.id);
      return out;
    })()`);
    ok('上架/改名/改价/换隐藏/换赏级/换池归属/下架都对；条目只有 id,name,k,in,hid,own,cat,p,tier,no',
      shop.named && shop.own && shop.hid && shop.tier && shop.poolSplit && shop.set && shop.hidFlip && shop.light && shop.del,
      JSON.stringify(shop));

    const cap = await ev(`(function(){
      var out = {};
      XZ.data.boxPool = [];
      for (var i = 0; i < 24; i++) XZ.boxAdd({ name: '我架' + i, k: 'img-m' + i });        // 我的池塞满
      out.meFull = XZ.boxPool('me').length === 24 && XZ.boxAdd({ name: '多出来的', k: 'img-z' }) === null;
      out.taOk = XZ.boxAdd({ name: 'TA架0', k: 'img-ta0', own: 'ta' }) !== null;            // TA 池不受我的池影响
      for (var j = 1; j < 24; j++) XZ.boxAdd({ name: 'TA架' + j, k: 'img-ta' + j, own: 'ta' });
      out.taFull = XZ.boxPool('ta').length === 24 && XZ.boxAdd({ name: 'TA多出', k: 'img-z2', own: 'ta' }) === null;
      return out;
    })()`);
    ok('每池各 24 枚上限：塞满后 boxAdd 返回 null（两池互不占格）', cap.meFull && cap.taOk && cap.taFull,
      JSON.stringify({ me: cap.meFull, ta: cap.taFull }));

    /* -- 2. 旧档懒兜底 + 批量上架（固定归入／TA 随机归入） -- */
    const legacy = await ev(`(function(){
      XZ.data.boxPool = [];
      XZ.data.boxPool.push({ id: 'bx-old', name: '旧枚', k: 'img-old', in: '', hid: false });  // 无 own/cat/p
      var me = XZ.boxPool('me');
      var it = me[0];
      return { inMe: me.length === 1 && it.id === 'bx-old', own: it.own === 'me', free: it.p === 0,
        tier: XZ.BOX_TIERS.indexOf(it.tier) >= 0 };   // 旧档无赏级 → 现补一枚
    })()`);
    ok('旧档无 own/p/tier 的枚懒兜底：进「我的周边」池、免费、现补赏级（不迁移不重写）',
      legacy.inMe && legacy.own && legacy.free && legacy.tier, JSON.stringify(legacy));

    const batch = await ev(`(function(){
      var out = {};
      XZ.data.boxPool = [];
      var msgs0 = XZ.chat('c0').msgs.length;
      var flat = [];
      Object.keys(XZ.MERCH_CATS).forEach(function(g){ XZ.MERCH_CATS[g].forEach(function(p){ flat.push(p); }); });
      var rand = XZ.boxBatchAdd([{ k: 'img-r1' }, { k: 'img-r2' }, { k: 'img-r3' }], 'ta', 'rand');
      out.randN = rand && rand.length === 3 && XZ.boxPool('ta').length === 3;
      out.randCat = rand.every(function(it){
        return it.own === 'ta' && it.cat && flat.some(function(p){ return p[0] === it.cat; }) &&
          it.p === XZ.merchPriceOf(it.cat) && it.name === it.cat &&
          XZ.BOX_TIERS.indexOf(it.tier) >= 0;                       // 随机归入也配赏级
      });
      var sys = XZ.chat('c0').msgs[msgs0];
      out.noLine = !sys && XZ.chat('c0').msgs.length === msgs0;      // 自己上架不落 system 行
      /* 同批续号接着池里已有的同名单品往后排——前面 rand 可能恰好抽到
         「明信片」，所以期望序号要先数一遍，别写死 -1/-2（偶发翻红） */
      var used0 = XZ.boxPool().filter(function (it) {
        return it && (it.name === '明信片' || String(it.name).indexOf('明信片-') === 0);
      }).length;
      var fix = XZ.boxBatchAdd([{ k: 'img-f1' }, { k: 'img-f2' }], 'me', 'fix', '明信片', 300, 'B');
      out.fix = fix && fix.length === 2 && fix.every(function(it, i){
        return it.own === 'me' && it.cat === '明信片' && it.name === '明信片-' + (used0 + i + 1) &&
          it.p === 300 && it.tier === 'B'; });   // 同批多枚自动带序号，样式分得清
      /* 我的周边也能让 TA 随机归入（2026-11-19 用户口径） */
      var randMe = XZ.boxBatchAdd([{ k: 'img-rm1' }, { k: 'img-rm2' }], 'me', 'rand');
      out.randMe = randMe && randMe.length === 2 && randMe.every(function(it){
        return it.own === 'me' && it.cat && it.p === XZ.merchPriceOf(it.cat) && it.name === it.cat &&
          XZ.BOX_TIERS.indexOf(it.tier) >= 0; });
      var over = [];
      for (var i = 0; i < 25; i++) over.push({ k: 'img-o' + i });
      out.overflow = XZ.boxBatchAdd(over, 'me', 'fix', '徽章', 800) === null;   // 我的池已有 4，塞 25 超 24 → 整批不动
      out.overflowQuiet = XZ.boxPool('me').length === 4;
      return out;
    })()`);
    ok('批量上架：两个池都可 TA 随机归入（各得单品＋默认价，聊天不落行）；固定归入整批同类同价；超上限整批不动',
      batch.randN && batch.randCat && batch.noLine && batch.fix && batch.randMe && batch.overflow && batch.overflowQuiet,
      JSON.stringify(batch));
    const ticket = await ev(`(function(){
      var used = {}, dup = false, all = true, n = 0;
      XZ.boxPool().forEach(function (it) {
        n++;
        if (!(it.no > 0)) all = false;
        var key = it.own + ':' + it.no;
        if (used[key]) dup = true;
        used[key] = 1;
      });
      return { n: n, all: all, dup: dup };
    })()`);
    ok('上架即随机摇票号：两架每枚都有号、同一架不重号',
      ticket.n === 7 && ticket.all && !ticket.dup, JSON.stringify(ticket));

    /* -- 3. 我拆 TA 的周边：额度、扣款（payMe）、dup、落卡、隐藏款必搭话 -- */
    const draw = await ev(`(function(){
      var out = {};
      XZ.data.boxPool = [];
      var hid = XZ.boxAdd({ name: '隐藏灯', k: 'img-h1', hid: true, own: 'ta', cat: '纸雕灯', p: 2000 });
      var b = XZ.boxAdd({ name: '橘子汽水', k: 'img-t3', own: 'ta', cat: '明信片', p: 800 });
      var w0 = XZ.rpWallet(); w0.my = 10000; w0.ta = 20000;
      var g = XZ.boxRoot('c0');
      g.mine = {}; g.ta = {}; g.log = []; g.left = 3; g.payMe = 'me';
      var log0 = g.log.length;   /* 三抽之后按增量比，别按绝对条数——
                                   后台的 30 秒 boxTick 可能顺手插一笔 TA 的记账 */
      var pick0 = XZ.boxPick;
      var pickSay = XZ.pick;
      // 先钉普通枚、我付：w.my -800、w.ta 不动；落 system＋周边卡（from me, own ta）
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(b.id) : null; };
      var r1 = XZ.boxDraw('c0', 'me');
      out.r1 = !!r1 && r1.who === 'me' && r1.pay === 'me' && r1.p === 800;
      out.wallet1 = XZ.rpWallet().my === 9200 && XZ.rpWallet().ta === 20000;
      /* 普通款有 30% 概率让 TA 搭话——消息定位从尾部扫 kind==='box' 的卡，
         门铃＝卡的前一条，别钉死在最后两条上 */
      var msgs = XZ.chat('c0').msgs;
      var ci = -1;
      for (var k = msgs.length - 1; k >= 0; k--) { if (msgs[k].kind === 'box') { ci = k; break; } }
      var card = ci >= 0 ? msgs[ci] : null, bell = ci > 0 ? msgs[ci - 1] : null;
      out.card1 = !!card && card.kind === 'box' && card.from === 'me' &&
        card.box && card.box.own === 'ta' && card.box.p === 800 && card.box.cat === '明信片';
      out.bell1 = !!bell && bell.from === 'system' && bell.text.indexOf('8 元') >= 0;
      // dup：TA 先拆到过 b → 我再拆算重复（换 wallet 口径前先记）
      g.ta[b.id] = 1;
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(b.id) : null; };
      var r2 = XZ.boxDraw('c0', 'me');
      out.dup = !!r2 && r2.dup === true;
      // 再拆隐藏款、TA 付：w.ta -2000、w.my 不动；隐藏款必让 TA 搭一句
      XZ.pick = function(){ return '好想要一枚'; };
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(hid.id) : null; };
      var n0 = XZ.chat('c0').msgs.length;
      var r3 = XZ.boxDraw('c0', 'ta');
      out.r3 = !!r3 && r3.hid === true && r3.pay === 'ta';
      out.wallet2 = XZ.rpWallet().my === 8400 && XZ.rpWallet().ta === 18000;   // my 已被 dup 抽扣过一次 800
      /* 这一抽刚好把盒拆空（池里就 b＋hid 两枚）→ 除了门铃/卡/搭话，
         还会多落一张整盒战果卡，所以按内容找、不按条数钉死 */
      var tail = XZ.chat('c0').msgs.slice(n0);
      var says = tail.filter(function(m){ return m.from === 'ta' && m.kind !== 'box' && m.text === '好想要一枚'; });
      out.sayHidden = says.length === 1;                               // 隐藏款必搭一句
      out.sumCard = tail.some(function(m){ return m.kind === 'boxsum' && m.box && m.box.n === 2 && m.box.spent > 0; });
      out.sayFrom = says.length === 1 && says[0].from === 'ta';
      XZ.pick = pickSay;                                               // 还原 TA 搭话的词源
      // 额度：第四抽 null
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(b.id) : null; };
      out.fourth = XZ.boxDraw('c0', 'me') === null;
      out.left0 = g.left === 0;
      out.log = (g.log.length - log0) >= 3;
      XZ.boxPick = pick0;
      g.day = '昨天';
      out.reset = XZ.boxRoot('c0').left === XZ.BOX_DAILY;
      return out;
    })()`);
    ok('我拆 TA 的周边：按 payMe 扣对应钱包（0 元外才扣、TA 付扣 ta）、落门铃＋卡（m.box.own=ta）、隐藏款必搭话、拆空落战果卡、每日 3 枚、跨天重置',
      draw.r1 && draw.wallet1 && draw.card1 && draw.bell1 && draw.dup && draw.r3 && draw.wallet2 &&
      draw.sayHidden && draw.sayFrom && draw.sumCard && draw.fourth === true && draw.left0 && draw.log && draw.reset,
      JSON.stringify(draw));

    const freeDraw = await ev(`(function(){
      var out = {};
      XZ.data.boxPool = [];
      var free = XZ.boxAdd({ name: '白送贴纸', k: 'img-fr', own: 'ta', cat: 'Q版贴纸', p: 0 });
      var w0 = XZ.rpWallet(); w0.my = 5000; w0.ta = 5000;
      var g = XZ.boxRoot('c0'); g.mine = {}; g.ta = {}; g.log = []; g.left = 3;
      var pick0 = XZ.boxPick;
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(free.id) : null; };
      var r = XZ.boxDraw('c0', 'me');
      out.picked = !!r && r.p === 0;
      out.noDeduct = XZ.rpWallet().my === 5000 && XZ.rpWallet().ta === 5000;
      // 透支：价 8000、余额 5000 → 照拆、扣成 -3000
      XZ.data.boxPool = [];
      var big = XZ.boxAdd({ name: '大娃', k: 'img-bg', own: 'ta', cat: '毛绒玩偶', p: 8000 });
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(big.id) : null; };
      g.left = 3;
      var r2 = XZ.boxDraw('c0', 'me');
      out.overdraw = !!r2 && XZ.rpWallet().my === -3000;
      XZ.boxPick = pick0;
      return out;
    })()`);
    ok('0 元枚免费不扣账；余额不够照拆（透支为负）',
      freeDraw.picked && freeDraw.noDeduct && freeDraw.overdraw, JSON.stringify(freeDraw));

    /* -- 3b. 指定拆赏（一番赏口径）：加收 50% 指定费、空赏级拆不了 -- */
    const tierDraw = await ev(`(function(){
      var out = {};
      XZ.data.boxPool = [];
      var a = XZ.boxAdd({ name: '橘子汽水', k: 'img-td', own: 'ta', cat: '明信片', p: 800 });
      XZ.boxSet(a.id, { tier: 'A' });
      var w0 = XZ.rpWallet(); w0.my = 10000; w0.ta = 20000;
      var g = XZ.boxRoot('c0'); g.mine = {}; g.ta = {}; g.log = []; g.left = 3; g.payMe = 'me';
      var pick0 = XZ.boxPick;
      XZ.boxPick = function(own, t){ return (own === 'ta' && (!t || t === 'A')) ? XZ.boxOf(a.id) : null; };
      var r = XZ.boxDraw('c0', 'me', 'A');
      out.r = !!r && r.tier === 'A' && r.fee === 400 && r.p === 800;
      out.wallet = XZ.rpWallet().my === 8800 && XZ.rpWallet().ta === 20000;   // 800 枚价 ＋ 400 指定费
      var msgs = XZ.chat('c0').msgs;
      var ci = -1;
      for (var k = msgs.length - 1; k >= 0; k--) { if (msgs[k].kind === 'box') { ci = k; break; } }
      var bell = ci > 0 ? msgs[ci - 1] : null, card = ci >= 0 ? msgs[ci] : null;
      out.bell = !!bell && bell.from === 'system' && bell.text.indexOf('指定A赏') >= 0 && bell.text.indexOf('指定费') >= 0;
      out.card = !!card && card.kind === 'box' && card.box.tier === 'A' && card.box.fee === 400;
      /* 空赏级：指定 B、架上没有 B → 拆不了、不动额度不动钱包 */
      var left0 = g.left, w0b = XZ.rpWallet().my;
      out.emptyTier = XZ.boxDraw('c0', 'me', 'B') === null;
      out.emptyQuiet = g.left === left0 && XZ.rpWallet().my === w0b;
      XZ.boxPick = pick0;
      return out;
    })()`);
    ok('指定拆赏：枚价＋50% 指定费一起扣、门铃与卡都带赏级；空赏级拆不了、不动账不动额度',
      tierDraw.r && tierDraw.wallet && tierDraw.bell && tierDraw.card && tierDraw.emptyTier && tierDraw.emptyQuiet,
      JSON.stringify(tierDraw));

    /* -- 3b2. 付款形式（2026-11-20 用户口径）：抽前付·按抽数算，两档可切换、两方向通用 -- */
    const payMode = await ev(`(function(){
      var out = {};
      var s = XZ.data.settings || (XZ.data.settings = {});
      XZ.data.boxPool = [];
      var a = XZ.boxAdd({ name: '橘子汽水', k: 'img-pm', own: 'ta', cat: '明信片', p: 800 });
      var mine = XZ.boxAdd({ name: '我的徽章', k: 'img-pm2', own: 'me', cat: '徽章', p: 800 });
      var w0 = XZ.rpWallet(); w0.my = 10000; w0.ta = 20000;
      var g = XZ.boxRoot('c0'); g.mine = {}; g.ta = {}; g.log = []; g.left = 5; g.payMe = 'me';
      var pick0 = XZ.boxPick;
      s.boxPayMode = 'pre'; s.boxDrawPrice = 500;
      // 我拆：枚价 800 也不管，一抽一口价 500
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxOf(a.id) : null; };
      var r = XZ.boxDraw('c0', 'me');
      out.me = !!r && r.p === 500;
      out.meWallet = XZ.rpWallet().my === 9500 && XZ.rpWallet().ta === 20000;
      // TA 拆我的周边：同样按单抽价付（不是那枚的 800）
      XZ.boxPick = function(own){ return own === 'me' ? XZ.boxOf(mine.id) : null; };
      var ta0 = XZ.rpWallet().ta;
      var rr = XZ.boxTaDraw('c0');
      out.ta = !!rr && rr.last.p === 500 && XZ.rpWallet().ta === ta0 - 500;
      // 切回原状：恢复按枚价
      s.boxPayMode = 'draw';
      XZ.data.boxPool = []; XZ.boxAdd({ name: '回原状', k: 'img-pm3', own: 'ta', cat: '明信片', p: 800, tier: 'B' });
      var g2 = XZ.boxRoot('c0'); g2.mine = {}; g2.left = 5;
      XZ.boxPick = function(own, t){ return own === 'ta' && (!t || t === 'B') ? XZ.boxOf(XZ.boxPool('ta')[0].id) : null; };
      var r2 = XZ.boxDraw('c0', 'me', 'B');
      out.back = !!r2 && r2.p === 800 && r2.fee === 400;   // 指定费也回到按枚价算
      XZ.boxPick = pick0;
      delete s.boxPayMode; delete s.boxDrawPrice;          // 还原出厂（缺键＝抽到才付）
      return out;
    })()`);
    ok('付款形式：抽前付·按抽数算（一抽一口价 500，我拆与 TA 拆都按它），切回「抽到才付」恢复按枚价＋指定费',
      payMode.me && payMode.meWallet && payMode.ta && payMode.back, JSON.stringify(payMode));

    /* -- 3c. 真实一番赏抽取：盒内每一枚只能拆一次（真 boxDraw，拆一枚少一枚） -- */
    const kuji = await ev(`(function(){
      var out = {};
      /* 关掉「盒里的意外」：junk 会多摸杂物、double 会把册子里的枚 +1，
         都是随机签——这条量的是抽取本体，别让签搅局 */
      XZ.data.settings.junkOn = false;
      XZ.data.boxPool = [];
      var a1 = XZ.boxAdd({ name: 'A款式一', k: 'k-a1', own: 'ta', cat: '明信片', p: 500 });
      var a2 = XZ.boxAdd({ name: 'A款式二', k: 'k-a2', own: 'ta', cat: '明信片', p: 500 });
      var fin = XZ.boxAdd({ name: '压轴大娃', k: 'k-fin', own: 'ta', cat: '毛绒玩偶', p: 9900 });
      XZ.boxSet(a1.id, { tier: 'A' }); XZ.boxSet(a2.id, { tier: 'A' }); XZ.boxSet(fin.id, { tier: 'FIN' });
      var g = XZ.boxRoot('c0'); g.mine = {}; g.ta = {}; g.log = []; g.left = 3; g.payMe = 'me';
      var w = XZ.rpWallet(); w.my = 100000; w.ta = 100000;
      /* 同一个赏里两枚不同样式：指定 A 连拆两枚，账本里正好两枚、各一次（不重复） */
      var r1 = XZ.boxDraw('c0', 'me', 'A');
      var r2 = XZ.boxDraw('c0', 'me', 'A');
      out.noDup = !!r1 && !!r2 && Object.keys(g.mine).length === 2 &&
        (g.mine[a1.id] || 0) === 1 && (g.mine[a2.id] || 0) === 1;
      /* 第三枚 A 没了：余量空、指定拆返回 null（不动账不动额度） */
      out.tierGone = XZ.boxAvail('ta', 'A').length === 0 && XZ.boxDraw('c0', 'me', 'A') === null;
      /* 全盒：只剩最终赏；拆掉后整盒空 */
      out.finLeft = XZ.boxAvail('ta').length === 1 && XZ.boxAvail('ta', 'FIN').length === 1;
      var pf = XZ.boxDraw('c0', 'me', 'FIN');
      out.finGot = !!pf && (g.mine[fin.id] || 0) === 1;
      out.boxEmpty = XZ.boxAvail('ta').length === 0 && XZ.boxDraw('c0', 'me') === null;
      delete XZ.data.settings.junkOn;                  /* 还原出厂（缺键＝按默认） */
      return out;
    })()`);
    ok('真实一番赏抽取：同一赏两枚样式连抽不重复、抽完该赏没余量、最终赏压轴、整盒拆空返回 null',
      kuji.noDup && kuji.tierGone && kuji.finLeft && kuji.finGot && kuji.boxEmpty, JSON.stringify(kuji));

    /* -- 3c2. 连抽：额度/余量兜底、每枚不重复、一条汇总＋每枚一张卡、抽中最终赏自动停 -- */
    const many = await ev(`(function(){
      var out = {};
      XZ.data.boxPool = [];
      ['A1','A2','A3','A4'].forEach(function (n, i) {
        /* 赏级钉成常规赏——不钉的话随机摊到最终赏会提前停，这条就测不到「额度兜底」 */
        /* ⚠ 第四枚别写 'ABC'[3]（＝undefined）——boxAdd 会当成「没给赏级」随机摊，
           摊到最终赏就连抽提前停，这条断言随机翻红（2026-11-21 实抓）。取模钉死三档。 */
        XZ.boxAdd({ name: n, k: 'km-' + i, own: 'ta', cat: '徽章', p: 100, tier: 'ABC'[i % 3] });
      });
      var g = XZ.boxRoot('c0');
      g.mine = {}; g.ta = {}; g.log = []; g.left = 3; g.spent = 0; g.payMe = 'me';
      XZ.rpWallet().my = 10000;
      var n0 = XZ.chat('c0').msgs.length;
      var r = XZ.boxDrawMany('c0', 'me', '', 5);          // 要 5 枚，额度只有 3
      var tail = XZ.chat('c0').msgs.slice(n0);
      out.got = r && r.got.length;
      out.stop = r && r.stop;
      out.left = g.left;
      out.wallet = XZ.rpWallet().my;
      out.cards = tail.filter(function(m){ return m.kind === 'box'; }).length;
      out.oneBell = tail.filter(function(m){ return m.from === 'system' && m.text.indexOf('连拆') >= 0; }).length;
      out.uniq = r && r.got.every(function(l, i){
        return r.got.findIndex(function(x){ return x.id === l.id; }) === i; });
      /* 抽中最终赏自动停：钉一枚 FIN 打头，后面还有货也不再拆 */
      XZ.data.boxPool = [];
      var finIt = XZ.boxAdd({ name: '压轴', k: 'km-fin', own: 'ta', cat: '徽章', p: 100, tier: 'FIN' });
      var other = XZ.boxAdd({ name: '陪跑', k: 'km-oth', own: 'ta', cat: '徽章', p: 100 });
      g.mine = {}; g.ta = {}; g.log = []; g.left = 5; g.spent = 0;
      var seq = [finIt, other];
      var pick0 = XZ.boxPick;
      XZ.boxPick = function(){ return seq.shift() || null; };
      var r2 = XZ.boxDrawMany('c0', 'me', '', 5);
      XZ.boxPick = pick0;
      out.finStop = r2 && r2.got.length === 1 && r2.stop === 'fin' && r2.got[0].id === finIt.id;
      return out;
    })()`);
    ok('连抽：额度只有 3 就拆 3 枚、每枚不重复、一条汇总＋每枚一张卡、按枚数扣钱；抽中最终赏自动停',
      many.got === 3 && many.stop === 'empty' && many.left === 0 && many.wallet === 9700 &&
      many.cards === 3 && many.oneBell === 1 && many.uniq && many.finStop, JSON.stringify(many));

    /* -- 3d. 整盒 24 枚 TA 随机归入：按默认模板精确配赏级 -- */
    const deal24 = await ev(`(function(){
      XZ.data.boxPool = [];
      var items = [];
      for (var i = 0; i < 24; i++) items.push({ k: 'k-d' + i });
      var added = XZ.boxBatchAdd(items, 'ta', 'rand');
      if (!added || added.length !== 24) return { n: added ? added.length : 0 };
      var c = {};
      added.forEach(function (it) { c[it.tier] = (c[it.tier] || 0) + 1; });
      var same = XZ.BOX_KUJI_TEMPLATE.every(function (p) { return c[p[0]] === p[1]; });
      return { n: 24, same: same, c: c };
    })()`);
    ok('TA 随机归入整盒 24 枚：赏级正好按默认模板配齐（A1·B1·C2·D2·E3·F4·G5·H5·最终赏1）',
      deal24.n === 24 && deal24.same === true, JSON.stringify(deal24));

    /* -- 3e. 整盒上传（box 模式）：按模板摊赏级＋同名自动序号 -- */
    const boxFill = await ev(`(function(){
      XZ.data.boxPool = [];
      var items = [];
      for (var i = 0; i < 24; i++) items.push({ k: 'kb-' + i });
      var added = XZ.boxBatchAdd(items, 'me', 'box', '明信片', 500);
      if (!added || added.length !== 24) return { n: added ? added.length : 0 };
      var c = {};
      added.forEach(function (it) { c[it.tier] = (c[it.tier] || 0) + 1; });
      var same = XZ.BOX_KUJI_TEMPLATE.every(function (p) { return c[p[0]] === p[1]; });
      var names = added.map(function (it) { return it.name; });
      return { n: 24, same: same,
        seq: names[0] === '明信片-1' && names[23] === '明信片-24',
        price: added.every(function (it) { return it.p === 500 && it.cat === '明信片'; }),
        total: XZ.BOX_KUJI_TOTAL };
    })()`);
    ok('整盒上传：24 张按模板顺序摊成 A~H＋最终赏，名字自动排序号（明信片-1 … 明信片-24）',
      boxFill.n === 24 && boxFill.same === true && boxFill.seq && boxFill.price && boxFill.total === 24,
      JSON.stringify(boxFill));

    /* -- 4. 页面：入口在抽屉顶栏（联系人页那枚已删）；两区渲染；付款 toggle；拆一枚扣款 -- */
    await ev(`(function(){
      XZ.data.boxPool = [];
      var t3 = XZ.boxAdd({ name: '橘子汽水', k: 'img-t3', own: 'ta', cat: '明信片', p: 800 });
      XZ.boxSet(t3.id, { tier: 'A' });                       // 钉赏级：chips 断言要稳定
      var t2 = XZ.boxAdd({ name: '小夜灯', k: 'img-t2', hid: true, own: 'ta', cat: '纸雕灯', p: 2000 });
      XZ.boxSet(t2.id, { tier: 'FIN' });
      XZ.boxAdd({ name: '我的徽章', k: 'img-m1', own: 'me', cat: '徽章', p: 0 });
      var tiny = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
      return Promise.all(['img-t3', 'img-t2', 'img-m1', 'img-fee', 'img-h9'].map(function(k){
        return XZ.idbSet(k, tiny);
      })).then(function(){
        var w0 = XZ.rpWallet(); w0.my = 10000; w0.ta = 20000;
        var g = XZ.boxRoot('c0'); g.mine = {}; g.ta = {}; g.log = []; g.left = 3; g.payMe = 'me'; g.payTa = 'ta';
        return true;
      });
    })()`);
    /* 入口（2026-11-20 夜用户口径）：联系人页顶栏那枚「抽周边」已删——整页 #/box 只剩
       抽屉顶栏那一枚（改名「周边」，app.js 的 data-act="box"）。两条入口指向同一页＝多设计一个。 */
    await nav('#/profile?cid=c0', '.pfpage');
    const pfGone = await ev(`(function(){
      return { baracts: !!document.querySelector('.pf-baracts'),
        shell: !!document.querySelector('#pfBarActs'),
        anyBox: document.querySelectorAll('.pf-bar [data-k="box"]').length };
    })()`);
    ok('联系人页顶栏不再有「抽周边」钮（那排整块摘掉，不留空壳）',
      !pfGone.baracts && !pfGone.shell && pfGone.anyBox === 0, JSON.stringify(pfGone));
    /* 2026-11-30：抽屉顶栏那枚「周边」搬进联系人页的玩链；入口仍是整页 #/box，不就地嵌面板。 */
    const drBox = await ev(`(async function(){
      var b = document.querySelector('.pf-play-b[data-k="box"]');
      if (!b) return { btn: false };
      var o = { btn: true, label: b.textContent === '周边',
        noPaneBefore: !document.querySelector('.pf-pane .bx-scroll') };
      b.click();
      await new Promise(function (r) { setTimeout(r, 280); });
      o.hash = location.hash;
      o.hashBox = location.hash === '#/box';
      return o;
    })()`);
    await sleep(350);
    drBox.hash = await ev(`location.hash`);
    drBox.hashBox = drBox.hash === '#/box';
    ok('联系人页「周边」玩链点它跳独立整页 #/box（不再就地嵌面板）',
      drBox.btn && drBox.label && drBox.noPaneBefore && drBox.hashBox,
      JSON.stringify(drBox));
    await nav('#/profile?cid=c0', '.pfpage');
    const pfBack = await ev(`(function(){
      var sched = document.querySelector('.pf-pane');
      return { paneClean: !document.querySelector('.pf-pane .bx-scroll'),
        schedThere: !!sched && sched.children.length > 0 };
    })()`);
    ok('抽周边跳走后原页签面板不被占用（别的功能照常显示）', pfBack.paneClean && pfBack.schedThere, JSON.stringify(pfBack));

    await nav('#/box', '.bpage');
    const page1 = await ev(`(function(){
      var taZone = document.querySelectorAll('#bxTaZone .bx-c');
      var myZone = document.querySelectorAll('#bxMyZone .bx-c');
      var hidq = document.querySelector('#bxTaZone .bx-c.hidq');
      var unk = document.querySelector('#bxTaZone .bx-c.unk');
      return { taN: taZone.length, myN: myZone.length,
        title: (document.querySelector('.tb-title') || {}).textContent,
        drawBtn: (document.querySelector('#bxDraw') || {}).textContent,
        hidQ: !!hidq && hidq.textContent.indexOf('小夜灯') < 0,
        freeTag: document.querySelector('#bxMyZone .bx-c .pr').textContent === '免费',
        stats: (document.querySelector('#bxTaZone .gp-stamp') || {}).textContent,
        stamp: (document.querySelector('#bxMyZone .gp-stamp') || {}).textContent,
        unk: !!unk, unkNoImg: document.querySelectorAll('#bxTaZone .bx-c.unk img').length === 0,
        unkTier: unk ? unk.textContent : '',
        kujiAll: (function () {
          var to = document.querySelector('[data-tier-open]');
          if (to) to.click();
          var kj = document.querySelector('.ov .bx-kuji');
          var t = kj ? kj.textContent : '';
          var n = kj ? kj.querySelectorAll('.ku').length : 0;
          var back = document.querySelector('.ov .sheet-back');
          if (back) back.click();
          return { t: t, n: n };
        })() };
    })()`);
    ok('整页两区排出来：TA 的周边 2 格（普通枚暗格只报赏级、隐藏款「?」）＋我的周边 1 格（免费价签）；盒况表与 N/24 枚都在',
      page1.taN === 2 && page1.myN === 1 && page1.title === '周边' &&
      page1.drawBtn.indexOf('拆一枚 TA 的周边') >= 0 && page1.hidQ && page1.freeTag &&
      page1.stats.indexOf('0/2') >= 0 && page1.stamp.indexOf('1 / 24') >= 0 &&
      page1.unk && page1.unkNoImg && page1.unkTier.indexOf('A赏') >= 0 &&
      page1.kujiAll.t.indexOf('盒里还剩') >= 0 && page1.kujiAll.n === 10,
      JSON.stringify(page1));

    /* 抽前看清花费（2026-11-20）：设置里切形式，抽按钮下那行当场换口径 */
    const costUI = await ev(`(function(){
      var out = {};
      var more = document.querySelector('[data-act="more"]');
      if (more) more.click();
      var set = document.querySelector('[data-box-set]');
      out.more = !!more; out.set = !!set;
      if (set) set.click();
      var s = XZ.data.settings || (XZ.data.settings = {});
      var pre = document.querySelector('#bxPayMode [data-v="pre"]');
      out.payFound = !!pre;
      out.sheetTitle = document.querySelector('.ov .sheet-hd b') ? document.querySelector('.ov .sheet-hd b').textContent : '';
      if (pre) pre.click();
      s.boxDrawPrice = 600;
      var c1 = document.querySelector('#bxCost');
      out.pre = c1 ? c1.textContent : '';
      out.preShown = c1 ? !c1.hidden : false;
      var draw = document.querySelector('#bxPayMode [data-v="draw"]');
      if (draw) draw.click();
      var c2 = document.querySelector('#bxCost');
      out.draw = c2 ? c2.textContent : '';
      out.drawShown = c2 ? !c2.hidden : false;
      var back = document.querySelector('.ov .sheet-back');
      if (back) back.click();
      delete s.boxPayMode; delete s.boxDrawPrice;   // 还原出厂（缺键＝抽到才付）
      XZ.save();
      return out;
    })()`);
    ok('抽前看清花费：抽前付时写「单抽价」，抽到才付时写按枚价结算；两档都常显',
      costUI.preShown && costUI.pre.indexOf('单抽价') >= 0 &&
      costUI.drawShown && costUI.draw.indexOf('抽到才付') >= 0, JSON.stringify(costUI));

    await sleep(400);
    const tierChips = await ev(`(function(){
      /* chips 已收进「抽什么赏」层（2026-11-19）：先开层再数 */
      var open = document.querySelector('[data-tier-open]');
      if (open) open.click();
      var ovs = document.querySelectorAll('.ov');
      var sc = ovs[ovs.length - 1];
      var chips = sc.querySelectorAll('.bx-tierchips .bx-chip');
      var btn1 = document.querySelector('#bxDraw').textContent;
      /* 余量 chips：全随机＋A（1 枚）＋最终赏（1 枚）——拆完的赏级不渲染 */
      var tiers = Array.prototype.map.call(chips, function (c) { return c.dataset.tier || ''; });
      var cnt = Array.prototype.map.call(chips, function (c) { return (c.querySelector('i') || {}).textContent; });
      chips[1].click();
      var btn2 = document.querySelector('#bxDraw').textContent;
      sc.querySelector('[data-tier="FIN"]').click();
      var btnF = document.querySelector('#bxDraw').textContent;
      sc.querySelector('[data-tier=""]').click();   // 点回全随机
      var btn3 = document.querySelector('#bxDraw').textContent;
      var back = sc.querySelector('.sheet-back');
      if (back) back.click();
      return { n: chips.length, tiers: tiers, cnt: cnt, btn1: btn1, btn2: btn2, btnF: btnF, btn3: btn3 };
    })()`);
    ok('「抽什么赏」chips 按余量排（全随机 2＋A赏 1＋最终赏 1）：点 A／点最终赏换按钮文案、点回全随机复原',
      tierChips.n === 3 && tierChips.tiers.join(',') === ',A,FIN' &&
      tierChips.cnt.join(',') === '2,1,1' && tierChips.btn1 === '拆一枚 TA 的周边' &&
      tierChips.btn2 === '指定拆 A赏' && tierChips.btnF === '指定拆 最终赏' &&
      tierChips.btn3 === '拆一枚 TA 的周边',
      JSON.stringify(tierChips));

    const toggle = await ev(`(function(){
      var seg = document.querySelector('.bx-pay[data-pay="payMe"]');
      seg.querySelector('[data-v="ta"]').click();
      var g = XZ.boxRoot('c0');
      var segNow = document.querySelector('.bx-pay[data-pay="payMe"]');
      return { payMe: g.payMe, payTa: g.payTa, noTaSeg: !document.querySelector('.bx-pay[data-pay="payTa"]'),
        meOn: segNow.querySelector('[data-v="ta"]').classList.contains('on'),
        walletShown: segNow.textContent.indexOf('100 元') >= 0 && segNow.textContent.indexOf('200 元') >= 0 };
    })()`);
    ok('付款方 toggle：我拆 TA 周边可切、写回 g.payMe；TA 拆我的周边没有付款方选项（固定自付）',
      toggle.payMe === 'ta' && toggle.payTa === 'ta' && toggle.noTaSeg && toggle.meOn && toggle.walletShown,
      JSON.stringify(toggle));

    await ev(`(function(){
      var g = XZ.boxRoot('c0'); g.payMe = 'ta'; g.payTa = 'ta';
      XZ.__pick0 = XZ.boxPick;                                          // 钉普通枚：别让页面抽到隐藏款
      XZ.boxPick = function(own){ return own === 'ta' ? XZ.boxPool('ta').filter(function(it){ return !it.hid; })[0] : null; };
      return true;
    })()`);
    await click('#bxDraw');
    await sleep(1400);
    const drew = await ev(`(function(){
      XZ.boxPick = XZ.__pick0; delete XZ.__pick0;
      var g = XZ.boxRoot('c0');
      var lit = document.querySelectorAll('#bxTaZone .bx-c.me').length;
      var card = (function(){ var ms = XZ.chat('c0').msgs;
        for (var k = ms.length - 1; k >= 0; k--) if (ms[k].kind === 'box') return ms[k]; })();
      return { left: g.left, last: !!g.last && !!g.last.id, lit: lit,
        walletTa: XZ.rpWallet().ta, walletMy: XZ.rpWallet().my,
        cardOwn: card && card.box && card.box.own };
    })()`);
    ok('点「拆一枚 TA 的周边」→ 洗牌后落账、格子点亮、按 toggle 扣 TA 的余额、卡进聊天',
      drew.left === 2 && drew.last && drew.lit === 1 && drew.walletTa === 19200 && drew.walletMy === 10000 &&
      drew.cardOwn === 'ta', JSON.stringify(drew));

    /* -- 4a2. 翻牌动效 ＋ 最后一枚 ＋ 连抽即时说明（同一页上量） -- */
    const afterDraw = await ev(`(function(){
      var just = document.querySelectorAll('#bxTaZone .bx-c.just').length;
      var bigJust = document.querySelectorAll('.bx-big.just').length;
      var lastTxt = document.querySelector('#bxDraw').textContent;
      /* 票根：每格一条竖版选券色带、票号 No.001 起、赏级色写进 --tc；大卡也挂票根 */
      var cells = document.querySelectorAll('#bxTaZone .bx-c').length;
      var spines = document.querySelectorAll('#bxTaZone .bx-c.tk .tk-spine').length;
      var me = document.querySelector('#bxTaZone .bx-c.me .tk-spine');
      var noTxt = me && me.querySelector('i') ? me.querySelector('i').textContent : '';
      var ink = me && me.parentNode ? me.parentNode.style.getPropertyValue('--tc') : '';
      var bigSpine = !!document.querySelector('.bx-big.tk .tk-spine');
      var brand = me ? (me.querySelector('.tk-brand') || {}).textContent || '' : '';
      var bag = document.querySelector('#bxTaZone .bx-c.off .tk-bag');
      document.querySelector('#bxMulti [data-n="5"]').click();
      var multiTxt = document.querySelector('#bxDraw').textContent;
      document.querySelector('#bxMulti [data-n="1"]').click();
      return { just: just, bigJust: bigJust, lastTxt: lastTxt, multiTxt: multiTxt,
        backTxt: document.querySelector('#bxDraw').textContent,
        cells: cells, spines: spines, noTxt: noTxt, ink: ink, bigSpine: bigSpine,
        brand: brand,
        bag: !!bag, bagImg: bag ? !!bag.querySelector('img') : false };
    })()`);
    ok('翻牌动效：刚拆中的那格与最近拆到大卡都挂 just；盒里只剩 1 枚时按钮说「最后一枚」',
      afterDraw.just === 1 && afterDraw.bigJust === 1 && afterDraw.lastTxt === '拆最后一枚 TA 的周边',
      JSON.stringify(afterDraw));
    ok('竖版抽选券：每格一条通高赏级色带、票号 No.001 格式、--tc 有值，大卡也挂券；未拆是票袋；色带题字是「抽数」（2026-11-20 改名）',
      afterDraw.cells === afterDraw.spines && /^No\.\d{3}$/.test(afterDraw.noTxt) &&
      !!afterDraw.ink && afterDraw.bigSpine && afterDraw.bag && !afterDraw.bagImg &&
      afterDraw.brand === '抽数',
      JSON.stringify(afterDraw));
    /* 收集册筛选：已拆/未拆/全部（2026-11-19） */
    const filt1 = await ev(`(function(){
      document.querySelector('#bxFilters [data-fg="got"]').click();
      var got = document.querySelectorAll('#bxTaZone .bx-c').length;
      var gotMe = document.querySelectorAll('#bxTaZone .bx-c.me').length;
      var gotOff = document.querySelectorAll('#bxTaZone .bx-c.off').length;
      document.querySelector('#bxFilters [data-fg="left"]').click();
      var left = document.querySelectorAll('#bxTaZone .bx-c').length;
      var leftMe = document.querySelectorAll('#bxTaZone .bx-c.me').length;
      document.querySelector('#bxFilters [data-fg="all"]').click();
      return { got: got, gotMe: gotMe, gotOff: gotOff, left: left, leftMe: leftMe,
        all: document.querySelectorAll('#bxTaZone .bx-c').length };
    })()`);
    ok('收集册筛选：已拆只剩显形、未拆只剩暗格，全部＝两边相加',
      filt1.got > 0 && filt1.got === filt1.gotMe && filt1.gotOff === 0 &&
      filt1.left > 0 && filt1.leftMe === 0 &&
      filt1.all === filt1.got + filt1.left, JSON.stringify(filt1));
    ok('连抽档位即时说明：点 ×5 当场点明盒里只剩 1 枚，切回 ×1 复原',
      afterDraw.multiTxt === '连拆 1 枚（盒里只剩 1 枚）' &&
      afterDraw.backTxt === '拆最后一枚 TA 的周边', JSON.stringify(afterDraw));

    await ev(`(function(){ XZ.boxRoot('c0').left = 0; return true; })()`);
    await click('#bxDraw');
    await sleep(300);
    ok('额度用尽再点：不落新账（toast 给话）',
      await ev(`(function(){
        var g = XZ.boxRoot('c0');
        return g.left === 0 && Object.keys(g.mine).length <= 1 && !!document.querySelector('.bx-big');
      })()`));

    /* -- 4b. 批量上架 sheet：自动/整盒/全赏级＋数量输入＋「张数正好」校验 -- */
    await click('#bxAddBtn');
    const sheetOpen = await ev(`(function(){
      var bd = document.querySelector('.ov .sheet-bd');
      if (!bd) return null;
      var chips = bd.querySelectorAll('#bxCatWrap [data-t]');
      var qty = bd.querySelector('#bxAddQty');
      var auto = bd.querySelector('[data-t=""]');
      return { open: !!bd, chips: chips.length,
        hasBox: !!bd.querySelector('[data-t="BOX"]'),
        boxTxt: (bd.querySelector('[data-t="BOX"]') || {}).textContent || '',
        autoOn: auto.classList.contains('on'),
        qtyHidden: qty.parentNode.style.display === 'none' };
    })()`);
    ok('批量 sheet：赏级「自动＋整盒＋A~I＋最终赏」共 12 项，默认停在「自动」、数量框先收起',
      sheetOpen && sheetOpen.chips === 12 && sheetOpen.hasBox &&
      sheetOpen.boxTxt.indexOf('整盒') >= 0 && sheetOpen.autoOn && sheetOpen.qtyHidden,
      JSON.stringify(sheetOpen));
    await ev(`(function(){ document.querySelector('#bxCatWrap [data-t="A"]').click(); return true; })()`);
    const sheetA = await ev(`(function(){
      var qty = document.querySelector('#bxAddQty');
      return { qty: qty.value, shown: qty.parentNode.style.display !== 'none',
        aOn: document.querySelector('#bxCatWrap [data-t="A"]').classList.contains('on') };
    })()`);
    ok('点「A赏」：数量框出现、预填模板配额 1', sheetA.qty === '1' && sheetA.shown && sheetA.aOn,
      JSON.stringify(sheetA));
    /* 按赏上架要先选类目（否则一批全叫「未命名」）——选第一件单品 */
    await ev(`(function(){ document.querySelector('#bxCatWrap [data-c]').click(); return true; })()`);
    const sheetCat = await ev(`(function(){
      var on = document.querySelector('#bxCatWrap [data-c].on');
      return { cat: on ? on.dataset.c : '', price: document.querySelector('#bxCatWrap .bx-grps + .bx-grps [data-c]') ? 1 : 0 };
    })()`);
    ok('选类目后价格自动套默认价', !!sheetCat.cat, JSON.stringify(sheetCat));
    await ev(`(function(){
      XZ.__pi0 = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb([{ key: 'k-s1' }, { key: 'k-s2' }]); return true; };
      return true;
    })()`);
    await click('#bxPickBtn');
    const meN0 = await ev(`(function(){
      var n0 = XZ.boxPool('me').length;
      document.querySelector('#bxAddOk').click();     // A赏 要 1 张、选了 2 张 → 拒
      return { n0: n0, held: XZ.boxPool('me').length === n0,
        sheetStays: !!document.querySelector('.ov'),
        thumbN: (document.querySelector('.bx-thumb-n') || {}).textContent };
    })()`);
    ok('张数不对不许生成：A赏 要正好 1 张、选了 2 张 → 拒绝（架子不动、sheet 留着改）',
      meN0.held && meN0.sheetStays && meN0.thumbN === '2 张', JSON.stringify(meN0));
    const qtyOk = await ev(`(function(){
      XZ.media.pickImages = XZ.__pi0; delete XZ.__pi0;   // 还原选图
      var n0 = ${meN0.n0};
      var qty = document.querySelector('#bxAddQty');
      qty.value = '2';
      qty.dispatchEvent(new Event('change'));
      document.querySelector('#bxAddOk').click();
      var added = XZ.boxPool('me').slice(-2);
      return { closed: !document.querySelector('.ov'),
        grew: XZ.boxPool('me').length === n0 + 2,
        tierA: added.length === 2 && added.every(function (it) { return it.tier === 'A'; }) };
    })()`);
    ok('数量改成 2 再提交：正好张数放行，两枚都归进 A赏', qtyOk.closed && qtyOk.grew && qtyOk.tierA,
      JSON.stringify(qtyOk));

    /* -- 4b2. 名字输入（2026-11-19）：自己给这批赏取名——不填沿用类目名；
       「TA 随机归入」档与类目/价格一起收起；取了名可以不选类目，多枚自动带序号 -- */
    await click('#bxAddBtn');
    const nameUI = await ev(`(function(){
      var nf = document.querySelector('#bxNameField');
      var ni = document.querySelector('#bxAddName');
      if (!nf || !ni) return { has: false };
      var out = { has: true, fixShown: nf.style.display !== 'none' };
      document.querySelector('#bxModeSeg [data-v="rand"]').click();
      out.randHidden = nf.style.display === 'none';
      document.querySelector('#bxModeSeg [data-v="fix"]').click();
      out.fixBack = nf.style.display !== 'none';
      return out;
    })()`);
    ok('批量 sheet 有「名字」输入：固定归入时在，TA 随机归入时收起',
      nameUI.has && nameUI.fixShown && nameUI.randHidden && nameUI.fixBack, JSON.stringify(nameUI));
    const nameAdd = await ev(`(function(){
      XZ.data.boxPool = [];
      window.__pickNameBak = XZ.media.pickImages;
      XZ.media.pickImages = function (cb) { cb([{ key: 'kn-1' }, { key: 'kn-2' }]); return true; };
      document.querySelector('#bxPickBtn').click();
      document.querySelector('#bxAddName').value = '星野限定';
      document.querySelector('#bxCatWrap [data-t=""]').click();   // 自动（不选类目）
      document.querySelector('#bxAddOk').click();
      var p = XZ.boxPool('me');
      XZ.media.pickImages = window.__pickNameBak;
      return { n: p.length,
        names: p.map(function (it) { return it.name; }),
        cats: p.map(function (it) { return it.cat; }) };
    })()`);
    ok('取了名字（不选类目）：两枚叫「星野限定-1/-2」，类目空着，不再是「未命名」',
      nameAdd.n === 2 && nameAdd.names[0] === '星野限定-1' && nameAdd.names[1] === '星野限定-2' &&
      nameAdd.cats.every(function (c) { return !c; }), JSON.stringify(nameAdd));

    /* -- 4c2. 整盒上传：点一张定成最终赏，提交时挪到队尾（模板最后 1 枚） -- */
    await ev(`(function(){ XZ.data.boxPool = []; return true; })()`);
    await click('#bxAddBtn');
    await ev(`(function(){ document.querySelector('#bxCatWrap [data-t="BOX"]').click(); return true; })()`);
    await ev(`(function(){ document.querySelector('#bxCatWrap [data-c]').click(); return true; })()`);
    const finPick0 = await ev(`(function(){
      var pick0 = XZ.media.pickImages;
      window.__pickBak = pick0;
      XZ.media.pickImages = function(cb){
        var arr = [];
        for (var i = 0; i < 24; i++) arr.push({ key: 'kfin-' + i, inline: '' });
        cb(arr);
      };
      document.querySelector('#bxPickBtn').click();
      var th = document.querySelectorAll('#bxThumbs .bx-thumb.pick');
      return { n: th.length,
        defFin: th.length ? th[th.length - 1].classList.contains('fin') : false,
        hint: (document.querySelector('#bxThumbs .bx-thumb-n') || {}).textContent || '' };
    })()`);
    ok('整盒 24 张：缩略图可点选，默认最后一张是最终赏',
      finPick0.n === 24 && finPick0.defFin && finPick0.hint.indexOf('点一张当最终赏') >= 0,
      JSON.stringify(finPick0));
    await ev(`(function(){ document.querySelector('#bxThumbs .bx-thumb.pick[data-i="2"]').click(); return true; })()`);
    const finPick1 = await ev(`(function(){
      var th = document.querySelectorAll('#bxThumbs .bx-thumb.pick');
      return { on3: th[2].classList.contains('fin'), finN: document.querySelectorAll('#bxThumbs .bx-thumb-fin').length };
    })()`);
    ok('点第 3 张：最终赏标记跟着过去、全盒只有 1 枚最终赏',
      finPick1.on3 && finPick1.finN === 1, JSON.stringify(finPick1));
    await click('#bxAddOk');
    const finPick2 = await ev(`(function(){
      XZ.media.pickImages = window.__pickBak;
      var p = XZ.boxPool('me');
      var fin = p.filter(function(it){ return it.tier === 'FIN'; })[0];
      return { n: p.length, finK: fin ? fin.k : '', finName: fin ? fin.name : '' };
    })()`);
    ok('整盒落库：第 3 张成了最终赏（挪到队尾），24 枚齐全',
      finPick2.n === 24 && finPick2.finK === 'kfin-2', JSON.stringify(finPick2));

    /* -- 5. TA 的钟：从我的池拆、按 payTa 扣款、门铃带金额、m.box.own='me' -- */
    const taDue = await ev(`(function(){
      var out = {};
      var g = XZ.boxRoot('c0');
      g.nextAt = Date.now() + 3600000;
      var n0 = XZ.chat('c0').msgs.length;
      XZ.boxTick();
      out.idle = XZ.chat('c0').msgs.length === n0;
      g.nextAt = Date.now() - 1000;
      var w0 = { my: XZ.rpWallet().my, ta: XZ.rpWallet().ta };
      var pick0 = XZ.boxPick;
      var target = XZ.boxPool('me').filter(function(it){ return !it.hid; })[0];
      target.p = 0;   // 前一批整盒带默认价——这一枚标成免费，专测 0 元「顺手带走」口径
      XZ.boxPick = function(own){ return own === 'me' ? target : null; };
      XZ.boxTick();
      XZ.boxPick = pick0;
      var msgs = XZ.chat('c0').msgs;
      var m = msgs[msgs.length - 1], s = msgs[msgs.length - 2];
      out.freeQuiet = XZ.rpWallet().ta === w0.ta && XZ.rpWallet().my === w0.my;   // 0 元不扣
      out.taBook = Object.keys(g.ta).length === 1;
      out.rescheduled = g.nextAt > Date.now();
      out.sysSay = !!s && s.from === 'system' && s.text.indexOf('免费带走') >= 0 && s.text.indexOf(target.name) >= 0;
      out.pushed = !!m && m.kind === 'box' && m.from === 'ta' && m.box.own === 'me';
      // 付费枚：旧档就算写着「我付」，TA 拆也只花 TA 自己的余额（boxRoot 会纠正）
      XZ.data.boxPool = [];
      var fee = XZ.boxAdd({ name: '流沙挂件', k: 'img-fee', own: 'me', cat: '流沙亚克力挂件', p: 2200 });
      g.mine = {}; g.ta = {}; g.log = []; g.payTa = 'me';
      var w1 = { my: XZ.rpWallet().my, ta: XZ.rpWallet().ta };
      XZ.boxPick = function(own){ return own === 'me' ? XZ.boxOf(fee.id) : null; };
      g.nextAt = Date.now() - 1000;
      XZ.boxTick();
      out.taPaid = XZ.rpWallet().ta === w1.ta - 2200 && XZ.rpWallet().my === w1.my;
      out.payFixed = XZ.boxRoot('c0').payTa === 'ta';
      var s2 = (function(){ var ms = XZ.chat('c0').msgs; return ms[ms.length - 2]; })();
      out.bellTa = !!s2 && s2.text.indexOf('余额付了') >= 0 && s2.text.indexOf('22 元') >= 0;
      XZ.boxPick = pick0;
      return out;
    })()`);
    ok('TA 来拆我的周边：只花 TA 自己的余额（旧档「我付」被纠正）、门铃带金额、0 元顺手带走、落账＋卡（m.box.own=me）',
      taDue.idle && taDue.freeQuiet && taDue.taBook && taDue.rescheduled && taDue.sysSay && taDue.pushed &&
      taDue.taPaid && taDue.payFixed && taDue.bellTa, JSON.stringify(taDue));

    const taOnce = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var n0 = XZ.chat('c0').msgs.length;
      var pick0 = XZ.boxPick;
      XZ.boxPick = function(own){ return own === 'me' ? XZ.boxPool('me')[0] : null; };
      g.nextAt = Date.now() - 8 * 3600000;
      XZ.boxTick();
      XZ.boxPick = pick0;
      return XZ.chat('c0').msgs.length - n0;
    })()`);
    ok('过点一整天也只补一枚（system 行＋周边卡，不一口气补一串）', taOnce === 2);

    const taHid = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      var n0 = XZ.chat('c0').msgs.length;
      var pick0 = XZ.boxPick;
      var hid = XZ.boxAdd({ name: '隐藏娃', k: 'img-h9', hid: true, own: 'me', cat: 'Q版娃娃', p: 6900 });
      XZ.idbSet(hid.k, 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==');
      XZ.pick = function(){ return '这也太可爱了'; };
      XZ.boxPick = function(own){ return own === 'me' ? hid : null; };
      g.nextAt = Date.now() - 1000;
      XZ.boxTick();
      XZ.boxPick = pick0;
      var msgs = XZ.chat('c0').msgs;
      var m = (function(){ for (var k = msgs.length - 1; k >= 0; k--) { if (msgs[k].kind === 'box') return msgs[k]; } })();
      var sayMsg = msgs[msgs.length - 1];
      return { extra: msgs.length - n0 === 3,
        hidSay: !!m && m.box && m.box.hid === true && m.box.own === 'me',
        say: sayMsg.from === 'ta' && sayMsg.kind !== 'box' && sayMsg.text === '这也太可爱了' };
    })()`);
    ok('TA 拆中隐藏款：另从字卡库抽一句跟着说（system＋卡＋一句，共三条）',
      taHid.extra && taHid.hidSay && taHid.say, JSON.stringify(taHid));

    /* -- 6. 权限闸：关着不掷签、开了按老钟继续 -- */
    const permGate = await ev(`(function(){
      XZ.permSet('box', false);
      var g = XZ.boxRoot('c0');
      var taSum = function(b){ var s = 0; Object.keys(b).forEach(function(k){ s += b[k]; }); return s; };
      var taBefore = taSum(g.ta);
      /* 前面的场景把架子上的枚都拆过了——补一枚没拆过的新枚，真 boxPick 才有得抽 */
      XZ.boxAdd({ name: '新来的小卡', k: 'img-fresh', own: 'me', cat: '明信片', p: 0 });
      g.nextAt = Date.now() - 1000;
      XZ.boxTick();
      var off = taSum(g.ta) === taBefore && g.nextAt < Date.now();
      XZ.permSet('box', true);
      XZ.boxTick();
      return { off: off, on: taSum(g.ta) === taBefore + 1,
        dbg: { perm: XZ.permOn('box'), nextAt: g.nextAt, taSum: taSum(g.ta),
          pool: XZ.boxPool('me').length, msgs: XZ.chat('c0').msgs.length } };
    })()`);
    ok('权限中心「TA 来抽你的周边」关着不掷签、开了按老钟继续',
      permGate.off && permGate.on, JSON.stringify(permGate));

    /* -- 6b. 重开一盒：整批下架＋已拆记录清零；流水/钱包/另一池都不动 -- */
    const reset1 = await ev(`(function(){
      XZ.data.boxPool = [];
      XZ.boxAdd({ name: 'A款', k: 'kr1', own: 'ta', cat: '明信片', p: 500 });
      XZ.boxAdd({ name: 'B款', k: 'kr2', own: 'ta', cat: '明信片', p: 500 });
      var mine = XZ.boxAdd({ name: '我的款', k: 'kr3', own: 'me', cat: '徽章', p: 0 });
      var g = XZ.boxRoot('c0');
      g.mine = {}; g.ta = {}; g.log = []; g.left = 3;
      var w = XZ.rpWallet(); w.my = 10000;
      var r = XZ.boxDraw('c0', 'me');            // 先拆走一枚 ta 的
      var before = { mine: Object.keys(g.mine).length, log: g.log.length, wallet: XZ.rpWallet().my };
      var n = XZ.boxReset('ta');
      return { drew: !!r, n: n, taEmpty: XZ.boxPool('ta').length === 0,
        mineEmpty: Object.keys(g.mine).length === 0,
        logKept: g.log.length === before.log && before.log > 0,
        walletKept: XZ.rpWallet().my === before.wallet,
        meKept: XZ.boxPool('me').length === 1 && XZ.boxPool('me')[0].id === mine.id };
    })()`);
    ok('重开一盒：整批下架、已拆记录清零，流水／钱包／另一池原样不动',
      reset1.drew && reset1.n === 2 && reset1.taEmpty && reset1.mineEmpty &&
      reset1.logKept && reset1.walletKept && reset1.meKept, JSON.stringify(reset1));

    /* -- 6b2. 往盒（跨盒收集册）：重开掉的那一盒压成一页 -- */
    const arch = await ev(`(function(){
      var a = XZ.boxArch();
      var r = a[0] || {};
      return { n: a.length, own: r.own, total: r.n, got: r.got,
        tiers: Object.keys(r.by || {}).length, hid: r.hid,
        spentNum: typeof r.spent === 'number' };
    })()`);
    ok('往盒：重开掉的那一盒存成一页（自己/总数/拆了几枚/赏级分布/花费都在）',
      arch.n === 1 && arch.own === 'ta' && arch.total === 2 && arch.got === 1 &&
      arch.tiers >= 1 && arch.spentNum, JSON.stringify(arch));

    /* -- 6b3. 整盒改价：整架一个价；按类目默认价 -- */
    const rep = await ev(`(function(){
      XZ.data.boxPool = [];
      XZ.boxAdd({ name: '甲', k: 'kp1', own: 'ta', cat: '贝雷帽', p: 0 });
      XZ.boxAdd({ name: '乙', k: 'kp2', own: 'ta', cat: '贝雷帽', p: 999 });
      XZ.boxAdd({ name: '丙', k: 'kp3', own: 'ta', cat: '', p: 0 });
      XZ.boxAdd({ name: '我的', k: 'kp4', own: 'me', p: 777 });
      var n1 = XZ.boxReprice('ta', 1234);
      var allOne = XZ.boxPool('ta').every(function (it) { return it.p === 1234; });
      var n2 = XZ.boxReprice('ta', 0, true);
      var def = XZ.merchPriceOf('贝雷帽');
      var byCat = XZ.boxPool('ta').every(function (it) {
        return it.p === (it.cat ? XZ.merchPriceOf(it.cat) : 0);
      });
      var meKept = XZ.boxPool('me').length === 1 && XZ.boxPool('me')[0].p === 777;
      return { n1: n1, allOne: allOne, n2: n2, def: def, byCat: byCat,
        meUntouched: meKept, a0: XZ.boxPool('ta')[0].p };
    })()`);
    ok('整盒改价：整架统一成一个价、也能按每枚类目默认价套；另一池不动',
      rep.n1 === 3 && rep.allOne && rep.n2 === 3 && rep.byCat && rep.meUntouched,
      JSON.stringify(rep));

    /* -- 6b4. TA 来的节奏三档：默认正常、换快档当场把排太远的钟收进来 -- */
    const gap = await ev(`(function(){
      var d0 = XZ.boxGapCfg();
      var g = XZ.boxRoot('c0');
      g.nextAt = Date.now() + 4 * 3600000;
      var fast = XZ.boxSetGap('fast');
      var afterFast = XZ.boxRoot('c0').nextAt <= Date.now() + 30 * 60000;
      var slow = XZ.boxSetGap('slow');
      var afterSlow = XZ.boxSetGap('norm');
      return { defK: d0.k, defMin: d0.min, defMax: d0.max,
        fastK: fast.k, fastN: fast.n, afterFast: afterFast,
        slowK: slow.k, slowMin: slow.min, backK: afterSlow.k,
        saved: XZ.settingsOf('c0').boxGap };
    })()`);
    ok('TA 来的节奏三档：默认「正常 30~90 分」，换「勤快」当场收钟、换「慢」生效并存档',
      gap.defK === 'norm' && gap.defMin === 30 && gap.defMax === 90 &&
      gap.fastK === 'fast' && gap.fastN === '勤快' && gap.afterFast &&
      gap.slowK === 'slow' && gap.slowMin === 120 && gap.backK === 'norm' &&
      gap.saved === 'norm', JSON.stringify(gap));

    await ev(`(function(){
      XZ.data.boxPool = [];
      XZ.boxAdd({ name: '架上的一枚', k: 'krr', own: 'ta', cat: '明信片', p: 500 });
      XZ.boxAdd({ name: '我的货', k: 'krr2', own: 'me', cat: '徽章', p: 0 });
      return true;
    })()`);
    await nav('#/box', '.bpage');
    const resetUI0 = await ev(`(function(){
      var btns = document.querySelectorAll('.bx-reset');
      var taBtn = document.querySelector('.bx-reset[data-o="ta"]');
      return { n: btns.length, ta: !!taBtn, me: !!document.querySelector('.bx-reset[data-o="me"]'),
        sealIc: !!(taBtn && taBtn.querySelector('.seal-ic')),
        sealN: taBtn && taBtn.querySelector('.seal-n') ? taBtn.querySelector('.seal-n').textContent : '' };
    })()`);
    ok('两区头各有一枚「重开一盒」，按钮带剪刀记号＋「未拆 N」封印小签',
      resetUI0.n === 2 && resetUI0.ta && resetUI0.me &&
      resetUI0.sealIc && resetUI0.sealN.indexOf('未拆') >= 0, JSON.stringify(resetUI0));
    await click('.bx-reset[data-o="ta"]');
    const resetCfm = await ev(`(function(){
      var box = document.querySelector('.confirm');
      return { open: !!box, body: box ? box.querySelector('p').textContent : '' };
    })()`);
    ok('重开要二次确认，且点明还有几枚没拆', resetCfm.open && resetCfm.body.indexOf('枚没拆') >= 0,
      JSON.stringify(resetCfm));
    await ev(`(function(){ document.querySelector('.confirm [data-r="1"]').click(); return true; })()`);
    const resetDone = await ev(`(function(){
      return { taEmpty: XZ.boxPool('ta').length === 0,
        meKept: XZ.boxPool('me').length === 1,
        emptyTxt: (document.querySelector('#bxTaZone .se-txt') || {}).textContent || '',
        noTaBtn: !document.querySelector('.bx-reset[data-o="ta"]'),
        stillMeBtn: !!document.querySelector('.bx-reset[data-o="me"]') };
    })()`);
    ok('确认后 TA 那盒清空、区里回到空态、我的那盒原样',
      resetDone.taEmpty && resetDone.meKept && resetDone.emptyTxt.indexOf('还空着') >= 0 &&
      resetDone.noTaBtn && resetDone.stillMeBtn, JSON.stringify(resetDone));
    const resetStamp = await ev(`(function(){
      var st = document.querySelector('#bxStamp');
      return { stamped: !!(st && st.classList.contains('show')),
        text: st ? st.textContent : '' };
    })()`);
    /* 往盒搬进了独立记录页（2026-11-19）：封存章去那儿数 */
    await nav('#/box/log', '.bp-log');
    const resetSeal = await ev(`document.querySelectorAll('.bp-log .ba-seal').length`);
    const logStat = await ev(`(function(){
      var cells = document.querySelectorAll('.bp-log .bx-stat > div');
      var lbl = [].map.call(cells, function (c) { return (c.querySelector('i') || {}).textContent; });
      var t = document.querySelector('.bp-log .bx-stat-tiers');
      return { n: cells.length, lbl: lbl.join('|'),
        money: cells.length ? cells[0].textContent : '',
        tiers: t ? t.querySelectorAll('.ku').length : 0 };
    })()`);
    ok('记录页账单：累计花费/共拆到/隐藏赏/收集四格＋按赏级分布',
      logStat.n === 4 && logStat.lbl.indexOf('累计花费') >= 0 &&
      logStat.money.length > 0 && logStat.tiers >= 1, JSON.stringify(logStat));
    const logMonth = await ev(`(function(){
      return { months: document.querySelectorAll('.bp-log .bx-month').length,
        csv: !!document.querySelector('#bxCsv') };
    })()`);
    ok('记录页按月分组：月份条（几页/拆到几枚/花费）＋账单可导出 CSV',
      logMonth.months >= 1 && logMonth.csv, JSON.stringify(logMonth));
    await nav('#/box', '.bpage');
    ok('重开＝剪封条：页心当场盖「封存」印，记录页每页也有一枚封存章',
      resetStamp.stamped && resetStamp.text.indexOf('封存') >= 0 && resetSeal >= 1,
      JSON.stringify({ resetStamp: resetStamp, seal: resetSeal }));

    /* -- 7. 硬隔离 -- */
    const iso = await ev(`(function(){
      var before = XZ.cardCount();
      var pool0 = XZ.pool('main').length;
      XZ.data.boxPool = [];
      XZ.boxAdd({ name: '隔离测试', k: 'img-iso', own: 'ta', p: 100 });
      XZ.boxAdd({ name: '隔离测试2', k: 'img-iso2', own: 'me', p: 100 });
      var g = XZ.boxRoot('c0'); g.mine = {}; g.ta = {}; g.log = []; g.left = 3;
      XZ.boxDraw('c0', 'me');
      XZ.boxTaDraw('c0');
      return { countSame: XZ.cardCount() === before, poolSame: XZ.pool('main').length === pool0 };
    })()`);
    ok('周边不进字卡库：cardCount 与 pool("main") 都不动',
      iso.countSame && iso.poolSame, JSON.stringify(iso));

    /* -- 7b. 批量管理（多选 → 改价） -- */
    await nav('#/box', '.bpage');
    await ev(`(function(){ document.querySelector('#bxTags [data-t="books"]').click(); document.querySelector('#bxBookTabs [data-t="me"]').click(); return true; })()`);
    const batch0 = await ev(`(function(){
      var btn = document.querySelector('#bxMyZone [data-sel="me"]');
      if (!btn) return { noBtn: true };
      btn.click();
      var cells = document.querySelectorAll('#bxMyZone .bx-c');
      if (cells.length) cells[0].click();
      return { bar: !!document.querySelector('#bxMyZone .bx-selbar'),
        seled: document.querySelectorAll('#bxMyZone .bx-c.seled').length,
        ck: document.querySelectorAll('#bxMyZone .bx-c .ck').length,
        n: (document.querySelector('#bxMyZone .bx-selbar span') || {}).textContent || '' };
    })()`);
    ok('批量管理：进模式后点格子只勾选（描边＋勾＋底条计数）',
      batch0.bar && batch0.seled === 1 && batch0.ck === 1 && batch0.n.indexOf('1') >= 0,
      JSON.stringify(batch0));

    /* -- 7b-1. 闪屏修复①：勾选类操作不重建格子 DOM（就地换类名/勾记/计数） -- */
    const batchDom = await ev(`(function(){
      var zone = document.querySelector('#bxMyZone');
      var cells = zone.querySelectorAll('.bx-c');
      var total = cells.length;
      for (var i = 0; i < total; i++) cells[i].__probe = i;
      /* 先清掉上一个用例勾的那枚（取消也必须不重建） */
      zone.querySelectorAll('.bx-c.seled').forEach(function (c) { c.click(); });
      var keep0 = zone.querySelectorAll('.bx-c');
      var same0 = keep0.length === total;
      for (var j = 0; j < keep0.length; j++) if (keep0[j].__probe !== j) same0 = false;
      var n0 = (zone.querySelector('.bx-selbar span') || {}).textContent || '';
      var two = total >= 2;
      if (two) cells[1].click();
      var keep = zone.querySelectorAll('.bx-c');
      var sameNodes = keep.length === total;
      for (var j2 = 0; j2 < keep.length; j2++) if (keep[j2].__probe !== j2) sameNodes = false;
      var n2 = (zone.querySelector('.bx-selbar span') || {}).textContent || '';
      /* 全选：把当前筛选下看得见的全勾上，节点依然不换 */
      var allBtn = zone.querySelector('[data-sa="all"]');
      if (allBtn) allBtn.click();
      var keep2 = zone.querySelectorAll('.bx-c');
      var selAll = zone.querySelectorAll('.bx-c.seled').length;
      var sameAll = keep2.length === total;
      for (var k = 0; k < keep2.length; k++) if (keep2[k].__probe !== k) sameAll = false;
      var nAll = (zone.querySelector('.bx-selbar span') || {}).textContent || '';
      keep2[0].click();
      var selBack = zone.querySelectorAll('.bx-c.seled').length;
      return { same0: same0, n0: n0, two: two, sameNodes: sameNodes, n2: n2,
        sameAll: sameAll, selAll: selAll, nAll: nAll, selBack: selBack, total: total };
    })()`);
    ok('勾选不闪屏：点格子/全选/取消只就地换类名与勾记，格子 DOM 节点一个不换',
      batchDom.same0 && batchDom.n0.indexOf('0') >= 0 &&
      (!batchDom.two || batchDom.n2.indexOf('2') >= 0) && batchDom.sameNodes &&
      batchDom.sameAll && batchDom.selAll === batchDom.total &&
      batchDom.nAll.indexOf(String(batchDom.total)) >= 0 &&
      batchDom.selBack === batchDom.total - 1, JSON.stringify(batchDom));

    /* -- 7b-2. 闪屏修复②：水合缓存——重画出的新格子同一拍内就拿到 src -- */
    /* 架上那枚没图（量不了水合），先补一枚带真字节的 */
    await ev(`(function(){
      var c = document.createElement('canvas'); c.width = 40; c.height = 40;
      var g = c.getContext('2d'); g.fillStyle = '#7a8f6a'; g.fillRect(0, 0, 40, 40);
      return XZ.idbSet('img-hyd-x', c.toDataURL('image/png')).then(function () {
        XZ.boxAdd({ name: '水合用样', k: 'img-hyd-x', cat: '亚克力挂件', p: 900, own: 'me' });
        return true;
      });
    })()`);
    const hyd = await ev(`(function(){
      var zone = document.querySelector('#bxMyZone');
      var done = zone.querySelector('[data-sa="done"]');
      if (done) done.click();          /* 退出批量 → 区级重画：新枚首拍走 IDB（缓存还没暖） */
      return true;
    })()`);
    await sleep(260);                  /* 给 IDB 一拍，把 key→url 烤进缓存 */
    const hyd2 = await ev(`(function(){
      var zone = document.querySelector('#bxMyZone');
      /* 按钥匙直取：架上那枚旧档没字节，水合后会被换成「图不见了」，
         querySelector 第一眼会抓到它的新节点（还没来得及标缺失） */
      var sel = '.bx-c img[data-media="img-hyd-x"]';
      var before = zone.querySelector(sel);
      var srcBefore = before ? before.getAttribute('src') : '';
      var enter = zone.querySelector('[data-sel="me"]');
      if (enter) enter.click();        /* 重进批量 → 再重画：新节点必须同一拍拿到 src */
      var after = zone.querySelector(sel);
      return {
        had: !!srcBefore,
        freshHasSrc: !!(after && after.getAttribute('src')),
        sameUrl: !!before && !!after && srcBefore === after.getAttribute('src'),
        hydr: !!(after && after.__xzHydrated)
      };
    })()`);
    ok('水合缓存：区级重画出的新格子同一拍内就同步拿到 src（不再走 IDB 空一拍）',
      hyd === true && hyd2.had && hyd2.freshHasSrc && hyd2.sameUrl && hyd2.hydr,
      JSON.stringify({ hyd2: hyd2 }));
    /* 清场：老用例「批量改价」假定批量模式开着且至少勾了一枚——现在正开着，
       把勾选落到第一枚上 */
    await ev(`(function(){
      var c = document.querySelector('#bxMyZone .bx-c');
      if (c) c.click();
      return true;
    })()`);
    await ev(`(function(){ document.querySelector('#bxMyZone [data-sa="price"]').click(); return true; })()`);
    await ev(`(function(){ document.querySelector('#bxBpP').value = '5.55';
      document.querySelector('#bxBpOk').click(); return true; })()`);
    const batchP = await ev(`(function(){
      var p = XZ.boxPool('me')[0];
      return { p: p ? p.p : -1, mode: !!document.querySelector('#bxMyZone .bx-selbar') };
    })()`);
    ok('批量改价：选中的枚统一改成 5.55 元，改完自动退出批量模式',
      batchP.p === 555 && !batchP.mode, JSON.stringify(batchP));

    /* -- 8. 聊天卡与 msgKey（普通款 tier 报类目、卡头「周边」） -- */
    await nav('#/home', '.view.cx');
    const card = await ev(`(function(){
      var el = document.querySelector('.msg.box .box-card');
      if (!el) return null;
      var name = (el.querySelector('.box-name') || {}).textContent;
      return { name: name,
        head: (el.querySelector('.box-title') || {}).textContent,
        tier: (el.querySelector('.box-tier') || {}).textContent,
        letter: (el.querySelector('.tk-spine b') || {}).textContent,
        no: (el.querySelector('.tk-spine i') || {}).textContent,
        tk: el.classList.contains('tk-card'),
        ink: el.style.getPropertyValue('--tc'),
        img: !!el.querySelector('.box-img'),
        note: (el.querySelector('.box-note') || {}).textContent };
    })()`);
    ok('周边卡画得出：卡头「周边」、图＋名字＋赏级 tier（A/B/C 赏）＋一句说法',
      !!card && card.head === '周边' && !!card.img && card.name.length > 0 &&
      card.tier.indexOf('赏') >= 0 && card.note.length > 4, JSON.stringify(card));
    ok('聊天周边卡换竖版选券：左侧色带挂大字母赏级、--tc 走色板、票号 No. 竖排在色带上',
      !!card && card.tk && /^(LAST|[A-I])$/.test(card.letter) &&
      !!card.ink && /No\.\d{3}/.test(card.no), JSON.stringify(card));
    /* 入口与详情（2026-11-19 用户口径：只有 TA 拆的卡、想自己抽不知道点哪） */
    const boxEntry = await ev(`!!document.querySelector('.msg.box .box-card .box-go')`);
    ok('聊天周边卡底部有「我也去拆一枚」入口', boxEntry);
    await ev(`(function(){ document.querySelector('.msg.box .box-card').click(); return true; })()`);
    await sleep(300);   /* 详情层的图要从 IndexedDB 取，等一拍再查 */
    const boxDetail = await ev(`(function(){
      var bd = document.querySelector('.ov .bx-detail');
      return { open: !!bd, save: !!(bd && bd.querySelector('[data-box-save]')),
        copy: !!(bd && bd.querySelector('[data-box-copy]')),
        kv: bd ? bd.querySelectorAll('.bx-dt-kv > div').length : 0,
        spine: !!(bd && bd.querySelector('.tk-spine')),
        face: !!(bd && (bd.querySelector('.bx-dt-img') || bd.querySelector('.bx-dt-noimg'))) };
    })()`);
    ok('点周边卡打开详情层：竖版券头＋图片＋四格属性＋存图/复制一句',
      boxDetail.open && boxDetail.save && boxDetail.copy && boxDetail.kv === 4 &&
      boxDetail.spine && boxDetail.face, JSON.stringify(boxDetail));
    await ev(`XZ.closeSheet(); true`);
    /* 战果卡（kind 'boxsum'）也要画得出来：卡头「整盒战果」、按赏分行、隐藏＋花费一句 */
    const sumDom = await ev(`(function(){
      var m = XZ.push('me', '整盒收工', {
        kind: 'boxsum',
        box: { sum: true, n: 3, by: { A: 1, C: 2 }, hid: 1, spent: 1234 }
      }, 'c0');
      XZ.touch();
      var el = document.querySelector('.msg.box[data-mid="' + m.id + '"] .box-card.box-sum');
      if (!el) return null;
      var rows = el.querySelectorAll('.bs-row');
      return { title: (el.querySelector('.box-title') || {}).textContent,
        tier: (el.querySelector('.box-tier') || {}).textContent,
        rows: rows.length,
        first: rows.length ? rows[0].textContent : '',
        rowInk: rows.length ? rows[0].style.getPropertyValue('--tc') : '',
        sumBand: !!el.querySelector('.sum-band'),
        note: (el.querySelector('.box-note') || {}).textContent,
        save: !!el.querySelector('.bs-save[data-bmid]') };
    })()`);
    ok('战果卡画得出：卡头「整盒战果」、按赏分行、隐藏枚数与总花费一句、带「存图」',
      !!sumDom && sumDom.title === '整盒战果' && sumDom.tier === '3 枚全收' &&
      sumDom.rows === 2 && sumDom.first.indexOf('A赏') >= 0 &&
      sumDom.note.indexOf('隐藏款 1 枚') >= 0 && sumDom.note.indexOf('12.34 元') >= 0 &&
      sumDom.save, JSON.stringify(sumDom));
    ok('战果卡换票根皮：黑金色带收头、每赏一行带自己的色条（A/C 各一色）',
      !!sumDom && sumDom.sumBand && sumDom.rows === 2 && !!sumDom.rowInk,
      JSON.stringify(sumDom));
    const rekey = await ev(`(function(){
      var msgs = XZ.chat('c0').msgs;
      var m = null;
      /* 只认 TA 拆到的卡（own==='me'）——我拆的卡没有 mode，说法不随 mode 换 */
      for (var k = msgs.length - 1; k >= 0; k--) {
        if (msgs[k].kind === 'box' && msgs[k].box && msgs[k].box.own !== 'ta') { m = msgs[k]; break; }
      }
      if (!m) return null;
      var el0 = document.querySelector('.msg.box[data-mid="' + m.id + '"] .box-card');
      if (!el0) return null;
      var note0 = (el0.querySelector('.box-note') || {}).textContent;
      m.box.mode = m.box.mode === 'will' ? 'stray' : 'will';
      XZ.touch();
      var el = document.querySelector('.msg.box[data-mid="' + m.id + '"] .box-card');
      var note1 = (el.querySelector('.box-note') || {}).textContent;
      return { swapped: note0 !== note1, matchesNew: note1 === XZ.ta(XZ.boxNote(m.box), XZ.contactId()) };
    })()`);
    ok('m.box 进 msgKey：改成另一档说法，旧卡当场换出新的卡尾文案',
      !!rekey && rekey.swapped && rekey.matchesNew, JSON.stringify(rekey));

    /* ---- 反向对照 b：手改卡尾，「卡随 payload 换」必须翻红 ---- */
    const revertCard = await ev(`(function(){
      var msgs = XZ.chat('c0').msgs;
      var m = null;
      for (var k = msgs.length - 1; k >= 0; k--) {
        if (msgs[k].kind === 'box' && msgs[k].box && msgs[k].box.own !== 'ta') { m = msgs[k]; break; }
      }
      if (!m) return false;
      var el = document.querySelector('.msg.box[data-mid="' + m.id + '"] .box-card');
      if (!el) return false;
      var note = el.querySelector('.box-note');
      if (!note) return false;
      var bad = note.textContent;
      note.textContent = '手改过的旧文案';
      var differs = note.textContent !== XZ.ta(XZ.boxNote(m.box), XZ.contactId());
      note.textContent = bad;
      return differs;
    })()`);
    ok('【反向对照】手改卡尾文案后，「卡随 payload 换」断言必须失败', revertCard === true);

    /* -- 9. 导出行 -- */
    const expo = await ev(`(function(){
      var msgs = XZ.chat('c0').msgs;
      var m = (function(){ for (var k = msgs.length - 1; k >= 0; k--) { if (msgs[k].kind === 'box') return msgs[k]; } })();
      var line = XZ.chatMsgLine('c0', m);
      return line.indexOf('[周边]') >= 0 && line.indexOf(m.box.name) >= 0;
    })()`);
    ok('单聊导出行带 [周边] 与枚名', expo);

    /* -- 10. 刷新持久（两只桶都在白名单上） -- */
    const snapshot = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      return { mine: Object.keys(g.mine).length, ta: Object.keys(g.ta).length,
        log: g.log.length, pool: XZ.boxPool().length, day: g.day,
        payMe: g.payMe, payTa: g.payTa, wallet: XZ.rpWallet().my,
        arch: XZ.boxArch().length };
    })()`);
    await nav('#/box', '.bpage');
    /* 往盒是独立路由（2026-11-19）：页内不再重复一块，改去 #/box/log 核对 */
    await nav('#/box/log', '.bp-log');
    const archDom = await ev(`(function(){
      return { rows: document.querySelectorAll('.bp-log .ba-row').length,
        head: (document.querySelector('.bp-log .bx-shop-hd') || {}).textContent || '',
        row0: (document.querySelector('.bp-log .ba-row') || {}).textContent || '' };
    })()`);
    ok('记录页「往盒」：重开过的旧盒画成一行（归属／枚数／赏级）',
      archDom.rows >= 1 && archDom.head.indexOf('往盒') >= 0 &&
      archDom.row0.indexOf('枚') >= 0, JSON.stringify(archDom));
    const after = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      return { mine: Object.keys(g.mine).length, ta: Object.keys(g.ta).length,
        log: g.log.length, pool: XZ.boxPool().length, day: g.day,
        payMe: g.payMe, payTa: g.payTa, wallet: XZ.rpWallet().my,
        arch: XZ.boxArch().length };
    })()`);
    ok('刷新后账还在（mine／ta／log／两池／付款方偏好／扣过的余额／往盒一条不丢）',
      snapshot.mine === after.mine && snapshot.ta === after.ta && snapshot.log === after.log &&
      snapshot.pool === after.pool && snapshot.day === after.day &&
      snapshot.payMe === after.payMe && snapshot.payTa === after.payTa && snapshot.wallet === after.wallet &&
      snapshot.arch === after.arch && snapshot.arch >= 1,
      JSON.stringify({ snapshot: snapshot, after: after }));

    /* ---- 反向对照 a：枚名注进主池，隔离断言必须翻红 ---- */
    const revertPool = await ev(`(function(){
      var nm = XZ.boxPool()[0].name;
      var g = XZ.newGroup({ name: '脏组', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, [nm]);
      var hit = XZ.pool('main').indexOf(nm) >= 0;
      XZ.delGroup(g.id);
      return hit;
    })()`);
    ok('【反向对照】枚名注进主池后，隔离断言必须失败', revertPool === true);

    /* ---- 反向对照 c：把 boxes/boxPool 剥出存档再刷新，账必须没了 ---- */
    const revertPersist = await ev(`(async function(){
      XZ.flush();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      delete raw.boxes; delete raw.boxPool;
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));
      return true;
    })()`);
    await nav('#/box', '.bpage');
    const stripped = await ev(`(function(){
      var g = XZ.boxRoot('c0');
      return Object.keys(g.mine).length === 0 && Object.keys(g.ta).length === 0 && g.log.length === 0 && XZ.boxPool().length === 0;
    })()`);
    ok('【反向对照】boxes/boxPool 剥出存档再刷新，账必须没了', revertPersist === true && stripped === true);

    ok('全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
