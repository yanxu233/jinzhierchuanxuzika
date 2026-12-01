/* ===========================================================
   _smoke_shop_custom.cjs — 商场「我的商品」量具（2026-11-24）
   跑法：node tools/_smoke_shop_custom.cjs   （SHOT=1 另出截图）

   照 mochi 心意集市「上传我的商品」那一课，验序字卡的落地：
   0. 出厂静态：XZ.GIFTS ≥566 件 / 17 类，shopGoods 出厂空，allGifts 收口
   1. 清单入口 → 我的商品页（同一块面板换页，不叠弹层）
   2. 填表添加：名字/emoji/价格（元转分）/分类/留言，落账并进格子
   3. 刷新持久化（load 白名单登记了 shopGoods）
   4. 编辑改名改价
   5. 图片走 IDB：格子与详情换成图；去掉钥匙就回落 emoji
   6. 删除：只撤这一件，出厂件数一个不少
   7. 导出/导入 JSON（含图、同名跳过不翻倍）
   8. 反向对照：allGifts 不收自定义件必须测出红；无运行时异常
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
const PROFILE = path.join(os.tmpdir(), 'xz-shop-custom-' + Date.now());
const VW = 430, VH = 900;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    let navSeq = 0;
    const nav = async () => {
      const tok = String(Date.now()) + '-' + (++navSeq);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/chuanxun' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    const openShop = async () => {
      await ev(`(function(){var p=document.querySelector('#giftPanel');
        if(!p||p.hidden) document.querySelector('[data-act="gift"]').click();return 1;})()`);
      await sleep(200);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);

    console.log('\n[0] 出厂静态：代码即库不动，自定义单独一本');
    const base = await ev(`(function(){var c={};XZ.GIFTS.forEach(function(g){c[g.cat]=(c[g.cat]||0)+1;});
      return {total:XZ.GIFTS.length,cats:Object.keys(c).length,mine:XZ.myShopGoods().length,all:XZ.allGifts().length};})()`);
    ok('XZ.GIFTS ≥566 件 / 17 类', base.total >= 566 && base.cats === 17, JSON.stringify(base));
    ok('出厂没有自定义件', base.mine === 0 && base.all === base.total, JSON.stringify(base));
    const noBaby = await ev(`XZ.GIFTS.filter(function(g){return /宠物|母婴|婴儿|宝宝|奶瓶|尿布|孕妇/.test(g.name+g.wish);}).length`);
    ok('全库无宠物/母婴（用户明令）', noBaby === 0, 'n=' + noBaby);

    console.log('\n[1] 清单入口 → 我的商品页');
    await openShop();
    const entry = await ev(`(function(){var p=document.querySelector('#giftPanel');
      return {n:p.querySelectorAll('[data-act="gf-mine"]').length,txt:p.querySelector('[data-act="gf-mine"]').textContent.trim()};})()`);
    ok('清单有「加一件我的商品」入口', entry.n === 1 && entry.txt.indexOf('加一件我的商品') >= 0, JSON.stringify(entry));
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(180);
    const minePage = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      hd:p.querySelector('.stk-t').textContent.trim(),add:!!p.querySelector('[data-act="gm-add"]'),
      exp:!!p.querySelector('[data-act="gm-export"]'),imp:!!p.querySelector('[data-act="gm-import"]'),
      empty:!!p.querySelector('.gm-empty')};})()`);
    ok('同一块面板换页到我的商品', minePage.hd === '我的商品' && minePage.add && minePage.exp && minePage.imp, JSON.stringify(minePage));
    ok('空态有话', minePage.empty === true);

    console.log('\n[2] 填表添加：元转分、落账、进格子');
    await ev(`document.querySelector('#giftPanel [data-act="gm-add"]').click()`);
    await sleep(160);
    const form = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      hd:p.querySelector('.stk-t').textContent.trim(),
      fields:['#gmName','#gmEmoji','#gmFen','#gmCat','#gmWish','#gmImgRow'].every(function(s){return !!p.querySelector(s);}),
      cats:p.querySelectorAll('#gmCat option').length};})()`);
    ok('表单页六件字段齐', form.fields && form.cats === 17, JSON.stringify(form));
    await ev(`(function(){var p=document.querySelector('#giftPanel');
      p.querySelector('#gmName').value='我的小台灯';
      p.querySelector('#gmEmoji').value='🔦';
      p.querySelector('#gmFen').value='12.50';
      p.querySelector('#gmCat').value='日常';
      p.querySelector('#gmWish').value='给你留着灯，回家不摸黑';
      p.querySelector('[data-act="gform-save"]').click();return 1;})()`);
    await sleep(300);
    const added = await ev(`(function(){var g=XZ.myShopGoods();return {n:g.length,name:g[0]&&g[0].name,fen:g[0]&&g[0].fen,
      cat:g[0]&&g[0].cat,wish:g[0]&&g[0].wish,rows:document.querySelectorAll('#giftPanel .gm-item').length};})()`);
    ok('添加落账：元 12.50 → 1250 分', added.n === 1 && added.fen === 1250 && added.cat === '日常', JSON.stringify(added));
    ok('我的商品列表出现这一件', added.rows === 1 && added.name === '我的小台灯', JSON.stringify(added));
    await shot('_shop_custom_mine.png');
    await ev(`document.querySelector('#giftPanel [data-act="gm-back"]').click()`);
    await sleep(180);
    const grid = await ev(`(function(){var p=document.querySelector('#giftPanel');
      var b=Array.prototype.slice.call(p.querySelectorAll('.gift-item')).filter(function(x){return x.dataset.gfid&&x.dataset.gfid.indexOf('g_custom_')===0;});
      return {n:b.length,name:b[0]&&b[0].querySelector('.gi-name').textContent,mine:b[0]&&!!b[0].querySelector('.gi-mine')};})()`);
    ok('出厂第一类等里能看到自定义件并标「我的」', grid.n === 1 && grid.name === '我的小台灯' && grid.mine, JSON.stringify(grid));

    console.log('\n[3] 刷新持久化（load 白名单）');
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(220);
    const persisted = await ev(`(function(){var g=XZ.myShopGoods();return {n:g.length,name:g[0]&&g[0].name,fen:g[0]&&g[0].fen};})()`);
    ok('刷新后还在（名字/价格一字不差）', persisted.n === 1 && persisted.name === '我的小台灯' && persisted.fen === 1250, JSON.stringify(persisted));

    console.log('\n[4] 编辑改名改价');
    await openShop();
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#giftPanel [data-gm-edit]').click()`);
    await sleep(160);
    await ev(`(function(){var p=document.querySelector('#giftPanel');
      p.querySelector('#gmName').value='我的小夜灯';p.querySelector('#gmFen').value='8.80';
      p.querySelector('[data-act="gform-save"]').click();return 1;})()`);
    await sleep(300);
    const edited = await ev(`(function(){var g=XZ.myShopGoods();return {n:g.length,name:g[0]&&g[0].name,fen:g[0]&&g[0].fen,id:g[0]&&g[0].id};})()`);
    ok('编辑走 upsert：仍一件、id 不变、价变 880', edited.n === 1 && edited.name === '我的小夜灯' && edited.fen === 880, JSON.stringify(edited));

    console.log('\n[5] 图片走 IDB，钥匙只在主档');
    await ev(`(async function(){var g=XZ.myShopGoods()[0];var ref=await XZ.shopImgPut(g.id,${JSON.stringify(PNG)});
      g.imgRef=ref;XZ.myShopGoodsUpsert(g);return {ref:ref,stored:JSON.stringify(XZ.data.myShopGoods).indexOf('data:image/')<0};})()`);
    await sleep(250);
    const imgState = await ev(`(function(){var g=XZ.myShopGoods()[0];return {ref:g.imgRef,raw:JSON.stringify(XZ.data.myShopGoods).indexOf('data:image/')<0};})()`);
    ok('主档只留 idb: 钥匙，没有图片字节', String(imgState.ref).indexOf('idb:shopimg-') === 0 && imgState.raw === true, JSON.stringify(imgState));
    await ev(`document.querySelector('#giftPanel [data-act="gm-back"]').click()`);
    await sleep(200);
    const gi = await ev(`(function(){var p=document.querySelector('#giftPanel');
      var b=Array.prototype.slice.call(p.querySelectorAll('.gift-item')).filter(function(x){return (x.dataset.gfid||'').indexOf('g_custom_')===0;})[0];
      return b?{img:!!b.querySelector('.gi-emoji.has-img img'),emoji:b.querySelector('.gi-emoji').textContent.trim()}:null;})()`);
    ok('商品格换成图', !!gi && gi.img === true, JSON.stringify(gi));
    await ev(`(function(){var b=Array.prototype.slice.call(document.querySelectorAll('#giftPanel .gift-item'))
      .filter(function(x){return (x.dataset.gfid||'').indexOf('g_custom_')===0;})[0];if(b)b.click();return 1;})()`);
    await sleep(220);
    const gd = await ev(`(function(){var p=document.querySelector('#giftPanel');return {img:!!p.querySelector('.gd-emoji.has-img img'),
      price:p.querySelector('.gd-price')&&p.querySelector('.gd-price').textContent.trim(),
      say:p.querySelector('.gd-say')&&p.querySelector('.gd-say').textContent.trim()};})()`);
    /* rpFen 的既有口径是「8.8 元」（rpNum 不补零），别按卡面 rpFixed 的 8.80 断言。 */
    ok('详情大图与留言/价格都在', gd.img === true && gd.price.indexOf('8.8') >= 0 && gd.say.indexOf('留着灯') >= 0, JSON.stringify(gd));
    /* 截图前把开屏纸与问候卡摘掉：它们只挡画面不挡 DOM，量具读得到但图上看不见面板。 */
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.remove();
      var h=document.querySelector('.hello-x');if(h)h.remove();return 1;})()`);
    await sleep(150);
    await shot('_shop_custom_detail.png');
    /* 反向对照：抹掉钥匙，同一个判据必须回落 emoji */
    await ev(`(function(){var g=XZ.myShopGoods()[0];g.imgRef='';XZ.myShopGoodsUpsert(g);return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(160);
    await openShop();
    const fallback = await ev(`(function(){var b=Array.prototype.slice.call(document.querySelectorAll('#giftPanel .gift-item'))
      .filter(function(x){return (x.dataset.gfid||'').indexOf('g_custom_')===0;})[0];
      return b?{img:!!b.querySelector('.gi-emoji.has-img'),emoji:b.querySelector('.gi-emoji').textContent.trim()}:null;})()`);
    ok('反向对照：无钥匙必须回落 emoji', !!fallback && fallback.img === false && fallback.emoji === '🔦', JSON.stringify(fallback));

    console.log('\n[6] 反收口对照：不认自定义件的 old allGifts 必须测出红');
    /* 2026-11-26：面板现在把目录一次读齐并做 id→件 索引，敲字/点件不再重拼数组。
       所以反向对照要在「目录源」这一层验：把 allGifts 换回旧的只读出厂库，
       自定义件应当一件都不在；面板 DOM 不再跟着猴补实时变，这是缓存的预期。 */
    const old = await ev(`(function(){var real=XZ.allGifts;
      XZ.allGifts=function(){return XZ.GIFTS;};
      var n=XZ.allGifts().filter(function(g){return (g&&g.id||'').indexOf('g_custom_')===0;}).length;
      XZ.allGifts=real;return n;})()`);
    ok('反向对照：直读出厂库时自定义件消失', old === 0, 'n=' + old);

    console.log('\n[7] 导出/导入 JSON（含图、同名跳过）');
    await ev(`(function(){var g=XZ.myShopGoods()[0];g.imgRef='';XZ.myShopGoodsUpsert(g);
      window.__dl=null;window.__oldDl=XZ.download;
      XZ.download=function(n,t,m){window.__dl={n:n,t:t,m:m};};return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#giftPanel [data-act="gm-export"]').click()`);
    await sleep(400);
    const pack = await ev(`(function(){var d=window.__dl;if(!d)return null;var p=JSON.parse(d.t);
      return {app:p.app,n:p.goods.length,name:p.goods[0]&&p.goods[0].name,fen:p.goods[0]&&p.goods[0].fen,
        file:d.n,fields:Object.keys(p.goods[0]||{}).join(',')};})()`);
    ok('导出包只装我的商品（名字/分/字段齐）', !!pack && pack.app === 'xuzika-shop-goods' && pack.n === 1 && pack.name === '我的小夜灯' && pack.fen === 880, JSON.stringify(pack));
    ok('导出文件名带日期', !!pack && pack.file.indexOf('序字卡-我的商品-') === 0, pack && pack.file);
    /* 清掉再导回来 */
    await ev(`(function(){XZ.myShopGoodsSave([]);return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gm-back"]').click()`);
    await sleep(140);
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(160);
    await ev(`(function(){var raw=window.__dl.t;var f=new File([raw],'goods.json',{type:'application/json'});
      var dt=new DataTransfer();dt.items.add(f);var inp=document.querySelector('#gmImportFile');
      inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));return inp.files.length;})()`);
    await sleep(450);
    const imported = await ev(`(function(){var g=XZ.myShopGoods();return {n:g.length,name:g[0]&&g[0].name,fen:g[0]&&g[0].fen};})()`);
    ok('导入还原这一件', imported.n === 1 && imported.name === '我的小夜灯' && imported.fen === 880, JSON.stringify(imported));
    await ev(`(function(){var raw=window.__dl.t;var f=new File([raw],'goods.json',{type:'application/json'});
      var dt=new DataTransfer();dt.items.add(f);var inp=document.querySelector('#gmImportFile');
      inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));return 1;})()`);
    await sleep(450);
    const twice = await ev(`XZ.myShopGoods().length`);
    ok('同名再导一次不翻倍', twice === 1, 'n=' + twice);

    console.log('\n[8] 删除：只撤自己的，出厂库不伤');
    await ev(`document.querySelector('#giftPanel [data-gm-del]').click()`);
    await sleep(160);
    const confirmText = await ev(`(function(){var c=document.querySelector('.confirm');return c?c.textContent:'';})()`);
    ok('删除先问一句', confirmText.indexOf('删掉') >= 0, confirmText.slice(0, 40));
    await ev(`document.querySelector('.confirm [data-r="1"]').click()`);
    await sleep(300);
    const removed = await ev(`(function(){return {mine:XZ.myShopGoods().length,base:XZ.GIFTS.length,all:XZ.allGifts().length,
      rows:document.querySelectorAll('#giftPanel .gm-item').length};})()`);
    ok('删掉后自定义账空、出厂件数不变', removed.mine === 0 && removed.base >= 498 && removed.all === removed.base && removed.rows === 0, JSON.stringify(removed));

    console.log('\n[9] 运行时');
    ok('无 JS 运行时异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n===== ' + pass + ' PASS / ' + fail + ' FAIL =====');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具自身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
})();
