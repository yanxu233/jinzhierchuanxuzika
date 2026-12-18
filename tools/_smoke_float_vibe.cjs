/* ===========================================================
   _smoke_float_vibe.cjs — 悬浮小窗「新消息轻震」开关（2026-12-01）
   跑法：NODE_PATH=<仓库根> node tools/_smoke_float_vibe.cjs（自起 8859）

   用户原话：「悬浮框没有关闭震动的模式」。
   小窗浮着、系统通知又不弹的时候，TA 说一句会震 18ms（原生 cueVibrate）。
   以前想收住这一下只能把整站调成静音——那连系统通知与铃声一起掐了。
   现在悬浮小窗 → 聊天小窗 多一行「新消息轻震」，只管小窗那一下：
     ① 记本机（xuzika-chatfloat-vibe），缺键＝开，老档行为一字不变；
     ② 判据收在 floatCueWanted 一处，与「静音模式」并排放在最前面；
     ③ 静音模式照旧一起收（「别出动静」同一把闸）。

   A. 静态：键与读写口／判据位置／面板那一行／只翻本机不写存档／原生仍只看载荷 cue。
   B. mock 桥：出厂给 cue=1、关掉给 0、再开回 1、静音模式压过开关、面板勾选与落盘。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8859;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-float-vibe-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const appJs = read('js/app.js');
const floatJava = read('android-app/android/app/src/main/java/com/xuzika/app/XzChatFloat.java');

const MOCK = `(function(){
  window.Capacitor={isNativePlatform:function(){return true;}};
  window.capacitorLocalNotifications={LocalNotifications:{
    checkPermissions:function(){return Promise.resolve({display:'granted'});},
    requestPermissions:function(){return Promise.resolve({display:'granted'});},
    schedule:function(){return Promise.resolve({});},
    addListener:function(){}
  }};
  window.__float=null;
  window.XZAndroid={
    getSafeTop:function(){return 20;},
    isStatusBarShown:function(){return false;},
    setStatusBarShown:function(){},
    setStatusBarColor:function(){},
    canDrawOverlays:function(){return true;},
    openOverlaySettings:function(){},
    chatFloat:function(s){window.__float=s;},
    chatFloatHide:function(){window.__float=null;},
    chatFloatResetSize:function(){},
    chatFloatResetPos:function(){},
    notify:function(){}
  };
})();`;

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  console.log('\nA. 静态');
  /* 2026-12-04：app.js 在磁盘事故里一度是压缩版，现已恢复可读源码。
     下面一律用「两套写法都收」的判据（单/双引号、`XZ.` 或短别名、`= function (` 或 `= function(`）。 */
  ok('A1 偏好键与读写口：缺键＝开，只有写了 \'0\' 才算关',
    /["']xuzika-chatfloat-vibe["']/.test(appJs) &&
    /\.apkFloatVibe = function\s*\(\)/.test(appJs) &&
    /getItem\([\w$]+\) !== ["']0["']/.test(appJs) &&
    /setItem\([\w$]+, ["']0["']\)/.test(appJs) &&
    /removeItem\([\w$]+\)/.test(appJs));
  ok('A2 判据只有一处：轻震判据开头两把闸（静音 / 这一键）',
    /[\w$]+\.muted === true \|\| [\w$.]*apkFloatVibe && ![\w$.]*apkFloatVibe\(\)/.test(appJs) ||
    (/\.muted === true\) return false/.test(appJs) && /apkFloatVibe && ![\w$.]*apkFloatVibe\(\)\) return false/.test(appJs)));
  {
    const cueAt = appJs.indexOf('apkFloatVibe && !');
    const cueSeg = cueAt > 0 ? appJs.slice(Math.max(0, cueAt - 400), cueAt + 900) : '';
    const iMuted = cueSeg.indexOf('muted === true');
    const iVibe = cueSeg.indexOf('apkFloatVibe && !');
    const iNotify = cueSeg.indexOf('notifyMode');
    ok('A3 两把闸排在「会不会弹系统通知」那几段之前', iMuted >= 0 && iVibe > iMuted && iNotify > iVibe,
      JSON.stringify({ iMuted, iVibe, iNotify }));
  }
  ok('A4 面板多一行「新消息轻震」，勾选跟着本机偏好',
    /id="cfVibe"' \+ \([\w$.]*apkFloatVibe\(\) \? ["'] checked["'] : ["']{2}\)/.test(appJs) &&
    /querySelector\(["']#cfVibe["']\)/.test(appJs) &&
    /addEventListener\(["']change["'],[\s\S]{0,120}apkFloatSetVibe\(/.test(appJs));
  {
    const m = appJs.match(/apkFloatSetVibe = function\s*\([\w$]*\) \{([\s\S]{0,300}?)\n  \}[;,]/);
    const setter = m ? m[1] : '';
    ok('A5 翻这一键只碰 localStorage：不写存档、不动声音与通知档',
      setter.length > 0 && !/save\(/.test(setter) && !/data\.settings/.test(setter) &&
      !/notifyMode|muted/.test(setter), JSON.stringify(setter.slice(0, 80)));
  }
  ok('A6 原生仍只认载荷 cue（不给原生添第二套开关）',
    /if \(o\.optBoolean\("cue", false\)\) cueVibrate\(\);/.test(floatJava) &&
    !/vibeOn|vibrateOff/.test(floatJava));

  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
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
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.error) return { __err: String(r.error.message || JSON.stringify(r.error)) };
      if (r.result && r.result.exceptionDetails) return { __err: String(r.result.exceptionDetails.text) };
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK });
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      ready = await ev("!!(window.XZ&&XZ.data&&XZ.apk&&XZ.apk.on()&&XZ.apkFloatSync&&XZ.apkFloatVibe)");
      if (!ready) await sleep(250);
    }
    ok('B0 桥 mock 就位', ready === true, JSON.stringify(ready));

    console.log('\nB. 轻震开关（mock 桥）');
    const base = await ev(`(function(){
      localStorage.setItem('xuzika-chatfloat','1');
      localStorage.removeItem('xuzika-chatfloat-vibe');
      document.dispatchEvent(new CustomEvent('xz:apk-perm'));
      XZ.data.settings.muted = false;
      XZ.data.settings.notifyMode = 'all';
      XZ.data.settings.bgNotify = false;
      window.__cid = XZ.contactId();
      XZ.data.activeChat = window.__cid;
      Object.defineProperty(document,'hidden',{configurable:true,get:function(){return true;}});
      return { cid: window.__cid, vibe: XZ.apkFloatVibe(), key: localStorage.getItem('xuzika-chatfloat-vibe') };
    })()`);
    ok('B1 出厂（没碰过这一键）＝震：读数 true、本机没写键',
      base && base.vibe === true && base.key === null, JSON.stringify(base));

    const cueOf = (tag) => `(function(){
      window.__float = null;
      XZ.push('ta','${tag}',null,window.__cid);
      var o = window.__float ? JSON.parse(window.__float) : null;
      return o ? o.cue : null;
    })()`;

    const def = await ev(cueOf('出厂一句'));
    ok('B2 出厂时 TA 说话 → 给原生 cue=1（照旧震一下）', def === 1, JSON.stringify(def));

    const off = await ev(`(function(){
      XZ.apkFloatSetVibe(false);
      window.__float = null;
      XZ.push('ta','关掉后一句',null,window.__cid);
      var o = window.__float ? JSON.parse(window.__float) : null;
      return { cue: o ? o.cue : null, vibe: XZ.apkFloatVibe(), key: localStorage.getItem('xuzika-chatfloat-vibe') };
    })()`);
    ok('B3 关掉「新消息轻震」→ cue=0，本机记 \'0\'',
      off && off.cue === 0 && off.vibe === false && off.key === '0', JSON.stringify(off));

    const back = await ev(`(function(){
      XZ.apkFloatSetVibe(true);
      window.__float = null;
      XZ.push('ta','又开回来一句',null,window.__cid);
      var o = window.__float ? JSON.parse(window.__float) : null;
      return { cue: o ? o.cue : null, vibe: XZ.apkFloatVibe(), key: localStorage.getItem('xuzika-chatfloat-vibe') };
    })()`);
    ok('B4 再打开 → cue 回到 1，本机键摘掉（缺键＝开）',
      back && back.cue === 1 && back.vibe === true && back.key === null, JSON.stringify(back));

    const muted = await ev(`(function(){
      XZ.data.settings.muted = true;
      window.__float = null;
      XZ.push('ta','静音模式一句',null,window.__cid);
      var o = window.__float ? JSON.parse(window.__float) : null;
      XZ.data.settings.muted = false;
      return { cue: o ? o.cue : null, vibe: XZ.apkFloatVibe() };
    })()`);
    ok('B5 静音模式压过这一键：开关开着也不震（同一把闸）',
      muted && muted.cue === 0 && muted.vibe === true, JSON.stringify(muted));

    const panel = await ev(`(function(){
      XZ.openFloatPanel('chat');
      var bd = document.querySelector('.sheet-bd') || document.body;
      var el = bd.querySelector('#cfVibe');
      if (!el) return { found: false };
      var row = el.closest('.row');
      var lab = row ? row.querySelector('.k') : null;
      var before = el.checked;
      el.checked = false;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var afterOff = { vibe: XZ.apkFloatVibe(), key: localStorage.getItem('xuzika-chatfloat-vibe') };
      el.checked = true;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      var afterOn = { vibe: XZ.apkFloatVibe(), key: localStorage.getItem('xuzika-chatfloat-vibe') };
      var shut = document.querySelector('.sheet .sheet-back');
      if (shut) shut.click();
      return {
        found: true, before: before,
        label: lab ? lab.firstChild && lab.firstChild.textContent : '',
        hint: lab && lab.querySelector('small') ? lab.querySelector('small').textContent : '',
        afterOff: afterOff, afterOn: afterOn
      };
    })()`);
    ok('B6 面板里那一行在、出厂勾上、标题是「新消息轻震」',
      panel && panel.found === true && panel.before === true && panel.label === '新消息轻震',
      JSON.stringify(panel));
    ok('B7 点一下取消勾选 → 本机落 \'0\'；再点回来 → 键摘掉',
      panel && panel.afterOff && panel.afterOff.vibe === false && panel.afterOff.key === '0' &&
      panel.afterOn && panel.afterOn.vibe === true && panel.afterOn.key === null,
      JSON.stringify(panel && { off: panel.afterOff, on: panel.afterOn }));
    ok('B8 副标说清楚「只有 APK 会震」', panel && /APK/.test(panel.hint || ''), JSON.stringify(panel && panel.hint));

    const clean = await ev(`(function(){
      /* 收尾：把这一键还原成出厂，免得后面跑别的量具接着这个状态 */
      localStorage.removeItem('xuzika-chatfloat-vibe');
      localStorage.removeItem('xuzika-chatfloat');
      return XZ.apkFloatVibe();
    })()`);
    ok('B9 收尾还原', clean === true, JSON.stringify(clean));

    ok('E1 全程零异常', errors.length === 0, JSON.stringify(errors.slice(0, 3)));
  } catch (e) {
    fail++; console.log('  FAIL E0 量具本身抛错：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
