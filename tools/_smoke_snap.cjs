/* 序字卡 · 存档快照兜底 量具（2026-12-01）
   判据三段（同一份 Chrome 配置、同一站点，模拟「重开网页」）：
     A 健康档：落盘后 IDB 里有 xzsnap-* 快照，主档在时开局不弹恢复框
     B 主档没了：删掉 localStorage 主档键再重开 → 弹「找到一份快照备份」，
       不点不恢复（localStorage 还是空的）；点「恢 复」→ 重开后数据回来了
     C 正常档不误伤：主档健康时把快照槽里的旧档写坏，重开不弹框、活档原样
   ⚠ 量具靠 navigator.webdriver 免门；快照节流 5 分钟一拍——A 段用 Date.now
     假跳 6 分钟逼一发新快照，别真等。
   用法：node tools/_smoke_snap.cjs   （SHOT=1 另外落图） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8794, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-snap-' + Date.now());
const OUT = path.join(ROOT, '_shots');
const SHOT = process.env.SHOT === '1';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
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
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });

    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.error) throw new Error('CDP ' + JSON.stringify(r.error));
      const rr = r.result || {};
      if (rr.exceptionDetails) throw new Error('页面异常 ' + JSON.stringify(rr.exceptionDetails.exception || rr.exceptionDetails));
      return rr.result ? rr.result.value : undefined;
    };
    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, name), Buffer.from(s.result.data, 'base64'));
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 1, mobile: false });

    /* 开屏兜底钟 4.5s（自动念不齐就 7s）＋退场 700ms；每段等 9s 别图快 */
    const waitBoot = async () => { await sleep(9000); };

    console.log('\n[A] 健康档：快照落进 IDB，开局不弹恢复框');
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await waitBoot();
    /* 这段不量夜间免打扰：真机 23:00 后会弹它，占住 `.confirm`（23:22 实测假红）。
       先关掉夜间闸，再把已经弹出的那一张「夜里免打扰」收掉；
       ⚠ 只收这一种，快照恢复框照旧留着让下面的断言去抓。 */
    await ev(`(function(){
      try {
        if (XZ.data && XZ.data.night) { XZ.data.night.on = false; XZ.data.night.mode = 'off'; if (XZ.touch) XZ.touch(); }
        var c = document.querySelector('.confirm');
        if (c && /夜里免打扰/.test(c.textContent || '') && c.parentNode) c.parentNode.removeChild(c);
        return 1;
      } catch (e) { return 0; }
    })()`);
    await sleep(250);
    ok('应用起来了（有存档）', (await ev('XZ.data && XZ.data.ver')) === 8);
    ok('快照模块在（XZ.checkSnap / XZ.snapRestore）',
      (await ev("typeof XZ.checkSnap==='function' && typeof XZ.snapRestore==='function'")) === true);
    ok('持久存储申请发出去了（persistGranted 三态落定）',
      (await ev('XZ.persistGranted')) !== undefined);
    /* 假跳 6 分钟逼一发新快照：改联系人名做记号 → 同步 flush（节流判的是 Date.now） */
    await ev("(function(){var o=Date.now;Date.now=function(){return o()+360000};" +
      "try{XZ.data.contacts[0].name='快照记号甲';XZ.flush();}finally{Date.now=o}return 1})()");
    await sleep(800);   /* idbSet 异步落 */
    const snapA = await ev("(async function(){for (var i=0;i<3;i++){var v=await XZ.idbGet('xzsnap-'+'abc'[i]);" +
      "if(v){var o=(typeof v==='string')?JSON.parse(v):v;if(o.raw.indexOf('快照记号甲')>=0)return o.raw.length;} } return 0})()");
    ok('IDB 里滚进了带记号的快照', snapA > 0, snapA);
    /* 2026-12-08：快照直接存对象（省一次整份转义）；老串仍可读。 */
    const snapObj = await ev("(async function(){for (var i=0;i<3;i++){var v=await XZ.idbGet('xzsnap-'+'abc'[i]);" +
      "if(v&&typeof v==='object'&&!Array.isArray(v)&&v.raw)return true;} return false})()");
    ok('快照按对象存（不再包一层 JSON 字符串）', snapObj === true);
    ok('主档还在时 checkSnap 不弹框', (await ev("!!document.querySelector('.confirm')")) === false);
    /* 存储面板：持久存储那行要有，且落定成「已授予/未授予」二字之一 */
    await ev("XZ.openStorage(); true");
    await sleep(1200);
    const pv = await ev("(document.getElementById('svPersist')||{}).textContent||''");
    ok('「查看存储」有持久存储状态行', pv === '已授予' || pv === '未授予', pv);
    ok('状态行说明也落定了',
      ((await ev("(document.getElementById('svPersistTip')||{}).textContent||''"))).length > 4);
    await ev("try{XZ.closeSheet()}catch(e){}; true");

    console.log('\n[B] 主档没了：弹恢复框，点头才写回');
    /* 先把活页面的落盘机器停掉（真实场景是「关着浏览器时数据被清」，
       活页面的周期钟 / pagehide 兜底会把档写回去，干扰不了真实场景，但会搅这局测试）：
       save/flush 空转 + cancelSave，然后删主档键，立刻导航。 */
    await ev("(function(){try{XZ.cancelSave()}catch(e){};XZ.save=function(){};XZ.flush=function(){return true};" +
      "localStorage.removeItem('xuzika-v1');localStorage.removeItem('xuzika-v1-meta');localStorage.removeItem('xz-boot');" +
      /* 2026-12-02：正本搬进 IndexedDB 了——「存档没了」要连正本一起清，否则 hydrate 会把它接回来。 */
      "return (XZ.archClear?XZ.archClear():Promise.resolve()).then(function(){return 1})})()");
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await waitBoot();
    ok('确认框弹了「找到一份快照备份」',
      (await ev("(document.querySelector('.confirm h3')||{}).textContent||''")).indexOf('快照备份') >= 0,
      await ev("(document.querySelector('.confirm h3')||{}).textContent"));
    ok('正文带时刻与差额说明',
      /* 快照间隔 2026-12-02 从 5 分钟收到 15 秒（SNAP_GAP），文案跟着改了；这条一直没跟。 */
      (await ev("(document.querySelector('.confirm p')||{}).textContent||''")).indexOf('15 秒') >= 0);
    ok('没点头主档里还没有记号（boot 起手写的空档，不是恢复）',
      (await ev("(localStorage.getItem('xuzika-v1')||'').indexOf('快照记号甲')<0")) === true);
    if (SHOT) await shot('_snap_prompt.png');
    await ev("var b=document.querySelector('.confirm [data-r=\"1\"]'); if(b) b.click(); true");
    await waitBoot();
    ok('恢复后记号回来了', (await ev("(XZ.data.contacts[0]||{}).name")) === '快照记号甲');
    ok('恢复后主档落回 localStorage',
      (await ev("(localStorage.getItem('xuzika-v1')||'').indexOf('快照记号甲')>=0")) === true);
    ok('重开不再弹框（主档健康）', (await ev("!!document.querySelector('.confirm')")) === false);

    console.log('\n[C] 正常档不误伤');
    await ev("XZ.data.contacts[0].name='快照记号乙'; XZ.flush(); true");
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() });
    await waitBoot();
    ok('不弹恢复框', (await ev("!!document.querySelector('.confirm')")) === false);
    ok('活档原样（记号乙还在）', (await ev("(XZ.data.contacts[0]||{}).name")) === '快照记号乙');

    console.log('\n合计：' + pass + ' 过 / ' + fail + ' 挂');
    if (server.kill) server.kill();
    try { chrome.kill(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('FATAL', e);
    try { ws && ws.close(); } catch (x) {}
    try { chrome.kill(); } catch (x) {}
    if (server.kill) server.kill();
    process.exit(2);
  }
})();
