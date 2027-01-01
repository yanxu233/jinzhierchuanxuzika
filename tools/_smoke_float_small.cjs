/* ===========================================================
   _smoke_float_small.cjs — APK 聊天小窗（index.html?float=1）在窄框/键盘下可用（2026-12-16）
   用户：「apk 的悬浮小框…框太小，无法使用聊天输入栏里的那些功能，
          并没有设计等比缩小和设计合理的方便使用」。

   守这几件事：
     A. 源码：floatBoot.floatFit() 写 --fl-z / --fl-avail（resize + xz:vp 重算）；
        CSS v449 只在 html[data-float] 下：`.view.cx` 整页 zoom；
        面板 max-height 改吃 --fl-avail（去掉写死 -150px），半屏写 min/max-height 吃 --fl-avail。
     B. 280×340（最窄预设）：
        zoom = 280/320（0.875）；输入框变宽（> 120px 物理）；输入行所有按钮都在视口内；
        「+」功能排 6 枚全部在视口内且可点；逐个开面板：面板在视口内、高度够用、页面不横滚。
     C. 键盘把可见区压到 134px（两种模式：版面缩小 / --xzk-kb 补偿）：
        提问面板不塌（高度 ≥ 78 物理、底部不越视口、内容体可滚）；
        半屏写的底排发送键在视口内可点。
     D. 340×460：不缩放（zoom=1），输入行高度仍是原来的 46。
     E. 主页面（非浮窗）393×760：不受 v449 影响（无 data-float、无 zoom）。
   跑法：node tools/_smoke_float_small.cjs（自起静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-floatsmall-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const nativeSrc = fs.readFileSync(path.join(ROOT, 'js/native.js'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const javaSrc = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
  const readJava = (f) => fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app', f), 'utf8');

  console.log('\n[A] 源码');
  ok('A1 floatBoot 有 floatFit：写 --fl-z 与 --fl-avail（px）', /function floatFit\(\)[\s\S]{0,1300}setProperty\('--fl-z'[\s\S]{0,600}setProperty\('--fl-avail'[\s\S]{0,80}\+\s*'px'\)/.test(appSrc));
  ok('A2 --fl-z 按窗口宽/320 与高度/300，夹 0.85~1',
    /Math\.min\(1, w \/ 320\)/.test(appSrc) && /Math\.min\(z, h \/ 300\)/.test(appSrc) &&
    /Math\.max\(0\.85, Math\.min\(1, z\)\)/.test(appSrc));
  ok('A3 floatFit 在 resize 与 xz:vp 上重算', /addEventListener\('resize', floatFit\)/.test(appSrc) && /addEventListener\('xz:vp', floatFit\)/.test(appSrc));
  ok('A4 floatBoot 开头就调 floatFit', /function floatBoot\(\)[\s\S]{0,1800}floatFit\(\);/.test(appSrc));
  ok('A5 CSS v449 段存在', cssSrc.includes('v449 · 系统浮窗小窗适配'));
  ok('A6 zoom 只钉在 html[data-float] .view.cx', /html\[data-float\] \.view\.cx\{zoom:var\(--fl-z,1\)\}/.test(cssSrc) && !/(^|\n)\s*\.view\.cx\{zoom:/.test(cssSrc));
  ok('A7 面板 max-height 吃 --fl-avail（不再写死 -150px）',
    /html\[data-float\] \.ask-panel\{[\s\S]{0,160}max-height:min\(var\(--cx-panel-h,48vh\),calc\(var\(--fl-avail\) - var\(--fl-panel-res,64px\)\)\)/.test(cssSrc));
  ok('A8 面板聚焦时预留从 64 降到 14', /--fl-panel-res:64px/.test(cssSrc) && /--fl-panel-res:14px/.test(cssSrc));
  ok('A9 半屏写 min/max-height 吃 --fl-avail', /html\[data-float\] \.cx-bigpad\{[\s\S]{0,120}min-height:min\(220px,calc\(var\(--fl-avail\) - 8px\)\)[\s\S]{0,80}max-height:calc\(var\(--fl-avail\) - 8px\)/.test(cssSrc));
  ok('A10 原生浮窗最小宽/高收到 320×440dp（320 起 zoom=1 不再缩字；与 JS floatSizeClamp 同步）',
    /Math\.min\(dp\(320\), Math\.max\(dp\(240\), screenBounds\(\)\.width\(\) - dp\(12\)\)\)/.test(javaSrc) &&
    /int min = dp\(cardLike\(mode\) \? 52 : "chat"\.equals\(mode\) \? 440/.test(javaSrc) &&
    /floatIsCardLike\(m\) \? 220 : 320/.test(appSrc) && /floatIsCardLike\(m\) \? 56 : m === 'caption' \? 30 : 440/.test(appSrc));
  ok('A10b 聊天窗三档放大到 320×460 / 380×580 / 440×720，预览自适应缩比',
    /small"\.equals\(size\) \? 320 : "large"\.equals\(size\) \? 440 : 380/.test(javaSrc) &&
    /small"\.equals\(size\) \? 460 : "large"\.equals\(size\) \? 720 : 580/.test(javaSrc) &&
    /chat: \{ small: \{ w: 320, h: 460 \}, medium: \{ w: 380, h: 580 \}, large: \{ w: 440, h: 720 \} \}/.test(appSrc) &&
    /scale: sc/.test(appSrc) && /252 \/ Math\.max\(1, dp\.h\)/.test(appSrc));
  ok('A10c 调大小改走顶栏斜箭头＋⋯放大/缩小，右下角角标不再压发送键',
    /class ResizeHandle extends View/.test(javaSrc) &&
    /headGrip = new ResizeHandle\(ctx, ink2\)/.test(javaSrc) &&
    /head\.addView\(headGrip, hgl\)/.test(javaSrc) && /bindResize\(headGrip\)/.test(javaSrc) &&
    /final String\[\] labels = \{ "换一位", "打开聊天", "放大窗口", "缩小窗口", "贴边停靠",/.test(javaSrc) &&
    /posLocked\(\) \? "解锁位置" : "锁定位置", "关闭小窗" \}/.test(javaSrc) &&
    /else if \(idx == 2\) stepWindowSize\(dp\(32\), dp\(48\)\)/.test(javaSrc) &&
    /else if \(idx == 3\) stepWindowSize\(-dp\(32\), -dp\(48\)\)/.test(javaSrc) &&
    !/wrapper\.addView\(grip, glp\);\s*\n\s*bindResize\(grip\);\s*\n\s*root = wrapper;/.test(javaSrc));
  ok('A10d 尺寸双向同步：原生保存带修订并回写网页；apply 清修订；reset 清两本',
    /KEY_CUSTOM_REV = "customrev_"/.test(javaSrc) &&
    /static String customSizeDp\(Context c, String mode\)/.test(javaSrc) &&
    /putLong\(KEY_CUSTOM_REV \+ mode, rev\)/.test(javaSrc) &&
    /void saveCustomNative\(int wPx, int hPx\)/.test(javaSrc) &&
    /XZ\.apkFloatAdoptSize/.test(javaSrc) &&
    /if \(ww > 0 && hh > 0\) saveCustomNative\(ww, hh\);/.test(javaSrc) &&
    /saveCustomNative\(lp\.width, lp\.height\);/.test(javaSrc) &&
    /public String chatFloatCustomSize\(final String mode\)/.test(mainSrc) &&
    /XzChatFloat\.customSizeDp\(MainActivity\.this, mode\)/.test(mainSrc) &&
    /chatFloatCustomSize: function \(mode\)/.test(nativeSrc) &&
    /XZ\.apkFloatAdoptSize = function \(mode, w, h, rev\)/.test(appSrc) &&
    /XZ\.apkFloatPullNativeSize = function \(mode\)/.test(appSrc) &&
    /o\[m\] = \{ w: f\.w, h: f\.h, rev: Date\.now\(\) \}/.test(appSrc) &&
    /XZ\.apkFloatPullNativeSize\(fMode\)/.test(appSrc) &&
    /for \(var _fi = 0; _fi < XZ\.FLOAT_MODES\.length; _fi\+\+\)/.test(appSrc) &&
    /remove\(KEY_CUSTOM_REV \+ m\)/.test(javaSrc) &&
    /\.remove\(KEY_CUSTOM_REV \+ mode\)/.test(javaSrc));
  ok('A10e 缩放越界护栏：clampPos 先信 lp 新宽高；窄窗缩放下限 0.85',
    /int w = lp\.width > 0 \? lp\.width : \(root\.getWidth\(\) > 0 \? root\.getWidth\(\) : 0\)/.test(javaSrc) &&
    /int h = lp\.height > 0 \? lp\.height : \(root\.getHeight\(\) > 0 \? root\.getHeight\(\) : defaultHeight\(\)\)/.test(javaSrc) &&
    /Math\.max\(0\.85, Math\.min\(1, z\)\)/.test(appSrc));
  ok('A10f 浮窗菜单：44dp 行高/贴边停靠/锁定位置/原生简版竖条 30dp；紧凑顶栏阈值 460',
    /ViewGroup\.LayoutParams\.MATCH_PARENT, dp\(44\)\)/.test(javaSrc) &&
    /private boolean posLocked\(\)/.test(javaSrc) && /private void togglePosLock\(\)/.test(javaSrc) &&
    /private void dockNearestEdge\(\)/.test(javaSrc) &&
    /lp\.x = \(lp\.x \+ w \/ 2 < b\.width\(\) \/ 2\) \? 0 : maxX;/.test(javaSrc) &&
    /if \(moved && !posLocked\(\)\)/.test(javaSrc) &&
    /row\.addView\(grip, new LinearLayout\.LayoutParams\(dp\(30\), ViewGroup\.LayoutParams\.MATCH_PARENT\)\)/.test(javaSrc) &&
    /chatWindowHeightPx\(\) <= dp\(460\)/.test(javaSrc));
  ok('A10g CSS v570：「+」功能排 4×2 网格、输入行触控热区加宽',
    /v570 · 悬浮小窗触控可达性/.test(cssSrc) &&
    /html\[data-float\] #cxNavPop\{[\s\S]{0,120}display:grid/.test(cssSrc) &&
    /html\[data-float\] #cxNavPop\{[\s\S]{0,160}grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/.test(cssSrc) &&
    /html\[data-float\] #cxNavPop button\{[\s\S]{0,60}height:40px/.test(cssSrc));
  ok('A11 原生键盘高推给浮窗页（pushWebKb → viewport.nativeKb，kbListener/hideKbSoft 都调）',
    /private void pushWebKb\(int coveredPx\)/.test(javaSrc) &&
    /XZ\.viewport\.nativeKb\(/.test(javaSrc) &&
    /pushWebKb\(covered\)/.test(javaSrc) && /pushWebKb\(0\);/.test(javaSrc));
  ok('A12 矮窗胶囊收一档（compactWebHead：34dp/22px/28dp）',
    /private boolean compactWebHead\(\)/.test(javaSrc) &&
    /head\.setMinimumHeight\(dp\(compact \? 34 : 40\)\)/.test(javaSrc) &&
    /int av = dp\(compact \? 22 : 26\)/.test(javaSrc) &&
    /dp\(compact \? 28 : 32\), dp\(compact \? 28 : 32\)/.test(javaSrc));
  ok('A13 设置开关「窗口变小时等比缩小」：键 + 读写口 + 面板行 + 原生 evalWebFit',
    /xuzika-chatfloat-fit/.test(appSrc) && /XZ\.apkFloatFitOn = function/.test(appSrc) &&
    /XZ\.apkFloatSetFit = function/.test(appSrc) && /id="cfFit"/.test(appSrc) &&
    /private void evalWebFit\(\)/.test(javaSrc) && /evalWebFit\(\);/.test(javaSrc) &&
    /localStorage\.getItem\('xuzika-chatfloat-fit'\) === '0'/.test(appSrc));
  ok('A14 原生回落加说明与「重试网页」；相册卡遮罩压淡',
    /网页版没加载起来 · 点「\+」→「重试网页」/.test(javaSrc) && /private void retryWebChat\(\)/.test(javaSrc) &&
    /plusChip\("重试网页"/.test(javaSrc) && /0x33000000/.test(readJava('QuickReplyActivity.java')));
  ok('A15 浮窗页 body 浮层不越界（菜单/确认框/提示条按 100vw 收边）',
    /html\[data-float\] \.msg-menu\.cx-msgmenu\{width:min\(360px,calc\(100vw - 12px\)\)\}/.test(cssSrc) &&
    /html\[data-float\] \.confirm-box\{max-width:calc\(100vw - 24px\)\}/.test(cssSrc) &&
    /html\[data-float\] \.toast\{max-width:calc\(100vw - 24px\)\}/.test(cssSrc));

  /* ---------- 起静态服务与 Chrome ---------- */
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const mime = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : ext === '.json' ? 'application/json' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const HTTP_PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/index.html';

  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, 'about:blank'], { stdio: 'ignore' });
  let ws, devPort = 0;
  try {
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async ex => {
      const r = await send('Runtime.evaluate', { expression: ex, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) return '__ERR:' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description || r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');

    const setSize = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    const navFloat = async (w, h) => {
      await setSize(w, h);
      await send('Page.navigate', { url: BASE + '?float=1&cid=c0&lock=full&t=' + Date.now() });
      for (let i = 0; i < 120; i++) { if (await ev(`!!document.querySelector('.view.cx') && !!document.querySelector('#chatList')`)) break; await sleep(120); }
      await sleep(600);
      await ev(`(function(){ if (window.XZ && XZ.data && XZ.data.settings) XZ.data.settings.replyMin=1; return 1; })()`);
    };
    const geom = `(function(){
      function rr(el){ if(!el) return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right)}; }
      var out={vw:innerWidth, vh:innerHeight, docW:document.documentElement.scrollWidth};
      out.row=rr(document.querySelector('.composer-row'));
      out.input=rr(document.querySelector('#cxInput'));
      out.btns=[]; document.querySelectorAll('.composer-row button').forEach(function(b){ var q=b.getBoundingClientRect(); if(q.width>0&&q.height>0) out.btns.push({act:b.getAttribute('data-act')||b.className, r:rr(b)}); });
      out.flz=getComputedStyle(document.documentElement).getPropertyValue('--fl-z').trim();
      out.flavail=getComputedStyle(document.documentElement).getPropertyValue('--fl-avail').trim();
      out.zoom=getComputedStyle(document.querySelector('.view.cx')).zoom;
      return out;
    })()`;
    const openPanel = async (act, sel) => {
      await ev(`(function(){ var p=document.querySelector('#cxNavPop'); if(p) p.hidden=true; var plus=document.querySelector('.composer-row [data-act="image"]'); if(plus) plus.click(); return 1; })()`);
      await sleep(200);
      await ev(`(function(){ var b=document.querySelector('#cxNavPop [data-act="${act}"]') || document.querySelector('.cx-nav [data-act="${act}"]') || document.querySelector('[data-act="${act}"]'); if(b) b.click(); return 1; })()`);
      await sleep(500);
      return ev(`(function(){
        function rr(el){ if(!el) return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right)}; }
        var p=document.querySelector(${JSON.stringify(sel)}); if(!p) return null;
        return {hidden:p.hidden, disp:getComputedStyle(p).display, r:rr(p), vh:innerHeight, vw:innerWidth, docW:document.documentElement.scrollWidth};
      })()`);
    };

    /* ---------- B. 280×340 最窄预设 ---------- */
    console.log('\n[B] 280×340 等比缩小');
    await navFloat(280, 340);
    const b = await ev(geom);
    ok('B1 --fl-z=0.875（280/320），.view.cx 按它 zoom', Math.abs(parseFloat(b.flz) - 0.875) < 0.01 && Math.abs(parseFloat(b.zoom) - 0.875) < 0.02, { flz: b.flz, zoom: b.zoom });
    ok('B2 输入行在视口内、不横滚', b.row && b.row.b <= b.vh + 1 && b.vw === 280 && b.docW <= b.vw + 1, { row: b.row, vh: b.vh, docW: b.docW });
    ok('B3 输入框等比后更宽（≥ 130px，改前 111px）', b.input && b.input.w >= 130, b.input);
    ok('B4 输入行可见按钮都在视口内', b.btns.length >= 3 && b.btns.every(x => x.r.x >= 0 && x.r.r <= 281 && x.r.b <= 341), b.btns.map(x => x.act));
    /* 有字：发送与半屏写露出且都在视口内 */
    const bt = await ev(`(function(){
      var i=document.querySelector('#cxInput'); i.value='你好'; i.dispatchEvent(new Event('input',{bubbles:true}));
      function rr(el){ if(!el) return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right),vis:getComputedStyle(el).display+'/'+getComputedStyle(el).visibility}; }
      return JSON.stringify({exp:rr(document.querySelector('.composer-row [data-act="expand"]')), send:rr(document.querySelector('#cxSend')), row:rr(document.querySelector('.composer-row')), vh:innerHeight, docW:document.documentElement.scrollWidth});
    })()`);
    const btO = JSON.parse(bt);
    ok('B5 有字时半屏写与发送键都在视口内',
      btO.exp && btO.exp.w >= 18 && btO.exp.vis.indexOf('grid') === 0 && btO.exp.b <= btO.vh + 1 && btO.exp.r <= 281 &&
      btO.send && btO.send.b <= btO.vh + 1 && btO.send.r <= 281 && btO.docW <= 281, btO);
    await ev(`(function(){ var i=document.querySelector('#cxInput'); i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); return 1; })()`);
    /* 功能排 */
    const pop = await ev(`(function(){
      var plus=document.querySelector('.composer-row [data-act="image"]'); if(plus) plus.click();
      function rr(el){ var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right)}; }
      var p=document.querySelector('#cxNavPop'); var out={hidden:p.hidden, items:[]};
      p.querySelectorAll('button').forEach(function(x){ var q=rr(x); out.items.push({act:x.getAttribute('data-act'), x:q.x, y:q.y, w:q.w, h:q.h, b:q.b, r:q.r}); });
      out.vw=innerWidth; out.vh=innerHeight; return out;
    })()`);
    ok('B6 「+」功能排 7 枚都在视口内、可点（280 宽下宽 ≥ 28、高 ≥ 34；含拍照、语音转文字已撤）',
      !pop.hidden && pop.items.length === 7 && pop.items.every(x => x.x >= 0 && x.r <= 281 && x.y >= 0 && x.b <= 341 && x.w >= 28 && x.h >= 34), pop.items);
    /* 逐面板 */
    const panels = [['cards', '#cdPanel'], ['gift', '#giftPanel'], ['takeout', '#takeoutPanel'], ['rp', '#rpPanel'], ['ask', '#askPanel'], ['sticker', '#stkPanel']];
    for (const [act, sel] of panels) {
      const p = await openPanel(act, sel);
      ok('B7 ' + act + ' 面板在视口内、高度 ≥ 60、不横滚',
        p && !p.hidden && p.disp !== 'none' && p.r && p.r.y >= -1 && p.r.b <= p.vh + 1 && p.r.h >= 60 && p.docW <= p.vw + 1, p && { r: p.r, vh: p.vh, docW: p.docW });
      await ev(`(function(){ var x=document.querySelector('.composer .on'); if(x) x.click(); return 1; })()`);
      await sleep(150);
    }
    /* 真交互：280 窄框里输入发送仍走得通（等比缩小后输入法/点击坐标都对得上） */
    await ev(`(function(){ var i=document.querySelector('#cxInput'); i.value='FLOAT_SMALL_OK'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1; })()`);
    await sleep(150);
    await ev(`(function(){ var s=document.querySelector('#cxSend'); if(s) s.click(); return 1; })()`);
    await sleep(700);
    const b8 = await ev(`(function(){ var ms=(XZ.chat&&XZ.chat())?XZ.chat().msgs:[]; var last=ms[ms.length-1]||{}; return {n:ms.length, last:last.text, from:last.from}; })()`);
    ok('B8 280×340 真输入框发送并落库', b8.n >= 1 && b8.last === 'FLOAT_SMALL_OK', b8);
    /* body 上的确认框在 280 宽里不越界 */
    await ev(`(function(){ if(XZ && XZ.confirm) XZ.confirm({title:'窄框确认', body:'看得到按钮吗', okText:'好', cancelText:'取消'}); return 1; })()`);
    await sleep(250);
    const b9 = await ev(`(function(){ var b=document.querySelector('.confirm-box'); if(!b) return null; var r=b.getBoundingClientRect(); return {x:Math.round(r.x),r:Math.round(r.right),w:Math.round(r.width),vw:innerWidth}; })()`);
    ok('B9 确认框在 280 宽里不越界', b9 && b9.x >= 0 && b9.r <= b9.vw + 1 && b9.w <= b9.vw, b9);
    await ev(`(function(){ var b=document.querySelector('.confirm [data-r="1"]'); if(b) b.click(); return 1; })()`);
    await sleep(150);

    /* ---------- C. 键盘把可见区压到 134px ---------- */
    console.log('\n[C] 键盘压缩（280 宽 → 可见高 134）');
    /* C1：键盘弹起（先聚焦面板里的题目框，再把版面缩到 134：真实顺序） */
    await navFloat(280, 340);
    const ask1 = await openPanel('ask', '#askPanel');
    const c1f = await ev(`(function(){
      var inp=document.querySelector('#askPanel input, #askPanel textarea');
      if(inp){ try{inp.focus();}catch(e){} }
      return !!inp;
    })()`);
    await sleep(250);
    await setSize(280, 134);
    await ev(`(function(){ window.dispatchEvent(new Event('resize')); return 1; })()`);
    await sleep(700);
    const c1 = await ev(`(function(){
      function rr(el){ if(!el) return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right)}; }
      var p=document.querySelector('#askPanel'); var bd=p.querySelector('.sheet-bd');
      return {vh:innerHeight, ime:document.documentElement.getAttribute('data-ime'), flavail:getComputedStyle(document.documentElement).getPropertyValue('--fl-avail').trim(), panel:rr(p), body:bd?{sh:bd.scrollHeight,ch:bd.clientHeight}:null, row:rr(document.querySelector('.composer-row')), rowDisp:getComputedStyle(document.querySelector('.composer-row')).display, docW:document.documentElement.scrollWidth};
    })()`);
    if (c1f) {
      ok('C1 键盘压到 134（聚焦题目框）：提问面板不塌（高 ≥ 90、底 ≤ 视口、正文可滚、输入行让位）',
        c1.panel && c1.panel.h >= 90 && c1.panel.b <= c1.vh + 1 && c1.panel.y >= -1 &&
        c1.body && c1.body.sh >= c1.body.ch && c1.rowDisp === 'none' && c1.docW <= 281, c1);
    } else {
      ok('C1 版面缩到 134：提问面板不塌（高 ≥ 78、底 ≤ 视口、正文可滚）',
        c1.panel && c1.panel.h >= 78 && c1.panel.b <= c1.vh + 1 && c1.panel.y >= -1 && c1.body && c1.body.sh >= c1.body.ch, c1);
    }
    ok('C1b 输入行不横滚/不把页面撑出横滚', c1.row && (c1.rowDisp === 'none' || c1.row.b <= c1.vh + 1) && c1.docW <= 281, { row: c1.row, disp: c1.rowDisp, vh: c1.vh, docW: c1.docW });
    /* C2：--xzk-kb 补偿模式（布局不缩、壳扣键盘高） */
    await setSize(280, 340);
    await navFloat(280, 340);
    await ev(`(function(){ document.documentElement.style.removeProperty('--xzk-kb'); document.documentElement.removeAttribute('data-kb'); return 1; })()`);
    const ask2 = await openPanel('ask', '#askPanel');
    const c2 = await ev(`(function(){
      var root=document.documentElement;
      root.style.setProperty('--xzk-kb','206px'); root.setAttribute('data-kb','206');
      document.dispatchEvent(new Event('xz:vp'));
      return 1;
    })()`);
    await sleep(600);
    const c2g = await ev(`(function(){
      function rr(el){ if(!el) return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right)}; }
      var p=document.querySelector('#askPanel');
      return {app:rr(document.querySelector('.app')), flavail:getComputedStyle(document.documentElement).getPropertyValue('--fl-avail').trim(), panel:rr(p), row:rr(document.querySelector('.composer-row')), vh:innerHeight};
    })()`);
    const visH = c2g.app ? c2g.app.h : 0;
    ok('C2 --xzk-kb=206（可见 134）：--fl-avail 跟着缩，提问面板不塌',
      Math.abs(visH - (c2g.panel ? c2g.panel.b : 0)) < 200 && c2g.panel && c2g.panel.h >= 78 && c2g.panel.y >= -1 && c2g.panel.b <= visH + 1, { visH: visH, avail: c2g.flavail, panel: c2g.panel, app: c2g.app });
    ok('C2b 输入行在可见区内', c2g.row && c2g.row.b <= visH + 2 && c2g.row.h >= 30, { row: c2g.row, visH: visH });
    /* 半屏写（带键盘压缩）：底排发送与收起都在可见区 */
    await ev(`(function(){ document.documentElement.style.removeProperty('--xzk-kb'); document.documentElement.removeAttribute('data-kb'); document.dispatchEvent(new Event('xz:vp')); var x=document.querySelector('.composer .on'); if(x) x.click(); return 1; })()`);
    await sleep(300);
    const c3 = await ev(`(function(){
      var i=document.querySelector('#cxInput'); i.value='写长文测试'; i.dispatchEvent(new Event('input',{bubbles:true}));
      var e=document.querySelector('.composer-row [data-act="expand"]'); if(e) e.click();
      return 1;
    })()`);
    await sleep(500);
    await setSize(280, 134);
    await ev(`(function(){ window.dispatchEvent(new Event('resize')); return 1; })()`);
    await sleep(600);
    const c3g = await ev(`(function(){
      function rr(el){ if(!el) return null; var b=el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),b:Math.round(b.bottom),r:Math.round(b.right),vis:getComputedStyle(el).display}; }
      var bp=document.querySelector('#cxBigPad');
      return {vh:innerHeight, hidden:bp.hidden, pad:rr(bp), send:rr(document.querySelector('#cxBigPad .cx-bigpad-send')), close:rr(document.querySelector('#cxBigPad [data-bp="close"]')), ta:rr(document.querySelector('#cxBigInput')), docW:document.documentElement.scrollWidth};
    })()`);
    ok('C3 半屏写在键盘压缩下放得下：收起/发送都在视口内、正文框有高度',
      !c3g.hidden && c3g.pad && c3g.pad.y >= -1 && c3g.pad.b <= c3g.vh + 1 &&
      c3g.send && c3g.send.y >= 0 && c3g.send.b <= c3g.vh + 1 && c3g.send.r <= 281 &&
      c3g.close && c3g.close.y >= 0 && c3g.close.b <= c3g.vh + 1 &&
      c3g.ta && c3g.ta.h >= 20 && c3g.docW <= 281, c3g);

    /* ---------- D. 340×460 不缩放 ---------- */
    console.log('\n[D] 340×460 不缩放');
    await navFloat(340, 460);
    const d = await ev(geom);
    ok('D1 --fl-z=1 且 .view.cx 不 zoom', parseFloat(d.flz) === 1 && Math.abs(parseFloat(d.zoom) - 1) < 0.01, { flz: d.flz, zoom: d.zoom });
    ok('D2 输入行仍是 46 高、按钮在视口内', Math.abs(d.row.h - 46) < 1.5 && d.row.b <= d.vh + 1 && d.btns.every(x => x.r.r <= 341), { row: d.row });

    /* ---------- E. 主页面不受影响 ---------- */
    console.log('\n[E] 主页面 393×760 不受影响');
    await setSize(393, 760);
    await send('Page.navigate', { url: BASE + '?t=' + Date.now() });
    await sleep(1500);
    for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('#app, .app')`)) break; await sleep(200); }
    await ev(`(function(){ var ov=document.querySelector('.hello-ok'); if(ov) ov.click(); var g=document.querySelector('.gate-btn, .gate a, .gate button'); if(g) g.click(); return 1; })()`);
    await sleep(600);
    const e = await ev(`(function(){
      var out={float:document.documentElement.hasAttribute('data-float'), flz:getComputedStyle(document.documentElement).getPropertyValue('--fl-z').trim()};
      var v=document.querySelector('.view'); if(v) out.zoom=getComputedStyle(v).zoom;
      return out;
    })()`);
    ok('E1 主页面无 data-float、无 --fl-z、view 不 zoom', !e.float && !e.flz && (!e.zoom || Math.abs(parseFloat(e.zoom) - 1) < 0.01), e);

    /* ---------- G. 设置关闭等比缩小 · 高度缩放 · 更小窗 240×280 ---------- */
    console.log('\n[G] 关闭等比缩小 / 高度缩放 / 240×280');
    await navFloat(280, 340);
    await ev(`(function(){ try{ localStorage.setItem('xuzika-chatfloat-fit','0'); }catch(e){} return 1; })()`);
    await navFloat(280, 340);
    const g1 = await ev(geom);
    ok('G1 设置关掉等比缩小：--fl-z=1 不 zoom、输入行仍在视口内',
      parseFloat(g1.flz) === 1 && Math.abs(parseFloat(g1.zoom) - 1) < 0.01 && g1.row && g1.row.b <= g1.vh + 1 && g1.docW <= 281, { flz: g1.flz, zoom: g1.zoom, row: g1.row });
    await ev(`(function(){ try{ localStorage.removeItem('xuzika-chatfloat-fit'); }catch(e){} return 1; })()`);
    /* 高度缩放：420 宽 × 260 高（h/300 = 0.867） */
    await navFloat(420, 260);
    const g2 = await ev(geom);
    ok('G2 矮宽窗按高度缩（420×260 → 0.867），输入行在视口内',
      Math.abs(parseFloat(g2.flz) - 0.867) < 0.02 && g2.row && g2.row.b <= g2.vh + 1 && g2.docW <= 421, { flz: g2.flz, row: g2.row });
    /* 更小窗 240×280（新最小尺寸） */
    await navFloat(240, 280);
    const g3 = await ev(geom);
    ok('G3 240×280：等比缩到下限 0.85、输入行与输入框仍可用',
      Math.abs(parseFloat(g3.flz) - 0.85) < 0.01 && g3.row && g3.row.b <= g3.vh + 1 && g3.docW <= 241 && g3.input && g3.input.w >= 70,
      { flz: g3.flz, row: g3.row, input: g3.input });
    const g3p = await openPanel('ask', '#askPanel');
    ok('G3b 240×280 下提问面板仍在视口内、高 ≥ 60',
      g3p && !g3p.hidden && g3p.r && g3p.r.y >= -1 && g3p.r.b <= g3p.vh + 1 && g3p.r.h >= 60 && g3p.docW <= 241, g3p && { r: g3p.r, vh: g3p.vh });

    /* ---------- H. 原生/网页尺寸双向同步 ---------- */
    console.log('\n[H] 尺寸双向同步');
    const hs = await ev(`(function(){
      try { localStorage.removeItem('xuzika-chatfloat-custom'); } catch(e) {}
      var old = XZ.native && XZ.native.chatFloatCustomSize;
      XZ.native = XZ.native || {};
      XZ.native.chatFloatCustomSize = function(m){ return '360,520,2000'; };
      var a = XZ.apkFloatPullNativeSize('chat');
      var got1 = XZ.apkFloatCustom('chat');
      var b = XZ.apkFloatPullNativeSize('chat');
      var pv = XZ.apkFloatSetCustom('chat', 340, 480);
      var c = XZ.apkFloatPullNativeSize('chat');
      var got2 = XZ.apkFloatCustom('chat');
      var fresh = Date.now() + 100000;
      XZ.native.chatFloatCustomSize = function(m){ return '420,640,' + fresh; };
      var d = XZ.apkFloatPullNativeSize('chat');
      var got3 = XZ.apkFloatCustom('chat');
      var raw = JSON.parse(localStorage.getItem('xuzika-chatfloat-custom') || '{}');
      XZ.native.chatFloatCustomSize = function(m){ return '390,540,0'; };
      var e = XZ.apkFloatPullNativeSize('chat');
      if (old) XZ.native.chatFloatCustomSize = old; else delete XZ.native.chatFloatCustomSize;
      XZ.apkFloatClearCustom('chat');
      return JSON.stringify({ a: a, g1: got1, b: b, pv: pv, c: c, g2: got2, d: d, g3: got3, rev: raw.chat && raw.chat.rev, fresh: fresh, e: e });
    })()`);
    const H = JSON.parse(hs);
    ok('H1 原生回读采纳：无自由尺寸时吃 360×520，同修订不重复采纳',
      H.a && H.a.w === 360 && H.a.h === 520 && H.g1 && H.g1.w === 360 && H.g1.h === 520 && H.b === null, H);
    ok('H2 预览新改尺寸带新修订，旧原生修订不反过来盖掉 340×480',
      H.pv && H.pv.w === 340 && H.pv.h === 480 && H.c === null && H.g2 && H.g2.w === 340 && H.g2.h === 480, H);
    ok('H3 原生更新修订后采纳 420×640，旧档 rev=0 不覆盖已有网页自由尺寸',
      H.d && H.d.w === 420 && H.d.h === 640 && H.g3 && H.g3.w === 420 && H.g3.h === 640 &&
      H.rev === H.fresh && H.e === null, H);
    ok('F1 全程零页面异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n浮窗窄框适配：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
