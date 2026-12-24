/* ===========================================================
   _smoke_num_android.cjs — 安卓数字框点进去不再闪（2026-12-24）
   用户（小米 18 Pro · HyperOS 4.0.6 · APK 0.4.86）：
     「点输入框屏幕会闪，改设置概率那些也是」。
   A 源码：
     ① core.js 数字框：安卓（UA 含 Android）不再调 select()，改 beforeinput
        「第一笔插入/删除整串替换」；失焦时原生没派 change 就补发一次；
        桌面 / iOS 的 select()＋滚动护栏原样保留；
     ② MainActivity：WebView 内核 ≥139 时 content 的 padding 不再吃 IME
        （WebView 自己缩 visualViewport，网页 --xzk-kb 收短 .app），旧内核照旧。
   B 运行期（真 CDP，安卓 UA）：
     ① 聚焦 #stPoke 不再全选（选区折叠，selectionStart===selectionEnd）；
     ② 打一个数字是替换不是追加（10 → 5，不是 105 / 510）；
     ③ 失焦落账 pokeProb=5（程序替换那一下原生不发 change，靠补发）；
     ④ 先退格清空再打 7：值 7、落账 7；
     ⑤ 连打 1、2 → 12 落账；
     ⑥ 反向对照（桌面 UA）：仍走 select() 全选（选区 0..len）。
   自起静态服务（随机端口），跑法：node tools/_smoke_num_android.cjs
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.join(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-numand-' + Date.now());
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(ROOT, p);
  if (fp.indexOf(ROOT) !== 0) { res.writeHead(403); res.end(); return; }
  fs.readFile(fp, (e, buf) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' }); res.end(buf); });
});
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); } else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); } }
function getJSON(port, p) { return new Promise((res, rej) => { http.get({ host: '127.0.0.1', port, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); }); }
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 17; M610BB Build/CP2A.260605.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/149.0.7827.91 Mobile Safari/537.36';

(async () => {
  console.log('=== 安卓数字框不闪（源码） ===');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const java = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  ok('A1 core.js 安卓分支：不调 select()，走 beforeinput 整串替换',
    /var ANDROID = \/Android\/i\.test/.test(coreSrc) &&
    /if \(ANDROID\) \{[\s\S]{0,2600}beforeinput[\s\S]{0,900}insertText[\s\S]{0,500}deleteContentBackward/.test(coreSrc));
  ok('A2 安卓分支先 return，不再落到 select() 那条路',
    /if \(ANDROID\) \{[\s\S]{0,3200}return;\s*\}\s*\/\* ① 点进来先全选/.test(coreSrc));
  ok('A3 失焦补发 change（原生没派时才补）',
    /__xzTouched[\s\S]{0,300}__xzChgSeen[\s\S]{0,160}dispatchEvent\(new Event\('change'/.test(coreSrc));
  ok('A4 桌面/iOS 的 select()＋滚动护栏还在',
    /try \{ t\.select\(\); \} catch \(e\) \{\}[\s\S]{0,120}put\(\);[\s\S]{0,120}requestAnimationFrame\(put\);[\s\S]{0,80}setTimeout\(put, 120\)/.test(coreSrc));
  ok('A5 MainActivity：WebView≥139 不再把 IME 算进 padding',
    /private static int webViewMajor\(\)/.test(java) &&
    /final boolean imeByWebView = webViewMajor\(\) >= 139;/.test(java) &&
    /Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.R && !imeByWebView/.test(java) &&
    /types \|= WindowInsetsCompat\.Type\.ime\(\);/.test(java));

  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + srv.address().port + '/index.html';
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=390,812', 'about:blank'], { stdio: 'ignore' });
  let ws; const errors = [];
  try {
    let CDP = 0;
    for (let i = 0; i < 80 && !CDP; i++) { try { CDP = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!CDP) await sleep(150); }
    let list = null;
    for (let i = 0; i < 60; i++) { try { list = await getJSON(CDP, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 812, deviceScaleFactor: 2, mobile: true });
    await send('Network.setUserAgentOverride', { userAgent: ANDROID_UA });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('.hello-ok')`)) { await sleep(300); break; } await sleep(150); }
    await ev(`(function(){var b=document.querySelector('.hello-ok'); if(b) b.click();})()`);
    await sleep(900);
    await ev(`(async function(){ XZ.go('ta'); await new Promise(r=>setTimeout(r,1200)); })()`);
    await sleep(400);
    const setup = await ev(`(async function(){
      var el = document.querySelector('#stPoke'); if (!el) return 'no el';
      var row = el.closest('.ta-row'); var k = row && row.querySelector('.ta-k');
      if (row && el.closest('.ta-body').hidden && k) k.click();
      await new Promise(r=>setTimeout(r,350));
      el = document.querySelector('#stPoke');
      el.scrollIntoView({ block: 'center' });
      await new Promise(r=>setTimeout(r,150));
      window.__el = el;
      return JSON.stringify({ v: el.value, ua: /Android/i.test(navigator.userAgent), hidden: el.closest('.ta-body').hidden });
    })()`);
    console.log('\n=== 安卓 UA 运行期 ===');
    ok('B0 安卓 UA 生效、拍一拍概率框已展开', /"u":?true|"ua":true/.test(setup) && /"hidden":false/.test(setup) && /"v":"10"/.test(setup), setup);

    /* ① 聚焦不全选 + 打 5 替换 */
    await ev(`(function(){ window.__el.focus(); })()`);
    await sleep(80);
    const sel0 = await ev(`JSON.stringify({ a: document.activeElement === window.__el, s: window.__el.selectionStart, e: window.__el.selectionEnd, v: window.__el.value })`);
    const s0 = JSON.parse(sel0);
    ok('B1 聚焦后不再全选（选区折叠）', s0.a === true && s0.s === s0.e, sel0);
    await send('Input.insertText', { text: '5' });
    await sleep(120);
    const v1 = await ev(`JSON.stringify({ v: window.__el.value, s: window.__el.selectionStart, e: window.__el.selectionEnd })`);
    ok('B2 打一个数字是整串替换（10 → 5）', JSON.parse(v1).v === '5', v1);
    await ev(`(function(){ window.__el.blur(); })()`);
    await sleep(200);
    const st1 = await ev(`(function(){ return JSON.stringify({ p: XZ.behaviorOf(XZ.contactId()).pokeProb, v: window.__el.value }); })()`);
    ok('B3 失焦补发 change：pokeProb 落账 5', JSON.parse(st1).p === 5, st1);

    /* ② 先退格清空再打 7 */
    await ev(`(function(){ window.__el.focus(); })()`);
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8 });
    await sleep(100);
    const v2 = await ev(`window.__el.value`);
    ok('B4 第一笔退格整串清空', v2 === '', JSON.stringify(v2));
    await send('Input.insertText', { text: '7' });
    await sleep(100);
    await ev(`(function(){ window.__el.blur(); })()`);
    await sleep(200);
    const st2 = await ev(`JSON.stringify({ p: XZ.behaviorOf(XZ.contactId()).pokeProb, v: window.__el.value })`);
    ok('B5 清空后打 7：值 7、落账 7', JSON.parse(st2).v === '7' && JSON.parse(st2).p === 7, st2);

    /* ③ 连打 1、2 → 12 */
    await ev(`(function(){ window.__el.focus(); })()`);
    await sleep(60);
    await send('Input.insertText', { text: '1' });
    await sleep(80);
    await send('Input.insertText', { text: '2' });
    await sleep(100);
    const v3 = await ev(`window.__el.value`);
    ok('B6 第一笔替换后第二笔正常追加（1 → 12）', v3 === '12', JSON.stringify(v3));
    await ev(`(function(){ window.__el.blur(); })()`);
    await sleep(220);
    const st3 = await ev(`JSON.stringify({ p: XZ.behaviorOf(XZ.contactId()).pokeProb, v: window.__el.value })`);
    ok('B7 两笔后落账 12', JSON.parse(st3).p === 12, st3);

    /* ④ 反向对照：桌面 UA 仍走 select() 全选 */
    console.log('\n=== 反向对照：桌面 UA 照旧全选 ===');
    await send('Network.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36' });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`!!document.querySelector('.hello-ok')`)) { await sleep(300); break; } await sleep(150); }
    await ev(`(function(){var b=document.querySelector('.hello-ok'); if(b) b.click();})()`);
    await sleep(900);
    await ev(`(async function(){ XZ.go('ta'); await new Promise(r=>setTimeout(r,1200)); })()`);
    await sleep(400);
    const d = await ev(`(async function(){
      var el = document.querySelector('#stPoke');
      var row = el.closest('.ta-row'); var k = row && row.querySelector('.ta-k');
      if (row && el.closest('.ta-body').hidden && k) k.click();
      await new Promise(r=>setTimeout(r,350));
      el = document.querySelector('#stPoke');
      el.scrollIntoView({ block: 'center' });
      await new Promise(r=>setTimeout(r,120));
      window.__el = el;
      var rr = el.getBoundingClientRect();
      window.__c = [Math.round(rr.left + rr.width / 2), Math.round(rr.top + rr.height / 2)];
      return JSON.stringify({ ua: /Android/i.test(navigator.userAgent), len: el.value.length });
    })()`);
    const dj = JSON.parse(d);
    const cc = JSON.parse(await ev(`JSON.stringify(window.__c)`));
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cc[0], y: cc[1], button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cc[0], y: cc[1], button: 'left', clickCount: 1 });
    await sleep(220);
    const dd = JSON.parse(await ev(`JSON.stringify({ s: window.__el.selectionStart, e: window.__el.selectionEnd, v: window.__el.value, act: document.activeElement === window.__el })`));
    ok('C1 桌面 UA 未走安卓分支（仍 select 全选）', dj.ua === false && dd.act && dd.s === 0 && dd.e === dd.v.length && dd.v.length > 0, JSON.stringify(dd));

    ok('D1 零异常', errors.length === 0, errors.join(' | ').slice(0, 200));
  } catch (e) { console.error('ERR', e); fail++; }
  finally { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { srv.close(); } catch (e) {} }
  console.log('\n' + pass + '/' + fail);
  process.exit(fail ? 1 : 0);
})();
