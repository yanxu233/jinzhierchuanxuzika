/* 诊断：找出 .msg.dmc-msg 的 overflow/border-radius 命中了哪条规则（CDP matched styles）
   ⚠ 2026-12-08：留言卡外层曾是 `msg daily`，被通用 `.daily` 纸卡规则裁成椭圆——
   这个探针留着查「某条通用规则又撞进消息卡」这类问题。 */
'use strict';
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8805, BASE = 'http://127.0.0.1:' + PORT + '/index.html';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-probe-d4-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const server = spawn('python', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--no-proxy-server', '--remote-debugging-port=0',
    '--user-data-dir=' + PROFILE, '--window-size=393,852', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    for (let i = 0; i < 80; i++) { try { await new Promise((res, rej) => { http.get(BASE, r => { r.resume(); r.on('end', res); }).on('error', rej); }); break; } catch (e) { await sleep(150); } }
    let devPort = 0;
    for (let i = 0; i < 80 && !devPort; i++) { try { devPort = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0; } catch (e) {} if (!devPort) await sleep(150); }
    const getJSON = (p) => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: devPort, path: p }, (r) => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej); });
    let list = null;
    for (let i = 0; i < 40; i++) { try { list = await getJSON('/json/list'); if (list && list.length) break; } catch (e) {} await sleep(250); }
    const page = (list || []).find(t => t.type === 'page' && /127\.0\.0\.1:8805/.test(t.url || '')) || (list || []).find(t => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waits = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); } };
    const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
    const ev = async (expr) => {
      const m = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (m.result && m.result.exceptionDetails) throw new Error('JS ' + JSON.stringify(m.result.exceptionDetails.text));
      return m.result && m.result.result && m.result.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable'); await send('CSS.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1800);
    await ev(`(function(){ var raw=JSON.parse(localStorage.getItem('xuzika-v1')||'{}');
      raw.contacts=[{id:'c0',name:'啥鸟',sign:'',avatar:'',status:''}]; raw.activeChat='c0';
      raw.dailyByCid={}; raw.dailyLogByCid={}; raw.anniv={}; raw.annivSaidByCid={};
      localStorage.setItem('xuzika-v1', JSON.stringify(raw)); return 1; })()`);
    await send('Page.navigate', { url: BASE + '?_t=' + Date.now() + '#/home' });
    await sleep(1800);
    await ev(`(function(){ try{ XZ.splash&&XZ.splash.hide&&XZ.splash.hide(); }catch(e){}
      var g = XZ.newGroup({ name: '长句', category: '主字卡', scope: 'public' });
      XZ.addCards(g.id, ['晚安都听我的我不会毁掉你，我只会毁掉自己。']);
      try { XZ.settingsOf('c0').multiCard = { on: false }; } catch(e) {}
      return 1; })()`);
    await sleep(500);
    await ev(`(function(){ var b=document.getElementById('boot'); if (b && b.parentNode) b.parentNode.removeChild(b);
      var h=document.querySelector('.hello'); if(h) h.remove(); return 1; })()`);
    await sleep(400);
    await ev(`XZ.dailyCardTick()`);
    await sleep(700);
    const nodeId = await ev(`(function(){ var e=document.querySelector('.msg.dmc-msg'); if(!e) return 0; return 1; })()`);
    const doc = await send('DOM.getDocument', { depth: -1, pierce: true });
    const q = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '.msg.dmc-msg' });
    console.log('nodeId', q.result.nodeId);
    const ms = await send('CSS.getMatchedStylesForNode', { nodeId: q.result.nodeId });
    const r = ms.result || {};
    function dump(arr, label) {
      (arr || []).forEach(function(item) {
        var rule = item.rule;
        if (!rule) return;
        var props = (rule.style.cssProperties || []).filter(p => /overflow|border-radius|padding|width|display|justify/.test(p.name));
        if (!props.length) return;
        console.log('[' + label + ']', (rule.selectorList && rule.selectorList.text || '').slice(0,120),
          '=>', props.map(p => p.name + ':' + p.value).join('; '),
          '| origin=', rule.origin, 'sheet=', (rule.styleSheetId||''));
      });
    }
    dump(r.matchedCSSRules, 'matched');
    console.log('--- inline ---', JSON.stringify((r.inlineStyle && r.inlineStyle.cssProperties) || []).slice(0, 400));
  } catch (e) { console.log('异常：' + (e && e.message)); }
  finally { try { if (ws) ws.close(); } catch (e) {} try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {} }
})();
