/* ===========================================================
   _smoke_survey_back.cjs — 问卷面板能被系统返回撤掉（2026-12-08）
   跑法：node tools/_smoke_survey_back.cjs（自起随机端口 + 无头 Chrome）
         加 XZ_SERVE=dist 量构建产物（静态断言仍读源码）

   用户口径：「点开问卷之后无法返回聊天界面」。

   病根：问卷设计面板（#surveyPanel，打开时挂 .svy-full 铺满视口）是就地面板，
   不在 app.js 的 layerStack 里；backnav.js 的 step() 原来只补认 #askPanel。
   于是 APK 里按系统返回时 canBack 仍是 false —— 第一下只提示「再按一次回桌面」，
   第二下直接把应用缩后台，读起来就是「回不到聊天」。

   守这些：
     A 静态：backnav 认 #surveyPanel 并调 XZ.Survey.close；survey 仍导出 close/isOpen
     B 运行期：打开问卷 → 原生可撤（setCanBack=true）→ 返回撤掉面板、底栏复员
     C 反向：出题面板那条老路照旧（返回先收它）；全收干净后 canBack 回落 false
     D 零控制台异常
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-survey-back-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
};
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

console.log('=== 问卷面板能返回（' + (process.env.XZ_SERVE === 'dist' ? 'dist' : '源码') + '） ===');
console.log('\n[A] 静态：返回栈认问卷面板');
const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const backnav = src('js/backnav.js');
const survey = src('js/survey.js');
ok('A1 backnav 先认 #surveyPanel，并调 XZ.Survey.close',
  /querySelector\('#surveyPanel'\)/.test(backnav) &&
  /!sp\.hidden/.test(backnav) &&
  /XZ\.Survey\.close/.test(backnav));
ok('A2 它排在 #askPanel 之前（问卷是更上层那张）',
  backnav.indexOf("querySelector('#surveyPanel')") < backnav.indexOf("querySelector('#askPanel')"));
ok('A3 survey 仍导出 close / isOpen',
  /XZ\.Survey\s*=\s*\{[\s\S]{0,400}close:\s*close/.test(survey) &&
  /isOpen:\s*isOpen/.test(survey));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((new URL(req.url, 'http://x')).pathname);
  if (p === '/' || !p) p = '/index.html';
  fs.readFile(path.join(SERVE, p), (e, b) => {
    if (e) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream',
      'cache-control': 'no-store' }); res.end(b);
  });
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = +fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = p => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, r => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list;
    for (let i = 0; i < 40; i++) {
      try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const pg = list.find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0; const waits = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') {
        exceptions.push(String((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        exceptions.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
    };
    const send = (m, p) => new Promise(r => { const i = ++id; waits.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
    const ev = async x => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + x.slice(0, 110));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const has = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
    const waitFor = async (expr, ms) => {
      const until = Date.now() + (ms || 6000);
      while (Date.now() < until) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 873, deviceScaleFactor: 3, mobile: true });
    /* 早挂一枚 XZBack 桩：backnav 的轮询/观察器会在开面板时把 canBack 报上来，
       与 APK 里 XzBackNav.Bridge 同一条路。 */
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'window.__canBack=null;window.XZBack={setCanBack:function(v){window.__canBack=v;}};'
    });
    await send('Page.navigate', { url: BASE + '/index.html?' + Date.now() + '#/chuanxun' });
    const booted = await waitFor('!!(window.XZ&&XZ.Survey&&document.body.dataset.view)', 25000);
    ok('打底：页面起来、聊天页在', booted && (await ev('document.body.dataset.view')) === 'chuanxun');
    for (let i = 0; i < 50; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('#boot');if(!b||b.hidden)return true;var s=getComputedStyle(b);return s.pointerEvents==='none'||+s.opacity===0;})()`);
      if (gone) break; await sleep(200);
    }
    await ev(`(function(){var a=document.querySelectorAll('.hello');for(var i=0;i<a.length;i++)a[i].parentNode.removeChild(a[i]);return a.length;})()`);
    for (let i = 0; i < 20; i++) {
      const d = await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b){b.click();return true;}return false;})()`);
      if (!d) break; await sleep(120);
    }
    await sleep(300);

    console.log('\n[B] 打开问卷 → 系统返回能撤掉');
    await ev(`(function(){var b=document.querySelector('[data-act="ask"]');if(b)b.click();return !!b;})()`);
    ok('B1 出题面板打开', await waitFor(`(function(){var p=document.querySelector('#askPanel');return p&&!p.hidden;})()`, 5000));
    await ev(`(function(){var b=document.querySelector('#askPanel [data-act="ask-survey"]');if(b)b.click();return !!b;})()`);
    const surveyOpen = await waitFor(`(function(){var p=document.querySelector('#surveyPanel');return p&&!p.hidden&&p.classList.contains('svy-full');})()`, 5000);
    ok('B2 问卷面板铺满视口（#surveyPanel.svy-full 在）', surveyOpen);
    const hostOn = await ev(`(function(){var p=document.querySelector('#surveyPanel');return !!(p&&p.parentNode&&p.parentNode.classList.contains('svy-host'));})()`);
    ok('B3 底栏被抬到问卷之上（.svy-host 在）', hostOn);
    await sleep(220);
    const canBack = await ev('window.__canBack');
    ok('B4 原生返回灯亮起（setCanBack=true）', canBack === true, { canBack: canBack });
    const r1 = await ev('XZ.nativeBack()');
    ok('B5 按一下返回就撤掉问卷面板', r1 === true, { ret: r1 });
    const closed = await waitFor(`(function(){var p=document.querySelector('#surveyPanel');return !p||p.hidden;})()`, 3000);
    ok('B6 面板收掉、.svy-full 与 .svy-host 都摘了',
      closed &&
      !(await has('#surveyPanel.svy-full')) &&
      !(await ev(`(function(){var p=document.querySelector('#surveyPanel');return !!(p&&p.parentNode&&p.parentNode.classList.contains('svy-host'));})()`)));
    ok('B7 人还在聊天页（底栏与输入框都在）',
      (await ev('document.body.dataset.view')) === 'chuanxun' &&
      await has('.composer #cxInput'));

    console.log('\n[C] 老路照旧：出题面板先收，收干净后灯灭');
    await ev(`(function(){var b=document.querySelector('[data-act="ask"]');if(b)b.click();return !!b;})()`);
    ok('C1 出题面板又开出来', await waitFor(`(function(){var p=document.querySelector('#askPanel');return p&&!p.hidden;})()`, 5000));
    const r2 = await ev('XZ.nativeBack()');
    ok('C2 返回先收出题面板', r2 === true, { ret: r2 });
    ok('C3 收掉后没有任何面板', await waitFor(`(function(){var a=document.querySelector('#askPanel'),s=document.querySelector('#surveyPanel');return (!a||a.hidden)&&(!s||s.hidden);})()`, 3000));
    await sleep(220);
    const canBack2 = await ev('window.__canBack');
    ok('C4 都收干净后返回灯回落 false', canBack2 === false, { canBack: canBack2 });
    const r3 = await ev('XZ.nativeBack()');
    ok('C5 聊天根上再按返回＝没有可撤的层', r3 === false, { ret: r3 });

    ok('D 零控制台异常', exceptions.length === 0, exceptions.slice(0, 3));
    console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
  } catch (e) {
    fail++;
    console.log('  FAIL  运行期异常：' + (e && e.message || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    setTimeout(() => process.exit(fail ? 1 : 0), 300);
  }
})();
