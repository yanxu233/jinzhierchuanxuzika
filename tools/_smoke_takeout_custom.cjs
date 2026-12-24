/* 外卖扩充与「我的外卖商品」回归：node tools/_smoke_takeout_custom.cjs */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(process.env.XZ_ROOT || path.join(__dirname, '..'));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-custom-' + Date.now());
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
function serve() {
  return new Promise(res => {
    const s = http.createServer((req, rep) => {
      let rel = decodeURIComponent((req.url || '/').split('?')[0]);
      if (rel === '/' || rel === '/index.html') rel = '/index.html';
      const file = path.join(ROOT, rel.replace(/^\/+/, ''));
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { rep.writeHead(404); rep.end('not found'); return; }
      rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(rep);
    });
    s.listen(0, '127.0.0.1', () => res({ server: s, port: s.address().port }));
  });
}
(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const web = await serve(), BASE = 'http://127.0.0.1:' + web.port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); } return false; };
    const shot = async name => {
      if (!process.env.SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      if (r.result && r.result.data) fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });
    let navSeq = 0;
    const nav = async () => {
      const tok = String(Date.now()) + '-' + (++navSeq);
      await send('Page.navigate', { url: BASE + '?_tc=' + tok + '#/chuanxun' });
      if (!await until(`location.search.indexOf(${JSON.stringify(tok)})>=0&&typeof XZ==='object'&&!!document.querySelector('#chatList')`, 12000)) throw new Error('页面没挂起来');
      await ev(`try{XZ.splash.hide()}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();var c=document.querySelector('.confirm');if(c){var x=c.querySelector('[data-r="off"]');if(x)x.click()}`);
      await sleep(250);
    };
    const openTakeout = async () => {
      await ev(`var p=document.querySelector('#takeoutPanel');if(!p||p.hidden)document.querySelector('[data-act="takeout"]').click()`);
      await until(`!!document.querySelector('#takeoutPanel')&&!document.querySelector('#takeoutPanel').hidden`);
    };
    await nav();
    await ev('localStorage.clear()');
    await nav();

    console.log('\n[1] 二百六十道菜与自定义入口');
    const base = await ev(`({shops:XZ.TAKEOUT_SHOPS.length,total:XZ.TAKEOUT_SHOPS.reduce(function(n,s){return n+s.items.length},0),mine:XZ.myTakeoutGoods().length,all:XZ.takeoutShops().length})`);
    ok('二十六家店二百六十道菜，老菜单未改', base.shops === 26 && base.total === 260 && base.mine === 0 && base.all === 26, JSON.stringify(base));
    await openTakeout();
    ok('外卖抬头有我的菜入口', await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-mine"]')`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-mine"]').click()`);
    await sleep(150);
    ok('我的商品空态与添加按钮', await ev(`!!document.querySelector('#takeoutPanel .gm-empty')&&!!document.querySelector('#takeoutPanel [data-act="wm-addgood"]')`));
    ok('我的商品页也能全屏', await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-full"]')`));

    console.log('\n[2] 上传图片并添加菜品');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-addgood"]').click()`);
    await sleep(150);
    await ev(`var p=document.querySelector('#takeoutPanel');p.querySelector('#wmGoodName').value='上传测试饭';p.querySelector('#wmGoodEmoji').value='🍱';p.querySelector('#wmGoodFen').value='23.45';p.querySelector('#wmGoodCat').value='正餐';p.querySelector('#wmGoodNote').value='图片测试';`);
    const pngPath = path.join(PROFILE, 'meal.png');
    fs.writeFileSync(pngPath, Buffer.from(PNG.split(',')[1], 'base64'));
    const doc = await send('DOM.getDocument', { depth: 1 });
    const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#wmImgFile' });
    await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [pngPath] });
    if (!await until(`!!document.querySelector('#takeoutPanel #wmImgRow img')`)) throw new Error('图片预览没出现');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-savegood"]').click()`);
    if (!await until(`XZ.myTakeoutGoods().length===1`)) throw new Error('菜品没保存');
    const added = await ev(`(function(){var g=XZ.myTakeoutGoods()[0];return {id:g.id,name:g.name,fen:g.fen,cat:g.cat,note:g.note,ref:g.imgRef,bytes:!!g.imgRef};})()`);
    ok('名字、元转分、分类、说明与图片钥匙落账', added.name === '上传测试饭' && added.fen === 2345 && added.cat === '正餐' && added.note === '图片测试' && added.bytes, JSON.stringify(added));
    const bytes = await ev(`XZ.shopImgGet(${JSON.stringify(added.ref)}).then(function(s){return s.indexOf('data:image/')===0})`);
    ok('图片字节真的在 IndexedDB', bytes === true);

    console.log('\n[3] 虚拟店、分类、搜索、购物车与下单');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-back"]').click()`);
    await sleep(150);
    ok('我的外卖店出现在店列表', await ev(`!!document.querySelector('#takeoutPanel [data-wmshop="wms_custom"]')`));
    await ev(`document.querySelector('#takeoutPanel [data-wmshop="wms_custom"]').click()`);
    await sleep(200);
    ok('菜单显示上传的菜与真图', await ev(`(function(){var p=document.querySelector('#takeoutPanel');return p.querySelectorAll('.wm-menu .wm-item').length===1&&!!p.querySelector('.wm-menu img[data-media]')})()`));
    await shot('_takeout_custom_menu.png');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-full"]').click()`);
    await sleep(420);
    const wmp = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {hash:location.hash,page:!!document.querySelector('.takeout-page'),cx:!!document.querySelector('.cx'),panel:!!p&&!p.hidden,cls:p?p.className:'',view:XZ.view};})()`);
    ok('全屏＝独立 #/takeout 页（不再盖聊天顶栏）', wmp.hash === '#/takeout' && wmp.page && !wmp.cx && wmp.panel && wmp.cls.indexOf('wm-page') >= 0, JSON.stringify(wmp));
    await shot('_takeout_fullscreen.png');
    await ev(`XZ.back('home')`);
    await sleep(420);
    /* 回聊天是重新挂载，面板默认收起；继续下面的分类测试前先把它叫出来。 */
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    await sleep(260);
    await ev(`document.querySelector('#takeoutPanel [data-wmcat="甜点"]').click()`);
    await sleep(120);
    ok('不匹配分类不显示我的外卖店', await ev(`!document.querySelector('#takeoutPanel [data-wmshop="wms_custom"]')`));
    await ev(`document.querySelector('#takeoutPanel [data-wmcat="正餐"]').click()`);
    await sleep(120);
    ok('匹配分类显示我的外卖店', await ev(`!!document.querySelector('#takeoutPanel [data-wmshop="wms_custom"]')`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(120);
    await ev(`var q=document.querySelector('#takeoutPanel #wmQ');q.value='上传测试';q.dispatchEvent(new Event('input',{bubbles:true}))`);
    await sleep(250);
    ok('跨店搜索找得到自添菜', await ev(`!!document.querySelector('#takeoutPanel [data-wmshopid="wms_custom"]')`));
    await ev(`document.querySelector('#takeoutPanel [data-wmshopid="wms_custom"]').click()`);
    await sleep(180);
    ok('搜索结果直接加入我的外卖购物车', await ev(`(function(){var c=JSON.parse(localStorage.getItem('xuzika-waimai-cart')||'{}');return !!c.wms_custom})()`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-place"]').click()`);
    await sleep(250);
    const order = await ev(`(function(){var o=XZ.takeoutOf(XZ.contactId())[0];var m=XZ.chat().msgs.slice().reverse().find(function(x){return x.kind==='takeout'});return {shop:o.shopId,ref:o.items[0].imgRef,msgRef:m.takeout.items[0].imgRef,fen:o.fen,img:!!document.querySelector('.msg.takeout .wm-card-art img[data-media]')};})()`);
    ok('订单、聊天小票与金额带走图片快照', order.shop === 'wms_custom' && order.ref === added.ref && order.msgRef === added.ref && order.fen === 2345, JSON.stringify(order));
    ok('小票显示自添菜品图片', order.img === true);
    await shot('_takeout_custom_ticket.png');

    console.log('\n[4] 刷新、编辑、删除与历史保护');
    await nav();
    ok('刷新后自定义菜品仍在', await ev(`XZ.myTakeoutGoods().length===1&&XZ.myTakeoutGoods()[0].name==='上传测试饭'`));
    await openTakeout();
    await ev(`document.querySelector('#takeoutPanel [data-wmcat="正餐"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-wmshop="wms_custom"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-mine"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-wmedit]').click()`);
    await sleep(120);
    await ev(`var p=document.querySelector('#takeoutPanel');p.querySelector('#wmGoodName').value='改过的上传饭';p.querySelector('#wmGoodFen').value='25';p.querySelector('#wmGoodCat').value='甜点';`);
    const editDoc = await send('DOM.getDocument', { depth: 1 });
    const editNode = await send('DOM.querySelector', { nodeId: editDoc.result.root.nodeId, selector: '#wmImgFile' });
    await send('DOM.setFileInputFiles', { nodeId: editNode.result.nodeId, files: [pngPath] });
    if (!await until(`!!document.querySelector('#takeoutPanel #wmImgRow img')`)) throw new Error('换图预览没出现');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-savegood"]').click()`);
    if (!await until(`XZ.myTakeoutGoods()[0].name==='改过的上传饭'&&XZ.myTakeoutGoods()[0].fen===2500`)) throw new Error('编辑没保存');
    const editedRef = await ev(`XZ.myTakeoutGoods()[0].imgRef`);
    ok('编辑名字、价格与图片立即生效', editedRef !== added.ref, editedRef);
    ok('换图不覆盖历史小票引用的旧图', await ev(`XZ.shopImgGet(${JSON.stringify(added.ref)}).then(function(s){return s.indexOf('data:image/')===0})`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-back"]').click()`);
    await sleep(150);
    ok('改分类后不再卡在空菜单，自动回到当前分类的店', await ev(`document.querySelector('#takeoutPanel .wm-shop-hd b').textContent!=='我的外卖'&&document.querySelectorAll('#takeoutPanel .wm-menu .wm-item').length>0`));
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-mine"]').click()`);
    await sleep(120);
    await ev(`document.querySelector('#takeoutPanel [data-wmdel]').click()`);
    await sleep(120);
    await ev(`var c=document.querySelector('.confirm');if(c){var b=c.querySelector('[data-r="1"]');if(b)b.click()}`);
    if (!await until(`XZ.myTakeoutGoods().length===0`)) throw new Error('删除没生效');
    ok('删除后虚拟店撤架', await ev(`XZ.takeoutShops().length===26&&!XZ.takeoutShop('wms_custom')`));
    ok('历史订单仍保留图片字节', await ev(`XZ.shopImgGet(${JSON.stringify(added.ref)}).then(function(s){return s.indexOf('data:image/')===0})`));
    ok('没有被历史引用的新图会回收', await ev(`XZ.shopImgGet(${JSON.stringify(editedRef)}).then(function(s){return !s})`));
    ok('无运行时异常', errors.length === 0, errors.join(' | '));
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
    process.exitCode = fail ? 1 : 0;
  } finally {
    if (ws) ws.close();
    try { chrome.kill(); } catch (e) {}
    web.server.close();
  }
})().catch(e => { console.error(e.stack || e); process.exitCode = 1; });
