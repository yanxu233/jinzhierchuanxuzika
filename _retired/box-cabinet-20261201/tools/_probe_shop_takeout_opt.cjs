/* 探针：本轮外卖／商场／周边优化的定点回归（2026-11-26）。
   跑法：node tools/_probe_shop_takeout_opt.cjs（自起 8819，不占 8766）
   量的是新行为本身，不重复既有量具：
     1 TA 请客额度只在真下单后扣；2 老单缺 stepAt 兜底且不补回执；
     3 送达通知一次、回执句子不连重；4 购物车／备注／分类重挂还在且数量封顶 99；
     5 商场「余额内」+ 价格排序 + 低余额提示；6 展柜来源不随小票截断消失；
     7 渠道入口不跨渠道买。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8819, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-opt-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails && m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description).join(' '));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        return 'ERR:' + (d.exception && d.exception.description ? d.exception.description : JSON.stringify(d.text));
      }
      return r.result && r.result.result ? r.result.result.value : null;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 60; i++) {
      const ready = await ev(`!!(window.XZ && XZ.data && XZ.takeoutSettleAll && document.querySelector('[data-act="takeout"]'))`);
      if (ready === true) break;
      await sleep(200);
    }
    await sleep(400);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelectorAll('.confirm-acts button');if(b.length)b[b.length-1].click()}try{XZ.nightSetMode('auto')}catch(e){}})()`);

    console.log('\n[1] TA 请客额度');
    const quota = await ev(`(function(){
      var oldOrder=XZ.takeoutAutoOrder, oldNight=XZ.nightOn;
      try{
        XZ.takeoutAutoOrder=function(){return null;};
        XZ.nightOn=function(){return false;};
        XZ.takeoutAutoCfg().pct=100; XZ.takeoutAutoCfg().daily=1;
        var r=XZ.takeoutAutoRoot(), d=XZ.takeoutAutoDay('c0');
        r.at.c0=Date.now()-1000; d.n=0;
        var res=XZ.takeoutAutoTick();
        return JSON.stringify({n:d.n,reason:res.reason});
      } finally { XZ.takeoutAutoOrder=oldOrder; XZ.nightOn=oldNight; }
    })()`);
    const q = JSON.parse(quota);
    ok('下单失败不扣当天额度', q.n === 0 && q.reason === 'empty', quota);

    console.log('\n[2] 老单兜底');
    const legacy = await ev(`(function(){
      var oldNotify=XZ.notifyFor, calls=0; XZ.notifyFor=function(){calls++;return 'test';};
      try{
        var cid='c0', before=XZ.chat(cid).msgs.length;
        XZ.data.takeout[cid]=[{id:'legacy_probe',shop:'巷口面馆',items:[{name:'牛肉面'}],fen:2800,
          to:'me',placedAt:Date.now()-3600000,status:'placed',replied:false}];
        XZ.takeoutSettleAll();
        var o=XZ.data.takeout[cid][0];
        return JSON.stringify({status:o.status,added:XZ.chat(cid).msgs.length-before,notify:calls});
      } finally { XZ.notifyFor=oldNotify; }
    })()`);
    const lg = JSON.parse(legacy);
    ok('缺 stepAt 推到已送达', lg.status === 'arrived', legacy);
    ok('老单不补一句迟到的回执', lg.added === 0, legacy);
    ok('老单不弹送达通知', lg.notify === 0, legacy);

    console.log('\n[3] 送达通知与回执');
    const live = await ev(`(function(){
      var oldNotify=XZ.notifyFor, calls=0, bodies=[];
      XZ.notifyFor=function(v,o){calls++;bodies.push(o.body);return 'test';};
      try{
        var cid='c0', now=Date.now(), id='live_probe';
        XZ.data.takeout[cid]=[];
        XZ.push('me','probe',{kind:'takeout',takeout:{id:id,shop:'甜水铺',items:[],fen:900,stepAt:[now-30000,now-20000,now-10000],status:'placed'}},cid);
        XZ.data.takeout[cid].push({id:id,shop:'甜水铺',items:[{name:'双皮奶'}],fen:900,to:'me',by:'ta',
          placedAt:now-40000,stepAt:[now-30000,now-20000,now-10000],status:'placed',replied:false});
        XZ.takeoutSettleAll();
        var msgs=XZ.chat(cid).msgs, said=msgs.filter(function(m){return m.from==='ta'&&m.t>now-5000;});
        var inPool=XZ.TAKEOUT_SAY.pro.indexOf(said[0]&&said[0].text)>=0;
        XZ.takeoutSettleAll();
        return JSON.stringify({notify:calls,body:bodies[0]||'',said:said.length,inPool:inPool});
      } finally { XZ.notifyFor=oldNotify; }
    })()`);
    const lv = JSON.parse(live);
    ok('送达推一条通知', lv.notify === 1, live);
    ok('通知正文带店名', lv.body.indexOf('甜水铺') >= 0, live);
    ok('TA 请你那一单必回一句且取自回执池', lv.said === 1 && lv.inPool, live);

    console.log('\n[4] 购物车／备注／分类持久化与 99 上限');
    await ev(`(function(){
      localStorage.setItem('xuzika-waimai-cart',JSON.stringify({'wms_noodle':{'wmi_n1':500}}));
      localStorage.setItem('xuzika-waimai-note','少辣');
      localStorage.setItem('xuzika-waimai-cat','全部');
      localStorage.setItem('xuzika-waimai-shop','wms_noodle');
      return 1;
    })()`);
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(3400);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelectorAll('.confirm-acts button');if(b.length)b[b.length-1].click()}})()`);
    for (let i = 0; i < 30; i++) {
      const ready = await ev(`!!(window.XZ && document.querySelector('[data-act="takeout"]'))`);
      if (ready === true) break;
      await sleep(200);
    }
    const opened = await ev(`(function(){var b=document.querySelector('[data-act="takeout"]');if(!b)return false;b.click();return true})()`);
    ok('外卖钮在位', opened === true);
    await sleep(600);
    const cart1 = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'), b=p.querySelector('.wm-menu .wm-step b');
      var cat=p.querySelector('.wm-cats button.on');
      return JSON.stringify({qty:b&&b.textContent,cat:cat&&cat.textContent});
    })()`);
    const c1 = JSON.parse(cart1);
    ok('重挂后购物车还在且封顶 99', c1.qty === '99', cart1);
    ok('重挂后分类还在', c1.cat === '全部', cart1);
    const note = await ev(`(function(){
      document.querySelector('#takeoutPanel [data-act="wm-check"]').click();
      var n=document.querySelector('#wmNote'); return n?n.value:'';
    })()`);
    ok('重挂后备注还在', note === '少辣', note);
    const capped = await ev(`(function(){
      document.querySelector('#takeoutPanel [data-act="wm-back"]').click();
      var p=document.querySelector('#takeoutPanel'), row=p.querySelector('.wm-menu [data-wmrow]');
      var id=row.getAttribute('data-wmrow');
      for(var i=0;i<120;i++){var b=p.querySelector('.wm-menu [data-wminc="'+id+'"]');if(b)b.click();p=document.querySelector('#takeoutPanel');}
      var x=p.querySelector('.wm-menu .wm-step b');return x?x.textContent:'';
    })()`);
    ok('连点也不会越过 99', capped === '99', capped);
    await ev(`(function(){localStorage.removeItem('xuzika-waimai-cart');localStorage.removeItem('xuzika-waimai-note');localStorage.removeItem('xuzika-waimai-cat');return 1})()`);

    console.log('\n[5] 商场只留搜索/分类/商品格，余额不足仍有提示');
    await ev(`(function(){document.querySelector('[data-act="gift"]').click();return 1})()`);
    await sleep(400);
    /* 2026-11-29：价位行与余额行整行删掉（用户圈图），不再测筛选/排序。 */
    const gf = await ev(`(function(){
      var p=document.querySelector('#giftPanel');
      return JSON.stringify({tools:!!p.querySelector('.gf-tools, [data-gfprice], [data-gfsort]'),
        bal:!!p.querySelector('.rp-balance'), q:!!p.querySelector('#gfQ'),
        cats:p.querySelectorAll('[data-gfcat]').length, items:p.querySelectorAll('.gift-item').length});
    })()`);
    const g = JSON.parse(gf);
    ok('价位行与余额行已删', g.tools === false && g.bal === false, gf);
    ok('搜索/分类/商品格照常工作', g.q === true && g.cats > 0 && g.items > 0, gf);

    const warn = await ev(`(function(){
      var cid=XZ.contactId(), w=XZ.rpWallet(cid);
      XZ.rpWalletAdd('my',-(w.my-100),cid);
      var p=document.querySelector('#giftPanel');
      var hit=null;
      Array.from(p.querySelectorAll('.gift-item')).some(function(b){
        var it=XZ.allGifts().filter(function(x){return x.id===b.getAttribute('data-gfid');})[0];
        if(it&&(it.fen||0)>100){hit=b;return true;}return false;
      });
      if(!hit)return JSON.stringify({no:true});
      hit.click();
      return JSON.stringify({warn:!!document.querySelector('#giftPanel .wm-warn')});
    })()`);
    ok('余额不足先出提示，仍可送', JSON.parse(warn).warn === true, warn);
    await ev(`(function(){var cid=XZ.contactId(),w=XZ.rpWallet(cid);XZ.rpWalletAdd('my',100000000-w.my,cid);return 1})()`);

    console.log('\n[6] 展柜来源与小票截断');
    const keep = await ev(`(function(){
      var cid='c0', gid=XZ.SHOP_GOODS[0].id;
      XZ.boxRoot(cid).bought=[]; XZ.boxRoot(cid).boughtKeep=[];
      for(var i=0;i<70;i++)XZ.buyAdd(cid,{id:'bk_probe_'+i,gid:gid,n:XZ.SHOP_GOODS[0].n,em:XZ.SHOP_GOODS[0].em,p:100,at:Date.now()-i*1000,by:'me',src:'store'});
      return JSON.stringify({book:XZ.buyBook(cid).length,cab:XZ.cabShopOwned(cid).length});
    })()`);
    const kp = JSON.parse(keep);
    ok('小票账仍只留 60', kp.book === 60, keep);
    ok('展柜认得出被截掉的那 10 件', kp.cab >= 70, keep);

    console.log('\n[7] 渠道不串门');
    const cross = await ev(`(function(){
      var gid=XZ.SHOP_GOODS[0].id, ol=XZ.ONLINE_GOODS[0].id;
      return JSON.stringify({storeFromOnline:!!XZ.storeBuyMe('c0',ol),onlineFromStore:!!XZ.onlineOrder('c0',gid)});
    })()`);
    ok('店里买不到网店目录的货，网上也买不到店池的货', JSON.parse(cross).storeFromOnline === false && JSON.parse(cross).onlineFromStore === false, cross);

    ok('全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e2) {} } }
  }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('量具自身报错：', e); process.exit(2); });
