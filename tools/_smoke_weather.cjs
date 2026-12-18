/* 侧边栏天气：真实触摸切换、聊天页可见层级、跨页存活与刷新持久。 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const BASE = process.env.XZ_BASE || 'http://127.0.0.1:8766/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-weather-' + Date.now());
const sleep = ms => new Promise(r => setTimeout(r, ms));
process.on('exit', () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {} try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {} } });
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('PASS ' + name + (extra ? ' :: ' + extra : '')); } else { fail++; console.log('FAIL ' + name + (extra ? ' :: ' + extra : '')); } }
function getJSON(port, p) { return new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej)); }
(async () => {
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--no-proxy-server', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) { try { port = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch (e) {} if (!port) await sleep(120); }
    let list; for (let i = 0; i < 40; i++) { try { list = await getJSON(port, '/json/list'); if (list && list.length) break; } catch (e) {} await sleep(200); }
    ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined; };
    const point = async sel => ev(`(() => { const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; const r=e.getBoundingClientRect(); const x=r.left+r.width/2,y=r.top+r.height/2; const h=document.elementFromPoint(x,y); return {x,y,hit:h&&h.outerHTML.slice(0,180),rect:{x:r.x,y:r.y,w:r.width,h:r.height}}; })()`);
    const click = async (sel, touch) => { const p = await point(sel); if (!p) return null; if (touch) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, radiusX: 4, radiusY: 4, force: 1, id: 1 }] }); await sleep(70); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else { await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 }); } await sleep(350); return p; };
    const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(__dirname, '..', '_shots', name), Buffer.from(r.result.data, 'base64')); };
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?weather_probe=' + Date.now() + '#/home' });
    for (let i = 0; i < 100 && !await ev(`!!document.querySelector('.cx-nav')`); i++) await sleep(100);
    await ev(`if(XZ.splash)XZ.splash.hide();var x=document.querySelector('.hello-x');if(x)x.click();1`);
    for (let i = 0; i < 80 && !await ev(`(()=>{const b=document.querySelector('.boot');return !b||b.classList.contains('boot--out')})()`); i++) await sleep(100);
    await sleep(800);
    /* 公告卡是开屏退场之后才创建的（0.3.266 起「不点不关」）：固定时点去点会扑空，
       卡盖住页面中段，后面打在「下雨」格上的真点全落在 .hello-note 上静默丢掉
       （2026-12-01 实锤：rain point 的 hit 是 hello-note）。照 _smoke_drawer_tidy
       的口径：轮询等它出现再收掉，只动量具，不碰应用代码。 */
    for (let i = 0; i < 30 && !await ev(`!!document.querySelector('.hello')`); i++) await sleep(100);
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var ok=document.querySelector('.hello-ok');if(ok)try{ok.click()}catch(e){}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
    await sleep(200);
    /* 真时钟过 23 点：新档会按 ask 档弹夜间免打扰问询，.confirm 盖住所有点击点。
       这一支量的是天气按钮，先按「先不用」关掉它。 */
    await ev(`(()=>{for(var i=0;i<8;i++){var c=document.querySelector('.confirm');if(!c)break;var bs=[].slice.call(c.querySelectorAll('button'));var b=bs.filter(function(x){return /先不用|别再问我|不用了/.test(x.textContent);})[0]||bs[bs.length-1];if(!b)break;b.click();}return 1;})()`);
    await sleep(200);
    const before = await ev(`({weather:XZ.season.weather(), saved:XZ.data.settings.weather, atmo:document.querySelector('.atmo')&&document.querySelector('.atmo').innerHTML.slice(0,100), parent:document.querySelector('.atmo')&&document.querySelector('.atmo').parentElement.className})`);
    console.log('before', before);
    await shot('_weather_snow.png');
    const menuPoint = await click('.cx-fab[data-act="menu"]');
    console.log('menu point', menuPoint);
    ok('真点击打开抽屉', await ev(`!!document.querySelector('.drawer-ov')`));
    const weatherPoint = await click('.dw-wxg-sim', true);
    console.log('weather point', weatherPoint);
    ok('真触摸打开天气面板', await ev(`!!document.querySelector('.sheet') && document.querySelector('.sheet').textContent.indexOf('安安静静')>=0`), await ev(`document.querySelector('.sheet')&&document.querySelector('.sheet').className`));
    const rainPoint = await click('#wxGrid button[data-wx="rain"]', true);
    console.log('rain point', rainPoint);
    ok('触摸“下雨”更新状态', await ev(`XZ.season.weather()==='rain'`), await ev(`XZ.season.weather()`));
    ok('下雨按钮选中', await ev(`document.querySelector('#wxGrid button[data-wx="rain"]').classList.contains('on')`));
    ok('html 天气属性更新', await ev(`document.documentElement.dataset.weather==='rain'`));
    ok('天气层换成雨丝', await ev(`!!document.querySelector('.atmo .rainfall i')`), await ev(`document.querySelector('.atmo')&&document.querySelector('.atmo').innerHTML.slice(0,150)`));
    ok('天气层位于聊天背景之上', await ev(`document.querySelector('.atmo').parentElement===document.querySelector('.view.cx')`));
    await ev(`XZ.closeSheet()`); await sleep(250);
    await shot('_weather_rain.png');
    await ev(`location.hash='#/cards'`); await sleep(700);
    ok('切页后天气层不重复且不挡内容', await ev(`document.querySelectorAll('.atmo').length===1 && document.querySelector('.atmo').parentElement.id==='app'`));
    await ev(`location.hash='#/home'`); await sleep(700);
    ok('回聊天后天气层重新位于背景之上', await ev(`document.querySelectorAll('.atmo').length===1 && document.querySelector('.atmo').parentElement===document.querySelector('.view.cx') && !!document.querySelector('.atmo .rainfall i')`));
    await ev(`XZ.flush()`);
    ok('天气已写入存档', await ev(`JSON.parse(localStorage.getItem('xuzika-v1')).settings.weather==='rain'`));
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 100 && !await ev(`!!document.querySelector('.cx-nav')`); i++) await sleep(100);
    await ev(`if(XZ.splash)XZ.splash.hide();1`); await sleep(300);
    ok('刷新后仍为下雨', await ev(`XZ.season.weather()==='rain'`), await ev(`XZ.season.weather()`));
    ok('刷新后仍有雨丝层', await ev(`!!document.querySelector('.atmo .rainfall i')`));
    /* 2026-11-26 新增四档：各自有独立的那一层，且不偷冬天底色。 */
    await ev(`XZ.weather.setWeather('storm')`); await sleep(350);
    ok('新档雷雨能选中', await ev(`XZ.season.weather()==='storm'`));
    ok('雷雨有雨丝与远光', await ev(`!!document.querySelector('.atmo .rainfall i') && !!document.querySelector('.atmo .atmo-rumble')`));
    ok('雷雨不带冬天底色', await ev(`!document.documentElement.hasAttribute('data-season') && XZ.data.settings.season==='none'`));
    await ev(`XZ.weather.setWeather('wind')`); await sleep(350);
    ok('大风有长风线与纱', await ev(`!!document.querySelector('.atmo .atmo-windveil') && document.querySelectorAll('.atmo .rainfall i').length>=5`));
    await ev(`XZ.weather.setWeather('afterrain')`); await sleep(350);
    ok('雨后有水珠', await ev(`!!document.querySelector('.atmo .atmo-drops')`));
    await ev(`XZ.weather.setWeather('clear')`); await sleep(350);
    ok('晴天只有淡光', await ev(`!!document.querySelector('.atmo .atmo-warm') && !document.querySelector('.atmo .rainfall')`));
    /* 雪色两档（2026-12-01）：白＝html[data-snowcolor] 挂上、雪花染白；冰蓝＝回默认。
       雪花颜色读的是 .flake 的 computed background-color（白天＝rgb(247,248,249)）。 */
    await ev(`XZ.weather.setWeather('snow')`); await sleep(350);
    await ev(`XZ.weather.setSnowColor('white')`); await sleep(200);
    ok('雪色白：属性挂上', await ev(`document.documentElement.dataset.snowcolor==='white'`));
    ok('雪色白：雪花染白', await ev(`(document.querySelector('.atmo .flake')?getComputedStyle(document.querySelector('.atmo .flake')).backgroundColor:'')==='rgb(247, 248, 249)'`), await ev(`document.querySelector('.atmo .flake')?getComputedStyle(document.querySelector('.atmo .flake')).backgroundColor:'no-flake'`));
    ok('雪色白：写入存档', await ev(`JSON.parse(localStorage.getItem('xuzika-v1')).settings.snowColor==='white'`));
    await ev(`XZ.weather.setSnowColor('ice')`); await sleep(200);
    ok('雪色冰蓝：属性摘下', await ev(`!document.documentElement.hasAttribute('data-snowcolor')`));
    ok('雪色冰蓝：雪花染回冰蓝', await ev(`(document.querySelector('.atmo .flake')?getComputedStyle(document.querySelector('.atmo .flake')).backgroundColor:'')==='rgb(138, 167, 189)'`), await ev(`document.querySelector('.atmo .flake')?getComputedStyle(document.querySelector('.atmo .flake')).backgroundColor:'no-flake'`));
    ok('无 JS 异常', errors.length === 0, errors.join(' | '));
    console.log(`RESULT ${pass} pass / ${fail} fail`);
    process.exitCode = fail ? 1 : 0;
  } finally { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }
})();
