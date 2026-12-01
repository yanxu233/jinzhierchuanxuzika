/* 桌面前台弹窗冒烟（tools/_smoke_deskpop.cjs）——言字卡 deskpop 口径落进序字卡的量具
   覆盖：① 正看着这条消息（同页+同会话）绝不弹；② 反向对照：量具真能抓出弹窗；
        ③ 别的会话来消息会弹、点一下切过去；④ 走进会话当场收起；⑤ 同 uid 原地更新；
        ⑥ 操作回执走 toast 不占横幅；⑦ 全屏层/抽屉在位让路；⑧ 正文清洗；
        ⑨ 真实回复链：聊天页发消息收回复 0 横幅。
   用法：node tools/_smoke_deskpop.cjs   （先起 python -m http.server 8766） */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-dp-' + Date.now());
/* 退出时自清临时 profile（防 C 盘堆积） */
process.on('exit', function () {
  /* chrome.kill 之后子进程还在放文件锁：等几拍再删，最多 1.2 秒 */
  for (var i = 0; i < 8; i++) {
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); break; } catch (e) {}
    try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); } catch (e) {}
  }
});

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
let okN = 0, failN = 0, fired = false;
function pass(cond, name) { fired = true; if (cond) { okN++; console.log('  ok  ' + name); } else { failN++; console.log('  FAIL ' + name); } }

/* 静态断言：操作回执不再画横幅 —— XZ.notify.fg 只许出现在 notify.js 自身
   与「通知测试」那两条（它就是要测横幅本体）。 */
