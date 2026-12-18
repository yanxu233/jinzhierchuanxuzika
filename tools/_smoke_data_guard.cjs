/* 序字卡 · 存档不再被「另一个页」整份盖回去 量具（2026-12-01）
   用户实报：手机上（Edge）设置好字卡库之后，有几率一切重置回初始状态、数据全清。
   量到的机制：主档只有一只 localStorage 键，每次 save 整份写回；全站没有跨页同步。
   于是两枚页面同开（手机浏览器很常见：旧页冻结在后台、新页又从图标/历史打开）时，
   旧页任何一拍落盘都会把新页刚写进去的整份档盖回自己那份旧内存——旧页若是出厂空档，
   看起来就是「全部清空」。_scratch/xz_multitab_wipe_probe.cjs 先复现了这个覆盖。

   本支守四件事（源码 + 运行期两段）：
     A 别的页写过 → 本页认领（内存与界面跟上），自己再落盘不会把人家盖掉
     B 漏掉 storage 事件（冻结唤醒）也兜得住：主档变了而本页内存是空的 → 写前先认领
     C 主档读不出来（截断/写坏）→ 先抄一份到 xuzika-v1-bad 留底，app 照旧能起
     D 快照：改完字卡 10 秒内、切后台/关页时都补一份，不再干等 5 分钟
   用法：node tools/_smoke_data_guard.cjs   （SHOT=1 另外落图，本支不截图） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8931, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dataguard-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

function connect(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    ws.onopen = () => res(ws);
    ws.onerror = rej;
  });
}
function mk(ws) {
  let id = 0; const waits = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
  const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  return send;
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  const sockets = [];
  try {
    /* ---------- 源码口径 ---------- */
    const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
    const appjs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    ok('[静态] 有 storage 事件监听', /addEventListener\(\s*['"]storage['"]/.test(core));
    ok('[静态] 有认领口 XZ.adoptStored', /XZ\.adoptStored\s*=/.test(core));
    ok('[静态] 认领是就地同步（不换壳）', /function syncInPlace/.test(core));
    ok('[静态] 写前有「谁新」的闸（rev 或空内存×有内容的盘）',
      /diskIsNewer\(diskObj, d\)/.test(core) ||
      /archiveWeight\(d\) === 0 && archiveWeight\(diskObj\) > 0/.test(core));
    ok('[静态] 坏档留底键 xuzika-v1-bad', /'xuzika-v1-bad'/.test(core));
    ok('[静态] 有手滚快照口 XZ.snapSave / snapDirty', /XZ\.snapSave\s*=/.test(core) && /XZ\.snapDirty\s*=/.test(core));
    ok('[静态] 字卡写入口接 snapSoon', /XZ\.snapSoon\(\)/.test(core));
    ok('[静态] 关页兜底补快照', /pagehide[\s\S]{0,240}snapSave/.test(appjs));
    ok('[静态] 切后台先落盘再补快照', /document\.hidden[\s\S]{0,300}snapSave/.test(appjs));
    /* 2026-12-08：正本按对象直接进 IDB，不再 JSON.stringify(rec) 把整份 raw 转义一遍。 */
    const archIdb = fs.readFileSync(path.join(ROOT, 'js/archive-idb.js'), 'utf8');
    ok('[静态] 正本存对象（不再 stringify 整份 raw）',
      /\.put\(rec, REC\)/.test(archIdb) && !/put\(JSON\.stringify\(rec\)/.test(archIdb));
    ok('[静态] 读回兼容串/对象两种旧新格式', /typeof v === 'string'\) \? JSON\.parse\(v\) : v/.test(archIdb));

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
    await bsend('Target.createTarget', { url: BASE });   /* A：先开的那一页 */
    await sleep(2200);
    await bsend('Target.createTarget', { url: BASE });   /* B：后开的那一页 */
    await sleep(2200);

    const list = await getJSON('/json/list');
    const pages = (list || []).filter(t => t.type === 'page' && /index\.html/.test(t.url || ''));
    ok('[A] 两个页面都挂着', pages.length >= 2, pages.length);
    if (pages.length < 2) throw new Error('没有两枚页面，后面的判据无从谈起');
    const wa = await connect(pages[0].webSocketDebuggerUrl); sockets.push(wa);
    const wb = await connect(pages[1].webSocketDebuggerUrl); sockets.push(wb);
    const sa = mk(wa), sb = mk(wb);
    await sa('Runtime.enable'); await sb('Runtime.enable');
    const ev = async (send, expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      const ex = r.result && r.result.exceptionDetails;
      if (ex) return { err: (ex.exception && ex.exception.description) || ex.text };
      return { v: r.result && r.result.result && r.result.result.value };
    };
    const waitReady = async (send) => {
      for (let i = 0; i < 60; i++) {
        const r = await ev(send, '!!(window.XZ && XZ.data && XZ.data.me && XZ.newGroup)');
        if (r.v) return true;
        await sleep(200);
      }
      return false;
    };
    ok('[A] A 页就绪', await waitReady(sa));
    ok('[A] B 页就绪', await waitReady(sb));

    /* ---------- A：跨页认领 ---------- */
    const mark = '卡A_' + Date.now();
    const w = await ev(sb, `(function(){
      var g = XZ.newGroup({ name: '量具组A', category: '主字卡' });
      var gid = g && g.id;
      var n = XZ.addCards(gid, ['${mark}']);
      var okk = XZ.flush();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      var hit = false;
      (raw.groups || []).forEach(function(x){ if (x && x.id === gid && (x.cards||[]).indexOf('${mark}') >= 0) hit = true; });
      return { gid: gid, n: n, ok: okk, diskHas: hit };
    })()`);
    ok('[A] B 页写入并落盘', !!(w.v && w.v.n === 1 && w.v.diskHas), w.v);
    const gidA = (w.v && w.v.gid) || '';
    await sleep(600);
    const a1 = await ev(sa, `(function(){
      var g = null;
      (XZ.data.groups || []).forEach(function(x){ if (x && x.id === ${JSON.stringify(gidA)}) g = x; });
      var mem = (g && g.cards) || [];
      return { found: !!g, memHas: mem.indexOf('${mark}') >= 0 };
    })()`);
    ok('[A] A 页当场认领到新数据（不需要重开）', !!(a1.v && a1.v.memHas), a1.v);
    const a2 = await ev(sa, `(function(){
      var okk = XZ.flush();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      var hit = false;
      (raw.groups || []).forEach(function(x){ if (x && x.id === ${JSON.stringify(gidA)} && (x.cards||[]).indexOf('${mark}') >= 0) hit = true; });
      return { ok: okk, diskHas: hit };
    })()`);
    ok('[A] A 页再落盘不会把 B 的写盖回去', !!(a2.v && a2.v.diskHas), a2.v);
    console.log('  [A]后 rev=' + (await ev(sa, 'XZ.data.rev||0')).v);

    /* ---------- B：漏事件（冻结唤醒）时的写前闸 ---------- */
    const b1 = await ev(sa, `(function(){
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      var target = null;
      (raw.groups || []).forEach(function(x){ if (x && x.id === ${JSON.stringify(gidA)}) target = x; });
      if (!target) return { skip: '没有量具组' };
      target.cards = (target.cards || []).concat(['GUARD_MARK']);
      localStorage.setItem('xuzika-v1', JSON.stringify(raw));   /* 本页自己写，不会给自己派 storage 事件 */
      /* 模拟「新开/被唤醒的空内存」：消息、字卡、信全空 */
      XZ.data.chats = {};
      (XZ.data.groups || []).forEach(function(g){ g.cards = []; });
      XZ.data.letters = [];
      var okk = XZ.flush();
      var after = JSON.parse(localStorage.getItem('xuzika-v1'));
      var diskHas = false, memHas = false;
      (after.groups || []).forEach(function(x){ if (x && x.id === ${JSON.stringify(gidA)} && (x.cards||[]).indexOf('GUARD_MARK') >= 0) diskHas = true; });
      (XZ.data.groups || []).forEach(function(x){ if (x && x.id === ${JSON.stringify(gidA)} && (x.cards||[]).indexOf('GUARD_MARK') >= 0) memHas = true; });
      return { ok: okk, diskHas: diskHas, memHas: memHas };
    })()`);
    ok('[B] 空内存落盘时被闸住：盘上的内容还在', !!(b1.v && b1.v.diskHas), b1.v);
    ok('[B] 同时把别人那份认领回来', !!(b1.v && b1.v.ok === true && b1.v.memHas), b1.v);
    console.log('  [B]后 rev=' + (await ev(sa, 'XZ.data.rev||0')).v);

    /* ---------- C：坏档留底 ---------- */
    const BROKEN = '{"me":{"name":"没写完';
    await ev(sa, `localStorage.setItem('xuzika-v1', ${JSON.stringify(BROKEN)})`);
    await sa('Page.reload');
    ok('[C] 重开后 app 照旧起来', await waitReady(sa));
    await sleep(500);
    const c1 = await ev(sa, `(function(){
      var bad = localStorage.getItem('xuzika-v1-bad');
      var main = localStorage.getItem('xuzika-v1');
      var parseable = true;
      try { JSON.parse(main); } catch (e) { parseable = false; }
      return { bad: bad, badSame: bad === ${JSON.stringify(BROKEN)}, parseable: parseable, me: !!(XZ.data && XZ.data.me) };
    })()`);
    ok('[C] 读不出来的旧档抄进了 xuzika-v1-bad', !!(c1.v && c1.v.badSame), c1.v && { len: c1.v.bad && c1.v.bad.length });
    ok('[C] 主档已被正常档接手（可解析）', !!(c1.v && c1.v.parseable && c1.v.me), c1.v && c1.v.parseable);
    /* 坏档在「查看存储」里有出口（不然只有开控制台才捞得回来） */
    await ev(sa, `(function(){ XZ.openStorage(); return 1; })()`);
    await sleep(500);
    const c2 = await ev(sa, `(function(){
      var card = document.querySelector('#svBadCard');
      var btn = document.querySelector('#svBadSave');
      return {
        card: !!card, shown: !!(card && card.style.display !== 'none'),
        btn: !!btn, same: XZ.badArchive() === ${JSON.stringify(BROKEN)}
      };
    })()`);
    ok('[C] 「查看存储」里那张坏档卡露出来并带导出钮',
      !!(c2.v && c2.v.card && c2.v.shown && c2.v.btn && c2.v.same), c2.v);

    /* ---------- D：快照 ---------- */
    const SNAP = 'SNAP_MARK_' + Date.now();
    console.log('  [D]前 rev=' + (await ev(sa, 'XZ.data.rev||0')).v + ' dirty=' + (await ev(sa, 'XZ.snapDirty()')).v);
    const d1 = await ev(sa, `(function(){
      var g = XZ.newGroup({ name: '量具组D', category: '主字卡' });
      var gid = g && g.id;
      var n = XZ.addCards(gid, ['${SNAP}']);
      var okk = XZ.flush();
      var before = XZ.snapDirty();
      XZ.snapSoon(30);
      return { n: n, ok: okk, before: before };
    })()`);
    ok('[D] 字卡改完标记「快照欠一份」', !!(d1.v && d1.v.before === true), d1.v);
    /* 临时诊断：高频采样 rev / snapDirty，找多出来的那拍写 */
    const dhist = await ev(sa, `(new Promise(function(res){
      var out=[], n=0, iv=setInterval(function(){
        out.push((n*50)+'ms r'+(XZ.data.rev||0)+(XZ.snapDirty()?'D':'-'));
        if(++n>=14){clearInterval(iv);res(JSON.stringify(out.join(' | ')));}
      },50);
    }))`);
    console.log('  [D] 时间线: ' + dhist);
    await sleep(600);
    const d2 = await ev(sa, `(async function(){
      var keys = ['xzsnap-a','xzsnap-b','xzsnap-c'], best = null;
      for (var i = 0; i < keys.length; i++) {
        var v = await XZ.idbGet(keys[i]);
        if (!v) continue;
        var o = null; try { o = (typeof v === 'string') ? JSON.parse(v) : v; } catch (e) { continue; }
        if (!o || !o.t) continue;
        if (!best || o.t > best.t) best = o;
      }
      var hit = false;
      if (best && best.raw) hit = best.raw.indexOf('${SNAP}') >= 0;
      return { has: !!best, hit: hit, dirty: XZ.snapDirty() };
    })()`);
    ok('[D] 30ms 后快照里已经有这句新字卡', !!(d2.v && d2.v.hit), d2.v);

    const d3 = await ev(sa, `(new Promise(function(res){
      var r = XZ.snapSave(), n = 0;
      (function poll(){
        if (!XZ.snapDirty() || ++n > 40) return res({ r: r, dirty: XZ.snapDirty(), n: n });
        setTimeout(poll, 50);
      })();
    }))`);
    ok('[D] 手滚快照可用、滚完当场清掉「欠一份」（关页/切后台走的就是这一口）',
      !!(d3.v && d3.v.r === true && d3.v.dirty === false), d3.v);

    /* ---------- E：待写钟真的被撤掉（flush 之后不许再偷偷写一次） ---------- */
    const e1 = await ev(sa, `(function(){
      XZ.data.me.name = '待写钟_' + Date.now();
      XZ.save();                       /* 挂一枚 120ms 的待写钟 */
      var had = XZ.savePending();
      XZ.flush();                      /* 立刻写掉，并应把钟撤掉 */
      return { had: had, pendingAfter: XZ.savePending(), rev: (XZ.data.rev || 0) };
    })()`);
    ok('[E] flush 之后不再挂待写钟', !!(e1.v && e1.v.had === true && e1.v.pendingAfter === false), e1.v);
    await sleep(450);
    const e2 = await ev(sa, `(function(){ return { rev: (XZ.data.rev || 0) }; })()`);
    ok('[E] 等过一个防抖周期也没有第二次写（rev 不白涨）',
      !!(e1.v && e2.v && e2.v.rev === e1.v.rev), { after: e1.v && e1.v.rev, later: e2.v && e2.v.rev });
    const e3 = await ev(sa, `(function(){
      XZ.save();
      var had = XZ.savePending();
      XZ.cancelSave();
      return { had: had, pending: XZ.savePending(), rev: (XZ.data.rev || 0) };
    })()`);
    await sleep(450);
    const e4 = await ev(sa, `(function(){ return { rev: (XZ.data.rev || 0) }; })()`);
    ok('[E] cancelSave 真拦住了（导入/清空后的旧内存不会自己写回去）',
      !!(e3.v && e3.v.had === true && e3.v.pending === false && e4.v && e4.v.rev === e3.v.rev),
      { before: e3.v, after: e4.v });

    /* ---------- F：刚落过盘就复用那一份正本，不再整份序列化 ---------- */
    ok('[静态] 有复用口 reusableRaw', /function reusableRaw\s*\(/.test(core));
    ok('[静态] 每次 XZ.save() 都推进 editSeq', /XZ\.save = function \(\) \{[\s\S]{0,120}editSeq\+\+/.test(core));
    await ev(sa, `(function(){
      var n = 0, raw = JSON.stringify;
      JSON.stringify = function (v) { if (v === XZ.data) n++; return raw.apply(JSON, arguments); };
      window.__jsN = function () { return n; };
    })()`);
    await ev(sa, `XZ.flushWait()`);
    const f1 = await ev(sa, `(function(){
      var n0 = window.__jsN(); XZ.snapSave();
      return { delta: window.__jsN() - n0, dirty: XZ.snapDirty() };
    })()`);
    ok('[F] 刚落过盘再滚快照：不再序列化整份档', !!(f1.v && f1.v.delta === 0), f1.v);
    const f2 = await ev(sa, `(function(){
      XZ.data.me.name = '复用_' + Date.now();
      XZ.save();                       /* 有未落盘改动：缓存必须失效 */
      var n0 = window.__jsN(); XZ.snapSave();
      return { delta: window.__jsN() - n0, pending: XZ.savePending() };
    })()`);
    ok('[F] 有未落盘改动时必回落整份序列化（不拿旧串冒充）',
      !!(f2.v && f2.v.delta >= 1), f2.v);
    await ev(sa, `XZ.flushWait()`);
    const f3 = await ev(sa, `(function(){
      var n0 = window.__jsN(); XZ.snapSave();
      return { delta: window.__jsN() - n0 };
    })()`);
    ok('[F] 落完盘又能复用（delta=0）', !!(f3.v && f3.v.delta === 0), f3.v);
  } catch (e) {
    fail++; console.log('  ✗ 量具异常: ' + (e && (e.stack || e.message)));
  } finally {
    sockets.forEach(ws => { try { ws.close(); } catch (e) {} });
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(300);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(0);
  }
})();
