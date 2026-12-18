/* ===========================================================
   _smoke_atmo_tap.cjs — 天气层「点一下」的互动（2026-11-28）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_atmo_tap.cjs
        （本支自己不起 HTTP 服务，同 _smoke_divine / _smoke_continue_say）
   取代原来的 _smoke_flake_tap.cjs（雪花那一支已并进来当 [0] 节）。

   用户口径：先「点击屏幕上的雪花要有互动音效」，再问「还有别的天气可以做什么」，
   拍板做 雪 / 雨（雷雨·雨夹雪·雨后）/ 雪光 / 晴天。全部走 winter.js 的 onAtmoDown：
   这层是背景（.atmo 自身 pointer-events:none、还压在 .vbody 下面），粒子收不到 click，
   所以按几何判命中（落点离粒子中心 26px 内；月亮是那圈渐变的椭圆；晴天是整幅）；
   音走 XZ.sound.weatherTap()（固定天气音色；2026-12-11 起归「音效设置 · 天气互动音」
   自己的开关与音量，不再看按钮音／天气底噪）。

   2026-12-11 用户：「天气互动不完整，而且在聊天页面点击雪花会延迟」：
     · 每一档的空白处都能落：雪族＝一脚＋鞋印；雨/雷雨＝一摊水花；雨后＝碰掉一粒水珠；
     · 按下后**下一帧**就响（不再等抬手），移开 9px＝滚动，撤销这一脚。

   量这些（带反向对照）：
   0. 雪：.flake 有、flakeAt 找得到、点一下响一声＋.flake-pop、600ms 自收；
      空地下一帧就有一脚＋.atmo-print；滑动（滚动）不算；停雪不响。
   1. 雨：.rainfall i 有、hitAt='rain'、点雨丝响一声＋.atmo-rain 水纹；离所有雨丝远处也有水花。
   2. 雷雨：正常只响一声；Math.random 压到 .01 时打闪（.atmo-flash）＋rumble；压到 .99 不打闪。
   3. 雨后：两列水珠（24% / 68%）点得到 .atmo-drop；点中间（50%）hitAt 不算「水珠」，
      但按下去仍有「碰掉一粒」的水花。
   4. 雪光：夜里月亮那块 hitAt='moon' → .atmo-halo ＋ .atmo-star；白天同一点不算，
      雪地那块 hitAt='field' → .atmo-field。
   5. 晴天：整幅都算（hitAt='sun'）→ .atmo-sun；但按在按钮上不算（skip 名单）。
   6. 停：没有 .atmo，hitAt='' ，按下去没声。
   7. 音闸：静音时 weatherTap() 早退；按钮音／wxOn 关着不影响它；wxTouch 关着才哑。
   ⚠ 开屏后要等公告卡挂上来再点掉（2026-12-05）：它晚约 700ms 才挂、不点掉就满屏盖着，
      8b 点的 (215,500) 正落在卡里那枚「看全部版本记录」button 上。
   =========================================================== */
'use strict';

