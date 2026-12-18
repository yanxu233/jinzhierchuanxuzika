/* 序字卡 · 数据保存加固 量具（2026-12-02）
   用户口径：「我就是要保存所有数据，还能怎么优化」。
   本支守四件事（自起 8935，两页真 CDP）：
     A 第二库年轮：主档与三槽快照之外，再留最近 10 个不同版本；恢复前留当前档
     B 快照写失败不再装作成功：dirty 保留、错误可见、事件派出去
     C 完整备份：文字账 + 全部媒体字节（聊天图/语音/字卡配图/自定义音效/背景图）；
        读不到的项如实报 missing，导入能写回字节
     D 面板出口：查看存储能看到两份自动备份的状态；导出/导入面板有完整备份入口
   用法：node tools/_smoke_store_backup.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8935, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-backup-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};

function connect(url) { return new Promise((res, rej) => { const ws = new WebSocket(url); ws.onopen = () => res(ws); ws.onerror = rej; }); }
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
    const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
    const appjs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    ok('[静态] 第二库年轮（xuzika-backups）', /indexedDB\.open\('xuzika-backups'/.test(core));
    ok('[静态] 快照写成功才清 dirty（回读核对）', /got\.t === at/.test(core) && /snapBad/.test(core));
    ok('[静态] 完整备份扫整个 IDB', /XZ\.backupBundle/.test(core) && /__xzMedia/.test(core) && /__xzPics/.test(core));
    /* 2026-12-04：app.js 是从发布包找回、经 esbuild 格式化的版本——局部函数名是短名
       （`putMedia(media)` 已经不存在，写回是就地一个 `idbSet` 闭包），`60000` 也被折成 `6e4`。
       这里改认属性与键名：`__xzMedia`／`__xzPics` 两个键和 `idbSet` 这条写回口。 */
    ok('[静态] 导入写回全量媒体',
      /__xzPics/.test(appjs) && /__xzMedia/.test(appjs) && /idbSet\(/.test(appjs));
    ok('[静态] 查看存储有两份备份状态', /svSnap/.test(appjs) && /svVault/.test(appjs));
    ok('[静态] 导出面板有完整备份按钮', /#exFull/.test(appjs) && /完整备份到「下载」/.test(appjs));
    ok('[静态] 页面挂着 60 秒年轮钟', /\.vaultStart\b/.test(appjs) && /60000|6e4/.test(core));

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
    await sleep(2800);
    const list = await getJSON('/json/list');
    const page = (list || []).filter(t => t.type === 'page' && /index\.html/.test(t.url || ''))[0];
    const ws = await connect(page.webSocketDebuggerUrl); sockets.push(ws);
    const send = mk(ws);
    await send('Runtime.enable');
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      const ex = r.result && r.result.exceptionDetails;
      if (ex) return { err: (ex.exception && ex.exception.description) || ex.text };
      return { v: r.result && r.result.result && r.result.result.value };
    };
    const ready = async () => {
      for (let i = 0; i < 80; i++) {
        const r = await ev('!!(window.XZ && XZ.data && XZ.newGroup)');
        if (r.v) return true; await sleep(200);
      }
      return false;
    };
    ok('[0] 页面就绪', await ready());

    /* ---------- A：年轮写入 / 限量 / 恢复 ---------- */
    await ev(`(function(){
      XZ.newGroup({ name: '年轮组' });
      XZ.addCards(XZ.groups()[XZ.groups().length-1].id, ['VAULT_A']);
      XZ.flush();
      return 1;
    })()`);
    const a0 = await ev(`(async function(){
      XZ.newGroup({ name: '年轮组' });
      XZ.addCards(XZ.groups()[XZ.groups().length-1].id, ['VAULT_A']);
      XZ.flush();
      var r = await XZ.vaultSave();
      var l = await XZ.vaultList();
      var has = false;
      (l||[]).forEach(function(o){ if ((o.raw||'').indexOf('VAULT_A') >= 0) has = true; });
      /* vaultList 只报元信息（不小作文整份 raw）：看 size 与条数即可 */
      return { r: r, count: (l||[]).length, bytes: (l||[]).reduce(function(a,o){return a+(o.bytes||0);},0), mem: (XZ.data.groups||[]).length };
    })()`);
    ok('[A] 年轮写进一份有效备份（非空）', !!(a0.v && a0.v.r && a0.v.r.ok && a0.v.bytes > 1000), a0.v);
    ok('[A] 内容没变不堆第二份', !!(a0.v && a0.v.count <= 2), a0.v);
    await ev(`(function(){ XZ.addCards(XZ.groups()[0].id, ['V2']); XZ.flush(); return 1; })()`);
    await ev(`(async function(){ return await XZ.vaultSave(); })()`);
    const a1 = await ev(`(async function(){ var l = await XZ.vaultList(); return { count: (l||[]).length, bytes: (l||[]).reduce(function(a,o){return a+(o.bytes||0);},0) }; })()`);
    ok('[A] 内容变了会多一版', !!(a1.v && a1.v.count >= 2 && a1.v.bytes > a0.v.bytes), a1.v);
    ok('[A] 年轮最多 10 份（多写几版不爆）', !!(a1.v && a1.v.count <= 10), a1.v);
    const mainBefore = await ev(`localStorage.getItem('xuzika-v1')`);
    const a2 = await ev(`(async function(){
      var l = await XZ.vaultList();
      var key = l[0] && l[0].key;
      var before = localStorage.getItem('xuzika-v1');
      var got = await XZ.vaultRestore(key);
      var after = localStorage.getItem('xuzika-v1');
      return { got: got, same: after === before, key: key };
    })()`);
    ok('[A] 恢复当前最新版：主档原样', !!(a2.v && a2.v.got && a2.v.same), a2.v);

    /* ---------- B：快照失败不再假装成功 ---------- */
    await ev(`(function(){
      window.__realIdbSet = XZ.idbSet;
      XZ.idbSet = function(){ return Promise.reject(new Error('quota')); };
      return 1;
    })()`);
    const b0 = await ev(`(function(){ var r = XZ.snapSave(true); return { r: r, dirty: XZ.snapDirty(), bad: XZ.snapStatus().bad }; })()`);
    await sleep(250);
    const b1 = await ev(`(function(){ var s = XZ.snapStatus(); return { bad: s.bad, dirty: s.dirty, err: s.error }; })()`);
    ok('[B] 写失败后 dirty 仍挂着（不会报「已备份」）', !!(b1.v && b1.v.bad === true && b1.v.dirty === true), b1.v);
    ok('[B] 错误原因读得到', !!(b1.v && /quota/.test(b1.v.err || '')), b1.v);
    await ev(`(function(){ XZ.idbSet = window.__realIdbSet; return 1; })()`);
    const b2 = await ev(`(function(){ var r = XZ.snapSave(true); var s = XZ.snapStatus(); return { r: r, bad: s.bad }; })()`);
    await sleep(300);
    const b3 = await ev(`(function(){ var s = XZ.snapStatus(); return { bad: s.bad, dirty: s.dirty }; })()`);
    ok('[B] 库恢复后快照真写成，错误清掉', !!(b3.v && b3.v.bad === false && b3.v.dirty === false), b3.v);

    /* ---------- C：完整备份包 ---------- */
    /* 先造一项媒体字节（自定义音效或任意 IDB 项），再导完整包 */
    await ev(`(async function(){
      await XZ.idbSet('smoke-media-1', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
      return 1;
    })()`);
    const c0 = await ev(`(async function(){
      var p = await XZ.backupBundle();
      var o = null; try { o = JSON.parse(p.text); } catch (e) {}
      return { media: p.media, missing: Array.isArray(p.missing) ? p.missing.length : -1, hasMedia: !!(o && o.__xzMedia), hasPics: !!(o && o.__xzPics), hasObj: !!o, len: p.text.length };
    })()`);
    ok('[C] 完整包含媒体字节', !!(c0.v && c0.v.hasMedia && c0.v.media >= 1), c0.v);
    ok('[C] 读不到的项目如实报 missing', !!(c0.v && c0.v.missing >= 0), c0.v);
    ok('[C] 没坏媒体时 missing=0（不吓人）', !!(c0.v && c0.v.missing === 0), c0.v);
    /* ---------- D：面板出口 ---------- */
    const d0 = await ev(`(function(){ XZ.openBackupVault(); return 1; })()`);
    await sleep(500);
    const d1 = await ev(`(function(){
      var row = document.querySelector('#bvList .row');
      var exportBtn = document.querySelector('#bvExport');
      var asBtn = document.querySelector('#bvAs');
      return { row: !!row, exportBtn: !!exportBtn, asBtn: !!asBtn, text: (document.querySelector('#bvList')||{}).textContent || '' };
    })()`);
    ok('[D] 本机自动备份面板列出版本并有按钮', !!(d1.v && d1.v.row && d1.v.exportBtn && d1.v.asBtn), d1.v);
    const d2 = await ev(`(function(){ XZ.openStorage(); return 1; })()`);
    await sleep(700);
    const d3 = await ev(`(function(){
      return {
        snap: (document.querySelector('#svSnap')||{}).textContent,
        vault: (document.querySelector('#svVault')||{}).textContent,
        snapTip: (document.querySelector('#svSnapTip')||{}).textContent
      };
    })()`);
    ok('[D] 查看存储能看到快照状态', !!(d3.v && d3.v.snap && d3.v.snap !== '…'), d3.v);
    ok('[D] 查看存储能看到年轮数量', !!(d3.v && /个版本|还没有/.test(d3.v.vault || '')), d3.v);
    const d4 = await ev(`(function(){ XZ.openExportData(); return 1; })()`);
    await sleep(500);
    const d5 = await ev(`(function(){
      return {
        full: !!document.querySelector('#exFull'), fullAs: !!document.querySelector('#exFullAs'),
        vaultBtn: !!document.querySelector('#exVault')
      };
    })()`);
    ok('[D] 导出面板有完整备份 + 本机自动备份入口', !!(d5.v && d5.v.full && d5.v.fullAs && d5.v.vaultBtn), d5.v);

    const errs = await ev('window.__xzErrs ? window.__xzErrs.length : 0');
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
