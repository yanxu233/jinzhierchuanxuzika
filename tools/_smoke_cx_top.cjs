/* ===========================================================
   _smoke_cx_top.cjs — 顶栏上下位置 ＋ 隐藏顶栏（2026-11-20，本机校准）
   跑法：node tools/_smoke_cx_top.cjs（自起 8798 server）

   不同手机屏幕高度/刘海不同，聊天页顶栏贴得太顶或太低时各机各调：
     · 位置＝--cx-top-shift（px，-20~160；浏览器出厂 0，APK 全屏出厂 -20），XZ.cxTopShift/Set/Apply，
       存本机 localStorage 'xuzika-cx-top'（不进 data、不随整档导出）；
       整条顶栏一起挪（hero 上内距 ＋ 两枚浮钮 top 吃同一个变量），
       20px 起跑线（muse-views.css .cx-fab 那段注释）原样保留。
     · 隐藏＝XZ.cxHeroHide/Set，localStorage 'xuzika-cx-hero'（'1'/'0'）；
       hero 拨 .cx-hero--hide（display:none），顶部中央留一枚很小的
       「⌄」浮标（#cxHeroReveal）请回来——抽屉钮是聊天页唯一功能入口，
       藏干净了必须留回程（零容忍一族）。
   调整态（openTopAdj）：长按顶栏钮/头像 500ms 或「这台设备 → 屏幕适配」
   的「去聊天页调」进入；屏底浮滑杆条（.cx-topadj），拖着钮走或拉杆都行，
   松手/拉完才落本机。

   量这些（全带反向对照）：
     1. 出厂 0：浮钮 top=20、hero padding-top=14、头像 top=20（对齐不变）；
        hero 可见、浮标 hidden。
     2. set(40)：变量在位、浮钮/头像 top=60、hero=54、key='40'；浮钮===头像（对齐）。
     3. 夹取：999→160、-999→-20、脏值→0、0→键摘＋变量摘。
     4. 刷新持久（位置）。
     5. 隐藏：Set(true) → hero display:none、浮标露出、key='1'；浮标真点 →
        回来、key='0'；反向：hero 可见时浮标必须 [hidden]。
     6. 长按进态（CDP 真按 560ms）：条出现；随后那一下真 click 被吞——
        抽屉没开（反向：态关了再点＝抽屉开）。
     7. 态里普通点击全吞：点头像 hash 不动（不然直接跳走联系人页）。
     8. 态里拖动 dy=+50：落 key='50'、top=70、杆同步、读数 '+50px'。
     9. 杆：input 只动现场（变量变、key 不变）、change 才落存。
    10. 回到默认：值 0、键摘、读数「默认」。
    11. 条内「隐藏顶栏」：当场藏＋收条；浮标请回来。
    12. 屏幕适配入口：在聊天页直接开（sheet 关、条开）；跨页进（置旗 →
        落聊天页当场开）；sfHide 勾上当场藏、取消当场回（反向）。
    13. Esc 收工；换页 cleanup（条被收、出口清掉）；回页出口复活。
    14. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8798;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cx-top-' + Date.now());
process.on('exit', function () {
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ' + extra : '')); }
}

(async () => {
  if (!fs.existsSync(CHROME)) throw new Error('找不到 Chrome：' + CHROME);
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const errors = [];
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try {
        await new Promise((res, rej) => {
          http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej);
        });
        break;
      } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = (p) => new Promise((res, rej) => {
      http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
      }).on('error', rej);
    });
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');

    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

    let id = 0;
    const waits = new Map();
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    };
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

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async (hash) => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/' + (hash || 'home') });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view')`);
        if (ready) {
          /* 开屏（#boot）盖满整屏，不撤掉 elementFromPoint 摸到的是它 */
          await ev(`(function(){var b=document.querySelector('#boot'); if(b) b.remove(); return true;})()`);
          await sleep(400);
          return;
        }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    /* CDP 真鼠标：长按（按下→等→抬起）会带出真 click——吞不吞看得见。
       收尾把鼠标挪到空处：.cx-fab:hover 有 translateY(-1px)，
       手停在钮上量 rect 会差 1px，量出来的 top 就不准了。 */
    const park = async () => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 6, y: 420 });
    };
    const center = (sel) => ev(`(function(){var el=document.querySelector(${JSON.stringify(sel)});
      if(!el) return null; var b=el.getBoundingClientRect();
      return {x:Math.round(b.left+b.width/2), y:Math.round(b.top+b.height/2)};})()`);
    const realClick = async (x, y) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await park(); await sleep(280);
    };
    const longPress = async (x, y, ms) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      await sleep(ms || 560);
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      await sleep(150);
      await park(); await sleep(280);
    };
    const dragY = async (x, y1, dy) => {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: y1 });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y: y1, button: 'left', clickCount: 1 });
      const steps = 4, step = dy / steps;
      for (let i = 1; i <= steps; i++) {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y: Math.round(y1 + step * i) });
        await sleep(40);
      }
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: Math.round(y1 + dy), button: 'left', clickCount: 1 });
      await sleep(150);
      await park(); await sleep(280);
    };
    const esc = async () => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
      await sleep(300);
    };

    /* 顶栏全家福：相对 .cx 的 top、hero 上内距、显隐、键与变量 */
    const geo = () => ev(`(function(){
      var cx=document.querySelector('.cx'); if(!cx) return {missing:'cx'};
      var hero=document.querySelector('.cx-hero'); if(!hero) return {missing:'hero'};
      var menu=document.querySelector('.cx-fab[data-act="menu"]');
      var call=document.querySelector('.cx-fab[data-act="call"]');
      var ava=document.querySelector('.cx-ava');
      var chip=document.querySelector('.cx-hero-reveal');
      var t=function(el){return +(el.getBoundingClientRect().top - cx.getBoundingClientRect().top).toFixed(1);};
      return {
        menuTop:t(menu), callTop:t(call), avaTop:t(ava),
        heroPad:getComputedStyle(hero).paddingTop,
        heroDisplay:getComputedStyle(hero).display,
        chipShown:chip ? (!chip.hidden && getComputedStyle(chip).display !== 'none') : null,
        shift:(getComputedStyle(document.documentElement).getPropertyValue('--cx-top-shift')||'').trim(),
        key:localStorage.getItem('xuzika-cx-top'),
        heroKey:localStorage.getItem('xuzika-cx-hero'),
        shiftVal:XZ.cxTopShift(), hideVal:XZ.cxHeroHide(),
        strip:!!document.querySelector('.cx-topadj'),
        bodyAdj:document.body.classList.contains('xz-topadj'),
        hash:location.hash
      };
    })()`);

    await nav('home');
    await ev(`localStorage.clear()`);
    await nav('home');
    /* 安静一点：TA 主动开口关掉，别在量几何的时候插话 */
    await ev(`(function(){if(XZ.asCfg()){XZ.behaviorOf(XZ.contactId()).asChat.on=false;XZ.save();}return true;})()`);

    console.log('\n[1] 出厂 0：三件对齐在 20px，hero 可见、浮标藏着');
    let g = await geo();
    ok('浮钮 top=20', g.menuTop === 20, 'menuTop=' + g.menuTop);
    ok('头像 top=20（同一根起跑线）', g.avaTop === 20, 'avaTop=' + g.avaTop);
    ok('hero padding-top=14', g.heroPad === '14px', g.heroPad);
    ok('hero 可见', g.heroDisplay !== 'none', g.heroDisplay);
    ok('反向：hero 可见时浮标必须 hidden', g.chipShown === false, 'chipShown=' + g.chipShown);
    ok('无键无变量', g.key === null && g.shift === '' && g.shiftVal === 0, 'key=' + g.key + ' shift=' + g.shift);

    console.log('\n[2] set(40)：整条顶栏一起挪，对齐不散');
    await ev(`XZ.cxTopShiftSet(40)`);
    g = await geo();
    ok('浮钮 top=60', g.menuTop === 60, 'menuTop=' + g.menuTop);
    ok('头像 top=60（跟着走）', g.avaTop === 60, 'avaTop=' + g.avaTop);
    ok('右钮 top=60（同一变量）', g.callTop === 60, 'callTop=' + g.callTop);
    ok('浮钮与头像仍齐平', g.menuTop === g.avaTop, '');
    ok('hero padding-top=54', g.heroPad === '54px', g.heroPad);
    ok('变量在位 40px', g.shift === '40px' && g.shiftVal === 40, g.shift);
    ok('key=40', g.key === '40', g.key);

    console.log('\n[3] 夹取：越界收回来，脏值归 0');
    await ev(`XZ.cxTopShiftSet(999)`);
    g = await geo();
    ok('999 → 160', g.shiftVal === 160 && g.key === '160', 'v=' + g.shiftVal + ' key=' + g.key);
    await ev(`XZ.cxTopShiftSet(-999)`);
    g = await geo();
    ok('-999 → -20', g.shiftVal === -20 && g.key === '-20', 'v=' + g.shiftVal + ' key=' + g.key);
    await ev(`XZ.cxTopShiftSet('abc')`);
    g = await geo();
    ok("脏值 'abc' → 0、键摘、变量摘", g.shiftVal === 0 && g.key === null && g.shift === '', 'key=' + g.key + ' shift=' + g.shift);
    await ev(`XZ.cxTopShiftSet(30); XZ.cxTopShiftSet(0)`);
    g = await geo();
    ok('回 0 也摘键（不留 0 字串）', g.key === null && g.shift === '' && g.shiftVal === 0, 'key=' + g.key);

    console.log('\n[4] 刷新持久：set(40) → 整页重载还在');
    await ev(`XZ.cxTopShiftSet(40)`);
    await nav('home');
    g = await geo();
    ok('重载后 shift 仍 40', g.shiftVal === 40 && g.menuTop === 60, 'v=' + g.shiftVal + ' top=' + g.menuTop);

    console.log('\n[5] 隐藏顶栏：hero 藏、浮标露；浮标真点请回来');
    await ev(`XZ.cxHeroHideSet(true)`);
    g = await geo();
    ok('hero display:none', g.heroDisplay === 'none', g.heroDisplay);
    ok('浮标露出', g.chipShown === true, 'chipShown=' + g.chipShown);
    ok("key='1'", g.heroKey === '1' && g.hideVal === true, g.heroKey);
    const chipC = await center('#cxHeroReveal');
    ok('elementFromPoint 命中浮标（hero 藏了，别穿透）', chipC && await ev(`(function(){
      var h=document.elementFromPoint(${chipC.x},${chipC.y});
      return !!(h && h.closest && h.closest('.cx-hero-reveal'));})()`), JSON.stringify(chipC));
    await realClick(chipC.x, chipC.y);
    await sleep(200);
    g = await geo();
    ok('真点浮标 → 顶栏回来', g.heroDisplay !== 'none' && g.hideVal === false, g.heroDisplay);
    ok("回来后 key='0'", g.heroKey === '0', g.heroKey);
    ok('反向：回来后浮标 hidden', g.chipShown === false, 'chipShown=' + g.chipShown);

    console.log('\n[6] 长按进态：条出现；随后那一下真 click 被吞（抽屉没开）');
    const fabC = await center('.cx-fab[data-act="menu"]');
    await longPress(fabC.x, fabC.y, 560);
    g = await geo();
    ok('滑杆条出现', g.strip === true && g.bodyAdj === true, '');
    ok('调整条下限不会把顶栏推进安全区', await ev(`(function(){var s=document.querySelector('.cx-topadj input'); return s && s.min === '-20';})()`), '');
    ok('反向：长按进态后那一下 click 被吞，抽屉没开', !(await ev(`!!document.querySelector('.drawer-ov')`)));
    ok('杆上初值跟现值一致', await ev(`(function(){var s=document.querySelector('.cx-topadj input'); return s && Number(s.value) === XZ.cxTopShift();})()`), '');

    console.log('\n[7] 态里普通点击全吞：头像、右钮都不响');
    const avaC = await center('.cx-ava');
    await realClick(avaC.x, avaC.y);
    await sleep(250);
    g = await geo();
    ok('点头像不跳联系人页（hash 不动）', g.hash === '#/home', 'hash=' + g.hash);
    ok('条还在（没被路由冲掉）', g.strip === true, '');
    const callC = await center('.cx-fab[data-act="call"]');
    await realClick(callC.x, callC.y);
    await sleep(250);
    ok('点右钮不进通话（无通话层）', !(await ev(`!!document.querySelector('.cx-live, .cx-callpick, [class*="call-ov"]')`)));

    console.log('\n[8] 态里拖动 +50：松手落本机，杆跟着走');
    await ev(`XZ.cxTopShiftSet(0)`);
    const fabC2 = await center('.cx-fab[data-act="menu"]');
    await dragY(fabC2.x, fabC2.y, 50);
    g = await geo();
    ok('拖完 key=50', g.key === '50' && g.shiftVal === 50, 'key=' + g.key + ' v=' + g.shiftVal);
    ok('浮钮 top=70', g.menuTop === 70, 'menuTop=' + g.menuTop);
    ok('头像 top=70（整条一起）', g.avaTop === 70 && g.menuTop === g.avaTop, 'avaTop=' + g.avaTop);
    ok('杆同步到 50', await ev(`(function(){var s=document.querySelector('.cx-topadj input'); return s && s.value === '50';})()`), '');
    ok('读数 +50px', await ev(`(function(){var o=document.querySelector('.cx-topadj .cx-topadj-val'); return o && o.textContent === '+50px';})()`), '');

    console.log('\n[9] 拉杆：input 只动现场、change 才落存');
    await ev(`(function(){var s=document.querySelector('.cx-topadj input'); s.value=20; s.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await sleep(120);
    g = await geo();
    ok('input 当场生效（变量 20px）', g.shift === '20px' && g.menuTop === 40, 'shift=' + g.shift + ' top=' + g.menuTop);
    ok('反向：input 未落存（key 还是 50）', g.key === '50', 'key=' + g.key);
    await ev(`(function(){var s=document.querySelector('.cx-topadj input'); s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(120);
    g = await geo();
    ok('change 落存 key=20', g.key === '20' && g.shiftVal === 20, 'key=' + g.key);

    console.log('\n[10] 回到默认：值 0、键摘、读数「默认」');
    await ev(`(function(){var b=document.querySelector('.cx-topadj [data-a="adj-reset"]'); if(b) b.click(); return !!b;})()`);
    await sleep(120);
    g = await geo();
    ok('回到默认', g.shiftVal === 0 && g.key === null && g.shift === '', 'key=' + g.key);
    ok('读数「默认」', await ev(`(function(){var o=document.querySelector('.cx-topadj .cx-topadj-val'); return o && o.textContent === '默认';})()`), '');
    ok('杆回 0', await ev(`(function(){var s=document.querySelector('.cx-topadj input'); return s && s.value === '0';})()`), '');

    console.log('\n[11] 条内「隐藏顶栏」：当场藏＋收条；浮标请回来');
    await ev(`(function(){var b=document.querySelector('.cx-topadj [data-a="adj-hide"]'); if(b) b.click(); return !!b;})()`);
    await sleep(200);
    g = await geo();
    ok('条被收走', g.strip === false && g.bodyAdj === false, '');
    ok('hero 藏了', g.heroDisplay === 'none' && g.heroKey === '1', g.heroKey);
    const chipC2 = await center('#cxHeroReveal');
    await realClick(chipC2.x, chipC2.y);
    await sleep(200);
    g = await geo();
    ok('浮标请回来', g.heroDisplay !== 'none' && g.heroKey === '0' && g.chipShown === false, g.heroDisplay);

    console.log('\n[12] 屏幕适配入口');
    /* 2026-11-20 夜（用户：「把侧边栏的屏幕适配也放到底部的设置里」）：
       入口＝抽屉底栏那枚齿轮 →「这台设备」目录里的一行；抽屉里原来那一格「设置」同日撤掉，
       所以这里既验新路走得通，也用反向对照钉住「抽屉里不再有第二处」。 */
    await ev(`XZ.openDrawer()`);
    await sleep(250);
    ok('反向对照：抽屉里已无「设置」那一格',
      await ev(`![].some.call(document.querySelectorAll('.dw-gt'),function(e){return e.textContent==='设置';})`), '');
    ok('反向对照：抽屉里已无屏幕适配行',
      await ev(`!document.querySelector('.drawer-item[data-k="screen"]')`), '');
    await ev(`document.querySelector('.dw-foot .dw-tool[data-k="device"]').click()`);
    await sleep(350);
    ok('反向对照：设置目录里已无屏幕适配行（2026-12-03 移进美化设置）',
      await ev(`!document.querySelector('.dv-row[data-k="screen"]')`), '');
    await ev(`XZ.closeSheet(); XZ.openBeautySettings('dev'); true`);
    await sleep(600);
    /* 2026-12-04 内嵌化：美化设置「屏幕」格里滑杆直接摊着，不再有跳转行；
       「去聊天页调」走 sheet 老口（openScreenFit）照旧。
       2026-12-04 二改（顶栏归一处）：dfTop 挪进「页面」格的顶栏节，dev 格只剩面板高度。 */
    ok('美化设置「页面」格里顶栏滑杆在、「屏幕」格只剩设备件（跳转行已撤）',
      await ev(`!!document.querySelector('.lk-pane[data-p="page"] #dfTop') && !document.querySelector('.lk-pane[data-p="dev"] #dfTop') && !document.querySelector('[data-dev="screen"]')`), '');
    await ev(`XZ.closeSheet(); XZ.openScreenFit(); true`);
    await sleep(400);
    var sfTitle = await ev(`(document.querySelector('.sheet-full .sheet-hd b')||{}).textContent`);
    ok('老口开的正是「屏幕适配」整页', sfTitle === '屏幕适配', sfTitle);
    await sleep(200);
    ok('屏幕适配面板开着', await ev(`!!document.querySelector('.sheet-full')`));
    await ev(`(function(){var b=document.querySelector('#sfTopGo'); if(b) b.click(); return !!b;})()`);
    await sleep(350);
    g = await geo();
    ok('在聊天页：sheet 关、条开', !(await ev(`!!document.querySelector('.sheet-full')`)) && g.strip === true, '');
    /* 收工再试跨页：去信箱页，从屏幕适配面板点过去 → 落聊天页当场开 */
    await ev(`(function(){var b=document.querySelector('.cx-topadj [data-a="adj-done"]'); if(b) b.click(); return !!b;})()`);
    await sleep(150);
    await ev(`location.hash = '#/letter'`);
    await sleep(600);
    await ev(`XZ.openScreenFit()`);
    await sleep(400);
    await ev(`(function(){var b=document.querySelector('#sfTopGo'); if(b) b.click(); return !!b;})()`);
    await sleep(700);
    g = await geo();
    ok('跨页进：落回聊天页', g.hash === '#/home', 'hash=' + g.hash);
    ok('跨页进：条当场开着', g.strip === true, '');
    ok('跨页进：sheet 已关', !(await ev(`!!document.querySelector('.sheet-full')`)));
    await ev(`(function(){var b=document.querySelector('.cx-topadj [data-a="adj-done"]'); if(b) b.click(); return !!b;})()`);
    await sleep(150);
    /* sfHide 开关两个方向 */
    await ev(`XZ.openScreenFit()`);
    await sleep(400);
    await ev(`(function(){var el=document.querySelector('#sfHide'); el.checked=true; el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(200);
    g = await geo();
    ok('勾上「隐藏顶栏」当场藏', g.heroDisplay === 'none' && g.heroKey === '1', g.heroDisplay);
    await ev(`(function(){var el=document.querySelector('#sfHide'); el.checked=false; el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await sleep(200);
    g = await geo();
    ok('反向：取消当场回', g.heroDisplay !== 'none' && g.heroKey === '0' && g.chipShown === false, g.heroDisplay);
    await ev(`XZ.closeSheet()`);
    await sleep(200);

    console.log('\n[13] Esc 收工；换页 cleanup；回页出口复活');
    await ev(`XZ.cxTopAdjust && XZ.cxTopAdjust()`);
    await sleep(200);
    g = await geo();
    ok('出口能开条', g.strip === true, '');
    await esc();
    g = await geo();
    ok('Esc 收工', g.strip === false && g.bodyAdj === false, '');
    await ev(`XZ.cxTopAdjust && XZ.cxTopAdjust()`);
    await sleep(200);
    await ev(`location.hash = '#/letter'`);
    await sleep(600);
    ok('换页：条被收走（cleanup）', !(await ev(`!!document.querySelector('.cx-topadj')`)));
    ok('换页：body 类摘掉', !(await ev(`document.body.classList.contains('xz-topadj')`)));
    ok('换页：出口清掉', await ev(`XZ.cxTopAdjust === null`), '');
    await ev(`location.hash = '#/home'`);
    await sleep(600);
    ok('回页：出口复活', await ev(`!!XZ.cxTopAdjust`), '');
    ok('回页：条不自己冒出来（旗子已清）', !(await ev(`!!document.querySelector('.cx-topadj')`)));

    console.log('\n[14] 反向对照：态关了，真点抽屉钮＝抽屉照常开');
    const fabC3 = await center('.cx-fab[data-act="menu"]');
    await realClick(fabC3.x, fabC3.y);
    await sleep(350);
    ok('抽屉开了（吞 click 没有外溢）', await ev(`!!document.querySelector('.drawer-ov')`));
    await esc();
    ok('抽屉关掉', !(await ev(`!!document.querySelector('.drawer-ov')`)));

    console.log('\n[15] 收尾：隐藏刷新持久');
    await ev(`XZ.cxHeroHideSet(true)`);
    await nav('home');
    g = await geo();
    ok('重载后还藏着（key=1、hero none、浮标在）', g.heroKey === '1' && g.heroDisplay === 'none' && g.chipShown === true,
      'key=' + g.heroKey + ' display=' + g.heroDisplay);
    const chipC3 = await center('#cxHeroReveal');
    await realClick(chipC3.x, chipC3.y);
    await sleep(200);
    ok('浮标请回（收尾归位）', (await geo()).heroDisplay !== 'none');

    ok('没有控制台异常', errors.length === 0, errors.slice(0, 3).join(' | '));

    console.log('\n通过 ' + pass + ' / 失败 ' + fail);
    process.exitCode = fail ? 1 : 0;
  } catch (e) {
    console.log('  FAIL 量具自己挂了：' + (e && e.message || e));
    process.exitCode = 1;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
  }
})();
