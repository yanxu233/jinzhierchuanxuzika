/* 开屏三档：图片 / 混合 / 随机天气窗景（2026-12-04）
   验的是产品口，不钉实现字面量：
     ① 新档默认 mix，图片概率 50；模式与比例落 settings 与 xz-boot；
     ② image 模式只画照片/空窗，不叠天气零件；
     ③ scene 模式十类天气都能强制重放，四个时段合法，窗外 canvas 真有景色；
     ④ 每日寄语不随天气变；模式切换不写主页面天气设置；
     ⑤ 美化设置「屏幕」格有三枚模式钮与混合比例滑杆，真点能切；
     ⑥ 全程零 console 异常。
   用法：node tools/_smoke_boot_modes.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8854, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-bootmodes-' + Date.now());
const WX = ['clear', 'cloudy', 'rain', 'storm', 'snow', 'sunset', 'night', 'fog', 'afterrain', 'spring'];
const PERIODS = ['morning', 'afternoon', 'dusk', 'night'];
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
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.result && r.result.result.description) || r.result.exceptionDetails.text || 'eval error');
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
    const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
    chk('源码有 bootMode 出厂值', /bootMode\s*:\s*['"]mix['"]/.test(core));
    chk('源码有 bootMix 图片概率出厂值', /bootMix\s*:\s*50/.test(core));
    chk('源码开屏小件会带 bootMode/bootMix', /bootMode\s*:/.test(core.slice(core.indexOf('function writeBoot'), core.indexOf('function writeBoot') + 700)) && /bootMix\s*:/.test(core.slice(core.indexOf('function writeBoot'), core.indexOf('function writeBoot') + 700)));
    chk('设置页有三档接线', /data-boot-mode/.test(app) && /XZ\.bootModeSet/.test(app) && /XZ\.bootMixSet/.test(app));

    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      ready = await ev('!!(window.XZ && XZ.splash && typeof XZ.splash.mode === "function" && typeof XZ.bootMode === "function" && typeof XZ.bootMix === "function" && document.getElementById("boot"))').catch(() => false);
      if (!ready) await sleep(180);
    }
    chk('开屏模式 API 与开屏层都在', ready === true);
    if (!ready) throw new Error('模式 API 未就绪');

    const first = await ev('(function(){return {setting:XZ.bootMode(),mix:XZ.bootMix(),mode:XZ.splash.mode(),wx:XZ.splash.wx(),period:XZ.splash.period(),scene:XZ.splash.scene(),hi:XZ.splash.hi()}})()');
    chk('新档默认混合模式', first && first.setting === 'mix', first);
    chk('混合模式出厂图片概率 50', first && first.mix === 50, first);
    chk('无照片时混合模式落到天气窗景', first && first.mode === 'scene', first);
    chk('冷启动天气是用户十类之一', first && WX.indexOf(first.wx) >= 0, first && first.wx);
    chk('冷启动时段是四档之一', first && PERIODS.indexOf(first.period) >= 0, first && first.period);
    chk('场景元数据与当前模式一致', first && first.scene && first.scene.mode === 'scene' && first.scene.wx === first.wx, first && first.scene);

    const pixels = `(function(){var c=document.querySelector('.boot-out');if(!c)return {n:0,colors:0};var d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0,cs={};for(var i=0;i<d.length;i+=64){if(d[i+3]>8){n++;cs[d[i]+','+d[i+1]+','+d[i+2]]=1;}}return {n:n,colors:Object.keys(cs).length};})()`;
    const px = await ev(pixels);
    chk('天气窗景真的画了窗外景色（多种颜色）', px && px.n > 100 && px.colors > 8, px);

    const hi0 = await ev('XZ.splash.hi()');
    async function replay(type) {
      await ev('XZ.bootModeSet("scene"); XZ.splash.again(' + JSON.stringify(type) + '); true');
      await sleep(140);
      return await ev('(function(){return {mode:XZ.splash.mode(),wx:XZ.splash.wx(),period:XZ.splash.period(),parts:XZ.splash.parts(),flakes:XZ.splash.flakes(),petals:XZ.splash.petals?XZ.splash.petals():0,scene:XZ.splash.scene()}})()');
    }
    for (const type of WX) {
      const r = await replay(type);
      chk('强制天气 ' + type + ' 生效', r && r.wx === type && r.mode === 'scene', r);
      const p = await ev(pixels);
      chk('天气 ' + type + ' 有独立窗外画面', p && p.n > 100 && p.colors > 8, p);
    }
    chk('每日寄语不随天气重掷变句', await ev('XZ.splash.hi()') === hi0, { before: hi0, after: await ev('XZ.splash.hi()') });

    await ev('XZ.bootModeSet("image"); XZ.splash.again(); true');
    await sleep(160);
    const image = await ev('(function(){return {mode:XZ.splash.mode(),parts:XZ.splash.parts(),flakes:XZ.splash.flakes(),pic:XZ.splash.pic(),guide:!document.querySelector("#bootGuide").hidden}})()');
    chk('切到图片模式后不再叠天气零件', image && image.mode === 'image' && image.parts === 0 && image.flakes === 0, image);
    chk('图片模式无照片时仍保留上传引导', image && image.pic && image.pic.hasPic === false && image.guide === true, image);

    await ev('XZ.flush(); true');
    const bootSmall = await ev('(function(){try{return JSON.parse(localStorage.getItem("xz-boot")||"null")}catch(e){return null}})()');
    chk('模式落进开屏小件（冷启动可读）', bootSmall && bootSmall.settings && bootSmall.settings.bootMode === 'image', bootSmall && bootSmall.settings);

    const wxSetting = await ev('JSON.stringify(XZ.data.settings.weather)');
    await replay('rain');
    chk('开屏天气不写主页面天气设置', await ev('JSON.stringify(XZ.data.settings.weather)') === wxSetting);

    await ev('XZ.openBeautySettings("dev"); true');
    for (let i = 0; i < 50; i++) {
      if (await ev('!!document.querySelector("[data-boot-mode]")').catch(() => false)) break;
      await sleep(120);
    }
    const modeBtns = await ev('document.querySelectorAll(".lk-pane[data-p=dev] [data-boot-mode]").length');
    chk('「屏幕」格里有三枚开屏模式钮', modeBtns === 3, modeBtns);
    await ev('(function(){var b=document.querySelector(".lk-pane[data-p=dev] [data-boot-mode=scene]");if(b)b.click();return true})()');
    await sleep(180);
    chk('真点模式钮写回 scene', await ev('XZ.bootMode()') === 'scene');
    await ev('(function(){var b=document.querySelector(".lk-pane[data-p=dev] [data-boot-mode=image]");if(b)b.click();return true})()');
    await sleep(180);
    chk('真点模式钮写回 image', await ev('XZ.bootMode()') === 'image');
    await ev('(function(){var b=document.querySelector(".lk-pane[data-p=dev] [data-boot-mode=mix]");if(b)b.click();return true})()');
    await sleep(180);
    chk('真点模式钮写回 mix', await ev('XZ.bootMode()') === 'mix');
    await ev('(function(){var e=document.querySelector(".lk-pane[data-p=dev] #dbBootMix");if(e){e.value="73";e.dispatchEvent(new Event("input"));}return true})()');
    await sleep(180);
    chk('混合比例滑杆真落账', await ev('XZ.bootMix()') === 73);
    chk('混合比例另一格自动补数', /27/.test(String(await ev('(function(){var e=document.querySelector(".lk-pane[data-p=dev] #dbBootMixScene");return e?e.textContent:""})()'))));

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
