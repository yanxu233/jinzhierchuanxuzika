/* 自动浮层的几何兜底（2026-12-03 · 「发现新版本」闪圆环的同族）
   背景：壳缓存把 css/muse-views.css 留在功能之前时（新 JS ＋ 旧 CSS），
   自己会冒出来的整屏浮层会退回正文流、排在 .app 底下；键盘一开一收
   把它们带进视野又带走，读作「闪一下」。
   index.html 里那块 <style id="xz-ov-geo"> 只托住「还是浮层」：
     ① 写在四条 <link> 之前，样式齐全时被后面的规则逐条盖掉；
     ② 覆盖公告卡／内测门／休息闸／看大图这四张自动或半自动的浮层；
     ③ 不画卡片内部，也不给 .hello 补底色（它本来就是透明底）。
   量具：
   [1] 结构与源码：块在、位置在 <link> 之前、四类都在、有 [hidden]、hello 无底色；
   [2] 样式齐全：四类仍按原设计（hello 110/透明/pointer-events:none，gate 150，
       care-rest 970，wf-light 90），页面不被撑高；
   [3] 旧 CSS（把这四类的规则连 @media 一起剥掉，保留 index.html 那块）：
       仍是 fixed、页面不高出视口、gate/care-rest/wf-light 有底色；
   [4] 反向对照：连 index.html 那块一起摘 → 退回 static、页面被撑高；
   [5] 零异常。
   自起 HTTP 服务（8977）。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8977, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ovgeo-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

console.log('[1] 结构口径');
const html = read('index.html');
const geoAt = html.indexOf('id="xz-ov-geo"');
const linkAt = html.indexOf('css/themes.css?v=');
chk('index.html 有几何兜底块', geoAt > 0);
chk('兜底块写在四条 <link> 之前', geoAt > 0 && linkAt > geoAt, { geoAt, linkAt });
const geo = (html.match(/<style id="xz-ov-geo">([\s\S]*?)<\/style>/) || [])[1] || '';
chk('四类浮层都收到', /\.hello,\.gate,\.care-rest,\.wf-light\{/.test(geo), geo.slice(0, 80));
chk('四类都在 [hidden] 时收起', /\[hidden\]\{display:none!important\}/.test(geo));
chk('托住 fixed/铺满/居中', /position:fixed/.test(geo) && /left:0;top:0;right:0;bottom:0/.test(geo) && /align-items:center/.test(geo));
chk('不给 .hello 补底色（透明底是它的设计）', !/\.hello\{[^}]*background/.test(geo));
chk('外围 CSS 仍各自定义 z-index', read('css/muse-views.css').indexOf('.hello{') > 0 && read('css/muse-views.css').indexOf('.care-rest{') > 0);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (/\/version\.json$/.test(u.pathname)) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ver: '0.0.1', date: '2026-12-03' }));
    return;
  }
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p === '') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });

  let ws;
  const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (evt) => {
      const m = JSON.parse(evt.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, timeout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (timeout || 9000)) {
        try { const v = await ev(expr); if (v) return v; } catch (e) {}
        await sleep(200);
      }
      return null;
    };
    const probe = () => ev(`(function(){
      var names=['hello','gate','care-rest','wf-light'], out={};
      var host=document.getElementById('xz-ov-probe');
      if(!host){ host=document.createElement('div'); host.id='xz-ov-probe'; document.body.appendChild(host); }
      host.innerHTML='';
      names.forEach(function(n){ var d=document.createElement('div'); d.className=n; d.id='xz-ov-'+n;
        /* 塞一点内容：真实浮层不是空盒子；退回正文流时它会撑高页面（反向对照要量这个） */
        d.innerHTML='<div style="height:600px">探针</div>'; host.appendChild(d); });
      names.forEach(function(n){
        var d=document.getElementById('xz-ov-'+n), cs=getComputedStyle(d), r=d.getBoundingClientRect();
        out[n]={pos:cs.position,z:cs.zIndex,bg:cs.backgroundColor,pe:cs.pointerEvents,
          top:Math.round(r.top),left:Math.round(r.left),w:Math.round(r.width),h:Math.round(r.height)};
      });
      out.doc={vh:innerHeight,docH:document.documentElement.scrollHeight};
      return out;
    })()`);
    /* 只剥 <link> 进来的四类规则；index.html 那块（ownerNode.id=xz-ov-geo）留着 */
    const stripCss = (alsoGeo) => ev(`(function(){
      var n=0, test=/^\\.(hello|gate|care-rest|wf-light)(\\b|[.:\\[, ])/;
      function walk(sheet){
        var ss; try{ ss=sheet.cssRules; }catch(e){ return; }
        if(!ss) return;
        for(var i=ss.length-1;i>=0;i--){
          var r=ss[i];
          if(r.selectorText && test.test(r.selectorText)){ sheet.deleteRule(i); n++; continue; }
          if(r.cssRules){ try{ for(var j=r.cssRules.length-1;j>=0;j--){ var q=r.cssRules[j]; if(q.selectorText && test.test(q.selectorText)){ r.deleteRule(j); n++; } } }catch(e){} }
        }
      }
      [].forEach.call(document.styleSheets, function(s){
        var own=s.ownerNode; if(!own) return;
        var isGeo = own.id==='xz-ov-geo';
        if(isGeo && !${alsoGeo ? 'true' : 'false'}) return;
        try{ walk(s); }catch(e){}
      });
      if(${alsoGeo ? 'true' : 'false'}){ var g=document.getElementById('xz-ov-geo'); if(g) g.remove(); }
      return n;
    })()`);

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_ovgeo=1' });
    await sleep(1200);
    await waitFor('!!(window.XZ && document.body && document.body.dataset.view)', 12000);
    await sleep(800);

    console.log('[2] 样式齐全：按原设计');
    const ok = await probe();
    chk('hello fixed / z110 / 透明底 / 不接指针',
      ok.hello.pos === 'fixed' && ok.hello.z === '110' && ok.hello.bg === 'rgba(0, 0, 0, 0)' && ok.hello.pe === 'none', ok.hello);
    chk('gate fixed / z150 / 有底', ok.gate.pos === 'fixed' && ok.gate.z === '150' && ok.gate.bg !== 'rgba(0, 0, 0, 0)', ok.gate);
    chk('care-rest fixed / z970 / 有底', ok['care-rest'].pos === 'fixed' && ok['care-rest'].z === '970' && ok['care-rest'].bg !== 'rgba(0, 0, 0, 0)', ok['care-rest']);
    chk('wf-light fixed / z90 / 有底', ok['wf-light'].pos === 'fixed' && ok['wf-light'].z === '90' && ok['wf-light'].bg !== 'rgba(0, 0, 0, 0)', ok['wf-light']);
    chk('页面没被这些浮层撑高', ok.doc.docH <= ok.doc.vh + 2, ok.doc);

    console.log('[3] 旧 CSS（剥掉四类规则）：仍是浮层');
    const removed = await stripCss(false);
    chk('规则被剥掉了（前置）', removed >= 10, removed);
    const old = await probe();
    chk('hello 仍 fixed、仍透明底', old.hello.pos === 'fixed' && old.hello.bg === 'rgba(0, 0, 0, 0)', old.hello);
    chk('gate 仍 fixed 且有底', old.gate.pos === 'fixed' && old.gate.bg !== 'rgba(0, 0, 0, 0)', old.gate);
    chk('care-rest 仍 fixed 且有底', old['care-rest'].pos === 'fixed' && old['care-rest'].bg !== 'rgba(0, 0, 0, 0)', old['care-rest']);
    chk('wf-light 仍 fixed 且有底', old['wf-light'].pos === 'fixed' && old['wf-light'].bg !== 'rgba(0, 0, 0, 0)', old['wf-light']);
    chk('页面没被撑出可滚区', old.doc.docH <= old.doc.vh + 2, old.doc);

    console.log('[4] 反向对照：连 index.html 那块一起摘');
    await stripCss(true);
    const none = await probe();
    chk('没有兜底时退回 static', none.hello.pos === 'static' && none['care-rest'].pos === 'static', none);
    chk('没有兜底时页面被撑高（正是「闪一下」的来路）', none.doc.docH > none.doc.vh + 400, none.doc);

    chk('零异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 探针异常：' + (e && e.message || e));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    server.close();
    console.log('\n结果：' + pass + '/' + fail);
    process.exitCode = fail ? 1 : 0;
  }
})();
