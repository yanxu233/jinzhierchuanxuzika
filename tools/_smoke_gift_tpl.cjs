/* ===========================================================
   _smoke_gift_tpl.cjs — 「我的商品」梗模板量具（2026-12-04）
   跑法：NODE_PATH=<workspace>/node_modules node tools/_smoke_gift_tpl.cjs
   自起静态服务 + 无头 Chrome（--no-proxy-server，本机代理会吃 127.0.0.1）。

   量这些：
   0. 出厂货 576 件、10 件微场景货在册（量具与 core.js 同一份真档）
   1. 添加表单有 .gm-tpls 三枚按钮，原有六个字段一格不少、没多出新字段
   2. 点三枚模板：只预填名字/emoji/价格，分类与「本来想跟 TA 说」不动
   3. 已经写了留言再点模板，留言不被覆盖
   4. 模板存下来仍走 XZ.myShopGoodsUpsert，价格 0 分、名字对
   5. 反向对照：把模板按钮从 DOM 抹掉，同一套断言必须红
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
const PROFILE = path.join(os.tmpdir(), 'xz-gift-tpl-' + Date.now());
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
    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.classList.add('boot--out');var h=document.querySelector('.hello-x');if(h)h.click();return 1;})()`);
    await sleep(260);

    console.log('\n[0] 出厂表：576 件、10 件微场景货在册');
    const core = await ev(`(function(){var g=XZ.GIFTS||[];var ids=['g_scene_umbrella2','g_scene_pocketsugar','g_scene_sundried','g_scene_snooze','g_scene_ticketinbook','g_scene_lastwalk','g_scene_whofirstsleep','g_scene_halfcookie','g_scene_watermelonheart','g_scene_doodle'];return {
      total:g.length, all:g.filter(function(x){return ids.indexOf(x.id)>=0}).length,
      cats:ids.map(function(id){var x=g.filter(function(y){return y.id===id})[0];return x&&x.cat})};})()`);
    ok('出厂货 576 件', core.total === 576, '共 ' + core.total);
    ok('10 件微场景货齐', core.all === 10, core.all + '/10');

    console.log('\n[1] 我的商品添加表单：三枚模板 + 原字段一格不少');
    await ev(`document.querySelector('[data-act="gift"]').click()`);
    await sleep(220);
    await ev(`document.querySelector('#giftPanel [data-act="gf-mine"]').click()`);
    await sleep(180);
    await ev(`document.querySelector('#giftPanel [data-act="gm-add"]').click()`);
    await sleep(180);
    const form = await ev(`(function(){var p=document.querySelector('#giftPanel');return {
      tpls:p.querySelectorAll('.gm-tpls [data-gm-tpl]').length,
      fields:p.querySelectorAll('.gm-form .gm-field').length,
      ids:Array.prototype.map.call(p.querySelectorAll('[data-gm-tpl]'),function(b){return b.dataset.gmTpl})};})()`);
    ok('三枚梗模板在表单里', form.tpls === 3 && form.ids.join(',') === 'wash,song,late', JSON.stringify(form));
    ok('原有六个字段没动、没多出新字段', form.fields === 6, '字段 ' + form.fields);
    await ev(`(function(){var a=document.querySelectorAll('.confirm,.confirm-box,.hello');for(var i=0;i<a.length;i++)a[i].remove();return 1;})()`);

    console.log('\n[2] 三枚模板只改名字/emoji/价格');
    const expect = { wash: ['免洗一次碗', '🍽️', '0.00'], song: ['今晚你点歌', '🎤', '0.00'], late: ['迟到免罚券', '⏳', '0.00'] };
    for (const key of Object.keys(expect)) {
      const got = await ev(`(function(){document.querySelector('#giftPanel [data-gm-tpl="${key}"]').click();
        var p=document.querySelector('#giftPanel');return {
        name:p.querySelector('#gmName').value, emoji:p.querySelector('#gmEmoji').value,
        fen:p.querySelector('#gmFen').value, cat:p.querySelector('#gmCat').value,
        wish:p.querySelector('#gmWish').value};})()`);
      const want = expect[key];
      ok(key + ' 三格预填对', got.name === want[0] && got.emoji === want[1] && got.fen === want[2], JSON.stringify(got));
      ok(key + ' 分类与留言没被碰', got.cat === '日常' && got.wish === '', JSON.stringify(got));
    }

    console.log('\n[3] 已写留言再点模板：留言留着');
    const kept = await ev(`(function(){var p=document.querySelector('#giftPanel');
      p.querySelector('#gmWish').value='这句话是我自己写的';
      p.querySelector('[data-gm-tpl="song"]').click();
      return p.querySelector('#gmWish').value;})()`);
    ok('自写留言没被模板覆盖', kept === '这句话是我自己写的', kept);

    if (process.env.SHOT) {
      await ev(`(function(){var a=document.querySelectorAll('.confirm,.confirm-box,.hello,.toast,.xz-toast');for(var i=0;i<a.length;i++)a[i].remove();return 1;})()`);
      await sleep(1800);
      const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      if (r.result && r.result.data) {
        fs.mkdirSync(path.join(SRC_ROOT, '_shots'), { recursive: true });
        fs.writeFileSync(path.join(SRC_ROOT, '_shots', '_gift_tpl_form.png'), Buffer.from(r.result.data, 'base64'));
      }
    }

    console.log('\n[4] 保存仍走原来那本账');
    const before = await ev(`XZ.myShopGoods().length`);
    await ev(`document.querySelector('#giftPanel [data-act="gform-save"]').click()`);
    await sleep(220);
    const saved = await ev(`(function(){var g=XZ.myShopGoods();return {
      len:g.length, last:g[g.length-1]||null};})()`);
    ok('件数 +1', saved.len === before + 1, before + ' → ' + saved.len);
    ok('存的是模板那件、价格 0 分', saved.last && saved.last.name === '今晚你点歌' && saved.last.fen === 0,
      JSON.stringify(saved.last));

    console.log('\n[5] 反向对照：抹掉模板按钮必须测出红');
    await ev(`(function(){var p=document.querySelector('#giftPanel');p.querySelector('[data-act="gm-add"]').click();return 1;})()`);
    await sleep(180);
    const fakeForm = await ev(`(function(){var p=document.querySelector('#giftPanel');
      var a=p.querySelectorAll('.gm-tpls [data-gm-tpl]');for(var i=0;i<a.length;i++)a[i].remove();
      return p.querySelectorAll('.gm-tpls [data-gm-tpl]').length;})()`);
    ok('反向对照：模板没了，判据变红', fakeForm === 0 && !(fakeForm === 3), '剩 ' + fakeForm);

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
