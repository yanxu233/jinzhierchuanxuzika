/* ===========================================================
   _smoke_wx_ember.cjs — 天气背景音的「屋里生火」暖意副轨（2026-12-11）
   用户：「天气的背景音只有雪的声音，没有暖炉之类温暖的声音」。

   改动口径：
     · sound.js：从现有两段噪声分一路 260Hz 低通＝炉火低燃；
       稀疏的柴火爆裂走 wxShot('ember', amb.master)，1.2~4.2 秒一粒，不成节拍；
     · 只在雪类天气（snow/flake/sleet/glow）与「壁炉」场景出现，
       与天气底噪同一份总闸（开关/音量/静音/让路/睡眠/后台）；
     · settings.wxNoise.ember 出厂开，关掉才写 false；
     · app.js 首屏「在哪儿」下方一枚 #wxEmberOn，不再藏在「细节」里。

   守这些：
     ① 源码：EMBER_KEYS、ember 音色、setEmber、面板 #wxEmberOn 都在；
     ② 新档：probe().ember = true，面板开关默认勾上；
     ③ 雪档：emberActive 且低燃增益推起来，几秒内真有柴火爆裂（crackles 增长）；
     ④ 反向：雨档 / 关掉开关 / 静音时都不出声，裂声计数不涨；
     ⑤ 存档：setEmber(false) 落盘、刷新后还在；
     ⑥ 控制台无异常。
   跑法：node tools/_smoke_wx_ember.cjs   （加 XZ_SERVE=dist 量产物）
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
const PROFILE = path.join(os.tmpdir(), 'xz-ember-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

console.log('\n[0] 源码');
/* 静态断言读源码（dist 是 minify 过的，正则会假红）；运行期才走 XZ_SERVE。 */
const snd = fs.readFileSync(path.join(ROOT, 'js/sound.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
ok('雪类与壁炉才带暖意', /var EMBER_KEYS = \{ snow:\s*1, flake:\s*1, sleet:\s*1, glow:\s*1, fire:\s*1 \}/.test(snd));
ok('柴火短音有专用形状', /ember:\s*\{ hz: 1750[^}]+peak: \.022/.test(snd));
ok('偶发柴火走同一枚 master（rawShape=true 保留老包络）', /wxShot\('ember', amb\.master, 1, null, null, null, true\)/.test(snd));
ok('低燃支路从原两段噪声分出，不新增音源', /srcGainA\.connect\(lpE\); srcGainB\.connect\(lpE\)/.test(snd) && /lpE\.connect\(emberBed\); emberBed\.connect\(master\)/.test(snd));
ok('开关落 settings.wxNoise.ember 并写盘', /cfg\.ember = !!on/.test(snd) && /setEmber: function/.test(snd));
ok('wxCfg 出厂兜底为开', /ember: !\(o && o\.ember === false\)/.test(snd));
ok('后台闸：切走收定时器', /try \{ wxEmberSchedule\(\); \} catch \(e\) \{\}/.test(snd));
ok('面板首屏有 #wxEmberOn', /id="wxEmberOn"/.test(app) && /XZ\.sound\.ambient\.setEmber\(emberEl\.checked\)/.test(app));
ok('面板开关不在细节里', app.indexOf('id="wxEmberOn"') < app.indexOf('id="wxDetail"'));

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
      if (r && r.error) throw new Error('CDP ERR ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const P = () => ev('XZ.sound.ambient.probe()');
    const waitFor = async (expr, ms) => {
      for (let i = 0; i * 150 < ms; i++) { if (await ev(expr)) return true; await sleep(150); }
      return false;
    };
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: 'http://127.0.0.1:' + PORT + '/index.html?_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.cx-nav')`)) {
          await sleep(400); return;
        }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    const openPanel = async () => {
      await ev(`try { XZ.splash.hide(); } catch (e) {} XZ.openDrawer(); document.querySelector('.dw-wxg-sim').click()`);
      for (let i = 0; i < 40; i++) { if (await ev(`!!document.querySelector('#wxGrid')`)) { await sleep(150); return; } await sleep(100); }
      throw new Error('天气面板没开起来');
    };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });

    /* ---------- ① 新档：出厂开、面板首屏可见 ---------- */
    console.log('\n[1] 新档出厂');
    await nav();
    await ev(`try { XZ.splash.hide(); } catch (e) {}`);
    await ev(`XZ.weather.setWeather('none')`);
    let p = await P();
    ok('探针不自建音频上下文', p && p.ctx === 'none' && p.built === false);
    ok('暖意出厂开', p && p.ember === true, { ember: p && p.ember });
    ok('停档时不带暖意', p && p.emberActive === false);
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await sleep(300);
    ok('首次手势解锁共用上下文', (await P()).ctx !== 'none');
    await openPanel();
    ok('首屏开关默认勾上', await ev(`document.querySelector('#wxEmberOn').checked === true`));
    ok('小字说明写在首屏', (await ev(`document.querySelector('.wx-ember-row .k small').textContent`)).indexOf('柴火') >= 0);

    /* ---------- ② 雪档：低燃推起来 + 真有爆裂 ---------- */
    console.log('\n[2] 雪档');
    await ev(`XZ.weather.setWeather('snow')`);
    await openPanel();          /* 量具绕过了面板的点击，重开一次让它重画 */
    await sleep(900);
    p = await P();
    ok('雪档暖意生效', p && p.emberActive === true && p.active === true, { emberActive: p && p.emberActive });
    ok('低燃支路增益推起来', p && p.emberBed > 0.05, { emberBed: p && p.emberBed });
    ok('状态行说屋里生着火', (await ev(`document.querySelector('#wxNoiseSt').textContent`)).indexOf('屋里生着火') >= 0);
    const c0 = p.crackles;
    ok('几秒内真有柴火爆裂', await waitFor(`XZ.sound.ambient.probe().crackles > ${c0}`, 7000), { from: c0, now: (await P()).crackles });
    ok('两段源仍是 2（没另起音源）', p && p.srcCount === 2);

    /* ---------- ③ 反向：雨档 / 关掉 / 静音 ---------- */
    console.log('\n[3] 反向对照');
    await ev(`XZ.weather.setWeather('rain')`);
    await sleep(1700);       /* setTargetAtTime 时间常数 .35s，等五个常数再读残值 */
    p = await P();
    ok('雨档不带暖意', p && p.emberActive === false, { emberActive: p && p.emberActive });
    ok('雨档低燃收掉', p && p.emberBed < 0.02, { emberBed: p && p.emberBed });
    const cRain = p.crackles;
    await sleep(4600);
    ok('雨档不再爆裂', (await P()).crackles === cRain, { from: cRain, now: (await P()).crackles });

    await ev(`XZ.weather.setWeather('snow')`);
    await sleep(300);
    await ev(`XZ.sound.ambient.setEmber(false)`);
    await openPanel();
    await sleep(1700);
    p = await P();
    ok('关掉后雪档也不带暖意', p && p.emberActive === false);
    ok('关掉后低燃收掉', p && p.emberBed < 0.02, { emberBed: p && p.emberBed });
    ok('开关落进存档', await ev(`XZ.data.settings.wxNoise.ember === false`));
    ok('面板开关跟着取消勾选', await ev(`document.querySelector('#wxEmberOn').checked === false`));
    const cOff = p.crackles;
    await sleep(4600);
    ok('关掉后不再爆裂', (await P()).crackles === cOff, { from: cOff, now: (await P()).crackles });

    /* 静音总闸：暖意跟着让路（反向对照继续） */
    await ev(`XZ.sound.ambient.setEmber(true)`);
    await sleep(300);
    await ev(`XZ.sound.setMuted(true)`);
    await sleep(500);
    p = await P();
    ok('静音时暖意让路', p && p.muted === true && p.emberActive === false);
    await ev(`XZ.sound.setMuted(false)`);
    await sleep(500);
    ok('解除静音暖意回来', (await P()).emberActive === true);

    /* ---------- ④ 壁炉场景 ---------- */
    console.log('\n[4] 壁炉场景');
    await ev(`XZ.sound.ambient.setScene('fire')`);
    await sleep(900);
    p = await P();
    ok('壁炉场景也带暖意', p && p.emberActive === true && p.soundKey === 'fire', { key: p && p.soundKey });
    await ev(`XZ.sound.ambient.setScene('')`);

    /* ---------- ⑤ 刷新后存档还在 ---------- */
    console.log('\n[5] 刷新持久');
    await ev(`XZ.sound.ambient.setEmber(false)`);
    await sleep(200);
    await nav();
    await openPanel();
    p = await P();
    ok('刷新后开关仍是关', p && p.ember === false && p.emberActive === false, { ember: p && p.ember });
    ok('刷新后面板不勾', await ev(`document.querySelector('#wxEmberOn').checked === false`));
    await ev(`XZ.sound.ambient.setEmber(true)`);   /* 还原，别把用户档留在关 */

    console.log('\n[6] 收尾');
    ok('无控制台异常', errs.length === 0, errs.slice(0, 3));
    console.log('\n小计：' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    fail++;
    console.error('\n量具异常：' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    try { srv.close(); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
