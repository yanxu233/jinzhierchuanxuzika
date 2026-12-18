/* 序字卡 · 存档正本搬进 IndexedDB（2026-12-02）
   用户：「要根治得把老消息/老信分卷搬进 IndexedDB？我本来就是要 IndexedDB」。
   病根：整份存档只有一只 localStorage 键，浏览器给每 origin 的 localStorage 只有 ~10MB
   （量具 _scratch/probe_store_full_apk.cjs 量到 9.94~10.0MB），聊天与信件又是「一条不删」。
   口径（已与用户确认）：整份存档进 IDB；localStorage 只在小档时留一份完整副本
   （老版本、量具、回退读它），装不下就摘掉、只留 IDB 正本 + 一枚刻度。

   本支守这些事：
     A 源码：新库/新键/回读核对/启动先 hydrate/xz-boot 两处读/清空与导入接线/镜像封顶
     B 小档：镜像照旧写（兼容），IDB 也有；刷新后消息还在
     C 大档：撑过镜像上限 → 镜像摘掉、IDB 有；**刷新后一条不少**（纯 IDB 启动）
     D 大档再发一条 → 刷新仍在（覆盖写）
     E 导入一份档（rev 要压过本机）→ 刷新后生效
     F 全部清空 → 正本、镜像、刻度都空
     G 反例：存档库打不开 → 仍能起、仍写镜像（完全退回旧行为）
   用法：node tools/_smoke_idb_archive.cjs
   端口：8893（自起 python -m http.server） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8893, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-idbarch-' + Date.now());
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
  let id = 0; const waits = new Map(); const errs = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails || {};
      errs.push(String((d.exception && d.exception.description) || d.text || ''));
    }
  };
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
  send.errs = errs;
  return send;
}

(async () => {
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const archSrc = fs.readFileSync(path.join(ROOT, 'js/archive-idb.js'), 'utf8');
  const bootSrc = fs.readFileSync(path.join(ROOT, 'js/boot.js'), 'utf8');
  const mmSrc = fs.readFileSync(path.join(ROOT, 'js/minimax.js'), 'utf8');
  const idxSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  console.log('[A] 源码口径');
  ok('新库/仓/键就位', /indexedDB\.open\(DB, 1\)/.test(archSrc) && /var DB = 'xuzika-archive'/.test(archSrc) &&
    /var STORE = 'archive'/.test(archSrc) && /var REC = 'xzarch'/.test(archSrc));
  ok('写后回读核对（rev 与 raw 逐字对上才算写成）',
    /writeOnce\(rec\)\.then\(function \(\) \{\s*return XZ\.archGet\(\);/.test(archSrc) && /存档回读不一致/.test(archSrc));
  ok('启动先 hydrate 再挂视图', /XZ\.load\(\);/.test(appSrc) && /XZ\.hydrate/.test(appSrc) && /bootAfterLoad/.test(appSrc));
  ok('core 有 hydrate / archMeta', /XZ\.hydrate = function/.test(coreSrc) && /XZ\.archMeta = function/.test(coreSrc));
  ok('镜像封顶 + 摘镜像在 IDB 落地之后', /var MIRROR_MAX = 1600000/.test(coreSrc) &&
    /function archLanded/.test(coreSrc) && /mirrorDrop\(\)/.test(coreSrc));
  ok('清空连正本一起清', /archClear\(\)/.test(appSrc) && /removeItem\('xuzika-v1-meta'\)/.test(appSrc));
  ok('导入先写 IDB 且 rev 压过本机', /XZ\.archPut\(rawText, raw\.rev, raw\.savedAt\)/.test(appSrc) &&
    /raw\.rev = Math\.max\(curRev/.test(appSrc));
  ok('开屏两处先读 xz-boot', /BOOT_KEY = 'xz-boot'/.test(bootSrc) && /xz-boot/.test(mmSrc));
  ok('新脚本进了壳清单', /js\/archive-idb\.js/.test(idxSrc) && /\.\/js\/archive-idb\.js/.test(swSrc));
  ok('反向 · 旧口径（只写 localStorage）已不是唯一一路', /localStorage\.setItem\(KEY, rawJson\)/.test(code(coreSrc)) &&
    /archPut\(rawJson, putRev, putAt\)/.test(coreSrc));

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
    await sleep(2200);
    const list = await getJSON('/json/list');
    const page = (list || []).filter(t => t.type === 'page' && /index\.html/.test(t.url || ''))[0];
    if (!page) throw new Error('页面没开出来');
    const ws = await connect(page.webSocketDebuggerUrl); sockets.push(ws);
    const send = mk(ws);
    await send('Runtime.enable');
    const errs = send.errs;
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      const ex = r.result && r.result.exceptionDetails;
      if (ex) { errs.push((ex.exception && ex.exception.description) || ex.text); return undefined; }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const ready = async () => {
      for (let i = 0; i < 80; i++) {
        if (await ev('!!(window.XZ && XZ.data && XZ.contacts && document.querySelector(".view"))') === true) return true;
        await sleep(150);
      }
      return false;
    };
    const nav = async (q) => {
      await send('Page.navigate', { url: BASE + '?t=' + Date.now() + (q || '') });
      await sleep(300);
      return ready();
    };
    ok('[0] 首屏起得来', await ready());

    /* ---------- B 小档：镜像与 IDB 都有 ---------- */
    console.log('\n[B] 小档');
    const b = await ev(`(function(){
      XZ.push('me', '小档记号B', {}, XZ.contactId());
      var okk = XZ.flush();
      var mirror = localStorage.getItem('xuzika-v1') || '';
      return { ok: okk, mirror: mirror.indexOf('小档记号B') >= 0, bad: XZ.saveBad() };
    })()`);
    ok('[B] 小档落盘成功', b && b.ok !== false && b.bad === false, b);
    ok('[B] 镜像照旧有这条（老版本/量具读它）', b && b.mirror === true, b);
    const bIdb = await ev(`(function(){
      return XZ.archGet().then(function(o){ return o ? { rev: o.rev, has: o.raw.indexOf('小档记号B') >= 0, bytes: o.raw.length } : null; });
    })()`);
    ok('[B] 正本里也有这条', bIdb && bIdb.has === true, bIdb);

    /* ---------- C 大档：镜像摘掉、纯 IDB 启动 ---------- */
    console.log('\n[C] 大档');
    const big = await ev(`(function(){
      var msgs = XZ.chat().msgs;
      var text = '压测长消息——' + new Array(301).join('字');
      for (var i = 0; i < 6000; i++) msgs.push({ id: 'big-' + i, from: 'me', text: text, t: Date.now() - (6000 - i) * 1000 });
      msgs.push({ id: 'big-last', from: 'me', text: '大档最后一条C', t: Date.now() });
      var okk = XZ.flush();
      return { n: msgs.length, ok: okk };
    })()`);
    ok('[C] 大档写盘成功', big && big.ok !== false, big && big.ok);
    let bigState = null;
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      bigState = await ev(`(function(){
        return XZ.archGet().then(function(o){
          return { mirror: !!localStorage.getItem('xuzika-v1'), bytes: o ? o.raw.length : 0,
                   hasLast: !!(o && o.raw.indexOf('大档最后一条C') >= 0),
                   meta: (function(){ try { return JSON.parse(localStorage.getItem('xuzika-v1-meta')||'null'); } catch(e){ return null; } })() };
        });
      })()`);
      if (bigState && !bigState.mirror && bigState.hasLast) break;
    }
    ok('[C] 正本里有大档那一条', bigState && bigState.hasLast === true, bigState && bigState.bytes);
    ok('[C] 超过镜像上限后镜像被摘掉（那 10MB 的桶让出来）', bigState && bigState.mirror === false, bigState);
    ok('[C] 刻度写上了（mirror:0 + 字节数）', bigState && bigState.meta && bigState.meta.mirror === 0 && bigState.meta.bytes > 1600000, bigState && bigState.meta);
    ok('[C] 刷新后纯 IDB 启动还完整',
      await nav() && (await ev(`(function(){
        var msgs = (XZ.data.chats[XZ.contactId()] || {}).msgs || [];
        var last = msgs[msgs.length - 1] || {};
        return msgs.length > 5900 && last.text === '大档最后一条C' && !localStorage.getItem('xuzika-v1');
      })()`)) === true);

    /* ---------- D 大档再发一条 ---------- */
    console.log('\n[D] 大档续写');
    await ev(`(function(){ XZ.push('me', '大档续写D', {}, XZ.contactId()); XZ.flush(); return 1; })()`);
    let dState = null;
    for (let i = 0; i < 40; i++) {
      await sleep(150);
      dState = await ev(`(function(){ return XZ.archGet().then(function(o){ return o ? o.raw.indexOf('大档续写D') >= 0 : false; }); })()`);
      if (dState) break;
    }
    ok('[D] 续写进了正本', dState === true);
    ok('[D] 刷新后还在', await nav() && (await ev(`(function(){
      var msgs = (XZ.data.chats[XZ.contactId()] || {}).msgs || [];
      return msgs.length && msgs[msgs.length - 1].text === '大档续写D';
    })()`)) === true);

    /* ---------- E 导入（rev 要压过本机） ---------- */
    console.log('\n[E] 导入');
    const imp = await ev(`(function(){
      var obj = JSON.parse(JSON.stringify(XZ.data));
      obj.rev = 1; obj.savedAt = 1;             /* 故意拿一份「很旧」的档来导 */
      obj.settings = obj.settings || {};
      obj.settings.theme = 'night';
      obj.contacts[0].name = '导入记号E';
      obj.chats = {};                           /* 别把 6000 条压测消息带进导入包 */
      var f = new File([JSON.stringify(obj)], 'import.json', { type: 'application/json' });
      var dt = new DataTransfer(); dt.items.add(f);
      XZ.openImportData();
      var inp = document.getElementById('imFile');
      if (!inp) return { err: '没有导入框' };
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change'));
      return { ok: 1 };
    })()`);
    ok('[E] 导入框接得住文件', imp && imp.ok === 1, imp);
    await sleep(2500);
    ok('[E] 刷新后导入生效（rev 压过本机，没被旧正本盖回去）', await ready() &&
      (await ev(`(function(){ return (XZ.data.contacts[0] || {}).name === '导入记号E' && XZ.data.settings.theme === 'night'; })()`)) === true,
      await ev(`(function(){ return [(XZ.data.contacts[0]||{}).name, XZ.data.settings.theme, XZ.data.rev]; })()`));

    /* ---------- F 全部清空 ---------- */
    console.log('\n[F] 全部清空');
    await ev(`(function(){ XZ.confirm = function(){ return Promise.resolve(true); }; XZ.wipeAllData(); return 1; })()`);
    await sleep(2200);
    await ready();
    const f = await ev(`(function(){
      return XZ.archGet().then(function(o){
        var raw = o ? o.raw : '';
        var picked = {};
        try {
          var j = JSON.parse(raw);
          var msgs = 0;
          Object.keys(j.chats || {}).forEach(function (k) { msgs += (((j.chats[k] || {}).msgs) || []).length; });
          picked = { name: ((j.contacts || [])[0] || {}).name, msgs: msgs, letters: (j.letters || []).length };
        } catch (e) {}
        /* 清空之后 boot 还会把「出厂空档」写回去（与旧行为一致），所以别断言「库是空的」；
           要断言的是：旧账一条都没剩。 */
        return { bytes: raw.length, junk: raw.indexOf('导入记号E') >= 0 || raw.indexOf('大档最后一条C') >= 0, picked: picked };
      });
    })()`);
    ok('[F] 正本里旧账全没了', f && f.junk === false, f && f.bytes);
    ok('[F] 清空后是出厂空档（没有消息与信件）', f && f.picked && f.picked.msgs === 0 && f.picked.letters === 0, f && f.picked);

    /* ---------- G 反例：存档库打不开 ---------- */
    console.log('\n[G] 反例 · 正本库打不开');
    await ev(`(function(){
      var open = indexedDB.open.bind(indexedDB);
      indexedDB.open = function(name){
        if (String(name) === 'xuzika-archive') throw new Error('打不开');
        return open.apply(indexedDB, arguments);
      };
      XZ.data.contacts[0].name = '反例记号G';
      XZ.flush();
      return 1;
    })()`);
    await sleep(400);
    const g = await ev(`(function(){
      var raw = localStorage.getItem('xuzika-v1') || '';
      var bad = XZ.saveBad();
      return { mirror: raw.indexOf('反例记号G') >= 0, bad: bad };
    })()`);
    ok('[G] 正本不可用时退回镜像（不丢账、不谎报）', g && g.mirror === true && g.bad === false, g);
    ok('[G] 页面没崩', errs.length === 0, errs.slice(0, 3).join(' | '));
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
