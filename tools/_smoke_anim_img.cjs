/* ===========================================================
   _smoke_anim_img.cjs — 表情包/图片：动图原样留字节（2026-12-06）

   用户报「表情包莫名其妙不支持动图」。
   病根：XZ.readImageScaled 一律 drawImage 进 canvas 再 toDataURL，
   GIF/APNG/动画 WebP 过这一道只剩第一帧。

   本支量三件事：
   A. 静态：core 有 animKindOf 与 opts.anim 旁路；media 两级都透传 opts；
      字卡库/我的表情包/聊天发图三处都传了 { anim: true }。
   B. 运行期：手搓一枚两帧 GIF（GIF89a + NETSCAPE2.0 + 两个 GCE/图像块），
      经 readImageScaled(..., {anim:true}) 回来的 dataURL 与原件逐字节相同；
      不带 opts 的旧路则被重新编码（反向对照）。
      ⚠ 2026-12-12 起不设大小上限：>1MB 的动图原样交回 File/Blob（不经 base64），
      2MB 与 7MB（过旧 6MB 线）都必须原字节保留、能进库读回。
   C. 落库：同一份字节经 XZ.media.putData 进 IDB、XZ.media.url 取回仍是
      原 dataURL，<img> 能解码；XZ.addCards 后 stickerGroups(true) 里能找到这把钥匙。

   跑法：node tools/_smoke_anim_img.cjs（自起随机端口）
         XZ_SERVE=dist node tools/_smoke_anim_img.cjs（量产物；静态仍读源码）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const PORT_HTTP = 20000 + Math.floor(Math.random() * 20000);
const ROOT_DIR = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-anim-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

/* 手搓两帧 1×1 GIF89a：GCT 2 色 + NETSCAPE2.0 循环 + 两个 GCE/图像块。
   LZW 数据用 1×1 的经典 44 01；结构合法就够，两帧内容一样也无妨。 */
function animGif() {
  var b = [];
  function push() { for (var i = 0; i < arguments.length; i++) b.push(arguments[i]); }
  function ascii(t) { for (var i = 0; i < t.length; i++) b.push(t.charCodeAt(i)); }
  ascii('GIF89a');
  push(0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00);          /* 1×1，有全局色表 */
  push(0x00, 0x00, 0x00, 0xFF, 0xFF, 0xFF);                /* 黑 / 白 */
  push(0x21, 0xFF, 0x0B); ascii('NETSCAPE2.0'); push(0x03, 0x01, 0x00, 0x00, 0x00);
  for (var f = 0; f < 2; f++) {
    push(0x21, 0xF9, 0x04, 0x00, 0x0A, 0x00, 0x00, 0x00);  /* GCE：delay 10/100s */
    push(0x2C, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00);
    push(0x02, 0x02, 0x44, 0x01, 0x00);                    /* LZW min 2 + 数据块 */
  }
  push(0x3B);                                              /* trailer */
  return Buffer.from(b);
}
const GIF_B64 = animGif().toString('base64');

/* ---------- 静态（永远读源码：dist 是 minify 过的） ---------- */
const SRC_CORE = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const SRC_MEDIA = fs.readFileSync(path.join(ROOT, 'js/media.js'), 'utf8');
const SRC_CARDS = fs.readFileSync(path.join(ROOT, 'js/view-cards.js'), 'utf8');
const SRC_CX = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');

console.log('\n[A] 静态接线');
ok('core 不再给动图设大小上限（旧 ANIM_MAX 闸已撤）',
  !/file\.size > XZ\.ANIM_MAX/.test(SRC_CORE) && !/XZ\.ANIM_MAX\s*=/.test(SRC_CORE));
ok('  · 小/大分界 ANIM_BLOB_MIN', /XZ\.ANIM_BLOB_MIN\s*=\s*1 \* 1024 \* 1024;/.test(SRC_CORE));
ok('  · 大动图原样交回 File/Blob（不经 base64）',
  /file\.size > XZ\.ANIM_BLOB_MIN\) \{ cb\(file\); return; \}/.test(SRC_CORE));
ok('  · 内联兜底只给小图（ANIM_INLINE_MAX）',
  /XZ\.ANIM_INLINE_MAX\s*=\s*6 \* 1024 \* 1024;/.test(SRC_CORE) &&
  /function inlineFallback\(v, done\)/.test(SRC_MEDIA) &&
  /v\.size > cap/.test(SRC_MEDIA));
