/* ===========================================================
   _smoke_wx_bubble.cjs — 天气主题气泡（2026-11-28）
   跑法：python -m http.server 8766，再 node tools/_smoke_wx_bubble.cjs

   带反向对照：
   A 出厂 off / 脏值清洗 / 档位表与 winter.js 对齐；
   B 面板 13 枚 chip，真点 auto→rain→off（点不动即红）；
   C auto 随网站天气换底色与纹理；固定档不随天气（反向）；
   E 面板两枚真气泡预览 + 外框一致（反向：off 不挂属性）；
   F 11 档实测色差达标 + 全档小样真点（反向：旧配色色差不达标、夜里同比例会撞色）；
   D 自定义方案优先（不挂 data-wx-bub）、图片气泡不被染、夜里不叠纹理。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-wxbub-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const VW = 430, VH = 900;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
/* color-mix 的 computed 值是 color(srgb 0..1 …)，不是 rgb(0..255)；按分量比。 */
/* box-shadow 第一层 inset 环的 RGB：白环落在白气泡上＝没框，必须量颜色而不是只量「有没有」。 */
function ringRGB(v) {
  const m = String(v).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  return m ? [+m[1], +m[2], +m[3]] : null;
}
/* 2026-11-28 定稿：默认档整条不带环（白环在灰气泡上也显眼，用户「我的还有墨环」）。
   判据只认**1px 均匀 inset 环**（computed 形如 `rgba(...) 0px 0px 0px 1px inset`），
   别把外阴影 `0 3px 14px rgba(30,40,50,.1)` 的墨色也算成环——那是气泡该有的投影。 */
