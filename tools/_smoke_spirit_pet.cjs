/* ===========================================================
   _smoke_spirit_pet.cjs — 虚拟精神体页「按住揉一揉」
   2026-12-05 新增。量五件事：
     ① 静态：pairSVG 给两只各挂 data-who，体内多一层 .sp-squish（受力层）；
        view-spirit 有 petSay／pointer 揉捏段与首次提示的本机旗标；CSS v361 三条规则在；
     ② 整页起来：双猫同框，两只都能认出是谁；
     ③ 真按住揉：手底下那只加 .is-pet、内层真的被压扁（computed transform 不是 none）；
     ④ 揉够一阵：出一句（TA 那只署 TA 的名字，我的那只只报动作），首次提示收走并落本机；
     ⑤ 松手回弹、再显现不重复提示；零控制台异常。
   用法：node tools/_smoke_spirit_pet.cjs（自起 8953；可用 XZ_SERVE=dist 量产物）
   =========================================================== */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const PORT_SRV = 8953;
const ROOT_DIR = process.env.XZ_SERVE === 'dist'
  ? path.join(__dirname, '..', 'dist')
  : path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-spet-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}
process.on('exit', () => { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} });

let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(function staticChecks() {
  console.log('[0] 静态接线');
  const SRC = path.join(__dirname, '..');
  const readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const sp = readSrc('js/spirit.js');
  ok('pairSVG 给两只挂 data-who', /data-who="' \+ whoA/.test(sp) && /data-who="' \+ whoB/.test(sp));
  ok('pairSVG 体内有受力层 .sp-squish', (sp.match(/class="sp-squish"/g) || []).length === 2);
  const vs = readSrc('js/view-spirit.js');
  ok('揉捏段与提示旗标在', /PET_HINT_KEY/.test(vs) && /function petSay/.test(vs) && /pet\.total >= 420/.test(vs));
  ok('提示只出现在第一次', /petHintOn\(\) \? '<span class="sp-pet-tip"/.test(vs));
  const css = readSrc('css/muse-views.css');
  ok('CSS 受力层压扁', /g\[data-who\]\.is-pet \.sp-squish\{[\s\S]{0,120}scale\(1\.08,\.87\)/.test(css));
  ok('CSS 受力层回弹', /\.sp-squish\{[\s\S]{0,160}transform-box:fill-box/.test(css));
  ok('CSS 揉后那句', /\.sp-pet-say\{/.test(css));
})();

(async () => {
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: PORT_SRV, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT_DIR, p);
      if (!fp.startsWith(ROOT_DIR) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(PORT_SRV, '127.0.0.1', r));
  }
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errors = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const mousePressed = (x, y) => send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const mouseMoved = (x, y, down) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: down ? 'left' : 'none', buttons: down ? 1 : 0 });
    const mouseReleased = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });

    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });

    const tok = 'sp' + Date.now();
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('#chatList')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`(function(){ try{ localStorage.clear(); }catch(e){} })()`);
    for (const sel of ['#boot', '.confirm', '.hello-card', '.hello-ok']) {
      await ev(`(function(){ var n=document.querySelector(${JSON.stringify(sel)}); if(n){ var b=n.querySelector('button,[data-act],.ok')||n; b.click(); } })()`).catch(() => {});
      await sleep(140);
    }
    await sleep(250);
    await ev(`(function(){ try{ XZ.closeSheet(); }catch(e){} var h=document.querySelector('.hello'); if(h&&h.parentNode) h.parentNode.removeChild(h); var b=document.querySelector('#boot'); if(b&&b.parentNode) b.parentNode.removeChild(b); location.hash='#/spirit?cid=c0'; })()`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('.view.sppage .sp-cat-svg')`).catch(() => false)) break;
      await sleep(150);
    }
    await sleep(400);

    console.log('\n[1] 双猫与受力层');
    const shape = await ev(`(function(){
      var gs=[].slice.call(document.querySelectorAll('.sp-cat-svg > g'));
      return { n:gs.length, who:gs.map(function(g){return g.getAttribute('data-who');}),
        squish:document.querySelectorAll('.sp-cat-svg .sp-squish').length,
        tip:!!document.querySelector('.sp-pet-tip') };
    })()`);
    ok('双猫同框两只都在', shape.n === 2, JSON.stringify(shape));
    ok('两只都认得出是谁（ta/me）', shape.who.indexOf('ta') >= 0 && shape.who.indexOf('me') >= 0, JSON.stringify(shape.who));
    ok('每只体内都有受力层', shape.squish === 2, String(shape.squish));
    ok('首次来有「按住揉一揉」提示', shape.tip === true);

    console.log('\n[2] 真按住揉');
    const taBox = await ev(`(function(){
      var g=document.querySelector('.sp-cat-svg > g[data-who="ta"]');
      if(!g) return null;
      var r=g.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height*0.62};
    })()`);
    ok('量到 TA 那只的位置', !!taBox, JSON.stringify(taBox));
    const zig = [[28, -12], [44, 14], [18, 34], [-24, 12], [-40, -16], [-16, -34], [22, -30], [46, -8], [24, 22], [-18, 28], [-36, 4], [-8, -24], [26, -12], [42, 14], [16, 30], [-20, 10]];
    await mouseMoved(taBox.x, taBox.y, false);
    await mousePressed(taBox.x, taBox.y);
    let petSeen = false, squished = false, sayText = '', tipGone = false;
    for (let i = 0; i < zig.length; i++) {
      const [dx, dy] = zig[i];
      await mouseMoved(taBox.x + dx, taBox.y + dy, true);
      await sleep(40);
      if (!petSeen) petSeen = await ev(`document.querySelector('.sp-cat-svg > g[data-who="ta"]').classList.contains('is-pet')`);
      if (!squished) {
        squished = await ev(`(function(){ var s=document.querySelector('.sp-cat-svg > g[data-who="ta"] .sp-squish'); return !!s && getComputedStyle(s).transform !== 'none'; })()`);
      }
      if (!sayText) sayText = (await ev(`(function(){ var n=document.querySelector('.sp-pet-say'); return n?n.textContent:''; })()`)) || '';
      if (!tipGone) tipGone = await ev(`!document.querySelector('.sp-pet-tip')`);
    }
    await mouseReleased(taBox.x + 16, taBox.y + 30);
    await sleep(260);
    ok('按住揉时那只被标成 is-pet', petSeen === true);
    ok('内层真的被压扁（computed transform 不是 none）', squished === true);
    ok('揉够一阵出了一句话', !!sayText, sayText);
    ok('TA 那只的话署 TA 的名字', sayText.indexOf('：') > 0, sayText);
    ok('首次提示揉过就收走', tipGone === true);
    ok('首次提示的旗标落本机', (await ev(`localStorage.getItem('xz-spirit-pet-hint')`)) === '1');

    console.log('\n[3] 松手回弹 / 再显现不重复提示');
    ok('松手后 is-pet 摘掉', (await ev(`!document.querySelector('.sp-cat-svg > g[data-who="ta"]').classList.contains('is-pet')`)) === true);
    await ev(`document.querySelector('#spRoll').click()`);
    await sleep(600);
    ok('再显现后提示不再出现', (await ev(`!document.querySelector('.sp-pet-tip')`)) === true);
    ok('再显现后受力层与 data-who 都在', (await ev(`document.querySelectorAll('.sp-cat-svg .sp-squish').length === 2 && !!document.querySelector('.sp-cat-svg > g[data-who="ta"]')`)) === true);

    if (process.env.XZ_SHOT) {
      try {
        /* 重进一次页面并清掉提示旗标：截图里要同时看到首次提示、压扁与揉后那句。 */
        await ev(`(function(){ try{ localStorage.removeItem('xz-spirit-pet-hint'); }catch(e){} location.hash='#/home'; })()`);
        await sleep(500);
        await ev(`location.hash='#/spirit?cid=c0'`);
        for (let i = 0; i < 40 && !await ev(`!!document.querySelector('.view.sppage .sp-cat-svg')`); i++) await sleep(120);
        await sleep(400);
        const dir = path.join(__dirname, '..', '_shots', 'probe');
        fs.mkdirSync(dir, { recursive: true });
        const box = await ev(`(function(){ var g=document.querySelector('.sp-cat-svg > g[data-who="ta"]'); var r=g.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height*.62}; })()`);
        await mouseMoved(box.x, box.y, false);
        await mousePressed(box.x, box.y);
        for (const [dx, dy] of zig) { await mouseMoved(box.x + dx, box.y + dy, true); await sleep(35); }
        await sleep(260);
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(dir, 'spirit_pet.png'), Buffer.from(shot.result.data, 'base64'));
        await mouseReleased(box.x + 16, box.y + 30);
      } catch (e) { console.log('  截图失败：' + e.message); }
    }

    console.log('\n[4] 零异常');
    const realErr = errors.filter(e => !/favicon|net::ERR|Failed to load resource/i.test(e));
    ok('控制台无异常', realErr.length === 0, realErr.join(' | ').slice(0, 260));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error(e && e.stack || String(e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server && server.close(); } catch (e) {}
  }
})();
