/* 通知点击与会话判据量具（tools/_smoke_notify_click.cjs）
   守两个缺陷（都出自「通知说有新消息、聊天里没收到」这一族）：
   缺陷一·前台横幅被废：notifyFor 里 `if (XZ.view === view) return 'in-view'`
         把 watching() 的「同页+同会话」双判据覆盖成「只看页」。在 A 聊天页
         收到 B 的消息 → 不弹横幅（与 notify.js 文件头②直接矛盾）。
   缺陷二·点头条不切人：所有聊天类横幅 action 都是 XZ.go('chuanxun')，
         只切页不切人。后台系统通知点头条、或别页点头条进来，人停在原联系人，
         B 那条消息看不到。
   覆盖：① 真实 asSpeak 落库；② 别页来消息弹横幅（产品硬编码 action）；
        ③ 点头条切到 B；④ 切过去消息看得见；⑤ 聊天页收到 B 消息应弹横幅；
        ⑥ 反向对照：旧 action（只切页）量具必红。
   用法：node tools/_smoke_notify_click.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

let PORT = 0;
const URL_BASE = 'http://127.0.0.1:8766/index.html';
const PROFILE = path.join(os.tmpdir(), 'xz-nc-' + Date.now());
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
    const navTo = async (h) => { await ev(`location.hash='#/` + h + `'; 1`); await sleep(450); };

    const navToken = 'nc' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: URL_BASE + '?_ms=' + navToken + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }
    await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister();const ks=await caches.keys();for(const k of ks)await caches.delete(k);}catch(e){} localStorage.clear(); return 1;})()`);
    const navToken2 = 'nc2' + Date.now();
    await ev(`location.search='?_ms=${navToken2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(navToken2)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(400); break; }
      await sleep(150);
    }

    await ev(`(function(){XZ.data.night.mode='off';XZ.data.night.on=false;var b=document.querySelector('.confirm [data-r="never"]');if(b)b.click();if(XZ.confirmClose)XZ.confirmClose();return 1;})()`);

    const c0 = await ev(`XZ.contactId()`);
    const c1 = await ev(`XZ.addContact({name:'二号'}).id`);
    pass(await ev(`XZ.view`) === 'chuanxun', '前置 当前在聊天页');
    pass(await ev(`XZ.contactId()`) === c0, '前置 当前联系人是甲');

    /* ===== 缺陷二：别页来消息弹横幅（真实 asSpeak，走产品硬编码 action）→ 点头条应切到 B ===== */
    await navTo('cards');
    pass(await ev(`XZ.view`) === 'cards', '②前置 已切到字卡库页');
    const n0 = await ev(`XZ.chat('` + c1 + `').msgs.length`);
    await ev(`XZ.notify.hide(); XZ.asSpeak('` + c1 + `', ['二号发来的那句']); 1`);
    await sleep(200);
    const n1 = await ev(`XZ.chat('` + c1 + `').msgs.length`);
    pass(n1 > n0, '① 真实 asSpeak 落库（' + n0 + '→' + n1 + '）');
    pass(await ev(`document.querySelectorAll('.fg').length`) === 1, '② 别页来消息弹 1 条横幅');
    pass((await ev(`[].map.call(document.querySelectorAll('.fg'),function(e){return e.textContent;}).join('|')`)).indexOf('二号发来的那句') >= 0, '② 横幅上是 B 那句');

    await ev(`(function(){var el=document.querySelector('.fg');if(el)el.click();return 1;})()`);
    await sleep(500);
    pass(await ev(`XZ.view`) === 'chuanxun', '② 点头条后回到聊天页');
    pass(await ev(`XZ.contactId()`) === c1, '② 点头条后切到 B（当前 ' + (await ev(`XZ.contactId()`)) + '）');
    const visible = await ev(`(function(){var list=document.querySelector('#chatList');return !!(list && list.textContent.indexOf('二号发来的那句')>=0);})()`);
    pass(visible, '③ B 那条消息在聊天里看得见');

    /* ===== 缺陷一：聊天页收到 B 消息，前台横幅应弹（同页不同会话）===== */
    await ev(`XZ.switchContact('` + c0 + `'); XZ.notify.hide(); 1`);
    await sleep(200);
    pass(await ev(`XZ.contactId()`) === c0, '⑤前置 回到甲的聊天页');
    await ev(`XZ.asSpeak('` + c1 + `', ['聊天页里 B 又来一句']); 1`);
    await sleep(200);
    const r5 = await ev(`XZ.notifyFor('chuanxun',{title:'二号',body:'诊断用',src:'chat',uid:'chat:` + c1 + `',cid:'` + c1 + `'})`);
    console.log('     [诊断] 聊天页收到 B 消息，notifyFor 返回：' + r5 + '（期望 fg）');
    pass(await ev(`document.querySelectorAll('.fg').length`) === 1, '⑤ 聊天页收到 B 消息 弹横幅（同页不同会话）');

    /* ===== 反向对照：旧 action（只切页）量具必红——证明不是空转 ===== */
    await ev(`XZ.switchContact('` + c0 + `'); XZ.notify.hide(); 1`);
    await sleep(150);
    await ev(`XZ.notify.fg({title:'二号',body:'旧口径那句',src:'chat',uid:'chat:` + c1 + `',cid:'` + c1 + `',action:function(){if(XZ.go)XZ.go('chuanxun');}}); 1`);
    await sleep(150);
    await ev(`(function(){var el=document.querySelector('.fg');if(el)el.click();return 1;})()`);
    await sleep(400);
    pass(await ev(`XZ.contactId()`) === c0, '⑥反例 旧 action（只切页）点头条后仍在甲——量具抓得住缺陷');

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
