/* 「小玩意一起调」的量具（2026-12-08）
   用户：「联系人吹泡泡 发爱心 放烟花的频率应该设置可以统一调整的功能，
         毕竟是一样的机制」→「还是不能调触发的概率啊」。
   用法：node tools/_smoke_fx_freq.cjs（自起服务＋随机端口＋CDP；XZ_SERVE=dist 时改跑 dist）
   守的是：
     · 主动组里多了一行「小玩意一起调」，两个框：间隔写 bubGapMin／heartGapMin／fireGapMin，
       概率写 taBubPct／heartPct／firePct——**不另开账**，三行各自的格子一个没少；
     · 间隔三格相等→框里显示那个数、摘要「三件都隔 N 分钟」；不等→框里留空、灰字一枚「—」；
       概率同理（出厂 30/30/20 就不等）；
     · 一起填间隔 40：三格落 40、三行里的格子当场对齐、Bubbles/Sparks 读口也是 40；
     · 一起填概率 45：三个 % 都落 45、三行里的 % 格对齐、摘要「概率 45%」；
     · 单独改爱心（间隔 25／概率 25）：这一行立刻退回「间隔各调 / 概率各调」，另两件不动；
     · 一起填 0＝都不自己来（间隔 0 与概率 0 各一条）；空着回车＝没改（不是 0）。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fxfreq-' + Date.now());
process.on('exit', () => { for (let i=0;i<8;i++){ try{fs.rmSync(PROFILE,{recursive:true,force:true});break}catch(e){} try{Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,150)}catch(e){} } });
const sleep = ms => new Promise(r=>setTimeout(r,ms));
let PORT=0, WEB=0, srv, chrome;

/* ---------- 静态：源码口径（与 dist 无关） ---------- */
const APP = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
const CORE = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
let pass = 0, fail = 0;
const t = (name, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); } };
const ok = t;
function getJSON(p){ return new Promise((res,rej)=>{ http.get({host:'127.0.0.1',port:PORT,path:p},r=>{let s='';r.on('data',d=>s+=d);r.on('end',()=>{try{res(JSON.parse(s))}catch(e){rej(e)}})}).on('error',rej) }); }

