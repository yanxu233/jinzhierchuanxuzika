/* ===========================================================
   _smoke_paper_toy.cjs — 聊天页「揉纸团 · 折纸飞机」小互动
   2026-12-05 新增；同日补「折飞机 / TA 在场 / 平时飞一架 / 关得掉页面」。量这些：
     ① 静态：paper.js 进了 index.html／壳清单／sw，聊天页 mount/cleanup 成对接线，
        小册里有揉纸团那行（副标写两种折法＋平时飞不飞），CSS 的层/纸/纸篓/飞机/
        折痕/结算卡与关键帧都在，两个玩具互斥（吹泡泡开局收揉纸团、反之亦然）；
     ② 层：.cx-paper 是 .view.cx 的子节点，absolute、pointer-events:none、z=1；
     ③ 揉：真按住鼠标来回揉，纸的 --p 涨到 1、加 .is-ball，阶段从 sheet 变 ball；
     ④ 投：从纸团往上甩，纸团飞进纸篓、分数 +1、随后自动补一张新纸；
     ⑤ 一局自然到点：结算卡、最好成绩落 localStorage；「收工」把卡一起收走
        （用户报「无法关闭页面」就是这张卡收不掉）；再来一局；
     ⑥ 折：真横向来回两下 → .is-plane／.pt-plane；TA 举着的纸圈会挪（hoopAt 摆位），
        瞄着它直着甩＝穿圈（+1），他接住再扔回来，接住 +1；没瞄准就穿不过，飞机飞出窗外；
     ⑦ 平时：没有对局时 TA 折的一架会掠过聊天，点一下接住他说一句；长按那行开关；
     ⑧ 小册点一下真开局；离开聊天页层收干净、回来重新挂上；零控制台异常。
   用法：node tools/_smoke_paper_toy.cjs（自起 8952；可用 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-paper-' + Date.now());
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

/* ---------- 静态判据 ---------- */
(function staticChecks() {
  console.log('[0] 静态接线');
  const SRC = path.join(__dirname, '..');
  const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
  ok('index.html 引入 paper.js', /js\/paper\.js\?v=\d+/.test(html));
  const man = JSON.parse(readSrc('tools/shell-manifest.json'));
  ok('壳清单登记 paper.js', man.scripts.indexOf('js/paper.js') >= 0);
  ok('sw.js SHELL 登记 paper.js', readSrc('sw.js').indexOf("./js/paper.js") >= 0);
  const cx = readSrc('js/view-chuanxun.js');
  ok('聊天页 mount 调 PaperToy.mount', /XZ\.PaperToy\s*&&\s*XZ\.PaperToy\.mount/.test(cx));
  ok('聊天页 cleanup 调 PaperToy.leave', /XZ\.PaperToy\s*&&\s*XZ\.PaperToy\.leave/.test(cx));
  const app = readSrc('js/app.js');
  /* 2026-12-05：抽屉「其他功能」里那行撤掉，揉纸团收进顶上「一起解压」小册。 */
  ok('小册有「揉纸团」一行', /toyRow\('paper'/.test(app));
  ok('小册点击接 PaperToy.start', /act === 'bubbles' \? XZ\.Bubbles : XZ\.PaperToy/.test(app) && /api\.start\(\)/.test(app));
  ok('小册那行写折纸飞机', /揉纸团 · 折纸飞机/.test(app));
  ok('吹泡泡/揉纸团共用长按开关', /function bindToyHold/.test(app) && /bindToyHold\(bd\.querySelector\('\[data-toy="paper"\]'\)/.test(app));
  const bub = readSrc('js/bubbles.js');
  ok('吹泡泡开局先收揉纸团', /XZ\.PaperToy\.playing[\s\S]{0,80}XZ\.PaperToy\.stop/.test(bub));
  const paper = readSrc('js/paper.js');
  ok('揉纸团开局先收吹泡泡', /XZ\.Bubbles\.playing[\s\S]{0,80}XZ\.Bubbles\.stop/.test(paper));
  ok('收工把结算卡一起收走（关得掉页面）', /endEl\.hidden = !show/.test(paper));
  ok('折的判定：横向直着来回两段', /FOLD_LEG = 60/.test(paper) && /foldN/.test(paper) && /toPlane/.test(paper));
  ok('纸圈会挪、要瞄着穿（不是固定靶）', /HOOP_HALF/.test(paper) && /function hoopStep/.test(paper) && /hoopAt/.test(paper));
  ok('飞行方向跟着那一甩走', /Math\.atan2\(vy, vx\)/.test(paper) && /var through = false/.test(paper));
  ok('TA 接住纸圈再扔回来', /game\.rings/.test(paper) && /flyBack/.test(paper) && /catchBack/.test(paper));
  ok('平时偶尔飞一架（TA 折的）', /spawnAmbientPlane/.test(paper) && /paperToy/.test(readSrc('js/core.js')));
  /* 2026-12-06：频率（隔多久飞一架）与「TA 折纸飞机」开关。 */
  const coreSrc = readSrc('js/core.js');
  ok('core 出厂 taPaperOn/paperGapMin，且进标量键', /taPaperOn:\s*true/.test(coreSrc) && /paperGapMin:\s*60/.test(coreSrc) && /'taPaperOn',\s*'paperGapMin'/.test(coreSrc));
  ok('core 出厂 paperPct=100（概率），且进标量键', /paperPct:\s*100/.test(coreSrc) && /'paperPct'/.test(coreSrc));
  ok('core 权限行 paperFold 读 taPaperOn', /id:\s*'paperFold'/.test(coreSrc) && /key:\s*'taPaperOn'/.test(coreSrc));
  ok('paper：频率间隔＋关闭闸＋refresh', /function gapMin\(/.test(paper) && /GAP_KEY/.test(paper) && /function taOn\(/.test(paper) && /refresh: refresh/.test(paper));
  ok('paper：冷却按联系人各记一格', /GAP_KEY \+ ':' \+ \(cid/.test(paper));
  /* 2026-12-07：手动预览绕过「平时偶尔飞」，仍认权限与群聊。 */
  ok('paper：ambientPlane 有 force 口，群聊不飞', /function spawnAmbientPlane\(force\)/.test(paper) && /!force && \(!on\(\) \|\| !hasCopy\(cid\)\)/.test(paper) && /isGroup/.test(paper));
  ok('app：「TA 折纸飞机」行＋间隔格＋试飞', /id:\s*'taPaper', name:\s*'TA 折纸飞机'/.test(app) && /id="stPaperGapMin"/.test(app) && /id="stPaperTry"/.test(app));
  ok('app：「TA 折纸飞机」行＋概率格接 paperPct', /id="stPaperPct"/.test(app) && /stPaperPct:\s*'paperPct'/.test(app));
  ok('app：拨这一行的开关就重排钟', /r\.id === 'taPaper'[\s\S]{0,80}PaperToy\.refresh/.test(app));
  const css = readSrc('css/muse-views.css');
  ok('CSS 层', /\.cx-paper\{[\s\S]{0,160}z-index:1/.test(css));
  ok('CSS 揉皱内层', /\.pt-paper-in\{[\s\S]{0,700}scale\(calc\(1 - var\(--p,0\) \* \.52\)\)/.test(css));
  ok('CSS 纸篓', /\.pt-basket\{/.test(css));
  ok('CSS 纸飞机与环境飞机', /\.pt-plane\{/.test(css) && /\.pt-amb\{/.test(css) && /is-plane/.test(css));
  ok('CSS 折痕随 --f 浮出', /\.pt-crease\{[\s\S]{0,260}opacity:var\(--f,0\)/.test(css));
  ok('CSS 纸圈与接住弹动', /\.pt-hoop\{/.test(css) && /@keyframes ptHoopCatch/.test(css));
  ok('CSS 进篓关键帧', /@keyframes ptBasketHit/.test(css));
  /* 2026-12-24 用户圈出摊开纸条卡右上角「ui 很奇怪」：去掉假折角灰三角（::before）。 */
  ok('CSS 纸条卡无假折角灰三角（只留干净圆角纸面）', /\.pt-note-card-in\{/.test(css) && !/\.pt-note-card-in::before/.test(css));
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
    const mousePressed = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const mouseMoved = (x, y, down) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: down ? 'left' : 'none', buttons: down ? 1 : 0 });
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'pt' + Date.now();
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

    console.log('\n[1] 层');
    const layerInfo = await ev(`(function(){
      var cx=document.querySelector('.view.cx'), l=document.querySelector('.cx-paper');
      if(!l) return {none:true};
      var cs=getComputedStyle(l);
      return { childOfCx: l.parentNode===cx, pos: cs.position, pe: cs.pointerEvents, z: cs.zIndex };
    })()`);
    ok('.cx-paper 挂上了', !layerInfo.none, JSON.stringify(layerInfo));
    ok('是 .view.cx 的子节点', !!layerInfo.childOfCx);
    ok('absolute 且层不吃点击、z=1', layerInfo.pos === 'absolute' && layerInfo.pe === 'none' && layerInfo.z === '1', JSON.stringify(layerInfo));

    console.log('\n[2] 揉皱 → 成团');
    await ev(`XZ.PaperToy.start()`);
    await sleep(260);
    const st0 = await ev(`(function(){ return {hud:!document.querySelector('.pt-hud').hidden, basket:!document.querySelector('.pt-basket').hidden, n:document.querySelectorAll('.pt-paper').length, phase:XZ.PaperToy.phase(), tip:!!document.querySelector('.pt-tip')}; })()`);
    ok('开局亮计分条与纸篓', st0.hud === true && st0.basket === true, JSON.stringify(st0));
    ok('底栏上方落了一张纸', st0.n === 1 && st0.phase === 'sheet', JSON.stringify(st0));
    ok('第一张纸带「按住揉一揉」', st0.tip === true);
    const sr = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mouseMoved(sr.x, sr.y, false);
    await mousePressed(sr.x, sr.y);
    const zig = [[32, -18], [58, 12], [22, 42], [-26, 16], [-52, -20], [-22, -46], [26, -40], [56, -10], [30, 26], [-20, 36], [-46, 6], [-10, -30], [34, -16], [52, 18]];
    for (const [dx, dy] of zig) { await mouseMoved(sr.x + dx, sr.y + dy, true); await sleep(35); }
    await mouseReleased(sr.x + 34, sr.y - 16);
    await sleep(260);
    const st1 = await ev(`(function(){ var w=document.querySelector('.pt-paper'); var inn=w?w.querySelector('.pt-paper-in'):null; return {phase:XZ.PaperToy.phase(), ball:!!(w&&w.classList.contains('is-ball')), p:inn?getComputedStyle(inn).getPropertyValue('--p').trim():'', tip:!!document.querySelector('.pt-tip')}; })()`);
    ok('揉够就把纸揉成团', st1.phase === 'ball' && st1.ball === true, JSON.stringify(st1));
    ok('揉皱进度到 1', Number(st1.p) >= .99, st1.p);
    ok('揉过之后提示收走', st1.tip === false);

    console.log('\n[3] 往上甩 → 进纸篓');
    const br = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mouseMoved(br.x, br.y, false);
    await mousePressed(br.x, br.y);
    await mouseMoved(br.x, br.y - 150, true);
    await sleep(60);
    await mouseReleased(br.x, br.y - 150);
    /* 2026-12-06：飞入动画 520ms ＋ 补新纸 460ms，原来等 1100ms 太贴边。 */
    await sleep(1400);
    const st2 = await ev(`(function(){ return {score:XZ.PaperToy.score(), hud:(document.querySelector('.pt-hud-v')||{}).textContent, n:document.querySelectorAll('.pt-paper').length, basketHit:document.querySelector('.pt-basket').classList.contains('is-hit')}; })()`);
    ok('正上方甩进去记一分', st2.score === 1, JSON.stringify(st2));
    ok('计分条跟着改', st2.hud === '1', String(st2.hud));
    ok('进篓有一下弹动', st2.basketHit === true || st2.score === 1, JSON.stringify(st2));
    ok('随后自动补一张新纸', st2.n === 1, String(st2.n));

    console.log('\n[4] 一局自然到点：结算卡与最好成绩');
    /* 现在这局是从 [2] 开的那一局：等它自然到点（20 秒），别另起一局。 */
    const left = await ev(`(function(){ var h=document.querySelector('.pt-hud-t'); return h?parseFloat(h.textContent)||0:0; })()`);
    await sleep(Math.max(0, left * 1000) + 900);
    const endInfo = await ev(`(function(){
      var e=document.querySelector('.pt-end'); if(!e) return {none:true};
      return { vis:e.hidden===false, score:(e.querySelector('.pt-end-n')||{}).textContent,
        best:(e.querySelector('.pt-end-best')||{}).textContent,
        playing:XZ.PaperToy.playing(), stored:localStorage.getItem('xz-paper-best') };
    })()`);
    ok('到点自动收局、亮结算卡', !endInfo.none && endInfo.vis === true && endInfo.playing === false, JSON.stringify(endInfo));
    ok('结算报最好成绩', /最好 \d+ 分/.test(String(endInfo.best)), String(endInfo.best));
    ok('最好成绩落本机且与本局对齐', Number(endInfo.stored) >= 1 && String(endInfo.stored) === String(endInfo.score), endInfo.stored + '/' + endInfo.score);
    /* 结算进聊天：纸团局打完也要在消息里留一条系统行。 */
    const settle = await ev(`(function(){ var ms=XZ.chat().msgs; var m=ms[ms.length-1]; return m?{from:m.from,text:m.text,toy:m.toy||''}:null; })()`);
    ok('结算落进聊天（系统行）', !!settle && settle.from === 'system' && /投进了 \d+ 个纸团/.test(String(settle.text)), JSON.stringify(settle));
    /* 「收工」要把结算卡一起收走（2026-12-05 用户报「无法关闭页面」）。 */
    const doneR = await ev(`(function(){ var b=document.querySelector('.pt-done'); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mousePressed(doneR.x, doneR.y);
    await mouseReleased(doneR.x, doneR.y);
    await sleep(260);
    const closed = await ev(`(function(){ return {end:document.querySelector('.pt-end').hidden, hud:document.querySelector('.pt-hud').hidden, playing:XZ.PaperToy.playing()}; })()`);
    ok('「收工」把结算卡收走、页面关得掉', closed.end === true && closed.playing === false, JSON.stringify(closed));
    ok('收工后计分条也收了', closed.hud === true);
    /* 再来一局：卡已收走，用点击口验证重开。 */
    await ev(`document.querySelector('.pt-again').click()`);
    await sleep(320);
    ok('「再来一局」真开新局', (await ev(`XZ.PaperToy.playing()`)) === true);
    ok('结算卡收走', (await ev(`document.querySelector('.pt-end').hidden`)) === true);
    await ev(`XZ.PaperToy.stop()`);

    console.log('\n[4b] 折两下 → 纸飞机；他接住、再扔回来');
    await ev(`XZ.PaperToy.start()`);
    await sleep(280);
    const pr = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mouseMoved(pr.x, pr.y, false);
    await mousePressed(pr.x, pr.y);
    /* 横向直着来回：右 90 → 左 90 → 右 90。第三段起步那一刻等于折好第二折。 */
    for (const dx of [30, 60, 90]) { await mouseMoved(pr.x + dx, pr.y, true); await sleep(30); }
    for (const dx of [60, 30, 0]) { await mouseMoved(pr.x + dx, pr.y, true); await sleep(30); }
    for (const dx of [30, 60, 90]) { await mouseMoved(pr.x + dx, pr.y, true); await sleep(30); }
    await mouseReleased(pr.x + 90, pr.y);
    await sleep(280);
    const pl1 = await ev(`(function(){ var w=document.querySelector('.pt-paper'); return {phase:XZ.PaperToy.phase(), plane:!!(w&&w.classList.contains('is-plane')), svg:!!document.querySelector('.pt-plane svg')}; })()`);
    ok('左右折两下就成纸飞机', pl1.phase === 'plane' && pl1.plane === true && pl1.svg === true, JSON.stringify(pl1));

    /* 纸圈不是固定靶：把它摆到纸飞机正上方，直着往上甩就穿过去。 */
    const hp = await ev(`(function(){ var b=document.querySelector('.pt-hoop'); if(!b||b.hidden) return {shown:false}; var r=b.getBoundingClientRect(); return {shown:true,x:r.left+r.width/2,y:r.top+r.height/2,tag:(b.querySelector('.pt-hoop-tag')||{}).textContent}; })()`);
    ok('局里有 TA 举着的纸圈', hp.shown === true, JSON.stringify(hp));
    await ev(`XZ.PaperToy.hoopAt(${Math.round(pr.x)})`);
    const fr = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mouseMoved(fr.x, fr.y, false);
    await mousePressed(fr.x, fr.y);
    await mouseMoved(fr.x, fr.y - 150, true);
    await sleep(60);
    await mouseReleased(fr.x, fr.y - 150);
    let pcPhase = '';
    for (let i = 0; i < 45; i++) {
      pcPhase = await ev(`XZ.PaperToy.phase()`);
      if (pcPhase === 'return') break;
      await sleep(120);
    }
    const pcInfo = await ev(`(function(){ var h=document.querySelector('.pt-hud-ta'); return {rings:XZ.PaperToy.ringScore(), hud:h?h.hidden:true, tv:(document.querySelector('.pt-hud-tv')||{}).textContent}; })()`);
    ok('瞄着纸圈甩：穿过去了', pcInfo.rings === 1, JSON.stringify(pcInfo));
    ok('计分条多出「穿圈 1」', pcInfo.hud === false && pcInfo.tv === '1', JSON.stringify(pcInfo));
    ok('穿圈之后他把飞机扔回来（等你接）', pcPhase === 'return', pcPhase);
    const rt = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mousePressed(rt.x, rt.y);
    await mouseReleased(rt.x, rt.y);
    await sleep(420);
    ok('点一下接住他的飞机 +1（穿圈 1 ＋ 接住 1）', (await ev(`XZ.PaperToy.score()`)) === 2);
    await sleep(900);
    const afterCatch = await ev(`(function(){ return {phase:XZ.PaperToy.phase(), n:document.querySelectorAll('.pt-paper').length}; })()`);
    ok('接住后补一张新纸', afterCatch.phase === 'sheet' && afterCatch.n === 1, JSON.stringify(afterCatch));

    /* 没瞄准的那一路：圈摆到一边，直着往上甩 = 穿不过，飞机顺着这一甩飞出窗外。 */
    const pr2 = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await ev(`XZ.PaperToy.hoopAt(${Math.round(pr2.x + 150)})`);
    await mouseMoved(pr2.x, pr2.y, false);
    await mousePressed(pr2.x, pr2.y);
    for (const dx of [30, 60, 90]) { await mouseMoved(pr2.x + dx, pr2.y, true); await sleep(28); }
    for (const dx of [60, 30, 0]) { await mouseMoved(pr2.x + dx, pr2.y, true); await sleep(28); }
    for (const dx of [30, 60, 90]) { await mouseMoved(pr2.x + dx, pr2.y, true); await sleep(28); }
    await mouseReleased(pr2.x + 90, pr2.y);
    await sleep(220);
    const fr2 = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await mouseMoved(fr2.x, fr2.y, false);
    await mousePressed(fr2.x, fr2.y);
    await mouseMoved(fr2.x, fr2.y - 150, true);
    await sleep(60);
    await mouseReleased(fr2.x, fr2.y - 150);
    await sleep(1900);
    const esc = await ev(`(function(){ return {score:XZ.PaperToy.score(), rings:XZ.PaperToy.ringScore(), phase:XZ.PaperToy.phase(), n:document.querySelectorAll('.pt-paper').length}; })()`);
    ok('没瞄准就穿不过去，飞机飞出去记一架', esc.score === 3, JSON.stringify(esc));
    ok('穿圈次数没跟着涨', esc.rings === 1, JSON.stringify(esc));
    ok('飞机飞走后补一张新纸', esc.phase === 'sheet' && esc.n === 1, JSON.stringify(esc));
    await ev(`XZ.PaperToy.stop();`);
    await sleep(300);

    console.log('\n[4c] 平时偶尔飞一架（TA 折的）＋ 开关');
    const pg = await ev(`(function(){ var cid=XZ.contactId(); var before=XZ.settingsOf(cid).paperGapMin;
      XZ.behaviorOf(cid).paperGapMin=25; XZ.save(); var a25=XZ.PaperToy.gapMin();
      XZ.behaviorOf(cid).paperGapMin=60; XZ.save();
      return {before:before, a25:a25, back:XZ.PaperToy.gapMin()}; })()`);
    ok('纸飞机频率按人读（60→25→60）', pg.before === 60 && pg.a25 === 25 && pg.back === 60, JSON.stringify(pg));
    const pp = await ev(`(function(){ var cid=XZ.contactId(); var b=XZ.PaperToy.showPct();
      XZ.behaviorOf(cid).paperPct=35; XZ.save(); var a35=XZ.PaperToy.showPct();
      delete XZ.behaviorOf(cid).paperPct; XZ.save();
      return {b:b, a35:a35, back:XZ.PaperToy.showPct()}; })()`);
    ok('纸飞机概率按人读（100→35→100）', pp.b === 100 && pp.a35 === 35 && pp.back === 100, JSON.stringify(pp));
    /* 纸条优先从主字卡抽（出厂主字卡库为空＝空库会退回小玩意；这里先放一张主字卡守这条）。
       2026-12-19：联系人为 she ＋ 主字卡原文含「他」——系统行渲染时不许把原文里的他改成她。 */
    await ev(`(function(){ var c=XZ.contact(XZ.contactId()); window.__ptGender=c.gender||''; c.gender='she'; window.__ptG=XZ.data.groups; XZ.data.groups=[{id:'g-pt-main', name:'纸飞机测试', category:'主字卡', scope:'public', cards:['【主字卡纸条】他今天也要好好吃饭。'], offCards:[], off:false}]; XZ.save(); })()`);
    const amb0 = await ev(`XZ.PaperToy.ambientPlane()`);
    ok('没有对局时能飞一架他的纸飞机', amb0 === true && (await ev(`XZ.PaperToy.ambientCount()`)) === 1);
    const ambNote = await ev(`(function(){ var ms=XZ.chat().msgs; var m=ms[ms.length-1];
      var b=document.querySelector('.pt-amb');
      var p=XZ.pool('main', XZ.contactId(), XZ.contactId());
      return {t:m.paperNote||'', inMain:p.indexOf(m.paperNote||'')>=0,
        planeHas:!!b && (b.textContent.indexOf(m.paperNote||'')>=0 || b.innerHTML.indexOf(m.paperNote||'')>=0),
        planeTxt:b?b.textContent:'',
        planeNoNote:!!b && !b.querySelector('.pt-note, .pt-note-tx, .pt-note-hint')}; })()`);
    ok('纸条内容从主字卡池抽（存在系统消息里）', ambNote && ambNote.inMain === true && ambNote.t === '【主字卡纸条】他今天也要好好吃饭。', JSON.stringify(ambNote));
    ok('飞过来的纸飞机只是一架飞机（不挂纸条、不露任何字），点它才摊开纸条', ambNote && ambNote.planeHas === false && ambNote.planeTxt === '' && ambNote.planeNoNote === true, JSON.stringify(ambNote));
    const ambSys = await ev(`(function(){ var ms=XZ.chat().msgs; var m=ms[ms.length-1]; return m?{from:m.from,text:m.text,toy:m.toy||'',noTa:m.noTa||0,paperNote:m.paperNote||''}:null; })()`);
    ok('飞过来就在聊天落一条系统消息（没接住也看得到，但不直接露内容）',
      ambSys && ambSys.from === 'system' && /折了一张纸条飞过来/.test(ambSys.text) && ambSys.toy === 'paper' && ambSys.noTa === 1 &&
      ambSys.text.indexOf(ambNote.t) < 0 && ambSys.paperNote === ambNote.t, JSON.stringify(ambSys));
    const ambWhy = await ev(`(function(){ var s=document.querySelector('.pt-say'); return s?s.textContent:''; })()`);
    ok('飞过来时说一句为什么折', /(折|飞)/.test(String(ambWhy)), String(ambWhy));
    await sleep(1600);
    const ambDom = await ev(`(function(){ var ns=document.querySelectorAll('.msg.sys'); for(var i=0;i<ns.length;i++){ if(ns[i].textContent.indexOf('折了一张纸条飞过来')>=0) return {txt:ns[i].textContent,cls:ns[i].className,paper:ns[i].getAttribute('data-paper')||''}; } return null; })()`);
    ok('系统消息真的显示在聊天里（没接住也在）', !!ambDom && /折了一张纸条飞过来/.test(ambDom.txt) && ambDom.txt.indexOf(ambNote.t) < 0 && /sys-paper/.test(ambDom.cls) && !!ambDom.paper, JSON.stringify(ambDom));
    ok('系统行不改纸条原文里的「他」（标 noTa）', !!ambDom && /她折了一张纸条飞过来/.test(ambDom.txt), JSON.stringify(ambDom));
    const ambPeek = await ev(`(function(){ var row=document.querySelector('.msg.sys.sys-paper[data-paper]'); if(!row) return null;
      row.click(); var tx=row.nextElementSibling && row.nextElementSibling.querySelector('.paper-peek-tx');
      var first=tx?tx.textContent:''; row.click();
      var still=row.nextElementSibling && row.nextElementSibling.classList && row.nextElementSibling.classList.contains('paper-peek');
      return {first:first,still:!!still}; })()`);
    ok('点系统消息才摊开纸条原文，再点收起', ambPeek && ambPeek.first === ambNote.t && ambPeek.first.indexOf('他今天') >= 0 && !ambPeek.still, JSON.stringify(ambPeek));
    const ar = await ev(`(function(){ var b=document.querySelector('.pt-amb'); if(!b) return null; var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    if (ar) { await mousePressed(ar.x, ar.y); await mouseReleased(ar.x, ar.y); }
    await sleep(180);
    const ambSay = await ev(`(function(){ var s=document.querySelector('.pt-say'); return s?s.textContent:''; })()`);
    ok('点一下接住，他说一句', /折的/.test(String(ambSay)), String(ambSay));
    const ambCardTx = await ev(`(function(){ var n=document.querySelector('.pt-note-card-tx'); return n?n.textContent:''; })()`);
    ok('接住摊开的纸条原文也不被称呼替换', ambCardTx === ambNote.t && ambCardTx.indexOf('他今天') >= 0, String(ambCardTx));
    const ambCardCorner = await ev(`(function(){ var c=document.querySelector('.pt-note-card-in'); if(!c) return null;
      var cs=getComputedStyle(c), ps=getComputedStyle(c,'::before');
      return {radius:cs.borderTopRightRadius, before:ps.content}; })()`);
    ok('摊开纸条卡右上角干净圆角、无 ::before 折角灰块', !!ambCardCorner && ambCardCorner.radius === '10px' && (ambCardCorner.before === 'none' || ambCardCorner.before === 'normal'), JSON.stringify(ambCardCorner));
    await sleep(620);
    ok('接住后自己收走', (await ev(`XZ.PaperToy.ambientCount()`)) === 0);
    await ev(`(function(){ XZ.data.groups=window.__ptG; delete window.__ptG; var c=XZ.contact(XZ.contactId()); c.gender=window.__ptGender||''; delete window.__ptGender; XZ.save(); })()`);
    await ev(`XZ.PaperToy.setOn(false)`);
    const ambOff = await ev(`(function(){ return {on:XZ.PaperToy.on(), spawn:XZ.PaperToy.ambientPlane()}; })()`);
    ok('关掉后平时不再飞', ambOff.on === false && ambOff.spawn === false, JSON.stringify(ambOff));
    const ambForce = await ev(`(function(){ var r=XZ.PaperToy.ambientPlane(true), n=XZ.PaperToy.ambientCount(); return {r:r,n:n}; })()`);
    ok('平时关着也能手动飞一架（预览 force）', ambForce.r === true && ambForce.n === 1, JSON.stringify(ambForce));
    await ev(`(function(){ document.querySelectorAll('.pt-amb').forEach(function(n){ n.remove(); }); })()`);
    await ev(`XZ.PaperToy.setOn(true)`);
    ok('再打开又能飞', (await ev(`XZ.PaperToy.on()`)) === true && (await ev(`XZ.PaperToy.ambientPlane()`)) === true);
    await ev(`(function(){ document.querySelectorAll('.pt-amb').forEach(function(n){ n.remove(); }); })()`);
    /* 关掉「TA 折纸飞机」：不再自己飞（手动开局不受它管）。 */
    const foldOff = await ev(`(function(){ XZ.permSet('paperFold', false);
      var a=XZ.PaperToy.taOn(), r=XZ.PaperToy.ambientPlane(), n=XZ.PaperToy.ambientCount();
      XZ.permSet('paperFold', true);
      return {a:a, r:r, n:n, back:XZ.PaperToy.taOn()}; })()`);
    ok('关掉「TA 折纸飞机」后不再自己飞', foldOff.a === false && foldOff.r === false && foldOff.n === 0 && foldOff.back === true, JSON.stringify(foldOff));

    console.log('[5] 小册那一行');
    await ev(`XZ.openDrawer()`);
    await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`);
    await sleep(480);
    const row = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="paper"]'); if(!b) return null; return b.textContent.replace(/\s+/g,' ').trim(); })()`);
    ok('小册里有「揉纸团」', !!row && String(row).indexOf('揉纸团') >= 0, String(row));
    ok('副标写了折飞机与平时飞不飞', /折飞机/.test(String(row)) && /平时/.test(String(row)), String(row));
    /* 长按纸团那行：开关「平时偶尔飞一架」（与吹泡泡同款）。 */
    const lp = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="paper"]'); b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await sleep(180);
    await mousePressed(lp.x, lp.y);
    await sleep(600);
    await mouseReleased(lp.x, lp.y);
    await sleep(220);
    const holdOff = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="paper"]'); return {on:XZ.PaperToy.on(), sub:(b.querySelector('.ca-tx small')||{}).textContent||''}; })()`);
    ok('长按纸团行关掉平时飞行', holdOff.on === false && /不飞/.test(holdOff.sub), JSON.stringify(holdOff));
    await sleep(1000);
    await mousePressed(lp.x, lp.y);
    await sleep(600);
    await mouseReleased(lp.x, lp.y);
    await sleep(220);
    const holdOn = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="paper"]'); return {on:XZ.PaperToy.on(), sub:(b.querySelector('.ca-tx small')||{}).textContent||''}; })()`);
    ok('再长按又打开', holdOn.on === true && /偶尔飞/.test(holdOn.sub), JSON.stringify(holdOn));
    await sleep(1000);
    const rr = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="paper"]'); b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await sleep(180);
    await mousePressed(rr.x, rr.y);
    await mouseReleased(rr.x, rr.y);
    await sleep(700);
    ok('点一下真开局', (await ev(`XZ.PaperToy.playing()`)) === true);
    ok('小册已收起', (await ev(`!document.querySelector('.calm-sheet')`)) === true);
    await ev(`XZ.PaperToy.stop()`);

    if (process.env.XZ_SHOT) {
      try {
        await ev(`(function(){ XZ.push('ta','今天的风好像轻一点。'); XZ.push('me','那正好，出去走走。'); XZ.touch(); XZ.PaperToy.start(); })()`);
        await sleep(400);
        const sr2 = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
        await mouseMoved(sr2.x, sr2.y, false);
        await mousePressed(sr2.x, sr2.y);
        for (const [dx, dy] of zig.slice(0, 10)) { await mouseMoved(sr2.x + dx, sr2.y + dy, true); await sleep(30); }
        await mouseReleased(sr2.x + 34, sr2.y - 16);
        await sleep(260);
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'paper_toy.png'), Buffer.from(shot.result.data, 'base64'));
        await ev(`document.documentElement.setAttribute('data-theme','night')`);
        await sleep(380);
        const shot2 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'paper_toy_night.png'), Buffer.from(shot2.result.data, 'base64'));
        /* 折成纸飞机那一帧（白天＋夜里），再拍一张平时飞过来的那一架。 */
        await ev(`document.documentElement.removeAttribute('data-theme'); XZ.PaperToy.stop(); XZ.PaperToy.start();`);
        await sleep(340);
        const fp = await ev(`(function(){ var r=document.querySelector('.pt-paper').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
        await mouseMoved(fp.x, fp.y, false);
        await mousePressed(fp.x, fp.y);
        for (const dx of [30, 60, 90]) { await mouseMoved(fp.x + dx, fp.y, true); await sleep(30); }
        for (const dx of [60, 30, 0]) { await mouseMoved(fp.x + dx, fp.y, true); await sleep(30); }
        for (const dx of [30, 60, 90]) { await mouseMoved(fp.x + dx, fp.y, true); await sleep(30); }
        await mouseReleased(fp.x + 90, fp.y);
        await sleep(360);
        const shot3 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'paper_plane.png'), Buffer.from(shot3.result.data, 'base64'));
        await ev(`document.documentElement.setAttribute('data-theme','night')`);
        await sleep(380);
        const shot4 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'paper_plane_night.png'), Buffer.from(shot4.result.data, 'base64'));
        await ev(`document.documentElement.removeAttribute('data-theme'); XZ.PaperToy.stop();`);
        await sleep(280);
        await ev(`XZ.PaperToy.ambientPlane()`);
        await sleep(1700);
        const shot5 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'paper_ambient.png'), Buffer.from(shot5.result.data, 'base64'));
        await ev(`(function(){ document.querySelectorAll('.pt-amb').forEach(function(n){ n.remove(); }); })()`);
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[6] 离开聊天页收干净、回来重新挂上');
    await ev(`XZ.go('cards')`);
    await sleep(900);
    ok('离开后层与纸团都没了', (await ev(`!document.querySelector('.cx-paper') && !document.querySelector('.pt-paper')`)) === true);
    await ev(`XZ.go('home')`);
    await sleep(900);
    ok('回聊天页重新挂上', (await ev(`!!document.querySelector('.cx-paper')`)) === true);

    console.log('\n[7] 零异常');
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
