/* ===========================================================
   _smoke_font_upload_1219.cjs — 字体文件上传修复（摩托罗拉 G100，2026-12-19）
   ------------------------------------------------------------
   用户报：
     「摩托罗拉G100手机 字体文件上传不了，显示无法上传且卡住」
     「字体无法上传css了，点击上传css莫名其妙也是显示让上传文件」

   病根：
     · 上传字体走 FileReader.readAsDataURL 读整个字体文件，个别安卓 WebView
       会对用户选的文件失败/一直不回调 → 回 false 报「这个字体传不上去」且卡住；
     · 字号上限写死 6MB，中文字体常见 8~20MB 直接挡掉；
     · 文件管理器给回来的名字可能不带后缀，靠后缀认格式也会判失败；
     · 字体字节按 dataURL 整体塞进 CSS，大字体还会卡主线程。

   改法（2026-12-19）：
     · 读字节优先 File/Blob.arrayBuffer()，绕开 FileReader；有 10s 超时兜底；
     · 上限抬到 40MB；后缀缺失按文件头前 4 字节认 woff2/woff/otf/ttf；
     · 字节以 Blob 存 IDB，CSS 用 objectURL，不再拼巨型 dataURL；
     · 老档 dataURL 仍能读回；备份导出走 idbGet 默认路径仍返回 dataURL。

   本量具守：
     [A] 源码：40MB 线 / 不依赖 readAsDataURL / Blob+objectURL / 字节嗅探 /
         core 认 font 类型 / 提示文案写 40MB。
     [B] 运行期（FileReader 全被弄挂也照传）：
         ttf 字节上传成功、扩展名缺失按字节嗅探、7MB 大字成功、
         非字体拒绝且不覆盖旧配置、idbGet 仍能转回 dataURL、
         刷新后 Blob 转 objectURL 上墙、老 dataURL 档刷新仍上墙、
         清除后 @font-face 摘掉；零异常。
   跑法：node tools/_smoke_font_upload_1219.cjs        （XZ_SERVE=dist 量 dist）
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const PORT = 8996;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-fontfix-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' });
    res.end(d);
  });
});
let DBG = 0, pass = 0, fail = 0;
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: DBG, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }) }).on('error', rej) });
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n) } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? ' → ' + JSON.stringify(x) : '')) } };
process.on('exit', () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break } catch (e) {} } });

(async () => {
  console.log('\n=== A. 源码口径 ===');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const clSrc = fs.readFileSync(path.join(ROOT, 'js/custom-look.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  ok('A1 字体上限抬到 40MB（不再是 6MB）', /var MAX_FONT = 40 \* 1024 \* 1024;/.test(clSrc));
  ok('A2 uploadFont 不再用 FileReader.readAsDataURL（代码里不再调用）', !/\.readAsDataURL\s*\(/.test(clSrc) && /fontBytes\(file\)/.test(clSrc) && /file\.arrayBuffer\(\)/.test(clSrc));
  ok('A3 字节嗅探 woff2/woff/otf/ttf + 按 MIME 兜底', /function fmtSniff\(u8\)/.test(clSrc) && /0x77 && b === 0x4F && c === 0x46 && d === 0x32/.test(clSrc) && /function fmtOf\(name, type\)/.test(clSrc));
  ok('A4 存 Blob、CSS 用 objectURL、换/清时 revoke', /new Blob\(\[u8\], \{ type: mimeOfFmt\(fmt\) \}\)/.test(clSrc) && /URL\.createObjectURL\(blob\)/.test(clSrc) && /URL\.revokeObjectURL/.test(clSrc) && /XZ\.idbSet\(FONT_RAW_KEY, blob\)/.test(clSrc));
  ok('A5 boot 读原生 Blob（raw=true）并兼容老 dataURL 字符串', /XZ\.idbGet\(k, true\)/.test(clSrc) && /typeof v === 'string' && v\.indexOf\('data:'\) === 0/.test(clSrc) && /v instanceof Blob/.test(clSrc));
  ok('A6 core 的 dataURL⇄Blob 与 idbGet 都认 font 类型', (coreSrc.match(/data:\(image\|audio\|font\)/g) || []).length >= 2);
  ok('A7 blobToDataUrl 优先 arrayBuffer，FileReader 只兜底', /typeof b\.arrayBuffer === 'function'/.test(coreSrc) && /function bytesToBase64/.test(coreSrc));
  ok('A8 两处失败提示都写 40MB 并先提示正在读字体', (appSrc.match(/小于 40MB/g) || []).length >= 2 && /正在读字体/.test(appSrc));
  ok('A9 CSS 上传改走 XZ.readTextFile，app.js 不再调用 FileReader.readAsText',
    /XZ\.readTextFile\s*=\s*function/.test(coreSrc) && /XZ\.readTextFile\(f\)/.test(appSrc) && !/\.readAsText\s*\(/.test(appSrc));

  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=500,1100', BASE], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
  DBG = dp; let page = null;
  for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const waits = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      const d = r.result.exceptionDetails;
      throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 3, mobile: true });
  await send('Page.navigate', { url: BASE + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.clear();try{indexedDB.deleteDatabase('xuzika-archive')}catch(e){}location.reload();return 1})()`);
  await sleep(1700);
  for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')&&!!XZ.CustomLook`)) break; await sleep(120); }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();
    window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});
    window.addEventListener('unhandledrejection',function(e){window.__errs.push('rej:'+String(e.reason&&e.reason.message||e.reason))});return 1})()`);

  let navToken = '';
  const nav = async () => {
    navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_to=' + navToken + '#/home' });
    for (let i = 0; i < 100; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList') && !!XZ.CustomLook`);
      if (ready) { await sleep(350); return; }
      await sleep(150);
    }
    throw new Error('页面没挂起来：' + BASE);
  };

  console.log('\n=== B. 运行期：FileReader 全挂也能传 ===');
  /* 模拟个别 WebView：FileReader 的 readAsDataURL / readAsArrayBuffer 不回调（挂死）。 */
  await ev(`(function(){
    if(!window.__frBak){
      window.__frBak={d:FileReader.prototype.readAsDataURL,a:FileReader.prototype.readAsArrayBuffer,t:FileReader.prototype.readAsText};
      FileReader.prototype.readAsDataURL=function(){};
      FileReader.prototype.readAsArrayBuffer=function(){};
      FileReader.prototype.readAsText=function(){};
    }
    window.__revoked=[];var rv=URL.revokeObjectURL;URL.revokeObjectURL=function(u){window.__revoked.push(String(u));return rv.call(URL,u)};
    return 1;})()`);

  const b1 = await ev(`(async function(){
    var u8=new Uint8Array(256);u8[0]=0;u8[1]=1;u8[2]=0;u8[3]=0;u8[4]=9;u8[5]=8;u8[6]=7;u8[7]=6;
    var f=new File([u8],'摩托字体.ttf',{type:''});
    var t=Date.now(), ok=await XZ.CustomLook.uploadFont(f);
    var c=XZ.CustomLook.cfg();
    var css=document.getElementById('xzCustomFontCSS').textContent;
    var raw=await XZ.idbGet('customfont:user',true);
    return {ok:ok,ms:Date.now()-t,key:c.fontKey,name:c.fontName,fmt:c.fontFmt,on:c.on,
      blob:(css.indexOf('blob:')>=0),face:(css.indexOf('@font-face')>=0),
      rawBlob:(raw instanceof Blob),rawType:raw&&raw.type,rawSize:raw&&raw.size};})()`);
  ok('B1 FileReader 挂死也能传 .ttf（走 arrayBuffer，很快回来）', b1 && b1.ok === true && b1.ms < 5000 && b1.key === 'idb:customfont:user' && b1.fmt === 'truetype' && b1.face, b1);
  ok('B2 字体字节以 Blob 存 IDB，CSS 用 blob: URL 而非巨型 dataURL', b1 && b1.rawBlob === true && b1.rawType === 'font/ttf' && b1.rawSize === 256 && b1.blob === true, b1);

  const b3 = await ev(`(async function(){
    var u8=new Uint8Array(64);u8[0]=0x77;u8[1]=0x4F;u8[2]=0x46;u8[3]=0x32;
    var oldCss=document.getElementById('xzCustomFontCSS').textContent;
    var oldUrl=(oldCss.match(/url\\("([^"]+)"\\)/)||[])[1]||'';
    var f=new File([u8],'下载的字体文件',{type:''});
    var ok=await XZ.CustomLook.uploadFont(f);
    var c=XZ.CustomLook.cfg();
    var css=document.getElementById('xzCustomFontCSS').textContent;
    return {ok:ok,name:c.fontName,fmt:c.fontFmt,blob:(css.indexOf('blob:')>=0),
      oldUrl:oldUrl,revoked:(window.__revoked||[]).indexOf(oldUrl)>=0};})()`);
  ok('B3 文件名没后缀 → 按 wOF2 文件头认成 woff2', b3 && b3.ok === true && b3.fmt === 'woff2' && b3.blob, b3);
  ok('B4 换字体时旧 objectURL 被收回（不泄漏）', b3 && b3.oldUrl && b3.revoked === true, b3);

  const b5 = await ev(`(async function(){
    var u8=new Uint8Array(7*1024*1024);u8[0]=0x77;u8[1]=0x4F;u8[2]=0x46;u8[3]=0x32;
    var f=new File([u8],'大字库.woff2',{type:''});
    var ok=await XZ.CustomLook.uploadFont(f);
    var c=XZ.CustomLook.cfg();
    var raw=await XZ.idbGet('customfont:user',true);
    return {ok:ok,name:c.fontName,fmt:c.fontFmt,size:raw&&raw.size,isBlob:raw instanceof Blob};})()`);
  ok('B5 7MB 大字体（过旧 6MB 线）照常上传成功', b5 && b5.ok === true && b5.size === 7 * 1024 * 1024 && b5.isBlob === true, b5);

  const b6 = await ev(`(async function(){
    var c=XZ.CustomLook.cfg();
    var f=new File(['not a font at all'],'说明.txt',{type:'text/plain'});
    var bad=await XZ.CustomLook.uploadFont(f);
    var c2=XZ.CustomLook.cfg();
    return {bad:bad,key:c2.fontKey,name:c2.fontName,same:(c.fontKey===c2.fontKey&&c.fontName===c2.fontName)};})()`);
  ok('B6 非字体文件拒绝，且不覆盖已上传的好字体（反向对照）', b6 && b6.bad === false && b6.key === 'idb:customfont:user' && b6.name === '大字库.woff2', b6);

  const b7 = await ev(`(async function(){
    var v=await XZ.idbGet('customfont:user');
    return {isStr:(typeof v==='string'),head:String(v||'').slice(0,30)};})()`);
  ok('B7 备份路径 idbGet 默认仍把字体转回 dataURL（FileReader 挂死也走 arrayBuffer）', b7 && b7.isStr && b7.head.indexOf('data:font/woff2;base64,') === 0, b7);

  const b8 = await ev(`(async function(){
    var txt=await XZ.readTextFile(new File(['.msg-bubble{letter-spacing:.33px}'],'字体.css',{type:'text/css'}));
    var direct=/letter-spacing:\\.33px/.test(txt);
    XZ.openBeautySettings('font');
    await new Promise(function(r){setTimeout(r,450)});
    var inp=document.querySelector('#lkFontCssFile');
    var dt=new DataTransfer();
    dt.items.add(new File(['.msg-bubble{word-spacing:.44px}'],'字体.css',{type:'text/css'}));
    inp.files=dt.files;inp.dispatchEvent(new Event('change',{bubbles:true}));
    await new Promise(function(r){setTimeout(r,700)});
    var css=String((XZ.CustomLook.cfg().css)||'');
    return {direct:direct,has:/word-spacing:\\.44px/.test(css),len:css.length};})()`);
  ok('B8 FileReader 挂死也能读文本 / 字体 CSS 上传（走 Blob.text/arrayBuffer）', b8 && b8.direct === true && b8.has === true, b8);

  await ev(`(function(){if(window.__frBak){FileReader.prototype.readAsDataURL=window.__frBak.d;FileReader.prototype.readAsArrayBuffer=window.__frBak.a;FileReader.prototype.readAsText=window.__frBak.t;delete window.__frBak;}return 1})()`);

  console.log('\n=== C. 刷新后仍在 + 老档兼容 ===');
  const c1 = await ev(`(function(){XZ.save();return 1})()`);
  await nav();
  const c2 = await ev(`(function(){
    var c=XZ.CustomLook.cfg();var css=document.getElementById('xzCustomFontCSS').textContent;
    return {key:c.fontKey,name:c.fontName,fmt:c.fontFmt,on:c.on,face:css.indexOf('@font-face')>=0,blob:css.indexOf('blob:')>=0};})()`);
  ok('C1 刷新后从 IDB 读回 Blob 转 objectURL 上墙，字体仍是 7MB 那份', c2 && c2.key === 'idb:customfont:user' && c2.name === '大字库.woff2' && c2.fmt === 'woff2' && c2.face && c2.blob, c2);

  /* 老档：IDB 里直接存 dataURL 字符串（升级前用户的状态），刷新后仍要上墙。 */
  await ev(`new Promise(function(res,rej){
    var r=indexedDB.open('xuzika',1);
    r.onsuccess=function(){var d=r.result;var tx=d.transaction('blob','readwrite');
      tx.objectStore('blob').put('data:font/woff2;base64,d09GMgABAAAAAA','customfont:user');
      tx.oncomplete=function(){res(1)};tx.onerror=function(){rej(tx.error)};};
    r.onerror=function(){rej(r.error)};})`);
  await nav();
  const c3 = await ev(`(function(){
    var c=XZ.CustomLook.cfg();var css=document.getElementById('xzCustomFontCSS').textContent;
    return {key:c.fontKey,face:css.indexOf('@font-face')>=0,data:css.indexOf('data:font/woff2')>=0};})()`);
  ok('C2 老档 dataURL 字体字符串刷新后仍能上墙（不因升级丢字体）', c3 && c3.key === 'idb:customfont:user' && c3.face && c3.data, c3);

  const c4 = await ev(`(function(){
    XZ.CustomLook.clearFont();var c=XZ.CustomLook.cfg();
    return {key:c.fontKey,name:c.fontName,face:document.getElementById('xzCustomFontCSS').textContent};})()`);
  ok('C3 移除字体后钥匙清空、@font-face 摘掉（反向）', c4 && c4.key === '' && c4.name === '' && c4.face === '', c4);

  console.log('\n=== D. 零异常 ===');
  const errs = await ev(`window.__errs||[]`);
  ok('D1 全程无未捕获异常', Array.isArray(errs) && errs.length === 0, errs);
  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  try { ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { srv.close(); } catch (e) {}
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error('FATAL', e); process.exit(2); });
