/* ===========================================================
   _smoke_apk_safearea.cjs — APK 顶部安全区 ＋ 系统状态栏开关
   跑法：node tools/_smoke_apk_safearea.cjs（自起 8802 server）

   背景：Android WebView 里 env(safe-area-inset-top) 恒为 0，
   全屏沉浸时顶栏从物理顶边 20px 起跑，被挖孔/刘海压住。
   原生把真实高度经 window.XZAndroid 交给网页，写进 --xzk-safe-top；
   主页圆钮/头像、内页页眉/返回键、抽屉列表全吃这一个变量。

   量这些（带浏览器反向对照）：
     A. 无 XZAndroid：变量不挂、顶栏 20、面板无状态栏开关
     B. 有桥 + 全屏：真实高度进变量，圆钮/头像/页眉/抽屉一起下移
     C. 手动 --cx-top-shift 与真实安全区叠加
     D. 显示系统状态栏：变量归零、顶栏回 20、状态栏颜色跟主题
     E. 面板开关只在 APK 出现，真 dispatch change 能切换
     F. 全程无控制台异常
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8802;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-apk-safe-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const SAFE = 32;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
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

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let id = 0;
    const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    /* CDP 回包是 {result:{result:{type,value}}}；exceptionDetails 要抛，别静默吞。 */
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + r.error);
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 140));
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
      await send('Page.navigate', { url: BASE + '?_m=' + token + '#/' + (hash || 'home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) {
          await ev(`(function(){var b=document.querySelector('#boot'); if(b) b.remove(); return true;})()`);
          await sleep(350);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };
    /* .cx-fab:hover 有 translateY(-1px)，鼠标停在钮上量 top 会差 1px。 */
    const park = async () => { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 6, y: 600 }); };
    const top = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});
      if(!e) return null; return Math.round(e.getBoundingClientRect().top*100)/100;})()`);
    const padTop = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});
      if(!e) return null; return parseFloat(getComputedStyle(e).paddingTop);})()`);
    const inlineSafe = () => ev(`document.documentElement.style.getPropertyValue('--xzk-safe-top') || ''`);

    await nav('home');
    await park();

    console.log('\nA. 浏览器环境（无 XZAndroid）');
    ok('A1 桥未挂', await ev(`!(window.XZAndroid && typeof window.XZAndroid.getSafeTop==='function')`));
    ok('A2 变量没被 inline 覆盖', (await inlineSafe()) === '');
    ok('A3 出厂圆钮 top=20', (await top('.cx-fab[data-act="menu"]')) === 20, 'got ' + await top('.cx-fab[data-act="menu"]'));
    ok('A4 出厂 hero padding=14', (await padTop('.cx-hero')) === 14, 'got ' + await padTop('.cx-hero'));
    await ev(`XZ.openScreenFit()`);
    await sleep(200);
    ok('A5 面板无 APK 开关（反向对照）', await ev(`!document.querySelector('#sfStatusBar')`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    console.log('\nB. APK 全屏：真实安全区进变量，全站顶栏一起下移');
    await ev(`(function(){
      window.__apkShown=false; window.__apkCalls=[];
      window.XZAndroid={
        getSafeTop:function(){return ${SAFE};},
        isStatusBarShown:function(){return !!window.__apkShown;},
        setStatusBarShown:function(v){window.__apkShown=!!v; window.__apkCalls.push('shown:'+v);},
        setStatusBarColor:function(c){window.__apkCalls.push('color:'+c);}
      };
      XZ.apk.paint(); return true;
    })()`);
    await park(); await sleep(150);
    ok('B1 桥识别', await ev(`XZ.apk.on()`));
    ok('B2 变量=32px', (await inlineSafe()) === SAFE + 'px', 'got ' + await inlineSafe());
    const fabTop = await top('.cx-fab[data-act="menu"]');
    ok('B3 主页圆钮 20+32=52', fabTop === 20 + SAFE, 'got ' + fabTop);
    const callTop = await top('.cx-fab[data-act="call"]');
    ok('B4 通话钮同高', callTop === fabTop, 'got ' + callTop);
    const avaTop = await top('.cx-hero-mid .cx-ava');
    ok('B5 头像跟着走（不脱队）', avaTop === fabTop, 'got ava=' + avaTop + ' fab=' + fabTop);
    const heroPad = await padTop('.cx-hero');
    ok('B6 hero padding 14+32=46', heroPad === 14 + SAFE, 'got ' + heroPad);

    /* 内页：整页 sheet 的页眉与返回键 */
    await ev(`XZ.openScreenFit()`);
    await sleep(250);
    const hdPad = await padTop('.ov-full .sheet-hd');
    ok('B7 内页页眉 14+32=46', hdPad === 14 + SAFE, 'got ' + hdPad);
    const backTop = await top('.ov-full .sheet-back');
    /* 这一枚落点带 0.25px 的 CSS 换算舍入，量具按 ±1px 认，别拿小数判假红。 */
    ok('B8 内页返回键 11+32≈43', Math.abs(backTop - (11 + SAFE)) <= 1, 'got ' + backTop);

    /* 面板开关：APK 下应出现，且初始 unchecked */
    ok('B9 面板出现 APK 开关', await ev(`!!document.querySelector('#sfStatusBar')`));
    ok('B10 初始 unchecked（全屏）', await ev(`!document.querySelector('#sfStatusBar').checked`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* 抽屉列表（另一处 env 用法） */
    await ev(`(function(){var f=document.querySelector('.cx-fab[data-act="menu"]'); if(f) f.click(); return true;})()`);
    await sleep(300);
    const dlPad = await padTop('.drawer-list');
    ok('B11 抽屉列表吃安全区', dlPad >= 6 + SAFE, 'got ' + dlPad);
    await ev(`(function(){XZ.closeDrawer&&XZ.closeDrawer(); var s=document.querySelector('.scrim'); if(s) s.click(); return true;})()`);
    await sleep(250);

    console.log('\nC. 手动顶栏偏移与真实安全区叠加');
    await ev(`XZ.cxTopShiftSet(10)`);
    await park(); await sleep(150);
    const fabTop10 = await top('.cx-fab[data-act="menu"]');
    ok('C1 20+32+10=62', fabTop10 === 20 + SAFE + 10, 'got ' + fabTop10);
    await ev(`XZ.cxTopShiftSet(0)`);
    await park(); await sleep(150);
    ok('C2 回落 52', (await top('.cx-fab[data-act="menu"]')) === 20 + SAFE);

    console.log('\nD. 显示系统状态栏：安全区归零，顶栏回出厂');
    await ev(`(function(){
      var e=document.querySelector('#sfStatusBar'); return true;
    })()`);
    await ev(`XZ.openScreenFit()`);
    await sleep(220);
    await ev(`(function(){var e=document.querySelector('#sfStatusBar');
      e.checked=true; e.dispatchEvent(new Event('change',{bubbles:true})); return e.checked;})()`);
    await park(); await sleep(200);
    ok('D1 原生收到 shown:true', await ev(`window.__apkCalls.indexOf('shown:true')>=0`));
    ok('D2 data-apk-sb=1', (await ev(`document.documentElement.getAttribute('data-apk-sb')`)) === '1');
    ok('D3 变量归零', (await inlineSafe()) === '0px', 'got ' + await inlineSafe());
    const fabShown = await top('.cx-fab[data-act="menu"]');
    ok('D4 圆钮回 20（WebView 从状态栏下方排）', fabShown === 20, 'got ' + fabShown);
    ok('D5 状态栏颜色跟主题', await ev(`window.__apkCalls.some(function(s){return /^color:#[0-9a-f]{6}$/.test(s);})`));
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    console.log('\nE. 反向：关掉状态栏恢复全屏安全区');
    await ev(`(function(){ window.XZAndroid.setStatusBarShown(false); XZ.apk.paint(); return true; })()`);
    await park(); await sleep(180);
    ok('E1 变量恢复 32px', (await inlineSafe()) === SAFE + 'px', 'got ' + await inlineSafe());
    ok('E2 圆钮回 52', (await top('.cx-fab[data-act="menu"]')) === 20 + SAFE);

    console.log('\nF. 异常');
    ok('F1 无控制台异常', errors.length === 0, errors.join(' | '));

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
