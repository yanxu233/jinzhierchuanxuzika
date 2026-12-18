/* ===========================================================
   _smoke_text_zoom.cjs — 系统字体放大后「字压字」量具（2026-12-03）
   用户（Nova13 · APK）：「部分页面上字挤一块重叠」「没有调整过文字大小，默认就有这个问题」。
   两处：抽屉行尾小字（有新信／N 张）压住副标；出题卷「＋ 配图」那行第二行画到
   「03 答案」标题上。根子是绝对定位／固定高度按设计字级算的盒子，字一大就叠。

   守这些：
     A 源码：v289 两条（.dw-rowinfo 回流程、.ask-img-add 用 min-height）在，且排在旧规则之后
     B 360×873 真 CDP，按 textZoom 把每个元素字号乘 1.35：
        · 抽屉：副标与行尾小字不相交、小字仍在行内且箭头还在它右边
        · 出题卷：配图行长高（>20px）、内容不外溢、整枚落在 03 标题之上
     C 反向对照：现场把两条改回旧样子（absolute / height:20px），判据必须变红
     D 正常字级：抽屉行高不变（63 上下）、小字与副标不相交
   跑法：node tools/_smoke_text_zoom.cjs   （自起 8894；SHOT=1 落图）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8894, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-txtzoom-smoke-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'text_zoom');
const SHOT = process.env.SHOT === '1';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=400,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (n) => {
      if (!SHOT) return;
      await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1;})()`);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');

    /* ---------- A 源码 ---------- */
    console.log('\nA. 源码');
    const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
    const i289 = css.indexOf('v289 · 系统字体放大后不再「字压字」');
    ok('v289 段在', i289 > 0);
    const tail = i289 > 0 ? css.slice(i289) : '';
    ok('v289 把 .dw-rowinfo 收回流程', /\.dw-rowinfo\{[\s\S]{0,120}position:static/.test(tail));
    ok('v289 把 .ask-img-add 改成 min-height', /\.ask-img-add\{height:auto;min-height:20px/.test(tail));
    const i118 = css.indexOf('.dw-rowinfo{');
    ok('v289 排在 v118 旧规则之后（后写的才压得住）', i118 > 0 && i289 > i118);
    ok('旧 .ask-img-add 的 flex-wrap 仍在（折行是它的本意）', /\.ask-img-add\{[\s\S]{0,160}flex-wrap:wrap/.test(css));

    /* ---------- 工具 ---------- */
    const boot = async (hash) => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + hash });
      for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view')`)) break; await sleep(150); }
      await sleep(600);
      await ev(`(function(){var b=document.querySelector('#boot');if(b)b.remove();return 1;})()`);
      for (let i = 0; i < 30; i++) {
        const c = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok'); if(b) b.click(); else h.remove(); return true;})()`);
        if (c) { await sleep(400); break; }
        await sleep(200);
      }
      /* 本机空档会弹「找到更早的自动备份」，它会压在面板上影响取景：点「再想想」关掉 */
      for (let i = 0; i < 4; i++) {
        const had = await ev(`(function(){var c=document.querySelector('.confirm'); if(!c) return false; var b=c.querySelector('[data-r="0"]'); if(b) b.click(); else c.remove(); return true;})()`);
        if (!had) break;
        await sleep(240);
      }
    };
    const zoom = (z) => ev(`(function(z){
      var all=[].slice.call(document.body.querySelectorAll('*')), vals=[];
      for(var i=0;i<all.length;i++){var e=all[i]; if(e.tagName==='SVG'||e.closest('svg'))continue;
        var cs=getComputedStyle(e); if(cs.display==='none') continue;
        var f=parseFloat(cs.fontSize)||0; if(f>0) vals.push([e,f]);}
      for(var j=0;j<vals.length;j++) vals[j][0].style.fontSize=(vals[j][1]*z)+'px';
      return vals.length;
    })(${z})`);
    const injectRowInfo = () => ev(`(function(){
      var put=function(k,t){var it=document.querySelector('.drawer-item[data-k="'+k+'"]'); if(!it) return false;
        var s=document.createElement('span'); s.className='dw-rowinfo'; s.textContent=t; it.appendChild(s); return true;};
      return put('letter','有新信') && put('cards','145 张');
    })()`);
    const drawerGeo = () => ev(`JSON.stringify((function(){
      var it=document.querySelector('.drawer-item[data-k="letter"]');
      if(!it) return null;
      var f=function(e){if(!e)return null;var r=e.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,w:r.width,h:r.height};};
      var sub=it.querySelector('.dl small'), ri=it.querySelector('.dw-rowinfo');
      var A=f(sub), B=f(ri), R=f(it);
      var inter=null;
      if(A&&B){var x=Math.min(A.r,B.r)-Math.max(A.l,B.l), y=Math.min(A.b,B.b)-Math.max(A.t,B.t);
        if(x>0&&y>0) inter={x:x,y:y,area:x*y};}
      var after=getComputedStyle(it,'::after');
      return {row:R, sub:A, ri:B, inter:inter, rowH:it.getBoundingClientRect().height,
        chevronRight: after && after.content ? (R.r - 38) : null,
        riInRow: !!(B && B.r<=R.r+0.5 && B.t>=R.t-0.5 && B.b<=R.b+0.5)};
    })())`);
    /* 02「＋ 配图」与它下面那一栏（03 答案）的标题比：重叠/溢出都看这一对；
       03「＋ 给答案配图」只看自己盒子溢不溢（它下面那栏是 04，字级再大也是滚动区的事）。 */
    const askGeo = () => ev(`JSON.stringify((function(){
      var img=document.querySelector('#askImgBtn');
      var next=document.querySelector('#askOptsBox .ask-blk-h');
      var img2=document.querySelector('#askOptImgBtn');
      var f=function(e){if(!e)return null;var r=e.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,w:r.width,h:r.height};};
      if(!img) return null;
      var I=f(img), H=next?f(next):null, B=next?f(next.querySelector('b')):null, E=next?f(next.querySelector('em')):null;
      var inter=function(A,B){if(!A||!B)return null;var x=Math.min(A.r,B.r)-Math.max(A.l,B.l), y=Math.min(A.b,B.b)-Math.max(A.t,B.t);
        return (x>0&&y>0)?{x:x,y:y,area:x*y}:null;};
      return {img:I, hdT:next?next.getBoundingClientRect().top:null, b:B, em:E,
        h:img.getBoundingClientRect().height, scroll:img.scrollHeight, client:img.clientHeight,
        overB: inter(I,B), overEm: inter(I,E),
        contentBottom: I ? I.t + img.scrollHeight : null,
        contentPastHd: !!(I && next && I.t + img.scrollHeight > next.getBoundingClientRect().top + 0.5),
        imgAboveHd: !!(I && next && I.b <= next.getBoundingClientRect().top + 0.5),
        img2: img2 ? {h:img2.getBoundingClientRect().height, scroll:img2.scrollHeight, client:img2.clientHeight} : null};
    })())`);

    /* ---------- B 1.35× ---------- */
    console.log('\nB. 360×873 · 字号 ×1.35（模拟系统字体放大）');
    await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 873, deviceScaleFactor: 2.75, mobile: true, screenWidth: 360, screenHeight: 873 });
    await boot('#/home');
    await ev(`XZ.openDrawer()`); await sleep(420);
    ok('抽屉：两枚行尾小字补进 DOM', await injectRowInfo());
    await zoom(1.35); await sleep(260);
    let d = JSON.parse(await drawerGeo());
    ok('抽屉：副标与「有新信」不相交', d && !d.inter, d && d.inter);
    ok('抽屉：小字整枚落在行内（没被挤出去）', d && d.riInRow === true);
    ok('抽屉：副标折行、行变高（>70px）', d && d.rowH > 70, d && d.rowH);
    ok('抽屉：箭头仍在行尾（小字右缘不超过内容区右缘）', d && d.ri && d.ri.r <= d.row.r - 30);
    await shot('smoke_drawer_135');

    await ev(`XZ.closeDrawer&&XZ.closeDrawer()`); await sleep(300);
    await boot('#/chuanxun'); await sleep(450);
    await ev(`(function(){var b=document.querySelector('[data-act="ask"]');if(b)b.click();return 1;})()`); await sleep(600);
    await ev(`(function(){var b=document.querySelector('#askType [data-type="choice"]'); if(b) b.click(); return 1;})()`); await sleep(260);
    await zoom(1.35); await sleep(300);
    let a = JSON.parse(await askGeo());
    ok('出题卷：配图行找到', !!a);
    ok('出题卷：配图行真的折成两行（高 > 20px）', a && a.h > 20.5, a && a.h);
    ok('出题卷：内容不外溢（scrollHeight ≤ clientHeight+1）', a && a.scroll <= a.client + 1, a && [a.scroll, a.client]);
    ok('出题卷：整枚落在「03 答案」标题之上', a && a.imgAboveHd === true, a && a.hdT);
    ok('出题卷：折下来的说明也没越过 03 标题（按 scrollHeight 算字底）', a && a.contentPastHd === false, a && [a.contentBottom, a.hdT]);
    ok('出题卷：03 那枚「给答案配图」也不外溢', a && a.img2 && a.img2.scroll <= a.img2.client + 1, a && a.img2);
    ok('出题卷：与「答案」二字不相交', a && !a.overB, a && a.overB);
    ok('出题卷：与「一行一个…」不相交', a && !a.overEm, a && a.overEm);
    await shot('smoke_ask_135');

    /* ---------- C 反向对照 ---------- */
    console.log('\nC. 反向对照：把两条改回旧样子，判据必须变红');
    await ev(`(function(){
      var s=document.createElement('style'); s.id='xz-old-rules';
      s.textContent='.drawer-list .dw-rowinfo,.dw-rowinfo{position:absolute;right:38px;top:50%;transform:translateY(-50%);margin-left:0;flex:none}'+
                    '.ask-img-add{height:20px;min-height:0}';
      document.head.appendChild(s); return 1;
    })()`);
    await sleep(260);
    a = JSON.parse(await askGeo());
    ok('旧规则下：配图行溢回 20px 盒外', a && a.scroll > a.client + 2, a && [a.scroll, a.client]);
    ok('旧规则下：配图行真的压到「03 答案」上（字底越过标题）', a && a.contentPastHd === true, a && [a.contentBottom, a.hdT]);

    await ev(`XZ.closeSheet&&XZ.closeSheet()`); await sleep(250);
    await boot('#/home'); await sleep(300);
    await ev(`XZ.openDrawer()`); await sleep(400);
    await injectRowInfo();
    await ev(`(function(){var s=document.createElement('style');s.textContent='.drawer-list .dw-rowinfo{position:absolute;right:38px;top:50%;transform:translateY(-50%)}';document.head.appendChild(s);return 1;})()`);
    await zoom(1.35); await sleep(260);
    d = JSON.parse(await drawerGeo());
    ok('旧规则下：行尾小字压进副标', d && !!d.inter && d.inter.area > 40, d && d.inter);

    /* ---------- D 正常字级 ---------- */
    console.log('\nD. 正常字级（×1）');
    await boot('#/home'); await sleep(300);
    await ev(`XZ.openDrawer()`); await sleep(400);
    await injectRowInfo();
    await sleep(200);
    d = JSON.parse(await drawerGeo());
    ok('正常字级：副标与行尾小字不相交', d && !d.inter, d && d.inter);
    ok('正常字级：行高还是 63 上下（没被改胖）', d && d.rowH > 58 && d.rowH < 70, d && d.rowH);
    ok('正常字级：小字仍是行内一枚、箭头没被顶走', d && d.riInRow === true && d.ri.r <= d.row.r - 30);
    await shot('smoke_drawer_100');

    /* ---------- 零异常 ---------- */
    const errs = await ev(`JSON.stringify(window.__xzErrs || [])`);
    ok('全程零控制台异常', !errs || errs === '[]', errs);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + '/' + fail + (fail ? '  ✗ 有红' : '  ✓ 全绿'));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
