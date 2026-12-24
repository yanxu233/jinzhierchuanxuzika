/* 回复设置组别条改「玻璃胶囊」的量具（v466，2026-12-18 取代 v304 下划墨线）
   用法：node tools/_smoke_ta_group_tabs.cjs（自起服务＋随机端口＋CDP，带反向对照）
   守的是：五枚＝玻璃胶囊（--card-2 外层＋发丝边、选中浮起白纸胶囊）、下划墨线退场、
   数字退成右上小标、切组照旧。反向对照：注回旧方角透明规则立刻量得出来。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tabtabs-' + Date.now());
process.on('exit', () => { for (let i=0;i<8;i++){ try{fs.rmSync(PROFILE,{recursive:true,force:true});break}catch(e){} try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,150)}catch(e){} } });
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let PORT=0, WEB=0, srv, chrome;
function getJSON(p){ return new Promise((res,rej)=>{ http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}})}).on('error',rej) }); }
(async()=>{
  const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};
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
    const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.text);return r.result&&r.result.result?r.result.result.value:undefined};
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:430,height:900,deviceScaleFactor:1,mobile:true});
    await send('Page.navigate',{url:BASE});
    for(let i=0;i<100;i++){if(await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`))break;await sleep(150)}
    for(let i=0;i<80;i++){if(await ev(`!document.querySelector('#boot')||document.querySelector('#boot').classList.contains('hide')||getComputedStyle(document.querySelector('#boot')).opacity==='0'`))break;await sleep(150)}
    await ev(`XZ.splash&&XZ.splash.hide&&XZ.splash.hide();(()=>{const x=document.querySelector('.hello-x');if(x)x.click();else{const d=document.querySelector('.hello');d&&d.remove()}})()`);
    await sleep(250);
    await ev(`XZ.openTaPanel()`);
    await sleep(350);

    let pass=0, fail=0;
    const t=(name,ok,detail)=>{ if(ok){pass++;console.log('  ✓ '+name)}else{fail++;console.log('  ✗ '+name+(detail!==undefined?'  '+JSON.stringify(detail):''))} };

    console.log('[1] 形制：页头墨线，不是胶囊');
    const shape=await ev(`(()=>{
      const bar=document.querySelector('#pcGroups'); if(!bar)return null;
      const bs=[].slice.call(bar.querySelectorAll('button[data-tg]'));
      const on=bar.querySelector('button.on'), off=bar.querySelector('button:not(.on)');
      const cs=bs.map(b=>getComputedStyle(b));
      const af=on?getComputedStyle(on,'::after'):null;
      const ic=on&&on.querySelector('i')?getComputedStyle(on.querySelector('i')):null;
      return {n:bs.length,
        radii:cs.map(c=>c.borderTopLeftRadius), borders:cs.map(c=>c.borderTopStyle),
        bgs:cs.map(c=>c.backgroundColor), heights:cs.map(c=>parseFloat(c.minHeight)),
        onBg:on?getComputedStyle(on).backgroundColor:null, onShadow:on?getComputedStyle(on).boxShadow:null,
        onColor:on?getComputedStyle(on).color:null, onWeight:on?getComputedStyle(on).fontWeight:null,
        offColor:off?getComputedStyle(off).color:null,
        barBorder:getComputedStyle(bar).borderBottomWidth,
        barBg:getComputedStyle(bar).backgroundColor,
        afterContent:af?af.content:null, afterH:af?parseFloat(af.height):0,
        afterW:af?parseFloat(af.width):0, afterBg:af?af.backgroundColor:null,
        iPos:ic?ic.position:null, iTop:ic?ic.top:null, iSize:ic?parseFloat(ic.fontSize):0,
        labels:bs.map(b=>b.textContent.trim())};
    })()`);
    t('五枚页签在', !!shape && shape.n===5, shape&&shape.n);
    /* 形制的关键是 border:0（没有胶囊外框）＋透明底＋底下一根墨线；
       border-radius 在 border:0 时不影响任何可见形状（现行 CSS 写 999px 也读作
       「无外框」）。别再按字面的 0px 判——那条规则被并行线改成 999px 后
       成了一记假红（2026-12-07 核）。 */
    t('五枚都是胶囊按钮（圆角 999px＋无描边）', !!shape && shape.radii.every(r=>r==='999px') && shape.borders.every(b=>b==='none'), shape&&[shape.radii,shape.borders]);
    t('容器是半透玻璃胶囊（--card-2 底＋一圈发丝描边）', !!shape && parseFloat(shape.barBorder)>=0.5 && shape.barBg!=='rgba(0, 0, 0, 0)', shape&&[shape.barBorder,shape.barBg]);
    t('选中＝墨字 600＋浮起白纸胶囊（底色＋影）', !!shape && shape.onWeight==='600' && shape.onBg!=='rgba(0, 0, 0, 0)' && shape.onShadow!=='none', shape&&[shape.onBg,shape.onShadow,shape.onWeight]);
    t('下划墨线已退场（::after 无内容）', !!shape && (shape.afterContent==='none' || shape.afterH===0 || shape.afterBg==='rgba(0, 0, 0, 0)'), shape&&[shape.afterContent,shape.afterH,shape.afterW,shape.afterBg]);
    t('数字退成右上小标', !!shape && shape.iPos==='relative' && parseFloat(shape.iTop)<0 && shape.iSize>=10, shape&&[shape.iPos,shape.iTop,shape.iSize]);
    /* 行数是面板的账：聊天 15→17（12-04/05 的两行）、主动 3→7（「TA 陪你解压」「TA 吹泡泡」
       12-05 加，12-06 又加「TA 折纸飞机」）；12-07 再加「TA 揉你的精神体」等 →10；
       12-08 「抽取冷却」落在**界面与其他**组（它不是聊天里的某件事）→其他 5；
       同一天「小玩意一起调」（吹泡泡/爱心/烟花共用一格间隔）也在主动组 →11。
       加了行就同步这里，别让它变成「假红」。 */
    /* 2026-12-08：主动六行（开口/红包/礼物/外卖/心愿/监视）从聊天组搬来，
       泡泡/纸飞机/爱心/烟花/揉/日程/字符另立「小玩意」→ 11/8/8/11/5。 */
    t('五组文字与数字都可读', !!shape && shape.labels.join('|')==='聊天11|信箱8|主动9|小玩意16|其他5', shape&&shape.labels);

    console.log('[2] 切组照旧');
    await ev(`(()=>{const b=document.querySelector('#pcGroups [data-tg="1"]');b&&b.click();return 1})()`);
    await sleep(200);
    const sw=await ev(`(()=>({on:document.querySelector('#pcGroups button.on').getAttribute('data-tg'),
      shown:[].slice.call(document.querySelectorAll('.pcard[data-ta-group]')).filter(s=>!s.hidden).map(s=>s.getAttribute('data-ta-group'))}))()`);
    t('点信箱＝只摊信箱那张卡', sw.on==='1' && sw.shown.join()==='1', sw);
    await ev(`(()=>{const b=document.querySelector('#pcGroups [data-tg="0"]');b&&b.click();return 1})()`);
    await sleep(150);

    console.log('[3] 反向对照：注回旧方角/透明立刻量得出来');
    await ev(`(()=>{const s=document.createElement('style');s.id='oldcap';s.textContent='#pcGroups,#pcGroups button{border-radius:0!important;background:transparent!important;box-shadow:none!important}';document.head.appendChild(s);return 1})()`);
    await sleep(250);
    const rev=await ev(`(()=>{const c=getComputedStyle(document.querySelector('#pcGroups button'));return {r:c.borderTopLeftRadius,bg:c.backgroundColor,sh:c.boxShadow}})()`);
    t('反向对照成立（否则量具空转）', rev.r==='0px' && rev.bg==='rgba(0, 0, 0, 0)' && rev.sh==='none', rev);
    await ev(`(()=>{const s=document.getElementById('oldcap');s&&s.remove();return 1})()`);
    await sleep(250);
    const back=await ev(`(()=>{const c=getComputedStyle(document.querySelector('#pcGroups button'));return {r:c.borderTopLeftRadius,bg:c.backgroundColor,sh:c.boxShadow}})()`);
    t('撤掉旧规则后回到玻璃胶囊态', back.r==='999px' && back.bg!=='rgba(0, 0, 0, 0)', back);

    console.log('\n==== 回复设置组别条：'+pass+' 过 / '+fail+' 红 ====');
    if(fail)process.exitCode=1;
  }catch(e){console.log('FAIL',e.stack||e);process.exitCode=1}
  finally{try{ws&&ws.close()}catch(e){}try{chrome&&chrome.kill()}catch(e){}try{srv&&srv.kill()}catch(e){}}
})();
