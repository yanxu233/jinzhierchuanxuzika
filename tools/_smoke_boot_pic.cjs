/* 开屏图片：用户自己上传（2026-11-24 十五改）
   用户口径：「开屏动画的图片取消，设置为用户自己上传图片」。
   这一支验的是这件事从面板到开屏整条路：
     ① 没传的时候窗外不摆照片（XZ.splash.pic() 的 ref/hasPic 都是空）；
     ② 「这台设备 → 开屏图片」这一行在、点得开；
     ③ 选一张照片 → 压好进本机 IDB、settings.bootPic 记 'idb:bootbg-…'、面板里出预览；
     ④ 「看一眼开屏」重放，窗外真的用上了这张（hasPic）；
     ⑤ 「不要了」把引用与字节一起清掉，面板回到「没放照片」。
   ⚠ 判断全走产品自己的口：XZ.splash.pic()、settings.bootPic、idbGet、面板 DOM。
     不查源码字面量——照片可以换一套存法，判据不该跟着碎。
   用法：NODE_PATH 指到 node_modules 那层，直接 node tools/_smoke_boot_pic.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8842, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bootpic-' + Date.now());
const PIC = path.join(ROOT, 'assets', 'card.jpg');   /* 手边现成的一张真图 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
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
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf('http://127.0.0.1:' + PORT) === 0));
    if (!page) throw new Error('没找到自己的那枚页签');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(r.error.message);
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text || 'eval error');
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
    await send('Page.navigate', { url: BASE });
    await sleep(1200);

    /* 等开屏起来（壳是 5.8s，够做的事都在这一段里） */
    for (let i = 0; i < 30; i++) {
      if (await ev('!!(window.XZ && XZ.splash && document.getElementById("boot"))')) break;
      await sleep(200);
    }
    const bootOn = await ev('!!document.getElementById("boot")');
    chk('开屏层在（.boot 挂上了）', bootOn === true, bootOn);

    const p0 = await ev('(function(){var p=XZ.splash.pic();return JSON.stringify(p)})()');
    const pic0 = JSON.parse(p0 || '{}');
    chk('没传照片时 ref 是空的', pic0.ref === '', pic0.ref);
    chk('没传照片时窗外没有图（hasPic=false）', pic0.hasPic === false, pic0.hasPic);
    chk('玻璃上的雪照旧在下（雪花数 > 0）', (await ev('XZ.splash.flakes()')) > 0);

    /* ② 设备面板里那一行 */
    await ev('XZ.openDevicePanel(); true');
    await sleep(300);
    const rowExists = await ev('!!document.querySelector(".sheet-bd [data-k=bootpic]")');
    chk('「这台设备」里有开屏图片那一行', rowExists === true, rowExists);
    const rowName = await ev('(function(){var b=document.querySelector(".sheet-bd [data-k=bootpic]");return b?b.querySelector(".dl").textContent:"";})()');
    chk('那一行写着「开屏图片」', /开屏图片/.test(String(rowName)), rowName);

    await ev('(function(){var b=document.querySelector(".sheet-bd [data-k=bootpic]");if(b)b.click();return true})()');
    await sleep(300);
    const title = await ev('(function(){var b=document.querySelector(".sheet .sheet-hd b");return b?b.textContent:""})()');
    chk('点开是「开屏图片」这一页', title === '开屏图片', title);
    const noneTxt = await ev('(function(){var b=document.querySelector(".bpic-none");return b?b.textContent:""})()');
    chk('没传照片时预览框写着「没放照片」', /没放照片/.test(String(noneTxt)), noneTxt);
    const hasClear = await ev('!!document.querySelector("#bpClear")');
    chk('没传照片时不摆「不要了」', hasClear === false, hasClear);

    /* ③ 选一张照片（CDP 直接给 input 塞文件，等于用户选了图） */
    const doc = await send('DOM.getDocument', { depth: -1 });
    const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#bpFile' });
    if (!q.result || !q.result.nodeId) throw new Error('#bpFile 没找到');
    await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: [PIC] });
    let refAfter = '';
    for (let i = 0; i < 40; i++) {
      refAfter = await ev('(function(){var s=XZ.data&&XZ.data.settings;return (s&&s.bootPic)||""})()');
      if (refAfter) break;
      /* setFileInputFiles 有时不派发 change：补一发（files 已经在 input 上） */
      if (i === 12) await ev('(function(){var f=document.querySelector("#bpFile");if(f)f.dispatchEvent(new Event("change"));return true})()');
      await sleep(200);
    }
    chk('传完 settings.bootPic 记成 idb: 引用', /^idb:bootbg-/.test(String(refAfter)), refAfter);

    const idbKey = String(refAfter).replace(/^idb:/, '');
    const bytes = await ev('XZ.idbGet(' + JSON.stringify(idbKey) + ').then(function(v){return v?String(v).length:0})');
    chk('照片字节真的进了本机存储（> 2KB）', Number(bytes) > 2048, bytes);
    const orph = await ev('XZ.idbOrphans().then(function(r){return JSON.stringify(r.keys||[])})');
    chk('这张照片不会被「查看存储」当成孤儿', String(orph).indexOf('bootbg-') < 0, orph);

    await sleep(600);
    const prev = await ev('(function(){var i=document.querySelector(".bpic-prev img");return i?JSON.stringify({w:i.naturalWidth,h:i.naturalHeight,src:String(i.src).slice(0,12)}):""})()');
    const pv = prev ? JSON.parse(prev) : null;
    chk('面板预览里出图了', !!pv && pv.w > 0, pv);
    chk('预览用的是本机取回的地址', !!pv && /^(data:|blob:)/.test(pv.src), pv && pv.src);
    const clearNow = await ev('!!document.querySelector("#bpClear")');
    chk('传完就多一枚「不要了」', clearNow === true, clearNow);

    /* ④ 看一眼开屏：重放壳，窗外应该用上这张 */
    await ev('(function(){var b=document.querySelector("#bpLook");if(b)b.click();return true})()');
    await sleep(1400);
    const shown = await ev('(function(){var b=document.getElementById("boot");return b? !b.classList.contains("boot--out") : false})()');
    chk('「看一眼开屏」把开屏重放出来了', shown === true, shown);
    const pic1 = JSON.parse((await ev('(function(){return JSON.stringify(XZ.splash.pic())})()')) || '{}');
    chk('重放时窗外用的是这张照片（hasPic=true）', pic1.hasPic === true, pic1);
    chk('重放时 ref 还是刚传的那一把', String(pic1.ref).indexOf('idb:bootbg-') === 0, pic1.ref);

    /* ⑤ 不要了：引用与字节一起清 */
    await ev('XZ.openDevicePanel(); true');
    await sleep(250);
    await ev('(function(){var b=document.querySelector(".sheet-bd [data-k=bootpic]");if(b)b.click();return true})()');
    await sleep(300);
    await ev('(function(){var b=document.querySelector("#bpClear");if(b)b.click();return true})()');
    await sleep(500);
    const refClear = await ev('(function(){var s=XZ.data&&XZ.data.settings;return (s&&s.bootPic)||""})()');
    chk('「不要了」之后引用清空', refClear === '', refClear);
    const gone = await ev('XZ.idbGet(' + JSON.stringify(idbKey) + ').then(function(v){return v==null||v===""})');
    chk('那一张的字节也从本机删掉了', gone === true, gone);
    const noneAgain = await ev('(function(){var b=document.querySelector(".bpic-none");return b?b.textContent:""})()');
    chk('面板回到「没放照片」', /没放照片/.test(String(noneAgain)), noneAgain);
    const clearGone = await ev('!!document.querySelector("#bpClear")');
    chk('「不要了」自己收起来了', clearGone === false, clearGone);

    /* 清完再重放一遍：窗外该退回天光（不在 mount 之外偷偷留着旧图） */
    await ev('(function(){var b=document.querySelector("#bpLook");if(b)b.click();return true})()');
    await sleep(1200);
    const pic2 = JSON.parse((await ev('(function(){return JSON.stringify(XZ.splash.pic())})()')) || '{}');
    chk('去掉之后重放，窗外不再有图', pic2.ref === '' && pic2.hasPic === false, pic2);

    /* 关面板后重开，还是没照片（没把空引用当有图） */
    await ev('XZ.closeSheet(); XZ.openDevicePanel(); true');
    await sleep(250);
    await ev('(function(){var b=document.querySelector(".sheet-bd [data-k=bootpic]");if(b)b.click();return true})()');
    await sleep(300);
    const noneThird = await ev('(function(){var b=document.querySelector(".bpic-none");return b?b.textContent:""})()');
    chk('重开面板仍是「没放照片」', /没放照片/.test(String(noneThird)), noneThird);

    console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' passed, ' + fail + ' failed');
  } catch (e) {
    fail++;
    console.log('  ✗ 量具自身出错：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
