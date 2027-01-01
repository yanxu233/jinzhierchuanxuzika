/* 序字卡 · 悬浮小窗：顶栏胶囊 + 小球通话态（2026-12-07）
   用户两条口径：
     ① 「顶栏挤、像标题栏」——原生小窗的「换 / − / ↗ / ×」四枚字钮并排，读起来就是浏览器标题栏；
     ② 「悬浮的小圆球里显示通话时长，点一下出现挂断/接听」。
   这里只量「源码长成那样」与「设置页预览跟真窗同一形」：
   真机上的 WindowManager 窗口本机起不来（没有 JDK/没有设备），Java 侧用静态断言钉住形状与行为。
   用法：node tools/_smoke_float_ball.cjs（自起 8981） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8981;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-floatball-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? ' → ' + JSON.stringify(e) : '')); } };

(async () => {
  const java = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  console.log('\nA 源码：顶栏不再像标题栏');
  ok('A1 顶栏胶囊有自己的一支 paintHead（纸面 + 1px 描边 + 轻影）',
    /private void paintHead\(\)/.test(java) &&
    /headBar\.setBackground\(d\)/.test(java) &&
    /d\.setStroke\(dp\(1\), night \? 0x24FFFFFF : 0x12000000\)/.test(java) &&
    /headBar\.setElevation\(dp\(4\)\)/.test(java));
  ok('A2 场上只剩「▾ 收起」与「⋯ 更多」两枚，菜单收着换/开/放大缩小/关',
    /minText\.setText\("▾"\)/.test(java) &&
    /moreText\.setText\("⋯"\)/.test(java) &&
    /moreText\.setOnClickListener\(v -> toggleMenu\(\)\)/.test(java) &&
    /final String\[\] labels = \{ "换一位", "打开聊天", "放大窗口", "缩小窗口", "贴边停靠",/.test(java) &&
    /posLocked\(\) \? "解锁位置" : "锁定位置", "关闭小窗" \}/.test(java) &&
    /private void toggleMenu\(\)/.test(java) && /private void showMenu\(\)/.test(java) && /private void hideMenu\(\)/.test(java));
  ok('A3 旧的三枚字钮不再建在顶栏里（字段当场清空，免得按坐标误中）',
    !/swapText\.setText\("换"\)[\s\S]{0,80}head\.addView\(swapText\)/.test(java) &&
    !/openText\.setText\("↗"\)[\s\S]{0,80}head\.addView\(openText\)/.test(java) &&
    /swapText = null;\s*openText = null;\s*closeText = null;/.test(java));
  ok('A4 外壳与浮窗页同一个纸色、四角自己裁齐（不再白框里贴一张浅纸）',
    /root\.setBackground\(paper\(night \? 0xFF262626 : \(webChat \? 0xFFF8F9F8 : 0xFFFFFFFF\), dp\(18\)\)\)/.test(java) &&
    /root\.setClipToOutline\(true\)/.test(java) &&
    /box\.setPadding\(0, dp\(compact \? 44 : 52\), 0, dp\(4\)\)/.test(java) &&
    /private boolean compactWebHead\(\)/.test(java));
  ok('A5 缩放纹改成墙角两笔短线（不再像浏览器右下角）',
    /改成墙角的两笔短线/.test(java) && !/for \(int i = 0; i < 3; i\+\+\) \{\s*float o = i \* dp\(4\)/.test(java));

  console.log('\nB 源码：小球通话态');
  ok('B1 球里有一枚计时小片，接到已连接时每秒走',
    /ballCallChip = new TextView\(ctx\)/.test(java) &&
    /ballCallChip\.setText\(ballCallShort\(\)\)/.test(java) &&
    /private void startBallTicker\(\)/.test(java) &&
    /return callClock\(\);/.test(java));
  ok('B2 点球摊开一张只讲这一通的小卡（接听/拒绝 或 进聊天窗/挂断）',
    /private void openBallCallCard\(\)/.test(java) &&
    /ballCallPri\.setText\(incoming \? lbAnswer : lbExpand\)/.test(java) &&
    /ballCallSec\.setText\(incoming \? lbReject : lbHangup\)/.test(java) &&
    /if \("incoming"\.equals\(callState\)\) sendCallBar\("answer"\);\s*else openChatFromBall\(\);/.test(java) &&
    /sendCallBar\("incoming"\.equals\(callState\) \? "reject" : "hangup"\)/.test(java));
  /* 2026-12-08 用户：「apk 打着电话的悬浮小框，无法进入聊天小窗」。
     病根：主按钮走 sendCallBar("expand") → XzFloatView.sendAction → 拉 MainActivity
     到前台，onResume 把浮窗一起收掉、落到整页通话。通话中这里该摊开聊天小窗。 */
  ok('B2b 通话中从小球回聊天小窗（主按钮不再走整页通话那条）',
    /private void openChatFromBall\(\)/.test(java) &&
    (java.match(/openChatFromBall\(\)/g) || []).length >= 3 &&
    /closeBallCallCard\(\);\s*expand\(\);/.test(java) &&
    !/sendCallBar\(inc \? "answer" : "expand"\)/.test(java) &&
    !/sendCallBar\("incoming"\.equals\(callState\) \? "answer" : "expand"\)/.test(java));
  ok('B3 来电不再自动撑开聊天窗（用户要的是球上有计时、点开才给按钮）',
    !/collapsed && "incoming"\.equals\(callState\)[\s\S]{0,120}&& "chat"\.equals\(mode\)\) expand\(\)/.test(java) &&
    /collapsed && "incoming"\.equals\(callState\) && !"incoming"\.equals\(prevCall\)\) pulseBall\(\);/.test(java));
  ok('B4 通话中也能收成小球（否则球上这套永远走不到）',
    /else if \(hit\(minText, e\)\) \{\s*\/\* 2026-12-07：通话中也能收了/.test(java) &&
    /collapse\(\);\s*\}\s*else if \(hit\(replyText, e\)\)/.test(java));
  ok('B5 小球宽高、靠右缘反向长、收回原位都写在同一处',
    /int newW = dp\(216\)/.test(java) &&
    /if \(lp\.x \+ newW > sw\) lp\.x = Math\.max\(0, sw - newW\)/.test(java) &&
    /if \(ballXBeforeOpen >= 0\) lp\.x = ballXBeforeOpen/.test(java));
  /* 2026-12-08 真缺陷：字球比头像后 add（画在它上面，背景不透明），判据原来只看 open ⇒
     有头像时字球照样 VISIBLE，真头像被首字整个盖住（用户：「圆球不显示联系人的头像了」）。 */
  ok('B7 球里有头像时首字球让位（否则它盖住真头像）',
    /boolean hasAva = avatarBmp != null;/.test(java) &&
    /ballTxt\.setVisibility\(open \|\| hasAva \? View\.GONE : View\.VISIBLE\)/.test(java) &&
    /if \(hasAva\) \{\s*ballImg\.setImageBitmap\(avatarBmp\);/.test(java));
  ok('B6 聊天窗里的通话条也默认收着：浮在顶栏下、不进排版流，点一下才出按钮',
    /private void toggleCallActions\(\)/.test(java) &&
    /private void placeCallBar\(\)/.test(java) &&
    /wrapper\.addView\(topStack[\s\S]{0,600}wrapper\.addView\(callBar/.test(java) &&
    !/topStack\.addView\(callBar/.test(java) &&
    /callPriText\.setVisibility\(open \? View\.VISIBLE : View\.GONE\)/.test(java) &&
    /callSecText\.setVisibility\(open \? View\.VISIBLE : View\.GONE\)/.test(java) &&
    /callMore\.setText\(open \? "▴" : "▾"\)/.test(java) &&
    /if \(!nextCall\.equals\(prevCall\)\) callActionsOpen = false;/.test(java));

  /* 2026-12-08 用户：「apk 小框每次打开还会闪屏重新加载」。
     病根：collapse() 走 remove() 把 WebView 一起销毁，expand() 只能新开一只重新 loadUrl。
     判据钉住「只摘窗、不销毁」这一条，以及真关闭时仍会清干净（别漏成一只窗口外的 WebView）。 */
  console.log('\nB2 源码：收球不重载（摊开回到同一棵树）');
  ok('B8 收球只摘窗、不销毁 WebView；摊开把同一棵树放回去',
    /if \(!keepChatTree\(\)\) remove\(\);/.test(java) &&
    /private boolean keepChatTree\(\)/.test(java) &&
    /keptRoot = root;/.test(java) &&
    /keptLp = new WindowManager\.LayoutParams\(\);/.test(java) &&
    /keptLp\.copyFrom\(lp\);/.test(java) &&
    /try \{ if \(root\.getParent\(\) != null\) wm\.removeView\(root\); \} catch \(Exception ignored\) \{\}\s*root = null;\s*dragHandle = null;\s*return true;/.test(java) &&
    !/keepChatTree\(\)[\s\S]{0,900}\.destroy\(\)/.test(java));
  ok('B9 摊开复用那棵树（模式/尺寸变了才重建），键盘监听重新挂',
    /View kept = takeKeptChatTree\(\);/.test(java) &&
    /private View takeKeptChatTree\(\)/.test(java) &&
    /!km\.equals\(mode == null \? "" : mode\) \|\| !ks\.equals\(size == null \? "" : size\)/.test(java) &&
    /lp = klp;\s*return k;/.test(java) &&
    /dropBallOnly\(\);\s*root = kept;[\s\S]{0,600}?paint\(\);/.test(java) &&
    /kbAttached = true;\s*try \{ root\.getViewTreeObserver\(\)\.addOnGlobalLayoutListener\(kbListener\)/.test(java));
  ok('B10 真关闭/换模式时把留着的树清干净（窗口外的 WebView 不能活着）',
    /if \(keptRoot != null \|\| keptLp != null\) disposeKeptTree\(keptRoot, keptLp\);/.test(java) &&
    /private void disposeKeptTree\(View k, WindowManager\.LayoutParams klp\)/.test(java) &&
    /w\.postDelayed\(w::destroy, 120\)/.test(java) &&
    /webView = null;\s*\}\s*webChat = false;/.test(java));

  console.log('\nB3 源码：未读角标不被定宽裁字');
  ok('C0 小球角标按内容撑宽（WRAP_CONTENT + min 18dp，不再定宽 18dp）',
    /ballBadge\.setMinWidth\(dp\(18\)\)/.test(java) &&
    /ballBadge\.setMinHeight\(dp\(18\)\)/.test(java) &&
    /FrameLayout\.LayoutParams blp = new FrameLayout\.LayoutParams\(\s*ViewGroup\.LayoutParams\.WRAP_CONTENT, ViewGroup\.LayoutParams\.WRAP_CONTENT, Gravity\.TOP \| Gravity\.END\)/.test(java) &&
    !/new FrameLayout\.LayoutParams\(dp\(18\), dp\(18\), Gravity\.TOP \| Gravity\.END\)/.test(java));
  ok('C0b 卡片/陪伴两处未读角标同样撑宽，聊天窗头角标高度也跟字体走',
    !/new LinearLayout\.LayoutParams\(dp\(18\), dp\(18\)\)/.test(java) &&
    (java.match(/setMinWidth\(dp\(18\)\)/g) || []).length >= 3 &&
    /new LinearLayout\.LayoutParams\(\s*ViewGroup\.LayoutParams\.WRAP_CONTENT, ViewGroup\.LayoutParams\.WRAP_CONTENT\)/.test(java));

  console.log('\nC 设置页预览与真窗同一形');
  ok('C1 预览头是一枚胶囊：圆角 999、细描边、轻影',
    /\.cf-chd\{[\s\S]{0,320}border-radius:999px[\s\S]{0,120}box-shadow:var\(--shadow-sm\)/.test(css));
  ok('C2 预览里是「未读 / ▾ / ⋯」，不再画 ×',
    /\.cf-chd \.cf-cnum\{/.test(css) && /\.cf-chd \.cf-cmin,\.cf-chd \.cf-cmore\{/.test(css) &&
    /\.cf-chd \.cf-cx\{display:none\}/.test(css));
  ok('C3 预览 DOM 用新的三枚（cnum/cmin/cm ore），没有 cf-cx',
    /class="cf-cnum"/.test(appJs) && /class="cf-cmin"/.test(appJs) && /class="cf-cmore"/.test(appJs) &&
    !/cf-chd[\s\S]{0,200}class="cf-cx"/.test(appJs));
  ok('C4 设置页的说明把小球通话讲清楚',
    /球底会走通话计时/.test(appJs) && /点一下球先摊出/.test(appJs) &&
    /球底那枚小片会接着走计时/.test(appJs));

  /* ---------- 真 DOM：把设置页预览打开，量胶囊 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let port = 0;
  for (let i = 0; i < 80 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!port) await sleep(150); }
  const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
  const ver = await getJSON('/json/version');
  const bws = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => bws.once('open', r));
  let id = 0; const waits = new Map();
  bws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
  const send = (m, p) => new Promise(res => { const n = ++id; waits.set(n, res); bws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const tid = (await send('Target.createTarget', { url: BASE })).result.targetId;
  await sleep(1200);
  const page = (await getJSON('/json/list')).find(t => t.id === tid && t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise(r => ws.once('open', r));
  let pid = 0; const ww = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && ww.has(m.id)) { ww.get(m.id)(m); ww.delete(m.id); } });
  const s = (m, p) => new Promise(res => { const n = ++pid; ww.set(n, res); ws.send(JSON.stringify({ id: n, method: m, params: p || {} })); });
  const ev = e => s('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }).then(r => (r.result && r.result.result && r.result.result.value));

  try {
    await s('Page.enable');
    await s('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await s('Page.navigate', { url: BASE });
    await sleep(1800);
    for (let i = 0; i < 80; i++) { if (await ev('!!document.querySelector(".hello-ok")')) break; await sleep(300); }
    await ev('(function(){var b=document.querySelector(".hello-ok");if(b)b.click();return !!b})()');
    await sleep(800);
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ&&XZ.openChatFloatPanel)')) break; await sleep(300); }
    await ev('(function(){try{XZ.openChatFloatPanel()}catch(e){}return 1})()');
    await sleep(800);
    const r = await ev(`(function(){
      var m=document.getElementById('cfMock'); if(!m) return {ok:false};
      var h=m.querySelector('.cf-chd'); if(!h) return {ok:false};
      var cs=getComputedStyle(h), r=h.getBoundingClientRect(), mr=m.getBoundingClientRect();
      return { ok:true,
        r:parseFloat(cs.borderTopLeftRadius), h:r.height, top:r.top-mr.top,
        min:!!h.querySelector('.cf-cmin'), more:!!h.querySelector('.cf-cmore'),
        cx:!!h.querySelector('.cf-cx'),
        name:(h.querySelector('b')||{}).textContent||'',
        cmin:(h.querySelector('.cf-cmin')||{}).textContent||'',
        cmore:(h.querySelector('.cf-cmore')||{}).textContent||'' };
    })()`);
    ok('D1 预览里真画出了胶囊头（在预览窗顶部，高 24）', r && r.ok && r.h >= 22 && r.h <= 26 && r.top >= 0 && r.top < 20, r);
    ok('D2 胶囊是圆的（半径 ≥ 20px，1000px 的 999 也认）', r && r.r >= 20, r && r.r);
    ok('D3 只有 ▾ 与 ⋯，没有 ×；名字还在', r && r.min && r.more && !r.cx && !!r.name && r.cmin === '▾' && r.cmore === '⋯', r);
    const errs = await ev(`(function(){return (window.__errs||[]).length})()`);
    ok('D5 打开这一页没有未捕获异常', errs === 0, errs);
  } catch (e) {
    fail++; console.log('  ✗ D 预览段异常 → ' + e);
  }
  try { ws.close(); bws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}
  console.log('\n悬浮小窗顶栏与小球通话：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
