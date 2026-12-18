/* ===========================================================
   _smoke_float_perm_note.cjs — 聊天小窗「浮不出来」时会不会说一声（2026-12-01）
   跑法：node tools/_smoke_float_perm_note.cjs（自起 8818）

   背景：用户报「apk 没有聊天悬浮框了」。系统「显示在其他应用上层」是特殊权限，
   应用更新 / ROM 清理后会被打回，那之后 XzChatFloat.apply() 在原生侧直接 return，
   网页收不到回执——小窗就这么一声不响地没了。这一支守住三层：

   A. 静态：网页有提示口与三处触发；诊断页不再读不存在的 settings.chatFloat；
      原生「启动成功即清零 badBoots」「跳过保活要能再试」「浮窗失败留足迹」都在。
   B. mock 桥（canDrawOverlays=false）：开关关着不打扰；扳开开关当场问；
      一次会话只问一次；权限放行后不再问；点「去开启」真的跳到系统设置。
   C. 设置目录：没授权时聊天小窗 / 通话小窗那两行直接写「没授权」。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8818;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-fperm-' + Date.now());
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
const appJs = read('js/app.js');
const diagJs = read('js/diag.js');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const logJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzLog.java');
const floatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');

const MOCK = `(function(){
  window.Capacitor={isNativePlatform:function(){return true;}};
  window.capacitorLocalNotifications={LocalNotifications:{
    checkPermissions:function(){return Promise.resolve({display:'granted'});},
    requestPermissions:function(){return Promise.resolve({display:'granted'});},
    schedule:function(){return Promise.resolve({});},
    addListener:function(){}
  }};
  window.__fp={canDraw:false,overlay:0};
  window.XZAndroid={
    getSafeTop:function(){return 20;},
    isStatusBarShown:function(){return false;},
    setStatusBarShown:function(){},
    setStatusBarColor:function(){},
    canDrawOverlays:function(){return window.__fp.canDraw===true;},
    openOverlaySettings:function(){window.__fp.overlay++;},
    chatFloat:function(){},
    chatFloatHide:function(){}
  };
})();`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态');
  /* 2026-12-04：app.js 是发布包找回的压缩版（`XZ`→`t`）——认属性名与调用形状。 */
  ok('A1 网页有提示口（health / note / watch）',
    /\.apkFloatHealth = function/.test(appJs) && /\.apkFloatPermNote = function/.test(appJs) &&
    /\.apkFloatPermWatch = function/.test(appJs));
  ok('A2 三处触发都在：扳开开关 / 回前台 / 开机几拍',
    /apkFloatPermNote\(true\)/.test(appJs) &&
    (appJs.match(/apkFloatPermNote\(false\)/g) || []).length >= 2 &&
    /apkFloatPermWatch\(\)/.test(appJs));
  ok('A3 提示不抢密码门（门还挂着就让开）',
    /\.gate && [\w$]+\.gate\.passed && ![\w$]+\.gate\.passed\(\)/.test(appJs));
  ok('A4 诊断页不再读不存在的 settings.chatFloat',
    !/s\.chatFloat \?/.test(diagJs) && /XZ\.apkFloatOn\(\) \? '开' : '关'/.test(diagJs));
  ok('A5 诊断页写出浮窗权限与安全模式',
    /浮窗权限: /.test(diagJs) && /safeMode/.test(diagJs) && /原生桥没挂上/.test(diagJs));
  ok('A6 原生：启动成功即清零进程内的坏启动数', /XzApp\.badBoots = 0;/.test(logJava));
  ok('A7 原生：跳过保活之后还允许再试', /keepScheduled = false;/.test(mainJava));
  ok('A8 原生：浮窗没权限不再一声不响', /noteSkip\("没有悬浮窗权限/.test(floatJava) && /lastSkip/.test(floatJava));
  ok('A9 原生：诊断里报出安全模式', /o\.put\("safeMode"/.test(mainJava));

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
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        return { __err: String((d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception') };
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await evalJs("!!(window.XZ&&XZ.data&&XZ.apk&&XZ.apk.on()&&XZ.apkFloatPermNote)");
      if (!ready) await sleep(250);
    }
    ok('B0 mock 桥就位，提示口在', ready === true);
    /* 首启可能先压着别的确认框（夜间免打扰那一张），先关掉再数 .confirm。 */
    await evalJs("(document.querySelector('.confirm [data-r=\"0\"]')||{click:function(){}}).click()");
    await sleep(120);

    console.log('\nB. 何时问、问几次');
    const h0 = await evalJs("JSON.stringify(XZ.apkFloatHealth())");
    const hh = JSON.parse(h0 || '{}');
    ok('B1 health 如实：桥在 / 没授权 / 开关关着',
      hh.apk === true && hh.bridge === true && hh.on === false && hh.canDraw === false, h0);

    /* 只数「聊天小窗没浮出来」那一张：首启可能还压着别的确认框（夜间免打扰）。 */
    const countNote = `(function(){
      var a=[].slice.call(document.querySelectorAll('.confirm'));
      return a.filter(function(el){
        var h=el.querySelector('h3');
        return /聊天小窗没浮出来/.test(h?h.textContent:'');
      }).length;
    })()`;
    const b2 = await evalJs("XZ.apkFloatPermNote(false)");
    const dlg2 = await evalJs(countNote);
    ok('B2 开关关着时什么都不问', b2 === false && dlg2 === 0, b2 + '/' + dlg2);

    const b3 = await evalJs("XZ.apkFloatSet(true)");
    await sleep(150);
    const dlg3 = await evalJs(`(function(){
      var a=[].slice.call(document.querySelectorAll('.confirm'));
      var el=null;
      a.forEach(function(x){
        var h=x.querySelector('h3');
        if(!el && /聊天小窗没浮出来/.test(h?h.textContent:'')) el=x;
      });
      if(!el) return null;
      return {title:el.querySelector('h3').textContent,ok:el.querySelector('[data-r="1"]').textContent};
    })()`);
    ok('B3 扳开开关却没权限：当场问一句', dlg3 && /聊天小窗没浮出来/.test(dlg3.title) && /去开启/.test(dlg3.ok),
      JSON.stringify(dlg3));

    await evalJs(`(function(){
      var a=[].slice.call(document.querySelectorAll('.confirm'));
      a.forEach(function(x){
        var h=x.querySelector('h3');
        if(/聊天小窗没浮出来/.test(h?h.textContent:'')) x.querySelector('[data-r="0"]').click();
      });
    })()`);
    await sleep(120);
    const b4 = await evalJs("XZ.apkFloatPermNote(false)");
    const dlg4 = await evalJs(countNote);
    ok('B4 一次会话只问一次（关掉之后再回前台不再烦）', b4 === false && dlg4 === 0, b4 + '/' + dlg4);

    await evalJs("window.__fp.canDraw=true");
    const b5 = await evalJs("JSON.stringify({h:XZ.apkFloatHealth(),note:XZ.apkFloatPermNote(true)})");
    const h5 = JSON.parse(b5 || '{}');
    ok('B5 权限放行后不再问', h5.h && h5.h.canDraw === true && h5.note === false, b5);

    await evalJs("window.__fp.canDraw=false;window.__fp.overlay=0");
    await evalJs("XZ.apkFloatPermNote(true)");
    await sleep(120);
    await evalJs("(document.querySelector('.confirm [data-r=\"1\"]')||{click:function(){}}).click()");
    await sleep(120);
    const b6 = await evalJs("window.__fp.overlay");
    ok('B6 点「去开启」真的跳到系统悬浮窗设置', b6 === 1, String(b6));

    console.log('\nC. 设置目录里直接写出没授权');
    await evalJs("XZ.openDevicePanel()");
    await sleep(250);
    const c1 = await evalJs(`(function(){
      var a=document.querySelector('.dv-row[data-k="chatfloat"] .dv-info');
      var b=document.querySelector('.dv-row[data-k="callfloat"] .dv-info');
      return {chat:a?a.textContent:'',call:b?b.textContent:''};
    })()`);
    ok('C1 聊天小窗 / 通话小窗两行写「没授权」',
      c1 && c1.chat === '没授权' && c1.call === '没授权', JSON.stringify(c1));

    /* 设置页已经画好了，改权限要离开再进才会重画那一行（面板不是响应式的）。 */
    await evalJs("window.__fp.canDraw=true;XZ.go('home')");
    await sleep(200);
    await evalJs("XZ.openDevicePanel()");
    await sleep(300);
    const c2 = await evalJs(`(function(){
      var a=document.querySelector('.dv-row[data-k="chatfloat"] .dv-info');
      return a?a.textContent:'';
    })()`);
    ok('C2 授权之后那两个字收掉', c2 === '', String(c2));

    ok('D1 全程无控制台异常', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
