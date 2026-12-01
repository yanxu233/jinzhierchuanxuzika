/* 触点音「随天气」（2026-11-28 尾）
   用户口径：「关于现在的触碰音效，需要做天气主题的触碰音效」。
   判据（全带反向对照）：
     ① 出厂不改老档：tap 仍是 boing；新档只是多一枚可选音色；
     ② 选中 wx 后按当前天气/场景真出声，且各档滤波器形状分开（雨 2600 / 雪 1700 /
        壁炉 180 / 晴 3200 / 咖啡馆一枚 880Hz 杯响），不借天气底噪的音量；
     ③ 静音、tap 关、音量 0 都不响；2026-11-28 起两道可关的闸：
        `sounds.tap.wxOn:false` 或天气总闸关着 → 按钮回落「弹一下」照常有声、
        探针 wxTap.ok=false（反向：ambient.step() 此时也不响）；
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
      if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(String(m.params && m.params.exceptionDetails && m.params.exceptionDetails.text || 'exception'));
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
          dest:!!(f&&f.__out&&f.__out.__toDest),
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
    chk('雨天走 2600Hz 带通', shapes.rain.s.type === 'bandpass' && Math.abs(shapes.rain.s.hz - 2600) < 1, shapes.rain.s);
    chk('下雪走 1700Hz 颗粒音', shapes.snow.s.type === 'bandpass' && Math.abs(shapes.snow.s.hz - 1700) < 1 && shapes.snow.s.q > 1, shapes.snow.s);
    chk('场景顶替天气：壁炉走 180Hz 低通', shapes.fire.p.wxTapKey === 'fire' && shapes.fire.s.type === 'lowpass' && Math.abs(shapes.fire.s.hz - 180) < 1, shapes.fire);
    chk('停了天气也不哑：落晴天轻响', shapes.clear.p.wxTapKey === 'clear' && shapes.clear.ok === true && Math.abs(shapes.clear.s.hz - 3200) < 1, shapes.clear);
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

    /* ---------- ③ 天气声可关：按钮回落弹一下，背景音与小牌照旧各管各 ---------- */
    await ev('XZ.sound.ambient.set(false);true');
    const noAmb = await shot();
    const stepOff = await ev('XZ.sound.ambient.step()');
    chk('天气总闸关着：按钮回落弹一下照常有声', noAmb.ok === true && noAmb.p.wxTap.ok === false && noAmb.s.n === 0 && noAmb.s.oscs.length > 0, { ok: noAmb.ok, wxTap: noAmb.p.wxTap, filt: noAmb.s.n, oscs: noAmb.s.oscs.length });
    chk('反向对照：天气总闸关着时踩雪确实不响', stepOff === false, stepOff);
    await ev('XZ.sound.ambient.set(true);true');

    const wxOnOff = await ev('XZ.sound.setCfg("tap",{wxOn:false});XZ.sound.cfg("tap").wxOn');
    const wxOffShot = await shot();
    chk('wxOn 关着：按钮回落弹一下，天气音探针为否', wxOnOff === false && wxOffShot.ok === true && wxOffShot.p.wxTap.ok === false && wxOffShot.s.n === 0 && wxOffShot.s.oscs.length > 0, { wxOnOff, wxTap: wxOffShot.p.wxTap, filt: wxOffShot.s.n, oscs: wxOffShot.s.oscs.length });
    const ambStill = await ev('XZ.sound.ambient.probe().on');
    chk('反向对照：关按钮天气音不影响背景音开关', ambStill === true, ambStill);
    await ev('XZ.sound.setCfg("tap",{wxOn:true});true');
    const wxBack = await shot();
    chk('wxOn 开回来：按钮又响天气音', wxBack.ok === true && wxBack.p.wxTap.ok === true && wxBack.s.n === 1, { wxTap: wxBack.p.wxTap, filt: wxBack.s.n });

    await ev('XZ.sound.setMuted(true);true');
    const muted = await shot();
    chk('静音时不响', muted.ok === false && muted.p.wxTap.ok === false && muted.p.wxTap.key === 'snow', muted.p);
    await ev('XZ.sound.setMuted(false);true');
    await ev('XZ.sound.setCfg("tap",{on:false});true');
    const off = await shot();
    chk('触点音开关关着不响', off.ok === false && off.p.wxTap.ok === false, off.p);
    await ev('XZ.sound.setCfg("tap",{on:true,vol:0});true');
    const zero = await shot();
    chk('按钮音音量 0 不响', zero.ok === false && zero.p.wxTap.ok === false, zero.p);
    await ev('XZ.sound.setCfg("tap",{vol:70});true');

    /* ---------- ④ 语义分档仍归主题管 ---------- */
    await ev('window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
    await ev('XZ.sound.tapVariant("toggleOn",1)');
    const semWx = JSON.parse(await ev('JSON.stringify(window.__snap())'));
    chk('随天气下开关音仍是雪，不冒升降滑音', semWx.hz === 1700 && semWx.oscs.every(function (o) {
      return o.vals.indexOf(520) < 0 && o.vals.indexOf(780) < 0;
    }), semWx);
    await ev('XZ.sound.setCfg("tap",{preset:"boing"});window.__spy.filters.length=0;window.__spy.oscs.length=0;true');
    await ev('XZ.sound.tapVariant("toggleOn",1)');
    const semOld = JSON.parse(await ev('JSON.stringify(window.__snap())'));
    chk('反向对照：改回弹一下后开关升两拍照旧', semOld.oscs.length === 2 && semOld.oscs[0].vals[0] === 520 && semOld.oscs[1].vals[0] === 780, semOld);
    await ev('XZ.sound.setCfg("tap",{preset:"wx"});true');

    /* ---------- ⑤ 面板 + 真点按钮 ---------- */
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
    for (let i = 0; i < 50; i++) { if (await ev('!!(window.XZ&&XZ.sound&&XZ.sound.probe)')) break; await sleep(200); }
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
