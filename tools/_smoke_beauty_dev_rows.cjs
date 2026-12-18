/* 美化设置「屏幕」tag 量具（tools/_smoke_beauty_dev_rows.cjs，2026-12-03）
   2026-12-03：屏幕适配 / 底栏按钮 / 开屏图片三件从「设置 → 这台设备」搬进
   美化设置顶部「屏幕」tag（data-tk="dev"），DV_SETS 里那三行撤掉。
   2026-12-04 用户「不需要有跳转」：屏幕适配滑杆（df 前缀 id）与开屏相册（db 前缀 id）
   内嵌进 dev 格，「调一下」「去传」跳转钮撤场；落账口与 sheet 版同批
   （cxTopShiftSet / cxPanelSet / bootPics 共享口），不另存账；底栏按钮保留一行
   （整页拖拽编辑器）。openScreenFit / openBootPic sheet 老口照旧（设置页老快照
   按 data-k 叫、boot.js 空窗引导都走它们）。守四件事：
   ① 源码：dev 格内嵌滑杆＋相册、跳转行已撤、barbtn 行保留、共享账口在；
      DV_SETS 那三行撤了；wireSettingsDir 分叉留着（老快照照旧开得出）。
   ② 运行期：「屏幕」tag 只摊 dev 格；滑杆与相册直接在格里；跳转钮反向不在。
   ③ 真值：拖 dfTop 真落账（cxTopShift 跟着变）、隐藏开关真落账；sheet 老口
      仍开得出；底栏按钮真点落进 #/barbtn 整页。
   ④ 反向对照：设置页「这台设备」组里那三行都不在。零异常。
   用法：node tools/_smoke_beauty_dev_rows.cjs（自起 8766；已有服务就复用） */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const WebSocket = require('ws');

