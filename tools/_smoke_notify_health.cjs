/* ===========================================================
   _smoke_notify_health.cjs — 「TA 有声音、通知不弹在屏幕上方」这一条
   跑法：node tools/_smoke_notify_health.cjs（自起 8864）

   用户口径（2026-12-01）：「apk 可以触发联系人主动发送消息，也有声音，
   但是无法弹在屏幕上方出现」，追问后确认：**通知栏下拉里也没有**。
   真因是「设置 → 消息提醒 → 开启系统通知」出厂默认关：后台那一句照旧落库、
   网页消息音照旧响，系统通知一条都不发。

   这一版补三件事，量具各钉一条：
   1. APK 首启替「从没动过那枚开关的人」把系统通知打开（bgNotifySet 判「选过没有」）；
   2. 消息提醒里多一条「横幅自检」：应用通知被关 / 类别降成普通（不悬浮）/ 设置本来就是
      只震动·静音 / 一切正常，四句人话；
   3. 自检旁一枚「通知设置」，直达系统的本应用通知页。

   A 段静态（文件里真有这些东西、原生桥有 @JavascriptInterface）
   B 段真跑（CDP 注入 Capacitor/XZAndroid 假桥，量首启、自检四态、跳设置、反向对照）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8864;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-notify-health-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* 进页面前就挂上的假原生桥：Capacitor 认成 APK、LocalNotifications 有权限、
   XZAndroid 只给这一轮用得到的几口（其余 no-op，站内都有存在的兜底）。 */
const MOCK = `(function(){
  window.__ASKED = 0; window.__OPENED = 0;
  window.Capacitor = { isNativePlatform: function(){ return true; } };
  window.capacitorLocalNotifications = { LocalNotifications: {
    checkPermissions: function(){ return Promise.resolve({ display: window.__PERM || 'granted' }); },
    requestPermissions: function(){ window.__ASKED++; return Promise.resolve({ display: 'granted' }); },
    schedule: function(){ return Promise.resolve(); },
    addListener: function(){}
  }};
  window.capacitorExports = { registerPlugin: function(){ return {
    isRunning: function(){ return Promise.resolve({ running: false }); },
    start: function(){ return Promise.resolve({}); },
    stop: function(){ return Promise.resolve({}); }
  }; } };
  window.__NI = { enabled: true, global: 4, min: 4 };
  window.__FOREGROUND = true;
  window.XZAndroid = {
    isForeground: function(){ return window.__FOREGROUND; },
    getSafeTop: function(){ return 0; },
    isStatusBarShown: function(){ return false; },
    setStatusBarColor: function(){},
    canDrawOverlays: function(){ return true; },
    openOverlaySettings: function(){},
    notify: function(){ window.__NOTIFIED = (window.__NOTIFIED || 0) + 1; },
    notifyInfo: function(){ return JSON.stringify(window.__NI); },
    openNotifySettings: function(){ window.__OPENED++; },
    chatFloat: function(){}, chatFloatHide: function(){},
    chatFloatResetSize: function(){}, chatFloatResetPos: function(){},
    chatFloat: function(p){ (window.__floats = window.__floats || []).push(p); },
    openQuickReply: function(){}, setShortcuts: function(){}, widgetSync: function(){},
    setKeepScreenOn: function(){}, scheduleWake: function(){}, cancelWake: function(){},
    pickRingtone: function(){}, floatPerm: function(){ return true; },
    floatAsk: function(){}, floatSync: function(){}, floatHide: function(){}
  };
})();`;

