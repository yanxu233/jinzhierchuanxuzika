/* ===========================================================
   _probe_device_panel.cjs — 「设置」面板（2026-11-20 晚；2026-11-28 重做成全部功能目录）
   跑法：node tools/_probe_device_panel.cjs   （需 8766 已起 http.server）

   看四件事：
     A 抽屉：两组（其他功能 / 这一位），「这一位」五行（美化设置 · 回复设置 ·
       AI 出题 · 音效设置 · 通话设置与 MiniMax 语音，后两行 2026-12-15 合并），底栏七枚图标钮、末枚 data-k=device（不再是 perm）；
     B 点齿轮 → 「设置」页＝侧边栏式的全部功能目录：只剩悬浮小窗 / 这台设备两组，
       设备行的 data-k 与旧版一字不差（回复设置仍叫 ta；MiniMax／音效／通话 2026-12-05 移去「这一位」）；
       每行副标题都有字，版本那行报的是当前版本；
     C 侧边栏「这一位」点「音效设置」→ 那一层打开（标题「音效设置」；2026-12-05 从设备页移来）；
     D 屏幕适配从这一页进（设备组里那一行）；抽屉里没有第二处入口。
   顺带截三张图到 _shots/_dv_*.png，肉眼对一遍排布。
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
const PROFILE = path.join(os.tmpdir(), 'xz-dvp-' + Date.now());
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
    '--disable-extensions', '--no-proxy-server',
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
    /* ⚠ 有些机器上 Chrome 会带一个 chrome-extension://…/audio.html（type 也是 page）：
       取第一枚 page 会连到扩展页，导航与 evaluate 都静默不响应。只认 about:blank 或 http。 */
    const page = (list || []).find(t => t.type === 'page' && t.url === 'about:blank') ||
      (list || []).find(t => t.type === 'page' && !/^(chrome|devtools|chrome-extension):/.test(t.url));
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
      const r = await send('Page.captureScreenshot', { format: 'png' });
      try {
        if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });
        fs.writeFileSync(path.join(OUT, name), Buffer.from(r.result.data, 'base64'));
      } catch (e) { console.log('  (截图没存上 ' + name + '：' + e.message + ')'); }
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const nav = async () => {
      const token = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + (BASE.indexOf('?') < 0 ? '?' : '&') + '_to=' + token + '#/home' });
      for (let i = 0; i < 80; i++) {
        if (await ev(`location.search.indexOf(${JSON.stringify(token)}) >= 0 && !!document.querySelector('.cx-nav')`)) { await sleep(400); return; }
        await sleep(150);
      }
      throw new Error('页面没挂起来 url=' + (await ev('location.href')) + ' state=' + JSON.stringify(await ev(`({xz:typeof XZ,view:window.XZ&&XZ.view,nav:!!document.querySelector('.cx-nav'),body:document.body&&document.body.className,html:document.body?document.body.innerHTML.slice(0,120):''})`)));
    };
    await nav();
    /* 开屏退场：等那层不再吃点击 */
    for (let i = 0; i < 40; i++) {
      if (await ev(`(()=>{var b=document.querySelector('.boot');return !b||getComputedStyle(b).display==='none'||getComputedStyle(b).opacity==='0'})()`)) break;
      await sleep(150);
    }

    console.log('\nA 抽屉结构');
    await ev(`XZ.openDrawer()`);
    await sleep(320);
    await shot('_dv_drawer.png');
    ok('抽屉只剩两组', await ev(`document.querySelectorAll('.dw-grp').length`) === 2,
      await ev(`[].map.call(document.querySelectorAll('.dw-gt'),e=>e.textContent).join(' / ')`));
    ok('「这一位」五行（美化设置 · 回复设置 · 音效设置 · 通话设置与 MiniMax 语音 · AI 出题——2026-12-18 AI 出题挪到最末）',
      await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`) === 'appearance,perm,sound,callvoice,askai');
    ok('反向对照：老三行 beauty/fgbeauty/sitetheme 已并进外观，deco 那行也收了',
      await ev(`['beauty','fgbeauty','sitetheme','deco'].every(function(k){return !document.querySelector('.drawer-item[data-k="'+k+'"]');})`));
    ok('抽屉里没有「这台设备」组', await ev(`![].some.call(document.querySelectorAll('.dw-gt'),e=>e.textContent==='这台设备')`));
    ok('抽屉里没有「设置」那一格', await ev(`![].some.call(document.querySelectorAll('.dw-gt'),e=>e.textContent==='设置')`));
    ok('音效设置与通话设置行已在抽屉「这一位」里（设备页不再各摆一处）',
      await ev(`!!document.querySelector('.drawer-item[data-k="sound"]') && !!document.querySelector('.drawer-item[data-k="callvoice"]')`));
    ok('抽屉里没有屏幕适配那一行了', await ev(`!document.querySelector('.drawer-item[data-k="screen"]')`));
    ok('底栏六枚钮（天气换成消息提醒，2026-12-15）', await ev(`document.querySelectorAll('.dw-foot .dw-tool').length`) === 6);
    ok('最右那枚＝这台设备（齿轮）', await ev(`!!document.querySelector('.dw-tool[data-k="device"]')`));
    ok('反向对照：齿轮不再挂 perm', await ev(`!document.querySelector('.dw-tool[data-k="perm"]')`));

    console.log('\nB 点齿轮 → #/settings（v153：真路由，不是弹层）');
    await ev(`document.querySelector('.dw-tool[data-k="device"]').click()`);
    await sleep(460);
    ok('抽屉收起来了', await ev(`!document.querySelector('.drawer-ov')`));
    ok('落在设置路由 #/settings', await ev(`XZ.view === 'settings' && location.hash.indexOf('#/settings') === 0`),
      await ev(`location.hash`));
    ok('页标题＝设置（.tb-title）', (await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`)) === '设置',
      await ev(`(document.querySelector('.topbar .tb-title')||{}).textContent`));
    ok('不是弹层（没有 .sheet）', await ev(`!document.querySelector('.sheet')`));
    /* v180：悬浮小窗有自己的分类；设置页两组（悬浮小窗 / 这台设备），
       设备组里不再混着聊天小窗与通话小窗。 */
    ok('两组目录：悬浮小窗 / 这台设备',
      await ev(`[].map.call(document.querySelectorAll('#dvList > .dv-grp'),e=>e.getAttribute('data-grp')).join('/')`) === 'float/dev',
      await ev(`[].map.call(document.querySelectorAll('#dvList > .dv-grp .pcard-hd'),e=>e.textContent).join(' | ')`));
    /* v171：备份轻提醒——不新增 .dv-row，只按 lastExportAt 出一行静态 .hint */
    const bk0 = await ev(`(function(){var h=document.querySelector('.st-body > .st-backup');
      return h?{k:h.getAttribute('data-backup'),t:h.textContent.trim()}:null;})()`);
    ok('设置页有备份提醒一行（不占目录行）', bk0 && /备份|导出/.test(bk0.t), JSON.stringify(bk0));
    const bkRows = await ev(`document.querySelectorAll('#dvList .dv-row').length`);
    await ev(`(function(){ XZ.data.lastExportAt=0; XZ.go('home'); })()`); await sleep(300);
    await ev(`XZ.go('settings')`); await sleep(420);
    const bkNever = await ev(`(function(){var h=document.querySelector('.st-body > .st-backup');
      return {k:h&&h.getAttribute('data-backup'),t:h&&h.textContent.trim()};})()`);
    ok('没导出过：明说会丢', bkNever.k === 'never' && /换机|清掉/.test(bkNever.t), JSON.stringify(bkNever));
    await ev(`(function(){ XZ.data.lastExportAt=Date.now()-20*86400000; XZ.go('home'); })()`); await sleep(300);
    await ev(`XZ.go('settings')`); await sleep(420);
    const bkOld = await ev(`(function(){var h=document.querySelector('.st-body > .st-backup');
      return {k:h&&h.getAttribute('data-backup'),t:h&&h.textContent.trim()};})()`);
    ok('超过 14 天：报「没备份了」', bkOld.k === 'old' && /没备份了/.test(bkOld.t), JSON.stringify(bkOld));
    await ev(`(function(){ XZ.data.lastExportAt=Date.now(); XZ.go('home'); })()`); await sleep(300);
    await ev(`XZ.go('settings')`); await sleep(420);
    const bkFresh = await ev(`(function(){var h=document.querySelector('.st-body > .st-backup');
      return {k:h&&h.getAttribute('data-backup'),t:h&&h.textContent.trim(),
        sub:(document.querySelector('.dv-row[data-k="export"] .dl small')||{}).textContent||''};})()`);
    ok('刚导出过：只报时间，不吓人', bkFresh.k === 'fresh' && !/没备份了/.test(bkFresh.t) && /上次导出/.test(bkFresh.t), JSON.stringify(bkFresh));
    ok('导出那行副标也带上次时间（未加新行）',
      /上次/.test(bkFresh.sub) && (await ev(`document.querySelectorAll('#dvList .dv-row').length`)) === bkRows,
      JSON.stringify({sub:bkFresh.sub, before:bkRows}));
    ok('反向对照：侧边栏已有的功能组与这一位组都不在设置页',
      await ev(`['cards','letter','divine','period','cardlib','records','appearance','ta','cabinet','box','glyph'].every(function(k){return !document.querySelector('.dv-row[data-k="'+k+'"]');})`));
    ok('反向对照：没有 data-grp=fun / who 的组', await ev(`!document.querySelector('#dvList > .dv-grp[data-grp="fun"]') && !document.querySelector('#dvList > .dv-grp[data-grp="who"]')`));
    /* ⚠ 只钉「该有的都在、次序对」，不钉精确行数/精确串：并行会话会往设备组加行，
       钉死会让别人的改动误红。 */
    const devKeys = String(await ev(`[].map.call(document.querySelectorAll('#dvList > .dv-grp[data-grp="dev"] .dv-row'),e=>e.dataset.k).join(',')`)).split(',');
    const floatKeys = String(await ev(`[].map.call(document.querySelectorAll('#dvList > .dv-grp[data-grp="float"] .dv-row'),e=>e.dataset.k).join(',')`)).split(',');
    ok('悬浮小窗组＝聊天小窗 / 通话小窗，且设备组里不再有这两行',
      floatKeys.join(',') === 'chatfloat,callfloat' && devKeys.indexOf('chatfloat') < 0 && devKeys.indexOf('callfloat') < 0,
      'float=' + floatKeys.join(','));
    /* v270：notify／dnd 两行撤掉（侧边栏底栏本来就有这两枚），钉「不在」；weather 用户没点名，仍在。
       2026-12-03：屏幕适配／开屏图片从「设置」组撤走（用户圈图移进美化设置），钉「不在」；
       底栏按钮本就在路由 wire 分叉里，数据 k 不再有目录行。 */
    /* 2026-12-30 三改：消息提醒在设置目录摆回一条只读摘要行（平台+保活开/关），点开同一整页。 */
    ok('设置目录有消息提醒摘要行（平台 + 保活开关摘要）；夜间免打扰行仍不在',
      await ev(`(function(){var r=document.querySelector('#dvList .dv-row[data-k="notify"]');return !!r && /(APK 原生|网页版) · 保活[开关]/.test((r.querySelector('small')||{}).textContent||'') && !document.querySelector('#dvList .dv-row[data-k="dnd"]');})()`));
    ok('反向对照：设置页不再有屏幕适配 / 开屏图片 / 底栏按钮行',
      await ev(`!document.querySelector('#dvList .dv-row[data-k="screen"]') && !document.querySelector('#dvList .dv-row[data-k="bootpic"]') && !document.querySelector('#dvList .dv-row[data-k="barbtn"]')`));
    const devHas = ['lang', 'storage', 'version', 'export', 'import']
      .every(function (k) { return devKeys.indexOf(k) >= 0; });
    const devOrder = ['lang', 'storage', 'version', 'export', 'import']
      .map(function (k) { return devKeys.indexOf(k); });
    /* 2026-12-05：MiniMax 语音整行搬进侧边栏「这一位」（用户口径），设备组不再摆第二处
       （抽屉那半由上面 A 段「这一位」三行那一条钉住）。 */
    ok('反向对照：MiniMax 语音已不在设备组',
      devKeys.indexOf('minimax') < 0, devKeys.join(','));
    /* 2026-12-05 同口径：音效设置／通话设置也搬进「这一位」了，设备组不再各留一行。 */
    ok('反向对照：音效设置 / 通话设置已不在设备组',
      devKeys.indexOf('sound') < 0 && devKeys.indexOf('callset') < 0, devKeys.join(','));
    ok('设备组全在，顺序照旧（weather 已撤行）',
      devHas && devOrder.every(function (v, i) { return i === 0 || v > devOrder[i - 1]; }) && devKeys.indexOf('ta') < 0,
      devKeys.join(','));
    ok('至少十行（设备组；并行会话可再加）', (await ev(`document.querySelectorAll('.dv-row').length`)) >= 10,
      await ev(`document.querySelectorAll('.dv-row').length`));
    ok('每行都有副标题', await ev(`[].every.call(document.querySelectorAll('.dv-row small'),e=>e.textContent.trim().length>0)`));
    ok('版本那行报当前版本', (await ev(`document.querySelector('.dv-row[data-k="version"] small').textContent`)).indexOf('v' + await ev(`XZ.VERSION`)) === 0,
      await ev(`document.querySelector('.dv-row[data-k="version"] small').textContent`));
    ok('每行行尾都有 ›', await ev(`document.querySelectorAll('.dv-row .dv-go').length === document.querySelectorAll('.dv-row').length`));
    /* v161：字卡库那行连「N 张」一起退场了；这个信息仍在侧边栏那一行上。 */
    ok('设置页不再有字卡库行尾信息', await ev(`document.querySelectorAll('.dv-row .dv-info').length`) === 0);
    /* 开屏退场 700ms 之后才落「公告」（.hello，3 秒自己收），常压在截图正中间；
       等它走完再清一次，只为图干净，不是断言的一部分。 */
    await sleep(3400);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn, button');if(b)b.click();else c.remove();}try{if(XZ.season&&XZ.season.setWeather)XZ.season.setWeather('none');}catch(e){}return 1;})()`);
    await sleep(320);
    await shot('_dv_panel.png');

    console.log('\nB2 目录与侧边栏是同一副行语言（2026-11-28）');
    const rowGeo = await ev(`(function(){
      var b=document.querySelector('.dv-row'), dl=b.querySelector('.dl'), cs=getComputedStyle(dl),
          ic=b.querySelector('.di'), di=getComputedStyle(ic);
      return { name: cs.fontSize, weight: cs.fontWeight, icon: di.width, iconShadow: di.boxShadow, iconBg: di.backgroundColor };
    })()`);
    /* 2026-12-24 v523：设置页改成现代玻璃分组卡 + 紧凑行——行名 14.5/500、图标砖 36 格
       （有底有边有内高光）；这里跟新口径复核，别按旧 16/400、裸线 32 判红。 */
    ok('行名 14.5px / 500（设置页紧凑行口径）',
      !!rowGeo && rowGeo.name === '14.5px' && rowGeo.weight === '500', JSON.stringify(rowGeo));
    ok('图标砖 36 格、有底块与内高光',
      !!rowGeo && rowGeo.icon === '36px' && rowGeo.iconShadow !== 'none' && rowGeo.iconBg !== 'rgba(0, 0, 0, 0)', JSON.stringify(rowGeo));
    /* v152 首版把 width 写成 auto，<button> 的 shrink-to-fit 让 › 缩到名字后面跟着字跑；
       这里钉住「› 贴行右缘」——这枚箭头是「点了进下一层」的承诺，位置错了整页就散。 */
    const goGap = await ev(`(function(){
      var b=document.querySelector('.dv-row'), go=b.querySelector('.dv-go');
      return Math.round(b.getBoundingClientRect().right - go.getBoundingClientRect().right);
    })()`);
    ok('行尾 › 贴在行右缘（不是跟着名字跑）', typeof goGap === 'number' && goGap >= 0 && goGap <= 24, goGap + 'px');
    ok('反向对照：旧三段页签条已退场', await ev(`!document.querySelector('#dvTabs') && document.querySelectorAll('.dv-tabs').length === 0`));
    ok('反向对照：没有行是收起的（全部摊开）', await ev(`document.querySelectorAll('.dv-row[hidden]').length`) === 0);
    /* 页标题字体债（v153）：.tb-title 收到无衬线 500，别再落回宋体 Heavy + 合成粗体。 */
    const ttlF = await ev(`(function(){
      var cs=getComputedStyle(document.querySelector('.topbar .tb-title'));
      return { fam: cs.fontFamily, w: cs.fontWeight };
    })()`);
    ok('页标题走无衬线 500（不再衬线+合成粗体）',
      !!ttlF && /Sans|Heiti|PingFang|system-ui/i.test(ttlF.fam) && ttlF.w === '500', JSON.stringify(ttlF));

    console.log('\nB3 子面板 / 子路由返回都落回设置页（v153 的真因）');
    /* 2026-12-05：音效设置那一行已搬去侧边栏「这一位」——从抽屉进，返回仍要落回**设置页**
       （抽屉从哪一页都开得出来，关掉子面板照旧回原页）。 */
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="sound"]').click()`);
    await sleep(460);
    await ev(`document.querySelector('.sheet-back').click()`);
    await sleep(460);
    ok('返回落回设置页（不是聊天页）',
      (await ev(`XZ.view`)) === 'settings' && (await ev(`!!document.querySelector('.dv-list')`)) === true,
      await ev(`XZ.view + ' ' + location.hash`));
    /* v161：字卡库那行已从设置页退场；改从侧边栏那行进同一路由，返回仍落回设置页。 */
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="cards"]').click()`);
    await sleep(900);
    ok('侧边栏的「字卡库」进得到', (await ev(`XZ.view`)) === 'cards', await ev(`XZ.view`));
    await ev(`XZ.back('home')`);
    await sleep(900);
    ok('从字卡库返回又落回设置页', (await ev(`XZ.view`)) === 'settings',
      await ev(`XZ.view + ' ' + location.hash`));
    /* 真点顶栏返回键（不是只叫 XZ.back）——用户手上走的是这一条。 */
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="cards"]').click()`);
    await sleep(700);
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`);
    await sleep(800);
    ok('点顶栏返回键也落回设置页', (await ev(`XZ.view`)) === 'settings',
      await ev(`XZ.view + ' ' + location.hash`));

    console.log('\nC 音效设置那一层（2026-12-05 起入口在侧边栏「这一位」）');
    await ev(`XZ.openDrawer()`); await sleep(320);
    await ev(`document.querySelector('.drawer-item[data-k="sound"]').click()`);
    await sleep(420);
    ok('打开音效设置', (await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`)) === '音效设置与通话铃声');
    /* 音效设置 2026-11-21 入 v80 面板骨架：节＝一张 .pcard 卡，节题 .pcard-hd（旧 .sec-hd 退役） */
    ok('音效三节都在', await ev(`document.querySelectorAll('.sheet .pcard-hd').length`) >= 3,
      await ev(`document.querySelectorAll('.sheet .pcard-hd').length`));
    await shot('_dv_sound.png');
    await ev(`XZ.closeSheet()`);

    console.log('\nD 屏幕适配 / 回复设置：两处入口各开得开，关掉都回设置页');
    /* D 起点：B3 收尾已回到设置页。抽屉从任何一页都开得出来，这里只查它的两件事。 */
    await ev(`XZ.openDrawer()`);
    await sleep(300);
    ok('抽屉里没有「设置」那一格（底栏齿轮才是唯一入口）',
      await ev(`![].some.call(document.querySelectorAll('.dw-gt'),e=>e.textContent==='设置')`));
    /* 2026-11-28 用户口径：「侧边栏把【回复设置】移动到【外观】下面」——
       抽屉里这一行回来了（data-k="perm"），不是「设置」那一格。 */
    ok('抽屉「这一位」里有回复设置一行（排在外观下面）',
      await ev(`(function(){var g=[].filter.call(document.querySelectorAll('.dw-grp'),function(x){var t=x.querySelector('.dw-gt');return t&&t.textContent==='这一位';})[0];return g?[].map.call(g.querySelectorAll('.drawer-item'),function(e){return e.dataset.k;}).join(','):'';})()`) === 'appearance,perm,sound,callvoice,askai');
    /* 那行真点得开（抽屉收、整页起），关掉落回**设置页**。 */
    await ev(`document.querySelector('.drawer-item[data-k="perm"]').click()`);
    /* v157：抽屉那行也走 #/ta 路由（不再是弹层）。 */
    for (let i = 0; i < 60; i++) {
      if (await ev(`XZ.view === 'ta' && !!document.querySelector('.pane-host .ta-row')`).catch(() => false)) break;
      await sleep(120);
    }
    ok('抽屉那行点开也是 #/ta（抽屉已收）',
      (await ev(`XZ.view`)) === 'ta' && !(await ev(`!!document.querySelector('.drawer-ov')`)),
      await ev(`XZ.view`));
    await ev(`document.querySelector('.topbar .tb[data-go]').click()`);
    await sleep(700);
    ok('从回复设置返回落回设置页', (await ev(`XZ.view`)) === 'settings' && (await ev(`!!document.querySelector('.dv-list')`)) === true,
      await ev(`XZ.view`));

    /* 2026-12-03：屏幕适配一行从「设置 → 这台设备」移进「美化设置 → 页」末尾那节，
       从美化设置点开；整页壳关掉落回聊天页（美化层被整页壳顶掉）。 */
    await ev(`XZ.openBeautySettings('dev'); true`);
    await sleep(500);
    await ev(`document.querySelector('[data-dev="screen"]').click()`);
    await sleep(420);
    ok('打开的是「屏幕适配」整页', (await ev(`(document.querySelector('.sheet-full .sheet-hd b')||{}).textContent`)) === '屏幕适配');
    ok('两根滑杆＋隐藏开关都在',
      await ev(`!!document.querySelector('#sfTop') && !!document.querySelector('#sfPan') && !!document.querySelector('#sfHide')`));
    await ev(`XZ.closeSheet()`);
    await sleep(280);
    /* 这一段是在设置页（路由）上开的：整页壳关掉落回设置页，不是聊天页。 */
    ok('关掉屏幕适配落回设置页', (await ev(`XZ.view`)) === 'settings', await ev(`XZ.view + ' ' + location.hash`));

    /* v161：回复设置／外观那几行随「这一位」整组从设置页退场；
       回复设置仍从侧边栏那一行（perm）进 #/ta——上面 D 段已经真点过。 */
    ok('反向对照：设置页不再有回复设置行（ta）', await ev(`!document.querySelector('.dv-row[data-k="ta"]')`));
    ok('反向对照：设置页不再有外观那一行', await ev(`!document.querySelector('.dv-row[data-k="appearance"]')`));

    /* v270：notify／dnd 两行从目录撤掉（侧边栏底栏本来就有这两枚），面板仍从侧边栏那两口开；
       2026-12-03 weather 按同一口径撤行：侧边栏那枚云雨钮照旧开得出整张天气面板。 */
    for (var t of ['notify', 'dnd']) {
      await ev(`XZ.` + (t === 'notify' ? 'openNotifySettings' : 'openNightPanel') + `()`);
      await sleep(460);
      var ttl = await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`);
      ok('侧边栏口的 ' + t + ' 面板开得开（标题非空）', !!ttl, ttl);
      await ev(`XZ.closeSheet()`);
      await sleep(260);
      ok(t + ' 关掉仍回设置页', (await ev(`XZ.view`)) === 'settings', await ev(`XZ.view`));
    }
    ok('反向对照：设置页不再有天气行', await ev(`!document.querySelector('.dv-row[data-k="weather"]')`));
    await ev(`XZ.openWeather()`);
    await sleep(460);
    var ttl = await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`);
    ok('侧边栏口的 weather 面板开得开（标题非空）', !!ttl, ttl);
    await ev(`XZ.closeSheet()`);
    await sleep(260);
    ok('weather 关掉仍回设置页', (await ev(`XZ.view`)) === 'settings', await ev(`XZ.view`));

    console.log('\nE 悬浮小窗整页（2026-11-29 v180）');
    /* 设置页这一行不再开一张薄面板，而是整页：预览＋三张卡。
       浏览器里（没有 XZAndroid）也能调，只是浮不出来——这一条正好测无桥态。 */
    await ev(`XZ.go('settings')`); await sleep(360);
    await ev(`document.querySelector('.dv-row[data-k="chatfloat"]').click()`); await sleep(420);
    ok('聊天小窗那行开的是整页「悬浮小窗」',
      (await ev(`(document.querySelector('.sheet-full .sheet-hd b')||{}).textContent`)) === '悬浮小窗',
      await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`));
    /* 2026-12-05：三档聊天样子之外多了三种陪伴样子（看着你 / 呼吸 / 夜间），共六枚。 */
    ok('六种模式都在（聊天窗 / 字幕 / 小卡 / 看着你 / 呼吸 / 夜间）',
      (await ev(`document.querySelectorAll('#cfMode button').length`)) === 6);
    ok('三档大小都在', (await ev(`document.querySelectorAll('#cfSize button').length`)) === 3);
    ok('透明度 / 出现时机 / 位置复位都在',
      await ev(`!!document.querySelector('#cfAlpha') && document.querySelectorAll('#cfWhen button').length===2 && !!document.querySelector('#cfPosReset')`));
    ok('浏览器里明说「网页版站内浮窗」（不再只写 APK）',
      await ev(`document.body.textContent.indexOf('网页版')>=0 && document.body.textContent.indexOf('网页版站内浮窗')>=0`));
    await ev(`document.querySelector('#cfMode [data-cf-mode="card"]').click()`); await sleep(180);
    ok('点「联系人小卡」：落档并换预览',
      (await ev(`XZ.apkFloatMode()`)) === 'card' &&
      (await ev(`document.getElementById('cfMock').className`)).indexOf('cf-mock--card') >= 0,
      await ev(`document.getElementById('cfMock').className`));
    await ev(`document.querySelector('#cfSize [data-cf-size="large"]').click()`); await sleep(180);
    ok('点「大」：落档并换预览',
      (await ev(`XZ.apkFloatSize()`)) === 'large' &&
      (await ev(`document.getElementById('cfMock').className`)).indexOf('cf-mock--large') >= 0);
    await ev(`(function(){var b=document.querySelector('#cfAlpha');b.value='70';b.dispatchEvent(new Event('input',{bubbles:true}));})()`); await sleep(160);
    ok('透明度写本机并当场落在预览上',
      (await ev(`localStorage.getItem('xuzika-chatfloat-alpha')`)) === '70' &&
      (await ev(`document.getElementById('cfMock').style.opacity`)) === '0.7' &&
      (await ev(`(document.querySelector('#cfAlphaVal')||{}).textContent`)) === '70%');
    await ev(`document.querySelector('#cfWhen [data-cf-when="new"]').click()`); await sleep(160);
    ok('「只在新消息时」写本机', (await ev(`localStorage.getItem('xuzika-chatfloat-when')`)) === 'new');
    /* 大小在预览里定（v186）：＋/− 与拖右下角都写 xuzika-chatfloat-custom，
       预览当场变大，预设丸全部取消选中；再点预设就清掉自由尺寸。 */
    const sz0 = await ev(`(function(){var m=document.getElementById('cfMock');return {w:m.offsetWidth,h:m.offsetHeight,val:(document.querySelector('#cfSizeVal')||{}).textContent};})()`);
    await ev(`document.querySelector('#cfSizePlus').click()`); await sleep(180);
    const sz1 = await ev(`(function(){var m=document.getElementById('cfMock');var o=JSON.parse(localStorage.getItem('xuzika-chatfloat-custom')||'{}');var k=XZ.apkFloatMode();
      return {w:m.offsetWidth,h:m.offsetHeight,val:(document.querySelector('#cfSizeVal')||{}).textContent,c:o[k],on:document.querySelectorAll('#cfSize .on').length};})()`);
    ok('＋ 把预览尺寸写成本机自由尺寸（预览当场变大）',
      !!sz1 && !!sz1.c && sz1.w > sz0.w && /×/.test(sz1.val) && sz1.on === 0,
      JSON.stringify({before: sz0, after: sz1}));
    const sz2 = await ev(`(function(){var h=document.querySelector('#cfResize'),m=document.getElementById('cfMock');var id=1;
      function pe(t,x,y){return new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:id,pointerType:'mouse',button:0});}
      var w0=m.offsetWidth;h.dispatchEvent(pe('pointerdown',100,100));h.dispatchEvent(pe('pointermove',140,130));h.dispatchEvent(pe('pointerup',140,130));
      var o=JSON.parse(localStorage.getItem('xuzika-chatfloat-custom')||'{}'),k=XZ.apkFloatMode();
      return {w0:w0,w:m.offsetWidth,c:o[k]};})()`);
    await sleep(160);
    ok('拖预览右下角也会写自定义尺寸', !!sz2 && !!sz2.c && sz2.w > sz2.w0, JSON.stringify(sz2));
    await ev(`document.querySelector('#cfSize [data-cf-size="medium"]').click()`); await sleep(180);
    const sz3 = await ev(`(function(){var o=JSON.parse(localStorage.getItem('xuzika-chatfloat-custom')||'{}'),k=XZ.apkFloatMode();
      var on=document.querySelector('#cfSize .on');return {has:!!o[k],on:on&&on.getAttribute('data-cf-size')};})()`);
    ok('点预设清掉自由尺寸并选中该档', !!sz3 && !sz3.has && sz3.on === 'medium', JSON.stringify(sz3));
    /* 真鼠标按在把手上：stage 是 pointer-events:none，只有 .xf-grip 收回 auto；
       合成 PointerEvent 测不出命中，这里用 Input.dispatchMouseEvent 真按。 */
    const hr = await ev(`(function(){var r=document.querySelector('#cfResize').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
    const rw0 = await ev(`document.getElementById('cfMock').offsetWidth`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: hr.x, y: hr.y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: hr.x + 36, y: hr.y + 24, button: 'left' });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: hr.x + 36, y: hr.y + 24, button: 'left', clickCount: 1 });
    await sleep(240);
    const rw1 = await ev(`(function(){var o=JSON.parse(localStorage.getItem('xuzika-chatfloat-custom')||'{}'),k=XZ.apkFloatMode();
      return {w:document.getElementById('cfMock').offsetWidth,c:o[k]};})()`);
    ok('真鼠标按在预览把手上也拖得动（stage pointer-events:none 没挡）',
      !!rw1 && !!rw1.c && rw1.w > rw0 && rw1.w !== rw0, JSON.stringify({ before: rw0, after: rw1 }));
    await ev(`document.querySelector('#cfSize [data-cf-size="medium"]').click()`); await sleep(160);
    ok('预览报的是这一位的真名与最后一句',
      (await ev(`(function(){var m=document.getElementById('cfMock');var n=document.querySelector('.cf-chd b');return {n:n&&n.textContent,t:m&&m.textContent};})()`)).n ===
      (await ev(`(XZ.contact(XZ.data.activeChat)||{}).name || 'TA'`)));
    await ev(`XZ.closeSheet()`); await sleep(260);
    await ev(`document.querySelector('.dv-row[data-k="callfloat"]').click()`); await sleep(480);
    ok('通话小窗那行落到通话卡（页内已滚过去）',
      (await ev(`(function(){var h=document.querySelector('.sheet-bd');return !!(h&&h.scrollTop>20&&document.querySelector('#cfCallCard'));})()`)) === true,
      await ev(`(function(){var h=document.querySelector('.sheet-bd');return h?h.scrollTop:-1;})()`));
    await ev(`XZ.closeSheet()`); await sleep(220);

    console.log('\nF 网页版站内浮窗（2026-11-29 v188）');
    /* 浏览器里没有系统浮层；离开聊天页后应在右下角出现一枚站内浮窗。 */
    await ev(`(function(){
      XZ.apkFloatSetWhen('always'); XZ.apkFloatSetMode('chat'); XZ.apkFloatSetSize('medium');
      XZ.apkFloatSet(true);
      var cid=XZ.data.activeChat||'c0';
      XZ.push('ta','网页浮窗测试', null, cid);
      return true;
    })()`);
    await ev(`XZ.go('cards')`); await sleep(1100);
    const wf1 = await ev(`(function(){var e=document.querySelector('#xzWebFloat');if(!e)return null;
      var cs=getComputedStyle(e);
      return {display:cs.display,cls:e.className,w:e.offsetWidth,h:e.offsetHeight,
        input:!!e.querySelector('.wf-input'),left:e.style.left,top:e.style.top};})()`);
    ok('离开聊天页出现网页浮窗（聊天窗模式，真尺寸）',
      !!wf1 && wf1.display === 'flex' && /wf--chat/.test(wf1.cls) && wf1.input && wf1.w >= 200 && wf1.h >= 160,
      JSON.stringify(wf1));
    /* 手机宽度下聚焦输入框：浮窗先挪到上方，免得被软键盘盖住；失焦回原位。 */
    await ev(`(function(){var e=document.querySelector('#xzWebFloat');var i=e&&e.querySelector('.wf-input');if(i)i.focus();return true;})()`);
    await sleep(220);
    const wfTop = await ev(`parseFloat(document.querySelector('#xzWebFloat').style.top)`);
    ok('手机宽度聚焦输入框：浮窗先挪到上方', typeof wfTop === 'number' && wfTop <= 20, wfTop + 'px');
    await ev(`(function(){var i=document.querySelector('#xzWebFloat .wf-input');if(i)i.blur();return true;})()`);
    await sleep(260);
    const wfTop2 = await ev(`parseFloat(document.querySelector('#xzWebFloat').style.top)`);
    ok('失焦回原来的位置', typeof wfTop2 === 'number' && wfTop2 > 20, wfTop2 + 'px');
    await ev(`XZ.apkFloatSetMode('caption')`); await sleep(900);
    const wf2 = await ev(`(function(){var e=document.querySelector('#xzWebFloat');return e?{display:getComputedStyle(e).display,cls:e.className}:null;})()`);
    ok('切字幕横条：同一枚浮窗换形', !!wf2 && wf2.display === 'flex' && /wf--caption/.test(wf2.cls), JSON.stringify(wf2));
    await ev(`XZ.apkFloatSetMode('card')`); await sleep(900);
    const wf3 = await ev(`(function(){var e=document.querySelector('#xzWebFloat');return e?{display:getComputedStyle(e).display,cls:e.className}:null;})()`);
    ok('切联系人小卡：同一枚浮窗换形', !!wf3 && wf3.display === 'flex' && /wf--card/.test(wf3.cls), JSON.stringify(wf3));
    await ev(`XZ.apkFloatSetMode('chat')`); await sleep(900);
    await ev(`(function(){var e=document.querySelector('#xzWebFloat');var i=e&&e.querySelector('.wf-input');if(!i)return false;
      var s=XZ.settingsOf(XZ.data.activeChat); s.rnProb=0; s.rcProb=0; s.bubbles='1';
      i.value='网页浮窗回一句'; i.closest('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); return true;})()`);
    await sleep(400);
    const wfSent = await ev(`(function(){var cid=XZ.data.activeChat;return (XZ.chat(cid).msgs||[]).some(function(m){return m.from==='me'&&m.text==='网页浮窗回一句';});})()`);
    ok('浮窗里能直接回一句（落进同一本账）', wfSent === true);
    /* 离开聊天页也要能收到回话：浮窗 tick 帮着走 cxReplay。 */
    const sentT = await ev(`(function(){var ms=XZ.chat(XZ.data.activeChat).msgs;for(var i=ms.length-1;i>=0;i--){if(ms[i].from==='me'&&ms[i].text==='网页浮窗回一句')return ms[i].t;}return 0;})()`);
    await sleep(3600);
    const wfReply = await ev(`(function(){var ms=XZ.chat(XZ.data.activeChat).msgs||[];var t=` + sentT + `;return ms.some(function(m){return m.from!=='me'&&m.t>=t;});})()`);
    ok('人在别的页面，TA 的回话也能落到浮窗里', wfReply === true, 'sentT=' + sentT);
    /* 小球：头行「−」收成 54px 头像球，点球展开；「+」摊出图片/拍一拍/表情。 */
    await ev(`(function(){var e=document.querySelector('#xzWebFloat');var b=e&&e.querySelector('[data-wf="min"]');if(b)b.click();return true;})()`); await sleep(300);
    const wfBall = await ev(`(function(){var e=document.querySelector('#xzWebFloat');if(!e)return null;var cs=getComputedStyle(e);
      return {dis:cs.display,cls:e.className,w:e.offsetWidth,h:e.offsetHeight};})()`);
    ok('头行「−」收成头像球（54×54）', !!wfBall && wfBall.dis === 'flex' && /wf--ball/.test(wfBall.cls) && wfBall.w === 54 && wfBall.h === 54, JSON.stringify(wfBall));
    await ev(`document.querySelector('#xzWebFloat').click()`); await sleep(300);
    const wfExpand = await ev(`(function(){var e=document.querySelector('#xzWebFloat');if(!e)return null;return {dis:getComputedStyle(e).display,cls:e.className};})()`);
    ok('点球展开回聊天窗', !!wfExpand && wfExpand.dis === 'flex' && /wf--chat/.test(wfExpand.cls), JSON.stringify(wfExpand));
    await ev(`(function(){var e=document.querySelector('#xzWebFloat');var p=e&&e.querySelector('[data-wf="plus"]');if(p)p.click();return true;})()`); await sleep(120);
    const wfPlus = await ev(`(function(){var e=document.querySelector('#xzWebFloat');var r=e&&e.querySelector('.wf-plusrow');
      return {dis:r?getComputedStyle(r).display:'',n:r?r.querySelectorAll('button').length:0,hasChat:!!(e&&e.querySelector('.wf-chat.is-plus'))};})()`);
    ok('「+」摊出图片/拍一拍/表情', !!wfPlus && wfPlus.dis === 'flex' && wfPlus.n === 3 && wfPlus.hasChat, JSON.stringify(wfPlus));
    await ev(`(function(){var e=document.querySelector('#xzWebFloat');var x=e&&e.querySelector('[data-wf="close"]');if(x)x.click();return true;})()`); await sleep(900);
    const wfOff = await ev(`(function(){var e=document.querySelector('#xzWebFloat');return e?getComputedStyle(e).display:'none';})()`);
    ok('点 × 收起，等新消息再回来', wfOff === 'none', wfOff);
    await ev(`(function(){var cid=XZ.data.activeChat;XZ.push('ta','新消息叫你回来',null,cid);return true;})()`); await sleep(900);
    const wfBack = await ev(`(function(){var e=document.querySelector('#xzWebFloat');return e?getComputedStyle(e).display:'none';})()`);
    ok('新消息把浮窗叫回来', wfBack === 'flex', wfBack);
    await ev(`XZ.go('home')`); await sleep(900);
    const wfHome = await ev(`(function(){var e=document.querySelector('#xzWebFloat');return e?getComputedStyle(e).display:'none';})()`);
    ok('回聊天页就收（不挡整页聊天）', wfHome === 'none', wfHome);
    await ev(`XZ.apkFloatSet(false)`);

    ok('无控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log('\n合计 PASS=' + pass + '  FAIL=' + fail);
  } catch (e) {
    fail++;
    console.error('\nERROR', e && e.stack || e);
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill('SIGKILL'); } catch (e) {}
  }
  process.exit(fail ? 1 : 0);
})();
