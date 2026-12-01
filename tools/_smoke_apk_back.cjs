/* ===========================================================
   _smoke_apk_back.cjs — 安卓返回键／侧滑返回（2026-11-26）
   跑法：NODE_PATH=<ws 所在目录> node tools/_smoke_apk_back.cjs（自起 8804）

   A. 原生那半：桥真注入、onBackPressed 交给 XzBackNav、有层撤层、
      根上双击收后台且全程不 finish。
   B. 浏览器反对照：没有 XZBack 时不改页面行为，__xzBack 钩子挂着无害。
   C. 有桥：聊天桌面报「没层可撤」；开弹层／出题面板／切内页都报有层，
      __xzBack 一次撤一层，撤完回桌面根。
   D. 根上提示交给网页 toast，全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8804;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-back-' + Date.now());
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

const mainJava = fs.readFileSync(path.join(ROOT,
  'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
const backJavaPath = path.join(ROOT,
  'android-app/android/app/src/main/java/com/xuzika/app/XzBackNav.java');
const backJava = fs.readFileSync(backJavaPath, 'utf8');
const navJs = fs.readFileSync(path.join(ROOT, 'js/backnav.js'), 'utf8');

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. Android 原生桥');
  ok('A1 桥注入 WebView', /XzBackNav\.register\(webView\)/.test(mainJava));
  ok('A2 桥名 XZBack', /addJavascriptInterface\(new Bridge\(\),\s*"XZBack"\)/.test(backJava));
  ok('A3 返回键接管并在已处理时收手', /public void onBackPressed\(\)[\s\S]{0,160}XzBackNav\.handle\(this\)[\s\S]{0,80}return;\s*super\.onBackPressed\(\)/.test(mainJava));
  ok('A4 有层让网页撤', /__xzBack&&window\.__xzBack\(\)/.test(backJava));
  ok('A5 根上双击收后台', /moveTaskToBack\(true\)/.test(backJava) && /ROOT_BACK_GAP\s*=\s*2000/.test(backJava));
  const backCode = backJava.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok('A6 原生不 finish 应用', !/\bfinish\s*\(/.test(backCode));
  ok('A7 网页侧只认这一枚桥', /XZBack\.setCanBack/.test(navJs) && /window\.__xzBack\s*=/.test(navJs));
  ok('A8 销毁时释放静态 WebView', /XzBackNav\.release\(webView\)/.test(mainJava) && /public static void release\(WebView web\)/.test(backJava));
  ok('A9 重新注册清掉旧返回态', /canBack = false;\s*rootBackAt = 0;/.test(backJava));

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
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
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
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expression.slice(0, 140));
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
      await send('Page.navigate', { url: BASE + '?_b=' + token + '#/' + (hash || 'home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!XZ.nativeBack && !!document.querySelector('.view')`);
        if (ready) {
          await ev(`(function(){var b=document.querySelector('#boot'); if(b) b.remove(); var n=document.querySelector('.confirm [data-r="off"]'); if(n) n.click(); return true;})()`);
          await sleep(300);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    console.log('\nB. 浏览器反对照（无桥）');
    await nav('home');
    ok('B0 页面里没有 XZBack 桥', await ev(`!window.XZBack`));
    /* 让 backnav 的轮询跑完，确认没有桥时也不报错、不往 window 上塞东西以外的行为 */
    await sleep(400);
    ok('B1 无桥时页面照常开机', await ev(`!!XZ.nativeBack && !!document.querySelector('.view.cx')`));
    const b2 = await ev(`(function(){var t=XZ.topLayer&&XZ.topLayer();var p=document.querySelector('#askPanel');return {hash:location.hash,native:XZ.nativeBack(),top:!!t,node:t&&t.node&&t.node.className,ask:!!(p&&!p.hidden),intercept:!!(XZ.backIntercept&&XZ.backIntercept())}})()`);
    ok('B2 桌面根上没有可撤层', b2 && b2.native === false, JSON.stringify(b2));

    console.log('\nC. 有桥：一次撤一层');
    /* 桥要在首帧之前就在：backnav.js 的轮询才会立刻报初值。 */
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__xzCanBack=null; window.__xzBackReports=[];
        window.XZBack={setCanBack:function(v){window.__xzCanBack=!!v;window.__xzBackReports.push(!!v);}};`
    });
    await nav('home');
    await sleep(150);
    ok('C1 桌面根上报 false', (await ev(`window.__xzCanBack`)) === false, 'got ' + await ev(`JSON.stringify(window.__xzBackReports)`));

    await ev(`XZ.openScreenFit(); true`);
    await sleep(250);
    ok('C2 开整页弹层报 true', (await ev(`window.__xzCanBack`)) === true);
    /* 弹层走 190ms 反向动画：撤层栈当场摘，节点带 .closing 再挂一瞬，不算还开着。 */
    ok('C3 原生调 __xzBack 撤掉弹层', await ev(`window.__xzBack() === true && !document.querySelector('.ov-full:not(.closing)')`));
    await sleep(220);
    ok('C3b 动画结束后节点真摘掉', await ev(`!document.querySelector('.ov-full')`));
    ok('C4 撤完报回 false', (await ev(`window.__xzCanBack`)) === false);

    await ev(`XZ.Ask.open(); true`);
    await sleep(250);
    ok('C5 出题面板报 true', (await ev(`window.__xzCanBack`)) === true);
    ok('C6 返回先收出题面板', await ev(`window.__xzBack() === true && document.querySelector('#askPanel').hidden`));
    await sleep(220);
    ok('C7 收完回到桌面根', (await ev(`window.__xzCanBack`)) === false);

    await ev(`XZ.go('glyph'); true`);
    await sleep(300);
    ok('C8 进内页报 true', (await ev(`window.__xzCanBack`)) === true, 'hash=' + await ev(`location.hash`));
    await ev(`window.__xzBack() === true`);
    let backHome = false;
    for (let i = 0; i < 30; i++) {
      if (await ev(`location.hash.indexOf('#/home') >= 0`)) { backHome = true; break; }
      await sleep(50);
    }
    ok('C9 返回退回聊天页', backHome, 'hash=' + await ev(`location.hash`));
    await sleep(220);
    ok('C10 回桌面后报 false', (await ev(`window.__xzCanBack`)) === false);

    console.log('\nD. 根上提示与异常');
    await ev(`(function(){ window.__toasts=[]; var old=XZ.toast;
      XZ.toast=function(s){window.__toasts.push(String(s)); return old.call(XZ,s);}; return true; })()`);
    ok('D1 根上交给网页说「再按一次」', await ev(`window.__xzBackHome() === true && window.__toasts.some(function(s){return /再按一次回手机桌面/.test(s);})`), JSON.stringify(await ev(`window.__toasts`)));
    ok('D2 全程无控制台异常', errors.length === 0, JSON.stringify(errors.slice(0, 4)));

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