const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-atmo-tap-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 900;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, r => {
      let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const errors = [];
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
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
    if (!page) throw new Error('找不到页面目标 port=' + PORT);
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error') {
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || ''));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('#chatList')`)) break;
      await sleep(150);
    }
    await ev(`localStorage.clear()`);
    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('#chatList') && !!XZ.weather`)) break;
      await sleep(150);
    }
    await sleep(500);
    /* 开屏撤掉：它盖满整屏，elementFromPoint 会摸到它 */
    await ev(`(function(){ var b=document.querySelector('#boot'); if(b) b.remove(); })()`);

    /* 公告卡在开屏退场约 700ms 后才挂上来，不点掉就一直盖在聊天页上（.hello-note 满屏）。
       2026-12-04 公告卡补了版本块，里面「看全部版本记录 ›」那枚 button 正压在 (215,500)——
       8b「回聊天页」那一步就被 __safe 当成禁区、根本没派发（假红）。
       所以这里等它出现、点掉、等它退场；后面谁再扫到残留也一并收掉。 */
    for (let i = 0; i < 30; i++) {
      if (await ev(`!!document.querySelector('.hello-ok, .hello-x')`)) break;
      await sleep(150);
    }
    await ev(`(function(){ var x=document.querySelector('.hello-ok')||document.querySelector('.hello-x'); if(x) x.click(); return !!x; })()`);
    await sleep(600);
    const sweepHello = async () => ev(`(function(){ var hs=document.querySelectorAll('.hello'); for(var i=0;i<hs.length;i++) hs[i].remove(); return hs.length; })()`);
    await sweepHello();

    /* 出声通道换成记账：只记 key，不真放音（headless 没声卡，也免得吵）。
       weatherTap 记 'wx'，增强记 'rumble'；XZ.sound.play 也记（反向对照要看它没被当成按钮音调用）。 */
    await ev(`(function(){
      window.__snd = [];
      XZ.__oPlay = XZ.sound.play;
      XZ.__oWx = XZ.sound.weatherTap;
      XZ.__oRumble = XZ.sound.rumble;
      XZ.sound.play = function(k){ window.__snd.push('play:' + k); return true; };
      XZ.sound.weatherTap = function(g){ window.__snd.push('wx'); return true; };
      XZ.sound.rumble = function(g){ window.__snd.push('rumble'); return true; };
      window.__skip = 'button,a,input,textarea,select,label,summary,[role="button"],' +
        '.msg-row,.msg-bubble,.c-row,.drawer-item,.member-pick,.pcard,.sheet-bd,.lib-item';
      window.__safe = function(x, y){
        var e = document.elementFromPoint(x, y);
        return (e && !e.closest(window.__skip)) ? e : null;
      };
      window.__tap = function(x, y){
        var e = window.__safe(x, y);
        if (!e) return false;
        window.__snd.length = 0;
        e.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch'
        }));
        return true;
      };
      window.__pops = function(sel){ return document.querySelectorAll(sel).length; };
    })()`);

    const setWx = async (t, wait) => {
      await ev(`XZ.season.setWeather(${JSON.stringify(t)})`);
      await sleep(wait || 420);
    };

    /* ================= 0. 雪 ================= */
    console.log('\n[0] 雪：点雪片');
    await setWx('snow');
    const snowBase = await ev(`(function(){
      var fl = document.querySelectorAll('.atmo .flakes .flake');
      var probe = null;
      for (var i = 0; i < fl.length; i++) {
        var r = fl[i].getBoundingClientRect();
        if (!r.width || r.top < 140 || r.top > 760) continue;
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (!window.__safe(x, y)) continue;
        probe = { x: x, y: y, w: Math.round(r.width), hit: XZ.weather.hitAt(x, y) };
        break;
      }
      return { n: fl.length, probe: probe, flakeAt: probe ? !!XZ.weather.flakeAt(probe.x, probe.y) : false };
    })()`);
    ok('雪天：.flakes 里有雪片', snowBase.n > 0, 'n=' + snowBase.n);
    ok('flakeAt(x,y) 按坐标找得到最近那片', !!snowBase.probe && snowBase.flakeAt);
    ok('hitAt(x,y) 报这一档命中 snow', !!snowBase.probe && snowBase.probe.hit === 'snow', JSON.stringify(snowBase.probe));
    if (!snowBase.probe) throw new Error('没有可测的雪片');
    const SP = snowBase.probe;
    const snowHit = await ev(`(function(){
      var okk = window.__tap(${SP.x}, ${SP.y});
      return { okk: okk, snd: window.__snd.slice(), pops: window.__pops('.atmo .flakes .flake-pop') };
    })()`);
    ok('雪片上按一下：放一声天气音', snowHit.snd.indexOf('wx') >= 0, JSON.stringify(snowHit.snd));
    ok('没走按钮音那一路（weatherTap 是独立出口）', snowHit.snd.indexOf('play:tap') < 0, JSON.stringify(snowHit.snd));
    ok('同时冒出 .flake-pop 涟漪', snowHit.pops === 1, 'pops=' + snowHit.pops);
    await sleep(900);
    ok('涟漪 600ms 后自己收干净', (await ev(`window.__pops('.flake-pop')`)) === 0);
    const snowFar = await ev(`(function(){
      var fl = document.querySelectorAll('.atmo .flakes .flake'), rects = [];
      for (var i = 0; i < fl.length; i++) rects.push(fl[i].getBoundingClientRect());
      for (var y = 200; y < 760; y += 20) for (var x = 24; x < 406; x += 20) {
        var far = true;
        for (var j = 0; j < rects.length; j++) {
          var r = rects[j], dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
          if (dx * dx + dy * dy < 60 * 60) { far = false; break; }
        }
        if (!far) continue;
        if (!window.__safe(x, y)) continue;
        if (!window.__tap(x, y)) continue;
        /* 2026-12-11：空地不再等抬手——下一帧就该落这一脚。 */
        return new Promise(function (res) {
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            res({ x: x, y: y, snd: window.__snd.slice(),
              pops: window.__pops('.flake-pop'), prints: window.__pops('.atmo-print') });
          }); });
        });
      }
      return { skip: true };
    })()`);
    if (snowFar.skip) ok('雪·空地：找不到离雪 60px 的空地（跳过）', true, 'SKIP');
    else {
      ok('雪·空地按一下：下一帧就有一脚（不等抬手）', snowFar.snd.indexOf('wx') >= 0, JSON.stringify(snowFar.snd));
      ok('雪·空地：留一枚鞋印（.atmo-print）', snowFar.prints >= 1, 'prints=' + snowFar.prints);
      ok('雪·空地：不是雪花那圈涟漪', snowFar.pops === 0, 'pops=' + snowFar.pops);
    }
    /* 反向对照：按下后手指一滑（滚动/翻页）——下一帧前移开，这一脚要撤销。 */
    const snowScroll = await ev(`(function(){
      var fl = document.querySelectorAll('.atmo .flakes .flake'), rects = [];
      for (var i = 0; i < fl.length; i++) rects.push(fl[i].getBoundingClientRect());
      for (var y = 240; y < 740; y += 24) for (var x = 30; x < 400; x += 24) {
        var far = true;
        for (var j = 0; j < rects.length; j++) {
          var r = rects[j], dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
          if (dx * dx + dy * dy < 60 * 60) { far = false; break; }
        }
        if (!far) continue;
        var e = window.__safe(x, y);
        if (!e) continue;
        window.__snd.length = 0;
        var printsBefore = window.__pops('.atmo-print');
        e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 9 }));
        /* 同一拍里移开 40px：rAF 还没跑，这一脚必须被撤销 */
        document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, clientX: x + 40, clientY: y, pointerType: 'touch', pointerId: 9 }));
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, clientX: x + 40, clientY: y, pointerType: 'touch', pointerId: 9 }));
        return new Promise(function (res) {
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            res({ snd: window.__snd.slice(), printsBefore: printsBefore, prints: window.__pops('.atmo-print') });
          }); });
        });
      }
      return { skip: true };
    })()`);
    if (snowScroll.skip) ok('雪·反向：找不到可滑的空白（跳过）', true, 'SKIP');
    else {
      ok('雪·反向：按下后滑开（滚动）不算一脚', snowScroll.snd.length === 0, JSON.stringify(snowScroll.snd));
      ok('雪·反向：滑开也不留鞋印', snowScroll.prints === snowScroll.printsBefore, { before: snowScroll.printsBefore, after: snowScroll.prints });
    }

    /* 名牌自己有按钮音：同一枪不能又叠一记天气音。
       把一片雪临时钉到名牌中心（.atmo 在下面，粒子 rect 不受影响），
       pointerdown 同时走 winter 与 sound 两条委托——预期只有 sound 那条。 */
    const namecard = await ev(`(function(){
      var card = document.querySelector('.cx-namecard');
      if (!card || !card.classList.contains('cs-on')) return { skip: '名牌未亮' };
      var fl = document.querySelector('.atmo .flake');
      if (!fl) return { skip: '无雪片' };
      var cr = card.getBoundingClientRect(), x = cr.left + cr.width / 2, y = cr.top + cr.height / 2;
      fl.style.cssText = 'position:fixed;left:' + (x - 7) + 'px;top:' + (y - 7) + 'px;width:14px;height:14px;z-index:1;';
      var fr = fl.getBoundingClientRect();
      x = fr.left + fr.width / 2; y = fr.top + fr.height / 2;
      var top = document.elementFromPoint(x, y);
      if (!top || !top.closest('.cx-namecard')) return { skip: '名牌被别的层盖住', top: top && top.className };
      window.__snd.length = 0;
      window.__tap(x, y);
      return { snd: window.__snd.slice(), pops: window.__pops('.flake-pop'), hit: XZ.weather.hitAt(x, y) };
    })()`);
    if (namecard.skip) ok('雪·名牌：找不到可点的名牌（跳过）', true, namecard.skip);
    else {
      ok('雪·名牌：确实点中雪片（几何上该响）', namecard.hit === 'snow', JSON.stringify(namecard));
      ok('雪·名牌：不叠第二记天气音', namecard.snd.indexOf('wx') < 0, JSON.stringify(namecard.snd));
      ok('雪·名牌：也不画雪的涟漪', namecard.pops === 0, namecard.pops);
    }

    /* ================= 1. 雨 ================= */
    console.log('\n[1] 雨：点雨丝');
    await setWx('rain');
    const rainBase = await ev(`(function(){
      var ds = document.querySelectorAll('.atmo .rainfall i');
      var probe = null;
      for (var i = 0; i < ds.length; i++) {
        var r = ds[i].getBoundingClientRect();
        if (!r.width && !r.height) continue;
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (y < 120 || y > 780) continue;
        if (!window.__safe(x, y)) continue;
        probe = { x: x, y: y, hit: XZ.weather.hitAt(x, y) };
        break;
      }
      return { n: ds.length, probe: probe };
    })()`);
    ok('雨天：.rainfall 里有雨丝', rainBase.n > 0, 'n=' + rainBase.n);
    ok('hitAt 报 rain', !!rainBase.probe && rainBase.probe.hit === 'rain', JSON.stringify(rainBase.probe));
    if (!rainBase.probe) throw new Error('没有可测的雨丝');
    const rainHit = await ev(`(function(){
      window.__tap(${rainBase.probe.x}, ${rainBase.probe.y});
      return { snd: window.__snd.slice(), pops: window.__pops('.atmo .atmo-rain') };
    })()`);
    ok('雨丝上按一下：一声天气音', rainHit.snd.indexOf('wx') >= 0, JSON.stringify(rainHit.snd));
    ok('落点冒出 .atmo-rain 水纹', rainHit.pops === 1, 'pops=' + rainHit.pops);
    await sleep(820);           /* 水纹 680ms 自收，别让它算进下一节的反向对照 */
    const rainFar = await ev(`(function(){
      var ds = document.querySelectorAll('.atmo .rainfall i'), rects = [];
      for (var i = 0; i < ds.length; i++) rects.push(ds[i].getBoundingClientRect());
      for (var y = 160; y < 780; y += 16) for (var x = 20; x < 410; x += 16) {
        var far = true;
        for (var j = 0; j < rects.length; j++) {
          var r = rects[j], dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
          if (dx * dx + dy * dy < 56 * 56) { far = false; break; }
        }
        if (!far) continue;
        if (!window.__safe(x, y)) continue;
        if (!window.__tap(x, y)) continue;
        /* 2026-12-11：雨里点空白＝踩出一摊水花（不再「点了没反应」）。 */
        return new Promise(function (res) {
          requestAnimationFrame(function () { requestAnimationFrame(function () {
            res({ snd: window.__snd.slice(), pops: window.__pops('.atmo-rain') });
          }); });
        });
      }
      return { skip: true };
    })()`);
    if (rainFar.skip) ok('雨·空地：找不到离雨丝 56px 的空地（跳过）', true, 'SKIP');
    else {
      ok('雨·空地按一下：下一帧也有一声', rainFar.snd.indexOf('wx') >= 0, JSON.stringify(rainFar.snd));
      ok('雨·空地：同样出一摊水花', rainFar.pops >= 1, 'pops=' + rainFar.pops);
    }

    /* ================= 2. 雷雨：偶尔打闪 ================= */
    console.log('\n[2] 雷雨：掷到才打闪');
    await setWx('storm');
    const stormBase = await ev(`(function(){
      var ds = document.querySelectorAll('.atmo .rainfall i');
      for (var i = 0; i < ds.length; i++) {
        var r = ds[i].getBoundingClientRect();
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        if (y < 120 || y > 780) continue;
        if (!window.__safe(x, y)) continue;
        return { x: x, y: y, hit: XZ.weather.hitAt(x, y), n: ds.length };
      }
      return { n: ds.length };
    })()`);
    ok('雷雨天：hitAt 仍报 rain（雨丝是同一层）', stormBase.hit === 'rain', JSON.stringify(stormBase));
    if (stormBase.x != null) {
      /* ⚠ 雨丝一直在落（约 205px/s），落点必须**每一次都现量**：
         拿旧坐标隔一百多毫秒再点，那根雨丝早飘出 26px 了（首轮红就红在这里）。 */
      const stormTap = async (rnd) => ev(`(function(){
        function spot(){
          var ds = document.querySelectorAll('.atmo .rainfall i');
          for (var i = 0; i < ds.length; i++) {
            var r = ds[i].getBoundingClientRect();
            var x = r.left + r.width / 2, y = r.top + r.height / 2;
            if (y < 120 || y > 780) continue;
            if (!window.__safe(x, y)) continue;
            return { x: x, y: y };
          }
          return null;
        }
        var p = spot();
        if (!p) return { skip: true };
        var o = Math.random; Math.random = function(){ return ${rnd}; };
        var okk = window.__tap(p.x, p.y);
        Math.random = o;
        return { okk: okk, snd: window.__snd.slice(), flash: window.__pops('.atmo-flash') };
      })()`);
      const stormNo = await stormTap('.99');
      ok('没掷中：只一声天气音，不打闪', stormNo.snd.indexOf('wx') >= 0 && stormNo.flash === 0, JSON.stringify(stormNo));
      await sleep(120);         /* 45ms 防重入闸：两下别挤在同一次里 */
      const stormYes = await stormTap('.01');
      ok('掷中：打一道闪（.atmo-flash）', stormYes.flash === 1, JSON.stringify(stormYes));
      ok('掷中：同时有一记远低鸣', stormYes.snd.indexOf('rumble') >= 0, JSON.stringify(stormYes.snd));
      await sleep(700);
      ok('闪 0.46s 后自己收干净', (await ev(`window.__pops('.atmo-flash')`)) === 0);
    } else ok('雷雨：找不到可点的雨丝（跳过打闪两节）', true, 'SKIP');

    /* ================= 3. 雨后：两列水珠 ================= */
    console.log('\n[3] 雨后：点玻璃上的水珠');
    await setWx('afterrain');
    const beadBase = await ev(`(function(){
      var layer = document.querySelector('.atmo .atmo-drops');
      if (!layer) return { none: true };
      var r = layer.getBoundingClientRect();
      var cols = [r.left + r.width * .24, r.left + r.width * .68];
      var spot = null;
      for (var c = 0; c < cols.length && !spot; c++) {
        for (var y = 200; y < 760; y += 12) {
          if (!window.__safe(cols[c], y)) continue;
          spot = { x: cols[c], y: y, hit: XZ.weather.hitAt(cols[c], y) };
          break;
        }
      }
      return { cols: cols, spot: spot, mid: XZ.weather.hitAt(r.left + r.width * .5, 400) };
    })()`);
    ok('雨后：.atmo-drops 在', !beadBase.none);
    if (beadBase.spot) {
      ok('水珠列上 hitAt 报 drop', beadBase.spot.hit === 'drop', JSON.stringify(beadBase.spot));
      const beadHit = await ev(`(function(){
        window.__tap(${beadBase.spot.x}, ${beadBase.spot.y});
        return { snd: window.__snd.slice(), pops: window.__pops('.atmo .atmo-drop') };
      })()`);
      ok('点水珠：一声天气音', beadHit.snd.indexOf('wx') >= 0, JSON.stringify(beadHit.snd));
      ok('落点冒出 .atmo-drop 圆环', beadHit.pops === 1, 'pops=' + beadHit.pops);
    } else ok('雨后：水珠列那一竖都点不到（跳过）', true, 'SKIP');
    ok('两列之间（50%）hitAt 不算点中水珠（它不在那两列上）', beadBase.mid === '', JSON.stringify(beadBase.mid));
    /* 2026-12-11：中间也不算「没反应」——点空白＝碰掉一粒水珠（kind=drop 的落点）。 */
    const beadMid = await ev(`(function(){
      var layer = document.querySelector('.atmo .atmo-drops');
      if (!layer) return { skip: true };
      var r = layer.getBoundingClientRect();
      var x = r.left + r.width * .5;
      var y = 0;
      for (var yy = 240; yy < 720; yy += 16) { if (window.__safe(x, yy)) { y = yy; break; } }
      if (!y) return { skip: true };
      if (!window.__tap(x, y)) return { skip: true };
      return new Promise(function (res) {
        requestAnimationFrame(function () { requestAnimationFrame(function () {
          res({ snd: window.__snd.slice(), pops: window.__pops('.atmo-drop') });
        }); });
      });
    })()`);
    if (beadMid.skip) ok('雨后·空地：找不到可点的空白（跳过）', true, 'SKIP');
    else {
      ok('雨后·空地按一下：也有一声（碰掉一粒）', beadMid.snd.indexOf('wx') >= 0, JSON.stringify(beadMid.snd));
      ok('雨后·空地：冒出水珠圆环', beadMid.pops >= 1, 'pops=' + beadMid.pops);
    }

    /* ================= 4. 雪光：夜里点月亮 / 白天点雪地 ================= */
    console.log('\n[4] 雪光：夜里点月亮，白天点雪地');
    await setWx('glow');
    const glowDay = await ev(`(function(){
      var w = innerWidth, h = innerHeight;
      return { moon: XZ.weather.hitAt(w * .74, h * .06), field: XZ.weather.hitAt(w * .5, h * .78),
        moonShown: (function(){ var m = document.querySelector('.atmo .atmo-moon'); return !!m && getComputedStyle(m).display !== 'none'; })() };
    })()`);
    ok('白天：月亮那块不报 moon（月晕只在夜里；落点按整幅雪地算）', glowDay.moon !== 'moon' && glowDay.moonShown === false, JSON.stringify(glowDay));
    ok('白天：雪地那块报 field', glowDay.field === 'field', JSON.stringify(glowDay));
    const fieldHit = await ev(`(function(){
      var w = innerWidth, h = innerHeight;
      for (var y = h * .62; y < h * .92; y += 10) {
        if (!window.__safe(w * .5, y)) continue;
        window.__tap(w * .5, y);
        return { y: y, snd: window.__snd.slice(), pops: window.__pops('.atmo .atmo-field') };
      }
      return { skip: true };
    })()`);
    if (fieldHit.skip) ok('雪光·白天：雪地那一带点不到（跳过）', true, 'SKIP');
    else {
      ok('雪光·白天：点雪地响一声', fieldHit.snd.indexOf('wx') >= 0, JSON.stringify(fieldHit.snd));
      ok('雪光·白天：冒出 .atmo-field 环', fieldHit.pops === 1, 'pops=' + fieldHit.pops);
    }
    /* 切夜：只动属性与设置，下一拍重新算（.atmo-moon 的显示由 data-theme 决定） */
    await ev(`(function(){ XZ.data.settings.theme = 'night'; document.documentElement.setAttribute('data-theme', 'night'); })()`);
    await sleep(300);
    const glowNight = await ev(`(function(){
      var w = innerWidth, h = innerHeight;
      var m = document.querySelector('.atmo .atmo-moon');
      return { moon: XZ.weather.hitAt(w * .74, h * .06),
        shown: !!m && getComputedStyle(m).display !== 'none' };
    })()`);
    ok('夜里：月亮显示出来', glowNight.shown === true, JSON.stringify(glowNight));
    ok('夜里：月亮那块报 moon', glowNight.moon === 'moon', JSON.stringify(glowNight));
    const moonHit = await ev(`(function(){
      var w = innerWidth, h = innerHeight, x = w * .74, y = h * .06;
      var e = window.__safe(x, y);
      if (!e) { var m = document.querySelector('.atmo .atmo-moon'); e = m; }   /* 顶栏那格被头像占了就从层上按 */
      window.__snd.length = 0;
      if (!e) return { skip: true };
      e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch' }));
      return { snd: window.__snd.slice(), halo: window.__pops('.atmo .atmo-halo'), star: window.__pops('.atmo .atmo-star') };
    })()`);
    if (moonHit.skip) ok('雪光·夜里：月亮那块点不到（跳过）', true, 'SKIP');
    else {
      ok('雪光·夜里：点月亮响一声', moonHit.snd.indexOf('wx') >= 0, JSON.stringify(moonHit.snd));
      ok('雪光·夜里：月晕脉冲一次（.atmo-halo）', moonHit.halo === 1, 'halo=' + moonHit.halo);
      ok('雪光·夜里：至少一颗四芒星', moonHit.star >= 1, 'star=' + moonHit.star);
    }

    /* ================= 5. 晴天：整幅都算 ================= */
    console.log('\n[5] 晴天：点空白处');
    await setWx('clear');
    const clearHit = await ev(`(function(){
      var w = innerWidth, h = innerHeight;
      var e = window.__safe(w * .5, h * .62);
      return { hit: XZ.weather.hitAt(w * .5, h * .62), hasSafe: !!e, warm: !!document.querySelector('.atmo .atmo-warm') };
    })()`);
    ok('晴天：.atmo-warm 在', clearHit.warm === true);
    ok('晴天：整幅都报 sun', clearHit.hit === 'sun', JSON.stringify(clearHit));
    const sunHit = await ev(`(function(){
      var w = innerWidth, h = innerHeight;
      if (!window.__tap(w * .5, h * .62)) return { skip: true };
      return { snd: window.__snd.slice(), pops: window.__pops('.atmo .atmo-sun') };
    })()`);
    if (sunHit.skip) ok('晴天：找不到空白点（跳过）', true, 'SKIP');
    else {
      ok('晴天：点空白响一声', sunHit.snd.indexOf('wx') >= 0, JSON.stringify(sunHit.snd));
      ok('晴天：冒出 .atmo-sun 光斑', sunHit.pops === 1, 'pops=' + sunHit.pops);
    }
    await sleep(1250);          /* 光斑 1.1s 自收：先等它走完，下面反向对照才有意义 */
    const sunOnBtn = await ev(`(function(){
      var b = document.querySelector('.cx-fab');
      if (!b) return { skip: true };
      var r = b.getBoundingClientRect();
      var before = window.__pops('.atmo .atmo-sun');
      window.__snd.length = 0;
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerType: 'touch' }));
      return { before: before, snd: window.__snd.slice(), pops: window.__pops('.atmo .atmo-sun') };
    })()`);
    if (sunOnBtn.skip) ok('晴天·反向：（没有顶栏钮，跳过）', true, 'SKIP');
    else {
      ok('晴天·反向：按在按钮上不出天气音', sunOnBtn.snd.indexOf('wx') < 0, JSON.stringify(sunOnBtn.snd));
      ok('晴天·反向：按钮上也不出光斑', sunOnBtn.before === 0 && sunOnBtn.pops === 0, JSON.stringify(sunOnBtn));
    }

    /* ================= 6. 大风：点哪边从哪边起风 ================= */
    console.log('\n[6] 大风：按落点方向起一阵风');
    await setWx('wind');
    const windBase = await ev(`(function(){
      for (var x = 70; x < 150; x += 12) for (var y = 280; y < 700; y += 24) {
        if (window.__safe(x, y)) return { x: x, y: y, hit: XZ.weather.hitAt(x, y), veil: !!document.querySelector('.atmo .atmo-windveil') };
      }
      return { hit: '' };
    })()`);
    ok('大风：.atmo-windveil 在', windBase.veil === true, JSON.stringify(windBase));
    ok('大风：空白处 hitAt 报 wind', windBase.hit === 'wind', JSON.stringify(windBase));
    const windLeft = await ev(`(function(){
      window.__tap(${windBase.x}, ${windBase.y});
      var a = document.querySelector('.atmo');
      return { snd: window.__snd.slice(), gust: a.classList.contains('is-gust'),
        dir: a.style.getPropertyValue('--gust-x'), arcs: window.__pops('.atmo .atmo-gust') };
    })()`);
    ok('大风：起风也响一声天气音', windLeft.snd.indexOf('wx') >= 0, JSON.stringify(windLeft.snd));
    ok('大风：.atmo 挂上 is-gust', windLeft.gust === true);
    ok('大风：左半屏点 → 风往右（--gust-x 为正）', parseFloat(windLeft.dir) > 0, JSON.stringify(windLeft.dir));
    ok('大风：扫出四道短弧', windLeft.arcs === 4, 'arcs=' + windLeft.arcs);
    await sleep(1150);
    ok('大风：0.9s 后 is-gust 摘掉', (await ev(`!!document.querySelector('.atmo.is-gust')`)) === false);
    ok('大风：短弧自己收干净', (await ev(`window.__pops('.atmo .atmo-gust')`)) === 0);
    const windRight = await ev(`(function(){
      for (var x = 300; x < 390; x += 12) {
        if (!window.__safe(x, 460)) continue;
        window.__tap(x, 460);
        return { x: x, dir: document.querySelector('.atmo').style.getPropertyValue('--gust-x'), snd: window.__snd.slice() };
      }
      return { skip: true };
    })()`);
    if (windRight.skip) ok('大风·反向：右半屏找不到空白（跳过）', true, 'SKIP');
    else {
      ok('大风：右半屏点 → 风往左（--gust-x 为负）', parseFloat(windRight.dir) < 0, JSON.stringify(windRight));
      ok('大风：右半屏也响一声', windRight.snd.indexOf('wx') >= 0);
    }
    await sleep(1050);          /* 上一拍那阵风 0.98s 才收，等干净再按按钮 */
    const windBtn = await ev(`(function(){
      var b = document.querySelector('.cx-fab'), r = b.getBoundingClientRect();
      window.__snd.length = 0;
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerType: 'touch' }));
      return { snd: window.__snd.slice(), gust: document.querySelector('.atmo').classList.contains('is-gust') };
    })()`);
    ok('大风·反向：按按钮不起风', windBtn.snd.indexOf('wx') < 0 && windBtn.gust === false, JSON.stringify(windBtn));

    /* ================= 7. 薄雾：点一下擦开一小块 ================= */
    console.log('\n[7] 薄雾：指尖抹开一块');
    await setWx('fog');
    const fogBase = await ev(`(function(){
      for (var x = 90; x < 340; x += 30) for (var y = 260; y < 700; y += 30) {
        if (window.__safe(x, y)) return { x: x, y: y, hit: XZ.weather.hitAt(x, y), fog: !!document.querySelector('.atmo .atmo-fog') };
      }
      return { hit: '' };
    })()`);
    ok('薄雾：.atmo-fog 在', fogBase.fog === true, JSON.stringify(fogBase));
    ok('薄雾：空白处 hitAt 报 fog', fogBase.hit === 'fog', JSON.stringify(fogBase));
    const fogHit = await ev(`(function(){
      window.__tap(${fogBase.x}, ${fogBase.y});
      return { snd: window.__snd.slice(), pops: window.__pops('.atmo .atmo-wipe') };
    })()`);
    ok('薄雾：点一下响一声', fogHit.snd.indexOf('wx') >= 0, JSON.stringify(fogHit.snd));
    ok('薄雾：冒出 .atmo-wipe', fogHit.pops === 1, 'pops=' + fogHit.pops);
    await sleep(1400);
    ok('薄雾：1.2s 后自收干净', (await ev(`window.__pops('.atmo .atmo-wipe')`)) === 0);

    /* ================= 8. 停 ================= */
    console.log('\n[8] 停：没有图层就没有互动');
    await setWx('none');
    const noneState = await ev(`(function(){
      var w = innerWidth, h = innerHeight;
      window.__snd.length = 0;
      var e = window.__safe(w * .5, h * .6);
      if (e) e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: w * .5, clientY: h * .6, pointerType: 'touch' }));
      return { atmo: !!document.querySelector('.atmo'), hit: XZ.weather.hitAt(w * .5, h * .6),
        snd: window.__snd.slice(), pops: window.__pops('.atmo-pop') + window.__pops('.flake-pop') };
    })()`);
    ok('停档：.atmo 整层撤掉', noneState.atmo === false);
    ok('停档：hitAt 为空', noneState.hit === '', JSON.stringify(noneState.hit));
    ok('停档：按下去不出天气音', noneState.snd.length === 0, JSON.stringify(noneState.snd));
    ok('停档：也没有任何反馈件', noneState.pops === 0, 'pops=' + noneState.pops);

    /* ================= 8b. 只在聊天页 ================= */
    console.log('\n[8b] 天气触屏音只留聊天页');
    await setWx('clear');
    await ev(`XZ.go('cards');true`);
    for (let i = 0; i < 50; i++) {
      if (await ev(`XZ.view === 'cards' && !!document.querySelector('#stage .view.lib')`)) break;
      await sleep(120);
    }
    const offChat = await ev(`(function(){
      var e = window.__safe(215, 500);
      if (!e) return { skip: '找不到空白' };
      window.__tap(215, 500);
      return { view: XZ.view, atmo: !!document.querySelector('.atmo'),
        hit: XZ.weather.hitAt(215, 500), snd: window.__snd.slice(),
        pops: window.__pops('.atmo-pop') };
    })()`);
    if (offChat.skip) ok('别页·反向：找不到空白（跳过）', true, offChat.skip);
    else {
      ok('别页：天气层仍在（不拆背景）', offChat.view === 'cards' && offChat.atmo === true, offChat);
      ok('别页：几何上仍点中天气，但不出声', offChat.hit === 'sun' && offChat.snd.length === 0, JSON.stringify(offChat));
      ok('别页：也不画天气涟漪', offChat.pops === 0, offChat.pops);
    }
    await ev(`XZ.go('home');true`);
    for (let i = 0; i < 50; i++) {
      if (await ev(`XZ.view === 'chuanxun' && !!document.querySelector('#stage .view.cx')`)) break;
      await sleep(120);
    }
    await sweepHello();       /* 路由来回若把公告卡又挂上来，先收掉再点 */
    const backChat = await ev(`(function(){
      /* 回聊天页后 (215,500) 可能正落在一张消息气泡上（winter 的 skip 名单连 .msg 一起让开），
         按那儿本来就不该响。这里按同一份 skip 名单另找一块空白再点。 */
      var skip = 'button,a,input,textarea,select,label,summary,[role="button"],.msg,.msg-row,' +
        '.msg-bubble,.c-row,.drawer-item,.member-pick,.pcard,.sheet-bd,.lib-item';
      var pt = null;
      for (var y = 220; y < 760 && !pt; y += 24) for (var x = 24; x < 406; x += 24) {
        var e0 = document.elementFromPoint(x, y);
        if (!e0 || e0.closest(skip)) continue;
        pt = { x: x, y: y };
        break;
      }
      if (!pt) return { skip: true };
      window.__snd.length = 0;
      var e = document.elementFromPoint(pt.x, pt.y);
      e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, clientX: pt.x, clientY: pt.y, pointerType: 'touch' }));
      return { view: XZ.view, pt: pt, snd: window.__snd.slice(), pops: window.__pops('.atmo-pop') };
    })()`);
    if (backChat.skip) ok('回聊天页：找不到空白（跳过）', true, 'SKIP');
    else ok('回聊天页：天气触屏音恢复', backChat.view === 'chuanxun' && backChat.snd.indexOf('wx') >= 0, JSON.stringify(backChat));

    /* ================= 9. 音闸 ================= */
    console.log('\n[9] 音闸：静音 / 各本账（2026-12-11）');
    const gate = await ev(`(function(){
      XZ.sound.weatherTap = XZ.__oWx;
      XZ.sound.rumble = XZ.__oRumble;
      XZ.season.setWeather('snow');
      var r = {};
      XZ.sound.setMuted(true);
      r.mutedTap = XZ.sound.weatherTap();
      r.mutedRumble = XZ.sound.rumble();
      XZ.sound.setMuted(false);
      r.liveTap = XZ.sound.weatherTap();
      XZ.sound.setCfg('tap', { on: false, wxOn: false, vol: 0 });
      r.tapOffTap = XZ.sound.weatherTap();      /* 按钮音关着/音量为 0/wxOn 关：都不该带走天气互动音 */
      XZ.sound.setCfg('tap', { on: true, wxOn: true, vol: 70 });
      XZ.sound.setCfg('wxTouch', { on: false });
      r.wxTouchOff = XZ.sound.weatherTap();
      XZ.sound.setCfg('wxTouch', { on: true });
      r.key = XZ.sound.tapWeatherKey();
      return r;
    })()`);
    ok('静音：weatherTap() 早退', !gate.mutedTap, JSON.stringify(gate.mutedTap));
    ok('静音：rumble() 也早退', !gate.mutedRumble, JSON.stringify(gate.mutedRumble));
    ok('不静音：weatherTap() 能响', !!gate.liveTap);
    ok('按钮音关着/wxOn 关/音量 0：天气互动音照响（不再连坐）', !!gate.tapOffTap, JSON.stringify(gate.tapOffTap));
    ok('天气互动音自己关着才哑', !gate.wxTouchOff, JSON.stringify(gate.wxTouchOff));
    ok('雪天「随天气」指向 snow', gate.key === 'snow', JSON.stringify(gate.key));

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    try { ws && ws.close(); } catch (e) {}
    chrome.kill();
  }
  console.log('\n通过 ' + pass + ' / 失败 ' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
