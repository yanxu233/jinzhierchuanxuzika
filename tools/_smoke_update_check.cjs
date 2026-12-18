/* 网页版「发现新版本」提醒（2026-12-01）
   ① 源码口径：version.json 跟产品号同源、构建时重出、sw 里回源不缓存；
   ② 同版本不弹；
   ③ 线上更新 → 弹窗（标题/两版号/三枚动作/层级）；
   ④ 「稍后」记住这一版，同版不再弹；换下一版照旧弹；
   ⑤ 「先导出一份备份」开导出面板，面板关掉后提醒回来；
   ⑥ 「立即刷新」真的换地址（带 ?v= 时间戳）；
   ⑦ 面板开着时 show() 不抢层，关掉后才弹；
   ⑧ 零异常。
   自起 HTTP 服务，/version.json 由本脚本按场景改写。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8832, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-updcheck-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LOCAL = (fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8').match(/\bXZ\.VERSION\s*=\s*(['"])(.*?)\1/) || [])[2];
/* 量具跟着当前版本走：并行会话随时会抬号，别把 0.3.32x 写死 */
function bump(v, n) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || ''));
  return m ? m[1] + '.' + m[2] + '.' + (+m[3] + n) : v;
}
/* V4 给 [8] 用：2026-12-03 起「稍后」记的是**眼前这张写的号**（painted），
   不像以前记 remoteVer——同一号点过稍后就不再弹，[8] 要一张没点过的号。 */
const V1 = bump(LOCAL, 1), V2 = bump(LOCAL, 2), V3 = bump(LOCAL, 3), V4 = bump(LOCAL, 4);

let REMOTE = { ver: LOCAL, date: '2026-12-01' };
let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

