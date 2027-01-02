/* ===========================================================
   _smoke_shop_wm_opt.cjs — 商场／外卖四项体验优化（2027-01-02）
   跑法：node tools/_smoke_shop_wm_opt.cjs（自起 8841，不占 8766）
   支持 XZ_SERVE=dist 双跑。

   量这些：
   S1~S5 源码静态 + 备份反向对照（柜内角标 / 店牌车内数 / 别名 /
         空态推荐 / 备注记忆）
   R1 商场柜内 ×N 角标（有库存 vs 无库存反向）
   R2 商场搜索别名「围脖→围巾」+ 空态推荐（无结果反向）
   R3 外卖店牌车内数 + 按店上次备注（别店 / 空备注反向）
   R4 外卖搜索别名「水饺→饺子」+ 空态推荐（无结果反向）
   R5 控制台无异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC = path.resolve(__dirname, '..');
const ROOT = process.env.XZ_SERVE ? path.resolve(SRC, process.env.XZ_SERVE) : SRC;
const BAK = path.join(SRC, '_backup', '20270102-shop-wm-opt');
const PORT = 8841;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shop-wm-opt-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return ''; } };
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
    let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const core = read(path.join(ROOT, 'js/core.js'));
  const gp = read(path.join(ROOT, 'js/gift-panel.js'));
  const vc = read(path.join(ROOT, 'js/view-chuanxun.js'));
  const css = read(path.join(ROOT, 'css/muse-views.css'));
  const gpOld = read(path.join(BAK, 'gift-panel.js'));
  const vcOld = read(path.join(BAK, 'view-chuanxun.js'));
  const coreOld = read(path.join(BAK, 'core.js'));
  const cssOld = read(path.join(BAK, 'muse-views.css'));

  if (!process.env.XZ_SERVE) {
    console.log('\n[0] 静态源码 + 备份反向对照');
    ok('S1 商场柜内角标（现版有 / 备份无）',
      /XZ\.giftStock\(\)/.test(gp) && /柜内 ×/.test(gp) && /\.shop-panel \.gi-stock/.test(css) && !/柜内 ×/.test(gpOld) && !/\.shop-panel \.gi-stock/.test(cssOld));
    ok('S2 外卖店牌车内数（现版有 / 备份无）',
      /function wmShopCartCount/.test(vc) && /wm-shop-cart/.test(vc) && /\.wm-shop-cart/.test(css) && !/wmShopCartCount/.test(vcOld) && !/wm-shop-cart/.test(vcOld));
    ok('S3 搜索别名两块共用（现版有 / 备份无）',
      /XZ\.SEARCH_ALIAS\s*=/.test(core) && /XZ\.searchTermHit/.test(core) &&
      /XZ\.searchTermHit/.test(gp) && /XZ\.searchTermHit/.test(vc) &&
      !/XZ\.SEARCH_ALIAS/.test(coreOld) && !/XZ\.searchTermHit/.test(gpOld) && !/XZ\.searchTermHit/.test(vcOld));
    ok('S4 空态推荐两块都有（现版有 / 备份无）',
      /shopSearchRecs/.test(gp) && /data-gfrec/.test(gp) && /wmSearchRecs/.test(vc) && /data-wmrecshop/.test(vc) &&
      !/shopSearchRecs/.test(gpOld) && !/wmSearchRecs/.test(vcOld));
    ok('S5 按店上次备注（现版有 / 备份无）',
      /function wmLastNote/.test(vc) && /function wmApplyLastNote/.test(vc) && /data-wmlastnote/.test(vc) && /\.wm-lastnote/.test(css) &&
      !/wmLastNote/.test(vcOld) && !/\.wm-lastnote/.test(cssOld));
  } else {
    console.log('\n[0] dist 模式：跳过源码静态段（minify 会压函数名），只跑运行期');
  }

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
      const end = Date.now() + (ms || 5000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    const click = async (sel) => { await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e;})()`); await sleep(200); };
    const type = async (sel, text) => {
      await ev(`(function(){var i=document.querySelector(${JSON.stringify(sel)});if(!i)return false;i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
      await sleep(280);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    let token = '';
    const nav = async () => {
      token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + token + '#/home' });
      const ready = await until(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000);
      if (!ready) throw new Error('页面没挂起来');
      await sleep(300);
      await ev(`(function(){['.confirm','.hello-card','#boot'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){e.remove();});});return true;})()`);
      await sleep(150);
    };
    await nav();
    await ev(`localStorage.clear();localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();

    /* 种子：柜内 g_noodle ×3，某店一条带备注的历史订单（不含「他」字） */
    const seed = await ev(`(function(){
      var cid = XZ.contactId(), shops = XZ.takeoutShops(), s0 = shops[0], it0 = s0.items[0];
      var d = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      d.giftStock = { g_umb: 3 };
      d.takeout = {};
      d.takeout[cid] = [{
        id: 'wm_seed_note', shopId: s0.id, shop: s0.name,
        items: [{ id: it0.id, name: it0.name, emoji: it0.emoji, fen: it0.fen, qty: 1 }],
        fen: it0.fen, note: '少辣，放门口', to: 'ta',
        placedAt: Date.now() - 3600000, stepAt: [0, 0, 0], status: 'arrived'
      }];
      localStorage.setItem('xuzika-v1', JSON.stringify(d));
      return { cid: cid, shop0: s0.id, item0: it0.id };
    })()`);
    await nav();

    console.log('\n[R1] 商场柜内 ×N（有库存 vs 无库存）');
    await click('.cx-nav:not(.cx-nav-pop) [data-act="gift"]');
    const gfStock = await ev(`(function(){var a=document.querySelector('#giftPanel .gift-item[data-gfid="g_umb"] .gi-stock'),b=document.querySelector('#giftPanel .gift-item[data-gfid="g_scarf"]');return {have:a?a.textContent:'',no:!!b&&!!b.querySelector('.gi-stock'),stock:XZ.giftStock()};})()`);
    ok('半屏商品格显示柜内 ×3', gfStock.have.indexOf('柜内 ×3') >= 0, JSON.stringify(gfStock));
    ok('反向：无库存商品不显示柜内角标', gfStock.no === false && await ev(`!!document.querySelector('#giftPanel .gift-item[data-gfid="g_scarf"]')`));
    await click('#giftPanel [data-act="gf-page"]');
    await sleep(420);
    const shStock = await ev(`(function(){var a=document.querySelector('.shop-item[data-gfid="g_umb"] .gi-stock'),b=document.querySelector('.shop-item[data-gfid="g_scarf"]');return {have:a?a.textContent:'',no:!!b&&!!b.querySelector('.gi-stock')};})()`);
    ok('独立页商品格显示柜内 ×3', shStock.have.indexOf('柜内 ×3') >= 0, JSON.stringify(shStock));
    ok('反向：独立页无库存商品不显示角标', shStock.no === false && await ev(`!!document.querySelector('.shop-item[data-gfid="g_scarf"]')`));

    console.log('\n[R2] 商场别名搜索与空态推荐');
    await type('#gfQ', '围脖');
    const aliasShop = await ev(`(function(){var n=Array.from(document.querySelectorAll('.shop-item .gi-name')).map(function(e){return e.textContent;});return {n:n.length,names:n.slice(0,6),variants:XZ.searchVariants('围脖')};})()`);
    ok('搜「围脖」命中围巾', aliasShop.names.some(function (x) { return x.indexOf('围巾') >= 0; }), JSON.stringify(aliasShop));
    await type('#gfQ', 'zzzz不存在999');
    const shopEmpty = await ev(`(function(){var r=document.querySelectorAll('.shop-empty .shop-rec');return {recs:r.length,items:document.querySelectorAll('.shop-item').length};})()`);
    ok('空态给常送推荐且无商品格', shopEmpty.recs >= 1 && shopEmpty.items === 0, JSON.stringify(shopEmpty));
    await click('.shop-empty .shop-rec');
    ok('点推荐直接进详情', await ev(`!!document.querySelector('.shop-detail')`));

    console.log('\n[R3] 外卖店牌车内数 + 按店上次备注');
    await ev(`location.hash = '#/home'`);
    await sleep(450);
    await click('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]');
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmshop='+${JSON.stringify(JSON.stringify(seed.shop0))}+']');if(b)b.click();return !!b;})()`);
    await sleep(220);
    ok('种子店店头有「照上次的备注」', await ev(`!!document.querySelector('#takeoutPanel .wm-lastnote')`));
    await click('#takeoutPanel [data-wmrow]');
    const cartBadge = await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmshop='+${JSON.stringify(JSON.stringify(seed.shop0))}+'] .wm-shop-cart');return b?b.textContent:'';})()`);
    ok('加菜后本店店牌显示车内件数 1', cartBadge === '1', 'badge=' + cartBadge);
    await click('#takeoutPanel [data-act="wm-check"]');
    const noteBefore = await ev(`(function(){var i=document.querySelector('#takeoutPanel #wmNote');return {found:!!i,val:i?i.value:'',pref:localStorage.getItem('xuzika-waimai-note')};})()`);
    ok('反向：未点之前备注为空', noteBefore.found && !noteBefore.val, JSON.stringify(noteBefore));
    await click('#takeoutPanel [data-act="wm-back"]');
    await ev(`document.querySelector('#takeoutPanel [data-wmlastnote]').click()`);
    await sleep(220);
    await click('#takeoutPanel [data-act="wm-check"]');
    const noteAfter = await ev(`(function(){var i=document.querySelector('#takeoutPanel #wmNote');return {found:!!i,val:i?i.value:'',pref:localStorage.getItem('xuzika-waimai-note')};})()`);
    ok('一键套用上次备注', noteAfter.found && noteAfter.val === '少辣，放门口', JSON.stringify(noteAfter));
    await click('#takeoutPanel [data-act="wm-back"]');

    await ev(`(function(){var s=${JSON.stringify(seed.shop0)};var b=Array.from(document.querySelectorAll('#takeoutPanel [data-wmshop]')).filter(function(x){return x.getAttribute('data-wmshop')!==s;})[0];if(b)b.click();return !!b;})()`);
    await sleep(220);
    ok('反向：无历史备注的别店不显示「照上次」', await ev(`!document.querySelector('#takeoutPanel .wm-lastnote')`));
    ok('反向：空车别店不显示车内数字', await ev(`(function(){var s=${JSON.stringify(seed.shop0)};return !Array.from(document.querySelectorAll('#takeoutPanel [data-wmshop]')).some(function(b){return b.getAttribute('data-wmshop')!==s&&b.querySelector('.wm-shop-cart');});})()`));

    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-wmshop='+${JSON.stringify(JSON.stringify(seed.shop0))}+']');if(b)b.click();return !!b;})()`);
    await sleep(220);

    console.log('\n[R4] 外卖别名搜索与空态推荐');
    await click('#takeoutPanel [data-act="wm-search"]');
    await type('#wmQ', '水饺');
    const aliasWm = await ev(`(function(){var n=Array.from(document.querySelectorAll('#takeoutPanel .wm-srow .wm-main b')).map(function(e){return e.textContent;});return {n:n.length,names:n.slice(0,8),variants:XZ.searchVariants('水饺')};})()`);
    ok('搜「水饺」命中饺子', aliasWm.names.some(function (x) { return x.indexOf('饺') >= 0; }), JSON.stringify(aliasWm));
    await type('#wmQ', 'zzzz不存在999');
    const wmEmpty = await ev(`(function(){var r=document.querySelectorAll('#takeoutPanel .wm-rec');return {recs:r.length,rows:document.querySelectorAll('#takeoutPanel .wm-srow').length};})()`);
    ok('空态给常点推荐且无菜品行', wmEmpty.recs >= 1 && wmEmpty.rows === 0, JSON.stringify(wmEmpty));
    await click('#takeoutPanel .wm-rec');
    ok('点推荐只切店并退出搜索（不自动加车）', await ev(`!document.querySelector('#takeoutPanel .wm-searchbar') && !!document.querySelector('#takeoutPanel [data-wmshop].on')`));

    console.log('\n[R5] 控制台');
    ok('零异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n=== ' + pass + '/' + fail + ' ===');
  } catch (e) {
    console.error('量具中断：', e && e.stack || e);
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
