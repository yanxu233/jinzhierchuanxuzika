/* ===========================================================
   _smoke_bubbles.cjs — 聊天页吹泡泡（随机飘 ＋ 20 秒小游戏）
   2026-12-05 新增。量六件事：
     ① 静态：bubbles.js 进了 index.html／壳清单／sw，聊天页 mount/cleanup 成对接线，
        抽屉里有 data-k="bubbles" 那一行，CSS 的三组关键帧与层高都在；
     ② 层：.cx-bubbles 是 .view.cx 的子节点，absolute、pointer-events:none；
     ③ 泡泡：spawn(3) 真的画三枚，外层跑 xz-bub-rise、内层跑 xz-bub-sway（两个 transform
        必须分节点）；真点一枚会收掉并出圈破残影；
     ④ 小游戏：start() 亮计分条、开始冒泡；真点一枚分数 +1；stop() 收干净；
     ⑤ 设置：setOn(false/true) 落 settings.bubToy.on；抽屉那行长按 520ms 翻转、
        跟来的 click 被吞掉（不顺手开局）；再点一下才开局；
     ⑥ 离开聊天页层随 cleanup 一起收走、回聊天页重新挂上；零控制台异常。
   用法：node tools/_smoke_bubbles.cjs（自起 8951；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8951;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bubbles-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const VW = Number(process.env.XZ_VW) || 430;   /* 窄屏巡查：XZ_VW=320 */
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
  ok('index.html 引入 bubbles.js', /js\/bubbles\.js\?v=\d+/.test(html));
  const mainHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  ok('源码 index.html 也引入了', /js\/bubbles\.js\?v=\d+/.test(mainHtml));
  const man = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'shell-manifest.json'), 'utf8'));
  ok('壳清单登记 bubbles.js', man.scripts.indexOf('js/bubbles.js') >= 0);
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  ok('sw.js SHELL 登记 bubbles.js', sw.indexOf("./js/bubbles.js") >= 0);
  const core = fs.readFileSync(path.join(__dirname, '..', 'js', 'core.js'), 'utf8');
  ok('core 出厂 bubToy.on=true', /bubToy:\s*\{\s*on:\s*true\s*\}/.test(core));
  /* TA 吹泡泡（2026-12-05）：开关＋概率＋系统消息。 */
  ok('core 出厂 taBubOn/taBubPct(15)，且进标量键', /taBubOn:\s*true/.test(core) && /taBubPct:\s*10/.test(core) && /'taBubOn',\s*'taBubPct'/.test(core));
  ok('core 权限行 bubTa 读 taBubOn', /id:\s*'bubTa'/.test(core) && /key:\s*'taBubOn'/.test(core));
  /* 2026-12-06：频率（隔多久飘一次）与「为什么吹」。 */
  ok('core 出厂 bubGapMin=60，且进标量键', /bubGapMin:\s*60/.test(core) && /'bubGapMin'/.test(core));
  ok('core 出厂 bubPct=100（出现概率），且进标量键', /bubPct:\s*100/.test(core) && /'bubPct'/.test(core));
  const bub = fs.readFileSync(path.join(__dirname, '..', 'js', 'bubbles.js'), 'utf8');
  ok('bubbles：taBlow／taMaybe／is-ta／系统消息', /function taBlow\(/.test(bub) && /function taMaybe\(/.test(bub) && /o\.ta \? ' is-ta'/.test(bub) && /XZ\.push\('system'/.test(bub) && /bubTa:\s*true/.test(bub));
  ok('bubbles：频率间隔＋原因＋吹气小团', /function gapMin\(/.test(bub) && /GAP_KEY/.test(bub) && /TA_WHY/.test(bub) && /function puff\(/.test(bub) && /refresh: refresh/.test(bub));
  ok('bubbles：冷却按联系人各记一格', /GAP_KEY \+ ':' \+ \(cid/.test(bub));
  /* 2026-12-07 用户：「还可以加文案 幸福到冒泡泡 之类的，随机触发」：
     原因池添了「心里正好」那一摞；每句都要带「吹」与「泡泡」，
     否则聊天里的系统消息读起来不像在吹泡泡。 */
  const whyBlock = (bub.match(/var TA_WHY = \[([\s\S]*?)\n  \];/) || ['', ''])[1];
  const whyLines = whyBlock.match(/l: '[^']*'/g) || [];
  ok('原因池里有「幸福到冒泡泡」这类好心情文案', /幸福到冒泡泡/.test(whyBlock));
  ok('原因池至少十句、每句都带「吹」与「泡泡」',
    whyLines.length >= 10 && whyLines.every(function (x) { return x.indexOf('吹') >= 0 && x.indexOf('泡泡') >= 0; }),
    String(whyLines.length));
  /* 2026-12-24 用户：「联系人吹泡泡触发，在聊天里放了泡泡。但是聊天里没有系统消息，
     关于泡泡的」——没换成 TA 吹那一串（自己飘）也要落一条泡泡系统消息（bubAmb）。 */
  const ambBlock = (bub.match(/var AMB_LINES = \[([\s\S]*?)\n  \];/) || ['', ''])[1];
  const ambLines = ambBlock.match(/'[^']*'/g) || [];
  ok('bubbles：自己飘那串也有系统消息（AMB_LINES 每句带泡泡）',
    ambLines.length >= 2 && ambLines.every(function (x) { return x.indexOf('泡泡') >= 0; }),
    String(ambLines.length));
  ok('bubbles：ambientBatch 落 bubAmb 消息并导出 ambient 口',
    /XZ\.push\('system',\s*pick\(AMB_LINES\),\s*\{\s*toy:\s*'bubbles',\s*bubAmb:\s*true\s*\}/.test(bub) &&
    /ambient:\s*ambientBatch/.test(bub));
  /* 2026-12-07：手动预览绕过「平时飘」开关，但仍认权限与群聊。 */
  ok('bubbles：taBlow 有 force 口（手动预览）', /function taBlow\(cid, force\)/.test(bub) && /!force && \(!on\(\) \|\| !hasCopy\(cid\)\)/.test(bub));
  const cx = fs.readFileSync(path.join(__dirname, '..', 'js', 'view-chuanxun.js'), 'utf8');
  ok('聊天页 mount 调 XZ.Bubbles.mount', /XZ\.Bubbles\s*&&\s*XZ\.Bubbles\.mount/.test(cx));
  ok('聊天页 cleanup 调 XZ.Bubbles.leave', /XZ\.Bubbles\s*&&\s*XZ\.Bubbles\.leave/.test(cx));
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  /* 2026-12-05：抽屉「其他功能」里的那两行撤掉，吹泡泡收进顶上的「一起解压」小册。 */
  ok('小册有吹泡泡一行', /toyRow\('bubbles'/.test(app) && /bubbleSub\(\)/.test(app));
  ok('小册点击接 XZ.Bubbles.start', /act === 'bubbles' \? XZ\.Bubbles : XZ\.PaperToy/.test(app) && /api\.start\(\)/.test(app));
  ok('长按吹泡泡行开关「平时飘」', /function bindToyHold/.test(app) && /bindToyHold\(bd\.querySelector\('\[data-toy="bubbles"\]'\)/.test(app));
  ok('app 回复设置：「TA 吹泡泡」行＋概率格接同一本账', /id:\s*'bubTa', name:\s*'TA 吹泡泡'/.test(app) && /stTaBubPct:\s*'taBubPct'/.test(app));
  ok('app：「隔多久飘一次」格与「现在试一串」', /id="stBubGapMin"/.test(app) && /stBubGapMin:\s*'bubGapMin'/.test(app) && /id="stBubTry"/.test(app));
  ok('app：「出现概率」格接 bubPct（换他吹仍是 taBubPct）', /id="stBubPct"/.test(app) && /stBubPct:\s*'bubPct'/.test(app) && /stTaBubPct:\s*'taBubPct'/.test(app));
  ok('app：拨这一行的开关就重排钟', /r\.id === 'bubTa'[\s\S]{0,80}Bubbles\.refresh/.test(app));
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'muse-views.css'), 'utf8');
  ok('CSS 层与会摆', /\.cx-bubbles\{[\s\S]{0,160}z-index:1/.test(css));
  ok('CSS 上升关键帧', /@keyframes xz-bub-rise/.test(css));
  ok('CSS TA 泡泡与小条', /\.cx-bub\.is-ta\{/.test(css) && /\.cx-bub-whisper\{/.test(css) && /@keyframes xz-bub-whisper/.test(css));
  ok('小条不叠：同侧已有小条时往上错一行（不再钉死 bottom:88）', /querySelectorAll\('\.cx-bub-whisper'[\s\S]{0,300}style\.bottom/.test(bub));
  ok('CSS 吹气小团', /\.cx-bub-puff\{/.test(css) && /@keyframes xz-bub-puff/.test(css));
  ok('CSS 摆动关键帧', /@keyframes xz-bub-sway/.test(css));
  ok('CSS 圈破关键帧', /@keyframes xz-bub-burst/.test(css));
  ok('bubbles：泡泡/小条/白气/残影走 WAAPI（减少动画下不被 CSS 全局闸冻没）', /typeof el\.animate === 'function'/.test(bub) && /typeof n\.animate === 'function'/.test(bub) && /typeof ring\.animate === 'function'/.test(bub) && /el\._wa/.test(bub));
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

    const tok = 'bb' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    /* 关掉开屏/公告/确认这类挡点击的层（与其它量具同一口径） */
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(300);
    /* 公告/引导点完可能顺带开了版本或说明弹层：先统一收干净再量聊天页
       （.sheet-bd 盖在聊天上时 elementFromPoint 命中的是它，真点打不到泡泡）。 */
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); })()`);
    await sleep(300);

    console.log('\n[1] 层与泡泡的形体');
    const layerInfo = await ev(`(function(){
      var cx=document.querySelector('.view.cx'), l=document.querySelector('.cx-bubbles');
      if(!l) return {none:true};
      var cs=getComputedStyle(l);
      return { childOfCx: l.parentNode===cx, pos: cs.position, pe: cs.pointerEvents, z: cs.zIndex,
        inset: [cs.top,cs.right,cs.bottom,cs.left].join(',') };
    })()`);
    ok('.cx-bubbles 挂上了', !layerInfo.none, JSON.stringify(layerInfo));
    ok('是 .view.cx 的子节点', !!layerInfo.childOfCx);
    ok('absolute 铺满四边', layerInfo.pos === 'absolute' && layerInfo.inset === '0px,0px,0px,0px', layerInfo.inset);
    ok('层本身不吃点击', layerInfo.pe === 'none');
    ok('层压在消息上、底栏下（z=1）', layerInfo.z === '1', layerInfo.z);

    await ev(`XZ.Bubbles.spawn(3)`);
    await sleep(260);
    const bubbleInfo = await ev(`(function(){
      var a=[].slice.call(document.querySelectorAll('.cx-bubble, .cx-bub'));
      if(!a.length) return {n:0};
      var b=a[0], i=b.querySelector('.cx-bub-in'), cs=getComputedStyle(b), ci=i?getComputedStyle(i):null;
      var an=b.getAnimations?b.getAnimations():[], ian=i&&i.getAnimations?i.getAnimations():[];
      return { n:a.length, radius:cs.borderRadius, anim:cs.animationName, dur:cs.animationDuration,
        wa:an.length, waState:an[0]?an[0].playState:'', waInner:ian.length, waInnerState:ian[0]?ian[0].playState:'',
        opv:parseFloat(cs.opacity)||0,
        pe:cs.pointerEvents, innerAnim: ci?ci.animationName:'', w:b.offsetWidth, h:b.offsetHeight,
        left:b.style.left, rise:b.style.getPropertyValue('--rise') };
    })()`);
    ok('spawn(3) 画了三枚', bubbleInfo.n === 3, String(bubbleInfo.n));
    ok('泡泡是圆的、可点', bubbleInfo.radius === '50%' && bubbleInfo.pe === 'auto', JSON.stringify(bubbleInfo));
    ok('外层在上升（WAAPI 上升，CSS 动画让位）', bubbleInfo.wa >= 1 && bubbleInfo.waState === 'running' && bubbleInfo.anim === 'none' && bubbleInfo.opv > 0, JSON.stringify({ wa: bubbleInfo.wa, state: bubbleInfo.waState, anim: bubbleInfo.anim, opv: bubbleInfo.opv }));
    ok('内层在左右摆（WAAPI 摆动）', bubbleInfo.waInner >= 1 && bubbleInfo.waInnerState === 'running' && bubbleInfo.innerAnim === 'none', JSON.stringify({ waInner: bubbleInfo.waInner, state: bubbleInfo.waInnerState, innerAnim: bubbleInfo.innerAnim }));
    ok('--rise 是按层高算的 px', /^\d+(\.\d+)?px$/.test(String(bubbleInfo.rise)), String(bubbleInfo.rise));

    /* 真点一枚：由 CDP 发鼠标事件（不是 el.click()，走的才是真实 pointerdown）。
       泡泡才刚生成、还在底栏后面，先等它升进可视区再点。 */
    await sleep(2200);
    const rect0 = await ev(`(function(){ var a=[].slice.call(document.querySelectorAll('.cx-bub')); for(var i=0;i<a.length;i++){ var r=a[i].getBoundingClientRect(); if(r.top>200&&r.top<740){ var x=r.left+r.width/2,y=r.top+r.height/2; var t=document.elementFromPoint(x,y); return {x:x,y:y,w:r.width,top:t?(t.className||t.tagName):'none'}; } } return null; })()`);
    if (rect0) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect0.x, y: rect0.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect0.x, y: rect0.y, button: 'left', clickCount: 1 });
      await sleep(280);
      const after = await ev(`({bubs:document.querySelectorAll('.cx-bub').length, ring:document.querySelectorAll('.cx-bub-burst').length})`);
      ok('真点一枚会收掉', after.bubs === 2, JSON.stringify(after) + ' 命中=' + JSON.stringify(rect0));
      ok('原地有圈破残影', after.ring >= 1, String(after.ring));
    } else ok('量到一枚泡泡的坐标', false);
    await ev(`XZ.Bubbles.stop()`);
    await sleep(80);
    ok('stop() 清掉剩下的泡泡', (await ev(`document.querySelectorAll('.cx-bub').length`)) === 0);

    console.log('\n[2] 小游戏一局');
    await ev(`XZ.Bubbles.start()`);
    await sleep(300);
    const hud0 = await ev(`(function(){ var h=document.querySelector('.cx-bub-hud'); if(!h) return {none:true}; return {hidden:h.hidden, n:(h.querySelector('.cx-bub-hud-v')||{}).textContent, t:(h.querySelector('.cx-bub-hud-t')||{}).textContent, game:XZ.Bubbles.playing()}; })()`);
    ok('开局亮计分条', !hud0.none && hud0.hidden === false, JSON.stringify(hud0));
    ok('分数从 0 起、计时在走', hud0.n === '0' && /^\d+\.\ds$/.test(String(hud0.t)) && hud0.game === true, JSON.stringify(hud0));
    await sleep(1300);
    ok('局中会自己冒泡', (await ev(`document.querySelectorAll('.cx-bub').length`)) >= 1);
    const rect1 = await ev(`(function(){ var a=[].slice.call(document.querySelectorAll('.cx-bub')); for(var i=0;i<a.length;i++){ var r=a[i].getBoundingClientRect(); if(r.top>140&&r.top<700){ var x=r.left+r.width/2,y=r.top+r.height/2; var t=document.elementFromPoint(x,y); return {x:x,y:y,top:t?(t.className||t.tagName):'none'}; } } return null; })()`);
    if (rect1) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect1.x, y: rect1.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect1.x, y: rect1.y, button: 'left', clickCount: 1 });
      await sleep(150);
      const sc = await ev(`({score:XZ.Bubbles.score(), hud:(document.querySelector('.cx-bub-hud-v')||{}).textContent})`);
      ok('戳破一个记一分', sc.score >= 1, JSON.stringify(sc));
      ok('计分条跟着改', sc.hud === String(sc.score), String(sc.hud));
    } else ok('局中量到一枚可点的泡泡', false);
    await ev(`XZ.Bubbles.start()`);   /* 重开：旧局清掉、分数归零 */
    await sleep(200);
    ok('再来一局分数归零', (await ev(`XZ.Bubbles.score()`)) === 0);
    await ev(`XZ.Bubbles.stop()`);
    await sleep(100);
    ok('收工后计分条收起、泡泡清空', (await ev(`(function(){ var h=document.querySelector('.cx-bub-hud'); return h.hidden && document.querySelectorAll('.cx-bub').length===0; })()`)) === true);

    console.log('\n[2b] 一局真的走完：结算卡与最好成绩');
    await ev(`(function(){ try{ localStorage.removeItem('xz-bub-best'); }catch(e){} XZ.Bubbles.start(); })()`);
    /* 先真戳一个（局中得分不为 0，最好成绩才有的写），再等这一局自然到点。
       20 秒一局只能真等，别改 GAME_MS 去骗它。 */
    await sleep(1600);
    for (let i = 0; i < 8 && (await ev(`XZ.Bubbles.score()`)) === 0; i++) {
      const r = await ev(`(function(){ var a=[].slice.call(document.querySelectorAll('.cx-bub')); for(var i=0;i<a.length;i++){ var r=a[i].getBoundingClientRect(); if(r.top>180&&r.top<700){ return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null; })()`);
      if (!r) { await sleep(420); continue; }
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await sleep(240);
    }
    const midScore = await ev(`XZ.Bubbles.score()`);
    ok('局中真戳到了至少一个', midScore >= 1, String(midScore));
    /* 2026-12-16 起一局 1 分钟：按计分条剩余时间等它自然到点。 */
    const leftA = await ev(`(function(){ var h=document.querySelector('.cx-bub-hud-t'); return h ? parseFloat(h.textContent) || 0 : 0; })()`);
    await sleep(Math.max(0, leftA * 1000) + 900);
    const endInfo = await ev(`(function(){
      var e=document.querySelector('.cx-bub-end');
      if(!e) return {none:true};
      return { vis:e.hidden===false, score:(e.querySelector('.cx-bub-end-n')||{}).textContent,
        best:(e.querySelector('.cx-bub-end-best')||{}).textContent,
        playing:XZ.Bubbles.playing(), stored:localStorage.getItem('xz-bub-best') };
    })()`);
    ok('到点自动收局、亮结算卡', !endInfo.none && endInfo.vis === true && endInfo.playing === false, JSON.stringify(endInfo));
    ok('结算报最好成绩', /最好 \d+ 个/.test(String(endInfo.best)), String(endInfo.best));
    ok('最好成绩落本机且与本局对齐', Number(endInfo.stored) >= 1 && String(endInfo.stored) === String(endInfo.score), endInfo.stored + '/' + endInfo.score);
    /* 结算进聊天（2026-12-05 用户：「功能互动了之后，聊天里并没有结算信息」）：
       一局真打完要在消息里留一条系统行，不能只活在会消失的结算卡里。 */
    const settle = await ev(`(function(){ var ms=XZ.chat().msgs; var m=ms[ms.length-1]; return m?{from:m.from,text:m.text,toy:m.toy||''}:null; })()`);
    ok('结算落进聊天（系统行）', !!settle && settle.from === 'system' && /戳破了 \d+ 个泡泡/.test(String(settle.text)), JSON.stringify(settle));
    if (process.env.XZ_SHOT) {
      try {
        const dir0 = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir0, { recursive: true });
        const se = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir0, 'bubbles_end.png'), Buffer.from(se.result.data, 'base64'));
      } catch (e) { console.log('  结算卡截图失败：' + e.message); }
    }
    /* 结算卡上的【收工】（2026-12-07 用户报 iOS 桌面捷径「点收工没反应」）：
       endGame(false) 这一路原先不收结算卡——自然打完后再点收工，卡片永远关不掉。
       真点 data-bub="done"，卡片必须收走、局也清干净。 */
    const doneR = await ev(`(function(){ var b=document.querySelector('.cx-bub-done'); if(!b||b.closest('.cx-bub-end').hidden) return null; var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    if (doneR) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: doneR.x, y: doneR.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: doneR.x, y: doneR.y, button: 'left', clickCount: 1 });
      await sleep(300);
      ok('结算卡点【收工】真收走', (await ev(`(function(){ var e=document.querySelector('.cx-bub-end'); return e.hidden===true && XZ.Bubbles.playing()===false && document.querySelector('.cx-bub-hud').hidden; })()`)) === true);
    } else ok('结算卡上量到【收工】按钮', false);
    /* 再来一局：重新开一局、等自然到点，结算卡回来后再点【再来一局】。 */
    await ev(`XZ.Bubbles.start()`);
    await sleep(1600);
    for (let i = 0; i < 6 && (await ev(`XZ.Bubbles.score()`)) === 0; i++) {
      const r = await ev(`(function(){ var a=[].slice.call(document.querySelectorAll('.cx-bub')); for(var i=0;i<a.length;i++){ var r=a[i].getBoundingClientRect(); if(r.top>180&&r.top<700){ return {x:r.left+r.width/2,y:r.top+r.height/2}; } } return null; })()`);
      if (!r) { await sleep(420); continue; }
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await sleep(240);
    }
    const leftB = await ev(`(function(){ var h=document.querySelector('.cx-bub-hud-t'); return h ? parseFloat(h.textContent) || 0 : 0; })()`);
    await sleep(Math.max(0, leftB * 1000) + 900);
    const againR = await ev(`(function(){ var b=document.querySelector('.cx-bub-again'); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: againR.x, y: againR.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: againR.x, y: againR.y, button: 'left', clickCount: 1 });
    await sleep(300);
    ok('「再来一局」真开新局', (await ev(`XZ.Bubbles.playing()`)) === true);
    ok('结算卡收走', (await ev(`document.querySelector('.cx-bub-end').hidden`)) === true);
    await ev(`XZ.Bubbles.stop()`);

    console.log('\n[3] 平时飘的开关');
    await ev(`XZ.Bubbles.setOn(false)`);
    ok('关掉落到 settings.bubToy.on', (await ev(`XZ.data.settings.bubToy.on`)) === false);
    ok('on() 跟着报 false', (await ev(`XZ.Bubbles.on()`)) === false);
    await ev(`XZ.Bubbles.setOn(true)`);
    ok('再打开', (await ev(`XZ.Bubbles.on()`)) === true);

    console.log('\n[3b] 设置面板：TA 吹泡泡的开关与概率');
    await ev(`XZ.openTaPanel && XZ.openTaPanel()`); await sleep(500);
    const tb0 = await ev(`(function(){
      var b=document.querySelector('#pcGroups button[data-tg="2"]'); if(b) b.click();
      var row=document.querySelector('.ta-row[data-ta="bubTa"]');
      var sw=row&&row.querySelector('input.ta-sw');
      var p=document.querySelector('#stTaBubPct');
      var q=document.querySelector('#stBubPct');
      var out={row:!!row, name:row?row.querySelector('.ta-k b').textContent:'', sw:!!sw, swOn:sw?sw.checked:null, pct:p&&p.value, show:q&&q.value};
      if(p){ p.value='45'; p.dispatchEvent(new Event('change',{bubbles:true})); }
      var p2=document.querySelector('#stTaBubPct');
      out.after={pct:p2&&p2.value, stored:XZ.settingsOf(XZ.contactId()).taBubPct, api:XZ.Bubbles.taPct(XZ.contactId())};
      if(q){ q.value='35'; q.dispatchEvent(new Event('change',{bubbles:true})); }
      var q2=document.querySelector('#stBubPct');
      out.showAfter={v:q2&&q2.value, stored:XZ.settingsOf(XZ.contactId()).bubPct, api:XZ.Bubbles.showPct(XZ.contactId())};
      if(q2){ q2.value='100'; q2.dispatchEvent(new Event('change',{bubbles:true})); }
      return out;
    })()`);
    ok('「TA 主动做的事」里有「TA 吹泡泡」一行，行尾一枚开关', tb0.row && /^(TA|他|她) 吹泡泡$/.test(tb0.name) && tb0.sw === true && tb0.swOn === true, tb0);
    ok('出厂概率 10%', tb0.pct === '10', String(tb0.pct));
    ok('改概率真落账（按人存、API 同读）', tb0.after && tb0.after.stored === 45 && tb0.after.api === 45 && tb0.after.pct === '45', tb0.after);
    ok('出现概率格出厂 100%，改 35 真落账', tb0.show === '100' && tb0.showAfter && tb0.showAfter.v === '35' && tb0.showAfter.stored === 35 && tb0.showAfter.api === 35, JSON.stringify(tb0));
    const tb1 = await ev(`(function(){
      var row=document.querySelector('.ta-row[data-ta="bubTa"]');
      var k=row.querySelector('.ta-k'); k.click();
      var body=row.querySelector('.ta-body');
      var sw=row.querySelector('input.ta-sw'); sw.checked=false; sw.dispatchEvent(new Event('change',{bubbles:true}));
      var off=XZ.permOn('bubTa');
      var sw2=document.querySelector('.ta-row[data-ta="bubTa"] input.ta-sw'); if(sw2){ sw2.checked=true; sw2.dispatchEvent(new Event('change',{bubbles:true})); }
      return {open:!body.hidden, txt:body.textContent, off:off, back:XZ.permOn('bubTa')};
    })()`);
    ok('点行名摊得开，参数区讲清了怎么触发', tb1.open === true && /出现概率/.test(tb1.txt) && /系统消息/.test(tb1.txt), tb1);
    ok('行尾开关就是权限（关＝permOn false）', tb1.off === false && tb1.back === true, tb1);
    /* 2026-12-06：隔多久飘一次（分钟）——2026-12-16 出厂 60，改 45 落账，改 0＝从不。 */
    const tbGap = await ev(`(function(){
      var p=document.querySelector('#stBubGapMin');
      var before=p&&p.value;
      if(p){ p.value='45'; p.dispatchEvent(new Event('change',{bubbles:true})); }
      var p2=document.querySelector('#stBubGapMin');
      var a30=XZ.Bubbles.gapMin();
      var out={before:before, after:p2&&p2.value, stored:XZ.settingsOf(XZ.contactId()).bubGapMin, api:a30};
      if(p2){ p2.value='0'; p2.dispatchEvent(new Event('change',{bubbles:true})); }
      out.zero=XZ.Bubbles.gapMin();
      if(p2){ p2.value='60'; p2.dispatchEvent(new Event('change',{bubbles:true})); }
      out.back=XZ.Bubbles.gapMin();
      return out;
    })()`);
    ok('频率格出厂 60 分，改 45 真落账；0＝从不，能改回', tbGap.before === '60' && tbGap.after === '45' && tbGap.stored === 45 && tbGap.api === 45 && tbGap.zero === 0 && tbGap.back === 60, JSON.stringify(tbGap));
    await ev(`XZ.closeSheet && XZ.closeSheet()`); await sleep(300);
    await ev(`(function(){ var cid=XZ.contactId(); XZ.behaviorOf(cid).taBubPct=30; XZ.save(); })()`);

    console.log('\n[3c] TA 真吹一串：泡泡＋聊天系统消息');
    const tb2 = await ev(`(function(){
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var r=XZ.Bubbles.taBlow(cid);
      var ms=XZ.chat(cid).msgs; var last=ms[ms.length-1];
      return {r:r, add:ms.length-n0, from:last&&last.from, text:last&&last.text, tag:!!(last&&last.bubTa),
        why:/(吹|泡泡)/.test(String(last&&last.text)) && String(last&&last.text).length > 12,
        puff:!!document.querySelector('.cx-bub-puff'),
        whisper:!!document.querySelector('.cx-bub-whisper')};
    })()`);
    ok('taBlow 真吹：聊天里落一条 TA 的系统消息', tb2.r === true && tb2.add === 1 && tb2.from === 'system' && tb2.tag === true && /吹/.test(String(tb2.text)), JSON.stringify(tb2));
    ok('系统消息里说了为什么吹（原因）', tb2.why === true);
    ok('吹气的那一小团也跟着出来', tb2.puff === true);
    ok('左下角有「吹的」小条', tb2.whisper === true, tb2);
    await sleep(380);
    const tb3 = await ev(`({n:document.querySelectorAll('.cx-bub.is-ta').length, all:document.querySelectorAll('.cx-bub').length})`);
    ok('冒上来的泡泡带 is-ta（从 TA 那侧）', tb3.n >= 1, JSON.stringify(tb3));
    const tb4 = await ev(`(function(){
      XZ.permSet('bubTa', false);
      var cid=XZ.contactId(); var n0=XZ.chat(cid).msgs.length;
      var r=XZ.Bubbles.taBlow(cid);
      var out={r:r, add:XZ.chat(cid).msgs.length-n0}; XZ.permSet('bubTa', true);
      return out;
    })()`);
    ok('关掉开关后不再吹、也不落消息', tb4.r === false && tb4.add === 0, tb4);
    /* 概率闸：自动那一路（taMaybe）在 webdriver 里本来不掷，量的时候临时按成 false。 */
    const tb5 = await ev(`(function(){
      var cid=XZ.contactId();
      function roll(pct){
        XZ.behaviorOf(cid).taBubPct = pct; XZ.save();
        var keep = Math.random; Math.random = function(){ return .5; };
        try { Object.defineProperty(navigator,'webdriver',{configurable:true,value:false}); } catch(e){}
        var r; try { r = XZ.Bubbles.taMaybe(cid); } finally {
          Math.random = keep; try { delete navigator.webdriver; } catch(e) {}
        }
        return r;
      }
      var m0 = XZ.chat(cid).msgs.length;
      var r0 = roll(0);
      var r1 = roll(100);
      var add1 = XZ.chat(cid).msgs.length - m0;
      XZ.behaviorOf(cid).taBubPct = 30; XZ.save();
      return {r0:r0, r1:r1, add1:add1, pct:XZ.Bubbles.taPct(cid)};
    })()`);
    ok('概率 0 不换他吹，100 真吹（自动那一路）', tb5.r0 === false && tb5.r1 === true && tb5.add1 === 1 && tb5.pct === 30, tb5);

    console.log('[3d] 没换成 TA 吹的那一串：聊天里也落一条泡泡系统消息');
    const tb6 = await ev(`(function(){
      var cid=XZ.contactId();
      function once(pct, perm){
        XZ.permSet('bubTa', perm !== false);
        XZ.behaviorOf(cid).taBubPct = pct; XZ.behaviorOf(cid).bubGapMin = 60; XZ.save();
        var n0 = XZ.chat(cid).msgs.length;
        var keep = Math.random; Math.random = function(){ return .99; };
        try { Object.defineProperty(navigator,'webdriver',{configurable:true,value:false}); } catch(e){}
        try { XZ.Bubbles.ambient(); } finally {
          Math.random = keep; try { delete navigator.webdriver; } catch(e) {}
        }
        var ms = XZ.chat(cid).msgs; var last = ms[ms.length-1];
        return {add: ms.length - n0, from: last&&last.from, text: last&&last.text, amb: !!(last&&last.bubAmb), toy: last&&last.toy};
      }
      var a = once(50, true);
      var z = once(0, true);
      var off = once(50, false);
      XZ.behaviorOf(cid).taBubPct = 30; XZ.permSet('bubTa', true); XZ.save();
      return {a:a, z:z, off:off};
    })()`);
    ok('没掷中换他吹：泡泡照样飘，也落一条关于泡泡的系统消息', tb6.a.add === 1 && tb6.a.from === 'system' && tb6.a.toy === 'bubbles' && tb6.a.amb === true && /泡泡/.test(String(tb6.a.text)), JSON.stringify(tb6.a));
    ok('换他吹填 0（只想自己飘）也落泡泡说明', tb6.z.add === 1 && tb6.z.amb === true, JSON.stringify(tb6.z));
    ok('TA 吹泡泡关着（平时自己飘）也落泡泡说明', tb6.off.add === 1 && tb6.off.amb === true, JSON.stringify(tb6.off));
    await sleep(360);
    const tb6dom = await ev(`(function(){ var a=[].slice.call(document.querySelectorAll('#chatList .msg.sys')).map(function(x){return x.textContent}); return {has:a.some(function(t){return /泡泡/.test(t)}), n:document.querySelectorAll('.cx-bub').length}; })()`);
    ok('聊天 DOM 能看到这条泡泡系统消息', tb6dom.has === true, JSON.stringify(tb6dom));

    console.log('[4] 小册那一行：长按开关、点按开局');
    await ev(`XZ.openDrawer()`);
    await sleep(320);
    await ev(`document.querySelector('.drawer .dw-relax').click()`);
    await sleep(480);
    const row = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="bubbles"]'); if(!b) return null; return {tx:b.textContent.replace(/\s+/g,' ').trim(), title:b.title}; })()`);
    ok('小册里有「吹泡泡」', !!row && row.tx.indexOf('吹泡泡') >= 0, JSON.stringify(row));
    ok('行上写了长按用法', !!row && row.title.indexOf('长按') >= 0, row && row.title);
    /* 长按 650ms：520ms 计时到点翻转，松手后跟来的 click 要被吞（不能开局） */
    const rr = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="bubbles"]'); b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rr.x, y: rr.y, button: 'left', clickCount: 1 });
    await sleep(700);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rr.x, y: rr.y, button: 'left', clickCount: 1 });
    await sleep(240);
    ok('长按关掉了「平时飘」', (await ev(`XZ.Bubbles.on()`)) === false);
    ok('长按后那一下 click 没顺手开局', (await ev(`XZ.Bubbles.playing()`)) === false);
    const subOff = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="bubbles"]'); return b?b.querySelector('.ca-tx small').textContent:''; })()`);
    ok('副标当场改成「不飘」', String(subOff).indexOf('不飘') >= 0, String(subOff));
    /* 再点一下：收小册并开局 */
    const rr2 = await ev(`(function(){ var b=document.querySelector('.calm-sheet [data-toy="bubbles"]'); b.scrollIntoView({block:'center'}); var r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rr2.x, y: rr2.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rr2.x, y: rr2.y, button: 'left', clickCount: 1 });
    await sleep(650);
    ok('点一下真开局', (await ev(`XZ.Bubbles.playing()`)) === true);
    ok('小册已收起', (await ev(`!document.querySelector('.calm-sheet')`)) === true);
    await ev(`XZ.Bubbles.stop()`);
    await ev(`XZ.Bubbles.setOn(true)`);

    console.log('\n[5] 离开聊天页收干净、回来重新挂上');
    await ev(`XZ.go('cards')`);
    await sleep(900);
    ok('离开后层与泡泡都没了', (await ev(`!document.querySelector('.cx-bubbles') && !document.querySelector('.cx-bub')`)) === true);
    await ev(`XZ.go('home')`);
    await sleep(900);
    ok('回聊天页重新挂上', (await ev(`!!document.querySelector('.cx-bubbles')`)) === true);
    ok('回来也记得开关与最好成绩读口', (await ev(`typeof XZ.Bubbles.best() === 'number'`)) === true);

    if (process.env.XZ_SHOT) {
      try {
        await ev(`(function(){
          var cid=XZ.contactId();
          XZ.push('ta','今天的风好像轻一点。'); XZ.push('me','那正好，出去走走。');
          XZ.push('ta','你那边下雪了吗？'); XZ.touch();
        })()`);
        await sleep(600);
        await ev(`XZ.Bubbles.start()`);
        await sleep(2200);
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'bubbles_game.png'), Buffer.from(shot.result.data, 'base64'));
        await ev(`document.documentElement.setAttribute('data-theme','night')`);
        await sleep(420);
        const shot2 = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'bubbles_game_night.png'), Buffer.from(shot2.result.data, 'base64'));
        fs.writeFileSync(path.join(dir, 'bubbles_game.json'), JSON.stringify({
          viewport: VW + 'x900', at: new Date().toISOString(), note: 'day + night，局中有消息'
        }, null, 2));
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[5b] 减少动态下泡泡/爱心仍看得见（红米 K70 APK 修复）');
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(320);
    await ev(`(function(){ XZ.Bubbles.spawn(2, { x: 30 }); if (XZ.Sparks && XZ.Sparks.hearts) XZ.Sparks.hearts(XZ.contactId(), true); })()`);
    await sleep(320);
    const rmB = await ev(`(function(){
      var b = document.querySelector('.cx-bub'), h = document.querySelector('.cx-sparks .cx-ht');
      var out = { rm: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) };
      if (b) {
        var cs = getComputedStyle(b), rr = b.getBoundingClientRect();
        out.bub = { op: parseFloat(cs.opacity) || 0, wa: b.getAnimations ? b.getAnimations().length : 0,
          state: b.getAnimations && b.getAnimations()[0] ? b.getAnimations()[0].playState : '',
          anim: cs.animationName, tr: cs.transform, top: rr.top, h: rr.height };
      }
      if (h) {
        var hs = getComputedStyle(h), hr = h.getBoundingClientRect();
        out.heart = { op: parseFloat(hs.opacity) || 0, wa: h.getAnimations ? h.getAnimations().length : 0,
          state: h.getAnimations && h.getAnimations()[0] ? h.getAnimations()[0].playState : '',
          anim: hs.animationName, cls: h.className, h: hr.height };
      }
      return out;
    })()`);
    await sleep(400);
    const rmB2 = await ev(`(function(){
      var b = document.querySelector('.cx-bub'), h = document.querySelector('.cx-sparks .cx-ht');
      return { bubAlive: document.querySelectorAll('.cx-bub').length, heartAlive: document.querySelectorAll('.cx-sparks .cx-ht').length,
        bubTr: b ? getComputedStyle(b).transform : '', heartOp: h ? parseFloat(getComputedStyle(h).opacity) || 0 : 0 };
    })()`);
    ok('减少动态时系统媒体真的命中（模拟红米关闭动画）', rmB.rm === true, JSON.stringify(rmB.rm));
    ok('泡泡在减少动态下仍升起可见（WAAPI，不被 CSS 全局闸冻没）', !!rmB.bub && rmB.bub.op > 0 && rmB.bub.wa >= 1 && rmB.bub.state === 'running' && rmB.bub.anim === 'none' && rmB.bub.h > 0, JSON.stringify(rmB.bub));
    ok('减少动态下泡泡没有被瞬间收走、还在往上飘', rmB2.bubAlive >= 1 && rmB2.bubTr !== '' && rmB2.bubTr !== 'none' && rmB2.bubTr !== (rmB.bub && rmB.bub.tr), JSON.stringify({ alive: rmB2.bubAlive, tr: rmB2.bubTr, before: rmB.bub && rmB.bub.tr }));
    ok('爱心在减少动态下仍可见（原地淡 · WAAPI）', !!rmB.heart && rmB.heart.op > 0 && rmB.heart.wa >= 1 && rmB.heart.state === 'running' && /is-rm/.test(rmB.heart.cls) && rmB.heart.anim === 'none', JSON.stringify(rmB.heart));
    ok('减少动态下爱心也没有被瞬间收走', rmB2.heartAlive >= 1 && rmB2.heartOp > 0, JSON.stringify({ alive: rmB2.heartAlive, op: rmB2.heartOp }));
    await send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });

    console.log('\n[6] 零异常');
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
