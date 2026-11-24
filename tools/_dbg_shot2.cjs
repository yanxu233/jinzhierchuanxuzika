'use strict';
const fs = require('fs'); const http = require('http'); const os = require('os'); const path = require('path');
const { spawn } = require('child_process'); const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8797;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-shot2-' + Date.now());
process.on('exit', function(){ try{ fs.rmSync(PROFILE, {recursive:true, force:true}); }catch(e){} });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const server = spawn('python', ['-m','http.server',String(PORT_HTTP),'--bind','127.0.0.1'], {cwd: ROOT, stdio:'ignore'});
  const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+PROFILE,'--window-size=430,920','about:blank'], {stdio:'ignore'});
  let ws;
  try {
    for (let i=0;i<80;i++){ try{ await new Promise((res,rej)=>{ http.get(BASE, r=>{r.resume();r.on('end',res);}).on('error',rej); }); break; }catch(e){ await sleep(150); } }
    await sleep(400);
    let devPort=0;
    for (let i=0;i<80&&!devPort;i++){ try{ devPort=Number(String(fs.readFileSync(path.join(PROFILE,'DevToolsActivePort'),'utf8')).split('\n')[0])||0; }catch(e){} if(!devPort) await sleep(150); }
    const getJSON=(p)=>new Promise((res,rej)=>{ http.get({host:'127.0.0.1',port:devPort,path:p},(r)=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s));}catch(e){rej(e);}});}).on('error',rej); });
    let list=null; for(let i=0;i<40;i++){ try{ list=await getJSON('/json/list'); if(list&&list.length) break; }catch(e){} await sleep(250); }
    const page=(list||[]).find(t=>t.type==='page'&&!/^chrome-extension:/.test(t.url||''));
    ws=new WebSocket(page.webSocketDebuggerUrl,{perMessageDeflate:false});
    await new Promise((res,rej)=>{ws.on('open',res);ws.on('error',rej);});
    let id=0; const waits=new Map();
    ws.on('message',(raw)=>{const m=JSON.parse(raw); if(m.id&&waits.has(m.id)){waits.get(m.id)(m);waits.delete(m.id);}});
    const send=(method,params)=>new Promise((res)=>{const mid=++id;waits.set(mid,res);ws.send(JSON.stringify({id:mid,method,params:params||{}}));});
    const ev=async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.result&&r.result.exceptionDetails){throw new Error('ev:'+expr.slice(0,60));}return r.result&&r.result.result?r.result.result.value:undefined;};
    await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride',{width:430,height:920,deviceScaleFactor:2,mobile:true});
    await send('Page.navigate',{url:BASE+'#/home'});
    for(let i=0;i<80;i++){ if(await ev(`typeof XZ==='object'`).catch(()=>false)) break; await sleep(150); }
    await sleep(500);
    console.log('gate:', await ev(`(function(){
      var g = document.querySelector('.gate, .entry, .splash, .welcome, [class*=gate], [class*=entry]');
      return g ? g.className : 'none';
    })()`));
    /* 找可点的进门元素 */
    console.log(await ev(`(function(){
      var cands = Array.from(document.querySelectorAll('button, .pbtn, [class*=enter], [class*=go]'));
      return cands.slice(0,12).map(function(b){return b.tagName+'.'+String(b.className).slice(0,30)+' :: '+b.textContent.slice(0,16);}).join(' | ');
    })()`));
  } catch(e){ console.log('ERR', e.message); }
  finally { try{ws&&ws.close();}catch(e){} try{chrome.kill();}catch(e){} try{server.kill();}catch(e){} }
  process.exit(0);
})();
