/* ===========================================================
   _smoke_gift_winter.cjs — 商场冬天商品（2026-12-12）
   跑法：node tools/_smoke_gift_winter.cjs （自起随机口 + 无头 Chrome）

   背景：用户「商店需要加冬天的商品」，选「加进现有分类」——不动 17 类柜台，
   只往已有类里补一批冬季货。本量具量：
   A. 静态：36 件 g_win_* 齐、id/名字无重复、17 类柜台不变、旧 576 件一字未改、
      覆盖 16 类、wish 是整句人话、无宠物母婴。
      反向对照：源码里抹掉 g_win_* 行，同一套断言必须红。
   B. 运行期：XZ.GIFTS/allGifts 里真有这批货；商城搜「羽绒服」能出卡片、
      点开详情有那句留言；搜「雪」命中多件冬货；控制台无异常。
      反向对照：运行期摘掉 g_win_* 再搜「羽绒服」必须搜不到。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8800 + Math.floor(Math.random() * 300);
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gift-winter-' + Date.now());
const SRC = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');

const WIN_IDS = [
  'g_win_frostwindow', 'g_win_snowshovel', 'g_win_snowbrush',
  'g_win_downcoat', 'g_win_snowboots', 'g_win_fleecepants', 'g_win_snowglove',
  'g_win_cinnamonbag', 'g_win_snowafter', 'g_win_bathsalt', 'g_win_handmask',
  'g_win_duvet', 'g_win_heatedblanket', 'g_win_chilblain', 'g_win_vitd',
  'g_win_firesidebook', 'g_win_narcissus', 'g_win_poinsettia',
  'g_win_skiing', 'g_win_tearound', 'g_win_icelantern', 'g_win_skigoggle',
  'g_win_snowman', 'g_win_snowcard', 'g_win_snowhold', 'g_win_warmcar',
  'g_win_snowball', 'g_win_lambsoup', 'g_win_oden', 'g_win_stewpot',
  'g_win_mulledwine', 'g_win_gingermilk', 'g_win_cinnamoncocoa',
  'g_win_frostcookie', 'g_win_roastpear', 'g_win_frozenpear'
];
const CATS = ['日常', '穿戴', '香气', '洗护', '睡眠', '照顾', '书房', '数码', '花草',
  '出门', '运动', '手作', '陪伴', '吃饭', '喝的', '茶点', '水果'];
const BAN = ['宠物', '母婴', '婴儿', '宝宝', '尿布', '奶瓶', '奶嘴', '孕妇', '辅食', '童车'];

function rowsOf(text) {
  return [...text.matchAll(/\{\s*id:\s*'(g_[a-zA-Z0-9_]+)'\s*,\s*name:\s*'([^']*)'\s*,\s*emoji:\s*'([^']*)'\s*,\s*fen:\s*(\d+)\s*,\s*cat:\s*'([^']*)'\s*,\s*wish:\s*'([^']*)'/g)]
    .map(m => ({ id: m[1], name: m[2], emoji: m[3], fen: Number(m[4]), cat: m[5], wish: m[6] }));
}
function audit(text) {
  const rows = rowsOf(text);
  const ids = rows.map(r => r.id), names = rows.map(r => r.name);
  const win = rows.filter(r => /^g_win_/.test(r.id));
  const dup = a => a.filter((x, i) => a.indexOf(x) !== i);
  const cats = (text.match(/XZ\.GIFT_CATS = \[([^\]]*)\]/) || [])[1] || '';
  const catList = [...cats.matchAll(/'([^']+)'/g)].map(m => m[1]);
  const checks = [];
  const ok = (n, c, extra) => checks.push({ n, c: !!c, extra });
  ok('冬季 36 件齐（id 逐件在点名册上）', win.length === 36 &&
    WIN_IDS.every(id => ids.indexOf(id) >= 0),
    'win=' + win.length + ' 缺=' + WIN_IDS.filter(id => ids.indexOf(id) < 0).join(','));
  ok('冬季件 id/名字无重复', dup(win.map(r => r.id)).length === 0 && dup(names).length === 0,
    'dup=' + dup(names).join(','));
  ok('总量 ≥ 748 件（旧 576 + 冬 36 + 续补 136）', rows.length >= 748, 'total=' + rows.length);
  ok('17 类柜台一个不多一个不少', catList.length === 17 &&
    CATS.every(c => catList.indexOf(c) >= 0) && catList.join('/') === CATS.join('/'),
    catList.join('/'));
  ok('冬季货落进 16 类已开柜台（只落下不新增类）',
    win.every(r => catList.indexOf(r.cat) >= 0) &&
    new Set(win.map(r => r.cat)).size === 16,
    [...new Set(win.map(r => r.cat))].join('/'));
  ok('每句 wish 都是整句人话（≥8 字）', win.every(r => r.wish && r.wish.length >= 8),
    win.filter(r => !r.wish || r.wish.length < 8).map(r => r.id).join(','));
  ok('不收宠物母婴（用户明令）',
    !catList.some(c => BAN.some(b => c.indexOf(b) >= 0)) &&
    !win.some(r => BAN.some(b => r.name.indexOf(b) >= 0)),
    win.filter(r => BAN.some(b => r.name.indexOf(b) >= 0)).map(r => r.id).join(','));
  ok('新货价格都是非负整分', win.every(r => isFinite(r.fen) && r.fen >= 0 && r.fen === Math.round(r.fen)));
  ok('新货 emoji 都在（商城格子里看得见）', win.every(r => r.emoji && r.emoji.length > 0));
  return checks;
}
function report(title, checks) {
  console.log('\n' + title);
  checks.forEach(c => console.log((c.c ? 'PASS ' : 'FAIL ') + c.n + (c.extra ? ' — ' + c.extra : '')));
  return checks.filter(c => !c.c).map(c => c.n);
}
/* ⚠ 不能用 git HEAD 当基线：本仓常年有并行会话的未提交改动，HEAD 不等于本轮开工时的档。
   改成钉住几件老货的完整字段（散在各批次、各柜台），再加「第 576 件仍是 g_scene_doodle」。 */
