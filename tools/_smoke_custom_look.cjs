/* ===========================================================
   _smoke_custom_look.cjs — 聊天美化「自己调」（2026-11-20）
   跑法：node tools/_smoke_custom_look.cjs（自起静态服务＋自起 Chrome，端口全动态）

   七族（多数带反向对照）：
   A 出厂与懒补厂：cfg 缺档兜底；老档 look 整格覆盖后 custom 自动补。
   B 格子微调：点一格写白名单值、「用这套」自动现身并打开、两条作用域都上墙；关掉全退。
   C 手写 CSS：即时生效、@import 被剥、字数统计、刷新持久。
   D 传 .css 文件：走真 FileReader 进编辑框（DataTransfer 造 File）。
   E 字体：上传→idb: 钥匙＋@font-face→刷新仍在→移除清字节。
   F 换机器：钥匙在字节不在→boot 自动清死链。
   G 还原：一次回出厂；整站作用域与聊天作用域分开。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-culook-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, WEB = 0, pass = 0, fail = 0;
let srv = null, chrome = null;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];

  /* 自起静态服务（Node 自带，免得 parse python 那行被缓冲的输出） */
  const MIME = { '.html':'text/html; charset=utf-8', '.js':'application/javascript; charset=utf-8',
    '.css':'text/css; charset=utf-8', '.json':'application/json', '.svg':'image/svg+xml',
    '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.mp3':'audio/mpeg' };
  const staticSrv = http.createServer((req, res) => {
    let rel = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
    if (rel === '/') rel = '/index.html';
    const file = path.join(ROOT, rel.replace(/^\/+/, ''));
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control':'no-store' });
      res.end(data);
    });
  });
  await new Promise((res) => staticSrv.listen(0, '127.0.0.1', () => { WEB = staticSrv.address().port; res(); }));
  srv = { kill: () => staticSrv.close() };
  const BASE = 'http://127.0.0.1:' + WEB + '/index.html';

  chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /about:blank|index\.html/.test(t.url));
    if (!page) throw new Error('找不到页面目标 port=' + PORT);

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
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP error: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + navToken + '#/home' });
      for (let i = 0; i < 100; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList') && !!XZ.CustomLook`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();

    console.log('— A 出厂与懒补厂 —');
    const a1 = await ev(`(() => { const c = XZ.CustomLook.cfg(); return { on:c.on, css:c.css, scope:c.scope, fontKey:c.fontKey, twKeys:Object.keys(c.tw||{}).length }; })()`);
    ok('A1 cfg 缺档兜底＝关·空 css·chat·无字体', a1 && a1.on === false && a1.css === '' && a1.scope === 'chat' && a1.fontKey === '' && a1.twKeys === 5, JSON.stringify(a1));
    const a2 = await ev(`(() => {
      const d = XZ.data;
      d.settings.look = { me:1, ta:2 };            // 老档整格覆盖（load 浅合并的那一课）
      const c = XZ.CustomLook.cfg();
      return { on:c.on, css:c.css, scope:c.scope, tw:typeof c.tw };
    })()`);
    ok('A2 look 整格被老档覆盖后 custom 自动补厂', a2 && a2.on === false && a2.css === '' && a2.scope === 'chat' && a2.tw === 'object', JSON.stringify(a2));
    await ev(`XZ.data.settings.look = {}; XZ.CustomLook.cfg();`);

    console.log('— B 面板与格子微调 —');
    const b0 = await ev(`(() => { XZ.openBeautySettings(); const bd = document.querySelector('.sheet-bd');
      return { tabs:[...bd.querySelectorAll('#lkTabs button')].map(b=>b.dataset.t),
        pane:!!bd.querySelector('.lk-pane[data-p="user"]'),
        tunes:[...bd.querySelectorAll('[data-uc-tune]')].map(b=>b.dataset.ucTune),
        useRowHidden:!!bd.querySelector('#ucUseRow').hidden }; })()`);
    ok('B1 五个页签含「自己调」＋四格微调都在（2026-12-03 起字号归「气泡」页滑杆，不在这页）＋出厂态不摆「用这套」',
      b0 && b0.tabs.indexOf('user') >= 0 && b0.pane && b0.tunes.length === 4 && b0.tunes.indexOf('fs') < 0 && b0.useRowHidden, JSON.stringify(b0));

    const b1 = await ev(`(() => {
      const bd = document.querySelector('.sheet-bd');
      const box = bd.querySelector('[data-uc-tune="pad"]');
      box.querySelectorAll('button')[3].click();  // 松 = 15px 19px
      const c = XZ.CustomLook.cfg();
      const tag = document.getElementById('xzCustomCSS');
      return { pad:c.tw.pad, on:c.on, cls:document.documentElement.classList.contains('xz-uc'),
        cx:tag.textContent.indexOf('html.xz-uc .cx .msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){padding:15px 19px;') >= 0,
        pv:tag.textContent.indexOf('html.xz-uc .lk-pv .msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){padding:15px 19px;') >= 0,
        checked:bd.querySelector('#ucOn').checked,
        useRowShown:!bd.querySelector('#ucUseRow').hidden };
    })()`);
    ok('B2 点格子写白名单值＋「用这套」自动现身并打开＋两条作用域都上墙', b1 && b1.pad === '15px 19px' && b1.on === true && b1.cls === true && b1.cx === true && b1.pv === true && b1.checked === true && b1.useRowShown, JSON.stringify(b1));

    const b2 = await ev(`(() => {
      XZ.data.settings.look.custom.tw.fs = 'font-size:999px;color:red';  // 手改脏值
      const c = XZ.CustomLook.cfg();
      return { fs:c.tw.fs };
    })()`);
    ok('B3 野值退回随主题（不拼进 CSS）', b2 && b2.fs === '', JSON.stringify(b2));

    const b3 = await ev(`(() => {
      const bd = document.querySelector('.sheet-bd');
      XZ.CustomLook.cfg().tw.fs = '17px';
      const on = bd.querySelector('#ucOn'); on.checked = false; on.dispatchEvent(new Event('change'));
      const tag = document.getElementById('xzCustomCSS');
      return { css:tag.textContent, cls:document.documentElement.classList.contains('xz-uc') };
    })()`);
    ok('B4 关总开关＝整套退回（反向对照）', b3 && b3.css === '' && b3.cls === false, JSON.stringify(b3));

    console.log('— C 手写 CSS —');
    const c1 = await ev(`(() => {
      const on = document.querySelector('#ucOn'); on.checked = true; on.dispatchEvent(new Event('change'));
      const code = document.querySelector('#ucCode');
      code.value = '@import url(https://evil.example/a.css);\\n.msg-bubble{border-radius:2px}';
      code.dispatchEvent(new Event('input', {bubbles:true}));
      const css = document.getElementById('xzCustomCSS').textContent;
      return { hasRule:css.indexOf('border-radius:2px') >= 0, hasImport:css.indexOf('@import') >= 0,
        count:document.querySelector('#ucCount').textContent,
        scoped:css.indexOf('html.xz-uc .cx .msg-bubble:where(:not(.askc):not(.svyc):not(.divine):not(.calmc):not(.invitec)){border-radius:2px}') >= 0 };
    })()`);
    ok('C1 即时生效＋@import 被剥＋作用域包裹＋字数在变', c1 && c1.hasRule && !c1.hasImport && c1.scoped && /\d+ \/ 40000/.test(c1.count), JSON.stringify(c1));

    const c2 = await ev(`(() => { XZ.save(); return XZ.data.settings.look.custom.css.indexOf('@import') >= 0; })()`);
    ok('C2 手写原文照存（剥 @import 只在上墙时）', c2 === true, 'rawHasImport=' + c2);

    /* C3 旧名字迁移（2026-11-21 气泡改名）：存量手写 CSS 里写着 .bub / --me-bg 的，
       读配置那一刻一次性改写（XZ.migrateBubCss，幂等）；改过的值随下一次 save 落档。 */
    const c3 = await ev(`(() => {
      XZ.data.settings.look.custom.css = '.bub{border-radius:9px}.msg.mine .bub{background:var(--me-bg)}';
      const c = XZ.CustomLook.cfg();
      return { css: c.css };
    })()`);
    ok('C3 旧类名/旧变量载入自动迁移（.bub→.msg-bubble、.msg.mine→.msg.msg-out、--me-bg→--msg-out-bg）',
      c3 && c3.css.indexOf('.msg-bubble{border-radius:9px}') >= 0 &&
      c3.css.indexOf('.msg.msg-out .msg-bubble{background:var(--msg-out-bg)}') >= 0 &&
      c3.css.indexOf('.bub') < 0, JSON.stringify(c3));

    console.log('— D 传 .css 文件（真 FileReader）—');
    const d1 = await ev(`(() => new Promise((resolve) => {
      const bd = document.querySelector('.sheet-bd');
      const input = [...bd.querySelectorAll('input[type=file]')].find(i => /\\.css/.test(i.accept));
      if (!input) { resolve({err:'no input'}); return; }
      const f = new File(['.msg-bubble{color:rgb(1, 2, 3)}'], 'mine.css', {type:'text/css'});
      const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
      input.dispatchEvent(new Event('change', {bubbles:true}));
      setTimeout(() => {
        const css = document.getElementById('xzCustomCSS').textContent;
        resolve({ code:document.querySelector('#ucCode').value,
          applied:css.indexOf('color:rgb(1, 2, 3)') >= 0,
          count:document.querySelector('#ucCount').textContent });
      }, 180);
    }))()`);
    ok('D1 上传 css 进编辑框并即时上墙', d1 && /\.msg-bubble\{color:rgb\(1, 2, 3\)\}/.test(d1.code || '') && d1.applied, JSON.stringify(d1));

    console.log('— E 字体上传／刷新／移除 —');
    const FONT = 'data:font/woff2;base64,d09GMgABAAAAAA';
    const e1 = await ev(`(() => new Promise((resolve) => {
      const f = new File([new Uint8Array([100,9,101,98])], 'hello.woff2', {type:'font/woff2'});
      XZ.CustomLook.uploadFont(f).then(ok => {
        const c = XZ.CustomLook.cfg();
        const ff = document.getElementById('xzCustomFontCSS').textContent;
        resolve({ ok:ok, key:c.fontKey, name:c.fontName, fmt:c.fontFmt,
          face:ff.indexOf('@font-face') >= 0 && ff.indexOf('XZUserFont') >= 0,
          fam:ff.indexOf('format(\\'woff2\\')') >= 0 });
      });
    }))()`);
    ok('E1 上传字体→idb 钥匙＋@font-face', e1 && e1.ok && e1.key === 'idb:customfont:user' && e1.name === 'hello.woff2' && e1.face, JSON.stringify(e1));

    await ev(`XZ.save()`);
    await nav();
    const e2 = await ev(`(() => { const c = XZ.CustomLook.cfg(); const ff = document.getElementById('xzCustomFontCSS').textContent;
      return { key:c.fontKey, face:ff.indexOf('@font-face') >= 0, data:ff.indexOf('data:font/woff2') >= 0, blob:ff.indexOf('blob:') >= 0 }; })()`);
    ok('E2 刷新后字体从 IDB 读回并上墙（Blob 转 objectURL，老 dataURL 也认）', e2 && e2.key === 'idb:customfont:user' && e2.face && (e2.blob || e2.data), JSON.stringify(e2));

    const e3 = await ev(`(() => { XZ.CustomLook.clearFont(); const c = XZ.CustomLook.cfg();
      return { key:c.fontKey, name:c.fontName, face:document.getElementById('xzCustomFontCSS').textContent }; })()`);
    ok('E3 移除字体→钥匙清＋@font-face 摘掉（反向）', e3 && e3.key === '' && e3.name === '' && e3.face === '', JSON.stringify(e3));

    console.log('— F 换机器：钥匙在字节不在 —');
    const f1 = await ev(`(() => { XZ.CustomLook.cfg().fontKey = 'idb:customfont:user'; XZ.save(); return true; })()`);
    await ev(`XZ.idbDel('customfont:user')`);
    await nav();
    const f2 = await ev(`(() => { const c = XZ.CustomLook.cfg(); return { key:c.fontKey, name:c.fontName }; })()`);
    ok('F1 死钥匙自动清，不留空 @font-face', f2 && f2.key === '' && f2.name === '', JSON.stringify(f2));

    console.log('— G 整站作用域 / 还原 / 持久 —');
    const g1 = await ev(`(() => { const c = XZ.CustomLook.cfg(); c.on = true; c.css = '.msg{opacity:.5}'; c.scope = 'site';
      XZ.CustomLook.apply(); const css = document.getElementById('xzCustomCSS').textContent;
      return { site:css.indexOf('html.xz-uc.xz-uc .msg{opacity:.5}') >= 0,
        noCx:css.indexOf('html.xz-uc .cx .msg') < 0 }; })()`);
    ok('G1 整站档只包一层、不再塞 .cx/.lk-pv', g1 && g1.site && g1.noCx, JSON.stringify(g1));

    const g2 = await ev(`(() => { XZ.save(); return true; })()`);
    await nav();
    const g3 = await ev(`(() => { const c = XZ.CustomLook.cfg();
      return { on:c.on, css:c.css, scope:c.scope, cls:document.documentElement.classList.contains('xz-uc'),
        applied:document.getElementById('xzCustomCSS').textContent.indexOf('opacity:.5') >= 0 }; })()`);
    ok('G2 刷新后配置与样式都在', g3 && g3.on && /opacity:\.5/.test(g3.css) && g3.scope === 'site' && g3.cls && g3.applied, JSON.stringify(g3));

    const g4 = await ev(`(() => { XZ.CustomLook.reset(); const c = XZ.CustomLook.cfg();
      return { on:c.on, css:c.css, scope:c.scope, tw:Object.keys(c.tw).filter(k=>c.tw[k]).length,
        cls:document.documentElement.classList.contains('xz-uc'),
        main:document.getElementById('xzCustomCSS').textContent,
        font:document.getElementById('xzCustomFontCSS').textContent }; })()`);
    ok('G3 全部还原＝回出厂（反向对照）', g4 && !g4.on && g4.css === '' && g4.scope === 'chat' && g4.tw === 0 && !g4.cls && g4.main === '' && g4.font === '', JSON.stringify(g4));

    const g5 = await ev(`(() => {
      XZ.CustomLook.cfg().on = true; XZ.CustomLook.cfg().tw.pad = '8px 11px';
      XZ.CustomLook.apply();
      const chat = document.createElement('div'); chat.className = 'view cx';
      const bub = document.createElement('div'); bub.className = 'msg-bubble'; bub.textContent = 'x';
      chat.appendChild(bub); document.getElementById('app').appendChild(chat);
      const pad = getComputedStyle(bub).paddingTop;
      chat.remove();
      return { pad:pad };
    })()`);
    ok('G4 真 DOM 上气泡内距跟着变（活样式不是空壳）', g5 && g5.pad === '8px', JSON.stringify(g5));

    ok('Z 无 JS 运行时报错', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FAIL  量具异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill(); } catch (e) {}
    try { if (srv) srv.kill(); } catch (e) {}
  }
  console.log('\n=== ' + pass + ' pass / ' + fail + ' fail ===');
  process.exitCode = fail ? 1 : 0;
})();
