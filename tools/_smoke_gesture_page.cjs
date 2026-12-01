/* 手势/页面缺陷量具（tools/_smoke_gesture_page.cjs）
   守两处 2026-11-19 新修：
   缺陷一·长按期间重绘菜单飘位：pointerdown 抓的 row 在 500ms 里被 paintList
        整表重建而 detach，getBoundingClientRect() 全 0，菜单钉到左上角。
        修法：openMsgMenu 开头按 msg id 找回当前行。
   缺陷二·切页确认框残留：route() 只 closeSheet/closeDrawer，确认框悬在新页上，
        点确定还会执行上一页动作。修法：XZ.confirmClose() 当「再想想」收掉。
   用法：node tools/_smoke_gesture_page.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL_BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-gp-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name); } }

(async () => {
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', 'about:blank'], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 80 && !PORT; i++) {
      try { PORT = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {}
      if (!PORT) await sleep(150);
    }
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map(); const errs = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(raw);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
    });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };

    const navToken = 'gp' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: URL_BASE + '?_ms=' + navToken + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    const navToken2 = 'gp2' + Date.now();
    await ev(`location.search='?_ms=${navToken2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken2)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }

    /* ===== 缺陷一：长按期间重绘，菜单要贴着那一条而不是左上角 ===== */
    /* 先造几条自己的消息，行够高、位置明显不在左上角 */
    await ev(`(function(){var cid=XZ.contactId();for(var i=0;i<4;i++)XZ.push('me','长按测试第'+i+'句',null,cid);XZ.touch();return 1;})()`);
    await sleep(300);
    /* 找一条「我的」消息行，记下它的几何；模拟 pointerdown 抓它 → 期间 touch 重绘 → 500ms 到点开菜单 */
    const setup = await ev(`(function(){
      var rows=[].slice.call(document.querySelectorAll('#chatList .msg[data-mid]'));
      var row=null;for(var i=0;i<rows.length;i++){if(rows[i].classList.contains('msg-out') && rows[i].getBoundingClientRect().top>120){row=rows[i];break;}}
      if(!row)return {ok:0};
      window.__gpRow=row; window.__gpMid=row.getAttribute('data-mid');
      var r=row.getBoundingClientRect();return {ok:1,top:Math.round(r.top),mid:window.__gpMid};
    })()`);
    pass(setup.ok === 1, '①前置 找到一条不在顶部的我的消息');
    /* 派 pointerdown 到那一行（触发 500ms 长按计时），随后立刻 touch 让整表重建 */
    await ev(`(function(){
      var r=window.__gpRow.getBoundingClientRect();
      window.__gpRow.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.left+20,clientY:r.top+10,button:0}));
      return 1;
    })()`);
    /* pointerdown 抓 row 后，改这一位的名字 → ctx 变 → paintList 走整表重建，
       旧 row detach。真实对应「长按期间 TA 装扮钟到点换了昵称/头像」。 */
    await ev(`XZ.setContact(XZ.contactId(),{name:'换名了'}); 1`);
    await sleep(700);
    /* 2026-11-28 手势收编：计时到只置旗，松手才挂菜单。松手前先确认没被钉到左上角。 */
    pass(await ev(`!document.querySelector('.msg-menu')`) === true, '① 按住期间不提前弹菜单');
    await ev(`(function(){window.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,button:0,pointerId:7}));return 1;})()`);
    await sleep(120);
    const menuPos = await ev(`(function(){
      var m=document.querySelector('.msg-menu');if(!m)return {open:0};
      var r=m.getBoundingClientRect();return {open:1,left:Math.round(r.left),top:Math.round(r.top),w:Math.round(r.width)};
    })()`);
    pass(menuPos.open === 1, '① 长按到点菜单出现');
    pass(menuPos.top > 100, '① 菜单没被钉到左上角（top=' + menuPos.top + '）');
    pass(menuPos.left > 100, '① 菜单没被钉到左上角（left=' + menuPos.left + '）');
    await ev(`(function(){var m=document.querySelector('.msg-menu');if(m&&m.parentNode)m.parentNode.removeChild(m);return 1;})()`);

    /* ===== 缺陷二：确认框开着切页 → 当场收掉 ===== */
    await ev(`(function(){window.__gpResolved=null; XZ.confirm({title:'留着我',body:'切页后我还悬着吗'}).then(function(v){window.__gpResolved=v;}); return 1;})()`);
    await sleep(100);
    pass(await ev(`!!document.querySelector('.confirm')`) === true, '②前置 确认框已打开');
    await ev(`location.hash='#/cards'; 1`);
    await sleep(500);
    pass(await ev(`XZ.view`) === 'cards', '② 切到字卡库页');
    pass(await ev(`!!document.querySelector('.confirm')`) === false, '② 确认框没残留到新页');
    pass(await ev(`window.__gpResolved`) === false, '② 确认框按「再想想」收掉（resolve false）');

    pass(errs.length === 0, '控制台无异常' + (errs.length ? '：' + errs[0] : ''));
    console.log('\n==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    chrome.kill();
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('SCRIPT FAIL', e.message);
    console.log('==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e2) {}
    chrome.kill();
    process.exit(1);
  }
})();
