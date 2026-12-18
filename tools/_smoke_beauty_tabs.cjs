/* 聊天美化 tag 分类量具：五块切换（2026-11-20 加「自己调」） / 一次只露一块 / 预览常驻 / 状态持久化
   node tools/_smoke_beauty_tabs.cjs  */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..'), OUT = __dirname;
const PORT = 8791;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-beauty-tabs-' + Date.now());
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d) });
});
let DBG = 0;
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: DBG, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }) }).on('error', rej) });
let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  PASS ' + name) } else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')) } }
(async () => {
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')) } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE, '--window-size=500,1100', URL], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0 } catch (e) {} if (!dp) await sleep(150) }
  DBG = dp; let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) } catch (e) {} if (!page) await sleep(250) }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej) });
  let id = 0; const waits = new Map(); ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })) });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.error) throw new Error(JSON.stringify(r.error)); if (r.result && r.result.exceptionDetails) throw new Error('EVAL ERR ' + JSON.stringify(r.result.exceptionDetails)); return r.result && r.result.result ? r.result.result.value : undefined };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.removeItem('xuzika-v1');location.reload();return 1})()`);
  await sleep(1400);
  for (let i = 0; i < 50; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(100) }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(300);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();return 1})()`);

  console.log('\n=== A. 面板结构 ===');
  await ev(`XZ.openBeautySettings()`); await sleep(350);
  const tabs = await ev(`Array.from(document.querySelectorAll('#lkTabs button')).map(b=>({t:b.dataset.t,n:b.textContent,on:b.classList.contains('on')}))`);
  /* 2026-12-03：页签从六枚变七枚——多了「屏幕」（屏幕适配／底栏按钮／开屏图片从设置搬来），
     顺序是 气泡／页／背景／屏幕／方案／自己调／这一位。 */
  /* 2026-12-16 字体独立成页，「字体」插在气泡后面 → 八枚。 */
  ok('八枚 tag 齐全（含独立「字体」页）', JSON.stringify(tabs.map(t => t.t)) === JSON.stringify(['bub', 'font', 'page', 'bg', 'dev', 'sch', 'user', 'one']), tabs);
  ok('tag 文案=气泡/字体/页/背景/屏幕/方案/自己调/这一位', JSON.stringify(tabs.map(t => t.n)) === JSON.stringify(['气泡', '字体', '页', '背景', '屏幕', '方案', '自己调', '这一位']), tabs);
  ok('默认落在气泡', tabs.filter(t => t.on).length === 1 && tabs[0].on === true, tabs);
  ok('预览块常驻', await ev(`!!document.querySelector('#lkPv .msg-bubble')`), null);
  ok('八块 pane 都在 DOM', (await ev(`document.querySelectorAll('.lk-pane').length`)) === 8, null);
  ok('范围开关两枚（改全部 / 只改这一位）', (await ev(`document.querySelectorAll('#lkScope button[data-scope]').length`)) === 2, null);
  /* v165：选中态靠填底认，不再在丸子外面套一圈方框 */
  ok('选中丸子不再套方框（无内环、边框透明）', await ev(`(function(){
    var b=document.querySelector('#lkScope button.on'); if(!b) return false;
    var s=getComputedStyle(b);
    return s.boxShadow==='none' && s.borderTopColor==='rgba(0, 0, 0, 0)';
  })()`), null);
  ok('分段控件选中也不套内环（只留浮起影）', await ev(`(function(){
    var b=document.querySelector('.seg button.on'); if(!b) return false;
    var s=getComputedStyle(b);
    return s.boxShadow.indexOf('inset')<0 && s.borderTopColor==='rgba(0, 0, 0, 0)';
  })()`), null);

  console.log('\n=== B. 一次只露一块 ===');
  const expect = {
    bub: ['我的气泡', 'TA 的气泡', '字号', '内距', '圆角', '气泡透明度', '位置', '形状'],
    /* 「输入栏不透明度」2026-12-03 起叫「底栏不透明度」（同一条滑杆，改的是名字）。 */
    page: ['顶栏不透明度', '底栏不透明度', '顶栏底栏材质', '发送键底色', '翻历史淡出顶栏'],
    bg: ['添加图片', '铺满方式', '水平位置', '垂直位置', '缩放'],
    sch: ['方案名', '导出当前', '导入方案'],
    one: ['这一位']
  };
  for (const t of ['bub', 'page', 'bg', 'sch', 'one']) {
    await ev(`(function(){var b=document.querySelector('#lkTabs button[data-t="${t}"]');b.click();return 1})()`); await sleep(120);
    const vis = await ev(`Array.from(document.querySelectorAll('.lk-pane')).filter(p=>!p.hidden).map(p=>p.dataset.p)`);
    ok('切到 ' + t + ' 只露一块', JSON.stringify(vis) === JSON.stringify([t]), vis);
    /* 2026-11-28：气泡那两块改成 .lk-bub-hd（不再是一行 .k 标题），一起收进来 */
    const ktexts = await ev(`Array.from(document.querySelectorAll('.lk-pane[data-p="${t}"] .k, .lk-pane[data-p="${t}"] .lk-bub-hd')).map(k=>((k.childNodes[0]||{}).textContent||'').trim())`);
    const missing = (expect[t] || []).filter(x => ktexts.indexOf(x) < 0);
    ok(t + ' 块内容含 ' + expect[t].join('/'), missing.length === 0, { ktexts, missing });
    const onTabs = await ev(`Array.from(document.querySelectorAll('#lkTabs button.on')).map(b=>b.dataset.t)`);
    ok(t + ' 对应 tag 点亮', JSON.stringify(onTabs) === JSON.stringify([t]), onTabs);
  }

  console.log('\n=== C. 控件仍然可用（切到各块点一下） ===');
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="page"]').click();return 1})()`); await sleep(120);
  /* 2026-11-28：主题成了「外观」页签条上的同级一枚，页块里那条「主题与主色 · 去调整」撤了
     （同一页里再摆一条指路＝两条入口）。这里改成反向对照：它不该再出现；
     主题页本身仍要能独立开、外观切换要生效。 */
  ok('反向对照：页块里不再有「主题与主色 · 去调整」那一条',
    await ev(`!document.querySelector('.lk-pane[data-p="page"] [data-a="sitetheme"]')`) === true);
  const themeBefore = await ev(`XZ.data.settings.theme`);
  await ev(`XZ.closeSheet(); XZ.openSiteTheme(); 1`); await sleep(350);
  const siteOpen = await ev(`!!document.querySelector('#stTheme') && document.querySelectorAll('.ac-b').length > 0`);
  await ev(`(function(){var bs=document.querySelectorAll('#stTheme button');var b=Array.from(bs).find(x=>x.dataset.v!==(XZ.data.settings.theme||'glass'));b.click();return 1})()`); await sleep(120);
  const themeAfter = await ev(`XZ.data.settings.theme`);
  ok('主题与主色页仍能独立打开、外观切换生效', siteOpen === true && themeBefore !== themeAfter, { siteOpen, themeBefore, themeAfter });
  await ev(`XZ.closeSheet(); XZ.openBeautySettings()`); await sleep(350);
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="bub"]').click();return 1})()`); await sleep(120);
  const lookBefore = await ev(`JSON.stringify(XZ.data.settings.look)`);
  await ev(`(function(){var box=document.querySelector('.lk-pane[data-p="bub"] .lk-sw[data-lk="qstyle"]');box.querySelectorAll('button')[2].click();return 1})()`); await sleep(120);
  const lookAfter = await ev(`JSON.stringify(XZ.data.settings.look)`);
  ok('引用样式色板仍生效', lookBefore !== lookAfter, null);

  console.log('\n=== D. 状态持久化 ===');
  await ev(`(function(){document.querySelector('#lkTabs button[data-t="bg"]').click();return 1})()`); await sleep(120);
  ok('lookTab 落盘', (await ev(`XZ.data.settings.lookTab`)) === 'bg', await ev(`XZ.data.settings.lookTab`));
  await ev(`XZ.closeSheet()`); await sleep(150);
  await ev(`XZ.openBeautySettings()`); await sleep(300);
  const reopen = await ev(`(function(){var on=document.querySelector('#lkTabs button.on');var vis=Array.from(document.querySelectorAll('.lk-pane')).filter(p=>!p.hidden).map(p=>p.dataset.p);return {on:on&&on.dataset.t,vis:vis}})()`);
  ok('重开停在背景块', reopen.on === 'bg' && JSON.stringify(reopen.vis) === JSON.stringify(['bg']), reopen);

  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  /* 补一张「用户第一眼」：浅色主题 + 默认气泡块 */
  await ev(`(function(){XZ.data.settings.theme='glass';XZ.applyTheme();document.querySelector('#lkTabs button[data-t="bub"]').click();return 1})()`); await sleep(200);
  try { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, 'beauty-tabs-default.png'), Buffer.from(r.result.data, 'base64')); console.log('截图 → tools/beauty-tabs-default.png（默认态）') } catch (e) {}
  ws.close(); chrome.kill(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); try { srv.close() } catch (_) {} process.exit(1) });
