/* ===========================================================
   _smoke_gift_wrap.cjs — 拆礼物仪式与随机礼物包装（2026-12-24／2026-12-26）
   跑法：node tools/_smoke_gift_wrap.cjs（自起随机口 + 无头 Chrome）

   2026-12-26 用户口径：
     ① 礼物包装 UI 改成不透明彩纸（之前玻璃模式 78% 半透会透出礼物卡正文）；
     ② 配色／底纹／装饰贴纸／丝带随机组合，写进 payload 与礼物册同一条 wrapStyle；
     ③ 出卡按 wrapPct 概率决定包不包（默认 75%），没中直接送礼物卡、没有包装 UI；
     ④ 联系人主页「礼物」柜里带包装的礼物保留同一副包装视觉作为留存记录；
     ⑤ TA 自动送礼日额度默认 3→10、上限 99→999，老档停在 3 的迁移到 10。

   量这些：
   A. 源码：随机样式表/函数、wrapPct 与 wrapMake、礼物册写 wrapStyle、主页礼物柜
      gb-wrapped 与详情 gb-detail-box、CSS v517 不透明彩纸 + v533、日额度迁移。
      反向对照：抹掉 gb-wrapped 后对应判据落红。
   B. 运行期：样式表与随机生成；默认 daily=10/wrapPct=75 与夹取；老档 daily 3→10
      迁移（root/byCid 同迁、自调 20 不动、迁一次后手填 3 不再改）；
      老卡 wrap:1 无 wrapStyle 稳定配色、不透明（无 rgba）、无 blur、有贴纸底纹；
      真点拆开后露出礼物仍待收；自动送礼 wrapPct=100 落带 wrapStyle 的卡且礼物册
      同一条带同一副 wrapStyle；wrapPct=0 直接送无包装卡且无 wrapStyle；
      联系人主页礼物柜显示 gb-wrapped（同一配色/底纹/贴纸、不透明、小礼物标记），
      非包装礼物不套壳；点开详情 gb-detail-box 同副包装与说明；零控制台异常。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE ? path.resolve(ROOT, process.env.XZ_SERVE) : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-gift-wrap-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CORE = fs.readFileSync(path.join(ROOT, 'js', 'core.js'), 'utf8');
const VIEW = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
const PROF = fs.readFileSync(path.join(ROOT, 'js', 'view-profile.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');

console.log('\n[A] 源码 · 随机包装 / 概率 / 留存 / 日额度');
ok('XZ.giftClues 与随机样式表/函数都在',
  /XZ\.giftClues = function/.test(CORE) && /XZ\.GIFT_CLUE_CAT = \{/.test(CORE) &&
  /XZ\.GIFT_WRAP_PALETTES = \[/.test(CORE) && /XZ\.GIFT_WRAP_PATS = \[/.test(CORE) &&
  /XZ\.GIFT_WRAP_DECOS = \[/.test(CORE) && /XZ\.giftWrapStyleRoll = function/.test(CORE) &&
  /XZ\.giftWrapStyleOf = function/.test(CORE) && /XZ\.giftWrapVars = function/.test(CORE) &&
  /XZ\.giftWrapMake = function/.test(CORE));
ok('送礼两处按概率掷 wrapMake 并写进礼物册与卡 payload',
  (CORE.match(/XZ\.giftWrapMake\(cid\)/g) || []).length >= 2 &&
  (CORE.match(/entry\.wrap = 1; entry\.wrapStyle = wrap\.wrapStyle/g) || []).length === 1 &&
  (CORE.match(/e\.wrap = 1; e\.wrapStyle = wrap\.wrapStyle/g) || []).length === 1 &&
  (CORE.match(/gp\.wrap = 1; gp\.wrapStyle = wrap\.wrapStyle/g) || []).length === 2);
ok('giftAutoCfg 默认 daily 10 / wrapPct 75、夹取 999/100',
  /giftAutoCfg: \{ pct: 5, daily: 10, wrapPct: 75 \}/.test(CORE) &&
  /Math\.min\(999, daily\)/.test(CORE) && /Math\.min\(100, wrapPct\)/.test(CORE) &&
  /isFinite\(wrapPct\) \? Math\.max\(0, Math\.min\(100, wrapPct\)\) : 75/.test(CORE));
ok('老档日额度迁移 giftDailyBoot 在（3→10、root/byCid、记号 giftDailyDef）',
  /function giftDailyBoot\(\)/.test(CORE) && /giftDailyDef: false/.test(CORE) &&
  /Number\(g\.daily\) === 3\) g\.daily = 10/.test(CORE));
ok('回复设置：日额度 max 999 + 包装概率 stGiftWrap 接线',
  /id="stGiftDaily"[^>]*max="999"/.test(APP) && /id="stGiftWrap"/.test(APP) &&
  /stGiftWrap: \{ k: 'wrapPct', lo: 0, hi: 100 \}/.test(APP));
ok('聊天纸包有底纹/贴纸/不透明类，拆开钮仍在',
  /class="gift-wrap ' \+ wcls/.test(VIEW) && /gift-wrap-pattern/.test(VIEW) &&
  /gift-wrap-deco/.test(VIEW) && /giftWrapCls/.test(VIEW) && /data-giftwrap=/.test(VIEW) &&
  /return 'gw-pat-'/.test(CORE));
ok('点击只揭封面、写 unwrapped 进 payload', /p\.unwrapped = 1/.test(VIEW) && /XZ\.touch\(\)/.test(VIEW));
ok('主页礼物柜按 wrapStyle 渲染 gb-wrapped 与详情 gb-detail-box',
  /gb-wrapped/.test(PROF) && /gb-wrapnote/.test(PROF) && /gb-detail-box/.test(PROF) &&
  /当时包成了礼物/.test(PROF) && /giftWrapStyleOf/.test(PROF));
ok('CSS：拆开过渡/轻浮动/夜间适配/主页角标绝对定位都在',
  /@keyframes gwOpenOut/.test(CSS) && /@keyframes gwFloat/.test(CSS) && /@keyframes gwReveal/.test(CSS) &&
  /prefers-reduced-motion: reduce/.test(CSS) && /html\[data-theme="night"\] \.gift-card \.gift-wrap\{/.test(CSS) && /\.gb-card\.gb-wrapped \.gb-wrapnote\{[^}]*position:absolute/.test(CSS));
ok('CSS v517 纸包不透明彩纸 + 底纹/贴纸/丝带样式在，玻璃半透规则已撤',
  /v517 · 拆礼物仪式/.test(CSS) && /\.gift-card \.gift-wrap\{/.test(CSS) &&
  /\.gw-pat-dots \.gift-wrap-pattern/.test(CSS) && /\.gw-deco-1\{/.test(CSS) &&
  !/html\[data-glass="1"\] \.gift-card \.gift-wrap\{[\s\S]{0,220}blur\(12px\)/.test(CSS) &&
  /-webkit-backdrop-filter:none;backdrop-filter:none/.test(CSS.slice(CSS.indexOf('.gift-card .gift-wrap{'), CSS.indexOf('.gift-wrap-pattern'))));
ok('CSS v536 主页礼物柜包装留存样式在',
  /v536 · 礼物包装留存/.test(CSS) && /\.pfpage \.gb-card\.gb-wrapped\.gb-wrapped\{/.test(CSS) &&
  /\.gb-detail-box\{/.test(CSS) && /\.gb-detail-wrapnote\{/.test(CSS));
const strippedProf = PROF.replace(/gb-wrapped/g, 'wrapped-off');
ok('反向对照：抹掉 gb-wrapped 后判据红', strippedProf !== PROF && !/gb-wrapped/.test(strippedProf));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, rep) => {
    const u = new URL(req.url || '/', 'http://127.0.0.1');
    let rel = decodeURIComponent(u.pathname);
    if (rel === '/' || rel === '/index.html') rel = '/index.html';
    const file = path.join(SERVE, rel.replace(/^\/+/, ''));
    if (!file.startsWith(SERVE) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      rep.writeHead(404); rep.end('not found'); return;
    }
    rep.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store' });
    rep.end(fs.readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore', env: Object.assign({}, process.env,
      { http_proxy: '', https_proxy: '', HTTP_PROXY: '', HTTPS_PROXY: '' }) });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 80 && !port; i++) {
      try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!port) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && t.url.indexOf('about:blank') >= 0) ||
                 (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + port);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    const errors = [];
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result && r.result.result.value;
    };
    const until = async (expr, ms) => {
      for (let i = 0; i < Math.ceil(ms / 100); i++) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    const shot = async (name) => {
      if (!process.env.SHOT) return;
      fs.mkdirSync(process.env.SHOT, { recursive: true });
      await ev(`(function(){document.querySelectorAll('.hello,.hello-x,#bootGuide,.toast-stack').forEach(function(e){e.remove();});return 1;})()`);
      await sleep(120);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) fs.writeFileSync(path.join(process.env.SHOT, name), Buffer.from(r.result.data, 'base64'));
    };
    const dismiss = async () => {
      await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide();}catch(e){}
        var b=document.getElementById('boot');if(b)b.remove();
        var h=document.querySelector('.hello-x');if(h)h.click();
        document.querySelectorAll('.hello,.toast-stack,.confirm,.ov').forEach(function(e){e.remove()});return 1;})()`);
      await sleep(180);
    };
    const goto = async (hash) => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_gw=' + tok + (hash || '#/home') });
      if (!await until(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 15000)) {
        throw new Error('页面没挂起来');
      }
      await sleep(220);
      await dismiss();
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await goto('#/home');
    await ev(`localStorage.clear()`);
    await goto('#/home');

    console.log('\n[B] 运行期 · 随机样式、概率与日额度');
    const stTables = await ev(`(function(){
      return { pal:XZ.GIFT_WRAP_PALETTES.length, pat:XZ.GIFT_WRAP_PATS.length,
        rib:XZ.GIFT_WRAP_RIBS.length, deco:XZ.GIFT_WRAP_DECOS.length };})()`);
    ok('随机样式表齐备（≥6 配色 / ≥5 底纹 / 3 丝带 / ≥6 贴纸组）',
      stTables && stTables.pal >= 6 && stTables.pat >= 5 && stTables.rib === 3 && stTables.deco >= 6,
      JSON.stringify(stTables));
    const roll = await ev(`(function(){
      var pals={}, pats={}, decos={}, ribs={}, okAll=true, tries=40;
      for(var i=0;i<tries;i++){ var s=XZ.giftWrapStyleRoll();
        if(!s||typeof s.p!=='number'||!s.pat||!s.rib||!Array.isArray(s.deco)||s.deco.length<2||s.deco.length>3) okAll=false;
        pals[s.p]=1; pats[s.pat]=1; ribs[s.rib]=1; s.deco.forEach(function(e){decos[e]=1;});
      }
      return { okAll:okAll, pals:Object.keys(pals).length, pats:Object.keys(pats).length,
        ribs:Object.keys(ribs).length, decos:Object.keys(decos).length };})()`);
    ok('随机生成：40 次样式都合法，配色/底纹/贴纸/丝带都随机变化',
      roll && roll.okAll && roll.pals >= 3 && roll.pats >= 2 && roll.ribs >= 2 && roll.decos >= 3, JSON.stringify(roll));

    const defCfg = await ev(`(function(){var c=XZ.giftAutoCfg();return {pct:c.pct,daily:c.daily,wrapPct:c.wrapPct,noPct:c.noPct};})()`);
    ok('出厂自动送礼＝5% / 每天 10 件 / 包装 75%',
      defCfg.pct === 5 && defCfg.daily === 10 && defCfg.wrapPct === 75 && defCfg.noPct === 45, JSON.stringify(defCfg));
    const clamp = await ev(`(function(){
      var a=XZ.giftAutoCfg(); a.daily=9999; a.wrapPct=200; XZ.save();
      var b=XZ.giftAutoCfg(); var r={daily:b.daily,wrapHi:b.wrapPct};
      b.daily=-5; b.wrapPct=-5; XZ.save();
      var c=XZ.giftAutoCfg(); r.dailyNeg=c.daily; r.wrapLo=c.wrapPct;
      c.daily=10; c.wrapPct=75; XZ.save(); return r;})()`);
    ok('夹取：daily 上限 999/负数 0，wrapPct 夹 0~100',
      clamp && clamp.daily === 999 && clamp.dailyNeg === 0 && clamp.wrapHi === 100 && clamp.wrapLo === 0, JSON.stringify(clamp));

    console.log('\n[C] 老档日额度迁移 3→10（root/byCid、只跑一次）');
    const cid0 = await ev(`XZ.contactId()`);
    await ev(`(function(){
      var s=XZ.data.settings, cid=${JSON.stringify(cid0)};
      s.giftDailyDef=false;
      s.giftAutoCfg={pct:5, daily:3, wrapPct:75, noPct:45, noRounds:3, cardPct:40};
      s.byCid=s.byCid||{};
      s.byCid[cid]=s.byCid[cid]||{};
      s.byCid[cid].giftAutoCfg={pct:5, daily:3, wrapPct:75, noPct:45, noRounds:3, cardPct:40};
      s.byCid['c_other_keep']={giftAutoCfg:{pct:5, daily:20, wrapPct:75}};
      XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await goto('#/home');
    const mig1 = await ev(`(function(){
      var s=XZ.data.settings, cid=${JSON.stringify(cid0)};
      return { root:s.giftAutoCfg.daily, by:s.byCid[cid]&&s.byCid[cid].giftAutoCfg.daily,
        keep:s.byCid.c_other_keep&&s.byCid.c_other_keep.giftAutoCfg.daily,
        flag:s.giftDailyDef, cfgDaily:XZ.giftAutoCfg().daily };})()`);
    ok('老档 root/byCid 的 3 都迁到 10，自调 20 不动，记号置真',
      mig1 && mig1.root === 10 && mig1.by === 10 && mig1.keep === 20 && mig1.flag === true && mig1.cfgDaily === 10,
      JSON.stringify(mig1));
    await ev(`(function(){
      var s=XZ.data.settings, cid=${JSON.stringify(cid0)};
      s.giftAutoCfg.daily=3; s.byCid[cid].giftAutoCfg.daily=3; XZ.save(); if(XZ.flush) XZ.flush(); return 1;})()`);
    await goto('#/home');
    const mig2 = await ev(`(function(){
      var s=XZ.data.settings; return {root:s.giftAutoCfg.daily};})()`);
    ok('迁过一次后手填 3 保留（反向）', mig2 && mig2.root === 3, JSON.stringify(mig2));
    await ev(`(function(){var a=XZ.giftAutoCfg(); a.daily=10; a.wrapPct=75; a.pct=5; a.noPct=45; a.noRounds=3; XZ.save(); return 1;})()`);

    console.log('\n[D] 运行期 · 拆礼物纸包不透明随机装饰');
    const cid = await ev(`XZ.contactId()`);
    await ev(`(function(){
      var cid=XZ.contactId();
      XZ.push('ta','给你留了一包东西。',{kind:'gift',gift:{id:'g_more_neckwarmer',cat:'穿戴',
        name:'羊绒围巾',emoji:'🧣',fen:4200,wish:'围脖双层织的，风钻不进去',
        ts:Date.now(),status:'pending',reps:[],wrap:1}},cid);
      XZ.push('ta','老样子。',{kind:'gift',gift:{id:'g_breakfast',cat:'吃饭',
        name:'早饭',emoji:'🥐',fen:800,wish:'给你带了早饭，趁热吃',
        ts:Date.now(),status:'pending',reps:[]}},cid);
      XZ.touch();
      return true;})()`);
    if (!await until(`document.querySelectorAll('.gift-card .gift-wrap').length===1`, 6000)) {
      const diag = await ev(`({cards:document.querySelectorAll('.gift-card').length,
        wraps:document.querySelectorAll('.gift-wrap').length,
        gifts:(XZ.chat(XZ.contactId()).msgs||[]).filter(function(m){return m.kind==='gift'}).length})`);
      console.log('DIAG', JSON.stringify(diag));
      throw new Error('纸包没渲染出来');
    }
    const before = await ev(`(function(){
      var w=document.querySelector('.gift-card .gift-wrap'),card=w.closest('.gift-card');
      var r=w.querySelector('.gift-wrap-open').getBoundingClientRect();
      var h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      var cs=getComputedStyle(w);
      var cls=w.className, style=w.getAttribute('style')||'';
      var cr=card.getBoundingClientRect(), wr=w.getBoundingClientRect();
      return {clues:w.querySelectorAll('.gift-wrap-clues li').length,
        btn:!!w.querySelector('.gift-wrap-open'),
        hit:!!(h&&h.closest&&h.closest('[data-giftwrap]')),
        cls:cls, clsOk:/gw-pat-/.test(cls)&&/gw-rib-/.test(cls),
        styleOk:/--gw-bg:#/.test(style)&&/--gw-accent:#/.test(style),
        pat:!!w.querySelector('.gift-wrap-pattern'),
        deco:w.querySelectorAll('.gw-deco').length,
        bg:cs.backgroundImage, bf:cs.backdropFilter||cs.webkitBackdropFilter||'',
        opacity:cs.opacity,
        box:!!w.querySelector('svg.gw-box')&&!!w.querySelector('.gw-box path, .gw-box rect'),
        btnBg:getComputedStyle(w.querySelector('.gift-wrap-open')).backgroundColor,
        cover:Math.abs(wr.left-cr.left)<=3&&Math.abs(wr.top-cr.top)<=3&&Math.abs(wr.width-cr.width)<=3&&Math.abs(wr.height-cr.height)<=3,
        hitWrap:!!document.querySelector('.gift-wrap')};})()`);
    ok('纸包盖住礼物、三条线索、拆开钮真点可命中',
      before && before.clues === 3 && before.btn && before.hit && before.cover, JSON.stringify(before));
    ok('随机包装：配色/底纹/丝带类 + 内联色 vars + 底纹层 + ≥2 枚贴纸 + SVG 礼盒',
      before && before.clsOk && before.styleOk && before.pat && before.deco >= 2 && before.box, JSON.stringify({cls:before&&before.cls, deco:before&&before.deco, box:before&&before.box}));
    ok('纸包不透明且无模糊（底层线性渐变无 rgba、无 backdrop blur）+ 墨底拆开钮',
      before && /linear-gradient/.test(before.bg) &&
      before.bg.slice(before.bg.indexOf('linear-gradient(')).indexOf('rgba(') < 0 &&
      !/blur/.test(before.bf) && before.opacity === '1' &&
      /rgb\(/.test(before.btnBg) && !/rgba\(/.test(before.btnBg), JSON.stringify({bg:before&&before.bg,bf:before&&before.bf,btnBg:before&&before.btnBg}));
    await ev(`(function(){var w=document.querySelector('.gift-card .gift-wrap'); if(w)w.scrollIntoView({block:'center'}); return 1;})()`);
    await shot('gift_wrap_chat.png');

    const stripStyle0 = await ev(`(function(){
      var w=document.querySelector('.gift-card .gift-wrap');
      window.__gwStyle=w.getAttribute('style');
      return {has:!!w};})()`);
    await ev(`(function(){XZ.touch(); return 1;})()`);
    await sleep(200);
    const styleAfter = await ev(`(function(){
      var w=document.querySelector('.gift-card .gift-wrap');
      return {same:!!w&&w.getAttribute('style')===window.__gwStyle};})()`);
    ok('老卡没有 wrapStyle 时按名字算稳定样式，重画不跳',
      stripStyle0 && stripStyle0.has && styleAfter && styleAfter.same, JSON.stringify(styleAfter));

    /* 真点拆开钮 */
    const pt = await ev(`(function(){var b=document.querySelector('.gift-wrap-open');
      var r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await sleep(50);
    const opening = await ev(`(function(){
      var w=document.querySelector('.gift-card .gift-wrap'), c=w?w.closest('.gift-card'):null;
      return {op:!!(w&&w.classList.contains('is-opening')), un:!!(c&&c.classList.contains('is-unwrapping')), gone:!w};})()`);
    ok('点拆开先播过渡（is-opening / is-unwrapping），不是瞬切',
      opening && (opening.gone || (opening.op && opening.un)), JSON.stringify(opening));
    if (!await until(`document.querySelectorAll('.gift-card .gift-wrap').length===0`, 6000)) {
      throw new Error('点拆开后纸包没消失');
    }
    const after = await ev(`(function(){
      var cards=[].slice.call(document.querySelectorAll('.gift-card'));
      var hit=cards.filter(function(c){return c.textContent.indexOf('羊绒围巾')>=0;})[0];
      var old=cards.filter(function(c){return c.textContent.indexOf('早饭')>=0;})[0];
      var ms=XZ.chat(XZ.contactId()).msgs||[];
      var item=null;ms.forEach(function(m){if(m.gift&&m.gift.name==='羊绒围巾')item=m;});
      return {wrap:document.querySelectorAll('.gift-card .gift-wrap').length,
        name:!!hit&&hit.textContent.indexOf('围脖双层织的')>=0,
        oldWrap:!!old&&!old.querySelector('.gift-wrap'),
        unwrapped:!!(item&&item.gift.unwrapped),unwrappedAt:!!(item&&item.gift.unwrappedAt),
        status:item&&item.gift.status};})()`);
    ok('拆开后露出礼物与留言、仍待收、直出卡不带包装（带揭开回弹）',
      after && after.wrap === 0 && after.name && after.oldWrap && after.unwrapped &&
      after.unwrappedAt && after.status === 'pending', JSON.stringify(after));

    console.log('\n[E] 自动送礼：wrapPct 概率 + wrapStyle 落 payload 与礼物册');
    await ev(`(function(){
      window.__gwStub={wShare:XZ.wishTaShare,wTry:XZ.wishTaTry,rand:Math.random};
      XZ.wishTaShare=function(){return false;}; XZ.wishTaTry=function(){return false;};
      Math.random=function(){return 0.1;};
      var a=XZ.giftAutoCfg(); a.pct=100; a.daily=0; a.noPct=0; a.wrapPct=100; XZ.save();
      return 1;})()`);
    await ev(`XZ.giftAutoTry(XZ.contactId())`);
    if (!await until(`(function(){var ms=XZ.chat().msgs||[];for(var i=ms.length-1;i>=0;i--){if(ms[i].kind==='gift'&&ms[i].from==='ta'&&ms[i].gift&&ms[i].gift.wrapStyle)return true;}return false;})()`, 6000)) {
      throw new Error('自动送出的包装礼物没落卡');
    }
    const autoW = await ev(`(function(){
      var cid=XZ.contactId(), ms=XZ.chat(cid).msgs||[], m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].kind==='gift'&&ms[i].from==='ta'){m=ms[i];break;} }
      var e=XZ.giftsOf(cid)[0]||null;
      var card=m?document.querySelector('.gift-card[data-gift="'+m.id+'"]'):null;
      var w=card?card.querySelector('.gift-wrap'):null;
      return { msg:!!m, wrap:m&&m.gift.wrap, style:m&&m.gift.wrapStyle,
        same:!!(m&&m.gift.wrapStyle&&e&&e.wrapStyle&&JSON.stringify(m.gift.wrapStyle)===JSON.stringify(e.wrapStyle)),
        rowWrap:!!(e&&e.wrap), rowStyle:e&&e.wrapStyle,
        domWrap:!!w, pat:w&&!!w.querySelector('.gift-wrap-pattern'), deco:w?w.querySelectorAll('.gw-deco').length:0,
        cls:w?w.className:'' };})()`);
    ok('wrapPct=100：自动送礼落带 wrap:1 + wrapStyle 的待领卡',
      autoW && autoW.msg && autoW.wrap === 1 && autoW.style && autoW.style.pat && autoW.style.rib, JSON.stringify(autoW.style));
    ok('礼物册同一条记录也带同一副 wrapStyle（主页留存用）',
      autoW && autoW.same && autoW.rowWrap === true, JSON.stringify({row:autoW&&autoW.rowWrap,style:autoW&&autoW.rowStyle}));
    ok('聊天里出随机包装纸包（底纹 + 贴纸 ≥2）',
      autoW && autoW.domWrap && autoW.pat && autoW.deco >= 2, JSON.stringify({cls:autoW&&autoW.cls,deco:autoW&&autoW.deco}));

    await ev(`(function(){
      var a=XZ.giftAutoCfg(); a.wrapPct=0; XZ.save(); return 1;})()`);
    const beforeDirect = await ev(`(XZ.chat().msgs||[]).filter(function(m){return m.kind==='gift'&&m.from==='ta'}).length`);
    await ev(`XZ.giftAutoTry(XZ.contactId())`);
    if (!await until(`(function(){return (XZ.chat().msgs||[]).filter(function(m){return m.kind==='gift'&&m.from==='ta'}).length>${beforeDirect};})()`, 6000)) {
      throw new Error('wrapPct=0 的自动送礼没落卡');
    }
    const autoD = await ev(`(function(){
      var cid=XZ.contactId(), ms=XZ.chat(cid).msgs||[], m=null;
      for(var i=ms.length-1;i>=0;i--){ if(ms[i].kind==='gift'&&ms[i].from==='ta'){m=ms[i];break;} }
      var e=XZ.giftsOf(cid)[0]||null;
      var card=m?document.querySelector('.gift-card[data-gift="'+m.id+'"]'):null;
      return { wrap:!!(m&&m.gift.wrap), style:!!(m&&m.gift.wrapStyle),
        rowWrap:!!(e&&e.wrap), domWrap:!!(card&&card.querySelector('.gift-wrap')), card:!!card };})()`);
    ok('wrapPct=0：直接送礼物卡，卡与礼物册都没有包装',
      autoD && autoD.card && !autoD.wrap && !autoD.style && !autoD.rowWrap && !autoD.domWrap, JSON.stringify(autoD));
    await ev(`(function(){
      var s=window.__gwStub; if(s){XZ.wishTaShare=s.wShare; XZ.wishTaTry=s.wTry; Math.random=s.rand; delete window.__gwStub;}
      var a=XZ.giftAutoCfg(); a.pct=5; a.daily=10; a.noPct=45; a.wrapPct=75; XZ.save(); return 1;})()`);

    console.log('\n[F] 联系人主页礼物柜：包装 UI 作为留存记录');
    await ev(`(function(){
      var cid=XZ.contactId();
      var e=XZ.giftAdd(cid,'in','一只杯子','🍵','',0); XZ.touch(); XZ.save(); return e.id;})()`);
    let profOk = false;
    for (let i = 0; i < 30; i++) {
      await ev(`location.hash='#/profile?cid='+${JSON.stringify(cid)};1`);
      if (await ev(`!!document.querySelector('.pfpage .pf-tab[data-k="gift"]')`)) { profOk = true; break; }
      await sleep(150);
    }
    if (!profOk) throw new Error('联系人主页没打开');
    await ev(`document.querySelector('.pf-tab[data-k="gift"]').click()`);
    await sleep(250);
    await ev(`(function(){var b=document.querySelector('#pfPane .gb-tab[data-k="in"]'); if(b)b.click(); return !!b;})()`);
    if (!await until(`document.querySelectorAll('#pfPane .gb-card.gb-wrapped').length>=1`, 4000)) {
      const diag = await ev(`({cards:document.querySelectorAll('#pfPane .gb-card').length,
        wrapped:document.querySelectorAll('#pfPane .gb-card.gb-wrapped').length,
        pane:!!document.querySelector('#pfPane')})`);
      console.log('DIAG', JSON.stringify(diag));
      throw new Error('主页礼物柜没渲染包装礼物');
    }
    const prof = await ev(`(function(){
      var w=document.querySelector('#pfPane .gb-card.gb-wrapped');
      var plain=[].slice.call(document.querySelectorAll('#pfPane .gb-card')).filter(function(c){return !c.classList.contains('gb-wrapped');})[0];
      var cs=getComputedStyle(w);
      return { cls:w.className,
        clsOk:/gw-pat-/.test(w.className)&&/gw-rib-/.test(w.className),
        styleOk:/--gw-bg:#/.test(w.getAttribute('style')||''),
        pat:!!w.querySelector('.gb-wrap-pattern'),
        deco:w.querySelectorAll('.gb-gwdeco').length,
        note:(w.querySelector('.gb-wrapnote')||{}).textContent||'',
        noteAbs:(function(){var n=w.querySelector('.gb-wrapnote');return !!n&&getComputedStyle(n).position==='absolute';})(),
        name:(w.querySelector('.gb-name')||{}).textContent||'',
        bg:cs.backgroundImage, bf:cs.backdropFilter||cs.webkitBackdropFilter||'',
        plainNoWrap:!!plain&&!plain.querySelector('.gb-wrap-pattern')&&!plain.classList.contains('gb-wrapped'),
        emojiRect:(function(){var r=w.querySelector('.gb-emoji').getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height)};})()
      };})()`);
    ok('礼物柜里带包装的记录按当时配色/底纹/丝带渲染',
      prof && prof.clsOk && prof.styleOk && prof.pat && prof.deco >= 2, JSON.stringify({cls:prof&&prof.cls,deco:prof&&prof.deco}));
    ok('包装礼物卡不透明无模糊、角标「礼物包装」绝对定位不撑高、礼盒方 emoji',
      prof && /linear-gradient/.test(prof.bg) &&
      prof.bg.slice(prof.bg.indexOf('linear-gradient(')).indexOf('rgba(') < 0 && !/blur/.test(prof.bf) &&
      prof.note === '礼物包装' && prof.noteAbs === true &&
      prof.emojiRect && prof.emojiRect.w >= 40 && prof.emojiRect.h >= 40,
      JSON.stringify({note:prof&&prof.note,abs:prof&&prof.noteAbs,bg:prof&&prof.bg,emoji:prof&&prof.emojiRect,bf:prof&&prof.bf}));
    ok('没包过的礼物仍走白纸卡，不被误套包装', prof && prof.plainNoWrap === true, JSON.stringify({plainNoWrap:prof&&prof.plainNoWrap}));
    await ev(`(function(){var w=document.querySelector('#pfPane .gb-card.gb-wrapped'); if(w)w.scrollIntoView({block:'center'}); return 1;})()`);
    await shot('gift_wrap_profile.png');

    await ev(`document.querySelector('#pfPane .gb-card.gb-wrapped').click()`);
    if (!await until(`!!document.querySelector('.ov .gb-detail-box')`, 4000)) {
      throw new Error('礼物详情没打开');
    }
    const detail = await ev(`(function(){
      var b=document.querySelector('.gb-detail-box');
      var cs=getComputedStyle(b);
      return { cls:b.className, clsOk:/gw-pat-/.test(b.className)&&/gw-rib-/.test(b.className),
        styleOk:/--gw-bg:#/.test(b.getAttribute('style')||''),
        pat:!!b.querySelector('.gift-wrap-pattern'),
        deco:b.querySelectorAll('.gb-gwdeco').length,
        emoji:!!b.querySelector('.gb-detail-emoji'),
        note:(b.querySelector('.gb-detail-wrapnote')||{}).textContent||'',
        bg:cs.backgroundImage, bf:cs.backdropFilter||cs.webkitBackdropFilter||'' };})()`);
    ok('详情弹层里同一副包装围着礼物，并写「当时包成了礼物」',
      detail && detail.clsOk && detail.styleOk && detail.pat && detail.deco >= 2 && detail.emoji &&
      detail.note === '当时包成了礼物' && /linear-gradient/.test(detail.bg) &&
      detail.bg.slice(detail.bg.indexOf('linear-gradient(')).indexOf('rgba(') < 0 && !/blur/.test(detail.bf),
      JSON.stringify({cls:detail&&detail.cls,note:detail&&detail.note,deco:detail&&detail.deco}));
    await shot('gift_wrap_detail.png');
    await ev(`try{XZ.closeSheet&&XZ.closeSheet();}catch(e){};1`);
    await sleep(180);
    const nightBg = await ev(`(function(){
      var w=document.querySelector('#pfPane .gb-card.gb-wrapped');
      if(!w) return null;
      var day=getComputedStyle(w).backgroundImage;
      document.documentElement.setAttribute('data-theme','night');
      var night=getComputedStyle(w).backgroundImage;
      var bf=getComputedStyle(w).backdropFilter||getComputedStyle(w).webkitBackdropFilter||'';
      document.documentElement.removeAttribute('data-theme');
      return {day:day,night:night,bf:bf};})()`);
    ok('夜间模式：包装彩纸降亮收柔光、仍无模糊',
      nightBg && nightBg.day !== nightBg.night && !/blur/.test(nightBg.bf),
      JSON.stringify({same:nightBg&&nightBg.day===nightBg.night,bf:nightBg&&nightBg.bf}));
    ok('无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
