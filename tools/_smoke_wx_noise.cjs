/* _smoke_wx_noise.cjs — 天气背景音（2026-11-26）
   自起 8851；量具只读 XZ.sound.ambient.probe()，不碰 AudioContext 本身。
   跑法：node tools/_smoke_wx_noise.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_SRV = 8851;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxnoise-' + Date.now());
process.on('exit', () => {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
const getJSON = p => new Promise((res, rej) => {
  http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
    let s = ''; r.on('data', d => s += d);
    r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
  }).on('error', rej);
});

(async () => {
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT_SRV), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej));
        break;
      } catch (e) { await sleep(150); }
    }
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String(m.params.exceptionDetails.text || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method: method, params: params || {} }));
    });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error('eval 失败: ' + expr.slice(0, 140));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 &&
                      typeof XZ === 'object' && !!document.querySelector('.cx-nav')`)) {
          await sleep(400); return;
        }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    const P = () => ev('XZ.sound.ambient.probe()');
    const openPanel = async () => {
      await ev(`XZ.openDrawer(); document.querySelector('.dw-wxg-sim').click()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#wxGrid')`)) {
          /* v450 面板分了天气/背景音两页签：这一支点控件都靠 JS click，先切到背景音页，
             频谱画布才有真实宽度可画（toDataURL 判据）。 */
          await ev(`(function(){var t=document.querySelector('.wx-tab[data-wxtab="sound"]');if(t)t.click();return 1})()`);
          await sleep(160); return;
        }
        await sleep(100);
      }
      throw new Error('天气面板没开起来');
    };
    const shot = async name => {
      if (!process.env.SHOT) return;
      await ev(`try { XZ.splash.hide(); } catch (e) {}
        var x = document.querySelector('.hello-x'); if (x) x.click();
        document.querySelectorAll('.toast-stack').forEach(function (el) { el.remove(); });`);
      await sleep(750);
      await ev(`document.querySelector('#wxVisual').scrollIntoView({ block: 'center' })`);
      await sleep(250);
      const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(r.result.data, 'base64'));
    };

    await nav();
    await ev(`try { XZ.splash.hide(); } catch (e) {}`);

    /* 量具只读探针本身不许建 AudioContext；建上下文要走真首次手势那一路。 */
    let p0 = await P();
    ok('探针不自建音频上下文', p0 && p0.ctx === 'none' && p0.built === false);
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await sleep(250);
    ok('首次手势解锁共用上下文', (await P()).ctx !== 'none');
    await ev(`XZ.weather.setWeather('none')`);
    await sleep(300);

    /* 1. 出厂值：开关开、音量 20（2026-12-11 用户「天气默认音量太大」，30→20）；天气为停时不出声。 */
    let p = await P();
    ok('出厂默认开启', p && p.on === true, JSON.stringify(p));
    ok('出厂音量 20', p && p.vol === 20);
    ok('统一听感默认关闭', p && p.norm === false);
    ok('停时不发声', p && p.active === false && p.weather === 'none');

    /* 2. 存档落了 settings.wxNoise，且随 settings 整桶走。 */
    const saved = await ev(`JSON.parse(localStorage.getItem('xuzika-v1') || '{}').settings || {}`);
    ok('开关与音量进存档', saved && saved.wxNoise && saved.wxNoise.on === true && saved.wxNoise.vol === 20,
      JSON.stringify(saved && saved.wxNoise));

    /* 3. 真从抽屉那枚天气钮进面板，控件默认值与引擎一致。 */
    await openPanel();
    ok('面板开关默认开着', await ev(`document.querySelector('#wxNoiseOn').checked === true`));
    ok('统一听感开关默认关闭', await ev(`document.querySelector('#wxNormOn').checked === false`));
    ok('面板音量默认 20', await ev(`document.querySelector('#wxNoiseVol').value === '20'`));
    ok('音量可扩展到 200 并支持手输', await ev(`document.querySelector('#wxNoiseVol').max === '200' &&
      !!document.querySelector('#wxNoiseVolNum') && document.querySelector('#wxNoiseVolNum').max === '200'`));
    ok('真实输出可视化已接入', await ev(`!!document.querySelector('#wxWave') &&
      document.querySelector('#wxWave').getAttribute('aria-label').indexOf('频谱') >= 0 &&
      document.querySelectorAll('.wx-band').length === 5`));

    /* 4. 切到雨：天气换档、背景音真起来、状态行报细雨。 */
    await ev(`document.querySelector('#wxGrid button[data-wx="rain"]').click()`);
    await sleep(1100);
    p = await P();
    ok('切雨档后天气是 rain', (await ev(`XZ.weather.weather()`)) === 'rain');
    ok('雨档背景音在播', p && p.active === true && p.built === true, JSON.stringify(p));
    ok('雨档走雨的那一支', p && p.gainA > 0.05 && p.gainA > p.gainB,
      'A=' + (p && p.gainA) + ' B=' + (p && p.gainB));
    ok('状态行写细雨', (await ev(`document.querySelector('#wxNoiseSt').textContent`)).indexOf('细雨') >= 0);
    const rainSample = await ev(`XZ.sound.ambient.sample()`);
    ok('可视化读到真实非零波形', rainSample && rainSample.rms > 0 && rainSample.peak > 0 &&
      rainSample.wave.some(v => Math.abs(v) > 0.001), JSON.stringify({ rms: rainSample && rainSample.rms, peak: rainSample && rainSample.peak }));
    ok('实时频谱有 32 路真实输出', rainSample && rainSample.spectrum.length === 32 &&
      rainSample.spectrum.some(v => v > 0.001), JSON.stringify(rainSample && rainSample.spectrum));
    ok('音色名与峰值显示在频谱头部', await ev(`document.querySelector('#wxVisualState').textContent.indexOf('细雨') >= 0 &&
      document.querySelector('#wxVisualState').textContent.indexOf('峰值') >= 0`));
    ok('雨档波形与雨路刻度活跃', rainSample && rainSample.bands.rain > rainSample.bands.wind,
      JSON.stringify(rainSample && rainSample.bands));
    /* v132 起频谱折进「细节」默认收起，画布量之前先把那一层摊开（ResizeObserver 下一帧重算尺寸）。 */
    await ev(`(function(){
      var b = document.querySelector('#wxDetailBtn');
      if (b && !document.querySelector('.wx-noise').classList.contains('is-detail')) b.click();
    })()`);
    await sleep(350);
    ok('可视化画布正在更新', await ev(`document.querySelector('#wxVisual').classList.contains('is-live') &&
      document.querySelector('#wxWave').toDataURL().length > 1000`));
    await shot('_wx_visualizer_rain.png');

    /* 4b. 消息声响起时背景音退半步，之后自己回来——不把提示音加大。 */
    const baseMaster = p.master;
    await ev(`XZ.sound.play('partnerMsg')`);
    await sleep(260);
    let pd = await P();
    ok('消息声让背景音退半步', pd && pd.duck === true && pd.master < baseMaster * 0.9,
      'master=' + pd.master + ' base=' + baseMaster);
    await sleep(1900);
    let pu = await P();
    ok('让路后自己回来', pu && pu.duck === false && pu.master > baseMaster * 0.85,
      'master=' + pu.master + ' base=' + baseMaster);

    /* 5. 切回「停」：真静下来。 */
    await ev(`document.querySelector('#wxGrid button[data-wx="none"]').click()`);
    await sleep(1100);
    p = await P();
    ok('停档背景音收掉', p && p.active === false && p.gainA < 0.02 && p.gainB < 0.02, JSON.stringify(p));
    ok('停档状态行说停了', (await ev(`document.querySelector('#wxNoiseSt').textContent`)).indexOf('停了') >= 0);

    /* 6. 关掉开关再切雪：不出声；重开立刻出声。 */
    await ev(`document.querySelector('#wxNoiseOn').click()`);
    ok('面板能关掉自动播放', (await P()).on === false);
    await ev(`document.querySelector('#wxGrid button[data-wx="snow"]').click()`);
    await sleep(600);
    ok('关掉后换雪仍不出声', (await P()).active === false);
    await ev(`document.querySelector('#wxNoiseOn').click()`);
    await sleep(900);
    p = await P();
    ok('重开后雪档立刻在播', p && p.on === true && p.active === true, JSON.stringify(p));
    ok('雪档走风雪那一支', p && p.gainB > 0.05 && p.gainB > p.gainA,
      'A=' + p.gainA + ' B=' + p.gainB);

    /* 6b. 新增四档各有自己的音色，不是同一副声音调比例。 */
    const pick = async k => {
      await ev(`document.querySelector('#wxGrid button[data-wx="${k}"]').click()`);
      await sleep(1400);
      return P();
    };
    let ps = await pick('storm');
    ok('雷雨走远雷垫底', ps && ps.preset === 'storm' && ps.branches.rumble > 0.008, JSON.stringify(ps.branches));
    ok('雷雨比雨更密', ps && ps.branches.rain > 0.16 && ps.branches.rain > ps.branches.rumble);
    let pw = await pick('wind');
    ok('大风走宽频风、雨路收掉', pw && pw.preset === 'wind' && pw.branches.rain < 0.02 && pw.branches.wind > 0.07,
      JSON.stringify(pw.branches));
    const windSample = await ev(`XZ.sound.ambient.sample()`);
    ok('大风可视化切换成风路', windSample && windSample.bands.wind > windSample.bands.rain,
      JSON.stringify(windSample && windSample.bands));
    ok('大风改变真实滤波频段', pw && pw.filters.windHz > 1200 && pw.filters.windHz > ps.filters.windHz,
      JSON.stringify(pw.filters));
    await shot('_wx_visualizer_wind.png');
    ok('大风的 gust 最大', pw && pw.branches.gust > 60, 'gust=' + (pw && pw.branches.gust));
    let pa = await pick('afterrain');
    ok('雨后水汽高频最高', pa && pa.preset === 'afterrain' && pa.branches.shimmer > 0.006,
      JSON.stringify(pa.branches));
    let pc = await pick('clear');
    ok('晴天几乎静着', pc && pc.preset === 'clear' && pc.branches.rain < 0.01 && pc.branches.wind < 0.03,
      JSON.stringify(pc.branches));
    ok('晴天状态行说几乎静', (await ev(`document.querySelector('#wxNoiseSt').textContent`)).indexOf('几乎静') >= 0);
    await ev(`document.querySelector('#wxGrid button[data-wx="snow"]').click()`);
    await sleep(700);

    /* 7. 总闸静音让路，但开关与音量不动。 */
    await ev(`XZ.sound.setMuted(true)`);
    await sleep(1600);
    p = await P();
    ok('静音时背景音让路', p && p.muted === true && p.active === false && p.master < 0.02, JSON.stringify(p));
    ok('静音不改自动播放开关', p && p.on === true && p.vol === 20);
    ok('静音状态行提示让路', (await ev(`document.querySelector('#wxNoiseSt').textContent`)).indexOf('静音中') >= 0);
    await ev(`XZ.sound.setMuted(false)`);
    await sleep(1100);
    p = await P();
    ok('解除静音后恢复', p && p.active === true && p.master > 0.05, JSON.stringify(p));

    /* 8. 面板里拖音量：当场生效并落盘。 */
    await ev(`(function () {
      var el = document.querySelector('#wxNoiseVol');
      el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(700);
    p = await P();
    ok('音量当场生效', p && p.vol === 20 && p.master > 0 && p.master < 0.4, JSON.stringify(p));
    ok('音量输出跟着变', await ev(`document.querySelector('#wxNoiseVolVal').textContent === '20%'`));
    const saved2 = await ev(`JSON.parse(localStorage.getItem('xuzika-v1') || '{}').settings.wxNoise || {}`);
    ok('音量进存档', saved2 && saved2.vol === 20 && saved2.on === true, JSON.stringify(saved2));

    /* 8b. 100% 不是上限；手输 200% 后主增益与真实输出继续增大。 */
    await ev(`(function () {
      var el = document.querySelector('#wxNoiseVolNum');
      el.value = '100'; el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(850);
    const p100 = await P(), s100 = await ev(`XZ.sound.ambient.sample()`);
    await ev(`(function () {
      var el = document.querySelector('#wxNoiseVolNum');
      el.value = '200'; el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(850);
    const p200 = await P(), s200 = await ev(`XZ.sound.ambient.sample()`);
    ok('100% 使用正常响亮增益', p100 && p100.master > 1.4 && p100.master < 1.6, 'master=' + (p100 && p100.master));
    ok('手输 200% 后输出继续增大', p200 && p200.vol === 200 && p200.master > p100.master * 1.8 &&
      s200.rms > s100.rms * 1.35, JSON.stringify({ m100: p100.master, m200: p200.master, rms100: s100.rms, rms200: s200.rms }));
    ok('200% 滑块与数字框同步', await ev(`document.querySelector('#wxNoiseVol').value === '200' &&
      document.querySelector('#wxNoiseVolNum').value === '200' && document.querySelector('#wxNoiseVolVal').textContent === '200%'`));
    await ev(`(function () {
      var el = document.querySelector('#wxNoiseVolNum');
      el.value = '999'; el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    ok('超范围输入夹到 200', (await P()).vol === 200);
    await ev(`XZ.sound.ambient.setVol(20)`);
    await sleep(700);

    /* 9. 刷新后天气、开关、音量都还在。 */
    await nav();
    p = await P();
    ok('刷新后天气还在', p && p.weather === 'snow');
    ok('刷新后开关与音量还在', p && p.on === true && p.vol === 20, JSON.stringify(p));

    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL');
  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