function isInkRing(v) {
  const m = String(v).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)[^)]*\)\s+0px\s+0px\s+0px\s+1px\s+inset/);
  return !!m && +m[1] < 200 && +m[2] < 200 && +m[3] < 200;
}
/* 有没有「任何」1px 均匀 inset 环（含纯白环）：默认档要求连白环都没有。 */
function hasAnyRing(v) {
  return /rgba?\([^)]*\)\s+0px\s+0px\s+0px\s+1px\s+inset/.test(String(v));
}
function srgb(v, r, g, b) {
  const m = String(v).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  return !!m && [r, g, b].every((x, i) => Math.abs(Number(m[i + 1]) * 255 - x) < 1);
}
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });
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
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const mid = ++id; waits.set(mid, res);
      ws.send(JSON.stringify({ id: mid, method, params: params || {} }));
    });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const realClick = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('元素不在了：' + sel);
      const hitInfo = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});var r=e.getBoundingClientRect();
        var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        return {hit:!!(t&&(t===e||e.contains(t))), at:t?(t.tagName+'.'+(t.className||'')):'null',
          top:Math.round(r.top), left:Math.round(r.left), w:Math.round(r.width), h:Math.round(r.height),
          bdTop:Math.round((document.querySelector('.sheet-bd')||{scrollTop:-1}).scrollTop),
          vh:window.innerHeight}})()`);
      const hit = hitInfo && hitInfo.hit;
      ok('真点命中 ' + sel, hit === true, hit ? null : JSON.stringify(hitInfo));
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await sleep(260);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let tok = '';
    const nav = async () => {
      tok = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ms=' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
        if (ready) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();
    await ev(`localStorage.clear(); 1`);
    await nav();
    /* 公告层会吃真点 */
    await ev(`(function(){var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn,button');if(b)b.click();else c.remove();}return 1;})()`);
    await sleep(150);
    /* 开屏的 .boot-glass 画布也会吃真点（2026-12-01 装扮页拉长后暴露）：
       先让开屏退场，再等画布真的不在 DOM 里，别拿命中测试去赌时序。 */
    await ev(`(function(){try{XZ.splash&&XZ.splash.hide&&XZ.splash.hide(true)}catch(e){}return 1})()`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!document.querySelector('.boot-glass')`).catch(() => false)) break;
      await sleep(100);
    }
    await ev(`(function(){var b=document.querySelector('#boot');if(b&&b.parentNode)b.parentNode.removeChild(b);return 1})()`);
    await sleep(200);
    /* 公告卡（v237 起不点不关）会盖住面板中段，真点全落在 .hello-note 上：
       轮询等它出现再点「确认进入」（卡是开屏退场之后才创建的，早点点会扑空）。 */
    for (let i = 0; i < 60; i++) {
      const card = await ev(`(function(){var k=document.querySelector('.hello-ok');if(!k)return 0;k.click();return 1})()`).catch(() => 0);
      if (card) break;
      await sleep(150);
    }
    await sleep(450);
    await ev(`(function(){var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1})()`);

    console.log('\n— A 出厂 / 档位表 —');
    const types = await ev(`({ wx: XZ.WX_BUB_TYPES, weather: XZ.weather.types })`);
    ok('A1 档位表＝off+auto+11 档，与 winter.js 对齐',
      types && types.wx.length === 13 && types.wx.slice(2).join(',') === types.weather.join(','), JSON.stringify(types));
    const fresh = await ev(`({ wx: XZ.decoOf('c0').bub.wx, attr: document.querySelector('.cx').getAttribute('data-wx-bub') })`);
    ok('A2 出厂 off，聊天页不挂 data-wx-bub（老档外观不变）', fresh && fresh.wx === 'off' && fresh.attr === null, JSON.stringify(fresh));
    const dirty = await ev(`(function(){ XZ.decoOf('c0').bub.wx='bogus'; return XZ.decoOf('c0').bub.wx; })()`);
    ok('A3 反向：脏值洗回 off', dirty === 'off', 'wx=' + dirty);
    await ev(`XZ.weather.setWeather('rain'); 1`);
    await sleep(200);

    console.log('\n— B 面板（真点） —');
    await ev(`XZ.openDecoPanel(); 1`);
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('#dkBubWx')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`(function(){var b=document.querySelector('#dkWrap .pg-tab[data-pseg="bub"]')||document.querySelector('.dk-tab[data-tab="bub"]');if(b)b.click();return 1;})()`);
    await sleep(250);
    const chips = await ev(`(function(){var n=[].map.call(document.querySelectorAll('#dkBubWx .dk-chip'),function(e){return e.dataset.wx;});return {n:n.length,has:n.indexOf('auto')>=0&&n.indexOf('rain')>=0&&n.indexOf('off')>=0,cur:document.querySelector('#dkBubCur').textContent};})()`);
    ok('B4 气泡页有 13 枚天气 chip（不用/随天气/11 档）', chips && chips.n === 13 && chips.has, JSON.stringify(chips));

    await realClick('#dkBubWx .dk-chip[data-wx="auto"]');
    const auto = await ev(`({ wx:XZ.decoOf('c0').bub.wx, attr:document.querySelector('.cx').getAttribute('data-wx-bub'), sel:document.querySelector('#dkBubWx .dk-chip[data-wx="auto"]').classList.contains('sel') })`);
    ok('B5 真点「随天气」＝落账 auto + .cx 挂 auto + chip 选中', auto && auto.wx === 'auto' && auto.attr === 'auto' && auto.sel, JSON.stringify(auto));

    await realClick('#dkBubWx .dk-chip[data-wx="rain"]');
    const fixed = await ev(`({ wx:XZ.decoOf('c0').bub.wx, attr:document.querySelector('.cx').getAttribute('data-wx-bub') })`);
    ok('B6 真点「雨」＝固定 rain', fixed && fixed.wx === 'rain' && fixed.attr === 'rain', JSON.stringify(fixed));

    console.log('\n— C CSS 联动 / 反向对照 —');
    /* 探针气泡挂在 .cx 里，走真样式选择器；不依赖聊天记录形状 */
    await ev(`(function(){var cx=document.querySelector('.view.cx');var w=document.createElement('div');w.className='msg msg-in';w.innerHTML='<div class="msg-bubble" id="wxProbe">天气</div>';cx.appendChild(w);var p=document.createElement('div');p.className='msg msg-in';p.innerHTML='<div class="msg-bubble pic" id="wxPicProbe">图</div>';cx.appendChild(p);return 1;})()`);
    const rainStyle = await ev(`(function(){var s=getComputedStyle(document.getElementById('wxProbe'));return {bg:s.backgroundColor,img:s.backgroundImage};})()`);
    ok('C7 雨档：底色换成冷灰蓝 + 雨滴纹理上墙', rainStyle && srgb(rainStyle.bg, 216, 230, 241) && rainStyle.img.indexOf('wxbub/rain.png') >= 0, JSON.stringify(rainStyle));
    ok('C8 反向：图片气泡不被天气纹理染', await ev(`getComputedStyle(document.getElementById('wxPicProbe')).backgroundImage.indexOf('wxbub/') < 0`) === true);

    /* 固定 rain 时把网站天气切到 snow：气泡不许跟着变 */
    await ev(`XZ.weather.setWeather('snow'); 1`); await sleep(260);
    const stillRain = await ev(`(function(){var s=getComputedStyle(document.getElementById('wxProbe'));return {bg:s.backgroundColor,img:s.backgroundImage,wx:XZ.weather.weather()};})()`);
    ok('C9 反向：固定 rain 档不随网站天气变', stillRain && stillRain.wx === 'snow' && srgb(stillRain.bg, 216, 230, 241) && stillRain.img.indexOf('rain.png') >= 0, JSON.stringify(stillRain));

    await realClick('#dkBubWx .dk-chip[data-wx="auto"]');
    const snowStyle = await ev(`(function(){var s=getComputedStyle(document.getElementById('wxProbe'));return {bg:s.backgroundColor,img:s.backgroundImage,attr:document.querySelector('.cx').getAttribute('data-wx-bub')};})()`);
    ok('C10 auto + 网站雪天＝霜白气泡 + 霜晶纹理（不用重画 DOM）',
      snowStyle && snowStyle.attr === 'auto' && srgb(snowStyle.bg, 255, 255, 255) && snowStyle.img.indexOf('snow.png') >= 0, JSON.stringify(snowStyle));

    await ev(`XZ.weather.setWeather('storm'); 1`); await sleep(260);
    const stormStyle = await ev(`(function(){var s=getComputedStyle(document.getElementById('wxProbe'));return {bg:s.backgroundColor,img:s.backgroundImage};})()`);
    ok('C11 auto 切雷雨＝深靛灰 + 云光纹理', stormStyle && srgb(stormStyle.bg, 70, 84, 95) && stormStyle.img.indexOf('cloud.png') >= 0, JSON.stringify(stormStyle));

    await realClick('#dkBubWx .dk-chip[data-wx="off"]');
    const offStyle = await ev(`(function(){var s=getComputedStyle(document.getElementById('wxProbe'));return {wx:XZ.decoOf('c0').bub.wx,attr:document.querySelector('.cx').getAttribute('data-wx-bub'),img:s.backgroundImage};})()`);
    ok('C12 反向：点「不用」＝属性摘掉、纹理撤净（回色板）',
      offStyle && offStyle.wx === 'off' && offStyle.attr === null && offStyle.img.indexOf('wxbub/') < 0, JSON.stringify(offStyle));

    console.log('\n— E 面板实时预览（真点 + 反向对照） —');
    const prev = await ev(`(function(){var st=document.getElementById('dkWxPrevStage');var hd=document.querySelector('.dk-wxprev-hd');
      return {has:!!st,bubbles:st?st.querySelectorAll('.msg-bubble').length:0,hd:hd?hd.textContent:''};})()`);
    ok('E16 气泡页有实时预览框，里面两枚真气泡', prev && prev.has && prev.bubbles === 2 && prev.hd.indexOf('气泡长这样') >= 0, JSON.stringify(prev));

    /* 反向对照 1：点「不用」→ 预览容器不许挂 data-wx-bub，也不许有天气纹理 */
    await realClick('#dkBubWx .dk-chip[data-wx="off"]');
    const pvOff = await ev(`(function(){var st=document.getElementById('dkWxPrevStage');var s=getComputedStyle(st.querySelector('.msg-bubble'));
      return {attr:st.getAttribute('data-wx-bub'),img:s.backgroundImage,tip:document.getElementById('dkWxPrevTip').textContent};})()`);
    ok('E17 反向：预览点「不用」＝回色板原样、纹理撤净',
      pvOff && pvOff.attr === null && pvOff.img.indexOf('wxbub/') < 0 && pvOff.tip.indexOf('色板') >= 0, JSON.stringify(pvOff));
    /* 外框一致（2026-11-28 用户实报）：off 档两枚气泡必须吃同一套外框阴影，
       别让预览里「白的有框、灰的没框」。2026-12-24：默认开透明玻璃后气泡阴影走
       v491 玻璃那套（--shadow-1 + 顶部高光 inset），不再要求旧霜光 16px。 */
    const pvFrame = await ev(`(function(){var st=document.getElementById('dkWxPrevStage');
      var a=getComputedStyle(st.querySelector('.msg-in .msg-bubble')).boxShadow;
      var b=getComputedStyle(st.querySelector('.msg-out .msg-bubble')).boxShadow;
      return {a:a,b:b,frost:a.length>10&&a.indexOf('inset')>=0};})()`);
    ok('E17b off 档两枚气泡外框一致，且都在（阴影没被抹掉）',
      pvFrame && pvFrame.a === pvFrame.b && pvFrame.frost, JSON.stringify(pvFrame));
    /* 2026-11-28 最终定稿：默认档两枚都不画 1px 环（白环在灰气泡上也显眼）。 */
    ok('E17c off 档两枚气泡都没有 1px 环（不画描边）',
      !hasAnyRing(pvFrame.a) && !hasAnyRing(pvFrame.b), pvFrame.a);
    await ev(`(function(){var s=document.createElement('style');s.id='wxInkRing';
      s.textContent='#dkWxPrevStage .msg-bubble{box-shadow:inset 0 0 0 1px rgba(48,58,64,.28)!important}';
      document.head.appendChild(s);return 1;})()`);
    const pvInk = hasAnyRing(await ev(`getComputedStyle(document.querySelector('#dkWxPrevStage .msg-in .msg-bubble')).boxShadow`));
    ok('E17d 反向：注入 1px 环必须被抓到（量具不是空转）', pvInk === true);
    await ev(`document.getElementById('wxInkRing').remove(); 1`);
    await ev(`(function(){var s=document.createElement('style');s.id='wxWhiteRing';
      s.textContent='#dkWxPrevStage .msg-bubble{box-shadow:inset 0 0 0 1px rgba(255,255,255,.55)!important}';
      document.head.appendChild(s);return 1;})()`);
    const pvWhite = hasAnyRing(await ev(`getComputedStyle(document.querySelector('#dkWxPrevStage .msg-in .msg-bubble')).boxShadow`));
    ok('E17e 反向：纯白环同样算「有环」，必须被抓到', pvWhite === true);
    await ev(`document.getElementById('wxWhiteRing').remove(); 1`);

    /* 真点固定「雨」→ 预览当场换冷灰蓝 + 雨滴纹理，不等重画 */
    await realClick('#dkBubWx .dk-chip[data-wx="rain"]');
    const pvRain = await ev(`(function(){var st=document.getElementById('dkWxPrevStage');var s=getComputedStyle(st.querySelector('.msg-bubble'));
      return {attr:st.getAttribute('data-wx-bub'),bg:s.backgroundColor,img:s.backgroundImage,tip:document.getElementById('dkWxPrevTip').textContent};})()`);
    ok('E18 真点「雨」＝预览当场冷灰蓝 + 雨滴纹理',
      pvRain && pvRain.attr === 'rain' && srgb(pvRain.bg, 216, 230, 241) && pvRain.img.indexOf('wxbub/rain.png') >= 0 && pvRain.tip.indexOf('雨') >= 0, JSON.stringify(pvRain));

    /* 反向对照 2：固定档不随网站天气变；再用 auto 验证随天气变 */
    await ev(`XZ.weather.setWeather('storm'); 1`); await sleep(280);
    const pvStill = await ev(`(function(){var st=document.getElementById('dkWxPrevStage');var s=getComputedStyle(st.querySelector('.msg-bubble'));
      return {bg:s.backgroundColor,wx:XZ.weather.weather()};})()`);
    ok('E19 反向：固定 rain 的预览不随网站天气变',
      pvStill && pvStill.wx === 'storm' && srgb(pvStill.bg, 216, 230, 241), JSON.stringify(pvStill));
    await realClick('#dkBubWx .dk-chip[data-wx="auto"]');
    await ev(`XZ.weather.setWeather('storm'); 1`); await sleep(280);
    const pvAuto = await ev(`(function(){var st=document.getElementById('dkWxPrevStage');var s=getComputedStyle(st.querySelector('.msg-bubble'));
      return {attr:st.getAttribute('data-wx-bub'),bg:s.backgroundColor,tip:document.getElementById('dkWxPrevTip').textContent};})()`);
    ok('E20 真点「随天气」＝预览跟着网站雷雨变深靛灰（文案也跟）',
      pvAuto && pvAuto.attr === 'auto' && srgb(pvAuto.bg, 70, 84, 95) && pvAuto.tip.indexOf('雷雨') >= 0, JSON.stringify(pvAuto));

    console.log('\n— F 配色辨识度 / 全档小样 —');
    /* 量「真正渲染出来的颜色」，不是读源码：11 档各挂一枚探针到 .cx[data-wx-bub]。 */
    await ev(`(function(){var h=document.createElement('div');h.id='wxPaletteHost';
      XZ.WX_BUB_TYPES.slice(2).forEach(function(k){var cx=document.createElement('div');
        cx.className='cx';cx.setAttribute('data-wx-bub',k);
        cx.innerHTML='<div class="msg msg-in"><div class="msg-bubble">TA</div></div>' +
          '<div class="msg msg-out"><div class="msg-bubble">我</div></div>';h.appendChild(cx);});
      document.body.appendChild(h);return 1;})()`);
    const pal = await ev(`(function(){return [].map.call(document.querySelectorAll('#wxPaletteHost .cx'),function(cx){
      return {k:cx.getAttribute('data-wx-bub'),
        a:getComputedStyle(cx.querySelector('.msg-in .msg-bubble')).backgroundColor,
        b:getComputedStyle(cx.querySelector('.msg-out .msg-bubble')).backgroundColor};});})()`);
    const rgbOf = (v) => {
      const m = String(v).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
      return m ? [+m[1] * 255, +m[2] * 255, +m[3] * 255] : null;
    };
    const dist = (a, b) => (a && b) ? a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) : -1;
    let minAdj = 1e9, minPair = '', minTa = 1e9;
    for (let i = 0; i < pal.length; i++) {
      const d = dist(rgbOf(pal[i].a), rgbOf(pal[i].b));
      if (d < minTa) minTa = d;
      if (i) {
        const adj = dist(rgbOf(pal[i - 1].a), rgbOf(pal[i].a));
        if (adj < minAdj) { minAdj = adj; minPair = pal[i - 1].k + '<->' + pal[i].k; }
      }
    }
    ok('F21 11 档相邻底色实测色差 ≥20（旧版只有 1~5）', minAdj >= 20, 'min=' + minAdj + ' ' + minPair);
    ok('F22 TA/我两枚色差 ≥40（层级回来了）', minTa >= 40, 'min=' + minTa);

    /* 反向对照：同样量法，把旧配色的 none/小雪写进内联变量，必须量出撞色。 */
    await ev(`(function(){var h=document.createElement('div');h.id='wxOldHost';
      ['none','flake'].forEach(function(k,i){var cx=document.createElement('div');
        cx.className='cx';cx.setAttribute('data-wx-bub',k);
        cx.style.setProperty('--wxb-a',i?'#fbfcfd':'#fcfcfc');
        cx.innerHTML='<div class="msg msg-in"><div class="msg-bubble">旧</div></div>';h.appendChild(cx);});
      document.body.appendChild(h);return 1;})()`);
    const oldPair = await ev(`(function(){return [].map.call(document.querySelectorAll('#wxOldHost .cx'),function(cx){
      return getComputedStyle(cx.querySelector('.msg-bubble')).backgroundColor;});})()`);
    const oldDist = dist(rgbOf(oldPair[0]), rgbOf(oldPair[1]));
    ok('F23 反向：旧配色同样量法＝撞色（≤10，证明量具不是空转）', oldDist >= 0 && oldDist <= 10, 'old=' + oldDist);

    /* 夜间分档：雪 36% / 小雪 24%，夜里也看得出；旧版一律 17% 会撞。 */
    const nightPair = await ev(`(function(){var root=document.documentElement,old=root.getAttribute('data-theme');
      root.setAttribute('data-theme','night');
      var g=function(k){var cx=document.querySelector('#wxPaletteHost .cx[data-wx-bub="'+k+'"]');
        return getComputedStyle(cx.querySelector('.msg-in .msg-bubble')).backgroundColor;};
      var now={snow:g('snow'),flake:g('flake')};
      [['snow','#ffffff'],['flake','#eef2f5']].forEach(function(p){
        var cx=document.querySelector('#wxPaletteHost .cx[data-wx-bub="'+p[0]+'"]');
        cx.style.setProperty('--wxb-a',p[1]);cx.style.setProperty('--wxb-na','17%');});
      var oldSame={snow:g('snow'),flake:g('flake')};
      if(old===null)root.removeAttribute('data-theme');else root.setAttribute('data-theme',old);
      return {now:now,old:oldSame};})()`);
    ok('F24 夜间分档：雪/小雪混色比例不同，夜里切档看得见',
      dist(rgbOf(nightPair.now.snow), rgbOf(nightPair.now.flake)) >= 25,
      'now=' + dist(rgbOf(nightPair.now.snow), rgbOf(nightPair.now.flake)));
    ok('F25 反向：夜里若退回一律 17%＝两档撞色',
      dist(rgbOf(nightPair.old.snow), rgbOf(nightPair.old.flake)) <= 10,
      'old=' + dist(rgbOf(nightPair.old.snow), rgbOf(nightPair.old.flake)));
    await ev(`(function(){['snow','flake'].forEach(function(k){var cx=document.querySelector('#wxPaletteHost .cx[data-wx-bub="'+k+'"]');
      cx.style.removeProperty('--wxb-a');cx.style.removeProperty('--wxb-na');});
      document.getElementById('wxOldHost').remove();return 1;})()`);

    const strip = await ev(`(function(){var s=document.getElementById('dkWxStrip');var sw=[].slice.call(s.querySelectorAll('.dk-wxsw'));
      return {n:sw.length,attrs:sw.map(function(x){return x.querySelector('.cx').getAttribute('data-wx-bub');}),
        uniq:new Set(sw.map(function(x){return getComputedStyle(x.querySelector('.msg-bubble')).backgroundColor;})).size};})()`);
    ok('F26 十一档小样：11 枚真气泡、档位齐全、颜色各不相同',
      strip && strip.n === 11 && strip.attrs.join(',') === pal.map(p => p.k).join(',') && strip.uniq >= 11, JSON.stringify(strip));

    await realClick('#dkWxStrip .dk-wxsw[data-wx="storm"]');
    const picked = await ev(`({wx:XZ.decoOf('c0').bub.wx,stage:document.getElementById('dkWxPrevStage').getAttribute('data-wx-bub'),
      sw:document.querySelector('#dkWxStrip .dk-wxsw[data-wx="storm"]').classList.contains('sel'),
      chip:document.querySelector('#dkBubWx .dk-chip[data-wx="storm"]').classList.contains('sel')})`);
    ok('F27 真点小样「雷雨」＝落账＋预览换档＋两处选中态同步',
      picked && picked.wx === 'storm' && picked.stage === 'storm' && picked.sw && picked.chip, JSON.stringify(picked));
    await realClick('#dkBubWx .dk-chip[data-wx="off"]');
    const noSel = await ev(`document.querySelectorAll('#dkWxStrip .dk-wxsw.sel').length`);
    ok('F28 反向：点「不用」＝小样选中态全清（auto/off 不冒充固定档）', noSel === 0, 'sel=' + noSel);

    /* 2026-11-28 最终定稿：无天气（none）档＝默认气泡，连环都不画。 */
    await ev(`XZ.decoOf('c0').bub.wx='none';XZ.touch();1`); await sleep(280);
    const noneShadow = await ev(`getComputedStyle(document.getElementById('wxProbe')).boxShadow`);
    ok('F29 「无天气」档白气泡没有 1px 环（不画描边）',
      !hasAnyRing(noneShadow), noneShadow);
    await ev(`(function(){var s=document.createElement('style');s.id='wxInkRing2';
      s.textContent='.cx[data-wx-bub] .msg-bubble{box-shadow:inset 0 0 0 1px rgba(48,58,64,.28)!important}';
      document.head.appendChild(s);return 1;})()`);
    const inkNone = hasAnyRing(await ev(`getComputedStyle(document.getElementById('wxProbe')).boxShadow`));
    ok('F30 反向：无天气档注入 1px 环必须被抓到', inkNone === true);
    await ev(`document.getElementById('wxInkRing2').remove(); 1`);
    await ev(`(function(){var s=document.createElement('style');s.id='wxWhiteRing2';
      s.textContent='.cx[data-wx-bub] .msg-bubble{box-shadow:inset 0 0 0 1px rgba(255,255,255,.55)!important}';
      document.head.appendChild(s);return 1;})()`);
    const whiteNone = hasAnyRing(await ev(`getComputedStyle(document.getElementById('wxProbe')).boxShadow`));
    ok('F31 反向：无天气档注入纯白环也必须被抓到', whiteNone === true);
    await ev(`document.getElementById('wxWhiteRing2').remove(); 1`);
    await ev(`document.getElementById('wxPaletteHost').remove(); 1`);

    console.log('\n— D 边界 —');
    await realClick('#dkBubWx .dk-chip[data-wx="rain"]');
    await ev(`(function(){return XZ.decoBubAdd('c0','测试方案','.msg-bubble{background:#123456}').then(function(){return XZ.decoUse('c0','bub',0);});})()`);
    await sleep(300);
    const scheme = await ev(`({ at:XZ.decoOf('c0').bub.at, attr:document.querySelector('.cx').getAttribute('data-wx-bub'),
      prevAttr:document.getElementById('dkWxPrevStage').getAttribute('data-wx-bub'),
      prevTip:document.getElementById('dkWxPrevTip').textContent })`);
    ok('D13 自定义 CSS 方案在用时不挂 data-wx-bub（方案盖过天气），预览也露方案',
      scheme && scheme.at === 0 && scheme.attr === null && scheme.prevAttr === null && scheme.prevTip.indexOf('方案') >= 0, JSON.stringify(scheme));
    /* 2026-12-04（用户：「系统自带的气泡和用户上传的有毛关系」）：方案在用时天气块整闸收掉 */
    const gated = await ev(`({ wx:document.getElementById('dkBubWx'), strip:document.getElementById('dkWxStrip'),
      note:(document.querySelector('.dk-wx-gated')||{}).textContent||'' })`);
    ok('D13b 方案在用时＝天气胶囊与十一档小样都不渲染，只留一行说明',
      gated && !gated.wx && !gated.strip && gated.note.indexOf('天气主题') >= 0 && gated.note.indexOf('方案') >= 0, JSON.stringify(gated));
    await ev(`XZ.decoUse('c0','bub',-1); 1`); await sleep(280);
    const ungated = await ev(`({ wx:document.querySelectorAll('#dkBubWx .dk-chip').length,
      strip:document.querySelectorAll('#dkWxStrip .dk-wxsw').length, note:!!document.querySelector('.dk-wx-gated') })`);
    ok('D13c 停用方案（回色板）＝天气块整块回来（13 胶囊＋11 小样，说明行撤）',
      ungated && ungated.wx === 13 && ungated.strip === 11 && !ungated.note, JSON.stringify(ungated));

    /* 夜里不叠纹理（白纹在深底上会变贴纸） */
    await ev(`(function(){document.documentElement.setAttribute('data-theme','night');return 1;})()`);
    await sleep(150);
    const night = await ev(`getComputedStyle(document.getElementById('wxProbe')).backgroundImage`);
    ok('D14 夜里不叠 CC0 纹理（反向：白天叠）', String(night).indexOf('wxbub/') < 0, String(night).slice(0, 80));

    /* 刷新后天气主题还在（data.deco 白名单） */
    await ev(`(function(){XZ.decoOf('c0').bub.wx='clear';XZ.flush();return 1;})()`);
    await nav();
    const kept = await ev(`({ wx:XZ.decoOf('c0').bub.wx, attr:document.querySelector('.cx').getAttribute('data-wx-bub') })`);
    ok('D15 刷新后天气主题还在', kept && kept.wx === 'clear' && kept.attr === 'clear', JSON.stringify(kept));

    console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
    if (fail) process.exitCode = 1;
  } catch (e) {
    console.error('量具出错：' + (e && e.stack || e));
    process.exitCode = 1;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
})();
