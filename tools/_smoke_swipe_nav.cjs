'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..', process.env.XZ_WWW || '');
const PORT = 8816, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-swipe-nav-' + Date.now());
process.on('exit', function () {
  for (let i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  ' + extra : '')); }
}
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; } catch (e) { await sleep(150); }
    }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) {
      try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!devPort) await sleep(150);
    }
    const getJSON = p => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: devPort, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
    let list = null;
    for (let i = 0; i < 40; i++) {
      try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {}
      await sleep(250);
    }
    const page = (list || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) || (list || []).find(t => t.type === 'page');
    if (!page) throw new Error('找不到页面目标');
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(), errors = [];
    ws.on('message', raw => {
      const m = JSON.parse(raw);
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text || 'exception');
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    });
    const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    const token = String(Date.now());
    await send('Page.navigate', { url: BASE + '?_t=' + token + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && XZ.swipeNav && XZ.swipeNav.state().ready && !!document.querySelector('.view.cx')`)) break;
      await sleep(150);
    }
    await ev(`(function(){var b=document.querySelector('#boot');if(b)b.remove();return true;})()`);
    await sleep(300);
    /* 23:00–01:00 跑量具时夜里免打扰会弹「开启」框，盖住边缘手势（本机时钟环境因素）。 */
    await ev(`(function(){var b=document.querySelector('.confirm');if(b&&/夜里免打扰/.test(b.textContent)){var off=b.querySelector('[data-r="off"]');if(off)off.click();}return true;})()`);
    const state = () => ev(`JSON.stringify(XZ.swipeNav.state())`);
    const waitHash = async h => { for (let i = 0; i < 50; i++) { if ((await ev(`location.hash`)) === h) return true; await sleep(100); } return false; };
    const waitView = async v => { for (let i = 0; i < 50; i++) { if ((await ev(`XZ.view`)) === v) return true; await sleep(100); } return false; };
    const point = async () => ev(`(function(){var v=document.querySelector('.stage>.view .vbody');if(!v)return null;var r=v.getBoundingClientRect();for(var y=r.top+90;y<r.bottom-60;y+=45){for(var x=70;x<r.right-50;x+=55){var e=document.elementFromPoint(x,y);if(!e)continue;if(e.closest('input,textarea,select,button,a,[contenteditable],.topbar,.cx-hero,.composer,.cx-nav'))continue;var n=e,sc=false;while(n&&n!==v){var o=getComputedStyle(n).overflowX;if((o==='auto'||o==='scroll')&&n.scrollWidth>n.clientWidth+2){sc=true;break;}n=n.parentElement;}if(!sc)return {x:x,y:y};}}return null;})()`);
    /* 边缘起手（2026-12-01）：只有页面容器左右 28px 带内起手才接管。
       量具里凡是要「真翻页」的手势都从这一带起手；中间起手用于反向对照。 */
    const edgePoint = async side => ev(`(function(){
      var v=document.querySelector('.stage>.view');if(!v)return null;
      var r=v.getBoundingClientRect(),xs=[],i;
      if('${side}'==='left'){for(i=4;i<=26;i+=4)xs.push(r.left+i);}
      else {for(i=4;i<=26;i+=4)xs.push(r.right-i);}
      for(var y=r.top+90;y<r.bottom-60;y+=45){
        for(var k=0;k<xs.length;k++){
          var x=xs[k],e=document.elementFromPoint(x,y);
          if(!e)continue;
          if(e.closest('input,textarea,select,button,a,[contenteditable],.topbar,.cx-hero,.composer,.cx-nav,.drawer-ov,.ov,.sheet-full'))continue;
          var n=e,sc=false;
          while(n&&n!==v){var o=getComputedStyle(n).overflowX;if((o==='auto'||o==='scroll')&&n.scrollWidth>n.clientWidth+2){sc=true;break;}n=n.parentElement;}
          if(sc)continue;
          return {x:x,y:y};
        }
      }
      return null;
    })()`);
    const touch = (type, x, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const swipe = async (x1, y1, x2, y2, steps) => {
      await touch('touchStart', x1, y1);
      for (let i = 1; i <= steps; i++) { await touch('touchMove', x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps); await sleep(16); }
      await touch('touchEnd', x2, y2);
      await sleep(420);
    };

    console.log('\nA. 抽屉跳页与历史栈');
    await ev(`XZ.openDrawer(); true`); await sleep(280);
    await ev(`document.querySelector('.drawer-item[data-k="cards"]').click(); true`);
    ok('抽屉滑出后进入字卡库', await waitHash('#/cards') && await waitView('cards'));
    await sleep(380);
    ok('抽屉节点已撤掉', await ev(`!document.querySelector('.drawer-ov')`));
    let st = JSON.parse(await state());
    ok('历史栈记录 home → cards', st.depth === 2 && st.index === 1 && st.canBack, JSON.stringify(st));

    console.log('\nB. 全站横滑返回／前进（边缘起手）');
    let p = await edgePoint('left');
    ok('找到左侧边缘触点', !!p, JSON.stringify(p));
    await swipe(p.x, p.y, p.x + 250, p.y, 10);
    ok('右滑返回聊天页', await waitHash('#/home') && await waitView('chuanxun'));
    ok('翻页动画接住手指位移', await ev(`parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--xz-swipe-dx')) > 50`));
    st = JSON.parse(await state());
    ok('返回后可在历史栈中前进', st.index === 0 && st.canForward, JSON.stringify(st));
    /* 反向对照：页面中间起手的大幅横滑不接管（旧版会翻页，用户报的误触）。
       聊天页中间左滑旧版会开抽屉——现在也不该接管。 */
    p = await point();
    await swipe(p.x, p.y, p.x - 250, p.y, 10);
    ok('页面中间左滑不前进/不开抽屉（反向）', (await ev(`location.hash`)) === '#/home' && !(await ev(`!!document.querySelector('.drawer-ov')`)));
    /* 前进手必须落在非聊天页上：先造 home→cards→letter，再从 cards 往前滑。 */
    await ev(`XZ.go('cards'); true`); await waitView('cards'); await sleep(300);
    await ev(`XZ.go('letter'); true`); await waitView('letter'); await sleep(300);
    await ev(`XZ.back('home'); true`); await waitView('cards'); await sleep(320);
    p = await edgePoint('right');
    ok('找到右侧边缘触点', !!p, JSON.stringify(p));
    await swipe(p.x, p.y, p.x - 250, p.y, 10);
    ok('左滑前进到信箱', await waitHash('#/letter') && await waitView('letter'));
    await ev(`XZ.back('home'); true`); await waitView('cards'); await sleep(380);

    console.log('\nC. 误触保护');
    p = await edgePoint('left');
    await swipe(p.x, p.y, p.x, p.y - 180, 8);
    ok('竖滑不翻页', (await ev(`location.hash`)) === '#/cards');
    p = await edgePoint('left');
    await swipe(p.x, p.y, p.x - 35, p.y, 3);
    ok('小幅横滑回弹且不翻页', (await ev(`location.hash`)) === '#/cards');
    ok('回弹后没有残留 transform', await ev(`!document.querySelector('.stage>.view').style.transform`));
    /* 中间起步的大幅右滑（历史栈可返回）：旧版会回聊天页，现在不该接管。 */
    p = await point();
    await swipe(p.x, p.y, p.x + 250, p.y, 10);
    ok('页面中间右滑不返回（反向）', (await ev(`location.hash`)) === '#/cards');
    const sc = await ev(`(function(){var n=document.querySelector('.lib-cats');if(!n)return null;var r=n.getBoundingClientRect();return {x:r.left+40,y:r.top+r.height/2,w:r.width};})()`);
    if (sc) {
      await swipe(sc.x + Math.min(120, sc.w - 10), sc.y, sc.x + 10, sc.y, 8);
      ok('页内横向滚动区不触发翻页', (await ev(`location.hash`)) === '#/cards');
    }
    await ev(`XZ.openDrawer(); true`); await sleep(280);
    await swipe(215, 520, 215, 300, 8);
    ok('抽屉打开时全页手势让路', await ev(`!!document.querySelector('.drawer-ov')`));
    await ev(`XZ.closeDrawer(); true`); await sleep(250);

    console.log('\nD. 抽屉关闭动画从手指位置继续');
    /* 23:00–01:00 跑量具时夜里免打扰会弹「开启」框，盖在抽屉上把触摸吃掉（环境因素，不是代码问题）。 */
    await ev(`(function(){var b=document.querySelector('.confirm');if(b&&/夜里免打扰/.test(b.textContent)){var off=b.querySelector('[data-r="off"]');if(off)off.click();}return true;})()`);
    await ev(`XZ.openDrawer(); true`); await sleep(280);
    /* 公告卡（z110）会盖在抽屉（z66）上：抽屉一开就得让位（.hello--yield），
       否则屏幕中心那一点落在公告正文上，手指怎么滑都推不动抽屉。 */
    const helloThere = await ev(`!!document.querySelector('.hello')`);
    ok('公告卡在时抽屉打开，公告卡让位', !helloThere || await ev(`document.querySelector('.hello').classList.contains('hello--yield')`));
    await touch('touchStart', 300, 500);
    for (let x = 275; x >= 170; x -= 25) { await touch('touchMove', x, 500); await sleep(16); }
    const dragX = await ev(`document.querySelector('.drawer').style.transform`);
    const dragOpacity = await ev(`getComputedStyle(document.querySelector('.drawer-ov')).opacity`);
    await touch('touchEnd', 170, 500);
    const closeX = await ev(`(function(){var m=getComputedStyle(document.querySelector('.drawer')).transform;var n=m&&m!=='none'?new DOMMatrixReadOnly(m).m41:0;return n;})()`);
    const closeOpacity = await ev(`getComputedStyle(document.querySelector('.drawer-ov')).opacity`);
    ok('抽屉跟手到位', /translateX\(-1[2-9][0-9]px\)/.test(dragX), dragX);
    ok('拖动时抽屉保持不透明', dragOpacity === '1', dragOpacity);
    ok('松手后从原位置继续滑出', closeX < -80, 'computedX=' + closeX);
    ok('关闭时抽屉仍不透明', closeOpacity === '1', closeOpacity);
    await sleep(300);
    ok('抽屉完成关闭', await ev(`!document.querySelector('.drawer-ov')`));
    ok('抽屉收起后公告卡回到前台（确认这一步没被绕过）', !helloThere || await ev(`!document.querySelector('.hello') || !document.querySelector('.hello').classList.contains('hello--yield')`));

    console.log('\nE. 顶栏返回与滑动共用历史');
    await ev(`XZ.back('home'); true`);
    ok('XZ.back 仍回聊天页', await waitHash('#/home'));
    st = JSON.parse(await state());
    ok('XZ.back 消费同一历史栈', st.index === 0 && st.canForward, JSON.stringify(st));

    console.log('\nF. 联系人主页横滑返回（翻页手感）');
    await ev(`XZ.openProfile(XZ.contactId()); true`);
    ok('进联系人主页', await waitHash('#/profile?cid=c0'));
    await sleep(240);
    st = JSON.parse(await state());
    ok('联系人主页可回聊天页', st.canBack === true && st.current === 'profile?cid=c0', JSON.stringify(st));
    let pf = await edgePoint('left');
    ok('联系人主页找到左侧边缘触点', !!pf, JSON.stringify(pf));
    if (pf) {
      /* 70px 有意的拖动必须翻页——旧版按屏宽 20%（430 屏上 86px）卡闸，
         这一段一律回弹，就是用户报的「莫名其妙回弹」。 */
      await swipe(pf.x, pf.y, pf.x + 70, pf.y, 10);
      ok('70px 拖动翻回聊天页（不回弹）', await waitHash('#/home') && await waitView('chuanxun'));
      await sleep(300);
      await ev(`XZ.openProfile(XZ.contactId()); true`);
      await waitHash('#/profile?cid=c0'); await sleep(240);
      pf = await edgePoint('left');
      /* 40px 的手抖不该翻页——旧版 34px＋速度闸太松，轻甩一下就翻。 */
      await swipe(pf.x, pf.y, pf.x + 40, pf.y, 3);
      ok('40px 小抖不翻页', (await ev(`location.hash`)) === '#/profile?cid=c0');
      ok('小抖回弹后无残留 transform', await ev(`!document.querySelector('.stage>.view').style.transform`));
      await ev(`XZ.back('home'); true`); await waitHash('#/home'); await sleep(200);
    }

    console.log('\nG. 手势卫生：二指残留 + click 闸不外溢');
    await ev(`XZ.go('cards'); true`); await waitView('cards'); await sleep(320);
    /* 二指中途落下：旧版直接 gesture=null，拖起来的 .xz-swiping / transform 留在页面上。 */
    {
      const q = await edgePoint('left');
      await touch('touchStart', q.x, q.y);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', q.x + i * 10, q.y); await sleep(16); }
      /* 第二根手指落下（两个触点，id 2） */
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
        { x: q.x + 60, y: q.y, id: 1 }, { x: q.x + 120, y: q.y + 60, id: 2 }
      ] });
      await sleep(280);
      ok('二指打断后不留 xz-swiping', await ev(`!document.querySelector('.stage>.view').classList.contains('xz-swiping')`));
      ok('二指打断后不留位移', await ev(`!document.querySelector('.stage>.view').style.transform`));
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(120);
    }
    /* 拖过一次之后紧接着的合法 click 不能被吞：旧版 450ms 全局闸只要那次没生成
       click 就一直挂在 document 上，把下一跳点按吃掉。 */
    {
      const q = await edgePoint('left');
      await swipe(q.x, q.y, q.x + 48, q.y, 6);   /* 拖了但没到翻页闸 */
      await sleep(60);
      const prevented = await ev(`(function(){
        var b=document.querySelector('.lib-cats button')||document.querySelector('button');
        if(!b)return null;
        var e=new MouseEvent('click',{bubbles:true,cancelable:true});
        b.dispatchEvent(e);
        return e.defaultPrevented;
      })()`);
      ok('拖动后的下一发 click 不被吞', prevented === false, 'defaultPrevented=' + prevented);
    }

    console.log('\nH. 误触再收紧（20px 点按横移／急抖 50px／斜向下滑，均从边缘起手）');
    {
      const q = await edgePoint('left');
      ok('H 找到左侧边缘触点', !!q, JSON.stringify(q));
      if (q) {
        /* 点按时手指横移 20px（旧版 12px 就 active）：整页不该跟手抖动。 */
        await touch('touchStart', q.x, q.y);
        for (let i = 1; i <= 3; i++) { await touch('touchMove', q.x + 20 * i / 3, q.y); await sleep(16); }
        const swiping = await ev(`document.querySelector('.stage>.view').classList.contains('xz-swiping')`);
        await touch('touchEnd', q.x + 20, q.y);
        await sleep(300);
        ok('20px 点按横移不接管页面', swiping === false, 'xz-swiping=' + swiping);
        ok('20px 点按横移不翻页', (await ev(`location.hash`)) === '#/cards');
        ok('20px 横移后无残留 transform', await ev(`!document.querySelector('.stage>.view').style.transform`));

        /* 快速甩 50px（旧版 46px/0.5 的 Velocity 闸会翻）。 */
        await touch('touchStart', q.x, q.y);
        await touch('touchMove', q.x + 25, q.y); await sleep(16);
        await touch('touchMove', q.x + 50, q.y); await sleep(16);
        await touch('touchEnd', q.x + 50, q.y);
        await sleep(360);
        ok('急抖 50px 不靠速度闸翻页', (await ev(`location.hash`)) === '#/cards');

        /* 斜向下滑（dx 16、dy 30）：方向锁应判成竖向交回列表滚。 */
        await touch('touchStart', q.x, q.y);
        await touch('touchMove', q.x + 16, q.y + 30); await sleep(16);
        const diag = await ev(`document.querySelector('.stage>.view').classList.contains('xz-swiping')`);
        await touch('touchMove', q.x + 20, q.y + 70); await sleep(16);
        await touch('touchEnd', q.x + 20, q.y + 70);
        await sleep(300);
        ok('斜向下滑不接管页面', diag === false, 'xz-swiping=' + diag);
        ok('斜向下滑不翻页', (await ev(`location.hash`)) === '#/cards');
      }
    }
    ok('全程无脚本异常', errors.length === 0, errors.join(' | '));
  } catch (e) {
    fail++; console.error('  BOOM ' + (e && e.stack || e));
  } finally {
    console.log('\n=== ' + pass + ' PASS / ' + fail + ' FAIL ===');
    try { if (ws) ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    process.exit(fail ? 1 : 0);
  }
})();
