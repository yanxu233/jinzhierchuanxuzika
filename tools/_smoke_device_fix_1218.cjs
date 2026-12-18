/* ===========================================================
   _smoke_device_fix_1218.cjs — 小米 17T Pro 两处复现口径（2026-12-18）
   ------------------------------------------------------------
   用户报：
     ①「打开就是这个字号，我按回大字号，重新打开还是会变回去小字号」
     ②「表情包和圖還是不顯示（不只信是這樣）」
   量具守：
     [A] 系统字号：未手动设开关时 ≤1.35 倍跟随系统（大字档不再被归一成小字）；
         1.4 倍极端放大仍归一（避免撑坏布局）；手动开关 '1'/'0' 永远说了算。
     [B] 图片取回不靠 FileReader：把 FileReader.readAsDataURL 弄失败后，
         XZ.media.src 仍给 objectURL，聊天图 / 信箱夹图 naturalWidth>0、opacity 1。
     [C] loading=lazy 兜底 armImg：未载完的懒图 900ms 后改 eager。
     [D] 零异常。
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http'); const fs = require('fs'); const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..', process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const PORT = 8995, URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-devfix-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
});
let DBG = 0, pass = 0, fail = 0;
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: DBG, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); } };
process.on('exit', () => { for (let i = 0; i < 3; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {} } });

(async () => {
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=500,1100', URL], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
  DBG = dp; let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  let id = 0; const waits = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.text || 'err') + ' :: ' + expr.slice(0, 100));
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 3, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.clear();try{indexedDB.deleteDatabase('xuzika-archive')}catch(e){}location.reload();return 1})()`);
  await sleep(1700);
  for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(120); }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});window.addEventListener('unhandledrejection',function(e){window.__errs.push('rej:'+String(e.reason&&e.reason.message||e.reason))});return 1})()`);

  console.log('\n=== A. 系统字号跟随 ===');
  const follow = await ev(`(function(){
    window.XZAndroid={ getSafeTop:function(){return 0}, isStatusBarShown:function(){return true},
      getTextZoom:function(){return 100}, setWebTextZoom:function(){}, getFontScale:function(){return 1.2} };
    var out={};
    function st(sc){ XZ.apk._fsScale0=0; window.XZAndroid.getFontScale=function(){return sc}; }
    localStorage.removeItem('xz-follow-sysfont');
    st(1.2); out.auto12=XZ.apk.followSys();
    st(1.4); out.auto14=XZ.apk.followSys();
    localStorage.setItem('xz-follow-sysfont','1'); st(1.4); out.explOn14=XZ.apk.followSys();
    localStorage.setItem('xz-follow-sysfont','0'); st(1.2); out.explOff12=XZ.apk.followSys();
    localStorage.removeItem('xz-follow-sysfont');
    return out;
  })()`);
  ok('未设开关：1.2 倍（大字档）默认跟随系统', follow.auto12 === true, follow);
  ok('未设开关：1.4 倍极端放大仍归一（不重演 iQOO 撑坏）', follow.auto14 === false, follow);
  ok('手动打开：1.4 倍也照跟', follow.explOn14 === true, follow);
  ok('手动关掉：1.2 倍也不跟', follow.explOff12 === false, follow);

  const fix = await ev(`(async function(){
    var zoom=100, calls=[], sc=1.2;
    window.XZAndroid={ getSafeTop:function(){return 0}, isStatusBarShown:function(){return true},
      getTextZoom:function(){return zoom}, setWebTextZoom:function(v){calls.push(v);zoom=v;}, getFontScale:function(){return sc} };
    XZ.apk._fsTries=2; XZ.apk._fsZ0=0; XZ.apk._fsScale0=0;
    XZ.apk.fontFix();
    var pr=document.querySelector('#xzFsProbe');
    if(!pr) return {noProbe:true};
    var out={};
    function run(s, h, z){
      sc=s; zoom=z||100; calls=[]; XZ.apk._fsZ0=0; XZ.apk._fsScale0=0; XZ.apk._fsTries=2;
      pr.getBoundingClientRect=function(){return {height:h}};
      XZ.apk.fontFix();
      return calls.slice();
    }
    localStorage.removeItem('xz-follow-sysfont');
    out.auto12=run(1.2,120,100);
    out.auto14=run(1.4,140,100);
    localStorage.setItem('xz-follow-sysfont','1'); out.explOn14=run(1.4,140,100);
    localStorage.setItem('xz-follow-sysfont','0'); out.explOff12=run(1.2,120,100);
    localStorage.removeItem('xz-follow-sysfont');
    return out;
  })()`);
  ok('fontFix：1.2 倍自动跟随（不改 textZoom）', fix && fix.auto12 && fix.auto12.length === 0, fix && fix.auto12);
  ok('fontFix：1.4 倍默认归一 → textZoom 71', fix && fix.auto14 && fix.auto14[0] === 71, fix && fix.auto14);
  ok('fontFix：手动跟随时 1.4 倍不改 textZoom', fix && fix.explOn14 && fix.explOn14.length === 0, fix && fix.explOn14);
  ok('fontFix：手动关掉时 1.2 倍归一 → textZoom 83', fix && fix.explOff12 && fix.explOff12[0] === 83, fix && fix.explOff12);
  await ev(`(function(){ try { delete window.XZAndroid; } catch(e) {} window.XZAndroid = undefined; return 1; })()`);

  console.log('\n=== B. FileReader 失败时图片仍显示（media.src / 聊天 / 信箱） ===');
  const imgRes = await ev(`(async function(){
    var png = (function(){var c=document.createElement('canvas');c.width=40;c.height=40;var g=c.getContext('2d');g.fillStyle='#d33';g.fillRect(0,0,40,40);return c.toDataURL('image/png');})();
    await XZ.idbSet('img-devfix', png);
    var orig = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function(){ var self=this; setTimeout(function(){ try{ if(self.onerror) self.onerror(new Event('error')); }catch(e){} }, 5); };
    var srcU = await XZ.media.src('img-devfix');
    XZ.push('me','',{kind:'image',imgKind:'sticker',media:'img-devfix'}, XZ.contactId());
    XZ.touch();
    await new Promise(r=>setTimeout(r,1400));
    var chatImg = document.querySelector('#chatList .msg-bubble.pic img');
    var box=document.createElement('div'); box.innerHTML='<img data-ref="idb:img-devfix">'; document.body.appendChild(box);
    XZ.fillImgRefs(box);
    await new Promise(r=>setTimeout(r,700));
    var mailImg = box.querySelector('img');
    function info(im){ if(!im) return null; var cs=getComputedStyle(im); return {srcHead:String(im.src||'').slice(0,5), nw:im.naturalWidth, op:cs.opacity, disp:cs.display, vis:cs.visibility}; }
    var out = { srcHead:String(srcU||'').slice(0,5), srcOk:!!srcU, chat:info(chatImg), mail:info(mailImg) };
    box.remove();
    FileReader.prototype.readAsDataURL = orig;
    return out;
  })()`);
  ok('media.src 不靠 FileReader，直接给 objectURL', imgRes && imgRes.srcOk && imgRes.srcHead === 'blob:', imgRes);
  ok('聊天图看得见（naturalWidth=40 / opacity 1）', imgRes && imgRes.chat && imgRes.chat.nw === 40 && imgRes.chat.op === '1' && imgRes.chat.disp !== 'none', imgRes && imgRes.chat);
  ok('信箱夹图看得见（fillImgRefs + .arrive 摘除兜底）', imgRes && imgRes.mail && imgRes.mail.nw === 40 && imgRes.mail.op === '1' && imgRes.mail.vis !== 'hidden', imgRes && imgRes.mail);

  console.log('\n=== C. 懒加载兜底 armImg ===');
  const arm = await ev(`(async function(){
    var png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lz0PAAAAAElFTkSuQmCC';
    var im=document.createElement('img'); im.loading='lazy'; document.body.appendChild(im);
    Object.defineProperty(im,'complete',{configurable:true,get:function(){return false;}});
    XZ.media.armImg(im);
    im.setAttribute('src',png);
    await new Promise(r=>setTimeout(r,1150));
    var out=im.loading;
    im.remove();
    return out;
  })()`);
  ok('900ms 后仍是未载完的 lazy 图改 eager（重挂 src）', arm === 'eager', arm);

  const errs = await ev(`window.__errs`);
  ok('全程零异常', !errs || errs.length === 0, errs);
  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  await send('Browser.close').catch(() => {});
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
