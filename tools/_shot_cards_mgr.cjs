/* ===========================================================
   _shot_cards_mgr.cjs — 字卡库管理控件可见性截图
   用户报「无法创建分组／无法批量移动／无法管理」。
   先灌一批演示数据，再按真机 430 宽截三张：
     _shots/_cards_mgr_list.png   组列表（看「＋新建分组」在哪）
     _shots/_cards_mgr_group.png  组详情（看操作条：多选/查重/排序）
     _shots/_cards_mgr_select.png 多选态（看「移出」钮）
   =========================================================== */
'use strict';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT_HTTP = 8793;
const BASE = 'http://127.0.0.1:' + PORT_HTTP + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-cards-shot-' + Date.now());
const VW = 430, VH = 880;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT_HTTP), '--bind', '127.0.0.1'],
    { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions',
    '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=' + VW + ',' + VH, 'about:blank'
  ], { stdio: 'ignore' });

  try {
    for (let i = 0; i < 80; i++) {
      try { await new Promise((res, rej) => http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej)); break; }
      catch (e) { await sleep(150); }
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
    const page = (list || []).find(t => t.type === 'page' && (t.url || '').indexOf('127.0.0.1:' + PORT_HTTP) >= 0)
      || (list || []).find(t => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
    let id = 0; const waits = new Map();
    ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } });
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    const shot = async (name) => {
      const cdp = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(ROOT, '_shots', name), Buffer.from(cdp.result.data, 'base64'));
      console.log('  saved ' + name);
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await send('Page.navigate', { url: BASE + '#/home' });
    for (let i = 0; i < 80; i++) {
      if (await ev(`typeof XZ==='object' && !!document.querySelector('.view.cx')`)) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`XZ.splash && XZ.splash.hide && XZ.splash.hide()`);
    await ev(`(function(){
      var gs = XZ.data.groups = XZ.data.groups || [];
      function mk(n, cat, lines){ gs.push({id:'g_probe_'+n, name:n, category:cat, scope:'public', contactId:'', cards:lines}); }
      for (var i=1;i<=9;i++) mk('晚安组'+i, '主字卡', ['句子'+i+'之一','句子'+i+'之二']);
      mk('表情一', '表情包', []);
      XZ.flush && XZ.flush();
    })()`);
    await ev(`XZ.go('cards')`);
    await sleep(500);
    await ev(`(function(){var b=document.querySelector('#libBody');if(b)b.scrollTop=0;return true;})()`);
    await shot('_cards_mgr_list_top.png');
    /* 滚到列表底部看「＋新建分组」 */
    await ev(`(function(){var b=document.querySelector('#libBody');b.scrollTop=b.scrollHeight;return b.scrollHeight;})()`);
    await sleep(300);
    await shot('_cards_mgr_list_bottom.png');
    const newVisible = await ev(`(function(){
      var b=document.querySelector('#libNew'); if(!b) return {found:false};
      var r=b.getBoundingClientRect();
      var el=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
      return {found:true, rect:{t:Math.round(r.top),h:Math.round(r.height)},
        hitIsSelf: el===b || b.contains(el), hitText: el?(el.textContent||'').slice(0,20):''};
    })()`);
    console.log('  新建分组钮可见性: ' + JSON.stringify(newVisible));

    /* 进第一组看操作条 */
    await ev(`(function(){var b=document.querySelector('#libBody');b.scrollTop=0;return true;})()`);
    await ev(`(function(){var r=document.querySelector('.lib-row');if(!r)return false;r.click();return true;})()`);
    await sleep(400);
    const barInfo = await ev(`(function(){
      var bar=document.querySelector('.lib-lgacts'); if(!bar) return {found:false};
      var btns=[].slice.call(bar.querySelectorAll('button')).map(function(b){
        var r=b.getBoundingClientRect();
        var el=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2);
        return {t:b.textContent, w:Math.round(r.width), visible:r.width>0&&r.height>0,
          covered:!(el===b||b.contains(el))};
      });
      var fr=bar.getBoundingClientRect();
      return {found:true, barW:Math.round(fr.width), overflowX:bar.scrollWidth>bar.clientWidth,
        barScrollW:bar.scrollWidth, clientW:bar.clientWidth, btns:btns};
    })()`);
    console.log('  组详情操作条: ' + JSON.stringify(barInfo, null, 1));
    await shot('_cards_mgr_group.png');
    /* 多选态 */
    await ev(`(function(){var b=document.querySelector('[data-lg-act="multi"]');if(!b)return false;b.click();return true;})()`);
    await sleep(300);
    await shot('_cards_mgr_select.png');
  } catch (e) {
    console.log('BOOT FAIL: ' + (e && e.stack || e));
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
  }
  process.exit(0);
})();
