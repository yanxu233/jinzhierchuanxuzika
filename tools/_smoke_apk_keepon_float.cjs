/* ===========================================================
   _smoke_apk_keepon_float.cjs — 聊天小窗 / 屏幕常亮 / 小框回话卡入口（2026-11-28）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_apk_keepon_float.cjs（自起 8809）

   A. 静态：桥方法、XzChatFloat、网页四件套（apkFloat 系列/apkKeepOn 系列/面板/挂载联动）。
   B. mock XZAndroid（页面加载前注入）：canDrawOverlays=false 时面板给「去授权」，
      点击真的去；开小窗后 apkFloatSync 把名字与最后一句交出去；chatFloatHide 收干净。
   C. 常亮：开关直接生效；聊天页挂载/离开各调一次；开关关掉时聊天页不再要常亮。
   D. 反向对照：没有 XZAndroid 时 apk.on()=false、native 各口空转、面板明说「只在 APK」。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8809;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-kf-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const floatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
const qrJava = read('android-app/android/app/src/main/java/com/xuzika/app/QuickReplyActivity.java');
/* 2026-12-04：js/app.js 满盘后从 0.3.442 包恢复并格式化（XZ 被压成 t），
   源码判据统一把 t. 还原成 XZ. 再匹配；行为仍由 B/E 运行期兜。 */
const appJs = read('js/app.js').replace(/\bt\./g, 'XZ.');
const nativeJs = read('js/native.js');
const notifyJs = read('js/notify.js');
const cxJs = read('js/view-chuanxun.js');

