/* UI 精致化回归（2026-12-04）：字卡库抽屉默认收起、书脊收紧；
   抽字符三列大格；美化引导默认折叠。跑法：node tools/_smoke_ui_refine.cjs（自起 8854） */
'use strict';
const fs=require('fs'),http=require('http'),os=require('os'),path=require('path');
const {spawn}=require('child_process');const WebSocket=require('ws');
const ROOT=path.resolve(__dirname,'..'),PORT=8854,URL='http://127.0.0.1:'+PORT+'/index.html';
const PROFILE=path.join(os.tmpdir(),'xz-ui-refine-'+Date.now());
const CHROME=process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mime={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'application/javascript;charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'};
let pass=0,fail=0;function ok(n,c,x){if(c){pass++;console.log('  PASS '+n)}else{fail++;console.log('  FAIL '+n+(x!==undefined?' → '+JSON.stringify(x):''))}}
const css=fs.readFileSync(path.join(ROOT,'css/muse-views.css'),'utf8');
const cards=fs.readFileSync(path.join(ROOT,'js/view-cards.js'),'utf8');
const glyph=fs.readFileSync(path.join(ROOT,'js/view-glyph.js'),'utf8');
ok('字卡库抽屉条常显（无折叠摘要；标题＋芯片＋新建都在 DOM 里）', /lib-dw-hd/.test(cards)&&/lib-dwlist/.test(cards)&&/libDwNew/.test(cards)&&!/libDwToggle/.test(cards)&&!/drawerOpen = false/.test(cards));
ok('抽字符图案放大到 30px 且带中文名', /glyphEmblemHTML\(o, 30\)/.test(glyph)&&/class="zh"/.test(glyph));
ok('CSS 有三列大格与 11px 中文名', /\.gp-grid\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(css)&&/\.gp-c \.zh\{[^}]*font-size:11px/.test(css));
(async()=>{
  const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p==='/')p='/index.html';fs.readFile(path.join(ROOT,p),(e,d)=>{if(e){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream'});res.end(d)})});
  await new Promise(r=>srv.listen(PORT,'127.0.0.1',r));
  const chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--no-proxy-server','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+PROFILE,'--window-size=430,920',URL],{stdio:'ignore'});
  let ws,errs=[];
  try{
    let dp=0;for(let i=0;i<80&&!dp;i++){try{dp=+fs.readFileSync(path.join(PROFILE,'DevToolsActivePort'),'utf8').split('\n')[0]}catch(e){}if(!dp)await sleep(120)}
    const gj=p=>new Promise((res,rej)=>http.get({host:'127.0.0.1',port:dp,path:p},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}})}).on('error',rej));
    let list;for(let i=0;i<40;i++){try{list=await gj('/json/list');if(list.length)break}catch(e){}await sleep(150)}
    const pg=list.find(t=>t.type==='page'&&/index/.test(t.url));ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
    let id=0;const waits=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.text);if(m.id&&waits.has(m.id)){waits.get(m.id)(m);waits.delete(m.id)}};
    const send=(method,params={})=>new Promise(res=>{const mid=++id;waits.set(mid,res);ws.send(JSON.stringify({id:mid,method,params}))});
    const ev=async expr=>{const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});if(r.result&&r.result.exceptionDetails){errs.push(r.result.exceptionDetails.text);throw new Error('eval')}return r.result.result.value};
    await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:430,height:920,deviceScaleFactor:2,mobile:true});
    await send('Page.navigate',{url:URL+'#/home'});await sleep(1000);await ev(`if(XZ.splash)XZ.splash.hide()`);await sleep(300);
    await ev(`XZ.go('cards')`);await sleep(700);
    ok('抽屉条常显（旧折叠摘要钮已撤）',await ev(`!!document.querySelector('#libDwBar') && !document.querySelector('#libDwToggle') && !document.querySelector('#libDwDetail')`));
    const dwVis = await ev(`(function(){
      var bar=document.querySelector('#libDwBar');
      var b=bar.querySelector('.lib-dw[data-dw]');
      var n=bar.querySelector('#libDwNew');
      var r=b?b.getBoundingClientRect():null;
      var rn=n?n.getBoundingClientRect():null;
      return {n:bar.querySelectorAll('.lib-dw[data-dw]').length, h:r?Math.round(r.height):0,
        add:!!n, addH:rn?Math.round(rn.height):0, txt:bar.textContent||''};
    })()`);
    ok('所有抽屉芯片默认可见（≥1 枚，主芯片≥44px 好点）',dwVis.n>=1 && dwVis.h>=44,JSON.stringify(dwVis));
    ok('常显「＋ 新建抽屉」与「管理抽屉」',dwVis.add && dwVis.addH>=44 && /新建抽屉/.test(dwVis.txt) && /管理抽屉/.test(dwVis.txt));
    ok('标题写明「抽屉」且只有一个时说明可新建',/抽屉/.test(dwVis.txt) && /现在只有「全部」/.test(dwVis.txt));
    ok('三本书签收成紧凑分段（高度 ≤50px）',await ev(`(function(){var h=Math.round(document.querySelector('.lib-head .lib-tab').getBoundingClientRect().height);return h>=40&&h<=50;})()`));
    ok('书册计数字号收小到 10.5px',await ev(`getComputedStyle(document.querySelector('.lib-head .lib-tab .bc')).fontSize`)==='10.5px');
    await ev(`XZ.go('glyph')`);await sleep(700);
    ok('字符格三列',await ev(`getComputedStyle(document.querySelector('.gp-grid')).gridTemplateColumns.split(' ').length`)===3);
    ok('字符格高 94px',await ev(`Math.round(document.querySelector('.gp-c').getBoundingClientRect().height)`)===94);
    ok('图案 30px',await ev(`getComputedStyle(document.querySelector('.gp-c .ge')).fontSize`)==='30px');
    ok('中文名显示且 11px',await ev(`!!document.querySelector('.gp-c .zh')&&getComputedStyle(document.querySelector('.gp-c .zh')).fontSize==='11px'`));
    await ev(`XZ.go('appearance')`);await sleep(800);
    ok('美化引导默认折叠',await ev(`document.querySelector('#apGuide').classList.contains('is-folded')&&document.querySelector('#apGuideBody').hidden`));
    ok('零异常',errs.length===0,errs);
  }catch(e){fail++;console.log('  FAIL 运行异常 → '+(e&&e.message))}
  finally{try{ws&&ws.close()}catch(e){}chrome.kill();srv.close();for(let i=0;i<8;i++){try{fs.rmSync(PROFILE,{recursive:true,force:true});break}catch(e){}await sleep(120)}}
  console.log('\n结果：'+pass+' PASS / '+fail+' FAIL\n');process.exit(fail?1:0);
})();
