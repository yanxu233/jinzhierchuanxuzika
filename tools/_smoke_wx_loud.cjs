/* ===========================================================
   _smoke_wx_loud.cjs — 天气音量 100% 以上自动补齐响度（2026-12-25）
   用户：「但是音量还是感觉特别小，我已经拉了200，还是非常小。」

   守这些：
     ① 源码：sound.js 有高音量自动补响度（wxAutoHi / 前馈 preIn / 压缩后 postIn /
        tanh 软限幅 / 压缩器改轻）；文案标注「100% 以上自动补齐」；
     ② 运行期：
        · 默认 20% 仍是轻柔底噪（master≈0.32、normGain=1）；
        · 100% 仍是原标准（master≈1.5、normGain=1、不触发自动补）；
        · 拉到 200%：master/normGain 明显抬升，雪天输出 RMS 从 <0.1 提到 >0.15；
          薄雾这类原本几乎无声的档也拉到可听（RMS >0.12）；
          夜里场景也随总闸补到可听；输出峰值受软限幅管住；
        · 回到 20% 立刻复位（normGain=1、master≈0.32、RMS 回落）；
     ③ 320/无异常。
   跑法：node tools/_smoke_wx_loud.cjs              （源码）
         XZ_SERVE=dist node tools/_smoke_wx_loud.cjs （部署产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-wxloud-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

const sound = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const en = fs.readFileSync(path.join(ROOT, 'js/lang-en.js'), 'utf8');

ok('S1 源码：有高音量自动补响度开关与前后两枚测量点',
  /function wxAutoHi\(cfg\)/.test(sound) && /preIn = c\.createAnalyser\(\)/.test(sound) &&
  /postIn = c\.createAnalyser\(\)/.test(sound) && /amb\.preIn\.getFloatTimeDomainData\(hiBuf\)/.test(sound));
ok('S2 源码：压缩器改轻 + 末端 tanh 软限幅',
  /comp\.threshold\.value = -2/.test(sound) && /comp\.ratio\.value = 4/.test(sound) &&
  /comp\.connect\(postIn\)/.test(sound) &&
  /createWaveShaper\(\)/.test(sound) && /Math\.tanh\(/.test(sound) &&
  /output\.connect\(soft\); soft\.connect\(c\.destination\)/.test(sound));
ok('S3 源码：100% 以下维持原口径、200% 目标更高、回到 ≤100% 复位',
  /return wxMixVol\(cfg\) > 100;/.test(sound) &&
  /wxNormTarget = nv \/ 100 \* \.11 \* \(1 \+ \(nv - 100\) \/ 100 \* \.3\)/.test(sound) &&
  /if \(!cfg\.norm && !wxAutoHi\(cfg\)\) wxNormGain = 1;/.test(sound));
ok('S4 文案：天气/场景音量说明标出 100% 以上自动补齐 + 英译',
  /100% 以上自动补齐各档响度/.test(app) && /100% 以上同样自动补齐响度/.test(app) &&
  /loudness auto-compensated above 100%/.test(en));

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
    const snap = () => ev(`(function(){
      var s = XZ.sound.ambient.sample(), p = XZ.sound.ambient.probe();
      return { rms: s.rms, peak: s.peak, vol: p.vol, master: p.master, normGain: p.normGain,
        on: p.on, active: p.active, norm: p.norm, weather: XZ.season.weather() };
    })()`);
    const bestOf = async (n, gap) => {
      let best = null;
      for (let i = 0; i < n; i++) {
        const s = await snap();
        if (!best || s.rms > best.rms) best = s;
        await sleep(gap || 180);
      }
      return best;
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 932, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
    await waitFor(`typeof XZ === 'object' && !!XZ.openWeather && !!document.querySelector('.cx-nav')`, 12000);
    await sleep(500);
    await ev(`(function(){if(XZ.splash)XZ.splash.hide();['#boot','.hello','.confirm'].forEach(function(s){document.querySelectorAll(s).forEach(function(e){if(e.parentNode)e.parentNode.removeChild(e)})});return 1})()`);
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); 1`);
    await waitFor(`XZ.sound.probe().ctx === 'running'`, 3000);
    await sleep(250);

    console.log('\nA. 默认 20% 与 100% 口径不变');
    await ev(`XZ.sound.ambient.setScene(''); XZ.season.setWeather('snow'); XZ.sound.ambient.setVol(20); 1`);
    await sleep(1300);
    const p20 = await snap();
    ok('A1 默认 20% 仍是原轻柔口径（master≈0.32、normGain=1）',
      p20 && p20.master > 0.25 && p20.master < 0.4 && Math.abs(p20.normGain - 1) < 0.05 && p20.vol === 20, p20);
    await ev(`XZ.sound.ambient.setVol(100); 1`);
    await sleep(1300);
    const p100 = await snap();
    ok('A2 100% 仍是原标准（master 1.4~1.6、normGain=1、不触发自动补）',
      p100 && p100.master > 1.4 && p100.master < 1.6 && Math.abs(p100.normGain - 1) < 0.05 && p100.norm === false, p100);

    console.log('\nB. 拉到 200%：雪天输出明显变响');
    await ev(`XZ.sound.ambient.setVol(200); 1`);
    await sleep(1800);
    const p200 = await bestOf(4, 180);
    ok('B1 200% 触发自动补响度（master 大升、normGain > 1.5）',
      p200 && p200.vol === 200 && p200.master > p100.master * 2.2 && p200.normGain > 1.5, p200);
    ok('B2 雪天 200% 输出 RMS 明显大于 100% 且达到可听（>0.15）',
      p200 && p200.rms > 0.15 && p200.rms > p100.rms * 2.2, { rms100: p100.rms, rms200: p200.rms, peak: p200.peak });
    ok('B3 输出峰值仍在合理范围（末端 tanh 软限幅兜底）', p200 && p200.peak < 1.3, p200 && p200.peak);

    console.log('\nC. 原本几乎静音的薄雾 / 夜里场景也能拉到可听');
    await ev(`XZ.season.setWeather('fog'); XZ.sound.ambient.setVol(20); 1`);
    await sleep(500);
    await ev(`XZ.sound.ambient.setVol(200); 1`);
    await sleep(2800);
    const fog = await bestOf(4, 180);
    ok('C1 薄雾 200% 从几乎无声补到 RMS >0.12', fog && fog.weather === 'fog' && fog.rms > 0.12 && fog.normGain > 2, fog);
    await ev(`XZ.sound.ambient.setScene('night'); XZ.season.setWeather('rain'); XZ.sound.ambient.setVol(20); 1`);
    await sleep(500);
    await ev(`XZ.sound.ambient.setVol(200); 1`);
    await sleep(2800);
    const night = await bestOf(4, 180);
    ok('C2 夜里场景 200% 同样补到可听（RMS >0.08）', night && night.rms > 0.08 && night.normGain > 2, night);

    console.log('\nD. 拉回 20% 立刻复位，不残留高增益');
    await ev(`XZ.sound.ambient.setScene(''); XZ.season.setWeather('snow'); XZ.sound.ambient.setVol(20); 1`);
    await waitFor(`XZ.sound.ambient.probe().master < 0.4`, 2600);
    await sleep(350);
    const back = await snap();
    ok('D1 拉回 20%：normGain=1、master≈0.32、RMS 回落',
      back && back.vol === 20 && Math.abs(back.normGain - 1) < 0.05 &&
      back.master > 0.25 && back.master < 0.4 && back.rms < 0.06, back);

    ok('E 零页面异常', errs.length === 0, errs.slice(0, 4));
    console.log('\n==== _smoke_wx_loud : ' + pass + ' PASS / ' + fail + ' FAIL ====');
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
