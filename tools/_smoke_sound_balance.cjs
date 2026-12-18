/* ===========================================================
   _smoke_sound_balance.cjs — 天气底噪与触点音的相对响度（2026-12-11）
   用户：「天气默认音量太大，踩雪和点击按钮的声音反而小了」。

   改动口径：
     · 天气底噪出厂音量 30 → 20（老档若还停在 30，一次性跟着降到 20；
       自己调过的一律不动，见 js/sound.js 的 wxVolBoot）；
     · 按钮音整体增益 TAP_BOOST 1.8 → 2.1；
     · 天气触屏音乘数 WX_TAP_MUL 3.4 → 4.2（踩雪／点雪花那一记）；
     · 小牌「踩雪」那一记原走天气底噪那一路，单独补 peakMul 1 → 1.8（WX_STEP_MUL）；
       2026-12-11 拆账后改走触点音总线（归 wxTouch 自己的开关与音量），
       峰值乘数改按 volume × 0.82 给——70% 时 0.055×0.574≈0.0316，与改前同响度。

   守这些：
     ① 源码：四个数与原档迁移都在，wxCfg 的兜底也是 20；
     ② 运行期（新档）：probe().vol = 20，面板与引擎同值；
     ③ 运行期：按钮音在默认 70 时的峰值 = .40 × .70 × 2.1（±5%）；
     ④ 运行期：天气触点音在默认 70 时的乘数 = 1.47 × 4.2（±3%）；
     ⑤ 运行期：小牌踩雪的峰值 = .055 × (.70 × .82)（±8%）；
     ⑥ 运行期（老档 30）：开机后落成 20，存档也跟着写回；
     ⑦ 运行期（老档 42）：一个数都不动（反向对照）；
     ⑧ 控制台无异常。
   跑法：node tools/_smoke_sound_balance.cjs      （加 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-sndbal-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[0] 源码');
const snd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const core = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
ok('core.js 天气出厂音量 20', /wxNoise: \{ on: true, vol: 20 \}/.test(core) && !/wxNoise: \{ on: true, vol: 30 \}/.test(core));
ok('wxCfg 兜底也是 20（没有存档这一格时）', /var v = o \? Number\(o\.vol\) : 20;/.test(snd) && /if \(!isFinite\(v\)\) v = 20;/.test(snd));
ok('按钮音增益 TAP_BOOST = 2.1', /var TAP_BOOST = 2\.1;/.test(snd));
ok('天气触点音乘数 WX_TAP_MUL = 4.2', /var WX_TAP_MUL = 4\.2;/.test(snd));
ok('小牌踩雪改走触点音总线：WX_STEP_TOUCH = 0.82（volume × 0.82）', /var WX_STEP_TOUCH = \.82;/.test(snd) && /vol \* WX_STEP_TOUCH/.test(snd) && /tapDest\(\) \|\| actx\.destination/.test(snd));
ok('老档迁移：只动仍停在 30 的，旗标在 localStorage',
  /var WX_VOL_FLAG = 'xz-wx-vol-20'/.test(snd) && /if \(Number\(o\.vol\) !== 30\) return false;/.test(snd) &&
  /localStorage\.setItem\(WX_VOL_FLAG, '1'\)/.test(snd));
ok('迁移挂在 hydrate 之后（正本在 IDB）',
  /if \(typeof XZ\.hydrate === 'function'\)/.test(snd) && /wxVolBoot\(\)/.test(snd) &&
  /p\.then\(after, after\)/.test(snd));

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
    '--no-proxy-server', '--disable-extensions', '--mute-audio', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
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
    const nav = async () => {
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_t=' + Date.now() + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`!!(window.XZ && XZ.data && XZ.sound && XZ.sound.ambient) && !!document.body.dataset.view`);
        if (ready) break;
        await sleep(150);
      }
      await ev(`try { XZ.splash.hide(); } catch (e) {}; true`);
      await sleep(700);
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });

    /* ---------- ① 新档：出厂 20 ---------- */
    console.log('\n[1] 新档');
    await nav();
    const fresh = JSON.parse(await ev(`JSON.stringify({ probe: XZ.sound.ambient.probe().vol,
      engine: XZ.sound.ambient.vol('snow'), cfg: XZ.sound.cfg('tap').vol })`));
    ok('新档天气音量 20', fresh.probe === 20 && fresh.engine === 20, fresh);
    ok('按钮音默认仍是 70（滑杆语义没动）', fresh.cfg === 70, fresh);

    /* ---------- ② 三处声音的峰值/乘数 ---------- */
    console.log('\n[2] 声音');
    await ev(`(function(){
      window.__sb = { lin: [], exp: [] };
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || AC.__sbPatched) return true;
      AC.__sbPatched = 1;
      /* 只记「增益节点」上的排程：频率滑音（boing 的 620→380）也在 exponentialRamp
         上，全局挂一层会把 590 当成峰值。 */
      var og = AC.prototype.createGain;
      AC.prototype.createGain = function(){
        var g = og.apply(this, arguments);
        var er = g.gain.exponentialRampToValueAtTime.bind(g.gain);
        g.gain.exponentialRampToValueAtTime = function(v,t){ try{window.__sb.exp.push(Number(v));}catch(e){} return er(v,t); };
        var lr = g.gain.linearRampToValueAtTime.bind(g.gain);
        g.gain.linearRampToValueAtTime = function(v,t){ try{window.__sb.lin.push(Number(v));}catch(e){} return lr(v,t); };
        return g;
      };
      return true; })()`);
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); true`);
    await sleep(200);
    const reset = () => ev(`window.__sb.lin.length=0;window.__sb.exp.length=0;true`);
    const mx = async () => JSON.parse(await ev(`JSON.stringify({ lin: Math.max.apply(null, [0].concat(window.__sb.lin)),
      exp: Math.max.apply(null, [0].concat(window.__sb.exp)) })`));

    await ev(`XZ.sound.setCfg('tap',{on:true,preset:'boing',vol:70,use:'preset'});true`);
    await reset(); await ev(`XZ.sound.play('tap');true`); await sleep(80);
    const boing = await mx();
    ok('按钮音峰值 ≈ .40 × .70 × 2.1', boing.exp > .55 && boing.exp < .63, boing);

    await ev(`XZ.sound.setCfg('tap',{preset:'wx',wxOn:true,vol:70});XZ.sound.ambient.setScene('');XZ.season.setWeather('snow');true`);
    await reset(); await ev(`XZ.sound.play('tap');true`); await sleep(140);
    const wxp = JSON.parse(await ev(`JSON.stringify(XZ.sound.probe().wxTap)`));
    ok('天气触点音乘数 ≈ 1.47 × 4.2', wxp.ok === true && Math.abs(wxp.gain - 6.174) < .2, wxp);

    await reset(); await ev(`XZ.sound.ambient.step();true`); await sleep(140);
    const step = await mx();
    ok('小牌踩雪峰值 ≈ .055 × .70 × .82', step.lin > .029 && step.lin < .034, step);

    /* ---------- ③ 老档 30：一次性降到 20 ---------- */
    console.log('\n[3] 老档迁移');
    await ev(`localStorage.clear(); localStorage.setItem('xuzika-v1', JSON.stringify({
      settings: { wxNoise: { on: true, vol: 30 } }, cards: [], groups: [], contacts: [], msgs: {} })); true`);
    await nav();
    let old = JSON.parse(await ev(`JSON.stringify({ vol: XZ.sound.ambient.probe().vol,
      saved: (JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings||{}).wxNoise,
      flag: localStorage.getItem('xz-wx-vol-20') })`));
    ok('老档 30 开机后落成 20', old.vol === 20, old);
    ok('存档写回 20（不是只改内存）', old.saved && old.saved.vol === 20, old.saved);
    ok('一次性旗标已记', old.flag === '1', old.flag);

    /* ---------- ④ 老档 42：一个数都不动（反向对照） ---------- */
    console.log('\n[4] 反向对照');
    await ev(`localStorage.clear(); localStorage.setItem('xuzika-v1', JSON.stringify({
      settings: { wxNoise: { on: true, vol: 42 } }, cards: [], groups: [], contacts: [], msgs: {} })); true`);
    await nav();
    const keep = JSON.parse(await ev(`JSON.stringify({ vol: XZ.sound.ambient.probe().vol,
      saved: (JSON.parse(localStorage.getItem('xuzika-v1')||'{}').settings||{}).wxNoise })`));
    ok('自己调过的 42 原样保留', keep.vol === 42 && keep.saved && keep.saved.vol === 42, keep);

    ok('控制台无异常', errs.length === 0, errs.slice(0, 3));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    await new Promise((r) => srv.close(r));
    for (let i = 0; i < 8; i++) {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
      await sleep(150);
    }
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  if (fail) process.exitCode = 1;
})().catch((e) => { console.error(e); process.exit(1); });
