/* ===========================================================
   _smoke_shop_tanghulu.cjs — 礼物商城「冰糖葫芦」真插画（2026-12-06）
   跑法：node tools/_smoke_shop_tanghulu.cjs （自起随机口）

   背景：用户「糖葫芦店的美化还是很丑，没有真的图形」。g_haw 出厂 emoji
   是 🍡 三个白团子；v266 后全场 emoji 优先，兜底 SVG 里 /糖/ 又会画成
   曲奇。本轮给 g_haw 一件真糖葫芦 SVG，其余 500+ 件 emoji 策略不动。

   量这些：
   A. 源码：tanghulu 真图函数存在、DRAWN 只认 g_haw、分派在 emoji 之前；
      反向对照：把 DRAWN 改空 → shopArtHTML 退回 🍡（检得出）。
   B. 运行期：g_haw 走真图 span（含 svg），其它茶点件照旧 emoji；
      反向对照：把 id 换掉 → 回 emoji。
   C. 真渲染：商城列表卡片里 g_haw 渲染出 SVG 且有非零尺寸（不塌）；
      详情大图同样有 SVG 和尺寸；控制台无异常。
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
const PROFILE = path.join(os.tmpdir(), 'xz-tanghulu-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const artSrc = fs.readFileSync(path.join(ROOT, 'js', 'shop-art.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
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
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 4000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_th=' + navToken + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!XZ.shopArtHTML`, 12000)) {
      throw new Error('页面没挂起来');
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true})()`);

    console.log('\n[A] 源码 · 真图与分派');
    ok('tanghulu 真图函数存在', /function tanghulu\(\)/.test(artSrc) && /circle cx="94" cy="34"/.test(artSrc));
    ok('DRAWN 精确只认 g_haw', /var DRAWN = \{ g_haw: tanghulu \}/.test(artSrc));
    ok('分派在 emoji 之前', artSrc.indexOf('if (id && DRAWN[id])') < artSrc.indexOf('if (g && g.emoji) return XZ.shopArtEmojiHTML'));
    ok('CSS 尺寸规则在（v381）', /\.shop-art-drawn\{display:block;width:100%;height:100%/.test(cssSrc));
    // 反向对照：源码里把 DRAWN 改空，分派判断不再命中 → 这一行判据必须落红
    const stripped = artSrc.replace('var DRAWN = { g_haw: tanghulu };', 'var DRAWN = {};');
    ok('反向对照可用（DRAWN 改空后判据红）', stripped !== artSrc && !/var DRAWN = \{ g_haw: tanghulu \}/.test(stripped));

    console.log('\n[B] 运行期 · 分派');
    const dispatch = await ev(`(function(){
      var haw = { id:'g_haw', name:'冰糖葫芦', emoji:'🍡', cat:'茶点' };
      var other = { id:'g_chestnut', name:'糖炒栗子', emoji:'🌰', cat:'茶点' };
      var a = XZ.shopArtHTML(haw, 'gi-art');
      var b = XZ.shopArtHTML(other, 'gi-art');
      return { hawDrawn:/shop-art-drawn/.test(a), hawSvg:/<svg/.test(a), hawEmoji:/🍡/.test(a),
               otherDrawn:/shop-art-drawn/.test(b), otherEmoji:/🌰/.test(b) };
    })()`);
    ok('g_haw 走真图（带 svg，不吃 emoji）', dispatch && dispatch.hawDrawn && dispatch.hawSvg && !dispatch.hawEmoji, JSON.stringify(dispatch));
    ok('其它件照旧 emoji（糖炒栗子不被误伤）', dispatch && !dispatch.otherDrawn && dispatch.otherEmoji);
    // 反向对照：换 id 后必须回 emoji（检得出）
    const revert = await ev(`(function(){
      var x = XZ.shopArtHTML({ id:'g_haw_x', name:'冰糖葫芦', emoji:'🍡' }, 'gi-art');
      return { drawn:/shop-art-drawn/.test(x), emoji:/🍡/.test(x) };
    })()`);
    ok('反向对照：非 g_haw 回 emoji', revert && !revert.drawn && revert.emoji, JSON.stringify(revert));

    console.log('\n[C] 真渲染 · 商城列表与详情');
    await ev(`XZ.go('shop')`);
    if (!await until(`(function(){return !!document.querySelector('.shop-panel .shop-item');})()`, 8000)) {
      throw new Error('商城列表没渲染出来');
    }
    // 搜「冰糖葫芦」把范围缩到一件，避免翻页
    await ev(`(function(){
      var q=document.getElementById('gfQ');
      if(!q) return false; q.value='冰糖葫芦'; q.dispatchEvent(new Event('input',{bubbles:true})); return true;
    })()`);
    await sleep(600);
    const listCard = await ev(`(function(){
      var card=[].find.call(document.querySelectorAll('.gift-item, .shop-item'),function(el){return /冰糖葫芦/.test(el.textContent||'');});
      if(!card) return {found:false, cards:document.querySelectorAll('.gift-item, .shop-item').length};
      var d=card.querySelector('.shop-art-drawn'), svg=d&&d.querySelector('svg');
      var r=svg&&svg.getBoundingClientRect();
      return {found:true, drawn:!!d, svg:!!svg, w:r&&r.width, h:r&&r.height};
    })()`);
    ok('列表卡片渲染出真图 SVG', listCard && listCard.found && listCard.drawn && listCard.svg, JSON.stringify(listCard));
    ok('列表真图有非零尺寸（不塌）', listCard && listCard.w > 8 && listCard.h > 8, listCard && (listCard.w + 'x' + listCard.h));
    // 详情页
    await ev(`(function(){
      var card=[].find.call(document.querySelectorAll('.gift-item, .shop-item'),function(el){return /冰糖葫芦/.test(el.textContent||'');});
      if(card) card.click(); return !!card;
    })()`);
    await sleep(500);
    const detail = await ev(`(function(){
      var d=document.querySelector('.shop-detail .shop-art-drawn'), svg=d&&d.querySelector('svg');
      var r=svg&&svg.getBoundingClientRect();
      return {drawn:!!d, svg:!!svg, w:r&&r.width, h:r&&r.height};
    })()`);
    ok('详情大图渲染出真图 SVG', detail && detail.drawn && detail.svg, JSON.stringify(detail));
    ok('详情真图有非零尺寸（不塌）', detail && detail.w > 8 && detail.h > 8, detail && (detail.w + 'x' + detail.h));

    console.log('\n[D] 控制台');
    ok('无异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
