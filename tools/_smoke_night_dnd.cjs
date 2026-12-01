/* ===========================================================
   _smoke_night_dnd.cjs — 侧边栏夜间免打扰（2026-11-20，言字卡同口径）
   跑法：node tools/_smoke_night_dnd.cjs   （需 8766 已起 http.server）

   看七件事：
     A 底栏那枚免打扰钮（2026-11-21 从「其他功能」首行搬下来，用户口径「把夜间免打扰
       模式的按钮也放在侧边栏的底部」）：点一下就地开关（抽屉不收、aria-pressed 亮起来、
       夜键记成今晚）；长按 500ms 开整页面板（开关＋三档＋状态）；列表里不再有第二行；
     B 「现在开启」手动开：on/by=manual、状态句、底栏钮副标跟写；关掉记夜键；
     C 三档 seg：auto／off（off 顺带把 on 清了）／ask，刷新后仍在（load 白名单）；
     C2 喂假钟的判据：窗口 23–07 边界、白天手动开着不生效、夜键算前一晚、
        问窗只到凌晨 1 点；
     D 夜问弹窗：ask 档 23:00 点到弹三钮一问（开启／别再问我／先不用），
       一晚只问一次、02:30 不问、开启＝by auto、出窗自动解；
     E 六道闸（patch XZ.nightOn 真假两向）：asTick／mailTick(主动支)／dlTick(只摘推送)／
       glyphTick／boxTick／boxUrgeTick／decoTick／callTick——夜里让过去、钟往后排、
       不补发；白天照旧；
     F 回话照旧（最关键的反向对照）：夜里你发消息 TA 照回；
     G 刷新持久：手动开＋auto 档重开页面还在。
   顺带截三张图到 _shots/_dnd_*.png。每次跑自删 Chrome profile。
   =========================================================== */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = (process.env.XZ_URL || 'http://127.0.0.1:8766/index.html').split('#')[0];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-dnd-' + Date.now());
