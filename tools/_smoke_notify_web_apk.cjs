/* ===========================================================
   _smoke_notify_web_apk.cjs — 消息提醒：网页 / APK 后台通知分开设计 + 手机浏览器通知通道（2026-12-20）
   跑法：node tools/_smoke_notify_web_apk.cjs （自起随机端口 + 无头 Chrome；支持 XZ_SERVE=dist）

   用户两句：
     ① 「后台通知弹窗功能没有按网页和apk，区分开做设计功能」
        → 网页端「后台通知」卡：手机浏览器怎么开通知弹窗的指引（权限四态 + 主钮 + 当前浏览器说明）；
          APK 端仍是原生系统通知卡（声音震动 / 锁屏 / 每位联系人 / 横幅自检），两套不混排。
     ② 「手机浏览器网页的后台通知弹窗参考…做」
        → 手机浏览器不能直接 new Notification（Android Chrome 会抛 Illegal constructor）：
          bg()/testBg() 先走 Service Worker registration.showNotification，失败才回落页面 Notification；
          通知点击经 SW postMessage 直达，冷启动走 #/home?cid= / #/letter?open= 深链。

   守这些：
     A 静态：notify.js SW 通道 / sw.js 点击派发 / app.js 深链与两套卡片 / CSS v485
     B 运行期（浏览器）：权限已允许时指引四态、主钮一键开开关、发测试通知；网页卡不含 APK 专属行；
        SW 拒绝 new Notification 时 bg 仍走 showNotification 且带头像与 #/home?cid= 地址；
        testBg 走同一通道；SW message 点击直达信件；320 窄屏不横溢
     C 运行期（模拟 APK）：三段页签含「系统通知」、卡头「系统通知（切后台）」、
        有声音/锁屏/每位联系人/横幅自检，不出现网页指引
     D 冷启动：通知深链 hash 不被启动抹平，路由接住 #/home?cid=
     E SW notificationclick 单测：活页面收 postMessage；无页面 openWindow(target)
     F 零异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), vm = require('vm');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-notify-webapk-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const src = f => fs.readFileSync(path.join(SERVE, f), 'utf8');
const rawSrc = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

console.log('[A] 静态接线');
const notifySrc = rawSrc('js/notify.js');
const swSrc = rawSrc('sw.js');
const appSrc = rawSrc('js/app.js');
const cssSrc = rawSrc('css/muse-views.css');
ok('notify.js：权限四态 + SW 取注册 + showNotification 通道（含降级阶梯）',
  /function webPermState\(\)/.test(notifySrc) && /function permState\(\)/.test(notifySrc) &&
  /function swRegReady\(\)/.test(notifySrc) && /function swShow\(reg, title, opts\)/.test(notifySrc) &&
  /reg\.showNotification\(title, tries\[i\]\)/.test(notifySrc));
ok('notify.js：网页通知带 data.url（#/home?cid= / #/letter?open=）',
  /function targetUrlOf\(o\)/.test(notifySrc) && /#\/home\?cid=/.test(notifySrc) &&
  /#\/letter\?open=/.test(notifySrc) && /function notifDataOf\(o\)/.test(notifySrc));
ok('notify.js：testBg / xz:notify-click 消息监听',
  /testBg:\s*function \(o\)/.test(notifySrc) && /xz:notify-click/.test(notifySrc) &&
  /openLetter\(p\.letter\)/.test(notifySrc) && /openChat\(p\.cid\)/.test(notifySrc));
ok('notify.js：ask() 同时听回调/Promise/权限位轮询',
  /Notification\.requestPermission\(function \(r\)/.test(notifySrc) && /setInterval\(function \(\)/.test(notifySrc) &&
  /12000/.test(notifySrc));
ok('sw.js：notificationclick 用 data.url，活页面 postMessage，无页面 openWindow',
  /includeUncontrolled: true/.test(swSrc) && /postMessage\(\{ type: 'xz:notify-click', data: data \}\)/.test(swSrc) &&
  /clients\.openWindow\(target\)/.test(swSrc));
ok('app.js：网页 / APK 两套后台通知卡（卡头 + 指引 + 分组页签）',
  /浏览器后台通知弹窗/.test(appSrc) && /手机浏览器怎么开通知弹窗？/.test(appSrc) &&
  /id="stBgPermAsk"/.test(appSrc) && /id="stBgPermDot"/.test(appSrc) && /id="stBgPermStatus"/.test(appSrc) &&
  /id="stBgGuideTx"/.test(appSrc) && /n: nativeNotify \? '系统通知' : '后台通知'/.test(appSrc) &&
  /id="stNotifyMode"/.test(appSrc) && /id="stNotifyLock"/.test(appSrc) && /id="stNotifyHealth"/.test(appSrc));
ok('app.js：通知深链路由与启动不抹 hash',
  /function applyDeepLink\(\)/.test(appSrc) && /location\.hash/.test(appSrc) &&
  /keepNotifyHash/.test(appSrc) && /var bootHash = location\.hash/.test(appSrc) &&
  /cid=\(\[\^&\]\+\)/.test(appSrc));
ok('CSS v485：.np-guide / 四态圆点 / 主钮',
  /v485 · 消息提醒：网页 \/ APK 两套后台通知分开设计/.test(cssSrc) &&
  /\.np-guide\{/.test(cssSrc) && /\.np-perm-dot\.bad\{/.test(cssSrc) && /\.np-ask\{/.test(cssSrc));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b);
  });
});

console.log('\n[E] SW notificationclick 单测');
(async () => {
  const listeners = {}, posted = [], opened = [];
  const swCtx = {
    console,
    URL: URL,
    setTimeout: setTimeout, clearTimeout: clearTimeout,
    location: { origin: 'https://x.test' },
    caches: {},
    clients: {
      matchAll: () => Promise.resolve([{ url: 'https://x.test/index.html', focus() { posted.push('focus'); }, postMessage(m) { posted.push(m); } }]),
      openWindow(u) { opened.push(u); return Promise.resolve(); }
    }
  };
  swCtx.self = { addEventListener: (t, f) => { listeners[t] = f; }, location: swCtx.location };
  vm.runInNewContext(rawSrc('sw.js'), swCtx, { filename: 'sw.js' });
  ok('sw.js 注册了 notificationclick', typeof listeners.notificationclick === 'function');
  let closed = 0, waited = null;
  listeners.notificationclick({
    notification: { data: { url: 'https://x.test/index.html#/home?cid=c9', cid: 'c9' }, close() { closed++; } },
    waitUntil(p) { waited = p; }
  });
  await Promise.resolve(waited);
  await sleep(10);
  ok('活页面：点通知 close + postMessage + focus（不新开窗）',
    closed === 1 && posted.indexOf('focus') >= 0 &&
    posted.some(m => m && m.type === 'xz:notify-click' && m.data && m.data.cid === 'c9' && m.data.url.indexOf('#/home?cid=c9') > 0) &&
    opened.length === 0, posted);
  /* 没有活着页面 → openWindow(target) */
  swCtx.clients.matchAll = () => Promise.resolve([]);
  const opened2 = [];
  swCtx.clients.openWindow = (u) => { opened2.push(u); return Promise.resolve(); };
  let waited2 = null;
  listeners.notificationclick({
    notification: { data: { url: 'https://x.test/index.html#/letter?open=lt9', letter: 'lt9' }, close() {} },
    waitUntil(p) { waited2 = p; }
  });
  await Promise.resolve(waited2);
  await sleep(10);
  ok('无页面：openWindow 打开带 ?open= 的地址',
    opened2.length === 1 && opened2[0] === 'https://x.test/index.html#/letter?open=lt9', opened2);

  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) { try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} if (!dp) await sleep(150); }
    const gj = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: dp, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list; for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result && r.result.result.value;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 80; i++) { if (await ev("typeof XZ==='object' && !!XZ.data && !!XZ.notify && !!document.querySelector('.cx')")) break; await sleep(200); }
    await sleep(400);

    console.log('\n[B] 运行期：浏览器（网页端）后台通知卡');
    try { await send('Browser.grantPermissions', { origin: 'http://127.0.0.1:' + PORT, permissions: ['notifications'] }); } catch (e) {}
    await sleep(200);
    const perm0 = await ev("XZ.notify.permState ? XZ.notify.permState() : XZ.notify.perm()");
    ok('权限已允许（Browser.grantPermissions 生效）', perm0 === 'granted', perm0);
    await ev("(function(){document.querySelectorAll('.hello,.gate').forEach(function(e){e.remove();}); XZ.closeSheet&&XZ.closeSheet(); XZ.data.settings.bgNotify=false; XZ.data.settings.bgNotifySet=false; if(XZ.save)XZ.save(); XZ.openNotifySettings(); return 1;})()");
    await sleep(300);
    await ev("(function(){var b=document.querySelector('.sheet-bd > .pg-bar[data-xzseg=\"notify-panel\"] [data-pseg=\"bg\"]'); if(b)b.click(); return 1;})()");
    await sleep(200);
    const b1 = await ev(`(function(){
      var bar=document.querySelector('.sheet-bd > .pg-bar[data-xzseg="notify-panel"]');
      var btns=bar?[].slice.call(bar.querySelectorAll('[data-pseg]')):[];
      var guide=document.querySelector('.np-guide');
      return {
        labels: btns.map(function(b){return b.textContent;}).join('|'),
        guide: !!guide,
        guideTitle: guide ? (guide.querySelector('.np-guide-ti')||{}).textContent : '',
        status: (document.querySelector('#stBgPermStatus')||{}).textContent || '',
        dot: (document.querySelector('#stBgPermDot')||{}).className || '',
        ask: (document.querySelector('#stBgPermAsk')||{}).textContent || '',
        hasMode: !!document.querySelector('#stNotifyMode'),
        hasLock: !!document.querySelector('#stNotifyLock'),
        hasHealth: !!document.querySelector('#stNotifyHealth'),
        cb: (document.querySelector('#stBgNotify')||{}).checked
      };
    })()`);
    ok('网页端页签＝后台保活|后台通知|前台弹窗', b1.labels === '后台保活|后台通知|前台弹窗', b1.labels);
    ok('网页指引块在：标题 / 权限状态 / 主钮', b1.guide && b1.guideTitle === '手机浏览器怎么开通知弹窗？' &&
      /通知权限已允许/.test(b1.status) && /np-perm-dot ok/.test(b1.dot), b1);
    ok('已授权但开关关着：主钮写「一键开启后台通知」', b1.ask === '一键开启后台通知' && b1.cb === false, b1.ask);
    ok('网页卡不混 APK 专属行（声音震动/锁屏/横幅自检）',
      !b1.hasMode && !b1.hasLock && !b1.hasHealth, b1);

    /* 主钮：一键开启开关 */
    await ev("(function(){document.querySelector('#stBgPermAsk').click(); return 1;})()");
    await sleep(200);
    const b2 = await ev(`(function(){ return {
      on: XZ.data.settings.bgNotify === true, set: XZ.data.settings.bgNotifySet === true,
      ask: (document.querySelector('#stBgPermAsk')||{}).textContent || '',
      cb: (document.querySelector('#stBgNotify')||{}).checked,
      tip: (document.querySelector('#stBgNotifyTip')||{}).textContent || ''
    }; })()`);
    ok('点主钮：开关打开并落盘，主钮变「发一条测试通知」', b2.on && b2.set && b2.cb &&
      b2.ask === '发一条测试通知' && /已开 · 通知权限：已允许/.test(b2.tip), b2);

    /* 再点主钮：发测试通知（stub 记调用） */
    await ev("(function(){ window.__tb=[]; var o=XZ.notify.testBg; window.__oldTB=o; XZ.notify.testBg=function(p){ window.__tb.push(p||{}); return Promise.resolve('ok'); }; document.querySelector('#stBgPermAsk').click(); return 1; })()");
    await sleep(150);
    const b3 = await ev("JSON.stringify(window.__tb)");
    ok('主钮发测试通知：走 XZ.notify.testBg（通知测试）', /"title":"通知测试"/.test(b3) && /后台通知能弹出来/.test(b3), b3);
    await ev("(function(){ if(window.__oldTB) XZ.notify.testBg=window.__oldTB; XZ.closeSheet(); return 1;})()");

    /* SW 通道：模拟手机浏览器（new Notification 抛 Illegal constructor + 假 SW 注册） */
    const swRes = await ev(`(function(){
      window.__swShown = [];
      var RealN = window.Notification;
      window.__realN = RealN;
      function FakeN(){ throw new TypeError('Illegal constructor'); }
      FakeN.permission = 'granted';
      window.Notification = FakeN;
      try {
        Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
          configurable: true,
          value: function(){ return Promise.resolve({ showNotification: function(t, o){ window.__swShown.push({ t: t, o: o }); return Promise.resolve(); } }); }
        });
      } catch (e) {}
      Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return true; } });
      var r = XZ.notify.bg({ title: 'TA', body: '晚安', cid: 'c0', src: 'chat' });
      return Promise.resolve().then(function(){ return new Promise(function(res){ setTimeout(function(){
        var out = { ret: r, n: window.__swShown.length, first: window.__swShown[0] || null, perm: XZ.notify.permState() };
        res(out);
      }, 250); }); });
    })()`);
    ok('手机浏览器：new Notification 抛错时 bg 仍返回 true 并走 SW showNotification',
      swRes && swRes.ret === true && swRes.n === 1 && swRes.perm === 'granted', swRes && { ret: swRes.ret, n: swRes.n, perm: swRes.perm });
    const f = swRes && swRes.first;
    ok('SW 通知载荷：标题/正文/头像 dataURL/直达 #/home?cid=c0',
      f && f.t === '【聊天】TA' && f.o.body === '晚安' && /^data:image\//.test(f.o.icon || '') &&
      f.o.data && f.o.data.cid === 'c0' && /#\/home\?cid=c0$/.test(f.o.data.url || ''), f && { t: f.t, body: f.o.body, url: f.o.data && f.o.data.url });
    const swLetter = await ev(`(function(){
      window.__swShown = [];
      XZ.notify.bg({ title: 'TA', body: '你的信到了', cid: 'c0', src: 'letter' });
      return new Promise(function(res){ setTimeout(function(){ res(window.__swShown[0] || null); }, 220); });
    })()`);
    ok('SW 通知标题带来源前缀（信箱）', swLetter && swLetter.t === '【信箱】TA', swLetter && swLetter.t);
    const tbRes = await ev(`(function(){
      window.__swShown = [];
      return XZ.notify.testBg({ title: '通知测试', body: '后台通知能弹出来，就长这样。', cid: 'c0' }).then(function(r){
        return { r: r, n: window.__swShown.length, data: window.__swShown[0] && window.__swShown[0].o && window.__swShown[0].o.data };
      });
    })()`);
    ok('testBg 在页面可见时也走 SW showNotification 并返回 ok',
      tbRes && tbRes.r === 'ok' && tbRes.n === 1 && tbRes.data && /#\/home\?cid=c0$/.test(tbRes.data.url || ''), tbRes);

    /* SW 消息点击：活页面直达信件 */
    const clickRes = await ev(`(function(){
      var got = [];
      var old = XZ.notify.openLetter;
      XZ.notify.openLetter = function(id){ got.push(id); };
      try {
        navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'xz:notify-click', data: { letter: 'lt-77' } } }));
      } catch (e) { return { err: String(e) }; }
      XZ.notify.openLetter = old;
      return { got: got };
    })()`);
    ok('SW 点击消息（活页面）：直达那封信 openLetter(lt-77)',
      clickRes && clickRes.got && clickRes.got[0] === 'lt-77', clickRes);
    await ev("(function(){ try{ window.Notification=window.__realN; }catch(e){} try{ delete document.hidden; }catch(e){} return 1; })()");

    console.log('\n[C] 运行期：模拟 APK 时的「系统通知」卡');
    const apk1 = await ev(`(function(){
      window.__oldNative = XZ.native;
      window.__oldApkOn = XZ.apk.on;
      XZ.native = { available:true, keepAvailable:false, permCache:function(){return 'granted';}, perm:function(){return Promise.resolve('granted');}, isForeground:function(){return true;} };
      XZ.apk.on = function(){ return true; };
      XZ.openNotifySettings();
      return 1;
    })()`);
    await sleep(250);
    await ev("(function(){var b=document.querySelector('.sheet-bd > .pg-bar[data-xzseg=\"notify-panel\"] [data-pseg=\"bg\"]'); if(b)b.click(); return 1;})()");
    await sleep(180);
    const c1 = await ev(`(function(){
      var bar=document.querySelector('.sheet-bd > .pg-bar[data-xzseg="notify-panel"]');
      var btns=bar?[].slice.call(bar.querySelectorAll('[data-pseg]')):[];
      var seg=document.querySelector('.sheet-bd > .pg-seg[data-pseg-body="bg"]');
      return {
        labels: btns.map(function(b){return b.textContent;}).join('|'),
        head: seg ? ((seg.querySelector('.pcard-hd')||{}).textContent||'') : '',
        guide: !!document.querySelector('.np-guide'),
        hasMode: !!document.querySelector('#stNotifyMode'),
        hasLock: !!document.querySelector('#stNotifyLock'),
        hasHealth: !!document.querySelector('#stNotifyHealth'),
        hasSys: !!document.querySelector('#stNotifySys'),
        hasBgCb: !!document.querySelector('#stBgNotify')
      };
    })()`);
    ok('APK 页签＝后台保活|系统通知|前台弹窗', c1.labels === '后台保活|系统通知|前台弹窗', c1.labels);
    ok('APK 卡头＝系统通知（切后台），仍是原生系统通知设计（声音/锁屏/健康自检）',
      c1.head === '系统通知（切后台）' && c1.hasMode && c1.hasLock && c1.hasHealth && c1.hasSys && c1.hasBgCb, c1);
    ok('APK 不出现网页通知指引（两套分开）', !c1.guide, c1.guide);
    await ev("(function(){ XZ.native=window.__oldNative; XZ.apk.on=window.__oldApkOn; XZ.closeSheet(); return 1; })()");

    console.log('\n[D] 冷启动：通知深链 hash 不被抹平');
    await send('Page.navigate', { url: BASE + '#/home?cid=c0' });
    for (let i = 0; i < 80; i++) { if (await ev("typeof XZ==='object' && !!XZ.data && !!document.querySelector('.cx')")) break; await sleep(200); }
    await sleep(500);
    const d1 = await ev("JSON.stringify({ hash: location.hash, view: document.body.dataset.view, cid: XZ.contactId ? XZ.contactId() : '' })");
    const d1o = JSON.parse(d1);
    ok('冷启动保留 #/home?cid=c0 并落在聊天页', d1o.hash === '#/home?cid=c0' && d1o.view === 'chuanxun' && d1o.cid === 'c0', d1o);

    /* 验证 ?cid= 真的切人（加一位临时联系人再走同一条 hash 路由） */
    const d2 = await ev(`(function(){
      if (!XZ.contacts().some(function(c){return c.id==='c9';})) XZ.contacts().push({id:'c9',name:'测试九',sign:'',avatar:'',gender:''});
      if (XZ.save) XZ.save();
      location.hash = '#/home?cid=c9';
      return new Promise(function(res){ setTimeout(function(){ res(JSON.stringify({ cid: XZ.contactId ? XZ.contactId() : '', hash: location.hash })); }, 900); });
    })()`);
    const d2o = JSON.parse(d2);
    ok('路由 ?cid=c9：切到这一位', d2o.cid === 'c9', d2o);

    /* 验证 #/letter?open= 深链直达那一封信（注入一封再走 hash） */
    const d3 = await ev(`(function(){
      XZ.letters().push({ id:'lt-smoke', cid:'c0', from:'ta', text:'深链来的信', t:Date.now(), read:false });
      location.hash = '#/letter?open=lt-smoke';
      return new Promise(function(res){
        var n = 0;
        var iv = setInterval(function(){
          n++;
          if (document.querySelector('.lt-read-wrap') || n > 40) {
            clearInterval(iv);
            res(JSON.stringify({ read: !!document.querySelector('.lt-read-wrap'), view: document.body.dataset.view }));
          }
        }, 100);
      });
    })()`);
    const d3o = JSON.parse(d3);
    ok('路由 #/letter?open=lt-smoke：信箱页摊开那封信', d3o.read === true && d3o.view === 'letter', d3o);
    await ev("(function(){ XZ.closeSheet(); XZ.go('home'); return 1; })()");
    await sleep(300);

    /* 权限四态文案（denied / default）：stub permState 后重开面板 */
    const d4 = await ev(`(function(){
      var oldPS = XZ.notify.permState;
      var sts = ['denied','default'], idx = 0, out = {};
      return new Promise(function(res){
        function next(){
          if (idx >= sts.length) { XZ.notify.permState = oldPS; XZ.closeSheet(); res(JSON.stringify(out)); return; }
          var st = sts[idx++];
          XZ.notify.permState = function(){ return st; };
          XZ.closeSheet();
          XZ.openNotifySettings();
          setTimeout(function(){
            var b = document.querySelector('.sheet-bd > .pg-bar[data-xzseg="notify-panel"] [data-pseg="bg"]');
            if (b) b.click();
            setTimeout(function(){
              out[st] = {
                dot: (document.querySelector('#stBgPermDot')||{}).className || '',
                ask: (document.querySelector('#stBgPermAsk')||{}).textContent || '',
                status: (document.querySelector('#stBgPermStatus')||{}).textContent || ''
              };
              next();
            }, 160);
          }, 160);
        }
        next();
      });
    })()`);
    const d4o = JSON.parse(d4);
    ok('权限被挡：红点 + 主钮说明怎么允许', /np-perm-dot bad/.test(d4o.denied.dot) &&
      /通知被挡住了/.test(d4o.denied.ask) && /浏览器已挡下本站通知/.test(d4o.denied.status), d4o.denied);
    ok('权限未申请：警示点 + 「① 点这里开启通知权限」', /np-perm-dot warn/.test(d4o.default.dot) &&
      /① 点这里开启通知权限/.test(d4o.default.ask) && /还没开启通知权限/.test(d4o.default.status), d4o.default);

    console.log('\n[B2] 320 窄屏不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 700, deviceScaleFactor: 2, mobile: true });
    await sleep(200);
    await ev("(function(){document.querySelectorAll('.hello,.gate').forEach(function(e){e.remove();}); XZ.openNotifySettings(); var b=document.querySelector('.sheet-bd > .pg-bar[data-xzseg=\"notify-panel\"] [data-pseg=\"bg\"]'); if(b)b.click(); return 1;})()");
    await sleep(250);
    const ov = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd');
      var ask=document.querySelector('#stBgPermAsk');
      return { sw: document.documentElement.scrollWidth, iw: innerWidth,
        bsw: bd?bd.scrollWidth:0, bcw: bd?bd.clientWidth:0,
        askW: ask?Math.round(ask.getBoundingClientRect().width):0 };
    })()`);
    ok('320 宽：页面/面板不横溢，主钮在宽内', ov.sw <= ov.iw + 1 && ov.bsw <= ov.bcw + 1 && ov.askW > 120 && ov.askW <= 300, ov);

    ok('全程无控制台异常', exceptions.length === 0, exceptions.slice(0, 3));
    await ev("XZ.closeSheet && XZ.closeSheet()");
  } catch (e) {
    fail++; console.log('  ✗ runner: ' + (e && e.message));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + (fail ? 'FAILED ' + fail + ' / ' + (pass + fail) : 'ALL PASS ' + pass));
  process.exit(fail ? 1 : 0);
})();
