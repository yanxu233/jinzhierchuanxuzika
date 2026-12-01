/* ===========================================================
   _smoke_gift_batch.cjs — 商场批量购入与礼盒赠送量具（2026-11-30）
   跑法：SHOT=1 node tools/_smoke_gift_batch.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   0. 单件旧路径没被改：不进批量时点格子仍进详情，托盘不出现
   1. 批量模式：步进器、份数、合计数
   2. 买入：一次扣总价、进礼物柜、不产生聊天卡
   3. 刷新后礼物柜还在（data.giftStock 白名单）
   4. 从柜子送：扣柜、出一张礼盒卡、不再扣余额
   5. 买入并送出：一次扣总价、出一张礼盒卡、柜子不变
   6. 礼盒状态/领取/回应与卡面渲染
   7. 无运行时异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gift-batch-' + Date.now());
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise((res) => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(ROOT, rel.replace(/^\/+/, ''));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        rep.writeHead(404); rep.end('not found'); return;
      }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve();
  const BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const shot = async (name) => {
      if (!process.env.SHOT) return;
      await ev(`(function(){var a=document.querySelectorAll('.confirm,.confirm-box,.sheet,.modal');
        for(var i=0;i<a.length;i++)a[i].remove();return 1;})()`);
      await sleep(80);
      const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      if (r.result && r.result.data) {
        fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
        fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
      }
    };
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    const nav = async () => {
      const tok = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + tok + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    const openGift = async () => {
      await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="gift"]')||document.querySelector('[data-act="gift"]');if(b)b.click();return 1;})()`);
      await sleep(220);
    };
    const clean = async () => {
      await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
      await sleep(200);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await clean();

    console.log('\n[0] 单件旧路径没被改');
    await openGift();
    const s0 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      bar:!!p.querySelector('.gf-batchbar'), batch:!!p.querySelector('[data-act="gf-batch"]'),
      stock:!!p.querySelector('[data-act="gf-stock"]'), n:p.querySelectorAll('.gift-item').length};})()`);
    ok('清单态没有批量托盘', s0.bar === false, JSON.stringify(s0));
    ok('批量/礼物柜入口在位，商品格照常', s0.batch && s0.stock && s0.n > 0, JSON.stringify(s0));
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(200);
    ok('单件点开仍是详情（没被批量拦截）',
      await ev(`!!document.querySelector('#giftPanel .gd-view')`) === true);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(180);

    console.log('\n[1] 批量模式：步进器与合计');
    await ev(`document.querySelector('#giftPanel [data-act="gf-batch"]').click()`);
    await sleep(180);
    const picked = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      var ids=Array.prototype.slice.call(p.querySelectorAll('.gift-item')).slice(0,2).map(function(x){return x.dataset.gfid;});
      function tap(i,n){for(var k=0;k<n;k++){var b=p.querySelectorAll('.gift-item')[i];if(b)b.click();}}
      tap(0,2);tap(1,3);
      var sum=p.querySelector('.gf-barsum').textContent.trim();
      var goods=XZ.allGifts();
      var total=ids.reduce(function(s,id,k){var g=goods.filter(function(x){return x.id===id;})[0];return s+(g.fen||0)*(k?3:2);},0);
      return {ids:ids,sum:sum,total:total,
        picked:p.querySelectorAll('.gift-item.picked').length,
        steps:p.querySelectorAll('.gift-item .gf-qty').length,
        sel:p.querySelectorAll('.gift-item.sel').length};
    })()`);
    ok('两件各有步进器与选中角标', picked.picked === 2 && picked.steps >= 2, JSON.stringify(picked));
    ok('批量态不触发单件详情选中', picked.sel === 0, 'sel=' + picked.sel);
    ok('合计按份数算（2+3 件）', picked.sum.indexOf('5 件') >= 0 && picked.sum.indexOf('元') >= 0,
      picked.sum + ' total=' + picked.total);
    await shot('_gift_batch_pick.png');

    console.log('\n[2] 买入：一次扣总价、进柜、不产生聊天卡');
    const b1 = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.rpWallet(cid).my;
      var beforeBox=XZ.chat(cid).msgs.filter(function(m){return m.kind==='giftbox';}).length;
      document.querySelector('#giftPanel [data-gfbar="buy"]').click();
      var w=XZ.rpWallet(cid), stock=XZ.giftStock();
      return {before:before, after:w.my, delta:before-w.my,
        stock:stock, count:XZ.giftStockCount(),
        boxes:XZ.chat(cid).msgs.filter(function(m){return m.kind==='giftbox';}).length,
        beforeBox:beforeBox, hidden:document.querySelector('#giftPanel').hidden};
    })()`);
    ok('只扣一次总价（差额精确）', b1.delta === picked.total, 'delta=' + b1.delta + ' total=' + picked.total);
    ok('两件都进了礼物柜', b1.count === 5 && Object.keys(b1.stock).length === 2, JSON.stringify(b1.stock));
    ok('买入不产生聊天卡', b1.boxes === b1.beforeBox, 'boxes=' + b1.boxes);
    ok('买完收起面板', b1.hidden === true);

    console.log('\n[3] 刷新后礼物柜还在（白名单验）');
    await nav(); await clean(); await openGift();
    await ev(`document.querySelector('#giftPanel [data-act="gf-stock"]').click()`);
    await sleep(180);
    const s3 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      rows:p.querySelectorAll('.gf-stockrow').length,
      qty:Array.prototype.map.call(p.querySelectorAll('.gf-stockrow .gf-qty b'),function(x){return Number(x.textContent);}),
      bar:!!p.querySelector('.gf-batchbar'),
      send:!!p.querySelector('[data-gfbar="stocksend"]'),
      n:p.querySelector('.gf-stockn')?p.querySelector('.gf-stockn').textContent.trim():''};})()`);
    ok('刷新后柜里两行、份数没丢', s3.rows === 2 && s3.qty.indexOf(2) >= 0 && s3.qty.indexOf(3) >= 0, JSON.stringify(s3));
    ok('礼物柜页有托盘与送出钮', s3.bar && s3.send, JSON.stringify(s3));
    await shot('_gift_batch_stock.png');

    console.log('\n[4] 从柜子送：扣柜、出一张礼盒卡、不再扣余额');
    const b4 = await ev(`(function(){
      var cid=XZ.contactId(), before=XZ.rpWallet(cid).my;
      var beforeStock=XZ.giftStockCount();
      document.querySelector('#giftPanel .gf-stockrow').click();
      document.querySelector('#giftPanel [data-gfbar="stocksend"]').click();
      var ms=XZ.chat(cid).msgs.filter(function(m){return m.kind==='giftbox';});
      return {before:before, after:XZ.rpWallet(cid).my, stockBefore:beforeStock,
        stockAfter:XZ.giftStockCount(), box:ms.length>0?ms[ms.length-1].giftbox:null,
        hidden:document.querySelector('#giftPanel').hidden};
    })()`);
    ok('从柜子送不再扣余额', b4.before === b4.after, 'before=' + b4.before + ' after=' + b4.after);
    ok('库存按实送扣掉 1', b4.stockAfter === b4.stockBefore - 1, b4.stockBefore + '→' + b4.stockAfter);
    ok('出一张礼盒卡、有 lid 与份数', !!b4.box && b4.box.items.length === 1 &&
      !!b4.box.items[0].lid && b4.box.items[0].qty === 1, JSON.stringify(b4.box && b4.box.items));
    await sleep(220);
    const card = await ev(`(function(){var c=document.querySelector('.giftbox-card');return c?{
      lines:c.querySelectorAll('.giftbox-line').length, total:c.querySelector('.giftbox-total').textContent.trim(),
      pend:c.classList.contains('pend')}:null;})()`);
    ok('礼盒卡渲染一行与合计', !!card && card.lines === 1 && card.total.indexOf('元') >= 0, JSON.stringify(card));
    await shot('_gift_batch_box.png');

    console.log('\n[5] 买入并送出：一次扣总价、礼盒卡 +1、柜子不变');
    await openGift();
    await ev(`document.querySelector('#giftPanel [data-act="gf-batch"]').click()`);
    await sleep(180);
    const b5 = await ev(`(function(){
      var cid=XZ.contactId(), p=document.querySelector('#giftPanel');
      var before=XZ.rpWallet(cid).my, stockBefore=XZ.giftStockCount();
      var boxesBefore=XZ.chat(cid).msgs.filter(function(m){return m.kind==='giftbox';}).length;
      var id=p.querySelector('.gift-item').dataset.gfid;
      for(var k=0;k<2;k++){var b=p.querySelector('.gift-item');if(b)b.click();} /* 每次重画后重取节点 */
      var good=XZ.allGifts().filter(function(x){return x.id===id;})[0];
      var total=(good.fen||0)*2;
      p.querySelector('[data-gfbar="send"]').click();
      var ms=XZ.chat(cid).msgs.filter(function(m){return m.kind==='giftbox';});
      var last=ms[ms.length-1].giftbox;
      return {before:before, after:XZ.rpWallet(cid).my, total:total,
        stockBefore:stockBefore, stockAfter:XZ.giftStockCount(),
        boxesBefore:boxesBefore, boxes:ms.length, items:last.items.length, qty:last.items[0].qty,
        ledger:XZ.giftsOf(cid).filter(function(e){return e.name.indexOf('×2')>=0;}).length};
    })()`);
    ok('买入并送出只扣一次 2 份总价', b5.before - b5.after === b5.total,
      'delta=' + (b5.before - b5.after) + ' total=' + b5.total);
    ok('礼盒卡 +1，一行 ×2', b5.boxes === b5.boxesBefore + 1 && b5.items === 1 && b5.qty === 2, JSON.stringify(b5));
    ok('册子里落了一笔 ×2', b5.ledger >= 1, 'ledger=' + b5.ledger);
    ok('直送不动礼物柜', b5.stockBefore === b5.stockAfter, b5.stockBefore + '/' + b5.stockAfter);

    console.log('\n[6] 礼盒状态与回应');
    const s6 = await ev(`(function(){
      var cid=XZ.contactId(), ms=XZ.chat(cid).msgs.filter(function(m){return m.kind==='giftbox';});
      var m=ms[ms.length-1]; var res=XZ.giftRespond(cid,m.id);
      return {status:m.giftbox.status, claimed:res&&res.claimed,
        lids:(m.giftbox.items||[]).map(function(it){return it.lid;})};
    })()`);
    ok('礼盒可领取，状态到 received', s6.status === 'received' && s6.claimed === true, JSON.stringify(s6));
    await ev(`XZ.flush()`);
    await nav(); await clean();
    const s6b = await ev(`(function(){var ms=XZ.chat(XZ.contactId()).msgs.filter(function(m){return m.kind==='giftbox';});
      return {n:ms.length, received:ms.filter(function(m){return m.giftbox.status==='received';}).length};})()`);
    ok('刷新后礼盒状态还在', s6b.n >= 2 && s6b.received >= 1, JSON.stringify(s6b));

    console.log('\n[7] 长按商品直接进批量多选（2026-12-01）');
    /* 这一节走真输入：CDP 的触摸/鼠标事件，跟手指按住一样（指针合成事件测不到
       「松手后浏览器补发 click」与「按住后滑动」这两条真行为）。 */
    const boxOf = async (expr) => ev(`(function(){var el=${expr};if(!el)return null;
      var r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    const touchHold = async (expr, ms, dx) => {
      const b = await boxOf(expr);
      if (!b) return null;
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
      if (dx) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x + dx, y: b.y }] });
      await sleep(ms);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      return b;
    };
    const mouseTap = async (expr) => {
      const b = await boxOf(expr);
      if (!b) return null;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: b.x, y: b.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: b.x, y: b.y, button: 'left', clickCount: 1 });
      return b;
    };
    const gfItemOf = async (id) => `document.querySelector('#giftPanel .gift-item[data-gfid="' + ${JSON.stringify(id)} + '"]')`;
    const gfState = async (id) => ev(`(function(){
      var p=document.querySelector('#giftPanel');
      var it=p.querySelector('.gift-item[data-gfid="' + ${JSON.stringify(id)} + '"]');
      return {batch:!!p.querySelector('[data-act="gf-batch"].on'), bar:!!p.querySelector('.gf-batchbar'),
        picked:p.querySelectorAll('.gift-item.picked').length,
        qty:it&&it.querySelector('.gf-qty b')?it.querySelector('.gf-qty b').textContent:'',
        detail:!!p.querySelector('.gd-view'),
        sum:(p.querySelector('.gf-barsum')||{}).textContent||''};})()`);

    await openGift();
    await ev(`(function(){var p=document.querySelector('#giftPanel');
      var b=p.querySelector('[data-act="gf-batch"]');
      if(b&&b.classList.contains('on'))b.dispatchEvent(new MouseEvent('click',{bubbles:true}));return 1;})()`);
    await sleep(150);
    const lp0 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      bar:!!p.querySelector('.gf-batchbar'), n:p.querySelectorAll('.gift-item').length};})()`);
    ok('起手：清单态没有托盘、格子在场', lp0.bar === false && lp0.n > 0, JSON.stringify(lp0));

    const lpId = await ev(`document.querySelector('#giftPanel .gift-item').dataset.gfid`);
    await touchHold(await gfItemOf(lpId), 640, 0);
    await sleep(120);   /* 等松手补发的那一下 click 走完 */
    const lp1 = await gfState(lpId);
    ok('按住 640ms：直接进批量、这件挑上 1 份', lp1.batch === true && lp1.bar === true &&
      lp1.picked === 1 && lp1.qty === '1', JSON.stringify(lp1));
    ok('长按不弹单件详情、托盘合计算 1 件', lp1.detail === false && lp1.sum.indexOf('1 件') >= 0, lp1.sum);

    await touchHold(await gfItemOf(lpId), 640, 0);
    await sleep(120);
    const lp2 = await gfState(lpId);
    ok('批量里长按已挑的那件＝从这批拿掉（松手 click 也不再多算）',
      lp2.batch === true && lp2.qty === '0' && lp2.picked === 0, JSON.stringify(lp2));

    await mouseTap(`document.querySelector('#giftPanel [data-act="gf-batch"]')`);
    await sleep(180);
    const lp3 = await gfState(lpId);
    ok('点「退出批量」回到清单态（长按入口不改变这枚钮）',
      lp3.batch === false && lp3.bar === false, JSON.stringify(lp3));

    await touchHold(await gfItemOf(lpId), 640, 60);
    await sleep(120);
    const lp4 = await gfState(lpId);
    ok('按住后滑动 >12px：不接管成长按（反向）',
      lp4.batch === false && lp4.bar === false, JSON.stringify(lp4));

    for (let i = 0; i < 25; i++) {
      const had = await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return 1;}return 0;})()`);
      if (had) break;
      await sleep(200);
    }
    await sleep(450);
    await ev(`(function(){var el=document.querySelector('#giftPanel .gift-item');if(el)el.scrollIntoView({block:'center'});return 1;})()`);
    await sleep(260);
    const lp5a = await ev(`(function(){var p=document.querySelector('#giftPanel');
      var el=p.querySelector('.gift-item'); var r=el.getBoundingClientRect();
      var hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return {top:r.top,bottom:r.bottom,vh:innerHeight,hit:hit?hit.className:''};})()`);
    await mouseTap(`document.querySelector('#giftPanel .gift-item')`);
    await sleep(220);
    const lp5 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      detail:!!p.querySelector('.gd-view'), batch:!!p.querySelector('[data-act="gf-batch"].on')};})()`);
    ok('普通点一下仍进详情（短按没被长按吞掉）', lp5.detail === true && lp5.batch === false,
      JSON.stringify(lp5) + ' pre=' + JSON.stringify(lp5a));
    await mouseTap(`document.querySelector('#giftPanel [data-act="gf-back"]')`);
    await sleep(180);

    /* 长按多半发生在往下翻过的位置：重画不能把人甩回第一格 */
    await ev(`(function(){var p=document.querySelector('#giftPanel');
      var el=p.querySelectorAll('.gift-item')[6]; if(el)el.scrollIntoView({block:'center'});return 1;})()`);
    await sleep(220);
    const sc0 = await ev(`document.querySelector('#giftPanel .rp-body').scrollTop`);
    await touchHold(`document.querySelectorAll('#giftPanel .gift-item')[6]`, 640, 0);
    await sleep(150);
    const sc1 = await ev(`document.querySelector('#giftPanel .rp-body').scrollTop`);
    ok('长按后列表停在原处（不打回顶上）', sc0 > 40 && Math.abs(sc1 - sc0) < 4, 'top=' + sc0 + '→' + sc1);
    await mouseTap(`document.querySelector('#giftPanel [data-act="gf-batch"]')`);
    await sleep(160);

    console.log('\n[8] 运行时');
    ok('全程无 JS 异常', errors.length === 0, errors.slice(0, 2).join(' | '));

    console.log('\n=== 结果 ===');
    console.log('PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具自身报错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    if (ws) ws.close();
    chrome.kill('SIGKILL');
    web.server.close();
  }
})();
