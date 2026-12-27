/* ===========================================================
   _smoke_tall_image.cjs — 竖长图发出去不再是一张空白（2026-12-27）
   用户（iQOO Neo7）：「发长图会看不见内容，图片显示是一片空白，
   正常长度的图片可以显示」。

   病根：XZ.readImageScaled 把原图 drawImage 进小画布时，个别安卓机型
   （硬件加速画布 + 高画质重采样 + 竖长原图）会画出整张全透明画布，
   toDataURL 编出的 WebP 也全透明，存进本机后聊天里只剩透出气泡底色的空白框。

   守这些：
     A 静态：core 有 canvasHasInk / drawScaledCanvas；竖长图风险闸
       （sh > sw * 1.6 或最长边 > 4096）走软件画布（willReadFrequently）；
       安全路三级（软件画布 → createImageBitmap 缩放 → 1024px 竖条分段）
       → 原图兜底（12MB）；readImage 同口径；正常图仍走原来的快路。
     B 运行期（真截图比例 1080×2400 的 File）：
       1. 模拟 GPU 画布画竖长图全空白：反向对照普通 canvas drawImage 确实 0 像素；
          旧路会存下空白图；新路交出有内容的压缩图（不是 PNG 原图）。
       2. 模拟整帧 drawImage 全失败、只有分段绘制成功：仍交出有内容的图。
       3. 模拟所有画法都失败：交回原图（不存空白、不卡死选图）。
       4. readImage（头像 240px）同样缩出有内容的 JPEG。
       5. 落库 → 聊天气泡：图真渲染出内容、尺寸比例不变。
       6. 超长图（1080×8000）正常比例缩到高 900 且有内容。
       7. 零控制台异常。
   跑法：node tools/_smoke_tall_image.cjs
         XZ_SERVE=dist node tools/_smoke_tall_image.cjs（量产物；静态仍读源码）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tall-image-' + Date.now());
const VW = 430, VH = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const coreSrc = src('js/core.js');
const mediaSrc = src('js/media.js');

console.log('=== 竖长图不再空白（' + (process.env.XZ_SERVE === 'dist' ? 'dist 产物' : '源码') + '） ===');

console.log('\n[A] 静态接线');
ok('core 有像素抽检 canvasHasInk', /function canvasHasInk\(c\)/.test(coreSrc));
ok('  · 抽检整张画布 alpha（全透明＝没画出来）',
  /getImageData\(0, 0, w, h\)\.data/.test(coreSrc) && /if \(d\[i\] > 2\) return true;/.test(coreSrc));
ok('core 有安全缩放 drawScaledCanvas', /function drawScaledCanvas\(img, sw, sh, tw, th, how\)/.test(coreSrc));
ok('  · 软件/分段画布带 willReadFrequently', /c\.getContext\('2d', \{ willReadFrequently: true \}\)/.test(coreSrc));
ok('  · 分段画一次 1024px 高的条',
  /var band = Math\.max\(256, Math\.min\(sh, 1024\)\);/.test(coreSrc) &&
  /g\.drawImage\(img, 0, sy, sw, sy2 - sy, 0, dy0, tw, dy1 - dy0\);/.test(coreSrc));
ok('readImageScaled：竖长/大图风险闸（竖长 1.6 倍或最长边 > 4096）',
  /var risk = \(sh > sw \* 1\.6\) \|\| Math\.max\(sw, sh\) > 4096;/.test(coreSrc));
ok('  · 安全路三级：软件画布 → createImageBitmap 缩放 → 分段',
  /nextSafe\(0\)/.test(coreSrc) && /createImageBitmap\(img, \{ resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' \}\)/.test(coreSrc) &&
  /nextSafe\(2\)/.test(coreSrc) && /drawScaledCanvas\(img, sw, sh, tw, th, 'tile'\)/.test(coreSrc));
ok('  · 全画不出像素时原图兜底（≤12MB 交回原图，不存空白）',
  /String\(fr\.result\)\.length <= 12 \* 1024 \* 1024\) \{ cb\(fr\.result\); return; \}/.test(coreSrc));
ok('  · 正常尺寸仍走原来的 plain 快路',
  /if \(accept\(drawScaledCanvas\(img, sw, sh, tw, th, 'plain'\)\)\) return;/.test(coreSrc));
ok('readImage（头像/配图 240px）同口径用 drawScaledCanvas + 像素抽检',
  /var tries = \(sh > sw \* 1\.6 \|\| Math\.max\(sw, sh\) > 4096\) \? \['soft', 'tile'\] : \['plain', 'soft', 'tile'\];/.test(coreSrc) &&
  /if \(canvasHasInk\(c\)\) \{ cb\(enc\(c\) \|\| fr\.result\); return; \}/.test(coreSrc));
ok('  · 旧直写 readImage 整块已撤', !/c\.getContext\('2d'\)\.drawImage\(img, 0, 0, c\.width, c\.height\)/.test(coreSrc));
ok('media pickFiles 仍把图交给 readImageScaled（不需要改）',
  /XZ\.readImageScaled\(f, 900, function \(picked\)/.test(mediaSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const SPORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + SPORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws; const errors = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const pg = list.find(t => t.type === 'page');
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const tok = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ti=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.readImageScaled && !!XZ.readImage`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    const tok2 = tok + 'b';
    await send('Page.navigate', { url: BASE + '?_ti=' + tok2 + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && !!XZ.readImageScaled && !!XZ.readImage`).catch(() => false);
      if (ready) { await sleep(300); break; }
      await sleep(150);
    }

    /* 页面里的量具小工具：造竖长图 File、抽检图内容、模拟安卓画布故障 */
    await ev(`(function(){
      window.__TT = {
        mk: function(w, h){
          return new Promise(function(res){
            var c = document.createElement('canvas'); c.width = w; c.height = h;
            var g = c.getContext('2d');
            g.fillStyle = '#f4e7dc'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#d2472e'; g.fillRect(0, 0, w, Math.round(h * 0.3));
            g.fillStyle = '#2d8a5d'; g.fillRect(0, Math.round(h * 0.3), w, Math.round(h * 0.4));
            g.fillStyle = '#2456b8'; g.fillRect(0, Math.round(h * 0.7), w, Math.round(h * 0.3));
            g.fillStyle = '#fff'; g.fillRect(Math.round(w * 0.2), Math.round(h * 0.1), Math.round(w * 0.6), Math.round(h * 0.07));
            c.toBlob(function(b){ res(new File([b], 'tall-' + w + 'x' + h + '.png', { type: 'image/png' })); }, 'image/png');
          });
        },
        dataUrl: function(file){
          return new Promise(function(res){ var fr = new FileReader(); fr.onload = function(){ res(String(fr.result || '')); }; fr.readAsDataURL(file); });
        },
        inspect: function(u){
          return new Promise(function(res){
            if (!u) { res({ w: 0, h: 0, ink: 0, prefix: '', len: 0 }); return; }
            var im = new Image();
            im.onload = function(){
              var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
              var g = c.getContext('2d', { willReadFrequently: true });
              g.drawImage(im, 0, 0, c.width, c.height);
              var d = g.getImageData(0, 0, c.width, c.height).data, n = 0;
              for (var i = 3; i < d.length; i += 4 * 41) if (d[i] > 2) n++;
              res({ w: im.naturalWidth, h: im.naturalHeight, ink: n, prefix: String(u).slice(0, 24), len: String(u).length });
            };
            im.onerror = function(){ res({ w: 0, h: 0, ink: 0, prefix: 'ERR', len: String(u).length }); };
            im.src = u;
          });
        },
        read: function(f, maxPx, opts){
          return new Promise(function(res, rej){
            XZ.readImageScaled(f, maxPx, function(u){ res(u); }, function(e){ rej(e); }, opts);
          });
        },
        readSmall: function(f){
          return new Promise(function(res, rej){
            XZ.readImage(f, function(u){ res(u); }, function(e){ rej(e); });
          });
        },
        patch: function(mode){
          if (!window.__od) { window.__od = CanvasRenderingContext2D.prototype.drawImage; window.__og = HTMLCanvasElement.prototype.getContext; }
          HTMLCanvasElement.prototype.getContext = function(type, opts){
            var g = window.__og.apply(this, arguments);
            try { if (g && type === '2d' && opts && opts.willReadFrequently) g.__xzSoft = true; } catch (e) {}
            return g;
          };
          CanvasRenderingContext2D.prototype.drawImage = function(src){
            var hh = src && (src.naturalHeight || src.height || 0);
            var ww = src && (src.naturalWidth || src.width || 0);
            var tall = hh > ww * 1.6 || hh > 1200;
            if (mode === 'gpu' && tall && !this.__xzSoft) return;
            if (mode === 'tile' && tall && arguments.length <= 5) return;
            if (mode === 'none' && tall) return;
            return window.__od.apply(this, arguments);
          };
        },
        restore: function(){
          CanvasRenderingContext2D.prototype.drawImage = window.__od;
          HTMLCanvasElement.prototype.getContext = window.__og;
        }
      };
    })()`);

    console.log('\n[B1] 模拟 GPU 画布画竖长图全空白（iQOO Neo7 病根）');
    const b1 = await ev(`(async function(){
      var file = await __TT.mk(1080, 2400);
      var du = await __TT.dataUrl(file);
      var im = new Image(); await new Promise(function(r,j){ im.onload=r; im.onerror=j; im.src=du; });
      __TT.patch('gpu');
      /* 反向对照：普通（硬件加速）画布照旧 5 参整帧画 → 在这台模拟机上就是 0 像素 */
      var rc = document.createElement('canvas'); rc.width = 405; rc.height = 900;
      var rg = rc.getContext('2d'); rg.drawImage(im, 0, 0, 405, 900);
      var rd = rg.getImageData(0, 0, 405, 900).data, rink = 0;
      for (var i = 3; i < rd.length; i += 4 * 41) if (rd[i] > 2) rink++;
      var out = '';
      try { out = await __TT.read(file, 900, { anim: true }); } catch (e) { out = 'ERR:' + e; }
      __TT.restore();
      var info = await __TT.inspect(out);
      return { rink: rink, info: info, sameOrig: out === du };
    })()`);
    ok('反向对照：普通 GPU 画布整帧画竖长图 → 0 像素（故障模拟成立）', b1 && b1.rink === 0, b1 && b1.rink);
    ok('新路：竖长图缩成 405×900 的压缩图（不是 PNG 原图）',
      b1 && b1.info.w === 405 && b1.info.h === 900 && b1.info.prefix.indexOf('data:image/') === 0 && b1.info.prefix.indexOf('data:image/png') !== 0,
      b1 && JSON.stringify(b1.info));
    ok('  · 图里真有内容（非空白：抽检有大量实像素）', b1 && b1.info.ink > 500, b1 && b1.info.ink);

    console.log('\n[B2] 模拟整帧 drawImage 全失败、只有竖条分段成功');
    const b2 = await ev(`(async function(){
      var file = await __TT.mk(1080, 2400);
      __TT.patch('tile');
      var out = '';
      try { out = await __TT.read(file, 900, { anim: true }); } catch (e) { out = 'ERR:' + e; }
      __TT.restore();
      var info = await __TT.inspect(out);
      return { info: info };
    })()`);
    ok('分段兜底：仍交出 405×900 有内容的图',
      b2 && b2.info.w === 405 && b2.info.h === 900 && b2.info.ink > 500 && b2.info.prefix.indexOf('data:image/png') !== 0,
      b2 && JSON.stringify(b2.info));

    console.log('\n[B3] 模拟所有画法都画不出像素 → 交回原图');
    const b3 = await ev(`(async function(){
      var file = await __TT.mk(1080, 2400);
      var du = await __TT.dataUrl(file);
      __TT.patch('none');
      var out = '';
      try { out = await __TT.read(file, 900, { anim: true }); } catch (e) { out = 'ERR:' + e; }
      __TT.restore();
      var info = await __TT.inspect(out);
      return { info: info, sameOrig: out === du };
    })()`);
    ok('全失败兜底：原样交回原图（不存空白、不卡死选图）',
      b3 && b3.sameOrig === true && b3.info.w === 1080 && b3.info.h === 2400 && b3.info.prefix.indexOf('data:image/png') === 0,
      b3 && JSON.stringify(b3.info) + ' sameOrig=' + (b3 && b3.sameOrig));

    console.log('\n[B4] readImage（头像/配图 240px）同样不空白');
    const b4 = await ev(`(async function(){
      var file = await __TT.mk(1080, 2400);
      __TT.patch('gpu');
      var out = '';
      try { out = await __TT.readSmall(file); } catch (e) { out = 'ERR:' + e; }
      __TT.restore();
      var info = await __TT.inspect(out);
      return { info: info };
    })()`);
    ok('readImage：缩成 108×240 JPEG 且有内容',
      b4 && b4.info.w === 108 && b4.info.h === 240 && b4.info.ink > 30 && b4.info.prefix.indexOf('data:image/jpeg') === 0,
      b4 && JSON.stringify(b4.info));

    console.log('\n[B5] 超长图（1080×8000）正常比例缩到高 900 且有内容');
    const b5 = await ev(`(async function(){
      var file = await __TT.mk(1080, 8000);
      __TT.patch('gpu');
      var out = '';
      try { out = await __TT.read(file, 900, { anim: true }); } catch (e) { out = 'ERR:' + e; }
      __TT.restore();
      var info = await __TT.inspect(out);
      return { info: info };
    })()`);
    const expW = Math.round(1080 * (900 / 8000));
    ok('1080×8000 → ' + expW + '×900 且有内容',
      b5 && b5.info.w === expW && b5.info.h === 900 && b5.info.ink > 100 && b5.info.prefix.indexOf('data:image/png') !== 0,
      b5 && JSON.stringify(b5.info));

    console.log('\n[B6] 落库 → 聊天气泡里真渲染出内容');
    const b6a = await ev(`(async function(){
      var file = await __TT.mk(1080, 2400);
      __TT.patch('gpu');
      var out = '';
      try { out = await __TT.read(file, 900, { anim: true }); } catch (e) { out = 'ERR:' + e; }
      __TT.restore();
      var r = await XZ.media.putData(out);
      XZ.push('me', '', { kind: 'image', imgKind: 'image', media: r.key, inline: r.inline || '' });
      XZ.touch();
      return { key: r.key, hasInline: !!r.inline };
    })()`);
    ok('压缩后的长图落进本机库', b6a && !!b6a.key && b6a.hasInline === false, b6a && b6a.key);
    let domInfo = null;
    for (let i = 0; i < 30; i++) {
      domInfo = await ev(`(function(){
        var ims = document.querySelectorAll('#chatList .msg-bubble.pic.photo img');
        var im = ims[ims.length - 1];
        if (!im || !im.getAttribute('src') || !im.complete || !im.naturalWidth) return null;
        var r = im.getBoundingClientRect();
        return { w: im.naturalWidth, h: im.naturalHeight, src: im.getAttribute('src'), boxW: Math.round(r.width), boxH: Math.round(r.height) };
      })()`).catch(() => null);
      if (domInfo) break;
      await sleep(150);
    }
    ok('聊天气泡里的图取回来了（405×900）', domInfo && domInfo.w === 405 && domInfo.h === 900, domInfo && JSON.stringify({ w: domInfo.w, h: domInfo.h }));
    let domPix = null;
    if (domInfo) domPix = await ev(`__TT.inspect(${JSON.stringify(domInfo.src)})`);
    ok('聊天气泡里渲染出真实内容（非空白）', domPix && domPix.ink > 500, domPix && JSON.stringify(domPix));
    ok('气泡按比例出框（高 320、宽约 144，没删减）',
      domInfo && domInfo.boxH === 320 && Math.abs(domInfo.boxW - 144) <= 2,
      domInfo && JSON.stringify({ w: domInfo.boxW, h: domInfo.boxH }));

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具本身出错：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
})();
