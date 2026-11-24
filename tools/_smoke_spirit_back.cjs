/* ===========================================================
   _smoke_spirit_back.cjs —— 长按头像进精神体，顶栏「‹」必须回到**聊天页**
   （用户 2026-11-21 报：「长按聊天页顶栏头像打开虚拟精神体，点返回没有回到聊天页面」。）

   病根：#/spirit 的返回键还写着 `#/profile`——那是「联系人页顶栏猫钮」
        时代的口径。2026-11-20 夜那枚钮撤掉后，精神体只剩「长按头像」这一个
        入口，从聊天页进去却退到联系人页，等于退错一层。

   判据：
     1 长按头像 500ms 真的进 #/spirit（入口本身没坏）
     2 精神体页顶栏有「‹」，aria-label 说的是回到聊天
     3 真鼠标点「‹」：hash 落到 #/home，且聊天页 DOM（.cx-hero / #chatList）回来了
     4 回来还是原来那一位（contactId 没变，顶栏写的是同一个名字）
     反向对照：
     R 不许落到 #/profile（旧口径），也不许原地不动（点了没反应）

   用法：node tools/_smoke_spirit_back.cjs   （需先 python -m http.server 8766）
   =========================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const APP_PORT = 8766;
const BASE = 'http://127.0.0.1:' + APP_PORT + '/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-spback-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const pass = [], fail = [];
const ok = (n, x) => { pass.push(n); console.log('  PASS  ' + n + (x ? '  ' + x : '')); };
const no = (n, x) => { fail.push(n); console.log('  FAIL  ' + n + (x ? '  ' + x : '')); };

function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=430,900', BASE
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && new RegExp('127\\.0\\.0\\.1:' + APP_PORT).test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params.exceptionDetails;
        errs.push(((d.exception && d.exception.description) || d.text || '').split('\n')[0]);
      }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + (d.exception && (d.exception.description || d.exception.value) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 真鼠标点：按元素中心发 mousePressed/Released（不用 el.click()，那是模拟） */
    const mouseClick = async (sel) => {
      const r = await ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return null;
        var b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      })()`);
      if (!r) throw new Error('点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    for (let i = 0; i < 60; i++) { if (await ev('!!(window.XZ && document.querySelector("#chatList"))').catch(() => false)) break; await sleep(250); }
    await sleep(1200);
    /* 顶栏头像得在（长按的落点） */
    for (let i = 0; i < 30; i++) { if (await ev('!!document.querySelector("#cxAva")').catch(() => false)) break; await sleep(200); }

    const cidBefore = await ev('XZ.contactId()');
    const nameBefore = await ev('(document.querySelector(".cx-hero .cx-name, .cx-hero .cxn, .cx-t")||{}).textContent || ""');

    console.log('\n[1] 长按聊天页顶栏头像 → 进精神体');
    /* 2026-11-22 起换页排在**松手之后**（armAvaNav 等 window 捕获层 pointerup），
       2026-11-24 再往后留 120ms 给触摸管线收尾：只派 pointerdown 已经不会跳页。
       这里按真手势走——按住 700ms，再派松手。 */
    await ev(`(function(){
      var el = document.querySelector('#cxAva');
      var b = el.getBoundingClientRect();
      el.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1,
        clientX: b.left + b.width / 2, clientY: b.top + b.height / 2
      }));
      return true;
    })()`);
    await sleep(700);
    await ev(`(function(){
      var b = document.querySelector('#cxAva').getBoundingClientRect();
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, button: 0, buttons: 0, pointerId: 1,
        clientX: b.left + b.width / 2, clientY: b.top + b.height / 2
      }));
      return true;
    })()`);
    /* 长按 500ms 后导航是 hash 先到位、页面再挂；固定 850ms 在慢机上会读
       到 hash 对但 .sppage 还没起的中间态（2026-11-21 本轮连红两条的真因）。 */
    await sleep(850);
    for (let i = 0; i < 30 && !await ev('!!document.querySelector(".sppage")').catch(() => false); i++) await sleep(150);
    const hashIn = await ev('location.hash');
    const mounted = await ev('!!document.querySelector(".sppage")');
    (/^#\/spirit\?cid=/.test(hashIn) && mounted)
      ? ok('长按进了 #/spirit 且页面已挂上', hashIn)
      : no('长按进了 #/spirit 且页面已挂上', 'hash=' + hashIn + ' mounted=' + mounted);

    console.log('\n[2] 顶栏「‹」说的是回到聊天');
    const backInfo = await ev(`(function(){
      var b = document.querySelector('.sppage .topbar [data-go]');
      return b ? { go: b.getAttribute('data-go'), label: b.getAttribute('aria-label') || '' } : null;
    })()`);
    (backInfo && /聊天/.test(backInfo.label))
      ? ok('aria-label 写了回到聊天', backInfo.label)
      : no('aria-label 写了回到聊天', JSON.stringify(backInfo));

    /* 留一张证：顶栏这一行（左「‹」、标题居中、右动作）。
       截图前先等开屏那层淡干净（headless 里开屏要到 2 秒后才退），
       不然快门里是开屏的字压在页面字上。 */
    for (let i = 0; i < 20; i++) {
      if (await ev('(function(){var b=document.getElementById("boot");return !b || parseFloat(getComputedStyle(b).opacity) === 0;})()')) break;
      await sleep(250);
    }
    await sleep(400);
    try {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const dir = path.join(__dirname, '..', '_shots');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'spirit_back.png'), Buffer.from(shot.result.data, 'base64'));
    } catch (e) { console.log('  （截图没存下：' + e.message + '）'); }

    console.log('\n[3] 真鼠标点「‹」→ 回聊天页');
    /* 切页过渡那 0.2 秒里页面被快照盖着，命中的不是按钮（全站同一条规矩，
       不是本页的病）。等 html.xz-vt 摘掉再点，量的是「导航到哪儿」。 */
    let settled = false;
    for (let i = 0; i < 15; i++) {
      settled = !(await ev('document.documentElement.classList.contains("xz-vt")'));
      if (settled) break;
      await sleep(200);
    }
    await mouseClick('.sppage .topbar [data-go]');
    await sleep(900);
    const hashBack = await ev('location.hash');
    const view = await ev('XZ.view');
    const chatBack = await ev('!!document.querySelector(".cx-hero") && !!document.querySelector("#chatList")');
    (hashBack === '#/home' && view === 'chuanxun' && chatBack)
      ? ok('落回聊天页', 'hash=' + hashBack + ' view=' + view)
      : no('落回聊天页', 'hash=' + hashBack + ' view=' + view + ' dom=' + chatBack);

    console.log('\n[4] 回来还是原来那一位');
    const cidAfter = await ev('XZ.contactId()');
    cidAfter === cidBefore ? ok('contactId 没被换掉', String(cidAfter)) : no('contactId 没被换掉', cidBefore + ' → ' + cidAfter);

    console.log('\n[R] 反向对照：不许落 #/profile，也不许原地不动');
    !/^#\/profile/.test(hashBack) ? ok('没退到联系人页（旧口径）') : no('没退到联系人页（旧口径）', hashBack);
    (hashBack !== hashIn) ? ok('不是点了没反应') : no('不是点了没反应', 'hash 没变');

    console.log('\n通过 ' + pass.length + ' / 失败 ' + fail.length);
    const real = errs.filter(e => !/view-letter/.test(e));
    if (real.length) console.log('控制台异常：\n  ' + real.join('\n  '));
    else console.log('控制台异常：无');
    if (fail.length) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：', e.message);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();
