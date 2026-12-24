/* ===========================================================
   _smoke_call_resume_expr.cjs — 刷新接回落聊天页 ＋ 表情徽只归视频档（2026-11-21）
   跑法：node tools/_smoke_call_resume_expr.cjs（复用/自起 8766 dev server，CDP 需 Chrome）

   用户两条实报口径：
   A. 「每次刷新重新打开页面都会进入语音通话页，莫名其妙，应该直接显示到聊天页面」
      → 刷新接回的那一通**收成浮标小卡**，页面落聊天页；账、计时、心跳照旧接着走；
        点小卡可展开全屏。关掉「刷新不断话」＝刷新即收口 drop、无小卡（反向对照）。
   B. 「语音通话不该显示联系人的表情，只有视频通话才会显示」
      → .call-expr 语音档 display:none 且 ce-e 空（JS 不掷）；切视频补掷一档、徽可见；
        把 data-kind 强改回 voice 立刻藏（反向对照）。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-resume-expr-' + Date.now());
const SHOT = process.env.XZ_SHOT === '1';
const SHOTDIR = path.join(__dirname, '..', '_shots');
function cleanup() {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
}
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });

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
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const rootDir = path.join(__dirname, '..');
  let server = null;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    if (!(probe.indexOf('序字卡') >= 0 && probe.indexOf('view-chuanxun.js') >= 0)) throw new Error('not ours');
    console.log('  (复用 8766 上已有的本项目 dev server)');
  } catch (e) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
    console.log('  (自起 8766 dev server)');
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
        const d = m.params && m.params.exceptionDetails;
        errors.push(String((d && d.text) || 'exception') + ' :: ' + String((d && d.exception && d.exception.description) || '').slice(0, 300));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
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
    const until = async (expr, ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 6000)) {
        if (await ev(expr)) return true;
        await sleep(150);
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
    /* ⚠ 必须带 _ms token：同 URL 纯 hash 导航不重载，localStorage 种子读不进来 */
    const nav = async () => {
      const tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`typeof XZ === 'object' && !!XZ.data && !!document.querySelector('#chatList')`)) break;
        await sleep(150);
      }
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){var b=document.querySelector('#boot'); if(!b||b.hidden) return true; var s=getComputedStyle(b); return s.pointerEvents==='none'||+s.opacity===0;})()`);
        if (gone) break;
        await sleep(200);
      }
    };
    const lastRec = () => ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return r?JSON.stringify({id:r.id,outcome:r.outcome,connAt:r.connAt,dur:r.durationMs,mode:r.mode}):'';})()`);
    const hangAll = async () => {
      await ev(`(function(){var b=document.querySelector('.call-ov [data-act="end"], .call-mini .cm-hang'); if(b) b.click(); return 1;})()`);
      await until(`!document.querySelector('.call-ov') && !document.querySelector('.call-mini')`, 3000);
    };

    await nav();
    await ev(`localStorage.clear(); sessionStorage.clear()`);
    await nav();
    await ev(`XZ.callSet({ incomingEnable:false, answerProb:100, rejectProb:0, missProb:0, busyProb:0,
      ringMin:1, ringMax:1, voiceGreetProb:0, talkEnable:false, noAutoHangup:true })`);
    /* 2026-12-01：小卡三档（v197）出厂是 deco——收起态，第一次点只「浮出按钮」，
       第二下（或点「展开」）才回全屏。A10 是老口径（当时只有 classic），一直红在这。
       这里把档位钉在 follow（chatMode=boost → classic），测的仍是「点一下小卡展开」；
       deco 档的行为由 A11b 那条反向对照单独守。 */
    await ev(`XZ.callFloatSetStyle ? XZ.callFloatSetStyle('follow') : 'classic'`);
    await ev(`XZ.callSet({ chatMode: 'boost' })`);   /* 2026-12-23 出厂默认改回 decor（不主动开口）；follow 要 classic 得钉在说话档 */

    /* ================= A. 刷新接回：落聊天页＋浮标小卡 ================= */
    console.log('  -- A. 刷新接回落聊天页 --');
    await ev(`XZ.openCall('voice')`);
    ok('A1 新拨通话全屏开出', await until(`!!document.querySelector('.call-ov') && !document.querySelector('.call-ov').hidden`, 3000));
    ok('A2 接通（answerProb=100）', await until(`document.querySelector('.call-ov').dataset.state === 'connected'`, 4000));
    const recBefore = await lastRec();
    ok('A3 账开着（outcome 空、connAt 落）', recBefore.indexOf('"outcome":""') > 0 && recBefore.indexOf('"connAt":0') < 0, recBefore);
    await sleep(1600);   /* 让计时走几秒，刷新后要接着走 */
    const idBefore = JSON.parse(recBefore).id;

    /* 真刷新（同 tab、sessionStorage 活标记保留） */
    await nav();
    await shot('_resume_expr_A_refresh.png');
    ok('A4 刷新后没有全屏通话层', await ev(`!document.querySelector('.call-ov:not([hidden])')`));
    ok('A5 刷新后有浮标小卡', await until(`!!document.querySelector('.call-mini')`, 3000));
    ok('A5b 钉的档位真生效（classic，按钮常显）', await ev(`(function(){var m=document.querySelector('.call-mini');return !!m && m.classList.contains('call-mini--classic');})()`));
    ok('A6 页面在聊天页', await ev(`!!document.querySelector('.view.cx') && !!document.querySelector('#chatList')`));
    ok('A7 账还是那一通、没被收口', await ev(`(function(){var a=XZ.data.calls||[];var r=a[a.length-1];return !!r && String(r.id)==='${idBefore}' && !r.outcome;})()`), idBefore);
    ok('A8 小卡写「语音 · M:SS」', await ev(`(function(){var t=document.querySelector('.call-mini .cm-time');return !!t && /^语音 · \\d+:\\d\\d$/.test(t.textContent);})()`), await ev(`(document.querySelector('.call-mini .cm-time')||{}).textContent`));
    ok('A9 计时接着走（非 0:00 起）', await ev(`(function(){var t=(document.querySelector('.call-mini .cm-time')||{}).textContent||'';var m=/^语音 · (\\d+):(\\d\\d)$/.exec(t);return !!m && (Number(m[1])*60+Number(m[2]))>=2;})()`));
    /* 点小卡展开＝回全屏。⚠ 小卡 restore 挂在 pointerup 上，el.click() 不派发 pointerup
       ——必须真点（项目铁律：交互量具真点，别用 .click() 骗自己）。 */
    const rect = await ev(`(function(){var r=document.querySelector('.call-mini').getBoundingClientRect();return JSON.stringify({x:r.left+30,y:r.top+r.height/2});})()`);
    const pt = JSON.parse(rect);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
    ok('A10 点小卡展开回全屏', await until(`!!document.querySelector('.call-ov:not([hidden])') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000));
    ok('A11 展开后小卡撤掉', await ev(`!document.querySelector('.call-mini')`));
    /* 反向对照（2026-12-01）：deco 档是「收起小卡」，第一下只浮出按钮、不回全屏。
       这一档就是 A10 一直红的真因——旧口径根本没这档。 */
    await ev(`XZ.callFloatSetStyle('deco')`);
    await ev(`(function(){var b=document.querySelector('.call-ov [data-act="min"]'); if(b) b.click(); return !!b;})()`);
    const decoFolded = await until(`(function(){var m=document.querySelector('.call-mini');return !!m && m.classList.contains('call-mini--deco') && m.classList.contains('is-folded');})()`, 3000);
    ok('A11b deco 档收成小卡时是收起态', decoFolded);
    const tapMini = async (dx) => {
      const p = JSON.parse(await ev(`(function(){var r=document.querySelector('.call-mini').getBoundingClientRect();return JSON.stringify({x:r.left+${dx},y:r.top+r.height/2});})()`));
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(150);
    };
    if (decoFolded) await tapMini(14);
    ok('A11c deco 档第一下只浮出按钮、不回全屏',
      await ev(`(function(){var m=document.querySelector('.call-mini');return !!m && !m.classList.contains('is-folded') && !document.querySelector('.call-ov:not([hidden])');})()`));
    if (decoFolded) await tapMini(14);
    ok('A11d deco 档再点一下又收起（翻面，不是展开）',
      await ev(`(function(){var m=document.querySelector('.call-mini');return !!m && m.classList.contains('is-folded') && !document.querySelector('.call-ov:not([hidden])');})()`));
    /* 展开只能走「展开」那枚钮：deco 档的身体点击是翻面，不是展开。 */
    if (decoFolded) {
      await ev(`document.querySelector('.call-mini').classList.remove('is-folded')`);
      const p2 = JSON.parse(await ev(`(function(){var b=document.querySelector('.call-mini .cm-expand');var r=b.getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});})()`));
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p2.x, y: p2.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p2.x, y: p2.y, button: 'left', clickCount: 1 });
    }
    ok('A11e deco 档点「展开」钮才回全屏', await until(`!!document.querySelector('.call-ov:not([hidden])') && document.querySelector('.call-ov').dataset.state === 'connected'`, 3000));
    await hangAll();

    /* 反向对照：关掉「刷新不断话」＝刷新即收口、无小卡无全屏 */
    console.log('  -- A' + 12 + '. 反向对照：关开关刷新即收口 --');
    await ev(`XZ.callSet({ resumeOnReload:false })`);
    await ev(`XZ.openCall('voice')`);
    await until(`document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await nav();
    ok('A12 关开关刷新后无小卡', await ev(`!document.querySelector('.call-mini')`));
    ok('A13 关开关刷新后无全屏', await ev(`!document.querySelector('.call-ov:not([hidden])')`));
    ok('A14 关开关刷新后账记 drop', await ev(`(function(){var a=XZ.data.calls||[];return a.length && a[a.length-1].outcome==='drop';})()`), await lastRec());
    await ev(`XZ.callSet({ resumeOnReload:true })`);

    /* 视频档刷新接回也走浮标，不占聊天页上半屏 */
    console.log('  -- A15. 视频档刷新接回 --');
    await ev(`XZ.openCall('video')`);
    await until(`document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    await nav();
    ok('A15 视频接回也收成浮标', await until(`!!document.querySelector('.call-mini')`, 3000));
    ok('A16 视频接回没占聊天页舞台', await ev(`(function(){var s=document.querySelector('#cxVstage');return !s || s.hidden || !s.classList.contains('on');})()`));
    await hangAll();

    /* ================= B. 表情徽只归视频档 ================= */
    console.log('  -- B. 表情徽视频档专属 --');
    await ev(`XZ.openCall('voice')`);
    await until(`document.querySelector('.call-ov') && document.querySelector('.call-ov').dataset.state === 'connected'`, 4000);
    ok('B1 语音档 call-expr 节点在 DOM（切档不重建）', await ev(`!!document.querySelector('.call-ov .call-expr')`));
    ok('B2 语音档表情徽 display:none', await ev(`(function(){var e=document.querySelector('.call-ov .call-expr');return !!e && getComputedStyle(e).display==='none';})()`));
    ok('B3 语音档 emoji 文本为空（JS 没掷）', await ev(`(function(){var e=document.querySelector('.call-ov .call-expr .ce-e');return !!e && e.textContent.trim()==='';})()`));
    ok('B4 语音档没加 on', await ev(`!document.querySelector('.call-ov .call-expr').classList.contains('on')`));
    await shot('_resume_expr_B_voice.png');
    /* 切到视频：补掷一档、徽可见 */
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);
    ok('B5 切视频 data-kind=video', await ev(`document.querySelector('.call-ov').dataset.kind === 'video'`));
    ok('B6 视频档表情徽可见', await ev(`getComputedStyle(document.querySelector('.call-ov .call-expr')).display !== 'none'`));
    ok('B7 视频档 emoji 有字', await ev(`!!document.querySelector('.call-ov .call-expr .ce-e').textContent.trim()`));
    ok('B8 视频档短句有字', await ev(`!!document.querySelector('.call-ov .call-expr .ce-t').textContent.trim()`));
    await shot('_resume_expr_B_video.png');
    /* 反向对照：把 data-kind 强改回 voice，CSS 应立刻藏；改回 video 应立刻显 */
    await ev(`document.querySelector('.call-ov').dataset.kind='voice'`);
    ok('B9 反向对照：data-kind 改回 voice 立刻藏', await ev(`getComputedStyle(document.querySelector('.call-ov .call-expr')).display === 'none'`));
    await ev(`document.querySelector('.call-ov').dataset.kind='video'`);
    ok('B10 反向对照：data-kind 改回 video 立刻显', await ev(`getComputedStyle(document.querySelector('.call-ov .call-expr')).display !== 'none'`));
    /* 切回语音：清文本与 on */
    await ev(`document.querySelector('.call-ov [data-act="vsw"]').click()`);
    ok('B11 切回语音 emoji 清空', await ev(`document.querySelector('.call-ov .call-expr .ce-e').textContent.trim()===''`));
    ok('B12 切回语音 on 去掉', await ev(`!document.querySelector('.call-ov .call-expr').classList.contains('on')`));
    await hangAll();

    /* 无关异常：控制台红字不作为失败（外部字体/图 404 常见），只打印 */
    if (errors.length) console.log('  (console errors: ' + errors.length + ') ' + errors.slice(0, 3).join(' | '));

    console.log('\n  === ' + pass + ' PASS / ' + fail + ' FAIL ===');
    if (server) server.close();
    try { ws.close(); } catch (e) {}
    chrome.kill();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.error('  量具异常：' + (e && e.stack || e));
    if (server) server.close();
    try { ws.close(); } catch (e) {}
    chrome.kill();
    process.exit(1);
  }
})();
