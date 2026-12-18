/* ===========================================================
   _smoke_self_buy.cjs — 商场「自己留着」＋ 外卖「点给谁」收细
   跑法：node tools/_smoke_self_buy.cjs（自起 8843）

   用户 2026-12-01 口径：
     「商场和外卖，只能给联系人买，无法给自己买。」
     → 商场：详情页多一枚「自己留着」，买下来放进礼物柜（扣我的余额，不落聊天、不惊动 TA）；
       外卖：本来就有「点给TA / 自己吃」，但那一排撑满整行的灰板太丑 → 收回成一对小胶囊。

   量这些：
   A 商场面板档：详情页两枚钮；自己留着 → 进礼物柜、扣我的余额、TA 那本不动、聊天多条 0、
     礼物册子不多一条、面板收起；礼物柜页能看见这一件。
   B 商场页面档（#/shop）：详情页两枚钮；自己留着 → 留在清单页（不跳走）、柜里 +1。
   C 0 元（心意）件：进柜但余额不动。
   D 外卖：面板里两档还在（文案没改）；皮是紧凑胶囊（inline-flex / 28px）；
     选自己吃 → 结算「送到你这边」→ 落到 to:'me'。
   E 批量「买入」没被改坏（同上一条路）；零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8843;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-selfbuy-smoke-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') +
          (d && d.exception && d.exception.description ? ' :: ' + String(d.exception.description).split('\n')[0] : ''));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navSeq = 0;
    const nav = async (hash) => {
      const tok = String(Date.now()) + '-' + (++navSeq);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + (hash || '#/chuanxun') });
      for (let i = 0; i < 100; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`)) { await sleep(300); break; }
        await sleep(150);
      }
      /* 公告卡（2026-12-01 起不点不关）会盖住中段：轮询等它出现再点掉 */
      for (let i = 0; i < 24; i++) {
        const hit = await ev(`(function(){var b=document.querySelector('.hello-ok');if(b){b.click();return 1;}return 0;})()`);
        if (hit) break;
        await sleep(120);
      }
      await sleep(260);
    };

    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('\n[A] 商场面板档：自己留着 → 进礼物柜');
    await ev(`(function(){var p=document.querySelector('#giftPanel');if(!p||p.hidden)document.querySelector('[data-act="gift"]').click();return 1;})()`);
    await sleep(300);
    /* 先挑一件明码标价的 */
    const pick = await ev(`(function(){
      var g=XZ.allGifts().filter(function(x){return x.fen>0;})[0];
      return {id:g.id,name:g.name,fen:g.fen};
    })()`);
    ok('目录里有明码标价的商品', !!pick && pick.fen > 0, JSON.stringify(pick));
    await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      /* 跨类搜索找到它，再点开 */
      var q=p.querySelector('#gfQ'); q.value=${JSON.stringify(pick.name)};
      q.dispatchEvent(new Event('input',{bubbles:true}));
      return 1;
    })()`);
    await sleep(400);
    await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      var items=[].slice.call(p.querySelectorAll('.gift-item'));
      var hit=items.filter(function(b){return b.getAttribute('data-gfid')===${JSON.stringify(pick.id)};})[0];
      if(hit)hit.click();
      return !!hit;
    })()`);
    await sleep(300);
    const detail = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      hd:p.querySelector('.stk-t')?p.querySelector('.stk-t').textContent.trim():'',
      keep:!!p.querySelector('[data-act="gf-keep"]'),
      send:!!p.querySelector('[data-act="gf-send"]'),
      keepTxt:p.querySelector('[data-act="gf-keep"]')?p.querySelector('[data-act="gf-keep"]').textContent.trim():'',
      sendTxt:p.querySelector('[data-act="gf-send"]')?p.querySelector('[data-act="gf-send"]').textContent.trim():''
    };})()`);
    ok('详情页两枚钮：自己留着 + 送给 TA', detail.keep && detail.send, JSON.stringify(detail));
    ok('「自己留着」文案', detail.keepTxt === '自己留着', detail.keepTxt);
    ok('送钮文案仍是「送给 …」', detail.sendTxt.indexOf('送给') === 0, detail.sendTxt);

    const before = await ev(`(function(){
      var cid=XZ.contactId(), w=XZ.rpWallet(cid);
      return {my:w.my,ta:w.ta,stock:XZ.giftStockCount(),
        msgs:XZ.chat(cid).msgs.length, ledger:XZ.giftsOf(cid).length};
    })()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-keep"]').click()`);
    await sleep(400);
    const after = await ev(`(function(){
      var cid=XZ.contactId(), w=XZ.rpWallet(cid);
      var row=(XZ.giftStockLines().filter(function(x){return x.g.id===${JSON.stringify(pick.id)};})[0]||{qty:0});
      return {my:w.my,ta:w.ta,stock:XZ.giftStockCount(),
        msgs:XZ.chat(cid).msgs.length, ledger:XZ.giftsOf(cid).length,
        qty:row.qty,
        hidden:document.querySelector('#giftPanel').hidden,
        toast:(document.querySelector('.toast,.xz-toast,.tst')||{}).textContent||''};
    })()`);
    ok('柜里多了这一件（qty ≥ 1）', after.qty >= 1, 'qty=' + after.qty);
    ok('扣的是我的余额', after.my === before.my - pick.fen, before.my + ' → ' + after.my + '，价 ' + pick.fen);
    ok('TA 那本一分没动', after.ta === before.ta, before.ta + ' → ' + after.ta);
    ok('聊天里不多一条（不惊动 TA）', after.msgs === before.msgs, before.msgs + ' → ' + after.msgs);
    ok('礼物册子不多一条（不是送礼）', after.ledger === before.ledger, before.ledger + ' → ' + after.ledger);
    ok('面板档买完收起', after.hidden === true);

    const stockRow = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      if(!p||p.hidden)document.querySelector('[data-act="gift"]').click();
      var s=p.querySelector('[data-act="gf-stock"]');if(s)s.click();
      return {hd:p.querySelector('.stk-t')?p.querySelector('.stk-t').textContent.trim():'',rows:p.querySelectorAll('.gf-stockrow').length};
    })()`);
    await sleep(200);
    const stockRow2 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      hd:p.querySelector('.stk-t')?p.querySelector('.stk-t').textContent.trim():'',
      rows:p.querySelectorAll('.gf-stockrow').length};})()`);
    ok('礼物柜页能看见这一件', stockRow2.hd === '我的礼物柜' && stockRow2.rows >= 1, JSON.stringify(stockRow2));
    await ev(`(function(){var p=document.querySelector('#giftPanel');var b=p.querySelector('[data-act="gf-close"]');if(b)b.click();return 1;})()`);

    console.log('\n[B] 商场页面档（#/shop）：自己留着留在原地');
    await ev(`XZ.go('shop')`);
    await sleep(600);
    const ctx = await ev(`(function(){var c=document.querySelector('.shop-context-copy');return c?c.textContent.replace(/\\s+/g,' ').trim():'';})()`);
    ok('页首写明「或自己留着」', /自己留着/.test(ctx), ctx);
    await ev(`(function(){var b=document.querySelector('#giftPanel .gift-item');if(b)b.click();return 1;})()`);
    await sleep(300);
    const pageDetail = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      keep:!!p.querySelector('.shop-detail-foot [data-act="gf-keep"]'),
      send:!!p.querySelector('.shop-detail-foot [data-act="gf-send"]'),
      meta:p.querySelector('.shop-foot-meta')?p.querySelector('.shop-foot-meta').textContent.replace(/\\s+/g,' ').trim():''
    };})()`);
    ok('页面档详情页脚两枚钮', pageDetail.keep && pageDetail.send, JSON.stringify(pageDetail));
    const pgBefore = await ev(`(function(){var w=XZ.rpWallet(XZ.contactId());return {my:w.my,stock:XZ.giftStockCount()};})()`);
    const price = await ev(`(function(){var p=document.querySelector('#giftPanel .gd-price');return p?p.textContent.trim():'';})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-keep"]').click()`);
    await sleep(400);
    const pgAfter = await ev(`(function(){var w=XZ.rpWallet(XZ.contactId());return {
      my:w.my,stock:XZ.giftStockCount(),
      page:(document.querySelector('#giftPanel .gift-grid')?'list':'other'),
      hd:document.querySelector('#giftPanel .stk-t')?document.querySelector('#giftPanel .stk-t').textContent.trim():''};})()`);
    ok('页面档买完回到清单（不跳页）', pgAfter.page === 'list', JSON.stringify(pgAfter));
    ok('页面档柜里 +1', pgAfter.stock === pgBefore.stock + 1, pgBefore.stock + ' → ' + pgAfter.stock + '（' + price + '）');
    await ev(`XZ.go('chuanxun')`);
    await sleep(400);

    console.log('\n[C] 0 元（心意）件：进柜、余额不动');
    const zero = await ev(`(function(){var g=XZ.allGifts().filter(function(x){return !(x.fen>0);})[0];return g?{id:g.id,name:g.name}:null;})()`);
    if (zero) {
      const z0 = await ev(`(function(){var w=XZ.rpWallet(XZ.contactId());return {my:w.my,stock:XZ.giftStockCount()};})()`);
      const keep0 = await ev(`(function(){
        var g=XZ.allGifts().filter(function(x){return x.id===${JSON.stringify(zero.id)};})[0];
        var p=document.querySelector('#giftPanel');
        if(!p||p.hidden)document.querySelector('[data-act="gift"]').click();
        return !!g;
      })()`);
      await sleep(300);
      /* 直接点开这一件：用搜索找到它再点 */
      const opened = await ev(`(function(){
        var p=document.querySelector('#giftPanel');
        var q=p.querySelector('#gfQ');
        q.value=${JSON.stringify(zero.name)};
        q.dispatchEvent(new Event('input',{bubbles:true}));
        return 1;
      })()`);
      await sleep(400);
      await ev(`(function(){
        var p=document.querySelector('#giftPanel');
        var items=[].slice.call(p.querySelectorAll('.gift-item'));
        var hit=items.filter(function(b){return b.getAttribute('data-gfid')===${JSON.stringify(zero.id)};})[0];
        if(hit)hit.click();
        return 1;
      })()`);
      await sleep(300);
      const hasKeep = await ev(`!!document.querySelector('#giftPanel [data-act="gf-keep"]')`);
      if (hasKeep) {
        await ev(`document.querySelector('#giftPanel [data-act="gf-keep"]').click()`);
        await sleep(400);
        const z1 = await ev(`(function(){var w=XZ.rpWallet(XZ.contactId());return {my:w.my,stock:XZ.giftStockCount()};})()`);
        ok('0 元件也能买进柜', z1.stock === z0.stock + 1, z0.stock + ' → ' + z1.stock);
        ok('0 元件余额不动', z1.my === z0.my, z0.my + ' → ' + z1.my);
      } else {
        ok('0 元件详情也能打开', false, JSON.stringify({ zero, opened }));
      }
      await ev(`(function(){var p=document.querySelector('#giftPanel');if(p&&!p.hidden){var b=p.querySelector('[data-act="gf-close"]');if(b)b.click();}return 1;})()`);
    } else {
      ok('目录里有 0 元件（心意）', false, '没有找到');
    }

    console.log('\n[D] 外卖：两档还在，皮收成小胶囊');
    await ev(`(function(){var p=document.querySelector('#takeoutPanel');if(!p||p.hidden)document.querySelector('[data-act="takeout"]').click();return 1;})()`);
    await sleep(500);
    const wm = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      var seg=p.querySelector('.wm-seg-to');
      var btns=[].slice.call(seg.querySelectorAll('[data-wmto]'));
      var cs=seg?getComputedStyle(seg):null;
      var bc=btns[0]?getComputedStyle(btns[0]):null;
      return {segs:btns.map(function(b){return b.textContent.trim();}),
        on:seg.querySelector('.on')?seg.querySelector('.on').getAttribute('data-wmto'):'',
        display:cs?cs.display:'', radius:cs?cs.borderRadius:'',
        btnH:bc?bc.height:'', btnWrap:bc?bc.whiteSpace:''};
    })()`);
    ok('两档文案没改（点给TA / 自己吃）', wm.segs.length === 2 && wm.segs[0].indexOf('点给') === 0 && wm.segs[1] === '自己吃', wm.segs.join(' | '));
    ok('皮：inline-flex 胶囊（不再撑满一行）', wm.display === 'inline-flex' && /999px/.test(wm.radius), JSON.stringify({ d: wm.display, r: wm.radius }));
    ok('两枚钮 28px 且不折行', wm.btnH === '28px' && wm.btnWrap === 'nowrap', JSON.stringify({ h: wm.btnH, w: wm.btnWrap }));
    await ev(`document.querySelector('#takeoutPanel .wm-seg-to [data-wmto="me"]').click()`);
    await sleep(350);
    const wmOn = await ev(`(function(){var s=document.querySelector('#takeoutPanel .wm-seg-to .on');return s?s.getAttribute('data-wmto'):'';})()`);
    ok('点「自己吃」当场选中', wmOn === 'me', wmOn);
    /* 加一道菜 → 结算 */
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wminc]');if(b)b.click();return 1;})()`);
    await sleep(350);
    await ev(`(function(){var c=document.querySelector('#takeoutPanel [data-act="wm-check"]');if(c)c.click();return 1;})()`);
    await sleep(350);
    const chk = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var d=p.querySelector('.wm-delivery');return {
      segs:p.querySelectorAll('.wm-seg-to [data-wmto]').length,
      delivery:d?d.textContent.replace(/\\s+/g,' ').trim():''};})()`);
    ok('结算页两档仍在', chk.segs === 2, JSON.stringify(chk));
    ok('结算「送到你这边」', /送到你这边/.test(chk.delivery), chk.delivery);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-place"]').click()`);
    await sleep(500);
    const order = await ev(`(function(){var o=XZ.takeoutOf(XZ.contactId())[0];return o?{to:o.to,shop:o.shop}:null;})()`);
    ok('单子落在 to:"me"', !!order && order.to === 'me', JSON.stringify(order));

    console.log('\n[E] 批量「买入」没被改坏');
    await ev(`XZ.go('chuanxun')`);
    await sleep(400);
    await ev(`(function(){var p=document.querySelector('#giftPanel');if(!p||p.hidden)document.querySelector('[data-act="gift"]').click();return 1;})()`);
    await sleep(300);
    const batch0 = await ev(`(function(){var w=XZ.rpWallet(XZ.contactId());return {my:w.my,stock:XZ.giftStockCount()};})()`);
    await ev(`(function(){document.querySelector('#giftPanel [data-act="gf-batch"]').click();return 1;})()`);
    await sleep(250);
    await ev(`(function(){document.querySelector('#giftPanel .gift-item').click();return 1;})()`);
    await sleep(250);
    await ev(`(function(){var b=document.querySelector('#giftPanel [data-gfbar="buy"]');if(b)b.click();return 1;})()`);
    await sleep(400);
    const batch1 = await ev(`(function(){var w=XZ.rpWallet(XZ.contactId());return {my:w.my,stock:XZ.giftStockCount()};})()`);
    ok('批量买入仍进柜、仍扣我的余额', batch1.stock === batch0.stock + 1 && batch1.my < batch0.my, JSON.stringify({ b0: batch0, b1: batch1 }));

    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
