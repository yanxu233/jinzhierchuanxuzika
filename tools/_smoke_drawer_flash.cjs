/* 打开侧边栏不闪屏（tools/_smoke_drawer_flash.cjs，2026-12-05）
   OPPO A3 活力版 APK 点顶部侧栏那一下整屏闪：抽屉打开期间顶栏毛玻璃与
   遮罩淡入＋抽屉位移叠在一起重绘。量具守三件事：
   ① html.xz-drawer-open 只跟真实挂着的 .drawer-ov 同步，关场动画结束才撤；
   ② 打开期间顶栏不再做 backdrop-filter、遮罩不做 opacity 动画；
   ③ 反向对照：撤掉状态位后毛玻璃必须回来（否则量具空转）。
   用法：node tools/_smoke_drawer_flash.cjs */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const ROOT = path.join(__dirname, '..');
const HTTP_PORT = 8794;
let PORT = 0; // CDP 端口由 DevToolsActivePort 分配，别跟 HTTP 服务撞在一起
const BASE = 'http://127.0.0.1:' + HTTP_PORT + '/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-drawer-flash-' + Date.now());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok   ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', (d) => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  let server = null;
  try {
    console.log('\n[0] 源码判据');
    const app = read('js/app.js');
    const css = read('css/muse-views.css');
    pass(/function\s+syncDrawerFlashGuard\s*\(/.test(app), 'app.js 有状态位同步函数');
    pass(/app\.appendChild\(ovl\);[\s\S]{0,120}syncDrawerFlashGuard\(\)/.test(app), '开抽屉挂节点后立刻置位');
    pass(/XZ\.closeDrawer = function[\s\S]{0,260}syncDrawerFlashGuard\(\)/.test(app), '程序口关抽屉同步撤位');
    pass(/function drawerOut\(\)[\s\S]{0,320}setTimeout\(syncDrawerFlashGuard, 240\)/.test(app), '手点关场等动画落定再撤位（带防早撤定时器）');
    pass(/html\.xz-drawer-open\{[\s\S]{0,180}--chrome-blur:none/.test(css), '抽屉期间顶栏玻璃浓度关掉');
    pass(/html\.xz-drawer-open \.drawer-ov\{animation:none\}/.test(css), '抽屉期间遮罩不做淡入动画');
    pass(/html\.xz-drawer-open \.tb\{[\s\S]{0,160}backdrop-filter:none/.test(css), '普通页顶栏 .tb 同口径关模糊');
    pass(/\.drawer\{[\s\S]{0,120}backface-visibility:hidden/.test(css), '抽屉纸面补 backface 防合成层翻面');
    pass(!/navigator\.userAgent/.test(css.slice(css.indexOf('v375'))), '修复是平台无关口径，不按 UA 分支');

    server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p === '/') p = '/index.html';
      const fp = path.join(ROOT, p);
      if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      const ext = path.extname(fp);
      const ct = ext === '.html' ? 'text/html' : ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct + '; charset=utf-8' });
      fs.createReadStream(fp).pipe(res);
    });
    await new Promise((r) => server.listen(HTTP_PORT, '127.0.0.1', r));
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
      const page = (list || []).find((t) => t.type === 'page' && /^about:blank/.test(t.url)) || (list || [])[0];
      const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
      await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
      let id = 0; const waits = new Map(); const errs = [];
      ws.on('message', (raw) => {
        const m = JSON.parse(raw);
        if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); return; }
        if (m.method === 'Runtime.exceptionThrown') errs.push(String((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text));
      });
      const send = (method, params) => new Promise((res) => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })); });
      await send('Runtime.enable'); await send('Page.enable');
      await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true });
      const ev = async (expr) => {
        const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
        if (r.error) throw new Error('CDP: ' + JSON.stringify(r.error));
        if (r.result && r.result.exceptionDetails) {
          const d = r.result.exceptionDetails;
          throw new Error('eval: ' + ((d.exception && d.exception.description) || d.text));
        }
        return r.result && r.result.result ? r.result.result.value : undefined;
      };
      const realClick = async (sel) => {
        const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
        if (!p) throw new Error('真点目标不在：' + sel);
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      };

      const tok = 'df' + Date.now() + Math.random().toString(36).slice(2);
      await send('Page.navigate', { url: BASE + '?_ms=' + tok + '#/home' });
      for (let i = 0; i < 80; i++) {
        const ready = await ev(`typeof XZ === 'object' && !!document.querySelector('.cx-fab[data-act="menu"]')`).catch(() => false);
        if (ready) break;
        await sleep(150);
      }
      await sleep(400);
      await ev(`(function(){var b=document.getElementById('boot');if(b&&b.parentNode)b.parentNode.removeChild(b);var c=document.querySelector('.confirm');if(c){var x=c.querySelector('.pbtn,button');if(x)x.click();else c.remove();}var h=document.querySelector('.hello');if(h&&h.parentNode)h.parentNode.removeChild(h);return 1;})()`);
      await sleep(200);

      console.log('\n[1] 真点顶部侧栏钮');
      pass(await ev(`!document.documentElement.classList.contains('xz-drawer-open')`), '开之前状态位不在');
      await realClick('.cx-fab[data-act="menu"]');
      await sleep(220);
      const open = await ev(`(function(){
        var fab=document.querySelector('.cx-fab[data-act=menu]'),
            name=document.querySelector('.cx-namecard'),
            ov=document.querySelector('.drawer-ov'),
            dw=document.querySelector('.drawer');
        var f=fab?getComputedStyle(fab):null, n=name?getComputedStyle(name):null,
            o=ov?getComputedStyle(ov):null, d=dw?getComputedStyle(dw):null;
        return {flag:document.documentElement.classList.contains('xz-drawer-open'),
          drawer:!!dw, fabBlur:f?f.backdropFilter:'', fabBg:f?f.backgroundColor:'',
          nameBlur:n?n.backdropFilter:'',
          ovAnim:o?o.animationName:'', backface:d?d.backfaceVisibility:''};
      })()`);
      pass(open.flag && open.drawer, '真点开出抽屉，状态位同步置上');
      pass(open.fabBlur === 'none', '顶栏圆钮不再做 backdrop-filter（' + open.fabBlur + '）');
      pass(/rgba\(255, 255, 255, 0\.94\)|rgb\(255, 255, 255\)|color\(srgb 1 1 1|oklab\(0\.99/.test(open.fabBg), '圆钮走近乎实色兜底（' + open.fabBg + '）');
      pass(open.nameBlur === 'none', '昵称胶囊也不做 backdrop-filter（' + open.nameBlur + '）');
      pass(open.ovAnim === 'none', '全屏遮罩不做淡入（' + open.ovAnim + '）');
      pass(open.backface === 'hidden', '抽屉纸面 backface 已锁（' + open.backface + '）');

      console.log('\n[2] 反向对照：撤状态位，抽屉态的模糊闸必须放开');
      /* v491／v539 后 .cx-fab 已按全站口径改成实底高光、不再挂 backdrop-filter，
         所以这里量 v375 真正守的那枚令牌 --chrome-blur：抽屉态收成 none，撤位恢复模糊。 */
      const before = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--chrome-blur').trim()`);
      await ev(`document.documentElement.classList.remove('xz-drawer-open'); 1`);
      const after = await ev(`getComputedStyle(document.documentElement).getPropertyValue('--chrome-blur').trim()`);
      pass(before === 'none' && /blur\(/.test(after), '撤状态位后 --chrome-blur 恢复（' + before + ' → ' + after + '）');

      console.log('\n[3] 关场路径');
      await ev(`XZ.closeDrawer(); 1`);
      await sleep(80);
      pass(await ev(`!document.querySelector('.drawer-ov') && !document.documentElement.classList.contains('xz-drawer-open')`),
        '程序口当场摘层并撤状态位');
      await realClick('.cx-fab[data-act="menu"]');
      await sleep(200);
      await ev(`(function(){var b=document.querySelector('.dw-tool[data-k="mute"]');if(b)b.click();return 1;})()`);
      await sleep(80);
      pass(await ev(`!!document.querySelector('.drawer-ov') && document.documentElement.classList.contains('xz-drawer-open')`),
        '抽屉内拨开关不收抽屉，状态位保持（不误撤模糊保护）');
      /* 2027-01-02：静音钮点开静音范围面板（浮在抽屉上）；收掉面板再接着量关抽屉的动画。 */
      await ev(`try { XZ.closeSheet(); } catch (e) {}; 1`); await sleep(80);
      await ev(`XZ.openDrawer(); 1`); await sleep(80);
      await ev(`document.querySelector('.drawer-ov').click(); 1`);
      await sleep(120);
      pass(await ev(`!!document.querySelector('.drawer-ov') && document.documentElement.classList.contains('xz-drawer-open')`),
        '手点关场的 200ms 动画期间状态位仍在（不提前恢复模糊）');
      await sleep(240);
      pass(await ev(`!document.querySelector('.drawer-ov') && !document.documentElement.classList.contains('xz-drawer-open')`),
        '关场落定后状态位撤掉');

      console.log('\n[4] 运行期');
      pass(errs.length === 0, '无 JS 异常' + (errs.length ? '：' + errs.slice(0, 2).join(' | ') : ''));
      ws.close();
    } catch (e) {
      failN++; console.error('量具自身出错：' + (e && e.stack || e));
    } finally {
      try { server.close(); } catch (e) {}
      await sleep(300);
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (e) {}
    }
  } catch (e) {
    failN++; console.error('量具自身出错：' + (e && e.stack || e));
  }
  console.log('\n合计 ' + okN + ' ok / ' + failN + ' fail');
  process.exit(failN ? 1 : 0);
})();
