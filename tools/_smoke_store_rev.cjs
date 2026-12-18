/* 序字卡 · 存档「谁新」与空档兜底 量具（2026-12-01 晚）
   用户实报（Nova 13 · Edge，别的机型也有）：设好字卡库之后，有几率一切重置回初始、
   数据全清。上一轮只堵住了「空内存盖有内容的盘」；实抓发现**旧页只要攒过一句话**
   （weight>0），那道闸就不认它——冻结唤醒漏掉 storage 事件时，它照样把自己那份旧档
   整份写回，新页刚建的一整本字卡当场消失（_scratch/xz_stale_overwrite_probe.cjs）。

   本支守六件事（源码 + 运行期两段，自起 8933）：
     A 存档带写次序号 rev / savedAt：比盘上小就认领，不比重量，旧页盖不掉新页
     B 正常落盘 rev 递增、刷新后 rev 与字卡都还在
     C 旧页（冻结漏事件）落盘 → 盘上新页的字卡还在，旧页内存也认领过来
     D 开局主档是空的：快照没问完之前**不许**把出厂空档写回主档；答完才放行
     E 「清除全部数据」的墓碑：另一页内存比墓碑旧就不许写回去（不撤销清空）
     F 外部 clear()：内存里还有账就当场写回（清站点数据那一类操作救得回来）
   用法：node tools/_smoke_store_rev.cjs   （SHOT=1 不落图，本支不截图） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8933, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-storerev-' + Date.now());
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
  return (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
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
    ok('[静态] 有 rev 读法 / savedAt 读法', /function revOf\(d\)/.test(core) && /function savedAtOf\(d\)/.test(core));
    ok('[静态] 写前比「谁新」用 diskIsNewer(diskObj, d)', /diskIsNewer\(diskObj, d\)/.test(core));
    ok('[静态] 落盘时 rev+1 且有失败还原', /d\.rev = prevRev \+ 1/.test(core) && /d\.rev = prevRev;/.test(core));
    ok('[静态] load 接回 rev / savedAt（漏了＝每次刷新归零）', /d\.rev = revOf\(raw\)/.test(core) && /d\.savedAt = savedAtOf\(raw\)/.test(core));
    ok('[静态] 有「空档先别写回主档」的闸 snapHold', /var snapHold = false/.test(core) && /snapHold && archiveWeight\(d\) === 0/.test(core));
    ok('[静态] 快照答完要放开闸（XZ.snapResolved）', /XZ\.snapResolved = function/.test(core));
    ok('[静态] 开屏问句两路都调 snapResolved', /XZ\.snapResolved\(true\)/.test(appjs));
    ok('[静态] 「全部清空」先留墓碑再删键', /XZ\.markWiped/.test(appjs) && appjs.indexOf('XZ.markWiped') < appjs.indexOf("removeItem('xuzika-v1')"));
    ok('[静态] storage 里接住了「整个人被 clear()」', /e\.key === null/.test(core));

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
    await bsend('Target.createTarget', { url: BASE });
    await sleep(2600);

    const list = await getJSON('/json/list');
    const pages = (list || []).filter(t => t.type === 'page' && /index\.html/.test(t.url || ''));
    ok('[0] 两个页面都挂着', pages.length >= 2, pages.length);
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
    const ready = async (send) => {
      for (let i = 0; i < 80; i++) {
        const r = await ev(send, '!!(window.XZ && XZ.data && XZ.newGroup)');
        if (r.v) return true;
        await sleep(200);
      }
      return false;
    };
    ok('[0] A 页就绪', await ready(sa));
    ok('[0] B 页就绪', await ready(sb));

    /* ---------- B：正常落盘 rev 递增 + 刷新后还在 ---------- */
    const b0 = await ev(sa, `(function(){
      var g = XZ.newGroup({ name: 'REV组', category: '主字卡' });
      XZ.addCards(g.id, ['REV_CARD']);
      XZ.flush();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      return { rev: raw.rev, at: raw.savedAt, gid: g.id };
    })()`);
    ok('[B] 落盘后存档里有 rev（>=1）与 savedAt', !!(b0.v && b0.v.rev >= 1 && b0.v.at > 0), b0.v);
    const revBefore = (b0.v && b0.v.rev) || 0;
    await sa('Page.reload');
    ok('[B] 重开后照旧起得来', await ready(sa));
    await sleep(700);
    const b1 = await ev(sa, `(function(){
      var hit = false;
      (XZ.data.groups || []).forEach(function(x){ if ((x.cards||[]).indexOf('REV_CARD') >= 0) hit = true; });
      return { hit: hit, rev: XZ.data.rev, at: XZ.data.savedAt };
    })()`);
    ok('[B] 刷新后字卡还在、rev 从盘上接回来', !!(b1.v && b1.v.hit), b1.v);
    ok('[B] rev 没有归零（接回的是盘上那一枚）', !!(b1.v && b1.v.rev >= revBefore), b1.v && { rev: b1.v.rev, was: revBefore });

    /* ---------- C：旧页（冻结漏事件）落盘 ---------- */
    /* A 先攒「旧内容」，再让认领在 storage 事件那一拍失效（落盘那一拍才放行） */
    const c0 = await ev(sa, `(function(){
      XZ.push(XZ.contactId(), { from: 'ta', text: 'OLD_PAGE_MSG' });
      XZ.flush();
      window.__realAdopt = XZ.adoptStored;
      window.__adoptGate = false;
      XZ.adoptStored = function(){ return window.__adoptGate ? window.__realAdopt() : false; };
      return { rev: XZ.data.rev };
    })()`);
    ok('[C] 旧页准备完毕（有一句话、rev 记下了）', !!(c0.v && c0.v.rev >= 1), c0.v);
    const c1 = await ev(sb, `(function(){
      var g = XZ.newGroup({ name: 'C组', category: '主字卡' });
      var n = XZ.addCards(g.id, ['C_CARD_1','C_CARD_2']);
      XZ.flush();
      return { gid: g.id, n: n, rev: XZ.data.rev };
    })()`);
    ok('[C] 新页写进一本新组', !!(c1.v && c1.v.n === 2), c1.v);
    await sleep(500);
    const c2 = await ev(sa, `(function(){
      var pre = false;
      (XZ.data.groups || []).forEach(function(x){ if ((x.cards||[]).indexOf('C_CARD_1') >= 0) pre = true; });
      return { staleMem: !pre };
    })()`);
    ok('[C] 旧页还没认领（内存是旧的，模拟冻结页）', !!(c2.v && c2.v.staleMem), c2.v);
    const c3 = await ev(sa, `(function(){
      window.__adoptGate = true;         /* 落盘这一拍醒过来 */
      XZ.touch();
      XZ.flush();
      XZ.adoptStored = window.__realAdopt;
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      var diskHas = false;
      (raw.groups || []).forEach(function(x){ if ((x.cards||[]).indexOf('C_CARD_1') >= 0) diskHas = true; });
      var memHas = false;
      (XZ.data.groups || []).forEach(function(x){ if ((x.cards||[]).indexOf('C_CARD_1') >= 0) memHas = true; });
      return { diskHas: diskHas, memHas: memHas, rev: raw.rev };
    })()`);
    ok('[C] 旧页落盘后，盘上新页的字卡还在（以前会整份盖掉）', !!(c3.v && c3.v.diskHas), c3.v);
    ok('[C] 旧页自己那份也认领成了新的', !!(c3.v && c3.v.memHas), c3.v);

    /* ---------- F：外部 clear() → 内存写回 ---------- */
    await ev(sb, `(function(){ localStorage.clear(); return { cleared: 1 }; })()`);
    await sleep(400);
    const f0 = await ev(sa, `(function(){
      var n = 0;
      Object.keys(XZ.data.chats || {}).forEach(function(k){ var m = XZ.data.chats[k] && XZ.data.chats[k].msgs; if (m) n += m.length; });
      (XZ.data.groups || []).forEach(function(g){ n += (g.cards||[]).length; });
      return { weight: n, hold: XZ.snapHold ? XZ.snapHold() : null, bad: XZ.saveBad() };
    })()`);
    ok('[F·摸底] A 页内存里还有账、写闸是开的', !!(f0.v && f0.v.weight > 0 && f0.v.hold === false), f0.v);
    const f1 = await ev(sa, `(function(){
      var raw = localStorage.getItem('xuzika-v1');
      var has = false;
      try { var o = JSON.parse(raw); has = !!(o && (o.groups || []).length); } catch (e) {}
      return { back: !!raw, hasGroups: has };
    })()`);
    ok('[F] 被人整站 clear() 之后，内存里的账当场写回去', !!(f1.v && f1.v.back && f1.v.hasGroups), f1.v);

    /* ---------- E：清空墓碑（另一页不许把清空撤销） ---------- */
    const e0 = await ev(sa, `(function(){
      XZ.push(XZ.contactId(), { from: 'me', text: 'BEFORE_WIPE' });
      XZ.flush();
      var raw = JSON.parse(localStorage.getItem('xuzika-v1'));
      return { at: raw.savedAt };
    })()`);
    await sleep(60);
    await ev(sb, `(function(){
      XZ.markWiped();
      localStorage.removeItem('xuzika-v1');
      return { ok: true };
    })()`);
    await sleep(120);
    /* A 用「墓碑之后」的时间写一次：不该把旧账顶回去 */
    const e1 = await ev(sa, `(function(){
      if (window.__realAdopt) XZ.adoptStored = window.__realAdopt;
      var okk = XZ.flush();
      var raw = localStorage.getItem('xuzika-v1');
      return { ok: okk, resurrected: !!(raw && raw.indexOf('BEFORE_WIPE') >= 0) };
    })()`);
    ok('[E] 清空之后，另一页的旧账没有把主档顶回来', !!(e1.v && e1.v.resurrected === false), e1.v);

    /* ---------- D：开局没主档 → 快照问完之前不写空档 ---------- */
    /* 先把 A 页关掉：不然它看到主档被删会把内存里的账写回去（那是它的本分），
       这里要的是「真的什么都没有」的开局。 */
    try { await bsend('Target.closeTarget', { targetId: pages[0].id }); } catch (e) {}
    await sleep(500);
    const d0 = await ev(sb, `(async function(){
      /* 造一份「有内容」的快照，再把主档删掉，然后重开 */
      XZ.newGroup({ name: '快照组', category: '主字卡' });
      XZ.addCards(XZ.groups()[XZ.groups().length-1].id, ['SNAP_RICH']);
      XZ.flush();
      XZ.snapSave();
      await new Promise(function(r){ setTimeout(r, 260); });
      /* 2026-12-02：正本搬进 IndexedDB 了，「存档没了」要连正本一起清——
         只删 localStorage 那只镜像，hydrate 会把 IDB 里的正本接回来，这一局就不成立了。 */
      localStorage.removeItem('xuzika-v1');
      localStorage.removeItem('xuzika-v1-meta');
      localStorage.removeItem('xz-boot');
      return XZ.archClear().then(function () { return { snap: 'ok', left: localStorage.getItem('xuzika-v1') }; });
    })()`);
    ok('[D] 造好一份有内容的快照并删掉主档', !!d0.v, d0.v);
    await sb('Page.reload');
    ok('[D] 空档重开后照旧起得来', await ready(sb));
    await sleep(1800);
    const d1 = await ev(sb, `(function(){
      var raw = localStorage.getItem('xuzika-v1');
      return { hold: XZ.snapHold ? XZ.snapHold() : null, key: raw };
    })()`);
    ok('[D] 开局是空档时写闸是按住状态', !!(d1.v && d1.v.hold === true), d1.v && { hold: d1.v.hold });
    const d2 = await ev(sb, `(function(){ XZ.flush(); return { key: localStorage.getItem('xuzika-v1') }; })()`);
    ok('[D] 快照没答之前不许把出厂空档写回主档（回答的路才留得住）',
      !!(d2.v && d2.v.key === null), d2.v && { key: d2.v.key === null ? 'null' : 'len:' + (d2.v.key || '').length });
    const d3 = await ev(sb, `(function(){
      XZ.snapResolved(false);
      XZ.flush();
      var raw = localStorage.getItem('xuzika-v1');
      return { hold: XZ.snapHold(), len: (raw || '').length };
    })()`);
    ok('[D] 答完（不要）就放开闸，照常落盘', !!(d3.v && d3.v.hold === false && d3.v.len > 10), d3.v);

    const errs = await ev(sb, 'window.__xzErrs ? window.__xzErrs.length : 0');
    ok('[X] 零未处理异常', !(errs.v > 0), errs.v);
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
