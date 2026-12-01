/* ===========================================================
   _smoke_takeout_icon.cjs — 外卖底栏图标定稿（2026-11-28 用户圈图换纸袋）
   跑法：node tools/_smoke_takeout_icon.cjs（自带 server，端口 8804）

   量这些：
   A. 源码 I.takeout 常量＝纸袋（直身袋 + 折口 + 半圆提手），旧梯形特征不在；
   B. 小票卡头 .wm-a-bag 仍用同一枚 I.takeout（一处换、两处同变）；
   C. 底栏 DOM 实渲染 svg：24 格、1.5 线、圆头、三段 path 与常量吻合；
   D. 反向对照：把底栏 path 换回旧梯形，量具必须检得出；
      把源码常量换回旧串，源码判据必须落红。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8804;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-takeout-icon-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const src = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');

const NEW = [
  'M3.6 8.4h16.8v10a2 2 0 0 1-2 2H5.6a2 2 0 0 1-2-2Z',
  'M8.4 8.4V7.2a3.6 3.6 0 0 1 7.2 0v1.2',
  'M3.6 12.2h16.8'
];
const OLD = [
  'M4.4 8.6h15.2l-1.5 10.8a1.7 1.7 0 0 1-1.7 1.4H7.6a1.7 1.7 0 0 1-1.7-1.4Z',
  'M5.2 11.2h13.6',
  'M9.6 8.6V6.4a2.4 2.4 0 0 1 4.8 0v2.2'
];

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const getJSON = (p, port) => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: port, path: p }, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

function pathsInSource(text) {
  const m = /\btakeout:\s*'(<svg[\s\S]*?)<\/svg>'/.exec(text);
  if (!m) return null;
  return (m[1].match(/ d="([^"]+)"/g) || []).map(s => s.slice(4, -1));
}
const newInSrc = pathsInSource(src);

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); }
  }
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=393,852', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list', devPort); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标 port=' + devPort);

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const until = async (expr, ms) => {
      const end = Date.now() + (ms || 4000);
      while (Date.now() < end) { if (await ev(expr)) return true; await sleep(100); }
      return false;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ico=' + navToken + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"] svg')`, 12000)) {
      throw new Error('页面没挂起来');
    }
    await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return true})()`);

    console.log('\n[A] 源码常量');
    ok('I.takeout 常量解析得到', !!newInSrc);
    ok('三段 path 与定稿一致', JSON.stringify(newInSrc) === JSON.stringify(NEW), JSON.stringify(newInSrc));
    ok('旧梯形袋身已退场', src.indexOf(OLD[0]) < 0);
    ok('旧小提手已退场', src.indexOf(OLD[2]) < 0);
    ok('源码反向：换回旧串会被判据检出', JSON.stringify(pathsInSource(src.replace(NEW[0], OLD[0]))) !== JSON.stringify(NEW));

    console.log('\n[B] 小票卡头同一枚');
    ok('wm-a-bag 仍用 I.takeout', /class="wm-a-bag"[^>]*>\s*' \+ I\.takeout/.test(src) || /wm-a-bag[^>]*I\.takeout/.test(src));

    console.log('\n[C] 底栏 DOM 实渲染');
    const dom = await ev(`(function(){var s=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"] svg');if(!s)return null;
      return {vb:s.getAttribute('viewBox'),sw:s.getAttribute('stroke-width'),cap:s.getAttribute('stroke-linecap'),
        join:s.getAttribute('stroke-linejoin'),fill:s.getAttribute('fill'),
        paths:[].map.call(s.querySelectorAll('path'),function(p){return p.getAttribute('d')})};})()`);
    ok('svg 在底栏真实挂着', !!dom);
    ok('viewBox 24 格', dom && dom.vb === '0 0 24 24', dom && dom.vb);
    ok('1.5 细线', dom && dom.sw === '1.5', dom && dom.sw);
    ok('圆头圆角', dom && dom.cap === 'round' && dom.join === 'round');
    ok('空心只描边', dom && dom.fill === 'none');
    ok('三段 path 与源码常量一致', dom && JSON.stringify(dom.paths) === JSON.stringify(NEW), dom && JSON.stringify(dom.paths));

    console.log('\n[D] 反向对照：底栏旧图形必须被检出');
    const revert = await ev(`(function(){var s=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="takeout"] svg');
      var old=${JSON.stringify(OLD)},ps=s.querySelectorAll('path');
      for(var i=0;i<ps.length;i++)ps[i].setAttribute('d',old[i]);
      return [].map.call(ps,function(p){return p.getAttribute('d')});})()`);
    ok('旧 path 注入成功', JSON.stringify(revert) === JSON.stringify(OLD));
    const after = await ev(`[].map.call(document.querySelectorAll('.cx-nav:not(.cx-nav-pop) [data-act="takeout"] svg path'),function(p){return p.getAttribute('d')})`);
    ok('反向：旧梯形不再匹配定稿', JSON.stringify(after) !== JSON.stringify(NEW));

    console.log('\n[E] 控制台');
    ok('无异常', errors.length === 0, errors.join(' | ').slice(0, 160));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 :: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  console.log('\n结果：' + pass + ' 过 / ' + fail + ' 红');
  process.exitCode = fail ? 1 : 0;
})();
