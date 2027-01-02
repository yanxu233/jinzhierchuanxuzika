/* ===========================================================
   _smoke_sound_split.cjs — 声音各管各的（2026-12-11）
   用户：「按钮声音和天气互动声音，还有其他声音控制的地方没有分开，关一个就全部关了」。

   改前：
     · 按钮音（tap）那一枚开关同时管着天气互动（点雪花/踩雪、擦玻璃、TA 那一脚）；
     · 天气面板的「天气声音」一关，点雪花会回落成「弹一下」，小牌那一记也停；
     · 揉一揉借 tap 的开关与音量；敲门只受静音总闸管，没有自己的开关。
   改后（三本新账，出厂都开）：
     · wxTouch 天气互动音（另有音量 70，与改前按钮音同响度）
     · rua 揉一揉 / knock 敲门
     ⚠ 静音总闸 muted 仍管全部——那是「这台设备现在一律别响」。

   守这些：
     ① 源码：三格出厂、各函数的闸、面板四类、天气面板文案、CSS v432；
     ② 出厂：四格 on=true、wxTouch.vol=70；
     ③ 各关一类时只有它哑：tap / wxNoise / wxTouch / rua / knock 逐一反向对照；
     ④ 按钮音量为 0 不再压低天气互动音（gain 仍是 1.47×4.2）；
     ⑤ 面板：互动音效一张卡里四枚开关、天气互动有滑杆，点开关真落账；
     ⑥ 天气面板文案指回「音效设置 · 天气互动音」；
     ⑦ 刷新后落账还在；
     ⑧ 控制台无异常。
   跑法：node tools/_smoke_sound_split.cjs      （加 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-sndsplit-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const snd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

console.log('\n[0] 源码');
ok('三格出厂：wxTouch/rua/knock 默认都开',
  /wxTouch: \{ on: true, vol: 70 \}/.test(snd) && /rua: \{ on: true \}/.test(snd) &&
  /knock: \{ on: true \}/.test(snd));
ok('KEYS 收着三格', /var KEYS = \[[^\]]*'wxTouch', 'rua', 'knock'\]/.test(snd));
ok('天气互动音走 wxTouch（不再读 tap）；擦玻璃另归 calm 一本',
  /XZ\.sound\.weatherTap = function[\s\S]{0,400}cfg\('wxTouch'\)/.test(snd) &&
  /XZ\.sound\.taStep = function[\s\S]{0,300}cfg\('wxTouch'\)/.test(snd) &&
  /XZ\.sound\.calmWipe = function[\s\S]{0,300}interOn\('calm'\)/.test(snd));
ok('按钮的天气音只看 wxOn（底噪不再顶回弹一下）',
  /if \(tc\.wxOn === false\) \{/.test(snd) && !/tc\.wxOn === false \|\| !wxCfg\(\)\.on/.test(snd));
ok('揉一揉/敲门各看自己的开关',
  /interOn\('rua'\)/.test(snd) && /interOn\('knock'\)/.test(snd));
ok('小牌踩雪走触点音总线（wxTouch 音量 × WX_STEP_TOUCH）',
  /var WX_STEP_TOUCH = \.82;/.test(snd) && /vol \* WX_STEP_TOUCH/.test(snd) &&
  /wxShot\(t, tapDest\(\) \|\| actx\.destination, vol \* WX_STEP_TOUCH, null, null, null, true\)/.test(snd));
ok('面板：互动音效九类（含纸飞机/吹泡泡/飞吻/揉精神体/一起解压）、多卡分隔、试听按类分派',
  /sec: '互动音效'[\s\S]{0,300}multi: true, keys: \['cardSearch', 'paper', 'bubble', 'kiss', 'spirit', 'calm',[\s\S]{0,120}'wxTouch', 'rua', 'knock'\]/.test(app) &&
  /data-sec="snd-multi"/.test(app) && /function soundTry\(key\)/.test(app) &&
  /key === 'wxTouch'\) return XZ\.sound\.weatherTap\(1\)/.test(app));
ok('天气面板说清只停底噪、互动音另管',
  /只停背景底噪与开屏音；点雪花\/小牌那几记在「音效设置 · 天气互动音」里单独管/.test(app));
ok('CSS v432：互动音效多卡之间补虚线分位',
  /v432 · 音效设置：互动音效各自一本账/.test(css) && /\.pcard\[data-sec="snd-multi"\] \.snd-card \+ \.snd-card\{/.test(css));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm' };

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/' || !p) p = '/index.html';
    const fp = path.join(SERVE, p);
    fs.readFile(fp, (e, b) => {
      if (e) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const PORT = srv.address().port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const errs = [];
  try {
    let list = null;
    for (let i = 0; i < 60; i++) {
      try {
        const portFile = path.join(PROFILE, 'DevToolsActivePort');
        if (fs.existsSync(portFile)) {
          const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
          const dp = Number(lines[0]);
          if (dp) {
            const res = await fetch('http://127.0.0.1:' + dp + '/json/list');
            list = await res.json();
            if (list && list.length) break;
          }
        }
      } catch (e) {}
      await sleep(250);
    }
    ws = new WebSocket((list || []).find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errs.push((m.params.args || []).map((a) => a.value || a.description || '').join(' '));
      }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (x) => {
      const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!(window.XZ && XZ.data && XZ.sound && XZ.sound.ambient) && !!document.body.dataset.view`);
        if (ready) break;
        await sleep(150);
      }
      await ev(`try { XZ.splash.hide(); } catch (e) {}; true`);
      await sleep(650);
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });

    /* ---------- ① 出厂 ---------- */
    console.log('\n[1] 出厂');
    await nav();
    const fresh = JSON.parse(await ev(`JSON.stringify({
      wxTouch: XZ.sound.cfg('wxTouch'), rua: XZ.sound.cfg('rua'),
      knock: XZ.sound.cfg('knock'),
      keys: XZ.sound.keys })`));
    ok('三格默认都开', fresh.wxTouch.on === true && fresh.rua.on === true && fresh.knock.on === true, fresh);
    ok('天气互动音默认音量 70（与改前按钮音同响度）', fresh.wxTouch.vol === 70, fresh.wxTouch);
    ok('keys 里有三格', ['wxTouch', 'rua', 'knock'].every((k) => fresh.keys.indexOf(k) >= 0), fresh.keys);

    /* 解锁音频上下文（脚本已加 no-user-gesture-required，仍补一发真点击） */
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 215, y: 700, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 215, y: 700, button: 'left', clickCount: 1 });
    for (let i = 0; i < 25; i++) { if (await ev('XZ.sound.probe().ctx') === 'running') break; await sleep(120); }
    ok('音频上下文已解锁', await ev('XZ.sound.probe().ctx') === 'running', await ev('XZ.sound.probe().ctx'));

    const set = (k, p) => ev(`XZ.sound.setCfg(${JSON.stringify(k)},${JSON.stringify(p)});true`);
    const all = async () => JSON.parse(await ev(`JSON.stringify({
      tap: XZ.sound.cfg('tap'), wxTouch: XZ.sound.cfg('wxTouch'), rua: XZ.sound.cfg('rua'),
      knock: XZ.sound.cfg('knock'), muted: XZ.sound.muted() })`));
    const sound = async () => JSON.parse(await ev(`JSON.stringify((function(){
      var weather = XZ.sound.weatherTap(1);
      /* 先把这一记的乘数读下来：后面按钮那一路若因音量 0 记了一笔 wxTapRecord(false,0)，
         probe 会被它盖掉（那是按钮自己的账）。 */
      var gain = XZ.sound.probe().wxTap.gain;
      return { weather: weather, gain: gain,
        step: XZ.sound.ambient.step(), pet: XZ.sound.petPat(),
        knock: XZ.sound.knock(),
        btn: XZ.sound.play('tap') };
    })())`));

    /* ---------- ② 基线：六路都响 ---------- */
    console.log('\n[2] 基线');
    await ev(`XZ.sound.setCfg('tap',{on:true,vol:70,preset:'wx',wxOn:true});XZ.sound.ambient.setScene('');XZ.season.setWeather('snow');XZ.sound.ambient.set(true);XZ.sound.setMuted(false);true`);
    await set('wxTouch', { on: true, vol: 70 }); await set('rua', { on: true }); await set('knock', { on: true });
    const base = await sound();
    ok('基线：五路都响', base.weather && base.step && base.pet && base.knock && base.btn, base);
    ok('基线：天气互动乘数 1.47×4.2', Math.abs(base.gain - 6.174) < .2, base.gain);

    /* ---------- ③ 逐一关掉，只它哑 ---------- */
    console.log('\n[3] 各关各的');
    await set('tap', { on: false });
    const t1 = await sound();
    ok('关按钮：按钮哑，天气互动/揉一揉/敲门照响',
      t1.btn === false && t1.weather && t1.step && t1.pet && t1.knock, t1);
    await set('tap', { on: true, vol: 0 });
    const t2 = await sound();
    ok('按钮音量为 0：按钮哑，天气互动音不被压低（乘数仍 6.174）',
      t2.btn === false && t2.weather && Math.abs(t2.gain - 6.174) < .2, t2);
    await set('tap', { vol: 70 });

    await ev(`XZ.sound.ambient.set(false);true`);
    const w1 = await sound();
    ok('关天气底噪：按钮的天气音、点雪花、小牌都照响',
      w1.btn === true && w1.weather === true && w1.step === true, w1);
    await ev(`XZ.sound.ambient.set(true);true`);

    await set('wxTouch', { on: false });
    const x1 = await sound();
    ok('关天气互动音：点雪花/小牌哑，按钮与其余三类照响',
      x1.weather === false && x1.step === false && x1.btn === true && x1.pet && x1.knock, x1);
    await set('wxTouch', { on: true, vol: 0 });
    const xz = JSON.parse(await ev(`JSON.stringify({ weather: XZ.sound.weatherTap(1),
      step: XZ.sound.ambient.step(), rumble: XZ.sound.rumble(), pet: XZ.sound.petPat() })`));
    ok('天气互动音量 0：点雪花/小牌/雷声都不响（雷声不漏出来），别的照响',
      xz.weather === false && xz.step === false && xz.rumble === false && xz.pet === true, xz);
    await set('wxTouch', { on: true, vol: 70 });

    await set('rua', { on: false });
    const r1 = await sound();
    ok('关揉一揉：只有揉一揉哑（三种入口一起）',
      r1.pet === false && (await ev(`XZ.sound.petRub(1)`)) === false && (await ev(`XZ.sound.petPurr(false)`)) === false &&
      r1.weather && r1.knock && r1.btn, { r1, rub: await ev(`XZ.sound.petRub(1)`), purr: await ev(`XZ.sound.petPurr(false)`) });
    await set('rua', { on: true });

    await set('knock', { on: false });
    const k1 = await sound();
    ok('关敲门：只有敲门哑', k1.knock === false && k1.pet && k1.weather && k1.btn, k1);
    await set('knock', { on: true });

    await ev(`XZ.sound.setMuted(true);true`);
    const m1 = await sound();
    ok('静音总闸仍管全部', !m1.weather && !m1.step && !m1.pet && !m1.knock && !m1.btn, m1);
    await ev(`XZ.sound.setMuted(false);true`);

    /* ---------- ④ 面板 ---------- */
    console.log('\n[4] 面板');
    await ev(`XZ.openSoundSettings();true`);
    await sleep(260);
    const panel = JSON.parse(await ev(`JSON.stringify((function(){
      var card = document.querySelector('[data-sec="snd-multi"]');
      return {
        cards: card ? card.querySelectorAll('.snd-card').length : 0,
        have: ['cardSearch','paper','bubble','kiss','spirit','calm','wxTouch','rua','knock'].filter(function(k){ return !!document.querySelector('[data-card="'+k+'"]'); }),
        vol: !!document.querySelector('#sndVol-wxTouch'),
        wxRow: !!document.querySelector('[data-card="wxTouch"] .snd-on'),
        title: (document.querySelector('.sheet .pcard[data-sec="snd-multi"] .pcard-hd') || {}).textContent || ''
      };
    })())`));
    ok('互动音效一张卡里九枚开关（四类旧账＋纸飞机等五类新账）', panel.cards === 9 && panel.have.length === 9, panel);
    ok('天气互动音有自己的音量滑杆', panel.vol === true, panel);
    ok('分组标题写明各管各的', panel.title.indexOf('互动音效') >= 0 && panel.title.indexOf('各管各的') >= 0, panel.title);
    /* 真点开关：关掉天气互动音 → 落账；再开回来。 */
    await ev(`(function(){var s=document.querySelector('[data-card="wxTouch"] .snd-on');s.checked=false;s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
    await sleep(160);
    ok('点掉天气互动音开关真落账', (await all()).wxTouch.on === false, (await all()).wxTouch);
    ok('点掉后别的开关不受影响', (await all()).rua.on === true && (await all()).knock.on === true, await all());
    await ev(`(function(){var s=document.querySelector('[data-card="wxTouch"] .snd-on');s.checked=true;s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
    await sleep(160);
    ok('开回来落账', (await all()).wxTouch.on === true, (await all()).wxTouch);
    await ev(`XZ.closeSheet();true`);
    await sleep(200);

    /* ---------- ⑤ 天气面板文案 ---------- */
    console.log('\n[5] 天气面板');
    await ev(`XZ.openWeather();true`);
    await sleep(220);
    const wxPanel = JSON.parse(await ev(`JSON.stringify((function(){
      var b=document.getElementById('wxNoiseOn'), row=b?b.closest('.row'):null, st=document.getElementById('wxNoiseSt');
      return { label: row?row.textContent:'', st: st?st.textContent:'' };
    })())`));
    ok('天气声音的说明指回「音效设置 · 天气互动音」', wxPanel.label.indexOf('天气声音') >= 0 && wxPanel.label.indexOf('天气互动音') >= 0, wxPanel.label);
    await ev(`XZ.closeSheet();true`);
    await sleep(180);

    /* ---------- ⑥ 刷新后落账 ---------- */
    console.log('\n[6] 刷新');
    await ev(`XZ.sound.setCfg('wxTouch',{on:false,vol:40});true`);
    await sleep(250);
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!(window.XZ&&XZ.sound&&XZ.sound.cfg&&XZ.data&&document.querySelector('#chatList'))`)) break;
      await sleep(200);
    }
    await sleep(500);
    const saved = await ev(`JSON.stringify({on:XZ.sound.cfg('wxTouch').on,vol:XZ.sound.cfg('wxTouch').vol})`);
    ok('刷新后天气互动音的开关与音量都记得', saved === JSON.stringify({ on: false, vol: 40 }), saved);

    /* ---------- ⑥b 老档迁移：没有 wxTouch 那一格时接 tap.vol ----------
       拆账前天气互动音借的是按钮音的音量；升级后不能把「自己调到 130」的人打回 70。
       不重建整份存档（会牵动 IDB 正本）：直接在内存里删掉 wxTouch、把 tap 调到 130，
       再读一次 cfg——sounds() 的规整就是升级时走的那条路。 */
    console.log('\n[6b] 老档迁移');
    await ev(`(function(){ var s=XZ.data.settings.sounds; delete s.wxTouch; s.tap.vol=130; return true; })()`);
    const mig = await ev(`JSON.stringify({on:XZ.sound.cfg('wxTouch').on,vol:XZ.sound.cfg('wxTouch').vol})`);
    ok('老档没有 wxTouch：音量跟着原来的按钮音 130', mig === JSON.stringify({ on: true, vol: 130 }), mig);
    const migTap = await ev(`XZ.sound.cfg('tap').vol`);
    ok('反向对照：按钮音自己的 130 也没被改写', migTap === 130, migTap);
    await set('wxTouch', { on: true, vol: 70 }); await set('tap', { vol: 70 });

    /* ---------- ⑦ 零异常 ---------- */
    console.log('\n[7] 控制台');
    const noise = errs.filter((e) => !/favicon|net::ERR/i.test(String(e)));
    ok('控制台无异常', noise.length === 0, noise.slice(0, 3));

    console.log('\n合计 ' + pass + '/' + (pass + fail) + '（FAIL ' + fail + '）');
    process.exitCode = fail ? 1 : 0;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { srv.close(); } catch (e) {}
  }
})().catch((e) => { console.error(e); process.exit(1); });