(async () => {
  console.log('\nA. 静态');
  const coreJs = read('js/core.js');
  const appJs = read('js/app.js');
  const nativeJs = read('js/native.js');
  const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
  const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');

  ok('A1 存档里有「用户选过没有」这枚标记（出厂 false）',
    /bgNotifySet: false/.test(coreJs) && /bgNotifySet/.test(coreJs));

  /* 2026-12-04：js/app.js 满盘后从 0.3.442 包恢复并格式化（局部名是压缩短名），
     这几条改成认属性/字符串，不再钉 XZ./单引号/换行。 */
  ok('A2 APK 首启引导在、且只在没选过时动手',
    (appJs.match(/apkNotifyBootstrap = function/g) || []).length === 1 &&
    /bgNotifySet\) return/.test(appJs) &&
    /setTimeout\([\s\S]{0,120}apkNotifyBootstrap\(\)/.test(appJs) && /3200/.test(appJs));

  ok('A3 设置里点过开关就记「选过了」',
    /bgNotifySet = true/.test(appJs) && /checked/.test(appJs));

  ok('A4 自检行与入口都在（APK 才露）',
    /id="stNotifyHealth"/.test(appJs) && /id="stNotifySys"/.test(appJs) &&
    /横幅自检/.test(appJs));

  ok('A5 自检四态：系统关 / 只震动·静音 / 类别普通 / 正常',
    /系统通知被关掉了/.test(appJs) && /按设置不弹横幅/.test(appJs) &&
    /不会弹横幅/.test(appJs) && /正常：新消息会从屏幕上方弹出来/.test(appJs) &&
    /min\s*<\s*4/.test(appJs));

  ok('A6 原生桥两口都在（存在才调，老壳空转）',
    /notifyInfo: function \(\)/.test(nativeJs) && /openNotifySettings: function \(\)/.test(nativeJs) &&
    /typeof window\.XZAndroid\.notifyInfo === 'function'/.test(nativeJs) &&
    /typeof window\.XZAndroid\.openNotifySettings === 'function'/.test(nativeJs));

  ok('A7 MainActivity 两个 @JavascriptInterface 与系统通知页 action',
    /public String notifyInfo\(\)/.test(mainJava) &&
    /public void openNotifySettings\(\)/.test(mainJava) &&
    /ACTION_APP_NOTIFICATION_SETTINGS/.test(mainJava) &&
    /EXTRA_APP_PACKAGE/.test(mainJava));

  ok('A8 XzNotifier.info 只统计响铃档（_a_），不把静音/震动档次算进来',
    /static String info\(Context ctx\)/.test(notifierJava) &&
    /id\.indexOf\("_a_"\) < 0/.test(notifierJava) &&
    /areNotificationsEnabled\(\)/.test(notifierJava) &&
    /getImportance\(\)/.test(notifierJava));

  /* 2026-12-01 二轮：每位联系人那一行把名字挤成一列（实测 .k 宽 0、整行 213 高）。
     量具守三件事：行上挂了 .xz-per-notif／选铃声排在四档前面／v245 的换行规则在。 */
  const cssJs = read('css/muse-views.css');
  ok('A9 每位联系人一行：挂 xz-per-notif、选铃声在四档前、CSS 换行规则在',
    /class="row xz-per-notif"/.test(appJs) &&
    /data-ring-cid[\s\S]{0,400}?data-cid="/.test(appJs) &&
    /\.row\.xz-per-notif\{flex-wrap:wrap/.test(cssJs) &&
    /\.row\.xz-per-notif > \.k\{flex:1 1 auto/.test(cssJs));

  /* ---------------- 起服务 + 浏览器 ---------------- */
  console.log('\nB. 真跑（假原生桥）');
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,800', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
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
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const targets = await new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: '/json' }, r => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    const page = (targets || []).filter(t => t.type === 'page')[0];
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
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.error) return { __err: String(r.error.message || JSON.stringify(r.error)) };
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });

    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      ready = await ev("!!(window.XZ && XZ.data && XZ.notify && XZ.apkNotifyBootstrap && XZ.native && XZ.native.available)");
      if (!ready) await sleep(250);
    }
    ok('B1 页面挂起来，原生桥认成 APK（假桥）', ready === true, JSON.stringify(await ev("!!(window.XZ&&XZ.native)")));

    /* 首启：等公告卡真的挂出来再点掉（首屏分片加载会晚一两秒），等引导跑完（它每 2.5 秒重试一次） */
    for (let i = 0; i < 30; i++) {
      const had = await ev("(function(){var h=document.querySelector('.hello');if(!h)return false;var b=h.querySelector('.hello-ok');if(b)b.click();else h.remove();return true;})()");
      if (had) break;
      await sleep(150);
    }
    let booted = null;
    for (let i = 0; i < 40; i++) {
      booted = await ev("JSON.stringify({bg:!!(XZ.data.settings.bgNotify), set:!!(XZ.data.settings.bgNotifySet), asked:window.__ASKED})");
      const o = JSON.parse(booted);
      if (o.bg && o.set) break;
      await sleep(300);
    }
    const boot = JSON.parse(booted);
    ok('B2 从没选过的人：首启把系统通知打开（并记下「选过了」）',
      boot && boot.bg === true && boot.set === true, booted);

    ok('B3 反向：用户自己选过（bgNotifySet=true 且关着）时，引导不再替他开',
      await (async () => {
        const r = await ev(`(function(){
          XZ.data.settings.bgNotifySet = true;
          XZ.data.settings.bgNotify = false;
          XZ.save();
          var before = window.__ASKED;
          XZ.apkNotifyBootstrap();
          return JSON.stringify({ bg: XZ.data.settings.bgNotify, asked: window.__ASKED - before });
        })()`);
        const o = JSON.parse(r);
        return o.bg === false && o.asked === 0;
      })());

    /* 自检四态：改 __NI 后重开设置页，读那一行小字 */
    async function health(ni, mode) {
      await ev("XZ.closeSheet(); 1");
      await ev(`(function(){ window.__NI = ${JSON.stringify(ni)}; if (${JSON.stringify(mode)}) XZ.data.settings.notifyMode = ${JSON.stringify(mode)}; else XZ.data.settings.notifyMode = 'all'; })()`);
      await ev("XZ.openNotifySettings(); 1");
      await sleep(120);
      return await ev("(function(){var e=document.querySelector('#stNotifyHealth');return e?e.textContent:'';})()");
    }
    ok('B4 自检：一切正常时说明会弹横幅',
      /正常/.test(await health({ enabled: true, global: 4, min: 4 })),
      await health({ enabled: true, global: 4, min: 4 }));

    const plain = await health({ enabled: true, global: 3, min: 3 });
    ok('B5 自检：类别被降成普通（importance=3）→ 只在通知栏、不弹横幅',
      /普通/.test(plain) && /不会弹横幅/.test(plain), plain);

    const off = await health({ enabled: false, global: 4, min: 4 });
    ok('B6 自检：系统把应用通知关了 → 说清去系统设置允许', /系统通知被关掉了/.test(off), off);

    const vib = await health({ enabled: true, global: 4, min: 4 }, 'vibrate');
    ok('B7 自检：设置本来就是「只震动」→ 按设置不弹横幅（不误报系统问题）',
      /只震动/.test(vib) && /按设置不弹横幅/.test(vib), vib);

    const opened = await ev("(function(){var b=document.querySelector('#stNotifySys'); if(!b) return -1; b.click(); return window.__OPENED;})()");
    ok('B8 「通知设置」直达原生：桥被调用一次', opened === 1, JSON.stringify(opened));

    const toggle = await ev(`(function(){
      XZ.data.settings.bgNotifySet = false;
      XZ.data.settings.bgNotify = true;
      XZ.openNotifySettings();
      var cb = document.querySelector('#stBgNotify');
      if (!cb) return null;
      cb.checked = false;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      return JSON.stringify({ bg: XZ.data.settings.bgNotify, set: XZ.data.settings.bgNotifySet });
    })()`);
    const tg = JSON.parse(toggle || 'null');
    ok('B9 设置里关掉那枚开关：同时记下「选过了」，首启引导以后不再动它',
      tg && tg.bg === false && tg.set === true, toggle);

    /* 标题那行：开关开着但权限不在手里，不许再写「还没申请」（实测撤销权限后的原文）。 */
    const permTip = await ev(`(function(){
      XZ.data.settings.bgNotify = true;
      var real = XZ.native.permCache;
      XZ.native.permCache = function(){ return 'default'; };
      XZ.closeSheet();
      XZ.openNotifySettings();
      var t = (document.querySelector('#stBgNotifyTip') || {}).textContent || '';
      XZ.native.permCache = real;
      XZ.closeSheet();
      return t;
    })()`);
    ok('B10 开关开着、系统没放行 → 标题直说「未允许」，并指向「通知设置」',
      /未允许/.test(permTip) && /通知设置/.test(permTip), permTip);

    /* 从系统设置回来重画；面板关掉后监听要摘掉（不再读原生）。 */
    const vis = await ev(`(function(){
      /* B7 把档位改成了只震动，这里先扳回响铃——自检的「正常」那句只在 all 档出现。 */
      XZ.data.settings.notifyMode = 'all';
      XZ.data.settings.bgNotify = true;
      window.__NI = { enabled: true, global: 4, min: 4 };
      XZ.closeSheet();
      XZ.openNotifySettings();
      var before = document.querySelector('#stNotifyHealth').textContent;
      window.__NI = { enabled: false, global: 4, min: 4 };
      document.dispatchEvent(new Event('visibilitychange'));
      var after = document.querySelector('#stNotifyHealth').textContent;
      XZ.closeSheet();
      var calls = 0;
      var n = XZ.native.notifyInfo;
      XZ.native.notifyInfo = function(){ calls++; return n(); };
      document.dispatchEvent(new Event('visibilitychange'));
      XZ.native.notifyInfo = n;
      return JSON.stringify({ before: before, after: after, callsAfterClose: calls });
    })()`);
    const vj = JSON.parse(vis);
    ok('B11 从系统设置回来当场重画；面板关了就不再读原生',
      /正常/.test(vj.before) && /系统通知被关掉了/.test(vj.after) && vj.callsAfterClose === 0, vis);

    /* 权限缓存：去系统设置里打开通知再回来，标题要跟着变（2026-12-01 模拟器实测：
       自检已说「正常」，标题还挂着「未允许」——permCache 只在申请时更新）。 */
    const ret = await ev(`(async function(){
      window.__PERM = 'denied';
      /* 先让缓存真的落到 denied（B11 那次回前台已经把它刷成 granted 了）。 */
      await XZ.native.perm();
      XZ.data.settings.bgNotify = true;
      XZ.closeSheet();
      XZ.openNotifySettings();
      var before = (document.querySelector('#stBgNotifyTip') || {}).textContent || '';
      window.__PERM = 'granted';
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise(function(res){ setTimeout(res, 80); });
      return JSON.stringify({ before: before, after: (document.querySelector('#stBgNotifyTip') || {}).textContent || '' });
    })()`);
    const rj = JSON.parse(ret);
    ok('B12 回前台重读权限：刚在系统设置里打开的通知，标题立刻改口',
      /未允许/.test(rj.before) && /已允许/.test(rj.after), ret);

    /* 2026-12-04（用户：「apk 悬浮小框里会显示桌面前台弹窗，不该显示」）：
       小窗已经把这句话摆出来了，系统通知让路；只抑制聊天类消息，小窗关着照旧弹。 */
    const floatHidden = await ev(`(function(){
      localStorage.setItem('xuzika-chatfloat','1');
      XZ.data.settings.bgNotify = true;
      XZ.data.settings.deskPop = true;
      XZ.data.activeChat = 'c0';
      window.__FOREGROUND = false;
      window.__NOTIFIED = 0;
      document.hidden = false;
      XZ.closeSheet();
      XZ.notify.hide();
      var before = XZ.chat('c0').msgs.length;
      XZ.push('ta','小窗后台复现测试');
      var sent = XZ.notify.send({
        title: '联系人', body: '小窗后台复现测试', cid: 'c0', src: 'chat'
      });
      return JSON.stringify({
        hidden: document.hidden,
        view: XZ.view,
        floats: (window.__floats || []).length,
        sent: sent,
        notified: window.__NOTIFIED || 0,
        msgs: XZ.chat('c0').msgs.length
      });
    })()`);
    const fh = JSON.parse(floatHidden);
    ok('B13 聊天小窗已显示这条：系统通知让路，不在桌面再弹',
      fh.hidden === false && fh.view === 'chuanxun' && fh.sent === 'float' && fh.notified === 0, floatHidden);
    ok('B14 后台那一刻小窗也同步刷新（真实状态按 Activity 判）',
      fh.floats >= 1, floatHidden);
    const floatOff = await ev(`(function(){
      localStorage.removeItem('xuzika-chatfloat');
      window.__NOTIFIED = 0;
      XZ.notify.hide();
      var sent = XZ.notify.send({ title:'联系人', body:'小窗关着照旧弹', cid:'c0', src:'chat' });
      return JSON.stringify({ sent: sent, notified: window.__NOTIFIED || 0 });
    })()`);
    const fo = JSON.parse(floatOff);
    ok('B15 反向：聊天小窗关着，系统通知照旧弹', fo.sent === 'bg' && fo.notified === 1, floatOff);

    ok('C1 无脚本异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  量具异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})();
