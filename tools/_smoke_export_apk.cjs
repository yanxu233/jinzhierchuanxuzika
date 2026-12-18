/* 序字卡 · 安卓导出数据 量具（2026-12-01）
   用户报「apk 无法导出数据，导出数据手机无法下载」。两条真问题：
     · 整包一次过桥（几十 MB 的 base64 字符串）失败后，网页静默回落到
       `<a download>`（WebView 里什么都不做）却仍 return true ⇒ 提示成功、文件没有；
     · 真机写不进系统「下载」时没有第二条路。
   本量具钉住：
     A 源码：分片口齐（saveBegin/Chunk/End/Abort/FileAs）、片长按 3 字节对齐、
        APK 分支失败如实 false、原生有「另存为」兜底与回调
     B 运行期（浏览器 + 假桥）：中文长文本分片过桥、拼回来字节一致、返回 true；
        saveEnd 说没写成就返回 false 且页面不产生 <a>；老壳一次性失败也如实 false；
        浏览器那条仍能下载；downloadAs 有桥走桥、没桥回落；零异常
   用法：node tools/_smoke_export_apk.cjs   （SHOT=1 另外落图） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8802, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-export-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); }
};
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

(async () => {
  /* ---------- A 源码 ---------- */
  console.log('\n[A] 源码');
  const core = read('js/core.js');
  const appjs = read('js/app.js');
  const java = read('android-app/android/app/src/main/java/com/xuzika/app/MainActivity.java');

  ok('原生分片口齐（saveBegin/Chunk/End/Abort）',
    /saveBegin/.test(java) && /saveChunk/.test(java) && /saveEnd/.test(java) && /saveAbort/.test(java));
  ok('原生另有 saveFileAs（用户挑位置）', /saveFileAs/.test(java));
  ok('另存为走系统窗口 ACTION_CREATE_DOCUMENT ＋ CATEGORY_OPENABLE',
    /ACTION_CREATE_DOCUMENT/.test(java) && /CATEGORY_OPENABLE/.test(java));
  ok('另存为结果在 onActivityResult 里真写', /REQ_SAVE_AS/.test(java) &&
    /requestCode == REQ_SAVE_AS/.test(java) && /openOutputStream\(data\.getData\(\)\)/.test(java));
  ok('写不进「下载」时自动开另存为',
    /if \(writeToDownloadsQ\(name, mime, bytes\)\) return true;\s*\n\s*return startSaveAs\(name, mime, bytes\);/.test(java));
  ok('没有存储权限时也落到另存为（不再只剩一句「没写成」）',
    /if \(!startSaveAs\(name, "application\/octet-stream", bytes\)\)/.test(java));

  ok('网页有分片口检测 nativeChunkOn', /function nativeChunkOn\(\)/.test(core));
  const chunkExpr = /var B64_CHUNK = (\d+) \* (\d+);/.exec(core);
  const chunkBytes = chunkExpr ? Number(chunkExpr[1]) * Number(chunkExpr[2]) : 0;
  ok('片长是 3 的倍数（btoa 不补位，拼接才不坏）', chunkBytes > 0 && chunkBytes % 3 === 0, chunkBytes);
  ok('分片按 3 字节整组切', /bytes\.subarray\(i, i \+ B64_CHUNK\)/.test(core));

  const dl = /XZ\.download = function \(name, text, mime\) \{([\s\S]*?)\n  \};/.exec(core);
  const dlBody = dl ? dl[1] : '';
  ok('APK 分支先试分片', /if \(nativeChunkOn\(\)\) return nativeStreamSave\(name, mime, text\);/.test(dlBody));
  ok('老壳一次性失败如实返回 false（不再回落 <a>）',
    /return nativeSave\(name, mime, b64OfText\(text\)\);/.test(dlBody));
  ok('浏览器那条排在 native 之后（APK 里不会假装成功）',
    dlBody.indexOf('browserSave(') > dlBody.indexOf('nativeSaveOn()'), dlBody.indexOf('browserSave('));
  ok('有 XZ.downloadAs（挑位置）', /XZ\.downloadAs = function/.test(core) && /saveFileAs/.test(core));

  ok('导出面板有「另存为…」', /id="exAs"/.test(appjs) && /另 存 为…/.test(appjs));
  ok('「另存为…」调 XZ.downloadAs', /XZ\.downloadAs\('xuzika-'/.test(appjs));
  ok('失败提示改成说真话（不再「已经落到本机」）',
    !/一份 JSON 存档已经落到本机/.test(appjs) && /导出没写成：系统没接住这次写入/.test(appjs));

  /* ---------- B 运行期 ---------- */
  console.log('\n[B] 运行期（浏览器 + 假桥）');
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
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
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /index\.html|127\.0\.0\.1/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('没有可连的页面');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const evalJs = async (expr, awaitPromise) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: !!awaitPromise, userGesture: true });
      return r.result && r.result.result ? r.result.result.value : r;
    };

    /* 等 XZ.download 就位（内核按需加载，只等它） */
    await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 80; i++) {
      const has = await evalJs("!!(window.XZ&&XZ.download)");
      if (has) break;
      await sleep(250);
    }
    ok('页面里 XZ.download / downloadAs 都在',
      await evalJs("typeof XZ.download==='function' && typeof XZ.downloadAs==='function'"));

    /* 装假桥：分片收集，saveEnd 说成功。文本 300 万字的重复串（UTF-8 约 9MB）。 */
    const probe = await evalJs(`(function(){
      var chunks = [], began = null, ended = 0, aborted = 0;
      window.XZAndroid = {
        saveBegin: function(n,m){ began = n+'|'+m; chunks = []; return true; },
        saveChunk: function(b64){ if(!b64) return false; chunks.push(b64); return true; },
        saveEnd: function(){ ended++; return true; },
        saveAbort: function(){ aborted++; },
        saveFile: function(){ return true; }
      };
      var text = new Array(400001).join('序字卡·导出 ');
      var t0 = Date.now();
      var ret = XZ.download('xz-t.json', text, 'application/json');
      var joined = chunks.join('');
      /* 解回字节，与原文 UTF-8 对一遍 */
      var raw = atob(joined), got = new Uint8Array(raw.length);
      for (var i=0;i<raw.length;i++) got[i] = raw.charCodeAt(i);
      var want = new TextEncoder().encode(text);
      var same = got.length === want.length;
      if (same) for (var j=0;j<want.length;j++) { if (got[j] !== want[j]) { same = false; break; } }
      return { ret: ret, began: began, parts: chunks.length, chunkBytesMax: Math.max.apply(null, chunks.map(function(c){return c.length;})),
               ended: ended, aborted: aborted, same: same, wantBytes: want.length, gotBytes: got.length, ms: Date.now()-t0 };
    })()`);
    ok('分片过桥真的分了多片', probe && probe.parts > 1, probe && probe.parts);
    ok('单片 base64 不超过 1.1MB（3×768KB → 1048576 字）',
      probe && probe.chunkBytesMax <= 1048576 + 4, probe && probe.chunkBytesMax);
    ok('拼回来的字节与原文完全一致', probe && probe.same, probe && { want: probe.wantBytes, got: probe.gotBytes });
    ok('saveBegin 拿到文件名与 mime', probe && /^xz-t\.json\|application\/json$/.test(probe.began), probe && probe.began);
    ok('saveEnd 只调一次、没走 abort', probe && probe.ended === 1 && probe.aborted === 0);
    ok('XZ.download 返回 true（分片成功）', probe && probe.ret === true);

    /* 反向：saveEnd 说没写成 → 必须返回 false，且不许偷偷走 <a> */
    const bad = await evalJs(`(function(){
      var clicks = 0, aborted = 0;
      var ce = document.createElement.bind(document);
      document.createElement = function(t){ var el = ce(t); if (String(t).toLowerCase()==='a') { el.click = function(){ clicks++; }; } return el; };
      window.XZAndroid = {
        saveBegin: function(){ return true; },
        saveChunk: function(){ return true; },
        saveEnd: function(){ return false; },
        saveAbort: function(){ aborted++; },
        saveFile: function(){ return false; }
      };
      var ret = XZ.download('xz-bad.json', '{}', 'application/json');
      document.createElement = ce;
      return { ret: ret, clicks: clicks, aborted: aborted };
    })()`);
    ok('原生说没写成 → XZ.download 返回 false', bad && bad.ret === false, bad && bad.ret);
    ok('不再偷偷建 <a download>（假成功的来源）', bad && bad.clicks === 0, bad && bad.clicks);

    /* 反向二：老壳（只有 saveFile）失败也如实 false */
    const old = await evalJs(`(function(){
      var clicks = 0, calls = 0;
      var ce = document.createElement.bind(document);
      document.createElement = function(t){ var el = ce(t); if (String(t).toLowerCase()==='a') { el.click = function(){ clicks++; }; } return el; };
      window.XZAndroid = { saveFile: function(){ calls++; return false; } };
      var ret = XZ.download('xz-old.json', '{}', 'application/json');
      document.createElement = ce;
      return { ret: ret, calls: calls, clicks: clicks };
    })()`);
    ok('老壳一次性失败 → false（且确实试过 saveFile）', old && old.ret === false && old.calls === 1, old);

    /* 浏览器那条：没有桥 → 真的走 <a download> */
    const web = await evalJs(`(function(){
      try { delete window.XZAndroid; } catch(e) { window.XZAndroid = undefined; }
      var clicks = 0, name = '', href = '';
      var ce = document.createElement.bind(document);
      document.createElement = function(t){
        var el = ce(t);
        if (String(t).toLowerCase()==='a') { el.click = function(){ clicks++; name = el.download; href = String(el.href); }; }
        return el;
      };
      var ret = XZ.download('xz-web.txt', 'hello', 'text/plain');
      document.createElement = ce;
      return { ret: ret, clicks: clicks, name: name, blob: /^blob:/.test(href) };
    })()`);
    ok('浏览器里仍是 <a download>（没桥时）', web && web.ret === true && web.clicks === 1 && web.name === 'xz-web.txt' && web.blob, web);

    /* downloadAs：有桥走桥；没桥回落 XZ.download */
    const as1 = await evalJs(`(function(){
      var got = null, calls = 0;
      window.XZAndroid = { saveFileAs: function(n,m,b){ calls++; got = n+'|'+m+'|'+(b.length>0); return true; } };
      var ret = XZ.downloadAs('xz-as.json', '{"a":1}', 'application/json');
      return { ret: ret, calls: calls, got: got };
    })()`);
    ok('downloadAs 有桥就走 saveFileAs', as1 && as1.ret === true && as1.calls === 1 && as1.got === 'xz-as.json|application/json|true', as1);
    const as2 = await evalJs(`(function(){
      window.XZAndroid = { saveFile: function(){ return true; } };
      var ret = XZ.downloadAs('xz-as2.txt', 'hi', 'text/plain');
      return { ret: ret };
    })()`);
    ok('没 saveFileAs 时回落普通下载（老壳不抛）', as2 && as2.ret === true, as2);

    ok('零页面异常', await evalJs("(function(){ try { return window.__xzErr ? String(window.__xzErr) : ''; } catch(e){ return 'x'; } })()") === '');

    if (process.env.SHOT === '1') {
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      const buf = Buffer.from(shot.result.data, 'base64');
      fs.mkdirSync(path.join(ROOT, '_shots'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', 'export_apk.png'), buf);
      console.log('  · 图：_shots/export_apk.png');
    }
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }

  console.log('\n' + pass + ' 过 / ' + fail + ' 红');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('量具自己崩了：', e && e.stack || e); process.exit(2); });
