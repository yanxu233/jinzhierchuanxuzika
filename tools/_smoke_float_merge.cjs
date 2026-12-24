/* ===========================================================
   _smoke_float_merge.cjs — 聊天小窗与通话小窗合并成一个窗（2026-12-04）
   跑法：node tools/_smoke_float_merge.cjs（自起 8996，CDP 需 Chrome）

   口径（用户：「聊天小框和通话小框没有合并成一个，感觉非常不方便」）：
     聊天小窗开着 + 模式＝聊天窗 + 通话小窗开着 + 通话中 + App 在后台
     → 只浮聊天小窗，顶部多一条原生通话条；独立通话小窗收掉。
     字幕横条／联系人小卡不合并，仍用独立通话小窗。

   验两半：
     A. 源码：JS 的 call 载荷／承载分支／refresh 放行；Java 的通话条、
        小球展开、sendAction 复用。
     B. 运行期（mock 原生桥）：真打通一通电话，切后台——
        floatSync 一次不调、chatFloat 载荷带 call.state/startAt；
        切 caption → floatSync 恢复、chat 载荷 call 为空；
        切回 chat → 又只剩聊天窗；挂断 → 通话条（call）清空；
        关掉聊天小窗 → 恢复独立通话小窗（反向）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8996/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-floatmerge-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  const read = p => fs.readFileSync(path.join(rootDir, p), 'utf8');
  const appJs = read('js/app.js');
  const cxJs = read('js/view-chuanxun.js');
  const chatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
  const callJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzFloatView.java');
  const notifyJs = read('js/notify.js');
  const css = read('css/muse-views.css');

  console.log('  -- A. 源码接线 --');
  /* ⚠ 2026-12-04：本机满盘把 js/app.js 写成了 0 字节，从最近的 0.3.442 包里恢复
     成「格式化后的构建产物」——局部变量名已是压缩后的短名（t/D/l…）。
     这几条源码判据改成认属性/字符串，不再钉局部变量名；行为由 H/I 运行期兜。 */
  ok('A1 载荷带 call，且只在 chat 模式给',
    /call: [A-Za-z_$]+,/.test(appJs) && /callLabels: [A-Za-z_$]+ \? (?:XZ|t)\.callLabels\(\)/.test(appJs) &&
    /['"]chat['"]/.test(appJs) && /apkCallFloatOn/.test(appJs));
  /* 2026-12-05：这一行多了「陪伴三档也放行」的第二道例外（!cComp），
     所以不再只认「一个新变量」，认连续几枚 !变量 直到右括号。 */
  ok('A2 apkFloatRefresh 通话/陪伴中放行「只在新消息时」',
    /apkFloatWhen\(\) === ['"]new['"] && ![A-Za-z_$]+(?: && ![A-Za-z_$]+)*\)/.test(appJs));
  ok('A3 apkFloatRefresh 视角优先通话那一位',
    /apkFloatRefresh = function\s*\(\)[\s\S]{0,1200}\.cid/.test(appJs));
  ok('A4 syncFloat 有 chat 承载分支（收通话窗 + 推聊天窗）',
    /XZ\.apkFloatMode\(\) === 'chat'/.test(cxJs) && /XZ\.apkFloatSync && hostCid/.test(cxJs));
  ok('A5 callState 暴露 startAt', /startAt: floatMeta \?/.test(cxJs));
  ok('A6 通话结束回 apkFloatRefresh 清通话条', /document\.hidden && XZ\.apkFloatRefresh/.test(cxJs));
  ok('A7 XzChatFloat 有通话条字段与构建/绘制',
    /private LinearLayout callBar, webBox;/.test(chatJava) &&
    /private LinearLayout buildCallBar\(\)/.test(chatJava) &&
    /private void paintCallBar\(\)/.test(chatJava));
  ok('A8 XzChatFloat 解析载荷 call', /o\.optJSONObject\("call"\)/.test(chatJava));
  ok('A9 通话条动作复用 sendAction（展开）/ 就地判定（其余）',
    /private void sendCallBar\(String action\)/.test(chatJava) &&
    /XzFloatView\.sendAction\(ctx, "expand"\)/.test(chatJava) &&
    /XzBridge\.callAction\(ctx, cid, action\)/.test(chatJava));
  ok('A10 通话条原生走秒', /private void startCallTicker\(\)/.test(chatJava) && /postDelayed\(this, 1000\)/.test(chatJava));
  ok('A11 收成小球时来了来电先摊开（已接通不再强行摊开）',
    /collapsed && "incoming"\.equals\(callState\)[\s\S]{0,80}!"incoming"\.equals\(prevCall\)/.test(chatJava));
  ok('A12 webChat 顶栏胶囊 + 通话条浮条（不进竖排）',
    /wrapper\.addView\(topStack/.test(chatJava) && /wrapper\.addView\(callBar/.test(chatJava) &&
    !/topStack\.addView\(callBar/.test(chatJava));
  ok('A13 XzFloatView 抽出静态 sendAction 并委托', /static void sendAction\(Context c, String action\)/.test(callJava) && /sendAction\(ctx, action\)/.test(callJava));
  ok('A14 设置页说明合并口径', /通话时只浮一个窗/.test(appJs));

  console.log('  -- A2. 同日三处收口（通知让路 / 输入法 / 误报提示 / 小窗滑动） --');
  ok('A15 Java 不再在每次触摸里无条件请键盘',
    !/setOnTouchListener\(\(v, ev\)/.test(chatJava) &&
    !/SOFT_INPUT_ADJUST_RESIZE\s*\n?\s*\|\s*WindowManager\.LayoutParams\.SOFT_INPUT_STATE_VISIBLE/.test(chatJava));
  ok('A16 输入法只在 focusin 请、失焦/窗口失焦收',
    /public void showKb\(\)/.test(chatJava) && /public void hideKb\(\)/.test(chatJava) &&
    /onWindowFocusChanged\(boolean hasWindowFocus\)/.test(chatJava) &&
    /private void hideKbSoft\(\)/.test(chatJava));
  ok('A17 浮窗页 focusin→showKb、点非输入区 blur+hideKb',
    /addEventListener\(['"]focusin['"][\s\S]{0,300}showKb/.test(appJs) &&
    /addEventListener\(['"]pointerdown['"][\s\S]{0,900}hideKb/.test(appJs));
  ok('A18 「主界面没在后台跑」误报提示已撤',
    !/deadEl\.className/.test(appJs) && !/主界面没在后台跑<\/b>/.test(appJs));
  ok('A19 小窗已显示时系统通知让路',
    /apkFloatLive/.test(appJs) && /apkFloatLive[\s\S]{0,260}['"]float['"]/.test(notifyJs));
  ok('A20 小窗矮时正文更好滑（v315）',
    /v315 · 聊天小窗太小时更好滑/.test(css) && /-webkit-overflow-scrolling:touch/.test(css) &&
    /@media \(max-height:430px\)/.test(css));
  ok('A21 通话条按钮先就地判定、失败才拉前台',
    /private void sendCallBar\(String action\)/.test(chatJava) &&
    /XzBridge\.callAction\(ctx, cid, action\)/.test(chatJava) &&
    /if \(!done\) XzFloatView\.sendAction\(ctx, action\)/.test(chatJava) &&
    /"expand"\.equals\(action\)/.test(chatJava));
  ok('A22 原生能回答「用户正在小窗里输入」',
    /static boolean isBusy\(\)/.test(chatJava) && /inputFocused/.test(chatJava) &&
    /public boolean chatFloatBusy\(\)/.test(read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java')) &&
    /chatFloatBusy: function \(\)/.test(read('js/native.js')));
  ok('A23 打字时来别人的消息不切人、改走系统通知',
    /chatFloatBusy[\s\S]{0,320}return false/.test(appJs) &&
    /force: !0|force: true|force: n/.test(appJs) && /force: true/.test(cxJs) &&
    /floatShown = XZ\.apkFloatSync\(o\) !== false/.test(notifyJs));
  ok('A24 收成小球时系统通知不让路（原生真状态优先，不只信 JS 镜像）',
    /apkFloatCollapsed/.test(appJs) &&
    /static boolean isCollapsed\(\)/.test(chatJava) &&
    /public boolean chatFloatCollapsed\(\)/.test(read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java')) &&
    /chatFloatCollapsed: function \(\)/.test(read('js/native.js')) &&
    /XZ\.native\.chatFloatCollapsed/.test(appJs) &&
    /ballNow/.test(notifyJs) &&
    /private static void notifyCollapsed\(boolean on\)/.test(chatJava) &&
    /notifyCollapsed\(true\)/.test(chatJava) && /notifyCollapsed\(false\)/.test(chatJava));
  ok('A25 有草稿也不切人（setDraft 桥 + 网页定时回报）',
    /private boolean draft;/.test(chatJava) && /public void setDraft\(final boolean d\)/.test(chatJava) &&
    /inputFocused/.test(chatJava) && /setDraft/.test(appJs));
  ok('A26 WebView 顶部内距按顶栏实际高度算（通话条不算进来）',
    /private LinearLayout webTop;/.test(chatJava) && /private void syncWebTopPad\(\)/.test(chatJava) &&
    /addOnLayoutChangeListener/.test(chatJava) && /syncWebTopPad\(\);\s*placeCallBar\(\);/.test(chatJava));
  ok('A27 解锁且小窗能接/拒时不再叠全屏来电通知',
    /public boolean isLocked\(\)/.test(read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java')) &&
    /isLocked: function \(\)/.test(read('js/native.js')) &&
    /if \(floatCan && !locked\) return false;/.test(cxJs) && /syncFloat\(\);\s*\n\s*nativeCallShown = callNoticeShow\(\)/.test(cxJs));
  ok('A28 通话条/通话窗的字由网页按语言交来',
    /callLabels = function\s*\(\)/.test(appJs) &&
    /callLabels: [A-Za-z_$]+ \? (?:XZ|t)\.callLabels\(\)/.test(appJs) &&
    /labels: \(XZ\.callLabels \? XZ\.callLabels\(\) : null\)/.test(cxJs) &&
    /lbAnswer/.test(chatJava) && /lbAnswer/.test(callJava));
  ok('A29 死代码清掉：主进程心跳与 .float-dead',
    !/var aliveCh = null/.test(appJs) && !/alivePing/.test(appJs) && !/\.float-dead\{/.test(css));
  ok('A30 通话条浮在顶栏下面、不进顶栏排版流；按钮默认收起，点开才出现',
    /wrapper\.addView\(topStack[\s\S]{0,600}wrapper\.addView\(callBar/.test(chatJava) &&
    !/topStack\.addView\(callBar/.test(chatJava) &&
    /callPriText\.setVisibility\(open \? View\.VISIBLE : View\.GONE\)/.test(chatJava) &&
    /callSecText\.setVisibility\(open \? View\.VISIBLE : View\.GONE\)/.test(chatJava) &&
    /private void toggleCallActions\(\)/.test(chatJava) &&
    /ballCallSec\.setText\(incoming \? lbReject : lbHangup\)/.test(chatJava));
  ok('A31 APK 小窗「+」放开完整功能排（iQOO Neo7）',
    !/#cxNavPop > button:not\(\[data-act="pic"\]\)/.test(css) &&
    /html\[data-float\] #cxNavPop\{flex-wrap:wrap/.test(css));
  ok('A32 小窗键盘偶尔不弹：点输入框显式请 + 原生补两拍',
    /private void requestKbSoft\(final int attempt\)/.test(chatJava) &&
    /private boolean kbVisibleSoft\(\)/.test(chatJava) &&
    /kbVisibleSoft\(\)\) requestKbSoft\(attempt \+ 1\)/.test(chatJava) &&
    /if \(kbEditable\(e\.target\)\) \{[\s\S]{0,400}kbNat\.showKb/.test(appJs));
  ok('A33 通话条带回联系人头像、点状态文字开合按钮',
    /private ImageView callAvaImg;/.test(chatJava) && /callAvaImg\.setImageBitmap/.test(chatJava) &&
    /toggleCallActions\(\)/.test(chatJava) &&
    /callAvaTxt\.setText\(currentName/.test(chatJava));
  ok('A34 小窗写长文占满整窗 · ↗ 前落草稿 · 通话条按钮大字不裁',
    /html\[data-float\] \.cx-bigpad\{height:100%/.test(css) &&
    /XZ\.cxDraftFlush = cxDraftFlush/.test(cxJs) &&
    /private void openMainChatNow\(\)/.test(chatJava) &&
    /XZ\.cxDraftFlush/.test(chatJava) &&
    /t\.setMinWidth\(dp\(38\)\)/.test(chatJava) && /t\.setMinHeight\(dp\(26\)\)/.test(chatJava));
  ok('A35 通话中收成小球不被下一次同步强行摊开；换一位先收键盘',
    /String prevCall = callState;/.test(chatJava) &&
    /collapsed && "incoming"\.equals\(callState\)[\s\S]{0,80}!"incoming"\.equals\(prevCall\)/.test(chatJava) &&
    !/if \(collapsed && !callState\.isEmpty\(\)/.test(chatJava) &&
    /private void togglePicker\(boolean on\) \{[\s\S]{0,700}hideKbSoft\(\);[\s\S]{0,80}paintPicker\(\)/.test(chatJava));
  /* 2026-12-04 华为畅享70X：可聚焦浮层常驻会占住别的应用的输入法；
     摊开这一拍又是 NOT_FOCUSABLE 建的，showKb 不借焦点就打不开自己的键盘。 */
  ok('A36 输入法焦点只在打字时借：常态不可聚焦、apply 不再无条件改可聚焦',
    /private void setKbFocus\(boolean on\)/.test(chatJava) &&
    /FLAG_NOT_FOCUSABLE/.test(chatJava) &&
    /WindowManager\.LayoutParams\.SOFT_INPUT_ADJUST_NOTHING/.test(chatJava) &&
    /if \(webChat && lp != null\) \{\s*if \(!inputFocused\) baseY = lp\.y;\s*setKbFocus\(inputFocused\);/.test(chatJava) &&
    /private void showKbSoft\(\) \{\s*inputFocused = true;\s*setKbFocus\(true\);/.test(chatJava) &&
    /private void hideKbSoft\(\) \{[\s\S]{0,1200}setKbFocus\(false\);/.test(chatJava));
  ok('A37 返回键收键盘后交还焦点（focusout 不派也不能一直占着）',
    /private boolean kbShown;/.test(chatJava) && /private final Runnable kbRelease/.test(chatJava) &&
    /inputFocused && !kbVisibleSoft\(\)\) hideKbSoft\(\)/.test(chatJava) &&
    /root\.postDelayed\(kbRelease, 500\)/.test(chatJava));
  /* 2026-12-20（用户：「APK 悬浮小框一定要关闭通话才能关闭这个通话小框，非常反人类」）：
     关闭小窗只管收悬浮窗，不再用「通话中先挂断再收起」拦人；通话留在 App 里继续。 */
  ok('A38 通话中也能直接关闭小窗（顶栏 × 与 ⋯ → 关闭小窗都不再被通话挡住）',
    !/lbBusy/.test(chatJava) && !/toastBusy/.test(chatJava) &&
    !/通话中先挂断再收起/.test(appJs) &&
    !/onCall\)\s*toastBusy/.test(chatJava) &&
    /if \(hit\(closeText, e\)\) \{[\s\S]{0,220}\bremove\(\);/.test(chatJava) &&
    /关闭小窗[\s\S]{0,900}else remove\(\);/.test(chatJava) &&
    !/callState != null && !callState\.isEmpty\(\)\) toastBusy/.test(chatJava));
  /* 2026-12-20（用户：「每次打开悬浮小框会灰屏，不会马上显示里面的正常内容」）：
     浮窗页首帧先盖最近消息预览 + 「正在打开聊天…」，网页 ready 后收遮层并逼重绘；
     最长 6 秒没挂上就回落原生简版；index.html 在最早期就藏掉 #boot。 */
  ok('A39 浮窗开窗不灰屏：占位层 + ready/fail 桥 + 重绘兜底 + 提前藏开屏',
    /private View webLoadMask;/.test(chatJava) && /private View buildWebLoadMask\(\)/.test(chatJava) &&
    /@JavascriptInterface public void ready\(\)/.test(chatJava) &&
    /@JavascriptInterface public void fail\(final String why\)/.test(chatJava) &&
    /private void kickWebRepaint\(\)/.test(chatJava) &&
    /private void fallbackNativeChat\(\)/.test(chatJava) &&
    /webChat && !forceNativeChat|!forceNativeChat && buildChatWeb|"chat"\.equals\(mode\) && !forceNativeChat && buildChatWeb\(\)/.test(chatJava) &&
    /function floatKick\(\)/.test(appJs) && /XZ\.floatKick = floatKick/.test(appJs) &&
    /fn\.ready\(\)/.test(appJs) && /fn\.fail\(/.test(appJs) &&
    /xz-float-early/.test(read('index.html')) &&
    /html\.xz-float-early #boot/.test(read('index.html')));
  /* 2026-12-23（用户：「挂的通话时长为什么不显示在圈起来的地方，反而在下面一排挡住了
     小框原本的大小长度形状」）：通话状态写进顶栏胶囊名字右边那一格；下面那条通话条
     平时 GONE，只在点状态字摊开接听/拒绝/展开/挂断时才出现。 */
  ok('A40 通话状态写进顶栏胶囊（名字右边），通话条只在摊开按钮时才露',
    /private TextView callHeadText;/.test(chatJava) &&
    /callHeadText = new TextView\(ctx\)/.test(chatJava) &&
    /callHeadText\.setOnClickListener\(v -> toggleCallActions\(\)\)/.test(chatJava) &&
    /private void setCallStatusText\(String txt\)/.test(chatJava) &&
    /callHeadText\.setVisibility\(on \? View\.VISIBLE : View\.GONE\)/.test(chatJava) &&
    /callBar\.setVisibility\(on && open \? View\.VISIBLE : View\.GONE\)/.test(chatJava) &&
    /setCallStatusText\(\(callVideo \? lbVideo : lbVoice\) \+ " · " \+ callClock\(\)\)/.test(chatJava) &&
    /host\.postDelayed\(this, 1000\)/.test(chatJava));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(rootDir, p);
    if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(8996, '127.0.0.1', r));

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    /* 2026-12-05：有的机器 Chrome 会带一个 chrome-extension://…/audio.html（type 也是 page），
       取第一枚 page 会连到扩展页，导航与 evaluate 都不响应。只认 about:blank 或 http。 */
    const page = (list || []).find(t => t.type === 'page' && t.url === 'about:blank') ||
      (list || []).find(t => t.type === 'page' && !/^(chrome|devtools|chrome-extension):/.test(t.url));
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); } return false; };
    const hidden = async (on) => {
      await ev(`(function(){try{Object.defineProperty(document,'hidden',{configurable:true,get:function(){return ${on ? 'true' : 'false'}}})}catch(e){};document.dispatchEvent(new Event('visibilitychange'));return 1})()`);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.Capacitor={isNativePlatform:function(){return true},isNative:true};
      window.capacitorLocalNotifications={LocalNotifications:{checkPermissions:function(){return Promise.resolve({display:'granted'})},requestPermissions:function(){return Promise.resolve({display:'granted'})},schedule:function(){return Promise.resolve({})},addListener:function(){}}};
      window.__chat=null;window.__chatN=0;window.__fs=[];window.__fh=0;window.__cfHide=0;window.__busy=false;window.__notified=0;
      window.XZAndroid={getSafeTop:function(){return 0},isStatusBarShown:function(){return true},setStatusBarColor:function(){},
        canDrawOverlays:function(){return true},
        floatPerm:function(){return true},floatAsk:function(){},
        floatSync:function(j){window.__fs.push(String(j))},floatHide:function(){window.__fh++},
        chatFloat:function(j){window.__chat=JSON.parse(j);window.__chatN++},chatFloatHide:function(){window.__cfHide++},
        chatFloatBusy:function(){return !!window.__busy;},
        /* 原生真状态：小球／展开（2026-12-05）——网页的 apkFloatLive 必须读这一枚，
           不能只信 JS 镜像（收球那一刻主 WebView 常被冻住，回写不一定到）。 */
        chatFloatCollapsed:function(){return !!window.__ball;},
        chatFloatResetSize:function(){},chatFloatResetPos:function(){},
        notify:function(){window.__notified++;},callNotify:function(){},callCancel:function(){}};`
    });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    const startCall = async () => {
      await ev(`(function(){XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.3,ringMax:0.4,noAutoHangup:true,voiceGreetProb:0,talkEnable:false});return 1})()`);
      await ev(`XZ.openCall('voice')`);
      return await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 6000);
    };
    const endCall = async () => {
      await ev(`(function(){if(XZ.callState())XZ.callFloatAction('hangup');return 1})()`);
      await until(`!XZ.callState()`, 5000);
      await until(`!document.querySelector('.call-ov')`, 5000);
    };

    await nav();
    await ev(`localStorage.removeItem('xuzika-chatfloat-mode')`);

    console.log('  -- B. 聊天窗承载通话（floatSync 不调） --');
    await ev(`XZ.apkFloatSet(true)`);
    ok('B1 聊天小窗开着且是 chat 模式', await ev(`XZ.apkFloatOn() && XZ.apkFloatMode()==='chat'`));
    const conn = await startCall();
    ok('B2 通话接通', conn);
    await ev(`window.__fs=[];window.__chat=null`);
    await hidden(true);
    await sleep(500);
    ok('B3 后台只落聊天窗：floatSync 0 次', await ev(`window.__fs.length===0`), 'n=' + await ev(`window.__fs.length`));
    ok('B4 聊天窗载荷带通话态', await ev(`!!(window.__chat && window.__chat.call && window.__chat.call.state==='connected')`), JSON.stringify(await ev(`window.__chat && window.__chat.call`)));
    ok('B5 聊天窗载荷带计时起点', await ev(`!!(window.__chat && window.__chat.call && window.__chat.call.startAt>0)`));
    ok('B6 callState 暴露 startAt', await ev(`!!(XZ.callState() && XZ.callState().startAt>0)`));

    console.log('  -- C. 字幕横条不合并（独立通话小窗） --');
    await ev(`window.__fs=[];window.__chat=null`);
    await ev(`XZ.apkFloatSetMode('caption')`);
    await hidden(true);
    await sleep(500);
    ok('C1 caption 下 floatSync 恢复', await ev(`window.__fs.length>0`), 'n=' + await ev(`window.__fs.length`));
    ok('C2 通话小窗载荷 state=connected', await ev(`(function(){var a=window.__fs[window.__fs.length-1];if(!a)return false;return JSON.parse(a).state==='connected'})()`));
    ok('C3 caption 的聊天窗载荷不带 call', await ev(`!(window.__chat && window.__chat.call)`));

    console.log('  -- D. 切回聊天窗仍只一个 --');
    await ev(`window.__fs=[];window.__chat=null`);
    await ev(`XZ.apkFloatSetMode('chat')`);
    await hidden(true);
    await sleep(500);
    ok('D1 chat 下 floatSync 又回到 0', await ev(`window.__fs.length===0`), 'n=' + await ev(`window.__fs.length`));
    ok('D2 聊天窗重新带通话态', await ev(`!!(window.__chat && window.__chat.call && window.__chat.call.state==='connected')`));

    console.log('  -- E. 挂断后通话条清空 --');
    await ev(`window.__chat=null`);
    await endCall();
    await until(`!!(window.__chat && !window.__chat.call)`, 5000);
    ok('E1 通话条 call 清空', await ev(`!!(window.__chat && !window.__chat.call)`), JSON.stringify(await ev(`window.__chat && window.__chat.call`)));
    ok('E2 通话态已结束', await ev(`!XZ.callState()`));

    console.log('  -- F. 关掉聊天小窗 → 独立通话小窗（反向） --');
    await ev(`XZ.apkFloatSet(false)`);
    await ev(`window.__fs=[];window.__chat=null`);
    const conn2 = await startCall();
    ok('F1 第二通接通', conn2);
    await hidden(true);
    await sleep(500);
    ok('F2 聊天小窗关着时 floatSync 照旧落窗', await ev(`window.__fs.length>0`), 'n=' + await ev(`window.__fs.length`));
    ok('F3 通话小窗载荷 state=connected', await ev(`(function(){var a=window.__fs[window.__fs.length-1];if(!a)return false;return JSON.parse(a).state==='connected'})()`));
    ok('F4 没有聊天窗载荷', await ev(`!window.__chat || !window.__chat.call`));
    await endCall();

    console.log('  -- H. 打字时来别人的消息：不切人，改走系统通知 --');
    await ev(`localStorage.setItem('xuzika-chatfloat','1'); XZ.apkFloatSet(true); XZ.apkFloatSetMode('chat');
      XZ.data.settings.bgNotify = true; XZ.data.activeChat='c0'; window.__FOREGROUND=false;`);
    await hidden(true);
    await ev(`window.__busy=false; window.__chat=null; XZ.apkFloatSync({cid:'c0', body:'基线'})`);
    ok('H1 基线：小窗停在 c0', await ev(`!!(window.__chat && window.__chat.cid==='c0')`), JSON.stringify(await ev(`window.__chat && window.__chat.cid`)));
    await ev(`window.__busy=true; window.__chat=null; window.__notified=0`);
    const h2 = await ev(`XZ.notify.send({ cid:'cX', body:'别人的消息', src:'chat' })`);
    ok('H2 正打字：拒绝把窗切到 cX', await ev(`!window.__chat`), 'send=' + h2);
    ok('H3 正打字：这条改走系统通知', h2 === 'bg' && await ev(`window.__notified===1`), 'send=' + h2 + ' n=' + await ev(`window.__notified`));
    await ev(`window.__busy=false; window.__chat=null; window.__notified=0`);
    const h4 = await ev(`XZ.notify.send({ cid:'cX', body:'别人的消息', src:'chat' })`);
    ok('H4 没在打字：切到 cX，通知让路', h4 === 'float' && await ev(`!!(window.__chat && window.__chat.cid==='cX')`), 'send=' + h4);
    await ev(`window.__busy=true; window.__chat=null; XZ.apkFloatSync({ cid:'cY', body:'来电/换一位', force:true })`);
    ok('H5 force：来电/用户换人仍然切过去', await ev(`!!(window.__chat && window.__chat.cid==='cY')`), JSON.stringify(await ev(`window.__chat && window.__chat.cid`)));
    await ev(`window.__busy=false`);
    /* I1/I2 走「老包没有 chatFloatCollapsed 桥」那条回落：只信 JS 镜像。
       新包的原生真状态在 I3/I4 里量。 */
    await ev(`window.__ballCFC = XZ.native.chatFloatCollapsed; XZ.native.chatFloatCollapsed = null;
      XZ.apkFloatCollapsed(true);`);
    ok('I1 老包回落：镜像说小球，系统通知不让路', await ev(`XZ.apkFloatLive()===false`));
    await ev(`XZ.apkFloatCollapsed(false); XZ.native.chatFloatCollapsed = window.__ballCFC;`);
    ok('I2 展开态：通知让路恢复', await ev(`XZ.apkFloatLive()===true`));
    /* 2026-12-05：原生真状态优先。收球那一刻主 WebView 可能被冻住，JS 镜像没跟上——
       这时网页必须听原生的，不能继续把系统通知当成「小窗已经显示了」压掉。 */
    await ev(`XZ.apkFloatCollapsed(false); window.__ball=true;`);
    ok('I3 原生说小球：镜像没跟上也不让路', await ev(`XZ.apkFloatLive()===false`));
    await ev(`window.__ball=false; XZ.apkFloatCollapsed(false);`);
    ok('I4 原生说展开：恢复让路', await ev(`XZ.apkFloatLive()===true`));
    await ev(`window.__ball=true; window.__chat=null; window.__notified=0;`);
    const i5 = await ev(`XZ.notify.send({ cid:'c0', body:'小球时来的消息', src:'chat' })`);
    ok('I5 小球态真来一条：改走系统通知（不再被压掉）', i5 === 'bg' && await ev(`window.__notified===1`), 'send=' + i5);
    await ev(`window.__ball=false; window.__notified=0;`);

    ok('G 无页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }

  console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
