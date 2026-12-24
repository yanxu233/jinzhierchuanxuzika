/* ===========================================================
   _smoke_snow_step.cjs — 你自己踩在雪地上的脚印（2026-12-07）
   用户：「我踩雪，聊天屏幕上并没有任何变化啊」＋「没有踩雪的痕迹和动画」。
   病根：点空白雪地只给 v134 那圈 1px 的 atmo-field（.7s／.55），白纸上几乎看不见，
        抬手就没了，也不留痕。
   本支量这些（带反向对照）：
     A. 源码：winter.js 的 stepMark／只给 field 那一路／24 枚上限；
        CSS 的 v141 段（.atmo-print 两只脚、.atmo-kick、夜间一档、减少动画只收雪末）。
     B. 下雪：挑一个「不在雪花 26px 内」的空白点真点一下 →
        出现 .atmo-print（两只 <i>）、.atmo-kick、atmo-field 涟漪；
        260ms 时印子 opacity > .2；1.4s 后还在（痕迹留得住）；7s 后收干净。
     C. 连踩两下：两枚印子的 --rot 一正一负（左右脚交替）。
     D. 雪光（glow）：整幅都能踩，照样留印（这是 0.3.564 补的那一条的延续）。
     E. 反向对照：晴天（clear）点空白只有那团光（atmo-sun），不留印。
     F. 上限：连点 30 下，DOM 里印子 ≤ 24 枚（不无界涨）。
     G. 夜里：印子换成更亮的一档（夜间那条 CSS 真在生效）。
     H. 控制台零异常。
   用法：node tools/_smoke_snow_step.cjs [XZ_SERVE=dist]
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-snowstep-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
}
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

console.log('=== A. 源码判据 ===');
{
  const winter = read('js/winter.js'), wcss = read('css/winter.css');
  ok('winter.js：stepMark 在，且只从 kind=field（踩在雪地上）那一路调',
    /function stepMark\(x, y\)/.test(winter) &&
    /kind === 'field'[\s\S]{0,700}?stepMark\(x, y\);/.test(winter));
  ok('winter.js：一步两只鞋印（两个 <i>）＋扬起一团雪末',
    /e\.innerHTML = '<i><\/i><i><\/i>';/.test(winter) && /mk\('atmo-kick', 760\)/.test(winter));
  ok('winter.js：印子只留最近 24 枚（printNodes.length > 24 就摘最旧）',
    /printNodes\.length > 24/.test(winter) && /printNodes\.shift\(\)/.test(winter));
  ok('winter.js：坐标按 .atmo 的 rect 现算（--px/--py），不拿 innerWidth',
    /stepMark[\s\S]{0,400}?atmo\.getBoundingClientRect\(\)/.test(winter) &&
    !/stepMark[\s\S]{0,400}?innerWidth/.test(winter));
  ok('CSS：v141 段（.atmo-print 两只脚 / .atmo-kick / 夜间 / 减少动画）',
    /v141 · 你自己踩在雪地上的脚印/.test(wcss) &&
    /\.atmo \.atmo-print i\{/.test(wcss) &&
    /\.atmo \.atmo-print i:first-child/.test(wcss) && /\.atmo \.atmo-print i:last-child/.test(wcss) &&
    /@keyframes atmo-print/.test(wcss) && /\.atmo \.atmo-kick\{/.test(wcss) &&
    /html\[data-theme="night"\] \.atmo \.atmo-print i\{/.test(wcss) &&
    /@media \(prefers-reduced-motion:reduce\)\{[\s\S]{0,200}?\.atmo \.atmo-kick\{display:none\}/.test(wcss));
  ok('CSS：印子的颜色不借 --snow（雪花可以挑纯白，白印子白纸上等于没有）',
    !/\.atmo \.atmo-print i\{[^}]*var\(--snow\)/.test(wcss) && /\.atmo \.atmo-print i\{[^}]*background:rgba\(/.test(wcss));
  ok('CSS：atmo-field 那圈加粗到 1.5px、浓到 .72（白纸上也看得见）',
    /\.atmo \.atmo-field\{[\s\S]{0,220}?border:1\.5px solid var\(--snow\)/.test(wcss));
}

(async () => {
  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, d) => {
      if (e) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d);
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const URL = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', URL], { stdio: 'ignore' });
  let ws, errs = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!dp) await sleep(150); }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }); }).on('error', rej));
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)); } catch (e) {} if (!page) await sleep(250); }
    if (!page) throw new Error('no target page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = ev => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errs.push((d.exception && d.exception.description) || d.text || 'exception');
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res, rej) => { const i = ++id; waits.set(i, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result)); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
    await send('Runtime.enable'); await send('Page.enable');
    for (let i = 0; i < 120; i++) { if (await ev('!!(window.XZ && XZ.data && XZ.weather && document.querySelector("#app"))')) break; await sleep(150); }
    await sleep(2200);
    /* 夜里免打扰／公告卡都会吃坐标点击，先收掉（与本仓其他量具同一条） */
    const sweep = () => ev(`(function(){
      var c=document.querySelector('.confirm');
      if(c){var b=[].find.call(c.querySelectorAll('button'),function(x){return /先不用|不用|稍后|以后/.test(x.textContent)}); if(b)b.click();}
      var hs=document.querySelectorAll('.hello,.hello-ov,#boot');
      for(var i=0;i<hs.length;i++){try{hs[i].remove()}catch(e){}}
      return 1;
    })()`);
    await sweep();
    await sleep(300);

    const setWx = w => ev(`(function(){XZ.weather.setWeather('${w}');return XZ.weather.weather()})()`);
    /* 真点一下：Input 的鼠标事件（与手机上的一按一抬同路：pointerdown/up 都到 document） */
    const tap = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(40);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    };
    /* 挑一个「不在雪花 26px 内、也不是按钮/气泡」的空白点：量具不自己复制几何 */
    const pickBlank = () => ev(`(function(){
      var el=document.querySelector('.chat-scroll');
      if(!el) return null;
      var r=el.getBoundingClientRect();
      var skip='button,a,input,textarea,select,label,summary,[role=button],.msg,.msg-row,.msg-bubble,.c-row,.drawer-item,.member-pick,.pcard,.sheet-bd,.lib-item,.cx-bub,.hello';
      for(var y=r.top+Math.round(r.height*0.30);y<r.bottom-40;y+=17){
        for(var x=r.left+24;x<r.right-24;x+=17){
          var t=document.elementFromPoint(x,y);
          if(!t||t.closest(skip)) continue;
          /* 只避开「点中一颗雪花／雨丝／月亮」那种；field（雪地）与 sun（那团光）本来就是空白处的口径 */
          try{ var hk=XZ.weather.hitAt(x,y); if(hk && hk!=='field' && hk!=='sun' && hk!=='wind' && hk!=='fog') continue; }catch(e){}
          return {x:x,y:y};
        }
      }
      return null;
    })()`);
    const prints = () => ev(`[].map.call(document.querySelectorAll('.atmo-print'),function(e){
      var cs=getComputedStyle(e),r=e.getBoundingClientRect();
      return {n:e.children.length,op:parseFloat(cs.opacity),rot:cs.getPropertyValue('--rot').trim(),
        bg:getComputedStyle(e.children[0]||e).backgroundColor};
    })`);

    let dayBg = '';
    console.log('=== B. 下雪：点空白雪地留脚印 ===');
    ok('天气切到「下雪」', (await setWx('snow')) === 'snow');
    await sleep(700);
    const p1 = await pickBlank();
    ok('找到一个不在雪花上的空白点', !!p1, p1);
    if (p1) {
      await tap(p1.x, p1.y);
      await sleep(150);
      /* ⚠ 壳里有缩放（桌面宽窗里 app 是一只手机壳），computed 的 1.5px 会算出 1.33——
         别钉死 1.5，钉「比原来那 1px 粗」＋「这一刻还亮着」。 */
      const ring = await ev('(function(){var e=document.querySelector(".atmo-field");if(!e)return {n:0};return {n:1,bw:parseFloat(getComputedStyle(e).borderTopWidth),op:parseFloat(getComputedStyle(e).opacity)};})()');
      ok('那圈即时涟漪照旧（.atmo-field，比原来 1px 粗、当场亮着）', ring.n === 1 && ring.bw > 1.1 && ring.op > .15, ring);
      await sleep(140);
      const a = await prints();
      ok('真点一下 → 出现脚印（一步两只）', a.length === 1 && a[0].n === 2, a);
      ok('260ms 时印子看得见（opacity > .2）', a.length === 1 && a[0].op > .2, a);
      dayBg = a.length ? a[0].bg : '';
      ok('当场还有一团扬起的雪末（.atmo-kick）', (await ev('document.querySelectorAll(".atmo-kick").length')) === 1);
      await sleep(1400);
      ok('1.4 秒后印子还在（是「痕迹」，不是一闪而过）', (await prints()).length === 1);
      await sleep(5600);
      ok('7 秒后收干净（节点不留在页面上）', (await prints()).length === 0);
    }

    console.log('=== C. 连踩两下：左右脚交替 ===');
    {
      const p2 = await pickBlank();
      await tap(p2.x, p2.y); await sleep(220);
      const p3 = await pickBlank();
      await tap(p3.x, p3.y); await sleep(220);
      const a = await prints();
      const rots = a.map(e => parseFloat(e.rot) || 0);
      ok('两下留两枚印子', a.length === 2, a);
      ok('两枚的旋转一正一负（一前一后走出来的）', rots.length === 2 && (rots[0] * rots[1] < 0), rots);
      await ev(`(function(){document.querySelectorAll('.atmo-print').forEach(function(e){e.remove()});return 1})()`);
    }

    console.log('=== D. 雪光（glow）：整幅都能踩 ===');
    {
      ok('天气切到「雪光」', (await setWx('glow')) === 'glow');
      await sleep(500);
      const p4 = await pickBlank();
      ok('雪光天也有可点的空白点', !!p4, p4);
      if (p4) {
        await tap(p4.x, p4.y);
        await sleep(260);
        ok('雪光天踩下去也留脚印（没有 .flakes 也照样）', (await prints()).length === 1,
          { prints: (await prints()).length, flakes: await ev('document.querySelectorAll(".atmo .flake").length') });
      }
      await ev(`(function(){document.querySelectorAll('.atmo-print,.atmo-kick,.atmo-pop').forEach(function(e){e.remove()});return 1})()`);
    }

    console.log('=== E. 反向对照：晴天点空白不留印 ===');
    {
      ok('天气切到「晴天」', (await setWx('clear')) === 'clear');
      await sleep(500);
      const p5 = await pickBlank();
      ok('晴天有可点的空白点', !!p5, p5);
      if (p5) {
        await tap(p5.x, p5.y);
        await sleep(220);
        ok('晴天点下去：只有那团光（.atmo-sun），没有脚印',
          (await prints()).length === 0 && (await ev('document.querySelectorAll(".atmo-sun").length')) === 1);
      }
      await ev(`(function(){document.querySelectorAll('.atmo-sun,.atmo-pop').forEach(function(e){e.remove()});return 1})()`);
    }

    console.log('=== F. 上限：连点 30 下，印子不超过 24 枚 ===');
    {
      ok('天气切回「下雪」', (await setWx('snow')) === 'snow');
      await sleep(600);
      for (let i = 0; i < 30; i++) {
        const p = await pickBlank();
        if (!p) break;
        await tap(p.x, p.y);
        await sleep(60);
      }
      const n = (await prints()).length;
      ok('DOM 里印子 ≤ 24 枚（旧的最先摘走）', n > 0 && n <= 24, n);
    }

    console.log('=== G. 夜里：印子换更亮的一档 ===');
    {
      await ev(`(function(){document.documentElement.setAttribute('data-theme','night');return 1})()`);
      await sleep(200);
      const p6 = await pickBlank();
      await tap(p6.x, p6.y);
      await sleep(260);
      const a = await prints();
      ok('夜里也留印子', a.length > 0, a.length);
      const bg = a.length ? a[a.length - 1].bg : '';
      const lum = t => { const m = (t || '').match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/); return m ? (+m[1] * .299 + +m[2] * .587 + +m[3] * .114) : -1; };
      ok('夜里的印子是更亮的一档（比白天那枚灰蓝亮）', lum(bg) > lum(dayBg) && lum(bg) > 150, { night: bg, day: dayBg });
      await ev(`(function(){document.documentElement.removeAttribute('data-theme');return 1})()`);
    }

    console.log('=== H. 控制台 ===');
    ok('零异常', errs.length === 0, errs.slice(0, 3));
  } catch (e) {
    fail++; console.log('  FAIL 量具自身异常 → ' + (e && e.stack || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {} await sleep(120); }
    console.log('\n' + (fail ? 'FAIL ' : 'PASS ') + pass + '/' + (pass + fail));
    process.exit(fail ? 1 : 0);
  }
})();
