/* ===========================================================
   _probe_live_adjust.cjs — 美化「边看边调」量具（2026-11-29）
   用户口径「美化里也缺预览，还要都有边看边调，参考 mochi」：
   ① 外观「页面／壁纸／自己调」也有活预览（v152 曾撤，本轮翻案）；
   ② 美化页最前有「边看边调」入口，点开回真聊天页、底边一条可拖抽屉，
      控件写同一份 settings.look，改一格当场生效。
   跑法：node tools/_probe_live_adjust.cjs   （自己起 8813；图到 _shots/probe/）
   =========================================================== */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8813, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-liveadj-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c && !c.__err) { pass++; console.log('  PASS  ' + n + (x ? '  ' + x : '')); } else { fail++; console.log('  FAIL  ' + n + (x !== undefined ? '  ' + x : '') + (c && c.__err ? '  ' + c.__err : '')); } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) { } if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) { } await sleep(250); }
    /* 2026-12-05：有的机器 Chrome 会带一个 chrome-extension://…/audio.html（type 也是 page），
       取第一枚 page 会连到扩展页，导航与 evaluate 都不响应。只认 about:blank 或 http。 */
    const page = (list || []).find(t => t.type === 'page' && t.url === 'about:blank') ||
      (list || []).find(t => t.type === 'page' && !/^(chrome|devtools|chrome-extension):/.test(t.url));
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result && r.result.exceptionDetails) return { __err: r.result.exceptionDetails.text }; return r.result && r.result.result ? r.result.result.value : undefined; };
    const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.result.data, 'base64')); };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    for (let i = 0; i < 90; i++) { if (await ev(`typeof XZ === 'object' && !!document.querySelector('.view.cx')`)) break; await sleep(150); }
    await sleep(4200);
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();return 1;})()`);
    await ev(`location.hash = '#/appearance'`);
    for (let i = 0; i < 60; i++) { if ((await ev(`XZ.view`)) === 'appearance') break; await sleep(150); }

    console.log('\n[1] 美化页有活预览和边看边调入口');
    ok('美化设置页九枚页签（2026-12-03 多「屏幕」，2026-12-16 多「字体」）', (await ev(`document.querySelectorAll('#apTabs [data-tk]').length`)) === 9);
    ok('「边看边调」入口在控件上方', await ev(`!!document.querySelector('#lkLive')`));
    ok('聊天页有活预览', await ev(`!!document.querySelector('#lkPv .msg-bubble')`));
    await ev(`document.querySelector('#apTabs [data-tk="page"]').click()`); await sleep(450);
    ok('页面页也有活预览（v152 撤掉的接回来）', await ev(`!!document.querySelector('#lkPv .msg-bubble')`));
    ok('预览 sticky 常驻', (await ev(`getComputedStyle(document.querySelector('#lkPv')).position`)) === 'sticky');
    await ev(`(function(){var b=document.querySelector('.pane-body');if(b){b.scrollTop=220;b.dispatchEvent(new Event('scroll'));}return 1;})()`); await sleep(100);
    ok('滚到控件区预览收成一条', await ev(`document.querySelector('#lkPv').classList.contains('is-mini')`));
    await shot('live_adjust_preview');

    console.log('\n[2] 点入口回真聊天页、底边浮抽屉');
    await ev(`document.querySelector('#lkLive').click()`); await sleep(450);
    ok('回到聊天页', (await ev(`XZ.view`)) === 'chuanxun', await ev(`XZ.view`));
    ok('设置层已收掉', await ev(`!document.querySelector('.ov')`));
    ok('抽屉挂在 body 上', await ev(`document.querySelector('#xzLiveDock') && document.querySelector('#xzLiveDock').parentNode === document.body`));
    ok('抽屉有六段（气泡/栏位/屏幕/主题/横幅/装扮）', (await ev(`document.querySelectorAll('#xzlSec [data-s]').length`)) === 6);
    ok('各段控件齐（16 根滑杆十枚取色）', (await ev(`document.querySelectorAll('#xzLiveDock input[type=range]').length`)) === 16 &&
      (await ev(`document.querySelectorAll('#xzLiveDock input[type=color]').length`)) === 10,
      JSON.stringify(await ev(`[document.querySelectorAll('#xzLiveDock input[type=range]').length,document.querySelectorAll('#xzLiveDock input[type=color]').length]`)));

    console.log('\n[3] 控件改一格，真设置当场跟着变');
    await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="fs"]');i.value='24';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await sleep(80);
    ok('字号写进真 look', (await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).fs`)) === 24, await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).fs`));
    ok('读数跟着变', (await ev(`document.querySelector('#xzLiveDock input[data-k="fs"]').parentNode.querySelector('code').textContent`)) === '24px');
    await ev(`document.querySelector('#xzLiveDock input[data-k="fs"]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`); await sleep(80);
    ok('双击滑杆回随主题', !(await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).fs`)), JSON.stringify(await ev(`(XZ.lookOf(XZ.contactId()).ext||{}).fs`)));
    await ev(`document.querySelector('#xzlSec [data-s="chr"]').click()`); await sleep(60);
    ok('切栏位段：壁纸和顶栏控件出来', await ev(`!document.querySelector('[data-sb="chr"]').hidden && document.querySelector('[data-sb="bub"]').hidden`));
    await ev(`document.querySelector('#xzlSec [data-s="adj"]').click()`); await sleep(60);
    await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="cxTop"]');i.value='60';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="cxPanel"]');i.value='70';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    ok('屏幕段两根轴走屏幕适配的同一份账', (await ev(`XZ.cxTopShift()`)) === 60 && (await ev(`XZ.cxPanelH()`)) === 70,
      JSON.stringify(await ev(`[XZ.cxTopShift(),XZ.cxPanelH()]`)));
    await shot('live_adjust_dock');

    console.log('\n[4] 拖标题让位 / 收起 / 关闭');
    await ev(`(function(){var h=document.querySelector('#xzlHd');h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientY:400,pointerType:'mouse',button:0}));h.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientY:320,pointerType:'mouse'}));h.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,clientY:320,pointerType:'mouse'}));return 1;})()`);
    await sleep(80);
    ok('按住标题能往上拖让位', (await ev(`document.querySelector('#xzLiveDock').style.bottom`)) !== '76px', await ev(`document.querySelector('#xzLiveDock').style.bottom`));
    await ev(`document.querySelector('.xzl-fold').click()`); await sleep(60);
    ok('收起只留标题条', await ev(`document.querySelector('#xzLiveDock').classList.contains('is-fold') && getComputedStyle(document.querySelector('.xzl-body')).display === 'none'`));
    await ev(`document.querySelector('.xzl-fold').click()`); await sleep(60);
    ok('还能展开', await ev(`!document.querySelector('#xzLiveDock').classList.contains('is-fold')`));
    await ev(`document.querySelector('.xzl-x').click()`); await sleep(60);
    ok('关闭后抽屉不在', await ev(`!document.querySelector('#xzLiveDock')`));

    console.log('\n[5] 主题 / 横幅 / 装扮三段写的是各自那本账');
    await ev(`location.hash = '#/appearance'`); await sleep(500);
    await ev(`document.querySelector('#lkLive').click()`); await sleep(250);
    await ev(`document.querySelector('#xzlSec [data-s="theme"]').click()`); await sleep(60);
    await ev(`document.querySelector('.xzl-seg[data-k="theme"] [data-v="night"]').click()`);
    ok('外观写 settings.theme', (await ev(`XZ.data.settings.theme`)) === 'night');
    await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="sat"]');i.value='180';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    ok('饱和度写在真账上', (await ev(`XZ.data.settings.look.sat`)) === 180);
    await ev(`document.querySelector('.xzl-seg[data-k="accent"] [data-i="2"]').click()`);
    ok('主色写在真账上', (await ev(`XZ.data.settings.look.accent`)) === 2);
    await ev(`document.querySelector('#xzlSec [data-s="banner"]').click()`); await sleep(60);
    await ev(`document.querySelector('.xzl-swrow [data-lk="fgRadius"]').querySelectorAll('button')[2].click()`);
    ok('横幅色板写 look.fgRadius', (await ev(`XZ.data.settings.look.fgRadius`)) === 2);
    await ev(`document.querySelector('#xzlSec [data-s="deco"]').click()`); await sleep(60);
    await ev(`(function(){var i=document.querySelector('#xzLiveDock input[data-k="dPct"]');i.value='66';i.dispatchEvent(new Event('input',{bubbles:true}));return 1;})()`);
    ok('换装概率写 decoCfg', (await ev(`XZ.decoCfg().pct`)) === 66);
    await ev(`XZ.closeLiveLook()`);

    console.log('\n[6] 四个面板的入口各自落对段');
    for (const [fn, want] of [['openSiteTheme','theme'],['openFgBeauty','banner'],['openDecoPanel','deco'],['openScreenFit','adj']]) {
      await ev(`XZ.${fn}()`); await sleep(180);
      const has = await ev(`!!document.querySelector('#lkLive[data-live="${want}"]')`);
      if (has) await ev(`document.querySelector('#lkLive').click()`);
      await sleep(180);
      const on = await ev(`(document.querySelector('#xzlSec .on')||{}).dataset ? document.querySelector('#xzlSec .on').dataset.s : ''`);
      ok(fn + ' 入口落 ' + want + ' 段', has && on === want, on);
      await ev(`XZ.closeLiveLook && XZ.closeLiveLook(); XZ.closeSheet()`);
      await sleep(80);
    }

    console.log('\n[7] 通话 / 夜间 / 聊天小窗补上预览');
    await ev(`XZ.openCallSettings()`); await sleep(160);
    ok('通话四概率有文字示意', await ev(`!!document.querySelector('#ckPv .pv-off') && document.querySelector('#ckPv').textContent.indexOf('接通 60%') > -1`));
    await ev(`XZ.closeSheet(); XZ.openNightPanel()`); await sleep(160);
    ok('夜间三档有文字示意', await ev(`!!document.querySelector('#stNightPv .pv-off')`));
    const nb = await ev(`document.querySelector('#stNightPv').textContent`);
    await ev(`document.querySelector('#stNightMode [data-mode="auto"]').click()`); await sleep(100);
    const na = await ev(`document.querySelector('#stNightPv').textContent`);
    ok('切档预览跟着变', nb !== na && na.indexOf('直接开') > -1);
    await ev(`XZ.closeSheet(); XZ.openChatFloatPanel()`); await sleep(160);
    ok('小窗 mock 在场', await ev(`!!document.querySelector('#cfMock')`));
    await ev(`document.querySelector('#cfMode [data-cf-mode="card"]').click(); document.querySelector('#cfSize [data-cf-size="large"]').click()`);
    await sleep(100);
    ok('切模式/尺寸 mock 跟着换', (await ev(`document.querySelector('#cfMock').className`)).indexOf('cf-mock--card cf-mock--large') > -1);
    await ev(`XZ.closeSheet()`);
  } catch (e) { fail++; console.log('异常：' + (e && e.stack || e)); }
  finally {
    try { if (ws) ws.close(); } catch (e) { }
    try { chrome.kill(); } catch (e) { }
    try { server.kill(); } catch (e) { }
    await sleep(600);
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) { }
    console.log('\n结果：PASS ' + pass + ' / FAIL ' + fail);
    process.exitCode = fail ? 1 : 0;
  }
})();
