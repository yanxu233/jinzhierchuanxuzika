/* 开屏图片模式：批量上传＋每次随机换（2026-12-04 双模式口径）
   这一支验整条路：
     ① 图片模式没传时窗外空窗＋引导，没有图也没有天气；
     ② 美化设置「屏幕」格里有内嵌相册，标题与跳转钮口径对；
     ③ 一次选两张 → 都压好进 IDB、settings.bootPics 是两条 idb: 引用、相册出两张缩略图；
     ④ 「看一眼开屏」重放 → 窗外用上了其中一张（hasPic=true、ref 在两张里）；
     ⑤ 多张时连着重放几次，抽到的 ref 会变（随机换的判据）；
     ⑥ 单张删 → 数组少一条、那张字节没了、另一张还在；
     ⑦ 「全部清空」→ 数组空、字节都删、面板回空态，重放回空窗＋引导。
   ⚠ 判断全走产品自己的口：XZ.splash.pic()/flakes()、settings.bootPics、idbGet、面板 DOM。
     不查源码字面量——照片可以换一套存法，判据不该跟着碎。
   用法：NODE_PATH 指到 node_modules 那层，直接 node tools/_smoke_boot_pic.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8842, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bootpic-' + Date.now());
const PICS = [path.join(ROOT, 'assets', 'card.jpg'), path.join(ROOT, 'assets', 'cards.jpg')];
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

    for (let i = 0; i < 30; i++) {
      if (await ev('!!(window.XZ && XZ.splash && document.getElementById("boot"))')) break;
      await sleep(200);
    }
    const bootOn = await ev('!!document.getElementById("boot")');
    chk('开屏层在（.boot 挂上了）', bootOn === true, bootOn);

    /* 2026-12-04：图片模式只画照片/空窗，不再叠天气。 */
    await ev('XZ.bootModeSet("image"); XZ.splash.again(); true');
    await sleep(160);
    async function noWeather(name) {
      const r = await ev('(function(){return {mode:XZ.splash.mode(),parts:XZ.splash.parts(),flakes:XZ.splash.flakes()}})()');
      const ok = r && r.mode === 'image' && r.parts === 0 && r.flakes === 0;
      chk(name, ok, r);
      return ok;
    }

    /* ① 空态：图片模式没照片 → 空窗＋引导，没有图也没有天气 */
    const p0 = JSON.parse((await ev('JSON.stringify(XZ.splash.pic())')) || '{}');
    chk('没传照片时 ref 是空的', p0.ref === '', p0.ref);
    chk('没传照片时窗外没有图（hasPic=false）', p0.hasPic === false, p0.hasPic);
    chk('没传照片时相册计数是 0', p0.count === 0, p0.count);
    await noWeather('图片模式空窗不叠天气');
    const guideVisible = await ev('(function(){var g=document.querySelector("#bootGuide");return !!g && !g.hidden})()');
    chk('空窗那句引导露出来了', guideVisible === true, guideVisible);

    /* ② 美化设置「屏幕」tag 里内嵌的相册（2026-12-04 用户「不需要有跳转」：
       相册直接摊在 dev 格里，不再有 data-dev="bootpic" 跳转行；账口同一套
       settings.bootPics，判据照旧） */
    await ev('XZ.openBeautySettings("dev"); true');
    /* 弹层壳：dev 格在 .sheet-bd 里；内嵌相册 id 用 db 前缀（dbGal/dbFile/dbClear）。 */
    for (let i = 0; i < 60; i++) {
      if (await ev('!!document.querySelector("#dbGal")').catch(() => false)) break;
      await sleep(120);
    }
    await sleep(200);
    const rowExists = await ev('!!document.querySelector("#dbGal") && !!document.querySelector("#dbFile")');
    chk('美化设置「屏幕」格里有内嵌相册（dbGal/dbFile）', rowExists === true, rowExists);
    const rowName = await ev('(function(){var ss=document.querySelectorAll(".lk-pane[data-p=dev] .lk-sec");for(var i=0;i<ss.length;i++){if(/^开屏/.test(ss[i].textContent))return ss[i].textContent;}return "";})()');
    chk('那一节写着「开屏」', /开屏/.test(String(rowName)), rowName);
    const noJump = await ev('!document.querySelector("[data-dev=bootpic]") && !document.querySelector("[data-dev=screen]")');
    chk('「去传」「调一下」跳转钮都不在了（内嵌化反向）', noJump === true, noJump);
    const noneTxt = await ev('(function(){var b=document.querySelector("#dbGal .bpic-none");return b?b.textContent:""})()');
    chk('没传照片时相册写着「还没放照片」', /还没放照片/.test(String(noneTxt)), noneTxt);
    const hasClear = await ev('(function(){var r=document.querySelector("#dbClearRow");return r?!!r.hidden:null})()');
    chk('没传照片时「清空」行收着', hasClear === true, hasClear);

    /* ③ 一次选两张（CDP 直接给 multiple input 塞两个文件） */
    const doc = await send('DOM.getDocument', { depth: -1 });
    const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#dbFile' });
    if (!q.result || !q.result.nodeId) throw new Error('#dbFile 没找到');
    await send('DOM.setFileInputFiles', { nodeId: q.result.nodeId, files: PICS });
    let refs = [];
    for (let i = 0; i < 60; i++) {
      refs = await ev('(function(){var s=XZ.data&&XZ.data.settings;return (s&&s.bootPics)||[]})()') || [];
      if (refs.length >= 2) break;
      if (i === 12) await ev('(function(){var f=document.querySelector("#dbFile");if(f)f.dispatchEvent(new Event("change"));return true})()');
      await sleep(200);
    }
    chk('传完 settings.bootPics 是两条 idb: 引用', refs.length === 2 && refs.every(r => /^idb:bootbg-/.test(String(r))), refs);
    const keys = refs.map(r => String(r).replace(/^idb:/, ''));
    const bytes = await ev('Promise.all(' + JSON.stringify(keys) + '.map(function(k){return XZ.idbGet(k).then(function(v){return v?String(v).length:0})}))');
    chk('两张照片的字节都进了本机存储（各 > 2KB）', Array.isArray(bytes) && bytes.length === 2 && bytes.every(n => Number(n) > 2048), bytes);
    const orph = await ev('XZ.idbOrphans().then(function(r){return JSON.stringify(r.keys||[])})');
    chk('这两张不会被「查看存储」当成孤儿', !keys.some(k => String(orph).indexOf(k) >= 0), orph);

    await sleep(600);
    const thumbN = await ev('document.querySelectorAll("#dbGal .bpic-i").length');
    chk('相册里出两张缩略图', thumbN === 2, thumbN);
    const thumbSrc = await ev('(function(){var i=document.querySelector("#dbGal .bpic-i img");return i?String(i.src).slice(0,12):""})()');
    chk('缩略图用的是本机取回的地址', /^(data:|blob:)/.test(thumbSrc), thumbSrc);
    const clearNow = await ev('(function(){var r=document.querySelector("#dbClearRow");return r?!r.hidden:null})()');
    chk('传完就摆出「清空」', clearNow === true, clearNow);

    /* ④ 看一眼开屏：重放，窗外用上其中一张 */
    async function replayPick() {
      await ev('XZ.splash.again(); true');
      await sleep(700);
      return JSON.parse((await ev('JSON.stringify(XZ.splash.pic())')) || '{}');
    }
    const r1 = await replayPick();
    chk('「看一眼开屏」把开屏重放出来了', await ev('!!document.getElementById("boot")'), true);
    chk('重放时窗外用上了相册里的一张（hasPic=true）', r1.hasPic === true, r1);
    chk('重放时 ref 在刚传的两把里', refs.indexOf(r1.ref) >= 0, { ref: r1.ref, refs });
    await noWeather('图片模式有照片时也不叠天气');
    const fx = await ev('(function(){var b=document.getElementById("boot");return {n:XZ.splash.imageFx(),has:b?b.classList.contains("has-photo"):false,anim:b?getComputedStyle(b.querySelector(".boot-out")).animationName:""}})()');
    chk('图片模式有浮尘/光点氛围层', fx && fx.n > 1, fx);
    chk('照片模式挂上慢推镜动画', fx && fx.has === true && fx.anim === 'boot-photo-drift', fx);

    /* 混合模式：有照片时 100% 落图片，0% 落天气窗景。 */
    await ev('XZ.bootModeSet("mix");XZ.bootMixSet(100);XZ.splash.again();true');
    await sleep(500);
    chk('混合 100% 且有照片时落图片模式', await ev('XZ.splash.mode()') === 'image');
    await ev('XZ.bootMixSet(0);XZ.splash.again();true');
    await sleep(500);
    chk('混合 0% 时落天气窗景', await ev('XZ.splash.mode()') === 'scene');
    await ev('XZ.bootModeSet("image");XZ.splash.again();true');
    await sleep(500);

    /* ⑤ 随机更换：连着重放，抽到的 ref 会变（两张各 1/2，连抽 10 次全一样的概率 ~1/512） */
    const seen = {};
    for (let i = 0; i < 10; i++) {
      const r = await replayPick();
      if (r.ref) seen[r.ref] = 1;
    }
    chk('多次开屏抽到过不止一张（随机换）', Object.keys(seen).length > 1, Object.keys(seen));

    /* ⑥ 单张删：数组少一条、那张字节没了、另一张还在（内嵌相册直接在格里删） */
    await ev('XZ.openBeautySettings("dev"); true');
    await sleep(250);
    const delKey = keys[0], keepKey = keys[1];
    await ev('(function(){var d=document.querySelector("#dbGal [data-ddel=\\"0\\"]");if(d)d.click();return true})()');
    await sleep(400);
    const afterDel = await ev('(function(){var s=XZ.data&&XZ.data.settings;return (s&&s.bootPics)||[]})()') || [];
    chk('单张删后数组剩一条', afterDel.length === 1, afterDel);
    const delGone = await ev('XZ.idbGet(' + JSON.stringify(delKey) + ').then(function(v){return v==null||v===""})');
    chk('删掉那张的字节从本机清掉了', delGone === true, delGone);
    const keepBytes = await ev('XZ.idbGet(' + JSON.stringify(keepKey) + ').then(function(v){return v?String(v).length:0})');
    chk('另一张的字节还在', Number(keepBytes) > 2048, keepBytes);

    /* ⑦ 全部清空：数组空、字节都删、回空窗＋引导（内嵌版清空钮行有图才摆） */
    await ev('(function(){var b=document.querySelector("#dbClear");if(b)b.click();return true})()');
    await sleep(400);
    const afterClear = await ev('(function(){var s=XZ.data&&XZ.data.settings;return (s&&s.bootPics)||[]})()') || [];
    chk('「清空」之后数组空了', afterClear.length === 0, afterClear);
    const keptGone = await ev('XZ.idbGet(' + JSON.stringify(keepKey) + ').then(function(v){return v==null||v===""})');
    chk('最后一张的字节也删了', keptGone === true, keptGone);
    const noneAgain = await ev('(function(){var b=document.querySelector("#dbGal .bpic-none");return b?b.textContent:""})()');
    chk('面板回到「还没放照片」', /还没放照片/.test(String(noneAgain)), noneAgain);
    const clearGone = await ev('(function(){var r=document.querySelector("#dbClearRow");return r?!!r.hidden:null})()');
    chk('「清空」行自己收起来了', clearGone === true, clearGone);

    const r2 = await replayPick();
    chk('清空后重放回空窗（count=0、hasPic=false）', r2.count === 0 && r2.hasPic === false, r2);
    await noWeather('图片模式清空后仍不叠天气');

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
