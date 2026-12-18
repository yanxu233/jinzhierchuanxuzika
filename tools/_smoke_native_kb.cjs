/* ===========================================================
   _smoke_native_kb.cjs — 原生那一记键盘高要真的把壳收短（2026-12-02 Nova13 APK）
   跑法：node tools/_smoke_native_kb.cjs（自起 8852 server）

   用户（Nova13 · APK）：「打字时输入法键盘会把底部输入栏挡住」。
   APK 壳的原生探针（MainActivity.coveredByKeyboardPx）会把「键盘还盖着 WebView
   的那一截」推给 XZ.viewport.nativeKb(css)；网页侧以前又按 screen.height 减了
   一遍「布局已经矮掉的高度」——那一截正是内容层 padding 造成的，减第二遍就把
   该补的像素抹成 0，壳不收，底栏留在键盘后。

   2026-12-02 补第二例（荣耀 500 Pro · 写信页）：原生也可能**报大**——
   IME 窗口上方一段透明区被算进 inset，键盘实际 372 报到 582，`.app` 比键盘
   上沿还矮一截，稿纸下面空一条灰的、点它还会把输入法收掉。所以：
     · 原生侧：键盘上缘优先取「窗口可见区下缘」，visible frame 不认键盘时才
       退回「窗口底 − 键盘高」；
     · 网页侧：vv 真缩过时，原生数最多补到「布局视口 − 可视区下缘」。

   这里钉三件事：
     A. 源码：viewport.js 的可见区上限、MainActivity 的可见区下缘那条；
     B. 运行期：没有 visualViewport 变化、只推原生读数时，--xzk-kb / data-kb /
        壳高 / 底栏位置 四样都要跟着动；推 0 收回；
     C. 原生报大：假 vv 缩到 460 / 带 offsetTop 60 时，原生 500 分别只补 251 /
        191，壳底正好落在可视区下缘（不许再空一条）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8852;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-nkb-' + Date.now());

const VW = 320, VH = 711;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\n[A] 源码口径');
  const vp = fs.readFileSync(path.join(ROOT, 'js/viewport.js'), 'utf8');
  const ma = fs.readFileSync(path.join(ROOT, 'android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java'), 'utf8');
  ok('viewport.js 原生数原样取（vv 没缩时）', /var nativeApply = nkb;/.test(vp) && /px = Math\.max\(px, nativeApply\)/.test(vp));
  ok('viewport.js 对原生数夹一道可见区上限', /visBottom < layoutH - 90/.test(vp) &&
    /Math\.min\(nativeApply, Math\.max\(0, Math\.round\(layoutH - visBottom\)\)\)/.test(vp));
  ok('不再出现「nkb − taken」那一步', !/nkb - taken/.test(vp) && !/var taken =/.test(vp));
  ok('原生按几何算「还盖着多少」', /private int coveredByKeyboardPx\(\)/.test(ma));
  ok('键盘上缘优先取可见区下缘（荣耀 500 Pro inset 报大）', /keyboardFromVisibleFrame\(\) > 0/.test(ma) &&
    /decor\.getWindowVisibleDisplayFrame\(vis\);\s*\n\s*kbTop = vis\.bottom;/.test(ma));
  /* 原生可能在两条路上报：publishKeyboard 的几何补算（geo）与诊断口。
     两处都得用 coveredByKeyboardPx，别只剩注释。 */
  ok('推送与诊断都并上几何那一路', (ma.match(/coveredByKeyboardPx\(\)/g) || []).length >= 3);
  ok('可见区那条按「窗口底 − 可见区底」算', /int gap = \(loc\[1\] \+ decor\.getHeight\(\)\) - r\.bottom;/.test(ma));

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
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params?.exceptionDetails?.text || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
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
      if (r.result?.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception?.description || '') + ' :: ' + expression.slice(0, 90));
      }
      return r.result?.result?.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: true, screenWidth: VW, screenHeight: VH });

    await send('Page.navigate', { url: BASE + '?_nkb=' + Date.now() });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.viewport && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    /* 公告卡挡着底栏：点掉它（webdriver 已经过门）。 */
    await ev(`(function(){var b=document.querySelector('.hello-ok');if(b){b.click();return true;}return false;})()`);
    await sleep(300);

    const GEO = `(function(){
      var app=document.querySelector('.app'), comp=document.querySelector('.cx .composer');
      var r=function(e){if(!e)return null;var b=e.getBoundingClientRect();return [Math.round(b.top),Math.round(b.bottom)];};
      return {
        kb: XZ.viewport.keyboard(),
        attr: document.documentElement.getAttribute('data-kb'),
        varv: (getComputedStyle(document.documentElement).getPropertyValue('--xzk-kb')||'').trim(),
        app: r(app), comp: r(comp), inner: innerHeight,
        vv: Math.round(visualViewport.height + (visualViewport.offsetTop||0))
      };
    })()`;

    /* ---------- B. 只推原生读数：壳要跟着收 ---------- */
    console.log('\n[B] 只推原生键盘高（vv 不动，模拟 ROM 不报键盘）');
    await ev(`document.querySelector('#cxInput').focus()`);
    await sleep(120);
    const b0 = await ev(GEO);
    ok('开局没有补偿', b0.kb === 0 && b0.attr === null, JSON.stringify(b0));

    await ev(`XZ.viewport.nativeKb(120)`);
    await sleep(260);
    const b1 = await ev(GEO);
    ok('推 120 → --xzk-kb 记 120', b1.kb === 120 && b1.varv === '120px' && b1.attr === '120', JSON.stringify(b1));
    ok('壳跟着矮 120', Math.abs((b1.app[1] - b1.app[0]) - (VH - 120)) <= 2, String(b1.app[1] - b1.app[0]));
    ok('底栏落在可视区之上', b1.comp && b1.comp[1] <= b1.inner - 120 + 2, JSON.stringify(b1.comp));

    /* 换一个读数：要跟着涨，不是只在第一次生效 */
    await ev(`XZ.viewport.nativeKb(210)`);
    await sleep(260);
    const b2 = await ev(GEO);
    ok('改 210 → 壳再收一截', b2.kb === 210 && Math.abs((b2.app[1] - b2.app[0]) - (VH - 210)) <= 2, JSON.stringify(b2));

    /* ---------- C. 收起：变量摘掉、壳回满 ---------- */
    console.log('\n[C] 原生报 0（键盘收起）');
    await ev(`XZ.viewport.nativeKb(0)`);
    await sleep(260);
    const c0 = await ev(GEO);
    /* 收掉之后计算值是默认档 0px（themes.css 里就写着 --xzk-kb:0px），
       所以只认「不是 210 那一档」，别写成必须为空串。 */
    ok('变量摘掉、data-kb 摘掉', c0.kb === 0 && c0.attr === null && (c0.varv === '' || c0.varv === '0px'), JSON.stringify(c0));
    ok('壳回满高', Math.abs((c0.app[1] - c0.app[0]) - VH) <= 2, String(c0.app[1] - c0.app[0]));

    /* ---------- D. 原生报大：不许多收过可视区（2026-12-02 荣耀 500 Pro） ----------
       真机：键盘实际 372，原生把 IME 窗口上方的透明区算进来报到 582，
       .app 比键盘上沿还矮一截＝稿纸下面空一条灰的，点它还会把输入法收掉。
       这里换一枚假 visualViewport（高度可改、不派事件），只盯「原生数被夹」。 */
    console.log('\n[D] 原生报大：夹到可视区下缘');
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(function(){var f={height:${VH},width:${VW},offsetTop:0,offsetLeft:0,scale:1,pageTop:0,pageLeft:0,
        addEventListener:function(){},removeEventListener:function(){},dispatchEvent:function(){return true}};
        try{Object.defineProperty(window,'visualViewport',{get:function(){return f},configurable:true});}catch(e){window.visualViewport=f}
        window.__fv=f;})();`
    });
    await send('Page.navigate', { url: BASE + '?_nkb_fv=' + Date.now() });
    for (let i = 0; i < 90; i++) {
      if (await ev(`!!window.XZ && !!XZ.viewport && !!document.querySelector('#cxInput') && !!window.__fv`)) break;
      await sleep(150);
    }
    await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return 1;})()`);
    await sleep(250);
    await ev(`document.querySelector('#cxInput').focus()`);
    await sleep(120);
    /* vv 缩到 460：可视区只剩 460，原生报 500 也只能补到 251（711-460）。 */
    await ev(`(function(){window.__fv.height=460;window.__fv.offsetTop=0;XZ.viewport.nativeKb(500);return 1})()`);
    await sleep(340);
    const d1 = await ev(GEO);
    ok('D1 vv 缩到 460、原生报 500 → 只补 251', d1.kb === 251 && d1.attr === '251', JSON.stringify(d1));
    ok('D2 壳正好到可视区下缘（460）', Math.abs((d1.app[1] - d1.app[0]) - 460) <= 2, String(d1.app[1] - d1.app[0]));
    /* vv 被页面平移（offsetTop=60）：可视区下缘＝520，原生 499 夹到 191。 */
    await ev(`(function(){window.__fv.height=460;window.__fv.offsetTop=60;XZ.viewport.nativeKb(499);return 1})()`);
    await sleep(340);
    const d2 = await ev(GEO);
    ok('D3 vv 有 offsetTop 时按「高＋offset」算可视下缘', d2.kb === 191 && d2.attr === '191', JSON.stringify(d2));
    ok('D4 壳底落在可视区下缘（520）', Math.abs((d2.app[1] - d2.app[0]) - 520) <= 2, String(d2.app[1] - d2.app[0]));
    /* 还原：vv 不缩时原生数照旧原样取（荣耀 X50／Nova13 那批 ROM 的路径）。 */
    await ev(`(function(){window.__fv.height=${VH};window.__fv.offsetTop=0;XZ.viewport.nativeKb(0);return 1})()`);
    await sleep(120);
    await ev(`XZ.viewport.nativeKb(210)`);
    await sleep(340);
    const d3 = await ev(GEO);
    ok('D5 vv 没缩时原生 210 原样生效', d3.kb === 210 && d3.attr === '210', JSON.stringify(d3));
    await ev(`XZ.viewport.nativeKb(0)`);
    await sleep(120);

    const errs = errors.filter(e => !/favicon|Failed to load resource/i.test(e));
    ok('零异常', errs.length === 0, errs.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('smoke failed: ' + (e && e.message || e)); process.exit(2); });