/* ---------- 源码 ---------- */
console.log('[1] 源码口径');
chk('version.json 与 XZ.VERSION 同号', JSON.parse(read('version.json')).ver === LOCAL, JSON.parse(read('version.json')));
chk('构建会重出 version.json', /writeVersionJson/.test(read('tools/build-dist.cjs')) && /'version\.json'/.test(read('tools/build-dist.cjs')));
const sw = read('sw.js');
chk('sw 里 version.json 回源不缓存', /\/version\\\.json\$/.test(sw) && /fetch\(req, \{ cache: 'no-store' \}\)/.test(sw));
chk('index.html 带 update-check.js', /js\/update-check\.js\?v=\d+/.test(read('index.html')));
chk('shell 清单带 update-check.js', /js\/update-check\.js/.test(read('tools/shell-manifest.json')));
const uc = read('js/update-check.js');
chk('检测脚本：拉 version.json', /REMOTE_URL\s*=\s*'version\.json'/.test(uc));
chk('检测脚本：稍后记号', /SKIP_KEY\s*=\s*'xz-upd-skip'/.test(uc));
chk('检测脚本：备份口', /XZ\.openExportData/.test(uc));
chk('检测脚本：避开面板/通话/公告', /\.hello, \.ov, \.confirm, \.call-ov/.test(uc));
chk('检测脚本：回前台重查', /visibilitychange/.test(uc));
chk('检测脚本：弹出前收键盘', /blurEditing/.test(uc) && /\.blur\(\)/.test(uc));
chk('检测脚本：按可见区收遮罩', /visualViewport/.test(uc) && /fitVisual/.test(uc));
const cssAll = read('css/muse-views.css');
chk('CSS v265 有弹窗段', /v265 · 发现新版本/.test(cssAll) && /\.xz-upd-panel\{/.test(cssAll));
chk('CSS v267：矮屏可滚动居中', /v267 · 新版本提醒/.test(cssAll) && /align-items:flex-start/.test(cssAll) && /overflow-y:auto/.test(cssAll) && /margin:auto/.test(cssAll));
chk('CSS v267：面板不超宽＋安全区', /max-width:360px/.test(cssAll) && /safe-area-inset-bottom/.test(cssAll));

/* ---------- 起服务与浏览器 ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (/\/version\.json$/.test(u.pathname)) {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(REMOTE));
    return;
  }
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.join(ROOT, p);
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });

  let ws;
  const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, timeout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (timeout || 9000)) {
        try { const v = await ev(expr); if (v) return v; } catch (e) {}
        await sleep(220);
      }
      return null;
    };
    /* 「找到更早的自动备份」这类 confirm 也占 busy()：不清掉会让「线上更新」整组假红。
       取「再想想／取消」那一枚，别点进备份面板。 */
    const clearBlockers = async () => {
      for (let i = 0; i < 24; i++) {
        const gone = await ev(`(function(){
          var c=document.querySelector('.confirm');
          if (!c) return true;
          var bs=c.querySelectorAll('button'), b=null;
          for (var j=0;j<bs.length;j++){ if(/再想想|取消|不用|稍后/.test(bs[j].textContent)){b=bs[j];break;} }
          if (!b && bs.length) b=bs[0];
          if (b) b.click();
          return !document.querySelector('.confirm');
        })()`);
        if (gone) break;
        await sleep(220);
      }
    };
    const open = async () => {
      await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
      await sleep(1100);
      await waitFor('!!(window.XZ && XZ.updateCheck && document.body && document.body.dataset.view)', 10000);
      /* 公告卡挡着 busy()：等它出来再点「确认进入」（开屏退场后才会出现） */
      await waitFor(`!!document.querySelector('.hello, .hello-ok')`, 9000);
      for (let i = 0; i < 20; i++) {
        const gone = await ev(`(function(){
          var b = document.querySelector('.hello-ok');
          if (b) b.click();
          return !document.querySelector('.hello');
        })()`);
        if (gone) break;
        await sleep(250);
      }
      await clearBlockers();
    };
    const popState = () => ev(`(function(){
      var m = document.getElementById('xzUpd');
      if (!m) return { exists: false };
      var q = function (s) { var e = m.querySelector(s); return e ? e.textContent.trim() : ''; };
      var cs = getComputedStyle(m);
      return { exists: true, hidden: m.hidden, display: cs.display, z: cs.zIndex,
        title: q('.xz-upd-tt'), when: q('.xz-upd-when'), bd: q('.xz-upd-bd'),
        later: q('[data-upd="later"]'), go: q('[data-upd="go"]'), backup: q('[data-upd="backup"]') };
    })()`);
    const visible = async () => { const p = await popState(); return !!(p && p.exists && !p.hidden && p.display !== 'none'); };
    const waitChecked = () => waitFor('XZ.updateCheck.state().last > 0', 12000);

    /* 先落到站内一次：about:blank 上碰 localStorage 会抛 SecurityError */
    await send('Page.navigate', { url: BASE + '?_boot=1' });
    await sleep(800);

    console.log('[2] 同版本：不弹');
    REMOTE = { ver: LOCAL, date: '2026-12-01' };
    await ev('localStorage.removeItem("xz-upd-skip")');
    await open();
    await waitChecked();
    await sleep(1200);
    let st = await ev('XZ.updateCheck.state()');
    chk('读到的线上号＝本地号', st && st.remote === LOCAL, st);
    chk('同版本没有弹窗', !(await visible()), await popState());

    console.log('[3] 线上更新：弹窗');
    REMOTE = { ver: V1, date: '2026-12-01' };
    await ev('localStorage.removeItem("xz-upd-skip")');
    await open();
    await waitChecked();
    const shown = await waitFor(`(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden&&getComputedStyle(m).display!=='none');})()`, 9000);
    const p1 = await popState();
    chk('弹窗出现', !!shown, p1);
    chk('标题「发现新版本」', p1.title === '发现新版本', p1.title);
    chk('写明线上与本页两版', (p1.when || '').indexOf(V1) >= 0 && (p1.when || '').indexOf(LOCAL) >= 0, p1.when);
    chk('两枚主钮＋备份口', String(p1.later || '').replace(/\s/g, '') === '稍后' && p1.go === '立即刷新' && /先导出一份备份/.test(p1.backup || ''), p1);
    chk('层级 170 且盖住全屏', p1.z === '170' && p1.display === 'flex', p1);

    console.log('[4] 稍后：记住这一版');
    await ev(`document.querySelector('#xzUpd [data-upd="later"]').click()`);
    await sleep(400);
    chk('点稍后收起', !(await visible()), await popState());
    chk('localStorage 记下 ' + V1, (await ev('localStorage.getItem("xz-upd-skip")')) === V1, await ev('localStorage.getItem("xz-upd-skip")'));
    await open();
    await waitChecked();
    await sleep(1600);
    chk('同版再开不再弹', !(await visible()), await popState());

    console.log('[5] 换下一版：照旧弹');
    REMOTE = { ver: V2, date: '2026-12-01' };
    await open();
    await waitChecked();
    chk(V2 + ' 照样弹', !!(await waitFor(`(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden);})()`, 9000)), await popState());

    console.log('[6] 先导出一份备份：面板关掉后提醒回来');
    await ev(`document.querySelector('#xzUpd [data-upd="backup"]').click()`);
    await sleep(500);
    chk('提醒先收起', !(await visible()), await popState());
    chk('导出面板真的开了', await ev('!!(window.XZ && document.querySelector(".ov") && document.getElementById("exGo"))'), await ev('({ov:!!document.querySelector(".ov"), ex:!!document.getElementById("exGo")})'));
    await ev('XZ.closeSheet()');
    await sleep(1800);
    chk('面板关掉后提醒回来', !!(await waitFor(`(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden);})()`, 5000)), await popState());

    console.log('[7] 面板开着时 show() 不抢层');
    /* 先把当前这张收掉（点稍后），再拿一张更新的号试「告知但先不弹」 */
    await ev(`document.querySelector('#xzUpd [data-upd="later"]').click()`);
    await sleep(300);
    await ev('XZ.openExportData()');
    await sleep(300);
    await ev(`XZ.updateCheck.show('${V3}')`);
    await sleep(900);
    chk('面板开着时没弹', !(await visible()), await popState());
    await ev('XZ.closeSheet()');
    chk('面板关掉后弹出来', !!(await waitFor(`(function(){var m=document.getElementById('xzUpd');return !!(m&&!m.hidden);})()`, 6000)), await popState());

    console.log('[8] iOS 矮屏/键盘：面板不被切掉');
    await ev(`(function(){var b=document.querySelector('#xzUpd [data-upd="later"]'); if(b)b.click();})()`);
    await sleep(300);
    /* 键盘开着时弹出：先收键盘，再按可见区量面板 */
    const focused = await ev(`(function(){
      var i = document.getElementById('cxInput');
      if (!i) return null;
      i.focus();
      return document.activeElement === i;
    })()`);
    chk('聊天输入框能聚焦（前置）', !!focused, focused);
    await ev(`XZ.updateCheck.show('${V4}')`);
    const ios = await waitFor(`(function(){
      var m=document.getElementById('xzUpd');
      return !!(m && !m.hidden);
    })()`, 5000);
    chk('键盘开着也能弹出来', !!ios, await popState());
    chk('弹出前收起了键盘', (await ev('!!(document.getElementById("cxInput") && document.activeElement !== document.getElementById("cxInput"))')), await ev('document.activeElement && document.activeElement.tagName'));
    /* 390x240：比面板矮，遮罩要能滚，且面板不能从负坐标开始（上半截滚不到） */
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 240, deviceScaleFactor: 2, mobile: true });
    await sleep(700);
    const small = await ev(`(function(){
      var m=document.getElementById('xzUpd'), p=m&&m.querySelector('.xz-upd-panel');
      if(!m||!p) return null;
      var r=p.getBoundingClientRect();
      return { vh:innerHeight, top:Math.round(r.top), bottom:Math.round(r.bottom),
        clientH:m.clientHeight, scrollH:m.scrollHeight,
        scrollable:getComputedStyle(m).overflowY==='auto',
        panelW:Math.round(r.width), vw:innerWidth };
    })()`);
    chk('矮屏：面板从非负坐标开始（上半截可见）', !!small && small.top >= 0 && small.top < small.vh, small);
    chk('矮屏：遮罩可滚动装下整张', !!small && small.scrollable && small.scrollH >= small.clientH, small);
    chk('矮屏：面板不超出屏宽', !!small && small.panelW <= small.vw, small);
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await sleep(700);

    console.log('[9] 立即刷新：真的换地址');
    await ev(`document.querySelector('#xzUpd [data-upd="go"]').click()`);
    const moved = await waitFor(`/\\?v=\\d+/.test(location.search)`, 8000);
    chk('刷新地址带 ?v= 时间戳', !!moved, await ev('location.href'));

    console.log('[10] 零异常');
    chk('全程没有未捕获异常', exceptions.length === 0, exceptions.slice(0, 3));
  } catch (e) {
    fail++;
    console.log('  ✗ 量具崩了：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