(async () => {
  (async () => {
    console.log('[0] 静态：一行写三格＋三个 %，但不另开账');
    ok('新行在小玩意组（g:3），叫「小玩意一起调」', /id:\s*'fxFreq',\s*name:\s*'小玩意一起调'/.test(APP) && /g:\s*3,\s*id:\s*'fxFreq'/.test(APP));
    ok('两个框：stFxGapMin（0~240 分）与 stFxPct（0~100 %）', /id="stFxGapMin" type="number" min="0" max="240"/.test(APP) && /id="stFxPct" type="number" min="0" max="100"/.test(APP));
    ok('间隔写的是原来那三格（没有新键）', /s\.bubGapMin = v; s\.heartGapMin = v; s\.fireGapMin = v;/.test(APP));
    ok('概率写的是原来那三枚（taBubPct/heartPct/firePct）', /s\.taBubPct = v; s\.heartPct = v; s\.firePct = v;/.test(APP));
    ok('六个键都在 core 的按人标量白名单里', ['bubGapMin','heartGapMin','fireGapMin','taBubPct','heartPct','firePct'].every(k => new RegExp("'"+k+"'").test(CORE)) && !/'taFxGapMin'/.test(CORE) && !/'taFxPct'/.test(CORE));
    ok('三行各自的格子一个没少', ['stBubGapMin','stHeartGapMin','stFireGapMin','stTaBubPct','stHeartPct','stFirePct'].every(id => APP.indexOf('id="'+id+'"') >= 0));
    ok('三行的说明指回这一行', (APP.match(/三件一起改见「小玩意一起调」/g) || []).length === 3);
    ok('一起调会重排 Bubbles 与 Sparks 的钟', /XZ\.Bubbles\.refresh\) XZ\.Bubbles\.refresh\(\)/.test(APP) && /XZ\.Sparks\.refresh\) XZ\.Sparks\.refresh\(\)/.test(APP));
  })();

  const MIME={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.mp3':'audio/mpeg','.woff2':'font/woff2'};
  const st=http.createServer((req,res)=>{let rel=(req.url||'/').split('?')[0];if(rel==='/')rel='/index.html';const f=path.join(SERVE,decodeURIComponent(rel).replace(/^\/+/,''));fs.readFile(f,(e,d)=>{if(e){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});res.end(d)})});
  await new Promise(r=>st.listen(0,'127.0.0.1',()=>{WEB=st.address().port;r()})); srv={kill:()=>st.close()};
  const BASE='http://127.0.0.1:'+WEB+'/index.html';
  chrome=spawn(CHROME,['--headless=new','--disable-gpu','--no-first-run','--no-proxy-server','--disable-extensions','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--window-size=430,900','about:blank'],{stdio:'ignore'});
  let ws;
  try{
    for(let i=0;i<80&&!PORT;i++){try{PORT=Number(String(fs.readFileSync(path.join(PROFILE,'DevToolsActivePort'),'utf8')).split('\n')[0])||0}catch(e){}if(!PORT)await sleep(150)}
    let list=null;for(let i=0;i<40;i++){try{list=await getJSON('/json/list');if(list&&list.length)break}catch(e){}await sleep(200)}
    const page=list.find(t2=>t2.type==='page'); ws=new WebSocket(page.webSocketDebuggerUrl,{perMessageDeflate:false});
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

    /* 干净起点：六格回到出厂（间隔 15/15/20、概率 30/30/20），按人落一次账 */
    await ev(`(()=>{const s=XZ.behaviorOf(XZ.contactId());['bubGapMin','heartGapMin','fireGapMin','taBubPct','heartPct','firePct'].forEach(k=>delete s[k]);XZ.save();return 1})()`);
    await ev(`XZ.openTaPanel()`);
    await sleep(350);
    await ev(`(()=>{const b=document.querySelector('#pcGroups [data-tg="3"]');b&&b.click();return 1})()`);
    await sleep(200);

    console.log('[1] 行在、出厂六格不齐（间隔 15/15/20、概率 30/30/20）');
    const s1 = await ev(`(()=>{
      const row=document.querySelector('.ta-row[data-ta="fxFreq"]');
      if(!row) return null;
      const gi=document.querySelector('#stFxGapMin'), pi=document.querySelector('#stFxPct');
      return {sum:row.querySelector('.ta-sum').textContent,
        gv:gi?gi.value:null, gp:gi?gi.placeholder:null, pv:pi?pi.value:null, pp:pi?pi.placeholder:null,
        has6:['stBubGapMin','stHeartGapMin','stFireGapMin','stTaBubPct','stHeartPct','stFirePct'].every(x=>!!document.getElementById(x))};
    })()`);
    ok('「小玩意一起调」那一行在', !!s1);
    ok('出厂读作「间隔各调 · 概率各调」', !!s1 && s1.sum === '间隔各调 · 概率各调', s1 && s1.sum);
    ok('两个框都留空、各一枚「—」', !!s1 && s1.gv === '' && s1.gp === '—' && s1.pv === '' && s1.pp === '—', s1 && [s1.gv,s1.gp,s1.pv,s1.pp]);
    ok('三行各自的六个数框都还在', !!s1 && s1.has6 === true, s1 && s1.has6);

    console.log('[2] 一起填间隔 40：三格一起落账、三格当场对齐');
    await ev(`(()=>{const row=document.querySelector('.ta-row[data-ta="fxFreq"] .ta-k');row&&row.click();return 1})()`);
    await sleep(200);
    await ev(`(()=>{const el=document.querySelector('#stFxGapMin');el.value='40';el.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(250);
    const s2 = await ev(`(()=>{
      const s=XZ.behaviorOf(XZ.contactId());
      return {bub:s.bubGapMin, heart:s.heartGapMin, fire:s.fireGapMin,
        i1:(document.querySelector('#stBubGapMin')||{}).value, i2:(document.querySelector('#stHeartGapMin')||{}).value, i3:(document.querySelector('#stFireGapMin')||{}).value,
        sum:document.querySelector('.ta-row[data-ta="fxFreq"] .ta-sum').textContent,
        now:(document.querySelector('#stFxNow')||{}).textContent,
        gb:XZ.Bubbles.gapMin(), gh:XZ.Sparks.heartGap(), gf:XZ.Sparks.fireGap(),
        toast:(function(){const a=document.querySelectorAll('.toast');return a.length?a[a.length-1].textContent:'';})()};
    })()`);
    ok('三格间隔都落成 40', s2.bub === 40 && s2.heart === 40 && s2.fire === 40, s2);
    ok('三行里的格子当场对齐（不重开面板）', Number(s2.i1) === 40 && Number(s2.i2) === 40 && Number(s2.i3) === 40, [s2.i1,s2.i2,s2.i3]);
    ok('摘要改「三件都隔 40 分钟 · 概率各调」', s2.sum === '三件都隔 40 分钟 · 概率各调', s2.sum);
    ok('「现在：…」三处间隔同额', /吹泡泡 40/.test(s2.now) && /放爱心 40/.test(s2.now) && /放烟花 40/.test(s2.now), s2.now);
    ok('三个模块的读口也是 40（不只是设置里漂亮）', s2.gb === 40 && s2.gh === 40 && s2.gf === 40, [s2.gb,s2.gh,s2.gf]);
    ok('回执说了三件一起改', /三件/.test(s2.toast) && /40/.test(s2.toast), s2.toast);

    console.log('[2b] 一起填概率 45：三个 % 一起落账');
    await ev(`(()=>{const el=document.querySelector('#stFxPct');el.value='45';el.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(250);
    const s2b = await ev(`(()=>{
      const s=XZ.behaviorOf(XZ.contactId());
      return {pb:s.taBubPct, ph:s.heartPct, pf:s.firePct,
        j1:(document.querySelector('#stTaBubPct')||{}).value, j2:(document.querySelector('#stHeartPct')||{}).value, j3:(document.querySelector('#stFirePct')||{}).value,
        pv:(document.querySelector('#stFxPct')||{}).value,
        sum:document.querySelector('.ta-row[data-ta="fxFreq"] .ta-sum').textContent,
        now:(document.querySelector('#stFxNow')||{}).textContent,
        rb:XZ.Bubbles.taPct(), rh:XZ.Sparks.heartPct(), rf:XZ.Sparks.firePct(),
        toast:(function(){const a=document.querySelectorAll('.toast');return a.length?a[a.length-1].textContent:'';})()};
    })()`);
    ok('三个概率都落成 45', s2b.pb === 45 && s2b.ph === 45 && s2b.pf === 45, s2b);
    ok('三行里的 % 格当场对齐', Number(s2b.j1) === 45 && Number(s2b.j2) === 45 && Number(s2b.j3) === 45, [s2b.j1,s2b.j2,s2b.j3]);
    ok('概率框自己显示 45', Number(s2b.pv) === 45, s2b.pv);
    ok('摘要改「三件都隔 40 分钟 · 概率 45%」', s2b.sum === '三件都隔 40 分钟 · 概率 45%', s2b.sum);
    ok('「现在：…」三个 % 同额', (s2b.now.match(/45%/g) || []).length === 3, s2b.now);
    ok('三件模块的概率读口也是 45', s2b.rb === 45 && s2b.rh === 45 && s2b.rf === 45, [s2b.rb,s2b.rh,s2b.rf]);
    ok('回执说了三件概率', /三件/.test(s2b.toast) && /45%/.test(s2b.toast), s2b.toast);

    console.log('[3] 单独调爱心：这一行退回「间隔各调 / 概率各调」，另两件不动');
    await ev(`(()=>{const el=document.querySelector('#stHeartGapMin');el.value='25';el.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(200);
    const s3 = await ev(`(()=>{
      const s=XZ.behaviorOf(XZ.contactId());
      const gi=document.querySelector('#stFxGapMin');
      return {bub:s.bubGapMin, heart:s.heartGapMin, fire:s.fireGapMin, gv:gi.value, gp:gi.placeholder,
        sum:document.querySelector('.ta-row[data-ta="fxFreq"] .ta-sum').textContent, now:(document.querySelector('#stFxNow')||{}).textContent};
    })()`);
    ok('只改了爱心的间隔（40/25/40）', s3.bub === 40 && s3.heart === 25 && s3.fire === 40, s3);
    ok('间隔框退回空＋一枚「—」', s3.gv === '' && s3.gp === '—', [s3.gv,s3.gp]);
    ok('摘要写「间隔各调 · 概率 45%」', s3.sum === '间隔各调 · 概率 45%', s3.sum);
    ok('「现在：…」跟着变', /放爱心 25/.test(s3.now), s3.now);

    await ev(`(()=>{const el=document.querySelector('#stHeartPct');el.value='25';el.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(200);
    const s3b = await ev(`(()=>{
      const s=XZ.behaviorOf(XZ.contactId());
      const pi=document.querySelector('#stFxPct');
      return {pb:s.taBubPct, ph:s.heartPct, pf:s.firePct, pv:pi.value, pp:pi.placeholder,
        sum:document.querySelector('.ta-row[data-ta="fxFreq"] .ta-sum').textContent};
    })()`);
    ok('只改了爱心的概率（45/25/45）', s3b.pb === 45 && s3b.ph === 25 && s3b.pf === 45, s3b);
    ok('概率框退回空＋一枚「—」', s3b.pv === '' && s3b.pp === '—', [s3b.pv,s3b.pp]);
    ok('摘要写「间隔各调 · 概率各调」', s3b.sum === '间隔各调 · 概率各调', s3b.sum);

    console.log('[4] 空着回车＝没改（不是 0）');
    await ev(`(()=>{const a=document.querySelector('#stFxGapMin'),b=document.querySelector('#stFxPct');a.value='';b.value='';a.dispatchEvent(new Event('change',{bubbles:true}));b.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(200);
    const s4 = await ev(`(()=>{const s=XZ.behaviorOf(XZ.contactId());return {bub:s.bubGapMin,heart:s.heartGapMin,fire:s.fireGapMin,pb:s.taBubPct,ph:s.heartPct,pf:s.firePct}})()`);
    ok('空值没有把六格写成 0', s4.bub === 40 && s4.heart === 25 && s4.fire === 40 && s4.pb === 45 && s4.ph === 25 && s4.pf === 45, s4);

    console.log('[5] 一起填 0＝三件都不自己来（间隔 0、概率 0 各一条）');
    await ev(`(()=>{const el=document.querySelector('#stFxGapMin');el.value='0';el.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(220);
    const s5 = await ev(`(()=>{
      const s=XZ.behaviorOf(XZ.contactId());
      return {bub:s.bubGapMin, heart:s.heartGapMin, fire:s.fireGapMin,
        sum:document.querySelector('.ta-row[data-ta="fxFreq"] .ta-sum').textContent,
        toast:(function(){const a=document.querySelectorAll('.toast');return a.length?a[a.length-1].textContent:'';})(),
        gb:XZ.Bubbles.gapMin(), gh:XZ.Sparks.heartGap(), gf:XZ.Sparks.fireGap()};
    })()`);
    ok('三格间隔都落 0', s5.bub === 0 && s5.heart === 0 && s5.fire === 0, s5);
    ok('摘要写「三件都不自己来 · 概率各调」', s5.sum === '三件都不自己来 · 概率各调', s5.sum);
    ok('间隔读口也是 0（＝不排钟）', s5.gb === 0 && s5.gh === 0 && s5.gf === 0, [s5.gb,s5.gh,s5.gf]);
    ok('回执不提「隔 0 分钟」', !/隔 0 分钟/.test(s5.toast) && /手动/.test(s5.toast), s5.toast);

    await ev(`(()=>{const el=document.querySelector('#stFxPct');el.value='0';el.dispatchEvent(new Event('change',{bubbles:true}));return 1})()`);
    await sleep(220);
    const s5b = await ev(`(()=>{
      const s=XZ.behaviorOf(XZ.contactId());
      return {pb:s.taBubPct, ph:s.heartPct, pf:s.firePct,
        sum:document.querySelector('.ta-row[data-ta="fxFreq"] .ta-sum').textContent,
        toast:(function(){const a=document.querySelectorAll('.toast');return a.length?a[a.length-1].textContent:'';})(),
        rb:XZ.Bubbles.taPct(), rh:XZ.Sparks.heartPct(), rf:XZ.Sparks.firePct()};
    })()`);
    ok('三个概率都落 0', s5b.pb === 0 && s5b.ph === 0 && s5b.pf === 0, s5b);
    ok('摘要写「三件都不自己来 · 概率 0%」', s5b.sum === '三件都不自己来 · 概率 0%', s5b.sum);
    ok('概率读口也是 0', s5b.rb === 0 && s5b.rh === 0 && s5b.rf === 0, [s5b.rb,s5b.rh,s5b.rf]);
    ok('回执说了 0%', /0%/.test(s5b.toast), s5b.toast);

    console.log('[6] 恢复出厂，零异常');
    await ev(`(()=>{const s=XZ.behaviorOf(XZ.contactId());['bubGapMin','heartGapMin','fireGapMin','taBubPct','heartPct','firePct'].forEach(k=>delete s[k]);XZ.save();return 1})()`);
    const errs = await ev(`(window.__xzErrs||[]).slice(-3)`).catch(()=>null);
    ok('运行期零异常', !errs || errs.length === 0, errs);

    console.log('\n==== 小玩意一起调：' + pass + ' 过 / ' + fail + ' 红 ====');
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('FAIL', e.stack || e); process.exitCode = 1; }
  finally { try{ws&&ws.close()}catch(e){} try{chrome&&chrome.kill()}catch(e){} try{srv&&srv.kill()}catch(e){} }
})();
