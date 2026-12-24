/* ===========================================================
   _smoke_takeout_now.cjs — 外卖「现在正合适」量具（2026-12-04）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_takeout_now.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   0. core：2~10 道／10 分钟／70%；时段池按店分组，每组 ≥2 道
   1. 清单 tag 不在 .wm-cats 里；点开是独立一屏，两枚模式钮都在
   2. 我自己抽：800ms → 一家店 2~10 道；店头/菜单行复用点单页
   3. 点行加菜：购物车 +1，抽到的账不动
   4. 去结算再返回：回「现在正合适」，不是回外卖清单
   5. 10 分钟冷却：9 分钟只摆菜，11 分钟模式钮回来
   6. 请 TA 抽：0% 拒绝不落账；100% 抽成并记 TA
   7. 刷新后店与菜还在（load 白名单）
   8. 独立 #/takeout 同一枚 tag、同一屏
   9. 反向对照：抹掉 tag 必须测出红
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const SRC_ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-now-' + Date.now());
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
      const file = path.join(SRC_ROOT, rel.replace(/^\/+/, ''));
      if (!file.startsWith(SRC_ROOT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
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
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      if (!process.env.SHOT) return;
      await ev(`(function(){var b=document.getElementById('boot');if(b)b.style.display='none';
        var g=document.getElementById('bootGuide');if(g)g.style.display='none';
        var a=document.querySelectorAll('.confirm,.confirm-box,.hello,.toast');for(var i=0;i<a.length;i++)a[i].remove();return 1;})()`);
      await sleep(80);
      const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      if (r.result && r.result.data) {
        fs.mkdirSync(path.join(SRC_ROOT, '_shots'), { recursive: true });
        fs.writeFileSync(path.join(SRC_ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
      }
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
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
    await ev(`localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.style.display='none';var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);
    const cid = await ev(`XZ.contactId()`);
    /* 2026-12-24 起抽取冷却出厂 0（无冷却）；本支仍量手填 10 分那条老路。 */
    await ev(`XZ.data.settings.drawCoolMin=10; XZ.save();`);

    console.log('\n[0] core：定数、时段池、初始账');
    const core = await ev(`(function(){var p=XZ.takeoutNowPool();return {
      min:XZ.TAKEOUT_NOW_MIN,max:XZ.TAKEOUT_NOW_MAX,cool:XZ.TAKEOUT_NOW_COOL,pct:XZ.TAKEOUT_NOW_OK_PCT,
      groups:p.length, bad:p.filter(function(g){return !g.shopId||g.items.length<2}).length,
      slot:XZ.takeoutNowSlot(),scene:XZ.takeoutNowScene(),one:XZ.takeoutNowOf(XZ.contactId())};})()`);
    ok('一次 2~10 道', core.min === 2 && core.max === 10, JSON.stringify({ min: core.min, max: core.max }));
    ok('出厂冷却 0（无冷却）', core.cool === 0, String(core.cool));
    ok('TA 答应概率 70', core.pct === 70, String(core.pct));
    ok('时段池按店分组、每组 ≥2 道', core.groups >= 1 && core.bad === 0, JSON.stringify({ groups: core.groups, bad: core.bad }));
    ok('时段与场景非空', !!core.slot && !!core.scene, JSON.stringify({ slot: core.slot, scene: core.scene }));
    ok('初始这一架是空的', Array.isArray(core.one.ids) && core.one.ids.length === 0 && !core.one.shopId, JSON.stringify(core.one));

    const openTakeout = async () => {
      await ev(`(function(){var p=document.querySelector('#takeoutPanel');var c=p&&p.querySelector('[data-act="wm-close"]');if(c)c.click();return 1;})()`);
      await sleep(160);
      await ev(`document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"]').click()`);
      await sleep(280);
    };

    console.log('\n[1] 清单 tag：不在分类条里，点开独立一屏');
    await ev(`(function(){XZ.data.takeoutNow={};XZ.touch();return 1;})()`);
    await openTakeout();
    const tag = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var t=p.querySelector('[data-act="wm-now"]');return {
      has:!!t,inCats:!!t&&!!t.closest('.wm-cats'),text:t?t.textContent.trim():'',hint:t&&t.querySelector('em')?t.querySelector('em').textContent.trim():''};})()`);
    ok('清单里有「现在正合适」tag', tag.has && tag.text.indexOf('现在正合适') >= 0, JSON.stringify(tag));
    ok('tag 不混进九个分类', tag.has && !tag.inCats, JSON.stringify(tag));
    await shot('_takeout_now_tag.png');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-now"]').click()`);
    await sleep(240);
    const blank = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      title:p.querySelector('.stk-t').textContent.trim(),now:!!p.querySelector('.wm-now'),
      acts:p.querySelectorAll('[data-wmnowact]').length,rows:p.querySelectorAll('.wm-menu .wm-item').length};})()`);
    ok('点开标题＝现在正合适', blank.title === '现在正合适', blank.title);
    ok('没抽过：两枚模式钮都在、菜单 0', blank.now && blank.acts === 2 && blank.rows === 0, JSON.stringify(blank));
    await shot('_takeout_now_empty.png');

    console.log('\n[2] 我自己抽：800ms → 一家店 2~10 道');
    await ev(`document.querySelector('#takeoutPanel [data-wmnowact="me"]').click()`);
    await sleep(260);
    const waiting = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      wait:!!p.querySelector('.stk-wait'),txt:p.querySelector('.stk-wait')?p.querySelector('.stk-wait').textContent:''};})()`);
    ok('点完先进等待块', waiting.wait && waiting.txt.indexOf('正在随机为你点单') >= 0, JSON.stringify(waiting));
    await sleep(900);
    const drawn = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var one=XZ.takeoutNowOf(XZ.contactId());var got=XZ.takeoutNowGoods(XZ.contactId());return {
      rows:p.querySelectorAll('.wm-menu .wm-item').length,ids:one.ids.length,shopId:one.shopId,by:one.by,at:one.at,
      got:got.items.length,shop:got.shop?got.shop.name:'',acts:p.querySelectorAll('[data-wmnowact]').length,
      foot:p.querySelector('.wm-now-foot')?p.querySelector('.wm-now-foot').textContent:''};})()`);
    ok('菜单行 2~10 道', drawn.rows >= 2 && drawn.rows <= 10, String(drawn.rows));
    ok('账里同一家店、ids 对得上', !!drawn.shopId && drawn.ids === drawn.rows && drawn.got === drawn.rows, JSON.stringify(drawn));
    ok('记我抽的并起冷却', drawn.by === 'me' && drawn.at > 0, JSON.stringify({ by: drawn.by, at: drawn.at }));
    ok('店头与脚注都在、模式钮收起', !!drawn.shop && drawn.acts === 0 && drawn.foot.indexOf('我抽的') >= 0 && drawn.foot.indexOf('后能再抽') >= 0, drawn.foot);
    await shot('_takeout_now_shelf.png');

    console.log('\n[3] 点行加菜：车 +1，抽到的账不动');
    const beforeCart = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var b=p.querySelector('[data-act="wm-cart"]');return b?b.textContent.trim():'';})()`);
    await ev(`document.querySelector('#takeoutPanel .wm-menu .wm-item').click()`);
    await sleep(220);
    const afterCart = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var b=p.querySelector('[data-act="wm-cart"]');var one=XZ.takeoutNowOf(XZ.contactId());return {
      cart:b?b.textContent.trim():'',ids:one.ids.length,rows:p.querySelectorAll('.wm-menu .wm-item').length};})()`);
    ok('点一行加一份', /共\s*1\s*件/.test(afterCart.cart) && afterCart.cart !== beforeCart, beforeCart + ' → ' + afterCart.cart);
    ok('加菜不改抽到的账', afterCart.ids === drawn.ids && afterCart.rows === drawn.rows, JSON.stringify(afterCart));

    console.log('\n[4] 去结算再返回：回「现在正合适」');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-check"]').click()`);
    await sleep(240);
    const check = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      check:!!p.querySelector('[data-act="wm-place"]'),back:p.querySelector('[data-act="wm-back"]')?p.querySelector('[data-act="wm-back"]').textContent.trim():''};})()`);
    ok('进结算页', check.check, JSON.stringify(check));
    ok('返回写「再挑挑」', check.back.indexOf('再挑挑') >= 0, check.back);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-back"]').click()`);
    await sleep(240);
    const backNow = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      now:!!p.querySelector('.wm-now'),title:p.querySelector('.stk-t').textContent.trim(),rows:p.querySelectorAll('.wm-menu .wm-item').length};})()`);
    ok('结算返回仍在这一架', backNow.now && backNow.title === '现在正合适' && backNow.rows >= 2, JSON.stringify(backNow));
    await ev(`(function(){var c=document.querySelector('#takeoutPanel [data-act="wm-clear"]');if(c)c.click();return 1;})()`);
    await sleep(180);

    console.log('\n[5] 10 分钟冷却：9 分钟只摆菜，11 分钟模式钮回来');
    await ev(`(function(){var one=XZ.takeoutNowOf(XZ.contactId());one.at=Date.now()-9*60*1000;XZ.touch();return 1;})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-nowback"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-now"]').click()`);
    await sleep(220);
    const cool9 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      acts:p.querySelectorAll('[data-wmnowact]').length,rows:p.querySelectorAll('.wm-menu .wm-item').length,
      foot:p.querySelector('.wm-now-foot')?p.querySelector('.wm-now-foot').textContent:''};})()`);
    ok('9 分钟：菜在、模式钮 0、脚注报冷却', cool9.rows >= 2 && cool9.acts === 0 && cool9.foot.indexOf('后能再抽') >= 0, JSON.stringify(cool9));
    await ev(`(function(){var one=XZ.takeoutNowOf(XZ.contactId());one.at=Date.now()-11*60*1000;XZ.touch();return 1;})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-nowback"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-now"]').click()`);
    await sleep(220);
    const cool11 = await ev(`(function(){var p=document.querySelector('#takeoutPanel');return {
      acts:p.querySelectorAll('[data-wmnowact]').length,rows:p.querySelectorAll('.wm-menu .wm-item').length};})()`);
    ok('11 分钟：模式钮回来', cool11.rows >= 2 && cool11.acts === 2, JSON.stringify(cool11));

    console.log('\n[6] 请 TA 抽：拒绝不落账，答应才抽');
    await ev(`(function(){var one=XZ.takeoutNowOf(XZ.contactId());one.shopId='';one.ids=[];one.at=0;one.by='';XZ.TAKEOUT_NOW_OK_PCT=0;XZ.touch();return 1;})()`);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-nowback"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-now"]').click()`);
    await sleep(200);
    await ev(`document.querySelector('#takeoutPanel [data-wmnowact="ta"]').click()`);
    await sleep(3200);
    const refused = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var one=XZ.takeoutNowOf(XZ.contactId());return {
      refuse:!!p.querySelector('.stk-refuse'),ids:one.ids.length,at:one.at,shopId:one.shopId};})()`);
    ok('TA 拒绝：拒绝态、不落账、不消费冷却', refused.refuse && refused.ids === 0 && refused.at === 0 && !refused.shopId, JSON.stringify(refused));
    await ev(`(function(){XZ.TAKEOUT_NOW_OK_PCT=100;document.querySelector('#takeoutPanel [data-wmnowact="ta"]').click();return 1;})()`);
    await sleep(3200);
    const taDrawn = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var one=XZ.takeoutNowOf(XZ.contactId());return {
      rows:p.querySelectorAll('.wm-menu .wm-item').length,ids:one.ids.length,by:one.by,at:one.at,shopId:one.shopId,acts:p.querySelectorAll('[data-wmnowact]').length};})()`);
    ok('TA 答应：2~10 道、记 TA、起冷却', taDrawn.rows >= 2 && taDrawn.rows <= 10 && taDrawn.ids === taDrawn.rows && taDrawn.by === 'ta' && taDrawn.at > 0 && !!taDrawn.shopId && taDrawn.acts === 0, JSON.stringify(taDrawn));

    console.log('\n[7] 刷新后店与菜还在');
    const beforeReload = await ev(`(function(){var one=XZ.takeoutNowOf(XZ.contactId());return one.shopId+':'+one.ids.join(',')})()`);
    await send('Page.reload');
    await sleep(1200);
    const afterReload = await ev(`(function(){var one=XZ.takeoutNowOf(XZ.contactId());var got=XZ.takeoutNowGoods(XZ.contactId());return {
      key:one.shopId+':'+one.ids.join(','),got:got.items.length,by:one.by};})()`);
    ok('刷新后店与 id 账还在', afterReload.key === beforeReload && afterReload.got >= 2, JSON.stringify(afterReload));
    ok('刷新后 by 还是 TA', afterReload.by === 'ta', afterReload.by);

    console.log('\n[8] 独立 #/takeout 也有同一枚 tag');
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.style.display='none';var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await ev(`location.hash='#/takeout'`);
    await sleep(600);
    const pageTag = await ev(`(function(){var p=document.querySelector('#takeoutPanel');var t=p&&p.querySelector('[data-act="wm-now"]');return {
      page:!!p&&p.classList.contains('wm-page'),tag:!!t,text:t?t.textContent.trim():''};})()`);
    ok('独立页有 tag', pageTag.page && pageTag.tag && pageTag.text.indexOf('现在正合适') >= 0, JSON.stringify(pageTag));
    await shot('_takeout_now_page.png');
    await ev(`document.querySelector('#takeoutPanel [data-act="wm-now"]').click()`);
    await sleep(260);
    const pageNow = await ev(`(function(){return {title:(document.querySelector('#takeoutPanel .stk-t')||{}).textContent||'',
      now:!!document.querySelector('#takeoutPanel .wm-now'),rows:document.querySelectorAll('#takeoutPanel .wm-menu .wm-item').length};})()`);
    ok('独立页点开同一屏', pageNow.title === '现在正合适' && pageNow.now && pageNow.rows >= 2, JSON.stringify(pageNow));

    console.log('\n[9] 反向对照：抹掉 tag 必须测出红');
    await ev(`(function(){var b=document.querySelector('#takeoutPanel [data-act="wm-nowback"]');if(b)b.click();return 1;})()`);
    await sleep(220);
    const hadTag = await ev(`!!document.querySelector('#takeoutPanel [data-act="wm-now"]')`);
    const fake = await ev(`(function(){var t=document.querySelector('#takeoutPanel [data-act="wm-now"]');if(t)t.remove();
      return document.querySelectorAll('#takeoutPanel [data-act="wm-now"]').length;})()`);
    ok('反向对照：tag 本来在、抹掉后判据变红', hadTag && fake === 0, JSON.stringify({ had: hadTag, left: fake }));

    ok('全程零运行时异常', errors.length === 0, errors.join(' | '));
    console.log('\n=== 结果 ===');
    console.log('PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具自身报错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { web.server.close(); } catch (e) {}
  }
})();