ok('core 有 animKindOf（按文件头认）', /XZ\.animKindOf\s*=\s*function/.test(SRC_CORE));
ok('  · 认 GIF 头', /b\[0\] === 0x47[\s\S]{0,60}return 'gif'/.test(SRC_CORE));
ok('  · 认 APNG 的 acTL', /0x61[\s\S]{0,40}0x54[\s\S]{0,40}0x4C\) return 'apng'/.test(SRC_CORE));
ok('  · 认动画 WebP 的 ANIM', /0x41[\s\S]{0,40}0x4E[\s\S]{0,40}0x49[\s\S]{0,40}0x4D\) return 'webp'/.test(SRC_CORE));
ok('readImageScaled 收第五参 opts', /XZ\.readImageScaled = function \(file, maxPx, cb, onErr, opts\)/.test(SRC_CORE));
ok('  · 只认 opts.anim', /if \(!\(opts && opts\.anim\)/.test(SRC_CORE));
ok('  · 先读 200KB 文件头再判', /readAsArrayBuffer\(file\.slice\(0, 200000\)\)/.test(SRC_CORE));
ok('  · 动图走 readAsDataURL 原样读', /raw\.readAsDataURL\(file\)/.test(SRC_CORE));
ok('media.pickFiles 收 opts', /function pickFiles\(multiple, cb, onErr, opts\)/.test(SRC_MEDIA));
ok('media.pickImage / pickImages 都透传 opts',
  /function pickImage\(cb, onErr, opts\)/.test(SRC_MEDIA) &&
  /function pickImages\(cb, onErr, opts\)/.test(SRC_MEDIA));
ok('media 两条压缩调用都带上 opts', (SRC_MEDIA.match(/\}, opts\);/g) || []).length >= 2);
ok('字卡库 pickPictures 传 { anim: true, srcMenu: true }',
  /function pickPictures\(g\)[\s\S]{0,1200}\}, \{ anim: true, srcMenu: true \}\);/.test(SRC_CARDS));
ok('我的表情包添图传 { anim: true }',
  /readImageScaled\(file, XZ\.picPx[\s\S]{0,80}got, bad, \{ anim: true \}\)/.test(SRC_CX));
