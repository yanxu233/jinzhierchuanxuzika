/* ===========================================================
   _smoke_apk_shortcuts_share.cjs — 快捷方式 + 系统分享存卡（2026-11-28）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_apk_shortcuts_share.cjs（自起 8808）

   A. 静态：shortcuts.xml 四枚、Manifest 的 SEND/PROCESS_TEXT 过滤器、
      MainActivity 解析 xuzika://shortcut 与分享载荷、网页 XZ.shareIn。
   B. 真浏览器：分享文字落一张字卡并跳到字卡库；分享图片落 IDB、
      组里是 idb: 卡；空载荷不吃。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8808;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-share-' + Date.now());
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
const shortcutsXml = read('android-app/android/app/src/main/res/xml/shortcuts.xml');
const stringsXml = read('android-app/android/app/src/main/res/values/strings.xml');
const manifestXml = read('android-app/android/app/src/main/AndroidManifest.xml');
const mainJava = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');
const appJs = read('js/app.js');

/* 1x1 红点 PNG 的 dataURL（真字节，量 IDB 与 idb: 卡落不落）。 */
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态：快捷方式与分享入口');
  ok('A1 静态两枚兜底', (shortcutsXml.match(/<shortcut\b/g) || []).length === 2);
  ok('A2 静态参数走 data URI', /xuzika:\/\/shortcut\?compose=1/.test(shortcutsXml) &&
    /xuzika:\/\/shortcut\?route=letter/.test(shortcutsXml));
  ok('A3 两条文案在 strings', /sc_reply|sc_letter/.test(stringsXml) &&
    /回一句/.test(stringsXml) && /信箱/.test(stringsXml) && !/sc_glyph|sc_divine/.test(stringsXml));
  /* 2026-12-04：app.js 是发布包找回的压缩版（`XZ`→`t`、引号统一双）——认属性与字符串。 */
  ok('A3b 动态四枚全按人点名（收编重复）', /slice\(0, 4\)/.test(appJs) &&
    /["']回给 ["'] \+/.test(appJs) && /setShortcuts/.test(mainJava));
  ok('A4 Manifest 挂 shortcuts 元数据', /android:name="android\.app\.shortcuts"\s+android:resource="@xml\/shortcuts"/.test(manifestXml));
  ok('A5 SEND 文字与图片过滤器', (manifestXml.match(/android.intent.action.SEND/g) || []).length >= 2 &&
    /<data android:mimeType="text\/plain"/.test(manifestXml) && /<data android:mimeType="image\/\*"/.test(manifestXml));
  ok('A6 PROCESS_TEXT 过滤器', /android.intent.action.PROCESS_TEXT/.test(manifestXml) &&
    /EXTRA_PROCESS_TEXT/.test(mainJava));
  ok('A7 MainActivity 解析 data URI 快捷方式', /"xuzika"\.equals\(data\.getScheme\(\)\)/.test(mainJava) &&
    /getQueryParameter\("route"\)/.test(mainJava) && /getQueryParameter\("compose"\)/.test(mainJava));
  ok('A8 分享载荷读全（文本/图流/选中文本）', /EXTRA_TEXT/.test(mainJava) && /EXTRA_STREAM/.test(mainJava) && /EXTRA_PROCESS_TEXT/.test(mainJava));
  ok('A9 图片读成 dataURL 且限大小', /readImageDataUrl/.test(mainJava) && /6 \* 1024 \* 1024/.test(mainJava));
  ok('A10 回话复用同一条 dispatchJs 重试', /private void dispatchJs\(final String js, final long until\)/.test(mainJava));
  ok('A11 网页 shareIn 唯一入口', /\.shareIn = function/.test(appJs));
  ok('A12 落卡走 addCards、跳字卡库', /\.addCards\(/.test(appJs) && /\.go\(["']cards["']\)/.test(appJs));

  console.log('\nA2. 锁屏隐私档');
  const notifierJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzNotifier.java');
  const nativeJs = read('js/native.js');
  const notifyJs = read('js/notify.js');
  ok('A13 三档 visibility + 只显名字那份 publicVersion', /VISIBILITY_SECRET/.test(notifierJava) &&
    /VISIBILITY_PRIVATE/.test(notifierJava) && /setPublicVersion/.test(notifierJava) &&
    /private static int visibility\(String lock\)/.test(notifierJava));
  ok('A14 网页三处接线（面板/载荷/桥）', /stNotifyLock/.test(appJs) &&
    /lock: S\(\)\.notifyLock/.test(notifyJs) && /o\.lock === 'name'/.test(nativeJs));
  ok('A15 摘要卡也吃隐私档', /setVisibility\(visibility\(o\.optString\("lock", "full"\)\)\)/.test(notifierJava));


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
    const evalJs = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) {
      ready = await evalJs("!!(window.XZ&&XZ.data&&XZ.shareIn)");
      if (!ready) await sleep(250);
    }
    ok('B0 站点就绪', ready === true);

    console.log('\nB. 分享存卡（真浏览器）');
    const before = await evalJs("XZ.groups().reduce(function(n,g){return n+(g.cards||[]).length;},0)");
    await evalJs("XZ.shareIn({text:'分享进来的一句'})");
    await sleep(500);
    const r1 = await evalJs(`(function(){
      var hit=null;
      XZ.groups().forEach(function(g){(g.cards||[]).forEach(function(c){if(c==='分享进来的一句')hit={g:g.name,scope:g.scope};});});
      return { hit: hit, hash: location.hash };
    })()`);
    const after = await evalJs("XZ.groups().reduce(function(n,g){return n+(g.cards||[]).length;},0)");
    ok('B1 文字落成一张卡且进了字卡库页', r1 && r1.hit && r1.hash === '#/cards' && after === before + 1, JSON.stringify(r1));

    await evalJs("location.hash='#/home'");
    await sleep(450);
    await evalJs("window.__shareRet = XZ.shareIn({ image: " + JSON.stringify(PNG) + " }) === true");
    await sleep(700);
    const r2 = await evalJs("window.__shareRet === true");
    const cardRef = await evalJs(`(function(){
      var found=null;
      XZ.groups().forEach(function(g){(g.cards||[]).forEach(function(c){
        if(typeof c==='string'&&c.indexOf(XZ.IDB_PREFIX)===0)found=c;});});
      window.__shareCard=found; return found; })()`);
    const idbOk = await evalJs(`XZ.idbGet(String(window.__shareCard).slice(XZ.IDB_PREFIX.length))
      .then(function(v){return typeof v==='string'&&v.indexOf('data:image/png')===0;},
            function(){return false;})`);
    ok('B2 图片存进 IDB、卡里是 idb: 钥匙', r2 === true && !!cardRef && idbOk === true,
      JSON.stringify({ ret: r2, card: cardRef }));

    const r4 = await evalJs("XZ.shareIn({}) === false");
    ok('B3 空载荷不吃', r4 === true);

    console.log('\nC. 收尾');
    ok('C1 全程无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL runner: ' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
