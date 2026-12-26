/* ===========================================================
   _smoke_watch_solo_fwd.cjs — 监视转发：只有一个联系人时也能转「本会话之前的记录」（2026-12-07）
   跑法：node tools/_smoke_watch_solo_fwd.cjs（自起 8791 上本项目 dev server；CDP）

   用户口径：「正常来说只有一个联系人，联系人也可以在聊天里转发本会话之前的聊天记录」。
   以前两个函数都把「全部单聊＋跨会话」当统一前置闸，单联系人的设备上一收跨会话
   就什么也转不出来——本会话的旧话其实只该看「聊天历史」。

   口径：
     [0] 静态源码：范围拆成两块（本会话＝history／别处＝chats+cross）、门槛常量、跳过最近 3 条。
     [1] 造数据：只有一位联系人 + 两条 20/40 分钟前的旧话 + 三条刚说的。
     [2] 收掉跨会话也照转本会话旧话（正向），且转的是旧话、不是刚说的（反向内容对照）。
     [3] 同样条件下自动引用也取得到本会话的过去。
     [4] 反向闸：连「聊天历史」也关掉 → 不转也不引。
     [5] 门槛正反：最早那条只隔 1 分钟 → 不转；挪到 10 分钟前 → 立刻能转。
     [6] 反向对照：有别的会话时仍先转别处（老口径不变）。
     [7] 群里同理：本群之前的记录只要「聊天历史」（不再读监视者那一本单聊）。
     [8] 页面上那张卡写着「TA 翻出的旧对话」／群里写「翻出这个群之前的记录」。
     [9] 零页面异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_HTTP = 8791;
const SERVE = process.env.XZ_SERVE === 'dist' ? 'dist/index.html' : 'index.html';
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/' + SERVE;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-watch-solo-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = '';
      r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/' + SERVE }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    const probeOk = probe.indexOf('序字卡') >= 0 &&
      (process.env.XZ_SERVE === 'dist' ? probe.indexOf('dist/js/') >= 0 : probe.indexOf('js/view-chuanxun.js') >= 0);
    if (!probeOk) throw new Error('not ours');
    console.log('  (复用 ' + PORT_HTTP + ' 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end('no'); return;
      }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_HTTP, '127.0.0.1', r));
    console.log('  (自起 ' + PORT_HTTP + ' dev server)');
  }

  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, '--no-proxy-server', 'about:blank'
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
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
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
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id;
      waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(180);
      }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    const shot = async (name) => {
      if (!SHOT) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTDIR, name), Buffer.from(r.result.data, 'base64'));
    };
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(250);
      }
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    await until(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`, 10000);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c&&c.textContent.indexOf('夜里免打扰')>=0){var b=c.querySelector('[data-r="off"]');if(b)b.click();}return 1;})()`);
    await sleep(120);
    await until(`!!document.querySelector('.hello .hello-x')`, 2500);
    await ev(`(function(){var b=document.querySelector('.hello .hello-x');if(b)b.click();return 1;})()`);
    await sleep(300);

    /* ============================================================
       [0] 静态源码
       ============================================================ */
    console.log('\n[0] 静态源码：范围拆两块、门槛常量、跳过最近三条');
    const vSrc = fs.readFileSync(path.join(rootDir, 'js', 'view-chuanxun.js'), 'utf8');
    const wSrc = fs.readFileSync(path.join(rootDir, 'js', 'watch.js'), 'utf8');
    ok('引用把「本会话」与「别处」分开判', vSrc.indexOf('var sameBook = (by === cid);') >= 0 &&
      vSrc.indexOf('var scX = !!(XZ.watchScopeOn && XZ.watchScopeOn(by, \'chats\') && XZ.watchScopeOn(by, \'cross\'));') >= 0);
    ok('转来也分开判：只看聊天历史就能翻本会话', vSrc.indexOf('if (!scX && !scH) return null;') >= 0 &&
      vSrc.indexOf('if (!scH) return null;') >= 0);
    ok('回落取「落点那一本」的过去（单聊＝我们俩，群＝这个群）', vSrc.indexOf('var book = XZ.isGroup(target) ? target : by;') >= 0 &&
      vSrc.indexOf('fwdSnapshotsOf(book, ms[pool.splice(k, 1)[0]]).forEach(function (snap) { items.push(snap); });') >= 0);
    ok('群里找人也认「聊天历史」', vSrc.indexOf("(XZ.watchScopeOn(mid, 'history') ||") >= 0);
    ok('门槛常量：5 分钟＋跳最近 3 条', vSrc.indexOf('var OWN_FWD_MIN_MS = 5 * 60000;') >= 0 &&
      vSrc.indexOf('var OWN_FWD_SKIP = 3;') >= 0 &&
      vSrc.indexOf('if (skip > 0) { skip--; continue; }') >= 0 &&
      /* 偷看那句仍守 30 分钟（只允许 peekOwnChat 里留这一处） */
      (vSrc.match(/< 30 \* 60000/g) || []).length === 1);
    ok('UI 写明「聊天历史」就是这一本自己的过去', wSrc.indexOf("['history', '聊天历史', '能翻、能转你们这一本早前说过的话']") >= 0);
    /* 2026-12-24：翻出旧对话 / 转来条数区间可自由设置（fwdMin~fwdMax，1~9999，出厂 1~3） */
    const cSrc = fs.readFileSync(path.join(rootDir, 'js', 'core.js'), 'utf8');
    const aSrc = fs.readFileSync(path.join(rootDir, 'js', 'app.js'), 'utf8');
    ok('条数区间进 settings.watch：默认 1~3、夹在 1~9999（不设 20 的小上限）、两处落卡都走同一口', 
      /fwdMin:\s*mailNum\(w\.fwdMin, 1, 9999, 1\)/.test(cSrc) &&
      /fwdMax:\s*Math\.max\(mailNum\(w\.fwdMin, 1, 9999, 1\), mailNum\(w\.fwdMax, 1, 9999, 3\)\)/.test(cSrc) &&
      vSrc.indexOf('function fwdCountN(bothSides)') >= 0 &&
      /Math\.min\(9999,/.test(vSrc) &&
      (vSrc.match(/var n = fwdCountN\(!!\(mine\.length && theirs\.length\)\);/g) || []).length === 2 &&
      vSrc.indexOf('1 + Math.floor(Math.random() * 2)') < 0);
    ok('监视页与回复设置都有条数区间输入与接线（上限 9999，提示可自由设置）',
      /id="wvFwdMin"[^>]*max="9999"/.test(wSrc) && /id="wvFwdMax"[^>]*max="9999"/.test(wSrc) &&
      /Math\.min\(9999, v\)/.test(wSrc) &&
      /wireNum\('wvFwdMin'/.test(wSrc) && /wireNum\('wvFwdMax'/.test(wSrc) &&
      /id="stFwdMin"[^>]*max="9999"/.test(aSrc) && /id="stFwdMax"[^>]*max="9999"/.test(aSrc) &&
      /saveFwdRange/.test(aSrc) && /可自由设置/.test(wSrc));
    /* 2026-12-24／25：引用别处的话 / 翻出旧对话转来 两条概率 0~100 自由设（出厂再降到 5／2） */
    ok('两条概率默认 5／2、0~100 自由设，旧出厂 40／25 与 15／10 两次一次性迁移',
      /quotePct:\s*mailNum\(w\.quotePct, 0, 100, 5\)/.test(cSrc) &&
      /leakPct:\s*mailNum\(w\.leakPct, 0, 100, 2\)/.test(cSrc) &&
      /quotePct:\s*5, leakPct:\s*2/.test(cSrc) &&
      /watchProbBoot/.test(cSrc) && /watchProbBoot2/.test(cSrc) &&
      /Number\(w\.quotePct\) === 40/.test(cSrc) && /Number\(w\.leakPct\) === 25/.test(cSrc) &&
      /Number\(w\.quotePct\) === 15/.test(cSrc) && /Number\(w\.leakPct\) === 10/.test(cSrc) &&
      /id="stQuotePct"/.test(aSrc) && /id="stLeakPct"/.test(aSrc) &&
      /id="wvQuote"/.test(wSrc) && /id="wvLeak"/.test(wSrc) &&
      wSrc.indexOf('引用别处的话') >= 0 && wSrc.indexOf('翻出旧对话 / 转来一段') >= 0);
    /* 2026-12-25：两条功能各带开启 / 关闭按钮 */
    ok('两条功能各有开关（默认开；关掉＝彻底不触发、概率框置灰）',
      /quoteOn:\s*true, leakOn:\s*true/.test(cSrc) &&
      /quoteOn:\s*w\.quoteOn !== false/.test(cSrc) && /leakOn:\s*w\.leakOn !== false/.test(cSrc) &&
      vSrc.indexOf('if (c.quoteOn === false) return null;') >= 0 &&
      vSrc.indexOf('if (c.leakOn === false) return null;') >= 0 &&
      /id="wvQuoteOn"/.test(wSrc) && /id="wvLeakOn"/.test(wSrc) &&
      /id="stQuoteOn"/.test(aSrc) && /id="stLeakOn"/.test(aSrc));

    /* ============================================================
       [1] 造数据：只有一位联系人
       ============================================================ */
    console.log('\n[1] 造数据：一位联系人 + 两条旧话 + 三条刚说的');
    const ids = await ev(`(function(){
      var c0 = XZ.addContact({name:'苏'});
      var old1 = XZ.push('me','二十分钟前我这句',null,c0.id); old1.t = Date.now()-20*60000;
      var old2 = XZ.push('ta','四十分钟前你说的',null,c0.id); old2.t = Date.now()-40*60000;
      XZ.push('ta','刚说的第一句',null,c0.id);
      XZ.push('me','刚说的第二句',null,c0.id);
      XZ.push('ta','刚说的第三句',null,c0.id);
      /* 只留这一位：把通讯录截成「这一位」，模拟「正常只有一个联系人」 */
      window.__ocAll = XZ.contacts;
      XZ.contacts = function(){ return window.__ocAll().filter(function(o){ return o && o.id === c0.id; }); };
      XZ.watchSet({on:true, quotePct:100, leakPct:100, leakCoolMin:0, minMin:30, maxMin:120, durMin:5, durMax:15});
      XZ.watchOnSet(c0.id, true);
      XZ.watchScopeSet(c0.id, {chats:true, history:true, cross:true});
      XZ.data.watch.until = Date.now()+600000; XZ.data.watch.by='';
      var b = XZ.data.watch.byCid[c0.id]; if (b) b.lastLeakAt = 0;
      XZ.touch();
      return { c0: c0.id, n: XZ.chat(c0.id).msgs.length, scope: XZ.watchScopeOf(c0.id) };
    })()`);
    ok('造好一位联系人（5 条记录，范围全开）', !!(ids && ids.c0 && ids.n === 5 && ids.scope.chats), JSON.stringify(ids));

    /* ============================================================
       [2] 收掉跨会话也照转本会话旧话
       ============================================================ */
    console.log('\n[2] 只有一位联系人：收掉全部单聊/跨会话，本会话旧话照样转');
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, {chats:false})`);
    const sc1 = await ev(`XZ.watchScopeOf(${JSON.stringify(ids.c0)})`);
    ok('全部单聊关掉 → 跨会话也读作关，但聊天历史还开着',
      !!(sc1 && sc1.chats === false && sc1.cross === false && sc1.history === true), JSON.stringify(sc1));
    const soloFwd = await ev(`(function(){
      var b = XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]; if (b) b.lastLeakAt = 0;
      var m = XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true);
      XZ.touch();
      return m ? { own:!!(m.fwd&&m.fwd.own), n:(m.fwd.items||[]).length, fcid:(m.fwd&&m.fwd.fcid)||'',
        texts:(m.fwd.items||[]).map(function(x){return x.text;}) } : null;
    })()`);
    ok('照样落一张转来卡（own，无别处来源）', !!(soloFwd && soloFwd.own && soloFwd.n >= 1 && !soloFwd.fcid), JSON.stringify(soloFwd));
    ok('转的是二十分钟／四十分钟前那两句，不是刚说的三句',
      !!(soloFwd && soloFwd.texts.length && soloFwd.texts.every(function(t){ return /二十分钟前|四十分钟前/.test(t || ''); })),
      JSON.stringify(soloFwd && soloFwd.texts));

    /* 页面：卡头写「TA 翻出的旧对话」 */
    await ev(`XZ.switchContact(${JSON.stringify(ids.c0)}); XZ.go('chuanxun')`);
    await sleep(260);
    ok('聊天页画出这张卡', await until(`!!document.querySelector('.fwd-card.leak')`, 4000));
    const head = await ev(`(function(){var e=document.querySelector('.fwd-card.leak .fwd-src');return e?e.textContent:'';})()`);
    ok('卡头写「TA 翻出的旧对话」', head.indexOf('翻出的旧对话') >= 0, head);
    await shot('watch_solo_fwd.png');

    /* ============================================================
       [2b] 翻出旧对话的条数区间可自由设置（2026-12-24）
       ============================================================ */
    console.log('\n[2b] 翻出旧对话的条数区间可设置（fwdMin~fwdMax）');
    const keepLen = await ev(`XZ.chat(${JSON.stringify(ids.c0)}).msgs.length`);
    const rangeSeeds = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      var now = Date.now();
      for (var i = 1; i <= 28; i++) {
        var mm = XZ.push(i % 2 ? 'me' : 'ta', '旧话-' + i, null, c0);
        mm.t = now - (60 + i * 5) * 60000;
      }
      XZ.push('me','最近甲',null,c0);
      XZ.push('ta','最近乙',null,c0);
      XZ.push('me','最近丙',null,c0);
      var c = XZ.watchSet({ fwdMin: 1, fwdMax: 3 });
      XZ.touch();
      return { count: XZ.chat(c0).msgs.length - ${keepLen}, range: c.fwdMin + '~' + c.fwdMax };
    })()`);
    ok('播下 28 条旧话 + 3 条刚说的；出厂区间 1~3', !!(rangeSeeds && rangeSeeds.count === 31 && rangeSeeds.range === '1~3'), JSON.stringify(rangeSeeds));
    const fixed25 = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.watchSet({ fwdMin: 25, fwdMax: 25 });
      var b = XZ.data.watch.byCid[c0]; if (b) b.lastLeakAt = 0;
      var m = XZ.watchMaybeLeak(c0, true);
      return m ? (m.fwd.items || []).length : 0;
    })()`);
    ok('超出旧 20 上限：钉死 25~25 真转 25 条', fixed25 === 25, String(fixed25));
    const fixed4 = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.watchSet({ fwdMin: 4, fwdMax: 4 });
      var out = [];
      for (var i = 0; i < 6; i++) {
        var b = XZ.data.watch.byCid[c0]; if (b) b.lastLeakAt = 0;
        var m = XZ.watchMaybeLeak(c0, true);
        if (m) out.push((m.fwd.items || []).length);
      }
      return out;
    })()`);
    ok('钉死 4~4：每次正好转 4 条', Array.isArray(fixed4) && fixed4.length === 6 && fixed4.every(function(n){ return n === 4; }), JSON.stringify(fixed4));
    const freeRange = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.watchSet({ fwdMin: 2, fwdMax: 6 });
      var ns = [];
      for (var i = 0; i < 60; i++) {
        var b = XZ.data.watch.byCid[c0]; if (b) b.lastLeakAt = 0;
        var m = XZ.watchMaybeLeak(c0, true);
        if (m) ns.push((m.fwd.items || []).length);
      }
      return { min: Math.min.apply(null, ns), max: Math.max.apply(null, ns), n: ns.length };
    })()`);
    ok('自由设 2~6：条数落在区间里且有变化', !!(freeRange && freeRange.n === 60 && freeRange.min >= 2 && freeRange.max <= 6 && freeRange.max > freeRange.min), JSON.stringify(freeRange));
    const rangeNorm = await ev(`(function(){
      var hi = XZ.watchSet({ fwdMin: 99999, fwdMax: 99999 });
      var inv = XZ.watchSet({ fwdMin: 9, fwdMax: 2 });
      var back = XZ.watchSet({ fwdMin: 1, fwdMax: 3 });
      var c0 = ${JSON.stringify(ids.c0)};
      var ms = XZ.chat(c0).msgs; ms.length = ${keepLen};
      var wb = XZ.data.watch.byCid[c0]; if (wb) wb.lastLeakAt = 0;
      XZ.touch();
      return { hi: hi.fwdMin + '~' + hi.fwdMax, inv: inv.fwdMin + '~' + inv.fwdMax, back: back.fwdMin + '~' + back.fwdMax, len: ms.length };
    })()`);
    ok('越界夹到 1~9999、下限顶过上限时上限跟上来、能改回 1~3', !!(rangeNorm && rangeNorm.hi === '9999~9999' && rangeNorm.inv === '9~9' && rangeNorm.back === '1~3' && rangeNorm.len === keepLen), JSON.stringify(rangeNorm));

    /* ============================================================
       [2c] 监视页的条数区间输入（真改真落账）
       ============================================================ */
    console.log('\n[2c] 监视页有「翻出 / 转来几条」输入，改完落账');
    await ev(`XZ.go('watch')`);
    await until(`!!document.querySelector('#wvFwdMin')`, 5000);
    const uiFwd = await ev(`(function(){
      var a = document.querySelector('#wvFwdMin'), b = document.querySelector('#wvFwdMax');
      if (!a || !b) return null;
      var out = { defMin: a.value, defMax: b.value };
      a.value = '25'; a.dispatchEvent(new Event('change', {bubbles:true}));
      out.mid = { min: XZ.watchCfg().fwdMin, max: XZ.watchCfg().fwdMax };
      b.value = '40'; b.dispatchEvent(new Event('change', {bubbles:true}));
      out.set = { min: XZ.watchCfg().fwdMin, max: XZ.watchCfg().fwdMax, uiMin: a.value, uiMax: b.value };
      XZ.watchSet({ fwdMin: 1, fwdMax: 3 });
      return out;
    })()`);
    ok('默认框里写 1 / 3', !!(uiFwd && uiFwd.defMin === '1' && uiFwd.defMax === '3'), JSON.stringify(uiFwd));
    ok('自由改 25~40 落账并写回框里（不被 20 挡住）', !!(uiFwd && uiFwd.set && uiFwd.set.min === 25 && uiFwd.set.max === 40 && uiFwd.set.uiMin === '25' && uiFwd.set.uiMax === '40'), JSON.stringify(uiFwd));
    ok('改完恢复 1~3', await ev(`XZ.watchCfg().fwdMin === 1 && XZ.watchCfg().fwdMax === 3`));
    /* 2026-12-24：监视页两条概率分开标清、0~100 自由设 */
    const probOrig = await ev(`(function(){var c=XZ.watchCfg();return {q:c.quotePct,l:c.leakPct};})()`);
    const probUi = await ev(`(function(){
      var q=document.querySelector('#wvQuote'), l=document.querySelector('#wvLeak');
      if(!q||!l) return null;
      var qr=q.closest('.row'), lr=l.closest('.row');
      var out={ q:q.value, l:l.value, qrow:qr?qr.textContent:'', lrow:lr?lr.textContent:'' };
      q.value='0'; q.dispatchEvent(new Event('change',{bubbles:true}));
      l.value='50'; l.dispatchEvent(new Event('change',{bubbles:true}));
      out.set={ q:XZ.watchCfg().quotePct, l:XZ.watchCfg().leakPct, uiQ:q.value, uiL:l.value };
      return out;
    })()`);
    ok('监视页两条概率分开标清（引用别处的话 / 翻出旧对话·转来一段）',
      !!(probUi && probUi.qrow.indexOf('引用别处的话') >= 0 &&
        probUi.lrow.indexOf('翻出旧对话') >= 0 && probUi.lrow.indexOf('转来') >= 0), JSON.stringify(probUi));
    ok('两条概率可自由设 0 / 50 并写回框里',
      !!(probUi && probUi.set && probUi.set.q === 0 && probUi.set.l === 50 &&
        probUi.set.uiQ === '0' && probUi.set.uiL === '50'), JSON.stringify(probUi));
    await ev(`XZ.watchSet({quotePct:${probOrig.q}, leakPct:${probOrig.l}})`);
    ok('概率恢复原值', await ev(`(function(){var c=XZ.watchCfg();return c.quotePct===${probOrig.q} && c.leakPct===${probOrig.l};})()`));
    /* 2026-12-25：两条功能的开关 */
    const swUi = await ev(`(function(){
      var qs=document.querySelector('#wvQuoteOn'), ls=document.querySelector('#wvLeakOn');
      if(!qs||!ls) return null;
      var out={ qOn:qs.checked, lOn:ls.checked };
      qs.checked=false; qs.dispatchEvent(new Event('change',{bubbles:true}));
      ls.checked=false; ls.dispatchEvent(new Event('change',{bubbles:true}));
      out.off={ q:XZ.watchCfg().quoteOn, l:XZ.watchCfg().leakOn,
        qDis:!!document.querySelector('#wvQuote').disabled,
        lDis:!!document.querySelector('#wvLeak').disabled };
      return out;
    })()`);
    ok('监视页两条功能各有开关，默认开',
      !!(swUi && swUi.qOn === true && swUi.lOn === true), JSON.stringify(swUi));
    ok('关掉后配置为 false 且概率框置灰',
      !!(swUi && swUi.off && swUi.off.q === false && swUi.off.l === false && swUi.off.qDis && swUi.off.lDis), JSON.stringify(swUi));
    const swGate = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.watchSet({ quotePct: 100, leakPct: 100, quoteOn: false, leakOn: false });
      var wb = XZ.data.watch.byCid[c0]; if (wb) wb.lastLeakAt = 0;
      var q = XZ.watchLeakQuote(c0);
      var m = XZ.watchMaybeLeak(c0, true);
      return { q: !!q, m: !!m };
    })()`);
    ok('开关关掉：概率 100 且 force 也不引用、不翻出',
      !!(swGate && swGate.q === false && swGate.m === false), JSON.stringify(swGate));
    const swBack = await ev(`(function(){
      var qs=document.querySelector('#wvQuoteOn'), ls=document.querySelector('#wvLeakOn');
      qs.checked=true; qs.dispatchEvent(new Event('change',{bubbles:true}));
      ls.checked=true; ls.dispatchEvent(new Event('change',{bubbles:true}));
      var c0 = ${JSON.stringify(ids.c0)};
      var wb = XZ.data.watch.byCid[c0]; if (wb) wb.lastLeakAt = 0;
      var m = XZ.watchMaybeLeak(c0, true);
      var c = XZ.watchCfg();
      XZ.watchSet({ quotePct: ${probOrig.q}, leakPct: ${probOrig.l} });
      return { qOn:c.quoteOn, lOn:c.leakOn, m: !!m,
        qEn: !document.querySelector('#wvQuote').disabled, lEn: !document.querySelector('#wvLeak').disabled };
    })()`);
    ok('再打开：恢复触发且概率框可用（反向）',
      !!(swBack && swBack.qOn === true && swBack.lOn === true && swBack.m === true && swBack.qEn && swBack.lEn), JSON.stringify(swBack));

    /* ============================================================
       [3] 同条件下自动引用也取得到本会话的过去
       ============================================================ */
    console.log('\n[3] 同条件下自动引用也能取到本会话的过去');
    const soloQ = await ev(`(function(){
      var b = XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]; if (b) b.lastLeakAt = 0;
      var q = XZ.watchLeakQuote(${JSON.stringify(ids.c0)});
      return q ? { recall:!!q.recall, xcid:q.xcid || '', text:q.text || '', tago:q.tago || 0 } : null;
    })()`);
    ok('引用取到本会话的旧话（不来自别处）', !!(soloQ && !soloQ.xcid && /前/.test(soloQ.text || '') && soloQ.tago >= 19*60000), JSON.stringify(soloQ));

    /* ============================================================
       [4] 反向闸：聊天历史也关掉
       ============================================================ */
    console.log('\n[4] 反向：连「聊天历史」也关掉 → 不转也不引');
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, {chats:false, history:false})`);
    ok('不转（本会话旧话也没得用）', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true) === null`));
    ok('不引', await ev(`XZ.watchLeakQuote(${JSON.stringify(ids.c0)}) === null`));

    /* ============================================================
       [5] 门槛正反：1 分钟前不算「之前的」，10 分钟前算
       ============================================================ */
    console.log('\n[5] 门槛正反：1 分钟前不转；10 分钟前就转');
    const reseed = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.chat(c0).msgs.length = 0;
      XZ.push('ta','较早那条',null,c0).t = Date.now()-60000;
      XZ.push('me','最近一',null,c0);
      XZ.push('ta','最近二',null,c0);
      XZ.push('me','最近三',null,c0);
      XZ.watchScopeSet(c0, {chats:true, history:true, cross:true});
      var b = XZ.data.watch.byCid[c0]; if (b) b.lastLeakAt = 0;
      XZ.touch();
      return XZ.chat(c0).msgs.length;
    })()`);
    ok('重播：一条 1 分钟前 + 三条刚说的', reseed === 4, String(reseed));
    ok('反向：只隔一分钟不算「之前的」', await ev(`XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true) === null`));
    await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)};
      XZ.chat(c0).msgs[0].t = Date.now() - 10*60000;
      var b = XZ.data.watch.byCid[c0]; if (b) b.lastLeakAt = 0;
    })()`);
    const aged = await ev(`(function(){
      var m = XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true);
      XZ.touch();
      return m ? { own:!!(m.fwd&&m.fwd.own), texts:(m.fwd.items||[]).map(function(x){return x.text;}) } : null;
    })()`);
    ok('十分钟前那条能转（同一本、同一范围）', !!(aged && aged.own && (aged.texts || []).join('|').indexOf('较早那条') >= 0), JSON.stringify(aged));

    /* ============================================================
       [6] 反向对照：有别的会话时仍先转别处
       ============================================================ */
    console.log('\n[6] 反向对照：有别的会话时先转别处（老口径不变）');
    const c1 = await ev(`(function(){
      XZ.contacts = window.__ocAll;
      var c1 = XZ.addContact({name:'乙'});
      var t = Date.now() - 3*3600000;
      XZ.push('me','乙那边我的话',null,c1.id).t = t;
      XZ.push('ta','乙那边的回话',null,c1.id).t = t;
      var b = XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]; if (b) b.lastLeakAt = 0;
      XZ.touch();
      return c1.id;
    })()`);
    const multi = await ev(`(function(){
      var m = XZ.watchMaybeLeak(${JSON.stringify(ids.c0)}, true);
      XZ.touch();
      return m ? { own:!!(m.fwd&&m.fwd.own), fcid:(m.fwd&&m.fwd.fcid)||'' } : null;
    })()`);
    ok('别处有料时仍转别处，不抢本会话', !!(multi && !multi.own && multi.fcid === c1), JSON.stringify(multi));

    /* ============================================================
       [7] 群里同理：本群之前的记录只看「聊天历史」
       ============================================================ */
    console.log('\n[7] 群里：收掉跨会话，也能翻本群之前的记录（署名监视者）');
    const grp = await ev(`(function(){
      var c0 = ${JSON.stringify(ids.c0)}, c1 = ${JSON.stringify(c1)};
      var g = XZ.addContact({name:'旧话小群', kind:'group', members:[{id:c0,name:'苏'},{id:c1,name:'乙'}]});
      var t = Date.now() - 2*3600000;
      XZ.push('me','群里我早前那句',null,g.id).t = t;
      XZ.push('ta','群里乙早前那句',{sender:c1},g.id).t = t;
      XZ.push('me','群里最近一',null,g.id);
      XZ.push('ta','群里最近二',null,g.id);
      XZ.push('me','群里最近三',null,g.id);
      XZ.watchScopeSet(c0, {chats:false, history:true});
      XZ.data.watch.until = Date.now()+600000; XZ.data.watch.by='';
      var b = XZ.data.watch.byCid[c0]; if (b) b.lastLeakAt = 0;
      XZ.touch();
      return { g: g.id, who: XZ.watchGroupLeakOf(g.id, ''), scope: XZ.watchScopeOf(c0) };
    })()`);
    ok('群里找得到这位成员（只要聊天历史开着）', !!(grp && grp.who === ids.c0), JSON.stringify(grp));
    const gOwn = await ev(`(function(){
      var b = XZ.data.watch.byCid[${JSON.stringify(ids.c0)}]; if (b) b.lastLeakAt = 0;
      var m = XZ.watchMaybeLeak(${JSON.stringify(grp.g)}, true, null, {by:${JSON.stringify(ids.c0)}});
      XZ.touch();
      return m ? { id:m.id, inG:(XZ.chat(${JSON.stringify(grp.g)}).msgs||[]).some(function(x){return x&&x.id===m.id;}),
        sender:m.sender, own:!!(m.fwd&&m.fwd.own), gown:!!(m.fwd&&m.fwd.gown),
        texts:(m.fwd.items||[]).map(function(x){return x.who + ':' + x.text;}) } : null;
    })()`);
    ok('落进本群的转来卡（own／gown，监视者署名）', !!(gOwn && gOwn.inG && gOwn.sender === ids.c0 && gOwn.own && gOwn.gown), JSON.stringify(gOwn));
    ok('转的是本群两小时前那两句，不是最近三条', !!(gOwn && gOwn.texts.length && gOwn.texts.every(function(t){ return /早前那句/.test(t || ''); })), JSON.stringify(gOwn && gOwn.texts));
    await ev(`XZ.switchContact(${JSON.stringify(grp.g)}); XZ.go('chuanxun')`);
    await sleep(260);
    ok('群里画出这张卡', await until(`!!document.querySelector('.fwd-card.leak')`, 4000));
    const gHead = await ev(`(function(){var e=document.querySelector('.fwd-card.leak .fwd-src');return e?e.textContent:'';})()`);
    ok('卡头写「翻出这个群之前的记录」', gHead.indexOf('翻出这个群之前的记录') >= 0, gHead);
    await ev(`XZ.watchScopeSet(${JSON.stringify(ids.c0)}, {chats:false, history:false})`);
    ok('反向：连聊天历史也关掉，群里也不翻', await ev(`XZ.watchMaybeLeak(${JSON.stringify(grp.g)}, true, null, {by:${JSON.stringify(ids.c0)}}) === null`));
    ok('反向：这一位不再被选来署名（别的成员不受影响）', await ev(`XZ.watchGroupLeakOf(${JSON.stringify(grp.g)}, ${JSON.stringify(ids.c0)}) !== ${JSON.stringify(ids.c0)}`));

    ok('零页面异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n' + '='.repeat(64));
    console.log('PASS ' + pass + '  FAIL ' + fail);
    console.log('='.repeat(64));
    if (fail > 0) process.exitCode = 1;
  } catch (e) {
    console.error('量具异常：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { if (server) server.close(); } catch (e) {}
  }
})();
