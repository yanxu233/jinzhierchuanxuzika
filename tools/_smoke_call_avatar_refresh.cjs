/* ===========================================================
   _smoke_call_avatar_refresh.cjs — 通话页头像/昵称跟随头像和昵称库刷新（2027-01-02）
   用户：「头像和昵称库已经更换了联系人的头像，但是通话小框头像换了，
          展开完整通话，里面没有换成新头像」

   病根：openSession 开拨那一刻把 XZ.faceHTML()/联系人名写进 .call-face/.call-name
        与半屏舞台 .cvs-face/.cvs-name 的 innerHTML；之后头像/昵称库换人
        （decoUse/decoChange → XZ.touch → xz:data）只重画聊天页，不碰这枚通话浮层。
        收成小卡时 .cm-ava 现读 XZ.faceHTML 是新的，点展开回来看见的还是旧脸。

   量尺：
     S 静态：identName/identFace 现读、refreshIdent 重画全屏/舞台/小卡/我的头像、
             xz:data 挂上并在 stopTimers 摘掉、restore 展开前补画、floatMeta 同步
     R1 接通后头像库换 TA 头像 → 全屏 .call-face 当场换成新图
     R2 昵称库换名字 → 全屏 .call-name 当场换新名
     R3 收成小卡（新头像/新名）→ 小卡里也是新的（对照用户描述的小框已换）
     R4 小卡态再换头像与名字 → 小卡当场跟着变；点展开回全屏 → 全屏是新头像/新名
     R5 换「我」的头像 → .call-me-face 跟着换
     R6 视频档：半屏舞台 .cvs-face/.cvs-name 与全屏 .call-face 同步跟着换
     R7 零异常
   跑法：node tools/_smoke_call_avatar_refresh.cjs
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8792/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-callava-' + Date.now());
const VW = 393, VH = 800;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  const serveRoot = process.env.XZ_SERVE === 'dist' ? path.join(rootDir, 'dist') : rootDir;
  const read = p => fs.readFileSync(path.join(rootDir, p), 'utf8');
  const cxJs = read('js/view-chuanxun.js');

  console.log('  -- S. 静态 --');
  const idFn = (cxJs.match(/function identName\(\)[\s\S]{0,260}?\n    \}/) || [''])[0];
  const idFaceFn = (cxJs.match(/function identFace\(\)[\s\S]{0,180}?\n    \}/) || [''])[0];
  ok('S1 名字/头像现读口 identName/identFace 在，并用它初始化 name/face',
    /XZ\.memberName\(cid, member\)/.test(idFn) && /XZ\.contactName\(cid\)/.test(idFn) &&
    /XZ\.memberFaceHTML\(member\)/.test(idFaceFn) && /XZ\.faceHTML\(cid\)/.test(idFaceFn) &&
    /var name = identName\(\)/.test(cxJs) && /var face = identFace\(\)/.test(cxJs));
  const refFn = (cxJs.match(/function refreshIdent\(force\)[\s\S]*?\r?\n    \}\r?\n    function onCallData/) || [''])[0];
  ok('S2 refreshIdent 同步重画全屏/半屏舞台/小卡三处头像与名字，并刷新我的头像',
    /\.call-face/.test(refFn) && /\.cvs-face/.test(refFn) && /\.cm-ava/.test(refFn) &&
    /\.call-name/.test(refFn) && /\.cvs-name/.test(refFn) && /\.cm-name/.test(refFn) &&
    /\.call-me-face/.test(refFn) && /XZ\.meHTML\(cid\)/.test(refFn) && /XZ\.touch|identFace\(\)/.test(refFn));
  ok('S3 floatMeta（原生/合并小窗载荷）的名称与头像随现数据刷新并 syncFloat',
    /floatMeta\.name = nn/.test(refFn) && /floatMeta\.avatar = avNow/.test(refFn) && /syncFloat\(\)/.test(refFn));
  ok('S4 通话期挂 xz:data 并在 stopTimers 摘掉（不泄漏）',
    /document\.addEventListener\('xz:data', onCallData\)/.test(cxJs) &&
    /document\.removeEventListener\('xz:data', onCallData\)/.test(cxJs) &&
    /function onCallData\(\) \{ try \{ refreshIdent\(\); \} catch \(e\) \{\} \}/.test(cxJs));
  ok('S5 小卡展开前 restore 再补画一遍（防漏事件窗口）',
    /function restore\(\)[\s\S]{0,700}refreshIdent\(\)/.test(cxJs));

  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
    '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(serveRoot, p);
    if (!fp.startsWith(serveRoot) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(8792, '127.0.0.1', r));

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
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        var d0 = m.params && m.params.exceptionDetails;
        errors.push(String((d0 && d0.text) || 'exception') + ' :: ' + String((d0 && d0.exception && d0.exception.description) || '').slice(0, 200));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { if (await ev(expr)) return true; await sleep(180); } return false; };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?' + tok + '#/home' });
      for (let i = 0; i < 80; i++) { if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break; await sleep(150); }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break; await sleep(250);
      }
    };
    await nav();
    await ev(`localStorage.clear()`);
    await nav();
    for (let i = 0; i < 40; i++) {
      const clicked = await ev(`(function(){var h=document.querySelector('.hello'); if(!h) return false; var b=h.querySelector('.hello-ok'); if(b) b.click(); return true;})()`);
      if (clicked) { await sleep(520); break; }
      await sleep(200);
    }

    /* 三张一眼能分开的色块图（data:image/png;base64）；头像库走 decoChange 真换 */
    await ev(`(function(){
      function mk(c){ var cv=document.createElement('canvas'); cv.width=cv.height=8; var g=cv.getContext('2d'); g.fillStyle=c; g.fillRect(0,0,8,8); return cv.toDataURL('image/png'); }
      window.__avA = mk('#e53935'); window.__avB = mk('#43a047'); window.__avC = mk('#1e88e5');
      return 1;
    })()`);

    const cid = await ev(`XZ.contactId()`);
    const startCall = async (kind) => {
      await ev(`(function(){
        XZ.callFloatSetStyle('classic');
        XZ.callSet({answerProb:100,rejectProb:0,missProb:0,busyProb:0,ringMin:0.2,ringMax:0.3,noAutoHangup:true,voiceGreetProb:0,talkEnable:false,chatMode:'decor'});
        return 1;
      })()`);
      await ev(`XZ.openCall(${JSON.stringify(kind)})`);
      await until(`(function(){var s=XZ.callState();return s&&s.state==='connected'})()`, 8000);
    };
    const endCall = async () => {
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"]');if(b)b.click();return 1})()`);
      await until(`!document.querySelector('.call-ov')`, 4000);
    };
    /* 头像库换 TA 头像：池里只放现用的和另一张，pick 必落到另一张 */
    const decoAva = async (poolExpr, wantLabel) => {
      return await ev(`(async function(){
        var cid=${JSON.stringify(cid)}, d=XZ.decoOf(cid);
        d.ava.on=true; d.ava.pool=${poolExpr}; d.ava.at='';
        var before=XZ.contact(cid).avatar||'';
        var item=await XZ.decoChange(cid,'ava',['ava']);
        return { item:item, before:before, now:XZ.contact(cid).avatar||'', changed:(XZ.contact(cid).avatar||'')!==before };
      })()`);
    };
    const decoNick = async (poolExpr) => {
      return await ev(`(async function(){
        var cid=${JSON.stringify(cid)}, d=XZ.decoOf(cid);
        d.nick.on=true; d.nick.pool=${poolExpr}; d.nick.at='';
        var item=await XZ.decoChange(cid,'nick',['nick']);
        return { item:item, name:XZ.contactName(cid) };
      })()`);
    };
    const faceSrc = (sel) => ev(`(function(){var img=document.querySelector(${JSON.stringify(sel)}); return img&&img.tagName==='IMG'?img.getAttribute('src'):''})()`);

    console.log('  -- R. 运行期（语音档） --');
    await startCall('voice');
    ok('R0 语音通话接通、全屏通话页在', await ev(`!!document.querySelector('.call-ov') && XZ.callState().view==='full'`));

    /* 头像换成 A（池里放 A 与 B，当前为空 → 必落 A；若随机到 B 按 now 是哪一个认哪一个） */
    const c1 = await decoAva(`[window.__avA, window.__avB]`, 'A');
    await sleep(120);
    const face1 = await faceSrc('.call-ov .call-face img');
    ok('R1 通话中头像库换 TA 头像 → 全屏 .call-face 当场换成新图',
      c1.changed && c1.now && face1 === c1.now, 'now=' + String(c1.now).slice(-18) + ' face=' + String(face1).slice(-18));
    const curAva = c1.now;
    const otherAva = curAva === await ev('window.__avA') ? 'window.__avB' : 'window.__avA';

    const n1 = await decoNick(`['新昵称甲','新昵称乙']`);
    await sleep(120);
    ok('R2 通话中昵称库换名字 → 全屏 .call-name 当场换新名',
      n1.item === 'nick' && (await ev(`document.querySelector('.call-ov .call-name').textContent`)) === n1.name,
      'name=' + n1.name);
    const curName = n1.name;

    /* 收起成小卡：小卡头像/名字都是新值（用户说的小框已换） */
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="min"]');if(b)b.click();return 1})()`);
    ok('R3 收成小卡，小卡里也是新头像/新名字',
      await until(`!!document.querySelector('.call-mini')`, 4000) &&
      (await faceSrc('.call-mini .cm-ava img')) === curAva &&
      (await ev(`document.querySelector('.call-mini .cm-name').textContent`)) === curName);

    /* 小卡态再换头像与名字：小卡当场跟着变 */
    const c2 = await decoAva(`[${otherAva}, window.__avA, window.__avB]`, 'B');
    await sleep(120);
    const miniAva2 = await faceSrc('.call-mini .cm-ava img');
    ok('R4a 小卡态头像库换头像 → 小卡头像当场跟着换',
      c2.changed && c2.now !== curAva && miniAva2 === c2.now,
      'now=' + String(c2.now).slice(-18) + ' mini=' + String(miniAva2).slice(-18));
    const n2 = await decoNick(`['展开后乙名','展开后甲名']`);
    await sleep(120);
    ok('R4b 小卡态昵称库换名字 → 小卡名字当场跟着换',
      n2.item === 'nick' && n2.name !== curName &&
      (await ev(`document.querySelector('.call-mini .cm-name').textContent`)) === n2.name,
      'name=' + n2.name);

    /* 展开回全屏：核心断言 —— 全屏也是新头像/新名字 */
    await ev(`(function(){var b=document.querySelector('.call-mini .cm-expand');if(b)b.click();return 1})()`);
    ok('R4c 展开回全屏：小卡摘掉、全屏 .call-face 与 .call-name 都是新的',
      await until(`!document.querySelector('.call-mini') && !document.querySelector('.call-ov').hidden`, 2500) &&
      (await faceSrc('.call-ov .call-face img')) === c2.now &&
      (await ev(`document.querySelector('.call-ov .call-name').textContent`)) === n2.name,
      'face=' + String(await faceSrc('.call-ov .call-face img')).slice(-18));

    /* 我的头像换新（meAva/手改同一格）→ .call-me-face 跟着换 */
    await ev(`(function(){
      var cid=${JSON.stringify(cid)};
      var cur=XZ.meOf(cid);
      XZ.setContact(cid, { me: { name: cur.name || '', avatar: window.__avC } });
      XZ.touch();
      return 1;
    })()`);
    await sleep(120);
    ok('R5 换「我」的头像 → 通话页 .call-me-face 跟着换',
      (await faceSrc('.call-ov .call-me-face img')) === (await ev('window.__avC')));

    await endCall();

    console.log('  -- R6. 视频档半屏舞台 --');
    await startCall('video');
    ok('R6a 视频接通、半屏舞台在、全屏页也在',
      await until(`!!document.querySelector('#cxVstage .cvs-face')`, 3000) &&
      (await ev(`!!document.querySelector('.call-ov .call-face')`)));
    const c3 = await decoAva(`[window.__avA, window.__avB, window.__avC]`, 'C');
    await sleep(150);
    ok('R6b 视频档换头像 → 全屏 .call-face 与半屏 .cvs-face 同步换成新图',
      c3.changed &&
      (await faceSrc('.call-ov .call-face img')) === c3.now &&
      (await faceSrc('#cxVstage .cvs-face img')) === c3.now,
      'now=' + String(c3.now).slice(-18));
    const n3 = await decoNick(`['视频新名甲','视频新名乙']`);
    await sleep(150);
    ok('R6c 视频档换名字 → 全屏 .call-name 与半屏 .cvs-name 同步换成新名',
      n3.item === 'nick' &&
      (await ev(`document.querySelector('.call-ov .call-name').textContent`)) === n3.name &&
      (await ev(`document.querySelector('#cxVstage .cvs-name').textContent`)) === n3.name,
      'name=' + n3.name);

    /* 挂断后监听摘掉、不再碰已收走的 DOM（反向/收口） */
    await endCall();
    ok('R7 挂断收口后无残留异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e && e.stack || e); process.exit(2); });
