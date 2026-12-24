/* ===========================================================
   _smoke_scene_reply.cjs — 红包/礼物/外卖场景互动回话（2026-12-23）
   用户：「当联系人发红包或我领取联系人发的红包，或联系人领取我发的红包时，
         有概率触发联系人随机选择一句话发送。可能是系统预设的红包字卡，
         也可能是直接抽取聊天的主字卡/颜文字/emoji；系统预设卡可以有，
         用户也可以自行添加，还可以设置相关概率。商城送礼物和点外卖一样。」
   跑法：node tools/_smoke_scene_reply.cjs（自起 8992；XZ_SERVE=dist 跑产物）
   守：
     ① 静态：SEED_TOY 红包/礼物/外卖三册；core TOY_KINDS/NAMES/默认桶/sceneReply 配置；
        scenePick 同时走 toy 池与聊天主字卡/颜文字/emoji；app 字卡库三枚新页签、
        互动回复分组与回复设置三组概率行；
     ② 运行期：默认值；来源占比 100% 情境 / 100% 聊天 / 触发 0%；自添字卡进池并可被抽；
        方向过滤与自添组不分方向；聊天三路（主字卡/颜文字/emoji）都能被抽到；
        概率与配置在回复设置面板可改可落盘；字卡库能打开三册并看到「互动回复」；
     ③ 真事件：我领 TA 的红包 → TA 补一句；TA 领我的红包 → TA 补一句；
        TA 自动发红包落地 → TA 补一句；我收 TA 的礼物 → 卡上补一句；
        TA 收我的礼物 → 卡上补一句；TA 自动送礼 → TA 补一句；
        外卖下单 → TA 补一句；整册关掉后不再补；空聊天库回落到情境字卡；
     ④ 零异常。
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8992;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const SRC_DIR = path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-scene-reply-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

/* ---------- 静态 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const readS = (rel) => fs.readFileSync(path.join(SRC_DIR, rel), 'utf8');
  const seed = readS('js/seed.js');
  ok('SEED_TOY 新增 rp/gift/takeout 三册，分组带方向标记',
    /\brp:\s*\[/.test(seed) && /\bgift:\s*\[/.test(seed) && /\btakeout:\s*\[/.test(seed) &&
    (seed.match(/dir: 'in'/g) || []).length >= 2 && (seed.match(/dir: 'out'/g) || []).length >= 2 &&
    /dir: 'send'/.test(seed) && /dir: 'me'/.test(seed) && /toy-rp-send/.test(seed) &&
    /toy-g-give/.test(seed) && /toy-tk-send/.test(seed));
  const core = readS('js/core.js');
  ok('core: TOY_KINDS/TOY_NAMES/defaults/load 都含红包/礼物/外卖',
    /var TOY_KINDS = \['heart', 'paper', 'bubble', 'fire', 'rua', 'star', 'petal', 'kiss', 'spirit', 'rp', 'gift', 'takeout', 'move', 'water', 'meal', 'eyes', 'stretch', 'breath'\]/.test(core) &&
    /rp: '红包', gift: '礼物', takeout: '外卖'/.test(core) &&
    /toy: \{ heart: \[\], paper: \[\], bubble: \[\], fire: \[\], rua: \[\], star: \[\], petal: \[\], kiss: \[\], spirit: \[\], rp: \[\], gift: \[\], takeout: \[\], move: \[\], water: \[\], meal: \[\], eyes: \[\], stretch: \[\], breath: \[\] \}/.test(core));
  ok('core: sceneReply 配置 + 场景引擎 + 三路聊天卡 + 两支方向',
    /sceneReply: \{ rp: \{ pct: 60, presetPct: 60 \}, gift: \{ pct: 60, presetPct: 60 \}, takeout: \{ pct: 50, presetPct: 60 \} \}/.test(core) &&
    /XZ\.sceneReplyCfg = function/.test(core) && /XZ\.scenePick = function/.test(core) &&
    /XZ\.sceneSay = function/.test(core) && /XZ\.sceneChatCard = function/.test(core) &&
    /sceneChatShuffle\(\['主字卡', '颜文字', 'emoji'\]\)/.test(core) &&
    /seedToyGroups\(kind, dir\)/.test(core) && /toyPool\(kind, cid, dir\)/.test(core) &&
    /"sceneReply"/.test(core) === false && /'sceneReply', 'perm'/.test(core));
  const app = readS('js/app.js');
  ok('app: 小玩意页签含三册、互动回复分组、占位与回复设置概率行',
    /rp: '红包', gift: '礼物', takeout: '外卖'/.test(app) &&
    /rp: '比如：收下吧，图个好彩头。'/.test(app) &&
    /function isSceneKind/.test(app) && /'互动回复'/.test(app) &&
    /id: 'sceneReply'/.test(app) && /SCENE_UI = \{ rp: 'Rp', gift: 'Gift', takeout: 'Takeout' \}/.test(app) &&
    /stScene' \+ sfx \+ 'Pct"/.test(app) && /stScene' \+ sfx \+ 'Pre"/.test(app) &&
    /data-scene-lib="rp"/.test(app) &&
    /XZ\.sceneReplySet\(XZ\.contactId\(\)/.test(app));
  const vcx = readS('js/view-chuanxun.js');
  ok('view-chuanxun: 红包发/领走场景引擎，手动外卖下单也补一句',
    /function rpFeedback\(dir, cid, delayMs\)/.test(vcx) && /XZ\.scenePick\('rp'/.test(vcx) &&
    /rpFeedback\('send', cid/.test(vcx) && /XZ\.sceneSay\('takeout', cid/.test(vcx));
  ok('core 礼物/外卖接线：giftRespond / giftClaim / 自动送礼 / 外卖下单',
    /XZ\.scenePick\('gift', cid, \{ dir: 'out' \}\)/.test(core) &&
    /XZ\.scenePick\('gift', cid, \{ dir: 'in' \}\)/.test(core) &&
    /XZ\.sceneSay\('gift', cid, \{ dir: 'send'/.test(core) &&
    /XZ\.sceneSay\('takeout', cid/.test(core));
  const lang = readS('js/lang-en.js');
  ok('英译补充互动回复/情境字卡入口词条',
    /'互动回复': 'Scene replies'/.test(lang) && /'互动后随机回话': 'Scene replies after actions'/.test(lang));
})();

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 4000);
      while (Date.now() < end) {
        try { if (await ev(expr)) return true; } catch (e) {}
        await sleep(100);
      }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'sr' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    await send('Page.navigate', { url: BASE + '?_t=' + tok + 'r#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok + 'r')}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(250);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); try{ XZ.nightOn=function(){return false;}; }catch(e){} return true; })()`);
    await sleep(250);
    await ev(`(function(){
      var gs=XZ.data.groups=XZ.data.groups||[];
      var cid=XZ.contactId();
      gs.push({id:'g_sr_main',name:'场景量具主卡',category:'主字卡',scope:'public',contactId:'',cards:['【聊天主卡】今天也辛苦啦']});
      gs.push({id:'g_sr_kao',name:'场景量具颜文字',category:'颜文字',scope:'public',contactId:'',cards:['( ˘ ω ˘ )']});
      gs.push({id:'g_sr_emo',name:'场景量具emoji',category:'emoji',scope:'public',contactId:'',cards:['✨']});
      XZ.touch();
      return true;
    })()`);

    console.log('\n[1] 默认值、三册系统预设与自添');
    const d0 = await ev(`(function(){
      var cid=XZ.contactId(), c=XZ.sceneReplyCfg(cid);
      return {
        names:{rp:XZ.TOY_NAMES.rp,gift:XZ.TOY_NAMES.gift,takeout:XZ.TOY_NAMES.takeout},
        kinds:XZ.TOY_KINDS.join(','),
        cfg:{rp:c.rp,gift:c.gift,takeout:c.takeout},
        pools:{rp:XZ.toyPool('rp',cid).length,gift:XZ.toyPool('gift',cid).length,takeout:XZ.toyPool('takeout',cid).length}
      };
    })()`);
    ok('三册名称/顺序', d0.names.rp === '红包' && d0.names.gift === '礼物' && d0.names.takeout === '外卖' &&
      d0.kinds.indexOf('rp,gift,takeout') >= 0, d0.kinds);
    ok('场景回话出厂值 60/60 · 60/60 · 50/60',
      d0.cfg.rp.pct === 60 && d0.cfg.rp.presetPct === 60 &&
      d0.cfg.gift.pct === 60 && d0.cfg.gift.presetPct === 60 &&
      d0.cfg.takeout.pct === 50 && d0.cfg.takeout.presetPct === 60, JSON.stringify(d0.cfg));
    ok('三册系统预设都 ≥ 8 句', d0.pools.rp >= 8 && d0.pools.gift >= 8 && d0.pools.takeout >= 8, JSON.stringify(d0.pools));

    const addOk = await ev(`(function(){
      var cid=XZ.contactId(), n0=XZ.toyPool('rp',cid,'in').length;
      var n=XZ.toyAdd('rp','【我的红包卡】收下吧，图个好彩头。');
      var pool=XZ.toyPool('rp',cid,'in');
      var all=XZ.toyPool('gift',cid,'out');
      XZ.toyAdd('gift','【我的礼物卡】希望你喜欢');
      all=XZ.toyPool('gift',cid,'out');
      return {n:n, inPool:pool.indexOf('【我的红包卡】收下吧，图个好彩头。')>=0,
        giftOut:all.indexOf('【我的礼物卡】希望你喜欢')>=0, len:pool.length, n0:n0};
    })()`);
    ok('用户自添字卡进入对应册（公用、不分方向，in/out 都能抽到）',
      addOk.n === 1 && addOk.inPool === true && addOk.giftOut === true, JSON.stringify(addOk));

    console.log('\n[2] 概率与两来源');
    const pAll = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.sceneReplySet(cid,'rp',{pct:100,presetPct:0});
      var seen={}, list=[];
      for(var i=0;i<20;i++){ var s=XZ.scenePick('rp',cid,{dir:'in'}); list.push(s); if(s) seen[s]=1; }
      var chatSet=['【聊天主卡】今天也辛苦啦','( ˘ ω ˘ )','✨'];
      var allChat=list.every(function(s){return chatSet.indexOf(s)>=0;});
      var cats={}; list.forEach(function(s){
        if(s===chatSet[0])cats.main=1; else if(s===chatSet[1])cats.kao=1; else if(s===chatSet[2])cats.emo=1;
      });
      return {allChat:allChat, cats:Object.keys(cats).sort().join(','), uniq:Object.keys(seen).length, n:list.filter(Boolean).length};
    })()`);
    ok('presetPct=0 → 全从聊天字卡抽，且主字卡/颜文字/emoji 三路都能抽到',
      pAll.allChat === true && pAll.n === 20 && /main/.test(pAll.cats) && /kao/.test(pAll.cats) && /emo/.test(pAll.cats), JSON.stringify(pAll));

    const pOff = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.sceneReplySet(cid,'rp',{pct:0,presetPct:60});
      var n=0; for(var i=0;i<20;i++) if(XZ.scenePick('rp',cid,{dir:'in'})) n++;
      return n;
    })()`);
    ok('pct=0 → 一句都不触发', pOff === 0, 'n=' + pOff);

    const pPreset = await ev(`(function(){
      var cid=XZ.contactId();
      var old=JSON.stringify(XZ.toyPreset());
      XZ.sceneReplySet(cid,'rp',{pct:100,presetPct:100});
      XZ.toyPresetSet(false);
      var seen={};
      for(var i=0;i<12;i++){ var s=XZ.scenePick('rp',cid,{dir:'in'}); if(s) seen[s]=1; }
      var keys=Object.keys(seen);
      var ok=keys.length===1 && keys[0]==='【我的红包卡】收下吧，图个好彩头。';
      XZ.toyPresetSet(true);
      return {ok:ok, keys:keys};
    })()`);
    ok('presetPct=100 且只留自添卡 → 每次都从对应情境册抽（用户字卡也可中）',
      pPreset.ok === true, JSON.stringify(pPreset));

    const dirOk = await ev(`(function(){
      var cid=XZ.contactId();
      var pIn=XZ.toyPool('rp',cid,'in'), pOut=XZ.toyPool('rp',cid,'out'), pSend=XZ.toyPool('rp',cid,'send');
      return {inHas:pIn.indexOf('被你领走啦～')>=0, outHas:pOut.indexOf('谢谢亲爱的～')>=0,
        sendHas:pSend.indexOf('收下吧，图个好彩头。')>=0,
        inNoOut:pIn.indexOf('谢谢亲爱的～')<0, outNoIn:pOut.indexOf('被你领走啦～')<0,
        customAll:pIn.indexOf('【我的红包卡】收下吧，图个好彩头。')>=0 && pOut.indexOf('【我的红包卡】收下吧，图个好彩头。')>=0};
    })()`);
    ok('预设按 send/in/out 方向过滤，自己添的卡每个方向都在',
      dirOk.inHas && dirOk.outHas && dirOk.sendHas && dirOk.inNoOut && dirOk.outNoIn && dirOk.customAll, JSON.stringify(dirOk));

    const emptyOk = await ev(`(function(){
      var cid=XZ.contactId();
      var old=XZ.data.groups;
      XZ.data.groups=[];
      XZ.sceneReplySet(cid,'rp',{pct:100,presetPct:0});
      var s=XZ.scenePick('rp',cid,{dir:'in'});
      XZ.data.groups=old;
      return {s:s, has:!!s && XZ.toyPool('rp',cid,'in').indexOf(s)>=0};
    })()`);
    ok('聊天字卡池空时，来源占比 0% 也会回落抽情境字卡', emptyOk.has === true, JSON.stringify(emptyOk));

    console.log('\n[3] 回复设置面板 + 字卡库三册');
    const ui = await ev(`(async function(){
      XZ.sceneReplySet(XZ.contactId(),'rp',{pct:60,presetPct:60});
      XZ.sceneReplySet(XZ.contactId(),'gift',{pct:60,presetPct:60});
      XZ.sceneReplySet(XZ.contactId(),'takeout',{pct:50,presetPct:60});
      XZ.save();
      XZ.openTaPanel();
      await new Promise(function(r){setTimeout(r,300);});
      var row=document.querySelector('.ta-row[data-ta="sceneReply"]');
      if(!row) return {row:false};
      var k=row.querySelector('.ta-k'); k&&k.click();
      var pct=document.querySelector('#stSceneRpPct'), pre=document.querySelector('#stSceneRpPre'), gift=document.querySelector('#stSceneGiftPct');
      var before={pct:pct&&pct.value, pre:pre&&pre.value, gift:gift&&gift.value};
      if(pct){pct.value='33'; pct.dispatchEvent(new Event('change',{bubbles:true}));}
      await new Promise(function(r){setTimeout(r,100);});
      var cfg=XZ.sceneReplyCfg();
      if(pct){pct.value='100'; pct.dispatchEvent(new Event('change',{bubbles:true}));}
      XZ.sceneReplySet(XZ.contactId(),'rp',{pct:100,presetPct:100});
      XZ.save();
      return {row:true, before:before, after:cfg.rp.pct, label:row.querySelector('.ta-k b').textContent,
        libs:document.querySelectorAll('[data-scene-lib]').length};
    })()`);
    ok('回复设置新增「互动后随机回话」：触发概率 / 情境字卡占比可改并落盘',
      ui.row === true && ui.before.pct === '60' && ui.before.pre === '60' && ui.before.gift === '60' &&
      ui.after === 33 && ui.libs === 3, JSON.stringify(ui));

    await ev(`XZ.closeSheet(); true`);
    await sleep(150);
    await ev(`XZ.openToyLib('rp')`);
    await sleep(350);
    const lib = await ev(`(function(){
      var kinds=[].map.call(document.querySelectorAll('#toyKinds [data-tk]'), function(b){return b.getAttribute('data-tk')+':'+b.querySelector('.dlc-kind-t').textContent;});
      var seps=[].map.call(document.querySelectorAll('#toyKinds .dlc-kindssep'), function(x){return x.textContent;});
      var now=document.querySelector('#toyNow');
      return {kinds:kinds.join('|'), seps:seps.join('|'), title:now?now.textContent:'', n:document.querySelectorAll('#toyList .dlc-prow').length};
    })()`);
    ok('字卡库小玩意新增三册与「互动回复」分组标签',
      /rp:红包/.test(lib.kinds) && /gift:礼物/.test(lib.kinds) && /takeout:外卖/.test(lib.kinds) &&
      lib.seps.indexOf('互动回复') >= 0 && /互动回复/.test(lib.title), JSON.stringify(lib));
    ok('打开红包册默认看到系统预设句', lib.n >= 8, 'rows=' + lib.n);
    await ev(`XZ.closeSheet(); true`);
    await sleep(150);

    console.log('\n[4] 真事件：红包');
    /* 我领 TA 的红包 */
    const rpIn = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.sceneReplySet(cid,'rp',{pct:100,presetPct:100});
      var n0=XZ.chat(cid).msgs.length;
      var m=XZ.push('ta','量具红包',{kind:'rp',rp:{fen:520,wish:'量具红包',status:'pending',ts:Date.now(),cover:0}},cid);
      XZ.touch();
      return {id:m.id, n0:n0};
    })()`);
    await sleep(250);
    await ev(`document.querySelector('[data-rp=${JSON.stringify(rpIn.id)}]').click()`);
    await sleep(2100);
    const rpInCheck = await ev(`(function(){
      var ms=XZ.chat(XZ.contactId()).msgs.slice(${rpIn.n0});
      var hit=ms.filter(function(m){return m.from==='ta'&&m.scene==='rp';});
      return {n:hit.length, text:hit.length?hit[hit.length-1].text:'', dir:hit.length?hit[hit.length-1].sceneDir:''};
    })()`);
    ok('我领 TA 的红包 → TA 按场景补一句（in 方向）',
      rpInCheck.n >= 1 && rpInCheck.dir === 'in' && !!rpInCheck.text, JSON.stringify(rpInCheck));

    /* TA 领我的红包 */
    const rpOut = await ev(`(function(){
      var cid=XZ.contactId();
      var n0=XZ.chat(cid).msgs.length;
      var m=XZ.push('me','量具红包二',{kind:'rp',rp:{fen:520,wish:'量具红包二',status:'pending',ts:Date.now(),cover:0}},cid);
      XZ.touch();
      return {id:m.id, n0:n0};
    })()`);
    await sleep(250);
    await ev(`(function(){var o=Math.random;Math.random=function(){return 0.5;};XZ.rpRespond(${JSON.stringify(rpOut.id)}, XZ.contactId());Math.random=o;return true;})()`);
    await sleep(1700);
    const rpOutCheck = await ev(`(function(){
      var ms=XZ.chat(XZ.contactId()).msgs.slice(${rpOut.n0});
      var hit=ms.filter(function(m){return m.from==='ta'&&m.scene==='rp';});
      return {n:hit.length, text:hit.length?hit[hit.length-1].text:'', dir:hit.length?hit[hit.length-1].sceneDir:''};
    })()`);
    ok('TA 领我的红包 → TA 按场景补一句（out 方向）',
      rpOutCheck.n >= 1 && rpOutCheck.dir === 'out' && !!rpOutCheck.text, JSON.stringify(rpOutCheck));

    /* TA 自动发红包 */
    const rpAuto = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.rpAutoCfg(cid).pct=100; XZ.rpAutoCfg(cid).daily=9; XZ.touch(); XZ.save();
      var n0=XZ.chat(cid).msgs.length;
      XZ.rpAutoTry(cid);
      return {n0:n0};
    })()`);
    await until(`(function(){var ms=XZ.chat(XZ.contactId()).msgs.slice(${rpAuto.n0});return ms.some(function(m){return m.kind==='rp'&&m.from==='ta';})&&ms.some(function(m){return m.from==='ta'&&m.scene==='rp'&&m.sceneDir==='send';});})()`, 6000);
    const rpAutoCheck = await ev(`(function(){
      var ms=XZ.chat(XZ.contactId()).msgs.slice(${rpAuto.n0});
      return {card:ms.some(function(m){return m.kind==='rp'&&m.from==='ta';}),
        line:ms.some(function(m){return m.from==='ta'&&m.scene==='rp'&&m.sceneDir==='send';})};
    })()`);
    ok('TA 发红包后 → TA 再补一句（send 方向）', rpAutoCheck.card && rpAutoCheck.line, JSON.stringify(rpAutoCheck));

    console.log('\n[5] 真事件：礼物');
    /* 我领 TA 的礼物 */
    const gfIn = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.sceneReplySet(cid,'gift',{pct:100,presetPct:100});
      var e=XZ.giftAdd(cid,'in','量具礼物A','🎁','量具A',0);
      var m=XZ.push('ta','量具礼物A',{kind:'gift',gift:{lid:e.id,name:'量具礼物A',emoji:'🎁',fen:0,wish:'量具A',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch(); return m.id;
    })()`);
    await sleep(250);
    await ev(`(function(){var el=document.querySelector('.gift-card[data-gift=${JSON.stringify(gfIn)}]');if(el)el.click();return !!el;})()`);
    await sleep(2200);
    const gfInCheck = await ev(`(function(){var m=null;XZ.chat(XZ.contactId()).msgs.forEach(function(x){if(x.id===${JSON.stringify(gfIn)})m=x;});return m&&m.gift&&m.gift.reps?m.gift.reps.map(function(r){return r.text;}):[];})()`);
    ok('我收 TA 的礼物 → 礼物卡上按场景补一句（in 方向）',
      Array.isArray(gfInCheck) && gfInCheck.length >= 1, JSON.stringify(gfInCheck));

    /* TA 收我的礼物 */
    const gfOut = await ev(`(function(){
      var cid=XZ.contactId();
      var e=XZ.giftAdd(cid,'out','量具礼物B','🎁','量具B',0);
      var m=XZ.push('me','量具礼物B',{kind:'gift',gift:{lid:e.id,name:'量具礼物B',emoji:'🎁',fen:0,wish:'量具B',ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch();
      var res=XZ.giftRespond(cid,m.id);
      var now=null;XZ.chat(cid).msgs.forEach(function(x){if(x.id===m.id)now=x;});
      return {replied:res&&res.replied, reps:now&&now.gift&&now.gift.reps?now.gift.reps.map(function(r){return r.text;}):[]};
    })()`);
    ok('TA 收我的礼物 → 礼物卡上按场景补一句（out 方向）',
      gfOut.replied === true && gfOut.reps.length >= 1, JSON.stringify(gfOut));

    /* TA 自动送礼 */
    const gfAuto = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.giftAutoCfg(cid).pct=100; XZ.giftAutoCfg(cid).daily=99;
      XZ.permSet('giftAuto',true);
      var ws=XZ.wishTaCfg(), old={share:ws.share,ask:ws.ask};
      XZ.wishTaSet(cid,{share:0,ask:0});
      var n0=XZ.chat(cid).msgs.length;
      var o=Math.random;Math.random=function(){return 0;};
      XZ.giftAutoTry(cid);
      Math.random=o;
      XZ.wishTaSet(cid,old);
      return {n0:n0};
    })()`);
    await until(`(function(){var ms=XZ.chat(XZ.contactId()).msgs.slice(${gfAuto.n0});return ms.some(function(m){return m.kind==='gift'&&m.from==='ta';})&&ms.some(function(m){return m.from==='ta'&&m.scene==='gift'&&m.sceneDir==='send';});})()`, 5500);
    const gfAutoCheck = await ev(`(function(){
      var ms=XZ.chat(XZ.contactId()).msgs.slice(${gfAuto.n0});
      return {card:ms.some(function(m){return m.kind==='gift'&&m.from==='ta';}),
        line:ms.some(function(m){return m.from==='ta'&&m.scene==='gift'&&m.sceneDir==='send';})};
    })()`);
    ok('TA 自动送礼物后 → TA 再补一句（send 方向）', gfAutoCheck.card && gfAutoCheck.line, JSON.stringify(gfAutoCheck));

    console.log('\n[6] 真事件：外卖');
    const tk = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.sceneReplySet(cid,'takeout',{pct:100,presetPct:100});
      var n0=XZ.chat(cid).msgs.length;
      XZ.takeoutAutoOrder(cid,{shopId:'wms_noodle',itemIds:['wmi_n1'],note:'场景量具外卖'});
      return {n0:n0};
    })()`);
    await until(`(function(){var ms=XZ.chat(XZ.contactId()).msgs.slice(${tk.n0});return ms.some(function(m){return m.from==='ta'&&m.scene==='takeout'&&m.sceneDir==='send';});})()`, 4500);
    const tkCheck = await ev(`(function(){
      var ms=XZ.chat(XZ.contactId()).msgs.slice(${tk.n0});
      var hit=ms.filter(function(m){return m.from==='ta'&&m.scene==='takeout';});
      return {n:hit.length, dir:hit.length?hit[hit.length-1].sceneDir:'', text:hit.length?hit[hit.length-1].text:'',
        card:ms.some(function(m){return m.kind==='takeout';})};
    })()`);
    ok('外卖下单后 → TA 按场景补一句（send 方向）',
      tkCheck.n >= 1 && tkCheck.dir === 'send' && tkCheck.card === true, JSON.stringify(tkCheck));

    console.log('\n[7] 整册关闭 / 概率设 0 的闸');
    const off = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.sceneReplySet(cid,'rp',{pct:100,presetPct:100});
      XZ.toyPresetKindSet('rp', false);
      var s1=XZ.scenePick('rp',cid,{dir:'in'});
      XZ.toyPresetKindSet('rp', true);
      XZ.sceneReplySet(cid,'rp',{pct:100,presetPct:100});
      var s2=XZ.scenePick('rp',cid,{dir:'in'});
      return {off:s1, on:!!s2};
    })()`);
    ok('字卡库把红包整册关掉 → 场景回话也停；再打开恢复', off.off === '' && off.on === true, JSON.stringify(off));

    ok('全程控制台无异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    console.error('量具崩了：', (e && e.stack) || e);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
  console.log('\n合计 ' + pass + ' PASS / ' + fail + ' FAIL');
  process.exitCode = fail ? 1 : 0;
})();
