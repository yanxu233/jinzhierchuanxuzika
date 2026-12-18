/* ===========================================================
   _smoke_ask_dismiss.cjs — 出题面板的收起路径（点外部＋「收起」＋底栏点亮态）
   跑法：node tools/_smoke_ask_dismiss.cjs（自起 8961 server）

   2026-12-03 用户双报：
   ① 「点击屏幕其他空白的地方无法收起提问功能」——病根：点外部收面板的
      监听（view-chuanxun.js）枚举面板名单时漏了 #askPanel，其余五块面板
      都能点空白收起，唯独出题面板不行。
   ② 「点了【收起】按钮，底栏【提问】打开的状态没有任何变化」——病根：
      收起走 ask.js closePanel，它只派 xz:panel-hidden；聊天页对这一发的
      回应只收了面板高度把手（gripPaint(false)），没把 markNav('ask', false)
      补上——底栏的点亮态没人摘。

   量这些（源码反向对照 ＋ 真 CDP 点击运行期）：
   源码 S1. 外部收起名单含 '#askPanel'（旧名单六块 → 反向必红）。
   源码 S2. onPanelHidden 里补了 markNav('ask', false)（旧行只有 gripPaint → 反向必红）。
   运行 R1. 点底栏【提问】→ 面板开 + 钮亮。
   运行 R2. 真点聊天区空白 → 面板收 + 钮灭（①的正向）。
   运行 R3. 再开面板，点「收起」→ 面板收 + 钮灭（②的正向）。
   运行 R4. 面板内部点击不收（卷头/输入框都在 .composer 里）。
   运行 R5. 开着出题面板点表情包钮：ask 先收、表情包后开（先收后开不互掐）。
   运行 R6. 开面板点「历史」：弹层出现；关掉弹层 → 面板随出厂口径收掉
            （closeSheet 的连带收面板），底栏必须一致地灭——修复②的连带收益。
   运行 R7. 历史回来【提问】钮仍是完好的开合钮：点一下重开，再点一下收。
   运行 R8. 全程无控制台异常。
   =========================================================== */
