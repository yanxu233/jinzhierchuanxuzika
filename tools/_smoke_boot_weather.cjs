/* 开屏天气窗景（2026-12-04 双模式口径）
   这一支验：
     ① scene 模式冷启动 wx() 落在用户十类天气内，窗外 canvas 上真的画着窗景
        （云、星、太阳在 .boot-out 上；贴着玻璃的雨珠／雪花／花瓣画在 .boot-glass 上，只有带这些零件的档才有像素）；
     ② 窗景模式不显示图片上传引导，开屏层标记当前天气；
     ③ again(type) 强制档：storm 雨丝数、snow 雪数、fog 纱带、wind 风线、clear 光斑各自对上；
     ④ 不带参 again() 多次能掷出不止一档（随机换的判据）；
     ⑤ 整场不动 settings.weather / data-weather / XZ.weather.current()；
     ⑥ 减少动画档照常画（只放慢，不定住）；无 console 异常。
   ⚠ 判断全走产品自己的口：XZ.splash.wx()/parts()/flakes()/pic()、canvas 像素、DOM。
   用法：NODE_PATH 指到 node_modules 那层，直接 node tools/_smoke_boot_weather.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8847, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bootwx-' + Date.now());
const WX = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'sunset', 'night', 'fog', 'afterrain', 'spring'];
const SNOWY = ['snow', 'flake', 'sleet'];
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
    await sleep(1200);
    for (let i = 0; i < 30; i++) {
      if (await ev('!!(window.XZ && XZ.splash && XZ.splash.wx && document.getElementById("boot"))')) break;
      await sleep(200);
    }
    chk('开屏层与天气钩子都在', await ev('!!(window.XZ && XZ.splash && typeof XZ.splash.wx === "function" && document.getElementById("boot"))') === true);
    await ev('XZ.bootModeSet("scene"); XZ.splash.again(); true');
    await sleep(160);

    /* 玻璃 canvas 上非透明像素数：证明天气真的画上去了（不是只掷了个档名） */
    const glassPixels = `((function(){var c=document.querySelector('.boot-glass');if(!c)return -1;
      var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0;
      for(var i=3;i<d.length;i+=4){if(d[i]>8)n++;}return n;})())`;
    /* 窗外 canvas 上非透明像素数：2026-12-20 起窗景（天、云、太阳）整张画在 .boot-out 上，
       晴天这类「没有贴玻璃零件」的档玻璃 canvas 可以是空的——窗外必须满。 */
    const outPixels = `((function(){var c=document.querySelector('.boot-out');if(!c)return {n:0,tot:1};
      var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0;
      for(var i=3;i<d.length;i+=4){if(d[i]>200)n++;}return {n:n,tot:c.width*c.height};})())`;

    /* ① 冷启动：十档内、有零件、空窗也画 */
    const w0 = await ev('XZ.splash.wx()');
    chk('冷启动天气落在十档里', WX.indexOf(w0) >= 0, w0);
    chk('冷启动天气不是「停」', w0 !== 'none', w0);
    /* 冷启动掷到哪一档是随机的：晴天玻璃是空的、日落有暖光斑、雪花走 flakes 不计入 parts，
       parts() 天然因档而异（旧版无脑 >0 会在晴天假红，2026-12-21 实测 20 次红 5 次）。
       这里只验读数是合法整数；各档「真的有零件」由后面强制档用例逐档实验。 */
    const parts0 = await ev('XZ.splash.parts()');
    chk('冷启动天气零件读数合法（各档实验见后面的强制档用例）',
      Number.isInteger(parts0) && parts0 >= 0, { wx: w0, parts: parts0 });
    const p0 = JSON.parse((await ev('JSON.stringify(XZ.splash.pic())')) || '{}');
    chk('这台干净机器没传壁纸（空窗档）', p0.count === 0 && p0.hasPic === false, p0);
    const outN = await ev(outPixels), glassN = await ev(glassPixels);
    chk('空窗的窗外 canvas 整张画着窗景（≥95% 像素是实的）', outN.n > outN.tot * .95, outN);
    chk('玻璃 canvas：带雨丝／雪花／花瓣／风线的档才有像素，别的档是空的（云星太阳不画在玻璃上）',
      /^(rain|storm|afterrain|snow|flake|sleet|spring|wind)$/.test(w0) ? glassN > 0 : glassN === 0, { wx: w0, glass: glassN });
    const guideVisible = await ev('(function(){var g=document.querySelector("#bootGuide");return !!g && !g.hidden})()');
    chk('天气窗景模式不显示图片上传引导', guideVisible === false, guideVisible);
    const sceneLabel = await ev('(function(){var b=document.getElementById("boot");return b?b.getAttribute("data-boot-scene"):""})()');
    chk('窗景模式在开屏层标记当前天气', WX.indexOf(sceneLabel) >= 0, sceneLabel);

    /* 设备天气设置的初值：整场都该保持这个数 */
    const wx0 = await ev('(function(){var s=XZ.data&&XZ.data.settings;return JSON.stringify({w:s&&s.weather,season:s&&s.season,dom:document.documentElement.getAttribute("data-weather"),cur:XZ.weather&&XZ.weather.current?XZ.weather.current():null})})()');

    /* ③ again(type) 强制档：每档的零件数各自对得上，且与设备天气无关 */
    async function replay(type) {
      await ev('XZ.splash.again(' + (type ? JSON.stringify(type) : '') + '); true');
      await sleep(160);
      return {
        wx: await ev('XZ.splash.wx()'),
        parts: Number(await ev('XZ.splash.parts()')),
        flakes: Number(await ev('XZ.splash.flakes()')),
        motion: Number(await ev('XZ.splash.motion()'))
      };
    }
    const storm = await replay('storm');
    chk('强制 storm 档生效', storm.wx === 'storm', storm);
    chk('雷雨是一大片雨丝（parts ≥ 42）', storm.parts >= 42, storm);
    chk('雷雨不下雪花', storm.flakes === 0, storm);
    const snow = await replay('snow');
    chk('强制 snow 档生效', snow.wx === 'snow', snow);
    chk('雪系档复用雪花引擎（flakes > 0）', snow.flakes > 0, snow);
    const fog = await replay('fog');
    chk('强制 fog 档生效', fog.wx === 'fog', fog);
    chk('薄雾是四道灰纱', fog.parts === 4, fog);
    const wind = await replay('wind');
    chk('强制 wind 档生效', wind.wx === 'wind', wind);
    chk('大风是十二条长风线', wind.parts === 12, wind);
    const clear = await replay('clear');
    chk('强制 clear 档生效', clear.wx === 'clear', clear);
    chk('晴天只有一枚柔光斑', clear.parts === 1 && clear.flakes === 0, clear);
    const sleet = await replay('sleet');
    chk('雨夹雪既有雨丝也有雪', sleet.wx === 'sleet' && sleet.parts > 0 && sleet.flakes > 0, sleet);
    chk('强制档画到玻璃上（canvas 有像素）', (await ev(glassPixels)) > 0, await ev(glassPixels));

    /* ④ 空窗也播 + 随机换：不带参连掷 12 次，该见到不止一档 */
    const seen = {};
    for (let i = 0; i < 12; i++) {
      const r = await replay();
      if (WX.indexOf(r.wx) >= 0) seen[r.wx] = 1;
      /* 云、星、花瓣与水珠不计入旧 parts()，统一看 motion()。 */
      if (r.motion <= 0) { fail++; console.log('  ✗ 第 ' + i + ' 次重放没有天气零件'); }
    }
    chk('多次开屏掷出不止一档（随机换）', Object.keys(seen).length > 1, Object.keys(seen));
    chk('这些档都不是「停」', Object.keys(seen).every(k => k !== 'none'), Object.keys(seen));

    /* ⑤ 独立：开屏怎么掷都不改设备天气设置 */
    const wx1 = await ev('(function(){var s=XZ.data&&XZ.data.settings;return JSON.stringify({w:s&&s.weather,season:s&&s.season,dom:document.documentElement.getAttribute("data-weather"),cur:XZ.weather&&XZ.weather.current?XZ.weather.current():null})})()');
    chk('开屏天气不写 settings.weather / season / data-weather', wx1 === wx0, { before: wx0, after: wx1 });

    /* ⑥ 减少动画档照常画（只放慢，不定住） */
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const calm = await replay('rain');
    await sleep(220);
    chk('减少动画档仍抽到天气且有零件', calm.wx === 'rain' && calm.parts > 0, calm);
    chk('减少动画档 canvas 上仍有天气', (await ev(glassPixels)) > 0, await ev(glassPixels));
    await send('Emulation.setEmulatedMedia', { features: [] });

    chk('全程无 console 异常', consoleErrors.length === 0, consoleErrors);
    console.log('\n' + (fail ? '✗ ' : '✓ ') + pass + ' passed, ' + fail + ' failed');
  } catch (e) {
    fail++;
    console.log('  ✗ 量具自身出错：' + (e && e.message));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
