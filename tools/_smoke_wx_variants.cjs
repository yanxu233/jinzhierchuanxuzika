/* _smoke_wx_variants.cjs — 一档多声／踩雪短音／聊天页天气小牌（2026-11-28）
   自起 8853；只读 XZ.sound.ambient.probe() 与 DOM，不自建 AudioContext。
   跑法：node tools/_smoke_wx_variants.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_SRV = 8853;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxvariants-' + Date.now());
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
          await ev(`try { XZ.splash.hide(); } catch (e) {}
            var h = document.querySelector('.hello-x'); if (h) h.click();
            document.querySelectorAll('.toast-stack').forEach(function (t) { t.remove(); });`);
          /* 开屏有 3200ms 最短驻留；等它真退场，否则 boot 会盖住小牌的命中测试。 */
          await sleep(3500); return;
        }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    const P = () => ev('XZ.sound.ambient.probe()');
    const openPanel = async () => {
      await ev(`XZ.openDrawer(); document.querySelector('.dw-tool[data-k="weather"]').click()`);
      for (let i = 0; i < 40; i++) {
        if (await ev(`!!document.querySelector('#wxGrid')`)) { await sleep(120); return; }
        await sleep(100);
      }
      throw new Error('天气面板没开起来');
    };

    await nav();
    await ev(`try { XZ.splash.hide(); } catch (e) {}`);
    /* 首次手势解锁共用上下文，才测得出真分支与踩雪音。 */
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await sleep(250);

    /* 1. 每档都有 2~3 种音色；停档没有。 */
    const tiers = ['rain', 'sleet', 'snow', 'flake', 'fog', 'glow', 'storm', 'wind', 'afterrain', 'clear'];
    ok('停档无变体', await ev(`XZ.sound.ambient.variant('none') === ''`));
    for (const t of tiers) {
      await ev(`XZ.weather.setWeather(${JSON.stringify(t)})`);
      await sleep(80);
      const n = await ev(`XZ.sound.ambient.probe().variants.length`);
      ok('档 ' + t + ' 至少两种音色', n >= 2, String(n));
    }
    /* 1b. 九档每种变体都守住老量具的档位判据，且同档几种真有差别。
       读 probe().target（底 preset + 变体偏移），不必等 0.35s 渐变走完。 */
    for (const t of tiers) {
      await ev(`XZ.weather.setWeather(${JSON.stringify(t)})`);
      await sleep(60);
      const list = await ev(`XZ.sound.ambient.variantsFor(${JSON.stringify(t)})`);
      const sigs = [];
      for (const v of list) {
        await ev(`XZ.sound.ambient.setVariant(${JSON.stringify(v.k)}, ${JSON.stringify(t)})`);
        const z = (await P()).target;
        sigs.push(JSON.stringify(z));
        if (t === 'storm') ok('雷雨·' + v.k + ' 守住低响判据',
          z.rumble > .008 && z.rain > .16 && z.rain > z.rumble, JSON.stringify({ r: z.rain, u: z.rumble }));
        if (t === 'wind') ok('大风·' + v.k + ' 守住频段与 gust',
          z.windHz > 1200 && z.gust > 60 && z.rain < .02 && z.wind > .07,
          JSON.stringify({ hz: z.windHz, g: z.gust }));
        if (t === 'afterrain') ok('雨后·' + v.k + ' 守住水汽判据', z.shimmer > .006, String(z.shimmer));
        if (t === 'clear') ok('晴天·' + v.k + ' 守住几乎静', z.rain < .01 && z.wind < .03,
          JSON.stringify({ r: z.rain, w: z.wind }));
        if (t === 'snow') ok('雪·' + v.k + ' 守住走风路', z.wind > .05 && z.wind > z.rain,
          JSON.stringify({ w: z.wind, r: z.rain }));
      }
      ok('档 ' + t + ' 三种音色真不同', new Set(sigs).size === list.length,
        String(new Set(sigs).size) + '/' + list.length);
    }
    await ev(`XZ.weather.setWeather('snow')`);
    await sleep(200);
    let p = await P();
    ok('雪档变体有名字', p && p.weather === 'snow' && !!p.variantName, p && p.variantName);
    ok('变体 key 落在音色表里', p && p.variants.some(function (v) { return v.k === p.variant; }), p && p.variant);

    /* 1a. 双源＋雨路极慢漂移（v131）：两段不同长度的循环噪声叠着消循环感。 */
    await ev(`XZ.weather.setWeather('rain')`);
    await sleep(600);
    p = await P();
    ok('底噪两段源叠着放', p && p.srcCount === 2, String(p && p.srcCount));
    ok('雨路有极慢漂移', p && p.drift > 30, String(p && Math.round(p.drift)));

    /* 2. 同一档切走再切回，不连着选同一种。 */
    const k1 = (await P()).variant;
    await ev(`XZ.weather.setWeather('clear')`);
    await sleep(150);
    await ev(`XZ.weather.setWeather('snow')`);
    await sleep(200);
    const k2 = (await P()).variant;
    ok('同一档再切会换一种', !!k1 && !!k2 && k1 !== k2, k1 + ' → ' + k2);

    /* 3. 变体真的改了分支增益，不是只换文案。 */
    const b1 = (await P()).branches;
    await openPanel();
    ok('三种音色铺成一排胶囊', await ev(`document.querySelectorAll('#wxVarPicks .wx-var-pick').length === 3`));
    ok('当前那种亮起', await ev(`document.querySelectorAll('#wxVarPicks .wx-var-pick.on').length === 1`));
    /* 点一枚跟当前不同的，验证是直接选而不是轮换到下一枚。 */
    await ev(`(function(){
      var cur = document.querySelector('#wxVarPicks .wx-var-pick.on');
      var picks = [].slice.call(document.querySelectorAll('#wxVarPicks .wx-var-pick'));
      var other = picks.filter(function (b) { return b !== cur; })[0];
      other.click();
    })()`);
    await sleep(600);
    const b2 = (await P()).branches;
    const diff = Object.keys(b1).filter(function (k) { return Math.abs(b1[k] - b2[k]) > .008; });
    ok('点胶囊改了实际支路', diff.length > 0, diff.join(','));
    ok('面板显示新变体名', await ev(`!!document.querySelector('#wxVariantName').textContent.trim()`));
    ok('状态行保留音色名', await ev(`document.querySelector('#wxNoiseSt').textContent.indexOf('此刻在播') >= 0`));
    ok('胶囊不是第二处开关入口', await ev(`!!document.querySelector('#wxNoiseOn') && !!document.querySelector('#wxNoiseVol')`));

    /* 3b. 场景环境音（v132）：出厂跟天气；选场景＝顶替天气底噪，与天气互斥，各自记音量。 */
    ok('出厂跟着天气走', (await P()).scene === '' && (await P()).soundKey === 'snow');
    await ev(`document.querySelector('#wxScenePicks .wx-scene-pick[data-s="sea"]').click()`);
    await sleep(500);
    p = await P();
    ok('点场景胶囊换成海边', p && p.scene === 'sea' && p.soundKey === 'sea' && p.target.wind > .05,
      JSON.stringify({ s: p && p.scene, k: p && p.soundKey, w: p && p.target.wind }));
    ok('场景只有一枚亮起', await ev(`document.querySelectorAll('#wxScenePicks .wx-scene-pick.on').length === 1`));
    /* v134：场景也一档多声，变体胶囊照样铺开，点一枚直接改这一档的真实支路。 */
    ok('场景也有三种音色', p && p.variants.length === 3, String(p && p.variants.length));
    ok('场景变体胶囊可见', await ev(`document.querySelector('#wxVarPicks').hidden === false &&
      document.querySelectorAll('#wxVarPicks .wx-var-pick').length === 3`));
    const seaBefore = JSON.stringify(p.target);
    await ev(`(function(){
      var cur = document.querySelector('#wxVarPicks .wx-var-pick.on');
      var picks = [].slice.call(document.querySelectorAll('#wxVarPicks .wx-var-pick'));
      picks.filter(function (b) { return b !== cur; })[0].click();
    })()`);
    await sleep(400);
    p = await P();
    ok('点场景变体改了真实支路', JSON.stringify(p.target) !== seaBefore && p.scene === 'sea', p.variant);
    ok('场景变体进 byVariant', (await ev(`XZ.sound.ambient.probe().byVariant.sea`)) === p.variant);
    ok('场景名写进来源行', await ev(`document.querySelector('#wxSrcLabel').textContent === '海边' && document.querySelector('#wxSceneName').textContent === '海边'`));
    ok('小牌念场景名不是天气名', await ev(`document.querySelector('#cwcName').textContent.indexOf('海边') >= 0`),
      await ev(`document.querySelector('#cwcName').textContent`));
    /* 停档天气下场景照样出声（天气 none 不该把场景掐掉、也不该把小牌藏掉）。 */
    await ev(`XZ.weather.setWeather('none')`);
    await sleep(300);
    ok('停档天气时场景仍在播', (await P()).active === true);
    ok('停档天气时场景小牌还在', await ev(`document.querySelector('#cxWxChip').hidden === false`));
    /* 面板滑杆走的是 setVol(v) 不带第二参——必须落在实际出声的场景键上。 */
    await ev(`XZ.sound.ambient.setVol(55)`);
    await sleep(150);
    p = await P();
    ok('场景自己记音量（滑杆口径）', p && p.vol === 55 && p.byWeather.sea === 55,
      JSON.stringify({ v: p && p.vol, sea: p && p.byWeather.sea }));
    ok('场景音量没写进天气档', await ev(`!(XZ.sound.ambient.probe().byWeather.snow === 55)`));
    await ev(`XZ.weather.setWeather('rain')`);
    await sleep(150);
    await ev(`XZ.weather.setWeather('none')`);
    await sleep(150);
    ok('切走天气再回来场景音量还在', (await P()).scene === 'sea' && (await P()).vol === 55);
    /* 场景时长按小牌＝换下一个地方（不是换听不见的天气变体）。 */
    await ev(`document.querySelector('#cxWxChip').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await sleep(680);
    ok('长按小牌换成下一个场景', (await P()).scene === 'stream', String((await P()).scene));
    await ev(`(function(){
      var el = document.querySelector('#cxWxChip');
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); el.click();
    })()`);
    ok('长按跟手的 click 仍吞掉', await ev(`!document.querySelector('#cxWxChip').classList.contains('is-step')`));
    await ev(`XZ.sound.ambient.setScene('sea')`);
    await sleep(200);
    /* 细节折叠：节点不删，只收起来。 */
    await openPanel();
    ok('细节默认收起', await ev(`!document.querySelector('.wx-noise').classList.contains('is-detail')`));
    await ev(`document.querySelector('#wxDetailBtn').click()`);
    ok('点一下摊开细节', await ev(`document.querySelector('.wx-noise').classList.contains('is-detail') && document.querySelector('#wxDetailBtn').getAttribute('aria-expanded') === 'true'`));
    ok('睡眠与频谱还在 DOM 里', await ev(`!!document.querySelector('#wxSleepPicks') && !!document.querySelector('#wxWave')`));
    await ev(`document.querySelector('#wxScenePicks .wx-scene-pick[data-s=""]').click()`);
    await sleep(300);
    ok('回到跟着天气走', (await P()).scene === '' && (await P()).soundKey === 'none');
    await ev(`XZ.weather.setWeather('snow')`);
    await sleep(200);

    /* 3c. 叠着放（v135）：默认互斥；开了按平衡在天气与场景音色之间插值。 */
    ok('叠着放默认关', (await P()).mix === false && (await P()).mixBal === 50);
    await ev(`XZ.weather.setWeather('rain')`);
    await sleep(150);
    await ev(`XZ.sound.ambient.setScene('sea'); XZ.sound.ambient.setMix(true); XZ.sound.ambient.setMixBal(0)`);
    await sleep(150);
    const rainTarget = (await P()).target;
    await ev(`XZ.sound.ambient.setMixBal(100)`);
    await sleep(150);
    const seaTarget = (await P()).target;
    ok('平衡 0 全天气、100 全场景', rainTarget.rainHz !== seaTarget.rainHz && rainTarget.windHz !== seaTarget.windHz,
      JSON.stringify({ r: rainTarget.rainHz, s: seaTarget.rainHz }));
    await ev(`XZ.sound.ambient.setMixBal(50)`);
    await sleep(150);
    const midTarget = (await P()).target;
    ok('平衡 50 落在两者之间', midTarget.rainHz > Math.min(rainTarget.rainHz, seaTarget.rainHz) &&
      midTarget.rainHz < Math.max(rainTarget.rainHz, seaTarget.rainHz),
      JSON.stringify({ r: rainTarget.rainHz, m: midTarget.rainHz, s: seaTarget.rainHz }));
    await openPanel();
    ok('滑杆行在细节里且可见', await ev(`document.querySelector('#wxMixBalRow').hidden === false &&
      document.querySelector('#wxMixBal').value === '50'`));
    await ev(`(function(){
      var el = document.querySelector('#wxMixBal'); el.value = '80';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(150);
    ok('拖滑杆改平衡', (await P()).mixBal === 80, String((await P()).mixBal));
    /* 3d. 点一下的短音按场景分形＋「随便来一套」（v136）。 */
    await ev(`XZ.sound.ambient.setScene('sea'); XZ.sound.ambient.step()`);
    await sleep(120);
    ok('海边点一下是浪那一记', (await P()).stepShape === 'sea', String((await P()).stepShape));
    await ev(`XZ.sound.ambient.setScene('cafe'); XZ.sound.ambient.step()`);
    await sleep(120);
    ok('咖啡馆点一下是杯响那一记', (await P()).stepShape === 'cafe', String((await P()).stepShape));
    const surpriseN0 = (await P()).surpriseN, baseVol0 = (await P()).baseVol;
    await openPanel();
    await ev(`document.querySelector('#wxSurprise').click()`);
    await sleep(350);
    p = await P();
    ok('随便来一套计数加了', p.surpriseN === surpriseN0 + 1, String(p.surpriseN));
    ok('随便来一套挑得出合法场景', ['', 'sea', 'stream', 'night', 'cafe', 'fire'].indexOf(p.scene) >= 0, p.scene);
    ok('随便来一套不碰开关与音量', p.on === true && p.baseVol === baseVol0,
      JSON.stringify({ on: p.on, v: p.baseVol, v0: baseVol0 }));
    /* 复原，别污染后面的变体落盘断言。 */
    await ev(`XZ.sound.ambient.setMix(false); XZ.sound.ambient.setScene(''); XZ.weather.setWeather('snow')`);
    await sleep(250);

    /* 4. 落盘 + 刷新后还在。 */
    const savedVariant = (await P()).variant;
    const stored = await ev(`JSON.parse(localStorage.getItem('xuzika-v1') || '{}').settings || {}`);
    ok('变体进 settings.wxNoise.byVariant', stored && stored.wxNoise && stored.wxNoise.byVariant &&
      stored.wxNoise.byVariant.snow === savedVariant, JSON.stringify(stored && stored.wxNoise && stored.wxNoise.byVariant));
    await ev(`XZ.flush && XZ.flush()`);
    await nav();
    await sleep(300);
    ok('刷新后仍是那一档那种声', (await P()).variant === savedVariant, savedVariant);

    /* 5. 聊天页小牌：只在有天气时在，读真实在播态。 */
    await ev(`XZ.weather.setWeather('snow')`);
    await sleep(300);
    ok('聊天页有小牌', await ev(`!!document.querySelector('#cxWxChip')`));
    ok('下雪时小牌在场', await ev(`!document.querySelector('#cxWxChip').hidden`));
    ok('小牌念天气档位名', await ev(`document.querySelector('#cwcName').textContent.indexOf('雪') >= 0`),
      await ev(`document.querySelector('#cwcName').textContent`));
    ok('小牌命中自己（pointer-events）', await ev(`(function(){
      var el = document.querySelector('#cxWxChip'), r = el.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
      window.__wxHit = (hit ? hit.className + '|' + hit.tagName : 'null') + ' @' + Math.round(r.top) + ',' + Math.round(r.left);
      return hit === el || el.contains(hit);
    })()`), await ev('window.__wxHit'));
    /* v156 用户选 D：天气与名字上下写进同一枚 .cx-namecard，天气在名字正下方。
       断言改成「同胶囊 / 天气在名字下 / 不重叠」——老那条「小牌浮在昵称外、top>=name.bottom」
       是 B 方案（去重复底、天气独立在 107）的口径，D 下天气是胶囊内第二行，仍须不压名字。 */
    ok('天气在名字下方同一枚胶囊里、不重叠', await ev(`(function(){
      var a = document.querySelector('#cxWxChip').getBoundingClientRect();
      var b = document.querySelector('#cxName').getBoundingClientRect();
      var card = document.querySelector('.cx-namecard');
      window.__wxGeo = 'name ' + Math.round(b.top) + '-' + Math.round(b.bottom) +
        ' / chip ' + Math.round(a.top) + '-' + Math.round(a.bottom) + ' / card ' + !!card;
      return !!card && card.contains(document.querySelector('#cxWxChip')) &&
        card.contains(document.querySelector('#cxName')) && a.top >= b.bottom - 1;
    })()`), await ev('window.__wxGeo'));
    ok('在播时小牌亮起', await ev(`document.querySelector('#cxWxChip').classList.contains('is-live')`));

    /* v157（2026-11-28 用户报「薄雾 … 字显示不全」）：量到的真因不是文字被裁，
       是三根电平条静止态 scaleY(.18) 缩成等高 2×1.6px 小点，跟省略号「…」同形。
       钉住修复：静止三根要有高低差、最小高度明显 > 2px，不再像省略号。 */
    ok('电平条是高低不齐的波形、不是省略号三点', await ev(`(function(){
      var bars=[].slice.call(document.querySelectorAll('#cwcWave i'));
      var hs=bars.map(function(b){return b.getBoundingClientRect().height;});
      window.__wxBars = hs.map(function(h){return h.toFixed(1);}).join('/');
      return hs.length===3 && Math.max.apply(null,hs) >= 4.5 && Math.max.apply(null,hs)-Math.min.apply(null,hs) >= 1.5;
    })()`), await ev('window.__wxBars'));

    /* v156 用户核心需求：切天气档，胶囊里那行字当场跟着换成对应档位名。 */
    await ev(`XZ.weather.setWeather('rain')`);
    await sleep(300);
    ok('切到下雨：小牌念「下雨」', await ev(`document.querySelector('#cwcName').textContent.indexOf('下雨') >= 0`),
      await ev(`document.querySelector('#cwcName').textContent`));
    await ev(`XZ.weather.setWeather('fog')`);
    await sleep(300);
    ok('切到薄雾：小牌念「薄雾」', await ev(`document.querySelector('#cwcName').textContent.indexOf('薄雾') >= 0`),
      await ev(`document.querySelector('#cwcName').textContent`));
    await ev(`XZ.weather.setWeather('snow')`);
    await sleep(300);

    /* 5b. 小牌长按 500ms＝同档换一声；跟手那一下 click 被吞掉（不踩雪）。 */
    const vBefore = (await P()).variant;
    await ev(`document.querySelector('#cxWxChip').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await sleep(680);
    const vAfter = (await P()).variant;
    ok('按住小牌 500ms 换了一种', !!vBefore && !!vAfter && vBefore !== vAfter, vBefore + ' → ' + vAfter);
    await ev(`(function(){
      var el = document.querySelector('#cxWxChip');
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      el.click();
    })()`);
    ok('长按跟手的 click 不踩雪', await ev(`!document.querySelector('#cxWxChip').classList.contains('is-step')`));

    /* 5c. 小牌报睡眠倒计时：定了时挂「还有 N 分」，取消后收起。 */
    await ev(`XZ.sound.ambient.setSleep(15)`);
    await sleep(200);
    ok('小牌挂上剩余分钟', await ev(`document.querySelector('#cwcName').textContent.indexOf('还有') >= 0 && document.querySelector('#cwcName').textContent.indexOf('分') >= 0`),
      await ev(`document.querySelector('#cwcName').textContent`));
    await ev(`XZ.sound.ambient.setSleep(0)`);
    await sleep(200);
    ok('取消后倒计时收起', await ev(`document.querySelector('#cwcName').textContent.indexOf('还有') < 0`));

    /* 6. 点一下听一声踩雪：不自建 context、不拆节点，且有雪雾反馈。 */
    /* 刷新后还没手势：真手指点小牌会先走全局解锁，这里补一记等价 pointerdown。 */
    await ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    await sleep(250);
    const beforeCtx = (await P()).ctx;
    ok('点小牌有踩雪反馈', await ev(`(function(){
      var el = document.querySelector('#cxWxChip'); el.click();
      return el.classList.contains('is-step');
    })()`));
    await sleep(450);
    p = await P();
    ok('没建第二个 AudioContext', p && p.ctx !== 'none' && p.ctx === beforeCtx && p.built === true,
      beforeCtx + ' → ' + (p && p.ctx));
    ok('雪雾反馈自己收走', await ev(`!document.querySelector('#cxWxChip').classList.contains('is-step')`));

    /* 7. 静音／停档时小牌收起，短音不出。 */
    await ev(`XZ.sound.setMuted(true)`);
    await sleep(200);
    ok('静音时小牌压平', await ev(`!document.querySelector('#cxWxChip').classList.contains('is-live')`));
    await ev(`XZ.sound.setMuted(false)`);
    await sleep(200);
    await ev(`XZ.weather.setWeather('none')`);
    await sleep(200);
    ok('停档小牌收起', await ev(`document.querySelector('#cxWxChip').hidden === true`));

    /* 7b. 睡眠定时：点胶囊选分钟、落盘、剩余分钟可见；到点自动关掉。 */
    await ev(`XZ.weather.setWeather('rain')`);
    await sleep(150);
    await openPanel();
    ok('睡眠定时默认不定时', await ev(`XZ.sound.ambient.probe().sleepMin === 0`));
    await ev(`document.querySelector('#wxSleepPicks .wx-sleep-pick[data-m="15"]').click()`);
    await sleep(150);
    p = await P();
    ok('点胶囊设上 15 分钟', p && p.sleepMin === 15 && p.sleepUntil > Date.now(),
      JSON.stringify({ m: p && p.sleepMin, u: p && p.sleepUntil }));
    ok('选中那枚亮起', await ev(`document.querySelector('#wxSleepPicks .wx-sleep-pick[data-m="15"]').classList.contains('on')`));
    ok('小字报剩余分钟', await ev(`document.querySelector('#wxSleepHint').textContent.indexOf('还有') >= 0`));
    const storedSleep = await ev(`JSON.parse(localStorage.getItem('xuzika-v1') || '{}').settings || {}`);
    ok('定时进 settings.wxNoise', storedSleep && storedSleep.wxNoise && storedSleep.wxNoise.sleepMin === 15);
    await ev(`XZ.flush && XZ.flush()`);
    await nav();
    await sleep(300);
    ok('刷新后定时还在', (await P()).sleepMin === 15);
    /* 7c. 数字框任意填：7 分钟也认，胶囊全部熄灭（面板重新打开一张来填）。 */
    await openPanel();
    await ev(`(function(){
      var el = document.querySelector('#wxSleepNum');
      el.value = '7';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await sleep(150);
    p = await P();
    ok('数字框填 7 分钟生效', p && p.sleepMin === 7, String(p && p.sleepMin));
    ok('没有胶囊再亮起', await ev(`document.querySelectorAll('#wxSleepPicks .wx-sleep-pick.on').length === 0`));
    /* 把到点时刻挪到过去再冷启动，走真实 wxSleepCheck。 */
    await ev(`(function(){
      var s = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      s.settings.wxNoise.sleepUntil = Date.now() - 1;
      localStorage.setItem('xuzika-v1', JSON.stringify(s));
    })()`);
    await nav();
    await sleep(300);
    p = await P();
    ok('到点自动关掉背景音', p && p.on === false && p.sleepMin === 0 && p.sleepUntil === 0,
      JSON.stringify({ on: p && p.on, m: p && p.sleepMin }));
    await openPanel();
    ok('到点后小字复位', await ev(`document.querySelector('#wxSleepHint').textContent.indexOf('到点自己') >= 0`));

    /* 8. 老档缺 byVariant 不炸，仍用原本那一档。 */
    await ev(`(function(){
      var s = JSON.parse(localStorage.getItem('xuzika-v1') || '{}');
      delete s.settings.wxNoise.byVariant;
      localStorage.setItem('xuzika-v1', JSON.stringify(s));
    })()`);
    await nav();
    await sleep(300);
    ok('老档缺变体键不掉帧', await ev(`typeof XZ.sound.ambient.probe().variant === 'string' && !!document.querySelector('.cx-nav')`));
    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    fail++; console.log('  FAIL  运行异常: ' + (e && e.stack || e));
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exitCode = fail ? 1 : 0;
})();
