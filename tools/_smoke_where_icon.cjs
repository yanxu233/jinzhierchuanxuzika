/* ===========================================================
   _smoke_where_icon.cjs — 长按菜单「从别处引用」图标重画（2026-12-04）
   跑法：node tools/_smoke_where_icon.cjs（自带 server，端口 8822）

   旧图是「两段开口弧＋一条斜线」，18px 菜单里读成一条歪扭 S 线，认不出链条。
   新版 I.where 改成两条相扣曲线，24 格 1.5 细线、圆头圆角。

   量这些：
   A. 源码 I.where 两段新 path、旧三段退场；反向把新串换回旧串，判据必须落红。
   B. 真长按出菜单：body > .msg-menu [data-mm=xquote] 的 svg 挂新图，
      24 格 / 1.5 线 / 圆头圆角 / 空心；相邻「引用」气泡未被串改。
   C. 反向对照：把 DOM 里的新 path 换回旧图，判据必须检出（量具不是空转）。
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
const PORT = 8822;
const BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-where-icon-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const src = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');

const NEW = [
  'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
  'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'
];
const OLD = [
  'M10 14l4-4',
  'M8.4 15.6 6.9 17.1a3.5 3.5 0 0 1-5-5l1.5-1.5',
  'M15.6 8.4l1.5-1.5a3.5 3.5 0 0 1 5 5l-1.5 1.5'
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
  const m = /\bwhere:\s*'(<svg[\s\S]*?)<\/svg>'/.exec(text);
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
    '--window-size=430,900', 'about:blank'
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
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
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
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });

    const navToken = String(Date.now()) + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ico=' + navToken + '#/home' });
    if (!await until(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`, 12000)) {
      throw new Error('首页没挂起来');
    }
    /* 开屏壳退场（它的 .hello-card 会挡住长按） */
    for (let i = 0; i < 80; i++) {
      const out = await ev(`(function(){var b=document.getElementById('boot');return !b||b.classList.contains('boot--out')})()`).catch(() => false);
      if (out) break;
      await sleep(150);
    }
    await ev(`(function(){var c=document.querySelector('.confirm');if(c&&c.textContent.indexOf('夜里免打扰')>=0){var b=c.querySelector('[data-r="off"]');if(b)b.click();}return 1;})()`);
    await sleep(150);
    /* 开屏公告卡会盖住菜单；它在开屏 dismiss 700ms 后才挂，等它出现再点「确认进入」
       （量具自己点，别在 boot 开后门）。close() 有 450ms 退场动画，等它摘净。 */
    for (let i = 0; i < 80; i++) {
      if (await ev(`!!document.querySelector('.hello-ok')`)) break;
      await sleep(150);
    }
    await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();return 1;})()`);
    await sleep(650);

    /* 常驻监视开着，菜单才会多「从别处引用」（量具只测图标，不测监视逻辑，直接 stub）。
       2026-12-24 起还得真有第二段对话可挑（单联系人时这一项不摆），补一位联系人。 */
    await ev(`(function(){
      if (XZ.contacts().length < 2) XZ.addContact({ name: '量具乙' });
      XZ.watchAlways = function(){ return true; };
      XZ.behaviorOf(XZ.contactId()).pokeProb = 0;
      XZ.push('me', '量具-从别处引用图标检查', null);
      XZ.touch();
      return 1;
    })()`);
    await sleep(300);
    const myMid = await ev(`XZ.chat().msgs[XZ.chat().msgs.length-1].id`);

    /* 真长按：pointerdown → 等 → pointerup（跟 _smoke_msg_menu 同款） */
    const r = await ev(`(function(){var el=document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble');if(!el)return null;var b=el.getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)};})()`);
    if (!r) throw new Error('找不到刚造的消息气泡');
    await ev(`(function(){var el=document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
    await sleep(650);
    await ev(`(function(){var el=document.querySelector('.msg[data-mid="${myMid}"] .msg-bubble');if(el)el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,cancelable:true,clientX:${r.x},clientY:${r.y},button:0,pointerId:7,isPrimary:true}));})()`);
    await sleep(100);

    console.log('\n[A] 源码常量');
    ok('I.where 解析得到', !!newInSrc, JSON.stringify(newInSrc));
    ok('两段新 path 与定稿一致', JSON.stringify(newInSrc) === JSON.stringify(NEW), JSON.stringify(newInSrc));
    ok('旧三段 path 已退场', OLD.every(p => src.indexOf(p) < 0));
    ok('反向：源码换回旧串会被判据检出', JSON.stringify(pathsInSource(src.replace(NEW[0], OLD[0]))) !== JSON.stringify(NEW));

    console.log('\n[B] 长按菜单 DOM 实渲染');
    const items = await ev(`(function(){var m=document.querySelector('body > .msg-menu');if(!m)return null;return [].map.call(m.querySelectorAll('.mm-i'),function(b){return b.textContent.trim()});})()`);
    ok('菜单出现且有「从别处引用」', Array.isArray(items) && items.indexOf('从别处引用') >= 0, JSON.stringify(items));
    const dom = await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm="xquote"]');if(!b)return null;var s=b.querySelector('svg');if(!s)return null;
      return {vb:s.getAttribute('viewBox'),sw:s.getAttribute('stroke-width'),cap:s.getAttribute('stroke-linecap'),
        join:s.getAttribute('stroke-linejoin'),fill:s.getAttribute('fill'),
        paths:[].map.call(s.querySelectorAll('path'),function(p){return p.getAttribute('d')})};})()`);
    ok('图标挂在「从别处引用」按钮左侧', !!dom);
    ok('viewBox 24 格', dom && dom.vb === '0 0 24 24', dom && dom.vb);
    ok('1.5 细线／圆头圆角／空心', dom && dom.sw === '1.5' && dom.cap === 'round' && dom.join === 'round' && dom.fill === 'none');
    ok('DOM 两段 path 与源码定稿一致', dom && JSON.stringify(dom.paths) === JSON.stringify(NEW), dom && JSON.stringify(dom.paths));
    const neighbor = await ev(`(function(){var b=document.querySelector('body > .msg-menu [data-mm="quote"]');if(!b)return null;var s=b.querySelector('svg');return s?[].map.call(s.querySelectorAll('path'),function(p){return p.getAttribute('d')}):null;})()`);
    ok('相邻「引用」气泡未被串改', !!neighbor && neighbor.length >= 1 && neighbor[0].indexOf('M20 12.4') === 0, JSON.stringify(neighbor));
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    if (shot.result && shot.result.data) {
      fs.mkdirSync(path.join(ROOT, '_shots', 'probe'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '_shots', 'probe', 'where_icon_live.png'), Buffer.from(shot.result.data, 'base64'));
    }

    console.log('\n[C] 反向对照：DOM 换回旧图必须被检出');
    const revert = await ev(`(function(){var s=document.querySelector('body > .msg-menu [data-mm="xquote"] svg');
      var ps=s.querySelectorAll('path'); ps[0].setAttribute('d',${JSON.stringify(OLD[0])});
      ps[1].setAttribute('d',${JSON.stringify(OLD[1])});
      var p2=document.createElementNS('http://www.w3.org/2000/svg','path');
      p2.setAttribute('d',${JSON.stringify(OLD[2])}); s.appendChild(p2);
      return [].map.call(s.querySelectorAll('path'),function(p){return p.getAttribute('d')});})()`);
    ok('旧 path 注入成功', JSON.stringify(revert) === JSON.stringify(OLD), JSON.stringify(revert));
    const after = await ev(`[].map.call(document.querySelectorAll('body > .msg-menu [data-mm="xquote"] svg path'),function(p){return p.getAttribute('d')})`);
    ok('反向：旧图不再匹配定稿', JSON.stringify(after) !== JSON.stringify(NEW));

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
  process.exit(fail ? 1 : 0);
})();
