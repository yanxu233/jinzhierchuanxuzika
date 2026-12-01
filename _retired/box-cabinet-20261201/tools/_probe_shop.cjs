/* 探针：抽屉顶栏四枚钮 ＋ 周边页「TA 买的」＋ 展柜里 TA 自己买的（截图＋断言输出） */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8795, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-shop-' + Date.now());
const OUT = path.join(ROOT, '_shots', 'probe');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=430,920', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map(); const errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails && m.params.exceptionDetails.text));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        errors.push((m.params.args || []).map(a => a.value || a.description).join(' '));
    };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
      if (r.result && r.result.exceptionDetails) return 'ERR:' + JSON.stringify(r.result.exceptionDetails.text);
      return r.result && r.result.result ? r.result.result.value : null;
    };
    const shot = async (name) => {
      const s = await send('Page.captureScreenshot', { format: 'png' });
      if (s.result && s.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(s.result.data, 'base64'));
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 920, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(2600);
    console.log('boot errors:', errors.slice(0, 3));
    /* 夜里开站会弹「夜间免打扰·每晚问我」，挡住取景：先点掉「先不用」。 */
    console.log('dnd dismissed:', await ev(`(function(){var c=document.querySelector('.confirm');var n=0;if(c){var b=c.querySelectorAll('.confirm-acts button');if(b.length){b[b.length-1].click();n=b.length}}try{XZ.nightSetMode('auto')}catch(e){}return n+':'+JSON.stringify(XZ.nightCfg&&XZ.nightCfg())})()`));
    await sleep(500);

    await ev('XZ.openDrawer()');
    await sleep(700);
    await shot('d1_drawer');
    console.log('acts:', await ev(`document.querySelectorAll('.dw-top-acts .dw-ic').length`));
    console.log('name box:', await ev(`JSON.stringify((function(){var n=document.querySelector('.dw-topbar .nm');var r=n.getBoundingClientRect();return {w:Math.round(r.width),sw:n.scrollWidth,txt:n.textContent};})())`));
    console.log('topbar overflow:', await ev(`(function(){var t=document.querySelector('.dw-topbar');return t.scrollWidth+'/'+t.clientWidth;})()`));

    /* 点周边钮 → #/box */
    await ev(`document.querySelector('[data-act="box"]').click()`);
    await sleep(1000);
    console.log('hash:', await ev('location.hash'));
    console.log('title:', await ev(`(document.querySelector('.bpage .tb-title')||{}).textContent`));
    console.log('tabs:', await ev(`document.querySelectorAll('#bxTags button').length + ' | ' + [].map.call(document.querySelectorAll('#bxTags button'),function(b){return b.textContent}).join(',')`));
    await shot('d2_box');

    await ev(`document.querySelector('#bxTags [data-t="store"]').click()`);
    await sleep(600);
    await shot('d3_shop_empty');
    console.log('empty text:', await ev(`(document.querySelector('#bxStoreZone')||{}).textContent`));

    await ev(`document.querySelector('[data-shop-go]').click()`);
    await sleep(700);
    await shot('d4_shop_one');
    console.log('after buy:', await ev(`JSON.stringify({n:XZ.shopBook().length, txt:document.querySelector('#bxStoreZone').textContent.slice(0,80)})`));
    console.log('wallet ta:', await ev(`XZ.rpWallet().ta`));

    await ev(`document.querySelector('#bxTags [data-t="store"]').click(); document.querySelector('[data-shop-go]').click()`);
    await sleep(500);
    await ev(`document.querySelector('[data-shop-go]').click()`);
    await sleep(700);
    await shot('d5_shop_many');
    console.log('shop count:', await ev(`JSON.stringify({n:XZ.shopBook().length, total:XZ.shopTotal()})`));

    await ev(`document.querySelector('[data-shop]').click()`);
    await sleep(700);
    await shot('d6_shop_sheet');
    console.log('sheet:', await ev(`(document.querySelector('.sheet')||{}).textContent`));
    await ev('XZ.closeSheet()');

    /* 展柜：把一件 TA 自己买的摆上去 */
    console.log('cabOwned has shop:', await ev(`XZ.cabOwned().filter(function(i){return i.shop}).length`));
    console.log('place:', await ev(`(function(){var s=XZ.cabOwned().filter(function(i){return i.shop})[0];return s? JSON.stringify(XZ.cabPlace(XZ.contactId(), s.id)): 'none';})()`));
    await ev(`XZ.go('cabinet')`);
    await sleep(1200);
    await shot('d7_cabinet');
    console.log('cab items:', await ev(`JSON.stringify(XZ.cabRoot().items.map(function(i){return {n:i.name,shop:!!i.shop,em:i.em}}))`));

    /* 点那件看详情 */
    await ev(`(function(){var b=document.querySelector('.cab-item');if(b)b.click();})()`);
    await sleep(700);
    await shot('d8_cab_sheet');
    console.log('cab sheet:', await ev(`(document.querySelector('.sheet')||{}).textContent`));

    console.log('430 tabs:', await ev(`(function(){var t=document.querySelector('#bxTags');return t.scrollWidth+'/'+t.clientWidth;})()`));
    /* 窄屏复核（375）：五枚页签与顶栏四枚钮在更窄的机器上有没有溢出 */
    await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: false });
    await ev(`XZ.go('box')`);
    await sleep(900);
    console.log('375 tabs:', await ev(`(function(){var t=document.querySelector('#bxTags');return t.scrollWidth+'/'+t.clientWidth;})()`));
    console.log('375 shop tab visible:', await ev(`(function(){var b=document.querySelector('#bxTags [data-t="store"]');if(!b)return 'no';var r=b.getBoundingClientRect();return Math.round(r.right)+'/'+window.innerWidth;})()`));
    await ev('XZ.openDrawer()');
    await sleep(600);
    await shot('d9_drawer_375');
    console.log('375 bar:', await ev(`(function(){var t=document.querySelector('.dw-topbar');return t.scrollWidth+'/'+t.clientWidth;})()`));
    console.log('375 name:', await ev(`(function(){var n=document.querySelector('.dw-topbar .nm');return Math.round(n.getBoundingClientRect().width)+'/'+n.scrollWidth;})()`));
    console.log('errors:', errors.slice(0, 5));
    console.log('done');
  } catch (e) { console.log('异常：' + (e && e.stack || e)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} }
})();