const BASE = 'http://127.0.0.1:8766/index.html';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PROFILE = path.join(os.tmpdir(), 'xz-beauty-dev-' + Date.now());
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let okN = 0, failN = 0;
function pass(cond, name) { if (cond) { okN++; console.log('  ok   ' + name); } else { failN++; console.log('  FAIL ' + name); } }
function cleanup() { try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch (_) {} }
let PORT = 0;
function getJSON(p) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: PORT, path: p }, (r) => {
      let s = ''; r.on('data', d => s += d);
      r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

(async () => {
  const rootDir = path.join(__dirname, '..');
  let server = null, reuse = false;
  try {
    const probe = await new Promise((res) => {
      http.get({ host: '127.0.0.1', port: 8766, path: '/index.html' }, (r) => {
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
    await new Promise(r => server.listen(8766, '127.0.0.1', r));
  }
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')); } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE, '--window-size=430,900', '--no-proxy-server', 'about:blank'], { stdio: 'ignore' });
  const errs = [];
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
    let id = 0; const waits = new Map();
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
    const realClick = async (sel) => {
      /* 先滚到视野中间：这三行在「页」pane 末尾，面板一开就可能在折叠区外，
         不滚的话坐标落在视口外，真点打空。 */
      await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e&&e.scrollIntoView){e.scrollIntoView({block:'center'});}return 1;})()`);
      await sleep(120);
      const p = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      if (!p) throw new Error('真实点不到：' + sel);
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 });
    };
    const tok = 'bd' + Date.now() + Math.random().toString(36).slice(2);
    await send('Page.navigate', { url: BASE + '?_t=' + tok + '#/home' });
    for (let i = 0; i < 80; i++) {
      const ready = await ev(`location.search.indexOf(${JSON.stringify(tok)}) >= 0 && typeof XZ === 'object' && !!document.querySelector('.view.cx')`).catch(() => false);
      if (ready) { await sleep(350); break; }
      await sleep(150);
    }
    /* 开屏壳（#boot 里的 .boot-glass 画布）最短 3.2 秒，且它截得住真点——
       不等它退场，CDP 真点会被那块画布吃掉（hitTest 命中 CANVAS）。
       注意 `.boot--out` 只是 opacity:0/pointer-events:none，节点不删。 */
    for (let i = 0; i < 80; i++) {
      const out = await ev(`(function(){var b=document.getElementById('boot');return !b||b.classList.contains('boot--out')})()`).catch(() => false);
      if (out) break;
      await sleep(150);
    }
    await sleep(900);
    /* 3 秒公告卡（.hello）在开屏之后才挂上来，也会截真点——等它出现再摘掉。 */
    for (let i = 0; i < 40; i++) {
      if (await ev(`!!document.querySelector('.hello')`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`(function(){var h=document.querySelector('.hello');if(h)h.remove();var c=document.querySelector('.confirm');if(c){var b=c.querySelector('.pbtn, button');if(b)b.click();else c.remove();}return 1;})()`);
    await sleep(250);

    /* ---- ① 源码 ---- */
    /* 2026-12-04 用户「不需要有跳转」：屏幕适配滑杆与开屏相册内嵌进 dev 格
       （df 前缀与 db 前缀控件），跳转行 data-dev="screen" 与 "bootpic" 撤场；
       底栏按钮保留一行（整页编辑器）。openScreenFit 与 openBootPic sheet 老口照旧。 */
    console.log('\n[1] 源码');
    const js = fs.readFileSync(path.join(rootDir, 'js/app.js'), 'utf8');
    /* 2026-12-04（用户「美化设置里就是很乱」）：顶栏上下位置／隐藏顶栏两行挪进
       「页面」格的「顶栏与底栏」节——同一个顶栏不再劈两页；dev 格节题改「面板与状态栏」。 */
    pass(/面板与状态栏<small class="lk-sec-note">/.test(js), 'dev 格有「面板与状态栏」分节题');
    pass(/顶栏与底栏<small class="lk-sec-note">/.test(js) && /id="dfTop"/.test(js), '顶栏位置滑杆归进「页面」格的顶栏节');
    pass(/开屏<small class="lk-sec-note">/.test(js) && /data-boot-mode/.test(js), 'dev 格有「开屏」三档分节题');
    pass(js.indexOf('data-dev="screen"') < 0 && js.indexOf('data-dev="bootpic"') < 0,
      '跳转行 data-dev="screen"/"bootpic" 已撤（内嵌化）');
    pass(/id="dfTop"/.test(js) && /id="dfPan"/.test(js) && /id="dfHide"/.test(js),
      '屏幕适配滑杆内嵌（dfTop/dfPan/dfHide）');
    pass(/id="dbGal"/.test(js) && /id="dbFile"/.test(js) && /id="dbClear"/.test(js),
      '开屏相册内嵌（dbGal/dbFile/dbClear）');
    pass(/data-dpp="/.test(js) && /id="dbLook"/.test(js) && /function dfPanSync/.test(js),
      '快选三档（data-dpp）与「看一眼开屏」（dbLook）在，同步走 dfPanSync 一条口');
    pass(js.indexOf('data-dev="barbtn"') >= 0, '底栏按钮那一行保留（data-dev="barbtn"）');
    pass(/bd\.querySelectorAll\('\[data-dev\]'\)/.test(js), '接线走 querySelectorAll([data-dev])');
    pass(/(?<!else )if \(k === 'screen'\) XZ\.openScreenFit\(\)/.test(js) === false &&
      /(?<!else )if \(k === 'bootpic'\) XZ\.openBootPic\(\)/.test(js) === false,
      'dev 接线里 screen/bootpic 分支已撤（设置页 else-if 老分叉不算）');
    pass(/\(k === 'barbtn'\) \{ XZ\.closeSheet\(\); XZ\.go\('barbtn'\); \}/.test(js),
      'barbtn 分支保留（closeSheet + go 路由）');
    pass(/XZ\.bootPicsOf = function/.test(js) && /XZ\.bootPicsSave = function/.test(js) &&
      /XZ\.bootPicDrop = function/.test(js) && /XZ\.bootPicsAdd = function/.test(js),
      '开屏相册账口提升成共享口（读账/落账/删字节/传图各一份）');
    pass(/XZ\.cxTopShiftSet\(this\.value\)/.test(js) && /XZ\.cxPanelSet\(this\.value\)/.test(js),
      '内嵌滑杆走同一批落账口（cxTopShiftSet/cxPanelSet），不另存账');
    /* wireSettingsDir 老分叉与 DV_SETS 撤行照旧守着。 */
    const dvBlock = js.slice(js.indexOf('var DV_SETS'), js.indexOf('function settingsSets'));
    pass(dvBlock.indexOf("k: 'screen'") < 0 && dvBlock.indexOf("k: 'bootpic'") < 0 && dvBlock.indexOf("k: 'barbtn'") < 0,
      'DV_SETS 里那三行的定义已撤');
    pass(js.indexOf("else if (k === 'screen') XZ.openScreenFit();") >= 0 &&
      js.indexOf("else if (k === 'bootpic') XZ.openBootPic();") >= 0,
      'wireSettingsDir 分叉留着（老快照按 data-k 叫照旧开得出）');
    /* 2026-12-03 用户圈图：天气功能侧边栏里已经有，设置页那一行撤掉。 */
    pass(dvBlock.indexOf("k: 'weather'") < 0, 'DV_SETS 里天气行也已撤掉');
    pass(js.indexOf("else if (k === 'weather') XZ.openWeather();") >= 0,
      'weather 的 data-k 分叉留着（老快照按 data-k 叫照旧开得出）');

    /* ---- ② 美化设置「屏幕」tag 有那三行 ---- */
    console.log('\n[2] 美化设置「屏幕」tag');
    /* 2026-12-03 二改：三件是顶部自己的 tag（data-tk="dev"），不再埋在「页」里；
       「跳到…」跳组整段撤场（用户：删掉跳转功能，顶部用 tag 分类）。 */
    pass(js.indexOf('id="apQuick"') < 0 && js.indexOf('class="ap-quick-more"') < 0 && js.indexOf('data-jump="') < 0,
      'ViewAppearance 里「跳到…」跳组已整段撤掉（注释里提到名字不算）');
    pass(/k: 'dev', n: '屏幕'/.test(js), '两处页签表都加了「屏幕」（k=dev）');
    await ev(`XZ.openBeautySettings('dev'); 1`);
    for (let i = 0; i < 60; i++) {
      if (await ev(`!!document.querySelector('#dfTop')`).catch(() => false)) break;
      await sleep(120);
    }
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="dev"]:not([hidden])')`), '只摊「屏幕」那一格');
    pass(await ev(`!document.querySelector('.lk-pane[data-p="page"]:not([hidden])')`), '「页」那格收着（反向对照）');
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="page"] #dfTop') && !!document.querySelector('.lk-pane[data-p="page"] #dfHide') && !!document.querySelector('.lk-pane[data-p="dev"] #dfPan')`),
      '顶栏位置／隐藏在「页面」格顶栏节；面板高度留在 dev 格（dfTop/dfHide/dfPan）');
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="dev"] #dbGal') && !!document.querySelector('.lk-pane[data-p="dev"] #dbFile')`),
      '开屏相册内嵌在格里（dbGal/dbFile）');
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="dev"] [data-dev="barbtn"]')`), '底栏按钮那一行在（跳编辑器）');
    pass(await ev(`!document.querySelector('[data-dev="screen"]') && !document.querySelector('[data-dev="bootpic"]')`),
      '「调一下」「去传」跳转钮不在了（反向）');
    const secTxt = await ev(`(function(){var p=document.querySelector('.lk-pane[data-p="dev"]');var s=p?p.querySelector('.lk-sec small'):null;return s?String(s.textContent||''):'';})()`);
    pass(/本机/.test(String(secTxt)), '分节题带用途小字（' + secTxt + '）');
    const labelTxt = await ev(`(function(){var i=document.querySelector('.lk-pane[data-p="page"] #dfTop');var r=i&&i.closest?i.closest('.row'):null;var k=r?r.querySelector('.k'):null;return k?String(k.textContent||''):'';})()`);
    pass(/顶栏上下位置/.test(String(labelTxt)), '滑杆行标签写着「顶栏上下位置」（' + labelTxt + '）');
    /* 顶部 tag：路由页 #/appearance 的页签条里真有「屏幕」，点它真落到 dev 格 */
    await ev(`XZ.closeSheet(); XZ.go('appearance'); 1`); await sleep(900);
    const tabNames = await ev(`[].map.call(document.querySelectorAll('#apTabs [data-tk]'),function(e){return e.textContent}).join('/')`);
    pass(String(tabNames).indexOf('屏幕') >= 0, '顶部页签条里有「屏幕」（' + tabNames + '）');
    await ev(`document.querySelector('#apTabs [data-tk="dev"]').click(); 1`); await sleep(700);
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="dev"]:not([hidden]) #dfPan') && !!document.querySelector('.lk-pane[data-p="dev"]:not([hidden]) #dbGal')`),
      '真点「屏幕」tag 落到面板高度＋相册那格');
    pass(await ev(`!document.querySelector('#apQuick') && !document.querySelector('.ap-quick-more') && !document.querySelector('[data-jump]')`), '页面上没有「跳到…」钮（反向对照）');

    /* ---- ③ 真点／真值 ---- */
    console.log('\n[3] 真点／真值');
    /* 内嵌化（2026-12-04）：屏幕适配滑杆与开屏相册直接摊在 dev 格里，没有 sheet 可点；
       这里改验真值——拖 dfTop 真落账、隐藏开关真落账；sheet 老口（设置页老快照 /
       boot.js 引导）另起一段确认仍开得出。
       先回聊天页再开弹层：[2] 段走过的路由页 pane-host 里也有一份 dev 格，
       不回去的话 querySelector 会点到路由页那份。 */
    await ev(`XZ.closeSheet(); XZ.go('home'); 1`); await sleep(800);
    await ev(`XZ.openBeautySettings('page'); 1`); await sleep(500);
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="page"]:not([hidden]) #dfTop')`),
      '「页面」格里顶栏位置滑杆直接在（归一处）');
    const topBefore = await ev(`XZ.cxTopShift ? XZ.cxTopShift() : null`);
    pass(topBefore !== null, 'cxTopShift 读数口在（' + topBefore + '）');
    await ev(`(function(){var e=document.querySelector('.lk-pane[data-p="page"] #dfTop');e.value=String(${(typeof topBefore === 'number' ? topBefore : 0) + 20});e.dispatchEvent(new Event('input'));return 1;})()`);
    await sleep(200);
    const topAfter = await ev(`XZ.cxTopShift ? XZ.cxTopShift() : null`);
    pass(typeof topBefore === 'number' && topAfter === topBefore + 20,
      '拖「顶栏上下位置」真落账（' + topBefore + ' → ' + topAfter + '）');
    await ev(`(function(){var e=document.querySelector('.lk-pane[data-p="page"] #dfTop');e.value=String(${(typeof topBefore === 'number' ? topBefore : 0)});e.dispatchEvent(new Event('input'));return 1;})()`);
    await sleep(150);
    pass(await ev(`XZ.cxTopShift()`) === topBefore, '拖回去也真落账（不残留）');
    /* 隐藏顶栏开关真落账（开了再关回来）。 */
    await ev(`(function(){var e=document.querySelector('.lk-pane[data-p="page"] #dfHide');e.checked=true;e.dispatchEvent(new Event('change'));return 1;})()`); await sleep(150);
    pass(await ev(`XZ.cxHeroHide ? !!XZ.cxHeroHide() : null`) === true, '「隐藏顶栏」开了真落账');
    await ev(`(function(){var e=document.querySelector('.lk-pane[data-p="page"] #dfHide');e.checked=false;e.dispatchEvent(new Event('change'));return 1;})()`); await sleep(150);
    pass(await ev(`XZ.cxHeroHide ? !!XZ.cxHeroHide() : null`) === false, '「隐藏顶栏」关了真落账');
    await ev(`XZ.closeSheet(); 1`); await sleep(300);

    /* sheet 老口照旧（设置页老快照按 data-k 叫、boot.js 空窗引导都走它们）。 */
    await ev(`XZ.openScreenFit(); 1`); await sleep(500);
    pass((await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`)) === '屏幕适配', '老口 openScreenFit 仍开出 sheet（标题对）');
    pass(await ev(`!!document.querySelector('#sfTop') && !!document.querySelector('#sfPan') && !!document.querySelector('#sfHide')`), '老口两根滑杆＋隐藏开关都在');
    await ev(`XZ.closeSheet(); 1`); await sleep(300);

    await ev(`XZ.openBootPic(); 1`); await sleep(500);
    pass((await ev(`(document.querySelector('.sheet .sheet-hd b')||{}).textContent`)) === '开屏图片', '老口 openBootPic 仍开出 sheet（标题对）');
    pass(await ev(`!!document.querySelector('#bpPick') && !!document.querySelector('#bpGal')`), '老口相册与「一次传几张」钮在位');
    await ev(`XZ.closeSheet(); 1`); await sleep(300);

    /* 底栏按钮：路由页 */
    await ev(`XZ.openBeautySettings('dev'); 1`); await sleep(500);
    await realClick('[data-dev="barbtn"]');
    await sleep(1000);
    pass(await ev(`XZ.view === 'barbtn'`), '底栏按钮落进 #/barbtn 整页');
    await ev(`(function(){var b=document.querySelector('.topbar .tb[data-go]');if(b)b.click();return 1;})()`); await sleep(900);
    pass(await ev(`XZ.view === 'chuanxun'`), '底栏按钮页返回落回聊天页（美化层随换页收掉）');

    /* ---- ④ 反向对照：设置页那三行不在 ---- */
    console.log('\n[4] 反向对照');
    await ev(`XZ.openDrawer(); 1`); await sleep(300);
    await ev(`(function(){var b=document.querySelector('.dw-foot .dw-tool[data-k="device"]');if(b)b.click();return 1;})()`); await sleep(700);
    pass(await ev(`XZ.view === 'settings'`), '设置页开出来了（#/settings）');
    pass(await ev(`!document.querySelector('#dvList .dv-row[data-k="screen"]') &&
      !document.querySelector('#dvList .dv-row[data-k="bootpic"]') &&
      !document.querySelector('#dvList .dv-row[data-k="barbtn"]')`), '设置页「这台设备」组里那三行都不在');
    pass(await ev(`!document.querySelector('#dvList .dv-row[data-k="weather"]')`), '天气行也不在设置页（反向对照）');
    /* 抽屉是打开时才建 DOM，进设置页那一下已销毁——重开一次再查侧边栏那枚钮。 */
    await ev(`XZ.openDrawer(); 1`); await sleep(350);
    pass(await ev(`!!document.querySelector('.dw-wxg-sim') && !!document.querySelector('.dw-foot .dw-tool[data-k="notify"]')`), '天气搬到顶部模拟小组件、底栏换成消息提醒（入口都没丢）');
    await ev(`XZ.closeDrawer(); 1`);

    /* ---- ⑤ 快选三档与「看一眼开屏」（2026-12-04 用户「加吧」）---- */
    console.log('\n[5] 快选与看一眼');
    await ev(`XZ.openBeautySettings('dev'); 1`); await sleep(500);
    pass(await ev(`document.querySelectorAll('.lk-pane[data-p="dev"] [data-dpp]').length`) === 3,
      '面板高度快选三档在（40/48/60）');
    pass(await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="dev"] [data-dpp="48"]');return b?b.classList.contains('on'):null})()`) === true,
      '默认 48% 那档点亮');
    await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="dev"] [data-dpp="60"]');if(b)b.click();return 1;})()`); await sleep(200);
    pass(await ev(`+XZ.cxPanelH()`) === 60, '点 60% 真落账');
    pass(await ev(`document.querySelector('.lk-pane[data-p="dev"] #dfPan').value`) === '60',
      '滑杆跟着到 60');
    pass(await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="dev"] [data-dpp="60"]');return b.classList.contains('on')})()`) === true,
      '60 那档点亮（48 熄掉）');
    /* 滑杆拖动也同步快选点亮（dfPanSync 双向对齐）。 */
    await ev(`(function(){var e=document.querySelector('.lk-pane[data-p="dev"] #dfPan');e.value=40;e.dispatchEvent(new Event('input'));return 1;})()`); await sleep(150);
    pass(await ev(`+XZ.cxPanelH()`) === 40 &&
      await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="dev"] [data-dpp="40"]');return b.classList.contains('on')})()`) === true,
      '拖滑杆到 40 也真落账且快选点亮');
    await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="dev"] #dfReset');if(b)b.click();return 1;})()`); await sleep(200);
    pass(await ev(`+XZ.cxPanelH()`) === 48 &&
      await ev(`(function(){var b=document.querySelector('.lk-pane[data-p="dev"] [data-dpp="48"]');return b.classList.contains('on')})()`) === true,
      '「回到默认」后 48 落账且点亮');
    /* 看一眼开屏：.boot 层盖在最上层，面板不收；播完自己退场。 */
    pass(await ev(`!!document.querySelector('.lk-pane[data-p="dev"] #dbLook')`), '「看一眼开屏」钮在格里');
    await ev(`document.querySelector('.lk-pane[data-p="dev"] #dbLook').click()`); await sleep(700);
    pass(await ev(`(function(){var b=document.getElementById('boot');return !!b && !b.classList.contains('boot--out')})()`) === true,
      '点「看一眼」开屏当场重放（面板不用收）');
    /* 等重放退场再收尾：boot--out 只是 opacity:0，节点不删；后面没有真点了，不碍事。 */
    for (let i = 0; i < 80; i++) {
      if (await ev(`(function(){var b=document.getElementById('boot');return !b || b.classList.contains('boot--out')})()`).catch(() => false)) break;
      await sleep(150);
    }
    await ev(`XZ.closeSheet(); 1`); await sleep(200);

    pass(errs.length === 0, '零异常（' + errs.length + '）' + (errs.length ? '：' + errs.slice(0, 2).join(' | ') : ''));
    console.log('\n===== ' + okN + ' pass / ' + failN + ' fail =====');
    if (failN) process.exitCode = 1;
  } catch (e) {
    console.log('FAIL 整支量具报错：' + e.message);
    process.exitCode = 1;
  } finally {
    try { chrome.kill(); } catch (_) {}
    cleanup();
    if (server) server.close();
  }
})();
