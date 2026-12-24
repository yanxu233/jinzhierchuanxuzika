/* ===========================================================
   _smoke_snow_theme.cjs — 雪天聊天页：窗外的霜林 ＋ 霜玻璃气泡（2026-11-21）
   跑法：node tools/_smoke_snow_theme.cjs   （自带 server，端口 8790）

   用户口径：「如果要把页面主题设计为下雪，没有设计任何背景和气泡。
   至少要类似图上这种参考图里的气泡氛围。而且初始的默认气泡太丑了。」

   看六件事：
     A 原样主题：聊天页没有背景图、气泡没有霜玻璃、日期没有小雪花；
     B 雪天主题（昼）：⚠ 2026-11-28 用户口径「把聊天页面默认的背景图片删掉」——
       出厂那张霜枝底（chat-snow.webp）与配套雾层/雪地层整段退场，
       雪主题只剩霜玻璃气泡、日期两侧雪花、顶栏浮钮霜边；图片气泡与头像不跟着染。
       ⚠ 带反向对照：临时注入旧铺图规则后必须当场量到图，撤掉又回 none——
         否则「没有背景图」可能是量具空转。
       ⚠ 气泡角上那枚雪花 2026-11-22 按用户口径退场（「把默认气泡上的雪花删掉」），
         这一节改成反向对照：气泡 ::after 不许再有 snowflake 遮罩。
       ⚠ 这一节天气是 none——主题（data-skin）与天气（data-season）已经解耦；
     C 雪天主题（夜）：夜里也不许冒出 chat-snow-night.webp、气泡那圈白边退到 ≤0.12；
     D 边界：出厂图退场不能误伤用户自己的图——挂上 --cx-img 仍要能铺；
       用户在聊天美化里自选的气泡色仍然作数（只被调成半透，色相没被换掉）；
     E 切回原样，背景与模糊一起撤干净（只改一枚属性，不重画页面）；
     F 面板入口：聊天美化 → 页 →「页面主题」两档，点了当场生效并落盘。
   顺带截两张到 _shots/_snow_theme_{day,night}.png。就这两张，别再多截。
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_SRV = 8790;
const BASE = 'http://127.0.0.1:' + PORT_SRV + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-snowtheme-' + Date.now());
const OUT = path.join(ROOT, '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
/* 颜色解析：可能拿到 hex、rgb()/rgba()、也可能是 color(srgb r g b / a)（0~1 浮点）。 */
function alphaOf(s) {
  s = String(s || '');
  let m = s.match(/\/\s*([0-9.]+)\s*\)/);
  if (m) return parseFloat(m[1]);
  m = s.match(/rgba\([^)]*,\s*([0-9.]+)\s*\)/);
  return m ? parseFloat(m[1]) : 1;
}
function rgbOf(s) {
  s = String(s || '').trim();
  let m = s.match(/^#([0-9a-f]{6})$/i);
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  m = s.match(/color\(srgb\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)/);
  if (m) return [Math.round(+m[1] * 255), Math.round(+m[2] * 255), Math.round(+m[3] * 255)];
  m = s.match(/([0-9]{1,3})\D+([0-9]{1,3})\D+([0-9]{1,3})/);
  return m ? [+m[1], +m[2], +m[3]] : null;
}
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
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
  const errors = [];
  const server = spawn('python', ['-m', 'http.server', String(PORT_SRV), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; }
      catch (e) { await sleep(150); }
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
    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      if (m.method === 'Runtime.consoleAPICalled' && m.params && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 120));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      await ev(`(function(){var t=document.querySelectorAll('.toast,.hello');for(var i=0;i<t.length;i++)t[i].remove();return true})()`);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      try {
        if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
        console.log('  → _shots/' + name);
      } catch (e) { console.log('  (截图没存上 ' + name + '：' + e.message + ')'); }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });

    const nav = async () => {
      const token = String(Date.now());
      await send('Page.navigate', { url: BASE + '?_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(500); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };

    await nav();
    await ev(`(function(){try{XZ.splash.hide();}catch(e){}var b=document.getElementById('boot');if(b)b.remove();return 1})()`);
    /* 一版文字气泡（TA／我）＋ 一颗图片气泡（用真 class，验「不跟着染」） */
    await ev(`(function(){
      try{
        var cid='c0', c=XZ.contact(cid); c.name='言序';
        XZ.data.chats[cid]={msgs:[
          {id:'m1',from:'ta',text:'又下雪了',t:Date.now()-120000,kind:'text'},
          {id:'m2',from:'me',text:'你还会看雪吗',t:Date.now()-60000,kind:'text'}
        ]};
        XZ.save(); document.dispatchEvent(new CustomEvent('xz:data'));
        return 1;
      }catch(e){ return 'ERR '+e.message; }
    })()`);
    await sleep(500);

    const setWx = async (w) => { await ev(`XZ.weather.setWeather(${JSON.stringify(w)})`); await sleep(450); };
    const night = async (on) => {
      const cur = await ev(`document.documentElement.getAttribute('data-theme')==='night'`);
      if (cur !== on) { await ev(`XZ.toggleNight()`); await sleep(450); }
    };

    const bubble = `document.querySelector('.msg.msg-in .msg-bubble')`;
    const outBub = `document.querySelector('.msg.msg-out .msg-bubble')`;
    const viewBg = `getComputedStyle(document.querySelector('.view.cx > .cx-wall')).backgroundImage`;
    const bf = (sel) => `getComputedStyle(${sel}).backdropFilter || getComputedStyle(${sel}).webkitBackdropFilter`;
    const chipMask = `getComputedStyle(document.querySelector('.chat-day span'),'::before').maskImage || getComputedStyle(document.querySelector('.chat-day span'),'::before').webkitMaskImage`;
    const avaStyle = (sel) => `(function(){
      var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'missing';
      var s=getComputedStyle(e);
      return [s.boxShadow,s.backgroundColor,s.borderTopWidth,s.borderTopColor,s.borderRadius,s.outline,s.filter,s.backdropFilter].join('|');
    })()`;

    console.log('\nA 原样主题：不许有雪景与霜玻璃');
    await night(false);
    await ev(`XZ.skinSet('plain')`);
    await ev(`XZ.glassSet({ on: false })`); await sleep(200);
    await setWx('none');
    const plainMavDay = String(await ev(avaStyle('.mav')));
    const plainTopAvaDay = String(await ev(avaStyle('.cx-ava')));
    ok('data-skin 落到 plain', (await ev(`document.documentElement.getAttribute('data-skin')`)) === 'plain');
    ok('聊天页没有背景图', (await ev(viewBg)) === 'none', await ev(viewBg));
    ok('气泡没有 backdrop-filter', (await ev(bf(bubble))) === 'none', await ev(bf(bubble)));
    ok('日期那枚没有雪花遮罩', !String(await ev(chipMask)).includes('snowflake'), String(await ev(chipMask)).slice(0, 40));
    /* 出厂缺键时是雪天（settings.skin 没存过） */
    ok('出厂缺键＝雪天', (await ev(`(function(){var had=('skin' in XZ.data.settings); var old=XZ.data.settings.skin; delete XZ.data.settings.skin; var v=XZ.skinOf(); if(had) XZ.data.settings.skin=old; else delete XZ.data.settings.skin; return v})()`)) === 'snow');

    console.log('\nB 雪天主题（昼）：霜林 + 霜玻璃气泡（跟天气解耦）');
    await ev(`XZ.glassSet({ on: true })`); await sleep(200);
    await ev(`XZ.skinSet('snow')`);
    await sleep(250);
    const snowMavDay = String(await ev(avaStyle('.mav')));
    const snowTopAvaDay = String(await ev(avaStyle('.cx-ava')));
    ok('雪天不改变消息头像外观', snowMavDay === plainMavDay, snowMavDay.slice(0, 90));
    ok('雪天不改变顶栏头像外观', snowTopAvaDay === plainTopAvaDay, snowTopAvaDay.slice(0, 90));
    ok('data-skin 落到 snow', (await ev(`document.documentElement.getAttribute('data-skin')`)) === 'snow');
    ok('天气仍是 none（主题不等天气）', (await ev(`document.documentElement.getAttribute('data-weather')`)) === 'none');
    const bgDay = String(await ev(viewBg));
    ok('雪天主题默认没有背景图片（出厂图已退场）', bgDay === 'none', bgDay.slice(0, 90));
    ok('雾层与雪地层也撤净（不留半截白雾挂在纯色底上）',
      !String(await ev(`getComputedStyle(document.querySelector('.view.cx'),'::before').backgroundImage`)).includes('gradient') &&
      !String(await ev(`getComputedStyle(document.querySelector('.view.cx'),'::after').backgroundImage`)).includes('gradient'));
    /* 反向对照：把旧铺图规则临时注入回来，必须当场量到那张图；撤掉又回 none。
       没有这一条，「none」可能只是选择器写错导致整段 CSS 没生效（量具空转）。 */
    const rev = JSON.parse(await ev(`(function(){
      var s=document.createElement('style'); s.id='xzOldBgProbe';
      s.textContent='html[data-skin="snow"] .view.cx > .cx-wall{background-image:url("/assets/winter/chat-snow.webp")!important}';
      document.head.appendChild(s);
      var withRule=getComputedStyle(document.querySelector('.view.cx > .cx-wall')).backgroundImage;
      s.remove();
      var without=getComputedStyle(document.querySelector('.view.cx > .cx-wall')).backgroundImage;
      return JSON.stringify({withRule:withRule,without:without});
    })()`));
    ok('反向对照：旧铺图规则一注入就量到图', rev.withRule.includes('chat-snow.webp'), rev.withRule.slice(0, 80));
    ok('反向对照：撤掉规则立刻回 none', rev.without === 'none', rev.without.slice(0, 80));
    /* Chrome 现在把 color-mix 的结果写成 color(srgb 1 1 1 / .76)，不是 rgba()——
       别拿 rgba 的正则去认，认 alpha 就行。 */
    const dayColor = String(await ev(`getComputedStyle(${bubble}).backgroundColor`));
    const dayA = alphaOf(dayColor);
    ok('气泡半透（color-mix 生效，alpha < 1）', dayA > 0 && dayA < 1, dayColor);
    ok('气泡带 backdrop-filter 模糊', String(await ev(bf(bubble))).includes('blur('), await ev(bf(bubble)));
    /* 2026-11-22 用户口径「把默认气泡上的雪花删掉」：角上那枚不再挂，反向对照钉住。 */
    ok('气泡角上不再挂雪花（::after 无遮罩）',
      !String(await ev(`getComputedStyle(${bubble},'::after').maskImage || getComputedStyle(${bubble},'::after').webkitMaskImage`)).includes('snowflake-ornate'));
    ok('日期两侧挂雪花',
      String(await ev(chipMask)).includes('snowflake-ornate'), String(await ev(chipMask)).slice(0, 60));
    ok('我那侧也走霜玻璃', String(await ev(bf(outBub))).includes('blur('));
    /* 顶栏那几枚也吃到霜边（「可以切换不同的顶部栏和底部栏 UI 美化」里的顶栏那一半）。
       box-shadow 有 160ms 过渡，切档后等落定再量，避免读到透明中间帧。 */
    await sleep(250);
    const fabShadow = String(await ev(`getComputedStyle(document.querySelector('.cx-fab')).boxShadow`));
    ok('顶栏浮钮带白霜边与光', /255,\s*255,\s*255/.test(fabShadow) && fabShadow.split('rgba').length >= 3, fabShadow.slice(0, 90));
    await setWx('snow');
    ok('下雪天气不改变消息头像外观', String(await ev(avaStyle('.mav'))) === snowMavDay);
    ok('下雪天气不改变顶栏头像外观', String(await ev(avaStyle('.cx-ava'))) === snowTopAvaDay);
    await setWx('none');
    /* 图片气泡：白纸底不能被换成气泡色 */
    await ev(`(function(){
      var l=document.getElementById('chatList'); if(!l) return 0;
      var d=document.createElement('div'); d.className='msg msg-in'; d.id='picProbe';
      d.innerHTML='<div class="mav"></div><div class="mwrap"><div class="msg-bubble pic"><img alt=""></div></div>';
      l.appendChild(d); return 1;
    })()`);
    /* 图片气泡的底是 --paper（冬白 .96），不是被染成 --msg-in-bg 的那个色。
       只认「白且不透明」：换成气泡色的话，颜色会跟着用户选的那一档走。 */
    const picBg = String(await ev(`getComputedStyle(document.querySelector('#picProbe .msg-bubble')).backgroundColor`));
    const picA = alphaOf(picBg);
    ok('图片气泡仍是纸白底（没被染成气泡色）',
      /255[,\s]+255[,\s]+255/.test(picBg.replace(/^color\(srgb /, '')) || picBg.indexOf('color(srgb 1 1 1') === 0,
      picBg + ' · alpha ' + picA);
    ok('图片气泡不挂雪花角标',
      !String(await ev(`getComputedStyle(document.querySelector('#picProbe .msg-bubble'),'::after').maskImage || ''`)).includes('snowflake'));
    await ev(`(function(){var p=document.getElementById('picProbe'); if(p)p.remove(); return 1})()`);
    await shot('_snow_theme_day.png');

    console.log('\nC 雪天主题（夜）：换夜图、白边退淡');
    await night(true);
    const snowMavNight = String(await ev(avaStyle('.mav')));
    const snowTopAvaNight = String(await ev(avaStyle('.cx-ava')));
    await ev(`XZ.skinSet('plain')`);
    await sleep(250);
    const plainMavNight = String(await ev(avaStyle('.mav')));
    const plainTopAvaNight = String(await ev(avaStyle('.cx-ava')));
    ok('夜间雪天不改变消息头像外观', snowMavNight === plainMavNight, snowMavNight.slice(0, 90));
    ok('夜间雪天不改变顶栏头像外观', snowTopAvaNight === plainTopAvaNight, snowTopAvaNight.slice(0, 90));
    await ev(`XZ.skinSet('snow')`);
    await sleep(250);
    const bgNight = String(await ev(viewBg));
    ok('夜里也不冒出夜景图', bgNight === 'none' && !bgNight.includes('chat-snow'), bgNight.slice(0, 90));
    const ringA = await ev(`(function(){
      var s=getComputedStyle(${bubble}).boxShadow || '';
      var m=s.match(/rgba?\\(255,\\s*255,\\s*255,\\s*([0-9.]+)\\)/);
      return m ? parseFloat(m[1]) : -1;
    })()`);
    ok('夜里那圈白边 ≤ 0.12', ringA >= 0 && ringA <= 0.12, String(ringA));
    ok('夜里气泡还是霜玻璃', String(await ev(bf(bubble))).includes('blur('));
    await shot('_snow_theme_night.png');

    console.log('\nD 边界：别人的背景优先、自选气泡色仍作数');
    await night(false);
    await ev(`document.querySelector('.view.cx').classList.add('deco-cx')`);
    await sleep(200);
    ok('TA 换过这一场背景时也不冒出出厂图', !String(await ev(viewBg)).includes('chat-snow'),
      String(await ev(viewBg)).slice(0, 60));
    await ev(`document.querySelector('.view.cx').classList.remove('deco-cx')`);
    await ev(`document.documentElement.setAttribute('data-bg','user')`);
    await sleep(200);
    ok('用户传了整站背景照时也不冒出出厂图', !String(await ev(viewBg)).includes('chat-snow'));
    await ev(`document.documentElement.removeAttribute('data-bg')`);
    /* 出厂图退场不能误伤用户自己的图：按聊天美化那条 --cx-img 挂一张，必须还能铺。 */
    const userImg = String(await ev(`(function(){
      var e=document.querySelector('.view.cx');
      e.style.setProperty('--cx-img','url("/icon-192.png")');
      document.documentElement.setAttribute('data-cx','user');
      var v=getComputedStyle(e.querySelector('.cx-wall')).backgroundImage;
      document.documentElement.removeAttribute('data-cx');
      e.style.removeProperty('--cx-img');
      return v;
    })()`));
    ok('用户自己的聊天图仍能铺（未被误伤）', userImg.includes('icon-192.png'), userImg.slice(0, 80));
    /* 自选气泡色：LAYOUT 里 ta 那枚挑一个非默认的，applyLook 之后必须还是那个色相 */
    const custom = await ev(`(function(){
      var L=XZ.LOOK, idx=-1;
      for(var i=0;i<L.ta.length;i++){ if(L.ta[i].bg && L.ta[i].bg!==L.ta[0].bg){ idx=i; break; } }
      if(idx<0) return null;
      XZ.data.settings.look=XZ.data.settings.look||{}; XZ.data.settings.look.ta=idx;
      XZ.applyLook();
      var want=L.ta[idx].bg;
      var got=getComputedStyle(${bubble}).backgroundColor;
      return JSON.stringify({idx:idx,want:want,got:got});
    })()`);
    if (custom) {
      const c = JSON.parse(custom);
      const want = rgbOf(c.want), got = rgbOf(c.got);
      const near = want && got && Math.abs(want[0] - got[0]) < 34 && Math.abs(want[1] - got[1]) < 34 && Math.abs(want[2] - got[2]) < 34;
      ok('自选气泡色仍作数（只调成半透）', !!near, c.want + ' → ' + c.got);
    } else {
      ok('自选气泡色仍作数（只调成半透）', false, '没找到第二套色板');
    }
    await ev(`(function(){try{XZ.data.settings.look={};XZ.applyLook();}catch(e){}return 1})()`);

    console.log('\nE 切回原样：一层都不留（只改一枚属性，不重画页面）');
    await ev(`document.documentElement.setAttribute('data-bg','user')`) ;
    await ev(`document.documentElement.removeAttribute('data-bg')`);
    await ev(`XZ.skinSet('plain')`);
    await ev(`XZ.glassSet({ on: false })`); await sleep(250);
    ok('背景图撤干净', (await ev(viewBg)) === 'none', await ev(viewBg));
    ok('气泡模糊撤干净', (await ev(bf(bubble))) === 'none', await ev(bf(bubble)));

    console.log('\nF 入口：聊天美化 → 页 → 页面主题');
    await ev(`XZ.openBeautySettings()`);
    await sleep(700);
    await ev(`(function(){var b=document.querySelector('#lkTabs [data-t="page"]'); if(b) b.click(); return 1})()`);
    await sleep(450);
    ok('有一枚「页面主题」、两档', await ev(`!!document.querySelector('#lkSkin') && document.querySelectorAll('#lkSkin button').length===2`));
    ok('当下选中的是「原样」', await ev(`(document.querySelector('#lkSkin button.on')||{dataset:{}}).dataset.v`) === 'plain');
    await ev(`document.querySelector('#lkSkin button[data-v="snow"]').click()`);
    await sleep(350);
    ok('点一下就换回雪天（面板里当场生效，且仍无出厂图）',
      (await ev(viewBg)) === 'none' &&
      (await ev(`document.documentElement.getAttribute('data-skin')`)) === 'snow');
    ok('选档进了存档', (await ev(`XZ.data.settings.skin`)) === 'snow');
    await ev(`XZ.closeSheet()`);
    await sleep(300);

    console.log('\nG 透明度滑杆（2026-11-21 用户：「现在的气泡无法调整透明度」）');
    await ev(`XZ.glassSet({ on: true })`); await sleep(200);
    const setOpacity = async (v) => ev(`(function(){
      XZ.data.settings.look = XZ.data.settings.look || {};
      XZ.data.settings.look.ext = XZ.data.settings.look.ext || {};
      ${v === null ? 'delete XZ.data.settings.look.ext.opacity;' : 'XZ.data.settings.look.ext.opacity = ' + v + ';'}
      XZ.applyLook();
      return 1;
    })()`);
    await setOpacity(100);
    /* 2026-12-23 全站透明玻璃默认开：滑杆在玻璃浓度上再乘一档，
       100% ＝ 默认玻璃那档（--msg-in-bg .92 × 72% ≈ .66）。 */
    const a100 = alphaOf(String(await ev(`getComputedStyle(${bubble}).backgroundColor`)));
    ok('滑到 100% ⇒ 回到默认玻璃那一档', a100 > .55 && a100 < .80, String(a100));
    await setOpacity(60);
    const a60 = alphaOf(String(await ev(`getComputedStyle(${bubble}).backgroundColor`)));
    ok('滑到 60% ⇒ 是 100% 那一档的 0.6 倍', Math.abs(a60 / a100 - .60) < .05, String(a60));
    await setOpacity(null);
    const aBack = alphaOf(String(await ev(`getComputedStyle(${bubble}).backgroundColor`)));
    ok('回到「随主题」⇒ 默认玻璃那层回来', Math.abs(aBack - a100) < .03, String(aBack));
    await ev(`(function(){try{XZ.data.settings.look={};XZ.applyLook();}catch(e){}return 1})()`);

    ok('无脚本异常', errors.length === 0, errors.slice(0, 2).join(' | '));

    console.log('\n—— ' + pass + ' 过 / ' + fail + ' 红 ——');
  } catch (e) {
    console.log('\n!! 量具自己炸了：' + (e && e.message));
    fail++;
  } finally {
    try { ws && ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
  process.exitCode = fail ? 1 : 0;
})();