const OLD_SAMPLE = [
  ['g_breakfast', '早饭', '🥐', 800, '吃饭', '给你带了早饭，趁热吃'],
  ['g_haw', '冰糖葫芦', '🍡', 600, '茶点', '看到糖葫芦就想起你了，买一串'],
  ['g_wear_touchglove', '触屏手套', '🧤', 680, '穿戴', '冬天回消息不用摘手套了，指尖能感应屏幕'],
  ['g_scene_doodle', '一张涂鸦', '✏️', 0, '手作', '随手画的，丑归丑，是给你的'],
  ['g_daily_cart', '折叠购物车', '🛒', 980, '日常', '买菜回来不用拎得手疼，这个折起来塞门后就行']
];
function oldGoodsUnchanged() {
  const rows = rowsOf(SRC);
  const sample = OLD_SAMPLE;
  const fields = r => [r.id, r.name, r.emoji, r.fen, r.cat, r.wish].join('|');
  return rows.slice(0, 576).length === 576 &&
    rows[575] && rows[575].id === 'g_scene_doodle' &&
    sample.every(s => {
      const r = rows.find(x => x.id === s[0]);
      return r && fields(r) === s.join('|');
    });
}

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
const sleep = ms => new Promise(r => setTimeout(r, ms));
const getJSON = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: p, path: '/json/list' }, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(async () => {
  console.log('商场冬天商品量具（2026-12-12）');
  console.log('\n[A] 静态 · 冬货清单');
  const realChecks = audit(SRC);
  const realBad = report('[真档] 应全绿', realChecks);
  pass += realChecks.length - realBad.length;
  fail += realBad.length;
  ok('旧 576 件的名字/emoji/价格/分类/留言一字未改（抽样钉住＋末件锚）', oldGoodsUnchanged());
  /* 反向对照：把 36 行冬货抹掉，同一套断言必须红——全绿但反向不红＝量具空转 */
  const fake = SRC.split('\n').filter(l => l.indexOf("id: 'g_win_") < 0).join('\n');
  const fakeBad = report('[反向对照] 抹掉 g_win_* 后应红', audit(fake));
  const MUST_RED = ['冬季 36 件齐（id 逐件在点名册上）', '总量 ≥ 748 件（旧 576 + 冬 36 + 续补 136）',
    '冬季货落进 16 类已开柜台（只落下不新增类）'];
  const missing = MUST_RED.filter(n => fakeBad.indexOf(n) < 0);
  ok('反向对照有效（该红的都红了）', missing.length === 0, missing.join('、'));

  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  /* 自带静态服务：?strip=1 时给 core.js 返回抹掉 g_win_* 的版本——
     运行期反向对照要真从源头摘货，不能只改内存里的 XZ.GIFTS
     （gift-panel 创控制器时已把 XZ.allGifts() 快照进闭包，改数组没用）。 */
  let stripWinter = false;
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
    '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
  const server = http.createServer((req, rep) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    if (u.searchParams.has('strip')) stripWinter = u.searchParams.get('strip') === '1';
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '/index.html') rel = '/index.html';
    const file = path.join(ROOT, rel.replace(/^\/+/, ''));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      rep.writeHead(404); rep.end('not found'); return;
    }
    let body = fs.readFileSync(file);
    if (stripWinter && /[\\/]js[\\/]core\.js$/.test(rel)) {
      body = Buffer.from(SRC.split('\n').filter(l => l.indexOf("id: 'g_win_") < 0).join('\n'));
    }
    rep.writeHead(200, { 'Content-Type': MIME[path.extname(rel)] || 'application/octet-stream',
      'Cache-Control': 'no-store' });
    rep.end(body);
  });
  await new Promise(res => server.listen(PORT, '127.0.0.1', res));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON(devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 8000);
      while (Date.now() < end) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(120); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    /* 走聊天底栏的「商场」入口（与 _smoke_gift_cats 同一条开屏清层口径）：
       直接 hash 进 #/shop 会被开屏流程把 hash 冲掉，量具要注意这个坑。 */
    const enterShop = async (q, strip) => {
      await send('Page.navigate', { url: BASE + '?_w=' + q + (strip ? '&strip=1' : '') + '#/chuanxun' });
      if (!await until(`location.search.indexOf('_w=') >= 0 && !!window.XZ && !!document.querySelector('#chatList')`, 12000)) throw new Error('页面没起来 q=' + q);
      await ev(`(async function(){
        try{XZ.splash.hide();}catch(e){}
        try{if('serviceWorker' in navigator){var rs=await navigator.serviceWorker.getRegistrations();for(var i=0;i<rs.length;i++)await rs[i].unregister();}}catch(e){}
        try{if(window.caches){var ks=await caches.keys();for(var j=0;j<ks.length;j++)await caches.delete(ks[j]);}}catch(e){}
        var b=document.getElementById('boot'); if(b)b.classList.add('boot--out');
        var h=document.querySelector('.hello-x'); if(h)h.click();
        document.querySelectorAll('.confirm,.confirm-box').forEach(function(e){e.remove();});
        return true;})()`);
      await sleep(300);
      await ev(`(function(){var g=document.querySelector('[data-act="gift"]');if(g)g.click();return !!g;})()`);
      if (!await until(`!!document.querySelector('#giftPanel #gfQ')`, 8000)) {
        const diag = await ev(`JSON.stringify({hash:location.hash, panel:!!document.querySelector('#giftPanel')})`);
        throw new Error('商场面板没打开 :: ' + diag);
      }
    };
    await enterShop('ok' + String(Date.now()));

    console.log('\n[B] 运行期 · 商城里真能挑到');
    const live = await ev(`(function(){
      var win=XZ.GIFTS.filter(function(g){return /^g_win_/.test(g.id||'');});
      var all=XZ.allGifts().filter(function(g){return /^g_win_/.test(g.id||'');});
      var down=win.filter(function(g){return g.name==='羽绒服';})[0]||null;
      return {n:win.length, allN:all.length, down:down, cats:[...new Set(win.map(function(g){return g.cat;}))].length};
    })()`);
    ok('XZ.GIFTS 里 36 件冬货', live && live.n === 36, 'n=' + (live && live.n));
    ok('allGifts 也收得到（选货路径统一）', live && live.allN === 36, 'all=' + (live && live.allN));
    ok('羽绒服在穿戴柜台、价格 128 元', live && live.down && live.down.cat === '穿戴' && live.down.fen === 12800,
      live && live.down && (live.down.cat + '/' + live.down.fen));
    ok('冬货覆盖 16 类', live && live.cats === 16, 'cats=' + (live && live.cats));

    const search = async q => {
      await ev(`(function(){var i=document.getElementById('gfQ');if(!i)return false;i.value=${JSON.stringify(q)};
        i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
      await sleep(500);
      return ev(`(function(){
        var cards=[].slice.call(document.querySelectorAll('.gift-item, .shop-item'));
        return {n:cards.length, text:cards.map(function(c){return c.textContent||'';}).join(' | ')};
      })()`);
    };
    const s1 = await search('羽绒服');
    ok('搜「羽绒服」能出卡片', s1 && s1.n > 0 && /羽绒服/.test(s1.text), JSON.stringify(s1 && s1.n));
    const clicked = await ev(`(function(){var c=[].find.call(document.querySelectorAll('.gift-item, .shop-item'),function(e){return /羽绒服/.test(e.textContent||'');});
      if(c)c.click(); return !!c;})()`);
    await sleep(450);
    const detail = await ev(`(function(){var s=document.querySelector('.gd-say');return JSON.stringify({
      say:s?s.textContent||'':'', q:!!document.getElementById('gfQ')});})()`);
    let dObj = {}; try { dObj = JSON.parse(detail || '{}'); } catch (e) {}
    ok('点开详情有那句留言', /今天零下/.test(dObj.say || ''), detail);
    /* 详情是同一块面板换页，回列表再搜第二词——不返回的话搜索框根本不在页面上 */
    await ev(`(function(){var b=document.querySelector('#giftPanel [data-act="gf-back"]');if(b)b.click();return !!b;})()`);
    await sleep(300);
    const s2 = await search('雪');
    ok('搜「雪」命中多件冬货', s2 && s2.n >= 5 && /雪地靴|窗上霜花|雪人小摆件|防水雪手套/.test(s2.text),
      'n=' + (s2 && s2.n));
    ok('控制台无异常', errors.length === 0, errors.join(' | ').slice(0, 160));

    /* 运行期反向对照：服务层从 core.js 摘掉 g_win_* 后整页重开，
       同一套「搜羽绒服出卡片」判据必须红；?strip=1 只影响这一趟。 */
    await enterShop('strip1' + String(Date.now()), true);
    const stripped = await ev(`(function(){var w=XZ.GIFTS.filter(function(g){return /^g_win_/.test(g.id||'');});
      return {n:w.length, total:XZ.GIFTS.length};})()`);
    ok('反向对照页里源码确实没冬货', stripped && stripped.n === 0, JSON.stringify(stripped));
    const s3 = await search('羽绒服');
    ok('反向对照：源头摘掉 g_win_* 后搜「羽绒服」落空', s3 && s3.n === 0 && !/羽绒服/.test(s3.text), JSON.stringify(s3 && s3.n));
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