ok('聊天发图 pickImages 传 { anim: true }',
  /function sendImage\(\)[\s\S]{0,900}\}, \{ anim: true \}\);/.test(SRC_CX));

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT_DIR, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });

    const token = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + token + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!XZ.readImageScaled`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }

    console.log('\n[B] animKindOf 按字节认');
    const kinds = await ev(`(function(){
      function u(a){ return new Uint8Array(a); }
      var gif = u([0x47,0x49,0x46,0x38,0x39,0x61,0,0,0,0,0,0]);
      var pngPlain = u([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0,0,0,0,0x49,0x44,0x41,0x54,0,0,0,0]);
      var apng = u([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0,0,0,0x0D,0x61,0x63,0x54,0x4C,0,0,0,0,0x49,0x44,0x41,0x54]);
      var webp = u([0x52,0x49,0x46,0x46,0x10,0,0,0,0x57,0x45,0x42,0x50,0x41,0x4E,0x49,0x4D,0,0,0,0]);
      return [XZ.animKindOf(gif), XZ.animKindOf(pngPlain), XZ.animKindOf(apng), XZ.animKindOf(webp)].join(',');
    })()`);
    ok('GIF 认成 gif', kinds.split(',')[0] === 'gif', kinds);
    ok('普通 PNG 不当动图', kinds.split(',')[1] === '', kinds);
    ok('APNG 认成 apng', kinds.split(',')[2] === 'apng', kinds);
    ok('动画 WebP 认成 webp', kinds.split(',')[3] === 'webp', kinds);

    console.log('\n[C] 读图旁路（逐字节）');
    const r = await ev(`(function(){
      var b64 = ${JSON.stringify(GIF_B64)};
      var bin = atob(b64), arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      var file = new File([arr], 'a.gif', { type: 'image/gif' });
      function read(opts) {
        return new Promise(function(res, rej) {
          XZ.readImageScaled(file, 900, function(u){ res(u); }, function(e){ rej(e); }, opts);
        });
      }
      var original = 'data:image/gif;base64,' + b64;
      return read({ anim: true }).then(function(keep) {
        return read().then(function(plain) {
          return {
            keep: keep,
            plain: plain,
            original: original,
            keepSame: keep === original,
            plainSame: plain === original,
            plainIsGif: String(plain).indexOf('data:image/gif') === 0
          };
        });
      });
    })()`);
    ok('带 { anim: true }：dataURL 与原件逐字节相同', r && r.keepSame === true, r && (r.keep || '').slice(0, 34));
    ok('  · 仍是 data:image/gif', r && String(r.keep).indexOf('data:image/gif') === 0);
    ok('不带 opts：仍被重新编码（旧路反向对照）', r && r.plainSame === false && r.plainIsGif === false, r && (r.plain || '').slice(0, 30));

    console.log('\n[C2] 不设大小上限（大动图原样交回 Blob）');
    const big = await ev(`(function(){
      var b64 = ${JSON.stringify(GIF_B64)};
      var bin = atob(b64), head = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) head[i] = bin.charCodeAt(i);
      function bigFile(n) {
        var arr = new Uint8Array(n);
        for (var i = 0; i < head.length && i < n; i++) arr[i] = head[i];
        return new File([arr], 'big.gif', { type: 'image/gif' });
      }
      function read(f) {
        return new Promise(function(res, rej) {
          XZ.readImageScaled(f, 900, function(v){ res(v); }, function(e){ rej(e); }, { anim: true });
        });
      }
      var f2 = bigFile(2 * 1024 * 1024), f7 = bigFile(7 * 1024 * 1024);
      return read(f2).then(function(v2) {
        return read(f7).then(function(v7) {
          return XZ.idbSet('img-bigtest', v2).then(function() {
            return XZ.idbGet('img-bigtest').then(function(u) {
              return {
                isBlob2: (typeof Blob !== 'undefined' && v2 instanceof Blob),
                size2: v2 && v2.size, type2: v2 && v2.type,
                isBlob7: (typeof Blob !== 'undefined' && v7 instanceof Blob),
                size7: v7 && v7.size,
                storedGif: String(u).indexOf('data:image/gif') === 0,
                storedLen: String(u).length
              };
            });
          });
        });
      });
    })()`);
    ok('2MB 动图：原样交回 Blob（不再压成静图）',
      big && big.isBlob2 === true && big.size2 === 2 * 1024 * 1024 && big.type2 === 'image/gif',
      big && (big.size2 + 'B ' + big.type2));
    ok('7MB 动图（过旧 6MB 线）同样原样保留', big && big.isBlob7 === true && big.size7 === 7 * 1024 * 1024);
    ok('大动图进库、读回仍是 data:image/gif', big && big.storedGif === true && big.storedLen > 2.6e6);

    console.log('\n[D] 落库与取回');
    const d = await ev(`(function(){
      var original = ${JSON.stringify('data:image/gif;base64,' + GIF_B64)};
      return XZ.media.putData(original).then(function(x){
        return XZ.media.url(x.key).then(function(u){
          var g = XZ.newGroup({ name: '动图量具', category: '表情包', scope: 'public' });
          var n = XZ.addCards(g.id, ['idb:' + x.key]);
          var gs = XZ.stickerGroups(true).filter(function(y){ return y.id === g.id; });
          return {
            hasKey: !!x.key,
            urlSame: u === original,
            isGif: String(u).indexOf('data:image/gif') === 0,
            added: n,
            found: gs.length === 1,
            inList: !!(gs[0] && gs[0].list.indexOf('idb:' + x.key) >= 0)
          };
        });
      });
    })()`);
    ok('media.putData 存下这把钥匙', d && d.hasKey === true);
    ok('复存的字节取回后仍是 data:image/gif', d && d.urlSame === true && d.isGif === true);
    ok('进库＝一把 idb: 钥匙，不铺 base64', d && d.added === 1 && d.found === true && d.inList === true);

    const dec = await ev(`(function(){
      var src = ${JSON.stringify('data:image/gif;base64,' + GIF_B64)};
      var im = new Image();
      im.src = src;
      if (im.decode) return im.decode().then(function(){ return true; }, function(){ return false; });
      return new Promise(function(res){ im.onload = function(){ res(true); }; im.onerror = function(){ res(false); }; });
    })()`);
    ok('原样字节能被 <img> 解码（浏览器认这张 GIF）', dec === true);

    ok('零未捕获异常', errors.length === 0, errors.join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  运行出错：' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n============================================');
  console.log('  ' + (fail ? 'FAIL' : 'PASS') + '  ' + pass + ' pass / ' + fail + ' fail' + (process.env.XZ_SERVE === 'dist' ? '  [dist]' : ''));
  console.log('============================================\n');
  process.exit(fail ? 1 : 0);
})();
