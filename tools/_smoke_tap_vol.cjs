/* ===========================================================
   _smoke_tap_vol.cjs — 按钮音音量：整行滑杆 + 0~150 + 软限幅（2026-12-01）
   用户：「页面点击按钮的声音太小了，无法设置音量大小。」

   量到的现状（改前 / _scratch/xz_tap_vol_probe.cjs）：
     · 音量杆挤在 .row 右边，实测 **62×17**，手机上很难拖；
     · max=100，而 tap 的峰值闸本来就卡在 .85，拖到头也没余量；
     · 上传的触点音走 <audio>，volume 天花板 1.0，滑杆约 56% 以后就不再变响。

   本段守这几件事：
     A. 源码：TAP_VOL_MAX=150、两处 clamp 都吃它、tapDest（tanh 软限幅）在、
        playTap/wxTapAt 都接总线、wxShot 的 .48 闸已抬、上传音频另解 AudioBuffer。
     B. 面板：滑杆铺满卡宽（≥240×20）、max=150、三格刻度、
        「0＝静音 · 100＝标准 · 150＝最响」、data-tap-silent、值/百分比同步；
        拖动只改内存、change 才落盘；超范围被夹到 0/150；
        换音色重画后滑杆的值不被打回去。
     C. 声音：100→150 的增益真的更大（拦 AudioContext 的 createGain 读 ramp 目标），
        波峰进了 WaveShaper（软限幅）而不是直接怼 destination；
        语义触点音（开关/整行）同样吃这套音量；0＝近乎静音；静音总闸照旧拦。
     D. 自定义上传音频：解出来的 buffer 走同一条总线（音量能推过 100%）。
     E. 全程零异常。

   跑法：node tools/_smoke_tap_vol.cjs（自起 8831 静态服务 + 无头 Chrome）
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8831;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tapvol-smoke-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function chk(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);

  /* ---------- A. 源码 ---------- */
  console.log('\n[A] 源码');
  const snd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');

  chk('TAP_VOL_MAX = 150', /var TAP_VOL_MAX = 150;/.test(snd));
  chk('上限对外可读', /XZ\.sound\.TAP_VOL_MAX = TAP_VOL_MAX/.test(snd));
  chk('sounds() 的 clamp 吃 TAP_VOL_MAX', /Math\.max\(0, Math\.min\(TAP_VOL_MAX, Math\.round\(v\)\)\)/.test(snd));
  chk('tapVol() 的 clamp 也吃 TAP_VOL_MAX', /Math\.max\(0, Math\.min\(TAP_VOL_MAX, v\)\) \/ 100/.test(snd));
  chk('没有残留的「音量卡在 100」写法', !/Math\.min\(100, Math\.round\(v\)\)/.test(snd) && !/Math\.min\(100, v\) \/ 100/.test(snd));

  chk('tapDest：tanh 软限幅总线在', /function tapDest\(\)/.test(snd) && /Math\.tanh\(k \* x\) \/ nk/.test(snd));
  chk('tapDest：2x 过采样', /sh\.oversample = '2x'/.test(snd));
  chk('tapDest：总线在 destination 之前', /g\.connect\(sh\); sh\.connect\(c\.destination\)/.test(snd));
  chk('playTap 走总线', /var dest = tapDest\(\) \|\| c\.destination;/.test(snd));
  chk('playTap 峰值闸抬到 1.5', /Math\.min\(1\.5, Math\.max\(0\.0002, n\[5\] \* scale\)\)/.test(snd));
  chk('playTap 不再直接连 destination', (function () {
    const i = snd.indexOf('function playTap(');
    const body = i < 0 ? '' : snd.slice(i, snd.indexOf('function playBufTap', i) > i ? snd.indexOf('function playBufTap', i) : i + 2200);
    return /g\.connect\(dest\)/.test(body) && !/g\.connect\(c\.destination\)/.test(body);
  })());
  chk('wxTapAt 走总线', /wxShot\(t, tapDest\(\) \|\| c\.destination, mul, flair, kind\)/.test(snd));
  chk('wxShot 峰值闸从 .48 抬到 1.05', /Math\.min\(1\.05, Math\.max\(\.002, peak \* peakMul\)\)/.test(snd));
  chk('天气触点音的增益上限抬到 3', /Math\.min\(3, Number\(gainScale\) \|\| 0\)/.test(snd));
  /* 2026-12-01 用户报「天气触碰音太大声、刺耳」：乘数收到 3.4，带通前多一道低通削齿音；
     2026-12-11 用户报「天气默认音量太大，踩雪和点击按钮的声音反而小了」：
     底噪出厂 30→20，乘数回到 4.2（仍是 8 的一半左右，低通与峰值闸都在） */
  chk('天气触点音乘数收到 4.2', /WX_TAP_MUL = 4\.2/.test(snd) && /Math\.min\(3, Number\(gainScale\) \|\| 0\)\) \* WX_TAP_MUL/.test(snd));

  chk('上传音频另解一份 AudioBuffer', /function decodeCustom\(key, url\)/.test(snd) && /customBuf\[key\] = buf/.test(snd));
  chk('触点音上传件优先进 WebAudio', /customBuf\[key\] && playBufTap\(customBuf\[key\], tapVol\(cfg\)\)/.test(snd));
  chk('上传 / 载入 / 移除三处都接着解', /if \(k === 'tap'\) decodeCustom\(k, v\)/.test(snd) &&
    /if \(key === 'tap'\) decodeCustom\(key, url\)/.test(snd) && /delete customBuf\[key\]/.test(snd));
  chk('探针报出 volMax / tapBus', /volMax: TAP_VOL_MAX, tapBus: !!tapBus/.test(snd));

  chk('面板滑杆的 max 取 TAP_VOL_MAX', /max="' \+ max \+ '"/.test(app) && /XZ\.sound && XZ\.sound\.TAP_VOL_MAX/.test(app));
  chk('滑杆挂 data-tap-silent', /class="snd-vol-range" data-tap-silent/.test(app));
  chk('滑杆不再挂 .input（老 62px 小框）', !/class="input" id="sndVol-tap"/.test(app));
  chk('三格刻度写清 0/100/150', /0＝静音 · 100＝标准 · 150＝最响/.test(app) &&
    /class="snd-vol-tick"><span>静音<\/span><span>标准<\/span><span>更响<\/span>/.test(app));
  chk('拖动时按节流试听（2026-12-11 起按类分派 soundTry）', /if \(now - lastTry > 140\) \{ lastTry = now; soundTry\(key\); \}/.test(app));
  chk('两处写值都过 tapVolClamp', (app.match(/tapVolClamp\(/g) || []).length >= 3);

  chk('CSS 有 v252 段', /v252 · 按钮音音量/.test(css));
  chk('CSS：滑杆铺满', /\.snd-vol input\[type="range"\]\{[\s\S]{0,160}width:100%/.test(css));
  chk('CSS：音量杆撑到 22px', /\.snd-vol-range\{padding:0;height:22px\}/.test(css));
  chk('CSS：20px 圆钮', /\.snd-vol input\[type="range"\]::-webkit-slider-thumb\{[\s\S]{0,140}width:20px;height:20px/.test(css));

  /* ---------- 起服务与浏览器 ---------- */
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,920', 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  let fatal = null;
  const killAll = () => { try { ws && ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get({ host: '127.0.0.1', port: PORT_HTTP, path: '/index.html' }, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    await sleep(400);
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d);
        r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    /* 只认我们这一枚页面：本机 Chrome 里可能还挂着扩展自己的 page target（chrome-extension://…），
       抓到那一枚就会一路「XZ is not defined」。先找 127.0.0.1 / about:blank，再退到任何非扩展页。 */
    const isOurs = (t) => t.type === 'page' && /^(about:blank|http:\/\/127\.0\.0\.1:)/.test(String(t.url || ''));
    const page = (list || []).find(isOurs) ||
      (list || []).find(t => t.type === 'page' && !/^chrome-extension:/.test(String(t.url || '')));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') {
        errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      }
    };
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception || {}).description || r.result.exceptionDetails.text);
      return r.result.result.value;
    };
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: BASE });
    let ready = false;
    for (let i = 0; i < 60; i++) {
      if (await ev(`typeof XZ === 'object' && !!document.querySelector('#chatList') && !!XZ.sound`)) { ready = true; break; }
      await sleep(200);
    }
    if (!ready) {
      const where = await ev(`[String(location.href), typeof XZ]`);
      throw new Error('页面没挂起来：' + JSON.stringify(where));
    }
    await ev(`(function(){ try{ XZ.gate && XZ.gate.open && XZ.gate.open(); }catch(e){}
      var d=document.querySelector('#boot'); d && d.parentNode && d.parentNode.removeChild(d);
      var h=document.querySelector('.hello'); h && h.parentNode && h.parentNode.removeChild(h);
      try{ XZ.confirmClose && XZ.confirmClose(); }catch(e){}
      return 1; })()`);
    await sleep(500);

    /* 拦 AudioContext 的增益与波峰整形，读真发出去的 gain 目标值。
       内置音色走 exponentialRamp（playTap），上传音频走 g.gain.value（playBufTap），
       两样都记，量具才能分别对。 */
    await ev(`(function(){
      window.__tv={ramps:[],vals:[],shapers:0,gains:0};
      var AC = window.AudioContext || window.webkitAudioContext;
      if(!AC || AC.__tvPatched) return 0;
      AC.__tvPatched = 1;
      var og = AC.prototype.createGain;
      AC.prototype.createGain = function(){
        var g = og.apply(this, arguments); window.__tv.gains++;
        var f = g.gain.exponentialRampToValueAtTime.bind(g.gain);
        g.gain.exponentialRampToValueAtTime = function(v, t){ window.__tv.ramps.push(Number(v)); return f(v, t); };
        return g;
      };
      var os = AC.prototype.createWaveShaper;
      AC.prototype.createWaveShaper = function(){ window.__tv.shapers++; return os.apply(this, arguments); };
      var AP = window.AudioParam && window.AudioParam.prototype;
      var dsc = AP && Object.getOwnPropertyDescriptor(AP, 'value');
      if (dsc && dsc.set) {
        Object.defineProperty(AP, 'value', {
          configurable: true, enumerable: dsc.enumerable, get: dsc.get,
          set: function(v){ try { window.__tv.vals.push(Number(v)); } catch (e) {} return dsc.set.call(this, v); }
        });
      }
      return 1; })()`);

    const peak = async () => ev(`(function(){var r=window.__tv.ramps;window.__tv.ramps=[];return r.length?Math.max.apply(null,r):0;})()`);
    const peakVal = async () => ev(`(function(){var r=window.__tv.vals;window.__tv.vals=[];return r.length?Math.max.apply(null,r):0;})()`);
    const clearAll = async () => { await ev(`window.__tv.ramps=[];window.__tv.vals=[];true`); };
    const playPeak = async (vol, preset) => {
      const env = await ev(`[typeof XZ, location.href, !!document.querySelector('#chatList')]`);
      if (env[0] !== 'object') throw new Error('页面上下文丢了：' + JSON.stringify(env));
      await ev(`XZ.sound.setCfg('tap',{on:true,vol:${vol},preset:'${preset}',use:'preset'});true`);
      await peak();                                   /* 清空 */
      const ok = await ev(`XZ.sound.play('tap')`);
      await sleep(60);
      return { ok: !!ok, peak: await peak() };
    };

    /* ---------- C. 声音：100 → 150 真的更响 ---------- */
    console.log('\n[C] 声音');
    const p100 = await playPeak(100, 'boing');
    const p150 = await playPeak(150, 'boing');
    const p70 = await playPeak(70, 'boing');
    chk('70% 照旧出声', p70.ok === true && p70.peak > 0, 'peak ' + p70.peak.toFixed(3));
    chk('100% 的峰值', p100.ok === true && p100.peak > p70.peak, 'peak ' + p100.peak.toFixed(3));
    chk('150% 比 100% 更响', p150.peak > p100.peak * 1.4, 'peak ' + p100.peak.toFixed(3) + ' → ' + p150.peak.toFixed(3));
    chk('150% 的峰值 ≤ 1.5（软限幅前不越界）', p150.peak <= 1.5001, p150.peak.toFixed(3));

    chk('软限幅的 WaveShaper 已插上', (await ev(`window.__tv.shapers`)) >= 1);
    const bus = JSON.parse(await ev(`JSON.stringify((function(){
      var p = XZ.sound.probe();
      return { tapBus: p.tapBus, volMax: p.volMax, ctx: p.ctx };
    })())`));
    chk('探针报出总线已建', bus.tapBus === true && bus.ctx !== 'none', JSON.stringify(bus));

    /* 语义触点音（开关／整行）同样吃这套音量 */
    await ev(`XZ.sound.setCfg('tap',{vol:100,preset:'boing'});true`);
    await peak(); await ev(`XZ.sound.tapVariant('toggleOn',1)`); await sleep(50);
    const sem100 = await peak();
    await ev(`XZ.sound.setCfg('tap',{vol:150,preset:'boing'});true`);
    await peak(); await ev(`XZ.sound.tapVariant('toggleOn',1)`); await sleep(50);
    const sem150 = await peak();
    chk('语义触点音也吃 150%', sem150 > sem100 * 1.4, sem100.toFixed(3) + ' → ' + sem150.toFixed(3));

    /* 0＝近乎静音；静音总闸照旧拦 */
    const p0 = await playPeak(0, 'boing');
    chk('0% 近乎静音（峰值 ≤ 0.001）', p0.peak <= 0.001, p0.peak);
    await ev(`XZ.sound.setCfg('tap',{vol:150});XZ.sound.setMuted(true);true`);
    const muted = await ev(`XZ.sound.play('tap')`);
    chk('静音总闸开着就不响', muted === false);
    await ev(`XZ.sound.setMuted(false);true`);

    /* 随天气那一记也吃同一档音量（记录里的 gain 就是 wxTapAt 实际用的乘数） */
    await ev(`XZ.sound.setCfg('tap',{on:true,vol:100,preset:'wx',wxOn:true});true`);
    await ev(`XZ.sound.play('tap');true`);
    await sleep(120);
    const wx100 = JSON.parse(await ev(`JSON.stringify(XZ.sound.probe().wxTap)`));
    await ev(`XZ.sound.setCfg('tap',{vol:150});XZ.sound.play('tap');true`);
    await sleep(120);
    const wx150 = JSON.parse(await ev(`JSON.stringify(XZ.sound.probe().wxTap)`));
    chk('随天气触点音真的响了', wx100.ok === true && wx100.gain > 0, JSON.stringify(wx100));
    chk('随天气触点音的音量随滑杆走', wx150.gain > wx100.gain, wx100.gain + ' → ' + wx150.gain);
    await ev(`XZ.sound.setCfg('tap',{preset:'boing'});true`);

    /* ---------- B. 面板 ---------- */
    console.log('\n[B] 面板');
    await ev(`XZ.sound.setCfg('tap',{on:true,vol:70});XZ.openSoundSettings();true`);
    await sleep(320);
    /* 2026-12-16：面板重排成四栏吸顶页签（消息音效/通话铃声/按钮音效/互动音效），
       默认停在第一栏；量滑杆几何前先切到「按钮音效」那一栏。 */
    await ev(`document.querySelector('.snd-tabs [data-stab=\"tap\"]').click(); true`);
    await sleep(280);
    const geo = JSON.parse(await ev(`JSON.stringify((function(){
      var el = document.querySelector('#sndVol-tap'); if(!el) return null;
      var r = el.getBoundingClientRect(), card = el.closest('.snd-card').getBoundingClientRect();
      var cs = getComputedStyle(el);
      return { w: Math.round(r.width), h: Math.round(r.height), cardW: Math.round(card.width),
        max: el.max, min: el.min, value: el.value,
        appearance: (cs.appearance || cs.webkitAppearance || ''),
        silent: el.hasAttribute('data-tap-silent'),
        num: (document.querySelector('#sndVol-tapVal') || {}).textContent,
        tick: (document.querySelector('.snd-vol-tick') || {}).textContent,
        title: (document.querySelector('.snd-vol-k') || {}).textContent,
        inputCls: el.className };
    })())`));
    chk('滑杆在面板里', geo !== null);
    chk('铺满卡宽（≥240px）', geo.w >= 240 && geo.w >= geo.cardW - 2, geo.w + '/' + geo.cardW);
    chk('可点高度 ≥ 20px', geo.h >= 20, geo.h + 'px');
    chk('max = 150', geo.max === '150');
    chk('原生外观已关', geo.appearance === 'none');
    chk('挂着 data-tap-silent', geo.silent === true);
    chk('不再挂 .input', String(geo.inputCls).indexOf('input') < 0, JSON.stringify(geo.inputCls));
    chk('三格刻度齐', /静音/.test(geo.tick) && /标准/.test(geo.tick) && /更响/.test(geo.tick), geo.tick);
    chk('说明写着 0/100/150 的语义', /0＝静音/.test(geo.title) && /100＝标准/.test(geo.title) && /150＝最响/.test(geo.title), geo.title);
    chk('初始读数', geo.value === '70' && geo.num === '70%', geo.value + '/' + geo.num);

    const drag = async (v) => ev(`(function(){
      var el=document.querySelector('#sndVol-tap');
      el.value=${v}; el.dispatchEvent(new Event('input',{bubbles:true}));
      return [XZ.sound.cfg('tap').vol, document.querySelector('#sndVol-tapVal').textContent];
    })()`);
    const commit = async () => ev(`(function(){
      var el=document.querySelector('#sndVol-tap');
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return XZ.sound.cfg('tap').vol;
    })()`);

    const savedVol = async () => ev(`(function(){try{var o=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');var v=o.settings&&o.settings.sounds&&o.settings.sounds.tap&&o.settings.sounds.tap.vol;return v===undefined?-1:v;}catch(e){return -1}})()`);

    chk('拖到 120：内存与读数同步', JSON.stringify(await drag(120)) === JSON.stringify([120, '120%']));
    chk('change 落盘', (await commit()) === 120);
    await sleep(900);                                   /* XZ.save 是节流的，等它真正写下去 */
    chk('落盘进了 localStorage', (await savedVol()) === 120, '存档 ' + (await savedVol()));
    chk('拖到 150 也收下', JSON.stringify(await drag(150)) === JSON.stringify([150, '150%']));
    chk('拖到 999 被夹到 150', JSON.stringify(await drag(999)) === JSON.stringify([150, '150%']));
    chk('拖到 -20 被夹到 0', JSON.stringify(await drag(-20)) === JSON.stringify([0, '0%']));
    const zero = JSON.parse(await ev(`JSON.stringify({on:XZ.sound.cfg('tap').on, vol:XZ.sound.cfg('tap').vol})`));
    chk('0% 不被读回默认 70', zero.vol === 0, JSON.stringify(zero));

    /* 拖动只改内存、不落盘（input 不写 localStorage） */
    await sleep(900);
    const beforeDrag = await savedVol();
    await ev(`(function(){
      var el=document.querySelector('#sndVol-tap');
      el.value=90; el.dispatchEvent(new Event('input',{bubbles:true}));
      return 1; })()`);
    await sleep(400);
    chk('拖动中不落盘', (await savedVol()) === beforeDrag, '存档 ' + beforeDrag + ' → ' + (await savedVol()));
    chk('拖动后内存是 90', (await ev(`XZ.sound.cfg('tap').vol`)) === 90);
    chk('change 之后落盘 90', (await commit()) === 90);
    await sleep(900);
    chk('90 真写进了存档', (await savedVol()) === 90, '存档 ' + (await savedVol()));

    /* 换音色重画之后，滑杆的值不被打回去（repaint 只换音色那一块） */
    await ev(`(function(){var b=document.querySelector('[data-tone="send"]');b&&b.click();return 1})()`);
    await sleep(200);
    const afterRepaint = JSON.parse(await ev(`JSON.stringify((function(){
      var el=document.querySelector('#sndVol-tap');
      return { has: !!el, value: el ? el.value : '', num: (document.querySelector('#sndVol-tapVal')||{}).textContent,
               preset: XZ.sound.cfg('tap').preset };
    })())`));
    chk('换音色后滑杆还在且值不变', afterRepaint.has === true && afterRepaint.value === '90' && afterRepaint.num === '90%', JSON.stringify(afterRepaint));
    chk('音色确实换成了「寄出」', afterRepaint.preset === 'send');

    /* ---------- D. 自定义上传音频 ---------- */
    console.log('\n[D] 自定义音频');
    const up = await ev(`(async function(){
      /* 造一个 0.1s 的正弦 wav，走同一条 upload 路径 */
      var sr = 8000, n = 800, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf);
      function ws(off, s){ for (var i=0;i<s.length;i++) dv.setUint8(off+i, s.charCodeAt(i)); }
      ws(0,'RIFF'); dv.setUint32(4, 36+n*2, true); ws(8,'WAVE'); ws(12,'fmt ');
      dv.setUint32(16,16,true); dv.setUint16(20,1,true); dv.setUint16(22,1,true);
      dv.setUint32(24,sr,true); dv.setUint32(28,sr*2,true); dv.setUint16(32,2,true); dv.setUint16(34,16,true);
      ws(36,'data'); dv.setUint32(40, n*2, true);
      for (var i=0;i<n;i++) dv.setInt16(44+i*2, Math.round(Math.sin(i/8)*12000), true);
      var f = new File([buf], 'tap-test.wav', { type: 'audio/wav' });
      var okUp = await XZ.sound.upload('tap', f);
      for (var i2=0;i2<40 && !XZ.sound.probe().customTapBuf;i2++) await new Promise(r=>setTimeout(r,80));
      return { up: okUp, buf: XZ.sound.probe().customTapBuf, use: XZ.sound.cfg('tap').use };
    })()`);
    chk('上传成功', up.up === true && up.use === 'custom', JSON.stringify(up));
    chk('解出了 AudioBuffer', up.buf === true);
    const custom100 = await (async () => {
      await ev(`XZ.sound.setCfg('tap',{vol:100,use:'custom'});true`); await clearAll();
      const ok = await ev(`XZ.sound.play('tap')`); await sleep(60);
      return { ok: !!ok, peak: await peakVal() };
    })();
    const custom150 = await (async () => {
      await ev(`XZ.sound.setCfg('tap',{vol:150});true`); await clearAll();
      const ok = await ev(`XZ.sound.play('tap')`); await sleep(60);
      return { ok: !!ok, peak: await peakVal() };
    })();
    chk('上传音频也出声（走 WebAudio，不再只认 <audio>）', custom100.ok === true && custom100.peak > 0.5,
      JSON.stringify(custom100));
    chk('上传音频在 150% 真的更响', custom150.peak > custom100.peak * 1.4,
      custom100.peak.toFixed(3) + ' → ' + custom150.peak.toFixed(3));
    await ev(`XZ.sound.clearCustom('tap');XZ.sound.setCfg('tap',{vol:70,preset:'boing'});true`);

    /* ---------- E. 异常 ---------- */
    console.log('\n[E] 异常');
    chk('零未捕获异常', errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (e) {
    fatal = e;
    console.log('\n  !! 中途异常：' + (e && (e.stack || e)));
  } finally {
    killAll();
    await sleep(300);
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
    if (fatal) console.log('中途异常：' + (fatal.stack || fatal));
    process.exit(fail || fatal ? 1 : 0);
  }
})().catch((e) => { console.error(e); process.exit(1); });
