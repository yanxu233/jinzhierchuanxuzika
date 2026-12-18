/* 精简入口「收起痕迹」量具（tools/_smoke_lean_hint.cjs，2026-12-04）
   病根：OPPO Reno14 / 荣耀 50 双机报「其它功能设置全部消失，字卡库也找不到」——
   perm.lean 开着时抽屉「其他功能」整组（占卜/信箱/字卡库/经期/日程与状态/
   记录与统计/搜索）就地蒸发，一点痕迹不留，用户不知道收过、更不知道去哪开回来
   （入口在 回复设置 → 界面与其他 → 精简入口，最深一组）。
   修法：lean 开着时原地留一行 .dw-lean「其他功能收着 · N 项 · 点一下全部展开」，
   真点它＝permSet('lean', false) 落盘并重开抽屉，整组当场回来。
   本量具守四段：
   [1] 默认（lean 关）：整组七行在、痕迹行一个字节都不渲染（反向对照基线）；
   [2] lean 开：整组收起、痕迹行在（计数 8 项、文案含「精简入口开着」）、html 属性同步；
   [3] 真点痕迹行：状态翻转＋落盘 byCid.perm.lean===false＋整组回来＋痕迹行撤（反向对照＝前后状态确有翻转）；
   [4] 诊断：信息诊断的设置摘要报「精简入口=开/关」与「功能收着=N 枚」。
   用法：node tools/_smoke_lean_hint.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8972/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-lean-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok   ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function cleanup() { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {} }
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
let PORT = 0;

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8972, path: '/index.html' }, (r) => {
        let s = ''; r.on('data', d => s += d); r.on('end', () => res(s));
      }).on('error', () => res(''));
    });
    reuse = probe.indexOf('序字卡') >= 0 && probe.indexOf('app.js') >= 0;
  } catch (e) { reuse = false; }
  if (!reuse) {
    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(rootDir, p);
      if (!fp.startsWith(rootDir) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise(r => server.listen(8972, '127.0.0.1', r));
  }
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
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
      if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
      if (r.result && r.result.exceptionDetails) {
        const d = r.result.exceptionDetails;
        throw new Error('eval: ' + (d.exception && d.exception.description || d.text));
      }
      return r.result && r.result.result ? r.result.result.value : undefined;
    };
    /* 真点：pointer-events 拦得住 .click()，量具必须走真手指路径 */
    const realClick = async (sel) => {
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('真实点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    };
    const tok = 'ln' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    await ev(`localStorage.clear(); 1`);
    const tok2 = tok + 'b';
    await ev(`location.search='?_ms=${tok2}'; location.hash='#/home'; location.reload(); 1`);
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok2)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    /* 首访公告（.confirm/.hello）与开屏层（#boot）会盖在抽屉上吃真点——先摘掉 */
    await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);
      var c=document.querySelector('.confirm');if(c){var btn=c.querySelector('.pbtn, button');if(btn)btn.click();else c.remove();}
      var ok=document.querySelector('.hello-ok');if(ok)try{ok.click()}catch(e){}
      var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
    await sleep(220);
    const openDrawer = async () => { await ev(`XZ.closeDrawer(); XZ.openDrawer(); 1`); await sleep(300); };

    console.log('\n[1] 默认（精简入口关）：整组在，痕迹行不渲染');
    await openDrawer();
    pass(await ev(`[].map.call(document.querySelectorAll('.dw-grp')[0].querySelectorAll('.drawer-item'),e=>e.dataset.k).join(',')`) === 'divine,radio,letter,cards,period,records',
      '其他功能六行照旧（2026-12-16 加电台；搜索聊天记录搬到顶部）');
    pass(await ev(`!document.querySelector('.dw-lean')`), '反向对照：lean 关时痕迹行一个字节都不渲染');
    pass(await ev(`document.documentElement.getAttribute('data-perm-lean')`) === '0', 'html 属性 data-perm-lean=0');

    console.log('\n[2] 精简入口开：整组收起，痕迹行在');
    await ev(`XZ.permSet('lean', true); 1`); await sleep(200);
    await openDrawer();
    pass(await ev(`XZ.permOn('lean')`) === true, 'permSet 真值口把 lean 打开');
    pass(await ev(`document.documentElement.getAttribute('data-perm-lean')`) === '1', 'html 属性同步 data-perm-lean=1');
    pass(await ev(`[].filter.call(document.querySelectorAll('.dw-gt'),function(x){return x.textContent==='其他功能';}).length`) === 0,
      '「其他功能」组头不再出现（整组收起）');
    pass(await ev(`!!document.querySelector('.dw-watchrow .drawer-item[data-k="watch"]') && !document.querySelector('.dw-watchrow .drawer-item[data-k="feats"]')`),
      '监视仍常驻（收起也不消失）；功能开关已搬进设置');
    pass(await ev(`(function(){var b=document.querySelector('.dw-lean');if(!b)return '';return b.textContent.indexOf('其他功能收着')>=0 && b.textContent.indexOf('精简入口开着')>=0 ? 'y' : b.textContent;})()`) === 'y',
      '痕迹行文案：其他功能收着 · 精简入口开着 · 点一下全部展开');
    pass(await ev(`(function(){var b=document.querySelector('.dw-lean');if(!b)return '';var i=b.querySelector('.dw-rowinfo');      return i?i.textContent:'';})()`) === '6 项',
      '痕迹行尾报「6 项」（收起的入口数）');

    console.log('\n[3] 真点痕迹行：整组当场回来＋落盘');
    await ev(`(function(){var e=document.querySelector('.dw-lean');if(e)e.scrollIntoView({block:'center'});return 1;})()`);
    await sleep(120);
    const before = await ev(`XZ.permOn('lean')`);
    await realClick('.dw-lean');
    for (let i = 0; i < 40; i++) {
      if (await ev(`XZ.permOn('lean') === false && !!document.querySelector('.drawer')`).catch(() => false)) break;
      await sleep(120);
    }
    await sleep(250);
    const after = await ev(`XZ.permOn('lean')`);
    pass(before === true && after === false, '反向对照：状态确有翻转（true → false）');
    pass(await ev(`(function(){var s=XZ.data.settings.byCid||{};var p=s[XZ.contactId()]||{};return !!(p.perm && p.perm.lean === false);})()`),
      '落盘：byCid[cid].perm.lean === false（重开 App 也在）');
    pass(await ev(`[].filter.call(document.querySelectorAll('.dw-gt'),function(x){return x.textContent==='其他功能';}).length`) === 1,
      '重开后的抽屉里「其他功能」组回来了');
    pass(await ev(`[].map.call(document.querySelectorAll('.dw-grp')[0].querySelectorAll('.drawer-item'),e=>e.dataset.k).join(',')`) === 'divine,radio,letter,cards,period,records',
      '组内六行齐全（电台、字卡库也在）');
    pass(await ev(`!document.querySelector('.dw-lean')`), '痕迹行随之撤场');

    console.log('\n[4] 信息诊断报状态');
    await ev(`XZ.permSet('lean', true); 1`); await sleep(150);
    const dOn = await ev(`XZ.Diag.info()`);
    pass(String(dOn).indexOf('精简入口=开') >= 0, '诊断设置摘要报「精简入口=开」');
    pass(String(dOn).indexOf('功能收着=') >= 0, '诊断报「功能收着=N 枚」');
    await ev(`XZ.permSet('lean', false); 1`); await sleep(150);
    const dOff = await ev(`XZ.Diag.info()`);
    pass(String(dOff).indexOf('精简入口=关') >= 0, '关掉后诊断报「精简入口=关」');

    pass(errs.length === 0, '全程零异常 ' + (errs.length ? errs[0] : ''));

    console.log('\n合计: ' + okN + ' pass / ' + failN + ' fail');
    ws.close(); chrome.kill('SIGKILL'); if (server) server.close(); cleanup();
    process.exit(failN ? 1 : 0);
  } catch (e) {
    console.error('量具异常: ' + (e && e.message || e));
    try { ws.close(); } catch (_) {}
    chrome.kill('SIGKILL'); if (server) server.close(); cleanup();
    process.exit(2);
  }
})();
