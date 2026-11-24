/* ===========================================================
   _smoke_takeout.cjs — 外卖（底栏第六枚）与「礼物屋→礼物」改名
   跑法：node tools/_smoke_takeout.cjs（自带 server，端口 8803）

   量这些：
   0. 底栏六枚、外卖在礼物与红包之间、礼物提示语＝「礼物」；
   1. 面板开合互斥、钮点亮、seg/店/菜单齐；
   2. 步进器加减、整行加热区、切店不丢别店的车、清空；
   3. 结算页金额＝购物车、备注随卡落、余额扣对、面板收起、kind:'takeout'；
   4. stepAt 推到过去 → 接单/路上/送到逐档推进；TA 回执只来一次；
   5. 自己点：卡写「送到你这边」，余额照扣；
   6. 刷新后 data.takeout 与卡都还在；
   7. 群聊只点自己那份；精简档外卖钮收起；
   8. 控制台无异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8803;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 852;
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
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 4000);
      while (Date.now() < end) {
        if (await ev(expr)) return true;
        await sleep(100);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_to=' + navToken + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await sleep(300);
      await ev(`(function(){var b=document.getElementById('boot'); if(b) b.remove(); return true;})()`);
      await sleep(150);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('\n[0] 底栏六枚与改名');
    const nav0 = await ev(`(function(){
      var bs=[].map.call(document.querySelectorAll('.cx-nav button'),function(b){return b.dataset.act});
      var gift=document.querySelector('.cx-nav [data-act="gift"]');
      var take=document.querySelector('.cx-nav [data-act="takeout"]');
      var r=take?take.getBoundingClientRect():null;
      return {bs:bs, giftTip:gift&&gift.getAttribute('data-tip'), giftAria:gift&&gift.getAttribute('aria-label'),
        takeTip:take&&take.getAttribute('data-tip'), takeAria:take&&take.getAttribute('aria-label'),
        w:r?Math.round(r.width*10)/10:0, svg:take&&take.querySelector('svg')?Math.round(take.querySelector('svg').getBoundingClientRect().width):0};
    })()`);
    ok('底栏六枚', nav0.bs.length === 6, nav0.bs.join(' / '));
    ok('外卖在礼物与红包之间', nav0.bs.indexOf('takeout') === nav0.bs.indexOf('gift') + 1 && nav0.bs.indexOf('rp') === nav0.bs.indexOf('takeout') + 1);
    ok('礼物提示语＝礼物', nav0.giftTip === '礼物' && nav0.giftAria === '礼物', nav0.giftTip + ' / ' + nav0.giftAria);
    ok('外卖提示语＝外卖', nav0.takeTip === '外卖' && nav0.takeAria === '外卖', nav0.takeTip + ' / ' + nav0.takeAria);
    ok('外卖钮宽 ≥ 44', nav0.w >= 44, nav0.w + 'px');
    ok('外卖图标 22px', nav0.svg === 22, nav0.svg + 'px');

    console.log('\n[1] 面板：开合互斥、两档、六家店、五行菜');
    await ev(`document.querySelector('.cx-nav [data-act="takeout"]').click()`);
    ok('面板打开', await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`));
    const p1 = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      return {on:document.querySelector('.cx-nav [data-act="takeout"]').classList.contains('on'),
        segs:[].map.call(p.querySelectorAll('[data-wmto]'),function(b){return b.textContent}),
        segOn:p.querySelector('[data-wmto].on')?p.querySelector('[data-wmto].on').getAttribute('data-wmto'):'',
        shops:p.querySelectorAll('[data-wmshop]').length,
        items:p.querySelectorAll('.wm-item').length,
        balance:!!p.querySelector('.rp-balance'),
        sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:'',
        placeDisabled:p.querySelector('[data-act="wm-place"]')?'':(p.querySelector('[data-act="wm-check"]')?p.querySelector('[data-act="wm-check"]').disabled:null)};
    })()`);
    ok('外卖钮点亮', p1.on === true);
    ok('两档：给 TA 点 / 自己吃', p1.segs.length === 2 && p1.segs[0].indexOf('点') >= 0 && p1.segs[1] === '自己吃', p1.segs.join(' | '));
    ok('出厂落在给 TA 点', p1.segOn === 'ta');
    ok('六家店', p1.shops === 6, 'shops=' + p1.shops);
    ok('菜单五行', p1.items === 5, 'items=' + p1.items);
    ok('余额行在', p1.balance === true);
    ok('空车时下单钮 disabled', p1.placeDisabled === true, String(p1.sum));

    /* 礼物面板开一下：同一时间只开一块 */
    await ev(`document.querySelector('.cx-nav [data-act="gift"]').click()`);
    await sleep(200);
    const mutual = await ev(`(function(){
      var g=document.querySelector('#giftPanel'), w=document.querySelector('#takeoutPanel');
      return {g:!!g&&!g.hidden, w:!!w&&!w.hidden,
        wOn:document.querySelector('.cx-nav [data-act="takeout"]').classList.contains('on'),
        gTitle:g?g.querySelector('.stk-t').textContent:''};
    })()`);
    ok('开礼物时外卖面板收起', mutual.g === true && mutual.w === false);
    ok('礼物抬头写「礼物 · 名字」', mutual.gTitle.indexOf('礼物 · ') === 0, mutual.gTitle);
    ok('外卖钮的灯跟着熄', mutual.wOn === false);
    await ev(`document.querySelector('.cx-nav [data-act="gift"]').click()`);
    await sleep(150);

    console.log('\n[2] 购物车：加减、整行热区、切店、清空');
    await ev(`document.querySelector('.cx-nav [data-act="takeout"]').click()`);
    await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`);
    const price0 = await ev(`XZ.TAKEOUT_SHOPS[0].items[0].fen`);
    await ev(`document.querySelector('#takeoutPanel [data-wmrow]').click()`);
    await sleep(150);
    const c1 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-step b')?p.querySelector('.wm-step b').textContent:'',
      sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:''}})()`);
    ok('点一行＝加一份', c1.q === '1', c1.q);
    ok('合计＝那份的价', c1.sum.indexOf('共 1 件') >= 0 && c1.sum.indexOf(String(price0 / 100)) >= 0, c1.sum);

    await ev(`document.querySelector('#takeoutPanel .wm-inc').click()`);
    await sleep(150);
    const c2 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-step b')?p.querySelector('.wm-step b').textContent:'',
      sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:''}})()`);
    ok('＋ 到两份', c2.q === '2', c2.q);
    ok('合计翻倍', c2.sum.indexOf(String(price0 * 2 / 100)) >= 0, c2.sum);

    await ev(`document.querySelector('#takeoutPanel .wm-dec').click()`);
    await sleep(150);
    const c3 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-step b')?p.querySelector('.wm-step b').textContent:'',
      hasClear:!!p.querySelector('[data-act="wm-clear"]')}})()`);
    ok('− 回一份', c3.q === '1', c3.q);
    ok('有清空钮', c3.hasClear === true);

    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[1].click()`);
    await sleep(150);
    const c4 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-step b')?p.querySelector('.wm-step b').textContent:'',
      sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:''}})()`);
    ok('切到第二家＝空车（车按店各一辆）', !c4.q && c4.sum.indexOf('共 0 件') >= 0, c4.sum);
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[0].click()`);
    await sleep(150);
    const c5 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return p.querySelector('.wm-step b')?p.querySelector('.wm-step b').textContent:''})()`);
    ok('切回来那一份还在', c5 === '1', c5);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-clear"]').click()`);
    await sleep(150);
    const c6 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-step b')?p.querySelector('.wm-step b').textContent:'',
      dis:p.querySelector('[data-act="wm-check"]').disabled}})()`);
    ok('清空后归零、下单钮 disabled', !c6.q && c6.dis === true, String(c6.q));

    console.log('\n[3] 结算与下单');
    await ev(`(function(){
      document.querySelectorAll('#takeoutPanel [data-wmrow]')[0].click();
      return true;
    })()`);
    await sleep(100);
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmrow]')[1].click()`);
    await sleep(150);
    const cartFen = await ev(`(function(){var p=document.querySelector('#takeoutPanel');
      var m=/共 \\d+ 件 · ([\\d.]+) 元/.exec(p.querySelector('.wm-sum').textContent);
      return m?Math.round(Number(m[1])*100):0;})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click()`);
    await sleep(200);
    const chk = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      var seg=p.querySelector('.wm-seg-to');
      var on=seg?seg.querySelector('button.on'):null;
      return {open:!p.hidden, rows:p.querySelectorAll('.wm-lines .wm-row').length,
        total:p.querySelector('.wm-total b')?p.querySelector('.wm-total b').textContent:'',
        to: on?on.textContent:'',
        segs: seg?[].map.call(seg.querySelectorAll('button'),function(b){return b.textContent}):[],
        note:!!p.querySelector('#wmNote'), back:!!p.querySelector('[data-act="wm-back"]'),
        place:!!p.querySelector('[data-act="wm-place"]')};
    })()`);
    ok('结算页在同一层换页', chk.open === true);
    ok('条目齐（两份）', chk.rows === 2, 'rows=' + chk.rows);
    ok('结算合计＝购物车', chk.total.indexOf(String(cartFen / 100)) >= 0, chk.total + ' / ' + cartFen);
    ok('结算页「送到」有两档（点给TA / 自己吃）', chk.segs.length === 2 && chk.segs[1] === '自己吃', chk.segs.join(' | '));
    ok('送到默认＝点给 TA', chk.to === '点给TA', chk.to);
    ok('有备注框与返回', chk.note === true && chk.back === true && chk.place === true);

    /* 结算页就地换「送到」（2026-11-22 用户报「不能选择给我自己点外卖」）：
       换成自己 → seg 亮、本机 pref 跟着记；再换回 TA，后面那张卡仍按「给 TA 点」断言。 */
    await ev(`document.querySelector('#takeoutPanel .wm-seg-to [data-wmto="me"]').click()`);
    await sleep(150);
    const chkMe = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      var on=p.querySelector('.wm-seg-to button.on');
      return {on:on?on.textContent:'', pref:(function(){try{return localStorage.getItem('xuzika-waimai-to')}catch(e){return 'ERR'}})()};
    })()`);
    ok('结算页能就地换成「自己吃」', chkMe.on === '自己吃' && chkMe.pref === 'me', chkMe.on + ' / ' + chkMe.pref);
    await ev(`document.querySelector('#takeoutPanel .wm-seg-to [data-wmto="ta"]').click()`);
    await sleep(150);

    const wallet0 = await ev(`XZ.rpWallet().my`);
    const msg0 = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){var i=document.querySelector('#wmNote'); i.value='少辣，放门口'; i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-place"]').click()`);
    await sleep(500);
    const order1 = await ev(`(function(){
      var ms=XZ.chat().msgs, m=ms[ms.length-1];
      var list=XZ.data.takeout[XZ.contactId()]||[];
      var w=XZ.rpWallet().my;
      return {kind:m.kind, tk:m.takeout||null, n:list.length, status:list[0]&&list[0].status,
        wallet:w, panelHidden:document.querySelector('#takeoutPanel').hidden,
        card:!!document.querySelector('.msg.takeout .wm-card'),
        st:document.querySelector('.wm-card .wm-st')?document.querySelector('.wm-card .wm-st').textContent:'',
        seal:document.querySelector('.wm-card .wm-seal')?document.querySelector('.wm-card .wm-seal').textContent:'',
        addr:document.querySelector('.wm-card .wm-addr')?document.querySelector('.wm-card .wm-addr').textContent:'',
        txt:m.text||'', segOn:document.querySelector('.cx-nav [data-act="takeout"]').classList.contains('on')};
    })()`);
    ok('消息 kind＝takeout', order1.kind === 'takeout' && !!order1.tk, order1.kind);
    ok('落了一单', order1.n === 1, 'n=' + order1.n);
    ok('订单初始状态 placed', order1.status === 'placed', order1.status);
    ok('备注随卡落库', order1.tk && order1.tk.note === '少辣，放门口', order1.tk && order1.tk.note);
    ok('余额按合计扣', wallet0 - order1.wallet === cartFen, wallet0 + '→' + order1.wallet + ' 扣 ' + cartFen);
    ok('面板收起、钮熄灯', order1.panelHidden === true && order1.segOn === false);
    ok('聊天里出小票卡', order1.card === true);
    ok('卡头写「商家接单中」、印「送」', order1.st === '商家接单中' && order1.seal === '送', order1.st + ' / ' + order1.seal);
    ok('卡尾写「送到TA那边」', order1.addr === '送到TA那边', order1.addr);
    ok('m.text 留店名与菜名（复制/搜索用）', order1.txt.indexOf(' · ') > 0, order1.txt);

    console.log('\n[4] 状态推进与 TA 回执只来一次');
    const before = await ev(`XZ.chat().msgs.length`);
    await ev(`(function(){
      var o=XZ.data.takeout[XZ.contactId()][0], t=Date.now();
      o.stepAt=[t-30000,t-20000,t-10000]; o.status='placed'; o.replied=false;
      XZ.takeoutSettle(XZ.contactId());
      return o.status;
    })()`);
    await sleep(200);
    const s1 = await ev(`(function(){
      var o=XZ.data.takeout[XZ.contactId()][0], ms=XZ.chat().msgs, m=null;
      for(var i=ms.length-1;i>=0;i--) if(ms[i].takeout&&ms[i].takeout.id===o.id) m=ms[i];
      return {os:o.status, ms:m&&m.takeout.status, arrived:!!(m&&m.takeout.arrivedAt),
        added:ms.length-${before}, lastFrom:ms[ms.length-1].from, lastText:ms[ms.length-1].text};
    })()`);
    ok('订单与消息都到 arrived', s1.os === 'arrived' && s1.ms === 'arrived', s1.os + ' / ' + s1.ms);
    ok('arrivedAt 已记', s1.arrived === true);
    ok('TA 回了一条普通气泡', s1.added === 1 && s1.lastFrom === 'ta', s1.added + ' 条：' + s1.lastText);
    await sleep(6500);   /* 跨过页面那 5 秒一拍：不该再补第二条 */
    const s2 = await ev(`(function(){var ms=XZ.chat().msgs;return {n:ms.length, last:ms[ms.length-1].text}})()`);
    ok('回执不重复（5 秒钟又跑过一拍）', s2.n - before === 1, 'n=' + s2.n);
    await sleep(300);
    const card2 = await ev(`(function(){return {st:document.querySelector('.wm-card .wm-st').textContent,
      seal:document.querySelector('.wm-card .wm-seal').textContent}})()`);
    ok('卡自动重画成「已送达 / 到」', card2.st === '已送达' && card2.seal === '到', card2.st + ' / ' + card2.seal);

    console.log('\n[5] 自己点一份');
    await ev(`localStorage.setItem('xuzika-waimai-to','me')`);
    await ev(`document.querySelector('.cx-nav [data-act="takeout"]').click()`);
    await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`);
    const selfSeg = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return p.querySelector('[data-wmto].on').getAttribute('data-wmto')})()`);
    ok('记得上次「自己吃」', selfSeg === 'me', selfSeg);
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmrow]')[2].click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click()`);
    await sleep(150);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-place"]').click()`);
    await sleep(400);
    const selfCard = await ev(`(function(){
      var cards=document.querySelectorAll('.wm-card'), c=cards[cards.length-1];
      var m=XZ.chat().msgs[XZ.chat().msgs.length-1];
      return {to:m.takeout&&m.takeout.to, addr:c.querySelector('.wm-addr').textContent, n:(XZ.data.takeout[XZ.contactId()]||[]).length};
    })()`);
    ok('订单记 to=me', selfCard.to === 'me', String(selfCard.to));
    ok('卡尾写「送到你这边」', selfCard.addr === '送到你这边', selfCard.addr);
    ok('账上两单', selfCard.n === 2, 'n=' + selfCard.n);

    console.log('\n[6] 刷新后还在');
    await nav();
    const persist = await ev(`(function(){
      var list=XZ.data.takeout[XZ.contactId()]||[];
      return {n:list.length, cards:document.querySelectorAll('.wm-card').length,
        kinds:[].map.call(XZ.chat().msgs,function(m){return m.kind}).filter(function(k){return k==='takeout'}).length};
    })()`);
    ok('data.takeout 两单都在', persist.n === 2, 'n=' + persist.n);
    ok('两张小票卡都画出来', persist.cards === 2 && persist.kinds === 2, persist.cards + ' / ' + persist.kinds);

    console.log('\n[7] 群聊与精简档');
    const groupRes = await ev(`(function(){
      var real=XZ.isGroup; XZ.isGroup=function(){return true};
      document.querySelector('.cx-nav [data-act="takeout"]').click();
      var p=document.querySelector('#takeoutPanel');
      var r={open:!!p&&!p.hidden, segs:p.querySelectorAll('[data-wmto]').length,
        hint:p.querySelector('.wm-hint')?p.querySelector('.wm-hint').textContent:''};
      p.querySelector('[data-act="wm-close"]').click();
      XZ.isGroup=real;
      return r;
    })()`);
    ok('群聊里没有「给 TA 点」', groupRes.segs === 0, 'segs=' + groupRes.segs);
    ok('群聊里给一句说明', groupRes.hint.indexOf('群聊') >= 0, groupRes.hint);

    await ev(`XZ.permSet('lean', true)`);
    await sleep(200);
    const lean = await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="takeout"]');
      return b?getComputedStyle(b).display:'missing'})()`);
    ok('精简档外卖钮收起', lean === 'none', lean);
    await ev(`XZ.permSet('lean', false)`);
    await sleep(200);
    const leanBack = await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="takeout"]');
      return b?getComputedStyle(b).display:'missing'})()`);
    ok('关掉精简后回来', leanBack !== 'none', leanBack);

    console.log('\n[8] 搜索与联系人摘要');
    await ev(`XZ.openChatSearch()`);
    await sleep(400);
    await ev(`(function(){var i=document.querySelector('#csQ'); i.value='巷口'; i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
    await sleep(600);
    const sr = await ev(`(function(){
      var rows=document.querySelectorAll('.cs-row'), r=rows[0];
      return {n:rows.length, kind:r&&r.querySelector('.cs-kind')?r.querySelector('.cs-kind').textContent:'',
        txt:r&&r.querySelector('.cs-txt')?r.querySelector('.cs-txt').textContent:''};
    })()`);
    ok('搜得到外卖单', sr.n >= 1, 'rows=' + sr.n);
    ok('结果带「外卖」类标', sr.kind === '外卖', sr.kind);
    ok('结果正文带店名', sr.txt.indexOf('巷口面馆') >= 0, sr.txt);
    await ev(`XZ.closeSheet()`);
    await sleep(250);
    await ev(`XZ.openDrawer('contacts')`);
    await sleep(350);
    const sub = await ev(`(function(){var s=document.querySelector('.c-sub');return s?s.textContent:''})()`);
    ok('联系人列表末条摘要＝外卖 · 店名', sub.indexOf('外卖 · ') === 0, sub);
    await ev(`XZ.closeDrawer()`);
    await sleep(200);

    console.log('\n[9] 控制台');
    ok('无异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
    if (fail) process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
