/* 开屏天气背景音（2026-12-01）：开屏那一发天气动画要铺一条自己的背景音
   用户口径：「开屏触发天气没有背景声音」。
   拍板的边界（跟 boot 天气那一支同一套）：
     ① 十档都有声，按开屏自己抽到的档走（不借页面天气的 ambient 底噪）；
     ② 吃同一份 wxNoise 开关/该档音量与静音总闸，关掉就不响；
     ③ 不写 settings.weather / data-weather（开屏天气独立，量具反向断言照旧）；
     ④ 背景音是条小循环：挂着时探针 loop=true，XZ.sound.splashStop() 后渐隐断连
        （loop=false）、不动页面天气底噪；无 console 异常。
   ⚠ 判据全走产品自己的口：XZ.sound.splash()/splashStop()/splashProbe()/XZ.splash.wx()/probe()。
   用法：NODE_PATH 指到 node_modules 那层，直接 node tools/_smoke_splash_sound.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8851, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-splash-sound-' + Date.now());
/* 开屏自己的十档（2026-12-04 起晴天／多云／下雨／雷雨／下雪／日落／夜晚／雾天／雨后／春日）；
   其中多云／日落／春日在 boot.js 的 soundWx() 里借用「晴天」那条音（没单独的音色）。 */
const BOOT_WX = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'sunset', 'night', 'fog', 'afterrain', 'spring'];
const SND_OF = t => ({ cloudy: 'clear', sunset: 'clear', spring: 'clear' })[t] || t;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const consoleErrors = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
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
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf('http://127.0.0.1:' + PORT) === 0));
    if (!page) throw new Error('没找到自己的那枚页签');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(r.error.message);
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text || 'eval error');
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 40; i++) {
      if (await ev('!!(window.XZ && XZ.splash && XZ.sound && XZ.sound.splashProbe)')) break;
      await sleep(200);
    }
    chk('开屏天气背景音钩子都在', await ev('!!(window.XZ && typeof XZ.sound.splash === "function" && typeof XZ.sound.splashStop === "function" && typeof XZ.sound.splashProbe === "function" && typeof XZ.splash.wx === "function")') === true);
    chk('音效接口不吵醒页面天气底噪', await ev('!!(XZ.sound.ambient && XZ.sound.ambient.probe)') === true);

    /* 设备天气设置的初值：整场都该保持这些数。
       ⚠ 先等主页面自己的天气把 data-weather 挂上——它是异步初始化的（冬季自动档会写 snow）：
       不等的话初值读到 null、收尾时页面自己已经写成 snow，就成了「开屏写了页面天气」的假红
       （2026-12-24 记过的既有偶发红，2026-12-26 修稳）。页面天气关着时它永远不来，等满就照常往下走。 */
    for (let i = 0; i < 30; i++) {
      if (await ev('!!document.documentElement.getAttribute("data-weather")')) break;
      await sleep(150);
    }
    const wx0 = await ev('(function(){var s=XZ.data&&XZ.data.settings;return JSON.stringify({w:s&&s.weather,season:s&&s.season,dom:document.documentElement.getAttribute("data-weather"),cur:XZ.weather&&XZ.weather.current?XZ.weather.current():null})})()');

    /* 冷启动（没手势）不许硬出声：探针记到档，但 played 为 false，无异常 */
    const cold = JSON.parse((await ev('JSON.stringify(XZ.sound.splashProbe())')) || '{}');
    chk('冷启动没手势时不硬出声', cold.played === false, cold);
    chk('冷启动记下了这一发天气档（开屏自己的十档之一）', BOOT_WX.indexOf(cold.lastType) >= 0, cold);

    /* 一次真实手势解锁音频（浏览器自动播放策略），之后各档才可能真响 */
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 215, y: 700, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 215, y: 700, button: 'left', clickCount: 1 });
    let unlocked = {};
    for (let i = 0; i < 20; i++) {
      unlocked = JSON.parse((await ev('JSON.stringify(XZ.sound.splashProbe())')) || '{}');
      if (unlocked.ctx === 'running') break;
      await sleep(120);
    }
    chk('手势后音频上下文跑起来了', unlocked.ctx === 'running', unlocked);

    /* ① 开屏自己的十档各响一段（多云／日落／春日走「晴天」那条音） */
    const played = [];
    for (const t of BOOT_WX) {
      const ok = await ev('XZ.sound.splash(' + JSON.stringify(SND_OF(t)) + ')');
      const p = JSON.parse((await ev('JSON.stringify(XZ.sound.splashProbe())')) || '{}');
      played.push({ t, ok, last: p.lastType, played: p.played });
      await sleep(80);
    }
    chk('十档都真响了一段', played.every(x => x.ok === true && x.played === true), played);
    chk('探针记的是当次抽到的档落到的那条音', played.every(x => x.last === SND_OF(x.t)), played);
    /* 开屏重放「多云」：boot.js 把它记成晴天那条音，照旧真响 */
    await ev('XZ.bootModeSet("scene"); XZ.splash.again("cloudy"); true');
    await sleep(150);
    const cv = JSON.parse((await ev('JSON.stringify(XZ.sound.splashProbe())')) || '{}');
    chk('开屏重放多云档：背景音挂的是晴天那条且真响', cv.lastType === 'clear' && cv.played === true && cv.loop === true, cv);

    /* ② 静音、天气音关掉、该档音量 0 都不响 */
    await ev('XZ.sound.setMuted(true); true');
    chk('静音时不响', (await ev('XZ.sound.splash("rain")')) === false, await ev('JSON.stringify(XZ.sound.splashProbe())'));
    await ev('XZ.sound.setMuted(false); true');
    await ev('XZ.sound.ambient.set(false); true');
    chk('天气音关掉时不响', (await ev('XZ.sound.splash("rain")')) === false, await ev('JSON.stringify(XZ.sound.splashProbe())'));
    await ev('XZ.sound.ambient.set(true); true');
    const oldVol = await ev('XZ.sound.ambient.vol("rain")');
    await ev('XZ.sound.ambient.setVol(0,"rain"); true');
    chk('该档音量 0 时不响', (await ev('XZ.sound.splash("rain")')) === false, await ev('JSON.stringify(XZ.sound.splashProbe())'));
    await ev('XZ.sound.ambient.setVol(' + Number(oldVol) + ',"rain"); true');

    /* ③ 开屏重放强制档：背景音跟着那一发的天气走，不动设备天气 */
    await ev('XZ.splash.again("storm"); true');
    await sleep(180);
    const rep = JSON.parse((await ev('JSON.stringify({wx:XZ.splash.wx(),p:XZ.sound.splashProbe()})')) || '{}');
    chk('重放 storm 档时背景音也是 storm 且挂着', rep.wx === 'storm' && rep.p.lastType === 'storm' && rep.p.played === true && rep.p.loop === true, rep);
    const wx1 = await ev('(function(){var s=XZ.data&&XZ.data.settings;return JSON.stringify({w:s&&s.weather,season:s&&s.season,dom:document.documentElement.getAttribute("data-weather"),cur:XZ.weather&&XZ.weather.current?XZ.weather.current():null})})()');
    chk('整场不写 settings.weather / data-weather', wx1 === wx0, { wx0, wx1 });
    chk('页面天气底噪没被开屏声改掉', await ev('XZ.sound.ambient.on()') === true);

    /* ④ splashStop 渐隐断连：探针仍可读、循环摘掉，页面天气底噪照常 */
    await ev('XZ.sound.splashStop(); true');
    await sleep(600);
    const tail = JSON.parse((await ev('JSON.stringify(XZ.sound.splashProbe())')) || '{}');
    chk('splashStop 后循环摘掉、探针仍可读', tail.loop === false && tail.lastType === 'storm' && typeof tail.played === 'boolean', tail);
    chk('全程无 console 异常', consoleErrors.length === 0, consoleErrors.slice(0, 4));
  } catch (e) {
    console.log('  ✗ 脚本异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂');
    process.exit(fail ? 1 : 0);
  }
})();
