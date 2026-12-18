/* ===========================================================
   _smoke_chatfloat_icon.cjs — 设置页「聊天小窗」左侧图标重画（2026-12-04）
   跑法：node tools/_smoke_chatfloat_icon.cjs（自带 server，端口 8816）

   量这些：
   A. 源码 DI.float 三段新 path（后层小窗露边＋带尾聊天气泡＋气泡内两行）；
      旧「双矩形」特征不在；反向把新 path 换回旧串，源码判据必须落红。
   B. #/settings 实渲染：.dv-row[data-k=chatfloat] .di svg 挂着新图形，
      24 格 / 1.5 线 / 圆头圆角 / 空心；旁边「通话小窗」仍是话筒＋出箭头（没被串改）。
   C. 反向对照：把 DOM 里的新 path 换回旧图形，判据必须检出（量具不是空转）。
   D. 控制台零异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 8816;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-chatfloat-icon-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const src = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');

const NEW = [
  'M12.6 4.4h4.6a2.4 2.4 0 0 1 2.4 2.4v6.2',
  'M4.2 7.4a2.4 2.4 0 0 1 2.4-2.4h8.6a2.4 2.4 0 0 1 2.4 2.4v6.6a2.4 2.4 0 0 1-2.4 2.4H9.4l-3.4 2.8v-2.8H6.6a2.4 2.4 0 0 1-2.4-2.4Z',
  'M7.4 10h6.4M7.4 12.8h4'
];
const OLD = [
  'M10.6 11.4h8a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Z',
  'M12.6 14.6h4'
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
  const m = /\bfloat:\s*'(<svg[\s\S]*?)<\/svg>'/.exec(text);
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
    '--window-size=430,920', 'about:blank'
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
    if (!await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`, 12000)) {
      throw new Error('首页没挂起来');
    }
    /* 开屏壳退场后再进设置页；别直接 hash 到 #/settings——boot 会把它拉回首页。 */
    for (let i = 0; i < 80; i++) {
      const out = await ev(`(function(){var b=document.getElementById('boot');return !b||b.classList.contains('boot--out')})()`).catch(() => false);
      if (out) break;
      await sleep(150);
    }
    await ev(`XZ.go('settings'); 1`);
    if (!await until(`!!document.querySelector('.dv-row[data-k="chatfloat"] .di svg')`, 8000)) {
      throw new Error('设置页没挂起来');
    }

    console.log('\n[A] 源码常量');
    ok('DI.float 解析得到', !!newInSrc);
    ok('三段新 path 与定稿一致', JSON.stringify(newInSrc) === JSON.stringify(NEW), JSON.stringify(newInSrc));
    ok('旧双矩形已退场', src.indexOf(OLD[0]) < 0 && src.indexOf(OLD[1]) < 0);
    ok('缩放仍按 .9 归一（线宽反除 1.67）', /scale\(\.9\) translate\(-12 -11\.2\)" stroke-width="1\.67"/.test(src));
    ok('反向：源码换回旧串会被判据检出', JSON.stringify(pathsInSource(src.replace(NEW[0], OLD[0]))) !== JSON.stringify(NEW));

    console.log('\n[B] 设置页 DOM 实渲染');
    const dom = await ev(`(function(){var s=document.querySelector('.dv-row[data-k="chatfloat"] .di svg');if(!s)return null;
      return {vb:s.getAttribute('viewBox'),sw:s.getAttribute('stroke-width'),cap:s.getAttribute('stroke-linecap'),
        join:s.getAttribute('stroke-linejoin'),fill:s.getAttribute('fill'),
        innerSw:s.querySelector('g')&&s.querySelector('g').getAttribute('stroke-width'),
        paths:[].map.call(s.querySelectorAll('path'),function(p){return p.getAttribute('d')})};})()`);
    ok('图标挂在「聊天小窗」行左侧', !!dom);
    ok('viewBox 24 格', dom && dom.vb === '0 0 24 24', dom && dom.vb);
    ok('1.5 细线／圆头圆角／空心', dom && dom.sw === '1.5' && dom.cap === 'round' && dom.join === 'round' && dom.fill === 'none');
    ok('g 内线宽反除为 1.67', dom && dom.innerSw === '1.67', dom && dom.innerSw);
    ok('DOM 三段 path 与源码定稿一致', dom && JSON.stringify(dom.paths) === JSON.stringify(NEW), dom && JSON.stringify(dom.paths));
    const neighbor = await ev(`(function(){var r=document.querySelector('.dv-row[data-k="callfloat"] .di svg');if(!r)return null;
      return [].map.call(r.querySelectorAll('path'),function(p){return p.getAttribute('d')});})()`);
    ok('相邻「通话小窗」未被串改', !!neighbor && neighbor.length >= 2 && neighbor[0].indexOf('M5 4h3.4') === 0);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot.result && shot.result.data) {
      fs.mkdirSync(path.join(ROOT, '_shots', 'probe'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', 'probe', 'chatfloat_icon_live.png'), Buffer.from(shot.result.data, 'base64'));
    }

    console.log('\n[C] 反向对照：DOM 换回旧图形必须被检出');
    const revert = await ev(`(function(){var s=document.querySelector('.dv-row[data-k="chatfloat"] .di svg');
      var ps=s.querySelectorAll('path'); ps[0].setAttribute('d',${JSON.stringify(OLD[0])});
      ps[1].setAttribute('d',${JSON.stringify(OLD[1])});
      if(ps[2]&&ps[2].parentNode)ps[2].parentNode.removeChild(ps[2]);
      return [].map.call(s.querySelectorAll('path'),function(p){return p.getAttribute('d')});})()`);
    ok('旧 path 注入成功', JSON.stringify(revert) === JSON.stringify(OLD));
    const after = await ev(`[].map.call(document.querySelectorAll('.dv-row[data-k="chatfloat"] .di svg path'),function(p){return p.getAttribute('d')})`);
    ok('反向：旧双矩形不再匹配定稿', JSON.stringify(after) !== JSON.stringify(NEW));

    console.log('\n[D] 控制台');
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
