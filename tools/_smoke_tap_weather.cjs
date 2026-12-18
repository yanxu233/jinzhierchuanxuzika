/* 触点音「随天气」（2026-11-28 尾）
   用户口径：「关于现在的触碰音效，需要做天气主题的触碰音效」。
   判据（全带反向对照）：
     ① 出厂不改老档：tap 仍是 boing；新档只是多一枚可选音色；
     ② 选中 wx 后按当前天气/场景真出声，且各档滤波器形状分开（雨 1850 / 雪 1250 /
        壁炉 180 / 晴 1650 / 咖啡馆一枚 880Hz 杯响），不借天气底噪的音量；
        2026-12-01 用户报「太大声、只有一个声音、有声音很刺耳」后：中心频率整体下移
        （原来 2600/1700/3200），带通前面多一道低通，乘数从 8 收到 3.4；
        2026-12-11 用户报「天气默认音量太大，踩雪和点击按钮的声音反而小了」：
        底噪出厂 30→20、乘数回到 4.2——判据仍按「最后一枚滤波器认档」；
     ③ 静音、tap 关、音量 0 都不响；2026-11-28 起
        `sounds.tap.wxOn:false` → 按钮回落「弹一下」照常有声、探针 wxTap.ok=false；
        2026-12-11 拆账后（用户：「关一个就全部关了」）：
        底噪 wxNoise.on／按钮 wxOn／天气互动音 wxTouch **三本账互不连坐**——
        关底噪，按钮与踩雪照响；关按钮（或音量 0），踩雪照响；关 wxTouch，
        只有踩雪/小牌/擦玻璃/TA 那一脚哑，按钮与揉一揉/敲门/汤宿照旧；
        静音总闸仍管全部（反向对照都在）；
     ④ 发送/开关/整行的语义分档在 wx 下也被主题盖过，改回 boing 立刻恢复旧滑音；
     ⑤ 设置面板有档位与「现在跟着：…」＋「按钮响天气音」开关，真点按钮才响，
        data-tap-silent 不响；⑥ 落盘刷新后仍选中；控制台无异常。
   用法：node tools/_smoke_tap_weather.cjs */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8861, BASE = 'http://127.0.0.1:' + PORT + '/index.html?_ms=tapwx' + Date.now();
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-tapwx-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function chk(name, ok, got) {
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '   → ' + JSON.stringify(got)); }
}

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-proxy-server',
    '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  const consoleErrors = [];
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && (t.url === 'about:blank' || t.url.indexOf('http://127.0.0.1:' + PORT) === 0));
    if (!page) throw new Error('没找到自己的那枚页签');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        const d = m.params && m.params.exceptionDetails || {};
        consoleErrors.push((d.text || 'exception') + (d.url ? '@' + d.url + ':' + d.lineNumber : '') + ' :: ' +
          ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.error) throw new Error(r.error.message);
      if (r.result && r.result.exceptionDetails) throw new Error((r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description) || r.result.exceptionDetails.text || 'eval error');
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Page.navigate', { url: BASE });
    for (let i = 0; i < 50; i++) {
      if (await ev('!!(window.XZ && XZ.sound && XZ.sound.play && XZ.sound.tapWeatherKey && XZ.season)')) break;
      await sleep(200);
    }

    /* ---------- ① 钩子与出厂 ---------- */
    chk('随天气档已接进音色表', await ev('XZ.sound.tones("tap").some(function(t){return t.k==="wx"&&t.n==="随天气"})') === true);
    chk('探针带随天气字段', await ev('(function(){var p=XZ.sound.probe();return typeof p.wxTapKey==="string"&&p.wxTap&&typeof p.wxTap.ok==="boolean"&&typeof p.wxTapFlair==="string"})()') === true);
    chk('音色表 API 列得出每档花样', await ev('XZ.sound.tapFlairs("snow").length===3&&XZ.sound.tapFlairs("snow")[0]==="静静落雪"&&XZ.sound.tapFlairs("cafe")[1]==="杯沿"') === true);
    chk('出厂不迁移老档，仍是弹一下', await ev('XZ.sound.cfg("tap").preset') === 'boing', await ev('JSON.stringify(XZ.sound.cfg("tap"))'));

    /* 一次真手势解锁音频上下文（浏览器自动播放策略） */
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 215, y: 700, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 215, y: 700, button: 'left', clickCount: 1 });
    for (let i = 0; i < 25; i++) { if (await ev('XZ.sound.probe().ctx') === 'running') break; await sleep(120); }
    chk('音频上下文已解锁', await ev('XZ.sound.probe().ctx') === 'running', await ev('XZ.sound.probe().ctx'));

    /* 钩住现场合成的节点：形状（滤波器/杯响）与是否真接到 destination 一目了然 */
    await ev(`(function(){
      var C=window.AudioContext||window.webkitAudioContext;
      window.__spy={filters:[],oscs:[]};
      var of=C.prototype.createBiquadFilter;
      C.prototype.createBiquadFilter=function(){var n=of.call(this);window.__spy.filters.push(n);return n;};
      var oo=C.prototype.createOscillator;
      C.prototype.createOscillator=function(){var n=oo.call(this);window.__spy.oscs.push(n);return n;};
      var oc=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(d){
        try{if(this instanceof BiquadFilterNode&&d&&d.connect)this.__out=d;}catch(e){}
        try{if(this instanceof GainNode&&d===this.context.destination)this.__toDest=true;}catch(e){}
        /* 2026-12-01：触点音改走 tapDest 那条总线（gain → WaveShaper 软限幅 → destination），
           不再直接连 destination ——「进线」要顺着总线认：先记住谁是那条总线（接 WaveShaper 的增益），
           再认「接进那条总线」的增益。 */
        try{if(this instanceof GainNode&&d instanceof WaveShaperNode)this.__isTapBus=true;}catch(e){}
        try{if(this instanceof GainNode&&d&&d.__isTapBus)this.__toBus=true;}catch(e){}
        return oc.apply(this,arguments);
      };
      var lr=AudioParam.prototype.linearRampToValueAtTime;
      AudioParam.prototype.linearRampToValueAtTime=function(v,t){
        try{this.__peak=Math.max(this.__peak||0,v);}catch(e){}
        return lr.call(this,v,t);
      };
      /* 频率多是setValueAtTime排在将来：直接读 .value 此刻还是默认 440，必须记排程值。 */
      var sv=AudioParam.prototype.setValueAtTime;
      AudioParam.prototype.setValueAtTime=function(v,t){
        try{(this.__vals=this.__vals||[]).push(v);}catch(e){}
        return sv.call(this,v,t);
      };
      window.__snap=function(){
        var f=window.__spy.filters[window.__spy.filters.length-1];
        return {
          n:window.__spy.filters.length,
          type:f?f.type:'', hz:f&&f.frequency?f.frequency.value:0, q:f&&f.Q?f.Q.value:0,
          /* dest＝真接上了出声链路：直接进 destination（天气底噪那一路），
             或进了触点音总线（WaveShaper 软限幅，2026-12-01 起的按钮音那一路）。 */
          dest:!!(f&&f.__out&&(f.__out.__toDest||f.__out.__toBus)),
          peak:f&&f.__out&&f.__out.gain?(f.__out.gain.__peak||0):0,
          oscs:window.__spy.oscs.map(function(o){return {v:o.frequency.value,vals:o.frequency.__vals||[]};})
        };
      };
      return true;
    })()`);

    await ev('XZ.sound.setCfg("tap",{preset:"wx",on:true,vol:70});XZ.sound.ambient.setScene("");XZ.season.setWeather("none");true');
    const shot = async () => {
      await ev('window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
      const ok = await ev('XZ.sound.play("tap")');
      const snap = JSON.parse(await ev('JSON.stringify({p:XZ.sound.probe(),s:window.__snap()})'));
      return { ok, ...snap };
    };

    /* ---------- ② 各档音色真分家 ---------- */
    const shapes = {};
    for (const t of ['rain', 'snow', 'fire', 'clear']) {
      if (t === 'fire') await ev('XZ.sound.ambient.setScene("fire");true');
      else await ev('XZ.sound.ambient.setScene("");XZ.season.setWeather(' + JSON.stringify(t) + ');true');
      shapes[t] = await shot();
      await sleep(90);
    }
    chk('雨天触点音按有效地档真响', shapes.rain.ok === true && shapes.rain.p.wxTap.ok === true && shapes.rain.s.dest === true, shapes.rain);
    chk('雨天走 1850Hz 带通', shapes.rain.s.type === 'bandpass' && Math.abs(shapes.rain.s.hz - 1850) < 1, shapes.rain.s);
    chk('下雪走 1250Hz 颗粒音', shapes.snow.s.type === 'bandpass' && Math.abs(shapes.snow.s.hz - 1250) < 1 && shapes.snow.s.q > 1, shapes.snow.s);
    chk('场景顶替天气：壁炉走 180Hz 低通', shapes.fire.p.wxTapKey === 'fire' && shapes.fire.s.type === 'lowpass' && Math.abs(shapes.fire.s.hz - 180) < 1, shapes.fire);
    chk('停了天气也不哑：落晴天轻响', shapes.clear.p.wxTapKey === 'clear' && shapes.clear.ok === true && Math.abs(shapes.clear.s.hz - 1650) < 1, shapes.clear);
    chk('四档频段真的拉开（反向对照）', Math.abs(shapes.rain.s.hz - shapes.snow.s.hz) > 500 && Math.abs(shapes.snow.s.hz - shapes.fire.s.hz) > 1000 && Math.abs(shapes.fire.s.hz - shapes.clear.s.hz) > 1000,
      Object.keys(shapes).map(k => [k, shapes[k].s.hz]));
    chk('包络有真实峰值且不过载', shapes.rain.s.peak > .05 && shapes.rain.s.peak < .49, shapes.rain.s);

    await ev('XZ.sound.ambient.setScene("cafe");true');
    const cafe = await shot();
    chk('咖啡馆补一记杯响', cafe.p.wxTapKey === 'cafe' && cafe.s.oscs.some(function (o) {
      return [880, 660, 990].some(function (f) { return o.v === f || o.vals.indexOf(f) >= 0; });
    }), cafe);

    /* ②b 自动趣味性：同一档连点三轮换三种花样、不连重、第四下回到第一记 */
    await ev('XZ.sound.ambient.setScene("");XZ.season.setWeather("rain");true');
    const flairs = [];
    for (let i = 0; i < 4; i++) { const s = await shot(); flairs.push(s.p.wxTap.flair); await sleep(80); }
    chk('连点自动轮换三记且不连重', flairs[3] === flairs[0] &&
      flairs.slice(0, 3).every(function (n) { return ['细雨', '近雨', '远雨'].indexOf(n) >= 0; }) &&
      new Set(flairs.slice(0, 3)).size === 3, flairs);
    const rainHz = await ev('XZ.sound.probe().wxTapKey');
    chk('花样轮换不改天气档', rainHz === 'rain', rainHz);
    await ev('XZ.sound.setCfg("tap",{preset:"boing"});true');
    const keptFlair = await ev('XZ.sound.probe().wxTap.flair');
    const boingShot = await shot();
    chk('反向对照：改回弹一下后不再轮换花样', boingShot.p.wxTap.flair === keptFlair && boingShot.s.n === 0, boingShot);
    await ev('XZ.sound.setCfg("tap",{preset:"wx"});XZ.season.setWeather("snow");true');

    /* ---------- ③ 三本账各管各的（2026-12-11 用户：「关一个就全部关了」） ----------
       底噪（wxNoise.on）／按钮上的天气音（tap.wxOn）／天气互动音（wxTouch）分开：
       关掉任一本都不该把另外两本带走。 */
    const weatherShot = async () => {
      await ev('window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
      const ok = await ev('XZ.sound.weatherTap(1)');
      const snap = JSON.parse(await ev('JSON.stringify({p:XZ.sound.probe(),s:window.__snap()})'));
      return { ok, ...snap };
    };
    await ev('XZ.sound.ambient.set(false);true');
    const noAmb = await shot();
    chk('底噪关着：按钮的天气音照响（不再顶回弹一下）', noAmb.ok === true && noAmb.p.wxTap.ok === true && noAmb.s.n === 2 && noAmb.s.type === 'bandpass', { ok: noAmb.ok, wxTap: noAmb.p.wxTap, filt: noAmb.s.n });
    const noAmbTouch = await weatherShot();
    chk('底噪关着：点雪花/踩雪仍响', noAmbTouch.ok === true && noAmbTouch.p.wxTap.ok === true, noAmbTouch.p.wxTap);
    const stepOn = await ev('XZ.sound.ambient.step()');
    chk('底噪关着：天气小牌那一记仍响', stepOn === true, stepOn);
    await ev('XZ.sound.ambient.set(true);true');

    const wxOnOff = await ev('XZ.sound.setCfg("tap",{wxOn:false});XZ.sound.cfg("tap").wxOn');
    const wxOffShot = await shot();
    chk('wxOn 关着：按钮回落弹一下，天气音探针为否', wxOnOff === false && wxOffShot.ok === true && wxOffShot.p.wxTap.ok === false && wxOffShot.s.n === 0 && wxOffShot.s.oscs.length > 0, { wxOnOff, wxTap: wxOffShot.p.wxTap, filt: wxOffShot.s.n, oscs: wxOffShot.s.oscs.length });
    const ambStill = await ev('XZ.sound.ambient.probe().on');
    chk('反向对照：关按钮天气音不影响背景音开关', ambStill === true, ambStill);
    const touchStill = await weatherShot();
    chk('反向对照：关按钮天气音也不影响天气互动音', touchStill.ok === true && touchStill.p.wxTap.ok === true, touchStill.p.wxTap);
    await ev('XZ.sound.setCfg("tap",{wxOn:true});true');
    const wxBack = await shot();
    chk('wxOn 开回来：按钮又响天气音', wxBack.ok === true && wxBack.p.wxTap.ok === true && wxBack.s.n === 2 && wxBack.s.type === 'bandpass', { wxTap: wxBack.p.wxTap, filt: wxBack.s.n });

    await ev('XZ.sound.setMuted(true);true');
    const muted = await shot();
    chk('静音时不响', muted.ok === false && muted.p.wxTap.ok === false && muted.p.wxTap.key === 'snow', muted.p);
    const mutedTouch = await weatherShot();
    chk('静音时天气互动音也不响（总闸仍管全部）', mutedTouch.ok === false && mutedTouch.p.wxTap.ok === false, mutedTouch.p.wxTap);
    await ev('XZ.sound.setMuted(false);true');
    await ev('XZ.sound.setCfg("tap",{on:false});true');
    const off = await shot();
    chk('按钮音开关关着：按钮本身不响', off.ok === false, off.ok);
    const offTouch = await weatherShot();
    chk('反向对照：按钮音关着，点雪花照响（不再连坐）', offTouch.ok === true && offTouch.p.wxTap.ok === true, offTouch.p.wxTap);
    await ev('XZ.sound.setCfg("tap",{on:true,vol:0});true');
    const zero = await shot();
    chk('按钮音音量 0：按钮不响', zero.ok === false, zero.ok);
    const zeroTouch = await weatherShot();
    chk('反向对照：按钮音量为 0，点雪花照响（音量也分家）', zeroTouch.ok === true && zeroTouch.p.wxTap.ok === true, zeroTouch.p.wxTap);
    await ev('XZ.sound.setCfg("tap",{vol:70});true');
    /* 天气互动音自己关：只有它哑，按钮与其它互动音照旧。 */
    await ev('XZ.sound.setCfg("wxTouch",{on:false});true');
    const touchOff = await weatherShot();
    chk('天气互动音关着：点雪花不响', touchOff.ok === false && touchOff.p.wxTap.ok === false, touchOff.p.wxTap);
    const stepOff = await ev('XZ.sound.ambient.step()');
    chk('天气互动音关着：天气小牌那一记也停', stepOff === false, stepOff);
    const btnStill = await shot();
    chk('反向对照：天气互动音关着，按钮的天气音照响', btnStill.ok === true && btnStill.p.wxTap.ok === true, btnStill.p.wxTap);
    const ruaStill = await ev('XZ.sound.petPat()');
    const knockStill = await ev('XZ.sound.knock()');
    chk('反向对照：关天气互动音不带揉一揉/敲门', ruaStill === true && knockStill === true, { ruaStill, knockStill });
    await ev('XZ.sound.setCfg("wxTouch",{on:true});true');

    /* ---------- ④ 语义分档仍归主题管 ---------- */
    await ev('window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
    await ev('XZ.sound.tapVariant("toggleOn",1)');
    const semWx = JSON.parse(await ev('JSON.stringify(window.__snap())'));
    /* 雪族中心 1250；连点若干次后花样会带 ±15% 偏移与 ±5% 抖动，判据给区间不写死 */
    chk('随天气下开关音仍是雪，不冒升降滑音', semWx.type === 'bandpass' && semWx.hz > 900 && semWx.hz < 1600 && semWx.oscs.every(function (o) {
      return o.vals.indexOf(520) < 0 && o.vals.indexOf(780) < 0;
    }), semWx);
    await ev('XZ.sound.setCfg("tap",{preset:"boing"});window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
    await ev('XZ.sound.tapVariant("toggleOn",1)');
    const semOld = JSON.parse(await ev('JSON.stringify(window.__snap())'));
    chk('反向对照：改回弹一下后开关升两拍照旧', semOld.oscs.length === 2 && semOld.oscs[0].vals[0] === 520 && semOld.oscs[1].vals[0] === 780, semOld);
    await ev('XZ.sound.setCfg("tap",{preset:"wx"});true');

    /* ---------- ⑤ 面板 + 真点按钮 ---------- */
    /* 底噪踩雪不能被触点音的软化参数误改：先离开咖啡馆场景，再量这一条独立链。 */
    await ev('XZ.sound.ambient.setScene("");XZ.season.setWeather("snow");window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
    await ev('XZ.sound.ambient.step();true');
    const stepOnly = JSON.parse(await ev('JSON.stringify(window.__snap())'));
    chk('底噪踩雪仍是原 1700Hz 单带通（不叠低通）', stepOnly.n === 1 && stepOnly.type === 'bandpass' && Math.abs(stepOnly.hz - 1700) < 1, stepOnly);
    await ev('XZ.season.setWeather("snow");XZ.openSoundSettings();true');
    await sleep(220);
    const panel = JSON.parse(await ev(`JSON.stringify((function(){
      var b=document.querySelector('[data-tone="wx"]'), n=document.querySelector('.snd-wxnow');
      var sw=document.querySelector('.snd-wxrow .snd-wx-on');
      return {chip:!!b, on:!!(b&&b.classList.contains('on')), now:n?n.textContent:'',
              wxRow:!!sw, wxChecked:!!(sw&&sw.checked)};
    })())`));
    chk('设置面板有「随天气」档且选中', panel.chip === true && panel.on === true, panel);
    chk('面板报出当前跟随的天气', panel.now.indexOf('雪') >= 0, panel);
    chk('选中随天气时露出独立关闭开关（默认开）', panel.wxRow === true && panel.wxChecked === true, panel);
    /* 真点面板开关：关掉写盘、按钮回落；开回来恢复，且面板不整块重画（音量杆不跳）。 */
    await ev('(function(){var s=document.querySelector(".snd-wx-on");s.checked=false;s.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
    await sleep(100);
    chk('点掉开关落盘为关', await ev('XZ.sound.cfg("tap").wxOn') === false);
    chk('面板开关仍在（换状态不整块重画）', await ev('!!document.querySelector(".snd-wx-on")') === true);
    await ev('(function(){var s=document.querySelector(".snd-wx-on");s.checked=true;s.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
    await sleep(100);
    chk('点回开关落盘为开', await ev('XZ.sound.cfg("tap").wxOn') === true);
    await ev('XZ.closeSheet();XZ.sound.setCfg("tap",{preset:"boing"});XZ.openSoundSettings();true');
    await sleep(180);
    chk('反向对照：改回弹一下后说明与开关一起消失', await ev('!document.querySelector(".snd-wxnow") && !document.querySelector(".snd-wxrow")') === true);
    await ev('XZ.closeSheet();XZ.sound.setCfg("tap",{preset:"wx"});true');

    await ev(`(function(){
      var b=document.createElement('button');b.id='__wxTapBtn';b.textContent='测';
      b.style.cssText='position:fixed;left:8px;top:8px;z-index:999999;width:70px;height:44px;';
      document.body.appendChild(b);return true;})()`);
    await sleep(100);
    const before = JSON.parse(await ev('JSON.stringify(XZ.sound.probe().wxTap)'));
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 38, y: 28, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 38, y: 28, button: 'left', clickCount: 1 });
    await sleep(120);
    const after = JSON.parse(await ev('JSON.stringify(XZ.sound.probe().wxTap)'));
    chk('真点按钮响一记天气短音', after.ok === true && after.at > before.at && after.key === 'snow', { before, after });
    await ev('document.getElementById("__wxTapBtn").setAttribute("data-tap-silent","");true');
    await sleep(120);
    const silentAt = JSON.parse(await ev('JSON.stringify(XZ.sound.probe().wxTap)')).at;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 38, y: 28, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 38, y: 28, button: 'left', clickCount: 1 });
    await sleep(120);
    chk('反向对照：data-tap-silent 的点不响', JSON.parse(await ev('JSON.stringify(XZ.sound.probe().wxTap)')).at === silentAt, silentAt);

    /* ---------- ⑥ 落盘刷新 + 天气面板总闸文案 ---------- */
    await ev('XZ.sound.setCfg("tap",{preset:"wx",wxOn:false});XZ.save();true');
    await sleep(250);
    await send('Page.reload', { ignoreCache: true });
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!(window.XZ&&XZ.sound&&XZ.sound.probe&&XZ.season&&XZ.openWeather&&document.querySelector('#chatList'))`)) break;
      await sleep(200);
    }
    await sleep(500);   /* boot/route 落位后再开面板；刷新那拍 readystatechange 很慢 */
    /* 刷新后 AudioContext 还没被手势解锁：给一发真点击，才能真出声（同初始化那一段的做法）。 */
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 215, y: 700, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 215, y: 700, button: 'left', clickCount: 1 });
    for (let i = 0; i < 25; i++) { if (await ev('XZ.sound.probe().ctx') === 'running') break; await sleep(120); }
    chk('刷新后音频上下文仍解锁', await ev('XZ.sound.probe().ctx') === 'running', await ev('XZ.sound.probe().ctx'));
    chk('刷新后仍选着随天气', await ev('XZ.sound.cfg("tap").preset') === 'wx', await ev('XZ.sound.cfg("tap").preset'));
    chk('刷新后 wxOn 关着也记得', await ev('XZ.sound.cfg("tap").wxOn') === false, await ev('XZ.sound.cfg("tap").wxOn'));
    await ev('XZ.openWeather();true');
    await sleep(200);
    const wxPanel = JSON.parse(await ev(`JSON.stringify((function(){
      var b=document.getElementById('wxNoiseOn'), row=b?b.closest('.row'):null;
      return {label:row?row.textContent:'', checked:!!(b&&b.checked)};
    })())`));
    chk('天气面板开关改叫「天气声音」并说清关掉的范围', wxPanel.label.indexOf('天气声音') >= 0 && wxPanel.label.indexOf('小牌') >= 0, wxPanel);
    await ev('XZ.closeSheet();XZ.sound.setCfg("tap",{wxOn:true});true');

    /* ---------- ⑦ 天气面板每档的「听一下」 ---------- */
    await ev(`(function(){ XZ.season.setWeather('clear'); XZ.sound.setCfg('tap',{preset:'wx',wxOn:true}); XZ.openWeather(); })()`);
    await sleep(220);
    const diag = JSON.parse(await ev(`JSON.stringify({ctx:XZ.sound.probe().ctx,cfg:JSON.stringify(XZ.sound.cfg("tap")),amb:XZ.sound.ambient.probe().on,mute:XZ.sound.muted()})`));
    console.log('  DIAG', JSON.stringify(diag));
    const hear = JSON.parse(await ev(`JSON.stringify((function(){
      var bs = document.querySelectorAll('#wxGrid [data-hear]');
      var b = document.querySelector('#wxGrid [data-hear="rain"]');
      var before = XZ.season.weather();
      if (b) b.click();
      var p = XZ.sound.probe().wxTap;
      return { n: bs.length, silent: !!(b && b.hasAttribute('data-tap-silent')),
        key: p.key, ok: p.ok, before: before, after: XZ.season.weather(),
        none: !!document.querySelector('#wxGrid [data-wx="none"]'),
        noneHear: !!document.querySelector('#wxGrid [data-hear="none"]') };
    })())`));
    chk('有声音的档各一枚「听一下」（停不算）', hear.n === 10 && hear.none === true && hear.noneHear === false, hear);
    chk('试听按钮不吃全局按钮音（不会响两声）', hear.silent === true);
    chk('点「下雨」那一记真放雨声（不是当前晴天）', hear.ok === true && hear.key === 'rain', hear);
    chk('试听不切当前天气', hear.before === 'clear' && hear.after === 'clear', hear);
    await ev('XZ.closeSheet();true');
    chk('全程无控制台异常', consoleErrors.length === 0, consoleErrors.slice(0, 5));
  } catch (e) {
    console.log('  ✗ 脚本异常：' + (e && e.stack || e));
    fail++;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    await sleep(400);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' 过 / ' + fail + ' 挂');
    process.exit(fail ? 1 : 0);
  }
})();
