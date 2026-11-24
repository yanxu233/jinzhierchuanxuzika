/* ===========================================================
   _smoke_idb_blob.cjs — 媒体字节在 IndexedDB 里的 Blob 化（2026-11-19）
   跑法：node tools/_smoke_idb_blob.cjs（需 8766 端口在跑）

   量六件事：
   1. dataURL 写进去，底层存的是 Blob（用 raw 读确认），字节明显小于字符串长度；
   2. 默认读出来是 dataURL 字符串（老调用方零改动的契约）；
   3. raw=true 读出来是原生 Blob（播放器 plfile: 那条路）；
   4. 老档兼容：直接写进去的普通字符串原样读回，不被当媒体转换；
   5. idbStats / idbKeys 对 Blob 的字节与分类统计正确；
   6. 反向对照：模拟旧实现（绕过转换直接 put 字符串），断言体积更大——
      证明这把尺真能量出 base64 的 33% 膨胀，而不是空转。
   7. 非媒体 dataURL 之外的形状（空串删除标记 / 纯文本）不被误转。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-idb-blob-' + Date.now());
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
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
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!XZ.idbSet`);
        if (ready) { await sleep(250); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来：' + BASE);
    };

    await nav();

    /* 造一张有分量的 PNG dataURL（约几十 KB），走 base64 通道。 */
    const seed = await ev(`(function(){
      var c = document.createElement('canvas'); c.width = c.height = 128;
      var g = c.getContext('2d');
      for (var y=0;y<128;y++) for (var x=0;x<128;x++) {
        g.fillStyle = 'rgb('+(x*2)+','+(y*2)+','+((x*y)%255)+')';
        g.fillRect(x,y,1,1);
      }
      return c.toDataURL('image/png');
    })()`);
    const strLen = seed.length;
    console.log('\n[0] 种子：PNG dataURL 字符串长度 ' + strLen);

    console.log('\n[1] dataURL 写入 → 底层 Blob / 默认读出 dataURL');
    const r1 = await ev(`(async function(){
      var k = 'img-probe-' + Date.now();
      await XZ.idbSet(k, ${JSON.stringify(seed)});
      var raw = await XZ.idbGet(k, true);
      var normal = await XZ.idbGet(k);
      return {
        isBlob: (typeof Blob !== 'undefined' && raw instanceof Blob),
        blobSize: raw && raw.size != null ? raw.size : -1,
        blobType: raw && raw.type ? raw.type : '',
        normalStr: typeof normal === 'string' ? normal : '',
        key: k
      };
    })()`);
    ok('底层存的是 Blob', r1.isBlob, JSON.stringify({ isBlob: r1.isBlob, type: r1.blobType }));
    ok('Blob 字节 < dataURL 字符串长度', r1.blobSize > 0 && r1.blobSize < strLen,
      JSON.stringify({ blobSize: r1.blobSize, strLen: strLen, pct: Math.round(100 * (1 - r1.blobSize / strLen)) + '%' }));
    ok('默认读出是完整 dataURL 字符串', r1.normalStr === seed,
      JSON.stringify({ same: r1.normalStr === seed, len: r1.normalStr.length }));

    console.log('\n[2] raw 路径（播放器 plfile: 用）');
    const r2 = await ev(`(async function(){
      var k = 'plfile-probe-' + Date.now();
      await XZ.idbSet(k, new Blob(['abc123'], {type:'audio/webm'}));
      var v = await XZ.idbGet(k, true);
      return { isBlob: (typeof Blob !== 'undefined' && v instanceof Blob), size: v && v.size };
    })()`);
    ok('raw 读到原生 Blob', r2.isBlob && r2.size === 6, JSON.stringify(r2));

    console.log('\n[3] 老档兼容：普通字符串原样读回');
    const r3 = await ev(`(async function(){
      var k = 'pllyr-probe-' + Date.now();
      var s = '[00:00.00]歌词一行\\n[00:03.00]另一行';
      await XZ.idbSet(k, s);
      var v = await XZ.idbGet(k);
      return { same: v === s, type: typeof v };
    })()`);
    ok('纯文本原样返回不被转', r3.same && r3.type === 'string', JSON.stringify(r3));

    console.log('\n[4] 非媒体形状不误转');
    const r4 = await ev(`(async function(){
      var ke = 'rp-cover-probe-e-' + Date.now(), k2 = 'rp-cover-probe-n-' + Date.now();
      await XZ.idbSet(ke, '');
      await XZ.idbSet(k2, 'https://example.com/a.jpg');
      var ve = await XZ.idbGet(ke, true), v2 = await XZ.idbGet(k2, true);
      return { emptyIsStr: typeof ve === 'string' && ve === '', urlIsStr: typeof v2 === 'string' };
    })()`);
    ok('空串删除标记不被转', r4.emptyIsStr, JSON.stringify(r4));
    ok('普通 URL 字符串不被转', r4.urlIsStr, JSON.stringify(r4));

    console.log('\n[5] idbStats / idbKeys 统计 Blob 字节');
    const r5 = await ev(`(async function(){
      var st = await XZ.idbStats();
      var keys = await XZ.idbKeys();
      var mine = keys.filter(function(o){ return String(o.key).indexOf('img-probe-') === 0; });
      return { imageN: st.imageN, image: st.image, items: st.items,
               mine: mine.map(function(o){ return { bytes: o.bytes }; }) };
    })()`);
    ok('idbKeys 把探测图算作 Blob 字节', r5.mine.length >= 1 && r5.mine[0].bytes > 0 && r5.mine[0].bytes < strLen,
      JSON.stringify(r5.mine));
    ok('idbStats 归到图片类', r5.imageN >= 1 && r5.image > 0, JSON.stringify({ imageN: r5.imageN, image: r5.image }));

    console.log('\n[6] 反向对照：模拟旧实现直接 put 字符串，必须量出膨胀');
    const r6 = await ev(`(async function(){
      var k = 'img-old-' + Date.now();
      return new Promise(function(res, rej){
        var rq = indexedDB.open('xuzika', 1);
        rq.onerror = function(){ rej(rq.error); };
        rq.onsuccess = function(){
          var db = rq.result;
          var tx = db.transaction('blob','readwrite');
          tx.objectStore('blob').put(${JSON.stringify(seed)}, k);
          tx.oncomplete = function(){
            var q = db.transaction('blob','readonly').objectStore('blob').get(k);
            q.onsuccess = function(){
              var v = q.result;
              res({ isStr: typeof v === 'string', len: typeof v === 'string' ? v.length : -1 });
            };
            q.onerror = function(){ rej(q.error); };
          };
          tx.onerror = function(){ rej(tx.error); };
        };
      });
    })()`);
    ok('旧实现存的确实是字符串', r6.isStr && r6.len === strLen, JSON.stringify(r6));
    ok('旧实现体积 > 新 Blob（膨胀可见）', r6.len > r1.blobSize * 1.25,
      JSON.stringify({ old: r6.len, blob: r1.blobSize, ratio: (r6.len / r1.blobSize).toFixed(2) }));

    console.log('\n[7] 引用判活：聊天裸 key 图片不被当孤儿');
    const r7 = await ev(`(async function(){
      var k = 'img-' + Date.now().toString(36) + 'ab12';
      var kOld = 'img-oldref-' + Date.now().toString(36) + 'zz99';
      await XZ.idbSet(k, ${JSON.stringify(seed)});
      /* 清干净后只放一条带裸 media 的消息 */
      var chats = XZ.data.chats; Object.keys(chats).forEach(function(id){ chats[id].msgs = []; });
      XZ.push('me', '', { kind:'image', media:k });
      var refsAlive = XZ.idbRefs();
      var alive = !!refsAlive[k];
      /* 反向：删掉那条消息，引用应该消失 */
      XZ.chat().msgs.length = 0;
      var refsGone = XZ.idbRefs();
      return { alive: alive, goneAfterDelete: !refsGone[k] };
    })()`);
    ok('聊天里的裸 media key 被认作活着', r7.alive, JSON.stringify(r7));
    ok('消息删掉后引用消失（可被孤儿清理回收）', r7.goneAfterDelete, JSON.stringify(r7));

    console.log('\n[8] idbClear 清空本机字节');
    const r8 = await ev(`(async function(){
      var before = await XZ.idbStats();
      await XZ.idbClear();
      var after = await XZ.idbStats();
      return { beforeItems: before.items, afterItems: after.items };
    })()`);
    ok('idbClear 把库清空', r8.beforeItems > 0 && r8.afterItems === 0, JSON.stringify(r8));

    console.log('\n[9] 无控制台异常');
    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具异常：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
