/* ===========================================================
   _smoke_apk_input_conn.cjs — 输入栏「字总到末尾 / 只能粘一行」的两条根因
   ------------------------------------------------------------
   来龙去脉（2026-12-04 第六轮，用户：「输入栏里输入文字会强制显示到最末」
   ＋「无法自由粘贴文字，只能粘贴一行的内容，多的字都无法粘贴」，APK 一直有）：
   ① capacitor.config.json 里 `android.captureInput: true` —— Capacitor 的
      CapacitorWebView.onCreateInputConnection() 会返回一枚
      `new BaseInputConnection(this, false)`（this 是 WebView，getEditable() 恒 null），
      Chromium 自己的 ImeAdapter 与「光标在哪」的回报整个不在场。
   ② CapacitorWebView.dispatchKeyEvent() 对 ACTION_MULTIPLE 直接跑一段手拼 JS：
      `document.activeElement.value = document.activeElement.value + '…'`
      · 不看光标 ⇒ 插在中间也落到最末；
      · 字符串没转义 ⇒ 带换行/引号/反斜杠的整段（多行粘贴必带 \n）语法错误，
        一个字都进不去 —— 正是「只能粘一行」。
   修法：① 两份配置都改 captureInput:false；② 本仓 XzWebView 覆盖父类那一条，
   改成按光标插入（走网页验过的 XZ.pasteInto，JSONObject.quote 转义）；③ 网页侧
   input-ce.js 补 beforeinput(insertFromPaste) 第二道口（有的 WebView 不派 paste）。

   守这些事（静态 14 项 ＋ 运行期 6 项）：
     A. 配置：两份 capacitor.config.json 都是 captureInput:false 且彼此一致；
     B. 壳：XzWebView 存在、extends CapacitorWebView、重写 dispatchKeyEvent、
        认 ACTION_MULTIPLE、走 JSONObject.quote 与 XZ.pasteInto、
        **不许**再出现 activeElement.value 手拼注入；
     C. 挂载：res/layout/capacitor_bridge_layout_main.xml 覆盖用它且 id 仍叫 webview；
     D. 自报：MainActivity 启动轨迹与 diagNative 都带上「输入管线」两格；
     E. 网页：input-ce.js 有 insertFromPaste 第二道口；
     F. 运行期（?ceon=1，无头 Chrome）：纯 beforeinput(insertFromPaste) 把整段
        落在光标处、换行保留、光标停在插入段之后；没有纯文本时不拦也不插；
        insertText 档不拦（普通打字零影响）；paste 事件照旧；
     G. 零未捕获异常。
   跑法：node tools/_smoke_apk_input_conn.cjs（自起 8998 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8997;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-inputconn-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 壳配置：captureInput 必须关 ---------- */
  console.log('\n[A] 壳配置（captureInput）');
  const cfgSrc = read('android-app/capacitor.config.json');
  const cfgAssets = read('android-app/android/app/src/main/assets/capacitor.config.json');
  const grab = (src) => {
    const m = /"captureInput"\s*:\s*(true|false)/.exec(src);
    return m ? m[1] : '';
  };
  ok('源配置 android-app/capacitor.config.json 是 captureInput:false',
    grab(cfgSrc) === 'false', 'captureInput=' + grab(cfgSrc));
  ok('进包的 assets/capacitor.config.json 也是 false（两份都要改）',
    grab(cfgAssets) === 'false', 'captureInput=' + grab(cfgAssets));
  ok('两份取值一致（cap update 后不会被覆盖回 true）', grab(cfgSrc) === grab(cfgAssets));
  /* 反向：Capacitor 库里那支「简化键盘」还在（我们不是在跟一个不存在的 bug 打架）。
     上游若改了实现，这条转红——那时要回看 XzWebView 那层还够不够。 */
  const capWv = read('android-app/node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/CapacitorWebView.java');
  ok('反向对照：Capacitor 那条 BaseInputConnection(this,false) 仍在（病根没被上游搬走）',
    /captureInput[\s\S]{0,220}new BaseInputConnection\(this,\s*false\)/.test(capWv));

  /* ---------- B. 壳：XzWebView 把「value 拼接」换成按光标插入 ---------- */
  console.log('\n[B] 壳：XzWebView');
  const xw = read('android-app/android/app/src/main/java/com/xuzika/app/XzWebView.java');
  ok('XzWebView 存在并 extends CapacitorWebView', /class XzWebView extends CapacitorWebView/.test(xw));
  ok('重写了 dispatchKeyEvent', /public boolean dispatchKeyEvent\(KeyEvent event\)/.test(xw));
  ok('认 ACTION_MULTIPLE', /KeyEvent\.ACTION_MULTIPLE/.test(xw));
  ok('文本用 JSONObject.quote 转义（换行/引号/反斜杠不再撑破 JS）',
    /JSONObject\.quote\(/.test(xw));
  ok('按光标插入走网页的 XZ.pasteInto（input/textarea 与 .ce-box 都认）',
    /XZ\.pasteInto/.test(xw));
  ok('⚠ 不许再出现 activeElement.value 手拼注入（反向：那一句就是病根）',
    !/activeElement\.value\s*=/.test(
      /* 只看代码，不看注释：XzWebView 头部那段说明里当然会引用病根原句。 */
      xw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')));
  ok('父类那一条仍在（反向对照：我们覆盖的是它）',
    /document\.activeElement\.value[\s\S]{0,80}event\.getCharacters\(\)/.test(capWv) ||
    /activeElement\.value = document\.activeElement\.value \+/.test(capWv));

  /* ---------- C. 布局覆盖把它挂上 ---------- */
  console.log('\n[C] 布局覆盖');
  const lay = read('android-app/android/app/src/main/res/layout/capacitor_bridge_layout_main.xml');
  ok('本仓覆盖 capacitor_bridge_layout_main.xml 用 com.xuzika.app.XzWebView',
    /<com\.xuzika\.app\.XzWebView/.test(lay));
  ok('id 仍叫 webview（Bridge 按这个 id 找它）', /android:id="@\+id\/webview"/.test(lay));

  /* ---------- D. 自报：装上新包先看这两格 ---------- */
  console.log('\n[D] 诊断自报');
  const mainAct = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
  ok('启动轨迹里自报「输入管线 webview=… captureInput=…」',
    /输入管线 webview=/.test(mainAct) && /getSimpleName\(\)/.test(mainAct));
  ok('diagNative 报 wvClass 与 captureInput',
    /o\.put\("wvClass"/.test(mainAct) && /o\.put\("captureInput"/.test(mainAct));
  const diagSrc = read('js/diag.js');
  ok('诊断页把这两格写进「APK 原生」那节',
    /输入管线: /.test(diagSrc) && /简化键盘/.test(diagSrc));

  /* ---------- E. 网页侧：粘贴的第二道口 ---------- */
  console.log('\n[E] 网页：beforeinput 第二道口');
  const ceSrc = read('js/input-ce.js');
  ok('input-ce.js 认 insertFromPaste', /insertFromPaste/.test(ceSrc));
  ok('第二道口读的是 dataTransfer 的 text/plain',
    /insertFromPaste[\s\S]{0,260}dataTransfer[\s\S]{0,160}text\/plain/.test(ceSrc));
  ok('第二道口自己插（insertPlain），不是放原生按行拆',
    /dataTransfer[\s\S]{0,400}insertPlain\(box,\s*pt\)/.test(ceSrc));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const pages = (list || []).filter(t => t.type === 'page' && String(t.url || '').indexOf('chrome-extension://') !== 0);
    const page = pages[pages.length - 1] || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e2) => {
      const m = JSON.parse(e2.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(JSON.stringify(m.params).slice(0, 200));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');

    /* ---------- F. 运行期（ceon=1 强制转换，与 Android 同一支） ---------- */
    console.log('\n[F] 运行期：beforeinput 第二道口');
    await send('Page.navigate', { url: BASE + '?ceon=1&_t=' + Date.now() + '#/home' });
    await sleep(1900);
    await ev(`(function(){
      try{ XZ.splash.hide(); }catch(e){}
      var b=document.getElementById('boot'); if(b) b.classList.add('boot--out');
      document.querySelectorAll('.hello,.flakes').forEach(function(h){h.remove();});
      for(var i=0;i<4;i++){ var c=document.querySelector('.confirm'); if(!c) break;
        var no=c.querySelector('[data-r="0"]'); if(no) no.click(); else c.remove(); }
      document.querySelectorAll('.confirm').forEach(function(x){x.remove()});
      return 1; })()`);
    await sleep(400);
    await ev(`try{XZ.go('chuanxun');}catch(e){}`);
    await sleep(900);
    ok('聊天页开着、输入框已转成 contenteditable',
      (await ev(`(function(){var i=document.querySelector('#cxInput');var b=XZ.ceBoxOf&&XZ.ceBoxOf(i);return !!(b&&b.isContentEditable);})()`)) === true);

    /* F1 单独一发 beforeinput(insertFromPaste)：整段落在光标处、换行保留 */
    const f1 = await ev(`(function(){
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='前AB后'; b.focus(); b.setSelectionRange(2,2);
      var dt=new DataTransfer(); dt.setData('text/plain','第一行\\n第二行\\n第三行');
      var e=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertFromPaste',dataTransfer:dt});
      b.dispatchEvent(e);
      return { prevented:e.defaultPrevented, v:b.value, s:b.selectionStart };
    })()`);
    ok('纯 beforeinput 也拦下来了（没有 paste 事件的 ROM 走这一支）', f1 && f1.prevented === true, JSON.stringify(f1));
    ok('整段落进光标处（不是句末）', f1 && f1.v === '前A第一行\n第二行\n第三行B后', f1 && JSON.stringify(f1.v));
    ok('换行原样保留（两个 \\n，没被按行拆成 <div>）', f1 && (f1.v.match(/\n/g) || []).length === 2);
    ok('光标停在插入段之后', f1 && f1.s === 2 + '第一行\n第二行\n第三行'.length, f1 && ('s=' + f1.s));

    /* F2 拿不到纯文本：不拦、也不插（放原生那条路） */
    const f2 = await ev(`(function(){
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='甲乙'; b.focus(); b.setSelectionRange(1,1);
      var dt=new DataTransfer(); dt.setData('text/html','<b>x</b>');
      var e=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertFromPaste',dataTransfer:dt});
      b.dispatchEvent(e);
      return { prevented:e.defaultPrevented, v:b.value };
    })()`);
    ok('没有 text/plain 时不拦（反向对照）', f2 && f2.prevented === false, JSON.stringify(f2));
    ok('也没有偷偷插字', f2 && f2.v === '甲乙', f2 && JSON.stringify(f2.v));

    /* F3 普通打字（insertText）不拦 */
    const f3 = await ev(`(function(){
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='一二'; b.focus(); b.setSelectionRange(1,1);
      var e=new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertText',data:'X'});
      b.dispatchEvent(e);
      return { prevented:e.defaultPrevented, v:b.value };
    })()`);
    ok('insertText 档一个字节都不拦（普通打字零影响）', f3 && f3.prevented === false, JSON.stringify(f3));
    ok('也没有替它插字（值不动）', f3 && f3.v === '一二', f3 && JSON.stringify(f3.v));

    /* F4 paste 事件那条老路照旧（别为了第二道口把第一道口弄丢） */
    const f4 = await ev(`(function(){
      var b=XZ.ceBoxOf(document.querySelector('#cxInput'));
      b.value='左右'; b.focus(); b.setSelectionRange(1,1);
      var dt=new DataTransfer(); dt.setData('text/plain','甲\\n乙');
      var e=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt});
      b.dispatchEvent(e);
      return { prevented:e.defaultPrevented, v:b.value };
    })()`);
    ok('paste 事件仍被拦下并落成纯文本', f4 && f4.prevented === true && f4.v === '左甲\n乙右', JSON.stringify(f4));

    ok('全程零未捕获异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } finally {
    killAll();
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('\n' + pass + '/' + (pass + fail) + (fail ? '  ❌ ' + fail + ' FAIL' : '  ✅ 全绿'));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
