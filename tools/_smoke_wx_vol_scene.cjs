/* ===========================================================
   _smoke_wx_vol_scene.cjs — 天气音量 / 场景音量分开 + 天气与场景都显示（2026-12-18）
   用户：「为什么[模拟天气]功能无法单独调整天气的音量了」「聊天页面联系人的昵称下方，
   只显示了背景音名称，不显示天气名称了」「不该显示为背景音，应该显示为场景才对，
   一个是天气，一个是场景，这两个都是背景音啊」。
   守这些：
     ① 源码：天气页有「天气音量」(#wxNoiseVol)、场景页有「场景音量」(#wxSceneVol)、
        页签第二枚叫「场景」；sound.js 的 setVol(v,key) 场景键不写基础音量、probe 带
        weatherVol/sceneVol/mixVol；聊天小牌同时写「天气 … · 场景 …」；抽屉小组件副标叫
        「场景 · 点开换」；CSS v462 在；
     ② 运行期：选着场景时调天气音量只改 weatherVol、场景音量不动；调场景音量只改
        sceneVol、天气音量不动；切天气互不污染；没选场景时场景滑杆置灰；
     ③ 叠着放（mix）实际主增益按两边独立音量与 mixBal 插值；
     ④ 聊天页小牌：有场景时同时显示天气名与场景名并带「天气 / 场景」字样；没场景只写天气；
     ⑤ 抽屉模拟天气小组件场景模式下副标写「场景 · 点开换」；
     ⑥ 刷新后两层音量都还在；430 天气页仍一屏、320 不横溢；零页面异常。
   跑法：node tools/_smoke_wx_vol_scene.cjs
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
const PROFILE = path.join(os.tmpdir(), 'xz-wxvs-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const sound = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const cx = fs.readFileSync(path.join(ROOT, 'js/view-chuanxun.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
ok('S1 源码：天气页有天气音量、场景页有场景音量、第二页签叫「场景」',
  /wx-vol-sbox/.test(app) && /id="wxNoiseVol"/.test(app) &&
  /id="wxSceneVol"/.test(app) && /id="wxSceneVolNum"/.test(app) &&
  /data-wxtab="sound">场景<\/button>/.test(app) &&
  /pcard-hd">场景<span id="wxSrcLabel">/.test(app) && !/pcard-hd">背景音/.test(app));
ok('S2 源码：sound.js 分开落账 + probe 吐 weatherVol/sceneVol/mixVol',
  /explicit && isScene/.test(sound) && /function wxMixVol/.test(sound) &&
  /weatherVol: wxVolFor\(w, cfg\)/.test(sound) && /sceneVol: cfg\.scene \?/.test(sound) &&
  /mixVol: wxMixVol\(cfg\)/.test(sound));
ok('S3 源码：聊天小牌同时写天气与场景名字但不带「天气 / 场景」前缀（雨夹雪 · 壁炉）',
  /\(wxn \|\| '停'\) \+ ' · ' \+ \(p\.sceneName \|\| '场景'\)/.test(cx) &&
  !/天气 ' \+ \(wxn/.test(cx) && /aria-label="天气与场景"/.test(cx));
ok('S4 源码：抽屉小组件副标改「场景 · 点开换」+ CSS v462',
  /sub: '场景 · 点开换'/.test(app) && /v462 · 天气\/场景音量分开/.test(css) &&
  /\.wx-scene-vol-row\.is-off\{opacity:\.55\}/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p || p === '/') p = '/index.html';
    fs.readFile(path.join(ROOT, p), (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,932', 'about:blank'], { stdio: 'ignore' });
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
    const waitFor = async (expr, ms) => {
      for (let i = 0; i * 150 < ms; i++) { if (await ev(expr)) return true; await sleep(150); }
      return false;
    };
    const P = () => ev('XZ.sound.ambient.probe()');
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
      await waitFor(`typeof XZ === 'object' && !!XZ.openWeather && !!document.querySelector('.cx-nav')`, 12000);
      await sleep(500);
      await ev(`(function(){if(XZ.splash)XZ.splash.hide();['#boot','.hello','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){if(e.parentNode)e.parentNode.removeChild(e)})});return 1})()`);
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); 1`);
      await sleep(250);
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
    await nav();

    console.log('\nA. 面板：天气音量与场景音量分开');
    await ev(`XZ.season.setWeather('snow'); XZ.sound.ambient.setScene(''); XZ.openWeather(); 1`);
    await waitFor(`!!document.querySelector('#wxGrid')`, 6000);
    await sleep(350);
    let s = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd'), pw=document.querySelector('#wxPaneWeather'), ps=document.querySelector('#wxPaneSound');
      var wv=document.querySelector('#wxNoiseVol'), sv=document.querySelector('#wxSceneVol');
      var tabs=[].slice.call(document.querySelectorAll('.wx-tab')).map(function(b){return b.textContent.trim()});
      return {
        tabs: tabs,
        wvInWeather: !!(wv && pw.contains(wv)), svInSound: !!(sv && ps.contains(sv)),
        wvVisible: !!(wv && wv.getClientRects().length && wv.getBoundingClientRect().height > 0),
        wvVal: wv && wv.value, svDisabled: sv && sv.disabled,
        svRowOff: document.querySelector('#wxSceneVolRow').classList.contains('is-off'),
        bdH: bd.scrollHeight, bdC: bd.clientHeight, sw: bd.scrollWidth, cw: bd.clientWidth
      };
    })()`);
    ok('A1 页签叫「天气 / 场景」，天气滑杆在天气页可见、场景滑杆在场景页且没选场景时置灰',
      s && s.tabs.join('/') === '天气/场景' && s.wvInWeather === true && s.svInSound === true &&
      s.wvVisible === true && s.wvVal === '20' && s.svDisabled === true && s.svRowOff === true, s);
    ok('A2 430 宽天气页仍一屏放完、不横溢',
      s && s.bdH <= s.bdC + 1 && s.sw <= s.cw + 1, s && { h: s.bdH, c: s.bdC });

    await ev(`(function(){ var el=document.querySelector('#wxNoiseVol'); el.value='70'; el.dispatchEvent(new Event('input',{bubbles:true})); return 1 })()`);
    await sleep(200);
    let p = await P();
    ok('A3 选着场景前调天气音量：weatherVol=70、基础/天气键落账',
      p && p.weatherVol === 70 && p.byWeather.snow === 70 && p.scene === '', p && { wv: p.weatherVol, by: p.byWeather });

    await ev(`document.querySelector('.wx-tab[data-wxtab="sound"]').click(); 1`);
    await sleep(250);
    await ev(`document.querySelector('#wxScenePicks .wx-scene-pick[data-s="sea"]').click(); 1`);
    await sleep(280);
    s = await ev(`(function(){
      var sv=document.querySelector('#wxSceneVol'), sn=document.querySelector('#wxSceneVolNum');
      var wv=document.querySelector('#wxNoiseVol');
      return { sv: sv.value, svDisabled: sv.disabled, snDisabled: sn.disabled,
        rowOff: document.querySelector('#wxSceneVolRow').classList.contains('is-off'),
        wv: wv.value, wvVal: document.querySelector('#wxNoiseVolVal').textContent,
        svVal: document.querySelector('#wxSceneVolVal').textContent };
    })()`);
    ok('A4 选海边后场景滑杆启用、天气滑杆显示仍是 70',
      s && s.svDisabled === false && s.snDisabled === false && s.rowOff === false &&
      s.wv === '70' && s.wvVal === '70%' && s.svVal === s.sv + '%', s);

    await ev(`(function(){ var el=document.querySelector('#wxSceneVol'); el.value='35'; el.dispatchEvent(new Event('input',{bubbles:true})); return 1 })()`);
    await sleep(200);
    p = await P();
    ok('A5 调场景音量只改场景那一层：sceneVol=35、weatherVol 仍 70',
      p && p.scene === 'sea' && p.sceneVol === 35 && p.byWeather.sea === 35 &&
      p.weatherVol === 70 && p.byWeather.snow === 70, p && { sv: p.sceneVol, wv: p.weatherVol, by: p.byWeather });

    await ev(`(function(){ var el=document.querySelector('#wxNoiseVol'); el.value='90'; el.dispatchEvent(new Event('input',{bubbles:true})); return 1 })()`);
    await sleep(200);
    p = await P();
    ok('A6 选着场景时调天气音量只改天气那一层：weatherVol=90、sceneVol 仍 35',
      p && p.scene === 'sea' && p.sceneVol === 35 && p.weatherVol === 90 &&
      p.byWeather.snow === 90 && p.byWeather.sea === 35, p && { sv: p.sceneVol, wv: p.weatherVol, by: p.byWeather });

    await ev(`XZ.season.setWeather('rain'); 1`);
    await sleep(250);
    p = await P();
    ok('A7 切到别的天气：场景 35 还在，天气音量按基础 90 兜底',
      p && p.scene === 'sea' && p.sceneVol === 35 && p.weatherVol === 90, p && { sv: p.sceneVol, wv: p.weatherVol });

    await ev(`document.querySelector('#wxScenePicks .wx-scene-pick[data-s=""]').click(); 1`);
    await sleep(280);
    s = await ev(`(function(){
      var sv=document.querySelector('#wxSceneVol');
      return { disabled: sv.disabled, off: document.querySelector('#wxSceneVolRow').classList.contains('is-off'),
        note: document.querySelector('#wxSceneVolNote').textContent };
    })()`);
    ok('A8 场景清回跟着天气走：场景滑杆又置灰、提示先选场景',
      s && s.disabled === true && s.off === true && /先在上面选一个场景/.test(s.note), s);

    console.log('\nB. 叠着放：按两层独立音量插值');
    await ev(`XZ.season.setWeather('snow'); XZ.sound.ambient.setScene('sea');
      XZ.sound.ambient.setVol(80,'snow'); XZ.sound.ambient.setVol(20,'sea');
      XZ.sound.ambient.setMix(true); XZ.sound.ambient.setMixBal(0); 1`);
    await sleep(1200);
    let m0 = await P();
    await ev(`XZ.sound.ambient.setMixBal(100); 1`);
    await sleep(1200);
    let m100 = await P();
    await ev(`XZ.sound.ambient.setMixBal(50); 1`);
    await sleep(250);
    let m50 = await P();
    ok('B1 平衡 0/50/100：mixVol 分别是天气 80 / 中间 50 / 场景 20',
      m0 && m100 && m50 && Math.abs(m0.mixVol - 80) < 1 && Math.abs(m100.mixVol - 20) < 1 &&
      Math.abs(m50.mixVol - 50) < 1, { a: m0 && m0.mixVol, m: m50 && m50.mixVol, b: m100 && m100.mixVol });
    ok('B2 主增益真跟两边独立音量走（偏天气时明显大于偏场景）',
      m0 && m100 && m0.master > m100.master * 2.5, { m0: m0 && m0.master, m100: m100 && m100.master });
    await ev(`XZ.sound.ambient.setMix(false); 1`);
    await sleep(150);

    console.log('\nC. 聊天页小牌：天气与场景都显示');
    await ev(`XZ.season.setWeather('snow'); XZ.sound.ambient.setScene('sea'); 1`);
    await ev(`XZ.go('chuanxun'); 1`).catch(() => {});
    await waitFor(`!!document.querySelector('#cxWxChip') && !!document.querySelector('#cwcName')`, 6000);
    await sleep(500);
    if (await ev(`XZ.cxWxChipPaint`)) await ev(`XZ.cxWxChipPaint(); 1`);
    let chip = await ev(`(function(){ var c=document.querySelector('#cxWxChip'), n=document.querySelector('#cwcName');
      return { txt: n && n.textContent, hidden: c && c.hidden, aria: c && c.getAttribute('aria-label') } })()`);
    ok('C1 下雪 + 海边：小牌只写两个名字「下雪 · 海边」，不带天气/场景前缀',
      chip && chip.hidden === false && chip.txt === '下雪 · 海边', chip);
    await ev(`XZ.season.setWeather('none'); 1`);
    await sleep(250);
    await ev(`if(XZ.cxWxChipPaint)XZ.cxWxChipPaint(); 1`);
    chip = await ev(`document.querySelector('#cwcName').textContent`);
    ok('C2 天气停 + 海边：小牌写「停 · 海边」且不藏',
      chip === '停 · 海边' &&
      await ev(`document.querySelector('#cxWxChip').hidden === false`), chip);
    await ev(`XZ.sound.ambient.setScene(''); 1`);
    await sleep(250);
    await ev(`if(XZ.cxWxChipPaint)XZ.cxWxChipPaint(); 1`);
    chip = await ev(`document.querySelector('#cwcName').textContent`);
    ok('C3 没选场景时只写天气名，不出现「场景」', chip === '停' || chip.indexOf('场景') < 0, chip);

    console.log('\nD. 抽屉小组件叫「场景」');
    await ev(`XZ.season.setWeather('rain'); XZ.sound.ambient.setScene('cafe'); XZ.openDrawer(); 1`);
    await sleep(450);
    let w = await ev(`(function(){ var b=document.querySelector('.drawer .dw-wxg-sim');
      return { main: b && b.querySelector('.dw-wxg-main').textContent.trim(),
        sub: b && b.querySelector('.dw-wxg-sub').textContent.trim(),
        aria: b && (b.getAttribute('aria-label') || '') } })()`);
    ok('D1 场景模式：副标写「场景 · 点开换」、aria 也叫场景不叫背景音',
      w && w.main === '咖啡馆' && w.sub === '场景 · 点开换' && /场景/.test(w.aria) && !/背景音/.test(w.aria + w.sub), w);
    await ev(`XZ.closeDrawer && XZ.closeDrawer(); 1`).catch(() => {});
    await sleep(200);

    console.log('\nE. 刷新留存与窄屏');
    await ev(`XZ.sound.ambient.setVol(55, 'rain'); XZ.sound.ambient.setVol(25, 'cafe'); 1`);
    await sleep(200);
    await ev(`XZ.flush && XZ.flush(); 1`).catch(() => {});
    await nav();
    p = await P();
    ok('E1 刷新后天气 55 / 场景 25 都还在', p && p.weatherVol === 55 && p.sceneVol === 25 && p.scene === 'cafe',
      p && { wv: p.weatherVol, sv: p.sceneVol, sc: p.scene });
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true });
    await ev(`XZ.openWeather(); 1`);
    await waitFor(`!!document.querySelector('#wxGrid')`, 6000);
    await sleep(300);
    let sw = await ev(`(function(){ var bd=document.querySelector('.sheet-bd');
      return { sw: bd.scrollWidth, cw: bd.clientWidth } })()`);
    ok('E2 320 宽天气页不横溢', sw && sw.sw <= sw.cw + 1, sw);
    await ev(`document.querySelector('.wx-tab[data-wxtab="sound"]').click(); 1`);
    await sleep(250);
    sw = await ev(`(function(){ var bd=document.querySelector('.sheet-bd');
      return { sw: bd.scrollWidth, cw: bd.clientWidth } })()`);
    ok('E3 320 宽场景页（多了一条场景音量）不横溢', sw && sw.sw <= sw.cw + 1, sw);

    ok('F 零页面异常', errs.length === 0, errs.slice(0, 3));
    console.log('\n==== _smoke_wx_vol_scene : ' + pass + ' PASS / ' + fail + ' FAIL ====');
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.error('异常：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { srv.close(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
})();
