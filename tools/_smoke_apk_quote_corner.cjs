/* ===========================================================
   _smoke_apk_quote_corner.cjs — APK 三处：问卷整页不再椭圆 · 我的视频头像完整 ·
   长按气泡不再被 WebView 抢走（2026-12-09，小米 13 / 红米 K80 Pro）
   用户（小米 13 · APK）：
     ① 「问卷圆形背景缺角」——#surveyPanel.svy-full 写了 border-radius:999px，
        整页 393×852 被钳成 rx≈196 的大圆，四角露出聊天页；
     ② 「视频通话，我的头像显示不完整」——.call-me-face 只给 SVG 写了 58%，
        真头像 <img> 没有任何尺寸规则，按自身像素铺进 62×84 再被 overflow:hidden 裁；
     ③ 「长按气泡没有引用」（红米 K80 Pro 同报，浏览器正常）——Android WebView
        不认 -webkit-user-select:none / -webkit-touch-callout:none，长按先起系统
        选词条并派 pointercancel，把站内 holdPress 的 500ms 菜单掐断。
   守这些：
     A 源码：问卷整页圆角 0；.call-me-face img 满窗 contain；
        XzWebView.tameLongPress 只放 EDIT_TEXT_TYPE，主 WebView 与浮窗都接上。
     B 运行期：问卷整页圆角 0、左上角点得到面板；反向注回 999px 立刻点不到。
     C 运行期：视频通话里「我」的小窗 img 铺满、object-fit:contain。
   跑法：node tools/_smoke_apk_quote_corner.cjs     （加 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apkqc-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[A] 源码');
const cssV = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const xw = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzWebView.java'), 'utf8');
const ma = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
const cf = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
ok('问卷整页圆角归零（不再 999px）',
  /#surveyPanel\.svy-full\{[^}]*border-radius:0\b/.test(cssV) && !/#surveyPanel\.svy-full\{[^}]*border-radius:999/.test(cssV));
ok('「我」的视频头像有满窗尺寸（img 100% + contain）',
  /\.call-me-face img\{[^}]*width:100%[^}]*height:100%[^}]*object-fit:contain/.test(cssV));
ok('长按修复只在非编辑区生效（EDIT_TEXT_TYPE 放行）',
  /static void tameLongPress\(WebView wv\)/.test(xw) &&
  /type != WebView\.HitTestResult\.EDIT_TEXT_TYPE/.test(xw));
ok('主 WebView 接了 tameLongPress', /XzWebView\.tameLongPress\(webView\)/.test(ma));
ok('浮窗 WebView 也接了 tameLongPress', /XzWebView\.tameLongPress\(webView\)/.test(cf));
ok('旧的「只吞图片长按」监听已撤掉',
  !/return type == WebView\.HitTestResult\.IMAGE_TYPE/.test(ma));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error('JS ' + JSON.stringify(m.result.exceptionDetails.text));
      return m.result && m.result.result && m.result.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
    const URLX = 'http://127.0.0.1:' + PORT + '/index.html';
    await send('Page.navigate', { url: URLX + '?_t=' + Date.now() + '#/home' });
    await sleep(1600);
    await ev(`(function(){ var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      raw.contacts=[{id:'c0',name:'啥鸟',sign:'',avatar:'',status:''}]; raw.activeChat='c0';
      localStorage.setItem('xuzika-v1', JSON.stringify(raw)); return 1; })()`);
    await send('Page.navigate', { url: URLX + '?_t=' + Date.now() + '#/home' });
    await sleep(1800);
    await ev(`(function(){ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); });
      try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){} return 1; })()`);
    await sleep(500);

    console.log('\n[B] 问卷整页');
    await ev(`(function(){ document.querySelectorAll('.hello,.hello-ov,.ov.hello').forEach(function(e){ e.remove(); });
      try { XZ.Survey.open(); } catch(e) { return 'ERR '+e.message; } return 1; })()`);
    await sleep(700);
    const sv = await ev(`(function(){
      var p=document.querySelector('#surveyPanel.svy-full'); if(!p) return null;
      var cs=getComputedStyle(p), r=p.getBoundingClientRect();
      var e=document.elementFromPoint(2,2);
      return { radius: cs.borderTopLeftRadius, w: Math.round(r.width), h: Math.round(r.height),
        cornerHit: e ? (p===e || p.contains(e) ? 'panel' : (e.className||e.tagName)) : 'none' };
    })()`);
    ok('问卷整页面板画出来了', !!sv, sv);
    if (sv) {
      ok('四角不再是椭圆（border-radius 0）', parseFloat(sv.radius) === 0, sv.radius);
      ok('左上角点得到面板（不是底下聊天页）', sv.cornerHit === 'panel', sv.cornerHit);
      await ev(`(function(){ var st=document.createElement('style'); st.id='svyBug';
        st.textContent='#surveyPanel.svy-full{border-radius:999px!important}'; document.head.appendChild(st); return 1; })()`);
      await sleep(150);
      const sv2 = await ev(`(function(){ var p=document.querySelector('#surveyPanel.svy-full');
        var e=document.elementFromPoint(2,2);
        return e ? (p===e || p.contains(e) ? 'panel' : (e.className||e.tagName)) : 'none'; })()`);
      ok('反向对照：注回 999px 后左上角点不到面板', sv2 !== 'panel', sv2);
      await ev(`(function(){ var st=document.getElementById('svyBug'); if(st) st.remove(); try{ XZ.Survey.close(); }catch(e){} return 1; })()`);
    }

    console.log('\n[C] 视频通话「我」的小窗');
    const me = await ev(`(function(){
      var c = XZ.data.contacts[0];
      /* 1×1 的透明 PNG 不够看比例：用一段 8×8 的方块 PNG dataURL；尺寸只用来验证是否铺满 */
      var px='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFElEQVR42mP8z8AARMAgYKSAAAMAAgAB9HFkpgAAAABJRU5ErkJggg==';
      c.me = c.me || {}; c.me.avatar = px;
      try { XZ.callSet({ answerProb: 100, rejectProb: 0, missProb: 0, busyProb: 0, chatMode: 'decor', talkEnable: false, incomingEnable: false, ringMin: 1, ringMax: 1 }); } catch(e) {}
      try { XZ.openCall(); } catch(e) { return 'ERR '+e.message; }
      return 1; })()`);
    ok('通话层开出来了', me === 1, me);
    /* 先等接通（answerProb=100、振铃 1 秒），再接视频——没接通时切档键还不认 */
    for (let i = 0; i < 50 && !await ev(`(function(){ var o=document.querySelector('.call-ov'); return !!o && o.dataset.state === 'connected'; })()`); i++) await sleep(120);
    await ev(`(function(){ var b=document.querySelector('.call-ov [data-act="vsw"]'); if(b) b.click(); return !!b; })()`);
    await sleep(900);
    const cm = await ev(`(function(){
      var ov=document.querySelector('.call-ov'); if(!ov) return 'NO CALL';
      var box=ov.querySelector('.call-me'); var img=box?box.querySelector('img'):null;
      if(!box) return 'NO .call-me';
      var br=box.getBoundingClientRect();
      if(!img) return 'NO IMG';
      var ir=img.getBoundingClientRect(), cs=getComputedStyle(img);
      return { kind: ov.dataset.kind, bw: Math.round(br.width), bh: Math.round(br.height),
        iw: Math.round(ir.width), ih: Math.round(ir.height), fit: cs.objectFit };
    })()`);
    ok('视频通话里「我」的小窗有真头像', cm && cm.kind === 'video' && cm.iw > 0, cm);
    if (cm && cm.iw > 0) {
      ok('头像铺满小窗（不再是自身像素）',
        Math.abs(cm.iw - cm.bw) <= 2 && Math.abs(cm.ih - cm.bh) <= 2, [cm.iw, cm.ih, cm.bw, cm.bh]);
      ok('用 contain（整张头像都看得见）', cm.fit === 'contain', cm.fit);
    }
    await ev(`(function(){ var b=document.querySelector('.call-ov [data-act="end"]'); if(b) b.click(); return !!b; })()`);
    await sleep(400);

    console.log('\n[D] 控制台');
    ok('零异常', errs.length === 0, errs.slice(0, 3));
    const sc = await send('Page.captureScreenshot', { format: 'png' });
    if (sc.result && sc.result.data) {
      const dir = path.join(ROOT, '_shots', 'probe');
      try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
      fs.writeFileSync(path.join(dir, 'apk_quote_corner_393.png'), Buffer.from(sc.result.data, 'base64'));
      console.log('  截图：_shots/probe/apk_quote_corner_393.png');
    }
  } catch (e) {
    fail++;
    console.log('  FAIL  异常：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL\n');
  process.exit(fail ? 1 : 0);
})();
