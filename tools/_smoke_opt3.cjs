/* ===========================================================
   _smoke_opt3.cjs — 三项优化（2026-11-30 用户点 1 2 3）
   1. 删消息时连带删掉媒体字节（XZ.dropMsgMedia + 单条删除/清空聊天接线）
   2. 字卡组内拖拽排序（排序态把手 / 拖动 / Alt+↑↓ / 落盘）
   3. 存储配额提前预警（XZ.storeCheck 阈值、不重复报、后台不置位）
   每项都带反向对照：把状态拨回去，行为必须反转。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8829;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-profile-opt3-' + Date.now());
const VW = 430, VH = 920;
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
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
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
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    /* 带 ?_ms 导航：同 URL 纯 hash 不重载，localStorage 种子读不进来 */
    await send('Page.navigate', { url: BASE + '?_ms=opt3#/home' });
    for (let i = 0; i < 100; i++) {
      const okc = await ev("typeof XZ==='object'&&!!document.querySelector('.view.cx')").catch(() => false);
      if (okc) { await sleep(500); break; }
      await sleep(150);
    }
    for (let i = 0; i < 100; i++) {
      const gone = await ev(`!document.getElementById('boot') || (document.getElementById('boot').classList.contains('boot--out') && getComputedStyle(document.getElementById('boot')).pointerEvents==='none')`).catch(() => true);
      if (gone) break;
      await sleep(200);
    }

    /* ============ 1. 删消息连带删媒体字节 ============ */
    console.log('\n=== 1. 删消息连带删媒体字节 ===');
    const del = await ev(`(async function(){
      var PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
      function put(k){ return XZ.idbSet(k, PNG); }
      function has(k){ return XZ.idbGet(k, true).then(function(v){ return !!v; }); }
      var chat = XZ.chat();
      var out = {};

      /* A 独占 key：把消息摘掉再 drop → 字节该没 */
      await put('img-a1'); await put('img-a2');
      var m1 = { id:'t1', from:'me', text:'图一', media:'img-a1' };
      var m2 = { id:'t2', from:'ta', text:'图二', media:'img-a2' };
      chat.msgs = [m1, m2];
      out.liveA = !!XZ.idbRefs()['img-a1'];      /* 前置：活引用认得裸 key */
      chat.msgs = [m2];                          /* 模拟 deleteMsg 的 splice */
      out.r1 = await XZ.dropMsgMedia(m1);
      out.a1 = await has('img-a1');
      out.a2 = await has('img-a2');               /* 反向：另一条的字节不能被牵连 */

      /* B 反向对照：消息**还在**时调 drop → 一个字都不能删 */
      await put('img-b1');
      var mb = { id:'t3', from:'me', text:'还在的', media:'img-b1' };
      chat.msgs = [mb];
      out.r2 = await XZ.dropMsgMedia(mb);
      out.b1 = await has('img-b1');

      /* C 共用 key：两条消息引用同一把钥匙，删掉一条不能把另一条的画面带走 */
      await put('img-c1');
      var mc1 = { id:'t4', from:'me', media:'img-c1' }, mc2 = { id:'t5', from:'ta', media:'img-c1' };
      chat.msgs = [mc1, mc2];
      chat.msgs = [mc2];
      out.r3 = await XZ.dropMsgMedia(mc1);
      out.c1 = await has('img-c1');

      /* D 批量：清空聊天一次传整本（一次扫活、一个事务） */
      await put('img-d1'); await put('voice-d2');
      var md1 = { id:'t6', media:'img-d1' }, md2 = { id:'t7', media:'voice-d2' };
      chat.msgs = [md1, md2];
      var olds = chat.msgs.slice();
      chat.msgs = [];
      out.r4 = await XZ.dropMsgMedia(olds);
      out.d1 = await has('img-d1');
      out.d2 = await has('voice-d2');

      /* E 撤回条：媒体挂在 recall 里，也得收 */
      await put('img-e1');
      var me1 = { id:'t8', media:'', recall:{ media:'img-e1' } };
      chat.msgs = [];
      out.r5 = await XZ.dropMsgMedia(me1);
      out.e1 = await has('img-e1');

      /* F 不该碰的：inline 的 data: 不是 IDB 键，别拿它去删库 */
      var mf = { id:'t9', from:'me', media:'data:image/png;base64,AAAA' };
      chat.msgs = [];
      out.fTry = (await XZ.dropMsgMedia(mf)).ok.length;
      return out;
    })()`);
    ok('前置：活引用认得出裸 key', del.liveA === true, 'live=' + del.liveA);
    ok('独占 key：摘掉消息后字节被删', del.a1 === false, 'has=' + del.a1);
    ok('反向对照：另一条的字节没被牵连', del.a2 === true, 'has=' + del.a2);
    ok('反向对照：消息还在时一个字都不删', del.b1 === true && (!del.r2 || del.r2.ok.length === 0),
      'has=' + del.b1 + ' ok=' + JSON.stringify(del.r2 && del.r2.ok));
    ok('共用 key：删一条不带走另一条的画面', del.c1 === true, 'has=' + del.c1);
    ok('批量清空：两条字节一次收净', del.d1 === false && del.d2 === false,
      'img=' + del.d1 + ' voice=' + del.d2);
    ok('撤回条 recall 里的媒体也收', del.e1 === false, 'has=' + del.e1);
    ok('data: 内联串不会被当成 IDB 键去删', del.fTry === 0, 'tryDel=' + del.fTry);

    /* ============ 2. 字卡组内拖拽排序 ============ */
    console.log('\n=== 2. 字卡组内拖拽排序 ===');
    await ev(`(function(){
      var g = XZ.newGroup({ name:'排序组', category:'主字卡' });
      window.__sg = g.id;
      XZ.setCardBatch([{ id:g.id, cards:['第一句','第二句','第三句','第四句','第五句'] }]);
      window.__ord = function(){ return (XZ.groupById(window.__sg).cards || []).slice(); };
      return true;
    })()`);
    await ev(`location.hash = '#/cards'`);
    await sleep(700);
    await ev(`(function(){ var b=document.querySelector('#libCats [data-c="主字卡"]'); if(b && !b.classList.contains('on')) b.click(); return !!b; })()`);
    await sleep(300);
    const entered = await ev(`(function(){ var r=document.querySelector('#libBody [data-g="'+window.__sg+'"]'); if(!r) return false; r.click(); return true; })()`);
    await sleep(600);
    const inGroup = await ev(`!!document.querySelector('#libBody .lib-cards')`);
    ok('进得了排序组', entered === true && inGroup === true, 'entered=' + entered + ' cards=' + inGroup);

    /* 反向对照：没进排序态时，不该有把手，Alt+↓ 也不该动 */
    const before = await ev(`(function(){
      var grips = document.querySelectorAll('#libBody .lg-grip').length;
      var card = document.querySelector('#libBody .lib-card[data-i="0"]');
      card.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowDown', altKey:true, bubbles:true, cancelable:true }));
      return { grips:grips, ord:window.__ord(), sorting: !!document.querySelector('#libBody .lib-cards.sorting') };
    })()`);
    ok('反向对照：非排序态不出把手', before.grips === 0, 'grips=' + before.grips);
    ok('反向对照：非排序态 Alt+↓ 不动顺序', before.ord[0] === '第一句', JSON.stringify(before.ord));

    /* 进排序态（点了之后整条操作条会被 paint 重建，必须重新查节点，别读旧引用） */
    const onSort = await ev(`(function(){
      var b = document.querySelector('[data-lg-act="sort"]');
      if (!b) return null;
      b.click();
      var nb = document.querySelector('[data-lg-act="sort"]');
      return { grips: document.querySelectorAll('#libBody .lg-grip').length,
               sorting: !!document.querySelector('#libBody .lib-cards.sorting'),
               label: nb ? nb.textContent : '', on: nb ? nb.classList.contains('on') : false };
    })()`);
    ok('排序按钮点亮并出把手', onSort && onSort.grips === 5 && onSort.sorting === true && onSort.on === true && onSort.label === '完成',
      JSON.stringify(onSort));

    /* 键盘排序：Alt+↓ 把第一句下移一位 */
    const kb = await ev(`(function(){
      var card = document.querySelector('#libBody .lib-card[data-i="0"]');
      card.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowDown', altKey:true, bubbles:true, cancelable:true }));
      return window.__ord();
    })()`);
    ok('Alt+↓ 把第一句下移一位', kb[0] === '第二句' && kb[1] === '第一句', JSON.stringify(kb));

    /* Alt+↑ 把它挪回去（反向） */
    const kb2 = await ev(`(function(){
      var card = document.querySelector('#libBody .lib-card[data-i="1"]');
      card.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowUp', altKey:true, bubbles:true, cancelable:true }));
      return window.__ord();
    })()`);
    ok('反向对照：Alt+↑ 能把它挪回去', kb2[0] === '第一句' && kb2[1] === '第二句', JSON.stringify(kb2));

    /* 真拖拽：抓第一张的把手，落到第三张身上 */
    const rects = await ev(`(function(){
      function mid(sel){ var e=document.querySelector(sel); if(!e) return null; var b=e.getBoundingClientRect();
        return { x: Math.round(b.left+b.width/2), y: Math.round(b.top+b.height/2) }; }
      return { grip: mid('#libBody .lib-card[data-i="0"] .lg-grip'),
               tgt:  mid('#libBody .lib-card[data-i="2"]') };
    })()`);
    let dragged = null;
    if (!rects || !rects.grip || !rects.tgt) {
      ok('抓得到把手与落点', false, JSON.stringify(rects));
    } else {
      const press = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
      const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
      const rel = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
      await press(rects.grip.x, rects.grip.y);
      await sleep(70);
      const marks = await ev(`({ drag: !!document.querySelector('#libBody .lgdragging'), body: document.body.classList.contains('lg-dragging') })`);
      ok('按下把手进入拖动（原点变淡）', marks.drag === true && marks.body === true, JSON.stringify(marks));
      await move(rects.grip.x, rects.grip.y + 40);
      await sleep(80);
      await move(rects.tgt.x, rects.tgt.y);
      await sleep(140);
      await move(rects.tgt.x, rects.tgt.y);   /* 再发一次：确保 rAF 清掉后这一拍真命中 */
      await sleep(80);
      const over = await ev(`document.querySelectorAll('#libBody .lgdropover').length`);
      ok('拖到第三张上方有落点提示', over >= 1, 'over=' + over);
      await rel(rects.tgt.x, rects.tgt.y);
      /* 松手后立刻查一次（含「紧接的一下别误弹编辑层」）——拖拽的 click 闸是 350ms，
         先睡 350ms 再点就测不出闸门了。 */
      await sleep(70);
      dragged = await ev(`(function(){
        var c = document.querySelector('#libBody .lib-card[data-i="2"]');
        if (c) c.click();
        return { ord: window.__ord(),
                 marks: document.querySelectorAll('#libBody .lgdragging,#libBody .lgdropover').length,
                 body: document.body.classList.contains('lg-dragging'),
                 sheet: !!document.querySelector('.ov .sheet') };
      })()`);
      ok('真拖拽落到第三位', dragged.ord[0] === '第二句' && dragged.ord[2] === '第一句', JSON.stringify(dragged.ord));
      ok('松手后标记清干净', dragged.marks === 0 && dragged.body === false, JSON.stringify({ m: dragged.marks, b: dragged.body }));
      ok('拖完紧接的一下不误弹编辑层', dragged.sheet === false, 'sheet=' + dragged.sheet);
    }

    await sleep(420);
    const opened = await ev(`(function(){
      var c = document.querySelector('#libBody .lib-card[data-i="2"]');
      if (!c) return null;
      c.click();
      return { sheet: !!document.querySelector('.ov .sheet') };
    })()`);
    ok('反向对照：过了窗口再点就正常弹层', opened && opened.sheet === true, JSON.stringify(opened));
    await ev(`(function(){ var b=document.querySelector('.ov .sheet-back'); if(b) b.click(); return true; })()`);
    await sleep(300);

    /* 退出排序态：把手收起，顺序留着 */
    const offSort = await ev(`(function(){
      var b = document.querySelector('[data-lg-act="sort"]');
      if (b) b.click();
      var nb = document.querySelector('[data-lg-act="sort"]');
      return { grips: document.querySelectorAll('#libBody .lg-grip').length,
               ord: window.__ord(), on: nb ? nb.classList.contains('on') : null,
               sorting: !!document.querySelector('#libBody .lib-cards.sorting') };
    })()`);
    ok('退出排序态收起把手', offSort.grips === 0 && offSort.on === false && offSort.sorting === false,
      JSON.stringify({ g: offSort.grips, on: offSort.on, s: offSort.sorting }));
    ok('顺序改动已落盘（退出后仍保持）', offSort.ord[0] === '第二句' && offSort.ord[2] === '第一句', JSON.stringify(offSort.ord));

    /* 落盘再回读：确认不是只改了内存数组 */
    const persisted = await ev(`(function(){
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem('xuzika-v1') || 'null'); } catch(e) {}
      if (!raw || !raw.groups) return null;
      var g = null;
      raw.groups.forEach(function(x){ if (x.id === window.__sg) g = x; });
      return g ? { cards: g.cards.slice() } : null;
    })()`);
    ok('存档里也记下新顺序', persisted && persisted.cards[0] === '第二句' && persisted.cards[2] === '第一句',
      JSON.stringify(persisted && persisted.cards));

    /* ============ 3. 存储配额提前预警 ============ */
    console.log('\n=== 3. 存储配额提前预警 ===');
    const warn = await ev(`(async function(){
      window.__near = 0;
      document.addEventListener('xz:store-near', function(){ window.__near++; });
      var real = navigator.storage.estimate;
      function stub(usage, quota){ navigator.storage.estimate = function(){ return Promise.resolve({ usage: usage, quota: quota }); }; }
      var out = {};

      /* A 85% 首报 */
      stub(90, 100);
      await XZ.storeCheck();
      out.a = window.__near;

      /* B 同档再调：不该重复报 */
      await XZ.storeCheck();
      out.b = window.__near;

      /* C 降回低水位（<70%）：静默、解锁 */
      stub(50, 100);
      await XZ.storeCheck();
      out.c = window.__near;

      /* D 再升高：解锁后应该能再报一次 */
      stub(90, 100);
      await XZ.storeCheck();
      out.d = window.__near;

      /* E 后台不置位（本轮修的坑）：降到低水位解锁 → 后台满 → 不报也不置位 → 回前台要报 */
      stub(50, 100); await XZ.storeCheck();
      var before = window.__near;
      Object.defineProperty(document, 'hidden', { configurable: true, get: function(){ return true; } });
      stub(90, 100); await XZ.storeCheck();
      out.eHidden = window.__near;
      delete document.hidden;
      await XZ.storeCheck();
      out.eBack = window.__near;
      out.eBefore = before;

      /* F 读不到配额：静默，不拿假数据吓人 */
      stub(0, 0);
      out.fBefore = window.__near;
      await XZ.storeCheck();
      out.f = window.__near;

      navigator.storage.estimate = real;
      delete document.hidden;
      return out;
    })()`);
    ok('用量 90% 首报一次', warn.a === 1, 'near=' + warn.a);
    ok('反向对照：同档再量不重复报', warn.b === 1, 'near=' + warn.b);
    ok('降回 50% 不报', warn.c === 1, 'near=' + warn.c);
    ok('回到 90% 能再报（降水位解锁生效）', warn.d === 2, 'near=' + warn.d);
    ok('后台满额不打扰', warn.eHidden === warn.eBefore, 'hidden=' + warn.eHidden + ' before=' + warn.eBefore);
    ok('回前台补报（后台不置位，本轮修的坑）', warn.eBack === warn.eBefore + 1,
      'back=' + warn.eBack + ' before=' + warn.eBefore);
    ok('读不到配额时静默', warn.f === warn.fBefore, 'near=' + warn.f + ' before=' + warn.fBefore);

    const tick = await ev(`(function(){ var t = XZ.storeWatch(); return !!t && t === XZ.storeWatch(); })()`);
    ok('看门狗只挂一条定时器', tick === true, 'same=' + tick);

    ok('全程无未捕获异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++;
    console.log('  FATAL  ' + e.message);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) { await sleep(200); }
    }
    console.log('\n===== ' + pass + ' PASS / ' + fail + ' FAIL =====');
    process.exit(fail ? 1 : 0);
  }
})();
