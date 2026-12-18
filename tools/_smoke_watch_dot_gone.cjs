/* 监视期那两粒「灰点」都已撤（2026-12-03 用户两轮口径）
   ① 源码：muse-views.css 不再有 body.xz-watch-on .topbar .tb-title::after 绘制规则，
      也不再有 .dw-tool.has-watch::before 绘制规则（晚场：侧边栏齿轮右上角那个点，删掉）；
      watchChromePaint 仍写 body.xz-watch-on（别的钩子照用），但不再给齿轮 toggle has-watch；
   ② 运行期：挂上 xz-watch-on 后进设置页，.tb-title::after 的 content 为 none（不画点）；
      开抽屉后齿轮也不带 has-watch、::before 不画；
   ③ 反向对照：临时注入旧规则（顶栏那枚／齿轮那枚），content 立刻变成 ""、宽度 > 0（点回来），
      证明判据不是空转；
   ④ 零异常。
   自起 HTTP 服务（8978），PROFILE 自清。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8978, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wdot-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + '   -> ' + JSON.stringify(got)); }
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

console.log('[1] 源码口径');
const css = read('css/muse-views.css');
const core = read('js/core.js');
chk('顶栏标题后的灰点绘制规则已撤', !/body\.xz-watch-on\s+\.topbar\s+\.tb-title::after\s*\{[^}]*content:/.test(css));
chk('body.xz-watch-on 类仍由 watchChromePaint 写', /classList\.toggle\('xz-watch-on', on\)/.test(core));
chk('抽屉齿轮的监视点绘制规则已撤', !/\.dw-tool\.has-watch::before\s*\{[^}]*content:/.test(css));
chk('watchChromePaint 不再给齿轮挂 has-watch', !/classList\.toggle\('has-watch'/.test(core));
chk('抽屉重建那段也不再给齿轮挂 has-watch', !/classList\.toggle\('has-watch'/.test(read('js/app.js')));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p === '/' || p === '') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' });
    res.end(buf);
  });
});

(async () => {
  await new Promise((res) => server.listen(PORT, '127.0.0.1', res));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=393,873', 'about:blank'], { stdio: 'ignore' });

  let ws;
  const exceptions = [];
  try {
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
    const page = (list || []).find(t => t.type === 'page' && !/^(chrome|devtools):/.test(t.url || ''));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (evt) => {
      const m = JSON.parse(evt.data);
      if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result && r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
      if (r.result && r.result.error) throw new Error(r.result.error.message);
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, timeout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < (timeout || 9000)) {
        try { const v = await ev(expr); if (v) return v; } catch (e) {}
        await sleep(200);
      }
      return null;
    };

    console.log('[2] 运行期：设置页顶栏');
    await send('Page.navigate', { url: BASE + '?_wdot=' + Date.now() });
    await waitFor('!!(window.XZ && document.body && document.body.dataset.view)', 15000);
    /* 关掉开屏三件套（真点，别用 el.click 绕 pointer-events） */
    for (let i = 0; i < 20; i++) {
      const gone = await ev(`(function(){var b=document.querySelector('.hello-ok');if(b)b.click();var c=document.querySelector('.confirm button');if(c)c.click();return !document.querySelector('.hello') && !document.querySelector('.confirm');})()`);
      if (gone) break;
      await sleep(250);
    }
    await ev(`XZ.go('settings')`);
    await waitFor(`!!(document.querySelector('.stpage .topbar .tb-title') && XZ.view === 'settings')`, 9000);

    /* 强制挂上监视态，模拟「有人在看」 */
    await ev(`document.body.classList.add('xz-watch-on')`);
    const off = await ev(`(function(){var t=document.querySelector('.stpage .topbar .tb-title');return t?getComputedStyle(t,'::after').content:null;})()`);
    chk('监视态下顶栏标题后不再画点（content:none）', off === 'none', off);

    console.log('[2b] 虚拟精神体页顶栏（同一个 .tb-title，撤场规则应一并覆盖）');
    await ev(`XZ.go('spirit')`);
    await waitFor(`!!(document.querySelector('.sppage .topbar .tb-title') && XZ.view === 'spirit')`, 9000);
    const sp = await ev(`(function(){var t=document.querySelector('.sppage .topbar .tb-title');return t?getComputedStyle(t,'::after').content:null;})()`);
    chk('精神体页顶栏也不画点（content:none）', sp === 'none', sp);
    await ev(`XZ.go('settings')`);
    await waitFor(`!!document.querySelector('.stpage .topbar .tb-title')`, 9000);
    await ev(`document.body.classList.add('xz-watch-on')`);

    /* 抽屉齿轮那枚点也撤了（2026-12-03 晚）：监视态下齿轮不带 has-watch、::before 不画 */
    await ev(`XZ.openDrawer()`);
    await sleep(300);
    await ev(`XZ.watchChromePaint()`);
    const gear = await ev(`(function(){var g=document.querySelector('.dw-tool[data-k="device"]');if(!g)return null;var cs=getComputedStyle(g,'::before');return (g.classList.contains('has-watch')?'HAS':'-') + '|' + cs.content + '|' + parseFloat(cs.width);})()`);
    chk('监视态下抽屉齿轮不再挂 has-watch', !!gear && String(gear).indexOf('HAS') !== 0, gear);
    chk('齿轮上不画点（content:none）', !!gear && /^-\|none\|/.test(String(gear)), gear);
    await ev(`XZ.closeDrawer()`);
    await sleep(200);

    console.log('[3] 反向对照：临时注入旧规则，点应回来');
    await ev(`(function(){var s=document.createElement('style');s.id='wdOld';s.textContent='body.xz-watch-on .topbar .tb-title::after{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;margin-left:7px;background:var(--text-3)}';document.head.appendChild(s);})()`);
    const on = await ev(`(function(){var t=document.querySelector('.stpage .topbar .tb-title');return t?getComputedStyle(t,'::after').content:null;})()`);
    chk('旧规则回来后点真的画出来（判据非空转）', on === '""', on);
    await ev(`(function(){var s=document.getElementById('wdOld');if(s)s.remove();})()`);
    const back = await ev(`(function(){var t=document.querySelector('.stpage .topbar .tb-title');return t?getComputedStyle(t,'::after').content:null;})()`);
    chk('摘掉旧规则后点又消失', back === 'none', back);

    console.log('[3b] 反向对照：临时注入旧齿轮点规则，点应回来');
    await ev(`XZ.openDrawer()`);
    await sleep(300);
    await ev(`(function(){var s=document.createElement('style');s.id='wdGear';s.textContent='.dw-tool.has-watch::before{content:""!important;position:absolute;top:5px;right:5px;width:5px;height:5px;border-radius:50%;background:var(--text-3)}';document.head.appendChild(s);var g=document.querySelector('.dw-tool[data-k="device"]');if(g)g.classList.add('has-watch');})()`);
    const gearOn = await ev(`(function(){var g=document.querySelector('.dw-tool[data-k="device"]');if(!g)return null;var cs=getComputedStyle(g,'::before');return cs.content + '|' + parseFloat(cs.width);})()`);
    chk('旧规则＋has-watch 后齿轮点真的画出来（判据非空转）',
      !!gearOn && !/^none\|/.test(String(gearOn)) && parseFloat(String(gearOn).split('|')[1]) > 0, gearOn);
    await ev(`(function(){var s=document.getElementById('wdGear');if(s)s.remove();var g=document.querySelector('.dw-tool[data-k="device"]');if(g)g.classList.remove('has-watch');})()`);
    const gearBack = await ev(`(function(){var g=document.querySelector('.dw-tool[data-k="device"]');if(!g)return null;var cs=getComputedStyle(g,'::before');return cs.content + '|' + parseFloat(cs.width);})()`);
    chk('摘掉后齿轮点又消失（content:none）', !!gearBack && /^none\|/.test(String(gearBack)), gearBack);
    await ev(`XZ.closeDrawer()`);
    await sleep(200);

    console.log('[4] 收尾');
    chk('零页面异常', exceptions.length === 0, exceptions);
  } catch (e) {
    fail++; console.log('  FAIL  运行异常 -> ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    try { server.close(); } catch (e) {}
  }
  console.log('\n==== 监视点撤场量具（顶栏＋抽屉齿轮）：' + pass + ' 过 / ' + fail + ' 红 ====');
  process.exit(fail ? 1 : 0);
})();
