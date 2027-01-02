/* ===========================================================
   _smoke_float_fast.cjs — 悬浮小框：打开更快 + 加载层不再画旧消息（2026-12-31）
   跑法：node tools/_smoke_float_fast.cjs

   用户报：
     「点通知后用悬浮小窗打开：小窗写着『正在打开聊天…』，上面还显示着和通知一样的讯息」
     「对面打电话给我，『正在打开聊天…』上面那段文字变成『给你寄了一封信，记得看』」
     「APK 打开悬浮小框的速度很慢」

   守这些：
     A 静态：加载遮层只剩「正在打开聊天…」（不再画 currentLast 预览）；回前台 park 暂存
       （保留 WebView，不销毁）；JS 回前台走 chatFloatPark；浮窗页不等 hydrate；
       懒加载视图脚本与依赖并行取
     B 运行期：?float=1 页面仍能挂起聊天页（输入栏在、不抛异常）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8941;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-floatfast-' + Date.now());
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
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const chatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const nativeJs = read('js/native.js');
const appJs = read('js/app.js');

console.log('[A] 静态');
const maskFn = (chatJava.match(/private View buildWebLoadMask\(\)[\s\S]*?\n    \}/) || [''])[0];
ok('A1 加载遮层不再把旧消息画成气泡（只剩「正在打开聊天…」）',
  maskFn.length > 0 && /正在打开聊天…/.test(maskFn) && !/lv\.setText\(currentLast\)/.test(maskFn) &&
  !/currentLast/.test(maskFn) && !/setBackground\(paper\(/.test(maskFn.replace(/m\.setBackground\(paper\(/g, '')));

ok('A2 Java 回前台只 park 暂存：保留 WebView，apply 时 onResume 复用',
  /private boolean parked = false;/.test(chatJava) &&
  /static void park\(Context c\)/.test(chatJava) && /private void parkSelf\(\)/.test(chatJava) &&
  /if \(parked\) return;/.test(chatJava) && /webView\.onPause\(\)/.test(chatJava) &&
  /webView\.onResume\(\)/.test(chatJava) && /if \(!collapsed\) savePos\(\);/.test(chatJava) &&
  /parked = false;/.test(chatJava.replace(/parked = false;/g, 'parked = false;')) &&
  /private void remove\(\) \{\s*\n\s*parked = false;/.test(chatJava) &&
  /if \(parked\) \{\s*\n\s*parked = false;[\s\S]{0,160}webView\.onResume\(\)[\s\S]{0,220}webView\.resumeTimers\(\)/.test(chatJava));

ok('A3 App 回前台与桥接都走 park（JS chatFloatPark → MainActivity → XzChatFloat.park）',
  /try \{ XzChatFloat\.park\(this\); \}/.test(mainJava) &&
  /public void chatFloatPark\(\) \{\s*\n\s*ui\("chatFloatPark", \(\) -> XzChatFloat\.park\(MainActivity\.this\)\);/.test(mainJava) &&
  /chatFloatPark: function \(\)/.test(nativeJs) && /window\.XZAndroid\.chatFloatPark/.test(nativeJs) &&
  /function apkFloatParkNow\(\)/.test(appJs) && /apkFloatParkNow\(\);[\s\S]{0,240}\/\* 从浮窗回 App/.test(appJs));

ok('A4 浮窗页启动不等 IDB hydrate（先用镜像立刻挂，正本回来再 xz:data 重画）',
  /if \(XZ\.floatPage && XZ\.floatPage\(\)\) \{ bootAfterLoad\(\); return; \}/.test(appJs) &&
  /if \(XZ\.floatPage && XZ\.floatPage\(\)\) \{ bootAfterLoad\(\); return; \}[\s\S]{0,260}try \{ ready = \(XZ\.hydrate/.test(appJs));

ok('A5 视图脚本与依赖并行取（不再串行 .then 再取主脚本）',
  /function loadView\(raw\)[\s\S]*?Promise\.all\(jobs\)/.test(appJs) &&
  !/pending\.then\(function \(\) \{ return loadScript\(src\); \}\)/.test(appJs));

console.log('[B] 运行期（?float=1）');
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: SERVE, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=360,520', 'about:blank'], { stdio: 'ignore' });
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
    await ev('window.__xzErr=0;window.addEventListener("error",function(){window.__xzErr++});');
    await s('Page.navigate', { url: BASE + '?float=1&cid=c0' });
    let ready = false;
    for (let i = 0; i < 60; i++) {
      if (await ev('!!(window.XZ&&XZ.ViewChuanxun&&document.querySelector(".view.cx"))')) { ready = true; break; }
      await sleep(250);
    }
    await sleep(400);
    const st = await ev(`(function(){return {float:!!XZ.floatPage(),cid:XZ.contactId(),input:!!document.querySelector('#cxInput'),
      send:!!document.querySelector('#cxSend'),list:!!document.querySelector('#chatList'),err:window.__xzErr||0,view:XZ.data&&XZ.data.activeChat}})()`);
    ok('B1 浮窗页能挂起聊天页（输入栏/发送/消息列表都在）', ready && st.float && st.input && st.send && st.list, st);
    ok('B2 浮窗页启动零页面异常', st.err === 0, st);
  } finally {
    try { await send('Target.closeTarget', { targetId: tid }); } catch (e) {}
    console.log('\n悬浮小框快开：' + pass + ' PASS / ' + fail + ' FAIL');
    try { chrome.kill(); server.kill(); } catch (e) {}
    ws.close(); bws.close(); process.exit(fail ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });
