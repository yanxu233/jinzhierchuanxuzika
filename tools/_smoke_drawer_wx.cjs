/* ===========================================================
   _smoke_drawer_wx.cjs — 侧边栏顶部两个正方形天气小组件（2026-12-15）
   跑法：node tools/_smoke_drawer_wx.cjs（自起 8899 server）
   守：① 顶部原头像/名字/状态区已删，换成两个正方形小组件并排；
       ② 左＝真实天气（联网拉取 Open-Meteo，缓存＋详情面板＋手动刷新）；
       ③ 右＝模拟天气（显示当前档、点击打开天气面板）；
       ④ 底栏天气钮换成消息提醒，设置目录不再摆第二条；
       ⑤ 零页面异常。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = Number(process.env.DWX_PORT) || 8899;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-wx-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

function staticChecks() {
  const app = fs.readFileSync(path.join(ROOT, 'js', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css', 'muse-views.css'), 'utf8');
  const toolsDef = (app.match(/var TOOLS = \[([\s\S]*?)\];/) || [])[1] || '';
  const dvDef = (app.match(/var DV_SETS = \[([\s\S]*?)\n  \];/) || [])[1] || '';
  ok('S1 原顶部头像区已删、dw-top 改用两个天气小组件',
    app.indexOf('drawerHeroHTML') < 0 && /function\s+drawerWxHTML\s*\(/.test(app) &&
    /class="dw-wxrow"/.test(app) && /class="dw-wxg dw-wxg-real"/.test(app) && /class="dw-wxg dw-wxg-sim"/.test(app));
  ok('S2 真实天气：联网拉取 Open-Meteo、缓存 key、可重拉，可手动搜城市（geocoding + 手动地点优先）',
    /api\.open-meteo\.com/.test(app) && /RWX_KEY/.test(app) && /XZ\.openRealWeather/.test(app) &&
    /XZ\.realWeather\s*=\s*\{/.test(app) &&
    /geocoding-api\.open-meteo\.com/.test(app) && /RWX_PLACE_KEY/.test(app) &&
    /手动搜索城市优先于自动定位/.test(app) && /data-rwxcity/.test(app));
  ok('S3 底栏换成 notify / 去掉 weather；设置目录不摆 notify 第二条；weather 越权还在旧的 data-k 分叉',
    toolsDef.indexOf("k: 'notify'") >= 0 && toolsDef.indexOf("k: 'weather'") < 0 &&
    dvDef.indexOf("k: 'notify'") < 0 && /else if \(k === 'weather'\) XZ\.openWeather\(\)/.test(app));
  ok('S4 CSS v444：网格两列、正方形 aspect-ratio:1/1',
    /v444 · 侧边栏顶部两个正方形天气小组件/.test(css) &&
    /\.dw-wxrow\{[\s\S]{0,140}grid-template-columns:1fr 1fr/.test(css) &&
    /\.dw-wxg\{[\s\S]{0,500}aspect-ratio:1\/1/.test(css));
}

(async () => {
  staticChecks();
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/index.html';
    const fp = path.join(ROOT, p);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
    const ext = path.extname(fp);
    const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(r => server.listen(PORT_HTTP, '127.0.0.1', r));
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    let devPort = 0;
    for (let i = 0; i < 100 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && d.exception.description) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) {
      if (await ev(`typeof XZ === 'object' && !!XZ.openDrawer && !!document.querySelector('.view')`).catch(() => false)) break;
      await sleep(200);
    }
    await sleep(500);
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn,button');if(b)b.click();else c.remove();}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1;})()`);
    await ev(`(function(){ localStorage.removeItem('xzk-realwx-v1'); localStorage.setItem('xzk-realwx-geo-v1', JSON.stringify({lat:30,lon:120,city:'测试城',t:Date.now()})); return 1; })()`);

    console.log('\nA. 真实天气拉取与小组件');
    const fetched = await ev(`(async function(){
      var old = window.fetch;
      window.__rwxRes = { temp: 21.6, code: 61, feels: 20.2, hum: 78, wind: 12.3 };
      window.fetch = function(url){
        var u = String(url);
        if (u.indexOf('api.open-meteo.com') >= 0) {
          var r = window.__rwxRes;
          return Promise.resolve({ ok: true, json: function(){ return { current: {
            temperature_2m: r.temp, weather_code: r.code, apparent_temperature: r.feels,
            relative_humidity_2m: r.hum, wind_speed_10m: r.wind
          } }; } });
        }
        if (u.indexOf('ipwho.is') >= 0 || u.indexOf('geojs.io') >= 0) {
          return Promise.resolve({ ok: true, json: function(){ return { success: true, latitude: 30, longitude: 120, city: '测试城' }; } });
        }
        return Promise.reject(new Error('blocked:' + u));
      };
      try {
        var o = await XZ.realWeather.refresh();
        return { ok: !!o, temp: o && o.temp, code: o && o.code, city: o && o.city, cached: XZ.realWeather.get() };
      } finally { window.fetch = old; }
    })()`);
    ok('A1 拉取真实天气成功并写入缓存（21.6° / 61 雨 / 测试城）',
      fetched && fetched.ok === true && Math.round(fetched.temp) === 22 && fetched.code === 61 && fetched.city === '测试城' &&
      fetched.cached && fetched.cached.temp === 21.6, JSON.stringify(fetched && { temp: fetched.temp, code: fetched.code, city: fetched.city }));

    await ev(`(function(){ XZ.season.setWeather('storm'); XZ.openDrawer(); return 1; })()`);
    await sleep(520);
    const geo = await ev(`(function(){
      var row=document.querySelector('.drawer .dw-wxrow');
      var ws=row?[].slice.call(row.querySelectorAll('.dw-wxg')):[];
      var rects=ws.map(function(e){var r=e.getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)};});
      var real=row&&row.querySelector('.dw-wxg-real'), sim=row&&row.querySelector('.dw-wxg-sim');
      return {
        hero: !!document.querySelector('.drawer .dw-hero'),
        n: ws.length, rects: rects,
        realMain: real && real.querySelector('.dw-wxg-main').textContent.trim(),
        realSub: real && real.querySelector('.dw-wxg-sub').textContent.trim(),
        realAria: real && (real.getAttribute('aria-label') || ''),
        realTitle: real && (real.getAttribute('title') || ''),
        realHasSvg: !!(real && real.querySelector('.dw-wxg-ic svg')),
        simMain: sim && sim.querySelector('.dw-wxg-main').textContent.trim(),
        simSub: sim && sim.querySelector('.dw-wxg-sub').textContent.trim(),
        simK: sim && sim.getAttribute('data-k')
      };
    })()`);
    ok('B1 顶部原头像区不在；两个正方形小组件并排（宽≈高、同一行）',
      geo.hero === false && geo.n === 2 &&
      geo.rects.every(function(r){ return r.w >= 70 && Math.abs(r.w - r.h) <= 2; }) &&
      Math.abs(geo.rects[0].y - geo.rects[1].y) <= 1 && geo.rects[1].x >= geo.rects[0].x + geo.rects[0].w - 1,
      JSON.stringify(geo.rects));
    ok('B2 左枚显示真实天气缓存（22° · 雨，图标是 svg；侧边栏不显示真实地名「测试城」）',
      geo.realHasSvg && geo.realMain === '22°' && geo.realSub === '雨' && geo.realSub.indexOf('测试城') < 0 &&
      geo.realAria.indexOf('测试城') < 0 && geo.realTitle.indexOf('测试城') < 0,
      JSON.stringify({ main: geo.realMain, sub: geo.realSub, aria: geo.realAria, title: geo.realTitle }));
    ok('B3 右枚显示当前模拟天气（雷雨 · 模拟天气 · data-k=weather）',
      geo.simMain === '雷雨' && /模拟天气/.test(geo.simSub) && geo.simK === 'weather',
      JSON.stringify({ main: geo.simMain, sub: geo.simSub }));
    /* 2026-12-16 用户：「小组件也需要可以显示为不模拟天气，只模拟背景音白噪音」：
       天气停着、背景音选了白噪音时，右枚改显示白噪音与「背景音 · 点开换」，并真出声。 */
    await ev(`XZ.weather.setWeather('none'); XZ.sound.ambient.setScene('noise'); 1`); await sleep(300);
    const wn = await ev(`(function(){
      var b=document.querySelector('.drawer .dw-wxg-sim');
      var p=XZ.sound.ambient.probe();
      return { main: b && b.querySelector('.dw-wxg-main').textContent.trim(),
        sub: b && b.querySelector('.dw-wxg-sub').textContent.trim(),
        aria: b && (b.getAttribute('aria-label') || ''), title: b && (b.getAttribute('title') || ''),
        weather: XZ.weather.weather(), scene: p.scene, soundKey: p.soundKey, active: p.active,
        preset: p.target };
    })()`);
    ok('B3b 不模拟天气只放白噪音：天气停、场景=白噪音，右枚显示「白噪音／场景 · 点开换」并真出声',
      wn.weather === 'none' && wn.scene === 'noise' && wn.soundKey === 'noise' && wn.active === true &&
      wn.main === '白噪音' && wn.sub === '场景 · 点开换' &&
      /白噪音/.test(wn.aria) && /白噪音/.test(wn.title) &&
      wn.preset && wn.preset.rain > 0 && wn.preset.wind > 0,
      JSON.stringify(wn));
    /* 2026-12-16 用户：「我已经选择了并开始播放，为什么侧边栏小组件里没有变化」：
       选了背景音场景（顶替天气底噪、此刻在播）时，天气档位还开着也照样显示场景名。 */
    await ev(`XZ.weather.setWeather('snow'); XZ.sound.ambient.setScene('sea'); 1`); await sleep(300);
    const wsc = await ev(`(function(){
      var b=document.querySelector('.drawer .dw-wxg-sim');
      return { main: b && b.querySelector('.dw-wxg-main').textContent.trim(),
        sub: b && b.querySelector('.dw-wxg-sub').textContent.trim(),
        aria: b && (b.getAttribute('aria-label') || ''),
        hasSvg: !!(b && b.querySelector('.dw-wxg-ic svg')),
        weather: XZ.weather.weather(), scene: XZ.sound.ambient.scene() };
    })()`);
    ok('B3c 天气开着但选了场景（在播）：右枚改显示场景名「海边／场景 · 点开换」并跟着换图标',
      wsc.weather === 'snow' && wsc.scene === 'sea' &&
      wsc.main === '海边' && wsc.sub === '场景 · 点开换' && /海边/.test(wsc.aria) && wsc.hasSvg,
      JSON.stringify(wsc));
    await ev(`XZ.sound.ambient.setScene(''); 1`); await sleep(250);
    const wback = await ev(`(function(){
      var b=document.querySelector('.drawer .dw-wxg-sim');
      return { main: b && b.querySelector('.dw-wxg-main').textContent.trim(),
        sub: b && b.querySelector('.dw-wxg-sub').textContent.trim() };
    })()`);
    ok('B3d 场景清回「跟着天气走」：右枚回到当前天气档「下雪」',
      wback.main === '下雪' && /模拟天气/.test(wback.sub), JSON.stringify(wback));
    await ev(`XZ.sound.ambient.setScene(''); XZ.weather.setWeather('storm'); 1`); await sleep(250);

    await ev(`document.querySelector('.drawer .dw-wxg-real').click(); 1`); await sleep(420);
    const panel = await ev(`(function(){
      var s=document.querySelector('.sheet');
      return { open: !!s, txt: s ? s.textContent : '', hasPanel: !!(s && s.querySelector('.rwx-panel')), hasRefresh: !!(s && s.querySelector('#rwxRefresh')) };
    })()`);
    ok('B4 点左枚打开真实天气详情面板（读数/详情/重拉按钮都在）',
      panel.open && panel.hasPanel && panel.hasRefresh &&
      /真实天气/.test(panel.txt) && /22°/.test(panel.txt) && /雨/.test(panel.txt) && /测试城/.test(panel.txt) &&
      /20°/.test(panel.txt) && /78%/.test(panel.txt) && /12\.3 km\/h/.test(panel.txt),
      panel.txt.replace(/\s+/g, ' ').slice(0, 140));

    const refreshed = await ev(`(async function(){
      var old = window.fetch;
      window.__rwxRes = { temp: 24.2, code: 0, feels: 23.8, hum: 50, wind: 3.2 };
      window.fetch = function(url){
        var u = String(url);
        if (u.indexOf('api.open-meteo.com') >= 0) {
          var r = window.__rwxRes;
          return Promise.resolve({ ok: true, json: function(){ return { current: {
            temperature_2m: r.temp, weather_code: r.code, apparent_temperature: r.feels,
            relative_humidity_2m: r.hum, wind_speed_10m: r.wind
          } }; } });
        }
        return Promise.reject(new Error('blocked:' + u));
      };
      try {
        document.querySelector('#rwxRefresh').click();
        for (var i = 0; i < 40; i++) {
          await new Promise(function(r){ setTimeout(r, 100); });
          if (/晴/.test(document.querySelector('.sheet') ? document.querySelector('.sheet').textContent : '') &&
              /24°/.test(document.querySelector('.sheet') ? document.querySelector('.sheet').textContent : '')) break;
        }
        var s = document.querySelector('.sheet');
        return { txt: s ? s.textContent : '', temp: XZ.realWeather.get() && XZ.realWeather.get().temp };
      } finally { window.fetch = old; }
    })()`);
    ok('B5 详情面板点「重新拉取」立刻刷新（24° · 晴）',
      refreshed && Math.abs(refreshed.temp - 24.2) < 0.01 && /24°/.test(refreshed.txt) && /晴/.test(refreshed.txt),
      refreshed && refreshed.txt.replace(/\s+/g, ' ').slice(0, 120));
    await ev(`XZ.closeSheet(); 1`); await sleep(260);

    await ev(`XZ.openDrawer(); 1`); await sleep(420);
    const updated = await ev(`(function(){
      var real=document.querySelector('.drawer .dw-wxg-real');
      return real ? { main: real.querySelector('.dw-wxg-main').textContent.trim(), sub: real.querySelector('.dw-wxg-sub').textContent.trim() } : null;
    })()`);
    ok('B6 小组件跟着刷新后的缓存（24° · 晴）',
      updated && updated.main === '24°' && /晴/.test(updated.sub), JSON.stringify(updated));

    /* 手动搜索城市：自动定位不准时，搜城市换掉并记在本机。 */
    await ev(`document.querySelector('.drawer .dw-wxg-real').click(); 1`); await sleep(420);
    const citySearch = await ev(`(async function(){
      var old = window.fetch;
      window.__rwxLastUrl = '';
      window.fetch = function(url){
        var u = String(url);
        if (u.indexOf('geocoding-api.open-meteo.com') >= 0) {
          return Promise.resolve({ ok: true, json: function(){ return { results: [
            { name: '杭州', admin1: '浙江', country: '中国', latitude: 30.29, longitude: 120.16 }
          ] }; } });
        }
        if (u.indexOf('api.open-meteo.com/v1/forecast') >= 0) {
          window.__rwxLastUrl = u;
          var auto = u.indexOf('latitude=31.0000') >= 0;
          return Promise.resolve({ ok: true, json: function(){ return { current: {
            temperature_2m: auto ? 25.0 : 18.4, weather_code: auto ? 0 : 3,
            apparent_temperature: auto ? 24.5 : 17.9,
            relative_humidity_2m: 60, wind_speed_10m: 5.5
          } }; } });
        }
        if (u.indexOf('ipwho.is') >= 0) {
          return Promise.resolve({ ok: true, json: function(){ return { success: true, latitude: 31, longitude: 121, city: '自动城' }; } });
        }
        return Promise.reject(new Error('blocked:' + u));
      };
      try {
        var inp = document.querySelector('#rwxCity');
        var hasInput = !!inp && !!document.querySelector('#rwxCityGo');
        inp.value = '杭州';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#rwxCityGo').click();
        for (var i = 0; i < 40 && !document.querySelector('.rwx-cityres'); i++) await new Promise(function(r){ setTimeout(r, 100); });
        var resBtn = document.querySelector('.rwx-cityres');
        var resTxt = resBtn ? resBtn.textContent : '';
        if (resBtn) resBtn.click();
        for (var j = 0; j < 50; j++) {
          await new Promise(function(r){ setTimeout(r, 100); });
          var sh = document.querySelector('.sheet');
          if (sh && /18°/.test(sh.textContent) && /杭州/.test(sh.textContent) && !document.querySelector('#rwxRefresh[disabled]')) break;
        }
        var sheetTxt = document.querySelector('.sheet') ? document.querySelector('.sheet').textContent : '';
        var pl = XZ.realWeather.place();
        return {
          hasInput: hasInput, resTxt: resTxt, sheetTxt: sheetTxt,
          place: pl, cached: XZ.realWeather.get(), url: window.__rwxLastUrl,
          placeBar: !!document.querySelector('#rwxUseLoc'),
          widgetMain: null
        };
      } finally { window.fetch = old; }
    })()`);
    ok('B8 可手动搜索城市：搜「杭州」出结果，点选后按杭州拉取并记住（18° · 阴 · 杭州）',
      citySearch && citySearch.hasInput === true && /杭州/.test(citySearch.resTxt) &&
      citySearch.place && citySearch.place.name === '杭州' && Math.abs(citySearch.place.lat - 30.29) < 0.001 &&
      citySearch.cached && citySearch.cached.city === '杭州' && Math.abs(citySearch.cached.temp - 18.4) < 0.01 &&
      /18°/.test(citySearch.sheetTxt) && /阴/.test(citySearch.sheetTxt) && /杭州/.test(citySearch.sheetTxt) &&
      /latitude=30\.2900/.test(citySearch.url) && citySearch.placeBar === true,
      JSON.stringify({ place: citySearch && citySearch.place, url: citySearch && citySearch.url, cached: citySearch && citySearch.cached && { city: citySearch.cached.city, temp: citySearch.cached.temp } }));

    const autoBack = await ev(`(async function(){
      var old = window.fetch;
      window.fetch = function(url){
        var u = String(url);
        if (u.indexOf('api.open-meteo.com/v1/forecast') >= 0) {
          return Promise.resolve({ ok: true, json: function(){ return { current: {
            temperature_2m: 25.0, weather_code: 0, apparent_temperature: 24.5,
            relative_humidity_2m: 60, wind_speed_10m: 5.5
          } }; } });
        }
        if (u.indexOf('ipwho.is') >= 0) {
          return Promise.resolve({ ok: true, json: function(){ return { success: true, latitude: 31, longitude: 121, city: '自动城' }; } });
        }
        return Promise.reject(new Error('blocked:' + u));
      };
      try {
        document.querySelector('#rwxUseLoc').click();
        for (var j = 0; j < 60; j++) {
          await new Promise(function(r){ setTimeout(r, 100); });
          var sh = document.querySelector('.sheet');
          if (sh && /25°/.test(sh.textContent) && /自动城/.test(sh.textContent) && !document.querySelector('#rwxRefresh[disabled]')) break;
        }
        var sheetTxt = document.querySelector('.sheet') ? document.querySelector('.sheet').textContent : '';
        return { place: XZ.realWeather.place(), cached: XZ.realWeather.get(), sheetTxt: sheetTxt };
      } finally { window.fetch = old; }
    })()`);
    ok('B9 反向：「用自动定位」清掉手动城市、回到自动拉取（25° · 晴 · 自动城）',
      autoBack && autoBack.place === null && autoBack.cached && autoBack.cached.city === '自动城' &&
      Math.abs(autoBack.cached.temp - 25.0) < 0.01 && /25°/.test(autoBack.sheetTxt) && /自动城/.test(autoBack.sheetTxt),
      JSON.stringify({ place: autoBack && autoBack.place, cached: autoBack && autoBack.cached && { city: autoBack.cached.city, temp: autoBack.cached.temp } }));
    await ev(`XZ.closeSheet(); XZ.openDrawer(); 1`); await sleep(420);

    await ev(`document.querySelector('.drawer .dw-wxg-sim').click(); 1`); await sleep(420);
    const simSheet = await ev(`(!!document.querySelector('.sheet') && /安安静静/.test(document.querySelector('.sheet').textContent) && !document.querySelector('.drawer-ov'))`);
    ok('B7 点右枚打开原天气面板并收抽屉', simSheet === true, simSheet);
    await ev(`XZ.closeSheet(); XZ.openDrawer(); 1`); await sleep(420);

    console.log('\nC. 底栏');
    const foot = await ev(`(function(){
      var ts=[].slice.call(document.querySelectorAll('.dw-foot .dw-tool'));
      return { n: ts.length, ks: ts.map(function(e){return e.dataset.k}).join(','), notify: !!document.querySelector('.dw-foot .dw-tool[data-k="notify"]') };
    })()`);
    ok('C1 底栏六枚＝night,mute,fullscreen,dnd,notify,device（天气钮换成消息提醒）',
      foot.n === 6 && foot.ks === 'night,mute,fullscreen,dnd,notify,device' && foot.notify === true, JSON.stringify(foot));
    await ev(`document.querySelector('.dw-foot .dw-tool[data-k="notify"]').click(); 1`); await sleep(420);
    const nt = await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent||''`);
    ok('C2 消息提醒钮打开消息提醒面板', /消息提醒/.test(nt), nt);
    await ev(`XZ.closeSheet(); 1`); await sleep(260);
    await ev(`XZ.go('settings'); 1`); await sleep(520);
    ok('C3 设置目录不再摆消息提醒第二条（功能已挪回底栏）',
      await ev(`!!document.querySelector('#dvList') && !document.querySelector('#dvList .dv-row[data-k="notify"]')`));
    ok('C4 零页面异常', errors.length === 0, JSON.stringify(errors));
  } catch (e) {
    console.log('异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.close(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})();
