/* 「发现新版本」在缺样式时不再排进正文流（2026-12-03 · vivo X100s / 永恒浏览器）
   ① 源码：兜底样式只在 `.xz-upd` 没生效时注入（都挂在 html.xz-upd-fb 下），
      paint() 里先挂兜底再亮出来，规则齐全时连 <style> 都不建；
   ② 正常样式：遮罩 fixed、圆环 21px、没有兜底类、没有兜底 <style>；
   ③ 旧壳 CSS（把 .xz-upd 规则连 @media 里的一起剥掉）：遮罩仍 fixed、
      整块不进正文流（页面不再多出 643px 可滚区）、圆环不再是整屏宽、
      面板落在视口内、「稍后」点得到；
   ③b 半套 CSS（只丢 .xz-upd-badge / svg 两条）：也判成没到、圆环回到 21px；
   ④ 键盘档（可视高 500）：面板仍在视口内、仍 fixed；
   ⑤ 反向对照：摘掉兜底类与 <style>，遮罩退回 static、页面立刻多出可滚区
      ——证明这条兜底确实是必需的，不是摆设；
   ⑥ 零异常。
   自起 HTTP 服务（8973），/version.json 由本脚本按场景改写。
   ⚠ 用户那台是「新 JS + 旧 CSS」的壳缓存混住：这里剥规则就是复刻那份旧 CSS。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8973, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-updfb-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LOCAL = (fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8').match(/\bXZ\.VERSION\s*=\s*(['"])(.*?)\1/) || [])[2];
function bump(v, n) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || ''));
  return m ? m[1] + '.' + m[2] + '.' + (+m[3] + n) : v;
}
const V1 = bump(LOCAL, 1), V2 = bump(LOCAL, 2), V3 = bump(LOCAL, 3);
let REMOTE = { ver: V1, date: '2026-12-03' };

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

console.log('[1] 源码口径');
const uc = read('js/update-check.js');
chk('有兜底样式常量（FB_CSS）', /var FB_CSS\s*=/.test(uc));
chk('兜底规则全部收在 html.xz-upd-fb 下', /html\.xz-upd-fb \.xz-upd\{position:fixed/.test(uc) && /html\.xz-upd-fb \.xz-upd\[hidden\]\{display:none!important\}/.test(uc));
chk('paint() 里先挂兜底、再亮出来', /ensureFallback\(m\);[\s\S]{0,400}?m\.hidden\s*=\s*false/.test(uc));
chk('缺样式判定同时看 fixed 与圆环宽度', /position !== 'fixed'/.test(uc) && /\.xz-upd-badge svg/.test(uc) && /pxw\(/.test(uc) && /styleLive\(el\)/.test(uc));
chk('注入前先查 #xzUpdFb（只建一份）', /document\.getElementById\(FB_ID\)/.test(uc));
chk('兜底里圆环是 21px、不是整屏宽', /\.xz-upd-badge svg\{width:21px;height:21px\}/.test(uc));
chk('真样式回来时摘掉兜底类', /classList\.remove\('xz-upd-fb'\)/.test(uc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (/\/version\.json$/.test(u.pathname)) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(REMOTE));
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
    const closeHello = async () => {
      await waitFor(`!!document.querySelector('.hello, .hello-ok')`, 12000);
      for (let i = 0; i < 20; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return !document.querySelector('.hello');})()`);
        if (gone) return true;
        await sleep(250);
      }
      return false;
    };
    const open = async (q) => {
      await send('Page.navigate', { url: BASE + '?_g=' + q + '_' + Date.now() });
      await sleep(1100);
      await waitFor('!!(window.XZ && XZ.updateCheck && document.body && document.body.dataset.view)', 12000);
      await closeHello();
      /* 「找到更早的备份」这类确认框也占 busy() */
      for (let i = 0; i < 12; i++) {
        const has = await ev(`!!document.querySelector('.confirm')`);
        if (!has) break;
        await ev(`(function(){var c=document.querySelector('.confirm');if(!c)return;var b=c.querySelector('button');if(b)b.click();})()`);
        await sleep(220);
      }
    };
    const pop = () => ev(`(function(){
      var m=document.getElementById('xzUpd'); if(!m) return null;
      var p=m.querySelector('.xz-upd-panel'), svg=m.querySelector('svg'), go=m.querySelector('[data-upd="go"]');
      var r=m.getBoundingClientRect(), pr=p.getBoundingClientRect(), sr=svg.getBoundingClientRect(), gr=go.getBoundingClientRect();
      var cs=getComputedStyle(m);
      return { hidden:m.hidden, pos:cs.position, display:cs.display,
        vw:innerWidth, vh:innerHeight, docH:document.documentElement.scrollHeight,
        maskTop:Math.round(r.top), maskH:Math.round(r.height),
        panelTop:Math.round(pr.top), panelBottom:Math.round(pr.bottom), panelW:Math.round(pr.width),
        svgW:Math.round(sr.width), svgH:Math.round(sr.height),
        goTop:Math.round(gr.top), goBottom:Math.round(gr.bottom),
        fbClass:document.documentElement.classList.contains('xz-upd-fb'),
        fbStyle:!!document.getElementById('xzUpdFb') };
    })()`);
    const waitShown = (v) => waitFor(`(function(){
      var m=document.getElementById('xzUpd');
      return !!(m && !m.hidden && getComputedStyle(m).display!=='none');
    })()`, 8000);

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await send('Page.navigate', { url: BASE + '?_boot=1' });
    await sleep(700);

    console.log('[2] 样式齐全：不注入兜底');
    REMOTE = { ver: V1, date: '2026-12-03' };
    await open('normal');
    await ev(`localStorage.removeItem('xz-upd-skip')`);
    await ev(`XZ.updateCheck.show('${V1}')`);
    chk('提醒真的弹出', !!(await waitShown(V1)), await pop());
    const n = await pop();
    chk('遮罩是 fixed、铺满视口', n && n.pos === 'fixed' && n.maskTop <= 0 && n.maskH >= n.vh, n);
    chk('圆环 21px（不是整屏宽）', n && n.svgW === 21 && n.svgH === 21, n);
    chk('没有兜底类、没有兜底 <style>', n && !n.fbClass && !n.fbStyle, n);
    chk('页面没被撑高（不产生可滚区）', n && n.docH <= n.vh + 2, n);

    console.log('[3] 旧壳 CSS（剥掉 .xz-upd 规则）：仍是一张浮层');
    await ev(`document.querySelector('#xzUpd [data-upd="later"]').click()`);
    await sleep(250);
    await ev(`localStorage.removeItem('xz-upd-skip')`);
    /* 连 @media 里的 .xz-upd 规则一起剥：复刻「muse-views.css 停在提醒出现之前」 */
    const removed = await ev(`(function(){
      var n=0;
      function walk(sheet){
        var ss; try{ ss=sheet.cssRules; }catch(e){ return; }
        if(!ss) return;
        for(var i=ss.length-1;i>=0;i--){
          var r=ss[i];
          if(r.selectorText && r.selectorText.indexOf('.xz-upd')>=0){ sheet.deleteRule(i); n++; continue; }
          if(r.cssRules){ try{ for(var j=r.cssRules.length-1;j>=0;j--){ var q=r.cssRules[j]; if(q.selectorText && q.selectorText.indexOf('.xz-upd')>=0){ r.deleteRule(j); n++; } } }catch(e){} }
        }
      }
      [].forEach.call(document.styleSheets, function(s){ try{ walk(s); }catch(e){} });
      return n;
    })()`);
    chk('规则被剥掉了（前置）', removed >= 10, removed);
    await ev(`XZ.updateCheck.show('${V2}')`);
    chk('旧 CSS 下也弹得出来', !!(await waitShown(V2)), await pop());
    const f = await pop();
    chk('遮罩仍是 fixed', f && f.pos === 'fixed', f);
    chk('兜底类与兜底 <style> 都挂上了', f && f.fbClass && f.fbStyle, f);
    chk('圆环回到 21px，不再整屏宽', f && f.svgW === 21 && f.svgH === 21, f);
    chk('整块不进正文流（页面不再多出 643px）', f && f.docH <= f.vh + 2, f);
    chk('面板落在视口内（上下都看得见）', f && f.panelTop >= 0 && f.panelBottom <= f.vh, f);
    chk('「立即刷新」在视口内点得到', f && f.goTop >= 0 && f.goBottom <= f.vh, f);

    console.log('[3b] 半套 CSS（只丢圆环那两条）：也算没到');
    await open('halfcss');   /* 整页重载，真 CSS 回来；V1 已点过稍后，不弹 */
    await ev(`localStorage.removeItem('xz-upd-skip')`);
    const half = await ev(`(function(){
      var n=0;
      function walk(sheet){
        var ss; try{ ss=sheet.cssRules; }catch(e){ return; }
        if(!ss) return;
        for(var i=ss.length-1;i>=0;i--){
          var r=ss[i];
          if(r.selectorText && /^\\.xz-upd-badge( svg)?$/.test(r.selectorText)){ sheet.deleteRule(i); n++; continue; }
          if(r.cssRules){ try{ for(var j=r.cssRules.length-1;j>=0;j--){ var q=r.cssRules[j]; if(q.selectorText && /^\\.xz-upd-badge( svg)?$/.test(q.selectorText)){ r.deleteRule(j); n++; } } }catch(e){} }
        }
      }
      [].forEach.call(document.styleSheets, function(s){ try{ walk(s); }catch(e){} });
      return n;
    })()`);
    chk('圆环规则被单独剥掉（前置）', half >= 1, half);
    await ev(`XZ.updateCheck.show('${V3}')`);
    chk('半套 CSS 下也弹得出来', !!(await waitShown(V3)), await pop());
    const h = await pop();
    chk('半套 CSS 也挂兜底、圆环回到 21px', h && h.fbClass && h.svgW === 21, h);

    console.log('[4] 键盘档（可视高 500）：仍在视口内');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 500, deviceScaleFactor: 2, mobile: true });
    await sleep(600);
    const k = await pop();
    chk('键盘档仍 fixed、仍在视口内', k && k.pos === 'fixed' && k.panelTop >= 0, k);
    chk('键盘档页面没被撑出可滚区', k && k.docH <= k.vh + 2, k);
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 2, mobile: true });
    await sleep(500);

    console.log('[5] 反向对照：摘掉兜底，立刻退回正文流');
    /* 先把这个页面剩下的 .xz-upd 规则也剥完（[3b] 只剥了圆环那两条），再摘兜底 */
    await ev(`(function(){
      function walk(sheet){
        var ss; try{ ss=sheet.cssRules; }catch(e){ return; }
        if(!ss) return;
        for(var i=ss.length-1;i>=0;i--){
          var r=ss[i];
          if(r.selectorText && r.selectorText.indexOf('.xz-upd')>=0){ sheet.deleteRule(i); continue; }
          if(r.cssRules){ try{ for(var j=r.cssRules.length-1;j>=0;j--){ var q=r.cssRules[j]; if(q.selectorText && q.selectorText.indexOf('.xz-upd')>=0){ r.deleteRule(j); } } }catch(e){} }
        }
      }
      [].forEach.call(document.styleSheets, function(s){ try{ walk(s); }catch(e){} });
    })()`);
    await ev(`(function(){
      var s=document.getElementById('xzUpdFb');
      window.__fbText = s ? s.textContent : '';
      if(s) s.remove();
      document.documentElement.classList.remove('xz-upd-fb');
    })()`);
    await sleep(250);
    const old = await pop();
    chk('没有兜底时遮罩退回 static', old && old.pos === 'static', old);
    chk('没有兜底时页面被撑高（正是「一闪而过」的来路）', old && old.docH > old.vh + 400, old);

    console.log('[6] 真点「稍后」：收起并记住这一版');
    /* 把兜底按原位装回去（与 ensureFallback 注入的那份同一份文本），再真点一次 */
    await ev(`(function(){
      var s=document.createElement('style'); s.id='xzUpdFb';
      s.textContent=window.__fbText || '';
      document.head.appendChild(s);
      document.documentElement.classList.add('xz-upd-fb');
    })()`);
    await sleep(200);
    await ev(`document.querySelector('#xzUpd [data-upd="later"]').click()`);
    await sleep(300);
    const after = await pop();
    chk('点稍后收起', !!(after && after.hidden), after);
    const saved = await ev('localStorage.getItem("xz-upd-skip")');
    chk('记住这一版（xz-upd-skip）', saved === V3 || saved === V2 || saved === V1, { saved, V1, V2, V3 });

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
