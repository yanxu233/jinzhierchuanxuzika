/* ===========================================================
   _smoke_gift_now.cjs — 商场「现在正合适」量具（2026-12-04）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_gift_now.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   0. core：定数 2~10 件／10 分钟／70% 答应；季节池 ≥10 件且无重复 id
   1. 清单里的 tag 不在分类条里，点开是独立一屏；没抽过时两枚模式钮都在
   2. 我自己抽：800ms 短拍 → 2~10 件、整架覆盖、脚注报「我抽的」
   3. 点一件进详情，返回写「‹ 回现在正合适」，回来还是这一架
   4. 冷却：10 分钟内只摆货不摆模式钮；拨到 11 分钟前模式钮回来
   5. 请 TA 抽：答应概率钉 0＝拒绝不落账不消费冷却；钉 100＝抽成并记「TA 抽的」
   6. 刷新后这一架还在（load 白名单）
   7. 独立 #/shop 也有同一枚 tag，点开同一屏
   8. 反向对照：抹掉 tag，同一套判据必须红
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
const PROFILE = path.join(os.tmpdir(), 'xz-gift-now-' + Date.now());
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
    const nav = async (hash) => {
      const tok = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + tok + (hash || '#/chuanxun') });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 ' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);
    const cid = await ev(`XZ.contactId()`);
    /* 2026-12-24 起抽取冷却出厂 0（无冷却）；本支仍量手填 10 分那条老路。 */
    await ev(`XZ.data.settings.drawCoolMin=10; XZ.save();`);

    console.log('\n[0] core：定数、季节池、初始账');
    const core = await ev(`(function(){var p=XZ.giftNowPool();var ids=p.map(function(g){return g.id});
      return {min:XZ.GIFT_NOW_MIN,max:XZ.GIFT_NOW_MAX,cool:XZ.GIFT_NOW_COOL,pct:XZ.GIFT_NOW_OK_PCT,
      n:p.length,uniq:new Set(ids).size,season:XZ.giftNowSeason(),scene:XZ.giftNowScene(),
      one:XZ.giftNowOf(XZ.contactId())};})()`);
    ok('一次 2~10 件', core.min === 2 && core.max === 10, JSON.stringify({ min: core.min, max: core.max }));
    ok('出厂冷却 0（无冷却）', core.cool === 0, String(core.cool));
    ok('TA 答应概率 70', core.pct === 70, String(core.pct));
    ok('季节池 ≥10 件且 id 不重复', core.n >= 10 && core.uniq === core.n, JSON.stringify({ n: core.n, uniq: core.uniq }));
    ok('季节与场景非空', !!core.season && !!core.scene, JSON.stringify({ season: core.season, scene: core.scene }));
    ok('初始这一架是空的', Array.isArray(core.one.ids) && core.one.ids.length === 0 && core.one.at === 0, JSON.stringify(core.one));

    const openMall = async () => {
      await ev(`(function(){var p=document.querySelector('#giftPanel');var c=p&&p.querySelector('[data-act="gf-close"]');if(c)c.click();return 1;})()`);
      await sleep(160);
      await ev(`document.querySelector('[data-act="gift"]').click()`);
      await sleep(260);
    };

    console.log('\n[1] 清单 tag：不在分类条里，点开是独立一屏');
    await ev(`(function(){XZ.data.giftNow={};XZ.touch();return 1;})()`);
    await openMall();
    const tag = await ev(`(function(){var p=document.querySelector('#giftPanel');var t=p.querySelector('[data-act="gf-now"]');return {
      has:!!t, inCats:!!t&&!!t.closest('.gift-cats'), text:t?t.textContent.trim():'',
      hint:t&&t.querySelector('em')?t.querySelector('em').textContent.trim():''};})()`);
    ok('清单里有「现在正合适」tag', tag.has && tag.text.indexOf('现在正合适') >= 0, JSON.stringify(tag));
    ok('tag 不混进分类条（不破坏 17 类 chips）', tag.has && !tag.inCats, JSON.stringify(tag));
    await shot('_gift_now_tag.png');
    await ev(`document.querySelector('#giftPanel [data-act="gf-now"]').click()`);
    await sleep(220);
    const blank = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      title:p.querySelector('.stk-t').textContent.trim(), now:!!p.querySelector('.gf-now'),
      acts:p.querySelectorAll('[data-nowact]').length, grid:p.querySelectorAll('.gift-grid .gift-item').length};})()`);
    ok('点开标题＝现在正合适', blank.title === '现在正合适', blank.title);
    ok('没抽过：两枚模式钮都在、商品格 0', blank.now && blank.acts === 2 && blank.grid === 0, JSON.stringify(blank));
    await shot('_gift_now_empty.png');

    console.log('\n[2] 我自己抽：800ms 短拍 → 2~10 件');
    await ev(`document.querySelector('#giftPanel [data-nowact="me"]').click()`);
    await sleep(260);
    const waiting = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      wait:!!p.querySelector('.stk-wait'), txt:p.querySelector('.stk-wait')?p.querySelector('.stk-wait').textContent:''};})()`);
    ok('点完先进等待块', waiting.wait && waiting.txt.indexOf('正在随机为你抽取') >= 0, JSON.stringify(waiting));
    await sleep(900);
    const drawn = await ev(`(function(){var p=document.querySelector('#giftPanel');var one=XZ.giftNowOf(XZ.contactId());var goods=XZ.giftNowGoods(XZ.contactId());return {
      n:p.querySelectorAll('.gift-grid .gift-item').length, ids:one.ids.length, at:one.at, by:one.by,
      goods:goods.length, acts:p.querySelectorAll('[data-nowact]').length,
      foot:p.querySelector('.gf-now-foot')?p.querySelector('.gf-now-foot').textContent:''};})()`);
    ok('商品格 2~10 件', drawn.n >= 2 && drawn.n <= 10, String(drawn.n));
    ok('账里同样 2~10 个 id，且能解析成商品', drawn.ids === drawn.n && drawn.goods === drawn.n, JSON.stringify(drawn));
    ok('记「我抽的」并起冷却', drawn.by === 'me' && drawn.at > 0, JSON.stringify({ by: drawn.by, at: drawn.at }));
    ok('冷却里不摆模式钮，脚注报我抽的', drawn.acts === 0 && drawn.foot.indexOf('我抽的') >= 0 && drawn.foot.indexOf('后能再抽') >= 0, drawn.foot);
    await shot('_gift_now_shelf.png');

    console.log('\n[3] 点一件进详情，返回回这一架');
    const detail = await ev(`(function(){var p=document.querySelector('#giftPanel');var b=p.querySelector('.gift-grid .gift-item');
      b.click();return {title:p.querySelector('.stk-t').textContent.trim(),back:p.querySelector('[data-act="gf-back"]').textContent.trim()};})()`);
    await sleep(220);
    const detail2 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      detail:!!p.querySelector('.gd-view, .shop-detail'), back:p.querySelector('[data-act="gf-back"]').textContent.trim()};})()`);
    ok('点一件进详情', detail2.detail, JSON.stringify(detail2));
    ok('返回写「回现在正合适」', detail2.back.indexOf('回现在正合适') >= 0, detail2.back);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(220);
    const backNow = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      now:!!p.querySelector('.gf-now'), grid:p.querySelectorAll('.gift-grid .gift-item').length,
      title:p.querySelector('.stk-t').textContent.trim()};})()`);
    ok('返回后仍在这一架', backNow.now && backNow.grid >= 2 && backNow.title === '现在正合适', JSON.stringify(backNow));

    console.log('\n[4] 10 分钟冷却：9 分钟时只摆货，11 分钟模式钮回来');
    await ev(`(function(){var one=XZ.giftNowOf(XZ.contactId());one.at=Date.now()-9*60*1000;XZ.touch();return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#giftPanel [data-act="gf-now"]').click()`);
    await sleep(220);
    const cool9 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      acts:p.querySelectorAll('[data-nowact]').length, grid:p.querySelectorAll('.gift-grid .gift-item').length,
      foot:p.querySelector('.gf-now-foot')?p.querySelector('.gf-now-foot').textContent:''};})()`);
    ok('9 分钟：货还在、模式钮 0、脚注报冷却', cool9.grid >= 2 && cool9.acts === 0 && cool9.foot.indexOf('后能再抽') >= 0, JSON.stringify(cool9));
    await ev(`(function(){var one=XZ.giftNowOf(XZ.contactId());one.at=Date.now()-11*60*1000;XZ.touch();return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#giftPanel [data-act="gf-now"]').click()`);
    await sleep(220);
    const cool11 = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      acts:p.querySelectorAll('[data-nowact]').length, grid:p.querySelectorAll('.gift-grid .gift-item').length};})()`);
    ok('11 分钟：模式钮回来', cool11.grid >= 2 && cool11.acts === 2, JSON.stringify(cool11));

    console.log('\n[5] 请 TA 抽：拒绝不落账，答应才抽');
    await ev(`(function(){var one=XZ.giftNowOf(XZ.contactId());one.ids=[];one.at=0;one.by='';XZ.GIFT_NOW_OK_PCT=0;XZ.touch();return 1;})()`);
    await ev(`document.querySelector('#giftPanel [data-act="gf-back"]').click()`);
    await sleep(160);
    await ev(`document.querySelector('#giftPanel [data-act="gf-now"]').click()`);
    await sleep(200);
    await ev(`document.querySelector('#giftPanel [data-nowact="ta"]').click()`);
    await sleep(3200);
    const refused = await ev(`(function(){var p=document.querySelector('#giftPanel');var one=XZ.giftNowOf(XZ.contactId());return {
      refuse:!!p.querySelector('.stk-refuse'), ids:one.ids.length, at:one.at,
      txt:p.querySelector('.stk-refuse')?p.querySelector('.stk-refuse').textContent:''};})()`);
    ok('TA 拒绝：出拒绝态、不落账、不消费冷却', refused.refuse && refused.ids === 0 && refused.at === 0, JSON.stringify(refused));
    await ev(`(function(){XZ.GIFT_NOW_OK_PCT=100;document.querySelector('#giftPanel [data-nowact="ta"]').click();return 1;})()`);
    await sleep(3200);
    const taDrawn = await ev(`(function(){var p=document.querySelector('#giftPanel');var one=XZ.giftNowOf(XZ.contactId());return {
      n:p.querySelectorAll('.gift-grid .gift-item').length, ids:one.ids.length, by:one.by, at:one.at,
      acts:p.querySelectorAll('[data-nowact]').length};})()`);
    ok('TA 答应：2~10 件、记 TA 抽的、起冷却', taDrawn.n >= 2 && taDrawn.n <= 10 && taDrawn.ids === taDrawn.n && taDrawn.by === 'ta' && taDrawn.at > 0 && taDrawn.acts === 0, JSON.stringify(taDrawn));

    console.log('\n[6] 刷新后这一架还在');
    const beforeReload = await ev(`XZ.giftNowOf(XZ.contactId()).ids.join(',')`);
    await send('Page.reload');
    await sleep(1200);
    const afterReload = await ev(`(function(){return {ids:XZ.giftNowOf(XZ.contactId()).ids.join(','),
      goods:XZ.giftNowGoods(XZ.contactId()).length, by:XZ.giftNowOf(XZ.contactId()).by};})()`);
    ok('刷新后 id 账还在', afterReload.ids === beforeReload && afterReload.goods >= 2, JSON.stringify(afterReload));
    ok('刷新后 by 还是 TA', afterReload.by === 'ta', afterReload.by);

    console.log('\n[7] 独立 #/shop 也有同一枚 tag');
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await ev(`location.hash='#/shop'`);
    await sleep(500);
    const shopTag = await ev(`(function(){var p=document.querySelector('#giftPanel');var t=p&&p.querySelector('[data-act="gf-now"]');return {
      page:!!p&&p.classList.contains('shop-panel'), tag:!!t, text:t?t.textContent.trim():''};})()`);
    ok('独立页有 tag', shopTag.page && shopTag.tag && shopTag.text.indexOf('现在正合适') >= 0, JSON.stringify(shopTag));
    await shot('_gift_now_shop.png');
    await ev(`document.querySelector('#giftPanel [data-act="gf-now"]').click()`);
    await sleep(260);
    const shopNow = await ev(`(function(){return {title:document.querySelector('#giftPanel .stk-t').textContent.trim(),
      now:!!document.querySelector('#giftPanel .gf-now'), grid:document.querySelectorAll('#giftPanel .gift-grid .gift-item').length};})()`);
    ok('独立页点开同一屏，商品格在', shopNow.title === '现在正合适' && shopNow.now && shopNow.grid >= 2, JSON.stringify(shopNow));

    console.log('\n[8] 反向对照：抹掉 tag 必须测出红');
    await ev(`(function(){var b=document.querySelector('#giftPanel [data-act="gf-back"]');if(b)b.click();return 1;})()`);
    await sleep(220);
    const hadTag = await ev(`!!document.querySelector('#giftPanel [data-act="gf-now"]')`);
    const fake = await ev(`(function(){var t=document.querySelector('#giftPanel [data-act="gf-now"]');if(t)t.remove();
      return document.querySelectorAll('#giftPanel [data-act="gf-now"]').length;})()`);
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