const MOCK = `(function(){
  /* native.js 的 isNative 在模块加载时读 window.Capacitor——mock 必须比它早。 */
  window.Capacitor={isNativePlatform:function(){return true;}};
  /* native.available 要有 LN 才为真——通知隐私那行只在原生通知可用时露出。 */
  window.capacitorLocalNotifications={LocalNotifications:{
    checkPermissions:function(){return Promise.resolve({display:'granted'});},
    requestPermissions:function(){return Promise.resolve({display:'granted'});},
    schedule:function(){return Promise.resolve({});},
    addListener:function(){}
  }};
  window.__qr={keep:null,float:null,overlay:0,qr:null,reset:null};
  window.XZAndroid={
    getSafeTop:function(){return 20;},
    isStatusBarShown:function(){return false;},
    setStatusBarShown:function(){},
    setStatusBarColor:function(){},
    setKeepScreenOn:function(v){window.__qr.keep=v;},
    canDrawOverlays:function(){return window.__qr.canDraw===true;},
    openOverlaySettings:function(){window.__qr.overlay++;},
    chatFloat:function(s){window.__qr.float=s;},
    chatFloatHide:function(){window.__qr.float=null;},
    chatFloatResetSize:function(m){window.__qr.reset=m;},
    openQuickReply:function(cid){window.__qr.qr=cid;},
    setShortcuts:function(s){window.__qr.sc=JSON.parse(s);},
    widgetSync:function(s){window.__qr.w=JSON.parse(s);}
  };
})();`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态');
  ok('A1 桥七口齐', /setKeepScreenOn/.test(mainJava) && /openQuickReply/.test(mainJava) &&
    /chatFloat\(final String json\)/.test(mainJava) && /chatFloatHide\(\)/.test(mainJava) &&
    /chatFloatResetSize\(final String mode\)/.test(mainJava) &&
    /canDrawOverlays\(\)/.test(mainJava) && /openOverlaySettings\(\)/.test(mainJava));
  ok('A2 浮层走 TYPE_APPLICATION_OVERLAY 且先验权限', /TYPE_APPLICATION_OVERLAY/.test(floatJava) &&
    /Settings\.canDrawOverlays/.test(floatJava));
  ok('A3 浮条点「回」开小卡', /QuickReplyActivity\.open/.test(floatJava));
  ok('A4 小卡不进最近任务', /excludeFromRecents/.test(floatJava) || /FLAG_ACTIVITY_CLEAR_TOP/.test(qrJava));
  ok('A5 网页开关与同步口', /XZ\.apkFloatOn = function/.test(appJs) && /XZ\.apkFloatSync = function/.test(appJs));
  ok('A6 常亮三口', /XZ\.apkKeepOnOn = function/.test(appJs) && /XZ\.apkKeepOnSet = function/.test(appJs) && /XZ\.apkKeepOn = function/.test(appJs));
  ok('A7 两张面板', /XZ\.openChatFloatPanel = function/.test(appJs) && /XZ\.openKeepOnPanel = function/.test(appJs));
  ok('A8 native 四口都在', /setKeepScreenOn: function/.test(nativeJs) && /chatFloat: function/.test(nativeJs) &&
    /chatFloatHide: function/.test(nativeJs) && /openQuickReply: function/.test(nativeJs));
  ok('A9 来话挂浮层在通知之前判（不依赖通知开关）', /XZ\.apkFloatSync\(o\)/.test(notifyJs) &&
    notifyJs.indexOf('XZ.apkFloatSync(o)') < notifyJs.indexOf('if (!bgOn()) return \'off\';'));
  ok('A10 聊天页挂载/离开调常亮', /XZ\.apkKeepOn\(true\)/.test(cxJs) && /XZ\.apkKeepOn\(false\)/.test(cxJs));
  /* 2026-12-04：回前台收浮层统一走 apkFloatHideNow()（内部就是 chatFloatHide＋清 live 标记）。 */
  ok('A11 回前台收浮层', /visibilitychange[\s\S]{0,420}(chatFloatHide|apkFloatHideNow|be\()/.test(appJs));
  ok('A12 设置页两行的分叉', /=== ['"]chatfloat['"]/.test(appJs) && /=== ['"]keepon['"]/.test(appJs));
  ok('A13 动态快捷方式：桥 + data URI 带 cid', /public void setShortcuts\(/.test(mainJava) &&
    /ShortcutManager/.test(mainJava) && /"reply_" \+ cid/.test(mainJava) &&
    /getQueryParameter\("cid"\)/.test(mainJava) && /XZ\.switchContact\(c\)/.test(mainJava));
  ok('A14 网页推快捷方式（最近会话/节流/「回给」）', /XZ\.apkShortcutsSync = function/.test(appJs) &&
    /回给 /.test(appJs) && /(APK_SC_AT < 5000|5e3)/.test(appJs));
  ok('A14b 快捷方式带真头像且原生解码', /avatar: XZ\.apkAvatar/.test(appJs) && /shortcutIcon\(avatar\)/.test(mainJava) &&
    /Icon\.createWithBitmap/.test(mainJava));
  const coreJs = read('js/core.js');
  const manifestXml = read('android-app/android/app/src/main/AndroidManifest.xml');
  const widgetJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzWidgetProvider.java');
  const widgetInfo = read('android-app/android/app/src/main/res/xml/widget_chat_info.xml');
  const widgetConfig = read('android-app/android/app/src/main/java/com/xuzika/app/WidgetConfigureActivity.java');
  const widgetLayout = read('android-app/android/app/src/main/res/layout/widget_chat.xml');
  const keepJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzKeepAliveService.java');
  const keepJs = read('js/keepalive.js');
  ok('A15 小组件：provider + 元数据 + 布局 + 桥', /<receiver[\s\S]{0,120}\.XzWidgetProvider/.test(manifestXml) &&
    /APPWIDGET_UPDATE/.test(manifestXml) && /appwidget-provider/.test(widgetInfo) &&
    /widget_name/.test(widgetLayout) && /public void widgetSync\(/.test(mainJava));
  ok('A16 小组件：分人载荷 + seen 清零 + boot 全量刷', /XZ\.apkWidgetSync = function/.test(appJs) &&
    /XZ\.apkWidgetSeen/.test(coreJs) && /XZ\.apkWidgetSyncAll = function/.test(appJs));
  ok('A17 小组件：prefs 兜底 + 夜昼两套纸 + 点击直达', /xzk_widget/.test(widgetJava) &&
    /widget_bg_night/.test(widgetJava) && /setOnClickPendingIntent/.test(widgetJava));
  ok('A18 保活通知改 LOW 控制条且旧渠道删掉', /IMPORTANCE_LOW/.test(keepJava) &&
    /xuzika_keepalive_ctrl/.test(keepJava) && /deleteNotificationChannel\(CHANNEL_ID_OLD\)/.test(keepJava));
  ok('A19 保活音频换 WebAudio（不抢焦点、可并行）', /new AudioContext|AC\(\)/.test(keepJs) &&
    /createBufferSource/.test(keepJs) && !/new Audio\(/.test(keepJs) && !/requestAudioFocus/.test(keepJs));
  ok('A20 小组件大尺寸 + 回话钮 + lines + 尺寸切换', /widget_chat_big/.test(widgetJava) &&
    /widget_reply/.test(widgetJava) && /optJSONArray\("lines"\)/.test(widgetJava) &&
    /onAppWidgetOptionsChanged/.test(widgetJava) && /OPTION_APPWIDGET_MIN_WIDTH/.test(widgetJava));
  ok('A21 回完话清桌面徽标（core 两口）', /XZ\.apkWidgetSeen\(id\)/.test(coreJs));
  ok('A22 分人已读与真实未读数', /XZ\.markChatSeen = function/.test(coreJs) && /XZ\.chatUnread = function/.test(coreJs));
  ok('A23 浮条/组件载荷带头像与隐私',
    /avatar: [A-Za-z_$]+ === ['"]hidden['"] \? ['"]{2} : XZ\.apkAvatar\([A-Za-z_$]+\)/.test(appJs) &&
    /lock: [A-Za-z_$]+/.test(appJs) && /unread: [A-Za-z_$]+\.chatUnread/.test(appJs));
  /* 真头像解码：2026-11-30 起走 XzBitmap.decodeDataUrl(256) 采样解（原来直接
     BitmapFactory.decodeByteArray，相册原图会 OOM）；两条都算数，别钉死实现。 */
  ok('A24 原生浮条解真头像', /XzBitmap\.decodeDataUrl|BitmapFactory\.decodeByteArray/.test(floatJava) &&
    /avatarImg/.test(floatJava));
  const widgetSmall = read('android-app/android/app/src/main/res/layout/widget_chat.xml');
  const widgetBig = read('android-app/android/app/src/main/res/layout/widget_chat_big.xml');
  ok('A25 小组件两档都有真头像位', /widget_avatar_img/.test(widgetSmall) && /widget_avatar_img/.test(widgetBig) &&
    /setImageViewBitmap/.test(widgetJava));
  ok('A26 授权返回通知与快复夜间', /xz:apk-perm/.test(mainJava) && /EXTRA_NIGHT/.test(qrJava) &&
    /bg\.setColor\(paper\)/.test(qrJava));
  ok('A27 聊天窗/字幕/小卡与三档尺寸接到原生', /normMode/.test(floatJava) &&
    /"caption".equals\(m\)/.test(floatJava) && /buildChat/.test(floatJava) && /buildCaption/.test(floatJava) &&
    /buildCard/.test(floatJava) && /captionHeight/.test(floatJava) &&
    /apkFloatMode/.test(appJs) && /apkFloatSize/.test(appJs));
  ok('A27b 浮窗里能看左右气泡并直接回（含键盘避让）', /parseBubbles/.test(floatJava) &&
    /optJSONArray\("bubbles"\)/.test(floatJava) && /bubbleList/.test(floatJava) && /makeBubbleRow/.test(floatJava) &&
    /XzBridge\.sendOp\(ctx, cid, op, payload, 0\)/.test(floatJava) &&
    /kbListener/.test(floatJava) && /addOnGlobalLayoutListener/.test(floatJava) &&
    /SOFT_INPUT_ADJUST_PAN/.test(floatJava) && /XZ\.apkFloatBubbles = function/.test(appJs));
  ok('A27d 气泡长按引用、滚动保留、正在输入与 30 条容量', /bindBubbleQuote/.test(floatJava) &&
    /OP_REPLY_QUOTE/.test(floatJava) && /quickSayQuote/.test(coreJs) &&
    /captureScroll/.test(floatJava) && /restoreScroll/.test(floatJava) && /typingView/.test(floatJava) &&
    /currentBubbles\.size\(\) > 30/.test(floatJava) && /XZ\.cxTyping = function/.test(cxJs));
  ok('A27c 浮窗不出界：WindowMetrics＋安全区＋可用 × 真的点得动', /screenBounds/.test(floatJava) &&
    /getCurrentWindowMetrics/.test(floatJava) && /minY/.test(floatJava) &&
    /hit\(closeText, e\)/.test(floatJava) && /remove\(\)/.test(floatJava));
  ok('A28 右下角可自由调宽高且分模式记忆', /class ResizeGrip/.test(floatJava) &&
    /bindResize/.test(floatJava) && /KEY_CUSTOM \+ mode/.test(floatJava) &&
    /clampWidth/.test(floatJava) && /clampHeight/.test(floatJava) && /resetSize/.test(floatJava));
  ok('A29 小组件可固定联系人', /android:configure="com\.xuzika\.app\.WidgetConfigureActivity"/.test(widgetInfo) &&
    /BIND_PREFIX/.test(widgetJava) && /XzWidgetProvider\.bind/.test(widgetConfig) && /contactIndex/.test(widgetConfig));
  ok('A30 后台每条消息实时推给小窗（最近 30 句）', /pageHidden\(\)\s*&&\s*XZ\.apkFloatSync|document\.hidden && XZ\.apkFloatSync/.test(coreJs) &&
    /\.length - 30/.test(appJs) && /out\.size\(\) < 30/.test(floatJava));
  ok('A31 小球 / 语音播放 / 图片点开 / + 菜单', /buildBall/.test(floatJava) && /pos_ball/.test(floatJava) &&
    /playBubbleVoice/.test(floatJava) && /floatPlayVoice/.test(appJs) && /plusRow/.test(floatJava) &&
    /XzBridge\.OP_POKE/.test(floatJava) && /evalFloatJs/.test(mainJava));
  ok('A32 聊天 ScrollView 宽度 MATCH_PARENT（width=0 会把气泡全压没）',
    /box\.addView\(scroll, new LinearLayout\.LayoutParams\(ViewGroup\.LayoutParams\.MATCH_PARENT, 0, 1f\)\)/.test(floatJava));
  ok('A33 小球先落位置、收起时改尺寸也不丢', /buildBall\(sx, sy\)[\s\S]{0,80}saveBallPos\(\)/.test(floatJava) &&
    /if \(collapsed\) \{[\s\S]{0,120}int pw = o\.optInt\("sizeW"/.test(floatJava));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try {
        devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0;
      } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url))
      || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = (m.params && m.params.exceptionDetails) || {};
        errors.push(String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await evalJs("!!(window.XZ&&XZ.data&&XZ.apk&&XZ.apk.on()&&XZ.apkFloatSync)");
      if (!ready) await sleep(250);
    }
    ok('B0 桥 mock 就位且 apk.on() 认它', ready === true);

    console.log('\nB. 聊天小窗（mock 桥）');
    const b1 = await evalJs(`(function(){
      var g=null;
      XZ.groups().forEach(function(x){ if(!g&&x.scope==='public') g=x.id; });
      if(!g) g=(XZ.newGroup({name:'量具',scope:'public'})||{}).id;
      return !!g;
    })()`);
    ok('B1 有可用分组（浮条取名用）', b1 === true);
    await evalJs("XZ.apkFloatSet(true)");
    const b2 = await evalJs("localStorage.getItem('xuzika-chatfloat')==='1'");
    ok('B2 开关落本机偏好', b2 === true);
    const b2b = await evalJs("XZ.apkFloatMode()==='chat'&&XZ.apkFloatSize()==='medium'");
    ok('B2b 出厂是聊天窗＋标准大小', b2b === true);

    await evalJs(`XZ.apkFloatSync({cid:'c0',title:'序字卡 · 联系人',body:'浮一句测试'})`);
    await sleep(120);
    const b3 = await evalJs(`(function(){
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      return o?{cid:o.cid,name:o.name,last:o.last,night:typeof o.night==='boolean',
        mode:o.mode,size:o.size,safeTop:typeof o.safeTop==='number',
        lines:Array.isArray(o.lines)?o.lines:null}:null;
    })()`);
    ok('B3 浮条载荷带 cid/名字/最后一句', b3 && b3.cid === 'c0' && b3.last === '浮一句测试' && b3.night !== undefined,
      JSON.stringify(b3));
    ok('B3c 聊天窗模式与尺寸/安全区随载荷下发', b3 && b3.mode === 'chat' && b3.size === 'medium' && b3.safeTop >= 0,
      JSON.stringify(b3));
    await evalJs("XZ.apkFloatSetMode('card');XZ.apkFloatSetSize('large');XZ.apkFloatSync({cid:'c0',body:'小卡大档'})");
    await sleep(100);
    const b3d = await evalJs(`(function(){
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      return {mode:o&&o.mode,size:o&&o.size,m:localStorage.getItem('xuzika-chatfloat-mode'),s:localStorage.getItem('xuzika-chatfloat-size')};
    })()`);
    ok('B3d 切小卡/大档写偏好并立即更新载荷', b3d && b3d.mode === 'card' && b3d.size === 'large' &&
      b3d.m === 'card' && b3d.s === 'large', JSON.stringify(b3d));
    const b3f = await evalJs("window.__qr.reset==='card'");
    ok('B3f 点预设会清掉该模式手调尺寸', b3f === true);
    await evalJs("XZ.apkFloatSetMode('caption');XZ.apkFloatSetSize('medium')");

    await evalJs(`(function(){
      XZ.contact('c0').avatar='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      XZ.push('ta','未读一');XZ.push('ta','未读二');XZ.data.seen['chat:c0']=1;
      XZ.apkFloatSync({cid:'c0',title:'序字卡 · 联系人',body:'未读测试'});return true;
    })()`);
    await sleep(120);
    const b3b = await evalJs(`(function(){
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      return o?{unread:o.unread,avatar:!!o.avatar,lock:o.lock,lines:o.lines}:null;
    })()`);
    ok('B3b 浮条带真头像与两条未读', b3b && b3b.unread === 2 && b3b.avatar === true && b3b.lock === 'full',
      JSON.stringify(b3b));
    ok('B3b-lines 浮窗里带最近几句（不是只有一句）', Array.isArray(b3b.lines) &&
      b3b.lines.indexOf('TA：未读一') >= 0 && b3b.lines.indexOf('TA：未读二') >= 0,
      JSON.stringify(b3b && b3b.lines));

    await evalJs("XZ.push('ta','切后台也保留这一句');XZ.apkFloatRefresh()");
    await sleep(100);
    const b3e = await evalJs("(window.__qr.float?JSON.parse(window.__qr.float).last:'')==='切后台也保留这一句'");
    ok('B3e 没有新消息时也能用当前会话恢复浮条', b3e === true);

    await evalJs("XZ.native.chatFloatHide()");
    const b4 = await evalJs("window.__qr.float===null");
    ok('B4 收浮层走得到桥', b4 === true);

    await evalJs("XZ.openChatFloatPanel()");
    await sleep(350);
    const b5 = await evalJs(`(function(){
      var t=document.body.textContent;
      return { title:t.indexOf('聊天小窗')>=0, noPerm:t.indexOf('还没授权')>=0, goBtn:!!document.querySelector('#cfGo'),
        modes:document.querySelectorAll('#cfMode button').length,sizes:document.querySelectorAll('#cfSize button').length };
    })()`);
    ok('B5 面板报「还没授权」并给去授权钮', b5 && b5.title && b5.noPerm && b5.goBtn, JSON.stringify(b5));
    /* 2026-12-05：聊天三档＋陪伴三档＝六枚模式，尺寸仍是三档。 */
    ok('B5b 面板有六档模式与三档大小', b5 && b5.modes === 6 && b5.sizes === 3, JSON.stringify(b5));
    await evalJs(`(function(){
      var m=document.querySelector('#cfMode [data-cf-mode="card"]');if(m)m.click();
      var s=document.querySelector('#cfSize [data-cf-size="small"]');if(s)s.click();return true;
    })()`);
    await sleep(100);
    const b5c = await evalJs("XZ.apkFloatMode()==='card'&&XZ.apkFloatSize()==='small'&&document.querySelector('#cfMode .on').getAttribute('data-cf-mode')==='card'&&window.__qr.reset==='card'");
    ok('B5c 真点模式与尺寸会落档并刷新选中态', b5c === true);
    await evalJs("XZ.apkFloatSetMode('caption');XZ.apkFloatSetSize('medium')");
    await evalJs("var b=document.querySelector('#cfGo'); if(b) b.click();");
    await sleep(120);
    const b6 = await evalJs("window.__qr.overlay>0");
    ok('B6 去授权跳系统设置页（桥被叫到）', b6 === true);
    await evalJs("window.__qr.canDraw=true;document.dispatchEvent(new CustomEvent('xz:apk-perm'))");
    await sleep(120);
    const b6b = await evalJs("(document.querySelector('#cfPerm')||{}).textContent==='已授权'");
    ok('B6b 从系统授权页回来面板当场刷新', b6b === true);
    await evalJs("if(XZ.closeSheet)XZ.closeSheet();");
    await sleep(200);
    /* 2026-11-30：游戏里那枚小框要像微信一样实时走字——不能只在 notify.send
       那条路更新；这里把 document.hidden 冒充成 true，推一条消息看载荷。 */
    const live = await evalJs(`(function(){
      try{ Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}}); }catch(e){}
      window.__qr.float=null;
      XZ.push('ta','实时一句',null,'c0');
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      try{ delete document.hidden; }catch(e){}
      return o?{last:o.last,lines:o.lines}:null;
    })()`);
    ok('B6c 后台每落一条就实时推给小窗（含这一句）',
      live && /实时一句/.test(live.last) && (live.lines||[]).some(function(s){return s.indexOf('实时一句')>=0;}),
      JSON.stringify(live));
    /* APK 里只留系统浮层；站内网页浮窗不应盖在自家设置页上。 */
    await evalJs("XZ.apkFloatSet(true);XZ.go('cards')"); await sleep(900);
    const apkNoWeb = await evalJs("(function(){var e=document.querySelector('#xzWebFloat');return !e||getComputedStyle(e).display==='none';})()");
    ok('B6h APK 里不出现站内网页浮窗（只留系统浮层）', apkNoWeb === true, String(apkNoWeb));
    await evalJs("XZ.go('home')"); await sleep(500);

    const bubbleSeed = await evalJs(`(function(){
      var me=XZ.push('me','我在左',null,'c0');
      var ta=XZ.push('ta','TA 在右',null,'c0');
      XZ.apkFloatSync({cid:'c0',body:'TA 在右'});
      return {me:me.id,ta:ta.id};
    })()`);
    await sleep(80);
    const bubblePayload = await evalJs(`(function(){
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      return o?{bubbles:o.bubbles,typing:o.typing,unread:o.unread}:null;
    })()`);
    ok('B6d 结构化气泡带方向、id 与未读', bubblePayload && Array.isArray(bubblePayload.bubbles) &&
      bubblePayload.bubbles.some(function(b){return b.id===bubbleSeed.me&&b.from==='me'&&b.text==='我在左';}) &&
      bubblePayload.bubbles.some(function(b){return b.id===bubbleSeed.ta&&b.from==='ta'&&b.text==='TA 在右';}) &&
      typeof bubblePayload.unread==='number', JSON.stringify({seed:bubbleSeed, unread:bubblePayload&&bubblePayload.unread, bubbles:bubblePayload&&bubblePayload.bubbles}));

    await evalJs(`(function(){try{Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});}catch(e){}return true;})()`);
    await evalJs(`(function(){
      XZ.push('ta','',{kind:'image',imgKind:'image',inline:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='},'c0');
      XZ.push('me','',{kind:'voice',media:'',inline:'',dur:12},'c0');
      XZ.apkFloatSync({cid:'c0',body:'图片与语音'});
      return true;
    })()`);
    await sleep(1100);
    const mediaPayload = await evalJs(`(function(){
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      var bs=(o&&o.bubbles)||[];
      return {image:bs.filter(function(b){return b.kind==='image';}).pop(),
        voice:bs.filter(function(b){return b.kind==='voice';}).pop()};
    })()`);
    ok('B6e 图片有缩略图、语音带时长', mediaPayload && mediaPayload.image &&
      /^data:image\//.test(mediaPayload.image.thumb||'') && mediaPayload.voice && mediaPayload.voice.dur===12,
      JSON.stringify(mediaPayload));
    await evalJs(`(function(){try{delete document.hidden;}catch(e){}return true;})()`);

    const quoted = await evalJs(`(function(){
      var ok=XZ.quickSayQuote('c0',JSON.stringify({text:'引用这句回话',mid:'${bubbleSeed.ta}'}),'float-quote-test');
      var ms=XZ.chat('c0').msgs||[], m=ms[ms.length-1];
      return {ok:ok,text:m&&m.text,quote:m&&m.quote};
    })()`);
    ok('B6f 浮窗引用发送落进同一句的 m.quote', quoted && quoted.ok && quoted.text==='引用这句回话' &&
      quoted.quote && quoted.quote.text==='TA 在右', JSON.stringify(quoted));

    const typingPayload = await evalJs(`(function(){
      var old=XZ.cxTyping;
      XZ.cxTyping=function(c){return c==='c0';};
      XZ.apkFloatSync({cid:'c0',body:''});
      var o=window.__qr.float?JSON.parse(window.__qr.float):null;
      XZ.cxTyping=old;
      return o&&o.typing;
    })()`);
    ok('B6g 正在输入状态下发给原生', typingPayload === true);

    const cap = await evalJs(`(function(){
      for(var i=0;i<35;i++) XZ.push('ta','容量'+i,null,'c0');
      var bs=XZ.apkFloatBubbles('c0');
      return {n:bs.length,first:bs[0]&&bs[0].text,last:bs[bs.length-1]&&bs[bs.length-1].text};
    })()`);
    ok('B6h 原生与网页都只保留最近 30 条', cap && cap.n===30 && cap.first==='容量5', JSON.stringify(cap));

    console.log('\nC. 屏幕常亮（mock 桥）');
    await evalJs("XZ.apkKeepOnSet(true)");
    const c1 = await evalJs("window.__qr.keep===true && localStorage.getItem('xuzika-keepon')==='1'");
    ok('C1 开关当场生效并落偏好', c1 === true);
    const keepCalls = await evalJs("window.__qr.keep");
    await evalJs("location.hash='#/cards'");
    await sleep(500);
    const c2 = await evalJs("window.__qr.keep===false");
    ok('C2 离开聊天页交回系统', c2 === true, JSON.stringify(keepCalls));
    await evalJs("location.hash='#/home'");
    await sleep(700);
    const c3 = await evalJs("window.__qr.keep===true");
    ok('C3 回到聊天页重新常亮', c3 === true);
    await evalJs("XZ.apkKeepOnSet(false);location.hash='#/cards'");
    await sleep(500);
    const c4 = await evalJs("window.__qr.keep===false && localStorage.getItem('xuzika-keepon')===null");
    ok('C4 关掉后不再要常亮', c4 === true);
    await evalJs("location.hash='#/home'");
    await sleep(600);

    console.log('\nE. 动态快捷方式 + 小组件（mock 桥）');
    const e1 = await evalJs("XZ.apkShortcutsSync(true)");
    const e2 = await evalJs(`(function(){
      var a=window.__qr.sc||[];
      return { n:a.length, label:(a[0]||{}).label||'', cid:(a[0]||{}).cid||'', avatar:!!(a[0]||{}).avatar };
    })()`);
    ok('E1 快捷方式推出「回给 · 最近一位」并带头像', e1 === true && e2 && e2.n >= 1 &&
      e2.label.indexOf('回给 ') === 0 && e2.cid === 'c0' && e2.avatar === true, JSON.stringify(e2));
    const e3 = await evalJs("XZ.apkShortcutsSync() === false");
    ok('E2 5 秒内不重推（节流）', e3 === true);

    /* 大尺寸那两行旧话要先有历史消息才推得出来。 */
    await evalJs("XZ.push('me','旧话一');XZ.push('ta','旧话二');''");
    await evalJs("XZ.apkWidgetSync({cid:'c0',last:'桌面这一句',unread:2})");
    await sleep(120);
    const e4 = await evalJs(`(function(){
      var w=window.__qr.w||{};
      return { cid:w.cid,name:w.name,last:w.last,unread:w.unread,
        night:typeof w.night==='boolean',lines:(w.lines||[]).length,contacts:(w.contacts||[]).length };
    })()`);
    ok('E3 小组件载荷带名字/最后一句/未读/旧话/联系人索引', e4 && e4.cid === 'c0' && e4.last === '桌面这一句' &&
      e4.unread === 2 && e4.night !== undefined && e4.lines >= 1 && e4.contacts >= 1, JSON.stringify(e4));
    await evalJs("window.XZ.switchContact('c0')");
    await sleep(120);
    const e5 = await evalJs("(window.__qr.w||{}).unread===0");
    ok('E4 切到这一位桌面徽标收掉', e5 === true);
    /* 回完话也清：这条以前走广播，不经过 switchContact，徽标一直亮着。 */
    await evalJs("XZ.apkWidgetSync({cid:'c0',last:'再来一句',unread:2})");
    await evalJs("XZ.notify.quickSay('c0','通知里回了这句')");
    await sleep(200);
    const e6 = await evalJs("(window.__qr.w||{}).unread===0");
    ok('E5 在通知里回完话桌面徽标也收掉', e6 === true);

    /* 锁屏隐私档：mock 桥在，面板露出三枚；点「只显示名字」写设置。 */
    await evalJs("XZ.openNotifySettings()");
    await sleep(350);
    const e7 = await evalJs(`(function(){
      var b=document.querySelectorAll('#stNotifyLock button');
      return { n:b.length, labels:Array.prototype.map.call(b,function(x){return x.textContent;}).join('/') };
    })()`);
    ok('E6 锁屏隐私三枚都在面板上', e7 && e7.n === 3 && e7.labels.indexOf('完全隐藏') >= 0,
      JSON.stringify(e7));
    await evalJs(`(function(){
      var b=document.querySelector('#stNotifyLock [data-lock="name"]');
      if(b) b.click(); return !!b;
    })()`);
    await sleep(120);
    const e8 = await evalJs("XZ.data.settings.notifyLock==='name'");
    ok('E7 点「只显示名字」写进设置', e8 === true);
    await evalJs("XZ.apkFloatSync({cid:'c0',title:'序字卡 · 联系人',body:'这句不该露出'});XZ.apkWidgetSync({cid:'c0',last:'这句也不该露出',unread:2})");
    await sleep(120);
    const e8b = await evalJs(`(function(){
      var f=window.__qr.float?JSON.parse(window.__qr.float):null;
      var w=window.__qr.w||{};
      return {float:f&&f.last,widget:w.last,lines:(f&&f.lines||[]).length,bubbles:(f&&f.bubbles||[]).length,avatar:!!w.avatar};
    })()`);
    ok('E8 隐私档同步到浮条与小组件', e8b && e8b.float === '收到一条新消息' &&
      e8b.widget === '收到一条新消息' && e8b.lines === 0 && e8b.bubbles === 0 && e8b.avatar === true, JSON.stringify(e8b));
    await evalJs("XZ.data.settings.notifyLock='full'");

    console.log('\nF. 反向对照（拆掉桥）');
    await evalJs("delete window.XZAndroid;delete window.__qr;");
    const d1 = await evalJs("XZ.apk.on()===false");
    ok('D1 桥没了 apk.on() 即假', d1 === true);
    const d2 = await evalJs("XZ.native.setKeepScreenOn(true)===false && XZ.native.chatFloat({})===false && XZ.native.chatFloatResetSize('caption')===false");
    ok('D2 native 各口空转', d2 === true);
    const d3 = await evalJs("XZ.apkFloatCanDraw()===false && XZ.apkFloatOpenPerm()===false");
    ok('D3 浮窗口也空转', d3 === true);

    console.log('\nE. 收尾');
    ok('E1 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL runner: ' + (e && e.message));
    if (errors.length) console.log('  console: ' + errors.slice(0, 5).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
