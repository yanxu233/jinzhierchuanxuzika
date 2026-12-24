/* ===========================================================
   _smoke_wx_quiet.cjs — 模拟天气「关闭声音」总开关 · 动画照旧（2026-12-24）
   用户：「模拟天气功能缺少关闭天气声音但不关闭天气动画的功能，关闭声音」。

   守这些：
     ① 源码：天气页有 #wxMute（关闭声音 / 打开声音），走 XZ.sound.ambient.setQuiet；
        sound.js 的 quiet 落 settings.wxNoise.quiet，并闸住底噪、开屏音、
        天气互动音（weatherTap/step/taStep/calmWipe/rumble）与按钮天气音；
        CSS v469 与英文词表齐；
     ② 运行期：点「关闭声音」→ probe.quiet=true、底噪停在播（active=false）、
        各种天气声全哑、但 settings.weather 与 .atmo 雨雪动画不动；
        关回来声音恢复；刷新后静音状态与天气档都还在；
        非天气按钮音（弹一下）不受连坐；关着时选场景也静音、回开恢复；
     ③ 320 窄屏不横溢、按钮在首屏可见；零页面异常。
   跑法：node tools/_smoke_wx_quiet.cjs              （源码）
         XZ_SERVE=dist node tools/_smoke_wx_quiet.cjs （部署产物）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const SERVE = path.join(ROOT, process.env.XZ_SERVE === 'dist' ? 'dist' : '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxquiet-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const sound = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/winter.css'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

ok('S1 源码：sound.js 有 quiet 配置/探测/API 且闸住 active',
  /quiet: !!\(o && o\.quiet === true\)/.test(sound) &&
  /setQuiet: function \(on\)/.test(sound) &&
  /quiet: cfg\.quiet, vol: wxVolFor\(t, cfg\)/.test(sound) &&
  /return c\.on && !c\.quiet && wxMixVol\(c\) > 0/.test(sound));
ok('S2 源码：底噪/开屏音/天气互动音/按钮天气音全部认 quiet',
  /if \(!cfg\.on \|\| cfg\.quiet \|\| vol <= 0/.test(sound) &&
  /if \(wxCfg\(\)\.quiet\) return false;/.test(sound) &&
  /if \(wxCfg\(\)\.quiet\) \{ wxTapRecord\(false, 0, '', type\); return false; \}/.test(sound) &&
  /function wxTapAt\(t, gainScale, key, kind\) \{[\s\S]{0,160}wxCfg\(\)\.quiet/.test(sound) &&
  /XZ\.sound\.taStep[\s\S]{0,120}wxCfg\(\)\.quiet/.test(sound) &&
  /XZ\.sound\.calmWipe[\s\S]{0,120}wxCfg\(\)\.quiet/.test(sound) &&
  /XZ\.sound\.rumble[\s\S]{0,120}wxCfg\(\)\.quiet/.test(sound));
ok('S3 源码：天气页有 #wxMute，走 setQuiet 与两态文案',
  /id="wxMute"/.test(app) && /setQuiet\(!XZ\.sound\.ambient\.quiet\(\)\)/.test(app) &&
  /'关闭声音'/.test(app) && /'打开声音'/.test(app) &&
  /关闭天气声音（天气动画照旧）/.test(app) && /data-tap-silent>' \+ \(A\.quiet/.test(app));
ok('S4 源码：CSS v469 有 .wx-mute 小胶囊且不横撑',
  /v469 · 天气页「关闭声音」总开关/.test(css) && /\.wx-curline \.wx-mute\{/.test(css) &&
  /white-space:nowrap/.test(css));
ok('S5 源码：英文词表补齐新文案',
  /'关闭声音': 'Mute sound'/.test(en) && /'打开声音': 'Unmute sound'/.test(en) &&
  /'关闭天气声音（天气动画照旧）'/.test(en));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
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
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text || 'exception');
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
      await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); 1`);
      await waitFor(`XZ.sound.probe().ctx === 'running'`, 3000);
      await sleep(250);
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
    await nav();

    console.log('\nA. 天气页「关闭声音」按钮与默认态');
    await ev(`XZ.season.setWeather('snow'); XZ.sound.ambient.setScene(''); XZ.openWeather(); 1`);
    await waitFor(`!!document.querySelector('#wxMute') && !!document.querySelector('#wxGrid')`, 6000);
    await sleep(500);
    let s = await ev(`(function(){
      var b=document.querySelector('#wxMute'), pane=document.querySelector('#wxPaneWeather');
      var r=b.getBoundingClientRect(), hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      var p=XZ.sound.ambient.probe();
      return { txt:b.textContent.trim(), pressed:b.getAttribute('aria-pressed'), cls:b.className,
        title:b.getAttribute('title'), inPane:pane.contains(b), vis:b.getClientRects().length>0,
        hit: hit===b || b.contains(hit), quiet:!!p.quiet, on:p.on, active:p.active,
        flakes:document.querySelectorAll('.atmo .flake').length, weather:XZ.season.weather() };
    })()`);
    ok('A1 天气页有「关闭声音」按钮且未被遮住', s && s.txt === '关闭声音' && s.pressed === 'false' &&
      s.inPane === true && s.vis === true && s.hit === true, s);
    ok('A2 默认声音开着、天气下雪动画在', s && s.quiet === false && s.on === true && s.active === true &&
      s.flakes > 0 && s.weather === 'snow', s);

    console.log('\nB. 点「关闭声音」：只静音，动画与天气档照旧');
    await ev(`document.querySelector('#wxMute').click(); 1`);
    await sleep(1100);
    s = await ev(`(function(){
      var p=XZ.sound.ambient.probe(), b=document.querySelector('#wxMute');
      var anims=0; try { anims=document.querySelector('.atmo').getAnimations({subtree:true}).filter(function(a){return a.playState==='running'}).length; } catch(e){}
      return { quiet:!!p.quiet, on:p.on, active:p.active, master:p.master, gainA:p.gainA, gainB:p.gainB,
        txt:b.textContent.trim(), pressed:b.getAttribute('aria-pressed'), cls:b.className,
        flakes:document.querySelectorAll('.atmo .flake').length,
        anims:anims, weather:XZ.season.weather(), attr:document.documentElement.getAttribute('data-weather'),
        season:document.documentElement.getAttribute('data-season'),
        st:document.querySelector('#wxNoiseSt')?document.querySelector('#wxNoiseSt').textContent:'',
        vs:document.querySelector('#wxVisualState')?document.querySelector('#wxVisualState').textContent:'' };
    })()`);
    ok('B1 探针 quiet=true、底噪停在播（开关 on 保留）', s && s.quiet === true && s.on === true && s.active === false && s.master < 0.03, s);
    ok('B2 天气动画/档位一个字没动', s && s.flakes > 0 && s.weather === 'snow' && s.attr === 'snow' && s.season === 'winter' && s.anims > 0, s);
    ok('B3 按钮翻成「打开声音」+ 状态行说清动画照旧', s && s.txt === '打开声音' && s.pressed === 'true' &&
      /on/.test(s.cls) && s.st.indexOf('动画照旧') >= 0 && s.vs.indexOf('动画照旧') >= 0, s);

    const mutedCalls = await ev(`(function(){
      var out={};
      out.wxTap = XZ.sound.weatherTap(1,'rain');
      out.step = XZ.sound.ambient.step();
      out.taStep = XZ.sound.taStep(false);
      out.calm = XZ.sound.calmWipe(1,'snow');
      out.rumble = XZ.sound.rumble(.5);
      XZ.sound.setCfg('tap',{preset:'wx',wxOn:true,on:true,vol:70});
      out.tapWx = XZ.sound.play('tap');
      XZ.sound.setCfg('tap',{preset:'boing'});
      out.tapBing = XZ.sound.play('tap');
      XZ.sound.setCfg('tap',{preset:'wx'});
      out.splash = XZ.sound.splash('rain');
      out.wxOk = XZ.sound.probe().wxTap.ok;
      return out;
    })()`);
    ok('B4 天气互动音/踩雪/擦玻璃/远雷/按钮天气音/开屏音全哑', mutedCalls &&
      mutedCalls.wxTap === false && mutedCalls.step === false && mutedCalls.taStep === false &&
      mutedCalls.calm === false && mutedCalls.rumble === false && mutedCalls.tapWx === false &&
      mutedCalls.wxOk === false && mutedCalls.splash === false, mutedCalls);
    ok('B5 反向对照：普通按钮音「弹一下」不被连坐', mutedCalls && mutedCalls.tapBing === true, mutedCalls);

    console.log('\nC. 关回来：声音恢复，动画仍在');
    await ev(`document.querySelector('#wxMute').click(); 1`);
    await sleep(900);
    const back = await ev(`(function(){
      var p=XZ.sound.ambient.probe(), b=document.querySelector('#wxMute');
      XZ.sound.setCfg('tap',{preset:'wx',wxOn:true,on:true,vol:70});
      return { quiet:!!p.quiet, active:p.active, master:p.master, txt:b.textContent.trim(),
        pressed:b.getAttribute('aria-pressed'), cls:b.className,
        flakes:document.querySelectorAll('.atmo .flake').length, weather:XZ.season.weather(),
        wxTap:XZ.sound.weatherTap(1,'rain'), step:XZ.sound.ambient.step(), tapWx:XZ.sound.play('tap'),
        splash:XZ.sound.splash('rain') };
    })()`);
    ok('C1 点回来：quiet=false、底噪恢复、按钮回「关闭声音」', back && back.quiet === false && back.active === true &&
      back.master > 0.05 && back.txt === '关闭声音' && back.pressed === 'false' && !/on/.test(back.cls), back);
    ok('C2 天气互动音/踩雪/按钮天气音/开屏音都回来', back && back.wxTap === true && back.step === true &&
      back.tapWx === true && back.splash === true, back);
    ok('C3 全程天气动画仍在下雪', back && back.flakes > 0 && back.weather === 'snow', back);
    await ev(`try { XZ.sound.splashStop(); } catch(e) {} 1`);

    console.log('\nD. 场景也在总闸里 + 存档落盘');
    await ev(`XZ.sound.ambient.setScene('sea'); document.querySelector('#wxMute').click(); 1`);
    await sleep(900);
    let p = await P();
    ok('D1 关着声音选海边场景也静音（底噪 active=false）', p && p.quiet === true && p.scene === 'sea' && p.on === true && p.active === false, p);
    await ev(`XZ.flush(); 1`); await sleep(250);
    s = await ev(`(function(){
      var j=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      return { q:j.settings&&j.settings.wxNoise&&j.settings.wxNoise.quiet,
        w:j.settings&&j.settings.weather, on:j.settings&&j.settings.wxNoise&&j.settings.wxNoise.on,
        sc:j.settings&&j.settings.wxNoise&&j.settings.wxNoise.scene };
    })()`);
    ok('D2 落账：quiet=true、weather 仍 snow、原 on/scene 未被改写',
      s && s.q === true && s.w === 'snow' && s.on === true && s.sc === 'sea', s);
    await ev(`document.querySelector('#wxMute').click(); 1`); await sleep(800);
    p = await P();
    ok('D3 打开后海边场景底噪恢复', p && p.quiet === false && p.active === true && p.scene === 'sea', p);
    await ev(`XZ.closeSheet(); XZ.sound.ambient.setScene(''); 1`); await sleep(250);

    console.log('\nE. 刷新后静音状态与天气动画都还在');
    await ev(`XZ.openWeather(); 1`); await waitFor(`!!document.querySelector('#wxMute')`, 4000); await sleep(300);
    await ev(`document.querySelector('#wxMute').click(); 1`); await sleep(300);
    await ev(`XZ.flush(); 1`); await sleep(250);
    await send('Page.reload', { ignoreCache: true });
    await waitFor(`typeof XZ === 'object' && !!XZ.openWeather && !!document.querySelector('.cx-nav')`, 12000);
    await sleep(500);
    await ev(`if(XZ.splash)XZ.splash.hide(); 1`);
    await waitFor(`document.querySelectorAll('.atmo .flake').length > 0`, 5000);
    await sleep(400);
    s = await ev(`(function(){
      var p=XZ.sound.ambient.probe();
      return { quiet:!!p.quiet, weather:XZ.season.weather(), flakes:document.querySelectorAll('.atmo .flake').length,
        attr:document.documentElement.getAttribute('data-weather') };
    })()`);
    ok('E1 刷新后仍 quiet=true 且天气/动画仍是下雪', s && s.quiet === true && s.weather === 'snow' &&
      s.attr === 'snow' && s.flakes > 0, s);
    await ev(`XZ.openWeather(); 1`); await waitFor(`!!document.querySelector('#wxMute')`, 4000); await sleep(300);
    s = await ev(`(function(){ var b=document.querySelector('#wxMute'); return {txt:b.textContent.trim(),p:b.getAttribute('aria-pressed')}; })()`);
    ok('E2 刷新后面板按钮回显「打开声音」', s && s.txt === '打开声音' && s.p === 'true', s);
    await ev(`document.querySelector('#wxMute').click(); 1`); await sleep(500);
    await ev(`XZ.flush(); 1`); await sleep(200);

    console.log('\nF. 320 窄屏：按钮可见、不横溢');
    await send('Emulation.setDeviceMetricsOverride', { width: 320, height: 900, deviceScaleFactor: 1, mobile: true });
    await sleep(450);
    s = await ev(`(function(){
      var bd=document.querySelector('.sheet-bd'), b=document.querySelector('#wxMute');
      var r=b?b.getBoundingClientRect():null, bd2=bd?bd.getBoundingClientRect():null;
      return { sw:bd.scrollWidth, cw:bd.clientWidth,
        vis: b && b.getClientRects().length > 0,
        inside: !!(r && bd2 && r.left >= bd2.left-1 && r.right <= bd2.right+1),
        fs: b ? parseFloat(getComputedStyle(b).fontSize) : 0, txt: b && b.textContent.trim() };
    })()`);
    ok('F1 320 宽不横溢、按钮在框内且 ≥11px', s && s.sw <= s.cw + 1 && s.vis === true &&
      s.inside === true && s.fs >= 11 && s.txt === '关闭声音', s);
    await ev(`XZ.closeSheet(); 1`); await sleep(200);

    ok('G 零页面异常', errs.length === 0, errs.slice(0, 4));
    console.log('\n==== _smoke_wx_quiet : ' + pass + ' PASS / ' + fail + ' FAIL ====');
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
