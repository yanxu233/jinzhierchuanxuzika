/* ===========================================================
   _smoke_layer_keys.cjs — 层的键盘可达性 ＋ 切页滚动记忆（带反向对照）
   跑法：node tools/_smoke_layer_keys.cjs（自起 8781 server）

   2026-11-19 高级感批：以前只有站内确认框认 Esc——抽屉、整页弹层、底栏面板
   都不认，键盘用户按了没反应，Tab 还留在背后的页面上跑，焦点也回不到
   开它的那枚按钮上。这一批补上：
     · Esc 关**最上面**那一层（层栈）；抽屉上头压着弹层时先关弹层。
     · 开层后焦点进层（Tab 在层里跑），关层后焦点还给开它的那枚按钮。
     · 切页时记住上一页的滚动位置，回来时回到原处（聊天页不管，它自己贴底）。

   量这些：
     1. 抽屉开着时按**普通键**不关（反向对照：Esc 处理器别变成"随便按就关"）。
     2. Esc 关抽屉。
     3. Esc 关整页弹层。
     4. 抽屉＋弹层叠着 → Esc 只关弹层，抽屉还在（层栈的"最上面"语义）。
     5. 焦点进层：开层后 document.activeElement 是层本身。
     6. 焦点归还：关层后焦点回到开它的那枚按钮。
     7. 切页滚动记忆：信箱页滚到 N → 切走 → 回来 ≈ N。
     8. 反向对照：聊天页滚到中间 → 切走再回 → 贴底（不还原，聊天页归自己管）。
     9. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8781;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-layer-keys-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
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
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let id = 0;
    const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 真按键：走 Input.dispatchKeyEvent（合成 KeyboardEvent 也能触发，
       但真按键更接近人按的路径——焦点在层里时事件是落在层上的）。 */
    const key = async (k, code, vk) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
      await sleep(320);
    };
    const esc = () => key('Escape', 'Escape', 27);
    const pressA = () => key('a', 'KeyA', 65);

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/' + (hash || 'home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    await nav('home');
    await ev(`localStorage.clear()`);
    await nav('home');
    /* 造一叠信：信箱页要够长才谈得上"滚动位置" */
    await ev(`(function(){
      var now = Date.now(), ls = [];
      for (var i = 0; i < 24; i++) {
        ls.push({ id: 'lk' + i, cid: 'c0', from: i % 3 ? 'ta' : 'me', kind: 'letter',
                  text: '第 ' + i + ' 封信的正文，讲一件很小的事。', t: now - i * 3600000, read: true });
      }
      XZ.data.letters = ls;
      XZ.touch();
      return ls.length;
    })()`);
    await sleep(300);

    /* --- 1~2 抽屉：普通键不关（反向对照）／Esc 关 --- */
    await ev(`document.querySelector('.cx-fab[data-act="menu"]').click()`);
    await sleep(320);
    ok('抽屉开着了', await ev(`!!document.querySelector('.drawer-ov')`));
    await pressA();
    ok('反向对照：按普通键不关抽屉', await ev(`!!document.querySelector('.drawer-ov')`));
    await esc();
    ok('Esc 关掉抽屉', !(await ev(`!!document.querySelector('.drawer-ov')`)));

    /* --- 3 整页弹层：Esc 关 --- */
    await ev(`XZ.openReplySettings()`);
    await sleep(320);
    ok('整页弹层开着了', await ev(`!!document.querySelector('.sheet-full')`));
    await esc();
    ok('Esc 关掉整页弹层', !(await ev(`!!document.querySelector('.ov')`)));

    /* --- 4 层栈：抽屉上头压着弹层，Esc 只关弹层 --- */
    await ev(`document.querySelector('.cx-fab[data-act="menu"]').click()`);
    await sleep(280);
    await ev(`XZ.openReplySettings()`);
    await sleep(320);
    ok('两层都在（抽屉＋弹层）', await ev(`!!document.querySelector('.drawer-ov') && !!document.querySelector('.sheet-full')`));
    await esc();
    ok('Esc 先关最上面的弹层', !(await ev(`!!document.querySelector('.ov')`)) && await ev(`!!document.querySelector('.drawer-ov')`));
    await esc();
    ok('再按一次 Esc 才关抽屉', !(await ev(`!!document.querySelector('.drawer-ov')`)));

    /* --- 5 焦点进层 --- */
    await ev(`XZ.openReplySettings()`);
    await sleep(320);
    const inLayer = await ev(`(function(){var a=document.activeElement; return !!(a && (a.classList && (a.classList.contains('sheet') || a.classList.contains('sheet-full'))));})()`);
    ok('开层后焦点落在层里', inLayer);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    /* --- 6 焦点归还：关层后回到开它的那枚按钮 --- */
    await ev(`(function(){var b=document.querySelector('.cx-fab[data-act="menu"]'); b.focus(); return true;})()`);
    await ev(`document.querySelector('.cx-fab[data-act="menu"]').click()`);
    await sleep(300);
    await ev(`XZ.closeDrawer()`);
    await sleep(260);
    const back = await ev(`(function(){var a=document.activeElement; return !!(a && a.classList && a.classList.contains('cx-fab'));})()`);
    ok('关抽屉后焦点回到开它的那枚按钮', back);

    /* --- 6b 焦点陷阱：层开着时 Tab 在层里转，不跑到背后的页面 --- */
    await ev(`XZ.openReplySettings()`);
    await sleep(320);
    for (let i = 0; i < 14; i++) await key('Tab', 'Tab', 9);
    const inLayer2 = await ev(`(function(){
      var a = document.activeElement;
      if (!a) return false;
      var layer = document.querySelector('.sheet-full') || document.querySelector('.sheet');
      return !!(layer && layer.contains(a));
    })()`);
    ok('Tab 连按十几下，焦点仍在层里', inLayer2);
    await ev(`XZ.closeSheet()`);
    await sleep(220);
    /* 反向对照：层**没有**开着时，Tab 该照常在页面上走（陷阱没误伤） */
    await ev(`(function(){var b=document.querySelector('.cx-fab[data-act="menu"]'); b.focus(); return true;})()`);
    await key('Tab', 'Tab', 9);
    const moved = await ev(`(function(){
      var a = document.activeElement;
      var layer = document.querySelector('.sheet-full') || document.querySelector('.sheet');
      return !(a && layer && layer.contains(a));
    })()`);
    ok('反向对照：没有层时 Tab 正常走', moved);

    /* --- 7 切页滚动记忆（信箱页） --- */
    await ev(`location.hash = '#/letter'`);
    await sleep(700);
    const canScroll = await ev(`(function(){var s=document.querySelector('.vbody'); return s ? (s.scrollHeight - s.clientHeight) : -1;})()`);
    ok('信箱页够长（能滚）', canScroll > 200, '可滚 ' + canScroll + 'px');
    await ev(`(function(){var s=document.querySelector('.vbody'); s.scrollTop = 260; return s.scrollTop;})()`);
    await sleep(200);
    await ev(`location.hash = '#/home'`);
    await sleep(700);
    await ev(`location.hash = '#/letter'`);
    await sleep(800);
    const back2 = await ev(`(function(){var s=document.querySelector('.vbody'); return s ? s.scrollTop : -1;})()`);
    ok('回来还在原来的位置', Math.abs(back2 - 260) < 40, 'scrollTop=' + back2);

    /* --- 8 反向对照：聊天页不还原（它自己贴底） --- */
    await ev(`location.hash = '#/home'`);
    await sleep(700);
    await ev(`(function(){var s=document.querySelector('.vbody'); if(s) s.scrollTop = 120; return 1;})()`);
    await sleep(200);
    await ev(`location.hash = '#/letter'`);
    await sleep(700);
    await ev(`location.hash = '#/home'`);
    await sleep(800);
    const chatBottom = await ev(`(function(){var s=document.querySelector('.vbody'); if(!s) return -1; return s.scrollHeight - s.clientHeight - s.scrollTop;})()`);
    ok('反向对照：聊天页回来是贴底，不还原旧位置', chatBottom < 30, '离底 ' + chatBottom + 'px');

    ok('全程无控制台异常', errors.length === 0, errors.join(' | '));
  } catch (e) {
    console.log('  异常：' + (e && e.message));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  console.log('\n层键盘/滚动记忆量具：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
