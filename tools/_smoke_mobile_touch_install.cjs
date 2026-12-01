/* ===========================================================
   _smoke_mobile_touch_install.cjs — 手机端触摸热区 + 安装到桌面（2026-11-19；2026-11-22 改）
   跑法：先 python -m http.server 8766，再 node tools/_smoke_mobile_touch_install.cjs

   A 热区：四处 ::after 的尺寸；反向对照＝注入 content:none 覆盖后，
     同一个量具必须读成「不达标」，撤掉覆盖又恢复——证明断言不是空转。
   B 安装入口（2026-11-22 按用户口径从「这台设备」撤掉，只做反向对照）：
     齿轮开的册子里没有这一行；beforeinstallprompt 的拦截还在
     （Chrome 不许自发横幅），派假事件不冒行、不报错。

   ⚠ 铁律：导航必须带独立 query token（同 URL 纯 hash 不重载）；
     finally 必须自清 PROFILE（临时 profile 攒多了把 C 盘塞满）。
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
const PROFILE = path.join(os.tmpdir(), 'xz-mob-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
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
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=430,900', 'about:blank'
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
        throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 100));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_ms=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(300); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    await nav();

    /* 统一的量具函数：读四处伪元素的实际计算尺寸，达标才 true。
       ⚠ 托盘那枚（.cx-nav button）2026-11-20 起钮自己就是 48 高（底栏两行比例改过，
         钮从 38 抬到 48、伪元素跟着写 48）；门槛仍是「撑到 44 一档」，
         所以这一枚按 **≥44** 判 —— 钉死 44 的话下次再调高度又是一条假红。 */
    await ev(`window.__hit = function(){
      function cs(sel){var e=document.querySelector(sel);if(!e)return null;var s=getComputedStyle(e,'::after');return {c:s.content,w:parseFloat(s.width),h:parseFloat(s.height)};}
      var fab=cs('.cx-fab'), cb=cs('.cb'), send=cs('.send'), nav=cs('.cx-nav button');
      return !!(fab&&cb&&send&&nav&&fab.c==='""'&&fab.w>=44&&fab.h>=44&&cb.w>=36&&cb.h>=44&&send.w>=38&&send.h>=44&&nav.h>=44&&nav.w>0);
    }`);

    console.log('\nA 触摸热区');
    ok('四处热区都撑到 44px 一档', await ev(`window.__hit()`));
    const dims = await ev(`(()=>{function d(s){var x=getComputedStyle(document.querySelector(s),'::after');return x.width+'×'+x.height}return d('.cx-fab')+' '+d('.cb')+' '+d('.send')+' '+d('.cx-nav button')})()`);
    ok('量具读到真实尺寸（不是跳空转）', /44px/.test(dims), dims);
    /* 反向对照：把伪元素摘掉，量具必须翻红；撤掉覆盖又绿回来。 */
    await ev(`(()=>{var s=document.createElement('style');s.id='xz-hit-off';s.textContent='.cx-fab::after,.cb::after,.send::after,.cx-nav button::after{content:none!important}';document.head.appendChild(s)})()`);
    const off = await ev(`window.__hit()`);
    ok('反向对照：摘掉伪元素后量具判不达标', off === false);
    await ev(`document.getElementById('xz-hit-off').remove()`);
    ok('撤掉覆盖后恢复达标', await ev(`window.__hit()`));

    console.log('\nB 路由页小动作热区');
    await ev(`XZ.go('cards')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`XZ.view === 'cards' && !!document.querySelector('.lib-new')`)) break;
      await sleep(100);
    }
    const cardHit = await ev(`(()=>{var e=document.querySelector('.lib-new'),s=e&&getComputedStyle(e,'::after');return !!(s&&s.content==='""'&&parseFloat(s.height)>=44)})()`);
    ok('字卡库新建分组：触屏热区 ≥44px', cardHit);
    await ev(`XZ.go('letter')`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`XZ.view === 'letter' && !!document.querySelector('.lt-mgmt button')`)) break;
      await sleep(100);
    }
    /* v196：管理条收进折叠面板，先展开再量热区（hidden 元素的 ::after 不生成） */
    await ev(`(function(){var b=document.querySelector('#ltManageBtn');if(b)b.click();return true})()`);
    await sleep(180);
    const mailHit = await ev(`(()=>{var a=document.querySelector('.lt-mgmt button'),b=document.querySelector('.lt-mgmt .lt-import');function h(e){if(!e)return false;var s=getComputedStyle(e,'::after');return s.content==='""'&&parseFloat(s.height)>=44}return h(a)&&h(b)})()`);
    ok('信箱管理钮与导入：触屏热区 ≥44px', mailHit);
    await ev(`(()=>{var s=document.createElement('style');s.id='xz-small-hit-off';s.textContent='.lib-new::after,.lt-mgmt button::after,.lt-mgmt .lt-import::after{content:none!important}';document.head.appendChild(s)})()`);
    ok('反向对照：摘掉伪元素后热区判不达标', await ev(`(()=>{var e=document.querySelector('.lt-mgmt button'),s=e&&getComputedStyle(e,'::after');return !(s&&s.content==='""'&&parseFloat(s.height)>=44)})()`));
    await ev(`document.getElementById('xz-small-hit-off').remove()`);

    console.log('\nC 安装到桌面（2026-11-22 入口已撤，只做反向对照）');
    /* 2026-11-22：「安装到桌面」这一行按用户口径从「这台设备」删掉（浏览器菜单
       →「添加到主屏幕」本来就装得到）——量具改成反向对照：册子里没有这一行，
       且拦截 Chrome 自发横幅的那一手还在。 */
    await ev(`XZ.openDevicePanel()`);
    ok('「这台设备」页里没有「安装到桌面」这一行了', await ev(`!document.querySelector('.dv-row[data-k="install"]')`),
      await ev(`[].map.call(document.querySelectorAll('.dv-row'),e=>e.dataset.k).join(',')`));
    ok('册子里不再有任何安装引导文案', await ev(`(document.querySelector('#dvList')||{textContent:''}).textContent.indexOf('安装到桌面') < 0`));
    /* 反向对照：派发一次假 beforeinstallprompt——拦截（preventDefault）还在，
       不报错、册子里也不冒出新的行。 */
    ok('拦截还在：假事件的 preventDefault 生效', await ev(`(()=>{
      var e = new Event('beforeinstallprompt', {cancelable:true});
      window.dispatchEvent(e);
      return e.defaultPrevented === true;
    })()`));
    ok('派发事件后：不报错、也不冒安装行', await ev(`!document.querySelector('[data-k="install"]')`));
    await ev(`XZ.closeSheet()`);

    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
  } catch (e) {
    fail++;
    console.error('\nERROR', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { if (chrome) chrome.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
