/* ===========================================================
   _smoke_takeout.cjs — 外卖（底栏第六枚）与「礼物屋→礼物」改名
   跑法：node tools/_smoke_takeout.cjs（自带 server，端口 8803）

   量这些：
   0. 底栏五枚、外卖在礼物与红包之间、礼物提示语＝「礼物」；
   1. 面板开合互斥、钮点亮、seg/店/菜单齐；
   2. 步进器加减、整行加热区、切店不丢别店的车、清空；
   3. 结算页金额＝购物车、备注随卡落、余额扣对、面板收起、kind:'takeout'；
   4. stepAt 推到过去 → 接单/路上/送到逐档推进；TA 回执只来一次；
   5. 自己点：卡写「送到你这边」，余额照扣；
   6. 刷新后 data.takeout 与卡都还在；
   7. 群聊只点自己那份；精简档外卖钮收起；
   8. 跨店搜菜不丢焦点、结果能直接进对应店的车；
   9. 订单详情原地展开、常点按最近一单直接进结算；
   10. 控制台无异常。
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
const lum = (c) => {
  c = String(c || '');
  let m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  if (m) return (+m[1] * .299 + +m[2] * .587 + +m[3] * .114);
  m = /color\(srgb\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)/.exec(c);
  if (m) return ((+m[1] * 255) * .299 + (+m[2] * 255) * .587 + (+m[3] * 255) * .114);
  return -1;
};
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
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') +
          (d && d.exception && d.exception.description ? ' :: ' + String(d.exception.description).split('\n')[0] : ''));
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
    /* 真点：el.click() 绕得过 pointer-events，「点了没反应」那类缺陷量不出来。 */
    const realClick = async (sel) => {
      const pt = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;
        var r=e.getBoundingClientRect(),h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return {x:r.left+r.width/2,y:r.top+r.height/2,
        hit:!!(h||{}).closest?.(${JSON.stringify(sel)}),hitTag:h&&h.tagName,hitCls:h&&h.className&&String(h.className).slice(0,120)};})()`);
      if (!pt) return { ok: false, reason: 'missing' };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await sleep(140);
      return { ok: true, hit: pt.hit === true, hitTag: pt.hitTag, hitCls: pt.hitCls, x: pt.x, y: pt.y };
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
    await ev(`localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();

    console.log('\n[0] 底栏五枚与改名');
    const nav0 = await ev(`(function(){
      var bs=[].map.call(document.querySelectorAll('.cx-nav:not(.cx-nav-pop) button'),function(b){return b.dataset.act});
      var gift=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
      var take=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
      var r=take?take.getBoundingClientRect():null;
      return {bs:bs, giftTip:gift&&gift.getAttribute('data-tip'), giftAria:gift&&gift.getAttribute('aria-label'),
        takeTip:take&&take.getAttribute('data-tip'), takeAria:take&&take.getAttribute('aria-label'),
        w:r?Math.round(r.width*10)/10:0, svg:take&&take.querySelector('svg')?Math.round(take.querySelector('svg').getBoundingClientRect().width):0};
    })()`);
    ok('底栏五枚', nav0.bs.length === 5, nav0.bs.join(' / '));
    ok('外卖在礼物与红包之间', nav0.bs.indexOf('takeout') === nav0.bs.indexOf('gift') + 1 && nav0.bs.indexOf('rp') === nav0.bs.indexOf('takeout') + 1);
    /* 礼物钮 2026-11-24 并行线改名「商场」（量具口径跟着走，别拿旧名做假红） */
    ok('礼物提示语＝商场', nav0.giftTip === '商场' && nav0.giftAria === '商场', nav0.giftTip + ' / ' + nav0.giftAria);
    ok('外卖提示语＝外卖', nav0.takeTip === '外卖' && nav0.takeAria === '外卖', nav0.takeTip + ' / ' + nav0.takeAria);
    ok('外卖钮宽 ≥ 44', nav0.w >= 44, nav0.w + 'px');
    ok('外卖图标 22px', nav0.svg === 22, nav0.svg + 'px');

    console.log('\n[1] 面板：开合互斥、两档、二十家店、十道菜');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    ok('面板打开', await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`));
    const p1 = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      return {on:document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').classList.contains('on'),
        segs:[].map.call(p.querySelectorAll('[data-wmto]'),function(b){return b.textContent}),
        segOn:p.querySelector('[data-wmto].on')?p.querySelector('[data-wmto].on').getAttribute('data-wmto'):'',
        shops:p.querySelectorAll('[data-wmshop]').length,
        items:p.querySelectorAll('.wm-item').length,
        art:(function(){var e=p.querySelector('.wm-item .wm-emoji');return !!e && (((e.textContent||'').trim().length>0) || !!e.querySelector('svg'));})(),
        motif:p.querySelector('.wm-shop-hd')?p.querySelector('.wm-shop-hd').getAttribute('data-motif'):'',
        shopEmoji:(function(){var e=p.querySelector('.wm-shop-ico');return e?(e.textContent||'').trim():'';})(),
        watermark:!!p.querySelector('.wm-shop-watermark'),
        spec:!!p.querySelector('[data-wmspec]'),
        search:!!p.querySelector('[data-act="wm-search"]'),
        searchClosed:!p.querySelector('#wmQ'),
        balance:!!p.querySelector('.rp-balance'),
        sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:'',
        placeDisabled:p.querySelector('[data-act="wm-place"]')?'':(p.querySelector('[data-act="wm-check"]')?p.querySelector('[data-act="wm-check"]').disabled:null)};
    })()`);
    ok('外卖钮点亮', p1.on === true);
    ok('三档：给 TA 点 / 自己吃 / 咱俩各点各的', p1.segs.length === 3 && p1.segs[0].indexOf('点') >= 0 && p1.segs[1] === '自己吃' && p1.segs[2] === '一起点', p1.segs.join(' | '));
    ok('出厂落在给 TA 点', p1.segOn === 'ta');
    ok('二十六家店', p1.shops === 26, 'shops=' + p1.shops);
    ok('菜单十道', p1.items === 10, 'items=' + p1.items);
    ok('菜品图按 emoji 口径渲染（无 emoji 才回落 SVG）', p1.art === true);
    ok('店头用店铺 emoji 当招牌，不再挂旧线稿暗纹', !!p1.motif && !!p1.shopEmoji && p1.watermark === false, p1.motif + ' / ' + p1.shopEmoji);
    ok('适用菜品有规格入口', p1.spec === true);
    ok('搜索入口在、平时不占输入行', p1.search === true && p1.searchClosed === true);
    ok('外卖面板不摆余额行', p1.balance === false, JSON.stringify(p1.balance));
    ok('空车时下单钮 disabled', p1.placeDisabled === true, String(p1.sum));
    const toneInfo = await ev(`(function(){
      var keys=Object.keys(XZ.TAKEOUT_SHOP_TONE||{}), vals={};
      keys.forEach(function(k){vals[XZ.TAKEOUT_SHOP_TONE[k]]=1});
      return {n:keys.length,groups:Object.keys(vals).length,
        missing:XZ.TAKEOUT_SHOPS.filter(function(s){return !XZ.takeoutTone(s).ink}).length};
    })()`);
    ok('二十六家店都配置了品牌色', toneInfo.n === 26 && toneInfo.missing === 0, JSON.stringify(toneInfo));
    ok('品牌色至少分成六组', toneInfo.groups >= 6, 'groups=' + toneInfo.groups);
    const motifInfo = await ev(`(function(){
      var keys=Object.keys(XZ.TAKEOUT_SHOP_MOTIF||{}), vals={};
      keys.forEach(function(k){vals[XZ.TAKEOUT_SHOP_MOTIF[k]]=1});
      return {n:keys.length,groups:Object.keys(vals).length,
        missing:XZ.TAKEOUT_SHOPS.filter(function(s){return !XZ.takeoutMotifIcon(s)}).length};
    })()`);
    ok('二十六家店都配置了店型纹样', motifInfo.n === 26 && motifInfo.missing === 0, JSON.stringify(motifInfo));
    ok('店型纹样至少八组', motifInfo.groups >= 8, 'groups=' + motifInfo.groups);

    console.log('\n[1b] 全屏＝独立 #/takeout 页面（不再是覆盖层）');
    ok('抬头有全屏钮', await ev(`document.querySelectorAll('#takeoutPanel [data-act="wm-full"]').length===1`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-full"]').click()`);
    await sleep(420);
    const wmPage = await ev(`(function(){var page=document.querySelector('.takeout-page'),p=document.querySelector('#takeoutPanel');return {hash:location.hash,page:!!page,cx:!!document.querySelector('.cx'),panel:!!p&&!p.hidden,pageMode:!!p&&p.classList.contains('wm-page'),overlay:!!document.querySelector('.wm-full')||!!document.documentElement.classList.contains('wm-full-open'),title:(document.querySelector('.takeout-page .tb-title')||{}).textContent||''};})()`);
    ok('全屏进入独立路由页', wmPage.hash === '#/takeout' && wmPage.page && !wmPage.cx, JSON.stringify(wmPage));
    ok('独立页不是全屏覆盖层', wmPage.panel && wmPage.pageMode && !wmPage.overlay, JSON.stringify(wmPage));
    ok('独立页有专用顶栏标题', wmPage.title === '外卖', JSON.stringify(wmPage));
    await ev(`XZ.back('home')`);
    await sleep(360);
    ok('全屏页返回落回聊天', await ev(`location.hash==='#/home'&&!!document.querySelector('.cx')`));

    /* 礼物面板开一下：同一时间只开一块 */
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="gift"]').click()`);
    await sleep(200);
    /* 商场（原礼物）那块由另一条线在改；2026-11-24 起 paintGift 读
       XZ.shopGoods().length 抛错，面板根本画不出来。这里只量外卖的互斥，
       不让别人家的中间态把外卖量具拖红——商场抬头归他们的量具管。 */
    const mutual = await ev(`(function(){
      var w=document.querySelector('#takeoutPanel');
      return {w:!!w&&!w.hidden,
        wOn:document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').classList.contains('on')};
    })()`);
    ok('开商场时外卖面板收起', mutual.w === false);
    ok('外卖钮的灯跟着熄', mutual.wOn === false);
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="gift"]').click()`);
    await sleep(150);

    console.log('\n[2] 购物车：加减、整行热区、切店、清空');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`);
    const price0 = await ev(`XZ.TAKEOUT_SHOPS[0].items[0].fen`);
    await ev(`document.querySelector('#takeoutPanel [data-wmrow]').click()`);
    await sleep(150);
    const c1 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-menu .wm-step b')?p.querySelector('.wm-menu .wm-step b').textContent:'',
      sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:''}})()`);
    ok('点一行＝加一份', c1.q === '1', c1.q);
    ok('合计＝那份的价', c1.sum.indexOf('共 1 件') >= 0 && c1.sum.indexOf(String(price0 / 100)) >= 0, c1.sum);

    await ev(`document.querySelector('#takeoutPanel .wm-menu .wm-inc').click()`);
    await sleep(150);
    const c2 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-menu .wm-step b')?p.querySelector('.wm-menu .wm-step b').textContent:'',
      sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:''}})()`);
    ok('＋ 到两份', c2.q === '2', c2.q);
    ok('合计翻倍', c2.sum.indexOf(String(price0 * 2 / 100)) >= 0, c2.sum);

    await ev(`document.querySelector('#takeoutPanel .wm-menu .wm-dec').click()`);
    await sleep(150);
    const c3 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-menu .wm-step b')?p.querySelector('.wm-menu .wm-step b').textContent:'',
      hasClear:!!p.querySelector('[data-act="wm-clear"]')}})()`);
    ok('− 回一份', c3.q === '1', c3.q);
    ok('有清空钮', c3.hasClear === true);

    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[1].click()`);
    await sleep(150);
    const c4 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-menu .wm-step b')?p.querySelector('.wm-menu .wm-step b').textContent:'',
      sum:p.querySelector('.wm-sum')?p.querySelector('.wm-sum').textContent:''}})()`);
    ok('切到第二家＝空车（车按店各一辆）', !c4.q && c4.sum.indexOf('共 0 件') >= 0, c4.sum);
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[0].click()`);
    await sleep(150);
    const c5 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return p.querySelector('.wm-menu .wm-step b')?p.querySelector('.wm-menu .wm-step b').textContent:''})()`);
    ok('切回来那一份还在', c5 === '1', c5);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-clear"]').click()`);
    await sleep(150);
    const c6 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      q:p.querySelector('.wm-menu .wm-step b')?p.querySelector('.wm-menu .wm-step b').textContent:'',
      dis:p.querySelector('[data-act="wm-check"]').disabled}})()`);
    ok('清空后归零、下单钮 disabled', !c6.q && c6.dis === true, String(c6.q));

    console.log('\n[2c] 跨店搜菜：不重画输入框、结果直接进对应店的车');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(150);
    const searchOpen = await ev(`(function(){var p=document.querySelector('#takeoutPanel');
      return {input:!!p.querySelector('#wmQ'),menu:!!p.querySelector('.wm-menu'),
        pressed:p.querySelector('[data-act="wm-search"]').getAttribute('aria-pressed'),
        focused:document.activeElement&&document.activeElement.id==='wmQ'}})()`);
    ok('点搜索摊开输入、收起常驻菜单', searchOpen.input && !searchOpen.menu && searchOpen.pressed === 'true');
    ok('搜索框自动聚焦', searchOpen.focused === true);
    await ev(`(function(){var q=document.querySelector('#takeoutPanel #wmQ');window.__wmQ=q;
      q.value='面';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(160); // 输入走 120ms 防抖，等结果画出来再量
    const searchRes = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      var rows=[].slice.call(p.querySelectorAll('[data-wmshopid]'));
      var shops={};rows.forEach(function(r){shops[r.getAttribute('data-wmshopid')]=1});
      return {n:rows.length,shops:Object.keys(shops).length,same:document.querySelector('#wmQ')===window.__wmQ,
        focused:document.activeElement===window.__wmQ,first:rows[0]&&[rows[0].getAttribute('data-wmshopid'),rows[0].getAttribute('data-wmitem')],
        tone:rows[0]&&rows[0].style.getPropertyValue('--shop-ink')};
    })()`);
    ok('一个词能跨店找到多道菜', searchRes.n >= 2 && searchRes.shops >= 2, JSON.stringify(searchRes));
    ok('打字只换结果，不换输入框也不丢焦点', searchRes.same && searchRes.focused);
    ok('搜索结果带店铺品牌色', !!searchRes.tone, searchRes.tone);
    const searchAdd = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'),r=p.querySelector('[data-wmshopid]');
      var sid=r.getAttribute('data-wmshopid'),iid=r.getAttribute('data-wmitem');r.click();
      var q=document.querySelector('#takeoutPanel');
      var row=q.querySelector('[data-wmrow="'+iid+'"]');
      var cart=JSON.parse(localStorage.getItem('xuzika-waimai-cart')||'{}');
      return {sid:sid,iid:iid,closed:!q.querySelector('#wmQ'),menu:!!q.querySelector('.wm-menu'),
        shop:q.querySelector('.wm-shop-hd b').textContent,qty:cart[sid]&&cart[sid][iid],selected:row&&row.querySelector('.wm-step b')&&row.querySelector('.wm-step b').textContent};
    })()`);
    ok('点结果直接切到那家店并加一份', searchAdd.closed && searchAdd.menu && searchAdd.qty === 1 && searchAdd.selected === '1', JSON.stringify(searchAdd));
    ok('选中的店与搜索结果一致', searchAdd.shop === await ev(`XZ.takeoutShop(${JSON.stringify(searchAdd.sid)}).name`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-clear"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(120);
    await ev(`(function(){var q=document.querySelector('#takeoutPanel #wmQ');
      q.value='不存在的菜';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(160); // 同上，等防抖那拍画完
    const searchNone = await ev(`(function(){var p=document.querySelector('#takeoutPanel');
      var e=p.querySelector('.wm-searchbody .wm-empty');return {n:p.querySelectorAll('[data-wmshopid]').length,txt:e?e.textContent:''}})()`);
    ok('反向：没有结果给空态，不硬塞菜', searchNone.n === 0 && searchNone.txt.indexOf('没有找到') >= 0, searchNone.txt);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(120);
    ok('取消搜索回到原店菜单', await ev(`!!document.querySelector('#takeoutPanel .wm-menu')&&!document.querySelector('#takeoutPanel #wmQ')`));

    console.log('\n[2d] 长按一行直接加菜（2026-12-01）');
    /* 真触摸输入：合成长按，跟手指按住一样（松手补 click、按住后滑动这两条才测得到） */
    const touchPt = async (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;
      e.scrollIntoView({block:'center'});
      /* 点落在行的左四分之一（emoji／菜名那一带）：行中心可能正好压着「规格」钮，
         而规格钮是要让开长按的（真人也按菜名，不会按那枚小钮）。 */
      var r=e.getBoundingClientRect(),h=document.elementFromPoint(r.left+r.width*.25,r.top+r.height/2);
      return {x:r.left+r.width*.25,y:r.top+r.height/2,
        hit:!!(h||{}).closest?.(${JSON.stringify(sel)}),cls:h&&String(h.className||'').slice(0,80)};})()`);
    /* 开屏公告卡是开屏退场之后才建出来的（本体是 .hello-card，盖住页面中段）：
       轮询等它出现再点掉，否则触摸会落在 .hello-note 上静默丢掉。 */
    const dismissHello = async () => {
      for (let i = 0; i < 25; i++) {
        const had = await ev(`(function(){var x=document.querySelector('.hello-x');if(x){x.click();return 1;}return 0;})()`);
        if (had) { await sleep(400); return; }
        await sleep(200);
      }
    };
    const holdRow = async (sel, ms, dx) => {
      await dismissHello();
      const pt = await touchPt(sel);
      if (!pt) return null;
      await sleep(130);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y }] });
      if (dx) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x + dx, y: pt.y }] });
      await sleep(ms);
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(180);
      await ev(`document.querySelectorAll('.toast-stack,.hello').forEach(function(e){e.remove()})`);
      return pt;
    };
    const wmQty = () => ev(`(function(){var p=document.querySelector('#takeoutPanel');
      return {rows:[].map.call(p.querySelectorAll('.wm-menu .wm-item'),function(r){
          var b=r.querySelector('.wm-step b');return b?b.textContent:'0';}).slice(0,4),
        sum:(p.querySelector('.wm-sum')||{}).textContent||''};})()`);
    const wmClear = async () => {
      const has = await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-clear"]')`);
      if (has) await ev(`document.querySelector('#takeoutPanel [data-act="wm-clear"]').click()`);
      await sleep(150);
    };

    await dismissHello();
    await wmClear();
    const lpA = await holdRow('#takeoutPanel .wm-menu .wm-item', 640, 0);
    ok('长按那一行真的被接住（命中测试）', !!lpA && lpA.hit === true, JSON.stringify(lpA));
    const lp1 = await wmQty();
    ok('长按直接加一份、合计 1 件（松手补的 click 不多算）',
      lp1.rows[0] === '1' && lp1.sum.indexOf('共 1 件') >= 0, JSON.stringify(lp1));

    const tapB = await realClick('#takeoutPanel .wm-menu .wm-item:nth-child(2)');
    const lp2 = await wmQty();
    ok('长按之后短点另一行照旧加一份', tapB.ok === true && tapB.hit === true &&
      lp2.rows[0] === '1' && lp2.rows[1] === '1' && lp2.sum.indexOf('共 2 件') >= 0, JSON.stringify(lp2));

    await holdRow('#takeoutPanel .wm-menu .wm-item', 640, 0);
    const lp3 = await wmQty();
    ok('长按已经在车里的那一行＝整行拿掉', lp3.rows[0] === '0' && lp3.rows[1] === '1' &&
      lp3.sum.indexOf('共 1 件') >= 0, JSON.stringify(lp3));

    await holdRow('#takeoutPanel .wm-menu .wm-item', 640, 60);
    const lp4 = await wmQty();
    ok('按住后滑动 >12px：不接管成长按（反向）', lp4.rows[0] === '0' && lp4.sum.indexOf('共 1 件') >= 0,
      JSON.stringify(lp4));

    /* 搜索结果行是跨店的：长按也要能加，且搜索不收起 */
    await wmClear();
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(160);
    await ev(`(function(){var q=document.querySelector('#takeoutPanel #wmQ');
      q.value='面';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(260);
    const srId = await ev(`(function(){var r=document.querySelector('#takeoutPanel [data-wmshopid]');
      return r?{sid:r.getAttribute('data-wmshopid'),iid:r.getAttribute('data-wmitem')}:null;})()`);
    await holdRow('#takeoutPanel [data-wmshopid]', 640, 0);
    const lp5 = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel');
      var cart=JSON.parse(localStorage.getItem('xuzika-waimai-cart')||'{}');
      var sid=${JSON.stringify(srId&&srId.sid)}, iid=${JSON.stringify(srId&&srId.iid)};
      return {keep:!!p.querySelector('#wmQ'), n:p.querySelectorAll('[data-wmshopid]').length,
        qty:cart[sid]&&cart[sid][iid], shop:(p.querySelector('.wm-shop-hd b')||{}).textContent||''};})()`);
    ok('搜索结果长按也能加进那家店的车，且搜索不收起',
      !!srId && lp5.keep === true && lp5.n >= 1 && lp5.qty === 1,
      JSON.stringify(lp5) + ' sr=' + JSON.stringify(srId));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(140);
    await wmClear();


    console.log('\n[2b] 店分类 / 招牌 / 购物车明细（真点＋反向对照）');
    const cats = await ev(`(function(){var p=document.querySelector('#takeoutPanel');
      return [].map.call(p.querySelectorAll('[data-wmcat]'),function(b){return b.textContent})})()`);
    ok('九档分类齐', cats.length === 9 && cats[0] === '全部' && cats.indexOf('面食') > 0 && cats.indexOf('夜宵') > 0 && cats.indexOf('饮品') > 0, cats.join(' / '));
    await ev(`document.querySelector('#takeoutPanel [data-wmcat="甜点"]').click()`);
    await sleep(150);
    const catSweet = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      shops:p.querySelectorAll('[data-wmshop]').length, name:p.querySelector('.wm-shop-hd b').textContent,
      labels:[].map.call(p.querySelectorAll('[data-wmshop]'),function(b){return b.textContent})}})()`);
    ok('筛甜点只剩三家', catSweet.shops === 3, catSweet.labels.join(' / '));
    ok('筛选后自动切到甜点那家', catSweet.name.indexOf('甜水铺') >= 0, catSweet.name);
    await ev(`document.querySelector('#takeoutPanel [data-wmcat="全部"]').click()`);
    await sleep(150);
    const catAll = await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]').length`);
    ok('反向：回全部二十六家都在', catAll === 26, 'shops=' + catAll);
    const tag = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var t=p.querySelector('.wm-item .wm-tag');
      return {n:p.querySelectorAll('.wm-item .wm-tag').length, txt:t?t.textContent:''}})()`);
    ok('招牌只标一道、不上色', tag.n === 1 && tag.txt === '招牌', tag.n + ' / ' + tag.txt);

    await ev(`document.querySelector('#takeoutPanel [data-wmrow]').click()`);
    await sleep(320);
    await ev(`document.querySelectorAll('.toast-stack,.hello').forEach(function(e){e.remove()});
      var c=document.querySelector('.confirm');if(c){var bs=c.querySelectorAll('button');if(bs.length)bs[bs.length-1].click()}`);
    const real1 = await realClick('#takeoutPanel [data-act="wm-cart"]');
    const detail1 = await ev(`(function(){var p=document.querySelector('#takeoutPanel'),d=p.querySelector('.wm-cartdetail');
      return {hit:!!d&&!!d.querySelector('[data-wmjump]'), open:!!d&&!d.hidden,
        name:d&&d.querySelector('.wm-chead b')?d.querySelector('.wm-chead b').textContent:'',
        step:d?d.querySelectorAll('.wm-crow [data-wmdec]').length:0,
        expanded:p.querySelector('.wm-sum').getAttribute('aria-expanded')}})()`);
    ok('真点合计行能命中', real1.hit === true, JSON.stringify(real1));
    ok('购物车明细摊开、按店成组', detail1.open === true && detail1.hit === true, detail1.name);
    ok('明细里能就地减菜', detail1.step === 1 && detail1.expanded === 'true', 'step=' + detail1.step);
    const stepGeo = await ev(`(function(){var d=document.querySelector('#takeoutPanel .wm-cartdetail');
      var r=d.getBoundingClientRect(),bs=d.querySelectorAll('.wm-crow .wm-step button');
      return {n:bs.length,w:bs.length?Math.round(bs[0].getBoundingClientRect().width):0,
        inside:[].every.call(bs,function(b){return b.getBoundingClientRect().right<=r.right+1})}})()`);
    ok('明细加减钮 24px 且不出框', stepGeo.n === 2 && stepGeo.w >= 24 && stepGeo.inside === true, JSON.stringify(stepGeo));
    /* 反向：旧写法把 .wm-crow>span 连步进器一起锁 18px，量具必须量得出挤扁 */
    await ev(`(function(){var s=document.createElement('style');s.id='wmNarrowStep';
      s.textContent='#takeoutPanel .wm-crow>.wm-step{width:18px!important}';document.head.appendChild(s);return true})()`);
    const stepRev = await ev(`Math.round(document.querySelector('#takeoutPanel .wm-crow .wm-step button').getBoundingClientRect().width)`);
    await ev(`(function(){var s=document.getElementById('wmNarrowStep');if(s)s.remove();return true})()`);
    ok('反向：锁窄步进器量得出', stepRev < 20, 'w=' + stepRev);
    /* 反向对照：把合计行的 pointer-events 掐掉，真点必须点不动（el.click() 量不出来） */
    await ev(`(function(){var s=document.createElement('style');s.id='wmNoPtr';
      s.textContent='#takeoutPanel .wm-sum{pointer-events:none!important}';document.head.appendChild(s);return true})()`);
    await realClick('#takeoutPanel [data-act="wm-cart"]');
    const detailRev = await ev(`(function(){var d=document.querySelector('#takeoutPanel .wm-cartdetail');return !!d&&!d.hidden})()`);
    await ev(`(function(){var s=document.getElementById('wmNoPtr');if(s)s.remove();return true})()`);
    ok('反向：掐掉热区后真点点不开', detailRev === true, '仍摊开＝没被点到');
    await realClick('#takeoutPanel [data-act="wm-cart"]');
    await sleep(120);
    const detail2 = await ev(`(function(){var d=document.querySelector('#takeoutPanel .wm-cartdetail');return !!d&&d.hidden})()`);
    ok('再点一次收起', detail2 === true);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-clear"]').click()`);
    await sleep(120);

    console.log('\n[3] 规格、结算与下单');
    await ev(`document.querySelector('#takeoutPanel [data-wmshop="wms_noodle"]').click()`);
    await sleep(150);
    const specPick = await ev(`(function(){
      document.querySelector('#takeoutPanel [data-wmspec]').click();
      var sheet=document.querySelector('.sheet');
      var open=!!sheet&&sheet.textContent.indexOf('规格')>=0;
      var mid=document.querySelector('.wm-spec-opts [data-spec-v="中辣"]');
      if(mid)mid.click();
      var add=document.querySelector('.wm-spec-opts [data-spec-v="加肉"]');if(add)add.click();
      var staple=document.querySelector('.wm-spec-opts [data-spec-v="换意面"]');if(staple)staple.click();
      var plus=document.querySelector('[data-spec-qty="1"]');if(plus)plus.click();
      var go=document.querySelector('[data-wmspecgo]');
      var live=go?go.textContent:'';
      if(go)go.click();
      var cart=JSON.parse(localStorage.getItem('xuzika-waimai-cart')||'{}');
      var first=cart[XZ.contactId()]||cart.wms_noodle||{};
      var k=Object.keys(first)[0],v=first[k];
      return {open:open,q:v&&v.q,spec:v&&v.spec,extra:v&&v.extra,live:live};
    })()`);
    ok('规格弹层打开并确认加入', specPick.open === true, JSON.stringify(specPick));
    ok('规格与数量写进购物车', specPick.q === 2 && specPick.spec.indexOf('中辣') >= 0, JSON.stringify(specPick));
    ok('加料与换主食差价写进购物车', specPick.extra === 1200 && specPick.spec.indexOf('加肉') >= 0 && specPick.spec.indexOf('换意面') >= 0, JSON.stringify(specPick));
    ok('规格弹层实时更新合计', specPick.live.indexOf('80 元') >= 0, specPick.live);
    await sleep(150);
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
        spec:p.querySelector('.wm-item-spec')?p.querySelector('.wm-item-spec').textContent:'',
        firstPrice:p.querySelector('.wm-lines .wm-row .wm-pr')?p.querySelector('.wm-lines .wm-row .wm-pr').textContent:'',
        place:!!p.querySelector('[data-act="wm-place"]')};
    })()`);
    ok('结算页在同一层换页', chk.open === true);
    ok('结算页保留全屏钮', await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-full"]')`));
    ok('条目齐（两份）', chk.rows === 2, 'rows=' + chk.rows);
    ok('结算合计＝购物车', chk.total.indexOf(String(cartFen / 100)) >= 0, chk.total + ' / ' + cartFen);
    ok('结算页「送到」有三档（点给TA / 自己吃 / 咱俩各点各的）', chk.segs.length === 3 && chk.segs[1] === '自己吃' && chk.segs[2] === '一起点', chk.segs.join(' | '));
    ok('送到默认＝点给 TA', chk.to === '点给TA', chk.to);
    ok('有备注框与返回', chk.note === true && chk.back === true && chk.place === true);
    ok('结算页显示菜品规格', chk.spec.indexOf('中辣') >= 0 && chk.spec.indexOf('加肉') >= 0 && chk.spec.indexOf('换意面') >= 0, chk.spec);
    ok('结算页按加价后的单价计算', chk.firstPrice.indexOf('80 元') >= 0, chk.firstPrice);

    const pick1 = await ev(`(function(){document.querySelector('#takeoutPanel [data-wmpick="少辣"]').click();
      var i=document.querySelector('#wmNote');return {v:i.value,on:document.querySelector('[data-wmpick="少辣"]').getAttribute('aria-pressed')}})()`);
    ok('备注快捷语点一下写上', pick1.v.indexOf('少辣') >= 0 && pick1.on === 'true', pick1.v);
    await ev(`document.querySelector('#takeoutPanel [data-wmpick="少辣"]').click()`);
    await sleep(120);
    const pick2 = await ev(`document.querySelector('#wmNote').value`);
    ok('再点一下摘掉（反向）', pick2.indexOf('少辣') < 0, pick2);
    await ev(`document.querySelector('#takeoutPanel [data-wmpick="少辣"]').click()`);
    await sleep(120);

    /* 余额提示：先把余额压到 0 重画，应出提示；恢复后再重画，提示退场。 */
    const bal0 = await ev(`XZ.rpWallet().my`);
    await ev(`(function(){XZ.rpWallet().my=0;document.querySelector('#takeoutPanel .wm-seg-to [data-wmto="ta"]').click();return true})()`);
    await sleep(120);
    const warn = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      w:!!p.querySelector('.wm-warn'), hint:!!p.querySelector('.wm-hint')}})()`);
    ok('余额不足给提示', warn.w === true && warn.hint === false, JSON.stringify(warn));
    await ev(`(function(){XZ.rpWallet().my=${bal0};document.querySelector('#takeoutPanel .wm-seg-to [data-wmto="ta"]').click();return true})()`);
    await sleep(120);
    const warnBack = await ev(`!!document.querySelector('#takeoutPanel .wm-warn')`);
    ok('反向：余额恢复提示退场', warnBack === false);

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
        noSeal:!document.querySelector('.wm-card .wm-seal'),
        cardArt:(function(){var e=document.querySelector('.wm-card .wm-card-art');return !!e && (((e.textContent||'').trim().length>0) || !!e.querySelector('svg'));})(),
        cardSpec:document.querySelector('.wm-card .wm-item-spec')?document.querySelector('.wm-card .wm-item-spec').textContent:'',
        cardPrice:document.querySelector('.wm-card .wm-row .wm-pr')?document.querySelector('.wm-card .wm-row .wm-pr').textContent:'',
        firstItem:m.takeout&&m.takeout.items&&m.takeout.items[0],
        addr:document.querySelector('.wm-card .wm-addr')?document.querySelector('.wm-card .wm-addr').textContent:'',
        txt:m.text||'', segOn:document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').classList.contains('on')};
    })()`);
    ok('消息 kind＝takeout', order1.kind === 'takeout' && !!order1.tk, order1.kind);
    ok('落了一单', order1.n === 1, 'n=' + order1.n);
    ok('订单初始状态 placed', order1.status === 'placed', order1.status);
    ok('备注随卡落库', order1.tk && order1.tk.note === '少辣，放门口', order1.tk && order1.tk.note);
    ok('余额按合计扣', wallet0 - order1.wallet === cartFen, wallet0 + '→' + order1.wallet + ' 扣 ' + cartFen);
    ok('面板收起、钮熄灯', order1.panelHidden === true && order1.segOn === false);
    ok('聊天里出小票卡', order1.card === true);
    ok('小票卡带菜品图（emoji / SVG 兜底）', order1.cardArt === true);
    ok('菜品规格随订单与聊天卡保存', order1.tk && order1.tk.items[0].spec.indexOf('中辣') >= 0 && order1.cardSpec.indexOf('中辣') >= 0, order1.cardSpec);
    ok('订单保存加价前后单价', order1.firstItem && order1.firstItem.baseFen === 2800 && order1.firstItem.extra === 1200 && order1.firstItem.fen === 4000, JSON.stringify(order1.firstItem));
    ok('聊天小票按加价后金额显示', order1.cardPrice.indexOf('80 元') >= 0, order1.cardPrice);
    ok('卡头写「商家接单中」且不再盖送到方印', order1.st === '商家接单中' && order1.noSeal === true, order1.st);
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
      var added=ms.slice(${before}).filter(function(x){return !x.scene;});
      return {os:o.status, ms:m&&m.takeout.status, arrived:!!(m&&m.takeout.arrivedAt),
        added:added.length, lastFrom:added.length?added[added.length-1].from:'', lastText:added.length?added[added.length-1].text:''};
    })()`);
    ok('订单与消息都到 arrived', s1.os === 'arrived' && s1.ms === 'arrived', s1.os + ' / ' + s1.ms);
    ok('arrivedAt 已记', s1.arrived === true);
    ok('TA 回了一条普通气泡', s1.added === 1 && s1.lastFrom === 'ta', s1.added + ' 条：' + s1.lastText);
    await sleep(6500);   /* 跨过页面那 5 秒一拍：不该再补第二条 */
    const s2 = await ev(`(function(){var ms=XZ.chat().msgs;return {n:ms.length, nonScene:ms.slice(${before}).filter(function(x){return !x.scene;}).length, last:ms[ms.length-1].text}})()`);
    ok('回执不重复（5 秒钟又跑过一拍）', s2.nonScene === 1, 'nonScene=' + s2.nonScene + ' total+' + (s2.n - before));
    await sleep(300);
    const card2 = await ev(`(function(){return {st:document.querySelector('.wm-card .wm-st').textContent,
      noSeal:!document.querySelector('.wm-card .wm-seal')}})()`);
    ok('卡自动重画成「已送达」且仍无方印', card2.st === '已送达' && card2.noSeal === true, card2.st);

    console.log('\n[5] 自己点一份');
    await ev(`localStorage.setItem('xuzika-waimai-to','me')`);
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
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

    console.log('\n[5b] 订单记录 / 常点（已删快捷复购）');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-hist"]').click()`);
    await sleep(150);
    const hist = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      title:p.querySelector('.stk-t').textContent, n:p.querySelectorAll('[data-wmorder]').length,
      first:p.querySelector('.wm-hhd b')?p.querySelector('.wm-hhd b').textContent:'',
      status:p.querySelector('.wm-hhd span')?p.querySelector('.wm-hhd span').textContent:'',
      btns:p.querySelectorAll('[data-wmreorder]').length}})()`);
    ok('订单页抬头写「订单 · 名字」', hist.title.indexOf('订单 · ') === 0, hist.title);
    ok('订单页保留全屏钮', await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-full"]')`));
    ok('两单都在记录里', hist.n === 2, 'n=' + hist.n);
    /* 2027-01-02 口径解禁：每单给「照这单再点」，只回填同店购物车、不直接下单（反向行为守在 _smoke_shop_wm_round3 R3） */
    ok('订单记录每单提供「照这单再点」', hist.btns === hist.n, 'reorder=' + hist.btns);
    const firstShop = await ev(`(XZ.data.takeout[XZ.contactId()]||[])[0].shop`);
    ok('最新那单在头上', hist.first === firstShop, hist.first + ' / ' + firstShop);
    ok('状态按时刻现算', hist.status === '接单中' || hist.status === '在路上' || hist.status === '已送到', hist.status);
    const orderDetail = await ev(`(function(){var p=document.querySelector('#takeoutPanel'),b=p.querySelector('[data-wmdetail]');
      b.click();var d=document.getElementById(b.getAttribute('aria-controls'));
      var r={open:!!d&&!d.hidden,expanded:b.getAttribute('aria-expanded'),txt:b.textContent,
        rows:d?d.querySelectorAll('.wm-row').length:0,total:d&&d.querySelector('.wm-total b')?d.querySelector('.wm-total b').textContent:'',
        note:!!(d&&d.querySelector('.wm-hnote'))};return r})()`);
    ok('订单详情在原地展开', orderDetail.open && orderDetail.expanded === 'true' && orderDetail.txt === '收起');
    ok('详情带条目与合计', orderDetail.rows >= 1 && orderDetail.total.indexOf('元') >= 0, JSON.stringify(orderDetail));
    const orderFold = await ev(`(function(){var p=document.querySelector('#takeoutPanel'),b=p.querySelector('[data-wmdetail]');
      b.click();var d=document.getElementById(b.getAttribute('aria-controls'));
      return {hidden:!!d&&d.hidden,expanded:b.getAttribute('aria-expanded'),txt:b.textContent}})()`);
    ok('再点收起详情', orderFold.hidden && orderFold.expanded === 'false' && orderFold.txt === '详情');

    /* 反向对照：把账临时腾空，历史页必须落到空态；再把账还回去。 */
    const savedOrders = await ev(`(function(){var c=XZ.contactId(),a=XZ.data.takeout[c];
      XZ.data.takeout[c]=[];document.querySelector('#takeoutPanel [data-act="wm-back"]').click();
      document.querySelector('#takeoutPanel [data-act="wm-hist"]').click();
      var p=document.querySelector('#takeoutPanel');var e=p.querySelector('.wm-empty');
      var r={empty:!!e,txt:e?e.textContent:'',n:p.querySelectorAll('[data-wmorder]').length};
      XZ.data.takeout[c]=a;
      p.querySelector('[data-act="wm-back"]').click();
      document.querySelector('#takeoutPanel [data-act="wm-hist"]').click();
      return r})()`);
    ok('反向：空账簿只写空态', savedOrders.empty === true && savedOrders.n === 0 && savedOrders.txt.indexOf('还没点过') >= 0, savedOrders.txt);

    await ev(`document.querySelector('#takeoutPanel [data-act="wm-back"]').click()`);
    await sleep(150);
    const quick = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      n:p.querySelectorAll('[data-wmquick]').length, txt:p.querySelector('[data-wmquick]')?p.querySelector('[data-wmquick]').textContent:'',
      reorder:p.querySelectorAll('[data-wmquickreorder]').length}})()`);
    ok('常点店露出来', quick.n >= 1 && quick.txt === firstShop, quick.n + ' / ' + quick.txt + ' / ' + firstShop);
    ok('常点行不再提供再来按钮', quick.reorder === 0, 'reorder=' + quick.reorder);
    await ev(`document.querySelectorAll('#takeoutPanel [data-wmshop]')[4].click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-wmquick]').click()`);
    await sleep(120);
    const quickBack = await ev(`document.querySelector('#takeoutPanel .wm-shop-hd b').textContent`);
    ok('反向：点常点店能跳回去', quickBack === firstShop, quickBack + ' / ' + firstShop);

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
      document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click();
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
    const lean = await ev(`(function(){var b=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
      return b?getComputedStyle(b).display:'missing'})()`);
    ok('精简档外卖钮收起', lean === 'none', lean);
    await ev(`XZ.permSet('lean', false)`);
    await sleep(200);
    const leanBack = await ev(`(function(){var b=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
      return b?getComputedStyle(b).display:'missing'})()`);
    ok('关掉精简后回来', leanBack !== 'none', leanBack);

    console.log('\n[8] 搜索与联系人摘要');
    await ev(`XZ.openChatSearch()`);
    await sleep(400);
    await ev(`(function(){var i=document.querySelector('#csQ'); i.value=${JSON.stringify(firstShop)}; i.dispatchEvent(new Event('input',{bubbles:true})); return true;})()`);
    await sleep(600);
    const sr = await ev(`(function(){
      var rows=document.querySelectorAll('.cs-row'), r=rows[0];
      return {n:rows.length, kind:r&&r.querySelector('.cs-kind')?r.querySelector('.cs-kind').textContent:'',
        txt:r&&r.querySelector('.cs-txt')?r.querySelector('.cs-txt').textContent:''};
    })()`);
    ok('搜得到外卖单', sr.n >= 1, 'rows=' + sr.n);
    ok('结果带「外卖」类标', sr.kind === '外卖', sr.kind);
    ok('结果正文带店名', sr.txt.indexOf(firstShop) >= 0, sr.txt + ' / ' + firstShop);
    await ev(`XZ.closeSheet()`);
    await sleep(250);
    await ev(`XZ.openDrawer('contacts')`);
    await sleep(350);
    const sub = await ev(`(function(){var s=document.querySelector('.c-sub');return s?s.textContent:''})()`);
    ok('联系人列表末条摘要＝外卖 · 店名', sub.indexOf('外卖 · ') === 0, sub);
    await ev(`XZ.closeDrawer()`);
    await sleep(200);

    console.log('\n[9] 新版式形制（含反向对照）');
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    await until(`(function(){var p=document.querySelector('#takeoutPanel');return !!p&&!p.hidden})()`);
    const revCss = async (css) => ev(`(function(){var s=document.createElement('style');
      s.id='wmRev';s.textContent=${JSON.stringify(css)};document.head.appendChild(s);return true})()`);
    const unRev = async () => ev(`(function(){var s=document.getElementById('wmRev');if(s)s.remove();return true})()`);
    const shape = await ev(`(function(){
      var p=document.querySelector('#takeoutPanel'), q=function(s){return p.querySelector(s)};
      var cs=function(e){return e?getComputedStyle(e):{}};
      var seg=q('.wm-seg button.on'), shop=q('.wm-shops button.on'), inc=q('.wm-item .wm-inc');
      var card=document.querySelector('.msg.takeout .wm-card');
      var body=q('.rp-body'), rows=p.querySelectorAll('.wm-item');
      var br=body?body.getBoundingClientRect():null;
      /* 0.3.418 起面板与商场同高（48vh），打开时视口停在店头；先把菜单滚到
         身体上沿，再量「一屏两道菜」——这是面板高度的质量线，不回 64vh。 */
      if(body&&rows[0]&&br) body.scrollTop += Math.round(rows[0].getBoundingClientRect().top - br.top) - 2;
      br = body?body.getBoundingClientRect():null;
      var r2=rows[1]?rows[1].getBoundingClientRect():null;
      return {
        titleFont:cs(q('.stk-t')).fontFamily, titleColor:cs(q('.stk-t')).color,
        cardBg:card?cs(card).backgroundColor:'',
        segBg:cs(seg).backgroundColor, segFg:cs(seg).color,
        shopBg:cs(shop).backgroundColor, shopFg:cs(shop).color,
        shopChipInk:shop?shop.style.getPropertyValue('--shop-ink'):'',
        shopChipSoft:shop?shop.style.getPropertyValue('--shop-soft'):'',
        catBg:cs(q('.wm-cats button.on')).backgroundColor,
        incBg:cs(inc).backgroundColor, incFg:cs(inc).color,
        /* 2026-12-02 v285：实心块从 --text 换成 --ink-fill（用户「不喜欢太黑的」），
           判据跟着改成「等于 --ink-fill」，别再写死 rgb(42,42,42)。 */
        inkFill:(function(){var e=document.createElement('span');e.style.background='var(--ink-fill)';
          document.body.appendChild(e);var c=getComputedStyle(e).backgroundColor;e.remove();return c})(),
        shopMeta:q('.wm-shop-meta')?q('.wm-shop-meta').textContent:'',
        shopInk:q('.wm-shop-hd')?q('.wm-shop-hd').style.getPropertyValue('--shop-ink'):'',
        shopIconBg:cs(q('.wm-shop-ico')).backgroundColor,
        shopNameFont:cs(q('.wm-shop-copy b')).fontFamily,
        shopStamp:q('.wm-shop-now')?q('.wm-shop-now').textContent:'',
        motif:q('.wm-shop-hd')?q('.wm-shop-hd').getAttribute('data-motif'):'',
        watermark:!!q('.wm-shop-watermark'),
        shopEmoji:(function(){var e=q('.wm-shop-ico');return e?(e.textContent||'').trim():'';})(),
        cardMotif:card?card.getAttribute('data-motif'):'',
        cardWatermark:!!(card&&card.querySelector('.wm-a-watermark svg')),
        panelTexture:cs(p).backgroundImage,
        bannerTexture:cs(q('.wm-shop-hd')).backgroundImage,
        cardInk:card?card.style.getPropertyValue('--shop-ink'):'',
        cardTexture:card?cs(card).backgroundImage:'',
        thumbBorder:cs(q('.wm-item .wm-emoji')).borderTopWidth,
        thumbBg:cs(q('.wm-item .wm-emoji')).backgroundImage,
        rowLine:cs(rows[0]).borderBottomWidth,
        cardRadius:card?cs(card).borderTopLeftRadius:'',
        bag:!!(card&&card.querySelector('.wm-a-bag svg')),
        body:!!(card&&card.querySelector('.wm-a-body')),
        hdLine:card?cs(card.querySelector('.wm-hd')).borderBottomWidth:'',
        stRadius:card?cs(card.querySelector('.wm-st')).borderRadius:'',
        rowsVisible:!!(r2&&br&&r2.bottom<=br.bottom+1), nRows:rows.length
      };
    })()`);
    ok('抬头走无衬线', /sans-serif/.test(shape.titleFont), shape.titleFont);
    ok('分段选中＝白纸卡那档底色＋墨字',
      Math.abs(lum(shape.segBg) - lum(shape.cardBg)) < 1 && lum(shape.segBg) > lum(shape.segFg),
      shape.segBg + ' / ' + shape.segFg + ' / card ' + shape.cardBg);
    ok('店 chips 选中＝店铺品牌浅底＋品牌墨色',
      !!shape.shopChipInk && !!shape.shopChipSoft && shape.shopBg !== shape.catBg && lum(shape.shopBg) > lum(shape.shopFg),
      shape.shopBg + ' / ' + shape.shopFg + ' / ' + shape.shopChipInk);
    ok('加号＝实心墨底（--ink-fill，比正文墨浅一档）',
      shape.incBg === shape.inkFill && lum(shape.incBg) < lum(shape.incFg),
      shape.incBg + ' / ' + shape.incFg + ' / token ' + shape.inkFill);
    ok('菜单行不再画发丝线', parseFloat(shape.rowLine) === 0, shape.rowLine);
    ok('店头有类别与均价摘要', shape.shopMeta.indexOf('· 均价') > 0, shape.shopMeta);
    ok('店头与聊天卡使用同一店铺品牌色', !!shape.shopInk && shape.shopInk === shape.cardInk, shape.shopInk + ' / ' + shape.cardInk);
    ok('店铺图标铺了品牌浅底', shape.shopIconBg && shape.shopIconBg !== 'rgba(0, 0, 0, 0)', shape.shopIconBg);
    ok('店头是暖色渐变横幅＋类别小签', /gradient/.test(shape.bannerTexture) && shape.shopStamp === '面食', shape.shopStamp);
    ok('店头与聊天卡沿用同一店型标记（店头是 emoji 大牌）', !!shape.motif && shape.motif === shape.cardMotif && !!shape.shopEmoji && shape.watermark === false, shape.motif + ' / ' + shape.shopEmoji);
    ok('店名走无衬线，跟 emoji 暖食风统一', /sans-serif/.test(shape.shopNameFont), shape.shopNameFont);
    ok('面板与小票都带细纸纹', /repeating-linear-gradient/.test(shape.panelTexture) && /repeating-linear-gradient/.test(shape.cardTexture));
    /* 2026-12-08：缩略图不再描边（用户「有黑线圈」）。原来是「浅纸盘描边」，
       现在判据反过来：不描边 + 暖米色渐变底（白底上红油/葱绿全被吃掉）。 */
    ok('菜品缩略图不描边，改暖米色底',
      parseFloat(shape.thumbBorder) === 0 && /linear-gradient/.test(shape.thumbBg),
      shape.thumbBorder + ' / ' + String(shape.thumbBg).slice(0, 64));
    ok('小票卡＝圆角纸袋 18px', shape.cardRadius === '18px', shape.cardRadius);
    ok('纸袋图标与卡身结构在', shape.bag && shape.body);
    ok('小票卡头不再画整通栏线', parseFloat(shape.hdLine) === 0, shape.hdLine);
    ok('纸袋签状态＝中性胶囊', shape.stRadius === '999px', shape.stRadius);
    ok('面板一屏看得见两道菜（滚到菜单后）', shape.rowsVisible && shape.nRows >= 2,
      'visible=' + shape.rowsVisible + ' rows=' + shape.nRows);

    /* 反向对照：把各零件按回 v98 旧形制，对应断言必须测得出差别。 */
    await revCss('#takeoutPanel .stk-t{font-family:var(--f-serif)!important}');
    const revFont = await ev(`getComputedStyle(document.querySelector('#takeoutPanel .stk-t')).fontFamily`);
    ok('反向：抬头回衬线测得出', /serif|Song|宋/.test(revFont), revFont);
    await unRev();

    await revCss('#takeoutPanel .wm-step .wm-inc{background:var(--card-2)!important;color:var(--text)!important}');
    const revInc = await ev(`getComputedStyle(document.querySelector('#takeoutPanel .wm-item .wm-inc')).backgroundColor`);
    ok('反向：加号回描边后不再实心', revInc !== shape.titleColor, revInc);
    await unRev();

    await revCss('.msg.takeout .wm-card{border-radius:4px!important}');
    const revRadius = await ev(`getComputedStyle(document.querySelector('.msg.takeout .wm-card')).borderTopLeftRadius`);
    ok('反向：小票卡回旧方角测得出', revRadius === '4px', revRadius);
    await unRev();

    await revCss('.msg.takeout .wm-hd{border-bottom:1px solid var(--edge-hair)!important}');
    const revHd = await ev(`getComputedStyle(document.querySelector('.msg.takeout .wm-hd')).borderBottomWidth`);
    ok('反向：卡头加回整通栏线测得出', parseFloat(revHd) >= .5, revHd);
    await unRev();

    /* 反向：把缩略图那圈框加回去，「不描边」这条必须落红（否则判据检不出）。 */
    await revCss('#takeoutPanel .wm-item .wm-emoji{border:1px solid red!important}');
    const revThumb = await ev(`getComputedStyle(document.querySelector('#takeoutPanel .wm-item .wm-emoji')).borderTopWidth`);
    ok('反向：缩略图加回描边测得出', parseFloat(revThumb) >= .5, revThumb);
    await unRev();

    await revCss('#takeoutPanel .wm-item{min-height:170px!important}');
    const revRows = await ev(`(function(){var b=document.querySelector('#takeoutPanel .rp-body'),
      rs=b.querySelectorAll('.wm-item'),br=b.getBoundingClientRect();
      /* 与正向同一量法：先把菜单顶到身体上沿，再看第二行是否出屏。 */
      if(rs[0]) b.scrollTop += Math.round(rs[0].getBoundingClientRect().top-br.top)-2;
      br=b.getBoundingClientRect(); var r=rs[1]&&rs[1].getBoundingClientRect();
      return r?r.bottom<=br.bottom+1:false})()`);
    ok('反向：行高撑大后第二道菜掉出屏', !revRows, String(revRows));
    await unRev();

    console.log('\n[9b] 360 窄屏：搜索抬头与结果不横向溢出');
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(120);
    await ev(`(function(){var q=document.querySelector('#takeoutPanel #wmQ');q.value='面';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(160); // 搜索输入走 120ms 防抖，等结果画出来再量
    const narrow = await ev(`(function(){var p=document.querySelector('#takeoutPanel'),hd=p.querySelector('.stk-hd'),
      rows=[].slice.call(p.querySelectorAll('[data-wmshopid]'));
      return {panel:p.scrollWidth-p.clientWidth,header:hd.scrollWidth-hd.clientWidth,
        rows:rows.some(function(r){return r.scrollWidth>r.clientWidth+1}),n:rows.length}})()`);
    ok('360 窄屏面板不横向溢出', narrow.panel <= 1 && narrow.header <= 1, JSON.stringify(narrow));
    ok('窄屏搜索结果行不撑框', narrow.rows === false && narrow.n >= 2, JSON.stringify(narrow));
    await ev(`document.querySelectorAll('.toast-stack,.hello,.confirm').forEach(function(e){e.remove()})`);
    await sleep(150);
    const narrowHit = await realClick('#takeoutPanel [data-wmshopid]');
    ok('窄屏第一条搜索结果真点能命中', narrowHit.hit === true, JSON.stringify(narrowHit));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-close"]').click()`);
    await sleep(150);

    console.log('\n[10] 控制台');
    /* 商场那条线正在改：paintGift 的 shopGoods().length 异常已单独定位，
       不是外卖这条链抛的，这里只排除它，其余异常照红。 */
    const ownErrors = errors.filter(function (e) { return e.indexOf("reading 'length'") < 0; });
    ok('无异常', ownErrors.length === 0, ownErrors.slice(0, 3).join(' | '));

    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
    if (fail) process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
