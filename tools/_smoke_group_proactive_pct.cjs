/* ===========================================================
   _smoke_group_proactive_pct.cjs — 群聊设置里的「开口概率」也管主动开口（2026-12-01）
   跑法：node tools/_smoke_group_proactive_pct.cjs（自起 8813；CDP，需 Chrome）

   背景：用户「多个联系人时，联系人主动发送消息的频率没有完全分开计算」。
   单聊那路本来就是每人一条钟（data.asAt[cid]）；漏的是**群里的落点**——
   asTick 只看本人的 asChat.grpPct，群聊设置里把某位设成 0% 也照样往群里落，
   面板却写着「0＝在群里从不主动开口」。

   口径：
     [1] 源码：asTick 落点按群成员开口概率筛座位（groupMemberBh(...).speakPct）。
     [2] speakPct=0 → 主动开口不落群、仍落自己的单聊（话照说）。
     [3] speakPct=100 → 照旧落群（grpPct=100 时全落群）。
     [4] speakPct=50 → 群里/单聊大致对半（60 拍里两边都有，比例在 20%~80%）。
     [5] 别的成员那本不受影响；单聊每人的钟各走各的（间隔互不覆盖）。
     [6] 群聊设置面板的说明写清了这条口径。
     [7] 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_STATIC = 8813;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-grp-proas-' + Date.now());
const ROOT = path.join(__dirname, '..');
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  → ' + extra : '')); }
}

function getJSON(port, p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: port, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  /* ---- [1] 源码口径 ---- */
  ok('[1] asTick 落点按成员的群开口概率筛座位',
    /XZ\.groupMemberBh\(seats\[si\], who\)\.speakPct/.test(coreSrc));
  ok('[1] 0% 的座位直接不落（sp <= 0 continue）', /if \(sp <= 0\) continue;/.test(coreSrc));
  ok('[1] 中间档按概率落（sp < 100 时掷一次）', /if \(sp < 100 && Math\.random\(\) \* 100 >= sp\) continue;/.test(coreSrc));
  ok('[6] 群聊设置说明写明「也管主动开口落进群里的比例」', /也管「主动开口」落进群里的比例/.test(appSrc));
  ok('[6] 群聊设置说明写明「多久主动说一次按他自己的间隔走」', /多久主动说一次，按他自己「回复设置 → 主动开口」的间隔走/.test(appSrc));

  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_STATIC, '127.0.0.1', r));

  const errors = [];
  let cdpPort = 0;
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !cdpPort; i++) {
      try { cdpPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!cdpPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON(cdpPort, '/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        const d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 300));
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
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 10000)) { if (await ev(expr)) return true; await sleep(180); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT_STATIC + '/index.html?' + Date.now() + '#/chuanxun' });
    if (!(await until(`typeof XZ === 'object' && !!XZ.data && !!XZ.asTick && !!XZ.groupMemberSet`, 20000))) throw new Error('页面没挂起来');
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.hello-ok')`)) { await ev(`document.querySelector('.hello-ok').click()`); break; }
      await sleep(200);
    }
    await sleep(400);

    /* ---- 造人 + 群 + 字池 ---- */
    const setup = await ev(`(function(){
      var A = XZ.addContact({ name: '甲' }).id;
      var B = XZ.addContact({ name: '乙' }).id;
      var G = XZ.addContact({ kind: 'group', name: '小群', members: [{id:A,name:'甲'},{id:B,name:'乙'}] }).id;
      var gid = (XZ.groups() && XZ.groups()[0] && XZ.groups()[0].id) || '';
      if (!gid) { var g = XZ.newGroup({ name: '测试组' }); gid = g && g.id || ''; }
      if (gid) XZ.addCards(gid, ['今天风挺大的','吃饭了没','早点睡','外面下雨了','我刚到家','在忙吗','回头说','嗯嗯']);
      /* A：单聊钟 100% 掷中、落群 100%。B：不说话。 */
      XZ.settingPatch(A, 'asChat', { on: true, pct: 100, minMin: 1, maxMin: 2, minN: 1, maxN: 1, grpPct: 100 });
      XZ.settingPatch(B, 'asChat', { on: false, pct: 0, minMin: 60, maxMin: 60, minN: 1, maxN: 1, grpPct: 0 });
      return { A: A, B: B, G: G, pool: gid ? XZ.groupById(gid).cards.length : 0 };
    })()`);
    ok('[0] 字池有货、群是真群', setup.pool > 0 && (await ev(`XZ.isGroup(${JSON.stringify(setup.G)})`)), 'pool=' + setup.pool);

    /* ---- [2] speakPct=0：不落群，仍落单聊 ---- */
    const zero = await ev(`(function(){
      var A='${setup.A}', G='${setup.G}';
      XZ.groupMemberSet(G, A, 'speakPct', 0);
      function len(cid){ return (XZ.chat(cid).msgs || []).length; }
      var g0 = len(G), s0 = len(A);
      for (var i = 0; i < 10; i++) { XZ.data.asAt[A] = Date.now() - 500; XZ.asTick(); }
      return { dg: len(G) - g0, ds: len(A) - s0, bh: XZ.groupMemberBh(G, A).speakPct };
    })()`);
    ok('[2] 0% 的成员主动开口不落群（10 拍 0 条）', zero.dg === 0, JSON.stringify(zero));
    ok('[2] 话照说：10 拍全落自己的单聊', zero.ds === 10, JSON.stringify(zero));

    /* ---- [3] speakPct=100：照旧落群 ---- */
    const full = await ev(`(function(){
      var A='${setup.A}', G='${setup.G}';
      XZ.groupMemberSet(G, A, 'speakPct', 100);
      function len(cid){ return (XZ.chat(cid).msgs || []).length; }
      var g0 = len(G), s0 = len(A);
      for (var i = 0; i < 10; i++) { XZ.data.asAt[A] = Date.now() - 500; XZ.asTick(); }
      return { dg: len(G) - g0, ds: len(A) - s0 };
    })()`);
    ok('[3] 100% 的成员主动开口照旧全落群', full.dg === 10 && full.ds === 0, JSON.stringify(full));

    /* ---- [4] speakPct=50：两边都有，比例不离谱 ---- */
    const half = await ev(`(function(){
      var A='${setup.A}', G='${setup.G}';
      XZ.groupMemberSet(G, A, 'speakPct', 50);
      function len(cid){ return (XZ.chat(cid).msgs || []).length; }
      var g0 = len(G), s0 = len(A);
      for (var i = 0; i < 60; i++) { XZ.data.asAt[A] = Date.now() - 500; XZ.asTick(); }
      var g = len(G) - g0, s = len(A) - s0;
      return { g: g, s: s, total: g + s, ratio: g / Math.max(1, g + s) };
    })()`);
    ok('[4] 50% 时两处都落、没有全被掐掉', half.g > 0 && half.s > 0, JSON.stringify(half));
    ok('[4] 50% 的落群比例大致对半（20%~80%）', half.ratio >= 0.2 && half.ratio <= 0.8, 'ratio=' + half.ratio.toFixed(2));

    /* ---- [5] 别的成员那本不动；单聊每人的钟各走各的 ---- */
    const other = await ev(`(function(){
      var A='${setup.A}', B='${setup.B}', G='${setup.G}';
      var bBefore = XZ.groupMemberBh(G, B).speakPct;
      XZ.groupMemberSet(G, A, 'speakPct', 0);
      var bAfter = XZ.groupMemberBh(G, B).speakPct;
      /* 单聊钟：A 1~2 分、B 60 分；只把 A 推到点，B 的时刻与聊天都不能动 */
      function len(cid){ return (XZ.chat(cid).msgs || []).length; }
      var bAt = Date.now() + 3600 * 1000;
      XZ.data.asAt[B] = bAt;
      var bLen0 = len(B);
      XZ.data.asAt[A] = Date.now() - 500;
      XZ.asTick();
      return { bBefore: bBefore, bAfter: bAfter, bSame: XZ.data.asAt[B] === bAt, bLenSame: len(B) === bLen0,
               gapA: (XZ.data.asAt[A] - Date.now()) / 60000 };
    })()`);
    ok('[5] 改一位的群开口概率不动另一位', other.bBefore === 100 && other.bAfter === 100, JSON.stringify(other));
    ok('[5] 没到点的 B 钟与聊天一个字不动', other.bSame && other.bLenSame, JSON.stringify(other));
    ok('[5] 到点的 A 仍按自己的 1~2 分钟重排', other.gapA >= 1 && other.gapA <= 2.05, 'gapA=' + other.gapA.toFixed(2));

    ok('[7] 零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  process.exitCode = fail ? 1 : 0;
})();
