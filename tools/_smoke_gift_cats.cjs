/* ===========================================================
   _smoke_gift_cats.cjs — 礼物屋扩类量具（2026-11-22）
   跑法：node tools/_smoke_gift_cats.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   0. 底栏标签与面板挑选场景都叫「商场」（送出后的礼物卡/礼物柜不算）
   1. 折叠态露最近 9 类（含五个新柜台）＋「更多 8」，首类＝日常（出厂），「更多」钮常驻可见
   2. 点更多展开全 17 类，常用仍在前；chips 横滚单行、滚动条隐藏
   3. 从更多里选「运动」：自动收起、提到首位、格子数对
   4. 刷新后仍落在运动（存档白名单登记了 giftRecentCats）
   5. 搜新礼物（薰衣草）能跨类命中并标出所属类
   6. 新类里的礼物点得开详情，价格、留言、送出行都在；无运行时异常
   7. 反向对照：把底栏标签改回「礼物」必须测出红（避免改名断言空转）
   8. 全屏查看进入独立 #/shop 页面：专用顶栏、两列大卡、吸顶筛选、空态/加载、详情购买条、表单草稿、赠送与我的商品
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_ROOT = path.resolve(__dirname, '..');
const ROOT = process.env.XZ_GIFT_ROOT ? path.resolve(process.env.XZ_GIFT_ROOT) : SRC_ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gift-cats-' + Date.now());
const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 900);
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
    /* SHOT=1 时顺手出三张判据图（_shots/_gift_cats_{list,more,recent}.png） */
    const shot = async (name) => {
      if (!process.env.SHOT) return;
      /* 关掉开场可能弹的夜间免打扰/问候层，只挡截图不挡 DOM——别让判据图糊掉 */
      await ev(`(function(){var a=document.querySelectorAll('.confirm,.confirm-box,.sheet,.modal,.hello');
        for(var i=0;i<a.length;i++)a[i].remove();return 1;})()`);
      await sleep(80);
      await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].remove();return 1;})()`);
      const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      if (r.result && r.result.data) {
        fs.mkdirSync(path.join(SRC_ROOT, '_shots'), { recursive: true });
        fs.writeFileSync(path.join(SRC_ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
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
    await nav();
    await ev(`localStorage.clear()`);
    await ev(`(async function(){try{if('serviceWorker' in navigator){var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();}}catch(e){}try{if(window.caches){var ks=await caches.keys();for(var j=0;j<ks.length;j++)await caches.delete(ks[j]);}}catch(e){}return 1;})()`);
    await nav();
    /* 清开屏层/问候卡：它们只挡截图与命中，不挡 DOM 读（量具的老坑）。 */
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);

    console.log('\n[0] 商场改名：只改挑选场所，送出后的礼物语义不动');
    const isShop = (o) => o.tip === '商场' && o.aria === '商场' && o.title === '商场';
    const label = await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="gift"]');return {
      tip:b.dataset.tip, aria:b.getAttribute('aria-label'), title:b.title};})()`);
    ok('底栏 tip / aria / title 三处都叫「商场」', isShop(label), JSON.stringify(label));
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(220);
    const shopText = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      hd:p.querySelector('.stk-t').textContent.trim(), ph:p.querySelector('#gfQ').placeholder,
      hint:p.querySelector('.gf-qhint')?p.querySelector('.gf-qhint').textContent.trim():''};})()`);
    ok('面板抬头＝商场 · 名字', shopText.hd.indexOf('商场') === 0, shopText.hd);
    ok('搜索框提示缩成「搜点什么」', shopText.ph === '搜点什么', shopText.ph);
    ok('例子另起一行，不再塞进 placeholder', shopText.hint.indexOf('围巾') >= 0, shopText.hint);
    /* 2026-11-29：用户圈起来那两行（全部价位/余额内/排序 ＋ 余额…点这里申请）整行退场。 */
    const gone = await ev(`(function(){var p=document.querySelector('#giftPanel'), add=p.querySelector('[data-act="gf-mine"]');return {
      tools:!!p.querySelector('.gf-tools, [data-gfprice], [data-gfsort]'),
      bal:!!p.querySelector('.rp-balance'),
      search:!!p.querySelector('#gfQ'), cats:!!p.querySelector('.gift-cats'),
      mineOld:!!p.querySelector('.gf-mine-row'),
      mineInGridHead:!!add && add.closest('.gf-gridhd') !== null};})()`);
    ok('圈起的两行（价位＋余额）已删', gone.tools === false && gone.bal === false, JSON.stringify(gone));
    ok('搜索框和分类条都还在', gone.search === true && gone.cats === true, JSON.stringify(gone));
    ok('加商品收成商品格上方右侧轻钮', gone.mineOld === false && gone.mineInGridHead === true, JSON.stringify(gone));
    /* 反向对照：把三处标签改回「礼物」，同一个判据必须变红，再复原。 */
    const fakeLabel = await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="gift"]');
      b.dataset.tip='礼物';b.setAttribute('aria-label','礼物');b.title='礼物';return {
      tip:b.dataset.tip, aria:b.getAttribute('aria-label'), title:b.title};})()`);
    ok('反向对照：改回「礼物」必须测出红', !isShop(fakeLabel), JSON.stringify(fakeLabel));
    await ev(`(function(){var b=document.querySelector('.cx-nav [data-act="gift"]');
      b.dataset.tip='商场';b.setAttribute('aria-label','商场');b.title='商场';return 1;})()`);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(180);

    console.log('\n[1] 折叠态：最近使用的分类 + 更多');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(250);
    const s1 = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), b=p.querySelector('.gift-cats');
      var cs=Array.prototype.slice.call(b.querySelectorAll('[data-gfcat]'));
      var more=b.querySelector('[data-act="gf-more"]');
      return {
        n:cs.length,
        cats:cs.map(function(x){return x.dataset.gfcat;}),
        names:cs.map(function(x){return x.textContent.trim();}),
        blank:cs.filter(function(x){return (x.textContent||'').trim().length < 3;}).length,
        on:cs.filter(function(x){return x.classList.contains('on');}).map(function(x){return x.dataset.gfcat;}),
        more:more?more.textContent.trim():'',
        expanded:more?more.getAttribute('aria-expanded'):null,
        moreInView:!!more && more.getBoundingClientRect().right <= b.getBoundingClientRect().right + 1,
        /* 首屏看得见的新柜台数：chip 的左缘落在横滚区内、右缘不越过「更多」钮
           （不量这个＝DOM 里 9 枚也会骗人，2026-11-24 截图实抓：老顺序首屏只有 0 枚新柜台） */
        newInSight:(function(){
          var br=b.getBoundingClientRect(), mr=more?more.getBoundingClientRect().left:br.right, hit=[];
          cs.forEach(function(el){var r=el.getBoundingClientRect();
            if(r.left>=br.left-1 && r.right<=mr+1 && ['穿戴','香气','洗护','数码','手作'].indexOf(el.dataset.gfcat)>=0)hit.push(el.dataset.gfcat);});
          return hit;})(),
        recent:XZ.giftRecentCats().slice(), panelW:Math.round(p.getBoundingClientRect().width),
        catsW:Math.round(b.getBoundingClientRect().width), scrollLeft:Math.round(b.scrollLeft)
      };
    })()`);
    ok('折叠态露最近 9 类', s1.n === 9, 'n=' + s1.n);
    ok('五个新柜台默认就在折叠态里', ['穿戴','香气','洗护','数码','手作'].every(function(c){return s1.cats.indexOf(c) >= 0;}), JSON.stringify(s1.cats));
    ok('有一枚「更多 8」且未展开', s1.more === '更多 8' && s1.expanded === 'false', s1.more);
    ok('「更多」钮在屏幕内看得见（没被横滚藏掉）', s1.moreInView === true);
    ok('出厂首类＝日常且默认选中', s1.on.length === 1 && s1.on[0] === '日常', JSON.stringify(s1.on));
    ok('露出的就是最近使用的那几枚、顺序一致', JSON.stringify(s1.cats) === JSON.stringify(s1.recent), JSON.stringify(s1.cats));
    ok('每枚 chip 都有图标＋名字', s1.blank === 0, JSON.stringify(s1.names));
    /* 光在 DOM 里不算数：首屏（不滚）至少得看见 3 个新柜台，否则「默认可见」是假的 */
    ok('首屏不滚就能看见 ≥' + (VW < 380 ? 2 : 3) + ' 个新柜台', s1.newInSight.length >= (VW < 380 ? 2 : 3), '首屏新柜台=' + JSON.stringify(s1.newInSight));
    /* 反向对照：把常用位顺序改回「新柜台排在老四枚之后」，同一判据必须掉到 0 */
    await ev(`XZ.data.giftRecentCats=['日常','睡眠','照顾','书房','穿戴','香气','洗护','数码','手作']`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-close"]').click()`);
    await sleep(80);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(260);
    const s1r = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), b=p.querySelector('.gift-cats');
      var cs=Array.prototype.slice.call(b.querySelectorAll('[data-gfcat]'));
      var more=b.querySelector('[data-act="gf-more"]');
      var br=b.getBoundingClientRect(), mr=more?more.getBoundingClientRect().left:br.right, hit=[];
      cs.forEach(function(el){var r=el.getBoundingClientRect();
        if(r.left>=br.left-1 && r.right<=mr+1 && ['穿戴','香气','洗护','数码','手作'].indexOf(el.dataset.gfcat)>=0)hit.push(el.dataset.gfcat);});
      return {hit:hit,panelW:Math.round(p.getBoundingClientRect().width),catsW:Math.round(b.getBoundingClientRect().width),
        scrollLeft:Math.round(b.scrollLeft),chips:cs.map(function(el){return [el.dataset.gfcat,Math.round(el.getBoundingClientRect().width)];})};})()`);
    ok('反向对照：新柜台排老四枚后面，首屏必须看不见', s1r.hit.length === 0, '反向首屏=' + JSON.stringify(s1r));
    /* 复原出厂顺序，后面的断言都按新版走 */
    await ev(`XZ.data.giftRecentCats=['日常','穿戴','香气','洗护','数码','手作','睡眠','照顾','书房']`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-close"]').click()`);
    await sleep(80);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(260);
    await shot('_gift_cats_list.png');

    console.log('\n[2] 点「更多」＝目录换页，全 17 类一次看全、商品格不顶');
    await ev(`document.querySelector('#giftPanel [data-act="gf-more"]').click()`);
    await sleep(180);
    const s2 = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), d=p.querySelector('.gf-catdir');
      var cs=d?Array.prototype.slice.call(d.querySelectorAll('[data-gfcat]')):[];
      var more=p.querySelector('[data-act="gf-more"]');
      var grid=p.querySelector('.gift-grid'), hd=p.querySelector('.gf-gridhd');
      var dr=d?d.getBoundingClientRect():null;
      return {hasDir:!!d, n:cs.length, cats:cs.map(function(x){return x.dataset.gfcat;}),
        more:more?more.textContent.trim():'', expanded:more?more.getAttribute('aria-expanded'):null,
        cols:d?getComputedStyle(d).gridTemplateColumns.split(' ').length:0,
        colsText:d?getComputedStyle(d).gridTemplateColumns:'', dirW:d?Math.round(d.getBoundingClientRect().width):0,
        rowChips:p.querySelectorAll('.gift-cats [data-gfcat]').length,
        gridHidden:!!grid && getComputedStyle(grid).display==='none',
        hdHidden:!!hd && getComputedStyle(hd).display==='none',
        allInView:cs.every(function(el){var r=el.getBoundingClientRect();
          return r.left>=dr.left-1 && r.right<=dr.right+1 && r.top>=dr.top-1 && r.bottom<=dr.bottom+1;}),
        order:XZ.giftCatOrder().slice()};
    })()`);
    ok('目录页存在且 17 类都在', s2.hasDir === true && s2.n === 17, 'n=' + s2.n);
    ok('钮变成「收起」且 aria 同步', s2.more === '收起' && s2.expanded === 'true', s2.more + '/' + s2.expanded);
    ok('常用类仍排前面、其余跟在后面', JSON.stringify(s2.cats) === JSON.stringify(s2.order), JSON.stringify(s2.cats));
    ok('四列目录，17 枚全在目录内', s2.cols === 4 && s2.allInView === true, JSON.stringify({cols:s2.cols,colsText:s2.colsText,dirW:s2.dirW}));
    ok('常驻行仍是最近 9 类', s2.rowChips === 9, 'row=' + s2.rowChips);
    ok('商品格让位（换页，不是被顶下去）', s2.gridHidden === true && s2.hdHidden === true,
       'gridHidden=' + s2.gridHidden);
    /* 反向对照：撤掉换页标记，商品格必须回来。 */
    const s2fake = await ev(`(function(){var p=document.querySelector('#giftPanel');
      p.classList.remove('gf-dir-open');
      var hidden=getComputedStyle(p.querySelector('.gift-grid')).display==='none';
      p.classList.add('gf-dir-open');
      return {hidden:hidden};})()`);
    ok('反向对照：撤掉换页标记商品格就回来', s2fake.hidden === false, JSON.stringify(s2fake));
    ok('没有宠物/母婴类（用户明令）',
      s2.cats.every(c => !/宠物|母婴|婴儿|宝宝|尿布|奶瓶|奶嘴|孕妇|辅食/.test(c)), s2.cats.join('/'));
    await shot('_gift_cats_more.png');
    /* 保持展开态：[3] 要从「更多」里选「运动」（折叠态只有最近 9 类，没有它）。 */

    console.log('\n[3] 从「更多」选一类：自动收起 + 提到首位 + 格子数对');
    await ev(`document.querySelector('#giftPanel [data-gfcat="运动"]').click()`);
    await sleep(180);
    const s3 = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), b=p.querySelector('.gift-cats');
      var cs=Array.prototype.slice.call(b.querySelectorAll('[data-gfcat]'));
      var more=b.querySelector('[data-act="gf-more"]');
      var on=b.querySelector('button.on');
      var br=b.getBoundingClientRect(), or=on.getBoundingClientRect();
      return {n:cs.length, first:cs[0]?cs[0].dataset.gfcat:'', on:on.dataset.gfcat,
        more:more?more.textContent.trim():'', recent:XZ.giftRecentCats().slice(),
        grid:p.querySelectorAll('.gift-item').length,
        total:XZ.GIFTS.filter(function(g){return g.cat==='运动';}).length,
        scrollLeft:Math.round(b.scrollLeft),
        inView:or.left>=br.left-1 && or.right<=br.right+1};
    })()`);
    ok('选完自动收回折叠', s3.n === 9 && s3.more === '更多 8', s3.n + '/' + s3.more);
    ok('运动被提到首位并选中', s3.first === '运动' && s3.on === '运动' && s3.recent[0] === '运动', JSON.stringify(s3.recent));
    ok('格子数＝运动类件数', s3.grid === s3.total && s3.grid > 0, s3.grid + '/' + s3.total);
    ok('选中项在视野内', s3.inView === true, 'scrollLeft=' + s3.scrollLeft);
    await shot('_gift_cats_recent.png');

    console.log('\n[3b] 刷新后仍落在最近类（存档白名单生效）');
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(220);
    const s3b = await ev(`(function(){
      var b=document.querySelector('#giftPanel .gift-cats');
      var on=b.querySelector('button.on');
      return {on:on?on.dataset.gfcat:'', recent:XZ.giftRecentCats().slice(), hidden:document.querySelector('#giftPanel').hidden};
    })()`);
    ok('刷新后默认类＝运动', s3b.on === '运动', JSON.stringify(s3b));
    ok('刷新后常用顺序还在', s3b.recent[0] === '运动', JSON.stringify(s3b.recent));

    console.log('\n[4] 搜续补商品');
    await ev(`(function(){var q=document.querySelector('#gfQ');q.focus();q.value='折叠购物车';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(180);
    const s4 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      focus:document.activeElement&&document.activeElement.id,
      activeTag:document.activeElement&&document.activeElement.tagName, activeClass:document.activeElement&&document.activeElement.className,
      panelHidden:p.hidden,
      names:Array.prototype.map.call(p.querySelectorAll('.gift-item .gi-name'),function(x){return x.textContent;}),
      cats:Array.prototype.map.call(p.querySelectorAll('.gift-item .gi-cat'),function(x){return x.textContent;})
    };})()`);
    ok('搜到续补的折叠购物车', s4.names.indexOf('折叠购物车') >= 0, JSON.stringify(s4.names));
    ok('标出续补商品所属类', s4.cats.indexOf('日常') >= 0, JSON.stringify(s4.cats));
    ok('搜索框仍拿着焦点', s4.focus === 'gfQ', JSON.stringify({focus:s4.focus,activeTag:s4.activeTag,activeClass:s4.activeClass,panelHidden:s4.panelHidden}));

    console.log('\n[5] 续补商品进详情');
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(180);
    const s5 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      detail:!!p.querySelector('.gd-view'),
      name:p.querySelector('.gd-name')?p.querySelector('.gd-name').textContent:'',
      price:p.querySelector('.gd-price')?p.querySelector('.gd-price').textContent:'',
      back:p.querySelector('[data-act="gf-back"]')?p.querySelector('[data-act="gf-back"]').textContent.trim():'',
      wish:!!p.querySelector('#gfWish'), send:!!p.querySelector('[data-act="gf-send"]')
    };})()`);
    ok('原地换页进详情', s5.detail === true);
    ok('详情返回写「‹ 回商场」', s5.back === '‹ 回商场', s5.back);
    ok('详情是续补商品', s5.name === '折叠购物车', s5.name);
    ok('价格与留言、送出行都在', s5.price.length > 0 && s5.wish && s5.send, JSON.stringify(s5));
    ok('无运行时异常', errors.length === 0, errors.slice(0, 2).join(' | '));

    console.log('\n[6] 全屏查看＝独立 #/shop 页面，不是覆盖层');
    await ev(`document.querySelector('#giftPanel [data-act="gf-page"]').click()`);
    await sleep(700);
    const f1 = await ev(`(function(){
      var p=document.querySelector('#giftPanel'), page=document.querySelector('.shop-page');
      return {hash:location.hash, page:!!page, chat:!!document.querySelector('.cx'),
        detail:!!(p&&p.querySelector('.gd-view')), name:p&&p.querySelector('.gd-name')?p.querySelector('.gd-name').textContent:'',
        title:page&&page.querySelector('.tb-title')?page.querySelector('.tb-title').textContent:'',
        context:page&&page.querySelector('.shop-context')?page.querySelector('.shop-context').textContent:'',
        panelClass:p?p.className:'', overlay:!!document.querySelector('.gf-fullscreen')};
    })()`);
    ok('全屏查看跳到独立商城路由', f1.hash === '#/shop' && f1.page && !f1.chat, JSON.stringify(f1));
    ok('独立页有专用顶栏与收件人信息', f1.title === '商场' && f1.context.indexOf('联系人') >= 0, JSON.stringify(f1));
    ok('独立页保留刚打开的详情', f1.detail && f1.name === '折叠购物车', f1.name);
    ok('不再是聊天面板覆盖层', f1.panelClass.indexOf('shop-panel') >= 0 && !f1.overlay, f1.panelClass);
    await shot('_gift_shop_detail.png');
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(220);
    const f2 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      page:!!document.querySelector('.shop-page'), list:!!p.querySelector('.gift-grid'), selected:p.querySelectorAll('.gift-item.sel').length
    };})()`);
    ok('独立页内返回清单仍在同一页', f2.page && f2.list, JSON.stringify(f2));
    ok('独立页内返回保留选中件', f2.selected === 1, 'selected=' + f2.selected);
    await ev(`document.querySelector('.shop-page [data-go]').click()`);
    await sleep(650);
    const f3 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      hash:location.hash, chat:!!document.querySelector('.cx'), shop:!!document.querySelector('.shop-page'),
      panelHidden:!p||p.hidden
    };})()`);
    ok('顶栏返回落回聊天且不残留商城页', f3.chat && !f3.shop && f3.panelHidden, JSON.stringify(f3));

    console.log('\n[7] 独立页完成赠送与我的商品');
    await ev(`XZ.go('shop')`);
    await sleep(700);
    const fs0 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {page:!!document.querySelector('.shop-page'),list:!!p.querySelector('.gift-grid'),hidden:p.hidden,display:getComputedStyle(p).display};})()`);
    ok('站内进入独立页直接显示清单', fs0.page && fs0.list, JSON.stringify(fs0));
    const shopList = await ev(`(function(){var p=document.querySelector('#giftPanel'),grid=p.querySelector('.gift-grid'),f=p.querySelector('.shop-filters'),card=p.querySelector('.shop-item');return {
      cols:getComputedStyle(grid).gridTemplateColumns.split(' ').length,sticky:f?getComputedStyle(f).position:'',
      note:!!(card&&card.querySelector('.gi-note')),emoji:card?getComputedStyle(card.querySelector('.gi-emoji')).fontSize:'',
      clear:!!p.querySelector('[data-act="gf-clear"]')
    };})()`);
    ok('独立页商品格是两列大卡', shopList.cols === 2 && shopList.note && parseFloat(shopList.emoji) >= 40, JSON.stringify(shopList));
    ok('搜索与分类吸顶', shopList.sticky === 'sticky', 'position=' + shopList.sticky);
    ok('搜索框有清空按钮', shopList.clear, 'clear=' + shopList.clear);
    await shot('_gift_shop_list.png');
    const loading = await ev(`(function(){var q=document.querySelector('#gfQ');q.value='绝对不存在的商品';q.dispatchEvent(new Event('input',{bubbles:true}));var g=document.querySelector('#giftPanel .gift-grid');return {loading:g.classList.contains('is-loading'),clear:!document.querySelector('[data-act="gf-clear"]').hidden};})()`);
    ok('搜索去抖期显示加载反馈', loading.loading, JSON.stringify(loading));
    ok('有搜索词时清空按钮出现', loading.clear, 'clear=' + loading.clear);
    await sleep(220);
    const empty = await ev(`(function(){var p=document.querySelector('#giftPanel');return {empty:!!p.querySelector('.shop-empty'),reset:!!p.querySelector('[data-act="gf-reset"]')};})()`);
    ok('无结果使用独立空态', empty.empty && empty.reset, JSON.stringify(empty));
    await ev(`document.querySelector('#giftPanel [data-act="gf-reset"]').click()`);
    await sleep(180);
    const reset = await ev(`(function(){var p=document.querySelector('#giftPanel'),q=p.querySelector('#gfQ');return {q:q.value,n:p.querySelectorAll('.gift-item').length,clear:!p.querySelector('[data-act="gf-clear"]').hidden};})()`);
    ok('空态清空后恢复商品格', reset.q === '' && reset.n > 0 && !reset.clear, JSON.stringify(reset));
    await ev(`document.querySelector('#giftPanel .gift-item').click()`);
    await sleep(180);
    const shopDetail = await ev(`(function(){var p=document.querySelector('#giftPanel');return {hero:!!p.querySelector('.shop-detail-hero'),main:!!p.querySelector('.shop-detail-main'),foot:!!p.querySelector('.shop-detail-foot'),meta:!!p.querySelector('.shop-foot-meta')};})()`);
    ok('独立详情有专用大图区与购买条', shopDetail.hero && shopDetail.main && shopDetail.foot && shopDetail.meta, JSON.stringify(shopDetail));
    await ev(`document.querySelector('#giftPanel #gfWish').value='独立商城挑的礼物'`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-send"]').click()`);
    await sleep(650);
    const fs1 = await ev(`(function(){var ms=XZ.chat().msgs,m=ms[ms.length-1];return {
      gift:!!(m&&m.gift), wish:m&&m.gift&&m.gift.wish, hash:location.hash,
      chat:!!document.querySelector('.cx'), shop:!!document.querySelector('.shop-page')
    };})()`);
    ok('独立页送出的卡与留言落账', fs1.gift && fs1.wish === '独立商城挑的礼物', JSON.stringify(fs1));
    ok('赠送后自动回聊天', fs1.chat && !fs1.shop && fs1.hash !== '#/shop', JSON.stringify(fs1));
    await ev(`XZ.go('shop')`);
    await sleep(700);
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(220);
    const fs2 = await ev(`(function(){var p=document.querySelector('#giftPanel'),v=p.querySelector('.gm-view'),b=p.querySelector('.rp-body');
      function r(x){if(!x)return null;var q=x.getBoundingClientRect();return {t:Math.round(q.top),b:Math.round(q.bottom),w:Math.round(q.width),h:Math.round(q.height),display:getComputedStyle(x).display,text:x.textContent.trim().slice(0,40)};}
      return {page:!!document.querySelector('.shop-page'), mine:!!v, overlay:!!document.querySelector('.ov'), hidden:p.hidden, panel:r(p),body:r(b),view:r(v)};})()`);
    ok('我的商品也在独立页内打开', fs2.page && fs2.mine && !fs2.overlay && !fs2.hidden && fs2.panel.h > 0, JSON.stringify(fs2));
    await shot('_gift_shop_mine.png');

    console.log('\n[8] 表单草稿随全屏查看带进独立页');
    await ev(`document.querySelector('.shop-page [data-go]').click()`);
    await sleep(650);
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(180);
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(180);
    await ev(`document.querySelector('#giftPanel [data-act="gm-add"]').click()`);
    await sleep(180);
    await ev(`(function(){var p=document.querySelector('#giftPanel');p.querySelector('#gmName').value='还没保存的商品';p.querySelector('#gmFen').value='12.50';p.querySelector('#gmWish').value='这句草稿也要带过去';return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-page"]').click()`);
    await sleep(700);
    const fd = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      page:!!document.querySelector('.shop-page'), form:!!p.querySelector('.gm-form'),
      name:p.querySelector('#gmName')?p.querySelector('#gmName').value:'',
      fen:p.querySelector('#gmFen')?p.querySelector('#gmFen').value:'',
      wish:p.querySelector('#gmWish')?p.querySelector('#gmWish').value:''
    };})()`);
    ok('全屏查看保留添加表单页', fd.page && fd.form, JSON.stringify(fd));
    ok('未保存的名字、价格和留言都带过去', fd.name === '还没保存的商品' && fd.fen === '12.50' && fd.wish === '这句草稿也要带过去', JSON.stringify(fd));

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
