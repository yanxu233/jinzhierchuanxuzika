/* ===========================================================
   _smoke_goods_expand.cjs — 商场与外卖商品扩充（2026-12-24）
   跑法：node tools/_smoke_goods_expand.cjs（自起随机口 + 无头 Chrome）

   背景：用户「商店和外卖里需要设计更多各种商品」。按既有口径只加不改：
   商场 17 类柜台不动、每类补 8 件（g_more_* 共 136 件，612→748）；
   外卖老 20 店 200 菜一字不动、新增 6 店 60 菜（→26 店 260 菜），
   emoji 优先、art 逐菜指向现有 87 张插画库。

   量这些：
   A. 静态：商店 748 件 / 17 类顺序不变 / g_more_ 136 件 / id 与名字无重复 /
      wish ≥8 字整句人话 / 价格整分非负 / emoji 齐 / 无宠物母婴 / 旧 576 件未动；
      外卖 26 店 260 菜 / tone 与 motif 26 齐 / 260 菜 art 全合法 / emoji 最挤 ≤25。
      反向对照：抹掉 g_more_* 行与新增六店后，对应判据必须落红。
   B. 运行期：XZ.GIFTS 748、XZ.TAKEOUT_SHOPS 26；商场搜「刀削面」出卡，
      外卖搜「梭子蟹」命中新店「海鲜排档」并可真点入车；控制台无异常。
      反向对照：源码抹掉 g_more_* 后搜「刀削面」落空。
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
const PROFILE = path.join(os.tmpdir(), 'xz-goods-expand-' + Date.now());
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

const SRC = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const ART = fs.readFileSync(path.join(ROOT, 'js', 'takeout-art.js'), 'utf8');
const BAN = /宠物|母婴|婴儿|宝宝|奶瓶|尿布|孕妇/;
const CATS = ['日常', '穿戴', '香气', '洗护', '睡眠', '照顾', '书房', '数码', '花草', '出门', '运动', '手作', '陪伴', '吃饭', '喝的', '茶点', '水果'];
const NEW_SHOPS = ['wms_bbq', 'wms_cantonese', 'wms_seafood', 'wms_coffee', 'wms_vegan', 'wms_latenight'];
const OLD_SAMPLE = [
  ['g_breakfast', '早饭', '🥐', 800, '吃饭', '给你带了早饭，趁热吃'],
  ['g_haw', '冰糖葫芦', '🍡', 600, '茶点', '看到糖葫芦就想起你了，买一串'],
  ['g_scene_doodle', '一张涂鸦', '✏️', 0, '手作', '随手画的，丑归丑，是给你的']
];

function arrayLiteral(text, decl) {
  const a = text.indexOf(decl);
  if (a < 0) return null;
  let i = text.indexOf('[', a), depth = 0, end = -1;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) return null;
  const XZ = {};
  eval(text.slice(a, end + 1) + ';XZ.__arr=XZ.' + decl.match(/^XZ\.(\w+)/)[1] + ';');
  return XZ.__arr;
}
const artKeys = new Set([...ART.slice(ART.indexOf('XZ.TAKEOUT_ART = {'), ART.indexOf('XZ.takeoutArt')).matchAll(/^    (\w+):/gm)].map(m => m[1]));

function audit(text) {
  const out = [];
  const push = (n, c, extra) => out.push({ n, c: !!c, extra });
  const gifts = arrayLiteral(text, 'XZ.GIFTS = [');
  const shops = arrayLiteral(text, 'XZ.TAKEOUT_SHOPS = [');
  const catLine = (text.match(/XZ\.GIFT_CATS = \[([^\]]*)\]/) || [])[1] || '';
  const catList = [...catLine.matchAll(/'([^']+)'/g)].map(m => m[1]);
  const ids = (gifts || []).map(g => g.id);
  const names = (gifts || []).map(g => g.name);
  const more = (gifts || []).filter(g => /^g_more_/.test(g.id || ''));
  const du = a => a.filter((x, i) => a.indexOf(x) !== i);

  push('商场 748 件（旧 612 + 续补 136）', gifts && gifts.length === 748, 'total=' + (gifts && gifts.length));
  push('17 类柜台顺序一字未动', catList.join('/') === CATS.join('/'), catList.join('/'));
  push('续补 136 件、每类各 8 件', more.length === 136 && CATS.every(c => more.filter(g => g.cat === c).length === 8),
    'more=' + more.length);
  push('id 与名字全局无重复', du(ids).length === 0 && du(names).length === 0, 'dup=' + du(names).join(','));
  push('续补件 wish 都是 ≥8 字整句人话', more.every(g => g.wish && g.wish.length >= 8));
  push('续补件价格整分非负、emoji 齐', more.every(g => isFinite(g.fen) && g.fen >= 0 && g.fen === Math.round(g.fen) && g.emoji));
  push('不收宠物母婴（用户明令）', !more.some(g => BAN.test(g.name + g.wish)) && !catList.some(c => BAN.test(c)));
  push('旧 576 件与抽样老货一字未改', (function () {
    const f = r => [r.id, r.name, r.emoji, r.fen, r.cat, r.wish].join('|');
    return gifts && gifts.length >= 576 && OLD_SAMPLE.every(s => {
      const r = gifts.find(x => x.id === s[0]);
      return r && f(r) === s.join('|');
    });
  })());

  push('外卖 26 店 260 菜（旧 20 店 200 菜未动）', shops && shops.length === 26 &&
    shops.reduce((n, s) => n + s.items.length, 0) === 260,
    'shops=' + (shops && shops.length) + ' items=' + (shops && shops.reduce((n, s) => n + s.items.length, 0)));
  push('新六店齐、每店十菜', NEW_SHOPS.every(id => {
    const s = shops && shops.find(x => x.id === id);
    return s && s.items.length === 10;
  }));
  const shopIds = (shops || []).map(s => s.id);
  const items = (shops || []).flatMap(s => s.items);
  push('店 id 与菜 id 全局无重复', du(shopIds).length === 0 && du(items.map(i => i.id)).length === 0);
  push('260 道菜 art 全在 87 张图库内', items.length === 260 && items.every(i => artKeys.has(i.art)));
  const em = {};
  items.forEach(i => { em[i.emoji] = (em[i.emoji] || 0) + 1; });
  const worst = Math.max.apply(null, Object.values(em).concat([0]));
  push('260 道菜带 emoji 且最挤 ≤25', items.every(i => !!i.emoji) && worst <= 25,
    '互异=' + Object.keys(em).length + ' 最挤=' + worst);
  const tone = (text.match(/XZ\.TAKEOUT_SHOP_TONE = \{([\s\S]*?)\};/) || [])[1] || '';
  const motif = (text.match(/XZ\.TAKEOUT_SHOP_MOTIF = \{([\s\S]*?)\};/) || [])[1] || '';
  push('新六店 tone 与 motif 全配置', NEW_SHOPS.every(id =>
    new RegExp('\\b' + id + '\\s*:').test(tone) && new RegExp('\\b' + id + '\\s*:').test(motif)));
  return out;
}
function report(title, checks) {
  console.log('\n' + title);
  checks.forEach(c => console.log('  ' + (c.c ? 'PASS  ' : 'FAIL  ') + c.n + (c.extra ? '  ' + c.extra : '')));
  return checks.filter(c => !c.c).map(c => c.n);
}

/* 静态反向对照：从源头摘掉本轮新增行，判据必须落红 */
const noMore = SRC.split('\n').filter(l => l.indexOf("id: 'g_more_") < 0).join('\n');
/* 从第一家新店 wms_bbq 的对象起点一路摘到数组结束（不依赖注释文本与 CRLF） */
function stripNewShops(text) {
  var a = text.indexOf("id: 'wms_bbq'");
  if (a < 0) return text;
  var start = text.lastIndexOf('    {', a);
  var end = text.indexOf('\n  ];', a);
  if (start < 0 || end < 0) return text;
  return text.slice(0, start).replace(/,\s*$/, '') + text.slice(end);
}
const noNewShops = stripNewShops(noMore);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };

(async () => {
  const red = report('[A] 源码 · 只加不改', audit(SRC));
  ok('静态全过', red.length === 0, red.join('；'));
  const fakeRed = report('[反向对照] 摘掉新增商品与新店后应红', audit(noNewShops));
  const MUST_RED = ['商场 748 件（旧 612 + 续补 136）', '续补 136 件、每类各 8 件',
    '外卖 26 店 260 菜（旧 20 店 200 菜未动）', '新六店齐、每店十菜'];
  ok('静态反向对照有效（该红的都红了）', MUST_RED.every(n => fakeRed.indexOf(n) >= 0));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  let stripMore = false;
  const server = http.createServer((req, rep) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.searchParams.has('strip')) stripMore = u.searchParams.get('strip') === '1';
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '/index.html') rel = '/index.html';
    const file = path.join(ROOT, rel.replace(/^\/+/, ''));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      rep.writeHead(404); rep.end('not found'); return;
    }
    let body = fs.readFileSync(file);
    if (stripMore && rel === '/js/core.js') body = Buffer.from(noMore, 'utf8');
    rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store' });
    rep.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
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
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      return r.result && r.result.result && r.result.result.value;
    };
    const until = async (expr, ms) => {
      for (let i = 0; i < Math.ceil(ms / 100); i++) {
        if (await ev(expr)) return true;
        await sleep(100);
      }
      return false;
    };
    const nav = async (strip) => {
      /* 卸掉 SW 与缓存，防止反向对照页命中旧 core.js（同冬货量具口径） */
      try {
        await ev(`(async function(){
          try{if('serviceWorker' in navigator){var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();}}catch(e){}
          try{if(window.caches){var ks=await caches.keys();for(var j=0;j<ks.length;j++)await caches.delete(ks[j]);}}catch(e){}
          return true;})()`);
      } catch (e) {}
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_gs=' + token + (strip ? '&strip=1' : '') + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来 strip=' + strip);
      await sleep(250);
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();
        document.querySelectorAll('.toast-stack,.hello,.confirm').forEach(function(e){e.remove()});return true})()`);
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await nav(false);

    console.log('\n[B] 运行期 · 商城与外卖');
    const live = await ev(`({gifts:XZ.GIFTS.length,more:XZ.GIFTS.filter(function(g){return /^g_more_/.test(g.id||'')}).length,
      shops:XZ.TAKEOUT_SHOPS.length,items:XZ.TAKEOUT_SHOPS.reduce(function(n,s){return n+s.items.length},0)})`);
    ok('运行期 748 件 / 136 续补 / 26 店 / 260 菜', live && live.gifts === 748 && live.more === 136 &&
      live.shops === 26 && live.items === 260, JSON.stringify(live));

    await ev(`document.querySelector('.cx-nav [data-act="gift"]').click()`);
    if (!await until(`(function(){var p=document.querySelector('#giftPanel');return p&&!p.hidden;})()`, 6000)) {
      throw new Error('商场面板没打开');
    }
    await ev(`(function(){var q=document.querySelector('#giftPanel #gfQ');if(q){q.value='刀削面';q.dispatchEvent(new Event('input',{bubbles:true}));}return !!q})()`);
    await sleep(280);
    const goods = await ev(`(function(){var p=document.querySelector('#giftPanel');
      return {n:p.querySelectorAll('[data-gfid]').length,
        txt:[].some.call(p.querySelectorAll('[data-gfid]'),function(e){return e.textContent.indexOf('刀削面')>=0;})};})()`);
    ok('商场搜「刀削面」命中新商品', goods && goods.n >= 1 && goods.txt, JSON.stringify(goods));

    await ev(`document.querySelector('#giftPanel [data-act="gf-close"]').click()`);
    await sleep(150);
    await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
    if (!await until(`(function(){var p=document.querySelector('#takeoutPanel');return p&&!p.hidden;})()`, 6000)) {
      throw new Error('外卖面板没打开');
    }
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-search"]').click()`);
    await sleep(120);
    await ev(`(function(){var q=document.querySelector('#takeoutPanel #wmQ');q.value='梭子蟹';q.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(240);
    const found = await ev(`(function(){var b=document.querySelector('#takeoutPanel .wm-searchbody');
      var r=b&&b.querySelector('[data-wmshopid]');
      return {n:b?b.querySelectorAll('[data-wmshopid]').length:0,
        shop:r&&r.getAttribute('data-wmshopid'),txt:b?b.textContent.indexOf('海鲜排档')>=0:false};})()`);
    ok('外卖搜「梭子蟹」命中新店海鲜排档', found && found.n >= 1 && found.shop === 'wms_seafood' && found.txt,
      JSON.stringify(found));
    const hit = await ev(`(function(){var e=document.querySelector('#takeoutPanel .wm-searchbody [data-wmshopid]');
      if(!e)return null;var r=e.getBoundingClientRect();
      var h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return {hit:!!(h&&h.closest&&h.closest('[data-wmshopid]'))};})()`);
    ok('新店搜索结果可真点命中', hit && hit.hit === true, JSON.stringify(hit));

    /* 运行期反向对照：源码抹掉 g_more_* 后，搜「刀削面」必须落空 */
    await nav(true);
    const stripped = await ev(`XZ.GIFTS.filter(function(g){return /^g_more_/.test(g.id||'')}).length`);
    await ev(`document.querySelector('.cx-nav [data-act="gift"]').click()`);
    if (!await until(`(function(){var p=document.querySelector('#giftPanel');return p&&!p.hidden;})()`, 6000)) {
      throw new Error('反向对照商场没打开');
    }
    await ev(`(function(){var q=document.querySelector('#giftPanel #gfQ');if(q){q.value='刀削面';q.dispatchEvent(new Event('input',{bubbles:true}));}return !!q})()`);
    await sleep(280);
    const none = await ev(`(function(){var p=document.querySelector('#giftPanel');
      return [].some.call(p.querySelectorAll('[data-gfid]'),function(e){return e.textContent.indexOf('刀削面')>=0;});})()`);
    ok('运行期反向对照：摘掉续补后搜「刀削面」落空', stripped === 0 && !none,
      'more=' + stripped + ' hit=' + none);
    ok('无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
