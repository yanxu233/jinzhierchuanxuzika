/* ===========================================================
   _smoke_lib_cats_fit.cjs — 字卡库七类页签窄屏不截断
   （2026-11-28 用户报「apk 字卡库 顶部分类文字会显示不全」）

   病根：.lib-cats 七枚索引牌硬挤一行（无换行无横滚——横滚是老坑：
   后面的类被挤出屏，用户以为没有这两类），APK 常见的 360dp 下
   缺口只有 2~4px，七枚全被 ellipsis 截成「主字…／颜文…／em…」。
   修法：gap 2→1＋左右内距各收 1px＋选中枚 8→7（全档一起松出来，
   360dp 最挤一手总需求约 320→296）。就改基段，没叠覆盖段。

   跑法：node tools/_smoke_lib_cats_fit.cjs（自起 8816 server）
   验什么：360/393/412/430 四档宽度下七枚 scrollWidth ≤ clientWidth
   （零截断）＋ 无横向溢出。以后往 .lib-cats 加类别或改字号，先跑它。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8816;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-catsfit-' + Date.now());
const WIDTHS = [360, 393, 412, 430];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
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
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(t.url || ''));
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 200));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable');
    await send('Page.enable');

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      const okc = await ev("typeof XZ==='object'&&!!document.querySelector('.view.cx')").catch(() => false);
      if (okc) break;
      await sleep(150);
    }
    /* 造数据：选中枚带数字的最挤一手（主字卡选中） */
    await ev(`(function(){
      var g = XZ.newGroup({ name: '晚安话', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['今天也要好好睡觉呀']);
      return XZ.groups().length;
    })()`);

    for (const w of WIDTHS) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 920, deviceScaleFactor: 2, mobile: true });
      await sleep(250);
      await ev(`XZ.go('cards')`);
      for (let i = 0; i < 40; i++) {
        const okc = await ev(`!!document.querySelector('#libCats')`).catch(() => false);
        if (okc) break;
        await sleep(100);
      }
      await sleep(250);
      const r = await ev(`(function(){
        var btns = Array.prototype.slice.call(document.querySelectorAll('#libCats button'));
        var cut = btns.filter(function (b) { return b.scrollWidth > b.clientWidth + 1; });
        var overflow = document.querySelector('.view.lib').scrollWidth > document.querySelector('.view.lib').clientWidth;
        return { n: btns.length, cut: cut.map(function (b) { return b.textContent; }), overflow: overflow };
      })()`);
      ok(w + 'dp 七类全在（7 枚）', r.n === 7, 'n=' + r.n);
      ok(w + 'dp 零截断', r.cut.length === 0, r.cut.length ? JSON.stringify(r.cut) : '');
      ok(w + 'dp 无横向溢出', r.overflow === false);
    }

    console.log('\n----------');
    console.log('PASS ' + pass + '  FAIL ' + fail);
  } catch (e) {
    console.error('PROBE ERROR: ' + e.message);
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