const OUT = path.join(__dirname, '..', '_shots');
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let PORT = 0, pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
}
function getJSON(p) {
  return new Promise((res, rej) => {
    require('http').get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--no-proxy-server', '--mute-audio',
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
    const shot = async (name) => {
      await ev(`(function(){var t=document.querySelectorAll('.toast');for(var i=0;i<t.length;i++)t[i].remove();return true})()`);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      try {
        if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
      } catch (e) { console.log('  (截图没存上 ' + name + '：' + e.message + ')'); }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    /* 在**任何页面脚本之前**把页面压成「隐藏」（每次导航自动重打）：
       否则 boot 那一拍 XZ.nightTick() 用真时钟（量具跑在傍晚/夜里＝正落在问窗里）
       就把夜问弹出来了，量具全程背着一枚开着的弹窗，D 节的按钮全点到旧弹窗上。
       nightTick 的弹问守卫是「真钟那一拍 + 页面隐藏」，从文档一开始就 hidden
       ＝boot 那一拍也摁住；量具自己喂假钟的调用（带 now）不受影响。 */
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(function(){
      try {
        Object.defineProperty(document, 'hidden', { get: function () { return true; }, configurable: true });
        Object.defineProperty(document, 'visibilityState', { get: function () { return 'hidden'; }, configurable: true });
      } catch (e) {}
    })()` });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来');
    };
    const openDrawer = async () => {
      await ev(`XZ.openDrawer()`);
      await sleep(320);
    };
    const closeSheet = async () => {
      await ev(`XZ.closeSheet && XZ.closeSheet()`);
      await sleep(250);
    };
    /* 造主字卡组（出厂即空库后回话/信池都是空的——回话照旧那一节要用） */
    const seedMain = async () => {
      await ev(`(function(){
        if (!XZ.pool('main').length) {
          var g = XZ.newGroup({ name: '夜问测试', category: '主字卡' });
          XZ.addCards(g.id, ['夜里也在的。', '还没睡呀？', '晚安，做个好梦。']);
        }
        return XZ.pool('main').length;
      })()`);
    };
    /* 闸的两向开关：patch XZ.nightOn 而不动存档（判据的真假都在这条上验） */
    const setNight = (v) => ev(`XZ._nightOnReal = XZ._nightOnReal || XZ.nightOn; XZ.nightOn = function(){ return ${v ? 'true' : 'false'}; }; true`);
    /* 把页面压成「隐藏」：跑量具的真钟是傍晚/夜里的话，boot 那只 30 秒钟会用
       真时钟在背后弹夜问/自动开——跟量具喂的假钟打架。nightTick 的弹问对
       「真钟那一拍 + 页面隐藏」自带守卫（document.hidden && !now），这里压住
       hidden 就把真钟那一拍整个摁住了；量具自己喂假钟的调用不受影响。 */
    const hidePage = () => ev(`(function(){
      try {
        Object.defineProperty(document, 'hidden', { get: function () { return true; }, configurable: true });
        Object.defineProperty(document, 'visibilityState', { get: function () { return 'hidden'; }, configurable: true });
      } catch (e) {}
      return true;
    })()`);

    await nav();
    await hidePage();
    for (let i = 0; i < 40; i++) {
      if (await ev(`(()=>{var b=document.querySelector('.boot');return !b||getComputedStyle(b).display==='none'||getComputedStyle(b).opacity==='0'})()`)) break;
      await sleep(150);
    }
    await seedMain();

    console.log('\nA 底栏那枚免打扰钮与整页面板');
    await openDrawer();
    const dndRow = `document.querySelector('.dw-foot .dw-tool[data-k="dnd"]')`;
    ok('底栏七枚钮、免打扰排在静音后面',
      await ev(`[].map.call(document.querySelectorAll('.dw-foot .dw-tool'),e=>e.dataset.k).join(',')`) === 'night,fullscreen,mute,dnd,weather,notify,device');
    ok('列表里不再有这一行（同一个入口不在两处；其他功能首行回归字卡库）',
      await ev(`!document.querySelector('.dw-grp .drawer-item[data-k="dnd"]')`) &&
      await ev(`document.querySelector('.dw-grp .drawer-item').dataset.k`) === 'cards');
    /* 2026-11-21 二改后图标只剩一笔月牙（星被用户否掉：「线条很突兀」），所以这里守 1 笔。 */
    ok('图标是一笔月牙（圆头圆角、无星无斜杠）',
      await ev(`${dndRow}.querySelectorAll('svg path').length`) === 1 &&
      await ev(`${dndRow}.querySelector('svg').getAttribute('stroke-linecap')`) === 'round');
    ok('默认没开，副标带状态',
      (await ev(`XZ.nightStatusText()`)).indexOf('没开') === 0 &&
      (await ev(`${dndRow}.querySelector('small').textContent`)).indexOf('23:00–07:00') > 0);
    await shot('_dnd_drawer.png');
    /* 点一下＝就地开关（静音同款：不收抽屉、aria-pressed 亮起来） */
    await ev(`${dndRow}.click()`);
    await sleep(260);
    ok('点一下开关：on 翻真、抽屉没收、钮亮起来',
      await ev(`XZ.data.night.on === true && !!document.querySelector('.drawer-ov')`) &&
      await ev(`${dndRow}.getAttribute('aria-pressed')`) === 'true' &&
      await ev(`${dndRow}.querySelector('.fs-state').textContent`) === '开');
    await ev(`${dndRow}.click()`);
    await sleep(220);
    ok('再点一下关掉（夜键记成今晚，今晚不再弹问）',
      await ev(`XZ.data.night.on === false && XZ.data.night.askedDay === XZ.nightNightKey()`));
    /* 长按 500ms ＝ 满了记旗，**松手（pointerup）才收抽屉开面板**（桌面右键同款）；
       手指还按着时不能拆 DOM——2026-11-22 红米 K80 APK 实测：按着把触摸目标
       连抽屉一起拆走，WebView 触摸流断在死节点上，整页点什么都无反应。
       跟手的那一下 click 由按钮自己吞掉。 */
    await ev(`(function(){var b=${dndRow};b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return true})()`);
    await sleep(650);
    ok('反向：按着不放不进面板（等松手才动 DOM）', await ev(`!!document.querySelector('.drawer-ov')`) &&
      await ev(`!document.querySelector('.sheet-full')`));
    await ev(`(function(){var b=${dndRow};b.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));return true})()`);
    await sleep(150);
    ok('松手开整页面板（抽屉收了）', await ev(`!document.querySelector('.drawer-ov')`) &&
      await ev(`!!document.querySelector('.sheet-full')`));
    ok('面板标题写全名', await ev(`document.querySelector('.sheet-full .sheet-hd b').textContent`) === '夜间免打扰');
    ok('「现在开启」默认关', await ev(`!document.querySelector('#stNightNow').checked`));
    ok('三档 seg 在（每晚问我／到点自动开／不用了）',
      JSON.stringify(await ev(`[].map.call(document.querySelectorAll('#stNightMode [data-mode]'),e=>e.dataset.mode)`)) ===
      JSON.stringify(['ask', 'auto', 'off']) &&
      await ev(`document.querySelector('#stNightMode [data-mode="ask"]').classList.contains('on')`));
    ok('状态行报「没开 · 夜里 23:00–07:00 问一次」',
      await ev(`document.querySelector('#stNightState').textContent`) === '没开 · 夜里 23:00–07:00 问一次');
    await shot('_dnd_panel.png');

    console.log('\nB 「现在开启」手动开一晚');
    await ev(`document.querySelector('#stNightNow').click()`);
    await sleep(260);
    ok('存档 on=true、by=manual、exp 记成今晚夜键',
      await ev(`XZ.data.night.on === true && XZ.data.night.by === 'manual' && XZ.data.night.exp === XZ.nightNightKey()`));
    ok('状态句跟着窗口走（夜里＝开着·早上自动解除／白天＝今晚生效）',
      await ev(`XZ.nightStatusText()`) === await ev(`XZ.nightWindow() ? '开着 · 早上 7 点自动解除' : '今晚生效 · 早上 7 点结束'`));
    await ev(`document.querySelector('#stNightNow').click()`);
    await sleep(220);
    ok('关掉＝on 清、by 清、exp 清、夜键记成今晚',
      await ev(`XZ.data.night.on === false && XZ.data.night.by === '' && XZ.data.night.exp === '' && XZ.data.night.askedDay === XZ.nightNightKey()`));
    await closeSheet();

    console.log('\nC 三档 seg');
    await ev(`XZ.closeDrawer()`);
    await ev(`XZ.openNightPanel()`);
    await sleep(380);
    await ev(`document.querySelector('#stNightMode [data-mode="auto"]').click()`);
    await sleep(220);
    ok('auto＝mode 换档、状态报自动开启',
      await ev(`XZ.data.night.mode === 'auto'`) &&
      await ev(`document.querySelector('#stNightState').textContent`) === '没开 · 夜里 23:00–07:00 自动开启');
    await ev(`document.querySelector('#stNightNow').click()`); await sleep(180);
    await ev(`document.querySelector('#stNightMode [data-mode="off"]').click()`); await sleep(220);
    ok('off＝mode off 且顺带把 on 清了（言字卡同口径）',
      await ev(`XZ.data.night.mode === 'off' && XZ.data.night.on === false && XZ.data.night.by === ''`) &&
      await ev(`document.querySelector('#stNightState').textContent`) === '不用了');
    await ev(`document.querySelector('#stNightMode [data-mode="ask"]').click()`); await sleep(220);
    ok('ask＝回到每晚问我', await ev(`XZ.data.night.mode === 'ask'`));
    await closeSheet();

    console.log('\nC2 喂假钟的判据');
    ok('窗口边界：23:00 进窗、06:59 还在、07:00 出窗',
      await ev(`XZ.nightWindow(new Date('2026-11-20T23:00:00')) === true`) &&
      await ev(`XZ.nightWindow(new Date('2026-11-21T06:59:00')) === true`) &&
      await ev(`XZ.nightWindow(new Date('2026-11-21T07:00:00')) === false`) &&
      await ev(`XZ.nightWindow(new Date('2026-11-20T12:00:00')) === false`));
    await ev(`XZ.nightSetNow(true)`);
    ok('手动开＝exp 记成今晚夜键',
      await ev(`XZ.data.night.on === true && XZ.data.night.exp === XZ.nightNightKey()`));
    ok('白天手动开着＝压着不生效（nightOn 白天 false）',
      await ev(`XZ.data.night.on === true`) &&
      await ev(`XZ.nightOn(new Date('2026-11-20T12:00:00')) === false`));
    /* 量具喂的是假钟（2026-11-20 那一晚），把 exp 拨到那一晚再验窗口语义；
       一只 eval 里做完（真钟那拍 nightTick 也认 exp，拆开跑会被它收走）。 */
    ok('夜里手动开着＝生效（nightOn 夜里 true）',
      await ev(`(function(){
        XZ.data.night.exp = '2026-11-20'; XZ.save();
        var night = XZ.nightOn(new Date('2026-11-20T23:30:00')) && XZ.nightOn(new Date('2026-11-21T03:00:00'));
        XZ.data.night.exp = '2026-11-19';   /* 隔天开的旧档 */
        var stale = XZ.nightOn(new Date('2026-11-20T23:30:00'));
        XZ.data.night.exp = '2026-11-20'; XZ.save();
        return { night: night, stale: stale };
      })()`).then(v => v.night === true && v.stale === false));
    ok('夜键：凌晨算前一晚',
      await ev(`XZ.nightNightKey(new Date('2026-11-20T23:30:00'))`) === '2026-11-20' &&
      await ev(`XZ.nightNightKey(new Date('2026-11-21T00:30:00'))`) === '2026-11-20' &&
      await ev(`XZ.nightNightKey(new Date('2026-11-21T07:01:00'))`) === '2026-11-21');
    ok('问窗只到凌晨 1 点',
      await ev(`XZ.nightAskWindow(new Date('2026-11-20T23:05:00')) === true`) &&
      await ev(`XZ.nightAskWindow(new Date('2026-11-21T00:59:00')) === true`) &&
      await ev(`XZ.nightAskWindow(new Date('2026-11-21T01:30:00')) === false`));
    await ev(`XZ.nightSetNow(false)`);

    console.log('\nD 夜问弹窗（ask 档）');
    /* 防御性清一次残留弹窗（理论上加了文档级 hidden 补丁后 boot 不会再弹）；
       夜问弹窗一次只该有一枚，断言都按「正好一枚」算。 */
    await ev(`(function(){var c=document.querySelectorAll('.confirm');for(var i=0;i<c.length;i++)c[i].remove();return true})()`);
    await ev(`(function(){var s=XZ.nightCfg();s.mode='ask';s.on=false;s.by='';s.askedDay='';XZ.save();return true})()`);
    await ev(`XZ.nightTick(new Date('2026-11-20T23:05:00'))`);
    await sleep(320);
    ok('23:05 弹出一问（三枚按钮）',
      await ev(`!!document.querySelector('.confirm')`) &&
      await ev(`document.querySelectorAll('.confirm .pbtn').length`) === 3 &&
      await ev(`(document.querySelector('.confirm h3')||{}).textContent||''`) === '夜里免打扰');
    await shot('_dnd_ask.png');
    ok('问过标记已记成今晚夜键', await ev(`XZ.data.night.askedDay`) === '2026-11-20');
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="never"]');if(b)b.click();return true})()`);
    await sleep(220);
    ok('「别再问我」＝档拨到 off、弹窗收走',
      await ev(`XZ.data.night.mode === 'off'`) && await ev(`!document.querySelector('.confirm')`));
    /* 一晚一次 + 问窗外的钟点 */
    await ev(`(function(){var s=XZ.nightCfg();s.mode='ask';s.askedDay='';XZ.save();return true})()`);
    await ev(`XZ.nightTick(new Date('2026-11-20T23:10:00'))`); await sleep(260);
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="off"]');if(b)b.click();return true})()`);
    await sleep(200);
    ok('「先不用」不换档', await ev(`XZ.data.night.mode === 'ask'`) && await ev(`!document.querySelector('.confirm')`));
    ok('同晚第二拍不再问（askedDay 挡住）',
      await ev(`(function(){XZ.nightTick(new Date('2026-11-20T23:40:00'));return !document.querySelector('.confirm')})()`));
    ok('02:30 过了问窗不问',
      await ev(`(function(){var s=XZ.nightCfg();s.askedDay='';XZ.save();XZ.nightTick(new Date('2026-11-21T02:30:00'));return !document.querySelector('.confirm')})()`));
    ok('00:30 还在问窗里（问到 1 点整为止），弹问后「开启」＝by auto',
      await ev(`(function(){XZ.nightTick(new Date('2026-11-21T00:30:00'));return !!document.querySelector('.confirm')})()`));
    await ev(`(function(){var b=document.querySelector('.confirm [data-r="on"]');if(b)b.click();return true})()`);
    await sleep(220);
    ok('开启＝on true / by auto / 状态报早上自动解除',
      await ev(`XZ.data.night.on === true && XZ.data.night.by === 'auto'`) &&
      await ev(`XZ.nightStatusText()`) === '开着 · 早上 7 点自动解除');
    ok('出窗（07:00 后）那一拍自动解除',
      await ev(`(function(){XZ.nightTick(new Date('2026-11-21T12:00:00'));return XZ.data.night.on === false && XZ.data.night.by === ''})()`));

    console.log('\nD2 手动开只开一晚（exp 收摊；2026-11-28 用户报「昨晚开的今天还在拦」）');
    /* 每条都在一只 eval 里「造局面→喂假钟→读结果」：真钟那拍 nightTick 也认 exp，
       拆开跑会被它用真时钟把局面收走。 */
    ok('白天开（exp＝今晚）：白天那拍不收、今晚 23:00 起夜里生效',
      await ev(`(function(){
        var s = XZ.nightCfg(); s.mode = 'ask'; s.on = false; s.by = ''; s.exp = ''; s.askedDay = '2026-11-20'; XZ.save();
        XZ.nightSetNow(true);
        XZ.data.night.exp = '2026-11-20'; XZ.save();   /* 与假钟那一晚对齐 */
        XZ.nightTick(new Date('2026-11-20T15:00:00'));
        return { dayKept: XZ.data.night.on === true, night: XZ.nightOn(new Date('2026-11-20T23:30:00')) };
      })()`).then(v => v.dayKept === true && v.night === true));
    ok('第二天 07:00 出窗那一拍＝on/by/exp 全收（钮跟着灭）',
      await ev(`(function(){
        var s = XZ.nightCfg(); s.mode = 'ask'; s.on = true; s.by = 'manual'; s.exp = '2026-11-20'; s.askedDay = ''; XZ.save();
        XZ.nightTick(new Date('2026-11-21T07:01:00'));
        s = XZ.data.night;
        return s.on === false && s.by === '' && s.exp === '';
      })()`));
    ok('隔天再打开不巧落在窗里：旧档不拦人（nightOn false）',
      await ev(`(function(){
        var s = XZ.nightCfg(); s.mode = 'ask'; s.on = true; s.by = 'manual'; s.exp = '2026-11-20'; s.askedDay = ''; XZ.save();
        return XZ.nightOn(new Date('2026-11-21T23:30:00')) === false;
      })()`));
    ok('老档没有 exp（旧版手动开）＝第一拍就收掉，不再无限拦',
      await ev(`(function(){
        var s = XZ.nightCfg(); s.mode = 'ask'; s.on = true; s.by = 'manual'; s.exp = ''; s.askedDay = ''; XZ.save();
        XZ.nightTick(new Date('2026-11-21T12:00:00'));
        return XZ.data.night.on === false && XZ.data.night.exp === '';
      })()`));
    ok('auto 档不受影响：窗里照常自动开（exp 不记）',
      await ev(`(function(){
        var s = XZ.nightCfg(); s.mode = 'auto'; s.on = false; s.by = ''; s.exp = ''; s.askedDay = ''; XZ.save();
        XZ.nightTick(new Date('2026-11-21T23:05:00'));
        return { on: XZ.data.night.on, by: XZ.data.night.by, exp: XZ.data.night.exp };
      })()`).then(v => v.on === true && v.by === 'auto' && v.exp === ''));

    console.log('\nE 六道闸（夜里让过去，白天照旧）');
    /* 每道闸一次 eval 里「造局面→拨 nightOn→跑 tick→数增量」，
       中途 30 秒钟（隐藏那一拍也在跑 dl/glyph/box/urge）插不进来。 */
    /* —— asTick：主动开口 —— */
    await ev(`(function(){
      var s = XZ.asCfg('c0'); s.on = true; s.pct = 100;
      return true;
    })()`);
    ok('夜里：主动开口让过去、钟往后排（不落话）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        XZ.data.asAt = { c0: Date.now() - 1000 };
        var n0 = XZ.chat().msgs.length;
        var r = XZ.asTick();
        return { r: r.reason, at: XZ.data.asAt.c0 > Date.now(), n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.r === 'night' && v.at === true && v.n === 0));
    ok('白天：同一局面开口照常（反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        XZ.data.asAt = { c0: Date.now() - 1000 };
        var n0 = XZ.chat().msgs.length;
        var r = XZ.asTick();
        return { r: r.reason, n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.r !== 'night' && v.n > 0));

    /* —— mailTick：主动写信（回信不归它管） —— */
    await ev(`(function(){
      var c = XZ.mailCfg('c0'); c.on = true; c.pct = 100; c.daily = 50;
      return true;
    })()`);
    ok('夜里：主动信让过去（不落信、钟往后排）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        XZ.data.mailAt = { c0: Date.now() - 1000 };
        var n0 = XZ.letters().length;
        var r = XZ.mailTick();
        return { r: r.reason, w: r.wrote, n: XZ.letters().length - n0, at: XZ.data.mailAt.c0 > Date.now() };
      })()`).then(v => v.r === 'night' && v.w === '' && v.n === 0 && v.at === true));
    ok('白天：同一局面主动信照写（反向对照；池空则报 empty 也算过闸）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        XZ.data.mailAt = { c0: Date.now() - 1000 };
        var r = XZ.mailTick();
        return { r: r.reason, w: r.wrote, body: !!XZ.letterBody('c0') };
      })()`).then(v => v.r !== 'night' && (v.w === 'proactive' || (v.r === 'empty' && !v.body))));

    /* —— dlTick：日常账照更新，只摘聊天推送 —— */
    await ev(`(function(){
      XZ.DL_PUSH_PCT = 100;
      return true;
    })()`);
    ok('夜里：日程照更新但不往聊天里推',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        var d = XZ.data.dailylife = XZ.data.dailylife || {};
        d['c0'] = { cur: { place: '旧地方', action: '旧的事', msg: '', t: Date.now() - 7200000, nextAt: Date.now() - 1000 }, log: [] };
        var n0 = XZ.chat().msgs.length;
        var l0 = (d['c0'].log || []).length;
        XZ.dlTick();
        return { l1: (d['c0'].log || []).length - l0, n1: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.l1 === 1 && v.n1 === 0));
    ok('白天：同一局面推送照发（kind:dl，反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        var d = XZ.data.dailylife = XZ.data.dailylife || {};
        d['c0'].cur.nextAt = Date.now() - 1000;
        var n0 = XZ.chat().msgs.length;
        XZ.dlTick();
        var ms = XZ.chat().msgs, hit = 0;
        for (var i = n0; i < ms.length; i++) if (ms[i].kind === 'dl') hit++;
        return { hit: hit };
      })()`).then(v => v.hit >= 1));

    /* —— glyphTick：抽字符 —— */
    ok('夜里：TA 不抽字符（钟往后排、额度不扣）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        var g = XZ.glyphRoot('c0'); g.nextAt = Date.now() - 1000; g.taLeft = 5;
        var n0 = XZ.chat().msgs.length;
        XZ.glyphTick();
        g = XZ.glyphRoot('c0');
        return { left: g.taLeft, at: g.nextAt > Date.now(), n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.left === 5 && v.at === true && v.n === 0));
    ok('白天：TA 抽字符照旧（额度扣一枚、落一张卡，反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        var g = XZ.glyphRoot('c0'); g.nextAt = Date.now() - 1000;
        var n0 = XZ.chat().msgs.length;
        XZ.glyphTick();
        return { left: XZ.glyphRoot('c0').taLeft, n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.left === 4 && v.n >= 1));

    /* —— boxTick：拆盲盒 —— */
    await ev(`(function(){
      if (!XZ.boxAvail('me').length) XZ.boxAdd({ name: '夜问测试周边', own: 'me' });
      return XZ.boxAvail('me').length;
    })()`);
    ok('夜里：TA 不来拆盲盒（钟往后排、不落卡）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        var g = XZ.boxRoot('c0'); g.nextAt = Date.now() - 1000;
        var n0 = XZ.chat().msgs.length;
        XZ.boxTick();
        return { at: XZ.boxRoot('c0').nextAt > Date.now(), n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.at === true && v.n === 0));
    ok('白天：TA 照旧来拆（落门铃＋卡，反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        var g = XZ.boxRoot('c0'); g.nextAt = Date.now() - 1000;
        var n0 = XZ.chat().msgs.length;
        XZ.boxTick();
        return { n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.n >= 1));

    /* —— boxUrgeTick：催上架 —— */
    await ev(`(function(){
      XZ.behaviorOf('c0').urgeMode = 'chat';
      return true;
    })()`);
    ok('夜里：不来催上架（钟往后排、不落行）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        XZ.behaviorOf('c0').urgeNextAt = Date.now() - 1000;
        var n0 = XZ.chat().msgs.length;
        XZ.boxUrgeTick();
        return { at: XZ.behaviorOf('c0').urgeNextAt > Date.now(), n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.at === true && v.n === 0));
    ok('白天：架上空着照旧催（落一行系统叙述，反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        XZ.behaviorOf('c0').urgeNextAt = Date.now() - 1000;
        XZ.behaviorOf('c0').urgeSeen = '';
        var n0 = XZ.chat().msgs.length;
        XZ.boxUrgeTick();
        return { n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.n >= 1));

    /* —— decoTick：换装扮 —— */
    await ev(`(function(){
      var c = XZ.decoCfg('c0'); c.on = true; c.pct = 100;
      return true;
    })()`);
    ok('夜里：不换装扮（钟往后排、不落系统行）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        var d = XZ.decoOf('c0'); d.nextAt = Date.now() - 1000;
        var n0 = XZ.chat().msgs.length;
        var r = XZ.decoTick();
        return { r: r.reason, at: XZ.decoOf('c0').nextAt > Date.now(), n: XZ.chat().msgs.length - n0 };
      })()`).then(v => v.r === 'night' && v.at === true && v.n === 0));
    ok('白天：换装扮照旧（反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        XZ.decoOf('c0').nextAt = Date.now() - 1000;
        var r = XZ.decoTick();
        return { r: r.reason };
      })()`).then(v => v.r !== 'night'));

    /* —— callTick：TA 主动来电 —— */
    ok('夜里：到点的来电让过去、重排下一次（早上不补打）',
      ev(`(function(){
        XZ.nightOn = function(){ return true; };
        XZ.data.callAt = Date.now() - 1000;
        XZ.callTick();
        return XZ.data.callAt > Date.now();
      })()`));
    ok('白天：到点来电照常触发（callAt 清零，反向对照）',
      ev(`(function(){
        XZ.nightOn = function(){ return false; };
        XZ.data.callAt = Date.now() - 1000;
        XZ.callTick();
        return XZ.data.callAt === 0;
      })()`));

    console.log('\nF 回话照旧（夜里你发消息 TA 照回）');
    await setNight(true);
    ok('夜里：回话链不被拦（cxReplyAt 到点照回）',
      (async () => {
        /* 已读不回／话没说出口／拍一拍三枚概率闸都关掉——这一节只验「免打扰不拦回话」 */
        await ev(`(function(){
          var s = XZ.behaviorOf('c0');
          s.rnOn = false; s.strayOn = false; s.pokeProb = 0;
          return true;
        })()`);
        const n0 = await ev(`XZ.chat().msgs.length`);
        await ev(`(function(){
          XZ.cxReplySet('c0', { at: Date.now() - 1, dice: false });
          XZ.cxReplay();
          return true;
        })()`);
        for (let i = 0; i < 30; i++) {
          await sleep(300);
          /* SW 版本更替可能让页面中途重载一次（并行会话在推版本号）：
             重载后 XZ.data 短暂为空，轮询这一拍吃掉异常接着等。 */
          let n = -1;
          try { n = await ev(`XZ.chat().msgs.length`); } catch (e) { n = -1; }
          if (n > n0) return true;
        }
        return false;
      })());
    await setNight(false);
    await ev(`XZ._nightOnReal && (XZ.nightOn = XZ._nightOnReal, true)`);

    console.log('\nG 刷新持久');
    await ev(`XZ.nightSetMode('auto'); XZ.nightSetNow(true)`);
    await nav();
    await hidePage();
    ok('重开页面：on/manual/exp 与 auto 档都在（load 白名单没漏）',
      await ev(`XZ.data.night.on === true && XZ.data.night.by === 'manual' && XZ.data.night.mode === 'auto' && typeof XZ.data.night.exp === 'string'`));
    ok('重开页面：nightOn 判据照走（夜里 true / 白天 false）',
      await ev(`(function(){
        XZ.data.night.exp = '2026-11-20'; XZ.save();   /* 与量具假钟那一晚对齐 */
        return { night: XZ.nightOn(new Date('2026-11-20T23:30:00')), day: XZ.nightOn(new Date('2026-11-20T12:00:00')) };
      })()`).then(v => v.night === true && v.day === false));
    await openDrawer();
    ok('底栏钮副标跟着报状态（夜里「开着」／白天「今晚生效」）',
      (await ev(`document.querySelector('.dw-foot .dw-tool[data-k="dnd"] small').textContent`)).indexOf('开着') > 0 ||
      (await ev(`document.querySelector('.dw-foot .dw-tool[data-k="dnd"] small').textContent`)).indexOf('今晚') > 0);
    await shot('_dnd_on.png');

    if (errors.length) {
      console.log('\n控制台异常 ' + errors.length + ' 条：');
      errors.slice(0, 8).forEach(e => console.log('  ' + e));
    }
    ok('全程无控制台异常', errors.length === 0, errors.length + ' 条');

    console.log('\n共 ' + (pass + fail) + ' 项：PASS ' + pass + ' / FAIL ' + fail);
    chrome.kill();
    process.exit(fail ? 1 : 0);
  } catch (e) {
    console.log('FATAL ' + (e && e.message || e));
    try { chrome.kill(); } catch (e2) {}
    process.exit(2);
  }
})();
