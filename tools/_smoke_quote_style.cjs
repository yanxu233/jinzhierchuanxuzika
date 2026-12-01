/* 冒烟：聊天美化 · 引用样式选择器（2026-11-19）
   node tools/_smoke_quote_style.cjs
   走真实 CDP：开面板 → 5 档齐全 → 逐档点击即时改 data-qstyle + 存盘 →
   预览区带引用块 → 刷新后保留 → 脏值回退 0。 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.XZ_PORT) || 8766;
const URL = process.env.XZ_URL || 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-qsmoke-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8',
  '.js':'application/javascript;charset=utf-8','.png':'image/png','.svg':'image/svg+xml',
  '.json':'application/json','.jpg':'image/jpeg','.woff2':'font/woff2' };
const srv = http.createServer((req,res)=>{
  let p=decodeURIComponent(req.url.split('?')[0]); if(p==='/')p='/index.html';
  fs.readFile(path.join(ROOT,p),(e,d)=>{ if(e){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(d); });
});
let DBG=0;
const getJSON=p=>new Promise((res,rej)=>{http.get({host:'127.0.0.1',port:DBG,path:p},r=>{let s='';
  r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}})}).on('error',rej)});

let pass=0, fail=0;
function ok(name, cond, detail){ if(cond){pass++;console.log('  PASS '+name)} else {fail++;console.log('  FAIL '+name+(detail?' :: '+detail:''))} }

(async()=>{
  const alreadyUp = await new Promise(res => {
    const req = http.get(URL, { timeout: 1500 }, r => {
      let s = '';
      r.on('data', d => { if (s.length < 4096) s += d; });
      r.on('end', () => res(r.statusCode === 200 && /序字卡/.test(s) && /js\/(core|app)\.js/.test(s)));
    });
    req.on('timeout', () => { req.destroy(); res(false); });
    req.on('error', () => res(false));
  });
  if (!alreadyUp) await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try{fs.unlinkSync(path.join(PROFILE,'DevToolsActivePort'))}catch(e){}
  const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
    '--remote-debugging-port=0','--user-data-dir='+PROFILE,'--window-size=430,900','about:blank'],{stdio:'ignore'});
  let dp=0; for(let i=0;i<80&&!dp;i++){try{dp=Number(String(fs.readFileSync(path.join(PROFILE,'DevToolsActivePort'),'utf8')).split('\n')[0])||0}catch(e){} if(!dp)await sleep(150)}
  DBG=dp; let list=null; for(let i=0;i<40;i++){try{list=await getJSON('/json/list');if(list&&list.length)break}catch(e){}await sleep(250)}
  const page=(list||[]).find(t=>t.type==='page'); if(!page)throw new Error('no page');
  const ws=new WebSocket(page.webSocketDebuggerUrl,{perMessageDeflate:false});
  await new Promise((res,rej)=>{ws.on('open',res);ws.on('error',rej)});
  let id=0;const waits=new Map();
  ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&waits.has(m.id)){waits.get(m.id)(m);waits.delete(m.id)}});
  const send=(method,params)=>new Promise(res=>{const mid=++id;waits.set(mid,res);ws.send(JSON.stringify({id:mid,method,params:params||{}}))});
  const ev=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
    if(r.result&&r.result.exceptionDetails){const d=r.result.exceptionDetails;throw new Error((d.text||'err')+' :: '+(d.exception&&(d.exception.description||d.exception.value)||''))}
    return r.result&&r.result.result?r.result.result.value:undefined};

  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled',{cacheDisabled:true});
  await send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:2,mobile:true});
  await send('Page.navigate',{url:URL+'#/home'}); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
  await sleep(1400);
  for(let i=0;i<50;i++){if(await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`))break;await sleep(100)}
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(800);

  /* 默认落样式 0 */
  ok('默认 data-qstyle=0', (await ev(`document.documentElement.getAttribute('data-qstyle')`))==='0');

  /* 开美化面板 */
  await ev(`XZ.openBeautySettings()`); await sleep(350);
  ok('面板已开', await ev(`!!document.querySelector('.sheet-full')`));
  const box=await ev(`(function(){var b=document.querySelector('.lk-sw[data-lk="qstyle"]');return b?b.querySelectorAll('button').length:0})()`);
  ok('引用样式有 5 档', box===5, 'got '+box);
  const names=await ev(`Array.from(document.querySelectorAll('.lk-sw[data-lk="qstyle"] button')).map(b=>b.title).join(',')`);
  ok('档位文案正确', names==='引号,发丝,浅底,边线,素字', names);
  const pv=await ev(`document.querySelectorAll('.lk-pv .msg-quote').length`);
  ok('预览区带 2 个引用块', pv===2, 'got '+pv);
  ok('默认选中第 0 档', await ev(`document.querySelector('.lk-sw[data-lk="qstyle"] button').classList.contains('on')`));

  /* 逐档点击：即时改属性 + 存盘 */
  const expect=['0','1','2','3','4'];
  for(let i=0;i<5;i++){
    await ev(`(function(){var bs=document.querySelectorAll('.lk-sw[data-lk="qstyle"] button');bs[${i}].click();return 1})()`);
    await sleep(120);
    const attr=await ev(`document.documentElement.getAttribute('data-qstyle')`);
    const saved=await ev(`XZ.data.settings.look.qstyle`);
    ok('点档 '+i+' 即时生效', attr===expect[i], 'attr='+attr);
    ok('点档 '+i+' 已存盘', (i===0?saved===null||saved===undefined:saved===i), 'saved='+saved);
  }

  /* 刷新后保留（停在档 4） */
  await ev(`location.reload()`); await sleep(1400);
  for(let i=0;i<50;i++){if(await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`))break;await sleep(100)}
  ok('刷新后保留档 4', (await ev(`document.documentElement.getAttribute('data-qstyle')`))==='4',
     await ev(`document.documentElement.getAttribute('data-qstyle')`));

  /* 脏值回退 0 */
  await ev(`XZ.data.settings.look.qstyle=99;XZ.applyLook()`);
  ok('越界脏值回退 0', (await ev(`document.documentElement.getAttribute('data-qstyle')`))==='0');
  await ev(`XZ.data.settings.look.qstyle=-1;XZ.applyLook()`);
  ok('负值回退 0', (await ev(`document.documentElement.getAttribute('data-qstyle')`))==='0');

  console.log('\n结果：'+pass+' PASS / '+fail+' FAIL');
  ws.close(); chrome.kill(); if (srv.listening) srv.close();
  process.exit(fail?1:0);
})().catch(e=>{console.error('FAIL',e);try{if(srv.listening)srv.close()}catch(_){}process.exit(1)});
