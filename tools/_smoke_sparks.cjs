/* ===========================================================
   _smoke_sparks.cjs — 爱心与烟花（js/sparks.js）＋ 我的小册（吹气/爱心/烟花三行）
   2026-12-07 新增。量六件事：
     ① 静态：sparks.js 进了 index.html／壳清单／sw，聊天页 mount/cleanup 成对接线，
        core 有 PERMS 两行（heartTa/fireTa）与 XZ.push 的 onTaMsg 钩子；
     ② 层：.cx-sparks 是 .view.cx 的子节点，absolute、pointer-events:none；
     ③ 爱心：hearts(cid,true) 真撒一串（.cx-ht 外层跑 xz-ht-float、内层跑
        xz-ht-tilt；只飘到中段、横漂与透明度每枚现掷），左下角「撒的」小条，
        聊天里落一条带原因的系统行；
     ④ 烟花：firework(cid,true) 真放一发（shell 升空 → 炸出火星 .cx-fw-sp），
        聊天里落一条带原因的系统行；
     ⑤ 概率闸：pct=0 两路都不放；onTaMsg 掷中（pct=100）放且带冷却；
        gap=0＝两路一起停；权限关掉＝force=false 的口不放；群聊不放；
     ⑥ 我的小册：点自己那枚头像（.mav.me）开册子，里面三行「按住吹气／放一把爱心／
        放一发烟花」（2026-12-24 按用户口径把「用户放泡泡的动画」挂回来）。
   用法：node tools/_smoke_sparks.cjs（自起 8952；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8952;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-sparks-' + Date.now());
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
  const read = (rel) => fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
  const html = read('index.html');
  ok('index.html 引入 sparks.js', /js\/sparks\.js\?v=\d+/.test(html));
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'shell-manifest.json'), 'utf8'));
  ok('壳清单登记 sparks.js', man.scripts.indexOf('js/sparks.js') >= 0);
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ok('sw.js SHELL 登记 sparks.js', sw.indexOf("./js/sparks.js") >= 0);
  const core = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');
  ok('core 权限行 heartTa/fireTa 各落一枚键', /id:\s*'heartTa'[\s\S]{0,260}key:\s*'heartTaOn'/.test(core) && /id:\s*'fireTa'[\s\S]{0,260}key:\s*'fireTaOn'/.test(core));
  ok('core 出厂 heartTaOn/fireTaOn=true', /heartTaOn:\s*true/.test(core) && /fireTaOn:\s*true/.test(core));
  ok('core XZ.push 挂 onTaMsg 钩子', /from === 'ta' && XZ\.Sparks && XZ\.Sparks\.onTaMsg/.test(core));
  const sp = fs.readFileSync(path.join(__dirname, '..', 'js', 'sparks.js'), 'utf8');
  ok('sparks：hearts/firework/onTaMsg 三口齐', /function heartShow\(cid, force, mine\)/.test(sp) && /function fireShow\(cid, force, mine\)/.test(sp) && /function onTaMsg\(cid\)/.test(sp));
  ok('sparks：连点同一种在 1.2s 内合流（爱心补 3 颗/烟花补 1 发）', /MERGE_MS = 1200/.test(sp) && /merge \? 3 : \(7 \+ rand\(4\)\)/.test(sp) && /merge \? 1 : \(2 \+ rand\(2\)\)/.test(sp));
  ok('sparks：小条同层错位（不压同一格）', /cx-bub-whisper'\)\.length/.test(sp) && /e\.style\.bottom = \(88 \+ Math\.min\(n, 3\) \* 24\)/.test(sp));
  ok('sparks：爱心/小条走 WAAPI（减少动画下不被 CSS 全局闸冻没）', /function floatHeart\(el, inner\)/.test(sp) && /typeof el\.animate !== 'function'/.test(sp) && /e\.animate\(\[/.test(sp));
  ok('sparks：减少动态时爱心改短动画', /reduceMotion\(\)/.test(sp) && /rm \? 1\.4 :/.test(sp) && /is-rm/.test(sp));
  ok('sparks：一捧分远近两档（.is-far 更小更淡）', /is-far/.test(sp) && /far \? \(12 \+ rand\(7\)\) : \(18 \+ rand\(13\)\)/.test(sp));
  ok('sparks：间隔与概率按人存，0＝从不', /heartGapMin/.test(sp) && /fireGapMin/.test(sp) && /heartPct/.test(sp) && /firePct/.test(sp) && /MSG_COOL/.test(sp));
  ok('sparks：烟花出厂 90 分 / 3%，回话那一路也认间隔', /GAP_DEF_F = 90/.test(sp) && /PCT_DEF_F = 3/.test(sp) && /kind === 'fire' && now\(\) - lastAt\('xz-fire-gap-at'/.test(sp));
  ok('sparks：原因写在系统消息里', /HEART_WHY/.test(sp) && /FIRE_WHY/.test(sp) && /XZ\.push\('system'/.test(sp));
  ok('sparks：webdriver 里自动那两路不掷', /navigator\.webdriver/.test(sp));
  ok('sparks：mount/leave 成对导出', /mount: mount/.test(sp) && /leave: leave/.test(sp));
  const cx = fs.readFileSync(path.join(__dirname, '..', 'js', 'view-chuanxun.js'), 'utf8');
  ok('聊天页 mount 调 XZ.Sparks.mount', /XZ\.Sparks\s*&&\s*XZ\.Sparks\.mount/.test(cx));
  ok('聊天页 cleanup 调 XZ.Sparks.leave', /XZ\.Sparks\s*&&\s*XZ\.Sparks\.leave/.test(cx));
  ok('聊天页点自己头像开我的小册', /pkAva\.classList\.contains\('me'\)/.test(cx) && /XZ\.openMeBubble/.test(cx));
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  ok('app：「TA 放爱心」行＋概率格接同一本账', /id:\s*'heartTa', name:\s*'TA 放爱心'/.test(app) && /stHeartPct:\s*'heartPct'/.test(app));
  ok('app：「TA 放烟花」行＋概率格接同一本账', /id:\s*'fireTa', name:\s*'TA 放烟花'/.test(app) && /stFirePct:\s*'firePct'/.test(app));
  ok('app：间隔格与「试一下」都在', /id="stHeartGapMin"/.test(app) && /id="stFireGapMin"/.test(app) && /id="stHeartTry"/.test(app) && /id="stFireTry"/.test(app));
  ok('app：间隔/开关改完都重排钟（含新三件）', /id === 'stHeartGapMin' \|\| id === 'stFireGapMin'[\s\S]{0,180}Sparks\.refresh/.test(app) && /r\.id === 'heartTa'[\s\S]{0,220}Sparks\.refresh/.test(app) && /id === 'stStarGapMin'/.test(app) && /r\.id === 'kissTa'/.test(app));
  ok('app：我的小册六行齐（按住吹气/爱心/烟花/星星/花瓣/飞吻）', /XZ\.openMeBubble = function/.test(app) && /data-mebub="blow"/.test(app) && /data-mespk="heart"/.test(app) && /data-mespk="fire"/.test(app) && /data-mespk="star"/.test(app) && /data-mespk="petal"/.test(app) && /data-mespk="kiss"/.test(app) && /meBlowStart/.test(app) && /meBlowEnd/.test(app));
  const bub = fs.readFileSync(path.join(__dirname, '..', 'js', 'bubbles.js'), 'utf8');
  ok('bubbles：meBlow 内核与按住两口都在', /function meBlow\(cid\)/.test(bub) && /function meBlowStart\(cid\)/.test(bub) && /function meBlowEnd\(quiet\)/.test(bub) && /bubMe: true/.test(bub));
  ok('bubbles：meBlow/meBlowStart/meBlowEnd 导出', /meBlow: meBlow/.test(bub) && /meBlowStart: meBlowStart/.test(bub) && /meBlowEnd: meBlowEnd/.test(bub));
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
  ok('CSS 层与爱心', /\.cx-sparks\{[\s\S]{0,120}z-index:1/.test(css) && /\.cx-ht\{/.test(css) && /\.cx-ht-in\{/.test(css));
  ok('CSS 爱心走自己的一套（漂浮＋倾斜）', /@keyframes xz-ht-float\{/.test(css) && /@keyframes xz-ht-tilt\{/.test(css) && /animation:xz-ht-float/.test(css));
  ok('CSS 烟花三件', /\.cx-fw-shell\{/.test(css) && /\.cx-fw-flash\{/.test(css) && /\.cx-fw-sp\{/.test(css));
  ok('CSS 右侧变体（你吹的）', /\.cx-bub-whisper\.is-r\{/.test(css) && /\.cx-bub-puff\.is-r\{/.test(css) && /@keyframes xz-bub-puff-r/.test(css));
  /* 撒星星 / 飘花瓣 / 飞吻（2026-12-24） */
  ok('core：TOY_KINDS/TOY_NAMES/默认桶含 star/petal/kiss',
    /'rua', 'star', 'petal', 'kiss', 'spirit'/.test(core) && /star: '撒星星', petal: '飘花瓣', kiss: '飞吻'/.test(core) &&
    /toy: \{ heart: \[\], paper: \[\], bubble: \[\], fire: \[\], rua: \[\], star: \[\], petal: \[\], kiss: \[\]/.test(core) &&
    /'starTaOn', 'starGapMin', 'starPct', 'petalTaOn', 'petalGapMin', 'petalPct', 'kissTaOn', 'kissGapMin', 'kissPct'/.test(core));
  ok('core：权限行 starTa/petalTa/kissTa 各落一枚键＋出厂开', /id:\s*'starTa'[\s\S]{0,300}key:\s*'starTaOn'/.test(core) && /id:\s*'petalTa'[\s\S]{0,300}key:\s*'petalTaOn'/.test(core) && /id:\s*'kissTa'[\s\S]{0,300}key:\s*'kissTaOn'/.test(core) &&
    /starTaOn:\s*true/.test(core) && /petalTaOn:\s*true/.test(core) && /kissTaOn:\s*true/.test(core) && /starGapMin:\s*60/.test(core) && /kissGapMin:\s*90/.test(core));
  const seed = fs.readFileSync(path.join(__dirname, '..', 'js', 'seed.js'), 'utf8');
  ok('seed：SEED_TOY 含 star/petal/kiss 系统预设（各 ≥ 2 组 8 句）', ['star', 'petal', 'kiss'].every(function (k) {
    var m = seed.match(new RegExp('\\b' + k + ':\\s*\\[([\\s\\S]*?)\\n  \\],'));
    return !!m && (m[1].match(/'toy-/g) || []).length >= 2 && (m[1].match(/^        '/gm) || []).length >= 16;
  }));
  ok('sparks：新三种 show/spawn/why/导出口齐', /function spawnStar\(o\)/.test(sp) && /function starShow\(cid, force, mine\)/.test(sp) && /function spawnPetal\(o\)/.test(sp) && /function petalShow\(cid, force, mine\)/.test(sp) && /function spawnKissArc\(dir, scale\)/.test(sp) && /function kissShow\(cid, force, mine\)/.test(sp) &&
    /stars: starShow/.test(sp) && /petals: petalShow/.test(sp) && /kiss: kissShow/.test(sp) && /STAR_WHY/.test(sp) && /PETAL_WHY/.test(sp) && /KISS_WHY/.test(sp) && /starGap: starGap/.test(sp) && /kissPct: kissPct/.test(sp));
  ok('sparks：新三种各自间隔/概率按人存，0＝从不＋WAAPI 短淡', /starGapMin/.test(sp) && /petalGapMin/.test(sp) && /kissGapMin/.test(sp) && /starPct/.test(sp) && /petalPct/.test(sp) && /kissPct/.test(sp) &&
    /plumS = plumb\('star'\)/.test(sp) && /plumP = plumb\('petal'\)/.test(sp) && /plumK = plumb\('kiss'\)/.test(sp) && /typeof el\.animate === 'function'/.test(sp) && /is-rm/.test(sp));
  const sound = fs.readFileSync(path.join(__dirname, '..', 'js', 'sound.js'), 'utf8');
  ok('sound：飞吻的「啵」声 kiss + 探针', /XZ\.sound\.kiss = function/.test(sound) && /kiss: \[\[/.test(sound) && /XZ\.sound\.kissProbe = function/.test(sound));
  ok('app：三行设置（开关/间隔/概率/试一下/文案库）齐', /id:\s*'starTa', name:\s*'TA 撒星星'/.test(app) && /id:\s*'petalTa', name:\s*'TA 飘花瓣'/.test(app) && /id:\s*'kissTa', name:\s*'TA 飞吻'/.test(app) &&
    ['stStarGapMin', 'stStarPct', 'stStarTry', 'stStarLib', 'stPetalGapMin', 'stPetalPct', 'stPetalTry', 'stPetalLib', 'stKissGapMin', 'stKissPct', 'stKissTry', 'stKissLib'].every(function (id) { return app.indexOf('id="' + id + '"') >= 0 || app.indexOf("'" + id + "'") >= 0; }) &&
    /stStarPct:\s*'starPct'/.test(app) && /stPetalPct:\s*'petalPct'/.test(app) && /stKissPct:\s*'kissPct'/.test(app) &&
    /stStarGapMin:\s*'starGapMin'/.test(app) && /stKissGapMin:\s*'kissGapMin'/.test(app) &&
    /Sparks\.stars && XZ\.Sparks\.stars\(cid, true\)/.test(app) && /Sparks\.petals && XZ\.Sparks\.petals\(cid, true\)/.test(app) && /Sparks\.kiss && XZ\.Sparks\.kiss\(cid, true\)/.test(app));
  const lang = fs.readFileSync(path.join(__dirname, '..', 'js', 'lang-en.js'), 'utf8');
  ok('lang-en：新三册名字与我的小册词条', /'撒星星': 'Stars'/.test(lang) && /'飘花瓣': 'Petals'/.test(lang) && /'飞吻': 'Kiss'/.test(lang) && /'撒一把星星': 'Send a handful of stars'/.test(lang) && /'飞一个吻': 'Blow a kiss'/.test(lang));
  ok('CSS：星星/花瓣/飞吻三组样式与 keyframes', /\.cx-st\{[\s\S]{0,200}xz-st-float/.test(css) && /@keyframes xz-st-twinkle/.test(css) && /\.cx-pt\{[\s\S]{0,200}xz-pt-fall/.test(css) && /@keyframes xz-pt-spin/.test(css) && /\.cx-ks\{/.test(css) && /\.cx-ks-in path/.test(css));
  ok('星星颜色更清楚（2026-12-27 用户「没什么颜色 看不清」）：饱和色板＋深描边＋抬高不透明度',
    /rgba\(255,184,42,\.98\)/.test(sp) && /rgba\(68,164,255,\.97\)/.test(sp) && /rgba\(255,96,148,\.97\)/.test(sp) && /rgba\(160,112,255,\.97\)/.test(sp) &&
    /--st-s/.test(sp) && /stroke:var\(--st-s/.test(css) && /paint-order:stroke fill/.test(css) &&
    /far \? \(0\.74 \+ Math\.random\(\) \* 0\.16\) : \(0\.92 \+ Math\.random\(\) \* 0\.08\)/.test(sp) &&
    !/\.cx-st\.is-far\{filter:saturate\(\.85\)\}/.test(css) &&
    /from\{opacity:\.62;transform:scale\(\.78\)/.test(css));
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

    const tok = 'sp' + Date.now();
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

    console.log('\n[1] 层的形体');
    const layerInfo = await ev(`(function(){
      var cx=document.querySelector('.view.cx'), l=document.querySelector('.cx-sparks');
      if(!l) return {none:true};
      var cs=getComputedStyle(l);
      return { childOfCx: l.parentNode===cx, pos: cs.position, pe: cs.pointerEvents, z: cs.zIndex };
    })()`);
    ok('.cx-sparks 挂上了', !layerInfo.none, JSON.stringify(layerInfo));
    ok('是 .view.cx 的子节点、不吃点击、z=1', !!layerInfo.childOfCx && layerInfo.pe === 'none' && layerInfo.z === '1', JSON.stringify(layerInfo));

    console.log('\n[2] 爱心：真撒一把');
    const h1 = await ev(`(function(){
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var r=XZ.Sparks.hearts(cid, true);
      var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
      return {r:r, add:ms.length-n0, from:last&&last.from, text:last&&last.text,
        why:/爱心/.test(String(last&&last.text)),
        whisper:(function(){ var w=document.querySelector('.cx-sparks .cx-bub-whisper'); return w?w.textContent:''; })()};
    })()`);
    ok('hearts 真撒：聊天里落一条 TA 的系统消息', h1.r === true && h1.add === 1 && h1.from === 'system', JSON.stringify(h1));
    ok('系统消息里说了为什么撒（原因）', h1.why === true);
    ok('左下角有「撒的」小条', /撒的$/.test(String(h1.whisper)), h1.whisper);
    await sleep(1900);   /* 8~12 枚是错开 190ms 冒的，等齐一拍再数 */
    const h2 = await ev(`(function(){
      var a=[].slice.call(document.querySelectorAll('.cx-ht'));
      if(!a.length) return {n:0};
      var b=a[0], i=b.querySelector('.cx-ht-in'), cs=getComputedStyle(b), ci=i?getComputedStyle(i):null;
      var lr=b.parentNode.getBoundingClientRect();
      var an=b.getAnimations?b.getAnimations():[], ian=i&&i.getAnimations?i.getAnimations():[];
      return {n:a.length, anim:cs.animationName, innerAnim:ci?ci.animationName:'', pe:cs.pointerEvents, w:b.offsetWidth,
        wa:an.length, waState:an[0]?an[0].playState:'', waInner:ian.length, waInnerState:ian[0]?ian[0].playState:'',
        opv:parseFloat(cs.opacity)||0,
        rise:parseFloat(b.style.getPropertyValue('--rise'))||0, layerH:lr.height||0,
        drift:b.style.getPropertyValue('--drift'), op:b.style.getPropertyValue('--op')};
    })()`);
    ok('爱心真的撒出来了（≥7 枚）', h2.n >= 7, String(h2.n));
    ok('外层在漂浮（WAAPI 漂浮，CSS 动画让位）', h2.wa >= 1 && h2.waState === 'running' && h2.anim === 'none' && h2.opv > 0, JSON.stringify({ wa: h2.wa, state: h2.waState, anim: h2.anim, opv: h2.opv }));
    ok('内层在轻轻倾斜（WAAPI 摆动）', h2.waInner >= 1 && h2.waInnerState === 'running' && h2.innerAnim === 'none', JSON.stringify({ waInner: h2.waInner, state: h2.waInnerState, innerAnim: h2.innerAnim }));
    ok('只飘到中段（rise < 层高，不再一路升到顶）', h2.rise > 0 && h2.rise < h2.layerH, JSON.stringify({ rise: h2.rise, h: h2.layerH }));
    ok('横漂与透明度每枚现掷（有 --drift/--op）', /px$/.test(String(h2.drift)) && Number(h2.op) > 0 && Number(h2.op) < 1, JSON.stringify({ drift: h2.drift, op: h2.op }));
    ok('爱心不吃点击', h2.pe === 'none', h2.pe);

    console.log('\n[3] 烟花：真放一发');
    const f1 = await ev(`(function(){
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var r=XZ.Sparks.firework(cid, true);
      var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
      return {r:r, add:ms.length-n0, from:last&&last.from, text:last&&last.text,
        why:/烟花/.test(String(last&&last.text))};
    })()`);
    ok('firework 真放：聊天里落一条 TA 的系统消息', f1.r === true && f1.add === 1 && f1.from === 'system', JSON.stringify(f1));
    ok('系统消息里说了为什么放（原因）', f1.why === true);
    await sleep(400);
    const f2 = await ev(`(function(){
      var s=document.querySelectorAll('.cx-fw-shell'), sp=document.querySelectorAll('.cx-fw-sp');
      var first=s[0]||sp[0];
      return {shell:s.length, sp:sp.length,
        hue: first ? (first.style.getPropertyValue('--fw-rim') || '') : ''};
    })()`);
    ok('火点升空了', f2.shell >= 1, JSON.stringify(f2.shell));
    ok('每一发带自己的颜色（rim 随发掷色）', !!f2.hue, f2.hue);
    await sleep(1500);
    const f3 = await ev(`(function(){ return {sp:document.querySelectorAll('.cx-fw-sp').length, flash:document.querySelectorAll('.cx-fw-flash').length, shell:document.querySelectorAll('.cx-fw-shell').length}; })()`);
    ok('炸开有火星（或已散尽）', f3.sp >= 1 || f3.shell === 0, JSON.stringify(f3));

    console.log('\n[4] 概率与权限闸');
    const g1 = await ev(`(function(){
      var cid=XZ.contactId();
      function sparkN(){ var ms=XZ.chat(cid).msgs, n=0; for(var i=0;i<ms.length;i++) if(ms[i].spark==='heart') n++; return n; }
      var out={};
      /* 概率/冷却都走 onTaMsg：把 Math.random 按成 0.4（0.4<.5 挑爱心；40<pct 掷中）、
         webdriver 摘掉，两路才真掷。 */
      var keep = Math.random; Math.random = function(){ return .4; };
      try { Object.defineProperty(navigator,'webdriver',{configurable:true,value:false}); } catch(e){}
      try {
        XZ.behaviorOf(cid).heartPct = 0; XZ.save();
        var a0 = sparkN(); XZ.push('ta','概率零这一拍。'); out.pct0 = sparkN() === a0;
        XZ.behaviorOf(cid).heartPct = 100; XZ.save();
        var b0 = sparkN(); XZ.push('ta','今天也想你了。'); out.msgFire = sparkN() > b0;
        var c0 = sparkN(); XZ.push('ta','再说一遍。'); out.cooled = sparkN() === c0;
        XZ.behaviorOf(cid).heartPct = 4; XZ.save();
      } finally {
        Math.random = keep; try { delete navigator.webdriver; } catch(e) {}
      }
      return out;
    })()`);
    ok('概率 0＝从不放（消息那一路也不放）', g1.pct0 === true, JSON.stringify(g1));
    ok('TA 回话掷中真放（消息触发那一路）', g1.msgFire === true, JSON.stringify(g1));
    ok('消息触发放完带冷却（紧跟着的不重复放）', g1.cooled === true, JSON.stringify(g1));
    const g1f = await ev(`(function(){
      var cid=XZ.contactId();
      function fireN(){ var ms=XZ.chat(cid).msgs, n=0; for(var i=0;i<ms.length;i++) if(ms[i].spark==='fire') n++; return n; }
      var b=XZ.behaviorOf(cid);
      var keep={fireGap:b.fireGapMin, firePct:b.firePct};
      b.fireGapMin=1; b.firePct=100; XZ.save();
      var keepR=Math.random; Math.random=function(){ return .6; };
      try { Object.defineProperty(navigator,'webdriver',{configurable:true,value:false}); } catch(e){}
      var out={};
      try {
        localStorage.setItem('xz-fire-gap-at:'+cid, String(Date.now()));
        var n0=fireN(); XZ.push('ta','刚放过烟花的这一拍。'); out.gated = fireN() === n0;
        localStorage.removeItem('xz-fire-gap-at:'+cid);
        localStorage.removeItem('xz-fire-msg-at:'+cid);
        var n1=fireN(); XZ.push('ta','隔够了再放一发。'); out.afterGap = fireN() > n1;
      } finally {
        Math.random=keepR; try { delete navigator.webdriver; } catch(e) {}
        b.fireGapMin=keep.fireGap; b.firePct=keep.firePct; XZ.save();
        localStorage.removeItem('xz-fire-gap-at:'+cid); localStorage.removeItem('xz-fire-msg-at:'+cid);
      }
      return out;
    })()`);
    ok('烟花回话那一路认间隔（间隔内不掷，隔够才放）', g1f.gated === true && g1f.afterGap === true, JSON.stringify(g1f));
    const g2 = await ev(`(function(){
      var cid=XZ.contactId();
      var out={};
      XZ.permSet('heartTa', false);
      out.permOff = XZ.Sparks.hearts(cid) === false;
      XZ.permSet('heartTa', true);
      out.permBack = XZ.permOn('heartTa') === true;
      return out;
    })()`);
    ok('force=false 的口仍认权限（关掉不放）', g2.permOff === true && g2.permBack === true, JSON.stringify(g2));
    const g3 = await ev(`(function(){
      var cid=XZ.contactId();
      function sparkN(){ var ms=XZ.chat(cid).msgs, n=0; for(var i=0;i<ms.length;i++) if(ms[i].spark) n++; return n; }
      var b = XZ.behaviorOf(cid);
      b.heartGapMin = 0; b.fireGapMin = 0; XZ.save();
      var keep = Math.random; Math.random = function(){ return .4; };
      try { Object.defineProperty(navigator,'webdriver',{configurable:true,value:false}); } catch(e){}
      var n0=sparkN(); var fired=false;
      try { XZ.push('ta','gap 为零也不放。'); fired = sparkN() > n0; } finally {
        Math.random = keep; try { delete navigator.webdriver; } catch(e) {}
      }
      delete b.heartGapMin; delete b.fireGapMin; XZ.save();
      return fired;
    })()`);
    ok('间隔 0＝从不（回话那一路也一起停）', g3 === false, String(g3));

    console.log('\n[5] 我的小册：点自己头像 → 按住吹气/爱心/烟花三行');
    /* 先落一条我的消息，保证聊天里有自己那枚头像可点 */
    await ev(`XZ.push('me','我来说一句，头像摆在这儿。'); XZ.touch();`);
    await sleep(400);
    /* 自己那枚头像：我的消息行 .mav.me，真点一下 */
    const av = await ev(`(function(){
      var a=document.querySelectorAll('.msg .mav.me');
      if(!a.length) return null;
      var b=a[a.length-1]; b.scrollIntoView({block:'center'});
      var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,n:a.length};
    })()`);
    ok('聊天里找得到自己那枚头像', !!av, JSON.stringify(av));
    if (av) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: av.x, y: av.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: av.x, y: av.y, button: 'left', clickCount: 1 });
      await sleep(500);
      const sheet = await ev(`(function(){
        var t=document.querySelector('.sheet .sheet-hd b');
        var lead=document.querySelector('.sheet .calm-sheet-lead');
        var b=document.querySelector('[data-mebub="blow"]');
        return {open:!!document.querySelector('[data-mespk]'), title:t?t.textContent:'',
          lead:lead?lead.textContent.replace(/\s+/g,' ').trim():'',
          blow:!!b, heart:!!document.querySelector('[data-mespk="heart"]'), fire:!!document.querySelector('[data-mespk="fire"]'),
          star:!!document.querySelector('[data-mespk="star"]'), petal:!!document.querySelector('[data-mespk="petal"]'), kiss:!!document.querySelector('[data-mespk="kiss"]'),
          rows:[].slice.call(document.querySelectorAll('.sheet .calm-act')).map(function(x){ return (x.querySelector('b')||{}).textContent||''; })};
      })()`);
      ok('点自己头像开了「我的小册」', sheet.open === true, JSON.stringify(sheet));
      ok('册子里六行齐（按住吹气/放一把爱心/放一发烟花/撒一把星星/飘几片花瓣/飞一个吻）',
        sheet.blow === true && sheet.heart && sheet.fire && sheet.star && sheet.petal && sheet.kiss &&
        sheet.rows.length === 6 && /按住吹气/.test(sheet.rows.join('')) && /撒一把星星/.test(sheet.rows.join('')) &&
        /飘几片花瓣/.test(sheet.rows.join('')) && /飞一个吻/.test(sheet.rows.join('')), JSON.stringify(sheet.rows));
      ok('引语提到六种小互动', /吹泡泡/.test(sheet.lead) && /放爱心/.test(sheet.lead) && /撒星星/.test(sheet.lead) && /飘花瓣/.test(sheet.lead) && /飞吻/.test(sheet.lead), sheet.lead);

      /* 我放爱心/放烟花（2026-12-07 用户：「我放爱心和放烟花也要放在小册里」）：
         小册里两行口——收册→放→从你这一侧出、你的口吻落行。
         ⚠ 放完落了新行，头像位置会变：下一次重开前重新定位。 */
      await sleep(300);
      await ev(`XZ.openMeBubble()`); await sleep(400);
      const sh2 = await ev(`(function(){
        return {blow:!!document.querySelector('[data-mebub="blow"]'),
          heart:!!document.querySelector('[data-mespk="heart"]'),
          fire:!!document.querySelector('[data-mespk="fire"]'),
          star:!!document.querySelector('[data-mespk="star"]'),
          petal:!!document.querySelector('[data-mespk="petal"]'),
          kiss:!!document.querySelector('[data-mespk="kiss"]')};
      })()`);
      ok('重开小册仍是六行齐', sh2.blow === true && sh2.heart && sh2.fire && sh2.star && sh2.petal && sh2.kiss, JSON.stringify(sh2));
      await ev(`(function(){ var b=document.querySelector('[data-mespk="heart"]'); if(b) b.click(); })()`);
      await sleep(1700);   /* 爱心 190ms 一枚，等齐一串 */
      const mh = await ev(`(function(){
        var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
        var hts=[].slice.call(document.querySelectorAll('.cx-ht')).filter(function(x){
          return parseFloat(x.style.left) >= 55; });
        var w=document.querySelector('.cx-sparks .cx-bub-whisper.is-r');
        return {htR:hts.length, whisper:w?w.textContent:'', from:last&&last.from, text:last&&last.text,
          mine:!!(last&&last.mine)};
      })()`);
      ok('我放的爱心从右侧飘上来（≥5 枚）', mh.htR >= 5, JSON.stringify(mh));
      ok('小条写「你放的」（右侧）', mh.whisper === '你放的', String(mh.whisper));
      ok('聊天里落「你朝这边撒了一把小爱心」', mh.from === 'system' && /你朝这边撒了一把小爱心/.test(String(mh.text)) && mh.mine === true, JSON.stringify(mh));
      /* 放完烟花行重开：等 toast 散掉、再打开一次 */
      await sleep(2200);
      await ev(`XZ.openMeBubble()`); await sleep(400);
      await ev(`(function(){ var b=document.querySelector('[data-mespk="fire"]'); if(b) b.click(); })()`);
      await sleep(1400);
      const mf = await ev(`(function(){
        var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
        return {shell:document.querySelectorAll('.cx-fw-shell').length, sp:document.querySelectorAll('.cx-fw-sp').length,
          from:last&&last.from, text:last&&last.text, mine:!!(last&&last.mine)};
      })()`);
      ok('我放的烟花升空了（火点在排）', mf.shell >= 1 || mf.sp >= 1, JSON.stringify(mf));
      ok('聊天里落「你放了一发小烟花」', mf.from === 'system' && /你放了一发小烟花/.test(String(mf.text)) && mf.mine === true, JSON.stringify(mf));

      /* 按住吹气（2026-12-24 恢复「用户放泡泡的动画」）：点自己头像开册 →
         在「按住吹气」上按住 750ms → 册子收掉、泡泡从你这一侧连冒、小条「你吹的」；
         松手收口落「你吹了 N 枚泡泡」一行。 */
      await sleep(2200);
      await ev(`XZ.openMeBubble()`); await sleep(400);
      const bb = await ev(`(function(){ var b=document.querySelector('[data-mebub="blow"]'); if(!b) return null; b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, text:b.textContent.replace(/\s+/g,' ').trim()}; })()`);
      ok('小册里「按住吹气」一行在', !!bb && /按住吹气/.test(bb.text), JSON.stringify(bb));
      if (bb) {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bb.x, y: bb.y, button: 'left', clickCount: 1 });
        await sleep(760);
        const held = await ev(`(function(){
          var bubs=[].slice.call(document.querySelectorAll('.cx-bubbles .cx-bub'));
          var w=document.querySelector('.cx-bubbles .cx-bub-whisper.is-r');
          var p=document.querySelector('.cx-bubbles .cx-bub-puff.is-r');
          return {n:bubs.length, right:bubs.filter(function(x){ return parseFloat(x.style.left) >= 55; }).length,
            blowing:XZ.Bubbles && XZ.Bubbles.meBlowing ? XZ.Bubbles.meBlowing() : -99,
            whisper:w?w.textContent:'', puff:!!p, sheet:!!document.querySelector('.sheet .calm-sheet')};
        })()`);
        ok('按住吹气：册子收掉，泡泡从你这一侧连冒（≥2 枚）', held.sheet === false && held.blowing >= 2 && held.n >= 2 && held.right >= 2, JSON.stringify(held));
        ok('按住吹气：小条写「你吹的」（右侧）、白气在', held.whisper === '你吹的' && held.puff === true, JSON.stringify(held));
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bb.x, y: bb.y, button: 'left', clickCount: 1 });
        await sleep(320);
        const rel = await ev(`(function(){
          var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
          return {blowing:XZ.Bubbles && XZ.Bubbles.meBlowing ? XZ.Bubbles.meBlowing() : -99,
            from:last&&last.from, text:last&&last.text, bubMe:!!(last&&last.bubMe), n:last&&last.n};
        })()`);
        ok('松手收口：不再吹、聊天里落「你吹了 N 枚泡泡」一行', rel.blowing === -1 && rel.from === 'system' && rel.bubMe === true && /你吹了 \d+ 枚泡泡/.test(String(rel.text)) && rel.n >= 1, JSON.stringify(rel));
      }
      /* 新三种（2026-12-24）：小册里点「撒一把星星 / 飘几片花瓣 / 飞一个吻」——
         收册 → 从你这一侧出、小条写你的动作、聊天里按你的口吻落一行。 */
      await ev(`(function(){ XZ.closeSheet(); [].slice.call(document.querySelectorAll('.cx-bub-whisper')).forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); }); XZ.openMeBubble(); return 1; })()`);
      await sleep(350);
      await ev(`(function(){ var b=document.querySelector('[data-mespk="star"]'); if(b) b.click(); return !!b; })()`);
      await sleep(650);
      const ms = await ev(`(function(){
        var arr=[].slice.call(document.querySelectorAll('.cx-sparks .cx-st'));
        var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper.is-r')); w=w.length?w[w.length-1]:null;
        var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
        return {n:arr.length, right:arr.filter(function(x){ return parseFloat(x.style.left)>=55; }).length,
          whisper:w?w.textContent:'', from:last&&last.from, text:last&&last.text, spark:last&&last.spark, mine:!!(last&&last.mine)};
      })()`);
      ok('我放的星星从右侧飘上来（≥3 颗）', ms.n >= 3 && ms.right >= 3, JSON.stringify(ms));
      ok('小条写「你撒的」（右侧）', ms.whisper === '你撒的', String(ms.whisper));
      ok('聊天里落「你朝这边撒了一把小星星」', ms.from === 'system' && ms.spark === 'star' && /你朝这边撒了一把小星星/.test(String(ms.text)) && ms.mine === true, JSON.stringify(ms));

      await ev(`(function(){ XZ.closeSheet(); [].slice.call(document.querySelectorAll('.cx-bub-whisper')).forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); }); XZ.openMeBubble(); return 1; })()`);
      await sleep(350);
      await ev(`(function(){ var b=document.querySelector('[data-mespk="petal"]'); if(b) b.click(); return !!b; })()`);
      await sleep(700);
      const mp = await ev(`(function(){
        var arr=[].slice.call(document.querySelectorAll('.cx-sparks .cx-pt'));
        var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper.is-r')); w=w.length?w[w.length-1]:null;
        var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
        return {n:arr.length, right:arr.filter(function(x){ return parseFloat(x.style.left)>=55; }).length,
          whisper:w?w.textContent:'', from:last&&last.from, text:last&&last.text, spark:last&&last.spark, mine:!!(last&&last.mine)};
      })()`);
      ok('我放的花瓣从右侧飘落（≥2 片）', mp.n >= 2 && mp.right >= 2, JSON.stringify(mp));
      ok('小条写「你飘的」（右侧）', mp.whisper === '你飘的', String(mp.whisper));
      ok('聊天里落「你朝这边撒了几片花瓣」', mp.from === 'system' && mp.spark === 'petal' && /你朝这边撒了几片花瓣/.test(String(mp.text)) && mp.mine === true, JSON.stringify(mp));

      const kp0 = await ev(`XZ.sound && XZ.sound.kissProbe ? XZ.sound.kissProbe().n : -1`);
      await ev(`(function(){ XZ.closeSheet(); [].slice.call(document.querySelectorAll('.cx-bub-whisper')).forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); }); XZ.openMeBubble(); return 1; })()`);
      await sleep(350);
      await ev(`(function(){ var b=document.querySelector('[data-mespk="kiss"]'); if(b) b.click(); return !!b; })()`);
      await sleep(350);
      const mk = await ev(`(function(){
        var arr=[].slice.call(document.querySelectorAll('.cx-sparks .cx-ks'));
        var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper.is-r')); w=w.length?w[w.length-1]:null;
        var cid=XZ.contactId(); var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
        return {n:arr.length, whisper:w?w.textContent:'', from:last&&last.from, text:last&&last.text, spark:last&&last.spark, mine:!!(last&&last.mine),
          kissN:XZ.sound && XZ.sound.kissProbe ? XZ.sound.kissProbe().n : -1};
      })()`);
      ok('我放的飞吻沿弧线飞出（主心＋尾随）', mk.n >= 1, JSON.stringify(mk));
      ok('小条写「你飞的」（右侧）', mk.whisper === '你飞的', String(mk.whisper));
      ok('聊天里落「你朝这边飞了一个吻」', mk.from === 'system' && mk.spark === 'kiss' && /你朝这边飞了一个吻/.test(String(mk.text)) && mk.mine === true, JSON.stringify(mk));
      ok('飞吻配了一声「啵」', kp0 >= 0 && mk.kissN === kp0 + 1, JSON.stringify({before:kp0, after:mk.kissN}));
      await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(300);
    }

    console.log('\n[5b] 爱心纵深 · 连点合流 · 减少动态');
    await sleep(1500);   /* 上一段的小条/系统行散一会儿，下面按差值数 */
    /* 纵深：一捧里应有「远」的一档（更小更淡）。32% × 两把（14~20 颗），几乎必有。 */
    await ev(`(function(){ XZ.Sparks.hearts(XZ.contactId(), true); XZ.Sparks.hearts(XZ.contactId(), true); })()`);
    await sleep(2100);   /* 两把共 14~20 颗、210ms 一枚，等齐再数纵深 */
    const depth = await ev(`(function(){
      var a=[].slice.call(document.querySelectorAll('.cx-sparks .cx-ht'));
      var far=a.filter(function(x){ return x.classList.contains('is-far'); });
      var deep=a.filter(function(x){ return x.classList.contains('is-deep'); });
      var near=a.filter(function(x){ return !x.classList.contains('is-far'); });
      function avg(list){ if(!list.length) return 0; var s=0; list.forEach(function(x){ s+=parseFloat(x.style.width)||0; }); return s/list.length; }
      return {n:a.length, far:far.length, deep:deep.length, farAvg:avg(far), nearAvg:avg(near)};
    })()`);
    ok('一捧里有「远」的一档（平均更小一号）', depth.far >= 1 && depth.farAvg < depth.nearAvg, JSON.stringify(depth));
    ok('深远那档与深浅那档可以并存', depth.deep >= 1, JSON.stringify(depth));

    /* 连点合流：1.2 秒内第二次只补 3 颗、不再落第二条系统行；小条错位挂上去。 */
    await sleep(2800);   /* 让小条先散干净，whisper 计数从 0 开始 */
    const merge = await ev(`(function(){
      var cid=XZ.contactId();
      [].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper')).forEach(function(x){ if(x.parentNode) x.parentNode.removeChild(x); });
      var n0=XZ.chat(cid).msgs.length;
      XZ.Sparks.hearts(cid, true, true);   /* 第一次：整捧 + 系统行 */
      XZ.Sparks.hearts(cid, true, true);   /* 立刻第二次：合流，只补 3 颗 */
      var n1=XZ.chat(cid).msgs.length;
      var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper')).map(function(x){ return x.style.bottom || ''; });
      return {add:n1-n0, whispers:w};
    })()`);
    ok('连点两次只落一条系统行（第二次合流）', merge.add === 1, JSON.stringify(merge));
    ok('第二条小条往上错一行，不压住第一条', merge.whispers.length === 2 && merge.whispers[1] !== '' && merge.whispers[1] !== merge.whispers[0], JSON.stringify(merge.whispers));

    /* 减少动态：爱心改成 1.4 秒原地淡（is-rm / xz-ht-fade），不再长距离飘。 */
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    /* 媒体特性一变，视口那套可能重排/重挂聊天页（层会换一个）——等它落定再放。 */
    await sleep(700);
    const rmCall = await ev(`(function(){
      var before = XZ.Sparks.count();
      var r = XZ.Sparks.hearts(XZ.contactId(), true);
      var after = XZ.Sparks.count();
      return {r:r, before:before, after:after, layer:!!document.querySelector('.cx-sparks'),
        matches:!!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)};
    })()`);
    await sleep(350);
    const rm = await ev(`(function(){
      var all=[].slice.call(document.querySelectorAll('.cx-sparks .cx-ht'));
      var a=all.filter(function(x){ return x.classList.contains('is-rm'); });
      var an=a.length&&a[0].getAnimations?a[0].getAnimations():[];
      var innerEl=a.length?a[0].querySelector('.cx-ht-in'):null;
      var ian=innerEl&&innerEl.getAnimations?innerEl.getAnimations():[];
      return {call:${JSON.stringify(rmCall)}, total:all.length, cls:all.slice(0,3).map(function(x){return x.className;}),
        n:a.length, dur:a.length?a[0].style.getPropertyValue('--dur'):'',
        anim:a.length?getComputedStyle(a[0]).animationName:'',
        wa:an.length, waDur:an[0]&&an[0].effect&&an[0].effect.getTiming?an[0].effect.getTiming().duration:0,
        opv:a.length?parseFloat(getComputedStyle(a[0]).opacity)||0:0,
        matches:!!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches),
        inner:innerEl?getComputedStyle(innerEl).animationName:'', waInner:ian.length};
    })()`);
    ok('减少动态：爱心走原地淡（is-rm · 1.4s · WAAPI 仍看得见）', rm.n >= 1 && rm.dur === '1.40s' && rm.anim === 'none' && rm.wa >= 1 && rm.waDur === 1400 && rm.opv > 0, JSON.stringify({ n: rm.n, dur: rm.dur, anim: rm.anim, wa: rm.wa, waDur: rm.waDur, opv: rm.opv }));
    ok('减少动态：内层倾斜也停', rm.inner === 'none' && !rm.waInner, JSON.stringify({ inner: rm.inner, waInner: rm.waInner }));
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

    console.log('\n[5c] 撒星星 / 飘花瓣 / 飞吻：TA 触发 · 我的添加字卡 · 权限/整册闸 · 减少动态');
    await ev(`(function(){ [].slice.call(document.querySelectorAll('.cx-bub-whisper')).forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); }); return 1; })()`);
    const taStar = await ev(`(function(){
      var cid=XZ.contactId(), n0=XZ.chat(cid).msgs.length;
      var r=XZ.Sparks.stars(cid, true);
      var ms=XZ.chat(cid).msgs, last=ms[ms.length-1];
      var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper')); w=w.length?w[w.length-1]:null;
      return {r:r, add:ms.length-n0, from:last&&last.from, text:last&&last.text, spark:last&&last.spark, whisper:w?w.textContent:''};
    })()`);
    await sleep(650);
    const taStarN = await ev(`XZ.Sparks.starCount()`);
    ok('stars 强制口：TA 撒星星（系统行带原因／小条「TA 撒的」／≥3 颗）', taStar.r === true && taStar.add === 1 && taStar.from === 'system' && taStar.spark === 'star' && /星星/.test(String(taStar.text)) && /撒的$/.test(String(taStar.whisper)) && taStarN >= 3, JSON.stringify({ taStar: taStar, n: taStarN }));
    const starVis = await ev(`(function(){
      var all=[].slice.call(document.querySelectorAll('.cx-sparks .cx-st'));
      if(!all.length) return null;
      var el=all[0], p=el.querySelector('path'), cs=p?getComputedStyle(p):null;
      return { c: el.style.getPropertyValue('--st-c'), s: el.style.getPropertyValue('--st-s'), g: el.style.getPropertyValue('--st-g'),
        op: parseFloat(el.style.getPropertyValue('--op'))||0, stroke: cs?cs.stroke:'', sw: cs?parseFloat(cs.strokeWidth)||0:0 };
    })()`);
    ok('星星实绘：四枚饱和色之一＋深描边（stroke>0）＋不透明≥.7',
      starVis && /rgba\((255,184,42|68,164,255|255,96,148|160,112,255)/.test(starVis.c) && /rgba\(/.test(starVis.s) &&
      starVis.stroke !== 'none' && starVis.sw > 0 && starVis.op >= 0.7, JSON.stringify(starVis));
    await ev(`(function(){ [].slice.call(document.querySelectorAll('.cx-bub-whisper')).forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); }); return 1; })()`);
    const taPetal = await ev(`(function(){
      var cid=XZ.contactId(), n0=XZ.chat(cid).msgs.length;
      var r=XZ.Sparks.petals(cid, true);
      var ms=XZ.chat(cid).msgs, last=ms[ms.length-1];
      var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper')); w=w.length?w[w.length-1]:null;
      return {r:r, add:ms.length-n0, from:last&&last.from, text:last&&last.text, spark:last&&last.spark, whisper:w?w.textContent:''};
    })()`);
    await sleep(700);
    const taPetalN = await ev(`XZ.Sparks.petalCount()`);
    ok('petals 强制口：TA 飘花瓣（系统行带原因／小条「TA 飘的」／≥2 片）', taPetal.r === true && taPetal.add === 1 && taPetal.from === 'system' && taPetal.spark === 'petal' && /花瓣/.test(String(taPetal.text)) && /飘的$/.test(String(taPetal.whisper)) && taPetalN >= 2, JSON.stringify({ taPetal: taPetal, n: taPetalN }));
    await ev(`(function(){ [].slice.call(document.querySelectorAll('.cx-bub-whisper')).forEach(function(x){ if(x.parentNode)x.parentNode.removeChild(x); }); return 1; })()`);
    const kp0 = await ev(`XZ.sound.kissProbe().n`);
    const taKiss = await ev(`(function(){
      var cid=XZ.contactId(), n0=XZ.chat(cid).msgs.length;
      var r=XZ.Sparks.kiss(cid, true);
      var ms=XZ.chat(cid).msgs, last=ms[ms.length-1];
      var w=[].slice.call(document.querySelectorAll('.cx-sparks .cx-bub-whisper')); w=w.length?w[w.length-1]:null;
      return {r:r, add:ms.length-n0, from:last&&last.from, text:last&&last.text, spark:last&&last.spark, whisper:w?w.textContent:''};
    })()`);
    await sleep(350);
    const taKissN = await ev(`XZ.Sparks.kissCount()`);
    const kp1 = await ev(`XZ.sound.kissProbe().n`);
    ok('kiss 强制口：TA 飞吻（系统行带原因／小条「TA 飞的」／弧线＋尾随）', taKiss.r === true && taKiss.add === 1 && taKiss.from === 'system' && taKiss.spark === 'kiss' && /吻/.test(String(taKiss.text)) && /飞的$/.test(String(taKiss.whisper)) && taKissN >= 1, JSON.stringify({ taKiss: taKiss, n: taKissN }));
    ok('飞吻真的配了一声「啵」', kp0 >= 0 && kp1 === kp0 + 1, JSON.stringify({ before: kp0, after: kp1 }));

    /* 我的添加字卡：把撒星星系统预设全关，只留自添那张 → 原因必须抽到它 */
    await ev(`(function(){ XZ.toyAdd('star', ['【STAR-CARD】今晚的星星都是给你的。']); XZ.toyPresetGroups('star').forEach(function(g){ XZ.toyPresetGroupSet('star', g.id, false); }); return 1; })()`);
    await sleep(120);
    const customStar = await ev(`(function(){
      var cid=XZ.contactId(), n0=XZ.chat(cid).msgs.length;
      var r=XZ.Sparks.stars(cid, true);
      var ms=XZ.chat(cid).msgs, last=ms[ms.length-1];
      return {r:r, add:ms.length-n0, text:last&&last.text, spark:last&&last.spark};
    })()`);
    ok('星星原因优先抽「我的添加」字卡（系统预设全关）', customStar.r === true && customStar.add === 1 && customStar.spark === 'star' && /【STAR-CARD】今晚的星星都是给你的。/.test(String(customStar.text)), JSON.stringify(customStar));
    await ev(`(function(){ XZ.toyPresetGroups('star').forEach(function(g){ XZ.toyPresetGroupSet('star', g.id, true); }); return 1; })()`);
    const gates = await ev(`(function(){
      var cid=XZ.contactId();
      XZ.permSet('starTa', false); var o1=XZ.Sparks.stars(cid)===false; XZ.permSet('starTa', true);
      XZ.permSet('petalTa', false); var o2=XZ.Sparks.petals(cid)===false; XZ.permSet('petalTa', true);
      XZ.permSet('kissTa', false); var o3=XZ.Sparks.kiss(cid)===false; XZ.permSet('kissTa', true);
      XZ.toyPresetKindSet('star', false); var k1=XZ.Sparks.stars(cid)===false; XZ.toyPresetKindSet('star', true);
      XZ.toyPresetKindSet('petal', false); var k2=XZ.Sparks.petals(cid)===false; XZ.toyPresetKindSet('petal', true);
      XZ.toyPresetKindSet('kiss', false); var k3=XZ.Sparks.kiss(cid)===false; XZ.toyPresetKindSet('kiss', true);
      return {o1:o1, o2:o2, o3:o3, k1:k1, k2:k2, k3:k3};
    })()`);
    ok('权限关/整册关：三件 force=false 都不放（反向对照）', gates.o1 && gates.o2 && gates.o3 && gates.k1 && gates.k2 && gates.k3, JSON.stringify(gates));

    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(650);
    await ev(`(function(){ var cid=XZ.contactId(); XZ.Sparks.stars(cid, true); XZ.Sparks.petals(cid, true); XZ.Sparks.kiss(cid, true); return 1; })()`);
    await sleep(280);
    const rmNew = await ev(`(function(){
      function pick(sel){ var all=[].slice.call(document.querySelectorAll('.cx-sparks ' + sel)); return all.length ? all[all.length-1] : null; }
      var st=pick('.cx-st'), pt=pick('.cx-pt'), ks=pick('.cx-ks');
      function wa(x){ return x && x.getAnimations ? x.getAnimations().length : 0; }
      return {st:st?st.className:'', pt:pt?pt.className:'', ks:ks?ks.className:'', stWa:wa(st), ptWa:wa(pt), ksWa:wa(ks)};
    })()`);
    ok('减少动态下新三种都改短淡（is-rm · WAAPI），仍看得见', /is-rm/.test(rmNew.st) && /is-rm/.test(rmNew.pt) && rmNew.ks && rmNew.stWa >= 1 && rmNew.ptWa >= 1 && rmNew.ksWa >= 1, JSON.stringify(rmNew));
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await sleep(300);

    console.log('\n[6] 设置面板：五行参数');
    await ev(`XZ.openTaPanel && XZ.openTaPanel()`); await sleep(500);
    const p1 = await ev(`(function(){
      var b=document.querySelector('#pcGroups button[data-tg="2"]'); if(b) b.click();
      var row=document.querySelector('.ta-row[data-ta="heartTa"]');
      var p=document.querySelector('#stHeartPct');
      var out={row:!!row, name:row?row.querySelector('.ta-k b').textContent:'', pct:p&&p.value};
      if(p){ p.value='55'; p.dispatchEvent(new Event('change',{bubbles:true})); }
      out.after={stored:XZ.settingsOf(XZ.contactId()).heartPct, api:XZ.Sparks.heartPct(XZ.contactId())};
      var g=document.querySelector('#stHeartGapMin');
      out.gap=g&&g.value;
      return out;
    })()`);
    ok('「TA 放爱心」一行在、概率格出厂 4%', p1.row === true && /TA 放爱心/.test(p1.name) && p1.pct === '4', JSON.stringify(p1));
    ok('改概率真落账（按人存、API 同读）', p1.after && p1.after.stored === 55 && p1.after.api === 55, JSON.stringify(p1.after));
    const p2 = await ev(`(function(){
      var row=document.querySelector('.ta-row[data-ta="fireTa"]');
      var p=document.querySelector('#stFirePct');
      var g=document.querySelector('#stFireGapMin');
      var out={row:!!row, name:row?row.querySelector('.ta-k b').textContent:'', pct:p&&p.value, gap:g&&g.value};
      if(g){ g.value='40'; g.dispatchEvent(new Event('change',{bubbles:true})); }
      out.after={stored:XZ.settingsOf(XZ.contactId()).fireGapMin, api:XZ.Sparks.fireGap(XZ.contactId())};
      if(g){ g.value='90'; g.dispatchEvent(new Event('change',{bubbles:true})); }
      return out;
    })()`);
    ok('「TA 放烟花」一行在，出厂 90 分／3%', p2.row === true && /TA 放烟花/.test(p2.name) && p2.pct === '3' && p2.gap === '90', JSON.stringify(p2));
    ok('改间隔真落账（0~240 分）', p2.after && p2.after.stored === 40 && p2.after.api === 40, JSON.stringify(p2.after));
    const p3 = await ev(`(function(){
      var cid=XZ.contactId();
      var star=document.querySelector('.ta-row[data-ta="starTa"]'), petal=document.querySelector('.ta-row[data-ta="petalTa"]'), kiss=document.querySelector('.ta-row[data-ta="kissTa"]');
      var sp=document.querySelector('#stStarPct'), sg=document.querySelector('#stStarGapMin');
      var pp=document.querySelector('#stPetalPct'), pg=document.querySelector('#stPetalGapMin');
      var kp=document.querySelector('#stKissPct'), kg=document.querySelector('#stKissGapMin');
      var out={star:!!star, starName:star?star.querySelector('.ta-k b').textContent:'', sp:sp&&sp.value, sg:sg&&sg.value,
        petal:!!petal, petalName:petal?petal.querySelector('.ta-k b').textContent:'', pp:pp&&pp.value, pg:pg&&pg.value,
        kiss:!!kiss, kissName:kiss?kiss.querySelector('.ta-k b').textContent:'', kp:kp&&kp.value, kg:kg&&kg.value,
        tryIds:['stStarTry','stPetalTry','stKissTry'].every(function(id){return !!document.getElementById(id);}),
        libIds:['stStarLib','stPetalLib','stKissLib'].every(function(id){return !!document.getElementById(id);})};
      if(sp){ sp.value='55'; sp.dispatchEvent(new Event('change',{bubbles:true})); }
      if(sg){ sg.value='40'; sg.dispatchEvent(new Event('change',{bubbles:true})); }
      if(pp){ pp.value='25'; pp.dispatchEvent(new Event('change',{bubbles:true})); }
      if(kp){ kp.value='35'; kp.dispatchEvent(new Event('change',{bubbles:true})); }
      out.after={starPct:XZ.settingsOf(cid).starPct, starGap:XZ.settingsOf(cid).starGapMin, starApiP:XZ.Sparks.starPct(cid), starApiG:XZ.Sparks.starGap(cid),
        petalPct:XZ.settingsOf(cid).petalPct, kissPct:XZ.settingsOf(cid).kissPct};
      return out;
    })()`);
    ok('「TA 撒星星 / 飘花瓣 / 飞吻」三行在且出厂 60/4、60/4、90/3', p3.star && /TA 撒星星/.test(p3.starName) && p3.sp === '4' && p3.sg === '60' && p3.petal && /TA 飘花瓣/.test(p3.petalName) && p3.pp === '4' && p3.pg === '60' && p3.kiss && /TA 飞吻/.test(p3.kissName) && p3.kp === '3' && p3.kg === '90' && p3.tryIds === true && p3.libIds === true, JSON.stringify(p3));
    ok('新三行概率/间隔改完落账（按人存、API 同读）', p3.after && p3.after.starPct === 55 && p3.after.starGap === 40 && p3.after.starApiP === 55 && p3.after.starApiG === 40 && p3.after.petalPct === 25 && p3.after.kissPct === 35, JSON.stringify(p3.after));
    await ev(`(function(){ var b=XZ.behaviorOf(XZ.contactId()); delete b.starPct; delete b.starGapMin; delete b.petalPct; delete b.kissPct; XZ.save(); return 1; })()`);
    await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(300);
    await ev(`(function(){ var cid=XZ.contactId(); XZ.behaviorOf(cid).heartPct=4; XZ.save(); })()`);

    console.log('\n[7] 离开聊天页收干净、回来重新挂上');
    /* 先放一把爱心当对照：切页前层里确实有东西，才谈得上「收干净」 */
    await ev(`(function(){ XZ.Sparks.hearts(XZ.contactId(), true); })()`);
    await sleep(600);
    const beforeLeave = await ev(`XZ.Sparks.count()`);
    ok('切页前层里确有特效（对照）', beforeLeave > 0, String(beforeLeave));
    await ev(`XZ.go('cards')`);
    await sleep(900);
    ok('离开后层没了', (await ev(`!document.querySelector('.cx-sparks')`)) === true);
    ok('离开后特效残渣也收干净了', (await ev(`XZ.Sparks.count()`)) === 0, String(await ev(`XZ.Sparks.count()`)));
    await ev(`XZ.go('home')`);
    await sleep(900);
    ok('回聊天页重新挂上', (await ev(`!!document.querySelector('.cx-sparks')`)) === true);

    if (process.env.XZ_SHOT) {
      try {
        await ev(`(function(){ var cid=XZ.contactId(); XZ.Sparks.hearts(cid, true); })()`);
        await sleep(1400);
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'sparks_hearts.png'), Buffer.from(shot.result.data, 'base64'));
        await ev(`(function(){ var cid=XZ.contactId(); XZ.Sparks.firework(cid, true); })()`);
        await sleep(1100);
        const shot2 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'sparks_fire.png'), Buffer.from(shot2.result.data, 'base64'));
        await ev(`document.documentElement.setAttribute('data-theme','night')`);
        await sleep(420);
        await ev(`(function(){ var cid=XZ.contactId(); XZ.Sparks.firework(cid, true); })()`);
        await sleep(1100);
        const shot3 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'sparks_fire_night.png'), Buffer.from(shot3.result.data, 'base64'));
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[8] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 260));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
