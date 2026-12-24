/* ===========================================================
   _smoke_ta_rua.cjs — TA 揉一揉你的精神体（js/ta-rua.js）
   2026-12-07 用户：「关于【揉一揉精神体】也要可以概率触发联系人揉用户的精神体」。
   量六件事：
     ① 静态：ta-rua.js 进了 index.html／壳清单／sw，聊天页 mount/leave 成对接线；
        core 有 PERMS 一行（ruaTa/taRuaOn）与出厂 taRuaOn/ruaGapMin/ruaPct；
        app 有「TA 揉你的精神体」行、间隔格、概率格与「试一下」；
     ② 层：.cx-tarua 是 .view.cx 的子节点，absolute、pointer-events:none、z=1；
     ③ 真揉一回：rub(cid,true) 真出爪印/呼噜圈/小爱心（爱心复用泡泡两套 keyframes），
        左下角「揉了揉」小条，聊天里落一条带原因的系统行，extra 记 toy:'rua'/ruaTa；
     ④ 我叫什么：没设过就是「你的猫」；设过名字（data.spirit[cid].me.name）就用名字；
     ⑤ 闸：权限关掉 force=false 的口不放；间隔 0＝不排钟；概率 0 读作 0；
        自动那一路在 navigator.webdriver 里不掷；群聊不放；
     ⑥ 设置行：主动组里真有这一行，两个数字格改了当场落账，关闭面板收干净；
     ⑦ 零控制台异常。
   用法：node tools/_smoke_ta_rua.cjs（自起 8968；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8968;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tarua-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const VW = Number(process.env.XZ_VW) || 430;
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

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const SRC = path.join(__dirname, '..');
  const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const html = readSrc('index.html');
  ok('index.html 引入 ta-rua.js', /js\/ta-rua\.js\?v=\d+/.test(html));
  const man = JSON.parse(fs.readFileSync(path.join(SRC, 'tools', 'shell-manifest.json'), 'utf8'));
  ok('壳清单登记 ta-rua.js', man.scripts.indexOf('js/ta-rua.js') >= 0);
  const sw = readSrc('sw.js');
  ok('sw.js SHELL 登记 ta-rua.js', sw.indexOf("./js/ta-rua.js") >= 0);
  const core = readSrc('js/core.js');
  ok('core 权限行 ruaTa 落 taRuaOn', /id:\s*'ruaTa'[\s\S]{0,260}key:\s*'taRuaOn'/.test(core));
  ok('core 出厂 taRuaOn/ruaGapMin/ruaPct', /taRuaOn:\s*true/.test(core) && /ruaGapMin:\s*60/.test(core) && /ruaPct:\s*15/.test(core));
  ok('core 标量键收 taRuaOn/ruaGapMin/ruaPct', /'taRuaOn', 'ruaGapMin', 'ruaPct'/.test(core));
  const tr = readSrc('js/ta-rua.js');
  ok('ta-rua：mount/leave/rub 三口齐', /mount: mount/.test(tr) && /leave: leave/.test(tr) && /rub: show/.test(tr));
  ok('ta-rua：间隔与概率按人存，0＝从不', /ruaGapMin/.test(tr) && /ruaPct/.test(tr) && /if \(!gap\) return/.test(tr));
  ok('ta-rua：原因写在系统消息里', /XZ\.push\('system'/.test(tr) && /WHY/.test(tr) && /ruaTa: true/.test(tr));
  ok('ta-rua：webdriver 里自动那一路不掷', /navigator\.webdriver/.test(tr));
  ok('ta-rua：群聊不放', /XZ\.isGroup/.test(tr));
  ok('ta-rua：不写设定（只揉，不改精神体）', !/setCfgMe?\(/.test(tr));
  const seed = readSrc('js/seed.js');
  const ruaSeed = seed.slice(seed.indexOf('rua: ['), seed.indexOf('/* 提醒文案'));
  const whyBlock = tr.slice(tr.indexOf('var WHY'), tr.indexOf('/* ---------- 零件'));
  const ruaCopy = ruaSeed + whyBlock;
  ok('ta-rua：文案不串物种（{p} 通用句不写死猫/兔/狐、不写猫专属呼噜）', /\{p\}/.test(ruaCopy) && !/猫|兔|狐|呼噜/.test(ruaCopy));
  const cx = readSrc('js/view-chuanxun.js');
  ok('聊天页 mount 调 XZ.TaRua.mount', /XZ\.TaRua\s*&&\s*XZ\.TaRua\.mount/.test(cx));
  ok('聊天页 cleanup 调 XZ.TaRua.leave', /XZ\.TaRua\s*&&\s*XZ\.TaRua\.leave/.test(cx));
  const app = readSrc('js/app.js');
  ok('app：「TA 揉你的精神体」行', /id:\s*'ruaTa', name:\s*'TA 揉你的精神体'/.test(app));
  ok('app：间隔格、概率格与「试一下」都在', /id="stRuaGapMin"/.test(app) && /id="stRuaPct"/.test(app) && /id="stRuaTry"/.test(app));
  ok('app：间隔/概率接同一本账', /stRuaPct:\s*'ruaPct'/.test(app) && /stRuaGapMin:\s*'ruaGapMin'/.test(app));
  ok('app：开关/间隔改完都重排钟', /r\.id === 'ruaTa'[\s\S]{0,110}TaRua\.refresh/.test(app) && /stRuaGapMin'[\s\S]{0,80}TaRua\.refresh/.test(app));
  const css = readSrc('css/muse-views.css');
  ok('CSS v395 段在（写在 v394 之后）', css.indexOf('v395 · TA 揉一揉你的精神体') > css.indexOf('v394 · 整页弹层'));
  ok('CSS 层与爪印/呼噜圈', /\.cx-tarua\{[\s\S]{0,120}z-index:1/.test(css) && /\.cx-tr-paw\{/.test(css) && /@keyframes xz-tr-paw/.test(css) && /\.cx-tr-ring\{/.test(css) && /@keyframes xz-tr-ring/.test(css));
  ok('小条只留一枚（新一句先摘旧 .cx-bub-whisper，不再叠在同一位置）', /querySelectorAll\('\.cx-bub-whisper'\)\.forEach/.test(readSrc('js/ta-rua.js')));
  ok('CSS 减少动效时关掉爪印/呼噜圈', /prefers-reduced-motion:reduce\)\{[\s\S]{0,140}\.cx-tr-paw,\.cx-tr-ring\{animation:none/.test(css));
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
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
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
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'tr' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(300);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
    await sleep(300);

    console.log('\n[1] 层的形体与出厂参数');
    const layerInfo = await ev(`(function(){
      var cx=document.querySelector('.view.cx'), l=document.querySelector('.cx-tarua');
      if(!l) return {none:true};
      var cs=getComputedStyle(l);
      return { childOfCx: l.parentNode===cx, pos: cs.position, pe: cs.pointerEvents, z: cs.zIndex,
        on:XZ.TaRua.on(XZ.contactId()), gap:XZ.TaRua.gapMin(XZ.contactId()), pct:XZ.TaRua.pct(XZ.contactId()),
        armed:XZ.TaRua.armed() };
    })()`);
    ok('.cx-tarua 挂上了', !layerInfo.none, JSON.stringify(layerInfo));
    ok('是 .view.cx 的子节点、不吃点击、z=1', !!layerInfo.childOfCx && layerInfo.pe === 'none' && layerInfo.z === '1', JSON.stringify(layerInfo));
    ok('出厂：开着 · 隔 60 分钟 · 概率 15%', layerInfo.on === true && layerInfo.gap === 60 && layerInfo.pct === 15, JSON.stringify(layerInfo));
    ok('进场就排好了下一回那口钟', layerInfo.armed === true, String(layerInfo.armed));

    console.log('\n[2] 真揉一回：爪印 / 呼噜圈 / 小爱心 + 系统行');
    const r1 = await ev(`(function(){
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var r=XZ.TaRua.rub(cid, true);
      var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
      var ws=[].slice.call(document.querySelectorAll('.cx-tarua .cx-bub-whisper'));
      var w=ws[ws.length-1];
      return {r:r, add:ms.length-n0, from:last&&last.from, text:String(last&&last.text),
        toy:last&&last.toy, ta:last&&last.ruaTa, why:/揉|摸|捞|抱|搂|挠|顺|呼噜/.test(String(last&&last.text)),
        label:/你的猫|你的兔|你的狐|团子/.test(String(last&&last.text)),
        whisper:w?w.textContent:''};
    })()`);
    ok('rub 真揉：聊天里落一条系统消息', r1.r === true && r1.add === 1 && r1.from === 'system', JSON.stringify(r1));
    ok('系统消息记了 toy:rua / ruaTa', r1.toy === 'rua' && r1.ta === true, JSON.stringify(r1));
    ok('系统消息里说了为什么揉（原因）', r1.why === true);
    ok('没设过名字时按形态说「你的猫」', r1.label === true, r1.text);
    ok('左下角有「揉了揉」小条', /揉了揉/.test(String(r1.whisper)), r1.whisper);
    await sleep(1500);
    const fx = await ev(`(function(){
      var paws=[].slice.call(document.querySelectorAll('.cx-tarua .cx-tr-paw'));
      var rings=[].slice.call(document.querySelectorAll('.cx-tarua .cx-tr-ring'));
      var hts=[].slice.call(document.querySelectorAll('.cx-tarua .cx-ht'));
      var hp=paws[0], hi=hts[0]&&hts[0].querySelector('.cx-ht-in');
      var han=hts[0]&&hts[0].getAnimations?hts[0].getAnimations():[];
      var ian=hi&&hi.getAnimations?hi.getAnimations():[];
      return {paw:paws.length, ring:rings.length, heart:hts.length,
        pawSvg:!!(hp&&hp.querySelector('svg')),
        pawAnim:hp?getComputedStyle(hp).animationName:'',
        heartAnim:hts[0]?getComputedStyle(hts[0]).animationName:'',
        heartInner:hi?getComputedStyle(hi).animationName:'',
        heartWa:han.length, heartWaInner:ian.length,
        heartOp:hts[0]?parseFloat(getComputedStyle(hts[0]).opacity)||0:0};
    })()`);
    ok('爪印真的按出来了（≥3 枚，带爪印矢量）', fx.paw >= 3 && fx.pawSvg === true, JSON.stringify(fx));
    ok('呼噜圈漾开了（≥2 圈）', fx.ring >= 2, String(fx.ring));
    ok('小爱心飘起来了（≥4 枚）', fx.heart >= 4, String(fx.heart));
    ok('爱心外层漂浮、内层轻倾（WAAPI，CSS 动画让位）', fx.heartAnim === 'none' && fx.heartInner === 'none' && fx.heartWa >= 1 && fx.heartWaInner >= 1 && fx.heartOp > 0, JSON.stringify({ anim: fx.heartAnim, inner: fx.heartInner, wa: fx.heartWa, waInner: fx.heartWaInner, op: fx.heartOp }));

    console.log('\n[3] 设过名字就用名字');
    const r2 = await ev(`(function(){
      var cid=XZ.contactId();
      var old=XZ.data.spirit&&XZ.data.spirit[cid];
      var keep=JSON.stringify(old||null);
      XZ.data.spirit=XZ.data.spirit||{}; XZ.data.spirit[cid]=XZ.data.spirit[cid]||{};
      XZ.data.spirit[cid].me={ name:'团子', species:'rabbit', coat:'#cfd3d6', eye:'#7fa9b8', pattern:'solid' };
      var r=XZ.TaRua.rub(cid, true);
      var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
      var ws2=[].slice.call(document.querySelectorAll('.cx-tarua .cx-bub-whisper'));
      var w=ws2[ws2.length-1];
      var out={r:r, text:String(last&&last.text), whisper:w?w.textContent:''};
      /* 原样恢复 */
      if (keep==='null') delete XZ.data.spirit[cid]; else XZ.data.spirit[cid]=JSON.parse(keep);
      XZ.save();
      return out;
    })()`);
    ok('设过名字：小条写「TA 揉了揉团子」', r2.whisper === 'TA 揉了揉团子', r2.whisper);
    ok('设过名字：系统消息也写「团子」', /团子/.test(r2.text) && !/你的猫/.test(r2.text), r2.text);

    console.log('\n[4] 闸：权限 / 间隔 / 概率');
    const g1 = await ev(`(function(){
      var cid=XZ.contactId(); var out={};
      XZ.permSet('ruaTa', false);
      out.permOff = XZ.TaRua.rub(cid) === false && XZ.TaRua.on(cid) === false;
      XZ.permSet('ruaTa', true);
      out.permBack = XZ.permOn('ruaTa') === true && XZ.TaRua.on(cid) === true;
      var b=XZ.behaviorOf(cid);
      b.ruaGapMin = 0; XZ.save(); XZ.TaRua.refresh();
      out.gap0 = XZ.TaRua.gapMin(cid) === 0 && XZ.TaRua.armed() === false;
      delete b.ruaGapMin; XZ.save(); XZ.TaRua.refresh();
      out.gapBack = XZ.TaRua.gapMin(cid) === 60 && XZ.TaRua.armed() === true;
      b.ruaPct = 0; XZ.save();
      out.pct0 = XZ.TaRua.pct(cid) === 0;
      delete b.ruaPct; XZ.save();
      out.pctBack = XZ.TaRua.pct(cid) === 15;
      return out;
    })()`);
    ok('权限关掉：force=false 的口不放', g1.permOff === true, JSON.stringify(g1));
    ok('权限开回来照旧', g1.permBack === true, JSON.stringify(g1));
    ok('间隔 0＝不排钟（0→改回 60 又排上）', g1.gap0 === true && g1.gapBack === true, JSON.stringify(g1));
    ok('概率 0 读作 0，改回 15 照旧', g1.pct0 === true && g1.pctBack === true, JSON.stringify(g1));
    const g2 = await ev(`(function(){
      var cid=XZ.contactId();
      var keep=Math.random; var fired=false;
      Math.random=function(){ return .01; };   /* 必中 */
      try {
        Object.defineProperty(navigator,'webdriver',{configurable:true,value:true});
        var n0=XZ.chat(cid).msgs.length;
        XZ.TaRua.rub(cid);                       /* 自动口：webdriver 里不放的是 schedule/entry，不是 rub */
        fired = XZ.chat(cid).msgs.length > n0;
      } finally {
        Math.random=keep; try { delete navigator.webdriver; } catch(e) {}
      }
      return {fired:fired};
    })()`);
    /* rub(force=false) 本身不掷 webdriver——那是自动排钟的闸；这里只做反向确认：
       强制口不会偷看 webdriver（与吹泡泡的 taBlow 同口径）。 */
    ok('手动口不偷看 webdriver（自动那一路才拦）', g2.fired === true, JSON.stringify(g2));

    console.log('\n[5] 设置行：主动组里真能调');
    const s1 = await ev(`(function(){
      XZ.openTaPanel();
      var g=document.querySelector('#pcGroups [data-tg="2"]');
      if(g) g.click();
      var row=document.querySelector('.ta-row[data-ta="ruaTa"]');
      if(!row) return {none:true};
      var k=row.querySelector('.ta-k'); if(k) k.click();
      var p=row.querySelector('#stRuaPct'), gap=row.querySelector('#stRuaGapMin'), tryBtn=row.querySelector('#stRuaTry');
      var sw=row.querySelector('input.ta-sw');
      return {none:false, name:(row.querySelector('.ta-k b')||{}).textContent||'',
        hasPct:!!p, hasGap:!!gap, hasTry:!!tryBtn, swOn:!!(sw&&sw.checked)};
    })()`);
    ok('主动组里有「TA 揉你的精神体」一行', !s1.none && /揉你的精神体/.test(s1.name), JSON.stringify(s1));
    ok('行里有间隔格/概率格/试一下与开关', s1.hasGap === true && s1.hasPct === true && s1.hasTry === true && s1.swOn === true, JSON.stringify(s1));
    const s2 = await ev(`(function(){
      var cid=XZ.contactId();
      var p=document.querySelector('#stRuaPct'), gap=document.querySelector('#stRuaGapMin');
      p.value='45'; p.dispatchEvent(new Event('change',{bubbles:true}));
      gap.value='30'; gap.dispatchEvent(new Event('change',{bubbles:true}));
      var b=XZ.behaviorOf(cid);
      var out={pct:b.ruaPct, gap:b.ruaGapMin};
      b.ruaPct=15; b.ruaGapMin=60; XZ.save();
      XZ.closeSheet();
      return out;
    })()`);
    ok('概率改 45 / 间隔改 30 当场落账', s2.pct === 45 && s2.gap === 30, JSON.stringify(s2));
    await sleep(400);

    console.log('\n[6] 离开聊天页收干净');
    const lv = await ev(`(function(){
      XZ.TaRua.leave();
      var gone=!document.querySelector('.cx-tarua');
      var mounted = XZ.TaRua.mount(document);
      var back=!!document.querySelector('.cx-tarua');
      return {gone:gone, count:XZ.TaRua.count(), mounted:mounted, back:back, armed:XZ.TaRua.armed()};
    })()`);
    ok('leave 把层与零件一起收走', lv.gone === true && lv.count === 0, JSON.stringify(lv));
    ok('重新 mount 又挂回来并排上钟', lv.mounted === true && lv.back === true && lv.armed === true, JSON.stringify(lv));

    ok('零控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败');
    ws.close();
  } catch (e) {
    fail++;
    console.log('  FAIL 量具异常：' + (e && e.message || e));
  } finally {
    try { chrome.kill(); } catch (e) {}
    if (server) { try { server.close(); } catch (e) {} }
  }
  process.exit(fail ? 1 : 0);
})();
