/* 序字卡 · 「存不下了」那条 toast 已撤（2026-12-02）
   用户口径：「用户又看不懂这个弹窗的意思，不需要显示」。
   原来 js/app.js 在 boot 里给 xz:store-full / xz:store-near 各挂一条 toast：
     「这台机器存不下了，先去「这台设备 → 导出数据」备份一份。」
   它只在 localStorage.setItem 真抛异常时派（配额满，约 10MB），但用户读到的是
   「莫名其妙」：不知道哪一份东西没存、该点哪里。现在不弹，真相挪进
   「查看存储 → 整份存档」那行小字（XZ.saveBad() 为真时写「写不进去了」）。

   本支守五件事：
     A 源码：app 不再挂这两条监听、文案不再出现（core 仍照旧派事件）
     B 正常空间：落盘成功、不弹 toast、查看存储那行小字是常态文案
     C 把 localStorage 填到 brim 再长大一条：真的写不进去时也不弹 toast，
       而「查看存储」里 #svSaveTip 直说「写不进去了 · 新消息只在内存里」
     D 反向对照：旧口径那两句文案（app 里挂着监听）确实会让这条判据变红
   用法：node tools/_smoke_store_toast_gone.cjs
   端口：8892（自起 python -m http.server） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8892, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-storetoast-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
function connect(url) {
  return new Promise((res, rej) => { const ws = new WebSocket(url); ws.onopen = () => res(ws); ws.onerror = rej; });
}
function mk(ws) {
  let id = 0; const waits = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
  return (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
}

(async () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  /* 断言前先剥注释（AGENTS 的旧课）：这轮撤掉的那句文案正写在注释里，
     不剥就永远假绿/假红——判「代码里还弹不弹」只能看真代码。 */
  const appCode = appSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');

  /* ---------- A 源码口径 ---------- */
  ok('[A] app 不再挂 xz:store-full 监听', !/addEventListener\(\s*['"]xz:store-full['"]/.test(appCode));
  ok('[A] app 不再挂 xz:store-near 监听', !/addEventListener\(\s*['"]xz:store-near['"]/.test(appCode));
  ok('[A] 旧文案「这台机器存不下了」不再出现', !/这台机器存不下了/.test(appCode));
  ok('[A] core 仍照旧派 xz:store-full（量具/面板还要用）', /dispatchEvent\(new CustomEvent\('xz:store-full'\)\)/.test(coreSrc));
  ok('[A] 查看存储那行小字带 id=svSaveTip', /id="svSaveTip"/.test(appSrc));
  ok('[A] 小字在 saveBad 时直说「写不进去了」', /写不进去了/.test(appCode) && /saveBad/.test(appCode));

  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  const sockets = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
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
    const ver = await getJSON('/json/version');
    const bws = await connect(ver.webSocketDebuggerUrl); sockets.push(bws);
    const bsend = mk(bws);
    await bsend('Target.createTarget', { url: BASE });
    await sleep(2600);
    const list = await getJSON('/json/list');
    const page = (list || []).filter(t => t.type === 'page' && /index\.html/.test(t.url || ''))[0];
    if (!page) throw new Error('页面没开出来');
    const ws = await connect(page.webSocketDebuggerUrl); sockets.push(ws);
    const send = mk(ws);
    await send('Runtime.enable');
    const errs = [];
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      const ex = r.result && r.result.exceptionDetails;
      if (ex) { errs.push((ex.exception && ex.exception.description) || ex.text); return undefined; }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    for (let i = 0; i < 60; i++) {
      if (await ev('!!(window.XZ && XZ.data && XZ.contacts)') === true) break;
      await sleep(200);
    }

    /* ---------- B 正常空间 ---------- */
    const b = await ev(`(function(){
      var box = document.querySelector('.toast-stack'); if (box) box.innerHTML = '';
      XZ.push('ta','正常的一条',{},(XZ.contacts()[0]||{}).id);
      var good = XZ.flush();
      var n = document.querySelectorAll('.toast-stack .toast').length;
      return { good: good, saveBad: XZ.saveBad(), toasts: n };
    })()`);
    ok('[B] 空间够时落盘成功', b && b.good === true, b);
    ok('[B] 空间够时不弹任何 toast', b && b.toasts === 0, b);
    ok('[B] saveBad 为假', b && b.saveBad === false, b);

    const b2 = await ev(`(function(){ XZ.openStorage(); return 1; })()`);
    void b2;
    await sleep(700);
    const saveTipOk = await ev(`(function(){
      var el = document.querySelector('#svSaveTip');
      return el ? el.textContent : null;
    })()`);
    /* 2026-12-02 晚：正本搬进 IndexedDB 之后，常态小字改说「存档在 IndexedDB」。 */
    ok('[B] 正常态那行小字是常态文案（不吓人，且说清在哪儿）',
      typeof saveTipOk === 'string' && saveTipOk.indexOf('写不进去了') < 0 && /IndexedDB/.test(saveTipOk), saveTipOk);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* ---------- C 真写不进去：不弹 toast，面板说实话 ---------- */
    const c = await ev(`(function(){
      var box = document.querySelector('.toast-stack'); if (box) { box.innerHTML = ''; }
      /* 2026-12-02：正本搬进 IndexedDB 之后，localStorage 满了不再等于「存不下」——
         真要模拟「这台机器存不下」，正本与镜像得一起写不进去。 */
      XZ.archPut = function(){ return Promise.resolve({ ok: false, error: '量具：正本写不进' }); };
      var chunk = 'z'.repeat(32*1024);
      try { for (var i=0;i<2000;i++) localStorage.setItem('__full'+i, chunk); } catch(e){}
      var kb = 'k'.repeat(1024);
      try { for (var j=0;j<4000;j++) localStorage.setItem('__kb'+j, kb); } catch(e){}
      var longText = new Array(1201).join('字');
      XZ.push('ta', longText, {}, (XZ.contacts()[0]||{}).id);
      XZ.save(); XZ.flush();
      return new Promise(function(res){
        setTimeout(function(){
          res({ saveBad: XZ.saveBad(), toasts: document.querySelectorAll('.toast-stack .toast').length });
        }, 120);
      });
    })()`);
    ok('[C] 写不进去时 saveBad 为真', c && c.saveBad === true, c);
    ok('[C] 写不进去时也不弹 toast（用户口径）', c && c.toasts === 0, c);

    await ev(`XZ.openStorage()`);
    await sleep(900);
    const tipBad = await ev(`(function(){
      var el = document.querySelector('#svSaveTip');
      return el ? el.textContent : null;
    })()`);
    ok('[C] 查看存储那行小字直说「写不进去了」',
      typeof tipBad === 'string' && /写不进去了/.test(tipBad), tipBad);
    ok('[C] 同一行点出「新消息只在内存里」与备份出口',
      typeof tipBad === 'string' && /新消息只在内存里/.test(tipBad) && /导出数据/.test(tipBad), tipBad);
    ok('[C] 同一行仍给出正本的实际大小（不是「…」）', (await ev(`(function(){
      var el = document.querySelector('#svSave'); return el ? el.textContent : '';
    })()`)) !== '…');

    /* ---------- D 反向对照：旧口径会红 ---------- */
    const old = appSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\n/, '\n    document.addEventListener(\'xz:store-full\', function () { XZ.toast(\'这台机器存不下了\'); });\n');
    ok('[D] 反向 · 把旧监听塞回去，源码判据会红',
      /addEventListener\(\s*['"]xz:store-full['"]/.test(old) && /这台机器存不下了/.test(old));

    ok('全程无页面异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (e) {
    fail++;
    console.log('  ✗ 探针挂了: ' + ((e && (e.stack || e.message)) || String(e)));
  } finally {
    for (const w of sockets) { try { w.close(); } catch (e) {} }
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
    process.exit(fail ? 1 : 0);
  }
})();
