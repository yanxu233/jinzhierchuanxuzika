/* 色点选中态：外圈不许再是「3.5px 实心墨黑」（v283，2026-12-02）
   ------------------------------------------------------------
   用户（截图圈着「底色与字色」第一枚「随」）：「外框是黑色很丑，与我灰白的 UI 不符」。
   老口径（css/muse.css）：`0 0 0 2px var(--bg), 0 0 0 3.5px var(--text)` —— 实心墨黑环 3.5px。
   新口径：留那 2px 纸色留白，外圈收成 1px 的 42% 墨（color-mix，夜间主题跟着翻）。
   量具三件事：
     · 源码：四条规则都改成 color-mix（色点 / ac-dot / 配色色板 / 主色点）；
     · 真测：选中色点的 ring 厚度 = 1px、颜色带透明度；文字胶囊的选中态没被牵连；
     · **反向对照**：现场把老口径注入回去，厚度必须变 1.5px 且颜色不透明 —— 否则量具是空转。
   ⚠ computed 的 color-mix 会算成 `color(srgb … / .42)`，别按 `rgb()` 去比。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8884, CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ring-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) { if (ok) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); } }
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, b) => { if (e) { res.writeHead(404); res.end('nf'); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(b); });
});

/* ---- 源码口径 ---- */
const cssRaw = read('css/muse-views.css');
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
chk('源码：v283 段在（色点选中）', /v283 · 色点选中不再套一圈墨黑/.test(cssRaw));
const rules = [
  ['色点 .lk-b.on', /\.lk-b\.on\{[^}]*color-mix\(in srgb,var\(--text\) 4\d%,transparent\)/],
  ['主色点 .ac-dot.on', /\.ac-dot\.on\{[^}]*color-mix\(in srgb,var\(--accent-2\) 4\d%,transparent\)/],
  ['配色色板 .pal-b.on .pal-chip', /\.pal-b\.on \.pal-chip\{[^}]*color-mix\(in srgb,var\(--text\) 4\d%,transparent\)/],
  ['主色格 .ac-b.on i', /\.ac-b\.on i\{[^}]*color-mix\(in srgb,var\(--text\) 4\d%,transparent\)/]
];
for (const [n, re] of rules) chk('源码：' + n + ' 用 color-mix（不是实心墨）', re.test(css));

const RING = String.raw`(function(){
  function parse(sh){
    var spreads=[],re=/0px 0px 0px ([\d.]+)px/g,m;
    while((m=re.exec(sh)))spreads.push(parseFloat(m[1]));
    var alpha=/\/\s*0?\.\d+/.test(sh)||/rgba\([^)]*,\s*0?\.\d+\s*\)/.test(sh)||/color\(srgb[^)]*\/\s*0?\.\d+/.test(sh);
    return {sh:sh,spreads:spreads,thick:spreads.length>=2?+(spreads[spreads.length-1]-spreads[spreads.length-2]).toFixed(2):null,alpha:alpha};
  }
  var out={};
  var host=document.querySelector('.lk-sw[data-lk]');
  if(host){
    var on=host.querySelector('.lk-b.on'), off=host.querySelector('.lk-b:not(.on)');
    if(on)out.on=parse(getComputedStyle(on).boxShadow);
    if(off)out.off=parse(getComputedStyle(off).boxShadow);
  }
  var pill=document.querySelector('.lk-tx .lk-b.on');
  if(pill)out.pill=parse(getComputedStyle(pill).boxShadow);
  return out;
})()`;

const OLD = String.raw`(function(){
  var st=document.createElement('style');st.id='xz-old-ring';
  st.textContent='.lk-b.on{box-shadow:0 0 0 2px var(--bg),0 0 0 3.5px var(--text)!important}';
  document.head.appendChild(st);return 1})()`;

(async () => {
  await new Promise(r => server.listen(PORT, '127.0.0.1', r));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-proxy-server', '--no-first-run', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws; const exceptions = [];
  try {
    let devPort = 0;
    for (let i = 0; i < 90 && !devPort; i++) { try { devPort = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null; for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown') exceptions.push(m.params.exceptionDetails.text); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (m, p) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method: m, params: p || {} })); });
    const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.result.value;
    const waitFor = async (expr, t) => { const t0 = Date.now(); while (Date.now() - t0 < (t || 12000)) { try { if (await ev(expr)) return true; } catch (e) {} await sleep(200); } return false; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?a=' + Date.now() + '#/home' });
    await waitFor(`!!document.querySelector('.cx-nav')`);
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1})()`);
    await sleep(400);
    await ev(`XZ.openFgBeauty()`);
    await sleep(800);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('button');if(b)b.click();return 1}return 0})()`);
    await sleep(250);

    const r = await ev(RING);
    chk('真测：色板有选中与未选中的色点', !!(r && r.on && r.off), r && Object.keys(r));
    if (r && r.on) {
      chk('选中环厚度 = 1px（实测 ' + r.on.thick + 'px）', r.on.thick === 1, r.on);
      chk('选中环颜色带透明度（不是实心墨）', r.on.alpha === true, r.on.sh);
      chk('未选中的色点没有环', r.off.thick === null || r.off.spreads.length <= 1, r.off);
    }
    if (r && r.pill) {
      chk('文字胶囊的选中态没被牵连（只有 1px 发丝）', !(r.pill.thick >= 2), r.pill);
    }

    /* 反向对照：注入老口径，厚度与透明度必须变回去 */
    await ev(OLD);
    await sleep(200);
    const rOld = await ev(RING);
    chk('反向对照：老口径下厚度变 1.5px（实测 ' + (rOld && rOld.on ? rOld.on.thick : '?') + 'px）', !!(rOld && rOld.on && rOld.on.thick === 1.5), rOld && rOld.on);
    chk('反向对照：老口径下是实心（无透明度）', !!(rOld && rOld.on && rOld.on.alpha === false), rOld && rOld.on && rOld.on.sh);
    await ev(`(function(){var s=document.getElementById('xz-old-ring');if(s)s.remove();return 1})()`);

    /* 夜间主题也得能看见（环跟着 --text 翻） */
    await ev(`(function(){XZ.data.settings.theme='night';XZ.applyTheme();return 1})()`);
    await sleep(400);
    const rNight = await ev(RING);
    chk('夜间主题：环仍带透明度（没变回实心）', !!(rNight && rNight.on && rNight.on.alpha === true), rNight && rNight.on);
    chk('夜间主题：厚度仍是 1px', !!(rNight && rNight.on && rNight.on.thick === 1), rNight && rNight.on);

    chk('零异常', exceptions.length === 0, exceptions);
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill(); server.close();
    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    process.exit(fail ? 1 : 0);
  }
})();
