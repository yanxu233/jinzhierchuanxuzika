/* 截「回复设置」页现状：node tools/_shot_ta_panel.cjs（自起服务＋动态端口） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tashot-' + Date.now());
process.on('exit', () => { for (let i=0;i<8;i++){ try{fs.rmSync(PROFILE,{recursive:true,force:true});break}catch(e){} try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,150)}catch(e){} } });
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let PORT=0, WEB=0, srv, chrome;
function getJSON(p){ return new Promise((res,rej)=>{ http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}})}).on('error',rej) }); }
(async()=>{
  const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
  const st=http.createServer((req,res)=>{let rel=(req.url||'/').split('?')[0];if(rel==='/')rel='/index.html';const f=path.join(ROOT,decodeURIComponent(rel).replace(/^\/+/,''));fs.readFile(f,(e,d)=>{if(e){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(d)})});
  await new Promise(r=>st.listen(0,'127.0.0.1',()=>{WEB=st.address().port;r()})); srv={kill:()=>st.close()};
  const BASE='http://127.0.0.1:'+WEB+'/index.html';
  chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run','--no-proxy-server','--disable-extensions','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--window-size=430,900','about:blank'],{stdio:'ignore'});
  let ws;
  try{
    for(let i=0;i<80&&!PORT;i++){try{PORT=Number(String(fs.readFileSync(path.join(PROFILE,'DevToolsActivePort'),'utf8')).split('\n')[0])||0}catch(e){}if(!PORT)await sleep(150)}
    let list=null;for(let i=0;i<40;i++){try{list=await getJSON('/json/list');if(list&&list.length)break}catch(e){}await sleep(200)}
    const page=list.find(t=>t.type==='page'); ws=new WebSocket(page.webSocketDebuggerUrl,{perMessageDeflate:false});
    await new Promise((r,j)=>{ws.on('open',r);ws.on('error',j)});
    let id=0;const waits=new Map();ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&waits.has(m.id)){waits.get(m.id)(m);waits.delete(m.id)}});
    const send=(method,params)=>new Promise(r=>{const mid=++id;waits.set(mid,r);ws.send(JSON.stringify({id:mid,method,params:params||{}}))});
    const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});return r.result&&r.result.result?r.result.result.value:undefined};
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:true});
    await send('Page.navigate',{url:BASE});
    for(let i=0;i<100;i++){if(await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`))break;await sleep(150)}
    for(let i=0;i<80;i++){if(await ev(`!document.querySelector('#boot')||document.querySelector('#boot').classList.contains('hide')||getComputedStyle(document.querySelector('#boot')).opacity==='0'`))break;await sleep(150)}
    await ev(`XZ.splash&&XZ.splash.hide&&XZ.splash.hide()`);
    await sleep(300);
    /* 公告浮层挡截图：点掉再截 */
    await ev(`(()=>{const x=document.querySelector('.hello-x');if(x){x.click();return 1}const d=document.querySelector('.hello');d&&d.remove();return 2})()`);
    await sleep(200);
    await ev(`XZ.openTaPanel()`);
    await sleep(400);
    console.log('收起态面板高度:', await ev(`document.querySelector('.sheet-bd').scrollHeight`));
    const bd=()=>`document.querySelector('.sheet-bd')`;
    const shot = async name => {
      const s = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
      const out = path.join(ROOT,'_shots','_ta_'+name+'.png');
      fs.writeFileSync(out,Buffer.from(s.result.data,'base64'));
      console.log('截图 →', out);
    };
    // 1. 顶部：页头说明 + 页签 + 汇总 + 跳到… + 预设
    await shot('top');
    // 2. 滚到聊天组，展开一行「多字卡拼句」
    await ev(`(()=>{const sec=document.querySelector('.pcard[data-ta-group="0"]');sec.scrollIntoView();return 1})()`);
    await sleep(200);
    await ev(`(()=>{const r=document.querySelector('.ta-row[data-ta="mc"]');const k=r.querySelector('.ta-k');k&&k.click();return 1})()`);
    await sleep(200);
    await shot('chat_group_open');
    // 3. 更多行为折叠节：收起 → 展开
    await ev(`(()=>{const h=document.querySelector('.pc-more-hd');h&&h.scrollIntoView({block:'center'});return 1})()`);
    await sleep(200);
    await shot('more_folded');
    await ev(`(()=>{const h=document.querySelector('.pc-more-hd');h&&h.click();return 1})()`);
    await sleep(200);
    await shot('more_open');
    // 4. 展开全部细调（点「展开全部」），滚到中段看密度
    await ev(`(()=>{document.querySelector('#pcQuick [data-fold]').click();return 1})()`);
    await sleep(250);
    await ev(`(()=>{const sec=document.querySelector('.pcard[data-ta-group="1"]');sec.scrollIntoView();return 1})()`);
    await sleep(200);
    await shot('mail_group_open');
    // 4. 跳到…抽屉展开（预设现在住这里；「模式」页签 2026-12-01 已退场）
    await ev(`(()=>{document.querySelector('#pcQuick .pc-quick-more').click();return 1})()`);
    await sleep(200);
    await shot('quick_open');
    // 5. 整页全长截图（行为页全展开）
    await sleep(250);
    const s5 = await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
    fs.writeFileSync(path.join(ROOT,'_shots','_ta_full.png'),Buffer.from(s5.result.data,'base64'));
    console.log('截图 →', path.join(ROOT,'_shots','_ta_full.png'));
    console.log('面板高度:', await ev(`document.querySelector('.sheet-bd').scrollHeight`));
  }catch(e){console.log('FAIL',e.stack||e)}finally{try{ws&&ws.close()}catch(e){}try{chrome&&chrome.kill()}catch(e){}try{srv&&srv.kill()}catch(e){}}
})();
