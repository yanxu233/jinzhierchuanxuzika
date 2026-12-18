/* 美化「改全部」被这一位覆盖挡住 / 字号读数对不上 / ↺ 没反应 —— 量具（2026-12-03）
   用户原话：「调整时间戳之后字体变大，但是美化那里字体的数值并没有变大，并且无法恢复默认数值」
             ＋「1 2 3 反正用了没有反应」「每行右边的 ↺ 没效果」「字号读数和我拖的值对不上」。
   病根：`lookOf(cid)` 是「全局 ← 这一位覆盖」。这一位存过单独设置时，改「全部」
   只写全局、盖不过覆盖 —— 面板读数变了、聊天页不动、↺ 也「回到随主题」却没反应。
   修法：改「全部」时顺手摘这一位的同名覆盖键（XZ.lookDropBy）；
        面板顶部给「这一位自己有单独设置」+ 一键「让这一位跟随全部」；
        字号微调不为 0 时写一行「气泡实际字号」。
   跑法：node tools/_smoke_beauty_scope.cjs   （自己起 8771）
   =========================================================== */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const ROOT = path.resolve(__dirname, '..');
const PORT = 8771;
const URL = 'http://127.0.0.1:' + PORT + '/index.html';
const PROFILE = path.join(require('os').tmpdir(), 'xz-scope-' + Date.now());
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const mime = { '.html': 'text/html;charset=utf-8', '.css': 'text/css;charset=utf-8', '.js': 'application/javascript;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'Content-Type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d) });
});
let DBG = 0, pass = 0, fail = 0;
const getJSON = p => new Promise((res, rej) => { http.get({ host: '127.0.0.1', port: DBG, path: p }, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)) } catch (e) { rej(e) } }) }).on('error', rej) });
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n) } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' → ' + JSON.stringify(x) : '')) } };

(async () => {
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  try { fs.unlinkSync(path.join(PROFILE, 'DevToolsActivePort')) } catch (e) {}
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--no-proxy-server', '--disable-extensions', '--remote-debugging-port=0', '--user-data-dir=' + PROFILE,
    '--window-size=500,1100', URL], { stdio: 'ignore' });
  let dp = 0; for (let i = 0; i < 80 && !dp; i++) { try { dp = Number(String(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8')).split('\n')[0]) || 0 } catch (e) {} if (!dp) await sleep(150) }
  DBG = dp; let page = null; for (let i = 0; i < 60 && !page; i++) { try { const l = await getJSON('/json/list'); page = (l || []).find(t => t.type === 'page' && /index\.html/.test(t.url)) } catch (e) {} if (!page) await sleep(250) }
  if (!page) throw new Error('no target page');
  const ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false });
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej) });
  let id = 0; const waits = new Map();
  ws.on('message', raw => { const m = JSON.parse(raw); if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id) } });
  const send = (method, params) => new Promise(res => { const mid = ++id; waits.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params: params || {} })) });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) {
      const d = r.result.exceptionDetails;
      throw new Error((d.text || 'err') + ' :: ' + ((d.exception && (d.exception.description || d.exception.value)) || '') + ' :: ' + expr.slice(0, 90));
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
  const setSize = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: true });
  await setSize(360, 800);
  await send('Page.navigate', { url: URL + '#/home' }); await sleep(900);
  await ev(`(async()=>{try{const rs=await navigator.serviceWorker.getRegistrations();for(const r of rs)await r.unregister()}catch(e){}localStorage.clear();try{indexedDB.deleteDatabase('xuzika-archive')}catch(e){}location.reload();return 1})()`);
  await sleep(1600);
  for (let i = 0; i < 60; i++) { if (await ev(`typeof XZ==='object'&&!!document.querySelector('#chatList')`)) break; await sleep(120) }
  await ev(`if(XZ.splash&&XZ.splash.hide)XZ.splash.hide()`); await sleep(250);
  await ev(`(function(){var b=document.getElementById('boot');if(b)b.remove();var h=document.querySelector('.hello');if(h)h.remove();return 1})()`);
  await ev(`window.__errs=[];window.addEventListener('error',function(e){window.__errs.push(String(e.message||e))});window.addEventListener('unhandledrejection',function(e){window.__errs.push('rej:'+String(e.reason&&e.reason.message||e.reason))});`);

  const setRange = (rk, v) => ev(`(function(){var i=document.querySelector('.lk-range[data-rk="${rk}"] input');i.value='${v}';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()`);
  const clickSeg = (sk, v) => ev(`(function(){var b=document.querySelector('.lk-seg[data-sk="${sk}"] button[data-v="${v}"]');if(b)b.click();return 1})()`);
  const scope = k => ev(`(function(){document.querySelector('#lkScope button[data-scope="${k}"]').click();return 1})()`);
  const bubFont = () => ev(`(function(){var b=document.querySelector('#chatList .msg-bubble:not(.dots)');return b?getComputedStyle(b).fontSize:null})()`);
  const byExt = () => ev(`JSON.stringify((((XZ.data.settings.lookByCid||{})[XZ.contactId()]||{}).ext)||null)`);
  const notice = () => ev(`(function(){var n=document.querySelector('#lkOvNote');if(!n)return null;return {hidden:n.hidden,text:n.textContent,btn:!!n.querySelector('#lkOvClear')}})()`);
  const effNote = () => ev(`(function(){var e=document.querySelector('#lkFsEff');return e?{hidden:e.hidden,text:e.textContent}:null})()`);
  const fsRv = () => ev(`document.querySelector('.lk-range[data-rk="fs"] .lk-rv').textContent`);

  await ev(`(function(){XZ.push('ta','量具这一句',null,XZ.contactId());return 1})()`);
  await ev(`XZ.go('cards')`); await sleep(300); await ev(`XZ.go('home')`); await sleep(700);

  console.log('\n=== A. 源码与样式钩子 ===');
  const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const coreSrc = fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/muse-views.css'), 'utf8');
  ok('core 有 XZ.lookDropBy（按位/按组摘覆盖键）', /XZ\.lookDropBy\s*=\s*function/.test(coreSrc));
  ok('core 有 XZ.lookHasOwn（提示条判据）', /XZ\.lookHasOwn\s*=\s*function/.test(coreSrc));
  ok('美化面板的 write 在「改全部」时摘同名覆盖', /if \(scope === 'all' && XZ\.lookDropBy\)/.test(src));
  ok('边看边调的 write 同一口径', /2026-12-03）：改「全部」时顺手摘掉这一位/.test(src));
  ok('面板有提示条与一键跟随', /id="lkOvNote"/.test(src) && /让这一位跟随全部/.test(src));
  ok('尺寸区有「实际字号」一行', /id="lkFsEff"/.test(src));
  ok('字号微调挪到字号下面', src.indexOf("rangeRow('fs'") < src.indexOf("rangeRow('textAdj'") &&
    src.indexOf("rangeRow('textAdj'") < src.indexOf("rangeRow('pad'"));
  ok('CSS v307 提示条/实际字号两条都在', /v307/.test(css) && /\.lk-ovnote\{/.test(css) && /\.lk-eff\{/.test(css));

  console.log('\n=== B. 这一位存一套单独设置 ===');
  await ev(`XZ.openBeautySettings('bub')`); await sleep(350);
  await scope('one'); await sleep(500);
  await setRange('fs', 22); await sleep(80);
  await setRange('textAdj', 4); await sleep(80);
  await clickSeg('tstyle', 'pill'); await sleep(80);
  await setRange('tdx', 10); await sleep(150);
  ok('只改这一位：字号 22 落进这位的覆盖', /"fs":22/.test(await byExt()), await byExt());
  ok('聊天页照覆盖显示 26px（22＋4）', (await bubFont()) === '26px', await bubFont());
  ok('这一位时提示条不出现（正在改的就是这位）', (await notice()) && (await notice()).hidden === true, await notice());

  console.log('\n=== C. 切到「改全部」：提示条 + 实际字号 ===');
  await scope('all'); await sleep(550);
  const nv = await notice();
  ok('提示条出现', !!nv && nv.hidden === false, nv);
  ok('摘要点名「字号 22px」', !!nv && /字号 22px/.test(nv.text), nv && nv.text);
  ok('摘要点名时间戳胶囊', !!nv && /时间戳/.test(nv.text), nv && nv.text);
  ok('带「让这一位跟随全部」按钮', !!nv && nv.btn === true, nv);
  const ef = await effNote();
  ok('实际字号一行：26px（22＋4）', !!ef && ef.hidden === false && /26px/.test(ef.text) && /22/.test(ef.text) && /\+4/.test(ef.text), ef);

  console.log('\n=== D. 改全部：滑杆/时间戳/↺ 都必须真的落在聊天页 ===');
  await setRange('fs', 13); await sleep(180);
  ok('拖字号 13 → 聊天 17px（13＋4，不再是 26）', (await bubFont()) === '17px', await bubFont());
  ok('读数与拖的值一致', (await fsRv()) === '13px', await fsRv());
  ok('这位的 fs 覆盖已摘掉（不再盖全局）', !/"fs"/.test(await byExt()), await byExt());
  ok('提示条里的「字号 22px」消失', !/字号 22px/.test((await notice()).text), (await notice()).text);
  await clickSeg('tstyle', 'hidden'); await sleep(180);
  ok('点时间戳=隐藏 → 聊天页 data-tstyle=hidden', (await ev(`document.documentElement.getAttribute('data-tstyle')`)) === 'hidden', await ev(`document.documentElement.getAttribute('data-tstyle')`));
  ok('这位的 tstyle 覆盖已摘掉', !/"tstyle"/.test(await byExt()), await byExt());
  await ev(`document.querySelector('.lk-range[data-rk="fs"] .lk-rr').click()`); await sleep(200);
  ok('字号行 ↺ → 19px（回默认 15＋4）', (await bubFont()) === '19px', await bubFont());
  /* 2026-12-03 口径：字号那一行默认档也报数（iQOO Neo7 APK「功能不明显」），
     ↺ 回到默认后读数是 15px，不再是「随主题」——别的行仍按老口径隐去。 */
  ok('↺ 后读数回到默认 15px（字号行永远报数）', (await fsRv()) === '15px', await fsRv());
  await ev(`document.querySelector('.lk-range[data-rk="textAdj"] .lk-rr').click()`); await sleep(200);
  ok('微调行 ↺ → 15px', (await bubFont()) === '15px', await bubFont());
  ok('实际字号一行收起', (await effNote()).hidden === true, await effNote());

  console.log('\n=== E. 一键「让这一位跟随全部」 ===');
  await ev(`XZ.closeSheet()`); await sleep(200);
  await ev(`XZ.openBeautySettings('bub')`); await sleep(300);
  await scope('one'); await sleep(500);
  await setRange('fs', 23); await sleep(120);
  await setRange('textAdj', 2); await sleep(120);
  await ev(`XZ.closeSheet()`); await sleep(200);
  await ev(`XZ.openBeautySettings('bub')`); await sleep(300);
  await scope('all'); await sleep(550);
  const hasOwnBefore = await ev(`!!((XZ.data.settings.lookByCid||{})[XZ.contactId()])`);
  await ev(`document.querySelector('#lkOvClear').click()`); await sleep(300);
  const confirmShown = await ev(`!!document.querySelector('.confirm')`);
  await ev(`(function(){var b=document.querySelector('.confirm [data-r="1"]');if(b)b.click();return 1})()`);
  await sleep(700);
  ok('按钮先弹确认', confirmShown === true, confirmShown);
  ok('确认后这位的整份覆盖删掉', hasOwnBefore === true && (await ev(`!!((XZ.data.settings.lookByCid||{})[XZ.contactId()])`)) === false, null);
  ok('聊天页回到 15px', (await bubFont()) === '15px', await bubFont());
  ok('提示条收起', (await notice()) === null || (await notice()).hidden === true, await notice());

  console.log('\n=== F. 边看边调抽屉：同一口径 ===');
  await fillOverride(ev, setRange, scope, sleep);
  const dockFont = await ev(`(function(){var d=document.querySelector('.xz-live-dock');if(!d)return 'no-dock';
    var i=d.querySelector('input[type=range][data-k="fs"]');if(!i)return 'no-fs';
    i.value='16';i.dispatchEvent(new Event('input',{bubbles:true}));
    return document.querySelector('#chatList .msg-bubble:not(.dots)')?getComputedStyle(document.querySelector('#chatList .msg-bubble:not(.dots)')).fontSize:null})()`);
  await sleep(200);
  ok('抽屉拖字号 16 → 聊天 16px（不被覆盖挡住）', dockFont === '16px' || (await bubFont()) === '16px', { dockFont, now: await bubFont() });
  ok('抽屉里改完，这位的 fs 覆盖也摘掉了', !/"fs"/.test(await byExt()), await byExt());
  await ev(`XZ.closeLiveLook()`); await sleep(200);

  console.log('\n=== G. lookDropBy 的路径删除（chrome.head） ===');
  const drop = await ev(`(function(){
    XZ.data.settings.lookByCid=XZ.data.settings.lookByCid||{};
    var cid=XZ.contactId();
    XZ.data.settings.lookByCid[cid]={ext:{chrome:{head:50,input:60},fs:22}};
    var hit=XZ.lookDropBy(cid,'ext',['chrome.head']);
    return {hit:hit, ext:JSON.stringify(XZ.data.settings.lookByCid[cid].ext)};
  })()`);
  ok('点号键删得掉', !!drop && drop.hit === true, drop);
  ok('同一层另一格还在', !!drop && /"input":60/.test(drop.ext), drop);
  ok('空壳 chrome 还留着（input 没删）', !!drop && /"chrome"/.test(drop.ext), drop);
  const drop2 = await ev(`(function(){
    var cid=XZ.contactId();
    var hit=XZ.lookDropBy(cid,'ext',['chrome.input']);
    var by=XZ.data.settings.lookByCid[cid];
    return {hit:hit, hasChrome:/"chrome"/.test(JSON.stringify(by)), ext:JSON.stringify(by.ext)};
  })()`);
  ok('最后一格删掉后空壳 chrome 一起摘掉', !!drop2 && drop2.hit === true && drop2.hasChrome === false, drop2);
  const dropAll = await ev(`(function(){var cid=XZ.contactId();XZ.lookDropBy(cid,'ext',['fs']);return !!XZ.data.settings.lookByCid[cid]})()`);
  ok('整组删空后这位的覆盖整份摘掉', dropAll === false, dropAll);

  console.log('\n=== H. 320 窄屏：提示条不越界、不横滚 ===');
  await setSize(320, 700); await sleep(400);
  await ev(`XZ.closeLiveLook()`); await sleep(150);
  await ev(`(function(){XZ.data.settings.lookByCid={};XZ.data.settings.lookByCid[XZ.contactId()]={ext:{fs:24,textAdj:3}};XZ.save();XZ.applyLook();return 1})()`);
  await ev(`XZ.openBeautySettings('bub')`); await sleep(400);
  await scope('all'); await sleep(500);
  const narrow = await ev(`(function(){
    var n=document.querySelector('#lkOvNote');
    var sh=document.querySelector('.sheet');
    if(!n||!sh||n.hidden)return null;
    var r=n.getBoundingClientRect(), s=sh.getBoundingClientRect(), b=n.querySelector('#lkOvClear').getBoundingClientRect();
    return {r:[Math.round(r.left),Math.round(r.right)],s:[Math.round(s.left),Math.round(s.right)],
      b:[Math.round(b.left),Math.round(b.right)],sw:sh.scrollWidth,cw:sh.clientWidth,h:Math.round(r.height)};
  })()`);
  ok('提示条在壳内（左右都不越界）', !!narrow && narrow.r[0] >= narrow.s[0] - 1 && narrow.r[1] <= narrow.s[1] + 1, narrow);
  ok('按钮也在壳内', !!narrow && narrow.b[1] <= narrow.s[1] + 1, narrow);
  ok('壳不横滚', !!narrow && narrow.sw <= narrow.cw + 1, narrow);
  ok('320 下这位的字号仍能落到聊天页（24＋3＝27）', (await bubFont()) === '27px', await bubFont());

  console.log('\n=== I. 收尾 ===');
  const errs = await ev(`window.__errs`);
  ok('零异常', Array.isArray(errs) && errs.length === 0, errs);
  console.log('\n=== 结果 === ' + pass + ' PASS / ' + fail + ' FAIL');
  ws.close(); chrome.kill(); srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

/* F 段准备：这位存一套 fs=22，然后从「改全部」开抽屉 */
async function fillOverride(ev, setRange, scope, sleep) {
  await ev(`XZ.closeSheet()`); await sleep(200);
  await ev(`XZ.openBeautySettings('bub')`); await sleep(300);
  await scope('one'); await sleep(500);
  await setRange('fs', 22); await sleep(150);
  await ev(`XZ.closeSheet()`); await sleep(200);
  await ev(`XZ.openBeautySettings('bub')`); await sleep(300);
  await scope('all'); await sleep(500);
  await ev(`XZ.closeSheet()`); await sleep(200);
  await ev(`XZ.openLiveLook('bub')`); await sleep(500);
}
