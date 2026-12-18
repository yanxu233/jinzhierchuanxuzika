/* 虚拟精神体量具（tools/_smoke_spirit.cjs）
   守四件事（2026-11-20）：
   ① 入口：聊天页长按顶栏头像 → #/spirit?cid=…，整页起来（联系人页那枚猫钮
      2026-11-20 晚已撤，短按头像仍进联系人主页）；
   ② 随机：场景/显现场场新抽、七类线各能抽到、recent 去 consecutively 重复；
   ③ 设定：名字/毛色/瞳色/花纹按人落 data.spirit，刷新还在，SVG 真上色；
   ④ 隔离：跟状态卡无关——改状态不碰精神体，精神体不写 misc.status。
   用法：node tools/_smoke_spirit.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL_BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-spirit-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name); } }

(async () => {
  // 起静态 server（8766）；端口已有本项目 dev server 就复用（先验它服务的是本站）
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('spirit.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    /* 用变量而非字面量 8766：本量具优先复用现有 server，只在没有时兜底自起；
       别让 run_all 的 selfBinds8766 启发式把它误判成「自绑」而在外部 server 下跳过。 */
    const srvPort = 8766;
    await new Promise(r => server.listen(srvPort, '127.0.0.1', r));
  } else { console.log('  (复用 8766 上已有的本项目 dev server)'); }

  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      const top = r.error; if (top) throw new Error('CDP: ' + JSON.stringify(top));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    const tok = 'sp' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: URL_BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!XZ.data && !!XZ.data.spirit && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    const tok2 = tok + 'b';
    await ev(`location.search='?_ms=${tok2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && !!XZ.data && !!XZ.data.spirit && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }

    console.log('\n[1] 内核与出厂');
    /* 2026-11-27：内核与视图都改成进页时才取，先按需取一份再断言。 */
    await ev(`XZ.preloadRoute('spirit')`);
    for (let i = 0; i < 40 && !(await ev(`typeof XZ.Spirit === 'object'`)); i++) await sleep(100);
    pass(await ev(`typeof XZ.Spirit === 'object' && !!XZ.icon.spirit`), 'XZ.Spirit / 猫脸图标都在');
    pass(await ev(`XZ.Spirit.CATS.length === 7 && XZ.Spirit.MOODS.length === 4 && XZ.Spirit.MOODS.map(function(m){return m.n;}).join('')==='半阖呼噜偏头立尾'`), '七类语境 + 四种神态');
    pass(await ev(`XZ.data.spirit && typeof XZ.data.spirit === 'object'`), 'data.spirit 在出厂档里');

    /* [1b] 2026-11-20 用户报「精神体猫猫的耳朵飞了」：
       老耳形的两个底角正好落在头的圆周上，压后／耷拉一旋转，整只耳朵就被甩到圆外。
       守的不变量＝九档心情下，一只耳朵的底边两个角（path 的 M 点与 Z 前那点）
       经各自变换后都还在头椭圆里——底角在头里，头（后画）就会盖住耳根，怎么转都长在头上。
       2026-11-24 十二改：塌耳／揣手换成「折耳形」，左耳是**两笔**（耳根那截 + 折下来的
       耳尖），折尖本来就在头的轮廓外、也不是耳根，不能一起量——每组只量第一笔（耳根）。 */
    console.log('\n[1b] 画法：耳朵根长在头里');
    var earBad = await ev(`(function(){
      var cfg = { coat:'#b9b8b6', eye:'#6d8b9c', pattern:'solid' };
      var bad = [];
      XZ.Spirit.MOODS.forEach(function(m){
        var box = document.createElement('div');
        box.style.cssText = 'position:fixed;left:-9999px;top:0;width:300px';
        box.innerHTML = XZ.Spirit.catSVG(cfg, m);
        document.body.appendChild(box);
        var svg = box.querySelector('svg');
        var root = svg.getScreenCTM();
        Array.prototype.forEach.call(svg.querySelectorAll('.sp-ear'), function(g){
          var p = null;
          Array.prototype.forEach.call(g.querySelectorAll('path'), function(q){
            if (!p && q.getAttribute('fill') === cfg.coat) p = q;   /* 每组第一笔＝耳根；粉内耳与折尖跳过 */
          });
          if (!p) return;
          var nums = p.getAttribute('d').match(/-?\\d+(\\.\\d+)?/g).map(Number);
          var pts = [[nums[0], nums[1]], [nums[nums.length-2], nums[nums.length-1]]];
          var rel = root.inverse().multiply(p.getScreenCTM());
          var sp = svg.createSVGPoint();
          pts.forEach(function(q){
            sp.x = q[0]; sp.y = q[1];
            var r = sp.matrixTransform(rel);
            var u = (r.x - 145) / 58, v = (r.y - 98) / 50;
            if (u * u + v * v >= 1) bad.push(m.k + '/' + m.ear + ' ' + r.x.toFixed(1) + ',' + r.y.toFixed(1));
          });
        });
        box.remove();
      });
      return bad;
    })()`);
    pass(Array.isArray(earBad) && earBad.length === 0,
      '四种神态耳朵根都扎在头圆里（耳朵不会飞）' + (earBad && earBad.length ? ' → ' + JSON.stringify(earBad) : ''));

    console.log('\n[2] 聊天页长按头像 → 整页');
    await ev(`location.hash = '#/home'; 1`); await sleep(450);
    /* 切页只等固定 450ms 有时头像还没挂上（本机偶发 avaC=null → 量具自身红）；
       轮询到元素真的在，后面 mousePressed 才拿得到坐标。 */
    for (var wi = 0; wi < 30 && !await ev(`!!document.querySelector('.cx-ava')`); wi++) await sleep(100);
    var avaC = await ev(`(function(){var e=document.querySelector('.cx-ava');if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    pass(!!avaC, '聊天页顶栏有头像');
    /* ⚠ 深夜（23:00 之后）跑量具会被「夜里免打扰」那一问的 .confirm 层盖住整条顶栏
       （elementFromPoint 命中 DIV.confirm），长按根本落不到头像上——先点「先 不 用」关掉
       （2026-11-20 00:03 连红五条的真因）。 */
    await ev(`(function(){
      var b = document.querySelector('.confirm [data-r="off"]');
      if (b) { b.click(); return 1; }
      if (XZ.confirmClose) XZ.confirmClose();
      return 0;
    })()`); await sleep(220);
    /* 长按判定 500ms（TOP_PRESS_MS）：先挪进去再按住，按够 700ms 才松，
       免得帧一慢就落在阈值前面（2026-11-20 夜本机上连红五条的真因）。 */
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: avaC.x, y: avaC.y });
    await sleep(80);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: avaC.x, y: avaC.y, button: 'left', clickCount: 1 });
    await sleep(700);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: avaC.x, y: avaC.y, button: 'left', clickCount: 1 });
    await sleep(450);
    pass(await ev(`location.hash.indexOf('#/spirit?cid=c0') === 0`), '长按头像跳 #/spirit?cid=c0');
    pass(await ev(`!!document.querySelector('.view.sppage .sp-stage') && !!document.querySelector('.sp-cat-svg')`), '整页起来：显现卡 + 猫 SVG');
    pass(await ev(`document.querySelectorAll('.sp-cat-btn').length === 0 && !document.querySelector('#spCats') && !document.querySelector('#spLine')`),
      '七枚语境钮与「点一枚」提示整块退场（只看的页面没有点菜）');
    pass(await ev(`document.querySelectorAll('.sp-read .sp-rd').length === 5 && !!document.querySelector('#spRoll')`),
      '观察卡＝三行固定（显现/靠近/双向）+ 两条随机语境 + 再显现钮');
    pass(await ev(`document.querySelector('.sp-read .sp-rd-t').textContent.trim().replace(/\\s+/g,'') === '显现'`),
      '观察卡第一行仍是「显现」');
    var svgN = await ev(`document.querySelectorAll('.sp-cat-svg .sp-cat-body').length`);
    pass(svgN === 2, '双猫同框：TA 的猫与我的猫各一组（v3 圆萌画法）');
    pass(await ev(`document.querySelector('.view.sppage .tb-title').textContent === '虚拟精神体'`),
      '页头写全名「虚拟精神体」（不写「精神体」）');
    var ratio = await ev(`(function(){
      var g = document.querySelectorAll('.sp-cat-svg > g');
      if (g.length !== 2) return 0;
      var ka = +(String(g[0].getAttribute('transform')).match(/scale\\(([\\d.]+)\\)/) || [])[1];
      var kb = +(String(g[1].getAttribute('transform')).match(/scale\\(([\\d.]+)\\)/) || [])[1];
      return ka > 0 ? kb / ka : 0;
    })()`);
    pass(ratio >= 0.65 && ratio <= 0.85, '双猫体型比在 0.65~0.85（我的猫小一号，不是两个物种）→ ' + (ratio || 0).toFixed(2));
    pass(await ev(`!!document.querySelector('.sp-nm-me') && !!document.querySelector('.sp-mine')`), '我的精神体名牌 + 它自处的一句');
    pass(await ev(`document.querySelectorAll('.sp-mine .sp-mine-row').length === 2 &&
      /TA的精神体[\\s\\S]*我的精神体/.test(document.querySelector('.sp-mine').textContent)`),
      '小动作成双：TA 与我的精神体各一行，仍收在同一个 .sp-mine 里');
    pass(await ev(`document.querySelectorAll('.sp-sig .sp-sig-row').length === 2 &&
      document.querySelectorAll('.sp-sig .sp-sig-bar').length === 2 &&
      document.querySelectorAll('.sp-sig .sp-sig-bar i').length === 10`),
      '精神信号成双：TA 与我的两排五格');
    pass(await ev(`!!document.querySelector('.sp-page-head time') && document.querySelectorAll('.sp-pair .sp-person').length === 2`),
      '观察手账：时间签 + 双方独立名牌');
    pass(await ev(`!!document.querySelector('.sp-read-hd') && document.querySelectorAll('.sp-read .sp-rd').length === 5`),
      '观察记录有节头，五则正文直接排在页面里');

    /* 短按仍进联系人主页；联系人页顶栏那排玩卡钮已整块撤掉（抽周边 2026-11-20 夜搬去抽屉顶栏）。 */
    await ev(`location.hash = '#/home'; 1`); await sleep(450);
    for (var wi2 = 0; wi2 < 30 && !await ev(`!!document.querySelector('.cx-ava')`); wi2++) await sleep(100);
    var avaC2 = await ev(`(function(){var e=document.querySelector('.cx-ava');if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: avaC2.x, y: avaC2.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: avaC2.x, y: avaC2.y, button: 'left', clickCount: 1 });
    await sleep(90);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: avaC2.x, y: avaC2.y, button: 'left', clickCount: 1 });
    for (var wp = 0; wp < 30 && !await ev(`location.hash.indexOf('#/profile?cid=c0') === 0`); wp++) await sleep(100);
    pass(await ev(`location.hash.indexOf('#/profile?cid=c0') === 0`), '短按头像仍进联系人主页');
    pass(await ev(`!document.querySelector('#pfBarActs') && !document.querySelector('.pf-baracts') && !document.querySelector('.pf-bar [data-k=box]')`), '联系人页顶栏不再有玩卡钮（抽周边 2026-11-20 夜搬去抽屉顶栏，那一排连壳摘掉）');

    /* 回精神体页，接着量语境钮 */
    await ev(`location.hash = '#/spirit?cid=c0'; 1`); await sleep(450);

    console.log('\n[3] 随机逻辑（场场新抽 / recent 不连重 / 七类都抽得到）');
    var sceneN = await ev(`(function(){XZ.Spirit.resetRecent();var set={};for(var i=0;i<80;i++){set[XZ.Spirit.mood().k]=1;}return Object.keys(set).length;})()`);
    pass(sceneN === 4, '60 次场景抽到全部 4 种神态（实抽 ' + sceneN + '）');
    var consec = await ev(`(function(){XZ.Spirit.resetRecent();var last=null,bad=0;for(var i=0;i<40;i++){var x=XZ.Spirit.mood().k;if(x===last)bad++;last=x;}return bad;})()`);
    pass(consec === 0, 'recent 口径：心情不连着抽同一枚（连重 ' + consec + '）');
    var catsHit = await ev(`(function(){XZ.Spirit.resetRecent();var s={};XZ.Spirit.CATS.forEach(function(c){for(var i=0;i<30;i++)s[c.k]=(s[c.k]||0)+(XZ.Spirit.line(c.k).k===c.k?1:0);});return Object.keys(s).length;})()`);
    pass(catsHit === 7, '七类语境各自抽得到（命中 ' + catsHit + ' 类）');

    console.log('\n[4] 随机语境：每场两条、全现场抽、四类都抽得到');
    var ctxK = await ev(`(function(){var s=XZ.Spirit.scene('c0');return {k:s.ctx.map(function(c){return c.k;}),n:s.ctx.map(function(c){return c.n;})};})()`);
    pass(ctxK && ctxK.k.length === 2 && ctxK.k[0] !== ctxK.k[1] &&
      ctxK.k.every(function (k) { return ['territory', 'heart', 'emotion', 'separation'].indexOf(k) >= 0; }),
      '一场两条语境、类别不重、只来自四类 → ' + JSON.stringify(ctxK && ctxK.k));
    var ctxSeen = await ev(`(function(){var s={};for(var i=0;i<80;i++){XZ.Spirit.scene('c0').ctx.forEach(function(c){s[c.k]=1;});}return Object.keys(s).sort().join(',');})()`);
    pass(ctxSeen === 'emotion,heart,separation,territory', '四类语境都抽得到 → ' + ctxSeen);
    /* 2026-12-03：用户圈出「它把一件小东西放在你键盘上」——观察记录只留内心/情绪。
       守两件事：类别名换成「在 意 / 心 事」，四类池里不再出现道具或纯可爱动作。 */
    pass(await ev(`(function(){var m={};XZ.Spirit.CATS.forEach(function(c){m[c.k]=c.n;});
      return m.territory==='在 意'&&m.heart==='心 事'&&!m.play;})()`),
      '四类语境名：在 意 / 心 事（旧「互 动」「领 地」已不在）');
    var copyBad = await ev(`(function(){var bad=[];
      var forbid=/键盘|小东西|推远一点|扑你的脚踝|追自己的尾巴|草叶|叼走|叼到你脚边/;
      ['territory','heart','emotion','separation'].forEach(function(k){
        ['cat','rabbit','fox'].forEach(function(sp){
          for(var i=0;i<40;i++){var t=XZ.Spirit.line(k,sp).text;if(forbid.test(t))bad.push(k+'/'+sp+' → '+t);}
        });
      });return bad.slice(0,3);})()`);
    pass(Array.isArray(copyBad) && copyBad.length === 0,
      '四类语境没有道具/纯可爱动作（键盘、小东西、叼走…）' +
      (copyBad && copyBad.length ? ' → ' + JSON.stringify(copyBad) : ''));
    pass(await ev(`(function(){var s=XZ.Spirit.scene('c0',{forceSeparation:true});return s.ctx[0].k==='separation';})()`),
      '太久没来那一场：先带一条「离 合」（forceSeparation）');
    var read0 = await ev(`document.querySelector('#spRead').innerHTML`);
    await ev(`document.querySelector('#spRoll').click(); 1`); await sleep(950);
    var read1 = await ev(`document.querySelector('#spRead').innerHTML`);
    pass(read0 !== read1, '再显现一次：观察卡整张重抽（不是只换一句）');

    console.log('\n[4b] 历史记录：右上角入口 + 每次显现落一条');
    var hN0 = await ev(`XZ.Spirit.histOf('c0').length`);
    pass(hN0 >= 1, '进页即落一条历史（现有 ' + hN0 + ' 条）');
    pass(await ev(`!!document.querySelector('.tb-acts [data-act=hist]')`), '顶栏右上角有「历史记录」钮');
    await ev(`document.querySelector('.tb-acts [data-act=hist]').click(); 1`); await sleep(320);
    pass(await ev(`!!document.querySelector('.ov .sheet-full .sp-hist')`), '历史记录走整页壳');
    pass(await ev(`document.querySelectorAll('.sp-hi').length === ${hN0}`), '条数对上账（' + hN0 + ' 条）');
    pass(await ev(`(function(){var a=document.querySelectorAll('.sp-hi')[0];return a.classList.contains('open') && a.querySelectorAll('.sp-hi-row').length >= 5;})()`),
      '最新一条默认摊开、行数 ≥5');
    pass(await ev(`(function(){var a=document.querySelectorAll('.sp-hi')[1];if(!a)return true;var hd=a.querySelector('.sp-hi-hd');hd.click();return a.classList.contains('open');})()`),
      '旧记录点一下能摊开');
    await ev(`XZ.closeSheet(); 1`); await sleep(160);
    await ev(`document.querySelector('#spRoll').click(); 1`); await sleep(950);
    pass(await ev(`XZ.Spirit.histOf('c0').length === ${hN0 + 1}`), '再显现一次＝历史多一条（' + (hN0 + 1) + ' 条）');

    console.log('\n[4c] 历史账的边界：setCfg 重建设定时不冲掉它');
    var hN1 = await ev(`XZ.Spirit.histOf('c0').length`);
    await ev(`XZ.Spirit.setCfg('c0', { lastAt: Date.now() }); 1`); await sleep(120);
    pass(await ev(`XZ.Spirit.histOf('c0').length === ${hN1} && XZ.Spirit.histOf('c0').length > 0`),
      'setCfg 不冲掉历史账（还是 ' + hN1 + ' 条）');

    console.log('\n[5] 设定：名字/毛色/瞳色/花纹 落账 + SVG 上色');
    await ev(`document.querySelector('[data-act=set]').click(); 1`); await sleep(250);
    pass(await ev(`!!document.querySelector('.ov .sheet-full .sp-set')`), '设定面板走整页壳');
    pass(await ev(`!!document.querySelector('#spFormTa [data-role=preview] .sp-cat-svg') && document.querySelectorAll('#spFormTa .sp-sp-art .sp-cat-svg').length === 3`),
      '设定页有实时形象预览与三枚形态小像');
    pass(await ev(`document.querySelectorAll('#spFormTa .sp-color-row').length === 2 && !!document.querySelector('#spFormTa [data-role=coat]') && !!document.querySelector('#spFormTa [data-role=eye]')`),
      '毛色与瞳色合并成一张颜色卡');
    pass(await ev(`document.querySelectorAll('#spFormTa [data-role=coat] .sp-sw').length === XZ.Spirit.COATS.length`), '毛色预设色卡在');
    pass(await ev(`document.querySelectorAll('#spFormTa [data-role=eye] .sp-sw').length === XZ.Spirit.EYES.length`), '瞳色预设色卡在');
    pass(await ev(`document.querySelectorAll('#spFormTa [data-role=pats] .sp-pat').length === 4`), '花纹四档在');
    pass(await ev(`XZ.Spirit.PATTERNS.map(function(p){return p.n;}).join('/') === '纯色/条纹/花斑/白肚皮'`),
      '花纹名称对猫兔狐都适用，不用猫专用色系名');
    /* 改名字：橘毛 + 金瞳 + 花斑 + 名字 */
    await ev(`(function(){var n=document.querySelector('#spSetName-ta');n.value='小雪';n.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#spFormTa [data-role=coat] .sp-sw[data-v="#c98f5a"]').click();
      document.querySelector('#spFormTa [data-role=eye] .sp-sw[data-v="#c9a227"]').click();
      document.querySelector('#spFormTa [data-role=pats] .sp-pat[data-v="calico"]').click(); return 1;})()`); await sleep(200);
    var cfg = await ev(`XZ.Spirit.cfg('c0')`);
    pass(cfg && cfg.name === '小雪', '名字落账');
    pass(cfg && cfg.coat.toLowerCase() === '#c98f5a', '毛色落账');
    pass(cfg && cfg.eye.toLowerCase() === '#c9a227', '瞳色落账');
    pass(cfg && cfg.pattern === 'calico', '花纹落账');
    pass(await ev(`document.querySelector('.sp-cat-svg').innerHTML.toLowerCase().indexOf('#c98f5a')>=0`), 'SVG 真用上了设定的毛色');
    pass(await ev(`document.querySelector('.sp-nm').textContent.indexOf('小雪') === 0`), '卡上名字跟着改');

    console.log('\n[5b] 我的猫：页签切换 + 落账 + 两猫互动');
    pass(await ev(`document.querySelectorAll('#spSetTabs .sp-tab').length === 2`), '设定面板两枚页签：TA 的猫 / 我的猫');
    await ev(`document.querySelector('#spSetTabs .sp-tab[data-t=me]').click(); 1`); await sleep(120);
    pass(await ev(`!document.querySelector('#spFormMe').hidden && document.querySelector('#spFormTa').hidden`), '切到我的猫表单');
    await ev(`(function(){var n=document.querySelector('#spSetName-me');n.value='团子';n.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelector('#spFormMe [data-role=coat] .sp-sw[data-v="#cfd3d6"]').click();
      document.querySelector('#spFormMe [data-role=eye] .sp-sw[data-v="#7fa9b8"]').click(); return 1;})()`); await sleep(200);
    var cfgMe = await ev(`XZ.Spirit.cfgMe('c0')`);
    pass(cfgMe && cfgMe.name === '团子', '我的猫名字落账（data.spirit[cid].me）');
    pass(cfgMe && cfgMe.coat.toLowerCase() === '#cfd3d6' && cfgMe.eye.toLowerCase() === '#7fa9b8', '我的猫毛色瞳色落账');
    pass(await ev(`(function(){XZ.Spirit.setCfg('c0',{lastAt:Date.now()}); return XZ.Spirit.cfgMe('c0').name === '团子';})()`), '改 TA 的猫不冲掉我的猫');
    pass(await ev(`XZ.Spirit.mutual().indexOf('小雪') >= 0 && XZ.Spirit.mutual().indexOf('团子') >= 0`), '双向互动文案带上两位的名字');
    var behaviorBad = await ev(`(function(){
      var marks={
        cat:{link:/绕上你的手腕/,territory:/横过尾巴/,heart:/那段地板|很轻的呼噜/,emotion:/尾巴一下一下拍地板/,separation:/尾巴搭在箱扣/},
        rabbit:{link:/竖起耳朵/,territory:/前爪扒住门缝/,heart:/耳朵朝你转了半圈|后脚在地上轻轻跺/,emotion:/后脚一下一下蹬地/,separation:/后脚在原地蹬/},
        fox:{link:/蓬松的尾巴/,territory:/大尾巴扫过/,heart:/大尾巴往你那边推|闻你的袖口/,emotion:/脸埋进蓬松/,separation:/咬住你的衣摆/}
      },bad=[];
      Object.keys(marks).forEach(function(sp){
        Object.keys(marks[sp]).forEach(function(k){
          var hit=false;
          for(var i=0;i<30;i++)if(marks[sp][k].test(XZ.Spirit.line(k,sp).text)){hit=true;break;}
          if(!hit)bad.push(sp+'/'+k);
        });
      });return bad;
    })()`);
    pass(Array.isArray(behaviorBad) && behaviorBad.length === 0,
      '猫兔狐五类行为都有各自动作文案' + (behaviorBad && behaviorBad.length ? ' → ' + JSON.stringify(behaviorBad) : ''));
    pass(await ev(`(function(){var bad=false;for(var i=0;i<80;i++)['link','territory','heart','emotion','separation'].forEach(function(k){var t=XZ.Spirit.line(k,'rabbit').text;if(/绕上你的手腕|那段地板|尾巴一下一下拍地板|大尾巴|蓬松|叼走/.test(t))bad=true;});return !bad;})()`),
      '兔子不会抽到卷长尾、扫地板、大尾巴等猫狐动作');
    var sceneSpeciesBad = await ev(`(function(){
      var marks={
        cat:{link:/绕上你的手腕|颈侧卧下|前爪搭/,me:/猫身边|猫的耳朵|猫的爪子/,mutual:/尾巴搭在|尾尖|用爪子按住/},
        rabbit:{link:/竖起耳朵|后脚贴着|身体压低/,me:/兔旁边|兔并肩|兔身边/,mutual:/竖起耳朵|短尾巴|后脚蹬了蹬草/},
        fox:{link:/蓬松的尾巴|叼着你的袖口|尾巴一圈一圈/,me:/狐身边|狐脚边|狐嘴边/,mutual:/大尾巴铺到|尾尖|叼来一片羽毛/}
      },bad=[];
      Object.keys(marks).forEach(function(sp){
        XZ.Spirit.setCfg('c0',{species:sp});XZ.Spirit.setCfgMe('c0',{species:sp});XZ.Spirit.resetRecent();
        for(var i=0;i<20;i++){
          var s=XZ.Spirit.scene('c0');
          if(!marks[sp].link.test(s.read)||!marks[sp].me.test(s.me.act)||!marks[sp].mutual.test(s.mutual)){bad.push(sp);break;}
        }
      });return bad;
    })()`);
    pass(Array.isArray(sceneSpeciesBad) && sceneSpeciesBad.length === 0,
      '真实场景的靠近、自处、双向都按物种抽取' + (sceneSpeciesBad && sceneSpeciesBad.length ? ' → ' + JSON.stringify(sceneSpeciesBad) : ''));
    pass(await ev(`(function(){XZ.Spirit.setCfg('c0',{species:'cat'});XZ.Spirit.setCfgMe('c0',{species:'rabbit'});XZ.Spirit.resetRecent();var cat=false,rabbit=false,fox=false;for(var i=0;i<60;i++){var t=XZ.Spirit.mutual('c0');if(/尾巴搭在|尾尖|用爪子按住/.test(t))cat=true;if(/竖起耳朵|短尾巴|后脚蹬了蹬草/.test(t))rabbit=true;if(/大尾巴|蓬松|叼来一片羽毛/.test(t))fox=true;}return cat&&rabbit&&!fox;})()`),
      '猫兔混搭：双方物种都能发起互动，不会抽到狐的动作');
    pass(await ev(`(function(){
      XZ.Spirit.setCfg('c0',{species:'fox'});XZ.Spirit.setCfgMe('c0',{species:'rabbit'});XZ.Spirit.resetRecent();
      var a=XZ.Spirit.name('c0'),b=XZ.Spirit.nameMe('c0');
      for(var i=0;i<80;i++){
        var t=XZ.Spirit.mutual('c0');
        if(t.indexOf(a+'拿短尾巴')>=0||t.indexOf(b+'把大尾巴')>=0)return false;
        if(/短尾巴/.test(t)&&t.indexOf(b+'拿短尾巴')<0)return false;
        if(/大尾巴/.test(t)&&t.indexOf(a+'把大尾巴')<0)return false;
      }
      return true;
    })()`), '狐兔混搭：短尾巴只归兔，大尾巴只归狐');
    pass(await ev(`(function(){
      XZ.Spirit.setCfg('c0',{species:'fox'});XZ.Spirit.setCfgMe('c0',{species:'fox'});XZ.Spirit.resetRecent();
      for(var i=0;i<80;i++){
        var l=XZ.Spirit.line('link','cat').text,s=XZ.Spirit.line('separation','cat').text,m=XZ.Spirit.mutual('c0');
        if(/绕了两圈|盖住膝盖/.test(l)||/绕在箱扣|怎么解都不松/.test(s)||/叼来一团草/.test(m))return false;
      }
      return true;
    })()`), '猫狐文案没有不可能的尾巴动作或物种错配');
    pass(await ev(`XZ.Spirit.scene().mutual.length > 0 && XZ.Spirit.scene().me.act.length > 0`), '场景自带互动一句 + 我的精神体自处一句');
    await ev(`XZ.Spirit.setCfg('c0',{species:'cat'});XZ.Spirit.setCfgMe('c0',{species:'cat'});1`);
    pass(await ev(`document.querySelector('.sp-nm-me').textContent.indexOf('团子') >= 0`), '卡上我的精神体名牌带上「团子」');
    /* 关面板 */
    await ev(`XZ.closeSheet(); 1`); await sleep(150);

    console.log('\n[5c] 三种形态 + 体型四档 + 开场换形');
    pass(await ev(`XZ.Spirit.SPECIES.length === 3 && XZ.Spirit.SPECIES.map(function(s){return s.n;}).join('') === '猫兔狐'`),
      '三种形态齐：猫兔狐（狗/鹿/狼/蛇/鸟已撤）');
    pass(await ev(`!XZ.Spirit.SPECIES.some(function(s){return s.k==='dog';}) && XZ.Spirit.speciesName('dog')==='猫'`),
      '狗已从形态池删除，硬传名字也回落猫');
    pass(await ev(`(function(){XZ.data.spirit.c7={species:'dog',me:{species:'dog'}};var a=XZ.Spirit.cfg('c7').species,b=XZ.Spirit.cfgMe('c7').species;delete XZ.data.spirit.c7;return a==='cat'&&b==='cat';})()`),
      '老档选了狗：TA 与我的都自动回落猫');
    pass(await ev(`(function(){var c={coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid',species:'dog'},m=XZ.Spirit.MOODS[0];var d=XZ.Spirit.catSVG(c,m);c.species='cat';return d===XZ.Spirit.catSVG(c,m);})()`),
      '狗画法已删除，硬传 dog 画出来与猫一致');
    var spSvg = await ev(`(function(){
      var m = XZ.Spirit.MOODS[0], bad = [];
      XZ.Spirit.SPECIES.forEach(function(s){
        var html = XZ.Spirit.catSVG({ coat:'#b9b8b6', eye:'#6d8b9c', pattern:'solid', species:s.k }, m);
        if (html.indexOf('<svg') < 0 || html.indexOf('sp-cat-body') < 0 || html.length < 800) bad.push(s.k);
      });
      return bad;
    })()`);
    pass(Array.isArray(spSvg) && spSvg.length === 0,
      '三种形态都画得出（catSVG 非空）' + (spSvg && spSvg.length ? ' → ' + JSON.stringify(spSvg) : ''));
    var moodArt = await ev(`(function(){
      var cfg={coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid',species:'cat'};
      var by={}; XZ.Spirit.MOODS.forEach(function(m){by[m.k]=XZ.Spirit.catSVG(cfg,m);});
      return {
        keys: XZ.Spirit.MOODS.map(function(m){return m.k;}).join(',')==='calm,happy,shy,miss-you',
        happyEye: by.happy.indexOf('M116 100 Q123 92')>=0,
        shyEar: by.shy.indexOf('rotate(-8 145 98)')>=0,
        highTail: by['miss-you'].indexOf('M186 190 C 214 184')>=0,
        calmTail: by.calm.indexOf('M186 190 C 214 184')<0
      };
    })()`);
    pass(moodArt && moodArt.keys && moodArt.happyEye && moodArt.shyEar && moodArt.highTail && moodArt.calmTail,
      '四种神态：半阖/呼噜/偏头/立尾，眼型、耳位与尾形各有区别');

    /* 猫耳、兔尾、狐耳与狐尾的现行轮廓。 */
    var newArt = await ev(`(function(){
      var m = XZ.Spirit.MOODS.filter(function(x){return x.k==='calm';})[0];
      function svg(sp){ return XZ.Spirit.catSVG({coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid',species:sp},m); }
      var c=svg('cat'), r=svg('rabbit'), f=svg('fox');
      var want = {
        '狐高尖内白耳': f.indexOf('M104 90 C98 68') >= 0 && f.indexOf('M110 62 Q108 42') >= 0,
        '狐白尾尖': f.indexOf('M218 158 C 228 146') >= 0,
        '猫圆润加大耳': c.indexOf('M103 96 C97 74') >= 0,
        '兔整笔短绒尾': r.indexOf('M177 202 C179 197') >= 0
      };
      return Object.keys(want).filter(function(k){ return !want[k]; });
    })()`);
    pass(Array.isArray(newArt) && newArt.length === 0,
      '猫兔狐轮廓特征都在' + (newArt && newArt.length ? ' → 缺 ' + JSON.stringify(newArt) : ''));
    var oldArt = await ev(`(function(){
      var m = XZ.Spirit.MOODS[0];
      function svg(sp){ return XZ.Spirit.catSVG({coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid',species:sp},m); }
      var all = ['cat','rabbit','fox'].map(function(sp){ return svg(sp); }).join('');
      var dead = ['M102 105 C94 79','M105 94 C100 76','M103 88 C96 66','M104 104 Q90 61 94 18','M108 102 Q98 62 102 26','M108 12 L115 22','<circle cx="196" cy="198"','M178 191 C184 182','M178 196 C180 188',
        'M145 112 C 128 112','M110 84 C 86 90','M182 194 C 226 210','Q100 44 104 14','M104 14 L114 30'];
      return dead.filter(function(s){ return all.indexOf(s) >= 0; });
    })()`);
    pass(Array.isArray(oldArt) && oldArt.length === 0,
      '反向：旧椭圆猫耳、三球兔尾与飞狐耳都不在' + (oldArt && oldArt.length ? ' → ' + JSON.stringify(oldArt) : ''));

    var clipped = await ev(`(function(){
      var host=document.createElement('div'),bad=[];
      host.style.cssText='position:fixed;left:-10000px;top:0;width:300px';
      document.body.appendChild(host);
      function bodyBox(svg,g){
        var body=g.querySelector('.sp-cat-body'),b=body.getBBox();
        var m=svg.getScreenCTM().inverse().multiply(body.getScreenCTM()),pts=[];
        [[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].forEach(function(p){
          var q=svg.createSVGPoint();q.x=p[0];q.y=p[1];q=q.matrixTransform(m);pts.push(q);
        });
        return {top:Math.min.apply(null,pts.map(function(p){return p.y;})),bottom:Math.max.apply(null,pts.map(function(p){return p.y;}))};
      }
      XZ.Spirit.SPECIES.forEach(function(s){
        XZ.Spirit.MOODS.forEach(function(m){
          ['big','small'].forEach(function(role){
            var a={species:role==='big'?s.k:'cat',coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid'};
            var b={species:role==='small'?s.k:'cat',coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid'};
            host.innerHTML=XZ.Spirit.pairSVG(a,m,b,XZ.Spirit.MOODS[0],role==='big'?'ta':'me');
            var svg=host.querySelector('svg'),g=svg.querySelectorAll('g[data-sp]')[role==='big'?0:1],box=bodyBox(svg,g);
            if(box.top<0||box.bottom>260)bad.push(s.k+'/'+m.k+'/'+role+' '+box.top.toFixed(1)+'..'+box.bottom.toFixed(1));
          });
        });
      });
      host.remove();return bad;
    })()`);
    pass(Array.isArray(clipped) && clipped.length === 0,
      '三种形态四种神态居大/居小都不裁耳朵' + (clipped && clipped.length ? ' → ' + JSON.stringify(clipped) : ''));

    /* 2026-11-21 九改：用户嫌蛇/鸟形象太丑，两种从池子/画法/面板一并撤掉。
       反向对照三连：① 池子里认不出蛇鸟；② 老档存着 snake/bird 自动回落猫；
       ③ 即使硬塞进画法分发，spValid 拦住，画出来跟猫一模一样。 */
    pass(await ev(`!XZ.Spirit.SPECIES.some(function(s){return s.k==='snake'||s.k==='bird';}) &&
      XZ.Spirit.speciesName('snake') === '猫' && XZ.Spirit.speciesName('bird') === '猫'`),
      '反向：形态池不认蛇鸟，硬传名字也回落猫');
    pass(await ev(`(function(){
      var a = XZ.Spirit.cfg('c7'), b = XZ.Spirit.cfgMe('c7');
      XZ.data.spirit.c7 = { species:'snake', me:{species:'bird'} };
      var oldA = XZ.Spirit.cfg('c7'), oldB = XZ.Spirit.cfgMe('c7');
      delete XZ.data.spirit.c7;
      return a.species === 'cat' && b.species === 'cat' && oldA.species === 'cat' && oldB.species === 'cat';
    })()`), '反向：老档存着 snake/bird，TA 与我的都回落猫（不迁移）');
    pass(await ev(`(function(){
      var cfg = { coat:'#b9b8b6', eye:'#6d8b9c', pattern:'solid', species:'snake' }, m = XZ.Spirit.MOODS[0];
      var s = XZ.Spirit.catSVG(cfg, m); cfg.species = 'bird'; var b = XZ.Spirit.catSVG(cfg, m);
      cfg.species = 'cat'; var c = XZ.Spirit.catSVG(cfg, m);
      return s === c && b === c;
    })()`), '反向：硬传蛇/鸟进画法，画出来的就是猫（无蛇鸟轮廓）');
    pass(await ev(`(function(){
      var bad = {};
      for (var i = 0; i < 120; i++) { var r = XZ.Spirit.formSwap('c0'); bad[r.ta] = 1; bad[r.me] = 1; }
      return !bad.snake && !bad.bird;
    })()`), '反向：换形抽 120 次不会抽到蛇/鸟');
    pass(await ev(`(function(){
      var ta = XZ.Spirit.cfg('c0').species, me = XZ.Spirit.cfgMe('c0').species;
      XZ.Spirit.setCfg('c0',{species:'snake'}); XZ.Spirit.setCfgMe('c0',{species:'bird'});
      var ok = XZ.Spirit.cfg('c0').species === ta && XZ.Spirit.cfgMe('c0').species === me;
      XZ.Spirit.setCfg('c0',{species:'cat'}); XZ.Spirit.setCfgMe('c0',{species:'cat'});
      return ok;
    })()`), '反向：写设定时硬塞蛇/鸟也存不进去（setCfg 拒收，保持原值）');
    pass(await ev(`(function(){
      var a = XZ.Spirit.nameMe('c8');
      XZ.Spirit.setCfgMe('c8', { species: 'fox' });
      var b = XZ.Spirit.nameMe('c8');
      delete XZ.data.spirit.c8;
      return a === '我的猫' && b === '我的狐';
    })()`), '默认名字跟着形态走（我的猫 → 我的狐）');

    await ev(`document.querySelector('[data-act=set]').click(); 1`); await sleep(250);
    pass(await ev(`document.querySelectorAll('#spFormTa [data-role=sps] .sp-sp').length === 3`), '设定面板三枚形态钮');
    pass(await ev(`!document.querySelector('#spFormTa [data-role=sps] .sp-sp[data-v="dog"]') && !document.querySelector('#spFormMe [data-role=sps] .sp-sp[data-v="dog"]')`),
      '设定面板 TA 与我的两页都没有狗钮');
    pass(await ev(`!document.querySelector('#spFormTa [data-role=sps] .sp-sp[data-v="snake"]') &&
      !document.querySelector('#spFormTa [data-role=sps] .sp-sp[data-v="bird"]') &&
      !document.querySelector('#spFormMe [data-role=sps] .sp-sp[data-v="snake"]') &&
      !document.querySelector('#spFormMe [data-role=sps] .sp-sp[data-v="bird"]')`),
      '反向：设定面板 TA 与我的两页都不再有蛇/鸟钮');
    pass(await ev(`document.querySelectorAll('#spSizes .sp-size').length === 4`), '体型四档在（一样大/TA 大/我 大/随机）');
    var moodBefore = await ev(`document.querySelector('#spStage').dataset.mood`);
    var timeBefore = await ev(`document.querySelector('.sp-page-time').textContent`);
    await ev(`document.querySelector('#spFormTa [data-role=sps] .sp-sp[data-v="fox"]').click(); 1`); await sleep(200);
    pass(await ev(`XZ.Spirit.cfg('c0').species === 'fox'`), '形态落账（TA 的猫 → 狐）');
    pass(await ev(`document.querySelector('#spStage').dataset.mood === ${JSON.stringify(moodBefore)} && document.querySelector('.sp-page-time').textContent === ${JSON.stringify(timeBefore)}`),
      '换物种只刷行为层，当前神态与显现时间不重掷');
    pass(await ev(`document.querySelector('#spSetTabs .sp-tab[data-t="ta"]').textContent.indexOf('狐') > 0`),
      '页签跟着写「' + 'TA' + ' 的狐」');
    pass(await ev(`!!document.querySelector('.sp-cat-svg g[data-sp="fox"]')`), '同框里那只真按狐画');
    pass(await ev(`/蓬松的尾巴|叼着你的袖口|尾巴一圈一圈/.test(document.querySelectorAll('.sp-read .sp-rd p')[1].textContent)`),
      'TA 切成狐后，靠近文案立即换成狐动作');
    pass(await ev(`/尾巴盖在鼻子上|守着你坐过的位置/.test(document.querySelector('.sp-mine .sp-mine-row').textContent)`),
      'TA 切成狐后，TA 那行自处文案也跟着换成狐动作');
    await ev(`document.querySelector('#spSetTabs .sp-tab[data-t="me"]').click(); 1`); await sleep(120);
    await ev(`document.querySelector('#spFormMe [data-role=sps] .sp-sp[data-v="rabbit"]').click(); 1`); await sleep(200);
    pass(await ev(`/兔旁边|兔并肩|兔身边/.test(document.querySelector('.sp-mine').textContent)`),
      '我的切成兔后，自处文案立即换成兔动作');

    await ev(`document.querySelector('#spSizes .sp-size[data-v="same"]').click(); 1`); await sleep(200);
    pass(await ev(`XZ.Spirit.cfg('c0').sizeMode === 'same'`), '体型落账（一样大）');
    pass(await ev(`(function(){
      var g = document.querySelectorAll('.sp-cat-svg > g');
      return /scale\\(0.66\\)/.test(g[0].getAttribute('transform')) && /scale\\(0.66\\)/.test(g[1].getAttribute('transform'));
    })()`), '一样大：两只同档（0.66）');
    await ev(`document.querySelector('#spSizes .sp-size[data-v="me"]').click(); 1`); await sleep(200);
    pass(await ev(`(function(){
      var g = document.querySelectorAll('.sp-cat-svg > g');
      return g[0].getAttribute('data-sp') === XZ.Spirit.cfgMe('c0').species && /scale\\(0.82\\)/.test(g[0].getAttribute('transform'));
    })()`), '我 大：大的那只（我的）占左上位');
    await ev(`XZ.closeSheet(); 1`); await sleep(160);
    await ev(`XZ.Spirit.setCfg('c0', { sizeMode: 'rand' }); 1`);
    var rset = await ev(`(function(){var s={};for(var i=0;i<80;i++)s[XZ.Spirit.sizeNow('c0')]=1;return Object.keys(s).sort().join(',');})()`);
    pass(rset === 'me,ta', '随机档：TA 大／我 大 都会掷到 → ' + rset);

    var swap = await ev(`(function(){
      var a = XZ.Spirit.cfg('c0').species, b = XZ.Spirit.cfgMe('c0').species;
      var r = XZ.Spirit.formSwap('c0');
      return { a:a, b:b, r:r, na:XZ.Spirit.cfg('c0').species, nb:XZ.Spirit.cfgMe('c0').species };
    })()`);
    pass(swap && swap.na !== swap.a && swap.nb !== swap.b, '换形：两只都换成跟原来不同的形态');
    pass(swap && swap.na === swap.r.ta && swap.nb === swap.r.me, '换形返回的新形态与落账一致');
    pass(await ev(`(function(){var h=XZ.Spirit.histOf('c0')[0];return !!h && !!h.st && !!h.sm;})()`),
      '历史里记着两只的形态（st / sm）');
    /* 复位，别把后面的刷新断言带偏 */
    await ev(`XZ.Spirit.setCfg('c0', { species:'cat', sizeMode:'ta' }); XZ.Spirit.setCfgMe('c0', { species:'cat' }); 1`);

    console.log('\n[5d] 开场换形事件：概率命中时两只都换 + 报一句');
    var beforeSp = await ev(`[XZ.Spirit.cfg('c0').species, XZ.Spirit.cfgMe('c0').species].join(',')`);
    await ev(`window.__mr = Math.random; Math.random = function(){ return 0; }; 1`);
    await ev(`location.hash = '#/home'; 1`); await sleep(450);
    await ev(`location.hash = '#/spirit?cid=c0'; 1`); await sleep(900);
    await ev(`Math.random = window.__mr; 1`);
    pass(await ev(`[XZ.Spirit.cfg('c0').species, XZ.Spirit.cfgMe('c0').species].join(',') !== ${JSON.stringify(beforeSp)}`),
      '概率命中时开场把两只都换了（' + beforeSp + ' → 新形态）');
    pass(await ev(`(function(){var t=document.querySelector('.toast');return !!t && t.textContent.indexOf('换了') >= 0;})()`),
      '换完用 toast 报了一句');

    console.log('\n[5e] 任意毛色/瞳色：色盘 + 十六进制框，两只各调各的');
    for (var wsi = 0; wsi < 30 && !await ev(`!!document.querySelector('[data-act=set]')`); wsi++) await sleep(100);
    await ev(`document.querySelector('[data-act=set]').click(); 1`); await sleep(280);
    pass(await ev(`!!document.querySelector('#spFormTa [data-role=coatHex]') && !!document.querySelector('#spFormTa [data-role=eyeHex]')`),
      '毛色/瞳色各有一枚色值框（任意颜色）');
    await ev(`(function(){var h=document.querySelector('#spFormTa [data-role=coatHex]');h.value='#1a2b3c';h.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`); await sleep(220);
    pass(await ev(`XZ.Spirit.cfg('c0').coat === '#1a2b3c'`), '手打 #1a2b3c 落账（毛色）');
    pass(await ev(`document.querySelector('.sp-cat-svg').innerHTML.indexOf('#1a2b3c') >= 0`), 'SVG 真用上这个自定义毛色');
    await ev(`(function(){var h=document.querySelector('#spFormTa [data-role=eyeHex]');h.value='#f0a';h.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`); await sleep(220);
    pass(await ev(`XZ.Spirit.cfg('c0').eye === '#ff00aa'`), '三位色值自动展开（#f0a → #ff00aa）');
    await ev(`document.querySelector('#spSetTabs .sp-tab[data-t=me]').click(); 1`); await sleep(150);
    await ev(`(function(){var h=document.querySelector('#spFormMe [data-role=coatHex]');h.value='00ff88';h.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`); await sleep(220);
    pass(await ev(`XZ.Spirit.cfgMe('c0').coat === '#00ff88'`), '我的那只也能各设任意毛色（# 可省）');
    await ev(`XZ.closeSheet(); 1`); await sleep(160);
    /* 复位到 [5] 那套，别把 [6] 的刷新断言带偏 */
    await ev(`XZ.Spirit.setCfg('c0', { coat: '#c98f5a', eye: '#c9a227' }); XZ.Spirit.setCfgMe('c0', { coat: '#cfd3d6', eye: '#7fa9b8' }); 1`);

    console.log('\n[6] 刷新持久 + 状态卡隔离');
    var miscBefore = await ev(`JSON.stringify(XZ.data.misc.status||[])`);
    await ev(`XZ.rollStatus('c0'); 1`); await sleep(150);
    var miscAfter = await ev(`JSON.stringify(XZ.data.misc.status||[])`);
    pass(miscBefore === miscAfter, '改精神体/逛页面不碰状态卡那本账');
    var tok3 = tok + 'c';
    await ev(`location.search='?_ms=${tok3}'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok3)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.sppage')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`location.hash='#/spirit?cid=c0'; 1`); await sleep(450);
    pass(await ev(`!!document.querySelector('.sp-cat-svg')`), '刷新后精神体页照常起');
    pass(await ev(`XZ.Spirit.cfg('c0').name === '小雪' && XZ.Spirit.cfg('c0').coat.toLowerCase()==='#c98f5a'`), '刷新后设定还在（load 白名单接住了 spirit）');
    pass(await ev(`XZ.Spirit.cfgMe('c0').name === '团子'`), '刷新后我的猫设定还在（spirit[cid].me 一起持久）');
    var hAfter = await ev(`XZ.Spirit.histOf('c0').length`);
    pass(hAfter >= 4, '刷新后历史账还在（' + hAfter + ' 条，含进页新落的一条）');

    console.log('\n[7] 反向对照：另一位的设定与历史不串');
    await ev(`XZ.data.contacts.push({id:'c9',name:'另一位',sign:'',avatar:'',gender:''}); XZ.touch(); 1`); await sleep(120);
    pass(await ev(`XZ.Spirit.cfg('c9').name !== '小雪' && !XZ.Spirit.cfg('c9').name`), '新联系人的精神体设定是出厂空');
    pass(await ev(`XZ.Spirit.histOf('c9').length === 0`), '新联系人的历史账是空的（按 cid 分账）');

    console.log('\n[8] 夜间与 360 窄屏：不横向溢出，设定页同样收得住');
    var dayBg = await ev(`getComputedStyle(document.querySelector('.sp-stage')).backgroundColor`);
    await ev(`XZ.data.settings.theme='night'; XZ.applyTheme(); 1`); await sleep(180);
    var nightBg = await ev(`getComputedStyle(document.querySelector('.sp-stage')).backgroundColor`);
    pass(await ev(`document.documentElement.getAttribute('data-theme')==='night'`) && dayBg !== nightBg,
      '夜间主题落到手记纸面（不是只换文字）');
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
    await sleep(180);
    pass(await ev(`(function(){var s=document.querySelector('.sp-stage').getBoundingClientRect();return document.documentElement.scrollWidth<=innerWidth+1 && s.left>=0 && s.right<=innerWidth+1;})()`),
      '360 窄屏主场不横向溢出');
    pass(await ev(`(function(){var b=document.querySelector('.sp-body');if(b)b.scrollTop=0;window.scrollTo(0,0);var r=document.querySelectorAll('.sp-read .sp-rd')[1];return !!r && r.getBoundingClientRect().bottom<=innerHeight+1;})()`),
      '360×800 首屏能看到观察记录前两则');
    await ev(`document.querySelector('[data-act=set]').click(); 1`); await sleep(220);
    pass(await ev(`(function(){var b=document.querySelector('.sheet-full .sheet-bd');return !!b && b.scrollWidth<=b.clientWidth+1 && !!document.querySelector('#spFormTa [data-role=preview]');})()`),
      '360 窄屏设定页不横向溢出，实时预览仍在');
    await ev(`XZ.closeSheet(); XZ.data.settings.theme='day'; XZ.applyTheme(); 1`);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });

    console.log('\n[8b] 物种神态名称与 SVG 微动作零件');
    pass(await ev(`(function(){var m={calm:XZ.Spirit.MOODS[0],happy:XZ.Spirit.MOODS[1],shy:XZ.Spirit.MOODS[2],'miss-you':XZ.Spirit.MOODS[3]};return XZ.Spirit.moodName('rabbit',m.calm)==='半垂耳'&&XZ.Spirit.moodName('rabbit',m.happy)==='鼻尖轻动'&&XZ.Spirit.moodName('fox',m.calm)==='半阖眼'&&XZ.Spirit.moodName('fox',m.happy)==='轻摆尾'&&XZ.Spirit.moodName('cat',m.happy)==='呼噜';})()`),
      '猫兔狐各有自己的神态名称');
    var motionBad = await ev(`(function(){
      var host=document.querySelector('#spCatWrap'),old=host.innerHTML,bad=[];
      var tails={cat:'spCatTail',rabbit:'spRabbitTail',fox:'spFoxTail'};
      var noses={cat:'none',rabbit:'spRabbitNose',fox:'spFoxNose'};
      XZ.Spirit.SPECIES.forEach(function(s){
        var cfg={coat:'#b9b8b6',eye:'#6d8b9c',pattern:'solid',species:s.k};
        host.innerHTML=XZ.Spirit.pairSVG(cfg,XZ.Spirit.MOODS[0],cfg,XZ.Spirit.MOODS[0],'same');
        var g=host.querySelector('g[data-sp="'+s.k+'"]'),ears=g.querySelectorAll('.sp-ear');
        var tail=getComputedStyle(g.querySelector('.sp-tail')).animationName;
        var nose=getComputedStyle(g.querySelector('.sp-nose')).animationName;
        if(ears.length!==2||g.querySelectorAll('.sp-eye').length!==2||!g.querySelector('.sp-nose')||tail!==tails[s.k]||nose!==noses[s.k])bad.push(s.k+'/parts');
        if(ears[1].getAttribute('transform')||ears[1].parentElement.getAttribute('transform')!=='translate(290,0) scale(-1,1)')bad.push(s.k+'/mirror');
        var a=ears[0].getBoundingClientRect(),b=ears[1].getBoundingClientRect();
        if(Math.abs((a.left+a.width/2)-(b.left+b.width/2))<5)bad.push(s.k+'/overlap '+((a.left+a.width/2)-(b.left+b.width/2)).toFixed(1));
        g.dataset.mood='happy';
        if(s.k==='rabbit'&&getComputedStyle(g.querySelector('.sp-haunch')).animationName!=='spRabbitThump')bad.push('rabbit/thump');
      });
      host.innerHTML=old;return bad;
    })()`);
    pass(Array.isArray(motionBad) && motionBad.length === 0,
      '双耳镜像独立、耳鼻尾动画分物种，亲近时兔后脚轻蹬' + (motionBad && motionBad.length ? ' → ' + JSON.stringify(motionBad) : ''));

    console.log('\n[9] 微动效：呼吸 / 摇尾 / 偏头，减少动画时停下');
    pass(await ev(`(function(){var m=document.querySelector('#spStage').dataset.mood;return ['calm','happy','shy','miss-you'].indexOf(m)>=0 && document.querySelectorAll('.sp-cat-svg .sp-tail').length===2;})()`),
      '舞台记录四种神态之一，两只动物都有独立尾巴');
    pass(await ev(`(function(){var b=getComputedStyle(document.querySelector('.sp-cat-body')).animationName;var t=getComputedStyle(document.querySelector('.sp-tail')).animationName;return b.indexOf('spBreathe')>=0 && /sp(TailSway|CatTail|RabbitTail|FoxTail)/.test(t);})()`),
      '身体轻呼吸、尾巴按物种慢摆已接入');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await sleep(120);
    pass(await ev(`(function(){var sels=['.sp-cat-body','.sp-tail','.sp-eye','.sp-ear','.sp-nose','.sp-haunch'];return sels.every(function(s){var e=document.querySelector(s);return !e||getComputedStyle(e).animationName==='none';});})()`),
      '系统减少动画时呼吸、摇尾和耳鼻后脚全部停止');
    await send('Emulation.setEmulatedMedia', { features: [] });

    console.log('\n控制台异常：' + errs.length);
    if (errs.length) errs.slice(0, 5).forEach(e => console.log('  ! ' + e.slice(0, 200)));
    pass(errs.length === 0, '无 JS 异常');
    console.log('\n==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    ws.close();
    chrome.kill('SIGKILL');
    if (server) server.close();
    /* 探针 profile 自清理：这些 Chrome 目录每个几十 MB，不删会在 TEMP 里攒到把 C 盘撑满 */
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {}
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('HARNESS ERROR', e && e.stack || e);
    try { chrome.kill('SIGKILL'); } catch (_) {}
    try { if (server) server.close(); } catch (_) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {}
    process.exit(2);
  }
})();
