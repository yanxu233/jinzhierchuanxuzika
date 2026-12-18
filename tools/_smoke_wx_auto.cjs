/* ===========================================================
   _smoke_wx_auto.cjs — 天气自动模式三态 + 换档交叉淡入淡出（v468，2026-12-18）
   守这些：
     ① 源码：core 出厂 wxAuto:'manual' / wxRealType；winter 三态派生 current()、
        codeToWeather 映射、setAuto/autoFromReal、apply 交叉淡入淡出；app 面板三态胶囊
        与手动点档切回 manual、realWeather 拉取喂 autoFromReal；CSS v468；英译。
     ② 出厂：manual 模式 current()=手动档；三态互斥。
     ③ 昼夜：daynight 模式按 data-theme 派生 clear/glow；切主题跟着换档。
     ④ 跟着真实天气：codeToWeather 映射正确；autoFromReal 只在 real 模式换档，
        写 wxRealType 不碰 weather；反向对照——manual 模式喂码不换档。
     ⑤ 手动接管：自动模式下点档自动切回 manual，档位立即生效不被覆盖。
     ⑥ 交叉淡入淡出：换档瞬间旧层 .atmo--leaving + 新层 .atmo--enter 同时存在，
        过渡后收敛回一层；反向对照——首建/切页不留退场层。
     ⑦ 430/320 不横溢、零页面异常。
   跑法：node tools/_smoke_wx_auto.cjs（源码；XZ_SERVE=dist 跑产物，静态断言仍读源码）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxauto-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
const winter = fs.readFileSync(path.join(ROOT, 'js/winter.js'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
const v468 = (css.match(/v468 · 自动模式三态[\s\S]*$/) || [''])[0];

console.log('\nS. 源码静态断言');
ok('S1 core 出厂 wxAuto:manual / wxRealType 空串',
  /wxAuto:\s*'manual'/.test(core) && /wxRealType:\s*''/.test(core));
ok('S2 winter 三态 autoMode 白名单 + current 派生',
  /function autoMode/.test(winter) && /m === 'real' \|\| m === 'daynight'/.test(winter) &&
  /mode === 'daynight'\) return night\(\) \? 'glow' : 'clear'/.test(winter) &&
  /mode === 'real'/.test(winter));
ok('S3 winter codeToWeather 映射：晴/雾/雨/雪/雷雨',
  /c === 0 \|\| c === 1\) return 'clear'/.test(winter) &&
  /c === 2 \|\| c === 3 \|\| c === 45 \|\| c === 48\) return 'fog'/.test(winter) &&
  /c >= 51 && c <= 67\) return 'rain'/.test(winter) &&
  /c >= 71 && c <= 77\) return 'snow'/.test(winter) &&
  /c >= 95\) return 'storm'/.test(winter));
ok('S4 winter setAuto / autoFromReal 对外口',
  /function setAuto\(mode\)/.test(winter) && /function autoFromReal\(code\)/.test(winter) &&
  /autoMode\(\) !== 'real'\) return false/.test(winter) &&
  /setAuto: setAuto/.test(winter) && /autoFromReal: autoFromReal/.test(winter));
ok('S5 winter 交叉淡入淡出：.atmo--leaving / .atmo--enter + 双 rAF',
  /atmo--leaving/.test(winter) && /atmo--enter/.test(winter) &&
  /requestAnimationFrame\(function \(\) \{\s*requestAnimationFrame/.test(winter) &&
  /ensure\(t, !!fade\)/.test(winter));
ok('S6 winter dropLayer 一次拆干净 + force 建层',
  /querySelectorAll\('\.atmo'\)/.test(winter) && /function ensure\(t, force\)/.test(winter) &&
  /if \(atmo && !force\) return rehome\(\)/.test(winter));
ok('S7 app 面板三态胶囊 + 手动点档切回 manual',
  /id="wxAutoPicks"/.test(app) && /data-a="/.test(app) &&
  /XZ\.season\.setAuto\('manual'\)/.test(app) && /XZ\.season\.setAuto\(mode\)/.test(app));
ok('S8 app realWeather 拉取喂 autoFromReal',
  /XZ\.weather\.autoFromReal\(o\.code\)/.test(app));
ok('S9 CSS v468 自动模式胶囊 + 淡入淡出过渡',
  /\.wx-auto-pick/.test(v468) && /\.wx-auto-pick\.on/.test(v468) &&
  /html\[data-theme="night"\] \.wx-auto-pick\.on/.test(v468) &&
  /\.atmo--leaving,\.atmo--enter\{opacity:0\}/.test(css) &&
  /transition:opacity \.3s ease/.test(css));
ok('S10 英译三态词条 + 动态正则',
  /'跟着真实天气': 'Follow real weather'/.test(en) &&
  /'窗外的天': 'Real weather'/.test(en) &&
  /跟着真实天气 · 现在\(\.\+\)/.test(en));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const SERVE = process.env.XZ_SERVE === 'dist' ? path.join(ROOT, 'dist') : ROOT;
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p || p === '/') p = '/index.html';
    fs.readFile(path.join(SERVE, p), (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,932', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
  let ws;
  try {
    let dp = 0;
    for (let i = 0; i < 80 && !dp; i++) {
      try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!dp) await sleep(150);
    }
    const gj = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: dp, path: p }, (r) => {
        let s = ''; r.on('data', (d) => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await gj('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const waitFor = async (expr, ms) => { for (let i = 0; i * 150 < ms; i++) { if (await ev(expr)) return true; await sleep(150); } return false; };
    const click = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();
        return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      if (!p) return false;
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(380);
      return true;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_to=' + Date.now() + '#/home' });
    await waitFor(`typeof XZ === 'object' && !!XZ.openWeather && !!document.querySelector('.cx-nav')`, 12000);
    await sleep(500);
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();['#boot','.hello','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){if(e.parentNode)e.parentNode.removeChild(e)})});return 1})()`);

    console.log('\nB. 出厂与映射');
    ok('B1 出厂 manual 模式', await ev(`XZ.season.auto()==='manual'`), await ev(`XZ.season.auto()`));
    ok('B2 codeToWeather 晴→clear 雾→fog 雨→rain 雪→snow 雷雨→storm 未知→空',
      await ev(`(function(){var f=XZ.season.codeToWeather;return f(0)==='clear'&&f(1)==='clear'&&f(45)==='fog'&&f(61)==='rain'&&f(71)==='snow'&&f(95)==='storm'&&f(999)===''})()`));

    console.log('\nC. 昼夜模式派生');
    await ev(`XZ.season.setWeather('snow'); XZ.season.setAuto('daynight'); 1`);
    ok('C1 daynight 模式已生效', await ev(`XZ.season.auto()==='daynight'`));
    await ev(`XZ.data.settings.theme='glass'; XZ.applyTheme(); 1`); await sleep(420);
    ok('C2 白天派生 clear', await ev(`XZ.season.weather()==='clear'`), await ev(`XZ.season.weather()`));
    await ev(`XZ.data.settings.theme='night'; XZ.applyTheme(); 1`); await sleep(420);
    ok('C3 夜里派生 glow', await ev(`XZ.season.weather()==='glow'`), await ev(`XZ.season.weather()`));
    ok('C4 自动档不写 weather（手动档原样留着 snow）', await ev(`XZ.data.settings.weather==='snow'`), await ev(`XZ.data.settings.weather`));
    /* 反向对照：显式设 manual 后，夜色不再改天气 */
    await ev(`XZ.season.setAuto('manual'); XZ.season.setWeather('rain'); XZ.data.settings.theme='glass'; XZ.applyTheme(); 1`); await sleep(420);
    ok('C5 反向对照：manual 下切白天不换档（仍 rain）', await ev(`XZ.season.weather()==='rain'`), await ev(`XZ.season.weather()`));
    await ev(`XZ.data.settings.theme='glass'; XZ.applyTheme(); 1`); await sleep(420);

    console.log('\nD. 跟着真实天气');
    await ev(`XZ.season.setWeather('snow'); XZ.season.setAuto('real'); 1`);
    ok('D1 real 模式已生效', await ev(`XZ.season.auto()==='real'`));
    ok('D2 喂雨码换档到 rain', await ev(`XZ.season.autoFromReal(61)===true && XZ.season.weather()==='rain'`), await ev(`XZ.season.weather()`));
    ok('D3 写 wxRealType 不碰 weather', await ev(`XZ.data.settings.wxRealType==='rain' && XZ.data.settings.weather==='snow'`),
      await ev(`({r:XZ.data.settings.wxRealType,w:XZ.data.settings.weather})`));
    ok('D4 同一码再喂不换档（返回 false）', await ev(`XZ.season.autoFromReal(61)===false`));
    /* 反向对照：manual 模式喂码不换档 */
    await ev(`XZ.season.setAuto('manual'); XZ.season.setWeather('snow'); 1`);
    ok('D5 反向对照：manual 下喂晴码不换档（仍 snow）', await ev(`XZ.season.autoFromReal(0)===false && XZ.season.weather()==='snow'`), await ev(`XZ.season.weather()`));

    console.log('\nE. 面板三态 UI + 手动接管');
    await ev(`XZ.season.setAuto('daynight'); XZ.openWeather(); 1`);
    await waitFor(`!!document.querySelector('#wxAutoPicks')`, 6000); await sleep(500);
    ok('E1 面板有三态胶囊三枚', await ev(`document.querySelectorAll('#wxAutoPicks [data-a]').length===3`));
    ok('E2 当前 daynight 胶囊选中', await ev(`document.querySelector('#wxAutoPicks [data-a="daynight"]').classList.contains('on')`));
    /* 手动点档：真鼠标点已被 _smoke_weather 覆盖命中，这里用 DOM click 量「切回 manual」逻辑，
       避开 sheet 入场动画期坐标漂移（诊断确认命中正确、逻辑正确）。 */
    await ev(`(function(){var b=document.querySelector('#wxGrid button[data-wx="sleet"]');if(b)b.click();return 1})()`);
    await sleep(150);
    ok('E3 点档后回到 manual', await ev(`XZ.season.auto()==='manual'`), await ev(`XZ.season.auto()`));
    ok('E4 点档立即生效（sleet，不被自动覆盖）', await ev(`XZ.season.weather()==='sleet'`), await ev(`XZ.season.weather()`));
    await ev(`XZ.closeSheet()`); await sleep(400);

    console.log('\nF. 交叉淡入淡出');
    /* 清干净前面各段留下的层，确保从「一层」基线量起（面板预览克隆也会带 .atmo）。 */
    await ev(`XZ.season.setAuto('manual'); XZ.season.setWeather('snow'); 1`);
    await sleep(420);
    await ev(`(function(){
      var all=document.querySelectorAll('.atmo');
      for(var i=1;i<all.length;i++) if(all[i].parentNode) all[i].parentNode.removeChild(all[i]);
      return 1;
    })()`);
    /* 换档瞬间抓双层：旧层 --leaving + 新层 --enter */
    const fadeSnap = await ev(`(function(){
      var before = document.querySelectorAll('.atmo').length;
      XZ.season.setWeather('rain');
      var leaving = document.querySelectorAll('.atmo--leaving').length;
      var entering = document.querySelectorAll('.atmo--enter').length;
      var total = document.querySelectorAll('.atmo').length;
      return {before:before,leaving:leaving,entering:entering,total:total};
    })()`);
    ok('F1 换档瞬间旧层退场 + 新层进场', fadeSnap && fadeSnap.before === 1 && fadeSnap.leaving === 1 && fadeSnap.entering === 1 && fadeSnap.total === 2, fadeSnap);
    await sleep(520);
    ok('F2 过渡后收敛回一层且无残留退场层', await ev(`document.querySelectorAll('.atmo').length===1 && document.querySelectorAll('.atmo--leaving').length===0`),
      await ev(`document.querySelectorAll('.atmo').length`));
    ok('F3 新层是雨档', await ev(`!!document.querySelector('.atmo .rainfall i')`));
    /* 反向对照：首建（无旧层）不产生退场层 */
    await ev(`(function(){document.querySelectorAll('.atmo').forEach(function(a){if(a.parentNode)a.parentNode.removeChild(a)});return 1})()`);
    await ev(`XZ.season.setWeather('flake'); 1`);
    ok('F4 反向对照：首建只有一层、无退场层', await ev(`document.querySelectorAll('.atmo').length===1 && document.querySelectorAll('.atmo--leaving').length===0`),
      await ev(`({n:document.querySelectorAll('.atmo').length,l:document.querySelectorAll('.atmo--leaving').length})`));

    console.log('\nG. 布局与异常');
    await ev(`XZ.openWeather()`); await waitFor(`!!document.querySelector('#wxAutoPicks')`, 6000); await sleep(300);
    ok('G1 430 宽三态胶囊不横溢', await ev(`(function(){var b=document.body;return document.documentElement.scrollWidth<=window.innerWidth+2})()`),
      await ev(`({sw:document.documentElement.scrollWidth,w:window.innerWidth})`));
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 2, mobile: true });
    await sleep(300);
    ok('G2 320 宽三态胶囊不横溢', await ev(`document.documentElement.scrollWidth<=window.innerWidth+2`),
      await ev(`({sw:document.documentElement.scrollWidth,w:window.innerWidth})`));
    ok('G3 零页面异常', errs.length === 0, errs.slice(0, 5));

    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('量具异常：', e && e.stack || e);
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