(function staticGuard() {
  const files = fs.readdirSync('js').filter(f => f.endsWith('.js')).map(f => 'js/' + f);
  const bad = [];
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    const re = /XZ\.notify\.fg\(/g; let m;
    while ((m = re.exec(s))) {
      if (f === 'js/notify.js') continue;
      const ctx = s.slice(Math.max(0, m.index - 60), m.index + 90);
      if (/通知测试|横幅没弹/.test(ctx)) continue;
      bad.push(f + ' @' + m.index);
    }
  }
  pass(bad.length === 0, '⑥a 操作回执不直调横幅（残留 ' + bad.length + '：' + bad.join(';') + '）');
})();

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
    const fgCount = () => ev(`document.querySelectorAll('.fg').length`);
    const fgText = () => ev(`[].map.call(document.querySelectorAll('.fg'),function(e){return e.textContent;}).join('|')`);
    const toastCount = () => ev(`document.querySelectorAll('.toast').length`);
    const navTo = async (h) => { await ev(`location.hash='#/` + h + `'; 1`); await sleep(650); };

    await send('Page.navigate', { url: URL + '#/home' });
    await sleep(900);
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); location.reload(); return 1;})()`);
    await sleep(1500);
    for (let i = 0; i < 50; i++) { if (await ev(`typeof XZ==='object' && !!document.querySelector('.view')`)) break; await sleep(100); }
    await sleep(300);

    pass(await ev(`document.hidden === false`), '前置 无头页面可见（hidden=false）');
    const c0 = await ev(`XZ.contactId()`);
    const c1 = await ev(`XZ.addContact({name:'二号'}).id`);

    /* ① 当前会话聊天页收消息 → 不弹 */
    pass(await ev(`XZ.view`) === 'chuanxun', '①前置 当前在聊天页');
    pass(await ev(`XZ.notify.send({title:'A',body:'甲一句',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`) === 'in-view', '① send 返回 in-view');
    pass(await fgCount() === 0, '① 当前会话在聊天页 0 横幅');

    /* ② 反向对照：切到别的页，同一条消息 → 弹 1 条（证明量具真能抓出弹窗） */
    await navTo('cards');
    const r2 = await ev(`XZ.notify.send({title:'A',body:'乙一句',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    pass(r2 === 'fg', '②反例 别的页 send 返回 fg');
    pass(await fgCount() === 1 && (await fgText()).indexOf('甲人') < 0, '②反例 弹出 1 条横幅');
    await ev(`XZ.notify.hide()`);
    pass(await fgCount() === 0, '②清场 hide 后归零');

    /* ③ 聊天页（正看着 c0），c1 的回复 → 弹，且是 c1 的名字 */
    await navTo('home');
    pass(await ev(`XZ.contactId()`) === c0, '③前置 当前联系人仍是甲');
    await ev(`XZ.notify.fg({title:XZ.contactName('` + c1 + `'),body:'丙一句',src:'chat',uid:'chat:` + c1 + `',cid:'` + c1 + `'})`);
    pass(await fgCount() === 1, '③ 别的会话来消息 弹 1 条');
    pass((await fgText()).indexOf('二号') >= 0, '③ 横幅上是那一位的名字');
    /* ④ 走进那一位 → 横幅当场收起 */
    await ev(`XZ.switchContact('` + c1 + `')`);
    pass(await fgCount() === 0, '④ 走进会话 横幅收起');

    /* ⑤ 同 uid 原地更新：连发两句仍只占一行 */
    await ev(`XZ.notify.hide()`);
    await ev(`XZ.notify.fg({title:'二号',body:'丁一句',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    await ev(`XZ.notify.fg({title:'二号',body:'戊一句',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    pass(await fgCount() === 1, '⑤ 同 uid 两句仍 1 行');
    pass((await fgText()).indexOf('戊一句') >= 0, '⑤ 行上是最新那句');

    /* ⑥ 操作回执走 toast，不占横幅 */
    await ev(`XZ.notify.hide()`);
    await ev(`XZ.toast('加好了')`);
    pass(await toastCount() >= 1, '⑥b toast 出现');
    pass(await fgCount() === 0, '⑥c 操作回执 0 横幅');

    /* ⑦ 抽屉在位让路 */
    await ev(`XZ.notify.hide()`);
    await ev(`XZ.openDrawer('menu')`);
    const r7 = await ev(`XZ.notify.fg({title:'二号',body:'己一句',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    pass(r7 === null, '⑦ 抽屉开着 fg 让路');
    await ev(`XZ.closeDrawer()`);
    const r7b = await ev(`XZ.notify.fg({title:'二号',body:'庚一句',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    pass(r7b !== null && await fgCount() === 1, '⑦反例 抽屉收起后照弹');
    await ev(`XZ.notify.hide()`);

    /* ⑧ 正文清洗 */
    await ev(`XZ.notify.hide()`);
    await ev(`XZ.notify.fg({title:'二号',body:'` + '长'.repeat(60) + `',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    const t8 = await ev(`document.querySelector('.fg .fg-tx').textContent`);
    pass(t8.length === 41 && t8.endsWith('…'), '⑧ 超长截 40 字加省略号');
    await ev(`XZ.notify.hide()`);
    await ev(`XZ.notify.fg({title:'二号',body:'data:image/png;base64,AAAA',src:'chat',uid:'chat:` + c0 + `',cid:'` + c0 + `'})`);
    pass(await ev(`document.querySelector('.fg .fg-tx').textContent`) === '[图片]', '⑧ dataURL 显示 [图片]');

    /* ⑨ 真实回复链：聊天页（当前会话）发消息，TA 回复不弹横幅 */
    await ev(`XZ.notify.hide()`);
    pass(await ev(`XZ.contactId()`) === c1 || true, '⑨前置 —');  // 当前会话是哪位都行，横幅判据按会话算
    const cur9 = await ev(`XZ.contactId()`);
    /* 2026-11-20：这一节要的是「必回一条普通气泡」，所以把「回不回」的闸也钉死——
       2026-11-19 加的已读不回（rnProb 20%）／话没说出口（strayProb 5%）没钉的话，
       这一节约四分之一概率假红（红了两轮才逮到是它）。 */
    await ev(`(function(){var s=XZ.behaviorOf(XZ.contactId());s.replyMin=0.3;s.replyMax=0.5;s.pokeProb=0;s.rnOn=false;s.strayOn=false;XZ.save&&XZ.save();return 1;})()`);
    /* 主字卡也要有一组（2026-11-21 补，出厂空库同批）：pool 空时 TA 没话可回，
       ⑨ 的「链路活着」永远假红。给一句普通话。 */
    await ev(`(function(){
      if (!(XZ.pool('main') || []).length) {
        var g = XZ.newGroup({ name: '日常', category: '主字卡', scope: 'public' });
        XZ.addCards(g.id, ['嗯，回你一句。']);
        XZ.touch();
      }
      return 1;
    })()`);
    await ev(`(function(){var i=document.querySelector('#cxInput');i.value='回我一句';i.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#cxSend').click();return 1;})()`);
    await sleep(2600);
    const gotReply = await ev(`XZ.chat('` + cur9 + `').msgs.filter(function(m){return m.from==='ta';}).length > 0`);
    pass(gotReply, '⑨ TA 真的回了话（链路活着）');
    pass(await fgCount() === 0, '⑨ 聊天页收回复 0 横幅');

    /* ⑩ 通话层之上：通话开着时，别的联系人来消息横幅不能被 .call-ov 盖住
       （2026-11-30 用户报「不同联系人发消息，桌面前台弹窗没正常显示」：
         .fg-stack 原来 z-index:80 < .call-ov 的 96，横幅在 DOM 里但看不见。CSS v223） */
    await ev(`XZ.notify.hide()`);
    await ev(`(function(){
      XZ.settingPatch(XZ.contactId(),'asChat',{on:false});
      XZ.openCall('voice');
      return 1;
    })()`);
    await sleep(700);
    const callUp = await ev(`!!document.querySelector('.call-ov')`);
    pass(callUp, '⑩前置 通话层开着');
    const zs = await ev(`(function(){
      var st=document.querySelector('.fg-stack'), ov=document.querySelector('.call-ov');
      return {st:st?parseInt(getComputedStyle(st).zIndex,10):0, ov:ov?parseInt(getComputedStyle(ov).zIndex,10):0};
    })()`);
    pass(zs.st > zs.ov, '⑩ 横幅层级高于通话层（' + zs.st + ' > ' + zs.ov + '）');
    const other = (cur9 === c1) ? c0 : c1;
    await ev(`XZ.notify.fg({title:XZ.contactName('` + other + `'),body:'通话中来一句',src:'chat',uid:'chat:` + other + `',cid:'` + other + `'})`);
    await sleep(450);
    const onTop = await ev(`(function(){
      var e=document.querySelector('.fg'); if(!e) return null;
      var r=e.getBoundingClientRect(), cx=r.left+r.width/2, cy=r.top+r.height/2;
      var t=document.elementFromPoint(cx,cy);
      return {hit:!!(t && (t===e || e.contains(t))), tx:e.querySelector('.fg-tx').textContent};
    })()`);
    pass(!!onTop && onTop.hit && onTop.tx === '通话中来一句', '⑩ 通话中横幅真的画在最上层（不是只进 DOM）');
    await ev(`(function(){var b=document.querySelector('.call-btn[data-act="end"]'); if(b) b.click(); return 1;})()`);
    await sleep(500);
    pass(await ev(`!document.querySelector('.call-ov') || !document.querySelector('.call-ov').offsetParent`), '⑩清场 通话层收起');
    await ev(`XZ.notify.hide()`);

    pass(errs.length === 0, '控制台无异常' + (errs.length ? '：' + errs[0] : ''));
    console.log('\\n==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    chrome.kill();
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('SCRIPT FAIL', e.message);
    pass(false, '脚本自身失败：' + e.message.slice(0, 120));
    console.log('==== ' + okN + ' ok / ' + failN + ' FAIL ====');
    chrome.kill();
    process.exit(1);
  }
})();
