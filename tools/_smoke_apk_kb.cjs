/* ===========================================================
   _smoke_apk_kb.cjs — APK 底栏让键盘：原生报高 + 网页那一路不重复扣
   （2026-12-02 荣耀 X50：「底部输入框会被键盘遮挡」）

   病根：荣耀 MagicOS 那批 ROM 键盘弹起时既不缩布局视口，也不缩
   visualViewport —— js/viewport.js 原来量的那条差恒为 0，--xzk-kb 一直是
   0，聊天底栏就锚在物理屏底被键盘盖住（stock Android 上同一份代码是好的，
   模拟器实测 891→578，底栏跟着上来）。所以补一条原生兜底：

     · MainActivity 在 decorView 上量键盘高（IME inset 与可见区取大），
       扣掉内容层已经吃到的 padding（那一截 WebView 已经让过），
       再把剩下的 CSS px 推给 XZ.viewport.nativeKb()；
     · viewport.js 收到后只补「布局还没让掉的部分」（APK 里按 screen.height
       与 100dvh 的差算），避免扣两遍把底栏顶到半空。

   守这几件事：
     A. 源码：原生探针五项、网页入口与二道闸、诊断读对变量名；
     B. 运行期（无头 Chrome）：nativeKb(300) 真把 --xzk-kb 写下去、
        .app 收短、底栏跟着上移；归零还原；非编辑焦点不补；
        非法值不炸；
     C. 零异常。
   跑法：node tools/_smoke_apk_kb.cjs（自起 8834 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8834;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apkkb-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const java = fs.readFileSync(path.join(ROOT,
    'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  const vp = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  const diag = fs.readFileSync(path.join(ROOT, 'js/diag.js'), 'utf8');

  ok('A1 原生挂了键盘探针', /private void installKeyboardProbe\(\)/.test(java) &&
    /addOnGlobalLayoutListener\(this::measureKeyboard\)/.test(java));
  ok('A2 首选 IME inset、再取可见区大的那个', /getInsets\(WindowInsetsCompat\.Type\.ime\(\)\)\.bottom/.test(java) &&
    /px = Math\.max\(px, keyboardFromVisibleFrame\(\)\)/.test(java));
  ok('A3 按几何算「键盘还盖着 WebView 多少」', /queuePublish\(coveredByKeyboardPx\(\)\)/.test(java) &&
    /private int coveredByKeyboardPx\(\)/.test(java));
  ok('A3b 停稳了才推（弹起动画里的半高不发）', /scheduleKbSettle\(\)/.test(java) &&
    /KB_SETTLE_MS/.test(java) && /kbChangedAt/.test(java));
  ok('A4 推给网页 XZ.viewport.nativeKb', /XZ\.viewport\.nativeKb&&XZ\.viewport\.nativeKb\(/.test(java));
  ok('A5 桥上有 keyboardHeight() 供诊断', /public int keyboardHeight\(\)/.test(java));
  ok('A6 切后台归零', /resetKeyboard\(\)/.test(java) && /onPause\(\)[\s\S]{0,160}resetKeyboard/.test(java));
  ok('A7 网页有 nativeKb 入口', /nativeKb: function \(px\)/.test(vp));
  /* 2026-12-03 viewport.js 重写后，判据从行内 `editable(active)` 变成先落一个
     focused 变量（同一件事：input/textarea/select/contenteditable 才算编辑焦点）。
     守的仍是「没输入焦点就不补」。 */
  ok('A8 只在编辑焦点上补', /var focused = editable\(active\)/.test(vp) &&
    /if \(vv && focused\)/.test(vp));
  ok('A9 原生数原样采用（vv 没缩），且不拿壳高去减', /var nativeApply = nkb;/.test(vp) &&
    /px = Math\.max\(px, nativeApply\);/.test(vp) && !/nkb - taken/.test(vp));
  ok('A9d 原生报大时夹到可视区下缘（荣耀 500 Pro）', /visBottom < layoutH - 90/.test(vp) &&
    /Math\.min\(nativeApply, Math\.max\(0, Math\.round\(layoutH - visBottom\)\)\)/.test(vp));
  ok('A9b 推送走 PreDraw（布局落定再算 CSS px）', /addOnPreDrawListener/.test(java) &&
    /publishQueued/.test(java));
  ok('A9c 弹起动画补几拍（有上限）', /kbPollLeft/.test(java) && /pollKeyboard\(\)/.test(java));
  ok('A10 诊断读 --xzk-kb（不是 --kb）', /getPropertyValue\('--xzk-kb'\)/.test(diag) &&
    !/getPropertyValue\('--kb'\)/.test(diag));
  ok('A11 诊断带原生键盘高（raw/pad/need）', /XZAndroid\.diagNative/.test(diag) && /kbRaw/.test(diag));
  ok('A12 诊断报底栏是否被挡', /被挡/.test(diag));
  /* 旧做法的两处坑不许回潮：拿 innerHeight 当补偿基准、一收到原生数就补。
     2026-12-03 起多了一枚 baseH（无焦点时的版面短边）：它只用来判「版面矮了 90
     以上」→ 挂 data-ime 给 CSS 让位，**不许**进高度补偿（px 仍由 dynamicHeight−vv 算）。
     所以这里守的是「baseH 不参与 px 计算」，不是「源码里不许出现 baseH」。 */
  ok('A13 baseH 只判 data-ime，不进高度补偿', /var imeByLayout = focused && baseH > 0/.test(vp) &&
    /px = Math\.round\(layoutH - vh - off\)/.test(vp) &&
    !/px\s*=\s*[^;\n]*baseH/.test(vp));
  ok('A14 不做「等布局缩」的定时补丁', !/NKB_SETTLE/.test(vp));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws = null;
  const killAll = () => {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  };
  process.on('exit', killAll);

  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 160; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('#cxInput') && !!XZ.viewport`)) { ready = true; break; }
      await sleep(200);
    }
    ok('B0 聊天页与 viewport 已就绪', ready);
    if (!ready) throw new Error('页面 32 秒内没挂起来');
    await ev(`(function(){ try{ XZ.gate && XZ.gate.open && XZ.gate.open(); }catch(e){}
      var ok=document.querySelector('.hello-ok'); if(ok) ok.click();
      try{ XZ.confirmClose && XZ.confirmClose(); }catch(e){}
      return 1; })()`);
    await sleep(900);

    /* ---------- B. 运行期 ---------- */
    console.log('\n[B] 运行期');
    const before = await ev(`(function(){
      var app=document.querySelector('.app');
      var comp=document.querySelector('.cx .composer');
      return {app:Math.round(app.getBoundingClientRect().height),
              comp:Math.round(comp.getBoundingClientRect().bottom),
              kb:XZ.viewport.keyboard()};
    })()`);
    ok('B1 开局 --xzk-kb 为 0', before.kb === 0, JSON.stringify(before));

    await ev(`(function(){var i=document.querySelector('#cxInput');i.focus();return 1;})()`);
    await sleep(60);
    await ev(`XZ.viewport.nativeKb(300); 1`);
    /* .app 的 height 挂了一枚 .14s 过渡（CSS v273），等它走完再量。 */
    await sleep(320);
    const up = await ev(`(function(){
      var d=document.documentElement, app=document.querySelector('.app');
      var comp=document.querySelector('.cx .composer');
      return {kbv:(getComputedStyle(d).getPropertyValue('--xzk-kb')||'').trim(),
              data:d.getAttribute('data-kb'),
              app:Math.round(app.getBoundingClientRect().height),
              comp:Math.round(comp.getBoundingClientRect().bottom),
              kb:XZ.viewport.keyboard(), nk:XZ.viewport.nativeKbNow()};
    })()`);
    ok('B2 原生 300px 写进 --xzk-kb', up.kbv === '300px', up.kbv);
    ok('B3 同数值挂 data-kb（根滚动层守卫认它）', up.data === '300', up.data);
    ok('B4 .app 正好收短 300', Math.abs((before.app - up.app) - 300) <= 1, before.app + '→' + up.app);
    ok('B5 底栏跟着上移 300', Math.abs((before.comp - up.comp) - 300) <= 1, before.comp + '→' + up.comp);
    ok('B6 keyboard() 读到同一个数', up.kb === 300, String(up.kb));

    await ev(`XZ.viewport.nativeKb(0); 1`);
    await sleep(320);
    const down = await ev(`(function(){
      var d=document.documentElement, app=document.querySelector('.app');
      return {inline:(d.style.getPropertyValue('--xzk-kb')||'').trim(),
              data:d.getAttribute('data-kb'),
              app:Math.round(app.getBoundingClientRect().height), kb:XZ.viewport.keyboard()};
    })()`);
    /* themes.css 里 --xzk-kb 的基值就是 0px，变量「摘掉」要看行内那一格。 */
    ok('B7 归零后行内变量摘掉', down.inline === '' && down.data === null, JSON.stringify(down));
    ok('B8 .app 回到原高', Math.abs(down.app - before.app) <= 1, before.app + '→' + down.app);
    ok('B9 keyboard() 归零', down.kb === 0, String(down.kb));

    /* 键盘开着时再点另一只框：高度没变也得补（否则新框落在键盘后面） */
    await ev(`XZ.viewport.nativeKb(268); 1`);
    await sleep(320);
    const again = await ev(`XZ.viewport.keyboard()`);
    ok('B10 换一档高度照常生效', again === 268, String(again));

    /* 非编辑焦点（列表页、设置页）不该让壳缩 */
    await ev(`(function(){
      var i=document.querySelector('#cxInput'); i.blur();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      XZ.viewport.nativeKb(300); return 1;
    })()`);
    await sleep(120);
    const blurred = await ev(`(function(){
      var d=document.documentElement;
      return {inline:(d.style.getPropertyValue('--xzk-kb')||'').trim(), kb:XZ.viewport.keyboard()};
    })()`);
    ok('B11 焦点离开时不缩壳', blurred.kb === 0 && blurred.inline === '', JSON.stringify(blurred));

    /* 非法值：不写进变量、不抛 */
    const junk = await ev(`(function(){
      var out={};
      ['abc','-40',null,undefined,NaN].forEach(function(v){
        try { XZ.viewport.nativeKb(v); } catch(e) { out[String(v)]='throw'; }
      });
      return out;
    })()`);
    ok('B12 非法值不抛', Object.keys(junk).length === 0, JSON.stringify(junk));
    await ev(`XZ.viewport.nativeKb(0); 1`);
    await sleep(80);

    /* ---------- C. 异常 ---------- */
    console.log('\n[C] 异常');
    ok('C1 全程零控制台异常', errs.length === 0, errs.slice(0, 3).join(' | '));
  } finally {
    killAll();
  }

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.stack || e); process.exit(1); });