'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8961;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-ask-dismiss-' + Date.now());
const VW = 430, VH = 920;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS  ' + name + (extra ? '  ' + extra : '')); }
  else { fail++; console.log('  FAIL  ' + name + (extra ? '  ' + extra : '')); }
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

    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let id = 0;
    const waits = new Map();
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') {
        errors.push(String((m.params && m.params.exceptionDetails && m.params.exceptionDetails.text) || 'exception'));
      }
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

    /* 真 CDP 点击（仓里的铁律：el.click() 绕得过 pointer-events，判「点了有没有效」必须真点）。
       先 elementFromPoint 确认落点**就落在这枚元素里**（boot/confirm 盖着时 hit test
       会打在盖子上—— _smoke_backs.cjs 同一条坑），再 Input.dispatchMouseEvent 走完整按下-抬起。
       点不着就抛错：静默吞掉会让后面所有用例「假绿／假红」（R2 曾因面板压矮聊天区、
       中心点−180 落到屏幕外 y=-11 而整段白跑，就是这一课）。 */
    const realClick = async (sel, dx, dy) => {
      const pt = await ev(`(function(){
        var el = document.querySelector(${JSON.stringify(sel)});
        if (!el) return { err: 'missing' };
        var b = el.getBoundingClientRect();
        if (b.width < 2 || b.height < 2) return { err: 'tiny' };
        var x = Math.round(b.left + (b.width / 2) + (${dx || 0})), y = Math.round(b.top + (b.height / 2) + (${dy || 0}));
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return { err: 'offscreen', x: x, y: y };
        var hit = document.elementFromPoint(x, y);
        if (!hit || !(el === hit || el.contains(hit))) return { err: 'blocked', by: hit ? String(hit.id || hit.className).slice(0, 40) : 'null' };
        return { x: x, y: y };
      })()`);
      if (!pt || pt.err) throw new Error('realClick 点不着 ' + sel + ' :: ' + JSON.stringify(pt));
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', {
          type, x: pt.x, y: pt.y, button: 'left', clickCount: 1, buttons: type === 'mousePressed' ? 1 : 0
        });
      }
      await sleep(200);
      return pt;
    };
    /* 开屏退干净：#boot 盖满整屏时任何真点都打在它身上（量具通病，见 _smoke_backs.cjs）。
       boot 之后还可能压着 .confirm（清过档后的「找到更早的自动备份」弹层，整屏 430×920
       同样吃 hit test——记忆里的老坑「真点量具先点掉 .confirm/.hello-card/#boot」）。
       先等 boot 自己退（opacity→0 / hidden），等不来再摘；hello 公告卡有 × 就点 ×。 */
    const waitBootGone = async () => {
      for (let i = 0; i < 60; i++) {
        const gone = await ev(`(function(){
          var b = document.querySelector('#boot');
          if (!b || b.hidden) return true;
          var s = getComputedStyle(b);
          return s.pointerEvents === 'none' || +s.opacity === 0;
        })()`);
        if (gone) return true;
        await sleep(150);
      }
      await ev(`(function(){
        var x = document.querySelector('.hello-x'); if (x) x.click();
        var b = document.querySelector('#boot'); if (b) b.remove();
      })()`);
      await sleep(250);
      return true;
    };
    /* 存档守护的备份选择层：「再想想」退掉（选另一支会把档换掉，量具不要） */
    const dismissConfirm = async () => {
      await ev(`(function(){
        var b = document.querySelector('.confirm [data-r="0"]');
        if (b) b.click();
        return !!b;
      })()`);
      await sleep(200);
    };
    /* 开屏公告卡（hello 一族）与留言这类会自己浮出来的噪声层：挂在那儿会吃
       hit test（R4 先后被 .hello-note / .hello-lead 挡住——它们是 boot.js 公告卡
       的段落，卡片没关干净就留在屏上）。量具不等它自己走，连卡整张摘。 */
    const clearNoise = async () => {
      await ev(`(function(){
        document.querySelectorAll('[class*="hello-"]').forEach(function (n) {
          var card = n.closest ? n.closest('.hello-card') : null;
          (card || n).remove();
        });
        document.querySelectorAll('.hello-card, body > .msg-menu').forEach(function (n) { n.remove(); });
        return true;
      })()`);
    };

    /* 「点外部」专用：落点要在聊天页 root 里、不在底栏（.composer）内，还得躲开
       悬浮顶栏（.cx-hero 盖在 chatScroll 顶部那一段——踩过：y=69 点中 #cxAva
       直接跳去联系人主页，后面全盘皆空）与按钮／头像。从聊天区下部往上扫候选点。 */
    const realClickOutside = async (dx, dy) => {
      const pt = await ev(`(function(){
        var rootEl = document.querySelector('.view.cx');
        if (!rootEl) return { err: 'no-root' };
        var cs = document.querySelector('#chatScroll');
        if (!cs) return { err: 'no-chat' };
        var b = cs.getBoundingClientRect();
        var fracs = [0.78, 0.66, 0.55, 0.45, 0.9];
        for (var k = 0; k < fracs.length; k++) {
          var x = Math.round(b.left + b.width / 2 + (${dx || 0}));
          var y = Math.round(b.top + b.height * fracs[k] + (${dy || 0}));
          if (y < 0 || y >= innerHeight || x < 0 || x >= innerWidth) continue;
          var hit = document.elementFromPoint(x, y);
          if (!hit) continue;
          if (hit.closest && hit.closest('#boot, .confirm, .composer, .cx-hero, button, a, .mav')) continue;
          if (hit.tagName && hit.tagName.toLowerCase() === 'svg') continue;
          if (!(hit === rootEl || rootEl.contains(hit))) continue;
          return { x: x, y: y, hit: String(hit.id || hit.className).slice(0, 40), frac: fracs[k] };
        }
        return { err: 'no-candidate' };
      })()`);
      if (!pt || pt.err) throw new Error('realClickOutside 找不到落点 :: ' + JSON.stringify(pt));
      for (const type of ['mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', {
          type, x: pt.x, y: pt.y, button: 'left', clickCount: 1, buttons: type === 'mousePressed' ? 1 : 0
        });
      }
      await sleep(200);
      return pt;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });

    let navToken = '';
    const nav = async () => {
      navToken = String(Date.now()) + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + navToken + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`);
        if (ready) { await sleep(350); return; }
        await sleep(150);
      }
      throw new Error('导航超时');
    };

    await nav();
    await ev(`localStorage.clear()`);
    /* 功能栏钉成常驻：量具要真点 .cx-nav 里的【提问】，别让收纳态把它藏进「+」里。
       写钥匙要在导航**前**落盘——mount 时 applyNavMode 才读它。 */
    await ev(`localStorage.setItem('xuzika-cx-nav-hide','0')`);
    await nav();
    await waitBootGone();
    await dismissConfirm();
    /* boot/confirm 退场后复核一次常驻钥匙真的生效了（读不到 .cx-nav 的钮后面全盘皆空） */
    const navReady = await ev(`!!document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="ask"]')
      && (function(){var b=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
      var r=b.getBoundingClientRect(); return r.width>2 && r.height>2;})()
      && (function(){var b=document.querySelector('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
      var r=b.getBoundingClientRect();
      var h=document.elementFromPoint(Math.round(r.left+r.width/2),Math.round(r.top+r.height/2));
      return !!h && (h===b || b.contains(h));})()`);
    ok('R0 前置：常驻功能栏已显示且真点打得着（boot/confirm 盖着会吃掉全部用例）', navReady === true);
    await ev(`XZ.behaviorOf(XZ.contactId()).pokeProb = 0;`);   /* 量具别被拍一拍打断 */

    await realClickOutside(0, 0);   /* 聊天区内偏上：面板开着时它只剩半屏，中心点−180 会落到屏幕外（R2 白跑一整段的坑） */
    console.log('\n=== 源码反向对照 ===');
    const src = fs.readFileSync(path.join(ROOT, 'js', 'view-chuanxun.js'), 'utf8');
    /* 外部收起那行的名单字面量：整行抽出来，确认七块面板一枚不少 */
    const listLine = (src.match(/var open = \[[^\]]*\]\.some\(function \(sel\) \{/) || [''])[0];
    ok('S1 外部收起名单含 #askPanel（旧名单六块时这条必红＝反向对照）',
      listLine.indexOf("'#askPanel'") >= 0, listLine.slice(0, 120));
    ok('S1b 名单仍是七块整装（不丢老面板）',
      ['#stkPanel', '#cdPanel', '#pokePanel', '#rpPanel', '#giftPanel', '#takeoutPanel']
        .every(s => listLine.indexOf("'" + s + "'") >= 0));
    const onPanelHiddenLine = (src.match(/var onPanelHidden = function \(\) \{[^}]*\};/) || [''])[0];
    ok('S2 onPanelHidden 补了 markNav ask 熄灭（旧行只有 gripPaint 时这条必红＝反向对照）',
      onPanelHiddenLine.indexOf("markNav('ask', false)") >= 0, onPanelHiddenLine.slice(0, 120));

    /* ---- 运行期 ---- */
    console.log('\n=== 运行期（真 CDP 点击） ===');

    const askState = `(function(){
      var p = document.querySelector('#askPanel');
      var b = document.querySelector('.cx-nav [data-act="ask"]');
      return { open: !!(p && !p.hidden), on: !!(b && b.classList.contains('on')) };
    })()`;

    /* R1. 点底栏【提问】→ 面板开 + 钮亮 */
    await realClick('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
    const r1 = await ev(askState);
    ok('R1 点【提问】：面板开、底栏亮', r1.open === true && r1.on === true, JSON.stringify(r1));

    /* R2. 真点聊天区空白 → 面板收 + 钮灭（病根①的正向） */
    await realClickOutside(0, 0);   /* R2：点聊天区空白收面板 */
    const r2 = await ev(askState);
    ok('R2 点聊天区空白：面板收、底栏灭（点外部收起）',
      r2.open === false && r2.on === false, JSON.stringify(r2));

    /* R3. 再开面板，点「收起」→ 面板收 + 钮灭（病根②的正向） */
    await realClick('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');   /* 重新开面板 */
    const reopen = await ev(askState);
    ok('R3 前置：面板重新开、钮重新亮', reopen.open === true && reopen.on === true, JSON.stringify(reopen));
    await realClick('#askPanel [data-act="ask-close"]');
    const r3 = await ev(askState);
    ok('R3 点「收起」：面板收、底栏灭（点亮态不再赖着）',
      r3.open === false && r3.on === false, JSON.stringify(r3));

    /* R4. 面板内部点击不收 */
    await clearNoise();
    await realClick('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
    await clearNoise();
    await realClick('#askPanel .stk-hd', -60, 0);   /* 卷头空白处（标题左边），不是「收起」 */
    const r4 = await ev(askState);
    ok('R4 点面板内部（卷头）：面板不收、钮不灭',
      r4.open === true && r4.on === true, JSON.stringify(r4));

    /* R5. 开着出题面板点表情包钮：ask 先收、表情包后开 */
    await realClick('[data-act="sticker"]');   /* 出厂排列：表情包在输入行（right 组），不在第二行 */
    const r5 = await ev(`(function(){
      var ask = document.querySelector('#askPanel');
      var stk = document.querySelector('#stkPanel');
      var ba = document.querySelector('.cx-nav [data-act="ask"]');
      var bs = document.querySelector('[data-act="sticker"]');
      return {
        askClosed: !ask || ask.hidden, stkOpen: !!(stk && !stk.hidden),
        askOff: !(ba && ba.classList.contains('on')), stkOn: !!(bs && bs.classList.contains('on'))
      };
    })()`);
    ok('R5 点表情包（输入行那枚）：ask 收、表情包开，点亮态各归各位',
      r5.askClosed && r5.stkOpen && r5.askOff && r5.stkOn, JSON.stringify(r5));
    await realClickOutside(0, 0);   /* 收掉表情包面板 */

    /* R6. 「历史」是整页弹层：XZ.sheet → 先 closeSheet，而出厂口径（app.js 2026-11-20
       兼容段）是「凡关弹层顺带收出题面板」——所以开历史那一刻面板就被收了，属既有行为。
       要守住的一致性是：面板被收时底栏必须跟着灭（修复②的连带收益）——
       修复前这条路径同样会让「提问」钮亮着骗人。 */
    await clearNoise();
    await realClick('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
    await realClick('#askPanel [data-act="ask-hist"]');
    const sheetOpen = await ev(`!!document.querySelector('.ov .sheet')`);
    ok('R6a 点「历史」：提问记录弹层出现', sheetOpen === true);
    await realClick('.ov .sheet-back');
    const r6 = await ev(`(function(){
      var p = document.querySelector('#askPanel');
      var b = document.querySelector('.cx-nav [data-act="ask"]');
      return { sheetGone: !document.querySelector('.ov .sheet'),
               open: !!(p && !p.hidden), on: !!(b && b.classList.contains('on')) };
    })()`);
    ok('R6b 关掉历史：面板随出厂口径收掉、底栏一致地灭（不再钮亮面板无）',
      r6.sheetGone && r6.open === false && r6.on === false, JSON.stringify(r6));

    /* R7. 历史回来后【提问】仍是完好的开合钮：点一下重新开 */
    await realClick('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
    const r7 = await ev(askState);
    ok('R7 历史回来再点【提问】：面板开、钮亮（入口不残）',
      r7.open === true && r7.on === true, JSON.stringify(r7));
    await realClick('.cx-nav:not(.cx-nav-pop) [data-act="ask"]');
    const r7b = await ev(askState);
    ok('R7b 开着再点【提问】：面板收、钮灭（toggle 口径不破）',
      r7b.open === false && r7b.on === false, JSON.stringify(r7b));

    ok('R8 全程无控制台异常', errors.length === 0, errors.join(' | ').slice(0, 200));

  } catch (e) {
    fail++;
    console.log('  FAIL  量具自身异常: ' + (e && e.stack || e));
  } finally {
    if (ws) { try { ws.close(); } catch (e) {} }
    try { chrome.kill('SIGKILL'); } catch (e) {}
    try { server.kill('SIGKILL'); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    console.log('\n结果：' + pass + ' PASS / ' + fail + ' FAIL\n');
    process.exit(fail ? 1 : 0);
  }
})();
