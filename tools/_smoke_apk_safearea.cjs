/* ===========================================================
   _smoke_apk_safearea.cjs — APK 顶部安全区 ＋ 系统状态栏开关
   跑法：node tools/_smoke_apk_safearea.cjs（自起 8802 server）

   背景：Android WebView 里 env(safe-area-inset-top) 恒为 0，
   全屏沉浸时顶栏从物理顶边 20px 起跑，被挖孔/刘海压住。
   原生把真实高度经 window.XZAndroid 交给网页，写进 --xzk-safe-top；
   主页圆钮/头像、内页页眉/返回键、抽屉列表全吃这一个变量。

   量这些（带浏览器反向对照）：
     A. 无 XZAndroid：变量不挂、顶栏 20、面板无状态栏开关
     B. 有桥 + 全屏：真实高度进变量，圆钮/头像/页眉/抽屉一起下移
     C. 手动 --cx-top-shift 与真实安全区叠加（全屏默认 -20，显式 0 保留旧起点）
     D. 显示系统状态栏：变量归零、顶栏回 20、状态栏颜色跟主题
     E. 面板开关只在 APK 出现，真 dispatch change 能切换
     F. 全程无控制台异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8802;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-safe-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = Number(process.env.XZ_VW || 430), VH = Number(process.env.XZ_VH || 920);
const SAFE = Number(process.env.XZ_SAFE || 32);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

const nativeJava = fs.readFileSync(path.join(ROOT,
  'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
const manifestXml = fs.readFileSync(path.join(ROOT,
  'android-app/android/app/src/main/AndroidManifest.xml'), 'utf8');
const variablesGradle = fs.readFileSync(path.join(ROOT,
  'android-app/android/variables.gradle'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nN. Android 原生桥（不靠浏览器 mock）');
  ok('N1 XZAndroid 真注入 WebView', /addJavascriptInterface\(new XzAndroidBridge\(\),\s*"XZAndroid"\)/.test(nativeJava));
  ok('N2 安全区方法存在', /@JavascriptInterface[\s\S]{0,120}public int getSafeTop\(/.test(nativeJava));
  ok('N3 状态栏切换方法存在', /@JavascriptInterface[\s\S]{0,160}public void setStatusBarShown\(/.test(nativeJava));
  ok('N4 Android 边到边已关闭系统自动留白', /WindowCompat\.setDecorFitsSystemWindows\(window,\s*false\)/.test(nativeJava));
  ok('N5 挖孔 inset 已接', /WindowInsetsCompat\.Type\.displayCutout\(\)/.test(nativeJava));
  ok('N6 adjustResize 已声明', /android:windowSoftInputMode="adjustResize"/.test(manifestXml));
  ok('N7 targetSdk 35', /targetSdkVersion\s*=\s*35/.test(variablesGradle));
  ok('N8 APK 与 PWA 同持竖屏', /android:screenOrientation="portrait"/.test(manifestXml));
  ok('N9 状态栏图标按当前底色重算', /private void applyBarAppearance\(\)/.test(nativeJava) && /applyBarAppearance\(\);/.test(nativeJava));
  /* 2026-11-26「屏幕下移很多」：原生量到的是物理像素，CSS 变量要 dp。
     桥边界必须换一次，否则 2.75x 机上 24dp 状态栏会写成 66 CSS px。 */
  ok('N10 getSafeTop 把物理像素换成 dp', /public int getSafeTop\(\)[\s\S]{0,420}?pxToDp\(/.test(nativeJava));
  ok('N11 pxToDp 用 displayMetrics.density', /private int pxToDp\(int px\)[\s\S]{0,240}?getDisplayMetrics\(\)\.density/.test(nativeJava));
  /* 2026-12-01：原来拿「两处相距 ≤260 字」当代理，注释一长就假红（N12 在 HEAD 上一直红）。
     真正要守的是「同一个 inset 回调里，先落 padding 再通知网页」，与字数无关——
     改成取整段回调按调用先后判，注释再怎么加都不会误伤。 */
  const insetsBlock = (nativeJava.match(/setOnApplyWindowInsetsListener\(content,[\s\S]*?return insets;/) || [''])[0];
  const iPad = insetsBlock.indexOf('v.setPadding(');
  const iPaint = insetsBlock.indexOf('postWebPaint();');
  ok('N12 状态栏切换等 inset 落 padding 后再通知网页',
    iPad > -1 && iPaint > iPad, 'padding@' + iPad + ' paint@' + iPaint);
  ok('N13 状态栏显隐偏好跨进程保存', /APK_PREFS/.test(nativeJava) && /KEY_STATUS_BAR_SHOWN/.test(nativeJava) &&
    /getBoolean\(KEY_STATUS_BAR_SHOWN/.test(nativeJava) && /putBoolean\(KEY_STATUS_BAR_SHOWN/.test(nativeJava));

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

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let id = 0;
    const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    /* CDP 回包是 {result:{result:{type,value}}}；exceptionDetails 要抛，别静默吞。 */
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    const nav = async (hash) => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_m=' + token + '#/' + (hash || 'home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) {
          /* 23 点后本地钟会弹「夜里免打扰」确认框盖住整页，把这页的点击全吃掉（同 _smoke_redpacket）：
             跑量具不分昼夜，先把这档关掉、浮层摘掉。 */
          await ev(`(function(){var b=document.querySelector('#boot'); if(b) b.remove(); if(window.XZ&&XZ.nightSetMode)XZ.nightSetMode('off'); var c=document.querySelector('.confirm'); if(c&&c.parentNode)c.parentNode.removeChild(c); return true;})()`);
          await sleep(350);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    /* .cx-fab:hover 有 translateY(-1px)，鼠标停在钮上量 top 会差 1px。 */
    const park = async () => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 6, y: 600 }); };
    const top = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});
      if(!e) return null; return Math.round(e.getBoundingClientRect().top*100)/100;})()`);
    const padTop = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});
      if(!e) return null; return parseFloat(getComputedStyle(e).paddingTop);})()`);
    const goRoute = async (route, ready) => {
      await ev(`location.hash = '#/${route}'; true`);
      for (let i = 0; i < 80; i++) {
        if (await ev(`!!document.querySelector(${JSON.stringify(ready)})`)) {
          await sleep(350);
          return;
        }
        await sleep(100);
      }
      throw new Error('路由未挂载：' + route);
    };
    const inlineSafe = () => ev(`document.documentElement.style.getPropertyValue('--xzk-safe-top') || ''`);

    await nav('home');
    await park();

    console.log('\nA. 浏览器环境（无 XZAndroid）');
    ok('A1 桥未挂', await ev(`!(window.XZAndroid && typeof window.XZAndroid.getSafeTop==='function')`));
    ok('A2 变量没被 inline 覆盖', (await inlineSafe()) === '');
    ok('A3 出厂圆钮 top=20', (await top('.cx-fab[data-act="menu"]')) === 20, 'got ' + await top('.cx-fab[data-act="menu"]'));
    ok('A4 出厂 hero padding=14', (await padTop('.cx-hero')) === 14, 'got ' + await padTop('.cx-hero'));
    await ev(`XZ.openScreenFit()`);
    await sleep(200);
    ok('A5 面板无 APK 开关（反向对照）', await ev(`!document.querySelector('#sfStatusBar')`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    await goRoute('cards', '.lib-bar');
    ok('A6 浏览器独立页顶栏不吃安全区', (await top('.lib-bar > .tb')) === 10, 'got ' + await top('.lib-bar > .tb'));
    await goRoute('home', '.cx-hero');

    console.log('\nB. APK 全屏：真实安全区进变量，全站顶栏一起下移');
    await ev(`(function(){
      window.__apkShown=false; window.__apkCalls=[];
      window.XZAndroid={
        getSafeTop:function(){return ${SAFE};},
        isStatusBarShown:function(){return !!window.__apkShown;},
        setStatusBarShown:function(v){window.__apkShown=!!v; window.__apkCalls.push('shown:'+v); setTimeout(function(){XZ.apk.paint();},0);},
        setStatusBarColor:function(c){window.__apkCalls.push('color:'+c);}
      };
      XZ.apk.paint(); return true;
    })()`);
    await park(); await sleep(150);
    ok('B1 桥识别', await ev(`XZ.apk.on()`));
    ok('B1a 全屏默认偏移=-20', await ev(`XZ.cxTopShift() === -20 && XZ.cxTopDefault() === -20`),
      'shift=' + await ev(`XZ.cxTopShift()`));
    ok('B2 变量=32px', (await inlineSafe()) === SAFE + 'px', 'got ' + await inlineSafe());
    const fabTop = await top('.cx-fab[data-act="menu"]');
    ok('B3 主页圆钮默认贴安全区（20-20+32=32）', fabTop === SAFE, 'got ' + fabTop);
    const callTop = await top('.cx-fab[data-act="call"]');
    ok('B4 通话钮同高', callTop === fabTop, 'got ' + callTop);
    const avaTop = await top('.cx-hero-mid .cx-ava');
    ok('B5 头像跟着走（不脱队）', avaTop === fabTop, 'got ava=' + avaTop + ' fab=' + fabTop);
    const heroPad = await padTop('.cx-hero');
    ok('B6 hero padding 14-20+32=26', heroPad === SAFE - 6, 'got ' + heroPad);
    ok('B6b 首条消息留白跟着顶栏上移', (await padTop('.chat-list')) === 110 + SAFE,
      'got ' + await padTop('.chat-list'));
    if (process.env.XZ_SHOT) {
      const shot = await send('Page.captureScreenshot', { format: 'png',
        clip: { x: 0, y: 0, width: VW, height: 190, scale: 2 } });
      const out = path.join(ROOT, '_shots', '_topbar_apk_default.png');
      fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
      console.log('  → ' + out);
    }
    await ev(`XZ.notify.fg({uid:'safe-area-test',cid:'__safe_other__',title:'安全区测试',body:'前台横幅也要避开状态栏',src:'chat'}); true`);
    await sleep(80);
    ok('B6a 前台通知横幅避让状态栏', (await top('.fg-stack')) === 12 + SAFE, 'got ' + await top('.fg-stack'));
    await ev(`XZ.notify.dismissChat('__safe_other__'); true`);

    /* 独立路由页不再各写一套页眉：全部复用 .topbar。旧量具只测聊天/sheet/抽屉，
       漏掉了这一类，APK 上才会出现「很多页面顶部被挡」。 */
    const routeTops = [
      ['cards', '.lib-bar'],
      ['letter', '.lt-bar'],
      ['divine', '.dv-page .topbar'],
      ['profile?cid=c0', '.pf-bar'],
      ['glyph', '.gpage .topbar'],
      /* 2026-12-01：周边/盒子/柜子整块撤场（js/box.js、cabinet.js 移进 _retired/），
         `#/box`、`#/box/log`、`#/box/notices`、`#/cabinet` 四条路由不存在了——
         留着它们只会让本量具停在「路由未挂载：box」。 */
      ['spirit?cid=c0', '.sppage .topbar'],
      ['period', '.pd-bar'],
      ['settings', '.stpage .topbar'],
      ['records', '.pane-page .topbar'],
      ['records/calls', '.pane-page .topbar'],
      ['appearance', '.pane-page .topbar'],
      ['ta', '.pane-page .topbar']
    ];
    for (let i = 0; i < routeTops.length; i++) {
      const route = routeTops[i][0], bar = routeTops[i][1];
      await goRoute(route, bar);
      const gotPad = await padTop(bar);
      const gotTop = await top(bar + ' > .tb');
      const gotHeight = await ev(`Math.round(document.querySelector(${JSON.stringify(bar)}).getBoundingClientRect().height)`);
      const gotTitleTop = await top(bar + ' > .tb-title');
      ok('B6.' + (i + 1) + ' #/' + route + ' 页眉让位', gotPad === 10 + SAFE, 'padding=' + gotPad);
      ok('B6.' + (i + 1) + ' #/' + route + ' 页眉高度包含安全区', gotHeight === 52 + SAFE, 'height=' + gotHeight);
      ok('B6.' + (i + 1) + ' #/' + route + ' 返回键不被状态栏压住', gotTop === 10 + SAFE, 'top=' + gotTop);
      if (gotTitleTop != null) {
        ok('B6.' + (i + 1) + ' #/' + route + ' 标题不被挖孔压住', gotTitleTop >= SAFE, 'top=' + gotTitleTop);
      }
      if (await ev(`!!document.querySelector(${JSON.stringify(bar + ' > .tb-acts .tb, ' + bar + ' > .tb-acts .tb-txt')})`)) {
        const gotActs = await top(bar + ' > .tb-acts');
        ok('B6.' + (i + 1) + ' #/' + route + ' 右侧动作同高', gotActs === 10 + SAFE, 'top=' + gotActs);
      }
    }
    await goRoute('home', '.cx-hero');

    /* 内页：整页 sheet 的页眉与返回键 */
    await ev(`XZ.openScreenFit()`);
    await sleep(500);
    const hdPad = await padTop('.ov-full .sheet-hd');
    ok('B7 内页页眉 14+32=46', hdPad === 14 + SAFE, 'got ' + hdPad);
    const backTop = await top('.ov-full .sheet-back');
    /* 这一枚落点带 0.25px 的 CSS 换算舍入，量具按 ±1px 认，别拿小数判假红。 */
    ok('B8 内页返回键 11+32≈43', Math.abs(backTop - (11 + SAFE)) <= 1, 'got ' + backTop);

    /* 面板开关：APK 下应出现，且初始 unchecked */
    ok('B9 面板出现 APK 开关', await ev(`!!document.querySelector('#sfStatusBar')`));
    ok('B10 初始 unchecked（全屏）', await ev(`!document.querySelector('#sfStatusBar').checked`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* 抽屉（另一处 env 用法）。2026-11-30 起抽屉顶排整条撤掉：安全区改由
       .drawer-list 自己吃（10px + 安全区），联系人目录从安全区下面起跑。 */
    await ev(`(function(){var f=document.querySelector('.cx-fab[data-act="menu"]'); if(f) f.click(); return true;})()`);
    await sleep(300);
    const dwPad = await padTop('.drawer-list');
    ok('B11 抽屉列表自己吃安全区', dwPad === 10 + SAFE, 'got ' + dwPad);
    const drawerTop = await top('.drawer');
    const cbookTop = await top('.dw-cbook-hd');
    ok('B11a 联系人目录从安全区下面起跑', cbookTop >= drawerTop + SAFE, 'cbook=' + cbookTop + ' drawerTop=' + drawerTop);
    const addTop = await top('.dw-add');
    ok('B11b 目录节头的「＋」图标钮还在、不被状态栏压住且不带「新的」文字',
      addTop >= drawerTop + SAFE && await ev(`(document.querySelector('.dw-add')||{}).textContent||''`) === '＋', 'add=' + addTop);
    ok('B11c 抽屉顶排与旧联系人面板都已退场',
      await ev(`!document.querySelector('.dw-topbar') && !document.querySelector('.dw-chd') && !document.querySelector('.dw-pane[data-pane="contacts"]')`));
    await ev(`(function(){XZ.closeDrawer&&XZ.closeDrawer(); var s=document.querySelector('.scrim'); if(s) s.click(); return true;})()`);
    await sleep(250);

    console.log('\nC. 手动顶栏偏移与真实安全区叠加');
    await ev(`XZ.cxTopShiftSet(10)`);
    await park(); await sleep(150);
    const fabTop10 = await top('.cx-fab[data-act="menu"]');
    ok('C1 显式 shift=10：20+32+10=62', fabTop10 === 20 + SAFE + 10, 'got ' + fabTop10);
    await ev(`XZ.cxTopShiftSet(0)`);
    await park(); await sleep(150);
    ok('C2 显式 0 保留旧起点 52', (await top('.cx-fab[data-act="menu"]')) === 20 + SAFE);
    await ev(`localStorage.removeItem('xuzika-cx-top'); XZ.cxTopShiftApply(); true`);
    await park(); await sleep(150);
    ok('C2a 摘键后回全屏默认 32', (await top('.cx-fab[data-act="menu"]')) === SAFE);
    await ev(`XZ.cxTopShiftSet(-999)`);
    await park(); await sleep(150);
    ok('C3 负偏移不会把圆钮推进安全区', await ev(`XZ.cxTopShift() === -20`) && (await top('.cx-fab[data-act="menu"]')) === SAFE,
      'shift=' + await ev(`XZ.cxTopShift()`) + ' top=' + await top('.cx-fab[data-act="menu"]'));
    await ev(`XZ.cxTopShiftSet(0)`);

    console.log('\nD. 显示系统状态栏：安全区归零，默认偏移回 0');
    await ev(`localStorage.removeItem('xuzika-cx-top'); XZ.cxTopShiftApply(); true`);
    await ev(`(function(){
      var e=document.querySelector('#sfStatusBar'); return true;
    })()`);
    await ev(`XZ.openScreenFit()`);
    await sleep(220);
    const immediateSafe = await ev(`(function(){var e=document.querySelector('#sfStatusBar');
      e.checked=true; e.dispatchEvent(new Event('change',{bubbles:true}));
      return document.documentElement.style.getPropertyValue('--xzk-safe-top') || '';})()`);
    ok('D3a 网页不抢在原生 inset 前改安全区', immediateSafe === SAFE + 'px', 'got ' + immediateSafe);
    await park(); await sleep(200);
    ok('D1 原生收到 shown:true', await ev(`window.__apkCalls.indexOf('shown:true')>=0`));
    ok('D2 data-apk-sb=1', (await ev(`document.documentElement.getAttribute('data-apk-sb')`)) === '1');
    ok('D3 变量归零', (await inlineSafe()) === '0px', 'got ' + await inlineSafe());
    const fabShown = await top('.cx-fab[data-act="menu"]');
    ok('D4 圆钮回 20（显示状态栏时默认偏移=0）', fabShown === 20 && await ev(`XZ.cxTopShift() === 0`), 'got ' + fabShown);
    ok('D5 状态栏颜色跟主题', await ev(`window.__apkCalls.some(function(s){return /^color:#[0-9a-f]{6}$/.test(s);})`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);
    await goRoute('cards', '.lib-bar');
    ok('D6 显示状态栏时独立页不重复留白', (await top('.lib-bar > .tb')) === 10, 'got ' + await top('.lib-bar > .tb'));
    await goRoute('home', '.cx-hero');

    console.log('\nE. 反向：关掉状态栏恢复全屏安全区');
    await ev(`(function(){ window.XZAndroid.setStatusBarShown(false); XZ.apk.paint(); return true; })()`);
    await park(); await sleep(180);
    ok('E1 变量恢复 32px', (await inlineSafe()) === SAFE + 'px', 'got ' + await inlineSafe());
    ok('E2 再进全屏，圆钮回安全区 32', (await top('.cx-fab[data-act="menu"]')) === SAFE && await ev(`XZ.cxTopShift() === -20`),
      'got ' + await top('.cx-fab[data-act="menu"]'));
    await ev(`XZ.toggleNight(); true`);
    await sleep(80);
    ok('E3 隐藏状态栏时也同步主题色', await ev(`window.__apkCalls.some(function(s){return /^color:#[0-9a-f]{6}$/.test(s);})`));
    await ev(`XZ.toggleNight(); true`);
    await sleep(80);

    console.log('\nE2. 通话覆盖层与视频舞台');
    await ev(`(function(){XZ.callSet({answerProb:100,ringMin:1,ringMax:1});XZ.openCall('video');return true;})()`);
    await sleep(800);
    ok('E2a 通话页头避让状态栏', (await padTop('.call-head')) === 18 + SAFE, 'got ' + await padTop('.call-head'));
    ok('E2b 视频小窗避让状态栏', Math.abs((await top('.call-me')) - ((VH <= 640 ? 46 : 58) + SAFE)) <= 3, 'got ' + await top('.call-me'));
    for (let i = 0; i < 100; i++) {
      if (await ev(`!!document.querySelector('.call-ov[data-state="connected"]')`)) break;
      await sleep(100);
    }
    await ev(`(function(){var b=document.querySelector('.call-btn[data-act="min"]');if(b)b.click();return true;})()`);
    for (let i = 0; i < 100; i++) {
      if (await ev(`!!document.querySelector('.cx-vstage.on')`)) break;
      await sleep(100);
    }
    const callDbg = await ev(`JSON.stringify(XZ.callState ? XZ.callState() : null)`);
    ok('E2c 视频舞台自身只吃一次安全区', (await padTop('.cx-vstage')) === 12 + SAFE, 'got ' + await padTop('.cx-vstage') + ' state=' + callDbg);
    ok('E2d 视频舞台不再叠加聊天顶栏留白', (await padTop('.chat-list')) === 16, 'got ' + await padTop('.chat-list'));
    await ev(`(function(){var b=document.querySelector('.cvs-minibtn');if(b)b.click();return true;})()`);
    await sleep(250);
    await ev(`(function(){localStorage.setItem('xuzika-call-mini',JSON.stringify({left:300,top:0}));window.dispatchEvent(new CustomEvent('xz:apk-safe',{detail:{px:${SAFE},shown:false}}));return true;})()`);
    await sleep(80);
    /* 2026-12-01 用户口径「无法移动到顶」：小卡是自己摆的浮标，上沿只夹到 0，
       不再按状态栏安全区让位；这里钉两件事——存的 top:0 原样落位、且不越出屏幕。 */
    const e2top = await top('.call-mini');
    ok('E2e 通话小卡可贴顶（top:0 原样落位，不再让安全区）', e2top === 0, 'got ' + e2top);
    ok('E2e2 安全区变化后小卡仍在可视区内', e2top >= 0 && e2top <= VH - 40, 'got ' + e2top);
    /* 2026-12-16：全屏浮层/确认框/问卷页的顶部安全区也必须吃 --xzk-safe-top，
       别再直接写 env(safe-area-inset-top)（APK 沉浸时它恒为 0，会顶进刘海/挖孔）。 */
    const ovPad = await ev(`(function(){
      var wrap=document.createElement('div');
      wrap.innerHTML='<div class="confirm"></div><div class="gate"></div><div class="xz-upd"></div><div class="wf-light-x"></div><div id="surveyPanel" class="svy-full"></div>';
      document.body.appendChild(wrap);
      function pt(sel){var e=wrap.querySelector(sel);return e?parseFloat(getComputedStyle(e).paddingTop):null;}
      var out={confirm:pt('.confirm'),gate:pt('.gate'),upd:pt('.xz-upd'),
        wfx:parseFloat(getComputedStyle(wrap.querySelector('.wf-light-x')).top),
        survey:pt('#surveyPanel.svy-full')};
      wrap.remove();return out;})()`);
    ok('E2f 全屏浮层顶部安全区吃 --xzk-safe-top',
      ovPad && ovPad.confirm === 20 + SAFE && ovPad.gate === 16 + SAFE && ovPad.upd === 20 + SAFE &&
      ovPad.wfx === 12 + SAFE && ovPad.survey === 12 + SAFE, JSON.stringify(ovPad));
    await ev(`(function(){var b=document.querySelector('.cm-hang');if(b)b.click();return true;})()`);
    await sleep(400);

    console.log('\nF. 异常');
    ok('F1 无控制台异常', errors.length === 0, errors.join(' | '));

  } catch (e) {
    fail++;
    console.error('  BOOM ' + (e && e.stack || e));
  } finally {
    console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
