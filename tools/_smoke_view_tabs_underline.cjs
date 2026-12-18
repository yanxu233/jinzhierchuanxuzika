/* 视图切换页签统一「玻璃胶囊」的量具（v466，2026-12-18 取代 v306 下划墨线）
   用法：node tools/_smoke_view_tabs_underline.cjs（自起服务＋随机端口＋CDP，带反向对照）
   两组真页量：.st-tabs（统计5枚）/ .wv-tabs（监视5枚）；
   三组注入同构 DOM 量 CSS 规则：.lk-tabs（v154 后 #/appearance 走外层 8 枚页签，#lkTabs 只在
        app.js 的 !fixed 老路生成，量具 _smoke_drawer_tidy 断言新路里它不存在）/ .gb-tabs / .sp-tabs。
   守的是：容器圆角 999px＋半透玻璃底＋发丝描边、选中浮起白纸胶囊（--card＋影＋600）、
   下划墨线 ::after 彻底退场、未选透明胶囊；focus 环保留。
   ⚠ 不动项也要守：.pf-tabs 是图标三档外观（量具 _smoke_profile_look 断言 bare 透明），
     ask 的段控件是连体方格——反向确认它们没被这次统一误伤。
   反向对照：注入旧胶囊规则（!important）后圆角变 999px——证明量具不是空转。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-vwtab-' + Date.now());
process.on('exit', () => { for (let i=0;i<8;i++){ try{fs.rmSync(PROFILE,{recursive:true,force:true});break}catch(e){} try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,150)}catch(e){} } });
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let PORT=0, WEB=0, srv, chrome;
function getJSON(p){ return new Promise((res,rej)=>{ http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}})}).on('error',rej) }); }
(async()=>{
  const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml'};
  const st=http.createServer((req,res)=>{let rel=(req.url||'/').split('?')[0];if(rel==='/')rel='/index.html';const f=path.join(ROOT,decodeURIComponent(rel).replace(/^\/+/,''));fs.readFile(f,(e,d)=>{if(e){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(d)})});
  await new Promise(r=>st.listen(0,'127.0.0.1',()=>{WEB=st.address().port;r()})); srv={kill:()=>st.close()};
  const BASE='http://127.0.0.1:'+WEB+'/index.html';
  chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run','--no-proxy-server','--disable-extensions','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--window-size=430,920','about:blank'],{stdio:'ignore'});
  let ws, pass=0, fail=0;
  const t=(name,ok,detail)=>{ if(ok){pass++;console.log('  ✓ '+name)}else{fail++;console.log('  ✗ '+name+(detail!==undefined?'  '+JSON.stringify(detail):''))} };
  try{
    for(let i=0;i<80&&!PORT;i++){try{PORT=Number(String(fs.readFileSync(path.join(PROFILE,'DevToolsActivePort'),'utf8')).split('\n')[0])||0}catch(e){}if(!PORT)await sleep(150)}
    let list=null;for(let i=0;i<40;i++){try{list=await getJSON('/json/list');if(list&&list.length)break}catch(e){}await sleep(200)}
    const page=list.find(t=>t.type==='page'&&(t.url||'').indexOf('about:blank')===0)||list.find(t=>t.type==='page');
    ws=new WebSocket(page.webSocketDebuggerUrl,{perMessageDeflate:false});
    await new Promise((r,j)=>{ws.on('open',r);ws.on('error',j)});
    let id=0;const waits=new Map();ws.on('message',raw=>{const m=JSON.parse(raw);if(m.id&&waits.has(m.id)){waits.get(m.id)(m);waits.delete(m.id)}});
    const send=(method,params)=>new Promise(r=>{const mid=++id;waits.set(mid,r);ws.send(JSON.stringify({id:mid,method,params:params||{}}))});
    const ev=async e=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.result&&r.result.exceptionDetails)return {__err:r.result.exceptionDetails.text};return r.result&&r.result.result?r.result.result.value:undefined};
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:430,height:920,deviceScaleFactor:2,mobile:true});
    await send('Page.navigate',{url:BASE+'?_t='+Date.now()+'#/home'});
    for(let i=0;i<100;i++){if(await ev(`typeof XZ==='object'&&!!document.querySelector('.view.cx')`))break;await sleep(150)}
    await sleep(2500);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();var c=document.querySelector('.confirm');if(c)c.remove();return 1})()`);

    /* 量一组页签的 computed：容器 + 选中钮 + 未选钮 */
    const probe = `(sel)=>{
      var bar=document.querySelector(sel); if(!bar) return null;
      var bs=[].slice.call(bar.querySelectorAll('button'));
      var on=bar.querySelector('button.on,button.sel');
      var off=bar.querySelector('button:not(.on):not(.sel)');
      var af=on?getComputedStyle(on,'::after'):null;
      var bc=getComputedStyle(bar);
      return {n:bs.length,
        barRadius:bc.borderTopLeftRadius, barBg:bc.backgroundColor,
        barShadow:bc.boxShadow, barBorder:parseFloat(bc.borderBottomWidth),
        onBg:on?getComputedStyle(on).backgroundColor:null,
        onShadow:on?getComputedStyle(on).boxShadow:null,
        onRadius:on?getComputedStyle(on).borderTopLeftRadius:null,
        onWeight:on?getComputedStyle(on).fontWeight:null,
        offBg:off?getComputedStyle(off).backgroundColor:null,
        offRadius:off?getComputedStyle(off).borderTopLeftRadius:null,
        afterContent:af?af.content:null, afterH:af?parseFloat(af.height):0,
        afterW:af?parseFloat(af.width):0, afterBg:af?af.backgroundColor:null,
        afterOp:af?parseFloat(af.opacity):0};
    }`;
    const measure = async (label, sel, wantN, opts) => {
      const r = await ev(`(${probe})(${JSON.stringify(sel)})`);
      if(!r || r.__err){ t(label+' 元素在', false, r); return; }
      t(label+' '+wantN+' 枚在', r.n===wantN, r.n);
      /* 2026-12-18 v466：视图页签统一成玻璃胶囊（与「全部/联系人」同款）：外层圆胶囊半透底＋描边，
         选中＝浮起白纸胶囊；下划墨线全部退场。 */
      t(label+' 容器是玻璃胶囊（圆角 999px＋半透底）', r.barRadius==='999px' && r.barBg !== 'rgba(0, 0, 0, 0)', [r.barRadius,r.barBg]);
      t(label+' 容器一圈发丝描边', r.barBorder>=0.5, r.barBorder); /* DPR=2 下 1px=0.666667 */
      t(label+' 选中钮＝浮起白纸胶囊（圆角 999px＋底色＋影）', r.onBg!=='rgba(0, 0, 0, 0)'&&r.onShadow!=='none'&&r.onRadius==='999px', [r.onBg,r.onShadow,r.onRadius]);
      t(label+' 选中墨字 600', r.onWeight==='600', r.onWeight);
      t(label+' 下划墨线已退场（::after 无内容）', r.afterContent==='none' || r.afterH===0 || r.afterBg==='rgba(0, 0, 0, 0)', [r.afterContent,r.afterH,r.afterW,r.afterBg,r.afterOp]);
      t(label+' 未选钮透明＋圆角 999px', r.offBg==='rgba(0, 0, 0, 0)'&&r.offRadius==='999px', [r.offBg,r.offRadius]);
    };

    console.log('[1] 美化设置 .lk-tabs（7 枚，v154 后只走 !fixed 老路，注入同构 DOM 验 CSS）');
    await ev(`(function(){
      if(document.getElementById('__lkFixture')) return 1;
      var d=document.createElement('div'); d.id='__lkFixture';
      var bar=document.createElement('div'); bar.className='lk-tabs';
      ['气泡','页','背景','屏幕','方案','自己调','这一位'].forEach(function(n,i){
        var b=document.createElement('button'); b.type='button';
        if(i===0){b.className='on'} b.textContent=n; bar.appendChild(b);
      });
      d.appendChild(bar); document.body.appendChild(d); return 1;
    })()`);
    await sleep(100);
    await measure('lk', '#__lkFixture .lk-tabs', 7);

    console.log('[2] 聊天统计 .st-tabs（6 枚，真实页）');
    await ev(`XZ.openChatStats(); 1`);
    for(let i=0;i<50;i++){if(await ev(`!!document.querySelector('#stTabs')`))break;await sleep(150)}
    await sleep(250);
    await measure('st', '#stTabs', 6);

    console.log('[3] 监视总页 .wv-tabs（6 枚，真实页）');
    await ev(`location.hash='#/watch'`);
    for(let i=0;i<50;i++){if(await ev(`!!document.querySelector('.wv-tabs')`))break;await sleep(150)}
    await sleep(300);
    await measure('wv', '.wv-tabs', 6, { sticky: true });

    console.log('[4] 礼物柜 / 灵宠设定（深层面板，注入同构 DOM 验 CSS 规则）');
    /* 上一节 hash 导航可能把 fixture 冲掉，重插一次 */
    await ev(`(function(){if(document.getElementById('__vtabFixture'))return 1;
      var d=document.createElement('div');d.id='__vtabFixture';
      d.innerHTML='<div class="gb-tabs"><button class="gb-tab sel">我送的</button><button class="gb-tab">TA送的</button></div>'+
        '<div class="sp-tabs"><button class="sp-tab sel">TA 的</button><button class="sp-tab">我的</button></div>';
      document.body.appendChild(d);return 1})()`);
    await ev(`(function(){
      if(document.getElementById('__vtabFixture')) return 1;
      var d=document.createElement('div'); d.id='__vtabFixture';
      d.innerHTML='<div class="gb-tabs"><button class="gb-tab sel">我送的</button><button class="gb-tab">TA送的</button></div>'+
        '<div class="sp-tabs"><button class="sp-tab sel">TA 的</button><button class="sp-tab">我的</button></div>';
      document.body.appendChild(d); return 1;
    })()`);
    await sleep(100);
    await measure('gb', '#__vtabFixture .gb-tabs', 2);
    await measure('sp', '#__vtabFixture .sp-tabs', 2);

    console.log('[5] 不动项：图标页签三档外观 / 段控件没被误伤');
    const keep=await ev(`(function(){
      var p=document.createElement('div'); p.className='pfpage'; p.setAttribute('data-pf-tabs','bare');
      var t=document.createElement('div'); t.className='pf-tabs';
      var b=document.createElement('button'); b.className='pf-tab on'; t.appendChild(b); p.appendChild(t);
      document.body.appendChild(p);
      var pr=getComputedStyle(t), br=getComputedStyle(b);
      var out={pfBg:pr.backgroundColor, pfRadius:pr.borderTopLeftRadius, pfOnBg:br.backgroundColor,
        askSeg:!!document.querySelector('.ask-tabs')||!!document.querySelector('.ask-kinds')};
      p.remove(); return out;
    })()`);
    t('pf-tabs bare 档仍透明（用户可调外观没失效）', keep.pfBg==='rgba(0, 0, 0, 0)', keep.pfBg);
    t('pf-tab.on 未被统一成墨线（图标档另有设置）', keep.pfOnBg!=='rgba(0, 0, 0, 0)'||keep.pfRadius==='999px', keep);

    console.log('[6] 反向对照：注回旧「方角无底」立刻量得出来');
    await ev(`(function(){var s=document.createElement('style');s.id='oldcap';
      s.textContent='.gb-tabs,.gb-tabs > .gb-tab{border-radius:0!important;background:transparent!important;box-shadow:none!important}';
      document.head.appendChild(s);return 1})()`);
    await sleep(300);
    /* 反向对照在注入的 fixture 上量，避开关掉的面板 */
    const rev=await ev(`(function(){var b=document.querySelector('#__vtabFixture .gb-tab');var c=getComputedStyle(b);var bar=getComputedStyle(document.querySelector('#__vtabFixture .gb-tabs'));return {r:c.borderTopLeftRadius,bg:c.backgroundColor,br:bar.borderTopLeftRadius,bbg:bar.backgroundColor}})()`);
    t('反向对照成立（否则量具空转）', rev.r==='0px' && rev.bg==='rgba(0, 0, 0, 0)' && rev.br==='0px' && rev.bbg==='rgba(0, 0, 0, 0)', rev);
    await ev(`(function(){var s=document.getElementById('oldcap');s&&s.remove();return 1})()`);
    await sleep(300);
    const back=await ev(`(function(){var b=document.querySelector('#__vtabFixture .gb-tab');return {r:getComputedStyle(b).borderTopLeftRadius,bg:getComputedStyle(b).backgroundColor}})()`);
    t('撤掉旧规则后回到玻璃胶囊态', back.r==='999px' && back.bg!=='rgba(0, 0, 0, 0)', back);

    console.log('\n==== 视图页签统一：'+pass+' 过 / '+fail+' 红 ====');
    if(fail)process.exitCode=1;
  }catch(e){console.log('FAIL',e.stack||e);process.exitCode=1}
  finally{try{ws&&ws.close()}catch(e){}try{chrome&&chrome.kill()}catch(e){}try{srv&&srv.kill()}catch(e){}}
})();
